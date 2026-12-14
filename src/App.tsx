import { CheckCircle2, Info, X } from 'lucide-react';
import { useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import {
  BestSellersPage,
  BrandDetailPage,
  CategoriesDirectoryPage,
  CategoryDetailPage,
  ComboOffersPage,
  NewArrivalsPage,
  SearchResultsPage,
  ShopAllPage,
  SkinConcernDetailPage,
  SkinConcernsDirectoryPage,
  SkinTypeDetailPage,
  SkinTypesDirectoryPage,
  WishlistPage,
} from './components/CatalogDiscoveryPages';
import { CatalogSection } from './components/CatalogSection';
import { CheckoutModal } from './components/CheckoutModal';
import { ComboOffersSection } from './components/ComboOffersSection';
import { CustomerAccountModal } from './components/CustomerAccountModal';
import {
  BrandsDirectoryView,
  SkinGuideView,
  StoryPromiseSection,
} from './components/DiscoveryViews';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import {
  HomeBeautyTipsSection,
  HomeBestSellersSection,
  HomeBrandsSection,
  HomeCategoriesSection,
  HomeNewArrivalsSection,
  HomePromoBannerSection,
  HomeReviewsSection,
  HomeSearchSection,
  HomeSkinConcernsSection,
  HomeSkinTypesSection,
} from './components/HomeSections';
import { AboutUsPage, ContactUsPage, FaqPage, PolicyPage } from './components/InfoAndPolicyPages';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OrderTrackerView } from './components/OrderTrackerView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { StoreProvider, useStore } from './context/StoreContext';
import {
  getBannersForPosition,
  isSafeNavigationHref,
  pickLocalized,
} from './utils/websiteHelpers';

function StorefrontShell() {
  const {
    activeView,
    settings,
    locale,
    banglaEnabled,
    navigateToTarget,
    toast,
    dismissToast,
  } = useStore();
  const [dismissedPromoStripIds, setDismissedPromoStripIds] = useState<string[]>([]);

  const orderedHomepageSections = [...settings.homepageSections]
    .filter((s) => s.enabled)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const promoStripBanners = getBannersForPosition(settings.banners, 'promo-strip').filter(
    (b) => !dismissedPromoStripIds.includes(b.id)
  );
  const activePromoStrip = promoStripBanners[0];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--jc-bg)] pb-16 text-[var(--jc-heading)] md:pb-0">
      {activePromoStrip && (
        <div className="border-b border-[#E9A3BD]/40 bg-[var(--jc-primary)] px-4 py-2 text-xs text-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-2 text-center">
              <span className="font-semibold">
                {pickLocalized(
                  activePromoStrip.title,
                  activePromoStrip.titleBn,
                  locale,
                  banglaEnabled
                )}
              </span>
              {(activePromoStrip.subtitle || activePromoStrip.subtitleBn) && (
                <span className="hidden text-white/85 sm:inline">
                  —{' '}
                  {pickLocalized(
                    activePromoStrip.subtitle,
                    activePromoStrip.subtitleBn,
                    locale,
                    banglaEnabled
                  )}
                </span>
              )}
              {(activePromoStrip.ctaText || activePromoStrip.ctaTextBn) &&
                activePromoStrip.ctaUrl &&
                isSafeNavigationHref(activePromoStrip.ctaUrl) &&
                (/^https?:\/\//i.test(activePromoStrip.ctaUrl) ? (
                  <a
                    href={activePromoStrip.ctaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded bg-[var(--jc-btn-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
                  >
                    {pickLocalized(
                      activePromoStrip.ctaText,
                      activePromoStrip.ctaTextBn,
                      locale,
                      banglaEnabled
                    )}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateToTarget(activePromoStrip.ctaUrl)}
                    className="rounded bg-[var(--jc-btn-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
                  >
                    {pickLocalized(
                      activePromoStrip.ctaText,
                      activePromoStrip.ctaTextBn,
                      locale,
                      banglaEnabled
                    )}
                  </button>
                ))}
            </div>
            <button
              type="button"
              onClick={() => setDismissedPromoStripIds((prev) => [...prev, activePromoStrip.id])}
              aria-label="Dismiss promotional banner"
              className="shrink-0 rounded p-1 text-white/80 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <Header />

      <main className="flex-1">
        {activeView === 'home' &&
          orderedHomepageSections.map((sec) => {
            switch (sec.id) {
              case 'search':
                return <HomeSearchSection key={sec.id} sectionConfig={sec} />;
              case 'hero':
                return <HeroSection key={sec.id} sectionConfig={sec} />;
              case 'categories':
                return <HomeCategoriesSection key={sec.id} sectionConfig={sec} />;
              case 'brands':
                return <HomeBrandsSection key={sec.id} sectionConfig={sec} />;
              case 'best-sellers':
                return <HomeBestSellersSection key={sec.id} sectionConfig={sec} />;
              case 'new-arrivals':
                return <HomeNewArrivalsSection key={sec.id} sectionConfig={sec} />;
              case 'combos':
                return <ComboOffersSection key={sec.id} sectionConfig={sec} />;
              case 'skin-types':
                return <HomeSkinTypesSection key={sec.id} sectionConfig={sec} />;
              case 'skin-concerns':
                return <HomeSkinConcernsSection key={sec.id} sectionConfig={sec} />;
              case 'promo-banner':
                return <HomePromoBannerSection key={sec.id} sectionConfig={sec} />;
              case 'why-choose':
              case 'story':
                return <StoryPromiseSection key={sec.id} sectionConfig={sec} />;
              case 'reviews':
                return <HomeReviewsSection key={sec.id} sectionConfig={sec} />;
              case 'beauty-tips':
                return <HomeBeautyTipsSection key={sec.id} sectionConfig={sec} />;
              case 'catalog':
                return (
                  <CatalogSection
                    key={sec.id}
                    sectionConfig={sec}
                    enablePagination={false}
                  />
                );
              default:
                return null;
            }
          })}
        {activeView === 'shop' && <ShopAllPage />}
        {activeView === 'categories' && <CategoriesDirectoryPage />}
        {activeView === 'category-detail' && <CategoryDetailPage />}
        {activeView === 'skin-types' && <SkinTypesDirectoryPage />}
        {activeView === 'skin-type-detail' && <SkinTypeDetailPage />}
        {activeView === 'skin-concerns' && <SkinConcernsDirectoryPage />}
        {activeView === 'skin-concern-detail' && <SkinConcernDetailPage />}
        {activeView === 'brands' && <BrandsDirectoryView />}
        {activeView === 'brand-detail' && <BrandDetailPage />}
        {activeView === 'combos' && <ComboOffersPage />}
        {activeView === 'new-arrivals' && <NewArrivalsPage />}
        {activeView === 'best-sellers' && <BestSellersPage />}
        {activeView === 'search' && <SearchResultsPage />}
        {activeView === 'wishlist' && <WishlistPage />}
        {activeView === 'skin-guide' && <SkinGuideView />}
        {activeView === 'track-order' && <OrderTrackerView />}
        {activeView === 'about' && <AboutUsPage />}
        {activeView === 'contact' && <ContactUsPage />}
        {activeView === 'faq' && <FaqPage />}
        {activeView === 'privacy' && <PolicyPage type="privacy" />}
        {activeView === 'terms' && <PolicyPage type="terms" />}
        {activeView === 'shipping' && <PolicyPage type="shipping" />}
        {activeView === 'returns' && <PolicyPage type="returns" />}
        {activeView === 'admin' && <AdminDashboard />}
      </main>

      <Footer />
      <MobileBottomNav />

      {/* Overlays & Modals */}
      <ProductDetailModal />
      <CartDrawer />
      <CheckoutModal />
      <CustomerAccountModal />

      {/* Accessible Non-Blocking Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-[#E9A3BD]/40 bg-[#57243F] px-4 py-3 text-xs font-medium text-white shadow-xl sm:right-6 sm:bottom-6"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F8DDE9]" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[#F8DDE9]" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="rounded p-1 text-white/75 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <StorefrontShell />
    </StoreProvider>
  );
}
