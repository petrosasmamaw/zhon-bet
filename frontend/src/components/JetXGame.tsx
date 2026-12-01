import React, { useRef, useEffect, useState } from 'react';
import { ShieldCheck, Volume2, VolumeX, Users, Minus, Plus, CheckCircle2, XCircle, Clock, Plane, Music, Music2 } from 'lucide-react';
import { Avatar } from './ui/Glyph.js';
import { useWallet } from '../context/WalletContext.js';
import { audio } from '../utils/audio.js';
import type { JetXBet, JetXPhase } from '../types.js';

/* =========================================================================
   SkyJet — Zhon Bet original crash game.
   Game logic (API calls, validation, bet states) is unchanged from JetX;
   only the presentation was rebuilt.
   ========================================================================= */

const GROWTH = 0.065;      // server: multiplier = e^(0.065 * t)
const PREP_SECONDS = 5;    // server prep countdown

type RGB = [number, number, number];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRGB = (a: RGB, b: RGB, t: number, alpha = 1) =>
  `rgba(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))},${alpha})`;

type PKind = 'trail' | 'smoke' | 'fire' | 'debris' | 'spark';
interface Particle {
  kind: PKind;
  x: number; y: number; vx: number; vy: number;
  r: number; grow: number; life: number; max: number;
  rot: number; vr: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/* ---------------- Jet drawing (local coords, nose → +x, tail ≈ -60, 3/4 top view) ---------------- */
const NOZZLES: [number, number][] = [[-56, -5], [-56, 5]];

function poly(ctx: CanvasRenderingContext2D, pts: number[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function drawJet(ctx: CanvasRenderingContext2D, now: number, flame: number) {
  ctx.lineJoin = 'round';

  // ---- Twin afterburners (yellow, matching the livery) ----
  if (flame > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    NOZZLES.forEach(([nx, ny], i) => {
      const f = flame * (0.9 + Math.sin(now * 0.045 + i * 1.7) * 0.06 + Math.random() * 0.07);
      const len = 16 + 62 * f;
      let g = ctx.createRadialGradient(nx, ny, 0, nx, ny, len * 0.9);
      g.addColorStop(0, `rgba(255,214,40,${0.35 * f + 0.08})`);
      g.addColorStop(1, 'rgba(255,170,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(nx - len * 0.35, ny, len * 0.9, 7 + 6 * f, 0, 0, Math.PI * 2); ctx.fill();

      g = ctx.createLinearGradient(nx, 0, nx - len, 0);
      g.addColorStop(0, 'rgba(255,255,235,1)');
      g.addColorStop(0.25, 'rgba(255,236,90,0.95)');
      g.addColorStop(0.65, 'rgba(255,190,20,0.55)');
      g.addColorStop(1, 'rgba(255,140,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx + 1, ny - 3.6);
      ctx.quadraticCurveTo(nx - len * 0.4, ny - 3.6 - 2.4 * f, nx - len, ny);
      ctx.quadraticCurveTo(nx - len * 0.4, ny + 3.6 + 2.4 * f, nx + 1, ny + 3.6);
      ctx.closePath(); ctx.fill();

      // shock diamonds
      if (f > 0.5) for (let k = 1; k <= 3; k++) {
        ctx.fillStyle = `rgba(255,255,240,${0.5 - k * 0.13})`;
        ctx.beginPath(); ctx.ellipse(nx - k * len * 0.15, ny, 2.6 - k * 0.5, 1.6 - k * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      }
    });
    ctx.restore();
  }

  // ---- Far wing (in shade) ----
  let g = ctx.createLinearGradient(0, -28, 0, -6);
  g.addColorStop(0, '#b9c0cb'); g.addColorStop(1, '#e6e9ee');
  ctx.fillStyle = g;
  poly(ctx, [22, -6, -28, -27, -39, -27, -31, -12, -46, -9]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(22, -6); ctx.lineTo(-28, -27); ctx.stroke();

  // ---- Yellow canted tail fins ----
  const fin = (pts: number[], dark: boolean) => {
    const fg = ctx.createLinearGradient(-40, -32, -50, 0);
    fg.addColorStop(0, dark ? '#e0b400' : '#ffe94a');
    fg.addColorStop(1, dark ? '#9c7a00' : '#e6b800');
    ctx.fillStyle = fg; poly(ctx, pts); ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,0,0.45)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,220,0.8)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.lineTo(pts[2], pts[3]); ctx.stroke();
  };
  fin([-34, -3, -56, -22, -65, -22, -53, -3], true);
  fin([-26, -7, -46, -31, -56, -32, -46, -8], false);

  // ---- Engine nacelles + nozzles ----
  NOZZLES.forEach(([nx, ny]) => {
    const eg = ctx.createLinearGradient(0, ny - 5, 0, ny + 5);
    eg.addColorStop(0, '#6b7280'); eg.addColorStop(0.45, '#2b3038'); eg.addColorStop(1, '#0c0f14');
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.roundRect(nx + 1, ny - 4.6, 26, 9.2, 3); ctx.fill();
    ctx.fillStyle = '#05070a';
    ctx.beginPath(); ctx.ellipse(nx + 1, ny, 1.8, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    if (flame > 0) {
      ctx.fillStyle = `rgba(255,210,60,${0.35 + flame * 0.5})`;
      ctx.beginPath(); ctx.ellipse(nx + 0.6, ny, 1.1, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
  });

  // ---- Fuselage ----
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(72, 0);
    ctx.bezierCurveTo(60, -3.6, 42, -8.6, 20, -9.4);
    ctx.lineTo(-40, -9.4);
    ctx.quadraticCurveTo(-48, -9, -50, -7.5);
    ctx.lineTo(-50, 7.5);
    ctx.quadraticCurveTo(-48, 9, -40, 9.4);
    ctx.lineTo(20, 9.4);
    ctx.bezierCurveTo(42, 8.6, 60, 3.6, 72, 0);
    ctx.closePath();
  };
  g = ctx.createLinearGradient(0, -9.4, 0, 9.4);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#f3f5f8'); g.addColorStop(0.78, '#c2c8d1'); g.addColorStop(1, '#8a93a1');
  ctx.fillStyle = g; body(); ctx.fill();

  ctx.save();
  body(); ctx.clip();
  // yellow nose section with a black diagonal break
  g = ctx.createLinearGradient(0, -10, 0, 10);
  g.addColorStop(0, '#fff47a'); g.addColorStop(0.45, '#ffd60a'); g.addColorStop(1, '#c79a00');
  ctx.fillStyle = g;
  poly(ctx, [74, -12, 74, 12, 42, 12, 16, -12]); ctx.fill();
  ctx.fillStyle = '#121418';
  poly(ctx, [16, -12, 42, 12, 38.5, 12, 12.5, -12]); ctx.fill();
  // glossy black spine running from the canopy aft
  g = ctx.createLinearGradient(0, -10, 0, -3);
  g.addColorStop(0, '#5b616b'); g.addColorStop(0.5, '#15181d'); g.addColorStop(1, '#050608');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(60, -2.2);
  ctx.quadraticCurveTo(28, -10.5, -26, -8.2);
  ctx.lineTo(-26, -5.2);
  ctx.quadraticCurveTo(26, -5.8, 60, -2.2);
  ctx.closePath(); ctx.fill();
  // panel lines
  ctx.strokeStyle = 'rgba(30,41,59,0.22)'; ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(0, -9.4); ctx.lineTo(0, 9.4);
  ctx.moveTo(-24, -9.4); ctx.lineTo(-24, 9.4);
  ctx.moveTo(-40, 2); ctx.lineTo(10, 2);
  ctx.stroke();
  // lower body occlusion
  g = ctx.createLinearGradient(0, 3, 0, 9.4);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g; ctx.fillRect(-52, 3, 126, 7);
  ctx.restore();

  // ---- Canopy ----
  g = ctx.createLinearGradient(0, -9, 0, -1);
  g.addColorStop(0, '#9aa4b2'); g.addColorStop(0.35, '#2a2f37'); g.addColorStop(1, '#050608');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(38, -4.2, 15, 3.6, -0.05, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(29, -6.4); ctx.quadraticCurveTo(38, -8.2, 47, -6.2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(46, -5.4, 2.2, 0.8, -0.2, 0, Math.PI * 2); ctx.fill();

  // nose mark (Zhon "Z")
  ctx.save();
  ctx.translate(55, 3.2); ctx.transform(1, 0, -0.3, 1, 0, 0);
  ctx.fillStyle = '#111318';
  ctx.font = '900 7.5px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('Z', 0, 0);
  ctx.restore();

  // top specular highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(-38, -8.8); ctx.lineTo(-27, -8.8); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath(); ctx.moveTo(70, -0.6); ctx.quadraticCurveTo(62, -3.2, 52, -5.6); ctx.stroke();

  // ---- Near wing (big, in light) ----
  g = ctx.createLinearGradient(0, 6, -10, 42);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e9ecf1'); g.addColorStop(1, '#aeb6c2');
  ctx.fillStyle = g;
  poly(ctx, [26, 7, -30, 40, -43, 40, -33, 15, -47, 10]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,41,59,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,1)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(26, 7); ctx.lineTo(-30, 40); ctx.stroke();
  // yellow wingtip + dark trailing-edge flap line
  g = ctx.createLinearGradient(-30, 30, -40, 40);
  g.addColorStop(0, '#ffe94a'); g.addColorStop(1, '#d8a900');
  ctx.fillStyle = g;
  poly(ctx, [-24.5, 36.8, -30, 40, -43, 40, -41.6, 36.5]); ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.45)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.moveTo(-40, 33); ctx.lineTo(-34, 17); ctx.stroke();
  // wing lettering
  ctx.save();
  ctx.translate(-12, 21); ctx.rotate(-0.08); ctx.transform(1, 0, -0.25, 1, 0, 0);
  ctx.fillStyle = 'rgba(17,19,24,0.88)';
  ctx.font = '900 6px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SKYJET', 0, 0);
  ctx.restore();

  // ---- Navigation lights ----
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = (x: number, y: number, r: number, c: string) => {
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, c); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };
  glow(-42, 40, 5, 'rgba(60,255,120,0.85)');
  glow(-38, -27, 4.5, 'rgba(255,60,60,0.85)');
  if (Math.sin(now * 0.007) > 0.92) glow(-60, -26, 11, 'rgba(255,255,255,0.95)');
  ctx.restore();
}

export const JetXGame: React.FC = () => {
  const {
    user,
    token,
    balance,
    jetxRound,
    recentRounds,
    updateUserBalance,
    refreshLedger,
    addToast,
    triggerConfetti,
    setIsProvablyFairOpen,
    setSelectedRoundForVerify,
    soundEnabled,
    setSoundEnabled,
    soundVolume,
    setSoundVolume
  } = useWallet();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const multTextRef = useRef<HTMLSpanElement | null>(null);
  const altTextRef = useRef<HTMLSpanElement | null>(null);
  const spdTextRef = useRef<HTMLSpanElement | null>(null);

  // Dual bet controller state (unchanged)
  const [bet1Amount, setBet1Amount] = useState<number>(10);
  const [bet1AutoCashOut, setBet1AutoCashOut] = useState<string>('2.00');
  const [bet1AutoEnabled, setBet1AutoEnabled] = useState<boolean>(false);
  const [bet1Loading, setBet1Loading] = useState<boolean>(false);

  const [bet2Amount, setBet2Amount] = useState<number>(25);
  const [bet2AutoCashOut, setBet2AutoCashOut] = useState<string>('3.50');
  const [bet2AutoEnabled, setBet2AutoEnabled] = useState<boolean>(false);
  const [bet2Loading, setBet2Loading] = useState<boolean>(false);

  const [betTab, setBetTab] = useState<'all_bets' | 'my_bets'>('all_bets');

  const userBetSlot1 = jetxRound?.bets.find(b => b.userId === user?.id && b.slot === 1);
  const userBetSlot2 = jetxRound?.bets.find(b => b.userId === user?.id && b.slot === 2);

  // ---------- Bet logic (unchanged) ----------
  const handlePlaceBet = async (slot: 1 | 2) => {
    if (!token || !user) return;
    const amount = slot === 1 ? bet1Amount : bet2Amount;
    const autoEnabled = slot === 1 ? bet1AutoEnabled : bet2AutoEnabled;
    const autoTarget = slot === 1 ? bet1AutoCashOut : bet2AutoCashOut;
    const setLoading = slot === 1 ? setBet1Loading : setBet2Loading;

    if (amount <= 0 || isNaN(amount)) {
      addToast({ type: 'error', title: 'Invalid Bet', message: 'Bet amount must be greater than $0' });
      return;
    }
    if (amount > balance) {
      addToast({ type: 'error', title: 'Insufficient Balance', message: 'You do not have enough demo coins' });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/jetx/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          betAmount: amount,
          autoCashOut: autoEnabled && parseFloat(autoTarget) >= 1.01 ? parseFloat(autoTarget) : null,
          slot
        })
      });
      const data = await res.json();
      if (data.success) {
        updateUserBalance(data.balance);
        refreshLedger();
        audio.playBet();
        addToast({ type: 'success', title: `Bet Placed (Slot ${slot})`, message: `$${amount.toFixed(2)} entered for next flight.` });
      } else {
        addToast({ type: 'error', title: 'Bet Failed', message: data.error || 'Failed to place bet' });
      }
    } catch {
      addToast({ type: 'error', title: 'Network Error', message: 'Could not contact server' });
    } finally {
      setLoading(false);
    }
  };

  const handleCashOut = async (bet: JetXBet) => {
    if (!token || !bet || bet.cashedOut) return;
    const setLoading = bet.slot === 1 ? setBet1Loading : setBet2Loading;
    setLoading(true);
    try {
      const res = await fetch('/api/jetx/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ betId: bet.id })
      });
      const data = await res.json();
      if (data.success) {
        updateUserBalance(data.balance);
        refreshLedger();
        audio.playCashout();
        triggerConfetti();
        addToast({ type: 'success', title: 'Cashed Out!', message: `Won $${data.payout.toFixed(2)} at ${data.multiplier.toFixed(2)}x!` });
      } else {
        addToast({ type: 'error', title: 'Cash Out Failed', message: data.error || 'Round might have crashed' });
      }
    } catch {
      addToast({ type: 'error', title: 'Network Error', message: 'Cashout request failed' });
    } finally {
      setLoading(false);
    }
  };

  const modifyBet = (slot: 1 | 2, action: 'half' | 'double' | 'min' | 'max' | 'add', addAmount?: number) => {
    const current = slot === 1 ? bet1Amount : bet2Amount;
    const setAmount = slot === 1 ? setBet1Amount : setBet2Amount;
    if (action === 'half') setAmount(Math.max(1, +(current / 2).toFixed(2)));
    else if (action === 'double') setAmount(Math.min(balance, +(current * 2).toFixed(2)));
    else if (action === 'min') setAmount(1.0);
    else if (action === 'max') setAmount(Math.min(500, Math.floor(balance)));
    else if (action === 'add' && addAmount) setAmount(Math.min(balance, +(current + addAmount).toFixed(2)));
  };

  const phase: JetXPhase = jetxRound?.phase || 'PREPARING';
  const multiplier = jetxRound?.multiplier || 1.0;
  const timeRemaining = jetxRound?.timeRemaining ?? 5.0;

  // ---------- Feed live round state into the render loop via a ref ----------
  const stateRef = useRef({ phase: 'PREPARING' as JetXPhase, multiplier: 1, tickAt: 0, crashPoint: 1 });
  useEffect(() => {
    const s = stateRef.current;
    if (s.multiplier !== multiplier || s.phase !== phase) s.tickAt = performance.now();
    s.phase = phase;
    s.multiplier = multiplier;
    s.crashPoint = jetxRound?.crashPoint || multiplier;
  }, [phase, multiplier, jetxRound?.crashPoint]);

  // ---------- Sound: realistic jet engine driven by the round phase ----------
  useEffect(() => {
    audio.jetMount();
    return () => audio.jetUnmount();
  }, []);

  const [musicOn, setMusicOn] = useState(audio.musicOn);
  const soundPhaseRef = useRef<JetXPhase>(phase);
  useEffect(() => {
    const prev = soundPhaseRef.current;
    soundPhaseRef.current = phase;
    if (phase === 'PREPARING') audio.jetIdle(timeRemaining);
    else if (phase === 'FLYING') audio.jetThrottle(multiplier);
    else if (phase === 'CRASHED' && prev !== 'CRASHED') audio.playCrash();
  }, [phase, multiplier, timeRemaining]);

  const lastTickRef = useRef<number>(-1);
  useEffect(() => {
    if (phase !== 'PREPARING') { lastTickRef.current = -1; return; }
    const sec = Math.ceil(timeRemaining);
    if (timeRemaining > 0 && sec <= 3 && sec !== lastTickRef.current) {
      lastTickRef.current = sec;
      audio.playCountdownTick(sec <= 1);
    }
  }, [phase, timeRemaining]);

  // ---------- Single continuous render loop ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let W = 0, H = 0, dpr = 1;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // Static scenery
    const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random() * 0.85, s: rand(0.4, 1.6), p: rand(0, Math.PI * 2) }));
    const clouds = Array.from({ length: 9 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.6, 1.5), f: rand(0.35, 1) }));
    const streaks = Array.from({ length: 18 }, () => ({ x: Math.random(), y: Math.random(), l: rand(40, 140) }));

    const particles: Particle[] = [];
    let raf = 0;
    let last = performance.now();
    let prevPhase: JetXPhase | null = null;
    let dispM = 1;
    let alt = 0;
    let speed = 0;
    let scroll = 0;
    let climb = 0;
    let angle = 0;
    let shake = 0, flash = 0, ring = -1;
    let jetX = 0, jetY = 0, sjX = NaN, sjY = NaN;
    let crashT = 0, crashM = 1;
    let crashX = 0, crashY = 0;

    const explode = (x: number, y: number) => {
      crashX = x; crashY = y;
      for (let i = 0; i < 46; i++) {
        const a = rand(0, Math.PI * 2), v = rand(30, 230);
        particles.push({ kind: 'fire', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(6, 18), grow: rand(8, 22), life: 0, max: rand(0.5, 1.1), rot: 0, vr: 0 });
      }
      for (let i = 0; i < 34; i++) {
        const a = rand(0, Math.PI * 2), v = rand(15, 90);
        particles.push({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, r: rand(10, 22), grow: rand(18, 34), life: 0, max: rand(1.6, 3), rot: 0, vr: 0 });
      }
      for (let i = 0; i < 20; i++) {
        const a = rand(0, Math.PI * 2), v = rand(90, 280);
        particles.push({ kind: 'debris', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, r: rand(2, 5), grow: 0, life: 0, max: rand(1.4, 2.4), rot: rand(0, 6), vr: rand(-12, 12) });
      }
      for (let i = 0; i < 36; i++) {
        const a = rand(0, Math.PI * 2), v = rand(200, 480);
        particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1, 2.2), grow: 0, life: 0, max: rand(0.25, 0.6), rot: 0, vr: 0 });
      }
      shake = 1; flash = 1; ring = 0;
    };

    const ridge = (x: number, seed: number, amp: number) =>
      Math.sin(x * 0.0042 + seed) * amp + Math.sin(x * 0.011 + seed * 2.1) * amp * 0.45 + Math.sin(x * 0.027 + seed * 3.7) * amp * 0.18;

    const drawMountains = (base: number, par: number, seed: number, amp: number, color: string) => {
      if (base - amp * 1.7 > H) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 8; x += 8) ctx.lineTo(x, base - amp - ridge(x + scroll * par, seed, amp));
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      const ph = s.phase;

      // Phase transitions
      if (ph !== prevPhase) {
        if (ph === 'CRASHED') {
          crashM = Math.max(dispM, s.crashPoint || s.multiplier);
          crashT = Math.log(Math.max(1, crashM)) / GROWTH;
          if (prevPhase === 'FLYING') explode(jetX, jetY);
        } else if (ph === 'FLYING') {
          dispM = 1;
          particles.length = 0;
        } else if (ph === 'PREPARING') {
          dispM = 1; angle = 0;
          particles.length = 0;
        }
        prevPhase = ph;
      }

      // Smoothly interpolated multiplier
      let m = 1;
      if (ph === 'FLYING') {
        const base = Math.max(1, s.multiplier);
        const ext = clamp((now - s.tickAt) / 1000, 0, 0.06);
        m = Math.max(dispM, Math.exp(GROWTH * (Math.log(base) / GROWTH + ext)));
        dispM = m;
      } else if (ph === 'CRASHED') {
        m = crashM;
      }
      const t = ph === 'CRASHED' ? crashT : Math.log(m) / GROWTH;

      // Altitude / speed
      const targetAlt = ph === 'PREPARING' ? 0 : clamp(Math.log(m) / Math.log(30), 0, 1);
      alt = lerp(alt, targetAlt, ph === 'PREPARING' ? dt * 2 : dt * 4);
      const targetSpeed = ph === 'FLYING' ? 140 + 320 * clamp(Math.log(m) / Math.log(12), 0, 1) : 0;
      speed = ph === 'CRASHED' ? speed * Math.max(0, 1 - dt * 1.6) : lerp(speed, targetSpeed, dt * 2.5);
      scroll += speed * dt;
      if (ph === 'FLYING') climb += speed * dt * 0.35;

      // HUD text
      if (multTextRef.current) {
        multTextRef.current.textContent = ph === 'PREPARING' ? '1.00x' : `${(Math.floor(m * 100) / 100).toFixed(2)}x`;
      }
      if (altTextRef.current) altTextRef.current.textContent = (ph === 'PREPARING' ? 0 : Math.round(Math.log(m) * 14500)).toLocaleString('en-US');
      if (spdTextRef.current) spdTextRef.current.textContent = String(Math.round(ph === 'PREPARING' ? 0 : 160 + speed * 1.35));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      if (shake > 0) {
        ctx.translate(rand(-1, 1) * shake * 12, rand(-1, 1) * shake * 12);
        shake = Math.max(0, shake - dt * 1.8);
      }

      // --- Sky ---
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, mixRGB([24, 33, 64], [2, 4, 12], alt));
      sky.addColorStop(0.55, mixRGB([70, 48, 102], [7, 11, 30], alt));
      sky.addColorStop(0.85, mixRGB([214, 104, 62], [14, 22, 52], alt));
      sky.addColorStop(1, mixRGB([250, 166, 82], [20, 30, 66], alt));
      ctx.fillStyle = sky;
      ctx.fillRect(-20, -20, W + 40, H + 40);

      // Sun glow (sinks as we climb)
      const sunY = H * 0.9 + alt * H * 0.8;
      if (sunY < H + 160) {
        const sg = ctx.createRadialGradient(W * 0.8, sunY, 0, W * 0.8, sunY, 220);
        sg.addColorStop(0, `rgba(255,214,140,${0.55 * (1 - alt)})`);
        sg.addColorStop(0.25, `rgba(255,150,80,${0.25 * (1 - alt)})`);
        sg.addColorStop(1, 'rgba(255,120,60,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
      }

      // Stars
      const starA = 0.12 + alt * 0.88;
      for (const st of stars) {
        const tw = 0.6 + 0.4 * Math.sin(now * 0.002 + st.p);
        const x = (((st.x * W - scroll * 0.03) % W) + W) % W;
        ctx.fillStyle = `rgba(226,232,255,${starA * tw * (1 - st.y * 0.7)})`;
        ctx.fillRect(x, st.y * H, st.s, st.s);
      }

      // Mountains (sink with altitude)
      drawMountains(H * 0.74 + alt * H * 0.9, 0.12, 1.7, 34, mixRGB([62, 44, 92], [12, 14, 34], alt, 0.9));
      const haze = ctx.createLinearGradient(0, H * 0.6, 0, H);
      haze.addColorStop(0, 'rgba(255,170,110,0)');
      haze.addColorStop(1, `rgba(255,150,100,${0.18 * (1 - alt)})`);
      ctx.fillStyle = haze; ctx.fillRect(0, H * 0.6, W, H * 0.4);
      drawMountains(H * 0.86 + alt * H * 1.4, 0.32, 4.2, 26, mixRGB([30, 24, 52], [8, 10, 24], alt));

      // Ground / runway (only near ground level)
      const groundY = H - 30 + clamp(Math.log(Math.max(1, ph === 'CRASHED' ? 1 : m)) * H * 3.2, 0, H);
      if (groundY < H + 4) {
        const gg = ctx.createLinearGradient(0, groundY, 0, H);
        gg.addColorStop(0, '#1b2030'); gg.addColorStop(1, '#0b0e17');
        ctx.fillStyle = gg; ctx.fillRect(-20, groundY, W + 40, H - groundY + 40);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(-20, groundY, W + 40, 1);
        const off = scroll % 60;
        ctx.fillStyle = 'rgba(241,245,249,0.55)';
        for (let x = -off; x < W; x += 60) ctx.fillRect(x, groundY + 13, 28, 2);
        for (let i = 0, x = -((scroll * 1) % 44); x < W; x += 44, i++) {
          const on = (Math.floor(now / 90) + i) % 8 === 0;
          ctx.fillStyle = on ? 'rgba(250,204,21,0.95)' : 'rgba(250,204,21,0.35)';
          ctx.beginPath(); ctx.arc(x, groundY + 4, on ? 2.2 : 1.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(59,130,246,0.5)';
          ctx.beginPath(); ctx.arc(x + 22, groundY + 24, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      }

      // Clouds (pass downward as we climb)
      for (const c of clouds) {
        const cx = W + 220 - ((((c.x * (W + 440)) + scroll * c.f * 0.7) % (W + 440)) + (W + 440)) % (W + 440);
        const cy = ((c.y * (H + 200) + climb * c.f) % (H + 200)) - 100;
        const sc = c.s * (W < 600 ? 0.7 : 1);
        const tint = mixRGB([255, 214, 200], [190, 200, 230], alt, 0.09 + 0.05 * c.f);
        ctx.fillStyle = tint;
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          ctx.ellipse(cx + (k - 2) * 26 * sc, cy + Math.abs(k - 2) * 5 * sc, (34 - Math.abs(k - 2) * 6) * sc, (16 - Math.abs(k - 2) * 2) * sc, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Speed streaks at high velocity
      if (ph === 'FLYING' && m > 2.5) {
        const sa = clamp((m - 2.5) / 6, 0, 0.35);
        ctx.strokeStyle = `rgba(255,255,255,${sa})`; ctx.lineWidth = 1;
        ctx.beginPath();
        for (const sk of streaks) {
          const x = W - ((((sk.x * (W + 200)) + scroll * 2.2) % (W + 200)) + (W + 200)) % (W + 200);
          ctx.moveTo(x, sk.y * H); ctx.lineTo(x + sk.l, sk.y * H);
        }
        ctx.stroke();
      }

      // --- Flight graph ---
      const left = W < 600 ? 34 : 46, right = W - (W < 600 ? 60 : 110), top = 36, bottom = H - 34;
      const xMax = Math.max(10, t / 0.72);
      const yMax = Math.max(2, 1 + (m - 1) / 0.66);
      const mapX = (tt: number) => left + (tt / xMax) * (right - left);
      const mapY = (mm: number) => bottom - ((mm - 1) / (yMax - 1)) * (bottom - top);

      // Grid + axis labels
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let i = 1; i <= 4; i++) {
        const mv = 1 + ((yMax - 1) * i) / 4;
        const y = mapY(mv);
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(W - 10, y); ctx.stroke();
        ctx.fillStyle = 'rgba(203,213,225,0.5)';
        ctx.fillText(`${mv.toFixed(mv < 10 ? 1 : 0)}x`, left - 6, y);
      }
      const step = xMax <= 12 ? 2 : xMax <= 30 ? 5 : xMax <= 80 ? 10 : 20;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      if (ph !== 'PREPARING') for (let sx = step; sx < xMax; sx += step) {
        ctx.fillStyle = 'rgba(203,213,225,0.4)';
        ctx.fillText(`${sx}s`, mapX(sx), bottom + 10);
      }

      if (ph !== 'PREPARING') {
        const N = 64;
        const pts: [number, number][] = [];
        for (let i = 0; i <= N; i++) {
          const tt = (t * i) / N;
          pts.push([mapX(tt), mapY(Math.exp(GROWTH * tt))]);
        }
        const crashed = ph === 'CRASHED';
        const area = ctx.createLinearGradient(0, top, 0, bottom);
        area.addColorStop(0, crashed ? 'rgba(239,68,68,0.28)' : 'rgba(250,204,21,0.26)');
        area.addColorStop(1, 'rgba(250,204,21,0)');
        ctx.fillStyle = area;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], bottom);
        for (const p of pts) ctx.lineTo(p[0], p[1]);
        ctx.lineTo(pts[N][0], bottom);
        ctx.closePath(); ctx.fill();

        ctx.save();
        ctx.shadowColor = crashed ? 'rgba(239,68,68,0.8)' : 'rgba(250,204,21,0.8)';
        ctx.shadowBlur = 14;
        ctx.strokeStyle = crashed ? '#ef4444' : '#facc15';
        ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();
        ctx.restore();
      }

      // Jet position & pitch
      const scale = clamp(W / 1000, 0.5, 0.85);
      let targetAngle = 0;
      let tx0 = jetX, ty0 = jetY;
      if (ph === 'PREPARING') {
        tx0 = left + 70 * scale;
        ty0 = bottom - 46 * scale + Math.sin(now * 0.004) * 1.2;
      } else if (ph === 'FLYING') {
        tx0 = mapX(t) + 10 * scale;
        ty0 = mapY(m) - 8 * scale + Math.sin(now * 0.003) * 1.6 * scale;
        const dyPerSec = (GROWTH * m / (yMax - 1)) * (bottom - top);
        const dxPerSec = (right - left) / xMax;
        targetAngle = clamp(-Math.atan2(dyPerSec, dxPerSec), -0.7, 0);
      }
      if (Number.isNaN(sjX) || ph === 'CRASHED') { sjX = tx0; sjY = ty0; }
      const kPos = 1 - Math.exp(-dt * (ph === 'FLYING' ? 14 : 8));
      sjX = lerp(sjX, tx0, kPos); sjY = lerp(sjY, ty0, kPos);
      jetX = sjX; jetY = sjY;
      angle = lerp(angle, targetAngle, 1 - Math.exp(-dt * 6));

      // Contrail emission
      if (ph === 'FLYING') {
        const ca = Math.cos(angle), sa = Math.sin(angle);
        for (const [nx, ny] of NOZZLES) {
          const tx = jetX + (ca * (nx - 4) - sa * ny) * scale;
          const ty = jetY + (sa * (nx - 4) + ca * ny) * scale;
          particles.push({ kind: 'trail', x: tx + rand(-1, 1), y: ty + rand(-1, 1), vx: -speed * 0.35 - rand(10, 40), vy: rand(-6, 6) + speed * 0.06, r: rand(2.5, 4.5), grow: rand(10, 18), life: 0, max: rand(1.1, 1.8), rot: 0, vr: 0 });
        }
      }

      // Particles: update
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.max) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.r += p.grow * dt;
        if (p.kind === 'debris') { p.vy += 420 * dt; p.rot += p.vr * dt; }
        else if (p.kind === 'smoke') { p.vx *= 1 - dt * 0.8; p.vy = p.vy * (1 - dt * 0.8) - 12 * dt; p.x -= speed * 0.2 * dt; }
        else if (p.kind === 'fire') { p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5; }
        else if (p.kind === 'spark') { p.vy += 200 * dt; }
      }

      // Particles: draw (smoke/trail → jet → fire/sparks/debris)
      for (const p of particles) {
        const k = p.life / p.max;
        if (p.kind === 'trail') {
          ctx.fillStyle = mixRGB([255, 222, 89], [226, 232, 240], Math.min(1, k * 2.2), 0.34 * (1 - k));
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'smoke') {
          ctx.fillStyle = `rgba(40,38,44,${0.55 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (ph !== 'CRASHED') {
        ctx.save();
        ctx.translate(jetX, jetY);
        ctx.rotate(angle);
        ctx.scale(scale, scale);
        // soft shadow on runway
        if (ph === 'PREPARING') {
          const sg = ctx.createRadialGradient(0, 52, 0, 0, 52, 70);
          sg.addColorStop(0, 'rgba(0,0,0,0.4)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sg;
          ctx.beginPath(); ctx.ellipse(0, 52, 70, 6, 0, 0, Math.PI * 2); ctx.fill();
        }
        const flame = ph === 'PREPARING' ? 0.18 : clamp(0.55 + Math.log(m) * 0.35, 0.55, 1);
        if (ph === 'FLYING') ctx.scale(1, 1 - 0.05 * (0.5 + 0.5 * Math.sin(now * 0.0022)));
        drawJet(ctx, now, flame);
        ctx.restore();
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of particles) {
        const k = p.life / p.max;
        if (p.kind === 'fire') {
          const fg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          fg.addColorStop(0, `rgba(255,240,190,${0.9 * (1 - k)})`);
          fg.addColorStop(0.4, `rgba(255,140,40,${0.7 * (1 - k)})`);
          fg.addColorStop(1, 'rgba(200,40,10,0)');
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'spark') {
          ctx.strokeStyle = `rgba(255,220,140,${1 - k})`; ctx.lineWidth = p.r;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
        }
      }
      ctx.restore();
      for (const p of particles) {
        if (p.kind !== 'debris') continue;
        const k = p.life / p.max;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = `rgba(71,85,105,${1 - k})`;
        ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r);
        ctx.fillStyle = `rgba(255,150,60,${0.8 * (1 - k)})`;
        ctx.fillRect(-p.r * 0.3, -p.r * 0.3, p.r * 0.6, p.r * 0.6);
        ctx.restore();
      }

      // Shockwave ring
      if (ring >= 0 && ring < 1) {
        ctx.strokeStyle = `rgba(255,200,140,${0.6 * (1 - ring)})`;
        ctx.lineWidth = 3 * (1 - ring) + 0.5;
        ctx.beginPath(); ctx.arc(crashX, crashY, 20 + ring * 200, 0, Math.PI * 2); ctx.stroke();
        ring += dt * 1.5;
      }
      ctx.restore(); // end shake

      // Flash
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,200,150,${flash * 0.4})`;
        ctx.fillRect(0, 0, W, H);
        flash = Math.max(0, flash - dt * 3);
      }

      // Vignette
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  // ---------- Derived UI data ----------
  const roundBets = (jetxRound?.bets || []).filter(b => (betTab === 'my_bets' ? b.userId === user?.id : true));
  const totalWagered = (jetxRound?.bets || []).reduce((a, b) => a + b.betAmount, 0);
  const history = recentRounds.slice(0, 18);
  const pillClass = (x: number) =>
    x >= 10 ? 'bg-brand/15 text-brand' : x >= 2 ? 'bg-win/15 text-win' : 'bg-ink-700 text-ink-300';

  const openVerify = () => {
    if (jetxRound) {
      setSelectedRoundForVerify({
        roundId: jetxRound.roundId,
        roundNumber: jetxRound.roundNumber,
        crashPoint: jetxRound.crashPoint || 1.0,
        serverSeedHash: jetxRound.serverSeedHash,
        serverSeed: jetxRound.serverSeed || 'Revealed on Crash',
        clientSeed: jetxRound.clientSeed,
        nonce: jetxRound.nonce,
        timestamp: Date.now()
      });
    }
    setIsProvablyFairOpen(true);
  };

  const slots = [
    { slot: 1 as const, amount: bet1Amount, setAmount: setBet1Amount, auto: bet1AutoCashOut, setAuto: setBet1AutoCashOut, autoOn: bet1AutoEnabled, setAutoOn: setBet1AutoEnabled, loading: bet1Loading, bet: userBetSlot1 },
    { slot: 2 as const, amount: bet2Amount, setAmount: setBet2Amount, auto: bet2AutoCashOut, setAuto: setBet2AutoCashOut, autoOn: bet2AutoEnabled, setAutoOn: setBet2AutoEnabled, loading: bet2Loading, bet: userBetSlot2 }
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      {/* ================= Left: flight deck + bet panels ================= */}
      <div className="min-w-0 space-y-3">
        <div className="rounded-xl overflow-hidden bg-ink-950 border border-ink-700">
          {/* History + round bar */}
          <div className="flex items-center gap-2 px-3 h-11 border-b border-ink-800 bg-ink-900">
            <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {history.length === 0 && <span className="text-xs text-ink-500">No flights yet</span>}
              {history.map(r => (
                <button
                  key={r.roundId}
                  onClick={() => { setSelectedRoundForVerify(r); setIsProvablyFairOpen(true); }}
                  title={`Round #${r.roundNumber}`}
                  className={`shrink-0 px-2 py-0.5 rounded-md text-xs font-bold tabular-nums hover:brightness-125 ${pillClass(r.crashPoint)}`}
                >
                  {r.crashPoint.toFixed(2)}x
                </button>
              ))}
            </div>
            <span className="hidden sm:inline text-xs text-ink-400 tabular-nums">#{jetxRound?.roundNumber ?? '—'}</span>
            <div className="shrink-0 flex items-center rounded-md bg-ink-800">
              <button
                onClick={() => { audio.setMusic(!musicOn); setMusicOn(!musicOn); }}
                aria-label={musicOn ? 'Turn music off' : 'Turn music on'}
                aria-pressed={musicOn}
                title={musicOn ? 'Music on' : 'Music off'}
                className={`grid place-items-center w-7 h-7 rounded-md hover:bg-ink-700 ${musicOn && soundEnabled ? 'text-brand' : 'text-ink-500'}`}
              >
                {musicOn ? <Music className="w-4 h-4" /> : <Music2 className="w-4 h-4 opacity-50" />}
              </button>
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                aria-label={soundEnabled ? "Mute sound" : "Turn sound on"}
                aria-pressed={soundEnabled}
                title={soundEnabled ? "Sound on" : "Sound off"}
                className={`grid place-items-center w-7 h-7 rounded-md hover:bg-ink-700 ${soundEnabled ? "text-white" : "text-ink-400"}`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              {soundEnabled && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundVolume}
                  onChange={e => setSoundVolume(parseFloat(e.target.value))}
                  aria-label="Volume"
                  className="hidden sm:block w-16 mr-2 h-1 accent-brand cursor-pointer"
                />
              )}
            </div>
            <button onClick={openVerify} className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-md bg-ink-800 hover:bg-ink-700 text-xs font-semibold text-ink-300 hover:text-white">
              <ShieldCheck className="w-3.5 h-3.5 text-win" /> Fairness
            </button>
          </div>

          {/* Canvas viewport */}
          <div ref={wrapRef} className="relative h-[300px] sm:h-[420px] xl:h-[460px]">
            <canvas ref={canvasRef} className="absolute inset-0 block" aria-label="SkyJet flight view" />

            {/* Multiplier */}
            <div className="absolute inset-x-0 top-[18%] flex flex-col items-center pointer-events-none select-none">
              <span
                ref={multTextRef}
                className={`font-black tabular-nums tracking-tight leading-none text-5xl sm:text-7xl drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] transition-colors ${
                  phase === 'CRASHED' ? 'text-red-500' : phase === 'PREPARING' ? 'text-white/30' : 'text-white'
                }`}
              />
              {phase === 'CRASHED' && (
                <span className="mt-2 px-3 py-1 rounded-md bg-red-500/15 border border-red-500/30 text-red-400 text-xs sm:text-sm font-bold uppercase tracking-widest">
                  Crashed
                </span>
              )}
              {phase === 'FLYING' && (
                <span className="mt-2 text-xs font-semibold uppercase tracking-widest text-white/60">Climbing</span>
              )}
            </div>

            {/* Takeoff countdown */}
            {phase === 'PREPARING' && (
              <div className="absolute inset-x-0 bottom-[22%] flex justify-center pointer-events-none">
                <div className="w-[240px] rounded-lg bg-ink-950/75 backdrop-blur-sm border border-ink-700 px-4 py-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-widest text-ink-300">Takeoff in</span>
                    <span className="font-black text-brand tabular-nums">{timeRemaining.toFixed(1)}s</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-ink-700 overflow-hidden">
                    <div
                      className="h-full bg-brand rounded-full transition-[width] duration-100 ease-linear"
                      style={{ width: `${clamp(timeRemaining / PREP_SECONDS, 0, 1) * 100}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-ink-400 text-center">Place your bets now</p>
                </div>
              </div>
            )}

            {/* Flight HUD */}
            <div className="absolute right-2 top-2 sm:right-3 sm:top-3 rounded-md bg-ink-950/60 backdrop-blur-sm border border-white/5 px-2.5 py-1.5 font-mono text-[10px] sm:text-[11px] leading-4 text-ink-300 pointer-events-none">
              <div>ALT <span ref={altTextRef} className="text-white tabular-nums">0</span> ft</div>
              <div>SPD <span ref={spdTextRef} className="text-white tabular-nums">0</span> kt</div>
            </div>
          </div>
        </div>

        {/* Bet panels */}
        <div className="grid gap-3 md:grid-cols-2">
          {slots.map(({ slot, amount, setAmount, auto, setAuto, autoOn, setAutoOn, loading, bet }) => {
            const locked = !!bet && !bet.cashedOut;
            const canBet = phase === 'PREPARING' && balance >= amount && amount > 0;
            return (
              <div key={slot} className="rounded-xl bg-ink-800 p-3 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-ink-400">Bet {slot}</span>
                  <label className="flex items-center gap-2 text-xs font-semibold text-ink-300 cursor-pointer select-none">
                    Auto cash out
                    <input
                      type="checkbox"
                      checked={autoOn}
                      onChange={e => setAutoOn(e.target.checked)}
                      disabled={locked}
                      className="peer sr-only"
                    />
                    <span className="relative w-8 h-[18px] rounded-full bg-ink-600 peer-checked:bg-win transition-colors after:absolute after:top-[3px] after:left-[3px] after:w-3 after:h-3 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px] peer-disabled:opacity-50" />
                  </label>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <div className="flex items-center rounded-md bg-ink-950 border border-ink-700 focus-within:border-ink-500">
                    <button onClick={() => modifyBet(slot, 'half')} disabled={locked} aria-label="Halve bet" className="px-2.5 py-2.5 text-ink-400 hover:text-white disabled:opacity-40">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-ink-500 text-sm">$</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={amount}
                      onChange={e => setAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                      disabled={!!bet && !bet.cashedOut && !bet.crashed}
                      className="w-full min-w-0 bg-transparent px-1 py-2 text-sm font-bold text-white tabular-nums outline-none text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button onClick={() => modifyBet(slot, 'double')} disabled={locked} aria-label="Double bet" className="px-2.5 py-2.5 text-ink-400 hover:text-white disabled:opacity-40">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className={`flex items-center rounded-md bg-ink-950 border border-ink-700 px-2 w-[92px] ${autoOn ? '' : 'opacity-50'}`}>
                    <input
                      type="number"
                      min={1.01}
                      step="0.01"
                      value={auto}
                      onChange={e => setAuto(e.target.value)}
                      disabled={locked}
                      aria-label="Auto cash out multiplier"
                      className="w-full min-w-0 bg-transparent py-2 text-sm font-bold text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="text-ink-400 text-sm font-bold">x</span>
                  </div>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                  <button onClick={() => modifyBet(slot, 'min')} disabled={locked} className="py-1.5 rounded bg-ink-700 hover:bg-ink-600 text-[11px] font-bold text-ink-300 hover:text-white disabled:opacity-40">Min</button>
                  {[1, 5, 10, 50].map(v => (
                    <button key={v} onClick={() => modifyBet(slot, 'add', v)} disabled={locked} className="py-1.5 rounded bg-ink-700 hover:bg-ink-600 text-[11px] font-bold text-ink-300 hover:text-white disabled:opacity-40">+{v}</button>
                  ))}
                  <button onClick={() => modifyBet(slot, 'max')} disabled={locked} className="py-1.5 rounded bg-ink-700 hover:bg-ink-600 text-[11px] font-bold text-ink-300 hover:text-white disabled:opacity-40">Max</button>
                </div>

                {/* Action (same state machine as before) */}
                {!bet ? (
                  <button
                    onClick={() => handlePlaceBet(slot)}
                    disabled={loading || phase !== 'PREPARING' || balance < amount || amount <= 0}
                    className={`w-full h-12 rounded-md text-sm font-extrabold transition-all ${
                      canBet ? 'bg-brand hover:bg-brand-hover text-ink-950 active:scale-[0.99]' : 'bg-ink-700 text-ink-400 cursor-not-allowed'
                    }`}
                  >
                    {phase === 'PREPARING' ? `Place Bet ($${amount.toFixed(2)})` : 'Waiting for Next Round'}
                  </button>
                ) : bet.cashedOut ? (
                  <div className="w-full h-12 rounded-md bg-win/10 border border-win/30 text-win text-sm font-bold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    Cashed Out @ {bet.cashedOutMultiplier?.toFixed(2)}x (+${bet.payout?.toFixed(2)})
                  </div>
                ) : phase === 'FLYING' ? (
                  <button
                    onClick={() => handleCashOut(bet)}
                    disabled={loading}
                    className="w-full h-12 rounded-md bg-win hover:brightness-110 text-ink-950 font-extrabold flex flex-col items-center justify-center leading-tight shadow-[0_0_24px_rgba(34,197,94,0.35)] active:scale-[0.99]"
                  >
                    <span className="text-[11px] uppercase tracking-widest opacity-80">Cash Out</span>
                    <span className="text-base tabular-nums">${(bet.betAmount * multiplier).toFixed(2)}</span>
                  </button>
                ) : phase === 'CRASHED' ? (
                  <div className="w-full h-12 rounded-md bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-bold flex items-center justify-center gap-2">
                    <XCircle className="w-4 h-4" />
                    Bet Lost (-${bet.betAmount.toFixed(2)})
                  </div>
                ) : (
                  <div className="w-full h-12 rounded-md bg-brand/10 border border-brand/30 text-brand text-sm font-bold flex items-center justify-center gap-2">
                    <Clock className="w-4 h-4" />
                    Bet Active: ${bet.betAmount.toFixed(2)} (Flight Ready)
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ================= Right: live bets ================= */}
      <aside className="rounded-xl bg-ink-800 flex flex-col min-h-[320px] lg:max-h-[calc(460px+44px+260px)] overflow-hidden">
        <div className="p-3 border-b border-ink-700 space-y-3">
          <div className="flex p-1 rounded-full bg-ink-950">
            {(['all_bets', 'my_bets'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setBetTab(tab)}
                className={`flex-1 py-1.5 rounded-full text-xs font-bold transition-colors ${betTab === tab ? 'bg-ink-600 text-white' : 'text-ink-400 hover:text-white'}`}
              >
                {tab === 'all_bets' ? 'All Bets' : 'My Bets'}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between text-xs text-ink-400">
            <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {jetxRound?.bets.length || 0} players</span>
            <span>Total <b className="text-white tabular-nums">${totalWagered.toFixed(2)}</b></span>
          </div>
        </div>
        <div className="grid grid-cols-[1fr_64px_56px_70px] gap-2 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-ink-500">
          <span>Player</span><span className="text-right">Bet</span><span className="text-right">Multi</span><span className="text-right">Payout</span>
        </div>
        <div className="flex-1 overflow-y-auto no-scrollbar px-1.5 pb-2">
          {roundBets.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-ink-500 text-sm gap-2">
              <Plane className="w-6 h-6" />
              {betTab === 'my_bets' ? 'You have no bets this round' : 'Waiting for bets…'}
            </div>
          ) : (
            roundBets.map(b => {
              const mine = b.userId === user?.id;
              const lost = !b.cashedOut && (b.crashed || phase === 'CRASHED');
              return (
                <div
                  key={b.id}
                  className={`grid grid-cols-[1fr_64px_56px_70px] gap-2 items-center px-1.5 py-1.5 rounded-md text-xs ${
                    b.cashedOut ? 'bg-win/10' : mine ? 'bg-ink-700' : 'odd:bg-ink-850'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Avatar value={b.avatar || b.username} size="xs" />
                    <span className={`truncate ${mine ? 'text-brand font-bold' : 'text-ink-300'}`}>{b.username}</span>
                  </span>
                  <span className="text-right text-white tabular-nums">${b.betAmount.toFixed(2)}</span>
                  <span className={`text-right tabular-nums font-bold ${b.cashedOut ? 'text-win' : lost ? 'text-red-400' : 'text-ink-500'}`}>
                    {b.cashedOut ? `${b.cashedOutMultiplier?.toFixed(2)}x` : lost ? '—' : b.autoCashOut ? `@${b.autoCashOut.toFixed(2)}` : '…'}
                  </span>
                  <span className={`text-right tabular-nums font-bold ${b.cashedOut ? 'text-win' : lost ? 'text-red-400/70' : 'text-ink-400'}`}>
                    {b.cashedOut ? `+$${b.payout?.toFixed(2)}` : lost ? `-$${b.betAmount.toFixed(2)}` : phase === 'FLYING' ? `$${(b.betAmount * multiplier).toFixed(2)}` : '—'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};

export const SkyJetGame = JetXGame;
