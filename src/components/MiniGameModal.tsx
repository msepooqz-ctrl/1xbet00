import React from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from './Logo';

export const MiniGameModal: React.FC = () => {
  const { activeMiniGame, openMiniGame } = useApp();

  if (!activeMiniGame) return null;

  const close = () => openMiniGame(null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-5"
      dir="rtl"
      onClick={close}
    >
      <div
        className="payment-dialog-in relative w-full max-w-[320px] rounded-3xl bg-card px-6 pb-6 pt-7 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          aria-label="إغلاق"
          className="absolute left-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex justify-center">
          <Logo height={34} />
        </div>

        <h2 className="text-lg font-black text-foreground">
          جاري العمل على تلك الألعاب
        </h2>
        <p className="mt-1.5 text-xs font-medium text-muted-foreground">
          ستكون متاحة قريباً على xBet
        </p>

        <button
          type="button"
          onClick={close}
          className="mt-5 h-11 w-full cursor-pointer rounded-2xl bg-primary text-sm font-extrabold text-primary-foreground shadow-sm hover:brightness-105 active:scale-[0.98] transition"
        >
          تمام
        </button>
      </div>
    </div>
  );
};

