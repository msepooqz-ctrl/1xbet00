import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronsDown,
  Clock,
  Copy,
  Hourglass,
  RotateCw,
  X,
  XCircle
} from 'lucide-react';
import { PAYMENT_METHODS } from '../data/games';
import { useApp } from '../context/AppContext';
import { PaymentMethod } from '../types';
import { BottomNav } from '../components/BottomNav';
import { PaymentBadge } from '../components/PaymentBadge';
import { PlatformFooter } from '../components/PlatformFooter';

export const WithdrawPage: React.FC = () => {
  const {
    navigate,
    user,
    balance,
    paymentRequests,
    settings,
    hasCompletedDeposit,
    refreshAccount,
    submitWithdraw,
    copyText,
    formatEGP,
    pushToast
  } = useApp();
  const [selected, setSelected] = useState<PaymentMethod | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const minWithdraw = Math.max(10, settings.minWithdraw || 400);
  const [amount, setAmount] = useState(String(minWithdraw));
  const [walletRef, setWalletRef] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [createdNotice, setCreatedNotice] = useState<{ amount: number; methodName: string } | null>(null);
  const historyRef = useRef<HTMLElement>(null);

  const presetAmounts = [minWithdraw, 700, 1750].filter(
    (v, i, arr) => v >= minWithdraw && arr.indexOf(v) === i
  );
  const withdrawHistory = paymentRequests.filter((r) => r.kind === 'withdraw');
  const isBanned = user.status === 'banned';

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshAccount();
    pushToast('تم تحديث البيانات', undefined, 'info');
    window.setTimeout(() => setRefreshing(false), 450);
  };

  const handleOpenMethod = (method: PaymentMethod) => {
    setSelected(method);
    setAmount(String(minWithdraw));
    setWalletRef('');
    setSheetLoading(true);
    window.setTimeout(() => setSheetLoading(false), 260);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || submitting) return;
    if (isBanned) {
      pushToast(
        'حسابك محظور حالياً',
        'يجب عمل طلب إيداع جديد وموافقة الإدارة قبل السحب',
        'error'
      );
      return;
    }
    if (!hasCompletedDeposit) {
      pushToast('يجب إتمام أول إيداع مقبول قبل تفعيل السحب', undefined, 'error');
      return;
    }
    const num = parseFloat(amount);
    if (!Number.isFinite(num) || num < minWithdraw) {
      pushToast(`الحد الأدنى للسحب ${minWithdraw} ج.م`, undefined, 'error');
      return;
    }
    setSubmitting(true);
    const ok = await submitWithdraw(
      selected.id,
      selected.name,
      num,
      walletRef.trim() || 'غير محدد'
    );
    setSubmitting(false);
    if (ok) {
      setCreatedNotice({ amount: num, methodName: selected.name });
      setSelected(null);
      setWalletRef('');
    }
  };

  return (
    <div className="min-h-screen bg-card pb-24" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="mx-auto grid h-14 max-w-3xl grid-cols-[auto_minmax(0,1fr)_auto] items-center px-2">
          <button
            type="button"
            aria-label="رجوع"
            onClick={() => navigate('/')}
            className="flex h-11 w-11 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <h1 className="truncate text-center text-xl font-normal text-muted-foreground">
            سحب الأموال
          </h1>
          <button
            type="button"
            aria-label="تحديث"
            onClick={handleRefresh}
            className="flex h-11 w-11 cursor-pointer items-center justify-center text-primary/60 hover:text-primary"
          >
            <RotateCw className={`h-5 w-5 transition-transform ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl">
        <div className="px-3 pt-4 md:px-4">
          <p className="text-lg text-foreground">سحب الأموال من الحساب</p>
          <span className="inline-flex items-center gap-2">
            <b className="text-xl font-semibold tabular-nums text-foreground" dir="ltr">
              {user.id}
            </b>
            <button
              type="button"
              aria-label="نسخ رقم الحساب"
              onClick={() => copyText(user.id, 'نسخ رقم الحساب')}
              className="flex h-9 w-9 cursor-pointer items-center justify-center text-success hover:opacity-80"
            >
              <Copy className="h-5 w-5" />
            </button>
          </span>
          <p className="mt-1 text-sm text-muted-foreground">
            الرصيد المتاح: <b className="tabular-nums text-foreground">{formatEGP(balance)}</b>
          </p>

          <div className="mt-3">
            <h2 className="inline-block bg-primary px-4 py-2.5 text-sm font-normal text-primary-foreground">
              أنواع أنظمة الدفع
            </h2>
          </div>

          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="inline-flex cursor-pointer items-center gap-2 bg-success px-4 py-2.5 text-sm text-success-foreground hover:opacity-95"
            >
              طلبات السحب
              <ChevronsDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        <section className="mt-5 bg-border px-3 pb-4 pt-3 md:px-4">
          <p className="mb-3 text-center text-sm text-muted-foreground">موصى به</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method.id}
                type="button"
                onClick={() => handleOpenMethod(method)}
                className="block cursor-pointer overflow-hidden text-center transition hover:opacity-95 active:scale-[0.98]"
              >
                <span className="flex h-[74px] w-full items-center justify-center bg-white px-7 py-3">
                  <PaymentBadge id={method.id} variant="wide" />
                </span>
                <span className="block truncate bg-primary px-2 py-3.5 text-[15px] text-primary-foreground">
                  {method.name}
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="px-3 md:px-4">
          <section id="withdraw-history" ref={historyRef} className="mt-6 scroll-mt-16">
            <h2 className="display mb-2 px-1 text-sm font-bold text-muted-foreground">
              سجل طلبات السحب
            </h2>
            <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-border shadow-[var(--shadow-card)]">
              {withdrawHistory.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  لا توجد طلبات سحب بعد
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {withdrawHistory.map((item) => {
                    const isCompleted = item.status === 'completed';
                    const isRejected = item.status === 'rejected';
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PaymentBadge id={item.methodId} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-foreground">
                              {item.methodName}
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              <span>{item.createdAt}</span>
                            </div>
                            {item.adminNote && (
                              <div className="mt-0.5 truncate text-[10px] font-semibold text-muted-foreground">
                                {item.adminNote}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-end">
                          <div className="text-sm font-black tabular-nums text-foreground" dir="ltr">
                            -{formatEGP(item.amount)}
                          </div>
                          {isCompleted ? (
                            <div className="flex items-center justify-end gap-0.5 text-[10px] font-bold text-success">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>تم التحويل</span>
                            </div>
                          ) : isRejected ? (
                            <div className="flex items-center justify-end gap-0.5 text-[10px] font-bold text-destructive">
                              <XCircle className="h-3 w-3" />
                              <span>مرفوض (أُرجع الرصيد)</span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-0.5 text-[10px] font-bold text-amber-600">
                              <Hourglass className="h-3 w-3" />
                              <span>قيد المراجعة</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <PlatformFooter />
        </div>
      </main>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          onClick={() => setSelected(null)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="payment-dialog-in relative max-h-[90dvh] w-full max-w-[340px] overflow-y-auto rounded-xl bg-[#3b0912]/95 p-4 text-foreground shadow-2xl ring-1 ring-border backdrop-blur-xl"
          >
            <button
              type="button"
              aria-label="إغلاق"
              onClick={() => setSelected(null)}
              className="absolute left-3 top-3 flex h-7 w-7 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto mb-3 flex h-[62px] w-36 items-center justify-center rounded-xl bg-white/95 px-3 py-1 shadow-sm">
              <PaymentBadge id={selected.id} variant="wide" />
            </div>

            {sheetLoading ? (
              <div className="flex min-h-[120px] items-center justify-center">
                <span className="loading-balls" dir="ltr" aria-hidden="true">
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                  <i style={{ background: '#ef4444' }} />
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-rose-400/35 bg-rose-500/18 px-3 py-2.5 text-center text-[11px] font-bold leading-relaxed text-rose-100">
                  عند قبول الطلب يُؤكد الخصم ويتم التحويل، وعند الرفض يُرجع المبلغ لحسابك تلقائياً.
                </div>

                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-muted-foreground">الرصيد المتاح</span>
                  <span className="tabular-nums text-foreground">{formatEGP(balance)}</span>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    المبلغ (الحد الأدنى {minWithdraw} ج.م)
                  </label>
                  <input
                    type="number"
                    required
                    min={minWithdraw}
                    max={Math.max(minWithdraw, balance)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-10 w-full rounded-md border border-primary/60 bg-white/10 px-3 text-right text-sm font-bold tabular-nums text-foreground outline-none focus:border-primary"
                  />
                  <div className="mt-2 grid grid-cols-4 gap-1.5">
                    {presetAmounts.map((p) => {
                      const active = Number(amount) === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setAmount(String(p))}
                          className={`h-8 cursor-pointer rounded-md border text-xs font-bold tabular-nums transition ${
                            active
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border bg-muted/60 text-foreground hover:bg-muted'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.max(minWithdraw, Math.floor(balance))))}
                      className="h-8 cursor-pointer rounded-md border border-border bg-muted/60 text-xs font-bold text-foreground hover:bg-muted"
                    >
                      MAX
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    اكتب رقم محفظتك المستلم:
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={walletRef}
                    onChange={(e) => setWalletRef(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder={selected.accountHint}
                    dir="ltr"
                    className="h-10 w-full rounded-md border border-border bg-white/10 px-3 text-right text-sm font-semibold tabular-nums text-foreground outline-none focus:border-primary"
                  />
                  <div className="mt-0.5 text-left text-[10px] font-semibold text-muted-foreground tabular-nums">
                    {walletRef.length}/11
                  </div>
                </div>

                {isBanned && (
                  <div className="rounded-md border border-rose-400/45 bg-rose-500/20 px-3 py-2 text-center text-[11px] font-bold text-rose-100">
                    حسابك محظور حالياً — لا يمكنك السحب إلا بعد عمل طلب إيداع جديد وموافقة الإدارة.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        navigate('/deposit');
                      }}
                      className="cursor-pointer font-extrabold underline"
                    >
                      اعمل إيداع الآن
                    </button>
                  </div>
                )}

                {!isBanned && !hasCompletedDeposit && (
                  <div className="rounded-md border border-amber-400/40 bg-amber-500/18 px-3 py-2 text-center text-[11px] font-bold text-amber-100">
                    يجب إتمام أول إيداع مقبول قبل تفعيل السحب.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        navigate('/deposit');
                      }}
                      className="cursor-pointer font-extrabold underline"
                    >
                      اذهب للإيداع
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBanned || !hasCompletedDeposit || submitting}
                  className="h-11 w-full cursor-pointer rounded-md bg-success text-sm font-extrabold text-success-foreground shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {submitting ? 'جاري الإرسال...' : 'التأكيد'}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {createdNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCreatedNotice(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="payment-dialog-in w-full max-w-[330px] rounded-2xl bg-[#3b0912]/95 p-5 text-center text-foreground shadow-2xl ring-1 ring-border backdrop-blur-xl"
          >
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/35">
              <Hourglass className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-extrabold text-foreground">طلب السحب قيد المراجعة</h3>
            <p className="mt-2 text-xs font-bold leading-relaxed text-muted-foreground">
              تم تسجيل طلب سحب بقيمة{' '}
              <b className="tabular-nums text-foreground">{formatEGP(createdNotice.amount)}</b>{' '}
              عبر <b className="text-foreground">{createdNotice.methodName}</b>.
            </p>
            <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/18 px-3 py-2.5 text-[11px] font-bold leading-relaxed text-amber-100">
              الطلب حالياً <b>قيد المراجعة</b> وبانتظار موافقة الإدارة من الداشبورد. عند القبول يتم التحويل، وعند الرفض يُرجع المبلغ لحسابك تلقائياً.
            </div>
            <button
              type="button"
              onClick={() => setCreatedNotice(null)}
              className="mt-4 h-11 w-full cursor-pointer rounded-xl bg-primary text-sm font-extrabold text-primary-foreground hover:opacity-95"
            >
              حسناً
            </button>
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
};
