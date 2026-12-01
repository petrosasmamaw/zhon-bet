// Pocket Wheel 12 — mini roulette with 13 pockets (0–12). One request = one spin with up to 20 chips.
// Straight 12×, 4-number groups 3×, 6-number groups 2× (stake included). Zero loses every group bet,
// so each bet returns exactly 12/13 ≈ 92.31%.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import { OpenPlayError, fromCents, parseStakeCents } from '../money.js';
import { newId, randInt, type Rng } from '../rng.js';
import { limitsOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';

const GAME = 'pocket-wheel';
export const POCKETS = 13;
export const RED = new Set([1, 4, 5, 8, 9, 12]);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** Group bets: id → { label, numbers, pays (× stake, stake included) } */
export const GROUPS: Record<string, { label: string; numbers: number[]; pays: number }> = {
  low: { label: '1–6', numbers: range(1, 6), pays: 2 },
  high: { label: '7–12', numbers: range(7, 12), pays: 2 },
  odd: { label: 'Odd', numbers: range(1, 12).filter(n => n % 2), pays: 2 },
  even: { label: 'Even', numbers: range(1, 12).filter(n => n % 2 === 0), pays: 2 },
  red: { label: 'Red', numbers: [...RED], pays: 2 },
  black: { label: 'Black', numbers: range(1, 12).filter(n => !RED.has(n)), pays: 2 },
  q1: { label: '1–4', numbers: range(1, 4), pays: 3 },
  q2: { label: '5–8', numbers: range(5, 8), pays: 3 },
  q3: { label: '9–12', numbers: range(9, 12), pays: 3 },
  c1: { label: 'Column 1', numbers: [1, 4, 7, 10], pays: 3 },
  c2: { label: 'Column 2', numbers: [2, 5, 8, 11], pays: 3 },
  c3: { label: 'Column 3', numbers: [3, 6, 9, 12], pays: 3 }
};
export const STRAIGHT_PAYS = 12;
export const MAX_CHIPS = 20;

export interface Chip { bet: string; cents: number }

/** bet = "n:<0..12>" or a GROUPS id */
export function chipPays(bet: string, pocket: number): number {
  if (bet.startsWith('n:')) return Number(bet.slice(2)) === pocket ? STRAIGHT_PAYS : 0;
  const g = GROUPS[bet];
  return g && g.numbers.includes(pocket) ? g.pays : 0;
}

export function parseChips(raw: unknown, minCents: number, maxCents: number): Chip[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_CHIPS) throw new OpenPlayError(400, `Place 1–${MAX_CHIPS} bets`);
  const merged = new Map<string, number>();
  for (const c of raw) {
    const bet = String((c as { bet?: unknown })?.bet ?? '');
    const ok = /^n:(\d|1[0-2])$/.test(bet) || Object.hasOwn(GROUPS, bet);
    if (!ok) throw new OpenPlayError(400, 'Unknown bet');
    const cents = parseStakeCents((c as { amount?: unknown }).amount);
    if (cents < minCents) throw new OpenPlayError(400, `Each bet must be at least ${fromCents(minCents)}`);
    merged.set(bet, (merged.get(bet) ?? 0) + cents);
  }
  const chips = [...merged].map(([bet, cents]) => ({ bet, cents }));
  const total = chips.reduce((a, c) => a + c.cents, 0);
  if (total > maxCents) throw new OpenPlayError(400, `Total bet must be at most ${fromCents(maxCents)}`);
  return chips;
}

export function pocketWheelModule(wallet: OpenPlayWallet, rng: Rng = randInt) {
  const g = OPENPLAY_GAMES[GAME];
  const mod: GameModule = {
    id: GAME,
    config: () => ({
      game: GAME, name: g.name, kind: 'table', limits: limitsOf(GAME), pockets: POCKETS, red: [...RED], maxChips: MAX_CHIPS,
      bets: [{ id: 'n:<0-12>', label: 'Single number', pays: STRAIGHT_PAYS }, ...Object.entries(GROUPS).map(([id, x]) => ({ id, label: x.label, numbers: x.numbers, pays: x.pays }))],
      rtp: 12 / 13,
      rules: [
        'The wheel has 13 pockets: 0 (green) and 1–12. Place up to 20 chips, then spin.',
        `A single number pays ${STRAIGHT_PAYS}× the chip (stake included).`,
        '4-number bets (1–4, 5–8, 9–12, columns) pay 3×; 6-number bets (1–6, 7–12, odd, even, red, black) pay 2×.',
        'Zero loses every group bet. Every bet returns 12/13 ≈ 92.3% over the long run.',
        'The winning pocket is chosen on the server with a cryptographic random generator.'
      ]
    }),
    state: () => ({}),
    actions: {
      spin: async (userId, requestId, body) => {
        const chips = parseChips(body.bets, g.minBetCents, g.maxBetCents);
        const total = chips.reduce((a, c) => a + c.cents, 0);
        return wallet.transact(userId, requestId, GAME, tx => {
          const roundId = newId('wheel');
          tx.debit(total, roundId, `Pocket Wheel ${chips.length} bet${chips.length > 1 ? 's' : ''}`);
          const pocket = rng(POCKETS);
          const results = chips.map(c => ({ bet: c.bet, amount: fromCents(c.cents), win: fromCents(c.cents * chipPays(c.bet, pocket)) }));
          const won = Math.min(chips.reduce((a, c) => a + c.cents * chipPays(c.bet, pocket), 0), roundCapCents(GAME, total));
          tx.credit(won, roundId, total ? Math.round((won / total) * 100) / 100 : 0, `Pocket ${pocket}`);
          return { roundId, pocket, color: pocket === 0 ? 'green' : RED.has(pocket) ? 'red' : 'black', results, stake: fromCents(total), payout: fromCents(won), balance: tx.user.balance };
        });
      }
    }
  };
  return mod;
}
