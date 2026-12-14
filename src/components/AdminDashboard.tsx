import {
  Award,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Download,
  Droplets,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FolderTree,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  PieChart,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  AdminPermissionKey,
  Order,
  OrderStatus,
  PaymentGatewayMode,
  PaymentStatus,
  Product,
  ProductStatus,
  ReturnDisposition,
  StoreSettings,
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
  getStartingPriceInfo,
  getTotalProductStock,
  productUsesVariants,
  resolveProductStatus,
} from '../utils/productHelpers';
import { AdminBannerManager } from './AdminBannerManager';
import { AdminBrandManager } from './AdminBrandManager';
import { AdminCategoryManager } from './AdminCategoryManager';
import { AdminConfirmDialog } from './AdminConfirmDialog';
import { AdminDeliveryManager } from './AdminDeliveryManager';
import { AdminHomepageManager } from './AdminHomepageManager';
import { AdminInventoryManager } from './AdminInventoryManager';
import { AdminNavigationManager } from './AdminNavigationManager';
import { AdminOrderDetailModal } from './AdminOrderDetailModal';
import { AdminOverviewSection } from './AdminOverviewSection';
import { AdminProductModal } from './AdminProductModal';
import { AdminPromosCombosManager } from './AdminPromosCombosManager';
import { AdminRbacAuditManager } from './AdminRbacAuditManager';
import { AdminReportTab, AdminReportsSection } from './AdminReportsSection';
import { AdminSkinTaxonomyManager } from './AdminSkinTaxonomyManager';
import { AdminThemeBrandingManager } from './AdminThemeBrandingManager';
import { AdminWebsiteCmsManager } from './AdminWebsiteCmsManager';
import { ProductVisual } from './ProductVisual';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';

type AdminSection =
  | 'overview'
  | 'products'
  | 'categories'
  | 'brands'
  | 'skin-types'
  | 'skin-concerns'
  | 'inventory'
  | 'batches'
  | 'orders'
  | 'customers'
  | 'reviews'
  | 'coupons'
  | 'combos'
  | 'homepage-banners'
  | 'navigation'
  | 'pages'
  | 'theme'
  | 'language'
  | 'report-sales'
  | 'report-products'
  | 'report-inventory'
  | 'report-profit'
  | 'settings-general'
  | 'settings-delivery'
  | 'settings-payment'
  | 'settings-notifications'
  | 'settings-rbac'
  | 'settings-audit';

interface SidebarItem {
  id: AdminSection;
  label: string;
  permission: AdminPermissionKey;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

const PAGE_SIZE = 10;

export function AdminDashboard() {
  const {
    snapshot,
    products,
    orders,
    settings,
    isAdminAuthenticated,
    adminActor,
    hasAdminPermission,
    adminStatus,
    gatewayReadiness,
    bootstrapAdmin,
    loginAdmin,
    loginAdminWithEmail,
    logoutAdmin,
    refreshAdminStore,
    refreshAdminReports,
    navigateToView,
    upsertProduct,
    deleteProduct,
    updateOrderStatus,
    processOrderReturn,
    updateSettings,
    openProductPreviewModal,
    resetDemoData,
    showToast,
  } = useStore();

  // Auth form state (in-memory only)
  const [authMethod, setAuthMethod] = useState<'email' | 'passcode'>('email');
  const [staffEmailInput, setStaffEmailInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthBusy, setIsAuthBusy] = useState(false);

  // Shell navigation state
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Products state
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryStatusFilter, setInventoryStatusFilter] = useState<'all' | ProductStatus>('all');
  const [productPage, setProductPage] = useState(1);
  const [editingProduct, setEditingProduct] = useState<Product | null | undefined>(undefined);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);

  // Orders state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderStatus | 'All'>('All');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | 'All'>('All');
  const [orderDateFrom, setOrderDateFrom] = useState('');
  const [orderDateTo, setOrderDateTo] = useState('');
  const [orderPage, setOrderPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Order return modal
  const [returningOrder, setReturningOrder] = useState<Order | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnItemDrafts, setReturnItemDrafts] = useState<
    Record<string, { quantity: number; disposition: ReturnDisposition }>
  >({});
  const [returnError, setReturnError] = useState('');
  const [isSavingReturn, setIsSavingReturn] = useState(false);

  // Website & Settings draft
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(settings);
  const [homepageSubTab, setHomepageSubTab] = useState<'sections' | 'banners'>('sections');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResettingDemo, setIsResettingDemo] = useState(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);

  const canViewProfit = hasAdminPermission('reports.profit');
  const canManageCatalog = hasAdminPermission('catalog.manage');

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  // Sidebar groups strictly filtered by staff RBAC permissions
  const sidebarGroups = useMemo<SidebarGroup[]>(() => {
    const rawGroups: SidebarGroup[] = [
      {
        title: 'Dashboard',
        items: [{ id: 'overview', label: 'Dashboard', permission: 'dashboard.view', icon: LayoutDashboard }],
      },
      {
        title: 'CATALOG',
        items: [
          {
            id: 'products',
            label: 'Products',
            permission: 'catalog.manage',
            icon: Package,
            badge: products.length,
          },
          { id: 'categories', label: 'Categories', permission: 'catalog.manage', icon: FolderTree },
          { id: 'brands', label: 'Brands', permission: 'catalog.manage', icon: Award },
          { id: 'skin-types', label: 'Skin Types', permission: 'catalog.manage', icon: Droplets },
          { id: 'skin-concerns', label: 'Skin Concerns', permission: 'catalog.manage', icon: Sparkles },
          { id: 'inventory', label: 'Inventory', permission: 'inventory.manage', icon: Boxes },
          { id: 'batches', label: 'Batches & Expiry', permission: 'inventory.manage', icon: Layers },
        ],
      },
      {
        title: 'SALES',
        items: [
          {
            id: 'orders',
            label: 'Orders',
            permission: 'orders.manage',
            icon: ShoppingBag,
            badge: orders.length,
          },
          { id: 'customers', label: 'Customers', permission: 'customers.manage', icon: Users },
          { id: 'reviews', label: 'Reviews', permission: 'reviews.manage', icon: MessageSquare },
          { id: 'coupons', label: 'Coupons', permission: 'promotions.manage', icon: Percent },
          { id: 'combos', label: 'Combo Offers', permission: 'promotions.manage', icon: Tag },
        ],
      },
      {
        title: 'WEBSITE',
        items: [
          {
            id: 'homepage-banners',
            label: 'Homepage Banners',
            permission: 'website.manage',
            icon: LayoutTemplate,
          },
          { id: 'navigation', label: 'Navigation Menus', permission: 'website.manage', icon: Menu },
          { id: 'pages', label: 'Pages', permission: 'website.manage', icon: FileText },
          { id: 'theme', label: 'Theme & Appearance', permission: 'website.manage', icon: Palette },
          {
            id: 'language',
            label: 'Language & Translation',
            permission: 'website.manage',
            icon: Globe,
          },
        ],
      },
      {
        title: 'REPORTS',
        items: [
          { id: 'report-sales', label: 'Sales Reports', permission: 'reports.view', icon: TrendingUp },
          { id: 'report-products', label: 'Product Reports', permission: 'reports.view', icon: BarChart3 },
          { id: 'report-inventory', label: 'Inventory Reports', permission: 'reports.view', icon: Boxes },
          { id: 'report-profit', label: 'Profit Reports', permission: 'reports.profit', icon: PieChart },
        ],
      },
      {
        title: 'SETTINGS',
        items: [
          { id: 'settings-general', label: 'General Settings', permission: 'settings.manage', icon: Settings },
          { id: 'settings-delivery', label: 'Delivery Settings', permission: 'settings.manage', icon: Truck },
          { id: 'settings-payment', label: 'Payment Settings', permission: 'settings.manage', icon: CreditCard },
          {
            id: 'settings-notifications',
            label: 'Notification Settings',
            permission: 'settings.manage',
            icon: Bell,
          },
          {
            id: 'settings-rbac',
            label: 'Admin Users & Permissions',
            permission: 'rbac.manage',
            icon: UserCog,
          },
          { id: 'settings-audit', label: 'Audit Logs', permission: 'audit.view', icon: ClipboardList },
        ],
      },
    ];

    return rawGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => hasAdminPermission(item.permission)),
      }))
      .filter((group) => group.items.length > 0);
  }, [hasAdminPermission, products.length, orders.length]);

  const permittedItems = useMemo(
    () => sidebarGroups.flatMap((g) => g.items),
    [sidebarGroups]
  );

  // Automatic fallback route if the current section is not permitted for the active role
  useEffect(() => {
    if (!isAdminAuthenticated || permittedItems.length === 0) return;
    if (!permittedItems.some((item) => item.id === activeSection)) {
      setActiveSection(permittedItems[0].id);
    }
  }, [isAdminAuthenticated, permittedItems, activeSection]);

  const activeNavMeta = useMemo(
    () => permittedItems.find((item) => item.id === activeSection) ?? permittedItems[0],
    [permittedItems, activeSection]
  );

  // Products filtering & pagination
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

  useEffect(() => {
    setProductPage(1);
  }, [inventorySearch, inventoryStatusFilter]);

  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const pagedProducts = useMemo(() => {
    const safePage = Math.min(productPage, totalProductPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, productPage, totalProductPages]);

  // Orders filtering & pagination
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

  useEffect(() => {
    setOrderPage(1);
  }, [orderSearch, orderFilter, paymentStatusFilter, orderDateFrom, orderDateTo]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const pagedOrders = useMemo(() => {
    const safePage = Math.min(orderPage, totalOrderPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, orderPage, totalOrderPages]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) ?? null : null),
    [orders, selectedOrderId]
  );

  // Unauthenticated Staff / Owner Login Screen
  if (!isAdminAuthenticated) {
    const needsBootstrap = adminStatus !== null && !adminStatus.configured;
    const effectiveMode = needsBootstrap ? 'passcode' : authMethod;

    const handleOwnerAuth = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError('');
      setIsAuthBusy(true);
      try {
        if (effectiveMode === 'email' && !needsBootstrap) {
          if (!staffEmailInput.trim() || staffPasswordInput.length < 4) {
            setAuthError('Please enter your staff email and password.');
            return;
          }
          const res = await loginAdminWithEmail(staffEmailInput.trim(), staffPasswordInput);
          if (!res.ok) {
            setAuthError(res.error ?? 'Invalid staff credentials.');
          } else {
            setStaffPasswordInput('');
          }
          return;
        }

        if (passcodeInput.trim().length < 4) {
          setAuthError('Passcode must be at least 4 characters.');
          return;
        }
        if (needsBootstrap && passcodeInput !== confirmPasscodeInput) {
          setAuthError('Passcodes do not match.');
          return;
        }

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
      <section className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <Card className="p-6 shadow-sm sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]">
            {needsBootstrap ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <KeyRound className="h-5 w-5" />
            )}
          </div>
          <p className="mt-4 text-xs font-medium text-[var(--jc-accent)]">
            {needsBootstrap ? 'First-Run Security Setup' : 'Staff & Store Operations'}
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#57243F]">
            {needsBootstrap ? 'Claim Owner Portal' : 'Juniha Care Admin'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#754C62]">
            {needsBootstrap
              ? 'No owner passcode has been set yet. Create your Super Admin passcode below to claim and unlock the dashboard.'
              : 'Sign in with your assigned staff email & password or the store owner passcode.'}
          </p>

          {!needsBootstrap && (
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('email');
                  setAuthError('');
                }}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  authMethod === 'email'
                    ? 'bg-[#57243F] text-white'
                    : 'text-[#754C62] hover:text-[#57243F]'
                }`}
              >
                Staff Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('passcode');
                  setAuthError('');
                }}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  authMethod === 'passcode'
                    ? 'bg-[#57243F] text-white'
                    : 'text-[#754C62] hover:text-[#57243F]'
                }`}
              >
                Owner Passcode
              </button>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#E9A3BD] bg-[var(--jc-accent-wash)] px-3.5 py-2.5 text-xs font-medium text-[#8C223D]"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleOwnerAuth} className="mt-5 space-y-3">
            {effectiveMode === 'email' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Staff Email Address
                  </label>
                  <Input
                    type="email"
                    required
                    value={staffEmailInput}
                    onChange={(e) => setStaffEmailInput(e.target.value)}
                    placeholder="staff@junihacare.com"
                    className="min-h-[44px] text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#754C62]">
                    Staff Password
                  </label>
                  <Input
                    type="password"
                    required
                    minLength={4}
                    value={staffPasswordInput}
                    onChange={(e) => setStaffPasswordInput(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-[44px] text-sm"
                  />
                </div>
              </>
            ) : (
              <>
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
              </>
            )}

            <Button type="submit" size="lg" disabled={isAuthBusy} className="w-full">
              {isAuthBusy
                ? 'Verifying...'
                : needsBootstrap
                ? 'Set Owner Passcode & Unlock'
                : 'Sign In to Dashboard'}
            </Button>
          </form>
        </Card>
      </section>
    );
  }

  // Handlers
  const selectSection = (section: AdminSection) => {
    setActiveSection(section);
    setMobileDrawerOpen(false);
    if (
      section === 'theme' ||
      section === 'navigation' ||
      section === 'homepage-banners' ||
      section === 'settings-general' ||
      section === 'settings-payment'
    ) {
      setSettingsDraft(settings);
    }
  };

  const handleRefreshAll = async () => {
    setIsRefreshingAll(true);
    try {
      await Promise.all([
        refreshAdminStore(),
        hasAdminPermission('dashboard.view') || hasAdminPermission('reports.view')
          ? refreshAdminReports()
          : Promise.resolve(),
      ]);
      showToast('Dashboard data refreshed', 'success');
    } finally {
      setIsRefreshingAll(false);
    }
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

  const renderSidebarNav = (isMobile: boolean) => (
    <nav aria-label="Admin sidebar navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {sidebarGroups.map((group) => (
        <div key={group.title}>
          {(!sidebarCollapsed || isMobile) && (
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8A6779]">
              {group.title}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => selectSection(item.id)}
                    title={sidebarCollapsed && !isMobile ? item.label : undefined}
                    className={`flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#57243F] text-white shadow-xs'
                        : 'text-[#57243F] hover:bg-[#FFF9F5] hover:text-[var(--jc-accent)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {(!sidebarCollapsed || isMobile) && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </span>
                    {(!sidebarCollapsed || isMobile) && typeof item.badge === 'number' && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#F8DDE9]/70 text-[#57243F]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div
        className={`mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1440px] bg-[#FFF9F5] ${
          selectedOrder ? 'print:hidden' : ''
        }`}
      >
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col border-r border-[#E9DCE2] bg-white transition-all duration-200 lg:flex ${
            sidebarCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div className="flex h-16 items-center justify-between border-b border-[#E9DCE2] px-4">
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate font-editorial text-lg font-semibold text-[#57243F]">
                  {settings.storeName}
                </p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
                  Staff Admin
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:border-[var(--jc-accent)]"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>
          {renderSidebarNav(false)}
        </aside>

        {/* Mobile Slide-Over Sidebar Drawer */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-[#57243F]/45 backdrop-blur-xs lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileDrawerOpen(false);
            }}
          >
            <aside className="flex h-full w-72 max-w-[85vw] flex-col border-r border-[#E9DCE2] bg-white shadow-2xl">
              <div className="flex h-16 items-center justify-between border-b border-[#E9DCE2] px-4">
                <div>
                  <p className="font-editorial text-lg font-semibold text-[#57243F]">
                    {settings.storeName}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
                    Staff Admin
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderSidebarNav(true)}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky Top Bar */}
          <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DCE2] bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open admin menu"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:border-[var(--jc-accent)] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-editorial text-xl font-semibold text-[#57243F] sm:text-2xl">
                    {activeNavMeta?.label ?? 'Dashboard'}
                  </h1>
                  {adminActor && (
                    <span className="inline-flex items-center rounded-full border border-[#E9A3BD] bg-[#F8DDE9]/75 px-2.5 py-0.5 text-[10px] font-semibold text-[#57243F]">
                      {adminActor.name} · {adminActor.role}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigateToView('home')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">View Storefront</span>
              </button>

              {canManageCatalog && (
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--jc-accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Product</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                disabled={isRefreshingAll}
                aria-label="Refresh dashboard data"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={logoutAdmin}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </header>

          {/* Module Body */}
          <main className="flex-1 p-4 sm:p-6">
            {/* 1. DASHBOARD OVERVIEW */}
            {activeSection === 'overview' && (
              <AdminOverviewSection
                onNavigateOrders={() => selectSection('orders')}
                onNavigateInventory={() => selectSection('inventory')}
                onSelectOrder={(orderId) => {
                  setSelectedOrderId(orderId);
                  selectSection('orders');
                }}
              />
            )}

            {/* 2. CATALOG: PRODUCTS */}
            {activeSection === 'products' && (
              <div className="space-y-4">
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
                        <th className="px-4 py-3 font-semibold">
                          {canViewProfit ? 'Selling & Staff Cost' : 'Selling Price'}
                        </th>
                        <th className="px-4 py-3 font-semibold">Total Stock</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F2F0F1]">
                      {pagedProducts.map((product) => {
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
                              {canViewProfit && typeof staffCost === 'number' && (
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
                                  onClick={() => setConfirmDeleteProduct(product)}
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

                {totalProductPages > 1 && (
                  <div className="flex items-center justify-between text-xs text-[#754C62]">
                    <span className="tabular-nums">
                      Page {Math.min(productPage, totalProductPages)} of {totalProductPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={productPage <= 1}
                        onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-semibold text-[#57243F] disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={productPage >= totalProductPages}
                        onClick={() => setProductPage((p) => Math.min(totalProductPages, p + 1))}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-semibold text-[#57243F] disabled:opacity-40"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CATALOG: CATEGORIES, BRANDS, SKIN TYPES, SKIN CONCERNS, INVENTORY, BATCHES */}
            {activeSection === 'categories' && <AdminCategoryManager />}
            {activeSection === 'brands' && <AdminBrandManager />}
            {activeSection === 'skin-types' && (
              <AdminSkinTaxonomyManager initialMode="skin-types" />
            )}
            {activeSection === 'skin-concerns' && (
              <AdminSkinTaxonomyManager initialMode="skin-concerns" />
            )}
            {activeSection === 'inventory' && <AdminInventoryManager initialSubTab="skus" />}
            {activeSection === 'batches' && <AdminInventoryManager initialSubTab="batches" />}

            {/* SALES: ORDERS */}
            {activeSection === 'orders' && (
              <div className="space-y-4">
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
                      onChange={(e) =>
                        setPaymentStatusFilter(e.target.value as PaymentStatus | 'All')
                      }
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
                        {pagedOrders.map((ord) => {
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
                                <p className="text-[11px] text-[#754C62]">
                                  {ord.items.length} item(s)
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-semibold text-[#57243F]">
                                  {ord.customer.fullName}
                                </p>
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

                {totalOrderPages > 1 && (
                  <div className="flex items-center justify-between text-xs text-[#754C62]">
                    <span className="tabular-nums">
                      Page {Math.min(orderPage, totalOrderPages)} of {totalOrderPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={orderPage <= 1}
                        onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-semibold text-[#57243F] disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={orderPage >= totalOrderPages}
                        onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-semibold text-[#57243F] disabled:opacity-40"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SALES: CUSTOMERS, REVIEWS, COUPONS, COMBOS */}
            {activeSection === 'customers' && <AdminRbacAuditManager mode="customers" />}
            {activeSection === 'reviews' && <AdminRbacAuditManager mode="reviews" />}
            {activeSection === 'coupons' && <AdminPromosCombosManager mode="coupons" />}
            {activeSection === 'combos' && <AdminPromosCombosManager mode="combos" />}

            {/* WEBSITE: HOMEPAGE BANNERS */}
            {activeSection === 'homepage-banners' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 border-b border-[#E9DCE2] pb-3">
                  <button
                    type="button"
                    onClick={() => setHomepageSubTab('sections')}
                    className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                      homepageSubTab === 'sections'
                        ? 'bg-[#57243F] text-white'
                        : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
                    }`}
                  >
                    Homepage Sections
                  </button>
                  <button
                    type="button"
                    onClick={() => setHomepageSubTab('banners')}
                    className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                      homepageSubTab === 'banners'
                        ? 'bg-[#57243F] text-white'
                        : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
                    }`}
                  >
                    Storefront Banners ({settingsDraft.banners?.length ?? 0})
                  </button>
                </div>

                {homepageSubTab === 'sections' ? (
                  <AdminHomepageManager
                    settingsDraft={settingsDraft}
                    setSettingsDraft={setSettingsDraft}
                    onSaveSettings={async () => {
                      await updateSettings(settingsDraft);
                    }}
                    onGoToNavigation={() => selectSection('navigation')}
                  />
                ) : (
                  <AdminBannerManager
                    settingsDraft={settingsDraft}
                    setSettingsDraft={setSettingsDraft}
                    onSaveSettings={async (next) => {
                      await updateSettings(next ?? settingsDraft);
                    }}
                  />
                )}
              </div>
            )}

            {/* WEBSITE: NAVIGATION MENUS */}
            {activeSection === 'navigation' && (
              <AdminNavigationManager
                settingsDraft={settingsDraft}
                setSettingsDraft={setSettingsDraft}
                onSaveSettings={async (next) => {
                  await updateSettings(next ?? settingsDraft);
                }}
              />
            )}

            {/* WEBSITE: PAGES */}
            {activeSection === 'pages' && <AdminWebsiteCmsManager mode="pages" />}

            {/* WEBSITE: THEME & APPEARANCE */}
            {activeSection === 'theme' && (
              <AdminThemeBrandingManager
                settingsDraft={settingsDraft}
                setSettingsDraft={setSettingsDraft}
                onSaveSettings={async (next) => {
                  await updateSettings(next ?? settingsDraft);
                }}
              />
            )}

            {/* WEBSITE: LANGUAGE & TRANSLATION */}
            {activeSection === 'language' && <AdminWebsiteCmsManager mode="language" />}

            {/* REPORTS */}
            {(activeSection === 'report-sales' ||
              activeSection === 'report-products' ||
              activeSection === 'report-inventory' ||
              activeSection === 'report-profit') && (
              <AdminReportsSection
                activeReport={
                  activeSection === 'report-products'
                    ? 'products'
                    : activeSection === 'report-inventory'
                    ? 'inventory'
                    : activeSection === 'report-profit'
                    ? 'profit'
                    : 'sales'
                }
                onChangeReport={(tab: AdminReportTab) => {
                  const target: AdminSection =
                    tab === 'products'
                      ? 'report-products'
                      : tab === 'inventory'
                      ? 'report-inventory'
                      : tab === 'profit'
                      ? 'report-profit'
                      : 'report-sales';
                  selectSection(target);
                }}
              />
            )}

            {/* SETTINGS: GENERAL */}
            {activeSection === 'settings-general' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void updateSettings(settingsDraft);
                  }}
                  className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-6 lg:col-span-7"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#57243F]">
                      General Store Contact &amp; Merchant Settings
                    </h2>
                    <Badge variant="success">
                      {adminStatus?.envManaged
                        ? 'Protected by Server Secret'
                        : 'Protected by Owner Hash'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                        Support Phone
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.supportPhone}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, supportPhone: e.target.value }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Support Email
                      </label>
                      <input
                        type="email"
                        value={settingsDraft.supportEmail}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, supportEmail: e.target.value }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Default Low-Stock Alert Threshold
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={settingsDraft.defaultLowStockThreshold ?? 5}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            defaultLowStockThreshold: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Showroom / Studio Address
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.showroomAddress}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, showroomAddress: e.target.value }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        bKash Merchant Number
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.bkashMerchantNumber}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, bkashMerchantNumber: e.target.value }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#754C62]">
                        Nagad Merchant Number
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.nagadMerchantNumber}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, nagadMerchantNumber: e.target.value }))
                        }
                        className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
                  >
                    Save General Settings
                  </button>
                </form>

                <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-6 lg:col-span-5">
                  <h2 className="text-sm font-semibold text-[#57243F]">Data Backup &amp; Sync</h2>
                  <p className="text-xs leading-relaxed text-[#754C62]">
                    Export your server-stored catalog, categories, brands, combos, and orders as
                    JSON, synchronize live store state, or safely reset sandbox demo records.
                  </p>

                  <div className="flex flex-wrap gap-2.5 pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExportJson}
                      className="bg-[#FFF9F5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export JSON</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRefreshAll()}
                      className="bg-[#FFF9F5]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Sync Server</span>
                    </Button>

                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setConfirmResetOpen(true)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Reset Demo Data</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* SETTINGS: DELIVERY */}
            {activeSection === 'settings-delivery' && <AdminDeliveryManager />}

            {/* SETTINGS: PAYMENT */}
            {activeSection === 'settings-payment' &&
              (() => {
                const payCfg = normalizePaymentSettings(settingsDraft);
                const updatePaySettings = (updater: (prev: typeof payCfg) => typeof payCfg) => {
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
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void updateSettings(settingsDraft);
                    }}
                    className="max-w-4xl space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                          <CreditCard className="h-4 w-4 text-[var(--jc-accent)]" />
                          <span>Payment Methods &amp; Bangladesh Gateway Controls</span>
                        </h2>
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
                        className="min-h-[38px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F]"
                      >
                        <option value="sandbox">Gateway Mode: Sandbox / Testing</option>
                        <option value="production">Gateway Mode: Production (Live)</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-3 text-[11px]">
                      <span className="font-semibold text-[#57243F]">Server Env Readiness:</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-medium ${
                          gatewayReadiness?.sslcommerzConfigured
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                        }`}
                      >
                        SSLCOMMERZ:{' '}
                        {gatewayReadiness?.sslcommerzConfigured ? 'Env Ready' : 'Sandbox Only'}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-medium ${
                          gatewayReadiness?.bkashConfigured
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                        }`}
                      >
                        bKash API:{' '}
                        {gatewayReadiness?.bkashConfigured ? 'Env Ready' : 'Sandbox Only'}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-medium ${
                          gatewayReadiness?.nagadConfigured
                            ? 'border-[#C5DEC9] bg-[#F1F8F2] text-[#2F633B]'
                            : 'border-[#E8CBAF] bg-[#FFF5EC] text-[#875325]'
                        }`}
                      >
                        Nagad API:{' '}
                        {gatewayReadiness?.nagadConfigured ? 'Env Ready' : 'Sandbox Only'}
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

                    <button
                      type="submit"
                      className="min-h-[42px] rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
                    >
                      Save Payment Settings
                    </button>
                  </form>
                );
              })()}

            {/* SETTINGS: NOTIFICATIONS, RBAC, AUDIT */}
            {activeSection === 'settings-notifications' && (
              <AdminWebsiteCmsManager mode="notifications" />
            )}
            {activeSection === 'settings-rbac' && <AdminRbacAuditManager mode="rbac" />}
            {activeSection === 'settings-audit' && <AdminRbacAuditManager mode="audit" />}
          </main>
        </div>
      </div>

      {/* Product Editor Modal */}
      {editingProduct !== undefined && (
        <AdminProductModal
          initialProduct={editingProduct}
          onClose={() => setEditingProduct(undefined)}
          onSave={upsertProduct}
        />
      )}

      {/* Delete Product Confirmation Modal */}
      <AdminConfirmDialog
        open={Boolean(confirmDeleteProduct)}
        title={`Delete ${confirmDeleteProduct?.name ?? 'Product'}?`}
        description="This removes the product from your active catalog. Existing historical order snapshots remain intact."
        confirmLabel="Delete Product"
        busy={isDeletingProduct}
        onCancel={() => setConfirmDeleteProduct(null)}
        onConfirm={async () => {
          if (!confirmDeleteProduct) return;
          setIsDeletingProduct(true);
          try {
            await deleteProduct(confirmDeleteProduct.id);
            setConfirmDeleteProduct(null);
          } finally {
            setIsDeletingProduct(false);
          }
        }}
      />

      {/* Reset Demo Data Confirmation Modal */}
      <AdminConfirmDialog
        open={confirmResetOpen}
        title="Reset Store to Seeded Demo Data?"
        description="All custom products, test orders, coupons, and theme edits in this sandbox will be replaced with the original seeded Juniha Care catalog."
        confirmLabel="Reset Store Data"
        busy={isResettingDemo}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={async () => {
          setIsResettingDemo(true);
          try {
            await resetDemoData();
            setConfirmResetOpen(false);
          } finally {
            setIsResettingDemo(false);
          }
        }}
      />

      {/* Order Detail & Invoice Modal */}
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
                  <div key={key} className="rounded-xl border border-[#E9DCE2] bg-white p-3.5">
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
    </>
  );
}
