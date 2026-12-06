import React, { useCallback, useEffect, useState } from 'react';
import { Barcode, Edit2, ImagePlus, IndianRupee, Plus, Printer, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import {
  CATEGORIES,
  CATEGORY_DEFAULT_IMAGES,
  CATEGORY_TA,
  UNITS,
  formatDateDDMMYYYY,
  formatINR,
  getProductDisplayName,
  getTodayISTInput,
  translations,
} from '../i18n';
import type { AuthUser, Lang, Product, Supplier } from '../types';
import { BarcodeSheetModal, ProductBarcode } from './ProductBarcode';
import { ProductThumb } from './ProductThumb';

interface ProductsPageProps {
  lang: Lang;
  user: AuthUser;
}

const emptyForm = {
  name: '',
  name_ta: '',
  barcode: '',
  sku: '',
  category: 'Grains & Pulses',
  purchase_price: '',
  selling_price: '',
  gst_rate: '0',
  quantity: '0',
  unit: 'pack',
  supplier_id: '',
  expiry_date: '',
  min_stock_level: '5',
  image_url: '',
};

export const ProductsPage: React.FC<ProductsPageProps> = ({ lang, user }) => {
  const t = translations[lang];
  const canEdit = user.role === 'admin' || user.permissions.includes('manage_products');

  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'expiring' | 'expired' | 'out'>('all');
  const [statusMessage, setStatusMessage] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [priceProduct, setPriceProduct] = useState<Product | null>(null);
  const [priceForm, setPriceForm] = useState({ purchase_price: '', selling_price: '', gst_rate: '0' });
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceError, setPriceError] = useState('');
  const [deletingExpired, setDeletingExpired] = useState(false);
  const [barcodeProducts, setBarcodeProducts] = useState<Product[] | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, sRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/products'),
        apiFetch<{ suppliers: Supplier[] }>('/suppliers'),
      ]);
      setProducts(pRes.products);
      setSuppliers(sRes.suppliers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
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

  const expiredProducts = products.filter((p) => Boolean(p.expiry_date && p.expiry_date < today));
  const lowStockCount = products.filter((p) => p.quantity <= p.min_stock_level).length;

  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const cleanedId = q.replace(/^#|^id:/i, '').trim();
      const numericId = /^\d+$/.test(cleanedId) ? Number(cleanedId) : null;
      const matches =
        (numericId !== null && p.id === numericId) ||
        p.name.toLowerCase().includes(q) ||
        p.name_ta.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q);
      if (!matches) return false;
    }
    if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
    if (stockFilter === 'low' && p.quantity > p.min_stock_level) return false;
    if (stockFilter === 'out' && p.quantity > 0) return false;
    if (stockFilter === 'expired' && (!p.expiry_date || p.expiry_date >= today)) return false;
    if (stockFilter === 'expiring' && (!p.expiry_date || p.expiry_date < today || p.expiry_date > thirtyDaysLater)) return false;
    return true;
  });

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      ...emptyForm,
      barcode: `890100${Math.floor(100000 + Math.random() * 899999)}`,
      sku: `GSM-${String(products.length + 1).padStart(4, '0')}`,
      supplier_id: suppliers[0] ? String(suppliers[0].id) : '',
      image_url: CATEGORY_DEFAULT_IMAGES[emptyForm.category] ?? '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      name_ta: p.name_ta,
      barcode: p.barcode,
      sku: p.sku,
      category: p.category,
      purchase_price: String(p.purchase_price),
      selling_price: String(p.selling_price),
      gst_rate: String(p.gst_rate),
      quantity: String(p.quantity),
      unit: p.unit,
      supplier_id: p.supplier_id ? String(p.supplier_id) : '',
      expiry_date: p.expiry_date || '',
      min_stock_level: String(p.min_stock_level),
      image_url: p.image_url || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError(lang === 'ta' ? 'சரியான படக் கோப்பைத் தேர்ந்தெடுக்கவும்.' : 'Please choose a valid image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 400;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          setForm((prev) => ({ ...prev, image_url: dataUrl }));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        purchase_price: Number(form.purchase_price),
        selling_price: Number(form.selling_price),
        gst_rate: Number(form.gst_rate),
        quantity: Number(form.quantity),
        min_stock_level: Number(form.min_stock_level),
        supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
      };
      if (editingId) {
        await apiFetch(`/products/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiFetch('/products', { method: 'POST', body: JSON.stringify(payload) });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const openPriceModal = (p: Product) => {
    setPriceProduct(p);
    setPriceForm({
      purchase_price: String(p.purchase_price),
      selling_price: String(p.selling_price),
      gst_rate: String(p.gst_rate),
    });
    setPriceError('');
  };

  const handlePriceSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceProduct) return;
    setPriceError('');
    setPriceSaving(true);
    try {
      await apiFetch(`/products/${priceProduct.id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({
          purchase_price: Number(priceForm.purchase_price),
          selling_price: Number(priceForm.selling_price),
          gst_rate: Number(priceForm.gst_rate),
        }),
      });
      const updatedName = getProductDisplayName(priceProduct, lang);
      setPriceProduct(null);
      setStatusMessage(
        lang === 'ta'
          ? `${updatedName} விலை ${formatINR(Number(priceForm.selling_price))} ஆக புதுப்பிக்கப்பட்டது.`
          : `Updated ${updatedName} selling price to ${formatINR(Number(priceForm.selling_price))}.`
      );
      await loadData();
    } catch (err: unknown) {
      setPriceError(err instanceof Error ? err.message : 'Failed to update price');
    } finally {
      setPriceSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!window.confirm(`${t.common.confirmDelete}\n${getProductDisplayName(p, lang)}`)) return;
    setError('');
    setStatusMessage('');
    try {
      await apiFetch(`/products/${p.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete product');
    }
  };

  const handleDeleteExpired = async () => {
    if (expiredProducts.length === 0) return;
    const msg =
      lang === 'ta'
        ? `காலாவதியான ${expiredProducts.length} பொருட்களையும் நிரந்தரமாக நீக்க விரும்புகிறீர்களா?`
        : `Permanently delete all ${expiredProducts.length} expired product(s) from catalog?`;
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
          : `Deleted ${res.deletedCount} expired product(s) from inventory.`
      );
      if (stockFilter === 'expired') setStockFilter('all');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete expired products');
    } finally {
      setDeletingExpired(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.products.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.products.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filteredProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setBarcodeProducts(filteredProducts)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Barcode className="w-4 h-4 text-emerald-700" />
              <span>{t.products.printBarcodes}</span>
            </button>
          )}
          {canEdit && expiredProducts.length > 0 && (
            <button
              type="button"
              disabled={deletingExpired}
              onClick={handleDeleteExpired}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[40px] disabled:opacity-60"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {t.products.deleteExpired} ({expiredProducts.length})
              </span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>{t.products.addProduct}</span>
            </button>
          )}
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
          <button type="button" onClick={() => setStatusMessage('')} className="text-emerald-700 hover:text-emerald-900 font-semibold">
            {t.common.close}
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.products.searchPlaceholder}
              className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="ALL">{t.common.all} ({t.common.category})</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {lang === 'ta' ? `${CATEGORY_TA[c]} (${c})` : c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {[
            { id: 'all', label: `${t.common.all} (${products.length})` },
            { id: 'low', label: `${t.products.lowStockFilter} (${lowStockCount})` },
            { id: 'expiring', label: t.products.expiringFilter },
            { id: 'expired', label: `${t.products.expiredFilter} (${expiredProducts.length})` },
            { id: 'out', label: t.products.outOfStockFilter },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStockFilter(tab.id as typeof stockFilter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                stockFilter === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">{t.common.noData}</p>
            {canEdit && (
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
              >
                {t.products.addProduct}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'பொருள் / SKU' : 'Product / SKU'}</th>
                  <th className="py-3 px-3 text-left font-semibold">{t.products.barcode}</th>
                  <th className="py-3 px-3 text-left font-semibold">{t.common.category}</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.products.purchasePrice}</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.products.sellingPrice}</th>
                  <th className="py-3 px-3 text-right font-semibold">GST</th>
                  <th className="py-3 px-3 text-right font-semibold">{t.products.currentQty}</th>
                  <th className="py-3 px-3 text-left font-semibold">{t.products.expiryDate}</th>
                  <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isLow = p.quantity <= p.min_stock_level;
                  const isOut = p.quantity <= 0;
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
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">{getProductDisplayName(p, lang)}</div>
                            {lang === 'ta' && p.name !== p.name_ta && (
                              <div className="text-[11px] text-slate-500">{p.name}</div>
                            )}
                            <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                              ID #{p.id} · {p.sku}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setBarcodeProducts([p])}
                          title={t.products.barcodeLabel}
                          className="bg-white border border-slate-200 hover:border-emerald-600 rounded-md px-2 py-1 inline-flex items-center justify-center transition-colors"
                        >
                          <ProductBarcode value={p.barcode} height={22} width={1.05} fontSize={9} />
                        </button>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div>{lang === 'ta' ? CATEGORY_TA[p.category] || p.category : p.category}</div>
                        <div className="text-[11px] text-slate-500">{p.supplier_name || '—'}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {formatINR(p.purchase_price)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(p.selling_price)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {p.gst_rate}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                        <div className={`font-bold ${isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-emerald-700'}`}>
                          {p.quantity} {p.unit}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Min: {p.min_stock_level} {isLow ? (lang === 'ta' ? '· குறைவு' : '· Low') : ''}
                        </div>
                      </td>
                      <td className={`py-3 px-3 font-mono-num whitespace-nowrap ${isExpired ? 'text-red-700 font-bold' : isExpiring ? 'text-amber-700 font-semibold' : 'text-slate-600'}`}>
                        <div>{formatDateDDMMYYYY(p.expiry_date)}</div>
                        {isExpired && (
                          <div className="text-[10px] text-red-600 font-semibold">
                            {lang === 'ta' ? 'காலாவதியானது' : 'Expired'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBarcodeProducts([p])}
                            title={t.products.barcodeLabel}
                            aria-label={t.products.barcodeLabel}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">{lang === 'ta' ? 'பார்கோடு பிரிண்ட்' : 'Print Label'}</span>
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPriceModal(p)}
                                title={t.products.updatePrice}
                                aria-label={t.products.updatePrice}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 border border-transparent hover:border-emerald-200"
                              >
                                <IndianRupee className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">{lang === 'ta' ? 'விலை' : 'Price'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                aria-label="Edit product"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                aria-label="Delete product"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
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

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? t.products.editProduct : t.products.addProduct}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4 text-sm">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.nameEn} *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.nameTa}</label>
                  <input
                    type="text"
                    value={form.name_ta}
                    onChange={(e) => setForm({ ...form, name_ta: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">{t.products.barcode} *</label>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          barcode: `890100${Math.floor(100000 + Math.random() * 899999)}`,
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t.products.generateBarcode}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                  {form.barcode.trim() && (
                    <div className="mt-2 p-2 bg-white border border-slate-200 rounded-lg flex justify-center">
                      <ProductBarcode value={form.barcode} height={32} width={1.3} fontSize={10} />
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.sku} *</label>
                  <input
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.category}</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{lang === 'ta' ? CATEGORY_TA[c] : c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.supplier}</label>
                  <select
                    value={form.supplier_id}
                    onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">—</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.purchasePrice} *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.purchase_price}
                    onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.sellingPrice} *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.gstRate}</label>
                  <select
                    value={form.gst_rate}
                    onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>{r}%</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.unit}</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.currentQty} *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.minStock} *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.min_stock_level}
                    onChange={(e) => setForm({ ...form, min_stock_level: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.expiryDate}</label>
                  <input
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>

                <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      {lang === 'ta' ? 'பொருள் படம் (Stock Item Picture)' : 'Stock Item Picture'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          image_url: CATEGORY_DEFAULT_IMAGES[prev.category] ?? '',
                        }))
                      }
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      {lang === 'ta' ? 'வகைப் படம் பயன்படுத்து' : 'Use Category Photo'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <ProductThumb
                      imageUrl={form.image_url}
                      category={form.category}
                      alt={form.name || 'Product preview'}
                      size="lg"
                    />
                    <div className="flex-1 w-full space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer">
                          <ImagePlus className="w-4 h-4 text-emerald-700" />
                          <span>{lang === 'ta' ? 'புகைப்படம் பதிவேற்று' : 'Upload Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageFileChange}
                            className="hidden"
                          />
                        </label>
                        {form.image_url && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, image_url: '' })}
                            className="px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-600 hover:bg-white"
                          >
                            {lang === 'ta' ? 'படம் நீக்கு' : 'Clear'}
                          </button>
                        )}
                      </div>
                      <input
                        type="url"
                        value={form.image_url.startsWith('data:') ? '' : form.image_url}
                        onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                        placeholder={lang === 'ta' ? 'அல்லது படத்தின் URL இணைப்பை ஒட்டவும் (https://...)' : 'Or paste image URL (https://...)'}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Quick Update Price Modal */}
      {priceProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">{t.products.updatePrice}</h2>
              <button
                type="button"
                onClick={() => setPriceProduct(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePriceSave} className="p-6 space-y-4 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-3">
                <ProductThumb
                  imageUrl={priceProduct.image_url}
                  category={priceProduct.category}
                  alt={getProductDisplayName(priceProduct, lang)}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{getProductDisplayName(priceProduct, lang)}</p>
                  <p className="text-xs text-slate-500 font-mono-num">
                    ID #{priceProduct.id} · {priceProduct.sku}
                  </p>
                </div>
              </div>

              {priceError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {priceError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.purchasePrice} *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={priceForm.purchase_price}
                  onChange={(e) => setPriceForm({ ...priceForm, purchase_price: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.sellingPrice} *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={priceForm.selling_price}
                  onChange={(e) => setPriceForm({ ...priceForm, selling_price: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.products.gstRate}</label>
                <select
                  value={priceForm.gst_rate}
                  onChange={(e) => setPriceForm({ ...priceForm, gst_rate: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}%</option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">{lang === 'ta' ? 'எதிர்பார்க்கப்படும் லாபம்' : 'Margin per unit'}</span>
                <span className="font-mono-num font-bold text-emerald-700">
                  {formatINR(Number(priceForm.selling_price || 0) - Number(priceForm.purchase_price || 0))}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPriceProduct(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={priceSaving}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60"
                >
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {barcodeProducts && (
        <BarcodeSheetModal
          products={barcodeProducts}
          lang={lang}
          onClose={() => setBarcodeProducts(null)}
        />
      )}
    </div>
  );
};
