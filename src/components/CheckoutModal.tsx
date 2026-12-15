import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Tag,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../context/StoreContext';
import type { InitiateGatewayResponse } from '../services/apiClient';
import {
  DeliveryZone,
  Order,
  SavedCustomerAddress,
} from '../types/store';
import {
  BANGLADESH_DISTRICTS,
  computeZoneDeliveryQuote,
  getActiveDeliveryZones,
} from '../utils/deliveryHelpers';
import { formatBdt, isValidBangladeshPhone } from '../utils/format';
import {
  CheckoutPaymentOption,
  getAvailableCheckoutPaymentOptions,
} from '../utils/paymentHelpers';

function createCheckoutIdempotencyKey(): string {
  if (typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function') {
    return `jc_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `jc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function CheckoutModal() {
  const {
    isCheckoutOpen,
    setIsCheckoutOpen,
    hydratedCart,
    cartSubtotalBdt,
    comboSavingsBdt,
    cartValidation,
    isValidatingCart,
    selectedDeliveryZone,
    setSelectedDeliveryZone,
    revalidateCart,
    settings,
    validatePromo,
    placeOrder,
    initiateGatewayPayment,
    authorizeSandboxPayment,
    openOrderTracker,
    activeCustomer,
    registerCustomer,
    setIsAccountOpen,
  } = useStore();

  const activeZones = useMemo(() => getActiveDeliveryZones(settings), [settings]);
  const availablePaymentOptions = useMemo<CheckoutPaymentOption[]>(
    () => getAvailableCheckoutPaymentOptions(settings),
    [settings]
  );

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [deliveryZone, setDeliveryZone] = useState<DeliveryZone>(
    selectedDeliveryZone || activeZones[0]?.name || 'Inside Dhaka'
  );
  const [district, setDistrict] = useState('');
  const [areaOrUpazila, setAreaOrUpazila] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [saveAddressToBook, setSaveAddressToBook] = useState(false);
  const [addressLabel, setAddressLabel] = useState('');
  const [saveAsAccount, setSaveAsAccount] = useState(false);
  const [selectedPaymentKey, setSelectedPaymentKey] = useState<string>(
    availablePaymentOptions[0]?.key ?? 'cod'
  );
  const [paymentReference, setPaymentReference] = useState('');

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [pendingSandboxSession, setPendingSandboxSession] =
    useState<NonNullable<InitiateGatewayResponse['sandboxSession']> | null>(null);
  const [gatewayStatusMessage, setGatewayStatusMessage] = useState('');
  const [isAuthorizingGateway, setIsAuthorizingGateway] = useState(false);

  const idempotencyKeyRef = useRef<string>('');
  const cartFingerprint = useMemo(
    () =>
      hydratedCart
        .map((h) => `${h.item.productId}:${h.item.variantId}:${h.item.quantity}`)
        .sort()
        .join('|'),
    [hydratedCart]
  );

  // Reset idempotency key when cart composition changes
  useEffect(() => {
    idempotencyKeyRef.current = createCheckoutIdempotencyKey();
  }, [cartFingerprint]);

  // Keep selected delivery zone valid against admin-active zones
  useEffect(() => {
    if (activeZones.length === 0) return;
    const stillValid = activeZones.some(
      (z) => z.name.toLowerCase() === deliveryZone.toLowerCase()
    );
    if (!stillValid) {
      setDeliveryZone(activeZones[0].name);
    }
  }, [activeZones, deliveryZone]);

  // Keep selected payment method valid against owner-enabled/visible methods
  useEffect(() => {
    if (availablePaymentOptions.length === 0) return;
    if (!availablePaymentOptions.some((opt) => opt.key === selectedPaymentKey)) {
      setSelectedPaymentKey(availablePaymentOptions[0].key);
    }
  }, [availablePaymentOptions, selectedPaymentKey]);

  const selectedOption = useMemo(
    () =>
      availablePaymentOptions.find((opt) => opt.key === selectedPaymentKey) ??
      availablePaymentOptions[0] ??
      null,
    [availablePaymentOptions, selectedPaymentKey]
  );

  const validPhoneForValidation = isValidBangladeshPhone(phone) ? phone.trim() : undefined;

  // Revalidate cart prices, stock, promo, and delivery fee on open or zone/promo/phone change
  useEffect(() => {
    if (!isCheckoutOpen || confirmedOrder) return;
    void revalidateCart(
      appliedPromoCode || undefined,
      deliveryZone,
      undefined,
      validPhoneForValidation
    );
  }, [
    isCheckoutOpen,
    confirmedOrder,
    appliedPromoCode,
    deliveryZone,
    validPhoneForValidation,
    revalidateCart,
  ]);

  const savedAddressOptions = useMemo<SavedCustomerAddress[]>(() => {
    if (!activeCustomer) return [];
    if (Array.isArray(activeCustomer.addresses) && activeCustomer.addresses.length > 0) {
      return activeCustomer.addresses;
    }
    return [
      {
        id: 'primary-profile',
        label: 'Primary',
        fullName: activeCustomer.fullName,
        phone: activeCustomer.phone,
        deliveryZone: activeCustomer.savedZone,
        district: activeCustomer.savedDistrict || 'Dhaka',
        areaOrUpazila: activeCustomer.savedArea,
        streetAddress: activeCustomer.savedAddress,
        isDefault: true,
      },
    ];
  }, [activeCustomer]);

  const applySavedAddress = (addr: SavedCustomerAddress) => {
    setSelectedAddressId(addr.id);
    setFullName(addr.fullName);
    setPhone(addr.phone);
    const zoneIsActive = activeZones.some(
      (z) => z.name.toLowerCase() === addr.deliveryZone.toLowerCase()
    );
    const resolvedZone = zoneIsActive ? addr.deliveryZone : activeZones[0]?.name || addr.deliveryZone;
    setDeliveryZone(resolvedZone);
    setSelectedDeliveryZone(resolvedZone);
    setDistrict(addr.district);
    setAreaOrUpazila(addr.areaOrUpazila);
    setStreetAddress(addr.streetAddress);
    setDeliveryNote(addr.deliveryNote ?? '');
  };

  // Pre-fill from customer account if signed in when checkout opens
  useEffect(() => {
    if (!isCheckoutOpen || !activeCustomer) return;
    const defaultAddr =
      savedAddressOptions.find((a) => a.isDefault) ?? savedAddressOptions[0];
    if (defaultAddr && !streetAddress) {
      setSelectedAddressId(defaultAddr.id);
      setFullName((prev) => prev || defaultAddr.fullName);
      setPhone((prev) => prev || defaultAddr.phone);
      setEmail((prev) => prev || activeCustomer.email || '');
      const zoneIsActive = activeZones.some(
        (z) => z.name.toLowerCase() === defaultAddr.deliveryZone.toLowerCase()
      );
      if (zoneIsActive) {
        setDeliveryZone(defaultAddr.deliveryZone);
      }
      setDistrict((prev) => prev || defaultAddr.district);
      setAreaOrUpazila((prev) => prev || defaultAddr.areaOrUpazila);
      setStreetAddress((prev) => prev || defaultAddr.streetAddress);
      setDeliveryNote((prev) => prev || defaultAddr.deliveryNote || '');
    }
  }, [isCheckoutOpen, activeCustomer, savedAddressOptions, activeZones, streetAddress]);

  const promoEval = useMemo(
    () =>
      appliedPromoCode
        ? validatePromo(appliedPromoCode)
        : { valid: false, discountBdt: 0, message: '' },
    [appliedPromoCode, validatePromo]
  );

  const promoDiscountBdt =
    cartValidation && cartValidation.appliedPromoCode === appliedPromoCode
      ? cartValidation.promoDiscountBdt
      : promoEval.valid
      ? promoEval.discountBdt
      : 0;
  const effectiveSubtotalBdt = cartValidation ? cartValidation.subtotalBdt : cartSubtotalBdt;
  const effectiveComboSavingsBdt = cartValidation ? cartValidation.comboSavingsBdt : comboSavingsBdt;
  const itemSaleSavingsBdt = cartValidation?.itemSaleSavingsBdt ?? 0;
  const totalDiscountBdt = Math.min(
    effectiveSubtotalBdt,
    effectiveComboSavingsBdt + promoDiscountBdt
  );
  const netSubtotal = Math.max(0, effectiveSubtotalBdt - totalDiscountBdt);
  const deliveryQuote = computeZoneDeliveryQuote(settings, netSubtotal, deliveryZone);
  const deliveryFeeBdt = deliveryQuote.feeBdt;
  const totalBdt = netSubtotal + deliveryFeeBdt;

  useEffect(() => {
    if (!appliedPromoCode || !cartValidation) return;
    if (cartValidation.appliedPromoCode === appliedPromoCode && cartValidation.promoDiscountBdt > 0) {
      setPromoFeedback({
        ok: true,
        text:
          cartValidation.promoMessage ||
          `${appliedPromoCode} applied (-${formatBdt(cartValidation.promoDiscountBdt)})`,
      });
    } else if (cartValidation.promoValid === false && cartValidation.promoMessage) {
      setPromoFeedback({
        ok: false,
        text: cartValidation.promoMessage,
      });
    }
  }, [appliedPromoCode, cartValidation]);

  if (!isCheckoutOpen) return null;

  const closeModal = () => {
    setIsCheckoutOpen(false);
    setConfirmedOrder(null);
    setPendingSandboxSession(null);
    setGatewayStatusMessage('');
    setFormError('');
    idempotencyKeyRef.current = createCheckoutIdempotencyKey();
  };

  const handleApplyPromo = async () => {
    const cleaned = promoInput.trim().toUpperCase();
    if (!cleaned) {
      setAppliedPromoCode('');
      setPromoFeedback(null);
      await revalidateCart(undefined, deliveryZone, undefined, validPhoneForValidation);
      return;
    }

    const serverValidation = await revalidateCart(
      cleaned,
      deliveryZone,
      undefined,
      validPhoneForValidation
    );
    if (serverValidation) {
      if (serverValidation.promoValid === false || serverValidation.promoDiscountBdt <= 0) {
        setAppliedPromoCode('');
        setPromoFeedback({
          ok: false,
          text: serverValidation.promoMessage || 'Coupon is not eligible for this order.',
        });
        return;
      }

      setAppliedPromoCode(cleaned);
      setPromoFeedback({
        ok: true,
        text:
          serverValidation.promoMessage ||
          `${cleaned} applied (-${formatBdt(serverValidation.promoDiscountBdt)})`,
      });
      return;
    }

    // Fallback to client evaluation only if server revalidation is unreachable
    const clientCheck = validatePromo(cleaned);
    if (!clientCheck.valid) {
      setAppliedPromoCode('');
      setPromoFeedback({ ok: false, text: clientCheck.message });
      return;
    }

    setAppliedPromoCode(cleaned);
    setPromoFeedback({
      ok: true,
      text: clientCheck.message || `${cleaned} applied (-${formatBdt(clientCheck.discountBdt)})`,
    });
  };

  const handleRemovePromo = async () => {
    setPromoInput('');
    setAppliedPromoCode('');
    setPromoFeedback(null);
    await revalidateCart(undefined, deliveryZone, undefined, validPhoneForValidation);
  };

  const startOnlinePaymentSession = async (
    order: Order,
    provider: 'sslcommerz' | 'bkash' | 'nagad'
  ) => {
    setGatewayStatusMessage('');
    const initRes = await initiateGatewayPayment(order.id, provider);
    if (!initRes.ok) {
      setGatewayStatusMessage(initRes.error);
      return;
    }

    if (initRes.session.gatewayUrl) {
      window.location.assign(initRes.session.gatewayUrl);
      return;
    }

    if (initRes.session.requiresSandboxAction && initRes.session.sandboxSession) {
      setPendingSandboxSession(initRes.session.sandboxSession);
    }
  };

  const handleSandboxOutcome = async (outcome: 'Paid' | 'Failed' | 'Cancelled') => {
    if (!pendingSandboxSession || isAuthorizingGateway) return;
    setIsAuthorizingGateway(true);
    setGatewayStatusMessage('');
    try {
      const res = await authorizeSandboxPayment({
        transactionId: pendingSandboxSession.transactionId,
        orderId: pendingSandboxSession.orderId,
        provider: pendingSandboxSession.provider,
        initSignature: pendingSandboxSession.initSignature,
        outcome,
        cancelOrderOnFailure: false,
        failureReason:
          outcome === 'Failed'
            ? 'Payment declined during gateway authorization.'
            : outcome === 'Cancelled'
            ? 'Customer cancelled payment at gateway screen.'
            : undefined,
      });

      if (!res.ok) {
        setGatewayStatusMessage(res.error);
        return;
      }

      setConfirmedOrder(res.order);
      if (res.order.paymentStatus === 'Paid') {
        setPendingSandboxSession(null);
        setGatewayStatusMessage('');
      } else {
        setPendingSandboxSession(null);
        setGatewayStatusMessage(
          res.order.paymentStatus === 'Cancelled'
            ? 'Payment was cancelled at the gateway. Your order stays reserved so you can retry payment anytime.'
            : 'Online payment could not be authorized. You can retry payment or inspect your order.'
        );
      }
    } finally {
      setIsAuthorizingGateway(false);
    }
  };

  const handleRetryGateway = async () => {
    if (!confirmedOrder || isAuthorizingGateway) return;
    const provider =
      confirmedOrder.paymentProvider === 'sslcommerz' ||
      confirmedOrder.paymentProvider === 'bkash' ||
      confirmedOrder.paymentProvider === 'nagad'
        ? confirmedOrder.paymentProvider
        : confirmedOrder.paymentMethod === 'SSLCOMMERZ'
        ? 'sslcommerz'
        : confirmedOrder.paymentMethod === 'bKash'
        ? 'bkash'
        : 'nagad';

    setIsAuthorizingGateway(true);
    try {
      await startOnlinePaymentSession(confirmedOrder, provider);
    } finally {
      setIsAuthorizingGateway(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    if (!selectedOption) {
      setFormError('No payment methods are currently enabled. Please contact store support.');
      return;
    }
    if (fullName.trim().length < 2) {
      setFormError('Please enter the recipient full name.');
      return;
    }
    if (!isValidBangladeshPhone(phone)) {
      setFormError('Please enter a valid Bangladesh mobile number (e.g. 01712345678).');
      return;
    }
    if (district.trim().length < 2) {
      setFormError('Please enter your delivery district.');
      return;
    }
    if (areaOrUpazila.trim().length < 2 || streetAddress.trim().length < 5) {
      setFormError('Please provide your area/upazila and complete delivery address.');
      return;
    }
    if (selectedOption.paymentFlow === 'manual' && paymentReference.trim().length < 5) {
      setFormError(
        `Please enter your ${selectedOption.paymentMethod} Transaction ID (minimum 5 characters).`
      );
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createCheckoutIdempotencyKey();
    }

    setIsSubmitting(true);
    try {
      // Server-side revalidation before order creation
      const latestValidation = await revalidateCart(
        appliedPromoCode || undefined,
        deliveryZone,
        undefined,
        validPhoneForValidation
      );
      if (latestValidation && latestValidation.items.length === 0) {
        setFormError(
          latestValidation.warnings[0] ||
            'Items in your bag are out of stock. Please review your bag.'
        );
        return;
      }

      if (!activeCustomer && saveAsAccount) {
        await registerCustomer({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          savedZone: deliveryZone,
          savedDistrict: district.trim(),
          savedArea: areaOrUpazila.trim(),
          savedAddress: streetAddress.trim(),
        });
      }

      const combinedArea = `${areaOrUpazila.trim()}, ${district.trim()}`;
      const res = await placeOrder({
        customer: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          deliveryZone,
          district: district.trim(),
          areaOrUpazila: areaOrUpazila.trim(),
          areaOrDistrict: combinedArea,
          streetAddress: streetAddress.trim(),
          deliveryNote: deliveryNote.trim() || undefined,
        },
        idempotencyKey: idempotencyKeyRef.current,
        saveAddress: Boolean(activeCustomer && saveAddressToBook),
        addressLabel: addressLabel.trim() || undefined,
        paymentMethod: selectedOption.paymentMethod,
        paymentFlow: selectedOption.paymentFlow,
        paymentProvider: selectedOption.paymentProvider,
        paymentReference:
          selectedOption.paymentFlow === 'manual'
            ? paymentReference.trim() || undefined
            : undefined,
        promoCode: appliedPromoCode || undefined,
      });

      if (!res.ok) {
        setFormError(res.error);
        return;
      }

      setConfirmedOrder(res.order);
      idempotencyKeyRef.current = createCheckoutIdempotencyKey();

      if (
        selectedOption.paymentFlow === 'gateway' &&
        (selectedOption.paymentProvider === 'sslcommerz' ||
          selectedOption.paymentProvider === 'bkash' ||
          selectedOption.paymentProvider === 'nagad')
      ) {
        await startOnlinePaymentSession(res.order, selectedOption.paymentProvider);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout"
    >
      <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-xs font-medium text-[var(--jc-accent)]">Juniha Care Checkout</p>
            <h2 className="font-editorial text-2xl font-semibold text-[#57243F]">
              {pendingSandboxSession
                ? 'Complete Online Payment'
                : confirmedOrder
                ? 'Order Confirmation'
                : 'Delivery & Payment Details'}
            </h2>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close checkout"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:bg-[#F2F0F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {confirmedOrder && pendingSandboxSession ? (
          <div className="p-6 sm:p-8">
            <div className="mx-auto max-w-lg rounded-2xl border border-[#E9DCE2] bg-white p-6 sm:p-8">
              <div className="flex items-center justify-between border-b border-[#F2F0F1] pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--jc-accent)]">
                      {pendingSandboxSession.provider === 'sslcommerz'
                        ? 'SSLCOMMERZ Sandbox Gateway'
                        : pendingSandboxSession.provider === 'bkash'
                        ? 'bKash Sandbox Wallet'
                        : 'Nagad Sandbox Wallet'}
                    </p>
                    <p className="text-xs text-[#754C62]">
                      Order {confirmedOrder.id} · Server-Verified Session
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#EDE9D0] px-2.5 py-1 text-[10px] font-semibold text-[#57243F]">
                  SANDBOX
                </span>
              </div>

              <div className="mt-5 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-[#754C62]">Merchant</span>
                  <span className="font-semibold text-[#57243F]">{settings.storeName}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#754C62]">Gateway Session ID</span>
                  <span className="font-mono text-[#57243F]">
                    {pendingSandboxSession.gatewaySessionId}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-[#E9DCE2] pt-2 text-base font-bold text-[#57243F]">
                  <span>Amount Due</span>
                  <span className="tabular-nums">{formatBdt(pendingSandboxSession.amountBdt)}</span>
                </div>
              </div>

              {gatewayStatusMessage && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-[#E9A3BD] bg-[var(--jc-accent-wash)] px-4 py-3 text-xs font-medium text-[#8C223D]"
                >
                  {gatewayStatusMessage}
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  disabled={isAuthorizingGateway}
                  onClick={() => void handleSandboxOutcome('Paid')}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--jc-accent)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {isAuthorizingGateway
                      ? 'Verifying Payment...'
                      : `Authorize & Pay ${formatBdt(pendingSandboxSession.amountBdt)}`}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isAuthorizingGateway}
                    onClick={() => void handleSandboxOutcome('Failed')}
                    className="min-h-[40px] rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 text-xs font-semibold text-[#9E3548] hover:bg-[#F7DCE2] disabled:opacity-50"
                  >
                    Simulate Failed Payment
                  </button>
                  <button
                    type="button"
                    disabled={isAuthorizingGateway}
                    onClick={() => void handleSandboxOutcome('Cancelled')}
                    className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:bg-[#F2F0F1] disabled:opacity-50"
                  >
                    Cancel Payment
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : confirmedOrder ? (
          <div className="p-6 sm:p-8">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-6 text-center sm:p-8">
              <div
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
                  confirmedOrder.paymentStatus === 'Failed' ||
                  confirmedOrder.paymentStatus === 'Cancelled'
                    ? 'bg-[#FBECEF] text-[#9E3548]'
                    : 'bg-[var(--jc-accent-wash)] text-[var(--jc-accent)]'
                }`}
              >
                {confirmedOrder.paymentStatus === 'Failed' ||
                confirmedOrder.paymentStatus === 'Cancelled' ? (
                  <XCircle className="h-7 w-7" />
                ) : (
                  <CheckCircle2 className="h-7 w-7" />
                )}
              </div>
              <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-[var(--jc-accent)]">
                ORDER {confirmedOrder.id} ·{' '}
                {confirmedOrder.paymentStatus === 'Paid'
                  ? 'PAID & CONFIRMED'
                  : confirmedOrder.paymentStatus === 'Failed' ||
                    confirmedOrder.paymentStatus === 'Cancelled'
                  ? `PAYMENT ${confirmedOrder.paymentStatus.toUpperCase()}`
                  : confirmedOrder.paymentFlow === 'gateway'
                  ? 'AWAITING PAYMENT'
                  : 'CONFIRMED'}
              </p>
              <h3 className="font-editorial mt-1 text-3xl font-semibold text-[#57243F]">
                Thank you, {confirmedOrder.customer.fullName}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#754C62]">
                {gatewayStatusMessage ||
                  (confirmedOrder.paymentStatus === 'Paid'
                    ? 'Your online payment has been verified and your order is confirmed for dispatch.'
                    : 'We have received your order and reserved your batch-verified stock. Track fulfillment and payment anytime using your Order ID and mobile number.')}
              </p>

              <div className="mx-auto mt-6 max-w-md rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4 text-left text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-[#754C62]">Recipient Phone</span>
                  <span className="font-semibold text-[#57243F] tabular-nums">
                    {confirmedOrder.customer.phone}
                  </span>
                </div>
                <div className="flex justify-between gap-4 py-1">
                  <span className="text-[#754C62]">Delivery Destination</span>
                  <span className="text-right font-semibold text-[#57243F]">
                    {confirmedOrder.customer.deliveryZone} ·{' '}
                    {confirmedOrder.customer.areaOrUpazila && confirmedOrder.customer.district
                      ? `${confirmedOrder.customer.areaOrUpazila}, ${confirmedOrder.customer.district}`
                      : confirmedOrder.customer.areaOrDistrict}
                  </span>
                </div>
                {confirmedOrder.deliveryEstimate && (
                  <div className="flex justify-between py-1">
                    <span className="text-[#754C62]">Estimated Delivery</span>
                    <span className="font-semibold text-[#57243F]">
                      {confirmedOrder.deliveryEstimate}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-1">
                  <span className="text-[#754C62]">Payment Method</span>
                  <span className="font-semibold text-[#57243F]">
                    {confirmedOrder.paymentMethod} · {confirmedOrder.paymentStatus}
                  </span>
                </div>
                {confirmedOrder.paymentReference && (
                  <div className="flex justify-between py-1">
                    <span className="text-[#754C62]">Payment Reference</span>
                    <span className="font-mono font-semibold text-[#57243F]">
                      {confirmedOrder.paymentReference}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex justify-between border-t border-[#E9DCE2] pt-2 text-sm font-bold text-[#57243F]">
                  <span>Total Amount</span>
                  <span className="tabular-nums">{formatBdt(confirmedOrder.totalBdt)}</span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {confirmedOrder.paymentFlow === 'gateway' &&
                  (confirmedOrder.paymentStatus === 'Pending Payment' ||
                    confirmedOrder.paymentStatus === 'Failed' ||
                    confirmedOrder.paymentStatus === 'Cancelled') && (
                    <button
                      type="button"
                      disabled={isAuthorizingGateway}
                      onClick={() => void handleRetryGateway()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#57243F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>
                        {isAuthorizingGateway ? 'Connecting...' : 'Retry Online Payment'}
                      </span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => {
                    const id = confirmedOrder.id;
                    const phoneNum = confirmedOrder.customer.phone;
                    closeModal();
                    openOrderTracker(id, phoneNum);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--jc-accent)] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[var(--jc-accent-hover)]"
                >
                  <Truck className="h-4 w-4" />
                  <span>Track Order {confirmedOrder.id}</span>
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E9DCE2] bg-white px-5 py-2.5 text-sm font-medium text-[#57243F] hover:bg-[#F2F0F1]"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 p-5 sm:p-7 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E9A3BD] bg-[var(--jc-accent-wash)] px-4 py-3 text-xs font-medium text-[#8C223D]"
                >
                  {formError}
                </div>
              )}

              {cartValidation && cartValidation.warnings.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-[#E9A3BD] bg-[#FFF4EA] px-4 py-3 text-xs text-[#8C223D]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
                  <div className="space-y-1">
                    {cartValidation.warnings.map((w, idx) => (
                      <p key={idx}>{w}</p>
                    ))}
                  </div>
                </div>
              )}

              {/* Guest or Customer Account Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DCE2] bg-white px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-[#57243F]">
                  <User className="h-4 w-4 text-[var(--jc-accent)]" />
                  {activeCustomer ? (
                    <span>
                      Checking out as <strong>{activeCustomer.fullName}</strong>
                    </span>
                  ) : (
                    <span>Checking out as Guest · No account required</span>
                  )}
                </div>
                {!activeCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCheckoutOpen(false);
                      setIsAccountOpen(true);
                    }}
                    className="font-semibold text-[var(--jc-accent)] hover:underline"
                  >
                    Sign in to existing account
                  </button>
                )}
              </div>

              {/* Saved Addresses Quick Selector for Signed-In Customers */}
              {activeCustomer && savedAddressOptions.length > 0 && (
                <div className="rounded-2xl border border-[#E9DCE2] bg-white p-4">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                      <MapPin className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                      <span>Saved Delivery Addresses</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAddressId('custom');
                        setStreetAddress('');
                        setDeliveryNote('');
                      }}
                      className="text-[11px] font-semibold text-[var(--jc-accent)] hover:underline"
                    >
                      + Use another address
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {savedAddressOptions.map((addr) => {
                      const active = selectedAddressId === addr.id;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => applySavedAddress(addr)}
                          className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                            active
                              ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)]/60'
                              : 'border-[#E9DCE2] bg-[#FFF9F5] hover:border-[#C9B3AB]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#57243F]">
                              {addr.label || 'Saved Address'}
                            </span>
                            {addr.isDefault && (
                              <span className="rounded bg-[#EDE9D0] px-1.5 py-0.5 text-[10px] font-medium text-[#57243F]">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-[#57243F]">{addr.streetAddress}</p>
                          <p className="truncate text-[11px] text-[#754C62]">
                            {addr.areaOrUpazila}, {addr.district} · {addr.deliveryZone}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <h3 className="text-sm font-semibold text-[#57243F]">1. Contact &amp; Shipping</h3>
                <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Tasnim Rahman"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Bangladesh Mobile *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm tabular-nums focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Delivery Zone *
                    </label>
                    <select
                      value={deliveryZone}
                      onChange={(e) => {
                        setDeliveryZone(e.target.value);
                        setSelectedDeliveryZone(e.target.value);
                      }}
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    >
                      {activeZones.map((zone) => (
                        <option key={zone.id} value={zone.name}>
                          {zone.name} ({formatBdt(zone.feeBdt)})
                          {zone.estimatedDelivery ? ` · ${zone.estimatedDelivery}` : ''}
                        </option>
                      ))}
                    </select>
                    {(deliveryQuote.estimatedDelivery || deliveryQuote.instructions) && (
                      <p className="mt-1.5 text-[11px] text-[#754C62]">
                        {deliveryQuote.estimatedDelivery ? (
                          <strong className="text-[#57243F]">
                            Est. {deliveryQuote.estimatedDelivery}
                          </strong>
                        ) : null}
                        {deliveryQuote.estimatedDelivery && deliveryQuote.instructions ? ' · ' : ''}
                        {deliveryQuote.instructions}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      District *
                    </label>
                    <input
                      type="text"
                      list="jc-bd-districts"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="e.g. Dhaka, Chattogram, Sylhet"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                    <datalist id="jc-bd-districts">
                      {BANGLADESH_DISTRICTS.map((dist) => (
                        <option key={dist} value={dist} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Area / Upazila *
                    </label>
                    <input
                      type="text"
                      required
                      value={areaOrUpazila}
                      onChange={(e) => setAreaOrUpazila(e.target.value)}
                      placeholder="e.g. Banani, Uttara, Halishahar"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Full Delivery Address (House, Road, Flat, Landmark) *
                    </label>
                    <input
                      type="text"
                      required
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder="House, Road, Flat number, Landmark"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#754C62]">
                      Delivery Instructions (Optional)
                    </label>
                    <input
                      type="text"
                      value={deliveryNote}
                      onChange={(e) => setDeliveryNote(e.target.value)}
                      placeholder="e.g. Call upon arrival at gate"
                      className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-sm focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {activeCustomer ? (
                    <div className="space-y-2 sm:col-span-2">
                      <label className="inline-flex items-center gap-2 text-xs text-[#57243F]">
                        <input
                          type="checkbox"
                          checked={saveAddressToBook}
                          onChange={(e) => setSaveAddressToBook(e.target.checked)}
                          className="h-4 w-4 accent-[var(--jc-accent)]"
                        />
                        <span>Save this address to my address book for future orders</span>
                      </label>
                      {saveAddressToBook && (
                        <input
                          type="text"
                          value={addressLabel}
                          onChange={(e) => setAddressLabel(e.target.value)}
                          placeholder="Address label (e.g. Home, Office, Mom's House)"
                          className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                        />
                      )}
                    </div>
                  ) : (
                    <label className="inline-flex items-center gap-2 text-xs text-[#57243F] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={saveAsAccount}
                        onChange={(e) => setSaveAsAccount(e.target.checked)}
                        className="h-4 w-4 accent-[var(--jc-accent)]"
                      />
                      <span>Save my details as a Juniha Care customer account</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                    <CreditCard className="h-4 w-4 text-[var(--jc-accent)]" />
                    <span>2. Payment Method</span>
                  </h3>
                  <span className="text-[11px] text-[#754C62]">
                    {availablePaymentOptions.length} option
                    {availablePaymentOptions.length === 1 ? '' : 's'} available
                  </span>
                </div>

                {availablePaymentOptions.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-[#DF9AA7] bg-[#FBECEF] p-3 text-xs text-[#9E3548]">
                    All checkout payment options are currently paused by the store administrator.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {availablePaymentOptions.map((option) => {
                      const active = selectedOption?.key === option.key;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          onClick={() => setSelectedPaymentKey(option.key)}
                          className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)]/55'
                              : 'border-[#E9DCE2] bg-[#FFF9F5] hover:border-[#C9B3AB]'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-[#57243F]">
                                {option.label}
                              </span>
                              <span className="rounded bg-[#EDE9D0] px-2 py-0.5 text-[10px] font-semibold text-[#57243F]">
                                {option.badge}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#754C62]">
                              {option.description}
                            </p>
                          </div>
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                              active
                                ? 'border-[var(--jc-accent)] bg-[var(--jc-accent)]'
                                : 'border-[#C9B3AB] bg-white'
                            }`}
                          >
                            {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedOption?.paymentFlow === 'cod' && (
                  <p className="mt-3 rounded-lg bg-[#F2F0F1] p-3 text-xs leading-relaxed text-[#57243F]">
                    Pay <strong className="tabular-nums">{formatBdt(totalBdt)}</strong> in cash
                    directly to our delivery partner upon inspecting your sealed parcel.
                  </p>
                )}

                {selectedOption?.paymentFlow === 'gateway' && (
                  <div className="mt-3 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs leading-relaxed text-[#57243F]">
                    <p className="font-semibold">
                      Secure Online Gateway Checkout ({selectedOption.paymentMethod})
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#754C62]">
                      After confirming your order details, you will authorize{' '}
                      <strong className="tabular-nums text-[#57243F]">
                        {formatBdt(totalBdt)}
                      </strong>{' '}
                      through a server-verified payment session. Payment is confirmed strictly upon
                      gateway verification.
                    </p>
                  </div>
                )}

                {selectedOption?.paymentFlow === 'manual' && (
                  <div className="mt-3 space-y-2.5 rounded-lg bg-[#F2F0F1] p-3.5 text-xs text-[#57243F]">
                    <p>
                      Send <strong className="tabular-nums">{formatBdt(totalBdt)}</strong> via{' '}
                      <strong>{selectedOption.paymentMethod} Payment</strong> to{' '}
                      <span className="font-mono font-semibold text-[#57243F]">
                        {selectedOption.paymentMethod === 'bKash'
                          ? settings.bkashMerchantNumber
                          : settings.nagadMerchantNumber}
                      </span>
                      , then enter your Transaction ID below for staff verification:
                    </p>
                    <input
                      type="text"
                      required
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder={`Enter ${selectedOption.paymentMethod} TrxID (e.g. BK9X4821M)`}
                      className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-white px-3 font-mono text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="sticky top-20 rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#57243F]">Order Summary</h3>
                  {isValidatingCart && (
                    <span className="text-[11px] text-[#754C62]">Verifying stock...</span>
                  )}
                </div>

                <ul className="mt-4 max-h-60 space-y-3 overflow-y-auto border-b border-[#F2F0F1] pb-4">
                  {hydratedCart.map(({ item, product, variant, lineTotalBdt }) => {
                    const validatedLine = cartValidation?.lines.find(
                      (line) =>
                        line.productId === item.productId && line.variantId === item.variantId
                    );
                    const unitEffective =
                      validatedLine?.unitEffectivePriceBdt ??
                      Math.round(lineTotalBdt / Math.max(1, item.quantity));
                    const unitRegular =
                      validatedLine?.unitRegularPriceBdt ?? variant.compareAtBdt ?? unitEffective;
                    const hasDiscount = unitRegular > unitEffective;

                    return (
                      <li
                        key={`${item.productId}-${item.variantId}`}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#57243F]">{product.name}</p>
                          <p className="text-[#754C62]">
                            {variant.label} · Qty {item.quantity} ×{' '}
                            <span className="tabular-nums">{formatBdt(unitEffective)}</span>
                            {hasDiscount && (
                              <span className="ml-1 text-[11px] text-[#8A6779] line-through tabular-nums">
                                {formatBdt(unitRegular)}
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold text-[#57243F] tabular-nums">
                          {formatBdt(validatedLine?.lineTotalBdt ?? lineTotalBdt)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-4">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#754C62]">
                    <Tag className="h-3.5 w-3.5 text-[var(--jc-accent)]" aria-hidden="true" />
                    <span>Promo Code (Try GLOW10)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="Enter code"
                      className="min-h-[40px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs uppercase focus:border-[var(--jc-accent)] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleApplyPromo()}
                      className="min-h-[40px] rounded-lg border border-[#57243F] px-3.5 text-xs font-semibold text-[#57243F] hover:bg-[#57243F] hover:text-white"
                    >
                      Apply
                    </button>
                    {appliedPromoCode && (
                      <button
                        type="button"
                        onClick={() => void handleRemovePromo()}
                        className="min-h-[40px] rounded-lg border border-[#E9DCE2] px-2.5 text-xs font-medium text-[#754C62] hover:bg-[#F2F0F1] hover:text-[#57243F]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {promoFeedback && (
                    <p
                      className={`mt-1.5 text-xs ${
                        promoFeedback.ok ? 'text-[#3F6A4F]' : 'text-[#9E3548]'
                      }`}
                    >
                      {promoFeedback.text}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-[#F2F0F1] pt-4 text-xs">
                  <div className="flex justify-between text-[#754C62]">
                    <span>Subtotal</span>
                    <span className="font-medium text-[#57243F] tabular-nums">
                      {formatBdt(effectiveSubtotalBdt)}
                    </span>
                  </div>
                  {itemSaleSavingsBdt > 0 && (
                    <div className="flex justify-between text-[#3F6A4F]">
                      <span>Item Sale Savings</span>
                      <span className="font-semibold tabular-nums">
                        -{formatBdt(itemSaleSavingsBdt)}
                      </span>
                    </div>
                  )}
                  {effectiveComboSavingsBdt > 0 && (
                    <div className="flex justify-between text-[#3F6A4F]">
                      <span>Combo Bundle Savings</span>
                      <span className="font-semibold tabular-nums">
                        -{formatBdt(effectiveComboSavingsBdt)}
                      </span>
                    </div>
                  )}
                  {promoDiscountBdt > 0 && (
                    <div className="flex justify-between text-[#3F6A4F]">
                      <span>Coupon Discount ({appliedPromoCode})</span>
                      <span className="font-semibold tabular-nums">
                        -{formatBdt(promoDiscountBdt)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#754C62]">
                    <span>
                      Delivery ({deliveryQuote.zoneName}
                      {deliveryQuote.estimatedDelivery ? ` · ${deliveryQuote.estimatedDelivery}` : ''}
                      )
                    </span>
                    <span className="font-medium text-[#57243F] tabular-nums">
                      {deliveryFeeBdt === 0 ? 'Complimentary' : formatBdt(deliveryFeeBdt)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E9DCE2] pt-3 text-base font-bold text-[#57243F]">
                    <span>Payable Total</span>
                    <span className="tabular-nums">{formatBdt(totalBdt)}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    hydratedCart.length === 0 ||
                    isSubmitting ||
                    isValidatingCart ||
                    availablePaymentOptions.length === 0
                  }
                  className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--jc-accent)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--jc-accent-hover)] disabled:bg-[#D8CDD0]"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? 'Creating Order...'
                      : selectedOption?.paymentFlow === 'gateway'
                      ? `Continue to ${selectedOption.paymentMethod} · ${formatBdt(totalBdt)}`
                      : `Confirm Order · ${formatBdt(totalBdt)}`}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
