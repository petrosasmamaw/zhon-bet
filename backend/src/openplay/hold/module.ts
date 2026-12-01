// Hold-and-collect service: `spin` (paid base spin) and `respin` (one feature respin, no debit).
// The feature lives in a server session so a refresh or restart resumes it; it is paid once, when it ends.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import type { OpenPlayDb } from '../db.js';
import { OpenPlayError, fromCents } from '../money.js';
import { newId, randInt, type Rng } from '../rng.js';
import { SessionStore, limitsOf, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';
import { CELLS, HOLD_DEFS, RESPINS, baseSpin, buildHold, filled, holdPayX, publicHold, respin, type Cell, type HoldGame } from './engine.js';

interface Feature { stakeCents: number; cells: Cell[]; respins: number }

const built = new Map<string, HoldGame>();
export function holdGame(id: string): HoldGame {
  let g = built.get(id);
  if (!g) {
    const def = HOLD_DEFS.find(d => d.id === id);
    if (!def) throw new Error(`Unknown hold game ${id}`);
    g = buildHold(def);
    built.set(id, g);
  }
  return g;
}

function rulesFor(g: HoldGame): string[] {
  const special = Object.entries(g.labels ?? {}).map(([v, l]) => `${l} ${v}×`).join(', ');
  return [
    'Spin the 3×3 grid. Each cell can land a prize symbol showing a multiplier of your total bet.',
    `Three or more prize symbols start the feature: they lock in place and you get ${RESPINS} respins. Every new prize symbol locks and resets the respins to ${RESPINS}.`,
    'The feature ends when the respins run out or all 9 cells are filled; then every locked prize is paid.',
    ...(special ? [`Fixed prize symbols: ${special}.`] : []),
    ...(g.collectorWeight ? ['Collector symbols hold no prize of their own: at the end the coin total is multiplied by 1 + the number of collectors.'] : []),
    ...(g.fullBonus ? [`Filling all 9 cells adds the ${g.fullBonusLabel ?? 'full grid'} prize of ${g.fullBonus}× the bet.`] : []),
    'A base spin with fewer than three prize symbols does not pay.',
    `Theoretical return to player ${(g.rtp * 100).toFixed(2)}% (exact, from the published chances). Wins are capped at ${OPENPLAY_GAMES[g.id].maxWinX}× the bet.`,
    'Every cell is decided on the server with a cryptographic random generator; an unfinished feature is kept if you refresh.'
  ];
}

export function holdModule(id: string, wallet: OpenPlayWallet, db: OpenPlayDb, rng: Rng = randInt) {
  const g = holdGame(id);
  const sessions = new SessionStore<Feature>(db, id);
  const view = (f: Feature & { roundId: string }) => ({ roundId: f.roundId, cells: f.cells, respins: f.respins, amount: fromCents(f.stakeCents), filled: filled(f.cells), current: holdPayX(g, f.cells) });

  const mod: GameModule & { sessions: SessionStore<Feature>; game: HoldGame } = {
    id,
    game: g,
    sessions,
    config: () => ({ game: id, name: OPENPLAY_GAMES[id].name, kind: 'hold', limits: limitsOf(id), paytable: publicHold(g), rules: rulesFor(g) }),
    state: userId => {
      const f = userId ? sessions.get(userId) : null;
      return { feature: f ? view(f) : null };
    },
    actions: {
      spin: async (userId, requestId, body) => {
        const stake = stakeOf(body, id, wallet);
        return wallet.transact(userId, requestId, id, tx => {
          if (sessions.get(userId)) throw new OpenPlayError(409, 'Finish your respins first');
          const roundId = newId(id.split('-')[0]);
          tx.debit(stake, roundId, `${OPENPLAY_GAMES[id].name} spin`);
          const cells = baseSpin(g, rng);
          const n = filled(cells);
          if (n < 3) return { roundId, cells, feature: null, payout: 0, stake: fromCents(stake), balance: tx.user.balance };
          const f: Feature = { stakeCents: stake, cells, respins: RESPINS };
          sessions.put(userId, roundId, f);
          return { roundId, cells, feature: view({ ...f, roundId }), payout: 0, stake: fromCents(stake), balance: tx.user.balance };
        });
      },
      respin: async (userId, requestId) =>
        wallet.transact(userId, requestId, id, tx => {
          const f = sessions.get(userId);
          if (!f) throw new OpenPlayError(409, 'No feature in progress');
          const cells = f.cells.slice();
          const landed = respin(g, cells, rng);
          const respins = landed.length ? RESPINS : f.respins - 1;
          const next: Feature = { stakeCents: f.stakeCents, cells, respins };
          if (respins > 0 && filled(cells) < CELLS) {
            sessions.put(userId, f.roundId, next);
            return { roundId: f.roundId, landed, feature: view({ ...next, roundId: f.roundId }), done: false, payout: 0, balance: tx.user.balance };
          }
          const pay = holdPayX(g, cells);
          const payout = Math.min(f.stakeCents * pay.total, roundCapCents(id, f.stakeCents));
          tx.credit(payout, f.roundId, pay.total, `${OPENPLAY_GAMES[id].name} feature ${filled(cells)}/${CELLS}`);
          sessions.close(userId, next);
          return { roundId: f.roundId, landed, feature: { ...view({ ...next, roundId: f.roundId }), respins: 0 }, done: true, result: pay, payout: fromCents(payout), balance: tx.user.balance };
        }, { skipPlayCheck: true })
    },
    async restore(rows) { sessions.restore(rows); }
  };
  return mod;
}
