import type {
  AdminPermissionKey,
  AdminReportsResponse,
  AdminRole,
  AdminUserPublic,
  AuditCategory,
  AuditLogEntry,
  BrandRecord,
  CartItem,
  CartValidationResult,
  CategoryRecord,
  ComboOffer,
  CustomerAccount,
  CustomerAccountStatus,
  CustomerAddress,
  DeliveryZone,
  InventoryBatch,
  Order,
  OrderInternalNote,
  OrderReturnRecord,
  OrderStatus,
  PaymentFlow,
  PaymentGatewayMode,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  PaymentTransaction,
  Product,
  ProductReview,
  PromoCode,
  PurchaseStockEntry,
  RefundRecord,
  ReturnDisposition,
  SavedCustomerAddress,
  SkinConcernRecord,
  SkinTypeRecord,
  StockMovement,
  StoreSettings,
} from '../types/store';
import type { SkuDescriptor, StockHealthStatus } from '../utils/inventoryHelpers';

export interface InitiateGatewayResponse {
  ok: true;
  transaction: PaymentTransaction;
  gatewayUrl?: string;
  requiresSandboxAction: boolean;
  sandboxSession?: {
    transactionId: string;
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    amountBdt: number;
    currency: 'BDT';
    gatewaySessionId: string;
    initSignature: string;
  };
}

export interface PaymentGatewayReadinessResponse {
  sslcommerzConfigured: boolean;
  bkashConfigured: boolean;
  nagadConfigured: boolean;
  activeMode: PaymentGatewayMode;
}

export interface CategoryReferencesResponse {
  productCount: number;
  childCount: number;
  orderItemCount: number;
  totalCount: number;
}

export interface BrandReferencesResponse {
  productCount: number;
  orderItemCount: number;
  totalCount: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export interface PublicCatalogResponse {
  products: Product[];
  categories: CategoryRecord[];
  brands: BrandRecord[];
  skinTypes: SkinTypeRecord[];
  skinConcerns: SkinConcernRecord[];
  combos: ComboOffer[];
  promos: PromoCode[];
  reviews?: ProductReview[];
  settings: StoreSettings;
}

export interface AdminStoreResponse extends PublicCatalogResponse {
  orders: Order[];
  customers: CustomerAccount[];
  inventoryBatches?: InventoryBatch[];
  purchaseEntries?: PurchaseStockEntry[];
  stockMovements?: StockMovement[];
  returnRecords?: OrderReturnRecord[];
}

export interface AdminInventorySkuSummary extends SkuDescriptor {
  healthStatus: StockHealthStatus;
  activeBatchCount: number;
  totalBatchCount: number;
  nearestExpiryDate?: string;
}

export interface AdminInventoryBatchSummary extends InventoryBatch {
  productName: string;
  variantLabel: string;
  isExpired: boolean;
  isSellable: boolean;
}

export interface AdminInventoryResponse {
  defaultLowStockThreshold: number;
  summary: {
    totalSkus: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringBatchCount: number;
    activeBatchCount: number;
  };
  skus: AdminInventorySkuSummary[];
  alerts: {
    lowStock: AdminInventorySkuSummary[];
    outOfStock: AdminInventorySkuSummary[];
    expiring: { batch: InventoryBatch; daysRemaining: number; expired: boolean }[];
  };
  batches: AdminInventoryBatchSummary[];
  purchaseEntries: PurchaseStockEntry[];
  stockMovements: StockMovement[];
  returnRecords: OrderReturnRecord[];
}

export interface AdminStatusResponse {
  configured: boolean;
  envManaged: boolean;
}

export type SalesReportsResponse = AdminReportsResponse;

export interface AuditLogsPageResponse {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface MediaPresignResponse {
  provider: 'cloudinary' | 's3' | 'local-preview';
  objectKey: string;
  publicUrl: string;
  uploadInstructions: string;
}

const CSRF_COOKIE_NAME = 'jc_csrf';
let pendingCsrfFetch: Promise<string | null> | null = null;

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const cookies = document.cookie.split(';');
  for (const part of cookies) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIndex + 1).trim());
      } catch {
        return part.slice(eqIndex + 1).trim();
      }
    }
  }
  return null;
}

async function ensureCsrfToken(): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const existing = readCookieValue(CSRF_COOKIE_NAME);
  if (existing) return existing;
  if (!pendingCsrfFetch) {
    pendingCsrfFetch = fetch('/api/v1/csrf', { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) return readCookieValue(CSRF_COOKIE_NAME);
        const payload = (await res.json().catch(() => ({}))) as { csrfToken?: string };
        return payload.csrfToken || readCookieValue(CSRF_COOKIE_NAME);
      })
      .catch(() => readCookieValue(CSRF_COOKIE_NAME))
      .finally(() => {
        pendingCsrfFetch = null;
      });
  }
  return pendingCsrfFetch;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  bearerToken?: string | null
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  if (
    typeof document !== 'undefined' &&
    method !== 'GET' &&
    method !== 'HEAD' &&
    method !== 'OPTIONS' &&
    !headers['X-CSRF-Token']
  ) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  const res = await fetch(path, {
    ...options,
    credentials: options.credentials ?? 'same-origin',
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

export const apiClient = {
  fetchCatalog(): Promise<PublicCatalogResponse> {
    return requestJson<PublicCatalogResponse>('/api/v1/catalog');
  },

  submitProductReview(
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
      customerId?: string;
      images?: string[];
    }
  ): Promise<{ review: ProductReview }> {
    return requestJson<{ review: ProductReview }>(
      `/api/v1/products/${encodeURIComponent(productId)}/reviews`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  trackOrder(query: string, phone?: string): Promise<{ order: Order; requiresPhoneVerification?: boolean }> {
    const suffix = phone ? `?phone=${encodeURIComponent(phone.trim())}` : '';
    return requestJson<{ order: Order; requiresPhoneVerification?: boolean }>(
      `/api/v1/orders/track/${encodeURIComponent(query.trim())}${suffix}`
    );
  },

  trackOrderVerified(orderId: string, phone: string): Promise<{ order: Order }> {
    return requestJson<{ order: Order }>('/api/v1/orders/track', {
      method: 'POST',
      body: JSON.stringify({ orderId: orderId.trim(), phone: phone.trim() }),
    });
  },

  cancelOrderByCustomer(orderId: string, phone: string, reason: string): Promise<{ order: Order }> {
    return requestJson<{ order: Order }>(
      `/api/v1/orders/${encodeURIComponent(orderId.trim())}/cancel-request`,
      {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), reason }),
      }
    );
  },

  validateCart(payload: {
    items: CartItem[];
    promoCode?: string;
    deliveryZone?: string;
    customerPhone?: string;
    customerId?: string;
  }): Promise<{ validation: CartValidationResult }> {
    return requestJson<{ validation: CartValidationResult }>('/api/v1/cart/validate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getServerCart(
    params: {
      guestSessionId?: string;
      customerId?: string;
      customerPhone?: string;
      promoCode?: string;
      deliveryZone?: string;
    },
    customerToken?: string | null
  ): Promise<{ validation: CartValidationResult }> {
    const query = new URLSearchParams();
    if (params.guestSessionId) query.set('guestSessionId', params.guestSessionId);
    if (params.customerId) query.set('customerId', params.customerId);
    if (params.customerPhone) query.set('customerPhone', params.customerPhone);
    if (params.promoCode) query.set('promoCode', params.promoCode);
    if (params.deliveryZone) query.set('deliveryZone', params.deliveryZone);
    return requestJson<{ validation: CartValidationResult }>(
      `/api/v1/cart?${query.toString()}`,
      {},
      customerToken
    );
  },

  saveServerCart(
    payload: {
      items: CartItem[];
      guestSessionId?: string;
      customerId?: string;
      customerPhone?: string;
      promoCode?: string;
      deliveryZone?: string;
    },
    customerToken?: string | null
  ): Promise<{ validation: CartValidationResult }> {
    return requestJson<{ validation: CartValidationResult }>(
      '/api/v1/cart',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      customerToken
    );
  },

  mergeCart(
    payload: {
      guestSessionId?: string;
      guestItems?: CartItem[];
      customerId: string;
      customerPhone: string;
      promoCode?: string;
      deliveryZone?: string;
    },
    customerToken?: string | null
  ): Promise<{ validation: CartValidationResult }> {
    return requestJson<{ validation: CartValidationResult }>(
      '/api/v1/cart/merge',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      customerToken
    );
  },

  createOrder(payload: {
    items: CartItem[];
    customer: CustomerAddress;
    customerId?: string;
    guestSessionId?: string;
    idempotencyKey?: string;
    saveAddress?: boolean;
    addressLabel?: string;
    paymentMethod: PaymentMethod;
    paymentFlow?: PaymentFlow;
    paymentProvider?: PaymentProvider;
    paymentReference?: string;
    promoCode?: string;
  }): Promise<{ order: Order; deduplicated?: boolean }> {
    return requestJson<{ order: Order; deduplicated?: boolean }>('/api/v1/orders', {
      method: 'POST',
      headers: payload.idempotencyKey
        ? { 'Idempotency-Key': payload.idempotencyKey }
        : undefined,
      body: JSON.stringify(payload),
    });
  },

  initiateGatewayPayment(payload: {
    orderId: string;
    provider?: 'sslcommerz' | 'bkash' | 'nagad';
  }): Promise<InitiateGatewayResponse> {
    return requestJson<InitiateGatewayResponse>('/api/v1/payments/initiate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  authorizeSandboxPayment(payload: {
    transactionId: string;
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    initSignature: string;
    outcome: 'Paid' | 'Failed' | 'Cancelled';
    cancelOrderOnFailure?: boolean;
    failureReason?: string;
  }): Promise<{
    ok: boolean;
    order: Order;
    transaction: PaymentTransaction;
    idempotentReplay?: boolean;
  }> {
    return requestJson('/api/v1/payments/sandbox/authorize', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyGatewayPayment(payload: {
    orderId: string;
    provider: 'sslcommerz' | 'bkash' | 'nagad';
    transactionId?: string;
    valId?: string;
    paymentId?: string;
    reportedOutcome?: string;
    cancelOrderOnFailure?: boolean;
  }): Promise<{
    ok: boolean;
    order: Order;
    transaction: PaymentTransaction;
    idempotentReplay?: boolean;
  }> {
    return requestJson('/api/v1/payments/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  signInCustomer(
    phone: string,
    password?: string
  ): Promise<{ customer: CustomerAccount; orders: Order[]; token?: string }> {
    return requestJson<{ customer: CustomerAccount; orders: Order[]; token?: string }>(
      '/api/v1/customers/signin',
      {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      }
    );
  },

  registerCustomer(payload: {
    fullName: string;
    phone: string;
    email?: string;
    password?: string;
    savedZone: DeliveryZone;
    savedDistrict?: string;
    savedArea: string;
    savedAddress: string;
  }): Promise<{ customer: CustomerAccount; orders: Order[]; token?: string }> {
    return requestJson<{ customer: CustomerAccount; orders: Order[]; token?: string }>(
      '/api/v1/customers/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  fetchCustomerMe(
    customerToken?: string | null
  ): Promise<{ customer: CustomerAccount; orders: Order[] }> {
    return requestJson<{ customer: CustomerAccount; orders: Order[] }>(
      '/api/v1/customers/me',
      {},
      customerToken
    );
  },

  logoutCustomer(customerToken?: string | null): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      '/api/v1/customers/logout',
      { method: 'POST' },
      customerToken
    );
  },

  updateCustomerProfile(
    customerId: string,
    payload: {
      customerPhone?: string;
      fullName: string;
      email?: string;
      phone?: string;
      currentPassword?: string;
      newPassword?: string;
    },
    customerToken?: string | null
  ): Promise<{ customer: CustomerAccount; token?: string }> {
    return requestJson<{ customer: CustomerAccount; token?: string }>(
      `/api/v1/customers/${encodeURIComponent(customerId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      customerToken
    );
  },

  requestPasswordReset(
    phone: string
  ): Promise<{ ok: boolean; message: string; resetCodePreview?: string }> {
    return requestJson<{ ok: boolean; message: string; resetCodePreview?: string }>(
      '/api/v1/customers/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    );
  },

  confirmPasswordReset(payload: {
    phone: string;
    code: string;
    newPassword: string;
  }): Promise<{ ok: boolean; customer: CustomerAccount; orders: Order[]; token?: string }> {
    return requestJson<{ ok: boolean; customer: CustomerAccount; orders: Order[]; token?: string }>(
      '/api/v1/customers/password-reset/confirm',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  upsertCustomerAddress(
    customerId: string,
    customerPhone: string,
    address: Omit<SavedCustomerAddress, 'id'> & { id?: string },
    customerToken?: string | null
  ): Promise<{ customer: CustomerAccount }> {
    return requestJson<{ customer: CustomerAccount }>(
      `/api/v1/customers/${encodeURIComponent(customerId)}/addresses`,
      {
        method: 'POST',
        body: JSON.stringify({ customerPhone, address }),
      },
      customerToken
    );
  },

  deleteCustomerAddress(
    customerId: string,
    customerPhone: string,
    addressId: string,
    customerToken?: string | null
  ): Promise<{ customer: CustomerAccount }> {
    const query = new URLSearchParams({ customerPhone });
    return requestJson<{ customer: CustomerAccount }>(
      `/api/v1/customers/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(
        addressId
      )}?${query.toString()}`,
      {
        method: 'DELETE',
      },
      customerToken
    );
  },

  submitContactInquiry(payload: {
    fullName: string;
    phoneOrEmail: string;
    topic: 'Product Question' | 'Order Support' | 'Batch Verification' | 'Store Partnership' | 'General';
    message: string;
  }): Promise<{ ok: boolean; referenceId: string; receivedAt: string; topic: string }> {
    return requestJson<{ ok: boolean; referenceId: string; receivedAt: string; topic: string }>(
      '/api/v1/contact',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getAdminStatus(): Promise<AdminStatusResponse> {
    return requestJson<AdminStatusResponse>('/api/v1/admin/status');
  },

  bootstrapAdmin(passcode: string): Promise<{
    token: string;
    user?: AdminUserPublic;
    permissions?: AdminPermissionKey[];
  }> {
    return requestJson('/api/v1/admin/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  loginAdmin(passcode: string): Promise<{
    token: string;
    user?: AdminUserPublic;
    permissions?: AdminPermissionKey[];
  }> {
    return requestJson('/api/v1/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
  },

  loginAdminWithEmail(
    email: string,
    password: string
  ): Promise<{
    token: string;
    user: AdminUserPublic;
    permissions: AdminPermissionKey[];
  }> {
    return requestJson('/api/v1/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  fetchAdminMe(
    token: string
  ): Promise<{ user: AdminUserPublic; permissions: AdminPermissionKey[] }> {
    return requestJson('/api/v1/admin/me', {}, token);
  },

  logoutAdmin(token?: string | null): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      '/api/v1/admin/logout',
      { method: 'POST' },
      token
    );
  },

  fetchAdminStore(token: string): Promise<AdminStoreResponse> {
    return requestJson<AdminStoreResponse>('/api/v1/admin/store', {}, token);
  },

  fetchAdminReports(token: string): Promise<AdminReportsResponse> {
    return requestJson<AdminReportsResponse>('/api/v1/admin/reports', {}, token);
  },

  upsertProduct(token: string, product: Product): Promise<{ product: Product }> {
    return requestJson<{ product: Product }>(
      '/api/v1/admin/products',
      { method: 'PUT', body: JSON.stringify(product) },
      token
    );
  },

  deleteProduct(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertCategory(
    token: string,
    cat: CategoryRecord
  ): Promise<{ category: CategoryRecord; products?: Product[] }> {
    return requestJson<{ category: CategoryRecord; products?: Product[] }>(
      '/api/v1/admin/categories',
      { method: 'PUT', body: JSON.stringify(cat) },
      token
    );
  },

  getCategoryReferences(
    token: string,
    id: string
  ): Promise<{ references: CategoryReferencesResponse }> {
    return requestJson<{ references: CategoryReferencesResponse }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}/references`,
      {},
      token
    );
  },

  assignCategoryProducts(
    token: string,
    id: string,
    productIds: string[]
  ): Promise<{ products: Product[] }> {
    return requestJson<{ products: Product[] }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}/products`,
      { method: 'PUT', body: JSON.stringify({ productIds }) },
      token
    );
  },

  resolveCategoryRemoval(
    token: string,
    id: string,
    payload: { mode: 'deactivate' | 'reassign'; targetCategoryId?: string }
  ): Promise<{
    ok: boolean;
    resolvedAction: 'deactivated' | 'reassigned-and-deleted' | 'reassigned-and-deactivated';
    categories: CategoryRecord[];
    products: Product[];
  }> {
    return requestJson<{
      ok: boolean;
      resolvedAction: 'deactivated' | 'reassigned-and-deleted' | 'reassigned-and-deactivated';
      categories: CategoryRecord[];
      products: Product[];
    }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}/resolve`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  deleteCategory(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertBrand(
    token: string,
    brand: BrandRecord
  ): Promise<{ brand: BrandRecord; products?: Product[] }> {
    return requestJson<{ brand: BrandRecord; products?: Product[] }>(
      '/api/v1/admin/brands',
      { method: 'PUT', body: JSON.stringify(brand) },
      token
    );
  },

  getBrandReferences(
    token: string,
    id: string
  ): Promise<{ references: BrandReferencesResponse }> {
    return requestJson<{ references: BrandReferencesResponse }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}/references`,
      {},
      token
    );
  },

  assignBrandProducts(
    token: string,
    id: string,
    productIds: string[]
  ): Promise<{ products: Product[] }> {
    return requestJson<{ products: Product[] }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}/products`,
      { method: 'PUT', body: JSON.stringify({ productIds }) },
      token
    );
  },

  resolveBrandRemoval(
    token: string,
    id: string,
    payload: {
      mode: 'deactivate' | 'archive' | 'unarchive' | 'reassign';
      targetBrandId?: string;
    }
  ): Promise<{
    ok: boolean;
    resolvedAction:
      | 'deactivated'
      | 'archived'
      | 'unarchived'
      | 'reassigned-and-deleted'
      | 'reassigned-and-archived';
    brands: BrandRecord[];
    products: Product[];
  }> {
    return requestJson<{
      ok: boolean;
      resolvedAction:
        | 'deactivated'
        | 'archived'
        | 'unarchived'
        | 'reassigned-and-deleted'
        | 'reassigned-and-archived';
      brands: BrandRecord[];
      products: Product[];
    }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}/resolve`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  deleteBrand(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/brands/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertSkinType(
    token: string,
    skinType: SkinTypeRecord
  ): Promise<{ skinType: SkinTypeRecord; products?: Product[] }> {
    return requestJson<{ skinType: SkinTypeRecord; products?: Product[] }>(
      '/api/v1/admin/skin-types',
      { method: 'PUT', body: JSON.stringify(skinType) },
      token
    );
  },

  assignSkinTypeProducts(
    token: string,
    id: string,
    productIds: string[]
  ): Promise<{ products: Product[] }> {
    return requestJson<{ products: Product[] }>(
      `/api/v1/admin/skin-types/${encodeURIComponent(id)}/products`,
      { method: 'PUT', body: JSON.stringify({ productIds }) },
      token
    );
  },

  deleteSkinType(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/skin-types/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertSkinConcern(
    token: string,
    skinConcern: SkinConcernRecord
  ): Promise<{ skinConcern: SkinConcernRecord; products?: Product[] }> {
    return requestJson<{ skinConcern: SkinConcernRecord; products?: Product[] }>(
      '/api/v1/admin/skin-concerns',
      { method: 'PUT', body: JSON.stringify(skinConcern) },
      token
    );
  },

  assignSkinConcernProducts(
    token: string,
    id: string,
    productIds: string[]
  ): Promise<{ products: Product[] }> {
    return requestJson<{ products: Product[] }>(
      `/api/v1/admin/skin-concerns/${encodeURIComponent(id)}/products`,
      { method: 'PUT', body: JSON.stringify({ productIds }) },
      token
    );
  },

  deleteSkinConcern(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/skin-concerns/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertCombo(token: string, combo: ComboOffer): Promise<{ combo: ComboOffer }> {
    return requestJson<{ combo: ComboOffer }>(
      '/api/v1/admin/combos',
      { method: 'PUT', body: JSON.stringify(combo) },
      token
    );
  },

  deleteCombo(token: string, id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/combos/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    );
  },

  upsertPromo(token: string, promo: PromoCode): Promise<{ promo: PromoCode }> {
    return requestJson<{ promo: PromoCode }>(
      '/api/v1/admin/promos',
      { method: 'PUT', body: JSON.stringify(promo) },
      token
    );
  },

  deletePromo(token: string, code: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/promos/${encodeURIComponent(code)}`,
      { method: 'DELETE' },
      token
    );
  },

  updateOrderStatus(
    token: string,
    orderId: string,
    status: OrderStatus,
    note?: string
  ): Promise<{ order: Order }> {
    return requestJson<{ order: Order }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status, note }) },
      token
    );
  },

  updateOrderPaymentStatus(
    token: string,
    orderId: string,
    payload: { paymentStatus: PaymentStatus; paymentReference?: string; note?: string }
  ): Promise<{ order: Order }> {
    return requestJson<{ order: Order }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/payment-status`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    );
  },

  addOrderInternalNote(
    token: string,
    orderId: string,
    note: string
  ): Promise<{ order: Order; internalNote: OrderInternalNote }> {
    return requestJson<{ order: Order; internalNote: OrderInternalNote }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/notes`,
      { method: 'POST', body: JSON.stringify({ note }) },
      token
    );
  },

  refundOrderPayment(
    token: string,
    orderId: string,
    payload: {
      amountBdt: number;
      reason: string;
      method?: string;
      refundTrxId?: string;
      markOrderRefunded?: boolean;
    }
  ): Promise<{ order: Order; refund: RefundRecord }> {
    return requestJson<{ order: Order; refund: RefundRecord }>(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/refunds`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  fetchPaymentGatewayReadiness(
    token: string
  ): Promise<{ readiness: PaymentGatewayReadinessResponse }> {
    return requestJson<{ readiness: PaymentGatewayReadinessResponse }>(
      '/api/v1/admin/payments/config',
      {},
      token
    );
  },

  fetchInventoryDashboard(token: string): Promise<AdminInventoryResponse> {
    return requestJson<AdminInventoryResponse>('/api/v1/admin/inventory', {}, token);
  },

  recordPurchaseEntry(
    token: string,
    payload: {
      productId: string;
      variantId: string;
      quantity: number;
      batchNumber: string;
      purchaseDate: string;
      expiryDate?: string;
      supplierRef?: string;
      unitCostBdt?: number;
      notes?: string;
    }
  ): Promise<{
    entry: PurchaseStockEntry;
    batch: InventoryBatch;
    movement: StockMovement;
    skuStock: number;
  }> {
    return requestJson(
      '/api/v1/admin/inventory/purchases',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  adjustStock(
    token: string,
    payload: {
      productId: string;
      variantId: string;
      delta: number;
      adjustmentType?: 'adjustment_in' | 'adjustment_out' | 'expiry_writeoff';
      batchId?: string;
      reason: string;
    }
  ): Promise<{ movement: StockMovement; skuStock: number }> {
    return requestJson(
      '/api/v1/admin/inventory/adjustments',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  updateLowStockThreshold(
    token: string,
    payload: {
      scope: 'global' | 'sku';
      threshold: number;
      productId?: string;
      variantId?: string;
    }
  ): Promise<{ ok: boolean }> {
    return requestJson(
      '/api/v1/admin/inventory/threshold',
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    );
  },

  processOrderReturn(
    token: string,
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
  ): Promise<{ order: Order; returnRecord: OrderReturnRecord }> {
    return requestJson(
      `/api/v1/admin/orders/${encodeURIComponent(orderId)}/returns`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  updateSettings(token: string, settings: StoreSettings): Promise<{ settings: StoreSettings }> {
    const { adminPasscode: _omit, ...payload } = settings;
    return requestJson<{ settings: StoreSettings }>(
      '/api/v1/admin/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  moderateReview(
    token: string,
    reviewId: string,
    patch: { active?: boolean; featuredOnHome?: boolean }
  ): Promise<{ review: ProductReview }> {
    return requestJson<{ review: ProductReview }>(
      `/api/v1/admin/reviews/${encodeURIComponent(reviewId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      token
    );
  },

  deleteReview(token: string, reviewId: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/v1/admin/reviews/${encodeURIComponent(reviewId)}`,
      { method: 'DELETE' },
      token
    );
  },

  updateCustomerAccountStatus(
    token: string,
    customerId: string,
    accountStatus: CustomerAccountStatus
  ): Promise<{ customer: CustomerAccount }> {
    return requestJson<{ customer: CustomerAccount }>(
      `/api/v1/admin/customers/${encodeURIComponent(customerId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ accountStatus }) },
      token
    );
  },

  fetchAdminUsers(token: string): Promise<{
    users: AdminUserPublic[];
    rolePermissions: Record<AdminRole, AdminPermissionKey[]>;
  }> {
    return requestJson('/api/v1/admin/users', {}, token);
  },

  saveAdminUser(
    token: string,
    payload: {
      id?: string;
      name: string;
      email: string;
      role: AdminRole;
      active: boolean;
      password?: string;
      customPermissions?: AdminPermissionKey[];
    }
  ): Promise<{ user: AdminUserPublic }> {
    return requestJson(
      '/api/v1/admin/users',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    );
  },

  deleteAdminUser(token: string, userId: string): Promise<{ ok: boolean }> {
    return requestJson(
      `/api/v1/admin/users/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
      token
    );
  },

  updateRolePermissions(
    token: string,
    rolePermissions: Partial<Record<AdminRole, AdminPermissionKey[]>>
  ): Promise<{ ok: boolean; rolePermissions: Record<AdminRole, AdminPermissionKey[]> }> {
    return requestJson(
      '/api/v1/admin/roles/permissions',
      { method: 'PATCH', body: JSON.stringify({ rolePermissions }) },
      token
    );
  },

  fetchAuditLogs(
    token: string,
    params?: {
      category?: AuditCategory | 'all';
      search?: string;
      page?: number;
      pageSize?: number;
    }
  ): Promise<AuditLogsPageResponse> {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'all') query.set('category', params.category);
    if (params?.search) query.set('search', params.search);
    if (params?.page) query.set('page', String(params.page));
    if (params?.pageSize) query.set('pageSize', String(params.pageSize));
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return requestJson<AuditLogsPageResponse>(`/api/v1/admin/audit-logs${suffix}`, {}, token);
  },

  presignMedia(
    token: string,
    meta: {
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
    }
  ): Promise<MediaPresignResponse> {
    return requestJson<MediaPresignResponse>(
      '/api/v1/admin/media/presign',
      { method: 'POST', body: JSON.stringify(meta) },
      token
    );
  },

  resetAdminStore(token: string): Promise<AdminStoreResponse> {
    return requestJson<AdminStoreResponse>('/api/v1/admin/reset', { method: 'POST' }, token);
  },
};
