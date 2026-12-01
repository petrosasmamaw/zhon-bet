// River Stones — step and cash out. The explorer hops up to 8 stones; each hop is one independent server draw
// that succeeds with probability p (by difficulty). Multiplier after n safe hops = ⌊100 × 0.96 / pⁿ⌋ / 100,
// so every cash-out point returns ≤ 96%. The outcome of a hop is decided only when the hop is requested,
// so there is no hidden crocodile layout to leak.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import type { OpenPlayDb } from '../db.js';
import { OpenPlayError, fromCents, mulCents } from '../money.js';
import { newId, randFloat } from '../rng.js';
import { SessionStore, limitsOf, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';

const GAME = 'river-stones';
export const RIVER = { steps: 8, R: 0.96, p: { easy: 0.88, medium: 0.78, hard: 0.66, hardcore: 0.52 } as Record<string, number> };
export type Difficulty = keyof typeof RIVER.p;

/** Multiplier table index = safe hops (0 → 1.00×). Hundredths, rounded down. */
export const riverTable = (p: number): number[] =>
  Array.from({ length: RIVER.steps + 1 }, (_, n) => (n === 0 ? 100 : Math.floor((100 * RIVER.R) / p ** n + 1e-9)));

interface Session { difficulty: string; stakeCents: number; steps: number; path: boolean[] }

export function riverStonesModule(wallet: OpenPlayWallet, db: OpenPlayDb, draw: () => number = randFloat) {
  const sessions = new SessionStore<Session>(db, GAME);
  const view = (s: Session & { roundId: string }) => {
    const t = riverTable(RIVER.p[s.difficulty]);
    return { roundId: s.roundId, difficulty: s.difficulty, amount: fromCents(s.stakeCents), steps: s.steps, multiplier: t[s.steps] / 100, nextMultiplier: s.steps < RIVER.steps ? t[s.steps + 1] / 100 : null, cashout: fromCents(payoutOf(s)) };
  };
  const payoutOf = (s: Session) => Math.min(mulCents(s.stakeCents, riverTable(RIVER.p[s.difficulty])[s.steps]), roundCapCents(GAME, s.stakeCents));

  const mod: GameModule & { sessions: SessionStore<Session> } = {
    id: GAME,
    sessions,
    config: () => ({
      game: GAME, name: OPENPLAY_GAMES[GAME].name, kind: 'step', limits: limitsOf(GAME), steps: RIVER.steps,
      difficulties: Object.entries(RIVER.p).map(([id, p]) => ({ id, safeChance: p, multipliers: riverTable(p).map(h => h / 100) })),
      rtp: RIVER.R,
      rules: [
        'Choose a difficulty and a stake, then help the explorer hop from stone to stone across the river.',
        `Each hop is safe with the chance shown for your difficulty (Easy ${RIVER.p.easy * 100}%, Medium ${RIVER.p.medium * 100}%, Hard ${RIVER.p.hard * 100}%, Hardcore ${RIVER.p.hardcore * 100}%). A crocodile ends the round and the stake is lost.`,
        `Cash out after any safe hop to win stake × the current multiplier. Reaching stone ${RIVER.steps} cashes out automatically.`,
        `Multiplier after n hops = ⌊100 × ${RIVER.R} ÷ pⁿ⌋ ÷ 100, so every cash-out point returns at most ${RIVER.R * 100}%.`,
        'Every hop is a fresh, independent draw on the server; an unfinished crossing is kept if you refresh.'
      ]
    }),
    state: userId => {
      const s = userId ? sessions.get(userId) : null;
      return { session: s ? view(s) : null };
    },
    actions: {
      start: async (userId, requestId, body) => {
        const difficulty = String(body.difficulty ?? 'easy');
        if (!Object.hasOwn(RIVER.p, difficulty)) throw new OpenPlayError(400, 'Unknown difficulty');
        const stake = stakeOf(body, GAME, wallet);
        return wallet.transact(userId, requestId, GAME, tx => {
          if (sessions.get(userId)) throw new OpenPlayError(409, 'Finish your current crossing first');
          const roundId = newId('river');
          tx.debit(stake, roundId, `River Stones ${difficulty}`);
          const s: Session = { difficulty, stakeCents: stake, steps: 0, path: [] };
          sessions.put(userId, roundId, s);
          return { session: view({ ...s, roundId }), balance: tx.user.balance };
        });
      },
      step: async (userId, requestId) =>
        wallet.transact(userId, requestId, GAME, tx => {
          const s = sessions.get(userId);
          if (!s) throw new OpenPlayError(409, 'No crossing in progress');
          const safe = draw() < RIVER.p[s.difficulty];
          const { roundId, ...data } = s;
          const next: Session = { ...data, path: [...s.path, safe], steps: safe ? s.steps + 1 : s.steps };
          if (!safe) {
            tx.credit(0, roundId, 0, `River Stones lost on stone ${s.steps + 1}`);
            sessions.close(userId, next);
            return { result: 'crocodile', stone: s.steps + 1, session: null, payout: 0, balance: tx.user.balance };
          }
          if (next.steps >= RIVER.steps) {
            const payout = payoutOf(next);
            tx.credit(payout, roundId, riverTable(RIVER.p[s.difficulty])[next.steps] / 100, `River Stones crossed (${next.steps} stones)`);
            sessions.close(userId, next);
            return { result: 'crossed', stone: next.steps, session: null, payout: fromCents(payout), balance: tx.user.balance };
          }
          sessions.put(userId, roundId, next);
          return { result: 'safe', stone: next.steps, session: view({ ...next, roundId }), balance: tx.user.balance };
        }, { skipPlayCheck: true }),
      cashout: async (userId, requestId) =>
        wallet.transact(userId, requestId, GAME, tx => {
          const s = sessions.get(userId);
          if (!s) throw new OpenPlayError(409, 'No crossing in progress');
          if (s.steps < 1) throw new OpenPlayError(409, 'Make at least one hop before cashing out');
          const payout = payoutOf(s);
          tx.credit(payout, s.roundId, riverTable(RIVER.p[s.difficulty])[s.steps] / 100, `River Stones cash-out at stone ${s.steps}`);
          const { roundId: _r, ...data } = s;
          sessions.close(userId, data);
          return { result: 'cashout', stone: s.steps, session: null, payout: fromCents(payout), balance: tx.user.balance };
        }, { skipPlayCheck: true })
    },
    async restore(rows) { sessions.restore(rows); }
  };
  return mod;
}
