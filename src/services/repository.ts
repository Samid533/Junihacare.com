import { INITIAL_SNAPSHOT } from '../data/seedCatalog';
import {
  CartItem,
  CustomerAccount,
  CustomerAddress,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  PromoCode,
  StoreSettings,
  StoreSnapshot,
} from '../types/store';
import { computeZoneDeliveryQuote } from '../utils/deliveryHelpers';
import { generateOrderId, normalizeBangladeshPhone } from '../utils/format';
import {
  DEFAULT_VARIANT_ID,
  getProductVariantOrDefault,
  isProductPubliclyVisible,
  productUsesVariants,
} from '../utils/productHelpers';

const STORAGE_KEY = 'juniha_care_store_v2';
const CART_KEY = 'juniha_care_cart_v1';
const GUEST_CART_ID_KEY = 'juniha_care_guest_cart_id_v1';
const WISHLIST_KEY = 'juniha_care_wishlist_v1';
const CUSTOMER_SESSION_KEY = 'juniha_care_customer_id_v1';

export interface PlaceOrderInput {
  cart: CartItem[];
  customer: CustomerAddress;
  customerId?: string;
  idempotencyKey?: string;
  saveAddress?: boolean;
  addressLabel?: string;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  promoCode?: string;
  comboSavingsBdt?: number;
}

export interface PlaceOrderResult {
  ok: true;
  order: Order;
  snapshot: StoreSnapshot;
}

export interface PlaceOrderError {
  ok: false;
  error: string;
}

/**
 * Repository abstraction enabling future migration to REST, GraphQL, or Cloud backends
 * without refactoring React components.
 */
export interface IStoreRepository {
  loadSnapshot(): StoreSnapshot;
  saveSnapshot(snapshot: StoreSnapshot): void;
  loadCart(): CartItem[];
  saveCart(cart: CartItem[]): void;
  getOrCreateGuestCartId(): string;
  loadWishlist(): string[];
  saveWishlist(ids: string[]): void;
  loadCustomerSessionId(): string | null;
  saveCustomerSessionId(id: string | null): void;
  placeOrderAtomic(input: PlaceOrderInput): PlaceOrderResult | PlaceOrderError;
  transitionOrderStatus(
    snapshot: StoreSnapshot,
    orderId: string,
    nextStatus: OrderStatus,
    note?: string
  ): StoreSnapshot;
  resetDemoData(): StoreSnapshot;
}

function cloneSnapshot(snapshot: StoreSnapshot): StoreSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as StoreSnapshot;
}

export class LocalStoreRepository implements IStoreRepository {
  loadSnapshot(): StoreSnapshot {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = cloneSnapshot(INITIAL_SNAPSHOT);
        this.saveSnapshot(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw) as Partial<StoreSnapshot>;
      if (
        !parsed ||
        !Array.isArray(parsed.products) ||
        !Array.isArray(parsed.orders) ||
        !parsed.settings
      ) {
        const seeded = cloneSnapshot(INITIAL_SNAPSHOT);
        this.saveSnapshot(seeded);
        return seeded;
      }
      return {
        schemaVersion: parsed.schemaVersion ?? 2,
        products: parsed.products,
        categories: Array.isArray(parsed.categories)
          ? parsed.categories
          : INITIAL_SNAPSHOT.categories,
        brands: Array.isArray(parsed.brands) ? parsed.brands : INITIAL_SNAPSHOT.brands,
        skinTypes: Array.isArray(parsed.skinTypes)
          ? parsed.skinTypes
          : INITIAL_SNAPSHOT.skinTypes,
        skinConcerns: Array.isArray(parsed.skinConcerns)
          ? parsed.skinConcerns
          : INITIAL_SNAPSHOT.skinConcerns,
        combos: Array.isArray(parsed.combos) ? parsed.combos : INITIAL_SNAPSHOT.combos,
        orders: parsed.orders,
        promos: Array.isArray(parsed.promos) ? parsed.promos : INITIAL_SNAPSHOT.promos,
        customers: Array.isArray(parsed.customers)
          ? parsed.customers
          : INITIAL_SNAPSHOT.customers,
        settings: {
          ...INITIAL_SNAPSHOT.settings,
          ...parsed.settings,
          homepageSections: Array.isArray(parsed.settings.homepageSections)
            ? parsed.settings.homepageSections
            : INITIAL_SNAPSHOT.settings.homepageSections,
          socialLinks: {
            ...INITIAL_SNAPSHOT.settings.socialLinks,
            ...(parsed.settings.socialLinks ?? {}),
          },
        },
      };
    } catch {
      return cloneSnapshot(INITIAL_SNAPSHOT);
    }
  }

  saveSnapshot(snapshot: StoreSnapshot): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Gracefully ignore storage quota restrictions
    }
  }

  loadCart(): CartItem[] {
    try {
      const raw = window.localStorage.getItem(CART_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveCart(cart: CartItem[]): void {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage errors
    }
  }

  getOrCreateGuestCartId(): string {
    const createToken = () => {
      if (typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function') {
        return `guest_${window.crypto.randomUUID().replace(/-/g, '')}`;
      }
      return `guest_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    };
    try {
      const existing = window.localStorage.getItem(GUEST_CART_ID_KEY);
      if (existing && /^[a-zA-Z0-9_-]{12,80}$/.test(existing)) {
        return existing;
      }
      const next = createToken();
      window.localStorage.setItem(GUEST_CART_ID_KEY, next);
      return next;
    } catch {
      return createToken();
    }
  }

  loadWishlist(): string[] {
    try {
      const raw = window.localStorage.getItem(WISHLIST_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveWishlist(ids: string[]): void {
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage errors
    }
  }

  loadCustomerSessionId(): string | null {
    try {
      return window.localStorage.getItem(CUSTOMER_SESSION_KEY);
    } catch {
      return null;
    }
  }

  saveCustomerSessionId(id: string | null): void {
    try {
      if (!id) {
        window.localStorage.removeItem(CUSTOMER_SESSION_KEY);
      } else {
        window.localStorage.setItem(CUSTOMER_SESSION_KEY, id);
      }
    } catch {
      // Ignore storage errors
    }
  }

  placeOrderAtomic(input: PlaceOrderInput): PlaceOrderResult | PlaceOrderError {
    if (input.cart.length === 0) {
      return { ok: false, error: 'Your shopping bag is empty.' };
    }

    const snapshot = this.loadSnapshot();
    const orderItems: OrderItem[] = [];
    const updatedProducts: Product[] = cloneSnapshot(snapshot).products;

    for (const cartEntry of input.cart) {
      const product = updatedProducts.find(
        (p) => p.id === cartEntry.productId && isProductPubliclyVisible(p)
      );
      if (!product) {
        return { ok: false, error: 'One or more items in your bag are no longer available.' };
      }
      const resolved = getProductVariantOrDefault(product, cartEntry.variantId);
      if (!resolved) {
        return { ok: false, error: `Selected option for ${product.name} is unavailable.` };
      }
      const variant = resolved.variant;
      if (cartEntry.quantity <= 0) {
        return { ok: false, error: `Invalid quantity for ${product.name}.` };
      }
      if (variant.stock < cartEntry.quantity) {
        return {
          ok: false,
          error:
            variant.stock === 0
              ? `${product.name} (${variant.label}) is currently out of stock.`
              : `Only ${variant.stock} left for ${product.name} (${variant.label}).`,
        };
      }

      if (productUsesVariants(product)) {
        const realVar = product.variants.find((v) => v.id === variant.id);
        if (realVar) realVar.stock -= cartEntry.quantity;
      } else {
        product.stock = Math.max(0, (product.stock ?? variant.stock) - cartEntry.quantity);
      }

      orderItems.push({
        productId: product.id,
        productName: product.name,
        brand: product.brand,
        variantId: variant.id,
        variantLabel: variant.label,
        sku: variant.sku,
        unitPriceBdt: resolved.effectivePrice.effectivePriceBdt,
        quantity: cartEntry.quantity,
        lineTotalBdt: resolved.effectivePrice.effectivePriceBdt * cartEntry.quantity,
      });
    }

    const subtotalBdt = orderItems.reduce((sum, item) => sum + item.lineTotalBdt, 0);
    const comboSavings = Math.max(0, Math.min(input.comboSavingsBdt ?? 0, subtotalBdt));

    let promoDiscountBdt = 0;
    let appliedCode: string | undefined;
    if (input.promoCode) {
      const promo = snapshot.promos.find(
        (p) => p.active && p.code.toUpperCase() === input.promoCode?.trim().toUpperCase()
      );
      if (promo && subtotalBdt >= promo.minOrderBdt) {
        promoDiscountBdt =
          promo.discountType === 'percent'
            ? Math.round((subtotalBdt * promo.discountValue) / 100)
            : promo.discountValue;
        appliedCode = promo.code;
      }
    }

    const totalDiscountBdt = Math.min(subtotalBdt, comboSavings + promoDiscountBdt);
    const netSubtotal = Math.max(0, subtotalBdt - totalDiscountBdt);
    const deliveryQuote = computeZoneDeliveryQuote(
      snapshot.settings,
      netSubtotal,
      input.customer.deliveryZone
    );
    const deliveryFeeBdt = deliveryQuote.feeBdt;

    const totalBdt = netSubtotal + deliveryFeeBdt;
    const now = new Date().toISOString();
    const orderId = generateOrderId(snapshot.orders.map((o) => o.id));

    const effectiveMethod: PaymentMethod =
      !snapshot.settings.onlinePaymentEnabled && input.paymentMethod !== 'Cash on Delivery'
        ? 'Cash on Delivery'
        : input.paymentMethod;

    const paymentStatus: Order['paymentStatus'] =
      effectiveMethod === 'Cash on Delivery'
        ? 'Unpaid (COD)'
        : effectiveMethod === 'Card'
        ? 'Paid'
        : 'Pending Verification';

    // Update saved customer address if signed in
    let customers: CustomerAccount[] = snapshot.customers;
    if (input.customerId) {
      customers = snapshot.customers.map((c) =>
        c.id === input.customerId
          ? {
              ...c,
              fullName: input.customer.fullName,
              phone: normalizeBangladeshPhone(input.customer.phone),
              email: input.customer.email ?? c.email,
              savedZone: input.customer.deliveryZone,
              savedArea: input.customer.areaOrDistrict,
              savedAddress: input.customer.streetAddress,
            }
          : c
      );
    }

    const newOrder: Order = {
      id: orderId,
      createdAt: now,
      updatedAt: now,
      status: 'Pending',
      customerId: input.customerId,
      customer: input.customer,
      paymentMethod: effectiveMethod,
      paymentStatus,
      paymentReference: input.paymentReference?.trim() || undefined,
      items: orderItems,
      subtotalBdt,
      discountBdt: totalDiscountBdt,
      promoCode: appliedCode ?? (comboSavings > 0 ? 'COMBO' : undefined),
      deliveryFeeBdt,
      totalBdt,
      timeline: [
        {
          status: 'Pending',
          timestamp: now,
          note:
            effectiveMethod === 'Cash on Delivery'
              ? 'Cash on Delivery order placed on Juniha Care.'
              : `${effectiveMethod} order submitted${
                  input.paymentReference ? ` (Ref: ${input.paymentReference.trim()})` : ''
                }.`,
        },
      ],
    };

    const nextSnapshot: StoreSnapshot = {
      ...snapshot,
      products: updatedProducts,
      customers,
      orders: [newOrder, ...snapshot.orders],
    };

    this.saveSnapshot(nextSnapshot);
    this.saveCart([]);

    return { ok: true, order: newOrder, snapshot: nextSnapshot };
  }

  transitionOrderStatus(
    snapshot: StoreSnapshot,
    orderId: string,
    nextStatus: OrderStatus,
    note?: string
  ): StoreSnapshot {
    const cloned = cloneSnapshot(snapshot);
    const order = cloned.orders.find((o) => o.id === orderId);
    if (!order || order.status === nextStatus) return snapshot;

    const wasCancelled = order.status === 'Cancelled';
    const isNowCancelled = nextStatus === 'Cancelled';

    if (!wasCancelled && isNowCancelled) {
      for (const item of order.items) {
        const product = cloned.products.find((p) => p.id === item.productId);
        if (!product) continue;
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (variant) {
          variant.stock += item.quantity;
        } else if (!productUsesVariants(product) || item.variantId === DEFAULT_VARIANT_ID) {
          product.stock = (product.stock ?? 0) + item.quantity;
        }
      }
    }

    if (wasCancelled && !isNowCancelled) {
      for (const item of order.items) {
        const product = cloned.products.find((p) => p.id === item.productId);
        if (!product) continue;
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (variant) {
          variant.stock = Math.max(0, variant.stock - item.quantity);
        } else if (!productUsesVariants(product) || item.variantId === DEFAULT_VARIANT_ID) {
          product.stock = Math.max(0, (product.stock ?? 0) - item.quantity);
        }
      }
    }

    const now = new Date().toISOString();
    order.status = nextStatus;
    order.updatedAt = now;
    if (nextStatus === 'Delivered' && order.paymentStatus !== 'Paid') {
      order.paymentStatus = 'Paid';
    }

    const defaultNotes: Record<OrderStatus, string> = {
      Pending: 'Order queued for confirmation.',
      Confirmed: 'Order verified and confirmed by Juniha Care.',
      Processing: 'Order is being prepared and authenticity-checked.',
      Packed: 'Items quality-checked and sealed for dispatch.',
      'Out for Delivery': 'Handed over to Bangladesh courier rider.',
      Shipped: 'Dispatched with Bangladesh courier partner.',
      Delivered: 'Parcel delivered to customer.',
      Cancelled: 'Order cancelled and inventory restored.',
      Returned: 'Order marked as returned.',
      Refunded: 'Order marked as refunded.',
    };

    order.timeline.push({
      status: nextStatus,
      timestamp: now,
      note: note?.trim() || defaultNotes[nextStatus],
    });

    this.saveSnapshot(cloned);
    return cloned;
  }

  resetDemoData(): StoreSnapshot {
    const fresh = cloneSnapshot(INITIAL_SNAPSHOT);
    this.saveSnapshot(fresh);
    return fresh;
  }
}

export const storeRepository: IStoreRepository = new LocalStoreRepository();

export function calculatePromoDiscount(
  promos: PromoCode[],
  code: string,
  subtotalBdt: number
): { valid: boolean; discountBdt: number; message: string; promo?: PromoCode } {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, discountBdt: 0, message: 'Enter a promo code.' };
  }
  const promo = promos.find((p) => p.code.toUpperCase() === normalized);
  if (!promo || !promo.active) {
    return { valid: false, discountBdt: 0, message: 'Promo code is invalid or expired.' };
  }
  if (subtotalBdt < promo.minOrderBdt) {
    return {
      valid: false,
      discountBdt: 0,
      message: `Minimum spend of ৳${promo.minOrderBdt.toLocaleString('en-US')} required for ${promo.code}.`,
    };
  }
  const discount =
    promo.discountType === 'percent'
      ? Math.round((subtotalBdt * promo.discountValue) / 100)
      : promo.discountValue;
  return {
    valid: true,
    discountBdt: Math.min(discount, subtotalBdt),
    message: `${promo.code} applied!`,
    promo,
  };
}

export function calculateDeliveryFee(
  settings: StoreSettings,
  netSubtotalBdt: number,
  zone: string
): number {
  return computeZoneDeliveryQuote(settings, netSubtotalBdt, zone).feeBdt;
}
