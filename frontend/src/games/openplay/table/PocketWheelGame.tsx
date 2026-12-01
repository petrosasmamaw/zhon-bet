// Pocket Wheel 12 — a 13-pocket mini wheel (0–12). Chips are placed locally; the server picks the pocket.
import React, { useCallback, useMemo, useState } from 'react';
import { Eraser, RotateCcw, Undo2 } from 'lucide-react';
import { money } from '../api.js';
import { GameShell, useHotkey } from '../shared/GameShell.js';
import { sfx } from '../shared/sfx.js';
import { useOpenPlayGame, useReducedMotion, wait, type BaseConfig } from '../shared/useOpenPlayGame.js';

interface WheelConfig extends BaseConfig { pockets: number; red: number[]; maxChips: number; bets: { id: string; label: string; numbers?: number[]; pays: number }[] }
interface SpinRes { roundId: string; pocket: number; color: 'green' | 'red' | 'black'; results: { bet: string; amount: number; win: number }[]; stake: number; payout: number; balance: number }

/** wheel order: alternate colours around the rim */
const ORDER = [0, 7, 2, 11, 4, 9, 6, 1, 12, 5, 10, 3, 8];
const CHIPS = [0.1, 0.5, 1, 5, 25, 100];
const SEG = 360 / ORDER.length;

export function PocketWheelGame({ onBack }: { onBack: () => void }) {
  const g = useOpenPlayGame<WheelConfig>('pocket-wheel');
  const reduced = useReducedMotion();
  const [chip, setChip] = useState(1);
  const [bets, setBets] = useState<Record<string, number>>({});
  const [undo, setUndo] = useState<Record<string, number>[]>([]);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [last, setLast] = useState<SpinRes | null>(null);
  const [recent, setRecent] = useState<number[]>([]);
  const cfg = g.config;
  const red = useMemo(() => new Set(cfg?.red ?? []), [cfg]);
  const colorOf = (n: number) => (n === 0 ? 'green' : red.has(n) ? 'red' : 'black');
  const total = Object.values(bets).reduce((a, b) => a + b, 0);
  const label = (id: string) => (id.startsWith('n:') ? id.slice(2) : cfg?.bets.find(b => b.id === id)?.label ?? id);

  const place = (id: string) => {
    if (spinning || !cfg) return;
    if (!bets[id] && Object.keys(bets).length >= cfg.maxChips) return;
    if (total + chip > cfg.limits.max + 1e-9) return;
    sfx.click();
    setUndo(u => [...u.slice(-30), bets]);
    setBets(b => ({ ...b, [id]: Math.round(((b[id] ?? 0) + chip) * 100) / 100 }));
    setLast(null);
  };

  const spin = useCallback(async () => {
    if (spinning || !total) return;
    setSpinning(true); setLast(null); sfx.spin();
    const res = await g.act<SpinRes>('spin', { bets: Object.entries(bets).map(([bet, amount]) => ({ bet, amount: amount.toFixed(2) })) });
    if (!res) return setSpinning(false);
    const idx = ORDER.indexOf(res.pocket);
    // rotate so the pocket's centre lands under the pointer at the top, adding whole turns
    setAngle(a => { const base = a - (a % 360) + 360 * (reduced ? 1 : 5); return base + (360 - idx * SEG - SEG / 2); });
    await wait(reduced ? 300 : 4200);
    setLast(res); setRecent(r => [res.pocket, ...r].slice(0, 14)); g.setLastWin(res.payout);
    if (res.payout > 0) sfx.win(); else sfx.lose();
    setSpinning(false);
    void g.loadHistory();
  }, [spinning, total, bets, g, reduced]);
  useHotkey('Space', () => void spin(), !!cfg);

  const winSet = new Set(last?.results.filter(r => r.win > 0).map(r => r.bet));
  const Spot = ({ id, className = '', children }: { id: string; className?: string; children: React.ReactNode }) => (
    <button className={`op-pw-spot ${className} ${winSet.has(id) ? 'is-win' : ''}`} onClick={() => place(id)} disabled={spinning} aria-label={`Bet on ${label(id)}`}>
      {children}{bets[id] ? <span className="op-pw-chip">{bets[id] < 1 ? bets[id].toFixed(2).slice(1) : bets[id]}</span> : null}
    </button>
  );

  return (
    <GameShell title={cfg?.name ?? 'Pocket Wheel 12'} theme="op-wheel" config={cfg} error={g.error} connected={g.connected} history={g.history} loggedIn={g.loggedIn}
      onBack={onBack} onRetry={() => void g.reload()} onOpenHistory={() => void g.loadHistory()}
      paytable={cfg && (
        <div className="op-paytable"><h3>Bets</h3>
          <table className="op-table"><thead><tr><th>Bet</th><th>Numbers</th><th>Pays</th></tr></thead><tbody>
            {cfg.bets.map(b => <tr key={b.id}><td>{b.label}</td><td className="op-muted">{b.numbers ? b.numbers.join(', ') : 'any one of 0–12'}</td><td><b>{b.pays}×</b></td></tr>)}
          </tbody></table>
        </div>
      )}>
      <div className="op-pw-stage">
        <div className="op-pw-wheel-wrap">
          <div className="op-pw-pointer" aria-hidden />
          <svg viewBox="-110 -110 220 220" className="op-pw-wheel" style={{ transform: `rotate(${angle}deg)`, transition: spinning ? `transform ${reduced ? 0.3 : 4}s cubic-bezier(.15,.8,.2,1)` : 'none' }} aria-hidden>
            <circle r="108" fill="#3b2a10" stroke="#e8c26a" strokeWidth="4" />
            {ORDER.map((n, i) => {
              const a0 = ((i * SEG - 90) * Math.PI) / 180, a1 = (((i + 1) * SEG - 90) * Math.PI) / 180, R = 100;
              const mid = (((i + 0.5) * SEG - 90) * Math.PI) / 180;
              const fill = n === 0 ? '#14a05a' : red.has(n) ? '#d02a3a' : '#1c2230';
              return (
                <g key={n}>
                  <path d={`M0 0 L${R * Math.cos(a0)} ${R * Math.sin(a0)} A${R} ${R} 0 0 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)}Z`} fill={fill} stroke="#e8c26a" strokeWidth="1.2" />
                  <text x={80 * Math.cos(mid)} y={80 * Math.sin(mid) + 5} textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff" transform={`rotate(${(i + 0.5) * SEG} ${80 * Math.cos(mid)} ${80 * Math.sin(mid)})`}>{n}</text>
                </g>
              );
            })}
            <circle r="46" fill="#2a1d08" stroke="#e8c26a" strokeWidth="3" />
            <circle r="18" fill="#e8c26a" />
            {Array.from({ length: 4 }, (_, i) => <rect key={i} x="-3" y="-44" width="6" height="30" fill="#e8c26a" transform={`rotate(${i * 45})`} />)}
          </svg>
          {last && <div className={`op-pw-result is-${last.color}`} role="status"><b>{last.pocket}</b><span>{last.payout > 0 ? `WIN $${money(last.payout)}` : 'No win'}</span></div>}
        </div>
        <div className="op-pw-recent" aria-label="Previous results">{recent.map((n, i) => <span key={i} className={`is-${colorOf(n)}`}>{n}</span>)}</div>
      </div>

      <div className="op-panel">
        <div className="op-pw-board">
          <Spot id="n:0" className="is-zero">0</Spot>
          <div className="op-pw-nums">
            {[3, 2, 1].map(row => [0, 1, 2, 3].map(col => { const n = col * 3 + row; return <Spot key={n} id={`n:${n}`} className={`is-${colorOf(n)}`}>{n}</Spot>; }))}
          </div>
          <div className="op-pw-cols">{['c3', 'c2', 'c1'].map(c => <Spot key={c} id={c}>3×</Spot>)}</div>
        </div>
        <div className="op-pw-outside">
          {['q1', 'q2', 'q3', 'low', 'odd', 'red', 'black', 'even', 'high'].map(id => <Spot key={id} id={id} className={id === 'red' ? 'is-red' : id === 'black' ? 'is-black' : ''}>{label(id)}</Spot>)}
        </div>
        <div className="op-pw-chips" role="radiogroup" aria-label="Chip value">
          {CHIPS.filter(c => !cfg || (c >= cfg.limits.min && c <= cfg.limits.max)).map(c => (
            <button key={c} role="radio" aria-checked={chip === c} className={`op-pw-chipbtn ${chip === c ? 'is-on' : ''}`} onClick={() => setChip(c)}>{c < 1 ? c.toFixed(2).slice(1) : c}</button>
          ))}
        </div>
        <div className="op-keno-tools">
          <button className="op-btn op-btn-ghost" onClick={() => { const p = undo[undo.length - 1]; if (p) { setBets(p); setUndo(u => u.slice(0, -1)); } }} disabled={spinning || !undo.length}><Undo2 className="w-4 h-4" /> Undo</button>
          <button className="op-btn op-btn-ghost" onClick={() => { setUndo(u => [...u, bets]); setBets({}); }} disabled={spinning || !total}><Eraser className="w-4 h-4" /> Clear</button>
          <button className="op-btn op-btn-ghost" onClick={() => { if (cfg && total * 2 <= cfg.limits.max) { setUndo(u => [...u, bets]); setBets(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * 2]))); } }} disabled={spinning || !total}><RotateCcw className="w-4 h-4" /> Double</button>
        </div>
        <div className="op-bet-meta"><span>Total bet <b>${money(total)}</b></span><span>Balance <b>${money(g.balance)}</b></span><span>Last win <b>{g.lastWin === null ? '—' : `$${money(g.lastWin)}`}</b></span></div>
        <button className="op-btn op-btn-main" onClick={() => void spin()} disabled={spinning || !total || g.busy}>{spinning ? 'Spinning…' : 'Spin'}</button>
      </div>
    </GameShell>
  );
}
