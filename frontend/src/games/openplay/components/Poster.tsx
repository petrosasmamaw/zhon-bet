// Self-drawn SVG poster art for every OpenPlay game (no third-party images).
import React from 'react';
import type { OpenPlayGame } from '../registry.js';

const Card = ({ x, y, r = 0, s, red, c }: { x: number; y: number; r?: number; s: string; red?: boolean; c: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}>
    <rect x={-26} y={-38} width={52} height={76} rx={7} fill="#f8fafc" stroke={c} strokeWidth={2} />
    <text x={-18} y={-18} fontSize={16} fontWeight={800} fill={red ? '#dc2626' : '#0f172a'}>{s.slice(0, -1)}</text>
    <text x={0} y={14} fontSize={30} textAnchor="middle" fill={red ? '#dc2626' : '#0f172a'}>{s.slice(-1)}</text>
  </g>
);

function Motif({ id, a, b }: { id: string; a: string; b: string }) {
  switch (id) {
    case 'crash':
      return (
        <g>
          <path d="M40 250 Q150 240 200 150 T260 60" fill="none" stroke={a} strokeWidth={7} strokeLinecap="round" />
          <path d="M40 250 Q150 240 200 150 T260 60 L260 250 Z" fill={a} opacity={0.18} />
          <g transform="translate(255 66) rotate(40)">
            <path d="M0 -26 C10 -16 12 0 9 16 L-9 16 C-12 0 -10 -16 0 -26Z" fill={b} />
            <circle cx={0} cy={-6} r={4} fill="#0b1d33" />
            <path d="M-9 8 L-17 20 L-9 16Z M9 8 L17 20 L9 16Z" fill={a} />
            <path d="M-6 18 L0 34 L6 18Z" fill="#ff5a1f" />
          </g>
          <text x={150} y={125} textAnchor="middle" fontSize={44} fontWeight={900} fill="#fff">2.48×</text>
        </g>
      );
    case 'plinko': {
      const pegs: React.ReactNode[] = [];
      for (let r = 0; r < 7; r++) for (let i = 0; i <= r + 2; i++) pegs.push(<circle key={`${r}-${i}`} cx={150 + (i - (r + 2) / 2) * 26} cy={70 + r * 24} r={3.5} fill="#fff" opacity={0.85} />);
      return <g>{pegs}<circle cx={163} cy={118} r={9} fill={b} /><g>{[-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => <rect key={i} x={150 + i * 26 - 11} y={250} width={22} height={16} rx={4} fill={Math.abs(i) > 2 ? '#ef4444' : Math.abs(i) > 0 ? a : '#facc15'} />)}</g></g>;
    }
    case 'mines':
      return (
        <g>
          {Array.from({ length: 16 }, (_, k) => {
            const x = 78 + (k % 4) * 38, y = 80 + Math.floor(k / 4) * 38;
            return <rect key={k} x={x} y={y} width={32} height={32} rx={6} fill={k === 5 || k === 10 ? '#ffffff22' : '#ffffff12'} stroke="#ffffff22" />;
          })}
          <path d="M138 124 l11 -12 h14 l11 12 l-18 20Z" fill={b} stroke={a} strokeWidth={2} transform="translate(-37 -32)" />
          <g transform="translate(193 216)"><circle r={12} fill="#111827" /><path d="M6 -10 l8 -8" stroke="#f97316" strokeWidth={3} /><circle cx={-4} cy={-4} r={3} fill="#fff" opacity={0.6} /></g>
        </g>
      );
    case 'dino':
      return (
        <g>
          <line x1={20} y1={235} x2={280} y2={235} stroke={b} strokeWidth={3} strokeDasharray="10 8" />
          <g transform="translate(95 150)" fill={b}>
            <rect x={20} y={0} width={36} height={26} rx={4} /><rect x={8} y={20} width={30} height={40} rx={6} /><rect x={-12} y={34} width={24} height={10} rx={4} />
            <rect x={14} y={58} width={8} height={18} /><rect x={28} y={58} width={8} height={14} /><circle cx={44} cy={8} r={3} fill="#1f1a0b" />
          </g>
          <g fill={a}><rect x={210} y={185} width={14} height={50} rx={6} /><rect x={198} y={198} width={10} height={20} rx={5} /><rect x={226} y={192} width={10} height={22} rx={5} /></g>
        </g>
      );
    case 'limbo':
      return <g><circle cx={150} cy={160} r={80} fill="none" stroke={a} strokeWidth={10} opacity={0.5} /><circle cx={150} cy={160} r={52} fill="none" stroke={b} strokeWidth={8} /><text x={150} y={176} textAnchor="middle" fontSize={44} fontWeight={900} fill="#fff">10×</text></g>;
    case 'dice':
      return (
        <g>
          <g transform="translate(110 150) rotate(-14)"><rect x={-44} y={-44} width={88} height={88} rx={16} fill="#fff" />{[[-22, -22], [22, 22], [0, 0], [22, -22], [-22, 22]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={8} fill={a} />)}</g>
          <g transform="translate(200 185) rotate(18)"><rect x={-34} y={-34} width={68} height={68} rx={12} fill={b} />{[[-15, -15], [15, 15]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7} fill="#0b2433" />)}</g>
        </g>
      );
    case 'coinflip':
      return <g><ellipse cx={150} cy={160} rx={78} ry={78} fill={a} /><ellipse cx={150} cy={160} rx={62} ry={62} fill="none" stroke={b} strokeWidth={6} /><text x={150} y={180} textAnchor="middle" fontSize={56} fontWeight={900} fill="#2a1a05">H</text><ellipse cx={150} cy={255} rx={60} ry={8} fill="#000" opacity={0.3} /></g>;
    case 'keno':
      return <g>{Array.from({ length: 20 }, (_, k) => { const x = 66 + (k % 5) * 42, y = 70 + Math.floor(k / 5) * 46; const hit = [2, 6, 9, 13, 17].includes(k); return <g key={k}><circle cx={x} cy={y} r={17} fill={hit ? a : '#ffffff14'} stroke={hit ? b : '#ffffff26'} strokeWidth={2} /><text x={x} y={y + 5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fff">{k + 1}</text></g>; })}</g>;
    case 'wheel':
    case 'roulette': {
      const n = id === 'wheel' ? 12 : 18;
      return (
        <g transform="translate(150 160)">
          {Array.from({ length: n }, (_, k) => {
            const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2, R = 92;
            const fill = id === 'roulette' ? (k === 0 ? '#16a34a' : k % 2 ? '#dc2626' : '#111827') : [a, b, '#ffffff', '#facc15'][k % 4];
            return <path key={k} d={`M0 0 L${Math.cos(a0) * R} ${Math.sin(a0) * R} A${R} ${R} 0 0 1 ${Math.cos(a1) * R} ${Math.sin(a1) * R}Z`} fill={fill} stroke="#00000055" />;
          })}
          <circle r={34} fill="#0b0b0b" stroke={b} strokeWidth={4} />
          {id === 'roulette' ? <circle cx={60} cy={-30} r={7} fill="#fff" /> : <path d="M-10 -104 L10 -104 L0 -84Z" fill="#fff" />}
        </g>
      );
    }
    case 'slots':
      return (
        <g>
          <rect x={46} y={100} width={208} height={110} rx={14} fill="#0008" stroke={b} strokeWidth={3} />
          {[0, 1, 2].map(i => <g key={i}><rect x={58 + i * 66} y={112} width={56} height={86} rx={8} fill="#fff" /><text x={86 + i * 66} y={170} textAnchor="middle" fontSize={44} fontWeight={900} fill={a}>7</text></g>)}
          <line x1={50} y1={155} x2={250} y2={155} stroke="#facc15" strokeWidth={3} opacity={0.8} />
        </g>
      );
    case 'blackjack': return <g><Card x={125} y={165} r={-10} s="A♠" c={a} /><Card x={175} y={160} r={10} s="K♥" red c={a} /><text x={150} y={260} textAnchor="middle" fontSize={34} fontWeight={900} fill={b}>21</text></g>;
    case 'baccarat': return <g><Card x={110} y={160} r={-8} s="9♦" red c={a} /><Card x={190} y={160} r={8} s="8♣" c={a} /><text x={150} y={262} textAnchor="middle" fontSize={20} fontWeight={800} fill={b}>PLAYER · BANKER</text></g>;
    case 'andar-bahar': return <g><Card x={150} y={110} s="7♥" red c={b} /><Card x={95} y={210} r={-6} s="2♣" c={a} /><Card x={205} y={210} r={6} s="7♠" c={a} /></g>;
    case 'teen-patti': return <g><Card x={105} y={165} r={-16} s="Q♥" red c={a} /><Card x={150} y={155} s="Q♠" c={a} /><Card x={195} y={165} r={16} s="Q♦" red c={a} /></g>;
    case 'matka':
      return <g><path d="M95 120 Q80 230 150 250 Q220 230 205 120Z" fill={a} /><ellipse cx={150} cy={120} rx={58} ry={14} fill={b} /><text x={150} y={205} textAnchor="middle" fontSize={34} fontWeight={900} fill="#2a120b">3-8-6</text></g>;
    case 'video-poker': return <g>{['10♠', 'J♠', 'Q♠', 'K♠', 'A♠'].map((s, i) => <Card key={s} x={70 + i * 40} y={160 + Math.abs(i - 2) * 6} r={(i - 2) * 6} s={s} c={a} />)}</g>;
    case 'three-card': return <g><Card x={110} y={160} r={-10} s="5♥" red c={a} /><Card x={150} y={150} s="6♥" red c={a} /><Card x={190} y={160} r={10} s="7♥" red c={a} /><text x={150} y={258} textAnchor="middle" fontSize={18} fontWeight={800} fill={b}>ANTE · PLAY · PAIR+</text></g>;
    case 'caribbean': return <g>{['A♦', 'A♣', '9♠', '9♥', '4♣'].map((s, i) => <Card key={s} x={78 + i * 36} y={165} r={(i - 2) * 8} s={s} red={s.includes('♦') || s.includes('♥')} c={a} />)}</g>;
    case 'pai-gow': return <g>{['K♠', 'K♦'].map((s, i) => <Card key={s} x={110 + i * 32} y={120} r={(i - 0.5) * 10} s={s} red={i === 1} c={b} />)}{['8♣', '9♣', '10♣', 'J♣', 'Q♣'].map((s, i) => <Card key={s} x={90 + i * 30} y={215} r={(i - 2) * 6} s={s} c={a} />)}</g>;
    default:
      return null;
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
    </svg>
  );
}
