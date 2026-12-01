import React, { useState } from 'react';
import { X, Plus, Minus, Ban, ShieldCheck, KeyRound, UserCog, Phone, Calendar, Clock } from 'lucide-react';
import type { SportsBet, WalletTransaction } from '../../types.js';
import { Avatar } from '../ui/Glyph.js';
import { StatusPill, type PaymentRequest } from '../DepositModal.js';
import { ActionDialog, Btn, Card, Chips, SearchBox, Table, Td, money, useAdminAction, useAdminData, when, type DialogField } from './ui.js';

interface AdminUser {
  id: string; username: string; avatar: string; phone: string; role: 'user' | 'admin'; status: 'active' | 'banned';
  balance: number; createdAt: number; lastLoginAt?: number; wagered: number; won: number; deposited: number; withdrawn: number;
}

export const UsersView: React.FC<{ onUser: (id: string) => void }> = ({ onUser }) => {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | 'active' | 'banned'>('');
  const { data, loading } = useAdminData<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}&status=${status}`, 15_000);
  const list = data?.users ?? [];
  return (
    <Card pad={false} title={<>Players <span className="text-xs font-semibold text-ink-400">{list.length}</span></>} right={<>
      <SearchBox value={q} onChange={setQ} placeholder="Name or phone" />
      <Chips value={status} onChange={v => setStatus(v as typeof status)} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'banned', label: 'Banned' }]} />
    </>}>
      <Table loading={loading} empty={!list.length} head={['Player', 'Phone', 'Balance', 'Deposited', 'Withdrawn', 'Wagered', 'Player P/L', 'Joined', 'Status']}>
        {list.map(u => {
          const pl = u.won - u.wagered;
          return (
            <tr key={u.id} onClick={() => onUser(u.id)} className="cursor-pointer hover:bg-ink-700/30">
              <Td>
                <div className="flex items-center gap-2">
                  <Avatar value={u.avatar} size="sm" />
                  <span className="font-bold text-white">{u.username}</span>
                  {u.role === 'admin' && <span className="rounded bg-brand px-1 text-[9px] font-black text-ink-950">ADMIN</span>}
                </div>
              </Td>
              <Td className="tabular-nums text-ink-200">{u.phone}</Td>
              <Td className="font-black tabular-nums text-white">{money(u.balance)}</Td>
              <Td className="tabular-nums text-win">{money(u.deposited)}</Td>
              <Td className="tabular-nums text-amber-300">{money(u.withdrawn)}</Td>
              <Td className="tabular-nums text-ink-200">{money(u.wagered)}</Td>
              <Td className={`font-bold tabular-nums ${pl > 0 ? 'text-red-300' : 'text-win'}`}>{pl > 0 ? '+' : ''}{money(pl)}</Td>
              <Td className="whitespace-nowrap text-ink-400">{when(u.createdAt)}</Td>
              <Td><StatusPill status={u.status} /></Td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
};

interface Detail { user: AdminUser; transactions: WalletTransaction[]; payments: PaymentRequest[]; sports: SportsBet[] }
type DialogKind = 'credit' | 'debit' | 'password' | 'ban' | 'unban' | 'role';

/** Slide-over with everything about one player plus account actions. */
export const UserDrawer: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const { data, reload } = useAdminData<Detail>(`/api/admin/users/${id}`, 10_000);
  const { run } = useAdminAction();
  const [tab, setTab] = useState<'transactions' | 'payments' | 'sports'>('transactions');
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const u = data?.user;

  const dialogs: Record<DialogKind, { title: string; confirm: string; tone: 'brand' | 'win' | 'loss'; fields?: DialogField[]; message?: React.ReactNode; go: (v: Record<string, string>) => Promise<boolean> }> = {
    credit: { title: 'Add balance', confirm: 'Add funds', tone: 'win', fields: [{ name: 'amount', label: 'Amount', type: 'number', required: true }, { name: 'reason', label: 'Reason (logged)', required: true, placeholder: 'e.g. Bonus, manual deposit' }],
      go: v => run(`/api/admin/users/${id}/adjust`, { amount: Math.abs(Number(v.amount)), reason: v.reason }, 'Balance credited') },
    debit: { title: 'Remove balance', confirm: 'Remove funds', tone: 'loss', fields: [{ name: 'amount', label: 'Amount', type: 'number', required: true }, { name: 'reason', label: 'Reason (logged)', required: true, placeholder: 'e.g. Correction' }],
      go: v => run(`/api/admin/users/${id}/adjust`, { amount: -Math.abs(Number(v.amount)), reason: v.reason }, 'Balance debited') },
    password: { title: 'Reset password', confirm: 'Set password', tone: 'brand', fields: [{ name: 'password', label: 'New password', type: 'password', required: true, placeholder: 'At least 6 characters' }],
      message: 'The player is signed out of all devices.', go: v => run(`/api/admin/users/${id}/password`, { password: v.password }, 'Password changed') },
    ban: { title: `Suspend ${u?.username}?`, confirm: 'Suspend', tone: 'loss', fields: [{ name: 'reason', label: 'Reason', placeholder: 'Optional' }],
      message: 'They are signed out immediately and cannot log in. Their balance is kept.', go: v => run(`/api/admin/users/${id}/status`, { status: 'banned', reason: v.reason }, 'Player suspended') },
    unban: { title: `Reactivate ${u?.username}?`, confirm: 'Reactivate', tone: 'win', go: () => run(`/api/admin/users/${id}/status`, { status: 'active' }, 'Player reactivated') },
    role: { title: u?.role === 'admin' ? 'Remove admin rights?' : 'Make this player an admin?', confirm: 'Confirm', tone: 'brand',
      message: u?.role === 'admin' ? 'They lose access to this panel.' : 'Admins can approve payments and change balances.',
      go: () => run(`/api/admin/users/${id}/role`, { role: u?.role === 'admin' ? 'user' : 'admin' }, 'Role updated') }
  };
  const d = dialog ? dialogs[dialog] : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <aside onClick={e => e.stopPropagation()} className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-ink-700 bg-ink-900 shadow-2xl animate-[og-pop_.2s_ease-out]">
        <header className="flex items-center gap-3 border-b border-ink-700 px-5 py-4">
          {u && <Avatar value={u.avatar} size="md" />}
          <div className="min-w-0">
            <div className="flex items-center gap-2"><h2 className="truncate text-lg font-extrabold text-white">{u?.username ?? 'Loading…'}</h2>{u && <StatusPill status={u.status} />}</div>
            {u && <div className="flex flex-wrap gap-x-3 text-xs text-ink-400">
              <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{u.phone}</span>
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />joined {when(u.createdAt)}</span>
              <span className="flex items-center gap-1"><Clock className="w-3 h-3" />last login {when(u.lastLoginAt)}</span>
            </div>}
          </div>
          <button onClick={onClose} aria-label="Close" className="ml-auto rounded-md p-2 text-ink-400 hover:bg-ink-700 hover:text-white"><X className="w-5 h-5" /></button>
        </header>

        {u && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-xl bg-gradient-to-br from-ink-700 to-ink-800 p-4">
              <div className="text-xs font-bold uppercase tracking-widest text-ink-400">Balance</div>
              <div className="text-3xl font-black text-white tabular-nums">{money(u.balance)}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn tone="win" onClick={() => setDialog('credit')}><Plus className="w-3.5 h-3.5" />Add</Btn>
                <Btn tone="loss" onClick={() => setDialog('debit')}><Minus className="w-3.5 h-3.5" />Remove</Btn>
                <Btn onClick={() => setDialog('password')}><KeyRound className="w-3.5 h-3.5" />Reset password</Btn>
                {u.status === 'active'
                  ? <Btn onClick={() => setDialog('ban')}><Ban className="w-3.5 h-3.5" />Suspend</Btn>
                  : <Btn onClick={() => setDialog('unban')}><ShieldCheck className="w-3.5 h-3.5" />Reactivate</Btn>}
                <Btn onClick={() => setDialog('role')}><UserCog className="w-3.5 h-3.5" />{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</Btn>
              </div>
            </div>

            <Chips value={tab} onChange={v => setTab(v as typeof tab)} options={[
              { value: 'transactions', label: `Transactions (${data.transactions.length})` },
              { value: 'payments', label: `Payments (${data.payments.length})` },
              { value: 'sports', label: `Sports (${data.sports.length})` }
            ]} />

            <div className="rounded-xl border border-ink-700/60 bg-ink-800">
              {tab === 'transactions' && (
                <Table empty={!data.transactions.length} head={['Time', 'Type', 'Game', 'Amount', 'Balance', 'Details']}>
                  {data.transactions.map(t => (
                    <tr key={t.id}>
                      <Td className="whitespace-nowrap text-xs text-ink-400">{when(t.timestamp)}</Td>
                      <Td className="text-xs font-bold uppercase text-ink-200">{t.type}</Td>
                      <Td className="text-xs text-ink-300">{t.game}</Td>
                      <Td className={`font-bold tabular-nums ${(t.profit ?? 0) >= 0 && t.type !== 'bet' ? 'text-win' : 'text-white'}`}>{money(t.amount)}</Td>
                      <Td className="tabular-nums text-ink-300">{money(t.balanceAfter)}</Td>
                      <Td className="max-w-[200px] truncate text-xs text-ink-400" title={t.details}>{t.details}</Td>
                    </tr>
                  ))}
                </Table>
              )}
              {tab === 'payments' && (
                <Table empty={!data.payments.length} head={['Time', 'Kind', 'Amount', 'Method', 'Ref / account', 'Status']}>
                  {data.payments.map(p => (
                    <tr key={p.id}>
                      <Td className="whitespace-nowrap text-xs text-ink-400">{when(p.createdAt)}</Td>
                      <Td className="text-xs font-bold capitalize text-white">{p.kind}</Td>
                      <Td className="font-bold tabular-nums text-white">{money(p.amount)}</Td>
                      <Td className="text-xs text-ink-300">{p.method}</Td>
                      <Td className="font-mono text-xs text-ink-300">{p.kind === 'deposit' ? p.reference : p.account}</Td>
                      <Td><StatusPill status={p.status} /></Td>
                    </tr>
                  ))}
                </Table>
              )}
              {tab === 'sports' && (
                <Table empty={!data.sports.length} head={['Placed', 'Type', 'Picks', 'Stake', 'Odds', 'Payout', 'Status']}>
                  {data.sports.map(s => (
                    <tr key={s.id}>
                      <Td className="whitespace-nowrap text-xs text-ink-400">{when(s.placedAt)}</Td>
                      <Td className="text-xs capitalize text-white">{s.type}</Td>
                      <Td className="max-w-[200px] truncate text-xs text-ink-300" title={s.selections.map(x => `${x.matchName}: ${x.selectionName}`).join('\n')}>{s.selections.map(x => x.selectionName).join(', ')}</Td>
                      <Td className="tabular-nums text-white">{money(s.stake)}</Td>
                      <Td className="tabular-nums text-ink-300">{s.totalOdds.toFixed(2)}</Td>
                      <Td className="tabular-nums text-win">{money(s.payout)}</Td>
                      <Td><StatusPill status={s.status} /></Td>
                    </tr>
                  ))}
                </Table>
              )}
            </div>
          </div>
        )}
      </aside>
      {d && <ActionDialog title={d.title} confirm={d.confirm} tone={d.tone} fields={d.fields} message={d.message}
        onClose={() => setDialog(null)} onSubmit={async v => { const ok = await d.go(v); reload(); return ok; }} />}
    </div>
  );
};
