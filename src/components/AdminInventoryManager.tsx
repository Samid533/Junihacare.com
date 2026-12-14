import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  History,
  Layers,
  PackagePlus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { StockMovementType } from '../types/store';
import { formatBdt, formatDateTime, formatShortDate } from '../utils/format';
import {
  getExpiringBatches,
  getStockHealthStatus,
  isBatchExpired,
  isBatchSellable,
  listProductSkus,
  sortBatchesFEFO,
  type StockHealthStatus,
} from '../utils/inventoryHelpers';

type InventorySubTab = 'skus' | 'batches' | 'purchases' | 'movements' | 'returns';

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  opening_balance: 'Opening Balance',
  purchase_entry: 'Purchase Entry',
  sale_deduction: 'Sale Deduction (FEFO)',
  cancellation_restore: 'Cancellation Restore',
  return_restock: 'Return Restocked',
  return_damaged: 'Return Damaged (Discard)',
  adjustment_in: 'Adjustment (+)',
  adjustment_out: 'Adjustment (-)',
  expiry_writeoff: 'Expiry Write-Off',
};

function movementToneClass(type: StockMovementType, delta: number): string {
  if (type === 'expiry_writeoff' || type === 'return_damaged') {
    return 'bg-[#FBECEF] text-[#9E3548] border-[#DF9AA7]';
  }
  if (delta > 0) {
    return 'bg-[#F1F8F2] text-[#2F633B] border-[#C5DEC9]';
  }
  if (delta < 0) {
    return 'bg-[#F8DDE9]/70 text-[#A60062] border-[#E9A3BD]';
  }
  return 'bg-[#F2F0F1] text-[#57243F] border-[#E9DCE2]';
}

export function AdminInventoryManager({
  initialSubTab,
}: {
  initialSubTab?: InventorySubTab;
} = {}) {
  const {
    products,
    settings,
    inventoryBatches,
    purchaseEntries,
    stockMovements,
    returnRecords,
    recordPurchaseEntry,
    adjustStock,
    updateLowStockThreshold,
  } = useStore();

  const [subTab, setSubTab] = useState<InventorySubTab>(initialSubTab ?? 'skus');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [skuSearch, setSkuSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<'all' | StockHealthStatus>('all');
  const [batchSearch, setBatchSearch] = useState('');
  const [movementSearch, setMovementSearch] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState<'all' | StockMovementType>('all');
  const [movementBatchFilter, setMovementBatchFilter] = useState<string>('');

  // Threshold editors
  const [globalThresholdInput, setGlobalThresholdInput] = useState<string>(
    String(settings.defaultLowStockThreshold ?? 5)
  );
  const [skuThresholdDrafts, setSkuThresholdDrafts] = useState<Record<string, string>>({});
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);

  // Purchase Entry Modal
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [poSkuKey, setPoSkuKey] = useState('');
  const [poBatchNumber, setPoBatchNumber] = useState('');
  const [poQuantity, setPoQuantity] = useState(12);
  const [poPurchaseDate, setPoPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [poExpiryDate, setPoExpiryDate] = useState('');
  const [poSupplierRef, setPoSupplierRef] = useState('');
  const [poUnitCost, setPoUnitCost] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poError, setPoError] = useState('');
  const [isSavingPo, setIsSavingPo] = useState(false);

  // Stock Adjustment Modal
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);
  const [adjSkuKey, setAdjSkuKey] = useState('');
  const [adjMode, setAdjMode] = useState<'adjustment_in' | 'adjustment_out' | 'expiry_writeoff'>(
    'adjustment_out'
  );
  const [adjBatchId, setAdjBatchId] = useState('');
  const [adjQty, setAdjQty] = useState(1);
  const [adjReason, setAdjReason] = useState('');
  const [adjError, setAdjError] = useState('');
  const [isSavingAdj, setIsSavingAdj] = useState(false);

  const now = new Date();

  const skus = useMemo(() => listProductSkus(products, settings), [products, settings]);

  const skuRows = useMemo(() => {
    return skus.map((sku) => {
      const skuBatches = sortBatchesFEFO(
        inventoryBatches.filter(
          (b) => b.productId === sku.productId && b.variantId === sku.variantId
        )
      );
      const sellableBatches = skuBatches.filter((b) => isBatchSellable(b, now));
      const nearestExpiry = sellableBatches.find((b) => b.expiryDate)?.expiryDate;
      const health = getStockHealthStatus(sku.stock, sku.lowStockThreshold);
      return {
        ...sku,
        key: `${sku.productId}::${sku.variantId}`,
        health,
        sellableBatchCount: sellableBatches.length,
        totalBatchCount: skuBatches.length,
        nearestExpiry,
      };
    });
  }, [skus, inventoryBatches]);

  const sortedBatches = useMemo(() => {
    const fefo = sortBatchesFEFO(inventoryBatches);
    const skuMap = new Map(skuRows.map((s) => [s.key, s]));
    const fefoRankByKey = new Map<string, number>();

    return fefo.map((batch) => {
      const key = `${batch.productId}::${batch.variantId}`;
      const skuInfo = skuMap.get(key);
      const sellable = isBatchSellable(batch, now);
      const expired = isBatchExpired(batch, now);
      let fefoOrder: number | null = null;
      if (sellable) {
        const nextRank = (fefoRankByKey.get(key) ?? 0) + 1;
        fefoRankByKey.set(key, nextRank);
        fefoOrder = nextRank;
      }
      return {
        ...batch,
        productName: skuInfo?.productName ?? batch.sku,
        variantLabel: skuInfo?.variantLabel ?? 'Standard Unit',
        sellable,
        expired,
        fefoOrder,
      };
    });
  }, [inventoryBatches, skuRows]);

  const expiringAlerts = useMemo(
    () => getExpiringBatches(inventoryBatches, 120, now),
    [inventoryBatches]
  );

  const summary = useMemo(() => {
    const totalUnits = skuRows.reduce((s, r) => s + r.stock, 0);
    const lowStock = skuRows.filter((r) => r.health === 'low_stock');
    const outOfStock = skuRows.filter((r) => r.health === 'out_of_stock');
    const activeBatchCount = sortedBatches.filter((b) => b.sellable).length;
    return {
      totalUnits,
      totalSkus: skuRows.length,
      lowStock,
      outOfStock,
      activeBatchCount,
      expiringCount: expiringAlerts.length,
    };
  }, [skuRows, sortedBatches, expiringAlerts]);

  const filteredSkuRows = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return skuRows.filter((row) => {
      if (healthFilter !== 'all' && row.health !== healthFilter) return false;
      if (!q) return true;
      return [row.productName, row.variantLabel, row.sku].join(' ').toLowerCase().includes(q);
    });
  }, [skuRows, skuSearch, healthFilter]);

  const filteredBatches = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return sortedBatches.filter((b) => {
      if (!q) return true;
      return [b.batchNumber, b.productName, b.variantLabel, b.sku, b.supplierRef ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [sortedBatches, batchSearch]);

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    return stockMovements.filter((m) => {
      if (movementBatchFilter && m.batchId !== movementBatchFilter) return false;
      if (movementTypeFilter !== 'all' && m.type !== movementTypeFilter) return false;
      if (!q) return true;
      return [
        m.productName,
        m.variantLabel,
        m.sku,
        m.batchNumber ?? '',
        m.referenceId ?? '',
        m.reason,
        m.actor,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [stockMovements, movementSearch, movementTypeFilter, movementBatchFilter]);

  const openPurchaseModalForSku = (skuKey?: string) => {
    const chosenKey = skuKey || skuRows[0]?.key || '';
    const skuObj = skuRows.find((s) => s.key === chosenKey);
    setPoSkuKey(chosenKey);
    setPoBatchNumber(
      `JC-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(
        Math.floor(100 + Math.random() * 899)
      )}`
    );
    setPoQuantity(12);
    setPoPurchaseDate(new Date().toISOString().slice(0, 10));
    setPoExpiryDate('');
    setPoSupplierRef('');
    setPoUnitCost(
      typeof skuObj?.costPriceBdt === 'number' ? String(skuObj.costPriceBdt) : ''
    );
    setPoNotes('');
    setPoError('');
    setIsPurchaseOpen(true);
  };

  const openAdjustModalForSku = (
    skuKey?: string,
    presetMode: 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff' = 'adjustment_out',
    presetBatchId = ''
  ) => {
    const chosenKey = skuKey || skuRows[0]?.key || '';
    setAdjSkuKey(chosenKey);
    setAdjMode(presetMode);
    setAdjBatchId(presetBatchId);
    setAdjQty(1);
    setAdjReason(
      presetMode === 'expiry_writeoff' ? 'Expired or near-expiry cosmetic batch write-off' : ''
    );
    setAdjError('');
    setIsAdjustOpen(true);
  };

  const handleSaveGlobalThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.max(0, Math.min(10000, Math.round(Number(globalThresholdInput) || 0)));
    setIsSavingThreshold(true);
    try {
      await updateLowStockThreshold({ scope: 'global', threshold: parsed });
    } finally {
      setIsSavingThreshold(false);
    }
  };

  const handleSaveSkuThreshold = async (row: (typeof skuRows)[number]) => {
    const raw = skuThresholdDrafts[row.key];
    const parsed = Math.max(
      0,
      Math.min(10000, Math.round(Number(raw ?? row.lowStockThreshold) || 0))
    );
    await updateLowStockThreshold({
      scope: 'sku',
      threshold: parsed,
      productId: row.productId,
      variantId: row.variantId,
    });
  };

  const handleSubmitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPoError('');
    const [productId, variantId] = poSkuKey.split('::');
    if (!productId || !variantId) {
      setPoError('Please select a valid product SKU.');
      return;
    }
    if (!poBatchNumber.trim()) {
      setPoError('Batch / lot number is required.');
      return;
    }
    if (!Number.isInteger(poQuantity) || poQuantity <= 0) {
      setPoError('Quantity must be at least 1 unit.');
      return;
    }

    setIsSavingPo(true);
    try {
      const parsedCost = poUnitCost.trim() ? Math.max(0, Math.round(Number(poUnitCost))) : undefined;
      const res = await recordPurchaseEntry({
        productId,
        variantId,
        quantity: poQuantity,
        batchNumber: poBatchNumber.trim().toUpperCase(),
        purchaseDate: poPurchaseDate,
        expiryDate: poExpiryDate.trim() || undefined,
        supplierRef: poSupplierRef.trim() || undefined,
        unitCostBdt: Number.isFinite(parsedCost) ? parsedCost : undefined,
        notes: poNotes.trim() || undefined,
      });
      if (!res.ok) {
        setPoError(res.error);
        return;
      }
      setIsPurchaseOpen(false);
    } finally {
      setIsSavingPo(false);
    }
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError('');
    const [productId, variantId] = adjSkuKey.split('::');
    if (!productId || !variantId) {
      setAdjError('Please select a valid product SKU.');
      return;
    }
    if (!Number.isInteger(adjQty) || adjQty <= 0) {
      setAdjError('Quantity must be at least 1 unit.');
      return;
    }
    if (adjReason.trim().length < 3) {
      setAdjError('Please enter a brief audit reason (at least 3 characters).');
      return;
    }

    const signedDelta = adjMode === 'adjustment_in' ? adjQty : -adjQty;
    setIsSavingAdj(true);
    try {
      const res = await adjustStock({
        productId,
        variantId,
        delta: signedDelta,
        adjustmentType: adjMode,
        batchId: adjBatchId || undefined,
        reason: adjReason.trim(),
      });
      if (!res.ok) {
        setAdjError(res.error);
        return;
      }
      setIsAdjustOpen(false);
    } finally {
      setIsSavingAdj(false);
    }
  };

  const selectedAdjSkuBatches = useMemo(() => {
    if (!adjSkuKey) return [];
    const [pid, vid] = adjSkuKey.split('::');
    return sortedBatches.filter((b) => b.productId === pid && b.variantId === vid);
  }, [adjSkuKey, sortedBatches]);

  const activeBatchFilterObj = movementBatchFilter
    ? sortedBatches.find((b) => b.id === movementBatchFilter)
    : undefined;

  return (
    <div className="mt-6 space-y-6">
      {/* Top KPI Cards & Quick Actions */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <p className="text-xs text-[#754C62]">Sellable Units (FEFO)</p>
          <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
            {summary.totalUnits}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
            {summary.totalSkus} SKUs · {summary.activeBatchCount} active batches
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <p className="text-xs text-[#754C62]">Low-Stock Alerts</p>
          <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
            {summary.lowStock.length}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62]">At or below SKU threshold</p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <p className="text-xs text-[#754C62]">Out-of-Stock SKUs</p>
          <p className="mt-2 text-2xl font-bold text-[#9E3548] tabular-nums">
            {summary.outOfStock.length}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62]">Blocked from checkout</p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <p className="text-xs text-[#754C62]">Expiring ≤ 120 Days</p>
          <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
            {summary.expiringCount}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62]">Cosmetic lot monitoring</p>
        </div>
      </div>

      {/* Action Bar + Global Threshold */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E9DCE2] bg-white p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openPurchaseModalForSku()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" />
            <span>Receive Stock (Purchase)</span>
          </button>

          <button
            type="button"
            onClick={() => openAdjustModalForSku()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-4 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Stock Adjustment</span>
          </button>
        </div>

        <form onSubmit={handleSaveGlobalThreshold} className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="global-low-threshold"
            className="text-xs font-medium text-[#754C62] whitespace-nowrap"
          >
            Default Low-Stock Threshold:
          </label>
          <input
            id="global-low-threshold"
            type="number"
            min={0}
            max={10000}
            value={globalThresholdInput}
            onChange={(e) => setGlobalThresholdInput(e.target.value)}
            className="h-9 w-20 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs font-semibold text-[#57243F] tabular-nums"
          />
          <button
            type="submit"
            disabled={isSavingThreshold}
            className="h-9 rounded-lg bg-[#57243F] px-3 text-xs font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50 whitespace-nowrap"
          >
            {isSavingThreshold ? 'Saving...' : 'Save Default'}
          </button>
        </form>
      </div>

      {/* Active Alerts Panel */}
      {(summary.outOfStock.length > 0 ||
        summary.lowStock.length > 0 ||
        expiringAlerts.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(summary.outOfStock.length > 0 || summary.lowStock.length > 0) && (
            <div className="rounded-2xl border border-[#E9A3BD] bg-[#FFF9F5] p-4">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57243F]">
                <AlertTriangle className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>
                  Stock Replenishment Alerts ({summary.outOfStock.length + summary.lowStock.length})
                </span>
              </h3>
              <ul className="mt-3 divide-y divide-[#E9DCE2]">
                {[...summary.outOfStock, ...summary.lowStock].slice(0, 6).map((row) => (
                  <li
                    key={row.key}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#57243F]">
                        {row.productName} ({row.variantLabel})
                      </p>
                      <p className="text-[11px] text-[#754C62] tabular-nums">
                        <span className="font-mono">{row.sku}</span> ·{' '}
                        <strong
                          className={
                            row.stock === 0 ? 'text-[#9E3548]' : 'text-[var(--jc-accent)]'
                          }
                        >
                          {row.stock === 0
                            ? 'Out of stock'
                            : `${row.stock} left (alert ≤ ${row.lowStockThreshold})`}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPurchaseModalForSku(row.key)}
                      className="shrink-0 rounded border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                    >
                      Receive Lot
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {expiringAlerts.length > 0 && (
            <div className="rounded-2xl border border-[#DF9AA7] bg-[#FFF9F5] p-4">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57243F]">
                <Layers className="h-4 w-4 text-[#9E3548]" />
                <span>Near-Expiry &amp; Expired Cosmetic Lots ({expiringAlerts.length})</span>
              </h3>
              <ul className="mt-3 divide-y divide-[#E9DCE2]">
                {expiringAlerts.slice(0, 6).map(({ batch, daysRemaining, expired }) => (
                  <li
                    key={batch.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#57243F]">
                        Lot <span className="font-mono">{batch.batchNumber}</span> ·{' '}
                        <span className="font-mono text-[#754C62]">{batch.sku}</span>
                      </p>
                      <p className="text-[11px] text-[#754C62] tabular-nums">
                        {batch.remainingQty} units ·{' '}
                        <strong className={expired ? 'text-[#9E3548]' : 'text-[var(--jc-accent)]'}>
                          {expired
                            ? `Expired (${batch.expiryDate})`
                            : `${daysRemaining}d left (exp ${batch.expiryDate})`}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openAdjustModalForSku(
                          `${batch.productId}::${batch.variantId}`,
                          'expiry_writeoff',
                          batch.id
                        )
                      }
                      className="shrink-0 rounded border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9E3548] hover:border-[#9E3548]"
                    >
                      Write Off
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'skus', label: `SKU Stock & Thresholds (${skuRows.length})` },
            { id: 'batches', label: `Batches & FEFO (${sortedBatches.length})` },
            { id: 'purchases', label: `Purchase Entries (${purchaseEntries.length})` },
            { id: 'movements', label: `Movement Ledger (${stockMovements.length})` },
            { id: 'returns', label: `Returns (${returnRecords.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[38px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-[#57243F] text-white'
                : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: SKU STOCK & THRESHOLDS */}
      {subTab === 'skus' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]" />
              <input
                type="search"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white pr-3 pl-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All SKUs' },
                  { id: 'low_stock', label: 'Low Stock' },
                  { id: 'out_of_stock', label: 'Out of Stock' },
                  { id: 'in_stock', label: 'Healthy' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHealthFilter(f.id)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                    healthFilter === f.id
                      ? 'bg-[#57243F] text-white'
                      : 'border border-[#E9DCE2] bg-white text-[#57243F]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                <tr>
                  <th className="px-4 py-3 font-semibold">SKU &amp; Product</th>
                  <th className="px-4 py-3 font-semibold">Sellable Stock</th>
                  <th className="px-4 py-3 font-semibold">Alert Threshold</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Active Lots / Earliest Expiry</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {filteredSkuRows.map((row) => {
                  const draftVal = skuThresholdDrafts[row.key] ?? String(row.lowStockThreshold);
                  const isDirty =
                    skuThresholdDrafts[row.key] !== undefined &&
                    Number(skuThresholdDrafts[row.key]) !== row.lowStockThreshold;
                  return (
                    <tr key={row.key} className="hover:bg-[#FFF9F5]/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#57243F]">{row.productName}</p>
                        <p className="text-[11px] text-[#754C62]">
                          {row.variantLabel} · <span className="font-mono">{row.sku}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#57243F] tabular-nums">
                        {row.stock} units
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            aria-label={`Low stock threshold for ${row.sku}`}
                            value={draftVal}
                            onChange={(e) =>
                              setSkuThresholdDrafts((prev) => ({
                                ...prev,
                                [row.key]: e.target.value,
                              }))
                            }
                            className="h-8 w-16 rounded border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs tabular-nums"
                          />
                          {isDirty && (
                            <button
                              type="button"
                              onClick={() => void handleSaveSkuThreshold(row)}
                              aria-label={`Save threshold for ${row.sku}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            row.health === 'out_of_stock'
                              ? 'border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548]'
                              : row.health === 'low_stock'
                              ? 'border-[#E9A3BD] bg-[#F8DDE9] text-[#A60062]'
                              : 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          }`}
                        >
                          {row.health === 'out_of_stock'
                            ? 'Out of Stock'
                            : row.health === 'low_stock'
                            ? 'Low Stock'
                            : 'In Stock'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#754C62] tabular-nums">
                        {row.sellableBatchCount} active lot{row.sellableBatchCount === 1 ? '' : 's'}
                        {row.nearestExpiry ? ` · Exp ${row.nearestExpiry}` : ''}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPurchaseModalForSku(row.key)}
                            className="rounded border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                          >
                            + Receive
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModalForSku(row.key)}
                            className="rounded border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                          >
                            Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: BATCHES & FEFO ORDER */}
      {subTab === 'batches' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]" />
              <input
                type="search"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search lot #, SKU, supplier..."
                className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white pr-3 pl-9 text-xs"
              />
            </div>
            <p className="text-xs text-[#754C62]">
              Issuing Policy: <strong className="text-[#57243F]">FEFO (First Expiry, First Out)</strong>
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                <tr>
                  <th className="px-4 py-3 font-semibold">FEFO Priority</th>
                  <th className="px-4 py-3 font-semibold">Batch / Lot #</th>
                  <th className="px-4 py-3 font-semibold">Product &amp; SKU</th>
                  <th className="px-4 py-3 font-semibold">Purchase &amp; Expiry</th>
                  <th className="px-4 py-3 font-semibold">Remaining / Initial</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Batch Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {filteredBatches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-[#FFF9F5]/70">
                    <td className="px-4 py-3 tabular-nums">
                      {batch.fefoOrder !== null ? (
                        <span className="font-semibold text-[var(--jc-accent)]">
                          #{batch.fefoOrder} Next
                        </span>
                      ) : (
                        <span className="text-[#8A6779]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-[#57243F]">{batch.batchNumber}</p>
                      {batch.supplierRef && (
                        <p className="text-[11px] text-[#754C62]">{batch.supplierRef}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#57243F]">{batch.productName}</p>
                      <p className="text-[11px] text-[#754C62]">
                        {batch.variantLabel} · <span className="font-mono">{batch.sku}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#754C62] tabular-nums">
                      <p>In: {batch.purchaseDate}</p>
                      <p className={batch.expired ? 'font-semibold text-[#9E3548]' : ''}>
                        Exp: {batch.expiryDate || 'No expiry'}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#57243F] tabular-nums">
                      {batch.remainingQty} / {batch.initialQty}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          batch.expired
                            ? 'border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548]'
                            : batch.status === 'active'
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                        }`}
                      >
                        {batch.expired ? 'Expired' : batch.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMovementBatchFilter(batch.id);
                            setSubTab('movements');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                        >
                          <History className="h-3 w-3" />
                          <span>History</span>
                        </button>
                        {batch.remainingQty > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              openAdjustModalForSku(
                                `${batch.productId}::${batch.variantId}`,
                                batch.expired ? 'expiry_writeoff' : 'adjustment_out',
                                batch.id
                              )
                            }
                            className="rounded border border-[#E9DCE2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                          >
                            Adjust
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: PURCHASE ENTRIES */}
      {subTab === 'purchases' && (
        <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
              <tr>
                <th className="px-4 py-3 font-semibold">Ref &amp; Date</th>
                <th className="px-4 py-3 font-semibold">Product &amp; SKU</th>
                <th className="px-4 py-3 font-semibold">Lot &amp; Expiry</th>
                <th className="px-4 py-3 font-semibold">Supplier Reference</th>
                <th className="px-4 py-3 font-semibold">Qty</th>
                <th className="px-4 py-3 text-right font-semibold">Cost (BDT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F0F1]">
              {purchaseEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#754C62]">
                    No purchase entries recorded yet.
                  </td>
                </tr>
              ) : (
                purchaseEntries.map((po) => (
                  <tr key={po.id} className="hover:bg-[#FFF9F5]/70">
                    <td className="px-4 py-3 tabular-nums">
                      <p className="font-mono font-semibold text-[var(--jc-accent)]">
                        {po.referenceCode}
                      </p>
                      <p className="text-[11px] text-[#754C62]">{po.purchaseDate}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#57243F]">{po.productName}</p>
                      <p className="text-[11px] text-[#754C62]">
                        {po.variantLabel} · <span className="font-mono">{po.sku}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <p className="font-mono text-[#57243F]">{po.batchNumber}</p>
                      <p className="text-[11px] text-[#754C62]">
                        {po.expiryDate ? `Exp ${po.expiryDate}` : 'No expiry'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[#754C62]">{po.supplierRef || '—'}</td>
                    <td className="px-4 py-3 font-bold text-[#2F633B] tabular-nums">
                      +{po.quantity}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {typeof po.totalCostBdt === 'number' ? (
                        <>
                          <p className="font-semibold text-[#57243F]">
                            {formatBdt(po.totalCostBdt)}
                          </p>
                          {typeof po.unitCostBdt === 'number' && (
                            <p className="text-[11px] text-[#754C62]">
                              {formatBdt(po.unitCostBdt)}/unit
                            </p>
                          )}
                        </>
                      ) : (
                        <span className="text-[#8A6779]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUB-TAB 4: STOCK MOVEMENT LEDGER */}
      {subTab === 'movements' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]" />
                <input
                  type="search"
                  value={movementSearch}
                  onChange={(e) => setMovementSearch(e.target.value)}
                  placeholder="Search SKU, lot #, reason, ref..."
                  className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white pr-3 pl-9 text-xs"
                />
              </div>

              <select
                value={movementTypeFilter}
                onChange={(e) =>
                  setMovementTypeFilter(e.target.value as 'all' | StockMovementType)
                }
                aria-label="Filter movement type"
                className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-medium text-[#57243F]"
              >
                <option value="all">All Movement Types</option>
                {(Object.keys(MOVEMENT_TYPE_LABELS) as StockMovementType[]).map((key) => (
                  <option key={key} value={key}>
                    {MOVEMENT_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>

              {movementBatchFilter && (
                <button
                  type="button"
                  onClick={() => setMovementBatchFilter('')}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E9A3BD] bg-[#F8DDE9] px-3 text-xs font-semibold text-[#57243F]"
                >
                  <span>
                    Batch: {activeBatchFilterObj?.batchNumber ?? movementBatchFilter}
                  </span>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-[#754C62] tabular-nums">
              {filteredMovements.length} ledger entries
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                  <th className="px-4 py-3 font-semibold">Event Type</th>
                  <th className="px-4 py-3 font-semibold">Product &amp; SKU</th>
                  <th className="px-4 py-3 font-semibold">Lot / Batch</th>
                  <th className="px-4 py-3 font-semibold">Delta</th>
                  <th className="px-4 py-3 font-semibold">Before → After</th>
                  <th className="px-4 py-3 font-semibold">Reason &amp; Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#754C62]">
                      No stock movement records match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-[#FFF9F5]/70">
                      <td className="px-4 py-3 text-[11px] text-[#754C62] tabular-nums whitespace-nowrap">
                        {formatDateTime(mov.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${movementToneClass(
                            mov.type,
                            mov.quantityDelta
                          )}`}
                        >
                          {MOVEMENT_TYPE_LABELS[mov.type]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#57243F]">{mov.productName}</p>
                        <p className="text-[11px] text-[#754C62]">
                          {mov.variantLabel} · <span className="font-mono">{mov.sku}</span>
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#57243F]">
                        {mov.batchNumber || '—'}
                      </td>
                      <td
                        className={`px-4 py-3 font-bold tabular-nums ${
                          mov.quantityDelta > 0
                            ? 'text-[#2F633B]'
                            : mov.quantityDelta < 0
                            ? 'text-[#9E3548]'
                            : 'text-[#754C62]'
                        }`}
                      >
                        {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}
                      </td>
                      <td className="px-4 py-3 text-[#57243F] tabular-nums whitespace-nowrap">
                        {mov.previousStock} → <strong>{mov.newStock}</strong>
                      </td>
                      <td className="px-4 py-3 text-[#754C62]">
                        <p className="text-[#57243F]">{mov.reason}</p>
                        <p className="text-[11px] text-[#8A6779]">
                          By {mov.actor}
                          {mov.referenceId ? ` · Ref ${mov.referenceId}` : ''}
                        </p>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: CUSTOMER RETURNS LOG */}
      {subTab === 'returns' && (
        <div className="space-y-3">
          {returnRecords.length === 0 ? (
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-8 text-center text-xs text-[#754C62]">
              No customer returns processed yet. Open the Orders tab to process a return and choose
              between restocking sealed items or discarding damaged/opened cosmetics.
            </div>
          ) : (
            returnRecords.map((ret) => (
              <div key={ret.id} className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[var(--jc-accent)]">{ret.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#57243F]">Order {ret.orderId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#754C62]">{formatShortDate(ret.createdAt)}</span>
                  </div>
                  <span className="text-[11px] text-[#754C62]">Processed by {ret.processedBy}</span>
                </div>
                <p className="mt-2.5 text-xs font-medium text-[#57243F]">Reason: {ret.reason}</p>
                <ul className="mt-2.5 space-y-1.5 text-xs">
                  {ret.items.map((item, idx) => (
                    <li
                      key={`${ret.id}-${item.sku}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] px-3 py-2"
                    >
                      <span>
                        <strong className="text-[#57243F]">{item.productName}</strong> (
                        {item.variantLabel}) × {item.quantity}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          item.disposition === 'restock'
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548]'
                        }`}
                      >
                        {item.disposition === 'restock'
                          ? `Restocked (${item.batchNumber ?? 'Batch'})`
                          : 'Damaged / Discarded (0 restocked)'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODAL 1: RECEIVE STOCK / PURCHASE ENTRY */}
      {isPurchaseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Receive Stock Purchase"
        >
          <form
            onSubmit={handleSubmitPurchase}
            className="w-full max-w-lg overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <h3 className="font-editorial flex items-center gap-2 text-xl font-semibold text-[#57243F]">
                <PackagePlus className="h-5 w-5 text-[var(--jc-accent)]" />
                <span>Receive Cosmetic Stock Batch</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsPurchaseOpen(false)}
                aria-label="Close purchase entry modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-5 text-xs">
              {poError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 py-2 font-medium text-[#9E3548]"
                >
                  {poError}
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">Product &amp; SKU *</label>
                <select
                  value={poSkuKey}
                  onChange={(e) => {
                    setPoSkuKey(e.target.value);
                    const matched = skuRows.find((s) => s.key === e.target.value);
                    if (matched && typeof matched.costPriceBdt === 'number') {
                      setPoUnitCost(String(matched.costPriceBdt));
                    }
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                >
                  {skuRows.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.productName} ({s.variantLabel}) — {s.sku} [Stock: {s.stock}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">
                    Batch / Lot Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={poBatchNumber}
                    onChange={(e) => setPoBatchNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. CX-26C-LOT"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">Quantity Received *</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={poQuantity}
                    onChange={(e) => setPoQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">Purchase Date *</label>
                  <input
                    type="date"
                    required
                    value={poPurchaseDate}
                    onChange={(e) => setPoPurchaseDate(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">
                    Expiry Date (FEFO)
                  </label>
                  <input
                    type="date"
                    value={poExpiryDate}
                    onChange={(e) => setPoExpiryDate(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">
                    Supplier Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={poSupplierRef}
                    onChange={(e) => setPoSupplierRef(e.target.value)}
                    placeholder="Seoul K-Beauty #PO-209"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">
                    Unit Cost (৳ BDT, Staff Only)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={poUnitCost}
                    onChange={(e) => setPoUnitCost(e.target.value)}
                    placeholder="Optional"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">Notes (Optional)</label>
                <input
                  type="text"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Invoice or cold-chain verification note"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E9DCE2] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => setIsPurchaseOpen(false)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingPo}
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingPo ? 'Receiving...' : 'Record Purchase & Batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: AUDITED STOCK ADJUSTMENT */}
      {isAdjustOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Stock Adjustment"
        >
          <form
            onSubmit={handleSubmitAdjustment}
            className="w-full max-w-lg overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <h3 className="font-editorial flex items-center gap-2 text-xl font-semibold text-[#57243F]">
                <ArrowDownUp className="h-5 w-5 text-[var(--jc-accent)]" />
                <span>Audited Stock Adjustment</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAdjustOpen(false)}
                aria-label="Close stock adjustment modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-5 text-xs">
              {adjError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 py-2 font-medium text-[#9E3548]"
                >
                  {adjError}
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">Product &amp; SKU *</label>
                <select
                  value={adjSkuKey}
                  onChange={(e) => {
                    setAdjSkuKey(e.target.value);
                    setAdjBatchId('');
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                >
                  {skuRows.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.productName} ({s.variantLabel}) — {s.sku} [Current: {s.stock}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">Adjustment Type *</label>
                  <select
                    value={adjMode}
                    onChange={(e) =>
                      setAdjMode(
                        e.target.value as 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff'
                      )
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                  >
                    <option value="adjustment_out">Deduct (Shrinkage / Damage)</option>
                    <option value="expiry_writeoff">Expiry Write-Off</option>
                    <option value="adjustment_in">Add (Found / Cycle Count +)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-[#754C62]">Units *</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={adjQty}
                    onChange={(e) => setAdjQty(Math.max(1, Number(e.target.value) || 1))}
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">
                  Target Batch (Optional — defaults to FEFO order)
                </label>
                <select
                  value={adjBatchId}
                  onChange={(e) => setAdjBatchId(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs text-[#57243F]"
                >
                  <option value="">FEFO Automatic (Earliest Expiry First)</option>
                  {selectedAdjSkuBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} ({b.remainingQty} remaining ·{' '}
                      {b.expiryDate ? `exp ${b.expiryDate}` : 'no expiry'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">
                  Mandatory Audit Reason *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Broken dropper during shelf inspection"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                />
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-[#754C62]">
                <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[var(--jc-accent)]" />
                <span>
                  Negative stock is strictly blocked. Every change creates an immutable movement
                  ledger record.
                </span>
              </p>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E9DCE2] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => setIsAdjustOpen(false)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingAdj}
                className="min-h-[40px] rounded-lg bg-[#57243F] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50"
              >
                {isSavingAdj ? 'Applying...' : 'Commit Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
