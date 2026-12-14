import type {
  CartItem,
  ComboOffer,
  Product,
  ProductVariant,
  PromoCode,
} from '../types/store.ts';
import {
  getEffectiveUnitPrice,
  getProductVariantOrDefault,
  isProductPubliclyVisible,
  type EffectivePriceInfo,
} from './productHelpers.ts';

export function isDateWindowActive(
  startsAt?: string,
  expiresAt?: string,
  now: Date = new Date()
): { active: boolean; reason?: 'scheduled' | 'expired' } {
  const nowMs = now.getTime();
  if (startsAt && startsAt.trim()) {
    const startMs = Date.parse(startsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return { active: false, reason: 'scheduled' };
    }
  }
  if (expiresAt && expiresAt.trim()) {
    let expMs = Date.parse(expiresAt);
    // Support YYYY-MM-DD date-only strings inclusively until end of UTC day
    if (/^\d{4}-\d{2}-\d{2}$/.test(expiresAt.trim())) {
      expMs = Date.parse(`${expiresAt.trim()}T23:59:59.999Z`);
    }
    if (!Number.isNaN(expMs) && nowMs > expMs) {
      return { active: false, reason: 'expired' };
    }
  }
  return { active: true };
}

export interface EvaluatedComboItem {
  product: Product;
  variant: ProductVariant;
  effectivePrice: EffectivePriceInfo;
  quantity: number;
}

export interface EvaluatedCombo {
  combo: ComboOffer;
  resolvedItems: EvaluatedComboItem[];
  regularPriceBdt: number;
  savingsBdt: number;
  availableStock: number;
  inStock: boolean;
  windowActive: boolean;
  windowReason?: 'scheduled' | 'expired';
}

export function evaluateComboOffer(
  combo: ComboOffer,
  products: Product[],
  now: Date = new Date()
): EvaluatedCombo {
  const win = isDateWindowActive(combo.startsAt, combo.expiresAt, now);
  const resolvedItems: EvaluatedComboItem[] = [];

  for (const ci of combo.items) {
    const qty = Math.max(1, Math.round(ci.quantity ?? 1));
    const product = products.find((p) => p.id === ci.productId);
    if (!product || !isProductPubliclyVisible(product)) continue;
    const resolved = getProductVariantOrDefault(product, ci.variantId);
    if (!resolved) continue;
    resolvedItems.push({
      product,
      variant: resolved.variant,
      effectivePrice: resolved.effectivePrice,
      quantity: qty,
    });
  }

  const allItemsValid =
    combo.items.length > 0 && resolvedItems.length === combo.items.length;

  const availableStock = allItemsValid
    ? Math.min(
        ...resolvedItems.map((item) => Math.floor(Math.max(0, item.variant.stock) / item.quantity))
      )
    : 0;

  const regularPriceBdt = resolvedItems.reduce(
    (sum, item) => sum + item.effectivePrice.effectivePriceBdt * item.quantity,
    0
  );
  const savingsBdt = Math.max(0, regularPriceBdt - combo.bundlePriceBdt);
  const inStock = combo.active && win.active && allItemsValid && availableStock > 0;

  return {
    combo,
    resolvedItems,
    regularPriceBdt,
    savingsBdt,
    availableStock,
    inStock,
    windowActive: win.active,
    windowReason: win.reason,
  };
}

export interface AppliedComboSummary {
  comboId: string;
  title: string;
  count: number;
  savingsBdt: number;
}

export function computeComboSavingsForCart(
  items: CartItem[],
  combos: ComboOffer[],
  products: Product[],
  now: Date = new Date()
): { comboSavingsBdt: number; appliedCombos: AppliedComboSummary[] } {
  const remaining = new Map<string, number>();
  for (const item of items) {
    const key = `${item.productId}::${item.variantId}`;
    remaining.set(key, (remaining.get(key) ?? 0) + item.quantity);
  }

  const evaluated = combos
    .filter((c) => c.active)
    .map((c) => evaluateComboOffer(c, products, now))
    .filter((ev) => ev.windowActive && ev.resolvedItems.length === ev.combo.items.length && ev.savingsBdt > 0)
    .sort((a, b) => b.savingsBdt - a.savingsBdt);

  let comboSavingsBdt = 0;
  const appliedCombos: AppliedComboSummary[] = [];

  for (const ev of evaluated) {
    let count = 0;
    while (
      ev.combo.items.every((ci) => {
        const reqQty = Math.max(1, Math.round(ci.quantity ?? 1));
        const key = `${ci.productId}::${ci.variantId}`;
        return (remaining.get(key) ?? 0) >= reqQty;
      })
    ) {
      for (const ci of ev.combo.items) {
        const reqQty = Math.max(1, Math.round(ci.quantity ?? 1));
        const key = `${ci.productId}::${ci.variantId}`;
        remaining.set(key, (remaining.get(key) ?? 0) - reqQty);
      }
      comboSavingsBdt += ev.savingsBdt;
      count += 1;
    }
    if (count > 0) {
      appliedCombos.push({
        comboId: ev.combo.id,
        title: ev.combo.title,
        count,
        savingsBdt: ev.savingsBdt * count,
      });
    }
  }

  return { comboSavingsBdt, appliedCombos };
}

export interface CartPromoLineContext {
  productId: string;
  categoryId?: string;
  categoryIds?: string[];
  lineTotalBdt: number;
}

export interface PromoEvaluationResult {
  valid: boolean;
  discountBdt: number;
  appliedPromoCode?: string;
  message?: string;
}

export function evaluatePromoCode(params: {
  rawCode?: string;
  promos: PromoCode[];
  lines: CartPromoLineContext[];
  subtotalAfterComboBdt: number;
  customerPriorUses?: number;
  now?: Date;
}): PromoEvaluationResult {
  const code = params.rawCode?.trim().toUpperCase();
  if (!code) {
    return { valid: false, discountBdt: 0 };
  }

  const promo = params.promos.find((p) => p.code.trim().toUpperCase() === code);
  if (!promo || !promo.active) {
    return {
      valid: false,
      discountBdt: 0,
      message: `Coupon "${code}" is invalid or inactive.`,
    };
  }

  const now = params.now ?? new Date();
  const win = isDateWindowActive(promo.startsAt, promo.expiresAt, now);
  if (!win.active) {
    return {
      valid: false,
      discountBdt: 0,
      message:
        win.reason === 'scheduled'
          ? `Coupon ${promo.code} is not active yet.`
          : `Coupon ${promo.code} has expired.`,
    };
  }

  if (
    typeof promo.usageLimitTotal === 'number' &&
    promo.usageLimitTotal > 0 &&
    (promo.usageCount ?? 0) >= promo.usageLimitTotal
  ) {
    return {
      valid: false,
      discountBdt: 0,
      message: `Coupon ${promo.code} has reached its maximum redemption limit.`,
    };
  }

  if (
    typeof promo.perCustomerLimit === 'number' &&
    promo.perCustomerLimit > 0 &&
    typeof params.customerPriorUses === 'number' &&
    params.customerPriorUses >= promo.perCustomerLimit
  ) {
    return {
      valid: false,
      discountBdt: 0,
      message: `You have already used coupon ${promo.code} the maximum number of times (${promo.perCustomerLimit}).`,
    };
  }

  const allowedProdSet =
    Array.isArray(promo.allowedProductIds) && promo.allowedProductIds.length > 0
      ? new Set(promo.allowedProductIds)
      : null;
  const allowedCatSet =
    Array.isArray(promo.allowedCategoryIds) && promo.allowedCategoryIds.length > 0
      ? new Set(promo.allowedCategoryIds)
      : null;

  const grossSubtotal = params.lines.reduce((sum, l) => sum + l.lineTotalBdt, 0);
  if (grossSubtotal < promo.minOrderBdt) {
    return {
      valid: false,
      discountBdt: 0,
      message: `Minimum order of ৳${promo.minOrderBdt.toLocaleString()} required for ${promo.code}.`,
    };
  }

  let eligibleSubtotal = 0;
  if (!allowedProdSet && !allowedCatSet) {
    eligibleSubtotal = Math.max(0, grossSubtotal);
  } else {
    const rawMatchedSubtotal = params.lines.reduce((sum, line) => {
      const prodMatch = allowedProdSet ? allowedProdSet.has(line.productId) : false;
      const lineCats = [line.categoryId, ...(line.categoryIds ?? [])].filter(
        (c): c is string => Boolean(c)
      );
      const catMatch = allowedCatSet ? lineCats.some((cid) => allowedCatSet.has(cid)) : false;
      if (prodMatch || catMatch) {
        return sum + line.lineTotalBdt;
      }
      return sum;
    }, 0);

    if (rawMatchedSubtotal <= 0) {
      return {
        valid: false,
        discountBdt: 0,
        message: `Coupon ${promo.code} applies only to selected products or categories.`,
      };
    }
    eligibleSubtotal = rawMatchedSubtotal;
  }

  const remainingAfterCombo = Math.max(0, params.subtotalAfterComboBdt);
  if (eligibleSubtotal <= 0 || remainingAfterCombo <= 0) {
    return {
      valid: false,
      discountBdt: 0,
      message: `No eligible balance remaining for coupon ${promo.code}.`,
    };
  }

  let discount =
    promo.discountType === 'percent'
      ? Math.round((eligibleSubtotal * promo.discountValue) / 100)
      : promo.discountValue;

  if (typeof promo.maxDiscountBdt === 'number' && promo.maxDiscountBdt > 0) {
    discount = Math.min(discount, promo.maxDiscountBdt);
  }
  discount = Math.max(0, Math.min(discount, eligibleSubtotal, remainingAfterCombo));

  return {
    valid: true,
    discountBdt: discount,
    appliedPromoCode: promo.code,
    message: `Coupon ${promo.code} applied (-৳${discount.toLocaleString()}).`,
  };
}

export function buildComboCartAdditions(
  combo: ComboOffer,
  products: Product[],
  now: Date = new Date()
): { ok: true; items: CartItem[] } | { ok: false; error: string } {
  const ev = evaluateComboOffer(combo, products, now);
  if (!combo.active || !ev.windowActive) {
    return { ok: false, error: 'This combo offer is not currently active.' };
  }
  if (ev.resolvedItems.length !== combo.items.length || !ev.inStock) {
    return { ok: false, error: 'One or more products in this combo are currently out of stock.' };
  }
  return {
    ok: true,
    items: ev.resolvedItems.map((ri) => ({
      productId: ri.product.id,
      variantId: ri.variant.id,
      quantity: ri.quantity,
    })),
  };
}

export function getProductEffectiveUnitForPromo(
  product: Product,
  variant: ProductVariant,
  now: Date = new Date()
): number {
  return getEffectiveUnitPrice(product, variant, now).effectivePriceBdt;
}
