import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  Package,
  Phone,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { ApiError, apiClient, InitiateGatewayResponse } from '../services/apiClient';
import { Order, OrderStatus } from '../types/store';
import { formatBdt, formatDateTime, isValidBangladeshPhone } from '../utils/format';
import {
  canCustomerCancelOrder,
  getOrderStatusTone,
  getPaymentStatusTone,
} from '../utils/paymentHelpers';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';

const FULFILLMENT_STEPS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
];

function resolveFulfillmentStepIndex(status: OrderStatus): number {
  if (status === 'Packed') return 2;
  if (status === 'Out for Delivery') return 3;
  return FULFILLMENT_STEPS.indexOf(status);
}

export function OrderTrackerView() {
  const {
    recentOrderIds,
    trackedOrderQuery,
    setTrackedOrderQuery,
    trackedOrderPhone,
    setTrackedOrderPhone,
    activeCustomer,
    initiateGatewayPayment,
    authorizeSandboxPayment,
    cancelCustomerOrder,
  } = useStore();

  const [inputOrderId, setInputOrderId] = useState(trackedOrderQuery);
  const [inputPhone, setInputPhone] = useState(
    trackedOrderPhone || activeCustomer?.phone || ''
  );
  const [matchedOrder, setMatchedOrder] = useState<Order | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [needsPhoneHint, setNeedsPhoneHint] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Self-service cancellation state
  const [showCancelPanel, setShowCancelPanel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  // Gateway retry / completion state
  const [pendingSandbox, setPendingSandbox] =
    useState<NonNullable<InitiateGatewayResponse['sandboxSession']> | null>(null);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayMessage, setGatewayMessage] = useState('');

  const performVerifiedLookup = useCallback(async (orderId: string, phone: string) => {
    const cleanId = orderId.trim();
    const cleanPhone = phone.trim();
    setLookupError('');
    setNeedsPhoneHint(false);

    if (!cleanId) {
      setMatchedOrder(null);
      return;
    }

    if (!cleanPhone) {
      setMatchedOrder(null);
      setNeedsPhoneHint(true);
      return;
    }

    if (!isValidBangladeshPhone(cleanPhone)) {
      setMatchedOrder(null);
      setLookupError('Please enter a valid 11-digit Bangladesh mobile number (01XXXXXXXXX).');
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiClient.trackOrderVerified(cleanId, cleanPhone);
      setMatchedOrder(res.order);
      setShowCancelPanel(false);
      setCancelError('');
      setPendingSandbox(null);
      setGatewayMessage('');
    } catch (err) {
      setMatchedOrder(null);
      setLookupError(
        err instanceof ApiError
          ? err.message
          : 'Could not verify Order ID and phone number combination.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const resolvedPhone = trackedOrderPhone || activeCustomer?.phone || '';
    setInputOrderId(trackedOrderQuery);
    if (resolvedPhone && !inputPhone) {
      setInputPhone(resolvedPhone);
    }
    if (trackedOrderQuery && resolvedPhone) {
      void performVerifiedLookup(trackedOrderQuery, resolvedPhone);
    } else if (trackedOrderQuery && !resolvedPhone) {
      setMatchedOrder(null);
      setNeedsPhoneHint(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackedOrderQuery, trackedOrderPhone, activeCustomer?.phone]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = inputOrderId.trim();
    const cleanPhone = inputPhone.trim();
    setTrackedOrderQuery(cleanId);
    setTrackedOrderPhone(cleanPhone);
    void performVerifiedLookup(cleanId, cleanPhone);
  };

  const quickSelectOrder = (id: string) => {
    setInputOrderId(id);
    setTrackedOrderQuery(id);
    const phoneToUse = inputPhone.trim() || activeCustomer?.phone || '';
    if (phoneToUse) {
      setInputPhone(phoneToUse);
      setTrackedOrderPhone(phoneToUse);
      void performVerifiedLookup(id, phoneToUse);
    } else {
      setMatchedOrder(null);
      setLookupError('');
      setNeedsPhoneHint(true);
    }
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedOrder || isCancelling) return;
    setCancelError('');
    if (cancelReason.trim().length < 3) {
      setCancelError('Please provide a short reason for cancellation (min 3 characters).');
      return;
    }
    setIsCancelling(true);
    try {
      const res = await cancelCustomerOrder(
        matchedOrder.id,
        inputPhone.trim() || matchedOrder.customer.phone,
        cancelReason.trim()
      );
      if (!res.ok) {
        setCancelError(res.error);
        return;
      }
      setMatchedOrder(res.order);
      setShowCancelPanel(false);
      setCancelReason('');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleStartGatewayPayment = async () => {
    if (!matchedOrder || gatewayBusy) return;
    const provider =
      matchedOrder.paymentProvider === 'sslcommerz' ||
      matchedOrder.paymentProvider === 'bkash' ||
      matchedOrder.paymentProvider === 'nagad'
        ? matchedOrder.paymentProvider
        : matchedOrder.paymentMethod === 'SSLCOMMERZ'
        ? 'sslcommerz'
        : matchedOrder.paymentMethod === 'bKash'
        ? 'bkash'
        : 'nagad';

    setGatewayBusy(true);
    setGatewayMessage('');
    try {
      const initRes = await initiateGatewayPayment(matchedOrder.id, provider);
      if (!initRes.ok) {
        setGatewayMessage(initRes.error);
        return;
      }
      if (initRes.session.gatewayUrl) {
        window.location.assign(initRes.session.gatewayUrl);
        return;
      }
      if (initRes.session.requiresSandboxAction && initRes.session.sandboxSession) {
        setPendingSandbox(initRes.session.sandboxSession);
      }
    } finally {
      setGatewayBusy(false);
    }
  };

  const handleAuthorizeSandbox = async (outcome: 'Paid' | 'Failed' | 'Cancelled') => {
    if (!pendingSandbox || gatewayBusy) return;
    setGatewayBusy(true);
    setGatewayMessage('');
    try {
      const res = await authorizeSandboxPayment({
        transactionId: pendingSandbox.transactionId,
        orderId: pendingSandbox.orderId,
        provider: pendingSandbox.provider,
        initSignature: pendingSandbox.initSignature,
        outcome,
        cancelOrderOnFailure: false,
      });
      if (!res.ok) {
        setGatewayMessage(res.error);
        return;
      }
      setMatchedOrder(res.order);
      setPendingSandbox(null);
      if (res.order.paymentStatus !== 'Paid') {
        setGatewayMessage(
          `Payment ${res.order.paymentStatus.toLowerCase()}. You may retry payment anytime.`
        );
      }
    } finally {
      setGatewayBusy(false);
    }
  };

  const currentStepIdx = matchedOrder
    ? resolveFulfillmentStepIndex(matchedOrder.status)
    : -1;
  const orderTone = matchedOrder ? getOrderStatusTone(matchedOrder.status) : null;
  const paymentTone = matchedOrder ? getPaymentStatusTone(matchedOrder.paymentStatus) : null;
  const canRetryOnlinePayment =
    matchedOrder &&
    matchedOrder.status !== 'Cancelled' &&
    matchedOrder.status !== 'Returned' &&
    matchedOrder.status !== 'Refunded' &&
    matchedOrder.paymentFlow === 'gateway' &&
    (matchedOrder.paymentStatus === 'Pending Payment' ||
      matchedOrder.paymentStatus === 'Failed' ||
      matchedOrder.paymentStatus === 'Cancelled');

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="max-w-2xl print:hidden">
        <p className="text-xs font-medium text-[var(--jc-accent)]">
          Verified Fulfillment &amp; Payment Lookup
        </p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[#57243F] sm:text-5xl">
          Track Your Juniha Care Order
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#754C62]">
          Enter your Order ID (for example <span className="font-mono">JC-1042</span>) together
          with the mobile number used at checkout to securely view live order status, payment status,
          and receipts.
        </p>
      </div>

      {/* Dual-Field Verified Lookup Bar */}
      <Card className="mt-6 p-4 sm:p-5 print:hidden">
        <form onSubmit={handleLookup}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#754C62]"
                aria-hidden="true"
              />
              <Input
                type="text"
                required
                value={inputOrderId}
                onChange={(e) => setInputOrderId(e.target.value)}
                placeholder="Order ID (e.g. JC-1042)"
                aria-label="Order ID"
                className="min-h-[44px] pr-3 pl-10 text-sm font-mono uppercase"
              />
            </div>
            <div className="relative sm:col-span-5">
              <Phone
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#754C62]"
                aria-hidden="true"
              />
              <Input
                type="tel"
                required
                value={inputPhone}
                onChange={(e) => setInputPhone(e.target.value)}
                placeholder="Checkout Mobile (017XXXXXXXX)"
                aria-label="Checkout Mobile Number"
                className="min-h-[44px] pr-3 pl-10 text-sm tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="lg" className="min-h-[44px] w-full whitespace-nowrap">
                {isLoading ? 'Checking...' : 'Track'}
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#754C62]">
            <span>Recent order IDs:</span>
            {recentOrderIds.slice(0, 5).map((orderId) => (
              <button
                key={orderId}
                type="button"
                onClick={() => quickSelectOrder(orderId)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  matchedOrder?.id === orderId
                    ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[var(--jc-accent-hover)]'
                    : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F] hover:border-[var(--jc-accent)]'
                }`}
              >
                {orderId}
              </button>
            ))}
          </div>
        </form>
      </Card>

      {/* Matched Order Details */}
      {isLoading ? (
        <Card className="mt-6 px-6 py-12 text-center">
          <Package className="mx-auto h-9 w-9 text-[#E9A3BD]" aria-hidden="true" />
          <p className="mt-3 text-xs text-[#754C62]">Verifying order reference and phone...</p>
        </Card>
      ) : lookupError ? (
        <Card className="mt-6 border-[#DF9AA7] bg-[#FBECEF] px-6 py-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#9E3548]" aria-hidden="true" />
          <p className="font-editorial mt-3 text-2xl font-semibold text-[#57243F]">
            Verification Required
          </p>
          <p className="mt-1 text-xs text-[#8C223D]">{lookupError}</p>
        </Card>
      ) : needsPhoneHint && !matchedOrder ? (
        <Card className="mt-6 px-6 py-10 text-center">
          <ShieldCheck className="mx-auto h-9 w-9 text-[var(--jc-accent)]" aria-hidden="true" />
          <p className="font-editorial mt-3 text-2xl font-semibold text-[#57243F]">
            Verify Mobile Number to View Order {inputOrderId || trackedOrderQuery}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#754C62]">
            For customer privacy, enter the mobile number used during checkout above and click Track.
          </p>
        </Card>
      ) : !matchedOrder ? (
        <Card className="mt-6 px-6 py-12 text-center">
          <Package className="mx-auto h-9 w-9 text-[#E9A3BD]" aria-hidden="true" />
          <p className="font-editorial mt-3 text-2xl font-semibold text-[#57243F]">
            Enter Your Order Reference &amp; Mobile
          </p>
          <p className="mt-1 text-xs text-[#754C62]">
            Track any Juniha Care order securely using your Order ID and checkout phone number.
          </p>
        </Card>
      ) : (
        <div className="mt-6 space-y-6">
          <Card className="p-5 sm:p-7">
            <div className="flex flex-col justify-between gap-4 border-b border-[#F2F0F1] pb-5 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-xs font-semibold text-[var(--jc-accent)]">
                    ORDER {matchedOrder.id}
                  </p>
                  {orderTone && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${orderTone.bg} ${orderTone.border} ${orderTone.text}`}
                    >
                      Order: {matchedOrder.status}
                    </span>
                  )}
                  {paymentTone && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${paymentTone.bg} ${paymentTone.border} ${paymentTone.text}`}
                    >
                      Payment: {matchedOrder.paymentStatus}
                    </span>
                  )}
                </div>
                <h2 className="font-editorial mt-1.5 text-2xl font-semibold text-[#57243F] sm:text-3xl">
                  {matchedOrder.status === 'Cancelled'
                    ? 'Order Cancelled'
                    : matchedOrder.status === 'Refunded'
                    ? 'Order Refunded'
                    : matchedOrder.status === 'Returned'
                    ? 'Order Returned'
                    : `Status: ${matchedOrder.status}`}
                </h2>
                <p className="mt-1 text-xs text-[#754C62]">
                  Placed on {formatDateTime(matchedOrder.createdAt)} · Last updated{' '}
                  {formatDateTime(matchedOrder.updatedAt)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start print:hidden">
                {canCustomerCancelOrder(matchedOrder) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowCancelPanel((prev) => !prev);
                      setCancelError('');
                    }}
                    className="border-[#DF9AA7] bg-[#FBECEF] text-[#9E3548] hover:bg-[#F7DCE2]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Cancel Order</span>
                  </Button>
                )}

                <Button
                  variant="outline"
                  onClick={() => window.print()}
                  className="bg-[#FFF9F5]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print Receipt</span>
                </Button>
              </div>
            </div>

            {/* Online Payment Completion / Retry Banner */}
            {canRetryOnlinePayment && (
              <div className="mt-5 rounded-xl border border-[#E9A3BD] bg-[#FFF9F5] p-4 print:hidden">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#57243F]">
                      <CreditCard className="h-4 w-4 text-[var(--jc-accent)]" />
                      <span>
                        Online Payment ({matchedOrder.paymentMethod}) — {matchedOrder.paymentStatus}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#754C62]">
                      {gatewayMessage ||
                        'Complete your online payment to move your order smoothly into dispatch.'}
                    </p>
                  </div>
                  {!pendingSandbox && (
                    <Button
                      size="sm"
                      disabled={gatewayBusy}
                      onClick={() => void handleStartGatewayPayment()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>
                        {gatewayBusy
                          ? 'Connecting...'
                          : `Pay ${formatBdt(matchedOrder.totalBdt)} Now`}
                      </span>
                    </Button>
                  )}
                </div>

                {pendingSandbox && (
                  <div className="mt-4 rounded-xl border border-[#E9DCE2] bg-white p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#57243F]">
                        {pendingSandbox.provider.toUpperCase()} Sandbox Session (
                        {pendingSandbox.gatewaySessionId})
                      </span>
                      <span className="font-bold tabular-nums text-[#57243F]">
                        {formatBdt(pendingSandbox.amountBdt)}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={gatewayBusy}
                        onClick={() => void handleAuthorizeSandbox('Paid')}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>Authorize Payment</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={gatewayBusy}
                        onClick={() => void handleAuthorizeSandbox('Failed')}
                      >
                        Simulate Failure
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={gatewayBusy}
                        onClick={() => void handleAuthorizeSandbox('Cancelled')}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Self-Service Cancellation Drawer */}
            {showCancelPanel && canCustomerCancelOrder(matchedOrder) && (
              <form
                onSubmit={handleCancelOrder}
                className="mt-5 space-y-3 rounded-xl border border-[#DF9AA7] bg-[#FBECEF] p-4 text-xs print:hidden"
              >
                <p className="font-semibold text-[#57243F]">
                  Cancel Order {matchedOrder.id}
                </p>
                <p className="text-[11px] text-[#8C223D]">
                  Cancellation is permitted while your order is Pending or Confirmed. Once
                  cancelled, reserved stock is immediately released.
                </p>
                {cancelError && (
                  <p className="font-semibold text-[#9E3548]">{cancelError}</p>
                )}
                <Input
                  type="text"
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Reason for cancellation (e.g. Ordered wrong shade by mistake)"
                  className="bg-white text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="destructive" size="sm" disabled={isCancelling}>
                    {isCancelling ? 'Cancelling...' : 'Confirm Order Cancellation'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowCancelPanel(false)}
                  >
                    Keep Order
                  </Button>
                </div>
              </form>
            )}

            {matchedOrder.status === 'Cancelled' ||
            matchedOrder.status === 'Returned' ||
            matchedOrder.status === 'Refunded' ? (
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-[#DF9AA7] bg-[var(--jc-accent-wash)] p-4 text-xs text-[#8C223D]">
                <XCircle className="h-5 w-5 shrink-0" />
                <span>
                  {matchedOrder.status === 'Cancelled'
                    ? 'This order was cancelled and all item quantities were automatically returned to store inventory.'
                    : matchedOrder.status === 'Refunded'
                    ? `This order has been marked Refunded (${formatBdt(
                        matchedOrder.refundedAmountBdt ?? matchedOrder.totalBdt
                      )} refunded).`
                    : 'This order has a recorded product return with our store team.'}
                </span>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {FULFILLMENT_STEPS.map((step, idx) => {
                  const completed = idx <= currentStepIdx;
                  const isCurrent = idx === currentStepIdx;
                  return (
                    <div
                      key={step}
                      className={`rounded-xl border p-3 transition-colors ${
                        isCurrent
                          ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)]'
                          : completed
                          ? 'border-[#E9DCE2] bg-[#FFF9F5]'
                          : 'border-[#F2F0F1] bg-white opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-[#754C62]">
                          0{idx + 1}
                        </span>
                        {completed ? (
                          <CheckCircle2
                            className="h-4 w-4 text-[var(--jc-accent)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Truck className="h-4 w-4 text-[#E9A3BD]" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[#57243F]">{step}</p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-6 border-t border-[#F2F0F1] pt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                Fulfillment &amp; Payment Timeline
              </p>
              <ol className="mt-3 space-y-3">
                {[...matchedOrder.timeline].reverse().map((event, idx) => (
                  <li
                    key={`${event.status}-${idx}`}
                    className="flex flex-col justify-between gap-1 rounded-lg bg-[#FFF9F5] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <span className="font-semibold text-[#57243F]">{event.status}</span>
                      <span className="mx-2 text-[#E9A3BD]">·</span>
                      <span className="text-[#57243F]">{event.note}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[#754C62]">
                      {formatDateTime(event.timestamp)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <Card className="p-5 md:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                Items Ordered
              </p>
              <ul className="mt-3 divide-y divide-[#F2F0F1]">
                {matchedOrder.items.map((item) => (
                  <li
                    key={`${item.productId}-${item.variantId}`}
                    className="flex items-start justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#57243F]">{item.productName}</p>
                      <p className="text-[#754C62]">
                        {item.brand} · SKU {item.sku} · {item.variantLabel} · Qty {item.quantity}
                      </p>
                    </div>
                    <span className="font-semibold text-[#57243F] tabular-nums">
                      {formatBdt(item.lineTotalBdt)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 space-y-1.5 border-t border-[#E9DCE2] pt-3 text-xs">
                <div className="flex justify-between text-[#754C62]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatBdt(matchedOrder.subtotalBdt)}</span>
                </div>
                {matchedOrder.discountBdt > 0 && (
                  <div className="flex justify-between text-[#3F6A4F]">
                    <span>Discount {matchedOrder.promoCode ? `(${matchedOrder.promoCode})` : ''}</span>
                    <span className="tabular-nums">-{formatBdt(matchedOrder.discountBdt)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#754C62]">
                  <span>Delivery</span>
                  <span className="tabular-nums">
                    {matchedOrder.deliveryFeeBdt === 0
                      ? 'Complimentary'
                      : formatBdt(matchedOrder.deliveryFeeBdt)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-bold text-[#57243F]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatBdt(matchedOrder.totalBdt)}</span>
                </div>
                {(matchedOrder.refundedAmountBdt ?? 0) > 0 && (
                  <div className="flex justify-between text-xs font-semibold text-[#9E3548]">
                    <span>Refunded Amount</span>
                    <span className="tabular-nums">
                      -{formatBdt(matchedOrder.refundedAmountBdt ?? 0)}
                    </span>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-5 md:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#754C62]">
                Recipient &amp; Payment
              </p>
              <div className="mt-3 space-y-2.5 text-xs text-[#57243F]">
                <div>
                  <p className="text-[#754C62]">Recipient</p>
                  <p className="font-semibold text-[#57243F]">{matchedOrder.customer.fullName}</p>
                  <p className="tabular-nums">{matchedOrder.customer.phone}</p>
                </div>
                <div>
                  <p className="text-[#754C62]">Delivery Address</p>
                  <p className="font-medium text-[#57243F]">
                    {matchedOrder.customer.streetAddress}
                  </p>
                  <p>
                    {matchedOrder.customer.areaOrUpazila && matchedOrder.customer.district
                      ? `${matchedOrder.customer.areaOrUpazila}, ${matchedOrder.customer.district}`
                      : matchedOrder.customer.areaOrDistrict}{' '}
                    · {matchedOrder.customer.deliveryZone}
                  </p>
                  {matchedOrder.deliveryEstimate && (
                    <p className="text-[11px] text-[#754C62]">
                      Est. {matchedOrder.deliveryEstimate}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[#754C62]">Payment</p>
                  <p className="font-semibold text-[#57243F]">
                    {matchedOrder.paymentMethod} ({matchedOrder.paymentStatus})
                  </p>
                  {matchedOrder.paymentReference && (
                    <p className="font-mono text-[11px] text-[#754C62]">
                      Ref: {matchedOrder.paymentReference}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}
