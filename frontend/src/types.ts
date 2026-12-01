export type RiskLevel = 'easy' | 'medium' | 'hard' | 'hardcore';

export interface User {
  id: string;
  username: string;
  avatar: string;
  balance: number;
  createdAt: number;
  phone?: string;
  role?: 'user' | 'admin' | 'agent';
  email?: string;
  agent?: { holder: string; telebirr: string; cbe: string };
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: 'deposit' | 'withdraw' | 'refund' | 'adjust' | 'bet' | 'payout' | 'loss' | 'reset';
  game: 'jetx' | 'chicken' | 'sports' | 'wallet' | 'dice' | 'limbo' | 'coinflip' | 'wheel' | 'roulette' | 'plinko' | 'keno' | 'mines' | 'tower' | 'hilo';
  amount: number;
  multiplier?: number;
  profit?: number;
  balanceAfter: number;
  roundId?: string;
  timestamp: number;
  details?: string;
}

export type JetXPhase = 'PREPARING' | 'FLYING' | 'CRASHED';

export interface JetXBet {
  id: string;
  userId: string;
  username: string;
  avatar: string;
  betAmount: number;
  autoCashOut?: number | null;
  slot: 1 | 2; // Bet 1 or Bet 2
  cashedOut: boolean;
  cashedOutMultiplier?: number;
  payout?: number;
  crashed: boolean;
  timestamp: number;
  isBot?: boolean;
}

export interface JetXRoundInfo {
  roundId: string;
  roundNumber: number;
  phase: JetXPhase;
  multiplier: number;
  timeRemaining?: number; // During PREPARING (e.g. 5s -> 0s)
  crashPoint?: number; // Revealed only when CRASHED
  serverSeedHash: string;
  serverSeed?: string; // Revealed when CRASHED
  clientSeed: string;
  nonce: number;
  bets: JetXBet[];
}

export interface RecentRound {
  roundId: string;
  roundNumber: number;
  crashPoint: number;
  serverSeedHash: string;
  serverSeed: string;
  clientSeed: string;
  nonce: number;
  timestamp: number;
  /** Demo mode: the admin stopped this round early, so it ended before its provably-fair crash point */
  operatorStopped?: boolean;
}

export interface ChickenConfig {
  riskLevel: RiskLevel;
  totalSteps: number;
  trapCount: number;
  multipliers: number[];
}

export interface ChickenSession {
  sessionId: string;
  userId: string;
  riskLevel: RiskLevel;
  betAmount: number;
  currentStep: number;
  currentMultiplier: number;
  potentialPayout: number;
  status: 'active' | 'cashed_out' | 'busted';
  trapIndices?: number[]; // Revealed when completed/busted
  serverSeedHash: string;
  serverSeed?: string; // Revealed when finished
  clientSeed: string;
  nonce: number;
  startedAt: number;
  endedAt?: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  avatar: string;
  message: string;
  isSystem?: boolean;
  timestamp: number;
  badge?: string;
}

export interface CasinoStats {
  totalRounds: number;
  onlinePlayers: number;
  totalBetsPlaced: number;
  biggestMultiplier: number;
  biggestPayout: number;
}

export const CHICKEN_CONFIGS: Record<RiskLevel, { totalSteps: number; trapCount: number; multipliers: number[] }> = {
  easy: {
    totalSteps: 25,
    trapCount: 1,
    multipliers: [
      1.03, 1.07, 1.12, 1.18, 1.24, 1.31, 1.39, 1.48, 1.58, 1.69,
      1.82, 1.97, 2.14, 2.34, 2.58, 2.87, 3.23, 3.69, 4.31, 5.17,
      6.46, 8.62, 12.93, 25.86, 100.00
    ]
  },
  medium: {
    totalSteps: 22,
    trapCount: 3,
    multipliers: [
      1.14, 1.32, 1.54, 1.82, 2.18, 2.65, 3.28, 4.14, 5.33, 7.02,
      9.48, 13.20, 19.00, 28.50, 45.00, 76.00, 140.00, 290.00, 720.00, 2200.00,
      8500.00, 45000.00
    ]
  },
  hard: {
    totalSteps: 20,
    trapCount: 5,
    multipliers: [
      1.30, 1.75, 2.41, 3.42, 4.98, 7.48, 11.60, 18.70, 31.50, 56.00,
      106.00, 215.00, 475.00, 1150.00, 3100.00, 9800.00, 36000.00, 160000.00, 950000.00, 8500000.00
    ]
  },
  hardcore: {
    totalSteps: 15,
    trapCount: 10,
    multipliers: [
      2.85, 9.50, 38.00, 190.00, 1140.00, 8550.00, 85500.00, 1200000.00,
      25000000.00, 800000000.00, 9999999.00, 9999999.00, 9999999.00, 9999999.00, 9999999.00
    ]
  }
};

// ==========================================
// SPORTSBOOK (FOOTBALL)
// ==========================================

export type MatchStatus = 'upcoming' | 'live' | 'finished' | 'postponed';

export interface MarketSelection {
  key: string;
  name: string;
  odds: number;
}

export interface Market {
  key: string;
  name: string;
  group?: string; // main | goals | handicap | score | halves | combos
  selections: MarketSelection[];
}

export interface FootballLeague {
  id: string;
  name: string;
  country: string;
  flag: string;
  badge?: string;
  matchCount: number;
}

export interface FootballMatch {
  id: string;
  leagueId: string;
  leagueName: string;
  leagueBadge?: string;
  country: string;
  flag: string;
  round?: string;
  stage?: string;
  groupName?: string;
  season?: string;
  homeTeam: string;
  awayTeam: string;
  homeBadge?: string;
  awayBadge?: string;
  kickoff: string; // ISO UTC
  venue?: string;
  status: MatchStatus;
  rawStatus?: string;
  homeScore: number | null;
  awayScore: number | null;
  htHomeScore?: number | null;
  htAwayScore?: number | null;
  bettable: boolean;
  marketCount?: number;
  markets: Market[];
}

export type SelectionResult = 'pending' | 'won' | 'lost' | 'void';

export interface SportsBetSelection {
  matchId: string;
  matchName: string;
  leagueName: string;
  kickoff: string;
  marketKey: string;
  marketName: string;
  selectionKey: string;
  selectionName: string;
  odds: number;
  result: SelectionResult;
  finalScore?: string;
}

export interface SportsBet {
  id: string;
  userId: string;
  type: 'single' | 'multi';
  stake: number;
  totalOdds: number;
  potentialPayout: number;
  selections: SportsBetSelection[];
  status: SelectionResult;
  payout: number;
  placedAt: number;
  settledAt?: number;
}
