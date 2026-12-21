import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ChevronRight,
  Headphones,
  Loader2,
  Send
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { SupportMessage, SupportThread } from '../types';

const QUICK_PROMPTS = [
  'كيف أقوم بالإيداع؟',
  'لماذا لم يصل رصيدي؟',
  'كيف أسحب أرباحي؟',
  'حسابي محظور، ماذا أفعل؟'
];

const GUEST_QUICK_PROMPTS = [
  'كيف أسجل حساباً جديداً؟',
  'ما هو أقل إيداع وسحب؟',
  'ما هي وسائل الدفع المتاحة؟',
  'كيف يعمل نظام المراجعة؟'
];

interface SupportGetResponse {
  thread?: SupportThread;
  messages?: SupportMessage[];
  unreadCount?: number;
  error?: string;
}

interface SupportPostResponse extends SupportGetResponse {
  aiReply?: SupportMessage | null;
  aiError?: string;
}

export const SupportPage: React.FC = () => {
  const { navigate, user, isAuthenticated, apiAuthFetch, pushToast, refreshAccount } = useApp();
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [loading, setLoading] = useState(isAuthenticated);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [aiError, setAiError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!isAuthenticated) {
        setLoading(false);
        return;
      }
      try {
        const res = await apiAuthFetch<SupportGetResponse>('/api/support/messages?markRead=1', {
          method: 'GET'
        });
        if (res.ok) {
          if (res.data.thread) setThread(res.data.thread);
          if (Array.isArray(res.data.messages)) {
            setMessages(res.data.messages);
          }
          if (res.data.unreadCount === 0) {
            void refreshAccount();
          }
        } else if (!silent && res.data.error) {
          pushToast(res.data.error, undefined, 'error');
        }
      } catch {
        if (!silent) {
          pushToast('تعذر تحميل رسائل الدعم الفني', undefined, 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [apiAuthFetch, isAuthenticated, pushToast, refreshAccount]
  );

  useEffect(() => {
    if (isAuthenticated) {
      void loadMessages(false);
    } else {
      setLoading(false);
    }
  }, [isAuthenticated, loadMessages]);

  // Live poll every 2.5s while on support chat so admin replies show immediately
  useEffect(() => {
    if (!isAuthenticated) return;
    const id = window.setInterval(() => {
      if (!document.hidden && !sending) {
        void loadMessages(true);
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [isAuthenticated, loadMessages, sending]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (messages.length !== prevCountRef.current || sending) {
      prevCountRef.current = messages.length;
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, sending]);

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? draft).trim();
    if (!text || sending) return;
    setDraft('');
    setAiError('');
    setSending(true);

    // Show user message immediately while awaiting AI / server response
    const optimistic: SupportMessage = {
      id: `tmp_${Date.now()}`,
      userId: user.id || 'guest',
      sender: 'user',
      text,
      createdAt: new Date().toISOString(),
      timeLabel: 'الآن',
      readByUser: true,
      readByAdmin: false
    };
    const prevSnapshot = messages;
    setMessages((prev) => [...prev, optimistic]);

    try {
      if (!isAuthenticated) {
        const res = await fetch('/api/support/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            history: prevSnapshot.slice(-8).map((m) => ({
              role: m.sender === 'ai' ? 'ai' : 'user',
              text: m.text
            }))
          })
        });
        const data = (await res.json().catch(() => ({}))) as {
          reply?: { id: string; text: string; timeLabel: string; createdAt: string };
          error?: string;
        };
        if (!res.ok || !data.reply) {
          setAiError(data.error || 'تعذر الاتصال بالمساعد الذكي حالياً، حاول مرة أخرى.');
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: data.reply!.id,
            userId: 'guest',
            sender: 'ai',
            text: data.reply!.text,
            createdAt: data.reply!.createdAt,
            timeLabel: data.reply!.timeLabel,
            readByUser: true,
            readByAdmin: true
          }
        ]);
        return;
      }

      const res = await apiAuthFetch<SupportPostResponse>('/api/support/messages', {
        method: 'POST',
        body: JSON.stringify({ text })
      });
      if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        setDraft(text);
        pushToast(res.data.error || 'تعذر إرسال الرسالة', undefined, 'error');
        return;
      }
      if (res.data.thread) setThread(res.data.thread);
      if (Array.isArray(res.data.messages)) {
        setMessages(res.data.messages);
      }
      if (res.data.aiError) {
        setAiError(res.data.aiError);
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(text);
      pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const isHumanMode = isAuthenticated && Boolean(thread?.aiPaused);
  const prompts = isAuthenticated ? QUICK_PROMPTS : GUEST_QUICK_PROMPTS;

  return (
    <div
      className={`flex min-h-screen flex-col ${isAuthenticated ? 'pb-[136px] md:pb-24' : 'pb-24'}`}
      dir="rtl"
      style={{ background: 'var(--gradient-bg)' }}
    >
      <div className="sticky top-0 z-40" dir="rtl">
        <AppHeader />
      </div>

      <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-3 pt-3">
        {/* Support Header Bar */}
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-card px-3.5 py-3 shadow-[var(--shadow-card)] ring-1 ring-border">
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/' : '/auth')}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-muted text-foreground transition hover:bg-accent"
            aria-label="رجوع"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isHumanMode ? 'bg-emerald-500/20 text-emerald-400' : 'bg-primary/20 text-rose-200'
            }`}
          >
            {isHumanMode ? <Headphones className="h-5 w-5" /> : <Bot className="h-5 w-5" />}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-extrabold text-foreground">الدعم الفني</h1>
            <p className="truncate text-[11px] font-semibold text-muted-foreground">
              {!isAuthenticated
                ? 'المساعد الذكي متاح — سجّل الدخول للتواصل المباشر مع الإدارة'
                : isHumanMode
                  ? 'محادثة مباشرة مع فريق الإدارة لحسابك'
                  : 'المساعد الذكي متاح للرد الفوري حتى رد الإدارة'}
            </p>
          </div>

          {isAuthenticated ? (
            <span
              className="shrink-0 rounded-lg bg-muted px-2 py-1 text-[10px] font-bold tabular-nums text-muted-foreground"
              dir="ltr"
            >
              ID: {user.id}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/auth')}
              className="shrink-0 cursor-pointer rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-extrabold text-primary-foreground"
            >
              دخول
            </button>
          )}
        </div>

        {/* Messages Thread */}
        <div className="flex-1 space-y-3 rounded-3xl bg-card/80 p-3.5 shadow-[var(--shadow-card)] ring-1 ring-border">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-xs font-semibold">جاري تحميل محادثتك الخاصة...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Headphones className="h-7 w-7" />
              </div>
              <h2 className="text-base font-extrabold text-foreground">مرحباً بك في الدعم الفني</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                {isAuthenticated
                  ? `هذه محادثة خاصة ومشفرة بحسابك (${user.id}). اكتب استفسارك وسيرد عليك المساعد الذكي فوراً حتى يباشر مسؤول الدعم الرد عليك.`
                  : 'اكتب سؤالك وسيرد عليك المساعد الذكي فوراً. وعند تسجيل الدخول أو إنشاء حساب ستحصل على شات مخصص مربوط بحسابك مع الإدارة.'}
              </p>

              <div className="mt-5 grid w-full max-w-md grid-cols-1 gap-2 sm:grid-cols-2">
                {prompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="cursor-pointer rounded-xl bg-muted px-3 py-2.5 text-start text-xs font-bold text-foreground ring-1 ring-border transition hover:bg-accent hover:ring-primary"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.sender === 'user';
              const isAdmin = m.sender === 'admin';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
                >
                  {!isUser && (
                    <div className="mb-1 flex items-center gap-1 px-1 text-[10px] font-bold">
                      {isAdmin ? (
                        <>
                          <Headphones className="h-3 w-3 text-emerald-400" />
                          <span className="text-emerald-400">الإدارة / الدعم الفني</span>
                        </>
                      ) : (
                        <>
                          <Bot className="h-3 w-3 text-primary" />
                          <span className="text-primary">مساعد الدعم الذكي</span>
                        </>
                      )}
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'rounded-tr-sm bg-primary font-semibold text-primary-foreground shadow-sm'
                        : isAdmin
                          ? 'rounded-tl-sm bg-emerald-500/12 font-semibold text-foreground ring-1 ring-emerald-500/35'
                          : 'rounded-tl-sm bg-muted font-medium text-foreground ring-1 ring-border'
                    }`}
                  >
                    {m.text}
                  </div>

                  <span className="mt-1 px-1 text-[10px] font-semibold text-muted-foreground">
                    {m.timeLabel}
                  </span>
                </div>
              );
            })
          )}

          {sending && !isHumanMode && (
            <div className="flex flex-col items-end">
              <div className="mb-1 flex items-center gap-1 px-1 text-[10px] font-bold text-primary">
                <Bot className="h-3 w-3" />
                <span>مساعد الدعم الذكي يكتب...</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm bg-muted px-4 py-3 ring-1 ring-border">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span className="text-xs font-semibold text-muted-foreground">جاري إعداد الرد</span>
              </div>
            </div>
          )}

          {aiError && (
            <div className="flex items-start gap-2 rounded-2xl bg-amber-500/18 p-3 text-xs font-semibold text-amber-100 ring-1 ring-amber-400/40">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </section>

      {/* Fixed Composer above BottomNav when authenticated */}
      <form
        onSubmit={handleSubmit}
        className={`fixed inset-x-0 z-30 border-t border-border bg-card/95 px-3 py-2.5 backdrop-blur ${
          isAuthenticated ? 'bottom-[66px] md:bottom-0' : 'bottom-0'
        }`}
        dir="rtl"
      >
        <div className="mx-auto flex max-w-2xl items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={1000}
            placeholder="اكتب رسالتك للدعم الفني..."
            className="max-h-28 min-h-[44px] flex-1 resize-none rounded-2xl border border-border bg-input px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition focus:border-primary"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="إرسال الرسالة"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
        </div>
      </form>

      {isAuthenticated && <BottomNav />}
    </div>
  );
};
