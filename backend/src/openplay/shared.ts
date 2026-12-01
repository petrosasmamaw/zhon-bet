// Shared plumbing for every OpenPlay game: the module contract the router mounts,
// per-player round sessions that survive refresh + restart, round history from the platform ledger,
// and the restart-time refund of shared-round bets.
import type { WalletTransaction } from '../types.js';
import { OPENPLAY_GAMES, gameKey } from './config.js';
import type { OpenPlayDb, RoundRow } from './db.js';
import { OpenPlayError, fromCents, parseStakeCents, toCents } from './money.js';
import type { OpenPlayWallet, WalletAccount } from './wallet.js';

export type Body = Record<string, unknown>;

/** What the router needs from a game. Every action runs for an authenticated user with a requestId. */
export interface GameModule {
  id: string;
  /** public rules + paytable, generated from the same config the math uses */
  config(): unknown;
  /** public state (no secrets); with a user id, also that player's live round */
  state(userId?: string): unknown;
  actions: Record<string, (userId: string, requestId: string, body: Body) => Promise<unknown>>;
  /** reload unfinished rounds after a restart */
  restore?(rows: RoundRow[], ledger: WalletTransaction[], users: (id: string) => WalletAccount | undefined): Promise<void>;
  /** periodic driver for shared rounds */
  tick?(): void;
}

export const stakeOf = (body: Body, game: string, wallet: OpenPlayWallet): number => {
  const cents = parseStakeCents(body.amount);
  wallet.assertStake(game, cents);
  return cents;
};

export const limitsOf = (game: string) => {
  const g = OPENPLAY_GAMES[game];
  return { min: fromCents(g.minBetCents), max: fromCents(g.maxBetCents), maxPayout: fromCents(g.maxPayoutCents), maxWinX: g.maxWinX ?? null };
};

/**
 * One unfinished round per (player, game): free spins, hold-and-collect respins, River Stones steps.
 * Kept in memory for speed and written through to openplay_rounds so a refresh or restart resumes it.
 */
export class SessionStore<T> {
  private map = new Map<string, { id: string; createdAt: number; data: T }>();
  constructor(private db: OpenPlayDb, readonly game: string) {}

  get(userId: string): (T & { roundId: string }) | null {
    const s = this.map.get(userId);
    return s ? { ...s.data, roundId: s.id } : null;
  }
  /** Create or update; call as the LAST step of a wallet transaction (after anything that can throw). */
  put(userId: string, roundId: string, data: T) {
    const prev = this.map.get(userId);
    const createdAt = prev?.id === roundId ? prev.createdAt : Date.now();
    this.map.set(userId, { id: roundId, createdAt, data });
    void this.db.saveRound({ id: roundId, userId, game: this.game, status: 'active', createdAt, updatedAt: Date.now(), data });
  }
  close(userId: string, data?: T) {
    const s = this.map.get(userId);
    if (!s) return;
    this.map.delete(userId);
    void this.db.saveRound({ id: s.id, userId, game: this.game, status: 'settled', createdAt: s.createdAt, updatedAt: Date.now(), data: data ?? s.data });
  }
  restore(rows: RoundRow[]) {
    let n = 0;
    for (const r of rows) if (r.game === this.game) { this.map.set(r.userId, { id: r.id, createdAt: r.createdAt, data: r.data as T }); n++; }
    return n;
  }
  get size() { return this.map.size; }
}

export interface HistoryItem { roundId: string; at: number; bet: number; win: number; multiplier: number | null; details: string | null }

/** A player's recent rounds for one game, rebuilt from the platform ledger (the bet history of record). */
export function roundHistory(ledger: WalletTransaction[], userId: string, game: string, limit = 30): HistoryItem[] {
  const key = gameKey(game);
  const rounds = new Map<string, { at: number; bet: number; win: number; multiplier: number | null; details: string | null }>();
  const order: string[] = [];
  const scan = Math.min(ledger.length, 50_000); // ledger is newest-first
  for (let i = 0; i < scan && order.length < limit + 5; i++) {
    const t = ledger[i];
    if (t.userId !== userId || t.game !== key || !t.roundId) continue;
    let r = rounds.get(t.roundId);
    if (!r) { r = { at: t.timestamp, bet: 0, win: 0, multiplier: null, details: null }; rounds.set(t.roundId, r); order.push(t.roundId); }
    if (t.type === 'bet') { r.bet += toCents(t.amount); r.details ??= t.details ?? null; }
    else if (t.type === 'payout' || t.type === 'refund') r.win += toCents(t.amount);
  }
  return order.slice(0, limit).map(id => {
    const r = rounds.get(id)!;
    return { roundId: id, at: r.at, bet: fromCents(r.bet), win: fromCents(r.win), multiplier: r.bet ? Math.round((r.win / r.bet) * 100) / 100 : null, details: r.details };
  });
}

/**
 * Shared-round bets (crash, Comet Draw) cannot resume after a restart because the round itself is gone.
 * Refund a stake only if its debit reached the ledger and nothing settled it (the ledger is the truth).
 */
export async function refundOrphans(
  wallet: OpenPlayWallet, db: OpenPlayDb, game: string,
  rows: RoundRow[], ledger: WalletTransaction[], lookupUser: (id: string) => WalletAccount | undefined,
  legacyGames: string[] = []
) {
  let refunded = 0;
  for (const row of rows) {
    if (row.game !== game && !legacyGames.includes(row.game)) continue;
    const d = row.data as { roundId: string; stakeCents: number };
    const key = gameKey(row.game);
    const rel = ledger.filter(t => t.userId === row.userId && t.roundId === d.roundId && t.game === key);
    const debited = rel.filter(t => t.type === 'bet').reduce((a, t) => a + toCents(t.amount), 0);
    const settled = rel.some(t => t.type === 'payout' || t.type === 'refund');
    if (debited > 0 && !settled && lookupUser(row.userId)) {
      const amount = Math.min(debited, d.stakeCents || debited);
      await wallet.transact(row.userId, `orphan-${row.id}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64), row.game,
        tx => tx.credit(amount, d.roundId, 1, 'Round interrupted by server restart — stake refunded', 'refund'), { skipPlayCheck: true });
      refunded++;
    }
    void db.saveRound({ id: row.id, userId: row.userId, game: row.game, status: 'refunded', createdAt: Date.now(), updatedAt: Date.now(), data: d });
  }
  return refunded;
}

export const badRequest = (msg: string) => new OpenPlayError(400, msg);
