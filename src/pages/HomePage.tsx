import React, { useMemo, useState } from 'react';
import { ChevronLeft, Headphones, Search, Star, X } from 'lucide-react';
import { GAMES_CATALOG } from '../data/games';
import { useApp } from '../context/AppContext';
import { GameCategory, GameItem } from '../types';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { GameArtwork } from '../components/GameArtwork';
import { PlatformFooter } from '../components/PlatformFooter';

const CATEGORY_TABS: { id: GameCategory; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'live', label: 'مباشر' },
  { id: 'slots', label: 'Slots' },
  { id: 'arcade', label: 'أركيد' },
  { id: 'favorites', label: 'المفضلة' }
];

export const HomePage: React.FC = () => {
  const { navigate, favorites, toggleFavorite, openMiniGame, supportUnreadCount } = useApp();
  const [category, setCategory] = useState<GameCategory>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES_CATALOG.filter((game) => {
      if (category === 'favorites' && !favorites.includes(game.id)) return false;
      if (category !== 'all' && category !== 'favorites' && game.category !== category) return false;
      if (q && !game.title.toLowerCase().includes(q) && !game.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [category, favorites, query]);

  const handleOpenGame = (game: GameItem) => {
    if (game.route) {
      navigate(game.route);
    } else {
      openMiniGame(game);
    }
  };

  return (
    <div className="min-h-screen pb-24" dir="rtl">
      <div className="sticky top-0 z-40" dir="rtl">
        <AppHeader />
      </div>

      <main className="mx-auto max-w-3xl px-3 pt-3">
        {/* Category pill tabs + circular search button matching reference lobby */}
        <div className="flex items-center gap-2">
          <nav
            aria-label="تصنيفات الألعاب"
            className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-1"
          >
            {CATEGORY_TABS.map(({ id, label }) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(id)}
                  className={`h-10 shrink-0 rounded-full px-4 text-sm font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-card text-foreground hover:bg-accent/70'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            aria-label="بحث عن لعبة"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) setQuery('');
            }}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
              searchOpen
                ? 'bg-primary text-primary-foreground'
                : 'bg-card text-primary hover:bg-accent'
            }`}
          >
            {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
          </button>
        </div>

        {searchOpen && (
          <div className="mt-2.5 auth-enter">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث عن لعبة..."
                autoFocus
                className="h-11 w-full rounded-full border border-border bg-card ps-10 pe-4 text-sm font-semibold text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>
        )}

        {/* Prominent Support button right at the games lobby (visible on mobile & desktop) */}
        <button
          type="button"
          onClick={() => navigate('/support')}
          className="mt-3 flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-card px-3.5 py-3 text-start ring-1 ring-border shadow-[var(--shadow-card)] transition hover:ring-primary active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16a34a] text-white shadow-[0_4px_12px_rgba(22,163,74,0.4)]">
            <Headphones className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-foreground">الدعم الفني</span>
            <span className="block truncate text-[11px] font-semibold text-muted-foreground">
              شات مخصص لحسابك — رد فوري بالذكاء الاصطناعي والإدارة
            </span>
          </span>
          {supportUnreadCount > 0 ? (
            <span className="shrink-0 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white tabular-nums">
              {supportUnreadCount > 9 ? '9+' : supportUnreadCount}
            </span>
          ) : (
            <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />
          )}
        </button>

        {/* Games grid matching reference markup */}
        {filteredGames.length === 0 ? (
          <div className="mt-4 rounded-3xl bg-card p-10 text-center">
            <Star className="mx-auto mb-2 h-10 w-10 text-muted-foreground/60" />
            <h3 className="text-base font-extrabold text-foreground">لا توجد ألعاب مطابقة</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {category === 'favorites'
                ? 'اضغط على أيقونة النجمة لحفظ ألعابك المفضلة هنا.'
                : 'جرّب تغيير التصنيف أو كلمة البحث.'}
            </p>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filteredGames.map((game) => {
              const isFav = favorites.includes(game.id);
              return (
                <article key={game.id} className="overflow-hidden rounded-3xl bg-card">
                  <button
                    type="button"
                    onClick={() => handleOpenGame(game)}
                    className="relative block w-full cursor-pointer"
                    aria-label={`تشغيل ${game.title}`}
                  >
                    <div className="relative aspect-[3/2] overflow-hidden rounded-3xl bg-muted">
                      <GameArtwork id={game.id} alt={game.title} />
                      {game.badgeText && (
                        <span className="absolute inset-x-0 bottom-0 bg-black/65 px-3 py-1.5 text-start text-[11px] font-medium text-white backdrop-blur-xs">
                          {game.badgeText}{' '}
                          {game.badgeHighlight && (
                            <b dir="ltr" className="text-sm font-extrabold text-warning">
                              {game.badgeHighlight}
                            </b>
                          )}
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => handleOpenGame(game)}
                      className="w-full min-w-0 truncate text-[12px] font-semibold text-foreground cursor-pointer"
                    >
                      <span dir="ltr" className="block truncate text-right">
                        {game.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(game.id)}
                      aria-label={isFav ? `إزالة ${game.title} من المفضلة` : `إضافة ${game.title} إلى المفضلة`}
                      aria-pressed={isFav}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary cursor-pointer hover:bg-accent/60 transition-colors"
                    >
                      <Star className={`h-4 w-4 ${isFav ? 'fill-primary' : ''}`} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <PlatformFooter />
      </main>

      <BottomNav />
    </div>
  );
};
