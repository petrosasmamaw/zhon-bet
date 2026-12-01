// OpenPlay game registry — the Free Games page renders straight from this list.
// Presentation metadata only: odds, paytables and limits live on the server (GET /api/openplay/:game/config).

export type OpenPlayCategory = 'crash' | 'lottery' | 'table' | 'instant' | 'slots' | 'hold';
export type OpenPlayKind = 'crash' | 'keno' | 'wheel' | 'step' | 'slot' | 'hold';
export type OpenPlaySource = 'R' | 'T' | 'C' | 'A' | 'S';

export interface OpenPlayGame {
  id: string;
  name: string;
  tagline: string;
  category: OpenPlayCategory;
  kind: OpenPlayKind;
  /** open-source projects whose code or flow this game builds on (see THIRD_PARTY_LICENSES.md) */
  sources: OpenPlaySource[];
  /** 'ready' = playable end-to-end against the server */
  status: 'ready' | 'soon';
  /** poster palette [background, accent, highlight] */
  colors: [string, string, string];
}

export const OPENPLAY_CATEGORIES: { id: OpenPlayCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'crash', label: 'Crash' },
  { id: 'slots', label: 'Slots' },
  { id: 'hold', label: 'Hold & Collect' },
  { id: 'lottery', label: 'Keno' },
  { id: 'table', label: 'Table' },
  { id: 'instant', label: 'Step' }
];

export const OPENPLAY_GAMES: OpenPlayGame[] = [
  { id: 'rocket-climb', name: 'Rocket Climb', tagline: 'Ride the climb, cash out before it blows', category: 'crash', kind: 'crash', sources: ['A'], status: 'ready', colors: ['#0b1d33', '#f7931a', '#ffcc66'] },
  { id: 'balloon-rise', name: 'Balloon Rise', tagline: 'Two bets, one balloon — pop or profit', category: 'crash', kind: 'crash', sources: ['A'], status: 'ready', colors: ['#2a0b1e', '#ff5d8f', '#ffd6e7'] },
  { id: 'comet-draw', name: 'Comet Draw', tagline: 'Shared keno draw every 40 seconds', category: 'lottery', kind: 'keno', sources: ['C'], status: 'ready', colors: ['#0b0f33', '#6c8cff', '#d6e0ff'] },
  { id: 'lantern-draw', name: 'Lantern Draw', tagline: 'Pick up to 10, light the lanterns', category: 'lottery', kind: 'keno', sources: ['C'], status: 'ready', colors: ['#2a0b05', '#ff6a3d', '#ffd59a'] },
  { id: 'pocket-wheel', name: 'Pocket Wheel 12', tagline: 'Thirteen pockets, quick-fire table', category: 'table', kind: 'wheel', sources: ['C'], status: 'ready', colors: ['#06251a', '#e8c26a', '#fff1c4'] },
  { id: 'river-stones', name: 'River Stones', tagline: 'Hop the stones, dodge the crocodile', category: 'instant', kind: 'step', sources: ['S', 'A'], status: 'ready', colors: ['#06283a', '#33c3a0', '#c8f7e8'] },
  { id: 'coffee-harvest', name: 'Coffee Harvest', tagline: '3×3 reels, 5 lines of fresh beans', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#2a1608', '#c47a3a', '#ffe0b8'] },
  { id: 'neon-arcade', name: 'Neon Arcade', tagline: '3×3 retro reels with a wild', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#14052a', '#ff3df2', '#7af7ff'] },
  { id: 'pixel-garden', name: 'Pixel Garden', tagline: '8-bit blooms with 1–5× multipliers', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#0b2a12', '#5bd45b', '#f9f871'] },
  { id: 'orbit-gems', name: 'Orbit Gems', tagline: '27 ways through a ring of gems', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#0b0b2a', '#8a5cff', '#7af7ff'] },
  { id: 'volcano-forge', name: 'Volcano Forge', tagline: '27 ways with molten multipliers', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#2a0805', '#ff4d1a', '#ffd166'] },
  { id: 'deep-reef', name: 'Deep Reef', tagline: '5×3 reels, 5 lines under the sea', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#03213a', '#1fb6ff', '#a6f0ff'] },
  { id: 'desert-caravan', name: 'Desert Caravan', tagline: '20 lines, wild camels and oasis scatters', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#2a1a05', '#f2a541', '#ffe7b0'] },
  { id: 'arctic-aurora', name: 'Arctic Aurora', tagline: '20 lines with aurora free spins', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#04182a', '#3df2c2', '#c7b8ff'] },
  { id: 'night-market', name: 'Night Market', tagline: '20 lines and an expanding lantern wild', category: 'slots', kind: 'slot', sources: ['R', 'T'], status: 'ready', colors: ['#1a0b2a', '#ff9f1c', '#ff5d8f'] },
  { id: 'robot-workshop', name: 'Robot Workshop', tagline: 'Lock the gears, fill the grid', category: 'hold', kind: 'hold', sources: ['C'], status: 'ready', colors: ['#0f1a24', '#7ad3ff', '#ffd166'] },
  { id: 'blue-nile-falls', name: 'Blue Nile Falls', tagline: 'Hold the pearls, chase three prizes', category: 'hold', kind: 'hold', sources: ['C'], status: 'ready', colors: ['#032a2e', '#25c2d9', '#ffe08a'] },
  { id: 'cloud-kingdom', name: 'Cloud Kingdom', tagline: 'Stars, respins and a castle collector', category: 'hold', kind: 'hold', sources: ['C'], status: 'ready', colors: ['#0e1a3a', '#9ac4ff', '#ffe27a'] }
];

export const openplayView = (id: string) => `openplay-${id}` as const;
/** `openplay-crash` was the first build's route; keep old links working. */
export const findOpenPlayGame = (view: string) => OPENPLAY_GAMES.find(g => openplayView(g.id) === (view === 'openplay-crash' ? 'openplay-rocket-climb' : view));

export const OPENPLAY_SOURCES: Record<OpenPlaySource, { repo: string; url: string; commit: string; author: string; license: string; use: string }> = {
  R: { repo: 'schmooky/pixi-reels', url: 'https://github.com/schmooky/pixi-reels', commit: 'e432bc9', author: 'schmooky', license: 'MIT', use: 'Reel engine (npm pixi-reels) for all nine slots' },
  T: { repo: 'JohannesL2/slot-game', url: 'https://github.com/JohannesL2/slot-game', commit: 'fe24add', author: 'JohannesL2', license: 'MIT code (art CC-BY 4.0 — not used)', use: 'Reference for paylines and spin flow; all art is original' },
  C: { repo: 'jushkar/My-casino', url: 'https://github.com/jushkar/My-casino', commit: '0e2c531', author: 'jushkar', license: 'MIT', use: 'Reference for keno, wheel and hold-and-win flows' },
  A: { repo: 'tanh1c/stake-originals-clone', url: 'https://github.com/tanh1c/stake-originals-clone', commit: '7f70658', author: 'tanh1c', license: 'MIT (stated in README; no LICENSE file)', use: 'Crash curve and betting panel layout' },
  S: { repo: 'linuxnicola007/Chicken-Road-Game', url: 'https://github.com/linuxnicola007/Chicken-Road-Game', commit: 'c228aae', author: 'linuxnicola007', license: 'MIT', use: 'Step / cash-out flow only (own math, RNG and art)' }
};
