// Self-drawn SVG poster art for every OpenPlay game (no third-party images).
// Slot posters reuse the game's own hand-drawn symbol art from slots/art.ts.
import React from 'react';
import type { OpenPlayGame } from '../registry.js';
import { symbolIds, symbolUrl } from '../slots/art.js';

const Title = ({ text, y = 272, fill = '#fff' }: { text: string; y?: number; fill?: string }) => (
  <text x={150} y={y} textAnchor="middle" fontSize={text.length > 13 ? 26 : 30} fontWeight={900} fill={fill} stroke="#0008" strokeWidth={5} paintOrder="stroke" letterSpacing={1}>{text.toUpperCase()}</text>
);

function SlotMotif({ id, a }: { id: string; a: string }) {
  const ids = symbolIds(id);
  const pick = ids.length >= 3 ? [ids[ids.length - 3], ids[ids.length - 1], ids[ids.length - 2]] : ids;
  return (
    <g>
      <rect x={30} y={58} width={240} height={150} rx={20} fill="#0007" stroke={a} strokeWidth={4} />
      {pick.map((s, i) => (
        <g key={s}>
          <rect x={42 + i * 76} y={70} width={68} height={126} rx={12} fill="#ffffff10" />
          <image href={symbolUrl(id, s)} x={44 + i * 76} y={98} width={64} height={64} />
        </g>
      ))}
      <path d="M36 133 H264" stroke={a} strokeWidth={3} strokeDasharray="6 6" opacity={0.7} />
    </g>
  );
}

function Motif({ id, a, b }: { id: string; a: string; b: string }) {
  switch (id) {
    case 'rocket-climb':
      return (
        <g>
          <path d="M30 230 Q150 222 200 140 T262 50" fill="none" stroke={a} strokeWidth={7} strokeLinecap="round" />
          <path d="M30 230 Q150 222 200 140 T262 50 L262 230 Z" fill={a} opacity={0.18} />
          <g transform="translate(258 58) rotate(40)">
            <path d="M0 -26 C10 -16 12 0 9 16 L-9 16 C-12 0 -10 -16 0 -26Z" fill={b} />
            <circle cx={0} cy={-6} r={4} fill="#0b1d33" />
            <path d="M-9 8 L-17 20 L-9 16Z M9 8 L17 20 L9 16Z" fill={a} />
            <path d="M-6 18 L0 34 L6 18Z" fill="#ff5a1f" />
          </g>
          <text x={120} y={120} textAnchor="middle" fontSize={44} fontWeight={900} fill="#fff">3.20×</text>
        </g>
      );
    case 'balloon-rise':
      return (
        <g>
          {[[150, 110, 1], [88, 150, 0.6], [222, 160, 0.55]].map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
              <path d="M0 -60 C36 -60 44 -22 28 6 C18 22 8 30 0 36 C-8 30 -18 22 -28 6 C-44 -22 -36 -60 0 -60Z" fill={i === 0 ? a : b} />
              <path d="M-10 -46 Q-24 -34 -22 -12" stroke="#fff9" strokeWidth={6} fill="none" strokeLinecap="round" />
              <path d="M0 36 Q-8 50 0 62 T0 86" stroke="#e2e8f0" strokeWidth={2} fill="none" />
            </g>
          ))}
          <text x={150} y={118} textAnchor="middle" fontSize={22} fontWeight={900} fill="#fff">×2</text>
        </g>
      );
    case 'comet-draw':
    case 'lantern-draw': {
      const comet = id === 'comet-draw';
      const nums = [7, 18, 23, 34, 41, 52, 66, 79];
      return (
        <g>
          {comet ? (
            <g><path d="M40 40 L190 120" stroke={b} strokeWidth={10} strokeLinecap="round" opacity={0.35} /><circle cx={200} cy={126} r={18} fill={b} /><circle cx={200} cy={126} r={30} fill={a} opacity={0.3} /></g>
          ) : (
            [70, 150, 230].map((x, i) => (
              <g key={x} transform={`translate(${x} ${70 + (i % 2) * 18})`}>
                <path d="M0 -24 V-14" stroke={b} strokeWidth={2} />
                <rect x={-18} y={-14} width={36} height={46} rx={14} fill={a} /><rect x={-12} y={-18} width={24} height={6} rx={2} fill={b} /><rect x={-12} y={30} width={24} height={6} rx={2} fill={b} />
                <rect x={-10} y={-6} width={20} height={30} rx={8} fill={b} opacity={0.5} />
              </g>
            ))
          )}
          {nums.map((n, i) => (
            <g key={n} transform={`translate(${60 + (i % 4) * 60} ${160 + Math.floor(i / 4) * 52})`}>
              <circle r={22} fill={i % 3 === 0 ? a : '#ffffff18'} stroke={b} strokeWidth={2} />
              <text y={7} textAnchor="middle" fontSize={18} fontWeight={800} fill="#fff">{n}</text>
            </g>
          ))}
        </g>
      );
    }
    case 'pocket-wheel': {
      const order = [0, 7, 2, 11, 4, 9, 6, 1, 12, 5, 10, 3, 8], red = new Set([1, 4, 5, 8, 9, 12]), seg = 360 / 13;
      return (
        <g transform="translate(150 130)">
          <circle r={98} fill="#3b2a10" stroke={a} strokeWidth={5} />
          {order.map((n, i) => {
            const r0 = ((i * seg - 90) * Math.PI) / 180, r1 = (((i + 1) * seg - 90) * Math.PI) / 180;
            return <path key={n} d={`M0 0 L${90 * Math.cos(r0)} ${90 * Math.sin(r0)} A90 90 0 0 1 ${90 * Math.cos(r1)} ${90 * Math.sin(r1)}Z`} fill={n === 0 ? '#14a05a' : red.has(n) ? '#d02a3a' : '#1c2230'} stroke={a} strokeWidth={1.5} />;
          })}
          <circle r={40} fill="#2a1d08" stroke={a} strokeWidth={3} /><circle r={15} fill={a} />
          <path d="M-10 -112 L10 -112 L0 -92Z" fill={b} />
          <circle cx={50} cy={-48} r={7} fill="#fff" />
        </g>
      );
    }
    case 'river-stones':
      return (
        <g>
          {[40, 90, 140, 190].map(y => <path key={y} d={`M0 ${y} q25 -8 50 0 t50 0 t50 0 t50 0 t50 0 t50 0`} stroke="#ffffff22" strokeWidth={3} fill="none" />)}
          {[[60, 200], [120, 170], [180, 145], [240, 120]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx={30} ry={12} fill={i < 2 ? b : '#8d9299'} stroke="#0005" strokeWidth={3} />)}
          <g transform="translate(120 140)">
            <rect x={-6} y={0} width={16} height={22} rx={6} fill="#2f8f6a" /><circle cx={2} cy={-8} r={9} fill="#f2c79a" />
            <ellipse cx={2} cy={-15} rx={15} ry={3.5} fill="#c99a4a" /><path d="M-7 -15 Q2 -30 11 -15Z" fill="#d9ad5c" />
          </g>
          <g transform="translate(215 205)"><path d="M-34 6 Q-10 -14 26 -4 L40 0 L26 6 Q0 16 -34 6Z" fill="#3f7d3a" /><circle cx={4} cy={-7} r={4} fill="#cde86a" /></g>
          <text x={240} y={92} textAnchor="middle" fontSize={20} fontWeight={900} fill={a}>4.1×</text>
        </g>
      );
    case 'robot-workshop':
    case 'blue-nile-falls':
    case 'cloud-kingdom': {
      const icon = id === 'robot-workshop' ? '⚙' : id === 'blue-nile-falls' ? '◆' : '★';
      const filled = [0, 2, 4, 5, 7];
      return (
        <g>
          {id === 'blue-nile-falls' && <path d="M40 0 V60 Q150 90 260 60 V0Z" fill={a} opacity={0.25} />}
          {id === 'cloud-kingdom' && <g fill="#fff" opacity={0.18}><circle cx={60} cy={50} r={26} /><circle cx={90} cy={44} r={30} /><circle cx={230} cy={60} r={24} /></g>}
          {Array.from({ length: 9 }, (_, i) => {
            const x = 66 + (i % 3) * 58, y = 62 + Math.floor(i / 3) * 58, on = filled.includes(i);
            return (
              <g key={i}>
                <rect x={x} y={y} width={52} height={52} rx={10} fill={on ? a : '#ffffff12'} stroke={b} strokeWidth={on ? 3 : 1} opacity={on ? 1 : 0.6} />
                {on && <text x={x + 26} y={y + 36} textAnchor="middle" fontSize={28} fill={b}>{id === 'cloud-kingdom' && i === 4 ? '♜' : icon}</text>}
              </g>
            );
          })}
        </g>
      );
    }
    default:
      return <SlotMotif id={id} a={a} />;
  }
}

export function Poster({ game, className = '' }: { game: OpenPlayGame; className?: string }) {
  const [bg, a, b] = game.colors;
  const gid = `openplay-poster-${game.id}`;
  return (
    <svg viewBox="0 0 300 300" className={className} role="img" aria-label={`${game.name} poster`} preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id={`${gid}-g`} cx="50%" cy="40%" r="75%">
          <stop offset="0%" stopColor={a} stopOpacity={0.55} />
          <stop offset="60%" stopColor={bg} />
          <stop offset="100%" stopColor="#05080c" />
        </radialGradient>
        <pattern id={`${gid}-p`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0 L0 0 0 20" fill="none" stroke="#ffffff" strokeOpacity="0.05" />
        </pattern>
      </defs>
      <rect width="300" height="300" fill={`url(#${gid}-g)`} />
      <rect width="300" height="300" fill={`url(#${gid}-p)`} />
      <circle cx="250" cy="40" r="70" fill={b} opacity="0.08" />
      <circle cx="30" cy="280" r="90" fill={a} opacity="0.1" />
      <Motif id={game.id} a={a} b={b} />
      <Title text={game.name} />
    </svg>
  );
}
