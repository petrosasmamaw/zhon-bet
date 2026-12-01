// Common frame for every OpenPlay game: top bar (back, name, Demo badge, rules, history, sound),
// connection / loading / error states, and the Rules + History modals. Presentational: props only.
import React, { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, BookOpen, History, Loader2, RefreshCw, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { useWallet } from '../../../context/WalletContext.js';
import { money } from '../api.js';
import type { BaseConfig, HistoryRound } from './useOpenPlayGame.js';
import { setSfxEnabled } from './sfx.js';

interface Props {
  title: string;
  theme: string;
  config: BaseConfig | null;
  error: string | null;
  connected: boolean;
  history: HistoryRound[];
  loggedIn: boolean;
  onBack: () => void;
  onRetry: () => void;
  onOpenHistory: () => void;
  paytable?: ReactNode;
  children: ReactNode;
}

export function GameShell(p: Props) {
  const { soundEnabled, setSoundEnabled } = useWallet();
  const [modal, setModal] = useState<'rules' | 'history' | null>(null);
  useEffect(() => { setSfxEnabled(soundEnabled); }, [soundEnabled]);
  useEffect(() => {
    if (!modal) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setModal(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [modal]);

  return (
    <div className={`openplay-root op-game ${p.theme}`}>
      <header className="op-top">
        <button className="op-back" onClick={p.onBack}><ArrowLeft className="w-4 h-4" /><span className="hidden sm:inline">Free Games</span></button>
        <h1 className="op-title">{p.title}<span className="op-demo">Demo</span></h1>
        <div className="op-tools">
          <button className="op-icon" onClick={() => setModal('rules')} aria-label="Rules and paytable" title="Rules and paytable"><BookOpen className="w-4 h-4" /></button>
          <button className="op-icon" onClick={() => { setModal('history'); p.onOpenHistory(); }} aria-label="Round history" title="Round history"><History className="w-4 h-4" /></button>
          <button className="op-icon" onClick={() => setSoundEnabled(!soundEnabled)} aria-label={soundEnabled ? 'Mute' : 'Unmute'} title={soundEnabled ? 'Mute' : 'Unmute'}>{soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}</button>
        </div>
      </header>

      {!p.connected && <div className="op-banner" role="status"><WifiOff className="w-4 h-4" /> Connection lost — reconnecting. Your round is kept on the server.</div>}

      {p.error ? (
        <div className="op-state">
          <p className="text-red-300 font-semibold">{p.error}</p>
          <button className="op-btn op-btn-ghost" onClick={p.onRetry}><RefreshCw className="w-4 h-4" /> Try again</button>
        </div>
      ) : !p.config ? (
        <div className="op-state" aria-busy="true"><Loader2 className="w-8 h-8 animate-spin opacity-70" /><span>Loading {p.title}…</span></div>
      ) : (
        <div className="op-body">{p.children}</div>
      )}

      {modal && (
        <div className="op-modal-wrap" onClick={() => setModal(null)}>
          <div className="op-modal" role="dialog" aria-modal="true" aria-label={modal === 'rules' ? 'Rules' : 'History'} onClick={e => e.stopPropagation()}>
            <div className="op-modal-head">
              <h2>{modal === 'rules' ? `${p.title} — rules & paytable` : 'Your recent rounds'}</h2>
              <button className="op-icon" onClick={() => setModal(null)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="op-modal-body">
              {modal === 'rules' ? (
                <>
                  {p.config && (
                    <p className="op-muted text-xs mb-2">Bet ${money(p.config.limits.min)} – ${money(p.config.limits.max)} · max win {p.config.limits.maxWinX ? `${p.config.limits.maxWinX.toLocaleString()}× bet` : `$${money(p.config.limits.maxPayout)}`} per round · demo balance only</p>
                  )}
                  <ul className="op-rules">{p.config?.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
                  {p.paytable}
                </>
              ) : (
                <HistoryList rounds={p.history} loggedIn={p.loggedIn} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function HistoryList({ rounds, loggedIn }: { rounds: HistoryRound[]; loggedIn: boolean }) {
  if (!loggedIn) return <p className="op-muted">Sign in to see your rounds.</p>;
  if (!rounds.length) return <p className="op-muted">No rounds yet.</p>;
  return (
    <table className="op-table">
      <thead><tr><th>Time</th><th>Bet</th><th>Win</th><th>×</th></tr></thead>
      <tbody>
        {rounds.map(r => (
          <tr key={r.roundId} title={`${r.roundId}${r.details ? ` · ${r.details}` : ''}`}>
            <td>{new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
            <td>${money(r.bet)}</td>
            <td className={r.win > 0 ? 'text-emerald-300 font-semibold' : 'op-muted'}>{r.win > 0 ? `$${money(r.win)}` : '—'}</td>
            <td>{r.multiplier !== null ? `${r.multiplier.toFixed(2)}×` : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Stake selector: input with min/max clamp, ½ / 2×, quick amounts, balance and last win. */
export function BetPanel({ value, onChange, limits, balance, lastWin, disabled, quick = [0.5, 1, 5, 10, 50] }: {
  value: string; onChange: (v: string) => void; limits: { min: number; max: number }; balance: number; lastWin: number | null; disabled?: boolean; quick?: number[];
}) {
  const n = Number(value) || 0;
  const clamp = (x: number) => (Math.round(Math.min(limits.max, Math.max(limits.min, x)) * 100) / 100).toFixed(2);
  return (
    <div className="op-bet">
      <div className="op-bet-row">
        <label className="op-label" htmlFor="op-stake">Bet</label>
        <div className="op-input">
          <span>$</span>
          <input id="op-stake" inputMode="decimal" value={value} disabled={disabled}
            onChange={e => onChange(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))}
            onBlur={() => onChange(clamp(n))} aria-label="Bet amount" />
        </div>
        <button className="op-mini" disabled={disabled} onClick={() => onChange(clamp(n / 2))} aria-label="Half bet">½</button>
        <button className="op-mini" disabled={disabled} onClick={() => onChange(clamp(n * 2))} aria-label="Double bet">2×</button>
        <button className="op-mini" disabled={disabled} onClick={() => onChange(clamp(limits.min))}>Min</button>
        <button className="op-mini" disabled={disabled} onClick={() => onChange(clamp(Math.min(limits.max, balance || limits.max)))}>Max</button>
      </div>
      <div className="op-quick">
        {quick.filter(q => q >= limits.min && q <= limits.max).map(q => (
          <button key={q} className={`op-chip ${n === q ? 'is-on' : ''}`} disabled={disabled} onClick={() => onChange(q.toFixed(2))}>${q < 1 ? q.toFixed(2) : q}</button>
        ))}
      </div>
      <div className="op-bet-meta">
        <span>Balance <b>${money(balance)}</b></span>
        <span>Last win <b className={lastWin ? 'text-emerald-300' : ''}>{lastWin === null ? '—' : `$${money(lastWin)}`}</b></span>
      </div>
    </div>
  );
}

/** Keyboard helper: run `fn` on Space/Enter when focus is not in an input/button. */
export function useHotkey(key: string, fn: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== key || e.repeat || /INPUT|TEXTAREA|SELECT|BUTTON/.test(t.tagName) || t.isContentEditable) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [key, fn, enabled]);
}
