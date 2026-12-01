import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine, ArrowUpFromLine, BadgeCheck, Check, ExternalLink, Hand, History, Inbox, Loader2, LogOut, Phone,
  Search, ShieldQuestion, ShieldCheck, Copy, Undo2, UserPlus, Wallet, X, Coins, TrendingUp, ListChecks
} from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';
import { audio } from '../../utils/audio.js';
import { ActionDialog, Btn, Card, Kpi, Table, Td, money, useAdminAction, useAdminData, when } from '../admin/ui.js';
import { StatusPill, type PaymentRequest } from '../DepositModal.js';

// ==========================================
// AGENT DASHBOARD — claim board, my orders, direct top-up, history & earnings
// ==========================================

type Order = PaymentRequest & { userId: string; username: string; phone: string; customerPhone: string; customerName: string; reviewedBy?: string };
interface Me {
  agent: { id: string; username: string; email?: string; float: number; agent?: { holder: string; telebirr: string; cbe: string } };
  fees: { feePct: number; agentPct: number };
  stats: { commissionToday: number; commissionTotal: number; completed: number; volume: number; open: number; mine: number };
}
interface LedgerRow { id: string; type: string; amount: number; profit: number; balanceAfter: number; details: string; timestamp: number }
type Tab = 'claim' | 'mine' | 'topup' | 'float' | 'history';
const METHOD: Record<string, string> = { telebirr: 'telebirr', cbe: 'CBE Birr', cash: 'Cash', bank: 'Bank' };

export const AgentPanel: React.FC = () => {
  const { user, logout, socket, setActiveTab } = useWallet();
  const [tab, setTab] = useState<Tab>('claim');
  const [tick, setTick] = useState(0);
  const { data: me, reload } = useAdminData<Me>('/api/agent/me', 15_000);

  // Live: a new order or a change by another agent → refresh everything
  useEffect(() => {
    if (!socket) return;
    const on = () => { reload(); setTick(t => t + 1); };
    socket.on('agent:orders', on);
    return () => { socket.off('agent:orders', on); };
  }, [socket, reload]);
  const refresh = () => { reload(); setTick(t => t + 1); };

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'claim', label: 'Claim orders', icon: Inbox, badge: me?.stats.open },
    { id: 'mine', label: 'My orders', icon: ListChecks, badge: me?.stats.mine },
    { id: 'topup', label: 'Top up client', icon: UserPlus },
    { id: 'float', label: 'Validate & add float', icon: ShieldCheck },
    { id: 'history', label: 'History & earnings', icon: History }
  ];

  return (
    <div className="min-h-screen bg-ink-900 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-ink-950"><Hand className="w-4 h-4" /></span>
          <div className="min-w-0">
            <div className="text-sm font-black leading-none text-white">ZHON BET</div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-brand">Agent dashboard</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden text-right sm:block">
              <div className="text-xs font-bold text-white">{user?.username}</div>
              <div className="text-[11px] text-ink-400">{user?.email}</div>
            </div>
            <div className="rounded-md bg-ink-800 px-3 py-1.5 text-right">
              <div className="text-[10px] font-bold uppercase tracking-widest text-ink-400">Float</div>
              <div className="text-sm font-black tabular-nums text-white">{money(me?.agent.float ?? user?.balance ?? 0)}</div>
            </div>
            <Btn onClick={() => { logout(); setActiveTab('home'); }} title="Sign out"><LogOut className="w-3.5 h-3.5" /><span className="hidden sm:inline">Sign out</span></Btn>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`relative flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold transition-colors ${tab === t.id ? 'bg-ink-700 text-white' : 'text-ink-400 hover:bg-ink-800 hover:text-white'}`}>
              <t.icon className={`w-4 h-4 ${tab === t.id ? 'text-brand' : ''}`} />{t.label}
              {!!t.badge && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-black text-ink-950">{t.badge}</span>}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Commission today" value={money(me?.stats.commissionToday ?? 0)} icon={Coins} tone="win" />
          <Kpi label="Commission total" value={money(me?.stats.commissionTotal ?? 0)} icon={TrendingUp} tone="brand" />
          <Kpi label="Completed orders" value={me?.stats.completed ?? 0} sub={`${money(me?.stats.volume ?? 0)} volume`} icon={BadgeCheck} />
          <Kpi label="Your fee share" value={`${me?.fees.agentPct ?? 0}%`} sub={`of ${me?.fees.feePct ?? 0}% customer fee`} icon={Wallet} tone="warn" />
        </div>

        {tab === 'claim' && <ClaimBoard key={`c${tick}`} onClaimed={() => { refresh(); setTab('mine'); }} />}
        {tab === 'mine' && me && <MyOrders key={`m${tick}`} me={me} onChange={refresh} />}
        {tab === 'topup' && me && <TopUp me={me} onDone={refresh} />}
        {tab === 'float' && <FloatTopUp onDone={refresh} />}
        {tab === 'history' && <AgentHistory key={`h${tick}`} />}
      </main>
    </div>
  );
};

const KindTag: React.FC<{ kind: string }> = ({ kind }) => (
  <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-black uppercase ${kind === 'deposit' ? 'bg-win/15 text-win' : 'bg-amber-400/15 text-amber-300'}`}>
    {kind === 'deposit' ? <ArrowDownToLine className="w-3 h-3" /> : <ArrowUpFromLine className="w-3 h-3" />}{kind}
  </span>
);

/** Open requests (no agent yet). First agent to click Claim gets it. */
const ClaimBoard: React.FC<{ onClaimed: () => void }> = ({ onClaimed }) => {
  const { data, loading, reload } = useAdminData<{ orders: Order[] }>('/api/agent/orders?scope=open', 5000);
  const { run, busy } = useAdminAction();
  const list = data?.orders ?? [];
  const prev = React.useRef(0);
  useEffect(() => { if (list.length > prev.current && prev.current >= 0 && data) audio.playCashout(); prev.current = list.length; }, [list.length, data]);
  return (
    <Card pad={false} title={<span className="flex items-center gap-2"><Inbox className="w-4 h-4 text-brand" />Open orders <span className="text-xs font-semibold text-ink-400">{list.length} waiting · fastest agent wins</span></span>}>
      <Table loading={loading} empty={!list.length} head={['Requested', 'Type', 'Amount', 'Method', 'Customer gets', 'Your commission', '']}>
        {list.map(o => (
          <tr key={o.id} className="hover:bg-ink-700/30">
            <Td className="whitespace-nowrap text-ink-300">{when(o.createdAt)}</Td>
            <Td><KindTag kind={o.kind} /></Td>
            <Td className="font-black tabular-nums text-white">{money(o.amount)}</Td>
            <Td className="text-ink-200">{METHOD[o.method] ?? o.method}</Td>
            <Td className="tabular-nums text-ink-200">{money(o.net ?? 0)}</Td>
            <Td className="tabular-nums font-bold text-win">+{money(o.agentFee ?? 0)}</Td>
            <Td className="text-right">
              <Btn tone="brand" disabled={busy} onClick={async () => { if (await run(`/api/agent/orders/${o.id}/claim`, {}, 'Order claimed — contact the customer')) onClaimed(); else reload(); }}>
                <Hand className="w-3.5 h-3.5" />Claim
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
};

/** Orders this agent is handling: contact customer, verify receipt, complete. */
const MyOrders: React.FC<{ me: Me; onChange: () => void }> = ({ me, onChange }) => {
  const { data, loading, reload } = useAdminData<{ orders: Order[] }>('/api/agent/orders?scope=mine', 10_000);
  const list = data?.orders ?? [];
  if (loading && !data) return <div className="grid place-items-center py-16"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>;
  if (!list.length) return <Card><p className="py-10 text-center text-sm text-ink-400">No open orders. Claim one from the board.</p></Card>;
  return <div className="grid gap-4 lg:grid-cols-2">{list.map(o => <OrderCard key={o.id} o={o} me={me} onChange={() => { reload(); onChange(); }} />)}</div>;
};

const OrderCard: React.FC<{ o: Order; me: Me; onChange: () => void }> = ({ o, me, onChange }) => {
  const { api, addToast } = useWallet();
  const { run, busy } = useAdminAction();
  const [url, setUrl] = useState('');
  const [check, setCheck] = useState(o.receiptCheck);
  const [checking, setChecking] = useState(false);
  const [dialog, setDialog] = useState<'complete' | 'reject' | null>(null);
  const dep = o.kind === 'deposit';
  const myAcc = o.method === 'cbe' ? me.agent.agent?.cbe : me.agent.agent?.telebirr;
  const receipt = dep ? o.receiptUrl : o.payoutReceipt;
  const floatCost = (o.amount - (o.agentFee ?? 0));

  const doCheck = async () => {
    setChecking(true);
    try {
      const d = await api<{ check: NonNullable<Order['receiptCheck']> }>(`/api/agent/orders/${o.id}/check-receipt`, { body: { receiptUrl: url || undefined } });
      setCheck(d.check);
    } catch (err) { addToast({ type: 'error', title: 'Receipt check', message: (err as Error).message }); }
    finally { setChecking(false); }
  };

  return (
    <Card title={<span className="flex items-center gap-2"><KindTag kind={o.kind} /><span className="tabular-nums">{money(o.amount)}</span><span className="text-xs font-semibold text-ink-400">{METHOD[o.method] ?? o.method}</span></span>}
      right={<span className="text-[11px] text-ink-400">{o.targeted ? 'Customer picked you · ' : ''}claimed {when(o.claimedAt)}</span>}>
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-3 rounded-lg bg-ink-950 px-3 py-2.5">
          <div className="min-w-0">
            <div className="font-bold text-white">{o.customerName}</div>
            <div className="text-xs tabular-nums text-ink-400">{o.customerPhone}</div>
          </div>
          <a href={`tel:${o.customerPhone}`} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-win px-3 text-xs font-bold text-ink-950"><Phone className="w-3.5 h-3.5" />Call</a>
        </div>

        {dep ? (
          <p className="text-xs text-ink-300">Customer sends <b className="text-white">{money(o.amount)}</b> to your {METHOD[o.method]} <b className="font-mono text-white">{myAcc || '—'}</b> ({me.agent.agent?.holder}). After you confirm, they get <b className="text-win">{money(o.net ?? 0)}</b> and your float goes down by <b className="text-white">{money(floatCost)}</b> (incl. your +{money(o.agentFee ?? 0)} commission).</p>
        ) : (
          <p className="text-xs text-ink-300">Send <b className="text-win">{money(o.net ?? 0)}</b> to <b className="font-mono text-white">{o.account}</b> via {METHOD[o.method] ?? o.method}, then paste your receipt link. Your float gets back <b className="text-white">{money((o.net ?? 0) + (o.agentFee ?? 0))}</b> (incl. +{money(o.agentFee ?? 0)} commission).</p>
        )}

        <div className="rounded-lg border border-ink-700 p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-ink-400">
            <ShieldQuestion className="w-3.5 h-3.5" />{dep ? 'Customer receipt' : 'Your payout receipt'}
          </div>
          {receipt && <a href={receipt} target="_blank" rel="noreferrer noopener" className="mb-2 flex items-center gap-1 break-all text-xs text-brand hover:underline"><ExternalLink className="w-3 h-3 shrink-0" />{receipt}</a>}
          {!receipt && dep && <p className="mb-2 text-xs text-ink-500">Waiting for the customer to paste the receipt link (or paste it here).</p>}
          <div className="flex gap-1.5">
            <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder={receipt ? 'Replace receipt link' : 'https://transactioninfo.ethiotelecom.et/receipt/…'}
              className="min-w-0 flex-1 rounded-md border border-ink-700 bg-ink-950 px-2.5 py-2 text-xs text-white outline-none focus:border-brand" />
            <Btn onClick={doCheck} disabled={checking || (!url && !receipt)}>{checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}Check</Btn>
          </div>
          {check && (
            <div className={`mt-2 rounded-md px-2.5 py-2 text-xs ${check.ok ? 'bg-win/10 text-win' : check.ok === false ? 'bg-red-500/10 text-red-300' : 'bg-amber-400/10 text-amber-200'}`}>
              {check.ok ? <Check className="mr-1 inline w-3.5 h-3.5" /> : check.ok === false ? <X className="mr-1 inline w-3.5 h-3.5" /> : null}
              {check.message}
              {check.nameOk !== undefined && <span className="ml-1 text-ink-400">(name {check.nameOk ? '✓' : '✗'} · amount {check.amountOk ? '✓' : '✗'})</span>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Btn tone="win" size="md" disabled={busy} onClick={() => setDialog('complete')}><BadgeCheck className="w-4 h-4" />{dep ? 'Confirm & top up' : 'Mark completed'}</Btn>
          <Btn size="md" disabled={busy} onClick={async () => { if (await run(`/api/agent/orders/${o.id}/release`, {}, 'Order released to the board')) onChange(); }}><Undo2 className="w-4 h-4" />Release</Btn>
          <Btn tone="loss" size="md" disabled={busy} onClick={() => setDialog('reject')}><X className="w-4 h-4" />Reject</Btn>
        </div>
      </div>

      {dialog === 'complete' && (
        <ActionDialog tone="win" confirm={dep ? 'Top up customer' : 'Complete'} title={dep ? `Top up ${o.customerName}` : `Complete withdrawal of ${o.customerName}`}
          message={dep
            ? <>Only confirm after <b>{money(o.amount)}</b> is in your {METHOD[o.method]} account{check?.ok === false ? <b className="text-red-300"> — the receipt check failed!</b> : ''}. Customer gets <b>{money(o.net ?? 0)}</b>, your float −{money(floatCost)}.</>
            : <>Confirm you sent <b>{money(o.net ?? 0)}</b> to <b className="font-mono">{o.account}</b>. Your float +{money((o.net ?? 0) + (o.agentFee ?? 0))}.</>}
          onClose={() => setDialog(null)}
          onSubmit={async () => { const ok = await run(`/api/agent/orders/${o.id}/complete`, { receiptUrl: url || undefined }, dep ? 'Customer topped up' : 'Withdrawal completed'); if (ok) onChange(); return ok; }} />
      )}
      {dialog === 'reject' && (
        <ActionDialog tone="loss" confirm="Reject" title={`Reject ${o.kind}`} fields={[{ name: 'note', label: 'Reason (shown to the customer)', required: true, placeholder: 'e.g. No money received' }]}
          message={dep ? 'No money is credited.' : <>The held <b>{money(o.amount)}</b> is refunded to the customer.</>}
          onClose={() => setDialog(null)}
          onSubmit={async v => { const ok = await run(`/api/agent/orders/${o.id}/reject`, { note: v.note }, 'Order rejected'); if (ok) onChange(); return ok; }} />
      )}
    </Card>
  );
};

/** Direct top-up: customer paid the agent; agent enters client ID / phone + amount */
const TopUp: React.FC<{ me: Me; onDone: () => void }> = ({ me, onDone }) => {
  const { api, addToast } = useWallet();
  const [client, setClient] = useState('');
  const [found, setFound] = useState<{ id: string; username: string; phone: string } | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('telebirr');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const amt = Number(amount) || 0;
  const fee = Math.round(amt * me.fees.feePct) / 100;
  const comm = Math.round(amt * me.fees.agentPct) / 100;

  const lookup = async () => {
    setFound(null);
    try { setFound((await api<{ client: { id: string; username: string; phone: string } }>(`/api/agent/client?q=${encodeURIComponent(client.trim())}`)).client); }
    catch (err) { addToast({ type: 'error', title: 'Client', message: (err as Error).message }); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!found) { await lookup(); return; }
    setBusy(true);
    try {
      await api('/api/agent/topup', { body: { client: found.id, amount: amt, method, receiptUrl: receiptUrl || undefined } });
      addToast({ type: 'success', title: 'Topped up', message: `${found.username} got ${money(amt - fee)}` });
      setAmount(''); setReceiptUrl(''); setFound(null); setClient('');
      onDone();
    } catch (err) { addToast({ type: 'error', title: 'Top-up failed', message: (err as Error).message }); }
    finally { setBusy(false); }
  };
  const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm text-white outline-none focus:border-brand';
  return (
    <Card title={<span className="flex items-center gap-2"><UserPlus className="w-4 h-4 text-brand" />Top up a client directly</span>}>
      <form onSubmit={submit} className="grid max-w-xl gap-3">
        <p className="text-xs text-ink-400">Use this when the customer paid you without an online request. Enter their client ID (shown in their wallet) or phone number.</p>
        <div className="flex gap-2">
          <input required value={client} onChange={e => { setClient(e.target.value); setFound(null); }} placeholder="Client ID (usr_…) or phone 09XXXXXXXX" className={field} />
          <Btn type="button" size="md" onClick={lookup} disabled={!client.trim()}><Search className="w-4 h-4" />Find</Btn>
        </div>
        {found && <div className="flex items-center gap-2 rounded-md bg-win/10 px-3 py-2 text-xs text-win"><Check className="w-4 h-4" /><b>{found.username}</b><span className="text-ink-300">{found.phone}</span></div>}
        <div className="grid grid-cols-2 gap-2">
          <input required type="number" min={1} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Amount received" className={`${field} tabular-nums`} />
          <select value={method} onChange={e => setMethod(e.target.value)} className={field}>
            <option value="telebirr">telebirr</option><option value="cbe">CBE Birr</option><option value="cash">Cash</option>
          </select>
        </div>
        <input type="url" value={receiptUrl} onChange={e => setReceiptUrl(e.target.value)} placeholder="Receipt link (optional)" className={field} />
        {amt > 0 && (
          <div className="grid grid-cols-3 gap-2 rounded-md bg-ink-950 p-3 text-center text-xs">
            <div><div className="text-ink-400">Customer gets</div><b className="text-win tabular-nums">{money(amt - fee)}</b></div>
            <div><div className="text-ink-400">Your commission</div><b className="text-white tabular-nums">+{money(comm)}</b></div>
            <div><div className="text-ink-400">Float after</div><b className={`tabular-nums ${me.agent.float - amt + comm < 0 ? 'text-red-300' : 'text-white'}`}>{money(me.agent.float - amt + comm)}</b></div>
          </div>
        )}
        <Btn type="submit" tone="brand" size="md" disabled={busy || !client.trim() || amt <= 0}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{found ? 'Top up account' : 'Find client'}</Btn>
      </form>
    </Card>
  );
};

const AgentHistory: React.FC = () => {
  const { data, loading } = useAdminData<{ orders: Order[]; ledger: LedgerRow[] }>('/api/agent/orders?scope=done', 0);
  const list = data?.orders ?? [];
  return (
    <div className="space-y-5">
      <Card pad={false} title={<span className="flex items-center gap-2"><History className="w-4 h-4 text-brand" />Finished orders</span>}>
        <Table loading={loading} empty={!list.length} head={['Finished', 'Type', 'Customer', 'Amount', 'Fee', 'Your commission', 'Status']}>
          {list.map(o => (
            <tr key={o.id}>
              <Td className="whitespace-nowrap text-ink-300">{when(o.reviewedAt)}</Td>
              <Td><KindTag kind={o.kind} />{o.source === 'agent-topup' && <span className="ml-1 text-[10px] text-ink-400">direct</span>}</Td>
              <Td><div className="font-bold text-white">{o.customerName}</div><div className="text-xs tabular-nums text-ink-400">{o.customerPhone}</div></Td>
              <Td className="font-bold tabular-nums text-white">{money(o.amount)}</Td>
              <Td className="tabular-nums text-ink-300">{o.status === 'approved' ? money(o.fee ?? 0) : '—'}</Td>
              <Td className="tabular-nums font-bold text-win">{o.status === 'approved' ? `+${money(o.agentFee ?? 0)}` : '—'}</Td>
              <Td><StatusPill status={o.status === 'approved' ? 'completed' : o.status} />{o.note && <div className="text-[11px] text-ink-400">“{o.note}”</div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card pad={false} title={<span className="flex items-center gap-2"><Wallet className="w-4 h-4 text-brand" />Float ledger</span>}>
        <Table loading={loading} empty={!data?.ledger?.length} head={['Time', 'Type', 'Change', 'Float after', 'Details']}>
          {(data?.ledger ?? []).map(t => (
            <tr key={t.id}>
              <Td className="whitespace-nowrap text-ink-300">{when(t.timestamp)}</Td>
              <Td className="capitalize text-ink-200">{t.type}</Td>
              <Td className={`font-bold tabular-nums ${t.profit >= 0 ? 'text-win' : 'text-red-300'}`}>{t.profit >= 0 ? '+' : ''}{money(t.profit)}</Td>
              <Td className="tabular-nums text-white">{money(t.balanceAfter)}</Td>
              <Td className="text-xs text-ink-300">{t.details}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
};

interface CompanyAccount { id: string; name: string; account: string; holder: string }
type Check = NonNullable<Order['receiptCheck']>;

/** Agent buys float: pay the company, paste the receipt link, server verifies receiver + amount and credits instantly. */
const FloatTopUp: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { api, addToast } = useWallet();
  const { data, reload } = useAdminData<{ accounts: CompanyAccount[]; requests: Order[] }>('/api/agent/float', 15_000);
  const [method, setMethod] = useState('telebirr');
  const [amount, setAmount] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ check: Check; verified: boolean; review?: boolean } | null>(null);
  const accounts = data?.accounts ?? [];
  const acc = accounts.find(a => a.id === method) ?? accounts[0];

  const send = async (review: boolean) => {
    setBusy(true);
    try {
      const d = await api<{ verified: boolean; review?: boolean; check: Check }>('/api/agent/float', { body: { method: acc?.id, amount: Number(amount), receiptUrl: url, review } });
      setResult(d);
      if (d.verified) {
        addToast({ type: 'success', title: 'Float added', message: `${money(Number(amount))} credited — receipt verified` });
        setAmount(''); setUrl(''); onDone();
      } else if (d.review) {
        addToast({ type: 'info', title: 'Sent to admin', message: 'The admin will check the receipt and credit your float.' });
        setAmount(''); setUrl('');
      }
      reload();
    } catch (err) { addToast({ type: 'error', title: 'Validate', message: (err as Error).message }); }
    finally { setBusy(false); }
  };
  const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm text-white outline-none focus:border-brand';

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <Card title={<span className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand" />Validate receipt &amp; add float</span>}>
        <form onSubmit={e => { e.preventDefault(); send(false); }} className="space-y-3">
          <p className="text-xs text-ink-400">1. Send money to the company account below. 2. Paste the receipt link. The system checks that the <b className="text-ink-200">receiver name</b> and <b className="text-ink-200">amount</b> are correct, then adds it to your float right away.</p>
          <div className="grid grid-cols-2 gap-2">
            {accounts.map(a => (
              <button key={a.id} type="button" onClick={() => { setMethod(a.id); setResult(null); }}
                className={`rounded-lg border px-2 py-2.5 text-sm font-extrabold ${acc?.id === a.id ? 'border-brand bg-brand/10 text-white' : 'border-ink-700 bg-ink-900 text-ink-300'}`}>{a.name}</button>
            ))}
          </div>
          {acc && (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-brand/50 bg-brand/5 p-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-widest text-brand">Send to</div>
                <div className="text-lg font-black tabular-nums text-white">{acc.account}</div>
                <div className="text-xs text-ink-400">{acc.name} · {acc.holder}</div>
              </div>
              <Btn type="button" className="ml-auto" onClick={() => { navigator.clipboard?.writeText(acc.account); addToast({ type: 'info', title: 'Copied', message: acc.account }); }}><Copy className="w-3.5 h-3.5" />Copy</Btn>
            </div>
          )}
          <input required type="number" min={1} step="0.01" value={amount} onChange={e => { setAmount(e.target.value); setResult(null); }} placeholder="Amount you sent" className={`${field} tabular-nums`} />
          <input required type="url" value={url} onChange={e => { setUrl(e.target.value); setResult(null); }} placeholder="https://transactioninfo.ethiotelecom.et/receipt/…" className={field} />
          <Btn type="submit" tone="brand" size="md" className="w-full" disabled={busy || !acc}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}Validate &amp; add float</Btn>

          {result && !result.verified && (
            <div className={`rounded-md px-3 py-2.5 text-xs ${result.review ? 'bg-sky-500/10 text-sky-200' : result.check.ok === false ? 'bg-red-500/10 text-red-300' : 'bg-amber-400/10 text-amber-200'}`}>
              <div className="font-bold">{result.review ? 'Sent to the admin for review' : 'Not verified — float not added'}</div>
              <div className="mt-0.5">{result.check.message}
                {result.check.nameOk !== undefined && <span className="ml-1 text-ink-400">(name {result.check.nameOk ? '✓' : '✗'} · amount {result.check.amountOk ? '✓' : '✗'})</span>}
              </div>
              {!result.review && (
                <Btn type="button" className="mt-2" disabled={busy} onClick={() => send(true)}>Send to admin for review instead</Btn>
              )}
            </div>
          )}
        </form>
      </Card>

      <Card pad={false} title={<span className="flex items-center gap-2"><History className="w-4 h-4 text-brand" />My float top-ups</span>}>
        <Table empty={!data?.requests.length} loading={!data} head={['Time', 'Amount', 'Method', 'Receipt', 'Status']}>
          {(data?.requests ?? []).map(r => (
            <tr key={r.id}>
              <Td className="whitespace-nowrap text-ink-300">{when(r.createdAt)}</Td>
              <Td className="font-bold tabular-nums text-white">{money(r.amount)}</Td>
              <Td className="text-ink-200">{METHOD[r.method] ?? r.method}</Td>
              <Td className="text-xs">{r.receiptUrl && <a href={r.receiptUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand hover:underline"><ExternalLink className="w-3 h-3" />open</a>}
                {r.receiptCheck && <div className="text-ink-500">{r.receiptCheck.message}</div>}</Td>
              <Td><StatusPill status={r.status === 'approved' ? 'completed' : r.status} />{r.reviewedBy === 'auto:receipt-check' && <div className="text-[10px] text-win">auto-verified</div>}{r.note && <div className="text-[11px] text-ink-400">“{r.note}”</div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
};
