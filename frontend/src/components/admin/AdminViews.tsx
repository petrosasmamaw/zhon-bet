import React, { useState } from 'react';
import { Check, X, ArrowDownToLine, ArrowUpFromLine, Trophy, Ban, CircleSlash } from 'lucide-react';
import type { SportsBet, WalletTransaction } from '../../types.js';
import { StatusPill, type PaymentRequest } from '../DepositModal.js';
import { GAMES } from '../casino/games.js';
import { ActionDialog, Btn, Card, Chips, SearchBox, Table, Td, money, useAdminAction, useAdminData, when } from './ui.js';

type Payment = PaymentRequest & { userId: string; username: string; phone: string; reviewedBy?: string };
const gameName = (id: string) => (id === 'sports' ? 'Sports' : GAMES.find(g => g.id === id)?.name ?? id);

// ---------- Deposits / Withdrawals ----------
export const PaymentsView: React.FC<{ kind: 'deposit' | 'withdraw'; onUser: (id: string) => void }> = ({ kind, onUser }) => {
  const [status, setStatus] = useState<'pending' | 'claimed' | 'approved' | 'rejected' | ''>('pending');
  const [q, setQ] = useState('');
  const { data, loading, reload } = useAdminData<{ payments: Payment[] }>(`/api/admin/payments?kind=${kind}&status=${status}&q=${encodeURIComponent(q)}`, 5000);
  const { run } = useAdminAction();
  const [dialog, setDialog] = useState<{ p: Payment; approve: boolean } | null>(null);
  const list = data?.payments ?? [];
  const total = list.reduce((a, p) => a + p.amount, 0);
  const Icon = kind === 'deposit' ? ArrowDownToLine : ArrowUpFromLine;

  return (
    <Card pad={false}
      title={<span className="flex items-center gap-2"><Icon className="w-4 h-4 text-brand" />{kind === 'deposit' ? 'Deposit requests' : 'Withdrawal requests'} <span className="text-xs font-semibold text-ink-400">{list.length} · {money(total)}</span></span>}
      right={<>
        <SearchBox value={q} onChange={setQ} placeholder="User, phone, reference" />
        <Chips value={status} onChange={v => setStatus(v as typeof status)} options={[{ value: 'pending', label: 'Pending' }, { value: 'claimed', label: 'With agent' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: '', label: 'All' }]} />
      </>}>
      <Table loading={loading} empty={!list.length} head={['Requested', 'Player', 'Amount', 'Method', kind === 'deposit' ? 'Reference / sender' : 'Pay to account', 'Agent / fee', 'Status', '']}>
        {list.map(p => (
          <tr key={p.id} className="hover:bg-ink-700/30">
            <Td className="whitespace-nowrap text-ink-300">{when(p.createdAt)}</Td>
            <Td>
              <button onClick={() => onUser(p.userId)} className="text-left hover:underline">
                <div className="font-bold text-white">{p.username}</div><div className="text-xs text-ink-400 tabular-nums">{p.phone}</div>
              </button>
            </Td>
            <Td className="font-black text-white tabular-nums">{money(p.amount)}</Td>
            <Td className="capitalize text-ink-200">{p.method}</Td>
            <Td className="font-mono text-xs text-ink-200">
              {kind === 'deposit' ? <><div className="font-bold text-white">{p.reference}</div><div className="text-ink-400">{p.account}</div></> : <span className="font-bold text-white">{p.account}</span>}
            </Td>
            <Td className="text-xs">
              {p.source === 'agent-float' ? <div className="font-bold text-amber-300">Agent float</div> : p.agentName ? <div className="font-bold text-white">{p.agentName}{p.source === 'agent-topup' && <span className="ml-1 text-[10px] font-normal text-ink-400">direct</span>}</div> : <span className="text-ink-500">—</span>}
              {p.fee !== undefined && <div className="text-ink-400">fee {money(p.fee)} · co. {money(p.companyFee ?? 0)} · agt {money(p.agentFee ?? 0)}</div>}
              {(p.receiptUrl || p.payoutReceipt) && <a href={p.receiptUrl || p.payoutReceipt} target="_blank" rel="noreferrer noopener" className="text-brand hover:underline">receipt</a>}
            </Td>
            <Td>
              <StatusPill status={p.status} />
              {p.reviewedBy && <div className="mt-0.5 text-[11px] text-ink-500">by {p.reviewedBy} · {when(p.reviewedAt)}</div>}
              {p.note && <div className="text-[11px] text-ink-400">“{p.note}”</div>}
            </Td>
            <Td className="text-right whitespace-nowrap">
              {(p.status === 'pending' || p.status === 'claimed') && (
                <div className="inline-flex gap-1.5">
                  <Btn tone="win" onClick={() => setDialog({ p, approve: true })}><Check className="w-3.5 h-3.5" />Approve</Btn>
                  <Btn tone="loss" onClick={() => setDialog({ p, approve: false })}><X className="w-3.5 h-3.5" />Reject</Btn>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      {dialog && (
        <ActionDialog
          title={`${dialog.approve ? 'Approve' : 'Reject'} ${kind} of ${money(dialog.p.amount)}`}
          tone={dialog.approve ? 'win' : 'loss'} confirm={dialog.approve ? 'Approve' : 'Reject'}
          message={
            kind === 'deposit'
              ? dialog.approve ? <>Confirm you received <b>{money(dialog.p.amount)}</b> via <b>{dialog.p.method}</b> with reference <b className="font-mono">{dialog.p.reference}</b>. The player's balance is credited immediately.</> : 'The deposit is declined and no money is credited.'
              : dialog.approve ? <>Confirm you sent <b>{money(dialog.p.amount)}</b> to <b className="font-mono">{dialog.p.account}</b> ({dialog.p.method}). The amount was already held from the balance.</> : <>The held <b>{money(dialog.p.amount)}</b> is refunded to the player's balance.</>
          }
          fields={[{ name: 'note', label: dialog.approve ? 'Note (optional)' : 'Reason shown to player', placeholder: dialog.approve ? 'e.g. payout txn id' : 'e.g. Reference not found', required: !dialog.approve }]}
          onClose={() => setDialog(null)}
          onSubmit={async v => {
            const ok = await run(`/api/admin/payments/${dialog.p.id}/${dialog.approve ? 'approve' : 'reject'}`, { note: v.note }, `${kind === 'deposit' ? 'Deposit' : 'Withdrawal'} ${dialog.approve ? 'approved' : 'rejected'}`);
            reload();
            return ok;
          }}
        />
      )}
    </Card>
  );
};

// ---------- Casino bets ----------
export const BetsView: React.FC<{ onUser: (id: string) => void }> = ({ onUser }) => {
  const [game, setGame] = useState('');
  const [q, setQ] = useState('');
  const [min, setMin] = useState('');
  const { data, loading } = useAdminData<{ bets: (WalletTransaction & { username: string })[] }>(`/api/admin/bets?game=${game}&q=${encodeURIComponent(q)}&min=${min}`, 5000);
  const list = data?.bets ?? [];
  return (
    <Card pad={false} title="Casino bets & payouts" right={<>
      <SearchBox value={q} onChange={setQ} placeholder="Player or phone" />
      <input value={min} onChange={e => setMin(e.target.value)} type="number" placeholder="Min $" className="w-24 rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-white outline-none" />
      <select value={game} onChange={e => setGame(e.target.value)} className="rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-white outline-none">
        <option value="">All games</option>
        {GAMES.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        <option value="sports">Sports</option>
      </select>
    </>}>
      <Table loading={loading} empty={!list.length} head={['Time', 'Player', 'Game', 'Type', 'Amount', 'Multiplier', 'Balance after', 'Details']}>
        {list.map(t => (
          <tr key={t.id} className="hover:bg-ink-700/30">
            <Td className="whitespace-nowrap text-ink-300">{when(t.timestamp)}</Td>
            <Td><button onClick={() => onUser(t.userId)} className="font-bold text-white hover:underline">{t.username}</button></Td>
            <Td className="text-ink-200">{gameName(t.game)}</Td>
            <Td><span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${t.type === 'payout' ? 'bg-win/15 text-win' : 'bg-ink-700 text-ink-300'}`}>{t.type === 'payout' ? 'WIN' : 'BET'}</span></Td>
            <Td className={`font-bold tabular-nums ${t.type === 'payout' ? 'text-win' : 'text-white'}`}>{t.type === 'payout' ? '+' : '-'}{money(t.amount)}</Td>
            <Td className="tabular-nums text-ink-300">{t.multiplier ? `${t.multiplier.toFixed(2)}x` : '—'}</Td>
            <Td className="tabular-nums text-ink-300">{money(t.balanceAfter)}</Td>
            <Td className="max-w-[260px] truncate text-xs text-ink-400" title={t.details}>{t.details}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
};

// ---------- Sports slips ----------
type Slip = SportsBet & { username: string; phone: string };
export const SportsView: React.FC<{ onUser: (id: string) => void }> = ({ onUser }) => {
  const [status, setStatus] = useState<'pending' | 'won' | 'lost' | 'void' | ''>('pending');
  const [q, setQ] = useState('');
  const { data, loading, reload } = useAdminData<{ slips: Slip[] }>(`/api/admin/sports?status=${status}&q=${encodeURIComponent(q)}`, 10_000);
  const { run } = useAdminAction();
  const [dialog, setDialog] = useState<{ s: Slip; outcome: 'won' | 'lost' | 'void' } | null>(null);
  const list = data?.slips ?? [];
  const liability = list.filter(s => s.status === 'pending').reduce((a, s) => a + s.potentialPayout, 0);

  return (
    <Card pad={false}
      title={<span className="flex items-center gap-2"><Trophy className="w-4 h-4 text-brand" />Sports slips {status === 'pending' && <span className="text-xs font-semibold text-ink-400">liability {money(liability)}</span>}</span>}
      right={<>
        <SearchBox value={q} onChange={setQ} placeholder="Player, phone, slip id" />
        <Chips value={status} onChange={v => setStatus(v as typeof status)} options={[{ value: 'pending', label: 'Open' }, { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' }, { value: 'void', label: 'Void' }, { value: '', label: 'All' }]} />
      </>}>
      <div className="grid gap-3 p-4 md:grid-cols-2 2xl:grid-cols-3">
        {loading && !list.length && <p className="col-span-full py-10 text-center text-sm text-ink-400">Loading…</p>}
        {!loading && !list.length && <p className="col-span-full py-10 text-center text-sm text-ink-400">No slips.</p>}
        {list.map(s => (
          <article key={s.id} className="flex flex-col rounded-lg border border-ink-700 bg-ink-900">
            <header className="flex items-center gap-2 border-b border-ink-700 px-3 py-2">
              <button onClick={() => onUser(s.userId)} className="text-sm font-bold text-white hover:underline">{s.username}</button>
              <span className="text-xs text-ink-500">{s.phone}</span>
              <span className="ml-auto"><StatusPill status={s.status} /></span>
            </header>
            <ul className="flex-1 divide-y divide-ink-800 px-3">
              {s.selections.map((sel, i) => (
                <li key={i} className="py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-white">{sel.matchName}</span>
                    <span className="ml-auto font-bold tabular-nums text-brand">{sel.odds.toFixed(2)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-ink-400">
                    <span className="truncate">{sel.marketName}: <b className="text-ink-200">{sel.selectionName}</b></span>
                    {sel.finalScore && <span className="text-ink-300">FT {sel.finalScore}</span>}
                    <span className="ml-auto"><StatusPill status={sel.result} /></span>
                  </div>
                </li>
              ))}
            </ul>
            <footer className="border-t border-ink-700 px-3 py-2">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div><div className="text-ink-500">Stake</div><div className="font-bold text-white tabular-nums">{money(s.stake)}</div></div>
                <div><div className="text-ink-500">{s.type === 'multi' ? 'Total odds' : 'Odds'}</div><div className="font-bold text-white tabular-nums">{s.totalOdds.toFixed(2)}</div></div>
                <div><div className="text-ink-500">{s.status === 'pending' ? 'To win' : 'Paid'}</div><div className="font-bold text-win tabular-nums">{money(s.status === 'pending' ? s.potentialPayout : s.payout)}</div></div>
              </div>
              <div className="mt-1 text-[11px] text-ink-500">{s.type} · placed {when(s.placedAt)} · {s.id}</div>
              {s.status === 'pending' && (
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  <Btn tone="win" onClick={() => setDialog({ s, outcome: 'won' })}><Check className="w-3.5 h-3.5" />Won</Btn>
                  <Btn tone="loss" onClick={() => setDialog({ s, outcome: 'lost' })}><Ban className="w-3.5 h-3.5" />Lost</Btn>
                  <Btn onClick={() => setDialog({ s, outcome: 'void' })}><CircleSlash className="w-3.5 h-3.5" />Void</Btn>
                </div>
              )}
            </footer>
          </article>
        ))}
      </div>
      {dialog && (
        <ActionDialog
          title={`Settle slip as ${dialog.outcome.toUpperCase()}?`}
          tone={dialog.outcome === 'lost' ? 'loss' : dialog.outcome === 'won' ? 'win' : 'brand'} confirm="Settle slip"
          message={dialog.outcome === 'won' ? <>Pays <b>{money(dialog.s.potentialPayout)}</b> to {dialog.s.username}. Use only when the official result confirms the win.</>
            : dialog.outcome === 'void' ? <>Refunds the stake of <b>{money(dialog.s.stake)}</b> (e.g. match cancelled).</> : 'Closes the slip with no payout.'}
          onClose={() => setDialog(null)}
          onSubmit={async () => { const ok = await run(`/api/admin/sports/${dialog.s.id}/settle`, { outcome: dialog.outcome }, `Slip settled as ${dialog.outcome}`); reload(); return ok; }}
        />
      )}
    </Card>
  );
};

// ---------- Audit log ----------
interface Log { id: string; adminName: string; action: string; target: string; details: string; ts: number }
export const LogsView: React.FC = () => {
  const { data, loading } = useAdminData<{ logs: Log[] }>('/api/admin/logs', 15_000);
  const list = data?.logs ?? [];
  const tone = (a: string) => a.includes('reject') || a.includes('ban') ? 'text-red-300' : a.includes('approve') ? 'text-win' : a.includes('adjust') ? 'text-amber-300' : 'text-sky-300';
  return (
    <Card pad={false} title="Admin audit log">
      <Table loading={loading} empty={!list.length} head={['Time', 'Admin', 'Action', 'Target', 'Details']}>
        {list.map(l => (
          <tr key={l.id}>
            <Td className="whitespace-nowrap text-ink-300">{when(l.ts)}</Td>
            <Td className="font-bold text-white">{l.adminName}</Td>
            <Td className={`font-mono text-xs font-bold ${tone(l.action)}`}>{l.action}</Td>
            <Td className="text-ink-200">{l.target}</Td>
            <Td className="text-xs text-ink-400">{l.details}</Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
};
