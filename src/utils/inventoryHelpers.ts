import type {
  InventoryBatch,
  Product,
  ProductVariant,
  PurchaseStockEntry,
  StockMovement,
  StoreSettings,
} from '../types/store.ts';
import { DEFAULT_VARIANT_ID, productUsesVariants } from './productHelpers.ts';

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

export type StockHealthStatus = 'out_of_stock' | 'low_stock' | 'in_stock';

export function resolveLowStockThreshold(
  product?: Pick<Product, 'lowStockThreshold'> | null,
  variant?: Pick<ProductVariant, 'lowStockThreshold'> | null,
  settings?: Pick<StoreSettings, 'defaultLowStockThreshold'> | null
): number {
  if (typeof variant?.lowStockThreshold === 'number' && variant.lowStockThreshold >= 0) {
    return variant.lowStockThreshold;
  }
  if (typeof product?.lowStockThreshold === 'number' && product.lowStockThreshold >= 0) {
    return product.lowStockThreshold;
  }
  if (
    typeof settings?.defaultLowStockThreshold === 'number' &&
    settings.defaultLowStockThreshold >= 0
  ) {
    return settings.defaultLowStockThreshold;
  }
  return DEFAULT_LOW_STOCK_THRESHOLD;
}

export function getStockHealthStatus(
  stock: number,
  threshold: number = DEFAULT_LOW_STOCK_THRESHOLD
): StockHealthStatus {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= Math.max(0, threshold)) return 'low_stock';
  return 'in_stock';
}

export function parseExpiryEndMs(expiryDate?: string): number | null {
  if (!expiryDate || !expiryDate.trim()) return null;
  const trimmed = expiryDate.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export function isBatchExpired(
  batch: Pick<InventoryBatch, 'expiryDate' | 'status'>,
  now: Date = new Date()
): boolean {
  if (batch.status === 'expired') return true;
  const expiryMs = parseExpiryEndMs(batch.expiryDate);
  if (expiryMs === null) return false;
  return expiryMs < now.getTime();
}

export function isBatchSellable(
  batch: Pick<InventoryBatch, 'expiryDate' | 'status' | 'remainingQty'>,
  now: Date = new Date()
): boolean {
  if (batch.remainingQty <= 0) return false;
  if (batch.status === 'quarantined' || batch.status === 'expired') return false;
  return !isBatchExpired(batch, now);
}

/**
 * FEFO (First Expiry, First Out):
 * 1. Batches with an expiryDate come before batches without an expiryDate.
 * 2. Earlier expiryDate comes first.
 * 3. Tie-breakers: earlier purchaseDate, then createdAt, then id.
 */
export function sortBatchesFEFO(batches: InventoryBatch[]): InventoryBatch[] {
  return [...batches].sort((a, b) => {
    const aExp = parseExpiryEndMs(a.expiryDate);
    const bExp = parseExpiryEndMs(b.expiryDate);
    if (aExp !== null && bExp !== null && aExp !== bExp) {
      return aExp - bExp;
    }
    if (aExp !== null && bExp === null) return -1;
    if (aExp === null && bExp !== null) return 1;

    const aPur = Date.parse(a.purchaseDate) || 0;
    const bPur = Date.parse(b.purchaseDate) || 0;
    if (aPur !== bPur) return aPur - bPur;

    const aCre = Date.parse(a.createdAt) || 0;
    const bCre = Date.parse(b.createdAt) || 0;
    if (aCre !== bCre) return aCre - bCre;

    return a.id.localeCompare(b.id);
  });
}

export function computeSellableStockForSku(
  batches: InventoryBatch[],
  productId: string,
  variantId: string,
  now: Date = new Date()
): number {
  return batches
    .filter(
      (b) =>
        b.productId === productId &&
        b.variantId === variantId &&
        isBatchSellable(b, now)
    )
    .reduce((sum, b) => sum + Math.max(0, b.remainingQty), 0);
}

export function getExpiringBatches(
  batches: InventoryBatch[],
  withinDays = 90,
  now: Date = new Date()
): { batch: InventoryBatch; daysRemaining: number; expired: boolean }[] {
  const cutoffMs = now.getTime() + withinDays * 24 * 60 * 60 * 1000;
  const list: { batch: InventoryBatch; daysRemaining: number; expired: boolean }[] = [];

  for (const batch of batches) {
    if (batch.remainingQty <= 0) continue;
    const expiryMs = parseExpiryEndMs(batch.expiryDate);
    if (expiryMs === null) continue;
    if (expiryMs <= cutoffMs) {
      const daysRemaining = Math.ceil((expiryMs - now.getTime()) / (24 * 60 * 60 * 1000));
      list.push({
        batch,
        daysRemaining,
        expired: expiryMs < now.getTime() || batch.status === 'expired',
      });
    }
  }

  return list.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export interface SkuDescriptor {
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  stock: number;
  lowStockThreshold: number;
  costPriceBdt?: number;
}

export function listProductSkus(
  products: Product[],
  settings?: Pick<StoreSettings, 'defaultLowStockThreshold'>
): SkuDescriptor[] {
  const descriptors: SkuDescriptor[] = [];
  for (const product of products) {
    if (productUsesVariants(product)) {
      for (const variant of product.variants) {
        descriptors.push({
          productId: product.id,
          variantId: variant.id,
          sku: variant.sku || product.sku || product.id.toUpperCase(),
          productName: product.name,
          variantLabel: variant.label,
          stock: Math.max(0, variant.stock),
          lowStockThreshold: resolveLowStockThreshold(product, variant, settings),
          costPriceBdt: variant.costPriceBdt ?? product.costPriceBdt,
        });
      }
    } else {
      const stock =
        typeof product.stock === 'number'
          ? Math.max(0, product.stock)
          : Math.max(0, product.variants[0]?.stock ?? 0);
      descriptors.push({
        productId: product.id,
        variantId: DEFAULT_VARIANT_ID,
        sku: product.sku || product.id.toUpperCase(),
        productName: product.name,
        variantLabel: product.weightLabel?.trim() || 'Standard Single Unit',
        stock,
        lowStockThreshold: resolveLowStockThreshold(product, null, settings),
        costPriceBdt: product.costPriceBdt,
      });
    }
  }
  return descriptors;
}

/**
 * Generates deterministic initial cosmetic batches, purchase entries, and opening-balance
 * movements matching every SKU's initial seeded stock (including staggered expiry dates
 * on flagship products so FEFO issuing works immediately out of the box).
 */
export function buildSeedInventoryData(
  products: Product[],
  seedTimestamp = '2026-11-01T09:00:00.000Z'
): {
  inventoryBatches: InventoryBatch[];
  purchaseEntries: PurchaseStockEntry[];
  stockMovements: StockMovement[];
} {
  const inventoryBatches: InventoryBatch[] = [];
  const purchaseEntries: PurchaseStockEntry[] = [];
  const stockMovements: StockMovement[] = [];
  const skus = listProductSkus(products);

  skus.forEach((skuDesc, idx) => {
    const cleanCode = skuDesc.sku.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase();
    // Multi-batch FEFO showcase on COSRX Snail 96 Mucin 100ml (stock = 14 -> 4 early-exp + 10 later-exp)
    if (skuDesc.productId === 'prod-cosrx-snail-essence' && skuDesc.stock >= 6) {
      const firstQty = 4;
      const secondQty = skuDesc.stock - firstQty;

      const batch1: InventoryBatch = {
        id: 'batch-seed-cosrx-a',
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        batchNumber: 'CX-25A-EARLY',
        supplierRef: 'Seoul K-Beauty Direct #PO-2026-08',
        purchaseDate: '2026-08-15',
        expiryDate: '2027-04-30',
        unitCostBdt: skuDesc.costPriceBdt,
        initialQty: firstQty,
        remainingQty: firstQty,
        status: 'active',
        notes: 'Earlier-expiring lot prioritized under FEFO issuing.',
        createdAt: '2026-08-15T10:00:00.000Z',
      };
      const batch2: InventoryBatch = {
        id: 'batch-seed-cosrx-b',
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        batchNumber: 'CX-26B-FRESH',
        supplierRef: 'Seoul K-Beauty Direct #PO-2026-11',
        purchaseDate: '2026-11-02',
        expiryDate: '2028-09-30',
        unitCostBdt: skuDesc.costPriceBdt,
        initialQty: secondQty,
        remainingQty: secondQty,
        status: 'active',
        notes: 'Fresh air-freight lot.',
        createdAt: '2026-11-02T10:00:00.000Z',
      };

      inventoryBatches.push(batch1, batch2);

      purchaseEntries.push(
        {
          id: 'po-seed-cosrx-a',
          referenceCode: 'PO-2026-0801',
          productId: skuDesc.productId,
          variantId: skuDesc.variantId,
          sku: skuDesc.sku,
          productName: skuDesc.productName,
          variantLabel: skuDesc.variantLabel,
          batchId: batch1.id,
          batchNumber: batch1.batchNumber,
          supplierRef: batch1.supplierRef,
          quantity: firstQty,
          unitCostBdt: skuDesc.costPriceBdt,
          totalCostBdt:
            typeof skuDesc.costPriceBdt === 'number' ? skuDesc.costPriceBdt * firstQty : undefined,
          purchaseDate: batch1.purchaseDate,
          expiryDate: batch1.expiryDate,
          createdAt: batch1.createdAt,
          createdBy: 'System Seed',
        },
        {
          id: 'po-seed-cosrx-b',
          referenceCode: 'PO-2026-1102',
          productId: skuDesc.productId,
          variantId: skuDesc.variantId,
          sku: skuDesc.sku,
          productName: skuDesc.productName,
          variantLabel: skuDesc.variantLabel,
          batchId: batch2.id,
          batchNumber: batch2.batchNumber,
          supplierRef: batch2.supplierRef,
          quantity: secondQty,
          unitCostBdt: skuDesc.costPriceBdt,
          totalCostBdt:
            typeof skuDesc.costPriceBdt === 'number' ? skuDesc.costPriceBdt * secondQty : undefined,
          purchaseDate: batch2.purchaseDate,
          expiryDate: batch2.expiryDate,
          createdAt: batch2.createdAt,
          createdBy: 'System Seed',
        }
      );

      stockMovements.push(
        {
          id: 'mov-seed-cosrx-a',
          createdAt: batch1.createdAt,
          productId: skuDesc.productId,
          variantId: skuDesc.variantId,
          sku: skuDesc.sku,
          productName: skuDesc.productName,
          variantLabel: skuDesc.variantLabel,
          type: 'opening_balance',
          quantityDelta: firstQty,
          previousStock: 0,
          newStock: firstQty,
          batchId: batch1.id,
          batchNumber: batch1.batchNumber,
          referenceType: 'purchase',
          referenceId: 'po-seed-cosrx-a',
          reason: 'Opening verified batch stock (Lot CX-25A-EARLY)',
          actor: 'System Seed',
        },
        {
          id: 'mov-seed-cosrx-b',
          createdAt: batch2.createdAt,
          productId: skuDesc.productId,
          variantId: skuDesc.variantId,
          sku: skuDesc.sku,
          productName: skuDesc.productName,
          variantLabel: skuDesc.variantLabel,
          type: 'opening_balance',
          quantityDelta: secondQty,
          previousStock: firstQty,
          newStock: firstQty + secondQty,
          batchId: batch2.id,
          batchNumber: batch2.batchNumber,
          referenceType: 'purchase',
          referenceId: 'po-seed-cosrx-b',
          reason: 'Opening verified batch stock (Lot CX-26B-FRESH)',
          actor: 'System Seed',
        }
      );
      return;
    }

    const batchId = `batch-seed-${skuDesc.productId}-${skuDesc.variantId}`;
    const batchNumber = `JC26-${cleanCode}-${String(idx + 1).padStart(2, '0')}`;
    const expiryMonth = String(((idx % 9) + 3)).padStart(2, '0');
    const expiryYear = idx % 2 === 0 ? '2028' : '2027';
    const expiryDate = `${expiryYear}-${expiryMonth}-28`;

    const batch: InventoryBatch = {
      id: batchId,
      productId: skuDesc.productId,
      variantId: skuDesc.variantId,
      sku: skuDesc.sku,
      batchNumber,
      supplierRef: `Authorized Import Lot #PO-2026-${String(idx + 10).padStart(3, '0')}`,
      purchaseDate: '2026-10-20',
      expiryDate,
      unitCostBdt: skuDesc.costPriceBdt,
      initialQty: skuDesc.stock,
      remainingQty: skuDesc.stock,
      status: skuDesc.stock > 0 ? 'active' : 'depleted',
      notes: 'Initial climate-controlled Dhaka stock.',
      createdAt: seedTimestamp,
    };

    inventoryBatches.push(batch);

    if (skuDesc.stock > 0) {
      const poId = `po-seed-${skuDesc.productId}-${skuDesc.variantId}`;
      purchaseEntries.push({
        id: poId,
        referenceCode: `PO-2026-${String(idx + 100)}`,
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        productName: skuDesc.productName,
        variantLabel: skuDesc.variantLabel,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        supplierRef: batch.supplierRef,
        quantity: skuDesc.stock,
        unitCostBdt: skuDesc.costPriceBdt,
        totalCostBdt:
          typeof skuDesc.costPriceBdt === 'number'
            ? skuDesc.costPriceBdt * skuDesc.stock
            : undefined,
        purchaseDate: batch.purchaseDate,
        expiryDate: batch.expiryDate,
        createdAt: seedTimestamp,
        createdBy: 'System Seed',
      });

      stockMovements.push({
        id: `mov-seed-${skuDesc.productId}-${skuDesc.variantId}`,
        createdAt: seedTimestamp,
        productId: skuDesc.productId,
        variantId: skuDesc.variantId,
        sku: skuDesc.sku,
        productName: skuDesc.productName,
        variantLabel: skuDesc.variantLabel,
        type: 'opening_balance',
        quantityDelta: skuDesc.stock,
        previousStock: 0,
        newStock: skuDesc.stock,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        referenceType: 'purchase',
        referenceId: poId,
        reason: `Initial inventory opening balance (${batch.batchNumber})`,
        actor: 'System Seed',
      });
    }
  });

  return { inventoryBatches, purchaseEntries, stockMovements };
}
