import React, { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, Star, CalendarDays } from 'lucide-react';
import { BallIcon, LeagueIcon } from '../ui/Glyph.js';
import { useSports, inLeague, TOP5_ID } from '../../context/SportsContext.js';
import { MatchRow, formatKickoff } from '../sports/MatchRow.js';
import { MatchDetail } from '../sports/MatchDetail.js';
import type { FootballMatch } from '../../types.js';

type Filter = 'upcoming' | 'live' | 'results';

export const MatchListSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="rounded-lg bg-ink-800 overflow-hidden">
    <div className="h-11 bg-ink-850" />
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-4 px-4 py-4 border-t border-ink-700">
        <div className="flex-1 space-y-2">
          <div className="skeleton h-3 w-24 rounded" />
          <div className="skeleton h-4 w-40 rounded" />
          <div className="skeleton h-4 w-36 rounded" />
        </div>
        <div className="hidden md:grid grid-cols-3 gap-1.5 w-[330px]">
          {[0, 1, 2].map(j => <div key={j} className="skeleton h-9 rounded" />)}
        </div>
      </div>
    ))}
  </div>
);

export const LeagueBlock: React.FC<{ title: string; flag: string; badge?: string; matches: FootballMatch[] }> = ({ title, flag, badge, matches }) => (
  <section className="rounded-lg bg-ink-800 overflow-hidden">
    <header className="flex items-center gap-2 px-4 h-11 bg-ink-850">
      {badge ? <img src={badge} alt="" className="w-5 h-5 object-contain" /> : (flag === 'ball' ? <BallIcon className="w-4 h-4 text-ink-300" /> : <LeagueIcon className="w-4 h-4 text-ink-300" />)}
      <h3 className="text-sm font-bold text-white truncate">{title}</h3>
      <div className="ml-auto hidden md:grid grid-cols-3 gap-1.5 w-[330px] mr-[118px] text-center text-[11px] font-bold text-ink-400">
        <span>1</span><span>X</span><span>2</span>
      </div>
    </header>
    {matches.map(m => <MatchRow key={m.id} match={m} showLeague={flag === 'ball'} />)}
  </section>
);

export const SportsPage: React.FC = () => {
  const { leagues, matches, loading, error, lastUpdated, selectedLeague, setSelectedLeague, openMatchId } = useSports();
  const [filter, setFilter] = useState<Filter>('upcoming');

  const filtered = useMemo(() => matches.filter(m => {
    if (!inLeague(m.leagueId, selectedLeague)) return false;
    if (filter === 'live') return m.status === 'live';
    if (filter === 'results') return m.status === 'finished';
    return m.status === 'upcoming' || m.status === 'postponed';
  }), [matches, selectedLeague, filter]);

  // One list for every league, ordered by kick-off (results: most recent first), split by day
  const byDay = useMemo(() => {
    const sorted = [...filtered].sort((a, b) =>
      filter === 'results' ? b.kickoff.localeCompare(a.kickoff) : a.kickoff.localeCompare(b.kickoff));
    const map = new Map<string, FootballMatch[]>();
    for (const m of sorted) {
      const day = formatKickoff(m.kickoff).day;
      map.set(day, [...(map.get(day) || []), m]);
    }
    return Array.from(map.entries());
  }, [filtered, filter]);

  const counts = {
    upcoming: matches.filter(m => inLeague(m.leagueId, selectedLeague) && (m.status === 'upcoming' || m.status === 'postponed')).length,
    live: matches.filter(m => inLeague(m.leagueId, selectedLeague) && m.status === 'live').length,
    results: matches.filter(m => inLeague(m.leagueId, selectedLeague) && m.status === 'finished').length
  };

  if (openMatchId) return <MatchDetail key={openMatchId} matchId={openMatchId} />;

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-600 px-6 py-7 sm:py-9">
        <BallIcon className="absolute -right-6 -bottom-10 w-[170px] h-[170px] text-white opacity-15 pointer-events-none" />
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-100/80">Sportsbook</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-white">Football</h1>
        <p className="mt-1 text-sm text-emerald-50/90 max-w-md">Real fixtures from every top competition. Pick your odds, build a multi, and bets settle automatically at full time.</p>
      </div>

      {/* League chips */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
        {[{ id: '', name: 'All leagues', flag: 'ball' }, { id: TOP5_ID, name: 'Top 5 Leagues', flag: 'top' }, ...leagues].map(l => (
          <button
            key={l.id || 'all'}
            onClick={() => setSelectedLeague(l.id)}
            className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-colors ${
              selectedLeague === l.id ? 'bg-ink-600 text-white' : 'bg-ink-800 text-ink-300 hover:text-white hover:bg-ink-700'
            }`}
          >
            {l.id === TOP5_ID ? <Star className="w-4 h-4" /> : l.id ? <LeagueIcon className="w-4 h-4" /> : <BallIcon className="w-4 h-4" />}{l.name}
          </button>
        ))}
      </div>

      {/* Status tabs */}
      <div className="flex items-center gap-2">
        <div className="flex p-1 rounded-full bg-ink-950">
          {(['upcoming', 'live', 'results'] as Filter[]).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold capitalize transition-colors ${
                filter === f ? 'bg-ink-600 text-white' : 'text-ink-400 hover:text-white'
              }`}
            >
              {f === 'live' && <span className={`w-1.5 h-1.5 rounded-full ${counts.live ? 'bg-red-500' : 'bg-ink-500'}`} />}
              {f}
              <span className="text-xs text-ink-400">{counts[f]}</span>
            </button>
          ))}
        </div>
        {lastUpdated > 0 && (
          <span className="ml-auto hidden sm:flex items-center gap-1 text-xs text-ink-400">
            <RefreshCw className="w-3 h-3" /> Updated {new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-400">Loading fixtures from football-data.org…</p>
          <MatchListSkeleton />
          <MatchListSkeleton rows={3} />
        </div>
      ) : error && matches.length === 0 ? (
        <div className="rounded-lg bg-ink-800 p-8 text-center">
          <AlertTriangle className="w-10 h-10 mx-auto text-amber-400" />
          <p className="mt-3 font-bold text-white">Fixtures unavailable</p>
          <p className="text-sm text-ink-400 mt-1">{error}</p>
        </div>
      ) : byDay.length === 0 ? (
        <div className="rounded-lg bg-ink-800 p-10 text-center text-ink-400">
          <p className="font-semibold text-ink-300">
            {filter === 'live' ? 'No live matches right now' : filter === 'results' ? 'No results in the current round yet' : 'No upcoming matches'}
          </p>
          <p className="text-sm mt-1">Try another league or tab.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {byDay.map(([day, ms]) => (
            <section key={day} className="rounded-lg bg-ink-800 overflow-hidden">
              <header className="flex items-center gap-2 px-4 h-11 bg-ink-850">
                <CalendarDays className="w-4 h-4 text-ink-300" />
                <h3 className="text-sm font-bold text-white">{day}</h3>
                <span className="text-xs text-ink-400">{ms.length} {ms.length === 1 ? 'match' : 'matches'}</span>
                <div className="ml-auto hidden md:grid grid-cols-3 gap-1.5 w-[330px] mr-[118px] text-center text-[11px] font-bold text-ink-400">
                  <span>1</span><span>X</span><span>2</span>
                </div>
              </header>
              {ms.map(m => <MatchRow key={m.id} match={m} showLeague />)}
            </section>
          ))}
          <p className="text-center text-xs text-ink-500">Fixtures & results: football-data.org · Odds are generated for this demo</p>
        </div>
      )}
    </div>
  );
};
