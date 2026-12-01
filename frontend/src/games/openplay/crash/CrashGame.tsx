// OpenPlay crash screen (Rocket Climb, Balloon Rise) — composes the hook with presentational components:
// left sidebar (one or two betting panels + live bets), main display (history strip, chart, bottom controls).
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Maximize2, Minimize2, ShieldCheck, Volume2, VolumeX, X } from 'lucide-react';
import { useWallet } from '../../../context/WalletContext.js';
import { setSfxEnabled } from '../shared/sfx.js';
import { useOpenPlayCrash, type CrashHistoryItem } from './useOpenPlayCrash.js';
import { BettingPanel } from './components/BettingPanel.js';
import { GameChart } from './components/GameChart.js';
import { GameHistory, MyResults, PlayerBets } from './components/Lists.js';
import { FairnessModal } from './components/FairnessModal.js';

export function CrashGame({ gameId, onBack }: { gameId: string; onBack: () => void }) {
  const c = useOpenPlayCrash(gameId);
  const { soundEnabled, setSoundEnabled } = useWallet();
  const [tab, setTab] = useState<'bets' | 'mine'>('bets');
  const [fair, setFair] = useState<{ open: boolean; pick: CrashHistoryItem | null }>({ open: false, pick: null });
  const [rules, setRules] = useState(false);
  const [full, setFull] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const variant = gameId === 'balloon-rise' ? 'balloon' : 'rocket';
  const slots = c.config?.slots ?? 1;
  useEffect(() => setSfxEnabled(soundEnabled), [soundEnabled]);

  // keyboard: Space = bet / cash out on the first slot, Esc closes modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setRules(false); setFair({ open: false, pick: null }); return; }
      if (e.code !== 'Space' || (e.target as HTMLElement)?.closest('input,textarea,button,select')) return;
      e.preventDefault();
      const b = c.myBets[1], ph = c.round?.phase;
      if (ph === 'running' && b?.status === 'active') void c.cashout(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [c]);

  const toggleFull = () => {
    const el = rootRef.current;
    if (!document.fullscreenElement && el?.requestFullscreen) void el.requestFullscreen().then(() => setFull(true)).catch(() => setFull(f => !f));
    else if (document.fullscreenElement) void document.exitFullscreen().then(() => setFull(false));
    else setFull(f => !f);
  };

  const phase = c.round?.phase ?? 'betting';
  const title = c.config?.name ?? (variant === 'balloon' ? 'Balloon Rise' : 'Rocket Climb');

  return (
    <div ref={rootRef} className={`openplay-root openplay-crash op-crash-${variant} ${full ? 'is-full' : ''}`}>
      <div className="openplay-crash-top">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-white"><ArrowLeft className="w-4 h-4" /> Free Games</button>
        <div className="flex items-center gap-2 text-sm font-extrabold text-white">{title} <span className="rounded bg-emerald-500/15 text-emerald-300 text-[10px] uppercase tracking-wider px-1.5 py-0.5">Demo</span></div>
      </div>
      {!c.connected && <div className="op-banner" role="status">Connection lost — reconnecting…</div>}
      {c.error && !c.config ? (
        <div className="op-state"><p>{c.error}</p><button className="op-btn op-btn-main" onClick={() => void c.reload()}>Retry</button></div>
      ) : !c.config ? (
        <div className="op-state" aria-busy="true"><div className="op-spinner" />Loading {title}…</div>
      ) : (
        <div className="openplay-crash-body">
          <aside className="openplay-crash-side">
            {Array.from({ length: slots }, (_, i) => i + 1).map(slot => (
              <BettingPanel
                key={slot}
                title={slots > 1 ? `Bet ${slot}` : undefined}
                phase={phase}
                myBet={c.myBets[slot] ?? null}
                limits={c.config!.limits}
                busy={c.busy}
                loggedIn={c.loggedIn}
                autoPlay={c.autoPlay[slot] ?? null}
                getLive={c.getLive}
                onBet={(a, auto) => void c.placeBet(slot, a, auto)}
                onCancel={() => void c.cancelBet(slot)}
                onCashout={() => void c.cashout(slot)}
                onStartAuto={a => c.startAuto(slot, a)}
                onStopAuto={() => c.stopAuto(slot)}
              />
            ))}
            <div className="openplay-crash-tabs is-small">
              <button className={`openplay-crash-tab ${tab === 'bets' ? 'is-active' : ''}`} onClick={() => setTab('bets')}>Live bets</button>
              <button className={`openplay-crash-tab ${tab === 'mine' ? 'is-active' : ''}`} onClick={() => setTab('mine')}>My bets</button>
            </div>
            {tab === 'bets' ? <PlayerBets bets={c.bets} /> : <MyResults results={c.myResults} current={Object.values(c.myBets)} />}
          </aside>

          <section className="openplay-crash-display">
            <GameHistory items={c.history} onPick={h => setFair({ open: true, pick: h })} />
            <GameChart getLive={c.getLive} connected={c.connected} variant={variant} />
            <div className="openplay-crash-controls">
              <div className="flex items-center gap-1">
                <button className="openplay-crash-icon" onClick={toggleFull} aria-label="Fullscreen">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
                <button className="openplay-crash-icon" onClick={() => setSoundEnabled(!soundEnabled)} aria-label={soundEnabled ? 'Mute' : 'Unmute'}>{soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}</button>
                <button className="openplay-crash-icon" onClick={() => setRules(true)} aria-label="Rules"><BookOpen className="w-4 h-4" /></button>
              </div>
              <span className="openplay-crash-brand">OpenPlay</span>
              <button className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setFair({ open: true, pick: null })}><ShieldCheck className="w-4 h-4" /> Fairness</button>
            </div>
          </section>
        </div>
      )}

      {fair.open && <FairnessModal currentHash={c.round?.hash ?? null} history={c.history} selected={fair.pick} onSelect={h => setFair({ open: true, pick: h })} onClose={() => setFair({ open: false, pick: null })} />}
      {rules && c.config && (
        <div className="op-modal-wrap" onClick={() => setRules(false)}>
          <div className="op-modal" role="dialog" aria-modal="true" aria-label={`${title} rules`} onClick={e => e.stopPropagation()}>
            <div className="op-modal-head"><b>{title} — rules</b><button className="op-icon" onClick={() => setRules(false)} aria-label="Close"><X className="w-4 h-4" /></button></div>
            <div className="op-modal-body">
              <p className="op-muted">Bet ${c.config.limits.min}–${c.config.limits.max} · max win ${c.config.limits.maxPayout.toLocaleString()} · RTP {(c.config.rtp * 100).toFixed(0)}% · cash out from {c.config.minCashout}× up to {c.config.maxMultiplier}×</p>
              <ul className="op-rules">{c.config.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
