// Canvas chart reproducing the source layout: dashed grid, glowing gradient curve, rocket on the tip,
// big multiplier, status pill, axis labels. Purely visual — reads the live curve from `getLive`.
import React, { useEffect, useRef } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import type { CrashLive } from '../useOpenPlayCrash.js';

interface Props {
  getLive: () => CrashLive;
  connected: boolean;
  variant?: 'rocket' | 'balloon';
}

const PAD = { left: 52, right: 24, top: 40, bottom: 44 };

const multColor = (phase: string, m: number) =>
  phase === 'crashed' ? '#ed4245' : m >= 10 ? '#35d06f' : m >= 5 ? '#ffc107' : m >= 2 ? '#f7931a' : '#ffffff';

export function GameChart({ getLive, connected, variant = 'rocket' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rocketRef = useRef<HTMLDivElement>(null);
  const boomRef = useRef<HTMLDivElement>(null);
  const multRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const yRef = useRef<HTMLDivElement>(null);
  const xRef = useRef<HTMLDivElement>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ro = new ResizeObserver(([e]) => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = e.contentRect;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      size.current = { w: width, h: height, dpr };
    });
    ro.observe(canvas);
    let raf = 0;
    let lastPhase = '';
    let lastLabels = '';

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const ctx = canvas.getContext('2d');
      const { w, h, dpr } = size.current;
      if (!ctx || !w || !h) return;
      const live = getLive();
      const { phase, multiplier, elapsed } = live;
      const maxT = Math.max(elapsed + 2, 8);
      const maxM = Math.max(multiplier * 1.3, 2);
      const cw = w - PAD.left - PAD.right;
      const ch = h - PAD.top - PAD.bottom;
      const tx = (t: number) => PAD.left + (t / maxT) * cw;
      const my = (m: number) => h - PAD.bottom - ((m - 1) / (maxM - 1)) * ch;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(120, 150, 175, 0.18)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) { const y = PAD.top + (ch * i) / 5; ctx.moveTo(PAD.left, y); ctx.lineTo(w - PAD.right, y); }
      for (let i = 0; i <= 4; i++) { const x = PAD.left + (cw * i) / 4; ctx.moveTo(x, PAD.top); ctx.lineTo(x, h - PAD.bottom); }
      ctx.stroke();
      ctx.setLineDash([]);

      let endX = PAD.left, endY = h - PAD.bottom, angle = -Math.PI / 4;
      if (phase !== 'betting' && elapsed > 0) {
        const n = Math.min(200, Math.max(80, Math.floor(elapsed * 20)));
        const growth = elapsed > 0 ? Math.log(Math.max(multiplier, 1.0001)) / elapsed : 0.1;
        const pts: [number, number][] = [];
        for (let i = 0; i <= n; i++) { const t = (elapsed * i) / n; pts.push([tx(t), Math.max(PAD.top, my(Math.exp(growth * t)))]); }
        const crashed = phase === 'crashed';
        [endX, endY] = pts[n];
        const p1 = pts[Math.max(0, n - 10)];
        angle = Math.atan2(endY - p1[1], endX - p1[0]);

        const fill = ctx.createLinearGradient(PAD.left, h - PAD.bottom, endX, endY);
        if (crashed) { fill.addColorStop(0, 'rgba(237,66,69,0.02)'); fill.addColorStop(0.5, 'rgba(237,66,69,0.25)'); fill.addColorStop(1, 'rgba(237,66,69,0.5)'); }
        else { fill.addColorStop(0, 'rgba(255,165,0,0.02)'); fill.addColorStop(0.3, 'rgba(255,165,0,0.15)'); fill.addColorStop(0.6, 'rgba(255,180,50,0.35)'); fill.addColorStop(1, 'rgba(255,200,80,0.6)'); }
        ctx.beginPath();
        ctx.moveTo(PAD.left, h - PAD.bottom);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.lineTo(endX, h - PAD.bottom);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();

        const stroke = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.stroke(); };
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = crashed ? 'rgba(237,66,69,0.15)' : 'rgba(247,147,26,0.15)';
        ctx.lineWidth = 12; ctx.shadowColor = crashed ? '#ed4245' : '#f7931a'; ctx.shadowBlur = 10;
        stroke();
        ctx.shadowBlur = 0;
        const lg = ctx.createLinearGradient(PAD.left, 0, endX, 0);
        if (crashed) { lg.addColorStop(0, '#f7931a'); lg.addColorStop(0.7, '#ed4245'); lg.addColorStop(1, '#ed4245'); }
        else { lg.addColorStop(0, '#f7931a'); lg.addColorStop(0.5, '#ffaa33'); lg.addColorStop(0.8, '#ffcc66'); lg.addColorStop(1, '#ffffff'); }
        ctx.strokeStyle = lg; ctx.lineWidth = 4;
        stroke();
      }

      // overlays (DOM, GPU-composited)
      const rocket = rocketRef.current, boom = boomRef.current;
      if (rocket) {
        rocket.style.display = phase === 'running' ? 'block' : 'none';
        rocket.style.transform = variant === 'balloon'
          ? `translate(${endX}px, ${endY}px) translate(-50%, -80%)`
          : `translate(${endX}px, ${endY}px) translate(-50%, -50%) rotate(${angle + Math.PI / 2}rad)`;
      }
      if (boom && phase !== lastPhase) {
        if (phase === 'crashed') {
          boom.style.transform = `translate(${endX}px, ${endY}px) translate(-50%, -50%)`;
          boom.classList.remove('openplay-crash-boom-on');
          void boom.offsetWidth; // restart animation
          boom.classList.add('openplay-crash-boom-on');
        } else boom.classList.remove('openplay-crash-boom-on');
      }
      lastPhase = phase;

      const color = multColor(phase, multiplier);
      if (multRef.current) {
        multRef.current.textContent = `${multiplier.toFixed(2)}×`;
        multRef.current.style.color = color;
        multRef.current.style.textShadow = `0 0 40px ${color}50, 0 0 80px ${color}30`;
        multRef.current.style.opacity = phase === 'betting' ? '0.35' : '1';
      }
      if (statusRef.current) {
        const txt = phase === 'betting' ? `Starting in ${live.countdown.toFixed(1)}s` : phase === 'crashed' ? `Crashed @ ${multiplier.toFixed(2)}×` : '';
        statusRef.current.textContent = txt;
        statusRef.current.dataset.phase = phase;
        statusRef.current.style.display = txt ? 'inline-block' : 'none';
      }
      const labelsKey = `${Math.round(maxM * 10)}|${Math.ceil(maxT)}|${Math.floor(elapsed)}`;
      if (labelsKey !== lastLabels && yRef.current && xRef.current) {
        lastLabels = labelsKey;
        const top = Math.round(maxM * 10) / 10;
        yRef.current.innerHTML = Array.from({ length: 6 }, (_, k) => `<span>${(1 + ((top - 1) * (5 - k)) / 5).toFixed(1)}×</span>`).join('');
        const rm = Math.ceil(maxT), step = Math.ceil(rm / 4);
        const xs: string[] = [];
        for (let i = step; i <= rm; i += step) xs.push(`<span>${i}s</span>`);
        xRef.current.innerHTML = xs.join('') + `<em>Total ${Math.floor(elapsed)}s</em>`;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [getLive, variant]);

  return (
    <div className="openplay-crash-chart">
      <canvas ref={canvasRef} className="openplay-crash-canvas" />
      <div ref={rocketRef} className="openplay-crash-rocket" aria-hidden>
        {variant === 'balloon' ? (
          <svg viewBox="-30 -40 60 96" width="56" height="90">
            <defs><radialGradient id="openplay-balloon" cx="35%" cy="30%"><stop offset="0" stopColor="#ffd6e7" /><stop offset=".45" stopColor="#ff5d8f" /><stop offset="1" stopColor="#b3134a" /></radialGradient></defs>
            <path d="M0 -38 C22 -38 28 -14 18 4 C12 14 5 20 0 24 C-5 20 -12 14 -18 4 C-28 -14 -22 -38 0 -38Z" fill="url(#openplay-balloon)" />
            <path d="M-6 -30 Q-16 -22 -14 -8" stroke="#fff8" strokeWidth="4" fill="none" strokeLinecap="round" />
            <path d="M-3 24 L3 24 L0 28Z" fill="#b3134a" />
            <path d="M0 28 Q-6 36 0 42 T0 54" stroke="#e2e8f0" strokeWidth="1.5" fill="none" />
          </svg>
        ) : <svg viewBox="-20 -36 40 80" width="44" height="88">
          <defs><linearGradient id="openplay-rocket-body" x1="0" x2="1"><stop offset="0" stopColor="#e2e8f0" /><stop offset="1" stopColor="#94a3b8" /></linearGradient></defs>
          <path className="openplay-crash-flame" d="M-7 20 Q0 46 7 20Z" fill="#ff7a1a" />
          <path d="M-4 20 Q0 34 4 20Z" fill="#ffe066" />
          <path d="M0 -34 C12 -22 13 0 10 20 L-10 20 C-13 0 -12 -22 0 -34Z" fill="url(#openplay-rocket-body)" />
          <circle cx="0" cy="-10" r="5" fill="#0ea5e9" stroke="#0b1d33" strokeWidth="2" />
          <path d="M-10 8 L-18 24 L-10 20Z M10 8 L18 24 L10 20Z" fill="#f7931a" />
        </svg>}
      </div>
      <div ref={boomRef} className="openplay-crash-boom" aria-hidden><i /><i /><i /></div>
      <div ref={yRef} className="openplay-crash-y" />
      <div ref={xRef} className="openplay-crash-x" />
      <div className="openplay-crash-center">
        <div ref={multRef} className="openplay-crash-mult">1.00×</div>
        <div ref={statusRef} className="openplay-crash-status" />
      </div>
      <div className="openplay-crash-net">
        {connected ? <Wifi className="w-3.5 h-3.5 text-emerald-400" /> : <WifiOff className="w-3.5 h-3.5 text-red-400" />}
        <span>{connected ? 'Connected' : 'Reconnecting…'}</span>
      </div>
    </div>
  );
}
