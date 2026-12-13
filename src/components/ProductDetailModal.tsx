import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Heart,
  MessageSquarePlus,
  Minus,
  Plus,
  Share2,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { formatBdt, formatShortDate } from '../utils/format';
import { resolveLowStockThreshold } from '../utils/inventoryHelpers';
import {
  DEFAULT_VARIANT_ID,
  getOrderedProductImages,
  getProductVariantOrDefault,
  getStartingPriceInfo,
  isProductPubliclyVisible,
  productUsesVariants,
  resolveProductStatus,
} from '../utils/productHelpers';
import { ProductVisual } from './ProductVisual';

export function ProductDetailModal() {
  const {
    settings,
    locale,
    activeProducts,
    activeReviews,
    categories,
    brands,
    activeSkinTypes,
    activeSkinConcerns,
    selectedProduct,
    isPreviewModal,
    openProductModal,
    closeProductModal,
    openCategoryBySlug,
    openBrandDetail,
    openSkinTypeBySlug,
    openSkinConcernBySlug,
    addToCart,
    buyNow,
    wishlist,
    toggleWishlist,
    setIsCartOpen,
    submitProductReview,
    activeCustomer,
    showToast,
  } = useStore();

  const [variantIdx, setVariantIdx] = useState(0);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<'about' | 'ingredients' | 'usage'>('about');

  // Review composer state
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewName, setReviewName] = useState(activeCustomer?.fullName ?? '');
  const [reviewLocation, setReviewLocation] = useState(activeCustomer?.savedArea ?? '');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewSkinType, setReviewSkinType] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewOrderId, setReviewOrderId] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVariantIdx(0);
    setSelectedImageIdx(0);
    setQuantity(1);
    setActiveTab('about');
    setShowReviewForm(false);
    setReviewError('');
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedProduct?.id]);

  useEffect(() => {
    if (!selectedProduct) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProductModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProduct, closeProductModal]);

  const productReviews = useMemo(() => {
    if (!selectedProduct) return [];
    return activeReviews.filter((r) => r.productId === selectedProduct.id);
  }, [activeReviews, selectedProduct]);

  const avgRating = useMemo(() => {
    if (productReviews.length === 0) return 0;
    const sum = productReviews.reduce((acc, r) => acc + r.rating, 0);
    return Math.round((sum / productReviews.length) * 10) / 10;
  }, [productReviews]);

  const relatedProducts = useMemo(() => {
    if (!selectedProduct) return [];
    const currentConcerns = new Set(selectedProduct.concerns.map((c) => c.toLowerCase()));
    const currentCats = new Set(
      [selectedProduct.categoryId, ...(selectedProduct.categoryIds ?? [])].filter(Boolean)
    );
    return activeProducts
      .filter((p) => p.id !== selectedProduct.id)
      .map((p) => {
        let score = 0;
        if (p.categoryId && currentCats.has(p.categoryId)) score += 4;
        if (p.category.toLowerCase() === selectedProduct.category.toLowerCase()) score += 3;
        if (p.brand.toLowerCase() === selectedProduct.brand.toLowerCase()) score += 2;
        for (const c of p.concerns) {
          if (currentConcerns.has(c.toLowerCase())) score += 2;
        }
        return { product: p, score };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.product.popularityScore ?? 0) - (a.product.popularityScore ?? 0)
      )
      .slice(0, 3)
      .map((entry) => entry.product);
  }, [activeProducts, selectedProduct]);

  if (!selectedProduct) return null;

  const usesVariants = productUsesVariants(selectedProduct);
  const requestedVariantId = usesVariants
    ? selectedProduct.variants[variantIdx]?.id ?? selectedProduct.variants[0]?.id
    : DEFAULT_VARIANT_ID;
  const resolved = getProductVariantOrDefault(selectedProduct, requestedVariantId);
  const variant = resolved?.variant;
  const effectivePrice = resolved?.effectivePrice;

  const orderedImages = getOrderedProductImages(selectedProduct);
  const safeImageIdx =
    orderedImages.length > 0 ? Math.min(selectedImageIdx, orderedImages.length - 1) : 0;
  const activeImage = orderedImages[safeImageIdx];

  const isOutOfStock = !variant || variant.stock <= 0;
  const lowThreshold = resolveLowStockThreshold(selectedProduct, variant ?? null, settings);
  const isLowStock = !isOutOfStock && (variant?.stock ?? 0) <= lowThreshold;
  const isWishlisted = wishlist.includes(selectedProduct.id);
  const productStatus = resolveProductStatus(selectedProduct);
  const isPublic = isProductPubliclyVisible(selectedProduct);
  const displayName =
    locale === 'bn' && selectedProduct.nameBn ? selectedProduct.nameBn : selectedProduct.name;

  const linkedCategories = categories.filter(
    (c) =>
      c.id === selectedProduct.categoryId ||
      selectedProduct.categoryIds?.includes(c.id) ||
      c.name.toLowerCase() === selectedProduct.category.toLowerCase()
  );

  const optionTypeHeading = usesVariants
    ? Array.from(
        new Set(
          selectedProduct.variants
            .map((v) => v.optionType)
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
        )
      ).join(' / ') || 'Option / Shade'
    : null;

  const handleAdd = () => {
    if (!variant || (isPreviewModal && !isPublic)) return;
    const added = addToCart(selectedProduct.id, variant.id, quantity);
    if (added) {
      closeProductModal();
      setIsCartOpen(true);
    }
  };

  const handleBuyNow = () => {
    if (!variant || (isPreviewModal && !isPublic)) return;
    buyNow(selectedProduct.id, variant.id, quantity);
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#${selectedProduct.slug}`;
    const shareTitle = `${selectedProduct.brand} ${displayName} — Juniha Care`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: selectedProduct.shortSummary,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Product link copied for sharing', 'success');
    } catch {
      showToast(`Share: ${shareTitle}`, 'neutral');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    if (reviewName.trim().length < 2) {
      setReviewError('Please enter your name.');
      return;
    }
    if (reviewComment.trim().length < 6) {
      setReviewError('Please write at least a short sentence about your experience.');
      return;
    }
    setIsSubmittingReview(true);
    try {
      const res = await submitProductReview(selectedProduct.id, {
        authorName: reviewName.trim(),
        location: reviewLocation.trim() || undefined,
        rating: reviewRating,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim(),
        skinType: reviewSkinType.trim() || undefined,
        orderId: reviewOrderId.trim() || undefined,
      });
      if (!res.ok) {
        setReviewError(res.error);
        return;
      }
      setReviewTitle('');
      setReviewComment('');
      setReviewOrderId('');
      setShowReviewForm(false);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 flex items-end justify-center bg-[#57243F]/45 p-0 backdrop-blur-xs sm:items-center sm:p-4 ${
        isPreviewModal ? 'z-[60]' : 'z-50'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeProductModal();
      }}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
        {isPreviewModal && (
          <div className="flex items-center justify-between gap-3 border-b border-[#E9A3BD]/60 bg-[#F8DDE9] px-5 py-2.5 text-xs text-[#57243F]">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Eye className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
              <span>
                Admin Preview · Status: <strong className="uppercase">{productStatus}</strong>
                {!isPublic && ' (Hidden from shoppers until published as Active)'}
              </span>
            </span>
            <button
              type="button"
              onClick={closeProductModal}
              className="font-semibold text-[var(--jc-accent)] hover:underline whitespace-nowrap"
            >
              Close Preview
            </button>
          </div>
        )}

        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
          <button
            type="button"
            onClick={closeProductModal}
            aria-label="Close product details"
            className="sticky top-3 right-3 z-20 float-right m-3 flex h-10 w-10 items-center justify-center rounded-full border border-[#E9DCE2] bg-white text-[#57243F] transition-colors hover:bg-[#F2F0F1]"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="grid grid-cols-1 gap-6 p-5 sm:p-8 md:grid-cols-12 md:gap-8">
            {/* Multi-Image Gallery & Authenticity Box */}
            <div className="md:col-span-5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[#EDE9D0]/45 md:aspect-square">
                <ProductVisual
                  product={selectedProduct}
                  imageUrlOverride={activeImage?.url}
                  altTextOverride={activeImage?.altText}
                />

                {effectivePrice?.isOnSale && (
                  <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-[var(--jc-accent)] px-2.5 py-1 text-xs font-semibold text-white tabular-nums shadow-xs">
                    -{effectivePrice.discountPercent}%
                  </span>
                )}

                {orderedImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImageIdx((idx) =>
                          idx === 0 ? orderedImages.length - 1 : idx - 1
                        )
                      }
                      aria-label="Previous product photo"
                      className="absolute top-1/2 left-2.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#E9DCE2] bg-white/90 text-[#57243F] shadow-xs hover:bg-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImageIdx((idx) => (idx + 1) % orderedImages.length)
                      }
                      aria-label="Next product photo"
                      className="absolute top-1/2 right-2.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#E9DCE2] bg-white/90 text-[#57243F] shadow-xs hover:bg-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>

              {orderedImages.length > 1 && (
                <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                  {orderedImages.map((img, idx) => {
                    const isSelected = idx === safeImageIdx;
                    return (
                      <button
                        key={img.id || `${img.url}-${idx}`}
                        type="button"
                        onClick={() => setSelectedImageIdx(idx)}
                        aria-label={`View image ${idx + 1}: ${img.altText || displayName}`}
                        className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-white transition-all ${
                          isSelected
                            ? 'border-[var(--jc-accent)] ring-1 ring-[var(--jc-accent)]/30'
                            : 'border-[#E9DCE2] opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.altText || `${selectedProduct.name} view ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-4 rounded-xl border border-[#D6C7E6] bg-[#E9E0F2]/45 p-3.5 text-xs text-[#57243F]">
                <div className="flex items-center gap-2 font-semibold text-[#57243F]">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-[var(--jc-accent)]"
                    aria-hidden="true"
                  />
                  <span>Batch-Verified {selectedProduct.originCountry} Import</span>
                </div>
                <p className="mt-1 leading-relaxed text-[#754C62]">
                  {selectedProduct.authenticityNote?.trim() ||
                    'Stored in climate-controlled Dhaka warehouse. Sealed original manufacturer packaging.'}
                </p>
              </div>
            </div>

            {/* Product Details */}
            <div className="flex flex-col md:col-span-7">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#754C62]">
                {(() => {
                  const matchedBrand =
                    brands.find((b) => b.id === selectedProduct.brandId) ??
                    brands.find(
                      (b) => b.name.toLowerCase() === selectedProduct.brand.toLowerCase()
                    );
                  return matchedBrand ? (
                    <button
                      type="button"
                      onClick={() => {
                        closeProductModal();
                        openBrandDetail(matchedBrand.slug);
                      }}
                      className="uppercase tracking-wider text-[var(--jc-accent)] hover:underline"
                    >
                      {matchedBrand.name}
                    </button>
                  ) : (
                    <span className="uppercase tracking-wider text-[var(--jc-accent)]">
                      {selectedProduct.brand}
                    </span>
                  );
                })()}
                <span aria-hidden="true">·</span>
                {linkedCategories.length > 0 ? (
                  linkedCategories.map((cat, idx) => (
                    <span key={cat.id} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <span aria-hidden="true">/</span>}
                      <button
                        type="button"
                        onClick={() => {
                          closeProductModal();
                          openCategoryBySlug(cat.slug);
                        }}
                        className="hover:text-[var(--jc-accent)] hover:underline"
                      >
                        {locale === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                      </button>
                    </span>
                  ))
                ) : (
                  <span>{selectedProduct.category}</span>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono">SKU {variant?.sku ?? selectedProduct.sku}</span>
                {selectedProduct.weightLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selectedProduct.weightLabel}</span>
                  </>
                )}
              </div>

              <h2
                id="pdp-title"
                className="font-editorial mt-2 text-2xl font-semibold leading-tight text-[#57243F] sm:text-3xl"
              >
                {displayName}
              </h2>

              {locale === 'en' && selectedProduct.nameBn && (
                <p className="mt-1 text-xs font-medium text-[#754C62]">{selectedProduct.nameBn}</p>
              )}

              {productReviews.length > 0 && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-0.5 text-[var(--jc-accent)]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-3.5 w-3.5 ${
                          i < Math.round(avgRating) ? 'fill-current' : 'text-[#E9DCE2]'
                        }`}
                      />
                    ))}
                  </span>
                  <span className="font-semibold text-[#57243F] tabular-nums">{avgRating}</span>
                  <a
                    href="#pdp-reviews"
                    className="text-[#754C62] hover:text-[var(--jc-accent)] hover:underline tabular-nums"
                  >
                    ({productReviews.length} {productReviews.length === 1 ? 'review' : 'reviews'})
                  </a>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-baseline gap-3 tabular-nums">
                <span className="text-2xl font-bold text-[#57243F]">
                  {formatBdt(effectivePrice?.effectivePriceBdt ?? 0)}
                </span>
                {effectivePrice?.isOnSale && (
                  <>
                    <span className="text-sm text-[#8A6779] line-through">
                      {formatBdt(effectivePrice.regularPriceBdt)}
                    </span>
                    <span className="text-xs font-semibold text-[var(--jc-accent)]">
                      {effectivePrice.discountPercent}% OFF · Save{' '}
                      {formatBdt(effectivePrice.savingsBdt)}
                    </span>
                  </>
                )}
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    isOutOfStock
                      ? 'text-[#9E3548]'
                      : isLowStock
                      ? 'text-[var(--jc-accent)]'
                      : 'text-[#3F6A4F]'
                  }`}
                >
                  {isOutOfStock
                    ? 'Out of Stock'
                    : isLowStock
                    ? `Low Stock — Only ${variant?.stock ?? 0} left`
                    : `In Stock (${variant?.stock ?? 0} available)`}
                </span>
              </div>

              {isOutOfStock && (
                <div
                  role="status"
                  className="mt-3 rounded-xl border border-[#DF9AA7] bg-[#FBECEF] px-3.5 py-2.5 text-xs font-medium text-[#9E3548]"
                >
                  Currently out of stock{usesVariants ? ' for this option' : ''}. Select another
                  variant if available, or save to your wishlist for restock alerts.
                </div>
              )}

              {effectivePrice?.isOnSale && selectedProduct.saleEndsAt && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--jc-accent)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Scheduled offer valid until {formatShortDate(selectedProduct.saleEndsAt)}
                  </span>
                </p>
              )}

              <p className="mt-3 text-sm leading-relaxed text-[#754C62]">
                {selectedProduct.shortSummary}
              </p>

              {/* Optional Variant Selector */}
              {usesVariants && selectedProduct.variants.length > 0 && (
                <div className="mt-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                    Select {optionTypeHeading}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedProduct.variants.map((v, idx) => {
                      const active = idx === variantIdx;
                      const varOut = v.stock <= 0;
                      const varResolved = getProductVariantOrDefault(selectedProduct, v.id);
                      const varPrice = varResolved?.effectivePrice.effectivePriceBdt ?? v.priceBdt;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setVariantIdx(idx);
                            setQuantity(1);
                          }}
                          className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[var(--jc-accent)] bg-[#F8DDE9]/75 text-[#A60062]'
                              : varOut
                              ? 'border-[#E9DCE2] bg-[#F2F0F1] text-[#8A6779] line-through'
                              : 'border-[#E9DCE2] bg-white text-[#57243F] hover:border-[#E9A3BD]'
                          }`}
                        >
                          {v.shadeHex && (
                            <span
                              className="h-3 w-3 rounded-full border border-black/15"
                              style={{ backgroundColor: v.shadeHex }}
                              aria-hidden="true"
                            />
                          )}
                          <span>{v.label}</span>
                          <span className="text-[#754C62] tabular-nums">
                            {varOut ? '(Out of Stock)' : `(${formatBdt(varPrice)})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Save & Share Quick Actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {settings.wishlistEnabled && (
                  <button
                    type="button"
                    onClick={() => toggleWishlist(selectedProduct.id)}
                    aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors ${
                      isWishlisted
                        ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[var(--jc-accent)]'
                        : 'border-[#E9DCE2] bg-white text-[#57243F] hover:border-[#E9A3BD] hover:text-[var(--jc-accent)]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
                    <span>{isWishlisted ? 'Saved to Wishlist' : 'Save to Wishlist'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={`Share ${displayName}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3.5 text-xs font-medium text-[#57243F] transition-colors hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share</span>
                </button>
              </div>

              <div className="mt-5 space-y-2 border-t border-[#E9DCE2] pt-4 text-xs text-[#754C62]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-[#57243F]">Suitable Skin Types:</strong>
                  {selectedProduct.skinTypes.map((label, idx) => {
                    const matched =
                      activeSkinTypes.find(
                        (st) =>
                          selectedProduct.skinTypeIds?.includes(st.id) &&
                          st.name.toLowerCase() === label.toLowerCase()
                      ) ??
                      activeSkinTypes.find((st) => st.name.toLowerCase() === label.toLowerCase());
                    return (
                      <span key={`${label}-${idx}`} className="inline-flex items-center gap-1.5">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        {matched ? (
                          <button
                            type="button"
                            onClick={() => {
                              closeProductModal();
                              openSkinTypeBySlug(matched.slug);
                            }}
                            className="font-medium text-[var(--jc-accent)] hover:underline"
                          >
                            {locale === 'bn' && matched.nameBn ? matched.nameBn : matched.name}
                          </button>
                        ) : (
                          <span>{label}</span>
                        )}
                      </span>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-[#57243F]">Targeted Concerns:</strong>
                  {selectedProduct.concerns.map((label, idx) => {
                    const matched =
                      activeSkinConcerns.find(
                        (sc) =>
                          selectedProduct.concernIds?.includes(sc.id) &&
                          sc.name.toLowerCase() === label.toLowerCase()
                      ) ??
                      activeSkinConcerns.find(
                        (sc) => sc.name.toLowerCase() === label.toLowerCase()
                      );
                    return (
                      <span key={`${label}-${idx}`} className="inline-flex items-center gap-1.5">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        {matched ? (
                          <button
                            type="button"
                            onClick={() => {
                              closeProductModal();
                              openSkinConcernBySlug(matched.slug);
                            }}
                            className="font-medium text-[var(--jc-accent)] hover:underline"
                          >
                            {locale === 'bn' && matched.nameBn ? matched.nameBn : matched.name}
                          </button>
                        ) : (
                          <span>{label}</span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 border-t border-[#E9DCE2] pt-4">
                <div className="flex gap-4 border-b border-[#E9DCE2]">
                  {(
                    [
                      { id: 'about', label: 'Formula & Benefits' },
                      { id: 'ingredients', label: 'Key Actives' },
                      { id: 'usage', label: 'Usage & Storage' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative pb-2.5 text-xs font-semibold transition-colors ${
                        activeTab === tab.id
                          ? 'text-[#57243F]'
                          : 'text-[#754C62] hover:text-[#57243F]'
                      }`}
                    >
                      {tab.label}
                      {activeTab === tab.id && (
                        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--jc-accent)]" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#57243F]">
                  {activeTab === 'about' && (
                    <>
                      <p>{selectedProduct.description}</p>
                      {selectedProduct.benefits && selectedProduct.benefits.length > 0 && (
                        <div>
                          <p className="mb-1.5 font-semibold text-[#57243F]">Key Benefits</p>
                          <ul className="space-y-1">
                            {selectedProduct.benefits.map((benefit) => (
                              <li key={benefit} className="flex items-start gap-1.5">
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--jc-accent)]" />
                                <span>{benefit}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                  {activeTab === 'ingredients' && (
                    <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {selectedProduct.keyIngredients.map((ing) => (
                        <li key={ing} className="flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--jc-accent)]" />
                          <span>{ing}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {activeTab === 'usage' && (
                    <div className="space-y-2.5">
                      <p>{selectedProduct.howToUse}</p>
                      {(selectedProduct.shelfLife ||
                        selectedProduct.expiryInfo ||
                        selectedProduct.storageInstructions) && (
                        <dl className="grid grid-cols-1 gap-2 rounded-xl border border-[#E9DCE2] bg-white p-3 sm:grid-cols-2">
                          {selectedProduct.shelfLife && (
                            <div>
                              <dt className="text-[11px] font-semibold text-[#754C62]">
                                Shelf Life
                              </dt>
                              <dd className="text-xs text-[#57243F]">
                                {selectedProduct.shelfLife}
                              </dd>
                            </div>
                          )}
                          {selectedProduct.expiryInfo && (
                            <div>
                              <dt className="text-[11px] font-semibold text-[#754C62]">
                                Expiry Info
                              </dt>
                              <dd className="text-xs text-[#57243F]">
                                {selectedProduct.expiryInfo}
                              </dd>
                            </div>
                          )}
                          {selectedProduct.storageInstructions && (
                            <div className="sm:col-span-2">
                              <dt className="text-[11px] font-semibold text-[#754C62]">
                                Storage Instructions
                              </dt>
                              <dd className="text-xs text-[#57243F]">
                                {selectedProduct.storageInstructions}
                              </dd>
                            </div>
                          )}
                        </dl>
                      )}
                    </div>
                  )}
                </div>

                <p className="mt-4 text-[11px] leading-relaxed text-[#754C62]">
                  Cosmetic product details are provided for everyday beauty care only. Perform a
                  patch test before introducing new active formulas.
                </p>
              </div>
            </div>
          </div>

          {/* Customer Reviews Section */}
          {!isPreviewModal && (
            <div id="pdp-reviews" className="border-t border-[#E9DCE2] bg-white/75 p-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                    Customer Reviews ({productReviews.length})
                  </h3>
                  <p className="text-xs text-[#754C62]">
                    {productReviews.length > 0
                      ? `Average rating ${avgRating} out of 5 stars from verified and community buyers.`
                      : 'Be the first shopper to share how this formula feels in your daily routine.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReviewForm((prev) => !prev)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9A3BD] bg-white px-3.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showReviewForm ? 'Cancel Review' : 'Write a Review'}</span>
                </button>
              </div>

              {showReviewForm && (
                <form
                  onSubmit={handleSubmitReview}
                  className="mt-4 space-y-3 rounded-2xl border border-[#E9DCE2] bg-[#FFF9F5] p-4"
                >
                  {reviewError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 py-2 text-xs font-medium text-[#9E3548]"
                    >
                      {reviewError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={reviewName}
                        onChange={(e) => setReviewName(e.target.value)}
                        placeholder="e.g. Tasnim Rahman"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        City / Area (Optional)
                      </label>
                      <input
                        type="text"
                        value={reviewLocation}
                        onChange={(e) => setReviewLocation(e.target.value)}
                        placeholder="e.g. Dhaka"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        Rating
                      </label>
                      <div className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-3">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => setReviewRating(starVal)}
                            aria-label={`Rate ${starVal} star${starVal > 1 ? 's' : ''}`}
                            className="p-0.5 text-[var(--jc-accent)]"
                          >
                            <Star
                              className={`h-4 w-4 ${
                                starVal <= reviewRating ? 'fill-current' : 'text-[#E9DCE2]'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="ml-2 text-xs font-semibold text-[#57243F] tabular-nums">
                          {reviewRating}/5
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        Headline (Optional)
                      </label>
                      <input
                        type="text"
                        value={reviewTitle}
                        onChange={(e) => setReviewTitle(e.target.value)}
                        placeholder="e.g. Absorbs fast in humidity"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        Skin Type (Optional)
                      </label>
                      <select
                        value={reviewSkinType}
                        onChange={(e) => setReviewSkinType(e.target.value)}
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                      >
                        <option value="">Select skin type...</option>
                        {activeSkinTypes.map((st) => (
                          <option key={st.id} value={st.name}>
                            {st.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                        Order ID for Verified Badge (Optional)
                      </label>
                      <input
                        type="text"
                        value={reviewOrderId}
                        onChange={(e) => setReviewOrderId(e.target.value)}
                        placeholder="e.g. JC-1042"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs text-[#57243F]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#754C62]">
                      Your Review *
                    </label>
                    <textarea
                      required
                      rows={3}
                      minLength={6}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share texture, finish, or suitability notes..."
                      className="w-full rounded-lg border border-[#E9DCE2] bg-white px-3 py-2 text-xs text-[#57243F]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingReview}
                    className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-60"
                  >
                    {isSubmittingReview ? 'Publishing...' : 'Publish Review'}
                  </button>
                </form>
              )}

              {productReviews.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {productReviews.map((rev) => (
                    <article
                      key={rev.id}
                      className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-0.5 text-[var(--jc-accent)]">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`h-3.5 w-3.5 ${
                                i < rev.rating ? 'fill-current' : 'text-[#E9DCE2]'
                              }`}
                            />
                          ))}
                        </span>
                        {rev.verifiedPurchase && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2F633B]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            <span>Verified Buyer</span>
                          </span>
                        )}
                      </div>
                      {rev.title && (
                        <p className="mt-2 font-semibold text-[#57243F]">{rev.title}</p>
                      )}
                      <p className="mt-1 leading-relaxed text-[#754C62]">{rev.comment}</p>
                      <p className="mt-2.5 text-[11px] text-[#8A6779]">
                        <strong className="text-[#57243F]">{rev.authorName}</strong>
                        {rev.location ? ` · ${rev.location}` : ''}
                        {rev.skinType ? ` · ${rev.skinType}` : ''} ·{' '}
                        {formatShortDate(rev.createdAt)}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Related Products */}
          {relatedProducts.length > 0 && (
            <div className="border-t border-[#E9DCE2] bg-[#EDE9D0]/30 p-5 sm:p-8">
              <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                Pairs Well With Your Routine
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {relatedProducts.map((rel) => {
                  const relPrice = getStartingPriceInfo(rel);
                  const relName = locale === 'bn' && rel.nameBn ? rel.nameBn : rel.name;
                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => openProductModal(rel.id)}
                      className="group flex items-center gap-3 rounded-xl border border-[#E9DCE2] bg-white p-3 text-left transition-colors hover:border-[var(--jc-accent)]"
                    >
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EDE9D0]/45">
                        <ProductVisual product={rel} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#754C62]">
                          {rel.brand}
                        </p>
                        <p className="line-clamp-2 text-xs font-semibold text-[#57243F] group-hover:text-[var(--jc-accent)]">
                          {relName}
                        </p>
                        <div className="mt-1 flex items-baseline gap-1.5 text-xs font-bold text-[#57243F] tabular-nums">
                          <span>{formatBdt(relPrice.effectivePriceBdt)}</span>
                          {relPrice.isOnSale && (
                            <span className="text-[11px] font-normal text-[#8A6779] line-through">
                              {formatBdt(relPrice.regularPriceBdt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Add to Cart & Buy Now Bar */}
        <div className="sticky bottom-0 z-20 shrink-0 border-t border-[#E9DCE2] bg-[#FFF9F5]/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 sm:flex-initial">
              <p className="truncate text-xs font-semibold text-[#57243F]">{displayName}</p>
              <p className="truncate text-[11px] text-[#754C62] tabular-nums">
                {variant?.label} · {formatBdt(effectivePrice?.effectivePriceBdt ?? 0)}
              </p>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E9DCE2] bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1 || isOutOfStock}
                  aria-label="Decrease quantity"
                  className="flex h-11 w-9 items-center justify-center text-[#57243F] disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-7 text-center text-sm font-semibold text-[#57243F] tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(variant?.stock ?? 1, q + 1))}
                  disabled={isOutOfStock || quantity >= (variant?.stock ?? 1)}
                  aria-label="Increase quantity"
                  className="flex h-11 w-9 items-center justify-center text-[#57243F] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={isOutOfStock || (isPreviewModal && !isPublic)}
                onClick={handleAdd}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[#57243F] bg-white px-4 py-2.5 text-xs font-semibold text-[#57243F] transition-colors hover:bg-[#57243F] hover:text-white disabled:cursor-not-allowed disabled:border-[#E9DCE2] disabled:bg-[#F2F0F1] disabled:text-[#754C62] sm:flex-initial sm:min-w-[160px] whitespace-nowrap"
              >
                {isPreviewModal && !isPublic
                  ? 'Preview Only'
                  : isOutOfStock
                  ? 'Sold Out'
                  : `Add to Bag · ${formatBdt((effectivePrice?.effectivePriceBdt ?? 0) * quantity)}`}
              </button>

              <button
                type="button"
                disabled={isOutOfStock || (isPreviewModal && !isPublic)}
                onClick={handleBuyNow}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[var(--jc-accent)] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--jc-accent-hover)] disabled:cursor-not-allowed disabled:bg-[#F2F0F1] disabled:text-[#754C62] sm:flex-initial sm:min-w-[130px] whitespace-nowrap"
              >
                {isOutOfStock ? 'Unavailable' : 'Buy Now'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
