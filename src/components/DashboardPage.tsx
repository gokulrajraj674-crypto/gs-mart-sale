import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateDDMMYYYY, formatINR, getProductDisplayName, translations } from '../i18n';
import type { DashboardData, Lang, PageId, Sale, SaleItem } from '../types';
import { InvoiceModal } from './InvoiceModal';
import { ProductThumb } from './ProductThumb';

interface DashboardPageProps {
  lang: Lang;
  onNavigate: (page: PageId) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ lang, onNavigate }) => {
  const t = translations[lang];
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardData>('/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openInvoice = async (saleId: number) => {
    try {
      const res = await apiFetch<{ sale: Sale; items: SaleItem[] }>(`/sales/${saleId}`);
      setSelectedInvoice(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invoice');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700 flex items-center justify-between">
        <span>{error}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 bg-white border border-red-300 rounded-lg font-medium"
        >
          {t.common.refresh}
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis, dailySeries, lowStockItems, expiringItems, recentSales } = data;
  const maxChartVal = Math.max(
    1000,
    ...dailySeries.flatMap((d) => [d.sales, d.purchases])
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 text-balance">
            {t.dashboard.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.todaySales}</p>
          <p className="text-2xl font-bold text-slate-900 font-mono-num mt-2">
            {formatINR(kpis.todaySales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono-num">
            {kpis.todayInvoices} {t.dashboard.invoicesCount} · {formatDateDDMMYYYY(data.today)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.monthlySales}</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono-num mt-2">
            {formatINR(kpis.monthlySales)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono-num">
            {kpis.monthlyInvoices} {t.dashboard.invoicesCount} · {t.dashboard.monthlyPurchases}: {formatINR(kpis.monthlyPurchases)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.inventoryValue}</p>
          <p className="text-2xl font-bold text-slate-900 font-mono-num mt-2">
            {formatINR(kpis.inventoryCostValue)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono-num">
            {kpis.totalProducts} SKUs · {kpis.totalStockUnits} {t.common.quantity} · Retail {formatINR(kpis.inventoryRetailValue)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.lowStockAlerts}</p>
          <div className="flex items-baseline gap-3 mt-2">
            <span className={`text-2xl font-bold font-mono-num ${kpis.lowStockCount > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
              {kpis.lowStockCount}
            </span>
            <span className="text-xs text-slate-400" aria-hidden="true">/</span>
            <span className={`text-sm font-semibold font-mono-num ${kpis.expiringCount > 0 ? 'text-red-600' : 'text-slate-600'}`}>
              {kpis.expiringCount} {lang === 'ta' ? 'காலாவதி' : 'Expiring'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stock')}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <span>{t.dashboard.viewAll}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 7-Day Chart + Recent Invoices */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <h2 className="text-sm font-bold text-slate-900">{t.dashboard.salesVsPurchases}</h2>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-600 inline-block" />
                <span>{lang === 'ta' ? 'விற்பனை' : 'Sales'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-400 inline-block" />
                <span>{lang === 'ta' ? 'கொள்முதல்' : 'Purchases'}</span>
              </span>
            </div>
          </div>

          <div className="relative h-60 flex items-end gap-2 sm:gap-4 pt-6 pb-2 border-b border-slate-200">
            {dailySeries.map((day, idx) => {
              const salesPct = Math.max(2, Math.round((day.sales / maxChartVal) * 100));
              const purPct = Math.max(2, Math.round((day.purchases / maxChartVal) * 100));
              const isHovered = hoveredBar === idx;
              return (
                <div
                  key={day.date}
                  onMouseEnter={() => setHoveredBar(idx)}
                  onMouseLeave={() => setHoveredBar(null)}
                  className="flex-1 h-full flex flex-col justify-end items-center relative group"
                >
                  {isHovered && (
                    <div className="absolute -top-2 z-20 bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 whitespace-nowrap pointer-events-none font-mono-num">
                      <div>{formatDateDDMMYYYY(day.date)}</div>
                      <div>S: {formatINR(day.sales)}</div>
                      <div>P: {formatINR(day.purchases)}</div>
                    </div>
                  )}
                  <div className="w-full h-44 flex items-end justify-center gap-1 sm:gap-1.5">
                    <div
                      style={{ height: `${day.sales > 0 ? salesPct : 2}%` }}
                      className="w-3 sm:w-5 bg-emerald-600 hover:bg-emerald-700 rounded-t transition-all"
                      title={`Sales: ${formatINR(day.sales)}`}
                    />
                    <div
                      style={{ height: `${day.purchases > 0 ? purPct : 2}%` }}
                      className="w-3 sm:w-5 bg-slate-300 hover:bg-slate-400 rounded-t transition-all"
                      title={`Purchases: ${formatINR(day.purchases)}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 pt-2.5">
            {dailySeries.map((day) => (
              <div key={day.date} className="flex-1 text-center text-[11px] text-slate-500 font-mono-num truncate">
                {formatDateDDMMYYYY(day.date).slice(0, 5)}
              </div>
            ))}
          </div>
        </section>

        {/* Recent Sales Invoices */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">{t.dashboard.recentInvoices}</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              {t.dashboard.viewAll}
            </button>
          </div>
          <div className="flex-1 overflow-x-auto">
            {recentSales.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">{t.common.noData}</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-medium">{t.sales.invoiceNo}</th>
                    <th className="py-2 text-left font-medium">{t.common.date}</th>
                    <th className="py-2 text-right font-medium">{t.common.amount}</th>
                    <th className="py-2 text-right font-medium">{t.common.print}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentSales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-2">
                        <div className="font-mono-num font-semibold text-slate-900">{s.invoice_number}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                          {s.customer_name} · {s.payment_method}
                        </div>
                      </td>
                      <td className="py-2.5 text-slate-600 font-mono-num whitespace-nowrap">
                        {formatDateDDMMYYYY(s.sale_date)}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-slate-900 font-mono-num whitespace-nowrap">
                        {formatINR(s.total_amount)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openInvoice(s.id)}
                          aria-label={`Print ${s.invoice_number}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Low Stock & Expiring Soon Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-bold text-slate-900">{t.dashboard.lowStockTitle}</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              {t.dashboard.restockNow}
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">{t.dashboard.allHealthy}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-medium">{lang === 'ta' ? 'பொருள்' : 'Product'}</th>
                    <th className="py-2 text-right font-medium">{t.products.currentQty}</th>
                    <th className="py-2 text-right font-medium">{t.products.minStock}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lowStockItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <ProductThumb
                            imageUrl={item.image_url}
                            category={item.category}
                            alt={getProductDisplayName(item, lang)}
                            size="sm"
                          />
                          <div>
                            <div className="font-medium text-slate-900">{getProductDisplayName(item, lang)}</div>
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              {item.sku} · {item.supplier_name || '—'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`py-2.5 text-right font-mono-num font-bold whitespace-nowrap ${item.quantity === 0 ? 'text-red-600' : 'text-amber-600'}`}>
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2.5 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {item.min_stock_level} {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-red-600" />
              <h2 className="text-sm font-bold text-slate-900">{t.dashboard.expiringTitle}</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              {t.dashboard.viewAll}
            </button>
          </div>
          {expiringItems.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">{t.dashboard.noExpiring}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-medium">{lang === 'ta' ? 'பொருள்' : 'Product'}</th>
                    <th className="py-2 text-right font-medium">{t.products.currentQty}</th>
                    <th className="py-2 text-right font-medium">{t.products.expiryDate}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expiringItems.map((item) => {
                    const isExpired = item.expiry_date < data.today;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <ProductThumb
                              imageUrl={item.image_url}
                              category={item.category}
                              alt={getProductDisplayName(item, lang)}
                              size="sm"
                            />
                            <div>
                              <div className="font-medium text-slate-900">{getProductDisplayName(item, lang)}</div>
                              <div className="text-[11px] text-slate-500 font-mono-num">{item.sku}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-slate-700 whitespace-nowrap">
                          {item.quantity} {item.unit}
                        </td>
                        <td className={`py-2.5 text-right font-mono-num font-semibold whitespace-nowrap ${isExpired ? 'text-red-700' : 'text-amber-700'}`}>
                          {formatDateDDMMYYYY(item.expiry_date)}
                          {isExpired ? (lang === 'ta' ? ' (காலாவதி)' : ' (Expired)') : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {selectedInvoice && (
        <InvoiceModal
          sale={selectedInvoice.sale}
          items={selectedInvoice.items}
          lang={lang}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
};
