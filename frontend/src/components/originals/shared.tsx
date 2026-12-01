import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';
import { audio } from '../../utils/audio.js';

// ==========================================
// Shared building blocks for the Zhon Originals
// ==========================================

export const MIN_BET = 0.1;
export const MAX_BET = 10_000;
export const money = (n: number) => `$${n.toFixed(2)}`;

export interface Fairness { serverSeed?: string; serverSeedHash: string; clientSeed: string; nonce: number }

export interface OriginalsConfig {
  plinko: Record<string, number[]>;
  plinkoRows: number[];
  keno: Record<string, number[]>;
  wheel: Record<'low' | 'medium' | 'high', number[]>;
  tower: Record<string, { cols: number; bad: number }> & { levels: number };
}

let configCache: Promise<OriginalsConfig> | null = null;
/** Payout tables straight from the server so the UI always matches the real payouts. */
export function useOriginalsConfig() {
  const [cfg, setCfg] = useState<OriginalsConfig | null>(null);
  useEffect(() => {
    configCache ??= fetch('/api/originals/config').then(r => r.json()).catch(e => { configCache = null; throw e; });
    let alive = true;
    configCache.then(c => alive && setCfg(c)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return cfg;
}

/**
 * API + wallet glue for one game. Balance shown to the player = last server balance
 * minus winnings whose animation hasn't finished yet, so results are never spoiled
 * and parallel rounds (e.g. several Peg Drop balls) stay correct.
 */
export function useOriginal(game: string) {
  const { token, balance, updateUserBalance, refreshLedger, addToast, triggerConfetti, setAuthMode } = useWallet();
  const [busy, setBusy] = useState(false);
  const server = useRef<number | null>(null);
  const pending = useRef(0);

  const sync = useCallback(() => {
    if (server.current !== null) updateUserBalance(Math.round((server.current - pending.current) * 100) / 100);
  }, [updateUserBalance]);

  const request = useCallback(async <T,>(path: string, body?: unknown, method: 'POST' | 'GET' = 'POST'): Promise<T | null> => {
    if (!token) {
      setAuthMode('login');
      return null;
    }
    try {
      const res = await fetch(`/api/originals/${game}/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ type: 'error', title: 'Bet rejected', message: data.error || 'Something went wrong' });
        return null;
      }
      return data as T;
    } catch {
      addToast({ type: 'error', title: 'Network error', message: 'Could not reach the game server' });
      return null;
    }
  }, [token, game, addToast, setAuthMode]);

  /** Server confirmed the round: debit now, hold the winnings until `reveal()`. */
  const hold = useCallback((serverBalance: number, payout: number) => {
    server.current = serverBalance;
    pending.current += payout;
    sync();
  }, [sync]);

  /** Animation finished: credit the held winnings and celebrate. */
  const reveal = useCallback((payout: number, multiplier: number, stake: number) => {
    pending.current = Math.max(0, pending.current - payout);
    sync();
    refreshLedger();
    if (payout > 0) {
      audio.playCashout();
      if (multiplier >= 10) triggerConfetti();
      if (payout > stake) addToast({ type: 'success', title: `${multiplier.toFixed(2)}x win`, message: `You won ${money(payout)}` });
    }
  }, [sync, refreshLedger, triggerConfetti, addToast]);

  return { request, busy, setBusy, balance, hold, reveal, addToast };
}

// ---------- Layout ----------

export const GameLayout: React.FC<{ controls: React.ReactNode; children: React.ReactNode; stageClass?: string }> = ({ controls, children, stageClass = '' }) => (
  <div className="grid gap-4 lg:grid-cols-[310px_minmax(0,1fr)]">
    <aside className="og-panel order-2 lg:order-1 rounded-2xl p-4 space-y-4 self-start">{controls}</aside>
    <section className={`og-stage order-1 lg:order-2 relative rounded-2xl overflow-hidden min-h-[400px] sm:min-h-[480px] flex flex-col ${stageClass}`}>
      {children}
    </section>
  </div>
);

export const Label: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex items-center justify-between mb-1.5">
    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">{children}</span>
    {right}
  </div>
);

export const BetInput: React.FC<{ value: number; onChange: (v: number) => void; disabled?: boolean; label?: string }> = ({ value, onChange, disabled, label = 'Bet amount' }) => {
  const { balance } = useWallet();
  const set = (v: number) => onChange(Math.min(MAX_BET, Math.max(MIN_BET, Math.round(v * 100) / 100)));
  const side = 'px-3 py-2.5 text-xs font-extrabold text-ink-300 hover:text-white hover:bg-white/5 border-l border-white/5 disabled:opacity-40 transition-colors';
  const btn = 'py-1.5 rounded-md bg-ink-900/80 hover:bg-ink-700 text-[11px] font-bold text-ink-300 hover:text-white disabled:opacity-40 transition-colors';
  return (
    <div>
      <Label right={<span className="text-[11px] font-semibold text-ink-400 tabular-nums">Bal <span className="text-ink-200">{money(balance)}</span></span>}>{label}</Label>
      <div className="flex items-center overflow-hidden rounded-lg bg-ink-950 ring-1 ring-white/5 shadow-[inset_0_2px_6px_rgba(0,0,0,.45)] focus-within:ring-brand/60 transition-shadow">
        <span className="pl-3 text-brand text-sm font-black">$</span>
        <input
          type="number" min={MIN_BET} step="0.01" value={value} disabled={disabled} aria-label={label}
          onChange={e => onChange(Math.max(0, parseFloat(e.target.value) || 0))}
          onBlur={() => set(value)}
          className="w-full min-w-0 bg-transparent px-2 py-2.5 text-sm font-extrabold text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button onClick={() => set(value / 2)} disabled={disabled} className={side}>½</button>
        <button onClick={() => set(Math.min(value * 2, Math.max(balance, MIN_BET)))} disabled={disabled} className={side}>2×</button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        <button onClick={() => set(MIN_BET)} disabled={disabled} className={btn}>Min</button>
        {[1, 5].map(v => <button key={v} onClick={() => set(value + v)} disabled={disabled} className={btn}>+{v}</button>)}
        <button onClick={() => set(Math.max(MIN_BET, Math.floor(balance * 100) / 100))} disabled={disabled} className={btn}>Max</button>
      </div>
    </div>
  );
};

export function Segmented<T extends string | number>({ options, value, onChange, disabled, cols }: {
  options: { value: NoInfer<T>; label: React.ReactNode }[]; value: T; onChange: (v: NoInfer<T>) => void; disabled?: boolean; cols?: number;
}) {
  return (
    <div className="grid gap-1 rounded-lg bg-ink-950 p-1 ring-1 ring-white/5" style={{ gridTemplateColumns: `repeat(${cols ?? options.length}, minmax(0, 1fr))` }}>
      {options.map(o => (
        <button
          key={String(o.value)} onClick={() => onChange(o.value)} disabled={disabled} aria-pressed={value === o.value}
          className={`py-2 rounded-md text-xs font-extrabold capitalize transition-all duration-200 disabled:opacity-50 ${
            value === o.value ? 'bg-gradient-to-b from-ink-600 to-ink-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_0_0_1px_rgba(250,204,21,.55)]' : 'text-ink-400 hover:text-white hover:bg-white/5'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const PlayButton: React.FC<{ onClick: () => void; disabled?: boolean; children: React.ReactNode; variant?: 'brand' | 'win'; busy?: boolean }> = ({ onClick, disabled, children, variant = 'brand', busy }) => (
  <button
    onClick={onClick} disabled={disabled}
    className={`og-btn ${variant === 'win' ? 'og-btn-win' : 'og-btn-brand'} w-full h-12 rounded-lg font-black text-sm tracking-wide flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:saturate-50`}
  >
    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
    {children}
  </button>
);

export const Stat: React.FC<{ label: string; value: React.ReactNode; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="rounded-lg bg-ink-950/70 px-3 py-2 ring-1 ring-white/5">
    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">{label}</div>
    <div className={`text-sm font-extrabold tabular-nums transition-colors ${accent ? 'text-win' : 'text-white'}`}>{value}</div>
  </div>
);

/** Strip of recent results across the top of the stage. */
export const History: React.FC<{ items: { label: string; win: boolean }[] }> = ({ items }) => (
  <div className="flex gap-1.5 overflow-hidden h-7 justify-end [mask-image:linear-gradient(90deg,transparent,#000_18%)]">
    {items.slice(0, 12).map((h, i) => (
      <span
        key={items.length - i}
        className={`shrink-0 px-2.5 grid place-items-center rounded-full text-[11px] font-extrabold tabular-nums ring-1 ${h.win
          ? 'bg-gradient-to-b from-green-400 to-green-600 text-ink-950 ring-green-300/40 shadow-[0_0_12px_rgba(34,197,94,.35)]'
          : 'bg-ink-800 text-ink-300 ring-white/5'} ${i === 0 ? 'animate-[og-pop_.35s_ease-out]' : ''}`}
      >
        {h.label}
      </span>
    ))}
  </div>
);

/** Round result banner floating over the stage. */
export const ResultBanner: React.FC<{ result: { multiplier: number; payout: number } | null }> = ({ result }) => {
  if (!result || result.payout <= 0) return null;
  return (
    <div key={`${result.multiplier}-${result.payout}`} className="pointer-events-none absolute inset-x-0 top-1/2 z-20 grid place-items-center animate-[og-banner_.45s_cubic-bezier(.34,1.56,.64,1)_both]">
      <div className="relative">
        <div className="absolute -inset-6 rounded-full bg-win/25 blur-2xl" />
        <div className="relative rounded-2xl bg-gradient-to-b from-ink-800/95 to-ink-950/95 px-9 py-4 text-center shadow-2xl ring-2 ring-win/80 backdrop-blur">
          <div className="text-[10px] font-black uppercase tracking-[0.3em] text-win/90">You win</div>
          <div className="text-4xl font-black text-win tabular-nums og-glow-win">{result.multiplier.toFixed(2)}x</div>
          <div className="mt-0.5 text-sm font-extrabold text-white tabular-nums">+{money(result.payout)}</div>
        </div>
      </div>
    </div>
  );
};

/** Smoothly animates a number from its last value to `target`. */
export function useCountUp(target: number, ms = 450) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
      const cur = a + (target - a) * e;
      setV(cur); from.current = cur;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export const FairnessLine: React.FC<{ fairness: Fairness | null }> = ({ fairness }) => {
  if (!fairness) return null;
  return (
    <details className="rounded-lg bg-ink-950/70 ring-1 ring-white/5 px-3 py-2 text-[11px] text-ink-400">
      <summary className="cursor-pointer flex items-center gap-1.5 font-bold text-ink-300 list-none">
        <ShieldCheck className="w-3.5 h-3.5 text-win" /> Provably fair round
      </summary>
      <dl className="mt-2 space-y-1 break-all font-mono">
        <div><dt className="inline text-ink-500">Hash: </dt><dd className="inline">{fairness.serverSeedHash}</dd></div>
        {fairness.serverSeed && <div><dt className="inline text-ink-500">Server seed: </dt><dd className="inline">{fairness.serverSeed}</dd></div>}
        <div><dt className="inline text-ink-500">Client seed: </dt><dd className="inline">{fairness.clientSeed}</dd></div>
        <div><dt className="inline text-ink-500">Nonce: </dt><dd className="inline">{fairness.nonce}</dd></div>
      </dl>
      <p className="mt-2 font-sans">HMAC-SHA256(serverSeed, "game:clientSeed:nonce:cursor") → floats. SHA-256(serverSeed) must equal the hash.</p>
    </details>
  );
};

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
