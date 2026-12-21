import { GameItem, PaymentMethod } from '../types';

export const GAMES_CATALOG: GameItem[] = [
  {
    id: 'apple',
    title: 'Apple Of Fortune',
    badgeText: 'أقصى مضاعف',
    badgeHighlight: 'x349.68',
    category: 'arcade',
    route: '/apple',
    accentColor: '#16a34a',
    maxMultiplier: 'x349.68',
    description: 'اختر التفاحة السليمة في كل صف واصعد نحو مضاعف x349.68.',
    coverImage: '/assets/aistudio/CJth-vMW_8ff18261.jpg'
  },
  {
    id: 'crash',
    title: 'Crash',
    badgeText: 'مباشر',
    badgeHighlight: 'x100+',
    category: 'live',
    route: '/crash',
    accentColor: '#2563eb',
    maxMultiplier: 'x1000',
    description: 'ارصد انطلاق الطائرة واسحب أرباحك قبل الانفجار.',
    coverImage: '/assets/aistudio/DPpRHlKj_21017f07.jpg'
  },
  {
    id: 'aviator',
    title: 'Aviator',
    category: 'live',
    miniGame: 'multiplier',
    accentColor: '#dc2626',
    maxMultiplier: 'x250',
    description: 'لعبة الطيران والمضاعف التصاعدي السريع.',
    coverImage: '/assets/aistudio/Bad6UvE4_c99bde2d.jpg'
  },
  {
    id: 'brave-fire',
    title: 'Brave Fire',
    category: 'slots',
    miniGame: 'slot',
    accentColor: '#ea580c',
    maxMultiplier: 'x500',
    description: 'ماكينة سلوت مشتعلة بالمكافآت والجوائز.',
    coverImage: '/assets/aistudio/D6LyNhzB_3f5b5833.jpg'
  },
  {
    id: 'chicken-classic',
    title: 'Chicken Road Classic',
    category: 'arcade',
    miniGame: 'road',
    accentColor: '#ca8a04',
    maxMultiplier: 'x120',
    description: 'اعبر الطريق بسلام واضرب رهانك مع كل خطوة.',
    coverImage: '/assets/aistudio/CKDwBKCe_4901a098.jpg'
  },
  {
    id: 'chicken-zombies',
    title: 'Chicken vs Zombies',
    category: 'arcade',
    miniGame: 'road',
    accentColor: '#4f46e5',
    maxMultiplier: 'x150',
    description: 'تحدي العبور السريع وتفادي المخاطر.',
    coverImage: '/assets/aistudio/NWRoPwaP_664bb608.jpg'
  },
  {
    id: 'gear-slot',
    title: 'Gear Slot',
    category: 'slots',
    miniGame: 'slot',
    accentColor: '#0891b2',
    maxMultiplier: 'x300',
    description: 'بكرات سريعة بتصميم ميكانيكي حديث.',
    coverImage: '/assets/aistudio/DyTDjkY3_16a3a4da.jpg'
  },
  {
    id: 'penalty',
    title: 'Penalty Nations Cup',
    category: 'arcade',
    miniGame: 'penalty',
    accentColor: '#15803d',
    maxMultiplier: 'x50',
    description: 'سدد ركلة الجزاء بدقة وحقق مضاعفاً فورياً.',
    coverImage: '/assets/aistudio/CtLU1crl_04d6e5db.jpg'
  },
  {
    id: 'halloween-crash',
    title: 'Halloween Crash',
    category: 'live',
    miniGame: 'multiplier',
    accentColor: '#7c3aed',
    maxMultiplier: 'x200',
    description: 'جولة مضاعفات سريعة بأجواء ليلية.',
    coverImage: '/assets/aistudio/CK3DoDfU_e932d4b5.jpg'
  },
  {
    id: 'chicken-road',
    title: 'Chicken Road',
    category: 'arcade',
    miniGame: 'road',
    accentColor: '#d97706',
    maxMultiplier: 'x180',
    description: 'اختر الخطوة التالية واربح المزيد.',
    coverImage: '/assets/aistudio/Dd0V3-9C_6f504b53.jpg'
  },
  {
    id: 'thimbles',
    title: 'Thimbles',
    category: 'arcade',
    miniGame: 'thimbles',
    accentColor: '#0d9488',
    maxMultiplier: 'x2.88',
    description: 'خمن الكوب الصحيح الذي يخفي الكرة الذهبية.',
    coverImage: '/assets/aistudio/coIObHbg_6bd77f0b.jpg'
  },
  {
    id: 'under-over-7',
    title: 'Under and Over 7',
    category: 'live',
    miniGame: 'dice',
    accentColor: '#0284c7',
    maxMultiplier: 'x5.8',
    description: 'توقع مجموع النرد فوق أو تحت أو يساوي 7.',
    coverImage: '/assets/aistudio/Z3-aa44R_35538dc3.jpg'
  },
  {
    id: 'plinko',
    title: 'Plinko',
    category: 'arcade',
    miniGame: 'plinko',
    accentColor: '#e11d48',
    maxMultiplier: 'x100',
    description: 'أطلق الكرة وشاهدها تهبط نحو أعلى خانة.',
    coverImage: '/assets/aistudio/BC-AKPMK_9b3075d2.jpg'
  },
  {
    id: 'wild-west-gold',
    title: 'Wild West Gold',
    category: 'slots',
    miniGame: 'slot',
    accentColor: '#b45309',
    maxMultiplier: 'x500',
    description: 'مغامرة سلوت كلاسيكية بجوائز مضاعفة.',
    coverImage: '/assets/aistudio/CqzQH2Xi_cd5191d6.jpg'
  }
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  {
    id: 'vodafone',
    name: 'فودافون كاش',
    shortName: 'VF Cash',
    color: '#e60000',
    bgColor: '#fee2e2',
    recommended: true,
    minAmount: 400,
    maxAmount: 50000,
    accountHint: '010XXXXXXXX'
  },
  {
    id: 'etisalat',
    name: 'اتصالات كاش',
    shortName: 'e& Cash',
    color: '#16a34a',
    bgColor: '#dcfce7',
    recommended: true,
    minAmount: 400,
    maxAmount: 30000,
    accountHint: '011XXXXXXXX'
  },
  {
    id: 'orange',
    name: 'أورنج كاش',
    shortName: 'Orange',
    color: '#f97316',
    bgColor: '#ffedd5',
    minAmount: 400,
    maxAmount: 30000,
    accountHint: '012XXXXXXXX'
  },
  {
    id: 'wepay',
    name: 'وي باي',
    shortName: 'WE Pay',
    color: '#7c3aed',
    bgColor: '#ede9fe',
    minAmount: 400,
    maxAmount: 25000,
    accountHint: '015XXXXXXXX'
  },
  {
    id: 'axis',
    name: 'اكسس',
    shortName: 'Axis',
    color: '#0f172a',
    bgColor: '#e2e8f0',
    minAmount: 400,
    maxAmount: 50000,
    accountHint: '010XXXXXXXX'
  }
];

export const APPLE_MULTIPLIERS: number[] = [
  1.23, 1.54, 1.93, 2.41, 4.02, 6.71, 11.18, 27.97, 69.93, 349.68
];

export const APPLE_BAD_COUNT_PER_ROW: number[] = [
  1, 1, 1, 1, 2, 2, 2, 3, 3, 4
];

export const AVATAR_STYLES = [
  { id: 0, label: 'أزرق', from: '#1d4ed8', to: '#38bdf8' },
  { id: 1, label: 'أخضر', from: '#15803d', to: '#4ade80' },
  { id: 2, label: 'ذهبي', from: '#b45309', to: '#facc15' },
  { id: 3, label: 'بنفسجي', from: '#6d28d9', to: '#c084fc' },
  { id: 4, label: 'أحمر', from: '#b91c1c', to: '#fb7185' },
  { id: 5, label: 'داكن', from: '#0f172a', to: '#475569' }
];
