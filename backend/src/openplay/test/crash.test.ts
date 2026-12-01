import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CrashEngine, crashPointFromSeed, multiplierAt, timeAbove } from '../crash/engine.js';
import { CRASH } from '../config.js';
import { newServerSeed, sha256 } from '../rng.js';
import { refundOrphans } from '../shared.js';
import { makeHarness, rid, settle } from './harness.js';

function setup(balances?: Record<string, number>) {
  const h = makeHarness(balances);
  const emit = (event: string, payload: unknown, userId?: string) => (userId ? h.io.to(`user:${userId}`).emit(event, payload) : h.io.emit(event, payload));
  const engine = new CrashEngine('rocket-climb', h.wallet, h.db, emit, h.now);
  /** move into the running phase */
  const run = () => { h.advance(CRASH.bettingMs); engine.tick(); };
  return { h, engine, run };
}

const rejects = (p: Promise<unknown>, status: number) =>
  assert.rejects(p, (e: { status?: number }) => { assert.equal(e.status, status); return true; });

test('multiplier curve matches source e^(0.1t) and timeAbove is its inverse', () => {
  assert.equal(multiplierAt(0), 100);
  assert.equal(multiplierAt(10_000), Math.floor(100 * Math.E)); // 2.71x after 10s
  for (const m of [100, 150, 200, 1000, 99999]) {
    assert.ok(multiplierAt(timeAbove(m)) > m);
    assert.ok(multiplierAt(timeAbove(m) - 2) <= m);
  }
});

test('payout math: manual cash-out pays floor(stake × server multiplier)', async () => {
  const { h, engine, run } = setup({ alice: 100 });
  await engine.placeBet('alice', rid(), 333, null); // 3.33
  engine.round.crashPoint = 500;
  run();
  h.advance(7000); // e^0.7 = 2.0137 -> 201
  const res = await engine.cashout('alice', rid());
  await settle();
  assert.equal(res.bet.cashoutAt, 2.01);
  assert.equal(res.bet.payout, Math.floor(333 * 201 / 100) / 100); // 6.69
  assert.equal(h.cents('alice'), 10000 - 333 + 669);
});

test('auto cash-out pays exactly the target, never more; bust at the crash point loses', async () => {
  const { h, engine, run } = setup({ alice: 100, bob: 100 });
  await engine.placeBet('alice', rid(), 1000, 150);
  await engine.placeBet('bob', rid(), 1000, 300);
  engine.round.crashPoint = 250;
  run();
  for (let i = 0; i < 400 && engine.round.phase === 'running'; i++) { h.advance(CRASH.tickMs); engine.tick(); }
  await settle();
  assert.equal(engine.round.phase, 'crashed');
  assert.equal(h.cents('alice'), 10000 - 1000 + 1500);
  assert.equal(h.cents('bob'), 10000 - 1000);
});

test('cash-out exactly at the crash point wins (RTP-exact boundary)', async () => {
  const { h, engine, run } = setup();
  await engine.placeBet('alice', rid(), 100, 200);
  engine.round.crashPoint = 200;
  run();
  h.advance(timeAbove(200) + 500); // tick jumps past the bust in one step
  engine.tick();
  await settle();
  assert.equal(engine.round.phase, 'crashed');
  assert.equal(h.cents('alice'), 10000 - 100 + 200);
});

test('insufficient balance is rejected without touching balance or ledger', async () => {
  const { h, engine } = setup({ alice: 1 });
  await rejects(engine.placeBet('alice', rid(), 101, null), 400);
  assert.equal(h.cents('alice'), 100);
  assert.equal(h.ledger.length, 0);
});

test('duplicate requestId debits once and replays the same response', async () => {
  const { h, engine } = setup();
  const id = rid();
  const [a, b] = await Promise.allSettled([engine.placeBet('alice', id, 500, null), engine.placeBet('alice', id, 500, null)]);
  const c = await engine.placeBet('alice', id, 500, null);
  const ok = [a, b].filter(x => x.status === 'fulfilled');
  assert.ok(ok.length >= 1);
  assert.deepEqual(c, (ok[0] as PromiseFulfilledResult<unknown>).value);
  assert.equal(h.cents('alice'), 10000 - 500);
  assert.equal(h.ledger.filter(t => t.type === 'bet').length, 1);
});

test('invalid / out-of-order actions are rejected', async () => {
  const { h, engine, run } = setup();
  await rejects(engine.cashout('alice', rid()), 404);              // no bet
  await rejects(engine.placeBet('alice', rid(), 5, null), 400);     // below min
  await rejects(engine.placeBet('alice', rid(), 100, 100), 400);    // auto < 1.01
  await engine.placeBet('alice', rid(), 100, null);
  await rejects(engine.placeBet('alice', rid(), 100, null), 409);   // second bet same round
  await rejects(engine.cashout('alice', rid()), 409);               // not started
  engine.round.crashPoint = 300;
  run();
  await rejects(engine.cancelBet('alice', rid()), 409);             // cancel after start
  await rejects(engine.cashout('alice', rid()), 409);               // below the 1.01x minimum
  h.advance(1000); engine.tick();
  await engine.cashout('alice', rid());
  await rejects(engine.cashout('alice', rid()), 409);               // already cashed
  h.advance(60_000); engine.tick();
  assert.equal(engine.round.phase, 'crashed');
  await rejects(engine.placeBet('alice', rid(), 100, null), 409);   // betting closed while crashed
});

test('bet while running and cash-out after bust are rejected', async () => {
  const { h, engine, run } = setup({ alice: 100, bob: 100 });
  await engine.placeBet('alice', rid(), 100, null);
  engine.round.crashPoint = 120;
  run();
  await rejects(engine.placeBet('bob', rid(), 100, null), 409);
  h.advance(timeAbove(120) + 1);
  await rejects(engine.cashout('alice', rid()), 409); // server clock says bust already happened
  engine.tick();
  assert.equal(engine.round.phase, 'crashed');
  assert.equal(h.cents('alice'), 9900);
});

test('cancel during betting refunds the full stake', async () => {
  const { h, engine } = setup();
  await engine.placeBet('alice', rid(), 2500, null);
  await engine.cancelBet('alice', rid());
  assert.equal(h.cents('alice'), 10000);
  assert.equal(engine.round.bets.size, 0);
});

test('concurrent bets: one bet per round, balance never negative', async () => {
  const { h, engine } = setup({ alice: 3 });
  const results = await Promise.allSettled(Array.from({ length: 25 }, () => engine.placeBet('alice', rid(), 100, null)));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(h.cents('alice'), 200);
});

test('concurrent players across many rounds: balance before + wins − bets = after', async () => {
  const players: Record<string, number> = {};
  for (let i = 0; i < 8; i++) players[`p${i}`] = 50;
  const { h, engine } = setup(players);
  const start = Object.fromEntries(Object.keys(players).map(id => [id, h.cents(id)]));
  for (let round = 0; round < 60; round++) {
    await Promise.allSettled(Object.keys(players).map((id, i) => engine.placeBet(id, rid(), 50 + i * 25, i % 2 ? 110 + i * 20 : null)));
    h.advance(CRASH.bettingMs); engine.tick();
    for (let t = 0; t < 2000 && engine.round.phase === 'running'; t++) {
      h.advance(CRASH.tickMs);
      if (t === 15) await Promise.allSettled(Object.keys(players).map(id => engine.cashout(id, rid())));
      engine.tick();
    }
    await settle();
    h.advance(CRASH.crashedMs); engine.tick();
  }
  await settle();
  for (const id of Object.keys(players)) {
    const { bets, wins } = h.ledgerTotals(id);
    assert.equal(start[id] + wins - bets, h.cents(id), `ledger reconciles for ${id}`);
    assert.ok(h.cents(id) >= 0);
  }
});

test('hidden state: crash point and seed never leave the server before the bust', async () => {
  const { h, engine, run } = setup();
  engine.round.crashPoint = 180;
  const leak = () => h.emits.some(e => JSON.stringify(e.payload).includes(engine.round.seed));
  assert.equal(engine.publicRound().crashPoint, null);
  assert.equal(engine.publicRound().seed, null);
  run();
  assert.equal(engine.state().round.crashPoint, null);
  assert.equal(leak(), false);
  h.advance(30_000); engine.tick();
  const pub = engine.publicRound();
  assert.equal(pub.crashPoint, 1.8);
  assert.equal(sha256(pub.seed!), pub.hash);
});

test('maintenance and agent accounts are blocked', async () => {
  const { h, engine } = setup({ alice: 10, agent1: 10 });
  h.users.get('agent1')!.role = 'agent';
  await rejects(engine.placeBet('agent1', rid(), 100, null), 403);
  h.setMaintenance(true);
  await rejects(engine.placeBet('alice', rid(), 100, null), 503);
});

test('restart: orphaned bets are refunded once, only if the debit hit the ledger', async () => {
  const { h } = setup({ alice: 10, bob: 10 });
  const ledger = [
    { userId: 'alice', roundId: 'crash_old', type: 'bet', game: 'openplay-crash', amount: 3 },
  ];
  const rows = [
    { id: 'crash_old:alice', userId: 'alice', game: 'crash', data: { roundId: 'crash_old', stakeCents: 300 } },
    { id: 'crash_old:bob', userId: 'bob', game: 'crash', data: { roundId: 'crash_old', stakeCents: 300 } } // never debited
  ];
  const n = await refundOrphans(h.wallet, h.db, 'rocket-climb', rows as never, ledger as never, id => h.users.get(id), ['crash']);
  assert.equal(n, 1);
  assert.equal(h.cents('alice'), 1300);
  assert.equal(h.cents('bob'), 1000);
});

test('RTP simulation: measured return ≈ R (96%) for every cash-out target', () => {
  const N = 300_000;
  const targets = [101, 150, 200, 500, 1000];
  const ret = Object.fromEntries(targets.map(t => [t, 0]));
  let instant = 0;
  for (let i = 0; i < N; i++) {
    const cp = crashPointFromSeed(newServerSeed(), `r${i}`);
    if (cp === 100) instant++;
    for (const t of targets) if (t <= cp) ret[t] += t / 100;
  }
  const report: string[] = [];
  for (const t of targets) {
    const rtp = ret[t] / N;
    report.push(`${(t / 100).toFixed(2)}x: ${(rtp * 100).toFixed(2)}%`);
    // binomial std error: sqrt(p(1-p))*t/sqrt(N); allow 4 sigma
    const p = CRASH.R / (t / 100);
    const se = Math.sqrt(p * (1 - p)) * (t / 100) / Math.sqrt(N);
    assert.ok(Math.abs(rtp - CRASH.R) < 4 * se + 1e-4, `RTP at ${t / 100}x = ${rtp}`);
  }
  // rounds that bust at 1.00x: 1 - 0.99/1.01 ≈ 1.98% (1% edge + the 1.00–1.01 band)
  assert.ok(Math.abs(instant / N - (1 - CRASH.R / 1.01)) < 0.002, `instant bust rate ${instant / N}`);
  console.log(`  crash RTP (config 96%) over ${N} rounds -> ${report.join(', ')}; instant bust ${(instant / N * 100).toFixed(2)}%`);
});
