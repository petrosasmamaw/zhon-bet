import React, { useState } from 'react';
import { Ban, Coins, KeyRound, Loader2, Plus, ShieldCheck, UserCog, Wallet } from 'lucide-react';
import { StatusPill } from '../DepositModal.js';
import { ActionDialog, Btn, Card, Table, Td, money, useAdminAction, useAdminData, when } from './ui.js';

// ==========================================
// ADMIN · AGENT CONTROLLER — register agents (email + password), fund float, block, reset password
// ==========================================

interface AgentRow {
  id: string; username: string; email?: string; phone: string; status: 'active' | 'banned'; lastLoginAt?: number; createdAt: number;
  agent?: { holder: string; telebirr: string; cbe: string };
  float: number; completed: number; volume: number; companyFees: number; commission: number; commissionToday: number; open: number;
}

const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm text-white placeholder:text-ink-600 outline-none focus:border-brand';
const EMPTY = { username: '', email: '', password: '', holder: '', telebirr: '', cbe: '' };

export const AgentsView: React.FC = () => {
  const { data, loading, reload } = useAdminData<{ agents: AgentRow[] }>('/api/admin/agents', 10_000);
  const { run, busy } = useAdminAction();
  const [form, setForm] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{ a: AgentRow; kind: 'float' | 'password' | 'edit' } | null>(null);
  const list = data?.agents ?? [];
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run('/api/admin/agents', form, `Agent ${form.username} registered — they can sign in with ${form.email}`)) { setForm(EMPTY); setOpen(false); reload(); }
  };
  const totals = list.reduce((t, a) => ({ float: t.float + a.float, commission: t.commission + a.commission, company: t.company + a.companyFees }), { float: 0, commission: 0, company: 0 });

  return (
    <div className="space-y-5">
      <Card title={<span className="flex items-center gap-2"><UserCog className="w-4 h-4 text-brand" />Payment agents <span className="text-xs font-semibold text-ink-400">{list.length} · float {money(totals.float)} · agents earned {money(totals.commission)} · company fees {money(totals.company)}</span></span>}
        right={<Btn tone="brand" onClick={() => setOpen(o => !o)}><Plus className="w-3.5 h-3.5" />Register agent</Btn>}>
        {open ? (
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
            <input required minLength={3} maxLength={20} placeholder="Agent name (customers type this)" value={form.username} onChange={set('username')} className={field} />
            <input required type="email" placeholder="Login email" value={form.email} onChange={set('email')} className={field} />
            <input required minLength={6} type="password" autoComplete="new-password" placeholder="Password (min 6)" value={form.password} onChange={set('password')} className={field} />
            <input required minLength={2} placeholder="Account holder name (as on telebirr / CBE)" value={form.holder} onChange={set('holder')} className={field} />
            <input placeholder="telebirr number 09XXXXXXXX" value={form.telebirr} onChange={set('telebirr')} className={field} />
            <input placeholder="CBE account number" value={form.cbe} onChange={set('cbe')} className={field} />
            <div className="flex items-center gap-2 sm:col-span-2">
              <Btn type="submit" tone="win" size="md" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}Create agent</Btn>
              <span className="text-[11px] text-ink-400">The holder name is matched against receipts. Give the agent float after creating.</span>
            </div>
          </form>
        ) : (
          <p className="text-xs text-ink-400">Agents sign in with email + password and land on their claim dashboard. Each deposit / withdrawal pays a fee; the agent keeps their share and the rest is company revenue (set the % under Payments &amp; site).</p>
        )}
      </Card>

      <Card pad={false}>
        <Table loading={loading} empty={!list.length} head={['Agent', 'Pay accounts', 'Float', 'Orders', 'Commission', 'Company fees', 'Status', '']}>
          {list.map(a => (
            <tr key={a.id} className="hover:bg-ink-700/30">
              <Td><div className="font-bold text-white">{a.username}</div><div className="text-xs text-ink-400">{a.email}</div><div className="text-[11px] text-ink-500">last login {when(a.lastLoginAt)}</div></Td>
              <Td className="text-xs text-ink-300"><div className="font-bold text-ink-100">{a.agent?.holder}</div>{a.agent?.telebirr && <div>telebirr {a.agent.telebirr}</div>}{a.agent?.cbe && <div>CBE {a.agent.cbe}</div>}</Td>
              <Td className="font-black tabular-nums text-white">{money(a.float)}</Td>
              <Td className="tabular-nums text-ink-200">{a.completed} done{a.open ? <span className="text-amber-300"> · {a.open} open</span> : ''}<div className="text-[11px] text-ink-500">{money(a.volume)}</div></Td>
              <Td className="tabular-nums font-bold text-win">{money(a.commission)}<div className="text-[11px] font-normal text-ink-500">today {money(a.commissionToday)}</div></Td>
              <Td className="tabular-nums text-ink-200">{money(a.companyFees)}</Td>
              <Td><StatusPill status={a.status} /></Td>
              <Td className="text-right whitespace-nowrap">
                <div className="inline-flex gap-1.5">
                  <Btn tone="win" onClick={() => setDialog({ a, kind: 'float' })}><Coins className="w-3.5 h-3.5" />Float</Btn>
                  <Btn onClick={() => setDialog({ a, kind: 'edit' })}><Wallet className="w-3.5 h-3.5" />Edit</Btn>
                  <Btn onClick={() => setDialog({ a, kind: 'password' })}><KeyRound className="w-3.5 h-3.5" /></Btn>
                  <Btn tone={a.status === 'active' ? 'loss' : 'ghost'} disabled={busy}
                    onClick={async () => { if (await run(`/api/admin/agents/${a.id}`, { status: a.status === 'active' ? 'banned' : 'active' }, a.status === 'active' ? 'Agent blocked' : 'Agent unblocked', 'PUT')) reload(); }}>
                    <Ban className="w-3.5 h-3.5" />{a.status === 'active' ? 'Block' : 'Unblock'}
                  </Btn>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      {dialog?.kind === 'float' && (
        <ActionDialog title={`Float for ${dialog.a.username}`} confirm="Apply" tone="win"
          message={<>Current float <b>{money(dialog.a.float)}</b>. Use a negative amount when the agent settles cash back to the company.</>}
          fields={[{ name: 'amount', label: 'Amount (+ add / − remove)', type: 'number', required: true }, { name: 'reason', label: 'Reason', required: true, defaultValue: 'Agent float top-up' }]}
          onClose={() => setDialog(null)}
          onSubmit={async v => { const ok = await run(`/api/admin/users/${dialog.a.id}/adjust`, { amount: Number(v.amount), reason: v.reason }, 'Float updated'); if (ok) reload(); return ok; }} />
      )}
      {dialog?.kind === 'password' && (
        <ActionDialog title={`New password for ${dialog.a.username}`} confirm="Set password"
          fields={[{ name: 'password', label: 'New password (min 6)', type: 'password', required: true }]}
          onClose={() => setDialog(null)}
          onSubmit={async v => run(`/api/admin/agents/${dialog.a.id}`, { password: v.password }, 'Password changed', 'PUT')} />
      )}
      {dialog?.kind === 'edit' && (
        <ActionDialog title={`Edit ${dialog.a.username}`} confirm="Save"
          fields={[
            { name: 'email', label: 'Login email', required: true, defaultValue: dialog.a.email },
            { name: 'holder', label: 'Account holder name', required: true, defaultValue: dialog.a.agent?.holder },
            { name: 'telebirr', label: 'telebirr number', defaultValue: dialog.a.agent?.telebirr },
            { name: 'cbe', label: 'CBE account', defaultValue: dialog.a.agent?.cbe }
          ]}
          onClose={() => setDialog(null)}
          onSubmit={async v => { const ok = await run(`/api/admin/agents/${dialog.a.id}`, v, 'Agent updated', 'PUT'); if (ok) reload(); return ok; }} />
      )}
    </div>
  );
};
