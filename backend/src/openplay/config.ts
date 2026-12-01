// OpenPlay server config — bet limits, paytables and RTP targets live here, never on the client.
// All money values are integer cents.

export interface OpenPlayGameConfig {
  id: string;
  name: string;
  enabled: boolean;
  /** true once the game is fully wired end-to-end (server + UI) */
  ready: boolean;
  minBetCents: number;
  maxBetCents: number;
  /** cap on a single payout */
  maxPayoutCents: number;
  /** theoretical return to player, for reporting */
  rtp: number;
}

const base = { enabled: true, minBetCents: 10, maxBetCents: 100_000, maxPayoutCents: 10_000_000 };

export const OPENPLAY_GAMES: Record<string, OpenPlayGameConfig> = {
  crash:         { ...base, id: 'crash', name: 'Crash', ready: true, rtp: 0.99 },
  plinko:        { ...base, id: 'plinko', name: 'Plinko', ready: false, rtp: 0.99 },
  mines:         { ...base, id: 'mines', name: 'Mines', ready: false, rtp: 0.99 },
  dino:          { ...base, id: 'dino', name: 'Dino Run', ready: false, rtp: 0.99 },
  limbo:         { ...base, id: 'limbo', name: 'Limbo', ready: false, rtp: 0.99 },
  dice:          { ...base, id: 'dice', name: 'Dice', ready: false, rtp: 0.99 },
  coinflip:      { ...base, id: 'coinflip', name: 'Coinflip', ready: false, rtp: 0.99 },
  keno:          { ...base, id: 'keno', name: 'Keno', ready: false, rtp: 0.99 },
  wheel:         { ...base, id: 'wheel', name: 'Wheel', ready: false, rtp: 0.98 },
  slots:         { ...base, id: 'slots', name: 'Slots', ready: false, rtp: 0.97 },
  roulette:      { ...base, id: 'roulette', name: 'Roulette', ready: false, rtp: 0.973 },
  blackjack:     { ...base, id: 'blackjack', name: 'Blackjack', ready: false, rtp: 0.995 },
  baccarat:      { ...base, id: 'baccarat', name: 'Baccarat', ready: false, rtp: 0.988 },
  'andar-bahar': { ...base, id: 'andar-bahar', name: 'Andar Bahar', ready: false, rtp: 0.97 },
  'teen-patti':  { ...base, id: 'teen-patti', name: 'Teen Patti', ready: false, rtp: 0.97 },
  matka:         { ...base, id: 'matka', name: 'Matka', ready: false, rtp: 0.95 },
  'video-poker': { ...base, id: 'video-poker', name: 'Video Poker', ready: false, rtp: 0.995 },
  'three-card':  { ...base, id: 'three-card', name: 'Three Card Poker', ready: false, rtp: 0.97 },
  caribbean:     { ...base, id: 'caribbean', name: 'Caribbean Stud', ready: false, rtp: 0.974 },
  'pai-gow':     { ...base, id: 'pai-gow', name: 'Pai Gow Poker', ready: false, rtp: 0.97 }
};

export const CRASH = {
  /** 1% of rounds bust instantly at 1.00x -> RTP 99% for any cash-out target */
  houseEdge: 0.01,
  /** multiplier(t) = e^(growth * seconds), same curve as the source game */
  growth: 0.1,
  /** hard cap so a round can't run forever (≈ 92s) */
  maxCrashHundredths: 1_000_000, // 10,000.00x
  bettingMs: 7000,
  crashedMs: 3500,
  tickMs: 50,
  minAutoCashoutHundredths: 101,
  maxAutoCashoutHundredths: 1_000_000,
  historySize: 40
};

export const gameKey = (id: string): `openplay-${string}` => `openplay-${id}`;
