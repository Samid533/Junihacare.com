import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { NavigationItemConfig, StoreView } from '../types/store';
import {
  buildMenuTree,
  isSafeNavigationHref,
  NavigationTreeNode,
  pickLocalized,
} from '../utils/websiteHelpers';

export function Header() {
  const {
    settings,
    cartCount,
    wishlist,
    activeView,
    navigateToView,
    navigateToTarget,
    openSearchResults,
    openWishlistView,
    setIsCartOpen,
    locale,
    banglaEnabled,
    setLocale,
    t,
    activeCustomer,
    setIsAccountOpen,
  } = useStore();
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [logoImgError, setLogoImgError] = useState(false);
  const exploreRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setLogoImgError(false);
  }, [settings.logoUrl]);

  const menuTree = useMemo(
    () => buildMenuTree(settings.navigationItems, { enabledOnly: true }),
    [settings.navigationItems]
  );

  // Keep desktop top bar single-line and uncluttered (max 5 pinned root links + Explore dropdown)
  const pinnedTopNodes = useMemo(
    () => menuTree.filter((node) => node.item.pinnedInTopBar).slice(0, 5),
    [menuTree]
  );

  const exploreNodes = useMemo(() => {
    const pinnedIds = new Set(pinnedTopNodes.map((n) => n.item.id));
    return menuTree.filter((node) => !pinnedIds.has(node.item.id));
  }, [menuTree, pinnedTopNodes]);

  useEffect(() => {
    if (!exploreOpen && !openDropdownId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exploreRef.current && !exploreRef.current.contains(e.target as Node)) {
        setExploreOpen(false);
      }
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdownId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExploreOpen(false);
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [exploreOpen, openDropdownId]);

  const handleNavClick = (view: StoreView) => {
    navigateToView(view);
    setMobileMenuOpen(false);
    setExploreOpen(false);
    setOpenDropdownId(null);
  };

  const handleMenuItemSelect = (item: NavigationItemConfig) => {
    setMobileMenuOpen(false);
    setExploreOpen(false);
    setOpenDropdownId(null);
    const custom = item.customUrl?.trim();
    if (custom && isSafeNavigationHref(custom)) {
      navigateToTarget(custom);
      return;
    }
    navigateToView(item.target);
  };

  const getItemLabel = (label: string, labelBn: string) =>
    pickLocalized(label, labelBn, locale, banglaEnabled);

  const isNavItemActive = (item: NavigationItemConfig): boolean => {
    if (item.customUrl?.trim()) return false;
    return (
      activeView === item.target ||
      (item.target === 'categories' && activeView === 'category-detail') ||
      (item.target === 'brands' && activeView === 'brand-detail') ||
      (item.target === 'skin-types' && activeView === 'skin-type-detail') ||
      (item.target === 'skin-concerns' && activeView === 'skin-concern-detail')
    );
  };

  const renderLinkOrButton = (
    item: NavigationItemConfig,
    className: string,
    children: React.ReactNode,
    isActive = false
  ) => {
    const custom = item.customUrl?.trim();
    if (custom && /^https?:\/\//i.test(custom) && isSafeNavigationHref(custom)) {
      return (
        <a
          href={custom}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            setMobileMenuOpen(false);
            setExploreOpen(false);
            setOpenDropdownId(null);
          }}
          className={className}
        >
          {children}
        </a>
      );
    }
    return (
      <button
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => handleMenuItemSelect(item)}
        className={className}
      >
        {children}
      </button>
    );
  };

  const renderNestedDropdownItems = (nodes: NavigationTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const active = isNavItemActive(node.item);
      const padClass = depth === 0 ? 'px-3' : depth === 1 ? 'pl-6 pr-3' : 'pl-9 pr-3';
      return (
        <div key={node.item.id}>
          {renderLinkOrButton(
            node.item,
            `flex w-full items-center justify-between rounded-lg ${padClass} py-2 text-left text-xs font-medium transition-colors ${
              active
                ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
            }`,
            <span>
              {depth > 0 ? '↳ ' : ''}
              {getItemLabel(node.item.label, node.item.labelBn)}
            </span>
          )}
          {node.children.length > 0 && renderNestedDropdownItems(node.children, depth + 1)}
        </div>
      );
    });

  const renderMobileMenuNodes = (nodes: NavigationTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const active = isNavItemActive(node.item);
      const padClass = depth === 0 ? 'px-3' : depth === 1 ? 'pl-7 pr-3' : 'pl-11 pr-3';
      return (
        <div key={node.item.id}>
          {renderLinkOrButton(
            node.item,
            `flex min-h-[44px] w-full items-center justify-between rounded-lg ${padClass} text-left text-sm font-medium transition-colors ${
              active
                ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
            }`,
            <span>
              {depth > 0 ? '↳ ' : ''}
              {getItemLabel(node.item.label, node.item.labelBn)}
            </span>
          )}
          {node.children.length > 0 && renderMobileMenuNodes(node.children, depth + 1)}
        </div>
      );
    });

  const announcementMessage = pickLocalized(
    settings.announcementText,
    settings.announcementTextBn,
    locale,
    banglaEnabled
  );

  return (
    <>
      {/* Slim Utility Announcement Strip */}
      <div className="border-b border-[#E9A3BD]/35 bg-[var(--jc-accent-wash)] px-4 py-1.5 text-xs text-[var(--jc-heading)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            {banglaEnabled && (
              <button
                type="button"
                onClick={() => setLocale(locale === 'en' ? 'bn' : 'en')}
                className="rounded border border-[#E9A3BD] bg-[var(--jc-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
                aria-label="Switch language between English and Bangla"
              >
                {locale === 'en' ? 'বাংলা' : 'English'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAccountOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[var(--jc-heading)] hover:text-[var(--jc-link-hover)]"
            >
              <User className="h-3 w-3" aria-hidden="true" />
              <span>{activeCustomer ? activeCustomer.fullName.split(' ')[0] : t.nav.account}</span>
            </button>
            {settings.wishlistEnabled && (
              <button
                type="button"
                onClick={openWishlistView}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[var(--jc-heading)] hover:text-[var(--jc-link-hover)] tabular-nums"
              >
                <Heart className="h-3 w-3" aria-hidden="true" />
                <span>
                  {t.catalog.saved} ({wishlist.length})
                </span>
              </button>
            )}
          </div>

          {settings.showAnnouncement && !announcementDismissed && announcementMessage ? (
            <p className="truncate text-center font-medium tracking-wide">{announcementMessage}</p>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('track-order')}
              className="hidden md:inline-flex text-[11px] font-medium text-[var(--jc-heading)] hover:text-[var(--jc-link-hover)] whitespace-nowrap"
            >
              {t.nav.trackOrder}
            </button>
            {settings.showAnnouncement && !announcementDismissed && (
              <button
                type="button"
                onClick={() => setAnnouncementDismissed(true)}
                aria-label="Dismiss announcement"
                className="shrink-0 rounded p-1 text-[var(--jc-heading)]/75 transition-colors hover:text-[var(--jc-heading)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E9DCE2] bg-[var(--jc-header-bg)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Brand Logo or Single-line Wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex items-center gap-2 font-editorial text-2xl font-semibold tracking-tight text-[var(--jc-heading)] whitespace-nowrap shrink-0"
          >
            {settings.logoUrl && !logoImgError ? (
              <img
                src={settings.logoUrl}
                alt={settings.storeName}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgError(true)}
                className="h-9 w-auto max-w-[160px] object-contain"
              />
            ) : (
              <span>{settings.storeName}</span>
            )}
          </button>

          {/* Zone 2: Admin-Managed Single-Line Nav Links + Submenus + Explore Dropdown */}
          <nav
            ref={navRef}
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--jc-paragraph)]"
            aria-label="Primary navigation"
          >
            {pinnedTopNodes.map((node) => {
              const { item, children } = node;
              const isActive = isNavItemActive(item);
              const hasChildren = children.length > 0;
              const isDropdownOpen = openDropdownId === item.id;

              if (!hasChildren) {
                return (
                  <div key={item.id} className="relative shrink-0">
                    {renderLinkOrButton(
                      item,
                      `relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                        isActive
                          ? 'font-semibold text-[var(--jc-heading)]'
                          : 'text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)]'
                      }`,
                      <>
                        {getItemLabel(item.label, item.labelBn)}
                        {isActive && (
                          <span
                            className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--jc-accent)]"
                            aria-hidden="true"
                          />
                        )}
                      </>,
                      isActive
                    )}
                  </div>
                );
              }

              return (
                <div key={item.id} className="relative flex items-center gap-1 shrink-0">
                  {renderLinkOrButton(
                    item,
                    `relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                      isActive
                        ? 'font-semibold text-[var(--jc-heading)]'
                        : 'text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)]'
                    }`,
                    <>
                      {getItemLabel(item.label, item.labelBn)}
                      {isActive && (
                        <span
                          className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--jc-accent)]"
                          aria-hidden="true"
                        />
                      )}
                    </>,
                    isActive
                  )}
                  <button
                    type="button"
                    aria-expanded={isDropdownOpen}
                    aria-haspopup="menu"
                    aria-label={`Toggle ${item.label} submenu`}
                    onClick={() =>
                      setOpenDropdownId((prev) => (prev === item.id ? null : item.id))
                    }
                    className="rounded p-0.5 text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)]"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        isDropdownOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isDropdownOpen && (
                    <div
                      role="menu"
                      className="absolute top-full left-0 z-50 mt-2 w-56 rounded-xl border border-[#E9DCE2] bg-[var(--jc-header-bg)] p-2 shadow-lg"
                    >
                      {renderNestedDropdownItems(children)}
                    </div>
                  )}
                </div>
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
                    ? 'font-semibold text-[var(--jc-heading)]'
                    : 'text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)]'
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
                  className="absolute top-full left-0 z-50 mt-2 w-64 rounded-xl border border-[#E9DCE2] bg-[var(--jc-header-bg)] p-2 shadow-lg"
                >
                  {renderNestedDropdownItems(exploreNodes)}

                  <div className="my-1.5 border-t border-[#E9DCE2]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('skin-guide')}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                      activeView === 'skin-guide'
                        ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                        : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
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
                        ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                        : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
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
                        ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                        : 'text-[var(--jc-paragraph)] hover:bg-[#F2F0F1] hover:text-[var(--jc-heading)]'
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
                setOpenDropdownId(null);
                openSearchResults('');
              }}
              aria-label="Open product search"
              className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors ${
                activeView === 'search'
                  ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]'
                  : 'border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]'
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--jc-btn-bg)] px-4 py-2 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors duration-150 hover:bg-[var(--jc-btn-hover)] whitespace-nowrap shrink-0"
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
              aria-controls="mobile-nav-drawer"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Navigation (renders hierarchical admin-enabled nav tree + utilities) */}
        {mobileMenuOpen && (
          <div
            id="mobile-nav-drawer"
            className="max-h-[75vh] overflow-y-auto border-t border-[#E9DCE2] bg-[var(--jc-header-bg)] px-4 py-3 md:hidden"
          >
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              {renderMobileMenuNodes(menuTree)}

              <div className="my-1 border-t border-[#E9DCE2]" />

              <button
                type="button"
                onClick={() => handleNavClick('skin-guide')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'skin-guide'
                    ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                    : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
                }`}
              >
                {t.nav.skinGuide}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('track-order')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'track-order'
                    ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                    : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
                }`}
              >
                {t.nav.trackOrder}
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('faq')}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                  activeView === 'faq'
                    ? 'bg-[var(--jc-accent-wash)] font-semibold text-[var(--jc-heading)]'
                    : 'text-[var(--jc-heading)] hover:bg-[#F2F0F1]'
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
                  className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-left text-sm font-medium text-[var(--jc-heading)] hover:bg-[#F2F0F1]"
                >
                  <span>{t.catalog.saved}</span>
                  <span className="text-xs text-[var(--jc-paragraph)] tabular-nums">
                    {wishlist.length}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsAccountOpen(true);
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-[var(--jc-heading)] hover:bg-[#F2F0F1]"
              >
                <User className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>{activeCustomer ? activeCustomer.fullName : t.nav.account}</span>
              </button>

              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className="flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium text-[var(--jc-paragraph)] hover:bg-[#F2F0F1]"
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
