import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useWallet, type AppView } from '../context/WalletContext.js';

export interface Announcement {
  id: string; title: string; subtitle: string; imageUrl: string;
  ctaLabel: string; ctaTarget: string; badge: string; enabled: boolean; order: number;
}

const VIEWS: AppView[] = ['home', 'casino', 'sports', 'jetx', 'chicken', 'dice', 'limbo', 'coinflip', 'wheel', 'roulette', 'plinko', 'keno', 'mines', 'tower', 'hilo'];

/** Runs a banner's button: an app page, the wallet, or an external https link. */
export function useBannerAction() {
  const { setActiveTab, openWallet } = useWallet();
  return (target: string) => {
    if (!target) return;
    if (/^https?:\/\//i.test(target)) { window.open(target, '_blank', 'noopener,noreferrer'); return; }
    if (target === 'deposit' || target === 'withdraw') { openWallet(target); return; }
    if (VIEWS.includes(target as AppView)) { setActiveTab(target as AppView); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
}

export const BannerCard: React.FC<{ a: Announcement; onAction?: (target: string) => void; className?: string }> = ({ a, onAction, className = '' }) => (
  <article
    onClick={() => onAction?.(a.ctaTarget)}
    className={`group relative shrink-0 overflow-hidden rounded-xl bg-ink-800 ${onAction && a.ctaTarget ? 'cursor-pointer' : ''} ${className}`}
  >
    <img src={a.imageUrl} alt="" loading="lazy" draggable={false}
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
      onError={e => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />
    <div className="absolute inset-0 bg-gradient-to-r from-ink-950/95 via-ink-950/70 to-ink-950/5" />
    <div className="relative flex h-full max-w-[78%] flex-col justify-center p-5 sm:p-6">
      {a.badge && <span className="mb-2 w-fit rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-ink-950">{a.badge}</span>}
      <h3 className="text-lg sm:text-xl font-extrabold leading-tight text-white line-clamp-2">{a.title}</h3>
      {a.subtitle && <p className="mt-1 text-xs sm:text-sm text-white/80 line-clamp-2">{a.subtitle}</p>}
      {a.ctaLabel && (
        <span className="mt-3 inline-flex w-fit items-center gap-1 rounded-md bg-white px-4 py-2 text-xs font-extrabold text-ink-950 transition-colors group-hover:bg-brand">
          {a.ctaLabel}<ChevronRight className="w-3.5 h-3.5" />
        </span>
      )}
    </div>
  </article>
);

/** Infinite side-by-side marquee of admin-managed banners; pauses on hover/touch. */
export const AnnouncementBanner: React.FC = () => {
  const { socket } = useWallet();
  const act = useBannerAction();
  const [items, setItems] = useState<Announcement[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/announcements').then(r => r.json()).then(d => { if (alive) setItems(d.announcements ?? []); }).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!socket) return;
    socket.on('announcements:update', setItems);
    return () => { socket.off('announcements:update', setItems); };
  }, [socket]);

  if (items === null) return <div className="h-[180px] sm:h-[220px] rounded-xl skeleton" />;
  if (!items.length) return null;

  // Repeat the set so one copy always covers wide screens, then duplicate it for a seamless -50% loop.
  const base = items.length < 4 ? Array.from({ length: Math.ceil(4 / items.length) }, () => items).flat() : items;
  const loop = [...base, ...base];
  return (
    <section aria-label="Promotions" className="banner-marquee relative -mx-3 sm:mx-0 overflow-hidden sm:rounded-xl">
      <div className="banner-track flex w-max gap-3 px-3 sm:px-0" style={{ animationDuration: `${base.length * 7}s` }}>
        {loop.map((a, i) => (
          <BannerCard key={`${a.id}-${i}`} a={a} onAction={act} className="h-[180px] w-[86vw] sm:h-[220px] sm:w-[520px]" />
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-12 bg-gradient-to-r from-ink-900 to-transparent sm:block" />
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-12 bg-gradient-to-l from-ink-900 to-transparent sm:block" />
    </section>
  );
};
