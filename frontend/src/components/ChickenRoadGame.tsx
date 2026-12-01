import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Minus, Plus, Flag, Flame, Footprints } from 'lucide-react';
import { useWallet } from '../context/WalletContext.js';
import { audio } from '../utils/audio.js';
import type { RiskLevel, ChickenSession } from '../types.js';
import { CHICKEN_CONFIGS } from '../types.js';

/* =========================================================================
   Chicken Road — Zhon Bet original.
   Game logic (API calls, validation, state transitions) is unchanged;
   only the presentation was rebuilt as a top-down street crossing.
   ========================================================================= */

const RISKS: { id: RiskLevel; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'hardcore', label: 'Hardcore' }
];

const CAR_COLORS = ['#ef4444', '#3b82f6', '#f8fafc', '#22c55e', '#a855f7', '#f97316', '#0ea5e9', '#64748b', '#eab308'];

/* ---------------- Art (original, flat) ---------------- */
export const Hen: React.FC<{ fried?: boolean; className?: string }> = ({ fried, className }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden>
    <ellipse cx="24" cy="44.5" rx="13" ry="2.6" fill="rgba(0,0,0,0.35)" />
    <g stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" fill="none">
      <path d="M20 36 L19 43 M19 43 L16 44.5 M19 43 L21.5 44.5" />
      <path d="M27 36 L28 43 M28 43 L25.5 44.5 M28 43 L31 44.5" />
    </g>
    <path d="M10.5 24 C5 20 5 14.5 8 12.5 C9 17.5 12 19.5 13.5 21" fill={fried ? '#94a3b8' : '#e2e8f0'} />
    <path
      d="M10 26 C10 16 20 12 28 14 C31 8 40 8 41 15 C42 20 38 24 37 28 C35 36 26 39 19 37 C13 35 10 31 10 26Z"
      fill={fried ? '#cbd5e1' : '#f8fafc'}
      stroke="#cbd5e1"
      strokeWidth="0.8"
    />
    <path d="M17 25 C20 21 27 22 29 26 C27 31 21 32 17 25Z" fill={fried ? '#94a3b8' : '#e2e8f0'} stroke="#cbd5e1" strokeWidth="0.8" />
    <g fill="#ef4444">
      <circle cx="32.2" cy="9.6" r="2" />
      <circle cx="35.2" cy="8" r="2.4" />
      <circle cx="38.6" cy="8.8" r="2.1" />
      <ellipse cx="40" cy="20.4" rx="1.6" ry="2.4" />
    </g>
    <path d="M41 14 L46.5 16 L41 18Z" fill="#f59e0b" />
    {fried ? (
      <path d="M35.5 11.5 L38.5 14.5 M38.5 11.5 L35.5 14.5" stroke="#0f172a" strokeWidth="1.4" strokeLinecap="round" />
    ) : (
      <>
        <circle cx="37" cy="13" r="1.6" fill="#0f172a" />
        <circle cx="37.5" cy="12.5" r="0.5" fill="#fff" />
      </>
    )}
  </svg>
);

const Car: React.FC<{ color: string; className?: string; style?: React.CSSProperties; lights?: boolean }> = ({ color, className, style, lights = true }) => (
  <svg viewBox="0 0 40 72" className={className} style={style} aria-hidden>
    <rect x="5" y="5" width="32" height="66" rx="10" fill="rgba(0,0,0,0.35)" />
    <rect x="1" y="19" width="4" height="7" rx="1.5" fill={color} />
    <rect x="35" y="19" width="4" height="7" rx="1.5" fill={color} />
    <rect x="4" y="2" width="32" height="66" rx="9" fill={color} />
    <rect x="4" y="2" width="32" height="66" rx="9" fill="url(#crShade)" />
    <path d="M10 20 L30 20 L28 14.5 L12 14.5Z" fill="#0f172a" opacity="0.85" />
    <rect x="8.5" y="21" width="23" height="25" rx="5" fill="rgba(0,0,0,0.22)" />
    <path d="M9 47 L31 47 L29 55 L11 55Z" fill="#0f172a" opacity="0.9" />
    <path d="M12 48.5 L20 48.5 L18 53" stroke="rgba(255,255,255,0.35)" strokeWidth="1" fill="none" />
    <rect x="7" y="3.5" width="6" height="2.2" rx="1" fill="#dc2626" />
    <rect x="27" y="3.5" width="6" height="2.2" rx="1" fill="#dc2626" />
    <rect x="7" y="63.5" width="7" height="3" rx="1.5" fill="#fef9c3" />
    <rect x="26" y="63.5" width="7" height="3" rx="1.5" fill="#fef9c3" />
    {lights && <path d="M7 67 L2 72 L16 72 L14 67Z M26 67 L24 72 L38 72 L33 67Z" fill="rgba(254,249,195,0.35)" />}
    <defs>
      <linearGradient id="crShade" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="rgba(0,0,0,0.28)" />
        <stop offset="0.45" stopColor="rgba(255,255,255,0.12)" />
        <stop offset="1" stopColor="rgba(0,0,0,0.3)" />
      </linearGradient>
    </defs>
  </svg>
);

/* ---------------- Component ---------------- */
export const ChickenRoadGame: React.FC = () => {
  const {
    user,
    token,
    balance,
    updateUserBalance,
    refreshLedger,
    addToast,
    triggerConfetti,
    setIsProvablyFairOpen,
    setSelectedRoundForVerify
  } = useWallet();

  const [riskLevel, setRiskLevel] = useState<RiskLevel>('medium');
  const [betAmount, setBetAmount] = useState<number>(20);
  const [session, setSession] = useState<ChickenSession | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [revealedTraps, setRevealedTraps] = useState<number[]>([]);
  const [trappedStep, setTrappedStep] = useState<number | null>(null);
  const [serverSeed, setServerSeed] = useState<string | null>(null);

  // ---------- Game logic (unchanged) ----------
  const handleStartGame = async () => {
    if (!token || !user) return;
    if (betAmount <= 0 || isNaN(betAmount)) {
      addToast({ type: 'error', title: 'Invalid Bet', message: 'Bet amount must be greater than $0' });
      return;
    }
    if (betAmount > balance) {
      addToast({ type: 'error', title: 'Insufficient Balance', message: 'You do not have enough demo coins' });
      return;
    }

    setLoading(true);
    setRevealedTraps([]);
    setTrappedStep(null);
    setServerSeed(null);

    try {
      const res = await fetch('/api/chicken/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ betAmount, riskLevel })
      });
      const data = await res.json();
      if (data.success) {
        setSession(data.session);
        updateUserBalance(data.balance);
        refreshLedger();
        audio.playBet();
        addToast({ type: 'info', title: 'Run Started', message: `Chicken Road active on ${riskLevel.toUpperCase()} mode. Step carefully!` });
      } else {
        addToast({ type: 'error', title: 'Start Failed', message: data.error || 'Failed to start game' });
      }
    } catch {
      addToast({ type: 'error', title: 'Network Error', message: 'Failed to start session' });
    } finally {
      setLoading(false);
    }
  };

  const handleStepForward = async () => {
    if (!token || !session || session.status !== 'active' || loading) return;
    setLoading(true);

    try {
      const res = await fetch('/api/chicken/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sessionId: session.sessionId })
      });
      const data = await res.json();

      if (data.success) {
        if (data.busted) {
          setTrappedStep(data.trappedStep);
          setRevealedTraps(data.allTraps || []);
          setServerSeed(data.serverSeed || null);
          setSession(prev => prev ? { ...prev, status: 'busted', trapIndices: data.allTraps, serverSeed: data.serverSeed } : null);
          audio.playChickenZap();
          addToast({ type: 'error', title: 'Chicken Fried!', message: `Hit by traffic in lane #${data.trappedStep + 1}!` });
          refreshLedger();
        } else if (data.completed) {
          setSession(prev => prev ? {
            ...prev,
            status: 'cashed_out',
            currentStep: data.currentStep,
            currentMultiplier: data.currentMultiplier,
            potentialPayout: data.payout,
            trapIndices: data.allTraps,
            serverSeed: data.serverSeed
          } : null);
          setRevealedTraps(data.allTraps || []);
          setServerSeed(data.serverSeed || null);
          updateUserBalance(data.balance);
          refreshLedger();
          audio.playChickenWin();
          triggerConfetti();
          addToast({ type: 'success', title: 'JACKPOT! Course Cleared!', message: `Claimed $${data.payout.toFixed(2)} at ${data.currentMultiplier.toFixed(2)}x!` });
        } else {
          setSession(prev => prev ? {
            ...prev,
            currentStep: data.currentStep,
            currentMultiplier: data.currentMultiplier,
            potentialPayout: data.potentialPayout
          } : null);
          audio.playChickenStep(data.currentStep);
        }
      } else {
        addToast({ type: 'error', title: 'Step Error', message: data.error || 'Could not register step' });
      }
    } catch {
      addToast({ type: 'error', title: 'Network Error', message: 'Failed to step' });
    } finally {
      setLoading(false);
    }
  };

  const handleCashOut = async () => {
    if (!token || !session || session.status !== 'active' || session.currentStep === 0 || loading) return;
    setLoading(true);

    try {
      const res = await fetch('/api/chicken/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sessionId: session.sessionId })
      });
      const data = await res.json();
      if (data.success) {
        setSession(prev => prev ? { ...prev, status: 'cashed_out', potentialPayout: data.payout, trapIndices: data.allTraps, serverSeed: data.serverSeed } : null);
        setRevealedTraps(data.allTraps || []);
        setServerSeed(data.serverSeed || null);
        updateUserBalance(data.balance);
        refreshLedger();
        audio.playCashout();
        triggerConfetti();
        addToast({ type: 'success', title: 'Run Cashed Out!', message: `Secured $${data.payout.toFixed(2)} at ${data.currentMultiplier.toFixed(2)}x!` });
      } else {
        addToast({ type: 'error', title: 'Cash Out Failed', message: data.error || 'Failed to cashout' });
      }
    } catch {
      addToast({ type: 'error', title: 'Network Error', message: 'Cashout request failed' });
    } finally {
      setLoading(false);
    }
  };

  const modifyBet = (action: 'half' | 'double' | 'min' | 'max') => {
    if (session?.status === 'active') return;
    if (action === 'half') setBetAmount(Math.max(1, +(betAmount / 2).toFixed(2)));
    if (action === 'double') setBetAmount(Math.min(balance, +(betAmount * 2).toFixed(2)));
    if (action === 'min') setBetAmount(1.0);
    if (action === 'max') setBetAmount(Math.min(500, Math.floor(balance)));
  };

  // ---------- View model ----------
  const active = session?.status === 'active';
  // A finished run stays on screen until the player picks a different difficulty
  const view = session && (active || session.riskLevel === riskLevel) ? session : null;
  const cfg = CHICKEN_CONFIGS[view?.riskLevel ?? riskLevel];
  const total = cfg.totalSteps;
  const busted = view?.status === 'busted';
  const finished = view?.status === 'cashed_out';
  const cleared = finished && (view?.currentStep ?? 0) >= total;
  const traps = view && !active ? revealedTraps : [];

  // Chicken position: 0 = start kerb, k = lane k-1, total+1 = finish kerb
  const pos = !view ? 0 : busted && trappedStep !== null ? trappedStep + 1 : cleared ? total + 1 : view.currentStep;
  const nextLane = active ? view!.currentStep : -1;

  // ---------- Layout measurement ----------
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [vw, setVw] = useState(800);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVw(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const small = vw < 640;
  const LANE = small ? 86 : 112;
  const KERB = small ? 96 : 136;
  const trackW = KERB * 2 + total * LANE;
  const xOf = (p: number) => (p === 0 ? KERB / 2 : p === total + 1 ? KERB + total * LANE + KERB / 2 : KERB + (p - 1) * LANE + LANE / 2);
  const offset = Math.max(0, Math.min(xOf(pos) - vw * 0.32, trackW - vw));

  const multiplier = view ? view.currentMultiplier : 1;
  const payout = view ? view.potentialPayout : 0;

  const openVerify = () => {
    if (!session) return;
    setSelectedRoundForVerify({
      roundId: session.sessionId,
      roundNumber: session.nonce,
      crashPoint: session.currentMultiplier,
      serverSeedHash: session.serverSeedHash,
      serverSeed: serverSeed || 'Revealed upon game finish',
      clientSeed: session.clientSeed,
      nonce: session.nonce,
      timestamp: session.startedAt
    });
    setIsProvablyFairOpen(true);
  };

  const canStart = !loading && !active && balance >= betAmount && betAmount > 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[310px_minmax(0,1fr)]">
      {/* ================= Controls ================= */}
      <div className="og-panel order-2 lg:order-1 rounded-2xl p-4 space-y-4 self-start">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">Bet amount</span>
            <span className="text-xs text-ink-400 tabular-nums">Bal ${balance.toFixed(2)}</span>
          </div>
          <div className="flex items-center overflow-hidden rounded-lg bg-ink-950 ring-1 ring-white/5 shadow-[inset_0_2px_6px_rgba(0,0,0,.45)] focus-within:ring-brand/60 transition-shadow">
            <span className="pl-3 text-brand text-sm font-black">$</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={betAmount}
              onChange={e => setBetAmount(Math.max(0, parseFloat(e.target.value) || 0))}
              disabled={active}
              aria-label="Bet amount"
              className="w-full min-w-0 bg-transparent px-2 py-2.5 text-sm font-bold text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button onClick={() => modifyBet('half')} disabled={active} className="px-3 py-2.5 text-xs font-extrabold text-ink-300 hover:text-white hover:bg-white/5 border-l border-white/5 transition-colors disabled:opacity-40">½</button>
            <button onClick={() => modifyBet('double')} disabled={active} className="px-3 py-2.5 text-xs font-extrabold text-ink-300 hover:text-white hover:bg-white/5 border-l border-white/5 transition-colors disabled:opacity-40">2×</button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button onClick={() => modifyBet('min')} disabled={active} className="py-1.5 rounded-md bg-ink-900/80 hover:bg-ink-700 text-[11px] font-bold text-ink-300 hover:text-white transition-colors disabled:opacity-40 flex items-center justify-center gap-1"><Minus className="w-3 h-3" /> Min</button>
            <button onClick={() => modifyBet('max')} disabled={active} className="py-1.5 rounded-md bg-ink-900/80 hover:bg-ink-700 text-[11px] font-bold text-ink-300 hover:text-white transition-colors disabled:opacity-40 flex items-center justify-center gap-1"><Plus className="w-3 h-3" /> Max</button>
          </div>
        </div>

        <div>
          <span className="block mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">Difficulty</span>
          <div className="grid grid-cols-2 gap-1.5">
            {RISKS.map(r => {
              const c = CHICKEN_CONFIGS[r.id];
              const on = riskLevel === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => setRiskLevel(r.id)}
                  disabled={active}
                  className={`rounded-lg px-3 py-2 text-left transition-all duration-200 disabled:opacity-50 ${on ? 'bg-gradient-to-b from-ink-600 to-ink-700 ring-1 ring-brand/60 shadow-[inset_0_1px_0_rgba(255,255,255,.12)]' : 'bg-ink-950/70 ring-1 ring-white/5 hover:ring-white/15'}`}
                >
                  <div className={`text-sm font-bold ${on ? 'text-white' : 'text-ink-300'}`}>{r.label}</div>
                  <div className="text-[11px] text-ink-400">{c.totalSteps} lanes · {c.trapCount} trap{c.trapCount > 1 ? 's' : ''}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        {active ? (
          <div className="space-y-2">
            <button
              onClick={handleStepForward}
              disabled={loading}
              className="og-btn og-btn-brand w-full h-12 rounded-lg font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Footprints className="w-4 h-4" /> Cross next lane
              <span className="text-xs font-bold opacity-70 tabular-nums">({cfg.multipliers[view!.currentStep]?.toFixed(2)}x)</span>
            </button>
            <button
              onClick={handleCashOut}
              disabled={loading || view!.currentStep === 0}
              className="og-btn og-btn-win w-full h-12 rounded-lg font-black flex flex-col items-center justify-center leading-tight disabled:opacity-50 disabled:saturate-50 disabled:cursor-not-allowed"
            >
              <span className="text-[11px] uppercase tracking-widest opacity-80">Cash Out</span>
              <span className="tabular-nums">{view!.currentStep === 0 ? 'Cross a lane first' : `$${payout.toFixed(2)}`}</span>
            </button>
          </div>
        ) : (
          <button
            onClick={handleStartGame}
            disabled={loading || session?.status === 'active' || balance < betAmount || betAmount <= 0}
            className={`og-btn og-btn-brand w-full h-12 rounded-lg text-sm font-black ${canStart ? '' : 'opacity-50 saturate-50 cursor-not-allowed'}`}
          >
            {loading ? 'Starting…' : view ? `Play Again ($${betAmount.toFixed(2)})` : `Start Game ($${betAmount.toFixed(2)})`}
          </button>
        )}

        <div className="rounded-lg bg-ink-950/70 ring-1 ring-white/5 px-3 py-2.5 text-xs text-ink-400 leading-relaxed">
          Cross one lane at a time. Each lane raises your multiplier — but {cfg.trapCount} lane{cfg.trapCount > 1 ? 's hide' : ' hides'} oncoming traffic. Cash out before it's too late.
        </div>
      </div>

      {/* ================= Stage ================= */}
      <div className="og-stage order-1 lg:order-2 min-w-0 rounded-2xl overflow-hidden">
        {/* Status bar */}
        <div className="flex items-center gap-3 px-3 h-12 border-b border-white/5 bg-ink-900/80 backdrop-blur">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-ink-700 text-xs font-bold text-ink-300 capitalize">{view?.riskLevel ?? riskLevel}</span>
            <span className="text-xs text-ink-400 tabular-nums whitespace-nowrap">
              Lane <b className="text-white">{Math.min(view?.currentStep ?? 0, total)}</b>/{total}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-3 sm:gap-5">
            <div className="text-right leading-tight">
              <div className="text-[10px] uppercase tracking-widest text-ink-400">Multiplier</div>
              <div className={`text-sm font-black tabular-nums ${busted ? 'text-red-400' : multiplier > 1 ? 'text-brand' : 'text-white'}`}>{multiplier.toFixed(2)}x</div>
            </div>
            <div className="text-right leading-tight">
              <div className="text-[10px] uppercase tracking-widest text-ink-400">Payout</div>
              <div className={`text-sm font-black tabular-nums ${busted ? 'text-red-400 line-through' : 'text-win'}`}>${payout.toFixed(2)}</div>
            </div>
            {session?.serverSeedHash && (
              <button onClick={openVerify} className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-md bg-ink-800 hover:bg-ink-700 text-xs font-semibold text-ink-300 hover:text-white">
                <ShieldCheck className="w-3.5 h-3.5 text-win" /> Fairness
              </button>
            )}
          </div>
        </div>

        {/* Street */}
        <div ref={viewportRef} className="relative h-[320px] sm:h-[400px] overflow-hidden bg-[#22262f] select-none">
          <div
            className="absolute inset-y-0 left-0 flex transition-transform duration-500 ease-out"
            style={{ width: trackW, transform: `translateX(${-offset}px)` }}
          >
            {/* Start kerb */}
            <div
              className="relative h-full shrink-0"
              style={{
                width: KERB,
                background:
                  'linear-gradient(90deg, #2f5232 0 34%, #3b4150 34%), repeating-linear-gradient(0deg, transparent 0 39px, rgba(0,0,0,0.25) 39px 40px)'
              }}
            >
              <div className="absolute inset-y-0" style={{ left: '34%', right: 0, backgroundImage: 'repeating-linear-gradient(0deg, transparent 0 39px, rgba(0,0,0,0.28) 39px 41px), repeating-linear-gradient(90deg, transparent 0 39px, rgba(0,0,0,0.18) 39px 41px)' }} />
              <div className="absolute inset-y-0 right-0 w-2 bg-gradient-to-r from-[#9ca3af] to-[#6b7280]" />
              <div className="absolute left-2 top-3 text-[10px] font-bold uppercase tracking-widest text-white/50">Start</div>
            </div>

            {/* Lanes */}
            {cfg.multipliers.slice(0, total).map((m, i) => {
              const passed = view ? i < Math.min(view.currentStep, total) && !(busted && i === trappedStep) : false;
              const isTrap = traps.includes(i);
              const isHit = busted && i === trappedStep;
              const isNext = i === nextLane;
              const traffic = !passed && !isHit && !(view && !active);
              const color = CAR_COLORS[(i * 7 + 3) % CAR_COLORS.length];
              const dur = 2.1 + ((i * 37) % 17) / 10;
              const delay = -((i * 53) % 29) / 10;
              return (
                <div
                  key={i}
                  onClick={isNext && !loading ? handleStepForward : undefined}
                  className={`relative h-full shrink-0 ${isNext && !loading ? 'cursor-pointer hover:bg-white/[0.03]' : ''}`}
                  style={{
                    width: LANE,
                    backgroundImage:
                      'linear-gradient(to bottom, rgba(255,255,255,0.6) 50%, transparent 50%), repeating-linear-gradient(90deg, rgba(255,255,255,0.012) 0 2px, transparent 2px 5px)',
                    backgroundSize: '3px 34px, auto',
                    backgroundRepeat: 'repeat-y, repeat',
                    backgroundPosition: '0 0, 0 0'
                  }}
                >
                  {/* tyre wear */}
                  <div className="absolute inset-y-0 left-[28%] w-[10%] bg-black/10" />
                  <div className="absolute inset-y-0 right-[28%] w-[10%] bg-black/10" />

                  {/* Moving traffic (decorative) */}
                  {traffic && (
                    <div className="absolute left-1/2 -translate-x-1/2 cr-car-drive" style={{ animationDuration: `${dur}s`, animationDelay: `${delay}s` }}>
                      <Car color={color} className="w-[38px] sm:w-[44px] h-auto" />
                    </div>
                  )}

                  {/* Stopped traffic behind a barrier once crossed */}
                  {passed && (
                    <>
                      <div className="absolute left-1/2 -translate-x-1/2 -top-6">
                        <Car color={color} lights={false} className="w-[38px] sm:w-[44px] h-auto" />
                      </div>
                      <div
                        className="absolute left-2 right-2 top-[64px] sm:top-[74px] h-2.5 rounded-sm shadow-md"
                        style={{ background: 'repeating-linear-gradient(45deg, #facc15 0 8px, #111827 8px 16px)' }}
                      />
                    </>
                  )}

                  {/* Crash: car hits the chicken */}
                  {isHit && (
                    <>
                      <div className="absolute left-1/2 -translate-x-1/2 cr-hit z-20">
                        <Car color="#ef4444" className="w-[38px] sm:w-[44px] h-auto" />
                      </div>
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full bg-[radial-gradient(circle,rgba(255,220,150,0.9),rgba(255,120,40,0.5)_40%,transparent_70%)] cr-burst z-30 pointer-events-none" style={{ animationDelay: '0.3s', opacity: 0 }} />
                    </>
                  )}

                  {/* Manhole cover with multiplier */}
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-[34px] sm:translate-y-[42px] z-10">
                    <div
                      className={`grid place-items-center w-[58px] h-[58px] sm:w-[68px] sm:h-[68px] rounded-full border-[3px] transition-colors ${
                        isHit || isTrap
                          ? 'border-red-500 bg-red-950/80'
                          : passed
                            ? 'border-win bg-[radial-gradient(circle_at_35%_30%,#1f4d33,#0f2a1c)]'
                            : isNext
                              ? 'border-brand bg-[radial-gradient(circle_at_35%_30%,#4b5563,#1f2937)] cr-ring'
                              : 'border-ink-600 bg-[radial-gradient(circle_at_35%_30%,#4b5563,#1f2937)]'
                      }`}
                      style={{ backgroundImage: undefined }}
                    >
                      {isHit || isTrap ? (
                        <Flame className="w-6 h-6 text-red-400" />
                      ) : (
                        <span className={`text-[12px] sm:text-sm font-black tabular-nums ${passed ? 'text-win' : isNext ? 'text-white' : 'text-ink-300'}`}>
                          {m >= 100 ? m.toFixed(0) : m.toFixed(2)}x
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Finish kerb */}
            <div
              className="relative h-full shrink-0"
              style={{ width: KERB, backgroundColor: '#3b4150', backgroundImage: 'repeating-linear-gradient(0deg, transparent 0 39px, rgba(0,0,0,0.28) 39px 41px), repeating-linear-gradient(90deg, transparent 0 39px, rgba(0,0,0,0.18) 39px 41px)' }}
            >
              <div className="absolute inset-y-0 left-0 w-2 bg-gradient-to-l from-[#9ca3af] to-[#6b7280]" />
              <div className="absolute inset-y-0 left-2 w-3" style={{ background: 'repeating-conic-gradient(#f8fafc 0 25%, #111827 0 50%) 0 0 / 12px 12px' }} />
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1 pl-4">
                <Flag className="w-7 h-7 text-brand" />
                <span className="text-xs font-black text-brand tabular-nums">{cfg.multipliers[total - 1].toFixed(0)}x</span>
              </div>
            </div>

            {/* The hen */}
            <div
              className="absolute top-1/2 z-20 transition-[left] duration-[420ms] ease-out pointer-events-none"
              style={{ left: xOf(pos), transform: 'translate(-50%, -78%)' }}
            >
              <div key={pos} className={pos > 0 ? 'cr-hop' : ''}>
                <div className={busted ? '' : 'cr-idle'} style={busted ? { transform: 'scaleY(0.55) translateY(30%) rotate(-8deg)', transition: 'transform 0.2s 0.3s' } : undefined}>
                  <Hen fried={busted} className="w-[58px] h-[58px] sm:w-[70px] sm:h-[70px] drop-shadow-[0_6px_8px_rgba(0,0,0,0.4)]" />
                </div>
              </div>
            </div>
          </div>

          {/* Depth shading */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.35),transparent_18%,transparent_82%,rgba(0,0,0,0.4))]" />

          {/* Result card */}
          {view && !active && (
            <div className="absolute inset-x-0 top-4 flex justify-center pointer-events-none z-40">
              <div className={`px-5 py-3 rounded-lg backdrop-blur-sm border text-center shadow-xl ${busted ? 'bg-red-950/80 border-red-500/40' : 'bg-ink-950/80 border-win/40'}`}>
                {busted ? (
                  <>
                    <div className="text-xs font-bold uppercase tracking-widest text-red-400">Hit by traffic</div>
                    <div className="text-lg font-black text-white tabular-nums">-${view.betAmount.toFixed(2)}</div>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-bold uppercase tracking-widest text-win">{cleared ? 'Road cleared!' : 'Cashed out'}</div>
                    <div className="text-lg font-black text-white tabular-nums">
                      +${view.potentialPayout.toFixed(2)} <span className="text-sm text-brand">@ {view.currentMultiplier.toFixed(2)}x</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
