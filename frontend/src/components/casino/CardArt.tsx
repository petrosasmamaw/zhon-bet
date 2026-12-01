import React from 'react';
import { BombArt, CardBack, ChipArt, CoinFace, DieArt, GemArt, RocketArt, SkullArt, SuitIcon } from '../originals/art.js';
import { Hen } from '../ChickenRoadGame.js';

// Realistic per-game artwork for the lobby cards (SkyJet keeps its own icon).
const ART = 'relative w-20 h-20 sm:w-24 sm:h-24 drop-shadow-[0_10px_14px_rgba(0,0,0,.45)] transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3';

const WHEEL = ['#ef4444', '#facc15', '#22c55e', '#a855f7', '#38bdf8', '#e2e8f0', '#ef4444', '#22c55e'];
const slice = (i: number) => {
  const a0 = ((i * 45 - 90) * Math.PI) / 180, a1 = (((i + 1) * 45 - 90) * Math.PI) / 180;
  return `M48 48 L${48 + 38 * Math.cos(a0)} ${48 + 38 * Math.sin(a0)} A38 38 0 0 1 ${48 + 38 * Math.cos(a1)} ${48 + 38 * Math.sin(a1)} Z`;
};

const CARD_ART: Record<string, () => React.ReactNode> = {
  chicken: () => <Hen className={ART} />,
  dice: () => (
    <div className={`${ART} flex items-end`}>
      <DieArt face={5} side={3} top={1} className="w-[70%] h-[70%]" />
      <DieArt face={2} side={6} top={4} tint="#fef3c7" className="-ml-5 w-[48%] h-[48%]" />
    </div>
  ),
  limbo: () => <div className={`${ART} grid place-items-center`}><RocketArt className="h-full w-auto animate-[og-float_3s_ease-in-out_infinite]" /></div>,
  mines: () => (
    <div className={ART}>
      <GemArt tone="green" className="absolute left-0 top-1 w-[62%] h-[62%]" />
      <BombArt className="absolute right-0 bottom-0 w-[62%] h-[62%]" />
    </div>
  ),
  plinko: () => (
    <svg viewBox="0 0 96 96" className={ART}>
      <defs><radialGradient id="lc-ball" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#fffbe6" /><stop offset=".45" stopColor="#facc15" /><stop offset="1" stopColor="#b45309" /></radialGradient></defs>
      {[0, 1, 2, 3].map(r => Array.from({ length: r + 2 }, (_, j) => <circle key={`${r}-${j}`} cx={48 + (j - (r + 1) / 2) * 18} cy={30 + r * 16} r="3.4" fill="#f8fafc" />))}
      <circle cx="57" cy="14" r="9" fill="url(#lc-ball)" />
    </svg>
  ),
  wheel: () => (
    <svg viewBox="0 0 96 96" className={`${ART} group-hover:!rotate-45`}>
      <circle cx="48" cy="48" r="46" fill="#fbbf24" />
      <circle cx="48" cy="48" r="41" fill="#0a1119" />
      {WHEEL.map((c, i) => <path key={i} d={slice(i)} fill={c} stroke="#0a1119" strokeWidth="1.5" />)}
      <circle cx="48" cy="48" r="12" fill="#1f3344" stroke="#fbbf24" strokeWidth="3" />
    </svg>
  ),
  roulette: () => (
    <div className={ART}>
      <ChipArt value={100} className="absolute left-0 bottom-0 w-[62%] h-[62%]" />
      <ChipArt value={1} className="absolute right-0 top-0 w-[58%] h-[58%]" />
      <ChipArt value={10} className="absolute right-1 bottom-2 w-[46%] h-[46%]" />
    </div>
  ),
  keno: () => (
    <div className={`${ART} grid grid-cols-3 gap-1 p-1`}>
      {[7, 0, 22, 0, 14, 0, 31, 0, 9].map((n, i) => n
        ? <span key={i} className="rounded-md bg-gradient-to-b from-fuchsia-400 to-fuchsia-700 grid place-items-center text-[11px] font-black text-white shadow-[inset_0_1px_0_rgba(255,255,255,.35)]">{n}</span>
        : <GemArt key={i} tone="green" className="w-full h-full" />)}
    </div>
  ),
  tower: () => (
    <div className={ART}>
      <GemArt tone="blue" className="absolute left-0 top-0 w-[60%] h-[60%]" />
      <SkullArt className="absolute right-0 bottom-0 w-[58%] h-[58%]" />
    </div>
  ),
  hilo: () => (
    <div className={ART}>
      <CardBack className="absolute left-1 top-1 w-[55%] h-[80%] -rotate-12 rounded-lg" />
      <div className="absolute right-1 bottom-0 w-[55%] h-[80%] rotate-6 rounded-lg bg-white grid place-items-center text-red-600 shadow-lg">
        <span className="absolute top-1 left-1.5 text-xs font-black">A</span>
        <SuitIcon suit="hearts" className="w-1/2 h-1/2" />
      </div>
    </div>
  ),
  coinflip: () => (
    <div className={ART}>
      <CoinFace side="tails" className="absolute right-0 top-0 w-[62%] h-[62%]" />
      <CoinFace side="heads" className="absolute left-0 bottom-0 w-[70%] h-[70%]" />
    </div>
  )
};

export const gameCardArt = (id: string) => CARD_ART[id]?.() ?? null;
