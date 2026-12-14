import {
  ChevronLeft,
  ChevronRight,
  Heart,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { HomepageSectionConfig } from '../types/store';
import { productMatchesBrand } from '../utils/brandHelpers';
import {
  flattenCategoryTree,
  productMatchesCategoryBranch,
} from '../utils/categoryTree';
import { resolveLowStockThreshold } from '../utils/inventoryHelpers';
import {
  getStartingPriceInfo,
  getTotalProductStock,
  productUsesVariants,
} from '../utils/productHelpers';
import {
  productMatchesSkinConcern,
  productMatchesSkinType,
} from '../utils/skinTaxonomyHelpers';
import { pickLocalized } from '../utils/websiteHelpers';
import { ProductCard } from './ProductCard';

const ITEMS_PER_PAGE = 6;

export function CatalogSection({
  showHeader = true,
  sectionConfig,
  enablePagination = true,
}: {
  showHeader?: boolean;
  sectionConfig?: HomepageSectionConfig;
  enablePagination?: boolean;
}) {
  const {
    settings,
    activeProducts,
    activeCategories,
    activeBrands,
    activeSkinTypes,
    activeSkinConcerns,
    filters,
    setFilters,
    resetFilters,
    savedOnly,
    setSavedOnly,
    wishlist,
    openSearchResults,
    navigateToTarget,
    recentlyViewedProducts,
    locale,
    banglaEnabled,
    t,
  } = useStore();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [filters, savedOnly]);

  const flattenedCategories = useMemo(
    () => flattenCategoryTree(activeCategories, { activeOnly: true }),
    [activeCategories]
  );

  const selectedCategoryRecord = useMemo(
    () =>
      activeCategories.find(
        (c) => c.id === filters.category || c.name === filters.category
      ) ?? null,
    [activeCategories, filters.category]
  );

  const brandNames = useMemo(() => {
    const fromRecords = activeBrands.map((b) => b.name);
    const fromProducts = activeProducts.map((p) => p.brand);
    const unique = Array.from(new Set([...fromRecords, ...fromProducts])).sort();
    return ['All', ...unique];
  }, [activeBrands, activeProducts]);

  const selectedSkinTypeRecord = useMemo(
    () =>
      activeSkinTypes.find(
        (st) => st.id === filters.skinType || st.name === filters.skinType
      ) ?? null,
    [activeSkinTypes, filters.skinType]
  );

  const selectedConcernRecord = useMemo(
    () =>
      activeSkinConcerns.find(
        (sc) => sc.id === filters.concern || sc.name === filters.concern
      ) ?? null,
    [activeSkinConcerns, filters.concern]
  );

  const parsedMinPrice = filters.minPrice.trim() !== '' ? Number(filters.minPrice) : null;
  const parsedMaxPrice = filters.maxPrice.trim() !== '' ? Number(filters.maxPrice) : null;

  const hasActiveFilters =
    filters.search !== '' ||
    filters.category !== 'All' ||
    filters.brand !== 'All' ||
    filters.minPrice.trim() !== '' ||
    filters.maxPrice.trim() !== '' ||
    filters.availability !== 'all' ||
    filters.skinType !== 'All' ||
    filters.concern !== 'All' ||
    savedOnly;

  const filteredProducts = useMemo(() => {
    const query = filters.search.trim().toLowerCase();

    const matched = activeProducts.filter((p) => {
      if (savedOnly && !wishlist.includes(p.id)) return false;

      if (filters.category !== 'All') {
        if (selectedCategoryRecord) {
          if (
            !productMatchesCategoryBranch(
              p,
              activeCategories,
              selectedCategoryRecord.id,
              true
            )
          ) {
            return false;
          }
        } else if (p.category !== filters.category) {
          return false;
        }
      }

      if (filters.brand !== 'All') {
        const matchedBrand = activeBrands.find(
          (b) => b.name.toLowerCase() === filters.brand.toLowerCase()
        );
        if (matchedBrand) {
          if (!productMatchesBrand(p, matchedBrand)) return false;
        } else if (p.brand !== filters.brand) {
          return false;
        }
      }

      if (filters.skinType !== 'All') {
        if (selectedSkinTypeRecord) {
          if (!productMatchesSkinType(p, selectedSkinTypeRecord)) return false;
        } else if (!p.skinTypes.includes(filters.skinType)) {
          return false;
        }
      }

      if (filters.concern !== 'All') {
        if (selectedConcernRecord) {
          if (!productMatchesSkinConcern(p, selectedConcernRecord)) return false;
        } else if (!p.concerns.includes(filters.concern)) {
          return false;
        }
      }

      const startPrice = getStartingPriceInfo(p);
      if (parsedMinPrice !== null && !Number.isNaN(parsedMinPrice)) {
        if (startPrice.effectivePriceBdt < parsedMinPrice) return false;
      }
      if (parsedMaxPrice !== null && !Number.isNaN(parsedMaxPrice)) {
        if (startPrice.effectivePriceBdt > parsedMaxPrice) return false;
      }

      if (filters.availability !== 'all') {
        const totalStock = getTotalProductStock(p);
        if (filters.availability === 'in-stock' && totalStock <= 0) return false;
        if (filters.availability === 'on-sale' && !startPrice.isOnSale) return false;
        if (filters.availability === 'low-stock') {
          if (totalStock <= 0) return false;
          const isLow = productUsesVariants(p)
            ? p.variants.some(
                (v) => v.stock > 0 && v.stock <= resolveLowStockThreshold(p, v, settings)
              )
            : totalStock <= resolveLowStockThreshold(p, null, settings);
          if (!isLow) return false;
        }
      }

      if (query) {
        const haystack = [
          p.name,
          p.nameBn ?? '',
          p.sku ?? '',
          p.brand,
          p.category,
          p.shortSummary,
          ...p.keyIngredients,
          ...p.skinTypes,
          ...p.concerns,
          ...p.variants.map((v) => `${v.label} ${v.sku}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    if (!hasActiveFilters && sectionConfig?.featuredIds && sectionConfig.featuredIds.length > 0 && !enablePagination) {
      const picked = sectionConfig.featuredIds
        .map((id) => matched.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (picked.length > 0) return picked;
    }

    const getMinPrice = (p: (typeof matched)[number]) =>
      getStartingPriceInfo(p).effectivePriceBdt;

    return [...matched].sort((a, b) => {
      if (filters.sortBy === 'price-asc') return getMinPrice(a) - getMinPrice(b);
      if (filters.sortBy === 'price-desc') return getMinPrice(b) - getMinPrice(a);
      if (filters.sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt);
      if (filters.sortBy === 'popular') {
        const popDiff = (b.popularityScore ?? 0) - (a.popularityScore ?? 0);
        if (popDiff !== 0) return popDiff;
        if (Boolean(a.bestSeller) !== Boolean(b.bestSeller)) return a.bestSeller ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      const popDiff = (b.popularityScore ?? 0) - (a.popularityScore ?? 0);
      if (popDiff !== 0) return popDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [
    activeProducts,
    activeCategories,
    activeBrands,
    selectedCategoryRecord,
    selectedSkinTypeRecord,
    selectedConcernRecord,
    filters,
    parsedMinPrice,
    parsedMaxPrice,
    settings,
    savedOnly,
    wishlist,
    hasActiveFilters,
    sectionConfig?.featuredIds,
    enablePagination,
  ]);

  const totalPages = enablePagination
    ? Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE))
    : 1;
  const safePage = Math.min(currentPage, totalPages);

  const visibleProducts = useMemo(() => {
    if (!enablePagination) {
      const cap = sectionConfig?.maxItems ?? 6;
      return filteredProducts.slice(0, cap);
    }
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [enablePagination, filteredProducts, safePage, sectionConfig?.maxItems]);

  const pageRangeStart = filteredProducts.length === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const pageRangeEnd = enablePagination
    ? Math.min(safePage * ITEMS_PER_PAGE, filteredProducts.length)
    : visibleProducts.length;

  const hasAdvancedActive =
    filters.brand !== 'All' ||
    filters.skinType !== 'All' ||
    filters.concern !== 'All' ||
    filters.minPrice.trim() !== '' ||
    filters.maxPrice.trim() !== '' ||
    filters.availability !== 'all';

  const headingTitle =
    pickLocalized(sectionConfig?.title, sectionConfig?.titleBn, locale, banglaEnabled) ||
    t.catalog.title;
  const ctaText = pickLocalized(
    sectionConfig?.ctaLabel,
    sectionConfig?.ctaLabelBn,
    locale,
    banglaEnabled
  );

  return (
    <section id="catalog-section" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      {showHeader && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--jc-accent)]">{t.catalog.kicker}</p>
            <h2 className="font-editorial mt-1 text-3xl font-semibold text-[var(--jc-heading)] sm:text-4xl">
              {headingTitle}
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <p className="text-sm text-[var(--jc-paragraph)] tabular-nums">
              {filteredProducts.length > 0
                ? `${t.catalog.showing} ${pageRangeStart}–${pageRangeEnd} ${t.catalog.of} ${filteredProducts.length} ${t.catalog.authenticItems}`
                : `${t.catalog.showing} 0 ${t.catalog.of} ${activeProducts.length} ${t.catalog.authenticItems}`}
            </p>
            {ctaText && !enablePagination && (
              <button
                type="button"
                onClick={() => navigateToTarget(sectionConfig?.ctaTarget || 'shop')}
                className="text-xs font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline whitespace-nowrap"
              >
                {ctaText} &rarr;
              </button>
            )}
          </div>
        </div>
      )}

      {/* Discovery Toolbar */}
      <div className="mt-6 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--jc-paragraph)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder={t.catalog.searchPlaceholder}
              aria-label="Search beauty products"
              className="min-h-[44px] w-full rounded-lg border border-[#E9DCE2] bg-[var(--jc-bg)] pr-9 pl-10 text-sm text-[var(--jc-heading)] placeholder:text-[#8E6F80] focus:border-[var(--jc-accent)] focus:bg-[var(--jc-card-bg)] focus:outline-none"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, search: '' }))}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--jc-paragraph)] hover:text-[var(--jc-heading)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                showAdvancedFilters || hasAdvancedActive
                  ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[var(--jc-heading)]'
                  : 'border-[#E9DCE2] bg-[var(--jc-bg)] text-[var(--jc-heading)] hover:border-[#E9A3BD]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filters (Brand, Price, Skin)</span>
            </button>

            {settings.wishlistEnabled && (
              <button
                type="button"
                onClick={() => setSavedOnly((prev) => !prev)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  savedOnly
                    ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                    : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F] hover:border-[#E9A3BD]'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${savedOnly ? 'fill-current text-[var(--jc-accent)]' : ''}`}
                />
                <span className="tabular-nums">
                  {t.catalog.saved} ({wishlist.length})
                </span>
              </button>
            )}

            {filters.search.trim() !== '' && (
              <button
                type="button"
                onClick={() => openSearchResults(filters.search)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[var(--jc-accent)] hover:border-[var(--jc-accent)] whitespace-nowrap"
              >
                Search Page
              </button>
            )}

            <select
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  sortBy: e.target.value as typeof filters.sortBy,
                }))
              }
              aria-label="Sort products"
              className="min-h-[44px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="popular">Sort: Most Popular</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="newest">Newest Arrivals</option>
            </select>
          </div>
        </div>

        {/* Dynamic Category Tabs */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilters((prev) => ({ ...prev, category: 'All' }))}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              filters.category === 'All'
                ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                : 'bg-[#F2F0F1] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
            }`}
          >
            {banglaEnabled && locale === 'bn' ? 'সবগুলো' : 'All'}
          </button>

          {flattenedCategories.map(({ category, depth }) => {
            const active =
              filters.category === category.id || filters.category === category.name;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, category: category.id }))}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                    : depth > 0
                    ? 'border border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
                    : 'bg-[#F2F0F1] text-[var(--jc-heading)] hover:bg-[#F8DDE9]'
                }`}
              >
                {depth > 0 ? '↳ ' : ''}
                {pickLocalized(category.name, category.nameBn, locale, banglaEnabled)}
              </button>
            );
          })}
        </div>

        {/* Brand, Skin Type, Concern, Price Range & Availability Filters */}
        {showAdvancedFilters && (
          <div className="mt-4 space-y-4 border-t border-[#E9DCE2] pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="filter-brand"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Brand
                </label>
                <select
                  id="filter-brand"
                  value={filters.brand}
                  onChange={(e) => setFilters((prev) => ({ ...prev, brand: e.target.value }))}
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  {brandNames.map((b) => (
                    <option key={b} value={b}>
                      {b === 'All' ? 'All International Brands' : b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-skintype"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Skin Type
                </label>
                <select
                  id="filter-skintype"
                  value={filters.skinType}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      skinType: e.target.value,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  <option value="All">Any Skin Type</option>
                  {activeSkinTypes.map((st) => (
                    <option key={st.id} value={st.name}>
                      {banglaEnabled && locale === 'bn' && st.nameBn
                        ? `${st.name} (${st.nameBn})`
                        : st.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-concern"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Skin Concern
                </label>
                <select
                  id="filter-concern"
                  value={filters.concern}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      concern: e.target.value,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  <option value="All">All Concerns</option>
                  {activeSkinConcerns.map((sc) => (
                    <option key={sc.id} value={sc.name}>
                      {banglaEnabled && locale === 'bn' && sc.nameBn
                        ? `${sc.name} (${sc.nameBn})`
                        : sc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="filter-availability"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Availability &amp; Offers
                </label>
                <select
                  id="filter-availability"
                  value={filters.availability}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      availability: e.target.value as typeof filters.availability,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  <option value="all">All Stock Statuses</option>
                  <option value="in-stock">In Stock Only</option>
                  <option value="low-stock">Limited Stock</option>
                  <option value="on-sale">On Sale / Discounted</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-min-price"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Min Price (৳ BDT)
                </label>
                <input
                  id="filter-min-price"
                  type="number"
                  min={0}
                  step={50}
                  value={filters.minPrice}
                  onChange={(e) => setFilters((prev) => ({ ...prev, minPrice: e.target.value }))}
                  placeholder="e.g. 800"
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] tabular-nums focus:border-[var(--jc-accent)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="filter-max-price"
                  className="mb-1 block text-xs font-medium text-[#754C62]"
                >
                  Max Price (৳ BDT)
                </label>
                <input
                  id="filter-max-price"
                  type="number"
                  min={0}
                  step={50}
                  value={filters.maxPrice}
                  onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
                  placeholder="e.g. 2500"
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] tabular-nums focus:border-[var(--jc-accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-medium text-[#754C62]">Quick Budget:</span>
              {[
                { label: 'Any Price', min: '', max: '' },
                { label: 'Under ৳1,500', min: '', max: '1500' },
                { label: '৳1,500 – ৳2,500', min: '1500', max: '2500' },
                { label: 'Over ৳2,500', min: '2500', max: '' },
              ].map((preset) => {
                const isSelected =
                  filters.minPrice === preset.min && filters.maxPrice === preset.max;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setFilters((prev) => ({
                        ...prev,
                        minPrice: preset.min,
                        maxPrice: preset.max,
                      }))
                    }
                    className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                      isSelected
                        ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                        : 'border-[#E9DCE2] bg-white text-[#754C62] hover:border-[#E9A3BD]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {hasActiveFilters && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2F0F1] pt-3 text-xs text-[#754C62]">
            <div className="flex flex-wrap items-center gap-2">
              <span>Active filters:</span>
              {filters.category !== 'All' && (
                <span>
                  {selectedCategoryRecord
                    ? pickLocalized(
                        selectedCategoryRecord.name,
                        selectedCategoryRecord.nameBn,
                        locale,
                        banglaEnabled
                      )
                    : filters.category}
                </span>
              )}
              {filters.brand !== 'All' && <span>· {filters.brand}</span>}
              {filters.skinType !== 'All' && <span>· {filters.skinType}</span>}
              {filters.concern !== 'All' && <span>· {filters.concern}</span>}
              {(filters.minPrice || filters.maxPrice) && (
                <span className="tabular-nums">
                  · ৳{filters.minPrice || '0'}–{filters.maxPrice ? `৳${filters.maxPrice}` : 'Max'}
                </span>
              )}
              {filters.availability !== 'all' && <span>· {filters.availability}</span>}
              {savedOnly && <span>· {t.catalog.saved}</span>}
            </div>
            <button
              type="button"
              onClick={() => {
                resetFilters();
                setSavedOnly(false);
              }}
              className="inline-flex items-center gap-1 font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t.catalog.resetAll}</span>
            </button>
          </div>
        )}
      </div>

      {/* Product Grid */}
      {visibleProducts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-6 py-14 text-center">
          <p className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            {t.catalog.noMatchesTitle}
          </p>
          <p className="mt-2 text-sm text-[var(--jc-paragraph)]">{t.catalog.noMatchesSub}</p>
          <button
            type="button"
            onClick={() => {
              resetFilters();
              setSavedOnly(false);
            }}
            className="mt-5 inline-flex min-h-[42px] items-center rounded-lg bg-[var(--jc-btn-bg)] px-5 py-2 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            {t.catalog.resetAll}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {visibleProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {enablePagination && totalPages > 1 && (
            <nav
              aria-label="Shop catalog pagination"
              className="mt-9 flex flex-wrap items-center justify-between gap-4 border-t border-[#E9DCE2] pt-6"
            >
              <p className="text-xs text-[#754C62] tabular-nums">
                Page {safePage} of {totalPages} · Showing {pageRangeStart}–{pageRangeEnd} of{' '}
                {filteredProducts.length}
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => {
                    setCurrentPage((p) => Math.max(1, p - 1));
                    document
                      .getElementById('catalog-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => {
                      setCurrentPage(pageNum);
                      document
                        .getElementById('catalog-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    aria-current={pageNum === safePage ? 'page' : undefined}
                    className={`flex h-10 min-w-[40px] items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums transition-colors ${
                      pageNum === safePage
                        ? 'border-[var(--jc-btn-bg)] bg-[var(--jc-btn-bg)] text-[var(--jc-btn-text)]'
                        : 'border-[#E9DCE2] bg-[var(--jc-card-bg)] text-[var(--jc-heading)] hover:border-[var(--jc-accent)]'
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => {
                    setCurrentPage((p) => Math.min(totalPages, p + 1));
                    document
                      .getElementById('catalog-section')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E9DCE2] bg-[var(--jc-card-bg)] px-3 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)] disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {enablePagination && recentlyViewedProducts.length > 0 && (
        <div className="mt-12 border-t border-[#E9DCE2] pt-8">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[var(--jc-accent)]">Browsing History</p>
              <h3 className="font-editorial mt-0.5 text-2xl font-semibold text-[var(--jc-heading)]">
                Recently Viewed
              </h3>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyViewedProducts.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
