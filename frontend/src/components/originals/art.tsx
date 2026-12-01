import React, { useId } from 'react';

// ==========================================
// Zhon Originals art — detailed SVG pieces (gems, bombs, coins, chips, dice, cards) shared by games and lobby
// ==========================================

type ArtProps = { className?: string; style?: React.CSSProperties };
/** SVG-safe unique id prefix */
const useUid = () => useId().replace(/[^a-zA-Z0-9]/g, '');

const GEM_TONES = {
  green: ['#a7f3d0', '#34d399', '#059669', '#064e3b'],
  blue: ['#bae6fd', '#38bdf8', '#0284c7', '#0c4a6e'],
  purple: ['#f5d0fe', '#d946ef', '#a21caf', '#4a044e'],
  gold: ['#fef3c7', '#fbbf24', '#d97706', '#78350f']
} as const;

/** Brilliant-cut gem with facets and a sparkle. */
export const GemArt: React.FC<ArtProps & { tone?: keyof typeof GEM_TONES; sparkle?: boolean }> = ({ className, style, tone = 'green', sparkle = true }) => {
  const id = useUid();
  const [l, m, d, x] = GEM_TONES[tone];
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l} /><stop offset="1" stopColor={m} /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m} /><stop offset="1" stopColor={x} /></linearGradient>
        <filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4" /></filter>
      </defs>
      <ellipse cx="32" cy="57" rx="16" ry="3" fill="#000" opacity=".35" />
      <path d="M32 8 L54 24 L32 56 L10 24 Z" fill={m} opacity=".55" filter={`url(#${id}g)`} />
      {/* crown */}
      <path d="M18 10 H46 L56 24 H8 Z" fill={`url(#${id}a)`} />
      <path d="M18 10 L26 24 H8 Z" fill={l} opacity=".9" />
      <path d="M46 10 L38 24 H56 Z" fill={d} opacity=".85" />
      <path d="M26 10 H38 L32 24 Z" fill="#fff" opacity=".35" />
      {/* pavilion */}
      <path d="M8 24 H56 L32 57 Z" fill={`url(#${id}b)`} />
      <path d="M8 24 H26 L32 57 Z" fill={m} />
      <path d="M38 24 H56 L32 57 Z" fill={x} opacity=".9" />
      <path d="M26 24 H38 L32 57 Z" fill={d} />
      <path d="M8 24 H56" stroke="#fff" strokeOpacity=".5" strokeWidth="1" />
      <path d="M18 10 H46" stroke="#fff" strokeOpacity=".8" strokeWidth="1.2" />
      {sparkle && <path d="M20 14 l1.6 3.4 3.4 1.6 -3.4 1.6 -1.6 3.4 -1.6 -3.4 -3.4 -1.6 3.4 -1.6 Z" fill="#fff" className="origin-[20px_19px] animate-[og-spark_1.8s_ease-in-out_infinite]" />}
    </svg>
  );
};

/** Round black bomb with a highlight, metal cap and a burning fuse. */
export const BombArt: React.FC<ArtProps & { lit?: boolean }> = ({ className, style, lit = true }) => {
  const id = useUid();
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden>
      <defs>
        <radialGradient id={`${id}b`} cx=".35" cy=".32" r=".75"><stop offset="0" stopColor="#64748b" /><stop offset=".35" stopColor="#1e293b" /><stop offset="1" stopColor="#020617" /></radialGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#94a3b8" /><stop offset=".5" stopColor="#e2e8f0" /><stop offset="1" stopColor="#475569" /></linearGradient>
        <radialGradient id={`${id}f`}><stop offset="0" stopColor="#fff" /><stop offset=".35" stopColor="#fde047" /><stop offset=".7" stopColor="#f97316" /><stop offset="1" stopColor="#f97316" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="30" cy="59" rx="17" ry="3" fill="#000" opacity=".35" />
      <circle cx="30" cy="38" r="20" fill={`url(#${id}b)`} />
      <ellipse cx="23" cy="30" rx="6" ry="4" fill="#fff" opacity=".22" transform="rotate(-30 23 30)" />
      <rect x="36" y="14" width="10" height="9" rx="2" transform="rotate(35 41 18.5)" fill={`url(#${id}c)`} />
      <path d="M44 14 C47 8 52 9 53 5" stroke="#a16207" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {lit && <circle cx="53.5" cy="5" r="6" fill={`url(#${id}f)`} className="origin-[53.5px_5px] animate-[og-spark_.35s_ease-in-out_infinite]" />}
    </svg>
  );
};

/** Cartoon-realistic skull for "bad" tiles. */
export const SkullArt: React.FC<ArtProps> = ({ className, style }) => {
  const id = useUid();
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden>
      <defs><radialGradient id={`${id}s`} cx=".4" cy=".3" r=".8"><stop offset="0" stopColor="#fff7ed" /><stop offset=".6" stopColor="#e7e5e4" /><stop offset="1" stopColor="#a8a29e" /></radialGradient></defs>
      <path d="M32 6 C16 6 9 17 9 28 c0 7 3 11 7 14 v8 c0 2 2 4 4 4 h24 c2 0 4-2 4-4 v-8 c4-3 7-7 7-14 C55 17 48 6 32 6Z" fill={`url(#${id}s)`} />
      <ellipse cx="22" cy="30" rx="7" ry="8" fill="#1c1917" />
      <ellipse cx="42" cy="30" rx="7" ry="8" fill="#1c1917" />
      <circle cx="23.5" cy="28" r="2" fill="#ef4444" opacity=".85" />
      <circle cx="43.5" cy="28" r="2" fill="#ef4444" opacity=".85" />
      <path d="M32 37 l-4 7 h8 Z" fill="#292524" />
      <path d="M24 48 v6 M32 48 v6 M40 48 v6" stroke="#78716c" strokeWidth="2" />
    </svg>
  );
};

/** Metallic coin face: gold "crown" heads or silver "star" tails, ridged rim. */
export const CoinFace: React.FC<ArtProps & { side: 'heads' | 'tails' }> = ({ className, style, side }) => {
  const id = useUid();
  const gold = side === 'heads';
  const [hi, mid, lo, deep] = gold ? ['#fff7c2', '#fcd34d', '#d97706', '#92400e'] : ['#ffffff', '#e2e8f0', '#94a3b8', '#334155'];
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={hi} /><stop offset=".45" stopColor={mid} /><stop offset="1" stopColor={deep} /></linearGradient>
        <radialGradient id={`${id}f`} cx=".35" cy=".3" r=".85"><stop offset="0" stopColor={hi} /><stop offset=".5" stopColor={mid} /><stop offset="1" stopColor={lo} /></radialGradient>
      </defs>
      <circle cx="50" cy="50" r="49" fill={`url(#${id}r)`} />
      <circle cx="50" cy="50" r="46" fill="none" stroke={deep} strokeOpacity=".5" strokeWidth="3" strokeDasharray="1.6 2.2" />
      <circle cx="50" cy="50" r="41" fill={`url(#${id}f)`} />
      <circle cx="50" cy="50" r="41" fill="none" stroke={hi} strokeOpacity=".7" strokeWidth="1" />
      <circle cx="50" cy="50" r="35" fill="none" stroke={lo} strokeOpacity=".6" strokeWidth="1.2" />
      {gold ? (
        <g transform="translate(50 52)">
          <path d="M-20 8 L-23 -14 L-11 -3 L0 -19 L11 -3 L23 -14 L20 8 Z" fill={lo} transform="translate(1.4 1.6)" opacity=".7" />
          <path d="M-20 8 L-23 -14 L-11 -3 L0 -19 L11 -3 L23 -14 L20 8 Z" fill={mid} stroke={deep} strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="-20" y="9" width="40" height="6" rx="1.5" fill={mid} stroke={deep} strokeWidth="1.6" />
          <circle cx="0" cy="-19" r="3" fill={hi} stroke={deep} strokeWidth="1.2" />
          <circle cx="-23" cy="-14" r="2.4" fill={hi} stroke={deep} strokeWidth="1.2" />
          <circle cx="23" cy="-14" r="2.4" fill={hi} stroke={deep} strokeWidth="1.2" />
        </g>
      ) : (
        <g transform="translate(50 50)">
          <path d="M0 -24 L7 -8 L24 -7 L11 4 L15 21 L0 12 L-15 21 L-11 4 L-24 -7 L-7 -8 Z" fill={lo} transform="translate(1.4 1.6)" opacity=".7" />
          <path d="M0 -24 L7 -8 L24 -7 L11 4 L15 21 L0 12 L-15 21 L-11 4 L-24 -7 L-7 -8 Z" fill={mid} stroke={deep} strokeWidth="1.6" strokeLinejoin="round" />
        </g>
      )}
      <ellipse cx="34" cy="26" rx="18" ry="8" fill="#fff" opacity=".28" transform="rotate(-30 34 26)" />
    </svg>
  );
};

const CHIP_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#111827', '#f59e0b'];
/** Casino chip with edge inserts; colour follows the value. */
export const ChipArt: React.FC<ArtProps & { value?: number; color?: string; label?: React.ReactNode }> = ({ className, style, value = 1, color, label }) => {
  const id = useUid();
  const c = color ?? CHIP_COLORS[value >= 100 ? 4 : value >= 25 ? 3 : value >= 10 ? 2 : value >= 5 ? 1 : value >= 1 ? 0 : 5];
  return (
    <svg viewBox="0 0 48 48" className={className} style={style} aria-hidden>
      <defs><radialGradient id={`${id}c`} cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></radialGradient></defs>
      <circle cx="24" cy="25.5" r="22" fill="#000" opacity=".35" />
      <circle cx="24" cy="24" r="22" fill={c} />
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x="21" y="2" width="6" height="8" rx="1" fill="#fff" transform={`rotate(${i * 60} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="14.5" fill={c} stroke="#fff" strokeWidth="1.5" strokeDasharray="3 2" />
      <circle cx="24" cy="24" r="22" fill={`url(#${id}c)`} />
      {label !== undefined && <text x="24" y="28.5" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff">{label}</text>}
    </svg>
  );
};

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]], 2: [[30, 30], [70, 70]], 3: [[28, 28], [50, 50], [72, 72]],
  4: [[30, 30], [70, 30], [30, 70], [70, 70]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]]
};
/** Ivory die in 3/4 view (top, front and side faces). */
export const DieArt: React.FC<ArtProps & { face?: number; side?: number; top?: number; tint?: string }> = ({ className, style, face = 5, side = 3, top = 1, tint = '#ffffff' }) => {
  const id = useUid();
  const pips = (n: number, color = '#b91c1c') => PIPS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={n === 1 ? 11 : 8.5} fill={color} />);
  return (
    <svg viewBox="0 0 120 120" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tint} /><stop offset="1" stopColor="#d6dbe3" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#cbd2dc" /><stop offset="1" stopColor="#8b95a5" /></linearGradient>
      </defs>
      <ellipse cx="62" cy="113" rx="46" ry="6" fill="#000" opacity=".35" />
      <path d="M14 46 L48 28 L108 38 L108 100 L74 118 L14 108 Z" fill="#9aa3b2" />
      {/* top */}
      <g transform="matrix(.6 .1 .34 -.18 14 46)"><rect width="100" height="100" rx="10" fill="#ffffff" />{pips(top, '#1f2937')}</g>
      {/* front */}
      <g transform="matrix(.6 .1 0 .62 14 46)"><rect width="100" height="100" rx="10" fill={`url(#${id}f)`} />{pips(face)}</g>
      {/* side */}
      <g transform="matrix(.34 -.18 0 .62 74 56)"><rect width="100" height="100" rx="10" fill={`url(#${id}s)`} />{pips(side, '#7f1d1d')}</g>
    </svg>
  );
};

// ---------- Playing cards ----------
export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
const SUIT_PATH: Record<Suit, string> = {
  hearts: 'M50 88 C20 66 6 50 6 32 C6 18 17 8 29 8 C38 8 45 13 50 21 C55 13 62 8 71 8 C83 8 94 18 94 32 C94 50 80 66 50 88Z',
  diamonds: 'M50 4 L88 50 L50 96 L12 50 Z',
  spades: 'M50 6 C30 30 8 42 8 60 C8 73 18 81 29 81 C37 81 43 77 46 72 C45 82 41 89 34 94 H66 C59 89 55 82 54 72 C57 77 63 81 71 81 C82 81 92 73 92 60 C92 42 70 30 50 6Z',
  clubs: 'M50 6 C39 6 31 15 31 25 C31 31 33 35 36 39 C33 37 29 36 25 36 C14 36 6 45 6 56 C6 67 15 75 25 75 C34 75 41 70 45 63 C44 76 40 86 33 94 H67 C60 86 56 76 55 63 C59 70 66 75 75 75 C85 75 94 67 94 56 C94 45 86 36 75 36 C71 36 67 37 64 39 C67 35 69 31 69 25 C69 15 61 6 50 6Z'
};
export const SuitIcon: React.FC<ArtProps & { suit: Suit }> = ({ suit, className, style }) => (
  <svg viewBox="0 0 100 100" className={className} style={style} aria-hidden><path d={SUIT_PATH[suit]} fill="currentColor" /></svg>
);

/** Patterned card back with the Z mark. */
export const CardBack: React.FC<ArtProps> = ({ className, style }) => {
  const id = useUid();
  return (
    <svg viewBox="0 0 100 140" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f3344" /><stop offset="1" stopColor="#0a1119" /></linearGradient>
        <pattern id={`${id}p`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="none" /><path d="M0 5 H10 M5 0 V10" stroke="#facc15" strokeOpacity=".16" strokeWidth="1.2" /></pattern>
      </defs>
      <rect width="100" height="140" rx="9" fill="#f8fafc" />
      <rect x="5" y="5" width="90" height="130" rx="6" fill={`url(#${id}b)`} />
      <rect x="5" y="5" width="90" height="130" rx="6" fill={`url(#${id}p)`} />
      <rect x="11" y="11" width="78" height="118" rx="4" fill="none" stroke="#facc15" strokeOpacity=".55" strokeWidth="1.2" />
      <circle cx="50" cy="70" r="20" fill="#0a1119" stroke="#facc15" strokeWidth="2" />
      <path d="M41 61 H59 L44 79 H60" stroke="#facc15" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** Hot-air rocket for Limbo. */
export const RocketArt: React.FC<ArtProps & { flame?: boolean }> = ({ className, style, flame = true }) => {
  const id = useUid();
  return (
    <svg viewBox="0 0 64 96" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#cbd5e1" /><stop offset=".45" stopColor="#ffffff" /><stop offset="1" stopColor="#64748b" /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff7ed" /><stop offset=".3" stopColor="#fde047" /><stop offset=".7" stopColor="#f97316" /><stop offset="1" stopColor="#ef4444" stopOpacity="0" /></linearGradient>
      </defs>
      {flame && <path d="M22 66 Q32 100 42 66 Z" fill={`url(#${id}f)`} className="origin-[32px_66px] animate-[og-spark_.18s_ease-in-out_infinite]" />}
      <path d="M20 52 L8 68 L20 64 Z" fill="#ef4444" /><path d="M44 52 L56 68 L44 64 Z" fill="#b91c1c" />
      <path d="M32 4 C46 16 46 40 44 66 H20 C18 40 18 16 32 4Z" fill={`url(#${id}b)`} />
      <path d="M32 4 C38 9 42 15 43 22 H21 C22 15 26 9 32 4Z" fill="#ef4444" />
      <circle cx="32" cy="36" r="7" fill="#0ea5e9" stroke="#334155" strokeWidth="2.5" />
      <circle cx="30" cy="34" r="2.2" fill="#fff" opacity=".8" />
      <path d="M28 66 V76 M36 66 V76" stroke="#475569" strokeWidth="3" />
    </svg>
  );
};
