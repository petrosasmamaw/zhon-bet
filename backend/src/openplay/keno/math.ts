// Keno math shared by Comet Draw and Lantern Draw: 80 numbers, 20 drawn, pick 1–10.
// Every paytable is generated from exact hypergeometric probabilities and scaled to the RTP target,
// then rounded DOWN (2 decimals under 10×, 1 decimal under 100×, whole numbers above), so the published table never exceeds the target.
import type { Rng } from '../rng.js';

export const KENO = {
  numbers: 80,
  drawn: 20,
  maxPicks: 10,
  target: 0.95,
  /** fewest hits that pay, by pick count (index = picks) */
  minHit: [0, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5],
  /** each extra hit multiplies the prize by this growth factor before scaling */
  growth: [0, 1, 1, 5.5, 5, 4.2, 4.2, 4, 3.6, 3.6, 3.4]
};

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** P(exactly `hits` of `picks` chosen numbers are among the drawn numbers). */
export const hitProbability = (picks: number, hits: number): number =>
  (choose(KENO.drawn, hits) * choose(KENO.numbers - KENO.drawn, picks - hits)) / choose(KENO.numbers, picks);

const roundDown = (x: number) => (x >= 100 ? Math.floor(x) : x >= 10 ? Math.floor(x * 10) / 10 : Math.floor(x * 100) / 100);

/** Multipliers (× stake) for 0..picks hits. */
function buildTable(picks: number): number[] {
  const min = KENO.minHit[picks];
  const shape = Array.from({ length: picks + 1 }, (_, k) => (k < min ? 0 : KENO.growth[picks] ** (k - min)));
  const ev = shape.reduce((a, w, k) => a + w * hitProbability(picks, k), 0);
  const scale = KENO.target / ev;
  return shape.map(w => roundDown(w * scale));
}

export const PAYTABLES: number[][] = Array.from({ length: KENO.maxPicks + 1 }, (_, n) => (n === 0 ? [] : buildTable(n)));

/** Exact return to player for a pick count (uses the rounded published table). */
export const tableRtp = (picks: number): number =>
  PAYTABLES[picks].reduce((a, m, k) => a + m * hitProbability(picks, k), 0);

export function validatePicks(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > KENO.maxPicks) throw new Error(`Pick 1–${KENO.maxPicks} numbers`);
  const picks = raw.map(Number);
  if (picks.some(n => !Number.isInteger(n) || n < 1 || n > KENO.numbers)) throw new Error(`Numbers must be 1–${KENO.numbers}`);
  if (new Set(picks).size !== picks.length) throw new Error('Each number can be picked once');
  return picks.sort((a, b) => a - b);
}

/** 20 distinct numbers 1..80 (partial Fisher–Yates driven by `rng`). */
export function drawNumbers(rng: Rng): number[] {
  const pool = Array.from({ length: KENO.numbers }, (_, i) => i + 1);
  for (let i = 0; i < KENO.drawn; i++) {
    const j = i + rng(KENO.numbers - i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, KENO.drawn);
}

export function settle(picks: number[], drawn: number[]) {
  const set = new Set(drawn);
  const hits = picks.filter(n => set.has(n));
  const multiplier = PAYTABLES[picks.length][hits.length] ?? 0;
  return { hits, multiplier };
}

export const publicPaytables = () =>
  PAYTABLES.map((t, picks) => (picks === 0 ? null : { picks, rtp: Math.round(tableRtp(picks) * 10000) / 10000, pays: t.map((m, hits) => ({ hits, multiplier: m, probability: hitProbability(picks, hits) })).filter(p => p.multiplier > 0) })).filter(Boolean);
