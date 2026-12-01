import React, { useEffect, useRef, useState } from 'react';
import { Menu, MessageSquare, Ticket, Volume2, VolumeX, History, ShieldCheck, ChevronDown, Wallet, ArrowUpFromLine, LogOut, LayoutDashboard } from 'lucide-react';
import { Avatar } from '../ui/Glyph.js';
import { useWallet } from '../../context/WalletContext.js';
import { useSports } from '../../context/SportsContext.js';
import { ZhonLogo } from './ZhonLogo.js';
import { BalanceMenu } from './BalanceMenu.js';

export const Header: React.FC<{ onToggleSidebar: () => void; onOpenMobileMenu: () => void }> = ({
  onToggleSidebar,
  onOpenMobileMenu
}) => {
  const { user, balance, openWallet, setAuthMode, logout, activeTab, setActiveTab, soundEnabled, setSoundEnabled, setIsLedgerOpen, setIsProvablyFairOpen } = useWallet();
  const { slip, rightPanel, setRightPanel } = useSports();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const togglePanel = (p: 'betslip' | 'chat') => setRightPanel(rightPanel === p || (p === 'betslip' && rightPanel === 'mybets') ? null : p);

  return (
    <header className="sticky top-0 z-30 h-16 shrink-0 bg-ink-850 border-b border-ink-800 shadow-[0_4px_12px_rgba(0,0,0,0.25)]">
      <div className="h-full max-w-[1400px] mx-auto px-3 sm:px-5 flex items-center gap-2 sm:gap-3">
        <button onClick={onOpenMobileMenu} aria-label="Open menu" className="lg:hidden p-2 rounded-full text-ink-300 hover:text-white hover:bg-ink-700">
          <Menu className="w-5 h-5" />
        </button>

        <button onClick={() => setActiveTab('home')} aria-label="Zhon Bet home" className="shrink-0">
          <span className="sm:hidden"><ZhonLogo compact cut="var(--color-ink-850)" /></span>
          <span className="hidden sm:block"><ZhonLogo cut="var(--color-ink-850)" /></span>
        </button>

        {/* Wallet */}
        <div className="flex-1 flex justify-center min-w-0">
          {user && <div className="flex items-stretch rounded-md bg-ink-950 shadow-inner">
            <BalanceMenu />
            <button
              onClick={() => openWallet('deposit')}
              className="px-3 sm:px-4 rounded-r-md bg-brand hover:bg-brand-hover text-ink-950 text-sm font-extrabold transition-colors"
            >
              Deposit
            </button>
          </div>}
        </div>

        {!user && (
          <div className="flex items-center gap-2">
            <button onClick={() => setAuthMode('login')} className="h-10 sm:h-11 px-3 sm:px-5 rounded-lg bg-ink-700 hover:bg-ink-600 text-sm font-bold text-white">Sign In</button>
            <button onClick={() => setAuthMode('register')} className="h-10 sm:h-11 px-3 sm:px-5 rounded-lg bg-brand hover:bg-brand-hover text-sm font-extrabold text-ink-950">Register</button>
          </div>
        )}

        <button
          onClick={() => togglePanel('chat')}
          aria-label="Live chat"
          className={`hidden sm:flex p-2 rounded-md transition-colors ${rightPanel === 'chat' ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-white hover:bg-ink-700'}`}
        >
          <MessageSquare className="w-5 h-5" />
        </button>
        <button
          onClick={() => togglePanel('betslip')}
          aria-label="Bet slip"
          className={`relative hidden sm:flex p-2 rounded-md transition-colors ${rightPanel === 'betslip' || rightPanel === 'mybets' ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-white hover:bg-ink-700'}`}
        >
          <Ticket className="w-5 h-5" />
          {slip.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-brand text-ink-950 text-[10px] font-bold flex items-center justify-center">
              {slip.length}
            </span>
          )}
        </button>

        {user?.role === 'admin' && (
          <button onClick={() => setActiveTab('admin')} className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded-md bg-brand/10 border border-brand/30 text-brand text-xs font-extrabold hover:bg-brand/20">
            <LayoutDashboard className="w-4 h-4" /> Admin
          </button>
        )}

        {user?.role === 'agent' && (
          <button onClick={() => setActiveTab('agent')} className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded-md bg-brand/10 border border-brand/30 text-brand text-xs font-extrabold hover:bg-brand/20">
            <LayoutDashboard className="w-4 h-4" /> Agent
          </button>
        )}

        {/* User menu */}
        {user && <div className="relative" ref={menuRef}>
          <button onClick={() => setMenuOpen(o => !o)} className="flex items-center gap-1.5 p-1.5 rounded-md hover:bg-ink-700" aria-haspopup="menu" aria-expanded={menuOpen}>
            <Avatar value={user?.avatar ?? 'user'} size="md" />
            <ChevronDown className="hidden sm:block w-4 h-4 text-ink-400" />
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 mt-2 w-56 rounded-lg bg-ink-800 border border-ink-700 shadow-2xl p-1.5 z-50">
              <div className="px-3 py-2 border-b border-ink-700 mb-1">
                <div className="text-sm font-bold text-white truncate">{user?.username ?? 'Guest'}</div>
                <div className="text-xs text-ink-400 tabular-nums">{user?.phone}{user?.role === 'admin' && <span className="ml-1.5 rounded bg-brand px-1 py-px text-[9px] font-black text-ink-950">ADMIN</span>}</div>
              </div>
              {[
                ...(user?.role === 'admin' ? [{ icon: LayoutDashboard, label: 'Admin panel', on: () => setActiveTab('admin') }] : []),
                ...(user?.role === 'agent' ? [{ icon: LayoutDashboard, label: 'Agent dashboard', on: () => setActiveTab('agent') }] : []),
                { icon: Wallet, label: 'Deposit', on: () => openWallet('deposit') },
                { icon: ArrowUpFromLine, label: 'Withdraw', on: () => openWallet('withdraw') },
                { icon: History, label: 'Transactions', on: () => setIsLedgerOpen(true) },
                { icon: Ticket, label: 'My Bets', on: () => setRightPanel('mybets') },
                { icon: ShieldCheck, label: 'Provably Fair', on: () => setIsProvablyFairOpen(true) },
                { icon: soundEnabled ? Volume2 : VolumeX, label: soundEnabled ? 'Sound: On' : 'Sound: Off', on: () => setSoundEnabled(!soundEnabled) },
                { icon: LogOut, label: 'Sign out', on: logout }
              ].map(item => (
                <button
                  key={item.label}
                  role="menuitem"
                  onClick={() => { item.on(); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-semibold text-ink-300 hover:bg-ink-700 hover:text-white"
                >
                  <item.icon className="w-4 h-4" /> {item.label}
                </button>
              ))}
            </div>
          )}
        </div>}
      </div>
    </header>
  );
};
