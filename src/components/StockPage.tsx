import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, Eye, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import {
  formatDateDDMMYYYY,
  formatDateTimeIST,
  formatINR,
  getProductDisplayName,
  getTodayISTInput,
  translations,
} from '../i18n';
import type { AuthUser, Lang, Product, StockMovement } from '../types';
import { ProductBarcode } from './ProductBarcode';
import { ProductThumb } from './ProductThumb';

interface StockPageProps {
  lang: Lang;
  user: AuthUser;
}

export const StockPage: React.FC<StockPageProps> = ({ lang, user }) => {
  const t = translations[lang];
  const canAdjust = user.role === 'admin' || user.permissions.includes('manage_stock');
  const canDeleteProducts = user.role === 'admin' || user.permissions.includes('manage_products');

  const [tab, setTab] = useState<'ledger' | 'lowstock' | 'alerts' | 'movements'>('ledger');
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [search, setSearch] = useState('');

  const [checkedProduct, setCheckedProduct] = useState<Product | null>(null);
  const [checkingId, setCheckingId] = useState(false);

  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [moveType, setMoveType] = useState<'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT'>('STOCK_IN');
  const [qtyInput, setQtyInput] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingExpired, setDeletingExpired] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, mRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/products'),
        apiFetch<{ movements: StockMovement[] }>('/stock/movements?limit=150'),
      ]);
      setProducts(pRes.products);
      setMovements(mRes.movements);
      setCheckedProduct((prev) => (prev ? pRes.products.find((p) => p.id === prev.id) ?? null : null));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load stock data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const today = getTodayISTInput();
  const thirtyDaysLater = (() => {
    const dt = new Date(`${today}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 30);
    return dt.toISOString().slice(0, 10);
  })();

  const parsedSearchId = (() => {
    const cleaned = search.trim().replace(/^#|^id:/i, '').trim();
    return /^\d+$/.test(cleaned) ? Number(cleaned) : null;
  })();

  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (parsedSearchId !== null && p.id === parsedSearchId) ||
      p.name.toLowerCase().includes(q) ||
      p.name_ta.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q)
    );
  });

  const lowStockProducts = products
    .filter((p) => p.quantity <= p.min_stock_level)
    .sort((a, b) => a.quantity - a.min_stock_level - (b.quantity - b.min_stock_level));

  const expiredProducts = products.filter((p) => Boolean(p.expiry_date && p.expiry_date < today));

  const alertProducts = products.filter(
    (p) => p.quantity <= p.min_stock_level || (p.expiry_date && p.expiry_date <= thirtyDaysLater)
  );

  const handleCheckStockById = async (idToCheck: number) => {
    setCheckingId(true);
    setError('');
    try {
      const res = await apiFetch<{ product: Product }>(`/products/${idToCheck}`);
      setCheckedProduct(res.product);
    } catch (err: unknown) {
      setCheckedProduct(null);
      setError(err instanceof Error ? err.message : 'Product not found');
    } finally {
      setCheckingId(false);
    }
  };

  const openAdjust = (p: Product, type: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' = 'STOCK_IN') => {
    setAdjustProduct(p);
    setMoveType(type);
    setQtyInput('');
    setReason('');
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    setSaving(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await apiFetch<{ product: Product }>('/stock/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: adjustProduct.id,
          movement_type: moveType,
          quantity: Number(qtyInput),
          reason,
        }),
      });
      const updated = res.product;
      setStatusMessage(
        lang === 'ta'
          ? `${getProductDisplayName(updated, lang)} (ID #${updated.id}) இருப்பு: ${updated.quantity} ${updated.unit}`
          : `${getProductDisplayName(updated, lang)} (ID #${updated.id}) stock updated to ${updated.quantity} ${updated.unit}.`
      );
      setAdjustProduct(null);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpired = async () => {
    if (expiredProducts.length === 0) return;
    const msg =
      lang === 'ta'
        ? `காலாவதியான ${expiredProducts.length} பொருட்களையும் நிரந்தரமாக நீக்க விரும்புகிறீர்களா?`
        : `Permanently delete all ${expiredProducts.length} expired product(s)?`;
    if (!window.confirm(msg)) return;
    setDeletingExpired(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await apiFetch<{ deletedCount: number; deletedNames: string[] }>('/products/expired', {
        method: 'DELETE',
      });
      setStatusMessage(
        lang === 'ta'
          ? `காலாவதியான ${res.deletedCount} பொருட்கள் நீக்கப்பட்டன.`
          : `Deleted ${res.deletedCount} expired product(s).`
      );
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete expired products');
    } finally {
      setDeletingExpired(false);
    }
  };

  const previewNewQty = (() => {
    if (!adjustProduct) return 0;
    const val = Number(qtyInput || 0);
    if (!Number.isFinite(val)) return adjustProduct.quantity;
    if (moveType === 'STOCK_IN') return Number((adjustProduct.quantity + val).toFixed(3));
    if (moveType === 'STOCK_OUT') return Number((adjustProduct.quantity - val).toFixed(3));
    return Number(val.toFixed(3));
  })();

  const renderStockActions = (p: Product) => (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => handleCheckStockById(p.id)}
        title={t.stock.checkStockBtn}
        aria-label={t.stock.checkStockBtn}
        className="inline-flex items-center gap-1 px-2 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-medium"
      >
        <Eye className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">{lang === 'ta' ? 'பார்' : 'Check'}</span>
      </button>
      {canAdjust && (
        <>
          <button
            type="button"
            onClick={() => openAdjust(p, 'STOCK_IN')}
            title={t.stock.increaseBtn}
            aria-label={t.stock.increaseBtn}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{lang === 'ta' ? 'கூட்டு' : 'Add'}</span>
          </button>
          <button
            type="button"
            onClick={() => openAdjust(p, 'STOCK_OUT')}
            title={t.stock.reduceBtn}
            aria-label={t.stock.reduceBtn}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-semibold"
          >
            <Minus className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{lang === 'ta' ? 'குறை' : 'Reduce'}</span>
          </button>
          <button
            type="button"
            onClick={() => openAdjust(p, 'ADJUSTMENT')}
            title={t.stock.adjustBtn}
            aria-label={t.stock.adjustBtn}
            className="p-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg"
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.stock.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.stock.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canDeleteProducts && expiredProducts.length > 0 && (
            <button
              type="button"
              disabled={deletingExpired}
              onClick={handleDeleteExpired}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {t.products.deleteExpired} ({expiredProducts.length})
              </span>
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            {[
              { id: 'ledger', label: t.stock.ledgerTab },
              { id: 'lowstock', label: `${t.stock.lowStockTab} (${lowStockProducts.length})` },
              { id: 'alerts', label: `${t.stock.alertsTab} (${alertProducts.length})` },
              { id: 'movements', label: t.stock.movementsTab },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  tab === item.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            className="text-emerald-700 hover:text-emerald-900 font-semibold"
          >
            {t.common.close}
          </button>
        </div>
      )}

      {/* Available Stock Snapshot Card (when checking by ID or clicking Check Stock) */}
      {checkedProduct && (
        <div className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <ProductThumb
                imageUrl={checkedProduct.image_url}
                category={checkedProduct.category}
                alt={getProductDisplayName(checkedProduct, lang)}
                size="lg"
              />
              <div>
                <div className="text-xs font-mono-num font-semibold text-emerald-700">
                  ID #{checkedProduct.id} · {checkedProduct.sku} · {checkedProduct.barcode}
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  {getProductDisplayName(checkedProduct, lang)}
                </h2>
                {lang === 'ta' && checkedProduct.name !== checkedProduct.name_ta && (
                  <p className="text-xs text-slate-500">{checkedProduct.name}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 hidden sm:block">
                <ProductBarcode value={checkedProduct.barcode} height={30} width={1.25} fontSize={10} />
              </div>
              {canAdjust && (
                <>
                  <button
                    type="button"
                    onClick={() => openAdjust(checkedProduct, 'STOCK_IN')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.stock.increaseBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAdjust(checkedProduct, 'STOCK_OUT')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>{t.stock.reduceBtn}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setCheckedProduct(null)}
                aria-label={t.common.close}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="p-3 rounded-lg bg-slate-50">
              <div className="text-slate-500">{t.products.currentQty}</div>
              <div
                className={`text-lg font-bold font-mono-num mt-0.5 ${
                  checkedProduct.quantity <= 0
                    ? 'text-red-700'
                    : checkedProduct.quantity <= checkedProduct.min_stock_level
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {checkedProduct.quantity} {checkedProduct.unit}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50">
              <div className="text-slate-500">{t.products.minStock}</div>
              <div className="text-base font-bold font-mono-num text-slate-900 mt-0.5">
                {checkedProduct.min_stock_level} {checkedProduct.unit}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50">
              <div className="text-slate-500">{t.products.sellingPrice}</div>
              <div className="text-base font-bold font-mono-num text-slate-900 mt-0.5">
                {formatINR(checkedProduct.selling_price)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50">
              <div className="text-slate-500">{t.products.expiryDate}</div>
              <div
                className={`text-base font-bold font-mono-num mt-0.5 ${
                  checkedProduct.expiry_date && checkedProduct.expiry_date < today ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatDateDDMMYYYY(checkedProduct.expiry_date)}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 max-w-lg">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && parsedSearchId !== null) {
                    e.preventDefault();
                    handleCheckStockById(parsedSearchId);
                  }
                }}
                placeholder={t.products.searchPlaceholder}
                className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            {parsedSearchId !== null && (
              <button
                type="button"
                disabled={checkingId}
                onClick={() => handleCheckStockById(parsedSearchId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ta' ? `ID #${parsedSearchId} இருப்பு சரிபார்` : `Check Stock ID #${parsedSearchId}`}
                </span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.noData}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'பொருள் / ID' : 'Product / ID'}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.products.currentQty}</th>
                      <th className="py-3 px-3 text-right font-semibold">{t.products.minStock}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.products.expiryDate}</th>
                      <th className="py-3 px-3 text-left font-semibold">{t.common.status}</th>
                      <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => {
                      const isLow = p.quantity <= p.min_stock_level;
                      const isExpired = Boolean(p.expiry_date && p.expiry_date < today);
                      const isExpiring = Boolean(p.expiry_date && p.expiry_date >= today && p.expiry_date <= thirtyDaysLater);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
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
                          <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                            {p.quantity} {p.unit}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                            {p.min_stock_level} {p.unit}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                            {formatDateDDMMYYYY(p.expiry_date)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                isExpired || p.quantity <= 0
                                  ? 'text-red-700'
                                  : isLow || isExpiring
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {isExpired
                                ? lang === 'ta' ? 'காலாவதியானது' : 'Expired'
                                : p.quantity <= 0
                                  ? lang === 'ta' ? 'இருப்பு இல்லை' : 'Out of Stock'
                                  : isLow
                                    ? lang === 'ta' ? 'குறைந்த இருப்பு' : 'Low Stock'
                                    : isExpiring
                                      ? lang === 'ta' ? 'விரைவில் காலாவதி' : 'Expiring Soon'
                                      : lang === 'ta' ? 'போதுமான இருப்பு' : 'Healthy'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {renderStockActions(p)}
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

      {tab === 'lowstock' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {lowStockProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.dashboard.allHealthy}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'பொருள் / ID' : 'Product / ID'}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.products.currentQty}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.products.minStock}</th>
                    <th className="py-3 px-3 text-right font-semibold">{lang === 'ta' ? 'பற்றாக்குறை' : 'Shortfall'}</th>
                    <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lowStockProducts.map((p) => {
                    const shortfall = Math.max(0, Number((p.min_stock_level - p.quantity).toFixed(2)));
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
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
                                ID #{p.id} · {p.sku} · {p.supplier_name || '—'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={`py-3 px-3 text-right font-mono-num font-bold ${p.quantity <= 0 ? 'text-red-700' : 'text-amber-700'}`}>
                          {p.quantity} {p.unit}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                          {p.min_stock_level} {p.unit}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-red-700">
                          -{shortfall} {p.unit}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {renderStockActions(p)}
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

      {tab === 'alerts' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {alertProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.dashboard.allHealthy}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'பொருள் / ID' : 'Product / ID'}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.products.currentQty}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.products.minStock}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.products.expiryDate}</th>
                    <th className="py-3 px-3 text-left font-semibold">{lang === 'ta' ? 'எச்சரிக்கை' : 'Alert'}</th>
                    <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {alertProducts.map((p) => {
                    const isLow = p.quantity <= p.min_stock_level;
                    const isExpired = Boolean(p.expiry_date && p.expiry_date < today);
                    const isExpiring = Boolean(p.expiry_date && p.expiry_date >= today && p.expiry_date <= thirtyDaysLater);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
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
                                ID #{p.id} · {p.sku} · {p.supplier_name || '—'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900">{p.quantity} {p.unit}</td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600">{p.min_stock_level} {p.unit}</td>
                        <td className={`py-3 px-3 font-mono-num ${isExpired ? 'text-red-700 font-bold' : 'text-slate-600'}`}>
                          {formatDateDDMMYYYY(p.expiry_date)}
                        </td>
                        <td className={`py-3 px-3 font-semibold ${isExpired ? 'text-red-700' : 'text-amber-700'}`}>
                          {[
                            isExpired ? (lang === 'ta' ? 'காலாவதியானது' : 'Expired') : '',
                            isExpiring ? (lang === 'ta' ? 'விரைவில் காலாவதி' : 'Expiring Soon') : '',
                            isLow ? (lang === 'ta' ? 'குறைந்த சரக்கு' : 'Low Stock') : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {renderStockActions(p)}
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

      {tab === 'movements' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {movements.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{t.common.date}</th>
                    <th className="py-3 px-3 text-left font-semibold">{lang === 'ta' ? 'பொருள்' : 'Product'}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.stock.movementType}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.stock.prevQty}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.stock.change}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.stock.newQty}</th>
                    <th className="py-3 px-4 text-left font-semibold">{t.stock.reason}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                        {formatDateTimeIST(m.created_at)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{getProductDisplayName(m, lang)}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          ID #{m.product_id} · {m.sku}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-num font-semibold text-slate-700 whitespace-nowrap">
                        {m.movement_type}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-600">{m.previous_qty}</td>
                      <td className={`py-3 px-3 text-right font-mono-num font-bold ${m.quantity_change >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change} {m.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">{m.new_qty} {m.unit}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{m.reason}</div>
                        <div className="text-[11px] text-slate-400">{m.user_name || 'System'}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Stock Adjustment Modal (Increase / Reduce / Exact Set) */}
      {adjustProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {moveType === 'STOCK_IN'
                  ? t.stock.increaseBtn
                  : moveType === 'STOCK_OUT'
                    ? t.stock.reduceBtn
                    : t.stock.adjustBtn}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustProduct(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="p-6 space-y-4 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-3">
                <ProductThumb
                  imageUrl={adjustProduct.image_url}
                  category={adjustProduct.category}
                  alt={getProductDisplayName(adjustProduct, lang)}
                  size="md"
                />
                <div>
                  <p className="font-semibold text-slate-900">{getProductDisplayName(adjustProduct, lang)}</p>
                  <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                    ID #{adjustProduct.id} · {t.products.currentQty}: {adjustProduct.quantity} {adjustProduct.unit}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.stock.movementType}</label>
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value as typeof moveType)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="STOCK_IN">{t.stock.stockIn}</option>
                  <option value="STOCK_OUT">{t.stock.stockOut}</option>
                  <option value="ADJUSTMENT">{t.stock.adjustment}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {moveType === 'ADJUSTMENT' ? t.stock.newQty : t.common.quantity} ({adjustProduct.unit}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={moveType === 'ADJUSTMENT' ? '0' : '0.01'}
                  required
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
                {moveType !== 'ADJUSTMENT' && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[1, 5, 10, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQtyInput(String(preset))}
                        className="px-2.5 py-1 text-xs font-mono-num font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                      >
                        {moveType === 'STOCK_IN' ? `+${preset}` : `-${preset}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">{t.stock.newQty}</span>
                <span className={`font-mono-num font-bold ${previewNewQty < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                  {previewNewQty} {adjustProduct.unit}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.stock.reason}</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={lang === 'ta' ? 'உதா: சரக்கு எண்ணிக்கை சரிபார்ப்பு / சேதம்' : 'e.g., Restock / Damaged pack'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving || previewNewQty < 0}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60"
                >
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
