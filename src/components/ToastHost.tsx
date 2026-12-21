import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ToastHost: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 inset-x-0 z-[90] flex flex-col items-center gap-2 px-4 pointer-events-none">
      {toasts.map((toast) => {
        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          ) : (
            <Info className="w-5 h-5 text-sky-400 shrink-0" />
          );
        const borderTone =
          toast.tone === 'success'
            ? 'border-e-emerald-400'
            : toast.tone === 'error'
              ? 'border-e-rose-400'
              : 'border-e-sky-400';

        return (
          <div
            key={toast.id}
            className={`bet-toast pointer-events-auto w-full max-w-sm rounded-xl bg-[#192238]/95 text-white border border-white/15 border-e-[3px] ${borderTone} shadow-xl px-3.5 py-2.5 flex items-center gap-2.5 backdrop-blur-md`}
            role="status"
          >
            {icon}
            <div className="min-w-0 flex-1 text-start">
              <div className="text-[13px] font-bold leading-snug">{toast.title}</div>
              {toast.description && (
                <div className="text-[11.5px] leading-relaxed text-white/80 line-clamp-3">{toast.description}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-1 text-white/60 hover:text-white cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
