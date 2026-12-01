import React from 'react';
import { Home, Receipt, History, ShieldCheck, MessageSquare, X, LayoutGrid, ListCollapse, ListEnd, House, Spade, Volleyball, Star, Gamepad2 } from 'lucide-react';
import { BallIcon, LeagueIcon } from '../ui/Glyph.js';
import { useWallet, type AppView } from '../../context/WalletContext.js';
import { useSports, TOP5_ID, TOP5_CODES } from '../../context/SportsContext.js';

/** England, Spain, Italy, France, Germany first; the rest keep their order. */
const rank = (id: string) => { const i = TOP5_CODES.indexOf(id); return i < 0 ? 99 : i; };
import { GAMES } from '../casino/games.js';

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  collapsed: boolean;
  badge?: React.ReactNode;
  onClick: () => void;
}

const NavItem: React.FC<NavItemProps> = ({ icon, label, active, collapsed, badge, onClick }) => (
  <button
    onClick={onClick}
    title={collapsed ? label : undefined}
    className={`w-full flex items-center gap-3 rounded-md text-sm font-semibold transition-colors ${
      collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
    } ${active ? 'bg-ink-700 text-white' : 'text-ink-300 hover:bg-ink-800 hover:text-white'}`}
  >
    <span className="shrink-0 w-5 h-5 flex items-center justify-center">{icon}</span>
    {!collapsed && <span className="truncate">{label}</span>}
    {!collapsed && badge && <span className="ml-auto">{badge}</span>}
  </button>
);

const Group: React.FC<{ title: string; collapsed: boolean; children: React.ReactNode }> = ({ title, collapsed, children }) => (
  <div className="rounded-lg bg-ink-850 p-1.5 space-y-0.5">
    {!collapsed && <div className="px-3 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">{title}</div>}
    {children}
  </div>
);

export const Sidebar: React.FC<{ collapsed: boolean; mobileOpen: boolean; onCloseMobile: () => void; onToggle: () => void }> = ({
  collapsed,
  mobileOpen,
  onCloseMobile,
  onToggle
}) => {
  const { activeTab, setActiveTab, setIsLedgerOpen, setIsProvablyFairOpen } = useWallet();
  const { leagues, selectedLeague, setSelectedLeague, setRightPanel } = useSports();
  // On mobile the drawer is always full width
  const c = collapsed && !mobileOpen;

  const go = (view: AppView) => {
    setActiveTab(view);
    onCloseMobile();
    window.scrollTo({ top: 0 });
  };
  const isCasino = activeTab !== 'sports';
  const pills: { id: AppView; label: string; icon: typeof House; active: boolean; line?: boolean }[] = [
    { id: 'home', label: 'Home', icon: House, active: activeTab === 'home' },
    { id: 'casino', label: 'Casino', icon: Spade, active: activeTab !== 'home' && activeTab !== 'sports' },
    { id: 'sports', label: 'Sports', icon: Volleyball, active: activeTab === 'sports', line: true }
  ];

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={onCloseMobile} />}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen shrink-0 bg-ink-950 border-r border-ink-800 flex flex-col transition-[width,transform] duration-200
          ${mobileOpen ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0'} ${c ? 'lg:w-[72px]' : 'lg:w-60'}`}
      >
        {/* Top nav pill: sidebar toggle + Home / Casino / Sports */}
        <div className={`h-16 shrink-0 flex items-center border-b border-ink-800 ${c ? 'justify-center px-2' : 'px-3'}`}>
          <div className={`flex items-center gap-1 h-12 rounded-full bg-ink-900 border border-ink-800 shadow-inner ${c ? 'p-1' : 'w-full pl-1 pr-1.5'}`}>
            <button
              onClick={mobileOpen ? onCloseMobile : onToggle}
              aria-label={mobileOpen ? 'Close menu' : c ? 'Open sidebar' : 'Hide sidebar'}
              title={c ? 'Open sidebar' : 'Hide sidebar'}
              className="w-10 h-10 grid place-items-center rounded-full text-ink-300 hover:text-white hover:bg-ink-800 transition-colors"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : c ? <ListEnd className="w-5 h-5" /> : <ListCollapse className="w-5 h-5" />}
            </button>
            {!c && (
              <div className="ml-auto flex items-center gap-1">
                {pills.map(p => (
                  <button
                    key={p.id}
                    onClick={() => go(p.id)}
                    aria-label={p.label}
                    title={p.label}
                    aria-current={p.active ? 'page' : undefined}
                    className={`w-10 h-10 grid place-items-center rounded-full transition-colors ${p.active ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-white hover:bg-ink-800'}`}
                  >
                    <p.icon className="w-5 h-5" fill={p.active && !(p.line) ? 'currentColor' : 'none'} strokeWidth={p.active ? (p.line ? 2.5 : 1.5) : 2} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Collapsed: section icons stacked under the toggle */}
        {c && (
          <div className="flex flex-col items-center gap-1 py-2 border-b border-ink-800">
            {pills.map(p => (
              <button
                key={p.id}
                onClick={() => go(p.id)}
                aria-label={p.label}
                title={p.label}
                className={`w-10 h-10 grid place-items-center rounded-full transition-colors ${p.active ? 'bg-ink-700 text-white' : 'text-ink-300 hover:text-white hover:bg-ink-800'}`}
              >
                <p.icon className="w-5 h-5" fill={p.active && !(p.line) ? 'currentColor' : 'none'} strokeWidth={p.active ? (p.line ? 2.5 : 1.5) : 2} />
              </button>
            ))}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto no-scrollbar p-2 space-y-2">
          {isCasino ? (
            <>
              <Group title="Casino" collapsed={c}>
                <NavItem collapsed={c} icon={<Home className="w-4 h-4" />} label="Lobby" active={activeTab === 'home'} onClick={() => go('home')} />
                <NavItem collapsed={c} icon={<LayoutGrid className="w-4 h-4" />} label="All Games" active={activeTab === 'casino'} onClick={() => go('casino')} />
                <NavItem collapsed={c} icon={<Gamepad2 className="w-4 h-4" />} label="Free Games" active={activeTab === 'free-games' || activeTab.startsWith('openplay-')} onClick={() => go('free-games')} />
              </Group>
              <Group title="Originals" collapsed={c}>
                {GAMES.map(g => {
                  const Icon = g.icon;
                  return (
                    <NavItem key={g.id} collapsed={c} icon={<Icon className="w-4 h-4" />} label={g.name} active={activeTab === g.id} onClick={() => go(g.id)} />
                  );
                })}
              </Group>
            </>
          ) : (
            <>
              <Group title="Sports" collapsed={c}>
                <NavItem
                  collapsed={c}
                  icon={<BallIcon />}
                  label="Football"
                  active={selectedLeague === ''}
                  onClick={() => { setSelectedLeague(''); go('sports'); }}
                />
                <NavItem collapsed={c} icon={<Receipt className="w-4 h-4" />} label="My Bets" onClick={() => { setRightPanel('mybets'); onCloseMobile(); }} />
              </Group>
              <Group title="Top Leagues" collapsed={c}>
                <NavItem
                  collapsed={c}
                  icon={<Star className="w-4 h-4" />}
                  label="Top 5 Leagues"
                  active={selectedLeague === TOP5_ID}
                  badge={<span className="text-xs text-ink-400">{leagues.filter(l => TOP5_CODES.includes(l.id)).reduce((n, l) => n + l.matchCount, 0)}</span>}
                  onClick={() => { setSelectedLeague(TOP5_ID); go('sports'); }}
                />
                {[...leagues]
                  .sort((a, b) => rank(a.id) - rank(b.id))
                  .map(l => (
                  <NavItem
                    key={l.id}
                    collapsed={c}
                    icon={<LeagueIcon />}
                    label={l.name}
                    active={selectedLeague === l.id}
                    badge={l.matchCount > 0 ? <span className="text-xs text-ink-400">{l.matchCount}</span> : undefined}
                    onClick={() => { setSelectedLeague(l.id); go('sports'); }}
                  />
                ))}
              </Group>
            </>
          )}

          <Group title="More" collapsed={c}>
            <NavItem collapsed={c} icon={<History className="w-4 h-4" />} label="Transactions" onClick={() => { setIsLedgerOpen(true); onCloseMobile(); }} />
            <NavItem collapsed={c} icon={<ShieldCheck className="w-4 h-4" />} label="Provably Fair" onClick={() => { setIsProvablyFairOpen(true); onCloseMobile(); }} />
            <NavItem collapsed={c} icon={<MessageSquare className="w-4 h-4" />} label="Live Chat" onClick={() => { setRightPanel('chat'); onCloseMobile(); }} />
          </Group>
        </nav>
      </aside>
    </>
  );
};
