// Banner-style SVG poster art for every OpenPlay game, drawn for this project (no third-party images).
// Each poster = themed scene + a lit 3D hero object (real-looking slot cabinet, rocket, wheel, lottery globe…)
// + an extruded 3D logo. Slot posters reuse the game's own 3D symbol art from slots/art.ts.
import React from 'react';
import type { OpenPlayGame } from '../registry.js';
import { symbolIds, symbolUrl } from '../slots/art.js';

interface C { p: string; a: string; b: string; bg: string }

/** deterministic pseudo-random positions for decorative stars / bokeh (visual only) */
const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const splitName = (name: string): string[] => {
  const w = name.toUpperCase().split(' ');
  if (w.length < 2 || name.length <= 9) return [name.toUpperCase()];
  let best = 1, diff = Infinity;
  for (let i = 1; i < w.length; i++) {
    const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length);
    if (d < diff) { diff = d; best = i; }
  }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
};

/** Shared gradients and filters, ids prefixed per poster. */
function Defs({ p, a, b, bg }: C) {
  return (
    <defs>
      <radialGradient id={`${p}-bg`} cx="50%" cy="38%" r="75%"><stop offset="0" stopColor={a} stopOpacity={0.55} /><stop offset=".55" stopColor={bg} /><stop offset="1" stopColor="#04060a" /></radialGradient>
      <radialGradient id={`${p}-vig`} cx="50%" cy="45%" r="70%"><stop offset=".6" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.75} /></radialGradient>
      <linearGradient id={`${p}-floor`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={bg} stopOpacity={0} /><stop offset=".55" stopColor={bg} stopOpacity={0.85} /><stop offset="1" stopColor="#000" /></linearGradient>
      <linearGradient id={`${p}-ray`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={a} stopOpacity={0.9} /><stop offset="1" stopColor={a} stopOpacity={0} /></linearGradient>
      <linearGradient id={`${p}-chrome`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fdfdfd" /><stop offset=".3" stopColor="#b9c0cc" /><stop offset=".5" stopColor="#4f5765" /><stop offset=".72" stopColor="#e7ebf1" /><stop offset="1" stopColor="#6a7280" /></linearGradient>
      <linearGradient id={`${p}-chromeh`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#59616f" /><stop offset=".35" stopColor="#ffffff" /><stop offset=".6" stopColor="#c9d0da" /><stop offset="1" stopColor="#3a404c" /></linearGradient>
      <linearGradient id={`${p}-gold`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff7cc" /><stop offset=".35" stopColor="#f3c84b" /><stop offset=".6" stopColor="#9a5c08" /><stop offset=".8" stopColor="#ffe28a" /><stop offset="1" stopColor="#6a3e04" /></linearGradient>
      <linearGradient id={`${p}-face`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffdf0" /><stop offset=".38" stopColor="#ffe27a" /><stop offset=".62" stopColor={a} /><stop offset="1" stopColor="#5a2a00" /></linearGradient>
      <linearGradient id={`${p}-shine`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity={0.85} /><stop offset=".45" stopColor="#fff" stopOpacity={0} /></linearGradient>
      <linearGradient id={`${p}-drum`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#23262e" /><stop offset=".22" stopColor="#d9d4c8" /><stop offset=".5" stopColor="#fffdf6" /><stop offset=".78" stopColor="#d9d4c8" /><stop offset="1" stopColor="#23262e" /></linearGradient>
      <linearGradient id={`${p}-cabshade`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity={0.6} /><stop offset=".18" stopColor="#000" stopOpacity={0} /><stop offset=".4" stopColor="#fff" stopOpacity={0.18} /><stop offset=".82" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.65} /></linearGradient>
      <linearGradient id={`${p}-cabv`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity={0.35} /><stop offset=".25" stopColor="#000" stopOpacity={0} /><stop offset="1" stopColor="#000" stopOpacity={0.6} /></linearGradient>
      <radialGradient id={`${p}-knob`} cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset=".25" stopColor="#ff6a6a" /><stop offset=".65" stopColor="#c8102e" /><stop offset="1" stopColor="#3a0010" /></radialGradient>
      <radialGradient id={`${p}-coin`} cx="38%" cy="30%" r="75%"><stop offset="0" stopColor="#fffbe6" /><stop offset=".3" stopColor="#ffd34d" /><stop offset=".75" stopColor="#c07a10" /><stop offset="1" stopColor="#5a3404" /></radialGradient>
      <radialGradient id={`${p}-glass`} cx="40%" cy="30%" r="75%"><stop offset="0" stopColor="#fff" stopOpacity={0.35} /><stop offset=".6" stopColor="#fff" stopOpacity={0.05} /><stop offset="1" stopColor="#fff" stopOpacity={0.25} /></radialGradient>
      <filter id={`${p}-blur`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
      <filter id={`${p}-soft`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2" /></filter>
      <filter id={`${p}-drop`} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#000" floodOpacity=".65" /></filter>
    </defs>
  );
}

/** 3D extruded logo: shadow, dark extrusion layers, gold-to-theme face, top shine. */
function Logo({ name, p, a, bg }: { name: string } & C) {
  const lines = splitName(name);
  const size = Math.min(40, 266 / (Math.max(...lines.map(l => l.length)) * 0.74));
  const base = 282;
  const ys = lines.length === 1 ? [base - 4] : [base - size * 0.98, base];
  const font = { fontFamily: "'Arial Black','Arial Bold',Impact,sans-serif", fontWeight: 900, fontSize: size, textAnchor: 'middle' as const, letterSpacing: 0.5 };
  return (
    <g {...font}>
      {ys.map((y, i) => <text key={`g${i}`} x={150} y={y} fill={a} opacity={0.55} filter={`url(#${p}-blur)`}>{lines[i]}</text>)}
      {ys.map((y, i) => <text key={`s${i}`} x={150} y={y + 9} fill="#000" stroke="#000" strokeWidth={7} opacity={0.6} filter={`url(#${p}-soft)`}>{lines[i]}</text>)}
      {[6, 5, 4, 3, 2, 1].map(d => ys.map((y, i) => <text key={`e${d}${i}`} x={150} y={y + d} fill={d > 3 ? '#0a0604' : bg} stroke={d > 3 ? '#0a0604' : '#1a0d02'} strokeWidth={6} strokeLinejoin="round">{lines[i]}</text>))}
      {ys.map((y, i) => <text key={`f${i}`} x={150} y={y} fill={`url(#${p}-face)`} stroke="#2a1404" strokeWidth={4.5} strokeLinejoin="round" paintOrder="stroke">{lines[i]}</text>)}
      {ys.map((y, i) => <text key={`h${i}`} x={150} y={y} fill={`url(#${p}-shine)`}>{lines[i]}</text>)}
    </g>
  );
}

function Rays({ p, cy = 115 }: { p: string; cy?: number }) {
  return (
    <g opacity={0.22}>
      <g className="op-poster-rays" style={{ transformOrigin: `150px ${cy}px` }}>
        {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M150 ${cy} L118 ${cy - 260} L182 ${cy - 260}Z`} fill={`url(#${p}-ray)`} transform={`rotate(${i * (360 / 14)} 150 ${cy})`} />)}
      </g>
    </g>
  );
}

function Bokeh({ a, b, seed, n = 9 }: { a: string; b: string; seed: number; n?: number }) {
  const r = seeded(seed);
  return <g>{Array.from({ length: n }, (_, i) => <circle key={i} cx={r() * 300} cy={r() * 200} r={1 + r() * 2.4} fill={i % 2 ? a : b} opacity={0.35 + r() * 0.5} />)}</g>;
}

/** 3D gold coin (tilted ellipse with edge thickness) */
function Coin({ p, x, y, r, tilt = 0.42, rot = 0 }: { p: string; x: number; y: number; r: number; tilt?: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <ellipse cx={0} cy={r * tilt * 0.45} rx={r} ry={r * tilt} fill="#6a3e04" />
      <ellipse cx={0} cy={0} rx={r} ry={r * tilt} fill={`url(#${p}-coin)`} stroke="#8a5a0a" strokeWidth={1} />
      <ellipse cx={0} cy={0} rx={r * 0.7} ry={r * tilt * 0.7} fill="none" stroke="#fff3b0" strokeOpacity={0.7} strokeWidth={1.2} />
    </g>
  );
}

function CoinPile({ p }: { p: string }) {
  return (
    <g>
      {[[34, 214, 15, -12], [58, 222, 13, 8], [22, 232, 12, 0], [268, 214, 15, 10], [244, 224, 13, -6], [280, 234, 12, 0], [50, 240, 11, 0], [256, 244, 11, 0]].map(([x, y, r, rot], i) => <Coin key={i} p={p} x={x} y={y} r={r} rot={rot} />)}
    </g>
  );
}

/** Glossy 3D ball with a printed number disc (lottery style). */
function Ball({ id, x, y, r, c, n }: { id: string; x: number; y: number; r: number; c: string; n?: number }) {
  return (
    <g>
      <radialGradient id={id} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff" /><stop offset=".22" stopColor={c} /><stop offset=".78" stopColor={c} /><stop offset="1" stopColor="#0a0814" /></radialGradient>
      <ellipse cx={x + r * 0.15} cy={y + r * 1.02} rx={r * 0.85} ry={r * 0.22} fill="#000" opacity={0.45} />
      <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
      {n !== undefined && <>
        <circle cx={x} cy={y} r={r * 0.52} fill="#fff" opacity={0.95} />
        <text x={x} y={y + r * 0.2} textAnchor="middle" fontSize={r * 0.58} fontWeight={900} fontFamily="Arial Black,Arial,sans-serif" fill="#1a1a2a">{n}</text>
      </>}
      <ellipse cx={x - r * 0.35} cy={y - r * 0.45} rx={r * 0.28} ry={r * 0.16} fill="#fff" opacity={0.85} transform={`rotate(-30 ${x - r * 0.35} ${y - r * 0.45})`} />
    </g>
  );
}

/** A real-looking slot cabinet: marquee with chasing bulbs, chrome bezel, ivory reel drums, payline, buttons and a lever. */
function Machine({ p, id, a, b }: C & { id: string }) {
  const ids = symbolIds(id);
  const show = ids.length >= 3 ? [ids[ids.length - 2], ids[ids.length - 1], ids[ids.length - 3]] : ids;
  const above = ids.slice(0, 3), below = ids.slice(1, 4);
  const reelX = (i: number) => -72 + i * 49;
  return (
    <g transform="translate(150 106)" filter={`url(#${p}-drop)`}>
      <ellipse cx={0} cy={92} rx={104} ry={10} fill="#000" opacity={0.55} filter={`url(#${p}-soft)`} />
      {/* lever */}
      <rect x={90} y={-26} width={12} height={40} rx={4} fill={`url(#${p}-chromeh)`} />
      <path d="M97 -8 L112 -8 L112 -74" stroke={`url(#${p}-chromeh)`} strokeWidth={6} fill="none" strokeLinecap="round" />
      <circle cx={112} cy={-82} r={11} fill={`url(#${p}-knob)`} />
      {/* cabinet */}
      <path d="M-94 -66 Q-94 -104 -58 -106 L58 -106 Q94 -104 94 -66 L94 88 L-94 88Z" fill={a} />
      <path d="M-94 -66 Q-94 -104 -58 -106 L58 -106 Q94 -104 94 -66 L94 88 L-94 88Z" fill={`url(#${p}-cabv)`} />
      <path d="M-94 -66 Q-94 -104 -58 -106 L58 -106 Q94 -104 94 -66 L94 88 L-94 88Z" fill={`url(#${p}-cabshade)`} />
      <path d="M-94 -66 Q-94 -104 -58 -106 L58 -106 Q94 -104 94 -66 L94 88 L-94 88Z" fill="none" stroke={`url(#${p}-gold)`} strokeWidth={3} />
      {/* marquee */}
      <rect x={-76} y={-98} width={152} height={30} rx={9} fill="#08070c" stroke={`url(#${p}-gold)`} strokeWidth={3} />
      <rect x={-72} y={-94} width={144} height={22} rx={6} fill={b} opacity={0.18} />
      <text x={0} y={-77} textAnchor="middle" fontSize={15} fontWeight={900} fontFamily="Arial Black,Arial,sans-serif" fill={`url(#${p}-gold)`} stroke="#2a1404" strokeWidth={2.5} paintOrder="stroke" letterSpacing={2}>★ JACKPOT ★</text>
      {Array.from({ length: 13 }, (_, i) => <circle key={i} className={`op-poster-bulb ${i % 2 ? 'alt' : ''}`} cx={-72 + i * 12} cy={-102} r={2.6} fill={i % 2 ? '#fff6c8' : b} />)}
      {/* reel window */}
      <rect x={-82} y={-60} width={164} height={98} rx={12} fill={`url(#${p}-chrome)`} />
      <clipPath id={`${p}-win`}><rect x={-75} y={-53} width={150} height={84} rx={7} /></clipPath>
      <g clipPath={`url(#${p}-win)`}>
        <rect x={-75} y={-53} width={150} height={84} fill="#111" />
        {show.map((s, i) => (
          <g key={s}>
            <rect x={reelX(i)} y={-53} width={46} height={84} fill={`url(#${p}-drum)`} />
            {above[i] && <image href={symbolUrl(id, above[i])} x={reelX(i) + 3} y={-80} width={40} height={40} opacity={0.8} />}
            <image href={symbolUrl(id, s)} x={reelX(i) + 1} y={-33} width={44} height={44} />
            {below[i] && <image href={symbolUrl(id, below[i])} x={reelX(i) + 3} y={18} width={40} height={40} opacity={0.8} />}
          </g>
        ))}
        <rect x={-75} y={-53} width={150} height={84} fill={`url(#${p}-cabv)`} opacity={0.9} />
        <path d="M-75 -53 L-20 -53 L-60 31 L-75 31Z" fill="#fff" opacity={0.12} />
      </g>
      <path d="M-79 -11 L-71 -15 L-71 -7Z M79 -11 L71 -15 L71 -7Z" fill="#ff3b3b" />
      <path d="M-70 -11 H70" stroke="#ff3b3b" strokeWidth={1.6} opacity={0.75} />
      {/* button deck */}
      <path d="M-86 46 L86 46 L94 70 L-94 70Z" fill={`url(#${p}-chrome)`} />
      {[[-60, '#2ecc71'], [-32, '#3fa0ff'], [-4, '#ffd34d']].map(([x, c]) => <g key={x as number}><ellipse cx={x as number} cy={58} rx={10} ry={5} fill="#000" opacity={0.5} /><ellipse cx={x as number} cy={56} rx={10} ry={5} fill={c as string} /><ellipse cx={(x as number) - 3} cy={54.5} rx={4} ry={1.6} fill="#fff" opacity={0.7} /></g>)}
      <ellipse cx={46} cy={59} rx={26} ry={9} fill="#3a0010" />
      <ellipse cx={46} cy={56} rx={26} ry={9} fill={`url(#${p}-knob)`} />
      <text x={46} y={59} textAnchor="middle" fontSize={8} fontWeight={900} fill="#fff">SPIN</text>
      {/* coin tray */}
      <rect x={-50} y={74} width={100} height={10} rx={4} fill="#0a0a10" stroke={`url(#${p}-gold)`} strokeWidth={2} />
    </g>
  );
}

/** Themed backdrop behind each slot cabinet. */
function SlotScene({ id, p, a, b }: C & { id: string }) {
  switch (id) {
    case 'coffee-harvest':
      return <g><circle cx={150} cy={70} r={60} fill="#ffb81c" opacity={0.25} filter={`url(#${p}-blur)`} /><path d="M0 170 Q60 130 130 160 T300 150 V300 H0Z" fill="#1f3a14" /><path d="M0 190 Q90 160 170 185 T300 175 V300 H0Z" fill="#2d5a1c" />{[[20, 150], [270, 145], [40, 175], [255, 172]].map(([x, y], i) => <g key={i}><ellipse cx={x} cy={y} rx={22} ry={12} fill="#3f9b45" /><circle cx={x - 6} cy={y + 2} r={4} fill="#d8203a" /><circle cx={x + 4} cy={y + 4} r={4} fill="#ff4a5a" /></g>)}</g>;
    case 'neon-arcade':
      return <g><circle cx={150} cy={100} r={70} fill={b} opacity={0.3} filter={`url(#${p}-blur)`} /><g stroke={a} strokeWidth={1.5} opacity={0.55}>{Array.from({ length: 11 }, (_, i) => <line key={`v${i}`} x1={150} y1={150} x2={-150 + i * 60} y2={300} />)}{[160, 175, 195, 222, 258].map(y => <line key={y} x1={0} y1={y} x2={300} y2={y} />)}</g></g>;
    case 'pixel-garden':
      return <g>{[[20, 30], [210, 50], [120, 14]].map(([x, y], i) => <g key={i} fill="#fff" opacity={0.25}><rect x={x} y={y} width={40} height={10} /><rect x={x + 10} y={y - 10} width={20} height={10} /></g>)}<rect x={0} y={170} width={300} height={130} fill="#2f6a1c" />{Array.from({ length: 30 }, (_, i) => <rect key={i} x={i * 10} y={164 + (i % 3) * 3} width={10} height={10} fill="#4fbf3a" />)}</g>;
    case 'orbit-gems':
      return <g><Ball id={`${p}-pl1`} x={40} y={50} r={22} c="#8b5cf6" /><Ball id={`${p}-pl2`} x={262} y={70} r={14} c="#ff7a3d" /><ellipse cx={40} cy={50} rx={36} ry={8} fill="none" stroke="#ffd27a" strokeWidth={2.5} transform="rotate(-18 40 50)" /></g>;
    case 'volcano-forge':
      return <g><path d="M0 200 L90 90 L120 100 L150 70 L180 100 L210 90 L300 200Z" fill="#2a0c06" /><path d="M140 72 Q150 40 160 72Z" fill="#ff5a1f" filter={`url(#${p}-soft)`} /><circle cx={150} cy={60} r={40} fill="#ff5a1f" opacity={0.4} filter={`url(#${p}-blur)`} /><path d="M150 74 Q140 120 120 200 M152 74 Q168 130 190 200" stroke="#ff7a1a" strokeWidth={4} fill="none" opacity={0.8} /></g>;
    case 'deep-reef':
      return <g>{[40, 110, 200].map((x, i) => <path key={i} d={`M${x} 0 L${x + 30} 0 L${x + 70} 220 L${x - 10} 220Z`} fill="#fff" opacity={0.06} />)}{[[30, 180], [270, 150], [250, 60], [20, 90]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={5 + (i % 3) * 2} fill="none" stroke="#bff" strokeOpacity={0.6} strokeWidth={1.5} />)}<path d="M14 240 Q4 200 16 170 Q26 200 20 240Z M286 240 Q296 196 282 166 Q274 200 280 240Z" fill="#20a070" /></g>;
    case 'desert-caravan':
      return <g><circle cx={150} cy={64} r={46} fill="#ffb02e" opacity={0.55} /><circle cx={150} cy={64} r={70} fill="#ffb02e" opacity={0.25} filter={`url(#${p}-blur)`} /><path d="M0 170 Q80 140 160 168 T300 160 V300 H0Z" fill="#a8641c" /><path d="M0 195 Q100 170 200 192 T300 188 V300 H0Z" fill="#c8883a" /><path d="M22 170 L26 120 M26 122 Q10 110 2 118 M26 122 Q40 108 50 116 M26 122 Q20 104 30 98" stroke="#2a1a08" strokeWidth={4} fill="none" /></g>;
    case 'arctic-aurora':
      return <g><path d="M-10 60 Q60 20 120 60 T300 40" stroke="#7cffb2" strokeWidth={22} fill="none" opacity={0.35} filter={`url(#${p}-blur)`} /><path d="M-10 90 Q80 50 160 84 T310 70" stroke="#7fe7ff" strokeWidth={16} fill="none" opacity={0.3} filter={`url(#${p}-blur)`} /><path d="M0 200 L60 120 L100 160 L150 100 L200 160 L240 120 L300 200Z" fill="#cfe8f5" /><path d="M60 120 L72 136 L48 136Z M150 100 L164 120 L136 120Z M240 120 L252 136 L228 136Z" fill="#fff" /></g>;
    case 'night-market':
      return <g><path d="M0 200 V140 H30 V110 H60 V150 H90 V120 H210 V150 H240 V100 H270 V140 H300 V200Z" fill="#12060f" /><path d="M0 22 Q150 60 300 22" stroke="#ffc14d" strokeWidth={1.5} fill="none" />{[30, 80, 130, 170, 220, 270].map((x, i) => { const y = 22 + Math.sin((x / 300) * Math.PI) * 38; return <g key={i}><circle cx={x} cy={y + 12} r={14} fill="#ff3a3a" opacity={0.4} filter={`url(#${p}-blur)`} /><ellipse cx={x} cy={y + 12} rx={8} ry={10} fill="#e8243a" stroke="#ffc14d" strokeWidth={1.5} /></g>; })}</g>;
    default:
      return null;
  }
}

function Rocket({ p }: { p: string }) {
  return (
    <g>
      <linearGradient id={`${p}-flame`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff7c0" /><stop offset=".4" stopColor="#ffb02e" /><stop offset="1" stopColor="#ff3d1f" stopOpacity={0} /></linearGradient>
      <path d="M-14 26 Q0 90 14 26Z" fill="#ff7a1a" opacity={0.6} filter={`url(#${p}-blur)`} />
      <path d="M-10 24 Q0 74 10 24Z" fill={`url(#${p}-flame)`} />
      <path d="M-14 6 L-28 30 L-12 26Z M14 6 L28 30 L12 26Z" fill="#c8102e" stroke="#5a0010" strokeWidth={1} />
      <path d="M0 -44 C16 -30 18 0 13 26 L-13 26 C-18 0 -16 -30 0 -44Z" fill={`url(#${p}-chromeh)`} stroke="#3a404c" strokeWidth={1} />
      <path d="M0 -44 C9 -36 12 -28 13 -22 L-13 -22 C-12 -28 -9 -36 0 -44Z" fill={`url(#${p}-knob)`} />
      <circle cx={0} cy={-4} r={7.5} fill="#2a3a5a" stroke={`url(#${p}-gold)`} strokeWidth={3} />
      <circle cx={-2} cy={-6} r={2.6} fill="#bfe6ff" />
      <path d="M-4 22 L0 34 L4 22Z" fill="#3a404c" />
    </g>
  );
}

function Motif({ game, c }: { game: OpenPlayGame; c: C }) {
  const { p, a, b } = c;
  const id = game.id;
  switch (id) {
    case 'rocket-climb': {
      const r = seeded(7);
      return (
        <g>
          {Array.from({ length: 40 }, (_, i) => <circle key={i} cx={r() * 300} cy={r() * 220} r={r() * 1.3 + 0.3} fill="#fff" opacity={0.4 + r() * 0.6} />)}
          <Ball id={`${p}-pl`} x={262} y={34} r={20} c={b} />
          <path d="M14 210 Q150 200 196 130 T262 40 L262 220 L14 220Z" fill={a} opacity={0.16} />
          <path d="M14 210 Q150 200 196 130 T246 62" fill="none" stroke={a} strokeWidth={14} opacity={0.5} filter={`url(#${p}-blur)`} />
          <path d="M14 210 Q150 200 196 130 T246 62" fill="none" stroke="#fff3c0" strokeWidth={4.5} strokeLinecap="round" />
          <g className="op-poster-float"><g transform="translate(246 56) rotate(38) scale(1.25)"><Rocket p={p} /></g></g>
          <g fontFamily="Arial Black,Arial,sans-serif" fontWeight={900} fontSize={46} textAnchor="middle">
            {[5, 4, 3, 2, 1].map(d => <text key={d} x={104} y={128 + d} fill="#1a0a00">3.20×</text>)}
            <text x={104} y={128} fill={`url(#${p}-face)`} stroke="#2a1404" strokeWidth={3} paintOrder="stroke">3.20×</text>
          </g>
        </g>
      );
    }
    case 'balloon-rise':
      return (
        <g>
          {[[50, 150, 40], [240, 120, 34], [150, 200, 60]].map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx={r} ry={r * 0.45} fill="#fff" opacity={0.18} filter={`url(#${p}-soft)`} />)}
          <g className="op-poster-float">
            {([[150, 96, 1.25, a], [74, 128, 0.78, b], [228, 138, 0.72, '#ffd34d']] as const).map(([x, y, s, col], i) => (
              <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
                <radialGradient id={`${p}-bl${i}`} cx="35%" cy="28%" r="80%"><stop offset="0" stopColor="#fff" /><stop offset=".25" stopColor={col} /><stop offset=".8" stopColor={col} /><stop offset="1" stopColor="#2a0010" /></radialGradient>
                <path d="M0 36 Q-8 54 2 70 T0 104" stroke="#e2e8f0" strokeWidth={1.6} fill="none" />
                <path d="M0 -58 C36 -58 44 -20 28 8 C18 24 8 32 0 38 C-8 32 -18 24 -28 8 C-44 -20 -36 -58 0 -58Z" fill={`url(#${p}-bl${i})`} />
                <path d="M-4 38 L4 38 L2 44 L-2 44Z" fill={col} />
                <ellipse cx={-14} cy={-34} rx={9} ry={15} fill="#fff" opacity={0.6} transform="rotate(24 -14 -34)" />
              </g>
            ))}
            <g fontFamily="Arial Black,Arial,sans-serif" fontWeight={900} fontSize={30} textAnchor="middle">
              <text x={150} y={96} fill="#5a0020" opacity={0.6}>×2</text><text x={150} y={94} fill="#fff">×2</text>
            </g>
          </g>
        </g>
      );
    case 'comet-draw':
    case 'lantern-draw': {
      const comet = id === 'comet-draw';
      const cols = comet ? ['#3f6bff', '#ffd34d', '#8b5cf6', '#22c3ee', '#ff4f8a'] : ['#ff5a1f', '#ffd34d', '#e8243a', '#ff8a3d', '#ffc14d'];
      const balls: [number, number, number, number][] = [[120, 150, 18, 7], [150, 158, 19, 23], [180, 150, 18, 41], [134, 126, 16, 66], [168, 124, 16, 12], [150, 100, 15, 79]];
      return (
        <g>
          {comet ? (
            <g>
              <linearGradient id={`${p}-tail`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={b} stopOpacity={0} /><stop offset="1" stopColor="#fff" /></linearGradient>
              <path d="M10 10 L250 46 L244 60Z" fill={`url(#${p}-tail)`} opacity={0.8} />
              <circle cx={250} cy={52} r={22} fill={b} opacity={0.6} filter={`url(#${p}-blur)`} />
              <circle cx={250} cy={52} r={8} fill="#fff" />
            </g>
          ) : (
            [[40, 40], [260, 46], [150, 18]].map(([x, y], i) => (
              <g key={i}>
                <path d={`M${x} 0 V${y - 18}`} stroke="#ffc14d" strokeWidth={1.4} />
                <circle cx={x} cy={y} r={30} fill="#ff5a1f" opacity={0.45} filter={`url(#${p}-blur)`} />
                <radialGradient id={`${p}-ln${i}`} cx="50%" cy="45%" r="60%"><stop offset="0" stopColor="#fff2b0" /><stop offset=".45" stopColor="#ff7a2a" /><stop offset="1" stopColor="#8a1408" /></radialGradient>
                <ellipse cx={x} cy={y} rx={17} ry={21} fill={`url(#${p}-ln${i})`} />
                <rect x={x - 8} y={y - 25} width={16} height={6} rx={2} fill={`url(#${p}-gold)`} /><rect x={x - 8} y={y + 19} width={16} height={6} rx={2} fill={`url(#${p}-gold)`} />
                <path d={`M${x - 9} ${y - 18} Q${x - 15} ${y} ${x - 9} ${y + 18} M${x + 9} ${y - 18} Q${x + 15} ${y} ${x + 9} ${y + 18}`} stroke="#8a1408" strokeWidth={1.2} fill="none" opacity={0.6} />
              </g>
            ))
          )}
          {/* glass draw globe on a gold stand */}
          <path d="M112 196 L188 196 L200 222 L100 222Z" fill={`url(#${p}-gold)`} />
          <rect x={92} y={220} width={116} height={10} rx={4} fill={`url(#${p}-chrome)`} />
          <circle cx={150} cy={128} r={74} fill={a} opacity={0.12} />
          {balls.map(([x, y, r, n], i) => <Ball key={i} id={`${p}-kb${i}`} x={x} y={y} r={r} c={cols[i % cols.length]} n={n} />)}
          <circle cx={150} cy={128} r={74} fill={`url(#${p}-glass)`} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={2} />
          <path d="M98 86 Q120 60 156 58" stroke="#fff" strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.55} />
          <Ball id={`${p}-kbo`} x={232} y={186} r={20} c={cols[1]} n={34} />
          <Ball id={`${p}-kbo2`} x={68} y={190} r={17} c={cols[0]} n={18} />
        </g>
      );
    }
    case 'pocket-wheel': {
      const order = [0, 7, 2, 11, 4, 9, 6, 1, 12, 5, 10, 3, 8], red = new Set([1, 4, 5, 8, 9, 12]), seg = 360 / 13;
      const wedge = (i: number, r0: number, r1: number) => {
        const t0 = ((i * seg - 90) * Math.PI) / 180, t1 = (((i + 1) * seg - 90) * Math.PI) / 180;
        return `M${r0 * Math.cos(t0)} ${r0 * Math.sin(t0)} L${r1 * Math.cos(t0)} ${r1 * Math.sin(t0)} A${r1} ${r1} 0 0 1 ${r1 * Math.cos(t1)} ${r1 * Math.sin(t1)} L${r0 * Math.cos(t1)} ${r0 * Math.sin(t1)} A${r0} ${r0} 0 0 0 ${r0 * Math.cos(t0)} ${r0 * Math.sin(t0)}Z`;
      };
      return (
        <g>
          <radialGradient id={`${p}-wood`} cx="50%" cy="40%" r="60%"><stop offset=".7" stopColor="#7a3f14" /><stop offset=".9" stopColor="#4a2008" /><stop offset="1" stopColor="#2a1004" /></radialGradient>
          <radialGradient id={`${p}-cone`} cx="45%" cy="35%" r="65%"><stop offset="0" stopColor="#fff7cc" /><stop offset=".5" stopColor="#e0a92a" /><stop offset="1" stopColor="#5a3404" /></radialGradient>
          <ellipse cx={150} cy={190} rx={128} ry={26} fill="#000" opacity={0.55} filter={`url(#${p}-soft)`} />
          <ellipse cx={150} cy={142} rx={130} ry={62} fill="#2a1004" />
          <rect x={20} y={118} width={260} height={24} fill="#2a1004" />
          <ellipse cx={150} cy={142} rx={130} ry={62} fill={`url(#${p}-cabv)`} opacity={0.6} />
          <g transform="translate(150 118) scale(1 .48)">
            <circle r={130} fill={`url(#${p}-wood)`} />
            <circle r={110} fill="none" stroke={`url(#${p}-gold)`} strokeWidth={6} />
            {order.map((n, i) => <path key={n} d={wedge(i, 64, 104)} fill={n === 0 ? '#14a05a' : red.has(n) ? '#c8102e' : '#141822'} stroke="#e8c26a" strokeWidth={1.4} />)}
            {order.map((n, i) => { const t = (((i + 0.5) * seg - 90) * Math.PI) / 180; return <text key={`t${n}`} x={92 * Math.cos(t)} y={92 * Math.sin(t) + 5} textAnchor="middle" fontSize={13} fontWeight={900} fill="#fff" transform={`rotate(${(i + 0.5) * seg} ${92 * Math.cos(t)} ${92 * Math.sin(t)})`}>{n}</text>; })}
            <circle r={62} fill={`url(#${p}-cone)`} />
            {Array.from({ length: 8 }, (_, i) => <path key={i} d="M0 0 L0 -58" stroke="#7a4a08" strokeWidth={4} transform={`rotate(${i * 45})`} opacity={0.6} />)}
          </g>
          <rect x={145} y={86} width={10} height={32} rx={3} fill={`url(#${p}-chromeh)`} />
          <path d="M132 92 H168" stroke={`url(#${p}-chromeh)`} strokeWidth={5} strokeLinecap="round" />
          <circle cx={132} cy={92} r={5} fill={`url(#${p}-gold)`} /><circle cx={168} cy={92} r={5} fill={`url(#${p}-gold)`} /><circle cx={150} cy={84} r={6} fill={`url(#${p}-gold)`} />
          <Ball id={`${p}-wb`} x={206} y={108} r={7} c="#e6e9ef" />
          {/* chip stacks */}
          {([[46, 206, '#c8102e'], [254, 206, '#1a5adf']] as const).map(([x, y, col], k) => (
            <g key={k}>{Array.from({ length: 5 }, (_, i) => <g key={i}><ellipse cx={x} cy={y - i * 6 + 4} rx={20} ry={7} fill="#000" opacity={0.4} /><ellipse cx={x} cy={y - i * 6} rx={20} ry={7} fill={col} stroke="#fff" strokeWidth={2} strokeDasharray="5 5" /></g>)}</g>
          ))}
        </g>
      );
    }
    case 'river-stones':
      return (
        <g>
          <linearGradient id={`${p}-water`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3fb8d0" /><stop offset="1" stopColor="#0a3a52" /></linearGradient>
          <radialGradient id={`${p}-stone`} cx="40%" cy="30%" r="70%"><stop offset="0" stopColor="#e6e9ef" /><stop offset=".6" stopColor="#8d9299" /><stop offset="1" stopColor="#3a3f48" /></radialGradient>
          <rect x={0} y={60} width={300} height={240} fill={`url(#${p}-water)`} />
          <path d="M0 0 H300 V70 Q220 56 150 66 T0 62Z" fill="#1f4a1c" />
          {[[20, 40, 34], [70, 30, 26], [250, 36, 32], [200, 26, 22]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? '#2d6a24' : '#3f8a2e'} />)}
          {[90, 130, 170, 210].map(y => <path key={y} d={`M0 ${y} q25 -6 50 0 t50 0 t50 0 t50 0 t50 0 t50 0`} stroke="#fff" strokeOpacity={0.18} strokeWidth={2} fill="none" />)}
          {[[52, 210, 34], [116, 176, 28], [178, 146, 23], [230, 120, 19], [268, 100, 15]].map(([x, y, r], i) => (
            <g key={i}><ellipse cx={x} cy={y + 5} rx={r + 4} ry={r * 0.38} fill="#04202e" opacity={0.6} /><ellipse cx={x} cy={y} rx={r} ry={r * 0.42} fill={`url(#${p}-stone)`} /><ellipse cx={x - r * 0.25} cy={y - r * 0.12} rx={r * 0.4} ry={r * 0.12} fill={i < 2 ? '#7cc65a' : '#fff'} opacity={i < 2 ? 0.8 : 0.35} /></g>
          ))}
          <g transform="translate(116 150) scale(1.5)" filter={`url(#${p}-drop)`}>
            <rect x={-12} y={2} width={9} height={18} rx={3} fill="#8a5a2b" /><rect x={-6} y={0} width={16} height={22} rx={6} fill="#2f8f6a" />
            <rect x={-5} y={20} width={5} height={10} rx={2} fill="#30343f" /><rect x={3} y={20} width={5} height={10} rx={2} fill="#30343f" />
            <circle cx={2} cy={-8} r={9} fill="#f2c79a" /><circle cx={5} cy={-9} r={1.4} fill="#222" />
            <ellipse cx={2} cy={-15} rx={15} ry={3.5} fill="#c99a4a" /><path d="M-7 -15 Q2 -30 11 -15Z" fill="#d9ad5c" /><rect x={-7} y={-18} width={18} height={3} fill="#7a4f1d" />
          </g>
          <g transform="translate(220 196)">
            <path d="M-40 8 Q-14 -16 28 -6 L46 0 L28 8 Q0 18 -40 8Z" fill="#3f7d3a" stroke="#1a3a18" strokeWidth={2} />
            {[14, 20, 26, 32, 38].map(t => <path key={t} d={`M${t} 1 l2 4 l2 -4`} fill="#fff" />)}
            <circle cx={2} cy={-8} r={5} fill="#e8f86a" /><ellipse cx={3} cy={-8} rx={1.4} ry={3.4} fill="#111" />
            <ellipse cx={0} cy={12} rx={50} ry={5} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.5} />
          </g>
          <g transform="translate(258 70)"><rect x={-2} y={0} width={4} height={30} fill="#7a4a1d" /><rect x={-26} y={-18} width={52} height={22} rx={4} fill="#c99a4a" stroke="#5a3a12" strokeWidth={2} /><text x={0} y={-2} textAnchor="middle" fontSize={14} fontWeight={900} fill="#3a1a04">×4.1</text></g>
        </g>
      );
    case 'robot-workshop':
    case 'blue-nile-falls':
    case 'cloud-kingdom':
      return <HoldMotif id={id} c={c} />;
    default:
      return (
        <g>
          <SlotScene id={id} {...c} />
          <CoinPile p={p} />
          <Machine id={id} {...c} />
        </g>
      );
  }
}

const HOLD_COIN: Record<string, [string, string, string, string]> = {
  'robot-workshop': ['#f2fbff', '#7ad3ff', '#1d4f7a', '⚙'],
  'blue-nile-falls': ['#ffffff', '#9ff0ff', '#0f6a7a', '◆'],
  'cloud-kingdom': ['#fffbe6', '#ffd34d', '#7a4a04', '★']
};

function HoldMotif({ id, c }: { id: string; c: C }) {
  const { p, a } = c;
  const [c1, c2, c3, icon] = HOLD_COIN[id];
  const filled: Record<number, string> = { 0: '5×', 2: '2×', 4: 'MAJOR', 5: '10×', 7: '3×' };
  const cell = 46, gx = 136, gy = 36;
  return (
    <g>
      <radialGradient id={`${p}-hc`} cx="35%" cy="28%" r="75%"><stop offset="0" stopColor={c1} /><stop offset=".45" stopColor={c2} /><stop offset="1" stopColor={c3} /></radialGradient>
      {id === 'robot-workshop' && (
        <g filter={`url(#${p}-drop)`}>
          {[[30, 40, 16], [96, 196, 12]].map(([x, y, r], i) => <g key={i} opacity={0.35}><circle cx={x} cy={y} r={r} fill="none" stroke={a} strokeWidth={6} strokeDasharray="5 4" /></g>)}
          <line x1={72} y1={30} x2={72} y2={52} stroke={`url(#${p}-chromeh)`} strokeWidth={4} />
          <circle cx={72} cy={26} r={7} fill="#ff4a4a" /><circle cx={72} cy={26} r={14} fill="#ff4a4a" opacity={0.4} filter={`url(#${p}-soft)`} />
          <rect x={34} y={52} width={76} height={58} rx={16} fill={`url(#${p}-chromeh)`} stroke="#3a404c" strokeWidth={2} />
          <rect x={42} y={62} width={60} height={36} rx={10} fill="#0a1a2a" />
          <circle cx={58} cy={80} r={8} fill={a} /><circle cx={86} cy={80} r={8} fill={a} /><circle cx={58} cy={80} r={14} fill={a} opacity={0.35} filter={`url(#${p}-soft)`} /><circle cx={86} cy={80} r={14} fill={a} opacity={0.35} filter={`url(#${p}-soft)`} />
          <path d="M62 92 Q72 98 82 92" stroke={a} strokeWidth={2.5} fill="none" />
          <rect x={44} y={114} width={56} height={62} rx={12} fill={`url(#${p}-chromeh)`} stroke="#3a404c" strokeWidth={2} />
          <circle cx={72} cy={140} r={13} fill="#0a1a2a" stroke={`url(#${p}-gold)`} strokeWidth={3} /><path d="M72 140 L80 132" stroke="#ff4a4a" strokeWidth={2.5} />
          <rect x={22} y={120} width={16} height={44} rx={8} fill={`url(#${p}-chromeh)`} /><rect x={106} y={120} width={16} height={44} rx={8} fill={`url(#${p}-chromeh)`} />
          <rect x={50} y={176} width={16} height={26} rx={5} fill="#3a404c" /><rect x={78} y={176} width={16} height={26} rx={5} fill="#3a404c" />
        </g>
      )}
      {id === 'blue-nile-falls' && (
        <g>
          <linearGradient id={`${p}-fall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6fbff" /><stop offset="1" stopColor="#25c2d9" /></linearGradient>
          <path d="M0 0 H130 V40 Q100 30 70 40 L60 220 H0Z" fill="#1a3a2a" />
          {[22, 40, 58, 76, 94].map((x, i) => <rect key={i} x={x} y={34} width={12} height={180} rx={6} fill={`url(#${p}-fall)`} opacity={0.6 + (i % 2) * 0.3} />)}
          <ellipse cx={64} cy={214} rx={70} ry={16} fill="#fff" opacity={0.5} filter={`url(#${p}-blur)`} />
          <path d="M0 40 Q30 28 60 40 L60 60 Q30 50 0 60Z M110 46 Q130 40 140 50 V70 Q120 60 110 66Z" fill="#2d6a24" />
        </g>
      )}
      {id === 'cloud-kingdom' && (
        <g filter={`url(#${p}-drop)`}>
          {[[24, 40], [56, 30], [92, 44], [118, 36]].map(([x, h], i) => (
            <g key={i}><rect x={x} y={150 - h - 40} width={22} height={h + 40} fill={`url(#${p}-chromeh)`} /><path d={`M${x - 3} ${150 - h - 40} L${x + 11} ${150 - h - 66} L${x + 25} ${150 - h - 40}Z`} fill="#3f6bff" /><rect x={x + 8} y={150 - h - 22} width={6} height={10} rx={3} fill="#ffd34d" /></g>
          ))}
          <rect x={40} y={108} width={74} height={50} fill={`url(#${p}-chromeh)`} /><path d="M66 158 V136 Q77 124 88 136 V158Z" fill="#2a3040" />
          {[[20, 166, 32], [70, 172, 40], [124, 166, 30], [50, 186, 36], [104, 188, 34]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r * 0.6} fill="#fff" opacity={0.92} />)}
        </g>
      )}
      {/* 3×3 hold grid in a chrome frame */}
      <rect x={gx - 10} y={gy - 10} width={cell * 3 + 28} height={cell * 3 + 28} rx={16} fill={`url(#${p}-chrome)`} filter={`url(#${p}-drop)`} />
      <rect x={gx - 4} y={gy - 4} width={cell * 3 + 16} height={cell * 3 + 16} rx={11} fill="#06080e" />
      {Array.from({ length: 9 }, (_, i) => {
        const x = gx + (i % 3) * (cell + 4), y = gy + Math.floor(i / 3) * (cell + 4), v = filled[i];
        return (
          <g key={i}>
            <rect x={x} y={y} width={cell} height={cell} rx={8} fill={`url(#${p}-cabv)`} stroke="#ffffff" strokeOpacity={0.08} />
            {v && <>
              <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.48} fill={c2} opacity={0.4} filter={`url(#${p}-soft)`} />
              <circle cx={x + cell / 2} cy={y + cell / 2 + 2} r={cell * 0.38} fill={c3} />
              <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.38} fill={`url(#${p}-hc)`} stroke={c1} strokeWidth={1.5} />
              <circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.28} fill="none" stroke={c3} strokeOpacity={0.5} strokeWidth={1.2} />
              <text x={x + cell / 2} y={y + cell / 2 - 1} textAnchor="middle" fontSize={13} fill={c3}>{icon}</text>
              <text x={x + cell / 2} y={y + cell / 2 + 12} textAnchor="middle" fontSize={v.length > 3 ? 8 : 10} fontWeight={900} fill="#fff" stroke={c3} strokeWidth={2.5} paintOrder="stroke">{v}</text>
            </>}
          </g>
        );
      })}
    </g>
  );
}

export function Poster({ game, className = '' }: { game: OpenPlayGame; className?: string }) {
  const [bg, a, b] = game.colors;
  const c: C = { p: `opp-${game.id}`, a, b, bg };
  return (
    <svg viewBox="0 0 300 300" className={className} role="img" aria-label={`${game.name} poster`} preserveAspectRatio="xMidYMid slice">
      <Defs {...c} />
      <rect width="300" height="300" fill={`url(#${c.p}-bg)`} />
      <Rays p={c.p} />
      <Bokeh a={a} b={b} seed={game.id.length * 97 + game.id.charCodeAt(0)} />
      <Motif game={game} c={c} />
      <rect y="186" width="300" height="114" fill={`url(#${c.p}-floor)`} />
      <rect width="300" height="300" fill={`url(#${c.p}-vig)`} />
      <Logo name={game.name} {...c} />
    </svg>
  );
}
