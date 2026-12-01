// Player bets list, history strip and my-results — presentational only.
import React from 'react';
import { Users } from 'lucide-react';
import type { CrashHistoryItem, CrashMyBet, CrashPublicBet } from '../useOpenPlayCrash.js';
import { money } from '../../api.js';

export const pillTone = (m: number) => (m >= 10 ? 'is-gold' : m >= 2 ? 'is-green' : 'is-grey');

export function GameHistory({ items, onPick }: { items: CrashHistoryItem[]; onPick: (h: CrashHistoryItem) => void }) {
  return (
    <div className="openplay-crash-history no-scrollbar">
      {items.length === 0 && <span className="text-xs text-ink-400 px-1">No rounds yet</span>}
      {items.slice(0, 24).map(h => (
        <button key={h.id} className={`openplay-crash-pill ${pillTone(h.crashPoint)}`} onClick={() => onPick(h)} title="Verify this round">
          {h.crashPoint.toFixed(2)}×
        </button>
      ))}
    </div>
  );
}

export function PlayerBets({ bets }: { bets: CrashPublicBet[] }) {
  const total = bets.reduce((a, b) => a + b.amount, 0);
  return (
    <div className="openplay-crash-bets">
      <div className="flex items-center justify-between text-xs text-ink-400 pb-2 border-b border-white/5">
        <span className="inline-flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> {bets.length} {bets.length === 1 ? 'player' : 'players'}</span>
        <span className="font-mono-tech">${money(total)}</span>
      </div>
      <div className="max-h-72 overflow-y-auto no-scrollbar">
        {bets.length === 0 && <div className="py-6 text-center text-xs text-ink-400">Waiting for bets…</div>}
        {bets.map((b, i) => (
          <div key={`${b.username}-${i}`} className={`flex items-center justify-between gap-2 py-1.5 text-sm ${b.status === 'cashed' ? 'text-emerald-400' : b.status === 'lost' ? 'text-ink-500' : 'text-ink-300'}`}>
            <span className="truncate min-w-0 flex-1">{b.username}</span>
            <span className="w-16 text-right font-mono-tech">{b.cashoutAt ? `${b.cashoutAt.toFixed(2)}×` : '—'}</span>
            <span className="w-20 text-right font-mono-tech">{b.status === 'cashed' ? `+$${money(b.payout ?? 0)}` : `$${money(b.amount)}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MyResults({ results, current }: { results: CrashMyBet[]; current: CrashMyBet | null }) {
  const rows = current ? [current, ...results] : results;
  return (
    <div className="openplay-crash-bets">
      <div className="text-xs text-ink-400 pb-2 border-b border-white/5">Your bets this session</div>
      <div className="max-h-72 overflow-y-auto no-scrollbar">
        {rows.length === 0 && <div className="py-6 text-center text-xs text-ink-400">No bets yet</div>}
        {rows.map((r, i) => (
          <div key={`${r.roundId}-${i}`} className="flex items-center justify-between py-1.5 text-sm">
            <span className="font-mono-tech text-ink-300">${money(r.amount)}</span>
            <span className={`font-mono-tech ${r.status === 'cashed' ? 'text-emerald-400' : r.status === 'lost' ? 'text-red-400' : 'text-sky-300'}`}>
              {r.status === 'cashed' ? `${r.cashoutAt?.toFixed(2)}× · +$${money(r.payout ?? 0)}` : r.status === 'lost' ? 'Busted' : 'In play'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
