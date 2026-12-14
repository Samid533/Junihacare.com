import express, { type NextFunction, type Request, type Response } from 'express';
import type { AdminPermissionKey, AuditCategory } from '../types/store.ts';
import { hasAdminPermission } from '../utils/rbacHelpers.ts';
import {
  FileStoreRepository,
  type IServerStoreRepository,
} from './repositories/storeRepository.ts';
import { appendAuditLogInState, queryAuditLogs } from './services/auditService.ts';
import { createAuthService } from './services/authService.ts';
import { createCatalogService } from './services/catalogService.ts';
import { createInventoryService } from './services/inventoryService.ts';
import { createOrderService, sanitizeOrderForCustomer } from './services/orderService.ts';
import { createPaymentService } from './services/paymentService.ts';
import { mediaStorageAdapter } from './services/storageService.ts';
import {
  AdminAuthSchema,
  AdminUserUpsertSchema,
  BangladeshPhoneSchema,
  BrandAssignProductsSchema,
  BrandInputSchema,
  BrandResolveRemovalSchema,
  CancelOrderRequestSchema,
  CartMergeSchema,
  CartSaveSchema,
  CartValidateSchema,
  CategoryAssignProductsSchema,
  CategoryInputSchema,
  CategoryResolveRemovalSchema,
  ComboInputSchema,
  ContactInquirySchema,
  CreateOrderInputSchema,
  CustomerAccountStatusSchema,
  CustomerPasswordResetConfirmSchema,
  CustomerPasswordResetRequestSchema,
  CustomerProfileUpdateSchema,
  CustomerRegisterSchema,
  CustomerSignInSchema,
  GuestOrderTrackSchema,
  GuestSessionIdSchema,
  InitiatePaymentSchema,
  MediaPresignSchema,
  OrderInternalNoteSchema,
  ProcessOrderReturnSchema,
  ProductInputSchema,
  ProductReviewInputSchema,
  PromoInputSchema,
  PurchaseEntryInputSchema,
  RefundOrderSchema,
  ReviewModerationSchema,
  RolePermissionsUpdateSchema,
  SandboxAuthorizeSchema,
  SavedCustomerAddressInputSchema,
  SettingsUpdateSchema,
  SkinConcernInputSchema,
  SkinTypeInputSchema,
  StockAdjustmentInputSchema,
  TaxonomyAssignProductsSchema,
  UpdateOrderStatusSchema,
  UpdatePaymentStatusSchema,
  UpdateThresholdInputSchema,
  VerifyPaymentSchema,
} from './validation/schemas.ts';

export function createApiApp(repo: IServerStoreRepository = new FileStoreRepository()) {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const authService = createAuthService(repo);
  const catalogService = createCatalogService(repo);
  const inventoryService = createInventoryService(repo);
  const orderService = createOrderService(repo);
  const paymentService = createPaymentService(repo);

  const requireAnyPermission = (permissions: AdminPermissionKey[]) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const actor = authService.getActor(req);
      if (!permissions.some((p) => hasAdminPermission(actor.permissions, p))) {
        res.status(403).json({
          error: `Forbidden: Your role (${actor.role}) lacks permission for this module.`,
        });
        return;
      }
      next();
    };
  };

  const recordAdminAudit = (
    req: Request,
    input: {
      category: AuditCategory;
      action: string;
      entityType: string;
      entityId?: string;
      summary: string;
    }
  ) => {
    const actor = authService.getActor(req);
    const state = repo.read();
    const nextState = { ...state };
    appendAuditLogInState(nextState, {
      actorId: actor.id,
      actorName: actor.name,
      actorEmail: actor.email,
      actorRole: actor.role,
      ...input,
    });
    repo.write(nextState);
  };

  const v1 = express.Router();

  v1.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'juniha-care-monolith', apiVersion: 'v1' });
  });

  // Public Storefront Endpoints (for web + future mobile clients)
  v1.get('/catalog', (_req: Request, res: Response) => {
    res.json(catalogService.getPublicStorefront());
  });

  v1.post('/products/:id/reviews', (req: Request, res: Response) => {
    const parsed = ProductReviewInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid review details.',
      });
      return;
    }
    let verifiedCustomerId: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const verified = authService.verifyCustomerToken(token);
      if (verified) {
        verifiedCustomerId = verified.customerId;
      }
    }
    const result = catalogService.submitProductReview(
      String(req.params.id ?? ''),
      { ...parsed.data, customerId: verifiedCustomerId ?? parsed.data.customerId },
      req.ip || 'public'
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ review: result.review });
  });

  v1.post('/orders/track', (req: Request, res: Response) => {
    const parsed = GuestOrderTrackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Order ID and verified mobile number are required.',
      });
      return;
    }
    const result = orderService.trackOrderVerified(parsed.data.orderId, parsed.data.phone);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ order: result.order });
  });

  v1.get('/orders/track/:query', (req: Request, res: Response) => {
    const query = String(req.params.query ?? '').trim();
    if (!query) {
      res.status(400).json({ error: 'Order ID is required.' });
      return;
    }
    if (/^(\+?8801|01)[3-9]\d{8}$/.test(query.replace(/[\s\-()]/g, ''))) {
      res.status(400).json({
        error: 'Phone-only lookup is disabled for privacy. Please enter both your Order ID and mobile number.',
      });
      return;
    }
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    let verifiedPhone: string | undefined;
    if (rawPhone) {
      const phoneCheck = BangladeshPhoneSchema.safeParse(rawPhone);
      if (!phoneCheck.success) {
        res.status(400).json({ error: 'Enter a valid Bangladesh mobile number.' });
        return;
      }
      verifiedPhone = phoneCheck.data;
    }

    const result = orderService.trackOrder(query, verifiedPhone);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (result.verified) {
      res.json({ order: result.order, requiresPhoneVerification: false });
      return;
    }
    res.json({ order: result.orderSummary, requiresPhoneVerification: true });
  });

  v1.post('/orders/:id/cancel-request', async (req: Request, res: Response) => {
    const parsed = CancelOrderRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Phone verification and cancellation reason are required.',
      });
      return;
    }
    try {
      const result = await orderService.cancelOrderByCustomer(
        String(req.params.id ?? ''),
        parsed.data.phone,
        parsed.data.reason
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ order: result.order });
    } catch {
      res.status(500).json({ error: 'Unable to cancel order right now.' });
    }
  });

  v1.post('/cart/validate', (req: Request, res: Response) => {
    const parsed = CartValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid bag payload.',
      });
      return;
    }
    const validation = orderService.validateCart(parsed.data);
    res.json({ validation });
  });

  v1.get('/cart', (req: Request, res: Response) => {
    const guestSessionIdRaw =
      typeof req.query.guestSessionId === 'string' ? req.query.guestSessionId.trim() : undefined;
    const customerId =
      typeof req.query.customerId === 'string' ? req.query.customerId.trim() : undefined;
    const customerPhoneRaw =
      typeof req.query.customerPhone === 'string' ? req.query.customerPhone.trim() : undefined;
    const promoCode =
      typeof req.query.promoCode === 'string' ? req.query.promoCode.trim() : undefined;
    const deliveryZone =
      typeof req.query.deliveryZone === 'string' ? req.query.deliveryZone.trim() : undefined;

    if (guestSessionIdRaw) {
      const guestParsed = GuestSessionIdSchema.safeParse(guestSessionIdRaw);
      if (!guestParsed.success) {
        res.status(400).json({ error: 'Invalid guest cart session token.' });
        return;
      }
    }

    if (customerId && !customerPhoneRaw) {
      res.status(400).json({ error: 'Customer phone verification is required.' });
      return;
    }

    const result = orderService.getCartSession({
      customerId,
      customerPhone: customerPhoneRaw,
      guestSessionId: guestSessionIdRaw,
      promoCode,
      deliveryZone,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ validation: result.validation });
  });

  v1.put('/cart', async (req: Request, res: Response) => {
    const parsed = CartSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid cart update payload.',
      });
      return;
    }
    if (!parsed.data.guestSessionId && (!parsed.data.customerId || !parsed.data.customerPhone)) {
      res.status(400).json({
        error: 'Provide a guest session ID or verified customer credentials to save your bag.',
      });
      return;
    }
    try {
      const result = await orderService.saveCartSession(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ validation: result.validation });
    } catch {
      res.status(500).json({ error: 'Unable to save bag right now.' });
    }
  });

  v1.post('/cart/merge', async (req: Request, res: Response) => {
    const parsed = CartMergeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid cart merge payload.',
      });
      return;
    }
    try {
      const result = await orderService.mergeGuestCartToCustomer(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ validation: result.validation });
    } catch {
      res.status(500).json({ error: 'Unable to merge bags right now.' });
    }
  });

  v1.post('/orders', async (req: Request, res: Response) => {
    const parsed = CreateOrderInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid checkout details.',
      });
      return;
    }

    const headerKey = req.header('idempotency-key');
    const idempotencyKey = (headerKey ?? parsed.data.idempotencyKey)?.trim() || undefined;
    const derivedAreaOrDistrict =
      parsed.data.customer.areaOrDistrict?.trim() ||
      parsed.data.customer.areaOrUpazila?.trim() ||
      parsed.data.customer.district?.trim() ||
      '';

    try {
      const result = await orderService.createOrder({
        items: parsed.data.items,
        customer: {
          ...parsed.data.customer,
          areaOrDistrict: derivedAreaOrDistrict,
          email: parsed.data.customer.email || undefined,
        },
        customerId: parsed.data.customerId,
        guestSessionId: parsed.data.guestSessionId,
        idempotencyKey,
        saveAddress: parsed.data.saveAddress,
        addressLabel: parsed.data.addressLabel,
        paymentMethod: parsed.data.paymentMethod,
        paymentFlow: parsed.data.paymentFlow,
        paymentProvider: parsed.data.paymentProvider,
        paymentReference: parsed.data.paymentReference,
        promoCode: parsed.data.promoCode,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(result.deduplicated ? 200 : 201).json({
        order: result.order,
        deduplicated: Boolean(result.deduplicated),
      });
    } catch {
      res.status(500).json({ error: 'Unable to process order right now. Please try again.' });
    }
  });

  // Payment Gateway Routes (Server-to-server initiation, verification & IPN webhooks)
  v1.post('/payments/initiate', async (req: Request, res: Response) => {
    const parsed = InitiatePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment initiation request.' });
      return;
    }
    const host = req.get('host');
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const derivedOrigin = originHeader || (host ? `${req.protocol}://${host}` : undefined);
    try {
      const result = await paymentService.initiateGatewayPayment({
        orderId: parsed.data.orderId,
        provider: parsed.data.provider,
        originUrl: derivedOrigin,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Unable to start payment session right now.' });
    }
  });

  v1.post('/payments/sandbox/authorize', async (req: Request, res: Response) => {
    const parsed = SandboxAuthorizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid sandbox payment confirmation.' });
      return;
    }
    try {
      const result = await paymentService.authorizeSandboxGatewayPayment(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        order: sanitizeOrderForCustomer(result.order),
        transaction: result.transaction,
        idempotentReplay: result.idempotentReplay,
      });
    } catch {
      res.status(500).json({ error: 'Unable to complete sandbox payment.' });
    }
  });

  v1.post('/payments/verify', async (req: Request, res: Response) => {
    const parsed = VerifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment verification payload.' });
      return;
    }
    try {
      const result = await paymentService.verifyGatewayPayment(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        order: sanitizeOrderForCustomer(result.order),
        transaction: result.transaction,
        idempotentReplay: result.idempotentReplay,
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify payment right now.' });
    }
  });

  v1.post('/payments/:provider/ipn', async (req: Request, res: Response) => {
    const provider = String(req.params.provider ?? '').toLowerCase();
    if (provider !== 'sslcommerz' && provider !== 'bkash' && provider !== 'nagad') {
      res.status(404).json({ error: 'Unknown payment provider.' });
      return;
    }
    try {
      const normalizedHeaders: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        normalizedHeaders[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
      }
      const payload =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await paymentService.handleProviderWebhook(provider, payload, normalizedHeaders);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        orderId: result.order.id,
        paymentStatus: result.order.paymentStatus,
        idempotentReplay: result.idempotentReplay,
      });
    } catch {
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  const handleGatewayCallbackRedirect = async (req: Request, res: Response) => {
    const provider = String(req.params.provider ?? '').toLowerCase();
    if (provider !== 'sslcommerz' && provider !== 'bkash' && provider !== 'nagad') {
      res.status(404).json({ error: 'Unknown payment provider.' });
      return;
    }
    const merged: Record<string, unknown> = {
      ...(req.query as Record<string, unknown>),
      ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
    };
    const orderId = String(
      merged.tran_id ?? merged.orderId ?? merged.merchantInvoiceNumber ?? ''
    ).trim();
    const valId = typeof merged.val_id === 'string' ? merged.val_id : undefined;
    const paymentId =
      typeof merged.paymentID === 'string'
        ? merged.paymentID
        : typeof merged.payment_ref_id === 'string'
        ? merged.payment_ref_id
        : undefined;
    const outcome =
      typeof merged.outcome === 'string'
        ? merged.outcome
        : typeof merged.status === 'string'
        ? merged.status
        : undefined;

    if (orderId) {
      await paymentService
        .verifyGatewayPayment({
          orderId,
          provider,
          valId,
          paymentId,
          reportedOutcome:
            outcome && ['fail', 'failed', 'cancel', 'cancelled'].includes(outcome.toLowerCase())
              ? outcome
              : undefined,
        })
        .catch(() => null);
    }

    const redirectOrder = orderId.replace(/[^A-Za-z0-9_-]/g, '');
    res.redirect(
      302,
      redirectOrder
        ? `/?track_order=${encodeURIComponent(redirectOrder)}&payment_provider=${encodeURIComponent(provider)}`
        : '/'
    );
  };

  v1.get('/payments/:provider/callback', handleGatewayCallbackRedirect);
  v1.post('/payments/:provider/callback', handleGatewayCallbackRedirect);

  v1.post('/customers/signin', (req: Request, res: Response) => {
    const parsed = CustomerSignInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid mobile number.' });
      return;
    }
    const result = catalogService.signInCustomer(parsed.data.phone, parsed.data.password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const token = authService.issueCustomerToken(result.customer.id);
    res.json({
      customer: result.customer,
      orders: catalogService.getOrdersForCustomer(result.customer),
      token,
    });
  });

  v1.post('/customers/register', (req: Request, res: Response) => {
    const parsed = CustomerRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account fields.' });
      return;
    }
    const result = catalogService.registerCustomer({
      ...parsed.data,
      email: parsed.data.email || undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const token = authService.issueCustomerToken(result.customer.id);
    res.status(201).json({
      customer: result.customer,
      orders: catalogService.getOrdersForCustomer(result.customer),
      token,
    });
  });

  v1.patch('/customers/:id', (req: Request, res: Response) => {
    const targetId = String(req.params.id ?? '');
    const parsed = CustomerProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile fields.' });
      return;
    }
    const authHeader = req.headers.authorization;
    let verifiedByToken = false;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const verified = authService.verifyCustomerToken(token);
      if (!verified || verified.customerId !== targetId) {
        res.status(403).json({ error: 'Customer session verification failed.' });
        return;
      }
      verifiedByToken = true;
    } else if (!parsed.data.customerPhone) {
      res.status(401).json({ error: 'Customer verification is required to update profile.' });
      return;
    }

    const result = catalogService.updateCustomerProfile(targetId, {
      ...parsed.data,
      customerPhone: verifiedByToken ? undefined : parsed.data.customerPhone,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ customer: result.customer });
  });

  v1.post('/customers/password-reset/request', (req: Request, res: Response) => {
    const parsed = CustomerPasswordResetRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Valid mobile number required.' });
      return;
    }
    const result = catalogService.requestCustomerPasswordReset(parsed.data.phone);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      message: result.message,
      resetCodePreview: result.resetCodePreview,
    });
  });

  v1.post('/customers/password-reset/confirm', (req: Request, res: Response) => {
    const parsed = CustomerPasswordResetConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid reset verification details.' });
      return;
    }
    const result = catalogService.confirmCustomerPasswordReset(
      parsed.data.phone,
      parsed.data.code,
      parsed.data.newPassword
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const token = authService.issueCustomerToken(result.customer.id);
    res.json({
      ok: true,
      customer: result.customer,
      orders: catalogService.getOrdersForCustomer(result.customer),
      token,
    });
  });

  v1.post('/customers/:id/addresses', (req: Request, res: Response) => {
    const parsed = SavedCustomerAddressInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid address details.',
      });
      return;
    }
    const result = catalogService.upsertCustomerAddress(
      String(req.params.id ?? ''),
      parsed.data.customerPhone,
      parsed.data.address
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ customer: result.customer });
  });

  v1.delete('/customers/:id/addresses/:addressId', (req: Request, res: Response) => {
    const phoneRaw =
      typeof req.query.customerPhone === 'string'
        ? req.query.customerPhone
        : typeof req.body?.customerPhone === 'string'
        ? req.body.customerPhone
        : '';
    const phoneParsed = BangladeshPhoneSchema.safeParse(phoneRaw);
    if (!phoneParsed.success) {
      res.status(400).json({ error: 'Valid customer phone verification is required.' });
      return;
    }
    const result = catalogService.deleteCustomerAddress(
      String(req.params.id ?? ''),
      phoneParsed.data,
      String(req.params.addressId ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ customer: result.customer });
  });

  v1.post('/contact', (req: Request, res: Response) => {
    const parsed = ContactInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inquiry fields.' });
      return;
    }
    const referenceId = `INQ-${String(Date.now()).slice(-5)}`;
    res.status(201).json({
      ok: true,
      referenceId,
      receivedAt: new Date().toISOString(),
      topic: parsed.data.topic,
    });
  });

  // Admin Auth Endpoints
  v1.get('/admin/status', (_req: Request, res: Response) => {
    res.json(authService.getAdminStatus());
  });

  v1.post('/admin/bootstrap', (req: Request, res: Response) => {
    const parsed = AdminAuthSchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.passcode) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message ?? 'Invalid passcode.' });
      return;
    }
    const result = authService.bootstrapAdminPassword(parsed.data.passcode);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.status(201).json({
      token: result.token,
      user: result.user,
      permissions: result.permissions,
    });
  });

  v1.post('/admin/login', (req: Request, res: Response) => {
    const parsed = AdminAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
      return;
    }
    const clientKey = req.ip || 'local';
    const result =
      parsed.data.email && parsed.data.password
        ? authService.loginAdminWithEmail(parsed.data.email, parsed.data.password, clientKey)
        : authService.loginAdmin(parsed.data.passcode ?? '', clientKey);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      token: result.token,
      user: result.user,
      permissions: result.permissions,
    });
  });

  v1.get('/admin/me', authService.requireAdminAuth, (req: Request, res: Response) => {
    const actor = authService.getActor(req);
    res.json({
      user: {
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        active: true,
        createdAt: '',
      },
      permissions: actor.permissions,
    });
  });

  // Admin Protected Endpoints (Require Bearer Token + Role Permissions)
  v1.get('/admin/store', authService.requireAdminAuth, (req: Request, res: Response) => {
    const actor = authService.getActor(req);
    res.json(catalogService.getAdminStorefront(actor));
  });

  v1.get(
    '/admin/reports',
    authService.requireAdminAuth,
    requireAnyPermission(['reports.view', 'dashboard.view']),
    (req: Request, res: Response) => {
      const actor = authService.getActor(req);
      const includeProfit = hasAdminPermission(actor.permissions, 'reports.profit');
      res.json(orderService.buildSalesReports(includeProfit));
    }
  );

  v1.get(
    '/admin/inventory',
    authService.requireAdminAuth,
    requireAnyPermission(['inventory.manage', 'dashboard.view', 'reports.view']),
    (_req: Request, res: Response) => {
      res.json(inventoryService.getInventoryDashboard());
    }
  );

  v1.post(
    '/admin/inventory/purchases',
    authService.requireAdminAuth,
    authService.requirePermission('inventory.manage'),
    async (req: Request, res: Response) => {
      const parsed = PurchaseEntryInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid purchase entry details.',
        });
        return;
      }
      try {
        const result = await inventoryService.recordPurchaseEntry(parsed.data);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        recordAdminAudit(req, {
          category: 'inventory',
          action: 'PURCHASE_STOCK_RECEIVED',
          entityType: 'inventory_batch',
          entityId: result.batch.id,
          summary: `Recorded purchase +${result.entry.quantity} units in batch ${result.batch.batchNumber}.`,
        });
        res.status(201).json({
          entry: result.entry,
          batch: result.batch,
          movement: result.movement,
          skuStock: result.skuStock,
        });
      } catch {
        res.status(500).json({ error: 'Failed to record purchase entry.' });
      }
    }
  );

  v1.post(
    '/admin/inventory/adjustments',
    authService.requireAdminAuth,
    authService.requirePermission('inventory.manage'),
    async (req: Request, res: Response) => {
      const parsed = StockAdjustmentInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid stock adjustment details.',
        });
        return;
      }
      try {
        const result = await inventoryService.adjustStock(parsed.data);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        recordAdminAudit(req, {
          category: 'inventory',
          action: 'STOCK_ADJUSTED',
          entityType: 'product_sku',
          entityId: `${parsed.data.productId}:${parsed.data.variantId}`,
          summary: `Adjusted SKU stock by ${parsed.data.delta > 0 ? `+${parsed.data.delta}` : parsed.data.delta} (${parsed.data.reason}).`,
        });
        res.status(201).json({
          movement: result.movement,
          skuStock: result.skuStock,
        });
      } catch {
        res.status(500).json({ error: 'Failed to apply stock adjustment.' });
      }
    }
  );

  v1.patch(
    '/admin/inventory/threshold',
    authService.requireAdminAuth,
    authService.requirePermission('inventory.manage'),
    async (req: Request, res: Response) => {
      const parsed = UpdateThresholdInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid threshold update.',
        });
        return;
      }
      try {
        const result = await inventoryService.updateLowStockThreshold(parsed.data);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        recordAdminAudit(req, {
          category: 'inventory',
          action: 'LOW_STOCK_THRESHOLD_UPDATED',
          entityType: 'inventory_threshold',
          summary: `Updated ${parsed.data.scope} low-stock threshold to ${parsed.data.threshold}.`,
        });
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Failed to update low-stock threshold.' });
      }
    }
  );

  v1.put(
    '/admin/products',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = ProductInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product payload.' });
        return;
      }
      const result = catalogService.upsertProduct(
        parsed.data as Parameters<typeof catalogService.upsertProduct>[0]
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'PRODUCT_SAVED',
        entityType: 'product',
        entityId: result.product.id,
        summary: `Saved product "${result.product.name}" (SKU ${result.product.sku ?? result.product.id}).`,
      });
      res.json({ product: result.product });
    }
  );

  v1.delete(
    '/admin/products/:id',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const ok = catalogService.deleteProduct(id);
      if (ok) {
        recordAdminAudit(req, {
          category: 'catalog',
          action: 'PRODUCT_DELETED',
          entityType: 'product',
          entityId: id,
          summary: `Deleted product ${id}.`,
        });
      }
      res.status(ok ? 200 : 404).json({ ok });
    }
  );

  v1.put(
    '/admin/categories',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = CategoryInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category.' });
        return;
      }
      const result = catalogService.upsertCategory(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'CATEGORY_SAVED',
        entityType: 'category',
        entityId: result.category.id,
        summary: `Saved category "${result.category.name}".`,
      });
      res.json({ category: result.category, products: result.updatedProducts });
    }
  );

  v1.get(
    '/admin/categories/:id/references',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const refs = catalogService.getCategoryReferences(String(req.params.id ?? ''));
      if (!refs) {
        res.status(404).json({ error: 'Category not found.' });
        return;
      }
      res.json({ references: refs });
    }
  );

  v1.put(
    '/admin/categories/:id/products',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = CategoryAssignProductsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product selection.' });
        return;
      }
      const id = String(req.params.id ?? '');
      const result = catalogService.assignProductsToCategory(id, parsed.data.productIds);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'CATEGORY_PRODUCTS_ASSIGNED',
        entityType: 'category',
        entityId: id,
        summary: `Updated product assignments (${parsed.data.productIds.length} products) for category ${id}.`,
      });
      res.json({ products: result.products });
    }
  );

  v1.post(
    '/admin/categories/:id/resolve',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = CategoryResolveRemovalSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid resolution payload.' });
        return;
      }
      const id = String(req.params.id ?? '');
      const result = catalogService.resolveCategoryRemoval(
        id,
        parsed.data.mode,
        parsed.data.targetCategoryId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'CATEGORY_REMOVAL_RESOLVED',
        entityType: 'category',
        entityId: id,
        summary: `Resolved category ${id} via ${result.resolvedAction}.`,
      });
      res.json({
        ok: true,
        resolvedAction: result.resolvedAction,
        categories: result.categories,
        products: result.products,
      });
    }
  );

  v1.delete(
    '/admin/categories/:id',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const result = catalogService.deleteCategory(id);
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          references: result.references,
        });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'CATEGORY_DELETED',
        entityType: 'category',
        entityId: id,
        summary: `Deleted category ${id}.`,
      });
      res.json({ ok: true });
    }
  );

  v1.put(
    '/admin/brands',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = BrandInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid brand.' });
        return;
      }
      const result = catalogService.upsertBrand(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'BRAND_SAVED',
        entityType: 'brand',
        entityId: result.brand.id,
        summary: `Saved brand "${result.brand.name}".`,
      });
      res.json({ brand: result.brand, products: result.updatedProducts });
    }
  );

  v1.get(
    '/admin/brands/:id/references',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const refs = catalogService.getBrandReferences(String(req.params.id ?? ''));
      if (!refs) {
        res.status(404).json({ error: 'Brand not found.' });
        return;
      }
      res.json({ references: refs });
    }
  );

  v1.put(
    '/admin/brands/:id/products',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = BrandAssignProductsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product selection.' });
        return;
      }
      const id = String(req.params.id ?? '');
      const result = catalogService.assignProductsToBrand(id, parsed.data.productIds);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'BRAND_PRODUCTS_ASSIGNED',
        entityType: 'brand',
        entityId: id,
        summary: `Assigned ${parsed.data.productIds.length} products to brand ${id}.`,
      });
      res.json({ products: result.products });
    }
  );

  v1.post(
    '/admin/brands/:id/resolve',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = BrandResolveRemovalSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid resolution payload.' });
        return;
      }
      const id = String(req.params.id ?? '');
      const result = catalogService.resolveBrandRemoval(
        id,
        parsed.data.mode,
        parsed.data.targetBrandId
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'BRAND_REMOVAL_RESOLVED',
        entityType: 'brand',
        entityId: id,
        summary: `Resolved brand ${id} via ${result.resolvedAction}.`,
      });
      res.json({
        ok: true,
        resolvedAction: result.resolvedAction,
        brands: result.brands,
        products: result.products,
      });
    }
  );

  v1.delete(
    '/admin/brands/:id',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '');
      const result = catalogService.deleteBrand(id);
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          references: result.references,
        });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'BRAND_DELETED',
        entityType: 'brand',
        entityId: id,
        summary: `Deleted brand ${id}.`,
      });
      res.json({ ok: true });
    }
  );

  v1.put(
    '/admin/skin-types',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = SkinTypeInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid skin type.' });
        return;
      }
      const result = catalogService.upsertSkinType(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'SKIN_TYPE_SAVED',
        entityType: 'skin_type',
        entityId: result.skinType.id,
        summary: `Saved skin type "${result.skinType.name}".`,
      });
      res.json({ skinType: result.skinType, products: result.updatedProducts });
    }
  );

  v1.put(
    '/admin/skin-types/:id/products',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = TaxonomyAssignProductsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product selection.' });
        return;
      }
      const result = catalogService.assignProductsToSkinType(
        String(req.params.id ?? ''),
        parsed.data.productIds
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ products: result.products });
    }
  );

  v1.delete(
    '/admin/skin-types/:id',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const result = catalogService.deleteSkinType(String(req.params.id ?? ''));
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          productCount: result.productCount,
        });
        return;
      }
      res.json({ ok: true });
    }
  );

  v1.put(
    '/admin/skin-concerns',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = SkinConcernInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid skin concern.' });
        return;
      }
      const result = catalogService.upsertSkinConcern(parsed.data);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      recordAdminAudit(req, {
        category: 'catalog',
        action: 'SKIN_CONCERN_SAVED',
        entityType: 'skin_concern',
        entityId: result.skinConcern.id,
        summary: `Saved skin concern "${result.skinConcern.name}".`,
      });
      res.json({ skinConcern: result.skinConcern, products: result.updatedProducts });
    }
  );

  v1.put(
    '/admin/skin-concerns/:id/products',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const parsed = TaxonomyAssignProductsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product selection.' });
        return;
      }
      const result = catalogService.assignProductsToSkinConcern(
        String(req.params.id ?? ''),
        parsed.data.productIds
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ products: result.products });
    }
  );

  v1.delete(
    '/admin/skin-concerns/:id',
    authService.requireAdminAuth,
    authService.requirePermission('catalog.manage'),
    (req: Request, res: Response) => {
      const result = catalogService.deleteSkinConcern(String(req.params.id ?? ''));
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          productCount: result.productCount,
        });
        return;
      }
      res.json({ ok: true });
    }
  );

  v1.put(
    '/admin/combos',
    authService.requireAdminAuth,
    authService.requirePermission('promotions.manage'),
    (req: Request, res: Response) => {
      const parsed = ComboInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid combo offer.' });
        return;
      }
      res.json({ combo: catalogService.upsertCombo(parsed.data, authService.getActor(req)) });
    }
  );

  v1.delete(
    '/admin/combos/:id',
    authService.requireAdminAuth,
    authService.requirePermission('promotions.manage'),
    (req: Request, res: Response) => {
      const ok = catalogService.deleteCombo(String(req.params.id ?? ''), authService.getActor(req));
      res.status(ok ? 200 : 404).json({ ok });
    }
  );

  v1.put(
    '/admin/promos',
    authService.requireAdminAuth,
    authService.requirePermission('promotions.manage'),
    (req: Request, res: Response) => {
      const parsed = PromoInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid promo.' });
        return;
      }
      res.json({ promo: catalogService.upsertPromo(parsed.data, authService.getActor(req)) });
    }
  );

  v1.delete(
    '/admin/promos/:code',
    authService.requireAdminAuth,
    authService.requirePermission('promotions.manage'),
    (req: Request, res: Response) => {
      const ok = catalogService.deletePromo(String(req.params.code ?? ''), authService.getActor(req));
      res.status(ok ? 200 : 404).json({ ok });
    }
  );

  v1.patch(
    '/admin/orders/:id/status',
    authService.requireAdminAuth,
    authService.requirePermission('orders.manage'),
    async (req: Request, res: Response) => {
      const parsed = UpdateOrderStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status.' });
        return;
      }
      try {
        const result = await orderService.updateOrderStatus(
          String(req.params.id ?? ''),
          parsed.data.status,
          parsed.data.note,
          authService.getActor(req)
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ order: result.order });
      } catch {
        res.status(500).json({ error: 'Failed to update order status.' });
      }
    }
  );

  v1.patch(
    '/admin/orders/:id/payment-status',
    authService.requireAdminAuth,
    authService.requirePermission('orders.manage'),
    async (req: Request, res: Response) => {
      const parsed = UpdatePaymentStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment status.' });
        return;
      }
      try {
        const result = await orderService.updateOrderPaymentStatus(
          String(req.params.id ?? ''),
          parsed.data.paymentStatus,
          parsed.data.note,
          parsed.data.paymentReference,
          authService.getActor(req)
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ order: result.order });
      } catch {
        res.status(500).json({ error: 'Failed to update payment status.' });
      }
    }
  );

  v1.post(
    '/admin/orders/:id/notes',
    authService.requireAdminAuth,
    authService.requirePermission('orders.manage'),
    async (req: Request, res: Response) => {
      const parsed = OrderInternalNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid internal note.' });
        return;
      }
      try {
        const result = await orderService.addOrderInternalNote(
          String(req.params.id ?? ''),
          parsed.data.note,
          authService.getActor(req)
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.status(201).json({ order: result.order, internalNote: result.internalNote });
      } catch {
        res.status(500).json({ error: 'Failed to save internal note.' });
      }
    }
  );

  v1.post(
    '/admin/orders/:id/refunds',
    authService.requireAdminAuth,
    authService.requirePermission('orders.manage'),
    async (req: Request, res: Response) => {
      const parsed = RefundOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid refund request.' });
        return;
      }
      try {
        const orderId = String(req.params.id ?? '');
        const result = await paymentService.refundOrderPayment({
          orderId,
          amountBdt: parsed.data.amountBdt,
          reason: parsed.data.reason,
          method: parsed.data.method,
          refundTrxId: parsed.data.refundTrxId,
          markOrderRefunded: parsed.data.markOrderRefunded,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        recordAdminAudit(req, {
          category: 'orders',
          action: 'ORDER_REFUND_PROCESSED',
          entityType: 'order',
          entityId: orderId,
          summary: `Processed refund ৳${parsed.data.amountBdt} on order ${orderId} (${parsed.data.reason}).`,
        });
        res.status(201).json({ order: result.order, refund: result.refund });
      } catch {
        res.status(500).json({ error: 'Failed to process refund.' });
      }
    }
  );

  v1.get(
    '/admin/payments/config',
    authService.requireAdminAuth,
    requireAnyPermission(['settings.manage', 'orders.manage']),
    (_req: Request, res: Response) => {
      res.json({ readiness: paymentService.getGatewayReadiness() });
    }
  );

  v1.post(
    '/admin/orders/:id/returns',
    authService.requireAdminAuth,
    authService.requirePermission('orders.manage'),
    async (req: Request, res: Response) => {
      const parsed = ProcessOrderReturnSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid return request.' });
        return;
      }
      try {
        const orderId = String(req.params.id ?? '');
        const result = await inventoryService.processOrderReturn({
          orderId,
          reason: parsed.data.reason,
          notes: parsed.data.notes,
          items: parsed.data.items,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        recordAdminAudit(req, {
          category: 'orders',
          action: 'ORDER_RETURN_PROCESSED',
          entityType: 'order',
          entityId: orderId,
          summary: `Processed return for order ${orderId} (${parsed.data.reason}).`,
        });
        res.status(201).json({
          order: result.order,
          returnRecord: result.returnRecord,
        });
      } catch {
        res.status(500).json({ error: 'Failed to process order return.' });
      }
    }
  );

  v1.put(
    '/admin/settings',
    authService.requireAdminAuth,
    requireAnyPermission(['settings.manage', 'website.manage']),
    (req: Request, res: Response) => {
      const parsed = SettingsUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings.' });
        return;
      }
      const result = catalogService.updateSettings(parsed.data, authService.getActor(req));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({
        settings: result.settings,
      });
    }
  );

  v1.patch(
    '/admin/reviews/:id',
    authService.requireAdminAuth,
    authService.requirePermission('reviews.manage'),
    (req: Request, res: Response) => {
      const parsed = ReviewModerationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review update.' });
        return;
      }
      const result = catalogService.moderateReview(
        String(req.params.id ?? ''),
        parsed.data,
        authService.getActor(req)
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ review: result.review });
    }
  );

  v1.delete(
    '/admin/reviews/:id',
    authService.requireAdminAuth,
    authService.requirePermission('reviews.manage'),
    (req: Request, res: Response) => {
      const ok = catalogService.deleteReview(
        String(req.params.id ?? ''),
        authService.getActor(req)
      );
      res.status(ok ? 200 : 404).json({ ok });
    }
  );

  v1.patch(
    '/admin/customers/:id/status',
    authService.requireAdminAuth,
    authService.requirePermission('customers.manage'),
    (req: Request, res: Response) => {
      const parsed = CustomerAccountStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account status.' });
        return;
      }
      const result = catalogService.updateCustomerAccountStatus(
        String(req.params.id ?? ''),
        parsed.data.accountStatus,
        authService.getActor(req)
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ customer: result.customer });
    }
  );

  v1.get(
    '/admin/users',
    authService.requireAdminAuth,
    authService.requirePermission('rbac.manage'),
    (_req: Request, res: Response) => {
      res.json(authService.listAdminUsers());
    }
  );

  v1.put(
    '/admin/users',
    authService.requireAdminAuth,
    authService.requirePermission('rbac.manage'),
    (req: Request, res: Response) => {
      const parsed = AdminUserUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid staff user details.' });
        return;
      }
      const result = authService.upsertAdminUser(parsed.data, authService.getActor(req));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: result.user });
    }
  );

  v1.delete(
    '/admin/users/:id',
    authService.requireAdminAuth,
    authService.requirePermission('rbac.manage'),
    (req: Request, res: Response) => {
      const result = authService.deleteAdminUser(
        String(req.params.id ?? ''),
        authService.getActor(req)
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  v1.patch(
    '/admin/roles/permissions',
    authService.requireAdminAuth,
    authService.requirePermission('rbac.manage'),
    (req: Request, res: Response) => {
      const parsed = RolePermissionsUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid role permissions payload.' });
        return;
      }
      const result = authService.updateRolePermissions(
        parsed.data.rolePermissions,
        authService.getActor(req)
      );
      res.json({ ok: true, rolePermissions: result.rolePermissions });
    }
  );

  v1.get(
    '/admin/audit-logs',
    authService.requireAdminAuth,
    authService.requirePermission('audit.view'),
    (req: Request, res: Response) => {
      const state = repo.read();
      const category =
        typeof req.query.category === 'string' && req.query.category.trim()
          ? (req.query.category.trim() as AuditCategory | 'all')
          : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const page = Number(req.query.page) || 1;
      const pageSize = Number(req.query.pageSize) || 25;
      res.json(queryAuditLogs(state.auditLogs ?? [], { category, search, page, pageSize }));
    }
  );

  v1.post('/admin/media/presign', authService.requireAdminAuth, (req: Request, res: Response) => {
    const parsed = MediaPresignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid file metadata.' });
      return;
    }
    res.json(mediaStorageAdapter.createUploadDescriptor(parsed.data));
  });

  v1.post(
    '/admin/reset',
    authService.requireAdminAuth,
    authService.requirePermission('settings.manage'),
    (req: Request, res: Response) => {
      const actor = authService.getActor(req);
      repo.reset();
      recordAdminAudit(req, {
        category: 'settings',
        action: 'STORE_RESET_TO_DEFAULT',
        entityType: 'store',
        summary: `Reset store catalog and orders to initial baseline.`,
      });
      res.json(catalogService.getAdminStorefront(actor));
    }
  );

  app.use('/api/v1', v1);

  return app;
}
