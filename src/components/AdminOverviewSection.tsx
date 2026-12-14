import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Package,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { formatBdt, formatShortDate } from '../utils/format';
import { getOrderStatusTone, getPaymentStatusTone } from '../utils/paymentHelpers';

interface AdminOverviewSectionProps {
  onNavigateOrders: () => void;
  onNavigateInventory: () => void;
  onSelectOrder: (orderId: string) => void;
}

export function AdminOverviewSection({
  onNavigateOrders,
  onNavigateInventory,
  onSelectOrder,
}: AdminOverviewSectionProps) {
  const {
    adminReports,
    refreshAdminReports,
    hasAdminPermission,
  } = useStore();

  useEffect(() => {
    if (!adminReports && hasAdminPermission('dashboard.view')) {
      void refreshAdminReports();
    }
  }, [adminReports, hasAdminPermission, refreshAdminReports]);

  const ov = adminReports?.overview;

  if (!ov) {
    return (
      <div className="rounded-2xl border border-[#E9DCE2] bg-white p-8 text-center text-xs text-[#754C62]">
        Loading live store overview metrics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Row 1: Primary Commerce KPIs (4-column max) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <div className="flex items-center justify-between text-xs text-[#754C62]">
            <span>Total Sales Revenue</span>
            <TrendingUp className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
            {formatBdt(ov.revenueBdt)}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
            Avg order {formatBdt(ov.averageOrderValueBdt)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <div className="flex items-center justify-between text-xs text-[#754C62]">
            <span>Total &amp; Today&apos;s Orders</span>
            <ShoppingBag className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">{ov.totalOrders}</p>
          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
            Today: {ov.todaysOrders} orders ({formatBdt(ov.todaysRevenueBdt)})
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <div className="flex items-center justify-between text-xs text-[#754C62]">
            <span>Pending Fulfillment</span>
            <Clock className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
            {ov.pendingOrders}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
            Completed: {ov.completedOrders} · Cancelled: {ov.cancelledOrders}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
          <div className="flex items-center justify-between text-xs text-[#754C62]">
            <span>Customers &amp; Catalog</span>
            <Users className="h-4 w-4 text-[var(--jc-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
            {ov.totalCustomers}
          </p>
          <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
            {ov.totalProducts} products in catalog
          </p>
        </div>
      </div>

      {/* Row 2: Fulfillment & Inventory Health Summary (3 cards) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-[#E9DCE2] bg-white px-5 py-4">
          <div>
            <p className="text-xs text-[#754C62]">Delivered Orders</p>
            <p className="mt-1 text-xl font-bold text-[#2F633B] tabular-nums">
              {ov.completedOrders}
            </p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-[#2F633B]" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[#E9DCE2] bg-white px-5 py-4">
          <div>
            <p className="text-xs text-[#754C62]">Low-Stock Products</p>
            <p className="mt-1 text-xl font-bold text-[var(--jc-accent)] tabular-nums">
              {ov.lowStockProductsCount}
            </p>
          </div>
          {hasAdminPermission('inventory.manage') ? (
            <button
              type="button"
              onClick={onNavigateInventory}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--jc-accent)] hover:underline"
            >
              <span>Restock</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <AlertTriangle className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
          )}
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[#E9DCE2] bg-white px-5 py-4">
          <div>
            <p className="text-xs text-[#754C62]">Out-of-Stock Products</p>
            <p className="mt-1 text-xl font-bold text-[#9E3548] tabular-nums">
              {ov.outOfStockProductsCount}
            </p>
          </div>
          <Package className="h-5 w-5 text-[#9E3548]" aria-hidden="true" />
        </div>
      </div>

      {/* Row 3: Recent Orders & Best-Selling Products */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-[#F2F0F1] pb-3">
            <h2 className="text-sm font-semibold text-[#57243F]">Recent Orders</h2>
            {hasAdminPermission('orders.manage') && (
              <button
                type="button"
                onClick={onNavigateOrders}
                className="text-xs font-semibold text-[var(--jc-accent)] hover:underline"
              >
                View All Orders &rarr;
              </button>
            )}
          </div>

          {ov.recentOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#754C62]">No orders recorded yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                  <tr>
                    <th className="py-2 font-medium">Order</th>
                    <th className="py-2 font-medium">Customer</th>
                    <th className="py-2 font-medium">Status</th>
                    <th className="py-2 font-medium">Payment</th>
                    <th className="py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0F1]">
                  {ov.recentOrders.slice(0, 8).map((ord) => {
                    const stTone = getOrderStatusTone(ord.status);
                    const payTone = getPaymentStatusTone(ord.paymentStatus);
                    return (
                      <tr key={ord.id} className="hover:bg-[#FFF9F5]/75">
                        <td className="py-2.5">
                          {hasAdminPermission('orders.manage') ? (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(ord.id)}
                              className="font-mono font-semibold text-[var(--jc-accent)] hover:underline"
                            >
                              {ord.id}
                            </button>
                          ) : (
                            <span className="font-mono font-semibold text-[#57243F]">{ord.id}</span>
                          )}
                          <p className="text-[11px] text-[#754C62]">
                            {formatShortDate(ord.createdAt)}
                          </p>
                        </td>
                        <td className="py-2.5">
                          <p className="font-medium text-[#57243F]">{ord.customer.fullName}</p>
                          <p className="text-[11px] text-[#754C62] tabular-nums">
                            {ord.customer.phone}
                          </p>
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${stTone.bg} ${stTone.border} ${stTone.text}`}
                          >
                            {ord.status}
                          </span>
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${payTone.bg} ${payTone.border} ${payTone.text}`}
                          >
                            {ord.paymentStatus}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-bold text-[#57243F] tabular-nums">
                          {formatBdt(ord.totalBdt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5 lg:col-span-5">
          <div className="border-b border-[#F2F0F1] pb-3">
            <h2 className="text-sm font-semibold text-[#57243F]">Best-Selling Products</h2>
            <p className="text-[11px] text-[#754C62]">Calculated from confirmed &amp; active orders</p>
          </div>

          {ov.bestSellingProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#754C62]">No product sales recorded yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#F2F0F1]">
              {ov.bestSellingProducts.slice(0, 6).map((item) => (
                <li
                  key={item.productId}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#57243F]">{item.name}</p>
                    <p className="text-[11px] text-[#754C62] tabular-nums">
                      {item.brand} · <span className="font-mono">{item.sku}</span> · Stock:{' '}
                      {item.stock}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-bold text-[#57243F]">{formatBdt(item.revenueBdt)}</p>
                    <p className="text-[11px] text-[#754C62]">{item.unitsSold} sold</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
