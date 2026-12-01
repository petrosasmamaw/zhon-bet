// ==========================================
// DEMO OUTCOME CONTROL (university project only)
// Only active when DEMO_MODE=true in backend/.env. Lets the admin force the next
// results of a game to be a player win or loss. Settings live in memory only, so
// every game goes back to "fair" when the server restarts. Rounds settled under a
// forced mode are flagged `operatorControlled` and tagged in the ledger.
// ==========================================

export type DemoMode = 'fair' | 'win' | 'lose';
export const DEMO_GAMES = ['chicken', 'dice', 'limbo', 'coinflip', 'wheel', 'roulette', 'plinko', 'keno', 'mines', 'tower', 'hilo'] as const;
export const DEMO_TAG = ' [demo-controlled]';

const modes = new Map<string, DemoMode>();

export const demoEnabled = () => process.env.DEMO_MODE === 'true';
export const demoMode = (game: string): DemoMode => (demoEnabled() ? modes.get(game) ?? 'fair' : 'fair');
export const allDemoModes = () => Object.fromEntries(DEMO_GAMES.map(g => [g, modes.get(g) ?? 'fair'])) as Record<string, DemoMode>;

export function setDemoMode(game: string, mode: unknown): DemoMode {
  if (!(DEMO_GAMES as readonly string[]).includes(game)) throw new Error('This game has no demo control');
  if (mode !== 'fair' && mode !== 'win' && mode !== 'lose') throw new Error('Mode must be fair, win or lose');
  if (mode === 'fair') modes.delete(game); else modes.set(game, mode);
  return mode;
}
