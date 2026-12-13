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
  imageUrl?: string;
  parentId?: string | null;
  sortOrder: number;
  active: boolean;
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
  seoDescription?: string;
}

export interface ComboOffer {
  id: string;
  title: string;
  titleBn: string;
  subtitle: string;
  items: { productId: string; variantId: string }[];
  bundlePriceBdt: number;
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
  description: string;
  keyIngredients: string[];
  benefits?: string[];
  howToUse: string;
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
  seoDescription?: string;
  variants: ProductVariant[];
  createdAt: string;
  popularityScore?: number;
}

export interface ProductReview {
  id: string;
  productId: string;
  authorName: string;
  location?: string;
  rating: number;
  title?: string;
  comment: string;
  skinType?: string;
  verifiedPurchase?: boolean;
  featuredOnHome?: boolean;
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
  target: StoreView;
  label: string;
  labelBn: string;
  enabled: boolean;
  pinnedInTopBar: boolean;
  sortOrder: number;
}

export interface StoreSettings {
  storeName: string;
  logoMark: string;
  announcementText: string;
  showAnnouncement: boolean;
  footerEnabled?: boolean;
  heroHeadline: string;
  heroSubtitle: string;
  accentPreset: AccentPreset;
  typographyPreset: TypographyPreset;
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
  };
  adminPasscode?: string;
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
