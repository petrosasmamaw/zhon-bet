// OpenPlay Crash — the single hook that talks to the server. Components only receive its output.
// The client never knows the crash point: it animates e^(growth·t) from the server's start time
// and waits for the server's `crashed` broadcast. Cash-outs are judged by the server clock.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '../../../context/WalletContext.js';
import { audio } from '../../../utils/audio.js';
import { newRequestId, openplayPath } from '../api.js';

export type CrashPhase = 'betting' | 'running' | 'crashed';

export interface CrashRound {
  id: string;
  phase: CrashPhase;
  hash: string;
  growth: number;
  bettingEndsAt: number;
  startedAt: number;
  crashedAt: number;
  serverNow: number;
  crashPoint: number | null;
  seed: string | null;
}
export interface CrashPublicBet { username: string; avatar: string; amount: number; status: 'active' | 'cashed' | 'lost'; cashoutAt: number | null; payout: number | null }
export interface CrashMyBet { roundId: string; amount: number; autoCashout: number | null; status: 'active' | 'cashed' | 'lost'; cashoutAt: number | null; payout: number | null }
export interface CrashHistoryItem { id: string; crashPoint: number; hash: string; seed: string }
export interface CrashLimits { min: number; max: number; maxPayout: number }
interface CrashState { round: CrashRound; bets: CrashPublicBet[]; history: CrashHistoryItem[]; myBet: CrashMyBet | null; limits: CrashLimits }

export interface AutoPlay { remaining: number; amount: number; cashout: number }

/** Live view of the curve, recomputed on demand from the server start time (no secrets involved). */
export interface CrashLive { phase: CrashPhase; multiplier: number; elapsed: number; countdown: number }

const G = 'crash';

export function useOpenPlayCrash() {
  const { api, socket, user, addToast } = useWallet();
  const [round, setRound] = useState<CrashRound | null>(null);
  const [bets, setBets] = useState<CrashPublicBet[]>([]);
  const [history, setHistory] = useState<CrashHistoryItem[]>([]);
  const [myBet, setMyBet] = useState<CrashMyBet | null>(null);
  const [myResults, setMyResults] = useState<CrashMyBet[]>([]);
  const [limits, setLimits] = useState<CrashLimits>({ min: 0.1, max: 1000, maxPayout: 100000 });
  const [busy, setBusy] = useState(false);
  const [autoPlay, setAutoPlay] = useState<AutoPlay | null>(null);
  const [connected, setConnected] = useState<boolean>(!!socket?.connected);
  const offset = useRef(0); // serverNow - Date.now()
  const roundRef = useRef<CrashRound | null>(null);
  const myBetRef = useRef<CrashMyBet | null>(null);
  myBetRef.current = myBet;

  const applyRound = useCallback((r: CrashRound) => {
    offset.current = r.serverNow - Date.now();
    const prev = roundRef.current;
    roundRef.current = r;
    setRound(r);
    if (r.phase === 'crashed' && prev?.phase !== 'crashed') {
      if (r.crashPoint !== null && r.seed) setHistory(h => (h[0]?.id === r.id ? h : [{ id: r.id, crashPoint: r.crashPoint!, hash: r.hash, seed: r.seed! }, ...h].slice(0, 40)));
      if (myBetRef.current?.roundId === r.id && myBetRef.current.status === 'active') audio.playCrash();
    }
    if (r.phase === 'betting' && myBetRef.current && myBetRef.current.roundId !== r.id) {
      const done = myBetRef.current;
      setMyResults(list => [{ ...done, status: done.status === 'active' ? 'lost' : done.status }, ...list].slice(0, 50));
      setMyBet(null);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const s = await api<CrashState>(user ? openplayPath(G, 'me') : openplayPath(G, 'state'));
      applyRound(s.round);
      setBets(s.bets);
      setHistory(s.history);
      setLimits(s.limits);
      setMyBet(s.myBet);
    } catch (e) {
      addToast({ type: 'error', title: 'Crash', message: (e as Error).message });
    }
  }, [api, user, applyRound, addToast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onRound = (r: CrashRound) => applyRound(r);
    const onBets = (b: CrashPublicBet[]) => setBets(b);
    const onMine = (b: CrashMyBet) => {
      setMyBet(prev => (prev && prev.roundId !== b.roundId ? prev : b));
      if (b.status === 'cashed') audio.playCashout();
    };
    const onConnect = () => { setConnected(true); void load(); };
    const onDisconnect = () => setConnected(false);
    socket.on('openplay:crash:round', onRound);
    socket.on('openplay:crash:bets', onBets);
    socket.on('openplay:crash:mybet', onMine);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setConnected(socket.connected);
    return () => {
      socket.off('openplay:crash:round', onRound);
      socket.off('openplay:crash:bets', onBets);
      socket.off('openplay:crash:mybet', onMine);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket, applyRound, load]);

  /** Current curve position from the server clock. Cheap — call it every animation frame. */
  const getLive = useCallback((): CrashLive => {
    const r = roundRef.current;
    if (!r) return { phase: 'betting', multiplier: 1, elapsed: 0, countdown: 0 };
    const now = Date.now() + offset.current;
    if (r.phase === 'betting') return { phase: 'betting', multiplier: 1, elapsed: 0, countdown: Math.max(0, (r.bettingEndsAt - now) / 1000) };
    if (r.phase === 'crashed') {
      const elapsed = Math.max(0, (r.crashedAt - r.startedAt) / 1000);
      return { phase: 'crashed', multiplier: r.crashPoint ?? 1, elapsed, countdown: 0 };
    }
    const elapsed = Math.max(0, (now - r.startedAt) / 1000);
    return { phase: 'running', multiplier: Math.floor(100 * Math.exp(r.growth * elapsed)) / 100, elapsed, countdown: 0 };
  }, []);

  const call = useCallback(async <T,>(action: string, body: Record<string, unknown>): Promise<T | null> => {
    if (!user) { addToast({ type: 'info', title: 'Sign in to play', message: 'Free Games use your demo balance.' }); return null; }
    setBusy(true);
    try {
      return await api<T>(openplayPath(G, action), { body: { ...body, requestId: newRequestId() } });
    } catch (e) {
      addToast({ type: 'error', title: 'Crash', message: (e as Error).message });
      return null;
    } finally {
      setBusy(false);
    }
  }, [api, user, addToast]);

  const placeBet = useCallback(async (amount: number, autoCashout: number | null) => {
    const res = await call<{ bet: CrashMyBet }>('bet', { amount: amount.toFixed(2), autoCashout });
    if (res) { setMyBet(res.bet); audio.playBet(); }
    return !!res;
  }, [call]);

  const cancelBet = useCallback(async () => {
    const res = await call<{ ok: boolean }>('cancel', {});
    if (res) setMyBet(null);
  }, [call]);

  const cashout = useCallback(async () => {
    const res = await call<{ bet: CrashMyBet }>('cashout', {});
    if (res) { setMyBet(res.bet); audio.playCashout(); }
  }, [call]);

  // ---- auto play: place the configured bet at the start of each betting window ----
  const autoRef = useRef<AutoPlay | null>(null);
  autoRef.current = autoPlay;
  useEffect(() => {
    const a = autoRef.current;
    if (!a || !round || round.phase !== 'betting' || myBetRef.current?.roundId === round.id) return;
    if (a.remaining <= 0) { setAutoPlay(null); return; }
    void placeBet(a.amount, a.cashout).then(ok => setAutoPlay(cur => (ok && cur ? { ...cur, remaining: cur.remaining - 1 } : null)));
  }, [round?.id, round?.phase, placeBet]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    round, bets, history, myBet, myResults, limits, busy, connected, autoPlay, loggedIn: !!user,
    getLive, placeBet, cancelBet, cashout,
    startAuto: (a: AutoPlay) => setAutoPlay(a),
    stopAuto: () => setAutoPlay(null)
  };
}

export type OpenPlayCrash = ReturnType<typeof useOpenPlayCrash>;
