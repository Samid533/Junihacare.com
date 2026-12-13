import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { StoreView } from '../types/store';

export function Header() {
  const {
    settings,
    cartCount,
    wishlist,
    activeView,
    navigateToView,
    openSearchResults,
    openWishlistView,
    setIsCartOpen,
    locale,
    setLocale,
    t,
    activeCustomer,
    setIsAccountOpen,
  } = useStore();
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const exploreRef = useRef<HTMLDivElement>(null);

  const enabledNavItems = useMemo(
    () =>
      [...settings.navigationItems]
        .filter((item) => item.enabled)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [settings.navigationItems]
  );

  // Keep desktop top bar single-line and uncluttered (max 5 pinned links + Explore dropdown)
  const pinnedTopItems = useMemo(() => {
    const pinned = enabledNavItems.filter((item) => item.pinnedInTopBar);
    return pinned.slice(0, 5);
  }, [enabledNavItems]);

  const exploreItems = useMemo(() => {
    const pinnedIds = new Set(pinnedTopItems.map((i) => i.id));
    return enabledNavItems.filter((item) => !pinnedIds.has(item.id));
  }, [enabledNavItems, pinnedTopItems]);

  useEffect(() => {
    if (!exploreOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exploreRef.current && !exploreRef.current.contains(e.target as Node)) {
        setExploreOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExploreOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [exploreOpen]);

  const handleNavClick = (view: StoreView) => {
    navigateToView(view);
    setMobileMenuOpen(false);
    setExploreOpen(false);
  };

  const getItemLabel = (label: string, labelBn: string) =>
    locale === 'bn' && labelBn.trim() ? labelBn : label;

  return (
    <>
      {/* Slim Utility Announcement Strip (Soft Blush Pink promo surface) */}
      <div className="border-b border-[#E9A3BD]/35 bg-[#F8DDE9] px-4 py-1.5 text-xs text-[#57243F]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setLocale(locale === 'en' ? 'bn' : 'en')}
              className="rounded border border-[#E9A3BD] bg-[#FFF9F5] px-2 py-0.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              aria-label="Switch language between English and Bangla"
            >
              {locale === 'en' ? 'বাংলা' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => setIsAccountOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#57243F] hover:text-[var(--jc-accent)]"
            >
              <User className="h-3 w-3" aria-hidden="true" />
              <span>{activeCustomer ? activeCustomer.fullName.split(' ')[0] : t.nav.account}</span>
            </button>
            {settings.wishlistEnabled && (
              <button
                type="button"
                onClick={openWishlistView}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#57243F] hover:text-[var(--jc-accent)] tabular-nums"
              >
                <Heart className="h-3 w-3" aria-hidden="true" />
                <span>
                  {t.catalog.saved} ({wishlist.length})
                </span>
              </button>
            )}
          </div>

          {settings.showAnnouncement && !announcementDismissed ? (
            <p className="truncate text-center font-medium tracking-wide">
              {settings.announcementText}
            </p>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('track-order')}
              className="hidden md:inline-flex text-[11px] font-medium text-[#57243F] hover:text-[var(--jc-accent)] whitespace-nowrap"
            >
              {t.nav.trackOrder}
            </button>
            {settings.showAnnouncement && !announcementDismissed && (
              <button
                type="button"
                onClick={() => setAnnouncementDismissed(true)}
                aria-label="Dismiss announcement"
                className="shrink-0 rounded p-1 text-[#57243F]/75 transition-colors hover:text-[#57243F]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E9DCE2] bg-[#FFF9F5]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="font-editorial text-2xl font-semibold tracking-tight text-[#57243F] whitespace-nowrap shrink-0"
          >
            {settings.storeName}
          </button>

          {/* Zone 2: Admin-Managed Single-Line Nav Links + Explore Dropdown */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#754C62]"
            aria-label="Primary navigation"
          >
            {pinnedTopItems.map((item) => {
              const isActive =
                activeView === item.target ||
                (item.target === 'categories' && activeView === 'category-detail') ||
                (item.target === 'brands' && activeView === 'brand-detail') ||
                (item.target === 'skin-types' && activeView === 'skin-type-detail') ||
                (item.target === 'skin-concerns' && activeView === 'skin-concern-detail');

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.target)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    isActive
                      ? 'font-semibold text-[#57243F]'
                      : 'text-[#754C62] hover:text-[var(--jc-accent)]'
                  }`}
                >
                  {getItemLabel(item.label, item.labelBn)}
                  {isActive && (
                    <span
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--jc-accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            {/* Explore More Dropdown for Remaining Enabled Nav Items + Utility Views */}
            <div ref={exploreRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={exploreOpen}
                aria-haspopup="menu"
                onClick={() => setExploreOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1 py-1 whitespace-nowrap transition-colors duration-150 ${
                  exploreOpen
                    ? 'font-semibold text-[#57243F]'
                    : 'text-[#754C62] hover:text-[var(--jc-accent)]'
                }`}
              >
                <span>{t.nav.explore}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${exploreOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {exploreOpen && (
                <div
                  role="menu"
                  className="absolute top-full left-0 z-50 mt-2 w-60 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-2 shadow-lg"
                >
                  {exploreItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleNavClick(item.target)}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                        activeView === item.target
                          ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                          : 'text-[#57243F] hover:bg-[#F2F0F1]'
                      }`}
                    >
                      <span>{getItemLabel(item.label, item.labelBn)}</span>
                    </button>
                  ))}

                  <div className="my-1.5 border-t border-[#E9DCE2]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('skin-guide')}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      activeView === 'skin-guide'
                        ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                        : 'text-[#57243F] hover:bg-[#F2F0F1]'
                    }`}
                  >
                    <span>{t.nav.skinGuide}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('faq')}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      activeView === 'faq'
                        ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                        : 'text-[#57243F] hover:bg-[#F2F0F1]'
                    }`}
                  >
                    <span>FAQ</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('admin')}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      activeView === 'admin'
                        ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                        : 'text-[#754C62] hover:bg-[#F2F0F1] hover:text-[#57243F]'
                    }`}
                  >
                    <span>{t.nav.admin}</span>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Search icon + Primary Bag action + Mobile menu toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setExploreOpen(false);
                openSearchResults('');
              }}
              aria-label="Open product search"
              className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors ${
                activeView === 'search'
                  ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[var(--jc-accent)]'
                  : 'border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]'
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--jc-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--jc-accent-hover)] whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">
                {t.nav.bag} ({cartCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E9DCE2] bg-white text-[#57243F] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Navigation (renders all admin-enabled nav links + utilities) */}
        {mobileMenuOpen && (
          <div className="max-h-[75vh] overflow-y-auto border-t border-[#E9DCE2] bg-[#FFF9F5] px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              {enabledNavItems.map((item) => {
                const isActive = activeView === item.target;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.target)}
                    className={`flex min-h-[44px] items-center justify-between rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                        : 'text-[#57243F] hover:bg-[#F2F0F1]'
                    }`}
                  >
                    <span>{getItemLabel(item.label, item.labelBn)}</span>
                  </button>
                );
              })}

              <div className="my-1 border-t border-[#E9DCE2]" />

              <button
                type="button"
                onClick={() => handleNavClick('skin-guide')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'skin-guide'
                    ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                    : 'text-[#57243F] hover:bg-[#F2F0F1]'
                }`}
              >
                {t.nav.skinGuide}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('track-order')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'track-order'
                    ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                    : 'text-[#57243F] hover:bg-[#F2F0F1]'
                }`}
              >
                {t.nav.trackOrder}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('faq')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'faq'
                    ? 'bg-[#F8DDE9] font-semibold text-[#57243F]'
                    : 'text-[#57243F] hover:bg-[#F2F0F1]'
                }`}
              >
                FAQ
              </button>

              {settings.wishlistEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openWishlistView();
                  }}
                  className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-left text-sm font-medium text-[#57243F] hover:bg-[#F2F0F1]"
                >
                  <span>{t.catalog.saved}</span>
                  <span className="text-xs text-[#754C62] tabular-nums">{wishlist.length}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsAccountOpen(true);
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[#57243F] hover:bg-[#F2F0F1]"
              >
                <User className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>{activeCustomer ? activeCustomer.fullName : t.nav.account}</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-[#754C62] hover:bg-[#F2F0F1]"
              >
                {t.nav.admin}
              </button>
            </nav>
          </div>
        )}
      </header>
    </>
  );
}
