// Entry point mounted by App: renders the Free Games lobby or one OpenPlay game (lazy-loaded per game type).
import React, { Suspense, lazy } from 'react';
import { useWallet } from '../../context/WalletContext.js';
import { FreeGamesPage } from './FreeGamesPage.js';
import { findOpenPlayGame } from './registry.js';
import './openplay.css';
import './games.css';

const CrashGame = lazy(() => import('./crash/CrashGame.js').then(m => ({ default: m.CrashGame })));
const KenoGame = lazy(() => import('./keno/KenoGame.js').then(m => ({ default: m.KenoGame })));
const PocketWheelGame = lazy(() => import('./table/PocketWheelGame.js').then(m => ({ default: m.PocketWheelGame })));
const RiverStonesGame = lazy(() => import('./step/RiverStonesGame.js').then(m => ({ default: m.RiverStonesGame })));
const SlotGame = lazy(() => import('./slots/SlotGame.js').then(m => ({ default: m.SlotGame })));
const HoldGame = lazy(() => import('./hold/HoldGame.js').then(m => ({ default: m.HoldGame })));

export const isOpenPlayView = (view: string): view is 'free-games' | `openplay-${string}` => view === 'free-games' || view.startsWith('openplay-');

export function OpenPlayView({ view }: { view: string }) {
  const { setActiveTab } = useWallet();
  const back = () => setActiveTab('free-games');
  const game = findOpenPlayGame(view);
  if (!game || game.status !== 'ready') return <FreeGamesPage />;
  return (
    <Suspense fallback={<div className="op-state" aria-busy="true"><div className="op-spinner" />Loading {game.name}…</div>}>
      {game.kind === 'crash' && <CrashGame key={game.id} gameId={game.id} onBack={back} />}
      {game.kind === 'keno' && <KenoGame key={game.id} gameId={game.id as 'lantern-draw' | 'comet-draw'} onBack={back} />}
      {game.kind === 'wheel' && <PocketWheelGame onBack={back} />}
      {game.kind === 'step' && <RiverStonesGame onBack={back} />}
      {game.kind === 'slot' && <SlotGame key={game.id} gameId={game.id} onBack={back} />}
      {game.kind === 'hold' && <HoldGame key={game.id} gameId={game.id} onBack={back} />}
    </Suspense>
  );
}
