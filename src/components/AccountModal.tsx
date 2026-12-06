import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import { translations } from '../i18n';
import type { AuthUser, Lang } from '../types';

interface AccountModalProps {
  open: boolean;
  user: AuthUser;
  lang: Lang;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onSwitchAccount: () => void;
}

interface SendOtpResponse {
  otp_id: number;
  expires_in_seconds: number;
  mobile_number: string;
  email: string;
  deliveryMode: 'live' | 'preview';
  channels: { sms: boolean; email: boolean };
  previewOtp?: string;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  user,
  lang,
  onClose,
  onUserUpdated,
  onSwitchAccount,
}) => {
  const t = translations[lang];
  const [tab, setTab] = useState<'profile' | 'password'>('profile');

  const [fullName, setFullName] = useState(user.full_name);
  const [username, setUsername] = useState(user.username);
  const [mobileNumber, setMobileNumber] = useState(user.mobile_number || '');
  const [email, setEmail] = useState(user.email || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  const [otpId, setOtpId] = useState<number | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'live' | 'preview' | null>(null);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);

  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!open) return;
    setFullName(user.full_name);
    setUsername(user.username);
    setMobileNumber(user.mobile_number || '');
    setEmail(user.email || '');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setOtpId(null);
    setOtpCode('');
    setOtpPreview(null);
    setOtpDeliveryMode(null);
    setOtpSecondsLeft(0);
    setError('');
    setSuccess('');
  }, [open, user]);

  useEffect(() => {
    if (otpSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setOtpSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpSecondsLeft]);

  if (!open) return null;

  const resetOtpState = () => {
    setOtpId(null);
    setOtpCode('');
    setOtpPreview(null);
    setOtpDeliveryMode(null);
    setOtpSecondsLeft(0);
  };

  const handleTabChange = (nextTab: 'profile' | 'password') => {
    setTab(nextTab);
    setError('');
    setSuccess('');
    resetOtpState();
  };

  const handleSendOtp = async () => {
    setError('');
    setSuccess('');
    setSendingOtp(true);
    try {
      const res = await apiFetch<SendOtpResponse>('/account/send-otp', {
        method: 'POST',
        body: JSON.stringify({
          purpose: tab === 'password' ? 'password_change' : 'account_update',
          mobile_number: mobileNumber,
          email,
        }),
      });
      setMobileNumber(res.mobile_number);
      setEmail(res.email);
      setOtpId(res.otp_id);
      setOtpCode('');
      setOtpDeliveryMode(res.deliveryMode);
      setOtpPreview(res.previewOtp ?? null);
      setOtpSecondsLeft(res.expires_in_seconds || 300);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!otpId) {
      setError(t.account.otpRequiredNotice);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/account/profile', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          username,
          mobile_number: mobileNumber,
          email,
          otp_id: otpId,
          otp_code: otpCode,
        }),
      });
      onUserUpdated(res.user);
      resetOtpState();
      setSuccess(t.account.profileUpdated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (newPassword !== confirmPassword) {
      setError(t.account.passwordMismatch);
      return;
    }
    if (!otpId) {
      setError(t.account.otpRequiredNotice);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; user: AuthUser }>('/account/password', {
        method: 'PUT',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          mobile_number: mobileNumber,
          email,
          otp_id: otpId,
          otp_code: otpCode,
        }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      resetOtpState();
      setSuccess(t.account.passwordUpdated);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setSubmitting(false);
    }
  };

  const formatCountdown = (sec: number): string => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const renderOtpSection = () => (
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{t.account.otpRequiredNotice}</span>
        </div>
        <button
          type="button"
          onClick={handleSendOtp}
          disabled={sendingOtp}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>
            {sendingOtp
              ? t.account.sendingOtp
              : otpId
                ? t.account.resendOtp
                : t.account.sendOtp}
          </span>
        </button>
      </div>

      {otpId !== null && (
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                {otpDeliveryMode === 'live' ? t.account.otpSentLive : t.account.otpSentPreview}
              </span>
              {otpSecondsLeft > 0 && (
                <span className="font-mono-num text-emerald-800 font-semibold">
                  {formatCountdown(otpSecondsLeft)}
                </span>
              )}
            </div>
            <div className="mt-1 text-[11px] text-emerald-800 font-mono-num">
              {mobileNumber} · {email}
            </div>
            {otpPreview && (
              <div className="mt-2 px-3 py-1.5 rounded-md bg-white border border-emerald-300 inline-flex items-center gap-2">
                <span className="text-[11px] text-slate-600">OTP:</span>
                <span className="font-mono-num text-base font-bold tracking-[0.25em] text-emerald-800">
                  {otpPreview}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.account.otpLabel} *
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t.account.otpPlaceholder}
              className="w-full px-3.5 py-2.5 text-base font-mono-num font-bold tracking-[0.3em] text-center border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden my-auto">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">{t.account.modalTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.account.modalSubtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSwitchAccount}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{t.account.switchAccount}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="p-2 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Segmented Tab Bar */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleTabChange('profile')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                tab === 'profile' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCog className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.account.profileTab}</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('password')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                tab === 'password' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.account.passwordTab}</span>
            </button>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {tab === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.fullName} *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.username} *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between font-medium text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      {t.auth.mobileNumber} *
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        user.mobile_verified && mobileNumber === (user.mobile_number || '')
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {user.mobile_verified && mobileNumber === (user.mobile_number || '')
                        ? t.account.verified
                        : t.account.unverified}
                    </span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      if (otpId) resetOtpState();
                    }}
                    placeholder="9842211450"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between font-medium text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                      {t.auth.emailId} *
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        user.email_verified && email.trim().toLowerCase() === (user.email || '').toLowerCase()
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {user.email_verified && email.trim().toLowerCase() === (user.email || '').toLowerCase()
                        ? t.account.verified
                        : t.account.unverified}
                    </span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (otpId) resetOtpState();
                    }}
                    placeholder="owner@gsmmart.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {renderOtpSection()}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t.common.close}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !otpId || otpCode.length !== 6}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg font-semibold"
                >
                  {t.account.verifySaveProfile}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.mobileNumber} *</label>
                  <input
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      if (otpId) resetOtpState();
                    }}
                    placeholder="9842211450"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.auth.emailId} *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (otpId) resetOtpState();
                    }}
                    placeholder="owner@gsmmart.in"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t.account.currentPassword} *</label>
                <div className="relative">
                  <input
                    type={showCurrentPw ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw(!showCurrentPw)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                  >
                    {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.account.newPassword} *</label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-3 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPw(!showNewPw)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                    >
                      {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t.account.confirmPassword} *</label>
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {renderOtpSection()}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t.common.close}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !otpId || otpCode.length !== 6}
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg font-semibold"
                >
                  {t.account.verifyChangePassword}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
