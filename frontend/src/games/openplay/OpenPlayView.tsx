// Entry point mounted by App: renders the Free Games lobby or one OpenPlay game.
import React, { Suspense, lazy } from 'react';
import { useWallet } from '../../context/WalletContext.js';
import { FreeGamesPage } from './FreeGamesPage.js';
import { findOpenPlayGame } from './registry.js';
import './openplay.css';

const CrashGame = lazy(() => import('./crash/CrashGame.js').then(m => ({ default: m.CrashGame })));

export const isOpenPlayView = (view: string): view is 'free-games' | `openplay-${string}` => view === 'free-games' || view.startsWith('openplay-');

export function OpenPlayView({ view }: { view: string }) {
  const { setActiveTab } = useWallet();
  const back = () => setActiveTab('free-games');
  const game = findOpenPlayGame(view);
  if (!game || game.status !== 'ready') return <FreeGamesPage />;
  return (
    <Suspense fallback={<div className="h-96 rounded-2xl bg-ink-850 animate-pulse" />}>
      {game.id === 'crash' && <CrashGame onBack={back} />}
    </Suspense>
  );
}
