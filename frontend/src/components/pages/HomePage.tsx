import React, { useMemo } from 'react';
import { ChevronRight, Gem, Trophy, Zap, Users, TrendingUp } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';
import { BallIcon } from '../ui/Glyph.js';
import { useSports } from '../../context/SportsContext.js';
import { GAMES, GameCard } from '../casino/games.js';
import { LeagueBlock, MatchListSkeleton } from './SportsPage.js';
import { AnnouncementBanner } from '../AnnouncementBanner.js';

const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; action?: { label: string; on: () => void } }> = ({ icon, title, action }) => (
  <div className="flex items-center gap-2 mb-3">
    <span className="text-ink-400">{icon}</span>
    <h2 className="text-base font-bold text-white">{title}</h2>
    {action && (
      <button onClick={action.on} className="ml-auto flex items-center gap-0.5 text-sm font-semibold text-ink-400 hover:text-white">
        {action.label} <ChevronRight className="w-4 h-4" />
      </button>
    )}
  </div>
);

export const HomePage: React.FC = () => {
  const { user, setActiveTab, stats } = useWallet();
  const { matches, loading, leagues } = useSports();

  const topMatches = useMemo(() => matches.filter(m => m.bettable).slice(0, 6), [matches]);

  return (
    <div className="space-y-8 pt-2 sm:pt-4">
      {/* Promotions (managed in Admin → Announcements) */}
      <AnnouncementBanner />

      {/* Hero */}
      <section className="grid gap-4 md:grid-cols-[1.1fr_1fr_1fr]">
        <div className="rounded-xl bg-ink-800 p-6 flex flex-col justify-center">
          <p className="text-sm text-ink-400">Welcome back</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1 truncate">{user?.username ?? 'Player'}</h1>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-md bg-ink-850 p-2.5">
              <div className="text-ink-400 flex items-center gap-1"><Users className="w-3 h-3" /> Online</div>
              <div className="font-bold text-white text-sm mt-0.5">{stats.onlinePlayers.toLocaleString()}</div>
            </div>
            <div className="rounded-md bg-ink-850 p-2.5">
              <div className="text-ink-400 flex items-center gap-1"><TrendingUp className="w-3 h-3" /> Top multi</div>
              <div className="font-bold text-brand text-sm mt-0.5">{stats.biggestMultiplier.toFixed(2)}x</div>
            </div>
          </div>
        </div>
        <button
          onClick={() => setActiveTab('casino')}
          className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-600 p-6 text-left min-h-[160px]"
        >
          <Gem className="absolute -right-4 -bottom-4 w-36 h-36 text-white/15 group-hover:scale-110 transition-transform" />
          <p className="text-xs font-bold uppercase tracking-widest text-white/80">Casino</p>
          <h2 className="text-xl font-extrabold text-white mt-1">Play Originals</h2>
          <p className="text-sm text-white/85 mt-1 max-w-[220px]">Provably fair crash & hazard games with instant payouts.</p>
          <span className="inline-flex mt-4 px-4 py-2 rounded-md bg-white/20 group-hover:bg-white/30 text-sm font-bold text-white">Go to Casino</span>
        </button>
        <button
          onClick={() => setActiveTab('sports')}
          className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 p-6 text-left min-h-[160px]"
        >
          <Trophy className="absolute -right-4 -bottom-4 w-36 h-36 text-white/15 group-hover:scale-110 transition-transform" />
          <p className="text-xs font-bold uppercase tracking-widest text-white/80">Sports</p>
          <h2 className="text-xl font-extrabold text-white mt-1">Bet on Football</h2>
          <p className="text-sm text-white/85 mt-1 max-w-[220px]">{leagues.length || 6} top leagues, real fixtures, singles & multis.</p>
          <span className="inline-flex mt-4 px-4 py-2 rounded-md bg-white/20 group-hover:bg-white/30 text-sm font-bold text-white">Go to Sportsbook</span>
        </button>
      </section>

      {/* Originals */}
      <section>
        <SectionTitle icon={<Zap className="w-4 h-4" />} title="Zhon Originals" action={{ label: 'View all', on: () => setActiveTab('casino') }} />
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 gap-3">
          {GAMES.map((g, i) => (
            <GameCard key={g.id} game={g} players={Math.round(stats.onlinePlayers * (i === 0 ? 0.62 : 0.38))} onPlay={() => setActiveTab(g.id)} />
          ))}
        </div>
      </section>

      {/* Top matches */}
      <section>
        <SectionTitle icon={<BallIcon className="w-5 h-5" />} title="Top Football Matches" action={{ label: 'All matches', on: () => setActiveTab('sports') }} />
        {loading ? (
          <MatchListSkeleton rows={3} />
        ) : topMatches.length > 0 ? (
          <LeagueBlock title="Next kick-offs" flag="ball" matches={topMatches} />
        ) : (
          <div className="rounded-lg bg-ink-800 p-6 text-center text-sm text-ink-400">No upcoming matches available right now.</div>
        )}
      </section>
    </div>
  );
};
