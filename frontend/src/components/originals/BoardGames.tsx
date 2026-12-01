import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trash2, Shuffle } from 'lucide-react';
import { ChipArt, GemArt } from './art.js';
import { audio } from '../../utils/audio.js';
import {
  BetInput, FairnessLine, GameLayout, History, Label, PlayButton, ResultBanner, Segmented, Stat,
  money, sleep, useOriginal, useOriginalsConfig, type Fairness
} from './shared.js';

interface PlayResponse<R> { balance: number; stake: number; payout: number; multiplier: number; win: boolean; result: R; fairness: Fairness }

// ==========================================
// ROULETTE — single-zero European table
// ==========================================
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const numColor = (n: number) => (n === 0 ? 'bg-gradient-to-b from-emerald-500 to-emerald-700' : RED.has(n) ? 'bg-gradient-to-b from-red-500 to-red-700' : 'bg-gradient-to-b from-slate-700 to-slate-950');
const CELL = 56;
const REPEATS = 6;

const Chip: React.FC<{ amount: number }> = ({ amount }) => (
  <span className="absolute -top-2 -right-2 z-10 w-7 h-7 animate-[og-pop_.3s_ease-out] drop-shadow-[0_3px_3px_rgba(0,0,0,.5)]">
    <ChipArt value={amount} className="w-full h-full" />
    <span className="absolute inset-0 grid place-items-center text-[9px] font-black text-white tabular-nums [text-shadow:0_1px_1px_rgba(0,0,0,.6)]">
      {amount >= 1000 ? `${Math.round(amount / 100) / 10}k` : amount >= 100 ? Math.round(amount) : +amount.toFixed(2)}
    </span>
  </span>
);

export const RouletteGame: React.FC = () => {
  const g = useOriginal('roulette');
  const [chip, setChip] = useState(1);
  const [bets, setBets] = useState<Record<string, number>>({});
  const [stack, setStack] = useState<string[]>([]);
  const [strip, setStrip] = useState({ pos: 0, animate: false });
  const [result, setResult] = useState<number | null>(null);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);

  const total = Math.round(Object.values(bets).reduce((a, b) => a + b, 0) * 100) / 100;
  const place = (key: string) => {
    if (g.busy) return;
    setBets(b => ({ ...b, [key]: Math.round(((b[key] || 0) + chip) * 100) / 100 }));
    setStack(s => [...s, key]);
    setResult(null);
  };
  const undo = () => {
    const key = stack[stack.length - 1];
    if (!key) return;
    setStack(s => s.slice(0, -1));
    setBets(b => {
      const v = Math.round(((b[key] || 0) - chip) * 100) / 100;
      const next = { ...b };
      if (v > 0) next[key] = v; else delete next[key];
      return next;
    });
  };

  const spin = async () => {
    g.setBusy(true); setLast(null); setResult(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ number: number }>>('play', { betAmount: total, params: { bets } });
    if (d) {
      g.hold(d.balance, d.payout);
      const idx = WHEEL_ORDER.indexOf(d.result.number);
      setStrip({ pos: 4 * 37 + idx, animate: true });
      await sleep(3000);
      setStrip({ pos: 37 + idx, animate: false }); // same picture, reset for the next spin
      setResult(d.result.number);
      if (!d.win) audio.playChickenZap();
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: String(d.result.number), win: d.win }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  const won = (key: string) => {
    if (result === null) return false;
    const n = result;
    if (key.startsWith('n')) return Number(key.slice(1)) === n;
    if (n === 0) return false;
    return ({
      red: RED.has(n), black: !RED.has(n), odd: n % 2 === 1, even: n % 2 === 0, low: n <= 18, high: n >= 19,
      d1: n <= 12, d2: n > 12 && n <= 24, d3: n > 24, c1: n % 3 === 1, c2: n % 3 === 2, c3: n % 3 === 0
    } as Record<string, boolean>)[key] ?? false;
  };

  const Cell: React.FC<{ k: string; className?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ k, className = '', children, style }) => (
    <button
      onClick={() => place(k)} disabled={g.busy} style={style}
      className={`relative rounded-md text-xs sm:text-sm font-extrabold text-white transition-all duration-200 hover:brightness-125 hover:-translate-y-px ring-1 ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_2px_0_rgba(0,0,0,.35)] disabled:cursor-not-allowed ${className} ${won(k) ? '!ring-2 !ring-brand z-[1] scale-[1.06] shadow-[0_0_18px_rgba(250,204,21,.6)]' : ''}`}
    >
      {children}
      {bets[k] > 0 && <Chip amount={bets[k]} />}
    </button>
  );

  return (
    <GameLayout controls={<>
      <BetInput value={chip} onChange={setChip} disabled={g.busy} label="Chip value" />
      <div className="grid grid-cols-2 gap-1.5">
        <button onClick={undo} disabled={g.busy || !stack.length} className="py-2 rounded-lg bg-ink-950/70 ring-1 ring-white/5 hover:ring-brand/40 text-xs font-bold text-ink-300 hover:text-white transition-all disabled:opacity-40 flex items-center justify-center gap-1.5"><RotateCcw className="w-3.5 h-3.5" /> Undo</button>
        <button onClick={() => { setBets({}); setStack([]); }} disabled={g.busy || !stack.length} className="py-2 rounded-lg bg-ink-950/70 ring-1 ring-white/5 hover:ring-brand/40 text-xs font-bold text-ink-300 hover:text-white transition-all disabled:opacity-40 flex items-center justify-center gap-1.5"><Trash2 className="w-3.5 h-3.5" /> Clear</button>
      </div>
      <Stat label="Total bet" value={money(total)} />
      <PlayButton onClick={spin} disabled={g.busy || total <= 0 || total > g.balance}>{g.busy ? 'Spinning…' : total > 0 ? `Spin (${money(total)})` : 'Place chips to spin'}</PlayButton>
      <p className="text-[11px] text-ink-400">Straight up 36x · Dozens & columns 3x · Red/Black, Odd/Even, 1–18/19–36 2x. Zero loses outside bets.</p>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <ResultBanner result={last} />
      {/* Number strip in wheel order */}
      <div className="relative h-[76px] mx-4 rounded-xl bg-ink-950 overflow-hidden ring-1 ring-amber-500/30 shadow-[inset_0_3px_12px_rgba(0,0,0,.7)]">
        <div
          className={`absolute top-2 left-1/2 flex ${strip.animate ? 'transition-transform duration-[3000ms] ease-[cubic-bezier(.12,.7,.15,1)]' : ''}`}
          style={{ transform: `translateX(${-(strip.pos * CELL + CELL / 2)}px)` }}
        >
          {Array.from({ length: REPEATS }).flatMap((_, r) => WHEEL_ORDER.map(n => (
            <div key={`${r}-${n}`} className="shrink-0 px-[3px]" style={{ width: CELL }}>
              <div className={`relative h-14 rounded-md grid place-items-center text-lg font-black text-white tabular-nums ${numColor(n)} ring-1 ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,.25)] after:absolute after:inset-x-0 after:top-0 after:h-1/2 after:rounded-t-md after:bg-white/10`}>{n}</div>
            </div>
          )))}
        </div>
        <div className="absolute inset-y-1 left-1/2 -translate-x-1/2 w-[58px] rounded-lg border-2 border-brand shadow-[0_0_24px_rgba(250,204,21,.45),inset_0_0_12px_rgba(250,204,21,.25)] pointer-events-none" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-x-[7px] border-x-transparent border-t-[9px] border-t-brand pointer-events-none" />
        <div className="absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-ink-950 to-transparent pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-ink-950 to-transparent pointer-events-none" />
      </div>
      {/* Table */}
      <div className="flex-1 grid place-items-center p-4">
        <div className="w-full overflow-x-auto no-scrollbar rounded-2xl p-3 sm:p-4 bg-[radial-gradient(ellipse_at_50%_30%,#15803d,#14532d_60%,#052e16)] ring-4 ring-amber-900/70 shadow-[inset_0_0_40px_rgba(0,0,0,.55),0_10px_30px_rgba(0,0,0,.4)]">
          <div className="min-w-[560px] grid gap-1" style={{ gridTemplateColumns: '44px repeat(12, minmax(0,1fr)) 44px', gridTemplateRows: 'repeat(3, 44px) 38px 38px' }}>
            <Cell k="n0" className="bg-emerald-600" style={{ gridColumn: 1, gridRow: '1 / span 3' }}>0</Cell>
            {[3, 2, 1].map((base, row) => Array.from({ length: 12 }, (_, c) => base + c * 3).map((n, c) => (
              <Cell key={n} k={`n${n}`} className={numColor(n)} style={{ gridColumn: c + 2, gridRow: row + 1 }}>{n}</Cell>
            )))}
            {(['c3', 'c2', 'c1'] as const).map((k, row) => (
              <Cell key={k} k={k} className="bg-white/5" style={{ gridColumn: 14, gridRow: row + 1 }}>2:1</Cell>
            ))}
            {(['d1', 'd2', 'd3'] as const).map((k, i) => (
              <Cell key={k} k={k} className="bg-white/5" style={{ gridColumn: `${2 + i * 4} / span 4`, gridRow: 4 }}>{['1st 12', '2nd 12', '3rd 12'][i]}</Cell>
            ))}
            {([['low', '1–18', 'bg-white/5'], ['even', 'Even', 'bg-white/5'], ['red', 'Red', 'bg-gradient-to-b from-red-500 to-red-700'], ['black', 'Black', 'bg-gradient-to-b from-slate-700 to-slate-950'], ['odd', 'Odd', 'bg-white/5'], ['high', '19–36', 'bg-white/5']] as const).map(([k, label, cls], i) => (
              <Cell key={k} k={k} className={cls} style={{ gridColumn: `${2 + i * 2} / span 2`, gridRow: 5 }}>{label}</Cell>
            ))}
          </div>
        </div>
      </div>
    </GameLayout>
  );
};

// ==========================================
// PEG DROP — ball falls through a peg pyramid
// ==========================================
type Risk = 'low' | 'medium' | 'high';
interface Ball { id: number; x: number; y: number }

function slotColor(i: number, n: number) {
  const d = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2); // 0 centre → 1 edge
  const hue = 50 - d * 50; // yellow → red
  return `hsl(${hue} 92% ${55 - d * 8}%)`;
}

export const PegDropGame: React.FC = () => {
  const g = useOriginal('plinko');
  const cfg = useOriginalsConfig();
  const [bet, setBet] = useState(1);
  const [risk, setRisk] = useState<Risk>('medium');
  const [rows, setRows] = useState(16);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [hits, setHits] = useState<Record<number, number>>({});
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);
  const [inFlight, setInFlight] = useState(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const table = cfg?.plinko[`${risk}:${rows}`] ?? [];
  const W = 400;
  const sx = W / (rows + 2);
  const sy = sx * 0.92;
  const top = 24;
  const H = top + rows * sy + 46;
  const px = (k: number, i: number) => W / 2 + (k - i / 2) * sx; // ball x after i decisions with k rights

  const drop = async () => {
    if (!cfg) return;
    audio.playBet();
    setInFlight(n => n + 1);
    const d = await g.request<PlayResponse<{ path: number[]; slot: number; rows: number }>>('play', { betAmount: bet, params: { risk, rows } });
    if (!d) { setInFlight(n => n - 1); return; }
    g.hold(d.balance, d.payout);
    const id = Date.now() + Math.random();
    const path = d.result.path;
    const pts: { x: number; y: number }[] = [{ x: W / 2, y: top - 16 }];
    let k = 0;
    for (let i = 0; i <= path.length; i++) {
      pts.push({ x: px(k, i), y: top + i * sy - 6 });
      if (i < path.length) k += path[i];
    }
    const per = 95;
    const t0 = performance.now();
    await new Promise<void>(done => {
      const frame = (t: number) => {
        if (!alive.current) return done();
        const e = (t - t0) / per;
        const i = Math.min(pts.length - 2, Math.floor(e));
        const f = Math.min(1, e - i);
        const a = pts[i], b = pts[i + 1];
        const x = a.x + (b.x - a.x) * f;
        const y = a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * sy * 0.35;
        setBalls(bs => [...bs.filter(bb => bb.id !== id), { id, x, y }]);
        if (e >= pts.length - 1) return done();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    if (!alive.current) return;
    setBalls(bs => bs.filter(bb => bb.id !== id));
    setHits(h => ({ ...h, [d.result.slot]: (h[d.result.slot] || 0) + 1 }));
    setHist(h => [{ label: `${d.multiplier}x`, win: d.multiplier >= 1 }, ...h]);
    setFair(d.fairness);
    if (d.multiplier < 1) audio.playChickenStep(1);
    g.reveal(d.payout, d.multiplier, d.stake);
    setInFlight(n => n - 1);
  };

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={inFlight > 0} />
      <div>
        <Label>Risk</Label>
        <Segmented value={risk} onChange={setRisk} disabled={inFlight > 0} options={(['low', 'medium', 'high'] as Risk[]).map(v => ({ value: v, label: v }))} />
      </div>
      <div>
        <Label>Rows</Label>
        <Segmented value={rows} onChange={r => { setRows(r); setHits({}); }} disabled={inFlight > 0} options={(cfg?.plinkoRows ?? [8, 10, 12, 14, 16]).map(v => ({ value: v, label: v }))} />
      </div>
      <Stat label="Top payout" value={table.length ? `${table[0]}x` : '—'} accent />
      <PlayButton onClick={drop} disabled={!cfg || bet > g.balance}>Drop Ball{inFlight > 0 ? ` (${inFlight} falling)` : ''}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <div className="flex-1 grid place-items-center px-2 pb-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[620px] overflow-visible">
          <defs>
            <radialGradient id="pd-peg" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#cbd5e1" /><stop offset="1" stopColor="#64748b" /></radialGradient>
            <radialGradient id="pd-ball" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#fffbe6" /><stop offset=".45" stopColor="#facc15" /><stop offset="1" stopColor="#b45309" /></radialGradient>
            <linearGradient id="pd-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".45" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient>
            <filter id="pd-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="3" /></filter>
          </defs>
          {Array.from({ length: rows }).map((_, i) => Array.from({ length: i + 3 }).map((__, j) => (
            <circle key={`${i}-${j}`} cx={W / 2 + (j - (i + 2) / 2) * sx} cy={top + i * sy} r={Math.max(2.2, sx * 0.13)} fill="url(#pd-peg)" />
          )))}
          {table.map((m, i) => {
            const x = W / 2 + (i - rows / 2) * sx;
            const y = top + rows * sy - 2;
            return (
              <g key={`${i}-${hits[i] ?? 0}`} className={hits[i] ? 'animate-[og-slot_.35s_ease-out]' : ''} style={{ transformOrigin: `${x}px ${y + 14}px` }}>
                <rect x={x - sx / 2 + 1.5} y={y + 3} width={sx - 3} height={26} rx={5} fill="#000" opacity={0.35} />
                <rect x={x - sx / 2 + 1.5} y={y} width={sx - 3} height={26} rx={5} fill={slotColor(i, table.length)} />
                <rect x={x - sx / 2 + 1.5} y={y} width={sx - 3} height={26} rx={5} fill="url(#pd-gloss)" />
                <text x={x} y={y + 17} textAnchor="middle" fontSize={Math.min(10, sx * 0.4)} fontWeight={900} fill="#0b0f14">
                  {m >= 100 ? Math.round(m) : m}{sx > 26 ? 'x' : ''}
                </text>
              </g>
            );
          })}
          {balls.map(b => (
            <g key={b.id}>
              <circle cx={b.x} cy={b.y} r={Math.max(4, sx * 0.24) * 1.6} fill="#facc15" opacity={0.45} filter="url(#pd-glow)" />
              <circle cx={b.x} cy={b.y} r={Math.max(4, sx * 0.24)} fill="url(#pd-ball)" stroke="#fde68a" strokeWidth={0.8} />
            </g>
          ))}
        </svg>
      </div>
    </GameLayout>
  );
};

// ==========================================
// KENO — pick up to 10 of 40, 10 balls are drawn
// ==========================================
export const KenoGame: React.FC = () => {
  const g = useOriginal('keno');
  const cfg = useOriginalsConfig();
  const [bet, setBet] = useState(1);
  const [picks, setPicks] = useState<number[]>([]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);

  const toggle = (n: number) => {
    if (g.busy) return;
    setDrawn([]); setDone(false); setLast(null);
    setPicks(p => (p.includes(n) ? p.filter(x => x !== n) : p.length < 10 ? [...p, n] : p));
  };
  const autoPick = () => {
    setDrawn([]); setDone(false); setLast(null);
    const pool = Array.from({ length: 40 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    setPicks(pool.slice(0, picks.length || 5));
  };

  const play = async () => {
    g.setBusy(true); setDrawn([]); setDone(false); setLast(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ drawn: number[]; hits: number }>>('play', { betAmount: bet, params: { picks } });
    if (d) {
      g.hold(d.balance, d.payout);
      for (let i = 0; i < d.result.drawn.length; i++) {
        await sleep(110);
        const n = d.result.drawn[i];
        setDrawn(x => [...x, n]);
        if (picks.includes(n)) audio.playChickenStep(i);
      }
      setDone(true);
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: `${d.result.hits}/${picks.length}`, win: d.payout > 0 }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  const table = picks.length ? cfg?.keno[picks.length] ?? [] : [];
  const hitCount = drawn.filter(n => picks.includes(n)).length;

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={g.busy} />
      <div className="grid grid-cols-2 gap-1.5">
        <button onClick={autoPick} disabled={g.busy} className="py-2 rounded-lg bg-ink-950/70 ring-1 ring-white/5 hover:ring-brand/40 text-xs font-bold text-ink-300 hover:text-white transition-all disabled:opacity-40 flex items-center justify-center gap-1.5"><Shuffle className="w-3.5 h-3.5" /> Auto pick</button>
        <button onClick={() => { setPicks([]); setDrawn([]); setDone(false); }} disabled={g.busy || !picks.length} className="py-2 rounded-lg bg-ink-950/70 ring-1 ring-white/5 hover:ring-brand/40 text-xs font-bold text-ink-300 hover:text-white transition-all disabled:opacity-40 flex items-center justify-center gap-1.5"><Trash2 className="w-3.5 h-3.5" /> Clear</button>
      </div>
      <Stat label="Picks" value={`${picks.length} / 10`} />
      <PlayButton onClick={play} disabled={g.busy || !picks.length || !cfg || bet > g.balance}>{g.busy ? 'Drawing…' : picks.length ? 'Play' : 'Pick 1–10 numbers'}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <ResultBanner result={done ? last : null} />
      <div className="flex-1 grid place-items-center px-4">
        <div className="grid grid-cols-8 gap-1.5 sm:gap-2 w-full max-w-[620px]">
          {Array.from({ length: 40 }, (_, i) => i + 1).map(n => {
            const picked = picks.includes(n), isDrawn = drawn.includes(n);
            const hit = picked && isDrawn;
            return (
              <button
                key={n} onClick={() => toggle(n)} disabled={g.busy}
                className={`relative aspect-square rounded-xl grid place-items-center text-sm sm:text-base font-black tabular-nums ${
                  hit ? 'og-tile-open bg-gradient-to-b from-emerald-500/30 to-emerald-900/40 ring-2 ring-win/70 shadow-[0_0_18px_rgba(34,197,94,.45)]'
                    : picked ? 'bg-gradient-to-b from-fuchsia-500 to-fuchsia-700 text-white -translate-y-0.5 transition-all shadow-[inset_0_1px_0_rgba(255,255,255,.3),0_4px_0_#701a75]'
                      : isDrawn ? 'og-tile-open text-red-400 ring-1 ring-red-500/50 animate-[og-pop_.25s_ease-out]'
                        : 'og-tile text-ink-200 hover:text-white'
                }`}
              >
                {hit ? <GemArt tone="green" className="w-[62%] h-[62%] animate-[og-pop_.3s_ease-out]" /> : n}
              </button>
            );
          })}
        </div>
      </div>
      <div className="px-4 pb-4">
        {table.length ? (
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {table.map((m, k) => (
              <div key={k} className={`flex-1 min-w-[54px] rounded-lg px-1 py-1.5 text-center ring-1 transition-all duration-300 ${done && k === hitCount ? 'bg-gradient-to-b from-green-400 to-green-600 text-ink-950 ring-green-300/50 scale-105 shadow-[0_0_14px_rgba(34,197,94,.45)]' : 'bg-ink-950/70 text-white ring-white/5'}`}>
                <div className="text-xs font-black tabular-nums">{m}x</div>
                <div className={`text-[10px] font-bold ${done && k === hitCount ? 'text-ink-950/70' : 'text-ink-400'}`}>{k} hits</div>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm text-ink-400">Select up to 10 numbers to see the payout table.</p>}
      </div>
    </GameLayout>
  );
};
