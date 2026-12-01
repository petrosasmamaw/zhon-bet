import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from './WalletContext.js';
import type { FootballLeague, FootballMatch, SportsBet } from '../types.js';

export interface SlipItem {
  matchId: string;
  matchName: string;
  leagueName: string;
  kickoff: string;
  marketKey: string;
  marketName: string;
  selectionKey: string;
  selectionName: string;
  odds: number;
}

/** Pseudo-league id: England, Spain, Italy, France and Germany top flights together. */
export const TOP5_ID = 'TOP5';
export const TOP5_CODES = ['PL', 'PD', 'SA', 'FL1', 'BL1'];
export const inLeague = (leagueId: string, selected: string) =>
  !selected || (selected === TOP5_ID ? TOP5_CODES.includes(leagueId) : leagueId === selected);

export type RightPanel = 'betslip' | 'mybets' | 'chat' | null;

interface SportsContextType {
  leagues: FootballLeague[];
  matches: FootballMatch[];
  loading: boolean;
  error: string | null;
  lastUpdated: number;
  selectedLeague: string; // '' = all
  setSelectedLeague: (id: string) => void;
  slip: SlipItem[];
  toggleSelection: (item: SlipItem) => void;
  isSelected: (matchId: string, marketKey: string, selectionKey: string) => boolean;
  removeSelection: (matchId: string, marketKey: string) => void;
  clearSlip: () => void;
  betType: 'single' | 'multi';
  setBetType: (t: 'single' | 'multi') => void;
  placeBet: (stake: number) => Promise<boolean>;
  placing: boolean;
  myBets: SportsBet[];
  refreshMyBets: () => Promise<void>;
  rightPanel: RightPanel;
  setRightPanel: (p: RightPanel) => void;
  openMatchId: string | null; // match detail view (all markets)
  setOpenMatchId: (id: string | null) => void;
}

const SportsContext = createContext<SportsContextType | undefined>(undefined);

export const SportsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, addToast, updateUserBalance, refreshLedger, triggerConfetti } = useWallet();
  const [leagues, setLeagues] = useState<FootballLeague[]>([]);
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState(0);
  const [selectedLeague, setSelectedLeagueRaw] = useState('');
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  const setSelectedLeague = useCallback((id: string) => { setSelectedLeagueRaw(id); setOpenMatchId(null); }, []);
  const [slip, setSlip] = useState<SlipItem[]>([]);
  const [betType, setBetType] = useState<'single' | 'multi'>('single');
  const [placing, setPlacing] = useState(false);
  const [myBets, setMyBets] = useState<SportsBet[]>([]);
  const [rightPanel, setRightPanel] = useState<RightPanel>(null);
  const settledSeen = useRef<Set<string> | null>(null);

  const loadFixtures = useCallback(async () => {
    try {
      const [lr, mr] = await Promise.all([
        fetch('/api/sports/football/leagues'),
        fetch('/api/sports/football/matches')
      ]);
      const ld = await lr.json();
      const md = await mr.json();
      setLeagues(ld.leagues || []);
      setMatches(md.matches || []);
      setLastUpdated(md.lastUpdated || 0);
      setError(md.error || null);
      // Backend still doing its first fetch → keep showing skeletons
      setLoading(!md.lastUpdated && (md.matches || []).length === 0);
    } catch {
      setError('Could not reach the sportsbook server');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFixtures();
    const t = setInterval(loadFixtures, 30_000);
    return () => clearInterval(t);
  }, [loadFixtures]);

  // Faster polling while the backend is doing its first fetch
  useEffect(() => {
    if (!loading) return;
    const t = setInterval(loadFixtures, 5_000);
    return () => clearInterval(t);
  }, [loading, loadFixtures]);

  const refreshMyBets = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/sports/bets', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const data: { bets: SportsBet[]; balance: number } = await res.json();
      setMyBets(data.bets);

      // Notify about newly settled bets (skip the very first load)
      const settledIds = data.bets.filter(b => b.status !== 'pending').map(b => b.id);
      if (settledSeen.current) {
        const fresh = data.bets.filter(b => b.status !== 'pending' && !settledSeen.current!.has(b.id));
        for (const b of fresh) {
          if (b.status === 'won') {
            addToast({ type: 'success', title: 'Bet won!', message: `You won $${b.payout.toFixed(2)} @ ${b.totalOdds}x` });
            triggerConfetti();
          } else if (b.status === 'void') {
            addToast({ type: 'info', title: 'Bet void', message: `Stake of $${b.stake.toFixed(2)} refunded` });
          } else {
            addToast({ type: 'warning', title: 'Bet lost', message: b.selections.map(s => s.matchName).join(', ') });
          }
        }
        if (fresh.length) {
          updateUserBalance(data.balance);
          refreshLedger();
        }
      }
      settledSeen.current = new Set(settledIds);
    } catch {
      /* ignore */
    }
  }, [token, addToast, updateUserBalance, refreshLedger, triggerConfetti]);

  useEffect(() => {
    refreshMyBets();
    const t = setInterval(refreshMyBets, 30_000);
    return () => clearInterval(t);
  }, [refreshMyBets]);

  const isSelected = useCallback(
    (matchId: string, marketKey: string, selectionKey: string) =>
      slip.some(s => s.matchId === matchId && s.marketKey === marketKey && s.selectionKey === selectionKey),
    [slip]
  );

  const toggleSelection = useCallback((item: SlipItem) => {
    setSlip(prev => {
      const exact = prev.find(s => s.matchId === item.matchId && s.marketKey === item.marketKey && s.selectionKey === item.selectionKey);
      if (exact) return prev.filter(s => s !== exact);
      // Like real sportsbooks: one pick per match — a new pick replaces the old one
      const others = prev.filter(s => s.matchId !== item.matchId);
      return [...others, item];
    });
    setRightPanel('betslip');
  }, []);

  const removeSelection = useCallback((matchId: string, marketKey: string) => {
    setSlip(prev => prev.filter(s => !(s.matchId === matchId && s.marketKey === marketKey)));
  }, []);

  const clearSlip = useCallback(() => setSlip([]), []);

  // Keep slip odds in sync with latest server odds
  useEffect(() => {
    setSlip(prev => prev.map(s => {
      const m = matches.find(x => x.id === s.matchId);
      const odds = m?.markets.find(mk => mk.key === s.marketKey)?.selections.find(x => x.key === s.selectionKey)?.odds;
      return odds && odds !== s.odds ? { ...s, odds } : s;
    }));
  }, [matches]);

  const placeBet = useCallback(async (stake: number) => {
    if (!token || slip.length === 0) return false;
    setPlacing(true);
    try {
      const res = await fetch('/api/sports/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: betType,
          stake,
          selections: slip.map(s => ({ matchId: s.matchId, marketKey: s.marketKey, selectionKey: s.selectionKey }))
        })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast({ type: 'error', title: 'Bet rejected', message: data.error || 'Could not place bet' });
        return false;
      }
      updateUserBalance(data.balance);
      addToast({
        type: 'success',
        title: 'Bet placed',
        message: data.bets.length > 1 ? `${data.bets.length} single bets placed` : `Potential payout $${data.bets[0].potentialPayout.toFixed(2)}`
      });
      setSlip([]);
      await refreshMyBets();
      refreshLedger();
      return true;
    } catch {
      addToast({ type: 'error', title: 'Network error', message: 'Could not place bet' });
      return false;
    } finally {
      setPlacing(false);
    }
  }, [token, slip, betType, addToast, updateUserBalance, refreshMyBets, refreshLedger]);

  const value = useMemo<SportsContextType>(() => ({
    leagues, matches, loading, error, lastUpdated, selectedLeague, setSelectedLeague,
    slip, toggleSelection, isSelected, removeSelection, clearSlip, betType, setBetType,
    placeBet, placing, myBets, refreshMyBets, rightPanel, setRightPanel, openMatchId, setOpenMatchId
  }), [leagues, matches, loading, error, lastUpdated, selectedLeague, setSelectedLeague, slip, toggleSelection, isSelected,
    removeSelection, clearSlip, betType, placeBet, placing, myBets, refreshMyBets, rightPanel, openMatchId]);

  return <SportsContext.Provider value={value}>{children}</SportsContext.Provider>;
};

export const useSports = () => {
  const ctx = useContext(SportsContext);
  if (!ctx) throw new Error('useSports must be used within SportsProvider');
  return ctx;
};
