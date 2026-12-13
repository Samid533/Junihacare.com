import {
  CheckCircle2,
  CreditCard,
  FileText,
  Lock,
  MessageSquarePlus,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { Order, OrderStatus, PaymentStatus } from '../types/store';
import { formatBdt, formatDateTime, formatShortDate } from '../utils/format';
import {
  ALL_PAYMENT_STATUSES,
  getOrderStatusTone,
  getPaymentStatusTone,
  PRIMARY_ORDER_STATUSES,
} from '../utils/paymentHelpers';

interface AdminOrderDetailModalProps {
  order: Order;
  onClose: () => void;
  onOpenReturn: (order: Order) => void;
}

export function AdminOrderDetailModal({
  order,
  onClose,
  onOpenReturn,
}: AdminOrderDetailModalProps) {
  const {
    settings,
    updateOrderStatus,
    updateOrderPaymentStatus,
    addOrderInternalNote,
    refundOrderPayment,
  } = useStore();

  const [nextOrderStatus, setNextOrderStatus] = useState<OrderStatus>(order.status);
  const [statusNote, setStatusNote] = useState('');
  const [isSavingStatus, setIsSavingStatus] = useState(false);

  const [nextPaymentStatus, setNextPaymentStatus] = useState<PaymentStatus>(order.paymentStatus);
  const [paymentRefInput, setPaymentRefInput] = useState(order.paymentReference ?? '');
  const [paymentNote, setPaymentNote] = useState('');
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  const [internalNoteInput, setInternalNoteInput] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  const alreadyRefunded = order.refundedAmountBdt ?? 0;
  const maxRefundable = Math.max(0, order.totalBdt - alreadyRefunded);

  const [refundAmount, setRefundAmount] = useState<number>(maxRefundable);
  const [refundReason, setRefundReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<string>(order.paymentMethod);
  const [refundTrxId, setRefundTrxId] = useState('');
  const [markOrderRefunded, setMarkOrderRefunded] = useState(true);
  const [isSavingRefund, setIsSavingRefund] = useState(false);

  const [invoiceOnlyView, setInvoiceOnlyView] = useState(false);

  const orderStatusOptions = useMemo<OrderStatus[]>(() => {
    if (PRIMARY_ORDER_STATUSES.includes(order.status)) {
      return PRIMARY_ORDER_STATUSES;
    }
    return [...PRIMARY_ORDER_STATUSES, order.status];
  }, [order.status]);

  const statusTone = getOrderStatusTone(order.status);
  const paymentTone = getPaymentStatusTone(order.paymentStatus);

  const handleSaveOrderStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingStatus) return;
    setIsSavingStatus(true);
    try {
      await updateOrderStatus(
        order.id,
        nextOrderStatus,
        statusNote.trim() || undefined
      );
      setStatusNote('');
    } finally {
      setIsSavingStatus(false);
    }
  };

  const handleQuickCancel = async () => {
    if (isSavingStatus || order.status === 'Cancelled') return;
    setIsSavingStatus(true);
    try {
      await updateOrderStatus(
        order.id,
        'Cancelled',
        statusNote.trim() || 'Cancelled by store administrator with stock restoration.'
      );
      setNextOrderStatus('Cancelled');
      setStatusNote('');
    } finally {
      setIsSavingStatus(false);
    }
  };

  const handleSavePaymentStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingPayment) return;
    setIsSavingPayment(true);
    try {
      const ok = await updateOrderPaymentStatus(
        order.id,
        nextPaymentStatus,
        paymentNote.trim() || undefined,
        paymentRefInput.trim() || undefined
      );
      if (ok) {
        setPaymentNote('');
      }
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleAddInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingNote || internalNoteInput.trim().length < 2) return;
    setIsSavingNote(true);
    try {
      const ok = await addOrderInternalNote(order.id, internalNoteInput.trim());
      if (ok) {
        setInternalNoteInput('');
      }
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingRefund || refundAmount <= 0 || refundReason.trim().length < 3) return;
    setIsSavingRefund(true);
    try {
      const ok = await refundOrderPayment(order.id, {
        amountBdt: Math.min(maxRefundable, Math.round(refundAmount)),
        reason: refundReason.trim(),
        method: refundMethod.trim() || undefined,
        refundTrxId: refundTrxId.trim() || undefined,
        markOrderRefunded,
      });
      if (ok) {
        setRefundReason('');
        setRefundTrxId('');
        const nextRemaining = Math.max(0, maxRefundable - Math.round(refundAmount));
        setRefundAmount(nextRemaining);
      }
    } finally {
      setIsSavingRefund(false);
    }
  };

  const hasReturnableItems =
    order.status !== 'Cancelled' &&
    order.items.some((i) => i.quantity - (i.returnedQuantity ?? 0) > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#57243F]/55 p-0 backdrop-blur-xs sm:items-center sm:p-4 print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Order details and invoice for ${order.id}`}
    >
      <div className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-t-2xl border border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl sm:rounded-2xl print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:shadow-none">
        {/* Top Chrome (Hidden when printing) */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DCE2] bg-white px-5 py-4 sm:px-7 print:hidden">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[var(--jc-accent)]">
                {order.id}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusTone.bg} ${statusTone.border} ${statusTone.text}`}
              >
                {order.status}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${paymentTone.bg} ${paymentTone.border} ${paymentTone.text}`}
              >
                {order.paymentStatus}
              </span>
            </div>
            <h2 className="font-editorial mt-1 text-2xl font-semibold text-[#57243F]">
              Order Management &amp; Invoice
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setInvoiceOnlyView((prev) => !prev)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                invoiceOnlyView
                  ? 'border-[var(--jc-accent)] bg-[var(--jc-accent-wash)] text-[#57243F]'
                  : 'border-[#E9DCE2] bg-[#FFF9F5] text-[#57243F] hover:border-[var(--jc-accent)]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{invoiceOnlyView ? 'Show Management Tools' : 'Invoice Preview'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#57243F] px-3.5 text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Invoice</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close order details"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:bg-[#F2F0F1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-6 p-5 sm:p-7 print:p-2">
          {/* PRINTABLE INVOICE SHEET (Pure React JSX) */}
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-6 sm:p-8 print:border-0 print:p-0">
            <div className="flex flex-col justify-between gap-4 border-b border-[#E9DCE2] pb-5 sm:flex-row sm:items-start">
              <div>
                <p className="font-editorial text-2xl font-bold tracking-tight text-[#57243F]">
                  {settings.storeName}
                </p>
                <p className="text-xs font-medium text-[var(--jc-accent)]">
                  Authentic Global Beauty, Trusted Every Day
                </p>
                <p className="mt-1.5 text-[11px] text-[#754C62]">
                  {settings.showroomAddress}
                </p>
                <p className="text-[11px] text-[#754C62]">
                  {settings.supportPhone} · {settings.supportEmail}
                </p>
              </div>

              <div className="text-left text-xs sm:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#754C62]">
                  Tax &amp; Order Invoice
                </p>
                <p className="mt-1 font-mono text-base font-bold text-[#57243F]">
                  INV-{order.id}
                </p>
                <p className="text-[#754C62]">Issued: {formatShortDate(order.createdAt)}</p>
                <p className="text-[#754C62]">Updated: {formatShortDate(order.updatedAt)}</p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-4 print:bg-white">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#754C62]">
                  Billed &amp; Shipped To
                </p>
                <p className="mt-1.5 font-semibold text-[#57243F]">{order.customer.fullName}</p>
                <p className="tabular-nums text-[#57243F]">{order.customer.phone}</p>
                {order.customer.email && (
                  <p className="text-[#754C62]">{order.customer.email}</p>
                )}
                <p className="mt-1.5 text-[#57243F]">{order.customer.streetAddress}</p>
                <p className="text-[#754C62]">
                  {order.customer.areaOrUpazila && order.customer.district
                    ? `${order.customer.areaOrUpazila}, ${order.customer.district}`
                    : order.customer.areaOrDistrict}{' '}
                  · {order.customer.deliveryZone}
                </p>
                {order.customer.deliveryNote && (
                  <p className="mt-1 text-[11px] italic text-[#754C62]">
                    Delivery Note: {order.customer.deliveryNote}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-4 print:bg-white">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#754C62]">
                  Payment &amp; Fulfillment Summary
                </p>
                <div className="mt-1.5 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#754C62]">Order Status</span>
                    <span className="font-semibold text-[#57243F]">{order.status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#754C62]">Payment Method</span>
                    <span className="font-semibold text-[#57243F]">{order.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#754C62]">Payment Status</span>
                    <span className="font-semibold text-[#57243F]">{order.paymentStatus}</span>
                  </div>
                  {order.paymentReference && (
                    <div className="flex justify-between">
                      <span className="text-[#754C62]">Transaction Ref</span>
                      <span className="font-mono font-semibold text-[#57243F]">
                        {order.paymentReference}
                      </span>
                    </div>
                  )}
                  {order.deliveryEstimate && (
                    <div className="flex justify-between">
                      <span className="text-[#754C62]">Delivery Estimate</span>
                      <span className="font-semibold text-[#57243F]">
                        {order.deliveryEstimate}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Historical Snapshot Line Items */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead className="border-y border-[#E9DCE2] bg-[#FFF9F5] text-[#754C62]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Item Snapshot</th>
                    <th className="px-3 py-2.5 font-semibold">SKU &amp; Variant</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Unit Price</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0F1]">
                  {order.items.map((item) => (
                    <tr key={`${item.productId}-${item.variantId}`}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-[#57243F]">{item.productName}</p>
                        <p className="text-[11px] text-[#754C62]">Brand: {item.brand}</p>
                        {item.batchAllocations && item.batchAllocations.length > 0 && (
                          <p className="font-mono text-[10px] text-[#754C62]">
                            FEFO:{' '}
                            {item.batchAllocations
                              .map((b) => `${b.batchNumber} (${b.quantity})`)
                              .join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[#57243F]">
                        <p className="font-mono text-[11px]">{item.sku}</p>
                        <p className="text-[11px] text-[#754C62]">{item.variantLabel}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#57243F]">
                        {formatBdt(item.unitPriceBdt)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#57243F]">
                        {item.quantity}
                        {item.returnedQuantity ? (
                          <span className="block text-[10px] text-[#9E3548]">
                            ({item.returnedQuantity} ret)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#57243F]">
                        {formatBdt(item.lineTotalBdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex justify-end border-t border-[#E9DCE2] pt-4 text-xs">
              <div className="w-full max-w-xs space-y-1.5">
                <div className="flex justify-between text-[#754C62]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatBdt(order.subtotalBdt)}</span>
                </div>
                {order.discountBdt > 0 && (
                  <div className="flex justify-between text-[#2F633B]">
                    <span>Discount {order.promoCode ? `(${order.promoCode})` : ''}</span>
                    <span className="tabular-nums">-{formatBdt(order.discountBdt)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#754C62]">
                  <span>Delivery ({order.customer.deliveryZone})</span>
                  <span className="tabular-nums">
                    {order.deliveryFeeBdt === 0
                      ? 'Complimentary'
                      : formatBdt(order.deliveryFeeBdt)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E9DCE2] pt-2 text-sm font-bold text-[#57243F]">
                  <span>Order Total</span>
                  <span className="tabular-nums">{formatBdt(order.totalBdt)}</span>
                </div>
                {alreadyRefunded > 0 && (
                  <>
                    <div className="flex justify-between font-medium text-[#9E3548]">
                      <span>Refunded Amount</span>
                      <span className="tabular-nums">-{formatBdt(alreadyRefunded)}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#F2F0F1] pt-1 font-bold text-[#57243F]">
                      <span>Net Collected</span>
                      <span className="tabular-nums">
                        {formatBdt(Math.max(0, order.totalBdt - alreadyRefunded))}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* ADMIN OPERATIONS PANELS (Hidden on print and in invoice-only preview) */}
          {!invoiceOnlyView && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 print:hidden">
              {/* Order Status & Lifecycle Actions */}
              <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <h3 className="text-sm font-semibold text-[#57243F]">
                  Order Lifecycle &amp; Actions
                </h3>

                <form onSubmit={handleSaveOrderStatus} className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-medium text-[#754C62]">
                      Update Order Status
                    </label>
                    <select
                      value={nextOrderStatus}
                      onChange={(e) => setNextOrderStatus(e.target.value as OrderStatus)}
                      className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-semibold text-[#57243F]"
                    >
                      {orderStatusOptions.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-[#754C62]">
                      Customer Timeline Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="e.g. Dispatched via Steadfast Courier CN-99281"
                      className="min-h-[40px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={isSavingStatus}
                      className="min-h-[40px] flex-1 rounded-lg bg-[var(--jc-accent)] px-4 font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-50"
                    >
                      {isSavingStatus ? 'Updating...' : 'Apply Status Update'}
                    </button>

                    {order.status !== 'Cancelled' && (
                      <button
                        type="button"
                        disabled={isSavingStatus}
                        onClick={() => void handleQuickCancel()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DF9AA7] bg-[#FBECEF] px-3 font-semibold text-[#9E3548] hover:bg-[#F7DCE2] disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Cancel &amp; Restore Stock</span>
                      </button>
                    )}

                    {hasReturnableItems && (
                      <button
                        type="button"
                        onClick={() => onOpenReturn(order)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Process Return / Restock</span>
                      </button>
                    )}
                  </div>
                </form>

                {/* Independent Payment Status Control */}
                <form
                  onSubmit={handleSavePaymentStatus}
                  className="space-y-3 border-t border-[#F2F0F1] pt-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 font-semibold text-[#57243F]">
                      <CreditCard className="h-3.5 w-3.5 text-[var(--jc-accent)]" />
                      <span>Independent Payment Status</span>
                    </h4>
                    <span className="text-[11px] text-[#754C62]">Flow: {order.paymentFlow || 'standard'}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <select
                      value={nextPaymentStatus}
                      onChange={(e) => setNextPaymentStatus(e.target.value as PaymentStatus)}
                      className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-semibold text-[#57243F]"
                    >
                      {ALL_PAYMENT_STATUSES.map((ps) => (
                        <option key={ps} value={ps}>
                          {ps}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={paymentRefInput}
                      onChange={(e) => setPaymentRefInput(e.target.value)}
                      placeholder="Payment / TrxID Reference"
                      className="min-h-[40px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 font-mono text-xs"
                    />
                  </div>

                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="Payment verification or reconciliation note"
                    className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />

                  <button
                    type="submit"
                    disabled={isSavingPayment}
                    className="min-h-[38px] rounded-lg border border-[#57243F] px-4 font-semibold text-[#57243F] hover:bg-[#57243F] hover:text-white disabled:opacity-50"
                  >
                    {isSavingPayment ? 'Saving...' : 'Update Payment Status'}
                  </button>
                </form>
              </div>

              {/* Refund Processing & Gateway Transactions */}
              <div className="space-y-4 rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                  <RefreshCw className="h-4 w-4 text-[var(--jc-accent)]" />
                  <span>Refunds &amp; Payment Transactions</span>
                </h3>

                {/* Payment Transactions Log */}
                {order.transactions && order.transactions.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#754C62]">
                      Gateway Sessions ({order.transactions.length})
                    </p>
                    <ul className="space-y-2 text-xs">
                      {order.transactions.map((tx) => (
                        <li
                          key={tx.id}
                          className="rounded-xl border border-[#F2F0F1] bg-[#FFF9F5] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[#57243F]">
                              {tx.id} · {tx.provider.toUpperCase()} ({tx.mode})
                            </span>
                            <span className="inline-flex items-center gap-1 rounded bg-[#EDE9D0] px-2 py-0.5 text-[10px] font-semibold text-[#57243F]">
                              {tx.verifiedServerSide && (
                                <ShieldCheck className="h-3 w-3 text-[#2F633B]" />
                              )}
                              {tx.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
                            Amount: {formatBdt(tx.amountBdt)}
                            {tx.gatewayTrxId ? ` · Gateway Trx: ${tx.gatewayTrxId}` : ''}
                            {tx.valId ? ` · ValID: ${tx.valId}` : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Refund Form */}
                <form
                  onSubmit={handleProcessRefund}
                  className="space-y-2.5 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#57243F]">Issue Customer Refund</span>
                    <span className="text-[11px] text-[#754C62] tabular-nums">
                      Refundable balance: {formatBdt(maxRefundable)}
                    </span>
                  </div>

                  {maxRefundable <= 0 ? (
                    <p className="text-[11px] text-[#754C62]">
                      Full order amount has already been refunded.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] text-[#754C62]">
                            Refund Amount (৳)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxRefundable}
                            required
                            value={refundAmount}
                            onChange={(e) => setRefundAmount(Number(e.target.value) || 0)}
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#754C62]">
                            Refund Method / Channel
                          </label>
                          <input
                            type="text"
                            value={refundMethod}
                            onChange={(e) => setRefundMethod(e.target.value)}
                            placeholder="bKash / Nagad / SSLCOMMERZ / Bank"
                            className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5"
                          />
                        </div>
                      </div>

                      <input
                        type="text"
                        required
                        minLength={3}
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Refund reason (e.g. Returned sealed serum / customer cancellation)"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5"
                      />

                      <input
                        type="text"
                        value={refundTrxId}
                        onChange={(e) => setRefundTrxId(e.target.value)}
                        placeholder="Refund Transaction ID / Reference (optional)"
                        className="min-h-[38px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 font-mono"
                      />

                      <label className="inline-flex items-center gap-2 text-[11px] text-[#57243F]">
                        <input
                          type="checkbox"
                          checked={markOrderRefunded}
                          onChange={(e) => setMarkOrderRefunded(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--jc-accent)]"
                        />
                        <span>Set order status to Refunded (when appropriate)</span>
                      </label>

                      <button
                        type="submit"
                        disabled={isSavingRefund || refundAmount <= 0}
                        className="min-h-[38px] w-full rounded-lg bg-[#57243F] font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50"
                      >
                        {isSavingRefund ? 'Recording Refund...' : `Record Refund (${formatBdt(refundAmount)})`}
                      </button>
                    </>
                  )}
                </form>

                {order.refunds && order.refunds.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#754C62]">
                      Recorded Refunds ({order.refunds.length})
                    </p>
                    {order.refunds.map((rf) => (
                      <div
                        key={rf.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-[#57243F]">
                            {rf.id} · {formatBdt(rf.amountBdt)} ({rf.method})
                          </p>
                          <p className="text-[11px] text-[#754C62]">{rf.reason}</p>
                        </div>
                        <span className="font-mono text-[10px] text-[#754C62]">
                          {formatShortDate(rf.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Internal Staff Notes (Never exposed to customers) */}
              <div className="space-y-3 rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                    <Lock className="h-4 w-4 text-[var(--jc-accent)]" />
                    <span>Internal Staff Notes</span>
                  </h3>
                  <span className="rounded bg-[#EDE9D0] px-2 py-0.5 text-[10px] font-semibold text-[#57243F]">
                    Private to Staff Only
                  </span>
                </div>

                {(!order.internalNotes || order.internalNotes.length === 0) ? (
                  <p className="text-xs text-[#754C62]">
                    No internal notes yet. Notes saved here are never shown to customers or guest
                    order tracking.
                  </p>
                ) : (
                  <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
                    {[...order.internalNotes].reverse().map((note) => (
                      <li
                        key={note.id}
                        className="rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] px-3 py-2"
                      >
                        <p className="text-[#57243F]">{note.note}</p>
                        <p className="mt-1 text-[10px] text-[#754C62]">
                          {note.author} · {formatDateTime(note.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                <form onSubmit={handleAddInternalNote} className="flex gap-2 text-xs">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={internalNoteInput}
                    onChange={(e) => setInternalNoteInput(e.target.value)}
                    placeholder="Add confidential staff note (courier follow-up, call verification)..."
                    className="min-h-[38px] flex-1 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={isSavingNote}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#57243F] px-3.5 font-semibold text-white hover:bg-[var(--jc-accent)] disabled:opacity-50"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>
              </div>

              {/* Status History Timeline */}
              <div className="space-y-3 rounded-2xl border border-[#E9DCE2] bg-white p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#57243F]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--jc-accent)]" />
                  <span>Full Status History</span>
                </h3>
                <ol className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {[...order.timeline].reverse().map((ev, idx) => (
                    <li
                      key={`${ev.status}-${ev.timestamp}-${idx}`}
                      className="rounded-lg border border-[#F2F0F1] bg-[#FFF9F5] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#57243F]">{ev.status}</span>
                        <span className="font-mono text-[10px] text-[#754C62]">
                          {formatDateTime(ev.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[#754C62]">{ev.note}</p>
                      {ev.actor && (
                        <p className="mt-0.5 text-[10px] text-[#8A6779]">Actor: {ev.actor}</p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
