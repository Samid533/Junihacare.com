import type {
  BrandRecord,
  CategoryRecord,
  ComboOffer,
  CustomerAccount,
  DeliveryZoneConfig,
  Product,
  ProductReview,
  PromoCode,
  SavedCustomerAddress,
  SkinConcernRecord,
  SkinTypeRecord,
  StoreSettings,
} from '../../types/store.ts';
import {
  getNormalizedDeliveryZones,
  syncLegacyDeliveryFields,
} from '../../utils/deliveryHelpers.ts';
import { normalizePaymentSettings } from '../../utils/paymentHelpers.ts';
import {
  normalizeBrandSlug,
  productMatchesBrand,
  sortBrands,
} from '../../utils/brandHelpers.ts';
import {
  normalizeCategorySlug,
  productMatchesCategory,
  wouldCreateCycle,
} from '../../utils/categoryTree.ts';
import {
  normalizeTaxonomySlug,
  productMatchesSkinConcern,
  productMatchesSkinType,
  sortSkinTaxonomy,
} from '../../utils/skinTaxonomyHelpers.ts';
import { normalizeBangladeshPhone, slugify } from '../../utils/format.ts';
import {
  DEFAULT_VARIANT_ID,
  getEffectiveUnitPrice,
  getProductSkus,
  isProductPubliclyVisible,
  productUsesVariants,
  resolveProductStatus,
  sanitizeProductForPublic,
} from '../../utils/productHelpers.ts';
import type { IServerStoreRepository } from '../repositories/storeRepository.ts';
import {
  deductStockFEFOInDraft,
  ensureDraftInventoryArrays,
  syncSkuStockFromBatches,
} from './inventoryService.ts';

export type PublicSettings = Omit<StoreSettings, 'adminPasscode'>;

export interface CategoryReferences {
  productCount: number;
  childCount: number;
  orderItemCount: number;
  totalCount: number;
}

export interface BrandReferences {
  productCount: number;
  orderItemCount: number;
  totalCount: number;
}

export function sanitizeSettings(settings: StoreSettings): PublicSettings {
  const { adminPasscode: _omit, ...safe } = settings;
  return safe;
}

function computePopularityMap(
  state: ReturnType<IServerStoreRepository['read']>
): Map<string, number> {
  const scores = new Map<string, number>();
  for (const order of state.orders) {
    if (order.status === 'Cancelled') continue;
    for (const item of order.items) {
      scores.set(item.productId, (scores.get(item.productId) ?? 0) + item.quantity * 10);
    }
  }
  const activeReviews = (state.reviews ?? []).filter((r) => r.active);
  for (const rev of activeReviews) {
    scores.set(rev.productId, (scores.get(rev.productId) ?? 0) + Math.max(1, rev.rating));
  }
  for (const prod of state.products) {
    let base = scores.get(prod.id) ?? 0;
    if (prod.bestSeller) base += 18;
    if (prod.featured) base += 6;
    scores.set(prod.id, base);
  }
  return scores;
}

export function createCatalogService(repo: IServerStoreRepository) {
  const getPublicStorefront = () => {
    const state = repo.read();
    const now = new Date();
    const popularityMap = computePopularityMap(state);
    const activeReviews = [...(state.reviews ?? [])]
      .filter((r) => r.active)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      products: state.products
        .filter((p) => isProductPubliclyVisible(p))
        .map((p) => ({
          ...sanitizeProductForPublic(p, now),
          popularityScore: popularityMap.get(p.id) ?? 0,
        })),
      categories: [...state.categories]
        .filter((c) => c.active)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
      brands: sortBrands(state.brands.filter((b) => b.active && !b.archived)),
      skinTypes: sortSkinTaxonomy(state.skinTypes.filter((st) => st.active)),
      skinConcerns: sortSkinTaxonomy(state.skinConcerns.filter((sc) => sc.active)),
      combos: state.combos.filter((c) => c.active),
      promos: state.promos.filter((p) => p.active),
      reviews: activeReviews,
      settings: sanitizeSettings(state.settings),
    };
  };

  const getAdminStorefront = () => {
    const state = repo.read();
    const popularityMap = computePopularityMap(state);
    return {
      products: state.products.map((p) => ({
        ...p,
        popularityScore: popularityMap.get(p.id) ?? 0,
      })),
      categories: [...state.categories].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
      ),
      brands: sortBrands(state.brands),
      skinTypes: sortSkinTaxonomy(state.skinTypes),
      skinConcerns: sortSkinTaxonomy(state.skinConcerns),
      combos: state.combos,
      promos: state.promos,
      reviews: [...(state.reviews ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      orders: state.orders,
      customers: state.customers,
      inventoryBatches: state.inventoryBatches ?? [],
      purchaseEntries: state.purchaseEntries ?? [],
      stockMovements: state.stockMovements ?? [],
      returnRecords: state.returnRecords ?? [],
      settings: sanitizeSettings(state.settings),
    };
  };

  const upsertProduct = (
    rawProduct: Omit<Product, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ): { ok: true; product: Product } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const resolvedId = rawProduct.id?.trim() || `prod-${Date.now()}`;
    const existingRecord = state.products.find((p) => p.id === resolvedId);
    const product: Product = {
      ...rawProduct,
      id: resolvedId,
      createdAt: rawProduct.createdAt?.trim() || existingRecord?.createdAt || new Date().toISOString(),
    };
    const normalizedSlug = slugify(product.slug?.trim() || `${product.brand}-${product.name}`);

    const slugConflict = state.products.find(
      (p) => p.slug.toLowerCase() === normalizedSlug && p.id !== product.id
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 400,
        error: `Slug "${normalizedSlug}" is already assigned to "${slugConflict.name}". Please choose a unique product slug.`,
      };
    }

    // Validate unique SKUs within product variants and across catalog
    const usesVariants = productUsesVariants(product);
    const normalizedProductSku = product.sku?.trim().toUpperCase() || '';
    if (usesVariants) {
      const seenVariantSkus = new Set<string>();
      for (const v of product.variants) {
        const vSku = v.sku.trim().toUpperCase();
        if (seenVariantSkus.has(vSku)) {
          return {
            ok: false,
            status: 400,
            error: `Duplicate variant SKU "${v.sku}" inside this product. Every option requires a unique SKU.`,
          };
        }
        seenVariantSkus.add(vSku);
      }
    }

    const incomingSkus = getProductSkus({
      sku: normalizedProductSku,
      hasVariants: usesVariants,
      variants: product.variants,
    });
    for (const existing of state.products) {
      if (existing.id === product.id) continue;
      const existingSkus = new Set(getProductSkus(existing));
      const conflictSku = incomingSkus.find((sku) => existingSkus.has(sku));
      if (conflictSku) {
        return {
          ok: false,
          status: 400,
          error: `SKU "${conflictSku}" is already assigned to "${existing.name}". SKUs must be unique across the catalog.`,
        };
      }
    }

    const matchedCat =
      (product.categoryId && state.categories.find((c) => c.id === product.categoryId)) ||
      state.categories.find(
        (c) => c.name.toLowerCase() === product.category.trim().toLowerCase()
      );
    const primaryCatId = matchedCat?.id ?? product.categoryId;
    const categoryName = matchedCat?.name ?? product.category.trim();
    const mergedCategoryIds = Array.from(
      new Set([...(product.categoryIds ?? []), ...(primaryCatId ? [primaryCatId] : [])])
    );

    const matchedBrand =
      (product.brandId && state.brands.find((b) => b.id === product.brandId)) ||
      state.brands.find(
        (b) => b.name.toLowerCase() === product.brand.trim().toLowerCase()
      );
    const resolvedBrandId = matchedBrand?.id ?? product.brandId;
    const resolvedBrandName = matchedBrand?.name ?? product.brand.trim();

    const matchedSkinTypes = state.skinTypes.filter(
      (st) =>
        product.skinTypeIds?.includes(st.id) ||
        product.skinTypes.some((name) => name.trim().toLowerCase() === st.name.toLowerCase())
    );
    const resolvedSkinTypeIds = Array.from(
      new Set([...(product.skinTypeIds ?? []), ...matchedSkinTypes.map((st) => st.id)])
    );
    const resolvedSkinTypeNames =
      matchedSkinTypes.length > 0
        ? Array.from(new Set(matchedSkinTypes.map((st) => st.name)))
        : product.skinTypes;

    const matchedConcerns = state.skinConcerns.filter(
      (sc) =>
        product.concernIds?.includes(sc.id) ||
        product.concerns.some((name) => name.trim().toLowerCase() === sc.name.toLowerCase())
    );
    const resolvedConcernIds = Array.from(
      new Set([...(product.concernIds ?? []), ...matchedConcerns.map((sc) => sc.id)])
    );
    const resolvedConcernNames =
      matchedConcerns.length > 0
        ? Array.from(new Set(matchedConcerns.map((sc) => sc.name)))
        : product.concerns;

    // Normalize gallery images & main image
    let normalizedImages = Array.isArray(product.images)
      ? product.images
          .filter((img) => Boolean(img.url?.trim()))
          .map((img, idx) => ({
            ...img,
            url: img.url.trim(),
            altText: img.altText?.trim() || `${resolvedBrandName} ${product.name.trim()}`,
            sortOrder: typeof img.sortOrder === 'number' ? img.sortOrder : idx,
          }))
      : [];

    if (normalizedImages.length > 0 && !normalizedImages.some((i) => i.isMain)) {
      normalizedImages[0] = { ...normalizedImages[0], isMain: true };
    }
    normalizedImages = normalizedImages.sort((a, b) => {
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });
    const resolvedImageUrl =
      normalizedImages[0]?.url ?? product.imageUrl?.trim() ?? undefined;

    const resolvedStatus = resolveProductStatus(product);
    const normalizedVariants = usesVariants
      ? product.variants.map((v) => {
          const regular = v.regularPriceBdt ?? (v.compareAtBdt && v.compareAtBdt > v.priceBdt ? v.compareAtBdt : v.priceBdt);
          const sale =
            typeof v.salePriceBdt === 'number' && v.salePriceBdt < regular
              ? v.salePriceBdt
              : v.compareAtBdt && v.compareAtBdt > v.priceBdt
              ? v.priceBdt
              : undefined;
          const activeUnit = getEffectiveUnitPrice(
            {
              regularPriceBdt: regular,
              salePriceBdt: sale,
              saleStartsAt: product.saleStartsAt,
              saleEndsAt: product.saleEndsAt,
              hasVariants: true,
              variants: [],
            },
            { ...v, regularPriceBdt: regular, salePriceBdt: sale }
          );
          return {
            ...v,
            optionType: v.optionType ?? 'Size',
            sku: v.sku.trim().toUpperCase(),
            regularPriceBdt: regular,
            salePriceBdt: sale,
            priceBdt: activeUnit.effectivePriceBdt,
            compareAtBdt: sale && sale < regular ? regular : undefined,
          };
        })
      : [];

    const firstNormVar = normalizedVariants[0];
    const resolvedRegularPrice =
      product.regularPriceBdt ?? firstNormVar?.regularPriceBdt ?? firstNormVar?.priceBdt ?? 0;
    const resolvedSalePrice =
      typeof product.salePriceBdt === 'number' && product.salePriceBdt < resolvedRegularPrice
        ? product.salePriceBdt
        : firstNormVar?.salePriceBdt;

    const normalizedProduct: Product = {
      ...product,
      slug: normalizedSlug,
      sku:
        normalizedProductSku ||
        firstNormVar?.sku ||
        `JC-${product.id.slice(-6).toUpperCase()}`,
      name: product.name.trim(),
      nameBn: product.nameBn?.trim() || undefined,
      brand: resolvedBrandName,
      brandId: resolvedBrandId,
      category: categoryName,
      categoryId: primaryCatId,
      categoryIds: mergedCategoryIds,
      skinTypes: resolvedSkinTypeNames,
      skinTypeIds: resolvedSkinTypeIds,
      concerns: resolvedConcernNames,
      concernIds: resolvedConcernIds,
      status: resolvedStatus,
      active: resolvedStatus === 'active',
      currency: 'BDT',
      regularPriceBdt: resolvedRegularPrice,
      salePriceBdt: resolvedSalePrice,
      hasVariants: usesVariants,
      stock: usesVariants
        ? normalizedVariants.reduce((sum, v) => sum + v.stock, 0)
        : Math.max(0, product.stock ?? 0),
      lowStockThreshold:
        typeof product.lowStockThreshold === 'number' && product.lowStockThreshold >= 0
          ? product.lowStockThreshold
          : existingRecord?.lowStockThreshold,
      images: normalizedImages.length > 0 ? normalizedImages : undefined,
      imageUrl: resolvedImageUrl,
      variants: normalizedVariants.map((nv) => {
        const prevVar = existingRecord?.variants.find((ev) => ev.id === nv.id);
        return {
          ...nv,
          lowStockThreshold:
            typeof nv.lowStockThreshold === 'number' && nv.lowStockThreshold >= 0
              ? nv.lowStockThreshold
              : prevVar?.lowStockThreshold,
        };
      }),
    };

    const draft = JSON.parse(JSON.stringify(state)) as ReturnType<IServerStoreRepository['read']>;
    ensureDraftInventoryArrays(draft);
    const now = new Date();
    const nowIso = now.toISOString();

    const exists = draft.products.some((p) => p.id === normalizedProduct.id);
    draft.products = exists
      ? draft.products.map((p) => (p.id === normalizedProduct.id ? normalizedProduct : p))
      : [normalizedProduct, ...draft.products];

    // Record audited opening balances or stock deltas instead of silently overwriting inventory
    const skuTargets = usesVariants
      ? normalizedProduct.variants.map((v) => ({
          variantId: v.id,
          sku: v.sku,
          variantLabel: v.label,
          nextStock: Math.max(0, v.stock),
          prevStock: existingRecord
            ? productUsesVariants(existingRecord)
              ? Math.max(
                  0,
                  existingRecord.variants.find((ev) => ev.id === v.id)?.stock ?? 0
                )
              : 0
            : 0,
          unitCostBdt: v.costPriceBdt ?? normalizedProduct.costPriceBdt,
        }))
      : [
          {
            variantId: DEFAULT_VARIANT_ID,
            sku: normalizedProduct.sku || normalizedProduct.id.toUpperCase(),
            variantLabel: normalizedProduct.weightLabel?.trim() || 'Standard Single Unit',
            nextStock: Math.max(0, normalizedProduct.stock ?? 0),
            prevStock: existingRecord
              ? !productUsesVariants(existingRecord)
                ? Math.max(
                    0,
                    typeof existingRecord.stock === 'number'
                      ? existingRecord.stock
                      : existingRecord.variants[0]?.stock ?? 0
                  )
                : 0
              : 0,
            unitCostBdt: normalizedProduct.costPriceBdt,
          },
        ];

    for (const skuItem of skuTargets) {
      const existingSkuBatches = draft.inventoryBatches!.filter(
        (b) => b.productId === normalizedProduct.id && b.variantId === skuItem.variantId
      );
      const delta = skuItem.nextStock - skuItem.prevStock;

      if (!exists || existingSkuBatches.length === 0) {
        if (skuItem.nextStock > 0) {
          const batchId = `batch-init-${normalizedProduct.id}-${skuItem.variantId}-${Date.now()}`;
          const batchNumber = `INIT-${skuItem.sku.replace(/[^A-Z0-9]/gi, '').slice(-6)}`;
          draft.inventoryBatches!.push({
            id: batchId,
            productId: normalizedProduct.id,
            variantId: skuItem.variantId,
            sku: skuItem.sku,
            batchNumber,
            purchaseDate: nowIso.slice(0, 10),
            unitCostBdt: skuItem.unitCostBdt,
            initialQty: skuItem.nextStock,
            remainingQty: skuItem.nextStock,
            status: 'active',
            notes: 'Opening balance recorded via Product Catalog.',
            createdAt: nowIso,
          });
          draft.stockMovements!.unshift({
            id: `mov-init-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: nowIso,
            productId: normalizedProduct.id,
            variantId: skuItem.variantId,
            sku: skuItem.sku,
            productName: normalizedProduct.name,
            variantLabel: skuItem.variantLabel,
            type: 'opening_balance',
            quantityDelta: skuItem.nextStock,
            previousStock: 0,
            newStock: skuItem.nextStock,
            batchId,
            batchNumber,
            referenceType: 'system',
            reason: 'Initial opening stock recorded on product creation',
            actor: 'Store Owner',
          });
        }
      } else if (delta > 0) {
        const targetBatch = existingSkuBatches.find((b) => b.status === 'active') ?? existingSkuBatches[0];
        if (targetBatch) {
          targetBatch.remainingQty += delta;
          targetBatch.initialQty += delta;
          targetBatch.status = 'active';
          syncSkuStockFromBatches(draft, normalizedProduct.id, skuItem.variantId, now);
          draft.stockMovements!.unshift({
            id: `mov-adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: nowIso,
            productId: normalizedProduct.id,
            variantId: skuItem.variantId,
            sku: skuItem.sku,
            productName: normalizedProduct.name,
            variantLabel: skuItem.variantLabel,
            type: 'adjustment_in',
            quantityDelta: delta,
            previousStock: skuItem.prevStock,
            newStock: skuItem.nextStock,
            batchId: targetBatch.id,
            batchNumber: targetBatch.batchNumber,
            referenceType: 'adjustment',
            reason: 'Stock increased via Product Editor',
            actor: 'Store Owner',
          });
        }
      } else if (delta < 0) {
        // Restore prevStock on draft product temporarily so FEFO deducts cleanly from batches
        const savedTarget = draft.products.find((p) => p.id === normalizedProduct.id)!;
        if (usesVariants) {
          const v = savedTarget.variants.find((vr) => vr.id === skuItem.variantId);
          if (v) v.stock = skuItem.prevStock;
        } else {
          savedTarget.stock = skuItem.prevStock;
        }
        const deduct = deductStockFEFOInDraft(draft, {
          productId: normalizedProduct.id,
          variantId: skuItem.variantId,
          quantity: Math.abs(delta),
          referenceType: 'adjustment',
          referenceId: `PROD-EDIT-${Date.now().toString().slice(-5)}`,
          reason: 'Stock reduced via Product Editor',
          actor: 'Store Owner',
          now,
        });
        if (!deduct.ok) {
          return { ok: false, status: deduct.status, error: deduct.error };
        }
      }
    }

    repo.write(draft);
    const saved = draft.products.find((p) => p.id === normalizedProduct.id) ?? normalizedProduct;
    return { ok: true, product: saved };
  };

  const deleteProduct = (productId: string): boolean => {
    const state = repo.read();
    const next = state.products.filter((p) => p.id !== productId);
    if (next.length === state.products.length) return false;
    repo.write({ ...state, products: next });
    return true;
  };

  const upsertCategory = (
    input: Omit<CategoryRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ):
    | { ok: true; category: CategoryRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const normalizedSlug = normalizeCategorySlug(input.slug?.trim() || input.name);
    const resolvedId =
      input.id?.trim() ||
      (state.categories.some((c) => c.id === `cat-${normalizedSlug}`)
        ? `cat-${normalizedSlug}-${Date.now()}`
        : `cat-${normalizedSlug}`);

    const slugConflict = state.categories.find(
      (c) => c.slug.toLowerCase() === normalizedSlug && c.id !== resolvedId
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 400,
        error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
      };
    }

    const parentId = input.parentId?.trim() ? input.parentId.trim() : null;
    if (parentId) {
      const parentExists = state.categories.some((c) => c.id === parentId);
      if (!parentExists) {
        return {
          ok: false,
          status: 400,
          error: 'Selected parent category does not exist.',
        };
      }
      if (parentId === resolvedId) {
        return {
          ok: false,
          status: 400,
          error: 'A category cannot be its own parent.',
        };
      }
      if (wouldCreateCycle(state.categories, resolvedId, parentId)) {
        return {
          ok: false,
          status: 400,
          error: 'Circular parent-child relationships are not allowed.',
        };
      }
    }

    const normalizedCat: CategoryRecord = {
      id: resolvedId,
      slug: normalizedSlug,
      name: input.name.trim(),
      nameBn: input.nameBn.trim(),
      description: input.description?.trim() ?? '',
      imageUrl: input.imageUrl?.trim() || undefined,
      parentId,
      sortOrder: input.sortOrder,
      active: input.active,
    };

    const previous = state.categories.find((c) => c.id === normalizedCat.id);
    const categories = previous
      ? state.categories.map((c) => (c.id === normalizedCat.id ? normalizedCat : c))
      : [...state.categories, normalizedCat];

    // Keep Product.category name synced if a category was renamed
    let nextProducts = state.products;
    if (previous && previous.name !== normalizedCat.name) {
      nextProducts = state.products.map((prod) => {
        if (
          prod.categoryId === normalizedCat.id ||
          (!prod.categoryId &&
            prod.category.toLowerCase() === previous.name.toLowerCase())
        ) {
          return {
            ...prod,
            category: normalizedCat.name,
            categoryId: normalizedCat.id,
          };
        }
        return prod;
      });
    }

    repo.write({ ...state, categories, products: nextProducts });
    return { ok: true, category: normalizedCat, updatedProducts: nextProducts };
  };

  const getCategoryReferences = (catId: string): CategoryReferences | null => {
    const state = repo.read();
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) return null;

    const childCount = state.categories.filter((c) => c.parentId === catId).length;
    const matchedProducts = state.products.filter((p) => productMatchesCategory(p, cat));
    const productCount = matchedProducts.length;
    const matchedProductIds = new Set(matchedProducts.map((p) => p.id));

    let orderItemCount = 0;
    for (const order of state.orders) {
      for (const item of order.items) {
        if (
          item.categoryId === catId ||
          (item.categoryName && item.categoryName.toLowerCase() === cat.name.toLowerCase()) ||
          matchedProductIds.has(item.productId)
        ) {
          orderItemCount += 1;
        }
      }
    }

    return {
      productCount,
      childCount,
      orderItemCount,
      totalCount: productCount + childCount + orderItemCount,
    };
  };

  const assignProductsToCategory = (
    catId: string,
    productIds: string[]
  ): { ok: true; products: Product[] } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const targetCat = state.categories.find((c) => c.id === catId);
    if (!targetCat) {
      return { ok: false, status: 404, error: 'Category not found.' };
    }

    const selectedSet = new Set(productIds);
    const catById = new Map(state.categories.map((c) => [c.id, c]));

    const updatedProducts = state.products.map((prod) => {
      const existingIds = new Set<string>(prod.categoryIds ?? []);
      if (prod.categoryId) existingIds.add(prod.categoryId);
      if (!prod.categoryId) {
        const legacyMatch = state.categories.find(
          (c) => c.name.toLowerCase() === prod.category.toLowerCase()
        );
        if (legacyMatch) existingIds.add(legacyMatch.id);
      }

      if (selectedSet.has(prod.id)) {
        existingIds.add(catId);
        const primaryCat =
          (prod.categoryId && catById.get(prod.categoryId)) || targetCat;
        return {
          ...prod,
          categoryId: primaryCat.id,
          category: primaryCat.name,
          categoryIds: Array.from(existingIds),
        };
      }

      // Remove this category from product
      existingIds.delete(catId);
      const remainingIds = Array.from(existingIds);
      const wasPrimary =
        prod.categoryId === catId ||
        (!prod.categoryId && prod.category.toLowerCase() === targetCat.name.toLowerCase());

      if (wasPrimary) {
        const fallbackCat = remainingIds
          .map((id) => catById.get(id))
          .find((c): c is CategoryRecord => Boolean(c));
        return {
          ...prod,
          categoryId: fallbackCat?.id,
          category: fallbackCat?.name ?? 'Uncategorized',
          categoryIds: remainingIds,
        };
      }

      return {
        ...prod,
        categoryIds: remainingIds,
      };
    });

    repo.write({ ...state, products: updatedProducts });
    return { ok: true, products: updatedProducts };
  };

  const deleteCategory = (
    catId: string
  ):
    | { ok: true }
    | { ok: false; status: number; error: string; references?: CategoryReferences } => {
    const state = repo.read();
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) {
      return { ok: false, status: 404, error: 'Category not found.' };
    }

    const references = getCategoryReferences(catId)!;
    if (references.totalCount > 0) {
      return {
        ok: false,
        status: 409,
        error:
          'This category is referenced by products, subcategories, or historical order records and cannot be permanently deleted. Deactivate it or reassign items safely.',
        references,
      };
    }

    const next = state.categories.filter((c) => c.id !== catId);
    repo.write({ ...state, categories: next });
    return { ok: true };
  };

  const resolveCategoryRemoval = (
    catId: string,
    mode: 'deactivate' | 'reassign',
    targetCategoryId?: string
  ):
    | {
        ok: true;
        resolvedAction: 'deactivated' | 'reassigned-and-deleted' | 'reassigned-and-deactivated';
        categories: CategoryRecord[];
        products: Product[];
      }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) {
      return { ok: false, status: 404, error: 'Category not found.' };
    }

    if (mode === 'deactivate') {
      const categories = state.categories.map((c) =>
        c.id === catId ? { ...c, active: false } : c
      );
      repo.write({ ...state, categories });
      return {
        ok: true,
        resolvedAction: 'deactivated',
        categories,
        products: state.products,
      };
    }

    if (!targetCategoryId) {
      return {
        ok: false,
        status: 400,
        error: 'Select a destination category to safely reassign products and subcategories.',
      };
    }
    if (targetCategoryId === catId) {
      return {
        ok: false,
        status: 400,
        error: 'Destination category must be different from the category being removed.',
      };
    }
    const targetCat = state.categories.find((c) => c.id === targetCategoryId);
    if (!targetCat) {
      return {
        ok: false,
        status: 400,
        error: 'Destination category does not exist.',
      };
    }
    if (wouldCreateCycle(state.categories, catId, targetCategoryId)) {
      return {
        ok: false,
        status: 400,
        error: 'Cannot reassign subcategories to one of their own descendants.',
      };
    }

    const refs = getCategoryReferences(catId)!;
    const hasHistoricalOrderRefs = refs.orderItemCount > 0;

    // 1. Reassign child categories to targetCategoryId (or cat.parentId if needed)
    let nextCategories = state.categories.map((c) => {
      if (c.parentId === catId) {
        return { ...c, parentId: targetCategoryId };
      }
      return c;
    });

    // 2. Reassign products from catId to targetCat
    const nextProducts = state.products.map((prod) => {
      if (!productMatchesCategory(prod, cat)) return prod;
      const ids = new Set<string>(prod.categoryIds ?? []);
      ids.delete(catId);
      ids.add(targetCat.id);
      const isPrimary =
        prod.categoryId === catId ||
        (!prod.categoryId && prod.category.toLowerCase() === cat.name.toLowerCase());
      return {
        ...prod,
        categoryId: isPrimary ? targetCat.id : prod.categoryId ?? targetCat.id,
        category: isPrimary ? targetCat.name : prod.category,
        categoryIds: Array.from(ids),
      };
    });

    // 3. Preserve category record in deactivated state if historical orders reference it; otherwise delete permanently
    let resolvedAction: 'reassigned-and-deleted' | 'reassigned-and-deactivated';
    if (hasHistoricalOrderRefs) {
      nextCategories = nextCategories.map((c) =>
        c.id === catId ? { ...c, active: false, parentId: null } : c
      );
      resolvedAction = 'reassigned-and-deactivated';
    } else {
      nextCategories = nextCategories.filter((c) => c.id !== catId);
      resolvedAction = 'reassigned-and-deleted';
    }

    repo.write({ ...state, categories: nextCategories, products: nextProducts });
    return {
      ok: true,
      resolvedAction,
      categories: nextCategories,
      products: nextProducts,
    };
  };

  const getBrandReferences = (brandId: string): BrandReferences | null => {
    const state = repo.read();
    const brand = state.brands.find((b) => b.id === brandId);
    if (!brand) return null;

    const productCount = state.products.filter((p) => productMatchesBrand(p, brand)).length;

    let orderItemCount = 0;
    for (const order of state.orders) {
      for (const item of order.items) {
        if (
          item.brandId === brandId ||
          item.brand.toLowerCase() === brand.name.toLowerCase()
        ) {
          orderItemCount += 1;
        }
      }
    }

    return {
      productCount,
      orderItemCount,
      totalCount: productCount + orderItemCount,
    };
  };

  const upsertBrand = (
    input: Omit<BrandRecord, 'id' | 'slug' | 'sortOrder' | 'logoMark'> & {
      id?: string;
      slug?: string;
      sortOrder?: number;
      logoMark?: string;
    }
  ):
    | { ok: true; brand: BrandRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const normalizedSlug = normalizeBrandSlug(input.slug?.trim() || input.name);
    const resolvedId =
      input.id?.trim() ||
      (state.brands.some((b) => b.id === `br-${normalizedSlug}`)
        ? `br-${normalizedSlug}-${Date.now()}`
        : `br-${normalizedSlug}`);

    const slugConflict = state.brands.find(
      (b) => b.slug.toLowerCase() === normalizedSlug && b.id !== resolvedId
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 400,
        error: `Slug "${normalizedSlug}" is already used by "${slugConflict.name}". Please choose a unique brand slug.`,
      };
    }

    const previous = state.brands.find((b) => b.id === resolvedId);
    const computedLogoMark =
      input.logoMark?.trim().toUpperCase() ||
      input.name
        .trim()
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 2)
        .toUpperCase() ||
      'JC';

    const normalizedBrand: BrandRecord = {
      id: resolvedId,
      slug: normalizedSlug,
      name: input.name.trim(),
      nameBn: input.nameBn?.trim() ?? '',
      origin: input.origin.trim(),
      description: input.description.trim(),
      descriptionBn: input.descriptionBn?.trim() ?? '',
      logoMark: computedLogoMark,
      logoUrl: input.logoUrl?.trim() || undefined,
      websiteUrl: input.websiteUrl?.trim() || undefined,
      bannerUrl: input.bannerUrl?.trim() || undefined,
      bannerTone: input.bannerTone?.trim() || '#F8DDE9',
      sortOrder:
        typeof input.sortOrder === 'number'
          ? input.sortOrder
          : previous?.sortOrder ?? state.brands.length + 1,
      active: Boolean(input.archived) ? false : input.active,
      archived: Boolean(input.archived),
      seoTitle: input.seoTitle?.trim() || undefined,
      seoDescription: input.seoDescription?.trim() || undefined,
    };

    const brands = previous
      ? state.brands.map((b) => (b.id === normalizedBrand.id ? normalizedBrand : b))
      : [...state.brands, normalizedBrand];

    let nextProducts = state.products;
    if (previous && previous.name !== normalizedBrand.name) {
      nextProducts = state.products.map((prod) =>
        productMatchesBrand(prod, previous)
          ? {
              ...prod,
              brand: normalizedBrand.name,
              brandId: normalizedBrand.id,
            }
          : prod
      );
    }

    repo.write({ ...state, brands: sortBrands(brands), products: nextProducts });
    return { ok: true, brand: normalizedBrand, updatedProducts: nextProducts };
  };

  const assignProductsToBrand = (
    brandId: string,
    productIds: string[]
  ): { ok: true; products: Product[] } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const targetBrand = state.brands.find((b) => b.id === brandId);
    if (!targetBrand) {
      return { ok: false, status: 404, error: 'Brand not found.' };
    }

    const selectedSet = new Set(productIds);
    const updatedProducts = state.products.map((prod) => {
      if (selectedSet.has(prod.id)) {
        return {
          ...prod,
          brand: targetBrand.name,
          brandId: targetBrand.id,
          originCountry: prod.originCountry || targetBrand.origin,
        };
      }
      if (productMatchesBrand(prod, targetBrand)) {
        return {
          ...prod,
          brand: 'Unassigned',
          brandId: undefined,
        };
      }
      return prod;
    });

    repo.write({ ...state, products: updatedProducts });
    return { ok: true, products: updatedProducts };
  };

  const deleteBrand = (
    brandId: string
  ):
    | { ok: true }
    | { ok: false; status: number; error: string; references?: BrandReferences } => {
    const state = repo.read();
    const brand = state.brands.find((b) => b.id === brandId);
    if (!brand) {
      return { ok: false, status: 404, error: 'Brand not found.' };
    }

    const references = getBrandReferences(brandId)!;
    if (references.totalCount > 0) {
      return {
        ok: false,
        status: 409,
        error:
          'This brand is referenced by products or historical order records and cannot be permanently deleted. Deactivate, archive, or safely reassign its products instead.',
        references,
      };
    }

    const next = state.brands.filter((b) => b.id !== brandId);
    repo.write({ ...state, brands: next });
    return { ok: true };
  };

  const resolveBrandRemoval = (
    brandId: string,
    mode: 'deactivate' | 'archive' | 'unarchive' | 'reassign',
    targetBrandId?: string
  ):
    | {
        ok: true;
        resolvedAction:
          | 'deactivated'
          | 'archived'
          | 'unarchived'
          | 'reassigned-and-deleted'
          | 'reassigned-and-archived';
        brands: BrandRecord[];
        products: Product[];
      }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const brand = state.brands.find((b) => b.id === brandId);
    if (!brand) {
      return { ok: false, status: 404, error: 'Brand not found.' };
    }

    if (mode === 'deactivate') {
      const brands = state.brands.map((b) =>
        b.id === brandId ? { ...b, active: false } : b
      );
      repo.write({ ...state, brands });
      return { ok: true, resolvedAction: 'deactivated', brands, products: state.products };
    }

    if (mode === 'archive') {
      const brands = state.brands.map((b) =>
        b.id === brandId ? { ...b, active: false, archived: true } : b
      );
      repo.write({ ...state, brands });
      return { ok: true, resolvedAction: 'archived', brands, products: state.products };
    }

    if (mode === 'unarchive') {
      const brands = state.brands.map((b) =>
        b.id === brandId ? { ...b, archived: false, active: true } : b
      );
      repo.write({ ...state, brands });
      return { ok: true, resolvedAction: 'unarchived', brands, products: state.products };
    }

    if (!targetBrandId) {
      return {
        ok: false,
        status: 400,
        error: 'Select a destination brand before reassigning products.',
      };
    }
    if (targetBrandId === brandId) {
      return {
        ok: false,
        status: 400,
        error: 'Destination brand must be different from the brand being removed.',
      };
    }
    const targetBrand = state.brands.find((b) => b.id === targetBrandId);
    if (!targetBrand) {
      return { ok: false, status: 400, error: 'Destination brand does not exist.' };
    }

    const refs = getBrandReferences(brandId)!;
    const hasHistoricalOrderRefs = refs.orderItemCount > 0;

    const nextProducts = state.products.map((prod) =>
      productMatchesBrand(prod, brand)
        ? {
            ...prod,
            brand: targetBrand.name,
            brandId: targetBrand.id,
          }
        : prod
    );

    let nextBrands: BrandRecord[];
    let resolvedAction: 'reassigned-and-deleted' | 'reassigned-and-archived';
    if (hasHistoricalOrderRefs) {
      nextBrands = state.brands.map((b) =>
        b.id === brandId ? { ...b, active: false, archived: true } : b
      );
      resolvedAction = 'reassigned-and-archived';
    } else {
      nextBrands = state.brands.filter((b) => b.id !== brandId);
      resolvedAction = 'reassigned-and-deleted';
    }

    repo.write({ ...state, brands: nextBrands, products: nextProducts });
    return {
      ok: true,
      resolvedAction,
      brands: nextBrands,
      products: nextProducts,
    };
  };

  const upsertSkinType = (
    input: Omit<SkinTypeRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ):
    | { ok: true; skinType: SkinTypeRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const normalizedSlug = normalizeTaxonomySlug(input.slug?.trim() || input.name);
    const resolvedId =
      input.id?.trim() ||
      (state.skinTypes.some((st) => st.id === `st-${normalizedSlug}`)
        ? `st-${normalizedSlug}-${Date.now()}`
        : `st-${normalizedSlug}`);

    const slugConflict = state.skinTypes.find(
      (st) => st.slug.toLowerCase() === normalizedSlug && st.id !== resolvedId
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 400,
        error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
      };
    }

    const normalizedSkinType: SkinTypeRecord = {
      id: resolvedId,
      slug: normalizedSlug,
      name: input.name.trim(),
      nameBn: input.nameBn.trim(),
      description: input.description.trim(),
      descriptionBn: input.descriptionBn?.trim() || '',
      climateNote: input.climateNote?.trim() || undefined,
      imageUrl: input.imageUrl?.trim() || undefined,
      iconKey: input.iconKey?.trim() || 'droplets',
      sortOrder: input.sortOrder,
      active: input.active,
    };

    const previous = state.skinTypes.find((st) => st.id === normalizedSkinType.id);
    const skinTypes = previous
      ? state.skinTypes.map((st) => (st.id === normalizedSkinType.id ? normalizedSkinType : st))
      : [...state.skinTypes, normalizedSkinType];

    let nextProducts = state.products;
    if (previous && previous.name !== normalizedSkinType.name) {
      nextProducts = state.products.map((prod) => {
        if (!productMatchesSkinType(prod, previous)) return prod;
        const nextIds = Array.from(new Set([...(prod.skinTypeIds ?? []), normalizedSkinType.id]));
        const nextNames = Array.from(
          new Set(
            prod.skinTypes.map((n) =>
              n.trim().toLowerCase() === previous.name.toLowerCase() ? normalizedSkinType.name : n
            )
          )
        );
        if (!nextNames.includes(normalizedSkinType.name)) {
          nextNames.push(normalizedSkinType.name);
        }
        return { ...prod, skinTypeIds: nextIds, skinTypes: nextNames };
      });
    }

    repo.write({
      ...state,
      skinTypes: sortSkinTaxonomy(skinTypes),
      products: nextProducts,
    });
    return { ok: true, skinType: normalizedSkinType, updatedProducts: nextProducts };
  };

  const assignProductsToSkinType = (
    skinTypeId: string,
    productIds: string[]
  ): { ok: true; products: Product[] } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const target = state.skinTypes.find((st) => st.id === skinTypeId);
    if (!target) {
      return { ok: false, status: 404, error: 'Skin type not found.' };
    }
    const selectedSet = new Set(productIds);
    const nextProducts = state.products.map((prod) => {
      const currentIds = new Set(prod.skinTypeIds ?? []);
      const currentlyMatches = productMatchesSkinType(prod, target);
      if (selectedSet.has(prod.id)) {
        currentIds.add(target.id);
        const nextNames = prod.skinTypes.includes(target.name)
          ? prod.skinTypes
          : [...prod.skinTypes, target.name];
        return { ...prod, skinTypeIds: Array.from(currentIds), skinTypes: nextNames };
      }
      if (!currentlyMatches) return prod;
      currentIds.delete(target.id);
      const filteredNames = prod.skinTypes.filter(
        (n) => n.trim().toLowerCase() !== target.name.toLowerCase()
      );
      return {
        ...prod,
        skinTypeIds: Array.from(currentIds),
        skinTypes: filteredNames,
      };
    });
    repo.write({ ...state, products: nextProducts });
    return { ok: true, products: nextProducts };
  };

  const deleteSkinType = (
    skinTypeId: string
  ): { ok: true } | { ok: false; status: number; error: string; productCount?: number } => {
    const state = repo.read();
    const target = state.skinTypes.find((st) => st.id === skinTypeId);
    if (!target) {
      return { ok: false, status: 404, error: 'Skin type not found.' };
    }
    const productCount = state.products.filter((p) => productMatchesSkinType(p, target)).length;
    if (productCount > 0) {
      return {
        ok: false,
        status: 409,
        error: `This skin type is still assigned to ${productCount} product${productCount === 1 ? '' : 's'}. Deactivate it or unassign its products first.`,
        productCount,
      };
    }
    const next = state.skinTypes.filter((st) => st.id !== skinTypeId);
    repo.write({ ...state, skinTypes: next });
    return { ok: true };
  };

  const upsertSkinConcern = (
    input: Omit<SkinConcernRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ):
    | { ok: true; skinConcern: SkinConcernRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const normalizedSlug = normalizeTaxonomySlug(input.slug?.trim() || input.name);
    const resolvedId =
      input.id?.trim() ||
      (state.skinConcerns.some((sc) => sc.id === `sc-${normalizedSlug}`)
        ? `sc-${normalizedSlug}-${Date.now()}`
        : `sc-${normalizedSlug}`);

    const slugConflict = state.skinConcerns.find(
      (sc) => sc.slug.toLowerCase() === normalizedSlug && sc.id !== resolvedId
    );
    if (slugConflict) {
      return {
        ok: false,
        status: 400,
        error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
      };
    }

    const normalizedConcern: SkinConcernRecord = {
      id: resolvedId,
      slug: normalizedSlug,
      name: input.name.trim(),
      nameBn: input.nameBn.trim(),
      description: input.description.trim(),
      descriptionBn: input.descriptionBn?.trim() || '',
      routineHint: input.routineHint?.trim() || undefined,
      imageUrl: input.imageUrl?.trim() || undefined,
      iconKey: input.iconKey?.trim() || 'sparkles',
      sortOrder: input.sortOrder,
      active: input.active,
    };

    const previous = state.skinConcerns.find((sc) => sc.id === normalizedConcern.id);
    const skinConcerns = previous
      ? state.skinConcerns.map((sc) => (sc.id === normalizedConcern.id ? normalizedConcern : sc))
      : [...state.skinConcerns, normalizedConcern];

    let nextProducts = state.products;
    if (previous && previous.name !== normalizedConcern.name) {
      nextProducts = state.products.map((prod) => {
        if (!productMatchesSkinConcern(prod, previous)) return prod;
        const nextIds = Array.from(new Set([...(prod.concernIds ?? []), normalizedConcern.id]));
        const nextNames = Array.from(
          new Set(
            prod.concerns.map((n) =>
              n.trim().toLowerCase() === previous.name.toLowerCase() ? normalizedConcern.name : n
            )
          )
        );
        if (!nextNames.includes(normalizedConcern.name)) {
          nextNames.push(normalizedConcern.name);
        }
        return { ...prod, concernIds: nextIds, concerns: nextNames };
      });
    }

    repo.write({
      ...state,
      skinConcerns: sortSkinTaxonomy(skinConcerns),
      products: nextProducts,
    });
    return { ok: true, skinConcern: normalizedConcern, updatedProducts: nextProducts };
  };

  const assignProductsToSkinConcern = (
    concernId: string,
    productIds: string[]
  ): { ok: true; products: Product[] } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const target = state.skinConcerns.find((sc) => sc.id === concernId);
    if (!target) {
      return { ok: false, status: 404, error: 'Skin concern not found.' };
    }
    const selectedSet = new Set(productIds);
    const nextProducts = state.products.map((prod) => {
      const currentIds = new Set(prod.concernIds ?? []);
      const currentlyMatches = productMatchesSkinConcern(prod, target);
      if (selectedSet.has(prod.id)) {
        currentIds.add(target.id);
        const nextNames = prod.concerns.includes(target.name)
          ? prod.concerns
          : [...prod.concerns, target.name];
        return { ...prod, concernIds: Array.from(currentIds), concerns: nextNames };
      }
      if (!currentlyMatches) return prod;
      currentIds.delete(target.id);
      const filteredNames = prod.concerns.filter(
        (n) => n.trim().toLowerCase() !== target.name.toLowerCase()
      );
      return {
        ...prod,
        concernIds: Array.from(currentIds),
        concerns: filteredNames,
      };
    });
    repo.write({ ...state, products: nextProducts });
    return { ok: true, products: nextProducts };
  };

  const deleteSkinConcern = (
    concernId: string
  ): { ok: true } | { ok: false; status: number; error: string; productCount?: number } => {
    const state = repo.read();
    const target = state.skinConcerns.find((sc) => sc.id === concernId);
    if (!target) {
      return { ok: false, status: 404, error: 'Skin concern not found.' };
    }
    const productCount = state.products.filter((p) => productMatchesSkinConcern(p, target)).length;
    if (productCount > 0) {
      return {
        ok: false,
        status: 409,
        error: `This skin concern is still assigned to ${productCount} product${productCount === 1 ? '' : 's'}. Deactivate it or unassign its products first.`,
        productCount,
      };
    }
    const next = state.skinConcerns.filter((sc) => sc.id !== concernId);
    repo.write({ ...state, skinConcerns: next });
    return { ok: true };
  };

  const upsertCombo = (combo: ComboOffer): ComboOffer => {
    const state = repo.read();
    const exists = state.combos.some((c) => c.id === combo.id);
    const combos = exists
      ? state.combos.map((c) => (c.id === combo.id ? combo : c))
      : [combo, ...state.combos];
    repo.write({ ...state, combos });
    return combo;
  };

  const deleteCombo = (comboId: string): boolean => {
    const state = repo.read();
    const next = state.combos.filter((c) => c.id !== comboId);
    if (next.length === state.combos.length) return false;
    repo.write({ ...state, combos: next });
    return true;
  };

  const upsertPromo = (promo: PromoCode): PromoCode => {
    const state = repo.read();
    const normalized = { ...promo, code: promo.code.trim().toUpperCase() };
    const exists = state.promos.some((p) => p.code === normalized.code);
    const promos = exists
      ? state.promos.map((p) => (p.code === normalized.code ? normalized : p))
      : [normalized, ...state.promos];
    repo.write({ ...state, promos });
    return normalized;
  };

  const deletePromo = (code: string): boolean => {
    const state = repo.read();
    const upper = code.trim().toUpperCase();
    const next = state.promos.filter((p) => p.code.toUpperCase() !== upper);
    if (next.length === state.promos.length) return false;
    repo.write({ ...state, promos: next });
    return true;
  };

  const updateSettings = (
    incoming: Omit<PublicSettings, 'navigationItems' | 'wishlistEnabled'> &
      Partial<Pick<PublicSettings, 'navigationItems' | 'wishlistEnabled'>>
  ): PublicSettings => {
    const state = repo.read();
    const sortedSections = [...incoming.homepageSections].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    const heroSection = sortedSections.find((s) => s.id === 'hero');
    const syncedHeadline = heroSection?.title?.trim() || incoming.heroHeadline;
    const syncedSubtitle = heroSection?.subtitle?.trim() || incoming.heroSubtitle;

    let nextZones: DeliveryZoneConfig[];
    if (Array.isArray(incoming.deliveryZones) && incoming.deliveryZones.length > 0) {
      nextZones = [...incoming.deliveryZones]
        .map((z, idx) => ({
          ...z,
          id: z.id.trim(),
          name: z.name.trim(),
          nameBn: z.nameBn?.trim() || undefined,
          feeBdt: Math.max(0, Math.round(z.feeBdt)),
          freeDeliveryThresholdBdt:
            typeof z.freeDeliveryThresholdBdt === 'number'
              ? Math.max(0, Math.round(z.freeDeliveryThresholdBdt))
              : undefined,
          estimatedDelivery: z.estimatedDelivery?.trim() || undefined,
          instructions: z.instructions?.trim() || undefined,
          sortOrder: typeof z.sortOrder === 'number' ? z.sortOrder : idx + 1,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    } else {
      nextZones = getNormalizedDeliveryZones(state.settings).map((zone) => {
        if (zone.id === 'inside-dhaka' || zone.name.toLowerCase() === 'inside dhaka') {
          return { ...zone, feeBdt: incoming.insideDhakaFeeBdt };
        }
        if (zone.id === 'outside-dhaka' || zone.name.toLowerCase() === 'outside dhaka') {
          return { ...zone, feeBdt: incoming.outsideDhakaFeeBdt };
        }
        return zone;
      });
    }

    const syncedLegacy = syncLegacyDeliveryFields(
      nextZones,
      incoming.insideDhakaFeeBdt,
      incoming.outsideDhakaFeeBdt
    );

    const nextPaymentSettings = incoming.paymentSettings
      ? normalizePaymentSettings({
          ...state.settings,
          onlinePaymentEnabled: incoming.onlinePaymentEnabled,
          paymentSettings: incoming.paymentSettings,
        })
      : normalizePaymentSettings({
          ...state.settings,
          onlinePaymentEnabled: incoming.onlinePaymentEnabled,
        });

    const syncedOnlinePaymentEnabled =
      nextPaymentSettings.methods.sslcommerz.enabled ||
      nextPaymentSettings.methods.bkash.enabled ||
      nextPaymentSettings.methods.nagad.enabled ||
      nextPaymentSettings.methods.manualVerification.enabled;

    const updated: StoreSettings = {
      ...state.settings,
      ...incoming,
      deliveryZones: nextZones,
      insideDhakaFeeBdt: syncedLegacy.insideDhakaFeeBdt,
      outsideDhakaFeeBdt: syncedLegacy.outsideDhakaFeeBdt,
      heroHeadline: syncedHeadline,
      heroSubtitle: syncedSubtitle,
      onlinePaymentEnabled: syncedOnlinePaymentEnabled,
      paymentSettings: nextPaymentSettings,
      footerEnabled:
        typeof incoming.footerEnabled === 'boolean'
          ? incoming.footerEnabled
          : state.settings.footerEnabled ?? true,
      homepageSections: sortedSections,
      navigationItems:
        incoming.navigationItems && incoming.navigationItems.length > 0
          ? [...incoming.navigationItems].sort((a, b) => a.sortOrder - b.sortOrder)
          : state.settings.navigationItems,
      wishlistEnabled:
        typeof incoming.wishlistEnabled === 'boolean'
          ? incoming.wishlistEnabled
          : state.settings.wishlistEnabled,
      adminPasscode: '',
    };
    repo.write({ ...state, settings: updated });
    return sanitizeSettings(updated);
  };

  const submitProductReview = (
    productId: string,
    input: {
      authorName: string;
      location?: string;
      rating: number;
      title?: string;
      comment: string;
      skinType?: string;
      orderId?: string;
    }
  ): { ok: true; review: ProductReview } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const product = state.products.find((p) => p.id === productId);
    if (!product || !isProductPubliclyVisible(product)) {
      return { ok: false, status: 404, error: 'Product not found or not available for review.' };
    }

    const orderMatch =
      input.orderId && input.orderId.trim()
        ? state.orders.some(
            (o) =>
              o.id.toLowerCase() === input.orderId!.trim().toLowerCase() &&
              o.status !== 'Cancelled' &&
              o.items.some((item) => item.productId === productId)
          )
        : false;

    const created: ProductReview = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId,
      authorName: input.authorName.trim(),
      location: input.location?.trim() || undefined,
      rating: Math.max(1, Math.min(5, Math.round(input.rating))),
      title: input.title?.trim() || undefined,
      comment: input.comment.trim(),
      skinType: input.skinType?.trim() || undefined,
      verifiedPurchase: orderMatch,
      featuredOnHome: false,
      active: true,
      createdAt: new Date().toISOString(),
    };

    const nextReviews = [created, ...(state.reviews ?? [])];
    repo.write({ ...state, reviews: nextReviews });
    return { ok: true, review: created };
  };

  const moderateReview = (
    reviewId: string,
    patch: { active?: boolean; featuredOnHome?: boolean }
  ): { ok: true; review: ProductReview } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const existing = (state.reviews ?? []).find((r) => r.id === reviewId);
    if (!existing) {
      return { ok: false, status: 404, error: 'Review not found.' };
    }
    const updated: ProductReview = {
      ...existing,
      active: typeof patch.active === 'boolean' ? patch.active : existing.active,
      featuredOnHome:
        typeof patch.featuredOnHome === 'boolean'
          ? patch.featuredOnHome
          : existing.featuredOnHome,
    };
    const nextReviews = (state.reviews ?? []).map((r) => (r.id === reviewId ? updated : r));
    repo.write({ ...state, reviews: nextReviews });
    return { ok: true, review: updated };
  };

  const deleteReview = (reviewId: string): boolean => {
    const state = repo.read();
    const existing = state.reviews ?? [];
    const next = existing.filter((r) => r.id !== reviewId);
    if (next.length === existing.length) return false;
    repo.write({ ...state, reviews: next });
    return true;
  };

  const signInCustomer = (phone: string): CustomerAccount | null => {
    const state = repo.read();
    const norm = normalizeBangladeshPhone(phone);
    return (
      state.customers.find((c) => normalizeBangladeshPhone(c.phone) === norm) ?? null
    );
  };

  const registerCustomer = (input: {
    fullName: string;
    phone: string;
    email?: string;
    savedZone: CustomerAccount['savedZone'];
    savedDistrict?: string;
    savedArea: string;
    savedAddress: string;
  }): CustomerAccount => {
    const state = repo.read();
    const norm = normalizeBangladeshPhone(input.phone);
    const cleanDistrict =
      input.savedDistrict?.trim() ||
      (input.savedZone.toLowerCase().includes('inside dhaka') ? 'Dhaka' : input.savedArea.trim());
    const existing = state.customers.find(
      (c) => normalizeBangladeshPhone(c.phone) === norm
    );

    const buildDefaultEntry = (existingId?: string): SavedCustomerAddress => ({
      id: existingId || `addr-${Date.now()}`,
      label: `Primary (${input.savedArea.trim()})`,
      fullName: input.fullName.trim(),
      phone: norm,
      deliveryZone: input.savedZone,
      district: cleanDistrict,
      areaOrUpazila: input.savedArea.trim(),
      streetAddress: input.savedAddress.trim(),
      isDefault: true,
    });

    if (existing) {
      const prevAddrs = Array.isArray(existing.addresses) ? existing.addresses : [];
      const hasSame = prevAddrs.some(
        (a) => a.streetAddress.trim().toLowerCase() === input.savedAddress.trim().toLowerCase()
      );
      const nextAddrs = hasSame
        ? prevAddrs
        : [
            buildDefaultEntry(),
            ...prevAddrs.map((a) => ({ ...a, isDefault: false })),
          ];
      const updated: CustomerAccount = {
        ...existing,
        fullName: input.fullName.trim(),
        email: input.email?.trim() || existing.email,
        savedZone: input.savedZone,
        savedDistrict: cleanDistrict,
        savedArea: input.savedArea.trim(),
        savedAddress: input.savedAddress.trim(),
        addresses: nextAddrs,
      };
      repo.write({
        ...state,
        customers: state.customers.map((c) => (c.id === existing.id ? updated : c)),
      });
      return updated;
    }

    const created: CustomerAccount = {
      id: `cust-${Date.now()}`,
      fullName: input.fullName.trim(),
      phone: norm,
      email: input.email?.trim() || undefined,
      savedZone: input.savedZone,
      savedDistrict: cleanDistrict,
      savedArea: input.savedArea.trim(),
      savedAddress: input.savedAddress.trim(),
      addresses: [buildDefaultEntry()],
      createdAt: new Date().toISOString(),
    };
    repo.write({ ...state, customers: [created, ...state.customers] });
    return created;
  };

  const upsertCustomerAddress = (
    customerId: string,
    customerPhone: string,
    addressInput: Omit<SavedCustomerAddress, 'id'> & { id?: string }
  ): { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const customer = state.customers.find((c) => c.id === customerId);
    if (!customer) {
      return { ok: false, status: 404, error: 'Customer account not found.' };
    }
    if (normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(customerPhone)) {
      return { ok: false, status: 403, error: 'Customer verification failed for this account.' };
    }

    const currentAddresses = Array.isArray(customer.addresses) ? customer.addresses : [];
    const addrId = addressInput.id?.trim() || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const makeDefault = Boolean(addressInput.isDefault) || currentAddresses.length === 0;

    const savedEntry: SavedCustomerAddress = {
      id: addrId,
      label: addressInput.label?.trim() || `${addressInput.areaOrUpazila.trim()}`,
      fullName: addressInput.fullName.trim(),
      phone: normalizeBangladeshPhone(addressInput.phone),
      deliveryZone: addressInput.deliveryZone,
      district: addressInput.district.trim(),
      areaOrUpazila: addressInput.areaOrUpazila.trim(),
      streetAddress: addressInput.streetAddress.trim(),
      deliveryNote: addressInput.deliveryNote?.trim() || undefined,
      isDefault: makeDefault,
    };

    const exists = currentAddresses.some((a) => a.id === addrId);
    const updatedList = (
      exists
        ? currentAddresses.map((a) => (a.id === addrId ? savedEntry : a))
        : [savedEntry, ...currentAddresses]
    ).map((a) => ({
      ...a,
      isDefault: makeDefault ? a.id === savedEntry.id : a.isDefault,
    }));

    const defaultEntry = updatedList.find((a) => a.isDefault) ?? updatedList[0];
    const updatedCustomer: CustomerAccount = {
      ...customer,
      savedZone: defaultEntry?.deliveryZone ?? customer.savedZone,
      savedDistrict: defaultEntry?.district ?? customer.savedDistrict,
      savedArea: defaultEntry?.areaOrUpazila ?? customer.savedArea,
      savedAddress: defaultEntry?.streetAddress ?? customer.savedAddress,
      addresses: updatedList,
    };

    repo.write({
      ...state,
      customers: state.customers.map((c) => (c.id === customerId ? updatedCustomer : c)),
    });
    return { ok: true, customer: updatedCustomer };
  };

  const deleteCustomerAddress = (
    customerId: string,
    customerPhone: string,
    addressId: string
  ): { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const customer = state.customers.find((c) => c.id === customerId);
    if (!customer) {
      return { ok: false, status: 404, error: 'Customer account not found.' };
    }
    if (normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(customerPhone)) {
      return { ok: false, status: 403, error: 'Customer verification failed for this account.' };
    }

    const currentAddresses = Array.isArray(customer.addresses) ? customer.addresses : [];
    const remaining = currentAddresses.filter((a) => a.id !== addressId);
    if (remaining.length === currentAddresses.length) {
      return { ok: false, status: 404, error: 'Saved address not found.' };
    }

    const normalizedRemaining =
      remaining.length > 0 && !remaining.some((a) => a.isDefault)
        ? remaining.map((a, idx) => ({ ...a, isDefault: idx === 0 }))
        : remaining;
    const defaultEntry = normalizedRemaining.find((a) => a.isDefault) ?? normalizedRemaining[0];

    const updatedCustomer: CustomerAccount = {
      ...customer,
      savedZone: defaultEntry?.deliveryZone ?? customer.savedZone,
      savedDistrict: defaultEntry?.district ?? customer.savedDistrict,
      savedArea: defaultEntry?.areaOrUpazila ?? customer.savedArea,
      savedAddress: defaultEntry?.streetAddress ?? customer.savedAddress,
      addresses: normalizedRemaining,
    };

    repo.write({
      ...state,
      customers: state.customers.map((c) => (c.id === customerId ? updatedCustomer : c)),
    });
    return { ok: true, customer: updatedCustomer };
  };

  const getOrdersForCustomer = (customer: CustomerAccount) => {
    const state = repo.read();
    const norm = normalizeBangladeshPhone(customer.phone);
    return state.orders
      .filter(
        (o) =>
          o.customerId === customer.id ||
          normalizeBangladeshPhone(o.customer.phone) === norm
      )
      .map((order) => {
        const { internalNotes: _omit, ...customerSafe } = order;
        return customerSafe;
      });
  };

  return {
    getPublicStorefront,
    getAdminStorefront,
    upsertProduct,
    deleteProduct,
    upsertCategory,
    getCategoryReferences,
    assignProductsToCategory,
    deleteCategory,
    resolveCategoryRemoval,
    upsertBrand,
    getBrandReferences,
    assignProductsToBrand,
    deleteBrand,
    resolveBrandRemoval,
    upsertSkinType,
    assignProductsToSkinType,
    deleteSkinType,
    upsertSkinConcern,
    assignProductsToSkinConcern,
    deleteSkinConcern,
    upsertCombo,
    deleteCombo,
    upsertPromo,
    deletePromo,
    updateSettings,
    submitProductReview,
    moderateReview,
    deleteReview,
    signInCustomer,
    registerCustomer,
    upsertCustomerAddress,
    deleteCustomerAddress,
    getOrdersForCustomer,
  };
}
