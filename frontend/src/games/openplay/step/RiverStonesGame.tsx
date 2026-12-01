// River Stones — step and cash out. Every hop is decided by the server when it is requested; nothing is hidden client-side.
import React, { useCallback, useEffect, useState } from 'react';
import { Footprints, HandCoins } from 'lucide-react';
import { money } from '../api.js';
import { BetPanel, GameShell, useHotkey } from '../shared/GameShell.js';
import { sfx } from '../shared/sfx.js';
import { useOpenPlayGame, useReducedMotion, wait, type BaseConfig } from '../shared/useOpenPlayGame.js';

interface Diff { id: string; safeChance: number; multipliers: number[] }
interface RiverConfig extends BaseConfig { steps: number; difficulties: Diff[]; rtp: number }
interface Session { roundId: string; difficulty: string; amount: number; steps: number; multiplier: number; nextMultiplier: number | null; cashout: number }
interface StepRes { result: 'crocodile' | 'crossed' | 'safe' | 'cashout'; stone: number; session: Session | null; payout?: number; balance: number }

const W = 720, H = 300, BANK = 70;

/** Original explorer: round hat, backpack, simple shapes. */
function Explorer({ x, y, hop }: { x: number; y: number; hop: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className={hop ? 'op-rs-hop' : ''}>
      <ellipse cx="0" cy="34" rx="16" ry="4" fill="#0006" />
      <rect x="-12" y="2" width="9" height="18" rx="3" fill="#8a5a2b" />
      <rect x="-6" y="0" width="16" height="22" rx="6" fill="#2f8f6a" />
      <rect x="-5" y="20" width="5" height="12" rx="2" fill="#30343f" /><rect x="3" y="20" width="5" height="12" rx="2" fill="#30343f" />
      <circle cx="2" cy="-8" r="9" fill="#f2c79a" />
      <circle cx="5" cy="-9" r="1.4" fill="#222" />
      <ellipse cx="2" cy="-15" rx="15" ry="3.5" fill="#c99a4a" /><path d="M-7 -15 Q2 -30 11 -15Z" fill="#d9ad5c" />
      <rect x="-7" y="-18" width="18" height="3" fill="#7a4f1d" />
    </g>
  );
}

function Croc({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="op-rs-croc">
      <path d="M-34 6 Q-10 -14 26 -4 L40 0 L26 6 Q0 16 -34 6Z" fill="#3f7d3a" stroke="#234d21" strokeWidth="2" />
      <path d="M8 2 L40 0" stroke="#234d21" strokeWidth="2" />
      {[12, 18, 24, 30].map(t => <path key={t} d={`M${t} 1 l2 4 l2 -4`} fill="#fff" />)}
      <circle cx="4" cy="-7" r="4" fill="#cde86a" /><circle cx="5" cy="-7" r="1.6" fill="#111" />
      {[-24, -14, -4].map(t => <path key={t} d={`M${t} -4 l4 -6 l4 6`} fill="#2f6a2c" />)}
    </g>
  );
}

export function RiverStonesGame({ onBack }: { onBack: () => void }) {
  const g = useOpenPlayGame<RiverConfig, { session: Session | null }>('river-stones');
  const reduced = useReducedMotion();
  const [amount, setAmount] = useState('1.00');
  const [difficulty, setDifficulty] = useState('medium');
  const [session, setSession] = useState<Session | null>(null);
  const [pos, setPos] = useState(0);
  const [hop, setHop] = useState(false);
  const [croc, setCroc] = useState<number | null>(null);
  const [msg, setMsg] = useState('Pick a difficulty and start crossing.');
  const [moving, setMoving] = useState(false);
  const cfg = g.config;
  const steps = cfg?.steps ?? 8;
  const diff = cfg?.difficulties.find(d => d.id === (session?.difficulty ?? difficulty));

  useEffect(() => {
    const s = g.state?.session;
    if (s) { setSession(s); setDifficulty(s.difficulty); setPos(s.steps); setCroc(null); setMsg('Crossing resumed — hop or cash out.'); }
  }, [g.state]);

  const stoneX = (i: number) => BANK + ((W - 2 * BANK) * (i - 0.5)) / steps; // i = 1..steps
  const px = pos === 0 ? BANK / 2 : pos > steps ? W - BANK / 2 : stoneX(pos);

  const start = useCallback(async () => {
    setMoving(true); setCroc(null); setPos(0);
    const r = await g.act<{ session: Session; balance?: number }>('start', { amount, difficulty });
    setMoving(false);
    if (!r) return;
    sfx.bet(); setSession(r.session); g.setLastWin(0); setMsg('Hop to the first stone!');
  }, [g, amount, difficulty]);

  const step = useCallback(async () => {
    if (!session) return;
    setMoving(true);
    const r = await g.act<StepRes>('step');
    if (!r) return setMoving(false);
    setHop(true); sfx.hop(); setPos(r.stone);
    await wait(reduced ? 60 : 420);
    setHop(false);
    if (r.result === 'crocodile') {
      setCroc(r.stone); sfx.splash(); setSession(null); setMsg(`A crocodile at stone ${r.stone}! Stake lost.`); void g.loadHistory();
    } else if (r.result === 'crossed') {
      setPos(steps + 1); sfx.bigWin(); setSession(null); g.setLastWin(r.payout ?? 0); setMsg(`Crossed the river! Won $${money(r.payout ?? 0)}.`); void g.loadHistory();
    } else { setSession(r.session); sfx.tick(); setMsg(`Safe on stone ${r.stone}. Cash out $${money(r.session?.cashout ?? 0)} or keep going.`); }
    setMoving(false);
  }, [g, session, reduced, steps]);

  const cashout = useCallback(async () => {
    if (!session || session.steps === 0) return;
    setMoving(true);
    const r = await g.act<StepRes>('cashout');
    setMoving(false);
    if (!r) return;
    sfx.win(); setSession(null); g.setLastWin(r.payout ?? 0); setMsg(`Cashed out $${money(r.payout ?? 0)} at stone ${r.stone}.`); void g.loadHistory();
  }, [g, session]);

  useHotkey('Space', () => void (session ? step() : start()), !!cfg && !moving);
  useHotkey('KeyC', () => void cashout(), !!session && !moving);

  return (
    <GameShell title={cfg?.name ?? 'River Stones'} theme="op-river" config={cfg} error={g.error} connected={g.connected} history={g.history} loggedIn={g.loggedIn}
      onBack={onBack} onRetry={() => void g.reload()} onOpenHistory={() => void g.loadHistory()}
      paytable={cfg && (
        <div className="op-paytable"><h3>Multiplier per stone</h3>
          <div className="op-scroll-x"><table className="op-table"><thead><tr><th>Difficulty</th><th>Safe</th>{Array.from({ length: steps }, (_, i) => <th key={i}>{i + 1}</th>)}</tr></thead><tbody>
            {cfg.difficulties.map(d => <tr key={d.id}><td className="capitalize">{d.id}</td><td>{Math.round(d.safeChance * 100)}%</td>{d.multipliers.slice(1).map((m, i) => <td key={i}>{m}×</td>)}</tr>)}
          </tbody></table></div>
        </div>
      )}>
      <div className="op-rs-stage">
        <svg viewBox={`0 0 ${W} ${H}`} className="op-rs-svg" role="img" aria-label={`Explorer on stone ${pos} of ${steps}`}>
          <defs>
            <linearGradient id="rs-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d6f8f" /><stop offset="1" stopColor="#0d3a52" /></linearGradient>
            {([['rs-st', '#eef1f5', '#8d9299', '#3a3f48'], ['rs-moss', '#e6ffc0', '#8fbf5a', '#3a5a1c'], ['rs-red', '#a86060', '#4a2020', '#1a0808']] as const).map(([id, c0, c1, c2]) => (
              <radialGradient key={id} id={id} cx="40%" cy="28%" r="75%"><stop offset="0" stopColor={c0} /><stop offset=".55" stopColor={c1} /><stop offset="1" stopColor={c2} /></radialGradient>
            ))}
            <linearGradient id="rs-bank" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3f7a2a" /><stop offset=".7" stopColor="#5b8a3a" /><stop offset="1" stopColor="#2a4a18" /></linearGradient>
          </defs>
          <rect width={W} height={H} fill="url(#rs-water)" />
          {!reduced && [60, 120, 190, 250].map((y, i) => <path key={y} className="op-rs-wave" style={{ animationDelay: `${i * 0.7}s` }} d={`M0 ${y} q30 -8 60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0 t60 0`} stroke="#ffffff22" strokeWidth="3" fill="none" />)}
          <rect width={BANK} height={H} fill="url(#rs-bank)" /><rect x={W - BANK} width={BANK} height={H} fill="url(#rs-bank)" />
          <path d={`M${BANK} 0 V${H}`} stroke="#c8b27a" strokeWidth="6" /><path d={`M${W - BANK} 0 V${H}`} stroke="#c8b27a" strokeWidth="6" />
          <text x={W - BANK / 2} y="36" textAnchor="middle" fontSize="22">🏁</text>
          {Array.from({ length: steps }, (_, k) => {
            const i = k + 1, x = stoneX(i), passed = session ? i <= session.steps : pos > steps ? true : i < (croc ?? pos + 1) && pos >= i;
            const m = diff?.multipliers[i];
            return (
              <g key={i}>
                <ellipse cx={x + 2} cy={H / 2 + 41} rx="34" ry="11" fill="#04202e" opacity=".55" />
                <ellipse cx={x} cy={H / 2 + 38} rx="31" ry="13" fill="#2a2e36" />
                <ellipse cx={x} cy={H / 2 + 33} rx="30" ry="13" fill={croc === i ? 'url(#rs-red)' : passed ? 'url(#rs-moss)' : 'url(#rs-st)'} />
                <ellipse cx={x - 8} cy={H / 2 + 28} rx="11" ry="3.5" fill="#fff" opacity=".35" />
                <path d={`M${x - 30} ${H / 2 + 42} q15 6 30 0 t30 0`} stroke="#ffffff55" strokeWidth="1.5" fill="none" />
                <text x={x} y={H / 2 + 80} textAnchor="middle" fontSize="15" fontWeight="800" fill={session && i === session.steps + 1 ? '#ffe27a' : '#fff'}>{m ? `${m}×` : ''}</text>
              </g>
            );
          })}
          {croc !== null && <Croc x={stoneX(croc)} y={H / 2 + 30} />}
          {croc === null && <Explorer x={px} y={H / 2 - 2} hop={hop && !reduced} />}
        </svg>
        <div className="op-rs-ladder" aria-label="Multiplier ladder">
          {diff?.multipliers.slice(1).map((m, i) => <span key={i} className={session && i + 1 === session.steps ? 'is-on' : session && i + 1 === session.steps + 1 ? 'is-next' : ''}>{m}×</span>)}
        </div>
        <p className="op-win-strip" aria-live="polite">{msg}</p>
      </div>

      <div className="op-panel">
        <div className="op-rs-diff" role="radiogroup" aria-label="Difficulty">
          {cfg?.difficulties.map(d => (
            <button key={d.id} role="radio" aria-checked={difficulty === d.id} className={`op-chip ${difficulty === d.id ? 'is-on' : ''}`} disabled={!!session || moving} onClick={() => setDifficulty(d.id)}>
              <span className="capitalize">{d.id}</span> <small>{Math.round(d.safeChance * 100)}%</small>
            </button>
          ))}
        </div>
        {cfg && <BetPanel value={session ? session.amount.toFixed(2) : amount} onChange={setAmount} limits={cfg.limits} balance={g.balance} lastWin={g.lastWin} disabled={!!session || moving} />}
        {session ? (
          <div className="op-rs-actions">
            <button className="op-btn op-btn-main" onClick={() => void step()} disabled={moving || g.busy}><Footprints className="w-5 h-5" /> Hop {session.nextMultiplier ? `→ ${session.nextMultiplier}×` : ''}</button>
            <button className="op-btn op-btn-cash" onClick={() => void cashout()} disabled={moving || g.busy || session.steps === 0}><HandCoins className="w-5 h-5" /> Cash out ${money(session.cashout)}</button>
          </div>
        ) : (
          <button className="op-btn op-btn-main" onClick={() => void start()} disabled={moving || g.busy}>Start crossing</button>
        )}
        <p className="op-muted text-xs">Space = start / hop · C = cash out</p>
      </div>
    </GameShell>
  );
}
