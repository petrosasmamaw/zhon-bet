import React, { useEffect } from 'react';
import { X, type LucideIcon } from 'lucide-react';

/** Shared Zhon Bet modal shell — flat ink surfaces, line icons, matches the sidebar/header. */
export const Modal: React.FC<{
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  onClose: () => void;
  width?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ icon: Icon, title, subtitle, onClose, width = 'max-w-lg', footer, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
        className={`w-full ${width} max-h-[90vh] flex flex-col rounded-xl bg-ink-800 shadow-2xl overflow-hidden`}
      >
        <div className="flex items-center gap-3 px-5 h-16 shrink-0 border-b border-ink-700">
          <span className="w-9 h-9 rounded-full bg-ink-700 text-ink-300 grid place-items-center shrink-0">
            <Icon className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white truncate">{title}</h3>
            {subtitle && <p className="text-xs text-ink-400 truncate">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="ml-auto p-2 rounded-md text-ink-400 hover:text-white hover:bg-ink-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-ink-700 shrink-0">{footer}</div>}
      </div>
    </div>
  );
};
