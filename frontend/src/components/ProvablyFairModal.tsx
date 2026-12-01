import React, { useState, useEffect } from 'react';
import { ShieldCheck, Copy, Check, Lock, KeyRound, Hash, CircleCheck } from 'lucide-react';
import { useWallet } from '../context/WalletContext.js';
import { Modal } from './ui/Modal.js';

const inputCls =
  'w-full rounded-md bg-ink-950 border border-ink-700 px-3 py-2.5 text-sm text-white font-mono outline-none focus:border-ink-500 placeholder:text-ink-500';

export const ProvablyFairModal: React.FC = () => {
  const {
    isProvablyFairOpen,
    setIsProvablyFairOpen,
    selectedRoundForVerify,
    setSelectedRoundForVerify
  } = useWallet();

  const [game, setGame] = useState<'jetx' | 'chicken'>('jetx');
  const [serverSeed, setServerSeed] = useState<string>('');
  const [clientSeed, setClientSeed] = useState<string>('0000000000000000000453b342770a39c723f5b5');
  const [nonce, setNonce] = useState<number>(1042);
  const [verifiedResult, setVerifiedResult] = useState<{
    crashPoint?: number;
    trapIndices?: number[];
    serverSeedHash?: string;
    calculatedCrashPoint?: number;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [copied, setCopied] = useState<string | null>(null);

  // Sync with selected round if passed
  useEffect(() => {
    if (selectedRoundForVerify) {
      setServerSeed(selectedRoundForVerify.serverSeed || '');
      setClientSeed(selectedRoundForVerify.clientSeed || '0000000000000000000453b342770a39c723f5b5');
      setNonce(selectedRoundForVerify.nonce || 1042);
      handleVerify(
        selectedRoundForVerify.serverSeed || '',
        selectedRoundForVerify.clientSeed,
        selectedRoundForVerify.nonce,
        'jetx'
      );
    }
  }, [selectedRoundForVerify]);

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleVerify = async (sSeed = serverSeed, cSeed = clientSeed, nVal = nonce, gType = game) => {
    if (!sSeed || !cSeed) return;
    setLoading(true);

    try {
      const res = await fetch('/api/provably-fair/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverSeed: sSeed,
          clientSeed: cSeed,
          nonce: Number(nVal),
          game: gType
        })
      });
      const data = await res.json();
      if (res.ok) {
        setVerifiedResult(data);
      }
    } catch (err) {
      console.error('Verification failed', err);
    } finally {
      setLoading(false);
    }
  };

  if (!isProvablyFairOpen) return null;

  const close = () => {
    setIsProvablyFairOpen(false);
    setSelectedRoundForVerify(null);
  };

  const CopyBtn: React.FC<{ value: string; id: string }> = ({ value, id }) =>
    value ? (
      <button onClick={() => copyToClipboard(value, id)} className="flex items-center gap-1 text-xs text-ink-400 hover:text-white">
        {copied === id ? <Check className="w-3.5 h-3.5 text-win" /> : <Copy className="w-3.5 h-3.5" />}
        {copied === id ? 'Copied' : 'Copy'}
      </button>
    ) : null;

  return (
    <Modal icon={ShieldCheck} title="Provably Fair" subtitle="Verify any result with HMAC-SHA256" width="max-w-xl" onClose={close}>
      <div className="space-y-4">
        {/* Game selector */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-ink-950">
          {([['jetx', 'SkyJet'], ['chicken', 'Chicken Road']] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => { setGame(id); setVerifiedResult(null); }}
              className={`py-2 rounded-full text-sm font-bold transition-colors ${game === id ? 'bg-ink-600 text-white' : 'text-ink-400 hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Seeds */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-300"><Lock className="w-3.5 h-3.5" /> Server seed <span className="text-ink-500 font-normal">(revealed after the round)</span></label>
            <CopyBtn value={serverSeed} id="serverSeed" />
          </div>
          <input type="text" value={serverSeed} onChange={e => setServerSeed(e.target.value)} placeholder="e.g. 7c34ef9b841a207bc249..." className={inputCls} />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-300"><KeyRound className="w-3.5 h-3.5" /> Client seed</label>
            <CopyBtn value={clientSeed} id="clientSeed" />
          </div>
          <input type="text" value={clientSeed} onChange={e => setClientSeed(e.target.value)} className={inputCls} />
        </div>

        <div>
          <label className="flex items-center gap-1.5 mb-1.5 text-xs font-semibold text-ink-300"><Hash className="w-3.5 h-3.5" /> Nonce</label>
          <input type="number" value={nonce} onChange={e => setNonce(parseInt(e.target.value) || 0)} className={inputCls} />
        </div>

        <button
          id="verify-calculate-btn"
          onClick={() => handleVerify()}
          disabled={loading || !serverSeed || !clientSeed}
          className="w-full h-11 rounded-md bg-brand hover:bg-brand-hover text-ink-950 font-extrabold flex items-center justify-center gap-2 disabled:bg-ink-700 disabled:text-ink-400 disabled:cursor-not-allowed"
        >
          <ShieldCheck className="w-4 h-4" />
          {loading ? 'Verifying…' : 'Verify result'}
        </button>

        {/* Result */}
        {verifiedResult && (
          <div className="rounded-lg bg-ink-900 border border-win/30 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-win">
              <CircleCheck className="w-4 h-4" /> Result verified
            </div>
            {game === 'jetx' ? (
              <div>
                <div className="text-xs text-ink-400">Crash multiplier</div>
                <div className="text-3xl font-black text-white tabular-nums">{verifiedResult.calculatedCrashPoint?.toFixed(2)}x</div>
              </div>
            ) : (
              <div>
                <div className="text-xs text-ink-400">Trap lanes</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(verifiedResult.trapIndices || []).map(i => (
                    <span key={i} className="px-2 py-0.5 rounded-md bg-red-500/15 text-red-400 text-sm font-bold tabular-nums">#{i + 1}</span>
                  ))}
                </div>
              </div>
            )}
            <div className="pt-2 border-t border-ink-700 text-[11px] text-ink-400 break-all">
              <span className="font-semibold text-ink-300">Seed hash (SHA-256): </span>
              <span className="font-mono">{verifiedResult.serverSeedHash}</span>
            </div>
          </div>
        )}

        {/* How it works */}
        <div className="rounded-lg bg-ink-900 p-4 text-xs text-ink-400 leading-relaxed space-y-2">
          <h4 className="text-sm font-bold text-white">How it works</h4>
          <p>1. Before each round, the server creates a secret <code className="text-ink-300">serverSeed</code> and shows you its SHA-256 hash.</p>
          <p>2. The result is computed with <code className="text-ink-300">HMAC-SHA256(serverSeed, "clientSeed:nonce")</code>.</p>
          <p>3. The first 52 bits are mapped to the outcome: <code className="text-ink-300">crashPoint = floor((100·2⁵² − h) / (2⁵² − h)) / 100</code></p>
        </div>
      </div>
    </Modal>
  );
};
