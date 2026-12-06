import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Download, Eye, Plus, Printer, ShoppingBag, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import {
  BUSINESS_INFO,
  formatDateDDMMYYYY,
  formatINR,
  getProductDisplayName,
  getTodayISTInput,
  translations,
} from '../i18n';
import type { Lang, Product, Purchase, PurchaseItem, Supplier } from '../types';
import { ProductThumb } from './ProductThumb';

interface PurchasesPageProps {
  lang: Lang;
}

interface PurchaseLineDraft {
  product_id: string;
  quantity: string;
  purchase_price: string;
  gst_rate: string;
  expiry_date: string;
}

export const PurchasesPage: React.FC<PurchasesPageProps> = ({ lang }) => {
  const t = translations[lang];
  const [tab, setTab] = useState<'history' | 'orderlist'>('history');
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Order Product List state
  const [orderScope, setOrderScope] = useState<'low' | 'all'>('low');
  const [orderSupplierFilter, setOrderSupplierFilter] = useState<string>('ALL');
  const [orderQtyMap, setOrderQtyMap] = useState<Record<number, string>>({});
  const [selectedOrderIds, setSelectedOrderIds] = useState<Record<number, boolean>>({});

  // New Purchase modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayISTInput());
  const [paymentStatus, setPaymentStatus] = useState<'Paid' | 'Partial' | 'Pending'>('Paid');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const [detailModal, setDetailModal] = useState<{ purchase: Purchase; items: PurchaseItem[] } | null>(null);
  const [paymentModal, setPaymentModal] = useState<Purchase | null>(null);
  const [newPaidInput, setNewPaidInput] = useState('');

  const getSuggestedOrderQty = (p: Product): number => {
    if (p.quantity <= p.min_stock_level) {
      return Math.max(1, Number((p.min_stock_level * 2 - p.quantity).toFixed(2)));
    }
    return Math.max(1, p.min_stock_level || 5);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [puRes, sRes, prRes] = await Promise.all([
        apiFetch<{ purchases: Purchase[] }>('/purchases?limit=150'),
        apiFetch<{ suppliers: Supplier[] }>('/suppliers'),
        apiFetch<{ products: Product[] }>('/products'),
      ]);
      setPurchases(puRes.purchases);
      setSuppliers(sRes.suppliers);
      setProducts(prRes.products);

      setOrderQtyMap((prev) => {
        const next: Record<number, string> = { ...prev };
        for (const p of prRes.products) {
          if (next[p.id] === undefined) {
            const suggested =
              p.quantity <= p.min_stock_level
                ? Math.max(1, Number((p.min_stock_level * 2 - p.quantity).toFixed(2)))
                : Math.max(1, p.min_stock_level || 5);
            next[p.id] = String(suggested);
          }
        }
        return next;
      });
      setSelectedOrderIds((prev) => {
        const next: Record<number, boolean> = { ...prev };
        for (const p of prRes.products) {
          if (next[p.id] === undefined) {
            next[p.id] = p.quantity <= p.min_stock_level;
          }
        }
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lowStockCount = products.filter((p) => p.quantity <= p.min_stock_level).length;

  const visibleOrderProducts = products.filter((p) => {
    if (orderScope === 'low' && p.quantity > p.min_stock_level) return false;
    if (orderSupplierFilter !== 'ALL') {
      if (orderSupplierFilter === 'NONE') return !p.supplier_id;
      if (String(p.supplier_id ?? '') !== orderSupplierFilter) return false;
    }
    return true;
  });

  const selectedOrderProducts = visibleOrderProducts.filter((p) => selectedOrderIds[p.id]);
  const orderSummary = selectedOrderProducts.reduce(
    (acc, p) => {
      const qty = Math.max(0, Number(orderQtyMap[p.id] ?? getSuggestedOrderQty(p)) || 0);
      return {
        units: acc.units + qty,
        cost: acc.cost + qty * p.purchase_price,
      };
    },
    { units: 0, cost: 0 }
  );

  const toggleAllVisibleOrder = (checked: boolean) => {
    setSelectedOrderIds((prev) => {
      const next = { ...prev };
      for (const p of visibleOrderProducts) {
        next[p.id] = checked;
      }
      return next;
    });
  };

  const openPurchaseFromOrderList = () => {
    const itemsToOrder = selectedOrderProducts.length > 0 ? selectedOrderProducts : visibleOrderProducts;
    if (itemsToOrder.length === 0) return;
    const inferredSupplier =
      orderSupplierFilter !== 'ALL' && orderSupplierFilter !== 'NONE'
        ? orderSupplierFilter
        : String(itemsToOrder.find((p) => p.supplier_id)?.supplier_id ?? suppliers[0]?.id ?? '');

    setSupplierId(inferredSupplier);
    setSupplierInvoiceNo('');
    setPurchaseDate(getTodayISTInput());
    setPaymentStatus('Paid');
    setPaidAmount('');
    setNotes(lang === 'ta' ? 'குறைந்த சரக்கு ஆர்டர் பட்டியலிலிருந்து உருவாக்கப்பட்டது' : 'Generated from Order Product List');
    setLines(
      itemsToOrder.map((p) => ({
        product_id: String(p.id),
        quantity: String(Math.max(1, Number(orderQtyMap[p.id] ?? getSuggestedOrderQty(p)) || 1)),
        purchase_price: String(p.purchase_price),
        gst_rate: String(p.gst_rate),
        expiry_date: p.expiry_date || '',
      }))
    );
    setShowNewModal(true);
  };

  const downloadOrderListCsv = () => {
    const rowsToExport = selectedOrderProducts.length > 0 ? selectedOrderProducts : visibleOrderProducts;
    if (rowsToExport.length === 0) return;
    const headers = [
      'Product ID',
      'SKU',
      'Product Name (EN)',
      'Product Name (TA)',
      'Supplier',
      'Current Stock',
      'Min Stock',
      'Order Qty',
      'Unit',
      'Purchase Rate (INR)',
      'Est. Line Cost (INR)',
    ];
    const csvRows = rowsToExport.map((p) => {
      const qty = Math.max(0, Number(orderQtyMap[p.id] ?? getSuggestedOrderQty(p)) || 0);
      const lineCost = (qty * p.purchase_price).toFixed(2);
      return [
        p.id,
        p.sku,
        p.name,
        p.name_ta,
        p.supplier_name || '-',
        p.quantity,
        p.min_stock_level,
        qty,
        p.unit,
        p.purchase_price.toFixed(2),
        lineCost,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = `\uFEFF${[headers.join(','), ...csvRows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gs-mart-order-list-${formatDateDDMMYYYY(getTodayISTInput())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openNewPurchase = () => {
    const firstProd = products[0];
    setSupplierId(suppliers[0] ? String(suppliers[0].id) : '');
    setSupplierInvoiceNo('');
    setPurchaseDate(getTodayISTInput());
    setPaymentStatus('Paid');
    setPaidAmount('');
    setNotes('');
    setLines(
      firstProd
        ? [
            {
              product_id: String(firstProd.id),
              quantity: '10',
              purchase_price: String(firstProd.purchase_price),
              gst_rate: String(firstProd.gst_rate),
              expiry_date: firstProd.expiry_date || '',
            },
          ]
        : []
    );
    setShowNewModal(true);
  };

  const addLine = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    setLines((prev) => [
      ...prev,
      {
        product_id: String(firstProd.id),
        quantity: '1',
        purchase_price: String(firstProd.purchase_price),
        gst_rate: String(firstProd.gst_rate),
        expiry_date: firstProd.expiry_date || '',
      },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<PurchaseLineDraft>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.product_id) {
          const p = products.find((x) => x.id === Number(patch.product_id));
          if (p) {
            next.purchase_price = String(p.purchase_price);
            next.gst_rate = String(p.gst_rate);
            next.expiry_date = p.expiry_date || '';
          }
        }
        return next;
      })
    );
  };

  const draftTotals = lines.reduce(
    (acc, row) => {
      const qty = Number(row.quantity) || 0;
      const cost = Number(row.purchase_price) || 0;
      const gstRate = Number(row.gst_rate) || 0;
      const base = qty * cost;
      const gst = (base * gstRate) / 100;
      return {
        subtotal: acc.subtotal + base,
        gst: acc.gst + gst,
        total: acc.total + base + gst,
      };
    },
    { subtotal: 0, gst: 0, total: 0 }
  );

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || lines.length === 0) return;
    setSaving(true);
    setError('');
    try {
      await apiFetch('/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(supplierId),
          supplier_invoice_no: supplierInvoiceNo,
          purchase_date: purchaseDate,
          payment_status: paymentStatus,
          paid_amount: paymentStatus === 'Partial' ? Number(paidAmount) || 0 : 0,
          notes,
          items: lines.map((l) => ({
            product_id: Number(l.product_id),
            quantity: Number(l.quantity),
            purchase_price: Number(l.purchase_price),
            gst_rate: Number(l.gst_rate),
            expiry_date: l.expiry_date,
          })),
        }),
      });
      setShowNewModal(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase');
    } finally {
      setSaving(false);
    }
  };

  const viewPurchaseDetail = async (id: number) => {
    try {
      const res = await apiFetch<{ purchase: Purchase; items: PurchaseItem[] }>(`/purchases/${id}`);
      setDetailModal(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load purchase details');
    }
  };

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal) return;
    setSaving(true);
    try {
      await apiFetch(`/purchases/${paymentModal.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ paid_amount: Number(newPaidInput) }),
      });
      setPaymentModal(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.purchases.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.purchases.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.purchases.purchaseHistory} ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('orderlist')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'orderlist' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.purchases.orderListTab} ({lowStockCount})
            </button>
          </div>

          <button
            type="button"
            onClick={openNewPurchase}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Plus className="w-4 h-4" />
            <span>{t.purchases.newPurchase}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>
          ) : purchases.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-500">{t.common.noData}</p>
              <button
                type="button"
                onClick={openNewPurchase}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
              >
                {t.purchases.newPurchase}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'கொள்முதல் எண்' : 'Purchase No'}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.common.date}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.common.supplier}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.common.amount}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.purchases.paidAmount}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.common.status}</th>
                    <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.map((p) => {
                    const due = Math.max(0, p.total_amount - p.paid_amount);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-mono-num font-bold text-slate-900">{p.purchase_number}</div>
                          {p.supplier_invoice_no && (
                            <div className="text-[11px] text-slate-500 font-mono-num">Ref: {p.supplier_invoice_no}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatDateDDMMYYYY(p.purchase_date)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{p.supplier_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">{p.supplier_phone}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {formatINR(p.total_amount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700 whitespace-nowrap">
                          <div>{formatINR(p.paid_amount)}</div>
                          {due > 0 && <div className="text-[11px] text-red-600">Due: {formatINR(due)}</div>}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              p.payment_status === 'Paid'
                                ? 'text-emerald-700'
                                : p.payment_status === 'Partial'
                                  ? 'text-amber-700'
                                  : 'text-red-600'
                            }`}
                          >
                            {p.payment_status === 'Paid'
                              ? t.common.paid
                              : p.payment_status === 'Partial'
                                ? t.common.partial
                                : t.common.pending}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => viewPurchaseDetail(p.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                              title="View Items"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {p.payment_status !== 'Paid' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPaymentModal(p);
                                  setNewPaidInput(String(p.total_amount));
                                }}
                                className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
                              >
                                {t.purchases.recordPayment}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'orderlist' && (
        <div className="space-y-4">
          {/* Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setOrderScope('low')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    orderScope === 'low' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'ta' ? `குறைந்த சரக்கு (${lowStockCount})` : `Low-Stock Items (${lowStockCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setOrderScope('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    orderScope === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang === 'ta' ? `அனைத்து பொருட்கள் (${products.length})` : `All Products (${products.length})`}
                </button>
              </div>

              <select
                value={orderSupplierFilter}
                onChange={(e) => setOrderSupplierFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">{t.common.all} ({t.common.supplier})</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={String(s.id)}>{s.name}</option>
                ))}
                <option value="NONE">{lang === 'ta' ? 'சப்ளையர் இல்லை' : 'Unassigned Supplier'}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={visibleOrderProducts.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.purchases.printOrderList}</span>
              </button>
              <button
                type="button"
                disabled={visibleOrderProducts.length === 0}
                onClick={downloadOrderListCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.common.exportCsv}</span>
              </button>
              <button
                type="button"
                disabled={visibleOrderProducts.length === 0}
                onClick={openPurchaseFromOrderList}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {t.purchases.createPurchaseOrder} ({selectedOrderProducts.length})
                </span>
              </button>
            </div>
          </div>

          {/* Printable Order Product List */}
          <div id="printable-order-list" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {BUSINESS_INFO.name} · {t.purchases.orderListTab}
                </h2>
                <p className="text-xs text-slate-500">
                  {BUSINESS_INFO.locationEn} · Ph: {BUSINESS_INFO.phone} · {formatDateDDMMYYYY(getTodayISTInput())}
                </p>
              </div>
              <div className="text-xs font-mono-num text-right">
                <div className="text-slate-600">
                  {lang === 'ta' ? 'தேர்ந்தெடுத்த பொருட்கள்' : 'Selected Items'}:{' '}
                  <strong className="text-slate-900">{selectedOrderProducts.length}</strong> ·{' '}
                  <strong className="text-slate-900">{Number(orderSummary.units.toFixed(2))}</strong> {lang === 'ta' ? 'அலகுகள்' : 'units'}
                </div>
                <div className="text-sm font-bold text-emerald-700">
                  {t.purchases.estOrderCost}: {formatINR(orderSummary.cost)}
                </div>
              </div>
            </div>

            {visibleOrderProducts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {orderScope === 'low' ? t.dashboard.allHealthy : t.common.noData}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-3 text-center no-print">
                        <input
                          type="checkbox"
                          checked={
                            visibleOrderProducts.length > 0 &&
                            visibleOrderProducts.every((p) => Boolean(selectedOrderIds[p.id]))
                          }
                          onChange={(e) => toggleAllVisibleOrder(e.target.checked)}
                          aria-label="Select all order items"
                          className="rounded border-slate-300 text-emerald-700"
                        />
                      </th>
                      <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'பொருள் / ID' : 'Product / ID'}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.common.supplier}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.products.currentQty}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.products.minStock}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.purchases.orderQty}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.products.purchasePrice}</th>
                      <th className="py-3 px-4 text-right font-semibold">{t.common.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleOrderProducts.map((p) => {
                      const checked = Boolean(selectedOrderIds[p.id]);
                      const qtyStr = orderQtyMap[p.id] ?? String(getSuggestedOrderQty(p));
                      const qtyNum = Math.max(0, Number(qtyStr) || 0);
                      const lineCost = qtyNum * p.purchase_price;
                      const isLow = p.quantity <= p.min_stock_level;
                      return (
                        <tr key={p.id} className={checked ? 'bg-emerald-50/30 hover:bg-emerald-50/60' : 'hover:bg-slate-50'}>
                          <td className="py-3 px-3 text-center no-print">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedOrderIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                              }
                              aria-label={`Select ${p.name}`}
                              className={`p-1 rounded ${checked ? 'text-emerald-700' : 'text-slate-400 hover:text-slate-700'}`}
                            >
                              <CheckSquare className="w-4 h-4" />
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <ProductThumb
                                imageUrl={p.image_url}
                                category={p.category}
                                alt={getProductDisplayName(p, lang)}
                                size="sm"
                              />
                              <div>
                                <div className="font-semibold text-slate-900">{getProductDisplayName(p, lang)}</div>
                                <div className="text-[11px] text-slate-500 font-mono-num">
                                  ID #{p.id} · {p.sku}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            <div>{p.supplier_name || '—'}</div>
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono-num font-bold whitespace-nowrap ${
                              p.quantity <= 0 ? 'text-red-700' : isLow ? 'text-amber-700' : 'text-slate-900'
                            }`}
                          >
                            {p.quantity} {p.unit}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                            {p.min_stock_level} {p.unit}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={qtyStr}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setOrderQtyMap((prev) => ({ ...prev, [p.id]: val }));
                                  if (Number(val) > 0 && !selectedOrderIds[p.id]) {
                                    setSelectedOrderIds((prev) => ({ ...prev, [p.id]: true }));
                                  }
                                }}
                                className="w-20 px-2 py-1 text-right border border-slate-300 rounded-lg font-mono-num bg-white"
                              />
                              <span className="text-slate-500 font-mono-num">{p.unit}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num text-slate-700 whitespace-nowrap">
                            {formatINR(p.purchase_price)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {formatINR(lineCost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Purchase Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">{t.purchases.newPurchase}</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="p-6 overflow-y-auto space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.common.supplier} *</label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.purchases.supplierInvoice}</label>
                  <input
                    type="text"
                    value={supplierInvoiceNo}
                    onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                    placeholder="INV-2026-01"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.purchases.purchaseDate} *</label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">{lang === 'ta' ? 'கொள்முதல் பொருட்கள்' : 'Purchased Items'}</span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="px-3 py-1.5 border border-emerald-700 text-emerald-700 hover:bg-emerald-50 rounded-lg font-semibold"
                  >
                    {t.purchases.addItemRow}
                  </button>
                </div>

                <div className="space-y-2">
                  {lines.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 items-end">
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] text-slate-600 mb-1">{lang === 'ta' ? 'பொருள்' : 'Product'}</label>
                        <select
                          value={row.product_id}
                          onChange={(e) => updateLine(idx, { product_id: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {getProductDisplayName(p, lang)} ({p.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-slate-600 mb-1">{t.common.quantity}</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={row.quantity}
                          onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-slate-600 mb-1">{t.products.purchasePrice}</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={row.purchase_price}
                          onChange={(e) => updateLine(idx, { purchase_price: e.target.value })}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num bg-white"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] text-slate-600 mb-1">GST%</label>
                        <input
                          type="number"
                          min="0"
                          max="28"
                          value={row.gst_rate}
                          onChange={(e) => updateLine(idx, { gst_rate: e.target.value })}
                          className="w-full px-2 py-2 border border-slate-300 rounded-lg font-mono-num bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-slate-600 mb-1">{t.products.expiryDate}</label>
                        <input
                          type="date"
                          value={row.expiry_date}
                          onChange={(e) => updateLine(idx, { expiry_date: e.target.value })}
                          className="w-full px-2 py-2 border border-slate-300 rounded-lg font-mono-num bg-white"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          disabled={lines.length <= 1}
                          className="p-2 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.common.status}</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Paid">{t.common.paid}</option>
                    <option value="Partial">{t.common.partial}</option>
                    <option value="Pending">{t.common.pending}</option>
                  </select>
                </div>
                {paymentStatus === 'Partial' && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">{t.purchases.paidAmount}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                  </div>
                )}
                <div className={paymentStatus === 'Partial' ? '' : 'sm:col-span-2'}>
                  <label className="block font-medium text-slate-700 mb-1">{t.stock.reason}</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200">
                <div className="text-sm font-bold text-slate-900 font-mono-num">
                  {t.common.amount}: {formatINR(draftTotals.total)}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (Sub: {formatINR(draftTotals.subtotal)} + GST: {formatINR(draftTotals.gst)})
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewModal(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold"
                  >
                    {t.purchases.savePurchase}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase Detail Modal */}
      {detailModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 font-mono-num">
                {detailModal.purchase.purchase_number} · {detailModal.purchase.supplier_name}
              </h3>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto max-h-[75vh] space-y-4 text-xs">
              <div className="flex flex-wrap justify-between gap-2 text-slate-600">
                <span>{t.common.date}: <strong className="font-mono-num">{formatDateDDMMYYYY(detailModal.purchase.purchase_date)}</strong></span>
                <span>{t.purchases.supplierInvoice}: <strong className="font-mono-num">{detailModal.purchase.supplier_invoice_no || '—'}</strong></span>
                <span>{t.common.amount}: <strong className="font-mono-num text-slate-900">{formatINR(detailModal.purchase.total_amount)}</strong></span>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-left font-semibold">{lang === 'ta' ? 'பொருள்' : 'Product'}</th>
                    <th className="py-2 text-right font-semibold">{t.common.quantity}</th>
                    <th className="py-2 text-right font-semibold">{t.products.purchasePrice}</th>
                    <th className="py-2 text-right font-semibold">GST</th>
                    <th className="py-2 text-right font-semibold">{t.common.amount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailModal.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 font-medium text-slate-900">{it.product_name}</td>
                      <td className="py-2 text-right font-mono-num">{it.quantity} {it.unit}</td>
                      <td className="py-2 text-right font-mono-num">{formatINR(it.purchase_price)}</td>
                      <td className="py-2 text-right font-mono-num">{it.gst_rate}%</td>
                      <td className="py-2 text-right font-mono-num font-semibold">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Update Payment Modal */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">{t.purchases.recordPayment}</h3>
              <button type="button" onClick={() => setPaymentModal(null)} className="p-1.5 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdatePayment} className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                <strong className="font-mono-num">{paymentModal.purchase_number}</strong> · Total: <strong className="font-mono-num">{formatINR(paymentModal.total_amount)}</strong>
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.purchases.paidAmount}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={paymentModal.total_amount}
                  required
                  value={newPaidInput}
                  onChange={(e) => setNewPaidInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPaymentModal(null)} className="px-3.5 py-2 border border-slate-300 rounded-lg">
                  {t.common.cancel}
                </button>
                <button type="submit" disabled={saving} className="px-3.5 py-2 bg-emerald-700 text-white rounded-lg font-semibold">
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
