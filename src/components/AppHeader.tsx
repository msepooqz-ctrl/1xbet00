import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  ChevronLeft,
  Headphones,
  LogOut,
  Menu,
  Settings,
  Wallet
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Logo } from './Logo';

interface AppHeaderProps {
  compact?: boolean;
  showBack?: boolean;
}

export const AppHeader: React.FC<AppHeaderProps> = ({ compact = false, showBack = false }) => {
  const {
    navigate,
    balance,
    unreadCount,
    supportUnreadCount,
    user,
    isAuthenticated,
    logout,
    formatEGP
  } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', onDocClick);
    }
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-header text-header-foreground">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 md:h-16 md:px-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex shrink-0 items-center cursor-pointer active:scale-[0.98] transition-transform"
          aria-label="العودة للرئيسية"
        >
          <Logo height={compact ? 28 : 34} />
        </button>

        <div className="me-auto" />

        {isAuthenticated ? (
          <>
            <button
              type="button"
              onClick={() => navigate('/deposit')}
              aria-label="إيداع"
              className="group flex min-w-0 max-w-[44vw] items-center gap-2 overflow-hidden rounded-2xl bg-background ps-3 pe-1 py-1 sm:max-w-none cursor-pointer"
            >
              <div className="flex min-w-0 flex-col items-end leading-tight">
                <span className="text-[10px] font-semibold text-muted-foreground">
                  الرصيد
                </span>
                <span className="text-sm font-extrabold tabular-nums text-foreground whitespace-nowrap">
                  {formatEGP(balance)}
                </span>
              </div>
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success text-success-foreground transition-transform group-hover:scale-105">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-[22px] w-[22px]"
                  aria-hidden="true"
                >
                  <path d="M3.5 12h17" />
                  <path d="M12 3.5v17" />
                </svg>
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/support')}
              aria-label="الدعم الفني"
              title="الدعم الفني"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-background text-emerald-400 hover:bg-accent transition-colors cursor-pointer"
            >
              <Headphones className="h-4 w-4" />
              {supportUnreadCount > 0 && (
                <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white tabular-nums">
                  {supportUnreadCount > 9 ? '9+' : supportUnreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="الإشعارات"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-background text-primary hover:bg-accent transition-colors cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-extrabold text-white tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showBack ? (
              <button
                type="button"
                onClick={() => navigate('/')}
                aria-label="رجوع"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-background text-primary hover:bg-accent transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="القائمة"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-background text-primary hover:bg-accent transition-colors cursor-pointer"
                >
                  <Menu className="h-5 w-5" />
                </button>

                {menuOpen && (
                  <div className="absolute end-0 top-full mt-2 w-56 overflow-hidden rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md z-[70] payment-dialog-in">
                    <div className="px-2 py-1.5 text-sm">
                      <div className="font-semibold text-foreground tabular-nums">ID: {user.id}</div>
                      <div className="text-xs text-muted-foreground">{user.vipLevel}</div>
                    </div>
                    <div className="-mx-1 my-1 h-px bg-muted" />

                    <div className="flex flex-col gap-0.5 p-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/deposit');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <ArrowDownToLine className="h-4 w-4 text-success" />
                        <span>إيداع</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/withdraw');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <ArrowUpFromLine className="h-4 w-4 text-primary" />
                        <span>سحب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/wallet');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <Wallet className="h-4 w-4 text-primary" />
                        <span>المحفظة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/support');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <Headphones className="h-4 w-4 text-emerald-500" />
                        <span className="flex-1 text-start">الدعم الفني</span>
                        {supportUnreadCount > 0 && (
                          <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                            {supportUnreadCount}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          navigate('/settings');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-accent transition-colors cursor-pointer"
                      >
                        <Settings className="h-4 w-4 text-muted-foreground" />
                        <span>الإعدادات</span>
                      </button>
                      <div className="my-1 h-px bg-border/80" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          logout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>تسجيل الخروج</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-primary-foreground hover:brightness-105 cursor-pointer"
          >
            تسجيل الدخول
          </button>
        )}
      </div>
    </header>
  );
};
