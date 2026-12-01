import express from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import type { WalletTransaction } from './types.js';
import { type Account, type PaymentRequest, type ReceiptCheck, type Store, hashPassword, normalizePhone } from './store.js';

// ==========================================
// PAYMENT AGENTS
//
// Agents handle players' deposits and withdrawals with real money (telebirr / CBE).
// An agent's site balance is their "float":
//   deposit  A: player pays the agent A in cash → player gets A − fee, agent float −A + agentFee
//   withdraw A: player's A is held on request → agent pays A − fee in cash, float +(A − fee) + agentFee
// fee = feePct% of A (default 10%), agentFee = agentPct% of A (default 3%), company keeps the rest (7%).
// ==========================================

export interface AgentCtx {
  store: Store;
  io: SocketIOServer;
  admin: express.Router;
  authenticateUser: express.RequestHandler;
  withUserLock: <T>(userId: string, task: (user: Account) => Promise<T> | T) => Promise<T>;
  HttpError: new (status: number, msg: string) => Error;
  wrap: (fn: (req: express.Request, res: express.Response) => unknown) => express.RequestHandler;
  num: (v: unknown, name: string) => number;
  str: (v: unknown, name: string, min?: number, max?: number) => string;
  rid: (p: string) => string;
  addTx: (tx: Omit<WalletTransaction, 'id' | 'timestamp'>) => void;
  pushBalance: (u: Account, extra?: Record<string, unknown>) => void;
  log: (admin: Account, action: string, target: string, details: string) => void;
  publicUser: (u: Account) => Record<string, unknown>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
export const AGENT_METHODS = ['telebirr', 'cbe'] as const;
const MAX_OPEN_CLAIMS = 5;
const RECEIPT_HOSTS = ['transactioninfo.ethiotelecom.et', 'apps.cbe.com.et'];

/** Fee split for an amount, using the current settings */
export function fees(amount: number, feePct: number, agentPct: number) {
  const fee = round2((amount * feePct) / 100);
  const agentFee = Math.min(fee, round2((amount * agentPct) / 100));
  return { fee, agentFee, companyFee: round2(fee - agentFee), net: round2(amount - fee) };
}

/** Pay account the player should send money to (deposit) — the agent's own number for that method */
export const agentAccount = (a: Account | undefined, method: string) =>
  a?.agent ? { holder: a.agent.holder, account: method === 'cbe' ? a.agent.cbe : a.agent.telebirr } : null;

/** Fetch a telebirr / CBE receipt page and look for the receiver name and amount. */
async function checkReceipt(url: string, holder: string, amount: number): Promise<ReceiptCheck> {
  const at = Date.now();
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false, message: 'Not a valid link', at }; }
  if (u.protocol !== 'https:' || !RECEIPT_HOSTS.includes(u.hostname)) {
    return { ok: null, message: 'Only telebirr / CBE receipt links can be checked automatically — open it and check by hand', at };
  }
  try {
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 receipt-check' } });
    if (r.status >= 300) return { ok: null, message: `Receipt site answered ${r.status} — check by hand`, at };
    const type = r.headers.get('content-type') ?? '';
    if (!type.includes('html') && !type.includes('text')) return { ok: null, message: 'Receipt is a PDF / file — open it and check name and amount by hand', at };
    const text = (await r.text()).slice(0, 400_000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    const words = holder.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    const nameOk = words.length > 0 && words.every(w => text.includes(w));
    const amounts = (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(x => parseFloat(x.replace(/,/g, ''))).filter(isFinite);
    const amountOk = amounts.some(n => Math.abs(n - amount) < 0.01);
    const ok = nameOk && amountOk;
    return { ok, nameOk, amountOk, at, message: ok ? 'Receiver name and amount match' : `${nameOk ? '' : 'Receiver name not found. '}${amountOk ? '' : 'Amount not found.'}`.trim() };
  } catch (e) {
    return { ok: null, message: `Could not open the receipt (${(e as Error).name === 'TimeoutError' ? 'timeout' : 'network error'}) — check by hand`, at };
  }
}

export function registerAgents(app: express.Express, c: AgentCtx) {
  const { store, io, admin, withUserLock, HttpError, wrap, num, str, rid, addTx, pushBalance, log } = c;
  const S = store.state;
  const me = (req: express.Request) => (req as express.Request & { user: Account }).user;
  const cfg = () => S.settings.payments;
  const agents = () => [...S.users.values()].filter(u => u.role === 'agent');

  // Socket: agents get the live order board
  io.on('connection', socket => {
    socket.on('auth', (token: unknown) => {
      const id = typeof token === 'string' ? S.tokenToUserId.get(token) : undefined;
      const u = id ? S.users.get(id) : undefined;
      if (u?.role === 'agent' && u.status === 'active') socket.join('agents');
    });
  });
  const board = () => io.to('agents').emit('agent:orders');
  const tellCustomer = (p: PaymentRequest, message: string) => {
    const u = S.users.get(p.userId);
    if (u) pushBalance(u, { request: p, message });
  };

  const requireAgent: express.RequestHandler = (req, res, next) => {
    const u = me(req);
    if (u?.role !== 'agent') return void res.status(403).json({ error: 'Agents only' });
    next();
  };
  const ag = express.Router();
  ag.use(c.authenticateUser, requireAgent);
  app.use('/api/agent', ag);

  const order = (id: unknown) => {
    const p = S.payments.find(x => x.id === String(id));
    if (!p) throw new HttpError(404, 'Order not found');
    return p;
  };
  const mine = (p: PaymentRequest, a: Account) => {
    if (p.status !== 'claimed' || p.agentId !== a.id) throw new HttpError(409, p.status === 'claimed' ? 'Another agent is handling this order' : `Order is ${p.status}`);
  };
  const receiptTaken = (url: string, self: string) =>
    S.payments.some(p => p.id !== self && p.status !== 'rejected' && (p.receiptUrl === url || p.payoutReceipt === url));
  const cleanUrl = (v: unknown) => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (!s) return '';
    if (!/^https?:\/\/\S+$/i.test(s) || s.length > 500) throw new HttpError(400, 'Receipt must be a link starting with https://');
    return s;
  };

  /** What an agent sees for an order: customer contact + where to pay / collect */
  const view = (p: PaymentRequest) => {
    const cust = S.users.get(p.userId);
    const f = p.fee !== undefined ? { fee: p.fee, agentFee: p.agentFee, companyFee: p.companyFee, net: p.net } : fees(p.amount, cfg().feePct, cfg().agentPct);
    return { ...p, ...f, customerPhone: cust?.phone ?? p.phone, customerName: cust?.username ?? p.username, customerBalance: cust?.balance };
  };

  // ---------- Settlement (shared by agent complete + direct top-up) ----------
  /** Deposit: agent float pays the player A − fee and keeps agentFee. Returns the split. */
  async function settleDeposit(p: PaymentRequest, a: Account) {
    const f = fees(p.amount, cfg().feePct, cfg().agentPct);
    await withUserLock(a.id, async agent => {
      const cost = round2(p.amount - f.agentFee);
      if (agent.balance < cost) throw new HttpError(400, `Not enough float: you need $${cost.toFixed(2)} (have $${agent.balance.toFixed(2)}). Ask the admin to top up your float.`);
      await withUserLock(p.userId, cust => {
        cust.balance = round2(cust.balance + f.net);
        addTx({ userId: cust.id, type: 'deposit', game: 'wallet', amount: f.net, profit: f.net, balanceAfter: cust.balance, details: `Deposit $${p.amount.toFixed(2)} via agent ${agent.username} (fee $${f.fee.toFixed(2)})` });
      });
      agent.balance = round2(agent.balance - p.amount);
      addTx({ userId: agent.id, type: 'float', game: 'wallet', amount: p.amount, profit: -p.amount, balanceAfter: agent.balance, details: `Deposit for ${p.username} (${p.phone})` });
      agent.balance = round2(agent.balance + f.agentFee);
      addTx({ userId: agent.id, type: 'commission', game: 'wallet', amount: f.agentFee, profit: f.agentFee, balanceAfter: agent.balance, details: `Commission ${cfg().agentPct}% on deposit $${p.amount.toFixed(2)}` });
    });
    Object.assign(p, f);
    return f;
  }
  /** Withdraw: player's money was held on request; agent paid out A − fee, so float gets that back + commission */
  async function settleWithdraw(p: PaymentRequest, a: Account) {
    const f = fees(p.amount, cfg().feePct, cfg().agentPct);
    await withUserLock(a.id, agent => {
      agent.balance = round2(agent.balance + f.net);
      addTx({ userId: agent.id, type: 'float', game: 'wallet', amount: f.net, profit: f.net, balanceAfter: agent.balance, details: `Paid out withdrawal of ${p.username} (${p.phone})` });
      agent.balance = round2(agent.balance + f.agentFee);
      addTx({ userId: agent.id, type: 'commission', game: 'wallet', amount: f.agentFee, profit: f.agentFee, balanceAfter: agent.balance, details: `Commission ${cfg().agentPct}% on withdrawal $${p.amount.toFixed(2)}` });
    });
    Object.assign(p, f);
    return f;
  }

  // ---------- Agent dashboard ----------
  ag.get('/me', (req, res) => {
    const a = me(req);
    const since = Date.now() - DAY;
    const comm = S.ledger.filter(t => t.userId === a.id && t.type === 'commission');
    const done = S.payments.filter(p => p.agentId === a.id && p.status === 'approved');
    res.json({
      agent: { ...c.publicUser(a), float: a.balance },
      fees: { feePct: cfg().feePct, agentPct: cfg().agentPct },
      stats: {
        commissionToday: round2(comm.filter(t => t.timestamp >= since).reduce((s, t) => s + t.amount, 0)),
        commissionTotal: round2(comm.reduce((s, t) => s + t.amount, 0)),
        completed: done.length,
        volume: round2(done.reduce((s, p) => s + p.amount, 0)),
        open: S.payments.filter(p => p.status === 'pending').length,
        mine: S.payments.filter(p => p.status === 'claimed' && p.agentId === a.id).length
      }
    });
  });

  ag.get('/orders', (req, res) => {
    const a = me(req);
    const scope = String(req.query.scope ?? 'open');
    const list = scope === 'mine' ? S.payments.filter(p => p.status === 'claimed' && p.agentId === a.id)
      : scope === 'done' ? S.payments.filter(p => p.agentId === a.id && (p.status === 'approved' || p.status === 'rejected')).slice(0, 100)
      : S.payments.filter(p => p.status === 'pending' && p.source !== 'agent-float' && (p.kind === 'withdraw' || (AGENT_METHODS as readonly string[]).includes(p.method)));
    res.json({ orders: list.map(view), ledger: scope === 'done' ? S.ledger.filter(t => t.userId === a.id).slice(0, 100) : undefined });
  });

  ag.post('/orders/:id/claim', wrap((req, res) => {
    const a = me(req);
    const p = order(req.params.id);
    if (p.source === 'agent-float') throw new HttpError(400, 'This is an agent float request');
    if (p.status !== 'pending') throw new HttpError(409, p.status === 'claimed' ? 'Too late — another agent already claimed it' : `Order is ${p.status}`);
    if (S.payments.filter(x => x.status === 'claimed' && x.agentId === a.id).length >= MAX_OPEN_CLAIMS) {
      throw new HttpError(429, `Finish your ${MAX_OPEN_CLAIMS} open orders first`);
    }
    if (p.kind === 'deposit' && !(AGENT_METHODS as readonly string[]).includes(p.method)) throw new HttpError(400, 'Agents handle telebirr / CBE only');
    // synchronous: first agent wins
    p.status = 'claimed'; p.agentId = a.id; p.agentName = a.username; p.claimedAt = Date.now();
    board();
    tellCustomer(p, p.kind === 'deposit'
      ? `Agent ${a.username} took your deposit — send $${p.amount.toFixed(2)} to their account and paste the receipt link`
      : `Agent ${a.username} is sending your withdrawal`);
    res.json({ order: view(p) });
  }));

  ag.post('/orders/:id/release', wrap((req, res) => {
    const a = me(req);
    const p = order(req.params.id);
    mine(p, a);
    p.status = 'pending'; delete p.agentId; delete p.agentName; delete p.claimedAt; delete p.targeted; delete p.receiptCheck;
    board();
    tellCustomer(p, 'Your request is back in the queue for another agent');
    res.json({ success: true });
  }));

  ag.post('/orders/:id/check-receipt', wrap(async (req, res) => {
    const a = me(req);
    const p = order(req.params.id);
    mine(p, a);
    const url = cleanUrl(req.body?.receiptUrl) || p.receiptUrl || '';
    if (!url) throw new HttpError(400, 'The customer has not sent a receipt link yet');
    if (receiptTaken(url, p.id)) throw new HttpError(409, 'This receipt was already used for another order');
    const holder = p.kind === 'deposit' ? a.agent?.holder ?? a.username : p.account;
    const amount = p.kind === 'deposit' ? p.amount : fees(p.amount, cfg().feePct, cfg().agentPct).net;
    p.receiptCheck = await checkReceipt(url, holder, amount);
    if (p.kind === 'withdraw') p.payoutReceipt = url; else p.receiptUrl = url;
    res.json({ order: view(p), check: p.receiptCheck });
  }));

  ag.post('/orders/:id/complete', wrap(async (req, res) => {
    const a = me(req);
    const p = order(req.params.id);
    mine(p, a);
    const url = cleanUrl(req.body?.receiptUrl);
    if (url && receiptTaken(url, p.id)) throw new HttpError(409, 'This receipt was already used for another order');
    if (p.kind === 'withdraw') {
      if (url) p.payoutReceipt = url;
      if (!p.payoutReceipt) throw new HttpError(400, 'Paste the receipt link of the money you sent');
    } else if (url) p.receiptUrl = url;

    p.status = 'approved'; p.reviewedAt = Date.now(); p.reviewedBy = `agent:${a.username}`; // claim before awaiting
    try {
      const f = p.kind === 'deposit' ? await settleDeposit(p, a) : await settleWithdraw(p, a);
      board();
      tellCustomer(p, p.kind === 'deposit'
        ? `Deposit completed: $${f.net.toFixed(2)} added (fee $${f.fee.toFixed(2)})`
        : `Withdrawal completed: $${f.net.toFixed(2)} sent to ${p.account}`);
      io.to('admins').emit('admin:payment', { id: p.id, kind: p.kind, amount: p.amount, username: p.username, method: p.method });
      res.json({ order: view(p), float: a.balance });
    } catch (err) {
      p.status = 'claimed'; delete p.reviewedAt; delete p.reviewedBy;
      throw err;
    }
  }));

  ag.post('/orders/:id/reject', wrap(async (req, res) => {
    const a = me(req);
    const p = order(req.params.id);
    mine(p, a);
    const note = str(req.body?.note, 'Reason', 3, 200);
    p.status = 'rejected'; p.reviewedAt = Date.now(); p.reviewedBy = `agent:${a.username}`; p.note = note;
    if (p.kind === 'withdraw') {
      await withUserLock(p.userId, acc => {
        acc.balance = round2(acc.balance + p.amount);
        addTx({ userId: acc.id, type: 'refund', game: 'wallet', amount: p.amount, profit: p.amount, balanceAfter: acc.balance, details: `Withdrawal rejected by agent — refunded: ${note}` });
      });
    }
    board();
    tellCustomer(p, `${p.kind === 'deposit' ? 'Deposit' : 'Withdrawal'} rejected: ${note}`);
    res.json({ success: true });
  }));

  /** Direct top-up: the player paid the agent in person / by transfer; agent enters client id and amount */
  ag.post('/topup', wrap(async (req, res) => {
    const a = me(req);
    const raw = String(req.body?.client ?? '').trim();
    const phone = normalizePhone(raw);
    const cust = S.users.get(raw) ?? (phone ? [...S.users.values()].find(u => u.phone === phone) : undefined);
    if (!cust || cust.role !== 'user') throw new HttpError(404, 'No player with that client ID or phone');
    if (cust.status !== 'active') throw new HttpError(400, 'This player is suspended');
    const amount = num(req.body?.amount, 'Amount');
    if (amount < cfg().minDeposit || amount > cfg().maxDeposit) throw new HttpError(400, `Deposit must be between $${cfg().minDeposit} and $${cfg().maxDeposit.toLocaleString()}`);
    const method = String(req.body?.method ?? 'telebirr');
    if (!(AGENT_METHODS as readonly string[]).includes(method) && method !== 'cash') throw new HttpError(400, 'Method must be telebirr, cbe or cash');
    const url = cleanUrl(req.body?.receiptUrl);
    if (url && receiptTaken(url, '')) throw new HttpError(409, 'This receipt was already used');
    const p: PaymentRequest = {
      id: rid('dep'), userId: cust.id, username: cust.username, phone: cust.phone, kind: 'deposit', amount, method,
      account: cust.phone, reference: typeof req.body?.reference === 'string' ? req.body.reference.trim().slice(0, 60) : '',
      status: 'approved', createdAt: Date.now(), reviewedAt: Date.now(), reviewedBy: `agent:${a.username}`,
      agentId: a.id, agentName: a.username, claimedAt: Date.now(), source: 'agent-topup', ...(url ? { receiptUrl: url } : {})
    };
    const f = await settleDeposit(p, a);
    S.payments.unshift(p);
    tellCustomer(p, `Agent ${a.username} topped up your account: +$${f.net.toFixed(2)} (fee $${f.fee.toFixed(2)})`);
    io.to('admins').emit('admin:payment', { id: p.id, kind: p.kind, amount: p.amount, username: p.username, method: p.method });
    res.status(201).json({ order: view(p), float: a.balance });
  }));

  // Player lookup before a top-up (name only, to confirm the right person)
  ag.get('/client', wrap((req, res) => {
    const raw = String(req.query.q ?? '').trim();
    const phone = normalizePhone(raw);
    const cust = S.users.get(raw) ?? (phone ? [...S.users.values()].find(u => u.phone === phone) : undefined);
    if (!cust || cust.role !== 'user') throw new HttpError(404, 'No player with that client ID or phone');
    res.json({ client: { id: cust.id, username: cust.username, phone: cust.phone } });
  }));

  // ---------- Validate & add float: agent pays the company, pastes the receipt, float is credited ----------
  const companyAccounts = () => S.settings.payments.methods.filter(m => m.enabled && (AGENT_METHODS as readonly string[]).includes(m.id));

  ag.get('/float', (req, res) => {
    const a = me(req);
    res.json({
      accounts: companyAccounts().map(({ id, name, account, holder }) => ({ id, name, account, holder })),
      requests: S.payments.filter(p => p.userId === a.id && p.source === 'agent-float').slice(0, 50)
    });
  });

  ag.post('/float', wrap(async (req, res) => {
    const a = me(req);
    const m = companyAccounts().find(x => x.id === req.body?.method);
    if (!m) throw new HttpError(400, 'Choose telebirr or CBE');
    const amount = num(req.body?.amount, 'Amount');
    if (amount < 1 || amount > 1_000_000) throw new HttpError(400, 'Amount must be between $1 and $1,000,000');
    const url = cleanUrl(req.body?.receiptUrl);
    if (!url) throw new HttpError(400, 'Paste the receipt link of your transfer');
    if (receiptTaken(url, '')) throw new HttpError(409, 'This receipt was already used');
    if (S.payments.filter(p => p.userId === a.id && p.source === 'agent-float' && p.status === 'pending').length >= 5) {
      throw new HttpError(429, 'You already have 5 float requests waiting for the admin');
    }
    // Reserve the receipt before the slow check, so the same link can't be submitted twice in parallel
    const p: PaymentRequest = {
      id: rid('flt'), userId: a.id, username: a.username, phone: a.phone, kind: 'deposit', amount, method: m.id,
      account: (m.id === 'cbe' ? a.agent?.cbe : a.agent?.telebirr) || a.phone, reference: '', status: 'pending',
      createdAt: Date.now(), receiptUrl: url, source: 'agent-float'
    };
    S.payments.unshift(p);
    const check = await checkReceipt(url, m.holder, amount);
    p.receiptCheck = check;

    if (check.ok) {
      p.status = 'approved'; p.reviewedAt = Date.now(); p.reviewedBy = 'auto:receipt-check';
      Object.assign(p, { fee: 0, agentFee: 0, companyFee: 0, net: amount });
      await withUserLock(a.id, acc => {
        acc.balance = round2(acc.balance + amount);
        addTx({ userId: acc.id, type: 'float', game: 'wallet', amount, profit: amount, balanceAfter: acc.balance, details: `Float top-up via ${m.name} — receipt verified` });
      });
      io.to('admins').emit('admin:event', { kind: 'agent', message: `Agent ${a.username} added ${amount.toFixed(2)} float (receipt verified)` });
      res.json({ verified: true, check, float: a.balance, request: p });
      return;
    }
    if (req.body?.review === true) {
      io.to('admins').emit('admin:payment', { id: p.id, kind: 'deposit', amount, username: `${a.username} (agent float)`, method: m.id });
      res.json({ verified: false, review: true, check, request: p });
      return;
    }
    // Not verified and no review asked: drop the reservation so the agent can fix and retry
    S.payments.splice(S.payments.indexOf(p), 1);
    res.json({ verified: false, check });
  }));

  // ---------- Public: agents a customer can pick ----------
  app.get('/api/agents/list', (_req, res) => {
    res.json({
      agents: agents().filter(a => a.status === 'active' && a.agent).map(a => ({
        id: a.id, name: a.username, holder: a.agent!.holder,
        methods: AGENT_METHODS.filter(m => (m === 'cbe' ? a.agent!.cbe : a.agent!.telebirr))
      }))
    });
  });

  // ---------- Admin: agent controller ----------
  const readProfile = (b: Record<string, unknown>, prev?: Account['agent']) => {
    const pick = (k: 'holder' | 'telebirr' | 'cbe', d = '') => (b[k] === undefined ? prev?.[k] ?? d : String(b[k] ?? '').trim());
    const holder = pick('holder');
    if (holder.length < 2 || holder.length > 60) throw new HttpError(400, 'Account holder name is required (as shown on telebirr / CBE)');
    const telebirr = pick('telebirr');
    const cbe = pick('cbe');
    if (telebirr && !normalizePhone(telebirr)) throw new HttpError(400, 'telebirr number must be 09XXXXXXXX or 07XXXXXXXX');
    if (cbe && !/^\d{8,16}$/.test(cbe)) throw new HttpError(400, 'CBE account must be 8-16 digits');
    if (!telebirr && !cbe) throw new HttpError(400, 'Give at least a telebirr number or a CBE account');
    return { holder, telebirr: telebirr ? normalizePhone(telebirr)! : '', cbe };
  };
  const emailOf = (v: unknown) => {
    const e = String(v ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 120) throw new HttpError(400, 'Enter a valid email');
    return e;
  };

  admin.get('/agents', (_req, res) => {
    const since = Date.now() - DAY;
    res.json({
      agents: agents().sort((a, b) => b.createdAt - a.createdAt).map(a => {
        const done = S.payments.filter(p => p.agentId === a.id && p.status === 'approved');
        const comm = S.ledger.filter(t => t.userId === a.id && t.type === 'commission');
        return {
          ...c.publicUser(a), status: a.status, lastLoginAt: a.lastLoginAt, float: a.balance,
          completed: done.length, volume: round2(done.reduce((s, p) => s + p.amount, 0)),
          companyFees: round2(done.reduce((s, p) => s + (p.companyFee ?? 0), 0)),
          commission: round2(comm.reduce((s, t) => s + t.amount, 0)),
          commissionToday: round2(comm.filter(t => t.timestamp >= since).reduce((s, t) => s + t.amount, 0)),
          open: S.payments.filter(p => p.status === 'claimed' && p.agentId === a.id).length
        };
      })
    });
  });

  admin.post('/agents', wrap((req, res) => {
    const adm = me(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = emailOf(b.email);
    const username = str(b.username, 'Agent name', 3, 20);
    const password = String(b.password ?? '');
    if (password.length < 6 || password.length > 100) throw new HttpError(400, 'Password must be at least 6 characters');
    const all = [...S.users.values()];
    if (all.some(u => u.email === email)) throw new HttpError(409, 'This email is already registered');
    if (all.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new HttpError(409, 'Name is taken');
    const profile = readProfile(b);
    const phone = normalizePhone(String(b.phone ?? '')) || profile.telebirr || '';
    if (phone && all.some(u => u.phone === phone)) throw new HttpError(409, 'This phone number is already used by another account');
    const u: Account = {
      id: rid('agt'), phone: phone || `agent-${email}`, email, username, avatar: 'crown', balance: 0, createdAt: Date.now(),
      passwordHash: hashPassword(password), role: 'agent', status: 'active', agent: profile
    };
    S.users.set(u.id, u);
    log(adm, 'agent.create', u.username, `${email} — ${profile.holder}`);
    res.status(201).json({ agent: c.publicUser(u) });
  }));

  admin.put('/agents/:id', wrap((req, res) => {
    const adm = me(req);
    const u = S.users.get(String(req.params.id));
    if (!u || u.role !== 'agent') throw new HttpError(404, 'Agent not found');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const changes: string[] = [];
    if (b.holder !== undefined || b.telebirr !== undefined || b.cbe !== undefined) { u.agent = readProfile(b, u.agent); changes.push('pay accounts'); }
    if (b.email !== undefined) {
      const e = emailOf(b.email);
      if ([...S.users.values()].some(x => x.id !== u.id && x.email === e)) throw new HttpError(409, 'Email already used');
      u.email = e; changes.push('email');
    }
    if (b.status === 'active' || b.status === 'banned') {
      u.status = b.status; changes.push(`status ${b.status}`);
      if (b.status === 'banned') for (const [t, id] of S.tokenToUserId) if (id === u.id) S.tokenToUserId.delete(t);
    }
    if (b.password !== undefined) {
      const pw = String(b.password);
      if (pw.length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
      u.passwordHash = hashPassword(pw); changes.push('password');
    }
    log(adm, 'agent.update', u.username, changes.join(', ') || 'no change');
    res.json({ agent: c.publicUser(u) });
  }));

  return { settleFeesForAdmin: (amount: number) => fees(amount, cfg().feePct, cfg().agentPct), board };
}
