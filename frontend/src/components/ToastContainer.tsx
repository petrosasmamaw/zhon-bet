import React from 'react';
import { CircleCheck, CircleAlert, Info, X, TriangleAlert } from 'lucide-react';
import { useWallet } from '../context/WalletContext.js';

const STYLE = {
  success: { Icon: CircleCheck, accent: 'bg-win', icon: 'text-win' },
  error: { Icon: CircleAlert, accent: 'bg-red-500', icon: 'text-red-400' },
  warning: { Icon: TriangleAlert, accent: 'bg-brand', icon: 'text-brand' },
  info: { Icon: Info, accent: 'bg-ink-400', icon: 'text-ink-300' }
} as const;

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useWallet();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 right-3 sm:right-4 z-[60] flex flex-col gap-2 w-[calc(100%-1.5rem)] max-w-sm pointer-events-none">
      {toasts.map(toast => {
        const s = STYLE[toast.type as keyof typeof STYLE] ?? STYLE.info;
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto relative overflow-hidden flex items-start gap-3 rounded-lg bg-ink-700 pl-4 pr-2 py-3 shadow-2xl"
          >
            <span className={`absolute left-0 inset-y-0 w-1 ${s.accent}`} />
            <s.Icon className={`w-5 h-5 shrink-0 mt-0.5 ${s.icon}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-white">{toast.title}</div>
              <div className="text-xs text-ink-300 leading-snug">{toast.message}</div>
            </div>
            <button onClick={() => removeToast(toast.id)} aria-label="Dismiss" className="p-1 rounded text-ink-400 hover:text-white hover:bg-ink-600">
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
