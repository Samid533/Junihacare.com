import crypto from 'node:crypto';
import type {
  BrandRecord,
  CategoryRecord,
  ComboOffer,
  CustomerAccount,
  CustomerAccountStatus,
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
import { evaluateComboOffer, isDateWindowActive } from '../../utils/promoHelpers.ts';
import { hasAdminPermission } from '../../utils/rbacHelpers.ts';
import {
  findMenuCycleItemIds,
  isSafeNavigationHref,
  normalizeThemeSettings,
  sanitizeRichTextHtml,
} from '../../utils/websiteHelpers.ts';
import type {
  CustomerServerRecord,
  IServerStoreRepository,
} from '../repositories/storeRepository.ts';
import { appendAuditLogInState } from './auditService.ts';
import {
  hashPasscode,
  verifyPasscodeHash,
  type AdminActor,
} from './authService.ts';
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

export function sanitizeCustomerForClient(
  customer: CustomerServerRecord
): CustomerAccount {
  const {
    passwordHash,
    passwordChangedAt: _omitPwTs,
    resetCodeHash: _omitResetHash,
    resetSalt: _omitResetSalt,
    resetExpiresAt: _omitResetExp,
    resetAttempts: _omitResetAtt,
    ...safe
  } = customer;
  return {
    ...safe,
    accountStatus: customer.accountStatus ?? 'active',
    hasPassword: Boolean(passwordHash),
  };
}

function stripCostPricesFromProduct(product: Product): Product {
  const { costPriceBdt: _omitCost, ...rest } = product;
  return {
    ...rest,
    variants: product.variants.map((v) => {
      const { costPriceBdt: _vCost, ...vRest } = v;
      return vRest;
    }),
  };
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
  const reviewRateMap = new Map<string, number[]>();

  const computePublicStorefront = (now: Date) => {
    const state = repo.read();
    const popularityMap = computePopularityMap(state);
    const activeReviews = [...(state.reviews ?? [])]
      .filter((r) => r.active)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const publicCombos = state.combos.filter((c) => {
      if (!c.active) return false;
      const ev = evaluateComboOffer(c, state.products, now);
      return ev.windowActive;
    });

    const publicPromos = state.promos.filter(
      (p) => p.active && isDateWindowActive(p.startsAt, p.expiresAt, now).active
    );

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
      combos: publicCombos,
      promos: publicPromos,
      reviews: activeReviews,
      settings: sanitizeSettings(state.settings),
    };
  };

  let cachedPublicVersion: number | null = null;
  let cachedPublicMinuteBucket: number | null = null;
  let cachedPublicPayload: ReturnType<typeof computePublicStorefront> | null = null;

  const getCacheVersion = (): number => repo.getVersion?.() ?? -1;

  const getPublicStorefront = () => {
    const version = getCacheVersion();
    const now = new Date();
    const minuteBucket = Math.floor(now.getTime() / 60_000);
    if (
      version !== -1 &&
      cachedPublicPayload &&
      cachedPublicVersion === version &&
      cachedPublicMinuteBucket === minuteBucket
    ) {
      return cachedPublicPayload;
    }
    const computed = computePublicStorefront(now);
    if (version !== -1) {
      cachedPublicVersion = version;
      cachedPublicMinuteBucket = minuteBucket;
      cachedPublicPayload = computed;
    }
    return computed;
  };

  const getAdminStorefront = (actor?: AdminActor) => {
    const state = repo.read();
    const popularityMap = computePopularityMap(state);
    const canSeeCosts = !actor || hasAdminPermission(actor.permissions, 'reports.profit');
    const canSeeCustomers = !actor || hasAdminPermission(actor.permissions, 'customers.manage') || hasAdminPermission(actor.permissions, 'orders.manage');
    const canSeeOrders = !actor || hasAdminPermission(actor.permissions, 'orders.manage') || hasAdminPermission(actor.permissions, 'dashboard.view');
    const canSeeInventory = !actor || hasAdminPermission(actor.permissions, 'inventory.manage') || hasAdminPermission(actor.permissions, 'catalog.manage');

    return {
      products: state.products.map((p) => {
        const base = canSeeCosts ? p : stripCostPricesFromProduct(p);
        return {
          ...base,
          popularityScore: popularityMap.get(p.id) ?? 0,
        };
      }),
      categories: [...state.categories].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
      ),
      brands: sortBrands(state.brands),
      skinTypes: sortSkinTaxonomy(state.skinTypes),
      skinConcerns: sortSkinTaxonomy(state.skinConcerns),
      combos: state.combos,
      promos: state.promos,
      reviews: [...(state.reviews ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      orders: canSeeOrders ? state.orders : [],
      customers: canSeeCustomers ? state.customers.map(sanitizeCustomerForClient) : [],
      inventoryBatches: canSeeInventory
        ? (state.inventoryBatches ?? []).map((b) =>
            canSeeCosts ? b : { ...b, unitCostBdt: undefined }
          )
        : [],
      purchaseEntries: canSeeInventory
        ? (state.purchaseEntries ?? []).map((pe) =>
            canSeeCosts ? pe : { ...pe, unitCostBdt: undefined, totalCostBdt: undefined }
          )
        : [],
      stockMovements: canSeeInventory ? state.stockMovements ?? [] : [],
      returnRecords: canSeeInventory ? state.returnRecords ?? [] : [],
      settings: sanitizeSettings(state.settings),
    };
  };

  const upsertProduct = async (
    rawProduct: Omit<Product, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ): Promise<{ ok: true; product: Product } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; product: Product } | { ok: false; status: number; error: string }
    >((state) => {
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
        commit: false,
        result: {
          ok: false,
          status: 400,
          error: `Slug "${normalizedSlug}" is already assigned to "${slugConflict.name}". Please choose a unique product slug.`,
        },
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
            commit: false,
            result: {
              ok: false,
              status: 400,
              error: `Duplicate variant SKU "${v.sku}" inside this product. Every option requires a unique SKU.`,
            },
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
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: `SKU "${conflictSku}" is already assigned to "${existing.name}". SKUs must be unique across the catalog.`,
          },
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

    const draft = state;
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
          return { commit: false, result: { ok: false, status: deduct.status, error: deduct.error } };
        }
      }
    }

    const saved = draft.products.find((p) => p.id === normalizedProduct.id) ?? normalizedProduct;
    return { commit: true, result: { ok: true, product: saved } };
    });
  };

  const deleteProduct = async (productId: string): Promise<boolean> => {
    return repo.transact<boolean>((state) => {
      const next = state.products.filter((p) => p.id !== productId);
      if (next.length === state.products.length) return { commit: false, result: false };
      state.products = next;
      return { commit: true, result: true };
    });
  };

  const upsertCategory = async (
    input: Omit<CategoryRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ): Promise<
    | { ok: true; category: CategoryRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; category: CategoryRecord; updatedProducts: Product[] }
      | { ok: false; status: number; error: string }
    >((state) => {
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
        commit: false,
        result: {
          ok: false,
          status: 400,
          error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
        },
      };
    }

    const parentId = input.parentId?.trim() ? input.parentId.trim() : null;
    if (parentId) {
      const parentExists = state.categories.some((c) => c.id === parentId);
      if (!parentExists) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Selected parent category does not exist.',
          },
        };
      }
      if (parentId === resolvedId) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'A category cannot be its own parent.',
          },
        };
      }
      if (wouldCreateCycle(state.categories, resolvedId, parentId)) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Circular parent-child relationships are not allowed.',
          },
        };
      }
    }

    const normalizedCat: CategoryRecord = {
      id: resolvedId,
      slug: normalizedSlug,
      name: input.name.trim(),
      nameBn: input.nameBn.trim(),
      description: input.description?.trim() ?? '',
      descriptionBn: input.descriptionBn?.trim() || undefined,
      imageUrl: input.imageUrl?.trim() || undefined,
      parentId,
      sortOrder: input.sortOrder,
      active: input.active,
      seoTitle: input.seoTitle?.trim() || undefined,
      seoTitleBn: input.seoTitleBn?.trim() || undefined,
      seoDescription: input.seoDescription?.trim() || undefined,
      seoDescriptionBn: input.seoDescriptionBn?.trim() || undefined,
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

    state.categories = categories;
    state.products = nextProducts;
    return { commit: true, result: { ok: true, category: normalizedCat, updatedProducts: nextProducts } };
    });
  };

  const computeCategoryReferencesInState = (
    state: ReturnType<IServerStoreRepository['read']>,
    catId: string
  ): CategoryReferences | null => {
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

  const getCategoryReferences = (catId: string): CategoryReferences | null => {
    return computeCategoryReferencesInState(repo.read(), catId);
  };

  const assignProductsToCategory = async (
    catId: string,
    productIds: string[]
  ): Promise<{ ok: true; products: Product[] } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; products: Product[] } | { ok: false; status: number; error: string }
    >((state) => {
    const targetCat = state.categories.find((c) => c.id === catId);
    if (!targetCat) {
      return { commit: false, result: { ok: false, status: 404, error: 'Category not found.' } };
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

    state.products = updatedProducts;
    return { commit: true, result: { ok: true, products: updatedProducts } };
    });
  };

  const deleteCategory = async (
    catId: string
  ): Promise<
    | { ok: true }
    | { ok: false; status: number; error: string; references?: CategoryReferences }
  > => {
    return repo.transact<
      | { ok: true }
      | { ok: false; status: number; error: string; references?: CategoryReferences }
    >((state) => {
      const cat = state.categories.find((c) => c.id === catId);
      if (!cat) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Category not found.' },
        };
      }

      const references = computeCategoryReferencesInState(state, catId)!;
      if (references.totalCount > 0) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 409,
            error:
              'This category is referenced by products, subcategories, or historical order records and cannot be permanently deleted. Deactivate it or reassign items safely.',
            references,
          },
        };
      }

      state.categories = state.categories.filter((c) => c.id !== catId);
      return { commit: true, result: { ok: true } };
    });
  };

  const resolveCategoryRemoval = async (
    catId: string,
    mode: 'deactivate' | 'reassign',
    targetCategoryId?: string
  ): Promise<
    | {
        ok: true;
        resolvedAction: 'deactivated' | 'reassigned-and-deleted' | 'reassigned-and-deactivated';
        categories: CategoryRecord[];
        products: Product[];
      }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | {
          ok: true;
          resolvedAction: 'deactivated' | 'reassigned-and-deleted' | 'reassigned-and-deactivated';
          categories: CategoryRecord[];
          products: Product[];
        }
      | { ok: false; status: number; error: string }
    >((state) => {
      const cat = state.categories.find((c) => c.id === catId);
      if (!cat) {
        return { commit: false, result: { ok: false, status: 404, error: 'Category not found.' } };
      }

      if (mode === 'deactivate') {
        const categories = state.categories.map((c) =>
          c.id === catId ? { ...c, active: false } : c
        );
        state.categories = categories;
        return {
          commit: true,
          result: {
            ok: true,
            resolvedAction: 'deactivated',
            categories,
            products: state.products,
          },
        };
      }

      if (!targetCategoryId) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Select a destination category to safely reassign products and subcategories.',
          },
        };
      }
      if (targetCategoryId === catId) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Destination category must be different from the category being removed.',
          },
        };
      }
      const targetCat = state.categories.find((c) => c.id === targetCategoryId);
      if (!targetCat) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Destination category does not exist.',
          },
        };
      }
      if (wouldCreateCycle(state.categories, catId, targetCategoryId)) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Cannot reassign subcategories to one of their own descendants.',
          },
        };
      }

      const refs = computeCategoryReferencesInState(state, catId)!;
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

      state.categories = nextCategories;
      state.products = nextProducts;
      return {
        commit: true,
        result: {
          ok: true,
          resolvedAction,
          categories: nextCategories,
          products: nextProducts,
        },
      };
    });
  };

  const computeBrandReferencesInState = (
    state: ReturnType<IServerStoreRepository['read']>,
    brandId: string
  ): BrandReferences | null => {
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

  const getBrandReferences = (brandId: string): BrandReferences | null => {
    return computeBrandReferencesInState(repo.read(), brandId);
  };

  const upsertBrand = async (
    input: Omit<BrandRecord, 'id' | 'slug' | 'sortOrder' | 'logoMark'> & {
      id?: string;
      slug?: string;
      sortOrder?: number;
      logoMark?: string;
    }
  ): Promise<
    | { ok: true; brand: BrandRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; brand: BrandRecord; updatedProducts: Product[] }
      | { ok: false; status: number; error: string }
    >((state) => {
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
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: `Slug "${normalizedSlug}" is already used by "${slugConflict.name}". Please choose a unique brand slug.`,
          },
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
        seoTitleBn: input.seoTitleBn?.trim() || undefined,
        seoDescription: input.seoDescription?.trim() || undefined,
        seoDescriptionBn: input.seoDescriptionBn?.trim() || undefined,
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

      state.brands = sortBrands(brands);
      state.products = nextProducts;
      return {
        commit: true,
        result: { ok: true, brand: normalizedBrand, updatedProducts: nextProducts },
      };
    });
  };

  const assignProductsToBrand = async (
    brandId: string,
    productIds: string[]
  ): Promise<{ ok: true; products: Product[] } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; products: Product[] } | { ok: false; status: number; error: string }
    >((state) => {
      const targetBrand = state.brands.find((b) => b.id === brandId);
      if (!targetBrand) {
        return { commit: false, result: { ok: false, status: 404, error: 'Brand not found.' } };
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

      state.products = updatedProducts;
      return { commit: true, result: { ok: true, products: updatedProducts } };
    });
  };

  const deleteBrand = async (
    brandId: string
  ): Promise<
    | { ok: true }
    | { ok: false; status: number; error: string; references?: BrandReferences }
  > => {
    return repo.transact<
      | { ok: true }
      | { ok: false; status: number; error: string; references?: BrandReferences }
    >((state) => {
      const brand = state.brands.find((b) => b.id === brandId);
      if (!brand) {
        return { commit: false, result: { ok: false, status: 404, error: 'Brand not found.' } };
      }

      const references = computeBrandReferencesInState(state, brandId)!;
      if (references.totalCount > 0) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 409,
            error:
              'This brand is referenced by products or historical order records and cannot be permanently deleted. Deactivate, archive, or safely reassign its products instead.',
            references,
          },
        };
      }

      state.brands = state.brands.filter((b) => b.id !== brandId);
      return { commit: true, result: { ok: true } };
    });
  };

  const resolveBrandRemoval = async (
    brandId: string,
    mode: 'deactivate' | 'archive' | 'unarchive' | 'reassign',
    targetBrandId?: string
  ): Promise<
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
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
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
      | { ok: false; status: number; error: string }
    >((state) => {
      const brand = state.brands.find((b) => b.id === brandId);
      if (!brand) {
        return { commit: false, result: { ok: false, status: 404, error: 'Brand not found.' } };
      }

      if (mode === 'deactivate') {
        const brands = state.brands.map((b) =>
          b.id === brandId ? { ...b, active: false } : b
        );
        state.brands = brands;
        return {
          commit: true,
          result: { ok: true, resolvedAction: 'deactivated', brands, products: state.products },
        };
      }

      if (mode === 'archive') {
        const brands = state.brands.map((b) =>
          b.id === brandId ? { ...b, active: false, archived: true } : b
        );
        state.brands = brands;
        return {
          commit: true,
          result: { ok: true, resolvedAction: 'archived', brands, products: state.products },
        };
      }

      if (mode === 'unarchive') {
        const brands = state.brands.map((b) =>
          b.id === brandId ? { ...b, archived: false, active: true } : b
        );
        state.brands = brands;
        return {
          commit: true,
          result: { ok: true, resolvedAction: 'unarchived', brands, products: state.products },
        };
      }

      if (!targetBrandId) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Select a destination brand before reassigning products.',
          },
        };
      }
      if (targetBrandId === brandId) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Destination brand must be different from the brand being removed.',
          },
        };
      }
      const targetBrand = state.brands.find((b) => b.id === targetBrandId);
      if (!targetBrand) {
        return {
          commit: false,
          result: { ok: false, status: 400, error: 'Destination brand does not exist.' },
        };
      }

      const refs = computeBrandReferencesInState(state, brandId)!;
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

      state.brands = nextBrands;
      state.products = nextProducts;
      return {
        commit: true,
        result: {
          ok: true,
          resolvedAction,
          brands: nextBrands,
          products: nextProducts,
        },
      };
    });
  };

  const upsertSkinType = async (
    input: Omit<SkinTypeRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ): Promise<
    | { ok: true; skinType: SkinTypeRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; skinType: SkinTypeRecord; updatedProducts: Product[] }
      | { ok: false; status: number; error: string }
    >((state) => {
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
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
          },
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
                n.trim().toLowerCase() === previous.name.toLowerCase()
                  ? normalizedSkinType.name
                  : n
              )
            )
          );
          if (!nextNames.includes(normalizedSkinType.name)) {
            nextNames.push(normalizedSkinType.name);
          }
          return { ...prod, skinTypeIds: nextIds, skinTypes: nextNames };
        });
      }

      state.skinTypes = sortSkinTaxonomy(skinTypes);
      state.products = nextProducts;
      return {
        commit: true,
        result: { ok: true, skinType: normalizedSkinType, updatedProducts: nextProducts },
      };
    });
  };

  const assignProductsToSkinType = async (
    skinTypeId: string,
    productIds: string[]
  ): Promise<{ ok: true; products: Product[] } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; products: Product[] } | { ok: false; status: number; error: string }
    >((state) => {
      const target = state.skinTypes.find((st) => st.id === skinTypeId);
      if (!target) {
        return { commit: false, result: { ok: false, status: 404, error: 'Skin type not found.' } };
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
      state.products = nextProducts;
      return { commit: true, result: { ok: true, products: nextProducts } };
    });
  };

  const deleteSkinType = async (
    skinTypeId: string
  ): Promise<
    { ok: true } | { ok: false; status: number; error: string; productCount?: number }
  > => {
    return repo.transact<
      { ok: true } | { ok: false; status: number; error: string; productCount?: number }
    >((state) => {
      const target = state.skinTypes.find((st) => st.id === skinTypeId);
      if (!target) {
        return { commit: false, result: { ok: false, status: 404, error: 'Skin type not found.' } };
      }
      const productCount = state.products.filter((p) => productMatchesSkinType(p, target)).length;
      if (productCount > 0) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 409,
            error: `This skin type is still assigned to ${productCount} product${productCount === 1 ? '' : 's'}. Deactivate it or unassign its products first.`,
            productCount,
          },
        };
      }
      state.skinTypes = state.skinTypes.filter((st) => st.id !== skinTypeId);
      return { commit: true, result: { ok: true } };
    });
  };

  const upsertSkinConcern = async (
    input: Omit<SkinConcernRecord, 'id' | 'slug'> & { id?: string; slug?: string }
  ): Promise<
    | { ok: true; skinConcern: SkinConcernRecord; updatedProducts: Product[] }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; skinConcern: SkinConcernRecord; updatedProducts: Product[] }
      | { ok: false; status: number; error: string }
    >((state) => {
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
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: `Slug "${normalizedSlug}" is already in use by "${slugConflict.name}". Please choose a unique URL slug.`,
          },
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
                n.trim().toLowerCase() === previous.name.toLowerCase()
                  ? normalizedConcern.name
                  : n
              )
            )
          );
          if (!nextNames.includes(normalizedConcern.name)) {
            nextNames.push(normalizedConcern.name);
          }
          return { ...prod, concernIds: nextIds, concerns: nextNames };
        });
      }

      state.skinConcerns = sortSkinTaxonomy(skinConcerns);
      state.products = nextProducts;
      return {
        commit: true,
        result: { ok: true, skinConcern: normalizedConcern, updatedProducts: nextProducts },
      };
    });
  };

  const assignProductsToSkinConcern = async (
    concernId: string,
    productIds: string[]
  ): Promise<{ ok: true; products: Product[] } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; products: Product[] } | { ok: false; status: number; error: string }
    >((state) => {
      const target = state.skinConcerns.find((sc) => sc.id === concernId);
      if (!target) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Skin concern not found.' },
        };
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
      state.products = nextProducts;
      return { commit: true, result: { ok: true, products: nextProducts } };
    });
  };

  const deleteSkinConcern = async (
    concernId: string
  ): Promise<
    { ok: true } | { ok: false; status: number; error: string; productCount?: number }
  > => {
    return repo.transact<
      { ok: true } | { ok: false; status: number; error: string; productCount?: number }
    >((state) => {
      const target = state.skinConcerns.find((sc) => sc.id === concernId);
      if (!target) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Skin concern not found.' },
        };
      }
      const productCount = state.products.filter((p) =>
        productMatchesSkinConcern(p, target)
      ).length;
      if (productCount > 0) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 409,
            error: `This skin concern is still assigned to ${productCount} product${productCount === 1 ? '' : 's'}. Deactivate it or unassign its products first.`,
            productCount,
          },
        };
      }
      state.skinConcerns = state.skinConcerns.filter((sc) => sc.id !== concernId);
      return { commit: true, result: { ok: true } };
    });
  };

  const upsertCombo = async (combo: ComboOffer, actor?: AdminActor): Promise<ComboOffer> => {
    return repo.transact<ComboOffer>((state) => {
      const normalized: ComboOffer = {
        ...combo,
        description: combo.description?.trim() || undefined,
        imageUrl: combo.imageUrl?.trim() || undefined,
        startsAt: combo.startsAt?.trim() || undefined,
        expiresAt: combo.expiresAt?.trim() || undefined,
        items: combo.items.map((ci) => ({
          productId: ci.productId,
          variantId: ci.variantId,
          quantity: Math.max(1, Math.round(ci.quantity ?? 1)),
        })),
      };
      const exists = state.combos.some((c) => c.id === normalized.id);
      const combos = exists
        ? state.combos.map((c) => (c.id === normalized.id ? normalized : c))
        : [normalized, ...state.combos];
      state.combos = combos;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'promotions',
        action: exists ? 'COMBO_UPDATED' : 'COMBO_CREATED',
        entityType: 'combo_offer',
        entityId: normalized.id,
        summary: `${exists ? 'Updated' : 'Created'} combo offer "${normalized.title}" at ৳${normalized.bundlePriceBdt}.`,
      });
      return { commit: true, result: normalized };
    });
  };

  const deleteCombo = async (comboId: string, actor?: AdminActor): Promise<boolean> => {
    return repo.transact<boolean>((state) => {
      const target = state.combos.find((c) => c.id === comboId);
      const next = state.combos.filter((c) => c.id !== comboId);
      if (next.length === state.combos.length) {
        return { commit: false, result: false };
      }
      state.combos = next;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'promotions',
        action: 'COMBO_DELETED',
        entityType: 'combo_offer',
        entityId: comboId,
        summary: `Deleted combo offer "${target?.title ?? comboId}".`,
      });
      return { commit: true, result: true };
    });
  };

  const upsertPromo = async (promo: PromoCode, actor?: AdminActor): Promise<PromoCode> => {
    return repo.transact<PromoCode>((state) => {
      const upperCode = promo.code.trim().toUpperCase();
      const existing = state.promos.find((p) => p.code.toUpperCase() === upperCode);
      const normalized: PromoCode = {
        ...promo,
        code: upperCode,
        maxDiscountBdt:
          typeof promo.maxDiscountBdt === 'number' && promo.maxDiscountBdt > 0
            ? promo.maxDiscountBdt
            : undefined,
        startsAt: promo.startsAt?.trim() || undefined,
        expiresAt: promo.expiresAt?.trim() || undefined,
        usageLimitTotal:
          typeof promo.usageLimitTotal === 'number' && promo.usageLimitTotal > 0
            ? promo.usageLimitTotal
            : undefined,
        usageCount:
          typeof promo.usageCount === 'number'
            ? Math.max(0, promo.usageCount)
            : existing?.usageCount ?? 0,
        perCustomerLimit:
          typeof promo.perCustomerLimit === 'number' && promo.perCustomerLimit > 0
            ? promo.perCustomerLimit
            : undefined,
        allowedProductIds:
          Array.isArray(promo.allowedProductIds) && promo.allowedProductIds.length > 0
            ? Array.from(new Set(promo.allowedProductIds))
            : undefined,
        allowedCategoryIds:
          Array.isArray(promo.allowedCategoryIds) && promo.allowedCategoryIds.length > 0
            ? Array.from(new Set(promo.allowedCategoryIds))
            : undefined,
      };
      const promos = existing
        ? state.promos.map((p) => (p.code.toUpperCase() === upperCode ? normalized : p))
        : [normalized, ...state.promos];
      state.promos = promos;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'promotions',
        action: existing ? 'COUPON_UPDATED' : 'COUPON_CREATED',
        entityType: 'promo_code',
        entityId: normalized.code,
        summary: `${existing ? 'Updated' : 'Created'} coupon ${normalized.code} (${normalized.discountType === 'percent' ? `${normalized.discountValue}%` : `৳${normalized.discountValue}`}, ${normalized.active ? 'active' : 'inactive'}).`,
      });
      return { commit: true, result: normalized };
    });
  };

  const deletePromo = async (code: string, actor?: AdminActor): Promise<boolean> => {
    return repo.transact<boolean>((state) => {
      const upper = code.trim().toUpperCase();
      const next = state.promos.filter((p) => p.code.toUpperCase() !== upper);
      if (next.length === state.promos.length) {
        return { commit: false, result: false };
      }
      state.promos = next;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'promotions',
        action: 'COUPON_DELETED',
        entityType: 'promo_code',
        entityId: upper,
        summary: `Deleted coupon code ${upper}.`,
      });
      return { commit: true, result: true };
    });
  };

  const updateSettings = async (
    incoming: Omit<PublicSettings, 'navigationItems' | 'wishlistEnabled'> &
      Partial<Pick<PublicSettings, 'navigationItems' | 'wishlistEnabled'>>,
    actor?: AdminActor
  ): Promise<
    { ok: true; settings: PublicSettings } | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      { ok: true; settings: PublicSettings } | { ok: false; status: number; error: string }
    >((state) => {
      const sortedSections = [...incoming.homepageSections].sort(
        (a, b) => a.sortOrder - b.sortOrder
      );
      const heroSection = sortedSections.find((s) => s.id === 'hero');
      const syncedHeadline = heroSection?.title?.trim() || incoming.heroHeadline;
      const syncedHeadlineBn =
        heroSection?.titleBn?.trim() || incoming.heroHeadlineBn || state.settings.heroHeadlineBn;
      const syncedSubtitle = heroSection?.subtitle?.trim() || incoming.heroSubtitle;
      const syncedSubtitleBn =
        heroSection?.subtitleBn?.trim() ||
        incoming.heroSubtitleBn ||
        state.settings.heroSubtitleBn;

      // Validate hierarchical navigation items (reject cycles, dangling parent IDs, and unsafe URLs)
      let nextNavigationItems = state.settings.navigationItems;
      if (incoming.navigationItems && incoming.navigationItems.length > 0) {
        const cleanedNav = incoming.navigationItems.map((item) => ({
          ...item,
          id: item.id.trim(),
          parentId: item.parentId?.trim() ? item.parentId.trim() : null,
          customUrl: item.customUrl?.trim() || undefined,
        }));
        const idSet = new Set(cleanedNav.map((i) => i.id));
        for (const nav of cleanedNav) {
          if (nav.customUrl && !isSafeNavigationHref(nav.customUrl)) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 400,
                error: `Navigation link "${nav.label}" contains an unsafe or invalid URL.`,
              },
            };
          }
          if (nav.parentId === nav.id) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 400,
                error: `Navigation item "${nav.label}" cannot be its own parent.`,
              },
            };
          }
          if (nav.parentId && !idSet.has(nav.parentId)) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 400,
                error: `Navigation item "${nav.label}" references a parent menu that no longer exists.`,
              },
            };
          }
        }
        const cyclicIds = findMenuCycleItemIds(cleanedNav);
        if (cyclicIds.length > 0) {
          return {
            commit: false,
            result: {
              ok: false,
              status: 400,
              error: 'Circular parent-child menu relationships are not allowed.',
            },
          };
        }
        nextNavigationItems = cleanedNav.sort((a, b) => a.sortOrder - b.sortOrder);
      }

      // Validate banners & safe CTA URLs
      let nextBanners = state.settings.banners ?? [];
      if (Array.isArray(incoming.banners)) {
        for (const b of incoming.banners) {
          if (b.ctaUrl && !isSafeNavigationHref(b.ctaUrl)) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 400,
                error: `Banner "${b.title}" contains an unsafe CTA URL.`,
              },
            };
          }
        }
        nextBanners = [...incoming.banners]
          .map((b, idx) => ({
            ...b,
            id: b.id.trim(),
            title: b.title.trim(),
            titleBn: b.titleBn?.trim() || undefined,
            subtitle: b.subtitle?.trim() || undefined,
            subtitleBn: b.subtitleBn?.trim() || undefined,
            desktopImageUrl: b.desktopImageUrl.trim(),
            mobileImageUrl: b.mobileImageUrl?.trim() || undefined,
            ctaText: b.ctaText?.trim() || undefined,
            ctaTextBn: b.ctaTextBn?.trim() || undefined,
            ctaUrl: b.ctaUrl?.trim() || undefined,
            sortOrder: typeof b.sortOrder === 'number' ? b.sortOrder : idx + 1,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
      }

      // Sanitize static page rich-text bodies (EN + BN) and preserve SEO fields
      let nextStaticPages = state.settings.staticPages;
      if (incoming.staticPages) {
        const sanitizedPages: StoreSettings['staticPages'] = {
          ...(state.settings.staticPages ?? {}),
        };
        for (const [key, page] of Object.entries(incoming.staticPages)) {
          if (!page) continue;
          sanitizedPages[key as keyof NonNullable<StoreSettings['staticPages']>] = {
            title: page.title.trim(),
            titleBn: page.titleBn?.trim() || undefined,
            subtitle: page.subtitle?.trim() || undefined,
            subtitleBn: page.subtitleBn?.trim() || undefined,
            body: sanitizeRichTextHtml(page.body),
            bodyBn: page.bodyBn?.trim() ? sanitizeRichTextHtml(page.bodyBn) : undefined,
            seoTitle: page.seoTitle?.trim() || undefined,
            seoTitleBn: page.seoTitleBn?.trim() || undefined,
            seoDescription: page.seoDescription?.trim() || undefined,
            seoDescriptionBn: page.seoDescriptionBn?.trim() || undefined,
            updatedAt: page.updatedAt || new Date().toISOString(),
          };
        }
        nextStaticPages = sanitizedPages;
      }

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

      const nextThemeSettings = normalizeThemeSettings({
        accentPreset: incoming.accentPreset,
        themeSettings: incoming.themeSettings ?? state.settings.themeSettings,
      });

      const nextLanguageSettings = incoming.languageSettings
        ? {
            banglaEnabled:
              typeof incoming.languageSettings.banglaEnabled === 'boolean'
                ? incoming.languageSettings.banglaEnabled
                : true,
            defaultLocale: incoming.languageSettings.defaultLocale,
            customTranslations: incoming.languageSettings.customTranslations ?? { en: {}, bn: {} },
          }
        : state.settings.languageSettings ?? {
            banglaEnabled: true,
            defaultLocale: 'en',
            customTranslations: { en: {}, bn: {} },
          };

      const updated: StoreSettings = {
        ...state.settings,
        ...incoming,
        logoUrl:
          typeof incoming.logoUrl === 'string'
            ? incoming.logoUrl.trim() || undefined
            : state.settings.logoUrl,
        footerLogoUrl:
          typeof incoming.footerLogoUrl === 'string'
            ? incoming.footerLogoUrl.trim() || undefined
            : state.settings.footerLogoUrl,
        faviconUrl:
          typeof incoming.faviconUrl === 'string'
            ? incoming.faviconUrl.trim() || undefined
            : state.settings.faviconUrl,
        tagline:
          typeof incoming.tagline === 'string'
            ? incoming.tagline.trim() || undefined
            : state.settings.tagline,
        taglineBn:
          typeof incoming.taglineBn === 'string'
            ? incoming.taglineBn.trim() || undefined
            : state.settings.taglineBn,
        announcementTextBn:
          typeof incoming.announcementTextBn === 'string'
            ? incoming.announcementTextBn.trim() || undefined
            : state.settings.announcementTextBn,
        themeSettings: nextThemeSettings,
        banners: nextBanners,
        deliveryZones: nextZones,
        insideDhakaFeeBdt: syncedLegacy.insideDhakaFeeBdt,
        outsideDhakaFeeBdt: syncedLegacy.outsideDhakaFeeBdt,
        heroHeadline: syncedHeadline,
        heroHeadlineBn: syncedHeadlineBn,
        heroSubtitle: syncedSubtitle,
        heroSubtitleBn: syncedSubtitleBn,
        onlinePaymentEnabled: syncedOnlinePaymentEnabled,
        paymentSettings: nextPaymentSettings,
        footerEnabled:
          typeof incoming.footerEnabled === 'boolean'
            ? incoming.footerEnabled
            : state.settings.footerEnabled ?? true,
        homepageSections: sortedSections,
        navigationItems: nextNavigationItems,
        wishlistEnabled:
          typeof incoming.wishlistEnabled === 'boolean'
            ? incoming.wishlistEnabled
            : state.settings.wishlistEnabled,
        staticPages: nextStaticPages,
        notificationSettings:
          incoming.notificationSettings ?? state.settings.notificationSettings,
        languageSettings: nextLanguageSettings,
        adminPasscode: '',
      };
      state.settings = updated;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'settings',
        action: 'SETTINGS_UPDATED',
        entityType: 'store_settings',
        summary: `Updated store configuration, theme, branding, banners, navigation, or CMS pages.`,
      });
      return { commit: true, result: { ok: true, settings: sanitizeSettings(updated) } };
    });
  };

  const submitProductReview = async (
    productId: string,
    input: {
      authorName: string;
      location?: string;
      rating: number;
      title?: string;
      comment: string;
      skinType?: string;
      orderId?: string;
      customerPhone?: string;
      customerId?: string;
      images?: string[];
    },
    clientKey = 'public'
  ): Promise<{ ok: true; review: ProductReview } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; review: ProductReview } | { ok: false; status: number; error: string }
    >((state) => {
      const product = state.products.find((p) => p.id === productId);
      if (!product || !isProductPubliclyVisible(product)) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Product not found or not available for review.' },
        };
      }

      // Rate limiting: max 4 review submissions per minute per clientKey
      const nowMs = Date.now();
      const recentTimestamps = (reviewRateMap.get(clientKey) ?? []).filter(
        (ts) => nowMs - ts < 60_000
      );
      if (recentTimestamps.length >= 4) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 429,
            error: 'Too many review submissions. Please wait a minute before posting again.',
          },
        };
      }

      // Basic spam / link-injection protection
      const combinedText = `${input.title ?? ''} ${input.comment}`;
      if (/(https?:\/\/|www\.|<script|href=)/i.test(combinedText)) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Reviews cannot contain external links or HTML markup.',
          },
        };
      }

      const cleanName = input.authorName.trim();
      const cleanComment = input.comment.trim();

      // Duplicate prevention for same product
      const duplicate = (state.reviews ?? []).some((r) => {
        if (r.productId !== productId) return false;
        if (input.customerId && r.customerId && r.customerId === input.customerId) {
          return true;
        }
        const sameAuthor = r.authorName.trim().toLowerCase() === cleanName.toLowerCase();
        const sameText = r.comment.trim().toLowerCase() === cleanComment.toLowerCase();
        if (sameAuthor && sameText) return true;
        return false;
      });
      if (duplicate) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 409,
            error: 'You have already submitted a review for this product.',
          },
        };
      }

      // Genuine verified purchase check
      let verifiedPurchase = false;
      const normPhone = input.customerPhone ? normalizeBangladeshPhone(input.customerPhone) : '';
      const eligibleOrders = state.orders.filter(
        (o) =>
          o.status !== 'Cancelled' &&
          o.status !== 'Refunded' &&
          o.items.some((item) => item.productId === productId)
      );

      if (input.orderId && input.orderId.trim()) {
        const targetOrder = eligibleOrders.find(
          (o) => o.id.toLowerCase() === input.orderId!.trim().toLowerCase()
        );
        if (targetOrder) {
          if (!normPhone || normalizeBangladeshPhone(targetOrder.customer.phone) === normPhone) {
            verifiedPurchase = true;
          }
        }
      } else if (input.customerId || normPhone) {
        verifiedPurchase = eligibleOrders.some(
          (o) =>
            (input.customerId && o.customerId === input.customerId) ||
            (normPhone && normalizeBangladeshPhone(o.customer.phone) === normPhone)
        );
      }

      const sanitizedImages = Array.isArray(input.images)
        ? input.images.map((u) => u.trim()).filter(Boolean).slice(0, 4)
        : undefined;

      const created: ProductReview = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId,
        customerId: input.customerId?.trim() || undefined,
        authorName: cleanName,
        location: input.location?.trim() || undefined,
        rating: Math.max(1, Math.min(5, Math.round(input.rating))),
        title: input.title?.trim() || undefined,
        comment: cleanComment,
        skinType: input.skinType?.trim() || undefined,
        images: sanitizedImages && sanitizedImages.length > 0 ? sanitizedImages : undefined,
        verifiedPurchase,
        featuredOnHome: false,
        active: true,
        createdAt: new Date().toISOString(),
      };

      reviewRateMap.set(clientKey, [...recentTimestamps, nowMs]);
      state.reviews = [created, ...(state.reviews ?? [])];
      return { commit: true, result: { ok: true, review: created } };
    });
  };

  const moderateReview = async (
    reviewId: string,
    patch: { active?: boolean; featuredOnHome?: boolean },
    actor?: AdminActor
  ): Promise<{ ok: true; review: ProductReview } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; review: ProductReview } | { ok: false; status: number; error: string }
    >((state) => {
      const existing = (state.reviews ?? []).find((r) => r.id === reviewId);
      if (!existing) {
        return { commit: false, result: { ok: false, status: 404, error: 'Review not found.' } };
      }
      const updated: ProductReview = {
        ...existing,
        active: typeof patch.active === 'boolean' ? patch.active : existing.active,
        featuredOnHome:
          typeof patch.featuredOnHome === 'boolean'
            ? patch.featuredOnHome
            : existing.featuredOnHome,
      };
      state.reviews = (state.reviews ?? []).map((r) => (r.id === reviewId ? updated : r));
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'reviews',
        action: 'REVIEW_MODERATED',
        entityType: 'product_review',
        entityId: reviewId,
        summary: `Moderated review by ${existing.authorName} (visible=${updated.active}, featured=${Boolean(updated.featuredOnHome)}).`,
      });
      return { commit: true, result: { ok: true, review: updated } };
    });
  };

  const deleteReview = async (reviewId: string, actor?: AdminActor): Promise<boolean> => {
    return repo.transact<boolean>((state) => {
      const existing = state.reviews ?? [];
      const target = existing.find((r) => r.id === reviewId);
      const next = existing.filter((r) => r.id !== reviewId);
      if (next.length === existing.length) {
        return { commit: false, result: false };
      }
      state.reviews = next;
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'reviews',
        action: 'REVIEW_DELETED',
        entityType: 'product_review',
        entityId: reviewId,
        summary: `Removed review by ${target?.authorName ?? reviewId}.`,
      });
      return { commit: true, result: true };
    });
  };

  const getCustomerPublicById = (customerId: string): CustomerAccount | null => {
    const state = repo.read();
    const customer = state.customers.find((c) => c.id === customerId);
    if (!customer) return null;
    if (customer.accountStatus && customer.accountStatus !== 'active') return null;
    return sanitizeCustomerForClient(customer);
  };

  const customerRequiresAuthToken = (customerId: string): boolean => {
    const state = repo.read();
    const customer = state.customers.find((c) => c.id === customerId);
    return Boolean(customer?.passwordHash);
  };

  const signInCustomer = (
    phone: string,
    password?: string
  ):
    | { ok: true; customer: CustomerAccount }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const norm = normalizeBangladeshPhone(phone);
    const customer = state.customers.find(
      (c) => normalizeBangladeshPhone(c.phone) === norm
    );
    if (!customer) {
      return { ok: false, status: 404, error: 'No account found for that mobile number.' };
    }
    const status = customer.accountStatus ?? 'active';
    if (status === 'suspended') {
      return {
        ok: false,
        status: 403,
        error: 'This customer account is currently suspended. Contact Juniha Care support.',
      };
    }
    if (status === 'deactivated') {
      return {
        ok: false,
        status: 403,
        error: 'This customer account has been deactivated.',
      };
    }
    if (customer.passwordHash) {
      if (!password || !verifyPasscodeHash(password, customer.passwordHash)) {
        return {
          ok: false,
          status: 401,
          error: 'Incorrect password for this customer account.',
        };
      }
    }
    return { ok: true, customer: sanitizeCustomerForClient(customer) };
  };

  const registerCustomer = async (input: {
    fullName: string;
    phone: string;
    email?: string;
    password?: string;
    savedZone: CustomerAccount['savedZone'];
    savedDistrict?: string;
    savedArea: string;
    savedAddress: string;
  }): Promise<
    { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
    >((state) => {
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
        if (existing.accountStatus && existing.accountStatus !== 'active') {
          return {
            commit: false,
            result: {
              ok: false,
              status: 403,
              error: 'This phone number belongs to a restricted account.',
            },
          };
        }
        if (existing.passwordHash) {
          if (!input.password || !verifyPasscodeHash(input.password, existing.passwordHash)) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 409,
                error: 'An account with this mobile number already exists. Please sign in or reset your password.',
              },
            };
          }
        }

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
        const settingPasswordNow = !existing.passwordHash && Boolean(input.password);
        const updated: CustomerServerRecord = {
          ...existing,
          fullName: input.fullName.trim(),
          email: input.email?.trim() || existing.email,
          passwordHash: existing.passwordHash
            ? existing.passwordHash
            : input.password
            ? hashPasscode(input.password)
            : undefined,
          passwordChangedAt: settingPasswordNow
            ? new Date().toISOString()
            : existing.passwordChangedAt,
          savedZone: input.savedZone,
          savedDistrict: cleanDistrict,
          savedArea: input.savedArea.trim(),
          savedAddress: input.savedAddress.trim(),
          addresses: nextAddrs,
          accountStatus: existing.accountStatus ?? 'active',
        };
        state.customers = state.customers.map((c) => (c.id === existing.id ? updated : c));
        return { commit: true, result: { ok: true, customer: sanitizeCustomerForClient(updated) } };
      }

      const nowIso = new Date().toISOString();
      const created: CustomerServerRecord = {
        id: `cust-${Date.now()}`,
        fullName: input.fullName.trim(),
        phone: norm,
        email: input.email?.trim() || undefined,
        passwordHash: input.password ? hashPasscode(input.password) : undefined,
        passwordChangedAt: input.password ? nowIso : undefined,
        savedZone: input.savedZone,
        savedDistrict: cleanDistrict,
        savedArea: input.savedArea.trim(),
        savedAddress: input.savedAddress.trim(),
        addresses: [buildDefaultEntry()],
        accountStatus: 'active',
        createdAt: nowIso,
      };
      state.customers = [created, ...state.customers];
      return { commit: true, result: { ok: true, customer: sanitizeCustomerForClient(created) } };
    });
  };

  const updateCustomerProfile = async (
    customerId: string,
    input: {
      customerPhone?: string;
      fullName: string;
      email?: string;
      phone?: string;
      currentPassword?: string;
      newPassword?: string;
    }
  ): Promise<
    | { ok: true; customer: CustomerAccount; passwordUpdated: boolean }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; customer: CustomerAccount; passwordUpdated: boolean }
      | { ok: false; status: number; error: string }
    >((state) => {
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Customer account not found.' },
        };
      }
      if (
        input.customerPhone &&
        normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(input.customerPhone)
      ) {
        return {
          commit: false,
          result: { ok: false, status: 403, error: 'Customer verification failed for this account.' },
        };
      }

      let nextPhone = customer.phone;
      if (input.phone) {
        const candidate = normalizeBangladeshPhone(input.phone);
        const conflict = state.customers.find(
          (c) => c.id !== customerId && normalizeBangladeshPhone(c.phone) === candidate
        );
        if (conflict) {
          return {
            commit: false,
            result: {
              ok: false,
              status: 409,
              error: 'Another account already uses this mobile number.',
            },
          };
        }
        nextPhone = candidate;
      }

      let nextPasswordHash = customer.passwordHash;
      let nextPasswordChangedAt = customer.passwordChangedAt;
      let passwordUpdated = false;
      if (input.newPassword) {
        if (customer.passwordHash) {
          if (
            !input.currentPassword ||
            !verifyPasscodeHash(input.currentPassword, customer.passwordHash)
          ) {
            return {
              commit: false,
              result: {
                ok: false,
                status: 401,
                error: 'Current password is incorrect.',
              },
            };
          }
        }
        nextPasswordHash = hashPasscode(input.newPassword);
        nextPasswordChangedAt = new Date().toISOString();
        passwordUpdated = true;
      }

      const updated: CustomerServerRecord = {
        ...customer,
        fullName: input.fullName.trim(),
        email: input.email?.trim() || undefined,
        phone: nextPhone,
        passwordHash: nextPasswordHash,
        passwordChangedAt: nextPasswordChangedAt,
      };

      state.customers = state.customers.map((c) => (c.id === customerId ? updated : c));
      return {
        commit: true,
        result: {
          ok: true,
          customer: sanitizeCustomerForClient(updated),
          passwordUpdated,
        },
      };
    });
  };

  const requestCustomerPasswordReset = async (
    phone: string
  ): Promise<
    | { ok: true; message: string; resetCodePreview?: string }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; message: string; resetCodePreview?: string }
      | { ok: false; status: number; error: string }
    >((state) => {
      const norm = normalizeBangladeshPhone(phone);
      const customer = state.customers.find(
        (c) => normalizeBangladeshPhone(c.phone) === norm
      );
      if (!customer) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'No customer account found for this phone number.' },
        };
      }
      if (customer.accountStatus && customer.accountStatus !== 'active') {
        return {
          commit: false,
          result: {
            ok: false,
            status: 403,
            error: 'Restricted accounts cannot reset password online.',
          },
        };
      }

      const code = String(crypto.randomInt(100000, 999999));
      const resetSalt = crypto.randomBytes(16).toString('hex');
      const codeHash = crypto
        .createHash('sha256')
        .update(`${resetSalt}:${code}`)
        .digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const updated: CustomerServerRecord = {
        ...customer,
        resetCodeHash: codeHash,
        resetSalt,
        resetExpiresAt: expiresAt,
        resetAttempts: 0,
      };
      state.customers = state.customers.map((c) => (c.id === customer.id ? updated : c));

      return {
        commit: true,
        result: {
          ok: true,
          message: 'A 6-digit password reset code has been generated (valid for 15 minutes).',
          resetCodePreview: process.env.NODE_ENV === 'production' ? undefined : code,
        },
      };
    });
  };

  const confirmCustomerPasswordReset = async (
    phone: string,
    code: string,
    newPassword: string
  ): Promise<{ ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
    >((state) => {
      const norm = normalizeBangladeshPhone(phone);
      const customer = state.customers.find(
        (c) => normalizeBangladeshPhone(c.phone) === norm
      );
      if (!customer || !customer.resetCodeHash || !customer.resetExpiresAt) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'No active password reset request found for this mobile number.',
          },
        };
      }
      if (Date.parse(customer.resetExpiresAt) < Date.now()) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 400,
            error: 'Verification code has expired. Please request a new code.',
          },
        };
      }

      const attempts = customer.resetAttempts ?? 0;
      if (attempts >= 5) {
        return {
          commit: false,
          result: {
            ok: false,
            status: 429,
            error: 'Too many failed verification attempts. Please request a new reset code.',
          },
        };
      }

      const material = customer.resetSalt
        ? `${customer.resetSalt}:${code.trim()}`
        : code.trim();
      const providedHash = crypto.createHash('sha256').update(material).digest('hex');
      const a = Buffer.from(providedHash, 'utf8');
      const b = Buffer.from(customer.resetCodeHash, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        const nextAttempts = attempts + 1;
        const lockedOut = nextAttempts >= 5;
        const failedRecord: CustomerServerRecord = {
          ...customer,
          resetAttempts: nextAttempts,
          resetCodeHash: lockedOut ? undefined : customer.resetCodeHash,
          resetSalt: lockedOut ? undefined : customer.resetSalt,
          resetExpiresAt: lockedOut ? undefined : customer.resetExpiresAt,
        };
        state.customers = state.customers.map((c) => (c.id === customer.id ? failedRecord : c));
        return {
          commit: true,
          result: lockedOut
            ? {
                ok: false,
                status: 429,
                error: 'Too many failed verification attempts. Please request a new reset code.',
              }
            : { ok: false, status: 401, error: 'Invalid verification code.' },
        };
      }

      const updated: CustomerServerRecord = {
        ...customer,
        passwordHash: hashPasscode(newPassword),
        passwordChangedAt: new Date().toISOString(),
        resetCodeHash: undefined,
        resetSalt: undefined,
        resetExpiresAt: undefined,
        resetAttempts: undefined,
      };
      state.customers = state.customers.map((c) => (c.id === customer.id ? updated : c));
      return { commit: true, result: { ok: true, customer: sanitizeCustomerForClient(updated) } };
    });
  };

  const updateCustomerAccountStatus = async (
    customerId: string,
    accountStatus: CustomerAccountStatus,
    actor?: AdminActor
  ): Promise<{ ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
    >((state) => {
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Customer account not found.' },
        };
      }
      const updated: CustomerServerRecord = {
        ...customer,
        accountStatus,
      };
      state.customers = state.customers.map((c) => (c.id === customerId ? updated : c));
      appendAuditLogInState(state, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'customers',
        action: 'CUSTOMER_STATUS_UPDATED',
        entityType: 'customer_account',
        entityId: customerId,
        summary: `Set account status for ${customer.fullName} (${customer.phone}) to "${accountStatus}".`,
      });
      return { commit: true, result: { ok: true, customer: sanitizeCustomerForClient(updated) } };
    });
  };

  const upsertCustomerAddress = async (
    customerId: string,
    customerPhone: string | undefined,
    addressInput: Omit<SavedCustomerAddress, 'id'> & { id?: string }
  ): Promise<{ ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
    >((state) => {
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Customer account not found.' },
        };
      }
      if (
        customerPhone &&
        normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(customerPhone)
      ) {
        return {
          commit: false,
          result: { ok: false, status: 403, error: 'Customer verification failed for this account.' },
        };
      }

      const currentAddresses = Array.isArray(customer.addresses) ? customer.addresses : [];
      const addrId =
        addressInput.id?.trim() || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
      const updatedCustomer: CustomerServerRecord = {
        ...customer,
        savedZone: defaultEntry?.deliveryZone ?? customer.savedZone,
        savedDistrict: defaultEntry?.district ?? customer.savedDistrict,
        savedArea: defaultEntry?.areaOrUpazila ?? customer.savedArea,
        savedAddress: defaultEntry?.streetAddress ?? customer.savedAddress,
        addresses: updatedList,
      };

      state.customers = state.customers.map((c) => (c.id === customerId ? updatedCustomer : c));
      return {
        commit: true,
        result: { ok: true, customer: sanitizeCustomerForClient(updatedCustomer) },
      };
    });
  };

  const deleteCustomerAddress = async (
    customerId: string,
    customerPhone: string | undefined,
    addressId: string
  ): Promise<{ ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; customer: CustomerAccount } | { ok: false; status: number; error: string }
    >((state) => {
      const customer = state.customers.find((c) => c.id === customerId);
      if (!customer) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Customer account not found.' },
        };
      }
      if (
        customerPhone &&
        normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(customerPhone)
      ) {
        return {
          commit: false,
          result: { ok: false, status: 403, error: 'Customer verification failed for this account.' },
        };
      }

      const currentAddresses = Array.isArray(customer.addresses) ? customer.addresses : [];
      const remaining = currentAddresses.filter((a) => a.id !== addressId);
      if (remaining.length === currentAddresses.length) {
        return {
          commit: false,
          result: { ok: false, status: 404, error: 'Saved address not found.' },
        };
      }

      const normalizedRemaining =
        remaining.length > 0 && !remaining.some((a) => a.isDefault)
          ? remaining.map((a, idx) => ({ ...a, isDefault: idx === 0 }))
          : remaining;
      const defaultEntry = normalizedRemaining.find((a) => a.isDefault) ?? normalizedRemaining[0];

      const updatedCustomer: CustomerServerRecord = {
        ...customer,
        savedZone: defaultEntry?.deliveryZone ?? customer.savedZone,
        savedDistrict: defaultEntry?.district ?? customer.savedDistrict,
        savedArea: defaultEntry?.areaOrUpazila ?? customer.savedArea,
        savedAddress: defaultEntry?.streetAddress ?? customer.savedAddress,
        addresses: normalizedRemaining,
      };

      state.customers = state.customers.map((c) => (c.id === customerId ? updatedCustomer : c));
      return {
        commit: true,
        result: { ok: true, customer: sanitizeCustomerForClient(updatedCustomer) },
      };
    });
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
    getCacheVersion,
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
    getCustomerPublicById,
    customerRequiresAuthToken,
    signInCustomer,
    registerCustomer,
    updateCustomerProfile,
    requestCustomerPasswordReset,
    confirmCustomerPasswordReset,
    updateCustomerAccountStatus,
    upsertCustomerAddress,
    deleteCustomerAddress,
    getOrdersForCustomer,
  };
}
