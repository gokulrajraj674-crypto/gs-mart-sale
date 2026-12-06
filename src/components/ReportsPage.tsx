import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiFetch } from '../api';
import {
  CATEGORY_TA,
  formatDateDDMMYYYY,
  formatINR,
  getProductDisplayName,
  getTodayISTInput,
  translations,
} from '../i18n';
import type { Lang, ReportData } from '../types';

interface ReportsPageProps {
  lang: Lang;
}

function shiftDate(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export const ReportsPage: React.FC<ReportsPageProps> = ({ lang }) => {
  const t = translations[lang];
  const today = getTodayISTInput();
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [preset, setPreset] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [tab, setTab] = useState<'sales' | 'purchases' | 'stock'>('sales');
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<ReportData>(`/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      setReport(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(fromDate, toDate);
  }, [loadReport, fromDate, toDate]);

  const applyPreset = (mode: 'daily' | 'weekly' | 'monthly') => {
    setPreset(mode);
    if (mode === 'daily') {
      setFromDate(today);
      setToDate(today);
    } else if (mode === 'weekly') {
      setFromDate(shiftDate(today, -6));
      setToDate(today);
    } else {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
  };

  const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    if (!report) return;
    if (tab === 'sales') {
      downloadCsv(
        `gsm-sales-report-${fromDate}-to-${toDate}.csv`,
        ['Date (DD-MM-YYYY)', 'Invoices', 'GST (INR)', 'Revenue (INR)'],
        report.dailySales.map((d) => [formatDateDDMMYYYY(d.date), d.invoices, d.gst, d.revenue])
      );
    } else if (tab === 'purchases') {
      downloadCsv(
        `gsm-purchase-report-${fromDate}-to-${toDate}.csv`,
        ['Supplier', 'City', 'Orders', 'Total (INR)', 'Paid (INR)', 'Balance Due (INR)'],
        report.supplierPurchases.map((s) => [s.supplier_name, s.city, s.orders, s.total_amount, s.paid_amount, s.balance_due])
      );
    } else {
      downloadCsv(
        `gsm-stock-valuation-${today}.csv`,
        ['Category', 'Products', 'Total Units', 'Cost Value (INR)', 'Retail Value (INR)'],
        report.stockByCategory.map((c) => [c.category, c.product_count, c.total_units, c.cost_value, c.retail_value])
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.reports.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.reports.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={!report}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{t.common.exportCsv}</span>
        </button>
      </div>

      {/* Period Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {[
            { id: 'daily', label: t.reports.daily },
            { id: 'weekly', label: t.reports.weekly },
            { id: 'monthly', label: t.reports.monthly },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as 'daily' | 'weekly' | 'monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                preset === p.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="text-slate-600">{t.reports.from}</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPreset('custom');
              setFromDate(e.target.value);
            }}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
          />
          <label className="text-slate-600">{t.reports.to}</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPreset('custom');
              setToDate(e.target.value);
            }}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
      </div>

      {/* Report Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {[
          { id: 'sales', label: t.reports.salesProfitTab },
          { id: 'purchases', label: t.reports.purchasesTab },
          { id: 'stock', label: t.reports.stockReportTab },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {loading && !report ? (
        <div className="p-10 text-center text-sm text-slate-500">{t.common.loading}</div>
      ) : report && tab === 'sales' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.reports.totalRevenue}</p>
              <p className="text-xl font-bold text-slate-900 font-mono-num mt-1.5">{formatINR(report.salesSummary.totalRevenue)}</p>
              <p className="text-xs text-slate-500 font-mono-num mt-1">{report.salesSummary.invoiceCount} {t.dashboard.invoicesCount}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.reports.totalCogs}</p>
              <p className="text-xl font-bold text-slate-900 font-mono-num mt-1.5">{formatINR(report.salesSummary.totalCogs)}</p>
              <p className="text-xs text-slate-500 font-mono-num mt-1">Discount: {formatINR(report.salesSummary.totalDiscount)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.reports.grossProfit}</p>
              <p className={`text-xl font-bold font-mono-num mt-1.5 ${report.salesSummary.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatINR(report.salesSummary.grossProfit)}
              </p>
              <p className="text-xs text-slate-500 font-mono-num mt-1">Margin: {report.salesSummary.marginPct}%</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.reports.gstCollected}</p>
              <p className="text-xl font-bold text-slate-900 font-mono-num mt-1.5">{formatINR(report.salesSummary.totalGst)}</p>
              <p className="text-xs text-slate-500 font-mono-num mt-1">
                {formatDateDDMMYYYY(report.range.from)} — {formatDateDDMMYYYY(report.range.to)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">{t.reports.topProducts}</h3>
              {report.topProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6">{t.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 text-left font-semibold">{lang === 'ta' ? 'பொருள்' : 'Product'}</th>
                        <th className="py-2 text-right font-semibold">{t.common.quantity}</th>
                        <th className="py-2 text-right font-semibold">{t.common.amount}</th>
                        <th className="py-2 text-right font-semibold">{t.reports.grossProfit}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.topProducts.map((tp) => (
                        <tr key={tp.product_id}>
                          <td className="py-2.5 font-medium text-slate-900">{getProductDisplayName(tp, lang)}</td>
                          <td className="py-2.5 text-right font-mono-num">{tp.total_qty} {tp.unit}</td>
                          <td className="py-2.5 text-right font-mono-num font-semibold">{formatINR(tp.total_sales)}</td>
                          <td className="py-2.5 text-right font-mono-num text-emerald-700 font-semibold">{formatINR(tp.est_profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-3">{t.reports.paymentSplit}</h3>
                {report.paymentBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">{t.common.noData}</p>
                ) : (
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {report.paymentBreakdown.map((pm) => (
                        <tr key={pm.payment_method}>
                          <td className="py-2 font-medium text-slate-800">{pm.payment_method}</td>
                          <td className="py-2 text-right font-mono-num text-slate-500">{pm.count} bills</td>
                          <td className="py-2 text-right font-mono-num font-bold text-slate-900">{formatINR(pm.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 mb-3">{lang === 'ta' ? 'தினசரி விற்பனை' : 'Daily Breakdown'}</h3>
                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {report.dailySales.map((ds) => (
                        <tr key={ds.date}>
                          <td className="py-2 font-mono-num text-slate-700">{formatDateDDMMYYYY(ds.date)}</td>
                          <td className="py-2 text-right font-mono-num text-slate-500">{ds.invoices}</td>
                          <td className="py-2 text-right font-mono-num font-semibold text-slate-900">{formatINR(ds.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : report && tab === 'purchases' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.suppliers.totalPurchased}</p>
              <p className="text-xl font-bold text-slate-900 font-mono-num mt-1.5">{formatINR(report.purchaseSummary.totalAmount)}</p>
              <p className="text-xs text-slate-500 font-mono-num mt-1">{report.purchaseSummary.purchaseCount} orders</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.purchases.paidAmount}</p>
              <p className="text-xl font-bold text-emerald-700 font-mono-num mt-1.5">{formatINR(report.purchaseSummary.totalPaid)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">{t.purchases.balanceDue}</p>
              <p className="text-xl font-bold text-red-600 font-mono-num mt-1.5">{formatINR(report.purchaseSummary.totalPending)}</p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-semibold">{t.common.supplier}</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.suppliers.totalOrders}</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.common.amount}</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.purchases.paidAmount}</th>
                  <th className="py-3 px-4 text-right font-semibold">{t.purchases.balanceDue}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.supplierPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">{t.common.noData}</td>
                  </tr>
                ) : (
                  report.supplierPurchases.map((sp) => (
                    <tr key={sp.supplier_name}>
                      <td className="py-3 px-4 font-medium text-slate-900">{sp.supplier_name} · {sp.city}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{sp.orders}</td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold">{formatINR(sp.total_amount)}</td>
                      <td className="py-3 px-3 text-right font-mono-num text-emerald-700">{formatINR(sp.paid_amount)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-red-600 font-semibold">{formatINR(sp.balance_due)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : report ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-slate-900">
              {lang === 'ta' ? 'வகை வாரியான சரக்கு மதிப்பு' : 'Category-Wise Stock Valuation'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{t.common.category}</th>
                    <th className="py-3 px-3 text-right font-semibold">SKUs</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.common.quantity}</th>
                    <th className="py-3 px-3 text-right font-semibold">{lang === 'ta' ? 'கொள்முதல் மதிப்பு' : 'Cost Value'}</th>
                    <th className="py-3 px-4 text-right font-semibold">{lang === 'ta' ? 'விற்பனை மதிப்பு' : 'Retail Value'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.stockByCategory.map((cat) => (
                    <tr key={cat.category}>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {lang === 'ta' ? CATEGORY_TA[cat.category] || cat.category : cat.category}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">{cat.product_count}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{Number(cat.total_units.toFixed(2))}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(cat.cost_value)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-emerald-700">{formatINR(cat.retail_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">{t.dashboard.lowStockTitle} ({report.lowStockProducts.length})</h3>
              {report.lowStockProducts.length === 0 ? (
                <p className="text-xs text-slate-500">{t.dashboard.allHealthy}</p>
              ) : (
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {report.lowStockProducts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 font-medium text-slate-900">{getProductDisplayName(p, lang)}</td>
                        <td className="py-2 text-right font-mono-num text-amber-700 font-bold">{p.quantity} {p.unit}</td>
                        <td className="py-2 text-right font-mono-num text-slate-500">Min {p.min_stock_level}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">{t.dashboard.expiringTitle} ({report.expiringProducts.length})</h3>
              {report.expiringProducts.length === 0 ? (
                <p className="text-xs text-slate-500">{t.dashboard.noExpiring}</p>
              ) : (
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {report.expiringProducts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 font-medium text-slate-900">{getProductDisplayName(p, lang)}</td>
                        <td className="py-2 text-right font-mono-num">{p.quantity} {p.unit}</td>
                        <td className="py-2 text-right font-mono-num text-red-600 font-semibold">{formatDateDDMMYYYY(p.expiry_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
