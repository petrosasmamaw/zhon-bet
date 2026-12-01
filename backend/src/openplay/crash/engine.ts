// OpenPlay Crash — one shared server round, broadcast over Socket.IO.
// The crash point is committed (sha256 of the seed) before betting opens and revealed only after the bust.
// Clients receive startedAt + growth so they can animate; every cash-out is judged by server time.
import { CRASH, OPENPLAY_GAMES } from '../config.js';
import { OpenPlayError, fromCents, mulCents } from '../money.js';
import { hmacFloat, newId, newServerSeed, sha256 } from '../rng.js';
import type { OpenPlayWallet, WalletAccount } from '../wallet.js';
import type { OpenPlayDb } from '../db.js';

export type CrashPhase = 'betting' | 'running' | 'crashed';

export interface CrashBet {
  userId: string;
  username: string;
  avatar: string;
  stakeCents: number;
  /** auto cash-out target in hundredths (e.g. 200 = 2.00x), or null */
  autoCashout: number | null;
  status: 'active' | 'cashed' | 'lost';
  cashoutAt?: number;
  payoutCents?: number;
  placedAt: number;
}

interface Round {
  id: string;
  phase: CrashPhase;
  seed: string;
  hash: string;
  /** crash point in hundredths — secret until phase === 'crashed' */
  crashPoint: number;
  bettingEndsAt: number;
  startedAt: number;
  crashedAt: number;
  bets: Map<string, CrashBet>;
}

export interface CrashHistoryItem { id: string; crashPoint: number; hash: string; seed: string; }

/** Crash point in hundredths from a seed. P(crashPoint >= x) = (1 - edge) / x  ->  RTP 99% for any target. */
export function crashPointFromSeed(seed: string, roundId: string): number {
  const u = hmacFloat(seed, roundId);
  const cp = Math.floor((100 * (1 - CRASH.houseEdge)) / (1 - u));
  return Math.min(Math.max(100, cp), CRASH.maxCrashHundredths);
}

/** Multiplier in hundredths after `ms` of flight: floor(100 * e^(growth * s)). */
export const multiplierAt = (ms: number): number => Math.max(100, Math.floor(100 * Math.exp((CRASH.growth * Math.max(0, ms)) / 1000)));

/** First flight time (ms) at which the multiplier is above `hundredths`. */
export const timeAbove = (hundredths: number): number => Math.ceil((Math.log((hundredths + 1) / 100) / CRASH.growth) * 1000);

type Emit = (event: string, payload: unknown, userId?: string) => void;

export class CrashEngine {
  round!: Round;
  history: CrashHistoryItem[] = [];
  private betsDirty = false;

  constructor(
    private wallet: OpenPlayWallet,
    private db: OpenPlayDb,
    private emit: Emit,
    private now: () => number = Date.now
  ) {
    this.newRound();
  }

  // ---------------- round lifecycle ----------------

  newRound() {
    const seed = newServerSeed();
    const id = newId('crash');
    this.round = {
      id, phase: 'betting', seed, hash: sha256(seed), crashPoint: crashPointFromSeed(seed, id),
      bettingEndsAt: this.now() + CRASH.bettingMs, startedAt: 0, crashedAt: 0, bets: new Map()
    };
    this.emit('openplay:crash:round', this.publicRound());
    this.emit('openplay:crash:bets', []);
  }

  private start() {
    const r = this.round;
    r.phase = 'running';
    r.startedAt = this.now();
    this.emit('openplay:crash:round', this.publicRound());
    if (r.crashPoint <= 100) this.crash(); // instant bust (1% of rounds)
  }

  private crash() {
    const r = this.round;
    // any auto target at or below the crash point would have fired before the bust
    for (const b of r.bets.values()) {
      if (b.status === 'active' && b.autoCashout !== null && b.autoCashout <= r.crashPoint) this.settleCashout(b, b.autoCashout);
    }
    r.phase = 'crashed';
    r.crashedAt = this.now();
    for (const b of r.bets.values()) {
      if (b.status !== 'active') continue;
      b.status = 'lost';
      b.payoutCents = 0;
      this.persistBet(b, 'settled');
      this.emit('openplay:crash:mybet', this.myBetView(b), b.userId);
    }
    this.history.unshift({ id: r.id, crashPoint: r.crashPoint, hash: r.hash, seed: r.seed });
    if (this.history.length > CRASH.historySize) this.history.length = CRASH.historySize;
    void this.db.saveCrashRound(r.id, r.crashPoint, r.seed, r.hash);
    this.emit('openplay:crash:round', this.publicRound());
    this.flushBets();
  }

  /** Advance the state machine. Called by the driver every CRASH.tickMs. */
  tick() {
    const r = this.round;
    const now = this.now();
    if (r.phase === 'betting') {
      if (now >= r.bettingEndsAt) this.start();
    } else if (r.phase === 'running') {
      const m = multiplierAt(now - r.startedAt);
      for (const b of r.bets.values()) {
        if (b.status === 'active' && b.autoCashout !== null && b.autoCashout <= m && b.autoCashout <= r.crashPoint) this.settleCashout(b, b.autoCashout);
      }
      if (m > r.crashPoint) this.crash();
    } else if (now >= r.crashedAt + CRASH.crashedMs) {
      this.newRound();
    }
    if (this.betsDirty) this.flushBets();
  }

  // ---------------- player actions ----------------

  async placeBet(userId: string, requestId: string, stakeCents: number, autoCashout: number | null) {
    this.wallet.assertStake('crash', stakeCents);
    if (autoCashout !== null && (!Number.isInteger(autoCashout) || autoCashout < CRASH.minAutoCashoutHundredths || autoCashout > CRASH.maxAutoCashoutHundredths)) {
      throw new OpenPlayError(400, 'Invalid auto cash-out');
    }
    return this.wallet.transact(userId, requestId, 'crash', tx => {
      const r = this.round;
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'Betting is closed for this round');
      if (r.bets.has(userId)) throw new OpenPlayError(409, 'You already have a bet in this round');
      tx.debit(stakeCents, r.id, `Crash bet${autoCashout ? ` (auto ${fromCents(autoCashout).toFixed(2)}x)` : ''}`);
      const bet: CrashBet = { userId, username: tx.user.username, avatar: tx.user.avatar, stakeCents, autoCashout: this.capAuto(stakeCents, autoCashout), status: 'active', placedAt: this.now() };
      r.bets.set(userId, bet);
      this.persistBet(bet, 'active');
      this.betsDirty = true;
      return { ok: true, roundId: r.id, bet: this.myBetView(bet) };
    });
  }

  async cancelBet(userId: string, requestId: string) {
    return this.wallet.transact(userId, requestId, 'crash', tx => {
      const r = this.round;
      const bet = r.bets.get(userId);
      if (!bet) throw new OpenPlayError(404, 'No bet to cancel');
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'Round already started');
      tx.credit(bet.stakeCents, r.id, 1, 'Crash bet cancelled', 'refund');
      r.bets.delete(userId);
      this.persistBet(bet, 'refunded');
      this.betsDirty = true;
      return { ok: true, roundId: r.id };
    }, { skipPlayCheck: true });
  }

  /** Manual cash-out: the multiplier is read from the server clock at the moment the request arrives. */
  async cashout(userId: string, requestId: string) {
    const r = this.round;
    const at = this.now();
    const bet = r.bets.get(userId);
    // judge synchronously, before awaiting the wallet lock, so the bust can't overtake us
    const replay = this.wallet.done.get(`${userId}:${requestId}`);
    if (replay) return replay.result as ReturnType<CrashEngine['cashoutResult']>;
    if (!bet) throw new OpenPlayError(404, 'No active bet');
    if (r.phase !== 'running') throw new OpenPlayError(409, r.phase === 'betting' ? 'Round has not started' : 'Round already crashed');
    if (bet.status !== 'active') throw new OpenPlayError(409, bet.status === 'cashed' ? 'Already cashed out' : 'Bet already lost');
    const m = multiplierAt(at - r.startedAt);
    if (m > r.crashPoint) throw new OpenPlayError(409, 'Round already crashed');
    const result = this.cashoutResult(r.id, this.settleCashout(bet, m));
    this.wallet.remember(`${userId}:${requestId}`, userId, result);
    return result;
  }

  private cashoutResult(roundId: string, bet: CrashBet) {
    return { ok: true, roundId, bet: this.myBetView(bet) };
  }

  /** Mark a bet cashed at `mult` (hundredths) and credit the payout through the wallet. */
  private settleCashout(bet: CrashBet, mult: number): CrashBet {
    const payout = Math.min(mulCents(bet.stakeCents, mult), OPENPLAY_GAMES.crash.maxPayoutCents);
    bet.status = 'cashed';
    bet.cashoutAt = mult;
    bet.payoutCents = payout;
    const roundId = this.round.id;
    this.persistBet(bet, 'settled');
    this.betsDirty = true;
    const credit = (attempt: number): Promise<unknown> =>
      this.wallet.transact(bet.userId, null, 'crash', tx => tx.credit(payout, roundId, mult / 100, `Crash cash-out @ ${(mult / 100).toFixed(2)}x`), { skipPlayCheck: true })
        .catch(err => { console.error('[OpenPlay crash] credit failed', err); if (attempt < 5) return new Promise(res => setTimeout(res, 200 * attempt)).then(() => credit(attempt + 1)); });
    void credit(1).then(() => this.emit('openplay:crash:mybet', this.myBetView(bet), bet.userId));
    return bet;
  }

  /** Force an auto cash-out where the payout would hit the max-payout cap. */
  private capAuto(stakeCents: number, auto: number | null): number | null {
    const capMult = Math.floor((OPENPLAY_GAMES.crash.maxPayoutCents * 100) / stakeCents);
    if (capMult >= CRASH.maxCrashHundredths) return auto;
    return auto === null ? capMult : Math.min(auto, capMult);
  }

  // ---------------- views ----------------

  publicRound() {
    const r = this.round;
    const crashed = r.phase === 'crashed';
    return {
      id: r.id, phase: r.phase, hash: r.hash, growth: CRASH.growth,
      bettingEndsAt: r.bettingEndsAt, startedAt: r.startedAt, crashedAt: r.crashedAt, serverNow: this.now(),
      crashPoint: crashed ? r.crashPoint : null,
      seed: crashed ? r.seed : null
    };
  }

  publicBets() {
    return [...this.round.bets.values()]
      .sort((a, b) => b.stakeCents - a.stakeCents)
      .slice(0, 100)
      .map(b => ({ username: b.username, avatar: b.avatar, amount: fromCents(b.stakeCents), status: b.status, cashoutAt: b.cashoutAt ? b.cashoutAt / 100 : null, payout: b.payoutCents !== undefined ? fromCents(b.payoutCents) : null }));
  }

  myBetView(b: CrashBet) {
    return { roundId: this.round.id, amount: fromCents(b.stakeCents), autoCashout: b.autoCashout ? b.autoCashout / 100 : null, status: b.status, cashoutAt: b.cashoutAt ? b.cashoutAt / 100 : null, payout: b.payoutCents !== undefined ? fromCents(b.payoutCents) : null };
  }

  state(userId?: string) {
    const mine = userId ? this.round.bets.get(userId) : undefined;
    return {
      round: this.publicRound(),
      bets: this.publicBets(),
      history: this.history.map(h => ({ id: h.id, crashPoint: h.crashPoint / 100, hash: h.hash, seed: h.seed })),
      myBet: mine ? this.myBetView(mine) : null,
      limits: { min: fromCents(OPENPLAY_GAMES.crash.minBetCents), max: fromCents(OPENPLAY_GAMES.crash.maxBetCents), maxPayout: fromCents(OPENPLAY_GAMES.crash.maxPayoutCents) }
    };
  }

  private flushBets() {
    this.betsDirty = false;
    this.emit('openplay:crash:bets', this.publicBets());
  }

  private persistBet(b: CrashBet, status: 'active' | 'settled' | 'refunded') {
    void this.db.saveRound({ id: `${this.round.id}:${b.userId}`, userId: b.userId, game: 'crash', status, createdAt: b.placedAt, updatedAt: this.now(), data: { roundId: this.round.id, ...b } });
  }

  /**
   * After a restart the in-memory round is gone. Any crash bet still 'active' in the DB is refunded,
   * but only if its debit actually reached the ledger and it was never paid/refunded (ledger is the truth).
   */
  async refundOrphans(rows: { id: string; userId: string; data: unknown }[], ledgerRows: { userId: string; roundId?: string; type: string; game: string }[], lookupUser: (id: string) => WalletAccount | undefined) {
    let refunded = 0;
    for (const row of rows) {
      const d = row.data as { roundId: string; stakeCents: number };
      const rel = ledgerRows.filter(t => t.userId === row.userId && t.roundId === d.roundId && t.game === 'openplay-crash');
      const debited = rel.some(t => t.type === 'bet');
      const settled = rel.some(t => t.type === 'payout' || t.type === 'refund');
      if (debited && !settled && lookupUser(row.userId)) {
        await this.wallet.transact(row.userId, `orphan-${row.id}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64), 'crash', tx => tx.credit(d.stakeCents, d.roundId, 1, 'Crash round interrupted by server restart — stake refunded', 'refund'), { skipPlayCheck: true });
        refunded++;
      }
      void this.db.saveRound({ id: row.id, userId: row.userId, game: 'crash', status: 'refunded', createdAt: Date.now(), updatedAt: Date.now(), data: d });
    }
    return refunded;
  }
}
