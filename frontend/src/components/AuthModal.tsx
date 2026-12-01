import React, { useState } from 'react';
import { Eye, EyeOff, Phone, Lock, User as UserIcon, LogIn, UserPlus, Loader2, Ticket } from 'lucide-react';
import { useWallet } from '../context/WalletContext.js';
import { Modal } from './ui/Modal.js';

const Field: React.FC<{
  icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode;
}> = ({ icon: Icon, label, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-ink-400">{label}</span>
    <span className="flex items-center gap-2 rounded-md border border-ink-700 bg-ink-950 px-3 focus-within:border-brand">
      <Icon className="w-4 h-4 text-ink-500 shrink-0" />
      {children}
    </span>
  </label>
);

const input = 'w-full min-w-0 bg-transparent py-3 text-sm font-semibold text-white placeholder:text-ink-600 outline-none';

/** Phone-number sign in / registration. */
export const AuthModal: React.FC = () => {
  const { authMode, setAuthMode, login, register } = useWallet();
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [coupon, setCoupon] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!authMode) return null;
  const isLogin = authMode === 'login';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isLogin && password !== confirm) return setError('Passwords do not match');
    setBusy(true);
    const err = isLogin ? await login(phone, password) : await register(phone, username, password, coupon.trim() || undefined);
    setBusy(false);
    if (err) setError(err);
    else { setPassword(''); setConfirm(''); }
  };
  const swap = (m: 'login' | 'register') => { setAuthMode(m); setError(null); };

  return (
    <Modal
      icon={isLogin ? LogIn : UserPlus}
      title={isLogin ? 'Sign in' : 'Create account'}
      subtitle={isLogin ? 'Welcome back to Zhon Bet' : 'Register with your phone number'}
      width="max-w-sm"
      onClose={() => setAuthMode(null)}
    >
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-ink-950 p-1">
        {(['login', 'register'] as const).map(m => (
          <button
            key={m} type="button" onClick={() => swap(m)}
            className={`rounded-md py-2 text-sm font-bold transition-colors ${authMode === m ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-white'}`}
          >
            {m === 'login' ? 'Sign in' : 'Register'}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-4">
        <Field icon={Phone} label={isLogin ? 'Phone number or agent email' : 'Phone number'}>
          {!(isLogin && phone.includes('@')) && <span className="text-sm font-semibold text-ink-400">+251</span>}
          <input
            className={input} type={isLogin ? 'text' : 'tel'} inputMode={isLogin ? 'email' : 'tel'} autoComplete={isLogin ? 'username' : 'tel'} required
            placeholder={isLogin ? '09XXXXXXXX or agent@email.com' : '09XXXXXXXX'}
            value={phone} onChange={e => setPhone(e.target.value)} maxLength={isLogin ? 120 : 14}
          />
        </Field>
        {!isLogin && (
          <Field icon={UserIcon} label="Username">
            <input className={input} required minLength={3} maxLength={20} autoComplete="nickname" placeholder="Shown in chat & leaderboards"
              value={username} onChange={e => setUsername(e.target.value)} />
          </Field>
        )}
        <Field icon={Lock} label="Password">
          <input
            className={input} type={show ? 'text' : 'password'} required minLength={6} autoComplete={isLogin ? 'current-password' : 'new-password'}
            placeholder={isLogin ? 'Your password' : 'At least 6 characters'} value={password} onChange={e => setPassword(e.target.value)}
          />
          <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="text-ink-500 hover:text-white">
            {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </Field>
        {!isLogin && (
          <Field icon={Lock} label="Confirm password">
            <input className={input} type={show ? 'text' : 'password'} required minLength={6} autoComplete="new-password"
              placeholder="Repeat password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          </Field>
        )}
        {!isLogin && (
          <Field icon={Ticket} label="Coupon code (optional)">
            <input className={`${input} uppercase tracking-widest`} maxLength={20} autoComplete="off" placeholder="Have a bonus code?"
              value={coupon} onChange={e => setCoupon(e.target.value.toUpperCase().replace(/\s+/g, ''))} />
          </Field>
        )}

        {error && <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300">{error}</p>}

        <button
          type="submit" disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-brand text-sm font-extrabold text-ink-950 hover:bg-brand-hover disabled:opacity-60"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {isLogin ? 'Sign in' : 'Create account'}
        </button>
        <p className="text-center text-xs text-ink-400">
          {isLogin ? 'New to Zhon Bet? ' : 'Already have an account? '}
          <button type="button" onClick={() => swap(isLogin ? 'register' : 'login')} className="font-bold text-brand hover:underline">
            {isLogin ? 'Create an account' : 'Sign in'}
          </button>
        </p>
        {!isLogin && <p className="text-center text-[11px] text-ink-500">You must be 18+ to play. Please gamble responsibly.</p>}
      </form>
    </Modal>
  );
};
