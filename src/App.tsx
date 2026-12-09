import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './api';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthView, type AuthMode } from './components/AuthView';
import { CustomerDashboard, type CustomerTab } from './components/CustomerDashboard';
import { LandingPage } from './components/LandingPage';
import type { Plan, SystemHealth, UserProfile } from './types';
import type { BillingCycle } from './utils/pricing';

type ViewState = 'landing' | 'auth' | 'customer' | 'admin';

interface PublicServer {
  id: number;
  name: string;
  datacenter: string;
  location_code: string;
  network_uplink_gbps: number;
  status: string;
}

export default function App() {
  const [view, setView] = useState<ViewState>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [customerTab, setCustomerTab] = useState<CustomerTab>('overview');
  const [customerNotice, setCustomerNotice] = useState<string | null>(null);
  const [customerRefreshSignal, setCustomerRefreshSignal] = useState(0);

  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [servers, setServers] = useState<PublicServer[]>([]);

  const [user, setUser] = useState<UserProfile | null>(null);

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedOrderPlan, setSelectedOrderPlan] = useState<Plan | null>(null);

  const loadPublicData = async () => {
    try {
      const [hRes, pRes, sRes] = await Promise.all([
        apiFetch<SystemHealth>('/api/health'),
        apiFetch<{ plans: Plan[] }>('/api/plans'),
        apiFetch<{ servers: PublicServer[] }>('/api/servers/public'),
      ]);
      setHealth(hRes);
      setPlans(pRes.plans);
      setServers(sRes.servers);
    } catch (err) {
      console.error('Failed to load initial public data:', err);
    }
  };

  const refreshMe = async () => {
    try {
      const res = await apiFetch<{
        user: UserProfile;
        wallet: { balance: number };
      }>('/api/auth/me');
      setUser(res.user);
    } catch {
      // Session invalid or not logged in
    }
  };

  useEffect(() => {
    loadPublicData();
  }, []);

  const handleOpenAuth = (mode: AuthMode = 'login') => {
    setAuthMode(mode);
    setView('auth');
  };

  const handleAuthenticated = async (loggedInUser: UserProfile, extraNotice?: string) => {
    setUser(loggedInUser);
    await loadPublicData();
    await refreshMe();
    setCustomerNotice(extraNotice || null);

    if (loggedInUser.role === 'admin') {
      setView('admin');
    } else {
      setCustomerTab(selectedOrderPlan ? 'order' : 'overview');
      setCustomerRefreshSignal((n) => n + 1);
      setView('customer');
    }
  };

  const handleSelectPlan = (plan: Plan) => {
    setSelectedOrderPlan(plan);
    if (user) {
      setCustomerTab('order');
      setView('customer');
    } else {
      handleOpenAuth('login');
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setSelectedOrderPlan(null);
    setView('landing');
  };

  return (
    <>
      {view === 'landing' && (
        <LandingPage
          plans={plans}
          servers={servers}
          proxmox={health?.proxmox ?? null}
          siteSettings={health?.settings ?? {}}
          user={user}
          billingCycle={billingCycle}
          onChangeBillingCycle={setBillingCycle}
          onSelectPlan={handleSelectPlan}
          onOpenAuth={(m) => handleOpenAuth(m)}
          onOpenDashboard={() => setView(user?.role === 'admin' ? 'admin' : 'customer')}
        />
      )}

      {view === 'auth' && (
        <AuthView
          initialMode={authMode}
          health={health}
          onBackHome={() => setView('landing')}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {view === 'customer' && user && (
        <CustomerDashboard
          user={user}
          plans={plans}
          initialTab={customerTab}
          initialNotice={customerNotice}
          refreshSignal={customerRefreshSignal}
          selectedOrderPlan={selectedOrderPlan}
          billingCycle={billingCycle}
          onBackHome={() => setView('landing')}
          onSwitchToAdmin={user.role === 'admin' ? () => setView('admin') : undefined}
          onRefreshUser={refreshMe}
          onLogout={handleLogout}
        />
      )}

      {view === 'admin' && user && user.role === 'admin' && (
        <AdminDashboard
          user={user}
          onBackHome={() => setView('landing')}
          onSwitchToCustomer={() => setView('customer')}
          onPlansChanged={loadPublicData}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}
