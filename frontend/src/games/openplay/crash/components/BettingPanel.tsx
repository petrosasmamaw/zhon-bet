// Betting panel (Manual / Auto tabs) — same structure as the source: amount with ½ / 2×,
// auto cash-out toggle + target, profit-on-win card, 3D bet button. Form inputs are local UI state;
// every action is a callback to the hook.
import React, { useEffect, useRef, useState } from 'react';
import { Zap, HelpCircle, Square } from 'lucide-react';
import type { AutoPlay, CrashLive, CrashMyBet, CrashPhase, CrashLimits } from '../useOpenPlayCrash.js';
import { money } from '../../api.js';

interface Props {
  phase: CrashPhase;
  myBet: CrashMyBet | null;
  limits: CrashLimits;
  busy: boolean;
  loggedIn: boolean;
  autoPlay: AutoPlay | null;
  getLive: () => CrashLive;
  onBet: (amount: number, autoCashout: number | null) => void;
  onCancel: () => void;
  onCashout: () => void;
  onStartAuto: (a: AutoPlay) => void;
  onStopAuto: () => void;
  title?: string;
}

const clamp2 = (n: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, n)) * 100) / 100;

export function BettingPanel(p: Props) {
  const [tab, setTab] = useState<'manual' | 'auto'>('manual');
  const [amount, setAmount] = useState('1.00');
  const [autoOn, setAutoOn] = useState(true);
  const [target, setTarget] = useState('2.00');
  const [rounds, setRounds] = useState('10');
  const cashLabel = useRef<HTMLSpanElement>(null);

  const amt = Number(amount) || 0;
  const tgt = Number(target) || 0;
  const profit = amt * Math.max(0, tgt - 1);
  const active = p.myBet?.status === 'active';
  const waiting = p.phase === 'betting';

  // live "Cash out $x" label without re-rendering the panel each frame
  useEffect(() => {
    if (!(p.phase === 'running' && active)) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (cashLabel.current && p.myBet) cashLabel.current.textContent = `Cash out $${money(p.myBet.amount * p.getLive().multiplier)}`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [p.phase, active, p.myBet, p.getLive]);

  const half = () => setAmount(clamp2(amt / 2, p.limits.min, p.limits.max).toFixed(2));
  const dbl = () => setAmount(clamp2(amt * 2, p.limits.min, p.limits.max).toFixed(2));

  const onMain = () => {
    if (waiting && active) return p.onCancel();
    if (p.phase === 'running' && active) return p.onCashout();
    p.onBet(amt, autoOn ? tgt : null);
  };

  let label: React.ReactNode = 'Place bet';
  let cls = 'openplay-crash-bet-btn';
  let disabled = p.busy || !(amt > 0);
  if (waiting && active) { label = 'Cancel bet'; cls += ' is-cancel'; }
  else if (p.phase === 'running' && active) { label = <span ref={cashLabel}>Cash out</span>; cls += ' is-cashout'; disabled = p.busy; }
  else if (!waiting) { label = p.myBet?.status === 'cashed' ? `Won $${money(p.myBet.payout ?? 0)}` : 'Bet next round'; disabled = true; }

  return (
    <div className="openplay-crash-panel">
      {p.title && <div className="text-xs font-bold uppercase tracking-wider text-ink-400">{p.title}</div>}
      <div className="openplay-crash-tabs">
        {(['manual', 'auto'] as const).map(t => (
          <button key={t} className={`openplay-crash-tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>{t === 'manual' ? 'Manual' : 'Auto'}</button>
        ))}
      </div>

      <div className="openplay-crash-field">
        <div className="openplay-crash-label"><span>Bet amount</span><span className="text-ink-400">${money(amt)}</span></div>
        <div className="flex gap-2">
          <div className="openplay-crash-input flex-1">
            <span className="openplay-crash-coin">$</span>
            <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} onBlur={() => setAmount(clamp2(amt, p.limits.min, p.limits.max).toFixed(2))} aria-label="Bet amount" />
          </div>
          <button className="openplay-crash-mini" onClick={half}>½</button>
          <button className="openplay-crash-mini" onClick={dbl}>2×</button>
        </div>
      </div>

      <div className="openplay-crash-field">
        <div className="openplay-crash-label">
          <span className="inline-flex items-center gap-1">Auto cash-out <span title="The server cashes you out the moment the multiplier reaches this value"><HelpCircle className="w-3.5 h-3.5 text-ink-400" /></span></span>
          {tab === 'manual' && (
            <button role="switch" aria-checked={autoOn} onClick={() => setAutoOn(v => !v)} className={`openplay-crash-switch ${autoOn ? 'is-on' : ''}`}><i /></button>
          )}
        </div>
        <div className={`openplay-crash-input ${tab === 'manual' && !autoOn ? 'opacity-40' : ''}`}>
          <input inputMode="decimal" disabled={tab === 'manual' && !autoOn} value={target} onChange={e => setTarget(e.target.value.replace(/[^\d.]/g, ''))} onBlur={() => setTarget(clamp2(tgt, 1.01, 10000).toFixed(2))} aria-label="Auto cash-out multiplier" />
          <span className="openplay-crash-suffix">×</span>
        </div>
      </div>

      {tab === 'manual' ? (
        <>
          <div className="openplay-crash-profit">
            <div className="openplay-crash-label"><span>Profit on win</span><span className="text-ink-400">{autoOn ? `at ${tgt.toFixed(2)}×` : 'manual'}</span></div>
            <div className="font-mono-tech text-base font-bold text-emerald-400">+${money(autoOn ? profit : 0)}</div>
          </div>
          <button className={cls} disabled={disabled} onClick={onMain}><Zap className="w-4 h-4" fill="currentColor" />{label}</button>
        </>
      ) : (
        <>
          <div className="openplay-crash-field">
            <div className="openplay-crash-label"><span>Number of bets</span>{p.autoPlay && <span className="text-sky-300">{p.autoPlay.remaining} left</span>}</div>
            <div className="openplay-crash-input"><input inputMode="numeric" value={rounds} onChange={e => setRounds(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="Number of bets" /></div>
          </div>
          {p.autoPlay ? (
            <button className="openplay-crash-bet-btn is-cancel" onClick={p.onStopAuto}><Square className="w-4 h-4" fill="currentColor" />Stop autobet</button>
          ) : (
            <button className="openplay-crash-bet-btn" disabled={!p.loggedIn || !(amt > 0) || !(Number(rounds) > 0)} onClick={() => p.onStartAuto({ amount: amt, cashout: clamp2(tgt, 1.01, 10000), remaining: Math.min(500, Number(rounds)) })}>
              <Zap className="w-4 h-4" fill="currentColor" />Start autobet
            </button>
          )}
        </>
      )}
      {!p.loggedIn && <p className="text-xs text-center text-ink-400">Sign in to play with your demo balance.</p>}
    </div>
  );
}
