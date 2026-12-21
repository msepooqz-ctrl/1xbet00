import React, { useMemo } from 'react';
import { CheckCheck, ChevronRight, Gamepad2, Gift, ShieldCheck, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PlatformFooter } from '../components/PlatformFooter';
import { NotificationItem } from '../types';

export const NotificationsPage: React.FC = () => {
  const { navigate, notifications, unreadCount, markAllNotificationsRead, markNotificationRead } = useApp();

  const grouped = useMemo(() => {
    const map = new Map<string, NotificationItem[]>();
    notifications.forEach((n) => {
      const list = map.get(n.dateGroup) ?? [];
      list.push(n);
      map.set(n.dateGroup, list);
    });
    return Array.from(map.entries());
  }, [notifications]);

  return (
    <div className="min-h-screen pb-20">
      <header className="sticky top-0 z-30 border-b border-primary/20 bg-header text-header-foreground">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-header-foreground/10 ps-2 pe-3.5 text-sm font-bold text-header-foreground ring-1 ring-header-foreground/15 transition hover:bg-header-foreground/15 active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <h1 className="display ms-1 text-lg font-extrabold">الإشعارات</h1>
          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={markAllNotificationsRead}
            className="ms-auto flex cursor-pointer items-center gap-1 rounded-full bg-background px-3 py-1 text-[11px] font-bold text-primary disabled:opacity-45"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            تعليم الكل
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-3 pt-4">
        <div className="space-y-4">
          {grouped.length === 0 ? (
            <div className="rounded-2xl bg-card p-10 text-center text-sm text-muted-foreground ring-1 ring-border">
              لا توجد إشعارات حالياً
            </div>
          ) : (
            grouped.map(([day, list]) => (
              <div key={day}>
                <div className="mb-1.5 px-1 text-xs font-extrabold text-muted-foreground">{day}</div>
                <div className="space-y-2">
                  {list.map((n) => {
                    const Icon =
                      n.type === 'wallet'
                        ? Wallet
                        : n.type === 'security'
                          ? ShieldCheck
                          : n.type === 'game'
                            ? Gamepad2
                            : Gift;

                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className={`w-full cursor-pointer rounded-2xl p-3 text-start ring-1 transition ${
                          n.read ? 'bg-card ring-border' : 'bg-primary/5 ring-primary/30'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                            <Icon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-extrabold text-foreground">{n.title}</div>
                              {!n.read && (
                                <span
                                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                                  aria-label="جديد"
                                />
                              )}
                            </div>
                            <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                              {n.body}
                            </div>
                            <div className="mt-1 text-[10px] text-muted-foreground">{n.timeLabel}</div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <PlatformFooter />
      </main>
    </div>
  );
};
