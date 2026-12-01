// Keno UI for Lantern Draw (player starts the draw) and Comet Draw (shared draw every 40 s).
// Numbers are drawn on the server; the board only reveals them.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Shuffle, Sparkles, X } from 'lucide-react';
import { money } from '../api.js';
import { BetPanel, GameShell, useHotkey } from '../shared/GameShell.js';
import { sfx } from '../shared/sfx.js';
import { cryptoInt, useOpenPlayGame, useReducedMotion, wait, type BaseConfig } from '../shared/useOpenPlayGame.js';

interface Paytable { picks: number; rtp: number; pays: { hits: number; multiplier: number; probability: number }[] }
interface KenoConfig extends BaseConfig { numbers: number; drawn: number; maxPicks: number; paytables: Paytable[]; bettingSeconds?: number; drawSeconds?: number }
interface Ticket { roundId: string; picks: number[]; amount: number; status: 'open' | 'settled'; hits: number[] | null; multiplier: number | null; payout: number | null }
interface CometRound { id: string; phase: 'betting' | 'drawing'; hash: string; bettingEndsAt: number; drawEndsAt: number; serverNow: number; drawn: number[] | null; tickets: number }
interface CometState { round: CometRound; history: { id: string; drawn: number[]; hash: string; seed: string }[]; myTicket: Ticket | null }
interface DrawRes { roundId: string; picks: number[]; drawn: number[]; hits: number[]; multiplier: number; stake: number; payout: number; balance: number }

export function KenoGame({ gameId, onBack }: { gameId: 'lantern-draw' | 'comet-draw'; onBack: () => void }) {
  const shared = gameId === 'comet-draw';
  const g = useOpenPlayGame<KenoConfig, CometState>(gameId);
  const reduced = useReducedMotion();
  const [amount, setAmount] = useState('1.00');
  const [picks, setPicks] = useState<number[]>([]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(0);
  const [outcome, setOutcome] = useState<{ hits: number; multiplier: number; payout: number } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [round, setRound] = useState<CometRound | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [history, setHistory] = useState<CometState['history']>([]);
  const [, force] = useState(0);
  const offset = useRef(0);
  const cfg = g.config;
  const max = cfg?.maxPicks ?? 10;

  // ---- Comet Draw: shared round over the socket ----
  const roundRef = useRef<CometRound | null>(null);
  const applyRound = useCallback((r: CometRound) => {
    offset.current = r.serverNow - Date.now();
    const prev = roundRef.current;
    if (prev && prev.id !== r.id) {
      setDrawn([]); setRevealed(0);
      const d = prev.drawn;
      if (d) setHistory(h => (h[0]?.id === prev.id ? h : [{ id: prev.id, drawn: d, hash: prev.hash, seed: '' }, ...h].slice(0, 30)));
    }
    roundRef.current = r.drawn || !prev || prev.id !== r.id ? r : { ...r, drawn: prev.drawn };
    setRound(r);
    if (r.phase === 'drawing' && r.drawn) setDrawn(r.drawn);
  }, []);
  useEffect(() => {
    if (!shared || !g.state) return;
    applyRound(g.state.round);
    setHistory(g.state.history);
    setTicket(g.state.myTicket);
    if (g.state.myTicket) setPicks(g.state.myTicket.picks);
  }, [g.state, shared, applyRound]);
  useEffect(() => {
    if (!shared || !g.socket) return;
    const onRound = (r: CometRound) => {
      applyRound(r);
      if (r.phase === 'betting') setTicket(t => (t && t.roundId !== r.id ? null : t));    };
    const onTicket = (t: Ticket) => {
      setTicket(t);
      setOutcome({ hits: t.hits?.length ?? 0, multiplier: t.multiplier ?? 0, payout: t.payout ?? 0 });
      g.setLastWin(t.payout ?? 0);
      if ((t.payout ?? 0) > 0) sfx.win(); else sfx.lose();
      void g.loadHistory();
    };
    g.socket.on('openplay:comet-draw:round', onRound);
    g.socket.on('openplay:comet-draw:ticket', onTicket);
    return () => { g.socket?.off('openplay:comet-draw:round', onRound); g.socket?.off('openplay:comet-draw:ticket', onTicket); };
  }, [shared, g.socket, applyRound]); // eslint-disable-line react-hooks/exhaustive-deps

  // clock: countdown + progressive reveal during the shared draw
  useEffect(() => {
    if (!shared) return;
    const t = setInterval(() => {
      force(x => x + 1);
      const r = round;
      if (r?.phase === 'drawing' && drawn.length) {
        const now = Date.now() + offset.current;
        const span = (r.drawEndsAt - r.bettingEndsAt) * 0.85;
        const n = reduced ? drawn.length : Math.min(drawn.length, Math.floor(((now - r.bettingEndsAt) / span) * drawn.length) + 1);
        setRevealed(prev => { if (n > prev) sfx.tick(); return Math.max(prev, n); });
      }
    }, 100);
    return () => clearInterval(t);
  }, [shared, round, drawn, reduced]);

  const toggle = (n: number) => {
    if (drawing || (shared && ticket)) return;
    sfx.click();
    setOutcome(null);
    if (!shared) { setDrawn([]); setRevealed(0); }
    setPicks(p => (p.includes(n) ? p.filter(x => x !== n) : p.length >= max ? p : [...p, n].sort((a, b) => a - b)));
  };
  const quickPick = () => {
    if (drawing || (shared && ticket) || !cfg) return;
    const count = picks.length || 5;
    const set = new Set<number>();
    while (set.size < count) set.add(1 + cryptoInt(cfg.numbers));
    setPicks([...set].sort((a, b) => a - b)); setOutcome(null); if (!shared) { setDrawn([]); setRevealed(0); }
  };
  const clear = () => { if (!drawing && !(shared && ticket)) { setPicks([]); setOutcome(null); } };

  const play = useCallback(async () => {
    if (!picks.length || drawing) return;
    if (shared) {
      const res = await g.act<{ ticket: Ticket; balance?: number }>('buy', { amount, picks });
      if (res) { setTicket(res.ticket); setOutcome(null); sfx.bet(); }
      return;
    }
    setDrawing(true); setOutcome(null); setDrawn([]); setRevealed(0);
    const res = await g.act<DrawRes>('draw', { amount, picks });
    if (!res) return setDrawing(false);
    setDrawn(res.drawn);
    for (let i = 1; i <= res.drawn.length; i++) {
      setRevealed(i);
      if (!reduced) { picks.includes(res.drawn[i - 1]) ? sfx.coin() : sfx.tick(); await wait(90); }
    }
    setOutcome({ hits: res.hits.length, multiplier: res.multiplier, payout: res.payout });
    g.setLastWin(res.payout);
    if (res.payout > 0) sfx.win(); else sfx.lose();
    setDrawing(false);
    void g.loadHistory();
  }, [picks, drawing, shared, g, amount, reduced]);
  const cancel = async () => { if (await g.act('cancel')) { setTicket(null); sfx.click(); } };
  useHotkey('Space', () => void play(), !!cfg);

  const shown = new Set(drawn.slice(0, revealed));
  const table = cfg?.paytables.find(t => t.picks === picks.length);
  const now = Date.now() + offset.current;
  const countdown = round ? Math.max(0, Math.ceil(((round.phase === 'betting' ? round.bettingEndsAt : round.drawEndsAt) - now) / 1000)) : 0;
  const myHits = picks.filter(p => shown.has(p)).length;
  const locked = drawing || (shared && !!ticket);

  const paytable = useMemo(() => cfg && (
    <div className="op-paytable">
      <h3>Paytables (× stake, by numbers picked)</h3>
      <div className="op-keno-tables">
        {cfg.paytables.map(t => (
          <table key={t.picks} className="op-table"><caption>{t.picks} pick{t.picks > 1 ? 's' : ''} · RTP {(t.rtp * 100).toFixed(2)}%</caption>
            <tbody>{t.pays.map(p => <tr key={p.hits}><td>{p.hits} hit{p.hits === 1 ? '' : 's'}</td><td><b>{p.multiplier}×</b></td><td className="op-muted">1 in {Math.round(1 / p.probability).toLocaleString()}</td></tr>)}</tbody>
          </table>
        ))}
      </div>
    </div>
  ), [cfg]);

  return (
    <GameShell title={cfg?.name ?? 'Keno'} theme={`op-keno ${shared ? 'op-theme-comet' : 'op-theme-lantern'}`} config={cfg} error={g.error} connected={g.connected}
      history={g.history} loggedIn={g.loggedIn} onBack={onBack} onRetry={() => void g.reload()} onOpenHistory={() => void g.loadHistory()} paytable={paytable}>
      <div className="op-keno-stage">
        {shared && round && (
          <div className={`op-keno-clock ${round.phase}`} role="status">
            <Sparkles className="w-4 h-4" />
            {round.phase === 'betting' ? <>Tickets close in <b>{countdown}s</b></> : <>Drawing… <b>{Math.min(revealed, 20)}/20</b></>}
            <span className="op-muted text-[11px] ml-auto truncate" title={round.hash}>hash {round.hash.slice(0, 10)}…</span>
          </div>
        )}
        <div className="op-keno-board" role="grid" aria-label="Keno numbers">
          {Array.from({ length: cfg?.numbers ?? 80 }, (_, i) => i + 1).map(n => {
            const picked = picks.includes(n), hit = shown.has(n);
            return (
              <button key={n} role="gridcell" aria-pressed={picked} disabled={locked && !picked}
                className={`op-keno-n ${picked ? 'is-pick' : ''} ${hit ? 'is-drawn' : ''} ${picked && hit ? 'is-hit' : ''} ${reduced ? '' : 'can-anim'}`}
                onClick={() => toggle(n)}>{n}</button>
            );
          })}
        </div>
        <div className="op-win-strip" aria-live="polite">
          {outcome ? (outcome.payout > 0 ? <span><b className="text-emerald-300">{outcome.hits} hits · {outcome.multiplier}× · WIN ${money(outcome.payout)}</b></span> : <span className="op-muted">{outcome.hits} hit{outcome.hits === 1 ? '' : 's'} — no win</span>)
            : drawn.length && revealed ? <span>{myHits} of {picks.length} hit so far</span>
            : <span className="op-muted">{picks.length ? `${picks.length} of ${max} picked` : `Pick 1–${max} numbers`}</span>}
        </div>
        {shared && history.length > 0 && (
          <div className="op-keno-hist" aria-label="Previous draws">
            {history.slice(0, 6).map(h => <span key={h.id} title={h.seed ? `seed ${h.seed}` : `hash ${h.hash}`}>{h.drawn.slice().sort((a, b) => a - b).join(' · ')}</span>)}
          </div>
        )}
      </div>
      <div className="op-panel">
        {cfg && <BetPanel value={amount} onChange={setAmount} limits={cfg.limits} balance={g.balance} lastWin={g.lastWin} disabled={locked} />}
        <div className="op-keno-tools">
          <button className="op-btn op-btn-ghost" onClick={quickPick} disabled={locked}><Shuffle className="w-4 h-4" /> Quick pick</button>
          <button className="op-btn op-btn-ghost" onClick={clear} disabled={locked || !picks.length}><Eraser className="w-4 h-4" /> Clear</button>
        </div>
        {table && (
          <div className="op-keno-pay">
            {table.pays.map(p => <span key={p.hits} className={outcome && outcome.hits === p.hits ? 'is-on' : ''}>{p.hits}<small>hits</small><b>{p.multiplier}×</b></span>)}
          </div>
        )}
        {shared && ticket ? (
          <div className="op-ticket">
            <span>Ticket ${money(ticket.amount)} · {ticket.picks.length} picks{ticket.status === 'settled' ? ` · ${ticket.hits?.length ?? 0} hits · $${money(ticket.payout ?? 0)}` : ''}</span>
            {round?.phase === 'betting' && ticket.roundId === round.id && <button className="op-btn op-btn-ghost" onClick={() => void cancel()}><X className="w-4 h-4" /> Cancel</button>}
          </div>
        ) : (
          <button className="op-btn op-btn-main" onClick={() => void play()} disabled={!picks.length || drawing || g.busy || (shared && round?.phase !== 'betting')}>
            {shared ? (round?.phase === 'betting' ? 'Buy ticket' : 'Wait for next draw') : drawing ? 'Drawing…' : 'Draw'}
          </button>
        )}
      </div>
    </GameShell>
  );
}
