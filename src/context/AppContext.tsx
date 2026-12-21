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
import {
  DEFAULT_PLATFORM_SETTINGS,
  FullUserSnapshot,
  INITIAL_CRASH_HISTORY,
  adjustBalanceGameRtdb,
  createUserSessionRtdb,
  getSettingsRtdb,
  loadFullUserSnapshot,
  loginRtdb,
  markAllNotificationsReadRtdb,
  markNotificationReadRtdb,
  registerEmailRtdb,
  registerOneClickRtdb,
  resolveUserSessionRtdb,
  revokeUserSessionRtdb,
  saveCrashHistoryRtdb,
  saveFavoritesRtdb,
  submitDepositRtdb,
  submitWithdrawRtdb,
  subscribeSettingsRtdb,
  subscribeUserLiveRtdb,
  updatePasswordRtdb,
  updateProfileRtdb
} from '../services/rtdbStore';

const SOUND_PREF_KEY = 'xbet_sound_pref_v1';
const DEVICE_SESSION_KEY = 'xbet_device_session_v1';

function readDeviceSession(): string {
  try {
    return localStorage.getItem(DEVICE_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

function writeDeviceSession(token: string): void {
  try {
    if (token) localStorage.setItem(DEVICE_SESSION_KEY, token);
    else localStorage.removeItem(DEVICE_SESSION_KEY);
  } catch {
    // Ignore storage error
  }
}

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
  return VALID_ROUTES.includes(hash as AppRoute) ? (hash as AppRoute) : '/';
}

function readSoundPref(): boolean {
  try {
    return localStorage.getItem(SOUND_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export interface AppContextValue {
  route: AppRoute;
  navigate: (to: AppRoute) => void;
  isAuthenticated: boolean;
  isRestoringSession: boolean;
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
  pushToast: (title: string, description?: string, tone?: ToastItem['tone'], durationMs?: number) => void;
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
  // Active user ID stays strictly in JS memory
  const activeUserIdRef = useRef<string>('');
  const deviceSessionRef = useRef<string>('');
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifsInitializedRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(() => Boolean(readDeviceSession()));
  const [user, setUser] = useState<UserProfile>(EMPTY_USER);
  const [balance, setBalance] = useState(0);
  const [favorites, setFavorites] = useState<GameArtworkId[]>(['apple', 'crash']);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportUnreadCount, setSupportUnreadCount] = useState(0);
  const [crashHistory, setCrashHistory] = useState<CrashRoundHistory[]>(INITIAL_CRASH_HISTORY);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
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

  const applySnapshot = useCallback(
    (snap: FullUserSnapshot, opts?: { notifyNew?: boolean; resetSeen?: boolean }) => {
      setUser(snap.user);
      setBalance(Math.max(0, snap.balance));
      setFavorites(snap.favorites as GameArtworkId[]);
      setPaymentRequests(normalizeRequests(snap.paymentRequests));
      setTransactions(snap.transactions);
      setSupportUnreadCount(Math.max(0, snap.supportUnreadCount));
      setCrashHistory(snap.crashHistory.length > 0 ? snap.crashHistory : INITIAL_CRASH_HISTORY);
      setSettings(snap.settings);

      const list = snap.notifications;
      if (opts?.resetSeen || !notifsInitializedRef.current) {
        seenNotifIdsRef.current = new Set(list.map((n) => n.id));
        notifsInitializedRef.current = true;
      } else if (opts?.notifyNew) {
        const unseen = list.filter((n) => !n.read && !seenNotifIdsRef.current.has(n.id));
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
        list.forEach((n) => seenNotifIdsRef.current.add(n.id));
      } else {
        list.forEach((n) => seenNotifIdsRef.current.add(n.id));
      }
      setNotifications(list);
    },
    [pushToast]
  );

  // Real-time Firebase settings listener (wallet numbers, min deposit/withdraw, announcement, maintenance)
  useEffect(() => {
    const unsub = subscribeSettingsRtdb((nextSettings) => {
      setSettings(nextSettings);
    });
    return () => unsub();
  }, []);

  // Automatically restore signed-in player account on app reopen
  useEffect(() => {
    let cancelled = false;
    const savedToken = readDeviceSession();
    if (!savedToken) {
      setIsRestoringSession(false);
      return;
    }
    (async () => {
      try {
        const uid = await resolveUserSessionRtdb(savedToken);
        if (cancelled) return;
        if (!uid) {
          writeDeviceSession('');
          setIsRestoringSession(false);
          return;
        }
        const snap = await loadFullUserSnapshot(uid);
        if (cancelled) return;
        if (!snap) {
          void revokeUserSessionRtdb(savedToken);
          writeDeviceSession('');
          setIsRestoringSession(false);
          return;
        }
        deviceSessionRef.current = savedToken;
        activeUserIdRef.current = uid;
        applySnapshot(snap, { resetSeen: true });
        setIsAuthenticated(true);
      } catch {
        // Keep token for next online load if transient network error
      } finally {
        if (!cancelled) setIsRestoringSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applySnapshot]);

  const forceLogout = useCallback(
    (message?: string) => {
      const oldToken = deviceSessionRef.current || readDeviceSession();
      deviceSessionRef.current = '';
      writeDeviceSession('');
      if (oldToken) {
        void revokeUserSessionRtdb(oldToken);
      }
      activeUserIdRef.current = '';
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
    const uid = activeUserIdRef.current;
    if (!uid) {
      try {
        const nextSettings = await getSettingsRtdb();
        setSettings(nextSettings);
      } catch {
        // Ignore transient network hiccup
      }
      return;
    }
    try {
      const snap = await loadFullUserSnapshot(uid);
      if (!snap) {
        forceLogout('تم حذف الحساب أو لم يعد متاحاً');
        return;
      }
      applySnapshot(snap, { notifyNew: true });
    } catch {
      // Ignore transient network hiccup
    }
  }, [applySnapshot, forceLogout]);

  // Real-time Firebase live sync for the signed-in account
  useEffect(() => {
    if (!isAuthenticated || !activeUserIdRef.current) return;
    const uid = activeUserIdRef.current;
    const scheduleRefresh = () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        void refreshAccount();
      }, 150);
    };
    const unsub = subscribeUserLiveRtdb(uid, scheduleRefresh);
    return () => {
      unsub();
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [isAuthenticated, refreshAccount]);

  const apiAuthFetch = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<{
      ok: boolean;
      status: number;
      data: T;
    }> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined)
      };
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
        if (activeUserIdRef.current) {
          void saveFavoritesRtdb(activeUserIdRef.current, next).catch(() => undefined);
        }
        return next;
      });
    },
    [pushToast]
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

      const uid = activeUserIdRef.current;
      if (!uid) return;

      void adjustBalanceGameRtdb(
        uid,
        cleanDelta,
        tx ?? {
          type: cleanDelta < 0 ? 'bet' : 'win',
          title: cleanDelta < 0 ? 'رهان' : 'فوز',
          amount: Math.abs(cleanDelta),
          status: 'completed'
        }
      )
        .then((res) => {
          setBalance(res.balance);
        })
        .catch((err) => {
          pushToast(err instanceof Error ? err.message : 'تعذر تحديث الرصيد', undefined, 'error', 5000);
          void refreshAccount();
        });
    },
    [pushToast, refreshAccount]
  );

  const recordCrashRound = useCallback((round: Omit<CrashRoundHistory, 'id' | 'timeLabel'>) => {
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
      const updated = [entry, ...prev].slice(0, 25);
      void saveCrashHistoryRtdb(updated).catch(() => undefined);
      return updated;
    });
  }, []);

  const submitDeposit = useCallback(
    async (
      methodId: PaymentMethodId,
      methodName: string,
      amount: number,
      walletRef: string,
      receiptDataUrl?: string
    ): Promise<boolean> => {
      const uid = activeUserIdRef.current;
      if (!uid) {
        pushToast('يرجى تسجيل الدخول أولاً', undefined, 'error');
        return false;
      }
      try {
        await submitDepositRtdb(uid, methodId, methodName, amount, walletRef, receiptDataUrl);
        await refreshAccount();
        pushToast(
          'قيد المراجعة — طلب إيداع',
          'بانتظار موافقة الإدارة، وسيصلك إشعار «تم شحن الرصيد» بمجرد قبول الطلب.',
          'info',
          5000
        );
        return true;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر إرسال طلب الإيداع', undefined, 'error', 5000);
        return false;
      }
    },
    [pushToast, refreshAccount]
  );

  const submitWithdraw = useCallback(
    async (
      methodId: PaymentMethodId,
      methodName: string,
      amount: number,
      walletRef: string
    ): Promise<boolean> => {
      const uid = activeUserIdRef.current;
      if (!uid) {
        pushToast('يرجى تسجيل الدخول أولاً', undefined, 'error');
        return false;
      }
      try {
        await submitWithdrawRtdb(uid, methodId, methodName, amount, walletRef);
        await refreshAccount();
        pushToast(
          'قيد المراجعة — طلب سحب',
          'بانتظار موافقة الإدارة من لوحة التحكم، وعند الرفض يُرجع الرصيد تلقائياً.',
          'info',
          5000
        );
        return true;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'تعذر إرسال طلب السحب', undefined, 'error', 5000);
        return false;
      }
    },
    [pushToast, refreshAccount]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast('تم تعليم جميع الإشعارات كمقروءة', undefined, 'success');
    if (activeUserIdRef.current) {
      void markAllNotificationsReadRtdb(activeUserIdRef.current).catch(() => undefined);
    }
  }, [pushToast]);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (activeUserIdRef.current) {
      void markNotificationReadRtdb(activeUserIdRef.current, id).catch(() => undefined);
    }
  }, []);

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
      const uid = activeUserIdRef.current;
      if (!uid) return;
      void updateProfileRtdb(uid, patch)
        .then(() => {
          pushToast('تم تحديث الملف الشخصي', undefined, 'success');
        })
        .catch(() => {
          pushToast('تعذر حفظ التعديلات', undefined, 'error');
        });
    },
    [pushToast]
  );

  const updatePassword = useCallback(
    (nextPassword: string) => {
      const uid = activeUserIdRef.current;
      if (!uid) return;
      void updatePasswordRtdb(uid, nextPassword)
        .then(() => {
          pushToast('تم تحديث كلمة المرور', undefined, 'success');
        })
        .catch(() => {
          pushToast('تعذر تحديث كلمة المرور', undefined, 'error');
        });
    },
    [pushToast]
  );

  const registerOneClick = useCallback(
    async (
      currency: string,
      promoCode?: string
    ): Promise<{ id: string; password: string } | null> => {
      try {
        const res = await registerOneClickRtdb(currency, promoCode);
        activeUserIdRef.current = res.id;
        applySnapshot(res.snapshot, { resetSeen: true });
        void createUserSessionRtdb(res.id)
          .then((tok) => {
            deviceSessionRef.current = tok;
            writeDeviceSession(tok);
          })
          .catch(() => undefined);
        // Keep isAuthenticated=false until user closes/continues from credentials sheet
        setIsAuthenticated(false);
        return { id: res.id, password: res.password };
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'تعذر إنشاء الحساب، حاول مجدداً',
          undefined,
          'error',
          5000
        );
        return null;
      }
    },
    [applySnapshot, pushToast]
  );

  const registerEmail = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ id: string; password: string } | null> => {
      try {
        const res = await registerEmailRtdb(email, password);
        activeUserIdRef.current = res.id;
        applySnapshot(res.snapshot, { resetSeen: true });
        void createUserSessionRtdb(res.id)
          .then((tok) => {
            deviceSessionRef.current = tok;
            writeDeviceSession(tok);
          })
          .catch(() => undefined);
        setIsAuthenticated(false);
        return { id: res.id, password: res.password };
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'تعذر إنشاء الحساب، حاول مجدداً',
          undefined,
          'error',
          5000
        );
        return null;
      }
    },
    [applySnapshot, pushToast]
  );

  const completeAuth = useCallback(() => {
    const uid = activeUserIdRef.current;
    if (!uid) {
      navigate('/auth');
      return;
    }
    if (!deviceSessionRef.current) {
      void createUserSessionRtdb(uid)
        .then((tok) => {
          deviceSessionRef.current = tok;
          writeDeviceSession(tok);
        })
        .catch(() => undefined);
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
        const res = await loginRtdb(identifier, password);
        activeUserIdRef.current = res.userId;
        applySnapshot(res.snapshot, { resetSeen: true });
        void createUserSessionRtdb(res.userId)
          .then((tok) => {
            deviceSessionRef.current = tok;
            writeDeviceSession(tok);
          })
          .catch(() => undefined);
        setIsAuthenticated(true);
        pushToast('تم تسجيل الدخول بنجاح', undefined, 'success');
        navigate('/');
        return true;
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'المعرّف أو كلمة المرور غير صحيحة',
          undefined,
          'error',
          5000
        );
        return false;
      }
    },
    [applySnapshot, navigate, pushToast]
  );

  const logout = useCallback(() => {
    const oldToken = deviceSessionRef.current || readDeviceSession();
    deviceSessionRef.current = '';
    writeDeviceSession('');
    if (oldToken) {
      void revokeUserSessionRtdb(oldToken);
    }
    activeUserIdRef.current = '';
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
      isRestoringSession,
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
      apiAuthFetch,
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
      isRestoringSession,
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
      apiAuthFetch,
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
