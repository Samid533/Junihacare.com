import fs from 'node:fs';
import path from 'node:path';
import { INITIAL_SNAPSHOT } from '../../data/seedCatalog.ts';
import type {
  AdminPermissionKey,
  AdminRole,
  AdminUserPublic,
  AuditLogEntry,
  CustomerAccount,
  StoreSnapshot,
} from '../../types/store.ts';
import { DEFAULT_DELIVERY_ZONES } from '../../utils/deliveryHelpers.ts';
import {
  buildSeedInventoryData,
  listProductSkus,
} from '../../utils/inventoryHelpers.ts';
import {
  productMatchesSkinConcern,
  productMatchesSkinType,
} from '../../utils/skinTaxonomyHelpers.ts';
import { normalizePaymentSettings } from '../../utils/paymentHelpers.ts';
import { resolveRolePermissionsMap } from '../../utils/rbacHelpers.ts';

export interface CustomerServerRecord extends CustomerAccount {
  passwordHash?: string;
  passwordChangedAt?: string;
  resetCodeHash?: string;
  resetSalt?: string;
  resetExpiresAt?: string;
  resetAttempts?: number;
}

export interface AdminServerUser extends AdminUserPublic {
  passwordHash: string;
  passwordChangedAt?: string;
}

export interface ServerStoreState extends Omit<StoreSnapshot, 'customers'> {
  customers: CustomerServerRecord[];
  adminPasswordHash?: string;
  adminUsers?: AdminServerUser[];
  rolePermissions?: Partial<Record<AdminRole, AdminPermissionKey[]>>;
  auditLogs?: AuditLogEntry[];
}

export interface TransactionOutcome<T> {
  commit: boolean;
  result: T;
}

export interface IServerStoreRepository {
  read(): ServerStoreState;
  write(next: ServerStoreState): void;
  reset(): ServerStoreState;
  getVersion?(): number;
  transact<T>(work: (draft: ServerStoreState) => TransactionOutcome<T>): Promise<T>;
}

function cloneInitialState(): ServerStoreState {
  const cloned = JSON.parse(JSON.stringify(INITIAL_SNAPSHOT)) as ServerStoreState;
  // Never store plaintext default passcodes in server persistence
  cloned.settings.adminPasscode = '';
  return cloned;
}

function ensureInventoryArrays(state: ServerStoreState): ServerStoreState {
  const existingBatches = Array.isArray(state.inventoryBatches)
    ? state.inventoryBatches
    : [];
  const existingPurchases = Array.isArray(state.purchaseEntries)
    ? state.purchaseEntries
    : [];
  const existingMovements = Array.isArray(state.stockMovements)
    ? state.stockMovements
    : [];
  const existingReturns = Array.isArray(state.returnRecords)
    ? state.returnRecords
    : [];

  if (existingBatches.length === 0) {
    const generated = buildSeedInventoryData(state.products);
    return {
      ...state,
      inventoryBatches: generated.inventoryBatches,
      purchaseEntries:
        existingPurchases.length > 0 ? existingPurchases : generated.purchaseEntries,
      stockMovements:
        existingMovements.length > 0 ? existingMovements : generated.stockMovements,
      returnRecords: existingReturns,
    };
  }

  // Backfill any newly discovered SKU that lacks batch records
  const batchSkuKeys = new Set(existingBatches.map((b) => `${b.productId}::${b.variantId}`));
  const skus = listProductSkus(state.products, state.settings);
  const appendedBatches = [...existingBatches];
  const appendedMovements = [...existingMovements];
  const nowIso = new Date().toISOString();

  for (const skuDesc of skus) {
    const key = `${skuDesc.productId}::${skuDesc.variantId}`;
    if (!batchSkuKeys.has(key) && skuDesc.stock > 0) {
      const batchId = `batch-backfill-${skuDesc.productId}-${skuDesc.variantId}`;
      const batchNumber = `JC-OPEN-${skuDesc.sku.replace(/[^A-Z0-9]/gi, '').slice(-6)}`;
      appendedBatches.push({
        id: batchId,
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        batchNumber,
        purchaseDate: nowIso.slice(0, 10),
        unitCostBdt: skuDesc.costPriceBdt,
        initialQty: skuDesc.stock,
        remainingQty: skuDesc.stock,
        status: 'active',
        notes: 'Migrated opening batch balance.',
        createdAt: nowIso,
      });
      appendedMovements.push({
        id: `mov-backfill-${skuDesc.productId}-${skuDesc.variantId}`,
        createdAt: nowIso,
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        productName: skuDesc.productName,
        variantLabel: skuDesc.variantLabel,
        type: 'opening_balance',
        quantityDelta: skuDesc.stock,
        previousStock: 0,
        newStock: skuDesc.stock,
        batchId,
        batchNumber,
        referenceType: 'system',
        reason: 'Migrated opening SKU balance into batch ledger.',
        actor: 'System Migration',
      });
    }
  }

  return {
    ...state,
    inventoryBatches: appendedBatches,
    purchaseEntries: existingPurchases,
    stockMovements: appendedMovements,
    returnRecords: existingReturns,
  };
}

export class FileStoreRepository implements IServerStoreRepository {
  private readonly filePath: string;
  private memoryCache: ServerStoreState | null = null;
  private version = 1;
  private txMutex: Promise<void> = Promise.resolve();

  constructor(filePath = path.resolve(process.cwd(), '.data', 'store.json')) {
    this.filePath = filePath;
  }

  getVersion(): number {
    return this.version;
  }

  async transact<T>(work: (draft: ServerStoreState) => TransactionOutcome<T>): Promise<T> {
    let release!: () => void;
    const prev = this.txMutex;
    this.txMutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      const current = this.read();
      const draft = JSON.parse(JSON.stringify(current)) as ServerStoreState;
      const outcome = work(draft);
      if (outcome.commit) {
        this.write(draft);
      }
      return outcome.result;
    } finally {
      release();
    }
  }

  read(): ServerStoreState {
    if (this.memoryCache) {
      return this.memoryCache;
    }
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ServerStoreState>;
        if (parsed && Array.isArray(parsed.products) && parsed.settings) {
          const initial = cloneInitialState();
          const rawCategories =
            Array.isArray(parsed.categories) && parsed.categories.length > 0
              ? parsed.categories
              : initial.categories;
          const normalizedCategories = rawCategories.map((cat, idx) => ({
            ...cat,
            slug:
              typeof cat.slug === 'string' && cat.slug.trim()
                ? cat.slug.trim().toLowerCase()
                : cat.name
                    .toLowerCase()
                    .trim()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '') || `category-${idx + 1}`,
            description: cat.description ?? '',
            parentId: cat.parentId ?? null,
          }));
          const catByName = new Map(
            normalizedCategories.map((c) => [c.name.toLowerCase(), c])
          );
          const rawBrands =
            Array.isArray(parsed.brands) && parsed.brands.length > 0
              ? parsed.brands
              : initial.brands;
          const normalizedBrands = rawBrands.map((brand, idx) => ({
            ...brand,
            slug:
              typeof brand.slug === 'string' && brand.slug.trim()
                ? brand.slug.trim().toLowerCase()
                : brand.name
                    .normalize('NFKD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/['’]/g, '')
                    .toLowerCase()
                    .trim()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '') || `brand-${idx + 1}`,
            nameBn: brand.nameBn ?? '',
            descriptionBn: brand.descriptionBn ?? '',
            sortOrder: typeof brand.sortOrder === 'number' ? brand.sortOrder : idx + 1,
            archived: Boolean(brand.archived),
            seoTitle: brand.seoTitle ?? '',
            seoDescription: brand.seoDescription ?? '',
          }));
          const rawSkinTypes =
            Array.isArray(parsed.skinTypes) && parsed.skinTypes.length > 0
              ? parsed.skinTypes
              : initial.skinTypes;
          const normalizedSkinTypes = rawSkinTypes.map((st, idx) => ({
            ...st,
            slug:
              typeof st.slug === 'string' && st.slug.trim()
                ? st.slug.trim().toLowerCase()
                : st.name
                    .toLowerCase()
                    .replace(/&/g, 'and')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '') || `skin-type-${idx + 1}`,
            nameBn: st.nameBn ?? '',
            description: st.description ?? '',
            sortOrder: typeof st.sortOrder === 'number' ? st.sortOrder : idx + 1,
            active: typeof st.active === 'boolean' ? st.active : true,
          }));
          const rawSkinConcerns =
            Array.isArray(parsed.skinConcerns) && parsed.skinConcerns.length > 0
              ? parsed.skinConcerns
              : initial.skinConcerns;
          const normalizedSkinConcerns = rawSkinConcerns.map((sc, idx) => ({
            ...sc,
            slug:
              typeof sc.slug === 'string' && sc.slug.trim()
                ? sc.slug.trim().toLowerCase()
                : sc.name
                    .toLowerCase()
                    .replace(/&/g, 'and')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '') || `skin-concern-${idx + 1}`,
            nameBn: sc.nameBn ?? '',
            description: sc.description ?? '',
            sortOrder: typeof sc.sortOrder === 'number' ? sc.sortOrder : idx + 1,
            active: typeof sc.active === 'boolean' ? sc.active : true,
          }));
          const brandByName = new Map(
            normalizedBrands.map((b) => [b.name.toLowerCase(), b])
          );
          const normalizedProducts = parsed.products.map((prod) => {
            const matchedCat =
              (prod.categoryId &&
                normalizedCategories.find((c) => c.id === prod.categoryId)) ||
              catByName.get(prod.category.toLowerCase());
            const primaryId = prod.categoryId ?? matchedCat?.id;
            const ids = Array.isArray(prod.categoryIds)
              ? prod.categoryIds
              : primaryId
              ? [primaryId]
              : [];
            const matchedBrand =
              (prod.brandId &&
                normalizedBrands.find((b) => b.id === prod.brandId)) ||
              brandByName.get(prod.brand.toLowerCase());
            const skinTypeIds =
              Array.isArray(prod.skinTypeIds) && prod.skinTypeIds.length > 0
                ? prod.skinTypeIds
                : normalizedSkinTypes
                    .filter((st) => productMatchesSkinType(prod, st))
                    .map((st) => st.id);
            const concernIds =
              Array.isArray(prod.concernIds) && prod.concernIds.length > 0
                ? prod.concernIds
                : normalizedSkinConcerns
                    .filter((sc) => productMatchesSkinConcern(prod, sc))
                    .map((sc) => sc.id);
            const resolvedStatus =
              prod.status ?? (prod.active ? 'active' : 'inactive');
            const firstVariant = prod.variants?.[0];
            const derivedRegularPrice =
              prod.regularPriceBdt ??
              (firstVariant
                ? firstVariant.regularPriceBdt ??
                  (firstVariant.compareAtBdt && firstVariant.compareAtBdt > firstVariant.priceBdt
                    ? firstVariant.compareAtBdt
                    : firstVariant.priceBdt)
                : 0);
            const derivedSalePrice =
              prod.salePriceBdt ??
              (firstVariant?.compareAtBdt && firstVariant.compareAtBdt > firstVariant.priceBdt
                ? firstVariant.priceBdt
                : firstVariant?.salePriceBdt);
            return {
              ...prod,
              sku: prod.sku ?? (firstVariant?.sku || prod.id.toUpperCase()),
              status: resolvedStatus,
              active: resolvedStatus === 'active',
              currency: prod.currency ?? 'BDT',
              regularPriceBdt: derivedRegularPrice,
              salePriceBdt: derivedSalePrice,
              hasVariants:
                typeof prod.hasVariants === 'boolean'
                  ? prod.hasVariants
                  : Array.isArray(prod.variants) && prod.variants.length > 0,
              images:
                Array.isArray(prod.images) && prod.images.length > 0
                  ? prod.images
                  : prod.imageUrl
                  ? [
                      {
                        id: `img-${prod.id}`,
                        url: prod.imageUrl,
                        altText: `${prod.brand} ${prod.name}`,
                        isMain: true,
                        sortOrder: 0,
                      },
                    ]
                  : undefined,
              categoryId: primaryId,
              categoryIds: ids,
              brandId: prod.brandId ?? matchedBrand?.id,
              skinTypeIds,
              concernIds,
            };
          });
          const normalizedHomepageSections = (() => {
            const incoming = Array.isArray(parsed.settings.homepageSections)
              ? parsed.settings.homepageSections
              : [];
            if (incoming.length === 0) return initial.settings.homepageSections;
            const mapped = incoming.map((sec) => ({
              ...sec,
              id: sec.id === 'story' ? ('why-choose' as const) : sec.id,
            }));
            const existingIds = new Set<string>(mapped.map((s) => s.id));
            // Preserve custom section sets while upgrading legacy 4-section schemas cleanly
            const hasLegacyMinimal =
              mapped.length <= 4 &&
              !existingIds.has('categories') &&
              !existingIds.has('brands');
            if (!hasLegacyMinimal) return mapped;
            const extras = initial.settings.homepageSections.filter(
              (def) => !existingIds.has(def.id)
            );
            return [...mapped, ...extras].map((sec, idx) => ({
              ...sec,
              sortOrder: idx + 1,
            }));
          })();

          this.memoryCache = ensureInventoryArrays({
            ...initial,
            ...parsed,
            categories: normalizedCategories,
            brands: normalizedBrands,
            skinTypes: normalizedSkinTypes,
            skinConcerns: normalizedSkinConcerns,
            products: normalizedProducts,
            reviews:
              Array.isArray(parsed.reviews) && parsed.reviews.length > 0
                ? parsed.reviews
                : initial.reviews,
            settings: {
              ...initial.settings,
              ...parsed.settings,
              homepageSections: normalizedHomepageSections,
              footerEnabled:
                typeof parsed.settings.footerEnabled === 'boolean'
                  ? parsed.settings.footerEnabled
                  : initial.settings.footerEnabled,
              defaultLowStockThreshold:
                typeof parsed.settings.defaultLowStockThreshold === 'number'
                  ? parsed.settings.defaultLowStockThreshold
                  : initial.settings.defaultLowStockThreshold ?? 5,
              navigationItems:
                Array.isArray(parsed.settings.navigationItems) &&
                parsed.settings.navigationItems.length > 0
                  ? parsed.settings.navigationItems
                  : initial.settings.navigationItems,
              wishlistEnabled:
                typeof parsed.settings.wishlistEnabled === 'boolean'
                  ? parsed.settings.wishlistEnabled
                  : initial.settings.wishlistEnabled,
              deliveryZones:
                Array.isArray(parsed.settings.deliveryZones) &&
                parsed.settings.deliveryZones.length > 0
                  ? parsed.settings.deliveryZones
                  : DEFAULT_DELIVERY_ZONES.map((z) => ({
                      ...z,
                      feeBdt:
                        z.id === 'inside-dhaka'
                          ? parsed.settings?.insideDhakaFeeBdt ?? z.feeBdt
                          : z.id === 'outside-dhaka'
                          ? parsed.settings?.outsideDhakaFeeBdt ?? z.feeBdt
                          : z.feeBdt,
                    })),
              adminPasscode: '',
              paymentSettings: normalizePaymentSettings(parsed.settings),
            },
            paymentTransactions: Array.isArray(parsed.paymentTransactions)
              ? parsed.paymentTransactions
              : [],
            processedWebhookKeys: Array.isArray(parsed.processedWebhookKeys)
              ? parsed.processedWebhookKeys
              : [],
            carts:
              parsed.carts && typeof parsed.carts === 'object' ? parsed.carts : {},
            adminUsers: Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [],
            rolePermissions: resolveRolePermissionsMap(parsed.rolePermissions),
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          });
          return this.memoryCache;
        }
      }
    } catch {
      // Fall back to seeded state if file is unreadable or corrupt
    }

    const seeded = cloneInitialState();
    this.write(seeded);
    return seeded;
  }

  write(next: ServerStoreState): void {
    const sanitized: ServerStoreState = {
      ...next,
      settings: {
        ...next.settings,
        adminPasscode: '',
      },
    };
    this.memoryCache = sanitized;
    this.version += 1;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(sanitized, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Keep running in memory if filesystem is read-only
    }
  }

  reset(): ServerStoreState {
    const existingHash = this.read().adminPasswordHash;
    const fresh = cloneInitialState();
    if (existingHash) {
      fresh.adminPasswordHash = existingHash;
    }
    this.write(fresh);
    return fresh;
  }
}

export class MemoryStoreRepository implements IServerStoreRepository {
  private state: ServerStoreState;
  private version = 1;
  private txMutex: Promise<void> = Promise.resolve();

  constructor(seed?: ServerStoreState) {
    this.state = ensureInventoryArrays(
      seed ? (JSON.parse(JSON.stringify(seed)) as ServerStoreState) : cloneInitialState()
    );
  }

  getVersion(): number {
    return this.version;
  }

  read(): ServerStoreState {
    return this.state;
  }

  write(next: ServerStoreState): void {
    this.state = next;
    this.version += 1;
  }

  reset(): ServerStoreState {
    const existingHash = this.state.adminPasswordHash;
    this.state = cloneInitialState();
    if (existingHash) {
      this.state.adminPasswordHash = existingHash;
    }
    this.version += 1;
    return this.state;
  }

  async transact<T>(work: (draft: ServerStoreState) => TransactionOutcome<T>): Promise<T> {
    let release!: () => void;
    const prev = this.txMutex;
    this.txMutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      const draft = JSON.parse(JSON.stringify(this.state)) as ServerStoreState;
      const outcome = work(draft);
      if (outcome.commit) {
        this.write(draft);
      }
      return outcome.result;
    } finally {
      release();
    }
  }
}
