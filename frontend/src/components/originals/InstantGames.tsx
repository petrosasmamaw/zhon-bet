import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { audio } from '../../utils/audio.js';
import {
  BetInput, FairnessLine, GameLayout, History, Label, PlayButton, ResultBanner, Segmented, Stat,
  money, sleep, useCountUp, useOriginal, useOriginalsConfig, type Fairness
} from './shared.js';
import { CoinFace, DieArt, RocketArt } from './art.js';

interface PlayResponse<R> { balance: number; stake: number; payout: number; multiplier: number; win: boolean; result: R; fairness: Fairness }

// ==========================================
// DICE — roll 0–100, over or under your target
// ==========================================
export const DiceGame: React.FC = () => {
  const g = useOriginal('dice');
  const [bet, setBet] = useState(1);
  const [target, setTarget] = useState(50);
  const [mode, setMode] = useState<'over' | 'under'>('over');
  const [roll, setRoll] = useState<number | null>(null);
  const [rolls, setRolls] = useState(0);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [win, setWin] = useState<boolean | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);
  const shown = useCountUp(roll ?? 50, 520);

  const chance = mode === 'over' ? 100 - target : target;
  const mult = Math.floor((99 / chance) * 10_000) / 10_000;

  const play = async () => {
    g.setBusy(true); setLast(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ roll: number }>>('play', { betAmount: bet, params: { target, mode } });
    if (d) {
      g.hold(d.balance, d.payout);
      setRoll(d.result.roll); setWin(null); setRolls(r => r + 1);
      await sleep(600);
      setWin(d.win);
      if (!d.win) audio.playChickenZap();
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: d.result.roll.toFixed(2), win: d.win }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  const winLeft = mode === 'under';
  const face = 1 + (rolls % 6);
  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={g.busy} />
      <div className="grid grid-cols-2 gap-1.5">
        <Stat label="Multiplier" value={`${mult.toFixed(4)}x`} />
        <Stat label="Win chance" value={`${chance.toFixed(2)}%`} />
      </div>
      <Stat label="Profit on win" value={money(bet * mult - bet)} accent />
      <PlayButton onClick={play} busy={g.busy} disabled={g.busy || bet > g.balance}>{g.busy ? 'Rolling…' : 'Roll Dice'}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <ResultBanner result={last} />
      <div className="flex-1 grid place-items-center px-6 sm:px-12">
        <div className="w-full max-w-2xl">
          <div key={win === false ? `l${rolls}` : 'n'} className={`text-center text-6xl sm:text-8xl font-black tabular-nums transition-colors duration-300 ${win === false ? 'og-shake text-red-500 og-glow-loss' : win ? 'text-win og-glow-win' : 'text-white'}`}>
            {shown.toFixed(2)}
          </div>
          {/* Track */}
          <div className="relative mt-16 rounded-full bg-ink-950 p-3 ring-1 ring-white/5 shadow-[inset_0_3px_10px_rgba(0,0,0,.6),0_1px_0_rgba(255,255,255,.04)]">
            <div className="relative h-4 rounded-full">
              <div className="absolute inset-y-0 left-0 rounded-l-full transition-[width] duration-200" style={{ width: `${target}%`, background: winLeft ? 'linear-gradient(180deg,#4ade80,#16a34a)' : 'linear-gradient(180deg,#f87171,#b91c1c)' }} />
              <div className="absolute inset-y-0 right-0 rounded-r-full transition-[width] duration-200" style={{ width: `${100 - target}%`, background: winLeft ? 'linear-gradient(180deg,#f87171,#b91c1c)' : 'linear-gradient(180deg,#4ade80,#16a34a)' }} />
              <div className="absolute inset-x-0 top-0 h-1/2 rounded-full bg-white/20 pointer-events-none" />
              {roll !== null && (
                <div className="absolute -top-[62px] -translate-x-1/2 transition-[left] duration-[650ms] ease-[cubic-bezier(.34,1.56,.64,1)] pointer-events-none" style={{ left: `${roll}%` }}>
                  <div key={rolls} className="animate-[og-pop_.45s_ease-out]">
                    <DieArt face={face} side={(face % 6) + 1} top={((face + 2) % 6) + 1} tint={win === false ? '#fecaca' : '#ffffff'} className="w-12 h-12 drop-shadow-[0_6px_8px_rgba(0,0,0,.5)]" />
                  </div>
                </div>
              )}
              <input
                type="range" min={2} max={98} step={1} value={target} disabled={g.busy} aria-label="Target"
                onChange={e => setTarget(Number(e.target.value))}
                className="og-range absolute inset-0 w-full h-4 appearance-none bg-transparent cursor-pointer"
              />
            </div>
          </div>
          <div className="mt-2 flex justify-between px-3 text-xs font-bold text-ink-500 tabular-nums">
            {[0, 25, 50, 75, 100].map(n => <span key={n}>{n}</span>)}
          </div>
          <div className="mt-8 grid grid-cols-3 gap-2">
            <Stat label="Target" value={target.toFixed(2)} />
            <button
              onClick={() => { setMode(m => (m === 'over' ? 'under' : 'over')); setTarget(t => 100 - t); }} disabled={g.busy}
              className="rounded-lg bg-ink-950/70 ring-1 ring-white/5 hover:ring-brand/50 px-3 py-2 text-left transition-all disabled:opacity-50"
            >
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">Roll</div>
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-white capitalize">{mode} <ArrowLeftRight className="w-3.5 h-3.5 text-brand" /></div>
            </button>
            <Stat label="Payout" value={`${mult.toFixed(2)}x`} />
          </div>
        </div>
      </div>
    </GameLayout>
  );
};

// ==========================================
// LIMBO — pick a target, the result must reach it
// ==========================================
export const LimboGame: React.FC = () => {
  const g = useOriginal('limbo');
  const [bet, setBet] = useState(1);
  const [target, setTarget] = useState(2);
  const [shown, setShown] = useState(1);
  const [win, setWin] = useState<boolean | null>(null);
  const [round, setRound] = useState(0);
  const [flying, setFlying] = useState(false);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const valid = target >= 1.01 && target <= 1_000_000;
  const chance = valid ? 99 / target : 0;

  const play = async () => {
    if (!valid) return;
    g.setBusy(true); setLast(null); setWin(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ crash: number }>>('play', { betAmount: bet, params: { target } });
    if (d) {
      g.hold(d.balance, d.payout);
      const end = d.result.crash;
      setFlying(true); setRound(r => r + 1);
      await new Promise<void>(done => {
        const t0 = performance.now();
        const dur = 900;
        const step = (t: number) => {
          const k = Math.min(1, (t - t0) / dur);
          setShown(Math.exp(Math.log(end) * (1 - (1 - k) ** 3))); // log-scale ease-out
          if (k < 1) raf.current = requestAnimationFrame(step); else done();
        };
        raf.current = requestAnimationFrame(step);
      });
      setShown(end); setWin(d.win); setFlying(false);
      if (!d.win) audio.playChickenZap();
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: `${end.toFixed(2)}x`, win: d.win }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  // rocket altitude: 0 at 1x, 1 at the target (log scale), capped
  const alt = valid ? Math.min(1.15, Math.log(Math.max(1, shown)) / Math.log(target)) : 0;
  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={g.busy} />
      <div>
        <Label>Target multiplier</Label>
        <div className="flex items-center rounded-lg bg-ink-950 ring-1 ring-white/5 shadow-[inset_0_2px_6px_rgba(0,0,0,.45)] focus-within:ring-brand/60">
          <input
            type="number" min={1.01} step="0.01" value={target} disabled={g.busy} aria-label="Target multiplier"
            onChange={e => setTarget(parseFloat(e.target.value) || 0)}
            className="w-full min-w-0 bg-transparent px-3 py-2.5 text-sm font-extrabold text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="pr-3 text-brand text-sm font-black">x</span>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {[1.5, 2, 10, 100].map(v => (
            <button key={v} onClick={() => setTarget(v)} disabled={g.busy} className={`py-1.5 rounded-md text-[11px] font-bold transition-colors disabled:opacity-40 ${target === v ? 'bg-brand/15 text-brand ring-1 ring-brand/40' : 'bg-ink-900/80 text-ink-300 hover:bg-ink-700 hover:text-white'}`}>{v}x</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Stat label="Win chance" value={valid ? `${chance < 0.01 ? chance.toExponential(1) : chance.toFixed(2)}%` : '—'} />
        <Stat label="Profit" value={valid ? money(bet * target - bet) : '—'} accent />
      </div>
      <PlayButton onClick={play} busy={g.busy} disabled={g.busy || !valid || bet > g.balance}>{g.busy ? 'Launching…' : 'Launch'}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      {/* drifting stars */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className={`absolute inset-x-0 top-0 h-[200%] opacity-60 bg-[radial-gradient(circle_at_20%_30%,#fff_1px,transparent_1.5px),radial-gradient(circle_at_70%_60%,#fff_1px,transparent_1.5px),radial-gradient(circle_at_45%_85%,#cbd5e1_1px,transparent_1.5px)] bg-[length:140px_140px,190px_190px,110px_110px] ${flying ? 'animate-[og-drift_1.2s_linear_infinite]' : 'animate-[og-drift_40s_linear_infinite]'}`} />
      </div>
      <div className="relative p-4"><History items={hist} /></div>
      <ResultBanner result={last} />
      <div className="relative flex-1 grid grid-cols-[1fr_auto_1fr] items-center px-4">
        <div />
        <div className="text-center">
          <div className="relative grid place-items-center">
            {flying && [0, 1].map(i => <span key={`${round}-${i}`} className="absolute w-48 h-48 rounded-full border-2 border-brand/40 animate-[og-pulse-ring_1s_ease-out_infinite]" style={{ animationDelay: `${i * 0.5}s` }} />)}
            <div key={win === false ? `l${round}` : 'n'} className={`relative text-7xl sm:text-8xl font-black tabular-nums transition-colors duration-300 ${win === null ? 'text-white og-glow-brand' : win ? 'text-win og-glow-win' : 'text-red-500 og-glow-loss og-shake'}`}>
              {shown.toFixed(2)}x
            </div>
          </div>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-ink-950/70 px-4 py-1.5 text-sm font-semibold text-ink-400 ring-1 ring-white/5">
            Target <span className="font-black text-brand tabular-nums">{valid ? `${target.toFixed(2)}x` : '—'}</span>
          </div>
        </div>
        {/* altitude meter with rocket */}
        <div className="justify-self-end relative h-[260px] w-14 sm:w-16">
          <div className="absolute left-1/2 -translate-x-1/2 inset-y-0 w-1.5 rounded-full bg-ink-950 ring-1 ring-white/5" />
          <div className="absolute left-1/2 -translate-x-1/2 w-6 border-t-2 border-dashed border-brand/70" style={{ bottom: `${(1 / 1.15) * 100}%` }} />
          <div className="absolute left-1/2 -translate-x-1/2 transition-[bottom] duration-75" style={{ bottom: `calc(${(alt / 1.15) * 100}% - 36px)` }}>
            <RocketArt flame={flying} className={`w-9 sm:w-10 h-auto drop-shadow-[0_8px_10px_rgba(0,0,0,.5)] ${win === false ? 'opacity-60 grayscale' : ''}`} />
          </div>
        </div>
      </div>
    </GameLayout>
  );
};

// ==========================================
// COIN FLIP — 50/50, pays 1.98x
// ==========================================
export const CoinFlipGame: React.FC = () => {
  const g = useOriginal('coinflip');
  const [bet, setBet] = useState(1);
  const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [rot, setRot] = useState(0);
  const [flips, setFlips] = useState(0);
  const [outcome, setOutcome] = useState<{ side: 'heads' | 'tails'; win: boolean } | null>(null);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);

  const play = async () => {
    g.setBusy(true); setLast(null); setOutcome(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ outcome: 'heads' | 'tails' }>>('play', { betAmount: bet, params: { side } });
    if (d) {
      g.hold(d.balance, d.payout);
      setFlips(f => f + 1);
      // Spin at least 6 full turns and land on the right face
      setRot(r => Math.ceil(r / 360) * 360 + 2160 + (d.result.outcome === 'tails' ? 180 : 0));
      await sleep(1500);
      setOutcome({ side: d.result.outcome, win: d.win });
      if (!d.win) audio.playChickenZap();
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: d.result.outcome === 'heads' ? 'H' : 'T', win: d.win }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  const face = 'absolute inset-0 rounded-full [backface-visibility:hidden]';
  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={g.busy} />
      <div>
        <Label>Pick a side</Label>
        <div className="grid grid-cols-2 gap-2">
          {(['heads', 'tails'] as const).map(v => (
            <button key={v} onClick={() => setSide(v)} disabled={g.busy} aria-pressed={side === v}
              className={`flex items-center gap-2 rounded-lg p-2 text-sm font-extrabold capitalize transition-all disabled:opacity-50 ${side === v ? 'bg-ink-700 text-white ring-2 ring-brand/70 shadow-[0_0_18px_rgba(250,204,21,.18)]' : 'bg-ink-950/70 text-ink-300 ring-1 ring-white/5 hover:text-white'}`}>
              <CoinFace side={v} className="w-8 h-8 drop-shadow" />{v}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Stat label="Payout" value="1.98x" />
        <Stat label="Profit" value={money(bet * 0.98)} accent />
      </div>
      <PlayButton onClick={play} busy={g.busy} disabled={g.busy || bet > g.balance}>{g.busy ? 'Flipping…' : 'Flip Coin'}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <ResultBanner result={last} />
      <div className="flex-1 flex flex-col items-center justify-center gap-6">
        <div className="relative grid place-items-center pt-16">
          <div key={`t${flips}`} className={flips ? 'animate-[og-toss_1.5s_cubic-bezier(.3,.7,.4,1)]' : ''}>
            <div className="[perspective:900px]">
              <div
                className="relative w-44 h-44 sm:w-52 sm:h-52 [transform-style:preserve-3d] transition-transform duration-[1500ms] ease-[cubic-bezier(.2,.75,.25,1)]"
                style={{ transform: `rotateY(${rot}deg)` }}
              >
                {/* coin edge thickness */}
                {[-3, -1.5, 0, 1.5, 3].map(z => <div key={z} className="absolute inset-0 rounded-full bg-gradient-to-b from-amber-600 to-amber-900" style={{ transform: `translateZ(${z}px)` }} />)}
                <div className={face} style={{ transform: 'translateZ(4px)' }}><CoinFace side="heads" className="w-full h-full" /></div>
                <div className={face} style={{ transform: 'rotateY(180deg) translateZ(4px)' }}><CoinFace side="tails" className="w-full h-full" /></div>
              </div>
            </div>
          </div>
          <div key={`s${flips}`} className={`mt-4 h-4 w-36 rounded-[50%] bg-black/50 blur-md ${flips ? 'animate-[og-shadow_1.5s_cubic-bezier(.3,.7,.4,1)]' : ''}`} />
        </div>
        <div className={`h-6 text-sm font-black uppercase tracking-[0.25em] transition-opacity ${outcome ? 'opacity-100' : 'opacity-0'} ${outcome?.win ? 'text-win og-glow-win' : 'text-red-400'}`}>
          {outcome ? `${outcome.side} · ${outcome.win ? 'you win' : 'you lose'}` : '·'}
        </div>
      </div>
    </GameLayout>
  );
};

// ==========================================
// WHEEL — spin for a multiplier segment
// ==========================================
type Risk = 'low' | 'medium' | 'high';
const WHEEL_COLORS: Record<string, string> = {
  '0': '#334155', '1.2': '#94a3b8', '1.5': '#22c55e', '1.9': '#e2e8f0', '2': '#facc15', '3': '#a855f7', '29.7': '#ef4444'
};
const wheelColor = (m: number) => WHEEL_COLORS[String(m)] ?? '#38bdf8';

export const WheelGame: React.FC = () => {
  const g = useOriginal('wheel');
  const cfg = useOriginalsConfig();
  const [bet, setBet] = useState(1);
  const [risk, setRisk] = useState<Risk>('medium');
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [hit, setHit] = useState<number | null>(null);
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);
  const [hist, setHist] = useState<{ label: string; win: boolean }[]>([]);
  const [fair, setFair] = useState<Fairness | null>(null);

  const segs = cfg?.wheel[risk] ?? [];
  const n = segs.length || 1;
  const seg = 360 / n;

  const play = async () => {
    g.setBusy(true); setLast(null); setHit(null);
    audio.playBet();
    const d = await g.request<PlayResponse<{ index: number }>>('play', { betAmount: bet, params: { risk } });
    if (d) {
      g.hold(d.balance, d.payout);
      const jitter = (Math.random() - 0.5) * seg * 0.7;
      setSpinning(true);
      setRot(r => {
        const target = 360 - (d.result.index + 0.5) * seg + jitter; // segment centre under the top pointer
        return Math.ceil(r / 360) * 360 + 360 * 5 + ((target % 360) + 360) % 360;
      });
      await sleep(3600);
      setSpinning(false);
      setHit(d.result.index);
      if (!d.win) audio.playChickenZap();
      setLast({ multiplier: d.multiplier, payout: d.payout });
      setHist(h => [{ label: `${d.multiplier}x`, win: d.win }, ...h]);
      setFair(d.fairness);
      g.reveal(d.payout, d.multiplier, d.stake);
    }
    g.setBusy(false);
  };

  const R = 140, r0 = 96;
  const pt = (rad: number, deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return [160 + rad * Math.cos(a), 160 + rad * Math.sin(a)]; };
  const arc = (i: number) => {
    const a0 = i * seg, a1 = (i + 1) * seg;
    const large = seg > 180 ? 1 : 0;
    const [x0, y0] = pt(R, a0), [x1, y1] = pt(R, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
    return `M ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`;
  };
  const legend = Array.from(new Set(segs)).sort((a, b) => a - b);
  const bulbs = 24;

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={g.busy} />
      <div>
        <Label>Risk</Label>
        <Segmented value={risk} onChange={r => { setRisk(r); setHit(null); }} disabled={g.busy}
          options={(['low', 'medium', 'high'] as Risk[]).map(v => ({ value: v, label: v }))} />
      </div>
      <Stat label="Segments" value={segs.length || '—'} />
      <PlayButton onClick={play} busy={g.busy} disabled={g.busy || !cfg || bet > g.balance}>{g.busy ? 'Spinning…' : 'Spin'}</PlayButton>
      <FairnessLine fairness={fair} />
    </>}>
      <div className="p-4"><History items={hist} /></div>
      <ResultBanner result={last} />
      <div className="flex-1 grid place-items-center px-4">
        <div className="relative w-full max-w-[360px] aspect-square">
          <div className="absolute inset-[6%] rounded-full bg-brand/10 blur-2xl" />
          {/* fixed rim with lights */}
          <svg viewBox="0 0 320 320" className="absolute inset-0 w-full h-full">
            <defs>
              <linearGradient id="wh-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fde68a" /><stop offset=".5" stopColor="#b45309" /><stop offset="1" stopColor="#fbbf24" /></linearGradient>
            </defs>
            <circle cx="160" cy="160" r="158" fill="url(#wh-rim)" />
            <circle cx="160" cy="160" r="150" fill="#0a1119" />
            {Array.from({ length: bulbs }, (_, i) => {
              const [x, y] = pt(154, (i * 360) / bulbs);
              return <circle key={i} cx={x} cy={y} r="3.2" fill="#fff7c2" className={spinning ? 'animate-[og-bulb_.5s_ease-in-out_infinite]' : ''} style={{ animationDelay: `${(i % 2) * 0.25}s`, filter: 'drop-shadow(0 0 3px #fde047)' }} />;
            })}
          </svg>
          {/* spinning disc */}
          <svg viewBox="0 0 320 320" className="absolute inset-0 w-full h-full transition-transform duration-[3600ms] ease-[cubic-bezier(.12,.7,.12,1)]" style={{ transform: `rotate(${rot}deg)` }}>
            <defs>
              <radialGradient id="wh-shine" cx=".5" cy=".5" r=".5"><stop offset=".68" stopColor="#000" stopOpacity=".35" /><stop offset=".85" stopColor="#fff" stopOpacity=".12" /><stop offset="1" stopColor="#000" stopOpacity=".3" /></radialGradient>
            </defs>
            {segs.map((m, i) => (
              <path key={i} d={arc(i)} fill={wheelColor(m)} stroke="#0a1119" strokeWidth={n > 20 ? 1.2 : 2}
                opacity={hit === null || hit === i ? 1 : 0.3} className="transition-opacity duration-300" />
            ))}
            <circle cx="160" cy="160" r={R} fill="url(#wh-shine)" pointerEvents="none" />
          </svg>
          {/* hub */}
          <div className="absolute inset-[29%] rounded-full grid place-items-center bg-[radial-gradient(circle_at_35%_30%,#2a4256,#0a1119_70%)] ring-4 ring-amber-500/70 shadow-[inset_0_4px_14px_rgba(0,0,0,.7),0_0_24px_rgba(0,0,0,.6)]">
            <div className="text-center">
              <div key={hit ?? 'r'} className={`text-3xl sm:text-4xl font-black tabular-nums animate-[og-pop_.35s_ease-out] ${hit !== null ? (segs[hit] > 0 ? 'text-win og-glow-win' : 'text-red-400') : 'text-white'}`}>{hit !== null ? `${segs[hit]}x` : risk.toUpperCase()}</div>
              {hit === null && <div className="text-[11px] font-bold text-ink-400 mt-1">{segs.length} segments</div>}
            </div>
          </div>
          {/* pointer */}
          <svg viewBox="0 0 40 52" className={`absolute left-1/2 -top-3 -translate-x-1/2 w-9 drop-shadow-[0_4px_6px_rgba(0,0,0,.6)] origin-top ${spinning ? 'animate-[og-shake_.25s_linear_infinite]' : ''}`}>
            <defs><linearGradient id="wh-ptr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fde047" /><stop offset=".5" stopColor="#fff7c2" /><stop offset="1" stopColor="#ca8a04" /></linearGradient></defs>
            <path d="M20 50 L4 14 A16 16 0 1 1 36 14 Z" fill="url(#wh-ptr)" stroke="#713f12" strokeWidth="2" />
            <circle cx="20" cy="16" r="5" fill="#0a1119" />
          </svg>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2 p-4">
        {legend.map(m => (
          <span key={m} className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-extrabold tabular-nums ring-1 transition-all ${hit !== null && segs[hit] === m ? 'bg-ink-700 text-white ring-brand/70 scale-105' : 'bg-ink-950/70 text-ink-200 ring-white/5'}`}>
            <span className="w-3 h-3 rounded-full shadow-[inset_0_-2px_0_rgba(0,0,0,.3)]" style={{ background: wheelColor(m) }} />{m.toFixed(2)}x
          </span>
        ))}
      </div>
    </GameLayout>
  );
};
