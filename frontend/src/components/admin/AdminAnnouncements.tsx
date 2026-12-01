import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Eye, EyeOff, ArrowUp, ArrowDown, X, Loader2, ImageOff } from 'lucide-react';
import { BannerCard, type Announcement } from '../AnnouncementBanner.js';
import { ActionDialog, Btn, Card, useAdminAction, useAdminData, when } from './ui.js';

type Row = Announcement & { createdAt: number; updatedAt: number };
type Draft = Omit<Announcement, 'id' | 'order'> & { id?: string; order?: number };

const EMPTY: Draft = { title: '', subtitle: '', imageUrl: '', ctaLabel: 'Play now', ctaTarget: 'casino', badge: '', enabled: true };
const TARGETS = [
  ['casino', 'Casino lobby'], ['sports', 'Sports betting'], ['deposit', 'Open deposit'], ['jetx', 'SkyJet'], ['chicken', 'Chicken Road'],
  ['mines', 'Mines'], ['dice', 'Dice'], ['plinko', 'Peg Drop'], ['roulette', 'Roulette'], ['home', 'Home'], ['', 'No action']
] as const;
const field = 'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-white placeholder:text-ink-600 outline-none focus:border-brand';

export const AnnouncementsView: React.FC = () => {
  const { data, loading, reload } = useAdminData<{ announcements: Row[] }>('/api/admin/announcements', 0);
  const { run } = useAdminAction();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const list = data?.announcements ?? [];

  const save = async (d: Draft) => {
    const ok = d.id
      ? await run(`/api/admin/announcements/${d.id}`, d, 'Banner updated', 'PUT')
      : await run('/api/admin/announcements', d, 'Banner added');
    if (ok) reload();
    return ok;
  };
  const patch = async (a: Row, body: Partial<Announcement>, msg: string) => { if (await run(`/api/admin/announcements/${a.id}`, body, msg, 'PUT')) reload(); };
  const move = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    // Renumber the whole list so orders stay unique after the swap
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    for (let k = 0; k < next.length; k++) if (next[k].order !== k + 1) await run(`/api/admin/announcements/${next[k].id}`, { order: k + 1 }, 'Order saved', 'PUT');
    reload();
  };

  return (
    <>
      <Card title={<>Home page banners <span className="text-xs font-semibold text-ink-400">{list.filter(a => a.enabled).length} visible of {list.length}</span></>}
        right={<Btn tone="brand" onClick={() => setEdit({ ...EMPTY })}><Plus className="w-3.5 h-3.5" />Add banner</Btn>}>
        <p className="mb-4 text-xs text-ink-400">Visible banners scroll side by side at the top of the home page, in this order. Changes are saved to the database and appear for players instantly.</p>
        {loading && !list.length && <div className="grid place-items-center py-12"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>}
        {!loading && !list.length && <p className="py-12 text-center text-sm text-ink-400">No banners yet. Add your first announcement.</p>}
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((a, i) => (
            <div key={a.id} className={`rounded-xl border border-ink-700 bg-ink-900 p-3 ${a.enabled ? '' : 'opacity-60'}`}>
              <BannerCard a={a} className="h-[170px] w-full" />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-ink-800 text-xs font-black text-ink-300">#{i + 1}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${a.enabled ? 'bg-win/15 text-win' : 'bg-ink-700 text-ink-400'}`}>{a.enabled ? 'VISIBLE' : 'HIDDEN'}</span>
                <span className="text-[11px] text-ink-500">updated {when(a.updatedAt)} · button → {a.ctaTarget || 'none'}</span>
                <div className="ml-auto flex gap-1.5">
                  <Btn title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="w-3.5 h-3.5" /></Btn>
                  <Btn title="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown className="w-3.5 h-3.5" /></Btn>
                  <Btn onClick={() => patch(a, { enabled: !a.enabled }, a.enabled ? 'Banner hidden' : 'Banner visible')}>
                    {a.enabled ? <><EyeOff className="w-3.5 h-3.5" />Hide</> : <><Eye className="w-3.5 h-3.5" />Show</>}
                  </Btn>
                  <Btn onClick={() => setEdit({ ...a })}><Pencil className="w-3.5 h-3.5" />Edit</Btn>
                  <Btn tone="loss" onClick={() => setDel(a)}><Trash2 className="w-3.5 h-3.5" /></Btn>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {edit && <BannerEditor draft={edit} onClose={() => setEdit(null)} onSave={save} />}
      {del && (
        <ActionDialog title="Delete this banner?" tone="loss" confirm="Delete"
          message={<>“{del.title}” is removed from the home page and the database. This can't be undone.</>}
          onClose={() => setDel(null)}
          onSubmit={async () => { const ok = await run(`/api/admin/announcements/${del.id}`, undefined, 'Banner deleted', 'DELETE'); reload(); return ok; }} />
      )}
    </>
  );
};

const BannerEditor: React.FC<{ draft: Draft; onClose: () => void; onSave: (d: Draft) => Promise<boolean> }> = ({ draft, onClose, onSave }) => {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const set = (p: Partial<Draft>) => setD(v => ({ ...v, ...p }));
  const external = /^https?:\/\//i.test(d.ctaTarget);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onSave(d);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/70 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="w-full max-w-3xl rounded-xl border border-ink-700 bg-ink-800 shadow-2xl">
        <header className="flex items-center border-b border-ink-700 px-5 py-3">
          <h3 className="text-base font-extrabold text-white">{d.id ? 'Edit banner' : 'New banner'}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto text-ink-400 hover:text-white"><X className="w-5 h-5" /></button>
        </header>
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <div className="space-y-3">
            <L label="Image URL *"><input required value={d.imageUrl} onChange={e => { set({ imageUrl: e.target.value.trim() }); setImgOk(true); }} placeholder="https://…/photo.jpg" className={`${field} font-mono text-xs`} /></L>
            <L label="Title *"><input required maxLength={80} value={d.title} onChange={e => set({ title: e.target.value })} placeholder="Welcome bonus 100%" className={field} /></L>
            <L label="Text"><textarea maxLength={200} rows={2} value={d.subtitle} onChange={e => set({ subtitle: e.target.value })} placeholder="Short description" className={`${field} resize-none`} /></L>
            <div className="grid grid-cols-2 gap-3">
              <L label="Badge"><input maxLength={24} value={d.badge} onChange={e => set({ badge: e.target.value })} placeholder="e.g. New" className={field} /></L>
              <L label="Button text"><input maxLength={30} value={d.ctaLabel} onChange={e => set({ ctaLabel: e.target.value })} placeholder="Play now" className={field} /></L>
            </div>
            <L label="Button opens">
              <select value={external ? 'url' : d.ctaTarget} onChange={e => set({ ctaTarget: e.target.value === 'url' ? 'https://' : e.target.value })} className={field}>
                {TARGETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                <option value="url">External link…</option>
              </select>
            </L>
            {external && <input value={d.ctaTarget} onChange={e => set({ ctaTarget: e.target.value.trim() })} placeholder="https://…" className={`${field} font-mono text-xs`} />}
            <label className="flex items-center gap-2 text-sm font-bold text-white">
              <input type="checkbox" checked={d.enabled} onChange={e => set({ enabled: e.target.checked })} className="h-4 w-4 accent-[var(--color-brand,#facc15)]" />
              Visible on home page
            </label>
          </div>
          <div>
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">Live preview</span>
            {d.imageUrl ? (
              <>
                <BannerCard a={{ ...d, id: 'preview', order: 0, title: d.title || 'Banner title' }} className="h-[200px] w-full" />
                <img src={d.imageUrl} alt="" className="hidden" onLoad={() => setImgOk(true)} onError={() => setImgOk(false)} />
                {!imgOk && <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-300"><ImageOff className="w-3.5 h-3.5" />This image can't be loaded. Check the URL.</p>}
              </>
            ) : (
              <div className="grid h-[200px] place-items-center rounded-xl border border-dashed border-ink-600 text-xs text-ink-500">Paste an image URL to preview</div>
            )}
            <p className="mt-2 text-[11px] text-ink-500">Tip: use a wide photo (at least 1200×500). The left side is darkened so the text stays readable.</p>
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-ink-700 px-5 py-3">
          <Btn type="button" size="md" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" size="md" tone="brand" disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{d.id ? 'Save changes' : 'Add banner'}</Btn>
        </footer>
      </form>
    </div>
  );
};

const L: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block"><span className="mb-1 block text-[11px] font-bold uppercase tracking-widest text-ink-400">{label}</span>{children}</label>
);
