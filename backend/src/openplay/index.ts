// OpenPlay provider — 18 original demo games on the platform's existing wallet.
// Everything is mounted under /api/openplay and socket events are prefixed `openplay:`.
//   GET  /games                 catalogue
//   GET  /:game/config          rules + paytable (from the same config the math uses)
//   GET  /:game/state           public state (shared rounds)
//   GET  /:game/me              state incl. the caller's unfinished round       (auth)
//   GET  /:game/history         caller's recent rounds from the platform ledger  (auth)
//   POST /:game/:action         game action with a client requestId (idempotent) (auth)
import express from 'express';
import type { WalletTransaction } from '../types.js';
import { CRASH, OPENPLAY_GAMES } from './config.js';
import { crashModule } from './crash/module.js';
import { OpenPlayDb } from './db.js';
import { holdModule } from './hold/module.js';
import { cometModule } from './keno/comet.js';
import { lanternModule } from './keno/lantern.js';
import { OpenPlayError, fromCents, parseRequestId } from './money.js';
import { roundHistory, type Body, type GameModule } from './shared.js';
import { slotModule } from './slots/module.js';
import { riverStonesModule } from './step/riverStones.js';
import { pocketWheelModule } from './table/pocketWheel.js';
import { createWallet, type OpenPlayDeps, type WalletAccount } from './wallet.js';

type Req = express.Request & { user?: WalletAccount };
type Handler = (req: Req) => Promise<unknown> | unknown;

export interface RegisterOpenPlayDeps extends OpenPlayDeps {
  authenticateUser: express.RequestHandler;
  users: Map<string, WalletAccount>;
}

export const SLOT_IDS = ['coffee-harvest', 'neon-arcade', 'pixel-garden', 'orbit-gems', 'volcano-forge', 'deep-reef', 'desert-caravan', 'arctic-aurora', 'night-market'];
export const HOLD_IDS = ['robot-workshop', 'blue-nile-falls', 'cloud-kingdom'];

export function createModules(wallet: ReturnType<typeof createWallet>, db: OpenPlayDb, emit: (e: string, p: unknown, u?: string) => void, now?: () => number) {
  const list: GameModule[] = [
    crashModule('rocket-climb', wallet, db, emit, now),
    crashModule('balloon-rise', wallet, db, emit, now),
    cometModule(wallet, db, emit, now),
    lanternModule(wallet),
    pocketWheelModule(wallet),
    riverStonesModule(wallet, db),
    ...SLOT_IDS.map(id => slotModule(id, wallet, db)),
    ...HOLD_IDS.map(id => holdModule(id, wallet, db))
  ];
  return new Map(list.map(m => [m.id, m]));
}

export function registerOpenPlay(app: express.Express, deps: RegisterOpenPlayDeps) {
  const db = new OpenPlayDb();
  const wallet = createWallet(deps, db);
  const emit = (event: string, payload: unknown, userId?: string) =>
    userId ? deps.io.to(`user:${userId}`).emit(event, payload) : deps.io.emit(event, payload);
  const modules = createModules(wallet, db, emit);

  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  const wrap = (fn: Handler): express.RequestHandler => async (req, res) => {
    try {
      res.json(await fn(req as Req));
    } catch (err) {
      if (err instanceof OpenPlayError) return void res.status(err.status).json({ error: err.message });
      console.error('[OpenPlay]', err);
      res.status(500).json({ error: 'Internal error' });
    }
  };
  const uid = (req: Req) => req.user!.id;
  const mod = (req: Req): GameModule => {
    const m = modules.get(String(req.params.game));
    const g = m && OPENPLAY_GAMES[m.id];
    if (!m || !g?.enabled) throw new OpenPlayError(404, 'Unknown game');
    return m;
  };

  router.get('/games', wrap(() => ({
    provider: 'OpenPlay',
    games: Object.values(OPENPLAY_GAMES).map(g => ({ id: g.id, name: g.name, kind: g.kind, enabled: g.enabled, ready: g.ready && modules.has(g.id), rtp: g.rtp, minBet: fromCents(g.minBetCents), maxBet: fromCents(g.maxBetCents) }))
  })));
  router.get('/:game/config', wrap(req => mod(req).config()));
  router.get('/:game/state', wrap(req => mod(req).state()));
  router.get('/:game/me', deps.authenticateUser, wrap(req => mod(req).state(uid(req))));
  router.get('/:game/history', deps.authenticateUser, wrap(req => ({ rounds: roundHistory(deps.ledger as WalletTransaction[], uid(req), mod(req).id) })));
  router.post('/:game/:action', deps.authenticateUser, wrap(req => {
    const m = mod(req);
    const action = String(req.params.action);
    const fn = Object.hasOwn(m.actions, action) ? m.actions[action] : undefined;
    if (!fn) throw new OpenPlayError(404, 'Unknown action');
    const body: Body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    return fn(uid(req), parseRequestId(body.requestId), body);
  }));

  app.use('/api/openplay', router);

  return {
    wallet, db, modules,
    /** Call once the main store has loaded users + ledger. */
    async start() {
      try {
        await db.init();
        for (const r of await db.loadRecentRequests(24 * 3600 * 1000)) wallet.done.set(r.key, { at: r.at, result: r.response });
        const rows = await db.loadActiveRounds();
        for (const m of modules.values()) await m.restore?.(rows, deps.ledger as WalletTransaction[], id => deps.users.get(id));
      } catch (err) {
        console.error('[OpenPlay] DB init failed — continuing in memory only:', (err as Error).message);
      }
      const tickers = [...modules.values()].filter(m => m.tick);
      setInterval(() => { for (const m of tickers) { try { m.tick!(); } catch (e) { console.error('[OpenPlay tick]', m.id, e); } } }, CRASH.tickMs).unref();
      console.log(`[OpenPlay] provider ready (${modules.size}/${Object.keys(OPENPLAY_GAMES).length} games live)`);
    }
  };
}
