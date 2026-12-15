import {
  ArrowRight,
  CheckCircle2,
  Droplets,
  Feather,
  Flame,
  Globe2,
  Heart,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';
import { productMatchesBrand } from '../utils/brandHelpers';
import { productMatchesCategoryBranch } from '../utils/categoryTree';
import { formatShortDate } from '../utils/format';
import {
  getBannersForPosition,
  isSafeNavigationHref,
  pickLocalized,
} from '../utils/websiteHelpers';
import { ProductCard } from './ProductCard';

function getSectionCopy(
  sectionConfig: HomepageSectionConfig | undefined,
  locale: 'en' | 'bn',
  banglaEnabled: boolean,
  fallbackTitle: string,
  fallbackSubtitle: string
) {
  const title =
    pickLocalized(sectionConfig?.title, sectionConfig?.titleBn, locale, banglaEnabled) ||
    fallbackTitle;
  const subtitle =
    pickLocalized(sectionConfig?.subtitle, sectionConfig?.subtitleBn, locale, banglaEnabled) ||
    fallbackSubtitle;
  return { title, subtitle };
}

function SectionHeaderRow({
  kicker,
  title,
  subtitle,
  ctaLabel,
  onCtaClick,
}: {
  kicker?: string;
  title: string;
  subtitle?: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {kicker && <p className="text-xs font-medium text-[var(--jc-accent)]">{kicker}</p>}
        <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--jc-heading)] sm:text-3xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--jc-paragraph)]">{subtitle}</p>
        )}
      </div>

      {ctaLabel && onCtaClick && (
        <button
          type="button"
          onClick={onCtaClick}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 self-start text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline sm:self-auto whitespace-nowrap"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/* 3. Search Strip Section */
export function HomeSearchSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { openSearchResults, locale, banglaEnabled } = useStore();
  const [query, setQuery] = useState('');
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Find Your Daily Ritual',
    'Search by product name, ingredient, skin type, or brand'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'Search';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    openSearchResults(query.trim());
  };

  const quickTerms = ['Niacinamide', 'Sunscreen', 'COSRX', 'Lip Tint', 'Barrier Cream'];

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-card-bg)]/85">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
        >
          <div className="min-w-0 md:max-w-xs">
            <h2 className="font-editorial text-lg font-semibold text-[var(--jc-heading)]">
              {title}
            </h2>
            <p className="truncate text-[11px] text-[var(--jc-paragraph)]">{subtitle}</p>
          </div>

          <div className="flex flex-1 items-center gap-2 md:max-w-xl">
            <div className="relative flex-1">
              <label htmlFor="home-quick-search" className="sr-only">
                {title}
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--jc-paragraph)]"
                aria-hidden="true"
              />
              <input
                id="home-quick-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={subtitle}
                className="min-h-[44px] w-full rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] pr-4 pl-10 text-sm text-[var(--jc-heading)] placeholder:text-[#754C62] focus:border-[var(--jc-accent)] focus:bg-[var(--jc-card-bg)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors hover:bg-[var(--jc-btn-hover)] whitespace-nowrap"
            >
              {ctaText}
            </button>
          </div>

          <div className="hidden xl:flex items-center gap-1.5">
            {quickTerms.slice(0, 3).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => openSearchResults(term)}
                className="rounded-md border border-[#E9DCE2] bg-[var(--jc-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--jc-paragraph)] hover:border-[var(--jc-accent)] hover:text-[var(--jc-heading)] whitespace-nowrap"
              >
                {term}
              </button>
            ))}
          </div>
        </form>
      </div>
    </section>
  );
}

/* 5. Shop by Category Section */
export function HomeCategoriesSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const {
    activeCategories,
    activeProducts,
    openCategoryBySlug,
    navigateToTarget,
    locale,
    banglaEnabled,
  } = useStore();

  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Shop by Category',
    'Explore authentic skincare steps, UV shields, and lip & vanity staples.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'All Categories';
  const maxItems = sectionConfig?.maxItems ?? 6;

  const displayCategories = useMemo(() => {
    const featuredIds = sectionConfig?.featuredIds ?? [];
    if (featuredIds.length > 0) {
      const picked = featuredIds
        .map((id) => activeCategories.find((c) => c.id === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      if (picked.length > 0) return picked.slice(0, maxItems);
    }
    const roots = activeCategories.filter((c) => !c.parentId);
    const pool = roots.length >= maxItems ? roots : activeCategories;
    return pool.slice(0, maxItems);
  }, [activeCategories, sectionConfig?.featuredIds, maxItems]);

  if (displayCategories.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Curated Departments"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'categories')}
        />

        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {displayCategories.map((cat) => {
            const count = activeProducts.filter((p) =>
              productMatchesCategoryBranch(p, activeCategories, cat.id, true)
            ).length;
            const name = pickLocalized(cat.name, cat.nameBn, locale, banglaEnabled);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => openCategoryBySlug(cat.slug)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD] hover:shadow-sm"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#F8DDE9]/45">
                  {cat.imageUrl ? (
                    <img
                      src={cat.imageUrl}
                      alt={name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[var(--jc-secondary)]/55 font-editorial text-3xl font-semibold text-[var(--jc-accent)]">
                      {cat.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="p-3.5">
                  <p className="truncate text-sm font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                    {name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--jc-paragraph)] tabular-nums">
                    {count} {count === 1 ? 'Product' : 'Products'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* 6. Featured Brands Section */
export function HomeBrandsSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { activeBrands, activeProducts, openBrandBySlug, navigateToTarget, locale, banglaEnabled } =
    useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Featured Global Brands',
    'Direct batch-verified imports from Seoul, Paris, and New York.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'Brand Directory';
  const maxItems = sectionConfig?.maxItems ?? 8;

  const displayBrands = useMemo(() => {
    const featuredIds = sectionConfig?.featuredIds ?? [];
    if (featuredIds.length > 0) {
      const picked = featuredIds
        .map((id) => activeBrands.find((b) => b.id === id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b));
      if (picked.length > 0) return picked.slice(0, maxItems);
    }
    return activeBrands.slice(0, maxItems);
  }, [activeBrands, sectionConfig?.featuredIds, maxItems]);

  if (displayBrands.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-card-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Authorized Global Partners"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'brands')}
        />

        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          {displayBrands.map((brand) => {
            const name = pickLocalized(brand.name, brand.nameBn, locale, banglaEnabled);
            const count = activeProducts.filter((p) => productMatchesBrand(p, brand)).length;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => openBrandBySlug(brand.slug)}
                className="group flex items-center gap-3.5 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD] hover:bg-[var(--jc-card-bg)]"
              >
                {brand.logoUrl ? (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E9DCE2] bg-white p-1">
                    <img
                      src={brand.logoUrl}
                      alt={`${brand.name} logo`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </span>
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] font-editorial text-base font-semibold text-[var(--jc-heading)]">
                    {brand.logoMark}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                    {name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[var(--jc-paragraph)]">
                    <Globe2 className="h-3 w-3 shrink-0 text-[var(--jc-accent)]" aria-hidden="true" />
                    <span className="truncate">
                      {brand.origin} · {count} {count === 1 ? 'item' : 'items'}
                    </span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* 7. Best Sellers Section */
export function HomeBestSellersSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { activeProducts, navigateToTarget, locale, banglaEnabled } = useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Customer Best Sellers',
    'Most reordered serums, daily sunscreens, and hydrating essentials.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'View Best Sellers';
  const maxItems = sectionConfig?.maxItems ?? 4;

  const displayProducts = useMemo(() => {
    const featuredIds = sectionConfig?.featuredIds ?? [];
    if (featuredIds.length > 0) {
      const picked = featuredIds
        .map((id) => activeProducts.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (picked.length > 0) return picked.slice(0, maxItems);
    }
    const flagged = activeProducts
      .filter((p) => p.bestSeller)
      .sort((a, b) => (b.popularityScore ?? 0) - (a.popularityScore ?? 0));
    const pool =
      flagged.length >= maxItems
        ? flagged
        : [...activeProducts].sort(
            (a, b) => (b.popularityScore ?? 0) - (a.popularityScore ?? 0)
          );
    return pool.slice(0, maxItems);
  }, [activeProducts, sectionConfig?.featuredIds, maxItems]);

  if (displayProducts.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Most Loved Formulas"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'best-sellers')}
        />

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {displayProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* 8. New Arrivals Section */
export function HomeNewArrivalsSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { activeProducts, navigateToTarget, locale, banglaEnabled } = useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Fresh New Arrivals',
    'Newly air-freighted K-beauty formulations and seasonal launches.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'View New Arrivals';
  const maxItems = sectionConfig?.maxItems ?? 4;

  const displayProducts = useMemo(() => {
    const featuredIds = sectionConfig?.featuredIds ?? [];
    if (featuredIds.length > 0) {
      const picked = featuredIds
        .map((id) => activeProducts.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (picked.length > 0) return picked.slice(0, maxItems);
    }
    const flagged = activeProducts
      .filter((p) => p.newArrival)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pool =
      flagged.length >= maxItems
        ? flagged
        : [...activeProducts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return pool.slice(0, maxItems);
  }, [activeProducts, sectionConfig?.featuredIds, maxItems]);

  if (displayProducts.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-card-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Just Landed in Dhaka"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'new-arrivals')}
        />

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {displayProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
}

function renderTaxonomyIcon(iconKey?: string) {
  switch (iconKey) {
    case 'sun':
      return Sun;
    case 'layers':
      return Layers;
    case 'feather':
      return Feather;
    case 'shield':
      return ShieldCheck;
    case 'heart':
      return Heart;
    case 'flame':
      return Flame;
    case 'sparkles':
      return Sparkles;
    default:
      return Droplets;
  }
}

/* 10. Shop by Skin Type Section */
export function HomeSkinTypesSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { activeSkinTypes, openSkinTypeBySlug, navigateToTarget, locale, banglaEnabled } =
    useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Shop by Skin Type',
    'Match textures and hydration weights to your skin profile.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'All Skin Types';
  const maxItems = sectionConfig?.maxItems ?? 6;
  const items = activeSkinTypes.slice(0, maxItems);

  if (items.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Tailored Textures"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'skin-types')}
        />

        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {items.map((st) => {
            const Icon = renderTaxonomyIcon(st.iconKey);
            const name = pickLocalized(st.name, st.nameBn, locale, banglaEnabled);
            const desc = pickLocalized(st.description, st.descriptionBn, locale, banglaEnabled);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => openSkinTypeBySlug(st.slug)}
                className="group flex flex-col items-start rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD]"
              >
                {st.imageUrl ? (
                  <img
                    src={st.imageUrl}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-xl border border-[#E9DCE2] object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E9A3BD]/55 bg-[var(--jc-accent-wash)]/75 text-[var(--jc-accent)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                )}
                <p className="mt-3 text-sm font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                  {name}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--jc-paragraph)]">
                  {desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* 11. Shop by Skin Concern Section */
export function HomeSkinConcernsSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { activeSkinConcerns, openSkinConcernBySlug, navigateToTarget, locale, banglaEnabled } =
    useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Shop by Skin Concern',
    'Discover targeted routines for glow, barrier comfort, and balanced tone.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'All Skin Concerns';
  const maxItems = sectionConfig?.maxItems ?? 8;
  const items = activeSkinConcerns.slice(0, maxItems);

  if (items.length === 0) return null;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-card-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <SectionHeaderRow
          kicker="Ingredient-Led Discovery"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'skin-concerns')}
        />

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map((sc) => {
            const Icon = renderTaxonomyIcon(sc.iconKey);
            const name = pickLocalized(sc.name, sc.nameBn, locale, banglaEnabled);
            const desc = pickLocalized(sc.description, sc.descriptionBn, locale, banglaEnabled);
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => openSkinConcernBySlug(sc.slug)}
                className="group flex items-center gap-3 rounded-xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D6C7E6] hover:bg-[#E9E0F2]/35"
              >
                {sc.imageUrl ? (
                  <img
                    src={sc.imageUrl}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded-lg border border-[#E9DCE2] object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#D6C7E6] bg-[#E9E0F2]/75 text-[var(--jc-heading)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                    {name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--jc-paragraph)]">{desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* 12. Promotional Banner Section (integrates scheduled 'homepage-mid' banners + section config) */
export function HomePromoBannerSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { settings, navigateToTarget, locale, banglaEnabled } = useStore();
  const midBanners = getBannersForPosition(settings.banners, 'homepage-mid');
  const activeBanner = midBanners[0];

  const { title: sectionTitle, subtitle: sectionSub } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Complimentary Delivery Over ৳3,500 + 10% Off With GLOW10',
    'Build your morning cleanse, serum, and SPF ritual today. Temperature-safe packing dispatched within 24 hours in Dhaka.'
  );

  const title = activeBanner
    ? pickLocalized(activeBanner.title, activeBanner.titleBn, locale, banglaEnabled) ||
      sectionTitle
    : sectionTitle;
  const subtitle = activeBanner
    ? pickLocalized(activeBanner.subtitle, activeBanner.subtitleBn, locale, banglaEnabled) ||
      sectionSub
    : sectionSub;
  const ctaLabel = activeBanner
    ? pickLocalized(activeBanner.ctaText, activeBanner.ctaTextBn, locale, banglaEnabled) ||
      pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
      'Explore Combo Sets'
    : pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
      'Explore Combo Sets';
  const ctaTarget =
    activeBanner?.ctaUrl && isSafeNavigationHref(activeBanner.ctaUrl)
      ? activeBanner.ctaUrl
      : sectionConfig?.ctaTarget || 'combos';

  const desktopImg =
    activeBanner?.desktopImageUrl?.trim() ||
    sectionConfig?.bannerImageUrl?.trim() ||
    '/src/assets/images/product_rose_serum_1796322591617.jpg';
  const mobileImg = activeBanner?.mobileImageUrl?.trim() || desktopImg;

  return (
    <section className="border-b border-[#E9DCE2] bg-[var(--jc-accent-wash)]/55">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid grid-cols-1 items-center gap-6 overflow-hidden rounded-2xl border border-[#E9A3BD]/60 bg-[var(--jc-bg)] p-6 shadow-xs sm:p-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
              Juniha Care Privilege
            </p>
            <h2 className="font-editorial mt-2 text-2xl font-semibold leading-snug text-[var(--jc-heading)] sm:text-3xl">
              {title}
            </h2>
            <p className="mt-3 max-w-xl text-xs leading-relaxed text-[var(--jc-paragraph)] sm:text-sm">
              {subtitle}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {/^https?:\/\//i.test(ctaTarget) ? (
                <a
                  href={ctaTarget}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors hover:bg-[var(--jc-btn-hover)] whitespace-nowrap"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateToTarget(ctaTarget)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors hover:bg-[var(--jc-btn-hover)] whitespace-nowrap"
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateToTarget('shop')}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E9A3BD] bg-[var(--jc-card-bg)] px-5 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] whitespace-nowrap"
              >
                Shop All Formulas
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-[#E9DCE2] bg-[var(--jc-secondary)]/45">
              <picture>
                <source media="(max-width: 639px)" srcSet={mobileImg} />
                <img
                  src={desktopImg}
                  alt={title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </picture>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* 14. Customer Reviews Section */
export function HomeReviewsSection({ sectionConfig }: { sectionConfig?: HomepageSectionConfig }) {
  const { activeReviews, activeProducts, openProductModal, navigateToTarget, locale, banglaEnabled } =
    useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Loved Across Bangladesh',
    'Verified feedback from women shopping Korean and global beauty every day.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'Shop Customer Favorites';
  const maxItems = sectionConfig?.maxItems ?? 3;

  const displayReviews = useMemo(() => {
    const featured = activeReviews.filter((r) => r.featuredOnHome);
    const pool =
      featured.length >= maxItems
        ? featured
        : [...featured, ...activeReviews.filter((r) => !r.featuredOnHome)];
    return pool.slice(0, maxItems);
  }, [activeReviews, maxItems]);

  if (displayReviews.length === 0) return null;

  return (
    <section className="border-t border-[#E9DCE2] bg-[var(--jc-card-bg)]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <SectionHeaderRow
          kicker="Real Shopper Reviews"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'best-sellers')}
        />

        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {displayReviews.map((rev) => {
            const product = activeProducts.find((p) => p.id === rev.productId);
            return (
              <article
                key={rev.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="inline-flex items-center gap-0.5 text-[var(--jc-accent)]"
                      aria-label={`Rated ${rev.rating} out of 5 stars`}
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3.5 w-3.5 ${
                            i < rev.rating ? 'fill-current' : 'text-[#E9DCE2]'
                          }`}
                        />
                      ))}
                    </div>
                    {rev.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2F633B]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>Verified</span>
                      </span>
                    )}
                  </div>

                  {rev.title && (
                    <h3 className="mt-3 text-sm font-semibold text-[var(--jc-heading)]">
                      {rev.title}
                    </h3>
                  )}
                  <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                    “{rev.comment}”
                  </p>
                </div>

                <div className="mt-4 border-t border-[#E9DCE2] pt-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--jc-heading)]">
                      {rev.authorName}
                      {rev.location ? ` · ${rev.location}` : ''}
                    </span>
                    <span className="text-[#754C62]">{formatShortDate(rev.createdAt)}</span>
                  </div>
                  {product && (
                    <button
                      type="button"
                      onClick={() => openProductModal(product.id)}
                      className="mt-1 block truncate font-medium text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
                    >
                      {product.brand} —{' '}
                      {pickLocalized(product.name, product.nameBn, locale, banglaEnabled)}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* 15. Beauty Tips / Skincare Guides Section */
const BEAUTY_GUIDE_CARDS = [
  {
    id: 'tip-humidity',
    tag: 'Morning Routine',
    title: 'Humid-Climate Layering Without Greasy Residue',
    summary:
      'Use a lightweight centella toner and water-gel sunscreen rather than heavy occlusive creams during Dhaka’s warm afternoons.',
    target: '/skin-types/oily-skin',
  },
  {
    id: 'tip-barrier',
    tag: 'Evening Recovery',
    title: 'How to Pair Exfoliating Toners With Ceramide Creams',
    summary:
      'Alternate AHA/BHA nights with fragrance-free panthenol and ceramide moisturizers to keep your skin barrier calm and balanced.',
    target: '/skin-concerns/skin-barrier-care',
  },
  {
    id: 'tip-spf',
    tag: 'Daily Protection',
    title: 'Two-Finger Sunscreen Rule & Reapplication Tips',
    summary:
      'Apply two full finger-lengths across face and neck 15 minutes before stepping outside, and blot excess shine gently before topping up.',
    target: '/categories/sunscreen',
  },
];

export function HomeBeautyTipsSection({
  sectionConfig,
}: {
  sectionConfig?: HomepageSectionConfig;
}) {
  const { navigateToTarget, locale, banglaEnabled } = useStore();
  const { title, subtitle } = getSectionCopy(
    sectionConfig,
    locale,
    banglaEnabled,
    'Beauty Tips & Skincare Guides',
    'Simple, climate-aware layering guides for humid days and gentle evening recovery.'
  );
  const ctaText =
    pickLocalized(sectionConfig?.ctaLabel, sectionConfig?.ctaLabelBn, locale, banglaEnabled) ||
    'Open Skincare Guide';
  const maxItems = sectionConfig?.maxItems ?? 3;
  const guides = BEAUTY_GUIDE_CARDS.slice(0, maxItems);

  return (
    <section className="border-t border-[#E9DCE2] bg-[#E9E0F2]/35">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <SectionHeaderRow
          kicker="Skincare Education"
          title={title}
          subtitle={subtitle}
          ctaLabel={ctaText}
          onCtaClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'skin-guide')}
        />

        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {guides.map((guide) => (
            <button
              key={guide.id}
              type="button"
              onClick={() => navigateToTarget(guide.target)}
              className="group flex flex-col justify-between rounded-2xl border border-[#D6C7E6] bg-[var(--jc-bg)] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--jc-accent)]"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
                  {guide.tag}
                </p>
                <h3 className="font-editorial mt-2 text-lg font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                  {guide.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                  {guide.summary}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)]">
                <span>Read Routine Guide</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
