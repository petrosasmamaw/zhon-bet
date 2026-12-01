// Free Games page container: owns filter state and navigation; rendering lives in FreeGamesView.
import React, { useMemo, useState } from 'react';
import { useWallet, type AppView } from '../../context/WalletContext.js';
import { FreeGamesView } from './components/FreeGamesView.js';
import { OPENPLAY_GAMES, openplayView, type OpenPlayCategory, type OpenPlayGame } from './registry.js';
import './openplay.css';

export function FreeGamesPage() {
  const { setActiveTab, addToast } = useWallet();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<OpenPlayCategory | 'all'>('all');
  const [creditsOpen, setCreditsOpen] = useState(false);

  const games = useMemo(() => {
    const q = query.trim().toLowerCase();
    return OPENPLAY_GAMES.filter(g => (category === 'all' || g.category === category) && (!q || g.name.toLowerCase().includes(q) || g.tagline.toLowerCase().includes(q)));
  }, [query, category]);

  const featured = useMemo(() => {
    const ready = OPENPLAY_GAMES.filter(g => g.status === 'ready');
    return [...ready, ...OPENPLAY_GAMES.filter(g => g.status !== 'ready')].slice(0, 3);
  }, []);

  const open = (g: OpenPlayGame) => {
    if (g.status !== 'ready') {
      addToast({ type: 'info', title: g.name, message: 'This OpenPlay game is coming in the next batch.' });
      return;
    }
    setActiveTab(openplayView(g.id) as AppView);
    window.scrollTo({ top: 0 });
  };

  return (
    <FreeGamesView
      games={games}
      featured={featured}
      totalCount={OPENPLAY_GAMES.length}
      query={query}
      category={category}
      creditsOpen={creditsOpen}
      onQuery={setQuery}
      onCategory={setCategory}
      onOpen={open}
      onCredits={setCreditsOpen}
    />
  );
}
