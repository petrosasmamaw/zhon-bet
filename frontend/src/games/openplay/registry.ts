// OpenPlay game registry — the Free Games page renders straight from this list.
// Adding a game = adding one entry here (+ its server module). Presentation metadata only:
// odds, paytables and limits live on the server.

export type OpenPlayCategory = 'crash' | 'instant' | 'cards' | 'table' | 'lottery' | 'slots';
export type OpenPlaySource = 'A' | 'B' | 'C' | 'D';

export interface OpenPlayGame {
  id: string;
  name: string;
  tagline: string;
  category: OpenPlayCategory;
  source: OpenPlaySource;
  /** 'ready' = playable end-to-end; 'soon' = card shown, not yet wired */
  status: 'ready' | 'soon';
  /** poster palette */
  colors: [string, string, string];
}

export const OPENPLAY_CATEGORIES: { id: OpenPlayCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'crash', label: 'Crash' },
  { id: 'instant', label: 'Instant' },
  { id: 'cards', label: 'Cards' },
  { id: 'table', label: 'Table' },
  { id: 'lottery', label: 'Lottery' },
  { id: 'slots', label: 'Slots' }
];

export const OPENPLAY_GAMES: OpenPlayGame[] = [
  { id: 'crash', name: 'Crash', tagline: 'Ride the curve, cash out before it busts', category: 'crash', source: 'A', status: 'ready', colors: ['#0b1d33', '#f7931a', '#ffcc66'] },
  { id: 'plinko', name: 'Plinko', tagline: 'Drop the ball, chase the edge bins', category: 'instant', source: 'A', status: 'soon', colors: ['#1a0b33', '#c026d3', '#f0abfc'] },
  { id: 'mines', name: 'Mines', tagline: 'Find gems, dodge the mines', category: 'instant', source: 'A', status: 'soon', colors: ['#06231c', '#10b981', '#a7f3d0'] },
  { id: 'dino', name: 'Dino Run', tagline: 'Jump the cacti, stack the multiplier', category: 'crash', source: 'A', status: 'soon', colors: ['#1f1a0b', '#eab308', '#fef08a'] },
  { id: 'limbo', name: 'Limbo', tagline: 'Pick a target, beat the roll', category: 'instant', source: 'B', status: 'soon', colors: ['#0b1433', '#6366f1', '#c7d2fe'] },
  { id: 'dice', name: 'Dice', tagline: 'Slide the odds, roll over or under', category: 'instant', source: 'C', status: 'soon', colors: ['#0b2433', '#06b6d4', '#a5f3fc'] },
  { id: 'coinflip', name: 'Coinflip', tagline: 'Heads or tails, double or nothing', category: 'instant', source: 'C', status: 'soon', colors: ['#2a1a05', '#f59e0b', '#fde68a'] },
  { id: 'keno', name: 'Keno', tagline: 'Pick up to 10, watch the draw', category: 'lottery', source: 'C', status: 'soon', colors: ['#1d0b33', '#8b5cf6', '#ddd6fe'] },
  { id: 'wheel', name: 'Wheel', tagline: 'Spin the segments, pick your risk', category: 'instant', source: 'C', status: 'soon', colors: ['#330b1b', '#f43f5e', '#fecdd3'] },
  { id: 'slots', name: 'Slots', tagline: 'Five reels, ten lines, free spins', category: 'slots', source: 'C', status: 'soon', colors: ['#331a0b', '#f97316', '#fed7aa'] },
  { id: 'roulette', name: 'Roulette', tagline: 'European single-zero wheel', category: 'table', source: 'C', status: 'soon', colors: ['#0b2a14', '#16a34a', '#bbf7d0'] },
  { id: 'blackjack', name: 'Blackjack', tagline: 'Beat the dealer to 21', category: 'cards', source: 'C', status: 'soon', colors: ['#06251a', '#059669', '#a7f3d0'] },
  { id: 'baccarat', name: 'Baccarat', tagline: 'Player, Banker or Tie', category: 'cards', source: 'C', status: 'soon', colors: ['#2a0b0b', '#dc2626', '#fecaca'] },
  { id: 'andar-bahar', name: 'Andar Bahar', tagline: 'Which side hits the joker first?', category: 'cards', source: 'C', status: 'soon', colors: ['#2a0b26', '#db2777', '#fbcfe8'] },
  { id: 'teen-patti', name: 'Teen Patti', tagline: 'Three cards against the dealer', category: 'cards', source: 'C', status: 'soon', colors: ['#2a200b', '#ca8a04', '#fef08a'] },
  { id: 'matka', name: 'Matka', tagline: 'Pick digits, pannas and parity', category: 'lottery', source: 'C', status: 'soon', colors: ['#2a120b', '#ea580c', '#fed7aa'] },
  { id: 'video-poker', name: 'Video Poker', tagline: 'Jacks or Better, hold and draw', category: 'cards', source: 'D', status: 'soon', colors: ['#0b1a33', '#3b82f6', '#bfdbfe'] },
  { id: 'three-card', name: 'Three Card Poker', tagline: 'Ante, Play and Pair Plus', category: 'table', source: 'D', status: 'soon', colors: ['#0b2a2a', '#0d9488', '#99f6e4'] },
  { id: 'caribbean', name: 'Caribbean Stud', tagline: 'Five-card stud versus the house', category: 'table', source: 'D', status: 'soon', colors: ['#0b2433', '#0284c7', '#bae6fd'] },
  { id: 'pai-gow', name: 'Pai Gow Poker', tagline: 'Split seven cards into two hands', category: 'table', source: 'D', status: 'soon', colors: ['#200b33', '#9333ea', '#e9d5ff'] }
];

export const openplayView = (id: string) => `openplay-${id}` as const;
export const findOpenPlayGame = (view: string) => OPENPLAY_GAMES.find(g => openplayView(g.id) === view);

export const OPENPLAY_SOURCES: Record<OpenPlaySource, { repo: string; url: string; commit: string; author: string; license: string }> = {
  A: { repo: 'tanh1c/stake-originals-clone', url: 'https://github.com/tanh1c/stake-originals-clone', commit: '7f70658', author: 'tanh1c', license: 'MIT (stated in README; no LICENSE file)' },
  B: { repo: 'midoria00/stake-originals-clone', url: 'https://github.com/midoria00/stake-originals-clone', commit: '43e371d', author: 'midoria00', license: 'MIT (stated in README; no LICENSE file)' },
  C: { repo: 'jushkar/My-casino', url: 'https://github.com/jushkar/My-casino', commit: '0e2c531', author: 'jushkar', license: 'MIT (LICENSE file)' },
  D: { repo: 'comprofix/videocasino', url: 'https://github.com/comprofix/videocasino', commit: '99d554e', author: 'Matthew McKinnon (comprofix)', license: 'MIT (LICENSE file)' }
};
