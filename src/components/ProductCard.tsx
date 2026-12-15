import { Heart, Plus } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types/store';
import { formatBdt } from '../utils/format';
import { resolveLowStockThreshold } from '../utils/inventoryHelpers';
import {
  DEFAULT_VARIANT_ID,
  getProductVariantOrDefault,
  getTotalProductStock,
  productUsesVariants,
} from '../utils/productHelpers';
import { pickLocalized } from '../utils/websiteHelpers';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const {
    settings,
    locale,
    banglaEnabled,
    openProductModal,
    addToCart,
    wishlist,
    toggleWishlist,
  } = useStore();
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);

  const usesVariants = productUsesVariants(product);
  const requestedVariantId = usesVariants
    ? product.variants[selectedVariantIdx]?.id ?? product.variants[0]?.id
    : DEFAULT_VARIANT_ID;
  const resolved = getProductVariantOrDefault(product, requestedVariantId);
  const variant = resolved?.variant;
  const effectivePrice = resolved?.effectivePrice;

  const totalStock = getTotalProductStock(product);
  const variantStock = variant?.stock ?? 0;
  const lowThreshold = resolveLowStockThreshold(product, variant ?? null, settings);
  const isWishlisted = wishlist.includes(product.id);
  const isOutOfStock = !variant || variantStock <= 0;
  const displayName = pickLocalized(product.name, product.nameBn, locale, banglaEnabled);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(87,36,63,0.14)]">
      {/* Studio Image Area */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--jc-secondary)]/45">
        <button
          type="button"
          onClick={() => openProductModal(product.id)}
          className="block h-full w-full text-left focus-visible:outline-none"
          aria-label={`View details for ${product.brand} ${displayName}`}
        >
          <ProductVisual
            product={product}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>

        {/* Single Discount Badge only when on sale */}
        {effectivePrice?.isOnSale && (
          <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-[var(--jc-discount)] px-2 py-1 text-[11px] font-semibold text-white tabular-nums shadow-xs">
            -{effectivePrice.discountPercent}%
          </span>
        )}

        {/* Wishlist Action */}
        {settings.wishlistEnabled && (
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={
              isWishlisted ? `Remove ${displayName} from wishlist` : `Save ${displayName} to wishlist`
            }
            className={`absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full border transition-colors duration-150 ${
              isWishlisted
                ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[var(--jc-accent)]'
                : 'border-[#E9DCE2] bg-[var(--jc-card-bg)]/95 text-[var(--jc-paragraph)] hover:text-[var(--jc-accent)]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>

      {/* Clean, Minimal Product Metadata & Actions */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--jc-paragraph)]">
          <span className="truncate font-semibold uppercase tracking-wider text-[var(--jc-paragraph)]">
            {product.brand}
          </span>
          {totalStock === 0 ? (
            <span className="shrink-0 font-semibold text-[#9E3548]">Sold Out</span>
          ) : isOutOfStock ? (
            <span className="shrink-0 font-semibold text-[#9E3548]">Option Sold Out</span>
          ) : variantStock > 0 && variantStock <= lowThreshold ? (
            <span className="shrink-0 font-semibold text-[var(--jc-accent)] tabular-nums">
              Only {variantStock} left
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => openProductModal(product.id)}
          className="mt-1.5 line-clamp-2 text-left text-base font-semibold leading-snug text-[var(--jc-heading)] transition-colors hover:text-[var(--jc-link)]"
        >
          {displayName}
        </button>

        {product.weightLabel && !usesVariants && (
          <p className="mt-0.5 text-[11px] font-medium text-[#754C62]">{product.weightLabel}</p>
        )}

        {/* Optional Variant / Shade Swatches */}
        {usesVariants && product.variants.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {product.variants.map((v, idx) => {
              const active = idx === selectedVariantIdx;
              const vOut = v.stock <= 0;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantIdx(idx)}
                  title={vOut ? `${v.label} (Sold Out)` : v.label}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[var(--jc-accent)] bg-[#F8DDE9]/75 text-[#A60062]'
                      : vOut
                      ? 'border-[#E9DCE2] bg-[#F2F0F1]/70 text-[#754C62] line-through'
                      : 'border-[#E9DCE2] bg-[var(--jc-bg)] text-[var(--jc-heading)] hover:border-[#E9A3BD]'
                  }`}
                >
                  {v.shadeHex && (
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                      style={{ backgroundColor: v.shadeHex }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="max-w-[90px] truncate">{v.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Price + Add to Bag anchored cleanly to bottom */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#F2F0F1] pt-4">
          <div className="flex flex-wrap items-baseline gap-1.5 tabular-nums">
            <span className="text-base font-bold text-[var(--jc-price)]">
              {formatBdt(effectivePrice?.effectivePriceBdt ?? 0)}
            </span>
            {effectivePrice?.isOnSale && (
              <span className="text-xs text-[#754C62] line-through">
                {formatBdt(effectivePrice.regularPriceBdt)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() => variant && addToCart(product.id, variant.id, 1)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--jc-btn-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--jc-btn-text)] transition-colors duration-150 hover:bg-[var(--jc-btn-hover)] disabled:cursor-not-allowed disabled:bg-[#F2F0F1] disabled:text-[#754C62] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isOutOfStock ? 'Sold Out' : 'Add to Bag'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
