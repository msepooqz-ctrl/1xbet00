import React from 'react';
import { AppHeader } from './AppHeader';
import { Logo } from './Logo';

interface LoadingScreenProps {
  withHeader?: boolean;
  verifying?: boolean;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  withHeader = false,
  verifying = false
}) => {
  if (verifying) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center px-5 game-loading-screen text-white"
        dir="rtl"
        role="status"
        aria-live="polite"
        aria-label="جار التحقق من المتصفح"
      >
        <div className="w-full max-w-[310px] rounded-3xl border border-white/10 bg-white/[0.04] px-6 py-8 text-center shadow-2xl backdrop-blur-md">
          <div className="flex flex-col items-center gap-2">
            <Logo variant="light" height={42} className="h-11 w-auto" />
            <span className="text-sm font-bold tracking-wide text-white/95">xBet</span>
          </div>

          <div className="my-6 flex justify-center">
            <span
              className="h-10 w-10 animate-spin rounded-full border-[3px] border-white/15 border-t-[#5b9eff]"
              aria-hidden="true"
            />
          </div>

          <h2 className="text-lg font-extrabold text-white">جار التحقق من المتصفح</h2>
          <p className="mt-1.5 text-xs text-white/60">لحظة واحدة ثم تفتح المنصة...</p>

          <div className="mt-7 border-t border-white/10 pt-4 text-[11px] text-white/40">
            فحص أمان تلقائي لحماية حسابك
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col game-loading-screen">
      {withHeader && (
        <div className="sticky top-0 z-40" dir="rtl">
          <AppHeader showBack />
        </div>
      )}
      <div
        className={`flex flex-1 flex-col items-center justify-center gap-7 game-loading-screen text-primary-foreground ${
          withHeader ? 'min-h-[calc(100dvh-3.5rem)]' : 'min-h-dvh'
        }`}
        role="status"
        aria-live="polite"
        aria-label="جاري التحميل"
      >
        <Logo variant="light" height={72} className="h-20 w-auto max-w-[62vw]" />
        <span className="loading-balls" dir="ltr" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
};

