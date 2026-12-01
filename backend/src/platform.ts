import crypto from 'crypto';
import express from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import type { ChatMessage, WalletTransaction } from './types.js';
import {
  type Account, type Coupon, type Announcement, type PaymentRequest, type Settings, type Store,
  GAME_IDS, hashPassword, verifyPassword, normalizePhone
} from './store.js';
import { adminSettleBet, type SportsDeps } from './sports.js';
import { registerAgents, fees, agentAccount, AGENT_METHODS } from './agents.js';

// ==========================================
// Accounts (phone + password), wallet requests, game guard and the admin API
// ==========================================

interface Deps {
  store: Store;
  io: SocketIOServer;
  authenticateUser: express.RequestHandler;
  withUserLock: <T>(userId: string, task: (user: Account) => Promise<T> | T) => Promise<T>;
  sportsDeps: SportsDeps;
  chatMessages: ChatMessage[];
  announce: (message: string, badge: string) => void;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const rid = (p: string) => `${p}_` + crypto.randomBytes(8).toString('hex');
const DAY = 86_400_000;
const AVATARS = ['bot', 'ghost', 'zap', 'orbit', 'rocket', 'flame', 'gem', 'crown', 'glasses', 'sparkles', 'target', 'cpu'];

type Req = express.Request & { user: Account };
const me = (req: express.Request) => (req as Req).user;

export function publicUser(u: Account) {
  return { id: u.id, username: u.username, avatar: u.avatar, balance: u.balance, createdAt: u.createdAt, phone: u.phone, role: u.role,
    ...(u.email ? { email: u.email } : {}), ...(u.agent ? { agent: u.agent } : {}) };
}

/** Session cookie (httpOnly) so a refresh or new tab restores the login even without localStorage. */
export const SESSION_COOKIE = "zhon_session";
export function cookieToken(req: express.Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return decodeURIComponent(v.join("="));
  }
  return undefined;
}
const setSessionCookie = (res: express.Response, token: string) =>
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 30 * 24 * 3600 * 1000, path: "/" });

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const send = (res: express.Response, err: unknown) => {
  const e = err as Error;
  const status = err instanceof HttpError ? err.status : e.message === 'User not found' ? 404 : 500;
  if (status === 500) console.error('[Platform]', e);
  res.status(status).json({ error: e.message || 'Server error' });
};
const wrap = (fn: (req: express.Request, res: express.Response) => unknown): express.RequestHandler =>
  async (req, res) => { try { await fn(req, res); } catch (err) { send(res, err); } };

const num = (v: unknown, name: string) => {
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  if (typeof n !== 'number' || !isFinite(n)) throw new HttpError(400, `${name} must be a number`);
  return round2(n);
};
const str = (v: unknown, name: string, min = 1, max = 120) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) throw new HttpError(400, `${name} is required (${min}-${max} characters)`);
  return s;
};

const IMG = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1400&q=75`;
const DEFAULT_ANNOUNCEMENTS: Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>[] = [
  { title: 'Welcome bonus: 100% up to $500', subtitle: 'Make your first deposit with Telebirr or CBE and we double it. Play casino or football.', imageUrl: IMG('1596838132731-3301c3fd4317'), ctaLabel: 'Deposit now', ctaTarget: 'deposit', badge: 'New players', enabled: true, order: 1 },
  { title: 'Premier League & Champions League', subtitle: 'Live odds on every match this weekend. Build a multi and boost your winnings.', imageUrl: IMG('1522778119026-d647f0596c20'), ctaLabel: 'Bet on football', ctaTarget: 'sports', badge: 'Football', enabled: true, order: 2 },
  { title: 'Fly high with SkyJet', subtitle: 'Cash out before the jet flies away. Multipliers over 100x every hour.', imageUrl: IMG('1511512578047-dfb367046420'), ctaLabel: 'Play SkyJet', ctaTarget: 'jetx', badge: 'Crash game', enabled: true, order: 3 },
  { title: 'Weekly cup: win the top-5 prize pool', subtitle: 'Pick the five biggest matches correctly and share the jackpot.', imageUrl: IMG('1518091043644-c1d4457512c6'), ctaLabel: 'Make my picks', ctaTarget: 'sports', badge: 'Jackpot', enabled: true, order: 4 },
  { title: '10 Originals, 99% RTP', subtitle: 'Mines, Dice, Hi-Lo, Roulette and more, all provably fair with instant payouts.', imageUrl: IMG('1541278107931-e006523892df'), ctaLabel: 'Explore games', ctaTarget: 'casino', badge: 'Casino', enabled: true, order: 5 }
];

/** Fill the banner carousel once (an admin deleting every banner later is respected). */
export function seedAnnouncements(store: Store) {
  const st = store.state.settings as Settings & { announcementsSeeded?: boolean };
  if (st.announcementsSeeded || store.state.announcements.length) { st.announcementsSeeded = true; return; }
  const now = Date.now();
  store.state.announcements.push(...DEFAULT_ANNOUNCEMENTS.map(a => ({ ...a, id: rid('ann'), createdAt: now, updatedAt: now })));
  st.announcementsSeeded = true;
  console.log(`[Announcements] seeded ${DEFAULT_ANNOUNCEMENTS.length} banners`);
}

/** Seed / promote the admin account from .env (password only set on first creation). */
export function seedAdmin(store: Store) {
  const phone = normalizePhone(process.env.ADMIN_PHONE || '');
  const password = process.env.ADMIN_PASSWORD || '';
  if (!phone || password.length < 6) { console.warn('[Admin] ADMIN_PHONE / ADMIN_PASSWORD not set — no admin seeded'); return; }
  const existing = [...store.state.users.values()].find(u => u.phone === phone);
  if (existing) { existing.role = 'admin'; existing.status = 'active'; return; }
  const id = rid('usr');
  store.state.users.set(id, {
    id, phone, username: 'Admin', avatar: 'crown', balance: 0, createdAt: Date.now(),
    passwordHash: hashPassword(password), role: 'admin', status: 'active'
  });
  console.log(`[Admin] admin account created for ${phone}`);
}

export function registerPlatform(app: express.Express, deps: Deps) {
  const { store, io, withUserLock } = deps;
  const S = store.state;
  const settings = () => S.settings;

  const userRoom = (id: string) => `user:${id}`;
  const pushBalance = (u: Account, extra: Record<string, unknown> = {}) =>
    io.to(userRoom(u.id)).emit('wallet:update', { balance: u.balance, ...extra });
  const log = (admin: Account, action: string, target: string, details: string) => {
    S.adminLogs.unshift({ id: rid('log'), adminId: admin.id, adminName: admin.username, action, target, details, ts: Date.now() });
    if (S.adminLogs.length > 5000) S.adminLogs.length = 5000;
  };
  const addTx = (tx: Omit<WalletTransaction, 'id' | 'timestamp'>) => S.ledger.unshift({ id: rid('tx'), timestamp: Date.now(), ...tx });

  // ---------- Bonus wagering ----------
  const wagerX = () => S.settings.bonus?.wagerX ?? 20;
  /** Locked (not withdrawable) part of the balance. Real money is spent first, so losses only eat the bonus once real money is gone. */
  const bonusLocked = (u: Account) => (u.bonus?.status === 'active' ? round2(Math.min(u.bonus.locked, Math.max(0, u.balance))) : 0);
  const bonusView = (u: Account) => {
    const b = u.bonus;
    if (!b) return null;
    const x = wagerX(), required = round2(b.amount * x);
    const active = b.status === 'active';
    return {
      code: b.code, amount: b.amount, status: b.status, grantedAt: b.grantedAt, endedAt: b.endedAt,
      locked: bonusLocked(u), wagered: round2(b.wagered), required, wagerX: x,
      times: b.amount > 0 ? round2(b.wagered / b.amount) : 0,
      progress: active ? (required > 0 ? Math.min(1, b.wagered / required) : 1) : b.status === 'completed' ? 1 : Math.min(1, required > 0 ? b.wagered / required : 0)
    };
  };
  const pushBonus = (u: Account) => io.to(userRoom(u.id)).emit('bonus:update', { bonus: bonusView(u) });
  /** Re-evaluate after every bet: shrink the lock with losses, finish when the requirement is met. */
  const settleBonus = (u: Account, rawAdd: (r: WalletTransaction) => void) => {
    const b = u.bonus;
    if (!b || b.status !== 'active') return;
    const required = b.amount * wagerX();
    if (b.wagered >= required) {
      b.locked = bonusLocked(u);
      b.status = 'completed'; b.endedAt = Date.now();
      rawAdd({ id: rid('tx'), timestamp: Date.now(), userId: u.id, type: 'bonus', game: 'wallet', amount: b.locked, profit: 0, balanceAfter: u.balance,
        details: `Bonus ${b.code} unlocked — wagering complete, ${b.locked.toFixed(2)} is now withdrawable` } as WalletTransaction);
      io.to(userRoom(u.id)).emit('wallet:update', { balance: u.balance, message: `Bonus unlocked! ${b.locked.toFixed(2)} is now withdrawable.` });
    }
    pushBonus(u);
  };
  {
    // Every game writes its stake into the shared ledger, so wagering is counted in one place.
    // Odds never matter: a 25 stake adds 25 to progress, whatever the odds or result.
    const rawUnshift = S.ledger.unshift.bind(S.ledger);
    const rawAdd = (r: WalletTransaction) => { rawUnshift(r); };
    S.ledger.unshift = (...rows: WalletTransaction[]) => {
      const n = rawUnshift(...rows);
      for (const r of rows) {
        // A deposit is real money: cap the lock at what was left before it, so lost bonus money is never re-locked from deposits.
        if (r.type === 'deposit') {
          const du = S.users.get(r.userId);
          if (du?.bonus?.status === 'active') {
            const before = Math.max(0, r.balanceAfter - r.amount);
            du.bonus.locked = round2(Math.min(du.bonus.locked, before));
            if (du.bonus.locked < 0.01) { du.bonus.status = 'lost'; du.bonus.endedAt = Date.now(); du.bonus.locked = 0; }
            pushBonus(du);
          }
          continue;
        }
        const isStake = r.type === 'bet', isVoid = r.type === 'refund' && r.game !== 'wallet';
        if (!isStake && !isVoid) continue;
        const u = S.users.get(r.userId);
        if (!u?.bonus || u.bonus.status !== 'active') continue;
        u.bonus.wagered = round2(Math.max(0, u.bonus.wagered + (isStake ? r.amount : -r.amount)));
        settleBonus(u, rawAdd);
      }
      return n;
    };
  }
  const newSession = (u: Account) => {
    const token = 'tok_' + crypto.randomBytes(24).toString('hex');
    S.tokenToUserId.set(token, u.id);
    return token;
  };
  const kick = (userId: string) => {
    for (const [t, id] of S.tokenToUserId) if (id === userId) S.tokenToUserId.delete(t);
    io.to(userRoom(userId)).emit('auth:kicked');
  };

  // ---------- Socket rooms (personal wallet updates + admin feed) ----------
  io.on('connection', socket => {
    socket.on('auth', (token: unknown) => {
      for (const room of socket.rooms) if (room !== socket.id) socket.leave(room);
      const id = typeof token === 'string' ? S.tokenToUserId.get(token) : undefined;
      const u = id ? S.users.get(id) : undefined;
      if (!u || u.status !== 'active') return;
      socket.join(userRoom(u.id));
      if (u.role === 'admin') socket.join('admins');
    });
  });

  // ---------- Simple login throttle ----------
  const attempts = new Map<string, { n: number; until: number }>();
  const throttle = (key: string) => {
    const a = attempts.get(key);
    if (a && a.until > Date.now() && a.n >= 8) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
  };
  const failed = (key: string) => {
    const a = attempts.get(key);
    attempts.set(key, a && a.until > Date.now() ? { n: a.n + 1, until: a.until } : { n: 1, until: Date.now() + 10 * 60_000 });
  };

  // ---------- Sign-up coupons ----------
  const couponCode = (v: unknown) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
  /** Returns the usable coupon, null when no code was entered, or throws a clear error. */
  const findCoupon = (raw: unknown) => {
    const code = couponCode(raw);
    if (!code) return null;
    const c = (S.settings.coupons ?? []).find(x => x.code === code);
    if (!c || !c.active) throw new HttpError(400, 'This coupon code is not valid');
    if (c.expiresAt && c.expiresAt < Date.now()) throw new HttpError(400, 'This coupon code has expired');
    if (c.maxUses > 0 && c.uses >= c.maxUses) throw new HttpError(400, 'This coupon code has been fully used');
    return c;
  };

  // ==========================================
  // AUTH
  // ==========================================
  app.post('/api/auth/register', wrap((req, res) => {
    const phone = normalizePhone(req.body?.phone);
    if (!phone) throw new HttpError(400, 'Enter a valid phone number (09XXXXXXXX or 07XXXXXXXX)');
    const username = str(req.body?.username, 'Username', 3, 20);
    if (!/^[\p{L}\p{N}_. -]+$/u.test(username)) throw new HttpError(400, 'Username can only contain letters, numbers, _ . -');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 100) throw new HttpError(400, 'Password must be at least 6 characters');
    const all = [...S.users.values()];
    if (all.some(u => u.phone === phone)) throw new HttpError(409, 'This phone number is already registered');
    if (all.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new HttpError(409, 'Username is taken');
    const coupon = findCoupon(req.body?.coupon);

    const u: Account = {
      id: rid('usr'), phone, username, avatar: AVATARS[crypto.randomInt(AVATARS.length)], balance: 0,
      createdAt: Date.now(), passwordHash: hashPassword(password), role: 'user', status: 'active', lastLoginAt: Date.now()
    };
    S.users.set(u.id, u);
    if (coupon) {
      coupon.uses += 1;
      u.balance = round2(u.balance + coupon.amount);
      u.coupon = coupon.code;
      if (wagerX() > 0) u.bonus = { code: coupon.code, amount: coupon.amount, locked: coupon.amount, wagered: 0, status: 'active', grantedAt: Date.now() };
      addTx({ userId: u.id, type: 'bonus', game: 'wallet', amount: coupon.amount, profit: coupon.amount, balanceAfter: u.balance, details: `Sign-up coupon ${coupon.code}` });
    }
    io.to('admins').emit('admin:event', { kind: 'user', message: `New player ${u.username} (${u.phone})${coupon ? ` · coupon ${coupon.code} +${coupon.amount}` : ''}` });
    const token = newSession(u);
    setSessionCookie(res, token);
    res.status(201).json({ user: publicUser(u), token, bonus: coupon ? { code: coupon.code, amount: coupon.amount } : null });
  }));

  app.post('/api/auth/login', wrap((req, res) => {
    const ident = String(req.body?.login ?? req.body?.phone ?? '').trim().toLowerCase();
    const byEmail = ident.includes('@');
    const phone = byEmail ? null : normalizePhone(ident);
    const key = `${req.ip}|${byEmail ? ident : phone}`;
    throttle(key);
    const u = byEmail ? [...S.users.values()].find(x => x.email === ident)
      : phone ? [...S.users.values()].find(x => x.phone === phone) : undefined;
    if (!u || !verifyPassword(String(req.body?.password ?? ''), u.passwordHash)) {
      failed(key);
      throw new HttpError(401, `Wrong ${byEmail ? 'email' : 'phone number'} or password`);
    }
    if (u.status === 'banned') throw new HttpError(403, 'This account is suspended. Contact support.');
    attempts.delete(key);
    u.lastLoginAt = Date.now();
    const token = newSession(u);
    setSessionCookie(res, token);
    res.json({ user: publicUser(u), token });
  }));

  app.post('/api/auth/logout', (req, res) => {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) S.tokenToUserId.delete(h.slice(7));
    const c = cookieToken(req);
    if (c) S.tokenToUserId.delete(c);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ success: true });
  });

  // Signed-out visitors get { user: null } (200) instead of a 401, so the console stays clean
  app.get('/api/auth/me', (req, res) => {
    const h = req.headers.authorization;
    const header = h?.startsWith('Bearer ') ? h.slice(7) : undefined;
    const cookie = cookieToken(req);
    const token = [header, cookie].find(t => t && S.tokenToUserId.has(t));
    const u = token ? S.users.get(S.tokenToUserId.get(token)!) : undefined;
    if (!u || u.status !== 'active') { if (cookie && !token) res.clearCookie(SESSION_COOKIE, { path: '/' }); res.json({ user: null }); return; }
    res.json({ user: publicUser(u), token });
  });

  app.post('/api/auth/password', deps.authenticateUser, wrap((req, res) => {
    const u = me(req);
    if (!verifyPassword(String(req.body?.current ?? ''), u.passwordHash)) throw new HttpError(400, 'Current password is wrong');
    const next = String(req.body?.password ?? '');
    if (next.length < 6) throw new HttpError(400, 'New password must be at least 6 characters');
    u.passwordHash = hashPassword(next);
    res.json({ success: true });
  }));

  // ==========================================
  // GAME GUARD — on/off switch, stake limits, maintenance
  // ==========================================
  app.get('/api/games/status', (_req, res) => {
    const s = settings();
    res.json({
      maintenance: s.maintenance,
      games: Object.fromEntries(Object.entries(s.games).map(([id, g]) => [id, { enabled: g.enabled, minBet: g.minBet, maxBet: g.maxBet, maxPayout: g.maxPayout }]))
    });
  });

  const guarded: [RegExp, (m: RegExpMatchArray) => string, string][] = [
    [/^\/api\/jetx\/bet$/, () => 'jetx', 'betAmount'],
    [/^\/api\/chicken\/start$/, () => 'chicken', 'betAmount'],
    [/^\/api\/originals\/([a-z]+)\/(?:play|start)$/, m => m[1], 'betAmount'],
    [/^\/api\/sports\/bet$/, () => 'sports', 'stake']
  ];
  const tokenUser = (req: express.Request) => {
    const h = req.headers.authorization;
    const t = h?.startsWith('Bearer ') ? h.slice(7) : cookieToken(req);
    const id = t ? S.tokenToUserId.get(t) : undefined;
    return id ? S.users.get(id) : undefined;
  };
  app.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    for (const [re, game, field] of guarded) {
      const m = req.path.match(re);
      if (!m) continue;
      if (tokenUser(req)?.role === 'agent') return void res.status(403).json({ error: 'Agent accounts cannot place bets' });
      const s = settings();
      const id = game(m);
      const g = s.games[id];
      if (s.maintenance.enabled) return void res.status(503).json({ error: s.maintenance.message || 'Site under maintenance' });
      if (!g) return next();
      if (!g.enabled) return void res.status(503).json({ error: 'This game is temporarily closed' });
      const stake = Number(req.body?.[field]);
      if (isFinite(stake) && (stake < g.minBet || stake > g.maxBet)) {
        return void res.status(400).json({ error: `Bet must be between $${g.minBet} and $${g.maxBet.toLocaleString()}` });
      }
      return next();
    }
    next();
  });

  // ==========================================
  // WALLET — deposit / withdraw requests (approved by admin)
  // ==========================================
  app.get('/api/wallet/config', (_req, res) => {
    const p = settings().payments;
    res.json({
      methods: p.methods.filter(m => m.enabled).map(({ id, name, account, holder }) => ({ id, name, account, holder })),
      minDeposit: p.minDeposit, maxDeposit: p.maxDeposit, minWithdraw: p.minWithdraw, maxWithdraw: p.maxWithdraw, keepBalance: p.keepBalance ?? 10,
      feePct: p.feePct, agentPct: p.agentPct
    });
  });

  app.get('/api/wallet/requests', deps.authenticateUser, (req, res) => {
    const u = me(req);
    const c = settings().payments;
    res.json({
      requests: S.payments.filter(p => p.userId === u.id).slice(0, 30).map(p => ({
        ...p, ...(p.fee === undefined ? fees(p.amount, c.feePct, c.agentPct) : {}),
        // where to send the money once an agent has the deposit
        payTo: p.kind === 'deposit' && p.status === 'claimed' ? agentAccount(S.users.get(p.agentId ?? ''), p.method) : undefined,
        agentPhone: p.status === 'claimed' ? S.users.get(p.agentId ?? '')?.agent?.telebirr || undefined : undefined
      }))
    });
  });

  const method = (id: unknown) => {
    const m = settings().payments.methods.find(x => x.id === id && x.enabled);
    if (!m) throw new HttpError(400, 'Choose a payment method');
    return m;
  };
  const notifyAdmins = (p: PaymentRequest) =>
    io.to('admins').emit('admin:payment', { id: p.id, kind: p.kind, amount: p.amount, username: p.username, method: p.method });

  const noAgents = (u: Account) => { if (u.role === 'agent') throw new HttpError(403, 'Agents use the agent dashboard for payments'); };
  /** Customer may name an agent; otherwise the request goes to the open claim board */
  const pickAgent = (v: unknown, methodId: string) => {
    const name = typeof v === 'string' ? v.trim().toLowerCase() : '';
    if (!name) return undefined;
    const a = [...S.users.values()].find(x => x.role === 'agent' && x.status === 'active' && x.username.toLowerCase() === name);
    if (!a) throw new HttpError(404, 'No active agent with that name');
    if (!(AGENT_METHODS as readonly string[]).includes(methodId) || !agentAccount(a, methodId)?.account) throw new HttpError(400, `Agent ${a.username} does not take ${methodId}`);
    return a;
  };
  const cleanReceipt = (v: unknown) => {
    const r = typeof v === 'string' ? v.trim() : '';
    if (!r) return '';
    if (!/^https?:\/\/\S+$/i.test(r) || r.length > 500) throw new HttpError(400, 'Receipt must be a link starting with https://');
    if (S.payments.some(p => p.status !== 'rejected' && (p.receiptUrl === r || p.payoutReceipt === r))) throw new HttpError(409, 'This receipt link was already used');
    return r;
  };
  const assign = (p: PaymentRequest, a: Account | undefined) => {
    if (!a) return;
    p.status = 'claimed'; p.agentId = a.id; p.agentName = a.username; p.claimedAt = Date.now(); p.targeted = true;
  };
  const notifyAgents = () => io.to('agents').emit('agent:orders');

  app.post('/api/wallet/requests/:id/receipt', deps.authenticateUser, wrap((req, res) => {
    const u = me(req);
    const p = S.payments.find(x => x.id === String(req.params.id) && x.userId === u.id);
    if (!p || p.kind !== 'deposit') throw new HttpError(404, 'Request not found');
    if (p.status !== 'pending' && p.status !== 'claimed') throw new HttpError(409, `Request is ${p.status}`);
    const r = cleanReceipt(req.body?.receiptUrl);
    if (!r) throw new HttpError(400, 'Paste the receipt link');
    p.receiptUrl = r; delete p.receiptCheck;
    notifyAgents();
    res.json({ request: p });
  }));

  app.post('/api/wallet/deposit', deps.authenticateUser, wrap((req, res) => {
    const u = me(req);
    noAgents(u);
    const cfg = settings().payments;
    const amount = num(req.body?.amount, 'Amount');
    if (amount < cfg.minDeposit || amount > cfg.maxDeposit) throw new HttpError(400, `Deposit must be between $${cfg.minDeposit} and $${cfg.maxDeposit.toLocaleString()}`);
    const m = method(req.body?.method);
    const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim().slice(0, 60) : '';
    if (S.payments.filter(p => p.userId === u.id && p.kind === 'deposit' && (p.status === 'pending' || p.status === 'claimed')).length >= 3) {
      throw new HttpError(429, 'You already have 3 deposits in progress');
    }
    if (reference && S.payments.some(p => p.kind === 'deposit' && p.method === m.id && p.reference.toLowerCase() === reference.toLowerCase() && p.status !== 'rejected')) {
      throw new HttpError(409, 'This transaction reference was already submitted');
    }
    const agent = pickAgent(req.body?.agent, m.id);
    const receiptUrl = cleanReceipt(req.body?.receiptUrl);
    const p: PaymentRequest = {
      id: rid('dep'), userId: u.id, username: u.username, phone: u.phone, kind: 'deposit', amount, method: m.id,
      account: typeof req.body?.account === 'string' ? req.body.account.trim().slice(0, 60) : u.phone,
      reference, status: 'pending', createdAt: Date.now(), ...(receiptUrl ? { receiptUrl } : {})
    };
    assign(p, agent);
    S.payments.unshift(p);
    notifyAdmins(p);
    notifyAgents();
    res.status(201).json({ request: p });
  }));

  app.get('/api/wallet/bonus', deps.authenticateUser, (req, res) => {
    const u = me(req);
    const locked = bonusLocked(u);
    res.json({ balance: u.balance, real: round2(u.balance - locked), locked, keep: settings().payments.keepBalance ?? 10, bonus: bonusView(u) });
  });

  app.post('/api/wallet/withdraw', deps.authenticateUser, wrap(async (req, res) => {
    const u = me(req);
    noAgents(u);
    const cfg = settings().payments;
    const amount = num(req.body?.amount, 'Amount');
    if (amount < cfg.minWithdraw || amount > cfg.maxWithdraw) throw new HttpError(400, `Withdrawal must be between $${cfg.minWithdraw} and $${cfg.maxWithdraw.toLocaleString()}`);
    const m = method(req.body?.method);
    const account = str(req.body?.account, 'Payout account', 4, 60);
    const agent = typeof req.body?.agent === 'string' && req.body.agent.trim() ? pickAgent(req.body.agent, m.id) : undefined;
    const p = await withUserLock(u.id, acc => {
      const keep = cfg.keepBalance ?? 10;
      const locked = bonusLocked(acc);
      const available = round2(Math.max(0, acc.balance - keep - locked));
      if (amount > available && locked > 0) throw new HttpError(400, `${locked.toFixed(2)} of your balance is bonus money — finish the bonus progress first. You can withdraw up to ${available.toFixed(2)} now`);
      if (amount > available) throw new HttpError(400, available > 0
        ? `You must keep ${keep} in your account — you can withdraw up to ${available}`
        : `You must keep at least ${keep} in your account — nothing to withdraw yet`);
      acc.balance = round2(acc.balance - amount);
      const req2: PaymentRequest = {
        id: rid('wd'), userId: acc.id, username: acc.username, phone: acc.phone, kind: 'withdraw', amount, method: m.id,
        account, reference: '', status: 'pending', createdAt: Date.now()
      };
      addTx({ userId: acc.id, type: 'withdraw', game: 'wallet', amount, profit: -amount, balanceAfter: acc.balance, details: `Withdrawal request via ${m.name} (pending)` });
      assign(req2, agent);
      S.payments.unshift(req2);
      return req2;
    });
    notifyAdmins(p);
    notifyAgents();
    res.status(201).json({ request: p, balance: u.balance });
  }));

  // ==========================================
  // ADMIN
  // ==========================================
  // Public: active banners for the home page carousel
  app.get('/api/announcements', (_req, res) => {
    res.json({ announcements: S.announcements.filter(a => a.enabled).sort((a, b) => a.order - b.order) });
  });

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    if (me(req)?.role !== 'admin') return void res.status(403).json({ error: 'Admins only' });
    next();
  };
  const admin = express.Router();
  admin.use(deps.authenticateUser, requireAdmin);
  app.use('/api/admin', admin);

  const players = () => [...S.users.values()].filter(u => u.role === 'user');
  const isPlay = (t: WalletTransaction) => t.game !== 'wallet';

  admin.get('/dashboard', (_req, res) => {
    const now = Date.now();
    const since = now - DAY;
    const ps = players();
    const games: Record<string, { bets: number; wagered: number; paid: number; ggr: number }> = {};
    for (const id of GAME_IDS) games[id] = { bets: 0, wagered: 0, paid: 0, ggr: 0 };
    const day = { wagered: 0, paid: 0, deposits: 0, withdrawals: 0, bets: 0 };
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now - (6 - i) * DAY); d.setHours(0, 0, 0, 0);
      return { date: d.getTime(), deposits: 0, withdrawals: 0, ggr: 0 };
    });
    const bucket = (ts: number) => { for (let i = days.length - 1; i >= 0; i--) if (ts >= days[i].date) return days[i]; return null; };
    const activeUsers = new Set<string>();

    for (const t of S.ledger) {
      if (!isPlay(t)) continue;
      const g = (games[t.game] ??= { bets: 0, wagered: 0, paid: 0, ggr: 0 });
      const b = bucket(t.timestamp);
      if (t.type === 'bet') {
        g.bets++; g.wagered += t.amount;
        if (b) b.ggr += t.amount;
        if (t.timestamp >= since) { day.wagered += t.amount; day.bets++; activeUsers.add(t.userId); }
      } else if (t.type === 'payout') {
        g.paid += t.amount;
        if (b) b.ggr -= t.amount;
        if (t.timestamp >= since) day.paid += t.amount;
      } else if (t.type === 'refund') {
        g.wagered -= t.amount;
        if (b) b.ggr -= t.amount;
        if (t.timestamp >= since) day.wagered -= t.amount;
      }
    }
    // Sports stakes are not 'bet' ledger rows from originals but share the type, so they are already counted above.
    let depTotal = 0, wdTotal = 0, pendDep = 0, pendDepSum = 0, pendWd = 0, pendWdSum = 0;
    const feeRev = { company: 0, agents: 0, today: 0 };
    for (const p of S.payments) {
      if (p.status === 'approved') {
        feeRev.company += p.companyFee ?? 0; feeRev.agents += p.agentFee ?? 0;
        if ((p.reviewedAt ?? 0) >= since) feeRev.today += p.companyFee ?? 0;
      }
      if (p.status === 'pending' || p.status === 'claimed') {
        if (p.kind === 'deposit') { pendDep++; pendDepSum += p.amount; } else { pendWd++; pendWdSum += p.amount; }
      } else if (p.status === 'approved') {
        const b = bucket(p.reviewedAt ?? p.createdAt);
        if (p.kind === 'deposit') { depTotal += p.amount; if (b) b.deposits += p.amount; if ((p.reviewedAt ?? 0) >= since) day.deposits += p.amount; }
        else { wdTotal += p.amount; if (b) b.withdrawals += p.amount; if ((p.reviewedAt ?? 0) >= since) day.withdrawals += p.amount; }
      }
    }
    for (const g of Object.values(games)) { g.wagered = round2(g.wagered); g.paid = round2(g.paid); g.ggr = round2(g.wagered - g.paid); }
    const totals = Object.values(games).reduce((a, g) => ({ wagered: a.wagered + g.wagered, paid: a.paid + g.paid }), { wagered: 0, paid: 0 });

    res.json({
      users: { total: ps.length, new24h: ps.filter(u => u.createdAt >= since).length, active24h: activeUsers.size, banned: ps.filter(u => u.status === 'banned').length, online: io.engine.clientsCount },
      balances: round2(ps.reduce((a, u) => a + u.balance, 0)),
      agents: { count: [...S.users.values()].filter(u => u.role === 'agent').length, float: round2([...S.users.values()].filter(u => u.role === 'agent').reduce((a, u) => a + u.balance, 0)) },
      fees: { company: round2(feeRev.company), agents: round2(feeRev.agents), today: round2(feeRev.today) },
      payments: { pendingDeposits: pendDep, pendingDepositSum: round2(pendDepSum), pendingWithdrawals: pendWd, pendingWithdrawalSum: round2(pendWdSum), deposits: round2(depTotal), withdrawals: round2(wdTotal) },
      casino: { wagered: round2(totals.wagered), paid: round2(totals.paid), ggr: round2(totals.wagered - totals.paid) },
      day: { ...day, wagered: round2(day.wagered), paid: round2(day.paid), ggr: round2(day.wagered - day.paid), deposits: round2(day.deposits), withdrawals: round2(day.withdrawals) },
      sports: { open: S.sportsBets.filter(b => b.status === 'pending').length, openStake: round2(S.sportsBets.filter(b => b.status === 'pending').reduce((a, b) => a + b.stake, 0)) },
      games, daily: days.map(d => ({ ...d, deposits: round2(d.deposits), withdrawals: round2(d.withdrawals), ggr: round2(d.ggr) })),
      persistent: store.persistent
    });
  });

  // ----- Users -----
  admin.get('/users', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const status = String(req.query.status ?? '');
    const stats = new Map<string, { wagered: number; won: number }>();
    for (const t of S.ledger) {
      if (!isPlay(t)) continue;
      const s = stats.get(t.userId) ?? { wagered: 0, won: 0 };
      if (t.type === 'bet') s.wagered += t.amount; else if (t.type === 'payout') s.won += t.amount;
      stats.set(t.userId, s);
    }
    const dep = new Map<string, { d: number; w: number }>();
    for (const p of S.payments) {
      if (p.status !== 'approved') continue;
      const x = dep.get(p.userId) ?? { d: 0, w: 0 };
      if (p.kind === 'deposit') x.d += p.amount; else x.w += p.amount;
      dep.set(p.userId, x);
    }
    const list = [...S.users.values()]
      .filter(u => u.role !== 'agent' && (!q || u.username.toLowerCase().includes(q) || u.phone.includes(q) || u.id === q) && (!status || u.status === status))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 300)
      .map(u => {
        const s = stats.get(u.id) ?? { wagered: 0, won: 0 };
        const d = dep.get(u.id) ?? { d: 0, w: 0 };
        return { ...publicUser(u), status: u.status, lastLoginAt: u.lastLoginAt, wagered: round2(s.wagered), won: round2(s.won), deposited: round2(d.d), withdrawn: round2(d.w) };
      });
    res.json({ users: list });
  });

  const target = (id: string) => {
    const u = S.users.get(id);
    if (!u) throw new HttpError(404, 'User not found');
    return u;
  };

  admin.get('/users/:id', wrap((req, res) => {
    const u = target(String(req.params.id));
    res.json({
      user: { ...publicUser(u), status: u.status, lastLoginAt: u.lastLoginAt },
      transactions: S.ledger.filter(t => t.userId === u.id).slice(0, 150),
      payments: S.payments.filter(p => p.userId === u.id).slice(0, 50),
      sports: S.sportsBets.filter(b => b.userId === u.id).slice(0, 50)
    });
  }));

  admin.post('/users/:id/adjust', wrap(async (req, res) => {
    const a = me(req);
    const u = target(String(req.params.id));
    const amount = num(req.body?.amount, 'Amount');
    if (amount === 0) throw new HttpError(400, 'Amount cannot be 0');
    const reason = str(req.body?.reason, 'Reason', 3, 140);
    await withUserLock(u.id, acc => {
      if (acc.balance + amount < 0) throw new HttpError(400, `Balance would go negative (current $${acc.balance.toFixed(2)})`);
      acc.balance = round2(acc.balance + amount);
      addTx({ userId: acc.id, type: 'adjust', game: 'wallet', amount: Math.abs(amount), profit: amount, balanceAfter: acc.balance, details: `Admin adjustment: ${reason}` });
    });
    log(a, 'balance.adjust', u.username, `${amount > 0 ? '+' : ''}${amount.toFixed(2)} — ${reason} (new balance ${u.balance.toFixed(2)})`);
    pushBalance(u, { message: `Your balance was ${amount > 0 ? 'credited' : 'debited'} $${Math.abs(amount).toFixed(2)}` });
    res.json({ success: true, balance: u.balance });
  }));

  admin.post('/users/:id/status', wrap((req, res) => {
    const a = me(req);
    const u = target(String(req.params.id));
    const status = req.body?.status;
    if (status !== 'active' && status !== 'banned') throw new HttpError(400, 'Invalid status');
    if (u.id === a.id) throw new HttpError(400, 'You cannot ban yourself');
    u.status = status;
    if (status === 'banned') kick(u.id);
    log(a, status === 'banned' ? 'user.ban' : 'user.unban', u.username, String(req.body?.reason ?? ''));
    res.json({ success: true });
  }));

  admin.post('/users/:id/password', wrap((req, res) => {
    const a = me(req);
    const u = target(String(req.params.id));
    const password = String(req.body?.password ?? '');
    if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
    u.passwordHash = hashPassword(password);
    if (u.id !== a.id) kick(u.id);
    log(a, 'user.password', u.username, 'Password reset by admin');
    res.json({ success: true });
  }));

  admin.post('/users/:id/role', wrap((req, res) => {
    const a = me(req);
    const u = target(String(req.params.id));
    const role = req.body?.role;
    if (role !== 'user' && role !== 'admin') throw new HttpError(400, 'Invalid role');
    if (u.id === a.id) throw new HttpError(400, 'You cannot change your own role');
    u.role = role;
    log(a, 'user.role', u.username, `Role set to ${role}`);
    res.json({ success: true });
  }));

  // ----- Payments -----
  admin.get('/payments', (req, res) => {
    const kind = String(req.query.kind ?? '');
    const status = String(req.query.status ?? '');
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const list = S.payments.filter(p =>
      (!kind || p.kind === kind) && (!status || p.status === status) &&
      (!q || p.username.toLowerCase().includes(q) || p.phone.includes(q) || p.reference.toLowerCase().includes(q) || p.account.includes(q)));
    res.json({ payments: list.slice(0, 300) });
  });

  const review = (decision: 'approved' | 'rejected') => wrap(async (req, res) => {
    const a = me(req);
    const p = S.payments.find(x => x.id === String(req.params.id));
    if (!p) throw new HttpError(404, 'Request not found');
    if (p.status !== 'pending' && p.status !== 'claimed') throw new HttpError(409, `Already ${p.status}`);
    const prevStatus = p.status;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';
    p.status = decision; // claim synchronously so a double click can't process twice
    p.reviewedAt = Date.now(); p.reviewedBy = a.username; if (note) p.note = note;
    try {
      // Paid straight to the company: the whole fee is company revenue
      const f = fees(p.amount, p.source === 'agent-float' ? 0 : settings().payments.feePct, 0); // agent float purchases pay no fee
      if (decision === 'approved') Object.assign(p, f);
      const credit = (p.kind === 'deposit' && decision === 'approved') || (p.kind === 'withdraw' && decision === 'rejected');
      if (credit) {
        const amt = p.kind === 'deposit' ? f.net : p.amount;
        await withUserLock(p.userId, acc => {
          acc.balance = round2(acc.balance + amt);
          addTx({
            userId: acc.id, type: p.kind === 'deposit' ? 'deposit' : 'refund', game: 'wallet', amount: amt, profit: amt, balanceAfter: acc.balance,
            details: p.kind === 'deposit' ? `Deposit ${p.amount.toFixed(2)} via ${p.method} approved (fee ${f.fee.toFixed(2)}${p.reference ? `, ref ${p.reference}` : ''})` : `Withdrawal rejected — refunded${note ? `: ${note}` : ''}`
          });
        });
      }
    } catch (err) {
      p.status = prevStatus; delete p.reviewedAt; delete p.reviewedBy; delete p.fee; delete p.agentFee; delete p.companyFee; delete p.net;
      throw err;
    }
    const u = S.users.get(p.userId);
    log(a, `${p.kind}.${decision === 'approved' ? 'approve' : 'reject'}`, p.username, `$${p.amount.toFixed(2)} via ${p.method}${note ? ` — ${note}` : ''}`);
    if (u) pushBalance(u, { request: p, message: `${p.kind === 'deposit' ? 'Deposit' : 'Withdrawal'} of $${p.amount.toFixed(2)} ${decision}` });
    res.json({ success: true, request: p });
  });
  admin.post('/payments/:id/approve', review('approved'));
  admin.post('/payments/:id/reject', review('rejected'));

  // ----- Payment agents (registered after the admin router + socket rooms) -----
  registerAgents(app, {
    store, io, admin, authenticateUser: deps.authenticateUser, withUserLock, HttpError, wrap, num, str, rid, addTx, pushBalance, log, publicUser
  });

  // ----- Casino bet history (from the ledger) -----
  admin.get('/bets', (req, res) => {
    const game = String(req.query.game ?? '');
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const minAmount = Number(req.query.min ?? 0) || 0;
    const ids = q ? new Set([...S.users.values()].filter(u => u.username.toLowerCase().includes(q) || u.phone.includes(q)).map(u => u.id)) : null;
    const out: (WalletTransaction & { username: string })[] = [];
    for (const t of S.ledger) {
      if (!isPlay(t) || (t.type !== 'bet' && t.type !== 'payout')) continue;
      if (game && t.game !== game) continue;
      if (ids && !ids.has(t.userId)) continue;
      if (t.amount < minAmount) continue;
      out.push({ ...t, username: S.users.get(t.userId)?.username ?? '?' });
      if (out.length >= 300) break;
    }
    res.json({ bets: out });
  });

  // ----- Sports slips -----
  admin.get('/sports', (req, res) => {
    const status = String(req.query.status ?? '');
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const list = S.sportsBets
      .filter(b => !status || b.status === status)
      .map(b => { const u = S.users.get(b.userId); return { ...b, username: u?.username ?? '?', phone: u?.phone ?? '' }; })
      .filter(b => !q || b.username.toLowerCase().includes(q) || b.phone.includes(q) || b.id.includes(q))
      .slice(0, 300);
    res.json({ slips: list });
  });

  admin.post('/sports/:id/settle', wrap(async (req, res) => {
    const a = me(req);
    const outcome = req.body?.outcome;
    if (outcome !== 'won' && outcome !== 'lost' && outcome !== 'void') throw new HttpError(400, 'Outcome must be won, lost or void');
    let bet;
    try { bet = await adminSettleBet(deps.sportsDeps, String(req.params.id), outcome); }
    catch (err) { throw new HttpError(400, (err as Error).message); }
    const u = S.users.get(bet.userId);
    log(a, 'sports.settle', u?.username ?? bet.userId, `Slip ${bet.id} → ${outcome} (payout $${bet.payout.toFixed(2)})`);
    if (u) pushBalance(u, { message: `Your sports slip was settled: ${outcome}` });
    res.json({ success: true, slip: bet });
  }));

  // ----- Settings -----
  admin.get('/settings', (_req, res) => { res.json({ settings: settings() }); });

  admin.put('/settings', wrap((req, res) => {
    const a = me(req);
    const body = req.body as Partial<Settings>;
    const cur = settings();
    const next: Settings = structuredClone(cur);
    if (body.games) {
      for (const [id, g] of Object.entries(body.games)) {
        if (!next.games[id]) continue;
        const minBet = num(g.minBet, `${id} min bet`), maxBet = num(g.maxBet, `${id} max bet`), maxPayout = num(g.maxPayout, `${id} max payout`);
        if (minBet <= 0 || maxBet < minBet || maxPayout < maxBet) throw new HttpError(400, `${id}: need 0 < min ≤ max ≤ max payout`);
        next.games[id] = { enabled: !!g.enabled, minBet, maxBet, maxPayout };
      }
    }
    if (body.payments) {
      const p = body.payments;
      if (Array.isArray(p.methods)) {
        next.payments.methods = p.methods.slice(0, 10).map(m => ({
          id: str(m.id, 'Method id', 2, 30).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
          name: str(m.name, 'Method name', 2, 40), account: str(m.account, 'Account number', 3, 60),
          holder: str(m.holder, 'Account holder', 2, 60), enabled: !!m.enabled
        }));
      }
      for (const k of ['minDeposit', 'maxDeposit', 'minWithdraw', 'maxWithdraw', 'feePct', 'agentPct', 'keepBalance'] as const) if (p[k] !== undefined) next.payments[k] = num(p[k], k);
      if (next.payments.feePct < 0 || next.payments.feePct > 50) throw new HttpError(400, 'Fee must be 0-50%');
      if (next.payments.agentPct < 0 || next.payments.agentPct > next.payments.feePct) throw new HttpError(400, 'Agent share must be between 0 and the fee %');
      if (next.payments.keepBalance < 0 || next.payments.keepBalance > 100_000) throw new HttpError(400, 'Keep-in-account must be between 0 and 100,000');
      if (next.payments.minDeposit > next.payments.maxDeposit || next.payments.minWithdraw > next.payments.maxWithdraw) throw new HttpError(400, 'Min limit is above max limit');
    }
    if (body.maintenance) next.maintenance = { enabled: !!body.maintenance.enabled, message: String(body.maintenance.message ?? '').slice(0, 200) };

    const changes: string[] = [];
    for (const id of Object.keys(next.games)) if (JSON.stringify(next.games[id]) !== JSON.stringify(cur.games[id])) {
      const g = next.games[id];
      changes.push(`${id}: ${g.enabled ? 'on' : 'OFF'} ${g.minBet}-${g.maxBet} cap ${g.maxPayout}`);
    }
    if (JSON.stringify(next.payments) !== JSON.stringify(cur.payments)) changes.push('payment settings');
    if (JSON.stringify(next.maintenance) !== JSON.stringify(cur.maintenance)) changes.push(`maintenance ${next.maintenance.enabled ? 'ON' : 'off'}`);
    S.settings = next;
    if (changes.length) {
      log(a, 'settings.update', 'site', changes.join('; '));
      io.emit('games:status', { maintenance: next.maintenance, games: next.games });
    }
    res.json({ success: true, settings: next });
  }));

  // ---------- Announcement banners ----------
  const pushAnnouncements = () =>
    io.emit('announcements:update', S.announcements.filter(a => a.enabled).sort((a, b) => a.order - b.order));
  const readAnnouncement = (body: Record<string, unknown>, prev?: Announcement): Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'> => {
    const pick = (k: string, d: string) => (body[k] === undefined ? d : String(body[k] ?? '').trim());
    const title = pick('title', prev?.title ?? '');
    if (title.length < 2 || title.length > 80) throw new HttpError(400, 'Title is required (2-80 characters)');
    const imageUrl = pick('imageUrl', prev?.imageUrl ?? '');
    if (!/^https?:\/\/\S+$/i.test(imageUrl) || imageUrl.length > 1000) throw new HttpError(400, 'Image URL must start with http:// or https://');
    const subtitle = pick('subtitle', prev?.subtitle ?? '');
    if (subtitle.length > 200) throw new HttpError(400, 'Text is too long (max 200 characters)');
    const ctaTarget = pick('ctaTarget', prev?.ctaTarget ?? '');
    if (ctaTarget && !/^(https?:\/\/\S+|[a-z]+)$/i.test(ctaTarget)) throw new HttpError(400, 'Button link must be a page name or a https:// link');
    const order = body.order === undefined ? prev?.order ?? S.announcements.length + 1 : Math.round(num(body.order, 'Order'));
    return {
      title, subtitle, imageUrl, ctaTarget, order,
      ctaLabel: pick('ctaLabel', prev?.ctaLabel ?? '').slice(0, 30),
      badge: pick('badge', prev?.badge ?? '').slice(0, 24),
      enabled: body.enabled === undefined ? prev?.enabled ?? true : !!body.enabled
    };
  };
  admin.get('/announcements', (_req, res) => {
    res.json({ announcements: [...S.announcements].sort((a, b) => a.order - b.order) });
  });
  admin.post('/announcements', wrap((req, res) => {
    const now = Date.now();
    const a: Announcement = { ...readAnnouncement(req.body ?? {}), id: rid('ann'), createdAt: now, updatedAt: now };
    S.announcements.push(a);
    log(me(req), 'announcement.create', a.title, a.imageUrl);
    pushAnnouncements();
    res.status(201).json({ announcement: a });
  }));
  admin.put('/announcements/:id', wrap((req, res) => {
    const a = S.announcements.find(x => x.id === req.params.id);
    if (!a) throw new HttpError(404, 'Announcement not found');
    Object.assign(a, readAnnouncement(req.body ?? {}, a), { updatedAt: Date.now() });
    log(me(req), 'announcement.update', a.title, a.enabled ? 'visible' : 'hidden');
    pushAnnouncements();
    res.json({ announcement: a });
  }));
  admin.delete('/announcements/:id', wrap((req, res) => {
    const i = S.announcements.findIndex(x => x.id === req.params.id);
    if (i < 0) throw new HttpError(404, 'Announcement not found');
    const [a] = S.announcements.splice(i, 1);
    log(me(req), 'announcement.delete', a.title, '');
    pushAnnouncements();
    res.json({ success: true });
  }));

  // ----- Sign-up coupons -----
  const coupons = () => (S.settings.coupons ??= []);
  admin.get('/coupons', (_req, res) => {
    const usedBy: Record<string, number> = {};
    for (const u of S.users.values()) { const c = u.coupon; if (c) usedBy[c] = (usedBy[c] ?? 0) + 1; }
    res.json({ coupons: coupons().map(c => ({ ...c, paid: round2(c.uses * c.amount), players: usedBy[c.code] ?? 0 })) });
  });
  const readLimits = (b: Record<string, unknown>, cur?: Coupon) => {
    const amount = b.amount === undefined && cur ? cur.amount : num(b.amount, 'Amount');
    if (amount <= 0 || amount > 100_000) throw new HttpError(400, 'Amount must be between 0 and 100,000');
    const maxUses = b.maxUses === undefined || b.maxUses === '' ? (cur?.maxUses ?? 0) : Math.floor(num(b.maxUses, 'Max uses'));
    if (maxUses < 0) throw new HttpError(400, 'Max uses cannot be negative');
    let expiresAt = cur?.expiresAt;
    if (b.expiresAt !== undefined) {
      expiresAt = b.expiresAt ? new Date(String(b.expiresAt)).getTime() : undefined;
      if (expiresAt !== undefined && !Number.isFinite(expiresAt)) throw new HttpError(400, 'Invalid expiry date');
    }
    return { amount: round2(amount), maxUses, expiresAt };
  };
  admin.post('/coupons', wrap((req, res) => {
    const a = me(req);
    const code = couponCode(req.body?.code);
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) throw new HttpError(400, 'Code must be 3–20 letters, numbers, _ or -');
    if (coupons().some(c => c.code === code)) throw new HttpError(409, 'This code already exists');
    const c: Coupon = { id: rid('cpn'), code, ...readLimits(req.body ?? {}), active: req.body?.active !== false, uses: 0, createdAt: Date.now(), createdBy: a.username };
    coupons().unshift(c);
    log(a, 'coupon.create', code, `amount ${c.amount} · max uses ${c.maxUses || '∞'}`);
    res.status(201).json({ coupon: c });
  }));
  admin.put('/coupons/:id', wrap((req, res) => {
    const c = coupons().find(x => x.id === req.params.id);
    if (!c) throw new HttpError(404, 'Coupon not found');
    Object.assign(c, readLimits(req.body ?? {}, c));
    if (typeof req.body?.active === 'boolean') c.active = req.body.active;
    log(me(req), 'coupon.update', c.code, `${c.active ? 'active' : 'inactive'} · amount ${c.amount} · max uses ${c.maxUses || '∞'}`);
    res.json({ coupon: c });
  }));
  admin.delete('/coupons/:id', wrap((req, res) => {
    const i = coupons().findIndex(x => x.id === req.params.id);
    if (i < 0) throw new HttpError(404, 'Coupon not found');
    const [c] = coupons().splice(i, 1);
    log(me(req), 'coupon.delete', c.code, '');
    res.json({ success: true });
  }));

  // ----- Bonus wagering control -----
  admin.get('/bonuses', (_req, res) => {
    const rows = [...S.users.values()].filter(u => u.bonus).map(u => ({ userId: u.id, username: u.username, phone: u.phone, balance: u.balance, ...bonusView(u)! }));
    rows.sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || b.grantedAt - a.grantedAt);
    res.json({ wagerX: wagerX(), bonuses: rows });
  });
  admin.put('/bonus-settings', wrap((req, res) => {
    const x = num(req.body?.wagerX, 'Wagering times');
    if (x < 0 || x > 200) throw new HttpError(400, 'Wagering must be between 0 and 200 times');
    S.settings.bonus = { wagerX: Math.round(x * 10) / 10 };
    log(me(req), 'bonus.settings', 'wagering', `${S.settings.bonus.wagerX}× bonus`);
    // a lower requirement may finish some bonuses immediately
    for (const u of S.users.values()) if (u.bonus?.status === 'active') settleBonus(u, r => { S.ledger.unshift(r); });
    res.json({ wagerX: wagerX() });
  }));
  admin.post('/bonuses/:userId/:action', wrap(async (req, res) => {
    const a = me(req);
    const action = req.params.action;
    if (action !== 'unlock' && action !== 'cancel') throw new HttpError(400, 'Unknown action');
    const u = await withUserLock(req.params.userId, acc => {
      const b = acc.bonus;
      if (!b || b.status !== 'active') throw new HttpError(400, 'This player has no active bonus');
      const locked = bonusLocked(acc);
      if (action === 'cancel') {
        acc.balance = round2(acc.balance - locked);
        addTx({ userId: acc.id, type: 'adjust', game: 'wallet', amount: locked, profit: -locked, balanceAfter: acc.balance, details: `Bonus ${b.code} cancelled by admin` });
      } else {
        addTx({ userId: acc.id, type: 'bonus', game: 'wallet', amount: locked, profit: 0, balanceAfter: acc.balance, details: `Bonus ${b.code} unlocked by admin` });
      }
      b.status = action === 'cancel' ? 'cancelled' : 'completed'; b.endedAt = Date.now(); b.locked = action === 'cancel' ? 0 : b.locked;
      return acc;
    });
    log(a, `bonus.${action}`, u.username, u.bonus!.code);
    pushBalance(u); pushBonus(u);
    res.json({ bonus: bonusView(u) });
  }));

  admin.get('/logs', (_req, res) => { res.json({ logs: S.adminLogs.slice(0, 300) }); });

  admin.post('/announce', wrap((req, res) => {
    const message = str(req.body?.message, 'Message', 2, 200);
    deps.announce(message, 'ANNOUNCEMENT');
    log(me(req), 'chat.announce', 'chat', message);
    res.json({ success: true });
  }));
}
