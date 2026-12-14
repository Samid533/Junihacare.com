/**
 * Core Domain Types for Juniha Care Single-Vendor E-Commerce Platform.
 */

export type ProductCategory = string;

export type SkinType = string;

export type SkinConcern = string;

export interface SkinTypeRecord {
  id: string;
  slug: string;
  name: string;
  nameBn: string;
  description: string;
  descriptionBn?: string;
  climateNote?: string;
  imageUrl?: string;
  iconKey?: string;
  sortOrder: number;
  active: boolean;
}

export interface SkinConcernRecord {
  id: string;
  slug: string;
  name: string;
  nameBn: string;
  description: string;
  descriptionBn?: string;
  routineHint?: string;
  imageUrl?: string;
  iconKey?: string;
  sortOrder: number;
  active: boolean;
}

export type IllustrationStyle =
  | 'essence'
  | 'balm'
  | 'toner'
  | 'hairoil'
  | 'lipmask';

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  nameBn: string;
  description?: string;
  descriptionBn?: string;
  imageUrl?: string;
  parentId?: string | null;
  sortOrder: number;
  active: boolean;
  seoTitle?: string;
  seoTitleBn?: string;
  seoDescription?: string;
  seoDescriptionBn?: string;
}

export interface BrandRecord {
  id: string;
  slug: string;
  name: string;
  nameBn?: string;
  origin: string;
  description: string;
  descriptionBn?: string;
  logoMark: string;
  logoUrl?: string;
  websiteUrl?: string;
  bannerUrl?: string;
  bannerTone?: string;
  sortOrder: number;
  active: boolean;
  archived?: boolean;
  seoTitle?: string;
  seoTitleBn?: string;
  seoDescription?: string;
  seoDescriptionBn?: string;
}

export interface ComboItem {
  productId: string;
  variantId: string;
  quantity?: number;
}

export interface ComboOffer {
  id: string;
  title: string;
  titleBn: string;
  subtitle: string;
  description?: string;
  imageUrl?: string;
  items: ComboItem[];
  bundlePriceBdt: number;
  startsAt?: string;
  expiresAt?: string;
  active: boolean;
}

export type ProductStatus = 'draft' | 'active' | 'inactive';

export type VariantOptionType = 'Size' | 'Volume' | 'Shade' | 'Package Option';

export interface ProductImage {
  id: string;
  url: string;
  altText?: string;
  isMain: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  optionType?: VariantOptionType;
  label: string;
  shadeHex?: string;
  regularPriceBdt?: number;
  salePriceBdt?: number;
  priceBdt: number;
  compareAtBdt?: number;
  costPriceBdt?: number;
  stock: number;
  lowStockThreshold?: number;
  sku: string;
}

export interface Product {
  id: string;
  slug: string;
  sku?: string;
  name: string;
  nameBn?: string;
  brand: string;
  brandId?: string;
  originCountry: string;
  category: ProductCategory;
  categoryId?: string;
  categoryIds?: string[];
  skinTypes: SkinType[];
  skinTypeIds?: string[];
  concerns: SkinConcern[];
  concernIds?: string[];
  shortSummary: string;
  shortSummaryBn?: string;
  description: string;
  descriptionBn?: string;
  keyIngredients: string[];
  benefits?: string[];
  benefitsBn?: string[];
  howToUse: string;
  howToUseBn?: string;
  authenticityNote?: string;
  weightLabel?: string;
  shelfLife?: string;
  expiryInfo?: string;
  storageInstructions?: string;
  status?: ProductStatus;
  currency?: 'BDT';
  regularPriceBdt?: number;
  salePriceBdt?: number;
  costPriceBdt?: number;
  saleStartsAt?: string;
  saleEndsAt?: string;
  stock?: number;
  lowStockThreshold?: number;
  hasVariants?: boolean;
  images?: ProductImage[];
  imageUrl?: string;
  illustrationStyle?: IllustrationStyle;
  accentTone?: string;
  featured: boolean;
  newArrival?: boolean;
  bestSeller?: boolean;
  active: boolean;
  seoTitle?: string;
  seoTitleBn?: string;
  seoDescription?: string;
  seoDescriptionBn?: string;
  variants: ProductVariant[];
  createdAt: string;
  popularityScore?: number;
}

export interface ProductReview {
  id: string;
  productId: string;
  customerId?: string;
  authorName: string;
  location?: string;
  rating: number;
  title?: string;
  comment: string;
  skinType?: string;
  images?: string[];
  verifiedPurchase?: boolean;
  featuredOnHome?: boolean;
  orderId?: string;
  active: boolean;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  quantity: number;
}

export type DeliveryZone = string;

export interface DeliveryZoneConfig {
  id: string;
  name: string;
  nameBn?: string;
  feeBdt: number;
  freeDeliveryThresholdBdt?: number;
  estimatedDelivery?: string;
  instructions?: string;
  active: boolean;
  sortOrder: number;
}

export interface CartSessionRecord {
  items: CartItem[];
  updatedAt: string;
}

export interface ValidatedCartLineItem {
  productId: string;
  variantId: string;
  productName: string;
  brand: string;
  variantLabel: string;
  sku: string;
  requestedQuantity: number;
  quantity: number;
  availableStock: number;
  unitRegularPriceBdt: number;
  unitEffectivePriceBdt: number;
  itemDiscountBdt: number;
  lineTotalBdt: number;
  inStock: boolean;
  adjusted: boolean;
  removed: boolean;
  note?: string;
}

export interface CartValidationResult {
  items: CartItem[];
  lines: ValidatedCartLineItem[];
  warnings: string[];
  hasAdjustments: boolean;
  subtotalBdt: number;
  itemSaleSavingsBdt: number;
  comboSavingsBdt: number;
  appliedCombos?: {
    comboId: string;
    title: string;
    count: number;
    savingsBdt: number;
  }[];
  promoDiscountBdt: number;
  appliedPromoCode?: string;
  promoMessage?: string;
  promoValid?: boolean;
  deliveryZone: string;
  deliveryZoneId?: string;
  deliveryZoneActive: boolean;
  deliveryFeeBdt: number;
  deliveryEstimate?: string;
  deliveryInstructions?: string;
  freeDeliveryThresholdBdt: number;
  qualifiesFreeDelivery: boolean;
  amountForFreeDeliveryBdt: number;
  totalPayableBdt: number;
  activeDeliveryZones: DeliveryZoneConfig[];
}

export type PaymentMethod =
  | 'Cash on Delivery'
  | 'SSLCOMMERZ'
  | 'bKash'
  | 'Nagad'
  | 'Card';

export type PaymentFlow = 'cod' | 'gateway' | 'manual';

export type PaymentProvider =
  | 'cod'
  | 'sslcommerz'
  | 'bkash'
  | 'nagad'
  | 'card'
  | 'manual_bkash'
  | 'manual_nagad';

export type PaymentGatewayMode = 'sandbox' | 'production';

export type PaymentStatus =
  | 'Unpaid (COD)'
  | 'Pending Payment'
  | 'Pending Verification'
  | 'Authorized'
  | 'Paid'
  | 'Failed'
  | 'Cancelled'
  | 'Partially Refunded'
  | 'Refunded';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Out for Delivery'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned'
  | 'Refunded';

export interface BatchAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiryDate?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  brand: string;
  brandId?: string;
  categoryId?: string;
  categoryName?: string;
  variantId: string;
  variantLabel: string;
  sku: string;
  unitPriceBdt: number;
  quantity: number;
  lineTotalBdt: number;
  batchAllocations?: BatchAllocation[];
  returnedQuantity?: number;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
  actor?: string;
}

export interface OrderInternalNote {
  id: string;
  note: string;
  author: string;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  provider: PaymentProvider;
  method: PaymentMethod;
  flow: PaymentFlow;
  mode: PaymentGatewayMode;
  status:
    | 'Initiated'
    | 'Authorized'
    | 'Paid'
    | 'Failed'
    | 'Cancelled'
    | 'Refunded';
  amountBdt: number;
  currency: 'BDT';
  gatewaySessionId?: string;
  paymentId?: string;
  gatewayTrxId?: string;
  bankTranId?: string;
  valId?: string;
  verifiedServerSide: boolean;
  rawStatus?: string;
  failureReason?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  amountBdt: number;
  currency: 'BDT';
  provider: PaymentProvider;
  method: string;
  refundTrxId?: string;
  reason: string;
  status: 'Pending' | 'Completed' | 'Failed';
  processedBy: string;
  createdAt: string;
}

export interface OrderCancellationRequest {
  requestedAt: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface PaymentMethodVisibilityConfig {
  enabled: boolean;
  visible: boolean;
  label: string;
  description?: string;
}

export interface PaymentSettingsConfig {
  gatewayMode: PaymentGatewayMode;
  methods: {
    cod: PaymentMethodVisibilityConfig;
    sslcommerz: PaymentMethodVisibilityConfig;
    bkash: PaymentMethodVisibilityConfig;
    nagad: PaymentMethodVisibilityConfig;
    manualVerification: PaymentMethodVisibilityConfig & {
      bkashEnabled: boolean;
      nagadEnabled: boolean;
    };
  };
}

export interface CustomerAddress {
  fullName: string;
  phone: string;
  email?: string;
  deliveryZone: DeliveryZone;
  district?: string;
  areaOrUpazila?: string;
  areaOrDistrict: string;
  streetAddress: string;
  deliveryNote?: string;
}

export interface SavedCustomerAddress {
  id: string;
  label?: string;
  fullName: string;
  phone: string;
  deliveryZone: DeliveryZone;
  district: string;
  areaOrUpazila: string;
  streetAddress: string;
  deliveryNote?: string;
  isDefault?: boolean;
}

export type CustomerAccountStatus = 'active' | 'suspended' | 'deactivated';

export interface CustomerAccount {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  savedZone: DeliveryZone;
  savedDistrict?: string;
  savedArea: string;
  savedAddress: string;
  addresses?: SavedCustomerAddress[];
  accountStatus?: CustomerAccountStatus;
  hasPassword?: boolean;
  createdAt: string;
}

export type InventoryBatchStatus = 'active' | 'depleted' | 'expired' | 'quarantined';

export interface InventoryBatch {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  batchNumber: string;
  supplierRef?: string;
  purchaseDate: string;
  expiryDate?: string;
  unitCostBdt?: number;
  initialQty: number;
  remainingQty: number;
  status: InventoryBatchStatus;
  notes?: string;
  createdAt: string;
}

export interface PurchaseStockEntry {
  id: string;
  referenceCode: string;
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  batchId: string;
  batchNumber: string;
  supplierRef?: string;
  quantity: number;
  unitCostBdt?: number;
  totalCostBdt?: number;
  purchaseDate: string;
  expiryDate?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
}

export type StockMovementType =
  | 'opening_balance'
  | 'purchase_entry'
  | 'sale_deduction'
  | 'cancellation_restore'
  | 'return_restock'
  | 'return_damaged'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'expiry_writeoff';

export interface StockMovement {
  id: string;
  createdAt: string;
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  type: StockMovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  batchId?: string;
  batchNumber?: string;
  referenceType: 'purchase' | 'order' | 'return' | 'adjustment' | 'system';
  referenceId?: string;
  reason: string;
  actor: string;
}

export type ReturnDisposition = 'restock' | 'discard';

export interface OrderReturnItem {
  productId: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  quantity: number;
  disposition: ReturnDisposition;
  batchId?: string;
  batchNumber?: string;
}

export interface OrderReturnRecord {
  id: string;
  orderId: string;
  createdAt: string;
  reason: string;
  items: OrderReturnItem[];
  notes?: string;
  processedBy: string;
}

export interface Order {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  customerId?: string;
  customer: CustomerAddress;
  paymentMethod: PaymentMethod;
  paymentProvider?: PaymentProvider;
  paymentFlow?: PaymentFlow;
  paymentGatewayMode?: PaymentGatewayMode;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paymentVerifiedAt?: string;
  refundedAmountBdt?: number;
  items: OrderItem[];
  subtotalBdt: number;
  discountBdt: number;
  promoCode?: string;
  deliveryFeeBdt: number;
  deliveryEstimate?: string;
  totalBdt: number;
  idempotencyKey?: string;
  timeline: OrderTimelineEvent[];
  internalNotes?: OrderInternalNote[];
  returns?: OrderReturnRecord[];
  refunds?: RefundRecord[];
  transactions?: PaymentTransaction[];
  cancellationRequest?: OrderCancellationRequest;
}

export interface PromoCode {
  code: string;
  description: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderBdt: number;
  maxDiscountBdt?: number;
  startsAt?: string;
  expiresAt?: string;
  usageLimitTotal?: number;
  usageCount?: number;
  perCustomerLimit?: number;
  allowedProductIds?: string[];
  allowedCategoryIds?: string[];
  active: boolean;
}

export type AccentPreset = 'rosewood' | 'plum' | 'coral';
export type TypographyPreset = 'editorial' | 'modern';
export type HomepageSectionId =
  | 'search'
  | 'hero'
  | 'categories'
  | 'brands'
  | 'best-sellers'
  | 'new-arrivals'
  | 'combos'
  | 'skin-types'
  | 'skin-concerns'
  | 'promo-banner'
  | 'why-choose'
  | 'reviews'
  | 'beauty-tips'
  | 'catalog'
  | 'story';

export interface HomepageSectionConfig {
  id: HomepageSectionId;
  label: string;
  enabled: boolean;
  sortOrder: number;
  title?: string;
  titleBn?: string;
  subtitle?: string;
  subtitleBn?: string;
  ctaLabel?: string;
  ctaLabelBn?: string;
  ctaTarget?: StoreView | string;
  bannerImageUrl?: string;
  featuredIds?: string[];
  maxItems?: number;
}

export type StoreView =
  | 'home'
  | 'shop'
  | 'categories'
  | 'category-detail'
  | 'skin-types'
  | 'skin-type-detail'
  | 'skin-concerns'
  | 'skin-concern-detail'
  | 'brands'
  | 'brand-detail'
  | 'combos'
  | 'new-arrivals'
  | 'best-sellers'
  | 'search'
  | 'wishlist'
  | 'skin-guide'
  | 'track-order'
  | 'about'
  | 'contact'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'shipping'
  | 'returns'
  | 'admin';

export interface NavigationItemConfig {
  id: string;
  parentId?: string | null;
  target: StoreView;
  customUrl?: string;
  label: string;
  labelBn: string;
  enabled: boolean;
  pinnedInTopBar: boolean;
  sortOrder: number;
}

export type StaticPageKey =
  | 'about'
  | 'contact'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'shipping'
  | 'returns';

export interface StaticPageContent {
  title: string;
  titleBn?: string;
  subtitle?: string;
  subtitleBn?: string;
  body: string;
  bodyBn?: string;
  seoTitle?: string;
  seoTitleBn?: string;
  seoDescription?: string;
  seoDescriptionBn?: string;
  updatedAt?: string;
}

export interface ThemeColorsConfig {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  headerColor: string;
  footerColor: string;
  buttonColor: string;
  buttonTextColor: string;
  headingColor: string;
  paragraphColor: string;
  cardColor: string;
  priceColor: string;
  discountColor: string;
  linkColor: string;
  linkHoverColor: string;
  accentColor: string;
}

export interface ThemeSettingsConfig {
  draft: ThemeColorsConfig;
  published: ThemeColorsConfig;
  updatedAt?: string;
}

export type BannerPosition = 'hero' | 'homepage-mid' | 'shop-top' | 'promo-strip';

export interface BannerItem {
  id: string;
  title: string;
  titleBn?: string;
  subtitle?: string;
  subtitleBn?: string;
  desktopImageUrl: string;
  mobileImageUrl?: string;
  ctaText?: string;
  ctaTextBn?: string;
  ctaUrl?: string;
  position: BannerPosition;
  startsAt?: string;
  expiresAt?: string;
  active: boolean;
  sortOrder: number;
}

export interface NotificationSettings {
  orderConfirmationEmail: boolean;
  lowStockAlerts: boolean;
  reviewModerationAlerts: boolean;
  alertEmail?: string;
  alertPhone?: string;
}

export interface LanguageSettings {
  banglaEnabled: boolean;
  defaultLocale: 'en' | 'bn';
  customTranslations?: {
    en?: Record<string, string>;
    bn?: Record<string, string>;
  };
}

export interface StoreSettings {
  storeName: string;
  logoMark: string;
  logoUrl?: string;
  footerLogoUrl?: string;
  faviconUrl?: string;
  tagline?: string;
  taglineBn?: string;
  announcementText: string;
  announcementTextBn?: string;
  showAnnouncement: boolean;
  footerEnabled?: boolean;
  heroHeadline: string;
  heroHeadlineBn?: string;
  heroSubtitle: string;
  heroSubtitleBn?: string;
  accentPreset: AccentPreset;
  typographyPreset: TypographyPreset;
  themeSettings?: ThemeSettingsConfig;
  banners?: BannerItem[];
  homepageSections: HomepageSectionConfig[];
  navigationItems: NavigationItemConfig[];
  wishlistEnabled: boolean;
  deliveryZones?: DeliveryZoneConfig[];
  insideDhakaFeeBdt: number;
  outsideDhakaFeeBdt: number;
  freeDeliveryThresholdBdt: number;
  defaultLowStockThreshold?: number;
  onlinePaymentEnabled: boolean;
  paymentSettings?: PaymentSettingsConfig;
  supportPhone: string;
  supportEmail: string;
  showroomAddress: string;
  bkashMerchantNumber: string;
  nagadMerchantNumber: string;
  socialLinks: {
    instagram?: string;
    facebook?: string;
    tiktok?: string;
    whatsapp?: string;
    youtube?: string;
  };
  staticPages?: Partial<Record<StaticPageKey, StaticPageContent>>;
  notificationSettings?: NotificationSettings;
  languageSettings?: LanguageSettings;
  adminPasscode?: string;
}

export type AdminRole =
  | 'Super Admin'
  | 'Admin'
  | 'Order Manager'
  | 'Product Manager'
  | 'Content Manager';

export type AdminPermissionKey =
  | 'dashboard.view'
  | 'catalog.manage'
  | 'inventory.manage'
  | 'orders.manage'
  | 'customers.manage'
  | 'reviews.manage'
  | 'promotions.manage'
  | 'website.manage'
  | 'reports.view'
  | 'reports.profit'
  | 'settings.manage'
  | 'rbac.manage'
  | 'audit.view';

export interface AdminUserPublic {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  customPermissions?: AdminPermissionKey[];
  lastLoginAt?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId?: string;
  actorName: string;
  actorEmail?: string;
  actorRole: string;
  category:
    | 'auth'
    | 'catalog'
    | 'inventory'
    | 'orders'
    | 'customers'
    | 'reviews'
    | 'promotions'
    | 'website'
    | 'settings'
    | 'rbac';
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
}

export type AuditCategory = AuditLogEntry['category'];

export interface AdminReportsResponse {
  overview: {
    totalOrders: number;
    revenueBdt: number;
    todaysOrders: number;
    todaysRevenueBdt: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    totalCustomers: number;
    totalProducts: number;
    lowStockProductsCount: number;
    outOfStockProductsCount: number;
    averageOrderValueBdt: number;
    recentOrders: Order[];
    bestSellingProducts: {
      productId: string;
      name: string;
      brand: string;
      sku: string;
      unitsSold: number;
      revenueBdt: number;
      stock: number;
    }[];
  };
  sales: {
    grossRevenueBdt: number;
    refundedBdt: number;
    netRevenueBdt: number;
    paidOrdersCount: number;
    dailySales: { date: string; orders: number; revenueBdt: number }[];
    paymentMethodBreakdown: { method: string; orders: number; revenueBdt: number }[];
    statusBreakdown: { status: string; count: number }[];
  };
  products: {
    totalActive: number;
    totalDraft: number;
    totalInactive: number;
    topProducts: {
      productId: string;
      name: string;
      brand: string;
      category: string;
      unitsSold: number;
      revenueBdt: number;
      stock: number;
      avgRating: number;
      reviewCount: number;
    }[];
    categoryBreakdown: { category: string; unitsSold: number; revenueBdt: number }[];
    brandBreakdown: { brand: string; unitsSold: number; revenueBdt: number }[];
  };
  inventory: {
    totalSkus: number;
    totalUnits: number;
    inventoryCostValuationBdt: number;
    inventoryRetailValuationBdt: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringBatchCount: number;
    expiredUnitsCount: number;
    lowStockItems: {
      productId: string;
      variantId: string;
      productName: string;
      variantLabel: string;
      sku: string;
      stock: number;
      threshold: number;
    }[];
  };
  profit: {
    grossRevenueBdt: number;
    estimatedCogsBdt: number;
    deliveryCollectedBdt: number;
    discountsGivenBdt: number;
    refundsBdt: number;
    grossProfitBdt: number;
    marginPct: number;
    productMargins: {
      productId: string;
      name: string;
      sku: string;
      unitsSold: number;
      revenueBdt: number;
      cogsBdt: number;
      profitBdt: number;
      marginPct: number;
      hasCostData: boolean;
    }[];
  };
}

export interface StoreSnapshot {
  schemaVersion: number;
  products: Product[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  skinTypes: SkinTypeRecord[];
  skinConcerns: SkinConcernRecord[];
  combos: ComboOffer[];
  orders: Order[];
  promos: PromoCode[];
  customers: CustomerAccount[];
  reviews?: ProductReview[];
  settings: StoreSettings;
  inventoryBatches?: InventoryBatch[];
  purchaseEntries?: PurchaseStockEntry[];
  stockMovements?: StockMovement[];
  returnRecords?: OrderReturnRecord[];
  paymentTransactions?: PaymentTransaction[];
  processedWebhookKeys?: string[];
  carts?: Record<string, CartSessionRecord>;
}

export type AvailabilityFilter = 'all' | 'in-stock' | 'low-stock' | 'on-sale';

export interface CatalogFilters {
  search: string;
  category: string;
  brand: string;
  skinType: SkinType | 'All';
  concern: SkinConcern | 'All';
  minPrice: string;
  maxPrice: string;
  availability: AvailabilityFilter;
  sortBy: 'featured' | 'popular' | 'price-asc' | 'price-desc' | 'newest';
}
