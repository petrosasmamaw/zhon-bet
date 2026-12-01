import crypto from 'crypto';
import pg from 'pg';
import type { User, WalletTransaction, SportsBet } from './types.js';

// ==========================================
// PERSISTENCE (Neon / any Postgres)
//
// The server keeps working state in memory (fast, lock-protected) and this module
// mirrors every change to Postgres in the background (write-behind, ~1s). On boot
// everything is loaded back, so a restart loses nothing.
// Without DATABASE_URL the app runs memory-only (data resets on restart).
// ==========================================

export interface Account extends User {
  phone: string;
  passwordHash: string;
  role: 'user' | 'admin' | 'agent';
  status: 'active' | 'banned';
  lastLoginAt?: number;
  /** agents sign in with email; their balance is their float */
  email?: string;
  agent?: AgentProfile;
  coupon?: string;
  bonus?: BonusState;
}

/**
 * Sign-up bonus under a wagering requirement. The bonus sits inside `balance` (so every game can bet with it)
 * but `locked` of it cannot be withdrawn until the player has staked amount × wagerX in total.
 */
export interface BonusState {
  code: string; amount: number; locked: number; wagered: number;
  status: 'active' | 'completed' | 'lost' | 'cancelled';
  grantedAt: number; endedAt?: number;
}

/** Payment agent: pays out / collects cash for players, earns a commission per order */
export interface AgentProfile { holder: string; telebirr: string; cbe: string }

export interface ReceiptCheck { ok: boolean | null; nameOk?: boolean; amountOk?: boolean; message: string; at: number }

export interface PaymentRequest {
  id: string;
  userId: string;
  username: string;
  phone: string;
  kind: 'deposit' | 'withdraw';
  amount: number;
  method: string;
  account: string;   // withdraw: payout account / deposit: sender account
  reference: string; // deposit: transaction reference from the payment app
  /** pending = waiting for an agent, claimed = an agent is handling it, approved = completed */
  status: 'pending' | 'claimed' | 'approved' | 'rejected';
  note?: string;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  agentId?: string;
  agentName?: string;
  claimedAt?: number;
  /** the customer picked this agent by name */
  targeted?: boolean;
  /** deposit: customer's transfer receipt / withdraw: agent's payout receipt */
  receiptUrl?: string;
  receiptCheck?: ReceiptCheck;
  payoutReceipt?: string;
  fee?: number;
  agentFee?: number;
  companyFee?: number;
  /** what the customer actually receives (deposit: credited / withdraw: paid out) */
  net?: number;
  /** agent-topup: agent credited a player directly / agent-float: agent bought float from the company */
  source?: 'agent-topup' | 'agent-float';
}

export interface GameSetting { enabled: boolean; minBet: number; maxBet: number; maxPayout: number }
export interface PaymentMethod { id: string; name: string; account: string; holder: string; enabled: boolean }
/** Sign-up coupon: a new player who enters an active code gets `amount` added to the balance. */
export interface Coupon {
  id: string; code: string; amount: number; active: boolean;
  /** 0 = unlimited */ maxUses: number; uses: number;
  expiresAt?: number; createdAt: number; createdBy: string;
}

export interface Settings {
  games: Record<string, GameSetting>;
  payments: { methods: PaymentMethod[]; minDeposit: number; maxDeposit: number; minWithdraw: number; maxWithdraw: number; feePct: number; agentPct: number; /** balance a player must always leave in the account */ keepBalance: number };
  maintenance: { enabled: boolean; message: string };
  coupons: Coupon[];
  /** wagerX: the bonus must be staked this many times before it can be withdrawn (0 = no requirement) */
  bonus: { wagerX: number };
}
export interface AdminLog { id: string; adminId: string; adminName: string; action: string; target: string; details: string; ts: number }

export const GAME_IDS = ['jetx', 'chicken', 'sports', 'dice', 'limbo', 'coinflip', 'wheel', 'roulette', 'plinko', 'keno', 'mines', 'tower', 'hilo'] as const;

export const DEFAULT_SETTINGS: Settings = {
  games: Object.fromEntries(GAME_IDS.map(id => [id, { enabled: true, minBet: 0.1, maxBet: 10_000, maxPayout: 100_000 }])),
  payments: {
    methods: [
      { id: 'telebirr', name: 'telebirr', account: '0900000000', holder: 'Zhon Bet', enabled: true },
      { id: 'cbe', name: 'CBE Birr', account: '1000000000000', holder: 'Zhon Bet', enabled: true },
      { id: 'bank', name: 'Bank transfer', account: '0000000000', holder: 'Zhon Bet', enabled: true }
    ],
    minDeposit: 10, maxDeposit: 100_000, minWithdraw: 50, maxWithdraw: 50_000, keepBalance: 10,
    /** fee taken from every deposit / withdrawal; agentPct of it goes to the agent, the rest to the company */
    feePct: 10, agentPct: 3
  },
  maintenance: { enabled: false, message: 'We are upgrading the site. Back soon!' },
  coupons: [],
  bonus: { wagerX: 20 }
};

// ---------- Passwords ----------

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const known = Buffer.from(hash, 'hex');
  return known.length === test.length && crypto.timingSafeEqual(known, test);
}

/** Ethiopian mobile numbers: 09xxxxxxxx / 07xxxxxxxx, also accepts +2519… / 2519… */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let p = raw.replace(/[\s\-()]/g, '');
  if (p.startsWith('+')) p = p.slice(1);
  if (p.startsWith('251')) p = '0' + p.slice(3);
  if (/^[79]\d{8}$/.test(p)) p = '0' + p;
  return /^0[79]\d{8}$/.test(p) ? p : null;
}

export interface Announcement {
  id: string; title: string; subtitle: string; imageUrl: string;
  ctaLabel: string; ctaTarget: string; // ctaTarget: an app view (casino, sports, mines...) or a full https:// link
  badge: string; enabled: boolean; order: number; createdAt: number; updatedAt: number;
}

// ---------- State shared with the server ----------

export interface State {
  users: Map<string, Account>;
  tokenToUserId: Map<string, string>;
  ledger: WalletTransaction[];
  payments: PaymentRequest[];
  sportsBets: SportsBet[];
  settings: Settings;
  adminLogs: AdminLog[];
  announcements: Announcement[];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ts BIGINT NOT NULL, data JSONB NOT NULL);
CREATE INDEX IF NOT EXISTS transactions_user_ts ON transactions (user_id, ts DESC);
CREATE TABLE IF NOT EXISTS payment_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, status TEXT NOT NULL, created_at BIGINT NOT NULL, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS sports_bets (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, status TEXT NOT NULL, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS admin_logs (id TEXT PRIMARY KEY, ts BIGINT NOT NULL, data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS announcements (id TEXT PRIMARY KEY, sort INT NOT NULL DEFAULT 0, data JSONB NOT NULL);
`;

export class Store {
  private pool: pg.Pool | null = null;
  private sigs = new Map<string, string>(); // "table:id" -> last saved signature
  private flushing = false;
  /** true once announcements were read from the DB (so the server knows whether to seed defaults) */
  annLoaded = false;
  readonly state: State;

  constructor() {
    this.state = {
      users: new Map(), tokenToUserId: new Map(), ledger: [], payments: [], sportsBets: [],
      settings: structuredClone(DEFAULT_SETTINGS), adminLogs: [], announcements: []
    };
  }

  get persistent() { return this.pool !== null; }

  async init(sportsBets: SportsBet[]) {
    this.state.sportsBets = sportsBets; // share the sports module's array
    const url = process.env.DATABASE_URL;
    if (!url) {
      console.warn('[Store] DATABASE_URL not set — running in memory only (data resets on restart)');
      return;
    }
    // SSL is configured explicitly below, so drop libpq-only params (avoids pg's sslmode deprecation warning)
    const conn = url.replace(/([?&])(sslmode|channel_binding)=[^&]*&?/g, '$1').replace(/[?&]$/, '');
    this.pool = new pg.Pool({ connectionString: conn, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true }, max: 5 });
    this.pool.on('error', err => console.error('[Store] pool error:', err.message));
    await this.pool.query(SCHEMA);

    const [u, s, t, p, b, st, l, an] = await Promise.all([
      this.pool.query('SELECT data FROM users'),
      this.pool.query('SELECT token, user_id FROM sessions'),
      this.pool.query('SELECT data FROM transactions ORDER BY ts DESC LIMIT 100000'),
      this.pool.query('SELECT data FROM payment_requests ORDER BY created_at DESC'),
      this.pool.query('SELECT data FROM sports_bets'),
      this.pool.query('SELECT key, data FROM settings'),
      this.pool.query('SELECT data FROM admin_logs ORDER BY ts DESC LIMIT 2000'),
      this.pool.query('SELECT data FROM announcements ORDER BY sort, id')
    ]);
    for (const r of u.rows) { this.state.users.set(r.data.id, r.data); this.sigs.set(`users:${r.data.id}`, JSON.stringify(r.data)); }
    for (const r of s.rows) { this.state.tokenToUserId.set(r.token, r.user_id); this.sigs.set(`sessions:${r.token}`, '1'); }
    for (const r of t.rows) { this.state.ledger.push(r.data); this.sigs.set(`transactions:${r.data.id}`, '1'); }
    for (const r of p.rows) { this.state.payments.push(r.data); this.sigs.set(`payment_requests:${r.data.id}`, JSON.stringify(r.data)); }
    for (const r of b.rows) { sportsBets.push(r.data); this.sigs.set(`sports_bets:${r.data.id}`, JSON.stringify(r.data)); }
    sportsBets.sort((a, c) => c.placedAt - a.placedAt);
    for (const r of l.rows) { this.state.adminLogs.push(r.data); this.sigs.set(`admin_logs:${r.data.id}`, '1'); }
    for (const r of an.rows) { this.state.announcements.push(r.data); this.sigs.set(`announcements:${r.data.id}`, JSON.stringify(r.data)); }
    this.annLoaded = true;
    const saved = st.rows.find(r => r.key === 'site')?.data as Partial<Settings> | undefined;
    if (saved) {
      this.state.settings = {
        ...structuredClone(DEFAULT_SETTINGS), ...saved,
        games: { ...DEFAULT_SETTINGS.games, ...(saved.games || {}) },
        payments: { ...DEFAULT_SETTINGS.payments, ...(saved.payments || {}) }
      };
      this.sigs.set('settings:site', JSON.stringify(this.state.settings));
    }
    console.log(`[Store] Neon connected — ${u.rowCount} users, ${t.rowCount} transactions, ${p.rowCount} payments, ${b.rowCount} sports bets loaded`);

    setInterval(() => void this.flush(), 1000).unref();
    const bye = async () => { await this.flush(); process.exit(0); };
    process.once('SIGINT', bye);
    process.once('SIGTERM', bye);
  }

  /** Write every new/changed record to Postgres. Safe to call often. */
  async flush() {
    if (!this.pool || this.flushing) return;
    this.flushing = true;
    const q = (sql: string, params: unknown[]) => this.pool!.query(sql, params);
    try {
      const s = this.state;
      for (const u of s.users.values()) {
        const sig = JSON.stringify(u);
        if (this.sigs.get(`users:${u.id}`) === sig) continue;
        await q('INSERT INTO users (id, phone, data) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET phone = $2, data = $3', [u.id, u.phone, sig]);
        this.sigs.set(`users:${u.id}`, sig);
      }
      // sessions: add new, remove logged-out
      const liveTokens = new Set(s.tokenToUserId.keys());
      for (const [token, userId] of s.tokenToUserId) {
        if (this.sigs.has(`sessions:${token}`)) continue;
        await q('INSERT INTO sessions (token, user_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [token, userId, Date.now()]);
        this.sigs.set(`sessions:${token}`, '1');
      }
      for (const key of [...this.sigs.keys()]) {
        if (key.startsWith('sessions:') && !liveTokens.has(key.slice(9))) {
          await q('DELETE FROM sessions WHERE token = $1', [key.slice(9)]);
          this.sigs.delete(key);
        }
      }
      // ledger entries are immutable: insert unseen ones (newest are at the front)
      const fresh = s.ledger.filter(t => !this.sigs.has(`transactions:${t.id}`));
      for (const t of fresh.reverse()) {
        await q('INSERT INTO transactions (id, user_id, ts, data) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [t.id, t.userId, t.timestamp, JSON.stringify(t)]);
        this.sigs.set(`transactions:${t.id}`, '1');
      }
      for (const p of s.payments) {
        const sig = JSON.stringify(p);
        if (this.sigs.get(`payment_requests:${p.id}`) === sig) continue;
        await q('INSERT INTO payment_requests (id, user_id, status, created_at, data) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO UPDATE SET status = $3, data = $5', [p.id, p.userId, p.status, p.createdAt, sig]);
        this.sigs.set(`payment_requests:${p.id}`, sig);
      }
      for (const b of s.sportsBets) {
        const sig = JSON.stringify(b);
        if (this.sigs.get(`sports_bets:${b.id}`) === sig) continue;
        await q('INSERT INTO sports_bets (id, user_id, status, data) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET status = $3, data = $4', [b.id, b.userId, b.status, sig]);
        this.sigs.set(`sports_bets:${b.id}`, sig);
      }
      const ssig = JSON.stringify(s.settings);
      if (this.sigs.get('settings:site') !== ssig) {
        await q('INSERT INTO settings (key, data) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET data = $2', ['site', ssig]);
        this.sigs.set('settings:site', ssig);
      }
      for (const l of s.adminLogs) {
        if (this.sigs.has(`admin_logs:${l.id}`)) continue;
        await q('INSERT INTO admin_logs (id, ts, data) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [l.id, l.ts, JSON.stringify(l)]);
        this.sigs.set(`admin_logs:${l.id}`, '1');
      }
      const liveAnn = new Set(s.announcements.map(a => a.id));
      for (const a of s.announcements) {
        const sig = JSON.stringify(a);
        if (this.sigs.get(`announcements:${a.id}`) === sig) continue;
        await q('INSERT INTO announcements (id, sort, data) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET sort = $2, data = $3', [a.id, a.order, sig]);
        this.sigs.set(`announcements:${a.id}`, sig);
      }
      for (const key of [...this.sigs.keys()]) {
        if (key.startsWith('announcements:') && !liveAnn.has(key.slice(14))) {
          await q('DELETE FROM announcements WHERE id = $1', [key.slice(14)]);
          this.sigs.delete(key);
        }
      }
    } catch (err) {
      console.error('[Store] flush failed (will retry):', (err as Error).message);
    } finally {
      this.flushing = false;
    }
  }
}
