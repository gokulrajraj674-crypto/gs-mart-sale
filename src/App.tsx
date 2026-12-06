import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './api';
import { AccountModal } from './components/AccountModal';
import { AuthScreen } from './components/AuthScreen';
import { DashboardPage } from './components/DashboardPage';
import { Layout } from './components/Layout';
import { ProductsPage } from './components/ProductsPage';
import { PurchasesPage } from './components/PurchasesPage';
import { ReportsPage } from './components/ReportsPage';
import { SalesPage } from './components/SalesPage';
import { SetupGuideModal } from './components/SetupGuideModal';
import { StockPage } from './components/StockPage';
import { SuppliersPage } from './components/SuppliersPage';
import { UsersPage } from './components/UsersPage';
import type { AuthUser, Lang, PageId } from './types';

export default function App() {
  const [lang, setLang] = useState<Lang>('ta');
  const [statusLoading, setStatusLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [setupGuideOpen, setSetupGuideOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    let active = true;
    apiFetch<{ initialized: boolean }>('/auth/status')
      .then((res) => {
        if (active) setInitialized(res.initialized);
      })
      .catch(() => {
        if (active) setInitialized(false);
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    setAccountModalOpen(false);
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setUser(null);
    setActivePage('dashboard');
    const st = await apiFetch<{ initialized: boolean }>('/auth/status').catch(() => ({ initialized: true }));
    setInitialized(st.initialized);
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600">GS Mart Stock MS...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        initialized={initialized}
        lang={lang}
        onToggleLang={setLang}
        onAuthenticated={(u) => {
          setInitialized(true);
          setUser(u);
          setActivePage('dashboard');
        }}
      />
    );
  }

  return (
    <>
      <Layout
        user={user}
        lang={lang}
        activePage={activePage}
        onNavigate={setActivePage}
        onToggleLang={setLang}
        onOpenSetupGuide={() => setSetupGuideOpen(true)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onLogout={handleLogout}
      >
        {activePage === 'dashboard' && <DashboardPage lang={lang} onNavigate={setActivePage} />}
        {activePage === 'sales' && <SalesPage lang={lang} />}
        {activePage === 'products' && <ProductsPage lang={lang} user={user} />}
        {activePage === 'stock' && <StockPage lang={lang} user={user} />}
        {activePage === 'purchases' && <PurchasesPage lang={lang} />}
        {activePage === 'suppliers' && <SuppliersPage lang={lang} user={user} />}
        {activePage === 'reports' && <ReportsPage lang={lang} />}
        {activePage === 'users' && user.role === 'admin' && <UsersPage lang={lang} />}
      </Layout>

      <SetupGuideModal
        open={setupGuideOpen}
        lang={lang}
        onClose={() => setSetupGuideOpen(false)}
      />

      <AccountModal
        open={accountModalOpen}
        user={user}
        lang={lang}
        onClose={() => setAccountModalOpen(false)}
        onUserUpdated={(updated) => setUser(updated)}
        onSwitchAccount={handleLogout}
      />
    </>
  );
}
