export type AppRoute =
  | '/'
  | '/apple'
  | '/crash'
  | '/auth'
  | '/deposit'
  | '/withdraw'
  | '/wallet'
  | '/notifications'
  | '/support'
  | '/settings';

export type GameCategory = 'all' | 'live' | 'slots' | 'arcade' | 'favorites';

export type GameArtworkId =
  | 'apple'
  | 'crash'
  | 'aviator'
  | 'brave-fire'
  | 'chicken-classic'
  | 'chicken-zombies'
  | 'gear-slot'
  | 'penalty'
  | 'halloween-crash'
  | 'chicken-road'
  | 'thimbles'
  | 'under-over-7'
  | 'plinko'
  | 'wild-west-gold';

export interface GameItem {
  id: GameArtworkId;
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeHighlight?: string;
  category: Exclude<GameCategory, 'all' | 'favorites'>;
  route?: AppRoute;
  miniGame?: 'dice' | 'thimbles' | 'plinko' | 'slot' | 'penalty' | 'multiplier' | 'road';
  accentColor: string;
  maxMultiplier: string;
  description: string;
  coverImage: string;
}

export interface UserProfile {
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
  password?: string;
  status?: 'active' | 'banned';
  createdAt: string;
}

export type TransactionType = 'deposit' | 'withdraw' | 'bet' | 'win' | 'admin';

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  title: string;
  amount: number;
  status: 'completed' | 'pending' | 'rejected';
  method?: string;
  game?: string;
  isCredit?: boolean;
  createdAt: string;
}

export type PaymentMethodId = 'vodafone' | 'etisalat' | 'orange' | 'wepay' | 'axis';

export interface PaymentMethod {
  id: PaymentMethodId;
  name: string;
  shortName: string;
  color: string;
  bgColor: string;
  recommended?: boolean;
  minAmount: number;
  maxAmount: number;
  accountHint: string;
}

export interface PaymentRequest {
  id: string;
  kind: 'deposit' | 'withdraw';
  methodId: PaymentMethodId;
  methodName: string;
  amount: number;
  walletRef: string;
  status: 'completed' | 'pending' | 'rejected';
  adminNote?: string;
  createdAt: string;
}

export interface PlatformSettings {
  walletNumbers: Record<PaymentMethodId, string>;
  minDeposit: number;
  minWithdraw: number;
  maintenanceMode: boolean;
  announcementText: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  dateGroup: string;
  read: boolean;
  type: 'welcome' | 'wallet' | 'game' | 'security';
}

export interface CrashRoundHistory {
  id: number;
  crashPoint: number;
  betAmount?: number;
  cashedOutAt?: number;
  profit?: number;
  timeLabel: string;
}

export interface SupportMessage {
  id: string;
  userId: string;
  sender: 'user' | 'ai' | 'admin';
  text: string;
  createdAt: string;
  timeLabel: string;
  readByUser: boolean;
  readByAdmin: boolean;
}

export interface SupportThread {
  userId: string;
  aiPaused: boolean;
  updatedAt: string;
  lastMessageText: string;
  lastSender: 'user' | 'ai' | 'admin';
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'error' | 'info';
}
