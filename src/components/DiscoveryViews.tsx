import { ArrowRight, CheckCircle2, ExternalLink, Globe2, Search, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { productMatchesBrand } from '../utils/brandHelpers';
import {
  productMatchesSkinConcern,
  productMatchesSkinType,
} from '../utils/skinTaxonomyHelpers';
import { pickLocalized } from '../utils/websiteHelpers';
import { HomepageSectionConfig } from '../types/store';
import { ProductCard } from './ProductCard';

export function StoryPromiseSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { navigateToTarget, locale, banglaEnabled } = useStore();
  const title =
    pickLocalized(sectionConfig?.title, sectionConfig?.titleBn, locale, banglaEnabled) ||
    'Verified Origin, Stored Cool in Dhaka.';
  const subtitle =
    pickLocalized(sectionConfig?.subtitle, sectionConfig?.subtitleBn, locale, banglaEnabled) ||
    'Every serum, sunscreen, and lip tint on our shelves is sourced through authorized Korean, European, and North American distributors—air-freighted in temperature-safe batches and stored inside our climate-controlled Banani studio.';
  const ctaText = pickLocalized(
    sectionConfig?.ctaLabel,
    sectionConfig?.ctaLabelBn,
    locale,
    banglaEnabled
  );

  return (
    <section className="border-t border-[#E9DCE2] bg-[var(--jc-secondary)]/45">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[var(--jc-accent)]">The Juniha Care Standard</p>
            <h2 className="font-editorial mt-2 text-3xl font-semibold text-[var(--jc-heading)] sm:text-4xl">
              {title}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--jc-paragraph)]">{subtitle}</p>
            {ctaText && (
              <button
                type="button"
                onClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'about')}
                className="mt-5 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
              >
                <span>{ctaText}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-5">
              <p className="font-editorial text-2xl font-semibold text-[var(--jc-accent)]">
                01. Authentic
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                Original manufacturer batch codes remain intact on every box for independent buyer
                verification.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-5">
              <p className="font-editorial text-2xl font-semibold text-[var(--jc-accent)]">
                02. Fresh
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                Climate-controlled storage protects active Vitamin C, retinoids, and UV filters
                from tropical heat.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-5">
              <p className="font-editorial text-2xl font-semibold text-[var(--jc-accent)]">
                03. Careful
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                Double-cushioned blush-wrap parcels arrive intact across all 64 districts of
                Bangladesh.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function BrandLogoAvatar({
  name,
  logoMark,
  logoUrl,
  sizeClass = 'h-12 w-12 text-lg',
}: {
  name: string;
  logoMark: string;
  logoUrl?: string;
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (logoUrl && !imgFailed) {
    return (
      <span
        className={`flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E9DCE2] bg-white p-1`}
      >
        <img
          src={logoUrl}
          alt={`${name} logo`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-xl border border-[#E9DCE2] bg-[var(--jc-bg)] font-editorial font-semibold text-[var(--jc-heading)]`}
    >
      {logoMark}
    </span>
  );
}

export function BrandsDirectoryView() {
  const {
    activeProducts,
    activeBrands,
    openBrandBySlug,
    navigateToView,
    isCatalogLoading,
    locale,
    banglaEnabled,
    t,
  } = useStore();
  const [brandSearch, setBrandSearch] = useState('');
  const [originFilter, setOriginFilter] = useState('All');

  const origins = useMemo(() => {
    const unique = Array.from(new Set(activeBrands.map((b) => b.origin).filter(Boolean))).sort();
    return ['All', ...unique];
  }, [activeBrands]);

  const brandCards = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return activeBrands
      .filter((b) => {
        if (originFilter !== 'All' && b.origin !== originFilter) return false;
        if (!q) return true;
        return `${b.name} ${b.nameBn ?? ''} ${b.origin} ${b.description} ${b.descriptionBn ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .map((b) => ({
        ...b,
        count: activeProducts.filter((p) => productMatchesBrand(p, b)).length,
      }));
  }, [activeProducts, activeBrands, brandSearch, originFilter]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-4 flex items-center gap-1.5 text-xs text-[var(--jc-paragraph)]">
        <button
          type="button"
          onClick={() => navigateToView('home')}
          className="font-medium hover:text-[var(--jc-accent)] hover:underline"
        >
          {t.nav.home}
        </button>
        <span aria-hidden="true">/</span>
        <span className="font-semibold text-[var(--jc-heading)]">{t.nav.brands}</span>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--jc-accent)]">
            Authorized Global Partners
          </p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            {banglaEnabled && locale === 'bn'
              ? 'আন্তর্জাতিক বিউটি ব্র্যান্ডসমূহ'
              : 'International Brands We Curate'}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            {banglaEnabled && locale === 'bn'
              ? 'যেকোনো ব্র্যান্ড নির্বাচন করে উৎপত্তিস্থল, বিবরণ ও আমাদের স্টকে থাকা আসল পণ্যসমূহ দেখুন।'
              : 'Select any beauty house below to open its dedicated /brands/[slug] showcase with origin notes, in-stock formulations, and ready-to-ship sizes.'}
          </p>
        </div>

        <div className="w-full max-w-sm">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#754C62]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={brandSearch}
              onChange={(e) => setBrandSearch(e.target.value)}
              placeholder="Search Korean, French, US brands..."
              aria-label="Search brands"
              className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] pr-9 pl-10 text-xs text-[var(--jc-heading)] placeholder-[#754C62] focus:border-[var(--jc-accent)] focus:outline-none"
            />
            {brandSearch && (
              <button
                type="button"
                onClick={() => setBrandSearch('')}
                aria-label="Clear brand search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--jc-paragraph)] hover:text-[var(--jc-accent)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Origin Country Filter Strip */}
      {origins.length > 2 && (
        <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1">
          {origins.map((country) => (
            <button
              key={country}
              type="button"
              onClick={() => setOriginFilter(country)}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                originFilter === country
                  ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                  : 'border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:bg-[#F8DDE9]'
              }`}
            >
              {country === 'All' ? `All Origins (${activeBrands.length})` : country}
            </button>
          ))}
        </div>
      )}

      {isCatalogLoading && activeBrands.length === 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)]" />
          ))}
        </div>
      ) : brandCards.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-12 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No brands matched your filter
          </p>
          <button
            type="button"
            onClick={() => {
              setBrandSearch('');
              setOriginFilter('All');
            }}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Show All Brands
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {brandCards.map((item) => {
            const displayName = pickLocalized(item.name, item.nameBn, locale, banglaEnabled);
            const displayDesc = pickLocalized(
              item.description,
              item.descriptionBn,
              locale,
              banglaEnabled
            );
            const hasSafeWebsite =
              item.websiteUrl && /^https?:\/\//i.test(item.websiteUrl);

            return (
              <div
                key={item.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD]"
              >
                {/* Brand Banner & Logo Header */}
                <button
                  type="button"
                  onClick={() => openBrandBySlug(item.slug)}
                  className="text-left focus-visible:outline-none"
                >
                  {item.bannerUrl ? (
                    <div className="relative h-28 w-full overflow-hidden border-b border-[#F2F0F1] bg-[var(--jc-secondary)]/45">
                      <img
                        src={item.bannerUrl}
                        alt={`${displayName} banner`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                      <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between gap-2">
                        <BrandLogoAvatar
                          name={item.name}
                          logoMark={item.logoMark}
                          logoUrl={item.logoUrl}
                          sizeClass="h-11 w-11 text-base"
                        />
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/90 px-2.5 py-1 text-[11px] font-medium text-[#57243F]">
                          <Globe2 className="h-3 w-3 text-[var(--jc-accent)]" aria-hidden="true" />
                          {item.origin}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="flex items-center justify-between border-b border-[#F2F0F1] px-6 py-4"
                      style={{ backgroundColor: item.bannerTone ?? '#EDE9D0' }}
                    >
                      <BrandLogoAvatar
                        name={item.name}
                        logoMark={item.logoMark}
                        logoUrl={item.logoUrl}
                        sizeClass="h-11 w-11 text-base"
                      />
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#754C62]">
                        <Globe2 className="h-3.5 w-3.5 text-[var(--jc-accent)]" aria-hidden="true" />
                        {item.origin}
                      </span>
                    </div>
                  )}

                  <div className="p-6 pb-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--jc-paragraph)]">
                      <span className="font-mono text-[11px] text-[var(--jc-accent)]">
                        /brands/{item.slug}
                      </span>
                      <span className="tabular-nums">
                        {item.count} {item.count === 1 ? 'Product' : 'Products'}
                      </span>
                    </div>
                    <h2 className="font-editorial mt-1.5 text-2xl font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                      {displayName}
                    </h2>
                    {banglaEnabled && item.nameBn && locale === 'en' && (
                      <p className="mt-0.5 text-xs text-[var(--jc-paragraph)]">{item.nameBn}</p>
                    )}
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                      {displayDesc}
                    </p>
                  </div>
                </button>

                <div className="flex items-center justify-between gap-3 px-6 pt-2 pb-5">
                  <button
                    type="button"
                    onClick={() => openBrandBySlug(item.slug)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)]"
                  >
                    <span>Explore {displayName}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </button>

                  {hasSafeWebsite && (
                    <a
                      href={item.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--jc-paragraph)] hover:text-[var(--jc-heading)]"
                    >
                      <span>Official Site</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SkinGuideView() {
  const {
    activeProducts,
    activeSkinTypes,
    activeSkinConcerns,
    browseBySkinProfile,
    navigateToView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const [selectedTypeId, setSelectedTypeId] = useState<string>('');
  const [selectedConcernId, setSelectedConcernId] = useState<string>('');

  const currentTypeRecord = useMemo(
    () => activeSkinTypes.find((st) => st.id === selectedTypeId) ?? activeSkinTypes[0] ?? null,
    [activeSkinTypes, selectedTypeId]
  );

  const currentConcernRecord = useMemo(
    () =>
      activeSkinConcerns.find((sc) => sc.id === selectedConcernId) ??
      activeSkinConcerns[0] ??
      null,
    [activeSkinConcerns, selectedConcernId]
  );

  const recommendations = useMemo(() => {
    if (!currentTypeRecord && !currentConcernRecord) return activeProducts;
    return activeProducts.filter((p) => {
      const typeOk = currentTypeRecord ? productMatchesSkinType(p, currentTypeRecord) : true;
      const concernOk = currentConcernRecord
        ? productMatchesSkinConcern(p, currentConcernRecord)
        : true;
      return typeOk && concernOk;
    });
  }, [activeProducts, currentTypeRecord, currentConcernRecord]);

  const fallbackMatches = useMemo(() => {
    if (recommendations.length > 0) return recommendations;
    return activeProducts.filter(
      (p) =>
        (currentConcernRecord && productMatchesSkinConcern(p, currentConcernRecord)) ||
        (currentTypeRecord && productMatchesSkinType(p, currentTypeRecord))
    );
  }, [activeProducts, recommendations, currentConcernRecord, currentTypeRecord]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-4 flex items-center gap-1.5 text-xs text-[var(--jc-paragraph)]">
        <button
          type="button"
          onClick={() => navigateToView('home')}
          className="font-medium hover:text-[var(--jc-accent)] hover:underline"
        >
          {t.nav.home}
        </button>
        <span aria-hidden="true">/</span>
        <span className="font-semibold text-[var(--jc-heading)]">{t.nav.skinGuide}</span>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--jc-accent)]">
            Beauty Tips &amp; Skincare Guides
          </p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            A Little Love for Your Skin
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            Choose your skin type and top cosmetic priority below to match products based on listed
            ingredients, textures, and routine notes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigateToView('skin-types')}
            className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3.5 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
          >
            Browse Skin Types
          </button>
          <button
            type="button"
            onClick={() => navigateToView('skin-concerns')}
            className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3.5 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
          >
            Browse Skin Concerns
          </button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-5 sm:p-7 lg:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-paragraph)]">
            1. Select Your Skin Type
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {activeSkinTypes.map((st) => {
              const active = currentTypeRecord?.id === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedTypeId(st.id)}
                  className={`min-h-[40px] rounded-lg border px-4 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--jc-accent)] bg-[var(--jc-accent)] text-white'
                      : 'border-[#E9DCE2] bg-[var(--jc-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-accent)]'
                  }`}
                >
                  {pickLocalized(st.name, st.nameBn, locale, banglaEnabled)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-paragraph)]">
            2. Select Primary Concern
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {activeSkinConcerns.map((sc) => {
              const active = currentConcernRecord?.id === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSelectedConcernId(sc.id)}
                  className={`min-h-[40px] rounded-lg border px-4 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--jc-btn-bg)] bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                      : 'border-[#E9DCE2] bg-[var(--jc-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-primary)]'
                  }`}
                >
                  {pickLocalized(sc.name, sc.nameBn, locale, banglaEnabled)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-[var(--jc-heading)]">
          <Sparkles className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
          <span>
            Matched by product attributes for{' '}
            <strong>
              {currentTypeRecord
                ? pickLocalized(currentTypeRecord.name, currentTypeRecord.nameBn, locale, banglaEnabled)
                : 'All Skin Types'}
            </strong>{' '}
            &amp;{' '}
            <strong>
              {currentConcernRecord
                ? pickLocalized(
                    currentConcernRecord.name,
                    currentConcernRecord.nameBn,
                    locale,
                    banglaEnabled
                  )
                : 'Daily Care'}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            browseBySkinProfile(
              currentTypeRecord?.name ?? 'All',
              currentConcernRecord?.name ?? 'All'
            )
          }
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
        >
          <span>Open in Full Catalog Filter</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
        {fallbackMatches.slice(0, 6).map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>

      <div className="mt-10 rounded-2xl border border-[#D6C7E6] bg-[#E9E0F2]/55 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
          <div className="space-y-1.5 text-xs leading-relaxed text-[var(--jc-heading)]">
            <p>
              <strong>Humid Climate Tip:</strong> During Dhaka’s warm monsoon months, layer a
              lightweight hydrating essence beneath a non-greasy daily sunscreen in the morning, and
              reserve richer ceramide creams for air-conditioned evenings.
            </p>
            <p className="text-[var(--jc-paragraph)]">
              Cosmetic Guidance Only: Routine suggestions match product attributes for beauty
              discovery and are not medical advice or dermatological diagnosis.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
