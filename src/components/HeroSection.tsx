import { ArrowRight, ChevronLeft, ChevronRight, ShieldCheck, Sparkles, Truck, Wallet } from 'lucide-react';
import { useState } from 'react';
import { HERO_IMAGE_PATH } from '../data/seedCatalog';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';
import {
  getBannersForPosition,
  isSafeNavigationHref,
  pickLocalized,
} from '../utils/websiteHelpers';

export function HeroSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const {
    openCatalogView,
    setActiveView,
    navigateToTarget,
    openCategoryBySlug,
    activeCategories,
    settings,
    locale,
    banglaEnabled,
    t,
  } = useStore();
  const [bannerIndex, setBannerIndex] = useState(0);

  const heroBanners = getBannersForPosition(settings.banners, 'hero');
  const activeBanner =
    heroBanners.length > 0 ? heroBanners[bannerIndex % heroBanners.length] : undefined;

  const featuredRootCategories = activeCategories.filter((c) => !c.parentId).slice(0, 4);
  const quickCategories =
    featuredRootCategories.length > 0 ? featuredRootCategories : activeCategories.slice(0, 4);

  const sectionTitleEn = sectionConfig?.title?.trim() || settings.heroHeadline;
  const sectionTitleBn = sectionConfig?.titleBn?.trim() || settings.heroHeadlineBn;
  const heroTitle = activeBanner
    ? pickLocalized(
        activeBanner.title || sectionTitleEn,
        activeBanner.titleBn || sectionTitleBn,
        locale,
        banglaEnabled
      )
    : pickLocalized(sectionTitleEn, sectionTitleBn, locale, banglaEnabled);

  const sectionSubEn = sectionConfig?.subtitle?.trim() || settings.heroSubtitle;
  const sectionSubBn = sectionConfig?.subtitleBn?.trim() || settings.heroSubtitleBn;
  const heroSubtitle = activeBanner
    ? pickLocalized(
        activeBanner.subtitle || sectionSubEn,
        activeBanner.subtitleBn || sectionSubBn,
        locale,
        banglaEnabled
      )
    : pickLocalized(sectionSubEn, sectionSubBn, locale, banglaEnabled);

  const heroCtaLabel = activeBanner
    ? pickLocalized(
        activeBanner.ctaText || sectionConfig?.ctaLabel?.trim() || t.hero.shopCta,
        activeBanner.ctaTextBn || sectionConfig?.ctaLabelBn?.trim(),
        locale,
        banglaEnabled
      )
    : pickLocalized(
        sectionConfig?.ctaLabel?.trim() || t.hero.shopCta,
        sectionConfig?.ctaLabelBn?.trim(),
        locale,
        banglaEnabled
      );

  const desktopImage =
    activeBanner?.desktopImageUrl?.trim() ||
    sectionConfig?.bannerImageUrl?.trim() ||
    HERO_IMAGE_PATH;
  const mobileImage = activeBanner?.mobileImageUrl?.trim() || desktopImage;

  const handlePrimaryCta = () => {
    const bannerTarget = activeBanner?.ctaUrl?.trim();
    if (bannerTarget && isSafeNavigationHref(bannerTarget)) {
      navigateToTarget(bannerTarget);
      return;
    }
    if (sectionConfig?.ctaTarget?.trim()) {
      navigateToTarget(sectionConfig.ctaTarget);
      return;
    }
    const el = document.getElementById('catalog-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      openCatalogView();
    }
  };

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:py-14">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Editorial Copy Column */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--jc-paragraph)]">
              <span>{t.hero.locationTag}</span>
            </div>

            <h1 className="font-editorial text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-[var(--jc-heading)] sm:text-5xl lg:text-[3.5rem]">
              {heroTitle}
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--jc-paragraph)]">
              {heroSubtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--jc-btn-bg)] px-6 py-3 text-sm font-semibold text-[var(--jc-btn-text)] shadow-xs transition-colors duration-150 hover:bg-[var(--jc-btn-hover)] whitespace-nowrap shrink-0"
              >
                <span>{heroCtaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setActiveView('skin-guide')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#E9A3BD] bg-[var(--jc-card-bg)] px-5 py-3 text-sm font-medium text-[var(--jc-heading)] transition-colors duration-150 hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)] whitespace-nowrap shrink-0"
              >
                <span>{t.hero.skinMatchCta}</span>
              </button>
            </div>

            {/* Quick Category Jump Links */}
            <div className="mt-8 border-t border-[#E9DCE2] pt-5">
              <p className="mb-2.5 text-xs font-medium text-[var(--jc-paragraph)]">
                {t.hero.popularDepartments}
              </p>
              <div className="flex flex-wrap gap-2">
                {quickCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openCategoryBySlug(cat.slug)}
                    className="rounded-md border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 py-1.5 text-xs font-medium text-[var(--jc-heading)] transition-colors hover:border-[var(--jc-accent)] hover:bg-[var(--jc-accent-wash)] whitespace-nowrap"
                  >
                    {pickLocalized(cat.name, cat.nameBn, locale, banglaEnabled)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Editorial Photography Column */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-secondary)] shadow-xs sm:min-h-[340px]">
              <picture>
                <source media="(max-width: 639px)" srcSet={mobileImage} />
                <img
                  src={desktopImage}
                  alt={heroTitle || 'Juniha Care curated skincare and cosmetics editorial showcase'}
                  width={800}
                  height={600}
                  decoding="async"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover lg:h-full"
                />
              </picture>
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#57243F]/30 via-transparent to-transparent"
                aria-hidden="true"
              />

              {heroBanners.length > 1 && (
                <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-1 shadow-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setBannerIndex((prev) => (prev - 1 + heroBanners.length) % heroBanners.length)
                    }
                    aria-label="Previous hero banner"
                    className="rounded p-0.5 text-[var(--jc-heading)] hover:text-[var(--jc-accent)]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-[10px] font-semibold text-[var(--jc-heading)] tabular-nums">
                    {(bannerIndex % heroBanners.length) + 1}/{heroBanners.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBannerIndex((prev) => (prev + 1) % heroBanners.length)}
                    aria-label="Next hero banner"
                    className="rounded p-0.5 text-[var(--jc-heading)] hover:text-[var(--jc-accent)]"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 rounded-xl border border-[#E9A3BD]/30 bg-[var(--jc-bg)]/95 px-4 py-3 backdrop-blur-sm">
                <div>
                  <p className="text-xs font-medium text-[var(--jc-paragraph)]">
                    {t.hero.featuredEdit}
                  </p>
                  <p className="text-sm font-semibold text-[var(--jc-heading)]">
                    Glass-Skin Serums &amp; Velvet Lip Tints
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  className="shrink-0 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline whitespace-nowrap"
                >
                  {t.hero.browseNow}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column Storefront Trust Strip below Hero Split */}
        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#E9DCE2] pt-6 lg:grid-cols-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--jc-heading)]">{t.hero.trust1Title}</p>
              <p className="text-xs text-[var(--jc-paragraph)]">{t.hero.trust1Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--jc-heading)]">{t.hero.trust2Title}</p>
              <p className="text-xs text-[var(--jc-paragraph)]">{t.hero.trust2Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--jc-heading)]">{t.hero.trust3Title}</p>
              <p className="text-xs text-[var(--jc-paragraph)]">{t.hero.trust3Sub}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[var(--jc-heading)]">{t.hero.trust4Title}</p>
              <p className="text-xs text-[var(--jc-paragraph)]">{t.hero.trust4Sub}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
