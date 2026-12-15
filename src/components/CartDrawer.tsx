import { AlertCircle, ArrowRight, Minus, Plus, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { computeZoneDeliveryQuote, getActiveDeliveryZones } from '../utils/deliveryHelpers';
import { formatBdt } from '../utils/format';
import { ProductVisual } from './ProductVisual';

export function CartDrawer() {
  const {
    isCartOpen,
    setIsCartOpen,
    hydratedCart,
    cartCount,
    cartSubtotalBdt,
    comboSavingsBdt,
    cartValidation,
    isValidatingCart,
    selectedDeliveryZone,
    setSelectedDeliveryZone,
    revalidateCart,
    settings,
    updateCartQuantity,
    removeFromCart,
    setIsCheckoutOpen,
  } = useStore();

  useEffect(() => {
    if (!isCartOpen) return;
    void revalidateCart(undefined, selectedDeliveryZone);
  }, [isCartOpen, selectedDeliveryZone, revalidateCart]);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCartOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isCartOpen, setIsCartOpen]);

  if (!isCartOpen) return null;

  const activeZones = getActiveDeliveryZones(settings);
  const netSubtotal = Math.max(0, cartSubtotalBdt - comboSavingsBdt);
  const deliveryQuote = computeZoneDeliveryQuote(settings, netSubtotal, selectedDeliveryZone);
  const threshold = deliveryQuote.freeDeliveryThresholdBdt;
  const remainingForFree = deliveryQuote.amountForFreeDeliveryBdt;
  const progressPct =
    threshold > 0 ? Math.min(100, Math.round((netSubtotal / Math.max(1, threshold)) * 100)) : 100;
  const estimatedPayableBdt = netSubtotal + deliveryQuote.feeBdt;
  const itemSaleSavingsBdt = cartValidation?.itemSaleSavingsBdt ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#57243F]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsCartOpen(false);
      }}
    >
      <aside className="flex h-full w-full max-w-md flex-col border-l border-[#E9DCE2] bg-[#FFF9F5] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E9DCE2] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
            <h2 className="font-editorial text-2xl font-semibold text-[#57243F]">
              Your Bag ({cartCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsCartOpen(false)}
            aria-label="Close shopping bag"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E9DCE2] text-[#57243F] hover:bg-[#F2F0F1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[#E9DCE2] bg-[#F8DDE9]/45 px-5 py-3">
          <p className="text-xs font-medium text-[#57243F]">
            {threshold === 0 || remainingForFree === 0
              ? `Complimentary delivery unlocked for ${deliveryQuote.zoneName}!`
              : `Add ${formatBdt(remainingForFree)} more for complimentary delivery in ${deliveryQuote.zoneName}.`}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E9DCE2]">
            <div
              className="h-full rounded-full bg-[var(--jc-accent)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {cartValidation && cartValidation.warnings.length > 0 && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#E9A3BD] bg-[#FFF4EA] p-3 text-xs text-[#8C223D]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
              <div className="space-y-1">
                {cartValidation.warnings.map((warning, idx) => (
                  <p key={idx}>{warning}</p>
                ))}
              </div>
            </div>
          )}

          {hydratedCart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <ShoppingBag className="h-10 w-10 text-[#E9A3BD]" aria-hidden="true" />
              <p className="font-editorial mt-3 text-2xl font-semibold text-[#57243F]">
                Your beauty bag is empty
              </p>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#754C62]">
                Explore authentic serums, velvet lip tints, and daily sunscreens curated for
                Bangladesh.
              </p>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="mt-5 min-h-[42px] rounded-lg bg-[#57243F] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--jc-accent)]"
              >
                Continue Browsing
              </button>
            </div>
          ) : (
            <ul className="space-y-4">
              {hydratedCart.map(({ item, product, variant, lineTotalBdt }) => {
                const validatedLine = cartValidation?.lines.find(
                  (line) => line.productId === item.productId && line.variantId === item.variantId
                );
                const unitPrice = validatedLine?.unitEffectivePriceBdt ?? Math.round(lineTotalBdt / Math.max(1, item.quantity));
                const regularUnitPrice = validatedLine?.unitRegularPriceBdt ?? variant.compareAtBdt ?? unitPrice;
                const hasItemDiscount = regularUnitPrice > unitPrice;

                return (
                  <li
                    key={`${item.productId}-${item.variantId}`}
                    className="flex gap-3.5 rounded-xl border border-[#E9DCE2] bg-white p-3.5"
                  >
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[#F2F0F1] bg-[#EDE9D0]/45">
                      <ProductVisual product={product} />
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium uppercase tracking-wider text-[#754C62]">
                            {product.brand}
                          </p>
                          <p className="truncate text-sm font-semibold text-[#57243F]">
                            {product.name}
                          </p>
                          <p className="text-xs text-[#754C62]">{variant.label}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.productId, item.variantId)}
                          aria-label={`Remove ${product.name}`}
                          className="rounded p-1.5 text-[#754C62] hover:bg-[#F8DDE9] hover:text-[var(--jc-accent)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center rounded-md border border-[#E9DCE2] bg-[#FFF9F5]">
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(item.productId, item.variantId, item.quantity - 1)
                            }
                            aria-label="Decrease quantity"
                            className="flex h-8 w-8 items-center justify-center text-[#57243F]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-semibold text-[#57243F] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(item.productId, item.variantId, item.quantity + 1)
                            }
                            disabled={item.quantity >= variant.stock}
                            aria-label="Increase quantity"
                            className="flex h-8 w-8 items-center justify-center text-[#57243F] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="text-right">
                          {hasItemDiscount && (
                            <span className="mr-1.5 text-[11px] text-[#754C62] line-through tabular-nums">
                              {formatBdt(regularUnitPrice * item.quantity)}
                            </span>
                          )}
                          <span className="text-sm font-bold text-[#57243F] tabular-nums">
                            {formatBdt(validatedLine?.lineTotalBdt ?? lineTotalBdt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {hydratedCart.length > 0 && (
          <div className="border-t border-[#E9DCE2] bg-white p-5">
            {activeZones.length > 0 && (
              <div className="mb-3 rounded-xl border border-[#E9DCE2] bg-[#FFF9F5] p-3">
                <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#754C62]">
                  <Truck className="h-3.5 w-3.5 text-[var(--jc-accent)]" aria-hidden="true" />
                  <span>Estimate Delivery Zone</span>
                </label>
                <select
                  value={deliveryQuote.zoneName}
                  onChange={(e) => setSelectedDeliveryZone(e.target.value)}
                  className="min-h-[36px] w-full rounded-lg border border-[#E9DCE2] bg-white px-2.5 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  {activeZones.map((zone) => (
                    <option key={zone.id} value={zone.name}>
                      {zone.name} · {formatBdt(zone.feeBdt)}
                      {zone.estimatedDelivery ? ` (${zone.estimatedDelivery})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[#754C62]">
                <span>Subtotal</span>
                <span className="font-semibold text-[#57243F] tabular-nums">
                  {formatBdt(cartSubtotalBdt)}
                </span>
              </div>
              {itemSaleSavingsBdt > 0 && (
                <div className="flex items-center justify-between font-medium text-[#3F6A4F]">
                  <span>Product Sale Savings</span>
                  <span className="tabular-nums">-{formatBdt(itemSaleSavingsBdt)}</span>
                </div>
              )}
              {comboSavingsBdt > 0 && (
                <div className="flex items-center justify-between gap-2 font-semibold text-[#3F6A4F]">
                  <span className="truncate">
                    Combo Privilege
                    {cartValidation?.appliedCombos && cartValidation.appliedCombos.length > 0
                      ? ` (${cartValidation.appliedCombos.map((c) => c.title).join(', ')})`
                      : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">-{formatBdt(comboSavingsBdt)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-[#754C62]">
                <span>
                  Delivery ({deliveryQuote.zoneName})
                  {deliveryQuote.estimatedDelivery ? ` · ${deliveryQuote.estimatedDelivery}` : ''}
                </span>
                <span className="font-semibold text-[#57243F] tabular-nums">
                  {deliveryQuote.feeBdt === 0 ? 'Complimentary' : formatBdt(deliveryQuote.feeBdt)}
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-[#F2F0F1] pt-3 text-sm">
              <span className="font-medium text-[#57243F]">
                Estimated Payable {isValidatingCart ? '(Updating...)' : ''}
              </span>
              <span className="text-lg font-bold text-[#57243F] tabular-nums">
                {formatBdt(estimatedPayableBdt)}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#754C62]">
              Promo codes and saved addresses can be applied at checkout.
            </p>

            <button
              type="button"
              onClick={() => {
                setIsCartOpen(false);
                setIsCheckoutOpen(true);
              }}
              className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[var(--jc-accent)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--jc-accent-hover)]"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
