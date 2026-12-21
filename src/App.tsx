import React, { useEffect, useRef, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastHost } from './components/ToastHost';
import { MiniGameModal } from './components/MiniGameModal';
import { LoadingScreen } from './components/LoadingScreen';
import { SupportFab } from './components/SupportFab';
import { HomePage } from './pages/HomePage';
import { AppleOfFortunePage } from './pages/AppleOfFortunePage';
import { CrashPage } from './pages/CrashPage';
import { AuthPage } from './pages/AuthPage';
import { WalletPage } from './pages/WalletPage';
import { DepositPage } from './pages/DepositPage';
import { WithdrawPage } from './pages/WithdrawPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SupportPage } from './pages/SupportPage';
import { SettingsPage } from './pages/SettingsPage';

const AppRouter: React.FC = () => {
  const { route, navigate, isAuthenticated, isRestoringSession, user, settings } = useApp();
  const [bootPhase, setBootPhase] = useState<'verifying' | 'loading' | 'done'>('verifying');
  const [gameLoading, setGameLoading] = useState(false);
  const prevRouteRef = useRef(route);

  useEffect(() => {
    const t1 = window.setTimeout(() => setBootPhase('loading'), 650);
    const t2 = window.setTimeout(() => setBootPhase('done'), 1500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    const prev = prevRouteRef.current;
    prevRouteRef.current = route;
    if (
      bootPhase === 'done' &&
      isAuthenticated &&
      prev !== route &&
      (route === '/apple' || route === '/crash')
    ) {
      setGameLoading(true);
      const timer = window.setTimeout(() => setGameLoading(false), 600);
      return () => window.clearTimeout(timer);
    }
  }, [route, bootPhase, isAuthenticated]);

  if (bootPhase === 'verifying') {
    return <LoadingScreen verifying />;
  }

  if (bootPhase === 'loading' || isRestoringSession) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    if (route === '/support') {
      return (
        <>
          <SupportPage />
          <ToastHost />
        </>
      );
    }
    return (
      <>
        <AuthPage />
        <SupportFab />
        <ToastHost />
      </>
    );
  }

  if (gameLoading && (route === '/apple' || route === '/crash')) {
    return <LoadingScreen withHeader />;
  }

  const renderPage = () => {
    switch (route) {
      case '/apple':
        return <AppleOfFortunePage />;
      case '/crash':
        return <CrashPage />;
      case '/auth':
        return <AuthPage />;
      case '/wallet':
        return <WalletPage />;
      case '/deposit':
        return <DepositPage />;
      case '/withdraw':
        return <WithdrawPage />;
      case '/notifications':
        return <NotificationsPage />;
      case '/support':
        return <SupportPage />;
      case '/settings':
        return <SettingsPage />;
      case '/':
      default:
        return <HomePage />;
    }
  };

  return (
    <>
      {user.status === 'banned' && (
        <div
          dir="rtl"
          className="bg-rose-600 px-3 py-2 text-center text-xs font-bold text-white"
        >
          <span>
            حسابك محظور حالياً — لا يمكنك اللعب أو السحب إلا بعد عمل طلب إيداع جديد وموافقة الإدارة.
          </span>{' '}
          {route !== '/deposit' && (
            <button
              type="button"
              onClick={() => navigate('/deposit')}
              className="ms-1.5 cursor-pointer rounded-md bg-white/20 px-2.5 py-0.5 font-extrabold text-white underline-offset-2 hover:bg-white/30"
            >
              إيداع الآن
            </button>
          )}
        </div>
      )}
      {settings.maintenanceMode && (
        <div
          dir="rtl"
          className="bg-amber-500 px-3 py-2 text-center text-xs font-bold text-slate-950"
        >
          المنصة في وضع الصيانة المؤقت حالياً — اللعب متوقف حتى إشعار آخر
        </div>
      )}
      {!settings.maintenanceMode && settings.announcementText && (
        <div
          dir="rtl"
          className="bg-primary px-3 py-1.5 text-center text-xs font-bold text-primary-foreground"
        >
          {settings.announcementText}
        </div>
      )}
      {renderPage()}
      <MiniGameModal />
      <SupportFab />
      <ToastHost />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
