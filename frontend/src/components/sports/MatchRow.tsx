import React, { useState } from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import { useSports } from '../../context/SportsContext.js';
import { useWallet } from '../../context/WalletContext.js';
import type { FootballMatch, Market } from '../../types.js';

export const TeamBadge: React.FC<{ src?: string; name: string; size?: string }> = ({ src, name, size = 'w-5 h-5' }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`${size} shrink-0 rounded-full bg-ink-600 text-[9px] font-bold text-ink-300 flex items-center justify-center`}>
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`${size} shrink-0 object-contain`} />;
};

export function formatKickoff(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return { day: 'Today', time };
  if (d.toDateString() === tomorrow.toDateString()) return { day: 'Tomorrow', time };
  return { day: d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), time };
}

export const OddsButton: React.FC<{
  match: FootballMatch;
  market: Market;
  selectionKey: string;
  label?: string;
  className?: string;
}> = ({ match, market, selectionKey, label, className = '' }) => {
  const { toggleSelection, isSelected } = useSports();
  const sel = market.selections.find(s => s.key === selectionKey);
  if (!sel) return null;
  const active = isSelected(match.id, market.key, sel.key);
  return (
    <button
      className={`odds-btn ${className}`}
      data-active={active}
      disabled={!match.bettable}
      aria-pressed={active}
      onClick={() =>
        toggleSelection({
          matchId: match.id,
          matchName: `${match.homeTeam} vs ${match.awayTeam}`,
          leagueName: match.leagueName,
          kickoff: match.kickoff,
          marketKey: market.key,
          marketName: market.name,
          selectionKey: sel.key,
          selectionName: sel.name,
          odds: sel.odds
        })
      }
    >
      <span className="truncate text-ink-300">{label ?? sel.name}</span>
      {match.bettable ? <span className="odds-val">{sel.odds.toFixed(2)}</span> : <Lock className="w-3 h-3" />}
    </button>
  );
};

export const MatchRow: React.FC<{ match: FootballMatch; showLeague?: boolean }> = ({ match, showLeague }) => {
  const { setOpenMatchId } = useSports();
  const { setActiveTab } = useWallet();
  const result = match.markets.find(m => m.key === '1x2');
  const { day, time } = formatKickoff(match.kickoff);
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const more = (match.marketCount ?? match.markets.length) - 1;
  // Works from any page (Home lists matches too): jump to Sports with the match open
  const open = () => { setOpenMatchId(match.id); setActiveTab('sports'); window.scrollTo({ top: 0 }); };

  return (
    <div className="border-t border-ink-700 first:border-t-0">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_minmax(0,330px)_auto] gap-3 items-center px-4 py-3">
        {/* Teams */}
        <button onClick={open} className="min-w-0 text-left group">
          <div className="flex items-center gap-2 text-[11px] text-ink-400 mb-1.5">
            <StatusTag match={match} day={day} time={time} />
            {showLeague && (
              <span className="flex items-center gap-1 min-w-0">
                {match.leagueBadge && <img src={match.leagueBadge} alt="" loading="lazy" className="w-3.5 h-3.5 object-contain shrink-0" />}
                <span className="truncate">{match.country} · {match.leagueName}</span>
              </span>
            )}
          </div>
          {[
            { name: match.homeTeam, badge: match.homeBadge, score: match.homeScore },
            { name: match.awayTeam, badge: match.awayBadge, score: match.awayScore }
          ].map((team, i) => (
            <div key={i} className="flex items-center gap-2 py-0.5">
              <TeamBadge src={team.badge} name={team.name} />
              <span className="truncate text-sm font-semibold text-white group-hover:text-brand transition-colors">{team.name}</span>
              {hasScore && <span className="ml-auto font-bold text-white tabular-nums">{team.score}</span>}
            </div>
          ))}
        </button>

        {/* 1X2 */}
        {result ? (
          <div className="grid grid-cols-3 gap-1.5">
            <OddsButton match={match} market={result} selectionKey="home" label="1" />
            <OddsButton match={match} market={result} selectionKey="draw" label="X" />
            <OddsButton match={match} market={result} selectionKey="away" label="2" />
          </div>
        ) : <div />}

        <button
          onClick={open}
          className="justify-self-start md:justify-self-end flex items-center gap-1 px-2.5 py-2 rounded-md text-xs font-bold text-ink-300 hover:bg-ink-700 hover:text-white transition-colors"
        >
          +{more} markets
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const StatusTag: React.FC<{ match: FootballMatch; day: string; time: string }> = ({ match, day, time }) =>
  match.status === 'live' ? (
    <span className="px-1.5 py-0.5 rounded bg-red-500 text-white font-bold tracking-wide">{match.rawStatus === 'PAUSED' ? 'HT' : 'LIVE'}</span>
  ) : match.status === 'finished' ? (
    <span className="px-1.5 py-0.5 rounded bg-ink-600 text-ink-300 font-bold">FT</span>
  ) : match.status === 'postponed' ? (
    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">{match.rawStatus === 'CANCELLED' ? 'CANCELLED' : 'POSTPONED'}</span>
  ) : (
    <span className="font-semibold">{day} · {time}</span>
  );
