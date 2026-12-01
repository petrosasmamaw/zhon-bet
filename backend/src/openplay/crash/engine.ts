// OpenPlay crash engine — one shared live round per game (Rocket Climb, Balloon Rise), broadcast over Socket.IO.
// The crash point is committed (sha256 of the seed) before betting opens and revealed only after the bust.
// Clients receive startedAt + growth so they can animate; every cash-out is judged by server time.
import { CRASH, CRASH_GAMES, roundCapCents } from '../config.js';
import { OpenPlayError, fromCents, mulCents } from '../money.js';
import { hmacFloat, newId, newServerSeed, sha256 } from '../rng.js';
import type { OpenPlayWallet } from '../wallet.js';
import type { OpenPlayDb } from '../db.js';

export type CrashPhase = 'betting' | 'running' | 'crashed';

export interface CrashBet {
  userId: string;
  slot: number;
  username: string;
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

/** Crash point in hundredths: max(100, floor(100·R / (1 − u))), u = HMAC(seed, roundId). P(point ≥ x) = R / x. */
export function crashPointFromSeed(seed: string, roundId: string): number {
  const u = hmacFloat(seed, roundId);
  const cp = Math.floor((100 * CRASH.R) / (1 - u));
  return Math.min(Math.max(100, cp), CRASH.maxCrashHundredths);
}

/** Multiplier in hundredths after `ms` of flight: floor(100 · e^(growth · s)). */
export const multiplierAt = (ms: number): number => Math.max(100, Math.floor(100 * Math.exp((CRASH.growth * Math.max(0, ms)) / 1000)));

/** First flight time (ms) at which the multiplier is above `hundredths`. */
export const timeAbove = (hundredths: number): number => Math.ceil((Math.log((hundredths + 1) / 100) / CRASH.growth) * 1000);

type Emit = (event: string, payload: unknown, userId?: string) => void;
const betKey = (userId: string, slot: number) => `${userId}#${slot}`;

export class CrashEngine {
  round!: Round;
  history: CrashHistoryItem[] = [];
  readonly slots: number;
  private betsDirty = false;

  constructor(
    readonly game: string,
    private wallet: OpenPlayWallet,
    private db: OpenPlayDb,
    private emit: Emit,
    private now: () => number = Date.now
  ) {
    this.slots = CRASH_GAMES[game]?.slots ?? 1;
    this.newRound();
  }

  private ev(name: string) { return `openplay:${this.game}:${name}`; }

  // ---------------- round lifecycle ----------------

  newRound() {
    const seed = newServerSeed();
    const id = newId(this.game.replace(/-/g, ''));
    this.round = {
      id, phase: 'betting', seed, hash: sha256(seed), crashPoint: crashPointFromSeed(seed, id),
      bettingEndsAt: this.now() + CRASH.bettingMs, startedAt: 0, crashedAt: 0, bets: new Map()
    };
    this.emit(this.ev('round'), this.publicRound());
    this.emit(this.ev('bets'), []);
  }

  private start() {
    const r = this.round;
    r.phase = 'running';
    r.startedAt = this.now();
    this.emit(this.ev('round'), this.publicRound());
    if (r.crashPoint <= 100) this.crash(); // instant bust at 1.00x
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
      this.emit(this.ev('mybet'), this.myBetView(b), b.userId);
    }
    this.history.unshift({ id: r.id, crashPoint: r.crashPoint, hash: r.hash, seed: r.seed });
    if (this.history.length > CRASH.historySize) this.history.length = CRASH.historySize;
    void this.db.saveSharedRound(this.game, r.id, { crashPoint: r.crashPoint }, r.seed, r.hash);
    this.emit(this.ev('round'), this.publicRound());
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

  private checkSlot(slot: number) {
    if (!Number.isInteger(slot) || slot < 1 || slot > this.slots) throw new OpenPlayError(400, 'Invalid bet slot');
  }

  // ---------------- player actions ----------------

  async placeBet(userId: string, requestId: string, stakeCents: number, autoCashout: number | null, slot = 1) {
    this.checkSlot(slot);
    this.wallet.assertStake(this.game, stakeCents);
    if (autoCashout !== null && (!Number.isInteger(autoCashout) || autoCashout < CRASH.minAutoCashoutHundredths || autoCashout > CRASH.maxAutoCashoutHundredths)) {
      throw new OpenPlayError(400, 'Invalid auto cash-out');
    }
    return this.wallet.transact(userId, requestId, this.game, tx => {
      const r = this.round;
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'Betting is closed for this round');
      if (r.bets.has(betKey(userId, slot))) throw new OpenPlayError(409, this.slots > 1 ? `Bet ${slot} is already placed this round` : 'You already have a bet in this round');
      tx.debit(stakeCents, r.id, `Bet${this.slots > 1 ? ` ${slot}` : ''}${autoCashout ? ` (auto ${fromCents(autoCashout).toFixed(2)}x)` : ''}`);
      const bet: CrashBet = { userId, slot, username: tx.user.username, stakeCents, autoCashout: this.capAuto(stakeCents, autoCashout), status: 'active', placedAt: this.now() };
      r.bets.set(betKey(userId, slot), bet);
      this.persistBet(bet, 'active');
      this.betsDirty = true;
      return { ok: true, roundId: r.id, bet: this.myBetView(bet) };
    });
  }

  async cancelBet(userId: string, requestId: string, slot = 1) {
    this.checkSlot(slot);
    return this.wallet.transact(userId, requestId, this.game, tx => {
      const r = this.round;
      const bet = r.bets.get(betKey(userId, slot));
      if (!bet) throw new OpenPlayError(404, 'No bet to cancel');
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'Round already started');
      tx.credit(bet.stakeCents, r.id, 1, 'Bet cancelled', 'refund');
      r.bets.delete(betKey(userId, slot));
      this.persistBet(bet, 'refunded');
      this.betsDirty = true;
      return { ok: true, roundId: r.id, slot };
    }, { skipPlayCheck: true });
  }

  /** Manual cash-out: the multiplier is read from the server clock at the moment the request arrives. */
  async cashout(userId: string, requestId: string, slot = 1) {
    this.checkSlot(slot);
    const r = this.round;
    const at = this.now();
    // judge synchronously, before awaiting the wallet lock, so the bust can't overtake us
    const replay = this.wallet.done.get(`${userId}:${requestId}`);
    if (replay) return replay.result as ReturnType<CrashEngine['cashoutResult']>;
    const bet = r.bets.get(betKey(userId, slot));
    if (!bet) throw new OpenPlayError(404, 'No active bet');
    if (r.phase !== 'running') throw new OpenPlayError(409, r.phase === 'betting' ? 'Round has not started' : 'Round already crashed');
    if (bet.status !== 'active') throw new OpenPlayError(409, bet.status === 'cashed' ? 'Already cashed out' : 'Bet already lost');
    const m = multiplierAt(at - r.startedAt);
    if (m < CRASH.minAutoCashoutHundredths) throw new OpenPlayError(409, 'Minimum cash-out is 1.01x');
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
    const payout = Math.min(mulCents(bet.stakeCents, mult), roundCapCents(this.game, bet.stakeCents));
    bet.status = 'cashed';
    bet.cashoutAt = mult;
    bet.payoutCents = payout;
    const roundId = this.round.id;
    this.persistBet(bet, 'settled');
    this.betsDirty = true;
    const credit = (attempt: number): Promise<unknown> =>
      this.wallet.transact(bet.userId, null, this.game, tx => tx.credit(payout, roundId, mult / 100, `Cash-out${this.slots > 1 ? ` bet ${bet.slot}` : ''} @ ${(mult / 100).toFixed(2)}x`), { skipPlayCheck: true })
        .catch(err => { console.error(`[OpenPlay ${this.game}] credit failed`, err); if (attempt < 5) return new Promise(res => setTimeout(res, 200 * attempt)).then(() => credit(attempt + 1)); });
    void credit(1).then(() => this.emit(this.ev('mybet'), this.myBetView(bet), bet.userId));
    return bet;
  }

  /** Force an auto cash-out where the payout would hit the max-payout cap. */
  private capAuto(stakeCents: number, auto: number | null): number | null {
    const capMult = Math.floor((roundCapCents(this.game, stakeCents) * 100) / stakeCents);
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
      crashPoint: crashed ? r.crashPoint / 100 : null,
      seed: crashed ? r.seed : null
    };
  }

  /** Real bets of this round only — no invented players. */
  publicBets() {
    return [...this.round.bets.values()]
      .sort((a, b) => b.stakeCents - a.stakeCents)
      .slice(0, 100)
      .map(b => ({ username: b.username, slot: b.slot, amount: fromCents(b.stakeCents), status: b.status, cashoutAt: b.cashoutAt ? b.cashoutAt / 100 : null, payout: b.payoutCents !== undefined ? fromCents(b.payoutCents) : null }));
  }

  myBetView(b: CrashBet) {
    return { roundId: this.round.id, slot: b.slot, amount: fromCents(b.stakeCents), autoCashout: b.autoCashout ? b.autoCashout / 100 : null, status: b.status, cashoutAt: b.cashoutAt ? b.cashoutAt / 100 : null, payout: b.payoutCents !== undefined ? fromCents(b.payoutCents) : null };
  }

  state(userId?: string) {
    const mine = userId ? [...this.round.bets.values()].filter(b => b.userId === userId).map(b => this.myBetView(b)) : [];
    return {
      round: this.publicRound(),
      bets: this.publicBets(),
      history: this.history.map(h => ({ id: h.id, crashPoint: h.crashPoint / 100, hash: h.hash, seed: h.seed })),
      myBets: mine,
      slots: this.slots
    };
  }

  private flushBets() {
    this.betsDirty = false;
    this.emit(this.ev('bets'), this.publicBets());
  }

  private persistBet(b: CrashBet, status: 'active' | 'settled' | 'refunded') {
    void this.db.saveRound({ id: `${this.round.id}:${b.userId}:${b.slot}`, userId: b.userId, game: this.game, status, createdAt: b.placedAt, updatedAt: this.now(), data: { roundId: this.round.id, ...b } });
  }
}
