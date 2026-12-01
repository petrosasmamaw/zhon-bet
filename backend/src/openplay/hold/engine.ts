// Hold-and-collect engine (Robot Workshop, Blue Nile Falls, Cloud Kingdom) on a 3×3 grid.
// Base spin: each cell independently lands a prize symbol with chance p. Three or more start the feature:
// prize symbols lock and 3 respins are awarded; every respin each empty cell lands a prize with chance q;
// any landing resets the respins to 3. The feature ends with no respins left or a full grid.
// The final N (filled cells) follows an exact Markov chain, so the return is computed exactly and q is tuned
// (integer per-10 000) by bisection so the game sits just under the 95% target.
import type { Rng } from '../rng.js';

export const CELLS = 9;
export const RESPINS = 3;
export const SCALE = 10_000;

export interface HoldDef {
  id: string;
  /** base-spin chance per cell, per 10 000 */
  p: number;
  /** prize values (× total bet) and their relative weights */
  values: number[];
  weights: number[];
  /** names for special fixed prizes, by value */
  labels?: Record<number, string>;
  /** collector symbol weight (Cloud Kingdom): multiplies the coin total by 1 + collectors */
  collectorWeight?: number;
  /** extra prize for filling all 9 cells */
  fullBonus?: number;
  fullBonusLabel?: string;
  target?: number;
}

export type Cell = { t: 'coin'; v: number } | { t: 'collector' } | null;

const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
const binPmf = (n: number, k: number, p: number) => binom(n, k) * p ** k * (1 - p) ** (n - k);

/** P(final filled = N | feature starts with k filled), for respin chance q. */
export function finalDist(k: number, q: number): number[] {
  const out = new Array(CELLS + 1).fill(0);
  // state probability [n][r]
  let cur = new Map<string, number>([[`${k}:${RESPINS}`, 1]]);
  for (let guard = 0; guard < 400 && cur.size; guard++) {
    const next = new Map<string, number>();
    for (const [key, pr] of cur) {
      const [n, r] = key.split(':').map(Number);
      if (n >= CELLS || r === 0) { out[n] += pr; continue; }
      const empty = CELLS - n;
      for (let l = 0; l <= empty; l++) {
        const pl = binPmf(empty, l, q);
        if (pl === 0) continue;
        const k2 = l > 0 ? `${n + l}:${RESPINS}` : `${n}:${r - 1}`;
        next.set(k2, (next.get(k2) ?? 0) + pr * pl);
      }
    }
    cur = next;
  }
  return out;
}

export function holdStats(def: HoldDef, q: number) {
  const tw = def.weights.reduce((a, b) => a + b, 0) + (def.collectorWeight ?? 0);
  const c = (def.collectorWeight ?? 0) / tw;
  const coinW = def.weights.reduce((a, b) => a + b, 0);
  const ev = def.values.reduce((a, v, i) => a + v * def.weights[i], 0) / coinW; // mean coin value given coin
  const payGivenN = (N: number) => {
    const fb = N === CELLS ? def.fullBonus ?? 0 : 0;
    if (!def.collectorWeight) return N * ev + fb;
    // M coins ~ Bin(N, 1-c); pay = ΣM coins × (1 + N − M)
    const s = 1 - c;
    const eM = N * s, eM2 = N * s * c + (N * s) ** 2;
    return ev * ((1 + N) * eM - eM2) + fb;
  };
  const p = def.p / SCALE;
  let rtp = 0, trigger = 0, full = 0;
  for (let k = 3; k <= CELLS; k++) {
    const pk = binPmf(CELLS, k, p);
    trigger += pk;
    const d = finalDist(k, q);
    d.forEach((pn, N) => { rtp += pk * pn * payGivenN(N); if (N === CELLS) full += pk * pn; });
  }
  return { rtp, trigger, full };
}

export interface HoldGame extends HoldDef { q: number; rtp: number; trigger: number; full: number }

export function buildHold(def: HoldDef): HoldGame {
  const target = def.target ?? 0.95;
  let lo = 0, hi = SCALE;
  if (holdStats(def, 0).rtp > target) throw new Error(`[hold] ${def.id}: base already above target`);
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (holdStats(def, mid / SCALE).rtp <= target) lo = mid; else hi = mid; }
  const s = holdStats(def, lo / SCALE);
  return { ...def, q: lo, rtp: s.rtp, trigger: s.trigger, full: s.full };
}

function pickCell(g: HoldGame, rng: Rng): Cell {
  const total = g.weights.reduce((a, b) => a + b, 0) + (g.collectorWeight ?? 0);
  let x = rng(total);
  for (let i = 0; i < g.values.length; i++) { x -= g.weights[i]; if (x < 0) return { t: 'coin', v: g.values[i] }; }
  return { t: 'collector' };
}

/** Base spin: returns the 9 cells (null = blank). */
export function baseSpin(g: HoldGame, rng: Rng): Cell[] {
  return Array.from({ length: CELLS }, () => (rng(SCALE) < g.p ? pickCell(g, rng) : null));
}

/** One respin: fills empty cells with chance q; returns the indices that landed. */
export function respin(g: HoldGame, cells: Cell[], rng: Rng): number[] {
  const landed: number[] = [];
  cells.forEach((c, i) => { if (!c && rng(SCALE) < g.q) { cells[i] = pickCell(g, rng); landed.push(i); } });
  return landed;
}

export const filled = (cells: Cell[]) => cells.filter(Boolean).length;

/** Total prize in × bet (integer) for a finished feature. */
export function holdPayX(g: HoldGame, cells: Cell[]): { total: number; coins: number; collectors: number; bonus: number } {
  const coins = cells.reduce((a, c) => a + (c?.t === 'coin' ? c.v : 0), 0);
  const collectors = cells.filter(c => c?.t === 'collector').length;
  const bonus = filled(cells) === CELLS ? g.fullBonus ?? 0 : 0;
  return { total: coins * (1 + collectors) + bonus, coins, collectors, bonus };
}

export function publicHold(g: HoldGame) {
  const tw = g.weights.reduce((a, b) => a + b, 0) + (g.collectorWeight ?? 0);
  return {
    cells: CELLS, respins: RESPINS,
    prizes: g.values.map((v, i) => ({ value: v, label: g.labels?.[v] ?? null, chance: g.weights[i] / tw })),
    collector: g.collectorWeight ? { chance: g.collectorWeight / tw } : null,
    fullBonus: g.fullBonus ? { value: g.fullBonus, label: g.fullBonusLabel ?? 'Full grid' } : null,
    baseChance: g.p / SCALE, respinChance: g.q / SCALE, triggerChance: g.trigger, fullGridChance: g.full,
    rtp: Math.round(g.rtp * 10000) / 10000
  };
}

export const HOLD_DEFS: HoldDef[] = [
  { id: 'robot-workshop', p: 950, values: [1, 2, 3, 5, 10, 20], weights: [40, 25, 15, 10, 7, 3], fullBonus: 50, fullBonusLabel: 'Assembly line bonus' },
  { id: 'blue-nile-falls', p: 950, values: [1, 2, 3, 5, 10, 15, 50], weights: [42, 25, 15, 10, 5, 2, 1], labels: { 15: 'MINI', 50: 'MAJOR' }, fullBonus: 500, fullBonusLabel: 'GRAND' },
  { id: 'cloud-kingdom', p: 1000, values: [1, 2, 3, 5, 10], weights: [42, 26, 16, 10, 6], collectorWeight: 10 }
];
