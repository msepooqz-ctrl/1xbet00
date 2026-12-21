import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronRight,
  Gamepad2,
  Plus,
  Trophy
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { PlatformFooter } from '../components/PlatformFooter';
import { TransactionType } from '../types';

type FilterTab = 'all' | TransactionType;

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'deposit', label: 'إيداع' },
  { id: 'withdraw', label: 'سحب' },
  { id: 'bet', label: 'رهانات' },
  { id: 'win', label: 'مكاسب' }
];

export const WalletPage: React.FC = () => {
  const { navigate, balance, transactions, formatEGP } = useApp();
  const [filter, setFilter] = useState<FilterTab>('all');

  const visible = useMemo(() => {
    if (filter === 'all') return transactions;
    return transactions.filter((t) => t.type === filter);
  }, [filter, transactions]);

  return (
    <div className="min-h-screen pb-24">
      <div className="sticky top-0 z-40" dir="rtl">
        <AppHeader />
      </div>

      <main className="mx-auto max-w-5xl px-4 pb-8 pt-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-card ps-2 pe-3.5 text-sm font-bold text-foreground shadow-[var(--shadow-card)] ring-1 ring-border transition hover:ring-primary/40 active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
          <div className="min-w-0">
            <h1 className="display text-2xl font-bold text-foreground">المحفظة</h1>
            <p className="text-sm text-muted-foreground">رصيدك وسجل العمليات</p>
          </div>
        </div>

        {/* Exact white elevated balance card with subtle gold glow orb */}
        <section className="mt-5">
          <div className="relative overflow-hidden rounded-3xl bg-card p-6 shadow-[var(--shadow-elevated)] ring-1 ring-border backdrop-blur-md">
            <div className="pointer-events-none absolute -end-12 -top-12 h-48 w-48 rounded-full bg-[var(--gradient-gold)] opacity-20 blur-3xl" />
            <div className="text-sm font-semibold text-muted-foreground">الرصيد الكلي</div>
            <div className="display mt-2 overflow-hidden whitespace-nowrap text-5xl font-extrabold tabular-nums text-foreground">
              {formatEGP(balance)}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => navigate('/deposit')}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-3 py-3 text-sm font-extrabold text-primary-foreground shadow ring-1 ring-white/20 hover:brightness-110"
              >
                <Plus className="h-4 w-4" />
                إيداع
              </button>
              <button
                type="button"
                onClick={() => navigate('/withdraw')}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-card px-3 py-3 text-sm font-extrabold text-foreground shadow ring-1 ring-border hover:bg-accent"
              >
                <ArrowUpFromLine className="h-4 w-4" />
                سحب
              </button>
            </div>
          </div>
        </section>

        {/* Exact rounded-full filter pills */}
        <section className="mt-6">
          <h2 className="display mb-3 text-lg font-bold text-foreground">سجل العمليات</h2>
          <div
            className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4"
            role="tablist"
            aria-label="تصفية العمليات"
          >
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`shrink-0 cursor-pointer rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-primary text-primary-foreground shadow'
                      : 'bg-card text-muted-foreground ring-1 ring-border hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border shadow-[var(--shadow-card)]">
            {visible.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                لا توجد عمليات بعد
              </div>
            ) : (
              <div className="divide-y divide-border/70">
                {visible.map((tx) => {
                  const isPositive = tx.type === 'deposit' || tx.type === 'win';
                  const Icon =
                    tx.type === 'deposit'
                      ? ArrowDownToLine
                      : tx.type === 'withdraw'
                        ? ArrowUpFromLine
                        : tx.type === 'win'
                          ? Trophy
                          : Gamepad2;
                  const badgeColor =
                    tx.type === 'deposit'
                      ? 'bg-success/15 text-success'
                      : tx.type === 'win'
                        ? 'bg-success/15 text-success'
                        : tx.type === 'withdraw'
                          ? 'bg-primary/15 text-primary'
                          : 'bg-muted text-muted-foreground';

                  return (
                    <div key={tx.id} className="flex items-center gap-3 px-4 py-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${badgeColor}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-foreground">{tx.title}</div>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{tx.createdAt}</span>
                          {tx.method && <span>· {tx.method}</span>}
                        </div>
                      </div>
                      <div
                        className={`shrink-0 text-sm font-black tabular-nums ${
                          isPositive ? 'text-success' : 'text-destructive'
                        }`}
                        dir="ltr"
                      >
                        {isPositive ? '+' : '-'}{formatEGP(tx.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <PlatformFooter />
      </main>

      <BottomNav />
    </div>
  );
};
