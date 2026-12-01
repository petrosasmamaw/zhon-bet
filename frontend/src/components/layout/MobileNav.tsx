import React from 'react';
import { Menu, Gem, Ticket, Trophy, MessageSquare } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';
import { useSports } from '../../context/SportsContext.js';

export const MobileNav: React.FC<{ onOpenMenu: () => void }> = ({ onOpenMenu }) => {
  const { activeTab, setActiveTab } = useWallet();
  const { slip, rightPanel, setRightPanel } = useSports();

  const items = [
    { label: 'Browse', icon: Menu, active: false, on: onOpenMenu },
    { label: 'Casino', icon: Gem, active: activeTab !== 'sports' && !rightPanel, on: () => { setRightPanel(null); setActiveTab('home'); } },
    { label: 'Bets', icon: Ticket, active: rightPanel === 'betslip' || rightPanel === 'mybets', on: () => setRightPanel(rightPanel === 'betslip' ? null : 'betslip'), count: slip.length },
    { label: 'Sports', icon: Trophy, active: activeTab === 'sports' && !rightPanel, on: () => { setRightPanel(null); setActiveTab('sports'); } },
    { label: 'Chat', icon: MessageSquare, active: rightPanel === 'chat', on: () => setRightPanel(rightPanel === 'chat' ? null : 'chat') }
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-ink-850 border-t border-ink-700 grid grid-cols-5">
      {items.map(it => (
        <button
          key={it.label}
          onClick={it.on}
          className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${it.active ? 'text-white' : 'text-ink-400'}`}
        >
          <it.icon className="w-5 h-5" />
          {it.label}
          {!!it.count && (
            <span className="absolute top-1.5 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-brand text-ink-950 text-[10px] font-bold flex items-center justify-center">
              {it.count}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
};
