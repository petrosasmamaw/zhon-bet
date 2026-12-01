// Hold & collect shell for Robot Workshop, Blue Nile Falls and Cloud Kingdom.
// The 3×3 grid, every prize and every respin come from the server; an unfinished feature resumes on refresh.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCw, Zap } from 'lucide-react';
import { money } from '../api.js';
import { BetPanel, GameShell, useHotkey } from '../shared/GameShell.js';
import { sfx } from '../shared/sfx.js';
import { useOpenPlayGame, useReducedMotion, wait, type BaseConfig } from '../shared/useOpenPlayGame.js';

type Cell = { t: 'coin'; v: number } | { t: 'collector' } | null;
interface HoldConfig extends BaseConfig {
  paytable: {
    cells: number; respins: number; prizes: { value: number; label: string | null; chance: number }[];
    collector: { chance: number } | null; fullBonus: { value: number; label: string } | null;
    baseChance: number; respinChance: number; triggerChance: number; fullGridChance: number; rtp: number;
  };
}
interface Feature { roundId: string; cells: Cell[]; respins: number; amount: number; filled: number; current: { total: number; coins: number; collectors: number; bonus: number } }
interface SpinRes { roundId: string; cells: Cell[]; feature: Feature | null; payout: number; stake: number; balance: number }
interface RespinRes { roundId: string; landed: number[]; feature: Feature; done: boolean; payout: number; balance: number; result?: Feature['current'] }

export const HOLD_THEMES: Record<string, { coin: string; collector: string; bg: string; label: string; icon: string }> = {
  'robot-workshop': { coin: 'bolt', collector: '', bg: 'op-theme-robot', label: 'Gear', icon: '⚙' },
  'blue-nile-falls': { coin: 'drop', collector: '', bg: 'op-theme-nile', label: 'Pearl', icon: '◆' },
  'cloud-kingdom': { coin: 'star', collector: 'castle', bg: 'op-theme-cloud', label: 'Star', icon: '★' }
};

export function HoldGame({ gameId, onBack }: { gameId: string; onBack: () => void }) {
  const g = useOpenPlayGame<HoldConfig, { feature: Feature | null }>(gameId);
  const reduced = useReducedMotion();
  const [amount, setAmount] = useState('1.00');
  const [cells, setCells] = useState<Cell[]>(Array(9).fill(null));
  const [feature, setFeature] = useState<Feature | null>(null);
  const [fresh, setFresh] = useState<number[]>([]);
  const [rolling, setRolling] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [msg, setMsg] = useState<string>('Land 3 or more prize symbols to start the respins.');
  const [total, setTotal] = useState<number | null>(null);
  const autoRespin = useRef(false);
  const theme = HOLD_THEMES[gameId];
  const pt = g.config?.paytable;

  useEffect(() => {
    const f = g.state?.feature;
    if (f) { setFeature(f); setCells(f.cells); setMsg('Feature resumed — keep respinning.'); }
  }, [g.state]);

  const spin = useCallback(async () => {
    setRolling(true); setTotal(null); setFresh([]); sfx.spin();
    const res = await g.act<SpinRes>('spin', { amount });
    await wait(reduced || turbo ? 80 : 550);
    setRolling(false);
    if (!res) return;
    setCells(res.cells);
    setFresh(res.cells.map((c, i) => (c ? i : -1)).filter(i => i >= 0));
    g.setLastWin(0);
    if (res.feature) { setFeature(res.feature); sfx.feature(); setMsg(`Feature! ${res.feature.filled} prizes locked — ${res.feature.respins} respins.`); autoRespin.current = true; }
    else { sfx.stop(); setMsg('Fewer than 3 prize symbols — no win.'); void g.loadHistory(); }
  }, [g, amount, reduced, turbo]);

  const respin = useCallback(async () => {
    setRolling(true); sfx.spin();
    const res = await g.act<RespinRes>('respin');
    await wait(reduced || turbo ? 80 : 450);
    setRolling(false);
    if (!res) { autoRespin.current = false; return; }
    setCells(res.feature.cells);
    setFresh(res.landed);
    if (res.landed.length) sfx.coin(); else sfx.stop();
    if (res.done) {
      setFeature(null); autoRespin.current = false;
      setTotal(res.payout); g.setLastWin(res.payout);
      if (res.payout > 0) sfx.bigWin();
      setMsg(`Feature over — ${res.feature.filled}/9 filled, total ${res.result?.total ?? 0}× bet.`);
      void g.loadHistory();
    } else {
      setFeature(res.feature);
      setMsg(res.landed.length ? `+${res.landed.length} prize${res.landed.length > 1 ? 's' : ''}! Respins reset to ${res.feature.respins}.` : `${res.feature.respins} respin${res.feature.respins === 1 ? '' : 's'} left.`);
    }
  }, [g, reduced, turbo]);

  // run the respins automatically (the player can pause by toggling)
  useEffect(() => {
    if (!feature || rolling || !autoRespin.current) return;
    const t = setTimeout(() => void respin(), turbo || reduced ? 250 : 800);
    return () => clearTimeout(t);
  }, [feature, rolling, respin, turbo, reduced]);

  const press = useCallback(() => { if (rolling) return; if (feature) { autoRespin.current = true; void respin(); } else void spin(); }, [rolling, feature, respin, spin]);
  useHotkey('Space', press, !!g.config);

  const label = (v: number) => pt?.prizes.find(p => p.value === v)?.label;
  const stake = feature ? feature.amount : Number(amount) || 0;

  return (
    <GameShell title={g.config?.name ?? 'Hold & Collect'} theme={`op-hold ${theme.bg}`} config={g.config} error={g.error} connected={g.connected}
      history={g.history} loggedIn={g.loggedIn} onBack={onBack} onRetry={() => void g.reload()} onOpenHistory={() => void g.loadHistory()}
      paytable={pt && (
        <div className="op-paytable">
          <h3>Prize symbols (× total bet)</h3>
          <table className="op-table"><thead><tr><th>Prize</th><th>Chance per symbol</th></tr></thead><tbody>
            {pt.prizes.map(p => <tr key={p.value}><td><b>{p.label ? `${p.label} ` : ''}{p.value}×</b></td><td>{(p.chance * 100).toFixed(1)}%</td></tr>)}
            {pt.collector && <tr><td><b>Collector</b></td><td>{(pt.collector.chance * 100).toFixed(1)}%</td></tr>}
          </tbody></table>
          <p className="text-sm">Base spin: each cell lands a symbol with {(pt.baseChance * 100).toFixed(1)}% chance · feature starts in {(pt.triggerChance * 100).toFixed(2)}% of spins · each empty cell fills on a respin with {(pt.respinChance * 100).toFixed(2)}% chance · full grid {(pt.fullGridChance * 100).toFixed(4)}% of spins.{pt.fullBonus ? ` Full grid adds ${pt.fullBonus.label} ${pt.fullBonus.value}×.` : ''}</p>
        </div>
      )}>
      <div className="op-hold-stage">
        <div className="op-hold-head">
          <span>{feature ? `Respins ${'●'.repeat(feature.respins)}${'○'.repeat(Math.max(0, (pt?.respins ?? 3) - feature.respins))}` : 'Base game'}</span>
          <span>{feature ? `Collected ${feature.current.total}× = $${money(feature.current.total * feature.amount)}` : `RTP ${pt ? (pt.rtp * 100).toFixed(2) : '—'}%`}</span>
        </div>
        <div className={`op-hold-grid ${rolling ? 'is-rolling' : ''} ${feature ? 'is-feature' : ''}`}>
          {cells.map((c, i) => {
            const isFresh = fresh.includes(i);
            return (
              <div key={i} className={`op-hold-cell ${c ? 'is-full' : ''} ${isFresh && !reduced ? 'is-fresh' : ''} ${c?.t === 'collector' ? 'is-collector' : ''} ${c?.t === 'coin' && label(c.v) ? 'is-jackpot' : ''}`}>
                {rolling && !(feature && c) ? <span className="op-hold-blur" /> : c?.t === 'coin' ? (
                  <><span className="op-coin" aria-hidden><span>{theme.icon}</span></span><b>{label(c.v) ?? `${c.v}×`}</b>{label(c.v) && <small>{c.v}×</small>}<small>${money(c.v * stake)}</small></>
                ) : c?.t === 'collector' ? (<><span className="op-coin is-collector" aria-hidden><span>♜</span></span><b>COLLECT</b><small>+1× total</small></>) : null}
              </div>
            );
          })}
          {total !== null && <div className="op-hold-total" role="status"><small>FEATURE WIN</small><b>${money(total)}</b></div>}
        </div>
        <p className="op-win-strip" aria-live="polite">{msg}</p>
      </div>
      <div className="op-panel">
        {g.config && <BetPanel value={feature ? feature.amount.toFixed(2) : amount} onChange={setAmount} limits={g.config.limits} balance={g.balance} lastWin={g.lastWin} disabled={rolling || !!feature} />}
        <div className="op-actions">
          <button className={`op-toggle ${turbo ? 'is-on' : ''}`} onClick={() => setTurbo(t => !t)} aria-pressed={turbo}><Zap className="w-4 h-4" /> Turbo</button>
          <button className="op-spin" onClick={press} disabled={rolling || g.busy}>
            {feature ? <RotateCw className="w-7 h-7" /> : <Play className="w-7 h-7" />}<span>{feature ? 'RESPIN' : 'SPIN'}</span>
          </button>
          <span className="op-toggle is-ghost">{feature ? `${feature.filled}/9` : `$${money(stake)}`}</span>
        </div>
      </div>
    </GameShell>
  );
}
