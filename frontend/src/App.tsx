import React, { useState } from 'react';
import { X, ShieldCheck } from 'lucide-react';
import { WalletProvider, useWallet } from './context/WalletContext.js';
import { SportsProvider, useSports } from './context/SportsContext.js';
import { Sidebar } from './components/layout/Sidebar.js';
import { Header } from './components/layout/Header.js';
import { MobileNav } from './components/layout/MobileNav.js';
import { HomePage } from './components/pages/HomePage.js';
import { CasinoPage, GamePage } from './components/pages/CasinoPage.js';
import { OpenPlayView, isOpenPlayView } from './games/openplay/OpenPlayView.js';
import { SportsPage } from './components/pages/SportsPage.js';
import { BetSlip } from './components/sports/BetSlip.js';
import { LiveChat } from './components/LiveChat.js';
import { LedgerModal } from './components/LedgerModal.js';
import { ProvablyFairModal } from './components/ProvablyFairModal.js';
import { DepositModal } from './components/DepositModal.js';
import { AuthModal } from './components/AuthModal.js';
import { AdminPanel } from './components/admin/AdminPanel.js';
import { AgentPanel } from './components/agent/AgentPanel.js';
import { ToastContainer } from './components/ToastContainer.js';

const RightPanel: React.FC = () => {
  const { rightPanel, setRightPanel } = useSports();
  if (!rightPanel) return null;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/50 xl:hidden" onClick={() => setRightPanel(null)} />
      <aside className="fixed xl:sticky right-0 top-0 z-50 xl:z-20 h-[calc(100vh-4rem)] lg:h-screen xl:h-screen w-full sm:w-[360px] xl:w-[340px] shrink-0 bg-ink-900 xl:bg-ink-950 border-l border-ink-800 flex flex-col">
        {rightPanel === 'chat' ? (
          <>
            <div className="flex items-center justify-between px-4 h-14 border-b border-ink-700 shrink-0">
              <span className="text-sm font-bold text-white">Live Chat</span>
              <button onClick={() => setRightPanel(null)} aria-label="Close chat" className="p-2 rounded-md text-ink-400 hover:text-white hover:bg-ink-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden p-3">
              <LiveChat />
            </div>
          </>
        ) : (
          <BetSlip />
        )}
      </aside>
    </>
  );
};

const Shell: React.FC = () => {
  const { activeTab, user } = useWallet();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  if (activeTab === 'agent' && user?.role === 'agent') {
    return (
      <>
        <AdminBoundary><AgentPanel /></AdminBoundary>
        <ToastContainer />
      </>
    );
  }

  if (activeTab === 'admin' && user?.role === 'admin') {
    return (
      <>
        <AdminBoundary><AdminPanel /></AdminBoundary>
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-ink-900 text-slate-100 flex">
      <Sidebar collapsed={collapsed} mobileOpen={mobileMenu} onCloseMobile={() => setMobileMenu(false)} onToggle={() => setCollapsed(c => !c)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header onToggleSidebar={() => setCollapsed(c => !c)} onOpenMobileMenu={() => setMobileMenu(true)} />

        <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-5 py-5 pb-24 lg:pb-8">
          {activeTab === 'home' && <HomePage />}
          {activeTab === 'casino' && <CasinoPage />}
          {activeTab !== 'home' && activeTab !== 'casino' && activeTab !== 'sports' && activeTab !== 'admin' && activeTab !== 'agent' && !isOpenPlayView(activeTab) && <GamePage gameId={activeTab} />}
          {activeTab === 'admin' && <AdminGate />}
          {activeTab === 'agent' && <AgentGate />}
          {activeTab === 'sports' && <SportsPage />}
          {isOpenPlayView(activeTab) && <OpenPlayView view={activeTab} />}
        </main>

        <footer className="border-t border-ink-800 bg-ink-950 px-5 py-6 pb-24 lg:pb-6">
          <div className="max-w-[1400px] mx-auto flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-ink-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-win" />
              Provably fair RNG (HMAC-SHA256) · Football data by football-data.org
            </div>
            <div className="flex items-center gap-3">
              <span className="px-2 py-0.5 rounded bg-brand/10 text-brand border border-brand/20 font-bold">18+</span>
              Play responsibly
            </div>
          </div>
        </footer>
      </div>

      <RightPanel />
      <MobileNav onOpenMenu={() => setMobileMenu(true)} />

      <LedgerModal />
      <ProvablyFairModal />
      <DepositModal />
      <AuthModal />
      <ToastContainer />
    </div>
  );
};

/** Keeps a crash in one admin view from blanking the whole app. */
class AdminBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('[admin]', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen grid place-items-center bg-ink-900 p-6 text-center">
        <div>
          <h1 className="text-xl font-extrabold text-white">The admin panel hit an error</h1>
          <p className="mt-1 text-sm text-ink-400">{this.state.error.message}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={() => this.setState({ error: null })} className="rounded-md bg-brand px-4 py-2 text-sm font-bold text-ink-950">Try again</button>
            <button onClick={() => { window.location.hash = 'home'; window.location.reload(); }} className="rounded-md bg-ink-700 px-4 py-2 text-sm font-bold text-white">Back to site</button>
          </div>
        </div>
      </div>
    );
  }
}

/** Admins get the full-screen panel; everyone else is sent home. */
const AdminGate: React.FC = () => {
  const { user, authReady, setActiveTab, setAuthMode } = useWallet();
  React.useEffect(() => {
    if (!authReady) return;
    if (!user) { setAuthMode('login'); }
    else if (user.role !== 'admin') setActiveTab('home');
  }, [authReady, user, setActiveTab, setAuthMode]);
  return <p className="py-20 text-center text-sm text-ink-400">Admin access required — sign in with an admin account.</p>;
};

/** Agents get their claim dashboard; everyone else is sent home. */
const AgentGate: React.FC = () => {
  const { user, authReady, setActiveTab, setAuthMode } = useWallet();
  React.useEffect(() => {
    if (!authReady) return;
    if (!user) setAuthMode('login');
    else if (user.role !== 'agent') setActiveTab('home');
  }, [authReady, user, setActiveTab, setAuthMode]);
  return <p className="py-20 text-center text-sm text-ink-400">Agent access required — sign in with your agent email.</p>;
};

export default function App() {
  return (
    <WalletProvider>
      <SportsProvider>
        <Shell />
      </SportsProvider>
    </WalletProvider>
  );
}
