import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptIndianRupee,
  ShoppingBag,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { BUSINESS_INFO, formatDateDDMMYYYY, getTodayISTInput, translations } from '../i18n';
import type { AuthUser, Lang, PageId } from '../types';

interface LayoutProps {
  user: AuthUser;
  lang: Lang;
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onToggleLang: (lang: Lang) => void;
  onOpenSetupGuide: () => void;
  onOpenAccount: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  user,
  lang,
  activePage,
  onNavigate,
  onToggleLang,
  onOpenSetupGuide,
  onOpenAccount,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = translations[lang];

  const canAccess = (page: PageId): boolean => {
    if (user.role === 'admin') return true;
    switch (page) {
      case 'dashboard':
        return true;
      case 'sales':
        return user.permissions.includes('pos_sales');
      case 'products':
        return user.permissions.includes('manage_products') || user.permissions.includes('pos_sales');
      case 'stock':
        return user.permissions.includes('manage_stock') || user.permissions.includes('manage_products');
      case 'purchases':
        return user.permissions.includes('manage_purchases');
      case 'suppliers':
        return user.permissions.includes('manage_suppliers') || user.permissions.includes('manage_purchases');
      case 'reports':
        return user.permissions.includes('view_reports');
      case 'users':
        return false;
    }
  };

  const allNavItems: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'sales', label: t.nav.sales, icon: ReceiptIndianRupee },
    { id: 'products', label: t.nav.products, icon: Package },
    { id: 'stock', label: t.nav.stock, icon: Boxes },
    { id: 'purchases', label: t.nav.purchases, icon: ShoppingBag },
    { id: 'suppliers', label: t.nav.suppliers, icon: Truck },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
    { id: 'users', label: t.nav.users, icon: Users },
  ];
  const navItems = allNavItems.filter((item) => canAccess(item.id));

  const todayFormatted = formatDateDDMMYYYY(getTodayISTInput());

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg border border-slate-200 bg-white p-1 shrink-0 flex items-center justify-center">
          <img
            src="/src/assets/images/gs_mart_emblem_1796441610608.jpg"
            alt="GS Mart"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <p className="text-base font-bold text-slate-900 truncate">{BUSINESS_INFO.name}</p>
          <p className="text-xs text-slate-500 truncate">Coimbatore · {BUSINESS_INFO.phone}</p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[42px] text-left ${
                isActive
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2">
        <button
          type="button"
          onClick={() => {
            onOpenAccount();
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors min-h-[38px]"
        >
          <UserCog className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="truncate">{t.account.menuBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSetupGuide();
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors min-h-[38px]"
        >
          <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="truncate">{t.common.setupGuide}</span>
        </button>

        <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.full_name}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {user.role === 'admin' ? t.common.admin : t.common.staff} · @{user.username}
            </p>
            {(user.mobile_number || user.email) && (
              <p className="text-[10px] text-slate-500 truncate font-mono-num mt-0.5">
                {user.mobile_number || user.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            title={t.common.logout}
            aria-label={t.common.logout}
            className="p-2 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  const currentNavLabel = navItems.find((n) => n.id === activePage)?.label ?? t.appTitle;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3 p-2 rounded-lg text-slate-500 hover:bg-slate-100 z-20"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-slate-900 truncate">{currentNavLabel}</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <span className="hidden sm:inline text-xs text-slate-500 font-mono-num whitespace-nowrap">
                {todayFormatted} · IST
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onToggleLang('ta')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'ta' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                தமிழ்
              </button>
              <button
                type="button"
                onClick={() => onToggleLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenAccount}
              title={t.account.menuBtn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <UserCog className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden md:inline">@{user.username}</span>
            </button>

            {canAccess('sales') && activePage !== 'sales' && (
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
              >
                <ReceiptIndianRupee className="w-3.5 h-3.5" />
                <span>{lang === 'ta' ? 'புதிய பில்' : 'New Bill'}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
