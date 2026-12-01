// Shared slot engine for all nine OpenPlay slots. A game is a SlotDef (symbols, relative pays, reel-strip
// counts, features). At load the engine builds the strips, computes the exact return analytically
// (independent reels, circular strips), scales the paytable to the RTP target and rounds it DOWN.
// The client only ever receives the published paytable and the visible result of each spin.
import type { Rng } from '../rng.js';

export interface SymbolDef { id: string; name: string; pays: Record<number, number>; kind?: 'wild' | 'scatter' }
export interface SlotDef {
  id: string;
  reels: 3 | 5;
  mode: 'lines' | 'ways';
  lines?: number[][];
  symbols: SymbolDef[];
  /** symbol counts on every reel strip */
  counts: Record<string, number>;
  /** per-reel replacements (0-based reel index) */
  reelCounts?: Record<number, Record<string, number>>;
  /** fewest matching symbols that pay on a line (3x3 = 3) */
  minRun?: number;
  /** relative scatter pays (× total stake) by scatter count */
  scatterPays?: Record<number, number>;
  freeSpins?: { trigger: number; spins: number; multiplier: number };
  multiplier?: { values: number[]; weights: number[] };
  expandingWildReels?: number[];
  target?: number;
}

export const ROWS = 3;
export const LINES_3X3 = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
export const LINES_5X3_5 = [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2]];
export const LINES_5X3_20 = [
  ...LINES_5X3_5,
  [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 2, 1, 0, 1],
  [1, 0, 1, 2, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 2, 2, 0]
];

export interface SlotGame extends SlotDef {
  strips: string[][];
  /** published pays in hundredths of a pay unit (line bet for lines, total bet per way for ways) */
  paysH: Record<string, number[]>;
  scatterH: Record<number, number>;
  /** stake is divided into this many pay units (number of lines; 1 for ways) */
  units: number;
  wild: string | null;
  scatter: string | null;
  top: string;
  rtp: number;
  breakdown: { base: number; scatter: number; featureFactor: number; triggerChance: number };
}

/** Smooth weighted round-robin: spreads every symbol evenly along the strip. */
export function buildStrip(counts: Record<string, number>): string[] {
  const ids = Object.keys(counts).filter(k => counts[k] > 0);
  const total = ids.reduce((a, k) => a + counts[k], 0);
  const cur: Record<string, number> = Object.fromEntries(ids.map(k => [k, 0]));
  const out: string[] = [];
  for (let i = 0; i < total; i++) {
    let best = ids[0];
    for (const k of ids) { cur[k] += counts[k]; if (cur[k] > cur[best]) best = k; }
    cur[best] -= total;
    out.push(best);
  }
  return out;
}

const windowAt = (strip: string[], stop: number) => Array.from({ length: ROWS }, (_, r) => strip[(stop + r) % strip.length]);

/** Leading-run line evaluation: wild substitutes, scatter breaks the line, an all-wild line pays as the top symbol. */
export function evalLine(cells: string[], g: Pick<SlotGame, 'wild' | 'scatter' | 'top'>): { sym: string | null; n: number } {
  let sym: string | null = null, n = 0;
  for (const c of cells) {
    if (c === g.scatter) break;
    if (c === g.wild) { n++; continue; }
    if (sym === null) { sym = c; n++; continue; }
    if (c === sym) n++; else break;
  }
  if (sym === null && n > 0) sym = g.top;
  return { sym, n };
}

type Dist = Map<string, number>;

/** Distribution of the symbol seen at (reel,row), with expanding wilds applied. */
function cellDist(g: SlotGame, reel: number, row: number): Dist {
  const strip = g.strips[reel], d: Dist = new Map();
  const expands = g.expandingWildReels?.includes(reel) && g.wild;
  for (let s = 0; s < strip.length; s++) {
    const win = windowAt(strip, s);
    const sym = expands && win.includes(g.wild!) ? g.wild! : win[row];
    d.set(sym, (d.get(sym) ?? 0) + 1 / strip.length);
  }
  return d;
}

/** Exact expected line pay (hundredths of a unit) for one line, by recursion over reels. */
function lineExpectation(g: SlotGame, line: number[], paysH: Record<string, number[]>, dists: Dist[][]): number {
  const minRun = g.minRun ?? 3;
  let ev = 0;
  const rec = (reel: number, cells: string[], p: number) => {
    if (reel === g.reels) {
      const { sym, n } = evalLine(cells, g);
      if (sym && n >= minRun) ev += p * (paysH[sym]?.[n] ?? 0);
      return;
    }
    // early exit: once the run is broken the remaining reels cannot change the result
    if (cells.length) {
      const { n } = evalLine(cells, g);
      if (n < cells.length) {
        const { sym, n: nn } = evalLine(cells, g);
        if (sym && nn >= minRun) ev += p * (paysH[sym]?.[nn] ?? 0);
        return;
      }
    }
    for (const [sym, q] of dists[reel][line[reel]]) rec(reel + 1, [...cells, sym], p * q);
  };
  rec(0, [], 1);
  return ev;
}

/** Distribution of the number of visible scatters over the whole grid. */
function scatterCountDist(g: SlotGame): number[] {
  let dist = [1];
  for (const strip of g.strips) {
    const per = [0, 0, 0, 0];
    for (let s = 0; s < strip.length; s++) per[windowAt(strip, s).filter(c => c === g.scatter).length] += 1 / strip.length;
    const next = new Array(dist.length + 3).fill(0);
    dist.forEach((a, i) => per.forEach((b, j) => { next[i + j] += a * b; }));
    dist = next;
  }
  return dist;
}

function exactRtp(g: SlotGame, paysH: Record<string, number[]>, scatterH: Record<number, number>) {
  let base = 0;
  if (g.mode === 'lines') {
    const dists = Array.from({ length: g.reels }, (_, r) => Array.from({ length: ROWS }, (_, row) => cellDist(g, r, row)));
    for (const line of g.lines!) base += lineExpectation(g, line, paysH, dists);
  } else {
    // 27 ways (3 reels × 3 rows, no wild): expected ways for a symbol = Π (3 × share on reel)
    for (const s of g.symbols) {
      if (s.kind) continue;
      base += (paysH[s.id][g.reels] ?? 0) * g.strips.reduce((a, strip) => a * (3 * strip.filter(x => x === s.id).length) / strip.length, 1);
    }
  }
  base /= 100 * g.units;
  let scatter = 0, triggerChance = 0;
  if (g.scatter) {
    const sd = scatterCountDist(g);
    sd.forEach((p, k) => { scatter += p * (scatterH[k] ?? 0) / 100; });
    if (g.freeSpins) triggerChance = sd.slice(g.freeSpins.trigger).reduce((a, b) => a + b, 0);
  }
  let featureFactor = 1;
  if (g.multiplier) {
    const tw = g.multiplier.weights.reduce((a, b) => a + b, 0);
    featureFactor = g.multiplier.values.reduce((a, v, i) => a + v * g.multiplier!.weights[i], 0) / tw;
  }
  if (g.freeSpins) featureFactor = 1 + triggerChance * g.freeSpins.spins * g.freeSpins.multiplier;
  return { rtp: (base + scatter) * featureFactor, base, scatter, featureFactor, triggerChance };
}

function scaled(def: SlotDef, scale: number) {
  const paysH: Record<string, number[]> = {};
  for (const s of def.symbols) {
    const arr = new Array(def.reels + 1).fill(0);
    for (const [k, v] of Object.entries(s.pays)) arr[Number(k)] = Math.floor(v * scale * 100 + 1e-9);
    paysH[s.id] = arr;
  }
  const scatterH: Record<number, number> = {};
  for (const [k, v] of Object.entries(def.scatterPays ?? {})) scatterH[Number(k)] = Math.floor(v * scale * 100 + 1e-9);
  // scatter counts above the highest listed one pay the highest listed amount
  const ks = Object.keys(scatterH).map(Number);
  if (ks.length) for (let k = Math.max(...ks) + 1; k <= def.reels * ROWS; k++) scatterH[k] = scatterH[Math.max(...ks)];
  return { paysH, scatterH };
}

/** Builds strips, then finds the largest pay scale whose rounded-down paytable stays at or under the target. */
export function buildSlot(def: SlotDef): SlotGame {
  const strips = Array.from({ length: def.reels }, (_, r) => buildStrip({ ...def.counts, ...(def.reelCounts?.[r] ?? {}) }));
  const wild = def.symbols.find(s => s.kind === 'wild')?.id ?? null;
  const scatter = def.symbols.find(s => s.kind === 'scatter')?.id ?? null;
  const top = [...def.symbols].filter(s => !s.kind).sort((a, b) => (b.pays[def.reels] ?? 0) - (a.pays[def.reels] ?? 0))[0].id;
  const g = { ...def, strips, units: def.mode === 'lines' ? def.lines!.length : 1, wild, scatter, top, paysH: {}, scatterH: {}, rtp: 0 } as SlotGame;
  const target = def.target ?? 0.95;
  const unit = scaled(def, 1);
  let scale = target / exactRtp(g, unit.paysH, unit.scatterH).rtp;
  let best: { scale: number; r: ReturnType<typeof exactRtp> } | null = null;
  // rounding down loses a little; nudge the scale up until the rounded table is as close to the target as possible
  for (let i = 0; i < 60; i++) {
    const t = scaled(def, scale);
    const r = exactRtp(g, t.paysH, t.scatterH);
    if (r.rtp <= target + 1e-12) { if (!best || r.rtp > best.r.rtp) best = { scale, r }; scale *= 1 + Math.max(0.0005, (target - r.rtp) / target / 2); }
    else scale *= 1 - Math.max(0.0002, (r.rtp - target) / target / 2);
  }
  if (!best) throw new Error(`[slots] cannot calibrate ${def.id}`);
  const t = scaled(def, best.scale);
  Object.assign(g, { paysH: t.paysH, scatterH: t.scatterH, rtp: best.r.rtp, breakdown: { base: best.r.base, scatter: best.r.scatter, featureFactor: best.r.featureFactor, triggerChance: best.r.triggerChance } });
  return g;
}

export interface LineWin { line: number; symbol: string; count: number; pay: number; positions: [number, number][] }
export interface SpinOutcome {
  stops: number[];
  /** grid[reel][row] after expansion */
  grid: string[][];
  /** grid before wild expansion (what lands) */
  landed: string[][];
  expanded: number[];
  wins: LineWin[];
  scatter: { count: number; positions: [number, number][]; pay: number };
  /** total pay in hundredths of a unit, before the feature multiplier */
  totalH: number;
  multiplier: number;
  triggered: boolean;
}

const pickWeighted = (rng: Rng, values: number[], weights: number[]) => {
  let x = rng(weights.reduce((a, b) => a + b, 0));
  for (let i = 0; i < values.length; i++) { x -= weights[i]; if (x < 0) return values[i]; }
  return values[values.length - 1];
};

export function spinSlot(g: SlotGame, rng: Rng): SpinOutcome {
  const stops = g.strips.map(s => rng(s.length));
  const landed = g.strips.map((s, r) => windowAt(s, stops[r]));
  const expanded: number[] = [];
  const grid = landed.map((col, r) => {
    if (g.wild && g.expandingWildReels?.includes(r) && col.includes(g.wild)) { expanded.push(r); return col.map(() => g.wild!); }
    return col;
  });
  const wins: LineWin[] = [];
  let totalH = 0;
  if (g.mode === 'lines') {
    g.lines!.forEach((line, li) => {
      const cells = line.map((row, r) => grid[r][row]);
      const { sym, n } = evalLine(cells, g);
      const pay = sym && n >= (g.minRun ?? 3) ? g.paysH[sym][n] ?? 0 : 0;
      if (pay > 0) { wins.push({ line: li, symbol: sym!, count: n, pay, positions: line.slice(0, n).map((row, r) => [r, row]) }); totalH += pay; }
    });
  } else {
    for (const s of g.symbols) {
      if (s.kind) continue;
      const per = grid.map(col => col.map((c, row) => (c === s.id ? row : -1)).filter(x => x >= 0));
      if (per.some(p => p.length === 0)) continue;
      const ways = per.reduce((a, p) => a * p.length, 1);
      const pay = (g.paysH[s.id][g.reels] ?? 0) * ways;
      if (pay > 0) { wins.push({ line: -1, symbol: s.id, count: ways, pay, positions: per.flatMap((rows, r) => rows.map(row => [r, row] as [number, number])) }); totalH += pay; }
    }
  }
  const scPos: [number, number][] = [];
  if (g.scatter) landed.forEach((col, r) => col.forEach((c, row) => { if (c === g.scatter) scPos.push([r, row]); }));
  const scPay = (g.scatterH[scPos.length] ?? 0) * g.units; // scatter pays × total stake → convert to units
  totalH += scPay;
  const multiplier = g.multiplier ? pickWeighted(rng, g.multiplier.values, g.multiplier.weights) : 1;
  const triggered = !!g.freeSpins && scPos.length >= g.freeSpins.trigger;
  return { stops, grid, landed, expanded, wins, scatter: { count: scPos.length, positions: scPos, pay: scPay }, totalH, multiplier, triggered };
}

/** Win in cents for a stake, rounded down; `extra` is the free-spin multiplier. */
export const winCents = (g: SlotGame, stakeCents: number, o: SpinOutcome, extra = 1) =>
  Math.floor((stakeCents * o.totalH * o.multiplier * extra) / (100 * g.units));

/** Published paytable — everything the rules modal shows, derived from the same calibrated tables. */
export function publicSlot(g: SlotGame) {
  return {
    reels: g.reels, rows: ROWS, mode: g.mode, lines: g.lines ?? null, units: g.units,
    payUnit: g.mode === 'lines' ? 'line bet (total bet ÷ lines)' : 'total bet, per way',
    symbols: g.symbols.map(s => ({ id: s.id, name: s.name, kind: s.kind ?? null, pays: s.kind === 'scatter' ? null : Object.fromEntries(g.paysH[s.id].map((h, k) => [k, h / 100]).filter(([, v]) => (v as number) > 0)) })),
    scatterPays: g.scatter ? Object.fromEntries(Object.entries(g.scatterH).filter(([k, v]) => v > 0 && Number(k) <= 5).map(([k, v]) => [k, v / 100])) : null,
    freeSpins: g.freeSpins ?? null,
    multiplier: g.multiplier ? { values: g.multiplier.values, chances: g.multiplier.weights.map(w => w / g.multiplier!.weights.reduce((a, b) => a + b, 0)) } : null,
    expandingWildReels: g.expandingWildReels ?? null,
    minRun: g.minRun ?? 3,
    rtp: Math.round(g.rtp * 10000) / 10000
  };
}
