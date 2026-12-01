import React, { useState } from 'react';
import { Search, ChevronRight, Check, Sparkles, Dices, Bomb, Triangle, Disc3, Coins, Spade, Construction, LogIn } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';
import { GAMES, GameCard, CATEGORIES, type GameInfo, type GameCategory } from '../casino/games.js';
import { JetXGame } from '../JetXGame.js';
import { ChickenRoadGame } from '../ChickenRoadGame.js';
import { DiceGame, LimboGame, CoinFlipGame, WheelGame } from '../originals/InstantGames.js';
import { RouletteGame, PegDropGame, KenoGame } from '../originals/BoardGames.js';
import { MinesGame, TowerGame, HiloGame } from '../originals/StepGames.js';

const COMPONENTS: Record<GameInfo['id'], React.FC> = {
  jetx: JetXGame, chicken: ChickenRoadGame, dice: DiceGame, limbo: LimboGame, coinflip: CoinFlipGame, wheel: WheelGame,
  roulette: RouletteGame, plinko: PegDropGame, keno: KenoGame, mines: MinesGame, tower: TowerGame, hilo: HiloGame
};

/** Promo banner for the new Originals. */
export const OriginalsBanner: React.FC<{ onPlay: (id: GameInfo['id']) => void }> = ({ onPlay }) => {
  const floaters = [
    { Icon: Dices, cls: 'right-[30%] top-6 w-14 h-14 rotate-12 text-sky-200', d: '0s' },
    { Icon: Bomb, cls: 'right-[18%] bottom-5 w-16 h-16 -rotate-12 text-emerald-200', d: '.6s' },
    { Icon: Triangle, cls: 'right-[6%] top-5 w-12 h-12 rotate-6 text-pink-200', d: '1.2s' },
    { Icon: Disc3, cls: 'right-[40%] bottom-4 w-10 h-10 text-amber-200', d: '.3s' },
    { Icon: Coins, cls: 'right-[4%] bottom-6 w-10 h-10 -rotate-6 text-yellow-200', d: '.9s' },
    { Icon: Spade, cls: 'right-[24%] top-[42%] w-9 h-9 rotate-[20deg] text-indigo-200', d: '1.5s' }
  ];
  return (
    <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-violet-700 via-fuchsia-600 to-amber-500 px-6 py-7 sm:py-9">
      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_80%_30%,white,transparent_45%)]" />
      <div className="hidden sm:block">
        {floaters.map(({ Icon, cls, d }, i) => (
          <Icon key={i} className={`absolute opacity-60 drop-shadow-lg animate-[og-float_4s_ease-in-out_infinite] ${cls}`} style={{ animationDelay: d }} />
        ))}
      </div>
      <div className="relative max-w-md">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-white">
          <Sparkles className="w-3.5 h-3.5 text-brand" /> 10 new Originals
        </span>
        <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-white leading-tight">Dice, Mines, Peg Drop, Roulette &amp; more</h1>
        <p className="mt-1 text-sm text-white/85">Instant results, 99% RTP and every round provably fair. Your balance updates the moment the round ends.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => onPlay('mines')} className="rounded-md bg-white px-5 py-2.5 text-sm font-extrabold text-ink-950 hover:bg-brand transition-colors">Play Mines</button>
          <button onClick={() => onPlay('plinko')} className="rounded-md bg-black/30 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-black/45 transition-colors">Try Peg Drop</button>
        </div>
      </div>
    </div>
  );
};

export const CasinoPage: React.FC = () => {
  const { setActiveTab, stats } = useWallet();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<GameCategory | 'All'>('All');
  const games = GAMES.filter(g => (cat === 'All' || g.category === cat) && g.name.toLowerCase().includes(q.trim().toLowerCase()));
  const open = (id: GameInfo['id']) => { setActiveTab(id); window.scrollTo({ top: 0 }); };

  return (
    <div className="space-y-5">
      <OriginalsBanner onPlay={open} />
      <label className="flex items-center gap-2 px-4 rounded-full bg-ink-950 border border-ink-700 focus-within:border-ink-500">
        <Search className="w-4 h-4 text-ink-400" />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search games"
          className="flex-1 bg-transparent py-3 text-sm text-white placeholder:text-ink-500 outline-none"
        />
      </label>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {(['All', ...CATEGORIES] as const).map(c => (
          <button
            key={c} onClick={() => setCat(c)}
            className={`shrink-0 px-4 py-2 rounded-full text-sm font-bold transition-colors ${cat === c ? 'bg-ink-600 text-white' : 'bg-ink-800 text-ink-300 hover:text-white hover:bg-ink-700'}`}
          >
            {c === 'All' ? 'All Originals' : c}
            <span className="ml-1.5 text-xs text-ink-400">{c === 'All' ? GAMES.length : GAMES.filter(g => g.category === c).length}</span>
          </button>
        ))}
      </div>
      {games.length ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 gap-3">
          {games.map(g => (
            <GameCard key={g.id} game={g} players={Math.round(stats.onlinePlayers * g.weight)} onPlay={() => open(g.id)} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-ink-400 py-10 text-center">No games match “{q}”.</p>
      )}
    </div>
  );
};

export const GamePage: React.FC<{ gameId: GameInfo['id'] }> = ({ gameId }) => {
  const { setActiveTab, stats, gamesStatus, user, setAuthMode } = useWallet();
  const limits = gamesStatus?.games[gameId];
  const closed = !!gamesStatus?.maintenance.enabled || limits?.enabled === false;
  const game = GAMES.find(g => g.id === gameId)!;
  const others = GAMES.filter(g => g.id !== gameId);
  const Game = COMPONENTS[gameId];

  return (
    <div className="space-y-5">
      <nav className="flex items-center gap-1 text-sm text-ink-400" aria-label="Breadcrumb">
        <button onClick={() => setActiveTab('home')} className="hover:text-white">Casino</button>
        <ChevronRight className="w-3.5 h-3.5" />
        <button onClick={() => setActiveTab('casino')} className="hover:text-white">Originals</button>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="font-semibold text-white">{game.name}</span>
      </nav>

      {closed ? (
        <div className="rounded-xl bg-ink-800 px-6 py-16 text-center">
          <Construction className="mx-auto w-12 h-12 text-brand" />
          <h2 className="mt-4 text-xl font-extrabold text-white">{game.name} is temporarily closed</h2>
          <p className="mt-1 text-sm text-ink-400">{gamesStatus?.maintenance.enabled ? gamesStatus.maintenance.message : 'This game is under maintenance. Please try another game.'}</p>
          <button onClick={() => setActiveTab('casino')} className="mt-5 rounded-md bg-brand px-5 py-2.5 text-sm font-extrabold text-ink-950 hover:bg-brand-hover">Browse games</button>
        </div>
      ) : (
        <>
          {!user && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-brand/30 bg-brand/10 px-4 py-3">
              <LogIn className="w-5 h-5 text-brand" />
              <span className="text-sm font-semibold text-white">Sign in or create an account to place real bets.</span>
              <div className="ml-auto flex gap-2">
                <button onClick={() => setAuthMode('login')} className="rounded-md bg-ink-700 px-4 py-2 text-xs font-bold text-white hover:bg-ink-600">Sign in</button>
                <button onClick={() => setAuthMode('register')} className="rounded-md bg-brand px-4 py-2 text-xs font-extrabold text-ink-950 hover:bg-brand-hover">Register</button>
              </div>
            </div>
          )}
          <Game key={gameId} />
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-ink-800 px-4 py-3 text-sm">
        <span className="font-bold text-white">{game.name}</span>
        <span className="text-ink-400">{game.tagline}</span>
        {limits && <span className="text-ink-400">Limits <b className="text-ink-300">${limits.minBet} – ${limits.maxBet.toLocaleString()}</b></span>}
        <span className="text-ink-400">RTP <b className="text-ink-300">{game.rtp}</b></span>
        <span className="text-ink-400">Provably fair <Check className="inline w-3.5 h-3.5 text-win" strokeWidth={3} /></span>
        <span className="text-ink-400">Top payout <b className="text-ink-300">${stats.biggestPayout.toLocaleString('en-US', { maximumFractionDigits: 0 })}</b></span>
      </div>

      <section>
        <h2 className="text-base font-bold text-white mb-3">More Originals</h2>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 gap-3">
          {others.map(g => <GameCard key={g.id} game={g} onPlay={() => { setActiveTab(g.id); window.scrollTo({ top: 0 }); }} />)}
        </div>
      </section>
    </div>
  );
};
