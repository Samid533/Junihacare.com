import { z } from 'zod';

function isValidImageDataUri(val: string): boolean {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(val);
  if (!match || val.length > 2_500_000) return false;
  const mimeSubtype = match[1];
  const base64Data = match[2];
  if (base64Data.length < 12) return false;

  const sampleB64Len = Math.min(base64Data.length, 64);
  const alignedLen = sampleB64Len - (sampleB64Len % 4);
  if (alignedLen < 8) return false;
  const headerBytes = Buffer.from(base64Data.slice(0, alignedLen), 'base64');

  if (mimeSubtype === 'jpeg') {
    return (
      headerBytes.length >= 3 &&
      headerBytes[0] === 0xff &&
      headerBytes[1] === 0xd8 &&
      headerBytes[2] === 0xff
    );
  }
  if (mimeSubtype === 'png') {
    return (
      headerBytes.length >= 8 &&
      headerBytes[0] === 0x89 &&
      headerBytes[1] === 0x50 &&
      headerBytes[2] === 0x4e &&
      headerBytes[3] === 0x47 &&
      headerBytes[4] === 0x0d &&
      headerBytes[5] === 0x0a &&
      headerBytes[6] === 0x1a &&
      headerBytes[7] === 0x0a
    );
  }
  if (mimeSubtype === 'webp') {
    return (
      headerBytes.length >= 12 &&
      headerBytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      headerBytes.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

const safeMediaUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/src/assets/')) return true;
      if (val.startsWith('data:')) {
        return isValidImageDataUri(val);
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Image must be an https:// URL, local asset path, or valid JPEG/PNG/WebP upload under 1.8 MB.' }
  );

const httpUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Website link must begin with https:// or http://.' }
  );

export const BangladeshPhoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s\-()]/g, ''))
  .refine((s) => /^(\+?8801|01)[3-9]\d{8}$/.test(s), {
    message: 'Enter a valid Bangladesh mobile number (e.g. 01712345678).',
  });

export const ProductImageSchema = z.object({
  id: z.string().trim().min(1).max(80),
  url: safeMediaUrlSchema.refine((v) => v.length > 0, { message: 'Image URL is required.' }),
  altText: z.string().trim().max(240).optional(),
  isMain: z.boolean(),
  sortOrder: z.number().int().min(0).max(200),
});

export const ProductVariantSchema = z.object({
  id: z.string().min(1).max(80),
  optionType: z.enum(['Size', 'Volume', 'Shade', 'Package Option']).optional(),
  label: z.string().trim().min(1).max(80),
  shadeHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  regularPriceBdt: z.number().int().positive().max(500000).optional(),
  salePriceBdt: z.number().int().positive().max(500000).optional(),
  priceBdt: z.number().int().positive().max(500000),
  compareAtBdt: z.number().int().positive().max(500000).optional(),
  costPriceBdt: z.number().int().min(0).max(500000).optional(),
  stock: z.number().int().min(0).max(100000),
  lowStockThreshold: z.number().int().min(0).max(10000).optional(),
  sku: z.string().trim().min(1).max(60),
});

export const ProductInputSchema = z
  .object({
    id: z.string().min(1).max(100).optional(),
    slug: z.string().trim().min(1).max(140),
    sku: z.string().trim().min(1).max(60).optional(),
    name: z.string().trim().min(2).max(160),
    nameBn: z.string().trim().max(200).optional(),
    brand: z.string().trim().min(1).max(80),
    brandId: z.string().trim().min(1).max(80).optional(),
    originCountry: z.string().trim().min(2).max(60),
    category: z.string().trim().min(1).max(60),
    categoryId: z.string().trim().min(1).max(80).optional(),
    categoryIds: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    skinTypes: z.array(z.string().min(1)).min(1),
    skinTypeIds: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    concerns: z.array(z.string().min(1)).min(1),
    concernIds: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    shortSummary: z.string().trim().min(2).max(300),
    shortSummaryBn: z.string().trim().max(360).optional(),
    description: z.string().trim().min(2).max(3000),
    descriptionBn: z.string().trim().max(3600).optional(),
    keyIngredients: z.array(z.string().trim().min(1)).max(30),
    benefits: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    benefitsBn: z.array(z.string().trim().min(1).max(240)).max(20).optional(),
    howToUse: z.string().trim().min(2).max(1200),
    howToUseBn: z.string().trim().max(1500).optional(),
    authenticityNote: z.string().trim().max(300).optional(),
    weightLabel: z.string().trim().max(80).optional(),
    shelfLife: z.string().trim().max(120).optional(),
    expiryInfo: z.string().trim().max(120).optional(),
    storageInstructions: z.string().trim().max(300).optional(),
    status: z.enum(['draft', 'active', 'inactive']).optional(),
    currency: z.literal('BDT').optional(),
    regularPriceBdt: z.number().int().positive().max(500000).optional(),
    salePriceBdt: z.number().int().positive().max(500000).optional(),
    costPriceBdt: z.number().int().min(0).max(500000).optional(),
    saleStartsAt: z.string().trim().max(40).optional(),
    saleEndsAt: z.string().trim().max(40).optional(),
    stock: z.number().int().min(0).max(100000).optional(),
    lowStockThreshold: z.number().int().min(0).max(10000).optional(),
    hasVariants: z.boolean().optional(),
    images: z.array(ProductImageSchema).max(12).optional(),
    imageUrl: safeMediaUrlSchema.optional(),
    illustrationStyle: z.enum(['essence', 'balm', 'toner', 'hairoil', 'lipmask']).optional(),
    accentTone: z.string().max(20).optional(),
    featured: z.boolean().default(false),
    newArrival: z.boolean().optional(),
    bestSeller: z.boolean().optional(),
    active: z.boolean().default(true),
    seoTitle: z.string().trim().max(160).optional(),
    seoTitleBn: z.string().trim().max(200).optional(),
    seoDescription: z.string().trim().max(320).optional(),
    seoDescriptionBn: z.string().trim().max(360).optional(),
    variants: z.array(ProductVariantSchema).default([]),
    createdAt: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const usesVariants =
      typeof data.hasVariants === 'boolean' ? data.hasVariants : data.variants.length > 0;
    if (usesVariants && data.variants.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['variants'],
        message: 'Add at least one variant option or disable multi-option variants.',
      });
    }
    if (!usesVariants) {
      if (!data.regularPriceBdt || data.regularPriceBdt <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['regularPriceBdt'],
          message: 'Regular price (BDT) must be greater than zero.',
        });
      }
      if (!data.sku || !data.sku.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sku'],
          message: 'Product SKU is required.',
        });
      }
      if (typeof data.stock !== 'number' || data.stock < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stock'],
          message: 'Product stock quantity is required.',
        });
      }
    }
    if (
      typeof data.regularPriceBdt === 'number' &&
      typeof data.salePriceBdt === 'number' &&
      data.salePriceBdt >= data.regularPriceBdt
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['salePriceBdt'],
        message: 'Sale price must be lower than regular price.',
      });
    }
    for (let i = 0; i < data.variants.length; i += 1) {
      const v = data.variants[i];
      if (
        typeof v.regularPriceBdt === 'number' &&
        typeof v.salePriceBdt === 'number' &&
        v.salePriceBdt >= v.regularPriceBdt
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['variants', i, 'salePriceBdt'],
          message: `Variant "${v.label}" sale price must be lower than its regular price.`,
        });
      }
    }
    if (data.saleStartsAt && data.saleEndsAt) {
      const s = Date.parse(data.saleStartsAt);
      const e = Date.parse(data.saleEndsAt);
      if (Number.isNaN(s) || Number.isNaN(e) || s > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['saleEndsAt'],
          message: 'Sale end date/time must be after the sale start date/time.',
        });
      }
    }
  });

export const CategoryInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain lowercase letters, numbers, and hyphens.')
    .optional(),
  name: z.string().trim().min(1).max(60),
  nameBn: z.string().trim().max(80),
  description: z.string().trim().max(400).optional(),
  descriptionBn: z.string().trim().max(500).optional(),
  imageUrl: safeMediaUrlSchema.optional(),
  parentId: z.string().trim().min(1).max(80).nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000),
  active: z.boolean(),
  seoTitle: z.string().trim().max(160).optional(),
  seoTitleBn: z.string().trim().max(200).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  seoDescriptionBn: z.string().trim().max(360).optional(),
});

export const CategoryAssignProductsSchema = z.object({
  productIds: z.array(z.string().trim().min(1).max(100)).max(500),
});

export const CategoryResolveRemovalSchema = z.object({
  mode: z.enum(['deactivate', 'reassign']),
  targetCategoryId: z.string().trim().min(1).max(80).optional(),
});

export const BrandInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain lowercase letters, numbers, and hyphens.')
    .optional(),
  name: z.string().trim().min(1).max(80),
  nameBn: z.string().trim().max(100).optional(),
  origin: z.string().trim().min(1).max(60),
  description: z.string().trim().min(2).max(800),
  descriptionBn: z.string().trim().max(1000).optional(),
  logoMark: z.string().trim().max(4).optional(),
  logoUrl: safeMediaUrlSchema.optional(),
  websiteUrl: httpUrlSchema.optional(),
  bannerUrl: safeMediaUrlSchema.optional(),
  bannerTone: z.string().max(24).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  active: z.boolean(),
  archived: z.boolean().optional(),
  seoTitle: z.string().trim().max(160).optional(),
  seoTitleBn: z.string().trim().max(200).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  seoDescriptionBn: z.string().trim().max(360).optional(),
});

export const BrandAssignProductsSchema = z.object({
  productIds: z.array(z.string().trim().min(1).max(100)).max(500),
});

export const BrandResolveRemovalSchema = z.object({
  mode: z.enum(['deactivate', 'archive', 'unarchive', 'reassign']),
  targetBrandId: z.string().trim().min(1).max(80).optional(),
});

export const SkinTypeInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain lowercase letters, numbers, and hyphens.')
    .optional(),
  name: z.string().trim().min(1).max(80),
  nameBn: z.string().trim().max(100),
  description: z.string().trim().max(500),
  descriptionBn: z.string().trim().max(600).optional(),
  climateNote: z.string().trim().max(240).optional(),
  imageUrl: safeMediaUrlSchema.optional(),
  iconKey: z.string().trim().max(40).optional(),
  sortOrder: z.number().int().min(0).max(1000),
  active: z.boolean(),
});

export const SkinConcernInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain lowercase letters, numbers, and hyphens.')
    .optional(),
  name: z.string().trim().min(1).max(80),
  nameBn: z.string().trim().max(100),
  description: z.string().trim().max(500),
  descriptionBn: z.string().trim().max(600).optional(),
  routineHint: z.string().trim().max(240).optional(),
  imageUrl: safeMediaUrlSchema.optional(),
  iconKey: z.string().trim().max(40).optional(),
  sortOrder: z.number().int().min(0).max(1000),
  active: z.boolean(),
});

export const TaxonomyAssignProductsSchema = z.object({
  productIds: z.array(z.string().trim().min(1).max(100)).max(500),
});

export const ComboInputSchema = z
  .object({
    id: z.string().min(1).max(80),
    title: z.string().trim().min(2).max(120),
    titleBn: z.string().trim().max(120),
    subtitle: z.string().trim().min(2).max(240),
    description: z.string().trim().max(800).optional(),
    imageUrl: safeMediaUrlSchema.optional(),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          variantId: z.string().min(1),
          quantity: z.number().int().min(1).max(20).optional(),
        })
      )
      .min(1)
      .max(8),
    bundlePriceBdt: z.number().int().positive().max(500000),
    startsAt: z.string().trim().max(40).optional(),
    expiresAt: z.string().trim().max(40).optional(),
    active: z.boolean(),
  })
  .superRefine((data, ctx) => {
    const totalUnits = data.items.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
    if (totalUnits < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items'],
        message: 'A combo offer must include at least 2 total product units.',
      });
    }
    if (data.startsAt && data.expiresAt) {
      const s = Date.parse(data.startsAt);
      const e = Date.parse(data.expiresAt);
      if (!Number.isNaN(s) && !Number.isNaN(e) && s > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expiresAt'],
          message: 'Combo expiry date must be on or after the start date.',
        });
      }
    }
  });

export const PromoInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(24)
      .transform((s) => s.toUpperCase()),
    description: z.string().trim().max(240),
    discountType: z.enum(['percent', 'fixed']),
    discountValue: z.number().int().positive().max(100000),
    minOrderBdt: z.number().int().min(0).max(500000),
    maxDiscountBdt: z.number().int().min(0).max(500000).optional(),
    startsAt: z.string().trim().max(40).optional(),
    expiresAt: z.string().trim().max(40).optional(),
    usageLimitTotal: z.number().int().min(0).max(1000000).optional(),
    usageCount: z.number().int().min(0).max(1000000).optional(),
    perCustomerLimit: z.number().int().min(0).max(1000).optional(),
    allowedProductIds: z.array(z.string().trim().min(1).max(100)).max(200).optional(),
    allowedCategoryIds: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
    active: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.discountType === 'percent' && data.discountValue > 95) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount must be between 1% and 95%.',
      });
    }
    if (data.startsAt && data.expiresAt) {
      const s = Date.parse(data.startsAt);
      const e = Date.parse(data.expiresAt);
      if (!Number.isNaN(s) && !Number.isNaN(e) && s > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expiresAt'],
          message: 'Coupon expiry date must be after start date.',
        });
      }
    }
  });

export const CartItemInputSchema = z.object({
  productId: z.string().trim().min(1).max(100),
  variantId: z.string().trim().min(1).max(80),
  quantity: z.number().int().min(1).max(50),
});

export const GuestSessionIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{12,80}$/, 'Invalid guest cart session token.');

export const CartValidateSchema = z.object({
  items: z.array(CartItemInputSchema).max(100),
  promoCode: z.string().trim().max(24).optional(),
  deliveryZone: z.string().trim().max(80).optional(),
  customerPhone: BangladeshPhoneSchema.optional(),
  customerId: z.string().trim().min(1).max(80).optional(),
});

export const CartSaveSchema = z.object({
  items: z.array(CartItemInputSchema).max(100),
  guestSessionId: GuestSessionIdSchema.optional(),
  customerId: z.string().trim().min(1).max(80).optional(),
  customerPhone: BangladeshPhoneSchema.optional(),
  promoCode: z.string().trim().max(24).optional(),
  deliveryZone: z.string().trim().max(80).optional(),
});

export const CartMergeSchema = z.object({
  guestSessionId: GuestSessionIdSchema.optional(),
  guestItems: z.array(CartItemInputSchema).max(100).optional(),
  customerId: z.string().trim().min(1).max(80),
  customerPhone: BangladeshPhoneSchema,
  promoCode: z.string().trim().max(24).optional(),
  deliveryZone: z.string().trim().max(80).optional(),
});

export const CreateOrderInputSchema = z.object({
  items: z.array(CartItemInputSchema).min(1, 'Shopping bag cannot be empty.'),
  customer: z
    .object({
      fullName: z.string().trim().min(2, 'Recipient name is required.').max(120),
      phone: BangladeshPhoneSchema,
      email: z.string().trim().email().optional().or(z.literal('')),
      deliveryZone: z.string().trim().min(2, 'Delivery zone is required.').max(80),
      district: z.string().trim().min(2).max(80).optional(),
      areaOrUpazila: z.string().trim().min(2).max(100).optional(),
      areaOrDistrict: z.string().trim().min(2).max(100).optional(),
      streetAddress: z.string().trim().min(5, 'Full delivery address is required.').max(300),
      deliveryNote: z.string().trim().max(240).optional(),
    })
    .superRefine((c, ctx) => {
      const hasLegacy = Boolean(c.areaOrDistrict && c.areaOrDistrict.trim().length >= 2);
      const hasSplit = Boolean(
        c.district &&
          c.district.trim().length >= 2 &&
          c.areaOrUpazila &&
          c.areaOrUpazila.trim().length >= 2
      );
      if (!hasLegacy && !hasSplit) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['areaOrUpazila'],
          message: 'Please provide both district and area/upazila.',
        });
      }
    }),
  customerId: z.string().optional(),
  guestSessionId: GuestSessionIdSchema.optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  saveAddress: z.boolean().optional(),
  addressLabel: z.string().trim().max(40).optional(),
  paymentMethod: z.enum(['Cash on Delivery', 'SSLCOMMERZ', 'bKash', 'Nagad', 'Card']),
  paymentFlow: z.enum(['cod', 'gateway', 'manual']).optional(),
  paymentProvider: z
    .enum(['cod', 'sslcommerz', 'bkash', 'nagad', 'card', 'manual_bkash', 'manual_nagad'])
    .optional(),
  paymentReference: z.string().trim().max(80).optional(),
  promoCode: z.string().trim().max(24).optional(),
  comboSavingsBdt: z.number().int().min(0).optional(),
});

export const UpdateOrderStatusSchema = z.object({
  status: z.enum([
    'Pending',
    'Confirmed',
    'Processing',
    'Packed',
    'Out for Delivery',
    'Shipped',
    'Delivered',
    'Cancelled',
    'Returned',
    'Refunded',
  ]),
  note: z.string().trim().max(240).optional(),
});

export const UpdatePaymentStatusSchema = z.object({
  paymentStatus: z.enum([
    'Unpaid (COD)',
    'Pending Payment',
    'Pending Verification',
    'Authorized',
    'Paid',
    'Failed',
    'Cancelled',
    'Partially Refunded',
    'Refunded',
  ]),
  paymentReference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
});

export const OrderInternalNoteSchema = z.object({
  note: z.string().trim().min(2, 'Internal note must be at least 2 characters.').max(600),
});

export const RefundOrderSchema = z.object({
  amountBdt: z.number().int().positive('Refund amount must be greater than zero.').max(500000),
  reason: z.string().trim().min(3, 'Please provide a refund reason.').max(300),
  method: z.string().trim().max(60).optional(),
  refundTrxId: z.string().trim().max(80).optional(),
  markOrderRefunded: z.boolean().optional(),
});

export const GuestOrderTrackSchema = z.object({
  orderId: z.string().trim().min(3, 'Enter your Order ID (e.g. JC-1042).').max(40),
  phone: BangladeshPhoneSchema,
});

export const CancelOrderRequestSchema = z.object({
  phone: BangladeshPhoneSchema,
  reason: z.string().trim().min(3, 'Please tell us why you would like to cancel.').max(300),
});

export const InitiatePaymentSchema = z.object({
  orderId: z.string().trim().min(3).max(40),
  provider: z.enum(['sslcommerz', 'bkash', 'nagad']).optional(),
});

export const SandboxAuthorizeSchema = z.object({
  transactionId: z.string().trim().min(3).max(80),
  orderId: z.string().trim().min(3).max(40),
  provider: z.enum(['sslcommerz', 'bkash', 'nagad']),
  initSignature: z.string().trim().min(16).max(200),
  outcome: z.enum(['Paid', 'Failed', 'Cancelled']),
  cancelOrderOnFailure: z.boolean().optional(),
  failureReason: z.string().trim().max(300).optional(),
});

export const VerifyPaymentSchema = z.object({
  orderId: z.string().trim().min(3).max(40),
  provider: z.enum(['sslcommerz', 'bkash', 'nagad']),
  transactionId: z.string().trim().max(80).optional(),
  valId: z.string().trim().max(120).optional(),
  paymentId: z.string().trim().max(120).optional(),
  reportedOutcome: z.string().trim().max(40).optional(),
  cancelOrderOnFailure: z.boolean().optional(),
});

export const CustomerRegisterSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: BangladeshPhoneSchema,
  email: z.string().trim().email().optional().or(z.literal('')),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128)
    .optional(),
  savedZone: z.string().trim().min(2).max(80),
  savedDistrict: z.string().trim().max(80).optional(),
  savedArea: z.string().trim().min(1).max(100),
  savedAddress: z.string().trim().min(2).max(300),
});

export const SavedCustomerAddressInputSchema = z.object({
  customerPhone: BangladeshPhoneSchema.optional(),
  address: z.object({
    id: z.string().trim().min(1).max(80).optional(),
    label: z.string().trim().max(40).optional(),
    fullName: z.string().trim().min(2).max(120),
    phone: BangladeshPhoneSchema,
    deliveryZone: z.string().trim().min(2).max(80),
    district: z.string().trim().min(2).max(80),
    areaOrUpazila: z.string().trim().min(2).max(100),
    streetAddress: z.string().trim().min(5).max(300),
    deliveryNote: z.string().trim().max(240).optional(),
    isDefault: z.boolean().optional(),
  }),
});

export const CustomerSignInSchema = z.object({
  phone: BangladeshPhoneSchema,
  password: z.string().max(128).optional(),
});

export const CustomerProfileUpdateSchema = z.object({
  customerId: z.string().trim().min(1).max(80).optional(),
  customerPhone: BangladeshPhoneSchema.optional(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: BangladeshPhoneSchema.optional(),
  currentPassword: z.string().max(128).optional(),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128).optional(),
});

export const CustomerPasswordResetRequestSchema = z.object({
  phone: BangladeshPhoneSchema,
});

export const CustomerPasswordResetConfirmSchema = z.object({
  phone: BangladeshPhoneSchema,
  code: z.string().trim().min(4).max(64),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128),
});

export const CustomerAccountStatusSchema = z.object({
  accountStatus: z.enum(['active', 'suspended', 'deactivated']),
});

export const AdminAuthSchema = z
  .object({
    passcode: z.string().min(4, 'Passcode must be at least 4 characters.').max(128).optional(),
    email: z.string().trim().email('Enter a valid staff email address.').optional(),
    password: z.string().min(4, 'Password must be at least 4 characters.').max(128).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.passcode && !(data.email && data.password)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['passcode'],
        message: 'Provide either owner passcode or staff email and password.',
      });
    }
  });

export const AdminRoleEnum = z.enum([
  'Super Admin',
  'Admin',
  'Order Manager',
  'Product Manager',
  'Content Manager',
]);

export const AdminPermissionEnum = z.enum([
  'dashboard.view',
  'catalog.manage',
  'inventory.manage',
  'orders.manage',
  'customers.manage',
  'reviews.manage',
  'promotions.manage',
  'website.manage',
  'reports.view',
  'reports.profit',
  'settings.manage',
  'rbac.manage',
  'audit.view',
]);

export const AdminUserUpsertSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(140),
  role: AdminRoleEnum,
  active: z.boolean(),
  password: z.string().min(6, 'Staff password must be at least 6 characters.').max(128).optional(),
  customPermissions: z.array(AdminPermissionEnum).max(20).optional(),
});

export const RolePermissionsUpdateSchema = z.object({
  rolePermissions: z.record(AdminRoleEnum, z.array(AdminPermissionEnum)),
});

export const StoreViewEnum = z.enum([
  'home',
  'shop',
  'categories',
  'category-detail',
  'skin-types',
  'skin-type-detail',
  'skin-concerns',
  'skin-concern-detail',
  'brands',
  'brand-detail',
  'combos',
  'new-arrivals',
  'best-sellers',
  'search',
  'wishlist',
  'skin-guide',
  'track-order',
  'about',
  'contact',
  'faq',
  'privacy',
  'terms',
  'shipping',
  'returns',
  'admin',
]);

const safeNavHrefSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (val) => {
      if (!val) return true;
      if (/[\u0000-\u001F\u007F]/.test(val)) return false;
      if (StoreViewEnum.safeParse(val).success) return true;
      if (val.startsWith('/')) {
        if (val.startsWith('//') || val.startsWith('/\\')) return false;
        return /^\/[a-zA-Z0-9\-._~/?#=&%]*$/.test(val);
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Link destination must be a storefront page, /relative path, or https:// URL.' }
  );

export const NavigationItemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  parentId: z.string().trim().min(1).max(60).nullable().optional(),
  target: StoreViewEnum,
  customUrl: safeNavHrefSchema.optional(),
  label: z.string().trim().min(1).max(60),
  labelBn: z.string().trim().max(80),
  enabled: z.boolean(),
  pinnedInTopBar: z.boolean(),
  sortOrder: z.number().int().min(1).max(100),
});

const HomepageSectionIdEnum = z.enum([
  'search',
  'hero',
  'categories',
  'brands',
  'best-sellers',
  'new-arrivals',
  'combos',
  'skin-types',
  'skin-concerns',
  'promo-banner',
  'why-choose',
  'reviews',
  'beauty-tips',
  'catalog',
  'story',
]);

export const HomepageSectionConfigSchema = z.object({
  id: HomepageSectionIdEnum,
  label: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
  sortOrder: z.number().int().min(1).max(30),
  title: z.string().trim().max(180).optional(),
  titleBn: z.string().trim().max(220).optional(),
  subtitle: z.string().trim().max(600).optional(),
  subtitleBn: z.string().trim().max(700).optional(),
  ctaLabel: z.string().trim().max(80).optional(),
  ctaLabelBn: z.string().trim().max(100).optional(),
  ctaTarget: safeNavHrefSchema.optional(),
  bannerImageUrl: safeMediaUrlSchema.optional(),
  featuredIds: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  maxItems: z.number().int().min(1).max(24).optional(),
});

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Colour value must be a valid 6-digit HEX code (e.g. #CC0079).')
  .transform((v) => v.toUpperCase());

export const ThemeColorsSchema = z.object({
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  backgroundColor: hexColorSchema,
  headerColor: hexColorSchema,
  footerColor: hexColorSchema,
  buttonColor: hexColorSchema,
  buttonTextColor: hexColorSchema,
  headingColor: hexColorSchema,
  paragraphColor: hexColorSchema,
  cardColor: hexColorSchema,
  priceColor: hexColorSchema,
  discountColor: hexColorSchema,
  linkColor: hexColorSchema,
  linkHoverColor: hexColorSchema,
  accentColor: hexColorSchema,
});

export const ThemeSettingsSchema = z.object({
  draft: ThemeColorsSchema,
  published: ThemeColorsSchema,
  updatedAt: z.string().trim().max(40).optional(),
});

export const BannerItemSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1, 'Banner title is required.').max(180),
    titleBn: z.string().trim().max(220).optional(),
    subtitle: z.string().trim().max(400).optional(),
    subtitleBn: z.string().trim().max(500).optional(),
    desktopImageUrl: safeMediaUrlSchema.refine((v) => v.length > 0, {
      message: 'Desktop banner image is required.',
    }),
    mobileImageUrl: safeMediaUrlSchema.optional(),
    ctaText: z.string().trim().max(80).optional(),
    ctaTextBn: z.string().trim().max(100).optional(),
    ctaUrl: safeNavHrefSchema.optional(),
    position: z.enum(['hero', 'homepage-mid', 'shop-top', 'promo-strip']),
    startsAt: z.string().trim().max(40).optional(),
    expiresAt: z.string().trim().max(40).optional(),
    active: z.boolean(),
    sortOrder: z.number().int().min(0).max(200),
  })
  .superRefine((b, ctx) => {
    if (b.startsAt && b.expiresAt) {
      const s = Date.parse(b.startsAt);
      const e = Date.parse(b.expiresAt);
      if (Number.isNaN(s) || Number.isNaN(e) || s > e) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expiresAt'],
          message: 'Banner end date/time must be after start date/time.',
        });
      }
    }
  });

export const DeliveryZoneConfigSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2, 'Zone name must be at least 2 characters.').max(80),
  nameBn: z.string().trim().max(100).optional(),
  feeBdt: z.number().int().min(0).max(5000),
  freeDeliveryThresholdBdt: z.number().int().min(0).max(100000).optional(),
  estimatedDelivery: z.string().trim().max(80).optional(),
  instructions: z.string().trim().max(300).optional(),
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(500),
});

export const PaymentMethodVisibilitySchema = z.object({
  enabled: z.boolean(),
  visible: z.boolean(),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).optional(),
});

export const PaymentSettingsSchema = z.object({
  gatewayMode: z.enum(['sandbox', 'production']),
  methods: z.object({
    cod: PaymentMethodVisibilitySchema,
    sslcommerz: PaymentMethodVisibilitySchema,
    bkash: PaymentMethodVisibilitySchema,
    nagad: PaymentMethodVisibilitySchema,
    manualVerification: PaymentMethodVisibilitySchema.extend({
      bkashEnabled: z.boolean(),
      nagadEnabled: z.boolean(),
    }),
  }),
});

export const SettingsUpdateSchema = z.object({
  storeName: z.string().trim().min(2).max(80),
  logoMark: z.string().trim().min(1).max(4),
  logoUrl: safeMediaUrlSchema.optional(),
  footerLogoUrl: safeMediaUrlSchema.optional(),
  faviconUrl: safeMediaUrlSchema.optional(),
  tagline: z.string().trim().max(180).optional(),
  taglineBn: z.string().trim().max(220).optional(),
  announcementText: z.string().trim().max(240),
  announcementTextBn: z.string().trim().max(280).optional(),
  showAnnouncement: z.boolean(),
  footerEnabled: z.boolean().optional(),
  heroHeadline: z.string().trim().min(4).max(160),
  heroHeadlineBn: z.string().trim().max(200).optional(),
  heroSubtitle: z.string().trim().min(10).max(500),
  heroSubtitleBn: z.string().trim().max(600).optional(),
  accentPreset: z.enum(['rosewood', 'plum', 'coral']),
  typographyPreset: z.enum(['editorial', 'modern']),
  themeSettings: ThemeSettingsSchema.optional(),
  banners: z.array(BannerItemSchema).max(40).optional(),
  homepageSections: z.array(HomepageSectionConfigSchema).min(1),
  navigationItems: z.array(NavigationItemSchema).optional(),
  wishlistEnabled: z.boolean().optional(),
  defaultLowStockThreshold: z.number().int().min(0).max(10000).optional(),
  deliveryZones: z
    .array(DeliveryZoneConfigSchema)
    .min(1)
    .max(40)
    .refine((zones) => zones.some((z) => z.active), {
      message: 'At least one delivery zone must remain active.',
    })
    .optional(),
  insideDhakaFeeBdt: z.number().int().min(0).max(5000),
  outsideDhakaFeeBdt: z.number().int().min(0).max(5000),
  freeDeliveryThresholdBdt: z.number().int().min(0).max(100000),
  onlinePaymentEnabled: z.boolean(),
  paymentSettings: PaymentSettingsSchema.optional(),
  supportPhone: z.string().trim().min(6).max(40),
  supportEmail: z.string().trim().email(),
  showroomAddress: z.string().trim().min(4).max(200),
  bkashMerchantNumber: z.string().trim().min(6).max(40),
  nagadMerchantNumber: z.string().trim().min(6).max(40),
  socialLinks: z.object({
    instagram: safeMediaUrlSchema.optional(),
    facebook: safeMediaUrlSchema.optional(),
    tiktok: safeMediaUrlSchema.optional(),
    whatsapp: safeMediaUrlSchema.optional(),
    youtube: safeMediaUrlSchema.optional(),
  }),
  staticPages: z
    .record(
      z.enum(['about', 'contact', 'faq', 'privacy', 'terms', 'shipping', 'returns']),
      z.object({
        title: z.string().trim().min(1).max(160),
        titleBn: z.string().trim().max(200).optional(),
        subtitle: z.string().trim().max(300).optional(),
        subtitleBn: z.string().trim().max(360).optional(),
        body: z.string().trim().max(16000),
        bodyBn: z.string().trim().max(16000).optional(),
        seoTitle: z.string().trim().max(160).optional(),
        seoTitleBn: z.string().trim().max(200).optional(),
        seoDescription: z.string().trim().max(320).optional(),
        seoDescriptionBn: z.string().trim().max(360).optional(),
        updatedAt: z.string().trim().max(40).optional(),
      })
    )
    .optional(),
  notificationSettings: z
    .object({
      orderConfirmationEmail: z.boolean(),
      lowStockAlerts: z.boolean(),
      reviewModerationAlerts: z.boolean(),
      alertEmail: z.string().trim().email().optional().or(z.literal('')),
      alertPhone: z.string().trim().max(40).optional(),
    })
    .optional(),
  languageSettings: z
    .object({
      banglaEnabled: z.boolean().default(true),
      defaultLocale: z.enum(['en', 'bn']),
      customTranslations: z
        .object({
          en: z.record(z.string(), z.string().max(400)).optional(),
          bn: z.record(z.string(), z.string().max(400)).optional(),
        })
        .optional(),
    })
    .optional(),
});

export const ProductReviewInputSchema = z.object({
  authorName: z.string().trim().min(2, 'Please enter your name.').max(80),
  location: z.string().trim().max(80).optional(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional(),
  comment: z.string().trim().min(10, 'Please share at least 10 characters in your review.').max(1000),
  skinType: z.string().trim().max(60).optional(),
  orderId: z.string().trim().max(40).optional(),
  customerPhone: BangladeshPhoneSchema.optional(),
  customerId: z.string().trim().max(80).optional(),
  images: z.array(safeMediaUrlSchema).max(4).optional(),
});

export const ReviewModerationSchema = z.object({
  active: z.boolean().optional(),
  featuredOnHome: z.boolean().optional(),
});

export const ContactInquirySchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your name.').max(100),
  phoneOrEmail: z.string().trim().min(5, 'Please provide a phone number or email.').max(120),
  topic: z.enum(['Product Question', 'Order Support', 'Batch Verification', 'Store Partnership', 'General']),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.').max(1500),
});

export const MediaPresignSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Filename may only contain letters, numbers, dots, dashes, and underscores.')
      .refine((name) => !name.includes('..') && !name.startsWith('.'), {
        message: 'Invalid filename.',
      }),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    sizeBytes: z.number().int().positive().max(5 * 1024 * 1024, 'Max image size is 5 MB.'),
    folder: z
      .enum(['products', 'categories', 'brands', 'skin-types', 'skin-concerns', 'banners', 'branding', 'pages'])
      .optional(),
  })
  .superRefine((data, ctx) => {
    const lower = data.fileName.toLowerCase();
    const validExt =
      (data.contentType === 'image/jpeg' && (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) ||
      (data.contentType === 'image/png' && lower.endsWith('.png')) ||
      (data.contentType === 'image/webp' && lower.endsWith('.webp'));
    if (!validExt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileName'],
        message: 'File extension must match the declared image contentType (.jpg/.jpeg, .png, or .webp).',
      });
    }
  });

export const PurchaseEntryInputSchema = z.object({
  productId: z.string().trim().min(1).max(100),
  variantId: z.string().trim().min(1).max(80),
  quantity: z.number().int().positive('Purchase quantity must be at least 1.').max(100000),
  batchNumber: z.string().trim().min(1, 'Batch / lot number is required.').max(80),
  purchaseDate: z
    .string()
    .trim()
    .min(8)
    .max(40)
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Enter a valid purchase date.' }),
  expiryDate: z
    .string()
    .trim()
    .max(40)
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), {
      message: 'Enter a valid expiry date.',
    }),
  supplierRef: z.string().trim().max(120).optional(),
  unitCostBdt: z.number().int().min(0).max(500000).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const StockAdjustmentInputSchema = z.object({
  productId: z.string().trim().min(1).max(100),
  variantId: z.string().trim().min(1).max(80),
  delta: z
    .number()
    .int()
    .min(-100000)
    .max(100000)
    .refine((v) => v !== 0, { message: 'Adjustment quantity cannot be zero.' }),
  adjustmentType: z.enum(['adjustment_in', 'adjustment_out', 'expiry_writeoff']).optional(),
  batchId: z.string().trim().min(1).max(100).optional(),
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide an audit reason of at least 3 characters.')
    .max(300),
});

export const UpdateThresholdInputSchema = z
  .object({
    scope: z.enum(['global', 'sku']),
    threshold: z.number().int().min(0).max(10000),
    productId: z.string().trim().min(1).max(100).optional(),
    variantId: z.string().trim().min(1).max(80).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scope === 'sku' && !data.productId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['productId'],
        message: 'Product ID is required for SKU threshold updates.',
      });
    }
  });

export const ProcessOrderReturnSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a return reason.').max(300),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(100),
        variantId: z.string().trim().min(1).max(80),
        quantity: z.number().int().positive('Return quantity must be at least 1.').max(100),
        disposition: z.enum(['restock', 'discard']),
        batchId: z.string().trim().min(1).max(100).optional(),
      })
    )
    .min(1, 'Select at least one item to return.'),
});

