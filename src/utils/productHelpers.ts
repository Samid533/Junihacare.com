import type {
  Product,
  ProductImage,
  ProductStatus,
  ProductVariant,
} from '../types/store.ts';

export const DEFAULT_VARIANT_ID = 'default';

export interface EffectivePriceInfo {
  regularPriceBdt: number;
  effectivePriceBdt: number;
  salePriceBdt?: number;
  isOnSale: boolean;
  discountPercent: number;
  savingsBdt: number;
}

export function resolveProductStatus(product: Pick<Product, 'status' | 'active'>): ProductStatus {
  if (product.status === 'draft' || product.status === 'active' || product.status === 'inactive') {
    return product.status;
  }
  return product.active ? 'active' : 'inactive';
}

export function isProductPubliclyVisible(product: Pick<Product, 'status' | 'active'>): boolean {
  return resolveProductStatus(product) === 'active';
}

export function productUsesVariants(product: Pick<Product, 'hasVariants' | 'variants'>): boolean {
  if (typeof product.hasVariants === 'boolean') {
    return product.hasVariants && product.variants.length > 0;
  }
  return product.variants.length > 0;
}

export function isSaleWindowActive(
  saleStartsAt?: string,
  saleEndsAt?: string,
  now: Date = new Date()
): boolean {
  const nowMs = now.getTime();
  if (saleStartsAt && saleStartsAt.trim()) {
    const startMs = Date.parse(saleStartsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return false;
    }
  }
  if (saleEndsAt && saleEndsAt.trim()) {
    const endMs = Date.parse(saleEndsAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return false;
    }
  }
  return true;
}

export function getDiscountPercentage(regularPriceBdt: number, effectivePriceBdt: number): number {
  if (regularPriceBdt <= 0 || effectivePriceBdt >= regularPriceBdt) return 0;
  return Math.max(1, Math.round(((regularPriceBdt - effectivePriceBdt) / regularPriceBdt) * 100));
}

/**
 * Computes the canonical unit price & regular price for a product or specific variant,
 * respecting optional scheduled sale dates (`saleStartsAt` / `saleEndsAt`).
 */
export function getEffectiveUnitPrice(
  product: Pick<
    Product,
    'regularPriceBdt' | 'salePriceBdt' | 'saleStartsAt' | 'saleEndsAt' | 'hasVariants' | 'variants'
  >,
  variant?: ProductVariant | null,
  now: Date = new Date()
): EffectivePriceInfo {
  const saleWindowOpen = isSaleWindowActive(product.saleStartsAt, product.saleEndsAt, now);

  if (variant) {
    const baseRegular =
      variant.regularPriceBdt ??
      (variant.compareAtBdt && variant.compareAtBdt > variant.priceBdt
        ? variant.compareAtBdt
        : variant.priceBdt);
    const candidateSale =
      variant.salePriceBdt ??
      (variant.compareAtBdt && variant.compareAtBdt > variant.priceBdt
        ? variant.priceBdt
        : undefined);

    const hasValidSale =
      saleWindowOpen &&
      typeof candidateSale === 'number' &&
      candidateSale > 0 &&
      candidateSale < baseRegular;

    const effectivePriceBdt = hasValidSale ? candidateSale! : baseRegular;
    const discountPercent = getDiscountPercentage(baseRegular, effectivePriceBdt);

    return {
      regularPriceBdt: baseRegular,
      effectivePriceBdt,
      salePriceBdt: hasValidSale ? candidateSale : undefined,
      isOnSale: hasValidSale,
      discountPercent,
      savingsBdt: Math.max(0, baseRegular - effectivePriceBdt),
    };
  }

  // Variantless or product-level pricing
  const fallbackVar = product.variants[0];
  const baseRegular =
    product.regularPriceBdt ??
    (fallbackVar
      ? fallbackVar.regularPriceBdt ??
        (fallbackVar.compareAtBdt && fallbackVar.compareAtBdt > fallbackVar.priceBdt
          ? fallbackVar.compareAtBdt
          : fallbackVar.priceBdt)
      : 0);

  const candidateSale =
    product.salePriceBdt ??
    (fallbackVar
      ? fallbackVar.salePriceBdt ??
        (fallbackVar.compareAtBdt && fallbackVar.compareAtBdt > fallbackVar.priceBdt
          ? fallbackVar.priceBdt
          : undefined)
      : undefined);

  const hasValidSale =
    saleWindowOpen &&
    typeof candidateSale === 'number' &&
    candidateSale > 0 &&
    candidateSale < baseRegular;

  const effectivePriceBdt = hasValidSale ? candidateSale! : baseRegular;
  const discountPercent = getDiscountPercentage(baseRegular, effectivePriceBdt);

  return {
    regularPriceBdt: baseRegular,
    effectivePriceBdt,
    salePriceBdt: hasValidSale ? candidateSale : undefined,
    isOnSale: hasValidSale,
    discountPercent,
    savingsBdt: Math.max(0, baseRegular - effectivePriceBdt),
  };
}

export function getStartingPriceInfo(
  product: Pick<
    Product,
    'regularPriceBdt' | 'salePriceBdt' | 'saleStartsAt' | 'saleEndsAt' | 'hasVariants' | 'variants'
  >,
  now: Date = new Date()
): EffectivePriceInfo {
  if (productUsesVariants(product)) {
    const priced = product.variants.map((v) => getEffectiveUnitPrice(product, v, now));
    priced.sort((a, b) => a.effectivePriceBdt - b.effectivePriceBdt);
    return priced[0] ?? getEffectiveUnitPrice(product, null, now);
  }
  return getEffectiveUnitPrice(product, null, now);
}

export function getProductVariantOrDefault(
  product: Product,
  variantId?: string
): {
  isSyntheticDefault: boolean;
  variant: ProductVariant;
  effectivePrice: EffectivePriceInfo;
} | null {
  if (productUsesVariants(product)) {
    const match = variantId
      ? product.variants.find((v) => v.id === variantId)
      : product.variants[0];
    if (!match) return null;
    const effectivePrice = getEffectiveUnitPrice(product, match);
    return {
      isSyntheticDefault: false,
      variant: {
        ...match,
        priceBdt: effectivePrice.effectivePriceBdt,
        compareAtBdt: effectivePrice.isOnSale ? effectivePrice.regularPriceBdt : undefined,
      },
      effectivePrice,
    };
  }

  // Variantless single-SKU product
  if (
    variantId &&
    variantId !== DEFAULT_VARIANT_ID &&
    !product.variants.some((v) => v.id === variantId)
  ) {
    return null;
  }

  const effectivePrice = getEffectiveUnitPrice(product, null);
  const stock =
    typeof product.stock === 'number'
      ? product.stock
      : product.variants[0]?.stock ?? 0;

  return {
    isSyntheticDefault: true,
    variant: {
      id: DEFAULT_VARIANT_ID,
      optionType: 'Package Option',
      label: product.weightLabel?.trim() || 'Standard Single Unit',
      priceBdt: effectivePrice.effectivePriceBdt,
      compareAtBdt: effectivePrice.isOnSale ? effectivePrice.regularPriceBdt : undefined,
      regularPriceBdt: effectivePrice.regularPriceBdt,
      salePriceBdt: effectivePrice.salePriceBdt,
      stock,
      sku: product.sku?.trim() || product.id.toUpperCase(),
    },
    effectivePrice,
  };
}

export function getTotalProductStock(product: Pick<Product, 'hasVariants' | 'variants' | 'stock'>): number {
  if (productUsesVariants(product)) {
    return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  }
  if (typeof product.stock === 'number') {
    return Math.max(0, product.stock);
  }
  return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
}

export function getProductSkus(product: Pick<Product, 'sku' | 'hasVariants' | 'variants'>): string[] {
  const set = new Set<string>();
  if (product.sku?.trim()) {
    set.add(product.sku.trim().toUpperCase());
  }
  if (productUsesVariants(product)) {
    for (const v of product.variants) {
      if (v.sku?.trim()) set.add(v.sku.trim().toUpperCase());
    }
  }
  return Array.from(set);
}

export function getOrderedProductImages(
  product: Pick<Product, 'images' | 'imageUrl' | 'name' | 'brand'>
): ProductImage[] {
  if (Array.isArray(product.images) && product.images.length > 0) {
    return [...product.images]
      .filter((img) => Boolean(img.url?.trim()))
      .sort((a, b) => {
        if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
        return a.sortOrder - b.sortOrder;
      });
  }
  if (product.imageUrl?.trim()) {
    return [
      {
        id: 'main-image',
        url: product.imageUrl.trim(),
        altText: `${product.brand} ${product.name}`,
        isMain: true,
        sortOrder: 0,
      },
    ];
  }
  return [];
}

export function getMainProductImage(
  product: Pick<Product, 'images' | 'imageUrl' | 'name' | 'brand'>
): ProductImage | null {
  const ordered = getOrderedProductImages(product);
  return ordered.find((img) => img.isMain) ?? ordered[0] ?? null;
}

/**
 * Strips confidential purchase cost (`costPriceBdt`) from product & variants
 * before sending to public storefront APIs, and computes live active sale prices.
 */
export function sanitizeProductForPublic(product: Product, now: Date = new Date()): Product {
  const { costPriceBdt: _omitCost, ...rest } = product;
  const priceSummary = getEffectiveUnitPrice(product, null, now);
  const sanitizedVariants = product.variants.map((variant) => {
    const { costPriceBdt: _omitVariantCost, ...safeVariant } = variant;
    const varPrice = getEffectiveUnitPrice(product, variant, now);
    return {
      ...safeVariant,
      regularPriceBdt: varPrice.regularPriceBdt,
      salePriceBdt: varPrice.isOnSale ? varPrice.effectivePriceBdt : undefined,
      priceBdt: varPrice.effectivePriceBdt,
      compareAtBdt: varPrice.isOnSale ? varPrice.regularPriceBdt : undefined,
    };
  });

  const orderedImages = getOrderedProductImages(product);
  const mainImage = orderedImages[0];

  return {
    ...rest,
    currency: 'BDT',
    status: resolveProductStatus(product),
    regularPriceBdt: priceSummary.regularPriceBdt,
    salePriceBdt: priceSummary.isOnSale ? priceSummary.effectivePriceBdt : undefined,
    images: orderedImages.length > 0 ? orderedImages : undefined,
    imageUrl: mainImage?.url ?? product.imageUrl,
    variants: sanitizedVariants,
  };
}
