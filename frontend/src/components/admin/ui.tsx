import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useWallet } from '../../context/WalletContext.js';

// ==========================================
// Small building blocks shared by the admin views
// ==========================================

export const money = (n: number) => `$${(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const when = (ts?: number) => (ts ? new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

/** GET an admin endpoint, re-poll every `every` ms, and refetch on demand. */
export function useAdminData<T>(path: string, every = 10_000) {
  const { api, addToast } = useWallet();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const failed = useRef(false);
  const load = useCallback(async () => {
    try {
      setData(await api<T>(path));
      failed.current = false;
    } catch (err) {
      if (!failed.current) addToast({ type: 'error', title: 'Admin', message: (err as Error).message });
      failed.current = true;
    } finally {
      setLoading(false);
    }
  }, [api, path, addToast]);
  useEffect(() => {
    setLoading(true);
    load();
    if (!every) return;
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [load, every]);
  return { data, loading, reload: load };
}

/** Run an admin mutation with toast feedback. Returns true on success. */
export function useAdminAction() {
  const { api, addToast } = useWallet();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (path: string, body: unknown, success: string, method = 'POST') => {
    setBusy(true);
    try {
      await api(path, { method, body });
      addToast({ type: 'success', title: 'Done', message: success });
      return true;
    } catch (err) {
      addToast({ type: 'error', title: 'Action failed', message: (err as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }, [api, addToast]);
  return { run, busy };
}

export const Card: React.FC<{ title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }> = ({ title, right, children, className = '', pad = true }) => (
  <section className={`rounded-xl border border-ink-700/60 bg-ink-800 ${className}`}>
    {(title || right) && (
      <header className="flex flex-wrap items-center gap-2 border-b border-ink-700/60 px-4 py-3">
        <h3 className="text-sm font-extrabold text-white">{title}</h3>
        <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>
      </header>
    )}
    <div className={pad ? 'p-4' : ''}>{children}</div>
  </section>
);

export const Kpi: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; icon: React.ComponentType<{ className?: string }>; tone?: 'brand' | 'win' | 'warn' | 'loss' | 'info'; onClick?: () => void }> = ({ label, value, sub, icon: Icon, tone = 'info', onClick }) => {
  const tones = { brand: 'bg-brand/15 text-brand', win: 'bg-win/15 text-win', warn: 'bg-amber-500/15 text-amber-300', loss: 'bg-red-500/15 text-red-300', info: 'bg-sky-500/15 text-sky-300' };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`flex items-start gap-3 rounded-xl border border-ink-700/60 bg-ink-800 p-4 text-left ${onClick ? 'hover:border-ink-500 transition-colors' : ''}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${tones[tone]}`}><Icon className="w-5 h-5" /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold uppercase tracking-widest text-ink-400">{label}</span>
        <span className="block truncate text-xl font-black text-white tabular-nums">{value}</span>
        {sub && <span className="block text-xs text-ink-400">{sub}</span>}
      </span>
    </Tag>
  );
};

export const Chips = <T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) => (
  <div className="flex flex-wrap gap-1 rounded-lg bg-ink-950 p-1">
    {options.map(o => (
      <button key={o.value} onClick={() => onChange(o.value)}
        className={`rounded-md px-3 py-1.5 text-xs font-bold capitalize transition-colors ${value === o.value ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-white'}`}>
        {o.label}{o.count !== undefined && o.count > 0 && <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[10px] font-black text-ink-950">{o.count}</span>}
      </button>
    ))}
  </div>
);

export const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string }> = ({ value, onChange, placeholder = 'Search' }) => (
  <label className="flex items-center gap-2 rounded-md border border-ink-700 bg-ink-950 px-3 focus-within:border-ink-500">
    <Search className="w-4 h-4 text-ink-500" />
    <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="w-40 sm:w-56 bg-transparent py-2 text-sm text-white placeholder:text-ink-500 outline-none" />
  </label>
);

export const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'brand' | 'win' | 'loss' | 'ghost'; size?: 'sm' | 'md' }> = ({ tone = 'ghost', size = 'sm', className = '', ...p }) => {
  const tones = {
    brand: 'bg-brand text-ink-950 hover:bg-brand-hover', win: 'bg-win text-ink-950 hover:brightness-110',
    loss: 'bg-red-500/90 text-white hover:bg-red-500', ghost: 'bg-ink-700 text-ink-200 hover:bg-ink-600 hover:text-white'
  };
  return <button {...p} className={`inline-flex items-center justify-center gap-1.5 rounded-md font-bold transition-colors disabled:opacity-50 ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm'} ${tones[tone]} ${className}`} />;
};

export const Table: React.FC<{ head: React.ReactNode[]; children: React.ReactNode; empty?: boolean; loading?: boolean }> = ({ head, children, empty, loading }) => (
  <div className="overflow-x-auto">
    <table className="w-full min-w-[720px] text-sm">
      <thead>
        <tr className="border-b border-ink-700/60 text-left text-[11px] uppercase tracking-widest text-ink-400">
          {head.map((h, i) => <th key={i} className="px-4 py-2.5 font-bold whitespace-nowrap">{h}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-700/40">{children}</tbody>
    </table>
    {loading && empty && <div className="grid place-items-center py-12"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>}
    {!loading && empty && <p className="py-12 text-center text-sm text-ink-400">Nothing here yet.</p>}
  </div>
);
export const Td: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({ className = '', ...p }) => <td {...p} className={`px-4 py-3 align-middle ${className}`} />;

/** Modal form used for approve/reject notes, balance adjustments, password resets, settlements. */
export interface DialogField { name: string; label: string; type?: 'text' | 'number' | 'password'; placeholder?: string; required?: boolean; defaultValue?: string }
export const ActionDialog: React.FC<{
  title: string; message?: React.ReactNode; fields?: DialogField[]; confirm: string; tone?: 'brand' | 'win' | 'loss';
  onClose: () => void; onSubmit: (values: Record<string, string>) => Promise<boolean | void>;
}> = ({ title, message, fields = [], confirm, tone = 'brand', onClose, onSubmit }) => {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(f => [f.name, f.defaultValue ?? ''])));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit(values);
    setBusy(false);
    if (ok !== false) onClose();
  };
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}
        className="w-full max-w-sm rounded-xl border border-ink-700 bg-ink-800 p-5 shadow-2xl">
        <div className="flex items-start gap-2">
          <h3 className="text-base font-extrabold text-white">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto text-ink-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        {message && <div className="mt-2 text-sm text-ink-300">{message}</div>}
        <div className="mt-4 space-y-3">
          {fields.map((f, i) => (
            <label key={f.name} className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">{f.label}</span>
              <input autoFocus={i === 0} type={f.type ?? 'text'} step={f.type === 'number' ? '0.01' : undefined} required={f.required} placeholder={f.placeholder}
                value={values[f.name]} onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))}
                className="w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2.5 text-sm font-semibold text-white placeholder:text-ink-600 outline-none focus:border-brand" />
            </label>
          ))}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Btn type="button" size="md" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" size="md" tone={tone} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{confirm}</Btn>
        </div>
      </form>
    </div>
  );
};
