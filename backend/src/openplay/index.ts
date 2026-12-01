// OpenPlay provider — 20 open-source games on the platform's demo wallet.
// Everything is mounted under /api/openplay and socket events are prefixed `openplay:`.
import express from 'express';
import type { WalletTransaction } from '../types.js';
import { OPENPLAY_GAMES, CRASH } from './config.js';
import { OpenPlayDb } from './db.js';
import { OpenPlayError, fromCents, parseRequestId, parseStakeCents } from './money.js';
import { createWallet, type OpenPlayDeps, type WalletAccount } from './wallet.js';
import { CrashEngine } from './crash/engine.js';

type Handler = (req: express.Request & { user?: WalletAccount }) => Promise<unknown> | unknown;

export interface RegisterOpenPlayDeps extends OpenPlayDeps {
  authenticateUser: express.RequestHandler;
  users: Map<string, WalletAccount>;
}

export function registerOpenPlay(app: express.Express, deps: RegisterOpenPlayDeps) {
  const db = new OpenPlayDb();
  const wallet = createWallet(deps, db);
  const emit = (event: string, payload: unknown, userId?: string) =>
    userId ? deps.io.to(`user:${userId}`).emit(event, payload) : deps.io.emit(event, payload);
  const crash = new CrashEngine(wallet, db, emit);

  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  const wrap = (fn: Handler): express.RequestHandler => async (req, res) => {
    try {
      res.json(await fn(req as express.Request & { user?: WalletAccount }));
    } catch (err) {
      if (err instanceof OpenPlayError) return void res.status(err.status).json({ error: err.message });
      console.error('[OpenPlay]', err);
      res.status(500).json({ error: 'Internal error' });
    }
  };
  const uid = (req: { user?: WalletAccount }) => req.user!.id;

  // ---- catalogue ----
  router.get('/games', wrap(() => ({
    provider: 'OpenPlay',
    games: Object.values(OPENPLAY_GAMES).map(g => ({ id: g.id, name: g.name, enabled: g.enabled, ready: g.ready, rtp: g.rtp, minBet: fromCents(g.minBetCents), maxBet: fromCents(g.maxBetCents) }))
  })));

  // ---- crash ----
  router.get('/crash/state', wrap(() => crash.state()));
  router.get('/crash/me', deps.authenticateUser, wrap(req => crash.state(uid(req))));
  router.post('/crash/bet', deps.authenticateUser, wrap(req => {
    const requestId = parseRequestId(req.body?.requestId);
    const stake = parseStakeCents(req.body?.amount);
    const raw = req.body?.autoCashout;
    let auto: number | null = null;
    if (raw !== undefined && raw !== null && raw !== '') {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new OpenPlayError(400, 'Invalid auto cash-out');
      auto = Math.round(n * 100);
    }
    return crash.placeBet(uid(req), requestId, stake, auto);
  }));
  router.post('/crash/cancel', deps.authenticateUser, wrap(req => crash.cancelBet(uid(req), parseRequestId(req.body?.requestId))));
  router.post('/crash/cashout', deps.authenticateUser, wrap(req => crash.cashout(uid(req), parseRequestId(req.body?.requestId))));

  app.use('/api/openplay', router);

  return {
    wallet, crash, db,
    /** Call once the main store has loaded users + ledger. */
    async start() {
      try {
        await db.init();
        for (const r of await db.loadRecentRequests(24 * 3600 * 1000)) wallet.done.set(r.key, { at: r.at, result: r.response });
        const orphans = (await db.loadActiveRounds()).filter(r => r.game === 'crash');
        const n = await crash.refundOrphans(orphans, deps.ledger as WalletTransaction[], id => deps.users.get(id));
        if (n) console.log(`[OpenPlay] refunded ${n} crash bet(s) interrupted by restart`);
      } catch (err) {
        console.error('[OpenPlay] DB init failed — continuing in memory only:', (err as Error).message);
      }
      setInterval(() => crash.tick(), CRASH.tickMs).unref();
      console.log(`[OpenPlay] provider ready (${Object.values(OPENPLAY_GAMES).filter(g => g.ready).length}/20 games live)`);
    }
  };
}
