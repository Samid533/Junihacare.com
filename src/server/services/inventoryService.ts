import type {
  BatchAllocation,
  InventoryBatch,
  Order,
  OrderReturnItem,
  OrderReturnRecord,
  Product,
  ProductVariant,
  PurchaseStockEntry,
  ReturnDisposition,
  StockMovement,
  StockMovementType,
} from '../../types/store.ts';
import {
  computeSellableStockForSku,
  getExpiringBatches,
  getStockHealthStatus,
  isBatchExpired,
  isBatchSellable,
  listProductSkus,
  resolveLowStockThreshold,
  sortBatchesFEFO,
  type StockHealthStatus,
} from '../../utils/inventoryHelpers.ts';
import {
  DEFAULT_VARIANT_ID,
  productUsesVariants,
} from '../../utils/productHelpers.ts';
import type {
  IServerStoreRepository,
  ServerStoreState,
} from '../repositories/storeRepository.ts';

export interface SkuTarget {
  product: Product;
  variant: ProductVariant | null;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  currentStock: number;
  lowStockThreshold: number;
}

export interface PurchaseStockCommand {
  productId: string;
  variantId: string;
  quantity: number;
  batchNumber: string;
  purchaseDate: string;
  expiryDate?: string;
  supplierRef?: string;
  unitCostBdt?: number;
  notes?: string;
  actor?: string;
}

export interface StockAdjustmentCommand {
  productId: string;
  variantId: string;
  delta: number;
  adjustmentType?: 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff';
  batchId?: string;
  reason: string;
  actor?: string;
}

export interface UpdateThresholdCommand {
  scope: 'global' | 'sku';
  threshold: number;
  productId?: string;
  variantId?: string;
}

export interface ProcessOrderReturnCommand {
  orderId: string;
  reason: string;
  notes?: string;
  items: {
    productId: string;
    variantId: string;
    quantity: number;
    disposition: ReturnDisposition;
    batchId?: string;
  }[];
  processedBy?: string;
}

export function ensureDraftInventoryArrays(draft: ServerStoreState): void {
  if (!Array.isArray(draft.inventoryBatches)) draft.inventoryBatches = [];
  if (!Array.isArray(draft.purchaseEntries)) draft.purchaseEntries = [];
  if (!Array.isArray(draft.stockMovements)) draft.stockMovements = [];
  if (!Array.isArray(draft.returnRecords)) draft.returnRecords = [];
}

export function resolveSkuTarget(
  draft: ServerStoreState,
  productId: string,
  variantId: string
): SkuTarget | null {
  const product = draft.products.find((p) => p.id === productId);
  if (!product) return null;

  if (productUsesVariants(product)) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) return null;
    return {
      product,
      variant,
      variantId: variant.id,
      sku: variant.sku || product.sku || product.id.toUpperCase(),
      productName: product.name,
      variantLabel: variant.label,
      currentStock: Math.max(0, variant.stock),
      lowStockThreshold: resolveLowStockThreshold(product, variant, draft.settings),
    };
  }

  if (
    variantId &&
    variantId !== DEFAULT_VARIANT_ID &&
    !product.variants.some((v) => v.id === variantId)
  ) {
    return null;
  }

  const currentStock =
    typeof product.stock === 'number'
      ? Math.max(0, product.stock)
      : Math.max(0, product.variants[0]?.stock ?? 0);

  return {
    product,
    variant: null,
    variantId: DEFAULT_VARIANT_ID,
    sku: product.sku || product.id.toUpperCase(),
    productName: product.name,
    variantLabel: product.weightLabel?.trim() || 'Standard Single Unit',
    currentStock,
    lowStockThreshold: resolveLowStockThreshold(product, null, draft.settings),
  };
}

export function setSkuStockQuantity(
  target: SkuTarget,
  nextStock: number
): void {
  const safeStock = Math.max(0, Math.round(nextStock));
  if (target.variant) {
    target.variant.stock = safeStock;
    target.product.stock = target.product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.stock),
      0
    );
  } else {
    target.product.stock = safeStock;
    if (target.product.variants[0]) {
      target.product.variants[0].stock = safeStock;
    }
  }
  target.currentStock = safeStock;
}

export function syncSkuStockFromBatches(
  draft: ServerStoreState,
  productId: string,
  variantId: string,
  now: Date = new Date()
): number {
  ensureDraftInventoryArrays(draft);
  const batches = draft.inventoryBatches!.filter(
    (b) => b.productId === productId && b.variantId === variantId
  );
  const target = resolveSkuTarget(draft, productId, variantId);
  if (!target) return 0;

  if (batches.length === 0) {
    return target.currentStock;
  }

  for (const batch of batches) {
    if (batch.status !== 'quarantined') {
      if (isBatchExpired(batch, now)) {
        batch.status = 'expired';
      } else if (batch.remainingQty <= 0) {
        batch.remainingQty = 0;
        batch.status = 'depleted';
      } else {
        batch.status = 'active';
      }
    }
  }

  const sellable = computeSellableStockForSku(
    draft.inventoryBatches!,
    productId,
    variantId,
    now
  );
  setSkuStockQuantity(target, sellable);
  return sellable;
}

function appendMovement(
  draft: ServerStoreState,
  movement: Omit<StockMovement, 'id'>
): StockMovement {
  ensureDraftInventoryArrays(draft);
  const record: StockMovement = {
    ...movement,
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  };
  draft.stockMovements!.unshift(record);
  return record;
}

/**
 * Deducts `quantity` units for `(productId, variantId)` inside an active transaction draft
 * following FEFO (First Expiry, First Out). Never permits negative stock or expired batch issuance.
 */
export function deductStockFEFOInDraft(
  draft: ServerStoreState,
  params: {
    productId: string;
    variantId: string;
    quantity: number;
    referenceType: 'order' | 'adjustment';
    referenceId: string;
    reason: string;
    actor: string;
    now?: Date;
  }
):
  | { ok: true; allocations: BatchAllocation[]; remainingSkuStock: number }
  | { ok: false; status: number; error: string } {
  ensureDraftInventoryArrays(draft);
  const now = params.now ?? new Date();
  const target = resolveSkuTarget(draft, params.productId, params.variantId);
  if (!target) {
    return { ok: false, status: 400, error: 'Selected product option is unavailable.' };
  }

  const skuBatches = draft.inventoryBatches!.filter(
    (b) => b.productId === target.product.id && b.variantId === target.variantId
  );

  // Synchronize expired status before checking sellable stock
  if (skuBatches.length > 0) {
    syncSkuStockFromBatches(draft, target.product.id, target.variantId, now);
  }

  const available = target.currentStock;
  if (available < params.quantity) {
    return {
      ok: false,
      status: 409,
      error:
        available === 0
          ? `${target.productName} (${target.variantLabel}) is currently out of stock.`
          : `Only ${available} left for ${target.productName} (${target.variantLabel}).`,
    };
  }

  const sellableSorted = sortBatchesFEFO(
    skuBatches.filter((b) => isBatchSellable(b, now))
  );

  const allocations: BatchAllocation[] = [];
  let remainingToDeduct = params.quantity;
  let runningStock = available;

  if (sellableSorted.length === 0) {
    // Fallback if SKU has stock without batch records (e.g. legacy custom test seed)
    const nextStock = Math.max(0, runningStock - params.quantity);
    setSkuStockQuantity(target, nextStock);
    appendMovement(draft, {
      createdAt: now.toISOString(),
      productId: target.product.id,
      variantId: target.variantId,
      sku: target.sku,
      productName: target.productName,
      variantLabel: target.variantLabel,
      type: params.referenceType === 'order' ? 'sale_deduction' : 'adjustment_out',
      quantityDelta: -params.quantity,
      previousStock: runningStock,
      newStock: nextStock,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      reason: params.reason,
      actor: params.actor,
    });
    return { ok: true, allocations, remainingSkuStock: nextStock };
  }

  for (const batch of sellableSorted) {
    if (remainingToDeduct <= 0) break;
    const take = Math.min(batch.remainingQty, remainingToDeduct);
    if (take <= 0) continue;

    batch.remainingQty -= take;
    if (batch.remainingQty <= 0) {
      batch.remainingQty = 0;
      batch.status = 'depleted';
    }

    const prev = runningStock;
    runningStock -= take;

    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      quantity: take,
      expiryDate: batch.expiryDate,
    });

    appendMovement(draft, {
      createdAt: now.toISOString(),
      productId: target.product.id,
      variantId: target.variantId,
      sku: target.sku,
      productName: target.productName,
      variantLabel: target.variantLabel,
      type: params.referenceType === 'order' ? 'sale_deduction' : 'adjustment_out',
      quantityDelta: -take,
      previousStock: prev,
      newStock: runningStock,
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      reason: params.reason,
      actor: params.actor,
    });

    remainingToDeduct -= take;
  }

  if (remainingToDeduct > 0) {
    return {
      ok: false,
      status: 409,
      error: `Insufficient non-expired batch stock for ${target.productName} (${target.variantLabel}).`,
    };
  }

  const finalStock = syncSkuStockFromBatches(
    draft,
    target.product.id,
    target.variantId,
    now
  );
  return { ok: true, allocations, remainingSkuStock: finalStock };
}

/**
 * Restores stock to exact batches recorded on an order when the order is cancelled.
 */
export function restoreCancelledOrderInDraft(
  draft: ServerStoreState,
  order: Order,
  actor = 'Admin',
  now: Date = new Date()
): void {
  ensureDraftInventoryArrays(draft);
  const nowIso = now.toISOString();

  for (const item of order.items) {
    const netQtyToRestore = Math.max(0, item.quantity - (item.returnedQuantity ?? 0));
    if (netQtyToRestore <= 0) continue;

    const target = resolveSkuTarget(draft, item.productId, item.variantId);
    if (!target) continue;

    const allocations = item.batchAllocations;
    if (Array.isArray(allocations) && allocations.length > 0) {
      let runningStock = target.currentStock;
      let remainingRestore = netQtyToRestore;

      for (const alloc of allocations) {
        if (remainingRestore <= 0) break;
        const restoreQty = Math.min(alloc.quantity, remainingRestore);
        const batch = draft.inventoryBatches!.find((b) => b.id === alloc.batchId);
        if (batch) {
          batch.remainingQty += restoreQty;
          if (batch.status !== 'quarantined' && !isBatchExpired(batch, now)) {
            batch.status = 'active';
          }
          const prev = runningStock;
          runningStock += restoreQty;
          appendMovement(draft, {
            createdAt: nowIso,
            productId: target.product.id,
            variantId: target.variantId,
            sku: target.sku,
            productName: target.productName,
            variantLabel: target.variantLabel,
            type: 'cancellation_restore',
            quantityDelta: restoreQty,
            previousStock: prev,
            newStock: runningStock,
            batchId: batch.id,
            batchNumber: batch.batchNumber,
            referenceType: 'order',
            referenceId: order.id,
            reason: `Order ${order.id} cancelled — restored to batch ${batch.batchNumber}`,
            actor,
          });
        }
        remainingRestore -= restoreQty;
      }

      syncSkuStockFromBatches(draft, target.product.id, target.variantId, now);
      continue;
    }

    // Legacy order without batchAllocations: restore into latest batch or create restoration batch
    const skuBatches = draft.inventoryBatches!.filter(
      (b) => b.productId === target.product.id && b.variantId === target.variantId
    );
    const prev = target.currentStock;
    const candidateBatch =
      skuBatches.find((b) => !isBatchExpired(b, now) && b.status !== 'quarantined') ??
      skuBatches[0];

    if (candidateBatch) {
      candidateBatch.remainingQty += netQtyToRestore;
      if (!isBatchExpired(candidateBatch, now) && candidateBatch.status !== 'quarantined') {
        candidateBatch.status = 'active';
      }
      syncSkuStockFromBatches(draft, target.product.id, target.variantId, now);
      appendMovement(draft, {
        createdAt: nowIso,
        productId: target.product.id,
        variantId: target.variantId,
        sku: target.sku,
        productName: target.productName,
        variantLabel: target.variantLabel,
        type: 'cancellation_restore',
        quantityDelta: netQtyToRestore,
        previousStock: prev,
        newStock: target.currentStock,
        batchId: candidateBatch.id,
        batchNumber: candidateBatch.batchNumber,
        referenceType: 'order',
        referenceId: order.id,
        reason: `Order ${order.id} cancelled — stock restored`,
        actor,
      });
    } else {
      setSkuStockQuantity(target, prev + netQtyToRestore);
      appendMovement(draft, {
        createdAt: nowIso,
        productId: target.product.id,
        variantId: target.variantId,
        sku: target.sku,
        productName: target.productName,
        variantLabel: target.variantLabel,
        type: 'cancellation_restore',
        quantityDelta: netQtyToRestore,
        previousStock: prev,
        newStock: target.currentStock,
        referenceType: 'order',
        referenceId: order.id,
        reason: `Order ${order.id} cancelled — stock restored`,
        actor,
      });
    }
  }
}

export function createInventoryService(repo: IServerStoreRepository) {
  const getInventoryDashboard = () => {
    const state = repo.read();
    const now = new Date();
    const batches = state.inventoryBatches ?? [];
    const purchaseEntries = state.purchaseEntries ?? [];
    const stockMovements = state.stockMovements ?? [];
    const returnRecords = state.returnRecords ?? [];
    const skus = listProductSkus(state.products, state.settings);

    const skuSummaries = skus.map((skuDesc) => {
      const skuBatches = sortBatchesFEFO(
        batches.filter(
          (b) => b.productId === skuDesc.productId && b.variantId === skuDesc.variantId
        )
      );
      const activeBatches = skuBatches.filter((b) => isBatchSellable(b, now));
      const nearestExpiryDate = activeBatches.find((b) => b.expiryDate)?.expiryDate;
      const healthStatus: StockHealthStatus = getStockHealthStatus(
        skuDesc.stock,
        skuDesc.lowStockThreshold
      );
      return {
        ...skuDesc,
        healthStatus,
        activeBatchCount: activeBatches.length,
        totalBatchCount: skuBatches.length,
        nearestExpiryDate,
      };
    });

    const lowStockSkus = skuSummaries.filter((s) => s.healthStatus === 'low_stock');
    const outOfStockSkus = skuSummaries.filter((s) => s.healthStatus === 'out_of_stock');
    const expiringAlerts = getExpiringBatches(batches, 120, now);

    const enrichedBatches = sortBatchesFEFO(batches).map((batch) => {
      const target = resolveSkuTarget(state, batch.productId, batch.variantId);
      return {
        ...batch,
        productName: target?.productName ?? batch.sku,
        variantLabel: target?.variantLabel ?? 'Standard Unit',
        isExpired: isBatchExpired(batch, now),
        isSellable: isBatchSellable(batch, now),
      };
    });

    return {
      defaultLowStockThreshold: state.settings.defaultLowStockThreshold ?? 5,
      summary: {
        totalSkus: skuSummaries.length,
        totalUnits: skuSummaries.reduce((sum, s) => sum + s.stock, 0),
        lowStockCount: lowStockSkus.length,
        outOfStockCount: outOfStockSkus.length,
        expiringBatchCount: expiringAlerts.length,
        activeBatchCount: enrichedBatches.filter((b) => b.isSellable).length,
      },
      skus: skuSummaries,
      alerts: {
        lowStock: lowStockSkus,
        outOfStock: outOfStockSkus,
        expiring: expiringAlerts,
      },
      batches: enrichedBatches,
      purchaseEntries,
      stockMovements,
      returnRecords,
    };
  };

  const recordPurchaseEntry = async (
    cmd: PurchaseStockCommand
  ): Promise<
    | {
        ok: true;
        entry: PurchaseStockEntry;
        batch: InventoryBatch;
        movement: StockMovement;
        skuStock: number;
      }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | {
          ok: true;
          entry: PurchaseStockEntry;
          batch: InventoryBatch;
          movement: StockMovement;
          skuStock: number;
        }
      | { ok: false; status: number; error: string }
    >((draft) => {
      ensureDraftInventoryArrays(draft);
      const now = new Date();
      const nowIso = now.toISOString();
      const target = resolveSkuTarget(draft, cmd.productId, cmd.variantId);
      if (!target) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 404,
            error: 'Product or variant SKU not found.',
          },
        };
      }

      if (!Number.isInteger(cmd.quantity) || cmd.quantity <= 0) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'Purchase quantity must be a positive whole number.',
          },
        };
      }

      const cleanBatchNum = cmd.batchNumber.trim().toUpperCase();
      if (!cleanBatchNum) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'Batch / lot number is required.',
          },
        };
      }

      const cleanExpiry = cmd.expiryDate?.trim() || undefined;
      const existingSameBatch = draft.inventoryBatches!.find(
        (b) =>
          b.productId === target.product.id &&
          b.variantId === target.variantId &&
          b.batchNumber.toUpperCase() === cleanBatchNum
      );

      if (
        existingSameBatch &&
        (existingSameBatch.expiryDate ?? '') !== (cleanExpiry ?? '')
      ) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: `Batch "${cleanBatchNum}" already exists for ${target.sku} with expiry "${existingSameBatch.expiryDate || 'None'}". Use a distinct lot number for a different expiry date.`,
          },
        };
      }

      const previousStock = target.currentStock;
      let batch: InventoryBatch;
      if (existingSameBatch) {
        existingSameBatch.initialQty += cmd.quantity;
        existingSameBatch.remainingQty += cmd.quantity;
        if (typeof cmd.unitCostBdt === 'number') {
          existingSameBatch.unitCostBdt = cmd.unitCostBdt;
        }
        if (cmd.supplierRef?.trim()) {
          existingSameBatch.supplierRef = cmd.supplierRef.trim();
        }
        if (
          existingSameBatch.status !== 'quarantined' &&
          !isBatchExpired(existingSameBatch, now)
        ) {
          existingSameBatch.status = 'active';
        }
        batch = existingSameBatch;
      } else {
        batch = {
          id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: target.product.id,
          variantId: target.variantId,
          sku: target.sku,
          batchNumber: cleanBatchNum,
          supplierRef: cmd.supplierRef?.trim() || undefined,
          purchaseDate: cmd.purchaseDate,
          expiryDate: cleanExpiry,
          unitCostBdt: cmd.unitCostBdt,
          initialQty: cmd.quantity,
          remainingQty: cmd.quantity,
          status: cleanExpiry && isBatchExpired({ expiryDate: cleanExpiry, status: 'active' }, now)
            ? 'expired'
            : 'active',
          notes: cmd.notes?.trim() || undefined,
          createdAt: nowIso,
        };
        draft.inventoryBatches!.push(batch);
      }

      const skuStock = syncSkuStockFromBatches(
        draft,
        target.product.id,
        target.variantId,
        now
      );

      const poId = `po-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: PurchaseStockEntry = {
        id: poId,
        referenceCode: `PO-${String(Date.now()).slice(-6)}`,
        productId: target.product.id,
        variantId: target.variantId,
        sku: target.sku,
        productName: target.productName,
        variantLabel: target.variantLabel,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        supplierRef: cmd.supplierRef?.trim() || undefined,
        quantity: cmd.quantity,
        unitCostBdt: cmd.unitCostBdt,
        totalCostBdt:
          typeof cmd.unitCostBdt === 'number'
            ? cmd.unitCostBdt * cmd.quantity
            : undefined,
        purchaseDate: cmd.purchaseDate,
        expiryDate: cleanExpiry,
        notes: cmd.notes?.trim() || undefined,
        createdAt: nowIso,
        createdBy: cmd.actor ?? 'Store Owner',
      };
      draft.purchaseEntries!.unshift(entry);

      const movement = appendMovement(draft, {
        createdAt: nowIso,
        productId: target.product.id,
        variantId: target.variantId,
        sku: target.sku,
        productName: target.productName,
        variantLabel: target.variantLabel,
        type: 'purchase_entry',
        quantityDelta: batch.status === 'expired' ? 0 : cmd.quantity,
        previousStock,
        newStock: skuStock,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        referenceType: 'purchase',
        referenceId: entry.referenceCode,
        reason:
          batch.status === 'expired'
            ? `Received expired batch ${batch.batchNumber} (excluded from sellable stock)`
            : `Stock purchase received (${entry.referenceCode})${
                cmd.supplierRef?.trim() ? ` · ${cmd.supplierRef.trim()}` : ''
              }`,
        actor: cmd.actor ?? 'Store Owner',
      });

      return {
        commit: true,
        result: {
          ok: true as const,
          entry,
          batch,
          movement,
          skuStock,
        },
      };
    });
  };

  const adjustStock = async (
    cmd: StockAdjustmentCommand
  ): Promise<
    | { ok: true; movement: StockMovement; skuStock: number }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; movement: StockMovement; skuStock: number }
      | { ok: false; status: number; error: string }
    >((draft) => {
      ensureDraftInventoryArrays(draft);
      const now = new Date();
      const nowIso = now.toISOString();
      const target = resolveSkuTarget(draft, cmd.productId, cmd.variantId);
      if (!target) {
        return {
          commit: false,
          result: { ok: false as const, status: 404, error: 'Product or variant SKU not found.' },
        };
      }

      if (!Number.isInteger(cmd.delta) || cmd.delta === 0) {
        return {
          commit: false,
          result: { ok: false as const, status: 400, error: 'Adjustment quantity cannot be zero.' },
        };
      }

      const cleanReason = cmd.reason.trim();
      if (cleanReason.length < 3) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'Please enter an audit reason for this stock adjustment.',
          },
        };
      }

      const skuBatches = draft.inventoryBatches!.filter(
        (b) => b.productId === target.product.id && b.variantId === target.variantId
      );
      const prevStock = target.currentStock;

      // Positive adjustment
      if (cmd.delta > 0) {
        let batch: InventoryBatch | undefined;
        if (cmd.batchId) {
          batch = skuBatches.find((b) => b.id === cmd.batchId);
          if (!batch) {
            return {
              commit: false,
              result: {
                ok: false as const,
                status: 404,
                error: 'Specified batch was not found for this SKU.',
              },
            };
          }
          if (isBatchExpired(batch, now)) {
            return {
              commit: false,
              result: {
                ok: false as const,
                status: 409,
                error: `Cannot add sellable stock to expired batch ${batch.batchNumber}.`,
              },
            };
          }
          batch.remainingQty += cmd.delta;
          batch.initialQty += cmd.delta;
          batch.status = 'active';
        } else {
          batch = sortBatchesFEFO(
            skuBatches.filter((b) => !isBatchExpired(b, now) && b.status !== 'quarantined')
          )[0];

          if (batch) {
            batch.remainingQty += cmd.delta;
            batch.initialQty += cmd.delta;
            batch.status = 'active';
          } else {
            batch = {
              id: `batch-adj-${Date.now()}`,
              productId: target.product.id,
              variantId: target.variantId,
              sku: target.sku,
              batchNumber: `ADJ-${target.sku.replace(/[^A-Z0-9]/gi, '').slice(-5)}-${String(
                Date.now()
              ).slice(-4)}`,
              purchaseDate: nowIso.slice(0, 10),
              initialQty: cmd.delta,
              remainingQty: cmd.delta,
              status: 'active',
              notes: cleanReason,
              createdAt: nowIso,
            };
            draft.inventoryBatches!.push(batch);
          }
        }

        const nextStock = syncSkuStockFromBatches(
          draft,
          target.product.id,
          target.variantId,
          now
        );
        const movement = appendMovement(draft, {
          createdAt: nowIso,
          productId: target.product.id,
          variantId: target.variantId,
          sku: target.sku,
          productName: target.productName,
          variantLabel: target.variantLabel,
          type: 'adjustment_in',
          quantityDelta: cmd.delta,
          previousStock: prevStock,
          newStock: nextStock,
          batchId: batch.id,
          batchNumber: batch.batchNumber,
          referenceType: 'adjustment',
          reason: cleanReason,
          actor: cmd.actor ?? 'Store Owner',
        });
        return {
          commit: true,
          result: { ok: true as const, movement, skuStock: nextStock },
        };
      }

      // Negative adjustment (must strictly prevent negative batch or SKU stock)
      const deductQty = Math.abs(cmd.delta);
      const movementType: StockMovementType =
        cmd.adjustmentType === 'expiry_writeoff' ? 'expiry_writeoff' : 'adjustment_out';

      if (cmd.batchId) {
        const batch = skuBatches.find((b) => b.id === cmd.batchId);
        if (!batch) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 404,
              error: 'Specified batch was not found for this SKU.',
            },
          };
        }
        if (batch.remainingQty < deductQty) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 409,
              error: `Negative stock prohibited: batch ${batch.batchNumber} only has ${batch.remainingQty} units remaining.`,
            },
          };
        }

        batch.remainingQty -= deductQty;
        if (batch.remainingQty <= 0) {
          batch.remainingQty = 0;
          if (!isBatchExpired(batch, now)) {
            batch.status = 'depleted';
          }
        }
        const nextStock = syncSkuStockFromBatches(
          draft,
          target.product.id,
          target.variantId,
          now
        );
        const actualDelta = nextStock - prevStock;
        const movement = appendMovement(draft, {
          createdAt: nowIso,
          productId: target.product.id,
          variantId: target.variantId,
          sku: target.sku,
          productName: target.productName,
          variantLabel: target.variantLabel,
          type: movementType,
          quantityDelta: actualDelta,
          previousStock: prevStock,
          newStock: nextStock,
          batchId: batch.id,
          batchNumber: batch.batchNumber,
          referenceType: 'adjustment',
          reason: cleanReason,
          actor: cmd.actor ?? 'Store Owner',
        });
        return {
          commit: true,
          result: { ok: true as const, movement, skuStock: nextStock },
        };
      }

      // Deduct via FEFO across sellable batches if no batchId specified
      const deduction = deductStockFEFOInDraft(draft, {
        productId: target.product.id,
        variantId: target.variantId,
        quantity: deductQty,
        referenceType: 'adjustment',
        referenceId: `ADJ-${Date.now().toString().slice(-6)}`,
        reason: cleanReason,
        actor: cmd.actor ?? 'Store Owner',
        now,
      });

      if (!deduction.ok) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: `Negative stock prohibited: ${deduction.error}`,
          },
        };
      }

      const lastMovement = draft.stockMovements![0];
      return {
        commit: true,
        result: {
          ok: true as const,
          movement: lastMovement,
          skuStock: deduction.remainingSkuStock,
        },
      };
    });
  };

  const updateLowStockThreshold = async (
    cmd: UpdateThresholdCommand
  ): Promise<{ ok: true } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true } | { ok: false; status: number; error: string }
    >((draft) => {
      if (!Number.isInteger(cmd.threshold) || cmd.threshold < 0 || cmd.threshold > 10000) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'Low-stock threshold must be an integer between 0 and 10,000.',
          },
        };
      }

      if (cmd.scope === 'global') {
        draft.settings.defaultLowStockThreshold = cmd.threshold;
        return { commit: true, result: { ok: true as const } };
      }

      if (!cmd.productId) {
        return {
          commit: false,
          result: { ok: false as const, status: 400, error: 'Product ID is required.' },
        };
      }

      const target = resolveSkuTarget(
        draft,
        cmd.productId,
        cmd.variantId || DEFAULT_VARIANT_ID
      );
      if (!target) {
        return {
          commit: false,
          result: { ok: false as const, status: 404, error: 'Product SKU not found.' },
        };
      }

      if (target.variant) {
        target.variant.lowStockThreshold = cmd.threshold;
      } else {
        target.product.lowStockThreshold = cmd.threshold;
      }

      return { commit: true, result: { ok: true as const } };
    });
  };

  const processOrderReturn = async (
    cmd: ProcessOrderReturnCommand
  ): Promise<
    | { ok: true; order: Order; returnRecord: OrderReturnRecord }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; order: Order; returnRecord: OrderReturnRecord }
      | { ok: false; status: number; error: string }
    >((draft) => {
      ensureDraftInventoryArrays(draft);
      const now = new Date();
      const nowIso = now.toISOString();

      const order = draft.orders.find((o) => o.id === cmd.orderId);
      if (!order) {
        return {
          commit: false,
          result: { ok: false as const, status: 404, error: 'Order not found.' },
        };
      }
      if (order.status === 'Cancelled') {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: 'Cancelled orders have already had stock restored and cannot be returned.',
          },
        };
      }

      const cleanReason = cmd.reason.trim();
      if (cleanReason.length < 3) {
        return {
          commit: false,
          result: { ok: false as const, status: 400, error: 'Return reason is required.' },
        };
      }

      const returnId = `RET-${Date.now().toString().slice(-6)}`;
      const processedItems: OrderReturnItem[] = [];

      for (const reqItem of cmd.items) {
        if (!Number.isInteger(reqItem.quantity) || reqItem.quantity <= 0) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Return quantity must be at least 1.',
            },
          };
        }

        const orderLine = order.items.find(
          (i) => i.productId === reqItem.productId && i.variantId === reqItem.variantId
        );
        if (!orderLine) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: `Item ${reqItem.productId} (${reqItem.variantId}) is not part of order ${order.id}.`,
            },
          };
        }

        const alreadyReturned = orderLine.returnedQuantity ?? 0;
        const returnable = Math.max(0, orderLine.quantity - alreadyReturned);
        if (reqItem.quantity > returnable) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 409,
              error: `Cannot return ${reqItem.quantity} units of ${orderLine.productName}; only ${returnable} unit(s) remain returnable.`,
            },
          };
        }

        orderLine.returnedQuantity = alreadyReturned + reqItem.quantity;

        const target = resolveSkuTarget(draft, orderLine.productId, orderLine.variantId);
        const prevStock = target?.currentStock ?? 0;

        if (reqItem.disposition === 'restock' && target) {
          const skuBatches = draft.inventoryBatches!.filter(
            (b) => b.productId === target.product.id && b.variantId === target.variantId
          );
          const allocBatchId = reqItem.batchId || orderLine.batchAllocations?.[0]?.batchId;
          let destBatch =
            (allocBatchId
              ? skuBatches.find(
                  (b) =>
                    b.id === allocBatchId &&
                    !isBatchExpired(b, now) &&
                    b.status !== 'quarantined'
                )
              : undefined) ??
            skuBatches.find((b) => !isBatchExpired(b, now) && b.status !== 'quarantined');

          if (!destBatch) {
            destBatch = {
              id: `batch-ret-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              productId: target.product.id,
              variantId: target.variantId,
              sku: target.sku,
              batchNumber: `RET-${order.id.replace(/[^A-Z0-9]/gi, '')}`,
              purchaseDate: nowIso.slice(0, 10),
              initialQty: reqItem.quantity,
              remainingQty: reqItem.quantity,
              status: 'active',
              notes: `Sealed customer return from ${order.id}`,
              createdAt: nowIso,
            };
            draft.inventoryBatches!.push(destBatch);
          } else {
            destBatch.remainingQty += reqItem.quantity;
            destBatch.status = 'active';
          }

          const nextStock = syncSkuStockFromBatches(
            draft,
            target.product.id,
            target.variantId,
            now
          );

          appendMovement(draft, {
            createdAt: nowIso,
            productId: target.product.id,
            variantId: target.variantId,
            sku: target.sku,
            productName: orderLine.productName,
            variantLabel: orderLine.variantLabel,
            type: 'return_restock',
            quantityDelta: reqItem.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            batchId: destBatch.id,
            batchNumber: destBatch.batchNumber,
            referenceType: 'return',
            referenceId: returnId,
            reason: `Sealed return restocked (${order.id}): ${cleanReason}`,
            actor: cmd.processedBy ?? 'Store Owner',
          });

          processedItems.push({
            productId: orderLine.productId,
            variantId: orderLine.variantId,
            sku: orderLine.sku,
            productName: orderLine.productName,
            variantLabel: orderLine.variantLabel,
            quantity: reqItem.quantity,
            disposition: 'restock',
            batchId: destBatch.id,
            batchNumber: destBatch.batchNumber,
          });
        } else {
          // Damaged / opened cosmetic return: write off without increasing sellable stock
          const origBatch = orderLine.batchAllocations?.[0];
          if (target) {
            appendMovement(draft, {
              createdAt: nowIso,
              productId: target.product.id,
              variantId: target.variantId,
              sku: target.sku,
              productName: orderLine.productName,
              variantLabel: orderLine.variantLabel,
              type: 'return_damaged',
              quantityDelta: 0,
              previousStock: prevStock,
              newStock: prevStock,
              batchId: origBatch?.batchId,
              batchNumber: origBatch?.batchNumber,
              referenceType: 'return',
              referenceId: returnId,
              reason: `Damaged/opened return (${reqItem.quantity} unit(s) not restocked, ${order.id}): ${cleanReason}`,
              actor: cmd.processedBy ?? 'Store Owner',
            });
          }

          processedItems.push({
            productId: orderLine.productId,
            variantId: orderLine.variantId,
            sku: orderLine.sku,
            productName: orderLine.productName,
            variantLabel: orderLine.variantLabel,
            quantity: reqItem.quantity,
            disposition: 'discard',
            batchId: origBatch?.batchId,
            batchNumber: origBatch?.batchNumber,
          });
        }
      }

      const returnRecord: OrderReturnRecord = {
        id: returnId,
        orderId: order.id,
        createdAt: nowIso,
        reason: cleanReason,
        items: processedItems,
        notes: cmd.notes?.trim() || undefined,
        processedBy: cmd.processedBy ?? 'Store Owner',
      };

      draft.returnRecords!.unshift(returnRecord);
      order.returns = [...(order.returns ?? []), returnRecord];
      order.updatedAt = nowIso;
      const restockedCount = processedItems
        .filter((i) => i.disposition === 'restock')
        .reduce((s, i) => s + i.quantity, 0);
      const discardedCount = processedItems
        .filter((i) => i.disposition === 'discard')
        .reduce((s, i) => s + i.quantity, 0);

      order.timeline.push({
        status: order.status,
        timestamp: nowIso,
        note: `Return ${returnId} logged (${restockedCount} restocked, ${discardedCount} damaged/discarded): ${cleanReason}`,
      });

      return {
        commit: true,
        result: { ok: true as const, order, returnRecord },
      };
    });
  };

  return {
    getInventoryDashboard,
    recordPurchaseEntry,
    adjustStock,
    updateLowStockThreshold,
    processOrderReturn,
  };
}
