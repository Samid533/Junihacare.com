import type {
  AdminReportsResponse,
  CartItem,
  CartValidationResult,
  CustomerAddress,
  Order,
  OrderInternalNote,
  OrderItem,
  OrderStatus,
  PaymentFlow,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  Product,
  SavedCustomerAddress,
  ValidatedCartLineItem,
} from '../../types/store.ts';
import {
  computeZoneDeliveryQuote,
  findDeliveryZone,
  getActiveDeliveryZones,
} from '../../utils/deliveryHelpers.ts';
import { generateOrderId, normalizeBangladeshPhone } from '../../utils/format.ts';
import {
  computeSellableStockForSku,
  getExpiringBatches,
  getStockHealthStatus,
  isBatchExpired,
  listProductSkus,
} from '../../utils/inventoryHelpers.ts';
import { canCustomerCancelOrder, normalizePaymentSettings } from '../../utils/paymentHelpers.ts';
import {
  DEFAULT_VARIANT_ID,
  getEffectiveUnitPrice,
  getProductVariantOrDefault,
  getTotalProductStock,
  isProductPubliclyVisible,
  productUsesVariants,
  resolveProductStatus,
} from '../../utils/productHelpers.ts';
import {
  computeComboSavingsForCart,
  evaluatePromoCode,
} from '../../utils/promoHelpers.ts';
import type {
  IServerStoreRepository,
  ServerStoreState,
} from '../repositories/storeRepository.ts';
import { appendAuditLogInState } from './auditService.ts';
import type { AdminActor } from './authService.ts';
import {
  deductStockFEFOInDraft,
  resolveSkuTarget,
  restoreCancelledOrderInDraft,
} from './inventoryService.ts';

export function sanitizeOrderForCustomer(order: Order): Order {
  const { internalNotes: _omitInternalNotes, ...customerSafe } = order;
  return customerSafe;
}

export function sanitizeOrderSummaryForUnverifiedTrack(order: Order) {
  return {
    id: order.id,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    deliveryEstimate: order.deliveryEstimate,
    totalBdt: order.totalBdt,
    requiresPhoneVerification: true,
    timeline: order.timeline.map((event) => ({
      status: event.status,
      timestamp: event.timestamp,
      note: event.note,
    })),
  };
}

export interface CreateOrderCommand {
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
}

export interface ValidateCartInput {
  items: CartItem[];
  promoCode?: string;
  deliveryZone?: string;
  customerPhone?: string;
  customerId?: string;
}

export function createOrderService(repo: IServerStoreRepository) {
  const countCustomerPromoRedemptions = (
    state: ServerStoreState,
    promoCode: string,
    customerId?: string,
    customerPhone?: string
  ): number => {
    const cleanCode = promoCode.trim().toUpperCase();
    const normPhone = customerPhone ? normalizeBangladeshPhone(customerPhone) : '';
    if (!cleanCode || (!customerId && !normPhone)) return 0;

    return state.orders.filter((o) => {
      if (o.status === 'Cancelled') return false;
      if ((o.promoCode ?? '').trim().toUpperCase() !== cleanCode) return false;
      if (customerId && o.customerId && o.customerId === customerId) return true;
      if (normPhone && normalizeBangladeshPhone(o.customer.phone) === normPhone) return true;
      return false;
    }).length;
  };

  const computeComboSavings = (
    cartItems: CartItem[],
    products: Product[],
    combos: ReturnType<IServerStoreRepository['read']>['combos'],
    now: Date = new Date()
  ): number => {
    return computeComboSavingsForCart(cartItems, combos, products, now).comboSavingsBdt;
  };

  const resolveAvailableStockForCart = (
    state: ServerStoreState,
    productId: string,
    variantId: string,
    now: Date
  ): number => {
    const skuBatches = (state.inventoryBatches ?? []).filter(
      (b) => b.productId === productId && b.variantId === variantId
    );
    if (skuBatches.length > 0) {
      return computeSellableStockForSku(state.inventoryBatches ?? [], productId, variantId, now);
    }
    return resolveSkuTarget(state, productId, variantId)?.currentStock ?? 0;
  };

  const mergeItemLists = (base: CartItem[], extra: CartItem[]): CartItem[] => {
    const merged = new Map<string, CartItem>();
    for (const entry of [...base, ...extra]) {
      const qty = Math.max(0, Math.floor(entry.quantity));
      if (!entry.productId || !entry.variantId || qty <= 0) continue;
      const key = `${entry.productId}::${entry.variantId}`;
      const existing = merged.get(key);
      if (existing) {
        existing.quantity = Math.min(50, existing.quantity + qty);
      } else {
        merged.set(key, {
          productId: entry.productId,
          variantId: entry.variantId,
          quantity: Math.min(50, qty),
        });
      }
    }
    return Array.from(merged.values());
  };

  const validateAndQuoteCartInState = (
    state: ServerStoreState,
    input: ValidateCartInput,
    now: Date = new Date()
  ): CartValidationResult => {
    const deduped = mergeItemLists([], input.items);
    const warnings: string[] = [];
    const lines: ValidatedCartLineItem[] = [];
    const validItems: CartItem[] = [];

    for (const entry of deduped) {
      const product = state.products.find((p) => p.id === entry.productId);
      if (!product || !isProductPubliclyVisible(product)) {
        const name = product?.name ?? 'An item in your bag';
        warnings.push(`${name} is no longer available and was removed from your bag.`);
        lines.push({
          productId: entry.productId,
          variantId: entry.variantId,
          productName: name,
          brand: product?.brand ?? '',
          variantLabel: 'Unavailable',
          sku: product?.sku ?? entry.productId.toUpperCase(),
          requestedQuantity: entry.quantity,
          quantity: 0,
          availableStock: 0,
          unitRegularPriceBdt: 0,
          unitEffectivePriceBdt: 0,
          itemDiscountBdt: 0,
          lineTotalBdt: 0,
          inStock: false,
          adjusted: true,
          removed: true,
          note: 'Product unavailable',
        });
        continue;
      }

      const resolved = getProductVariantOrDefault(product, entry.variantId);
      if (!resolved) {
        warnings.push(
          `Selected option for ${product.name} is unavailable and was removed from your bag.`
        );
        lines.push({
          productId: product.id,
          variantId: entry.variantId,
          productName: product.name,
          brand: product.brand,
          variantLabel: 'Unavailable option',
          sku: product.sku ?? product.id.toUpperCase(),
          requestedQuantity: entry.quantity,
          quantity: 0,
          availableStock: 0,
          unitRegularPriceBdt: 0,
          unitEffectivePriceBdt: 0,
          itemDiscountBdt: 0,
          lineTotalBdt: 0,
          inStock: false,
          adjusted: true,
          removed: true,
          note: 'Variant unavailable',
        });
        continue;
      }

      const availableStock = resolveAvailableStockForCart(
        state,
        product.id,
        resolved.variant.id,
        now
      );
      const priceInfo = getEffectiveUnitPrice(
        product,
        resolved.isSyntheticDefault ? null : resolved.variant,
        now
      );

      if (availableStock <= 0) {
        warnings.push(
          `${product.name} (${resolved.variant.label}) is currently out of stock and was removed.`
        );
        lines.push({
          productId: product.id,
          variantId: resolved.variant.id,
          productName: product.name,
          brand: product.brand,
          variantLabel: resolved.variant.label,
          sku: resolved.variant.sku,
          requestedQuantity: entry.quantity,
          quantity: 0,
          availableStock: 0,
          unitRegularPriceBdt: priceInfo.regularPriceBdt,
          unitEffectivePriceBdt: priceInfo.effectivePriceBdt,
          itemDiscountBdt: 0,
          lineTotalBdt: 0,
          inStock: false,
          adjusted: true,
          removed: true,
          note: 'Out of stock',
        });
        continue;
      }

      const acceptedQty = Math.min(entry.quantity, availableStock);
      const adjusted = acceptedQty !== entry.quantity;
      if (adjusted) {
        warnings.push(
          `Only ${availableStock} left for ${product.name} (${resolved.variant.label}); quantity updated from ${entry.quantity} to ${acceptedQty}.`
        );
      }

      validItems.push({
        productId: product.id,
        variantId: resolved.variant.id,
        quantity: acceptedQty,
      });

      lines.push({
        productId: product.id,
        variantId: resolved.variant.id,
        productName: product.name,
        brand: product.brand,
        variantLabel: resolved.variant.label,
        sku: resolved.variant.sku,
        requestedQuantity: entry.quantity,
        quantity: acceptedQty,
        availableStock,
        unitRegularPriceBdt: priceInfo.regularPriceBdt,
        unitEffectivePriceBdt: priceInfo.effectivePriceBdt,
        itemDiscountBdt: priceInfo.savingsBdt * acceptedQty,
        lineTotalBdt: priceInfo.effectivePriceBdt * acceptedQty,
        inStock: true,
        adjusted,
        removed: false,
        note: adjusted ? `Adjusted to available stock (${availableStock})` : undefined,
      });
    }

    const subtotalBdt = lines.reduce((sum, l) => sum + l.lineTotalBdt, 0);
    const itemSaleSavingsBdt = lines.reduce((sum, l) => sum + l.itemDiscountBdt, 0);
    const { comboSavingsBdt, appliedCombos } = computeComboSavingsForCart(
      validItems,
      state.combos,
      state.products,
      now
    );

    let promoDiscountBdt = 0;
    let appliedPromoCode: string | undefined;
    let promoValid: boolean | undefined;
    let promoMessage: string | undefined;

    const cleanPromo = input.promoCode?.trim().toUpperCase();
    if (cleanPromo) {
      const productById = new Map(state.products.map((p) => [p.id, p]));
      const promoLineContexts = lines
        .filter((l) => !l.removed && l.quantity > 0)
        .map((l) => {
          const p = productById.get(l.productId);
          return {
            productId: l.productId,
            categoryId: p?.categoryId,
            categoryIds: p?.categoryIds,
            lineTotalBdt: l.lineTotalBdt,
          };
        });
      const priorUses = countCustomerPromoRedemptions(
        state,
        cleanPromo,
        input.customerId,
        input.customerPhone
      );
      const promoEval = evaluatePromoCode({
        rawCode: cleanPromo,
        promos: state.promos,
        lines: promoLineContexts,
        subtotalAfterComboBdt: Math.max(0, subtotalBdt - comboSavingsBdt),
        customerPriorUses: priorUses,
        now,
      });
      promoValid = promoEval.valid;
      promoDiscountBdt = promoEval.discountBdt;
      appliedPromoCode = promoEval.appliedPromoCode;
      promoMessage = promoEval.message;
    }

    const totalDiscountBdt = Math.min(subtotalBdt, comboSavingsBdt + promoDiscountBdt);
    const netSubtotal = Math.max(0, subtotalBdt - totalDiscountBdt);
    const activeDeliveryZones = getActiveDeliveryZones(state.settings);
    const zoneQuote = computeZoneDeliveryQuote(
      state.settings,
      netSubtotal,
      input.deliveryZone
    );
    const effectiveFee = zoneQuote.active ? zoneQuote.feeBdt : 0;

    return {
      items: validItems,
      lines,
      warnings,
      hasAdjustments: warnings.length > 0,
      subtotalBdt,
      itemSaleSavingsBdt,
      comboSavingsBdt,
      appliedCombos,
      promoDiscountBdt,
      appliedPromoCode,
      promoMessage,
      promoValid,
      deliveryZone: zoneQuote.zoneName,
      deliveryZoneId: zoneQuote.zone?.id,
      deliveryZoneActive: zoneQuote.active,
      deliveryFeeBdt: effectiveFee,
      deliveryEstimate: zoneQuote.estimatedDelivery,
      deliveryInstructions: zoneQuote.instructions,
      freeDeliveryThresholdBdt: zoneQuote.freeDeliveryThresholdBdt,
      qualifiesFreeDelivery: zoneQuote.qualifiesFreeDelivery,
      amountForFreeDeliveryBdt: zoneQuote.amountForFreeDeliveryBdt,
      totalPayableBdt: netSubtotal + effectiveFee,
      activeDeliveryZones,
    };
  };

  const validateCart = (input: ValidateCartInput): CartValidationResult => {
    const state = repo.read();
    return validateAndQuoteCartInState(state, input);
  };

  const verifyCustomerOwnership = (
    state: ServerStoreState,
    customerId: string,
    customerPhone?: string
  ): { ok: true } | { ok: false; status: number; error: string } => {
    const customer = state.customers.find((c) => c.id === customerId);
    if (!customer) {
      return { ok: false, status: 404, error: 'Customer account not found.' };
    }
    if (
      !customerPhone ||
      normalizeBangladeshPhone(customer.phone) !== normalizeBangladeshPhone(customerPhone)
    ) {
      return { ok: false, status: 403, error: 'Customer verification failed for this account.' };
    }
    return { ok: true };
  };

  const getCartSession = (input: {
    customerId?: string;
    customerPhone?: string;
    guestSessionId?: string;
    promoCode?: string;
    deliveryZone?: string;
  }):
    | { ok: true; validation: CartValidationResult }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    if (input.customerId) {
      const auth = verifyCustomerOwnership(state, input.customerId, input.customerPhone);
      if (!auth.ok) return auth;
    }
    const cartKey = input.customerId
      ? `customer:${input.customerId}`
      : input.guestSessionId
      ? `guest:${input.guestSessionId}`
      : null;

    const stored = cartKey ? state.carts?.[cartKey] : undefined;
    const validation = validateAndQuoteCartInState(state, {
      items: stored?.items ?? [],
      promoCode: input.promoCode,
      deliveryZone: input.deliveryZone,
    });
    return { ok: true, validation };
  };

  const saveCartSession = async (input: {
    items: CartItem[];
    customerId?: string;
    customerPhone?: string;
    guestSessionId?: string;
    promoCode?: string;
    deliveryZone?: string;
  }): Promise<
    | { ok: true; validation: CartValidationResult }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; validation: CartValidationResult }
      | { ok: false; status: number; error: string }
    >((draft) => {
      if (input.customerId) {
        const auth = verifyCustomerOwnership(draft, input.customerId, input.customerPhone);
        if (!auth.ok) {
          return { commit: false, result: auth };
        }
      }

      const cartKey = input.customerId
        ? `customer:${input.customerId}`
        : input.guestSessionId
        ? `guest:${input.guestSessionId}`
        : null;

      if (!cartKey) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'A guest session or customer account is required to persist your bag.',
          },
        };
      }

      const validation = validateAndQuoteCartInState(draft, {
        items: input.items,
        promoCode: input.promoCode,
        deliveryZone: input.deliveryZone,
      });

      if (!draft.carts) draft.carts = {};
      if (validation.items.length === 0) {
        delete draft.carts[cartKey];
      } else {
        draft.carts[cartKey] = {
          items: validation.items,
          updatedAt: new Date().toISOString(),
        };
      }

      return {
        commit: true,
        result: { ok: true as const, validation },
      };
    });
  };

  const mergeGuestCartToCustomer = async (input: {
    guestSessionId?: string;
    guestItems?: CartItem[];
    customerId: string;
    customerPhone: string;
    promoCode?: string;
    deliveryZone?: string;
  }): Promise<
    | { ok: true; validation: CartValidationResult }
    | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      | { ok: true; validation: CartValidationResult }
      | { ok: false; status: number; error: string }
    >((draft) => {
      const auth = verifyCustomerOwnership(draft, input.customerId, input.customerPhone);
      if (!auth.ok) {
        return { commit: false, result: auth };
      }

      if (!draft.carts) draft.carts = {};
      const customerKey = `customer:${input.customerId}`;
      const guestKey = input.guestSessionId ? `guest:${input.guestSessionId}` : null;

      const customerItems = draft.carts[customerKey]?.items ?? [];
      const serverGuestItems = guestKey ? draft.carts[guestKey]?.items ?? [] : [];
      const guestSource =
        serverGuestItems.length > 0 ? serverGuestItems : input.guestItems ?? [];

      const combined = mergeItemLists(customerItems, guestSource);
      const validation = validateAndQuoteCartInState(draft, {
        items: combined,
        promoCode: input.promoCode,
        deliveryZone: input.deliveryZone,
      });

      if (validation.items.length === 0) {
        delete draft.carts[customerKey];
      } else {
        draft.carts[customerKey] = {
          items: validation.items,
          updatedAt: new Date().toISOString(),
        };
      }
      if (guestKey) {
        delete draft.carts[guestKey];
      }

      return {
        commit: true,
        result: { ok: true as const, validation },
      };
    });
  };

  const createOrder = async (
    cmd: CreateOrderCommand
  ): Promise<
    | { ok: true; order: Order; deduplicated?: boolean }
    | { ok: false; error: string; status: number }
  > => {
    return repo.transact<
      | { ok: true; order: Order; deduplicated?: boolean }
      | { ok: false; error: string; status: number }
    >((draft) => {
      const nowDate = new Date();
      const cleanIdempotencyKey = cmd.idempotencyKey?.trim() || undefined;

      if (cleanIdempotencyKey) {
        const existingOrder = draft.orders.find(
          (o) => o.idempotencyKey && o.idempotencyKey === cleanIdempotencyKey
        );
        if (existingOrder) {
          return {
            commit: false,
            result: {
              ok: true as const,
              order: sanitizeOrderForCustomer(existingOrder),
              deduplicated: true,
            },
          };
        }
      }

      if (cmd.customerId) {
        const cust = draft.customers.find((c) => c.id === cmd.customerId);
        if (cust && cust.accountStatus && cust.accountStatus !== 'active') {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 403,
              error: 'Your customer account is restricted from placing orders.',
            },
          };
        }
      }

      const matchedZone = findDeliveryZone(draft.settings, cmd.customer.deliveryZone);
      if (!matchedZone || !matchedZone.active) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: `Delivery zone "${cmd.customer.deliveryZone}" is unavailable. Please select an active delivery zone.`,
          },
        };
      }

      const payCfg = normalizePaymentSettings(draft.settings);
      const requestedMethod = cmd.paymentMethod;
      const requestedFlow = cmd.paymentFlow;

      let effectiveMethod: PaymentMethod = requestedMethod;
      let effectiveFlow: PaymentFlow;
      let effectiveProvider: PaymentProvider;
      let paymentStatus: PaymentStatus;

      if (requestedMethod === 'Cash on Delivery' || requestedFlow === 'cod') {
        if (!payCfg.methods.cod.enabled || !payCfg.methods.cod.visible) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Cash on Delivery is currently disabled by the store owner.',
            },
          };
        }
        effectiveMethod = 'Cash on Delivery';
        effectiveFlow = 'cod';
        effectiveProvider = 'cod';
        paymentStatus = 'Unpaid (COD)';
      } else if (
        requestedFlow === 'manual' ||
        ((requestedMethod === 'bKash' || requestedMethod === 'Nagad') &&
          Boolean(cmd.paymentReference?.trim()))
      ) {
        if (
          !payCfg.methods.manualVerification.enabled ||
          !payCfg.methods.manualVerification.visible
        ) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error:
                'Manual bKash/Nagad transfer verification is currently disabled by the store owner.',
            },
          };
        }
        if (requestedMethod === 'bKash' && !payCfg.methods.manualVerification.bkashEnabled) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Manual bKash transfer verification is currently disabled.',
            },
          };
        }
        if (requestedMethod === 'Nagad' && !payCfg.methods.manualVerification.nagadEnabled) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Manual Nagad transfer verification is currently disabled.',
            },
          };
        }
        if (!cmd.paymentReference || cmd.paymentReference.trim().length < 5) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: `Please provide a valid ${requestedMethod} transaction reference (minimum 5 characters).`,
            },
          };
        }
        effectiveMethod = requestedMethod === 'Nagad' ? 'Nagad' : 'bKash';
        effectiveFlow = 'manual';
        effectiveProvider = effectiveMethod === 'Nagad' ? 'manual_nagad' : 'manual_bkash';
        paymentStatus = 'Pending Verification';
      } else if (requestedMethod === 'SSLCOMMERZ' || requestedMethod === 'Card') {
        if (!payCfg.methods.sslcommerz.enabled || !payCfg.methods.sslcommerz.visible) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'SSLCOMMERZ online payment is currently disabled by the store owner.',
            },
          };
        }
        effectiveMethod = requestedMethod === 'Card' ? 'Card' : 'SSLCOMMERZ';
        effectiveFlow = 'gateway';
        effectiveProvider = 'sslcommerz';
        paymentStatus = 'Pending Payment';
      } else if (requestedMethod === 'bKash') {
        if (!payCfg.methods.bkash.enabled || !payCfg.methods.bkash.visible) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'bKash online checkout is currently disabled by the store owner.',
            },
          };
        }
        effectiveMethod = 'bKash';
        effectiveFlow = 'gateway';
        effectiveProvider = 'bkash';
        paymentStatus = 'Pending Payment';
      } else if (requestedMethod === 'Nagad') {
        if (!payCfg.methods.nagad.enabled || !payCfg.methods.nagad.visible) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Nagad online checkout is currently disabled by the store owner.',
            },
          };
        }
        effectiveMethod = 'Nagad';
        effectiveFlow = 'gateway';
        effectiveProvider = 'nagad';
        paymentStatus = 'Pending Payment';
      } else {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 400,
            error: 'Selected payment method is not supported.',
          },
        };
      }

      const orderId = generateOrderId(draft.orders.map((o) => o.id));
      const orderItems: OrderItem[] = [];

      for (const entry of cmd.items) {
        if (!Number.isInteger(entry.quantity) || entry.quantity <= 0) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'Order quantity must be a positive whole number.',
            },
          };
        }

        const product = draft.products.find(
          (p) => p.id === entry.productId && isProductPubliclyVisible(p)
        );
        if (!product) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: 'One or more products in your bag are unavailable.',
            },
          };
        }

        const usesVariants = productUsesVariants(product);
        if (usesVariants) {
          const variant = product.variants.find((v) => v.id === entry.variantId);
          if (!variant) {
            return {
              commit: false,
              result: {
                ok: false as const,
                status: 400,
                error: `Selected option for ${product.name} is unavailable.`,
              },
            };
          }

          const deduction = deductStockFEFOInDraft(draft, {
            productId: product.id,
            variantId: variant.id,
            quantity: entry.quantity,
            referenceType: 'order',
            referenceId: orderId,
            reason: `Sale deduction for order ${orderId}`,
            actor: 'Customer Checkout',
            now: nowDate,
          });
          if (!deduction.ok) {
            return {
              commit: false,
              result: { ok: false as const, status: deduction.status, error: deduction.error },
            };
          }

          const serverPrice = getEffectiveUnitPrice(product, variant, nowDate);
          orderItems.push({
            productId: product.id,
            productName: product.name,
            brand: product.brand,
            brandId: product.brandId,
            categoryId: product.categoryId,
            categoryName: product.category,
            variantId: variant.id,
            variantLabel: variant.label,
            sku: variant.sku,
            unitPriceBdt: serverPrice.effectivePriceBdt,
            quantity: entry.quantity,
            lineTotalBdt: serverPrice.effectivePriceBdt * entry.quantity,
            batchAllocations: deduction.allocations,
          });
        } else {
          if (
            entry.variantId &&
            entry.variantId !== DEFAULT_VARIANT_ID &&
            !product.variants.some((v) => v.id === entry.variantId)
          ) {
            return {
              commit: false,
              result: {
                ok: false as const,
                status: 400,
                error: `Selected option for ${product.name} is unavailable.`,
              },
            };
          }

          const deduction = deductStockFEFOInDraft(draft, {
            productId: product.id,
            variantId: DEFAULT_VARIANT_ID,
            quantity: entry.quantity,
            referenceType: 'order',
            referenceId: orderId,
            reason: `Sale deduction for order ${orderId}`,
            actor: 'Customer Checkout',
            now: nowDate,
          });
          if (!deduction.ok) {
            return {
              commit: false,
              result: { ok: false as const, status: deduction.status, error: deduction.error },
            };
          }

          const serverPrice = getEffectiveUnitPrice(product, null, nowDate);
          const optionLabel = product.weightLabel?.trim() || 'Standard Single Unit';
          const resolvedSku = product.sku?.trim() || product.id.toUpperCase();

          orderItems.push({
            productId: product.id,
            productName: product.name,
            brand: product.brand,
            brandId: product.brandId,
            categoryId: product.categoryId,
            categoryName: product.category,
            variantId: DEFAULT_VARIANT_ID,
            variantLabel: optionLabel,
            sku: resolvedSku,
            unitPriceBdt: serverPrice.effectivePriceBdt,
            quantity: entry.quantity,
            lineTotalBdt: serverPrice.effectivePriceBdt * entry.quantity,
            batchAllocations: deduction.allocations,
          });
        }
      }

      const subtotalBdt = orderItems.reduce((sum, i) => sum + i.lineTotalBdt, 0);
      const comboSavingsBdt = computeComboSavings(
        cmd.items,
        draft.products,
        draft.combos,
        nowDate
      );

      let promoDiscountBdt = 0;
      let appliedCode: string | undefined;
      if (cmd.promoCode && cmd.promoCode.trim()) {
        const productById = new Map(draft.products.map((p) => [p.id, p]));
        const promoLines = orderItems.map((oi) => {
          const prod = productById.get(oi.productId);
          return {
            productId: oi.productId,
            categoryId: oi.categoryId ?? prod?.categoryId,
            categoryIds: prod?.categoryIds,
            lineTotalBdt: oi.lineTotalBdt,
          };
        });
        const priorUses = countCustomerPromoRedemptions(
          draft,
          cmd.promoCode,
          cmd.customerId,
          cmd.customer.phone
        );
        const promoEval = evaluatePromoCode({
          rawCode: cmd.promoCode,
          promos: draft.promos,
          lines: promoLines,
          subtotalAfterComboBdt: Math.max(0, subtotalBdt - comboSavingsBdt),
          customerPriorUses: priorUses,
          now: nowDate,
        });
        if (!promoEval.valid) {
          return {
            commit: false,
            result: {
              ok: false as const,
              status: 400,
              error: promoEval.message || 'Coupon code could not be applied.',
            },
          };
        }
        promoDiscountBdt = promoEval.discountBdt;
        appliedCode = promoEval.appliedPromoCode;
        if (appliedCode) {
          const targetPromo = draft.promos.find(
            (p) => p.code.trim().toUpperCase() === appliedCode
          );
          if (targetPromo) {
            targetPromo.usageCount = (targetPromo.usageCount ?? 0) + 1;
          }
        }
      }

      const discountBdt = Math.min(subtotalBdt, comboSavingsBdt + promoDiscountBdt);
      const netSubtotal = Math.max(0, subtotalBdt - discountBdt);
      const zoneQuote = computeZoneDeliveryQuote(
        draft.settings,
        netSubtotal,
        matchedZone.id
      );
      const deliveryFeeBdt = zoneQuote.feeBdt;

      const normalizedPhone = normalizeBangladeshPhone(cmd.customer.phone);
      const cleanDistrict =
        cmd.customer.district?.trim() ||
        cmd.customer.areaOrDistrict?.trim() ||
        'Dhaka';
      const cleanAreaOrUpazila =
        cmd.customer.areaOrUpazila?.trim() ||
        cmd.customer.areaOrDistrict?.trim() ||
        cleanDistrict;
      const resolvedAreaOrDistrict =
        cmd.customer.areaOrDistrict?.trim() ||
        (cleanDistrict.toLowerCase() === cleanAreaOrUpazila.toLowerCase()
          ? cleanAreaOrUpazila
          : `${cleanAreaOrUpazila}, ${cleanDistrict}`);

      const now = nowDate.toISOString();
      const newOrder: Order = {
        id: orderId,
        createdAt: now,
        updatedAt: now,
        status: 'Pending',
        customerId: cmd.customerId,
        customer: {
          fullName: cmd.customer.fullName.trim(),
          phone: normalizedPhone,
          email: cmd.customer.email?.trim() || undefined,
          deliveryZone: matchedZone.name,
          district: cleanDistrict,
          areaOrUpazila: cleanAreaOrUpazila,
          areaOrDistrict: resolvedAreaOrDistrict,
          streetAddress: cmd.customer.streetAddress.trim(),
          deliveryNote: cmd.customer.deliveryNote?.trim() || undefined,
        },
        paymentMethod: effectiveMethod,
        paymentProvider: effectiveProvider,
        paymentFlow: effectiveFlow,
        paymentGatewayMode: effectiveFlow === 'gateway' ? payCfg.gatewayMode : undefined,
        paymentStatus,
        paymentReference: cmd.paymentReference?.trim() || undefined,
        items: orderItems,
        subtotalBdt,
        discountBdt,
        promoCode: appliedCode ?? (comboSavingsBdt > 0 ? 'COMBO' : undefined),
        deliveryFeeBdt,
        deliveryEstimate: zoneQuote.estimatedDelivery,
        totalBdt: netSubtotal + deliveryFeeBdt,
        idempotencyKey: cleanIdempotencyKey,
        timeline: [
          {
            status: 'Pending',
            timestamp: now,
            actor: 'Customer Checkout',
            note:
              effectiveFlow === 'cod'
                ? 'Cash on Delivery order placed on Juniha Care.'
                : effectiveFlow === 'manual'
                ? `${effectiveMethod} manual transfer submitted (TrxID: ${cmd.paymentReference?.trim()}).`
                : `${effectiveMethod} online checkout order created (awaiting gateway verification).`,
          },
        ],
      };

      draft.orders.unshift(newOrder);

      // Clear persisted customer/guest carts upon successful order placement
      if (draft.carts) {
        if (cmd.customerId) {
          delete draft.carts[`customer:${cmd.customerId}`];
        }
        if (cmd.guestSessionId) {
          delete draft.carts[`guest:${cmd.guestSessionId}`];
        }
      }

      // Optionally save new address into customer's saved address book
      if (cmd.customerId && cmd.saveAddress) {
        const customerAccount = draft.customers.find((c) => c.id === cmd.customerId);
        if (customerAccount) {
          if (!Array.isArray(customerAccount.addresses)) {
            customerAccount.addresses = [];
          }
          const duplicate = customerAccount.addresses.some(
            (a) =>
              a.streetAddress.trim().toLowerCase() === newOrder.customer.streetAddress.toLowerCase() &&
              a.areaOrUpazila.trim().toLowerCase() === cleanAreaOrUpazila.toLowerCase() &&
              a.district.trim().toLowerCase() === cleanDistrict.toLowerCase()
          );
          if (!duplicate) {
            const newAddr: SavedCustomerAddress = {
              id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label:
                cmd.addressLabel?.trim() ||
                `${cleanAreaOrUpazila} (${matchedZone.name})`,
              fullName: newOrder.customer.fullName,
              phone: newOrder.customer.phone,
              deliveryZone: matchedZone.name,
              district: cleanDistrict,
              areaOrUpazila: cleanAreaOrUpazila,
              streetAddress: newOrder.customer.streetAddress,
              deliveryNote: newOrder.customer.deliveryNote,
              isDefault: customerAccount.addresses.length === 0,
            };
            customerAccount.addresses.push(newAddr);
          }
        }
      }

      return {
        commit: true,
        result: { ok: true as const, order: newOrder, deduplicated: false },
      };
    });
  };

  const trackOrder = (
    query: string,
    phone?: string
  ):
    | { ok: true; verified: true; order: Order }
    | { ok: true; verified: false; orderSummary: ReturnType<typeof sanitizeOrderSummaryForUnverifiedTrack> }
    | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const upper = query.trim().toUpperCase();
    const order = state.orders.find((o) => o.id.toUpperCase() === upper);
    if (!order) {
      return { ok: false, status: 404, error: 'No order found matching that Order ID.' };
    }
    if (!phone) {
      return {
        ok: true,
        verified: false,
        orderSummary: sanitizeOrderSummaryForUnverifiedTrack(order),
      };
    }
    if (normalizeBangladeshPhone(order.customer.phone) !== normalizeBangladeshPhone(phone)) {
      return {
        ok: false,
        status: 403,
        error: 'The mobile number provided does not match this Order ID.',
      };
    }
    return {
      ok: true,
      verified: true,
      order: sanitizeOrderForCustomer(order),
    };
  };

  const trackOrderVerified = (
    orderId: string,
    phone: string
  ): { ok: true; order: Order } | { ok: false; status: number; error: string } => {
    const state = repo.read();
    const upper = orderId.trim().toUpperCase();
    const order = state.orders.find((o) => o.id.toUpperCase() === upper);
    if (!order) {
      return { ok: false, status: 404, error: 'No order found with that Order ID.' };
    }
    if (normalizeBangladeshPhone(order.customer.phone) !== normalizeBangladeshPhone(phone)) {
      return {
        ok: false,
        status: 403,
        error: 'Order ID and checkout mobile number do not match our records.',
      };
    }
    return { ok: true, order: sanitizeOrderForCustomer(order) };
  };

  const cancelOrderByCustomer = async (
    orderId: string,
    phone: string,
    reason: string
  ): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; order: Order } | { ok: false; status: number; error: string }
    >((draft) => {
      const nowDate = new Date();
      const upper = orderId.trim().toUpperCase();
      const order = draft.orders.find((o) => o.id.toUpperCase() === upper);
      if (!order) {
        return { commit: false, result: { ok: false as const, status: 404, error: 'Order not found.' } };
      }
      if (normalizeBangladeshPhone(order.customer.phone) !== normalizeBangladeshPhone(phone)) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 403,
            error: 'Order ID and checkout mobile number do not match.',
          },
        };
      }
      if (!canCustomerCancelOrder(order)) {
        return {
          commit: false,
          result: {
            ok: false as const,
            status: 409,
            error: `Order ${order.id} is currently "${order.status}" and can no longer be cancelled online. Please contact Juniha Care support.`,
          },
        };
      }

      restoreCancelledOrderInDraft(draft, order, 'Customer Cancellation', nowDate);
      if (order.promoCode && order.promoCode !== 'COMBO') {
        const usedPromo = draft.promos.find(
          (p) => p.code.trim().toUpperCase() === order.promoCode!.trim().toUpperCase()
        );
        if (usedPromo && (usedPromo.usageCount ?? 0) > 0) {
          usedPromo.usageCount = Math.max(0, (usedPromo.usageCount ?? 1) - 1);
        }
      }
      const now = nowDate.toISOString();
      order.status = 'Cancelled';
      order.updatedAt = now;
      order.cancellationRequest = {
        requestedAt: now,
        reason: reason.trim(),
        status: 'Approved',
        reviewedBy: 'Self-Service Cancellation',
        reviewedAt: now,
      };
      if (
        order.paymentStatus === 'Unpaid (COD)' ||
        order.paymentStatus === 'Pending Payment' ||
        order.paymentStatus === 'Pending Verification' ||
        order.paymentStatus === 'Failed'
      ) {
        order.paymentStatus = 'Cancelled';
      }

      order.timeline.push({
        status: 'Cancelled',
        timestamp: now,
        actor: 'Customer',
        note: `Order cancelled by customer: ${reason.trim()}`,
      });

      return {
        commit: true,
        result: { ok: true as const, order: sanitizeOrderForCustomer(order) },
      };
    });
  };

  const updateOrderStatus = async (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    actor?: AdminActor
  ): Promise<
    { ok: true; order: Order } | { ok: false; status: number; error: string }
  > => {
    return repo.transact<
      { ok: true; order: Order } | { ok: false; status: number; error: string }
    >((draft) => {
      const nowDate = new Date();
      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        return {
          commit: false,
          result: { ok: false as const, status: 404, error: 'Order not found.' },
        };
      }

      if (order.status === nextStatus) {
        return { commit: false, result: { ok: true as const, order } };
      }

      const wasCancelled = order.status === 'Cancelled';
      const isNowCancelled = nextStatus === 'Cancelled';

      if (!wasCancelled && isNowCancelled) {
        restoreCancelledOrderInDraft(draft, order, actor?.name ?? 'Store Owner', nowDate);
        if (order.promoCode && order.promoCode !== 'COMBO') {
          const usedPromo = draft.promos.find(
            (p) => p.code.trim().toUpperCase() === order.promoCode!.trim().toUpperCase()
          );
          if (usedPromo && (usedPromo.usageCount ?? 0) > 0) {
            usedPromo.usageCount = Math.max(0, (usedPromo.usageCount ?? 1) - 1);
          }
        }
      } else if (wasCancelled && !isNowCancelled) {
        for (const item of order.items) {
          const qtyNeeded = Math.max(0, item.quantity - (item.returnedQuantity ?? 0));
          if (qtyNeeded <= 0) continue;
          const deduction = deductStockFEFOInDraft(draft, {
            productId: item.productId,
            variantId: item.variantId,
            quantity: qtyNeeded,
            referenceType: 'order',
            referenceId: order.id,
            reason: `Order ${order.id} reactivated to ${nextStatus}`,
            actor: 'Store Owner',
            now: nowDate,
          });
          if (!deduction.ok) {
            return {
              commit: false,
              result: {
                ok: false as const,
                status: deduction.status,
                error: `Cannot reactivate order ${order.id}: ${deduction.error}`,
              },
            };
          }
          item.batchAllocations = deduction.allocations;
        }
      }

      const now = nowDate.toISOString();
      order.status = nextStatus;
      order.updatedAt = now;
      if (
        nextStatus === 'Delivered' &&
        order.paymentMethod === 'Cash on Delivery' &&
        order.paymentStatus === 'Unpaid (COD)'
      ) {
        order.paymentStatus = 'Paid';
        order.paymentVerifiedAt = now;
      }

      const defaultNotes: Record<OrderStatus, string> = {
        Pending: 'Order queued for confirmation.',
        Confirmed: 'Order verified and confirmed by Juniha Care.',
        Processing: 'Order is being prepared and authenticity-checked.',
        Packed: 'Items quality-checked and sealed for dispatch.',
        'Out for Delivery': 'Handed over to Bangladesh courier rider.',
        Shipped: 'Dispatched with Bangladesh courier partner.',
        Delivered: 'Parcel delivered to customer.',
        Cancelled: 'Order cancelled and batch inventory restored.',
        Returned: 'Order marked as returned.',
        Refunded: 'Order marked as refunded.',
      };

      order.timeline.push({
        status: nextStatus,
        timestamp: now,
        actor: actor?.name ?? 'Store Owner',
        note: note?.trim() || defaultNotes[nextStatus],
      });

      appendAuditLogInState(draft, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'orders',
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'order',
        entityId: order.id,
        summary: `Updated order ${order.id} status to ${nextStatus}${note?.trim() ? ` (${note.trim()})` : ''}.`,
      });

      return {
        commit: true,
        result: { ok: true as const, order },
      };
    });
  };

  const updateOrderPaymentStatus = async (
    orderId: string,
    paymentStatus: PaymentStatus,
    note?: string,
    paymentReference?: string,
    actor?: AdminActor
  ): Promise<{ ok: true; order: Order } | { ok: false; status: number; error: string }> => {
    return repo.transact<
      { ok: true; order: Order } | { ok: false; status: number; error: string }
    >((draft) => {
      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        return { commit: false, result: { ok: false as const, status: 404, error: 'Order not found.' } };
      }

      const now = new Date().toISOString();
      const prevStatus = order.paymentStatus;
      order.paymentStatus = paymentStatus;
      if (paymentReference?.trim()) {
        order.paymentReference = paymentReference.trim();
      }
      if (paymentStatus === 'Paid' && !order.paymentVerifiedAt) {
        order.paymentVerifiedAt = now;
      }
      order.updatedAt = now;
      order.timeline.push({
        status: order.status,
        timestamp: now,
        actor: actor?.name ?? 'Store Owner',
        note:
          note?.trim() ||
          `Payment status updated from ${prevStatus} to ${paymentStatus}${
            order.paymentReference ? ` (Ref: ${order.paymentReference})` : ''
          }.`,
      });

      appendAuditLogInState(draft, {
        actorId: actor?.id,
        actorName: actor?.name,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        category: 'orders',
        action: 'ORDER_PAYMENT_UPDATED',
        entityType: 'order',
        entityId: order.id,
        summary: `Updated payment status on ${order.id} from ${prevStatus} to ${paymentStatus}.`,
      });

      return { commit: true, result: { ok: true as const, order } };
    });
  };

  const addOrderInternalNote = async (
    orderId: string,
    note: string,
    authorOrActor: string | AdminActor = 'Store Owner',
    actorArg?: AdminActor
  ): Promise<
    | { ok: true; order: Order; internalNote: OrderInternalNote }
    | { ok: false; status: number; error: string }
  > => {
    const resolvedActor =
      typeof authorOrActor === 'object' && authorOrActor !== null ? authorOrActor : actorArg;
    const resolvedAuthor =
      resolvedActor?.name ??
      (typeof authorOrActor === 'string' && authorOrActor.trim()
        ? authorOrActor.trim()
        : 'Store Owner');
    return repo.transact<
      | { ok: true; order: Order; internalNote: OrderInternalNote }
      | { ok: false; status: number; error: string }
    >((draft) => {
      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        return { commit: false, result: { ok: false as const, status: 404, error: 'Order not found.' } };
      }
      const now = new Date().toISOString();
      const entry: OrderInternalNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        note: note.trim(),
        author: resolvedAuthor,
        createdAt: now,
      };
      order.internalNotes = [entry, ...(order.internalNotes ?? [])];
      order.updatedAt = now;
      appendAuditLogInState(draft, {
        actorId: resolvedActor?.id,
        actorName: resolvedAuthor,
        actorEmail: resolvedActor?.email,
        actorRole: resolvedActor?.role,
        category: 'orders',
        action: 'ORDER_NOTE_ADDED',
        entityType: 'order',
        entityId: order.id,
        summary: `Added internal note on order ${order.id}.`,
      });
      return { commit: true, result: { ok: true as const, order, internalNote: entry } };
    });
  };

  const buildSalesReports = (includeProfit = true): AdminReportsResponse & {
    totalOrders: number;
    validOrdersCount: number;
    revenueBdt: number;
    averageOrderValueBdt: number;
    totalInventoryUnits: number;
    totalInventoryValueBdt: number;
  } => {
    const state = repo.read();
    const nowDate = new Date();
    const todayKey = nowDate.toISOString().slice(0, 10);
    const validOrders = state.orders.filter((o) => o.status !== 'Cancelled');
    const revenueBdt = validOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalBdt - (o.refundedAmountBdt ?? 0)),
      0
    );
    const refundedBdt = state.orders.reduce((sum, o) => sum + (o.refundedAmountBdt ?? 0), 0);
    const grossRevenueBdt = validOrders.reduce((sum, o) => sum + o.totalBdt, 0);
    const discountsGivenBdt = validOrders.reduce((sum, o) => sum + o.discountBdt, 0);
    const deliveryCollectedBdt = validOrders.reduce((sum, o) => sum + o.deliveryFeeBdt, 0);

    const todaysOrdersList = state.orders.filter((o) => o.createdAt.slice(0, 10) === todayKey);
    const todaysRevenueBdt = todaysOrdersList
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + Math.max(0, o.totalBdt - (o.refundedAmountBdt ?? 0)), 0);

    const pendingOrders = state.orders.filter((o) =>
      ['Pending', 'Confirmed', 'Processing', 'Packed', 'Out for Delivery', 'Shipped'].includes(
        o.status
      )
    ).length;
    const completedOrders = state.orders.filter((o) => o.status === 'Delivered').length;
    const cancelledOrders = state.orders.filter((o) => o.status === 'Cancelled').length;

    const skuList = listProductSkus(state.products, state.settings);
    const totalInventoryUnits = skuList.reduce((sum, s) => sum + s.stock, 0);
    const lowStockItems = skuList
      .filter((s) => getStockHealthStatus(s.stock, s.lowStockThreshold) === 'low_stock')
      .map((s) => ({
        productId: s.productId,
        variantId: s.variantId,
        productName: s.productName,
        variantLabel: s.variantLabel,
        sku: s.sku,
        stock: s.stock,
        threshold: s.lowStockThreshold,
      }));
    const outOfStockCount = skuList.filter(
      (s) => getStockHealthStatus(s.stock, s.lowStockThreshold) === 'out_of_stock'
    ).length;

    const lowStockProductIds = new Set(lowStockItems.map((i) => i.productId));
    const outOfStockProductIds = new Set(
      state.products.filter((p) => getTotalProductStock(p) <= 0).map((p) => p.id)
    );

    const totalInventoryValueBdt = state.products.reduce((sum, p) => {
      if (productUsesVariants(p)) {
        return (
          sum +
          p.variants.reduce(
            (vs, v) => vs + v.stock * getEffectiveUnitPrice(p, v, nowDate).effectivePriceBdt,
            0
          )
        );
      }
      const stock = getTotalProductStock(p);
      const price = getEffectiveUnitPrice(p, null, nowDate).effectivePriceBdt;
      return sum + stock * price;
    }, 0);

    const inventoryCostValuationBdt = includeProfit
      ? skuList.reduce((sum, s) => sum + s.stock * (s.costPriceBdt ?? 0), 0)
      : 0;

    // Product, category, brand & profit aggregation
    const productById = new Map(state.products.map((p) => [p.id, p]));
    const reviewStats = new Map<string, { sum: number; count: number }>();
    for (const r of state.reviews ?? []) {
      if (!r.active) continue;
      const prev = reviewStats.get(r.productId) ?? { sum: 0, count: 0 };
      reviewStats.set(r.productId, { sum: prev.sum + r.rating, count: prev.count + 1 });
    }

    const prodSalesMap = new Map<
      string,
      {
        productId: string;
        name: string;
        brand: string;
        category: string;
        sku: string;
        unitsSold: number;
        revenueBdt: number;
        cogsBdt: number;
        hasCostData: boolean;
      }
    >();
    const catMap = new Map<string, { category: string; unitsSold: number; revenueBdt: number }>();
    const brandMap = new Map<string, { brand: string; unitsSold: number; revenueBdt: number }>();

    for (const order of validOrders) {
      if (order.status === 'Returned' || order.status === 'Refunded') continue;
      for (const item of order.items) {
        const netUnits = Math.max(0, item.quantity - (item.returnedQuantity ?? 0));
        if (netUnits <= 0) continue;
        const itemRevenue = item.unitPriceBdt * netUnits;
        const prod = productById.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        const unitCost = variant?.costPriceBdt ?? prod?.costPriceBdt;
        const hasCost = typeof unitCost === 'number' && unitCost > 0;
        const itemCogs = hasCost ? unitCost! * netUnits : 0;

        const prevProd = prodSalesMap.get(item.productId) ?? {
          productId: item.productId,
          name: prod?.name ?? item.productName,
          brand: prod?.brand ?? item.brand,
          category: prod?.category ?? item.categoryName ?? 'Skincare',
          sku: prod?.sku ?? item.sku,
          unitsSold: 0,
          revenueBdt: 0,
          cogsBdt: 0,
          hasCostData: false,
        };
        prevProd.unitsSold += netUnits;
        prevProd.revenueBdt += itemRevenue;
        prevProd.cogsBdt += itemCogs;
        prevProd.hasCostData = prevProd.hasCostData || hasCost;
        prodSalesMap.set(item.productId, prevProd);

        const catKey = prevProd.category;
        const prevCat = catMap.get(catKey) ?? { category: catKey, unitsSold: 0, revenueBdt: 0 };
        prevCat.unitsSold += netUnits;
        prevCat.revenueBdt += itemRevenue;
        catMap.set(catKey, prevCat);

        const brandKey = prevProd.brand;
        const prevBrand = brandMap.get(brandKey) ?? { brand: brandKey, unitsSold: 0, revenueBdt: 0 };
        prevBrand.unitsSold += netUnits;
        prevBrand.revenueBdt += itemRevenue;
        brandMap.set(brandKey, prevBrand);
      }
    }

    const sortedProdSales = Array.from(prodSalesMap.values()).sort(
      (a, b) => b.unitsSold - a.unitsSold || b.revenueBdt - a.revenueBdt
    );

    const bestSellingProducts = sortedProdSales.slice(0, 6).map((p) => ({
      productId: p.productId,
      name: p.name,
      brand: p.brand,
      sku: p.sku,
      unitsSold: p.unitsSold,
      revenueBdt: p.revenueBdt,
      stock: productById.get(p.productId) ? getTotalProductStock(productById.get(p.productId)!) : 0,
    }));

    const topProducts = sortedProdSales.map((p) => {
      const rs = reviewStats.get(p.productId);
      return {
        productId: p.productId,
        name: p.name,
        brand: p.brand,
        category: p.category,
        unitsSold: p.unitsSold,
        revenueBdt: p.revenueBdt,
        stock: productById.get(p.productId) ? getTotalProductStock(productById.get(p.productId)!) : 0,
        avgRating: rs && rs.count > 0 ? Math.round((rs.sum / rs.count) * 10) / 10 : 0,
        reviewCount: rs?.count ?? 0,
      };
    });

    const dailyMap = new Map<string, { date: string; orders: number; revenueBdt: number }>();
    const payMethodMap = new Map<string, { method: string; orders: number; revenueBdt: number }>();
    const statusMap = new Map<string, number>();

    for (const o of state.orders) {
      statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
      if (o.status === 'Cancelled') continue;
      const day = o.createdAt.slice(0, 10);
      const net = Math.max(0, o.totalBdt - (o.refundedAmountBdt ?? 0));
      const dPrev = dailyMap.get(day) ?? { date: day, orders: 0, revenueBdt: 0 };
      dPrev.orders += 1;
      dPrev.revenueBdt += net;
      dailyMap.set(day, dPrev);

      const mPrev = payMethodMap.get(o.paymentMethod) ?? {
        method: o.paymentMethod,
        orders: 0,
        revenueBdt: 0,
      };
      mPrev.orders += 1;
      mPrev.revenueBdt += net;
      payMethodMap.set(o.paymentMethod, mPrev);
    }

    const totalActive = state.products.filter((p) => resolveProductStatus(p) === 'active').length;
    const totalDraft = state.products.filter((p) => resolveProductStatus(p) === 'draft').length;
    const totalInactive = state.products.filter((p) => resolveProductStatus(p) === 'inactive').length;

    const batches = state.inventoryBatches ?? [];
    const expiringBatches = getExpiringBatches(batches, 120, nowDate);
    const expiredUnitsCount = batches
      .filter((b) => isBatchExpired(b, nowDate))
      .reduce((s, b) => s + b.remainingQty, 0);

    const estimatedCogsBdt = includeProfit
      ? sortedProdSales.reduce((s, p) => s + p.cogsBdt, 0)
      : 0;
    const grossProfitBdt = includeProfit
      ? Math.max(0, revenueBdt - deliveryCollectedBdt) - estimatedCogsBdt
      : 0;
    const netMerchandiseRev = Math.max(0, revenueBdt - deliveryCollectedBdt);
    const marginPct =
      includeProfit && netMerchandiseRev > 0
        ? Math.round((grossProfitBdt / netMerchandiseRev) * 1000) / 10
        : 0;

    return {
      totalOrders: state.orders.length,
      validOrdersCount: validOrders.length,
      revenueBdt,
      averageOrderValueBdt:
        validOrders.length > 0 ? Math.round(revenueBdt / validOrders.length) : 0,
      totalInventoryUnits,
      totalInventoryValueBdt,
      overview: {
        totalOrders: state.orders.length,
        revenueBdt,
        todaysOrders: todaysOrdersList.length,
        todaysRevenueBdt,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalCustomers: state.customers.length,
        totalProducts: state.products.length,
        lowStockProductsCount: lowStockProductIds.size,
        outOfStockProductsCount: outOfStockProductIds.size,
        averageOrderValueBdt:
          validOrders.length > 0 ? Math.round(revenueBdt / validOrders.length) : 0,
        recentOrders: state.orders.slice(0, 8),
        bestSellingProducts,
      },
      sales: {
        grossRevenueBdt,
        refundedBdt,
        netRevenueBdt: revenueBdt,
        paidOrdersCount: state.orders.filter((o) => o.paymentStatus === 'Paid').length,
        dailySales: Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
        paymentMethodBreakdown: Array.from(payMethodMap.values()).sort(
          (a, b) => b.revenueBdt - a.revenueBdt
        ),
        statusBreakdown: Array.from(statusMap.entries()).map(([status, count]) => ({
          status,
          count,
        })),
      },
      products: {
        totalActive,
        totalDraft,
        totalInactive,
        topProducts,
        categoryBreakdown: Array.from(catMap.values()).sort(
          (a, b) => b.revenueBdt - a.revenueBdt
        ),
        brandBreakdown: Array.from(brandMap.values()).sort(
          (a, b) => b.revenueBdt - a.revenueBdt
        ),
      },
      inventory: {
        totalSkus: skuList.length,
        totalUnits: totalInventoryUnits,
        inventoryCostValuationBdt,
        inventoryRetailValuationBdt: totalInventoryValueBdt,
        lowStockCount: lowStockItems.length,
        outOfStockCount,
        expiringBatchCount: expiringBatches.length,
        expiredUnitsCount,
        lowStockItems,
      },
      profit: includeProfit
        ? {
            grossRevenueBdt,
            estimatedCogsBdt,
            deliveryCollectedBdt,
            discountsGivenBdt,
            refundsBdt: refundedBdt,
            grossProfitBdt,
            marginPct,
            productMargins: sortedProdSales.map((p) => {
              const profit = p.revenueBdt - p.cogsBdt;
              return {
                productId: p.productId,
                name: p.name,
                sku: p.sku,
                unitsSold: p.unitsSold,
                revenueBdt: p.revenueBdt,
                cogsBdt: p.cogsBdt,
                profitBdt: profit,
                marginPct:
                  p.revenueBdt > 0 ? Math.round((profit / p.revenueBdt) * 1000) / 10 : 0,
                hasCostData: p.hasCostData,
              };
            }),
          }
        : {
            grossRevenueBdt: 0,
            estimatedCogsBdt: 0,
            deliveryCollectedBdt: 0,
            discountsGivenBdt: 0,
            refundsBdt: 0,
            grossProfitBdt: 0,
            marginPct: 0,
            productMargins: [],
          },
    };
  };

  return {
    validateCart,
    getCartSession,
    saveCartSession,
    mergeGuestCartToCustomer,
    createOrder,
    trackOrder,
    trackOrderVerified,
    cancelOrderByCustomer,
    updateOrderStatus,
    updateOrderPaymentStatus,
    addOrderInternalNote,
    buildSalesReports,
  };
}
