import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Droplets,
  ExternalLink,
  Feather,
  Flame,
  FolderTree,
  Globe2,
  Heart,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { productMatchesBrand } from '../utils/brandHelpers';
import {
  buildCategoryTree,
  getCategoryBreadcrumbs,
  productMatchesCategoryBranch,
} from '../utils/categoryTree';
import {
  productMatchesSkinConcern,
  productMatchesSkinType,
} from '../utils/skinTaxonomyHelpers';
import {
  getProductVariantOrDefault,
  getStartingPriceInfo,
  getTotalProductStock,
  productUsesVariants,
} from '../utils/productHelpers';
import {
  getBannersForPosition,
  isSafeNavigationHref,
  pickLocalized,
} from '../utils/websiteHelpers';
import { CatalogSection } from './CatalogSection';
import { ComboOffersSection } from './ComboOffersSection';
import { ProductCard } from './ProductCard';

interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

function PageBreadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[var(--jc-paragraph)]"
    >
      {items.map((item, idx) => (
        <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
          {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#B48A9E]" aria-hidden="true" />}
          {item.onClick ? (
            <button
              type="button"
              onClick={item.onClick}
              className="font-medium text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)] hover:underline"
            >
              {item.label}
            </button>
          ) : (
            <span className="font-semibold text-[var(--jc-heading)]">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function SkinTaxonomyBadgeVisual({
  imageUrl,
  iconKey,
  alt,
  fallbackTone = 'blush',
}: {
  imageUrl?: string;
  iconKey?: string;
  alt: string;
  fallbackTone?: 'blush' | 'lavender';
}) {
  if (imageUrl) {
    return (
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#E9DCE2] bg-[#FFF9F5]">
        <img
          src={imageUrl}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const toneClass =
    fallbackTone === 'lavender'
      ? 'border-[#D6C7E6] bg-[#E9E0F2]/75 text-[#57243F]'
      : 'border-[#E9A3BD]/55 bg-[#F8DDE9]/75 text-[var(--jc-accent)]';

  const IconComponent =
    iconKey === 'sun'
      ? Sun
      : iconKey === 'layers'
      ? Layers
      : iconKey === 'feather'
      ? Feather
      : iconKey === 'shield'
      ? ShieldCheck
      : iconKey === 'heart'
      ? Heart
      : iconKey === 'flame'
      ? Flame
      : iconKey === 'sparkles'
      ? Sparkles
      : Droplets;

  return (
    <div
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${toneClass}`}
      aria-hidden="true"
    >
      <IconComponent className="h-5 w-5" />
    </div>
  );
}

export function ShopAllPage() {
  const { settings, locale, banglaEnabled, navigateToView, navigateToTarget, t } = useStore();
  const shopTopBanners = useMemo(
    () => getBannersForPosition(settings.banners, 'shop-top'),
    [settings.banners]
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.shop },
        ]}
      />

      {shopTopBanners.length > 0 && (
        <div className="mb-6 space-y-4">
          {shopTopBanners.map((banner) => {
            const title = pickLocalized(banner.title, banner.titleBn, locale, banglaEnabled);
            const subtitle = pickLocalized(
              banner.subtitle,
              banner.subtitleBn,
              locale,
              banglaEnabled
            );
            const ctaLabel = pickLocalized(
              banner.ctaText,
              banner.ctaTextBn,
              locale,
              banglaEnabled
            );
            const canClick = Boolean(banner.ctaUrl && isSafeNavigationHref(banner.ctaUrl));

            return (
              <div
                key={banner.id}
                className="relative overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-secondary)]/55"
              >
                {banner.desktopImageUrl ? (
                  <div className="relative min-h-[160px] sm:min-h-[190px]">
                    <picture>
                      {banner.mobileImageUrl && (
                        <source media="(max-width: 639px)" srcSet={banner.mobileImageUrl} />
                      )}
                      <img
                        src={banner.desktopImageUrl}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </picture>
                    <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/40 to-black/15" />
                    <div className="relative z-10 flex flex-col justify-between gap-4 p-6 text-white sm:flex-row sm:items-center sm:p-8">
                      <div className="max-w-xl">
                        <h2 className="font-editorial text-2xl font-semibold sm:text-3xl">
                          {title}
                        </h2>
                        {subtitle && (
                          <p className="mt-1.5 text-xs leading-relaxed text-white/90 sm:text-sm">
                            {subtitle}
                          </p>
                        )}
                      </div>
                      {ctaLabel && canClick && (
                        <button
                          type="button"
                          onClick={() => navigateToTarget(banner.ctaUrl)}
                          className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)] whitespace-nowrap self-start sm:self-auto"
                        >
                          <span>{ctaLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center sm:p-8">
                    <div className="max-w-xl">
                      <h2 className="font-editorial text-2xl font-semibold text-[var(--jc-heading)] sm:text-3xl">
                        {title}
                      </h2>
                      {subtitle && (
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--jc-paragraph)] sm:text-sm">
                          {subtitle}
                        </p>
                      )}
                    </div>
                    {ctaLabel && canClick && (
                      <button
                        type="button"
                        onClick={() => navigateToTarget(banner.ctaUrl)}
                        className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)] whitespace-nowrap self-start sm:self-auto"
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <CatalogSection showHeader={true} />
    </div>
  );
}

export function CategoriesDirectoryPage() {
  const {
    activeCategories,
    activeProducts,
    openCategoryBySlug,
    navigateToView,
    isCatalogLoading,
    locale,
    banglaEnabled,
    t,
  } = useStore();
  const [catSearch, setCatSearch] = useState('');

  const categoryTree = useMemo(
    () => buildCategoryTree(activeCategories, { activeOnly: true }),
    [activeCategories]
  );

  const visibleBranches = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categoryTree;
    // Search across all categories (roots + nested) when filtering
    return activeCategories
      .filter((c) =>
        `${c.name} ${c.nameBn} ${c.slug} ${c.description ?? ''}`.toLowerCase().includes(q)
      )
      .map((cat) => ({
        category: cat,
        depth: 0,
        breadcrumbLabel: cat.name,
        children: activeCategories
          .filter((child) => child.parentId === cat.id)
          .map((child) => ({
            category: child,
            depth: 1,
            breadcrumbLabel: `${cat.name} › ${child.name}`,
            children: [],
          })),
      }));
  }, [categoryTree, activeCategories, catSearch]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.categories },
        ]}
      />

      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--jc-accent)]">Curated Departments</p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            Browse Beauty by Category
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            Explore skincare steps, sun care, lip &amp; beauty essentials, and curated edits organized
            directly from our live catalog.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--jc-paragraph)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={catSearch}
            onChange={(e) => setCatSearch(e.target.value)}
            placeholder="Find a category..."
            aria-label="Filter categories"
            className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] pr-3 pl-9 text-xs text-[var(--jc-heading)] focus:border-[var(--jc-accent)] focus:outline-none"
          />
        </div>
      </div>

      {isCatalogLoading && activeCategories.length === 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6"
            />
          ))}
        </div>
      ) : visibleBranches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-10 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No categories matched “{catSearch}”
          </p>
          <button
            type="button"
            onClick={() => setCatSearch('')}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Show All Categories
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleBranches.map((branch) => {
            const cat = branch.category;
            const branchProducts = activeProducts.filter((p) =>
              productMatchesCategoryBranch(p, activeCategories, cat.id, true)
            );
            const displayTitle = pickLocalized(cat.name, cat.nameBn, locale, banglaEnabled);
            const displayDesc = pickLocalized(
              cat.description,
              cat.descriptionBn,
              locale,
              banglaEnabled
            );

            return (
              <div
                key={cat.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD]"
              >
                <button
                  type="button"
                  onClick={() => openCategoryBySlug(cat.slug)}
                  className="text-left focus-visible:outline-none"
                >
                  {cat.imageUrl ? (
                    <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#F2F0F1] bg-[var(--jc-secondary)]/45">
                      <img
                        src={cat.imageUrl}
                        alt={displayTitle}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : (
                    <div className="flex aspect-[16/9] w-full items-center justify-between border-b border-[#F2F0F1] bg-[#F8DDE9]/45 px-6">
                      <span className="font-editorial text-4xl font-semibold text-[var(--jc-heading)]/30">
                        {cat.name.slice(0, 2).toUpperCase()}
                      </span>
                      <FolderTree className="h-5 w-5 text-[var(--jc-accent)]/60" aria-hidden="true" />
                    </div>
                  )}

                  <div className="p-5 pb-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--jc-paragraph)]">
                      <span className="font-mono text-[11px] text-[var(--jc-accent)]">
                        /categories/{cat.slug}
                      </span>
                      <span className="tabular-nums">
                        {branchProducts.length}{' '}
                        {branchProducts.length === 1 ? 'Product' : 'Products'}
                      </span>
                    </div>
                    <h2 className="font-editorial mt-1.5 text-2xl font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                      {displayTitle}
                    </h2>
                    {banglaEnabled && cat.nameBn && locale === 'en' && (
                      <p className="mt-0.5 text-xs text-[var(--jc-paragraph)]">{cat.nameBn}</p>
                    )}
                    {displayDesc && (
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                        {displayDesc}
                      </p>
                    )}
                  </div>
                </button>

                <div className="px-5 pb-5">
                  {branch.children.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1.5 border-t border-[#F2F0F1] pt-3">
                      {branch.children.map((sub) => (
                        <button
                          key={sub.category.id}
                          type="button"
                          onClick={() => openCategoryBySlug(sub.category.slug)}
                          className="rounded-md border border-[#E9DCE2] bg-[var(--jc-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--jc-heading)] transition-colors hover:border-[var(--jc-accent)] hover:bg-[#F8DDE9]"
                        >
                          {pickLocalized(
                            sub.category.name,
                            sub.category.nameBn,
                            locale,
                            banglaEnabled
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => openCategoryBySlug(cat.slug)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
                  >
                    <span>Explore {displayTitle}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function CategoryDetailPage() {
  const {
    selectedCategorySlug,
    activeCategories,
    activeProducts,
    isCatalogLoading,
    navigateToView,
    openCategoryBySlug,
    openCatalogView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const currentCategory = useMemo(() => {
    if (!selectedCategorySlug) return null;
    const lower = selectedCategorySlug.toLowerCase();
    return (
      activeCategories.find((c) => c.slug.toLowerCase() === lower) ??
      activeCategories.find((c) => c.name.toLowerCase() === lower) ??
      null
    );
  }, [activeCategories, selectedCategorySlug]);

  const [brandFilter, setBrandFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest'>(
    'featured'
  );

  const breadcrumbs = useMemo(() => {
    if (!currentCategory) return [];
    return getCategoryBreadcrumbs(activeCategories, currentCategory.id);
  }, [activeCategories, currentCategory]);

  const directChildren = useMemo(() => {
    if (!currentCategory) return [];
    return activeCategories
      .filter((c) => c.parentId === currentCategory.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [activeCategories, currentCategory]);

  const siblingOrRootSwitcher = useMemo(() => {
    if (!currentCategory) return [];
    if (directChildren.length > 0) return directChildren;
    const parentId = currentCategory.parentId ?? null;
    return activeCategories
      .filter((c) => (c.parentId ?? null) === parentId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [activeCategories, currentCategory, directChildren]);

  const baseCategoryProducts = useMemo(() => {
    if (!currentCategory) return [];
    return activeProducts.filter((p) =>
      productMatchesCategoryBranch(p, activeCategories, currentCategory.id, true)
    );
  }, [activeProducts, activeCategories, currentCategory]);

  const categoryProducts = useMemo(() => {
    const filtered =
      brandFilter === 'All'
        ? baseCategoryProducts
        : baseCategoryProducts.filter((p) => p.brand === brandFilter);
    const getMinPrice = (p: (typeof filtered)[number]) =>
      getStartingPriceInfo(p).effectivePriceBdt;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (sortBy === 'price-desc') return getMinPrice(b) - getMinPrice(a);
      if (sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [baseCategoryProducts, brandFilter, sortBy]);

  const brandsInCategory = useMemo(
    () => ['All', ...Array.from(new Set(baseCategoryProducts.map((p) => p.brand))).sort()],
    [baseCategoryProducts]
  );

  if (isCatalogLoading && activeCategories.length === 0) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-48 animate-pulse rounded-2xl border border-[#E9DCE2] bg-white" />
      </section>
    );
  }

  if (!currentCategory) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6">
        <PageBreadcrumbs
          items={[
            { label: t.nav.home, onClick: () => navigateToView('home') },
            { label: t.nav.categories, onClick: () => navigateToView('categories') },
            { label: selectedCategorySlug ?? 'Not Found' },
          ]}
        />
        <div className="mt-4 rounded-2xl border border-[#E9DCE2] bg-white p-8 sm:p-12">
          <p className="text-xs font-medium text-[var(--jc-accent)]">Category Unavailable</p>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#57243F]">
            This category could not be found
          </h1>
          <p className="mt-2 text-sm text-[#754C62]">
            It may have been renamed, reassigned, or deactivated by the store owner.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateToView('categories')}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
            >
              Browse All Categories
            </button>
            <button
              type="button"
              onClick={openCatalogView}
              className="min-h-[42px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-5 text-xs font-semibold text-[#57243F]"
            >
              Shop All Products
            </button>
          </div>
        </div>
      </section>
    );
  }

  const displayTitle = pickLocalized(
    currentCategory.name,
    currentCategory.nameBn,
    locale,
    banglaEnabled
  );
  const displayDesc = pickLocalized(
    currentCategory.description,
    currentCategory.descriptionBn,
    locale,
    banglaEnabled
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.categories, onClick: () => navigateToView('categories') },
          ...breadcrumbs.map((crumb, idx) => ({
            label: pickLocalized(crumb.name, crumb.nameBn, locale, banglaEnabled),
            onClick:
              idx < breadcrumbs.length - 1
                ? () => {
                    setBrandFilter('All');
                    openCategoryBySlug(crumb.slug);
                  }
                : undefined,
          })),
        ]}
      />

      {/* Dynamic Category Hero Header */}
      <div className="overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)]">
        <div className="grid grid-cols-1 items-center gap-6 p-6 sm:p-8 lg:grid-cols-12">
          <div className={currentCategory.imageUrl ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--jc-paragraph)]">
              <span className="font-medium text-[var(--jc-accent)]">Category Collection</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">/categories/{currentCategory.slug}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {baseCategoryProducts.length}{' '}
                {baseCategoryProducts.length === 1 ? 'Product' : 'Products'}
              </span>
            </div>
            <h1 className="font-editorial mt-1.5 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
              {displayTitle}
            </h1>
            {banglaEnabled && currentCategory.nameBn && locale === 'en' && (
              <p className="mt-1 text-sm text-[var(--jc-paragraph)]">{currentCategory.nameBn}</p>
            )}
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--jc-paragraph)]">
              {displayDesc ||
                `Batch-verified ${currentCategory.name.toLowerCase()} essentials ready for Dhaka express and nationwide Bangladesh delivery.`}
            </p>
          </div>

          {currentCategory.imageUrl && (
            <div className="lg:col-span-4">
              <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[#E9DCE2] bg-[var(--jc-secondary)]/45">
                <img
                  src={currentCategory.imageUrl}
                  alt={displayTitle}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Nested Subcategories or Sibling Quick Links */}
      {siblingOrRootSwitcher.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--jc-paragraph)]">
            {directChildren.length > 0
              ? `Subcategories inside ${displayTitle}`
              : 'Related Categories'}
          </p>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {siblingOrRootSwitcher.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setBrandFilter('All');
                  openCategoryBySlug(cat.slug);
                }}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  cat.id === currentCategory.id
                    ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                    : 'border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:bg-[#F8DDE9]'
                }`}
              >
                {pickLocalized(cat.name, cat.nameBn, locale, banglaEnabled)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Sort Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DCE2] pb-4">
        <p className="text-xs text-[var(--jc-paragraph)] tabular-nums">
          Showing {categoryProducts.length} {categoryProducts.length === 1 ? 'item' : 'items'}
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="Filter category by brand"
            className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)] focus:border-[var(--jc-accent)] focus:outline-none"
          >
            {brandsInCategory.map((b) => (
              <option key={b} value={b}>
                {b === 'All' ? 'All Brands in Category' : b}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort category products"
            className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)] focus:border-[var(--jc-accent)] focus:outline-none"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest Arrivals</option>
          </select>
        </div>
      </div>

      {currentCategory.slug === 'combo-offers' && (
        <div className="mt-6">
          <ComboOffersSection />
        </div>
      )}

      {categoryProducts.length === 0 ? (
        currentCategory.slug !== 'combo-offers' ? (
          <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-12 text-center">
            <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
              {brandFilter === 'All'
                ? `No products assigned to ${displayTitle} yet`
                : 'No items match the selected brand filter'}
            </p>
            <div className="mt-4 flex justify-center gap-3">
              {brandFilter !== 'All' ? (
                <button
                  type="button"
                  onClick={() => setBrandFilter('All')}
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
                >
                  Show All in {displayTitle}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateToView('categories')}
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
                >
                  Browse Other Categories
                </button>
              )}
            </div>
          </div>
        ) : null
      ) : (
        <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {categoryProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function BrandDetailPage() {
  const {
    selectedBrandSlug,
    selectedBrandName,
    activeBrands,
    activeProducts,
    isCatalogLoading,
    navigateToView,
    openBrandBySlug,
    openCatalogView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const brand = useMemo(() => {
    const slugOrName = (selectedBrandSlug ?? selectedBrandName ?? '').trim().toLowerCase();
    if (!slugOrName) return null;
    return (
      activeBrands.find((b) => b.slug.toLowerCase() === slugOrName) ??
      activeBrands.find((b) => b.name.toLowerCase() === slugOrName) ??
      null
    );
  }, [activeBrands, selectedBrandSlug, selectedBrandName]);

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest'>(
    'featured'
  );
  const [logoImgError, setLogoImgError] = useState(false);

  const baseBrandProducts = useMemo(() => {
    if (!brand) return [];
    return activeProducts.filter((p) => productMatchesBrand(p, brand));
  }, [activeProducts, brand]);

  const categoriesInBrand = useMemo(
    () => ['All', ...Array.from(new Set(baseBrandProducts.map((p) => p.category))).sort()],
    [baseBrandProducts]
  );

  const brandProducts = useMemo(() => {
    const filtered =
      categoryFilter === 'All'
        ? baseBrandProducts
        : baseBrandProducts.filter((p) => p.category === categoryFilter);
    const getMinPrice = (p: (typeof filtered)[number]) =>
      getStartingPriceInfo(p).effectivePriceBdt;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (sortBy === 'price-desc') return getMinPrice(b) - getMinPrice(a);
      if (sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [baseBrandProducts, categoryFilter, sortBy]);

  if (isCatalogLoading && activeBrands.length === 0) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-56 animate-pulse rounded-2xl border border-[#E9DCE2] bg-white" />
      </section>
    );
  }

  if (!brand) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6">
        <PageBreadcrumbs
          items={[
            { label: t.nav.home, onClick: () => navigateToView('home') },
            { label: t.nav.brands, onClick: () => navigateToView('brands') },
            { label: selectedBrandSlug ?? selectedBrandName ?? 'Not Found' },
          ]}
        />
        <div className="mt-4 rounded-2xl border border-[#E9DCE2] bg-white p-8 sm:p-12">
          <p className="text-xs font-medium text-[var(--jc-accent)]">Brand Unavailable</p>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#57243F]">
            This brand page could not be found
          </h1>
          <p className="mt-2 text-sm text-[#754C62]">
            It may have been deactivated, archived, or renamed by the store owner.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateToView('brands')}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
            >
              Browse All Brands
            </button>
            <button
              type="button"
              onClick={openCatalogView}
              className="min-h-[42px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-5 text-xs font-semibold text-[#57243F]"
            >
              Shop All Products
            </button>
          </div>
        </div>
      </section>
    );
  }

  const displayName = pickLocalized(brand.name, brand.nameBn, locale, banglaEnabled);
  const displayDesc = pickLocalized(brand.description, brand.descriptionBn, locale, banglaEnabled);
  const hasSafeWebsite = brand.websiteUrl && /^https?:\/\//i.test(brand.websiteUrl);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.brands, onClick: () => navigateToView('brands') },
          { label: displayName },
        ]}
      />

      <div
        className="overflow-hidden rounded-2xl border border-[#E9DCE2]"
        style={{ backgroundColor: brand.bannerTone ?? '#EDE9D0' }}
      >
        {brand.bannerUrl && (
          <div className="relative aspect-[21/6] min-h-[160px] w-full overflow-hidden border-b border-[#E9DCE2]">
            <img
              src={brand.bannerUrl}
              alt={`${displayName} collection banner`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
          </div>
        )}

        <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            {brand.logoUrl && !logoImgError ? (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E9DCE2] bg-white p-1.5">
                <img
                  src={brand.logoUrl}
                  alt={`${displayName} logo`}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgError(true)}
                  className="h-full w-full object-contain"
                />
              </span>
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[#E9DCE2] bg-[var(--jc-bg)] font-editorial text-2xl font-semibold text-[#57243F]">
                {brand.logoMark}
              </span>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#754C62]">
                <span className="inline-flex items-center gap-1 font-medium text-[#57243F]">
                  <Globe2 className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                  {brand.origin}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">/brands/{brand.slug}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {baseBrandProducts.length}{' '}
                  {baseBrandProducts.length === 1 ? 'Product' : 'Products'}
                </span>
              </div>
              <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#57243F] sm:text-4xl">
                {displayName}
              </h1>
              {banglaEnabled && brand.nameBn && locale === 'en' && (
                <p className="mt-0.5 text-sm text-[#754C62]">{brand.nameBn}</p>
              )}
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#754C62]">
                {displayDesc}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {hasSafeWebsite && (
              <a
                href={brand.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-4 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <span>Official Brand Site</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => navigateToView('brands')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[var(--jc-btn-bg)] px-4 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All Brands</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Brand Switcher */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {activeBrands.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              setCategoryFilter('All');
              setLogoImgError(false);
              openBrandBySlug(b.slug);
            }}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              b.id === brand.id
                ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                : 'bg-[#F2F0F1] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
            }`}
          >
            {pickLocalized(b.name, b.nameBn, locale, banglaEnabled)}
          </button>
        ))}
      </div>

      {/* Filter & Sort Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DCE2] pb-4">
        <p className="text-xs text-[var(--jc-paragraph)] tabular-nums">
          Showing {brandProducts.length} {brandProducts.length === 1 ? 'item' : 'items'}
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          {categoriesInBrand.length > 2 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter brand products by category"
              className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)] focus:border-[var(--jc-accent)] focus:outline-none"
            >
              {categoriesInBrand.map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? 'All Categories' : c}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort brand products"
            className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)] focus:border-[var(--jc-accent)] focus:outline-none"
          >
            <option value="featured">Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest Arrivals</option>
          </select>
        </div>
      </div>

      {brandProducts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-12 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No products listed under {displayName} yet
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            New authentic shipments are arriving soon. Explore our other curated beauty houses or
            browse the full catalog.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateToView('brands')}
              className="min-h-[40px] rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
            >
              Explore Other Brands
            </button>
            <button
              type="button"
              onClick={openCatalogView}
              className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] px-5 text-xs font-semibold text-[var(--jc-heading)]"
            >
              Shop Full Catalog
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {brandProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function SkinTypesDirectoryPage() {
  const {
    activeSkinTypes,
    activeProducts,
    openSkinTypeBySlug,
    navigateToView,
    isCatalogLoading,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.skinTypes },
        ]}
      />

      <div className="flex flex-col gap-4 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--jc-accent)]">
            {banglaEnabled && locale === 'bn'
              ? 'আপনার ত্বক, আপনার রুটিন'
              : 'Your Beauty, Your Routine'}
          </p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            {t.nav.skinTypes}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            {banglaEnabled && locale === 'bn'
              ? 'প্রতিটি প্রোডাক্টের ফর্মুলা ও টেক্সচার তথ্য অনুযায়ী ত্বকের ধরন ভেদে কসমেটিক পছন্দগুলো দেখে নিন।'
              : 'Explore authentic skincare and cosmetic formulas matched by product label information and texture notes for everyday comfort.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigateToView('skin-concerns')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-4 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)] self-start sm:self-auto whitespace-nowrap"
        >
          <span>{t.nav.skinConcerns}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {isCatalogLoading ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-48 animate-pulse rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)]/70" />
          ))}
        </div>
      ) : activeSkinTypes.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-10 text-center text-sm text-[var(--jc-paragraph)]">
          No active skin type profiles are currently published.
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {activeSkinTypes.map((item) => {
            const count = activeProducts.filter((p) => productMatchesSkinType(p, item)).length;
            const displayName = pickLocalized(item.name, item.nameBn, locale, banglaEnabled);
            const displayDesc = pickLocalized(
              item.description,
              item.descriptionBn,
              locale,
              banglaEnabled
            );

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openSkinTypeBySlug(item.slug)}
                className="group flex flex-col justify-between rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <SkinTaxonomyBadgeVisual
                      imageUrl={item.imageUrl}
                      iconKey={item.iconKey}
                      alt={displayName}
                      fallbackTone="blush"
                    />
                    <span className="text-xs font-medium text-[var(--jc-paragraph)] tabular-nums">
                      {count} {count === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {item.climateNote && (
                    <p className="mt-4 text-[11px] font-semibold text-[var(--jc-accent)]">
                      {item.climateNote}
                    </p>
                  )}
                  <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                    {displayName}
                  </h2>
                  {banglaEnabled && locale === 'en' && item.nameBn && (
                    <p className="mt-0.5 text-xs text-[var(--jc-paragraph)]">{item.nameBn}</p>
                  )}
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                    {displayDesc}
                  </p>
                </div>

                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] group-hover:text-[var(--jc-link-hover)]">
                  <span>View Suitable Products</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-10 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-5 text-xs leading-relaxed text-[var(--jc-paragraph)]">
        <strong className="text-[var(--jc-heading)]">Cosmetic Product Info Notice:</strong> Skin type pairings
        reflect manufacturer cosmetic product labels, textures, and listed ingredients. Juniha Care
        offers cosmetic beauty essentials only and does not provide medical advice, diagnosis, or
        treatment for skin conditions.
      </div>
    </section>
  );
}

export function SkinTypeDetailPage() {
  const {
    activeSkinTypes,
    selectedSkinTypeSlug,
    selectedSkinType,
    activeProducts,
    navigateToView,
    openSkinTypeBySlug,
    openCatalogView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest'>('featured');

  const currentRecord = useMemo(() => {
    if (selectedSkinTypeSlug) {
      return (
        activeSkinTypes.find(
          (st) => st.slug.toLowerCase() === selectedSkinTypeSlug.toLowerCase()
        ) ?? null
      );
    }
    if (selectedSkinType) {
      return (
        activeSkinTypes.find(
          (st) => st.name.toLowerCase() === selectedSkinType.toLowerCase()
        ) ?? activeSkinTypes[0] ?? null
      );
    }
    return activeSkinTypes[0] ?? null;
  }, [activeSkinTypes, selectedSkinTypeSlug, selectedSkinType]);

  const matchingAll = useMemo(() => {
    if (!currentRecord) return [];
    return activeProducts.filter((p) => productMatchesSkinType(p, currentRecord));
  }, [activeProducts, currentRecord]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of matchingAll) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [matchingAll]);

  const displayedProducts = useMemo(() => {
    const filtered =
      categoryFilter === 'All'
        ? matchingAll
        : matchingAll.filter((p) => p.category === categoryFilter);
    const getMinPrice = (p: typeof filtered[number]) =>
      getStartingPriceInfo(p).effectivePriceBdt;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (sortBy === 'price-desc') return getMinPrice(b) - getMinPrice(a);
      if (sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [matchingAll, categoryFilter, sortBy]);

  if (!currentRecord) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
            Skin Type Not Found
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#57243F]">
            We couldn’t find that skin type edit
          </h1>
          <p className="mt-2 text-sm text-[#754C62]">
            This skin type filter may have been deactivated or renamed in store settings.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateToView('skin-types')}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white"
            >
              Browse All Skin Types
            </button>
            <button
              type="button"
              onClick={openCatalogView}
              className="min-h-[42px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-5 text-xs font-semibold text-[#57243F]"
            >
              Shop Full Catalog
            </button>
          </div>
        </div>
      </section>
    );
  }

  const displayName = pickLocalized(
    currentRecord.name,
    currentRecord.nameBn,
    locale,
    banglaEnabled
  );
  const displayDesc = pickLocalized(
    currentRecord.description,
    currentRecord.descriptionBn,
    locale,
    banglaEnabled
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.skinTypes, onClick: () => navigateToView('skin-types') },
          { label: displayName },
        ]}
      />

      <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <SkinTaxonomyBadgeVisual
              imageUrl={currentRecord.imageUrl}
              iconKey={currentRecord.iconKey}
              alt={displayName}
              fallbackTone="blush"
            />
            <div>
              {currentRecord.climateNote && (
                <p className="text-xs font-semibold text-[var(--jc-accent)]">
                  {currentRecord.climateNote}
                </p>
              )}
              <h1 className="font-editorial mt-0.5 text-3xl font-semibold text-[var(--jc-heading)] sm:text-4xl">
                {displayName}
              </h1>
              {banglaEnabled && locale === 'en' && currentRecord.nameBn && (
                <p className="mt-0.5 text-xs text-[var(--jc-paragraph)]">{currentRecord.nameBn}</p>
              )}
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--jc-paragraph)]">
                {displayDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigateToView('skin-types')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] px-4 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] self-start whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Skin Types</span>
          </button>
        </div>

        <p className="mt-4 border-t border-[#F2F0F1] pt-3 text-[11px] leading-relaxed text-[var(--jc-paragraph)]">
          Suitability tags reflect published cosmetic product texture and ingredient notes for
          everyday beauty routines—not medical claims or treatment advice.
        </p>
      </div>

      {/* Switcher Strip */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {activeSkinTypes.map((st) => {
          const isCurrent = st.id === currentRecord.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                openSkinTypeBySlug(st.slug);
              }}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isCurrent
                  ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                  : 'bg-[#F2F0F1] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
              }`}
            >
              {pickLocalized(st.name, st.nameBn, locale, banglaEnabled)}
            </button>
          );
        })}
      </div>

      {/* Filter & Sort Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-[var(--jc-paragraph)] tabular-nums">
          Showing {displayedProducts.length} cosmetic{' '}
          {displayedProducts.length === 1 ? 'formula' : 'formulas'}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          {availableCategories.length > 2 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by product category"
              className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)]"
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort matching products"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest Arrivals</option>
          </select>
        </div>
      </div>

      {displayedProducts.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-12 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No active products linked to {displayName} yet
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Explore other skin types or return to the full beauty catalog.
          </p>
          <button
            type="button"
            onClick={openCatalogView}
            className="mt-5 min-h-[40px] rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Browse Full Catalog
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {displayedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function SkinConcernsDirectoryPage() {
  const {
    activeSkinConcerns,
    activeProducts,
    openSkinConcernBySlug,
    navigateToView,
    isCatalogLoading,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.skinConcerns },
        ]}
      />

      <div className="flex flex-col gap-4 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--jc-accent)]">
            {banglaEnabled && locale === 'bn'
              ? 'দৈনন্দিন কসমেটিক যত্ন'
              : 'Targeted Cosmetic Care'}
          </p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            {t.nav.skinConcerns}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            {banglaEnabled && locale === 'bn'
              ? 'উপাদান ও প্রোডাক্ট তথ্য অনুযায়ী আপনার পছন্দের বিউটি ও স্কিনকেয়ার প্রোডাক্ট খুঁজে নিন।'
              : 'Browse curated formulas organized around everyday cosmetic priorities—from gentle hydration and barrier comfort to excess oil balance and radiance.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigateToView('skin-types')}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-4 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)] self-start sm:self-auto whitespace-nowrap"
        >
          <span>{t.nav.skinTypes}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {isCatalogLoading ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)]/70" />
          ))}
        </div>
      ) : activeSkinConcerns.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-10 text-center text-sm text-[var(--jc-paragraph)]">
          No active skin concerns are currently published.
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {activeSkinConcerns.map((item) => {
            const count = activeProducts.filter((p) => productMatchesSkinConcern(p, item)).length;
            const displayName = pickLocalized(item.name, item.nameBn, locale, banglaEnabled);
            const displayDesc = pickLocalized(
              item.description,
              item.descriptionBn,
              locale,
              banglaEnabled
            );

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openSkinConcernBySlug(item.slug)}
                className="group flex flex-col justify-between rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E9A3BD]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <SkinTaxonomyBadgeVisual
                      imageUrl={item.imageUrl}
                      iconKey={item.iconKey}
                      alt={displayName}
                      fallbackTone="lavender"
                    />
                    <span className="text-[11px] font-medium text-[var(--jc-paragraph)] tabular-nums">
                      {count} {count === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <h2 className="font-editorial mt-3 text-xl font-semibold text-[var(--jc-heading)] group-hover:text-[var(--jc-accent)]">
                    {displayName}
                  </h2>
                  {banglaEnabled && locale === 'en' && item.nameBn && (
                    <p className="mt-0.5 text-[11px] text-[var(--jc-paragraph)]">{item.nameBn}</p>
                  )}
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                    {displayDesc}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--jc-link)] group-hover:text-[var(--jc-link-hover)]">
                  <span>Explore Picks</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-10 rounded-2xl border border-[#D6C7E6] bg-[#E9E0F2]/45 p-5 text-xs leading-relaxed text-[var(--jc-heading)]">
        <strong>Non-Medical Cosmetic Disclaimer:</strong> Skin concern collections group cosmetic
        products by published ingredient highlights and finish notes. Products on Juniha Care are not
        intended to diagnose, treat, cure, or prevent medical skin conditions.
      </div>
    </section>
  );
}

export function SkinConcernDetailPage() {
  const {
    activeSkinConcerns,
    selectedSkinConcernSlug,
    selectedSkinConcern,
    activeProducts,
    navigateToView,
    openSkinConcernBySlug,
    openCatalogView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'newest'>('featured');

  const currentRecord = useMemo(() => {
    if (selectedSkinConcernSlug) {
      return (
        activeSkinConcerns.find(
          (sc) => sc.slug.toLowerCase() === selectedSkinConcernSlug.toLowerCase()
        ) ?? null
      );
    }
    if (selectedSkinConcern) {
      return (
        activeSkinConcerns.find(
          (sc) => sc.name.toLowerCase() === selectedSkinConcern.toLowerCase()
        ) ?? activeSkinConcerns[0] ?? null
      );
    }
    return activeSkinConcerns[0] ?? null;
  }, [activeSkinConcerns, selectedSkinConcernSlug, selectedSkinConcern]);

  const matchingAll = useMemo(() => {
    if (!currentRecord) return [];
    return activeProducts.filter((p) => productMatchesSkinConcern(p, currentRecord));
  }, [activeProducts, currentRecord]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of matchingAll) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [matchingAll]);

  const displayedProducts = useMemo(() => {
    const filtered =
      categoryFilter === 'All'
        ? matchingAll
        : matchingAll.filter((p) => p.category === categoryFilter);
    const getMinPrice = (p: typeof filtered[number]) =>
      getStartingPriceInfo(p).effectivePriceBdt;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (sortBy === 'price-desc') return getMinPrice(b) - getMinPrice(a);
      if (sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [matchingAll, categoryFilter, sortBy]);

  if (!currentRecord) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
            Skin Concern Not Found
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#57243F]">
            We couldn’t find that skin concern collection
          </h1>
          <p className="mt-2 text-sm text-[#754C62]">
            This collection may have been deactivated or renamed in the catalog.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigateToView('skin-concerns')}
              className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white"
            >
              Browse All Skin Concerns
            </button>
            <button
              type="button"
              onClick={openCatalogView}
              className="min-h-[42px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-5 text-xs font-semibold text-[#57243F]"
            >
              Shop Full Catalog
            </button>
          </div>
        </div>
      </section>
    );
  }

  const displayName = pickLocalized(
    currentRecord.name,
    currentRecord.nameBn,
    locale,
    banglaEnabled
  );
  const displayDesc = pickLocalized(
    currentRecord.description,
    currentRecord.descriptionBn,
    locale,
    banglaEnabled
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.skinConcerns, onClick: () => navigateToView('skin-concerns') },
          { label: displayName },
        ]}
      />

      <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <SkinTaxonomyBadgeVisual
              imageUrl={currentRecord.imageUrl}
              iconKey={currentRecord.iconKey}
              alt={displayName}
              fallbackTone="lavender"
            />
            <div>
              {currentRecord.routineHint && (
                <p className="text-xs font-semibold text-[var(--jc-accent)]">
                  {currentRecord.routineHint}
                </p>
              )}
              <h1 className="font-editorial mt-0.5 text-3xl font-semibold text-[var(--jc-heading)] sm:text-4xl">
                {displayName}
              </h1>
              {banglaEnabled && locale === 'en' && currentRecord.nameBn && (
                <p className="mt-0.5 text-xs text-[var(--jc-paragraph)]">{currentRecord.nameBn}</p>
              )}
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--jc-paragraph)]">
                {displayDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigateToView('skin-concerns')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] px-4 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] self-start whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Concerns</span>
          </button>
        </div>

        <p className="mt-4 border-t border-[#F2F0F1] pt-3 text-[11px] leading-relaxed text-[var(--jc-paragraph)]">
          Product suggestions reflect cosmetic product details and stated ingredients for daily
          skincare routines—not medical claims or cures for dermatological conditions.
        </p>
      </div>

      {/* Switcher Strip */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {activeSkinConcerns.map((sc) => {
          const isCurrent = sc.id === currentRecord.id;
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                openSkinConcernBySlug(sc.slug);
              }}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isCurrent
                  ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                  : 'bg-[#F2F0F1] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
              }`}
            >
              {pickLocalized(sc.name, sc.nameBn, locale, banglaEnabled)}
            </button>
          );
        })}
      </div>

      {/* Filter & Sort Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-[var(--jc-paragraph)] tabular-nums">
          Showing {displayedProducts.length} cosmetic{' '}
          {displayedProducts.length === 1 ? 'formula' : 'formulas'}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          {availableCategories.length > 2 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by product category"
              className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)]"
            >
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort matching products"
            className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-medium text-[var(--jc-heading)]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="newest">Newest Arrivals</option>
          </select>
        </div>
      </div>

      {displayedProducts.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-12 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No active products linked to {displayName} yet
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Explore other cosmetic care priorities or return to the full beauty catalog.
          </p>
          <button
            type="button"
            onClick={openCatalogView}
            className="mt-5 min-h-[40px] rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Browse Full Catalog
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {displayedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function ComboOffersPage() {
  const { navigateToView, t } = useStore();
  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
        <PageBreadcrumbs
          items={[
            { label: t.nav.home, onClick: () => navigateToView('home') },
            { label: t.nav.combos },
          ]}
        />
        <div className="max-w-2xl pb-4">
          <p className="text-xs font-medium text-[var(--jc-accent)]">{t.combos.kicker}</p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            {t.combos.title}
          </h1>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">{t.combos.subtitle}</p>
        </div>
      </div>
      <ComboOffersSection />
    </div>
  );
}

export function NewArrivalsPage() {
  const { activeProducts, navigateToView, openCatalogView, t } = useStore();

  const newestProducts = useMemo(
    () =>
      [...activeProducts].sort((a, b) => {
        const aNew = Boolean(a.newArrival);
        const bNew = Boolean(b.newArrival);
        if (aNew !== bNew) return aNew ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [activeProducts]
  );

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.newArrivals },
        ]}
      />

      <div className="flex flex-col gap-3 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[var(--jc-accent)]">Fresh Air-Freight Arrivals</p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            New Arrivals
          </h1>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Latest international skincare and beauty restocks freshly unpacked in Dhaka.
          </p>
        </div>
        <button
          type="button"
          onClick={openCatalogView}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
        >
          <span>Filter Full Catalog</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
        {newestProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}

export function BestSellersPage() {
  const { activeProducts, orders, navigateToView, openCatalogView, t } = useStore();

  const bestSellers = useMemo(() => {
    const qtyByProduct = new Map<string, number>();
    for (const order of orders) {
      if (order.status === 'Cancelled') continue;
      for (const item of order.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.quantity);
      }
    }

    return [...activeProducts].sort((a, b) => {
      const aBest = Boolean(a.bestSeller);
      const bBest = Boolean(b.bestSeller);
      const aSales = qtyByProduct.get(a.id) ?? 0;
      const bSales = qtyByProduct.get(b.id) ?? 0;
      if (aSales !== bSales) return bSales - aSales;
      if (aBest !== bBest) return aBest ? -1 : 1;
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [activeProducts, orders]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.bestSellers },
        ]}
      />

      <div className="flex flex-col gap-3 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[var(--jc-accent)]">Community Favorites</p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            Best Sellers
          </h1>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Most-reordered serums, sunscreens, and lip favorites trusted by Bangladeshi shoppers.
          </p>
        </div>
        <button
          type="button"
          onClick={openCatalogView}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
        >
          <span>Shop All Products</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
        {bestSellers.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </section>
  );
}

export function SearchResultsPage() {
  const {
    activeProducts,
    activeBrands,
    activeCategories,
    searchPageQuery,
    setSearchPageQuery,
    openBrandDetail,
    openCategoryBySlug,
    navigateToView,
    locale,
    banglaEnabled,
    t,
  } = useStore();

  const trimmed = searchPageQuery.trim().toLowerCase();

  const matchedProducts = useMemo(() => {
    if (!trimmed) return activeProducts;
    return activeProducts.filter((p) =>
      [
        p.name,
        p.nameBn ?? '',
        p.sku ?? '',
        p.brand,
        p.category,
        p.originCountry,
        p.shortSummary,
        ...p.keyIngredients,
        ...p.concerns,
        ...p.skinTypes,
        ...p.variants.map((v) => `${v.label} ${v.sku}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(trimmed)
    );
  }, [activeProducts, trimmed]);

  const matchedBrands = useMemo(() => {
    if (!trimmed) return [];
    return activeBrands.filter((b) =>
      `${b.name} ${b.nameBn ?? ''} ${b.origin} ${b.description}`.toLowerCase().includes(trimmed)
    );
  }, [activeBrands, trimmed]);

  const matchedCategories = useMemo(() => {
    if (!trimmed) return [];
    return activeCategories.filter((c) =>
      `${c.name} ${c.nameBn}`.toLowerCase().includes(trimmed)
    );
  }, [activeCategories, trimmed]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.nav.search },
        ]}
      />

      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[var(--jc-accent)]">Catalog Search</p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
          {trimmed ? `Results for “${searchPageQuery.trim()}”` : 'Search Juniha Care'}
        </h1>
      </div>

      <div className="mt-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-4 shadow-xs">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--jc-paragraph)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchPageQuery}
            onChange={(e) => setSearchPageQuery(e.target.value)}
            placeholder={t.catalog.searchPlaceholder}
            aria-label="Search beauty catalog"
            className="min-h-[46px] w-full rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] pr-10 pl-10 text-sm text-[var(--jc-heading)] placeholder:text-[#754C62] focus:border-[var(--jc-accent)] focus:bg-[var(--jc-card-bg)] focus:outline-none"
          />
          {searchPageQuery && (
            <button
              type="button"
              onClick={() => setSearchPageQuery('')}
              aria-label="Clear search query"
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-[var(--jc-paragraph)] hover:text-[var(--jc-heading)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--jc-paragraph)]">
          <span>Popular searches:</span>
          {['Niacinamide', 'SPF 50', 'Lip', 'COSRX', 'Snail'].map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setSearchPageQuery(term)}
              className="rounded-md border border-[#E9DCE2] bg-[var(--jc-bg)] px-2.5 py-1 font-medium text-[var(--jc-heading)] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
            >
              {term}
            </button>
          ))}
        </div>
      </div>

      {(matchedCategories.length > 0 || matchedBrands.length > 0) && (
        <div className="mt-6 flex flex-wrap items-center gap-3 text-xs">
          {matchedCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => openCategoryBySlug(c.slug)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 py-2 font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
            >
              <span>Category: {pickLocalized(c.name, c.nameBn, locale, banglaEnabled)}</span>
              <ArrowRight className="h-3 w-3 text-[var(--jc-accent)]" />
            </button>
          ))}
          {matchedBrands.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => openBrandDetail(b.name)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 py-2 font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
            >
              <span>Brand: {pickLocalized(b.name, b.nameBn, locale, banglaEnabled)}</span>
              <ArrowRight className="h-3 w-3 text-[var(--jc-accent)]" />
            </button>
          ))}
        </div>
      )}

      <p className="mt-6 text-xs text-[var(--jc-paragraph)] tabular-nums">
        Found {matchedProducts.length} {matchedProducts.length === 1 ? 'product' : 'products'}
      </p>

      {matchedProducts.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-14 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            No products matched “{searchPageQuery}”
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Try searching by ingredient (Niacinamide, Ceramide), brand (Anua, COSRX), or clear your
            query.
          </p>
          <button
            type="button"
            onClick={() => setSearchPageQuery('')}
            className="mt-5 inline-flex min-h-[42px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            View All Essentials
          </button>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {matchedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function WishlistPage() {
  const {
    settings,
    activeProducts,
    wishlist,
    recentlyViewedProducts,
    addToCart,
    toggleWishlist,
    setIsCartOpen,
    navigateToView,
    openCatalogView,
    t,
  } = useStore();

  const savedProducts = useMemo(
    () => activeProducts.filter((p) => wishlist.includes(p.id)),
    [activeProducts, wishlist]
  );

  const handleMoveToCart = (productId: string) => {
    const product = activeProducts.find((p) => p.id === productId);
    if (!product) return;
    const inStockVariant = productUsesVariants(product)
      ? product.variants.find((v) => v.stock > 0) ?? product.variants[0]
      : getProductVariantOrDefault(product)?.variant;
    if (!inStockVariant || inStockVariant.stock <= 0) return;
    const added = addToCart(product.id, inStockVariant.id, 1);
    if (added) {
      toggleWishlist(product.id);
      setIsCartOpen(true);
    }
  };

  if (!settings.wishlistEnabled) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6">
        <Sparkles className="mx-auto h-7 w-7 text-[var(--jc-accent)]" />
        <h1 className="font-editorial mt-3 text-3xl font-semibold text-[var(--jc-heading)]">
          Wishlist Is Currently Unavailable
        </h1>
        <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
          Browse all curated skincare and cosmetic favorites in our main shop.
        </p>
        <button
          type="button"
          onClick={openCatalogView}
          className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-6 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
        >
          Go to Shop All
        </button>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageBreadcrumbs
        items={[
          { label: t.nav.home, onClick: () => navigateToView('home') },
          { label: t.catalog.saved },
        ]}
      />

      <div className="flex flex-col gap-3 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[var(--jc-accent)]">Personal Vanity Edit</p>
          <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
            Your Saved Wishlist
          </h1>
        </div>
        <p className="text-sm text-[var(--jc-paragraph)] tabular-nums">
          {savedProducts.length} saved {savedProducts.length === 1 ? 'item' : 'items'}
        </p>
      </div>

      {savedProducts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-14 text-center">
          <Heart className="mx-auto h-7 w-7 text-[var(--jc-accent)]" aria-hidden="true" />
          <p className="font-editorial mt-3 text-2xl font-semibold text-[var(--jc-heading)]">
            Your beauty wishlist is waiting
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">
            Tap the heart icon on any serum, tint, or cream to keep favorites handy for later.
          </p>
          <button
            type="button"
            onClick={openCatalogView}
            className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-6 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Discover Beauty Essentials
          </button>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {savedProducts.map((product) => {
            const hasInStock = getTotalProductStock(product) > 0;
            return (
              <div key={product.id} className="flex flex-col gap-2">
                <ProductCard product={product} />
                <button
                  type="button"
                  disabled={!hasInStock}
                  onClick={() => handleMoveToCart(product.id)}
                  className="min-h-[40px] w-full rounded-lg border border-[var(--jc-primary)] bg-[var(--jc-card-bg)] px-4 text-xs font-semibold text-[var(--jc-primary)] transition-colors hover:bg-[var(--jc-btn-bg)] hover:text-[var(--jc-btn-text)] disabled:cursor-not-allowed disabled:border-[#E9DCE2] disabled:bg-[#F2F0F1] disabled:text-[#754C62]"
                >
                  {hasInStock ? 'Move to Cart' : 'Currently Out of Stock'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {recentlyViewedProducts.length > 0 && (
        <div className="mt-14 border-t border-[#E9DCE2] pt-10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[var(--jc-accent)]">Pick Up Where You Left Off</p>
              <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--jc-heading)]">
                Recently Viewed
              </h2>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyViewedProducts.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
