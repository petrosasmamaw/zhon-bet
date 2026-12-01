import React, { useCallback, useEffect, useState } from 'react';
import { Wallet, ArrowDownToLine, ArrowUpFromLine, History, Copy, Check, Loader2, Clock, CheckCircle2, XCircle, Link2, UserCheck, Hourglass } from 'lucide-react';
import { useWallet, type WalletTab } from '../context/WalletContext.js';
import { Modal } from './ui/Modal.js';

interface Method { id: string; name: string; account: string; holder: string }
interface WalletConfig { methods: Method[]; minDeposit: number; maxDeposit: number; minWithdraw: number; maxWithdraw: number; feePct?: number; agentPct?: number; keepBalance?: number }
export interface PaymentRequest {
  id: string; kind: 'deposit' | 'withdraw'; amount: number; method: string; account: string; reference: string;
  status: 'pending' | 'claimed' | 'approved' | 'rejected'; note?: string; createdAt: number; reviewedAt?: number;
  agentId?: string; agentName?: string; claimedAt?: number; targeted?: boolean; receiptUrl?: string; payoutReceipt?: string;
  receiptCheck?: { ok: boolean | null; nameOk?: boolean; amountOk?: boolean; message: string; at: number };
  fee?: number; agentFee?: number; companyFee?: number; net?: number; source?: 'agent-topup' | 'agent-float';
  payTo?: { holder: string; account: string } | null; agentPhone?: string;
}

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const StatusPill: React.FC<{ status: PaymentRequest['status'] | string }> = ({ status }) => {
  const map: Record<string, [string, React.ComponentType<{ className?: string }>]> = {
    pending: ['bg-amber-500/15 text-amber-300', Clock], claimed: ['bg-sky-500/15 text-sky-300', Hourglass],
    approved: ['bg-win/15 text-win', CheckCircle2], completed: ['bg-win/15 text-win', CheckCircle2], won: ['bg-win/15 text-win', CheckCircle2],
    rejected: ['bg-red-500/15 text-red-300', XCircle], lost: ['bg-red-500/15 text-red-300', XCircle],
    void: ['bg-ink-600 text-ink-300', XCircle], active: ['bg-win/15 text-win', CheckCircle2], banned: ['bg-red-500/15 text-red-300', XCircle]
  };
  const [cls, Icon] = map[status] ?? map.pending;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold capitalize ${cls}`}><Icon className="w-3 h-3" />{status}</span>;
};

const AmountInput: React.FC<{ value: string; onChange: (v: string) => void; min: number; max: number; quick: number[] }> = ({ value, onChange, min, max, quick }) => (
  <div>
    <div className="mb-1.5 flex justify-between text-xs font-bold uppercase tracking-widest text-ink-400">
      <span>Amount</span><span className="normal-case tracking-normal font-semibold">Min {money(min)} · Max {money(max)}</span>
    </div>
    <div className="flex items-center rounded-md border border-ink-700 bg-ink-950 px-3 focus-within:border-brand">
      <span className="text-ink-500">$</span>
      <input type="number" inputMode="decimal" min={min} max={max} step="0.01" required value={value} onChange={e => onChange(e.target.value)}
        className="w-full bg-transparent px-2 py-3 text-lg font-extrabold text-white tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
    </div>
    <div className="mt-2 grid grid-cols-4 gap-1.5">
      {quick.map(q => (
        <button key={q} type="button" onClick={() => onChange(String(q))}
          className="rounded bg-ink-700 py-1.5 text-xs font-bold text-ink-300 hover:bg-ink-600 hover:text-white">{q.toLocaleString()}</button>
      ))}
    </div>
  </div>
);

const MethodPicker: React.FC<{ methods: Method[]; value: string; onChange: (id: string) => void }> = ({ methods, value, onChange }) => (
  <div>
    <span className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-ink-400">Payment method</span>
    <div className="grid grid-cols-3 gap-2">
      {methods.map(m => (
        <button key={m.id} type="button" onClick={() => onChange(m.id)} aria-pressed={value === m.id}
          className={`rounded-lg border px-2 py-3 text-sm font-extrabold transition-colors ${value === m.id ? 'border-brand bg-brand/10 text-white' : 'border-ink-700 bg-ink-900 text-ink-300 hover:text-white'}`}>
          {m.name}
        </button>
      ))}
    </div>
  </div>
);

const text = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-3 text-sm font-semibold text-white placeholder:text-ink-600 outline-none focus:border-brand';

interface AgentOption { id: string; name: string; holder: string; methods: string[] }
const AGENT_METHODS = ['telebirr', 'cbe'];

const CopyBtn: React.FC<{ value: string }> = ({ value }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
      className="ml-auto flex shrink-0 items-center gap-1 rounded-md bg-ink-700 px-3 py-2 text-xs font-bold text-white hover:bg-ink-600">
      {copied ? <Check className="w-3.5 h-3.5 text-win" /> : <Copy className="w-3.5 h-3.5" />}{copied ? 'Copied' : 'Copy'}
    </button>
  );
};

const PayTo: React.FC<{ title: string; account: string; sub: string }> = ({ title, account, sub }) => (
  <div className="rounded-lg border border-dashed border-brand/50 bg-brand/5 p-3">
    <p className="text-xs font-bold uppercase tracking-widest text-brand">{title}</p>
    <div className="mt-2 flex items-center gap-2">
      <div className="min-w-0">
        <div className="text-lg font-black tracking-wide text-white tabular-nums">{account}</div>
        <div className="text-xs text-ink-400">{sub}</div>
      </div>
      <CopyBtn value={account} />
    </div>
  </div>
);

/** Receipt link box for a deposit an agent is handling */
const ReceiptForm: React.FC<{ id: string; onDone: () => void }> = ({ id, onDone }) => {
  const { api, addToast } = useWallet();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="mt-2 flex gap-1.5" onSubmit={async e => {
      e.preventDefault(); setBusy(true);
      try { await api(`/api/wallet/requests/${id}/receipt`, { body: { receiptUrl: url } }); addToast({ type: 'success', title: 'Receipt sent', message: 'The agent will confirm and top up your account.' }); setUrl(''); onDone(); }
      catch (err) { addToast({ type: 'error', title: 'Receipt', message: (err as Error).message }); }
      finally { setBusy(false); }
    }}>
      <input required type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste telebirr / CBE receipt link"
        className="min-w-0 flex-1 rounded-md border border-ink-700 bg-ink-950 px-2.5 py-2 text-xs text-white outline-none focus:border-brand" />
      <button disabled={busy} className="flex items-center gap-1 rounded-md bg-brand px-3 text-xs font-extrabold text-ink-950 disabled:opacity-60">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}Send
      </button>
    </form>
  );
};

export const DepositModal: React.FC = () => {
  const { isDepositOpen, setIsDepositOpen, balance, walletTab, user, api, addToast, updateUserBalance, refreshLedger, socket } = useWallet();
  const [tab, setTab] = useState<WalletTab>(walletTab);
  const [cfg, setCfg] = useState<WalletConfig | null>(null);
  const [locked, setLocked] = useState(0);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [method, setMethod] = useState('');
  const [amount, setAmount] = useState('');
  const [agentName, setAgentName] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);

  const loadRequests = useCallback(() => {
    api<{ requests: PaymentRequest[] }>('/api/wallet/requests').then(d => setRequests(d.requests)).catch(() => {});
  }, [api]);

  useEffect(() => {
    if (!isDepositOpen) return;
    setTab(walletTab);
    api<{ locked: number }>('/api/wallet/bonus').then(d => setLocked(d.locked)).catch(() => {});
    api<WalletConfig>('/api/wallet/config').then(c => { setCfg(c); setMethod(m => m || c.methods[0]?.id || ''); }).catch(() => {});
    api<{ agents: AgentOption[] }>('/api/agents/list').then(d => setAgents(d.agents)).catch(() => {});
    loadRequests();
  }, [isDepositOpen, walletTab, api, loadRequests]);

  // Agent claimed / completed a request → refresh the list live
  useEffect(() => {
    if (!isDepositOpen || !socket) return;
    const on = () => loadRequests();
    socket.on('wallet:update', on);
    return () => { socket.off('wallet:update', on); };
  }, [isDepositOpen, socket, loadRequests]);

  useEffect(() => { if (user?.phone && !account) setAccount(user.phone); }, [user, account]);

  if (!isDepositOpen) return null;
  const m = cfg?.methods.find(x => x.id === method);
  const close = () => setIsDepositOpen(false);
  const agentOk = AGENT_METHODS.includes(method);
  const forMethod = agents.filter(a => a.methods.includes(method));
  const picked = agentName.trim() ? forMethod.find(a => a.name.toLowerCase() === agentName.trim().toLowerCase()) : undefined;
  const feePct = cfg?.feePct ?? 0;
  const amt = Number(amount) || 0;
  const keep = cfg?.keepBalance ?? 10;
  const withdrawable = Math.max(0, Math.round((balance - keep - Math.min(locked, balance)) * 100) / 100);
  const fee = Math.round(amt * feePct) / 100;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (agentName.trim() && !picked) { addToast({ type: 'error', title: 'Agent', message: `No ${m?.name ?? ''} agent called "${agentName}". Pick one from the list or leave it empty.` }); return; }
    setBusy(true);
    const agent = agentOk && picked ? picked.name : undefined;
    try {
      if (tab === 'deposit') {
        await api('/api/wallet/deposit', { body: { amount: amt, method, account, agent, receiptUrl: agent && receiptUrl ? receiptUrl : undefined } });
        addToast({ type: 'info', title: 'Deposit submitted', message: agent ? `Agent ${agent} will confirm your payment and top up your account.` : 'An agent will pick up your request — check History for where to send the money.' });
        setReceiptUrl('');
      } else {
        const d = await api<{ balance: number }>('/api/wallet/withdraw', { body: { amount: amt, method, account, agent } });
        updateUserBalance(d.balance);
        refreshLedger();
        addToast({ type: 'info', title: 'Withdrawal requested', message: `${money(amt - fee)} will be sent to ${account}${agent ? ` by agent ${agent}` : ''}.` });
      }
      setAmount('');
      loadRequests();
      setTab('history');
    } catch (err) {
      addToast({ type: 'error', title: tab === 'deposit' ? 'Deposit failed' : 'Withdrawal failed', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: WalletTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'deposit', label: 'Deposit', icon: ArrowDownToLine },
    { id: 'withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
    { id: 'history', label: 'History', icon: History }
  ];
  const pending = requests.filter(r => r.status === 'pending' || r.status === 'claimed').length;

  return (
    <Modal icon={Wallet} title="Wallet" subtitle={user ? `${user.username} · ${user.phone ?? ''}` : undefined} width="max-w-md" onClose={close}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-lg bg-gradient-to-r from-ink-900 to-ink-700 px-4 py-3">
          <span className="text-sm text-ink-400">Balance</span>
          <span className="text-xl font-black text-white tabular-nums">{money(balance)}</span>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg bg-ink-950 p-1">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`relative flex items-center justify-center gap-1.5 rounded-md py-2 text-sm font-bold transition-colors ${tab === t.id ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-white'}`}>
              <t.icon className="w-4 h-4" />{t.label}
              {t.id === 'history' && pending > 0 && <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-black text-ink-950">{pending}</span>}
            </button>
          ))}
        </div>

        {tab === 'history' ? (
          <ul className="space-y-2">
            {requests.length === 0 && <li className="py-8 text-center text-sm text-ink-400">No deposits or withdrawals yet.</li>}
            {requests.map(r => (
              <li key={r.id} className="rounded-lg bg-ink-900 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  {r.kind === 'deposit' ? <ArrowDownToLine className="w-4 h-4 text-win" /> : <ArrowUpFromLine className="w-4 h-4 text-amber-300" />}
                  <span className="text-sm font-bold capitalize text-white">{r.kind}</span>
                  <span className="text-xs text-ink-400">{cfg?.methods.find(x => x.id === r.method)?.name ?? r.method}</span>
                  <span className="ml-auto text-sm font-extrabold tabular-nums text-white">{money(r.amount)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-400">
                  <span>{new Date(r.createdAt).toLocaleString()}</span>
                  <span className="truncate">{r.agentName ? `Agent ${r.agentName}` : r.kind === 'deposit' ? (r.reference ? `Ref ${r.reference}` : 'Waiting for an agent') : `To ${r.account}`}</span>
                  <span className="ml-auto"><StatusPill status={r.status} /></span>
                </div>
                {r.fee !== undefined && r.net !== undefined && (
                  <div className="mt-1 text-[11px] text-ink-400">Fee {money(r.fee)} · {r.kind === 'deposit' ? 'credited' : 'you receive'} <b className="text-ink-200">{money(r.net)}</b></div>
                )}
                {r.kind === 'deposit' && r.status === 'claimed' && r.payTo && (
                  <div className="mt-2">
                    <PayTo title={`Send ${money(r.amount)} to agent ${r.agentName}`} account={r.payTo.account} sub={`${cfg?.methods.find(x => x.id === r.method)?.name ?? r.method} · ${r.payTo.holder}`} />
                    {r.receiptUrl
                      ? <p className="mt-1.5 flex items-center gap-1 text-[11px] text-win"><Check className="w-3 h-3" />Receipt sent — waiting for the agent to confirm</p>
                      : <ReceiptForm id={r.id} onDone={loadRequests} />}
                  </div>
                )}
                {r.kind === 'withdraw' && r.status === 'claimed' && <p className="mt-1 text-[11px] text-amber-300">Agent {r.agentName} is sending your money{r.agentPhone ? ` · agent phone ${r.agentPhone}` : ''}</p>}
                {r.payoutReceipt && <a href={r.payoutReceipt} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex items-center gap-1 text-[11px] text-brand hover:underline"><Link2 className="w-3 h-3" />Payout receipt</a>}
                {r.note && <p className="mt-1 text-[11px] text-ink-300">Note: {r.note}</p>}
              </li>
            ))}
          </ul>
        ) : !cfg ? (
          <div className="grid place-items-center py-10"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>
        ) : cfg.methods.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-400">Payments are temporarily unavailable.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <MethodPicker methods={cfg.methods} value={method} onChange={setMethod} />

            {agentOk ? (
              <div>
                <span className="mb-1.5 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-ink-400">
                  <span className="flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5" />Agent</span>
                  <span className="normal-case tracking-normal font-semibold">{forMethod.length} online for {m?.name}</span>
                </span>
                <input list="agent-list" className={text} maxLength={20} value={agentName} onChange={e => setAgentName(e.target.value)}
                  placeholder="Type agent name — or leave empty for any agent" />
                <datalist id="agent-list">{forMethod.map(a => <option key={a.id} value={a.name}>{a.holder}</option>)}</datalist>
                {agentName.trim() && !picked && <p className="mt-1 text-[11px] text-red-300">No {m?.name} agent with that name.</p>}
              </div>
            ) : tab === 'deposit' && m && (
              <PayTo title="Step 1 · Send money to" account={m.account} sub={`${m.name} · ${m.holder} — reviewed by our team`} />
            )}

            {tab === 'deposit' && agentOk && picked && (() => {
              const full = agents.find(a => a.id === picked.id);
              return full ? <p className="rounded-md bg-ink-900 px-3 py-2 text-[11px] text-ink-300">After you submit, the History tab shows <b className="text-white">{full.holder}</b>'s {m?.name} account. Send the money there and paste the receipt link.</p> : null;
            })()}
            {tab === 'deposit' && agentOk && !picked && (
              <p className="rounded-md bg-ink-900 px-3 py-2 text-[11px] text-ink-300">The first free agent claims your request. Then the History tab shows where to send the money.</p>
            )}

            <AmountInput value={amount} onChange={setAmount}
              min={tab === 'deposit' ? cfg.minDeposit : cfg.minWithdraw}
              max={tab === 'deposit' ? cfg.maxDeposit : Math.min(cfg.maxWithdraw, Math.max(withdrawable, cfg.minWithdraw))}
              quick={tab === 'deposit' ? [100, 500, 1000, 5000] : [100, 500, 1000, Math.floor(withdrawable)].filter((v, i, a) => v > 0 && v <= withdrawable && a.indexOf(v) === i)} />
            {tab === 'withdraw' && (
              <p className={`rounded-md px-3 py-2 text-[11px] ${withdrawable >= cfg.minWithdraw ? 'bg-ink-900 text-ink-300' : 'bg-amber-400/10 text-amber-200'}`}>
                You must keep <b className="text-white">{money(keep)}</b> in your account. Available to withdraw: <b className="text-win">{money(withdrawable)}</b>
                {locked > 0 && <><br />Bonus {money(Math.min(locked, balance))} is locked until the bonus progress is complete.</>}
              </p>
            )}

            {feePct > 0 && amt > 0 && (
              <div className="flex items-center justify-between rounded-md border border-ink-700 bg-ink-900 px-3 py-2 text-xs">
                <span className="text-ink-400">Service fee {feePct}% <b className="text-ink-200">−{money(fee)}</b></span>
                <span className="text-ink-400">{tab === 'deposit' ? 'Credited' : 'You receive'} <b className="text-win">{money(amt - fee)}</b></span>
              </div>
            )}

            {tab === 'deposit' ? (
              agentOk
                ? picked && <input className={text} type="url" maxLength={500} placeholder="Receipt link (optional — you can add it later)" value={receiptUrl} onChange={e => setReceiptUrl(e.target.value)} />
                : <input className={text} maxLength={60} placeholder="Sender phone / account" value={account} onChange={e => setAccount(e.target.value)} />
            ) : (
              <input className={text} required minLength={4} maxLength={60} placeholder={`Your ${m?.name ?? ''} account / phone`} value={account} onChange={e => setAccount(e.target.value)} />
            )}

            <button type="submit" disabled={busy || !method}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-brand text-sm font-extrabold text-ink-950 hover:bg-brand-hover disabled:opacity-60">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {tab === 'deposit' ? 'Submit deposit' : 'Request withdrawal'}
            </button>
            {user && (
              <div className="flex items-center gap-2 rounded-md bg-ink-900 px-3 py-2 text-[11px] text-ink-400">
                <span>Paying an agent in person? Give them your client ID:</span>
                <b className="font-mono text-ink-200 truncate">{user.id}</b>
                <CopyBtn value={user.id} />
              </div>
            )}
            <p className="text-center text-[11px] text-ink-500">
              {tab === 'deposit' ? 'Your balance is topped up when the agent confirms your payment.' : 'The amount is held from your balance until the payout is sent. Rejected requests are refunded.'}
            </p>
          </form>
        )}
      </div>
    </Modal>
  );
};
