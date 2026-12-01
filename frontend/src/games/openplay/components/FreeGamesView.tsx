// Presentational Free Games lobby: hero banner, search, category filter, poster grid, credits.
import React from 'react';
import { Search, Sparkles, Play, Info, X, ExternalLink, ShieldCheck } from 'lucide-react';
import { Poster } from './Poster.js';
import { OPENPLAY_CATEGORIES, OPENPLAY_SOURCES, type OpenPlayCategory, type OpenPlayGame } from '../registry.js';

export interface FreeGamesViewProps {
  games: OpenPlayGame[];
  featured: OpenPlayGame[];
  totalCount: number;
  query: string;
  category: OpenPlayCategory | 'all';
  creditsOpen: boolean;
  onQuery: (q: string) => void;
  onCategory: (c: OpenPlayCategory | 'all') => void;
  onOpen: (g: OpenPlayGame) => void;
  onCredits: (open: boolean) => void;
}

export function FreeGamesView(p: FreeGamesViewProps) {
  const hero = p.featured[0];
  return (
    <div className="openplay-root space-y-6">
      {/* ---------- hero banner ---------- */}
      <section className="openplay-hero relative overflow-hidden rounded-2xl border border-white/10">
        <div className="relative z-10 grid md:grid-cols-[1.1fr_1fr] gap-6 p-5 sm:p-8">
          <div className="flex flex-col justify-center gap-4">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
              <Sparkles className="w-4 h-4" /> OpenPlay provider
            </div>
            <h1 className="text-3xl sm:text-5xl font-black leading-[1.05] text-white">
              Free Games<span className="block text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-fuchsia-300 to-amber-200">20 open-source classics</span>
            </h1>
            <p className="text-sm sm:text-base text-ink-300 max-w-md">
              Crash, Plinko, Mines, cards and table games — every result decided on the server with a cryptographic RNG. Played with your demo balance.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {hero && (
                <button onClick={() => p.onOpen(hero)} className="openplay-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 font-extrabold text-ink-950">
                  <Play className="w-4 h-4" fill="currentColor" /> Play {hero.name}
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-300"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Server-side outcomes · Demo only</span>
            </div>
          </div>
          <div className="relative h-48 sm:h-64 md:h-auto min-h-48">
            {p.featured.slice(0, 3).map((g, i) => (
              <button
                key={g.id}
                onClick={() => p.onOpen(g)}
                className={`openplay-hero-card openplay-hero-card-${i} absolute rounded-2xl overflow-hidden border border-white/15 shadow-2xl`}
                aria-label={`Open ${g.name}`}
              >
                <Poster game={g} className="w-full h-full block" />
                <span className="absolute bottom-0 inset-x-0 p-2 text-left text-xs font-extrabold text-white bg-gradient-to-t from-black/80 to-transparent">{g.name}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- toolbar ---------- */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
          {OPENPLAY_CATEGORIES.map(c => (
            <button
              key={c.id}
              onClick={() => p.onCategory(c.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${p.category === c.id ? 'bg-white text-ink-950' : 'bg-ink-800 text-ink-300 hover:text-white hover:bg-ink-700'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <label className="relative block w-full lg:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            value={p.query}
            onChange={e => p.onQuery(e.target.value)}
            placeholder="Search free games"
            className="w-full rounded-xl bg-ink-850 border border-ink-700 focus:border-sky-400 outline-none pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-ink-400"
          />
        </label>
      </div>

      {/* ---------- grid ---------- */}
      {p.games.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ink-700 py-14 text-center text-ink-400">No games match “{p.query}”.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
          {p.games.map(g => (
            <button key={g.id} onClick={() => p.onOpen(g)} className="openplay-card group text-left rounded-2xl overflow-hidden bg-ink-850 border border-ink-700 hover:border-white/25">
              <div className="relative aspect-square overflow-hidden">
                <Poster game={g} className="w-full h-full block transition-transform duration-300 group-hover:scale-[1.06]" />
                <span className="absolute top-2 left-2 rounded-md bg-black/60 backdrop-blur px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">Demo</span>
                {g.status === 'soon' && <span className="absolute top-2 right-2 rounded-md bg-black/60 backdrop-blur px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">Soon</span>}
                <div className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="w-12 h-12 rounded-full bg-white grid place-items-center text-ink-950"><Play className="w-5 h-5 ml-0.5" fill="currentColor" /></span>
                </div>
              </div>
              <div className="p-3">
                <div className="font-extrabold text-white truncate">{g.name}</div>
                <div className="text-xs text-ink-400 truncate">{g.tagline}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-400 border-t border-ink-800 pt-4">
        <span>{p.games.length} of {p.totalCount} games · OpenPlay is a demo provider — no real money.</span>
        <button onClick={() => p.onCredits(true)} className="inline-flex items-center gap-1 hover:text-white underline-offset-2 hover:underline"><Info className="w-3.5 h-3.5" /> Credits</button>
      </div>

      {p.creditsOpen && <CreditsModal onClose={() => p.onCredits(false)} />}
    </div>
  );
}

function CreditsModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-ink-900 border border-ink-700 p-5 space-y-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">OpenPlay credits</h2>
          <button onClick={onClose} className="p-1 rounded-lg text-ink-400 hover:text-white" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-ink-300">
          The 20 Free Games are adapted from these open-source projects. Game logic was moved to our server and all artwork was redrawn. The casino’s own Originals are separate and remain the site’s own work.
        </p>
        <ul className="space-y-3">
          {Object.values(OPENPLAY_SOURCES).map(s => (
            <li key={s.repo} className="rounded-xl bg-ink-850 border border-ink-700 p-3 text-sm">
              <a href={s.url} target="_blank" rel="noreferrer noopener" className="font-bold text-sky-300 inline-flex items-center gap-1 hover:underline">{s.repo} <ExternalLink className="w-3 h-3" /></a>
              <div className="text-ink-400 text-xs mt-1">Author: {s.author} · commit {s.commit}</div>
              <div className="text-ink-400 text-xs">License: {s.license}</div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-400">Full license texts: THIRD_PARTY_LICENSES.md in the project repository.</p>
      </div>
    </div>
  );
}
