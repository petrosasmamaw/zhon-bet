import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import confetti from 'canvas-confetti';
import { audio } from '../utils/audio.js';
import type { 
  User, 
  WalletTransaction, 
  JetXRoundInfo, 
  JetXBet, 
  RecentRound, 
  ChatMessage, 
  CasinoStats 
} from '../types.js';

export type AppView = 'admin' | 'agent' | 'home' | 'casino' | 'jetx' | 'chicken' | 'sports' | 'dice' | 'limbo' | 'coinflip' | 'wheel' | 'roulette' | 'plinko' | 'keno' | 'mines' | 'tower' | 'hilo' | 'free-games' | `openplay-${string}`;

interface Toast {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message: string;
}

export type WalletTab = 'deposit' | 'withdraw' | 'history';
export interface GameSetting { enabled: boolean; minBet: number; maxBet: number; maxPayout: number }
export interface GamesStatus { maintenance: { enabled: boolean; message: string }; games: Record<string, GameSetting> }

interface WalletContextType {
  authMode: 'login' | 'register' | null;
  setAuthMode: (m: 'login' | 'register' | null) => void;
  login: (phone: string, password: string) => Promise<string | null>;
  register: (phone: string, username: string, password: string, coupon?: string) => Promise<string | null>;
  logout: () => void;
  authReady: boolean;
  walletTab: WalletTab;
  openWallet: (tab?: WalletTab) => void;
  gamesStatus: GamesStatus | null;
  /** fetch helper with the session token; returns parsed JSON or throws Error(message) */
  api: <T = unknown>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  user: User | null;
  token: string | null;
  balance: number;
  transactions: WalletTransaction[];
  jetxRound: JetXRoundInfo | null;
  recentRounds: RecentRound[];
  stats: CasinoStats;
  chatMessages: ChatMessage[];
  socket: Socket | null;
  soundEnabled: boolean;
  soundVolume: number;
  activeTab: AppView;
  setActiveTab: (tab: AppView) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setSoundVolume: (vol: number) => void;
  addToast: (toast: Omit<Toast, 'id'>) => void;
  toasts: Toast[];
  removeToast: (id: string) => void;
  refreshLedger: () => Promise<void>;
  updateUserBalance: (newBalance: number) => void;
  isLedgerOpen: boolean;
  setIsLedgerOpen: (open: boolean) => void;
  isProvablyFairOpen: boolean;
  setIsProvablyFairOpen: (open: boolean) => void;
  isDepositOpen: boolean;
  setIsDepositOpen: (open: boolean) => void;
  selectedRoundForVerify: RecentRound | null;
  setSelectedRoundForVerify: (round: RecentRound | null) => void;
  sendChatMessage: (message: string) => void;
  triggerConfetti: () => void;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => {
    return typeof window !== 'undefined' ? localStorage.getItem('cyberbet_token') : null;
  });
  const [balance, setBalance] = useState<number>(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [jetxRound, setJetxRound] = useState<JetXRoundInfo | null>(null);
  const [recentRounds, setRecentRounds] = useState<RecentRound[]>([]);
  const [stats, setStats] = useState<CasinoStats>({
    totalRounds: 1042,
    onlinePlayers: 48,
    totalBetsPlaced: 8420,
    biggestMultiplier: 428.50,
    biggestPayout: 18450.00
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try { const v = localStorage.getItem('zhon:sound') !== 'off'; audio.setEnabled(v); return v; } catch { return true; }
  });
  const [soundVolume, setSoundVolumeState] = useState<number>(() => {
    try { const v = parseFloat(localStorage.getItem('zhon:volume') ?? ''); if (v >= 0 && v <= 1) { audio.setVolume(v); return v; } } catch { /* storage blocked */ }
    return 0.5;
  });
  const [activeTab, setActiveTab] = useState<AppView>(() => {
    const h = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    if (h === 'skyjet') return 'jetx';
    if (h === 'free-games' || /^openplay-[a-z-]+$/.test(h)) return h as AppView;
    return (['admin', 'agent', 'home', 'casino', 'jetx', 'chicken', 'sports', 'dice', 'limbo', 'coinflip', 'wheel', 'roulette', 'plinko', 'keno', 'mines', 'tower', 'hilo'] as AppView[]).includes(h as AppView) ? (h as AppView) : 'home';
  });
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Modals
  const [isLedgerOpen, setIsLedgerOpen] = useState<boolean>(false);
  const [isProvablyFairOpen, setIsProvablyFairOpen] = useState<boolean>(false);
  const [isDepositOpen, setIsDepositOpen] = useState<boolean>(false);
  const [selectedRoundForVerify, setSelectedRoundForVerify] = useState<RecentRound | null>(null);

  const prevPhaseRef = useRef<string>('PREPARING');

  const addToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = 'toast_' + Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const triggerConfetti = useCallback(() => {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#eab308', '#06b6d4', '#22c55e', '#a855f7']
    });
  }, []);

  const setSoundEnabled = (val: boolean) => {
    setSoundEnabledState(val);
    audio.setEnabled(val);
    try { localStorage.setItem('zhon:sound', val ? 'on' : 'off'); } catch { /* storage blocked */ }
  };

  const setSoundVolume = (vol: number) => {
    setSoundVolumeState(vol);
    audio.setVolume(vol);
    try { localStorage.setItem('zhon:volume', String(vol)); } catch { /* storage blocked */ }
  };

  const updateUserBalance = useCallback((newBal: number) => {
    setBalance(newBal);
    setUser(prev => prev ? { ...prev, balance: newBal } : null);
  }, []);

  const [authMode, setAuthMode] = useState<'login' | 'register' | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [walletTab, setWalletTab] = useState<WalletTab>('deposit');
  const [gamesStatus, setGamesStatus] = useState<GamesStatus | null>(null);
  const openWallet = useCallback((tab: WalletTab = 'deposit') => {
    if (!localStorage.getItem('cyberbet_token')) { setAuthMode('login'); return; }
    setWalletTab(tab);
    setIsDepositOpen(true);
  }, []);

  const startSession = useCallback((u: User, t: string) => {
    localStorage.setItem('cyberbet_token', t);
    setToken(t);
    setUser(u);
    setBalance(u.balance);
  }, []);

  const logout = useCallback(() => {
    const t = localStorage.getItem('cyberbet_token');
    if (t) fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {});
    localStorage.removeItem('cyberbet_token');
    setToken(null);
    setUser(null);
    setBalance(0);
    setTransactions([]);
    setActiveTab(prev => (prev === 'admin' || prev === 'agent' ? 'home' : prev));
  }, []);

  const api = useCallback(async <T,>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const t = localStorage.getItem('cyberbet_token');
    const res = await fetch(path, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data as T;
  }, []);

  const authCall = useCallback(async (path: string, body: unknown): Promise<string | null> => {
    try {
      const data = await api<{ user: User; token: string }>(path, { body });
      startSession(data.user, data.token);
      setAuthMode(null);
      // Admins land straight on the back office; players stay where they were
      if (data.user.role === 'admin' || data.user.role === 'agent') { setActiveTab(data.user.role); window.scrollTo({ top: 0 }); }
      addToast({ type: 'success', title: `Welcome, ${data.user.username}`, message: data.user.role === 'admin' ? 'Admin panel unlocked' : data.user.role === 'agent' ? 'Agent dashboard' : 'You are signed in' });
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  }, [api, startSession, addToast]);
  const login = useCallback((phone: string, password: string) => authCall('/api/auth/login', { login: phone, password }), [authCall]);
  const register = useCallback((phone: string, username: string, password: string, coupon?: string) => authCall('/api/auth/register', { phone, username, password, coupon }), [authCall]);

  // Restore the session (no guest accounts — players register with a phone number)
  // The httpOnly session cookie is sent automatically, so this also works when localStorage was cleared.
  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { credentials: 'include', headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async res => {
        if (!alive) return;
        if (res.ok) {
          const data = await res.json() as { user: User | null; token?: string };
          if (!data.user) { if (token) logout(); return; }
          setUser(data.user);
          setBalance(data.user.balance);
          if (data.token && data.token !== token) {
            localStorage.setItem('cyberbet_token', data.token);
            setToken(data.token);
          }
        } else if (res.status === 401 && token) {
          logout();
        }
      })
      .catch(() => {})
      .finally(() => { if (alive) setAuthReady(true); });
    return () => { alive = false; };
  }, [token, logout]);

  useEffect(() => {
    fetch('/api/games/status').then(r => r.json()).then(setGamesStatus).catch(() => {});
  }, []);

  // Fetch initial casino state
  useEffect(() => {
    async function fetchInitial() {
      try {
        const res = await fetch('/api/initial-state');
        if (res.ok) {
          const data = await res.json();
          if (data.jetx) setJetxRound(data.jetx);
          if (data.recentRounds) setRecentRounds(data.recentRounds);
          if (data.stats) setStats(data.stats);
          if (data.chatMessages) setChatMessages(data.chatMessages);
        }
      } catch (err) {
        console.error('Failed to fetch initial casino state', err);
      }
    }
    fetchInitial();
  }, []);

  // Refresh user ledger
  const refreshLedger = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/wallet/ledger', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setTransactions(data.ledger || []);
      }
    } catch (err) {
      console.error('Failed to refresh ledger', err);
    }
  }, [token]);

  // Socket.IO real-time synchronization
  useEffect(() => {
    const s = io(window.location.origin, {
      transports: ['websocket', 'polling']
    });
    setSocket(s);

    s.on('connect', () => {
      console.log('[Socket.IO] Connected to Zhon Bet');
    });

    s.on('jetx:state', (roundInfo: JetXRoundInfo) => {
      setJetxRound(roundInfo);
    });

    s.on('jetx:round_prep', (roundInfo: JetXRoundInfo) => {
      setJetxRound(roundInfo);
      prevPhaseRef.current = 'PREPARING';
    });

    s.on('jetx:prep_tick', ({ timeRemaining }: { timeRemaining: number }) => {
      setJetxRound(prev => prev ? { ...prev, timeRemaining } : null);
    });

    s.on('jetx:takeoff', ({ roundId, multiplier, bets }: { roundId: string; multiplier: number; bets: JetXBet[] }) => {
      setJetxRound(prev => prev ? {
        ...prev,
        roundId,
        phase: 'FLYING',
        multiplier,
        bets
      } : null);
      prevPhaseRef.current = 'FLYING';
    });

    s.on('jetx:tick', ({ multiplier, roundId }: { multiplier: number; roundId: string }) => {
      setJetxRound(prev => {
        if (!prev || prev.roundId !== roundId) return prev;
        return {
          ...prev,
          phase: 'FLYING',
          multiplier
        };
      });
    });

    s.on('jetx:bet_placed', (newBet: JetXBet) => {
      setJetxRound(prev => {
        if (!prev) return prev;
        const exists = prev.bets.some(b => b.id === newBet.id);
        if (exists) return prev;
        return {
          ...prev,
          bets: [...prev.bets, newBet]
        };
      });
    });

    s.on('jetx:bet_cashed_out', (payload: { betId: string; userId: string; username: string; multiplier: number; payout: number }) => {
      setJetxRound(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          bets: prev.bets.map(b => b.id === payload.betId ? {
            ...b,
            cashedOut: true,
            cashedOutMultiplier: payload.multiplier,
            payout: payload.payout
          } : b)
        };
      });
    });

    s.on('jetx:crash', (data: { 
      roundId: string; 
      roundNumber: number; 
      crashPoint: number; 
      serverSeed: string; 
      serverSeedHash: string; 
      clientSeed: string; 
      nonce: number;
      recentRounds: RecentRound[];
      operatorStopped?: boolean;
    }) => {
      if (data.operatorStopped) addToast({ type: 'info', title: 'Jet stopped by operator', message: `Demo: round #${data.roundNumber} ended at ${data.crashPoint.toFixed(2)}x.` });
      setJetxRound(prev => prev ? {
        ...prev,
        phase: 'CRASHED',
        multiplier: data.crashPoint,
        crashPoint: data.crashPoint,
        serverSeed: data.serverSeed
      } : null);

      prevPhaseRef.current = 'CRASHED';
      if (data.recentRounds) {
        setRecentRounds(data.recentRounds);
      }
    });

    s.on('jetx:voided', (data: { roundNumber: number; reason: string }) => {
      setJetxRound(prev => prev ? { ...prev, phase: 'CRASHED', bets: prev.bets.map(b => (b.cashedOut ? b : { ...b, crashed: true })) } : null);
      prevPhaseRef.current = 'CRASHED';
      addToast({ type: 'warning', title: `SkyJet round #${data.roundNumber} cancelled`, message: `${data.reason}. Open stakes were refunded.` });
    });

    s.on('chat:message', (msg: ChatMessage) => {
      setChatMessages(prev => [msg, ...prev].slice(0, 50));
    });

    s.on('stats:update', (newStats: CasinoStats) => {
      setStats(newStats);
    });

    return () => {
      s.disconnect();
    };
  }, []);

  // Personal room: balance pushes from admin approvals, forced logout, live game switches
  useEffect(() => {
    if (!socket) return;
    const join = () => socket.emit('auth', token);
    join();
    socket.on('connect', join);
    const onWallet = (d: { balance: number; message?: string; request?: { kind: string; status: string } }) => {
      updateUserBalance(d.balance);
      refreshLedger();
      if (d.message) {
        const credited = d.request ? d.request.kind === 'deposit' && d.request.status === 'approved' : true;
        if (d.request?.kind === 'deposit' && d.request.status === 'approved') { audio.playCashout(); triggerConfetti(); }
        addToast({ type: credited || d.request?.status === 'approved' ? 'success' : 'info', title: 'Wallet update', message: d.message });
      }
    };
    const onKicked = () => {
      logout();
      addToast({ type: 'error', title: 'Signed out', message: 'Your session has ended. Please sign in again.' });
    };
    socket.on('wallet:update', onWallet);
    socket.on('auth:kicked', onKicked);
    socket.on('games:status', setGamesStatus);
    return () => {
      socket.off('connect', join);
      socket.off('wallet:update', onWallet);
      socket.off('auth:kicked', onKicked);
      socket.off('games:status', setGamesStatus);
    };
  }, [socket, token, updateUserBalance, refreshLedger, addToast, triggerConfetti, logout]);

  const sendChatMessage = (message: string) => {
    if (!socket || !token || !message.trim()) return;
    socket.emit('chat:send', { token, message: message.trim() });
  };

  return (
    <WalletContext.Provider
      value={{
        user,
        token,
        balance,
        transactions,
        jetxRound,
        recentRounds,
        stats,
        chatMessages,
        socket,
        soundEnabled,
        soundVolume,
        activeTab,
        setActiveTab,
        setSoundEnabled,
        setSoundVolume,
        addToast,
        toasts,
        removeToast,
        authMode, setAuthMode, login, register, logout, authReady, walletTab, openWallet, gamesStatus, api,
        refreshLedger,
        updateUserBalance,
        isLedgerOpen,
        setIsLedgerOpen,
        isProvablyFairOpen,
        setIsProvablyFairOpen,
        isDepositOpen,
        setIsDepositOpen,
        selectedRoundForVerify,
        setSelectedRoundForVerify,
        sendChatMessage,
        triggerConfetti
      }}
    >
      {children}
    </WalletContext.Provider>
  );
};

export const useWallet = () => {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
};
