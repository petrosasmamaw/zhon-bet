// The one hook every OpenPlay game uses to talk to the server (API + socket only, no UI).
// The client sends choices and a fresh requestId; the server decides every outcome and returns the new balance.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '../../../context/WalletContext.js';
import { newRequestId, openplayPath } from '../api.js';

export interface Limits { min: number; max: number; maxPayout: number; maxWinX: number | null }
export interface BaseConfig { game: string; name: string; kind: string; limits: Limits; rules: string[]; [k: string]: unknown }
export interface HistoryRound { roundId: string; at: number; bet: number; win: number; multiplier: number | null; details: string | null }

export function useOpenPlayGame<C extends BaseConfig = BaseConfig, S = Record<string, unknown>>(gameId: string) {
  const { api, socket, user, addToast, updateUserBalance, setAuthMode } = useWallet();
  const [config, setConfig] = useState<C | null>(null);
  const [state, setState] = useState<S | null>(null);
  const [history, setHistory] = useState<HistoryRound[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState<boolean>(socket ? socket.connected : true);
  const [lastWin, setLastWin] = useState<number | null>(null);
  const busyRef = useRef(false);

  const loadState = useCallback(async () => {
    const s = await api<S>(openplayPath(gameId, user ? 'me' : 'state'));
    setState(s);
    return s;
  }, [api, gameId, user]);

  const loadHistory = useCallback(async () => {
    if (!user) return setHistory([]);
    try { setHistory((await api<{ rounds: HistoryRound[] }>(openplayPath(gameId, 'history'))).rounds); } catch { /* non-critical */ }
  }, [api, gameId, user]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c] = await Promise.all([api<C>(openplayPath(gameId, 'config')), loadState()]);
      setConfig(c);
      void loadHistory();
    } catch (e) {
      setError((e as Error).message || 'Could not load the game');
    }
  }, [api, gameId, loadState, loadHistory]);

  useEffect(() => { void load(); }, [load]);

  // reconnect: refetch state so an unfinished round (free spins, feature, crossing, ticket) resumes
  useEffect(() => {
    if (!socket) return;
    const on = () => { setConnected(true); void loadState().catch(() => undefined); };
    const off = () => setConnected(false);
    socket.on('connect', on);
    socket.on('disconnect', off);
    setConnected(socket.connected);
    return () => { socket.off('connect', on); socket.off('disconnect', off); };
  }, [socket, loadState]);

  /** POST an action. Returns null on failure (a toast explains why). */
  const act = useCallback(async <T extends { balance?: number; payout?: number }>(action: string, body: Record<string, unknown> = {}): Promise<T | null> => {
    if (!user) { setAuthMode('login'); addToast({ type: 'info', title: 'Sign in to play', message: 'Free Games use your demo balance.' }); return null; }
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api<T>(openplayPath(gameId, action), { body: { ...body, requestId: newRequestId() } });
      if (typeof res.balance === 'number') updateUserBalance(res.balance);
      return res;
    } catch (e) {
      addToast({ type: 'error', title: config?.name ?? 'OpenPlay', message: (e as Error).message });
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [api, gameId, user, addToast, updateUserBalance, setAuthMode, config?.name]);

  return { config, state, setState, history, loadHistory, error, reload: load, busy, connected, act, loggedIn: !!user, balance: user?.balance ?? 0, lastWin, setLastWin, socket };
}

export type OpenPlayGameApi<C extends BaseConfig = BaseConfig, S = Record<string, unknown>> = ReturnType<typeof useOpenPlayGame<C, S>>;

/** Respect the OS "reduce motion" setting. */
export function useReducedMotion() {
  const q = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const [reduced, setReduced] = useState(!!q?.matches);
  useEffect(() => {
    if (!q) return;
    const on = () => setReduced(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return reduced;
}

/** Unbiased crypto pick for UI conveniences (quick pick). Never used for outcomes. */
export const cryptoInt = (max: number) => {
  const a = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return a[0] % max;
};

export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
