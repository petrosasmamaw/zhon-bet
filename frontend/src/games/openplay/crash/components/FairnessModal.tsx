// Fairness modal: shows the committed hash for the live round and the revealed seed of past rounds.
// It only checks sha256(seed) === hash (a commitment check); outcomes are never computed here.
import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, ShieldAlert } from 'lucide-react';
import type { CrashHistoryItem } from '../useOpenPlayCrash.js';

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

interface Props { currentHash: string | null; history: CrashHistoryItem[]; selected: CrashHistoryItem | null; onSelect: (h: CrashHistoryItem) => void; onClose: () => void }

export function FairnessModal({ currentHash, history, selected, onSelect, onClose }: Props) {
  const pick = selected ?? history[0] ?? null;
  const [match, setMatch] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    setMatch(null);
    if (pick && crypto?.subtle) void sha256Hex(pick.seed).then(h => alive && setMatch(h === pick.hash));
    return () => { alive = false; };
  }, [pick]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="openplay-root w-full max-w-lg rounded-2xl bg-ink-900 border border-ink-700 p-5 space-y-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">Provably fair</h2>
          <button onClick={onClose} className="p-1 rounded-lg text-ink-400 hover:text-white" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="space-y-1">
          <div className="text-xs font-semibold text-ink-400">Next / current round — seed hash (committed before betting)</div>
          <code className="block break-all rounded-lg bg-ink-950 p-2 text-xs text-sky-300">{currentHash ?? '—'}</code>
        </div>
        {pick ? (
          <div className="space-y-2 rounded-xl bg-ink-850 border border-ink-700 p-3">
            <div className="flex items-center justify-between text-sm"><span className="text-ink-400">Round</span><span className="font-mono-tech text-ink-300 truncate ml-3">{pick.id}</span></div>
            <div className="flex items-center justify-between text-sm"><span className="text-ink-400">Crash point</span><span className="font-mono-tech font-bold text-white">{pick.crashPoint.toFixed(2)}×</span></div>
            <div className="text-xs text-ink-400">Revealed seed</div>
            <code className="block break-all rounded-lg bg-ink-950 p-2 text-xs text-amber-200">{pick.seed}</code>
            <div className="text-xs text-ink-400">Hash</div>
            <code className="block break-all rounded-lg bg-ink-950 p-2 text-xs text-ink-300">{pick.hash}</code>
            <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${match ? 'text-emerald-400' : match === false ? 'text-red-400' : 'text-ink-400'}`}>
              {match === false ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
              {match === null ? 'Checking sha256(seed)…' : match ? 'sha256(seed) matches the committed hash' : 'Hash mismatch'}
            </div>
          </div>
        ) : <p className="text-sm text-ink-400">No finished rounds yet.</p>}
        <p className="text-xs text-ink-400 leading-relaxed">
          Crash point = max(1.00, ⌊99 / (1 − u)⌋ / 100), where u is the first 52 bits of HMAC-SHA256(seed, roundId) divided by 2⁵². This gives a 99% return for any cash-out target.
        </p>
        {history.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {history.slice(0, 20).map(h => (
              <button key={h.id} onClick={() => onSelect(h)} className={`rounded-md px-2 py-1 text-xs font-mono-tech ${pick?.id === h.id ? 'bg-white text-ink-950' : 'bg-ink-800 text-ink-300 hover:bg-ink-700'}`}>{h.crashPoint.toFixed(2)}×</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
