import { describe, expect, it } from 'vitest';
import { MemoryStoreRepository } from '../src/server/repositories/storeRepository.ts';
import { createOrderService } from '../src/server/services/orderService.ts';
import { createPaymentService } from '../src/server/services/paymentService.ts';
import { ComboInputSchema } from '../src/server/validation/schemas.ts';
import { DEFAULT_PAYMENT_SETTINGS } from '../src/utils/paymentHelpers.ts';
import {
  getProductVariantOrDefault,
  getTotalProductStock,
} from '../src/utils/productHelpers.ts';
import {
  buildComboCartAdditions,
  evaluatePromoCode,
} from '../src/utils/promoHelpers.ts';

describe('OrderService (Modular Monolith Business Logic)', () => {
  it('computes combo savings, promo discount, free delivery threshold, and deducts stock atomically', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    const beforeAnuaStock =
      repo
        .read()
        .products.find((p) => p.id === 'prod-rose-niacinamide-serum')
        ?.variants.find((v) => v.id === 'var-anua-30ml')?.stock ?? 0;

    // 2150 + 1650 = 3800; combo price is 3450 (350 combo savings)
    // With GLOW10 (10% of 3800 = 380), total discount = 730, netSubtotal = 3070 (< 3500 threshold)
    // Inside Dhaka fee = 70 -> total = 3140
    const result = await orderService.createOrder({
      items: [
        { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 },
        { productId: 'prod-boj-sunscreen', variantId: 'var-boj-50ml', quantity: 1 },
      ],
      customer: {
        fullName: 'Samira Ahmed',
        phone: '01755667788',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Banani',
        streetAddress: 'Road 11, House 14, Banani',
      },
      paymentMethod: 'Cash on Delivery',
      promoCode: 'GLOW10',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.order.subtotalBdt).toBe(3800);
    expect(result.order.discountBdt).toBe(730);
    expect(result.order.deliveryFeeBdt).toBe(70);
    expect(result.order.totalBdt).toBe(3140);
    expect(result.order.promoCode).toBe('GLOW10');

    const afterAnuaStock =
      repo
        .read()
        .products.find((p) => p.id === 'prod-rose-niacinamide-serum')
        ?.variants.find((v) => v.id === 'var-anua-30ml')?.stock ?? 0;
    expect(afterAnuaStock).toBe(beforeAnuaStock - 1);
  });

  it('rejects checkout with 409 when requested quantity exceeds available stock', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // Ordinary Glycolic Toner starts with stock = 2
    const result = await orderService.createOrder({
      items: [
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 5 },
      ],
      customer: {
        fullName: 'Tania Islam',
        phone: '01811223344',
        deliveryZone: 'Outside Dhaka',
        areaOrDistrict: 'Sylhet',
        streetAddress: 'Zindabazar Main Road, Sylhet',
      },
      paymentMethod: 'Cash on Delivery',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(409);
  });

  it('requires valid transaction reference for bKash/Nagad payments', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    const result = await orderService.createOrder({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 },
      ],
      customer: {
        fullName: 'Lamia Karim',
        phone: '01912345678',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Gulshan',
        streetAddress: 'Road 45, Gulshan 2',
      },
      paymentMethod: 'bKash',
      paymentReference: '12',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(400);
  });

  it('automatically restores variant inventory when an order is cancelled', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    const stockBefore =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? 0;

    const created = await orderService.createOrder({
      items: [
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 2 },
      ],
      customer: {
        fullName: 'Nadia Chowdhury',
        phone: '01611223344',
        deliveryZone: 'Outside Dhaka',
        areaOrDistrict: 'Rajshahi',
        streetAddress: 'Shaheb Bazar, Rajshahi',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const stockAfterOrder =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? -1;
    expect(stockAfterOrder).toBe(stockBefore - 2);

    const cancelled = await orderService.updateOrderStatus(created.order.id, 'Cancelled');
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) {
      expect(cancelled.order.status).toBe('Cancelled');
    }

    const stockAfterCancel =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? -1;
    expect(stockAfterCancel).toBe(stockBefore);
  });

  it('issues stock via FEFO across staggered batches, excludes expired batches, and restores exact batches on cancellation', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // Inject an already-expired batch for COSRX 100ml so FEFO must ignore it completely
    await repo.transact((draft) => {
      draft.inventoryBatches!.push({
        id: 'batch-expired-cosrx',
        productId: 'prod-cosrx-snail-essence',
        variantId: 'var-cosrx-100ml',
        sku: 'JC-COSRX-100',
        batchNumber: 'CX-EXPIRED',
        purchaseDate: '2024-01-10',
        expiryDate: '2024-12-31',
        initialQty: 5,
        remainingQty: 5,
        status: 'active',
        createdAt: new Date().toISOString(),
      });
      return { commit: true, result: undefined };
    });

    // Order 6 units -> should deplete CX-25A-EARLY (4) and deduct 2 from CX-26B-FRESH (leaving 8), never touching CX-EXPIRED
    const created = await orderService.createOrder({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 6 },
      ],
      customer: {
        fullName: 'Maliha Rahman',
        phone: '01722334455',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Dhanmondi',
        streetAddress: 'Road 9A, Dhanmondi',
      },
      paymentMethod: 'Cash on Delivery',
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const allocations = created.order.items[0]?.batchAllocations ?? [];
    expect(allocations).toEqual([
      {
        batchId: 'batch-seed-cosrx-a',
        batchNumber: 'CX-25A-EARLY',
        expiryDate: '2027-04-30',
        quantity: 4,
      },
      {
        batchId: 'batch-seed-cosrx-b',
        batchNumber: 'CX-26B-FRESH',
        expiryDate: '2028-09-30',
        quantity: 2,
      },
    ]);

    const afterOrderStore = repo.read();
    const batchA = afterOrderStore.inventoryBatches?.find((b) => b.id === 'batch-seed-cosrx-a');
    const batchB = afterOrderStore.inventoryBatches?.find((b) => b.id === 'batch-seed-cosrx-b');
    const expiredBatch = afterOrderStore.inventoryBatches?.find((b) => b.id === 'batch-expired-cosrx');
    expect(batchA?.remainingQty).toBe(0);
    expect(batchA?.status).toBe('depleted');
    expect(batchB?.remainingQty).toBe(16);
    expect(batchB?.status).toBe('active');
    expect(expiredBatch?.remainingQty).toBe(5);

    const saleMovements = (afterOrderStore.stockMovements ?? []).filter(
      (m) => m.referenceId === created.order.id && m.type === 'sale_deduction'
    );
    expect(saleMovements).toHaveLength(2);

    // Cancelling restores exact batch allocations
    const cancelled = await orderService.updateOrderStatus(created.order.id, 'Cancelled');
    expect(cancelled.ok).toBe(true);
    const afterCancelStore = repo.read();
    expect(
      afterCancelStore.inventoryBatches?.find((b) => b.id === 'batch-seed-cosrx-a')?.remainingQty
    ).toBe(4);
    expect(
      afterCancelStore.inventoryBatches?.find((b) => b.id === 'batch-seed-cosrx-a')?.status
    ).toBe('active');
    expect(
      afterCancelStore.inventoryBatches?.find((b) => b.id === 'batch-seed-cosrx-b')?.remainingQty
    ).toBe(18);

    // Consume all 22 sellable units elsewhere, then try to reactivate cancelled order -> 409 conflict
    const drainOrder = await orderService.createOrder({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 22 },
      ],
      customer: {
        fullName: 'Wholesale Buyer',
        phone: '01844556677',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Uttara',
        streetAddress: 'Sector 7, Uttara',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(drainOrder.ok).toBe(true);

    const reactivateAttempt = await orderService.updateOrderStatus(created.order.id, 'Confirmed');
    expect(reactivateAttempt.ok).toBe(false);
    if (!reactivateAttempt.ok) {
      expect(reactivateAttempt.status).toBe(409);
    }
  });

  it('prevents concurrent overselling on the last available unit via atomic mutex transactions', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // First buy 1 unit of Ordinary Glycolic (starts at 2 -> 1 left)
    const firstBuy = await orderService.createOrder({
      items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
      customer: {
        fullName: 'Buyer Zero',
        phone: '01700000001',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Mirpur 10, Dhaka',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(firstBuy.ok).toBe(true);

    // Fire two concurrent orders for the final 1 unit
    const [resA, resB] = await Promise.all([
      orderService.createOrder({
        items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
        customer: {
          fullName: 'Buyer One',
          phone: '01700000002',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Banani',
          streetAddress: 'Road 4, Banani',
        },
        paymentMethod: 'Cash on Delivery',
      }),
      orderService.createOrder({
        items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
        customer: {
          fullName: 'Buyer Two',
          phone: '01700000003',
          deliveryZone: 'Inside Dhaka',
          areaOrDistrict: 'Gulshan',
          streetAddress: 'Road 12, Gulshan',
        },
        paymentMethod: 'Cash on Delivery',
      }),
    ]);

    const successes = [resA, resB].filter((r) => r.ok);
    const failures = [resA, resB].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (!failures[0]?.ok) {
      expect(failures[0]?.status).toBe(409);
    }

    const finalStock =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? -1;
    expect(finalStock).toBe(0);
  });

  it('revalidates cart prices, clamps over-stock quantities, removes unavailable items, and quotes delivery fees', () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // Ordinary Glycolic Toner starts with 2 units; request 5 + an unknown product
    const validation = orderService.validateCart({
      items: [
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 5 },
        { productId: 'prod-missing-999', variantId: 'var-none', quantity: 1 },
      ],
      deliveryZone: 'Outside Dhaka',
      promoCode: 'GLOW10',
    });

    expect(validation.hasAdjustments).toBe(true);
    expect(validation.warnings.length).toBe(2);
    expect(validation.items).toEqual([
      {
        productId: 'prod-ordinary-glycolic',
        variantId: 'var-ord-240ml',
        quantity: 2,
      },
    ]);
    expect(validation.deliveryZone).toBe('Outside Dhaka');
    expect(validation.deliveryFeeBdt).toBe(130);
    expect(validation.totalPayableBdt).toBe(
      validation.subtotalBdt - validation.promoDiscountBdt + validation.deliveryFeeBdt
    );
  });

  it('deduplicates repeated checkout requests with the same idempotencyKey without double-deducting stock', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    const stockBefore =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? 0;

    const payload = {
      items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
      customer: {
        fullName: 'Farhana Yasmin',
        phone: '01788990011',
        deliveryZone: 'Inside Dhaka',
        district: 'Dhaka',
        areaOrUpazila: 'Uttara',
        areaOrDistrict: 'Uttara, Dhaka',
        streetAddress: 'House 12, Sector 4, Uttara',
      },
      paymentMethod: 'Cash on Delivery' as const,
      idempotencyKey: 'idem_checkout_retry_001',
    };

    const first = await orderService.createOrder(payload);
    const retry = await orderService.createOrder(payload);

    expect(first.ok).toBe(true);
    expect(retry.ok).toBe(true);
    if (!first.ok || !retry.ok) return;

    expect(first.deduplicated).toBeFalsy();
    expect(retry.deduplicated).toBe(true);
    expect(retry.order.id).toBe(first.order.id);

    const stockAfter =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? -1;
    expect(stockAfter).toBe(stockBefore - 1);
  });

  it('enforces owner payment visibility/enabled toggles for COD, online gateways, and manual verification', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // Disable COD and enable manual bKash verification
    await repo.transact((draft) => {
      draft.settings.paymentSettings = {
        ...DEFAULT_PAYMENT_SETTINGS,
        methods: {
          ...DEFAULT_PAYMENT_SETTINGS.methods,
          cod: { ...DEFAULT_PAYMENT_SETTINGS.methods.cod, enabled: false, visible: false },
          manualVerification: {
            ...DEFAULT_PAYMENT_SETTINGS.methods.manualVerification,
            enabled: true,
            visible: true,
            bkashEnabled: true,
            nagadEnabled: false,
          },
        },
      };
      return { commit: true, result: undefined };
    });

    const codAttempt = await orderService.createOrder({
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customer: {
        fullName: 'Tasnim Akter',
        phone: '01733445566',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Section 10, Mirpur, Dhaka',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(codAttempt.ok).toBe(false);
    if (!codAttempt.ok) {
      expect(codAttempt.status).toBe(400);
    }

    const manualNagadAttempt = await orderService.createOrder({
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customer: {
        fullName: 'Tasnim Akter',
        phone: '01733445566',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Section 10, Mirpur, Dhaka',
      },
      paymentMethod: 'Nagad',
      paymentFlow: 'manual',
      paymentReference: 'NGD889911',
    });
    expect(manualNagadAttempt.ok).toBe(false);

    const manualBkashOk = await orderService.createOrder({
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customer: {
        fullName: 'Tasnim Akter',
        phone: '01733445566',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Section 10, Mirpur, Dhaka',
      },
      paymentMethod: 'bKash',
      paymentFlow: 'manual',
      paymentReference: 'BKASH889911',
    });
    expect(manualBkashOk.ok).toBe(true);
    if (manualBkashOk.ok) {
      expect(manualBkashOk.order.paymentFlow).toBe('manual');
      expect(manualBkashOk.order.paymentProvider).toBe('manual_bkash');
      expect(manualBkashOk.order.paymentStatus).toBe('Pending Verification');
    }

    // Online SSLCOMMERZ checkout requires no manual TrxID
    const sslOrderOk = await orderService.createOrder({
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customer: {
        fullName: 'Tasnim Akter',
        phone: '01733445566',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Section 10, Mirpur, Dhaka',
      },
      paymentMethod: 'SSLCOMMERZ',
      paymentFlow: 'gateway',
      paymentProvider: 'sslcommerz',
    });
    expect(sslOrderOk.ok).toBe(true);
    if (sslOrderOk.ok) {
      expect(sslOrderOk.order.paymentFlow).toBe('gateway');
      expect(sslOrderOk.order.paymentProvider).toBe('sslcommerz');
      expect(sslOrderOk.order.paymentStatus).toBe('Pending Payment');
    }
  });

  it('tracks independent order & payment lifecycles, customer self-cancellation, and partial/full refunds', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);
    const paymentService = createPaymentService(repo);

    const stockBefore =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? 0;

    // 1. Customer self-cancellation while Pending restores stock
    const cancelCandidate = await orderService.createOrder({
      items: [{ productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 }],
      customer: {
        fullName: 'Mehnaz Karim',
        phone: '01744556677',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Banani',
        streetAddress: 'Road 7, Banani, Dhaka',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(cancelCandidate.ok).toBe(true);
    if (!cancelCandidate.ok) return;

    const wrongPhoneCancel = await orderService.cancelOrderByCustomer(
      cancelCandidate.order.id,
      '01999999999',
      'Wrong number test'
    );
    expect(wrongPhoneCancel.ok).toBe(false);
    if (!wrongPhoneCancel.ok) expect(wrongPhoneCancel.status).toBe(403);

    const selfCancel = await orderService.cancelOrderByCustomer(
      cancelCandidate.order.id,
      '01744556677',
      'Changed my mind before dispatch'
    );
    expect(selfCancel.ok).toBe(true);
    if (selfCancel.ok) {
      expect(selfCancel.order.status).toBe('Cancelled');
      expect(selfCancel.order.paymentStatus).toBe('Cancelled');
      expect(selfCancel.order.cancellationRequest?.status).toBe('Approved');
    }

    const stockAfterCancel =
      repo
        .read()
        .products.find((p) => p.id === 'prod-ordinary-glycolic')
        ?.variants.find((v) => v.id === 'var-ord-240ml')?.stock ?? -1;
    expect(stockAfterCancel).toBe(stockBefore);

    // 2. Lifecycle progression (Processing -> Shipped) blocks customer cancellation & supports refunds
    const paidOrderRes = await orderService.createOrder({
      items: [{ productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 }],
      customer: {
        fullName: 'Zarin Tasnim',
        phone: '01855667788',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Dhanmondi',
        streetAddress: 'Road 27, Dhanmondi',
      },
      paymentMethod: 'SSLCOMMERZ',
      paymentFlow: 'gateway',
      paymentProvider: 'sslcommerz',
    });
    expect(paidOrderRes.ok).toBe(true);
    if (!paidOrderRes.ok) return;

    // Cannot refund unpaid order
    const unpaidRefund = await paymentService.refundOrderPayment({
      orderId: paidOrderRes.order.id,
      amountBdt: 500,
      reason: 'Pre-payment refund attempt',
    });
    expect(unpaidRefund.ok).toBe(false);
    if (!unpaidRefund.ok) expect(unpaidRefund.status).toBe(409);

    // Independent payment status updates
    const authPay = await orderService.updateOrderPaymentStatus(
      paidOrderRes.order.id,
      'Authorized',
      'Gateway authorized'
    );
    expect(authPay.ok).toBe(true);
    const paidPay = await orderService.updateOrderPaymentStatus(
      paidOrderRes.order.id,
      'Paid',
      'Settled via SSLCOMMERZ',
      'SSL-998877'
    );
    expect(paidPay.ok).toBe(true);
    if (paidPay.ok) {
      expect(paidPay.order.paymentStatus).toBe('Paid');
      expect(paidPay.order.paymentReference).toBe('SSL-998877');
    }

    await orderService.updateOrderStatus(paidOrderRes.order.id, 'Processing');
    await orderService.updateOrderStatus(paidOrderRes.order.id, 'Shipped');

    // Customer cannot cancel once Shipped (409)
    const lateCancel = await orderService.cancelOrderByCustomer(
      paidOrderRes.order.id,
      '01855667788',
      'Too late to cancel'
    );
    expect(lateCancel.ok).toBe(false);
    if (!lateCancel.ok) expect(lateCancel.status).toBe(409);

    // Partial refund then remaining full refund
    const partialRefund = await paymentService.refundOrderPayment({
      orderId: paidOrderRes.order.id,
      amountBdt: 500,
      reason: 'Partial goodwill credit',
    });
    expect(partialRefund.ok).toBe(true);
    if (partialRefund.ok) {
      expect(partialRefund.order.paymentStatus).toBe('Partially Refunded');
      expect(partialRefund.order.refundedAmountBdt).toBe(500);
    }

    const overRefund = await paymentService.refundOrderPayment({
      orderId: paidOrderRes.order.id,
      amountBdt: paidOrderRes.order.totalBdt,
      reason: 'Exceeds balance',
    });
    expect(overRefund.ok).toBe(false);
    if (!overRefund.ok) expect(overRefund.status).toBe(409);

    const finalRefund = await paymentService.refundOrderPayment({
      orderId: paidOrderRes.order.id,
      amountBdt: paidOrderRes.order.totalBdt - 500,
      reason: 'Remaining balance returned after courier return',
    });
    expect(finalRefund.ok).toBe(true);
    if (finalRefund.ok) {
      expect(finalRefund.order.paymentStatus).toBe('Refunded');
      expect(finalRefund.order.status).toBe('Refunded');
      expect(finalRefund.order.refundedAmountBdt).toBe(paidOrderRes.order.totalBdt);
    }
  });

  it('enforces coupon schedules, maxDiscountBdt caps, usageLimitTotal, perCustomerLimit, product/category scoping, and restores usage on cancellation', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);
    const nowMs = Date.now();

    await repo.transact((draft) => {
      draft.promos.push(
        {
          code: 'SERUMCAP20',
          description: '20% off serums up to 300 BDT',
          discountType: 'percent',
          discountValue: 20,
          minOrderBdt: 1000,
          maxDiscountBdt: 300,
          startsAt: new Date(nowMs - 3600_000).toISOString(),
          expiresAt: new Date(nowMs + 86400_000).toISOString(),
          usageLimitTotal: 2,
          usageCount: 0,
          perCustomerLimit: 1,
          allowedCategoryIds: ['cat-serum'],
          active: true,
        },
        {
          code: 'EXPIRED50',
          description: 'Expired coupon',
          discountType: 'fixed',
          discountValue: 500,
          minOrderBdt: 500,
          expiresAt: new Date(nowMs - 3600_000).toISOString(),
          active: true,
        }
      );
      return { commit: true, result: undefined };
    });

    // Expired coupon is invalid
    const expiredQuote = orderService.validateCart({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      promoCode: 'EXPIRED50',
    });
    expect(expiredQuote.promoValid).toBe(false);
    expect(expiredQuote.promoDiscountBdt).toBe(0);

    // Non-serum item fails scoped SERUMCAP20
    const wrongCategoryQuote = orderService.validateCart({
      items: [{ productId: 'prod-boj-sunscreen', variantId: 'var-boj-50ml', quantity: 1 }],
      promoCode: 'SERUMCAP20',
    });
    expect(wrongCategoryQuote.promoValid).toBe(false);
    expect(wrongCategoryQuote.promoDiscountBdt).toBe(0);

    // Serum (2150 BDT): 20% = 430 -> capped at maxDiscountBdt = 300
    const capQuote = orderService.validateCart({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      promoCode: 'SERUMCAP20',
      customerPhone: '01711112222',
    });
    expect(capQuote.promoValid).toBe(true);
    expect(capQuote.promoDiscountBdt).toBe(300);

    // First order by Customer A succeeds & increments usageCount to 1
    const firstOrder = await orderService.createOrder({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      customer: {
        fullName: 'Customer One',
        phone: '01711112222',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Banani',
        streetAddress: 'Road 4, Banani',
      },
      paymentMethod: 'Cash on Delivery',
      promoCode: 'SERUMCAP20',
    });
    expect(firstOrder.ok).toBe(true);
    if (!firstOrder.ok) return;
    expect(firstOrder.order.discountBdt).toBe(300);
    expect(repo.read().promos.find((p) => p.code === 'SERUMCAP20')?.usageCount).toBe(1);

    // Second redemption by Customer A is blocked by perCustomerLimit (1)
    const repeatCustomerQuote = orderService.validateCart({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      promoCode: 'SERUMCAP20',
      customerPhone: '01711112222',
    });
    expect(repeatCustomerQuote.promoValid).toBe(false);

    // Customer B uses the 2nd global slot -> usageCount reaches 2 (usageLimitTotal)
    const secondOrder = await orderService.createOrder({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      customer: {
        fullName: 'Customer Two',
        phone: '01833334444',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Gulshan',
        streetAddress: 'Road 9, Gulshan',
      },
      paymentMethod: 'Cash on Delivery',
      promoCode: 'SERUMCAP20',
    });
    expect(secondOrder.ok).toBe(true);
    expect(repo.read().promos.find((p) => p.code === 'SERUMCAP20')?.usageCount).toBe(2);

    // Customer C cannot use coupon once usageLimitTotal is exhausted
    const exhaustedQuote = orderService.validateCart({
      items: [{ productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 }],
      promoCode: 'SERUMCAP20',
      customerPhone: '01955556666',
    });
    expect(exhaustedQuote.promoValid).toBe(false);

    // Cancelling firstOrder decrements usageCount back to 1
    await orderService.updateOrderStatus(firstOrder.order.id, 'Cancelled');
    expect(repo.read().promos.find((p) => p.code === 'SERUMCAP20')?.usageCount).toBe(1);
  });

  it('computes multi-quantity combo bundle savings and deducts exact FEFO inventory', async () => {
    const repo = new MemoryStoreRepository();
    const orderService = createOrderService(repo);

    // Add a combo requiring 2x COSRX Snail Essence (2 * 1750 = 3500) + 1x Ordinary Glycolic (1850) = 5350 regular -> 4500 combo (850 savings)
    await repo.transact((draft) => {
      draft.combos.push({
        id: 'combo-double-glow',
        title: 'Double Glow Barrier Bundle',
        titleBn: 'ডাবল গ্লো বান্ডেল',
        subtitle: '2x COSRX + 1x Glycolic',
        items: [
          { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 2 },
          { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 },
        ],
        bundlePriceBdt: 4500,
        active: true,
      });
      return { commit: true, result: undefined };
    });

    const cosrxBefore =
      repo
        .read()
        .products.find((p) => p.id === 'prod-cosrx-snail-essence')
        ?.variants.find((v) => v.id === 'var-cosrx-100ml')?.stock ?? 0;

    // 1x COSRX is NOT enough to trigger combo (needs 2)
    const partialQuote = orderService.validateCart({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 1 },
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 },
      ],
    });
    expect(partialQuote.comboSavingsBdt).toBe(0);

    // 2x COSRX + 1x Glycolic triggers 850 BDT savings
    const fullQuote = orderService.validateCart({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 2 },
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 },
      ],
    });
    expect(fullQuote.comboSavingsBdt).toBe(850);
    expect(fullQuote.appliedCombos?.map((c) => c.title)).toContain(
      'Double Glow Barrier Bundle'
    );

    const orderRes = await orderService.createOrder({
      items: [
        { productId: 'prod-cosrx-snail-essence', variantId: 'var-cosrx-100ml', quantity: 2 },
        { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 1 },
      ],
      customer: {
        fullName: 'Samia Haque',
        phone: '01712340099',
        deliveryZone: 'Inside Dhaka',
        areaOrDistrict: 'Mirpur',
        streetAddress: 'Sector 2, Mirpur, Dhaka',
      },
      paymentMethod: 'Cash on Delivery',
    });
    expect(orderRes.ok).toBe(true);
    if (!orderRes.ok) return;
    expect(orderRes.order.discountBdt).toBe(850);

    const cosrxAfter =
      repo
        .read()
        .products.find((p) => p.id === 'prod-cosrx-snail-essence')
        ?.variants.find((v) => v.id === 'var-cosrx-100ml')?.stock ?? -1;
    expect(cosrxAfter).toBe(cosrxBefore - 2);
  });

  it('validates combo date windows, allows 2-pack single-SKU combos, and blocks out-of-stock combos', () => {
    const repo = new MemoryStoreRepository();
    const state = repo.read();

    const invalidDateCombo = ComboInputSchema.safeParse({
      id: 'combo-bad-dates',
      title: 'Invalid Date Bundle',
      titleBn: 'ভুল তারিখ',
      subtitle: '2x Serum',
      items: [
        { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 2 },
      ],
      bundlePriceBdt: 3600,
      startsAt: '2026-12-20',
      expiresAt: '2026-12-10',
      active: true,
    });
    expect(invalidDateCombo.success).toBe(false);

    const singleUnitCombo = ComboInputSchema.safeParse({
      id: 'combo-single-unit',
      title: 'Single Unit',
      titleBn: 'একক',
      subtitle: 'Only 1',
      items: [
        { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 1 },
      ],
      bundlePriceBdt: 1900,
      active: true,
    });
    expect(singleUnitCombo.success).toBe(false);

    const twoPackCombo = ComboInputSchema.safeParse({
      id: 'combo-two-pack',
      title: 'Serum Twin Pack',
      titleBn: 'ট্যুইন প্যাক',
      subtitle: '2x Serum',
      items: [
        { productId: 'prod-rose-niacinamide-serum', variantId: 'var-anua-30ml', quantity: 2 },
      ],
      bundlePriceBdt: 3600,
      startsAt: '2026-01-01',
      expiresAt: '2026-12-31',
      active: true,
    });
    expect(twoPackCombo.success).toBe(true);

    // Underlying product only has 2 in stock (Ordinary Glycolic); combo needing 3 must fail
    const shortCombo = buildComboCartAdditions(
      {
        id: 'combo-oversubscribed',
        title: 'Triple Glycolic',
        titleBn: 'ট্রিপল গ্লাইকোলিক',
        subtitle: '3x Toner',
        items: [
          { productId: 'prod-ordinary-glycolic', variantId: 'var-ord-240ml', quantity: 3 },
        ],
        bundlePriceBdt: 4800,
        active: true,
      },
      state.products
    );
    expect(shortCombo.ok).toBe(false);
  });

  it('resolves stock and variant for single-SKU wishlist products and checks category coupon caps', () => {
    const singleSkuProduct = {
      id: 'prod-single-balm',
      slug: 'single-balm',
      name: 'Barrier Cleansing Balm',
      nameBn: 'ক্লিনজিং বাম',
      brand: 'Beauty of Joseon',
      category: 'Cleansers',
      categoryId: 'cat-cleansers',
      priceRangeLabel: '৳1,450',
      regularPriceBdt: 1450,
      shortSummary: 'Gentle oil-to-milk cleanser.',
      description: 'Melts SPF effortlessly.',
      benefits: ['Removes SPF'],
      ingredients: ['Rice Bran'],
      keyIngredients: ['Rice Bran Extract'],
      howToUse: 'Massage onto dry skin.',
      originCountry: 'South Korea',
      skinTypes: ['All Skin' as const],
      concerns: ['Sensitive' as const],
      badge: 'New' as const,
      featured: false,
      active: true,
      hasVariants: false,
      stock: 4,
      variants: [],
      imageUrl: 'https://example.com/balm.jpg',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    expect(getTotalProductStock(singleSkuProduct)).toBe(4);
    const resolved = getProductVariantOrDefault(singleSkuProduct);
    expect(resolved?.variant.id).toBe('default');
    expect(resolved?.variant.stock).toBe(4);

    const promoResult = evaluatePromoCode({
      rawCode: 'CLEAN25',
      promos: [
        {
          code: 'CLEAN25',
          description: '25% off cleansers up to 250 BDT',
          discountType: 'percent',
          discountValue: 25,
          minOrderBdt: 1000,
          maxDiscountBdt: 250,
          allowedCategoryIds: ['cat-cleansers'],
          active: true,
        },
      ],
      lines: [
        { productId: 'prod-single-balm', categoryId: 'cat-cleansers', lineTotalBdt: 1450 },
        { productId: 'prod-serum', categoryId: 'cat-serums', lineTotalBdt: 2000 },
      ],
      subtotalAfterComboBdt: 3100,
    });
    expect(promoResult.valid).toBe(true);
    expect(promoResult.discountBdt).toBe(250);
  });
});


