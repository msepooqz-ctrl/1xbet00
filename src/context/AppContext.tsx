import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  AppRoute,
  CrashRoundHistory,
  GameArtworkId,
  GameItem,
  NotificationItem,
  PaymentMethodId,
  PaymentRequest,
  PlatformSettings,
  ToastItem,
  TransactionRecord,
  UserProfile
} from '../types';
import { sfx } from '../utils/sound';

const SOUND_PREF_KEY = 'xbet_sound_pref_v1';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/apple',
  '/crash',
  '/auth',
  '/deposit',
  '/withdraw',
  '/wallet',
  '/notifications',
  '/support',
  '/settings'
];

const DEFAULT_SETTINGS: PlatformSettings = {
  walletNumbers: {
    vodafone: '01098688815',
    etisalat: '01098688815',
    orange: '01098688815',
    wepay: '01098688815',
    axis: '01098688815'
  },
  minDeposit: 400,
  minWithdraw: 400,
  maintenanceMode: false,
  announcementText: ''
};

const EMPTY_USER: UserProfile = {
  id: '',
  name: 'لاعب',
  email: '',
  currency: 'EGP',
  city: 'القاهرة',
  avatarId: 0,
  vipLevel: 'VIP 1',
  status: 'active',
  createdAt: new Date().toISOString()
};

const DEFAULT_CRASH_HISTORY: CrashRoundHistory[] = [
  { id: 1042, crashPoint: 2.34, timeLabel: '7:41 م' },
  { id: 1041, crashPoint: 1.18, timeLabel: '7:40 م' },
  { id: 1040, crashPoint: 5.82, timeLabel: '7:39 م' },
  { id: 1039, crashPoint: 1.67, timeLabel: '7:38 م' },
  { id: 1038, crashPoint: 11.45, timeLabel: '7:37 م' }
];

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatArabicDateTime(raw: string): string {
  if (!raw) return '';
  if (!raw.includes('T')) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function normalizeRequests(list: PaymentRequest[] | undefined): PaymentRequest[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({
    ...item,
    createdAt: formatArabicDateTime(item.createdAt)
  }));
}

function parseRouteFromHash(): AppRoute {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const clean = hash.split('?')[0] as AppRoute;
  return VALID_ROUTES.includes(clean) ? clean : '/';
}

function readSoundPref(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

interface ServerUserPayload {
  user?: UserProfile & { balance?: number; favorites?: string[] };
  paymentRequests?: PaymentRequest[];
  transactions?: TransactionRecord[];
  notifications?: NotificationItem[];
  supportUnreadCount?: number;
  crashHistory?: CrashRoundHistory[];
  settings?: PlatformSettings;
}

interface AuthResponse extends ServerUserPayload {
  id?: string;
  password?: string;
  token?: string;
  error?: string;
}

interface AppContextValue {
  route: AppRoute;
  navigate: (to: AppRoute) => void;
  isAuthenticated: boolean;
  user: UserProfile;
  balance: number;
  favorites: GameArtworkId[];
  transactions: TransactionRecord[];
  paymentRequests: PaymentRequest[];
  notifications: NotificationItem[];
  unreadCount: number;
  supportUnreadCount: number;
  crashHistory: CrashRoundHistory[];
  settings: PlatformSettings;
  hasCompletedDeposit: boolean;
  soundEnabled: boolean;
  toggleSound: () => void;
  activeMiniGame: GameItem | null;
  openMiniGame: (game: GameItem | null) => void;
  toggleFavorite: (id: GameArtworkId) => void;
  adjustBalance: (delta: number, tx?: Omit<TransactionRecord, 'id' | 'createdAt'>) => void;
  recordCrashRound: (round: Omit<CrashRoundHistory, 'id' | 'timeLabel'>) => void;
  refreshAccount: () => Promise<void>;
  apiAuthFetch: <T,>(
    path: string,
    init?: RequestInit
  ) => Promise<{ ok: boolean; status: number; data: T }>;
  submitDeposit: (
    methodId: PaymentMethodId,
    methodName: string,
    amount: number,
    walletRef: string,
    receiptDataUrl?: string
  ) => Promise<boolean>;
  submitWithdraw: (
    methodId: PaymentMethodId,
    methodName: string,
    amount: number,
    walletRef: string
  ) => Promise<boolean>;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  updateProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        'name' | 'middleName' | 'lastName' | 'email' | 'city' | 'avatarId' | 'avatarDataUrl'
      >
    >
  ) => void;
  updatePassword: (nextPassword: string) => void;
  registerOneClick: (
    currency: string,
    promoCode?: string
  ) => Promise<{ id: string; password: string } | null>;
  registerEmail: (
    email: string,
    password: string
  ) => Promise<{ id: string; password: string } | null>;
  completeAuth: () => void;
  loginWithIdOrEmail: (identifier: string, password: string) => Promise<boolean>;
  logout: () => void;
  toasts: ToastItem[];
  pushToast: (title: string, description?: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  copyText: (text: string, label?: string) => Promise<void>;
  formatEGP: (val: number) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function formatEGP(val: number): string {
  const safe = Number.isFinite(val) ? Math.max(0, val) : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.005;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2
  })} ج.م`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Bearer token stays strictly in JS memory (never written to localStorage/sessionStorage)
  const tokenRef = useRef<string>('');
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifsInitializedRef = useRef(false);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<UserProfile>(EMPTY_USER);
  const [balance, setBalance] = useState(0);
  const [favorites, setFavorites] = useState<GameArtworkId[]>(['apple', 'crash']);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [crashHistory, setCrashHistory] = useState<CrashRoundHistory[]>(DEFAULT_CRASH_HISTORY);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(readSoundPref);
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromHash());
  const [activeMiniGame, setActiveMiniGame] = useState<GameItem | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_PREF_KEY, soundEnabled ? '1' : '0');
    } catch {
      // Ignore storage error
    }
  }, [soundEnabled]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRouteFromHash());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastItem['tone'] = 'info', durationMs = 3400) => {
      const id = createId('toast');
      setToasts((prev) => [{ id, title, description, tone }, ...prev].slice(0, 3));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const navigate = useCallback((to: AppRoute) => {
    setActiveMiniGame(null);
    if (window.location.hash !== `#${to}`) {
      window.location.hash = to;
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const applyServerPayload = useCallback(
    (data: ServerUserPayload, opts?: { notifyNew?: boolean; resetSeen?: boolean }) => {
      if (data.user) {
        const { balance: nextBal, favorites: nextFavs, ...profile } = data.user;
        setUser((prev) => ({ ...prev, ...profile }));
        if (typeof nextBal === 'number' && Number.isFinite(nextBal)) {
          setBalance(Math.max(0, nextBal));
        }
        if (Array.isArray(nextFavs)) {
          setFavorites(nextFavs as GameArtworkId[]);
        }
      }
      if (Array.isArray(data.paymentRequests)) {
        setPaymentRequests(normalizeRequests(data.paymentRequests));
      }
      if (Array.isArray(data.transactions)) {
        setTransactions(data.transactions);
      }
      if (Array.isArray(data.notifications)) {
        if (opts?.resetSeen || !notifsInitializedRef.current) {
          seenNotifIdsRef.current = new Set(data.notifications.map((n) => n.id));
          notifsInitializedRef.current = true;
        } else if (opts?.notifyNew) {
          const unseen = data.notifications.filter(
            (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
          );
          if (unseen.length > 0 && soundEnabledRef.current) {
            sfx.notify();
          }
          unseen.slice(0, 3).reverse().forEach((n) => {
            const tone: ToastItem['tone'] =
              n.title.includes('تم رفض') || n.title.includes('حظر حسابك')
                ? 'error'
                : n.title.includes('تم شحن الرصيد') ||
                    n.title.includes('تم الإيداع') ||
                    n.title.includes('تم إيداع') ||
                    n.title.includes('تم قبول') ||
                    n.title.includes('تم شحن') ||
                    n.title.includes('تم فك الحظر')
                  ? 'success'
                  : 'info';
            pushToast(n.title, n.body, tone, 6000);
          });
          data.notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
        } else {
          data.notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
        }
        setNotifications(data.notifications);
      }
      if (typeof data.supportUnreadCount === 'number' && Number.isFinite(data.supportUnreadCount)) {
        setSupportUnreadCount(Math.max(0, data.supportUnreadCount));
      }
      if (Array.isArray(data.crashHistory) && data.crashHistory.length > 0) {
        setCrashHistory(data.crashHistory);
      }
      if (data.settings) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          walletNumbers: {
            ...DEFAULT_SETTINGS.walletNumbers,
            ...(data.settings.walletNumbers ?? {})
          }
        });
      }
    },
    [pushToast]
  );

  const apiFetch = useCallback(
    async <T,>(path: string, init: RequestInit = {}, includeAuth = true): Promise<{
      ok: boolean;
      status: number;
      data: T;
    }> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined)
      };
      if (includeAuth && tokenRef.current) {
        headers.Authorization = `Bearer ${tokenRef.current}`;
      }
      const res = await fetch(path, { ...init, headers });
      let data = {} as T;
      try {
        data = (await res.json()) as T;
      } catch {
        data = {} as T;
      }
      return { ok: res.ok, status: res.status, data };
    },
    []
  );

  // Fetch public settings (wallet numbers, min deposit/withdraw, maintenance banner) on boot
  useEffect(() => {
    let active = true;
    fetch('/api/public/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { settings?: PlatformSettings } | null) => {
        if (!active || !json?.settings) return;
        setSettings({
          ...DEFAULT_SETTINGS,
          ...json.settings,
          walletNumbers: {
            ...DEFAULT_SETTINGS.walletNumbers,
            ...(json.settings.walletNumbers ?? {})
          }
        });
      })
      .catch(() => {
        // Keep fallback defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const forceLogout = useCallback(
    (message?: string) => {
      tokenRef.current = '';
      seenNotifIdsRef.current.clear();
      notifsInitializedRef.current = false;
      setIsAuthenticated(false);
      setUser(EMPTY_USER);
      setBalance(0);
      setTransactions([]);
      setPaymentRequests([]);
      setNotifications([]);
      setSupportUnreadCount(0);
      if (message) {
        pushToast(message, undefined, 'error');
      }
      navigate('/auth');
    },
    [navigate, pushToast]
  );

  const refreshAccount = useCallback(async () => {
    if (!tokenRef.current) {
      // Still refresh public settings
      try {
        const res = await apiFetch<{ settings?: PlatformSettings }>(
          '/api/public/settings',
          { method: 'GET' },
          false
        );
        if (res.ok && res.data.settings) {
          applyServerPayload({ settings: res.data.settings });
        }
      } catch {
        // Ignore network hiccup
      }
      return;
    }
    try {
      const res = await apiFetch<ServerUserPayload & { error?: string }>('/api/me', {
        method: 'GET'
      });
      if (res.ok) {
        applyServerPayload(res.data, { notifyNew: true });
      } else if (res.status === 401) {
        forceLogout(res.data.error || 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً');
      }
    } catch {
      // Ignore transient network error
    }
  }, [apiFetch, applyServerPayload, forceLogout]);

  // Live sync every 2s while authenticated (5s for public settings) so admin wallet numbers, charges, notifications, and ban/unban update automatically
  useEffect(() => {
    const intervalMs = isAuthenticated && tokenRef.current ? 2000 : 5000;
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void refreshAccount();
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isAuthenticated, refreshAccount]);

  const copyText = useCallback(
    async (text: string, label = 'النسخ') => {
      try {
        await navigator.clipboard.writeText(text);
        pushToast(`تم ${label}`, text, 'success');
      } catch {
        pushToast('تم تحديد النص', text, 'info');
      }
    },
    [pushToast]
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const toggleFavorite = useCallback(
    (id: GameArtworkId) => {
      setFavorites((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
        pushToast(exists ? 'أُزيلت من المفضلة' : 'أُضيفت للمفضلة', undefined, 'info');
        if (tokenRef.current) {
          void apiFetch('/api/me/favorites', {
            method: 'POST',
            body: JSON.stringify({ favorites: next })
          }).catch(() => undefined);
        }
        return next;
      });
    },
    [apiFetch, pushToast]
  );

  const adjustBalance = useCallback(
    (delta: number, tx?: Omit<TransactionRecord, 'id' | 'createdAt'>) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      const cleanDelta = Math.round(delta * 100) / 100;

      // Optimistic local state update so games stay snappy
      setBalance((prev) => Math.max(0, Number((prev + cleanDelta).toFixed(2))));
      if (tx) {
        setTransactions((prev) =>
          [
            {
              ...tx,
              id: createId('tx'),
              createdAt: new Date().toLocaleTimeString('ar-EG', {
                hour: 'numeric',
                minute: '2-digit'
              })
            },
            ...prev
          ].slice(0, 80)
        );
      }

      if (!tokenRef.current) return;

      const endpoint = cleanDelta < 0 ? '/api/game/bet' : '/api/game/win';
      const body = JSON.stringify({
        amount: Math.abs(cleanDelta),
        title: tx?.title || (cleanDelta < 0 ? 'رهان' : 'فوز'),
        game: tx?.game
      });

      void apiFetch<{ balance?: number; error?: string }>(endpoint, {
        method: 'POST',
        body
      })
        .then((res) => {
          if (res.ok && typeof res.data.balance === 'number') {
            setBalance(res.data.balance);
          } else if (res.status === 401) {
            forceLogout(res.data.error);
          } else if (!res.ok) {
            pushToast(res.data.error || 'تعذر تحديث الرصيد', undefined, 'error', 5000);
            void refreshAccount();
          }
        })
        .catch(() => {
          void refreshAccount();
        });
    },
    [apiFetch, forceLogout, pushToast, refreshAccount]
  );

  const recordCrashRound = useCallback(
    (round: Omit<CrashRoundHistory, 'id' | 'timeLabel'>) => {
      setCrashHistory((prev) => {
        const nextId = (prev[0]?.id ?? 1042) + 1;
        const entry: CrashRoundHistory = {
          ...round,
          id: nextId,
          timeLabel: new Date().toLocaleTimeString('ar-EG', {
            hour: 'numeric',
            minute: '2-digit'
          })
        };
        return [entry, ...prev].slice(0, 25);
      });

      if (!tokenRef.current) return;
      void apiFetch<{ crashHistory?: CrashRoundHistory[] }>('/api/me/crash-history', {
        method: 'POST',
        body: JSON.stringify(round)
      })
        .then((res) => {
          if (res.ok && Array.isArray(res.data.crashHistory)) {
            setCrashHistory(res.data.crashHistory);
          }
        })
        .catch(() => undefined);
    },
    [apiFetch]
  );

  const submitDeposit = useCallback(
    async (
      methodId: PaymentMethodId,
      _methodName: string,
      amount: number,
      walletRef: string,
      receiptDataUrl?: string
    ): Promise<boolean> => {
      if (!tokenRef.current) {
        pushToast('يرجى تسجيل الدخول أولاً', undefined, 'error');
        return false;
      }
      try {
        const res = await apiFetch<ServerUserPayload & { error?: string }>(
          '/api/payments/deposit',
          {
            method: 'POST',
            body: JSON.stringify({
              methodId,
              amount,
              walletRef,
              receiptDataUrl: receiptDataUrl || undefined
            })
          }
        );
        if (!res.ok) {
          if (res.status === 401) {
            forceLogout(res.data.error);
          } else {
            pushToast(res.data.error || 'تعذر إرسال طلب الإيداع', undefined, 'error', 5000);
          }
          return false;
        }
        applyServerPayload(res.data, { notifyNew: false });
        pushToast(
          'قيد المراجعة — طلب إيداع',
          'بانتظار موافقة الإدارة، وسيصلك إشعار «تم شحن الرصيد» بمجرد قبول الطلب.',
          'info',
          5000
        );
        return true;
      } catch {
        pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
        return false;
      }
    },
    [apiFetch, applyServerPayload, forceLogout, pushToast]
  );

  const submitWithdraw = useCallback(
    async (
      methodId: PaymentMethodId,
      _methodName: string,
      amount: number,
      walletRef: string
    ): Promise<boolean> => {
      if (!tokenRef.current) {
        pushToast('يرجى تسجيل الدخول أولاً', undefined, 'error');
        return false;
      }
      try {
        const res = await apiFetch<ServerUserPayload & { error?: string }>(
          '/api/payments/withdraw',
          {
            method: 'POST',
            body: JSON.stringify({
              methodId,
              amount,
              walletRef
            })
          }
        );
        if (!res.ok) {
          if (res.status === 401) {
            forceLogout(res.data.error);
          } else {
            pushToast(res.data.error || 'تعذر إرسال طلب السحب', undefined, 'error', 5000);
          }
          return false;
        }
        applyServerPayload(res.data, { notifyNew: false });
        pushToast(
          'قيد المراجعة — طلب سحب',
          'بانتظار موافقة الإدارة من لوحة التحكم، وعند الرفض يُرجع الرصيد تلقائياً.',
          'info',
          5000
        );
        return true;
      } catch {
        pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
        return false;
      }
    },
    [apiFetch, applyServerPayload, forceLogout, pushToast]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast('تم تعليم جميع الإشعارات كمقروءة', undefined, 'success');
    if (tokenRef.current) {
      void apiFetch('/api/me/notifications/read', {
        method: 'POST',
        body: JSON.stringify({})
      }).catch(() => undefined);
    }
  }, [apiFetch, pushToast]);

  const markNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      if (tokenRef.current) {
        void apiFetch('/api/me/notifications/read', {
          method: 'POST',
          body: JSON.stringify({ id })
        }).catch(() => undefined);
      }
    },
    [apiFetch]
  );

  const updateProfile = useCallback(
    (
      patch: Partial<
        Pick<
          UserProfile,
          'name' | 'middleName' | 'lastName' | 'email' | 'city' | 'avatarId' | 'avatarDataUrl'
        >
      >
    ) => {
      setUser((prev) => ({ ...prev, ...patch }));
      if (!tokenRef.current) return;
      void apiFetch<{ user?: UserProfile; error?: string }>('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch)
      })
        .then((res) => {
          if (res.ok && res.data.user) {
            setUser((prev) => ({ ...prev, ...res.data.user }));
            pushToast('تم تحديث الملف الشخصي', undefined, 'success');
          } else {
            pushToast(res.data.error || 'تعذر حفظ التعديلات', undefined, 'error');
          }
        })
        .catch(() => {
          pushToast('تعذر الاتصال بالخادم', undefined, 'error');
        });
    },
    [apiFetch, pushToast]
  );

  const updatePassword = useCallback(
    (nextPassword: string) => {
      if (!tokenRef.current) return;
      void apiFetch<{ ok?: boolean; error?: string }>('/api/me/password', {
        method: 'PATCH',
        body: JSON.stringify({ password: nextPassword })
      })
        .then((res) => {
          if (res.ok) {
            pushToast('تم تحديث كلمة المرور', undefined, 'success');
            void refreshAccount();
          } else {
            pushToast(res.data.error || 'تعذر تحديث كلمة المرور', undefined, 'error');
          }
        })
        .catch(() => {
          pushToast('تعذر الاتصال بالخادم', undefined, 'error');
        });
    },
    [apiFetch, pushToast, refreshAccount]
  );

  const registerOneClick = useCallback(
    async (
      currency: string,
      promoCode?: string
    ): Promise<{ id: string; password: string } | null> => {
      try {
        const res = await apiFetch<AuthResponse>(
          '/api/auth/register-oneclick',
          {
            method: 'POST',
            body: JSON.stringify({ currency, promoCode })
          },
          false
        );
        if (!res.ok || !res.data.token || !res.data.id || !res.data.password) {
          const fallback =
            res.status === 404 || res.status === 405
              ? 'الخادم الخلفي غير متصل على هذا الرابط (استضافة ثابتة بدون Node.js) — افتح رابط النشر الكامل للمنصة'
              : 'تعذر إنشاء الحساب، حاول مجدداً';
          pushToast(res.data.error || fallback, undefined, 'error', 5500);
          return null;
        }
        tokenRef.current = res.data.token;
        applyServerPayload(res.data, { resetSeen: true });
        // Keep isAuthenticated=false until user closes/continues from the credentials bottom sheet
        setIsAuthenticated(false);
        return { id: res.data.id, password: res.data.password };
      } catch {
        pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
        return null;
      }
    },
    [apiFetch, applyServerPayload, pushToast]
  );

  const registerEmail = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ id: string; password: string } | null> => {
      try {
        const res = await apiFetch<AuthResponse>(
          '/api/auth/register-email',
          {
            method: 'POST',
            body: JSON.stringify({ email, password })
          },
          false
        );
        if (!res.ok || !res.data.token || !res.data.id || !res.data.password) {
          const fallback =
            res.status === 404 || res.status === 405
              ? 'الخادم الخلفي غير متصل على هذا الرابط (استضافة ثابتة بدون Node.js) — افتح رابط النشر الكامل للمنصة'
              : 'تعذر إنشاء الحساب';
          pushToast(res.data.error || fallback, undefined, 'error', 5500);
          return null;
        }
        tokenRef.current = res.data.token;
        applyServerPayload(res.data, { resetSeen: true });
        setIsAuthenticated(false);
        return { id: res.data.id, password: res.data.password };
      } catch {
        pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
        return null;
      }
    },
    [apiFetch, applyServerPayload, pushToast]
  );

  const completeAuth = useCallback(() => {
    if (!tokenRef.current) {
      navigate('/auth');
      return;
    }
    setIsAuthenticated(true);
    navigate('/');
  }, [navigate]);

  const loginWithIdOrEmail = useCallback(
    async (identifier: string, password: string): Promise<boolean> => {
      if (!identifier.trim() || password.length < 4) {
        pushToast('يرجى إدخال بيانات صحيحة', 'كلمة المرور يجب ألا تقل عن 4 أحرف', 'error');
        return false;
      }
      try {
        const res = await apiFetch<AuthResponse>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ identifier: identifier.trim(), password })
          },
          false
        );
        if (!res.ok || !res.data.token) {
          const fallback =
            res.status === 404 || res.status === 405
              ? 'الخادم الخلفي غير متصل على هذا الرابط (استضافة ثابتة بدون Node.js) — افتح رابط النشر الكامل للمنصة'
              : 'المعرّف أو كلمة المرور غير صحيحة';
          pushToast(res.data.error || fallback, undefined, 'error', 5500);
          return false;
        }
        tokenRef.current = res.data.token;
        applyServerPayload(res.data, { resetSeen: true });
        setIsAuthenticated(true);
        pushToast('تم تسجيل الدخول بنجاح', undefined, 'success');
        navigate('/');
        return true;
      } catch {
        pushToast('تعذر الاتصال بالخادم، حاول مجدداً', undefined, 'error');
        return false;
      }
    },
    [apiFetch, applyServerPayload, navigate, pushToast]
  );

  const logout = useCallback(() => {
    tokenRef.current = '';
    seenNotifIdsRef.current.clear();
    notifsInitializedRef.current = false;
    setIsAuthenticated(false);
    setUser(EMPTY_USER);
    setBalance(0);
    setTransactions([]);
    setPaymentRequests([]);
    setNotifications([]);
    setSupportUnreadCount(0);
    pushToast('تم تسجيل الخروج', undefined, 'info');
    navigate('/auth');
  }, [navigate, pushToast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const hasCompletedDeposit = useMemo(() => {
    const approvedDep = paymentRequests.some(
      (r) => r.kind === 'deposit' && r.status === 'completed'
    );
    const creditTx = transactions.some(
      (t) =>
        (t.type === 'deposit' && t.status === 'completed') ||
        (t.type === 'admin' && t.status === 'completed' && t.isCredit === true)
    );
    return approvedDep || creditTx;
  }, [paymentRequests, transactions]);

  const value = useMemo<AppContextValue>(
    () => ({
      route,
      navigate,
      isAuthenticated,
      user,
      balance,
      favorites,
      transactions,
      paymentRequests,
      notifications,
      unreadCount,
      supportUnreadCount,
      crashHistory,
      settings,
      hasCompletedDeposit,
      soundEnabled,
      toggleSound,
      activeMiniGame,
      openMiniGame: setActiveMiniGame,
      toggleFavorite,
      adjustBalance,
      recordCrashRound,
      refreshAccount,
      apiAuthFetch: apiFetch,
      submitDeposit,
      submitWithdraw,
      markAllNotificationsRead,
      markNotificationRead,
      updateProfile,
      updatePassword,
      registerOneClick,
      registerEmail,
      completeAuth,
      loginWithIdOrEmail,
      logout,
      toasts,
      pushToast,
      dismissToast,
      copyText,
      formatEGP
    }),
    [
      route,
      navigate,
      isAuthenticated,
      user,
      balance,
      favorites,
      transactions,
      paymentRequests,
      notifications,
      unreadCount,
      supportUnreadCount,
      crashHistory,
      settings,
      hasCompletedDeposit,
      soundEnabled,
      toggleSound,
      activeMiniGame,
      toggleFavorite,
      adjustBalance,
      recordCrashRound,
      refreshAccount,
      apiFetch,
      submitDeposit,
      submitWithdraw,
      markAllNotificationsRead,
      markNotificationRead,
      updateProfile,
      updatePassword,
      registerOneClick,
      registerEmail,
      completeAuth,
      loginWithIdOrEmail,
      logout,
      toasts,
      pushToast,
      dismissToast,
      copyText
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
