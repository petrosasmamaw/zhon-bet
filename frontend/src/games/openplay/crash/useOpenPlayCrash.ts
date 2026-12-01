// OpenPlay crash hook (Rocket Climb, Balloon Rise) — the only code that talks to the server for these games.
// The client never knows the crash point: it animates e^(growth·t) from the server's start time
// and waits for the server's `crashed` broadcast. Cash-outs are judged by the server clock.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '../../../context/WalletContext.js';
import { newRequestId, openplayPath } from '../api.js';
import { sfx } from '../shared/sfx.js';

export type CrashPhase = 'betting' | 'running' | 'crashed';

export interface CrashRound {
  id: string; phase: CrashPhase; hash: string; growth: number;
  bettingEndsAt: number; startedAt: number; crashedAt: number; serverNow: number;
  crashPoint: number | null; seed: string | null;
}
export interface CrashPublicBet { username: string; slot: number; amount: number; status: 'active' | 'cashed' | 'lost'; cashoutAt: number | null; payout: number | null }
export interface CrashMyBet { roundId: string; slot: number; amount: number; autoCashout: number | null; status: 'active' | 'cashed' | 'lost'; cashoutAt: number | null; payout: number | null }
export interface CrashHistoryItem { id: string; crashPoint: number; hash: string; seed: string }
export interface CrashLimits { min: number; max: number; maxPayout: number }
export interface CrashConfig { game: string; name: string; limits: CrashLimits; slots: number; rtp: number; minCashout: number; maxMultiplier: number; rules: string[] }
interface CrashState { round: CrashRound; bets: CrashPublicBet[]; history: CrashHistoryItem[]; myBets: CrashMyBet[]; slots: number }

export interface AutoPlay { remaining: number; amount: number; cashout: number }
/** Live view of the curve, recomputed on demand from the server start time (no secrets involved). */
export interface CrashLive { phase: CrashPhase; multiplier: number; elapsed: number; countdown: number }

type BySlot<T> = Record<number, T>;
const without = <T,>(o: BySlot<T>, k: number) => { const n = { ...o }; delete n[k]; return n; };

export function useOpenPlayCrash(game: string) {
  const { api, socket, user, addToast } = useWallet();
  const [config, setConfig] = useState<CrashConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState<CrashRound | null>(null);
  const [bets, setBets] = useState<CrashPublicBet[]>([]);
  const [history, setHistory] = useState<CrashHistoryItem[]>([]);
  const [myBets, setMyBets] = useState<BySlot<CrashMyBet>>({});
  const [myResults, setMyResults] = useState<CrashMyBet[]>([]);
  const [busy, setBusy] = useState(false);
  const [autoPlay, setAutoPlay] = useState<BySlot<AutoPlay>>({});
  const [connected, setConnected] = useState<boolean>(!!socket?.connected);
  const offset = useRef(0); // serverNow - Date.now()
  const roundRef = useRef<CrashRound | null>(null);
  const myRef = useRef<BySlot<CrashMyBet>>({});
  myRef.current = myBets;

  const applyRound = useCallback((r: CrashRound) => {
    offset.current = r.serverNow - Date.now();
    const prev = roundRef.current;
    roundRef.current = r;
    setRound(r);
    if (r.phase === 'crashed' && prev?.phase !== 'crashed') {
      if (r.crashPoint !== null && r.seed) setHistory(h => (h[0]?.id === r.id ? h : [{ id: r.id, crashPoint: r.crashPoint!, hash: r.hash, seed: r.seed! }, ...h].slice(0, 40)));
      if (Object.values(myRef.current).some(b => b.roundId === r.id && b.status === 'active')) sfx.lose();
    }
    if (r.phase === 'betting') {
      const old = Object.values(myRef.current).filter(b => b.roundId !== r.id);
      if (old.length) {
        setMyResults(list => [...old.map(b => ({ ...b, status: b.status === 'active' ? 'lost' as const : b.status })), ...list].slice(0, 50));
        setMyBets(cur => Object.fromEntries(Object.entries(cur).filter(([, b]) => b.roundId === r.id)));
      }
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [cfg, s] = await Promise.all([
        api<CrashConfig>(openplayPath(game, 'config')),
        api<CrashState>(user ? openplayPath(game, 'me') : openplayPath(game, 'state'))
      ]);
      setConfig(cfg); setError(null);
      applyRound(s.round);
      setBets(s.bets);
      setHistory(s.history);
      setMyBets(Object.fromEntries(s.myBets.map(b => [b.slot, b])));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, user, game, applyRound]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!socket) return;
    const ev = (n: string) => `openplay:${game}:${n}`;
    const onRound = (r: CrashRound) => applyRound(r);
    const onBets = (b: CrashPublicBet[]) => setBets(b);
    const onMine = (b: CrashMyBet) => {
      setMyBets(cur => { const p = cur[b.slot]; return p && p.roundId !== b.roundId ? cur : { ...cur, [b.slot]: b }; });
      if (b.status === 'cashed') sfx.win();
    };
    const onConnect = () => { setConnected(true); void load(); };
    const onDisconnect = () => setConnected(false);
    socket.on(ev('round'), onRound);
    socket.on(ev('bets'), onBets);
    socket.on(ev('mybet'), onMine);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setConnected(socket.connected);
    return () => {
      socket.off(ev('round'), onRound);
      socket.off(ev('bets'), onBets);
      socket.off(ev('mybet'), onMine);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket, game, applyRound, load]);

  /** Current curve position from the server clock. Cheap — call it every animation frame. */
  const getLive = useCallback((): CrashLive => {
    const r = roundRef.current;
    if (!r) return { phase: 'betting', multiplier: 1, elapsed: 0, countdown: 0 };
    const now = Date.now() + offset.current;
    if (r.phase === 'betting') return { phase: 'betting', multiplier: 1, elapsed: 0, countdown: Math.max(0, (r.bettingEndsAt - now) / 1000) };
    if (r.phase === 'crashed') return { phase: 'crashed', multiplier: r.crashPoint ?? 1, elapsed: Math.max(0, (r.crashedAt - r.startedAt) / 1000), countdown: 0 };
    const elapsed = Math.max(0, (now - r.startedAt) / 1000);
    return { phase: 'running', multiplier: Math.floor(100 * Math.exp(r.growth * elapsed)) / 100, elapsed, countdown: 0 };
  }, []);

  const call = useCallback(async <T,>(action: string, body: Record<string, unknown>): Promise<T | null> => {
    if (!user) { addToast({ type: 'info', title: 'Sign in to play', message: 'Free Games use your demo balance.' }); return null; }
    setBusy(true);
    try {
      return await api<T>(openplayPath(game, action), { body: { ...body, requestId: newRequestId() } });
    } catch (e) {
      addToast({ type: 'error', title: config?.name ?? 'OpenPlay', message: (e as Error).message });
      return null;
    } finally {
      setBusy(false);
    }
  }, [api, user, addToast, game, config?.name]);

  const placeBet = useCallback(async (slot: number, amount: number, autoCashout: number | null) => {
    const res = await call<{ bet: CrashMyBet }>('bet', { amount: amount.toFixed(2), autoCashout, slot });
    if (res) { setMyBets(cur => ({ ...cur, [slot]: res.bet })); sfx.bet(); }
    return !!res;
  }, [call]);

  const cancelBet = useCallback(async (slot: number) => {
    const res = await call<{ ok: boolean }>('cancel', { slot });
    if (res) setMyBets(cur => without(cur, slot));
  }, [call]);

  const cashout = useCallback(async (slot: number) => {
    const res = await call<{ bet: CrashMyBet }>('cashout', { slot });
    if (res) { setMyBets(cur => ({ ...cur, [slot]: res.bet })); sfx.win(); }
  }, [call]);

  // ---- auto play: place each slot's configured bet at the start of each betting window ----
  const autoRef = useRef<BySlot<AutoPlay>>({});
  autoRef.current = autoPlay;
  useEffect(() => {
    if (!round || round.phase !== 'betting') return;
    for (const [k, a] of Object.entries(autoRef.current)) {
      const slot = Number(k);
      if (myRef.current[slot]?.roundId === round.id) continue;
      if (a.remaining <= 0) { setAutoPlay(cur => without(cur, slot)); continue; }
      void placeBet(slot, a.amount, a.cashout).then(ok =>
        setAutoPlay(cur => (ok && cur[slot] ? { ...cur, [slot]: { ...cur[slot], remaining: cur[slot].remaining - 1 } } : without(cur, slot))));
    }
  }, [round?.id, round?.phase, placeBet]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    config, error, reload: load, round, bets, history, myBets, myResults, busy, connected, autoPlay, loggedIn: !!user,
    getLive, placeBet, cancelBet, cashout,
    startAuto: (slot: number, a: AutoPlay) => setAutoPlay(cur => ({ ...cur, [slot]: a })),
    stopAuto: (slot: number) => setAutoPlay(cur => without(cur, slot))
  };
}

export type OpenPlayCrash = ReturnType<typeof useOpenPlayCrash>;
