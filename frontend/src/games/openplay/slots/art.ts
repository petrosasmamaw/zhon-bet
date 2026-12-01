// Original symbol artwork for the OpenPlay slots, drawn for this project as SVG (no third-party art).
// Each symbol is a 120×120 tile: a tier-coloured badge plus a hand-built icon. The same SVG feeds the
// pixi-reels textures, the paytable and the lobby posters.

export interface SlotTheme { bg: string; bg2: string; frame: string; accent: string; text: string }

export const SLOT_THEMES: Record<string, SlotTheme> = {
  'coffee-harvest': { bg: '#1b120c', bg2: '#3a2414', frame: '#8a5a2b', accent: '#e8b04a', text: '#fff4e0' },
  'neon-arcade': { bg: '#0b0620', bg2: '#1d0b3d', frame: '#ff2bd6', accent: '#22e4ff', text: '#f5f0ff' },
  'pixel-garden': { bg: '#10230f', bg2: '#1f4421', frame: '#7cc65a', accent: '#ffd84a', text: '#f0ffe8' },
  'orbit-gems': { bg: '#070a1f', bg2: '#151a46', frame: '#6d7cff', accent: '#c4b5fd', text: '#eef0ff' },
  'volcano-forge': { bg: '#1a0705', bg2: '#3d0f08', frame: '#ff5a1f', accent: '#ffb02e', text: '#fff1e8' },
  'deep-reef': { bg: '#03172a', bg2: '#06345a', frame: '#1ec8c8', accent: '#ff8a65', text: '#e8fbff' },
  'desert-caravan': { bg: '#2a1607', bg2: '#5a3412', frame: '#e0a54a', accent: '#ffd27a', text: '#fff6e3' },
  'arctic-aurora': { bg: '#041526', bg2: '#0b2f4d', frame: '#7fe7ff', accent: '#7cffb2', text: '#eefbff' },
  'night-market': { bg: '#150816', bg2: '#33102b', frame: '#ff4f6d', accent: '#ffc14d', text: '#fff0f3' }
};

/** tile colours per tier: [inner, outer, rim] */
const TIERS: Record<string, [string, string, string]> = {
  low: ['#3a4660', '#1c2234', '#5b6b8c'],
  mid: ['#2f5d8a', '#132a45', '#5ea0e0'],
  high: ['#7a3fa0', '#2c1240', '#c08af0'],
  top: ['#b8741a', '#4a2508', '#ffd27a'],
  wild: ['#d9a400', '#5a3a00', '#fff0a0'],
  scatter: ['#0aa38a', '#033a33', '#7affe1']
};

/** bevel metal per tier: [light, mid, dark] */
const METAL: Record<string, [string, string, string]> = {
  low: ['#eef2fa', '#8a96b0', '#262c3a'],
  mid: ['#e6f2ff', '#6f9fd0', '#14263d'],
  high: ['#f6e8ff', '#b48ad8', '#2c1240'],
  top: ['#fff6c8', '#e0a92a', '#5a3404'],
  wild: ['#fffbe0', '#f2c230', '#6a4200'],
  scatter: ['#e0fff6', '#3fd2b0', '#063a30']
};

/**
 * A 3D symbol tile: metal bevel, glossy face, glass highlight, and a lighting filter on the icon
 * (specular highlight + inner shade + drop shadow) so every flat icon reads as a rounded, lit object.
 */
const tile = (tier: keyof typeof TIERS, body: string, uid: string) => {
  const [a, b, rim] = TIERS[tier];
  const [m1, m2, m3] = METAL[tier];
  const sparkle = tier === 'top' || tier === 'wild' || tier === 'scatter'
    ? `<path d="M98 18 L100.5 25 L107 27 L100.5 29 L98 36 L95.5 29 L89 27 L95.5 25Z" fill="#fff" opacity=".9"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><defs>`
    + `<radialGradient id="g${uid}" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="${rim}" stop-opacity=".55"/><stop offset=".35" stop-color="${a}"/><stop offset=".85" stop-color="${b}"/><stop offset="1" stop-color="#05060a"/></radialGradient>`
    + `<linearGradient id="m${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m1}"/><stop offset=".35" stop-color="${m2}"/><stop offset=".6" stop-color="${m3}"/><stop offset=".85" stop-color="${m2}"/><stop offset="1" stop-color="${m3}"/></linearGradient>`
    + `<linearGradient id="s${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`
    + `<filter id="f${uid}" x="-20%" y="-20%" width="140%" height="145%" color-interpolation-filters="sRGB">`
    + `<feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="bl"/>`
    + `<feSpecularLighting in="bl" surfaceScale="4" specularConstant="1.05" specularExponent="20" lighting-color="#fff" result="sp"><fePointLight x="30" y="10" z="85"/></feSpecularLighting>`
    + `<feComposite in="sp" in2="SourceAlpha" operator="in" result="spi"/>`
    + `<feOffset in="bl" dx="-3" dy="-4" result="of"/>`
    + `<feComposite in="SourceAlpha" in2="of" operator="arithmetic" k2="1" k3="-1" result="rim"/>`
    + `<feFlood flood-color="#000" flood-opacity=".45"/><feComposite in2="rim" operator="in" result="shade"/>`
    + `<feMerge result="body"><feMergeNode in="SourceGraphic"/><feMergeNode in="shade"/></feMerge>`
    + `<feComposite in="spi" in2="body" operator="arithmetic" k2=".75" k3="1" result="lit"/>`
    + `<feDropShadow in="lit" dx="0" dy="5" stdDeviation="3" flood-color="#000" flood-opacity=".6"/>`
    + `</filter></defs>`
    + `<rect x="4" y="7" width="112" height="111" rx="24" fill="#000" opacity=".45"/>`
    + `<rect x="4" y="3" width="112" height="112" rx="24" fill="url(#m${uid})"/>`
    + `<rect x="9" y="8" width="102" height="102" rx="19" fill="url(#g${uid})"/>`
    + `<rect x="9" y="8" width="102" height="102" rx="19" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="2"/>`
    + `<path d="M14 30 Q14 13 31 13 L89 13 Q106 13 106 30 L106 38 Q60 52 14 38Z" fill="url(#s${uid})" opacity=".55"/>`
    + `<g filter="url(#f${uid})">${body}</g>${sparkle}</svg>`;
};

const label = (t: string, fill = '#ffe680', stroke = '#4a2600') =>
  `<text x="60" y="${t.length > 4 ? 98 : 100}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${t.length > 4 ? 20 : 24}" fill="${fill}" stroke="${stroke}" stroke-width="3.5" paint-order="stroke" letter-spacing="1">${t}</text>`;

/** 8×8 pixel-art helper for Pixel Garden */
const pix = (rows: string[], pal: Record<string, string>) =>
  rows.map((r, y) => [...r].map((c, x) => (pal[c] ? `<rect x="${20 + x * 10}" y="${20 + y * 10}" width="10.4" height="10.4" fill="${pal[c]}"/>` : '')).join('')).join('');

const gem = (c1: string, c2: string, shape: 'hex' | 'round' | 'step' | 'oval' | 'tri') => {
  const shapes = {
    hex: `<path d="M60 18 L92 38 L92 82 L60 102 L28 82 L28 38Z" fill="${c1}"/><path d="M60 18 L92 38 L60 56 L28 38Z" fill="#fff" opacity=".35"/><path d="M60 56 L60 102 L28 82 L28 38Z" fill="${c2}" opacity=".55"/>`,
    round: `<path d="M38 30 L82 30 L100 50 L60 100 L20 50Z" fill="${c1}"/><path d="M38 30 L82 30 L100 50 L20 50Z" fill="#fff" opacity=".3"/><path d="M20 50 L60 100 L48 50Z M100 50 L60 100 L72 50Z" fill="${c2}" opacity=".6"/>`,
    step: `<rect x="26" y="24" width="68" height="74" rx="10" fill="${c1}"/><rect x="36" y="34" width="48" height="54" rx="6" fill="${c2}" opacity=".7"/><rect x="46" y="44" width="28" height="34" rx="4" fill="#fff" opacity=".35"/>`,
    oval: `<ellipse cx="60" cy="60" rx="32" ry="42" fill="${c1}"/><ellipse cx="60" cy="60" rx="18" ry="26" fill="${c2}" opacity=".6"/><ellipse cx="50" cy="42" rx="9" ry="13" fill="#fff" opacity=".45"/>`,
    tri: `<path d="M60 20 L100 92 L20 92Z" fill="${c1}"/><path d="M60 20 L60 70 L20 92Z" fill="#fff" opacity=".3"/><path d="M60 70 L100 92 L20 92Z" fill="${c2}" opacity=".6"/>`
  };
  return `<g stroke="#ffffff" stroke-opacity=".5" stroke-width="2" stroke-linejoin="round">${shapes[shape]}</g>`;
};

const fish = (c: string, fin: string) =>
  `<path d="M22 60 Q50 30 82 52 L102 36 L98 60 L102 84 L82 68 Q50 90 22 60Z" fill="${c}" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><path d="M52 44 Q60 34 70 44Z M54 76 Q62 86 70 74Z" fill="${fin}"/><circle cx="38" cy="56" r="5" fill="#fff"/><circle cx="37" cy="56" r="2.5" fill="#111"/>`;

const W = (t = 'WILD') => label(t);

type Draw = { tier: keyof typeof TIERS; body: string };
const ART: Record<string, Record<string, Draw>> = {
  'coffee-harvest': {
    cherry: { tier: 'low', body: `<path d="M62 26 Q56 48 44 66 M62 26 Q72 46 78 62" stroke="#4c8a34" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M62 26 Q80 16 92 28 Q78 36 62 26Z" fill="#62b043"/><circle cx="44" cy="76" r="17" fill="#c81f36"/><circle cx="80" cy="72" r="16" fill="#e0344c"/><circle cx="38" cy="70" r="5" fill="#fff" opacity=".55"/><circle cx="74" cy="66" r="4" fill="#fff" opacity=".55"/>` },
    bean: { tier: 'low', body: `<g transform="rotate(-25 60 60)"><ellipse cx="60" cy="60" rx="26" ry="38" fill="#7a4520" stroke="#3d1f0b" stroke-width="3"/><path d="M60 24 Q46 48 60 60 Q74 72 60 96" stroke="#3d1f0b" stroke-width="5" fill="none"/><ellipse cx="50" cy="44" rx="6" ry="10" fill="#fff" opacity=".2"/></g>` },
    leaf: { tier: 'mid', body: `<path d="M26 94 Q24 34 94 26 Q96 92 26 94Z" fill="#3f9b45" stroke="#c9f5b0" stroke-width="3"/><path d="M28 92 Q60 60 92 28" stroke="#c9f5b0" stroke-width="3" fill="none"/><path d="M48 72 L42 52 M62 58 L58 40 M60 64 L78 62 M46 76 L64 80" stroke="#c9f5b0" stroke-width="2"/>` },
    cup: { tier: 'mid', body: `<path d="M48 22 Q42 30 48 38 Q54 46 48 52 M64 20 Q58 28 64 36 Q70 44 64 50" stroke="#fff" stroke-opacity=".75" stroke-width="3" fill="none"/><path d="M26 56 L86 56 L80 92 Q78 100 70 100 L42 100 Q34 100 32 92Z" fill="#f2ebe0" stroke="#7a4a22" stroke-width="3"/><path d="M86 62 Q102 62 98 76 Q94 86 82 84" stroke="#f2ebe0" stroke-width="6" fill="none"/><ellipse cx="56" cy="58" rx="28" ry="5" fill="#5a2e10"/>` },
    pot: { tier: 'high', body: `<path d="M38 52 L82 52 L90 96 L30 96Z" fill="#c0c7d2" stroke="#4a4f5a" stroke-width="3"/><path d="M44 24 L76 24 L82 52 L38 52Z" fill="#dfe4ea" stroke="#4a4f5a" stroke-width="3"/><rect x="54" y="14" width="12" height="10" rx="3" fill="#2b2f37"/><path d="M82 34 Q102 40 92 70" stroke="#2b2f37" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M38 30 L24 22" stroke="#4a4f5a" stroke-width="6" stroke-linecap="round"/><rect x="28" y="50" width="64" height="6" fill="#4a4f5a"/>` },
    sun: { tier: 'top', body: `<g stroke="#ffd34d" stroke-width="7" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${60 + Math.cos(a) * 30}" y1="${58 + Math.sin(a) * 30}" x2="${60 + Math.cos(a) * 44}" y2="${58 + Math.sin(a) * 44}"/>`; }).join('')}</g><circle cx="60" cy="58" r="24" fill="#ffb81c" stroke="#fff3b0" stroke-width="4"/><path d="M50 62 Q60 72 70 62" stroke="#7a3d00" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="51" cy="52" r="3.5" fill="#7a3d00"/><circle cx="69" cy="52" r="3.5" fill="#7a3d00"/>` }
  },
  'neon-arcade': {
    token: { tier: 'low', body: `<circle cx="60" cy="60" r="36" fill="none" stroke="#22e4ff" stroke-width="6"/><circle cx="60" cy="60" r="26" fill="#0d2b3a" stroke="#22e4ff" stroke-width="2"/><path d="M60 42 L65 55 L79 55 L68 63 L72 77 L60 69 L48 77 L52 63 L41 55 L55 55Z" fill="#22e4ff"/>` },
    joystick: { tier: 'low', body: `<rect x="28" y="76" width="64" height="20" rx="8" fill="#2a1460" stroke="#b18cff" stroke-width="3"/><rect x="56" y="44" width="8" height="34" fill="#d8d8e8"/><circle cx="60" cy="38" r="15" fill="#ff2b6e" stroke="#ffc0d4" stroke-width="3"/><circle cx="40" cy="86" r="5" fill="#22e4ff"/><circle cx="80" cy="86" r="5" fill="#ffe14d"/>` },
    heart: { tier: 'mid', body: `<path d="M60 96 L24 60 Q12 44 26 30 Q42 18 60 36 Q78 18 94 30 Q108 44 96 60Z" fill="#ff2b6e" stroke="#ffc0d4" stroke-width="4" stroke-linejoin="round"/><path d="M34 40 Q40 32 48 36" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>` },
    bolt: { tier: 'mid', body: `<path d="M68 14 L30 66 L56 66 L46 106 L90 50 L62 50Z" fill="#ffe14d" stroke="#fff8c4" stroke-width="4" stroke-linejoin="round"/>` },
    crown: { tier: 'high', body: `<path d="M22 88 L18 40 L42 62 L60 30 L78 62 L102 40 L98 88Z" fill="#ff2bd6" stroke="#ffd0f6" stroke-width="4" stroke-linejoin="round"/><rect x="22" y="86" width="76" height="12" rx="4" fill="#22e4ff"/><circle cx="60" cy="30" r="6" fill="#ffe14d"/><circle cx="18" cy="40" r="5" fill="#ffe14d"/><circle cx="102" cy="40" r="5" fill="#ffe14d"/>` },
    wild: { tier: 'wild', body: `<circle cx="60" cy="50" r="26" fill="none" stroke="#ff2bd6" stroke-width="6"/><circle cx="60" cy="50" r="14" fill="#22e4ff"/>${W()}` }
  },
  'pixel-garden': {
    sprout: { tier: 'low', body: pix(['........', '.GG..GG.', 'GGGG.GGG', '.GGGGGG.', '...GG...', '...GG...', '.BBBBBB.', 'BBBBBBBB'], { G: '#6ad04a', B: '#7a4a24' }) },
    carrot: { tier: 'low', body: pix(['....G.G.', '.....GG.', '...OOO..', '..OOOO..', '..OOO...', '.OOO....', '.OO.....', 'O.......'], { G: '#4fbf3a', O: '#ff8a1c' }) },
    tulip: { tier: 'mid', body: pix(['.R.RR.R.', '.RRRRRR.', '.RRRRRR.', '..RRRR..', '...GG...', '.GGGG...', '...GGGG.', '...GG...'], { R: '#ff4f7a', G: '#46b83a' }) },
    mushroom: { tier: 'mid', body: pix(['..RRRR..', '.RRWRRR.', 'RRRRRWRR', 'RWRRRRRR', '..SSSS..', '..SSSS..', '..SSSS..', '.GGGGGG.'], { R: '#e8343c', W: '#ffffff', S: '#f6e3c0', G: '#4fbf3a' }) },
    sunflower: { tier: 'high', body: pix(['.Y.YY.Y.', 'YYYYYYYY', '.YBBBBY.', 'YYBBBBYY', '.YBBBBY.', 'YYYYYYYY', '.Y.GG.Y.', '...GG...'], { Y: '#ffd21c', B: '#6a3a12', G: '#46b83a' }) },
    gem: { tier: 'top', body: pix(['..CCCC..', '.CWCCCC.', 'CCCCCCCC', 'DCCCCCCD', '.DCCCCD.', '..DCCD..', '...DD...', '........'], { C: '#4ae0ff', W: '#ffffff', D: '#1a8cc8' }) }
  },
  'orbit-gems': {
    quartz: { tier: 'low', body: gem('#d9d2ff', '#8e83d6', 'hex') },
    topaz: { tier: 'low', body: gem('#ffc94a', '#c07a10', 'round') },
    emerald: { tier: 'mid', body: gem('#35d07f', '#0d7a45', 'step') },
    sapphire: { tier: 'mid', body: gem('#3f7dff', '#1a3fa8', 'oval') },
    ruby: { tier: 'high', body: gem('#ff3b5c', '#a3122c', 'tri') },
    planet: { tier: 'top', body: `<circle cx="60" cy="60" r="28" fill="#8b5cf6"/><path d="M34 54 Q60 46 86 56 M36 68 Q60 62 84 70" stroke="#c4b5fd" stroke-width="5" fill="none"/><ellipse cx="60" cy="62" rx="50" ry="14" fill="none" stroke="#ffd27a" stroke-width="5" transform="rotate(-18 60 62)"/><circle cx="50" cy="48" r="6" fill="#fff" opacity=".45"/>` }
  },
  'volcano-forge': {
    ember: { tier: 'low', body: `<path d="M60 100 Q30 96 32 68 Q34 50 50 36 Q48 56 60 60 Q56 40 70 20 Q74 46 88 58 Q96 96 60 100Z" fill="#ff5a1f" stroke="#ffd0a0" stroke-width="3"/><path d="M60 96 Q46 92 48 76 Q52 66 60 62 Q62 74 72 78 Q76 94 60 96Z" fill="#ffd23a"/>` },
    ore: { tier: 'low', body: `<path d="M24 78 L36 40 L66 28 L94 48 L96 82 L66 98 L36 94Z" fill="#5a4b46" stroke="#a8958c" stroke-width="3"/><path d="M44 52 L52 46 L56 56Z M70 44 L80 52 L72 58Z M58 74 L68 70 L66 82Z M38 76 L46 72 L44 82Z" fill="#ffc83a"/>` },
    hammer: { tier: 'mid', body: `<rect x="54" y="46" width="12" height="58" rx="4" fill="#9a5a2a" stroke="#4a2a10" stroke-width="2"/><path d="M24 26 L86 26 Q98 26 98 36 L98 46 L24 46Z" fill="#9aa3b0" stroke="#3a3f48" stroke-width="3"/><rect x="24" y="26" width="16" height="20" fill="#c9d0da"/>` },
    anvil: { tier: 'mid', body: `<path d="M16 42 L92 42 Q104 42 106 52 L84 56 L74 70 L84 86 L36 86 L46 70 L40 58 Q20 58 16 42Z" fill="#59616e" stroke="#c4ccd8" stroke-width="3" stroke-linejoin="round"/><rect x="30" y="86" width="60" height="12" rx="3" fill="#3a3f48"/><path d="M26 46 L88 46" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>` },
    axe: { tier: 'high', body: `<rect x="56" y="20" width="9" height="86" rx="4" fill="#8a4a1e" transform="rotate(20 60 60)"/><path d="M58 24 Q96 20 98 50 Q82 50 68 56Z" fill="#c9d0da" stroke="#3a3f48" stroke-width="3" transform="rotate(20 60 60)"/><path d="M58 24 Q30 26 26 46 Q42 48 56 52Z" fill="#a8b0bc" stroke="#3a3f48" stroke-width="3" transform="rotate(20 60 60)"/>` },
    crystal: { tier: 'top', body: `<path d="M60 14 L76 48 L68 100 L52 100 L44 48Z" fill="#ff3d3d" stroke="#ffd0d0" stroke-width="3"/><path d="M36 44 L48 64 L44 100 L32 100 L26 66Z" fill="#ff7a3d" stroke="#ffd0b0" stroke-width="3"/><path d="M84 44 L94 66 L88 100 L76 100 L72 64Z" fill="#ffb02e" stroke="#fff0b0" stroke-width="3"/><path d="M60 14 L60 100" stroke="#fff" stroke-opacity=".4" stroke-width="3"/>` }
  },
  'deep-reef': {
    shell: { tier: 'low', body: `<path d="M60 96 L22 54 Q40 18 60 20 Q80 18 98 54Z" fill="#ffb38a" stroke="#fff0e6" stroke-width="3" stroke-linejoin="round"/>${[-30, -15, 0, 15, 30].map(d => `<path d="M60 94 L${60 + d * 1.2} 26" stroke="#c46a3e" stroke-width="3"/>`).join('')}<rect x="48" y="92" width="24" height="10" rx="4" fill="#c46a3e"/>` },
    starfish: { tier: 'low', body: `<path d="M60 14 L71 46 L104 46 L77 66 L88 100 L60 80 L32 100 L43 66 L16 46 L49 46Z" fill="#ff7a4a" stroke="#ffe0cc" stroke-width="4" stroke-linejoin="round"/><circle cx="60" cy="56" r="4" fill="#ffe0cc"/><circle cx="52" cy="66" r="3" fill="#ffe0cc"/><circle cx="68" cy="66" r="3" fill="#ffe0cc"/>` },
    coral: { tier: 'mid', body: `<path d="M60 102 L60 60 M60 76 L40 56 L40 36 M40 56 L28 46 M60 64 L80 44 L80 24 M80 44 L94 36 M60 60 L60 30" stroke="#ff5c8a" stroke-width="9" stroke-linecap="round" fill="none"/>` },
    fish: { tier: 'mid', body: fish('#ffb020', '#ff7a1a') },
    seahorse: { tier: 'high', body: `<path d="M56 20 Q80 18 80 36 Q80 48 66 52 Q84 62 78 82 Q74 98 56 96 Q44 94 50 84 Q60 88 64 80 Q66 68 50 62 Q40 56 44 44 L30 42 Q36 30 56 20Z" fill="#20c4b0" stroke="#c8fff6" stroke-width="3" stroke-linejoin="round"/><circle cx="62" cy="32" r="4" fill="#063a35"/><path d="M80 52 L92 46 M78 64 L92 64" stroke="#c8fff6" stroke-width="3"/>` },
    pearl: { tier: 'top', body: `<path d="M18 74 Q60 110 102 74 Q60 92 18 74Z" fill="#c49a7a" stroke="#fff0e6" stroke-width="3"/><path d="M18 70 Q36 22 60 26 Q84 22 102 70 Q60 52 18 70Z" fill="#e8c4a8" stroke="#fff0e6" stroke-width="3"/><circle cx="60" cy="70" r="18" fill="#f8f6ff" stroke="#c9c2e8" stroke-width="2"/><circle cx="54" cy="64" r="6" fill="#fff"/>` }
  },
  'desert-caravan': {
    date: { tier: 'low', body: `<path d="M60 16 Q62 30 60 40" stroke="#6a8a2a" stroke-width="5" fill="none"/>${[[44, 56], [62, 52], [78, 60], [50, 78], [70, 80], [60, 96]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="15" fill="#8a3a14" stroke="#e0a070" stroke-width="2"/>`).join('')}` },
    jug: { tier: 'low', body: `<path d="M48 22 L72 22 L68 36 Q92 46 88 72 Q84 98 60 100 Q36 98 32 72 Q28 46 52 36Z" fill="#c8662e" stroke="#ffd0a8" stroke-width="3"/><path d="M36 60 L84 60 M34 70 L86 70" stroke="#7a3410" stroke-width="4"/><path d="M86 44 Q100 50 90 66" stroke="#c8662e" stroke-width="5" fill="none"/>` },
    lamp: { tier: 'mid', body: `<path d="M20 74 Q30 60 56 62 L80 62 Q96 62 102 52 Q104 66 92 74 Q80 84 56 84 Q30 84 20 74Z" fill="#e0a83a" stroke="#fff0c0" stroke-width="3"/><path d="M50 62 Q52 44 66 46 Q74 48 72 62" fill="#c9902a" stroke="#fff0c0" stroke-width="3"/><path d="M104 46 Q98 30 104 22 Q112 34 104 46Z" fill="#ff7a2a"/><rect x="44" y="84" width="32" height="8" rx="3" fill="#8a5a1a"/>` },
    compass: { tier: 'mid', body: `<circle cx="60" cy="60" r="38" fill="#f4e6c8" stroke="#8a5a1a" stroke-width="5"/><path d="M60 26 L68 60 L60 94 L52 60Z" fill="#c8402e"/><path d="M60 60 L60 94 L52 60Z" fill="#3a3f48"/><path d="M26 60 L60 54 L94 60 L60 66Z" fill="#8a5a1a" opacity=".5"/><circle cx="60" cy="60" r="5" fill="#3a3f48"/>` },
    camel: { tier: 'high', body: `<path d="M18 46 Q22 36 32 38 L36 50 Q42 30 54 40 Q60 26 72 40 Q80 48 84 60 L84 96 L78 96 L76 70 L62 72 L60 96 L54 96 L50 70 Q40 66 38 56 L30 54 Q22 54 18 46Z" fill="#c8883a" stroke="#ffe0b0" stroke-width="3" stroke-linejoin="round"/><circle cx="26" cy="44" r="2.5" fill="#3a2008"/><path d="M84 62 Q96 66 94 80" stroke="#c8883a" stroke-width="4" fill="none"/>` },
    wild: { tier: 'wild', body: `<circle cx="60" cy="48" r="24" fill="#ff8a1c" stroke="#fff0a0" stroke-width="4"/><path d="M20 70 Q40 58 60 68 Q80 58 100 70 L100 76 L20 76Z" fill="#c8883a"/>${W()}` },
    oasis: { tier: 'scatter', body: `<ellipse cx="60" cy="92" rx="40" ry="10" fill="#2ec4e8"/><path d="M56 92 Q58 60 62 40" stroke="#8a5a1a" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M62 40 Q40 26 22 40 Q42 36 62 40 Q46 18 30 18 Q52 20 62 40 Q70 16 92 16 Q76 24 62 40 Q86 28 100 42 Q80 36 62 40Z" fill="#3fbf4a" stroke="#d0ffd0" stroke-width="2"/>${label('OASIS', '#033a33', '#c8fff0').replace('y="98"', 'y="109"').replace('font-size="20"', 'font-size="15"')}` }
  },
  'arctic-aurora': {
    snowflake: { tier: 'low', body: `<g stroke="#dff6ff" stroke-width="6" stroke-linecap="round">${[0, 60, 120].map(a => `<line x1="60" y1="22" x2="60" y2="98" transform="rotate(${a} 60 60)"/><path d="M50 30 L60 40 L70 30 M50 90 L60 80 L70 90" fill="none" transform="rotate(${a} 60 60)"/>`).join('')}</g>` },
    mitten: { tier: 'low', body: `<path d="M40 94 L40 46 Q40 22 62 22 Q84 22 84 46 L84 94Z" fill="#e8344a" stroke="#ffd0d6" stroke-width="3"/><path d="M40 60 Q22 58 24 44 Q28 34 40 40" fill="#e8344a" stroke="#ffd0d6" stroke-width="3"/><rect x="36" y="84" width="52" height="14" rx="4" fill="#fff"/><path d="M48 52 L76 52 M48 64 L76 64" stroke="#fff" stroke-width="4" stroke-dasharray="4 4"/>` },
    fish: { tier: 'mid', body: fish('#7fb8e8', '#3f7fb8') },
    seal: { tier: 'mid', body: `<path d="M20 90 Q22 62 44 54 Q48 30 66 30 Q82 30 82 46 Q82 58 70 62 Q90 70 100 92Z" fill="#9aa8b8" stroke="#eef4fa" stroke-width="3" stroke-linejoin="round"/><circle cx="70" cy="42" r="3.5" fill="#1a2028"/><circle cx="80" cy="50" r="3" fill="#1a2028"/><path d="M84 52 L96 48 M84 56 L96 58" stroke="#eef4fa" stroke-width="2"/><circle cx="66" cy="22" r="8" fill="#ff4f6d"/>` },
    owl: { tier: 'high', body: `<path d="M30 40 L36 22 L48 32 Q60 28 72 32 L84 22 L90 40 Q98 76 60 100 Q22 76 30 40Z" fill="#eef4fa" stroke="#9ab8d0" stroke-width="3"/><circle cx="47" cy="50" r="11" fill="#ffd23a"/><circle cx="73" cy="50" r="11" fill="#ffd23a"/><circle cx="47" cy="50" r="5" fill="#1a2028"/><circle cx="73" cy="50" r="5" fill="#1a2028"/><path d="M56 62 L60 70 L64 62Z" fill="#e8a020"/><path d="M44 78 L50 74 M60 82 L60 76 M76 78 L70 74" stroke="#9ab8d0" stroke-width="3"/>` },
    wild: { tier: 'wild', body: `<g stroke="#ffffff" stroke-width="5" stroke-linecap="round"><line x1="60" y1="24" x2="60" y2="72"/><line x1="40" y1="36" x2="80" y2="60"/><line x1="80" y1="36" x2="40" y2="60"/></g>${W()}` },
    aurora: { tier: 'scatter', body: `<path d="M14 70 Q30 30 50 56 Q66 24 84 50 Q96 34 106 44" stroke="#7cffb2" stroke-width="10" fill="none" stroke-linecap="round" opacity=".9"/><path d="M14 84 Q34 52 52 72 Q70 46 88 66 Q98 56 106 60" stroke="#7fe7ff" stroke-width="8" fill="none" stroke-linecap="round" opacity=".8"/><path d="M20 96 L46 86 L66 96 L86 84 L104 96Z" fill="#eef4fa"/>${label('AURORA', '#033a33', '#c8fff0').replace('y="98"', 'y="30"').replace('font-size="20"', 'font-size="15"')}` }
  },
  'night-market': {
    dumpling: { tier: 'low', body: `<path d="M18 74 Q22 40 60 38 Q98 40 102 74 Q60 92 18 74Z" fill="#f8efe0" stroke="#c8b090" stroke-width="3"/>${[30, 44, 58, 72, 86].map(x => `<path d="M${x} 44 Q${x + 4} 56 ${x} 66" stroke="#c8b090" stroke-width="3" fill="none"/>`).join('')}<path d="M44 28 Q48 20 44 12 M60 28 Q64 20 60 12 M76 28 Q80 20 76 12" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none"/>` },
    teacup: { tier: 'low', body: `<path d="M24 48 L96 48 Q94 88 60 92 Q26 88 24 48Z" fill="#f0f4ff" stroke="#2e6ad8" stroke-width="3"/><path d="M34 62 Q48 54 60 62 Q72 70 86 62" stroke="#2e6ad8" stroke-width="3" fill="none"/><ellipse cx="60" cy="98" rx="30" ry="6" fill="#2e6ad8"/><ellipse cx="60" cy="48" rx="36" ry="6" fill="#7a9a3a"/>` },
    fan: { tier: 'mid', body: `<path d="M60 96 L16 52 Q60 4 104 52Z" fill="#ff4f6d" stroke="#ffe0e6" stroke-width="3" stroke-linejoin="round"/>${[-40, -20, 0, 20, 40].map(d => `<line x1="60" y1="96" x2="${60 + d * 1.05}" y2="${30 + Math.abs(d) * 0.45}" stroke="#7a1a2a" stroke-width="2"/>`).join('')}<circle cx="60" cy="96" r="5" fill="#ffc14d"/><circle cx="60" cy="56" r="10" fill="#ffc14d" opacity=".85"/>` },
    lantern: { tier: 'mid', body: `<rect x="52" y="12" width="16" height="10" rx="2" fill="#ffc14d"/><ellipse cx="60" cy="60" rx="36" ry="38" fill="#e8243a" stroke="#ffc14d" stroke-width="4"/>${[-22, -8, 8, 22].map(d => `<path d="M${60 + d} 24 Q${60 + d * 1.7} 60 ${60 + d} 96" stroke="#ffc14d" stroke-width="2" fill="none" opacity=".8"/>`).join('')}<rect x="50" y="96" width="20" height="8" rx="2" fill="#ffc14d"/><path d="M56 104 L56 114 M64 104 L64 114" stroke="#ffc14d" stroke-width="3"/>` },
    koi: { tier: 'high', body: `<path d="M24 64 Q40 26 76 40 Q92 48 98 34 Q104 52 96 64 Q104 76 98 92 Q90 78 76 82 Q40 98 24 64Z" fill="#fff4ec" stroke="#ffc14d" stroke-width="3"/><path d="M42 46 Q56 40 62 54 Q52 62 42 56Z M64 66 Q76 60 82 72 Q72 80 64 74Z" fill="#ff5a2a"/><circle cx="34" cy="60" r="4" fill="#1a1010"/><path d="M26 70 Q18 78 22 86" stroke="#ffc14d" stroke-width="2" fill="none"/>` },
    wild: { tier: 'wild', body: `<path d="M60 20 Q84 30 80 54 Q78 72 60 76 Q42 72 40 54 Q36 30 60 20Z" fill="#ff4f6d" stroke="#fff0a0" stroke-width="4"/><path d="M60 30 L60 70" stroke="#fff0a0" stroke-width="3"/>${W()}` }
  }
};

/** SVG markup for one symbol */
export function symbolSvg(game: string, symbol: string): string {
  const d = ART[game]?.[symbol];
  if (!d) return tile('low', `<text x="60" y="70" text-anchor="middle" font-size="28" fill="#fff">?</text>`, `${game}-${symbol}`);
  return tile(d.tier, d.body, `${game}-${symbol}`.replace(/[^a-z0-9-]/gi, ''));
}

export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
export const symbolUrl = (game: string, symbol: string) => svgUrl(symbolSvg(game, symbol));
export const symbolIds = (game: string) => Object.keys(ART[game] ?? {});
