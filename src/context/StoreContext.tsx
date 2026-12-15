import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DEFAULT_HOMEPAGE_SECTIONS, SEED_SETTINGS } from '../data/seedCatalog';
import { Locale, TRANSLATIONS, TranslationDictionary } from '../i18n/translations';
import {
  AdminStatusResponse,
  ApiError,
  apiClient,
  AuditLogsPageResponse,
  BrandReferencesResponse,
  CategoryReferencesResponse,
  InitiateGatewayResponse,
  MediaPresignResponse,
  PaymentGatewayReadinessResponse,
} from '../services/apiClient';
import {
  PlaceOrderInput,
  storeRepository,
} from '../services/repository';
import {
  AdminPermissionKey,
  AdminReportsResponse,
  AdminRole,
  AdminUserPublic,
  AuditCategory,
  BrandRecord,
  CartItem,
  CartValidationResult,
  CatalogFilters,
  CategoryRecord,
  ComboOffer,
  CustomerAccount,
  CustomerAccountStatus,
  DeliveryZone,
  HomepageSectionConfig,
  HomepageSectionId,
  InventoryBatch,
  Order,
  OrderReturnRecord,
  OrderStatus,
  PaymentFlow,
  PaymentProvider,
  PaymentStatus,
  Product,
  ProductReview,
  PromoCode,
  PurchaseStockEntry,
  ReturnDisposition,
  SavedCustomerAddress,
  SkinConcern,
  SkinConcernRecord,
  SkinType,
  SkinTypeRecord,
  StockMovement,
  StoreSettings,
  StoreSnapshot,
  StoreView,
} from '../types/store';
import { normalizeBrandSlug, sortBrands } from '../utils/brandHelpers';
import { normalizeCategorySlug } from '../utils/categoryTree';
import {
  getActiveDeliveryZones,
  getNormalizedDeliveryZones,
} from '../utils/deliveryHelpers';
import { normalizePaymentSettings } from '../utils/paymentHelpers';
import {
  getProductVariantOrDefault,
  isProductPubliclyVisible,
} from '../utils/productHelpers';
import {
  buildComboCartAdditions,
  computeComboSavingsForCart,
  evaluatePromoCode,
  isDateWindowActive,
} from '../utils/promoHelpers';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hasAdminPermission as checkAdminPermission,
} from '../utils/rbacHelpers';
import { normalizeTaxonomySlug, sortSkinTaxonomy } from '../utils/skinTaxonomyHelpers';
import {
  isSafeNavigationHref,
  normalizeThemeSettings,
  pickLocalized,
  themeColorsToCssVars,
} from '../utils/websiteHelpers';
import type { StaticPageKey, ThemeColorsConfig } from '../types/store';

export interface HydratedCartItem {
  item: CartItem;
  product: Product;
  variant: Product['variants'][number];
  lineTotalBdt: number;
}

interface ToastState {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}

export type AsyncOrderResult =
  | { ok: true; order: Order }
  | { ok: false; error: string };

export type ProductMutationResult =
  | { ok: true; product: Product }
  | { ok: false; error: string };

export type CategoryMutationResult =
  | { ok: true; category: CategoryRecord }
  | { ok: false; error: string };

export type CategoryDeleteResult =
  | { ok: true }
  | { ok: false; error: string; references?: CategoryReferencesResponse };

export type BrandMutationResult =
  | { ok: true; brand: BrandRecord }
  | { ok: false; error: string };

export type BrandDeleteResult =
  | { ok: true }
  | { ok: false; error: string; references?: BrandReferencesResponse };

export type SkinTypeMutationResult =
  | { ok: true; skinType: SkinTypeRecord }
  | { ok: false; error: string };

export type SkinConcernMutationResult =
  | { ok: true; skinConcern: SkinConcernRecord }
  | { ok: false; error: string };

export type TaxonomyDeleteResult =
  | { ok: true }
  | { ok: false; error: string; productCount?: number };

export type InventoryMutationResult =
  | { ok: true }
  | { ok: false; error: string };

export type ReviewMutationResult =
  | { ok: true; review: ProductReview }
  | { ok: false; error: string };

const CUSTOMER_PROFILE_KEY = 'juniha_care_customer_profile_v1';
const RECENTLY_VIEWED_KEY = 'juniha_care_recently_viewed_v1';

const SIMPLE_PATH_TO_VIEW: Record<string, StoreView> = {
  '/': 'home',
  '/shop': 'shop',
  '/categories': 'categories',
  '/skin-types': 'skin-types',
  '/skin-concerns': 'skin-concerns',
  '/brands': 'brands',
  '/combos': 'combos',
  '/new-arrivals': 'new-arrivals',
  '/best-sellers': 'best-sellers',
  '/search': 'search',
  '/wishlist': 'wishlist',
  '/skin-guide': 'skin-guide',
  '/track-order': 'track-order',
  '/about': 'about',
  '/contact': 'contact',
  '/faq': 'faq',
  '/privacy': 'privacy',
  '/terms': 'terms',
  '/shipping': 'shipping',
  '/returns': 'returns',
  '/admin': 'admin',
};

function parseRouteFromPathname(pathname: string): {
  view: StoreView;
  categorySlug: string | null;
  brandSlug: string | null;
  skinTypeSlug: string | null;
  skinConcernSlug: string | null;
  productSlug: string | null;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const prodMatch = /^\/products\/([^/]+)$/i.exec(clean);
  if (prodMatch) {
    return {
      view: 'shop',
      categorySlug: null,
      brandSlug: null,
      skinTypeSlug: null,
      skinConcernSlug: null,
      productSlug: decodeURIComponent(prodMatch[1]).toLowerCase(),
    };
  }
  const catMatch = /^\/categories\/([^/]+)$/i.exec(clean);
  if (catMatch) {
    return {
      view: 'category-detail',
      categorySlug: decodeURIComponent(catMatch[1]).toLowerCase(),
      brandSlug: null,
      skinTypeSlug: null,
      skinConcernSlug: null,
      productSlug: null,
    };
  }
  const brandMatch = /^\/brands\/([^/]+)$/i.exec(clean);
  if (brandMatch) {
    return {
      view: 'brand-detail',
      categorySlug: null,
      brandSlug: decodeURIComponent(brandMatch[1]).toLowerCase(),
      skinTypeSlug: null,
      skinConcernSlug: null,
      productSlug: null,
    };
  }
  const skinTypeMatch = /^\/skin-types\/([^/]+)$/i.exec(clean);
  if (skinTypeMatch) {
    return {
      view: 'skin-type-detail',
      categorySlug: null,
      brandSlug: null,
      skinTypeSlug: decodeURIComponent(skinTypeMatch[1]).toLowerCase(),
      skinConcernSlug: null,
      productSlug: null,
    };
  }
  const skinConcernMatch = /^\/skin-concerns\/([^/]+)$/i.exec(clean);
  if (skinConcernMatch) {
    return {
      view: 'skin-concern-detail',
      categorySlug: null,
      brandSlug: null,
      skinTypeSlug: null,
      skinConcernSlug: decodeURIComponent(skinConcernMatch[1]).toLowerCase(),
      productSlug: null,
    };
  }
  const simple = SIMPLE_PATH_TO_VIEW[clean.toLowerCase()];
  if (simple) {
    return {
      view: simple,
      categorySlug: null,
      brandSlug: null,
      skinTypeSlug: null,
      skinConcernSlug: null,
      productSlug: null,
    };
  }
  return {
    view: 'home',
    categorySlug: null,
    brandSlug: null,
    skinTypeSlug: null,
    skinConcernSlug: null,
    productSlug: null,
  };
}

function pushPath(path: string) {
  try {
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
  } catch {
    // Ignore history restriction in sandboxed environments
  }
}

interface StoreContextValue {
  isCatalogLoading: boolean;
  snapshot: StoreSnapshot;
  products: Product[];
  activeProducts: Product[];
  categories: CategoryRecord[];
  activeCategories: CategoryRecord[];
  brands: BrandRecord[];
  activeBrands: BrandRecord[];
  skinTypes: SkinTypeRecord[];
  activeSkinTypes: SkinTypeRecord[];
  skinConcerns: SkinConcernRecord[];
  activeSkinConcerns: SkinConcernRecord[];
  combos: ComboOffer[];
  activeCombos: ComboOffer[];
  orders: Order[];
  customerOrders: Order[];
  recentOrderIds: string[];
  inventoryBatches: InventoryBatch[];
  purchaseEntries: PurchaseStockEntry[];
  stockMovements: StockMovement[];
  returnRecords: OrderReturnRecord[];
  promos: PromoCode[];
  reviews: ProductReview[];
  activeReviews: ProductReview[];
  settings: StoreSettings;
  locale: Locale;
  banglaEnabled: boolean;
  setLocale: (loc: Locale) => void;
  t: TranslationDictionary;
  themePreviewColors: ThemeColorsConfig | null;
  setThemePreviewColors: (colors: ThemeColorsConfig | null) => void;
  cart: CartItem[];
  hydratedCart: HydratedCartItem[];
  cartCount: number;
  cartSubtotalBdt: number;
  comboSavingsBdt: number;
  guestSessionId: string;
  cartValidation: CartValidationResult | null;
  isValidatingCart: boolean;
  selectedDeliveryZone: string;
  setSelectedDeliveryZone: (zone: string) => void;
  revalidateCart: (
    promoCode?: string,
    zoneOverride?: string,
    itemsOverride?: CartItem[],
    customerPhoneOverride?: string
  ) => Promise<CartValidationResult | null>;
  wishlist: string[];
  recentlyViewedIds: string[];
  recentlyViewedProducts: Product[];
  trackProductView: (productId: string) => void;
  activeCustomer: CustomerAccount | null;
  isAccountOpen: boolean;
  setIsAccountOpen: (open: boolean) => void;
  signInCustomer: (phone: string, password?: string) => Promise<boolean>;
  registerCustomer: (input: {
    fullName: string;
    phone: string;
    email?: string;
    password?: string;
    savedZone: DeliveryZone;
    savedDistrict?: string;
    savedArea: string;
    savedAddress: string;
  }) => Promise<CustomerAccount | null>;
  updateCustomerProfile: (payload: {
    fullName: string;
    email?: string;
    phone?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: true; customer: CustomerAccount } | { ok: false; error: string }>;
  requestPasswordReset: (
    phone: string
  ) => Promise<{ ok: true; message: string; resetCodePreview?: string } | { ok: false; error: string }>;
  confirmPasswordReset: (payload: {
    phone: string;
    code: string;
    newPassword: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  saveCustomerAddress: (
    address: Omit<SavedCustomerAddress, 'id'> & { id?: string }
  ) => Promise<CustomerAccount | null>;
  deleteCustomerAddress: (addressId: string) => Promise<CustomerAccount | null>;
  signOutCustomer: () => void;
  activeView: StoreView;
  setActiveView: (view: StoreView) => void;
  navigateToView: (view: StoreView) => void;
  navigateToTarget: (target?: string) => void;
  selectedCategorySlug: string | null;
  selectedBrandSlug: string | null;
  selectedBrandName: string | null;
  selectedSkinTypeSlug: string | null;
  selectedSkinConcernSlug: string | null;
  selectedSkinType: SkinType | null;
  selectedSkinConcern: SkinConcern | null;
  searchPageQuery: string;
  setSearchPageQuery: (query: string) => void;
  openCategoryBySlug: (slug: string) => void;
  openCategoryDetail: (slugOrName: string) => void;
  openBrandBySlug: (slug: string) => void;
  openBrandDetail: (slugOrName: string) => void;
  openSkinTypeBySlug: (slug: string) => void;
  openSkinTypeDetail: (skinTypeOrSlug: SkinType) => void;
  openSkinConcernBySlug: (slug: string) => void;
  openSkinConcernDetail: (concernOrSlug: SkinConcern) => void;
  openSearchResults: (query?: string) => void;
  filters: CatalogFilters;
  setFilters: React.Dispatch<React.SetStateAction<CatalogFilters>>;
  resetFilters: () => void;
  browseByCategory: (category: string) => void;
  browseByBrand: (brand: string) => void;
  browseBySkinProfile: (skinType?: SkinType | 'All', concern?: SkinConcern | 'All') => void;
  selectedProduct: Product | null;
  isPreviewModal: boolean;
  openProductModal: (productId: string) => void;
  openProductPreviewModal: (product: Product) => void;
  closeProductModal: () => void;
  savedOnly: boolean;
  setSavedOnly: React.Dispatch<React.SetStateAction<boolean>>;
  openWishlistView: () => void;
  openCatalogView: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  trackedOrderQuery: string;
  setTrackedOrderQuery: (query: string) => void;
  trackedOrderPhone: string;
  setTrackedOrderPhone: (phone: string) => void;
  openOrderTracker: (orderId?: string, phone?: string) => void;
  addToCart: (productId: string, variantId: string, quantity?: number) => boolean;
  buyNow: (productId: string, variantId: string, quantity?: number) => boolean;
  addComboToCart: (combo: ComboOffer) => boolean;
  updateCartQuantity: (productId: string, variantId: string, quantity: number) => void;
  removeFromCart: (productId: string, variantId: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;
  placeOrder: (
    input: Omit<PlaceOrderInput, 'cart' | 'comboSavingsBdt'> & {
      paymentFlow?: PaymentFlow;
      paymentProvider?: PaymentProvider;
    }
  ) => Promise<AsyncOrderResult>;
  initiateGatewayPayment: (
    orderId: string,
    provider?: 'sslcommerz' | 'bkash' | 'nagad'
  ) => Promise<{ ok: true; session: InitiateGatewayResponse } | { ok: false; error: string }>;
  authorizeSandboxPayment: (payload: {
    transactionId: string;
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    initSignature: string;
    outcome: 'Paid' | 'Failed' | 'Cancelled';
    cancelOrderOnFailure?: boolean;
    failureReason?: string;
  }) => Promise<AsyncOrderResult>;
  cancelCustomerOrder: (
    orderId: string,
    phone: string,
    reason: string
  ) => Promise<AsyncOrderResult>;
  validatePromo: (code: string) => {
    valid: boolean;
    discountBdt: number;
    message: string;
    promo?: PromoCode;
  };
  submitProductReview: (
    productId: string,
    payload: {
      authorName: string;
      location?: string;
      rating: number;
      title?: string;
      comment: string;
      skinType?: string;
      orderId?: string;
      customerPhone?: string;
      images?: string[];
    }
  ) => Promise<ReviewMutationResult>;
  moderateReview: (
    reviewId: string,
    patch: { active?: boolean; featuredOnHome?: boolean }
  ) => Promise<boolean>;
  deleteReview: (reviewId: string) => Promise<boolean>;
  // Admin capabilities (Bearer token kept strictly in React state memory)
  isAdminAuthenticated: boolean;
  adminActor: AdminUserPublic | null;
  adminPermissions: AdminPermissionKey[];
  hasAdminPermission: (permission: AdminPermissionKey) => boolean;
  adminUsers: AdminUserPublic[];
  rolePermissions: Record<AdminRole, AdminPermissionKey[]>;
  adminReports: AdminReportsResponse | null;
  auditLogsPage: AuditLogsPageResponse | null;
  adminStatus: AdminStatusResponse | null;
  gatewayReadiness: PaymentGatewayReadinessResponse | null;
  refreshAdminStatus: () => Promise<void>;
  refreshAdminStore: () => Promise<void>;
  refreshAdminReports: () => Promise<void>;
  refreshAuditLogs: (params?: {
    category?: AuditCategory | 'all';
    search?: string;
    page?: number;
    pageSize?: number;
  }) => Promise<void>;
  bootstrapAdmin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  loginAdmin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  loginAdminWithEmail: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logoutAdmin: () => void;
  updateCustomerStatus: (
    customerId: string,
    accountStatus: CustomerAccountStatus
  ) => Promise<boolean>;
  upsertAdminUser: (payload: {
    id?: string;
    name: string;
    email: string;
    role: AdminRole;
    active: boolean;
    password?: string;
    customPermissions?: AdminPermissionKey[];
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteAdminUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  saveRolePermissions: (
    rolePermissions: Partial<Record<AdminRole, AdminPermissionKey[]>>
  ) => Promise<{ ok: boolean; error?: string }>;
  upsertProduct: (product: Product) => Promise<ProductMutationResult>;
  deleteProduct: (productId: string) => Promise<void>;
  upsertCategory: (cat: CategoryRecord) => Promise<CategoryMutationResult>;
  getCategoryReferences: (catId: string) => Promise<CategoryReferencesResponse | null>;
  assignCategoryProducts: (catId: string, productIds: string[]) => Promise<boolean>;
  resolveCategoryRemoval: (
    catId: string,
    mode: 'deactivate' | 'reassign',
    targetCategoryId?: string
  ) => Promise<boolean>;
  deleteCategory: (catId: string) => Promise<CategoryDeleteResult>;
  upsertBrand: (brand: BrandRecord) => Promise<BrandMutationResult>;
  getBrandReferences: (brandId: string) => Promise<BrandReferencesResponse | null>;
  assignBrandProducts: (brandId: string, productIds: string[]) => Promise<boolean>;
  resolveBrandRemoval: (
    brandId: string,
    mode: 'deactivate' | 'archive' | 'unarchive' | 'reassign',
    targetBrandId?: string
  ) => Promise<boolean>;
  deleteBrand: (brandId: string) => Promise<BrandDeleteResult>;
  upsertSkinType: (skinType: SkinTypeRecord) => Promise<SkinTypeMutationResult>;
  assignSkinTypeProducts: (skinTypeId: string, productIds: string[]) => Promise<boolean>;
  deleteSkinType: (skinTypeId: string) => Promise<TaxonomyDeleteResult>;
  upsertSkinConcern: (skinConcern: SkinConcernRecord) => Promise<SkinConcernMutationResult>;
  assignSkinConcernProducts: (concernId: string, productIds: string[]) => Promise<boolean>;
  deleteSkinConcern: (concernId: string) => Promise<TaxonomyDeleteResult>;
  upsertCombo: (combo: ComboOffer) => Promise<void>;
  deleteCombo: (comboId: string) => Promise<void>;
  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, note?: string) => Promise<void>;
  updateOrderPaymentStatus: (
    orderId: string,
    paymentStatus: PaymentStatus,
    note?: string,
    paymentReference?: string
  ) => Promise<boolean>;
  addOrderInternalNote: (orderId: string, note: string) => Promise<boolean>;
  refundOrderPayment: (
    orderId: string,
    payload: {
      amountBdt: number;
      reason: string;
      method?: string;
      refundTrxId?: string;
      markOrderRefunded?: boolean;
    }
  ) => Promise<boolean>;
  recordPurchaseEntry: (payload: {
    productId: string;
    variantId: string;
    quantity: number;
    batchNumber: string;
    purchaseDate: string;
    expiryDate?: string;
    supplierRef?: string;
    unitCostBdt?: number;
    notes?: string;
  }) => Promise<InventoryMutationResult>;
  adjustStock: (payload: {
    productId: string;
    variantId: string;
    delta: number;
    adjustmentType?: 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff';
    batchId?: string;
    reason: string;
  }) => Promise<InventoryMutationResult>;
  updateLowStockThreshold: (payload: {
    scope: 'global' | 'sku';
    threshold: number;
    productId?: string;
    variantId?: string;
  }) => Promise<InventoryMutationResult>;
  processOrderReturn: (
    orderId: string,
    payload: {
      reason: string;
      notes?: string;
      items: {
        productId: string;
        variantId: string;
        quantity: number;
        disposition: ReturnDisposition;
        batchId?: string;
      }[];
    }
  ) => Promise<InventoryMutationResult>;
  upsertPromo: (promo: PromoCode) => Promise<void>;
  deletePromo: (code: string) => Promise<void>;
  updateSettings: (nextSettings: StoreSettings) => Promise<void>;
  presignMediaUpload: (meta: {
    fileName: string;
    contentType: 'image/jpeg' | 'image/png' | 'image/webp';
    sizeBytes: number;
    folder?:
      | 'products'
      | 'categories'
      | 'brands'
      | 'skin-types'
      | 'skin-concerns'
      | 'banners'
      | 'branding'
      | 'pages';
  }) => Promise<MediaPresignResponse | null>;
  resetDemoData: () => Promise<void>;
  toast: ToastState | null;
  dismissToast: () => void;
  showToast: (message: string, tone?: ToastState['tone']) => void;
}

const DEFAULT_FILTERS: CatalogFilters = {
  search: '',
  category: 'All',
  brand: 'All',
  minPrice: '',
  maxPrice: '',
  availability: 'all',
  skinType: 'All',
  concern: 'All',
  sortBy: 'featured',
};

const StoreContext = createContext<StoreContextValue | null>(null);

function loadStoredCustomerProfile(): CustomerAccount | null {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomerAccount;
    return parsed && typeof parsed.id === 'string' && typeof parsed.phone === 'string'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const initialRoute = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseRouteFromPathname(window.location.pathname)
        : {
            view: 'home' as StoreView,
            categorySlug: null,
            brandSlug: null,
            skinTypeSlug: null,
            skinConcernSlug: null,
            productSlug: null,
          },
    []
  );

  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  // Zero hardcoded product/category/brand lists on initial frontend state — hydrated strictly from backend API
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [brands, setBrands] = useState<BrandRecord[]>([]);
  const [skinTypes, setSkinTypes] = useState<SkinTypeRecord[]>([]);
  const [skinConcerns, setSkinConcerns] = useState<SkinConcernRecord[]>([]);
  const [combos, setCombos] = useState<ComboOffer[]>([]);
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(SEED_SETTINGS);

  // Admin-hydrated entities (empty until owner signs in)
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<CustomerAccount[]>([]);
  const [inventoryBatches, setInventoryBatches] = useState<InventoryBatch[]>([]);
  const [purchaseEntries, setPurchaseEntries] = useState<PurchaseStockEntry[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [returnRecords, setReturnRecords] = useState<OrderReturnRecord[]>([]);

  // Customer-facing session data (token kept strictly in React memory)
  const [activeCustomer, setActiveCustomer] = useState<CustomerAccount | null>(() =>
    loadStoredCustomerProfile()
  );
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [recentOrderIds, setRecentOrderIds] = useState<string[]>([
    'JC-1041',
    'JC-1042',
    'JC-1043',
  ]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 10)
        : [];
    } catch {
      return [];
    }
  });

  const guestSessionId = useMemo(() => storeRepository.getOrCreateGuestCartId(), []);
  const [cart, setCart] = useState<CartItem[]>(() => storeRepository.loadCart());
  const cartRef = useRef<CartItem[]>(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);
  const [cartValidation, setCartValidation] = useState<CartValidationResult | null>(null);
  const [isValidatingCart, setIsValidatingCart] = useState(false);
  const [selectedDeliveryZone, setSelectedDeliveryZone] = useState<string>('Inside Dhaka');
  const [wishlist, setWishlist] = useState<string[]>(() => storeRepository.loadWishlist());
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      return window.localStorage.getItem('juniha_locale') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [themePreviewColors, setThemePreviewColors] = useState<ThemeColorsConfig | null>(null);

  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [activeView, setActiveView] = useState<StoreView>(initialRoute.view);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string | null>(
    initialRoute.categorySlug
  );
  const [selectedBrandSlug, setSelectedBrandSlug] = useState<string | null>(
    initialRoute.brandSlug
  );
  const [selectedBrandName, setSelectedBrandName] = useState<string | null>(null);
  const [selectedSkinTypeSlug, setSelectedSkinTypeSlug] = useState<string | null>(
    initialRoute.skinTypeSlug
  );
  const [selectedSkinConcernSlug, setSelectedSkinConcernSlug] = useState<string | null>(
    initialRoute.skinConcernSlug
  );
  const [selectedSkinType, setSelectedSkinType] = useState<SkinType | null>(null);
  const [selectedSkinConcern, setSelectedSkinConcern] = useState<SkinConcern | null>(null);
  const [searchPageQuery, setSearchPageQuery] = useState('');
  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [pendingProductSlug, setPendingProductSlug] = useState<string | null>(
    initialRoute.productSlug
  );
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const returnPathBeforeProductRef = useRef<string>('/shop');
  const productsRef = useRef<Product[]>(products);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [trackedOrderQuery, setTrackedOrderQuery] = useState('JC-1042');
  const [trackedOrderPhone, setTrackedOrderPhone] = useState('');

  // Admin auth & RBAC state strictly in React memory (never persisted to localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminActor, setAdminActor] = useState<AdminUserPublic | null>(null);
  const [adminPermissions, setAdminPermissions] = useState<AdminPermissionKey[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserPublic[]>([]);
  const [rolePermissions, setRolePermissions] = useState<
    Record<AdminRole, AdminPermissionKey[]>
  >(DEFAULT_ROLE_PERMISSIONS);
  const [adminReports, setAdminReports] = useState<AdminReportsResponse | null>(null);
  const [auditLogsPage, setAuditLogsPage] = useState<AuditLogsPageResponse | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [gatewayReadiness, setGatewayReadiness] = useState<PaymentGatewayReadinessResponse | null>(
    null
  );

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'neutral') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Resolve deep-linked /products/:slug once catalog products hydrate
  useEffect(() => {
    if (!pendingProductSlug) return;
    const matched = products.find(
      (p) => p.slug.toLowerCase() === pendingProductSlug.toLowerCase()
    );
    if (matched) {
      setSelectedProductId(matched.id);
      setPendingProductSlug(null);
    } else if (!isCatalogLoading) {
      setPendingProductSlug(null);
    }
  }, [pendingProductSlug, products, isCatalogLoading]);

  // Listen to browser back/forward history changes for /products/[slug], /categories/[slug], /brands/[slug], and storefront routes
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromPathname(window.location.pathname);
      setActiveView(parsed.view);
      setSelectedCategorySlug(parsed.categorySlug);
      setSelectedBrandSlug(parsed.brandSlug);
      setSelectedSkinTypeSlug(parsed.skinTypeSlug);
      setSelectedSkinConcernSlug(parsed.skinConcernSlug);
      if (parsed.productSlug) {
        const matched = productsRef.current.find(
          (p) => p.slug.toLowerCase() === parsed.productSlug
        );
        if (matched) {
          setSelectedProductId(matched.id);
          setPendingProductSlug(null);
        } else {
          setPendingProductSlug(parsed.productSlug);
        }
      } else {
        setSelectedProductId(null);
        setPreviewProduct(null);
        setPendingProductSlug(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const normalizeSettings = useCallback((incoming: StoreSettings): StoreSettings => {
    const incomingSections = Array.isArray(incoming.homepageSections)
      ? incoming.homepageSections
      : [];

    let normalizedHomepageSections: HomepageSectionConfig[];
    if (incomingSections.length === 0) {
      normalizedHomepageSections = DEFAULT_HOMEPAGE_SECTIONS;
    } else {
      const mapped = incomingSections.map((sec) => {
        const normalizedId = (sec.id === 'story' ? 'why-choose' : sec.id) as HomepageSectionId;
        const seedMatch = DEFAULT_HOMEPAGE_SECTIONS.find((d) => d.id === normalizedId);
        return {
          ...(seedMatch ?? {}),
          ...sec,
          id: normalizedId,
          label: sec.label || seedMatch?.label || normalizedId,
        };
      });
      const seen = new Set(mapped.map((s) => s.id));
      let maxOrder = mapped.reduce((m, s) => Math.max(m, s.sortOrder), 0);
      const missing = DEFAULT_HOMEPAGE_SECTIONS.filter((d) => !seen.has(d.id)).map((d) => {
        maxOrder += 1;
        return { ...d, sortOrder: maxOrder };
      });
      normalizedHomepageSections = [...mapped, ...missing].sort(
        (a, b) => a.sortOrder - b.sortOrder
      );
    }

    const normalizedTheme = normalizeThemeSettings(incoming);
    return {
      ...SEED_SETTINGS,
      ...incoming,
      themeSettings: normalizedTheme,
      banners: Array.isArray(incoming.banners) ? incoming.banners : SEED_SETTINGS.banners,
      languageSettings: {
        banglaEnabled:
          typeof incoming.languageSettings?.banglaEnabled === 'boolean'
            ? incoming.languageSettings.banglaEnabled
            : true,
        defaultLocale: incoming.languageSettings?.defaultLocale ?? 'en',
        customTranslations: incoming.languageSettings?.customTranslations ?? { en: {}, bn: {} },
      },
      footerEnabled:
        typeof incoming.footerEnabled === 'boolean'
          ? incoming.footerEnabled
          : SEED_SETTINGS.footerEnabled ?? true,
      homepageSections: normalizedHomepageSections,
      navigationItems:
        Array.isArray(incoming.navigationItems) && incoming.navigationItems.length > 0
          ? [...incoming.navigationItems].sort((a, b) => a.sortOrder - b.sortOrder)
          : SEED_SETTINGS.navigationItems,
      deliveryZones: getNormalizedDeliveryZones(incoming),
      paymentSettings: normalizePaymentSettings(incoming),
      wishlistEnabled:
        typeof incoming.wishlistEnabled === 'boolean'
          ? incoming.wishlistEnabled
          : SEED_SETTINGS.wishlistEnabled,
    };
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await apiClient.fetchCatalog();
      setProducts(data.products);
      setCategories(data.categories);
      setBrands(data.brands);
      setSkinTypes(data.skinTypes ?? []);
      setSkinConcerns(data.skinConcerns ?? []);
      setCombos(data.combos);
      setPromos(data.promos);
      setReviews(data.reviews ?? []);
      const normalizedSettings = normalizeSettings(data.settings);
      setSettings(normalizedSettings);
      try {
        const storedLocale = window.localStorage.getItem('juniha_locale');
        if (!storedLocale && normalizedSettings.languageSettings?.defaultLocale) {
          setLocaleState(normalizedSettings.languageSettings.defaultLocale);
        }
      } catch {
        // Ignore storage restrictions
      }
    } catch {
      // Keep graceful state if server is temporarily restarting
    } finally {
      setIsCatalogLoading(false);
    }
  }, [normalizeSettings]);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await apiClient.getAdminStatus();
      setAdminStatus(status);
    } catch {
      // Ignore transient status fetch failure
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    void refreshAdminStatus();

    try {
      const params = new URLSearchParams(window.location.search);
      const trackOrder = params.get('track_order');
      if (trackOrder && trackOrder.trim()) {
        setTrackedOrderQuery(trackOrder.trim());
        setActiveView('track-order');
        params.delete('track_order');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${
          window.location.hash || ''
        }`;
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // Ignore query inspection errors in restricted environments
    }
  }, [refreshCatalog, refreshAdminStatus]);

  useEffect(() => {
    const activeZones = getActiveDeliveryZones(settings);
    if (activeZones.length === 0) return;
    const stillValid = activeZones.some(
      (z) => z.name.toLowerCase() === selectedDeliveryZone.toLowerCase()
    );
    if (!stillValid) {
      setSelectedDeliveryZone(activeZones[0].name);
    }
  }, [settings, selectedDeliveryZone]);

  // Re-sync signed-in customer orders and persistent server cart on mount
  useEffect(() => {
    let cancelled = false;

    const hydrateInitialSessionAndCart = async () => {
      if (activeCustomer) {
        try {
          let resolvedToken = customerToken;
          let meRes: { customer: CustomerAccount; orders: Order[]; token?: string };
          try {
            meRes = await apiClient.fetchCustomerMe(customerToken);
          } catch (meErr) {
            if (
              !activeCustomer.hasPassword &&
              meErr instanceof ApiError &&
              (meErr.status === 401 || meErr.status === 403)
            ) {
              meRes = await apiClient.signInCustomer(activeCustomer.phone);
              if (meRes.token) {
                resolvedToken = meRes.token;
              }
            } else {
              throw meErr;
            }
          }
          if (cancelled) return;
          setActiveCustomer(meRes.customer);
          setCustomerOrders(meRes.orders);
          if (meRes.token) setCustomerToken(meRes.token);
          try {
            window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(meRes.customer));
          } catch {
            // Ignore storage errors
          }
          const activeZones = getActiveDeliveryZones(settings);
          const customerZoneValid = activeZones.some(
            (z) => z.name.toLowerCase() === meRes.customer.savedZone.toLowerCase()
          );
          if (customerZoneValid) {
            setSelectedDeliveryZone(meRes.customer.savedZone);
          }

          const serverCartRes = await apiClient.getServerCart(
            {
              customerId: meRes.customer.id,
              customerPhone: meRes.customer.phone,
              deliveryZone: customerZoneValid ? meRes.customer.savedZone : undefined,
            },
            resolvedToken
          );
          if (cancelled) return;

          if (serverCartRes.validation.items.length > 0) {
            setCart(serverCartRes.validation.items);
            setCartValidation(serverCartRes.validation);
          } else if (cartRef.current.length > 0) {
            const savedRes = await apiClient.saveServerCart(
              {
                items: cartRef.current,
                customerId: meRes.customer.id,
                customerPhone: meRes.customer.phone,
                deliveryZone: customerZoneValid ? meRes.customer.savedZone : undefined,
              },
              resolvedToken
            );
            if (!cancelled) {
              setCart(savedRes.validation.items);
              setCartValidation(savedRes.validation);
            }
          }
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setActiveCustomer(null);
            setCustomerToken(null);
            setCustomerOrders([]);
            try {
              window.localStorage.removeItem(CUSTOMER_PROFILE_KEY);
            } catch {
              // Ignore
            }
          }
        }
        return;
      }

      // Guest session cart hydration & revalidation
      try {
        const guestRes = await apiClient.getServerCart({ guestSessionId });
        if (cancelled) return;
        if (guestRes.validation.items.length > 0) {
          setCart(guestRes.validation.items);
          setCartValidation(guestRes.validation);
        } else if (cartRef.current.length > 0) {
          const savedGuest = await apiClient.saveServerCart({
            items: cartRef.current,
            guestSessionId,
          });
          if (!cancelled) {
            setCart(savedGuest.validation.items);
            setCartValidation(savedGuest.validation);
          }
        }
      } catch {
        // Ignore offline startup
      }
    };

    void hydrateInitialSessionAndCart();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const banglaEnabled = settings.languageSettings?.banglaEnabled !== false;
  const effectiveLocale: Locale = banglaEnabled ? locale : 'en';

  // Apply controlled theme CSS variables (live draft preview or published DB theme) & typography
  useEffect(() => {
    const publishedTheme = normalizeThemeSettings(settings).published;
    const activeColors = themePreviewColors ?? publishedTheme;
    const cssVars = themeColorsToCssVars(activeColors);
    const root = document.documentElement;

    for (const [varName, val] of Object.entries(cssVars)) {
      root.style.setProperty(varName, val);
    }

    if (settings.typographyPreset === 'modern') {
      root.style.setProperty(
        '--jc-font-display',
        '"Poppins", "Hind Siliguri", "Noto Sans Bengali", sans-serif'
      );
    } else {
      root.style.setProperty(
        '--jc-font-display',
        '"Playfair Display", "Hind Siliguri", "Noto Sans Bengali", Georgia, serif'
      );
    }
  }, [settings, themePreviewColors]);

  // Sync dynamic favicon safely when customized by admin
  useEffect(() => {
    const rawFavicon = settings.faviconUrl?.trim();
    const isSafeIcon =
      rawFavicon &&
      (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawFavicon) ||
        rawFavicon.startsWith('/src/assets/') ||
        /^https?:\/\//i.test(rawFavicon));

    let linkEl = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (isSafeIcon) {
      if (!linkEl) {
        linkEl = document.createElement('link');
        linkEl.rel = 'icon';
        document.head.appendChild(linkEl);
      }
      linkEl.href = rawFavicon;
    } else if (linkEl) {
      linkEl.removeAttribute('href');
    }
  }, [settings.faviconUrl]);

  useEffect(() => {
    document.documentElement.lang = effectiveLocale === 'bn' ? 'bn' : 'en';
  }, [effectiveLocale]);

  const setLocale = useCallback(
    (loc: Locale) => {
      const next = loc === 'bn' && !banglaEnabled ? 'en' : loc;
      setLocaleState(next);
      try {
        window.localStorage.setItem('juniha_locale', next);
      } catch {
        // Ignore
      }
    },
    [banglaEnabled]
  );

  const t = useMemo<TranslationDictionary>(() => {
    const base = TRANSLATIONS[effectiveLocale];
    const custom = settings.languageSettings?.customTranslations?.[effectiveLocale];
    if (!custom) return base;
    const cleanOverrides: Partial<TranslationDictionary> = {};
    for (const [key, val] of Object.entries(custom)) {
      if (typeof val !== 'string' || !val.trim()) continue;
      if (key in base && typeof base[key as keyof TranslationDictionary] === 'string') {
        (cleanOverrides as Record<string, string>)[key] = val.trim();
      }
    }
    return {
      ...base,
      ...cleanOverrides,
    };
  }, [effectiveLocale, settings.languageSettings]);

  useEffect(() => {
    storeRepository.saveCart(cart);
  }, [cart]);

  useEffect(() => {
    storeRepository.saveWishlist(wishlist);
  }, [wishlist]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(recentlyViewedIds));
    } catch {
      // Ignore storage errors
    }
  }, [recentlyViewedIds]);

  const activeProducts = useMemo(
    () => products.filter((p) => isProductPubliclyVisible(p)),
    [products]
  );

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => activeProducts.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [recentlyViewedIds, activeProducts]
  );

  const trackProductView = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 10));
  }, []);

  const selectedProduct = useMemo(
    () => previewProduct ?? products.find((p) => p.id === selectedProductId) ?? null,
    [previewProduct, products, selectedProductId]
  );

  const activeCategories = useMemo(
    () =>
      [...categories]
        .filter((c) => c.active)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [categories]
  );

  const activeBrands = useMemo(
    () => sortBrands(brands.filter((b) => b.active && !b.archived)),
    [brands]
  );

  const activeSkinTypes = useMemo(
    () => sortSkinTaxonomy(skinTypes.filter((st) => st.active)),
    [skinTypes]
  );

  const activeSkinConcerns = useMemo(
    () => sortSkinTaxonomy(skinConcerns.filter((sc) => sc.active)),
    [skinConcerns]
  );

  // Sync dynamic document <title> and <meta name="description"> safely for SEO (English & optional Bangla fallback)
  useEffect(() => {
    const storeName = settings.storeName || 'Juniha Care';
    const taglineLoc = pickLocalized(
      settings.tagline || 'Authentic Global Beauty, Trusted Every Day',
      settings.taglineBn,
      effectiveLocale,
      banglaEnabled
    );
    let nextTitle = `${storeName} – ${taglineLoc}`;
    let nextDescription =
      'Authentic Global Beauty, Trusted Every Day. Shop curated Korean skincare, international cosmetics, and gentle daily beauty essentials in Bangladesh.';

    const staticKeys: StaticPageKey[] = [
      'about',
      'contact',
      'faq',
      'privacy',
      'terms',
      'shipping',
      'returns',
    ];

    if (selectedProduct && !previewProduct) {
      const seoT = pickLocalized(
        selectedProduct.seoTitle,
        selectedProduct.seoTitleBn,
        effectiveLocale,
        banglaEnabled
      );
      const prodNameLoc = pickLocalized(
        selectedProduct.name,
        selectedProduct.nameBn,
        effectiveLocale,
        banglaEnabled
      );
      nextTitle = seoT || `${selectedProduct.brand} ${prodNameLoc} — ${storeName}`;
      nextDescription =
        pickLocalized(
          selectedProduct.seoDescription,
          selectedProduct.seoDescriptionBn,
          effectiveLocale,
          banglaEnabled
        ) ||
        pickLocalized(
          selectedProduct.shortSummary,
          selectedProduct.shortSummaryBn,
          effectiveLocale,
          banglaEnabled
        );
    } else if (activeView === 'brand-detail' && selectedBrandSlug) {
      const matched = brands.find(
        (b) => b.slug.toLowerCase() === selectedBrandSlug.toLowerCase()
      );
      if (matched) {
        nextTitle =
          pickLocalized(matched.seoTitle, matched.seoTitleBn, effectiveLocale, banglaEnabled) ||
          `${pickLocalized(matched.name, matched.nameBn, effectiveLocale, banglaEnabled)} — ${storeName}`;
        nextDescription =
          pickLocalized(
            matched.seoDescription,
            matched.seoDescriptionBn,
            effectiveLocale,
            banglaEnabled
          ) ||
          pickLocalized(matched.description, matched.descriptionBn, effectiveLocale, banglaEnabled);
      }
    } else if (activeView === 'brands') {
      nextTitle = `Brands Directory — ${storeName}`;
      nextDescription =
        'Explore batch-verified international skincare and cosmetics brands curated by Juniha Care in Bangladesh.';
    } else if (activeView === 'category-detail' && selectedCategorySlug) {
      const matchedCat = categories.find(
        (c) => c.slug.toLowerCase() === selectedCategorySlug.toLowerCase()
      );
      if (matchedCat) {
        nextTitle =
          pickLocalized(matchedCat.seoTitle, matchedCat.seoTitleBn, effectiveLocale, banglaEnabled) ||
          `${pickLocalized(matchedCat.name, matchedCat.nameBn, effectiveLocale, banglaEnabled)} — ${storeName}`;
        const catDesc =
          pickLocalized(
            matchedCat.seoDescription,
            matchedCat.seoDescriptionBn,
            effectiveLocale,
            banglaEnabled
          ) ||
          pickLocalized(
            matchedCat.description,
            matchedCat.descriptionBn,
            effectiveLocale,
            banglaEnabled
          );
        if (catDesc) nextDescription = catDesc;
      }
    } else if (activeView === 'skin-type-detail' && selectedSkinTypeSlug) {
      const matchedType = skinTypes.find(
        (st) => st.slug.toLowerCase() === selectedSkinTypeSlug.toLowerCase()
      );
      if (matchedType) {
        nextTitle = `${pickLocalized(matchedType.name, matchedType.nameBn, effectiveLocale, banglaEnabled)} — ${storeName}`;
        const typeDesc = pickLocalized(
          matchedType.description,
          matchedType.descriptionBn,
          effectiveLocale,
          banglaEnabled
        );
        if (typeDesc) nextDescription = typeDesc;
      }
    } else if (activeView === 'skin-types') {
      nextTitle = `Shop by Skin Type — ${storeName}`;
      nextDescription =
        'Discover cosmetic skincare formulas matched to oily, dry, combination, sensitive, normal, and acne-prone skin preferences.';
    } else if (activeView === 'skin-concern-detail' && selectedSkinConcernSlug) {
      const matchedConcern = skinConcerns.find(
        (sc) => sc.slug.toLowerCase() === selectedSkinConcernSlug.toLowerCase()
      );
      if (matchedConcern) {
        nextTitle = `${pickLocalized(matchedConcern.name, matchedConcern.nameBn, effectiveLocale, banglaEnabled)} — ${storeName}`;
        const concernDesc = pickLocalized(
          matchedConcern.description,
          matchedConcern.descriptionBn,
          effectiveLocale,
          banglaEnabled
        );
        if (concernDesc) nextDescription = concernDesc;
      }
    } else if (activeView === 'skin-concerns') {
      nextTitle = `Shop by Skin Concern — ${storeName}`;
      nextDescription =
        'Browse everyday cosmetic skincare formulas organized by dryness, uneven tone, excess oil, skin barrier care, and more.';
    } else if (staticKeys.includes(activeView as StaticPageKey)) {
      const page = settings.staticPages?.[activeView as StaticPageKey];
      if (page) {
        const pageSeoTitle = pickLocalized(
          page.seoTitle,
          page.seoTitleBn,
          effectiveLocale,
          banglaEnabled
        );
        const pageTitle = pickLocalized(page.title, page.titleBn, effectiveLocale, banglaEnabled);
        nextTitle = pageSeoTitle || `${pageTitle} — ${storeName}`;
        const pageDesc =
          pickLocalized(
            page.seoDescription,
            page.seoDescriptionBn,
            effectiveLocale,
            banglaEnabled
          ) || pickLocalized(page.subtitle, page.subtitleBn, effectiveLocale, banglaEnabled);
        if (pageDesc) nextDescription = pageDesc;
      }
    }

    document.title = nextTitle;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute('content', nextDescription);
    }
  }, [
    activeView,
    banglaEnabled,
    brands,
    categories,
    effectiveLocale,
    skinTypes,
    skinConcerns,
    selectedBrandSlug,
    selectedCategorySlug,
    selectedSkinTypeSlug,
    selectedSkinConcernSlug,
    selectedProduct,
    previewProduct,
    settings.staticPages,
    settings.storeName,
    settings.tagline,
    settings.taglineBn,
  ]);

  const activeCombos = useMemo(
    () =>
      combos.filter((c) => c.active && isDateWindowActive(c.startsAt, c.expiresAt).active),
    [combos]
  );
  const activeReviews = useMemo(
    () =>
      [...reviews]
        .filter((r) => r.active)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [reviews]
  );

  const snapshot = useMemo<StoreSnapshot>(
    () => ({
      schemaVersion: 5,
      products,
      categories,
      brands,
      skinTypes,
      skinConcerns,
      combos,
      orders,
      promos,
      reviews,
      customers,
      inventoryBatches,
      purchaseEntries,
      stockMovements,
      returnRecords,
      settings,
    }),
    [
      products,
      categories,
      brands,
      skinTypes,
      skinConcerns,
      combos,
      orders,
      promos,
      reviews,
      customers,
      inventoryBatches,
      purchaseEntries,
      stockMovements,
      returnRecords,
      settings,
    ]
  );

  const signInCustomer = useCallback(
    async (phone: string, password?: string): Promise<boolean> => {
      try {
        const res = await apiClient.signInCustomer(phone, password);
        setActiveCustomer(res.customer);
        setCustomerOrders(res.orders);
        if (res.token) setCustomerToken(res.token);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore storage errors
        }

        const activeZones = getActiveDeliveryZones(settings);
        const zoneForCustomer = activeZones.some(
          (z) => z.name.toLowerCase() === res.customer.savedZone.toLowerCase()
        )
          ? res.customer.savedZone
          : selectedDeliveryZone;
        if (zoneForCustomer) {
          setSelectedDeliveryZone(zoneForCustomer);
        }

        try {
          const mergedRes = await apiClient.mergeCart(
            {
              guestSessionId,
              guestItems: cartRef.current,
              customerId: res.customer.id,
              customerPhone: res.customer.phone,
              deliveryZone: zoneForCustomer,
            },
            res.token
          );
          setCart(mergedRes.validation.items);
          setCartValidation(mergedRes.validation);
          if (mergedRes.validation.warnings.length > 0) {
            showToast(mergedRes.validation.warnings[0], 'neutral');
          } else {
            showToast(`Welcome back, ${res.customer.fullName}`, 'success');
          }
        } catch {
          showToast(`Welcome back, ${res.customer.fullName}`, 'success');
        }
        return true;
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'No account found for that phone number.';
        showToast(msg, 'error');
        return false;
      }
    },
    [guestSessionId, selectedDeliveryZone, settings, showToast]
  );

  const registerCustomer = useCallback(
    async (input: {
      fullName: string;
      phone: string;
      email?: string;
      password?: string;
      savedZone: DeliveryZone;
      savedDistrict?: string;
      savedArea: string;
      savedAddress: string;
    }): Promise<CustomerAccount | null> => {
      try {
        const res = await apiClient.registerCustomer(input);
        setActiveCustomer(res.customer);
        setCustomerOrders(res.orders);
        if (res.token) setCustomerToken(res.token);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore storage errors
        }

        const activeZones = getActiveDeliveryZones(settings);
        const zoneForCustomer = activeZones.some(
          (z) => z.name.toLowerCase() === res.customer.savedZone.toLowerCase()
        )
          ? res.customer.savedZone
          : selectedDeliveryZone;
        if (zoneForCustomer) {
          setSelectedDeliveryZone(zoneForCustomer);
        }

        try {
          const mergedRes = await apiClient.mergeCart(
            {
              guestSessionId,
              guestItems: cartRef.current,
              customerId: res.customer.id,
              customerPhone: res.customer.phone,
              deliveryZone: zoneForCustomer,
            },
            res.token
          );
          setCart(mergedRes.validation.items);
          setCartValidation(mergedRes.validation);
        } catch {
          // Ignore transient merge failure
        }

        showToast(`Signed in as ${res.customer.fullName}`, 'success');
        return res.customer;
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Could not save customer profile.';
        showToast(msg, 'error');
        return null;
      }
    },
    [guestSessionId, selectedDeliveryZone, settings, showToast]
  );

  const updateCustomerProfile = useCallback(
    async (payload: {
      fullName: string;
      email?: string;
      phone?: string;
      currentPassword?: string;
      newPassword?: string;
    }): Promise<{ ok: true; customer: CustomerAccount } | { ok: false; error: string }> => {
      if (!activeCustomer) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await apiClient.updateCustomerProfile(
          activeCustomer.id,
          { ...payload, customerPhone: activeCustomer.phone },
          customerToken
        );
        setActiveCustomer(res.customer);
        if (res.token) setCustomerToken(res.token);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore
        }
        showToast('Profile updated successfully', 'success');
        return { ok: true, customer: res.customer };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to update profile.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [activeCustomer, customerToken, showToast]
  );

  const requestPasswordReset = useCallback(
    async (
      phone: string
    ): Promise<
      { ok: true; message: string; resetCodePreview?: string } | { ok: false; error: string }
    > => {
      try {
        const res = await apiClient.requestPasswordReset(phone);
        showToast(res.message, 'success');
        return { ok: true, message: res.message, resetCodePreview: res.resetCodePreview };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to request password reset.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [showToast]
  );

  const confirmPasswordReset = useCallback(
    async (payload: {
      phone: string;
      code: string;
      newPassword: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await apiClient.confirmPasswordReset(payload);
        setActiveCustomer(res.customer);
        setCustomerOrders(res.orders);
        if (res.token) setCustomerToken(res.token);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore
        }
        showToast('Password updated and signed in!', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to verify reset code.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [showToast]
  );

  const saveCustomerAddress = useCallback(
    async (
      address: Omit<SavedCustomerAddress, 'id'> & { id?: string }
    ): Promise<CustomerAccount | null> => {
      if (!activeCustomer) return null;
      try {
        const res = await apiClient.upsertCustomerAddress(
          activeCustomer.id,
          activeCustomer.phone,
          address,
          customerToken
        );
        setActiveCustomer(res.customer);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore storage errors
        }
        showToast('Delivery address saved to your account', 'success');
        return res.customer;
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to save address.';
        showToast(msg, 'error');
        return null;
      }
    },
    [activeCustomer, customerToken, showToast]
  );

  const deleteCustomerAddress = useCallback(
    async (addressId: string): Promise<CustomerAccount | null> => {
      if (!activeCustomer) return null;
      try {
        const res = await apiClient.deleteCustomerAddress(
          activeCustomer.id,
          activeCustomer.phone,
          addressId,
          customerToken
        );
        setActiveCustomer(res.customer);
        try {
          window.localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(res.customer));
        } catch {
          // Ignore storage errors
        }
        showToast('Saved address removed');
        return res.customer;
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to delete address.';
        showToast(msg, 'error');
        return null;
      }
    },
    [activeCustomer, customerToken, showToast]
  );

  const signOutCustomer = useCallback(() => {
    void apiClient.logoutCustomer(customerToken).catch(() => {});
    setActiveCustomer(null);
    setCustomerToken(null);
    setCustomerOrders([]);
    try {
      window.localStorage.removeItem(CUSTOMER_PROFILE_KEY);
    } catch {
      // Ignore
    }
    void apiClient
      .getServerCart({ guestSessionId })
      .then((res) => {
        setCart(res.validation.items);
        setCartValidation(res.validation);
      })
      .catch(() => {
        setCart([]);
        setCartValidation(null);
      });
    showToast('Signed out of customer account');
  }, [customerToken, guestSessionId, showToast]);

  const hydratedCart = useMemo<HydratedCartItem[]>(() => {
    const list: HydratedCartItem[] = [];
    for (const entry of cart) {
      const product = products.find((p) => p.id === entry.productId && isProductPubliclyVisible(p));
      if (!product) continue;
      const resolved = getProductVariantOrDefault(product, entry.variantId);
      if (!resolved) continue;
      list.push({
        item: entry,
        product,
        variant: resolved.variant,
        lineTotalBdt: resolved.effectivePrice.effectivePriceBdt * entry.quantity,
      });
    }
    return list;
  }, [cart, products]);

  const cartCount = useMemo(
    () => hydratedCart.reduce((sum, entry) => sum + entry.item.quantity, 0),
    [hydratedCart]
  );

  const cartSubtotalBdt = useMemo(
    () => hydratedCart.reduce((sum, entry) => sum + entry.lineTotalBdt, 0),
    [hydratedCart]
  );

  const comboSavingsBdt = useMemo(
    () => computeComboSavingsForCart(cart, activeCombos, products).comboSavingsBdt,
    [cart, activeCombos, products]
  );

  const openProductModal = useCallback(
    (productId: string) => {
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSelectedProductId(productId);
      trackProductView(productId);
      const matched = productsRef.current.find((p) => p.id === productId);
      if (typeof window !== 'undefined') {
        const currentPath = window.location.pathname || '/';
        if (!currentPath.toLowerCase().startsWith('/products/')) {
          returnPathBeforeProductRef.current = currentPath;
        }
        if (matched?.slug) {
          pushPath(`/products/${encodeURIComponent(matched.slug)}`);
        }
      }
    },
    [trackProductView]
  );
  const openProductPreviewModal = useCallback((product: Product) => {
    setSelectedProductId(null);
    setPendingProductSlug(null);
    setPreviewProduct(product);
  }, []);
  const closeProductModal = useCallback(() => {
    setSelectedProductId(null);
    setPreviewProduct(null);
    setPendingProductSlug(null);
    if (
      typeof window !== 'undefined' &&
      window.location.pathname.toLowerCase().startsWith('/products/')
    ) {
      pushPath(returnPathBeforeProductRef.current || '/shop');
    }
  }, []);
  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToView = useCallback(
    (view: StoreView) => {
      if (view === 'shop') {
        setSavedOnly(false);
      }
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setActiveView(view);
      pushPath(view === 'home' ? '/' : `/${view}`);
      scrollToTop();
    },
    [scrollToTop]
  );

  const navigateToTarget = useCallback(
    (target?: string) => {
      const clean = (target ?? '').trim();
      if (!clean || clean === '/') {
        navigateToView('home');
        return;
      }
      if (/^https?:\/\//i.test(clean)) {
        if (isSafeNavigationHref(clean)) {
          window.location.assign(clean);
        }
        return;
      }
      if (clean.startsWith('/')) {
        if (!isSafeNavigationHref(clean)) {
          navigateToView('home');
          return;
        }
        const parsed = parseRouteFromPathname(clean);
        if (parsed.productSlug) {
          const matched = productsRef.current.find(
            (p) => p.slug.toLowerCase() === parsed.productSlug
          );
          if (matched) {
            openProductModal(matched.id);
          } else {
            setPendingProductSlug(parsed.productSlug);
            setActiveView('shop');
            pushPath(`/products/${encodeURIComponent(parsed.productSlug)}`);
          }
          return;
        }
        if (parsed.categorySlug) {
          setSelectedProductId(null);
          setSelectedCategorySlug(parsed.categorySlug);
          setActiveView('category-detail');
          pushPath(`/categories/${encodeURIComponent(parsed.categorySlug)}`);
          scrollToTop();
          return;
        }
        if (parsed.brandSlug) {
          setSelectedProductId(null);
          const matched = brands.find((b) => b.slug.toLowerCase() === parsed.brandSlug);
          setSelectedBrandSlug(parsed.brandSlug);
          setSelectedBrandName(matched?.name ?? null);
          setActiveView('brand-detail');
          pushPath(`/brands/${encodeURIComponent(parsed.brandSlug)}`);
          scrollToTop();
          return;
        }
        if (parsed.skinTypeSlug) {
          setSelectedProductId(null);
          const matched = skinTypes.find((st) => st.slug.toLowerCase() === parsed.skinTypeSlug);
          setSelectedSkinTypeSlug(parsed.skinTypeSlug);
          setSelectedSkinType(matched?.name ?? null);
          setActiveView('skin-type-detail');
          pushPath(`/skin-types/${encodeURIComponent(parsed.skinTypeSlug)}`);
          scrollToTop();
          return;
        }
        if (parsed.skinConcernSlug) {
          setSelectedProductId(null);
          const matched = skinConcerns.find(
            (sc) => sc.slug.toLowerCase() === parsed.skinConcernSlug
          );
          setSelectedSkinConcernSlug(parsed.skinConcernSlug);
          setSelectedSkinConcern(matched?.name ?? null);
          setActiveView('skin-concern-detail');
          pushPath(`/skin-concerns/${encodeURIComponent(parsed.skinConcernSlug)}`);
          scrollToTop();
          return;
        }
        navigateToView(parsed.view);
        return;
      }
      if (Object.values(SIMPLE_PATH_TO_VIEW).includes(clean as StoreView)) {
        navigateToView(clean as StoreView);
        return;
      }
      navigateToView('shop');
    },
    [brands, skinTypes, skinConcerns, navigateToView, openProductModal, scrollToTop]
  );

  const openCategoryBySlug = useCallback(
    (slug: string) => {
      const normalized = normalizeCategorySlug(slug);
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSelectedCategorySlug(normalized);
      setActiveView('category-detail');
      pushPath(`/categories/${encodeURIComponent(normalized)}`);
      scrollToTop();
    },
    [scrollToTop]
  );

  const openCategoryDetail = useCallback(
    (slugOrName: string) => {
      const matched =
        categories.find((c) => c.slug.toLowerCase() === slugOrName.toLowerCase()) ??
        categories.find((c) => c.name.toLowerCase() === slugOrName.toLowerCase());
      const targetSlug = matched ? matched.slug : normalizeCategorySlug(slugOrName);
      openCategoryBySlug(targetSlug);
    },
    [categories, openCategoryBySlug]
  );

  const openBrandBySlug = useCallback(
    (slug: string) => {
      const normalized = normalizeBrandSlug(slug);
      const matched = brands.find((b) => b.slug.toLowerCase() === normalized);
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSelectedBrandSlug(normalized);
      setSelectedBrandName(matched?.name ?? null);
      setActiveView('brand-detail');
      pushPath(`/brands/${encodeURIComponent(normalized)}`);
      scrollToTop();
    },
    [brands, scrollToTop]
  );

  const openBrandDetail = useCallback(
    (slugOrName: string) => {
      const lower = slugOrName.trim().toLowerCase();
      const matched =
        brands.find((b) => b.slug.toLowerCase() === lower) ??
        brands.find((b) => b.name.toLowerCase() === lower);
      const targetSlug = matched ? matched.slug : normalizeBrandSlug(slugOrName);
      openBrandBySlug(targetSlug);
    },
    [brands, openBrandBySlug]
  );

  const openSkinTypeBySlug = useCallback(
    (slug: string) => {
      const normalized = normalizeTaxonomySlug(slug);
      const matched = skinTypes.find((st) => st.slug.toLowerCase() === normalized);
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSelectedSkinTypeSlug(normalized);
      setSelectedSkinType(matched?.name ?? null);
      setActiveView('skin-type-detail');
      pushPath(`/skin-types/${encodeURIComponent(normalized)}`);
      scrollToTop();
    },
    [skinTypes, scrollToTop]
  );

  const openSkinTypeDetail = useCallback(
    (skinTypeOrSlug: SkinType) => {
      const lower = skinTypeOrSlug.trim().toLowerCase();
      const matched =
        skinTypes.find((st) => st.slug.toLowerCase() === lower) ??
        skinTypes.find((st) => st.name.toLowerCase() === lower);
      const targetSlug = matched ? matched.slug : normalizeTaxonomySlug(skinTypeOrSlug);
      openSkinTypeBySlug(targetSlug);
    },
    [skinTypes, openSkinTypeBySlug]
  );

  const openSkinConcernBySlug = useCallback(
    (slug: string) => {
      const normalized = normalizeTaxonomySlug(slug);
      const matched = skinConcerns.find((sc) => sc.slug.toLowerCase() === normalized);
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSelectedSkinConcernSlug(normalized);
      setSelectedSkinConcern(matched?.name ?? null);
      setActiveView('skin-concern-detail');
      pushPath(`/skin-concerns/${encodeURIComponent(normalized)}`);
      scrollToTop();
    },
    [skinConcerns, scrollToTop]
  );

  const openSkinConcernDetail = useCallback(
    (concernOrSlug: SkinConcern) => {
      const lower = concernOrSlug.trim().toLowerCase();
      const matched =
        skinConcerns.find((sc) => sc.slug.toLowerCase() === lower) ??
        skinConcerns.find((sc) => sc.name.toLowerCase() === lower);
      const targetSlug = matched ? matched.slug : normalizeTaxonomySlug(concernOrSlug);
      openSkinConcernBySlug(targetSlug);
    },
    [skinConcerns, openSkinConcernBySlug]
  );

  const openSearchResults = useCallback(
    (query = '') => {
      setSelectedProductId(null);
      setPreviewProduct(null);
      setPendingProductSlug(null);
      setSearchPageQuery(query);
      setActiveView('search');
      pushPath('/search');
      scrollToTop();
    },
    [scrollToTop]
  );

  const browseByCategory = useCallback(
    (category: string) => {
      if (category === 'All') {
        setSavedOnly(false);
        setFilters({ ...DEFAULT_FILTERS, category: 'All' });
        navigateToView('shop');
        return;
      }
      openCategoryDetail(category);
    },
    [openCategoryDetail, navigateToView]
  );

  const browseByBrand = useCallback(
    (brand: string) => {
      if (brand === 'All') {
        navigateToView('brands');
        return;
      }
      openBrandDetail(brand);
    },
    [openBrandDetail, navigateToView]
  );

  const browseBySkinProfile = useCallback(
    (skinType: SkinType | 'All' = 'All', concern: SkinConcern | 'All' = 'All') => {
      setSavedOnly(false);
      setFilters({ ...DEFAULT_FILTERS, skinType, concern });
      navigateToView('shop');
    },
    [navigateToView]
  );

  const openCatalogView = useCallback(() => {
    setSavedOnly(false);
    setFilters(DEFAULT_FILTERS);
    navigateToView('shop');
  }, [navigateToView]);

  const openWishlistView = useCallback(() => {
    if (!settings.wishlistEnabled) {
      showToast('Wishlist is currently disabled in store settings.');
      return;
    }
    navigateToView('wishlist');
  }, [settings.wishlistEnabled, showToast, navigateToView]);

  const openOrderTracker = useCallback(
    (orderId?: string, phone?: string) => {
      if (orderId) setTrackedOrderQuery(orderId);
      if (typeof phone === 'string') setTrackedOrderPhone(phone);
      navigateToView('track-order');
    },
    [navigateToView]
  );

  const syncCartToServer = useCallback(
    async (
      nextItems: CartItem[],
      opts?: { promoCode?: string; deliveryZone?: string; showAdjustmentToast?: boolean }
    ): Promise<CartValidationResult | null> => {
      try {
        const res = await apiClient.saveServerCart(
          {
            items: nextItems,
            guestSessionId: activeCustomer ? undefined : guestSessionId,
            customerId: activeCustomer?.id,
            customerPhone: activeCustomer?.phone,
            promoCode: opts?.promoCode,
            deliveryZone: opts?.deliveryZone ?? selectedDeliveryZone,
          },
          activeCustomer ? customerToken : null
        );
        setCartValidation(res.validation);
        if (res.validation.hasAdjustments) {
          setCart(res.validation.items);
          if (opts?.showAdjustmentToast && res.validation.warnings[0]) {
            showToast(res.validation.warnings[0], 'neutral');
          }
        }
        return res.validation;
      } catch {
        return null;
      }
    },
    [activeCustomer, customerToken, guestSessionId, selectedDeliveryZone, showToast]
  );

  const revalidateCart = useCallback(
    async (
      promoCode?: string,
      zoneOverride?: string,
      itemsOverride?: CartItem[],
      customerPhoneOverride?: string
    ): Promise<CartValidationResult | null> => {
      const targetItems = itemsOverride ?? cartRef.current;
      const targetZone = zoneOverride ?? selectedDeliveryZone;
      const targetPhone = customerPhoneOverride?.trim() || activeCustomer?.phone;
      setIsValidatingCart(true);
      try {
        const res = await apiClient.validateCart({
          items: targetItems,
          promoCode,
          deliveryZone: targetZone,
          customerPhone: targetPhone,
          customerId: activeCustomer?.id,
        });
        setCartValidation(res.validation);
        if (res.validation.hasAdjustments && !itemsOverride) {
          setCart(res.validation.items);
        }
        return res.validation;
      } catch {
        return null;
      } finally {
        setIsValidatingCart(false);
      }
    },
    [activeCustomer?.id, activeCustomer?.phone, selectedDeliveryZone]
  );

  const addToCart = useCallback(
    (productId: string, variantId: string, quantity = 1): boolean => {
      const product = products.find((p) => p.id === productId && isProductPubliclyVisible(p));
      const resolved = product ? getProductVariantOrDefault(product, variantId) : null;
      if (!product || !resolved) {
        showToast('This item is currently unavailable.', 'error');
        return false;
      }
      const { variant } = resolved;
      if (variant.stock <= 0) {
        showToast(`${product.name} (${variant.label}) is out of stock.`, 'error');
        return false;
      }

      const prev = cartRef.current;
      const existing = prev.find((c) => c.productId === productId && c.variantId === variant.id);
      const nextQty = (existing?.quantity ?? 0) + quantity;
      if (nextQty > variant.stock) {
        showToast(
          `Only ${variant.stock} unit${variant.stock > 1 ? 's' : ''} available in stock.`,
          'error'
        );
        return false;
      }

      const idx = prev.findIndex((c) => c.productId === productId && c.variantId === variant.id);
      const nextCart =
        idx >= 0
          ? prev.map((entry, i) =>
              i === idx ? { ...entry, quantity: entry.quantity + quantity } : entry
            )
          : [...prev, { productId, variantId: variant.id, quantity }];

      setCart(nextCart);
      void syncCartToServer(nextCart, { showAdjustmentToast: true });

      showToast(`Added ${product.name} to your bag`, 'success');
      return true;
    },
    [products, showToast, syncCartToServer]
  );

  const buyNow = useCallback(
    (productId: string, variantId: string, quantity = 1): boolean => {
      const product = products.find((p) => p.id === productId && isProductPubliclyVisible(p));
      const resolved = product ? getProductVariantOrDefault(product, variantId) : null;
      if (!product || !resolved) {
        showToast('This item is currently unavailable.', 'error');
        return false;
      }
      const { variant } = resolved;
      if (variant.stock <= 0) {
        showToast(`${product.name} (${variant.label}) is out of stock.`, 'error');
        return false;
      }

      const desiredQty = Math.max(1, Math.min(variant.stock, Math.round(quantity)));
      const prev = cartRef.current;
      const idx = prev.findIndex((c) => c.productId === productId && c.variantId === variant.id);
      const nextCart =
        idx >= 0
          ? prev.map((entry, i) =>
              i === idx
                ? {
                    ...entry,
                    quantity: Math.min(variant.stock, Math.max(entry.quantity, desiredQty)),
                  }
                : entry
            )
          : [...prev, { productId, variantId: variant.id, quantity: desiredQty }];

      setCart(nextCart);
      void syncCartToServer(nextCart);

      setSelectedProductId(null);
      setPreviewProduct(null);
      setIsCartOpen(false);
      setIsCheckoutOpen(true);
      return true;
    },
    [products, showToast, syncCartToServer]
  );

  const addComboToCart = useCallback(
    (combo: ComboOffer): boolean => {
      const built = buildComboCartAdditions(combo, products);
      if (!built.ok) {
        showToast(built.error, 'error');
        return false;
      }
      const prev = cartRef.current;
      for (const addition of built.items) {
        const product = products.find((p) => p.id === addition.productId && isProductPubliclyVisible(p));
        const resolved = product ? getProductVariantOrDefault(product, addition.variantId) : null;
        const inBag =
          prev.find((c) => c.productId === addition.productId && c.variantId === addition.variantId)
            ?.quantity ?? 0;
        if (!product || !resolved || resolved.variant.stock < inBag + addition.quantity) {
          showToast(`Insufficient stock for "${combo.title}".`, 'error');
          return false;
        }
      }

      let nextCart = [...prev];
      for (const addition of built.items) {
        const idx = nextCart.findIndex(
          (c) => c.productId === addition.productId && c.variantId === addition.variantId
        );
        if (idx >= 0) {
          nextCart[idx] = {
            ...nextCart[idx],
            quantity: nextCart[idx].quantity + addition.quantity,
          };
        } else {
          nextCart = [...nextCart, addition];
        }
      }

      setCart(nextCart);
      void syncCartToServer(nextCart, { showAdjustmentToast: true });

      showToast(`Added "${combo.title}" combo set to your bag`, 'success');
      setIsCartOpen(true);
      return true;
    },
    [products, showToast, syncCartToServer]
  );

  const updateCartQuantity = useCallback(
    (productId: string, variantId: string, quantity: number) => {
      const prev = cartRef.current;
      let nextCart: CartItem[];
      if (quantity <= 0) {
        nextCart = prev.filter((c) => !(c.productId === productId && c.variantId === variantId));
      } else {
        const product = products.find((p) => p.id === productId);
        const resolved = product ? getProductVariantOrDefault(product, variantId) : null;
        const maxStock = resolved?.variant.stock ?? quantity;
        if (quantity > maxStock) {
          showToast(`Maximum available stock is ${maxStock}.`, 'error');
        }
        const clamped = Math.min(quantity, maxStock);
        nextCart = prev.map((c) =>
          c.productId === productId && c.variantId === variantId ? { ...c, quantity: clamped } : c
        );
      }
      setCart(nextCart);
      void syncCartToServer(nextCart, { showAdjustmentToast: true });
    },
    [products, showToast, syncCartToServer]
  );

  const removeFromCart = useCallback(
    (productId: string, variantId: string) => {
      const nextCart = cartRef.current.filter(
        (c) => !(c.productId === productId && c.variantId === variantId)
      );
      setCart(nextCart);
      void syncCartToServer(nextCart);
    },
    [syncCartToServer]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    setCartValidation(null);
    void syncCartToServer([]);
  }, [syncCartToServer]);

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        showToast(exists ? 'Removed from saved beauty list' : 'Saved to your beauty wishlist');
        return next;
      });
    },
    [showToast]
  );

  const validatePromo = useCallback(
    (code: string) => {
      const cleaned = code.trim().toUpperCase();
      if (!cleaned) {
        return { valid: false, discountBdt: 0, message: 'Enter a promo code.' };
      }
      const lines = hydratedCart.map((entry) => ({
        productId: entry.product.id,
        categoryId: entry.product.categoryId,
        categoryIds: entry.product.categoryIds,
        lineTotalBdt: entry.lineTotalBdt,
      }));
      const subtotalAfterComboBdt = Math.max(0, cartSubtotalBdt - comboSavingsBdt);
      const evaluation = evaluatePromoCode({
        rawCode: cleaned,
        promos,
        lines,
        subtotalAfterComboBdt,
      });
      return {
        valid: evaluation.valid,
        discountBdt: evaluation.discountBdt,
        message: evaluation.message ?? '',
        promo: evaluation.valid
          ? promos.find((p) => p.code.trim().toUpperCase() === cleaned)
          : undefined,
      };
    },
    [promos, hydratedCart, cartSubtotalBdt, comboSavingsBdt]
  );

  const placeOrder = useCallback(
    async (
      input: Omit<PlaceOrderInput, 'cart' | 'comboSavingsBdt'> & {
        paymentFlow?: PaymentFlow;
        paymentProvider?: PaymentProvider;
      }
    ): Promise<AsyncOrderResult> => {
      try {
        const res = await apiClient.createOrder({
          items: cartRef.current,
          customer: input.customer,
          customerId: activeCustomer?.id,
          guestSessionId: activeCustomer ? undefined : guestSessionId,
          idempotencyKey: input.idempotencyKey,
          saveAddress: input.saveAddress,
          addressLabel: input.addressLabel,
          paymentMethod: input.paymentMethod,
          paymentFlow: input.paymentFlow,
          paymentProvider: input.paymentProvider,
          paymentReference: input.paymentReference,
          promoCode: input.promoCode,
        });
        setCart([]);
        setCartValidation(null);
        setTrackedOrderQuery(res.order.id);
        setTrackedOrderPhone(res.order.customer.phone);
        setRecentOrderIds((prev) => [
          res.order.id,
          ...prev.filter((id) => id !== res.order.id),
        ]);
        if (activeCustomer) {
          if (input.saveAddress) {
            try {
              const refreshedCustomer = await apiClient.fetchCustomerMe(customerToken);
              setActiveCustomer(refreshedCustomer.customer);
              setCustomerOrders(refreshedCustomer.orders);
              window.localStorage.setItem(
                CUSTOMER_PROFILE_KEY,
                JSON.stringify(refreshedCustomer.customer)
              );
            } catch {
              setCustomerOrders((prev) => [
                res.order,
                ...prev.filter((o) => o.id !== res.order.id),
              ]);
            }
          } else {
            setCustomerOrders((prev) => [
              res.order,
              ...prev.filter((o) => o.id !== res.order.id),
            ]);
          }
        }
        await refreshCatalog();
        showToast(
          res.deduplicated
            ? `Order ${res.order.id} already created`
            : res.order.paymentFlow === 'gateway'
            ? `Order ${res.order.id} created — complete payment to confirm`
            : `Order ${res.order.id} confirmed!`,
          'success'
        );
        return { ok: true, order: res.order };
      } catch (err) {
        const error = err instanceof ApiError ? err.message : 'Unable to complete checkout.';
        showToast(error, 'error');
        return { ok: false, error };
      }
    },
    [activeCustomer, customerToken, guestSessionId, refreshCatalog, showToast]
  );

  const syncUpdatedCustomerOrder = useCallback((updatedOrder: Order) => {
    setCustomerOrders((prev) =>
      prev.some((o) => o.id === updatedOrder.id)
        ? prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
        : prev
    );
  }, []);

  const initiateGatewayPayment = useCallback(
    async (
      orderId: string,
      provider?: 'sslcommerz' | 'bkash' | 'nagad'
    ): Promise<{ ok: true; session: InitiateGatewayResponse } | { ok: false; error: string }> => {
      try {
        const session = await apiClient.initiateGatewayPayment({ orderId, provider });
        return { ok: true, session };
      } catch (err) {
        const error =
          err instanceof ApiError ? err.message : 'Unable to initialize payment gateway.';
        showToast(error, 'error');
        return { ok: false, error };
      }
    },
    [showToast]
  );

  const authorizeSandboxPayment = useCallback(
    async (payload: {
      transactionId: string;
      orderId: string;
      provider: 'sslcommerz' | 'bkash' | 'nagad';
      initSignature: string;
      outcome: 'Paid' | 'Failed' | 'Cancelled';
      cancelOrderOnFailure?: boolean;
      failureReason?: string;
    }): Promise<AsyncOrderResult> => {
      try {
        const res = await apiClient.authorizeSandboxPayment(payload);
        syncUpdatedCustomerOrder(res.order);
        await refreshCatalog();
        if (res.order.paymentStatus === 'Paid') {
          showToast(`Payment confirmed via ${res.order.paymentMethod}!`, 'success');
        } else {
          showToast(`Payment ${res.order.paymentStatus.toLowerCase()}.`, 'error');
        }
        return { ok: true, order: res.order };
      } catch (err) {
        const error =
          err instanceof ApiError ? err.message : 'Unable to verify sandbox payment.';
        showToast(error, 'error');
        return { ok: false, error };
      }
    },
    [refreshCatalog, showToast, syncUpdatedCustomerOrder]
  );

  const cancelCustomerOrder = useCallback(
    async (orderId: string, phone: string, reason: string): Promise<AsyncOrderResult> => {
      try {
        const res = await apiClient.cancelOrderByCustomer(orderId, phone, reason);
        syncUpdatedCustomerOrder(res.order);
        await refreshCatalog();
        showToast(`Order ${res.order.id} cancelled and stock restored.`, 'success');
        return { ok: true, order: res.order };
      } catch (err) {
        const error = err instanceof ApiError ? err.message : 'Unable to cancel order.';
        showToast(error, 'error');
        return { ok: false, error };
      }
    },
    [refreshCatalog, showToast, syncUpdatedCustomerOrder]
  );

  const hasAdminPermission = useCallback(
    (permission: AdminPermissionKey): boolean =>
      checkAdminPermission(adminPermissions, permission),
    [adminPermissions]
  );

  const handleAdminError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof ApiError && err.status === 401) {
        setAdminToken(null);
        setAdminActor(null);
        setAdminPermissions([]);
        setAdminUsers([]);
        setAdminReports(null);
        setAuditLogsPage(null);
        setOrders([]);
        setCustomers([]);
        setInventoryBatches([]);
        setPurchaseEntries([]);
        setStockMovements([]);
        setReturnRecords([]);
        setGatewayReadiness(null);
        showToast('Staff session expired. Please sign in again.', 'error');
        return;
      }
      const msg = err instanceof ApiError ? err.message : fallbackMessage;
      showToast(msg, 'error');
    },
    [showToast]
  );

  const loadAdminStoreWithToken = useCallback(
    async (token: string) => {
      const [store, meRes, payCfg, reportsRes] = await Promise.all([
        apiClient.fetchAdminStore(token),
        apiClient.fetchAdminMe(token).catch(() => null),
        apiClient.fetchPaymentGatewayReadiness(token).catch(() => null),
        apiClient.fetchAdminReports(token).catch(() => null),
      ]);
      setProducts(store.products);
      setCategories(store.categories);
      setBrands(store.brands);
      setSkinTypes(store.skinTypes ?? []);
      setSkinConcerns(store.skinConcerns ?? []);
      setCombos(store.combos);
      setPromos(store.promos);
      setReviews(store.reviews ?? []);
      setSettings(normalizeSettings(store.settings));
      setOrders(store.orders);
      setCustomers(store.customers);
      setInventoryBatches(store.inventoryBatches ?? []);
      setPurchaseEntries(store.purchaseEntries ?? []);
      setStockMovements(store.stockMovements ?? []);
      setReturnRecords(store.returnRecords ?? []);
      if (meRes) {
        setAdminActor(meRes.user);
        setAdminPermissions(meRes.permissions);
        if (checkAdminPermission(meRes.permissions, 'rbac.manage')) {
          const usersRes = await apiClient.fetchAdminUsers(token).catch(() => null);
          if (usersRes) {
            setAdminUsers(usersRes.users);
            setRolePermissions(usersRes.rolePermissions);
          }
        } else {
          setAdminUsers([]);
        }
        if (checkAdminPermission(meRes.permissions, 'audit.view')) {
          const logsRes = await apiClient
            .fetchAuditLogs(token, { page: 1, pageSize: 25 })
            .catch(() => null);
          if (logsRes) setAuditLogsPage(logsRes);
        } else {
          setAuditLogsPage(null);
        }
      }
      if (payCfg) {
        setGatewayReadiness(payCfg.readiness);
      }
      if (reportsRes) {
        setAdminReports(reportsRes);
      }
    },
    [normalizeSettings]
  );

  const submitProductReview = useCallback(
    async (
      productId: string,
      payload: {
        authorName: string;
        location?: string;
        rating: number;
        title?: string;
        comment: string;
        skinType?: string;
        orderId?: string;
        customerPhone?: string;
        images?: string[];
      }
    ): Promise<ReviewMutationResult> => {
      try {
        const res = await apiClient.submitProductReview(productId, {
          ...payload,
          customerPhone: payload.customerPhone ?? activeCustomer?.phone,
          customerId: activeCustomer?.id,
        });
        setReviews((prev) => [res.review, ...prev.filter((r) => r.id !== res.review.id)]);
        void refreshCatalog();
        showToast('Thank you! Your review has been published.', 'success');
        return { ok: true, review: res.review };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to submit review.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [activeCustomer?.id, activeCustomer?.phone, refreshCatalog, showToast]
  );

  const moderateReview = useCallback(
    async (
      reviewId: string,
      patch: { active?: boolean; featuredOnHome?: boolean }
    ): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.moderateReview(adminToken, reviewId, patch);
        setReviews((prev) => prev.map((r) => (r.id === reviewId ? res.review : r)));
        showToast('Review status updated', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to update review.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteReview = useCallback(
    async (reviewId: string): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        await apiClient.deleteReview(adminToken, reviewId);
        setReviews((prev) => prev.filter((r) => r.id !== reviewId));
        showToast('Review removed');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to delete review.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const refreshAdminStore = useCallback(async () => {
    if (!adminToken) return;
    try {
      await loadAdminStoreWithToken(adminToken);
      showToast('Synced latest store state from server');
    } catch (err) {
      handleAdminError(err, 'Could not refresh admin store.');
    }
  }, [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]);

  const refreshAdminReports = useCallback(async () => {
    if (!adminToken) return;
    try {
      const reports = await apiClient.fetchAdminReports(adminToken);
      setAdminReports(reports);
    } catch (err) {
      handleAdminError(err, 'Could not load reports.');
    }
  }, [adminToken, handleAdminError]);

  const refreshAuditLogs = useCallback(
    async (params?: {
      category?: AuditCategory | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    }) => {
      if (!adminToken) return;
      try {
        const page = await apiClient.fetchAuditLogs(adminToken, params);
        setAuditLogsPage(page);
      } catch (err) {
        handleAdminError(err, 'Could not load audit logs.');
      }
    },
    [adminToken, handleAdminError]
  );

  const bootstrapAdmin = useCallback(
    async (passcode: string) => {
      try {
        const res = await apiClient.bootstrapAdmin(passcode);
        setAdminToken(res.token);
        if (res.user) setAdminActor(res.user);
        if (res.permissions) setAdminPermissions(res.permissions);
        await Promise.all([refreshAdminStatus(), loadAdminStoreWithToken(res.token)]);
        showToast('Owner passcode set and portal unlocked', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Could not set owner passcode.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [refreshAdminStatus, loadAdminStoreWithToken, showToast]
  );

  const loginAdmin = useCallback(
    async (passcode: string) => {
      try {
        const res = await apiClient.loginAdmin(passcode);
        setAdminToken(res.token);
        if (res.user) setAdminActor(res.user);
        if (res.permissions) setAdminPermissions(res.permissions);
        await loadAdminStoreWithToken(res.token);
        showToast('Signed in to Admin Dashboard', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Incorrect owner passcode.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [loadAdminStoreWithToken, showToast]
  );

  const loginAdminWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const res = await apiClient.loginAdminWithEmail(email, password);
        setAdminToken(res.token);
        setAdminActor(res.user);
        setAdminPermissions(res.permissions);
        await loadAdminStoreWithToken(res.token);
        showToast(`Signed in as ${res.user.name} (${res.user.role})`, 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Invalid staff credentials.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [loadAdminStoreWithToken, showToast]
  );

  const logoutAdmin = useCallback(() => {
    void apiClient.logoutAdmin(adminToken).catch(() => {});
    setAdminToken(null);
    setAdminActor(null);
    setAdminPermissions([]);
    setAdminUsers([]);
    setAdminReports(null);
    setAuditLogsPage(null);
    setOrders([]);
    setCustomers([]);
    setInventoryBatches([]);
    setPurchaseEntries([]);
    setStockMovements([]);
    setReturnRecords([]);
    void refreshCatalog();
    showToast('Signed out of Admin Dashboard');
  }, [adminToken, refreshCatalog, showToast]);

  const updateCustomerStatus = useCallback(
    async (customerId: string, accountStatus: CustomerAccountStatus): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.updateCustomerAccountStatus(
          adminToken,
          customerId,
          accountStatus
        );
        setCustomers((prev) =>
          prev.map((c) => (c.id === customerId ? res.customer : c))
        );
        showToast(`Customer status set to "${accountStatus}"`, 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to update customer account status.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertAdminUser = useCallback(
    async (payload: {
      id?: string;
      name: string;
      email: string;
      role: AdminRole;
      active: boolean;
      password?: string;
      customPermissions?: AdminPermissionKey[];
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'Admin session required.' };
      try {
        await apiClient.saveAdminUser(adminToken, payload);
        const usersRes = await apiClient.fetchAdminUsers(adminToken);
        setAdminUsers(usersRes.users);
        setRolePermissions(usersRes.rolePermissions);
        showToast(`Saved staff account for ${payload.name}`, 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save staff account.';
        handleAdminError(err, msg);
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteAdminUser = useCallback(
    async (userId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'Admin session required.' };
      try {
        await apiClient.deleteAdminUser(adminToken, userId);
        setAdminUsers((prev) => prev.filter((u) => u.id !== userId));
        showToast('Staff account removed');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to remove staff account.';
        handleAdminError(err, msg);
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const saveRolePermissions = useCallback(
    async (
      nextPermissions: Partial<Record<AdminRole, AdminPermissionKey[]>>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!adminToken) return { ok: false, error: 'Admin session required.' };
      try {
        const res = await apiClient.updateRolePermissions(adminToken, nextPermissions);
        setRolePermissions(res.rolePermissions);
        const meRes = await apiClient.fetchAdminMe(adminToken).catch(() => null);
        if (meRes) {
          setAdminActor(meRes.user);
          setAdminPermissions(meRes.permissions);
        }
        showToast('Role permissions updated', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to update role permissions.';
        handleAdminError(err, msg);
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertProduct = useCallback(
    async (product: Product): Promise<ProductMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.upsertProduct(adminToken, product);
        await loadAdminStoreWithToken(adminToken);
        showToast(`Saved "${res.product.name}"`, 'success');
        return { ok: true, product: res.product };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save product.';
        handleAdminError(err, 'Failed to save product.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!adminToken) return;
      try {
        await apiClient.deleteProduct(adminToken, productId);
        setProducts((prev) => prev.filter((p) => p.id !== productId));
        setCart((prev) => prev.filter((c) => c.productId !== productId));
        showToast('Product deleted from catalog');
      } catch (err) {
        handleAdminError(err, 'Failed to delete product.');
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertCategory = useCallback(
    async (cat: CategoryRecord): Promise<CategoryMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.upsertCategory(adminToken, cat);
        setCategories((prev) => {
          const exists = prev.some((c) => c.id === res.category.id);
          return exists
            ? prev.map((c) => (c.id === res.category.id ? res.category : c))
            : [...prev, res.category];
        });
        if (Array.isArray(res.products)) {
          setProducts(res.products);
        }
        showToast(`Category "${res.category.name}" saved`, 'success');
        return { ok: true, category: res.category };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save category.';
        handleAdminError(err, 'Failed to save category.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const getCategoryReferences = useCallback(
    async (catId: string): Promise<CategoryReferencesResponse | null> => {
      if (!adminToken) return null;
      try {
        const res = await apiClient.getCategoryReferences(adminToken, catId);
        return res.references;
      } catch (err) {
        handleAdminError(err, 'Failed to inspect category references.');
        return null;
      }
    },
    [adminToken, handleAdminError]
  );

  const assignCategoryProducts = useCallback(
    async (catId: string, productIds: string[]): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.assignCategoryProducts(adminToken, catId, productIds);
        setProducts(res.products);
        showToast('Category product assignments updated', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to assign products.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const resolveCategoryRemoval = useCallback(
    async (
      catId: string,
      mode: 'deactivate' | 'reassign',
      targetCategoryId?: string
    ): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.resolveCategoryRemoval(adminToken, catId, {
          mode,
          targetCategoryId,
        });
        setCategories(res.categories);
        setProducts(res.products);
        const label =
          res.resolvedAction === 'deactivated'
            ? 'Category deactivated while preserving history'
            : res.resolvedAction === 'reassigned-and-deactivated'
            ? 'Items reassigned and category archived for order history'
            : 'Items reassigned and category deleted';
        showToast(label, 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to resolve category removal.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteCategory = useCallback(
    async (catId: string): Promise<CategoryDeleteResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.deleteCategory(adminToken, catId);
        setCategories((prev) => prev.filter((c) => c.id !== catId));
        showToast('Category permanently deleted');
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const references = err.details?.references as CategoryReferencesResponse | undefined;
          return { ok: false, error: err.message, references };
        }
        const msg = err instanceof ApiError ? err.message : 'Failed to delete category.';
        handleAdminError(err, 'Failed to delete category.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertBrand = useCallback(
    async (brand: BrandRecord): Promise<BrandMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.upsertBrand(adminToken, brand);
        setBrands((prev) => {
          const exists = prev.some((b) => b.id === res.brand.id);
          const next = exists
            ? prev.map((b) => (b.id === res.brand.id ? res.brand : b))
            : [...prev, res.brand];
          return sortBrands(next);
        });
        if (Array.isArray(res.products)) {
          setProducts(res.products);
        }
        showToast(`Brand "${res.brand.name}" saved`, 'success');
        return { ok: true, brand: res.brand };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save brand.';
        handleAdminError(err, 'Failed to save brand.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const getBrandReferences = useCallback(
    async (brandId: string): Promise<BrandReferencesResponse | null> => {
      if (!adminToken) return null;
      try {
        const res = await apiClient.getBrandReferences(adminToken, brandId);
        return res.references;
      } catch (err) {
        handleAdminError(err, 'Failed to check brand references.');
        return null;
      }
    },
    [adminToken, handleAdminError]
  );

  const assignBrandProducts = useCallback(
    async (brandId: string, productIds: string[]): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.assignBrandProducts(adminToken, brandId, productIds);
        setProducts(res.products);
        showToast('Brand product assignments updated', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to assign products to brand.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const resolveBrandRemoval = useCallback(
    async (
      brandId: string,
      mode: 'deactivate' | 'archive' | 'unarchive' | 'reassign',
      targetBrandId?: string
    ): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.resolveBrandRemoval(adminToken, brandId, {
          mode,
          targetBrandId,
        });
        setBrands(sortBrands(res.brands));
        setProducts(res.products);
        const msg =
          res.resolvedAction === 'deactivated'
            ? 'Brand deactivated (kept safely for order history)'
            : res.resolvedAction === 'archived'
            ? 'Brand archived and hidden from storefront'
            : res.resolvedAction === 'unarchived'
            ? 'Brand restored from archive'
            : res.resolvedAction === 'reassigned-and-archived'
            ? 'Products reassigned and brand archived safely for order history'
            : 'Products reassigned and brand permanently deleted';
        showToast(msg, 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to resolve brand update.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteBrand = useCallback(
    async (brandId: string): Promise<BrandDeleteResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.deleteBrand(adminToken, brandId);
        setBrands((prev) => prev.filter((b) => b.id !== brandId));
        showToast('Brand permanently deleted');
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const references = err.details?.references as BrandReferencesResponse | undefined;
          return { ok: false, error: err.message, references };
        }
        const msg = err instanceof ApiError ? err.message : 'Failed to delete brand.';
        handleAdminError(err, 'Failed to delete brand.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertSkinType = useCallback(
    async (skinType: SkinTypeRecord): Promise<SkinTypeMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.upsertSkinType(adminToken, skinType);
        setSkinTypes((prev) => {
          const exists = prev.some((st) => st.id === res.skinType.id);
          const next = exists
            ? prev.map((st) => (st.id === res.skinType.id ? res.skinType : st))
            : [...prev, res.skinType];
          return sortSkinTaxonomy(next);
        });
        if (Array.isArray(res.products)) {
          setProducts(res.products);
        }
        showToast(`Skin type "${res.skinType.name}" saved`, 'success');
        return { ok: true, skinType: res.skinType };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save skin type.';
        handleAdminError(err, 'Failed to save skin type.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const assignSkinTypeProducts = useCallback(
    async (skinTypeId: string, productIds: string[]): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.assignSkinTypeProducts(adminToken, skinTypeId, productIds);
        setProducts(res.products);
        showToast('Skin type product assignments updated', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to assign products to skin type.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteSkinType = useCallback(
    async (skinTypeId: string): Promise<TaxonomyDeleteResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.deleteSkinType(adminToken, skinTypeId);
        setSkinTypes((prev) => prev.filter((st) => st.id !== skinTypeId));
        showToast('Skin type deleted');
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const productCount = err.details?.productCount as number | undefined;
          return { ok: false, error: err.message, productCount };
        }
        const msg = err instanceof ApiError ? err.message : 'Failed to delete skin type.';
        handleAdminError(err, 'Failed to delete skin type.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertSkinConcern = useCallback(
    async (skinConcern: SkinConcernRecord): Promise<SkinConcernMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.upsertSkinConcern(adminToken, skinConcern);
        setSkinConcerns((prev) => {
          const exists = prev.some((sc) => sc.id === res.skinConcern.id);
          const next = exists
            ? prev.map((sc) => (sc.id === res.skinConcern.id ? res.skinConcern : sc))
            : [...prev, res.skinConcern];
          return sortSkinTaxonomy(next);
        });
        if (Array.isArray(res.products)) {
          setProducts(res.products);
        }
        showToast(`Skin concern "${res.skinConcern.name}" saved`, 'success');
        return { ok: true, skinConcern: res.skinConcern };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to save skin concern.';
        handleAdminError(err, 'Failed to save skin concern.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const assignSkinConcernProducts = useCallback(
    async (concernId: string, productIds: string[]): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.assignSkinConcernProducts(adminToken, concernId, productIds);
        setProducts(res.products);
        showToast('Skin concern product assignments updated', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to assign products to skin concern.');
        return false;
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteSkinConcern = useCallback(
    async (concernId: string): Promise<TaxonomyDeleteResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.deleteSkinConcern(adminToken, concernId);
        setSkinConcerns((prev) => prev.filter((sc) => sc.id !== concernId));
        showToast('Skin concern deleted');
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const productCount = err.details?.productCount as number | undefined;
          return { ok: false, error: err.message, productCount };
        }
        const msg = err instanceof ApiError ? err.message : 'Failed to delete skin concern.';
        handleAdminError(err, 'Failed to delete skin concern.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const upsertCombo = useCallback(
    async (combo: ComboOffer) => {
      if (!adminToken) return;
      try {
        const res = await apiClient.upsertCombo(adminToken, combo);
        setCombos((prev) => {
          const exists = prev.some((c) => c.id === res.combo.id);
          return exists
            ? prev.map((c) => (c.id === res.combo.id ? res.combo : c))
            : [res.combo, ...prev];
        });
        showToast(`Combo offer "${res.combo.title}" saved`, 'success');
      } catch (err) {
        handleAdminError(err, 'Failed to save combo offer.');
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deleteCombo = useCallback(
    async (comboId: string) => {
      if (!adminToken) return;
      try {
        await apiClient.deleteCombo(adminToken, comboId);
        setCombos((prev) => prev.filter((c) => c.id !== comboId));
        showToast('Combo offer removed');
      } catch (err) {
        handleAdminError(err, 'Failed to delete combo offer.');
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, nextStatus: OrderStatus, note?: string) => {
      if (!adminToken) return;
      try {
        await apiClient.updateOrderStatus(adminToken, orderId, nextStatus, note);
        await loadAdminStoreWithToken(adminToken);
        showToast(`Order ${orderId} updated to ${nextStatus}`, 'success');
      } catch (err) {
        handleAdminError(err, 'Failed to update order status.');
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const updateOrderPaymentStatus = useCallback(
    async (
      orderId: string,
      paymentStatus: PaymentStatus,
      note?: string,
      paymentReference?: string
    ): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        await apiClient.updateOrderPaymentStatus(adminToken, orderId, {
          paymentStatus,
          note,
          paymentReference,
        });
        await loadAdminStoreWithToken(adminToken);
        showToast(`Payment status set to ${paymentStatus}`, 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to update payment status.');
        return false;
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const addOrderInternalNote = useCallback(
    async (orderId: string, note: string): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        await apiClient.addOrderInternalNote(adminToken, orderId, note);
        await loadAdminStoreWithToken(adminToken);
        showToast('Internal staff note added', 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to add internal note.');
        return false;
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const refundOrderPayment = useCallback(
    async (
      orderId: string,
      payload: {
        amountBdt: number;
        reason: string;
        method?: string;
        refundTrxId?: string;
        markOrderRefunded?: boolean;
      }
    ): Promise<boolean> => {
      if (!adminToken) return false;
      try {
        const res = await apiClient.refundOrderPayment(adminToken, orderId, payload);
        await loadAdminStoreWithToken(adminToken);
        showToast(`Refund ${res.refund.id} (৳${res.refund.amountBdt}) recorded`, 'success');
        return true;
      } catch (err) {
        handleAdminError(err, 'Failed to process refund.');
        return false;
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const recordPurchaseEntry = useCallback(
    async (payload: {
      productId: string;
      variantId: string;
      quantity: number;
      batchNumber: string;
      purchaseDate: string;
      expiryDate?: string;
      supplierRef?: string;
      unitCostBdt?: number;
      notes?: string;
    }): Promise<InventoryMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.recordPurchaseEntry(adminToken, payload);
        await loadAdminStoreWithToken(adminToken);
        showToast(
          `Received +${res.entry.quantity} units in lot ${res.batch.batchNumber}`,
          'success'
        );
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to record purchase entry.';
        handleAdminError(err, 'Failed to record purchase entry.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const adjustStock = useCallback(
    async (payload: {
      productId: string;
      variantId: string;
      delta: number;
      adjustmentType?: 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff';
      batchId?: string;
      reason: string;
    }): Promise<InventoryMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.adjustStock(adminToken, payload);
        await loadAdminStoreWithToken(adminToken);
        showToast('Stock adjustment logged in movement history', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to apply stock adjustment.';
        handleAdminError(err, 'Failed to apply stock adjustment.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const updateLowStockThreshold = useCallback(
    async (payload: {
      scope: 'global' | 'sku';
      threshold: number;
      productId?: string;
      variantId?: string;
    }): Promise<InventoryMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        await apiClient.updateLowStockThreshold(adminToken, payload);
        await loadAdminStoreWithToken(adminToken);
        showToast('Low-stock threshold updated', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to update threshold.';
        handleAdminError(err, 'Failed to update threshold.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const processOrderReturn = useCallback(
    async (
      orderId: string,
      payload: {
        reason: string;
        notes?: string;
        items: {
          productId: string;
          variantId: string;
          quantity: number;
          disposition: ReturnDisposition;
          batchId?: string;
        }[];
      }
    ): Promise<InventoryMutationResult> => {
      if (!adminToken) return { ok: false, error: 'Owner session required.' };
      try {
        const res = await apiClient.processOrderReturn(adminToken, orderId, payload);
        await loadAdminStoreWithToken(adminToken);
        showToast(`Return ${res.returnRecord.id} processed`, 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to process order return.';
        handleAdminError(err, 'Failed to process order return.');
        return { ok: false, error: msg };
      }
    },
    [adminToken, loadAdminStoreWithToken, handleAdminError, showToast]
  );

  const upsertPromo = useCallback(
    async (promo: PromoCode) => {
      if (!adminToken) return;
      try {
        const res = await apiClient.upsertPromo(adminToken, promo);
        setPromos((prev) => {
          const exists = prev.some((p) => p.code === res.promo.code);
          return exists
            ? prev.map((p) => (p.code === res.promo.code ? res.promo : p))
            : [res.promo, ...prev];
        });
        showToast(`Promo code ${res.promo.code} saved`, 'success');
      } catch (err) {
        handleAdminError(err, 'Failed to save promo code.');
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const deletePromo = useCallback(
    async (code: string) => {
      if (!adminToken) return;
      try {
        await apiClient.deletePromo(adminToken, code);
        setPromos((prev) => prev.filter((p) => p.code !== code));
        showToast(`Promo ${code} removed`);
      } catch (err) {
        handleAdminError(err, 'Failed to delete promo code.');
      }
    },
    [adminToken, handleAdminError, showToast]
  );

  const updateSettings = useCallback(
    async (nextSettings: StoreSettings) => {
      if (!adminToken) return;
      try {
        const res = await apiClient.updateSettings(adminToken, nextSettings);
        setSettings(normalizeSettings(res.settings));
        showToast('Store settings & navigation saved', 'success');
      } catch (err) {
        handleAdminError(err, 'Failed to save store settings.');
      }
    },
    [adminToken, handleAdminError, normalizeSettings, showToast]
  );

  const presignMediaUpload = useCallback(
    async (meta: {
      fileName: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp';
      sizeBytes: number;
      folder?:
        | 'products'
        | 'categories'
        | 'brands'
        | 'skin-types'
        | 'skin-concerns'
        | 'banners'
        | 'branding'
        | 'pages';
    }): Promise<MediaPresignResponse | null> => {
      if (!adminToken) return null;
      try {
        return await apiClient.presignMedia(adminToken, meta);
      } catch (err) {
        handleAdminError(err, 'Could not prepare media upload descriptor.');
        return null;
      }
    },
    [adminToken, handleAdminError]
  );

  const resetDemoData = useCallback(async () => {
    if (!adminToken) return;
    try {
      const store = await apiClient.resetAdminStore(adminToken);
      setProducts(store.products);
      setCategories(store.categories);
      setBrands(store.brands);
      setSkinTypes(store.skinTypes ?? []);
      setSkinConcerns(store.skinConcerns ?? []);
      setCombos(store.combos);
      setPromos(store.promos);
      setReviews(store.reviews ?? []);
      setSettings(normalizeSettings(store.settings));
      setOrders(store.orders);
      setCustomers(store.customers);
      setInventoryBatches(store.inventoryBatches ?? []);
      setPurchaseEntries(store.purchaseEntries ?? []);
      setStockMovements(store.stockMovements ?? []);
      setReturnRecords(store.returnRecords ?? []);
      setCart([]);
      showToast('Store restored to default demo catalog & orders', 'success');
    } catch (err) {
      handleAdminError(err, 'Failed to reset store data.');
    }
  }, [adminToken, handleAdminError, normalizeSettings, showToast]);

  const value: StoreContextValue = {
    isCatalogLoading,
    snapshot,
    products,
    activeProducts,
    categories,
    activeCategories,
    brands,
    activeBrands,
    skinTypes,
    activeSkinTypes,
    skinConcerns,
    activeSkinConcerns,
    combos,
    activeCombos,
    orders,
    customerOrders,
    recentOrderIds,
    inventoryBatches,
    purchaseEntries,
    stockMovements,
    returnRecords,
    promos,
    reviews,
    activeReviews,
    settings,
    locale: effectiveLocale,
    banglaEnabled,
    setLocale,
    t,
    themePreviewColors,
    setThemePreviewColors,
    cart,
    hydratedCart,
    cartCount,
    cartSubtotalBdt,
    comboSavingsBdt,
    guestSessionId,
    cartValidation,
    isValidatingCart,
    selectedDeliveryZone,
    setSelectedDeliveryZone,
    revalidateCart,
    wishlist,
    recentlyViewedIds,
    recentlyViewedProducts,
    trackProductView,
    activeCustomer,
    isAccountOpen,
    setIsAccountOpen,
    signInCustomer,
    registerCustomer,
    updateCustomerProfile,
    requestPasswordReset,
    confirmPasswordReset,
    saveCustomerAddress,
    deleteCustomerAddress,
    signOutCustomer,
    activeView,
    setActiveView: navigateToView,
    navigateToView,
    navigateToTarget,
    selectedCategorySlug,
    selectedBrandSlug,
    selectedBrandName,
    selectedSkinTypeSlug,
    selectedSkinConcernSlug,
    selectedSkinType,
    selectedSkinConcern,
    searchPageQuery,
    setSearchPageQuery,
    openCategoryBySlug,
    openCategoryDetail,
    openBrandBySlug,
    openBrandDetail,
    openSkinTypeBySlug,
    openSkinTypeDetail,
    openSkinConcernBySlug,
    openSkinConcernDetail,
    openSearchResults,
    filters,
    setFilters,
    resetFilters,
    browseByCategory,
    browseByBrand,
    browseBySkinProfile,
    selectedProduct,
    isPreviewModal: Boolean(previewProduct),
    openProductModal,
    openProductPreviewModal,
    closeProductModal,
    savedOnly,
    setSavedOnly,
    openWishlistView,
    openCatalogView,
    isCartOpen,
    setIsCartOpen,
    isCheckoutOpen,
    setIsCheckoutOpen,
    trackedOrderQuery,
    setTrackedOrderQuery,
    trackedOrderPhone,
    setTrackedOrderPhone,
    openOrderTracker,
    addToCart,
    buyNow,
    addComboToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    toggleWishlist,
    placeOrder,
    initiateGatewayPayment,
    authorizeSandboxPayment,
    cancelCustomerOrder,
    validatePromo,
    submitProductReview,
    moderateReview,
    deleteReview,
    isAdminAuthenticated: Boolean(adminToken),
    adminActor,
    adminPermissions,
    hasAdminPermission,
    adminUsers,
    rolePermissions,
    adminReports,
    auditLogsPage,
    adminStatus,
    gatewayReadiness,
    refreshAdminStatus,
    refreshAdminStore,
    refreshAdminReports,
    refreshAuditLogs,
    bootstrapAdmin,
    loginAdmin,
    loginAdminWithEmail,
    logoutAdmin,
    updateCustomerStatus,
    upsertAdminUser,
    deleteAdminUser,
    saveRolePermissions,
    upsertProduct,
    deleteProduct,
    upsertCategory,
    getCategoryReferences,
    assignCategoryProducts,
    resolveCategoryRemoval,
    deleteCategory,
    upsertBrand,
    getBrandReferences,
    assignBrandProducts,
    resolveBrandRemoval,
    deleteBrand,
    upsertSkinType,
    assignSkinTypeProducts,
    deleteSkinType,
    upsertSkinConcern,
    assignSkinConcernProducts,
    deleteSkinConcern,
    upsertCombo,
    deleteCombo,
    updateOrderStatus,
    updateOrderPaymentStatus,
    addOrderInternalNote,
    refundOrderPayment,
    recordPurchaseEntry,
    adjustStock,
    updateLowStockThreshold,
    processOrderReturn,
    upsertPromo,
    deletePromo,
    updateSettings,
    presignMediaUpload,
    resetDemoData,
    toast,
    dismissToast,
    showToast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}
