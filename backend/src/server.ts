import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import type { 
  User, 
  WalletTransaction, 
  JetXPhase, 
  JetXBet, 
  JetXRoundInfo, 
  RecentRound, 
  RiskLevel, 
  ChickenSession, 
  ChatMessage, 
  CasinoStats 
} from './types.js';
import { registerSportsRoutes, bets as sportsBets } from './sports.js';
import { Store, type Account } from './store.js';
import { registerPlatform, seedAdmin, seedAnnouncements, cookieToken } from './platform.js';
import { demoEnabled, demoMode, allDemoModes, setDemoMode, DEMO_TAG } from './demo.js';
import { registerOriginalsRoutes } from './originals.js';
import { registerOpenPlay } from './openplay/index.js';
import { applySecurity, authGuards, jsonBody, finalErrorHandler, hardenSocket } from './security.js';

// ==========================================
// CONFIG (loaded from backend/.env)
// ==========================================

const PORT = Number(process.env.PORT) || 6000;

// CORS policy: only the frontend on ports 2000 and 2001 may call this API.
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS ||
  'http://localhost:2000,http://localhost:2001,http://127.0.0.1:2000,http://127.0.0.1:2001')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (no Origin header, e.g. curl / health checks)
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-session-token'],
  credentials: true
};

/** Shared stake rule for JetX / Chicken (same limits as the Originals): finite, whole cents, within range. */
const BET_MIN = 0.1;
const BET_MAX = 10_000;
function isValidBetAmount(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= BET_MIN && v <= BET_MAX && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
}

const app = express();
applySecurity(app);
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
    credentials: true
  },
  maxHttpBufferSize: 32 * 1024
});
hardenSocket(io);

app.use(cors(corsOptions));
jsonBody(app);
authGuards(app);

// ==========================================
// IN-MEMORY STORAGE & ATOMIC LEDGER
// ==========================================

type UserAccount = Account;

const store = new Store();
const { users, tokenToUserId, ledger } = store.state;
const userLocks = new Map<string, Promise<void>>();
const chatMessages: ChatMessage[] = [];

// Helper for atomic user operations (prevents race conditions)
async function withUserLock<T>(userId: string, task: (user: UserAccount) => Promise<T> | T): Promise<T> {
  const currentLock = userLocks.get(userId) || Promise.resolve();
  let release: () => void;
  const nextLock = new Promise<void>((res) => { release = res; });
  userLocks.set(userId, currentLock.then(() => nextLock));

  await currentLock;
  try {
    const user = users.get(userId);
    if (!user) {
      throw new Error('User not found');
    }
    const result = await task(user);
    return result;
  } finally {
    release!();
  }
}

// Bot personas for live multiplayer atmosphere
const BOT_NAMES = [
  'NeonSamurai', 'CyberGhost', 'GlitchQueen', 'ZeroCool', 'VoxelAce',
  'PulseDriver', 'Kira_99', 'NexusRunner', 'BitHacker', 'Solaris',
  'HyperNova', 'QuantumDrift', 'AeroX', 'VoidWalker', 'MatrixRebel'
];
const BOT_AVATARS = [
  'bot', 'ghost', 'zap', 'orbit', 'rocket', 'flame', 'gem', 'crown', 'glasses', 'sparkles', 'target', 'cpu'
];

// Auth Middleware
function authenticateUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization;
  const header = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : (req.headers['x-session-token'] as string | undefined);
  const cookie = cookieToken(req);
  // Prefer the header; fall back to the httpOnly cookie when the header is missing or stale
  const token = header && tokenToUserId.has(header) ? header : cookie && tokenToUserId.has(cookie) ? cookie : header || cookie;

  if (!token) {
    res.status(401).json({ error: 'Missing authentication token' });
    return;
  }
  (req as unknown as { token: string }).token = token;
  const userId = tokenToUserId.get(token);
  if (!userId || !users.has(userId) || users.get(userId)!.status !== 'active') {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  (req as unknown as { user: UserAccount }).user = users.get(userId)!;
  next();
}

// ==========================================
// PROVABLY FAIR RNG LOGIC
// ==========================================

export function generateServerSeed(): { serverSeed: string; serverSeedHash: string } {
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
  return { serverSeed, serverSeedHash };
}

export function calculateJetXCrashPoint(serverSeed: string, clientSeed: string, nonce: number): number {
  const hmac = crypto.createHmac('sha256', serverSeed);
  hmac.update(`${clientSeed}:${nonce}`);
  const hash = hmac.digest('hex');

  // Take first 52 bits (13 hex characters)
  const hashInt = parseInt(hash.substring(0, 13), 16);
  const max52Bits = Math.pow(2, 52); // 4503599627370496

  // 3% instant crash edge (house edge)
  if (hashInt % 33 === 0) {
    return 1.00;
  }

  // Provably fair crash point formula
  const crashPoint = (100 * max52Bits - hashInt) / (max52Bits - hashInt) / 100;
  const clamped = Math.max(1.00, Math.floor(crashPoint * 100) / 100);
  
  // Cap at 1000.00x max multiplier
  return Math.min(1000.00, clamped);
}

export function generateChickenTraps(serverSeed: string, clientSeed: string, nonce: number, totalSteps: number, trapCount: number): number[] {
  const hmac = crypto.createHmac('sha256', serverSeed);
  hmac.update(`chicken:${clientSeed}:${nonce}`);
  const hash = hmac.digest('hex');

  const availableIndices = Array.from({ length: totalSteps }, (_, i) => i);
  const trapIndices: number[] = [];

  for (let i = 0; i < trapCount; i++) {
    const chunk = hash.substring((i * 4) % (hash.length - 4), ((i * 4) % (hash.length - 4)) + 4);
    const val = parseInt(chunk, 16);
    const pickIdx = val % availableIndices.length;
    trapIndices.push(availableIndices[pickIdx]);
    availableIndices.splice(pickIdx, 1);
  }

  return trapIndices.sort((a, b) => a - b);
}

// Chicken Risk Multiplier Tables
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
// JETX GAME ENGINE & STATE MACHINE
// ==========================================

class JetXEngine {
  public roundNumber: number = 1042;
  public roundId: string = 'jx_' + crypto.randomBytes(8).toString('hex');
  public phase: JetXPhase = 'PREPARING';
  public multiplier: number = 1.00;
  public prepTimeRemaining: number = 5.0;
  public crashPoint: number = 2.45;
  
  public serverSeed: string = '';
  public serverSeedHash: string = '';
  public clientSeed: string = '0000000000000000000453b342770a39c723f5b5';
  public nonce: number = 1042;

  public activeBets: Map<string, JetXBet> = new Map();
  public recentRounds: RecentRound[] = [];
  public stats: CasinoStats = {
    totalRounds: 1042,
    onlinePlayers: 48,
    totalBetsPlaced: 8420,
    biggestMultiplier: 428.50,
    biggestPayout: 18450.00
  };

  private flightStartTime: number = 0;
  private loopInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.initRecentRounds();
    this.startNewRound(true);
    this.startMainLoop();
  }

  private initRecentRounds() {
    // Generate authentic historical seeds for initial display
    const sampleMultipliers = [1.24, 3.82, 1.02, 12.50, 1.88, 2.05, 54.30, 1.15, 4.12, 1.00, 1.95, 8.44, 2.70, 16.20, 1.45];
    for (let i = 0; i < sampleMultipliers.length; i++) {
      const { serverSeed, serverSeedHash } = generateServerSeed();
      this.recentRounds.push({
        roundId: 'jx_hist_' + (1000 + i),
        roundNumber: 1025 + i,
        crashPoint: sampleMultipliers[i],
        serverSeed,
        serverSeedHash,
        clientSeed: this.clientSeed,
        nonce: 1025 + i,
        timestamp: Date.now() - (sampleMultipliers.length - i) * 20000
      });
    }
  }

  public startNewRound(initial: boolean = false) {
    if (!initial) {
      this.roundNumber++;
      this.nonce = this.roundNumber;
      this.stats.totalRounds = this.roundNumber;
    }

    const { serverSeed, serverSeedHash } = generateServerSeed();
    this.serverSeed = serverSeed;
    this.serverSeedHash = serverSeedHash;
    this.crashPoint = calculateJetXCrashPoint(this.serverSeed, this.clientSeed, this.nonce);
    this.roundId = 'jx_' + crypto.randomBytes(8).toString('hex');
    this.phase = 'PREPARING';
    this.prepTimeRemaining = 5.0;
    this.multiplier = 1.00;
    this.activeBets.clear();

    // Spawn simulated bot bets for realistic multiplayer action
    this.spawnBotBets();

    io.emit('jetx:round_prep', this.getPublicRoundInfo());
    io.emit('stats:update', this.stats);
  }

  private spawnBotBets() {
    const botCount = 6 + crypto.randomInt(8);
    const shuffled = [...BOT_NAMES];
    for (let j = shuffled.length - 1; j > 0; j--) { const k = crypto.randomInt(j + 1); [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]]; }

    for (let i = 0; i < botCount; i++) {
      const name = shuffled[i % shuffled.length];
      const avatar = BOT_AVATARS[i % BOT_AVATARS.length];
      const betAmount = [5, 10, 20, 25, 50, 100, 250][crypto.randomInt(7)];
      const autoCashOut = crypto.randomInt(10) >= 4 ? +(1.2 + crypto.randomInt(600) / 100).toFixed(2) : null;
      
      const betId = 'bet_bot_' + crypto.randomBytes(6).toString('hex');
      const bet: JetXBet = {
        id: betId,
        userId: 'bot_' + name,
        username: name,
        avatar,
        betAmount,
        autoCashOut,
        slot: 1,
        cashedOut: false,
        crashed: false,
        timestamp: Date.now(),
        isBot: true
      };
      this.activeBets.set(betId, bet);
    }
  }

  private startMainLoop() {
    const TICK_RATE_MS = 50; // 20 FPS server ticks for silky multiplier growth
    this.loopInterval = setInterval(() => {
      this.tick();
    }, TICK_RATE_MS);
  }

  private tick() {
    if (this.phase === 'PREPARING') {
      this.prepTimeRemaining -= 0.05;
      if (this.prepTimeRemaining <= 0) {
        this.phase = 'FLYING';
        this.flightStartTime = Date.now();
        this.multiplier = 1.00;
        io.emit('jetx:takeoff', {
          roundId: this.roundId,
          multiplier: 1.00,
          bets: Array.from(this.activeBets.values())
        });
      } else {
        io.emit('jetx:prep_tick', {
          timeRemaining: Math.max(0, +this.prepTimeRemaining.toFixed(2))
        });
      }
    } else if (this.phase === 'FLYING') {
      const elapsedSeconds = (Date.now() - this.flightStartTime) / 1000;
      
      // Exponential curve: multiplier = e^(0.06 * seconds)
      const currentMulti = Math.max(1.00, +(Math.exp(0.065 * elapsedSeconds)).toFixed(2));
      this.multiplier = currentMulti;

      // Process Bot random cashouts or Auto Cash-outs
      this.processAutoCashOuts(currentMulti);

      if (currentMulti >= this.crashPoint) {
        this.triggerCrash();
      } else {
        io.emit('jetx:tick', {
          multiplier: currentMulti,
          roundId: this.roundId
        });
      }
    }
  }

  private processAutoCashOuts(currentMultiplier: number) {
    for (const bet of this.activeBets.values()) {
      if (!bet.cashedOut && !bet.crashed) {
        let shouldCashOut = false;
        let targetMultiplier = currentMultiplier;

        // Auto cash out check
        if (bet.autoCashOut && currentMultiplier >= bet.autoCashOut) {
          shouldCashOut = true;
          targetMultiplier = bet.autoCashOut;
        } else if (bet.isBot && crypto.randomInt(100) < 4 && currentMultiplier > 1.3 && currentMultiplier < this.crashPoint) {
          // Dynamic random bot cashout
          shouldCashOut = true;
          targetMultiplier = currentMultiplier;
        }

        if (shouldCashOut) {
          this.cashOutBet(bet.id, targetMultiplier);
        }
      }
    }
  }

  public async cashOutBet(betId: string, multiplier: number): Promise<{ success: boolean; payout?: number; error?: string }> {
    const bet = this.activeBets.get(betId);
    if (!bet) return { success: false, error: 'Bet not found' };
    if (bet.cashedOut) return { success: false, error: 'Already cashed out' };
    if (this.phase !== 'FLYING') return { success: false, error: 'Round is not flying' };
    if (multiplier > this.crashPoint) return { success: false, error: 'Round already crashed' };

    const payout = +(bet.betAmount * multiplier).toFixed(2);
    const profit = +(payout - bet.betAmount).toFixed(2);
    bet.cashedOut = true;
    bet.cashedOutMultiplier = multiplier;
    bet.payout = payout;

    if (!bet.isBot) {
      // Atomic wallet credit for real player
      await withUserLock(bet.userId, (user) => {
        user.balance = +(user.balance + payout).toFixed(2);
        ledger.unshift({
          id: 'tx_' + crypto.randomBytes(8).toString('hex'),
          userId: user.id,
          type: 'payout',
          game: 'jetx',
          amount: payout,
          multiplier,
          profit,
          balanceAfter: user.balance,
          roundId: this.roundId,
          timestamp: Date.now(),
          details: `SkyJet Win (${multiplier}x)`
        });
      });

      // Update casino stats
      if (multiplier > this.stats.biggestMultiplier) {
        this.stats.biggestMultiplier = multiplier;
      }
      if (payout > this.stats.biggestPayout) {
        this.stats.biggestPayout = payout;
      }

      // If big win, announce in chat!
      if (multiplier >= 5.0 || payout >= 200) {
        const chatMsg: ChatMessage = {
          id: 'msg_' + crypto.randomBytes(6).toString('hex'),
          userId: 'system',
          username: 'SYSTEM',
          avatar: 'zap',
          message: `${bet.username} just cashed out $${payout.toFixed(2)} at ${multiplier.toFixed(2)}x in SkyJet!`,
          isSystem: true,
          badge: 'BIG WIN',
          timestamp: Date.now()
        };
        chatMessages.unshift(chatMsg);
        io.emit('chat:message', chatMsg);
      }
    }

    io.emit('jetx:bet_cashed_out', {
      betId: bet.id,
      userId: bet.userId,
      username: bet.username,
      multiplier,
      payout
    });

    return { success: true, payout };
  }

  private triggerCrash() {
    this.phase = 'CRASHED';
    this.multiplier = this.crashPoint;

    // Mark remaining active bets as lost
    for (const bet of this.activeBets.values()) {
      if (!bet.cashedOut) {
        bet.crashed = true;
        if (!bet.isBot) {
          withUserLock(bet.userId, (user) => {
            ledger.unshift({
              id: 'tx_' + crypto.randomBytes(8).toString('hex'),
              userId: user.id,
              type: 'loss',
              game: 'jetx',
              amount: bet.betAmount,
              multiplier: this.crashPoint,
              profit: -bet.betAmount,
              balanceAfter: user.balance,
              roundId: this.roundId,
              timestamp: Date.now(),
              details: `SkyJet Crash @ ${this.crashPoint.toFixed(2)}x`
            });
          }).catch(() => {});
        }
      }
    }

    // Record in recent rounds history
    const recent: RecentRound = {
      roundId: this.roundId,
      roundNumber: this.roundNumber,
      crashPoint: this.crashPoint,
      serverSeed: this.serverSeed,
      serverSeedHash: this.serverSeedHash,
      clientSeed: this.clientSeed,
      nonce: this.nonce,
      timestamp: Date.now(),
      ...(this.operatorStop ? { operatorStopped: true } : {})
    };
    this.recentRounds.unshift(recent);
    if (this.recentRounds.length > 20) {
      this.recentRounds.pop();
    }

    io.emit('jetx:crash', {
      roundId: this.roundId,
      roundNumber: this.roundNumber,
      crashPoint: this.crashPoint,
      serverSeed: this.serverSeed,
      serverSeedHash: this.serverSeedHash,
      clientSeed: this.clientSeed,
      nonce: this.nonce,
      operatorStopped: this.operatorStop,
      recentRounds: this.recentRounds
    });
    this.operatorStop = false;

    // Wait 3.5s in CRASHED state before preparing next round
    this.scheduleNext(3500);
  }

  private operatorStop = false;
  /** DEMO MODE ONLY: crash the jet right now at its current multiplier (no refunds). */
  public forceCrash(): { ok: true; at: number } | { ok: false; error: string } {
    if (this.phase !== 'FLYING') return { ok: false, error: 'The jet is not flying right now' };
    this.operatorStop = true;
    this.crashPoint = Math.max(1, Math.floor(this.multiplier * 100) / 100);
    this.triggerCrash();
    return { ok: true, at: this.crashPoint };
  }

  /** true while the admin has SkyJet closed (Games → SkyJet) or the site is in maintenance */
  public paused = false;
  private isOpen() {
    const st = store.state.settings;
    return !st.maintenance.enabled && st.games.jetx?.enabled !== false;
  }
  /** Start the next round after `delay`, holding (without starting rounds) while the game is closed. */
  private scheduleNext(delay: number) {
    setTimeout(() => {
      if (this.isOpen()) { this.paused = false; this.startNewRound(); return; }
      if (!this.paused) { this.paused = true; console.log('[SkyJet] paused by admin settings'); }
      this.scheduleNext(1000);
    }, delay);
  }

  /**
   * Emergency cancel (e.g. a technical fault). The outcome is NOT changed: the round is voided,
   * every stake that was not cashed out is refunded in full, and players are told publicly.
   */
  public voidRound(reason: string): { ok: true; refunded: number; players: number } | { ok: false; error: string } {
    if (this.phase === 'CRASHED') return { ok: false, error: 'No round is running right now' };
    this.phase = 'CRASHED';
    let refunded = 0, players = 0;
    for (const bet of this.activeBets.values()) {
      if (bet.cashedOut) continue;
      bet.crashed = true;
      if (bet.isBot) continue;
      refunded += bet.betAmount; players++;
      withUserLock(bet.userId, user => {
        user.balance = +(user.balance + bet.betAmount).toFixed(2);
        ledger.unshift({
          id: 'tx_' + crypto.randomBytes(8).toString('hex'), userId: user.id, type: 'refund', game: 'jetx',
          amount: bet.betAmount, profit: 0, balanceAfter: user.balance, roundId: this.roundId, timestamp: Date.now(),
          details: `SkyJet round #${this.roundNumber} cancelled — stake refunded`
        });
        io.to(`user:${user.id}`).emit('wallet:update', { balance: user.balance, message: `SkyJet round cancelled — ${bet.betAmount.toFixed(2)} refunded` });
      }).catch(() => {});
    }
    io.emit('jetx:voided', { roundId: this.roundId, roundNumber: this.roundNumber, multiplier: this.multiplier, reason });
    this.scheduleNext(3500);
    return { ok: true, refunded: +refunded.toFixed(2), players };
  }

  public getPublicRoundInfo(): JetXRoundInfo {
    return {
      roundId: this.roundId,
      roundNumber: this.roundNumber,
      phase: this.phase,
      multiplier: this.multiplier,
      timeRemaining: this.phase === 'PREPARING' ? Math.max(0, +this.prepTimeRemaining.toFixed(2)) : undefined,
      crashPoint: this.phase === 'CRASHED' ? this.crashPoint : undefined,
      serverSeedHash: this.serverSeedHash,
      serverSeed: this.phase === 'CRASHED' ? this.serverSeed : undefined,
      clientSeed: this.clientSeed,
      nonce: this.nonce,
      bets: Array.from(this.activeBets.values())
    };
  }
}

const jetXEngine = new JetXEngine();

// ==========================================
// CHICKEN ROAD SESSIONS
// ==========================================

const activeChickenSessions = new Map<string, ChickenSession & { trapIndices: number[]; serverSeed: string; controlled?: boolean }>();

// ==========================================
// REST API ROUTES
// ==========================================

registerPlatform(app, {
  store, io, authenticateUser, withUserLock,
  sportsDeps: { authenticateUser, withUserLock, ledger },
  chatMessages, announce: (message, badge) => announce(message, badge)
});

app.post('/api/admin/games/jetx/void', authenticateUser, (req, res) => {
  const admin = (req as unknown as { user: UserAccount }).user;
  if (admin.role !== 'admin') { res.status(403).json({ error: 'Admins only' }); return; }
  const reason = String(req.body?.reason ?? '').trim().slice(0, 140);
  if (reason.length < 3) { res.status(400).json({ error: 'A reason is required (shown to players)' }); return; }
  const r = jetXEngine.voidRound(reason);
  if ('error' in r) { res.status(409).json({ error: r.error }); return; }
  store.state.adminLogs.unshift({
    id: 'log_' + crypto.randomBytes(8).toString('hex'), adminId: admin.id, adminName: admin.username, action: 'jetx.void',
    target: `SkyJet #${jetXEngine.roundNumber}`, details: `${reason} — refunded ${r.refunded} to ${r.players} player(s)`, ts: Date.now()
  });
  announce(`SkyJet round #${jetXEngine.roundNumber} was cancelled (${reason}). All open stakes were refunded.`, 'SYSTEM');
  res.json(r);
});

app.post('/api/admin/games/jetx/stop', authenticateUser, (req, res) => {
  const admin = (req as unknown as { user: UserAccount }).user;
  if (admin.role !== 'admin') { res.status(403).json({ error: 'Admins only' }); return; }
  if (process.env.DEMO_MODE !== 'true') { res.status(403).json({ error: 'Stopping the jet is only available when DEMO_MODE=true' }); return; }
  const r = jetXEngine.forceCrash();
  if ('error' in r) { res.status(409).json({ error: r.error }); return; }
  store.state.adminLogs.unshift({
    id: 'log_' + crypto.randomBytes(8).toString('hex'), adminId: admin.id, adminName: admin.username, action: 'jetx.stop',
    target: `SkyJet #${jetXEngine.roundNumber}`, details: `Demo: jet stopped at ${r.at.toFixed(2)}x`, ts: Date.now()
  });
  res.json(r);
});

app.get('/api/admin/games/control', authenticateUser, (req, res) => {
  const admin = (req as unknown as { user: UserAccount }).user;
  if (admin.role !== 'admin') { res.status(403).json({ error: 'Admins only' }); return; }
  res.json({ demo: demoEnabled(), modes: allDemoModes() });
});

app.put('/api/admin/games/control', authenticateUser, (req, res) => {
  const admin = (req as unknown as { user: UserAccount }).user;
  if (admin.role !== 'admin') { res.status(403).json({ error: 'Admins only' }); return; }
  if (!demoEnabled()) { res.status(403).json({ error: 'Outcome control is only available when DEMO_MODE=true' }); return; }
  try {
    const game = String(req.body?.game ?? '');
    const mode = setDemoMode(game, req.body?.mode);
    store.state.adminLogs.unshift({
      id: 'log_' + crypto.randomBytes(8).toString('hex'), adminId: admin.id, adminName: admin.username, action: 'game.control',
      target: game, details: `Demo outcome mode → ${mode}`, ts: Date.now()
    });
    res.json({ success: true, modes: allDemoModes() });
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});

app.get('/api/admin/games/jetx/state', authenticateUser, (req, res) => {
  const admin = (req as unknown as { user: UserAccount }).user;
  if (admin.role !== 'admin') { res.status(403).json({ error: 'Admins only' }); return; }
  res.json({ demo: process.env.DEMO_MODE === 'true', paused: jetXEngine.paused, phase: jetXEngine.phase, roundNumber: jetXEngine.roundNumber });
});

app.get('/api/wallet/ledger', authenticateUser, (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const userTransactions = ledger.filter(tx => tx.userId === user.id);
  res.json({ ledger: userTransactions.slice(0, 50) });
});

// JetX Placing Bet
app.post('/api/jetx/bet', authenticateUser, async (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const { betAmount, autoCashOut, slot = 1 } = req.body;

  if (!isValidBetAmount(betAmount)) {
    res.status(400).json({ error: `Bet must be between $${BET_MIN} and $${BET_MAX.toLocaleString()} (max 2 decimals)` });
    return;
  }
  if (slot !== 1 && slot !== 2) {
    res.status(400).json({ error: 'Invalid slot' });
    return;
  }
  if (autoCashOut != null && !(typeof autoCashOut === 'number' && Number.isFinite(autoCashOut) && autoCashOut >= 1.01 && autoCashOut <= 1_000_000)) {
    res.status(400).json({ error: 'Invalid auto cash-out' });
    return;
  }
  if (jetXEngine.phase !== 'PREPARING') {
    res.status(400).json({ error: 'Bets can only be placed during the preparation countdown' });
    return;
  }

  // Check if player already has an active bet for this slot in this round
  const existingSlotBet = Array.from(jetXEngine.activeBets.values()).find(
    b => b.userId === user.id && b.slot === slot && !b.cashedOut && !b.crashed
  );
  if (existingSlotBet) {
    res.status(400).json({ error: `You already placed a bet for Slot ${slot} this round` });
    return;
  }

  try {
    const bet = await withUserLock(user.id, (u) => {
      if (jetXEngine.phase !== 'PREPARING') throw new Error('Bets can only be placed during the preparation countdown');
      if (Array.from(jetXEngine.activeBets.values()).some(b => b.userId === user.id && b.slot === slot && !b.cashedOut && !b.crashed)) throw new Error(`You already placed a bet for Slot ${slot} this round`);
      if (u.balance < betAmount) {
        throw new Error('Insufficient balance');
      }
      // Atomic deduction
      u.balance = +(u.balance - betAmount).toFixed(2);
      
      const newBet: JetXBet = {
        id: 'bet_' + crypto.randomBytes(8).toString('hex'),
        userId: u.id,
        username: u.username,
        avatar: u.avatar,
        betAmount,
        autoCashOut: autoCashOut ? +autoCashOut : null,
        slot: slot as 1 | 2,
        cashedOut: false,
        crashed: false,
        timestamp: Date.now(),
        isBot: false
      };

      jetXEngine.activeBets.set(newBet.id, newBet);
      jetXEngine.stats.totalBetsPlaced++;

      ledger.unshift({
        id: 'tx_' + crypto.randomBytes(8).toString('hex'),
        userId: u.id,
        type: 'bet',
        game: 'jetx',
        amount: betAmount,
        profit: -betAmount,
        balanceAfter: u.balance,
        roundId: jetXEngine.roundId,
        timestamp: Date.now(),
        details: `SkyJet Bet (Slot ${slot})`
      });

      return newBet;
    });

    io.emit('jetx:bet_placed', bet);
    res.json({ success: true, bet, balance: user.balance });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// JetX Manual Cash Out
app.post('/api/jetx/cashout', authenticateUser, async (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const { betId } = req.body;

  const bet = jetXEngine.activeBets.get(betId);
  if (!bet || bet.userId !== user.id) {
    res.status(400).json({ error: 'Bet not found' });
    return;
  }

  const result = await jetXEngine.cashOutBet(betId, jetXEngine.multiplier);
  if (!result.success) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({ success: true, payout: result.payout, balance: user.balance, multiplier: bet.cashedOutMultiplier });
});

// Chicken Road: Start Game
app.post('/api/chicken/start', authenticateUser, async (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const { betAmount, riskLevel = 'medium' } = req.body;

  if (!isValidBetAmount(betAmount)) {
    res.status(400).json({ error: `Bet must be between $${BET_MIN} and $${BET_MAX.toLocaleString()} (max 2 decimals)` });
    return;
  }
  const config = CHICKEN_CONFIGS[riskLevel as RiskLevel];
  if (!config) {
    res.status(400).json({ error: 'Invalid risk level' });
    return;
  }

  try {
    const session = await withUserLock(user.id, (u) => {
      if (u.balance < betAmount) {
        throw new Error('Insufficient balance');
      }
      u.balance = +(u.balance - betAmount).toFixed(2);

      const { serverSeed, serverSeedHash } = generateServerSeed();
      const clientSeed = 'chick_' + crypto.randomBytes(10).toString('hex');
      const nonce = crypto.randomInt(100000);
      const trapIndices = generateChickenTraps(serverSeed, clientSeed, nonce, config.totalSteps, config.trapCount);

      const sessionId = 'chk_' + crypto.randomBytes(8).toString('hex');
      const newSession = {
        sessionId,
        userId: u.id,
        riskLevel: riskLevel as RiskLevel,
        betAmount,
        currentStep: 0,
        currentMultiplier: 1.00,
        potentialPayout: betAmount,
        status: 'active' as const,
        trapIndices, // Hidden on server
        serverSeed,
        serverSeedHash,
        clientSeed,
        nonce,
        startedAt: Date.now()
      };

      activeChickenSessions.set(sessionId, newSession);

      ledger.unshift({
        id: 'tx_' + crypto.randomBytes(8).toString('hex'),
        userId: u.id,
        type: 'bet',
        game: 'chicken',
        amount: betAmount,
        profit: -betAmount,
        balanceAfter: u.balance,
        roundId: sessionId,
        timestamp: Date.now(),
        details: `Chicken Road Bet (${riskLevel.toUpperCase()})`
      });

      return newSession;
    });

    // Send public session without trapIndices and raw serverSeed
    res.json({
      success: true,
      balance: user.balance,
      session: {
        sessionId: session.sessionId,
        userId: session.userId,
        riskLevel: session.riskLevel,
        betAmount: session.betAmount,
        currentStep: session.currentStep,
        currentMultiplier: session.currentMultiplier,
        potentialPayout: session.potentialPayout,
        status: session.status,
        serverSeedHash: session.serverSeedHash,
        clientSeed: session.clientSeed,
        nonce: session.nonce,
        startedAt: session.startedAt
      }
    });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Chicken Road: Step Forward
app.post('/api/chicken/step', authenticateUser, async (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const { sessionId } = req.body;

  const session = activeChickenSessions.get(sessionId);
  if (!session || session.userId !== user.id || session.status !== 'active') {
    res.status(400).json({ error: 'Active game session not found' });
    return;
  }

  const config = CHICKEN_CONFIGS[session.riskLevel];
  const stepTarget = session.currentStep; // 0-indexed step being taken

  if (stepTarget >= config.totalSteps) {
    res.status(400).json({ error: 'Course already finished' });
    return;
  }

  const want = demoMode('chicken');
  if (want === 'lose' && !session.trapIndices.includes(stepTarget)) {
    session.trapIndices[0] = stepTarget; session.controlled = true;
  } else if (want === 'win' && session.trapIndices.includes(stepTarget)) {
    const free = Array.from({ length: config.totalSteps }, (_, i) => i).filter(i => i > stepTarget && !session.trapIndices.includes(i));
    const to = free.length ? free[crypto.randomInt(free.length)] : -1;
    session.trapIndices[session.trapIndices.indexOf(stepTarget)] = to; session.controlled = true;
  }
  const isTrap = session.trapIndices.includes(stepTarget);

  if (isTrap) {
    // Stepped on a trap! Busted!
    session.status = 'busted';
    session.endedAt = Date.now();

    await withUserLock(user.id, (u) => {
      ledger.unshift({
        id: 'tx_' + crypto.randomBytes(8).toString('hex'),
        userId: u.id,
        type: 'loss',
        game: 'chicken',
        amount: session.betAmount,
        profit: -session.betAmount,
        balanceAfter: u.balance,
        roundId: session.sessionId,
        timestamp: Date.now(),
        details: `Chicken Fried @ Step ${stepTarget + 1}${session.controlled ? DEMO_TAG : ''}`
      });
    });

    res.json({
      success: true,
      busted: true,
      trappedStep: stepTarget,
      allTraps: session.trapIndices,
      serverSeed: session.serverSeed,
      status: 'busted',
      balance: user.balance
    });
  } else {
    // Safe step!
    session.currentStep = stepTarget + 1;
    const nextMultiplier = config.multipliers[stepTarget];
    session.currentMultiplier = nextMultiplier;
    session.potentialPayout = +(session.betAmount * nextMultiplier).toFixed(2);

    const isFinished = session.currentStep >= config.totalSteps;
    if (isFinished) {
      // Completed all steps! Auto cashout with maximum jackpot!
      session.status = 'cashed_out';
      session.endedAt = Date.now();
      const payout = session.potentialPayout;
      const profit = +(payout - session.betAmount).toFixed(2);

      await withUserLock(user.id, (u) => {
        u.balance = +(u.balance + payout).toFixed(2);
        ledger.unshift({
          id: 'tx_' + crypto.randomBytes(8).toString('hex'),
          userId: u.id,
          type: 'payout',
          game: 'chicken',
          amount: payout,
          multiplier: nextMultiplier,
          profit,
          balanceAfter: u.balance,
          roundId: session.sessionId,
          timestamp: Date.now(),
          details: `Chicken Road Complete! (${nextMultiplier}x)${session.controlled ? DEMO_TAG : ''}`
        });
      });

      res.json({
        success: true,
        busted: false,
        completed: true,
        currentStep: session.currentStep,
        currentMultiplier: session.currentMultiplier,
        payout,
        allTraps: session.trapIndices,
        serverSeed: session.serverSeed,
        status: 'cashed_out',
        balance: user.balance
      });
    } else {
      res.json({
        success: true,
        busted: false,
        completed: false,
        currentStep: session.currentStep,
        currentMultiplier: session.currentMultiplier,
        potentialPayout: session.potentialPayout,
        status: 'active'
      });
    }
  }
});

// Chicken Road: Cash Out
app.post('/api/chicken/cashout', authenticateUser, async (req, res) => {
  const user = (req as unknown as { user: UserAccount }).user;
  const { sessionId } = req.body;

  const session = activeChickenSessions.get(sessionId);
  if (!session || session.userId !== user.id || session.status !== 'active') {
    res.status(400).json({ error: 'Active game session not found' });
    return;
  }

  if (session.currentStep === 0) {
    res.status(400).json({ error: 'Take at least 1 step before cashing out' });
    return;
  }

  session.status = 'cashed_out';
  session.endedAt = Date.now();
  const payout = session.potentialPayout;
  const profit = +(payout - session.betAmount).toFixed(2);

  await withUserLock(user.id, (u) => {
    u.balance = +(u.balance + payout).toFixed(2);
    ledger.unshift({
      id: 'tx_' + crypto.randomBytes(8).toString('hex'),
      userId: u.id,
      type: 'payout',
      game: 'chicken',
      amount: payout,
      multiplier: session.currentMultiplier,
      profit,
      balanceAfter: u.balance,
      roundId: session.sessionId,
      timestamp: Date.now(),
      details: `Chicken Cashout (${session.currentMultiplier}x)`
    });
  });

  // Global Chat Announcement for significant wins
  if (session.currentMultiplier >= 3.0 || payout >= 100) {
    const chatMsg: ChatMessage = {
      id: 'msg_' + crypto.randomBytes(6).toString('hex'),
      userId: 'system',
      username: 'SYSTEM',
      avatar: 'bird',
      message: `${user.username} safely crossed Chicken Road and claimed $${payout.toFixed(2)} (${session.currentMultiplier}x)!`,
      isSystem: true,
      badge: 'CHICKEN WIN',
      timestamp: Date.now()
    };
    chatMessages.unshift(chatMsg);
    io.emit('chat:message', chatMsg);
  }

  res.json({
    success: true,
    payout,
    currentMultiplier: session.currentMultiplier,
    allTraps: session.trapIndices,
    serverSeed: session.serverSeed,
    balance: user.balance,
    status: 'cashed_out'
  });
});

// Provably Fair Verification Endpoint
app.post('/api/provably-fair/verify', (req, res) => {
  const { serverSeed, clientSeed, nonce, game = 'jetx', riskLevel, totalSteps, trapCount } = req.body;

  if (!serverSeed || !clientSeed || nonce === undefined) {
    res.status(400).json({ error: 'Missing verification parameters' });
    return;
  }

  const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');

  if (game === 'jetx') {
    const crashPoint = calculateJetXCrashPoint(serverSeed, clientSeed, Number(nonce));
    res.json({
      game: 'jetx',
      serverSeed,
      serverSeedHash,
      clientSeed,
      nonce: Number(nonce),
      calculatedCrashPoint: crashPoint
    });
  } else if (game === 'chicken') {
    const steps = totalSteps || (riskLevel ? CHICKEN_CONFIGS[riskLevel as RiskLevel]?.totalSteps : 25) || 25;
    const traps = trapCount || (riskLevel ? CHICKEN_CONFIGS[riskLevel as RiskLevel]?.trapCount : 1) || 1;
    const trapIndices = generateChickenTraps(serverSeed, clientSeed, Number(nonce), steps, traps);
    res.json({
      game: 'chicken',
      serverSeed,
      serverSeedHash,
      clientSeed,
      nonce: Number(nonce),
      trapIndices,
      totalSteps: steps,
      trapCount: traps
    });
  } else {
    res.status(400).json({ error: 'Unknown game type' });
  }
});

// Global Telemetry & Initial State
app.get('/api/initial-state', (req, res) => {
  res.json({
    jetx: jetXEngine.getPublicRoundInfo(),
    recentRounds: jetXEngine.recentRounds,
    stats: jetXEngine.stats,
    chatMessages: chatMessages.slice(0, 30),
    chickenConfigs: CHICKEN_CONFIGS
  });
});

// Socket.IO Connection & Live Chat
io.on('connection', (socket) => {
  // Send current JetX state immediately
  socket.emit('jetx:state', jetXEngine.getPublicRoundInfo());
  socket.emit('stats:update', jetXEngine.stats);

  socket.on('chat:send', (payload: { token: string; message: string }) => {
    const userId = tokenToUserId.get(payload.token);
    const user = userId ? users.get(userId) : null;
    if (!user || !payload.message || !payload.message.trim()) return;

    const trimmed = payload.message.trim().substring(0, 150);
    const msg: ChatMessage = {
      id: 'msg_' + crypto.randomBytes(6).toString('hex'),
      userId: user.id,
      username: user.username,
      avatar: user.avatar,
      message: trimmed,
      timestamp: Date.now()
    };
    chatMessages.unshift(msg);
    if (chatMessages.length > 100) chatMessages.pop();

    io.emit('chat:message', msg);
  });
});

// ==========================================
// SERVER START
// ==========================================

registerSportsRoutes(app, { authenticateUser, withUserLock, ledger });
function announce(message: string, badge: string) {
  const msg: ChatMessage = { id: 'msg_' + crypto.randomBytes(6).toString('hex'), userId: 'system', username: 'SYSTEM', avatar: 'bird', message, isSystem: true, badge, timestamp: Date.now() };
  chatMessages.unshift(msg);
  if (chatMessages.length > 100) chatMessages.pop();
  io.emit('chat:message', msg);
}
registerOriginalsRoutes(app, {
  authenticateUser, withUserLock, ledger, announce,
  maxPayout: game => store.state.settings.games[game]?.maxPayout ?? Infinity
});

// OpenPlay provider (18 original demo games) — isolated under /api/openplay
const openplay = registerOpenPlay(app, {
  authenticateUser, withUserLock, ledger, io, users,
  isMaintenance: () => store.state.settings.maintenance.enabled
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'cyberbet-backend', port: PORT });
});

// CORS rejection -> 403 JSON instead of a 500 error page
app.use((err: Error, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err.message?.startsWith('CORS blocked')) {
    res.status(403).json({ error: err.message });
    return;
  }
  next(err);
});
finalErrorHandler(app);

store.init(sportsBets).then(() => {
  seedAdmin(store);
  seedAnnouncements(store);
  void openplay.start();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Zhon Bet Backend] running on http://localhost:${PORT}`);
    console.log(`[Zhon Bet Backend] CORS allowed origins: ${ALLOWED_ORIGINS.join(', ')}`);
  });
}).catch(err => {
  console.error('[Store] startup failed:', err);
  process.exit(1);
});
