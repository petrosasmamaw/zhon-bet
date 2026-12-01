import React, { useEffect, useState } from 'react';
import { ChevronUp, ChevronDown, SkipForward } from 'lucide-react';
import { BombArt, CardBack, GemArt, SkullArt, SuitIcon } from './art.js';
import { audio } from '../../utils/audio.js';
import { useWallet } from '../../context/WalletContext.js';
import {
  BetInput, FairnessLine, GameLayout, Label, PlayButton, ResultBanner, Segmented, Stat,
  money, useOriginal, type Fairness
} from './shared.js';

interface BaseSession { id: string; stake: number; multiplier: number; steps: number; payout: number; serverSeedHash: string; serverSeed?: string; clientSeed: string; nonce: number }
interface ActionResponse<S> { status: 'active' | 'lost' | 'cashed'; balance?: number; payout?: number; session: S }

/** Shared lifecycle for start → actions → cashout games, incl. resuming an unfinished round. */
function useStepGame<S extends BaseSession>(game: string) {
  const g = useOriginal(game);
  const { token } = useWallet();
  const [session, setSession] = useState<S | null>(null);
  const [status, setStatus] = useState<'idle' | 'active' | 'lost' | 'cashed'>('idle');
  const [last, setLast] = useState<{ multiplier: number; payout: number } | null>(null);

  useEffect(() => {
    if (!token) return;
    g.request<{ session: S | null }>('active', undefined, 'GET').then(d => {
      if (d?.session) { setSession(d.session); setStatus('active'); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fairness: Fairness | null = session && { serverSeedHash: session.serverSeedHash, serverSeed: session.serverSeed, clientSeed: session.clientSeed, nonce: session.nonce };

  const start = async (betAmount: number, params: Record<string, unknown>) => {
    g.setBusy(true); setLast(null);
    audio.playBet();
    const d = await g.request<{ balance: number; session: S }>('start', { betAmount, params });
    if (d) { g.hold(d.balance, 0); setSession(d.session); setStatus('active'); }
    g.setBusy(false);
  };

  const finish = (d: ActionResponse<S>) => {
    setSession(d.session);
    setStatus(d.status);
    if (d.status === 'lost') {
      audio.playChickenZap();
      if (d.balance !== undefined) g.hold(d.balance, 0);
      g.reveal(0, 0, d.session.stake);
    } else if (d.status === 'cashed') {
      g.hold(d.balance!, d.payout!);
      setLast({ multiplier: d.session.multiplier, payout: d.payout! });
      g.reveal(d.payout!, d.session.multiplier, d.session.stake);
    }
  };

  const act = async (body: Record<string, unknown>) => {
    if (g.busy) return;
    g.setBusy(true);
    const d = await g.request<ActionResponse<S>>('action', body);
    if (d) {
      if (d.status === 'active') { setSession(d.session); audio.playChickenStep(d.session.steps); } else finish(d);
    }
    g.setBusy(false);
  };

  const cashout = async () => {
    g.setBusy(true);
    const d = await g.request<ActionResponse<S>>('cashout');
    if (d) finish(d);
    g.setBusy(false);
  };

  return { g, session, status, last, fairness, start, act, cashout, active: status === 'active' };
}

const CashoutButton: React.FC<{ s: BaseSession | null; onClick: () => void; busy: boolean }> = ({ s, onClick, busy }) => (
  <PlayButton variant="win" onClick={onClick} disabled={busy || !s || s.steps === 0}>
    {s && s.steps > 0 ? `Cash Out ${money(s.payout)}` : 'Make a pick to cash out'}
  </PlayButton>
);

// ==========================================
// MINES — 5×5 grid, avoid the mines
// ==========================================
interface MinesSession extends BaseSession { mineCount: number; revealed: number[]; nextMultiplier: number; mines?: number[] }

export const MinesGame: React.FC = () => {
  const { g, session: s, status, last, fairness, start, act, cashout, active } = useStepGame<MinesSession>('mines');
  const [bet, setBet] = useState(1);
  const [mines, setMines] = useState(3);
  const ended = status === 'lost' || status === 'cashed';

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={active || g.busy} />
      <div>
        <Label>Mines</Label>
        <Segmented value={mines} onChange={setMines} disabled={active || g.busy} cols={5} options={[1, 3, 5, 10, 24].map(v => ({ value: v, label: v }))} />
        <input type="range" min={1} max={24} value={mines} disabled={active || g.busy} onChange={e => setMines(Number(e.target.value))} aria-label="Mines count" className="og-range mt-3 w-full h-2 appearance-none rounded-full bg-ink-950" />
        <div className="mt-1 flex justify-between text-[11px] font-bold text-ink-400"><span>{mines} mines</span><span>{25 - mines} gems</span></div>
      </div>
      {active && s ? (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <Stat label="Multiplier" value={`${s.multiplier.toFixed(2)}x`} accent />
            <Stat label="Next tile" value={`${s.nextMultiplier.toFixed(2)}x`} />
          </div>
          <CashoutButton s={s} onClick={cashout} busy={g.busy} />
        </>
      ) : (
        <PlayButton onClick={() => start(bet, { mines })} disabled={g.busy || bet > g.balance}>{g.busy ? 'Starting…' : 'Start Game'}</PlayButton>
      )}
      <FairnessLine fairness={ended ? fairness : null} />
    </>}>
      <ResultBanner result={status === 'cashed' ? last : null} />
      <div className="flex-1 grid place-items-center p-4 sm:p-8">
        <div key={status === 'lost' ? `lost-${s?.id}` : 'grid'} className={`grid grid-cols-5 gap-2 sm:gap-3 w-full max-w-[460px] ${status === 'lost' ? 'og-shake' : ''}`}>
          {Array.from({ length: 25 }, (_, i) => {
            const open = s?.revealed.includes(i);
            const mine = s?.mines?.includes(i);
            const showMine = ended && mine;
            const showGem = open && !mine || (ended && !mine && s?.mines);
            const dim = ended && !open;
            const hitMine = open && mine;
            return (
              <button
                key={i} onClick={() => act({ tile: i })} disabled={!active || open || g.busy} aria-label={`Tile ${i + 1}`}
                className={`relative aspect-square rounded-xl grid place-items-center ${
                  hitMine ? 'og-tile-open bg-gradient-to-b from-red-500 to-red-800 ring-2 ring-red-300/60'
                    : open ? 'og-tile-open ring-1 ring-emerald-400/30'
                      : ended ? 'og-tile-open'
                        : `og-tile ${active ? 'cursor-pointer' : 'opacity-80'}`
                } ${dim ? 'opacity-45 saturate-50' : ''}`}
              >
                {hitMine && <span className="absolute inset-0 rounded-xl ring-4 ring-orange-400 animate-[og-boom_.6s_ease-out_forwards]" />}
                {showMine
                  ? <BombArt lit={!!hitMine} className={`w-[64%] h-[64%] ${hitMine ? 'animate-[og-pop_.35s_ease-out]' : ''}`} />
                  : showGem ? <GemArt sparkle={!!open} className={`w-[62%] h-[62%] ${open ? 'animate-[og-pop_.3s_ease-out] drop-shadow-[0_0_10px_rgba(52,211,153,.55)]' : ''}`} /> : null}
              </button>
            );
          })}
        </div>
      </div>
      {status === 'lost' && <p className="pb-4 text-center text-sm font-bold text-red-400">Boom! You hit a mine.</p>}
    </GameLayout>
  );
};

// ==========================================
// TOWER — climb 9 floors, pick a safe tile per floor
// ==========================================
interface TowerSession extends BaseSession { difficulty: string; cols: number; levels: number; picks: number[]; layout: number[][]; nextMultiplier: number | null }
const TOWER_DIFFS: Record<string, { cols: number; bad: number }> = { easy: { cols: 4, bad: 1 }, medium: { cols: 3, bad: 1 }, hard: { cols: 2, bad: 1 }, expert: { cols: 3, bad: 2 } };
const towerMult = (d: string, level: number) => {
  const c = TOWER_DIFFS[d];
  return Math.round(0.99 * (c.cols / (c.cols - c.bad)) ** level * 100) / 100;
};

export const TowerGame: React.FC = () => {
  const { g, session: s, status, last, fairness, start, act, cashout, active } = useStepGame<TowerSession>('tower');
  const [bet, setBet] = useState(1);
  const [diff, setDiff] = useState('medium');
  const ended = status === 'lost' || status === 'cashed';
  const d = s?.difficulty ?? diff;
  const cols = TOWER_DIFFS[d].cols;
  const levels = 9;

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={active || g.busy} />
      <div>
        <Label>Difficulty</Label>
        <Segmented value={diff} onChange={setDiff} disabled={active || g.busy} cols={2} options={Object.keys(TOWER_DIFFS).map(v => ({ value: v, label: v }))} />
      </div>
      {active && s ? (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <Stat label="Floor" value={`${s.steps} / ${levels}`} />
            <Stat label="Multiplier" value={`${s.multiplier.toFixed(2)}x`} accent />
          </div>
          <CashoutButton s={s} onClick={cashout} busy={g.busy} />
        </>
      ) : (
        <>
          <Stat label="Top floor pays" value={`${towerMult(diff, levels).toLocaleString()}x`} accent />
          <PlayButton onClick={() => start(bet, { difficulty: diff })} disabled={g.busy || bet > g.balance}>{g.busy ? 'Starting…' : 'Start Climb'}</PlayButton>
        </>
      )}
      <FairnessLine fairness={ended ? fairness : null} />
    </>}>
      <ResultBanner result={status === 'cashed' ? last : null} />
      <div className="flex-1 grid place-items-center p-4">
        <div className="w-full max-w-[520px] flex flex-col-reverse gap-1.5 rounded-2xl bg-gradient-to-b from-indigo-950/70 via-ink-900 to-ink-950 p-3 ring-1 ring-white/5 shadow-[inset_0_2px_12px_rgba(0,0,0,.5)]">
          {Array.from({ length: levels }, (_, lvl) => {
            const current = active && s?.steps === lvl;
            const cleared = s ? lvl < s.steps : false;
            const picked = s?.picks[lvl];
            const bad = s?.layout[lvl];
            return (
              <div key={lvl} className={`flex items-center gap-2 rounded-lg p-1 transition-colors ${current ? 'bg-brand/15 ring-1 ring-brand/50' : ''}`}>
                <span className={`w-16 shrink-0 text-right text-xs font-black tabular-nums ${cleared ? 'text-win' : current ? 'text-brand' : 'text-ink-400'}`}>{towerMult(d, lvl + 1)}x</span>
                <div className="flex-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
                  {Array.from({ length: cols }, (_, c) => {
                    const isBad = bad?.includes(c);
                    const isPick = picked === c;
                    const known = bad !== undefined;
                    return (
                      <button
                        key={c} onClick={() => act({ col: c })} disabled={!current || g.busy}
                        className={`h-9 sm:h-11 rounded-lg grid place-items-center ${
                          known && isPick && isBad ? 'og-tile-open bg-gradient-to-b from-red-500 to-red-800 og-shake'
                            : known && isPick ? 'og-tile-open bg-gradient-to-b from-emerald-500/40 to-emerald-900/40 ring-1 ring-emerald-400/50'
                              : known && isBad ? 'og-tile-open opacity-60'
                                : known ? 'og-tile-open opacity-80'
                                  : current ? 'og-tile cursor-pointer ring-1 ring-brand/40' : 'og-tile opacity-60'
                        }`}
                      >
                        {known && isBad ? <SkullArt className={`h-[78%] w-auto ${isPick ? 'animate-[og-pop_.35s_ease-out]' : 'opacity-70'}`} /> : known && isPick ? <GemArt tone="blue" className="h-[80%] w-auto animate-[og-pop_.3s_ease-out]" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {status === 'lost' && <p className="pb-4 text-center text-sm font-bold text-red-400">The floor gave way — try again!</p>}
    </GameLayout>
  );
};

// ==========================================
// HI-LO — guess if the next card is higher or lower
// ==========================================
interface Card { rank: number; label: string; suit: 'spades' | 'hearts' | 'diamonds' | 'clubs' }
interface HiloSession extends BaseSession {
  card: Card;
  history: { card: Card; guess?: 'higher' | 'lower' | 'skip'; multiplier: number }[];
  higher: { chance: number; multiplier: number };
  lower: { chance: number; multiplier: number };
}
const PlayingCard: React.FC<{ card: Card; size?: 'lg' | 'sm'; flipKey?: string }> = ({ card, size = 'lg', flipKey }) => {
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  const lg = size === 'lg';
  const corner = (flip?: boolean) => (
    <div className={`absolute flex flex-col items-center leading-none ${lg ? (flip ? 'bottom-2.5 right-3 rotate-180' : 'top-2.5 left-3') : 'top-1 left-1.5'}`}>
      <span className={`${lg ? 'text-3xl' : 'text-sm'} font-black tracking-tight`}>{card.label}</span>
      <SuitIcon suit={card.suit} className={lg ? 'w-5 h-5 mt-1' : 'w-3 h-3 mt-0.5'} />
    </div>
  );
  return (
    <div key={flipKey} className={`relative shrink-0 overflow-hidden bg-gradient-to-br from-white via-white to-slate-200 ring-1 ring-black/10 ${lg ? 'w-36 h-52 sm:w-40 sm:h-56 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,.55),inset_0_0_0_6px_#fff,inset_0_0_0_7px_rgba(0,0,0,.06)] animate-[og-flip_.45s_cubic-bezier(.34,1.56,.64,1)]' : 'w-11 h-16 rounded-md shadow-[0_4px_10px_rgba(0,0,0,.4)]'} ${red ? 'text-red-600' : 'text-ink-950'}`}>
      {corner()}
      {lg && corner(true)}
      {lg && <SuitIcon suit={card.suit} className="absolute inset-0 m-auto w-20 h-20 drop-shadow-[0_3px_2px_rgba(0,0,0,.18)]" />}
      {lg && <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/60 via-transparent to-transparent" />}
    </div>
  );
};

export const HiloGame: React.FC = () => {
  const { g, session: s, status, last, fairness, start, act, cashout, active } = useStepGame<HiloSession>('hilo');
  const [bet, setBet] = useState(1);
  const ended = status === 'lost' || status === 'cashed';

  const guessBtn = (guess: 'higher' | 'lower') => {
    const o = s?.[guess];
    const Icon = guess === 'higher' ? ChevronUp : ChevronDown;
    const off = !active || g.busy || !o || o.multiplier <= 0;
    return (
      <button
        onClick={() => act({ guess })} disabled={off}
        className={`og-btn flex-1 rounded-xl px-3 py-3 text-left disabled:opacity-40 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_4px_0_rgba(0,0,0,.35)] ${guess === 'higher' ? 'bg-gradient-to-b from-emerald-500 to-emerald-700' : 'bg-gradient-to-b from-rose-500 to-rose-700'}`}
      >
        <div className="flex items-center gap-1.5 text-sm font-extrabold text-white"><Icon className="w-5 h-5" strokeWidth={3} />{guess === 'higher' ? 'Higher or same' : 'Lower or same'}</div>
        <div className="mt-1 text-xs font-bold text-white/80 tabular-nums">{o && o.multiplier > 0 ? `${o.multiplier.toFixed(2)}x · ${(o.chance * 100).toFixed(1)}%` : '—'}</div>
      </button>
    );
  };

  return (
    <GameLayout controls={<>
      <BetInput value={bet} onChange={setBet} disabled={active || g.busy} />
      {active && s ? (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <Stat label="Multiplier" value={`${s.multiplier.toFixed(2)}x`} accent />
            <Stat label="Payout" value={money(s.payout)} />
          </div>
          <CashoutButton s={s} onClick={cashout} busy={g.busy} />
        </>
      ) : (
        <PlayButton onClick={() => start(bet, {})} disabled={g.busy || bet > g.balance}>{g.busy ? 'Dealing…' : 'Deal Card'}</PlayButton>
      )}
      <p className="text-[11px] text-ink-400">Ace is low, King is high. Skip a card for free if you don't like the odds.</p>
      <FairnessLine fairness={ended ? fairness : null} />
    </>}>
      <ResultBanner result={status === 'cashed' ? last : null} />
      <div className="flex-1 flex flex-col items-center justify-center gap-6 p-4 bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,.14),transparent_65%)]">
        <div className="flex items-center gap-6 sm:gap-10">
          {/* deck stack */}
          <div className="relative hidden sm:block w-24 h-36">
            {[3, 2, 1, 0].map(k => (
              <CardBack key={k} className="absolute inset-0 w-full h-full rounded-xl shadow-[0_6px_14px_rgba(0,0,0,.45)]" style={{ transform: `translate(${-k * 2}px, ${-k * 2}px)` }} />
            ))}
          </div>
          <div key={status === 'lost' ? 'lost' : 'card'} className={status === 'lost' ? 'og-shake' : ''}>
            {s ? <PlayingCard card={s.card} flipKey={`${s.history.length}`} /> : (
              <CardBack className="w-36 h-52 sm:w-40 sm:h-56 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,.55)] animate-[og-float_3s_ease-in-out_infinite]" />
            )}
          </div>
        </div>
        <div className="flex gap-2 w-full max-w-md">
          {guessBtn('higher')}
          {guessBtn('lower')}
        </div>
        <button onClick={() => act({ guess: 'skip' })} disabled={!active || g.busy} className="flex items-center gap-1.5 rounded-full bg-ink-700 hover:bg-ink-600 px-4 py-2 text-xs font-bold text-ink-300 hover:text-white disabled:opacity-40">
          <SkipForward className="w-3.5 h-3.5" /> Skip card
        </button>
        {status === 'lost' && <p className="text-sm font-bold text-red-400">Wrong call — the round is over.</p>}
      </div>
      {s && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar px-4 pb-4">
          {s.history.map((h, i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              <PlayingCard card={h.card} size="sm" />
              <span className={`text-[10px] font-bold tabular-nums ${h.guess === 'skip' ? 'text-ink-400' : h.multiplier > 0 ? 'text-win' : i === 0 ? 'text-ink-400' : 'text-red-400'}`}>
                {i === 0 ? 'Start' : h.guess === 'skip' ? 'Skip' : `${h.multiplier.toFixed(2)}x`}
              </span>
            </div>
          ))}
        </div>
      )}
    </GameLayout>
  );
};
