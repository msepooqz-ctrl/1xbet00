import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

type PaymentMethodId = 'vodafone' | 'etisalat' | 'orange' | 'wepay' | 'axis';
type RequestStatus = 'pending' | 'completed' | 'rejected';

interface UserRecord {
  id: string;
  name: string;
  middleName?: string;
  lastName?: string;
  email: string;
  currency: string;
  city: string;
  avatarId: number;
  avatarDataUrl?: string;
  vipLevel: string;
  passwordHash: string;
  balance: number;
  status: 'active' | 'banned';
  favorites: string[];
  createdAt: string;
  lastLoginAt: string;
  tokenVersion: number;
}

interface TransactionRecord {
  id: string;
  userId: string;
  type: 'deposit' | 'withdraw' | 'bet' | 'win' | 'admin';
  title: string;
  amount: number;
  status: RequestStatus;
  method?: string;
  game?: string;
  isCredit?: boolean;
  requestId?: string;
  createdAt: string;
}

interface PaymentRequestRecord {
  id: string;
  userId: string;
  userName: string;
  kind: 'deposit' | 'withdraw';
  methodId: PaymentMethodId;
  methodName: string;
  amount: number;
  walletRef: string;
  receiptDataUrl?: string;
  status: RequestStatus;
  adminNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  body: string;
  timeLabel: string;
  dateGroup: string;
  read: boolean;
  type: 'welcome' | 'wallet' | 'game' | 'security';
}

interface CrashRoundRecord {
  id: number;
  crashPoint: number;
  betAmount?: number;
  cashedOutAt?: number;
  profit?: number;
  timeLabel: string;
}

interface AuditLogRecord {
  id: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

interface PlatformSettings {
  walletNumbers: Record<PaymentMethodId, string>;
  minDeposit: number;
  minWithdraw: number;
  maintenanceMode: boolean;
  announcementText: string;
}

interface SupportMessageRecord {
  id: string;
  userId: string;
  sender: 'user' | 'ai' | 'admin';
  text: string;
  createdAt: string;
  timeLabel: string;
  readByUser: boolean;
  readByAdmin: boolean;
}

interface SupportThreadRecord {
  userId: string;
  aiPaused: boolean;
  updatedAt: string;
  lastMessageText: string;
  lastSender: 'user' | 'ai' | 'admin';
}

interface StoreData {
  adminPasswordHash: string | null;
  users: Record<string, UserRecord>;
  paymentRequests: PaymentRequestRecord[];
  transactions: TransactionRecord[];
  notifications: NotificationRecord[];
  crashHistory: CrashRoundRecord[];
  auditLogs: AuditLogRecord[];
  supportThreads: Record<string, SupportThreadRecord>;
  supportMessages: SupportMessageRecord[];
  settings: PlatformSettings;
}

const VALID_METHODS: Record<PaymentMethodId, { name: string; maxAmount: number }> = {
  vodafone: { name: 'فودافون كاش', maxAmount: 50000 },
  etisalat: { name: 'اتصالات كاش', maxAmount: 30000 },
  orange: { name: 'أورنج كاش', maxAmount: 30000 },
  wepay: { name: 'وي باي', maxAmount: 25000 },
  axis: { name: 'اكسس', maxAmount: 50000 }
};

const VALID_CURRENCIES = new Set(['EGP', 'USD', 'SAR', 'AED', 'EUR']);
const VALID_VIP = new Set(['VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5', 'VIP MAX']);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.enc.json');
const KEY_PATH = path.join(DATA_DIR, '.host.key');
const TOKEN_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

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

function nowTimeArabic(): string {
  return new Date().toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function generateNumericId(): string {
  const n = crypto.randomInt(1000000000, 9999999999);
  return String(n);
}

function generatePassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

function getEncryptionKey(): Buffer {
  const envKey = process.env.STORE_ENCRYPTION_KEY?.trim();
  if (envKey) {
    return crypto.scryptSync(envKey, 'xbet-store-kdf-v1', 32);
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_PATH)) {
    const raw = fs.readFileSync(KEY_PATH, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

const STORE_KEY = getEncryptionKey();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function safeEqualString(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanAmount(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num <= 0 || num > 10000000) return null;
  return Math.round(num * 100) / 100;
}

function cleanReceiptUrl(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val) return undefined;
  if (val.length > 2_000_000) return undefined;
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)) return undefined;
  return val;
}

function cleanAvatarUrl(val: unknown): string | undefined {
  if (typeof val !== 'string' || !val) return undefined;
  if (val.length > 400_000) return undefined;
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val)) return undefined;
  return val;
}

function createEmptyStore(): StoreData {
  return {
    adminPasswordHash: null,
    users: {},
    paymentRequests: [],
    transactions: [],
    notifications: [],
    crashHistory: [
      { id: 1042, crashPoint: 2.34, timeLabel: '7:41 م' },
      { id: 1041, crashPoint: 1.18, timeLabel: '7:40 م' },
      { id: 1040, crashPoint: 5.82, timeLabel: '7:39 م' },
      { id: 1039, crashPoint: 1.67, timeLabel: '7:38 م' },
      { id: 1038, crashPoint: 11.45, timeLabel: '7:37 م' }
    ],
    auditLogs: [],
    supportThreads: {},
    supportMessages: [],
    settings: {
      ...DEFAULT_SETTINGS,
      walletNumbers: { ...DEFAULT_SETTINGS.walletNumbers }
    }
  };
}

function loadStore(): StoreData {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    const empty = createEmptyStore();
    saveStore(empty);
    return empty;
  }
  try {
    const envelope = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as {
      v?: number;
      iv?: string;
      tag?: string;
      data?: string;
    };
    if (envelope.v === 1 && envelope.iv && envelope.tag && envelope.data) {
      const iv = Buffer.from(envelope.iv, 'base64');
      const tag = Buffer.from(envelope.tag, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', STORE_KEY, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(envelope.data, 'base64')),
        decipher.final()
      ]);
      const parsed = JSON.parse(decrypted.toString('utf8')) as Partial<StoreData>;
      return {
        ...createEmptyStore(),
        ...parsed,
        supportThreads: parsed.supportThreads && typeof parsed.supportThreads === 'object' ? parsed.supportThreads : {},
        supportMessages: Array.isArray(parsed.supportMessages) ? parsed.supportMessages : [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
          walletNumbers: {
            ...DEFAULT_SETTINGS.walletNumbers,
            ...(parsed.settings?.walletNumbers ?? {})
          }
        }
      };
    }
  } catch (err) {
    console.error('[store] Failed to decrypt store, starting fresh backup:', err instanceof Error ? err.message : 'error');
    try {
      fs.renameSync(STORE_PATH, `${STORE_PATH}.bak.${Date.now()}`);
    } catch {
      // Ignore rename error
    }
  }
  const fresh = createEmptyStore();
  saveStore(fresh);
  return fresh;
}

function saveStore(data: StoreData): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', STORE_KEY, iv);
  const payload = Buffer.from(JSON.stringify(data), 'utf8');
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64')
  });
  const tmpPath = `${STORE_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, envelope, { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: StoreData = loadStore();

function addAudit(action: string, target: string, detail: string): void {
  store.auditLogs.unshift({
    id: makeId('aud'),
    action,
    target,
    detail,
    createdAt: nowIso()
  });
  if (store.auditLogs.length > 200) {
    store.auditLogs = store.auditLogs.slice(0, 200);
  }
}

interface TokenPayload {
  role: 'user' | 'admin';
  sub: string;
  tv: number;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds: number): string {
  const full: TokenPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  if (!safeEqualString(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || (parsed.role !== 'user' && parsed.role !== 'admin')) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function sanitizeUser(u: UserRecord) {
  return {
    id: u.id,
    name: u.name,
    middleName: u.middleName ?? '',
    lastName: u.lastName ?? '',
    email: u.email,
    currency: u.currency,
    city: u.city,
    avatarId: u.avatarId,
    avatarDataUrl: u.avatarDataUrl,
    vipLevel: u.vipLevel,
    balance: u.balance,
    status: u.status,
    favorites: u.favorites,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt
  };
}

function getUserPayload(u: UserRecord) {
  const paymentRequests = store.paymentRequests
    .filter((r) => r.userId === u.id)
    .slice(0, 60)
    .map(({ receiptDataUrl: _omit, ...rest }) => rest);
  const transactions = store.transactions
    .filter((t) => t.userId === u.id)
    .slice(0, 80);
  const notifications = store.notifications
    .filter((n) => n.userId === u.id)
    .slice(0, 60);
  const supportUnreadCount = store.supportMessages.filter(
    (m) => m.userId === u.id && m.sender === 'admin' && !m.readByUser
  ).length;
  return {
    user: sanitizeUser(u),
    paymentRequests,
    transactions,
    notifications,
    supportUnreadCount,
    crashHistory: store.crashHistory.slice(0, 25),
    settings: store.settings
  };
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
  }
  return cachedGeminiClient;
}

function ensureSupportThread(userId: string): SupportThreadRecord {
  const existing = store.supportThreads[userId];
  if (existing) return existing;
  const created: SupportThreadRecord = {
    userId,
    aiPaused: false,
    updatedAt: nowIso(),
    lastMessageText: '',
    lastSender: 'user'
  };
  store.supportThreads[userId] = created;
  return created;
}

async function generateSupportAiReply(
  user: UserRecord,
  history: SupportMessageRecord[]
): Promise<{ text?: string; error?: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      error: 'الرد التلقائي غير متاح حالياً لعدم ضبط مفتاح الخدمة على الخادم، وتم إرسال رسالتك لفريق الدعم.'
    };
  }

  const walletsSummary = Object.entries(store.settings.walletNumbers)
    .map(([k, v]) => `${VALID_METHODS[k as PaymentMethodId]?.name ?? k}: ${v}`)
    .join(' | ');

  const systemInstruction = [
    'أنت مساعد الدعم الفني الذكي لمنصة الألعاب الإلكترونية xBet.',
    'تحدث باللغة العربية الواضحة والودودة والمهذبة بأسلوب مختصر ومباشر (من جملتين إلى 5 جمل غالباً).',
    'أنت ترد على هذا المستخدم فقط حتى يتدخل أحد مسؤولي الدعم البشريين.',
    `بيانات حساب المستخدم الحالي: المعرف (ID) ${user.id} | الاسم: ${user.name} | الرصيد الحالي: ${user.balance} ج.م | الحالة: ${user.status === 'banned' ? 'محظور مؤقتاً' : 'نشط'}.`,
    `قواعد المنصة: أقل إيداع ${store.settings.minDeposit} ج.م وأقل سحب ${store.settings.minWithdraw} ج.م.`,
    `أرقام محافظ التحويل الرسمية: ${walletsSummary}.`,
    'آلية الإيداع: المستخدم يحوّل المبلغ ويرفع إثبات التحويل، ويتم إنشاء طلب إيداع بحالة "قيد المراجعة" ولا يُضاف الرصيد إلا بعد موافقة الإدارة. عند الموافقة يصله إشعار "تم شحن الرصيد"، وعند الرفض يصله إشعار "تم رفض الطلب".',
    'آلية السحب: يتطلب إتمام إيداع سابق على الأقل، ويكون بحالة "قيد المراجعة" ويُحجز المبلغ أثناء المراجعة؛ عند القبول يتم التأكيد، وعند الرفض يعود الرصيد تلقائياً لحسابه.',
    'الحسابات المحظورة: لا يمكن للمستخدم المحظور اللعب أو السحب إلا بعد تقديم طلب إيداع جديد وموافقة الإدارة وفك الحظر.',
    'مهم: لا تعد أبداً بإضافة رصيد أو فك حظر أو تنفيذ سحب بنفسك — أخبر المستخدم دائماً أن فريق الإدارة يراجع الطلبات وسيتم الرد عليه مباشرة عند الحاجة.'
  ].join('\n');

  const recent = history.slice(-10);
  const transcript = recent
    .map((m) => {
      const role = m.sender === 'user' ? 'المستخدم' : m.sender === 'admin' ? 'مسؤول الدعم البشري' : 'المساعد الذكي';
      return `${role}: ${m.text}`;
    })
    .join('\n');

  const prompt = `سجل المحادثة السابقة:\n${transcript}\n\nاكتب الرد المناسب للمستخدم على آخر رسالة له بالعربية فقط وبدون مقدمات أو أسماء أدوار:`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false
    });
    const text = (interaction.output_text || '').trim();
    if (!text) {
      return { error: 'تعذر توليد رد تلقائي حالياً، تم حفظ رسالتك وسيرد عليك فريق الدعم.' };
    }
    return { text: text.slice(0, 1500) };
  } catch (err) {
    console.error('[support-ai] Gemini error:', err instanceof Error ? err.message : err);
    return {
      error: 'تعذر الاتصال بالمساعد الذكي حالياً، تم حفظ رسالتك وسيرد عليك مسؤول الدعم قريباً.'
    };
  }
}

// Sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();

function createRateLimiter(bucket: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const prev = rateBuckets.get(key)?.filter((ts) => ts > cutoff) ?? [];
    if (prev.length >= maxRequests) {
      res.status(429).json({ error: 'تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار قليلاً' });
      return;
    }
    prev.push(now);
    rateBuckets.set(key, prev);
    next();
  };
}

setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [k, list] of rateBuckets.entries()) {
    const kept = list.filter((ts) => ts > cutoff);
    if (kept.length === 0) rateBuckets.delete(k);
    else rateBuckets.set(k, kept);
  }
}, 5 * 60 * 1000).unref();

interface AuthedRequest extends Request {
  user?: UserRecord;
}

function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'user') {
    res.status(401).json({ error: 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً' });
    return;
  }
  const user = store.users[payload.sub];
  if (!user || user.tokenVersion !== payload.tv) {
    res.status(401).json({ error: 'الحساب غير متاح، يرجى تسجيل الدخول مجدداً' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'غير مصرح بالدخول' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'صلاحية الإدارة مطلوبة' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers (no X-Frame-Options to remain compatible with preview iframe)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  // Strict CORS allowlist (never wildcard on authenticated routes)
  const allowedOrigins = (process.env.DASHBOARD_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '3mb' }));

  const authLimiter = createRateLimiter('auth', 25, 60_000);
  const apiLimiter = createRateLimiter('api', 120, 60_000);
  const payLimiter = createRateLimiter('pay', 15, 60_000);
  const supportLimiter = createRateLimiter('support', 25, 60_000);
  const adminLoginLimiter = createRateLimiter('admin_login', 12, 60_000);
  const adminApiLimiter = createRateLimiter('admin_api', 120, 60_000);

  // ---------- Public Settings ----------
  app.get('/api/public/settings', apiLimiter, (_req, res) => {
    res.json({ settings: store.settings });
  });

  // ---------- User Authentication ----------
  app.post('/api/auth/register-oneclick', authLimiter, (req, res) => {
    try {
      const currencyRaw = cleanStr(req.body?.currency, 10).toUpperCase();
      const currency = VALID_CURRENCIES.has(currencyRaw) ? currencyRaw : 'EGP';
      const promoCode = cleanStr(req.body?.promoCode, 40);

      let newId = generateNumericId();
      while (store.users[newId]) newId = generateNumericId();
      const password = generatePassword(12);
      const now = nowIso();

      const user: UserRecord = {
        id: newId,
        name: 'لاعب',
        email: `${newId}@xbet.local`,
        currency,
        city: 'القاهرة',
        avatarId: 0,
        vipLevel: 'VIP 1',
        passwordHash: hashPassword(password),
        balance: 0,
        status: 'active',
        favorites: ['apple', 'crash'],
        createdAt: now,
        lastLoginAt: now,
        tokenVersion: 1
      };

      store.users[newId] = user;
      store.notifications.unshift({
        id: makeId('notif'),
        userId: newId,
        title: 'مرحباً بك في xBet',
        body: promoCode
          ? `تم إنشاء حسابك بنجاح وتفعيل البروموكود. قم بإيداع ${store.settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`
          : `تم إنشاء حسابك بنجاح برصيد 0 ج.م. قم بإيداع ${store.settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`,
        timeLabel: nowTimeArabic(),
        dateGroup: 'اليوم',
        read: false,
        type: 'welcome'
      });
      saveStore(store);

      const token = signToken({ role: 'user', sub: newId, tv: user.tokenVersion }, 12 * 3600);
      res.status(201).json({ id: newId, password, token, ...getUserPayload(user) });
    } catch (err) {
      console.error('[auth/register-oneclick]', err instanceof Error ? err.message : 'error');
      res.status(500).json({ error: 'تعذر حفظ الحساب الجديد على الخادم، حاول مجدداً' });
    }
  });

  app.post('/api/auth/register-email', authLimiter, (req, res) => {
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const password = cleanStr(req.body?.password, 120);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'أدخل بريداً إلكترونياً صحيحاً' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 4 أحرف' });
      return;
    }
    const exists = Object.values(store.users).some((u) => u.email.toLowerCase() === email);
    if (exists) {
      res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل بالفعل' });
      return;
    }

    let newId = generateNumericId();
    while (store.users[newId]) newId = generateNumericId();
    const now = nowIso();

    const user: UserRecord = {
      id: newId,
      name: cleanStr(email.split('@')[0], 40) || 'لاعب',
      email,
      currency: 'EGP',
      city: 'القاهرة',
      avatarId: 0,
      vipLevel: 'VIP 1',
      passwordHash: hashPassword(password),
      balance: 0,
      status: 'active',
      favorites: ['apple', 'crash'],
      createdAt: now,
      lastLoginAt: now,
      tokenVersion: 1
    };

    store.users[newId] = user;
    store.notifications.unshift({
      id: makeId('notif'),
      userId: newId,
      title: 'مرحباً بك في xBet',
      body: `تم تسجيل حسابك بنجاح برصيد 0 ج.م. قم بإيداع ${store.settings.minDeposit} ج.م على الأقل لتبدأ اللعب!`,
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'welcome'
    });
    saveStore(store);

    const token = signToken({ role: 'user', sub: newId, tv: user.tokenVersion }, 12 * 3600);
    res.status(201).json({ id: newId, password, token, ...getUserPayload(user) });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const identifier = cleanStr(req.body?.identifier, 120);
    const password = cleanStr(req.body?.password, 120);
    if (!identifier || !password) {
      res.status(400).json({ error: 'يرجى إدخال بيانات الدخول كاملة' });
      return;
    }

    const user =
      store.users[identifier] ||
      Object.values(store.users).find((u) => u.email.toLowerCase() === identifier.toLowerCase());

    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'المعرّف أو كلمة المرور غير صحيحة' });
      return;
    }

    user.lastLoginAt = nowIso();
    saveStore(store);

    const token = signToken({ role: 'user', sub: user.id, tv: user.tokenVersion }, 12 * 3600);
    res.json({ token, ...getUserPayload(user) });
  });

  // ---------- Authenticated User Endpoints ----------
  app.get('/api/me', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    res.json(getUserPayload(req.user!));
  });

  app.patch('/api/me/profile', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    if (req.body?.name !== undefined) u.name = cleanStr(req.body.name, 60) || u.name;
    if (req.body?.middleName !== undefined) u.middleName = cleanStr(req.body.middleName, 60);
    if (req.body?.lastName !== undefined) u.lastName = cleanStr(req.body.lastName, 60);
    if (req.body?.city !== undefined) u.city = cleanStr(req.body.city, 60);
    if (req.body?.email !== undefined) {
      const email = cleanStr(req.body.email, 120).toLowerCase();
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) u.email = email;
    }
    if (req.body?.avatarId !== undefined) {
      const aid = Number(req.body.avatarId);
      if (Number.isInteger(aid) && aid >= 0 && aid <= 10) u.avatarId = aid;
    }
    if (req.body?.avatarDataUrl !== undefined) {
      const cleaned = cleanAvatarUrl(req.body.avatarDataUrl);
      if (cleaned) u.avatarDataUrl = cleaned;
    }
    saveStore(store);
    res.json({ user: sanitizeUser(u) });
  });

  app.patch('/api/me/password', authLimiter, requireUser, (req: AuthedRequest, res) => {
    const nextPassword = cleanStr(req.body?.password, 120);
    if (nextPassword.length < 4) {
      res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 4 أحرف' });
      return;
    }
    const u = req.user!;
    u.passwordHash = hashPassword(nextPassword);
    store.notifications.unshift({
      id: makeId('notif'),
      userId: u.id,
      title: 'تم تغيير كلمة المرور',
      body: 'تم تحديث كلمة المرور لحسابك بنجاح.',
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'security'
    });
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/me/favorites', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    if (Array.isArray(req.body?.favorites)) {
      u.favorites = req.body.favorites
        .filter((x: unknown): x is string => typeof x === 'string' && x.length <= 32)
        .slice(0, 30);
      saveStore(store);
    }
    res.json({ favorites: u.favorites });
  });

  app.post('/api/me/notifications/read', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    const id = cleanStr(req.body?.id, 80);
    for (const n of store.notifications) {
      if (n.userId === u.id && (!id || n.id === id)) {
        n.read = true;
      }
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.post('/api/me/crash-history', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const cp = Number(req.body?.crashPoint);
    if (!Number.isFinite(cp) || cp < 1 || cp > 1000) {
      res.status(400).json({ error: 'Invalid crash round' });
      return;
    }
    const nextId = (store.crashHistory[0]?.id ?? 1042) + 1;
    const betAmount = cleanAmount(req.body?.betAmount) ?? undefined;
    const cashedOutAt =
      Number.isFinite(Number(req.body?.cashedOutAt)) && Number(req.body?.cashedOutAt) >= 1
        ? Number(Number(req.body.cashedOutAt).toFixed(2))
        : undefined;
    const profit =
      typeof req.body?.profit === 'number' && Number.isFinite(req.body.profit)
        ? Number(req.body.profit.toFixed(2))
        : undefined;

    store.crashHistory.unshift({
      id: nextId,
      crashPoint: Number(cp.toFixed(2)),
      betAmount,
      cashedOutAt,
      profit,
      timeLabel: nowTimeArabic()
    });
    if (store.crashHistory.length > 30) store.crashHistory = store.crashHistory.slice(0, 30);
    saveStore(store);
    res.json({ crashHistory: store.crashHistory.slice(0, 25) });
  });

  // ---------- Payments (Deposit & Withdraw Queue) ----------
  app.post('/api/payments/deposit', payLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    const methodId = cleanStr(req.body?.methodId, 20) as PaymentMethodId;
    const method = VALID_METHODS[methodId];
    if (!method) {
      res.status(400).json({ error: 'وسيلة دفع غير صالحة' });
      return;
    }
    const amount = cleanAmount(req.body?.amount);
    if (amount === null || amount < store.settings.minDeposit || amount > method.maxAmount) {
      res.status(400).json({
        error: `المبلغ يجب أن يكون بين ${store.settings.minDeposit} و ${method.maxAmount} ج.م`
      });
      return;
    }
    const walletRef = cleanStr(req.body?.walletRef, 40) || 'غير محدد';
    const receiptDataUrl = cleanReceiptUrl(req.body?.receiptDataUrl);

    const depId = makeId('dep');
    const requestRecord: PaymentRequestRecord = {
      id: depId,
      userId: u.id,
      userName: u.name,
      kind: 'deposit',
      methodId,
      methodName: method.name,
      amount,
      walletRef,
      receiptDataUrl,
      status: 'pending',
      createdAt: nowIso()
    };

    store.paymentRequests.unshift(requestRecord);
    store.transactions.unshift({
      id: makeId('tx'),
      userId: u.id,
      requestId: depId,
      type: 'deposit',
      title: `طلب إيداع قيد المراجعة (${method.name})`,
      amount,
      status: 'pending',
      method: method.name,
      createdAt: nowTimeArabic()
    });
    store.notifications.unshift({
      id: makeId('notif'),
      userId: u.id,
      title: 'قيد المراجعة — طلب إيداع',
      body: `طلب الإيداع بقيمة ${amount} ج.م عبر ${method.name} قيد المراجعة حالياً. لن يُضاف الرصيد إلا بعد موافقة الإدارة، وسيصلك إشعار «تم شحن الرصيد» عند القبول.`,
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'wallet'
    });
    saveStore(store);
    res.status(201).json(getUserPayload(u));
  });

  app.post('/api/payments/withdraw', payLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    if (u.status === 'banned') {
      res.status(403).json({
        error: 'حسابك محظور حالياً — لا يمكنك السحب إلا بعد عمل طلب إيداع جديد وموافقة الإدارة.'
      });
      return;
    }
    const methodId = cleanStr(req.body?.methodId, 20) as PaymentMethodId;
    const method = VALID_METHODS[methodId];
    if (!method) {
      res.status(400).json({ error: 'وسيلة دفع غير صالحة' });
      return;
    }
    const hasCompletedDeposit =
      store.paymentRequests.some(
        (r) => r.userId === u.id && r.kind === 'deposit' && r.status === 'completed'
      ) ||
      store.transactions.some(
        (t) =>
          t.userId === u.id &&
          ((t.type === 'deposit' && t.status === 'completed') ||
            (t.type === 'admin' && t.status === 'completed' && t.isCredit === true))
      );
    if (!hasCompletedDeposit) {
      res.status(400).json({ error: 'يجب إتمام أول إيداع قبل تفعيل السحب' });
      return;
    }
    const amount = cleanAmount(req.body?.amount);
    if (amount === null || amount < store.settings.minWithdraw) {
      res.status(400).json({ error: `الحد الأدنى للسحب ${store.settings.minWithdraw} ج.م` });
      return;
    }
    if (amount > u.balance) {
      res.status(400).json({ error: 'الرصيد غير كافٍ لإتمام طلب السحب' });
      return;
    }
    const walletRef = cleanStr(req.body?.walletRef, 40) || 'غير محدد';

    // Hold amount while pending so user cannot double-spend; refunded automatically if rejected by admin
    u.balance = Math.max(0, Number((u.balance - amount).toFixed(2)));

    const wdId = makeId('wd');
    const requestRecord: PaymentRequestRecord = {
      id: wdId,
      userId: u.id,
      userName: u.name,
      kind: 'withdraw',
      methodId,
      methodName: method.name,
      amount,
      walletRef,
      status: 'pending',
      createdAt: nowIso()
    };

    store.paymentRequests.unshift(requestRecord);
    store.transactions.unshift({
      id: makeId('tx'),
      userId: u.id,
      requestId: wdId,
      type: 'withdraw',
      title: `طلب سحب قيد المراجعة (${method.name})`,
      amount,
      status: 'pending',
      method: method.name,
      createdAt: nowTimeArabic()
    });
    store.notifications.unshift({
      id: makeId('notif'),
      userId: u.id,
      title: 'قيد المراجعة — طلب سحب',
      body: `طلب السحب بقيمة ${amount} ج.م عبر ${method.name} قيد المراجعة حالياً وبانتظار موافقة الإدارة. عند القبول يتم التحويل، وعند الرفض يُرجع المبلغ لحسابك فوراً.`,
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'wallet'
    });
    saveStore(store);
    res.status(201).json(getUserPayload(u));
  });

  // ---------- Server-Validated Game Balance Mutations ----------
  app.post('/api/game/bet', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    if (u.status === 'banned') {
      res.status(403).json({
        error: 'حسابك محظور حالياً — لا يمكنك اللعب إلا بعد عمل طلب إيداع جديد وموافقة الإدارة.'
      });
      return;
    }
    if (store.settings.maintenanceMode) {
      res.status(503).json({ error: 'المنصة في وضع الصيانة حالياً' });
      return;
    }
    const amount = cleanAmount(req.body?.amount);
    if (amount === null || amount > 50000) {
      res.status(400).json({ error: 'قيمة رهان غير صالحة' });
      return;
    }
    if (u.balance < amount) {
      res.status(400).json({ error: 'الرصيد غير كافٍ — يجب عمل إيداع أولاً' });
      return;
    }
    const title = cleanStr(req.body?.title, 80) || 'رهان';
    const game = cleanStr(req.body?.game, 40) || undefined;
    u.balance = Math.max(0, Number((u.balance - amount).toFixed(2)));
    store.transactions.unshift({
      id: makeId('tx'),
      userId: u.id,
      type: 'bet',
      title,
      amount,
      status: 'completed',
      game,
      createdAt: nowTimeArabic()
    });
    if (store.transactions.length > 500) store.transactions = store.transactions.slice(0, 500);
    saveStore(store);
    res.json({ balance: u.balance });
  });

  app.post('/api/game/win', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    const amount = cleanAmount(req.body?.amount);
    if (amount === null || amount > 2000000) {
      res.status(400).json({ error: 'قيمة ربح غير صالحة' });
      return;
    }
    const title = cleanStr(req.body?.title, 80) || 'فوز';
    const game = cleanStr(req.body?.game, 40) || undefined;
    u.balance = Number((u.balance + amount).toFixed(2));
    store.transactions.unshift({
      id: makeId('tx'),
      userId: u.id,
      type: 'win',
      title,
      amount,
      status: 'completed',
      game,
      createdAt: nowTimeArabic()
    });
    if (store.transactions.length > 500) store.transactions = store.transactions.slice(0, 500);
    saveStore(store);
    res.json({ balance: u.balance });
  });

  // ---------- Guest AI Support (before login / during registration) ----------
  app.post('/api/support/guest', supportLimiter, async (req, res) => {
    const text = cleanStr(req.body?.text, 1000);
    if (!text) {
      res.status(400).json({ error: 'اكتب رسالتك أولاً' });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'الرد التلقائي غير متاح حالياً لعدم ضبط مفتاح الخدمة على الخادم.'
      });
      return;
    }
    const walletsSummary = Object.entries(store.settings.walletNumbers)
      .map(([k, v]) => `${VALID_METHODS[k as PaymentMethodId]?.name ?? k}: ${v}`)
      .join(' | ');
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history : [];
    const recentTranscript = historyRaw
      .slice(-8)
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return '';
        const role = (item as { role?: string }).role === 'ai' ? 'المساعد الذكي' : 'الزائر';
        const msg = cleanStr((item as { text?: unknown }).text, 600);
        return msg ? `${role}: ${msg}` : '';
      })
      .filter(Boolean)
      .join('\n');

    const systemInstruction = [
      'أنت مساعد الدعم الفني الذكي لمنصة الألعاب الإلكترونية xBet.',
      'المستخدم حالياً زائر أو لم يُسجّل الدخول بعد.',
      'تحدث بالعربية الواضحة والودودة بأسلوب مختصر (جملتين إلى 5 جمل).',
      `قواعد المنصة: أقل إيداع ${store.settings.minDeposit} ج.م وأقل سحب ${store.settings.minWithdraw} ج.م. أي حساب جديد يبدأ برصيد 0 ج.م ويتطلب إيداعاً أولاً قبل اللعب.`,
      `أرقام محافظ التحويل الرسمية: ${walletsSummary}.`,
      'التسجيل: يمكنه التسجيل بنقرة واحدة أو عبر البريد الإلكتروني من صفحة الدخول، وبعد التسجيل يحصل على محادثة دعم فني خاصة ومربوطة بحسابه للرد المباشر من فريق الإدارة.',
      'آلية الإيداع والسحب: كلاهما يكون بحالة "قيد المراجعة" ولا يُنفذ إلا بعد موافقة الإدارة. عند قبول الإيداع يصله إشعار "تم شحن الرصيد".'
    ].join('\n');

    const prompt = recentTranscript
      ? `سجل المحادثة:\n${recentTranscript}\n\nآخر رسالة للزائر: ${text}\nاكتب الرد المناسب بالعربية فقط:`
      : `سؤال الزائر: ${text}\nاكتب الرد المناسب بالعربية فقط:`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false
      });
      const replyText = (interaction.output_text || '').trim();
      if (!replyText) {
        res.status(502).json({ error: 'تعذر توليد الرد حالياً، حاول مرة أخرى.' });
        return;
      }
      res.json({
        reply: {
          id: makeId('gmsg'),
          sender: 'ai',
          text: replyText.slice(0, 1500),
          timeLabel: nowTimeArabic(),
          createdAt: nowIso()
        }
      });
    } catch (err) {
      console.error('[support-guest-ai] Gemini error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'تعذر الاتصال بالمساعد الذكي حالياً، حاول مجدداً بعد قليل.' });
    }
  });

  // ---------- Dedicated Per-User Support Chat (AI + Admin Handoff) ----------
  app.get('/api/support/messages', apiLimiter, requireUser, (req: AuthedRequest, res) => {
    const u = req.user!;
    const markRead = req.query.markRead === '1' || req.query.markRead === 'true';
    const messages = store.supportMessages.filter((m) => m.userId === u.id);
    if (markRead) {
      let changed = false;
      for (const m of messages) {
        if (m.sender !== 'user' && !m.readByUser) {
          m.readByUser = true;
          changed = true;
        }
      }
      if (changed) saveStore(store);
    }
    const thread = store.supportThreads[u.id] ?? {
      userId: u.id,
      aiPaused: false,
      updatedAt: '',
      lastMessageText: '',
      lastSender: 'user' as const
    };
    const unreadCount = store.supportMessages.filter(
      (m) => m.userId === u.id && m.sender === 'admin' && !m.readByUser
    ).length;
    res.json({ thread, messages: messages.slice(-150), unreadCount });
  });

  app.post('/api/support/messages', supportLimiter, requireUser, async (req: AuthedRequest, res) => {
    const u = req.user!;
    const text = cleanStr(req.body?.text, 1000);
    if (!text) {
      res.status(400).json({ error: 'اكتب رسالتك أولاً' });
      return;
    }

    const thread = ensureSupportThread(u.id);
    const now = nowIso();
    const userMsg: SupportMessageRecord = {
      id: makeId('smsg'),
      userId: u.id,
      sender: 'user',
      text,
      createdAt: now,
      timeLabel: nowTimeArabic(),
      readByUser: true,
      readByAdmin: false
    };
    store.supportMessages.push(userMsg);
    if (store.supportMessages.length > 5000) {
      store.supportMessages = store.supportMessages.slice(-5000);
    }
    thread.updatedAt = now;
    thread.lastMessageText = text.slice(0, 140);
    thread.lastSender = 'user';
    saveStore(store);

    let aiReply: SupportMessageRecord | null = null;
    let aiError: string | undefined;

    if (!thread.aiPaused) {
      const history = store.supportMessages.filter((m) => m.userId === u.id);
      const aiResult = await generateSupportAiReply(u, history);
      // Re-check in case admin replied/paused AI while waiting for Gemini response
      const latestThread = ensureSupportThread(u.id);
      if (aiResult.text && !latestThread.aiPaused) {
        const replyTime = nowIso();
        aiReply = {
          id: makeId('smsg'),
          userId: u.id,
          sender: 'ai',
          text: aiResult.text,
          createdAt: replyTime,
          timeLabel: nowTimeArabic(),
          readByUser: true,
          readByAdmin: true
        };
        store.supportMessages.push(aiReply);
        latestThread.updatedAt = replyTime;
        latestThread.lastMessageText = aiResult.text.slice(0, 140);
        latestThread.lastSender = 'ai';
        saveStore(store);
      } else if (aiResult.error && !latestThread.aiPaused) {
        aiError = aiResult.error;
      }
    }

    const updatedMessages = store.supportMessages.filter((m) => m.userId === u.id).slice(-150);
    res.status(201).json({
      thread: store.supportThreads[u.id] ?? thread,
      messages: updatedMessages,
      aiReply,
      aiError
    });
  });

  // ---------- Admin Setup & Login ----------
  app.get('/api/admin/status', adminApiLimiter, (_req, res) => {
    const envPassSet = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const needsSetup = !envPassSet && !store.adminPasswordHash;
    res.json({ needsSetup, envPassSet });
  });

  app.post('/api/admin/setup', adminLoginLimiter, (req, res) => {
    if (process.env.ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ error: 'كلمة مرور الإدارة محددة من إعدادات الخادم بالفعل' });
      return;
    }
    if (store.adminPasswordHash) {
      res.status(403).json({ error: 'تم إعداد حساب الإدارة مسبقاً، يرجى تسجيل الدخول' });
      return;
    }
    const passcode = cleanStr(req.body?.passcode, 120);
    if (passcode.length < 6) {
      res.status(400).json({ error: 'كلمة مرور الإدارة يجب ألا تقل عن 6 أحرف' });
      return;
    }
    store.adminPasswordHash = hashPassword(passcode);
    addAudit('إعداد الإدارة', 'admin', 'تم إنشاء كلمة مرور الإدارة لأول مرة');
    saveStore(store);

    const token = signToken({ role: 'admin', sub: 'admin', tv: 1 }, 4 * 3600);
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', adminLoginLimiter, (req, res) => {
    const passcode = cleanStr(req.body?.passcode, 120);
    if (!passcode) {
      res.status(400).json({ error: 'يرجى إدخال كلمة مرور الإدارة' });
      return;
    }
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    let valid = false;
    if (envPass) {
      valid = safeEqualString(passcode, envPass);
    } else if (store.adminPasswordHash) {
      valid = verifyPassword(passcode, store.adminPasswordHash);
    } else {
      res.status(409).json({ error: 'يجب إعداد كلمة مرور الإدارة أولاً', needsSetup: true });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'كلمة مرور الإدارة غير صحيحة' });
      return;
    }
    const token = signToken({ role: 'admin', sub: 'admin', tv: 1 }, 4 * 3600);
    res.json({ token });
  });

  app.patch('/api/admin/password', adminLoginLimiter, requireAdmin, (req, res) => {
    if (process.env.ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ error: 'كلمة مرور الإدارة محددة من إعدادات الخادم (ADMIN_PASSCODE) ولا يمكن تغييرها من هنا' });
      return;
    }
    const currentPassword = cleanStr(req.body?.currentPassword, 120);
    const newPassword = cleanStr(req.body?.newPassword, 120);
    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'يرجى إدخال كلمة المرور الحالية والجديدة' });
      return;
    }
    if (!store.adminPasswordHash || !verifyPassword(currentPassword, store.adminPasswordHash)) {
      res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف' });
      return;
    }
    store.adminPasswordHash = hashPassword(newPassword);
    addAudit('تغيير كلمة مرور الإدارة', 'admin', 'تم تحديث كلمة مرور لوحة التحكم بنجاح');
    saveStore(store);
    res.json({ ok: true });
  });

  // ---------- Protected Admin Routes ----------
  app.get('/api/admin/overview', adminApiLimiter, requireAdmin, (_req, res) => {
    const users = Object.values(store.users).map((u) => sanitizeUser(u));
    users.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const pendingDeposits = store.paymentRequests.filter((r) => r.kind === 'deposit' && r.status === 'pending');
    const pendingWithdraws = store.paymentRequests.filter((r) => r.kind === 'withdraw' && r.status === 'pending');
    const totalBalance = Number(users.reduce((acc, u) => acc + u.balance, 0).toFixed(2));
    const totalDeposits = Number(
      store.paymentRequests
        .filter((r) => r.kind === 'deposit' && r.status === 'completed')
        .reduce((acc, r) => acc + r.amount, 0)
        .toFixed(2)
    );
    const totalWithdraws = Number(
      store.paymentRequests
        .filter((r) => r.kind === 'withdraw' && r.status === 'completed')
        .reduce((acc, r) => acc + r.amount, 0)
        .toFixed(2)
    );

    const supportUnreadCount = store.supportMessages.filter(
      (m) => m.sender === 'user' && !m.readByAdmin && Boolean(store.users[m.userId])
    ).length;

    res.json({
      stats: {
        usersCount: users.length,
        activeUsersCount: users.filter((u) => u.status === 'active').length,
        bannedUsersCount: users.filter((u) => u.status === 'banned').length,
        pendingDepositsCount: pendingDeposits.length,
        pendingWithdrawsCount: pendingWithdraws.length,
        supportUnreadCount,
        totalBalance,
        totalDeposits,
        totalWithdraws
      },
      users,
      paymentRequests: store.paymentRequests.slice(0, 150).map((r) => ({
        ...r,
        userStatus: store.users[r.userId]?.status ?? 'active'
      })),
      auditLogs: store.auditLogs.slice(0, 60),
      settings: store.settings
    });
  });

  app.post('/api/admin/requests/:id/approve', adminApiLimiter, requireAdmin, (req, res) => {
    const reqId = cleanStr(req.params.id, 80);
    const item = store.paymentRequests.find((r) => r.id === reqId);
    if (!item) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }
    if (item.status !== 'pending') {
      res.status(409).json({ error: 'تم البت في هذا الطلب مسبقاً' });
      return;
    }
    const user = store.users[item.userId];
    if (!user) {
      res.status(404).json({ error: 'حساب المستخدم غير موجود' });
      return;
    }
    const note = cleanStr(req.body?.note, 160);
    const shouldUnban = Boolean(req.body?.unban);
    item.status = 'completed';
    item.resolvedAt = nowIso();
    if (note) item.adminNote = note;

    const existingTx = store.transactions.find((t) => t.requestId === item.id);
    if (item.kind === 'deposit') {
      user.balance = Number((user.balance + item.amount).toFixed(2));
      const wasBanned = user.status === 'banned';
      if (shouldUnban && wasBanned) {
        user.status = 'active';
      }
      if (existingTx) {
        existingTx.status = 'completed';
        existingTx.title = `تم شحن مبلغ ${item.amount} ج.م (${item.methodName})`;
        existingTx.createdAt = nowTimeArabic();
      } else {
        store.transactions.unshift({
          id: makeId('tx'),
          userId: user.id,
          requestId: item.id,
          type: 'deposit',
          title: `تم شحن مبلغ ${item.amount} ج.م (${item.methodName})`,
          amount: item.amount,
          status: 'completed',
          method: item.methodName,
          createdAt: nowTimeArabic()
        });
      }
      store.notifications.unshift({
        id: makeId('notif'),
        userId: user.id,
        title: 'تم شحن الرصيد',
        body:
          shouldUnban && wasBanned
            ? `تم شحن مبلغ ${item.amount} ج.م في حسابك عبر ${item.methodName}، وتم فك الحظر عن حسابك.`
            : `تم شحن مبلغ ${item.amount} ج.م في حسابك عبر ${item.methodName}.`,
        timeLabel: nowTimeArabic(),
        dateGroup: 'اليوم',
        read: false,
        type: 'wallet'
      });
      addAudit(
        shouldUnban && wasBanned ? 'قبول إيداع وفك حظر' : 'قبول إيداع',
        user.id,
        `+${item.amount} ج.م عبر ${item.methodName}`
      );
    } else {
      // Withdraw amount was already held on request creation; approval finalizes it
      if (existingTx) {
        existingTx.status = 'completed';
        existingTx.title = `سحب مكتمل (${item.methodName})`;
        existingTx.createdAt = nowTimeArabic();
      } else {
        store.transactions.unshift({
          id: makeId('tx'),
          userId: user.id,
          requestId: item.id,
          type: 'withdraw',
          title: `سحب مكتمل (${item.methodName})`,
          amount: item.amount,
          status: 'completed',
          method: item.methodName,
          createdAt: nowTimeArabic()
        });
      }
      store.notifications.unshift({
        id: makeId('notif'),
        userId: user.id,
        title: 'تم قبول طلب السحب',
        body: `تم تأكيد خصم وتحويل ${item.amount} ج.م إلى محفظتك (${item.walletRef}).`,
        timeLabel: nowTimeArabic(),
        dateGroup: 'اليوم',
        read: false,
        type: 'wallet'
      });
      addAudit('قبول سحب', user.id, `تأكيد خصم ${item.amount} ج.م إلى ${item.walletRef}`);
    }

    saveStore(store);
    res.json({ ok: true, item, balance: user.balance });
  });

  app.post('/api/admin/requests/:id/reject', adminApiLimiter, requireAdmin, (req, res) => {
    const reqId = cleanStr(req.params.id, 80);
    const item = store.paymentRequests.find((r) => r.id === reqId);
    if (!item) {
      res.status(404).json({ error: 'الطلب غير موجود' });
      return;
    }
    if (item.status !== 'pending') {
      res.status(409).json({ error: 'تم البت في هذا الطلب مسبقاً' });
      return;
    }
    const user = store.users[item.userId];
    const note = cleanStr(req.body?.note, 160);
    item.status = 'rejected';
    item.resolvedAt = nowIso();
    if (note) item.adminNote = note;

    if (user) {
      const existingTx = store.transactions.find((t) => t.requestId === item.id);
      if (item.kind === 'deposit') {
        if (existingTx) {
          existingTx.status = 'rejected';
          existingTx.title = `تم رفض طلب الإيداع (${item.methodName})`;
          existingTx.createdAt = nowTimeArabic();
        } else {
          store.transactions.unshift({
            id: makeId('tx'),
            userId: user.id,
            requestId: item.id,
            type: 'deposit',
            title: `تم رفض طلب الإيداع (${item.methodName})`,
            amount: item.amount,
            status: 'rejected',
            method: item.methodName,
            createdAt: nowTimeArabic()
          });
        }
        store.notifications.unshift({
          id: makeId('notif'),
          userId: user.id,
          title: 'تم رفض الطلب',
          body: note
            ? `تم رفض طلب الإيداع بقيمة ${item.amount} ج.م. السبب: ${note}`
            : `تم رفض طلب الإيداع بقيمة ${item.amount} ج.م عبر ${item.methodName}.`,
          timeLabel: nowTimeArabic(),
          dateGroup: 'اليوم',
          read: false,
          type: 'wallet'
        });
        addAudit('رفض إيداع', user.id, `${item.amount} ج.م (${note || 'بدون سبب'})`);
      } else {
        // Refund held withdrawal balance immediately back to the user account
        user.balance = Number((user.balance + item.amount).toFixed(2));
        if (existingTx) {
          existingTx.status = 'rejected';
          existingTx.title = `سحب مرفوض وإرجاع الرصيد (${item.methodName})`;
          existingTx.createdAt = nowTimeArabic();
        } else {
          store.transactions.unshift({
            id: makeId('tx'),
            userId: user.id,
            requestId: item.id,
            type: 'withdraw',
            title: `سحب مرفوض وإرجاع الرصيد (${item.methodName})`,
            amount: item.amount,
            status: 'rejected',
            method: item.methodName,
            createdAt: nowTimeArabic()
          });
        }
        store.notifications.unshift({
          id: makeId('notif'),
          userId: user.id,
          title: 'تم رفض الطلب وإعادة الرصيد',
          body: note
            ? `تم رفض طلب السحب بقيمة ${item.amount} ج.م وإرجاع المبلغ لحسابك. السبب: ${note}`
            : `تم رفض طلب السحب بقيمة ${item.amount} ج.م وإرجاع المبلغ إلى حسابك فوراً.`,
          timeLabel: nowTimeArabic(),
          dateGroup: 'اليوم',
          read: false,
          type: 'wallet'
        });
        addAudit('رفض سحب وإرجاع', user.id, `+${item.amount} ج.م أُعيدت للحساب`);
      }
    }

    saveStore(store);
    res.json({ ok: true, item, balance: user?.balance ?? 0 });
  });

  app.post('/api/admin/users/:userId/balance', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'لا يوجد حساب بهذا المعرّف (ID)' });
      return;
    }
    const mode = cleanStr(req.body?.mode, 16) as 'add' | 'subtract' | 'set';
    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 10000000) {
      res.status(400).json({ error: 'أدخل مبلغاً صحيحاً' });
      return;
    }
    const amount = Math.round(rawAmount * 100) / 100;
    const reason = cleanStr(req.body?.reason, 120);
    const prevBal = user.balance;

    if (mode === 'add') {
      user.balance = Number((user.balance + amount).toFixed(2));
    } else if (mode === 'subtract') {
      user.balance = Math.max(0, Number((user.balance - amount).toFixed(2)));
    } else if (mode === 'set') {
      user.balance = amount;
    } else {
      res.status(400).json({ error: 'نوع العملية غير صالح' });
      return;
    }

    const diff = Number((user.balance - prevBal).toFixed(2));
    store.transactions.unshift({
      id: makeId('tx'),
      userId: user.id,
      type: 'admin',
      title: reason || (diff >= 0 ? 'شحن رصيد من الإدارة' : 'خصم رصيد من الإدارة'),
      amount: Math.abs(diff),
      status: 'completed',
      method: 'لوحة التحكم',
      isCredit: diff > 0,
      createdAt: nowTimeArabic()
    });
    store.notifications.unshift({
      id: makeId('notif'),
      userId: user.id,
      title: diff > 0 ? 'تم شحن الرصيد' : 'تحديث على رصيدك',
      body: reason
        ? `${diff >= 0 ? 'تم شحن مبلغ' : 'تم خصم مبلغ'} ${Math.abs(diff)} ج.م — ${reason}`
        : diff > 0
          ? `تم شحن مبلغ ${Math.abs(diff)} ج.م في حسابك، ورصيدك الحالي أصبح ${user.balance} ج.م.`
          : `رصيدك الحالي أصبح ${user.balance} ج.م.`,
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'wallet'
    });
    addAudit('تعديل رصيد', user.id, `${mode}: ${amount} ج.م (${prevBal} ← ${user.balance})`);
    saveStore(store);
    res.json({ user: sanitizeUser(user) });
  });

  app.patch('/api/admin/users/:userId', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    if (req.body?.name !== undefined) user.name = cleanStr(req.body.name, 60) || user.name;
    if (req.body?.middleName !== undefined) user.middleName = cleanStr(req.body.middleName, 60);
    if (req.body?.lastName !== undefined) user.lastName = cleanStr(req.body.lastName, 60);
    if (req.body?.city !== undefined) user.city = cleanStr(req.body.city, 60);
    if (req.body?.email !== undefined) {
      const email = cleanStr(req.body.email, 120).toLowerCase();
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) user.email = email;
    }
    if (req.body?.currency !== undefined) {
      const c = cleanStr(req.body.currency, 10).toUpperCase();
      if (VALID_CURRENCIES.has(c)) user.currency = c;
    }
    if (req.body?.vipLevel !== undefined) {
      const v = cleanStr(req.body.vipLevel, 20);
      if (VALID_VIP.has(v)) user.vipLevel = v;
    }
    if (req.body?.status === 'active' || req.body?.status === 'banned') {
      const prevStatus = user.status;
      user.status = req.body.status;
      if (prevStatus !== req.body.status) {
        if (req.body.status === 'banned') {
          store.notifications.unshift({
            id: makeId('notif'),
            userId: user.id,
            title: 'تم حظر حسابك مؤقتاً',
            body: 'لا يمكنك اللعب أو تقديم طلبات السحب حالياً. يجب عمل طلب إيداع جديد وموافقة الإدارة لإعادة التفعيل.',
            timeLabel: nowTimeArabic(),
            dateGroup: 'اليوم',
            read: false,
            type: 'security'
          });
          addAudit('حظر حساب', user.id, `تم حظر ${user.name} (منع اللعب والسحب حتى إيداع جديد)`);
        } else {
          store.notifications.unshift({
            id: makeId('notif'),
            userId: user.id,
            title: 'تم فك الحظر عن حسابك',
            body: 'تمت إعادة تفعيل حسابك بنجاح، يمكنك الآن اللعب والسحب بشكل طبيعي.',
            timeLabel: nowTimeArabic(),
            dateGroup: 'اليوم',
            read: false,
            type: 'security'
          });
          addAudit('فك حظر حساب', user.id, `تم فك الحظر عن ${user.name}`);
        }
      }
    }
    if (req.body?.newPassword !== undefined) {
      const np = cleanStr(req.body.newPassword, 120);
      if (np.length >= 4) {
        user.passwordHash = hashPassword(np);
        user.tokenVersion += 1;
      }
    }
    if (req.body?.balance !== undefined) {
      const nb = Number(req.body.balance);
      if (Number.isFinite(nb) && nb >= 0 && nb <= 10000000) {
        user.balance = Math.round(nb * 100) / 100;
      }
    }
    addAudit('تعديل حساب', user.id, `تحديث بيانات ${user.name} (${user.status})`);
    saveStore(store);
    res.json({ user: sanitizeUser(user) });
  });

  app.delete('/api/admin/users/:userId', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    delete store.users[userId];
    delete store.supportThreads[userId];
    store.supportMessages = store.supportMessages.filter((m) => m.userId !== userId);
    store.notifications = store.notifications.filter((n) => n.userId !== userId);
    addAudit('حذف حساب', userId, `تم حذف الحساب (${user.name})`);
    saveStore(store);
    res.json({ ok: true });
  });

  // ---------- Admin Per-User Support Inbox ----------
  app.get('/api/admin/support/threads', adminApiLimiter, requireAdmin, (_req, res) => {
    const threads = Object.values(store.supportThreads)
      .filter((t) => Boolean(store.users[t.userId]))
      .map((t) => {
        const u = store.users[t.userId];
        const unreadCount = store.supportMessages.filter(
          (m) => m.userId === t.userId && m.sender === 'user' && !m.readByAdmin
        ).length;
        return {
          ...t,
          user: sanitizeUser(u),
          unreadCount
        };
      })
      .sort((a, b) => {
        if ((b.unreadCount > 0 ? 1 : 0) !== (a.unreadCount > 0 ? 1 : 0)) {
          return b.unreadCount > 0 ? 1 : -1;
        }
        return a.updatedAt < b.updatedAt ? 1 : -1;
      });
    res.json({ threads });
  });

  app.get('/api/admin/support/threads/:userId', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    let changed = false;
    const messages = store.supportMessages.filter((m) => m.userId === userId);
    for (const m of messages) {
      if (m.sender === 'user' && !m.readByAdmin) {
        m.readByAdmin = true;
        changed = true;
      }
    }
    if (changed) saveStore(store);
    const thread = store.supportThreads[userId] ?? {
      userId,
      aiPaused: false,
      updatedAt: '',
      lastMessageText: '',
      lastSender: 'user' as const
    };
    res.json({
      user: sanitizeUser(user),
      thread,
      messages: messages.slice(-200)
    });
  });

  app.post('/api/admin/support/threads/:userId/reply', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    const text = cleanStr(req.body?.text, 1000);
    if (!text) {
      res.status(400).json({ error: 'اكتب نص الرد أولاً' });
      return;
    }

    const thread = ensureSupportThread(userId);
    const now = nowIso();
    const adminMsg: SupportMessageRecord = {
      id: makeId('smsg'),
      userId,
      sender: 'admin',
      text,
      createdAt: now,
      timeLabel: nowTimeArabic(),
      readByUser: false,
      readByAdmin: true
    };
    store.supportMessages.push(adminMsg);
    if (store.supportMessages.length > 5000) {
      store.supportMessages = store.supportMessages.slice(-5000);
    }
    // Pause AI automatically for THIS user once admin replies directly
    thread.aiPaused = true;
    thread.updatedAt = now;
    thread.lastMessageText = text.slice(0, 140);
    thread.lastSender = 'admin';

    store.notifications.unshift({
      id: makeId('notif'),
      userId,
      title: 'رد جديد من الدعم الفني',
      body: text.slice(0, 120),
      timeLabel: nowTimeArabic(),
      dateGroup: 'اليوم',
      read: false,
      type: 'security'
    });
    addAudit('رد دعم فني', userId, text.slice(0, 80));
    saveStore(store);

    const messages = store.supportMessages.filter((m) => m.userId === userId).slice(-200);
    res.status(201).json({
      user: sanitizeUser(user),
      thread,
      messages,
      reply: adminMsg
    });
  });

  app.patch('/api/admin/support/threads/:userId/mode', adminApiLimiter, requireAdmin, (req, res) => {
    const userId = cleanStr(req.params.userId, 40);
    const user = store.users[userId];
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    const thread = ensureSupportThread(userId);
    thread.aiPaused = Boolean(req.body?.aiPaused);
    if (!thread.updatedAt) thread.updatedAt = nowIso();
    addAudit(
      thread.aiPaused ? 'إيقاف AI للدعم' : 'تفعيل AI للدعم',
      userId,
      thread.aiPaused ? 'تحويل المحادثة للرد البشري فقط' : 'إعادة تفعيل المساعد الذكي'
    );
    saveStore(store);
    res.json({ thread });
  });

  app.post('/api/admin/notifications', adminApiLimiter, requireAdmin, (req, res) => {
    const title = cleanStr(req.body?.title, 80);
    const body = cleanStr(req.body?.body, 300);
    const targetUserId = cleanStr(req.body?.userId, 40);
    const rawType = cleanStr(req.body?.type, 20);
    const notifType: NotificationRecord['type'] =
      rawType === 'wallet' || rawType === 'game' || rawType === 'welcome' || rawType === 'security'
        ? rawType
        : 'security';
    if (!title || !body) {
      res.status(400).json({ error: 'أدخل عنواناً ونص الإشعار' });
      return;
    }
    const recipients = targetUserId
      ? store.users[targetUserId]
        ? [store.users[targetUserId]]
        : []
      : Object.values(store.users);
    if (recipients.length === 0) {
      res.status(404).json({ error: 'لا يوجد مستلمون مطابقون' });
      return;
    }
    for (const u of recipients) {
      store.notifications.unshift({
        id: makeId('notif'),
        userId: u.id,
        title,
        body,
        timeLabel: nowTimeArabic(),
        dateGroup: 'اليوم',
        read: false,
        type: notifType
      });
    }
    addAudit('إرسال إشعار', targetUserId || 'الجميع', title);
    saveStore(store);
    res.json({ ok: true, count: recipients.length });
  });

  app.patch('/api/admin/settings', adminApiLimiter, requireAdmin, (req, res) => {
    const next = req.body ?? {};
    if (next.walletNumbers && typeof next.walletNumbers === 'object') {
      for (const id of Object.keys(VALID_METHODS) as PaymentMethodId[]) {
        if (next.walletNumbers[id] !== undefined) {
          const num = cleanStr(next.walletNumbers[id], 30).replace(/[^0-9+]/g, '');
          if (num.length >= 6) {
            store.settings.walletNumbers[id] = num;
          }
        }
      }
    }
    if (next.minDeposit !== undefined) {
      const md = Number(next.minDeposit);
      if (Number.isFinite(md) && md >= 10 && md <= 100000) {
        store.settings.minDeposit = Math.round(md);
      }
    }
    if (next.minWithdraw !== undefined) {
      const mw = Number(next.minWithdraw);
      if (Number.isFinite(mw) && mw >= 10 && mw <= 100000) {
        store.settings.minWithdraw = Math.round(mw);
      }
    }
    if (typeof next.maintenanceMode === 'boolean') {
      store.settings.maintenanceMode = next.maintenanceMode;
    }
    if (next.announcementText !== undefined) {
      store.settings.announcementText = cleanStr(next.announcementText, 240);
    }
    addAudit('تحديث الإعدادات', 'platform', `أقل إيداع: ${store.settings.minDeposit} | صيانة: ${store.settings.maintenanceMode ? 'نعم' : 'لا'}`);
    saveStore(store);
    res.json({ settings: store.settings });
  });

  app.post('/api/admin/reset-balances', adminApiLimiter, requireAdmin, (_req, res) => {
    let count = 0;
    for (const u of Object.values(store.users)) {
      u.balance = 0;
      count++;
    }
    addAudit('تصفير جميع الأرصدة', 'الجميع', `تم تصفير ${count} حساب إلى 0 ج.م`);
    saveStore(store);
    res.json({ ok: true, count });
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'المسار غير موجود' });
  });

  // Always return JSON for unexpected API errors
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      console.error('[api-error]', err.message);
      res.status(500).json({ error: 'حدث خطأ داخلي في الخادم، حاول مجدداً' });
      return;
    }
    next(err);
  });

  // Standalone zero-build Admin Dashboard mounted at /dashboard
  const dashboardDir = path.resolve(process.cwd(), 'dashboard');
  if (fs.existsSync(dashboardDir)) {
    app.use('/dashboard', express.static(dashboardDir, { extensions: ['html'], maxAge: 0 }));
    app.get(/^\/dashboard(\/.*)?$/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dashboardDir, 'index.html'));
    });
  }

  // Dev Vite middleware or production static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: 0 }));
    app.get(/^(?!\/api|\/dashboard).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
    console.log(`Admin dashboard available at http://localhost:${port}/dashboard`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
