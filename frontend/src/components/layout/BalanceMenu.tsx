import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Wallet, ChevronDown, Gift, Lock, CheckCircle2, ArrowUpFromLine } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';

// ==========================================
// HEADER BALANCE — click to see real balance, bonus and the bonus wagering progress
// ==========================================

export interface BonusInfo {
  code: string; amount: number; status: 'active' | 'completed' | 'lost' | 'cancelled';
  locked: number; wagered: number; required: number; wagerX: number; times: number; progress: number;
}
interface BonusResp { balance: number; real: number; locked: number; keep: number; bonus: BonusInfo | null }

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const BalanceMenu: React.FC = () => {
  const { balance, api, socket, openWallet } = useWallet();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<BonusResp | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(() => { api<BonusResp>('/api/wallet/bonus').then(setData).catch(() => {}); }, [api]);

  useEffect(() => { load(); }, [load, balance]);
  useEffect(() => {
    if (!socket) return;
    socket.on('bonus:update', load);
    return () => { socket.off('bonus:update', load); };
  }, [socket, load]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const b = data?.bonus;
  const active = b?.status === 'active';
  const locked = active ? Math.min(b!.locked, balance) : 0;
  const real = Math.max(0, balance - locked);
  const pct = b ? Math.round(b.progress * 1000) / 10 : 0;
  const withdrawable = Math.max(0, real - (data?.keep ?? 10));

  return (
    <div ref={ref} className="relative min-w-0 flex">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Show balance details"
        className="flex items-center gap-2 px-3 sm:px-4 py-2 min-w-0 hover:bg-ink-900 transition-colors">
        <Wallet className="w-4 h-4 text-ink-400 shrink-0" />
        <span className="font-bold text-white tabular-nums text-sm truncate">${fmt(balance)}</span>
        {active && <Gift className="w-3.5 h-3.5 text-brand shrink-0" />}
        <ChevronDown className={`w-3.5 h-3.5 text-ink-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+8px)] z-50 w-[min(320px,calc(100vw-32px))] rounded-lg border border-ink-700 bg-ink-850 p-4 shadow-2xl">
          <div className="space-y-2.5">
            <Row icon={<Wallet className="w-4 h-4 text-win" />} label="Balance" value={real} strong />
            <Row icon={<Gift className="w-4 h-4 text-brand" />} label={b && active ? `Bonus · ${b.code}` : 'Bonus'} value={locked} />
            <div className="flex justify-between border-t border-ink-700 pt-2.5 text-xs text-ink-400">
              <span>Total</span><span className="font-bold tabular-nums text-white">${fmt(balance)}</span>
            </div>
          </div>

          {b && (active || b.status === 'completed') && (
            <div className="mt-4 rounded-md bg-ink-950 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest">
                <span className="text-ink-400">Bonus progress</span>
                {active ? <span className="text-brand">{pct}%</span> : <span className="flex items-center gap-1 text-win"><CheckCircle2 className="w-3.5 h-3.5" />Done</span>}
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full rounded-full transition-[width] duration-500 ${active ? 'bg-gradient-to-r from-brand to-amber-300' : 'bg-win'}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-ink-300">
                <span>${fmt(b.wagered)} / ${fmt(b.required)} staked</span>
                <span className="font-bold text-white">{Math.min(b.times, b.wagerX).toFixed(1)} / {b.wagerX}×</span>
              </div>
              <p className="mt-2 flex gap-1.5 text-[11px] leading-snug text-ink-400">
                {active
                  ? <><Lock className="w-3.5 h-3.5 shrink-0 text-amber-300" />Stake the bonus {b.wagerX} times (${fmt(b.required)} total, any odds) to make it withdrawable. ${fmt(Math.max(0, b.required - b.wagered))} left.</>
                  : <>Wagering complete — your bonus is now normal balance.</>}
              </p>
            </div>
          )}

          <button onClick={() => { setOpen(false); openWallet('withdraw'); }}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md bg-ink-800 py-2 text-xs font-bold text-ink-200 hover:bg-ink-700">
            <ArrowUpFromLine className="w-3.5 h-3.5" />Withdraw · ${fmt(withdrawable)} available
          </button>
        </div>
      )}
    </div>
  );
};

const Row: React.FC<{ icon: React.ReactNode; label: string; value: number; strong?: boolean }> = ({ icon, label, value, strong }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="flex items-center gap-2 text-sm text-ink-300">{icon}{label}</span>
    <span className={`tabular-nums ${strong ? 'text-base font-black text-white' : 'text-sm font-bold text-brand'}`}>${fmt(value)}</span>
  </div>
);
