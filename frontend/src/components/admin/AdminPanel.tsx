import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, ArrowDownToLine, ArrowUpFromLine, Users, Dices, Trophy, Gamepad2, Settings as Cog, ScrollText, ArrowLeft,
  Wallet, TrendingUp, Activity, UserPlus, Database, Save, Plus, Trash2, Megaphone, ShieldAlert, Coins, Image as ImageIcon, UserCog, Percent, Ticket, Gift
} from 'lucide-react';
import { CouponsView } from './AdminCoupons.js';
import { BonusesView } from './AdminBonuses.js';
import { AgentsView } from './AdminAgents.js';
import { useWallet, type GameSetting } from '../../context/WalletContext.js';
import { audio } from '../../utils/audio.js';
import { GAMES } from '../casino/games.js';
import { Avatar } from '../ui/Glyph.js';
import { Btn, Card, Kpi, Table, Td, money, useAdminAction, useAdminData } from './ui.js';
import { BetsView, LogsView, PaymentsView, SportsView } from './AdminViews.js';
import { UserDrawer, UsersView } from './AdminUsers.js';
import { AnnouncementsView } from './AdminAnnouncements.js';
import { GameControlModal, LiveCell } from './AdminGameControl.js';

type Section = 'dashboard' | 'agents' | 'coupons' | 'bonuses' | 'announcements' | 'deposits' | 'withdrawals' | 'users' | 'bets' | 'sports' | 'games' | 'settings' | 'logs';
type Stat = { bets: number; wagered: number; paid: number; ggr: number };
interface Dashboard {
  users: { total: number; new24h: number; active24h: number; banned: number; online: number };
  balances: number;
  agents?: { count: number; float: number };
  fees?: { company: number; agents: number; today: number };
  payments: { pendingDeposits: number; pendingDepositSum: number; pendingWithdrawals: number; pendingWithdrawalSum: number; deposits: number; withdrawals: number };
  casino: { wagered: number; paid: number; ggr: number };
  day: { wagered: number; paid: number; deposits: number; withdrawals: number; bets: number; ggr: number };
  sports: { open: number; openStake: number };
  games: Record<string, Stat>;
  daily: { date: number | string; deposits: number; withdrawals: number; ggr: number }[];
  persistent: boolean;
}
interface PaymentMethod { id: string; name: string; account: string; holder: string; enabled: boolean }
interface Settings {
  games: Record<string, GameSetting>;
  payments: { methods: PaymentMethod[]; minDeposit: number; maxDeposit: number; minWithdraw: number; maxWithdraw: number; feePct: number; agentPct: number; keepBalance: number };
  maintenance: { enabled: boolean; message: string };
}

const gameName = (id: string) => (id === 'sports' ? 'Sports betting' : id === 'jetx' ? 'SkyJet' : GAMES.find(g => g.id === id)?.name ?? id);

export const AdminPanel: React.FC = () => {
  const { user, setActiveTab, socket, addToast } = useWallet();
  const [section, setSection] = useState<Section>('dashboard');
  const [drawer, setDrawer] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const { data: dash, reload } = useAdminData<Dashboard>('/api/admin/dashboard', 10_000);

  // Real-time: new deposit/withdraw requests and other admin events
  useEffect(() => {
    if (!socket) return;
    const onPay = (p: { kind: string; amount: number; username: string; method: string }) => {
      audio.playCashout();
      addToast({ type: 'info', title: `New ${p.kind} request`, message: `${p.username} · ${money(p.amount)} via ${p.method}` });
      reload(); setTick(t => t + 1);
    };
    const onEvent = (e: { message: string }) => { addToast({ type: 'info', title: 'Admin', message: e.message }); reload(); };
    socket.on('admin:payment', onPay);
    socket.on('admin:event', onEvent);
    return () => { socket.off('admin:payment', onPay); socket.off('admin:event', onEvent); };
  }, [socket, addToast, reload]);

  const nav: { id: Section; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'deposits', label: 'Deposits', icon: ArrowDownToLine, badge: dash?.payments.pendingDeposits },
    { id: 'withdrawals', label: 'Withdrawals', icon: ArrowUpFromLine, badge: dash?.payments.pendingWithdrawals },
    { id: 'users', label: 'Players', icon: Users },
    { id: 'agents', label: 'Agents', icon: UserCog },
    { id: 'coupons', label: 'Coupons', icon: Ticket },
    { id: 'bonuses', label: 'Bonus progress', icon: Gift },
    { id: 'bets', label: 'Casino bets', icon: Dices },
    { id: 'sports', label: 'Sports slips', icon: Trophy, badge: dash?.sports.open },
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'announcements', label: 'Announcements', icon: ImageIcon },
    { id: 'settings', label: 'Payments & site', icon: Cog },
    { id: 'logs', label: 'Audit log', icon: ScrollText }
  ];
  const go = (s: Section) => { setSection(s); window.scrollTo({ top: 0 }); };
  const current = nav.find(n => n.id === section)!;

  return (
    <div className="min-h-screen bg-ink-900 text-slate-100 lg:flex">
      <aside className="hidden lg:flex sticky top-0 h-screen w-60 shrink-0 flex-col border-r border-ink-800 bg-ink-950">
        <div className="flex h-16 items-center gap-2 px-5 border-b border-ink-800">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-ink-950"><ShieldAlert className="w-4 h-4" /></span>
          <div><div className="text-sm font-black text-white leading-none">ZHON BET</div><div className="text-[10px] font-bold uppercase tracking-widest text-brand">Back office</div></div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {nav.map(n => (
            <button key={n.id} onClick={() => go(n.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors ${section === n.id ? 'bg-ink-700 text-white' : 'text-ink-300 hover:bg-ink-800 hover:text-white'}`}>
              <n.icon className={`w-4 h-4 ${section === n.id ? 'text-brand' : ''}`} />{n.label}
              {!!n.badge && <span className="ml-auto rounded-full bg-amber-500 px-2 text-[11px] font-black text-ink-950">{n.badge}</span>}
            </button>
          ))}
        </nav>
        <button onClick={() => setActiveTab('home')} className="m-3 flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2.5 text-sm font-bold text-ink-300 hover:text-white">
          <ArrowLeft className="w-4 h-4" />Back to site
        </button>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-900/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button onClick={() => setActiveTab('home')} className="lg:hidden rounded-md p-2 text-ink-300 hover:bg-ink-800" aria-label="Back to site"><ArrowLeft className="w-5 h-5" /></button>
            <h1 className="text-lg font-extrabold text-white">{current.label}</h1>
            {dash && <span className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${dash.persistent ? 'bg-win/10 text-win' : 'bg-amber-500/10 text-amber-300'}`}>
              <Database className="w-3 h-3" />{dash.persistent ? 'Database connected' : 'Memory only — set DATABASE_URL'}
            </span>}
            <div className="ml-auto flex items-center gap-2">
              {user && <Avatar value={user.avatar} size="sm" />}
              <div className="hidden sm:block text-right leading-tight">
                <div className="text-sm font-bold text-white">{user?.username}</div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-brand">Administrator</div>
              </div>
            </div>
          </div>
          <div className="lg:hidden flex gap-1 overflow-x-auto no-scrollbar px-3 pb-2">
            {nav.map(n => (
              <button key={n.id} onClick={() => go(n.id)}
                className={`shrink-0 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${section === n.id ? 'bg-ink-700 text-white' : 'bg-ink-800 text-ink-300'}`}>
                <n.icon className="w-3.5 h-3.5" />{n.label}
                {!!n.badge && <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-black text-ink-950">{n.badge}</span>}
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
          {section === 'dashboard' && <DashboardView d={dash} go={go} />}
          {section === 'deposits' && <PaymentsView key={`d${tick}`} kind="deposit" onUser={setDrawer} />}
          {section === 'withdrawals' && <PaymentsView key={`w${tick}`} kind="withdraw" onUser={setDrawer} />}
          {section === 'users' && <UsersView onUser={setDrawer} />}
          {section === 'agents' && <AgentsView />}
          {section === 'coupons' && <CouponsView />}
          {section === 'bonuses' && <BonusesView />}
          {section === 'bets' && <BetsView onUser={setDrawer} />}
          {section === 'sports' && <SportsView onUser={setDrawer} />}
          {section === 'games' && <GamesView stats={dash?.games} />}
          {section === 'announcements' && <AnnouncementsView />}
          {section === 'settings' && <SettingsView />}
          {section === 'logs' && <LogsView />}
        </main>
      </div>
      {drawer && <UserDrawer id={drawer} onClose={() => { setDrawer(null); reload(); }} />}
    </div>
  );
};

// ---------- Dashboard ----------
const DashboardView: React.FC<{ d: Dashboard | null; go: (s: Section) => void }> = ({ d, go }) => {
  if (!d) return <p className="py-20 text-center text-sm text-ink-400">Loading dashboard…</p>;
  const max = Math.max(1, ...d.daily.flatMap(x => [x.deposits, x.withdrawals, Math.abs(x.ggr)]));
  const games = Object.entries(d.games).sort((a, b) => b[1].wagered - a[1].wagered);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Pending deposits" icon={ArrowDownToLine} tone="warn" value={d.payments.pendingDeposits} sub={money(d.payments.pendingDepositSum)} onClick={() => go('deposits')} />
        <Kpi label="Pending withdrawals" icon={ArrowUpFromLine} tone="loss" value={d.payments.pendingWithdrawals} sub={money(d.payments.pendingWithdrawalSum)} onClick={() => go('withdrawals')} />
        <Kpi label="GGR today" icon={TrendingUp} tone={d.day.ggr >= 0 ? 'win' : 'loss'} value={money(d.day.ggr)} sub={`${d.day.bets} bets · ${money(d.day.wagered)} wagered`} />
        <Kpi label="Players" icon={Users} tone="info" value={d.users.total} sub={`${d.users.online} online · ${d.users.active24h} active 24h`} onClick={() => go('users')} />
        <Kpi label="Deposits today" icon={Wallet} tone="win" value={money(d.day.deposits)} sub={`All time ${money(d.payments.deposits)}`} />
        <Kpi label="Withdrawals today" icon={Coins} tone="warn" value={money(d.day.withdrawals)} sub={`All time ${money(d.payments.withdrawals)}`} />
        <Kpi label="Casino GGR (all)" icon={Activity} tone="brand" value={money(d.casino.ggr)} sub={`${money(d.casino.wagered)} in · ${money(d.casino.paid)} out`} />
        <Kpi label="Fee revenue (company)" icon={Percent} tone="win" value={money(d.fees?.company ?? 0)} sub={`today ${money(d.fees?.today ?? 0)} · agents earned ${money(d.fees?.agents ?? 0)}`} />
        <Kpi label="Agents float" icon={UserCog} tone="info" value={money(d.agents?.float ?? 0)} sub={`${d.agents?.count ?? 0} agents`} onClick={() => go('agents')} />
        <Kpi label="Open sports slips" icon={Trophy} tone="info" value={d.sports.open} sub={`${money(d.sports.openStake)} staked`} onClick={() => go('sports')} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Last 7 days" right={<div className="flex gap-3 text-[11px] font-bold text-ink-400">
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-win" />Deposits</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-amber-400" />Withdrawals</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-brand" />GGR</span>
        </div>}>
          <div className="flex h-56 items-end gap-2 sm:gap-4">
            {d.daily.map(x => (
              <div key={String(x.date)} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-48 w-full items-end justify-center gap-0.5 sm:gap-1">
                  {[['bg-win', x.deposits], ['bg-amber-400', x.withdrawals], [x.ggr >= 0 ? 'bg-brand' : 'bg-red-500', Math.abs(x.ggr)]].map(([c, v], i) => (
                    <div key={i} title={money(v as number)} className={`w-1/4 max-w-[18px] rounded-t ${c}`} style={{ height: `${Math.max(2, ((v as number) / max) * 100)}%` }} />
                  ))}
                </div>
                <span className="text-[10px] font-bold text-ink-400">{new Date(x.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Player funds" right={<UserPlus className="w-4 h-4 text-ink-500" />}>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ['Total player balances', money(d.balances)], ['New players 24h', d.users.new24h],
              ['Suspended', d.users.banned], ['Online now', d.users.online],
              ['Wagered today', money(d.day.wagered)], ['Paid today', money(d.day.paid)]
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-ink-900 p-3">
                <dt className="text-[11px] font-bold uppercase tracking-widest text-ink-500">{k}</dt>
                <dd className="mt-1 text-lg font-black tabular-nums text-white">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card pad={false} title="Game performance">
        <Table empty={!games.length} head={['Game', 'Bets', 'Wagered', 'Paid out', 'GGR', 'Actual RTP']}>
          {games.map(([id, s]) => (
            <tr key={id}>
              <Td className="font-bold text-white">{gameName(id)}</Td>
              <Td><LiveCell id={id} /></Td>
              <Td className="tabular-nums text-ink-300">{s.bets}</Td>
              <Td className="tabular-nums text-ink-200">{money(s.wagered)}</Td>
              <Td className="tabular-nums text-ink-200">{money(s.paid)}</Td>
              <Td className={`font-bold tabular-nums ${s.ggr >= 0 ? 'text-win' : 'text-red-300'}`}>{money(s.ggr)}</Td>
              <Td className="tabular-nums text-ink-300">{s.wagered ? `${((s.paid / s.wagered) * 100).toFixed(1)}%` : '—'}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
};

// ---------- Games control ----------
const Toggle: React.FC<{ on: boolean; onChange: (v: boolean) => void; label?: string }> = ({ on, onChange, label }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-win' : 'bg-ink-600'}`}>
    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
  </button>
);
const NumIn: React.FC<{ value: number; onChange: (n: number) => void }> = ({ value, onChange }) => (
  <input type="number" step="0.01" min={0} value={value} onChange={e => onChange(Number(e.target.value))}
    className="w-28 rounded-md border border-ink-700 bg-ink-950 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-white outline-none focus:border-brand" />
);

function useSettings() {
  const { data: res, reload } = useAdminData<{ settings: Settings }>('/api/admin/settings', 0);
  const data = res?.settings ?? null;
  const [draft, setDraft] = useState<Settings | null>(null);
  useEffect(() => { if (data) setDraft(structuredClone(data)); }, [data]);
  const dirty = !!data && !!draft && JSON.stringify(data) !== JSON.stringify(draft);
  return { draft, setDraft, dirty, reload, reset: () => data && setDraft(structuredClone(data)) };
}

const SaveBar: React.FC<{ dirty: boolean; busy: boolean; onSave: () => void; onReset: () => void }> = ({ dirty, busy, onSave, onReset }) => (
  <>
    <Btn disabled={!dirty} onClick={onReset}>Discard</Btn>
    <Btn tone="brand" disabled={!dirty || busy} onClick={onSave}><Save className="w-3.5 h-3.5" />Save changes</Btn>
  </>
);

const GamesView: React.FC<{ stats?: Record<string, Stat> }> = ({ stats }) => {
  const { draft, setDraft, dirty, reload, reset } = useSettings();
  const { run, busy } = useAdminAction();
  const [ctl, setCtl] = useState<string | null>(null);
  if (!draft) return <p className="py-20 text-center text-sm text-ink-400">Loading…</p>;
  const set = (id: string, patch: Partial<GameSetting>) => setDraft({ ...draft, games: { ...draft.games, [id]: { ...draft.games[id], ...patch } } });
  const save = async () => { if (await run('/api/admin/settings', { games: draft.games, maintenance: draft.maintenance }, 'Game settings saved', 'PUT')) reload(); };

  return (
    <>
      <Card title={<span className="flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-amber-300" />Site maintenance</span>} right={<SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} />}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Toggle on={draft.maintenance.enabled} label="Maintenance mode" onChange={v => setDraft({ ...draft, maintenance: { ...draft.maintenance, enabled: v } })} />
            <span className={`text-sm font-bold ${draft.maintenance.enabled ? 'text-amber-300' : 'text-ink-300'}`}>{draft.maintenance.enabled ? 'All games closed' : 'Games open'}</span>
          </div>
          <input value={draft.maintenance.message} onChange={e => setDraft({ ...draft, maintenance: { ...draft.maintenance, message: e.target.value } })}
            placeholder="Message shown to players" className="flex-1 rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-brand" />
        </div>
      </Card>

      <Card pad={false} title="Games, limits & payout caps">
        <p className="border-b border-ink-700/60 px-4 py-2.5 text-xs text-ink-400">Results are provably fair and can't be altered. Control exposure with open/close, bet limits and the max payout per round.</p>
        <Table head={['Game', 'Live', 'Open', 'Min bet', 'Max bet', 'Max payout', 'Bets', 'GGR', '']}>
          {Object.entries(draft.games).map(([id, g]) => (
            <tr key={id} className={g.enabled ? '' : 'opacity-60'}>
              <Td className="font-bold text-white">{gameName(id)}</Td>
              <Td><Toggle on={g.enabled} label={`${gameName(id)} open`} onChange={v => set(id, { enabled: v })} /></Td>
              <Td><NumIn value={g.minBet} onChange={n => set(id, { minBet: n })} /></Td>
              <Td><NumIn value={g.maxBet} onChange={n => set(id, { maxBet: n })} /></Td>
              <Td><NumIn value={g.maxPayout} onChange={n => set(id, { maxPayout: n })} /></Td>
              <Td className="tabular-nums text-ink-300">{stats?.[id]?.bets ?? 0}</Td>
              <Td className={`font-bold tabular-nums ${(stats?.[id]?.ggr ?? 0) >= 0 ? 'text-win' : 'text-red-300'}`}>{money(stats?.[id]?.ggr ?? 0)}</Td>
              <Td><Btn tone="brand" onClick={() => setCtl(id)}>Control</Btn></Td>
            </tr>
          ))}
        </Table>
      </Card>
      {ctl && draft.games[ctl] && (
        <GameControlModal id={ctl} name={gameName(ctl)} g={draft.games[ctl]} stat={stats?.[ctl]} onClose={() => setCtl(null)} onSaved={reload} />
      )}
    </>
  );
};

// ---------- Payment methods, limits, announcements ----------
const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-white outline-none focus:border-brand';

const SettingsView: React.FC = () => {
  const { draft, setDraft, dirty, reload, reset } = useSettings();
  const { run, busy } = useAdminAction();
  const [msg, setMsg] = useState('');
  if (!draft) return <p className="py-20 text-center text-sm text-ink-400">Loading…</p>;
  const p = draft.payments;
  const setP = (patch: Partial<Settings['payments']>) => setDraft({ ...draft, payments: { ...p, ...patch } });
  const setM = (i: number, patch: Partial<PaymentMethod>) => setP({ methods: p.methods.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const save = async () => { if (await run('/api/admin/settings', { payments: draft.payments }, 'Payment settings saved', 'PUT')) reload(); };

  return (
    <>
      <Card title="Payment methods" right={<>
        <Btn onClick={() => setP({ methods: [...p.methods, { id: `m${Date.now().toString(36)}`, name: 'New method', account: '', holder: '', enabled: false }] })}><Plus className="w-3.5 h-3.5" />Add method</Btn>
        <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} />
      </>}>
        <p className="mb-3 text-xs text-ink-400">Players see these accounts when depositing. Replace the placeholder numbers with your real receiving accounts.</p>
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {p.methods.map((m, i) => (
            <div key={m.id} className={`rounded-lg border p-3 ${m.enabled ? 'border-ink-600 bg-ink-900' : 'border-ink-800 bg-ink-900/50'}`}>
              <div className="flex items-center gap-2">
                <input value={m.name} onChange={e => setM(i, { name: e.target.value })} className="flex-1 bg-transparent text-sm font-extrabold text-white outline-none" aria-label="Method name" />
                <Toggle on={m.enabled} label={`${m.name} enabled`} onChange={v => setM(i, { enabled: v })} />
                <button onClick={() => setP({ methods: p.methods.filter((_, j) => j !== i) })} aria-label="Remove method" className="rounded p-1.5 text-ink-500 hover:bg-red-500/10 hover:text-red-300"><Trash2 className="w-4 h-4" /></button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="text-[11px] font-bold uppercase tracking-widest text-ink-500">Account / phone<input value={m.account} onChange={e => setM(i, { account: e.target.value })} className={`${field} mt-1 font-mono`} /></label>
                <label className="text-[11px] font-bold uppercase tracking-widest text-ink-500">Account holder<input value={m.holder} onChange={e => setM(i, { holder: e.target.value })} className={`${field} mt-1`} /></label>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Transaction limits" right={<SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} />}>
          <div className="grid grid-cols-2 gap-3">
            {([['minDeposit', 'Min deposit'], ['maxDeposit', 'Max deposit'], ['minWithdraw', 'Min withdrawal'], ['maxWithdraw', 'Max withdrawal'], ['keepBalance', 'Keep in account (min balance)'], ['feePct', 'Customer fee %'], ['agentPct', 'Agent share %']] as const).map(([k, label]) => (
              <label key={k} className="text-[11px] font-bold uppercase tracking-widest text-ink-500">{label}
                <input type="number" min={0} value={p[k]} onChange={e => setP({ [k]: Number(e.target.value) })} className={`${field} mt-1 tabular-nums`} />
              </label>
            ))}
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Megaphone className="w-4 h-4 text-brand" />Announcement</span>}>
          <p className="mb-2 text-xs text-ink-400">Posts a highlighted system message to the live chat for everyone online.</p>
          <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (msg.trim() && await run('/api/admin/announce', { message: msg.trim() }, 'Announcement sent')) setMsg(''); }}>
            <input value={msg} onChange={e => setMsg(e.target.value)} maxLength={280} placeholder="e.g. Weekend deposit bonus is live!" className={field} />
            <Btn tone="brand" size="md" disabled={!msg.trim() || busy}>Send</Btn>
          </form>
        </Card>
      </div>
    </>
  );
};
