import crypto from 'crypto';
import type express from 'express';
import type { User, WalletTransaction } from './types.js';
import { demoMode, DEMO_TAG } from './demo.js';

// ==========================================
// ZHON ORIGINALS — 10 classic house games
// Instant:  dice, limbo, coinflip, wheel, roulette, plinko, keno
// Stepwise: mines, tower, hilo  (start → actions → cashout)
//
// Provably fair: every round uses a fresh serverSeed (its SHA-256 hash is shown
// before the result), a clientSeed and a nonce. Floats come from
// HMAC-SHA256(serverSeed, `${game}:${clientSeed}:${nonce}:${cursor}`).
// The serverSeed is revealed when the round ends so anyone can re-compute it.
// All balance changes happen inside withUserLock (atomic per user).
// ==========================================

export type OriginalId = 'dice' | 'limbo' | 'coinflip' | 'wheel' | 'roulette' | 'plinko' | 'keno' | 'mines' | 'tower' | 'hilo';
const INSTANT: OriginalId[] = ['dice', 'limbo', 'coinflip', 'wheel', 'roulette', 'plinko', 'keno'];
const STEPWISE: OriginalId[] = ['mines', 'tower', 'hilo'];
const NAMES: Record<OriginalId, string> = {
  dice: 'Dice', limbo: 'Limbo', coinflip: 'Coin Flip', wheel: 'Wheel', roulette: 'Roulette',
  plinko: 'Peg Drop', keno: 'Keno', mines: 'Mines', tower: 'Tower', hilo: 'Hi-Lo'
};

const EDGE = 0.99; // 1% house edge
const MIN_BET = 0.1;
const MAX_BET = 10_000;

interface Deps {
  authenticateUser: express.RequestHandler;
  withUserLock: <T>(userId: string, task: (user: User) => Promise<T> | T) => Promise<T>;
  ledger: WalletTransaction[];
  announce: (message: string, badge: string) => void;
  maxPayout?: (game: string) => number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const txId = () => 'tx_' + crypto.randomBytes(8).toString('hex');
/** CSPRNG helpers — never Math.random for anything a player could exploit. */
const secureInt = (n: number) => crypto.randomInt(n);
const secureFloat = () => crypto.randomInt(0, 2 ** 48) / 2 ** 48;

// ---------- Provably fair RNG ----------

interface Seeds { serverSeed: string; serverSeedHash: string; clientSeed: string; nonce: number }

function newSeeds(clientSeed?: unknown): Seeds {
  const serverSeed = crypto.randomBytes(32).toString('hex');
  return {
    serverSeed,
    serverSeedHash: crypto.createHash('sha256').update(serverSeed).digest('hex'),
    clientSeed: typeof clientSeed === 'string' && clientSeed.trim() ? clientSeed.trim().slice(0, 64) : crypto.randomBytes(8).toString('hex'),
    nonce: secureInt(1_000_000)
  };
}

/** Deterministic float stream in [0, 1). */
function floatStream(game: string, s: Seeds) {
  let cursor = 0;
  let buf = Buffer.alloc(0);
  let pos = 0;
  return () => {
    if (pos + 4 > buf.length) {
      buf = crypto.createHmac('sha256', s.serverSeed).update(`${game}:${s.clientSeed}:${s.nonce}:${cursor++}`).digest();
      pos = 0;
    }
    const v = buf.readUInt32BE(pos) / 0x1_0000_0000;
    pos += 4;
    return v;
  };
}

/** First `count` picks of a Fisher–Yates shuffle of 0..n-1. */
function pickDistinct(rand: () => number, n: number, count: number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rand() * (n - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

// ---------- Payout tables (scaled to the target RTP at startup) ----------

function binom(n: number, k: number) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}
const niceRound = (x: number) => (x >= 100 ? Math.round(x) : x >= 10 ? Math.round(x * 10) / 10 : Math.round(x * 100) / 100);

export const PLINKO_ROWS = [8, 10, 12, 14, 16];
export type Risk = 'low' | 'medium' | 'high';
const PLINKO_SHAPE: Record<Risk, (d: number) => number> = {
  low: d => 0.7 + 4 * d ** 3,
  medium: d => 0.45 + 30 * d ** 4,
  high: d => 0.25 + 500 * d ** 7
};
const PLINKO: Record<string, number[]> = {};
for (const rows of PLINKO_ROWS) for (const risk of ['low', 'medium', 'high'] as Risk[]) {
  const w = Array.from({ length: rows + 1 }, (_, i) => PLINKO_SHAPE[risk](Math.abs(i - rows / 2) / (rows / 2)));
  const ev = w.reduce((s, x, i) => s + x * binom(rows, i) / 2 ** rows, 0);
  PLINKO[`${risk}:${rows}`] = w.map(x => niceRound((x * EDGE) / ev));
}

const KENO_CELLS = 40;
const KENO_DRAWS = 10;
const KENO: Record<number, number[]> = {};
for (let picks = 1; picks <= 10; picks++) {
  // Shape: nothing below ~40% hits, then grows steeply with every extra hit
  const minHit = picks <= 2 ? 1 : Math.ceil(picks * 0.4);
  const w = Array.from({ length: picks + 1 }, (_, k) => (k < minHit ? 0 : 3 ** (k - minHit) * (k === picks ? 4 : 1)));
  const prob = (k: number) => binom(KENO_DRAWS, k) * binom(KENO_CELLS - KENO_DRAWS, picks - k) / binom(KENO_CELLS, picks);
  const ev = w.reduce((s, x, k) => s + x * prob(k), 0);
  KENO[picks] = w.map(x => niceRound((x * EDGE) / ev));
}

export const WHEEL: Record<Risk, number[]> = {
  low: [1.5, 1.2, 1.2, 1.2, 0, 1.2, 1.2, 1.2, 1.2, 0],
  medium: [0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 3, 0, 1.9, 0, 1.5, 0, 2, 0, 1.5, 0, 3],
  high: [29.7, ...Array(29).fill(0)]
};

export const TOWER: Record<string, { cols: number; bad: number }> = {
  easy: { cols: 4, bad: 1 }, medium: { cols: 3, bad: 1 }, hard: { cols: 2, bad: 1 }, expert: { cols: 3, bad: 2 }
};
const TOWER_LEVELS = 9;
const towerMult = (d: { cols: number; bad: number }, level: number) => round2(EDGE * (d.cols / (d.cols - d.bad)) ** level);

const minesMult = (mines: number, safe: number) => {
  let m = EDGE;
  for (let i = 0; i < safe; i++) m *= (25 - i) / (25 - mines - i);
  return round2(m);
};

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/** Roulette bet keys: n0..n36, red, black, odd, even, low, high, d1..d3 (dozens), c1..c3 (columns). */
function rouletteWins(key: string, n: number): number {
  if (key.startsWith('n')) return Number(key.slice(1)) === n ? 36 : 0;
  if (n === 0) return 0;
  switch (key) {
    case 'red': return RED.has(n) ? 2 : 0;
    case 'black': return RED.has(n) ? 0 : 2;
    case 'odd': return n % 2 ? 2 : 0;
    case 'even': return n % 2 ? 0 : 2;
    case 'low': return n <= 18 ? 2 : 0;
    case 'high': return n >= 19 ? 2 : 0;
    case 'd1': case 'd2': case 'd3': return Math.ceil(n / 12) === Number(key[1]) ? 3 : 0;
    case 'c1': case 'c2': case 'c3': return ((n - 1) % 3) + 1 === Number(key[1]) ? 3 : 0;
    default: return 0;
  }
}
const validRouletteKey = (k: string) =>
  /^n([0-9]|[12][0-9]|3[0-6])$/.test(k) || ['red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'].includes(k);

const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
interface Card { rank: number; label: string; suit: typeof SUITS[number] }
const drawCard = (rand: () => number): Card => {
  const i = Math.floor(rand() * 52);
  return { rank: (i % 13) + 1, label: CARD_RANKS[i % 13], suit: SUITS[Math.floor(i / 13)] };
};
/** Hi-Lo: "higher" = higher or same, "lower" = lower or same. Ace is low. */
const hiloProb = (rank: number, guess: 'higher' | 'lower') => (guess === 'higher' ? (14 - rank) / 13 : rank / 13);
const hiloMult = (rank: number, guess: 'higher' | 'lower') => {
  const p = hiloProb(rank, guess);
  return p >= 1 ? 0 : Math.floor((EDGE / p) * 100) / 100;
};

// ---------- Instant game resolution ----------

class BetError extends Error {}

interface Resolved { multiplier: number; result: Record<string, unknown>; details: string }

function resolveInstant(game: OriginalId, p: Record<string, unknown>, s: Seeds, stake: number): Resolved {
  const rand = floatStream(game, s);
  switch (game) {
    case 'dice': {
      const target = Number(p.target);
      const mode = p.mode === 'under' ? 'under' : 'over';
      if (!(target >= 2 && target <= 98)) throw new BetError('Target must be between 2 and 98');
      const chance = mode === 'under' ? target : 100 - target;
      const roll = Math.floor(rand() * 10_001) / 100; // 0.00 – 100.00
      const win = mode === 'under' ? roll < target : roll > target;
      const mult = Math.floor((EDGE * 100 / chance) * 10_000) / 10_000;
      return { multiplier: win ? mult : 0, result: { roll, target, mode, chance }, details: `Dice ${roll.toFixed(2)} (${mode} ${target})` };
    }
    case 'limbo': {
      const target = Math.floor(Number(p.target) * 100) / 100;
      if (!(target >= 1.01 && target <= 1_000_000)) throw new BetError('Target must be between 1.01x and 1,000,000x');
      const f = rand();
      const crash = Math.max(1, Math.floor((EDGE / (1 - f)) * 100) / 100);
      return { multiplier: crash >= target ? target : 0, result: { crash, target }, details: `Limbo ${crash.toFixed(2)}x (target ${target}x)` };
    }
    case 'coinflip': {
      const side = p.side === 'tails' ? 'tails' : 'heads';
      const outcome = rand() < 0.5 ? 'heads' : 'tails';
      return { multiplier: outcome === side ? 1.98 : 0, result: { side, outcome }, details: `Coin Flip ${outcome} (picked ${side})` };
    }
    case 'wheel': {
      const risk = (['low', 'medium', 'high'] as Risk[]).includes(p.risk as Risk) ? (p.risk as Risk) : 'medium';
      const segs = WHEEL[risk];
      const index = Math.floor(rand() * segs.length);
      return { multiplier: segs[index], result: { risk, index, segments: segs.length }, details: `Wheel ${risk} → ${segs[index]}x` };
    }
    case 'roulette': {
      const chips = (p.bets && typeof p.bets === 'object' ? p.bets : {}) as Record<string, unknown>;
      const entries = Object.entries(chips).map(([k, v]) => [k, round2(Number(v))] as const).filter(([, v]) => v > 0);
      if (!entries.length) throw new BetError('Place at least one chip');
      if (entries.some(([k, v]) => !validRouletteKey(k) || !isFinite(v))) throw new BetError('Invalid roulette bet');
      const total = round2(entries.reduce((a, [, v]) => a + v, 0));
      if (Math.abs(total - stake) > 0.001) throw new BetError('Chip total does not match the bet amount');
      const number = Math.floor(rand() * 37);
      const returned = entries.reduce((a, [k, v]) => a + v * rouletteWins(k, number), 0);
      const color = number === 0 ? 'green' : RED.has(number) ? 'red' : 'black';
      return { multiplier: returned / stake, result: { number, color }, details: `Roulette ${number} ${color}` };
    }
    case 'plinko': {
      const rows = PLINKO_ROWS.includes(Number(p.rows)) ? Number(p.rows) : 16;
      const risk = (['low', 'medium', 'high'] as Risk[]).includes(p.risk as Risk) ? (p.risk as Risk) : 'medium';
      const path = Array.from({ length: rows }, () => (rand() < 0.5 ? 0 : 1));
      const slot = path.reduce((a: number, b) => a + b, 0);
      const mult = PLINKO[`${risk}:${rows}`][slot];
      return { multiplier: mult, result: { rows, risk, path, slot }, details: `Peg Drop ${risk}/${rows} → ${mult}x` };
    }
    case 'keno': {
      const picks = Array.isArray(p.picks) ? Array.from(new Set(p.picks.map(Number))) : [];
      if (picks.length < 1 || picks.length > 10 || picks.some(n => !Number.isInteger(n) || n < 1 || n > KENO_CELLS)) {
        throw new BetError('Pick 1 to 10 numbers between 1 and 40');
      }
      const drawn = pickDistinct(rand, KENO_CELLS, KENO_DRAWS).map(n => n + 1);
      const hits = picks.filter(n => drawn.includes(n)).length;
      const mult = KENO[picks.length][hits];
      return { multiplier: mult, result: { picks, drawn, hits }, details: `Keno ${hits}/${picks.length} hits` };
    }
    default:
      throw new BetError('Unknown game');
  }
}

// ---------- Stepwise sessions ----------

interface Session {
  id: string;
  userId: string;
  game: 'mines' | 'tower' | 'hilo';
  stake: number;
  seeds: Seeds;
  rand: () => number;
  multiplier: number;
  steps: number;
  // mines
  mines?: number[];
  mineCount?: number;
  revealed?: number[];
  // tower
  difficulty?: string;
  layout?: number[][]; // bad columns per level
  picks?: number[];
  // hilo
  card?: Card;
  history?: { card: Card; guess?: 'higher' | 'lower' | 'skip'; multiplier: number }[];
  /** demo mode: the admin forced at least one result in this round */
  controlled?: boolean;
}
const sessions = new Map<string, Session>(); // key: userId:game

function publicSession(s: Session, ended = false) {
  const base = {
    id: s.id, game: s.game, stake: s.stake, multiplier: s.multiplier, steps: s.steps,
    payout: round2(s.stake * s.multiplier), serverSeedHash: s.seeds.serverSeedHash, clientSeed: s.seeds.clientSeed, nonce: s.seeds.nonce,
    ...(ended ? { serverSeed: s.seeds.serverSeed } : {}),
    ...(ended && s.controlled ? { operatorControlled: true } : {})
  };
  if (s.game === 'mines') {
    const next = minesMult(s.mineCount!, s.steps + 1);
    return { ...base, mineCount: s.mineCount, revealed: s.revealed, nextMultiplier: next, ...(ended ? { mines: s.mines } : {}) };
  }
  if (s.game === 'tower') {
    const d = TOWER[s.difficulty!];
    return {
      ...base, difficulty: s.difficulty, cols: d.cols, levels: TOWER_LEVELS, picks: s.picks,
      nextMultiplier: s.steps < TOWER_LEVELS ? towerMult(d, s.steps + 1) : null,
      layout: ended ? s.layout : s.layout!.slice(0, s.steps) // bad tiles of cleared levels only
    };
  }
  const rank = s.card!.rank;
  return {
    ...base, card: s.card, history: s.history,
    higher: { chance: hiloProb(rank, 'higher'), multiplier: hiloMult(rank, 'higher') },
    lower: { chance: hiloProb(rank, 'lower'), multiplier: hiloMult(rank, 'lower') }
  };
}

// ---------- Routes ----------

export function registerOriginalsRoutes(app: express.Express, deps: Deps) {
  const getUser = (req: express.Request) => (req as unknown as { user: User }).user;
  const isGame = (g: string): g is OriginalId => (INSTANT as string[]).includes(g) || (STEPWISE as string[]).includes(g);

  const validStake = (v: unknown) => {
    const n = round2(Number(v));
    // Reject (rather than silently round) anything that is not a plain number in whole cents.
    if (typeof v !== 'number' || Math.abs(v - n) > 1e-9) throw new BetError('Bet must be a number with at most 2 decimals');
    if (!isFinite(n) || n < MIN_BET || n > MAX_BET) throw new BetError(`Bet must be between $${MIN_BET} and $${MAX_BET.toLocaleString()}`);
    return n;
  };

  const debit = (u: User, game: OriginalId, stake: number, roundId: string, details: string) => {
    if (u.balance < stake) throw new BetError('Insufficient balance');
    u.balance = round2(u.balance - stake);
    deps.ledger.unshift({
      id: txId(), userId: u.id, type: 'bet', game, amount: stake, profit: -stake,
      balanceAfter: u.balance, roundId, timestamp: Date.now(), details
    });
  };
  const credit = (u: User, game: OriginalId, stake: number, payout: number, multiplier: number, roundId: string, details: string) => {
    if (payout <= 0) return;
    u.balance = round2(u.balance + payout);
    deps.ledger.unshift({
      id: txId(), userId: u.id, type: 'payout', game, amount: payout, multiplier: round2(multiplier),
      profit: round2(payout - stake), balanceAfter: u.balance, roundId, timestamp: Date.now(), details
    });
  };
  const maybeAnnounce = (username: string, game: OriginalId, payout: number, multiplier: number) => {
    if (multiplier >= 10 || payout >= 500) {
      deps.announce(`${username} won $${payout.toFixed(2)} (${round2(multiplier)}x) on ${NAMES[game]}!`, `${NAMES[game].toUpperCase()} WIN`);
    }
  };
  const fail = (res: express.Response, err: unknown) =>
    res.status(err instanceof BetError || (err as Error).message === 'User not found' ? 400 : 500).json({ error: (err as Error).message });

  // Tables so the UI always shows the exact server payouts
  app.get('/api/originals/config', (_req, res) => {
    res.json({ plinko: PLINKO, plinkoRows: PLINKO_ROWS, keno: KENO, wheel: WHEEL, tower: { ...TOWER, levels: TOWER_LEVELS }, edge: EDGE, minBet: MIN_BET, maxBet: MAX_BET });
  });

  // ----- Instant games -----
  app.post('/api/originals/:game/play', deps.authenticateUser, async (req, res) => {
    const game = String(req.params.game);
    if (!isGame(game) || !INSTANT.includes(game)) return void res.status(404).json({ error: 'Unknown game' });
    const user = getUser(req);
    try {
      const stake = validStake(req.body?.betAmount);
      const params = (req.body?.params ?? {}) as Record<string, unknown>;
      let seeds = newSeeds(req.body?.clientSeed);
      let r = resolveInstant(game, params, seeds, stake); // validates params before any money moves
      const want = demoMode(game);
      const controlled = want !== 'fair';
      const hit = (m: number) => (want === 'win' ? m > 1 : m < 1);
      for (let i = 0; controlled && !hit(r.multiplier) && i < 5000; i++) {
        seeds = newSeeds(req.body?.clientSeed);
        r = resolveInstant(game, params, seeds, stake);
      }
      if (controlled) r.details += DEMO_TAG;
      const multiplier = round2(r.multiplier * 10_000) / 10_000;
      const payout = Math.min(round2(stake * r.multiplier), deps.maxPayout?.(game) ?? Infinity);
      const roundId = `${game}_` + crypto.randomBytes(6).toString('hex');
      const balance = await deps.withUserLock(user.id, u => {
        debit(u, game, stake, roundId, `${NAMES[game]} bet`);
        credit(u, game, stake, payout, r.multiplier, roundId, `${r.details} — won`);
        return u.balance;
      });
      maybeAnnounce(user.username, game, payout, r.multiplier);
      res.json({
        success: true, roundId, balance, stake, payout, multiplier: round2(r.multiplier), win: payout > 0,
        result: r.result, ...(controlled ? { operatorControlled: true } : {}),
        fairness: { serverSeed: seeds.serverSeed, serverSeedHash: seeds.serverSeedHash, clientSeed: seeds.clientSeed, nonce: seeds.nonce }
      });
    } catch (err) {
      fail(res, err);
    }
  });

  // ----- Stepwise games -----
  const key = (userId: string, game: string) => `${userId}:${game}`;

  app.get('/api/originals/:game/active', deps.authenticateUser, (req, res) => {
    const s = sessions.get(key(getUser(req).id, String(req.params.game)));
    res.json({ session: s ? publicSession(s) : null });
  });

  app.post('/api/originals/:game/start', deps.authenticateUser, async (req, res) => {
    const game = String(req.params.game) as Session['game'];
    if (!(STEPWISE as string[]).includes(game)) return void res.status(404).json({ error: 'Unknown game' });
    const user = getUser(req);
    try {
      if (sessions.has(key(user.id, game))) throw new BetError('Finish your current round first');
      const stake = validStake(req.body?.betAmount);
      const p = (req.body?.params ?? {}) as Record<string, unknown>;
      const seeds = newSeeds(req.body?.clientSeed);
      const rand = floatStream(game, seeds);
      const s: Session = { id: `${game}_` + crypto.randomBytes(6).toString('hex'), userId: user.id, game, stake, seeds, rand, multiplier: 1, steps: 0 };

      if (game === 'mines') {
        const count = Math.floor(Number(p.mines));
        if (!(count >= 1 && count <= 24)) throw new BetError('Mines must be between 1 and 24');
        s.mineCount = count;
        s.mines = pickDistinct(rand, 25, count);
        s.revealed = [];
      } else if (game === 'tower') {
        const difficulty = typeof p.difficulty === 'string' && TOWER[p.difficulty] ? p.difficulty : 'medium';
        const d = TOWER[difficulty];
        s.difficulty = difficulty;
        s.layout = Array.from({ length: TOWER_LEVELS }, () => pickDistinct(rand, d.cols, d.bad));
        s.picks = [];
      } else {
        s.card = drawCard(rand);
        s.history = [{ card: s.card, multiplier: 1 }];
      }

      const balance = await deps.withUserLock(user.id, u => {
        debit(u, game, stake, s.id, `${NAMES[game]} bet`);
        return u.balance;
      });
      sessions.set(key(user.id, game), s);
      res.json({ success: true, balance, session: publicSession(s) });
    } catch (err) {
      fail(res, err);
    }
  });

  const finish = async (user: User, s: Session, won: boolean) => {
    sessions.delete(key(user.id, s.game));
    const payout = won ? Math.min(round2(s.stake * s.multiplier), deps.maxPayout?.(s.game) ?? Infinity) : 0;
    const balance = await deps.withUserLock(user.id, u => {
      credit(u, s.game, s.stake, payout, s.multiplier, s.id, `${NAMES[s.game]} cashout ${s.multiplier}x${s.controlled ? DEMO_TAG : ''}`);
      return u.balance;
    });
    if (won) maybeAnnounce(user.username, s.game, payout, s.multiplier);
    return { balance, payout };
  };

  app.post('/api/originals/:game/action', deps.authenticateUser, async (req, res) => {
    const user = getUser(req);
    const s = sessions.get(key(user.id, String(req.params.game)));
    if (!s) return void res.status(400).json({ error: 'No active round' });
    try {
      let lost = false;
      let complete = false;

      if (s.game === 'mines') {
        const tile = Math.floor(Number(req.body?.tile));
        if (!(tile >= 0 && tile < 25) || s.revealed!.includes(tile)) throw new BetError('Invalid tile');
        const want = demoMode('mines');
        if (want === 'lose' && !s.mines!.includes(tile)) {
          s.mines![secureInt(s.mines!.length)] = tile; s.controlled = true;
        } else if (want === 'win' && s.mines!.includes(tile)) {
          const free = Array.from({ length: 25 }, (_, i) => i).filter(i => i !== tile && !s.mines!.includes(i) && !s.revealed!.includes(i));
          if (free.length) { s.mines![s.mines!.indexOf(tile)] = free[secureInt(free.length)]; s.controlled = true; }
        }
        if (s.mines!.includes(tile)) {
          lost = true;
          s.revealed!.push(tile);
          s.multiplier = 0;
        } else {
          s.revealed!.push(tile);
          s.steps++;
          s.multiplier = minesMult(s.mineCount!, s.steps);
          complete = s.steps === 25 - s.mineCount!;
        }
      } else if (s.game === 'tower') {
        const d = TOWER[s.difficulty!];
        const col = Math.floor(Number(req.body?.col));
        if (!(col >= 0 && col < d.cols)) throw new BetError('Invalid tile');
        const want = demoMode('tower');
        const row = s.layout![s.steps];
        if (want === 'lose' && !row.includes(col)) { row[0] = col; s.controlled = true; }
        else if (want === 'win' && row.includes(col)) {
          const free = Array.from({ length: d.cols }, (_, i) => i).filter(i => !row.includes(i));
          row[row.indexOf(col)] = free[secureInt(free.length)]; s.controlled = true;
        }
        s.picks!.push(col);
        if (s.layout![s.steps].includes(col)) {
          lost = true;
          s.multiplier = 0;
        } else {
          s.steps++;
          s.multiplier = towerMult(d, s.steps);
          complete = s.steps === TOWER_LEVELS;
        }
      } else {
        const guess = req.body?.guess as 'higher' | 'lower' | 'skip';
        if (!['higher', 'lower', 'skip'].includes(guess)) throw new BetError('Invalid guess');
        const prev = s.card!;
        if (guess !== 'skip' && hiloProb(prev.rank, guess) >= 1) throw new BetError('That guess always wins — pick the other side or skip');
        let next = drawCard(s.rand);
        const want = demoMode('hilo');
        if (guess !== 'skip' && want !== 'fair') {
          const wins = (c: Card) => (guess === 'higher' ? c.rank >= prev.rank : c.rank <= prev.rank);
          for (let i = 0; wins(next) !== (want === 'win') && i < 500; i++) next = drawCard(secureFloat);
          s.controlled = true;
        }
        s.card = next;
        if (guess === 'skip') {
          s.history!.push({ card: next, guess, multiplier: s.multiplier });
        } else {
          const ok = guess === 'higher' ? next.rank >= prev.rank : next.rank <= prev.rank;
          if (ok) {
            s.multiplier = round2(s.multiplier * hiloMult(prev.rank, guess));
            s.steps++;
          } else {
            lost = true;
            s.multiplier = 0;
          }
          s.history!.push({ card: next, guess, multiplier: s.multiplier });
        }
      }

      if (lost) {
        const { balance } = await finish(user, s, false);
        return void res.json({ success: true, status: 'lost', balance, payout: 0, session: publicSession(s, true) });
      }
      if (complete) {
        const { balance, payout } = await finish(user, s, true);
        return void res.json({ success: true, status: 'cashed', balance, payout, session: publicSession(s, true) });
      }
      res.json({ success: true, status: 'active', session: publicSession(s) });
    } catch (err) {
      fail(res, err);
    }
  });

  app.post('/api/originals/:game/cashout', deps.authenticateUser, async (req, res) => {
    const user = getUser(req);
    const s = sessions.get(key(user.id, String(req.params.game)));
    if (!s) return void res.status(400).json({ error: 'No active round' });
    if (s.steps === 0) return void res.status(400).json({ error: 'Make at least one move before cashing out' });
    try {
      const { balance, payout } = await finish(user, s, true);
      res.json({ success: true, status: 'cashed', balance, payout, session: publicSession(s, true) });
    } catch (err) {
      fail(res, err);
    }
  });
}
