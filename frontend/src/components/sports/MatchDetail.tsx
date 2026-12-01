import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, AlertTriangle, Search } from 'lucide-react';
import { useSports } from '../../context/SportsContext.js';
import { OddsButton, TeamBadge, StatusTag, formatKickoff } from './MatchRow.js';
import type { FootballMatch, Market } from '../../types.js';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'main', label: 'Main' },
  { id: 'goals', label: 'Goals' },
  { id: 'handicap', label: 'Handicap' },
  { id: 'score', label: 'Score' },
  { id: 'halves', label: 'Halves' },
  { id: 'combos', label: 'Combos' }
] as const;
type TabId = typeof TABS[number]['id'];

/** Grid width that keeps selection labels readable for each market shape. */
function colsFor(m: Market) {
  const n = m.selections.length;
  if (m.key === 'cs') return 'grid-cols-3 sm:grid-cols-5';
  if (n === 2 || n === 4) return 'grid-cols-2';
  if (n === 3 || n === 6 || n === 9) return 'grid-cols-1 sm:grid-cols-3';
  return 'grid-cols-2 sm:grid-cols-4';
}

const MarketCard: React.FC<{ match: FootballMatch; market: Market }> = ({ match, market }) => {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-lg bg-ink-800 overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-ink-700/50"
      >
        <span className="text-sm font-bold text-white truncate">{market.name}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-ink-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`grid gap-1.5 px-4 pb-4 ${colsFor(market)}`}>
          {market.selections.map(s => (
            <OddsButton key={s.key} match={match} market={market} selectionKey={s.key} />
          ))}
        </div>
      )}
    </div>
  );
};

export const MatchDetail: React.FC<{ matchId: string }> = ({ matchId }) => {
  const { setOpenMatchId, matches, leagues } = useSports();
  const [match, setMatch] = useState<FootballMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0 });
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/sports/football/matches/${encodeURIComponent(matchId)}`);
        const data = await res.json();
        if (!alive) return;
        if (res.ok) { setMatch(data.match); setError(null); } else setError(data.error || 'Match not found');
      } catch {
        if (alive) setError('Could not reach the sportsbook server');
      }
    };
    load();
    const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [matchId]);

  // Show the summary from the list instantly while the full market set loads
  const m = match ?? matches.find(x => x.id === matchId) ?? null;

  const visible = useMemo(() => {
    if (!m) return [];
    const q = query.trim().toLowerCase();
    return m.markets.filter(mk =>
      (tab === 'all' || (mk.group ?? 'main') === tab) &&
      (!q || mk.name.toLowerCase().includes(q) || mk.selections.some(s => s.name.toLowerCase().includes(q)))
    );
  }, [m, tab, query]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: m?.markets.length ?? 0 };
    for (const mk of m?.markets ?? []) c[mk.group ?? 'main'] = (c[mk.group ?? 'main'] || 0) + 1;
    return c;
  }, [m]);

  const back = (
    <button onClick={() => setOpenMatchId(null)} className="flex items-center gap-1.5 text-sm font-semibold text-ink-300 hover:text-white">
      <ArrowLeft className="w-4 h-4" /> All matches
    </button>
  );

  if (!m) {
    return (
      <div className="space-y-4">
        {back}
        <div className="rounded-lg bg-ink-800 p-8 text-center">
          {error ? (
            <>
              <AlertTriangle className="w-10 h-10 mx-auto text-amber-400" />
              <p className="mt-3 font-bold text-white">{error}</p>
            </>
          ) : (
            <p className="text-sm text-ink-400">Loading markets…</p>
          )}
        </div>
      </div>
    );
  }

  const { day, time } = formatKickoff(m.kickoff);
  const hasScore = m.homeScore !== null && m.awayScore !== null;
  const lg = leagues.find(l => l.id === m.leagueId);
  const meta = [
    m.country,
    m.leagueName,
    m.round && (/^\d+$/.test(m.round) ? `Matchday ${m.round}` : m.round),
    m.groupName
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      {back}

      {/* Scoreboard */}
      <div className="rounded-xl bg-ink-800 px-4 py-5 sm:px-6">
        <div className="flex items-center justify-center gap-2 text-xs text-ink-400">
          {lg?.badge && <img src={lg.badge} alt="" className="w-4 h-4 object-contain" />}
          <span className="truncate">{meta}</span>
        </div>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          {[{ name: m.homeTeam, badge: m.homeBadge }, { name: m.awayTeam, badge: m.awayBadge }].map((t, i) => (
            <div key={i} className={`flex flex-col items-center gap-2 min-w-0 ${i === 1 ? 'col-start-3' : ''}`}>
              <TeamBadge src={t.badge} name={t.name} size="w-12 h-12 sm:w-14 sm:h-14" />
              <span className="text-sm sm:text-base font-bold text-white text-center leading-tight line-clamp-2">{t.name}</span>
            </div>
          )).reduce<React.ReactNode[]>((acc, el, i) => {
            acc.push(el);
            if (i === 0) {
              acc.push(
                <div key="mid" className="flex flex-col items-center gap-1.5">
                  {hasScore ? (
                    <span className="text-3xl sm:text-4xl font-black text-white tabular-nums">{m.homeScore} – {m.awayScore}</span>
                  ) : (
                    <>
                      <span className="text-xs font-semibold text-ink-400">{day}</span>
                      <span className="text-2xl sm:text-3xl font-black text-white tabular-nums">{time}</span>
                    </>
                  )}
                  <span className="text-[11px]"><StatusTag match={m} day={day} time={time} /></span>
                  {hasScore && m.htHomeScore != null && m.htAwayScore != null && (
                    <span className="text-[11px] text-ink-400 tabular-nums">HT {m.htHomeScore} – {m.htAwayScore}</span>
                  )}
                </div>
              );
            }
            return acc;
          }, [])}
        </div>
        {!m.bettable && (
          <p className="mt-4 text-center text-xs text-ink-400">Betting is closed for this match — odds are shown for reference.</p>
        )}
      </div>

      {/* Market tabs + search */}
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="flex gap-1 overflow-x-auto no-scrollbar p-1 rounded-full bg-ink-800">
          {TABS.filter(t => counts[t.id]).map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm font-bold transition-colors ${tab === t.id ? 'bg-ink-600 text-white' : 'text-ink-400 hover:text-white'}`}
            >
              {t.label} <span className="text-xs font-semibold text-ink-400">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <label className="sm:ml-auto flex items-center gap-2 rounded-full bg-ink-800 px-3 py-2 sm:w-56 focus-within:ring-1 focus-within:ring-ink-500">
          <Search className="w-4 h-4 text-ink-400 shrink-0" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search markets"
            aria-label="Search markets"
            className="w-full min-w-0 bg-transparent text-sm text-white outline-none placeholder:text-ink-500"
          />
        </label>
      </div>

      {!match && <p className="text-xs text-ink-400">Loading all markets…</p>}

      {visible.length === 0 ? (
        <div className="rounded-lg bg-ink-800 p-8 text-center text-sm text-ink-400">No markets match your search.</div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2 items-start">
          {visible.map(mk => <MarketCard key={mk.key} match={m} market={mk} />)}
        </div>
      )}

      <p className="text-center text-xs text-ink-500">Fixtures & results: football-data.org · Odds are generated for this demo · Settled on the 90-minute score</p>
    </div>
  );
};
