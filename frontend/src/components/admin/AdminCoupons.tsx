import React, { useState } from 'react';
import { Loader2, Plus, Power, Ticket, Trash2, Pencil } from 'lucide-react';
import { Btn, Card, Table, Td, money, useAdminAction, useAdminData, when } from './ui.js';

// ==========================================
// ADMIN · SIGN-UP COUPONS — code + amount credited on registration; activate / deactivate
// ==========================================

interface CouponRow {
  id: string; code: string; amount: number; active: boolean; maxUses: number; uses: number;
  expiresAt?: number; createdAt: number; createdBy: string; paid: number;
}

const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm text-white placeholder:text-ink-600 outline-none focus:border-brand';
const EMPTY = { code: '', amount: '', maxUses: '', expiresAt: '' };
const toDate = (ts?: number) => (ts ? new Date(ts - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : '');

export const CouponsView: React.FC = () => {
  const { data, loading, reload } = useAdminData<{ coupons: CouponRow[] }>('/api/admin/coupons', 15_000);
  const { run, busy } = useAdminAction();
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const list = data?.coupons ?? [];
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: k === 'code' ? e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') : e.target.value });

  const body = () => ({ amount: Number(form.amount), maxUses: form.maxUses === '' ? 0 : Number(form.maxUses), expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59` : '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = editId
      ? await run(`/api/admin/coupons/${editId}`, body(), `Coupon ${form.code} updated`, 'PUT')
      : await run('/api/admin/coupons', { code: form.code, ...body() }, `Coupon ${form.code} created`);
    if (ok) { setForm(EMPTY); setEditId(null); reload(); }
  };
  const edit = (c: CouponRow) => { setEditId(c.id); setForm({ code: c.code, amount: String(c.amount), maxUses: c.maxUses ? String(c.maxUses) : '', expiresAt: toDate(c.expiresAt) }); };
  const toggle = async (c: CouponRow) => { if (await run(`/api/admin/coupons/${c.id}`, { active: !c.active }, `${c.code} ${c.active ? 'deactivated' : 'activated'}`, 'PUT')) reload(); };
  const remove = async (c: CouponRow) => {
    if (!window.confirm(`Delete coupon ${c.code}? Players can no longer use it.`)) return;
    if (await run(`/api/admin/coupons/${c.id}`, undefined, `${c.code} deleted`, 'DELETE')) reload();
  };

  const totalPaid = list.reduce((s, c) => s + c.paid, 0);
  const activeCount = list.filter(c => c.active).length;

  return (
    <div className="space-y-5">
      <Card title={<span className="flex items-center gap-2"><Ticket className="w-4 h-4 text-brand" />{editId ? `Edit coupon ${form.code}` : 'Create sign-up coupon'}</span>}>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto] items-end">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Code</span>
            <input required disabled={!!editId} minLength={3} maxLength={20} placeholder="WELCOME50" value={form.code} onChange={set('code')} className={`${field} font-mono tracking-widest disabled:opacity-60`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Bonus amount</span>
            <input required type="number" min={0.01} step="0.01" placeholder="50" value={form.amount} onChange={set('amount')} className={`${field} tabular-nums`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Max uses</span>
            <input type="number" min={0} step={1} placeholder="Unlimited" value={form.maxUses} onChange={set('maxUses')} className={`${field} tabular-nums`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Expires (optional)</span>
            <input type="date" value={form.expiresAt} onChange={set('expiresAt')} className={field} />
          </label>
          <div className="flex gap-2">
            <Btn type="submit" tone="win" size="md" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : editId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}{editId ? 'Save' : 'Create'}</Btn>
            {editId && <Btn type="button" size="md" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</Btn>}
          </div>
        </form>
        <p className="mt-3 text-xs text-ink-400">New players type the code in the <b className="text-ink-200">Coupon code</b> box when they register. If the code is active, the bonus amount is added to their balance right away. Each player can use only one coupon.</p>
      </Card>

      <Card pad={false} title={<span className="flex items-center gap-2"><Ticket className="w-4 h-4 text-brand" />Coupons</span>}
        right={<span className="text-xs text-ink-400">{activeCount} active · {money(totalPaid)} paid out</span>}>
        <Table loading={loading && !data} empty={!list.length} head={['Code', 'Amount', 'Used', 'Paid out', 'Expires', 'Status', '']}>
          {list.map(c => {
            const expired = !!c.expiresAt && c.expiresAt < Date.now();
            const full = c.maxUses > 0 && c.uses >= c.maxUses;
            return (
              <tr key={c.id}>
                <Td><div className="font-mono font-black tracking-widest text-white">{c.code}</div><div className="text-[11px] text-ink-500">by {c.createdBy} · {when(c.createdAt)}</div></Td>
                <Td className="font-bold tabular-nums text-win">{money(c.amount)}</Td>
                <Td className="tabular-nums text-ink-200">{c.uses}{c.maxUses ? ` / ${c.maxUses}` : ' / ∞'}</Td>
                <Td className="tabular-nums text-ink-200">{money(c.paid)}</Td>
                <Td className={`text-xs ${expired ? 'text-red-300' : 'text-ink-300'}`}>{c.expiresAt ? toDate(c.expiresAt) : '—'}</Td>
                <Td>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${!c.active ? 'bg-ink-700 text-ink-300' : expired || full ? 'bg-amber-400/15 text-amber-300' : 'bg-win/15 text-win'}`}>
                    {!c.active ? 'Inactive' : expired ? 'Expired' : full ? 'Used up' : 'Active'}
                  </span>
                </Td>
                <Td>
                  <div className="flex justify-end gap-1.5">
                    <Btn tone={c.active ? 'loss' : 'win'} disabled={busy} onClick={() => toggle(c)}><Power className="w-3.5 h-3.5" />{c.active ? 'Deactivate' : 'Activate'}</Btn>
                    <Btn disabled={busy} onClick={() => edit(c)}><Pencil className="w-3.5 h-3.5" />Edit</Btn>
                    <Btn disabled={busy} onClick={() => remove(c)} aria-label={`Delete ${c.code}`}><Trash2 className="w-3.5 h-3.5" /></Btn>
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
};
