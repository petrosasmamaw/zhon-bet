// Router adapter for the crash games (Rocket Climb, Balloon Rise).
import { CRASH, OPENPLAY_GAMES } from '../config.js';
import type { OpenPlayDb } from '../db.js';
import { OpenPlayError } from '../money.js';
import { limitsOf, refundOrphans, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';
import { CrashEngine } from './engine.js';

const parseAuto = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new OpenPlayError(400, 'Invalid auto cash-out');
  return Math.round(n * 100);
};
const parseSlot = (raw: unknown) => (raw === undefined ? 1 : Number(raw));

export function crashModule(game: string, wallet: OpenPlayWallet, db: OpenPlayDb, emit: (e: string, p: unknown, u?: string) => void, now?: () => number) {
  const engine = new CrashEngine(game, wallet, db, emit, now);
  const mod: GameModule & { engine: CrashEngine } = {
    id: game,
    engine,
    config: () => ({
      game, name: OPENPLAY_GAMES[game].name, kind: 'crash', limits: limitsOf(game), slots: engine.slots,
      rtp: CRASH.R, growth: CRASH.growth, bettingSeconds: CRASH.bettingMs / 1000,
      minCashout: CRASH.minAutoCashoutHundredths / 100, maxMultiplier: CRASH.maxCrashHundredths / 100,
      rules: [
        `Place ${engine.slots > 1 ? 'one or two bets' : 'a bet'} during the ${CRASH.bettingMs / 1000}-second countdown.`,
        'The multiplier climbs from 1.00× until the round ends at a point decided before betting opened.',
        `Cash out any time from ${(CRASH.minAutoCashoutHundredths / 100).toFixed(2)}× to win stake × multiplier. If the round ends first, the bet is lost.`,
        'Auto cash-out pays out at your target the moment the multiplier reaches it.',
        `Crash point = max(1.00, ⌊100 × ${CRASH.R} / (1 − u)⌋ / 100) where u is a uniform number from HMAC-SHA256(server seed, round id). Return to player ${(CRASH.R * 100).toFixed(0)}% for any cash-out target.`,
        'The SHA-256 hash of the server seed is shown before betting; the seed is revealed after each round so anyone can verify it.'
      ]
    }),
    state: userId => engine.state(userId),
    actions: {
      bet: (u, rid, b) => engine.placeBet(u, rid, stakeOf(b, game, wallet), parseAuto(b.autoCashout), parseSlot(b.slot)),
      cancel: (u, rid, b) => engine.cancelBet(u, rid, parseSlot(b.slot)),
      cashout: (u, rid, b) => engine.cashout(u, rid, parseSlot(b.slot))
    },
    async restore(rows, ledger, users) {
      const n = await refundOrphans(wallet, db, game, rows, ledger, users, game === 'rocket-climb' ? ['crash'] : []);
      if (n) console.log(`[OpenPlay ${game}] refunded ${n} bet(s) interrupted by restart`);
    },
    tick: () => engine.tick()
  };
  return mod;
}
