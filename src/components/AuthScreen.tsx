import React, { useState } from 'react';
import { Eye, EyeOff, Languages, Lock, ShieldCheck, Store } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { BUSINESS_INFO, translations } from '../i18n';
import type { AuthUser, Lang } from '../types';

interface AuthScreenProps {
  initialized: boolean;
  lang: Lang;
  onToggleLang: (lang: Lang) => void;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialized,
  lang,
  onToggleLang,
  onAuthenticated,
}) => {
  const t = translations[lang];
  const [fullName, setFullName] = useState('Gokul Raj');
  const [username, setUsername] = useState('admin');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loadDemo, setLoadDemo] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [imgError, setImgError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (!initialized) {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fullName,
            username,
            mobile_number: mobileNumber,
            email,
            password,
            loadDemo,
          }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand & Coimbatore Store Visual */}
      <div className="lg:w-1/2 relative bg-emerald-950 text-white flex flex-col justify-between p-6 sm:p-10 lg:p-12 overflow-hidden">
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-white p-1.5 shrink-0 flex items-center justify-center">
              <img
                src="/src/assets/images/gs_mart_emblem_1796441610608.jpg"
                alt="GS Mart Emblem"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight whitespace-nowrap">{BUSINESS_INFO.name}</p>
              <p className="text-xs text-emerald-200">{t.appSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-emerald-900/80 border border-emerald-700/60 rounded-lg">
            <button
              type="button"
              onClick={() => onToggleLang('ta')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                lang === 'ta' ? 'bg-white text-emerald-950' : 'text-emerald-100 hover:text-white'
              }`}
            >
              தமிழ்
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                lang === 'en' ? 'bg-white text-emerald-950' : 'text-emerald-100 hover:text-white'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0 space-y-5">
          <div className="rounded-xl overflow-hidden border border-emerald-800/70 bg-emerald-900/40 aspect-[4/3] max-h-[340px] w-full">
            {!imgError ? (
              <img
                src="/src/assets/images/gs_mart_storefront_1796441611489.jpg"
                alt="GS Mart Grocery Store Aisle in Coimbatore"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-emerald-200 p-8 text-center">
                <Store className="w-12 h-12 mb-3 opacity-80" />
                <p className="text-base font-semibold">GS Mart · Coimbatore</p>
              </div>
            )}
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              {t.appTitle}
            </h1>
            <p className="mt-2 text-sm text-emerald-100/90 leading-relaxed max-w-lg">
              {lang === 'ta'
                ? 'கோயம்புத்தூர் GS Mart கடையின் சரக்கு இருப்பு, GST விற்பனை பில்லிங், சப்ளையர் கொள்முதல் மற்றும் லாப அறிக்கைகளை ஒரே இடத்தில் நிர்வகிக்கவும்.'
                : 'Centralized grocery inventory control, GST tax invoicing, supplier purchase tracking, and daily financial reports built for GS Mart, Coimbatore.'}
            </p>
          </div>
        </div>

        <div className="relative z-10 pt-4 border-t border-emerald-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-200">
          <span>{lang === 'ta' ? BUSINESS_INFO.locationTa : BUSINESS_INFO.locationEn}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">Ph: {BUSINESS_INFO.phone}</span>
          <span aria-hidden="true">·</span>
          <span>IST (Asia/Kolkata)</span>
        </div>
      </div>

      {/* Right Authentication / First-Run Claim Form */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-emerald-700 mb-3">
            {initialized ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            <span className="text-xs font-semibold tracking-wide">
              {initialized
                ? lang === 'ta'
                  ? 'பாதுகாப்பான உள்நுழைவு'
                  : 'SECURE STORE ACCESS'
                : lang === 'ta'
                  ? 'முதல் முறை அமைப்பு'
                  : 'FIRST-RUN SETUP'}
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 text-balance">
            {initialized ? t.auth.loginHeading : t.auth.setupHeading}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {initialized ? t.auth.loginDesc : t.auth.setupDesc}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {!initialized && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t.auth.fullName}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      {t.auth.mobileNumber}
                    </label>
                    <input
                      type="tel"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="9842211450"
                      className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      {t.auth.emailId}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@gsmmart.in"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.auth.username}
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {t.auth.password}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={initialized ? 1 : 6}
                  autoComplete={initialized ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!initialized && (
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loadDemo}
                  onChange={(e) => setLoadDemo(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span className="text-xs text-slate-700 leading-relaxed">{t.auth.loadDemo}</span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors min-h-[44px]"
            >
              {submitting
                ? t.auth.signingIn
                : initialized
                  ? t.auth.loginBtn
                  : t.auth.createAdminBtn}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5" />
              {lang === 'ta' ? 'தமிழ் / English' : 'English / தமிழ்'}
            </span>
            <span>GS Mart Stock MS</span>
          </div>
        </div>
      </div>
    </div>
  );
};
