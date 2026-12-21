import React from 'react';
import { Headphones } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SupportFab: React.FC = () => {
  const { route, navigate, isAuthenticated, supportUnreadCount } = useApp();

  if (route === '/support') return null;

  // On mobile, BottomNav already displays a prominent green "الدعم الفني" button on its routes.
  // Show this floating green button on ALL desktop viewports AND on mobile pages without BottomNav
  // (auth/registration, games, wallet, notifications).
  const routesWithBottomNav = ['/', '/deposit', '/withdraw', '/settings'];
  const mobileHasBottomNav = isAuthenticated && routesWithBottomNav.includes(route);
  const visibilityClass = mobileHasBottomNav ? 'hidden md:inline-flex' : 'inline-flex';
  const bottomClass = !isAuthenticated
    ? 'bottom-20 left-3 md:bottom-5 md:left-5'
    : route === '/apple' || route === '/crash'
      ? 'bottom-4 left-3 md:bottom-5 md:left-5'
      : 'bottom-4 inset-x-4 justify-center md:inset-x-auto md:bottom-5 md:left-5';

  return (
    <button
      type="button"
      onClick={() => navigate('/support')}
      aria-label="الدعم الفني"
      dir="rtl"
      className={`fixed ${bottomClass} z-[60] ${visibilityClass} cursor-pointer items-center gap-2 rounded-full bg-[#16a34a] px-5 py-3 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(22,163,74,0.45)] ring-2 ring-white transition hover:bg-[#15803d] active:scale-95`}
    >
      <Headphones className="h-5 w-5 shrink-0" />
      <span className="whitespace-nowrap">الدعم الفني</span>
      {supportUnreadCount > 0 && (
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-extrabold text-white tabular-nums">
          {supportUnreadCount > 9 ? '9+' : supportUnreadCount}
        </span>
      )}
    </button>
  );
};
