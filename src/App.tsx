import { CheckCircle2, Info, X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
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
import { ComboOffersSection } from './components/ComboOffersSection';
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
import { StoreProvider, useStore } from './context/StoreContext';
import { buildPageSeoPayload } from './utils/seoHelpers';
import {
  getBannersForPosition,
  isSafeNavigationHref,
  pickLocalized,
} from './utils/websiteHelpers';

const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);
const CustomerAccountModal = lazy(() =>
  import('./components/CustomerAccountModal').then((m) => ({ default: m.CustomerAccountModal }))
);
const ProductDetailModal = lazy(() =>
  import('./components/ProductDetailModal').then((m) => ({ default: m.ProductDetailModal }))
);

function upsertMetaTag(
  selectorAttr: 'name' | 'property',
  attrValue: string,
  content: string
) {
  let tag = document.head.querySelector(
    `meta[${selectorAttr}="${attrValue}"]`
  ) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(selectorAttr, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function removeMetaTag(selectorAttr: 'name' | 'property', attrValue: string) {
  const existing = document.head.querySelector(`meta[${selectorAttr}="${attrValue}"]`);
  if (existing) existing.remove();
}

function StorefrontSeoSync() {
  const {
    products,
    categories,
    brands,
    skinTypes,
    skinConcerns,
    reviews,
    settings,
    locale,
    banglaEnabled,
    activeView,
    selectedProduct,
    selectedCategorySlug,
    selectedBrandSlug,
    selectedSkinTypeSlug,
    selectedSkinConcernSlug,
    filters,
    savedOnly,
  } = useStore();

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const origin = window.location.origin;
    let pathname = '/';
    if (selectedProduct) {
      pathname = `/products/${encodeURIComponent(selectedProduct.slug)}`;
    } else if (activeView === 'category-detail' && selectedCategorySlug) {
      pathname = `/categories/${encodeURIComponent(selectedCategorySlug)}`;
    } else if (activeView === 'brand-detail' && selectedBrandSlug) {
      pathname = `/brands/${encodeURIComponent(selectedBrandSlug)}`;
    } else if (activeView === 'skin-type-detail' && selectedSkinTypeSlug) {
      pathname = `/skin-types/${encodeURIComponent(selectedSkinTypeSlug)}`;
    } else if (activeView === 'skin-concern-detail' && selectedSkinConcernSlug) {
      pathname = `/skin-concerns/${encodeURIComponent(selectedSkinConcernSlug)}`;
    } else if (activeView !== 'home') {
      pathname = `/${activeView}`;
    }

    const queryParams: Record<string, string> = {};
    if (filters.category !== 'All') queryParams.category = filters.category;
    if (filters.brand !== 'All') queryParams.brand = filters.brand;
    if (filters.skinType !== 'All') queryParams.skinType = filters.skinType;
    if (filters.concern !== 'All') queryParams.concern = filters.concern;
    if (filters.minPrice.trim()) queryParams.minPrice = filters.minPrice.trim();
    if (filters.maxPrice.trim()) queryParams.maxPrice = filters.maxPrice.trim();
    if (filters.availability !== 'all') queryParams.availability = filters.availability;
    if (filters.sortBy !== 'featured') queryParams.sort = filters.sortBy;
    if (filters.search.trim()) queryParams.q = filters.search.trim();
    if (savedOnly) queryParams.saved = '1';

    const seo = buildPageSeoPayload({
      state: {
        products,
        categories,
        brands,
        skinTypes,
        skinConcerns,
        reviews,
        settings,
      },
      pathname,
      queryParams,
      origin,
      locale,
      activeViewOverride: activeView,
    });

    document.documentElement.lang = locale === 'bn' && banglaEnabled ? 'bn' : 'en';
    document.title = seo.title;

    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'robots', seo.robots);
    upsertMetaTag('property', 'og:type', seo.ogType);
    upsertMetaTag('property', 'og:site_name', seo.ogSiteName);
    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag('property', 'og:url', seo.canonicalUrl);
    upsertMetaTag('property', 'og:image', seo.ogImage);
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', seo.title);
    upsertMetaTag('name', 'twitter:description', seo.description);
    upsertMetaTag('name', 'twitter:image', seo.ogImage);

    if (seo.ogType === 'product' && typeof seo.priceBdt === 'number') {
      upsertMetaTag('property', 'product:price:amount', String(seo.priceBdt));
      upsertMetaTag('property', 'product:price:currency', 'BDT');
    } else {
      removeMetaTag('property', 'product:price:amount');
      removeMetaTag('property', 'product:price:currency');
    }

    let canonicalEl = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', seo.canonicalUrl);

    // Replace static/SSR JSON-LD blocks cleanly so structured data always matches active route
    const existingSchemas = document.head.querySelectorAll('script[type="application/ld+json"]');
    existingSchemas.forEach((node) => node.remove());

    for (const schema of seo.jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    }
  }, [
    products,
    categories,
    brands,
    skinTypes,
    skinConcerns,
    reviews,
    settings,
    locale,
    banglaEnabled,
    activeView,
    selectedProduct,
    selectedCategorySlug,
    selectedBrandSlug,
    selectedSkinTypeSlug,
    selectedSkinConcernSlug,
    filters,
    savedOnly,
  ]);

  return null;
}

function StorefrontShell() {
  const {
    activeView,
    settings,
    locale,
    banglaEnabled,
    navigateToTarget,
    toast,
    dismissToast,
    selectedProduct,
    isCartOpen,
    isCheckoutOpen,
    isAccountOpen,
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
    <MotionConfig reducedMotion="user">
      <StorefrontSeoSync />
      <div className="flex min-h-screen flex-col bg-[var(--jc-bg)] pb-16 text-[var(--jc-heading)] md:pb-0">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-[var(--jc-primary)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>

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
                  <span className="hidden text-white/90 sm:inline">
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
                onClick={() =>
                  setDismissedPromoStripIds((prev) => [...prev, activePromoStrip.id])
                }
                aria-label="Dismiss promotional banner"
                className="shrink-0 rounded p-1 text-white/85 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <Header />

        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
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
          {activeView === 'admin' && (
            <Suspense
              fallback={
                <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-[var(--jc-paragraph)]">
                  Loading administration console...
                </div>
              }
            >
              <AdminDashboard />
            </Suspense>
          )}
        </main>

        <Footer />
        <MobileBottomNav />

        {/* On-Demand Lazy Overlays & Modals (minimizes initial JS payload) */}
        {selectedProduct && (
          <Suspense fallback={null}>
            <ProductDetailModal />
          </Suspense>
        )}
        {isCartOpen && (
          <Suspense fallback={null}>
            <CartDrawer />
          </Suspense>
        )}
        {isCheckoutOpen && (
          <Suspense fallback={null}>
            <CheckoutModal />
          </Suspense>
        )}
        {isAccountOpen && (
          <Suspense fallback={null}>
            <CustomerAccountModal />
          </Suspense>
        )}

        {/* Accessible Non-Blocking Toast Notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-4 bottom-20 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border border-[#E9A3BD]/40 bg-[#57243F] px-4 py-3 text-xs font-medium text-white shadow-xl sm:right-6 sm:bottom-6"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F8DDE9]" aria-hidden="true" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[#F8DDE9]" aria-hidden="true" />
            )}
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="rounded p-1 text-white/85 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <StorefrontShell />
    </StoreProvider>
  );
}
