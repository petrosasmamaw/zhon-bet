// OpenPlay server config — bet limits, paytables and RTP targets live here, never on the client.
// All money values are integer cents. Game-specific math lives next to each game (slots/games, keno/math…)
// and is exposed to the UI only through the /config endpoint, so the rules modal and the math are one source.

export type OpenPlayKind = 'crash' | 'keno' | 'table' | 'step' | 'slot' | 'hold';

export interface OpenPlayGameConfig {
  id: string;
  name: string;
  kind: OpenPlayKind;
  enabled: boolean;
  /** true once the game is fully wired end-to-end (server + UI) */
  ready: boolean;
  minBetCents: number;
  maxBetCents: number;
  /** cap on what one round can pay in total */
  maxPayoutCents: number;
  /** for slot / hold games: cap as a multiple of the stake (applied together with maxPayoutCents) */
  maxWinX?: number;
  /** theoretical return to player, for reporting */
  rtp: number;
}

const limits = { enabled: true, ready: true, minBetCents: 10, maxBetCents: 100_000 };
const flatCap = { maxPayoutCents: 1_000_000_000 }; // $10,000,000 = max bet × the 10 000× crash ceiling, so the cap never bends the RTP
const xCap = { maxPayoutCents: 500_000_000, maxWinX: 5000 }; // 5000× the stake (max bet × 5000)

export const OPENPLAY_GAMES: Record<string, OpenPlayGameConfig> = {
  'rocket-climb':   { ...limits, ...flatCap, id: 'rocket-climb', name: 'Rocket Climb', kind: 'crash', rtp: 0.96 },
  'balloon-rise':   { ...limits, ...flatCap, id: 'balloon-rise', name: 'Balloon Rise', kind: 'crash', rtp: 0.96 },
  'comet-draw':     { ...limits, ...flatCap, id: 'comet-draw', name: 'Comet Draw', kind: 'keno', rtp: 0.95 },
  'lantern-draw':   { ...limits, ...flatCap, id: 'lantern-draw', name: 'Lantern Draw', kind: 'keno', rtp: 0.95 },
  'pocket-wheel':   { ...limits, ...flatCap, id: 'pocket-wheel', name: 'Pocket Wheel 12', kind: 'table', rtp: 12 / 13 },
  'river-stones':   { ...limits, ...flatCap, id: 'river-stones', name: 'River Stones', kind: 'step', rtp: 0.96 },
  'coffee-harvest': { ...limits, ...xCap, id: 'coffee-harvest', name: 'Coffee Harvest', kind: 'slot', rtp: 0.95 },
  'neon-arcade':    { ...limits, ...xCap, id: 'neon-arcade', name: 'Neon Arcade', kind: 'slot', rtp: 0.95 },
  'pixel-garden':   { ...limits, ...xCap, id: 'pixel-garden', name: 'Pixel Garden', kind: 'slot', rtp: 0.95 },
  'orbit-gems':     { ...limits, ...xCap, id: 'orbit-gems', name: 'Orbit Gems', kind: 'slot', rtp: 0.95 },
  'volcano-forge':  { ...limits, ...xCap, id: 'volcano-forge', name: 'Volcano Forge', kind: 'slot', rtp: 0.95 },
  'deep-reef':      { ...limits, ...xCap, id: 'deep-reef', name: 'Deep Reef', kind: 'slot', rtp: 0.95 },
  'desert-caravan': { ...limits, ...xCap, id: 'desert-caravan', name: 'Desert Caravan', kind: 'slot', rtp: 0.95 },
  'arctic-aurora':  { ...limits, ...xCap, id: 'arctic-aurora', name: 'Arctic Aurora', kind: 'slot', rtp: 0.95 },
  'night-market':   { ...limits, ...xCap, id: 'night-market', name: 'Night Market', kind: 'slot', rtp: 0.95 },
  'robot-workshop': { ...limits, ...xCap, id: 'robot-workshop', name: 'Robot Workshop', kind: 'hold', rtp: 0.95 },
  'blue-nile-falls':{ ...limits, ...xCap, id: 'blue-nile-falls', name: 'Blue Nile Falls', kind: 'hold', rtp: 0.95 },
  'cloud-kingdom':  { ...limits, ...xCap, id: 'cloud-kingdom', name: 'Cloud Kingdom', kind: 'hold', rtp: 0.95 }
};

/** Shared crash math: point = max(1.00, floor(100·R / (1 − u)) / 100), u ~ U[0,1) from HMAC(seed). */
export const CRASH = {
  R: 0.96,
  /** multiplier(t) = e^(growth · seconds) */
  growth: 0.1,
  /** hard cap so a round can't run forever (≈ 92 s) */
  maxCrashHundredths: 1_000_000, // 10,000.00x
  bettingMs: 7000,
  crashedMs: 3500,
  tickMs: 50,
  minAutoCashoutHundredths: 101,
  maxAutoCashoutHundredths: 1_000_000,
  historySize: 40
};

/** Crash variants: Balloon Rise lets a player hold two independent bets in the same round. */
export const CRASH_GAMES: Record<string, { slots: number }> = {
  'rocket-climb': { slots: 1 },
  'balloon-rise': { slots: 2 }
};

/** Cap for one round: the flat cap, and for slot-type games maxWinX × stake. */
export function roundCapCents(game: string, stakeCents: number): number {
  const g = OPENPLAY_GAMES[game];
  return g.maxWinX ? Math.min(g.maxPayoutCents, stakeCents * g.maxWinX) : g.maxPayoutCents;
}

export const gameKey = (id: string): `openplay-${string}` => `openplay-${id}`;
