// OpenPlay Crash screen — composes the hook with presentational components using the source layout:
// left sidebar (betting panel + players), main display (history strip, chart, bottom controls).
import React, { useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { useWallet } from '../../../context/WalletContext.js';
import { useOpenPlayCrash, type CrashHistoryItem } from './useOpenPlayCrash.js';
import { BettingPanel } from './components/BettingPanel.js';
import { GameChart } from './components/GameChart.js';
import { GameHistory, MyResults, PlayerBets } from './components/Lists.js';
import { FairnessModal } from './components/FairnessModal.js';

export function CrashGame({ onBack }: { onBack: () => void }) {
  const c = useOpenPlayCrash();
  const { soundEnabled, setSoundEnabled } = useWallet();
  const [tab, setTab] = useState<'bets' | 'mine'>('bets');
  const [fair, setFair] = useState<{ open: boolean; pick: CrashHistoryItem | null }>({ open: false, pick: null });
  const [full, setFull] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const toggleFull = () => {
    const el = rootRef.current;
    if (!document.fullscreenElement && el?.requestFullscreen) void el.requestFullscreen().then(() => setFull(true)).catch(() => setFull(f => !f));
    else if (document.fullscreenElement) void document.exitFullscreen().then(() => setFull(false));
    else setFull(f => !f);
  };

  const phase = c.round?.phase ?? 'betting';

  return (
    <div ref={rootRef} className={`openplay-root openplay-crash ${full ? 'is-full' : ''}`}>
      <div className="openplay-crash-top">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-ink-300 hover:text-white"><ArrowLeft className="w-4 h-4" /> Free Games</button>
        <div className="flex items-center gap-2 text-sm font-extrabold text-white">Crash <span className="rounded bg-emerald-500/15 text-emerald-300 text-[10px] uppercase tracking-wider px-1.5 py-0.5">Demo</span></div>
      </div>

      <div className="openplay-crash-body">
        <aside className="openplay-crash-side">
          <BettingPanel
            phase={phase}
            myBet={c.myBet}
            limits={c.limits}
            busy={c.busy}
            loggedIn={c.loggedIn}
            autoPlay={c.autoPlay}
            getLive={c.getLive}
            onBet={(a, auto) => void c.placeBet(a, auto)}
            onCancel={() => void c.cancelBet()}
            onCashout={() => void c.cashout()}
            onStartAuto={c.startAuto}
            onStopAuto={c.stopAuto}
          />
          <div className="openplay-crash-tabs is-small">
            <button className={`openplay-crash-tab ${tab === 'bets' ? 'is-active' : ''}`} onClick={() => setTab('bets')}>Live bets</button>
            <button className={`openplay-crash-tab ${tab === 'mine' ? 'is-active' : ''}`} onClick={() => setTab('mine')}>My bets</button>
          </div>
          {tab === 'bets' ? <PlayerBets bets={c.bets} /> : <MyResults results={c.myResults} current={c.myBet} />}
        </aside>

        <section className="openplay-crash-display">
          <GameHistory items={c.history} onPick={h => setFair({ open: true, pick: h })} />
          <GameChart getLive={c.getLive} connected={c.connected} />
          <div className="openplay-crash-controls">
            <div className="flex items-center gap-1">
              <button className="openplay-crash-icon" onClick={toggleFull} aria-label="Fullscreen">{full ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
              <button className="openplay-crash-icon" onClick={() => setSoundEnabled(!soundEnabled)} aria-label="Sound">{soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}</button>
            </div>
            <span className="openplay-crash-brand">OpenPlay</span>
            <button className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setFair({ open: true, pick: null })}><ShieldCheck className="w-4 h-4" /> Fairness</button>
          </div>
        </section>
      </div>

      {fair.open && <FairnessModal currentHash={c.round?.hash ?? null} history={c.history} selected={fair.pick} onSelect={h => setFair({ open: true, pick: h })} onClose={() => setFair({ open: false, pick: null })} />}
    </div>
  );
}
