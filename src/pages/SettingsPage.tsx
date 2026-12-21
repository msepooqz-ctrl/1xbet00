import React, { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  ChevronLeft,
  Copy,
  Headphones,
  LogOut,
  Shield,
  User,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { AVATAR_STYLES } from '../data/games';
import { useApp } from '../context/AppContext';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { PlatformFooter } from '../components/PlatformFooter';

export const SettingsPage: React.FC = () => {
  const {
    navigate,
    user,
    copyText,
    updateProfile,
    updatePassword,
    logout,
    soundEnabled,
    toggleSound,
    supportUnreadCount,
    pushToast
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarModal, setAvatarModal] = useState(false);
  const [profileView, setProfileView] = useState(false);
  const [securityModal, setSecurityModal] = useState(false);
  const [logoutModal, setLogoutModal] = useState(false);

  const [nameInput, setNameInput] = useState(user.name);
  const [middleNameInput, setMiddleNameInput] = useState(user.middleName ?? '');
  const [lastNameInput, setLastNameInput] = useState(user.lastName ?? '');
  const [cityInput, setCityInput] = useState(user.city);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast('يرجى اختيار ملف صورة صالح', undefined, 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateProfile({ avatarDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      name: nameInput.trim() || 'لاعب',
      middleName: middleNameInput.trim(),
      lastName: lastNameInput.trim(),
      city: cityInput.trim() || 'القاهرة'
    });
    setProfileView(false);
  };

  const handleSavePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 8) {
      pushToast('كلمة المرور يجب أن تكون 8 أحرف على الأقل', undefined, 'error');
      return;
    }
    if (newPass !== confirmPass) {
      pushToast('كلمتا المرور غير متطابقتين', undefined, 'error');
      return;
    }
    updatePassword(newPass);
    setNewPass('');
    setConfirmPass('');
    setSecurityModal(false);
  };

  if (profileView) {
    return (
      <div className="min-h-screen pb-28" dir="rtl" style={{ background: 'var(--gradient-bg)' }}>
        <div className="sticky top-0 z-40" dir="rtl">
          <AppHeader />
        </div>

        <section className="mx-auto mt-4 max-w-2xl px-3">
          <div className="mb-4 flex items-center justify-between">
            <h1 className="text-lg font-extrabold text-foreground">الملف الشخصي</h1>
            <button
              type="button"
              onClick={() => setProfileView(false)}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full bg-card px-3.5 text-xs font-bold text-foreground shadow-sm ring-1 ring-border hover:bg-accent"
            >
              <span>رجوع</span>
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={handleSaveProfile}
            className="space-y-4 rounded-3xl bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-border"
          >
            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                معرف الحساب
              </label>
              <div className="flex h-11 items-center justify-between rounded-2xl bg-muted px-3.5">
                <span className="font-extrabold tabular-nums text-foreground" dir="ltr">
                  {user.id}
                </span>
                <button
                  type="button"
                  onClick={() => copyText(user.id, 'نسخ معرّف الحساب')}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                  aria-label="نسخ معرف الحساب"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">الاسم</label>
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                الاسم الثاني
              </label>
              <input
                value={middleNameInput}
                onChange={(e) => setMiddleNameInput(e.target.value)}
                className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                اسم العائلة
              </label>
              <input
                value={lastNameInput}
                onChange={(e) => setLastNameInput(e.target.value)}
                className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted-foreground">
                مكان السكن
              </label>
              <input
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            </div>

            <button
              type="submit"
              className="mt-2 h-12 w-full cursor-pointer rounded-full bg-primary text-sm font-extrabold text-primary-foreground shadow-sm hover:brightness-105"
            >
              تأكيد البيانات
            </button>
          </form>
        </section>

        <BottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-28" dir="rtl" style={{ background: 'var(--gradient-bg)' }}>
      <div className="sticky top-0 z-40" dir="rtl">
        <AppHeader />
      </div>

      <section className="mx-auto mt-4 max-w-2xl px-3">
        <h1 className="mb-4 text-lg font-extrabold text-foreground">الإعدادات</h1>

        {/* Profile Card matching video 00:43 */}
        <div className="rounded-3xl bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-border">
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              type="file"
              onChange={handleAvatarUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onContextMenu={(e) => {
                e.preventDefault();
                setAvatarModal(true);
              }}
              className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-2xl font-extrabold text-muted-foreground ring-2 ring-foreground/10 cursor-pointer"
              aria-label="تغيير الصورة"
            >
              {user.avatarDataUrl ? (
                <img
                  src={user.avatarDataUrl}
                  alt={user.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-8 w-8" />
              )}
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-foreground/70 py-0.5 text-[9px] font-bold text-background">
                <Camera className="h-2.5 w-2.5" />
                تغيير
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-foreground">{user.name}</div>
              <button
                type="button"
                onClick={() => copyText(user.id, 'نسخ معرّف الحساب')}
                className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground transition hover:text-foreground cursor-pointer"
                aria-label="نسخ معرّف الحساب"
              >
                <span dir="ltr" className="truncate tabular-nums">
                  ID: {user.id}
                </span>
                <Copy className="h-3.5 w-3.5 shrink-0" />
              </button>
              <div className="mt-1 text-[11px] text-muted-foreground">{user.vipLevel}</div>
            </div>
          </div>
        </div>

        {/* Quick Deposit / Withdraw tiles */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => navigate('/deposit')}
            className="flex items-center gap-2 rounded-2xl bg-card p-3 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
              <ArrowDownToLine className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-foreground">إيداع</div>
              <div className="whitespace-nowrap text-[11px] leading-snug text-muted-foreground">
                اشحن رصيدك
              </div>
            </div>
            <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/withdraw')}
            className="flex items-center gap-2 rounded-2xl bg-card p-3 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <ArrowUpFromLine className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-foreground">سحب</div>
              <div className="whitespace-nowrap text-[11px] leading-snug text-muted-foreground">
                اسحب أرباحك
              </div>
            </div>
            <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </div>

        {/* Individual Action Cards */}
        <button
          type="button"
          onClick={() => {
            setNameInput(user.name);
            setMiddleNameInput(user.middleName ?? '');
            setLastNameInput(user.lastName ?? '');
            setCityInput(user.city);
            setProfileView(true);
          }}
          className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-foreground">الملف الشخصي</div>
            <div className="truncate text-[11px] text-muted-foreground">
              المعرّف والاسم ومكان السكن
            </div>
          </div>
          <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/support')}
          className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#16a34a] text-white shadow-[0_4px_12px_rgba(22,163,74,0.35)]">
            <Headphones className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-foreground">الدعم الفني</div>
            <div className="truncate text-[11px] text-muted-foreground">
              محادثة مخصصة لحسابك مع رد فوري بالذكاء الاصطناعي والإدارة
            </div>
          </div>
          {supportUnreadCount > 0 ? (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
              {supportUnreadCount}
            </span>
          ) : (
            <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSecurityModal(true)}
          className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-muted text-foreground">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-foreground">الأمان</div>
            <div className="truncate text-[11px] text-muted-foreground">
              تغيير كلمة المرور
            </div>
          </div>
          <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={toggleSound}
          className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary cursor-pointer"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-muted text-foreground">
            {soundEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-foreground">المؤثرات الصوتية</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {soundEnabled ? 'مفعّلة في جميع الألعاب' : 'مكتومة حالياً'}
            </div>
          </div>
          <span className={`text-xs font-bold ${soundEnabled ? 'text-success' : 'text-muted-foreground'}`}>
            {soundEnabled ? 'مفعّل' : 'مكتوم'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setLogoutModal(true)}
          className="mt-6 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-destructive px-4 py-2 text-base font-extrabold text-destructive-foreground shadow-md transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <LogOut className="h-4 w-4" />
          تسجيل الخروج
        </button>

        <p className="mt-4 text-center text-[11px] text-muted-foreground">xBet · إصدار 1.8</p>

        <PlatformFooter />
      </section>

      {/* Avatar Picker Modal (optional secondary) */}
      {avatarModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setAvatarModal(false)}
        >
          <div
            className="payment-dialog-in w-full max-w-xs rounded-3xl bg-card border border-border p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-black text-foreground">اختر الصورة الرمزية</h3>
              <button type="button" onClick={() => setAvatarModal(false)} className="p-1 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {AVATAR_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    updateProfile({ avatarId: st.id, avatarDataUrl: undefined });
                    setAvatarModal(false);
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2 cursor-pointer transition-all ${
                    user.avatarId === st.id ? 'border-primary bg-accent/50' : 'border-transparent hover:bg-input'
                  }`}
                >
                  <span
                    className="flex h-12 w-12 items-center justify-center rounded-xl text-lg font-black text-white shadow-sm"
                    style={{ background: `linear-gradient(135deg, ${st.from}, ${st.to})` }}
                  >
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="text-[11px] font-bold text-foreground">{st.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Security Modal matching video 01:00-01:01 */}
      {securityModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setSecurityModal(false)}
        >
          <form
            onSubmit={handleSavePassword}
            onClick={(e) => e.stopPropagation()}
            className="payment-dialog-in relative w-full max-w-[330px] space-y-3 rounded-3xl bg-card p-5 text-center shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setSecurityModal(false)}
              aria-label="إغلاق"
              className="absolute left-4 top-4 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="text-base font-black text-foreground">تغيير كلمة المرور</h3>
            <p className="text-xs text-muted-foreground">
              اختر كلمة مرور جديدة من 8 أحرف على الأقل.
            </p>

            <input
              type="password"
              required
              minLength={8}
              placeholder="كلمة المرور الجديدة"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-center text-sm font-semibold outline-none focus:border-primary"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="تأكيد كلمة المرور"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              className="h-11 w-full rounded-2xl border border-border bg-input px-3.5 text-center text-sm font-semibold outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="h-11 w-full cursor-pointer rounded-full bg-primary text-sm font-extrabold text-primary-foreground shadow-sm hover:brightness-105"
            >
              حفظ كلمة المرور
            </button>
          </form>
        </div>
      )}

      {/* Logout Confirmation */}
      {logoutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setLogoutModal(false)}
        >
          <div
            className="payment-dialog-in w-full max-w-xs space-y-4 rounded-3xl border border-border bg-card p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-foreground">تأكيد تسجيل الخروج</h3>
            <p className="text-xs text-muted-foreground">
              هل تريد الخروج من حسابك والعودة لصفحة الدخول؟
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setLogoutModal(false)}
                className="h-11 cursor-pointer rounded-xl bg-input text-sm font-bold text-foreground"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutModal(false);
                  logout();
                }}
                className="h-11 cursor-pointer rounded-xl bg-destructive text-sm font-extrabold text-destructive-foreground"
              >
                خروج
              </button>
            </div>
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  );
};
