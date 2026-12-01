// OpenPlay RTP report. Usage: npx tsx scripts/openplay-rtp.ts <game-id|all> [rounds=10000000]
// 3×3 slots: exact enumeration of every reel stop (and every win multiplier).
// 5×3 slots and hold-and-collect: Monte Carlo with features, max-win cap applied, fast seeded PRNG.
// Prints RTP, hit rate, standard deviation (volatility) and the largest win, all in × total bet.
import crypto from 'node:crypto';
import { roundCapCents } from '../src/openplay/config.js';
import { slotGame } from '../src/openplay/slots/module.js';
import { spinSlot, type SlotGame } from '../src/openplay/slots/engine.js';
import { holdGame } from '../src/openplay/hold/module.js';
import { CELLS, RESPINS, baseSpin, filled, holdPayX, respin } from '../src/openplay/hold/engine.js';
import { SLOT_DEFS } from '../src/openplay/slots/games.js';
import { HOLD_DEFS } from '../src/openplay/hold/engine.js';

function sfc32() {
  let [a, b, c, d] = Array.from(crypto.randomBytes(16).reduce<number[]>((acc, x, i) => { acc[i >> 2] = ((acc[i >> 2] ?? 0) << 8) | x; return acc; }, []));
  const next = () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 20; i++) next();
  return (max: number) => Math.floor(next() * max);
}

const STAKE = 100_000; // cents; large stake so cent-rounding is negligible
const fmt = (s: { id: string; method: string; n: number; sum: number; sum2: number; hits: number; max: number; extra?: string }) => {
  const mean = s.sum / s.n, sd = Math.sqrt(Math.max(0, s.sum2 / s.n - mean * mean));
  const vol = sd < 3 ? 'low' : sd < 8 ? 'medium' : sd < 20 ? 'high' : 'very high';
  return `| ${s.id} | ${s.method} | ${(mean * 100).toFixed(2)}% | ${(s.hits / s.n * 100).toFixed(2)}% | ${sd.toFixed(2)} (${vol}) | ${s.max.toFixed(2)}× |${s.extra ? ' ' + s.extra : ''}`;
};

function exact3x3(g: SlotGame) {
  const L = g.strips.map(s => s.length);
  const mv = g.multiplier ? g.multiplier.values : [1];
  const mw = g.multiplier ? g.multiplier.weights : [1];
  const tw = mw.reduce((a, b) => a + b, 0);
  let n = 0, sum = 0, sum2 = 0, hits = 0, max = 0;
  for (let a = 0; a < L[0]; a++) for (let b = 0; b < L[1]; b++) for (let c = 0; c < L[2]; c++) {
    const stops = [a, b, c]; let k = 0;
    const o = spinSlot(g, () => stops[k++] ?? 0); // multiplier draw ignored below
    const base = Math.floor(STAKE * o.totalH / (100 * g.units));
    mv.forEach((m, i) => {
      const w = mw[i] / tw;
      const x = Math.min(base * m, roundCapCents(g.id, STAKE)) / STAKE;
      n += w; sum += w * x; sum2 += w * x * x; if (x > 0) hits += w; if (x > max) max = x;
    });
  }
  return fmt({ id: g.id, method: `exact (${L.join('×')} stops)`, n, sum, sum2, hits, max });
}

function simSlot(g: SlotGame, N: number) {
  const rng = sfc32();
  const cap = roundCapCents(g.id, STAKE);
  let sum = 0, sum2 = 0, hits = 0, max = 0, triggers = 0;
  for (let i = 0; i < N; i++) {
    const o = spinSlot(g, rng);
    let win = Math.floor(STAKE * o.totalH * o.multiplier / (100 * g.units));
    if (o.triggered && g.freeSpins) {
      triggers++;
      for (let f = 0; f < g.freeSpins.spins; f++) { const fo = spinSlot(g, rng); win += Math.floor(STAKE * fo.totalH * fo.multiplier * g.freeSpins.multiplier / (100 * g.units)); }
    }
    const x = Math.min(win, cap) / STAKE;
    sum += x; sum2 += x * x; if (x > 0) hits++; if (x > max) max = x;
  }
  return fmt({ id: g.id, method: `sim ${N.toLocaleString('en')} (exact ${(g.rtp * 100).toFixed(2)}%)`, n: N, sum, sum2, hits, max, extra: g.freeSpins ? `free-spin trigger 1 in ${(N / triggers).toFixed(0)}` : undefined });
}

function simHold(id: string, N: number) {
  const g = holdGame(id);
  const rng = sfc32();
  let sum = 0, sum2 = 0, hits = 0, max = 0;
  for (let i = 0; i < N; i++) {
    const cells = baseSpin(g, rng);
    let x = 0;
    if (filled(cells) >= 3) {
      let r = RESPINS;
      while (r > 0 && filled(cells) < CELLS) r = respin(g, cells, rng).length ? RESPINS : r - 1;
      x = Math.min(STAKE * holdPayX(g, cells).total, roundCapCents(id, STAKE)) / STAKE;
    }
    sum += x; sum2 += x * x; if (x > 0) hits++; if (x > max) max = x;
  }
  return fmt({ id, method: `sim ${N.toLocaleString('en')} (exact ${(g.rtp * 100).toFixed(2)}%)`, n: N, sum, sum2, hits, max, extra: `respin chance ${(g.q / 100).toFixed(2)}%` });
}

const [which = 'all', nArg] = process.argv.slice(2);
const N = Number(nArg ?? 10_000_000);
const ids = which === 'all' ? [...SLOT_DEFS.map(d => d.id), ...HOLD_DEFS.map(d => d.id)] : [which];
for (const id of ids) {
  const t = Date.now();
  const line = HOLD_DEFS.some(d => d.id === id) ? simHold(id, N) : (() => { const g = slotGame(id); return g.reels === 3 ? exact3x3(g) : simSlot(g, N); })();
  console.log(`${line} ${((Date.now() - t) / 1000).toFixed(0)}s`);
}
