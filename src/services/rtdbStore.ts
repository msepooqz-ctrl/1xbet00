import {
  get,
  onValue,
  ref,
  remove,
  set,
  update,
  Unsubscribe
} from 'firebase/database';
import {
  hashPasswordClient,
  needsPasswordRehash,
  randomTokenHex,
  rtdb,
  sha256Hex,
  verifyPasswordClient
} from './firebase';
import {
  CrashRoundHistory,
  NotificationItem,
  PaymentMethodId,
  PaymentRequest,
  PlatformSettings,
  SupportMessage,
  SupportThread,
  TransactionRecord,
  UserProfile
} from '../types';

export interface RtdbUserRecord extends UserProfile {
  passwordHash: string;
  balance: number;
  favorites: string[];
  lastLoginAt: string;
}

export interface RtdbPaymentRequest extends PaymentRequest {
  userId: string;
  userName: string;
  receiptDataUrl?: string;
}

export interface RtdbTransactionRecord extends TransactionRecord {
  requestId?: string;
  createdAtIso?: string;
}

export interface RtdbNotificationRecord extends NotificationItem {
  createdAt?: string;
}

export const LOCKED_WALLET_NUMBER = '01098688815';

export const LOCKED_WALLET_NUMBERS: Readonly<Record<PaymentMethodId, string>> = Object.freeze({
  vodafone: LOCKED_WALLET_NUMBER,
  etisalat: LOCKED_WALLET_NUMBER,
  orange: LOCKED_WALLET_NUMBER,
  wepay: LOCKED_WALLET_NUMBER,
  axis: LOCKED_WALLET_NUMBER
});

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  walletNumbers: { ...LOCKED_WALLET_NUMBERS },
  minDeposit: 400,
  minWithdraw: 400,
  maintenanceMode: false,
  announcementText: ''
};

export const INITIAL_CRASH_HISTORY: CrashRoundHistory[] = [
  { id: 1042, crashPoint: 2.34, timeLabel: '7:41 م' },
  { id: 1041, crashPoint: 1.18, timeLabel: '7:40 م' },
  { id: 1040, crashPoint: 5.82, timeLabel: '7:39 م' },
  { id: 1039, crashPoint: 1.67, timeLabel: '7:38 م' },
  { id: 1038, crashPoint: 11.45, timeLabel: '7:37 م' }
];

const METHOD_AR: Record<string, string> = {
  vodafone: 'فودافون كاش',
  etisalat: 'اتصالات كاش',
  orange: 'أورنج كاش',
  wepay: 'وي باي',
  axis: 'اكسس'
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function nowTimeArabic(): string {
  return new Date().toLocaleTimeString('ar-EG', {
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function makeId(prefix: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateNumericId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 10; i++) {
    const val = bytes[i % bytes.length] ^ (i * 37);
    const digit = i === 0 ? (val % 8) + 1 : val % 10;
    out += String(digit);
  }
  return out;
}

export function generateStrongPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function normalizeSettings(raw: Partial<PlatformSettings> | null | undefined): PlatformSettings {
  return {
    ...DEFAULT_PLATFORM_SETTINGS,
    ...(raw ?? {}),
    // Wallet numbers are permanently locked and cannot be overridden from database or dashboard.
    walletNumbers: { ...LOCKED_WALLET_NUMBERS },
    minDeposit: Number.isFinite(Number(raw?.minDeposit)) && Number(raw?.minDeposit) >= 10
      ? Number(raw?.minDeposit)
      : DEFAULT_PLATFORM_SETTINGS.minDeposit,
    minWithdraw: Number.isFinite(Number(raw?.minWithdraw)) && Number(raw?.minWithdraw) >= 10
      ? Number(raw?.minWithdraw)
      : DEFAULT_PLATFORM_SETTINGS.minWithdraw,
    maintenanceMode: Boolean(raw?.maintenanceMode),
    announcementText: typeof raw?.announcementText === 'string' ? raw.announcementText : ''
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Partial<T>;
}

function sortByCreatedDesc<T extends { createdAt?: string; createdAtIso?: string; id?: string }>(items: T[]): T[] {
  return items.sort((a, b) => {
    const ta = a.createdAtIso || a.createdAt || '';
    const tb = b.createdAtIso || b.createdAt || '';
    if (ta !== tb) return ta < tb ? 1 : -1;
    return (a.id || '') < (b.id || '') ? 1 : -1;
  });
}

function sanitizeProfile(u: RtdbUserRecord): UserProfile {
  return {
    id: u.id,
    name: u.name || 'لاعب',
    middleName: u.middleName || '',
    lastName: u.lastName || '',
    email: u.email || `${u.id}@xbet.local`,
    currency: u.currency || 'EGP',
    city: u.city || 'القاهرة',
    avatarId: typeof u.avatarId === 'number' ? u.avatarId : 0,
    ...(u.avatarDataUrl ? { avatarDataUrl: u.avatarDataUrl } : {}),
    vipLevel: u.vipLevel || 'VIP 1',
    status: u.status === 'banned' ? 'banned' : 'active',
    createdAt: u.createdAt || nowIso()
  };
}

export async function getSettingsRtdb(): Promise<PlatformSettings> {
  const snap = await get(ref(rtdb, 'settings'));
  return normalizeSettings(snap.exists() ? (snap.val() as Partial<PlatformSettings>) : null);
}

export function subscribeSettingsRtdb(cb: (settings: PlatformSettings) => void): Unsubscribe {
  return onValue(ref(rtdb, 'settings'), (snap) => {
    cb(normalizeSettings(snap.exists() ? (snap.val() as Partial<PlatformSettings>) : null));
  });
}

export async function getCrashHistoryRtdb(): Promise<CrashRoundHistory[]> {
  const snap = await get(ref(rtdb, 'crashHistory'));
  if (!snap.exists()) return INITIAL_CRASH_HISTORY;
  const val = snap.val();
  if (Array.isArray(val) && val.length > 0) return val as CrashRoundHistory[];
  return INITIAL_CRASH_HISTORY;
}

export async function saveCrashHistoryRtdb(rounds: CrashRoundHistory[]): Promise<void> {
  await set(ref(rtdb, 'crashHistory'), rounds.slice(0, 40));
}

export interface FullUserSnapshot {
  user: UserProfile;
  balance: number;
  favorites: string[];
  paymentRequests: PaymentRequest[];
  transactions: TransactionRecord[];
  notifications: NotificationItem[];
  supportUnreadCount: number;
  crashHistory: CrashRoundHistory[];
  settings: PlatformSettings;
}

export async function loadFullUserSnapshot(userId: string): Promise<FullUserSnapshot | null> {
  const [userSnap, txSnap, reqSnap, notifSnap, supSnap, settings, crashHistory] = await Promise.all([
    get(ref(rtdb, `users/${userId}`)),
    get(ref(rtdb, `transactions/${userId}`)),
    get(ref(rtdb, 'paymentRequests')),
    get(ref(rtdb, `notifications/${userId}`)),
    get(ref(rtdb, `supportMessages/${userId}`)),
    getSettingsRtdb(),
    getCrashHistoryRtdb()
  ]);

  if (!userSnap.exists()) return null;
  const u = userSnap.val() as RtdbUserRecord;

  const transactions: TransactionRecord[] = txSnap.exists()
    ? sortByCreatedDesc(Object.values(txSnap.val() as Record<string, RtdbTransactionRecord>)).slice(0, 120)
    : [];

  const allReqs: RtdbPaymentRequest[] = reqSnap.exists()
    ? Object.values(reqSnap.val() as Record<string, RtdbPaymentRequest>)
    : [];
  const paymentRequests: PaymentRequest[] = sortByCreatedDesc(
    allReqs.filter((r) => r.userId === userId)
  ).slice(0, 100);

  const notifications: NotificationItem[] = notifSnap.exists()
    ? sortByCreatedDesc(Object.values(notifSnap.val() as Record<string, RtdbNotificationRecord>)).slice(0, 100)
    : [];

  let supportUnreadCount = 0;
  if (supSnap.exists()) {
    const msgs = Object.values(supSnap.val() as Record<string, SupportMessage>);
    supportUnreadCount = msgs.filter((m) => m.sender !== 'user' && !m.readByUser).length;
  }

  return {
    user: sanitizeProfile(u),
    balance: Math.max(0, Number(u.balance) || 0),
    favorites: Array.isArray(u.favorites) ? u.favorites : ['apple', 'crash'],
    paymentRequests,
    transactions,
    notifications,
    supportUnreadCount,
    crashHistory,
    settings
  };
}

export function subscribeUserLiveRtdb(userId: string, onChange: () => void): Unsubscribe {
  const unsubs = [
    onValue(ref(rtdb, `users/${userId}`), onChange),
    onValue(ref(rtdb, `notifications/${userId}`), onChange),
    onValue(ref(rtdb, `supportMessages/${userId}`), onChange),
    onValue(ref(rtdb, `transactions/${userId}`), onChange),
    onValue(ref(rtdb, 'paymentRequests'), onChange),
    onValue(ref(rtdb, 'settings'), onChange)
  ];
  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function pushNotificationRtdb(
  userId: string,
  title: string,
  body: string,
  type: NotificationItem['type'] = 'wallet'
): Promise<RtdbNotificationRecord> {
  const id = makeId('notif');
  const item: RtdbNotificationRecord = {
    id,
    title,
    body,
    timeLabel: nowTimeArabic(),
    dateGroup: 'اليوم',
    read: false,
    type,
    createdAt: nowIso()
  };
  await set(ref(rtdb, `notifications/${userId}/${id}`), item);
  return item;
}

export async function registerOneClickRtdb(
  currency: string,
  promoCode?: string
): Promise<{ id: string; password: string; snapshot: FullUserSnapshot }> {
  const safeCurrency = ['EGP', 'USD', 'SAR'].includes(currency.toUpperCase())
    ? currency.toUpperCase()
    : 'EGP';
  const settings = await getSettingsRtdb();

  let newId = generateNumericId();
  for (let i = 0; i < 6; i++) {
    const existing = await get(ref(rtdb, `users/${newId}`));
    if (!existing.exists()) break;
    newId = generateNumericId();
  }

  const password = generateStrongPassword(12);
  const passwordHash = await hashPasswordClient(password);
  const now = nowIso();

  const record: RtdbUserRecord = {
    id: newId,
    name: 'لاعب',
    middleName: '',
    lastName: '',
    email: `${newId}@xbet.local`,
    currency: safeCurrency,
    city: 'القاهرة',
    avatarId: 0,
    vipLevel: 'VIP 1',
    passwordHash,
    balance: 0,
    status: 'active',
    favorites: ['apple', 'crash'],
    createdAt: now,
    lastLoginAt: now
  };

  await set(ref(rtdb, `users/${newId}`), record);
  await pushNotificationRtdb(
    newId,
    'مرحباً بك في xBet',
    promoCode?.trim()
      ? `تم إنشاء حسابك بنجاح وتفعيل البروموكود. قم بإيداع ${settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`
      : `تم إنشاء حسابك بنجاح برصيد 0 ج.م. قم بإيداع ${settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`,
    'welcome'
  );

  const snapshot = await loadFullUserSnapshot(newId);
  if (!snapshot) throw new Error('تعذر تحميل بيانات الحساب الجديد');
  return { id: newId, password, snapshot };
}

export async function registerEmailRtdb(
  emailRaw: string,
  password: string
): Promise<{ id: string; password: string; snapshot: FullUserSnapshot }> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('أدخل بريداً إلكترونياً صحيحاً');
  }
  if (password.length < 4) {
    throw new Error('كلمة المرور يجب ألا تقل عن 4 أحرف');
  }

  const usersSnap = await get(ref(rtdb, 'users'));
  if (usersSnap.exists()) {
    const allUsers = Object.values(usersSnap.val() as Record<string, RtdbUserRecord>);
    if (allUsers.some((u) => (u.email || '').toLowerCase() === email)) {
      throw new Error('هذا البريد الإلكتروني مسجل بالفعل');
    }
  }

  const settings = await getSettingsRtdb();
  let newId = generateNumericId();
  for (let i = 0; i < 6; i++) {
    const existing = await get(ref(rtdb, `users/${newId}`));
    if (!existing.exists()) break;
    newId = generateNumericId();
  }

  const passwordHash = await hashPasswordClient(password);
  const now = nowIso();
  const displayName = email.split('@')[0].slice(0, 20) || 'لاعب';

  const record: RtdbUserRecord = {
    id: newId,
    name: displayName,
    middleName: '',
    lastName: '',
    email,
    currency: 'EGP',
    city: 'القاهرة',
    avatarId: 0,
    vipLevel: 'VIP 1',
    passwordHash,
    balance: 0,
    status: 'active',
    favorites: ['apple', 'crash'],
    createdAt: now,
    lastLoginAt: now
  };

  await set(ref(rtdb, `users/${newId}`), record);
  await pushNotificationRtdb(
    newId,
    'مرحباً بك في xBet',
    `تم تسجيل حسابك بنجاح برصيد 0 ج.م. قم بإيداع ${settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`,
    'welcome'
  );

  const snapshot = await loadFullUserSnapshot(newId);
  if (!snapshot) throw new Error('تعذر تحميل بيانات الحساب الجديد');
  return { id: newId, password, snapshot };
}

export async function loginRtdb(
  identifierRaw: string,
  password: string
): Promise<{ userId: string; snapshot: FullUserSnapshot }> {
  const identifier = identifierRaw.trim();
  if (!identifier || !password) {
    throw new Error('يرجى إدخال بيانات الدخول كاملة');
  }

  let matched: RtdbUserRecord | null = null;
  if (!identifier.includes('@') && !/[.#$[\]/]/.test(identifier)) {
    const directSnap = await get(ref(rtdb, `users/${identifier}`));
    if (directSnap.exists()) {
      matched = directSnap.val() as RtdbUserRecord;
    }
  }
  if (!matched) {
    const usersSnap = await get(ref(rtdb, 'users'));
    if (usersSnap.exists()) {
      const lower = identifier.toLowerCase();
      matched =
        Object.values(usersSnap.val() as Record<string, RtdbUserRecord>).find(
          (u) => (u.email || '').toLowerCase() === lower || u.id === identifier
        ) || null;
    }
  }

  if (!matched) {
    throw new Error('المعرّف أو كلمة المرور غير صحيحة');
  }
  const ok = await verifyPasswordClient(password, matched.passwordHash);
  if (!ok) {
    throw new Error('المعرّف أو كلمة المرور غير صحيحة');
  }

  const patch: Record<string, unknown> = { lastLoginAt: nowIso() };
  if (needsPasswordRehash(matched.passwordHash)) {
    patch.passwordHash = await hashPasswordClient(password);
  }
  await update(ref(rtdb, `users/${matched.id}`), patch);
  const snapshot = await loadFullUserSnapshot(matched.id);
  if (!snapshot) throw new Error('تعذر تحميل بيانات الحساب');
  return { userId: matched.id, snapshot };
}

const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export async function createUserSessionRtdb(userId: string): Promise<string> {
  const token = randomTokenHex(32);
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await set(ref(rtdb, `userSessions/${tokenHash}`), {
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString()
  });
  return token;
}

export async function resolveUserSessionRtdb(token: string): Promise<string | null> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = await sha256Hex(token);
  const snap = await get(ref(rtdb, `userSessions/${tokenHash}`));
  if (!snap.exists()) return null;
  const data = snap.val() as { userId?: string; expiresAt?: string };
  if (!data?.userId) return null;
  if (data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
    await remove(ref(rtdb, `userSessions/${tokenHash}`)).catch(() => undefined);
    return null;
  }
  return String(data.userId);
}

export async function revokeUserSessionRtdb(token: string): Promise<void> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const tokenHash = await sha256Hex(token);
  await remove(ref(rtdb, `userSessions/${tokenHash}`)).catch(() => undefined);
}

export async function updateProfileRtdb(userId: string, patch: Partial<UserProfile>): Promise<void> {
  const safePatch: Record<string, unknown> = {};
  if (typeof patch.name === 'string') safePatch.name = patch.name.trim().slice(0, 60) || 'لاعب';
  if (typeof patch.middleName === 'string') safePatch.middleName = patch.middleName.trim().slice(0, 60);
  if (typeof patch.lastName === 'string') safePatch.lastName = patch.lastName.trim().slice(0, 60);
  if (typeof patch.city === 'string') safePatch.city = patch.city.trim().slice(0, 60) || 'القاهرة';
  if (typeof patch.avatarId === 'number') safePatch.avatarId = patch.avatarId;
  if (typeof patch.avatarDataUrl === 'string' && patch.avatarDataUrl.startsWith('data:image/')) {
    safePatch.avatarDataUrl = patch.avatarDataUrl.slice(0, 400_000);
  }
  await update(ref(rtdb, `users/${userId}`), safePatch);
}

export async function updatePasswordRtdb(userId: string, newPassword: string): Promise<void> {
  const passwordHash = await hashPasswordClient(newPassword);
  await update(ref(rtdb, `users/${userId}`), { passwordHash });
}

export async function saveFavoritesRtdb(userId: string, favorites: string[]): Promise<void> {
  await set(ref(rtdb, `users/${userId}/favorites`), favorites);
}

export async function markAllNotificationsReadRtdb(userId: string): Promise<void> {
  const snap = await get(ref(rtdb, `notifications/${userId}`));
  if (!snap.exists()) return;
  const updates: Record<string, boolean> = {};
  for (const id of Object.keys(snap.val() as Record<string, unknown>)) {
    updates[`notifications/${userId}/${id}/read`] = true;
  }
  await update(ref(rtdb), updates);
}

export async function markNotificationReadRtdb(userId: string, notifId: string): Promise<void> {
  await update(ref(rtdb, `notifications/${userId}/${notifId}`), { read: true });
}

export async function adjustBalanceGameRtdb(
  userId: string,
  delta: number,
  tx: Omit<TransactionRecord, 'id' | 'createdAt'>
): Promise<{ balance: number; tx: TransactionRecord }> {
  const snap = await get(ref(rtdb, `users/${userId}`));
  if (!snap.exists()) throw new Error('الحساب غير موجود');
  const u = snap.val() as RtdbUserRecord;
  if (delta < 0 && u.status === 'banned') {
    throw new Error('حسابك محظور حالياً — يجب عمل طلب إيداع جديد وموافقة الإدارة قبل اللعب');
  }
  const current = Number(u.balance) || 0;
  const next = Number((current + delta).toFixed(2));
  if (next < 0) throw new Error('الرصيد غير كافٍ');

  const txId = makeId('tx');
  const txRecord: RtdbTransactionRecord = {
    ...stripUndefined(tx as unknown as Record<string, unknown>),
    id: txId,
    type: tx.type,
    title: tx.title,
    amount: Math.abs(Number(tx.amount)),
    createdAt: nowTimeArabic(),
    createdAtIso: nowIso(),
    status: tx.status || 'completed'
  };

  await update(ref(rtdb, `users/${userId}`), { balance: next });
  await set(ref(rtdb, `transactions/${userId}/${txId}`), txRecord);

  return { balance: next, tx: txRecord };
}

export async function submitDepositRtdb(
  userId: string,
  methodId: PaymentMethodId,
  methodName: string,
  amount: number,
  walletRef: string,
  receiptDataUrl?: string
): Promise<RtdbPaymentRequest> {
  const [userSnap, settings] = await Promise.all([
    get(ref(rtdb, `users/${userId}`)),
    getSettingsRtdb()
  ]);
  if (!userSnap.exists()) throw new Error('الحساب غير موجود');
  const u = userSnap.val() as RtdbUserRecord;

  const cleanAmt = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(cleanAmt) || cleanAmt < settings.minDeposit) {
    throw new Error(`الحد الأدنى للإيداع ${settings.minDeposit} ج.م`);
  }

  const reqId = makeId('dep');
  const txId = makeId('tx');
  const now = nowIso();
  const timeLabel = nowTimeArabic();

  const requestRecord: RtdbPaymentRequest = {
    id: reqId,
    userId,
    userName: u.name || 'لاعب',
    kind: 'deposit',
    methodId,
    methodName: methodName || METHOD_AR[methodId] || methodId,
    amount: cleanAmt,
    walletRef: walletRef || 'غير محدد',
    ...(receiptDataUrl && receiptDataUrl.startsWith('data:image/') ? { receiptDataUrl } : {}),
    status: 'pending',
    createdAt: now
  };

  const txRecord: RtdbTransactionRecord = {
    id: txId,
    type: 'deposit',
    title: `طلب إيداع (${requestRecord.methodName}) — قيد المراجعة`,
    amount: cleanAmt,
    status: 'pending',
    method: requestRecord.methodName,
    requestId: reqId,
    createdAt: timeLabel,
    createdAtIso: now
  };

  await set(ref(rtdb, `paymentRequests/${reqId}`), requestRecord);
  await set(ref(rtdb, `transactions/${userId}/${txId}`), txRecord);
  await pushNotificationRtdb(
    userId,
    'قيد المراجعة — طلب إيداع',
    `تم تسجيل طلب إيداع بقيمة ${cleanAmt.toLocaleString('en-US')} ج.م عبر ${requestRecord.methodName} وهو الآن قيد المراجعة. لا يُضاف المبلغ إلا بعد موافقة الإدارة، وسيصلك إشعار «تم شحن الرصيد» فور القبول.`,
    'wallet'
  );
  return requestRecord;
}

export async function submitWithdrawRtdb(
  userId: string,
  methodId: PaymentMethodId,
  methodName: string,
  amount: number,
  walletRef: string
): Promise<RtdbPaymentRequest> {
  const [userSnap, settings, reqSnap] = await Promise.all([
    get(ref(rtdb, `users/${userId}`)),
    getSettingsRtdb(),
    get(ref(rtdb, 'paymentRequests'))
  ]);
  if (!userSnap.exists()) throw new Error('الحساب غير موجود');
  const u = userSnap.val() as RtdbUserRecord;
  if (u.status === 'banned') {
    throw new Error('حسابك محظور حالياً — لا يمكنك السحب إلا بعد عمل طلب إيداع جديد وموافقة الإدارة');
  }

  const allReqs = reqSnap.exists()
    ? Object.values(reqSnap.val() as Record<string, RtdbPaymentRequest>)
    : [];
  const hasCompletedDeposit = allReqs.some(
    (r) => r.userId === userId && r.kind === 'deposit' && r.status === 'completed'
  );
  if (!hasCompletedDeposit) {
    throw new Error('يجب إتمام أول إيداع مقبول قبل تفعيل السحب');
  }

  const cleanAmt = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(cleanAmt) || cleanAmt < settings.minWithdraw) {
    throw new Error(`الحد الأدنى للسحب ${settings.minWithdraw} ج.م`);
  }
  const curBal = Number(u.balance) || 0;
  if (cleanAmt > curBal) {
    throw new Error('الرصيد المتاح غير كافٍ');
  }

  const reqId = makeId('wd');
  const txId = makeId('tx');
  const now = nowIso();
  const timeLabel = nowTimeArabic();
  const nextBal = Number((curBal - cleanAmt).toFixed(2));

  const requestRecord: RtdbPaymentRequest = {
    id: reqId,
    userId,
    userName: u.name || 'لاعب',
    kind: 'withdraw',
    methodId,
    methodName: methodName || METHOD_AR[methodId] || methodId,
    amount: cleanAmt,
    walletRef: walletRef || 'غير محدد',
    status: 'pending',
    createdAt: now
  };

  const txRecord: RtdbTransactionRecord = {
    id: txId,
    type: 'withdraw',
    title: `طلب سحب (${requestRecord.methodName}) — قيد المراجعة`,
    amount: cleanAmt,
    status: 'pending',
    method: requestRecord.methodName,
    requestId: reqId,
    createdAt: timeLabel,
    createdAtIso: now
  };

  await update(ref(rtdb, `users/${userId}`), { balance: nextBal });
  await set(ref(rtdb, `paymentRequests/${reqId}`), requestRecord);
  await set(ref(rtdb, `transactions/${userId}/${txId}`), txRecord);
  await pushNotificationRtdb(
    userId,
    'قيد المراجعة — طلب سحب',
    `تم تسجيل طلب سحب بقيمة ${cleanAmt.toLocaleString('en-US')} ج.م عبر ${requestRecord.methodName} وهو الآن قيد المراجعة. عند القبول يتم التحويل، وعند الرفض يُرجع المبلغ لحسابك تلقائياً.`,
    'wallet'
  );
  return requestRecord;
}

// ---------- Support Chat (Live Per-User Firebase Thread + Instant AI / Smart Reply) ----------
export async function loadSupportThreadRtdb(
  userId: string,
  markRead = true
): Promise<{ thread: SupportThread; messages: SupportMessage[] }> {
  const [threadSnap, msgsSnap] = await Promise.all([
    get(ref(rtdb, `supportThreads/${userId}`)),
    get(ref(rtdb, `supportMessages/${userId}`))
  ]);

  const messages: SupportMessage[] = msgsSnap.exists()
    ? Object.values(msgsSnap.val() as Record<string, SupportMessage>).sort((a, b) =>
        a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
      )
    : [];

  if (markRead && messages.some((m) => m.sender !== 'user' && !m.readByUser)) {
    const updates: Record<string, boolean> = {};
    messages.forEach((m) => {
      if (m.sender !== 'user' && !m.readByUser) {
        updates[`supportMessages/${userId}/${m.id}/readByUser`] = true;
      }
    });
    await update(ref(rtdb), updates);
    messages.forEach((m) => {
      if (m.sender !== 'user') m.readByUser = true;
    });
  }

  const thread: SupportThread = threadSnap.exists()
    ? (threadSnap.val() as SupportThread)
    : {
        userId,
        aiPaused: false,
        updatedAt: nowIso(),
        lastMessageText: '',
        lastSender: 'user'
      };

  return { thread, messages };
}

export function subscribeSupportMessagesRtdb(
  userId: string,
  onChange: () => void
): Unsubscribe {
  const u1 = onValue(ref(rtdb, `supportMessages/${userId}`), onChange);
  const u2 = onValue(ref(rtdb, `supportThreads/${userId}`), onChange);
  return () => {
    u1();
    u2();
  };
}

export function buildSmartSupportReply(
  question: string,
  settings: PlatformSettings,
  user?: { id?: string; name?: string; balance?: number; status?: string } | null
): string {
  const q = question.trim().toLowerCase();
  const wallets = Object.entries(settings.walletNumbers || {})
    .map(([id, num]) => `• ${METHOD_AR[id] || id}: ${num}`)
    .join('\n');

  if (q.includes('حظر') || q.includes('محظور') || q.includes('اتحظر') || q.includes('فك')) {
    return (
      `بخصوص حالة الحساب${user?.id ? ` (${user.id})` : ''}:\n` +
      (user?.status === 'banned'
        ? `حسابك محظور حالياً ولا يمكنك اللعب أو السحب إلا بعد عمل طلب إيداع جديد (الحد الأدنى ${settings.minDeposit} ج.م) وموافقة الإدارة عليه من الداشبورد، ثم يتم فك الحظر.`
        : `إذا تم حظر أي حساب، يلزم عمل طلب إيداع جديد وموافقة الإدارة عليه ليُتاح فك الحظر واستكمال اللعب والسحب.`)
    );
  }

  if (
    q.includes('ايداع') ||
    q.includes('إيداع') ||
    q.includes('شحن') ||
    q.includes('رقم') ||
    q.includes('فودافون') ||
    q.includes('محفظ') ||
    q.includes('اورنج') ||
    q.includes('أورنج') ||
    q.includes('اتصالات') ||
    q.includes('رصيد') ||
    q.includes('وي باي') ||
    q.includes('اكسس')
  ) {
    return (
      `طريقة الإيداع وشحن الرصيد:\n` +
      `1. افتح صفحة «إيداع» واختر الوسيلة المناسبة.\n` +
      `2. الحد الأدنى للإيداع: ${settings.minDeposit} ج.م.\n` +
      `أرقام التحويل الحالية:\n${wallets}\n` +
      `3. ارفع صورة إيصال التحويل واضغط تأكيد.\n` +
      `سيظهر لك الطلب «قيد المراجعة»، وبمجرد موافقة الإدارة يصلك إشعار «تم شحن الرصيد» فوراً.`
    );
  }

  if (q.includes('سحب') || q.includes('اسحب') || q.includes('أرباح') || q.includes('ارباح') || q.includes('فلوس')) {
    return (
      `طريقة السحب:\n` +
      `• الحد الأدنى للسحب: ${settings.minWithdraw} ج.م.\n` +
      `• يجب وجود إيداع مقبول واحد على الأقل قبل السحب.\n` +
      `• عند إرسال طلب السحب يصبح «قيد المراجعة» حتى توافق عليه الإدارة من الداشبورد. عند القبول يتم التحويل، وعند الرفض يرجع المبلغ لرصيدك تلقائياً.`
    );
  }

  if (q.includes('تسجيل') || q.includes('حساب جديد') || q.includes('بنقرة')) {
    return (
      `يمكنك إنشاء حساب جديد بسهولة من شاشة الدخول:\n` +
      `• «بنقرة واحدة»: يصلك ID وكلمة مرور فورية لحفظها.\n` +
      `• «عبر البريد الإلكتروني»: اختر بريدك وكلمة المرور الخاصة بك.\n` +
      `الرصيد الابتدائي لأي حساب جديد هو 0 ج.م، وأقل إيداع ${settings.minDeposit} ج.م.`
    );
  }

  if (q.includes('مراجع') || q.includes('متأخر') || q.includes('وصل') || q.includes('لم يصل')) {
    return (
      `جميع طلبات الإيداع والسحب تمر على مراجعة الإدارة يدوياً من لوحة التحكم:\n` +
      `• لا يُضاف مبلغ الإيداع إلا بعد موافقة الإدارة ويصلك إشعار «تم شحن الرصيد».\n` +
      `• اكتب لنا مبلغ الطلب ورقم المحفظة وسيرد عليك مسؤول الدعم هنا مباشرة داخل نفس المحادثة!`
    );
  }

  if (q.includes('تفاح') || q.includes('apple') || q.includes('crash') || q.includes('طيار') || q.includes('لعب')) {
    return (
      `الألعاب المتاحة على المنصة مثل Apple Of Fortune و Crash جاهزة للعب فور وجود رصيد (${settings.minDeposit} ج.م حد أدنى للإيداع).\n` +
      `هل تواجه مشكلة معينة داخل لعبة؟ اكتب اسم اللعبة وسنساعدك فوراً.`
    );
  }

  return (
    `أهلاً بك في الدعم الفني${user?.name ? ` يا ${user.name}` : ''}! 🎧\n` +
    `تم استلام رسالتك وحفظها في محادثتك الخاصة${user?.id ? ` (${user.id})` : ''}. ` +
    `يمكنني مساعدتك فوراً في:\n` +
    `• الإيداع وأرقام التحويل (الحد الأدنى ${settings.minDeposit} ج.م)\n` +
    `• السحب وحالة المراجعة (الحد الأدنى ${settings.minWithdraw} ج.م)\n` +
    `• فك الحظر وتفاصيل حسابك\n` +
    `كما تم توصيل رسالتك إلى فريق الإدارة للرد عليك مباشرة في هذا الشات.`
  );
}

export async function generateAiOrSmartReply(
  text: string,
  history: { role: 'user' | 'ai'; text: string }[],
  settings: PlatformSettings,
  userProfile?: { id?: string; name?: string; balance?: number; status?: string } | null
): Promise<string> {
  // Try real server-side Gemini AI when running with Node backend; smoothly fall back to live smart Arabic reply on static hosts
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/support/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, history }),
      signal: controller.signal
    });
    window.clearTimeout(timeout);
    if (res.ok) {
      const data = (await res.json()) as { reply?: { text?: string } | null };
      if (data?.reply?.text) {
        return data.reply.text;
      }
    }
  } catch {
    // Fallback cleanly to instant smart Arabic reply
  }
  return buildSmartSupportReply(text, settings, userProfile);
}

export async function sendSupportUserMessageRtdb(
  userId: string,
  text: string,
  history: { role: 'user' | 'ai'; text: string }[],
  userProfile?: { id?: string; name?: string; balance?: number; status?: string } | null
): Promise<{
  thread: SupportThread;
  messages: SupportMessage[];
}> {
  const cleanText = text.trim().slice(0, 1000);
  if (!cleanText) throw new Error('اكتب رسالتك أولاً');

  const [threadSnap, settings] = await Promise.all([
    get(ref(rtdb, `supportThreads/${userId}`)),
    getSettingsRtdb()
  ]);

  const existingThread: SupportThread = threadSnap.exists()
    ? (threadSnap.val() as SupportThread)
    : {
        userId,
        aiPaused: false,
        updatedAt: nowIso(),
        lastMessageText: '',
        lastSender: 'user'
      };

  const userMsgId = makeId('sup');
  const userMsg: SupportMessage = {
    id: userMsgId,
    userId,
    sender: 'user',
    text: cleanText,
    createdAt: nowIso(),
    timeLabel: nowTimeArabic(),
    readByUser: true,
    readByAdmin: false
  };

  await set(ref(rtdb, `supportMessages/${userId}/${userMsgId}`), userMsg);

  let updatedThread: SupportThread = {
    ...existingThread,
    userId,
    updatedAt: userMsg.createdAt,
    lastMessageText: cleanText.slice(0, 140),
    lastSender: 'user'
  };
  await set(ref(rtdb, `supportThreads/${userId}`), updatedThread);

  if (!existingThread.aiPaused) {
    const replyText = await generateAiOrSmartReply(cleanText, history, settings, userProfile);
    const aiMsgId = makeId('sup');
    const aiMsg: SupportMessage = {
      id: aiMsgId,
      userId,
      sender: 'ai',
      text: replyText,
      createdAt: nowIso(),
      timeLabel: nowTimeArabic(),
      readByUser: true,
      readByAdmin: true
    };
    await set(ref(rtdb, `supportMessages/${userId}/${aiMsgId}`), aiMsg);
    updatedThread = {
      ...updatedThread,
      updatedAt: aiMsg.createdAt,
      lastMessageText: replyText.slice(0, 140),
      lastSender: 'ai'
    };
    await set(ref(rtdb, `supportThreads/${userId}`), updatedThread);
  }

  return loadSupportThreadRtdb(userId, true);
}
