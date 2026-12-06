import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDateTimeIST, translations } from '../i18n';
import type { ActivityLog, AuthUser, Lang } from '../types';

interface UsersPageProps {
  lang: Lang;
}

const PERMISSION_OPTIONS = [
  { key: 'pos_sales', en: 'POS & Sales Billing', ta: 'விற்பனை & பில்லிங்' },
  { key: 'manage_products', en: 'Manage Products', ta: 'பொருட்கள் மேலாண்மை' },
  { key: 'manage_stock', en: 'Stock Adjustments', ta: 'சரக்கு திருத்தம்' },
  { key: 'manage_purchases', en: 'Record Purchases', ta: 'கொள்முதல் பதிவு' },
  { key: 'manage_suppliers', en: 'Manage Suppliers', ta: 'சப்ளையர் மேலாண்மை' },
  { key: 'view_reports', en: 'Financial Reports', ta: 'நிதி அறிக்கைகள்' },
];

export const UsersPage: React.FC<UsersPageProps> = ({ lang }) => {
  const t = translations[lang];
  const [tab, setTab] = useState<'users' | 'logs'>('users');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'staff'>('staff');
  const [password, setPassword] = useState('');
  const [permissions, setPermissions] = useState<string[]>(['pos_sales', 'manage_products']);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, lRes] = await Promise.all([
        apiFetch<{ users: AuthUser[] }>('/users'),
        apiFetch<{ logs: ActivityLog[] }>('/activity-logs?limit=120'),
      ]);
      setUsers(uRes.users);
      setLogs(lRes.logs);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load user management');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditingUser(null);
    setUsername('');
    setFullName('');
    setMobileNumber('');
    setEmail('');
    setRole('staff');
    setPassword('');
    setPermissions(['pos_sales', 'manage_products']);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (u: AuthUser) => {
    setEditingUser(u);
    setUsername(u.username);
    setFullName(u.full_name);
    setMobileNumber(u.mobile_number || '');
    setEmail(u.email || '');
    setRole(u.role);
    setPassword('');
    setPermissions(u.permissions || []);
    setIsActive(u.is_active !== false);
    setModalOpen(true);
  };

  const togglePerm = (key: string) => {
    setPermissions((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingUser) {
        await apiFetch(`/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: fullName,
            mobile_number: mobileNumber,
            email,
            role,
            permissions,
            is_active: isActive,
            ...(password ? { password } : {}),
          }),
        });
      } else {
        await apiFetch('/users', {
          method: 'POST',
          body: JSON.stringify({
            username,
            full_name: fullName,
            mobile_number: mobileNumber,
            email,
            role,
            password,
            permissions,
          }),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.users.title}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.users.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.users.usersTab} ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'logs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.users.logsTab}
            </button>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.users.addUser}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 text-left font-semibold">{t.auth.fullName}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.auth.mobileNumber} / {t.auth.emailId}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.users.role}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.users.permissions}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.common.status}</th>
                    <th className="py-3 px-3 text-left font-semibold">{t.users.lastLogin}</th>
                    <th className="py-3 px-4 text-right font-semibold">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">@{u.username}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono-num text-slate-800">
                          {u.mobile_number || '—'}
                          {u.mobile_number && (
                            <span className={`ml-1.5 text-[10px] font-semibold ${u.mobile_verified ? 'text-emerald-700' : 'text-amber-700'}`}>
                              · {u.mobile_verified ? t.account.verified : t.account.unverified}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.email || '—'}
                          {u.email && (
                            <span className={`ml-1.5 text-[10px] font-semibold ${u.email_verified ? 'text-emerald-700' : 'text-amber-700'}`}>
                              · {u.email_verified ? t.account.verified : t.account.unverified}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800">
                        {u.role === 'admin' ? t.common.admin : t.common.staff}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-xs">
                        {u.role === 'admin'
                          ? lang === 'ta' ? 'அனைத்து அனுமதிகளும்' : 'Full Administrator Access'
                          : u.permissions.join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-3 font-semibold">
                        <span className={u.is_active ? 'text-emerald-700' : 'text-red-600'}>
                          {u.is_active ? t.common.active : t.common.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                        {formatDateTimeIST(u.last_login_at)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700"
                          aria-label="Edit user"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 text-left font-semibold">{t.common.date}</th>
                  <th className="py-3 px-3 text-left font-semibold">{t.auth.username}</th>
                  <th className="py-3 px-3 text-left font-semibold">{lang === 'ta' ? 'செயல்' : 'Action'}</th>
                  <th className="py-3 px-4 text-left font-semibold">{lang === 'ta' ? 'விவரம்' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                      {formatDateTimeIST(log.created_at)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-800">@{log.username}</td>
                    <td className="py-2.5 px-3 font-mono-num text-emerald-700 font-semibold whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* User Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingUser ? t.users.editUser : t.users.addUser}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.fullName} *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.username} *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingUser)}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.mobileNumber}</label>
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="9842211450"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.emailId}</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@gsmmart.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.users.role}</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'admin' | 'staff')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="staff">{t.common.staff}</option>
                    <option value="admin">{t.common.admin}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {editingUser ? (lang === 'ta' ? 'புதிய கடவுச்சொல் (விருப்பம்)' : 'New Password (optional)') : t.auth.password}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    minLength={editingUser && !password ? undefined : 6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {role === 'staff' && (
                <div className="space-y-2 pt-2">
                  <p className="font-semibold text-slate-800">{t.users.permissions}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PERMISSION_OPTIONS.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={permissions.includes(perm.key)}
                          onChange={() => togglePerm(perm.key)}
                          className="rounded border-slate-300 text-emerald-700"
                        />
                        <span>{lang === 'ta' ? perm.ta : perm.en}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {editingUser && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span className="font-medium text-slate-800">{t.common.active}</span>
                </label>
              )}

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
    </div>
  );
};
