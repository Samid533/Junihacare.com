import { Heart, Home, ShoppingBag, Sparkles, User } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export function MobileBottomNav() {
  const {
    settings,
    activeView,
    navigateToView,
    openCatalogView,
    openWishlistView,
    cartCount,
    wishlist,
    setIsCartOpen,
    setIsAccountOpen,
    activeCustomer,
    t,
  } = useStore();

  const isHomeActive = activeView === 'home';
  const isShopActive =
    activeView === 'shop' ||
    activeView === 'categories' ||
    activeView === 'category-detail' ||
    activeView === 'new-arrivals' ||
    activeView === 'best-sellers';
  const isWishlistActive = activeView === 'wishlist';

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E9A3BD]/40 bg-[var(--jc-header-bg)]/95 px-2 py-1 backdrop-blur-md md:hidden"
    >
      <div
        className={`mx-auto grid max-w-md gap-1 ${
          settings.wishlistEnabled ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        <button
          type="button"
          onClick={() => navigateToView('home')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
            isHomeActive
              ? 'font-semibold text-[var(--jc-accent)]'
              : 'text-[var(--jc-heading)]'
          }`}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span>{t.nav.home}</span>
        </button>

        <button
          type="button"
          onClick={openCatalogView}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
            isShopActive
              ? 'font-semibold text-[var(--jc-accent)]'
              : 'text-[var(--jc-heading)]'
          }`}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{t.nav.shop}</span>
        </button>

        {settings.wishlistEnabled && (
          <button
            type="button"
            onClick={openWishlistView}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
              isWishlistActive
                ? 'font-semibold text-[var(--jc-accent)]'
                : 'text-[var(--jc-heading)]'
            }`}
          >
            <div className="relative">
              <Heart
                className={`h-4 w-4 ${isWishlistActive ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              {wishlist.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--jc-accent-wash)] px-1 text-[9px] font-bold text-[var(--jc-heading)] tabular-nums">
                  {wishlist.length}
                </span>
              )}
            </div>
            <span>{t.catalog.saved}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-[var(--jc-heading)] transition-colors hover:text-[var(--jc-accent)]"
        >
          <div className="relative">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--jc-btn-bg)] px-1 text-[9px] font-bold text-[var(--jc-btn-text)] tabular-nums">
                {cartCount}
              </span>
            )}
          </div>
          <span>Cart</span>
        </button>

        <button
          type="button"
          onClick={() => setIsAccountOpen(true)}
          className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-[var(--jc-heading)] transition-colors hover:text-[var(--jc-accent)]"
        >
          <User className="h-4 w-4" aria-hidden="true" />
          <span>{activeCustomer ? activeCustomer.fullName.split(' ')[0] : t.nav.account}</span>
        </button>
      </div>
    </nav>
  );
}
