import { Download, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { formatBdt } from '../utils/format';

export type AdminReportTab = 'sales' | 'products' | 'inventory' | 'profit';

interface AdminReportsSectionProps {
  activeReport: AdminReportTab;
  onChangeReport: (tab: AdminReportTab) => void;
}

export function AdminReportsSection({ activeReport, onChangeReport }: AdminReportsSectionProps) {
  const {
    adminReports,
    refreshAdminReports,
    hasAdminPermission,
    orders,
    showToast,
  } = useStore();

  const canViewProfit = hasAdminPermission('reports.profit');

  useEffect(() => {
    if (!adminReports && hasAdminPermission('reports.view')) {
      void refreshAdminReports();
    }
  }, [adminReports, hasAdminPermission, refreshAdminReports]);

  useEffect(() => {
    if (activeReport === 'profit' && !canViewProfit) {
      onChangeReport('sales');
    }
  }, [activeReport, canViewProfit, onChangeReport]);

  const exportSalesCsv = () => {
    const header = 'Order ID,Date,Customer,Phone,Zone,Payment Method,Payment Status,Order Status,Total BDT\n';
    const rows = orders
      .map(
        (o) =>
          `"${o.id}","${o.createdAt}","${o.customer.fullName.replace(/"/g, '""')}","${o.customer.phone}","${o.customer.deliveryZone}","${o.paymentMethod}","${o.paymentStatus}","${o.status}",${o.totalBdt}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `juniha-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Sales report CSV downloaded', 'success');
  };

  if (!adminReports) {
    return (
      <div className="rounded-2xl border border-[#E9DCE2] bg-white p-8 text-center text-xs text-[#754C62]">
        Loading live store reports...
      </div>
    );
  }

  const tabs: { id: AdminReportTab; label: string }[] = [
    { id: 'sales', label: 'Sales Reports' },
    { id: 'products', label: 'Product Reports' },
    { id: 'inventory', label: 'Inventory Reports' },
    ...(canViewProfit ? [{ id: 'profit' as const, label: 'Profit Reports' }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeReport(tab.id)}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold transition-colors ${
                activeReport === tab.id
                  ? 'bg-[#57243F] text-white'
                  : 'border border-[#E9DCE2] bg-white text-[#57243F] hover:border-[var(--jc-accent)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshAdminReports()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-white px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={exportSalesCsv}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* SALES REPORT */}
      {activeReport === 'sales' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Gross Order Revenue</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(adminReports.sales.grossRevenueBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Refunds Processed</p>
              <p className="mt-2 text-2xl font-bold text-[#9E3548] tabular-nums">
                {formatBdt(adminReports.sales.refundedBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Net Sales Revenue</p>
              <p className="mt-2 text-2xl font-bold text-[#2F633B] tabular-nums">
                {formatBdt(adminReports.sales.netRevenueBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Paid Orders</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {adminReports.sales.paidOrdersCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#57243F]">Payment Method Breakdown</h3>
              <table className="mt-3 w-full text-xs">
                <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                  <tr>
                    <th className="py-2 text-left font-medium">Method</th>
                    <th className="py-2 text-right font-medium">Orders</th>
                    <th className="py-2 text-right font-medium">Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0F1]">
                  {adminReports.sales.paymentMethodBreakdown.map((row) => (
                    <tr key={row.method}>
                      <td className="py-2.5 font-medium text-[#57243F]">{row.method}</td>
                      <td className="py-2.5 text-right text-[#754C62] tabular-nums">
                        {row.orders}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-[#57243F] tabular-nums">
                        {formatBdt(row.revenueBdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#57243F]">Daily Sales Trend</h3>
              {adminReports.sales.dailySales.length === 0 ? (
                <p className="py-6 text-xs text-[#754C62]">No daily sales data yet.</p>
              ) : (
                <table className="mt-3 w-full text-xs">
                  <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                    <tr>
                      <th className="py-2 text-left font-medium">Date</th>
                      <th className="py-2 text-right font-medium">Orders</th>
                      <th className="py-2 text-right font-medium">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F0F1]">
                    {adminReports.sales.dailySales.slice(0, 12).map((row) => (
                      <tr key={row.date}>
                        <td className="py-2 font-mono text-[#57243F]">{row.date}</td>
                        <td className="py-2 text-right text-[#754C62] tabular-nums">
                          {row.orders}
                        </td>
                        <td className="py-2 text-right font-semibold text-[#57243F] tabular-nums">
                          {formatBdt(row.revenueBdt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT REPORT */}
      {activeReport === 'products' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Active Products</p>
              <p className="mt-2 text-2xl font-bold text-[#2F633B] tabular-nums">
                {adminReports.products.totalActive}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Draft Products</p>
              <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
                {adminReports.products.totalDraft}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Inactive Products</p>
              <p className="mt-2 text-2xl font-bold text-[#754C62] tabular-nums">
                {adminReports.products.totalInactive}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#57243F]">Top Performing Products</h3>
            <table className="mt-3 w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                <tr>
                  <th className="py-2 font-medium">Product</th>
                  <th className="py-2 font-medium">Brand</th>
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 text-right font-medium">Units Sold</th>
                  <th className="py-2 text-right font-medium">Stock</th>
                  <th className="py-2 text-right font-medium">Rating</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {adminReports.products.topProducts.map((row) => (
                  <tr key={row.productId}>
                    <td className="py-2.5 font-semibold text-[#57243F]">{row.name}</td>
                    <td className="py-2.5 text-[#754C62]">{row.brand}</td>
                    <td className="py-2.5 text-[#754C62]">{row.category}</td>
                    <td className="py-2.5 text-right tabular-nums text-[#57243F]">
                      {row.unitsSold}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-[#754C62]">{row.stock}</td>
                    <td className="py-2.5 text-right tabular-nums text-[#754C62]">
                      {row.reviewCount > 0 ? `${row.avgRating} (${row.reviewCount})` : '—'}
                    </td>
                    <td className="py-2.5 text-right font-bold tabular-nums text-[#57243F]">
                      {formatBdt(row.revenueBdt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#57243F]">Revenue by Category</h3>
              <table className="mt-3 w-full text-xs">
                <tbody className="divide-y divide-[#F2F0F1]">
                  {adminReports.products.categoryBreakdown.map((row) => (
                    <tr key={row.category}>
                      <td className="py-2 font-medium text-[#57243F]">{row.category}</td>
                      <td className="py-2 text-right text-[#754C62] tabular-nums">
                        {row.unitsSold} units
                      </td>
                      <td className="py-2 text-right font-semibold text-[#57243F] tabular-nums">
                        {formatBdt(row.revenueBdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#57243F]">Revenue by Brand</h3>
              <table className="mt-3 w-full text-xs">
                <tbody className="divide-y divide-[#F2F0F1]">
                  {adminReports.products.brandBreakdown.map((row) => (
                    <tr key={row.brand}>
                      <td className="py-2 font-medium text-[#57243F]">{row.brand}</td>
                      <td className="py-2 text-right text-[#754C62] tabular-nums">
                        {row.unitsSold} units
                      </td>
                      <td className="py-2 text-right font-semibold text-[#57243F] tabular-nums">
                        {formatBdt(row.revenueBdt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY REPORT */}
      {activeReport === 'inventory' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Total Stock On Hand</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {adminReports.inventory.totalUnits}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
                Across {adminReports.inventory.totalSkus} SKUs
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Retail Stock Valuation</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(adminReports.inventory.inventoryRetailValuationBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Low / Out-of-Stock SKUs</p>
              <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
                {adminReports.inventory.lowStockCount} / {adminReports.inventory.outOfStockCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Expiring / Expired Units</p>
              <p className="mt-2 text-2xl font-bold text-[#9E3548] tabular-nums">
                {adminReports.inventory.expiringBatchCount} / {adminReports.inventory.expiredUnitsCount}
              </p>
              <p className="mt-1 text-[11px] text-[#754C62]">Batches expiring &lt;= 90d / expired</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#57243F]">Low-Stock SKUs Attention List</h3>
            {adminReports.inventory.lowStockItems.length === 0 ? (
              <p className="py-6 text-xs text-[#754C62]">All SKUs are above threshold.</p>
            ) : (
              <table className="mt-3 w-full min-w-[540px] text-left text-xs">
                <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                  <tr>
                    <th className="py-2 font-medium">Product</th>
                    <th className="py-2 font-medium">Variant</th>
                    <th className="py-2 font-medium">SKU</th>
                    <th className="py-2 text-right font-medium">Current Stock</th>
                    <th className="py-2 text-right font-medium">Threshold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F0F1]">
                  {adminReports.inventory.lowStockItems.map((item) => (
                    <tr key={`${item.productId}-${item.variantId}`}>
                      <td className="py-2.5 font-semibold text-[#57243F]">{item.productName}</td>
                      <td className="py-2.5 text-[#754C62]">{item.variantLabel}</td>
                      <td className="py-2.5 font-mono text-[#754C62]">{item.sku}</td>
                      <td className="py-2.5 text-right font-bold tabular-nums text-[#9E3548]">
                        {item.stock}
                      </td>
                      <td className="py-2.5 text-right tabular-nums text-[#754C62]">
                        ≤ {item.threshold}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* PROFIT REPORT (Gated to reports.profit) */}
      {activeReport === 'profit' && canViewProfit && adminReports.profit && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Gross Sales Revenue</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(adminReports.profit.grossRevenueBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Estimated Cost (COGS)</p>
              <p className="mt-2 text-2xl font-bold text-[#57243F] tabular-nums">
                {formatBdt(adminReports.profit.estimatedCogsBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Estimated Gross Profit</p>
              <p className="mt-2 text-2xl font-bold text-[#2F633B] tabular-nums">
                {formatBdt(adminReports.profit.grossProfitBdt)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
              <p className="text-xs text-[#754C62]">Gross Margin</p>
              <p className="mt-2 text-2xl font-bold text-[var(--jc-accent)] tabular-nums">
                {adminReports.profit.marginPct}%
              </p>
              <p className="mt-1 text-[11px] text-[#754C62] tabular-nums">
                Discounts: {formatBdt(adminReports.profit.discountsGivenBdt)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <h3 className="text-sm font-semibold text-[#57243F]">Per-Product Margin Breakdown</h3>
            <table className="mt-3 w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#F2F0F1] text-[#754C62]">
                <tr>
                  <th className="py-2 font-medium">Product</th>
                  <th className="py-2 font-medium">SKU</th>
                  <th className="py-2 text-right font-medium">Sold</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                  <th className="py-2 text-right font-medium">COGS</th>
                  <th className="py-2 text-right font-medium">Profit</th>
                  <th className="py-2 text-right font-medium">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F0F1]">
                {adminReports.profit.productMargins.map((pm) => (
                  <tr key={pm.productId}>
                    <td className="py-2.5 font-semibold text-[#57243F]">{pm.name}</td>
                    <td className="py-2.5 font-mono text-[#754C62]">{pm.sku}</td>
                    <td className="py-2.5 text-right tabular-nums text-[#57243F]">
                      {pm.unitsSold}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-[#57243F]">
                      {formatBdt(pm.revenueBdt)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-[#754C62]">
                      {pm.hasCostData ? formatBdt(pm.cogsBdt) : '—'}
                    </td>
                    <td className="py-2.5 text-right font-bold tabular-nums text-[#2F633B]">
                      {pm.hasCostData ? formatBdt(pm.profitBdt) : '—'}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums text-[var(--jc-accent)]">
                      {pm.hasCostData ? `${pm.marginPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
