import React from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Gamepad2, Headphones, Settings } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppRoute } from '../types';

const NAV_ITEMS: { route: AppRoute; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
  { route: '/', label: 'الرئيسية', icon: Gamepad2 },
  { route: '/deposit', label: 'إيداع', icon: ArrowDownToLine },
  { route: '/withdraw', label: 'سحب', icon: ArrowUpFromLine },
  { route: '/support', label: 'الدعم الفني', icon: Headphones },
  { route: '/settings', label: 'الإعدادات', icon: Settings }
];

export const BottomNav: React.FC = () => {
  const { route, navigate, supportUnreadCount } = useApp();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card md:hidden"
      style={{ paddingBottom: 'var(--sb-nav-inset, 0px)' }}
      aria-label="التنقل الرئيسي"
    >
      <div className="mx-auto flex max-w-2xl items-stretch">
        {NAV_ITEMS.map(({ route: itemRoute, label, icon: Icon }) => {
          const active = route === itemRoute;
          const isSupport = itemRoute === '/support';
          const showBadge = isSupport && supportUnreadCount > 0;
          return (
            <button
              key={itemRoute}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(itemRoute)}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[10px] font-extrabold transition-all cursor-pointer ${
                isSupport
                  ? 'mx-1 my-1.5 rounded-2xl bg-[#16a34a] py-1.5 text-white shadow-[0_4px_12px_rgba(22,163,74,0.4)] hover:bg-[#15803d] active:scale-95'
                  : `pb-2.5 pt-2.5 ${active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`
              }`}
            >
              <span className="relative inline-flex">
                <Icon className="h-5 w-5 shrink-0" strokeWidth={active || isSupport ? 2.5 : 2} />
                {showBadge && (
                  <span className="absolute -end-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white">
                    {supportUnreadCount > 9 ? '9+' : supportUnreadCount}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
