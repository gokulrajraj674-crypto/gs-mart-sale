import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Minus, Plus, Printer, QrCode, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateDDMMYYYY, formatINR, getProductDisplayName, translations } from '../i18n';
import type { Lang, Product, Sale, SaleItem } from '../types';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { InvoiceModal } from './InvoiceModal';
import { ProductThumb } from './ProductThumb';

interface SalesPageProps {
  lang: Lang;
}

interface CartItem {
  product: Product;
  quantity: number;
}

export const SalesPage: React.FC<SalesPageProps> = ({ lang }) => {
  const t = translations[lang];
  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Card' | 'Credit'>('Cash');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/products'),
        apiFetch<{ sales: Sale[] }>('/sales?limit=150'),
      ]);
      setProducts(pRes.products);
      setSales(sRes.sales);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sales data');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const playScanBeep = (ok: boolean) => {
    try {
      const AudioCtx = window.AudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = ok ? 920 : 240;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (ok ? 0.09 : 0.18));
      setTimeout(() => ctx.close().catch(() => {}), 300);
    } catch {
      // Ignore audio restriction
    }
  };

  const addToCart = (product: Product): boolean => {
    setError('');
    if (product.quantity <= 0) {
      setError(lang === 'ta' ? `${getProductDisplayName(product, lang)} இருப்பு இல்லை.` : `${product.name} is out of stock.`);
      return false;
    }
    const currentItem = cart.find((c) => c.product.id === product.id);
    if (currentItem && currentItem.quantity + 1 > product.quantity) {
      setError(lang === 'ta' ? 'கூடுதல் இருப்பு இல்லை.' : `Only ${product.quantity} ${product.unit} available.`);
      return false;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.quantity) return prev;
        return prev.map((c) => (c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product, quantity: 1 }];
    });
    return true;
  };

  const handleBarcodeScanned = (rawCode: string) => {
    const raw = rawCode.trim();
    if (!raw) return;
    const cleanedId = raw.replace(/^#|^id:/i, '').trim();
    const numericId = /^\d+$/.test(cleanedId) ? Number(cleanedId) : null;
    const match = products.find(
      (p) =>
        p.barcode === raw ||
        p.sku.toLowerCase() === raw.toLowerCase() ||
        (numericId !== null && p.id === numericId)
    );
    if (!match) {
      playScanBeep(false);
      setScanFeedback({ ok: false, text: `${t.sales.barcodeNotFound}: ${raw}` });
      return;
    }
    const ok = addToCart(match);
    playScanBeep(ok);
    if (ok) {
      setScanFeedback({
        ok: true,
        text: `${getProductDisplayName(match, lang)} (${formatINR(match.selling_price)}) · ${t.sales.scannedAdded}`,
      });
    } else {
      setScanFeedback({
        ok: false,
        text: lang === 'ta' ? `${getProductDisplayName(match, lang)} போதுமான இருப்பு இல்லை.` : `Insufficient stock for ${match.name}.`,
      });
    }
  };

  const updateCartQty = (productId: number, newQty: number) => {
    setError('');
    if (newQty <= 0) {
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => {
        if (c.product.id !== productId) return c;
        if (newQty > c.product.quantity) {
          setError(lang === 'ta' ? `அதிகபட்ச இருப்பு ${c.product.quantity}` : `Max available: ${c.product.quantity}`);
          return c;
        }
        return { ...c, quantity: newQty };
      })
    );
  };

  const totalUnitsSold = Number(cart.reduce((sum, item) => sum + item.quantity, 0).toFixed(2));
  const lowAfterSaleCount = cart.filter(
    (c) => Number((c.product.quantity - c.quantity).toFixed(2)) <= c.product.min_stock_level
  ).length;
  const subtotal = cart.reduce((sum, item) => sum + item.product.selling_price * item.quantity, 0);
  const gstTotal = cart.reduce((sum, item) => {
    const base = item.product.selling_price * item.quantity;
    return sum + (base * item.product.gst_rate) / 100;
  }, 0);
  const discountVal = Math.max(0, Number(discount) || 0);
  const grandTotal = Math.max(0, subtotal + gstTotal - discountVal);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ sale: Sale; items: SaleItem[] }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName.trim() || t.sales.walkIn,
          customer_phone: customerPhone.trim(),
          discount_amount: discountVal,
          payment_method: paymentMethod,
          items: cart.map((c) => ({
            product_id: c.product.id,
            quantity: c.quantity,
            unit_price: c.product.selling_price,
          })),
        }),
      });
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount('0');
      setActiveInvoice(res);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to complete sale');
    } finally {
      setSubmitting(false);
    }
  };

  const openInvoice = async (saleId: number) => {
    try {
      const res = await apiFetch<{ sale: Sale; items: SaleItem[] }>(`/sales/${saleId}`);
      setActiveInvoice(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invoice');
    }
  };

  const filteredCatalog = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const cleanedId = q.replace(/^#|^id:/i, '').trim();
    const numericId = /^\d+$/.test(cleanedId) ? Number(cleanedId) : null;
    return (
      (numericId !== null && p.id === numericId) ||
      p.name.toLowerCase().includes(q) ||
      p.name_ta.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
    );
  });

  const filteredSales = sales.filter((s) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.invoice_number.toLowerCase().includes(q) ||
      s.customer_name.toLowerCase().includes(q) ||
      s.customer_phone.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.sales.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.sales.subtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'pos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.sales.posTab}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.sales.historyTab} ({sales.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {scanFeedback && tab === 'pos' && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            scanFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{scanFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanFeedback(null)}
            className="font-semibold hover:underline"
          >
            {t.common.close}
          </button>
        </div>
      )}

      {tab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Product Picker */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={scanInputRef}
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      e.preventDefault();
                      handleBarcodeScanned(search.trim());
                      setSearch('');
                    }
                  }}
                  placeholder={t.sales.searchItem}
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setScanFeedback(null);
                  setScanOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                <span>{t.sales.scanCameraBtn}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredCatalog.map((p) => {
                const inCart = cart.find((c) => c.product.id === p.id);
                const remaining = Number((p.quantity - (inCart?.quantity ?? 0)).toFixed(2));
                const isLowRemaining = remaining <= p.min_stock_level;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={p.quantity <= 0 || remaining <= 0}
                    onClick={() => addToCart(p)}
                    className="text-left bg-white border border-slate-200 hover:border-emerald-600 disabled:opacity-50 rounded-xl p-3.5 transition-colors flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <ProductThumb
                        imageUrl={p.image_url}
                        category={p.category}
                        alt={getProductDisplayName(p, lang)}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 leading-snug">
                          {getProductDisplayName(p, lang)}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          ID #{p.id} · {p.sku} · GST {p.gst_rate}%
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="font-mono-num font-bold text-emerald-700 text-sm">
                        {formatINR(p.selling_price)} / {p.unit}
                      </span>
                      <span className={`text-xs font-mono-num ${isLowRemaining ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>
                        {inCart
                          ? `${p.quantity} → ${remaining} ${p.unit}`
                          : `${p.quantity} ${p.unit}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Live Bill Cart */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 sticky top-20"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-bold text-slate-900">{t.sales.cartTitle}</h2>
              <span className="text-xs text-slate-500 font-mono-num">{cart.length} items</span>
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">{t.sales.emptyCart}</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                {cart.map((c) => {
                  const base = c.product.selling_price * c.quantity;
                  const lineGst = (base * c.product.gst_rate) / 100;
                  const remainingQty = Number((c.product.quantity - c.quantity).toFixed(2));
                  const lowRemaining = remainingQty <= c.product.min_stock_level;
                  return (
                    <div key={c.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <ProductThumb
                          imageUrl={c.product.image_url}
                          category={c.product.category}
                          alt={getProductDisplayName(c.product, lang)}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 truncate">
                            {getProductDisplayName(c.product, lang)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {formatINR(c.product.selling_price)} × {c.quantity} {c.product.unit} (+{c.product.gst_rate}% GST)
                          </div>
                          <div
                            className={`text-[11px] font-mono-num mt-0.5 ${
                              remainingQty <= 0
                                ? 'text-red-600 font-semibold'
                                : lowRemaining
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {t.sales.afterSaleStock}: {c.product.quantity} → {remainingQty} {c.product.unit}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, Number((c.quantity - 1).toFixed(2)))}
                          className="p-1 rounded border border-slate-300 hover:bg-slate-100"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          step="0.5"
                          min="0.1"
                          value={c.quantity}
                          onChange={(e) => updateCartQty(c.product.id, Number(e.target.value))}
                          className="w-12 text-center py-1 border border-slate-300 rounded font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, Number((c.quantity + 1).toFixed(2)))}
                          className="p-1 rounded border border-slate-300 hover:bg-slate-100"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <span className="w-20 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(base + lineGst)}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, 0)}
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.sales.customerName}</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.sales.walkIn}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.sales.customerPhone}</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="98422..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.sales.discount}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.sales.paymentMethod}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5 pt-3 border-t border-slate-200 text-xs">
              {cart.length > 0 && (
                <div className="p-2.5 mb-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>{t.sales.totalUnitsSold}</span>
                    <span className="font-mono-num font-semibold">
                      {cart.length} {lang === 'ta' ? 'பொருட்கள்' : 'items'} · {totalUnitsSold} {lang === 'ta' ? 'அலகுகள்' : 'units'}
                    </span>
                  </div>
                  {lowAfterSaleCount > 0 && (
                    <div className="flex justify-between text-amber-700 font-semibold">
                      <span>{t.sales.lowAfterSale}</span>
                      <span className="font-mono-num">{lowAfterSaleCount}</span>
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{t.sales.subtotal}</span>
                <span className="font-mono-num">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t.sales.gstTotal}</span>
                <span className="font-mono-num">{formatINR(gstTotal)}</span>
              </div>
              {discountVal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>{t.sales.discount}</span>
                  <span className="font-mono-num">-{formatINR(discountVal)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>{t.sales.grandTotal}</span>
                <span className="font-mono-num text-emerald-700">{formatINR(grandTotal)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={cart.length === 0 || submitting}
              className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg min-h-[44px]"
            >
              {t.sales.completeSale}
            </button>
          </form>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={lang === 'ta' ? 'ரசீது எண் அல்லது வாடிக்கையாளர் தேடு...' : 'Search by invoice no, customer, or phone...'}
                className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredSales.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.noData}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-4 text-left font-semibold">{t.sales.invoiceNo}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.common.date}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.sales.customerName}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.sales.paymentMethod}</th>
                      <th className="py-3 px-3 text-right font-semibold">GST</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.common.amount}</th>
                      <th className="py-3 px-4 text-right font-semibold">{t.common.print}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono-num font-bold text-slate-900">{s.invoice_number}</td>
                        <td className="py-3 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatDateDDMMYYYY(s.sale_date)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{s.customer_name}</div>
                          {s.customer_phone && <div className="text-[11px] text-slate-500 font-mono-num">{s.customer_phone}</div>}
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          {s.payment_method} ·{' '}
                          <span className={s.payment_status === 'Paid' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                            {s.payment_status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600">{formatINR(s.gst_amount)}</td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900">{formatINR(s.total_amount)}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openInvoice(s.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
                          >
                            <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                            <Printer className="w-3.5 h-3.5" />
                            <span>{t.common.print}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {scanOpen && (
        <BarcodeScannerModal
          lang={lang}
          lastFeedback={scanFeedback}
          onScan={handleBarcodeScanned}
          onClose={() => {
            setScanOpen(false);
            setTimeout(() => scanInputRef.current?.focus(), 50);
          }}
        />
      )}

      {activeInvoice && (
        <InvoiceModal
          sale={activeInvoice.sale}
          items={activeInvoice.items}
          lang={lang}
          onClose={() => setActiveInvoice(null)}
        />
      )}
    </div>
  );
};
