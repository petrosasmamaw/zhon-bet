// Comet Draw — fast keno on one shared round every 40 s (32 s tickets open, 8 s draw).
// The draw is derived from HMAC(server seed, round id); the seed hash is published when tickets open
// and the seed revealed after the draw. Tickets settle when the draw animation window ends.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import type { OpenPlayDb } from '../db.js';
import { OpenPlayError, fromCents, mulCents } from '../money.js';
import { hmacFloat, newId, newServerSeed, sha256 } from '../rng.js';
import { limitsOf, refundOrphans, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';
import { KENO, drawNumbers, publicPaytables, settle, validatePicks } from './math.js';
import { kenoRules } from './lantern.js';

export const COMET = { bettingMs: 32_000, drawMs: 8_000, historySize: 30 };
const GAME = 'comet-draw';

interface Ticket { userId: string; picks: number[]; stakeCents: number; placedAt: number; status: 'open' | 'settled'; hits?: number[]; multiplier?: number; payoutCents?: number }
interface Round { id: string; seed: string; hash: string; phase: 'betting' | 'drawing'; bettingEndsAt: number; drawEndsAt: number; drawn: number[] | null; tickets: Map<string, Ticket> }

/** The 20 numbers for a round, reproducible from the revealed seed. */
export function cometDraw(seed: string, roundId: string): number[] {
  let i = 0;
  return drawNumbers(max => Math.floor(hmacFloat(seed, `${roundId}:${i++}`) * max));
}

export class CometEngine {
  round!: Round;
  history: { id: string; drawn: number[]; hash: string; seed: string }[] = [];
  constructor(private wallet: OpenPlayWallet, private db: OpenPlayDb, private emit: (e: string, p: unknown, u?: string) => void, private now: () => number = Date.now) {
    this.newRound();
  }

  private newRound() {
    const seed = newServerSeed();
    const t = this.now();
    this.round = { id: newId('comet'), seed, hash: sha256(seed), phase: 'betting', bettingEndsAt: t + COMET.bettingMs, drawEndsAt: t + COMET.bettingMs + COMET.drawMs, drawn: null, tickets: new Map() };
    this.emit('openplay:comet-draw:round', this.publicRound());
  }

  tick() {
    const r = this.round, t = this.now();
    if (r.phase === 'betting' && t >= r.bettingEndsAt) {
      r.phase = 'drawing';
      r.drawn = cometDraw(r.seed, r.id); // revealed only once tickets are closed
      this.emit('openplay:comet-draw:round', this.publicRound());
    } else if (r.phase === 'drawing' && t >= r.drawEndsAt) {
      this.settleAll();
      this.newRound();
    }
  }

  private settleAll() {
    const r = this.round;
    for (const tk of r.tickets.values()) {
      const { hits, multiplier } = settle(tk.picks, r.drawn!);
      const payout = Math.min(mulCents(tk.stakeCents, Math.round(multiplier * 100)), roundCapCents(GAME, tk.stakeCents));
      Object.assign(tk, { status: 'settled', hits, multiplier, payoutCents: payout });
      this.persist(tk, 'settled');
      const credit = (attempt: number): Promise<unknown> =>
        this.wallet.transact(tk.userId, null, GAME, tx => tx.credit(payout, r.id, multiplier, `Comet Draw ${hits.length}/${tk.picks.length} hits`), { skipPlayCheck: true })
          .catch(err => { console.error('[OpenPlay comet] credit failed', err); if (attempt < 5) return new Promise(res => setTimeout(res, 200 * attempt)).then(() => credit(attempt + 1)); });
      void credit(1).then(() => this.emit('openplay:comet-draw:ticket', this.ticketView(tk), tk.userId));
    }
    this.history.unshift({ id: r.id, drawn: r.drawn!, hash: r.hash, seed: r.seed });
    if (this.history.length > COMET.historySize) this.history.length = COMET.historySize;
    void this.db.saveSharedRound(GAME, r.id, { drawn: r.drawn }, r.seed, r.hash);
  }

  async buy(userId: string, requestId: string, stakeCents: number, picks: number[]) {
    return this.wallet.transact(userId, requestId, GAME, tx => {
      const r = this.round;
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'Tickets are closed for this draw');
      if (r.tickets.has(userId)) throw new OpenPlayError(409, 'You already have a ticket for this draw');
      tx.debit(stakeCents, r.id, `Comet Draw ticket (${picks.length} picks)`);
      const tk: Ticket = { userId, picks, stakeCents, placedAt: this.now(), status: 'open' };
      r.tickets.set(userId, tk);
      this.persist(tk, 'active');
      return { ok: true, ticket: this.ticketView(tk) };
    });
  }

  async cancel(userId: string, requestId: string) {
    return this.wallet.transact(userId, requestId, GAME, tx => {
      const r = this.round;
      const tk = r.tickets.get(userId);
      if (!tk) throw new OpenPlayError(404, 'No ticket to cancel');
      if (r.phase !== 'betting' || this.now() >= r.bettingEndsAt) throw new OpenPlayError(409, 'The draw has started');
      tx.credit(tk.stakeCents, r.id, 1, 'Comet Draw ticket cancelled', 'refund');
      r.tickets.delete(userId);
      this.persist(tk, 'refunded');
      return { ok: true };
    }, { skipPlayCheck: true });
  }

  ticketView(t: Ticket) {
    return { roundId: this.round.id, picks: t.picks, amount: fromCents(t.stakeCents), status: t.status, hits: t.hits ?? null, multiplier: t.multiplier ?? null, payout: t.payoutCents !== undefined ? fromCents(t.payoutCents) : null };
  }

  publicRound() {
    const r = this.round;
    return { id: r.id, phase: r.phase, hash: r.hash, bettingEndsAt: r.bettingEndsAt, drawEndsAt: r.drawEndsAt, serverNow: this.now(), drawn: r.phase === 'drawing' ? r.drawn : null, tickets: r.tickets.size };
  }

  state(userId?: string) {
    const mine = userId ? this.round.tickets.get(userId) : undefined;
    return { round: this.publicRound(), history: this.history, myTicket: mine ? this.ticketView(mine) : null };
  }

  private persist(t: Ticket, status: 'active' | 'settled' | 'refunded') {
    void this.db.saveRound({ id: `${this.round.id}:${t.userId}`, userId: t.userId, game: GAME, status, createdAt: t.placedAt, updatedAt: this.now(), data: { roundId: this.round.id, ...t } });
  }
}

export function cometModule(wallet: OpenPlayWallet, db: OpenPlayDb, emit: (e: string, p: unknown, u?: string) => void, now?: () => number) {
  const engine = new CometEngine(wallet, db, emit, now);
  const mod: GameModule & { engine: CometEngine } = {
    id: GAME,
    engine,
    config: () => ({ game: GAME, name: OPENPLAY_GAMES[GAME].name, kind: 'keno', limits: limitsOf(GAME), numbers: KENO.numbers, drawn: KENO.drawn, maxPicks: KENO.maxPicks, bettingSeconds: COMET.bettingMs / 1000, drawSeconds: COMET.drawMs / 1000, paytables: publicPaytables(), rules: [...kenoRules(true), 'The SHA-256 hash of each draw’s server seed is shown while tickets are open; the seed is revealed afterwards.'] }),
    state: u => engine.state(u),
    actions: {
      buy: (u, rid, b) => {
        let picks: number[];
        try { picks = validatePicks(b.picks); } catch (e) { throw new OpenPlayError(400, (e as Error).message); }
        return engine.buy(u, rid, stakeOf(b, GAME, wallet), picks);
      },
      cancel: (u, rid) => engine.cancel(u, rid)
    },
    async restore(rows, ledger, users) {
      const n = await refundOrphans(wallet, db, GAME, rows, ledger, users);
      if (n) console.log(`[OpenPlay comet-draw] refunded ${n} ticket(s) interrupted by restart`);
    },
    tick: () => engine.tick()
  };
  return mod;
}
