import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CreditCard,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  ShoppingCart,
  Square,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../api';
import { formatTHB, type BillingCycle } from '../utils/pricing';
import { CustomerOrderView } from './CustomerOrderView';
import type {
  IntegrationsStatus,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  Plan,
  ProxmoxStatus,
  SupportTicket,
  TicketReply,
  UserProfile,
  VpsInstance,
  WalletTransaction,
} from '../types';

export type CustomerTab =
  | 'overview'
  | 'order'
  | 'vps'
  | 'orders'
  | 'wallet'
  | 'tickets'
  | 'notifications'
  | 'profile';

interface CustomerDashboardProps {
  user: UserProfile;
  plans: Plan[];
  initialTab?: CustomerTab;
  initialNotice?: string | null;
  refreshSignal?: number;
  selectedVpsIdHint?: number | null;
  selectedOrderPlan?: Plan | null;
  billingCycle?: BillingCycle;
  onBackHome: () => void;
  onSwitchToAdmin?: () => void;
  onRefreshUser: () => void;
  onLogout: () => void;
}

export function CustomerDashboard({
  user,
  plans,
  initialTab = 'overview',
  initialNotice = null,
  refreshSignal = 0,
  selectedVpsIdHint = null,
  selectedOrderPlan = null,
  billingCycle = 'monthly',
  onBackHome,
  onSwitchToAdmin,
  onRefreshUser,
  onLogout,
}: CustomerDashboardProps) {
  const [tab, setTab] = useState<CustomerTab>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    initialNotice ? { type: 'info', text: initialNotice } : null
  );

  // Data states
  const [walletBalance, setWalletBalance] = useState(0);
  const [vpsList, setVpsList] = useState<VpsInstance[]>([]);
  const [selectedVpsId, setSelectedVpsId] = useState<number | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [walletTx, setWalletTx] = useState<WalletTransaction[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [ticketReplies, setTicketReplies] = useState<TicketReply[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [proxmox, setProxmox] = useState<ProxmoxStatus | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatus | null>(null);

  // Action states
  const [vpsActionBusy, setVpsActionBusy] = useState(false);
  const [reinstallOs, setReinstallOs] = useState('Ubuntu 24.04 LTS');
  const [showReinstallModal, setShowReinstallModal] = useState(false);

  // Wallet Topup Form
  const [topupAmount, setTopupAmount] = useState('500');
  const [topupMethod, setTopupMethod] = useState<'bank_transfer_manual' | 'promptpay_qr' | 'gateway'>(
    'bank_transfer_manual'
  );
  const [topupRef, setTopupRef] = useState('');
  const [topupBusy, setTopupBusy] = useState(false);

  // New Ticket Form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<'technical' | 'billing' | 'provisioning' | 'general'>('technical');
  const [ticketPriority, setTicketPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketReplyText, setTicketReplyText] = useState('');

  // Profile & Security Forms
  const [profileName, setProfileName] = useState(user.full_name);
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [profileCompany, setProfileCompany] = useState(user.company || '');
  const [verifyTokenInput, setVerifyTokenInput] = useState('');
  const [sessionVerifyCode, setSessionVerifyCode] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, vpsRes, ordRes, walRes, tktRes, notifRes] = await Promise.all([
        apiFetch<{
          wallet: { balance: number };
          proxmox: ProxmoxStatus;
          integrations: IntegrationsStatus;
        }>('/api/customer/overview'),
        apiFetch<{ vps: VpsInstance[] }>('/api/customer/vps'),
        apiFetch<{ orders: OrderRecord[]; payments: PaymentRecord[] }>('/api/customer/orders'),
        apiFetch<{
          wallet: { balance: number };
          transactions: WalletTransaction[];
          integrations: IntegrationsStatus;
        }>('/api/customer/wallet'),
        apiFetch<{ tickets: SupportTicket[] }>('/api/customer/tickets'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/customer/notifications'),
      ]);

      setWalletBalance(Number(ov.wallet.balance));
      setProxmox(ov.proxmox);
      setIntegrations(ov.integrations);
      setVpsList(vpsRes.vps);
      if (vpsRes.vps.length > 0 && !selectedVpsId) {
        setSelectedVpsId(vpsRes.vps[0].id);
      }
      setOrders(ordRes.orders);
      setPayments(ordRes.payments);
      setWalletTx(walRes.transactions);
      setTickets(tktRes.tickets);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'ไม่สามารถโหลดข้อมูล Dashboard ได้',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialNotice) {
      setBanner({ type: 'info', text: initialNotice });
    }
  }, [initialNotice]);

  useEffect(() => {
    if (selectedVpsIdHint) {
      setSelectedVpsId(selectedVpsIdHint);
    }
  }, [selectedVpsIdHint]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const selectedVps = vpsList.find((v) => v.id === selectedVpsId) || vpsList[0] || null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleVpsAction = async (action: 'start' | 'stop' | 'restart' | 'reinstall', osTemplate?: string) => {
    if (!selectedVps) return;
    setVpsActionBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/customer/vps/${selectedVps.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, osTemplate }),
      });
      setBanner({ type: 'success', text: res.message });
      setShowReinstallModal(false);
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'คำสั่งงาน VPS ล้มเหลว',
      });
    } finally {
      setVpsActionBusy(false);
    }
  };

  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTopupBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/customer/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(topupAmount),
          method: topupMethod,
          referenceCode: topupRef,
        }),
      });
      setBanner({ type: 'success', text: res.message });
      setTopupRef('');
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'ไม่สามารถส่งคำขอเติมเงินได้',
      });
    } finally {
      setTopupBusy(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/customer/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: ticketSubject,
          category: ticketCategory,
          priority: ticketPriority,
          message: ticketMessage,
          vpsId: selectedVps?.id || null,
        }),
      });
      setBanner({ type: 'success', text: res.message });
      setTicketSubject('');
      setTicketMessage('');
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'เปิด Ticket ไม่สำเร็จ',
      });
    }
  };

  const handleOpenTicket = async (ticketId: number) => {
    setActiveTicketId(ticketId);
    try {
      const res = await apiFetch<{ replies: TicketReply[] }>(`/api/customer/tickets/${ticketId}`);
      setTicketReplies(res.replies);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'โหลด Ticket ไม่สำเร็จ' });
    }
  };

  const handleSendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicketId || !ticketReplyText.trim()) return;
    try {
      await apiFetch(`/api/customer/tickets/${activeTicketId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: ticketReplyText }),
      });
      setTicketReplyText('');
      await handleOpenTicket(activeTicketId);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'ส่งข้อความไม่สำเร็จ' });
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profileName, phone: profilePhone, company: profileCompany }),
      });
      setBanner({ type: 'success', text: res.message });
      onRefreshUser();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'อัปเดตโปรไฟล์ไม่สำเร็จ' });
    }
  };

  const handleRequestEmailVerify = async () => {
    try {
      const res = await apiFetch<{ message: string; sessionVerifyToken?: string }>(
        '/api/auth/verify-email/request',
        { method: 'POST' }
      );
      if (res.sessionVerifyToken) {
        setSessionVerifyCode(res.sessionVerifyToken);
      }
      setBanner({ type: 'info', text: res.message });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'ขอรหัสยืนยันไม่สำเร็จ' });
    }
  };

  const handleConfirmEmailVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/verify-email/confirm', {
        method: 'POST',
        body: JSON.stringify({ token: verifyTokenInput }),
      });
      setBanner({ type: 'success', text: res.message });
      setVerifyTokenInput('');
      setSessionVerifyCode(null);
      onRefreshUser();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'ยืนยันอีเมลไม่สำเร็จ' });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setBanner({ type: 'success', text: res.message });
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ' });
    }
  };

  const navItems: Array<{ id: CustomerTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'ภาพรวมบัญชี', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'order', label: 'สั่งซื้อ VPS', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'vps', label: 'จัดการ VPS', icon: <Server className="w-4 h-4" />, badge: vpsList.length },
    { id: 'orders', label: 'คำสั่งซื้อ & ชำระเงิน', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'wallet', label: 'Wallet & เติมเงิน', icon: <Wallet className="w-4 h-4" /> },
    { id: 'tickets', label: 'Support Ticket', icon: <LifeBuoy className="w-4 h-4" /> },
    { id: 'notifications', label: 'การแจ้งเตือน', icon: <Bell className="w-4 h-4" />, badge: unreadCount },
    { id: 'profile', label: 'โปรไฟล์ & ความปลอดภัย', icon: <User className="w-4 h-4" /> },
  ];

  const renderVpsStatusLabel = (status: VpsInstance['status']) => {
    const map: Record<VpsInstance['status'], { text: string; cls: string }> = {
      running: { text: 'Running (ออนไลน์)', cls: 'text-emerald-400' },
      stopped: { text: 'Stopped (ปิดเครื่อง)', cls: 'text-slate-400' },
      pending_provisioning: { text: 'รอจัดสรรเครื่อง (Pending)', cls: 'text-amber-300' },
      suspended: { text: 'Suspended (ระงับชั่วคราว)', cls: 'text-red-400' },
      terminated: { text: 'Terminated (ยกเลิกแล้ว)', cls: 'text-red-500' },
    };
    return map[status] || { text: status, cls: 'text-slate-300' };
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-white/10 bg-[#080D1A] flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackHome}
              className="text-lg font-bold tracking-tight text-white hover:text-blue-400 transition-colors"
            >
              PLUS VPS
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="ปิดแถบเมนู"
              className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 border-b border-white/10">
            <div className="text-xs text-slate-400">ยอดเงิน Wallet</div>
            <div className="text-xl font-bold text-white font-mono-num mt-0.5">
              ฿{formatTHB(walletBalance)}
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('wallet');
                setSidebarOpen(false);
              }}
              className="mt-2.5 w-full py-2 px-3 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-xs font-semibold text-blue-300 transition-colors"
            >
              เติมเงิน Wallet
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="font-mono-num text-xs opacity-80">{item.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          {user.role === 'admin' && onSwitchToAdmin && (
            <button
              type="button"
              onClick={onSwitchToAdmin}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>สลับไป Admin Panel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBackHome}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.04]"
          >
            <Home className="w-4 h-4" />
            <span>กลับหน้าเว็บไซต์หลัก</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-red-300 hover:text-red-200 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-8 border-b border-white/10 bg-[#060913]/90 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="เปิดแถบเมนู"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-400 truncate">
              Customer Portal <span className="mx-1.5">/</span>
              <span className="text-white font-semibold">
                {navItems.find((i) => i.id === tab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => loadAll()}
              aria-label="รีเฟรชข้อมูล"
              className="p-2 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setTab('order')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>สั่งซื้อ VPS ใหม่</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto space-y-6">
          {banner && (
            <div
              className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-sm ${
                banner.type === 'error'
                  ? 'border-red-500/30 bg-red-500/10 text-red-200'
                  : banner.type === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-blue-500/30 bg-blue-500/10 text-blue-200'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                aria-label="ปิดข้อความแจ้งเตือน"
                onClick={() => setBanner(null)}
                className="text-current opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 rounded-2xl border border-white/10 bg-[#0B1120] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">ยอดเงินคงเหลือ (Wallet)</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1.5">
                        ฿{formatTHB(walletBalance)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('wallet')}
                        className="mt-2 text-xs text-blue-400 hover:text-blue-300"
                      >
                        เติมเงินหรือดูธุรกรรม →
                      </button>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">VPS ที่ใช้งานอยู่</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1.5">
                        {vpsList.length} เครื่อง
                      </div>
                      <div className="text-xs text-slate-400 mt-2">
                        ออนไลน์ {vpsList.filter((v) => v.status === 'running').length} · รอจัดสรร{' '}
                        {vpsList.filter((v) => v.status === 'pending_provisioning').length}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">คำสั่งซื้อทั้งหมด</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1.5">
                        {orders.length} รายการ
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('orders')}
                        className="mt-2 text-xs text-blue-400 hover:text-blue-300"
                      >
                        ดูประวัติการชำระเงิน →
                      </button>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">Support Tickets</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1.5">
                        {tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length} เปิดอยู่
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('tickets')}
                        className="mt-2 text-xs text-blue-400 hover:text-blue-300"
                      >
                        ติดต่อฝ่ายเทคนิค →
                      </button>
                    </div>
                  </div>

                  {/* Honest Integration Status Notice */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">สถานะ Proxmox VE API</span>
                        <span
                          className={`text-xs font-semibold ${
                            proxmox?.connected ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {proxmox?.connected ? 'เชื่อมต่อแล้ว' : 'ยังไม่ได้เชื่อมต่อ'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">{proxmox?.message}</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">สถานะ Payment Gateway & QR</span>
                        <span
                          className={`text-xs font-semibold ${
                            integrations?.gatewayConnected ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {integrations?.gatewayConnected ? 'เชื่อมต่อแล้ว' : 'ยังไม่ได้เชื่อมต่อ'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">{integrations?.message}</p>
                    </div>
                  </div>

                  {/* Recent VPS Table */}
                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
                      <h2 className="text-base font-semibold text-white">เครื่อง VPS ของคุณ</h2>
                      <button
                        type="button"
                        onClick={() => setTab('vps')}
                        className="text-xs text-blue-400 hover:text-blue-300"
                      >
                        จัดการทั้งหมด
                      </button>
                    </div>
                    {vpsList.length === 0 ? (
                      <div className="p-8 text-center space-y-3">
                        <p className="text-sm text-slate-400">คุณยังไม่มีเครื่อง VPS ในบัญชีนี้</p>
                        <button
                          type="button"
                          onClick={() => setTab('order')}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          สั่งซื้อ VPS เครื่องแรก
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                              <th className="py-3 px-5">Hostname</th>
                              <th className="py-3 px-4">IPv4 Address</th>
                              <th className="py-3 px-4">สเปค</th>
                              <th className="py-3 px-4">สถานะ</th>
                              <th className="py-3 px-5 text-right">วันหมดอายุ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/10">
                            {vpsList.map((v) => {
                              const st = renderVpsStatusLabel(v.status);
                              return (
                                <tr key={v.id} className="hover:bg-white/[0.02]">
                                  <td className="py-3 px-5 font-semibold text-white">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedVpsId(v.id);
                                        setTab('vps');
                                      }}
                                      className="hover:text-blue-400 transition-colors"
                                    >
                                      {v.hostname}
                                    </button>
                                  </td>
                                  <td className="py-3 px-4 font-mono-num text-slate-300">
                                    {v.ip_address || 'รอการจัดสรร IP'}
                                  </td>
                                  <td className="py-3 px-4 text-xs text-slate-300 font-mono-num">
                                    {v.cpu_cores} vCPU · {v.ram_gb} GB · {v.storage_gb} GB
                                  </td>
                                  <td className={`py-3 px-4 text-xs font-semibold ${st.cls}`}>{st.text}</td>
                                  <td className="py-3 px-5 text-right font-mono-num text-xs text-slate-400">
                                    {new Date(v.expires_at).toLocaleDateString('th-TH')}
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

              {/* INLINE ORDER VPS TAB */}
              {tab === 'order' && (
                <CustomerOrderView
                  plans={plans}
                  initialPlan={selectedOrderPlan}
                  initialCycle={billingCycle}
                  walletBalance={walletBalance}
                  proxmoxStatus={proxmox}
                  onGoToWallet={() => setTab('wallet')}
                  onOrderSuccess={async (res) => {
                    setBanner({ type: 'success', text: res.message });
                    setSelectedVpsId(res.vpsId);
                    await loadAll();
                    onRefreshUser();
                    setTab('vps');
                  }}
                />
              )}

              {/* VPS MANAGEMENT TAB */}
              {tab === 'vps' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-white">รายการ VPS ({vpsList.length})</h2>
                      <button
                        type="button"
                        onClick={() => setTab('order')}
                        className="text-xs text-blue-400 hover:text-blue-300"
                      >
                        + สั่งซื้อเพิ่ม
                      </button>
                    </div>
                    {vpsList.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 text-center text-sm text-slate-400">
                        ยังไม่มีเครื่อง VPS
                      </div>
                    ) : (
                      vpsList.map((v) => {
                        const active = selectedVps?.id === v.id;
                        const st = renderVpsStatusLabel(v.status);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedVpsId(v.id)}
                            className={`w-full text-left p-4 rounded-xl border transition-colors ${
                              active
                                ? 'border-blue-500 bg-blue-500/10'
                                : 'border-white/10 bg-[#0B1120] hover:border-white/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white text-sm truncate">{v.hostname}</span>
                              <span className={`text-xs font-medium whitespace-nowrap ${st.cls}`}>
                                {v.status === 'running' ? 'Running' : v.status === 'stopped' ? 'Stopped' : 'Pending'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 font-mono-num mt-1">
                              {v.ip_address || 'ยังไม่กำหนด IP'} · {v.cpu_cores}C / {v.ram_gb}G / {v.storage_gb}G
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="lg:col-span-8">
                    {!selectedVps ? (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-10 text-center space-y-3">
                        <Server className="w-10 h-10 text-slate-500 mx-auto" />
                        <p className="text-sm text-slate-400">เลือกเครื่อง VPS ทางด้านซ้ายหรือสั่งซื้อเครื่องใหม่เพื่อจัดการ</p>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
                          <div>
                            <h2 className="text-xl font-bold text-white">{selectedVps.hostname}</h2>
                            <p className="text-xs text-slate-400 mt-1">
                              {selectedVps.plan_name} · {selectedVps.os_template} · VMID:{' '}
                              <span className="font-mono-num">{selectedVps.proxmox_vmid ?? 'ยังไม่ผูก VMID'}</span>
                            </p>
                          </div>
                          <span className={`text-sm font-semibold ${renderVpsStatusLabel(selectedVps.status).cls}`}>
                            {renderVpsStatusLabel(selectedVps.status).text}
                          </span>
                        </div>

                        {proxmox && !proxmox.connected && (
                          <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                            <div>
                              <p className="font-semibold">ยังไม่ได้เชื่อมต่อ Proxmox VE API</p>
                              <p className="mt-1 text-amber-200/80">
                                ปุ่ม Start / Stop / Restart / Reinstall OS เชื่อมต่อกับ Proxmox VE API จริงเท่านั้น หากกดสั่งงานในขณะที่ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ ระบบจะแจ้งเตือนชัดเจนและไม่จำลองผลสำเร็จปลอม
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="rounded-xl border border-white/10 bg-[#060913] p-4">
                            <div className="text-xs text-slate-400">IPv4 Address</div>
                            <div className="text-sm font-semibold text-white font-mono-num mt-1">
                              {selectedVps.ip_address || 'รอกำหนด IP'}
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-[#060913] p-4">
                            <div className="text-xs text-slate-400">CPU / RAM</div>
                            <div className="text-sm font-semibold text-white font-mono-num mt-1">
                              {selectedVps.cpu_cores} vCPU / {selectedVps.ram_gb} GB
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-[#060913] p-4">
                            <div className="text-xs text-slate-400">Disk NVMe</div>
                            <div className="text-sm font-semibold text-white font-mono-num mt-1">
                              {selectedVps.storage_gb} GB
                            </div>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-[#060913] p-4">
                            <div className="text-xs text-slate-400">วันหมดอายุ</div>
                            <div className="text-sm font-semibold text-white font-mono-num mt-1">
                              {new Date(selectedVps.expires_at).toLocaleDateString('th-TH')}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2">
                          <h3 className="text-xs font-semibold text-slate-400 mb-3">
                            แผงควบคุม Proxmox VE Power Actions
                          </h3>
                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              disabled={vpsActionBusy}
                              onClick={() => handleVpsAction('start')}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                            >
                              <Play className="w-3.5 h-3.5" />
                              Start VPS
                            </button>
                            <button
                              type="button"
                              disabled={vpsActionBusy}
                              onClick={() => handleVpsAction('stop')}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600/80 hover:bg-red-600 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                            >
                              <Square className="w-3.5 h-3.5" />
                              Stop VPS
                            </button>
                            <button
                              type="button"
                              disabled={vpsActionBusy}
                              onClick={() => handleVpsAction('restart')}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restart VPS
                            </button>
                            <button
                              type="button"
                              disabled={vpsActionBusy}
                              onClick={() => setShowReinstallModal(true)}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] disabled:opacity-50 text-xs font-semibold text-white transition-colors"
                            >
                              Reinstall OS
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ORDERS & PAYMENTS TAB */}
              {tab === 'orders' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/10">
                      <h2 className="text-base font-semibold text-white">รายการคำสั่งซื้อ ({orders.length})</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                            <th className="py-3 px-5">เลขที่คำสั่งซื้อ</th>
                            <th className="py-3 px-4">แพ็กเกจ</th>
                            <th className="py-3 px-4">Hostname / OS</th>
                            <th className="py-3 px-4">รอบบิล</th>
                            <th className="py-3 px-4 text-right">ยอดชำระ</th>
                            <th className="py-3 px-5 text-right">สถานะ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {orders.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-slate-400">
                                ยังไม่มีคำสั่งซื้อ
                              </td>
                            </tr>
                          ) : (
                            orders.map((o) => (
                              <tr key={o.id} className="hover:bg-white/[0.02]">
                                <td className="py-3 px-5 font-mono-num text-white font-semibold">{o.order_number}</td>
                                <td className="py-3 px-4 text-slate-200">{o.plan_name}</td>
                                <td className="py-3 px-4 text-xs text-slate-300">
                                  <span className="font-mono">{o.hostname}</span> · {o.os_template}
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-300">
                                  {o.billing_cycle === 'yearly' ? 'รายปี' : 'รายเดือน'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-num text-white">
                                  ฿{formatTHB(o.amount)}
                                </td>
                                <td className="py-3 px-5 text-right text-xs text-blue-300">{o.status}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/10">
                      <h2 className="text-base font-semibold text-white">ประวัติการชำระเงิน ({payments.length})</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                            <th className="py-3 px-5">รหัสอ้างอิง</th>
                            <th className="py-3 px-4">ประเภท</th>
                            <th className="py-3 px-4">ช่องทาง</th>
                            <th className="py-3 px-4 text-right">จำนวนเงิน</th>
                            <th className="py-3 px-5 text-right">สถานะ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {payments.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-8 text-center text-slate-400">
                                ยังไม่มีประวัติการชำระเงิน
                              </td>
                            </tr>
                          ) : (
                            payments.map((p) => (
                              <tr key={p.id}>
                                <td className="py-3 px-5 font-mono-num text-white">{p.payment_ref}</td>
                                <td className="py-3 px-4 text-xs text-slate-300">{p.payment_type}</td>
                                <td className="py-3 px-4 text-xs text-slate-300">{p.method}</td>
                                <td className="py-3 px-4 text-right font-mono-num text-white">
                                  ฿{formatTHB(p.amount)}
                                </td>
                                <td className="py-3 px-5 text-right text-xs text-emerald-400">{p.status}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* WALLET TAB */}
              {tab === 'wallet' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-5">
                      <div>
                        <div className="text-xs text-slate-400">ยอดเงินคงเหลือใน Wallet</div>
                        <div className="text-3xl font-bold text-white font-mono-num mt-1">
                          ฿{formatTHB(walletBalance)}
                        </div>
                      </div>

                      {integrations && !integrations.gatewayConnected && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1">
                          <div className="font-semibold">
                            Payment Gateway / PromptPay QR: ยังไม่ได้เชื่อมต่อ
                          </div>
                          <p className="text-amber-200/80 leading-relaxed">
                            คุณสามารถส่งคำขอเติมเงินแบบแจ้งโอน (Manual Bank Transfer) เพื่อให้ผู้ดูแลระบบตรวจสอบและอนุมัติเข้า Wallet ได้ทันที
                          </p>
                        </div>
                      )}

                      <form onSubmit={handleTopupSubmit} className="space-y-4">
                        <div>
                          <label htmlFor="wallet-amount" className="block text-xs font-medium text-slate-300 mb-1.5">
                            จำนวนเงินที่ต้องการเติม (THB)
                          </label>
                          <input
                            id="wallet-amount"
                            type="number"
                            min={50}
                            step="10"
                            required
                            value={topupAmount}
                            onChange={(e) => setTopupAmount(e.target.value)}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white font-mono-num focus:border-blue-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label htmlFor="wallet-method" className="block text-xs font-medium text-slate-300 mb-1.5">
                            ช่องทางการชำระเงิน
                          </label>
                          <select
                            id="wallet-method"
                            value={topupMethod}
                            onChange={(e) =>
                              setTopupMethod(
                                e.target.value as 'bank_transfer_manual' | 'promptpay_qr' | 'gateway'
                              )
                            }
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                          >
                            <option value="bank_transfer_manual">แจ้งโอนเงิน (รอ Admin ตรวจสอบอนุมัติ)</option>
                            <option value="promptpay_qr">
                              PromptPay QR {integrations?.promptpayConnected ? '(พร้อมใช้งาน)' : '(ยังไม่ได้เชื่อมต่อ)'}
                            </option>
                            <option value="gateway">
                              Payment Gateway {integrations?.gatewayConnected ? '(พร้อมใช้งาน)' : '(ยังไม่ได้เชื่อมต่อ)'}
                            </option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="wallet-ref" className="block text-xs font-medium text-slate-300 mb-1.5">
                            เลขอ้างอิงสลิป / หมายเหตุ
                          </label>
                          <input
                            id="wallet-ref"
                            type="text"
                            value={topupRef}
                            onChange={(e) => setTopupRef(e.target.value)}
                            placeholder="เช่น SLIP-20261208-001"
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white font-mono focus:border-blue-500 focus:outline-none"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={topupBusy}
                          className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
                        >
                          {topupBusy ? 'กำลังส่งคำขอ...' : 'ส่งคำขอเติมเงินเข้า Wallet'}
                        </button>
                      </form>
                    </div>

                    <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                      <div className="px-6 py-4 border-b border-white/10">
                        <h2 className="text-base font-semibold text-white">ประวัติธุรกรรม Wallet</h2>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                              <th className="py-3 px-5">รายละเอียด</th>
                              <th className="py-3 px-4 text-right">จำนวน</th>
                              <th className="py-3 px-4 text-right">คงเหลือหลังทำรายการ</th>
                              <th className="py-3 px-5 text-right">สถานะ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/10">
                            {walletTx.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="py-8 text-center text-slate-400">
                                  ยังไม่มีรายการธุรกรรม
                                </td>
                              </tr>
                            ) : (
                              walletTx.map((tx) => (
                                <tr key={tx.id}>
                                  <td className="py-3 px-5">
                                    <div className="text-xs font-medium text-white">{tx.description}</div>
                                    <div className="text-xs text-slate-500 font-mono-num mt-0.5">
                                      {tx.reference_code || tx.tx_type}
                                    </div>
                                  </td>
                                  <td
                                    className={`py-3 px-4 text-right font-mono-num font-semibold ${
                                      tx.amount >= 0 ? 'text-emerald-400' : 'text-red-300'
                                    }`}
                                  >
                                    {tx.amount >= 0 ? '+' : ''}฿{formatTHB(tx.amount)}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono-num text-slate-300">
                                    ฿{formatTHB(tx.balance_after)}
                                  </td>
                                  <td className="py-3 px-5 text-right text-xs">
                                    <span
                                      className={
                                        tx.status === 'completed'
                                          ? 'text-emerald-400'
                                          : tx.status === 'pending'
                                            ? 'text-amber-300'
                                            : 'text-red-400'
                                      }
                                    >
                                      {tx.status === 'completed'
                                        ? 'สำเร็จ'
                                        : tx.status === 'pending'
                                          ? 'รออนุมัติ'
                                          : 'ปฏิเสธ'}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TICKETS TAB */}
              {tab === 'tickets' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0B1120] p-6">
                    <h2 className="text-base font-semibold text-white mb-4">เปิด Support Ticket ใหม่</h2>
                    <form onSubmit={handleCreateTicket} className="space-y-4">
                      <div>
                        <label htmlFor="tkt-subject" className="block text-xs text-slate-300 mb-1.5">
                          หัวข้อปัญหา
                        </label>
                        <input
                          id="tkt-subject"
                          type="text"
                          required
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          placeholder="เช่น ขอตรวจสอบการเชื่อมต่อเครือข่าย VPS"
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="tkt-cat" className="block text-xs text-slate-300 mb-1.5">
                            หมวดหมู่
                          </label>
                          <select
                            id="tkt-cat"
                            value={ticketCategory}
                            onChange={(e) =>
                              setTicketCategory(e.target.value as 'technical' | 'billing' | 'provisioning' | 'general')
                            }
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white"
                          >
                            <option value="technical">เทคนิค / เซิร์ฟเวอร์</option>
                            <option value="billing">การเงิน / Wallet</option>
                            <option value="provisioning">จัดสรรเครื่อง VPS</option>
                            <option value="general">ทั่วไป</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="tkt-prio" className="block text-xs text-slate-300 mb-1.5">
                            ความเร่งด่วน
                          </label>
                          <select
                            id="tkt-prio"
                            value={ticketPriority}
                            onChange={(e) =>
                              setTicketPriority(e.target.value as 'low' | 'normal' | 'high' | 'urgent')
                            }
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white"
                          >
                            <option value="low">ปกติ (Low)</option>
                            <option value="normal">ปานกลาง (Normal)</option>
                            <option value="high">สูง (High)</option>
                            <option value="urgent">ด่วนที่สุด (Urgent)</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="tkt-msg" className="block text-xs text-slate-300 mb-1.5">
                          รายละเอียด
                        </label>
                        <textarea
                          id="tkt-msg"
                          required
                          rows={4}
                          value={ticketMessage}
                          onChange={(e) => setTicketMessage(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white"
                      >
                        ส่ง Ticket
                      </button>
                    </form>
                  </div>

                  <div className="lg:col-span-7 space-y-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-3">
                      <h2 className="text-base font-semibold text-white">รายการ Ticket ของคุณ</h2>
                      {tickets.length === 0 ? (
                        <p className="text-sm text-slate-400 py-4">ยังไม่มี Support Ticket</p>
                      ) : (
                        <div className="space-y-2">
                          {tickets.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleOpenTicket(t.id)}
                              className={`w-full text-left p-4 rounded-xl border transition-colors ${
                                activeTicketId === t.id
                                  ? 'border-blue-500 bg-blue-500/10'
                                  : 'border-white/10 bg-[#060913] hover:border-white/20'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-white">{t.subject}</span>
                                <span className="text-xs font-mono-num text-blue-400">{t.status}</span>
                              </div>
                              <div className="text-xs text-slate-400 mt-1 font-mono-num">
                                {t.ticket_number} · {t.category} · {t.priority}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {activeTicketId && (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-4">
                        <h3 className="text-sm font-semibold text-white">ประวัติการสนทนา</h3>
                        <div className="space-y-3 max-h-64 overflow-y-auto">
                          {ticketReplies.map((r) => (
                            <div
                              key={r.id}
                              className={`rounded-xl p-3.5 text-sm border ${
                                r.is_staff
                                  ? 'border-indigo-500/30 bg-indigo-500/10'
                                  : 'border-white/10 bg-[#060913]'
                              }`}
                            >
                              <div className="flex justify-between text-xs text-slate-400 mb-1">
                                <span className="font-semibold text-white">
                                  {r.full_name} {r.is_staff ? '(ทีมงาน)' : ''}
                                </span>
                                <span className="font-mono-num">
                                  {new Date(r.created_at).toLocaleString('th-TH')}
                                </span>
                              </div>
                              <p className="text-slate-200">{r.message}</p>
                            </div>
                          ))}
                        </div>
                        <form onSubmit={handleSendTicketReply} className="flex gap-2">
                          <input
                            type="text"
                            value={ticketReplyText}
                            onChange={(e) => setTicketReplyText(e.target.value)}
                            placeholder="พิมพ์ข้อความตอบกลับ..."
                            className="flex-1 rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                          >
                            ส่งข้อความ
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* NOTIFICATIONS TAB */}
              {tab === 'notifications' && (
                <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-white">การแจ้งเตือน ({unreadCount} ยังไม่อ่าน)</h2>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/customer/notifications/read-all', { method: 'POST' });
                          await loadAll();
                        }}
                        className="text-xs text-blue-400 hover:text-blue-300"
                      >
                        ทำเครื่องหมายว่าอ่านทั้งหมด
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-white/10">
                    {notifications.length === 0 ? (
                      <p className="p-8 text-center text-sm text-slate-400">ไม่มีการแจ้งเตือน</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-5 flex items-start justify-between gap-4 ${
                            n.is_read ? 'opacity-70' : 'bg-blue-500/[0.03]'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-semibold text-white">{n.title}</div>
                            <p className="text-xs text-slate-300 mt-1">{n.message}</p>
                            <div className="text-xs text-slate-500 font-mono-num mt-1.5">
                              {new Date(n.created_at).toLocaleString('th-TH')}
                            </div>
                          </div>
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/customer/notifications/${n.id}/read`, { method: 'POST' });
                                await loadAll();
                              }}
                              className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap"
                            >
                              อ่านแล้ว
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* PROFILE & SECURITY TAB */}
              {tab === 'profile' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-5">
                    <h2 className="text-base font-semibold text-white">ข้อมูลบัญชีและโปรไฟล์</h2>
                    <form onSubmit={handleUpdateProfile} className="space-y-4">
                      <div>
                        <label htmlFor="prof-email" className="block text-xs text-slate-400 mb-1">
                          อีเมล
                        </label>
                        <input
                          id="prof-email"
                          type="email"
                          disabled
                          value={user.email}
                          className="w-full rounded-xl border border-white/10 bg-[#060913]/60 px-3.5 py-2.5 text-sm text-slate-400"
                        />
                      </div>
                      <div>
                        <label htmlFor="prof-name" className="block text-xs text-slate-300 mb-1">
                          ชื่อ-นามสกุล
                        </label>
                        <input
                          id="prof-name"
                          type="text"
                          required
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="prof-phone" className="block text-xs text-slate-300 mb-1">
                            เบอร์โทรศัพท์
                          </label>
                          <input
                            id="prof-phone"
                            type="text"
                            value={profilePhone}
                            onChange={(e) => setProfilePhone(e.target.value)}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
                          />
                        </div>
                        <div>
                          <label htmlFor="prof-company" className="block text-xs text-slate-300 mb-1">
                            บริษัท
                          </label>
                          <input
                            id="prof-company"
                            type="text"
                            value={profileCompany}
                            onChange={(e) => setProfileCompany(e.target.value)}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                      >
                        บันทึกข้อมูลโปรไฟล์
                      </button>
                    </form>

                    <div className="pt-5 border-t border-white/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">สถานะยืนยันอีเมล (Email Verification)</span>
                        {user.email_verified ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            ยืนยันแล้ว
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-amber-300">ยังไม่ยืนยัน</span>
                        )}
                      </div>

                      {!user.email_verified && (
                        <div className="space-y-3">
                          <button
                            type="button"
                            onClick={handleRequestEmailVerify}
                            className="px-4 py-2 rounded-xl border border-blue-500/40 bg-blue-500/10 text-xs font-semibold text-blue-300 hover:bg-blue-500/20"
                          >
                            ขอรหัสยืนยันอีเมล
                          </button>

                          {sessionVerifyCode && (
                            <div className="rounded-xl border border-white/10 bg-[#060913] p-3 text-xs text-slate-300">
                              รหัสยืนยันเซสชัน (เนื่องจากยังไม่ได้ต่อ SMTP):{' '}
                              <span className="font-mono text-blue-300 select-all">{sessionVerifyCode}</span>
                            </div>
                          )}

                          <form onSubmit={handleConfirmEmailVerify} className="flex gap-2">
                            <input
                              type="text"
                              value={verifyTokenInput}
                              onChange={(e) => setVerifyTokenInput(e.target.value)}
                              placeholder="วางรหัสยืนยันอีเมล"
                              className="flex-1 rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-xs text-white font-mono"
                            />
                            <button
                              type="submit"
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                            >
                              ยืนยัน
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-4 h-fit">
                    <h2 className="text-base font-semibold text-white">เปลี่ยนรหัสผ่าน</h2>
                    <form onSubmit={handleChangePassword} className="space-y-4">
                      <div>
                        <label htmlFor="cur-pass" className="block text-xs text-slate-300 mb-1">
                          รหัสผ่านปัจจุบัน
                        </label>
                        <input
                          id="cur-pass"
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="new-pass" className="block text-xs text-slate-300 mb-1">
                          รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)
                        </label>
                        <input
                          id="new-pass"
                          type="password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                      >
                        บันทึกรหัสผ่านใหม่
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Reinstall OS Modal */}
      {showReinstallModal && selectedVps && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-4">
            <h3 className="text-base font-bold text-white">Reinstall OS สำหรับ {selectedVps.hostname}</h3>
            <p className="text-xs text-slate-400">
              คำสั่งนี้จะส่งไปยัง Proxmox VE API เพื่อติดตั้งระบบปฏิบัติการใหม่ (ข้อมูลเดิมจะถูกล้างเมื่อ Proxmox ทำงาน)
            </p>
            <div>
              <label htmlFor="reinstall-os-select" className="block text-xs text-slate-300 mb-1.5">
                เลือกระบบปฏิบัติการ
              </label>
              <select
                id="reinstall-os-select"
                value={reinstallOs}
                onChange={(e) => setReinstallOs(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="Ubuntu 24.04 LTS">Ubuntu 24.04 LTS</option>
                <option value="Ubuntu 22.04 LTS">Ubuntu 22.04 LTS</option>
                <option value="Debian 12">Debian 12</option>
                <option value="AlmaLinux 9">AlmaLinux 9</option>
                <option value="Rocky Linux 9">Rocky Linux 9</option>
                <option value="Windows Server 2022">Windows Server 2022</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReinstallModal(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={vpsActionBusy}
                onClick={() => handleVpsAction('reinstall', reinstallOs)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                ยืนยัน Reinstall OS
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
