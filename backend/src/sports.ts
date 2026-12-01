import crypto from 'crypto';
import type express from 'express';
import type {
  User,
  WalletTransaction,
  FootballLeague,
  FootballMatch,
  Market,
  MatchStatus,
  SportsBet,
  SportsBetSelection,
  SelectionResult
} from './types.js';

// ==========================================
// FOOTBALL SPORTSBOOK
// Fixtures/results: football-data.org v4 (free plan, token in backend/.env only).
// The client throttles itself from the X-Requests-Available-Minute and
// X-RequestCounter-Reset response headers.
// Odds: generated server-side from a Poisson goal model (the free plan has no odds)
// and always recomputed on the server when a bet is placed — client odds are never trusted.
// ==========================================

const API_BASE = (process.env.FOOTBALL_DATA_API_BASE || 'https://api.football-data.org/v4').replace(/\/+$/, '');
const API_KEY = process.env.FOOTBALL_DATA_API_KEY || '';
const IDLE_REFRESH_MS = (Number(process.env.SPORTS_REFRESH_MINUTES) || 5) * 60_000;
const LIVE_REFRESH_MS = 60_000;
const COMPETITIONS_REFRESH_MS = 12 * 3_600_000;
const BOOK_MARGIN = 1.06;
const WIDE_MARGIN = 1.12; // markets with many outcomes
const MIN_PROB = 0.003;
const MAX_ODDS = 250;
const MIN_STAKE = 0.1;
const MAX_STAKE = 10_000;
const MAX_MULTI_LEGS = 12;

// ---------- football-data.org shapes ----------

interface ApiPair { home: number | null; away: number | null }
interface ApiTeam { id: number | null; name: string | null; shortName?: string | null; tla?: string | null; crest?: string | null }
interface ApiArea { name: string; code: string; flag?: string | null }
interface ApiMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  stage?: string | null;
  group?: string | null;
  area?: ApiArea;
  competition: { id: number; name: string; code: string; emblem?: string | null };
  season?: { startDate?: string; endDate?: string };
  homeTeam: ApiTeam;
  awayTeam: ApiTeam;
  score: { winner?: string | null; duration?: string; fullTime: ApiPair; halfTime: ApiPair; regularTime?: ApiPair };
}
interface ApiCompetition { id: number; name: string; code: string; emblem?: string | null; area: ApiArea }

export interface SportsDeps {
  authenticateUser: express.RequestHandler;
  withUserLock: <T>(userId: string, task: (user: User) => Promise<T> | T) => Promise<T>;
  ledger: WalletTransaction[];
}

/** Internal match record (markets are derived on demand). */
type StoredMatch = Omit<FootballMatch, 'markets' | 'bettable' | 'marketCount'> & {
  /** 90-minute score used for settlement (excludes extra time / penalties). */
  regHome: number | null;
  regAway: number | null;
};

const leagues = new Map<string, Omit<FootballLeague, 'matchCount'>>(); // by competition code
const matchCache = new Map<string, StoredMatch>();
let currentIds = new Set<string>();
export const bets: SportsBet[] = [];
let lastUpdated = 0;
let lastError: string | null = null;
let competitionsAt = 0;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Throttled API client ----------

let requestsLeft = 10;
let resetAt = 0;
let queue: Promise<unknown> = Promise.resolve();

const headerNum = (res: Response, name: string) => {
  const v = res.headers.get(name);
  return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
};

async function rawGet<T>(path: string, attempt = 1): Promise<T> {
  if (!API_KEY) throw new Error('FOOTBALL_DATA_API_KEY is not set in backend/.env');
  // Out of quota for this minute → wait for the counter to reset
  if (requestsLeft <= 0 && Date.now() < resetAt) await sleep(resetAt - Date.now() + 300);

  const res = await fetch(`${API_BASE}${path}`, { headers: { 'X-Auth-Token': API_KEY } });
  const left = headerNum(res, 'x-requests-available-minute');
  const reset = headerNum(res, 'x-requestcounter-reset');
  if (left !== null) requestsLeft = left;
  if (reset !== null) resetAt = Date.now() + reset * 1000;

  if (res.status === 429 && attempt < 4) {
    const wait = reset && reset > 0 ? reset * 1000 + 500 : 61_000;
    requestsLeft = 0;
    resetAt = Date.now() + wait;
    console.warn(`[Sports] rate limited, waiting ${Math.round(wait / 1000)}s`);
    await sleep(wait);
    return rawGet(path, attempt + 1);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`football-data ${res.status}: ${text.slice(0, 80)}`);
  }
  return res.json() as Promise<T>;
}

/** Requests run one at a time so the header-based throttle stays accurate. */
function apiGet<T>(path: string): Promise<T> {
  const run = queue.then(() => rawGet<T>(path));
  queue = run.catch(() => undefined);
  return run;
}

// ---------- Odds model ----------
// Each half is modelled with independent Poisson goals per team. Every selection
// carries a test() on the final score, used both to price it and to settle it.

interface Score { h: number; a: number; h1: number; a1: number; h2: number; a2: number }
type Outcome = boolean | null; // null → void (stake returned)
interface SelDef { key: string; name: string; test: (s: Score) => Outcome }
interface MarketDef { key: string; name: string; group: string; halves?: boolean; wide?: boolean; sels: SelDef[] }

const MAXG = 6;
const CELLS: Score[] = [];
for (let h1 = 0; h1 <= MAXG; h1++) for (let a1 = 0; a1 <= MAXG; a1++)
  for (let h2 = 0; h2 <= MAXG; h2++) for (let a2 = 0; a2 <= MAXG; a2++)
    CELLS.push({ h1, a1, h2, a2, h: h1 + h2, a: a1 + a2 });

function seededFloats(seed: string, count: number): number[] {
  const hash = crypto.createHash('sha256').update(seed).digest();
  return Array.from({ length: count }, (_, i) => hash.readUInt32BE(i * 4) / 0xffffffff);
}

function poisson(l: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-l);
  for (let k = 0; k <= MAXG; k++) { out.push(p); p = (p * l) / (k + 1); }
  return out;
}

const res3 = (h: number, a: number) => (h > a ? '1' : h < a ? '2' : 'X');
const lineKey = (l: number) => String(l).replace('.', '').replace('-', 'm');
const fmtLine = (l: number) => (l > 0 ? `+${l}` : `${l}`);
const yesNo = (key: string, name: string, test: (s: Score) => boolean, group: string, halves = false): MarketDef => ({
  key, name, group, halves,
  sels: [{ key: 'yes', name: 'Yes', test }, { key: 'no', name: 'No', test: s => !test(s) }]
});
const overUnder = (key: string, name: string, line: number, value: (s: Score) => number, group: string, halves = false): MarketDef => ({
  key, name, group, halves,
  sels: [
    { key: 'over', name: `Over ${line}`, test: s => value(s) > line },
    { key: 'under', name: `Under ${line}`, test: s => value(s) < line }
  ]
});

function marketDefs(home: string, away: string): MarketDef[] {
  const R = { '1': home, X: 'Draw', '2': away } as const;
  const defs: MarketDef[] = [];
  const total = (s: Score) => s.h + s.a;

  // --- Main ---
  defs.push({
    key: '1x2', name: 'Match Result', group: 'main',
    sels: (['1', 'X', '2'] as const).map(r => ({ key: r === '1' ? 'home' : r === 'X' ? 'draw' : 'away', name: R[r], test: (s: Score) => res3(s.h, s.a) === r }))
  });
  defs.push({
    key: 'dc', name: 'Double Chance', group: 'main',
    sels: [
      { key: '1x', name: `${home} or Draw`, test: s => s.h >= s.a },
      { key: '12', name: `${home} or ${away}`, test: s => s.h !== s.a },
      { key: 'x2', name: `Draw or ${away}`, test: s => s.h <= s.a }
    ]
  });
  defs.push({
    key: 'dnb', name: 'Draw No Bet', group: 'main',
    sels: [
      { key: 'home', name: home, test: s => (s.h === s.a ? null : s.h > s.a) },
      { key: 'away', name: away, test: s => (s.h === s.a ? null : s.a > s.h) }
    ]
  });
  defs.push(overUnder('ou25', 'Total Goals 2.5', 2.5, total, 'main'));
  defs.push(yesNo('btts', 'Both Teams To Score', s => s.h > 0 && s.a > 0, 'main'));

  // --- Goals ---
  for (const l of [0.5, 1.5, 3.5, 4.5, 5.5]) defs.push(overUnder(`ou${lineKey(l)}`, `Total Goals ${l}`, l, total, 'goals'));
  for (const l of [0.5, 1.5, 2.5]) defs.push(overUnder(`hou${lineKey(l)}`, `${home} Total ${l}`, l, s => s.h, 'goals'));
  for (const l of [0.5, 1.5, 2.5]) defs.push(overUnder(`aou${lineKey(l)}`, `${away} Total ${l}`, l, s => s.a, 'goals'));
  defs.push({
    key: 'tg', name: 'Exact Total Goals', group: 'goals', wide: true,
    sels: [0, 1, 2, 3, 4, 5].map(n => ({ key: String(n), name: String(n), test: (s: Score) => total(s) === n }))
      .concat([{ key: '6+', name: '6+', test: (s: Score) => total(s) >= 6 }])
  });
  defs.push({
    key: 'oe', name: 'Total Goals Odd/Even', group: 'goals',
    sels: [{ key: 'odd', name: 'Odd', test: s => total(s) % 2 === 1 }, { key: 'even', name: 'Even', test: s => total(s) % 2 === 0 }]
  });
  defs.push(yesNo('hts', `${home} To Score`, s => s.h > 0, 'goals'));
  defs.push(yesNo('ats', `${away} To Score`, s => s.a > 0, 'goals'));

  // --- Handicap ---
  for (const l of [-2.5, -1.5, 1.5, 2.5]) {
    defs.push({
      key: `ah${lineKey(l)}`, name: `Handicap ${home} ${fmtLine(l)}`, group: 'handicap',
      sels: [
        { key: 'home', name: `${home} ${fmtLine(l)}`, test: s => s.h + l > s.a },
        { key: 'away', name: `${away} ${fmtLine(-l)}`, test: s => s.h + l < s.a }
      ]
    });
  }
  for (const l of [-2, -1, 1, 2]) {
    defs.push({
      key: `eh${lineKey(l)}`, name: `3-Way Handicap ${home} ${fmtLine(l)}`, group: 'handicap',
      sels: [
        { key: 'home', name: `${home} ${fmtLine(l)}`, test: s => s.h + l > s.a },
        { key: 'draw', name: `Draw ${fmtLine(l)}`, test: s => s.h + l === s.a },
        { key: 'away', name: `${away} ${fmtLine(-l)}`, test: s => s.h + l < s.a }
      ]
    });
  }

  // --- Score ---
  const cs: SelDef[] = [];
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) cs.push({ key: `${i}-${j}`, name: `${i}-${j}`, test: s => s.h === i && s.a === j });
  cs.push(
    { key: 'oh', name: `Other ${home} win`, test: s => s.h > s.a && s.h > 4 },
    { key: 'od', name: 'Other draw', test: s => s.h === s.a && s.h > 4 },
    { key: 'oa', name: `Other ${away} win`, test: s => s.a > s.h && s.a > 4 }
  );
  defs.push({ key: 'cs', name: 'Correct Score', group: 'score', wide: true, sels: cs });
  defs.push({
    key: 'wm', name: 'Winning Margin', group: 'score', wide: true,
    sels: [
      { key: 'h1', name: `${home} by 1`, test: s => s.h - s.a === 1 },
      { key: 'h2', name: `${home} by 2`, test: s => s.h - s.a === 2 },
      { key: 'h3', name: `${home} by 3+`, test: s => s.h - s.a >= 3 },
      { key: 'x', name: 'Draw', test: s => s.h === s.a },
      { key: 'a1', name: `${away} by 1`, test: s => s.a - s.h === 1 },
      { key: 'a2', name: `${away} by 2`, test: s => s.a - s.h === 2 },
      { key: 'a3', name: `${away} by 3+`, test: s => s.a - s.h >= 3 }
    ]
  });
  defs.push(yesNo('hwtn', `${home} Win To Nil`, s => s.h > 0 && s.a === 0, 'score'));
  defs.push(yesNo('awtn', `${away} Win To Nil`, s => s.a > 0 && s.h === 0, 'score'));
  defs.push(yesNo('hcs', `${home} Clean Sheet`, s => s.a === 0, 'score'));
  defs.push(yesNo('acs', `${away} Clean Sheet`, s => s.h === 0, 'score'));

  // --- Halves ---
  const resultMarket = (key: string, name: string, f: (s: Score) => [number, number]): MarketDef => ({
    key, name, group: 'halves', halves: true,
    sels: (['1', 'X', '2'] as const).map(r => ({ key: r === '1' ? 'home' : r === 'X' ? 'draw' : 'away', name: R[r], test: (s: Score) => res3(...f(s)) === r }))
  });
  defs.push(resultMarket('ht1x2', 'Half-time Result', s => [s.h1, s.a1]));
  defs.push(resultMarket('sh1x2', '2nd Half Result', s => [s.h2, s.a2]));
  const htft: SelDef[] = [];
  for (const a of ['1', 'X', '2'] as const) for (const b of ['1', 'X', '2'] as const) {
    htft.push({ key: `${a}${b}`.toLowerCase(), name: `${R[a]} / ${R[b]}`, test: s => res3(s.h1, s.a1) === a && res3(s.h, s.a) === b });
  }
  defs.push({ key: 'htft', name: 'Half-time / Full-time', group: 'halves', halves: true, wide: true, sels: htft });
  for (const l of [0.5, 1.5, 2.5]) defs.push(overUnder(`h1ou${lineKey(l)}`, `1st Half Total ${l}`, l, s => s.h1 + s.a1, 'halves', true));
  for (const l of [0.5, 1.5, 2.5]) defs.push(overUnder(`h2ou${lineKey(l)}`, `2nd Half Total ${l}`, l, s => s.h2 + s.a2, 'halves', true));
  defs.push(yesNo('h1btts', '1st Half Both Teams To Score', s => s.h1 > 0 && s.a1 > 0, 'halves', true));
  defs.push({
    key: 'hsh', name: 'Highest Scoring Half', group: 'halves', halves: true,
    sels: [
      { key: '1st', name: '1st Half', test: s => s.h1 + s.a1 > s.h2 + s.a2 },
      { key: '2nd', name: '2nd Half', test: s => s.h2 + s.a2 > s.h1 + s.a1 },
      { key: 'eq', name: 'Equal', test: s => s.h1 + s.a1 === s.h2 + s.a2 }
    ]
  });
  defs.push(yesNo('hsbh', `${home} To Score In Both Halves`, s => s.h1 > 0 && s.h2 > 0, 'halves', true));
  defs.push(yesNo('asbh', `${away} To Score In Both Halves`, s => s.a1 > 0 && s.a2 > 0, 'halves', true));

  // --- Combos ---
  const combo = (key: string, name: string, legs: [string, string, (s: Score) => boolean][], extra: [string, string, (s: Score) => boolean][]): MarketDef => ({
    key, name, group: 'combos', wide: true,
    sels: legs.flatMap(([k1, n1, t1]) => extra.map(([k2, n2, t2]) => ({ key: `${k1}_${k2}`, name: `${n1} & ${n2}`, test: (s: Score) => t1(s) && t2(s) })))
  });
  const RES: [string, string, (s: Score) => boolean][] = [
    ['home', home, s => s.h > s.a], ['draw', 'Draw', s => s.h === s.a], ['away', away, s => s.a > s.h]
  ];
  const DC: [string, string, (s: Score) => boolean][] = [
    ['1x', `${home} or Draw`, s => s.h >= s.a], ['x2', `Draw or ${away}`, s => s.a >= s.h], ['12', `${home} or ${away}`, s => s.h !== s.a]
  ];
  const BTTS: [string, string, (s: Score) => boolean][] = [['yes', 'BTTS Yes', s => s.h > 0 && s.a > 0], ['no', 'BTTS No', s => !(s.h > 0 && s.a > 0)]];
  const OU: [string, string, (s: Score) => boolean][] = [['over', 'Over 2.5', s => total(s) > 2.5], ['under', 'Under 2.5', s => total(s) < 2.5]];
  defs.push(combo('rbtts', 'Result & Both Teams To Score', RES, BTTS));
  defs.push(combo('rou25', 'Result & Total 2.5', RES, OU));
  defs.push(combo('dcou25', 'Double Chance & Total 2.5', DC, OU));
  defs.push(combo('bttsou25', 'Both Teams To Score & Total 2.5', BTTS, OU));

  return defs;
}

const marketCache = new Map<string, { sig: string; defs: MarketDef[]; markets: Market[] }>();

function priceMarkets(matchId: string, defs: MarketDef[]): Market[] {
  const [r1, r2, r3] = seededFloats(`odds:${matchId}`, 3);
  const diff = (r1 - 0.5) * 2.4 + 0.25; // strength gap + home advantage
  const share = 1 / (1 + Math.exp(-1.1 * diff));
  const expGoals = 2.2 + (r2 - 0.5) * 0.9 + Math.abs(diff) * 0.15;
  const firstHalf = 0.44 + (r3 - 0.5) * 0.04;
  const [ph1, pa1, ph2, pa2] = [
    poisson(expGoals * share * firstHalf), poisson(expGoals * (1 - share) * firstHalf),
    poisson(expGoals * share * (1 - firstHalf)), poisson(expGoals * (1 - share) * (1 - firstHalf))
  ];
  const w = CELLS.map(c => ph1[c.h1] * pa1[c.a1] * ph2[c.h2] * pa2[c.a2]);
  const norm = w.reduce((x, y) => x + y, 0);

  return defs.map(d => {
    const margin = d.wide ? WIDE_MARGIN : BOOK_MARGIN;
    const selections = d.sels.flatMap(sel => {
      let win = 0, voided = 0;
      for (let i = 0; i < CELLS.length; i++) {
        const o = sel.test(CELLS[i]);
        if (o === null) voided += w[i];
        else if (o) win += w[i];
      }
      const p = win / Math.max(1e-9, norm - voided);
      if (p < MIN_PROB || p > 0.995) return [];
      return [{ key: sel.key, name: sel.name, odds: Math.min(MAX_ODDS, Math.max(1.01, round2(1 / (p * margin)))) }];
    });
    return { key: d.key, name: d.name, group: d.group, selections };
  }).filter(m => m.selections.length >= 2);
}

function getMarkets(m: StoredMatch): { defs: MarketDef[]; markets: Market[] } {
  const sig = `${m.homeTeam}|${m.awayTeam}`;
  const hit = marketCache.get(m.id);
  if (hit && hit.sig === sig) return hit;
  const defs = marketDefs(m.homeTeam, m.awayTeam);
  const entry = { sig, defs, markets: priceMarkets(m.id, defs) };
  marketCache.set(m.id, entry);
  return entry;
}

// ---------- Mapping ----------

const STATUS: Record<string, MatchStatus> = {
  SCHEDULED: 'upcoming', TIMED: 'upcoming',
  IN_PLAY: 'live', PAUSED: 'live', LIVE: 'live', EXTRA_TIME: 'live', PENALTY_SHOOTOUT: 'live', SUSPENDED: 'live',
  FINISHED: 'finished', AWARDED: 'finished',
  POSTPONED: 'postponed', CANCELLED: 'postponed'
};

const pretty = (s: string) => s.toLowerCase().split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

function mapMatch(raw: ApiMatch): StoredMatch {
  const comp = raw.competition;
  const league = leagues.get(comp.code);
  if (!league) {
    leagues.set(comp.code, {
      id: comp.code, name: comp.name, country: raw.area?.name || '', flag: raw.area?.code || 'ball', badge: comp.emblem || undefined
    });
  }
  const status = STATUS[raw.status] ?? 'upcoming';
  const started = status === 'live' || status === 'finished';
  const ft = raw.score?.fullTime ?? { home: null, away: null };
  const ht = raw.score?.halfTime ?? { home: null, away: null };
  const reg = raw.score?.duration && raw.score.duration !== 'REGULAR' && raw.score.regularTime ? raw.score.regularTime : ft;
  const team = (t: ApiTeam) => t.shortName || t.name || 'TBD';
  const roundLabel = raw.matchday
    ? String(raw.matchday)
    : raw.stage && raw.stage !== 'REGULAR_SEASON' ? pretty(raw.stage) : undefined;

  return {
    id: String(raw.id),
    leagueId: comp.code,
    leagueName: league?.name || comp.name,
    leagueBadge: comp.emblem || undefined,
    country: league?.country || raw.area?.name || '',
    flag: league?.flag || raw.area?.code || 'ball',
    round: roundLabel,
    stage: raw.stage && raw.stage !== 'REGULAR_SEASON' ? pretty(raw.stage) : undefined,
    groupName: raw.group ? pretty(raw.group) : undefined,
    season: raw.season?.startDate?.slice(0, 4),
    homeTeam: team(raw.homeTeam),
    awayTeam: team(raw.awayTeam),
    homeBadge: raw.homeTeam.crest || undefined,
    awayBadge: raw.awayTeam.crest || undefined,
    kickoff: raw.utcDate,
    status,
    rawStatus: raw.status,
    homeScore: started ? ft.home : null,
    awayScore: started ? ft.away : null,
    htHomeScore: started ? ht.home : null,
    htAwayScore: started ? ht.away : null,
    regHome: reg.home,
    regAway: reg.away
  };
}

// ---------- Fetching ----------

const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

async function refreshCompetitions() {
  const data = await apiGet<{ competitions?: ApiCompetition[] }>('/competitions');
  for (const c of data.competitions || []) {
    leagues.set(c.code, { id: c.code, name: c.name, country: c.area?.name || '', flag: c.area?.code || 'ball', badge: c.emblem || undefined });
  }
  competitionsAt = Date.now();
  console.log(`[Sports] ${leagues.size} competitions available`);
}

async function refreshAll() {
  if (Date.now() - competitionsAt > COMPETITIONS_REFRESH_MS) {
    try { await refreshCompetitions(); } catch (err) { console.warn(`[Sports] competitions: ${(err as Error).message}`); }
  }

  // The API allows max 10 days per request: recent results + ~5 weeks of fixtures
  const seen = new Set<string>();
  for (const [from, to] of [[-3, 5], [6, 14], [15, 23], [24, 32]]) {
    const data = await apiGet<{ matches?: ApiMatch[] }>(`/matches?dateFrom=${isoDay(from)}&dateTo=${isoDay(to)}`);
    for (const raw of data.matches || []) {
      const m = mapMatch(raw);
      matchCache.set(m.id, m);
      seen.add(m.id);
    }
  }
  currentIds = seen;

  // Bets on matches outside the window: look them up directly until they finish
  const pendingIds = new Set(
    bets.filter(b => b.status === 'pending')
      .flatMap(b => b.selections.filter(s => s.result === 'pending').map(s => s.matchId))
  );
  for (const id of pendingIds) {
    if (seen.has(id)) continue;
    const m = matchCache.get(id);
    if (m && m.status === 'upcoming' && new Date(m.kickoff).getTime() > Date.now()) continue;
    try {
      matchCache.set(id, mapMatch(await apiGet<ApiMatch>(`/matches/${encodeURIComponent(id)}`)));
    } catch (err) {
      console.warn(`[Sports] lookup ${id}: ${(err as Error).message}`);
    }
  }

  // Drop matches nobody needs any more
  for (const id of matchCache.keys()) {
    if (!seen.has(id) && !pendingIds.has(id)) { matchCache.delete(id); marketCache.delete(id); }
  }

  lastUpdated = Date.now();
  lastError = null;
  console.log(`[Sports] fixtures refreshed: ${seen.size} matches, ${requestsLeft} requests left this minute`);
}

/** Poll every minute while anything is live or about to start, otherwise relax. */
function nextDelay(): number {
  if (!lastUpdated) return LIVE_REFRESH_MS;
  const now = Date.now();
  for (const id of currentIds) {
    const m = matchCache.get(id);
    if (!m) continue;
    if (m.status === 'live') return LIVE_REFRESH_MS;
    const t = new Date(m.kickoff).getTime();
    if (m.status === 'upcoming' && t - now < 10 * 60_000 && now - t < 3 * 3_600_000) return LIVE_REFRESH_MS;
  }
  return IDLE_REFRESH_MS;
}

// ---------- Settlement ----------

function evaluateSelection(sel: SportsBetSelection, m: StoredMatch): SelectionResult {
  if (m.status === 'postponed' || m.rawStatus === 'AWARDED') return 'void';
  if (m.status !== 'finished' || m.regHome === null || m.regAway === null) return 'pending';
  const def = getMarkets(m).defs.find(d => d.key === sel.marketKey);
  const s = def?.sels.find(x => x.key === sel.selectionKey);
  if (!def || !s) return 'void';

  let h1 = m.htHomeScore ?? null, a1 = m.htAwayScore ?? null;
  if (h1 === null || a1 === null || h1 > m.regHome || a1 > m.regAway) {
    if (def.halves) return 'void'; // half-time score unavailable
    h1 = 0; a1 = 0;
  }
  const outcome = s.test({ h: m.regHome, a: m.regAway, h1, a1, h2: m.regHome - h1, a2: m.regAway - a1 });
  return outcome === null ? 'void' : outcome ? 'won' : 'lost';
}

async function settleBets(deps: SportsDeps) {
  for (const bet of bets) {
    if (bet.status !== 'pending') continue;

    for (const sel of bet.selections) {
      if (sel.result !== 'pending') continue;
      const m = matchCache.get(sel.matchId);
      if (!m) continue;
      sel.result = evaluateSelection(sel, m);
      if (sel.result !== 'pending' && m.regHome !== null) sel.finalScore = `${m.regHome}-${m.regAway}`;
    }

    const results = bet.selections.map(s => s.result);
    if (results.includes('lost')) {
      bet.status = 'lost';
    } else if (results.includes('pending')) {
      continue;
    } else if (results.every(r => r === 'void')) {
      bet.status = 'void';
    } else {
      bet.status = 'won';
    }

    const effectiveOdds = bet.selections.filter(s => s.result === 'won').reduce((acc, s) => acc * s.odds, 1);
    bet.payout = bet.status === 'won' ? round2(bet.stake * effectiveOdds) : bet.status === 'void' ? bet.stake : 0;
    bet.settledAt = Date.now();

    if (bet.payout > 0) {
      try {
        await deps.withUserLock(bet.userId, (u) => {
          u.balance = round2(u.balance + bet.payout);
          deps.ledger.unshift({
            id: 'tx_' + crypto.randomBytes(8).toString('hex'),
            userId: u.id,
            type: 'payout',
            game: 'sports',
            amount: bet.payout,
            profit: round2(bet.payout - bet.stake),
            balanceAfter: u.balance,
            timestamp: Date.now(),
            details: bet.status === 'void' ? 'Sports bet refunded (void)' : `Sports ${bet.type} won @ ${round2(effectiveOdds)}`
          });
        });
      } catch (err) {
        console.warn(`[Sports] payout failed for ${bet.id}: ${(err as Error).message}`);
      }
    }
  }
}

/** Admin manual settlement (e.g. the API never reported the result). Pays through the wallet. */
export async function adminSettleBet(deps: SportsDeps, id: string, outcome: 'won' | 'lost' | 'void') {
  const bet = bets.find(b => b.id === id);
  if (!bet) throw new Error('Slip not found');
  if (bet.status !== 'pending') throw new Error('Slip already settled');
  bet.status = outcome;
  for (const sel of bet.selections) if (sel.result === 'pending') sel.result = outcome;
  bet.payout = outcome === 'won' ? round2(bet.potentialPayout) : outcome === 'void' ? bet.stake : 0;
  bet.settledAt = Date.now();
  if (bet.payout > 0) {
    await deps.withUserLock(bet.userId, (u) => {
      u.balance = round2(u.balance + bet.payout);
      deps.ledger.unshift({
        id: 'tx_' + crypto.randomBytes(8).toString('hex'), userId: u.id, type: 'payout', game: 'sports',
        amount: bet.payout, profit: round2(bet.payout - bet.stake), balanceAfter: u.balance, timestamp: Date.now(),
        details: outcome === 'void' ? 'Sports slip voided by admin (refund)' : 'Sports slip settled as won by admin'
      });
    });
  }
  return bet;
}

// ---------- Routes ----------

function toPublic(m: StoredMatch, full: boolean): FootballMatch {
  const { regHome: _rh, regAway: _ra, ...rest } = m;
  const { markets } = getMarkets(m);
  return {
    ...rest,
    bettable: m.status === 'upcoming' && new Date(m.kickoff).getTime() > Date.now(),
    marketCount: markets.length,
    // The list only needs 1X2; the match page gets every market
    markets: full ? markets : markets.filter(mk => mk.key === '1x2')
  };
}

export function registerSportsRoutes(app: express.Express, deps: SportsDeps) {
  const cycle = async () => {
    try {
      await refreshAll();
      await settleBets(deps);
    } catch (err) {
      lastError = (err as Error).message.slice(0, 120);
      console.warn(`[Sports] refresh failed: ${lastError}`);
    } finally {
      setTimeout(cycle, nextDelay());
    }
  };
  cycle();

  app.get('/api/sports/football/leagues', (_req, res) => {
    const counts = new Map<string, number>();
    for (const id of currentIds) {
      const m = matchCache.get(id);
      if (m) counts.set(m.leagueId, (counts.get(m.leagueId) || 0) + 1);
    }
    const list: FootballLeague[] = Array.from(leagues.values())
      .map(l => ({ ...l, matchCount: counts.get(l.id) || 0 }))
      .filter(l => l.matchCount > 0) // hide competitions with no fixtures right now (e.g. off-season tournaments)
      .sort((a, b) => b.matchCount - a.matchCount || a.name.localeCompare(b.name));
    res.json({ leagues: list });
  });

  app.get('/api/sports/football/matches', (req, res) => {
    const league = typeof req.query.league === 'string' ? req.query.league : '';
    const matches = Array.from(currentIds)
      .map(id => matchCache.get(id))
      .filter((m): m is StoredMatch => !!m && (!league || m.leagueId === league))
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
      .map(m => toPublic(m, false));
    res.json({
      matches,
      lastUpdated,
      loading: !lastUpdated && !lastError,
      error: matchCache.size === 0 ? lastError : null,
      source: 'football-data.org'
    });
  });

  app.get('/api/sports/football/matches/:id', (req, res) => {
    const m = matchCache.get(String(req.params.id));
    if (!m) return void res.status(404).json({ error: 'Match not found' });
    res.json({ match: toPublic(m, true) });
  });

  app.get('/api/sports/bets', deps.authenticateUser, (req, res) => {
    const user = (req as unknown as { user: User }).user;
    res.json({ bets: bets.filter(b => b.userId === user.id).slice(0, 50), balance: user.balance });
  });

  app.post('/api/sports/bet', deps.authenticateUser, async (req, res) => {
    const user = (req as unknown as { user: User }).user;
    const { type, stake, selections } = req.body as {
      type: 'single' | 'multi';
      stake: number;
      selections: { matchId: string; marketKey: string; selectionKey: string }[];
    };

    if (type !== 'single' && type !== 'multi') return void res.status(400).json({ error: 'Invalid bet type' });
    if (typeof stake !== 'number' || !isFinite(stake) || stake < MIN_STAKE || stake > MAX_STAKE) {
      return void res.status(400).json({ error: `Stake must be between ${MIN_STAKE} and ${MAX_STAKE}` });
    }
    if (!Array.isArray(selections) || selections.length === 0) return void res.status(400).json({ error: 'Bet slip is empty' });
    if (selections.length > MAX_MULTI_LEGS) return void res.status(400).json({ error: `Max ${MAX_MULTI_LEGS} selections` });

    // Resolve every selection against server data (server-side odds only)
    const resolved: SportsBetSelection[] = [];
    for (const s of selections) {
      const m = matchCache.get(String(s?.matchId));
      if (!m) return void res.status(400).json({ error: 'Match not found' });
      if (!(m.status === 'upcoming' && new Date(m.kickoff).getTime() > Date.now())) {
        return void res.status(400).json({ error: `Betting closed for ${m.homeTeam} vs ${m.awayTeam}` });
      }
      const market = getMarkets(m).markets.find(mk => mk.key === s.marketKey);
      const sel = market?.selections.find(x => x.key === s.selectionKey);
      if (!market || !sel) return void res.status(400).json({ error: 'Invalid selection' });
      resolved.push({
        matchId: m.id,
        matchName: `${m.homeTeam} vs ${m.awayTeam}`,
        leagueName: m.leagueName,
        kickoff: m.kickoff,
        marketKey: market.key,
        marketName: market.name,
        selectionKey: sel.key,
        selectionName: sel.name,
        odds: sel.odds,
        result: 'pending'
      });
    }

    // One selection per match (singles and multis), like real sportsbooks
    if (new Set(resolved.map(r => r.matchId)).size !== resolved.length) {
      return void res.status(400).json({ error: 'Only one selection per match is allowed' });
    }
    if (type === 'multi' && resolved.length < 2) return void res.status(400).json({ error: 'A multi needs at least 2 selections' });

    const newBets: SportsBet[] = type === 'multi'
      ? [makeBet(user.id, 'multi', stake, resolved)]
      : resolved.map(r => makeBet(user.id, 'single', stake, [r]));
    const totalStake = round2(stake * newBets.length);

    try {
      await deps.withUserLock(user.id, (u) => {
        if (u.balance < totalStake) throw new Error('Insufficient balance');
        for (const bet of newBets) {
          u.balance = round2(u.balance - bet.stake);
          deps.ledger.unshift({
            id: 'tx_' + crypto.randomBytes(8).toString('hex'),
            userId: u.id,
            type: 'bet',
            game: 'sports',
            amount: bet.stake,
            profit: -bet.stake,
            balanceAfter: u.balance,
            timestamp: Date.now(),
            details: bet.type === 'multi'
              ? `Sports multi (${bet.selections.length} legs) @ ${bet.totalOdds}`
              : `${bet.selections[0].matchName}: ${bet.selections[0].selectionName} @ ${bet.totalOdds}`
          });
        }
      });
    } catch (err) {
      return void res.status(400).json({ error: (err as Error).message });
    }

    bets.unshift(...newBets);
    res.json({ success: true, bets: newBets, balance: user.balance });
  });
}

function makeBet(userId: string, type: 'single' | 'multi', stake: number, selections: SportsBetSelection[]): SportsBet {
  const totalOdds = round2(selections.reduce((acc, s) => acc * s.odds, 1));
  return {
    id: 'sb_' + crypto.randomBytes(8).toString('hex'),
    userId,
    type,
    stake: round2(stake),
    totalOdds,
    potentialPayout: round2(stake * totalOdds),
    selections: selections.map(s => ({ ...s })),
    status: 'pending',
    payout: 0,
    placedAt: Date.now()
  };
}
