import React from 'react';
import { Plane, Bird, Users, Dices, TrendingUp, Coins, Disc3, CircleDot, Triangle, LayoutGrid, Bomb, Castle, Spade } from 'lucide-react';
import type { AppView } from '../../context/WalletContext.js';
import { gameCardArt } from './CardArt.js';

export type GameCategory = 'Crash' | 'Instant' | 'Table' | 'Adventure';
export const CATEGORIES: GameCategory[] = ['Crash', 'Instant', 'Table', 'Adventure'];

export interface GameInfo {
  id: Exclude<AppView, 'home' | 'casino' | 'sports' | 'admin' | 'agent' | 'free-games' | `openplay-${string}`>;
  name: string;
  tagline: string;
  category: GameCategory;
  tag?: 'NEW' | 'HOT';
  weight: number; // share of online players shown on the card
  rtp: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const GAMES: GameInfo[] = [
  {
    id: 'jetx',
    name: 'SkyJet',
    tagline: 'Multiplayer crash',
    category: 'Crash',
    tag: 'HOT',
    weight: 0.24,
    rtp: '97%',
    gradient: 'from-orange-500 via-rose-600 to-fuchsia-800',
    icon: Plane
  },
  {
    id: 'chicken',
    name: 'Chicken Road',
    tagline: 'Cross the hazard lanes',
    category: 'Adventure',
    weight: 0.12,
    rtp: '98%',
    gradient: 'from-lime-400 via-emerald-600 to-teal-800',
    icon: Bird
  },
  {
    id: 'dice',
    name: 'Dice',
    tagline: 'Roll over or under',
    category: 'Instant',
    tag: 'NEW',
    weight: 0.1,
    rtp: '99%',
    gradient: 'from-sky-400 via-blue-600 to-indigo-900',
    icon: Dices
  },
  {
    id: 'limbo',
    name: 'Limbo',
    tagline: 'Aim for the multiplier',
    category: 'Instant',
    tag: 'NEW',
    weight: 0.07,
    rtp: '99%',
    gradient: 'from-violet-400 via-purple-600 to-indigo-950',
    icon: TrendingUp
  },
  {
    id: 'mines',
    name: 'Mines',
    tagline: 'Find gems, dodge bombs',
    category: 'Adventure',
    tag: 'HOT',
    weight: 0.11,
    rtp: '99%',
    gradient: 'from-emerald-400 via-green-600 to-emerald-950',
    icon: Bomb
  },
  {
    id: 'plinko',
    name: 'Peg Drop',
    tagline: 'Drop the ball, hit the edges',
    category: 'Instant',
    tag: 'HOT',
    weight: 0.09,
    rtp: '99%',
    gradient: 'from-pink-400 via-rose-600 to-red-900',
    icon: Triangle
  },
  {
    id: 'wheel',
    name: 'Wheel',
    tagline: 'Spin for a multiplier',
    category: 'Instant',
    tag: 'NEW',
    weight: 0.05,
    rtp: '99%',
    gradient: 'from-amber-300 via-orange-500 to-red-800',
    icon: Disc3
  },
  {
    id: 'roulette',
    name: 'Roulette',
    tagline: 'European single zero',
    category: 'Table',
    tag: 'NEW',
    weight: 0.06,
    rtp: '99%',
    gradient: 'from-red-500 via-rose-700 to-zinc-950',
    icon: CircleDot
  },
  {
    id: 'keno',
    name: 'Keno',
    tagline: 'Pick numbers, match the draw',
    category: 'Instant',
    tag: 'NEW',
    weight: 0.04,
    rtp: '99%',
    gradient: 'from-fuchsia-400 via-purple-600 to-violet-950',
    icon: LayoutGrid
  },
  {
    id: 'tower',
    name: 'Tower',
    tagline: 'Climb nine floors',
    category: 'Adventure',
    tag: 'NEW',
    weight: 0.05,
    rtp: '99%',
    gradient: 'from-cyan-300 via-teal-600 to-slate-900',
    icon: Castle
  },
  {
    id: 'hilo',
    name: 'Hi-Lo',
    tagline: 'Higher or lower card',
    category: 'Table',
    tag: 'NEW',
    weight: 0.04,
    rtp: '99%',
    gradient: 'from-indigo-400 via-blue-700 to-slate-950',
    icon: Spade
  },
  {
    id: 'coinflip',
    name: 'Coin Flip',
    tagline: 'Heads or tails, 1.98x',
    category: 'Instant',
    tag: 'NEW',
    weight: 0.03,
    rtp: '99%',
    gradient: 'from-yellow-300 via-amber-500 to-yellow-800',
    icon: Coins
  }
];

export const GameCard: React.FC<{
  game: GameInfo;
  players?: number;
  onPlay: () => void;
}> = ({ game, players, onPlay }) => {
  const Icon = game.icon;
  return (
    <button
      onClick={onPlay}
      className="group relative w-full text-left rounded-xl overflow-hidden ring-1 ring-white/10 shadow-[0_8px_20px_rgba(0,0,0,.35)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_14px_30px_rgba(0,0,0,.5)] hover:ring-brand/40 focus-visible:outline-2 focus-visible:outline-brand"
      aria-label={`Play ${game.name}`}
    >
      <div className={`relative aspect-[3/4] bg-gradient-to-br ${game.gradient} flex flex-col items-center justify-center p-3`}>
        <div className="absolute inset-0 opacity-25 bg-[radial-gradient(circle_at_30%_20%,white,transparent_55%)]" />
        <div className="absolute inset-0 opacity-[0.12] bg-[repeating-linear-gradient(135deg,white_0_2px,transparent_2px_14px)]" />
        {game.tag && (
          <span className={`absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider ${game.tag === 'HOT' ? 'bg-red-500 text-white' : 'bg-brand text-ink-950'}`}>
            {game.tag}
          </span>
        )}
        {gameCardArt(game.id) ?? <Icon className="relative w-14 h-14 sm:w-16 sm:h-16 text-white drop-shadow-[0_6px_12px_rgba(0,0,0,0.35)] transition-transform group-hover:scale-110" />}
        <span className="relative mt-3 text-lg sm:text-xl font-extrabold text-white text-center leading-tight drop-shadow">
          {game.name.toUpperCase()}
        </span>
        <span className="relative mt-auto text-[10px] font-bold tracking-widest text-white/80 uppercase">
          Zhon Originals
        </span>
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
      </div>
      {players !== undefined && (
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-400">
          <span className="w-1.5 h-1.5 rounded-full bg-win" />
          <Users className="w-3 h-3" />
          <span className="font-semibold text-ink-300">{players.toLocaleString()}</span> playing
        </div>
      )}
    </button>
  );
};
