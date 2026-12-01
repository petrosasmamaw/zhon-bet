import React, { useMemo, useState } from 'react';
import { Trash2, X, Ticket, Loader2, Receipt } from 'lucide-react';
import { useSports } from '../../context/SportsContext.js';
import { useWallet } from '../../context/WalletContext.js';
import { formatKickoff } from './MatchRow.js';
import type { SportsBet } from '../../types.js';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_STYLE: Record<SportsBet['status'], string> = {
  pending: 'bg-ink-600 text-ink-300',
  won: 'bg-win/15 text-win',
  lost: 'bg-red-500/15 text-red-400',
  void: 'bg-amber-500/15 text-amber-400'
};

const SlipTab: React.FC = () => {
  const { slip, removeSelection, clearSlip, betType, setBetType, placeBet, placing } = useSports();
  const { balance, openWallet } = useWallet();
  const [stakeInput, setStakeInput] = useState('10');
  const stake = Number(stakeInput) || 0;

  const sameMatchConflict = useMemo(
    () => new Set(slip.map(s => s.matchId)).size !== slip.length,
    [slip]
  );
  const totalOdds = slip.reduce((acc, s) => acc * s.odds, 1);
  const betCount = betType === 'multi' ? 1 : slip.length;
  const totalStake = stake * betCount;
  const payout = betType === 'multi' ? stake * totalOdds : slip.reduce((acc, s) => acc + stake * s.odds, 0);

  const problem =
    slip.length === 0 ? null
    : betType === 'multi' && slip.length < 2 ? 'Add at least 2 selections for a multi'
    : betType === 'multi' && sameMatchConflict ? 'A multi can’t contain two picks from the same match'
    : stake < 0.1 ? 'Minimum stake is $0.10'
    : totalStake > balance ? 'Insufficient balance'
    : null;

  if (slip.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16 text-ink-400">
        <Ticket className="w-12 h-12 mb-3 text-ink-500" />
        <p className="font-semibold text-ink-300">Your bet slip is empty</p>
        <p className="text-sm mt-1">Click any odds in Sports to add a selection.</p>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 pt-3">
        <div className="flex p-1 rounded-full bg-ink-950">
          {(['single', 'multi'] as const).map(t => (
            <button
              key={t}
              onClick={() => setBetType(t)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold capitalize transition-colors ${
                betType === t ? 'bg-ink-600 text-white' : 'text-ink-400 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <button onClick={clearSlip} className="flex items-center gap-1 text-xs font-semibold text-ink-400 hover:text-white">
          <Trash2 className="w-3.5 h-3.5" /> Clear all
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
        {slip.map(s => (
          <div key={`${s.matchId}-${s.marketKey}`} className="rounded-md bg-ink-800 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-ink-400 truncate">{s.leagueName} · {s.matchName}</div>
                <div className="text-sm font-bold text-white mt-0.5 truncate">{s.selectionName}</div>
                <div className="text-xs text-ink-400">{s.marketName}</div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <button onClick={() => removeSelection(s.matchId, s.marketKey)} aria-label="Remove selection" className="text-ink-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
                <span className="text-sm font-bold text-brand tabular-nums">{s.odds.toFixed(2)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-ink-700 bg-ink-850 p-4 space-y-3">
        <label className="block">
          <span className="text-xs font-semibold text-ink-400">
            {betType === 'single' && slip.length > 1 ? `Stake per bet (${slip.length} bets)` : 'Stake'}
          </span>
          <div className="mt-1 flex items-center rounded-md bg-ink-950 border border-ink-600 focus-within:border-ink-400">
            <span className="pl-3 text-ink-400 text-sm">$</span>
            <input
              type="number"
              min="0.1"
              step="0.1"
              inputMode="decimal"
              value={stakeInput}
              onChange={e => setStakeInput(e.target.value)}
              className="flex-1 min-w-0 bg-transparent px-2 py-2.5 text-sm font-semibold text-white outline-none"
            />
            <button onClick={() => setStakeInput(v => String(Math.max(0.1, +(Number(v) / 2).toFixed(2))))} className="px-3 py-2 text-xs font-bold text-ink-300 hover:text-white border-l border-ink-600">½</button>
            <button onClick={() => setStakeInput(v => String(+(Number(v) * 2).toFixed(2)))} className="px-3 py-2 text-xs font-bold text-ink-300 hover:text-white border-l border-ink-600">2×</button>
          </div>
        </label>
        <div className="grid grid-cols-4 gap-1.5">
          {[5, 10, 50, 100].map(v => (
            <button key={v} onClick={() => setStakeInput(String(v))} className="py-1.5 rounded bg-ink-700 hover:bg-ink-600 text-xs font-bold text-ink-300">
              ${v}
            </button>
          ))}
        </div>

        <dl className="text-sm space-y-1">
          {betType === 'multi' && (
            <div className="flex justify-between"><dt className="text-ink-400">Total odds</dt><dd className="font-bold text-white tabular-nums">{totalOdds.toFixed(2)}</dd></div>
          )}
          <div className="flex justify-between"><dt className="text-ink-400">Total stake</dt><dd className="font-bold text-white tabular-nums">${money(totalStake)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-400">Est. payout</dt><dd className="font-bold text-win tabular-nums">${money(payout)}</dd></div>
        </dl>

        {problem && <p className="text-xs font-semibold text-amber-400">{problem}</p>}

        {problem === 'Insufficient balance' ? (
          <button onClick={() => openWallet('deposit')} className="w-full py-3 rounded-md bg-brand hover:bg-brand-hover text-ink-950 font-extrabold text-sm">
            Deposit
          </button>
        ) : (
          <button
            disabled={!!problem || placing}
            onClick={() => placeBet(stake)}
            className="w-full py-3 rounded-md bg-brand hover:bg-brand-hover disabled:opacity-40 disabled:cursor-not-allowed text-ink-950 font-extrabold text-sm flex items-center justify-center gap-2"
          >
            {placing && <Loader2 className="w-4 h-4 animate-spin" />}
            Place Bet
          </button>
        )}
      </div>
    </>
  );
};

const MyBetsTab: React.FC = () => {
  const { myBets } = useSports();
  if (myBets.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16 text-ink-400">
        <Receipt className="w-12 h-12 mb-3 text-ink-500" />
        <p className="font-semibold text-ink-300">No bets yet</p>
        <p className="text-sm mt-1">Your sports bets will appear here and settle automatically after full time.</p>
      </div>
    );
  }
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-2">
      {myBets.map(bet => (
        <div key={bet.id} className="rounded-md bg-ink-800 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-white capitalize">
              {bet.type}{bet.type === 'multi' ? ` · ${bet.selections.length} legs` : ''}
            </span>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${STATUS_STYLE[bet.status]}`}>{bet.status}</span>
          </div>
          <div className="space-y-1.5">
            {bet.selections.map(s => {
              const { day, time } = formatKickoff(s.kickoff);
              return (
                <div key={s.matchId + s.marketKey} className="text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-ink-300 truncate">{s.selectionName}</span>
                    <span className="text-brand font-bold tabular-nums">{s.odds.toFixed(2)}</span>
                  </div>
                  <div className="text-ink-400 truncate">
                    {s.matchName} · {s.finalScore ? `FT ${s.finalScore}` : `${day} ${time}`}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-ink-700 flex justify-between text-xs">
            <span className="text-ink-400">Stake <b className="text-white">${money(bet.stake)}</b></span>
            <span className="text-ink-400">
              {bet.status === 'pending' ? 'To win' : 'Paid'}{' '}
              <b className={bet.status === 'lost' ? 'text-red-400' : 'text-win'}>
                ${money(bet.status === 'pending' ? bet.potentialPayout : bet.payout)}
              </b>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

export const BetSlip: React.FC = () => {
  const { rightPanel, setRightPanel, slip, myBets } = useSports();
  const tab = rightPanel === 'mybets' ? 'mybets' : 'betslip';
  const pending = myBets.filter(b => b.status === 'pending').length;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-1 px-3 h-14 border-b border-ink-700 shrink-0">
        {[
          { id: 'betslip' as const, label: 'Bet Slip', count: slip.length },
          { id: 'mybets' as const, label: 'My Bets', count: pending }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setRightPanel(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-bold transition-colors ${
              tab === t.id ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-white'
            }`}
          >
            {t.label}
            {t.count > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-brand text-ink-950 text-[11px] flex items-center justify-center">{t.count}</span>}
          </button>
        ))}
        <button onClick={() => setRightPanel(null)} aria-label="Close" className="ml-auto p-2 rounded-md text-ink-400 hover:text-white hover:bg-ink-700">
          <X className="w-4 h-4" />
        </button>
      </div>
      {tab === 'betslip' ? <SlipTab /> : <MyBetsTab />}
    </div>
  );
};
