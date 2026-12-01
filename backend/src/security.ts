// Server-wide hardening: security headers, body limits, rate limiting (HTTP + Socket.IO).
// No external dependencies — everything is in-memory and O(1) per request.
import crypto from 'crypto';
import express from 'express';
import type { Server as SocketIOServer } from 'socket.io';

const PROD = process.env.NODE_ENV === 'production';
/** Reverse-proxy hop count (Render/Railway/Nginx = 1). Off locally so X-Forwarded-For can't be spoofed. */
const HOPS = (() => { const h = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : PROD ? 1 : 0; return Number.isFinite(h) && h > 0 ? Math.floor(h) : 0; })();

// ------------------------------------------------------------------ rate limiter
/** Fixed-window counter keyed by an arbitrary string. Old windows are swept every minute. */
export class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(readonly max: number, readonly windowMs: number) {
    setInterval(() => this.sweep(), 60_000).unref();
  }
  /** Returns ms until reset if the key is over the limit, otherwise 0. `count` = whether to record a hit. */
  check(key: string, count = true, now = Date.now()): number {
    let e = this.hits.get(key);
    if (!e || e.reset <= now) { e = { n: 0, reset: now + this.windowMs }; this.hits.set(key, e); }
    if (e.n >= this.max) return e.reset - now;
    if (count) e.n++;
    return 0;
  }
  add(key: string, now = Date.now()) { this.check(key, true, now); }
  peek(key: string, now = Date.now()) { const e = this.hits.get(key); return e && e.reset > now && e.n >= this.max ? e.reset - now : 0; }
  reset(key: string) { this.hits.delete(key); }
  private sweep(now = Date.now()) { for (const [k, e] of this.hits) if (e.reset <= now) this.hits.delete(k); }
}

const clientIp = (req: express.Request) => req.ip || req.socket.remoteAddress || 'unknown';
/** Per-player key: the session credential if any (hashed), else the IP. Mobile carriers share IPs (CGNAT). */
const identity = (req: express.Request) => {
  const cred = req.headers.authorization || req.headers['x-session-token'] || req.headers.cookie;
  return cred ? 'c:' + crypto.createHash('sha256').update(String(cred)).digest('base64url').slice(0, 22) : 'ip:' + clientIp(req);
};
const tooMany = (res: express.Response, ms: number, what = 'Too many requests') => {
  res.setHeader('Retry-After', String(Math.max(1, Math.ceil(ms / 1000))));
  res.status(429).json({ error: `${what} — try again in ${Math.max(1, Math.ceil(ms / 1000))}s` });
};

/** Simple limiter middleware: every request counts. */
export function limit(lim: RateLimiter, keyFn: (req: express.Request) => string, what?: string): express.RequestHandler {
  return (req, res, next) => {
    const ms = lim.check(keyFn(req));
    if (ms > 0) return tooMany(res, ms, what);
    next();
  };
}

/**
 * Brute-force guard: only FAILED attempts (4xx except 429) count. Blocked when either the
 * IP+account key or the account key alone (spread across many IPs) is over its limit.
 * A successful login clears the IP+account counter.
 */
export function failureGuard(perIpAccount: RateLimiter, perAccount: RateLimiter, perIp: RateLimiter, accountOf: (req: express.Request) => string): express.RequestHandler {
  return (req, res, next) => {
    const ip = clientIp(req);
    const acct = accountOf(req).toLowerCase().slice(0, 64) || '-';
    const k1 = `${ip}|${acct}`, k2 = acct, k3 = ip;
    const ms = Math.max(perIpAccount.peek(k1), perAccount.peek(k2), perIp.peek(k3));
    if (ms > 0) return tooMany(res, ms, 'Too many failed attempts');
    res.on('finish', () => {
      const s = res.statusCode;
      if (s >= 400 && s < 500 && s !== 429) { perIpAccount.add(k1); perAccount.add(k2); perIp.add(k3); }
      else if (s < 400) perIpAccount.reset(k1);
    });
    next();
  };
}

// ------------------------------------------------------------------ headers
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

function securityHeaders(): express.RequestHandler {
  return (_req, res, next) => {
    res.setHeader('Content-Security-Policy', API_CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cache-Control', 'no-store');
    if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  };
}

// ------------------------------------------------------------------ wiring
export const BODY_LIMIT = '32kb';

/** Call right after `express()` and BEFORE any route or body parser is registered. */
export function applySecurity(app: express.Express) {
  app.disable('x-powered-by');
  if (HOPS > 0) app.set('trust proxy', HOPS);
  app.use(securityHeaders());

  const MIN = 60_000;
  // Whole API: per player 600/min, per IP 6000/min (shared mobile IPs), stops scripted floods.
  app.use('/api', limit(new RateLimiter(6000, MIN), clientIp));
  app.use('/api', limit(new RateLimiter(600, MIN), identity));
  // Any state-changing request (bets, cash-outs, chat, wallet): per-player burst cap.
  const writes = limit(new RateLimiter(25, 1_000), identity);
  app.use('/api', (req, res, next) => (req.method === 'GET' || req.method === 'OPTIONS' ? next() : writes(req, res, next)));

}

/** Brute-force guards for auth routes. Register AFTER the JSON body parser (they read the phone/username). */
export function authGuards(app: express.Express) {
  const MIN = 60_000;
  // Login / password: count failures only. Phone formats (+251…, 09…) normalise to one key.
  const account = (req: express.Request) => { const raw = String(req.body?.phone ?? req.body?.username ?? ''); const d = raw.replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : raw.trim().toLowerCase(); };
  const loginGuard = failureGuard(new RateLimiter(5, 15 * MIN), new RateLimiter(20, 60 * MIN), new RateLimiter(100, 15 * MIN), account);
  app.use('/api/auth/login', loginGuard);
  app.use('/api/auth/password', failureGuard(new RateLimiter(5, 15 * MIN), new RateLimiter(10, 60 * MIN), new RateLimiter(20, 15 * MIN), identity));
  // Account creation: per IP.
  app.use('/api/auth/register', limit(new RateLimiter(5, 60 * MIN), clientIp, 'Too many sign-ups from this network'));
}

/** JSON parser with a size cap + clean 400/413 errors (no stack traces). Register in place of `express.json()`. */
export function jsonBody(app: express.Express) {
  app.use(express.json({ limit: BODY_LIMIT, strict: true }));
  app.use((err: Error & { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err.type === 'entity.too.large') return void res.status(413).json({ error: 'Request body too large' });
    if (err.type === 'entity.parse.failed' || err.type === 'encoding.unsupported' || err.type === 'charset.unsupported') return void res.status(400).json({ error: 'Malformed JSON' });
    next(err);
  });
}

/** Final error handler: never leak stack traces or internal messages. */
export function finalErrorHandler(app: express.Express) {
  app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[error]', err?.message);
    if (res.headersSent) return;
    const status = err?.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ error: status === 500 ? 'Internal error' : err.message });
  });
}

/** Socket.IO: max payload, connections per IP and events per socket. */
export function hardenSocket(io: SocketIOServer) {
  const perIp = new Map<string, number>();
  const MAX_CONN_PER_IP = 30;
  io.use((socket, next) => {
    const xff = String(socket.handshake.headers['x-forwarded-for'] ?? '').split(',').map(x => x.trim()).filter(Boolean);
    const ip = (HOPS > 0 && xff.length ? xff[Math.max(0, xff.length - HOPS)] : socket.handshake.address) || 'unknown';
    const n = perIp.get(ip) ?? 0;
    if (n >= MAX_CONN_PER_IP) return next(new Error('Too many connections'));
    perIp.set(ip, n + 1);
    socket.on('disconnect', () => { const m = (perIp.get(ip) ?? 1) - 1; if (m <= 0) perIp.delete(ip); else perIp.set(ip, m); });
    const events = new RateLimiter(20, 1_000);
    let strikes = 0;
    socket.on('error', () => { /* rate-limit rejections; nothing to do */ });
    socket.use((_packet, nextPacket) => {
      if (events.check('s') > 0) {
        if (++strikes > 50) socket.disconnect(true);
        return nextPacket(new Error('Rate limited'));
      }
      nextPacket();
    });
    next();
  });
}
