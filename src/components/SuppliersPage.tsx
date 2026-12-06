import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, History, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateDDMMYYYY, formatINR, translations } from '../i18n';
import type { AuthUser, Customer, Lang, Product, Purchase, Supplier } from '../types';

interface SuppliersPageProps {
  lang: Lang;
  user: AuthUser;
}

const emptySupplierForm = {
  name: '',
  name_ta: '',
  contact_person: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  city: 'Coimbatore',
};

export const SuppliersPage: React.FC<SuppliersPageProps> = ({ lang, user }) => {
  const t = translations[lang];
  const canEdit = user.role === 'admin' || user.permissions.includes('manage_suppliers');

  const [tab, setTab] = useState<'suppliers' | 'customers'>('suppliers');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptySupplierForm);
  const [saving, setSaving] = useState(false);

  const [historySupplier, setHistorySupplier] = useState<Supplier | null>(null);
  const [historyData, setHistoryData] = useState<{ purchases: Purchase[]; products: Product[] } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, cRes] = await Promise.all([
        apiFetch<{ suppliers: Supplier[] }>('/suppliers'),
        apiFetch<{ customers: Customer[] }>('/customers'),
      ]);
      setSuppliers(sRes.suppliers);
      setCustomers(cRes.customers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptySupplierForm);
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditingId(s.id);
    setForm({
      name: s.name,
      name_ta: s.name_ta,
      contact_person: s.contact_person,
      phone: s.phone,
      email: s.email,
      gstin: s.gstin,
      address: s.address,
      city: s.city,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await apiFetch(`/suppliers/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(form) });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Supplier) => {
    if (!window.confirm(`${t.common.confirmDelete}\n${s.name}`)) return;
    try {
      await apiFetch(`/suppliers/${s.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cannot delete supplier');
    }
  };

  const openHistory = async (s: Supplier) => {
    setHistorySupplier(s);
    setHistoryData(null);
    try {
      const res = await apiFetch<{ purchases: Purchase[]; products: Product[] }>(`/suppliers/${s.id}/history`);
      setHistoryData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.suppliers.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.suppliers.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'suppliers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.suppliers.suppliersTab} ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('customers')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'customers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.suppliers.customersTab} ({customers.length})
            </button>
          </div>

          {tab === 'suppliers' && canEdit && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t.suppliers.addSupplier}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>
          ) : suppliers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{t.common.supplier}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.suppliers.contactPerson}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.suppliers.gstin}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.suppliers.totalOrders}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.suppliers.totalPurchased}</th>
                    <th className="py-3 px-3 text-right font-semibold">{t.suppliers.pendingDue}</th>
                    <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {lang === 'ta' && s.name_ta ? s.name_ta : s.name}
                        </div>
                        <div className="text-[11px] text-slate-500">{s.address} · {s.city}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-800">{s.contact_person || '—'}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">{s.phone}</div>
                      </td>
                      <td className="py-3 px-3 font-mono-num text-slate-600">{s.gstin || '—'}</td>
                      <td className="py-3 px-3 text-right font-mono-num text-slate-700">{s.total_orders ?? 0}</td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">
                        {formatINR(s.total_purchased)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono-num font-semibold ${(s.pending_due ?? 0) > 0 ? 'text-red-600' : 'text-slate-500'}`}>
                        {formatINR(s.pending_due)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openHistory(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-lg text-xs hover:bg-slate-50"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>{t.suppliers.viewHistory}</span>
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(s)}
                                className="p-1.5 text-slate-500 hover:text-emerald-700"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(s)}
                                className="p-1.5 text-slate-500 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'customers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {customers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.noData}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{t.sales.customerName}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.suppliers.phone}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.suppliers.address}</th>
                    <th className="py-3 px-3 text-right font-semibold">{lang === 'ta' ? 'பில்கள்' : 'Bills'}</th>
                    <th className="py-3 px-3 text-right font-semibold">{lang === 'ta' ? 'மொத்த கொள்முதல்' : 'Total Spent'}</th>
                    <th className="py-3 px-4 text-right font-semibold">{lang === 'ta' ? 'கடைசி வருகை' : 'Last Visit'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                      <td className="py-3 px-3 font-mono-num text-slate-700">{c.phone}</td>
                      <td className="py-3 px-3 text-slate-600">{c.address || 'Coimbatore'}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{c.total_visits ?? 0}</td>
                      <td className="py-3 px-3 text-right font-mono-num font-bold text-emerald-700">{formatINR(c.total_spent)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-600">{formatDateDDMMYYYY(c.last_visit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Supplier Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? t.suppliers.editSupplier : t.suppliers.addSupplier}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Supplier Name (EN) *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Supplier Name (TA)</label>
                  <input
                    type="text"
                    value={form.name_ta}
                    onChange={(e) => setForm({ ...form, name_ta: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.suppliers.contactPerson}</label>
                  <input
                    type="text"
                    value={form.contact_person}
                    onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.suppliers.phone} *</label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.suppliers.gstin}</label>
                  <input
                    type="text"
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num uppercase"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.suppliers.city}</label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">{t.suppliers.address}</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">
                  {t.common.cancel}
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 bg-emerald-700 text-white rounded-lg font-semibold">
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Purchase History Modal */}
      {historySupplier && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {historySupplier.name} · {t.suppliers.viewHistory}
              </h3>
              <button type="button" onClick={() => setHistorySupplier(null)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {!historyData ? (
                <p className="text-slate-500">{t.common.loading}</p>
              ) : (
                <>
                  <div>
                    <h4 className="font-bold text-slate-800 mb-2">{t.purchases.purchaseHistory}</h4>
                    {historyData.purchases.length === 0 ? (
                      <p className="text-slate-500">{t.common.noData}</p>
                    ) : (
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 text-left">Ref</th>
                            <th className="py-2 text-left">{t.common.date}</th>
                            <th className="py-2 text-right">{t.common.amount}</th>
                            <th className="py-2 text-right">{t.common.status}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {historyData.purchases.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2 font-mono-num font-semibold">{p.purchase_number}</td>
                              <td className="py-2 font-mono-num">{formatDateDDMMYYYY(p.purchase_date)}</td>
                              <td className="py-2 text-right font-mono-num">{formatINR(p.total_amount)}</td>
                              <td className="py-2 text-right">{p.payment_status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
