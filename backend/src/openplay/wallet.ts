// OpenPlay wallet adapter.
// Reuses the platform's one and only balance (account.balance + shared ledger) through the
// existing per-user lock. Adds: integer-cent math, idempotency per requestId, rollback on error,
// and a non-negative guarantee. No second balance exists anywhere.
import type { WalletTransaction } from '../types.js';
import { OpenPlayError, fromCents, toCents } from './money.js';
import { OPENPLAY_GAMES, gameKey } from './config.js';
import { newId } from './rng.js';
import type { OpenPlayDb } from './db.js';

export interface WalletAccount {
  id: string;
  username: string;
  avatar: string;
  balance: number;
  role?: string;
  status?: string;
}

export interface SocketEmitter {
  to(room: string): { emit(event: string, payload?: unknown): unknown };
  emit(event: string, payload?: unknown): unknown;
}

export interface OpenPlayDeps {
  withUserLock: <T>(userId: string, task: (user: WalletAccount) => Promise<T> | T) => Promise<T>;
  ledger: WalletTransaction[];
  io: SocketEmitter;
  isMaintenance: () => boolean;
}

/** Operations available inside one locked, atomic wallet transaction. */
export interface WalletTx {
  readonly user: WalletAccount;
  /** current balance in cents */
  balanceCents(): number;
  debit(cents: number, roundId: string, details?: string): void;
  credit(cents: number, roundId: string, multiplier: number, details?: string, type?: 'payout' | 'refund'): void;
}

const IDEMPOTENCY_TTL_MS = 24 * 3600 * 1000;
const IDEMPOTENCY_MAX = 200_000;

export function createWallet(deps: OpenPlayDeps, db: OpenPlayDb) {
  const done = new Map<string, { at: number; result: unknown }>();
  const pending = new Set<string>();

  const remember = (key: string, userId: string, result: unknown) => {
    done.set(key, { at: Date.now(), result });
    if (done.size > IDEMPOTENCY_MAX) {
      const cutoff = Date.now() - IDEMPOTENCY_TTL_MS;
      for (const [k, v] of done) { if (v.at < cutoff || done.size > IDEMPOTENCY_MAX * 0.9) done.delete(k); else break; }
    }
    void db.saveRequest(key, userId, result);
  };

  const pushBalance = (u: WalletAccount) => deps.io.to(`user:${u.id}`).emit('wallet:update', { balance: u.balance });

  function assertCanPlay(u: WalletAccount, game: string) {
    if (u.role === 'agent') throw new OpenPlayError(403, 'Agent accounts cannot place bets');
    if (u.status && u.status !== 'active') throw new OpenPlayError(403, 'Account is not active');
    if (deps.isMaintenance()) throw new OpenPlayError(503, 'Site under maintenance');
    const cfg = OPENPLAY_GAMES[game];
    if (!cfg || !cfg.enabled) throw new OpenPlayError(403, 'This game is currently disabled');
  }

  function assertStake(game: string, cents: number) {
    const cfg = OPENPLAY_GAMES[game];
    if (cents < cfg.minBetCents) throw new OpenPlayError(400, `Minimum bet is ${fromCents(cfg.minBetCents).toFixed(2)}`);
    if (cents > cfg.maxBetCents) throw new OpenPlayError(400, `Maximum bet is ${fromCents(cfg.maxBetCents).toFixed(2)}`);
  }

  /**
   * Run `fn` atomically for one user:
   *  - serialised with every other balance change via the platform's withUserLock
   *  - replays the stored result for a repeated requestId (no double debit/credit)
   *  - rolls back balance and ledger rows if `fn` throws
   */
  async function transact<T>(userId: string, requestId: string | null, game: string, fn: (tx: WalletTx) => T | Promise<T>, opts: { skipPlayCheck?: boolean } = {}): Promise<T> {
    const key = requestId ? `${userId}:${requestId}` : null;
    if (key) {
      const hit = done.get(key);
      if (hit) return hit.result as T;
      if (pending.has(key)) throw new OpenPlayError(409, 'Duplicate request in progress');
      pending.add(key);
    }
    try {
      return await deps.withUserLock(userId, async user => {
        if (key) { const hit = done.get(key); if (hit) return hit.result as T; }
        if (!opts.skipPlayCheck) assertCanPlay(user, game);
        const startBalance = user.balance;
        const added: WalletTransaction[] = [];
        const tx: WalletTx = {
          user,
          balanceCents: () => toCents(user.balance),
          debit(cents, roundId, details) {
            if (!Number.isSafeInteger(cents) || cents <= 0) throw new OpenPlayError(400, 'Invalid amount');
            const bal = toCents(user.balance);
            if (bal < cents) throw new OpenPlayError(400, 'Insufficient balance');
            user.balance = fromCents(bal - cents);
            const row: WalletTransaction = { id: newId('tx'), userId: user.id, type: 'bet', game: gameKey(game), amount: fromCents(cents), profit: -fromCents(cents), balanceAfter: user.balance, roundId, timestamp: Date.now(), details };
            deps.ledger.unshift(row); added.push(row);
          },
          credit(cents, roundId, multiplier, details, type = 'payout') {
            if (!Number.isSafeInteger(cents) || cents < 0) throw new OpenPlayError(500, 'Invalid credit');
            if (cents === 0) return;
            user.balance = fromCents(toCents(user.balance) + cents);
            const row: WalletTransaction = { id: newId('tx'), userId: user.id, type, game: gameKey(game), amount: fromCents(cents), multiplier, profit: fromCents(cents), balanceAfter: user.balance, roundId, timestamp: Date.now(), details };
            deps.ledger.unshift(row); added.push(row);
          }
        };
        try {
          const result = await fn(tx);
          if (toCents(user.balance) < 0) throw new OpenPlayError(500, 'Balance invariant violated');
          if (key) remember(key, userId, result);
          if (added.length) pushBalance(user);
          return result;
        } catch (err) {
          // roll back every row this transaction wrote
          user.balance = startBalance;
          for (const row of added) { const i = deps.ledger.indexOf(row); if (i >= 0) deps.ledger.splice(i, 1); }
          throw err;
        }
      });
    } finally {
      if (key) pending.delete(key);
    }
  }

  return { transact, assertStake, assertCanPlay, remember, done };
}

export type OpenPlayWallet = ReturnType<typeof createWallet>;
