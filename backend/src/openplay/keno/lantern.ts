// Lantern Draw — classic keno: the player picks 1–10 numbers and starts their own draw.
// One request = one complete round (debit, draw, credit) inside a single atomic wallet transaction.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import { OpenPlayError, fromCents, mulCents } from '../money.js';
import { newId, randInt, type Rng } from '../rng.js';
import { limitsOf, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';
import { KENO, drawNumbers, publicPaytables, settle, validatePicks } from './math.js';

export const kenoRules = (shared: boolean) => [
  `Pick 1 to ${KENO.maxPicks} numbers from 1–${KENO.numbers}. ${KENO.drawn} numbers are drawn.`,
  shared ? 'A new shared draw runs every 40 seconds; tickets close when the countdown ends.' : 'Press Draw to start your own draw instantly.',
  'Your win is stake × the multiplier for how many of your numbers were drawn (see the paytable for your pick count).',
  'Paytables are computed from the exact hypergeometric odds; each pick count returns 94.6–95.0%.',
  'Numbers are drawn with a cryptographic random generator on the server.'
];

const pickHint = (raw: unknown) => { try { return validatePicks(raw); } catch (e) { throw new OpenPlayError(400, (e as Error).message); } };

export function lanternModule(wallet: OpenPlayWallet, rng: Rng = randInt) {
  const game = 'lantern-draw';
  const mod: GameModule = {
    id: game,
    config: () => ({ game, name: OPENPLAY_GAMES[game].name, kind: 'keno', limits: limitsOf(game), numbers: KENO.numbers, drawn: KENO.drawn, maxPicks: KENO.maxPicks, paytables: publicPaytables(), rules: kenoRules(false) }),
    state: () => ({}),
    actions: {
      draw: async (userId, requestId, body) => {
        const stake = stakeOf(body, game, wallet);
        const picks = pickHint(body.picks);
        return wallet.transact(userId, requestId, game, tx => {
          const roundId = newId('lantern');
          tx.debit(stake, roundId, `Keno ${picks.length} pick${picks.length > 1 ? 's' : ''}`);
          const drawn = drawNumbers(rng);
          const { hits, multiplier } = settle(picks, drawn);
          const payout = Math.min(mulCents(stake, Math.round(multiplier * 100)), roundCapCents(game, stake));
          tx.credit(payout, roundId, multiplier, `Keno ${hits.length}/${picks.length} hits`);
          return { roundId, picks, drawn, hits, multiplier, stake: fromCents(stake), payout: fromCents(payout), balance: tx.user.balance };
        });
      }
    }
  };
  return mod;
}
