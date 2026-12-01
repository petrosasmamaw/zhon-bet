import React, { useEffect, useState } from 'react';
import { X, Plane, OctagonX, Radio, PauseCircle, Dices, Coins, Wallet, TrendingUp, Activity } from 'lucide-react';
import { useWallet, type GameSetting } from '../../context/WalletContext.js';
import type { WalletTransaction } from '../../types.js';
import { ActionDialog, Btn, Kpi, Table, Td, money, useAdminAction, useAdminData, when } from './ui.js';

type Stat = { bets: number; wagered: number; paid: number; ggr: number };
type Row = WalletTransaction & { username: string };

const PHASE: Record<string, string> = { PREPARING: 'Taking bets', FLYING: 'Flying', CRASHED: 'Round over' };

/** Compact live result for the games table. */
export const LiveCell: React.FC<{ id: string }> = ({ id }) => {
  const { jetxRound } = useWallet();
  if (id !== 'jetx') return <LastResult id={id} />;
  if (!jetxRound) return <span className="text-ink-500">—</span>;
  const c = jetxRound.phase === 'FLYING' ? 'text-win' : jetxRound.phase === 'CRASHED' ? 'text-red-300' : 'text-amber-300';
  return (
    <span className="flex items-center gap-1.5 tabular-nums">
      {jetxRound.phase === 'FLYING' && <span className="h-2 w-2 animate-pulse rounded-full bg-win" />}
      <b className={c}>{jetxRound.phase === 'PREPARING' ? `${Math.ceil(jetxRound.timeRemaining ?? 0)}s` : `${jetxRound.multiplier.toFixed(2)}x`}</b>
      <span className="text-[11px] text-ink-500">{PHASE[jetxRound.phase]}</span>
    </span>
  );
};

const LastResult: React.FC<{ id: string }> = ({ id }) => {
  const { data } = useAdminData<{ bets: Row[] }>(`/api/admin/bets?game=${id}&q=&min=`, 5000);
  const b = data?.bets?.[0];
  if (!b) return <span className="text-ink-500">No bets yet</span>;
  return (
    <span className={`tabular-nums font-bold ${b.type === 'payout' ? 'text-win' : 'text-ink-300'}`}>
      {b.multiplier ? `${b.multiplier.toFixed(2)}x` : b.type} <span className="text-[11px] font-normal text-ink-500">{when(b.timestamp)}</span>
    </span>
  );
};

export const GameControlModal: React.FC<{
  id: string; name: string; g: GameSetting; stat?: Stat; onClose: () => void; onSaved: () => void;
}> = ({ id, name, g, stat, onClose, onSaved }) => {
  const { run, busy } = useAdminAction();
  const [d, setD] = useState<GameSetting>(g);
  const [voiding, setVoiding] = useState(false);
  useEffect(() => setD(g), [g]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !voiding && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose, voiding]);
  const dirty = JSON.stringify(d) !== JSON.stringify(g);
  const save = async (next: GameSetting, msg: string) => {
    if (await run('/api/admin/settings', { games: { [id]: next } }, msg, 'PUT')) onSaved();
  };
  const rtp = stat && stat.wagered > 0 ? (stat.paid / stat.wagered) * 100 : 0;

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/70 p-4" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="w-full max-w-4xl rounded-xl border border-ink-700 bg-ink-800 shadow-2xl">
        <header className="flex items-center gap-3 border-b border-ink-700 px-5 py-3">
          <Radio className="h-4 w-4 text-win" />
          <h3 className="text-base font-extrabold text-white">{name} — live control</h3>
          <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${g.enabled ? 'bg-win/15 text-win' : 'bg-red-500/15 text-red-300'}`}>{g.enabled ? 'OPEN' : 'CLOSED'}</span>
          <button onClick={onClose} aria-label="Close" className="ml-auto text-ink-400 hover:text-white"><X className="h-5 w-5" /></button>
        </header>

        <div className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi icon={Dices} label="Bets" value={String(stat?.bets ?? 0)} />
            <Kpi icon={Coins} label="Wagered" value={money(stat?.wagered ?? 0)} />
            <Kpi icon={Wallet} tone="loss" label="Paid out" value={money(stat?.paid ?? 0)} />
            <Kpi icon={TrendingUp} tone="win" label="GGR" value={money(stat?.ggr ?? 0)} />
            <Kpi icon={Activity} tone="info" label="Actual RTP" value={`${rtp.toFixed(1)}%`} />
          </div>

          {id === 'jetx' ? <SkyJetLive onVoid={() => setVoiding(true)} /> : <><DemoControl id={id} /><GameFeed id={id} /></>}

          <section className="rounded-lg border border-ink-700 bg-ink-900 p-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-ink-400">Controls</h4>
            <div className="flex flex-wrap items-end gap-3">
              <Btn size="md" tone={g.enabled ? 'loss' : 'win'} disabled={busy}
                onClick={() => save({ ...g, enabled: !g.enabled }, g.enabled ? `${name} closed` : `${name} opened`)}>
                <PauseCircle className="h-4 w-4" />{g.enabled ? 'Close game' : 'Open game'}
              </Btn>
              {([['minBet', 'Min bet'], ['maxBet', 'Max bet'], ['maxPayout', 'Max payout']] as const).map(([k, l]) => (
                <label key={k} className="text-[11px] font-bold uppercase tracking-widest text-ink-500">{l}
                  <input type="number" min={0} value={d[k]} onChange={e => setD({ ...d, [k]: Number(e.target.value) })}
                    className="mt-1 block w-28 rounded-md border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm tabular-nums text-white outline-none focus:border-brand" />
                </label>
              ))}
              <Btn size="md" tone="brand" disabled={!dirty || busy} onClick={() => save(d, 'Limits saved')}>Save limits</Btn>
            </div>
            <p className="mt-3 text-[11px] text-ink-500">
              {id === 'jetx'
                ? 'Closing SkyJet lets the current flight finish normally, then holds: no new round starts until you reopen it. '
                : 'Closing stops new bets immediately; rounds already in progress finish normally. '}
              Outcomes are provably fair and cannot be set or changed.
            </p>
          </section>
        </div>
      </div>

      {voiding && (
        <ActionDialog title="Cancel this SkyJet round?" tone="loss" confirm="Cancel round & refund"
          message={<>The round stops now and <b>every stake that hasn't cashed out is refunded in full</b>. Players see the reason in chat. Use this only for a technical fault.</>}
          fields={[{ name: 'reason', label: 'Reason (shown to players)', required: true, placeholder: 'e.g. Server connection issue' }]}
          onClose={() => setVoiding(false)}
          onSubmit={v => run('/api/admin/games/jetx/void', { reason: v.reason }, 'Round cancelled — stakes refunded')} />
      )}
    </div>
  );
};

const SkyJetLive: React.FC<{ onVoid: () => void }> = ({ onVoid }) => {
  const { jetxRound: r, recentRounds } = useWallet();
  const { run, busy } = useAdminAction();
  const { data } = useAdminData<{ paused: boolean; demo: boolean }>('/api/admin/games/jetx/state', 2000);
  if (!r) return <p className="text-sm text-ink-400">Connecting to the live round…</p>;
  const real = r.bets.filter(b => !b.isBot);
  const open = real.filter(b => !b.cashedOut && !b.crashed);
  const staked = real.reduce((s, b) => s + b.betAmount, 0);
  const paid = real.reduce((s, b) => s + (b.payout ?? 0), 0);
  const exposure = open.reduce((s, b) => s + b.betAmount * r.multiplier, 0);
  const tone = r.phase === 'FLYING' ? 'text-win' : r.phase === 'CRASHED' ? 'text-red-300' : 'text-amber-300';

  return (
    <section className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <div className="flex flex-col items-center justify-center rounded-lg border border-ink-700 bg-ink-950 p-5 text-center">
        <Plane className={`mb-2 h-7 w-7 ${tone}`} />
        <div className={`text-5xl font-black tabular-nums ${tone}`}>{r.phase === 'PREPARING' ? `${Math.ceil(r.timeRemaining ?? 0)}s` : `${r.multiplier.toFixed(2)}x`}</div>
        <div className="mt-1 text-xs font-bold uppercase tracking-widest text-ink-400">Round #{r.roundNumber} · {PHASE[r.phase]}</div>
        {data?.paused && <div className="mt-2 rounded bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">PAUSED: game closed</div>}
        <div className="mt-4 grid w-full grid-cols-3 gap-2 text-[11px]">
          <div><div className="text-ink-500">Staked</div><b className="tabular-nums text-white">{money(staked)}</b></div>
          <div><div className="text-ink-500">Cashed</div><b className="tabular-nums text-win">{money(paid)}</b></div>
          <div><div className="text-ink-500">Exposure</div><b className="tabular-nums text-amber-300">{money(exposure)}</b></div>
        </div>
        {data?.demo && (
          <div className="mt-4 w-full">
            <Btn size="md" tone="brand" disabled={busy || r.phase !== 'FLYING'} onClick={() => run('/api/admin/games/jetx/stop', {}, 'Jet stopped')}>
              <Plane className="h-4 w-4" />Stop jet now (demo)
            </Btn>
          </div>
        )}
        <div className="mt-2 w-full">
          <Btn size="md" tone="loss" disabled={r.phase === 'CRASHED'} onClick={onVoid}>
            <OctagonX className="h-4 w-4" />Emergency: cancel &amp; refund
          </Btn>
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-1">
          {recentRounds.slice(0, 10).map(x => (
            <span key={x.roundId} className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${x.operatorStopped ? 'bg-amber-400/15 text-amber-300' : x.crashPoint >= 2 ? 'bg-win/15 text-win' : 'bg-ink-700 text-ink-300'}`}>{x.crashPoint.toFixed(2)}x{x.operatorStopped ? ' ■' : ''}</span>
          ))}
        </div>
      </div>
      <div className="max-h-[340px] overflow-y-auto rounded-lg border border-ink-700">
        <Table head={['Player', 'Stake', 'Auto', 'Status', 'Payout / live value']}>
          {real.length === 0 && <tr><Td className="text-ink-500">No real-player bets this round</Td></tr>}
          {real.map(b => (
            <tr key={b.id}>
              <Td className="font-bold text-white">{b.username}</Td>
              <Td className="tabular-nums">{money(b.betAmount)}</Td>
              <Td className="tabular-nums text-ink-400">{b.autoCashOut ? `${b.autoCashOut.toFixed(2)}x` : '—'}</Td>
              <Td>{b.cashedOut ? <span className="font-bold text-win">Cashed @ {b.cashedOutMultiplier?.toFixed(2)}x</span>
                : b.crashed ? <span className="text-red-300">Lost</span> : <span className="text-amber-300">In flight</span>}</Td>
              <Td className="tabular-nums">{b.cashedOut ? money(b.payout ?? 0) : b.crashed ? '—' : money(b.betAmount * r.multiplier)}</Td>
            </tr>
          ))}
        </Table>
      </div>
    </section>
  );
};

const GameFeed: React.FC<{ id: string }> = ({ id }) => {
  const { data } = useAdminData<{ bets: Row[] }>(`/api/admin/bets?game=${id}&q=&min=`, 2000);
  const rows = data?.bets?.slice(0, 25) ?? [];
  return (
    <section className="max-h-[340px] overflow-y-auto rounded-lg border border-ink-700">
      <Table head={['Time', 'Player', 'Type', 'Amount', 'Multiplier', 'Profit']}>
        {rows.length === 0 && <tr><Td className="text-ink-500">No rounds yet</Td></tr>}
        {rows.map(b => (
          <tr key={b.id}>
            <Td className="text-ink-400">{when(b.timestamp)}</Td>
            <Td className="font-bold text-white">{b.username}</Td>
            <Td className="text-[11px] font-bold uppercase text-ink-300">{b.type}</Td>
            <Td className="tabular-nums">{money(b.amount)}</Td>
            <Td className="tabular-nums">{b.multiplier ? `${b.multiplier.toFixed(2)}x` : '—'}</Td>
            <Td className={`tabular-nums font-bold ${(b.profit ?? 0) > 0 ? 'text-win' : (b.profit ?? 0) < 0 ? 'text-red-300' : 'text-ink-400'}`}>{b.profit != null ? money(b.profit) : '—'}</Td>
          </tr>
        ))}
      </Table>
    </section>
  );
};

type Mode = 'fair' | 'win' | 'lose';
const MODES: [Mode, string, string][] = [
  ['fair', 'Fair (provably fair)', 'bg-ink-700 text-white'],
  ['win', 'Force player WIN', 'bg-win text-ink-950'],
  ['lose', 'Force player LOSE', 'bg-red-500 text-white']
];

/** Demo-only: force the next results of this game. Hidden unless the server runs with DEMO_MODE=true. */
const DemoControl: React.FC<{ id: string }> = ({ id }) => {
  const { data, reload } = useAdminData<{ demo: boolean; modes: Record<string, Mode> }>('/api/admin/games/control', 0);
  const { run, busy } = useAdminAction();
  if (!data?.demo || !data.modes[id]) return null;
  const cur = data.modes[id];
  return (
    <section className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h4 className="text-xs font-bold uppercase tracking-widest text-amber-300">Demo outcome control</h4>
        <span className="text-[11px] text-ink-400">Applies to every new result in this game until you set it back to Fair. Resets to Fair on server restart.</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {MODES.map(([m, label, on]) => (
          <button key={m} disabled={busy || cur === m}
            onClick={async () => { if (await run('/api/admin/games/control', { game: id, mode: m }, `Mode: ${label}`, 'PUT')) reload(); }}
            className={`rounded-md px-3 py-2 text-xs font-extrabold transition-colors ${cur === m ? on + ' ring-2 ring-white/40' : 'bg-ink-900 text-ink-300 hover:bg-ink-700'}`}>
            {label}
          </button>
        ))}
      </div>
    </section>
  );
};
