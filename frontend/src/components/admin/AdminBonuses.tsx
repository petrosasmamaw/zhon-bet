import React, { useEffect, useState } from 'react';
import { Gift, Loader2, Save, Unlock, XCircle } from 'lucide-react';
import { Btn, Card, Table, Td, money, useAdminAction, useAdminData, when } from './ui.js';

// ==========================================
// ADMIN · BONUS WAGERING — set how many times a bonus must be staked, and follow each player's progress
// ==========================================

interface BonusRow {
  userId: string; username: string; phone: string; balance: number;
  code: string; amount: number; status: 'active' | 'completed' | 'lost' | 'cancelled';
  locked: number; wagered: number; required: number; wagerX: number; times: number; progress: number; grantedAt: number;
}

const STATUS: Record<BonusRow['status'], string> = {
  active: 'bg-brand/15 text-brand', completed: 'bg-win/15 text-win', lost: 'bg-ink-700 text-ink-300', cancelled: 'bg-red-500/15 text-red-300'
};

export const BonusesView: React.FC = () => {
  const { data, loading, reload } = useAdminData<{ wagerX: number; bonuses: BonusRow[] }>('/api/admin/bonuses', 10_000);
  const { run, busy } = useAdminAction();
  const [x, setX] = useState('');
  useEffect(() => { if (data && x === '') setX(String(data.wagerX)); }, [data, x]);
  const list = data?.bonuses ?? [];
  const active = list.filter(b => b.status === 'active');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run('/api/admin/bonus-settings', { wagerX: Number(x) }, `Bonus wagering set to ${x}×`, 'PUT')) reload();
  };
  const act = async (b: BonusRow, action: 'unlock' | 'cancel') => {
    if (action === 'cancel' && !window.confirm(`Cancel ${b.username}'s bonus? ${money(b.locked)} will be removed from their balance.`)) return;
    if (await run(`/api/admin/bonuses/${b.userId}/${action}`, {}, `Bonus ${action === 'unlock' ? 'unlocked' : 'cancelled'} for ${b.username}`)) reload();
  };

  const n = Number(x) || 0;
  return (
    <div className="space-y-5">
      <Card title={<span className="flex items-center gap-2"><Gift className="w-4 h-4 text-brand" />Bonus wagering</span>}>
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Stake bonus how many times</span>
            <input type="number" min={0} max={200} step="0.5" value={x} onChange={e => setX(e.target.value)}
              className="w-40 rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm text-white tabular-nums outline-none focus:border-brand" />
          </label>
          <Btn type="submit" tone="win" size="md" disabled={busy || x === ''}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}Save</Btn>
        </form>
        <p className="mt-3 text-xs text-ink-400 leading-relaxed">
          {n > 0
            ? <>A bonus of <b className="text-ink-200">50</b> must be staked <b className="text-ink-200">{n}×</b> = <b className="text-ink-200">{money(50 * n)}</b> in total bets before it can be withdrawn. Only the stake counts, not the odds — a 25 bet at any odds adds 25 (that is 0.5× of a 50 bonus). Real balance can always be withdrawn.</>
            : <>0 = no requirement: coupon bonuses become withdrawable balance immediately.</>}
        </p>
      </Card>

      <Card pad={false} title={<span className="flex items-center gap-2"><Gift className="w-4 h-4 text-brand" />Player bonus progress</span>}
        right={<span className="text-xs text-ink-400">{active.length} in progress · {money(active.reduce((s, b) => s + b.locked, 0))} locked</span>}>
        <Table loading={loading && !data} empty={!list.length} head={['Player', 'Bonus', 'Progress', 'Locked', 'Status', '']}>
          {list.map(b => {
            const pct = Math.round(b.progress * 1000) / 10;
            return (
              <tr key={b.userId}>
                <Td><div className="font-bold text-white">{b.username}</div><div className="text-[11px] text-ink-500">{b.phone} · {when(b.grantedAt)}</div></Td>
                <Td><div className="font-bold tabular-nums text-win">{money(b.amount)}</div><div className="font-mono text-[11px] text-ink-500">{b.code}</div></Td>
                <Td className="min-w-[180px]">
                  <div className="h-2 overflow-hidden rounded-full bg-ink-800"><div className={`h-full rounded-full ${b.status === 'completed' ? 'bg-win' : 'bg-brand'}`} style={{ width: `${pct}%` }} /></div>
                  <div className="mt-1 flex justify-between text-[11px] tabular-nums text-ink-300">
                    <span>{money(b.wagered)} / {money(b.required)}</span><span className="font-bold text-white">{Math.min(b.times, b.wagerX).toFixed(1)}/{b.wagerX}× · {pct}%</span>
                  </div>
                </Td>
                <Td className="tabular-nums text-ink-200">{money(b.locked)}</Td>
                <Td><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold capitalize ${STATUS[b.status]}`}>{b.status}</span></Td>
                <Td>
                  {b.status === 'active' && (
                    <div className="flex justify-end gap-1.5">
                      <Btn tone="win" disabled={busy} onClick={() => act(b, 'unlock')}><Unlock className="w-3.5 h-3.5" />Unlock</Btn>
                      <Btn tone="loss" disabled={busy} onClick={() => act(b, 'cancel')}><XCircle className="w-3.5 h-3.5" />Cancel</Btn>
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
};
