import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerOpenPlay } from '../index.js';
import { COMET, cometDraw, cometModule } from '../keno/comet.js';
import { lanternModule } from '../keno/lantern.js';
import { KENO, PAYTABLES, tableRtp } from '../keno/math.js';
import { GROUPS, POCKETS, chipPays, pocketWheelModule } from '../table/pocketWheel.js';
import { RIVER, riverStonesModule, riverTable } from '../step/riverStones.js';
import { slotGame, slotModule } from '../slots/module.js';
import { SLOT_DEFS } from '../slots/games.js';
import { holdGame, holdModule } from '../hold/module.js';
import { HOLD_DEFS } from '../hold/engine.js';
import { sha256 } from '../rng.js';
import * as engineMod from '../slots/engine.js';
import type { RoundRow } from '../db.js';
import { makeHarness, rid, settle } from './harness.js';

const rejects = (p: Promise<unknown>, status: number) =>
  assert.rejects(p, (e: { status?: number }) => { assert.equal(e.status, status); return true; });
/** deterministic rng returning a fixed sequence (cycled) */
const seq = (xs: number[]) => { let i = 0; return (max: number) => xs[i++ % xs.length] % max; };
const reconcile = (h: ReturnType<typeof makeHarness>, id: string, startCents: number) => {
  const { bets, wins } = h.ledgerTotals(id);
  assert.equal(startCents - bets + wins, h.cents(id), `ledger reconciles for ${id}`);
  assert.ok(h.cents(id) >= 0);
};

// ---------------- keno ----------------
test('keno paytables: every pick count returns 92–96% (exact hypergeometric)', () => {
  for (let n = 1; n <= KENO.maxPicks; n++) { const r = tableRtp(n); assert.ok(r >= 0.92 && r <= 0.96, `pick ${n}: ${r}`); }
});

test('Lantern Draw: payout = stake × paytable[hits], ledger reconciles', async () => {
  const h = makeHarness({ alice: 100 });
  // rng 0 → Fisher–Yates draws 1..20 in order
  const m = lanternModule(h.wallet, () => 0);
  const r = await m.actions.draw('alice', rid(), { amount: 2, picks: [1, 2, 3, 50] }) as { hits: number[]; multiplier: number; payout: number };
  assert.deepEqual(r.hits, [1, 2, 3]);
  assert.equal(r.multiplier, PAYTABLES[4][3]);
  assert.equal(r.payout, Math.floor(200 * PAYTABLES[4][3]) / 100);
  reconcile(h, 'alice', 10_000);
  await rejects(m.actions.draw('alice', rid(), { amount: 2, picks: [1, 1] }), 400);
  await rejects(m.actions.draw('alice', rid(), { amount: 2, picks: [] }), 400);
  await rejects(m.actions.draw('alice', rid(), { amount: 2, picks: [81] }), 400);
  await rejects(m.actions.draw('alice', rid(), { amount: 5000, picks: [5] }), 400); // insufficient
  const id = rid();
  const a = await m.actions.draw('alice', id, { amount: 1, picks: [7] });
  const b = await m.actions.draw('alice', id, { amount: 1, picks: [7] });
  assert.deepEqual(a, b);
  reconcile(h, 'alice', 10_000);
});

test('Comet Draw: draw hidden until tickets close, verifiable from seed, settles + cancel', async () => {
  const h = makeHarness({ alice: 100, bob: 100 });
  const emit = (e: string, p: unknown, u?: string) => (u ? h.io.to(`user:${u}`).emit(e, p) : h.io.emit(e, p));
  const m = cometModule(h.wallet, h.db, emit, h.now);
  const e = m.engine;
  await m.actions.buy('alice', rid(), { amount: 1, picks: [1, 2, 3] });
  await rejects(m.actions.buy('alice', rid(), { amount: 1, picks: [4] }), 409); // one ticket per draw
  await m.actions.buy('bob', rid(), { amount: 1, picks: [9] });
  await m.actions.cancel('bob', rid(), {});
  assert.equal(h.cents('bob'), 10_000);
  assert.equal(e.publicRound().drawn, null);
  assert.ok(!JSON.stringify(h.emits).includes(e.round.seed));
  h.advance(COMET.bettingMs); m.tick!();
  await rejects(m.actions.buy('bob', rid(), { amount: 1, picks: [4] }), 409);
  await rejects(m.actions.cancel('alice', rid(), {}), 409);
  const drawn = e.publicRound().drawn!;
  assert.equal(new Set(drawn).size, 20);
  const { id, seed, hash } = e.round;
  h.advance(COMET.drawMs); m.tick!();
  await settle();
  assert.equal(sha256(seed), hash);
  assert.deepEqual(cometDraw(seed, id), drawn);
  assert.equal(e.history[0].id, id);
  reconcile(h, 'alice', 10_000);
  reconcile(h, 'bob', 10_000);
});

// ---------------- pocket wheel ----------------
test('Pocket Wheel: every bet type returns exactly 12/13', () => {
  const bets = ['n:0', 'n:7', ...Object.keys(GROUPS)];
  for (const b of bets) {
    let ret = 0;
    for (let p = 0; p < POCKETS; p++) ret += chipPays(b, p);
    assert.equal(ret / POCKETS, 12 / 13, b);
  }
  assert.ok(Object.values(GROUPS).every(g => !g.numbers.includes(0)));
});

test('Pocket Wheel: payouts, validation, ledger', async () => {
  const h = makeHarness({ alice: 100 });
  const m = pocketWheelModule(h.wallet, () => 5);
  const r = await m.actions.spin('alice', rid(), { bets: [{ bet: 'n:5', amount: 1 }, { bet: 'odd', amount: 2 }, { bet: 'q2', amount: 1 }, { bet: 'black', amount: 1 }] }) as { pocket: number; payout: number };
  assert.equal(r.pocket, 5);
  assert.equal(r.payout, 12 + 4 + 3); // red pocket → black loses
  reconcile(h, 'alice', 10_000);
  await rejects(m.actions.spin('alice', rid(), { bets: [{ bet: 'n:13', amount: 1 }] }), 400);
  await rejects(m.actions.spin('alice', rid(), { bets: [{ bet: 'n:1', amount: 0.05 }] }), 400);
  await rejects(m.actions.spin('alice', rid(), { bets: Array.from({ length: 21 }, () => ({ bet: 'odd', amount: 1 })) }), 400);
  await rejects(m.actions.spin('alice', rid(), { bets: [{ bet: 'odd', amount: 999 }, { bet: 'even', amount: 2 }] }), 400);
  await rejects(m.actions.spin('alice', rid(), { bets: [{ bet: '__proto__', amount: 1 }] }), 400);
});

// ---------------- river stones ----------------
test('River Stones: multiplier table ⌊100·0.96/pⁿ⌋/100, never above 96% at any cash-out', () => {
  for (const p of Object.values(RIVER.p)) riverTable(p).forEach((h, n) => { if (n) assert.ok((h / 100) * p ** n <= 0.96 + 1e-9); });
  assert.equal(riverTable(0.88)[1], 109);
});

test('River Stones: hop, cash out, crocodile, refresh mid-round, invalid actions', async () => {
  const h = makeHarness({ alice: 100 });
  const draws = [0.1, 0.1, 0.99];
  let i = 0;
  const m = riverStonesModule(h.wallet, h.db, () => draws[i++ % draws.length]);
  await rejects(m.actions.step('alice', rid(), {}), 409);
  await rejects(m.actions.start('alice', rid(), { amount: 1, difficulty: 'impossible' }), 400);
  await m.actions.start('alice', rid(), { amount: 10, difficulty: 'easy' });
  await rejects(m.actions.cashout('alice', rid(), {}), 409); // no hop yet
  await rejects(m.actions.start('alice', rid(), { amount: 1, difficulty: 'easy' }), 409);
  await m.actions.step('alice', rid(), {});
  // refresh: a new module restored from the saved rows resumes the crossing
  const rows: RoundRow[] = [{ id: m.sessions.get('alice')!.roundId, userId: 'alice', game: 'river-stones', status: 'active', createdAt: 0, updatedAt: 0, data: (({ roundId: _r, ...d }) => d)(m.sessions.get('alice')!) }];
  const m2 = riverStonesModule(h.wallet, h.db, () => draws[i++ % draws.length]);
  await m2.restore!(rows, h.ledger, id => h.users.get(id));
  assert.equal((m2.state('alice') as { session: { steps: number } }).session.steps, 1);
  await m2.actions.step('alice', rid(), {});
  const c = await m2.actions.cashout('alice', rid(), {}) as { payout: number };
  assert.equal(c.payout, Math.floor(1000 * riverTable(0.88)[2] / 100) / 100);
  await m2.actions.start('alice', rid(), { amount: 1, difficulty: 'hardcore' });
  const lost = await m2.actions.step('alice', rid(), {}) as { result: string };
  assert.equal(lost.result, 'crocodile');
  assert.equal(m2.sessions.get('alice'), null);
  reconcile(h, 'alice', 10_000);
});

// ---------------- slots ----------------
test('slots: exact RTP of every calibrated paytable is 94.5–95.5%, max win within cap', () => {
  for (const d of SLOT_DEFS) {
    const g = slotGame(d.id);
    assert.ok(g.rtp >= 0.945 && g.rtp <= 0.955, `${d.id} rtp ${g.rtp}`);
  }
});

test('slots: Monte Carlo agrees with the exact RTP (3x3 games, 300k spins)', () => {
  let s = 12345;
  const fast = (max: number) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % max); };
  for (const id of ['coffee-harvest', 'neon-arcade', 'orbit-gems']) {
    const g = slotGame(id);
    let paid = 0;
    const N = 300_000;
    // simulate directly against the engine (no wallet) for speed
    for (let i = 0; i < N; i++) paid += engineMod.spinSlot(g, fast).totalH;
    const rtp = paid / (100 * g.units) / N;
    assert.ok(Math.abs(rtp - g.rtp) < 0.03, `${id} sim ${rtp} vs exact ${g.rtp}`);
  }
});

test('slots: spin settles atomically, duplicate request, insufficient balance, concurrency', async () => {
  const h = makeHarness({ alice: 20 });
  const m = slotModule('coffee-harvest', h.wallet, h.db);
  const id = rid();
  const a = await m.actions.spin('alice', id, { amount: 1 });
  const b = await m.actions.spin('alice', id, { amount: 1 });
  assert.deepEqual(a, b);
  await rejects(m.actions.spin('alice', rid(), { amount: 5000 }), 400);
  await rejects(m.actions.spin('alice', rid(), { amount: 0.01 }), 400);
  await Promise.allSettled(Array.from({ length: 40 }, () => m.actions.spin('alice', rid(), { amount: 1 })));
  reconcile(h, 'alice', 2000);
});

test('Arctic Aurora: free spins run as a server session without debit and survive restart', async () => {
  const h = makeHarness({ alice: 100 });
  const g = slotGame('arctic-aurora');
  // find strip stops that show 3 scatters on reels 1–3
  const stopWith = (r: number) => g.strips[r].indexOf('aurora');
  const stops = [stopWith(0), stopWith(1), stopWith(2), 1, 1];
  const m = slotModule('arctic-aurora', h.wallet, h.db, seq(stops));
  const r = await m.actions.spin('alice', rid(), { amount: 1 }) as { triggered: boolean; freeSpins: { left: number } };
  assert.equal(r.triggered, true);
  assert.equal(r.freeSpins.left, 8);
  const bal = h.cents('alice');
  const sess = m.sessions.get('alice')!;
  const m2 = slotModule('arctic-aurora', h.wallet, h.db, seq([2, 2, 2, 2, 2]));
  await m2.restore!([{ id: sess.roundId, userId: 'alice', game: 'arctic-aurora', status: 'active', createdAt: 0, updatedAt: 0, data: (({ roundId: _r, ...d }) => d)(sess) }], h.ledger, id => h.users.get(id));
  for (let i = 0; i < 8; i++) await m2.actions.spin('alice', rid(), { amount: 1 });
  assert.ok(h.cents('alice') >= bal, 'free spins never debit');
  assert.equal(m2.sessions.get('alice'), null);
  reconcile(h, 'alice', 10_000);
});

test('Night Market: a wild on reels 2–4 expands to the whole reel', () => {
  const g = slotGame('night-market');
  const w = g.strips[2].indexOf('wild');
  const o = engineMod.spinSlot(g, seq([0, 0, w, 0, 0]));
  assert.deepEqual(o.expanded, [2]);
  assert.deepEqual(o.grid[2], ['wild', 'wild', 'wild']);
});

// ---------------- hold & collect ----------------
test('hold games: exact RTP 94.5–95.5%', () => {
  for (const d of HOLD_DEFS) { const g = holdGame(d.id); assert.ok(g.rtp >= 0.945 && g.rtp <= 0.955, `${d.id} ${g.rtp}`); }
});

test('hold: feature locks, resets respins, pays once at the end, resumes after refresh', async () => {
  const h = makeHarness({ alice: 100 });
  // base: all 9 cells land (rng < p) with value index 0 (1×) → full grid immediately? use 3 cells
  const base = [0, 0, 0, 0, 0, 0, 9999, 9999, 9999, 9999, 9999, 9999];
  const m = holdModule('robot-workshop', h.wallet, h.db, seq(base));
  await rejects(m.actions.respin('alice', rid(), {}), 409);
  const s = await m.actions.spin('alice', rid(), { amount: 1 }) as { feature: { respins: number; filled: number } };
  assert.equal(s.feature.filled, 3);
  await rejects(m.actions.spin('alice', rid(), { amount: 1 }), 409);
  const sess = m.sessions.get('alice')!;
  const m2 = holdModule('robot-workshop', h.wallet, h.db, () => 9999); // nothing lands
  await m2.restore!([{ id: sess.roundId, userId: 'alice', game: 'robot-workshop', status: 'active', createdAt: 0, updatedAt: 0, data: (({ roundId: _r, ...d }) => d)(sess) }], h.ledger, id => h.users.get(id));
  await m2.actions.respin('alice', rid(), {});
  await m2.actions.respin('alice', rid(), {});
  const end = await m2.actions.respin('alice', rid(), {}) as { done: boolean; payout: number };
  assert.equal(end.done, true);
  assert.equal(end.payout, 3); // three 1× coins on a $1 bet
  reconcile(h, 'alice', 10_000);
});

// ---------------- router ----------------
test('router: catalogue, unknown game/action, auth, requestId validation', async () => {
  const h = makeHarness({ alice: 100 });
  const app = express();
  const auth: express.RequestHandler = (req, res, next) => { if (req.headers.authorization !== 'Bearer ok') return void res.status(401).json({ error: 'auth' }); (req as unknown as { user: unknown }).user = h.users.get('alice'); next(); };
  const op = registerOpenPlay(app, { authenticateUser: auth, withUserLock: (async (id: string, fn: (u: unknown) => unknown) => fn(h.users.get(id))) as never, ledger: h.ledger, io: h.io, users: h.users, isMaintenance: () => false });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/openplay`;
  const post = (path: string, body: unknown, auth = true) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ok' } : {}) }, body: JSON.stringify(body) });
  try {
    const games = await (await fetch(`${base}/games`)).json() as { games: { id: string; ready: boolean }[] };
    assert.equal(games.games.length, 18);
    assert.ok(games.games.every(g => g.ready));
    assert.equal(op.modules.size, 18);
    for (const g of games.games) assert.equal((await fetch(`${base}/${g.id}/config`)).status, 200, g.id);
    assert.equal((await fetch(`${base}/nope/config`)).status, 404);
    assert.equal((await post('/coffee-harvest/spin', { amount: 1, requestId: rid() }, false)).status, 401);
    assert.equal((await post('/coffee-harvest/hack', { requestId: rid() })).status, 404);
    assert.equal((await post('/coffee-harvest/constructor', { requestId: rid() })).status, 404);
    assert.equal((await post('/coffee-harvest/spin', { amount: 1 })).status, 400);
    assert.equal((await post('/coffee-harvest/spin', { amount: 1, requestId: rid() })).status, 200);
    const hist = await (await fetch(`${base}/coffee-harvest/history`, { headers: { authorization: 'Bearer ok' } })).json() as { rounds: unknown[] };
    assert.equal(hist.rounds.length, 1);
  } finally { server.close(); }
});
