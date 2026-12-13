import type {
  Order,
  OrderStatus,
  PaymentFlow,
  PaymentMethod,
  PaymentProvider,
  PaymentSettingsConfig,
  PaymentStatus,
  StoreSettings,
} from '../types/store.ts';

export const PRIMARY_ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Returned',
  'Refunded',
];

export const ALL_ORDER_STATUSES: OrderStatus[] = [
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
];

export const ALL_PAYMENT_STATUSES: PaymentStatus[] = [
  'Unpaid (COD)',
  'Pending Payment',
  'Pending Verification',
  'Authorized',
  'Paid',
  'Failed',
  'Cancelled',
  'Partially Refunded',
  'Refunded',
];

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettingsConfig = {
  gatewayMode: 'sandbox',
  methods: {
    cod: {
      enabled: true,
      visible: true,
      label: 'Cash on Delivery',
      description: 'Pay in cash after inspecting your sealed beauty parcel at your doorstep.',
    },
    sslcommerz: {
      enabled: true,
      visible: true,
      label: 'SSLCOMMERZ (Cards & Mobile Banking)',
      description: 'Pay securely via Visa, Mastercard, Amex, Nexus, bKash, Nagad, or Netbanking.',
    },
    bkash: {
      enabled: true,
      visible: true,
      label: 'bKash Online Checkout',
      description: 'Instant tokenized checkout via official bKash wallet authorization.',
    },
    nagad: {
      enabled: true,
      visible: true,
      label: 'Nagad Online Checkout',
      description: 'Fast digital wallet payment via official Nagad checkout.',
    },
    manualVerification: {
      enabled: false,
      visible: false,
      label: 'Manual bKash / Nagad Transfer (TrxID)',
      description:
        'Send payment to our merchant number and submit your Transaction ID for staff verification.',
      bkashEnabled: true,
      nagadEnabled: true,
    },
  },
};

export function normalizePaymentSettings(
  settings?: Partial<StoreSettings> | null
): PaymentSettingsConfig {
  const incoming = settings?.paymentSettings;
  const legacyOnline =
    typeof settings?.onlinePaymentEnabled === 'boolean' ? settings.onlinePaymentEnabled : true;

  const methods = incoming?.methods;
  return {
    gatewayMode: incoming?.gatewayMode === 'production' ? 'production' : 'sandbox',
    methods: {
      cod: {
        ...DEFAULT_PAYMENT_SETTINGS.methods.cod,
        ...(methods?.cod ?? {}),
      },
      sslcommerz: {
        ...DEFAULT_PAYMENT_SETTINGS.methods.sslcommerz,
        enabled:
          typeof methods?.sslcommerz?.enabled === 'boolean'
            ? methods.sslcommerz.enabled
            : legacyOnline,
        visible:
          typeof methods?.sslcommerz?.visible === 'boolean'
            ? methods.sslcommerz.visible
            : legacyOnline,
        ...(methods?.sslcommerz ? { label: methods.sslcommerz.label || DEFAULT_PAYMENT_SETTINGS.methods.sslcommerz.label, description: methods.sslcommerz.description } : {}),
      },
      bkash: {
        ...DEFAULT_PAYMENT_SETTINGS.methods.bkash,
        enabled:
          typeof methods?.bkash?.enabled === 'boolean' ? methods.bkash.enabled : legacyOnline,
        visible:
          typeof methods?.bkash?.visible === 'boolean' ? methods.bkash.visible : legacyOnline,
        ...(methods?.bkash ? { label: methods.bkash.label || DEFAULT_PAYMENT_SETTINGS.methods.bkash.label, description: methods.bkash.description } : {}),
      },
      nagad: {
        ...DEFAULT_PAYMENT_SETTINGS.methods.nagad,
        enabled:
          typeof methods?.nagad?.enabled === 'boolean' ? methods.nagad.enabled : legacyOnline,
        visible:
          typeof methods?.nagad?.visible === 'boolean' ? methods.nagad.visible : legacyOnline,
        ...(methods?.nagad ? { label: methods.nagad.label || DEFAULT_PAYMENT_SETTINGS.methods.nagad.label, description: methods.nagad.description } : {}),
      },
      manualVerification: {
        ...DEFAULT_PAYMENT_SETTINGS.methods.manualVerification,
        ...(methods?.manualVerification ?? {}),
      },
    },
  };
}

export interface CheckoutPaymentOption {
  key: string;
  paymentMethod: PaymentMethod;
  paymentProvider: PaymentProvider;
  paymentFlow: PaymentFlow;
  label: string;
  description: string;
  badge: string;
}

export function getAvailableCheckoutPaymentOptions(
  settings?: Partial<StoreSettings> | null
): CheckoutPaymentOption[] {
  const cfg = normalizePaymentSettings(settings);
  const options: CheckoutPaymentOption[] = [];

  if (cfg.methods.cod.enabled && cfg.methods.cod.visible) {
    options.push({
      key: 'cod',
      paymentMethod: 'Cash on Delivery',
      paymentProvider: 'cod',
      paymentFlow: 'cod',
      label: cfg.methods.cod.label || 'Cash on Delivery',
      description:
        cfg.methods.cod.description ||
        'Pay in cash when your sealed parcel arrives at your doorstep.',
      badge: 'COD',
    });
  }

  if (cfg.methods.sslcommerz.enabled && cfg.methods.sslcommerz.visible) {
    options.push({
      key: 'sslcommerz',
      paymentMethod: 'SSLCOMMERZ',
      paymentProvider: 'sslcommerz',
      paymentFlow: 'gateway',
      label: cfg.methods.sslcommerz.label || 'SSLCOMMERZ',
      description:
        cfg.methods.sslcommerz.description ||
        'Visa, Mastercard, Amex, and mobile wallets via SSLCOMMERZ.',
      badge: cfg.gatewayMode === 'sandbox' ? 'Sandbox Gateway' : 'Online Gateway',
    });
  }

  if (cfg.methods.bkash.enabled && cfg.methods.bkash.visible) {
    options.push({
      key: 'bkash-gateway',
      paymentMethod: 'bKash',
      paymentProvider: 'bkash',
      paymentFlow: 'gateway',
      label: cfg.methods.bkash.label || 'bKash Online Checkout',
      description:
        cfg.methods.bkash.description || 'Instant tokenized checkout via official bKash wallet.',
      badge: cfg.gatewayMode === 'sandbox' ? 'bKash Sandbox' : 'Instant Pay',
    });
  }

  if (cfg.methods.nagad.enabled && cfg.methods.nagad.visible) {
    options.push({
      key: 'nagad-gateway',
      paymentMethod: 'Nagad',
      paymentProvider: 'nagad',
      paymentFlow: 'gateway',
      label: cfg.methods.nagad.label || 'Nagad Online Checkout',
      description:
        cfg.methods.nagad.description || 'Fast digital wallet checkout via official Nagad gateway.',
      badge: cfg.gatewayMode === 'sandbox' ? 'Nagad Sandbox' : 'Instant Pay',
    });
  }

  if (cfg.methods.manualVerification.enabled && cfg.methods.manualVerification.visible) {
    if (cfg.methods.manualVerification.bkashEnabled) {
      options.push({
        key: 'manual-bkash',
        paymentMethod: 'bKash',
        paymentProvider: 'manual_bkash',
        paymentFlow: 'manual',
        label: 'bKash Manual Transfer (TrxID)',
        description:
          cfg.methods.manualVerification.description ||
          'Send money to our merchant bKash number and submit your TrxID.',
        badge: 'Manual Verification',
      });
    }
    if (cfg.methods.manualVerification.nagadEnabled) {
      options.push({
        key: 'manual-nagad',
        paymentMethod: 'Nagad',
        paymentProvider: 'manual_nagad',
        paymentFlow: 'manual',
        label: 'Nagad Manual Transfer (TrxID)',
        description:
          cfg.methods.manualVerification.description ||
          'Send money to our merchant Nagad number and submit your TrxID.',
        badge: 'Manual Verification',
      });
    }
  }

  return options;
}

export function canCustomerCancelOrder(order: Pick<Order, 'status'>): boolean {
  return order.status === 'Pending' || order.status === 'Confirmed';
}

export function getOrderStatusTone(status: OrderStatus): {
  bg: string;
  border: string;
  text: string;
} {
  switch (status) {
    case 'Delivered':
      return { bg: 'bg-[#F1F8F2]', border: 'border-[#C5DEC9]', text: 'text-[#2F633B]' };
    case 'Cancelled':
    case 'Returned':
      return { bg: 'bg-[#FBECEF]', border: 'border-[#DF9AA7]', text: 'text-[#9E3548]' };
    case 'Refunded':
      return { bg: 'bg-[#E9E0F2]', border: 'border-[#C9B3E0]', text: 'text-[#57243F]' };
    case 'Shipped':
    case 'Out for Delivery':
    case 'Processing':
    case 'Packed':
      return { bg: 'bg-[#FFF5EC]', border: 'border-[#E8CBAF]', text: 'text-[#875325]' };
    case 'Confirmed':
      return { bg: 'bg-[#F8DDE9]', border: 'border-[#E9A3BD]', text: 'text-[#57243F]' };
    case 'Pending':
    default:
      return { bg: 'bg-[#EDE9D0]', border: 'border-[#D7D1AE]', text: 'text-[#57243F]' };
  }
}

export function getPaymentStatusTone(status: PaymentStatus): {
  bg: string;
  border: string;
  text: string;
} {
  switch (status) {
    case 'Paid':
      return { bg: 'bg-[#F1F8F2]', border: 'border-[#C5DEC9]', text: 'text-[#2F633B]' };
    case 'Authorized':
      return { bg: 'bg-[#EEF6FB]', border: 'border-[#BDD8EB]', text: 'text-[#1F5678]' };
    case 'Failed':
    case 'Cancelled':
      return { bg: 'bg-[#FBECEF]', border: 'border-[#DF9AA7]', text: 'text-[#9E3548]' };
    case 'Refunded':
    case 'Partially Refunded':
      return { bg: 'bg-[#E9E0F2]', border: 'border-[#C9B3E0]', text: 'text-[#57243F]' };
    case 'Pending Verification':
    case 'Pending Payment':
      return { bg: 'bg-[#FFF5EC]', border: 'border-[#E8CBAF]', text: 'text-[#875325]' };
    case 'Unpaid (COD)':
    default:
      return { bg: 'bg-[#F2F0F1]', border: 'border-[#DED7DA]', text: 'text-[#57243F]' };
  }
}
