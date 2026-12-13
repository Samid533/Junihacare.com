import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileText,
  KeyRound,
  LogOut,
  Package,
  Palette,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  DEFAULT_NAVIGATION_ITEMS,
} from '../data/seedCatalog';
import {
  AccentPreset,
  ComboOffer,
  NavigationItemConfig,
  Order,
  OrderStatus,
  PaymentGatewayMode,
  PaymentStatus,
  Product,
  ProductStatus,
  PromoCode,
  ReturnDisposition,
  StoreSettings,
  StoreView,
  TypographyPreset,
} from '../types/store';
import { formatBdt, formatShortDate } from '../utils/format';
import { resolveLowStockThreshold } from '../utils/inventoryHelpers';
import {
  ALL_ORDER_STATUSES,
  ALL_PAYMENT_STATUSES,
  getOrderStatusTone,
  getPaymentStatusTone,
  normalizePaymentSettings,
  PRIMARY_ORDER_STATUSES,
} from '../utils/paymentHelpers';
import {
  DEFAULT_VARIANT_ID,
  getEffectiveUnitPrice,
  getStartingPriceInfo,
  getTotalProductStock,
  productUsesVariants,
  resolveProductStatus,
} from '../utils/productHelpers';
import { AdminBrandManager } from './AdminBrandManager';
import { AdminCategoryManager } from './AdminCategoryManager';
import { AdminDeliveryManager } from './AdminDeliveryManager';
import { AdminHomepageManager } from './AdminHomepageManager';
import { AdminInventoryManager } from './AdminInventoryManager';
import { AdminOrderDetailModal } from './AdminOrderDetailModal';
import { AdminProductModal } from './AdminProductModal';
import { AdminSkinTaxonomyManager } from './AdminSkinTaxonomyManager';
import { ProductVisual } from './ProductVisual';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';

type AdminTab =
  | 'overview'
  | 'inventory'
  | 'stock'
  | 'taxonomy'
  | 'orders'
  | 'delivery'
  | 'offers'
  | 'homepage'
  | 'navigation'
  | 'theme';

const NAV_TARGET_OPTIONS: { target: StoreView; defaultLabel: string }[] = [
  { target: 'home', defaultLabel: 'Home' },
  { target: 'shop', defaultLabel: 'Shop All' },
  { target: 'categories', defaultLabel: 'Categories' },
  { target: 'skin-types', defaultLabel: 'Shop by Skin Type' },
  { target: 'skin-concerns', defaultLabel: 'Shop by Skin Concern' },
  { target: 'brands', defaultLabel: 'Brands' },
  { target: 'combos', defaultLabel: 'Combo Offers' },
  { target: 'new-arrivals', defaultLabel: 'New Arrivals' },
  { target: 'best-sellers', defaultLabel: 'Best Sellers' },
  { target: 'skin-guide', defaultLabel: 'Beauty Tips' },
  { target: 'track-order', defaultLabel: 'Track Order' },
  { target: 'wishlist', defaultLabel: 'Wishlist' },
  { target: 'about', defaultLabel: 'About Us' },
  { target: 'contact', defaultLabel: 'Contact Us' },
  { target: 'faq', defaultLabel: 'FAQ' },
  { target: 'shipping', defaultLabel: 'Shipping Policy' },
  { target: 'returns', defaultLabel: 'Return & Refund Policy' },
];

export function AdminDashboard() {
  const {
    snapshot,
    products,
    combos,
    orders,
    promos,
    settings,
    isAdminAuthenticated,
    adminStatus,
    gatewayReadiness,
    bootstrapAdmin,
    loginAdmin,
    logoutAdmin,
    refreshAdminStore,
    upsertProduct,
    deleteProduct,
    upsertCombo,
    deleteCombo,
    updateOrderStatus,
    recordPurchaseEntry,
    processOrderReturn,
    upsertPromo,
    deletePromo,
    updateSettings,
    openProductPreviewModal,
    resetDemoData,
    showToast,
  } = useStore();

  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryStatusFilter, setInventoryStatusFilter] = useState<'all' | ProductStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderStatus | 'All'>('All');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | 'All'>('All');
  const [orderDateFrom, setOrderDateFrom] = useState('');
  const [orderDateTo, setOrderDateTo] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null | undefined>(undefined);
  const [returningOrder, setReturningOrder] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnItemDrafts, setReturnItemDrafts] = useState<
    Record<string, { quantity: number; disposition: ReturnDisposition }>
  >({});
  const [returnError, setReturnError] = useState('');
  const [isSavingReturn, setIsSavingReturn] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(settings);

  // Promo & Combo creation forms
  const [newPromo, setNewPromo] = useState<PromoCode>({
    code: '',
    description: '',
    discountType: 'percent',
    discountValue: 10,
    minOrderBdt: 1500,
    active: true,
  });

  const [newComboTitle, setNewComboTitle] = useState('');
  const [newComboTitleBn, setNewComboTitleBn] = useState('');
  const [newComboProd1, setNewComboProd1] = useState(products[0]?.id ?? '');
  const [newComboProd2, setNewComboProd2] = useState(products[1]?.id ?? products[0]?.id ?? '');
  const [newComboPrice, setNewComboPrice] = useState(2990);

  // New navigation item quick form
  const [newNavTarget, setNewNavTarget] = useState<StoreView>('skin-guide');
  const [newNavLabel, setNewNavLabel] = useState('');
  const [newNavLabelBn, setNewNavLabelBn] = useState('');

  // Reports & Analytics
  const reports = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded');
    const revenue = validOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalBdt - (o.refundedAmountBdt ?? 0)),
      0
    );
    const pendingFulfillment = orders.filter(
      (o) =>
        o.status === 'Pending' ||
        o.status === 'Confirmed' ||
        o.status === 'Processing' ||
        o.status === 'Packed'
    ).length;

    const lowStockVariants = products.flatMap((p) => {
      if (productUsesVariants(p)) {
        return p.variants
          .filter((v) => v.stock <= resolveLowStockThreshold(p, v, settings))
          .map((v) => ({
            product: p,
            variant: v,
            threshold: resolveLowStockThreshold(p, v, settings),
          }));
      }
      const stock = getTotalProductStock(p);
      const threshold = resolveLowStockThreshold(p, null, settings);
      if (stock <= threshold) {
        return [
          {
            product: p,
            threshold,
            variant: {
              id: DEFAULT_VARIANT_ID,
              label: p.weightLabel || 'Standard Unit',
              sku: p.sku || p.id.toUpperCase(),
              priceBdt: getEffectiveUnitPrice(p, null).effectivePriceBdt,
              stock,
            },
          },
        ];
      }
      return [];
    });

    const totalVariants = products.reduce(
      (sum, p) => sum + (productUsesVariants(p) ? p.variants.length : 1),
      0
    );
    const totalInventoryUnits = products.reduce((sum, p) => sum + getTotalProductStock(p), 0);
    const totalInventoryValueBdt = products.reduce((sum, p) => {
      if (productUsesVariants(p)) {
        return (
          sum +
          p.variants.reduce(
            (vs, v) => vs + Math.max(0, v.stock) * getEffectiveUnitPrice(p, v).effectivePriceBdt,
            0
          )
        );
      }
      return sum + getTotalProductStock(p) * getEffectiveUnitPrice(p, null).effectivePriceBdt;
    }, 0);

    // Category revenue breakdown
    const catMap = new Map<string, { category: string; units: number; revenueBdt: number }>();
    const paymentMap = new Map<string, { method: string; count: number; totalBdt: number }>();

    for (const ord of validOrders) {
      const pEntry = paymentMap.get(ord.paymentMethod) ?? {
        method: ord.paymentMethod,
        count: 0,
        totalBdt: 0,
      };
      pEntry.count += 1;
      pEntry.totalBdt += ord.totalBdt;
      paymentMap.set(ord.paymentMethod, pEntry);

      for (const item of ord.items) {
        const prod = products.find((p) => p.id === item.productId);
        const catName = prod?.category ?? 'Other';
        const cEntry = catMap.get(catName) ?? { category: catName, units: 0, revenueBdt: 0 };
        cEntry.units += item.quantity;
        cEntry.revenueBdt += item.lineTotalBdt;
        catMap.set(catName, cEntry);
      }
    }

    return {
      revenue,
      validOrdersCount: validOrders.length,
      avgOrderValue: validOrders.length > 0 ? Math.round(revenue / validOrders.length) : 0,
      pendingFulfillment,
      lowStockVariants,
      totalVariants,
      totalInventoryUnits,
      totalInventoryValueBdt,
      categorySales: Array.from(catMap.values()).sort((a, b) => b.revenueBdt - a.revenueBdt),
      paymentBreakdown: Array.from(paymentMap.values()).sort((a, b) => b.totalBdt - a.totalBdt),
    };
  }, [orders, products, settings]);

  const filteredProducts = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase();
    return products.filter((p) => {
      if (inventoryStatusFilter !== 'all' && resolveProductStatus(p) !== inventoryStatusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        p.name,
        p.nameBn ?? '',
        p.sku ?? '',
        p.brand,
        p.category,
        ...p.variants.map((v) => v.sku),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, inventorySearch, inventoryStatusFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter !== 'All' && o.status !== orderFilter) return false;
      if (paymentStatusFilter !== 'All' && o.paymentStatus !== paymentStatusFilter) return false;
      const orderDay = o.createdAt.slice(0, 10);
      if (orderDateFrom && orderDay < orderDateFrom) return false;
      if (orderDateTo && orderDay > orderDateTo) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.customer.phone.toLowerCase().includes(q) ||
        o.customer.fullName.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderFilter, paymentStatusFilter, orderDateFrom, orderDateTo]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) ?? null : null),
    [orders, selectedOrderId]
  );

  if (!isAdminAuthenticated) {
    const needsBootstrap = adminStatus !== null && !adminStatus.configured;

    const handleOwnerAuth = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError('');
      if (passcodeInput.trim().length < 4) {
        setAuthError('Passcode must be at least 4 characters.');
        return;
      }
      if (needsBootstrap && passcodeInput !== confirmPasscodeInput) {
        setAuthError('Passcodes do not match.');
        return;
      }

      setIsAuthBusy(true);
      try {
        const res = needsBootstrap
          ? await bootstrapAdmin(passcodeInput)
          : await loginAdmin(passcodeInput);
        if (!res.ok) {
          setAuthError(res.error ?? 'Authentication failed.');
        } else {
          setPasscodeInput('');
          setConfirmPasscodeInput('');
        }
      } finally {
        setIsAuthBusy(false);
      }
    };

    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <Card className="p-6 shadow-sm sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]">
            {needsBootstrap ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <KeyRound className="h-5 w-5" />
            )}
          </div>
          <p className="mt-4 text-xs font-medium text-[var(--jc-accent)]">
            {needsBootstrap ? 'First-Run Security Setup' : 'Store Operations'}
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#57243F]">
            {needsBootstrap ? 'Claim Owner Portal' : 'Juniha Care Owner Portal'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#754C62]">
            {needsBootstrap
              ? 'No owner passcode has been set yet. Create your store administrator passcode below to claim and unlock the dashboard.'
              : 'Sign in with your store administrator passcode to manage inventory, orders, coupons, reports, and storefront settings.'}
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#E9A3BD] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs font-medium text-[#8C223D]"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleOwnerAuth} className="mt-5 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#754C62]">
                {needsBootstrap ? 'Create Owner Passcode (min 4 chars)' : 'Owner Passcode'}
              </label>
              <Input
                type="password"
                required
                minLength={4}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter passcode"
                className="min-h-[44px] text-sm"
              />
            </div>

            {needsBootstrap && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#754C62]">
                  Confirm Owner Passcode
                </label>
                <Input
                  type="password"
                  required
                  minLength={4}
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="min-h-[44px] text-sm"
                />
              </div>
            )}

            <Button type="submit" size="lg" disabled={isAuthBusy} className="w-full">
              {isAuthBusy
                ? 'Verifying...'
                : needsBootstrap
                ? 'Set Owner Passcode & Unlock'
                : 'Unlock Owner Dashboard'}
            </Button>
          </form>
        </Card>
      </section>
    );
  }

  const handleQuickRestock = async (product: Product, variantId: string, addQty = 10) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextYear = new Date();
    nextYear.setMonth(nextYear.getMonth() + 18);
    const skuCode =
      (variantId !== DEFAULT_VARIANT_ID
        ? product.variants.find((v) => v.id === variantId)?.sku
        : product.sku) || product.id;
    const lotNumber = `PO-${skuCode.replace(/[^A-Z0-9]/gi, '').slice(-5).toUpperCase()}-${String(
      Date.now()
    ).slice(-4)}`;
    await recordPurchaseEntry({
      productId: product.id,
      variantId: productUsesVariants(product) ? variantId : DEFAULT_VARIANT_ID,
      quantity: addQty,
      batchNumber: lotNumber,
      purchaseDate: today,
      expiryDate: nextYear.toISOString().slice(0, 10),
      notes: 'Quick replenishment from low-stock alert panel',
    });
  };

  const openOrderReturnModal = (order: Order) => {
    const drafts: Record<string, { quantity: number; disposition: ReturnDisposition }> = {};
    for (const item of order.items) {
      const returnable = Math.max(0, item.quantity - (item.returnedQuantity ?? 0));
      if (returnable > 0) {
        drafts[`${item.productId}::${item.variantId}`] = {
          quantity: 0,
          disposition: 'restock',
        };
      }
    }
    setReturnItemDrafts(drafts);
    setReturnReason('');
    setReturnError('');
    setReturningOrder(order);
  };

  const handleSubmitOrderReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningOrder) return;
    setReturnError('');
    const selectedItems = returningOrder.items
      .map((item) => {
        const key = `${item.productId}::${item.variantId}`;
        const draft = returnItemDrafts[key];
        if (!draft || draft.quantity <= 0) return null;
        return {
          productId: item.productId,
          variantId: item.variantId,
          quantity: draft.quantity,
          disposition: draft.disposition,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (selectedItems.length === 0) {
      setReturnError('Select at least 1 unit to return.');
      return;
    }
    if (returnReason.trim().length < 3) {
      setReturnError('Please provide a brief return reason.');
      return;
    }

    setIsSavingReturn(true);
    try {
      const res = await processOrderReturn(returningOrder.id, {
        reason: returnReason.trim(),
        items: selectedItems,
      });
      if (!res.ok) {
        setReturnError(res.error);
        return;
      }
      setReturningOrder(null);
    } finally {
      setIsSavingReturn(false);
    }
  };

  const handleMoveHomepageSection = (sectionId: string, dir: -1 | 1) => {
    const ordered = [...settingsDraft.homepageSections].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = ordered.findIndex((s) => s.id === sectionId);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= ordered.length) return;
    const temp = ordered[idx].sortOrder;
    ordered[idx] = { ...ordered[idx], sortOrder: ordered[swapIdx].sortOrder };
    ordered[swapIdx] = { ...ordered[swapIdx], sortOrder: temp };
    setSettingsDraft((s) => ({ ...s, homepageSections: ordered }));
  };

  const handleMoveNavItem = (itemId: string, dir: -1 | 1) => {
    const ordered = [...settingsDraft.navigationItems].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = ordered.findIndex((item) => item.id === itemId);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= ordered.length) return;
    const swapped = [...ordered];
    const [moved] = swapped.splice(idx, 1);
    swapped.splice(swapIdx, 0, moved);
    const reindexed: NavigationItemConfig[] = swapped.map((item, i) => ({
      ...item,
      sortOrder: i + 1,
    }));
    setSettingsDraft((s) => ({ ...s, navigationItems: reindexed }));
  };

  const handleExportSalesCsv = () => {
    const header = 'Order ID,Date,Customer,Zone,Payment Method,Status,Total BDT\n';
    const rows = orders
      .map(
        (o) =>
          `"${o.id}","${o.createdAt}","${o.customer.fullName.replace(/"/g, '""')}","${o.customer.deliveryZone}","${o.paymentMethod}","${o.status}",${o.totalBdt}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `juniha-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Sales CSV report exported', 'success');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `juniha-care-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Store backup JSON downloaded', 'success');
  };

  return (
    <>
    <section
      className={`mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 ${
        selectedOrder ? 'print:hidden' : ''
      }`}
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[#E9DCE2] pb-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium text-[var(--jc-accent)]">Owner Operations Suite</p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#57243F] sm:text-4xl">
            Store, Inventory &amp; Reports
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setEditingProduct(null)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </button>

          <button
            type="button"
            onClick={logoutAdmin}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-4 py-2 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Lock Portal</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Overview & Reports' },
            { id: 'inventory', label: `Products (${products.length})` },
            { id: 'stock', label: 'Stock & Batches' },
            { id: 'taxonomy', label: `Categories, Brands & Skin` },
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'delivery', label: 'Delivery Zones' },
            { id: 'offers', label: 'Coupons & Combos' },
            { id: 'homepage', label: 'Homepage Builder' },
            { id: 'navigation', label: 'Main Navigation' },
            { id: 'theme', label: 'Theme & Settings' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              if (tab.id === 'theme' || tab.id === 'navigation' || tab.id === 'homepage') {
                setSettingsDraft(settings);
              }
            }}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-[#57243F] text-white'
                : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:bg-[#F2F0F1]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & REPORTS */}
      {activeTab === 'overview' && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Active Revenue</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(reports.revenue)}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
                Avg order {formatBdt(reports.avgOrderValue)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Awaiting Dispatch</p>
              <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
                {reports.pendingFulfillment}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62]">Pending / Confirmed / Packed</p>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Stock Valuation</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(reports.totalInventoryValueBdt)}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
                {reports.totalInventoryUnits} units · {reports.totalVariants} SKUs
              </p>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Low-Stock Alerts</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {reports.lowStockVariants.length}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62]">At or below configured threshold</p>
            </div>
          </div>

          {/* Basic Sales & Payment Reports */}
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
                <BarChart3 className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>Sales &amp; Inventory Reports</span>
              </h2>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-1.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Sales CSV</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                  Revenue by Category
                </p>
                <table className="mt-2.5 w-full text-xs">
                  <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                    <tr>
                      <th className="py-2 text-left font-medium">Category</th>
                      <th className="py-2 text-right font-medium">Units</th>
                      <th className="py-2 text-right font-medium">Sales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0F1]">
                    {reports.categorySales.map((row) => (
                      <tr key={row.category}>
                        <td className="py-2 font-medium text-[#57243F]">{row.category}</td>
                        <td className="py-2 text-right text-[#754C62] tabular-nums">
                          {row.units}
                        </td>
                        <td className="py-2 text-right font-semibold text-[#57243F] tabular-nums">
                          {formatBdt(row.revenueBdt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                  Payment Method Breakdown
                </p>
                <table className="mt-2.5 w-full text-xs">
                  <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                    <tr>
                      <th className="py-2 text-left font-medium">Method</th>
                      <th className="py-2 text-right font-medium">Orders</th>
                      <th className="py-2 text-right font-medium">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0F1]">
                    {reports.paymentBreakdown.map((row) => (
                      <tr key={row.method}>
                        <td className="py-2 font-medium text-[#57243F]">{row.method}</td>
                        <td className="py-2 text-right text-[#754C62] tabular-nums">
                          {row.count}
                        </td>
                        <td className="py-2 text-right font-semibold text-[#57243F] tabular-nums">
                          {formatBdt(row.totalBdt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
                  <AlertTriangle className="h-4 w-4 text-[var(--jc-accent)]" />
                  <span>Low-Stock Replenishment</span>
                </h2>
                <span className="text-xs text-[#754C62] tabular-nums">
                  {reports.lowStockVariants.length} alerts
                </span>
              </div>

              {reports.lowStockVariants.length === 0 ? (
                <p className="mt-4 text-xs text-[#754C62]">
                  All SKUs are healthy above their configured low-stock thresholds.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[#F2F0F1]">
                  {reports.lowStockVariants.map(({ product, variant, threshold }) => (
                    <li
                      key={`${product.id}-${variant.id}`}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#57243F]">{product.name}</p>
                        <p className="text-[#754C62] tabular-nums">
                          {variant.label} · <span className="font-mono">{variant.sku}</span> ·{' '}
                          <strong className="text-[var(--jc-accent)]">
                            {variant.stock === 0 ? 'Out of stock' : `${variant.stock} left`} (≤
                            {threshold})
                          </strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickRestock(product, variant.id, 10)}
                        className="shrink-0 rounded-md border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-1.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                      >
                        +10 Purchase Lot
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
                  <Package className="h-4 w-4 text-[var(--jc-accent)]" />
                  <span>Latest Customer Orders</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-xs font-semibold text-[var(--jc-accent)] hover:underline"
                >
                  Manage All
                </button>
              </div>

              <ul className="mt-4 divide-y divide-[#F2F0F1]">
                {orders.slice(0, 5).map((ord) => (
                  <li key={ord.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#57243F]">
                        <span className="font-mono text-[var(--jc-accent)]">{ord.id}</span> ·{' '}
                        {ord.customer.fullName}
                      </p>
                      <p className="text-[#754C62]">
                        {ord.status} · {ord.paymentMethod} · {ord.customer.deliveryZone}
                      </p>
                    </div>
                    <span className="font-bold text-[#57243F] tabular-nums">
                      {formatBdt(ord.totalBdt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVENTORY */}
      {activeTab === 'inventory' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]" />
                <input
                  type="search"
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  placeholder="Search product, Bangla name, or SKU..."
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white pr-3 pl-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'active', 'draft', 'inactive'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setInventoryStatusFilter(statusKey)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold capitalize transition-colors ${
                      inventoryStatusFilter === statusKey
                        ? 'bg-[#57243F] text-white'
                        : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
                    }`}
                  >
                    {statusKey}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-[#754C62] tabular-nums">
              {filteredProducts.length} products listed
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product &amp; SKU</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Selling &amp; Staff Cost</th>
                  <th className="px-4 py-3 font-semibold">Total Stock</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {filteredProducts.map((product) => {
                  const totalStock = getTotalProductStock(product);
                  const startPrice = getStartingPriceInfo(product);
                  const status = resolveProductStatus(product);
                  const usesVariants = productUsesVariants(product);
                  const staffCost =
                    product.costPriceBdt ??
                    (usesVariants ? product.variants[0]?.costPriceBdt : undefined);
                  return (
                    <tr key={product.id} className="hover:bg-[#FFF9F5]/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#E9DCE2] bg-[#F2F0F1]">
                            <ProductVisual product={product} />
                          </div>
                          <div>
                            <p className="font-semibold text-[#57243F]">{product.name}</p>
                            {product.nameBn && (
                              <p className="text-[11px] text-[#754C62]">{product.nameBn}</p>
                            )}
                            <p className="text-[11px] text-[#754C62]">
                              {product.brand} ·{' '}
                              <span className="font-mono">{product.sku || 'NO-SKU'}</span> ·{' '}
                              {usesVariants
                                ? `${product.variants.length} ${
                                    product.variants.length === 1 ? 'variant' : 'variants'
                                  }`
                                : 'Single SKU'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#57243F]">{product.category}</td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-semibold text-[#57243F]">
                            {formatBdt(startPrice.effectivePriceBdt)}
                          </span>
                          {startPrice.isOnSale && (
                            <span className="text-[11px] text-[#8A6779] line-through">
                              {formatBdt(startPrice.regularPriceBdt)}
                            </span>
                          )}
                        </div>
                        {typeof staffCost === 'number' && (
                          <p className="text-[11px] text-[#2F633B]">
                            Cost {formatBdt(staffCost)} · Margin{' '}
                            {formatBdt(Math.max(0, startPrice.effectivePriceBdt - staffCost))}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span
                          className={`font-semibold ${
                            totalStock <= resolveLowStockThreshold(product, null, settings)
                              ? 'text-[var(--jc-accent)]'
                              : 'text-[#57243F]'
                          }`}
                        >
                          {totalStock === 0 ? 'Out of stock' : `${totalStock} units`}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={status}
                          aria-label={`Change status for ${product.name}`}
                          onChange={(e) => {
                            const nextStatus = e.target.value as ProductStatus;
                            void upsertProduct({
                              ...product,
                              status: nextStatus,
                              active: nextStatus === 'active',
                            });
                          }}
                          className={`h-8 rounded-md border px-2 text-[11px] font-semibold capitalize ${
                            status === 'active'
                              ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                              : status === 'draft'
                              ? 'border-[#E9A3BD] bg-[#F8DDE9]/75 text-[#A60062]'
                              : 'border-[#E9DCE2] bg-[#F2F0F1] text-[#754C62]'
                          }`}
                        >
                          <option value="active">Active</option>
                          <option value="draft">Draft</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProductPreviewModal(product)}
                            aria-label={`Preview ${product.name}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProduct(product)}
                            aria-label={`Edit ${product.name}`}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E9DCE2] px-2.5 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProduct(product.id)}
                            aria-label={`Delete ${product.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E9DCE2] text-[#8A6779] hover:border-[#E9A3BD] hover:bg-[var(--jc-accent-wash)] hover:text-[var(--jc-accent)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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

      {/* TAB 2B: STOCK, BATCHES, FEFO & MOVEMENT LEDGER */}
      {activeTab === 'stock' && <AdminInventoryManager />}

      {/* TAB 3: CATEGORIES, BRANDS & SKIN TAXONOMY */}
      {activeTab === 'taxonomy' && (
        <div className="mt-6 space-y-6">
          <AdminCategoryManager />
          <AdminBrandManager />
          <AdminSkinTaxonomyManager />
        </div>
      )}

      {/* TAB 4: ORDERS */}
      {activeTab === 'orders' && (
        <div className="mt-6 space-y-4">
          {/* Search + Status + Payment + Date Filters */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E9DCE2] bg-white p-4 sm:grid-cols-2 lg:grid-cols-12">
            <div className="relative lg:col-span-4">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#754C62]" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search by Order ID, Phone, or Name..."
                aria-label="Search orders"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] pr-3 pl-9 text-xs text-[#57243F]"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                value={orderFilter}
                onChange={(e) => setOrderFilter(e.target.value as OrderStatus | 'All')}
                aria-label="Filter by order status"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs font-medium text-[#57243F]"
              >
                <option value="All">All Order Statuses</option>
                {ALL_ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value as PaymentStatus | 'All')}
                aria-label="Filter by payment status"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs font-medium text-[#57243F]"
              >
                <option value="All">All Payment Statuses</option>
                {ALL_PAYMENT_STATUSES.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <input
                type="date"
                value={orderDateFrom}
                onChange={(e) => setOrderDateFrom(e.target.value)}
                aria-label="Orders from date"
                className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
              />
            </div>

            <div className="flex items-center gap-2 lg:col-span-2">
              <input
                type="date"
                value={orderDateTo}
                onChange={(e) => setOrderDateTo(e.target.value)}
                aria-label="Orders to date"
                className="min-h-[40px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
              />
              {(orderSearch ||
                orderFilter !== 'All' ||
                paymentStatusFilter !== 'All' ||
                orderDateFrom ||
                orderDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderSearch('');
                    setOrderFilter('All');
                    setPaymentStatusFilter('All');
                    setOrderDateFrom('');
                    setOrderDateTo('');
                  }}
                  title="Reset filters"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#754C62] hover:bg-[#FFF9F5]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#754C62]">
            <span>
              Showing <strong className="text-[#57243F]">{filteredOrders.length}</strong> of{' '}
              {orders.length} orders
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', ...PRIMARY_ORDER_STATUSES] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setOrderFilter(status)}
                  className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                    orderFilter === status
                      ? 'bg-[#57243F] text-white'
                      : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white">
            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#754C62]">
                No orders match the current search and status filters.
              </div>
            ) : (
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="border-b border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order ID</th>
                    <th className="px-4 py-3 font-semibold">Customer Name</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Order Date</th>
                    <th className="px-4 py-3 font-semibold">Payment Method</th>
                    <th className="px-4 py-3 font-semibold">Payment Status</th>
                    <th className="px-4 py-3 font-semibold">Order Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Total Amount</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0F1]">
                  {filteredOrders.map((ord) => {
                    const orderTone = getOrderStatusTone(ord.status);
                    const payTone = getPaymentStatusTone(ord.paymentStatus);
                    const statusOptions = PRIMARY_ORDER_STATUSES.includes(ord.status)
                      ? PRIMARY_ORDER_STATUSES
                      : [...PRIMARY_ORDER_STATUSES, ord.status];
                    return (
                      <tr key={ord.id} className="hover:bg-[#FFF9F5]/75">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(ord.id)}
                            className="font-mono font-bold text-[var(--jc-accent)] hover:underline"
                          >
                            {ord.id}
                          </button>
                          <p className="text-[11px] text-[#754C62]">{ord.items.length} item(s)</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#57243F]">{ord.customer.fullName}</p>
                          <p className="text-[11px] text-[#754C62]">
                            {ord.customer.deliveryZone}
                          </p>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#57243F]">
                          {ord.customer.phone}
                        </td>
                        <td className="px-4 py-3 text-[#754C62]">
                          {formatShortDate(ord.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#57243F]">{ord.paymentMethod}</p>
                          {ord.paymentReference && (
                            <p className="font-mono text-[10px] text-[#754C62]">
                              {ord.paymentReference}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${payTone.bg} ${payTone.border} ${payTone.text}`}
                          >
                            {ord.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={ord.status}
                            onChange={(e) =>
                              void updateOrderStatus(ord.id, e.target.value as OrderStatus)
                            }
                            aria-label={`Change status for ${ord.id}`}
                            className={`h-8 rounded-lg border px-2 text-[11px] font-semibold ${orderTone.bg} ${orderTone.border} ${orderTone.text}`}
                          >
                            {statusOptions.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-[#57243F]">
                          <p>{formatBdt(ord.totalBdt)}</p>
                          {ord.refundedAmountBdt ? (
                            <p className="text-[10px] font-medium text-[#9E3548]">
                              -{formatBdt(ord.refundedAmountBdt)} ref
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(ord.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-[11px] font-semibold text-[#57243F] hover:border-[var(--jc-accent)] hover:text-[var(--jc-accent)]"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Details / Invoice</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 4B: DELIVERY ZONES & CHARGES */}
      {activeTab === 'delivery' && <AdminDeliveryManager />}

      {/* TAB 5: COUPONS & COMBO OFFERS */}
      {activeTab === 'offers' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Combo Offers */}
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-[#57243F]">Combo Bundle Offers</h2>
            <p className="mt-1 text-xs text-[#754C62]">
              Pair two complementary items at a special bundle price. Savings apply automatically in
              the bag.
            </p>

            <ul className="mt-4 divide-y divide-[#F2F0F1]">
              {combos.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#57243F]">{c.title}</p>
                    <p className="text-[11px] text-[#754C62]">
                      {c.subtitle} · <strong className="tabular-nums">{formatBdt(c.bundlePriceBdt)}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => upsertCombo({ ...c, active: !c.active })}
                      className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                        c.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] text-[#754C62]'
                      }`}
                    >
                      {c.active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCombo(c.id)}
                      aria-label={`Delete ${c.title}`}
                      className="p-1 text-[#8A6779] hover:text-[var(--jc-accent)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const p1 = products.find((p) => p.id === newComboProd1);
                const p2 = products.find((p) => p.id === newComboProd2);
                if (!newComboTitle.trim() || !p1 || !p2) return;
                const combo: ComboOffer = {
                  id: `combo-${Date.now()}`,
                  title: newComboTitle.trim(),
                  titleBn: newComboTitleBn.trim() || newComboTitle.trim(),
                  subtitle: `${p1.brand} ${p1.name} + ${p2.brand} ${p2.name}`,
                  items: [
                    { productId: p1.id, variantId: p1.variants[0]?.id ?? DEFAULT_VARIANT_ID },
                    { productId: p2.id, variantId: p2.variants[0]?.id ?? DEFAULT_VARIANT_ID },
                  ],
                  bundlePriceBdt: newComboPrice,
                  active: true,
                };
                upsertCombo(combo);
                setNewComboTitle('');
                setNewComboTitleBn('');
              }}
              className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#F2F0F1] pt-4 sm:grid-cols-2"
            >
              <input
                type="text"
                placeholder="Combo Title *"
                value={newComboTitle}
                onChange={(e) => setNewComboTitle(e.target.value)}
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
              />
              <input
                type="text"
                placeholder="Bangla Title (Optional)"
                value={newComboTitleBn}
                onChange={(e) => setNewComboTitleBn(e.target.value)}
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
              />
              <select
                value={newComboProd1}
                onChange={(e) => setNewComboProd1(e.target.value)}
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    Item 1: {p.brand} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={newComboProd2}
                onChange={(e) => setNewComboProd2(e.target.value)}
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    Item 2: {p.brand} — {p.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={100}
                value={newComboPrice}
                onChange={(e) => setNewComboPrice(Number(e.target.value) || 0)}
                placeholder="Bundle Price (৳)"
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs tabular-nums"
              />
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#57243F] text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
              >
                Publish Combo Offer
              </button>
            </form>
          </div>

          {/* Coupon Codes */}
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-[#57243F]">Promo Coupons</h2>
            <ul className="mt-3 divide-y divide-[#F2F0F1]">
              {promos.map((p) => (
                <li key={p.code} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-[#57243F]">{p.code}</p>
                    <p className="text-[11px] text-[#754C62]">
                      {p.discountType === 'percent'
                        ? `${p.discountValue}% off`
                        : `${formatBdt(p.discountValue)} off`}{' '}
                      · Min {formatBdt(p.minOrderBdt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => upsertPromo({ ...p, active: !p.active })}
                      className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                        p.active
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]'
                      }`}
                    >
                      {p.active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePromo(p.code)}
                      aria-label={`Delete ${p.code}`}
                      className="rounded p-1.5 text-[#8A6779] hover:text-[var(--jc-accent)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPromo.code.trim()) return;
                upsertPromo(newPromo);
                setNewPromo({
                  code: '',
                  description: '',
                  discountType: 'percent',
                  discountValue: 10,
                  minOrderBdt: 1500,
                  active: true,
                });
              }}
              className="mt-4 grid grid-cols-2 gap-2 border-t border-[#F2F0F1] pt-3"
            >
              <input
                type="text"
                placeholder="Code (EID15)"
                value={newPromo.code}
                onChange={(e) => setNewPromo((p) => ({ ...p, code: e.target.value }))}
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 font-mono text-xs uppercase"
              />
              <input
                type="number"
                min={1}
                placeholder="Value"
                value={newPromo.discountValue}
                onChange={(e) =>
                  setNewPromo((p) => ({ ...p, discountValue: Number(e.target.value) || 0 }))
                }
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs tabular-nums"
              />
              <select
                value={newPromo.discountType}
                onChange={(e) =>
                  setNewPromo((p) => ({
                    ...p,
                    discountType: e.target.value as 'percent' | 'fixed',
                  }))
                }
                className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (৳)</option>
              </select>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#57243F] px-3 text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
              >
                Add Coupon
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 6: MAIN NAVIGATION MANAGER */}
      {activeTab === 'navigation' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F0F1] pb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#57243F]">
                  Storefront Main Navigation Menu
                </h2>
                <p className="mt-1 text-xs text-[#754C62]">
                  Reorder, rename (English &amp; বাংলা), toggle visibility, or pin up to 5 links to
                  the desktop top bar. Remaining enabled items appear cleanly in the Explore menu
                  and mobile drawer.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettingsDraft((s) => ({
                    ...s,
                    navigationItems: DEFAULT_NAVIGATION_ITEMS,
                  }))
                }
                className="rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 py-1.5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                Restore Defaults
              </button>
            </div>

            <ul className="mt-4 divide-y divide-[#F2F0F1]">
              {[...settingsDraft.navigationItems]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((item, idx, arr) => (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems.map((n) =>
                              n.id === item.id ? { ...n, label: e.target.value } : n
                            ),
                          }))
                        }
                        aria-label={`English label for ${item.label}`}
                        className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs font-medium text-[#57243F]"
                      />
                      <input
                        type="text"
                        value={item.labelBn}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems.map((n) =>
                              n.id === item.id ? { ...n, labelBn: e.target.value } : n
                            ),
                          }))
                        }
                        placeholder="বাংলা নাম"
                        aria-label={`Bangla label for ${item.label}`}
                        className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                      />
                      <select
                        value={item.target}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems.map((n) =>
                              n.id === item.id
                                ? { ...n, target: e.target.value as StoreView }
                                : n
                            ),
                          }))
                        }
                        aria-label={`Destination page for ${item.label}`}
                        className="h-9 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs text-[#754C62]"
                      >
                        {NAV_TARGET_OPTIONS.map((opt) => (
                          <option key={opt.target} value={opt.target}>
                            Page: {opt.defaultLabel}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveNavItem(item.id, -1)}
                        aria-label={`Move ${item.label} up`}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#E9DCE2] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === arr.length - 1}
                        onClick={() => handleMoveNavItem(item.id, 1)}
                        aria-label={`Move ${item.label} down`}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#E9DCE2] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems.map((n) =>
                              n.id === item.id ? { ...n, pinnedInTopBar: !n.pinnedInTopBar } : n
                            ),
                          }))
                        }
                        className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                          item.pinnedInTopBar
                            ? 'border-[var(--jc-accent)] bg-[#F8DDE9] text-[#57243F]'
                            : 'border-[#E9DCE2] bg-white text-[#754C62]'
                        }`}
                      >
                        {item.pinnedInTopBar ? 'Top Bar' : 'Explore'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems.map((n) =>
                              n.id === item.id ? { ...n, enabled: !n.enabled } : n
                            ),
                          }))
                        }
                        className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                          item.enabled
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E9DCE2] text-[#754C62]'
                        }`}
                      >
                        {item.enabled ? 'Shown' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsDraft((s) => ({
                            ...s,
                            navigationItems: s.navigationItems
                              .filter((n) => n.id !== item.id)
                              .map((n, i) => ({ ...n, sortOrder: i + 1 })),
                          }))
                        }
                        aria-label={`Remove ${item.label}`}
                        className="p-1 text-[#8A6779] hover:text-[var(--jc-accent)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
            </ul>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F2F0F1] pt-4">
              <p className="text-xs text-[#754C62]">
                Changes take effect immediately across Desktop Header, Explore Menu &amp; Mobile
                Drawer after saving.
              </p>
              <button
                type="button"
                onClick={() => void updateSettings(settingsDraft)}
                className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
              >
                Save Main Navigation
              </button>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const option = NAV_TARGET_OPTIONS.find((o) => o.target === newNavTarget);
                const label = newNavLabel.trim() || option?.defaultLabel || 'Page';
                const nextItem: NavigationItemConfig = {
                  id: `nav-${Date.now()}`,
                  target: newNavTarget,
                  label,
                  labelBn: newNavLabelBn.trim() || label,
                  enabled: true,
                  pinnedInTopBar: false,
                  sortOrder: settingsDraft.navigationItems.length + 1,
                };
                setSettingsDraft((s) => ({
                  ...s,
                  navigationItems: [...s.navigationItems, nextItem],
                }));
                setNewNavLabel('');
                setNewNavLabelBn('');
              }}
              className="rounded-2xl border border-[#E9DCE2] bg-white p-5"
            >
              <h3 className="text-sm font-semibold text-[#57243F]">Add Navigation Link</h3>
              <p className="mt-1 text-xs text-[#754C62]">
                Add another public page (such as Beauty Tips, Track Order, Wishlist, or Shipping
                Policy) to your menu, then click Save Main Navigation.
              </p>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Target Storefront Page
                  </label>
                  <select
                    value={newNavTarget}
                    onChange={(e) => setNewNavTarget(e.target.value as StoreView)}
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs text-[#57243F]"
                  >
                    {NAV_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.target} value={opt.target}>
                        {opt.defaultLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Display Label (English)
                  </label>
                  <input
                    type="text"
                    value={newNavLabel}
                    onChange={(e) => setNewNavLabel(e.target.value)}
                    placeholder="e.g. Beauty Tips"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Display Label (বাংলা Optional)
                  </label>
                  <input
                    type="text"
                    value={newNavLabelBn}
                    onChange={(e) => setNewNavLabelBn(e.target.value)}
                    placeholder="e.g. বিউটি টিপস"
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-2.5 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  className="min-h-[40px] w-full rounded-lg bg-[#57243F] text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
                >
                  Add Link to List
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB: HOMEPAGE BUILDER & REVIEW MODERATION */}
      {activeTab === 'homepage' && (
        <AdminHomepageManager
          settingsDraft={settingsDraft}
          setSettingsDraft={setSettingsDraft}
          onSaveSettings={() => updateSettings(settingsDraft)}
          onGoToNavigation={() => {
            setSettingsDraft(settings);
            setActiveTab('navigation');
          }}
        />
      )}

      {/* TAB 7: CONTROLLED THEME, HOMEPAGE SECTIONS & STORE SETTINGS */}
      {activeTab === 'theme' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSettings(settingsDraft);
            }}
            className="space-y-6 rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7"
          >
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#57243F]">
                <Palette className="h-4 w-4 text-[var(--jc-accent)]" />
                <span>Controlled Theme, Typography &amp; Banner</span>
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Accent Colour Palette
                  </label>
                  <select
                    value={settingsDraft.accentPreset}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        accentPreset: e.target.value as AccentPreset,
                      }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  >
                    <option value="rosewood">Juniha Magenta (Default)</option>
                    <option value="plum">Deep Plum</option>
                    <option value="coral">Warm Petal Rose</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Typography Pairing
                  </label>
                  <select
                    value={settingsDraft.typographyPreset}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        typographyPreset: e.target.value as TypographyPreset,
                      }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  >
                    <option value="editorial">Playfair Display + Poppins (Default)</option>
                    <option value="modern">Poppins Sans</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Store Name
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.storeName}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, storeName: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Logo Monogram (2 letters)
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={settingsDraft.logoMark}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, logoMark: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs uppercase"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Hero Headline (English)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.heroHeadline}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, heroHeadline: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Announcement Banner Text
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.announcementText}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, announcementText: e.target.value }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-[#F2F0F1] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#57243F]">
                  Delivery Charges &amp; Payment Gateway
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('delivery')}
                  className="text-xs font-semibold text-[var(--jc-accent)] hover:underline"
                >
                  Manage All Delivery Zones &rarr;
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Inside Dhaka (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settingsDraft.insideDhakaFeeBdt}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        insideDhakaFeeBdt: Number(e.target.value) || 0,
                      }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Outside Dhaka (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settingsDraft.outsideDhakaFeeBdt}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        outsideDhakaFeeBdt: Number(e.target.value) || 0,
                      }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Free Delivery Min (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settingsDraft.freeDeliveryThresholdBdt}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({
                        ...s,
                        freeDeliveryThresholdBdt: Number(e.target.value) || 0,
                      }))
                    }
                    className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-5 text-xs font-medium text-[#57243F]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsDraft.showAnnouncement}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, showAnnouncement: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--jc-accent)]"
                  />
                  <span>Show Top Announcement Strip</span>
                </label>

                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsDraft.wishlistEnabled}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, wishlistEnabled: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--jc-accent)]"
                  />
                  <span>Enable Customer Wishlist</span>
                </label>
              </div>
            </div>

            {/* Owner Payment Methods & Bangladesh Gateway Controls */}
            {(() => {
              const payCfg = normalizePaymentSettings(settingsDraft);
              const updatePaySettings = (
                updater: (prev: typeof payCfg) => typeof payCfg
              ) => {
                setSettingsDraft((prev) => {
                  const current = normalizePaymentSettings(prev);
                  const next = updater(current);
                  const anyOnline =
                    (next.methods.sslcommerz.enabled && next.methods.sslcommerz.visible) ||
                    (next.methods.bkash.enabled && next.methods.bkash.visible) ||
                    (next.methods.nagad.enabled && next.methods.nagad.visible) ||
                    (next.methods.manualVerification.enabled &&
                      next.methods.manualVerification.visible);
                  return {
                    ...prev,
                    onlinePaymentEnabled: anyOnline,
                    paymentSettings: next,
                  };
                });
              };

              return (
                <div className="space-y-4 border-t border-[#F2F0F1] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                        <CreditCard className="h-4 w-4 text-[var(--jc-accent)]" />
                        <span>Payment Methods &amp; Gateway Controls</span>
                      </h3>
                      <p className="mt-0.5 text-[11px] text-[#754C62]">
                        Show, hide, enable, or disable each checkout payment option. Merchant API
                        secrets stay strictly in server environment variables.
                      </p>
                    </div>

                    <select
                      value={payCfg.gatewayMode}
                      onChange={(e) =>
                        updatePaySettings((p) => ({
                          ...p,
                          gatewayMode: e.target.value as PaymentGatewayMode,
                        }))
                      }
                      aria-label="Payment gateway mode"
                      className="min-h-[36px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F]"
                    >
                      <option value="sandbox">Gateway Mode: Sandbox / Testing</option>
                      <option value="production">Gateway Mode: Production (Live)</option>
                    </select>
                  </div>

                  {/* Read-only Server Environment Credential Readiness */}
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-3 text-[11px]">
                    <span className="font-semibold text-[#57243F]">Server Env Readiness:</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-medium ${
                        gatewayReadiness?.sslcommerzConfigured
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                      }`}
                    >
                      SSLCOMMERZ: {gatewayReadiness?.sslcommerzConfigured ? 'Env Ready' : 'Sandbox Only'}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-medium ${
                        gatewayReadiness?.bkashConfigured
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                      }`}
                    >
                      bKash API: {gatewayReadiness?.bkashConfigured ? 'Env Ready' : 'Sandbox Only'}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-medium ${
                        gatewayReadiness?.nagadConfigured
                          ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                          : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                      }`}
                    >
                      Nagad API: {gatewayReadiness?.nagadConfigured ? 'Env Ready' : 'Sandbox Only'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {(
                      [
                        { key: 'cod', title: 'Cash on Delivery (COD)' },
                        { key: 'sslcommerz', title: 'SSLCOMMERZ (Cards & Mobile Banking)' },
                        { key: 'bkash', title: 'bKash Online Checkout' },
                        { key: 'nagad', title: 'Nagad Online Checkout' },
                      ] as const
                    ).map(({ key, title }) => {
                      const methodCfg = payCfg.methods[key];
                      return (
                        <div
                          key={key}
                          className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#57243F]">{title}</span>
                            <div className="flex flex-wrap items-center gap-4">
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#57243F]">
                                <input
                                  type="checkbox"
                                  checked={methodCfg.visible}
                                  onChange={(e) =>
                                    updatePaySettings((p) => ({
                                      ...p,
                                      methods: {
                                        ...p.methods,
                                        [key]: { ...p.methods[key], visible: e.target.checked },
                                      },
                                    }))
                                  }
                                  className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                />
                                <span>Show on Checkout</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#57243F]">
                                <input
                                  type="checkbox"
                                  checked={methodCfg.enabled}
                                  onChange={(e) =>
                                    updatePaySettings((p) => ({
                                      ...p,
                                      methods: {
                                        ...p.methods,
                                        [key]: { ...p.methods[key], enabled: e.target.checked },
                                      },
                                    }))
                                  }
                                  className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                                />
                                <span>Enabled</span>
                              </label>
                            </div>
                          </div>

                          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={methodCfg.label}
                              onChange={(e) =>
                                updatePaySettings((p) => ({
                                  ...p,
                                  methods: {
                                    ...p.methods,
                                    [key]: { ...p.methods[key], label: e.target.value },
                                  },
                                }))
                              }
                              placeholder="Checkout Display Label"
                              className="h-8 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs text-[#57243F]"
                            />
                            <input
                              type="text"
                              value={methodCfg.description}
                              onChange={(e) =>
                                updatePaySettings((p) => ({
                                  ...p,
                                  methods: {
                                    ...p.methods,
                                    [key]: { ...p.methods[key], description: e.target.value },
                                  },
                                }))
                              }
                              placeholder="Customer helper description"
                              className="h-8 rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs text-[#754C62]"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {/* Manual Verification (TrxID) Fallback Control */}
                    <div className="rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#57243F]">
                          Manual bKash / Nagad Transfer (TrxID)
                        </span>
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#57243F]">
                            <input
                              type="checkbox"
                              checked={payCfg.methods.manualVerification.visible}
                              onChange={(e) =>
                                updatePaySettings((p) => ({
                                  ...p,
                                  methods: {
                                    ...p.methods,
                                    manualVerification: {
                                      ...p.methods.manualVerification,
                                      visible: e.target.checked,
                                    },
                                  },
                                }))
                              }
                              className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                            />
                            <span>Show on Checkout</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#57243F]">
                            <input
                              type="checkbox"
                              checked={payCfg.methods.manualVerification.enabled}
                              onChange={(e) =>
                                updatePaySettings((p) => ({
                                  ...p,
                                  methods: {
                                    ...p.methods,
                                    manualVerification: {
                                      ...p.methods.manualVerification,
                                      enabled: e.target.checked,
                                    },
                                  },
                                }))
                              }
                              className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                            />
                            <span>Enabled</span>
                          </label>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-[#754C62]">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={payCfg.methods.manualVerification.bkashEnabled}
                            onChange={(e) =>
                              updatePaySettings((p) => ({
                                ...p,
                                methods: {
                                  ...p.methods,
                                  manualVerification: {
                                    ...p.methods.manualVerification,
                                    bkashEnabled: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                          />
                          <span>Accept Manual bKash TrxID</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={payCfg.methods.manualVerification.nagadEnabled}
                            onChange={(e) =>
                              updatePaySettings((p) => ({
                                ...p,
                                methods: {
                                  ...p.methods,
                                  manualVerification: {
                                    ...p.methods.manualVerification,
                                    nagadEnabled: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                          />
                          <span>Accept Manual Nagad TrxID</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="border-t border-[#F2F0F1] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#57243F]">
                  Social Links &amp; Merchant Numbers
                </h3>
                <Badge variant="success">
                  {adminStatus?.envManaged
                    ? 'Protected by Server Secret'
                    : 'Protected by Owner Hash'}
                </Badge>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="url"
                  placeholder="Instagram URL"
                  value={settingsDraft.socialLinks.instagram ?? ''}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({
                      ...s,
                      socialLinks: { ...s.socialLinks, instagram: e.target.value },
                    }))
                  }
                  className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
                <input
                  type="url"
                  placeholder="Facebook URL"
                  value={settingsDraft.socialLinks.facebook ?? ''}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({
                      ...s,
                      socialLinks: { ...s.socialLinks, facebook: e.target.value },
                    }))
                  }
                  className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                />
                <input
                  type="text"
                  placeholder="bKash Merchant Number"
                  value={settingsDraft.bkashMerchantNumber}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, bkashMerchantNumber: e.target.value }))
                  }
                  className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="Nagad Merchant Number"
                  value={settingsDraft.nagadMerchantNumber}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, nagadMerchantNumber: e.target.value }))
                  }
                  className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
            >
              Save Theme &amp; Settings
            </button>
          </form>

          {/* Reusable Homepage Sections & Backups */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#57243F]">
                  Homepage Reusable Sections
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('homepage')}
                  className="text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
                >
                  Open Full Builder &rarr;
                </button>
              </div>
              <p className="mt-1 text-xs text-[#754C62]">
                Toggle visibility or reorder storefront sections, then save settings on the left.
              </p>

              <ul className="mt-4 divide-y divide-[#F2F0F1]">
                {[...settingsDraft.homepageSections]
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((sec, idx, arr) => (
                    <li
                      key={sec.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <span className="font-medium text-[#57243F]">{sec.label}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveHomepageSection(sec.id, -1)}
                          aria-label={`Move ${sec.label} up`}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={() => handleMoveHomepageSection(sec.id, 1)}
                          aria-label={`Move ${sec.label} down`}
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#E9DCE2] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSettingsDraft((s) => ({
                              ...s,
                              homepageSections: s.homepageSections.map((item) =>
                                item.id === sec.id ? { ...item, enabled: !item.enabled } : item
                              ),
                            }))
                          }
                          className={`rounded border px-2 py-1 text-[10px] font-semibold ${
                            sec.enabled
                              ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                              : 'border-[#E9DCE2] text-[#754C62]'
                          }`}
                        >
                          {sec.enabled ? 'Shown' : 'Hidden'}
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#57243F]">Data Backup &amp; Sync</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#754C62]">
                Export your server-stored catalog, categories, brands, combos, and orders as JSON,
                or sync and reset sample data.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={handleExportJson} className="bg-[#FFF9F5]">
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshAdminStore()}
                  className="bg-[#FFF9F5]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync Server</span>
                </Button>

                <Button variant="destructive" size="sm" onClick={() => void resetDemoData()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reset Demo Data</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingProduct !== undefined && (
        <AdminProductModal
          initialProduct={editingProduct}
          onClose={() => setEditingProduct(undefined)}
          onSave={upsertProduct}
        />
      )}

      {/* Process Order Return & Restock Modal */}
      {returningOrder && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Process return for ${returningOrder.id}`}
        >
          <form
            onSubmit={handleSubmitOrderReturn}
            className="w-full max-w-xl overflow-hidden rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#57243F]">
                  Process Return · {returningOrder.id}
                </h3>
                <p className="text-[11px] text-[#754C62]">
                  Restock sealed products back into batch inventory, or mark opened/damaged items
                  for write-off.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturningOrder(null)}
                aria-label="Close return modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[70vh] space-y-3 overflow-y-auto p-5 text-xs">
              {returnError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 py-2 font-medium text-[#9E3548]"
                >
                  {returnError}
                </div>
              )}

              {returningOrder.items.map((item) => {
                const key = `${item.productId}::${item.variantId}`;
                const returnable = Math.max(0, item.quantity - (item.returnedQuantity ?? 0));
                if (returnable <= 0) return null;
                const draft = returnItemDrafts[key] ?? { quantity: 0, disposition: 'restock' };
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#E9DCE2] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#57243F]">{item.productName}</p>
                        <p className="text-[11px] text-[#754C62] tabular-nums">
                          {item.variantLabel} · Returnable: {returnable} of {item.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-[#754C62]">Qty:</label>
                        <input
                          type="number"
                          min={0}
                          max={returnable}
                          value={draft.quantity}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(returnable, Math.round(Number(e.target.value) || 0))
                            );
                            setReturnItemDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, quantity: val },
                            }));
                          }}
                          className="h-8 w-16 rounded border border-[#E9DCE2] bg-[#FFF9F5] px-2 text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    {draft.quantity > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setReturnItemDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, disposition: 'restock' },
                            }))
                          }
                          className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                            draft.disposition === 'restock'
                              ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                              : 'border-[#E9DCE2] bg-white text-[#754C62]'
                          }`}
                        >
                          Sealed — Restock to Batch
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReturnItemDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, disposition: 'discard' },
                            }))
                          }
                          className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                            draft.disposition === 'discard'
                              ? 'border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548]'
                              : 'border-[#E9DCE2] bg-white text-[#754C62]'
                          }`}
                        >
                          Opened / Damaged — Write Off
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              <div>
                <label className="mb-1 block font-medium text-[#754C62]">
                  Return Reason *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Customer changed mind — factory seal intact"
                  className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E9DCE2] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => setReturningOrder(null)}
                className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-4 text-xs font-semibold text-[#57243F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingReturn}
                className="min-h-[40px] rounded-lg bg-[var(--jc-accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
              >
                {isSavingReturn ? 'Processing...' : 'Confirm Return & Update Stock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>

    {selectedOrder && (
      <AdminOrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        onOpenReturn={(ord) => {
          setSelectedOrderId(null);
          openOrderReturnModal(ord);
        }}
      />
    )}
    </>
  );
}
