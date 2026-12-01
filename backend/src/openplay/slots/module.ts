// Slot service: one `spin` action for all nine slots. A paid spin is debit + outcome + credit in one atomic
// wallet transaction. Free spins (Arctic Aurora) are a server session: the next `spin` requests play them
// without a debit until none are left, and they survive refresh/restart.
import { OPENPLAY_GAMES, roundCapCents } from '../config.js';
import type { OpenPlayDb } from '../db.js';
import { OpenPlayError, fromCents } from '../money.js';
import { newId, randInt, type Rng } from '../rng.js';
import { SessionStore, limitsOf, stakeOf, type GameModule } from '../shared.js';
import type { OpenPlayWallet } from '../wallet.js';
import { buildSlot, publicSlot, spinSlot, winCents, type SlotGame, type SpinOutcome } from './engine.js';
import { SLOT_DEFS } from './games.js';

interface FreeSpins { stakeCents: number; left: number; total: number; multiplier: number; winCents: number }

const games = new Map<string, SlotGame>();
export function slotGame(id: string): SlotGame {
  let g = games.get(id);
  if (!g) {
    const def = SLOT_DEFS.find(d => d.id === id);
    if (!def) throw new Error(`Unknown slot ${id}`);
    g = buildSlot(def);
    games.set(id, g);
  }
  return g;
}

function rulesFor(g: SlotGame): string[] {
  const r = [
    g.mode === 'lines'
      ? `${g.reels}×3 reels, ${g.units} fixed lines. Your total bet is split evenly across the lines; wins pay line bet × the paytable value.`
      : `3×3 reels, 27 ways: matching symbols on all three reels in any row pay. Each way pays total bet × the paytable value.`,
    g.mode === 'lines' ? `Line wins pay from the leftmost reel for ${g.minRun ?? 3} or more matching symbols in a row. Only the highest win per line is paid.` : 'A symbol pays once for every combination of positions (ways) it lands in.'
  ];
  if (g.wild) r.push(`The wild substitutes for every symbol${g.scatter ? ' except the scatter' : ''}.${g.expandingWildReels ? ` A wild on reels ${g.expandingWildReels.map(i => i + 1).join(', ')} expands to fill its whole reel before wins are counted.` : ''}`);
  if (g.scatter && Object.keys(g.scatterH).length) r.push('Scatters pay anywhere on the reels: total bet × the scatter pay for the number that land.');
  if (g.freeSpins) r.push(`${g.freeSpins.trigger} or more scatters award ${g.freeSpins.spins} free spins where every win is ×${g.freeSpins.multiplier}. Free spins cannot retrigger and use your triggering bet.`);
  if (g.multiplier) r.push(`Every win is multiplied by a random win multiplier (${g.multiplier.values.map(v => `${v}×`).join(', ')}), shown in the paytable with its chance.`);
  r.push(`Theoretical return to player ${(g.rtp * 100).toFixed(2)}% (computed exactly from the reel strips). Wins are rounded down to the cent and capped at ${OPENPLAY_GAMES[g.id].maxWinX}× the bet per round.`);
  r.push('Reel stops are chosen on the server with a cryptographic random generator; the animation only shows the result.');
  return r;
}

export function slotModule(id: string, wallet: OpenPlayWallet, db: OpenPlayDb, rng: Rng = randInt) {
  const g = slotGame(id);
  const sessions = new SessionStore<FreeSpins>(db, id);
  const outcomeView = (o: SpinOutcome) => ({ grid: o.grid, landed: o.landed, expanded: o.expanded, wins: o.wins.map(w => ({ ...w, pay: w.pay / 100 })), scatter: { count: o.scatter.count, positions: o.scatter.positions }, multiplier: o.multiplier, triggered: o.triggered });
  const fsView = (s: FreeSpins | null) => (s ? { left: s.left, total: s.total, multiplier: s.multiplier, amount: fromCents(s.stakeCents), totalWin: fromCents(s.winCents) } : null);

  const mod: GameModule & { sessions: SessionStore<FreeSpins>; game: SlotGame } = {
    id,
    game: g,
    sessions,
    config: () => ({ game: id, name: OPENPLAY_GAMES[id].name, kind: 'slot', limits: limitsOf(id), paytable: publicSlot(g), rules: rulesFor(g) }),
    state: userId => ({ freeSpins: userId ? fsView(sessions.get(userId)) : null }),
    actions: {
      spin: async (userId, requestId, body) => {
        const stake = sessions.get(userId) ? 0 : stakeOf(body, id, wallet);
        return wallet.transact(userId, requestId, id, tx => {
          const fs = sessions.get(userId);
          if (fs) {
            const o = spinSlot(g, rng);
            const room = Math.max(0, roundCapCents(id, fs.stakeCents) - fs.winCents);
            const win = Math.min(winCents(g, fs.stakeCents, o, fs.multiplier), room);
            const n = fs.total - fs.left + 1;
            tx.credit(win, fs.roundId, Math.round((win / fs.stakeCents) * 100) / 100, `Free spin ${n}/${fs.total}`);
            const next: FreeSpins = { stakeCents: fs.stakeCents, left: fs.left - 1, total: fs.total, multiplier: fs.multiplier, winCents: fs.winCents + win };
            if (next.left <= 0) sessions.close(userId, next); else sessions.put(userId, fs.roundId, next);
            return { roundId: fs.roundId, free: true, ...outcomeView(o), triggered: false, stake: 0, payout: fromCents(win), freeSpins: { ...fsView(next)!, done: next.left <= 0 }, balance: tx.user.balance };
          }
          if (!stake) throw new OpenPlayError(409, 'Free spins just ended — spin again');
          const roundId = newId(id.split('-')[0]);
          tx.debit(stake, roundId, `${OPENPLAY_GAMES[id].name} spin`);
          const o = spinSlot(g, rng);
          const win = Math.min(winCents(g, stake, o), roundCapCents(id, stake));
          tx.credit(win, roundId, Math.round((win / stake) * 100) / 100, o.wins.length ? `${o.wins.length} win${o.wins.length > 1 ? 's' : ''}` : 'Spin');
          let freeSpins = null;
          if (o.triggered && g.freeSpins) {
            const s: FreeSpins = { stakeCents: stake, left: g.freeSpins.spins, total: g.freeSpins.spins, multiplier: g.freeSpins.multiplier, winCents: win };
            sessions.put(userId, roundId, s);
            freeSpins = { ...fsView(s)!, done: false };
          }
          return { roundId, free: false, ...outcomeView(o), stake: fromCents(stake), payout: fromCents(win), freeSpins, balance: tx.user.balance };
        });
      }
    },
    async restore(rows) { sessions.restore(rows); }
  };
  return mod;
}
