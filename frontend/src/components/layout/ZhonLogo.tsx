import React from 'react';

/**
 * Zhon Bet brand mark — "Zhon" (ዝሆን) is Amharic for elephant.
 * Flat, single-colour elephant with a raised trunk (a classic sign of good luck).
 * The mark uses `currentColor`; `cut` is the colour of the ear/eye line work (usually the surface behind it).
 */
export const ZhonMark: React.FC<{ className?: string; cut?: string; title?: string }> = ({
  className = 'w-9 h-7 text-brand',
  cut = 'var(--color-ink-900, #0f1923)',
  title
}) => (
  <svg viewBox="0 0 64 48" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
    <g fill="currentColor">
      {/* tail */}
      <path d="M8 22 C3 24 2.5 30 4 33" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      {/* body */}
      <ellipse cx="24" cy="25" rx="17" ry="12.5" />
      {/* legs */}
      <rect x="10" y="29" width="7.5" height="15" rx="2.6" />
      <rect x="28.5" y="29" width="7.5" height="15" rx="2.6" />
      {/* head */}
      <circle cx="43" cy="19" r="11.5" />
      {/* raised trunk */}
      <path d="M50 26 C57 29 60 21 58.5 13 C57.6 8.5 60.4 5.6 62.6 7.8" fill="none" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    {/* ear */}
    <path d="M40.5 11.5 C33 11 31 18 33 24.5 C34.5 29 39 30 41.5 27" fill="none" stroke={cut} strokeWidth="2.4" strokeLinecap="round" />
    {/* eye */}
    <circle cx="47.5" cy="15.5" r="1.8" fill={cut} />
    {/* tusk */}
    <path d="M49 27.5 C51.5 31 55 31.2 57 29" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

/** Full lockup: mark + "Zhon Bet" wordmark. */
export const ZhonLogo: React.FC<{ compact?: boolean; cut?: string }> = ({ compact, cut }) => (
  <span className="flex items-center gap-2 select-none">
    <ZhonMark className="w-10 h-[30px] text-brand shrink-0" cut={cut} />
    {!compact && (
      <span className="text-[22px] leading-none font-extrabold tracking-[-0.04em] text-white">
        Zhon<span className="text-brand">bet</span>
      </span>
    )}
  </span>
);
