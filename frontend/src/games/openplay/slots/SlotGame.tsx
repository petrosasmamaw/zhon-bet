// One slot shell for all 9 OpenPlay slots. Reels are rendered by pixi-reels (MIT, schmooky/pixi-reels);
// the server decides every stop. The client only animates the grid it is given.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Application, Texture } from 'pixi.js';
// pixi's no-eval shader/uniform path: the production CSP forbids 'unsafe-eval' (see vite.config.ts)
import 'pixi.js/unsafe-eval';
import { gsap } from 'gsap';
import { ReelSetBuilder, SpeedPresets, SpriteSymbol, type ReelSet } from 'pixi-reels';
import { Gauge, Play, Repeat, Square, Zap } from 'lucide-react';
import { money } from '../api.js';
import { BetPanel, GameShell, useHotkey } from '../shared/GameShell.js';
import { sfx } from '../shared/sfx.js';
import { useOpenPlayGame, useReducedMotion, wait, type BaseConfig } from '../shared/useOpenPlayGame.js';
import { SLOT_THEMES, symbolSvg, symbolUrl } from './art.js';

interface SlotSymbol { id: string; name: string; kind: 'wild' | 'scatter' | null; pays: Record<string, number> | null }
interface SlotConfig extends BaseConfig {
  paytable: {
    reels: number; rows: number; mode: 'lines' | 'ways'; lines: number[][] | null; units: number; payUnit: string;
    symbols: SlotSymbol[]; scatterPays: Record<string, number> | null;
    freeSpins: { trigger: number; spins: number; multiplier: number } | null;
    multiplier: { values: number[]; chances: number[] } | null; expandingWildReels: number[] | null; minRun: number; rtp: number;
  };
}
interface FreeSpinsView { left: number; total: number; multiplier: number; amount: number; totalWin: number; done?: boolean }
interface Win { line: number | null; symbol: string; count: number; pay: number; positions: [number, number][] }
interface SpinRes {
  roundId: string; free: boolean; grid: string[][]; landed: string[][]; expanded: number[]; wins: Win[];
  scatter: { count: number; positions: [number, number][] }; multiplier: number; triggered: boolean;
  stake: number; payout: number; freeSpins: FreeSpinsView | null; balance: number;
}
interface AutoCfg { count: number; lossLimit: number; winLimit: number; stopOnFeature: boolean }

const CELL = 132, GAP = 8;

/** SVG → canvas → pixi texture (keeps the art crisp at 2× density). */
async function texture(svg: string, px: number): Promise<Texture> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = px;
  c.getContext('2d')!.drawImage(img, 0, 0, px, px);
  return Texture.from(c);
}

/** crypto-backed float for the reel filler animation (visual only; results come from the server). */
const fillerRng = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };

export function SlotGame({ gameId, onBack }: { gameId: string; onBack: () => void }) {
  const g = useOpenPlayGame<SlotConfig, { freeSpins: FreeSpinsView | null }>(gameId);
  const theme = SLOT_THEMES[gameId];
  const reduced = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const reels = useRef<ReelSet | null>(null);
  const [ready, setReady] = useState(false);
  const [amount, setAmount] = useState('1.00');
  const [spinning, setSpinning] = useState(false);
  const [turbo, setTurbo] = useState(false);
  const [result, setResult] = useState<SpinRes | null>(null);
  const [lineIx, setLineIx] = useState(-1);
  const [fs, setFs] = useState<FreeSpinsView | null>(null);
  const [fsTotal, setFsTotal] = useState<{ win: number; spins: number } | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [auto, setAuto] = useState<(AutoCfg & { left: number; start: number }) | null>(null);
  const [autoForm, setAutoForm] = useState<AutoCfg>({ count: 25, lossLimit: 50, winLimit: 0, stopOnFeature: true });
  const quick = useRef(false);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const cfg = g.config?.paytable;

  // resume unfinished free spins after a refresh / reconnect
  useEffect(() => { if (g.state?.freeSpins) setFs(g.state.freeSpins); }, [g.state]);

  // ---- pixi-reels setup ----
  useEffect(() => {
    if (!cfg || !host.current) return;
    let dead = false;
    const app = new Application();
    const w = cfg.reels * CELL + (cfg.reels - 1) * GAP, h = 3 * CELL + 2 * GAP;
    const init = app.init({ width: w, height: h, backgroundAlpha: 0, antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true });
    void init.then(async () => {
      const ids = cfg.symbols.map(s => s.id);
      const tex = Object.fromEntries(await Promise.all(ids.map(async id => [id, await texture(symbolSvg(gameId, id), CELL * 2)] as const)));
      if (dead) return;
      const rs = new ReelSetBuilder()
        .reels(cfg.reels).visibleCells(3).symbolSize(CELL, CELL).symbolGap(GAP, GAP)
        .symbols(r => ids.forEach(id => r.register(id, SpriteSymbol, { textures: { [id]: tex[id] } })))
        .weights(Object.fromEntries(ids.map(id => [id, cfg.symbols.find(s => s.id === id)?.kind ? 3 : 10])))
        .speed('normal', SpeedPresets.NORMAL)
        .speed('turbo', SpeedPresets.TURBO)
        .initialSpeed('normal')
        .rng(fillerRng)
        .gsap(gsap)
        .ticker(app.ticker)
        .build();
      app.stage.addChild(rs);
      app.canvas.classList.add('op-reels-canvas');
      host.current?.prepend(app.canvas);
      reels.current = rs;
      setReady(true);
    });
    return () => {
      dead = true;
      setReady(false);
      void init.then(() => { reels.current?.destroy(); reels.current = null; app.destroy(true, { children: true, texture: true }); });
    };
  }, [cfg, gameId]);

  useEffect(() => { reels.current?.setSpeed(turbo || reduced ? 'turbo' : 'normal'); }, [turbo, reduced, ready]);

  // cycle the winning lines after each spin
  useEffect(() => {
    if (!result?.wins.length) return setLineIx(-1);
    setLineIx(-1);
    if (result.wins.length < 2) return;
    let i = -1;
    const t = setInterval(() => { i = (i + 1) % result.wins.length; setLineIx(i); }, reduced ? 2500 : 1400);
    return () => clearInterval(t);
  }, [result, reduced]);

  const spinOnce = useCallback(async (): Promise<SpinRes | null> => {
    const rs = reels.current;
    if (!rs || !cfg) return null;
    quick.current = false;
    setSpinning(true);
    setResult(null);
    rs.spotlight.hide();
    sfx.spin();
    const run = rs.spin();
    const res = await g.act<SpinRes>('spin', { amount });
    if (!res) {
      rs.setResult(rs.getVisibleGrid().map(visible => ({ visible })));
      rs.slamStop();
      await run.catch(() => undefined);
      setSpinning(false);
      return null;
    }
    rs.setResult(res.landed.map(visible => ({ visible })));
    if (quick.current || reduced) rs.slamStop();
    await run.catch(() => undefined);
    sfx.stop();
    if (res.expanded.length) {
      sfx.feature();
      for (const r of res.expanded) for (let c = 0; c < 3; c++) rs.setSymbolAt(r, c, res.grid[r][c]);
    }
    setResult(res);
    g.setLastWin(res.payout);
    const cells = [...res.wins.flatMap(w => w.positions), ...(res.scatter.count >= 3 ? res.scatter.positions : [])];
    if (cells.length) void rs.spotlight.show(cells.map(([reelIndex, cellIndex]) => ({ reelIndex, cellIndex })), { dimAmount: 0.5, playWinAnimation: !reduced });
    const stake = res.free ? res.freeSpins?.amount ?? 0 : res.stake;
    if (res.payout >= stake * 10 && res.payout > 0) sfx.bigWin(); else if (res.payout > 0) sfx.win();
    if (res.triggered) { sfx.feature(); setFsTotal(null); }
    if (res.freeSpins) {
      setFs(res.freeSpins.done ? null : res.freeSpins);
      if (res.freeSpins.done) setFsTotal({ win: res.freeSpins.totalWin, spins: res.freeSpins.total });
    }
    setSpinning(false);
    void g.loadHistory();
    return res;
  }, [g, amount, cfg, reduced]);

  const press = useCallback(() => {
    if (spinning) { quick.current = true; reels.current?.slamStop(); return; }
    if (autoRef.current) { setAuto(null); return; }
    void spinOnce();
  }, [spinning, spinOnce]);
  useHotkey('Space', press, ready);

  // autoplay loop with stop limits
  useEffect(() => {
    if (!auto || spinning || !ready) return;
    let cancelled = false;
    void (async () => {
      await wait(turbo || reduced ? 120 : 380);
      if (cancelled || !autoRef.current) return;
      const a = autoRef.current;
      if (a.left <= 0 && !fs) return setAuto(null);
      const res = await spinOnce();
      if (!res) return setAuto(null);
      const lost = a.start - res.balance;
      const stop = (a.lossLimit > 0 && lost >= a.lossLimit) || (a.winLimit > 0 && res.payout >= a.winLimit) || (a.stopOnFeature && res.triggered);
      setAuto(cur => (!cur || stop ? null : { ...cur, left: res.free ? cur.left : cur.left - 1 }));
    })();
    return () => { cancelled = true; };
  }, [auto?.left, spinning, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const win = result?.wins[lineIx];
  const shown = win ? [win] : result?.wins ?? [];
  const W = cfg ? cfg.reels * CELL + (cfg.reels - 1) * GAP : 0, H = 3 * CELL + 2 * GAP;
  const cx = (r: number) => r * (CELL + GAP) + CELL / 2, cy = (c: number) => c * (CELL + GAP) + CELL / 2;
  const totalBet = fs ? fs.amount : Number(amount) || 0;
  const winStake = result ? (result.free ? result.freeSpins?.amount ?? 0 : result.stake) : 0;
  const bigTier = result && winStake > 0 && result.payout > 0 ? (result.payout >= winStake * 25 ? 'mega' : result.payout >= winStake * 10 ? 'big' : null) : null;

  const paytable = useMemo(() => cfg && <SlotPaytable gameId={gameId} cfg={cfg} />, [cfg, gameId]);

  return (
    <GameShell title={g.config?.name ?? 'Slot'} theme={`op-slot op-theme-${gameId}`} config={g.config} error={g.error} connected={g.connected}
      history={g.history} loggedIn={g.loggedIn} onBack={onBack} onRetry={() => void g.reload()} onOpenHistory={() => void g.loadHistory()} paytable={paytable}>
      <div className="op-slot-stage" style={{ ['--op-a' as string]: theme.accent, ['--op-f' as string]: theme.frame, ['--op-bg1' as string]: theme.bg, ['--op-bg2' as string]: theme.bg2 }}>
        <div className="op-slot-info">
          {cfg && <span>{cfg.mode === 'ways' ? `${3 ** cfg.reels} ways` : `${cfg.lines?.length} lines`}{cfg.freeSpins ? ' · free spins' : ''}{cfg.multiplier ? ' · win multiplier' : ''}{cfg.expandingWildReels ? ' · expanding wilds' : ''}</span>}
          <span>RTP {cfg ? (cfg.rtp * 100).toFixed(2) : '—'}%</span>
        </div>
        {fs && <div className="op-fs-banner" role="status">FREE SPINS · {fs.left} of {fs.total} left · wins ×{fs.multiplier} · total ${money(fs.totalWin)}</div>}
        {fsTotal && !fs && <div className="op-fs-banner is-done" role="status">Free spins complete — {fsTotal.spins} spins won ${money(fsTotal.win)}</div>}
        <div className="op-cab" style={W && H ? { ['--ar' as string]: (W / H).toFixed(3) } : undefined}>
        <div className="op-cab-marquee">
          <div className="op-bulbs" aria-hidden>{Array.from({ length: 18 }, (_, i) => <i key={i} />)}</div>
          <div className="op-cab-logo">{g.config?.name ?? 'Slot'}</div>
        </div>
        <div className="op-cab-bezel">
        <div ref={host} className="op-reels" style={{ aspectRatio: W && `${W} / ${H}` }}>
          <div className="op-reel-shade" aria-hidden />
          {cfg && W > 0 && Array.from({ length: cfg.reels - 1 }, (_, r) => <div key={r} className="op-reel-div" aria-hidden style={{ left: `${(((r + 1) * (CELL + GAP) - GAP / 2) / W) * 100}%` }} />)}
          <div className="op-glass" aria-hidden />
          {!ready && <div className="op-reels-loading">Loading reels…</div>}
          {ready && W > 0 && shown.length > 0 && (
            <svg className="op-lines" viewBox={`0 0 ${W} ${H}`} aria-hidden>
              {shown.map((w, i) => (
                <g key={i}>
                  {w.positions.map(([r, c]) => <rect key={`${r}-${c}`} x={r * (CELL + GAP) + 3} y={c * (CELL + GAP) + 3} width={CELL - 6} height={CELL - 6} rx={20} className="op-cell-hit" />)}
                  {cfg?.mode === 'lines' && w.line !== null && cfg.lines && (
                    <polyline points={cfg.lines[w.line].map((row, r) => `${cx(r)},${cy(row)}`).join(' ')} className="op-line" />
                  )}
                </g>
              ))}
            </svg>
          )}
          {result && result.multiplier > 1 && <div className="op-mult-badge">×{result.multiplier}</div>}
          {!spinning && result && bigTier && <div className={`op-bigwin is-${bigTier}`} role="status" key={result.balance}>
            {!reduced && <div className="op-coins" aria-hidden>{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.15}s` }} />)}</div>}
            <b>{bigTier === 'mega' ? 'MEGA WIN' : 'BIG WIN'}</b><span>${money(result.payout)}</span>
          </div>}
        </div>
        </div>
        </div>
        <div className="op-win-strip" aria-live="polite">
          {spinning ? <span className="op-muted">Good luck…</span>
            : result ? (result.payout > 0
              ? <span><b className="text-emerald-300">WIN ${money(result.payout)}</b>{win ? ` · ${win.line !== null ? `line ${win.line + 1}: ` : ''}${win.count}× ${cfg?.symbols.find(s => s.id === win.symbol)?.name ?? win.symbol}` : result.wins.length ? ` · ${result.wins.length} win${result.wins.length > 1 ? 's' : ''}` : ''}{result.multiplier > 1 ? ` · ×${result.multiplier}` : ''}{result.scatter.count >= 3 ? ` · ${result.scatter.count} scatters` : ''}</span>
              : <span className="op-muted">No win — {result.triggered ? 'free spins triggered!' : 'spin again'}</span>)
              : <span className="op-muted">Press Spin or Space</span>}
        </div>
      </div>

      <div className="op-panel">
        {g.config && <BetPanel value={fs ? fs.amount.toFixed(2) : amount} onChange={setAmount} limits={g.config.limits} balance={g.balance} lastWin={g.lastWin} disabled={spinning || !!auto || !!fs} />}
        <div className="op-actions">
          <button className={`op-toggle ${turbo ? 'is-on' : ''}`} onClick={() => setTurbo(t => !t)} aria-pressed={turbo} title="Turbo"><Zap className="w-4 h-4" /> Turbo</button>
          <button className="op-spin" onClick={press} disabled={!ready || (!spinning && g.busy && !auto)} aria-label={spinning ? 'Quick stop' : auto ? 'Stop autoplay' : 'Spin'}>
            {spinning ? <Gauge className="w-7 h-7" /> : auto ? <Square className="w-6 h-6" /> : <Play className="w-7 h-7" />}
            <span>{spinning ? 'STOP' : auto ? `AUTO ${auto.left}` : fs ? 'FREE' : 'SPIN'}</span>
          </button>
          <button className={`op-toggle ${auto ? 'is-on' : ''}`} onClick={() => (auto ? setAuto(null) : setAutoOpen(o => !o))} title="Autoplay"><Repeat className="w-4 h-4" /> Auto</button>
        </div>
        <p className="op-muted text-[11px] text-center">Total bet ${money(totalBet)}{cfg?.mode === 'lines' && cfg.lines ? ` · $${money(totalBet / cfg.lines.length)} per line` : ''}</p>
        {autoOpen && !auto && (
          <div className="op-auto">
            <label>Spins <select value={autoForm.count} onChange={e => setAutoForm(f => ({ ...f, count: Number(e.target.value) }))}>{[10, 25, 50, 100, 250].map(n => <option key={n}>{n}</option>)}</select></label>
            <label>Stop if loss reaches $ <input inputMode="decimal" value={autoForm.lossLimit} onChange={e => setAutoForm(f => ({ ...f, lossLimit: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 }))} /></label>
            <label>Stop on a single win ≥ $ <input inputMode="decimal" value={autoForm.winLimit} onChange={e => setAutoForm(f => ({ ...f, winLimit: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 }))} placeholder="0 = off" /></label>
            {cfg?.freeSpins && <label className="op-check"><input type="checkbox" checked={autoForm.stopOnFeature} onChange={e => setAutoForm(f => ({ ...f, stopOnFeature: e.target.checked }))} /> Stop when free spins trigger</label>}
            <button className="op-btn" onClick={() => { setAuto({ ...autoForm, left: autoForm.count, start: g.balance }); setAutoOpen(false); }} disabled={!g.loggedIn}>Start autoplay</button>
          </div>
        )}
      </div>
    </GameShell>
  );
}

function SlotPaytable({ gameId, cfg }: { gameId: string; cfg: SlotConfig['paytable'] }) {
  return (
    <div className="op-paytable">
      <h3>Paytable <span className="op-muted">(× {cfg.payUnit})</span></h3>
      <div className="op-pay-grid">
        {[...cfg.symbols].reverse().map(s => (
          <div key={s.id} className="op-pay-item">
            <img src={symbolUrl(gameId, s.id)} alt="" width={52} height={52} />
            <div>
              <b>{s.name}</b>{s.kind && <span className="op-tag">{s.kind}</span>}
              {s.pays && <div className="op-pays">{Object.entries(s.pays).map(([k, v]) => <span key={k}>{k}× <b>{v}</b></span>)}</div>}
              {s.kind === 'scatter' && cfg.scatterPays && <div className="op-pays">{Object.entries(cfg.scatterPays).map(([k, v]) => <span key={k}>{k}× <b>{v}</b> total bet</span>)}</div>}
              {s.kind === 'wild' && <div className="op-muted text-xs">Substitutes for all symbols{cfg.scatterPays ? ' except scatter' : ''}{cfg.expandingWildReels ? `; expands to fill reels ${cfg.expandingWildReels.map(r => r + 1).join(', ')}` : ''}.</div>}
            </div>
          </div>
        ))}
      </div>
      {cfg.freeSpins && <p className="text-sm">{cfg.freeSpins.trigger}+ scatters anywhere award {cfg.freeSpins.spins} free spins with all wins ×{cfg.freeSpins.multiplier}.</p>}
      {cfg.multiplier && <p className="text-sm">Every winning spin is multiplied by {cfg.multiplier.values.map((v, i) => `×${v} (${(cfg.multiplier!.chances[i] * 100).toFixed(0)}%)`).join(', ')}.</p>}
      {cfg.mode === 'lines' && cfg.lines && (
        <>
          <h3>Paylines (left to right, {cfg.minRun}+ in a row)</h3>
          <div className="op-line-grid">
            {cfg.lines.map((l, i) => (
              <svg key={i} viewBox={`0 0 ${cfg.reels * 10} 30`} className="op-line-mini" aria-label={`Line ${i + 1}`}>
                {l.map((row, r) => [0, 1, 2].map(c => <rect key={`${r}${c}`} x={r * 10 + 1} y={c * 10 + 1} width={8} height={8} rx={2} fill={c === row ? 'var(--op-a, #fbbf24)' : 'rgba(255,255,255,.12)'} />))}
                <text x="1" y="29" fontSize="5" fill="#fff" opacity=".6">{i + 1}</text>
              </svg>
            ))}
          </div>
        </>
      )}
      {cfg.mode === 'ways' && <p className="text-sm">Ways: matching symbols on adjacent reels from the leftmost reel pay in any row; every combination of positions counts as a separate way.</p>}
    </div>
  );
}
