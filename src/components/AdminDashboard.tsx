import { useEffect, useState } from 'react';
import {
  Activity,
  CreditCard,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../api';
import { formatTHB } from '../utils/pricing';
import avatarEngineerImg from '../assets/images/avatar_admin_engineer_1796802255138.jpg';
import type {
  ActivityLog,
  IntegrationsStatus,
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

export type AdminTab =
  | 'overview'
  | 'users'
  | 'plans'
  | 'vps'
  | 'orders'
  | 'wallets'
  | 'tickets'
  | 'settings';

interface AdminUserRow {
  id: number;
  full_name: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  email_verified: number;
  wallet_balance: number;
  vps_count: number;
  created_at: string;
}

interface AdminDashboardProps {
  user: UserProfile;
  onBackHome: () => void;
  onSwitchToCustomer: () => void;
  onPlansChanged: () => void;
  onLogout: () => void;
}

export function AdminDashboard({
  user,
  onBackHome,
  onSwitchToCustomer,
  onPlansChanged,
  onLogout,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [overview, setOverview] = useState<{
    totalUsers: number;
    totalVps: number;
    onlineVps: number;
    offlineVps: number;
    totalRevenue: number;
    pendingTopups: number;
    openTickets: number;
    dbDriver: string;
    proxmox: ProxmoxStatus;
    integrations: IntegrationsStatus;
  } | null>(null);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [vpsList, setVpsList] = useState<VpsInstance[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [walletTx, setWalletTx] = useState<WalletTransaction[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});

  // Plan Form State
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    target_audience: 'สำหรับงาน Production',
    description: 'Cloud VPS ประสิทธิภาพสูง NVMe Gen4',
    cpu_cores: '4',
    ram_gb: '8',
    storage_gb: '100',
    storage_type: 'NVMe' as 'NVMe' | 'SSD',
    bandwidth_tb: '8',
    ipv4_count: '1',
    ddos_protection_gbps: '200',
    monthly_price: '690',
    yearly_price: '6620',
    is_customizable: false,
    is_active: true,
  });

  // Refund Form
  const [refundUserId, setRefundUserId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Active Ticket Reply
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [ticketReplies, setTicketReplies] = useState<TicketReply[]>([]);
  const [staffReply, setStaffReply] = useState('');

  // VPS Assignment Modal/Inline
  const [editingVpsId, setEditingVpsId] = useState<number | null>(null);
  const [vpsIpInput, setVpsIpInput] = useState('');
  const [vpsVmidInput, setVpsVmidInput] = useState('');
  const [vpsStatusInput, setVpsStatusInput] = useState('running');

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const [ov, usr, pln, vps, ord, wal, tkt, setRes, logRes] = await Promise.all([
        apiFetch<NonNullable<typeof overview>>('/api/admin/overview'),
        apiFetch<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiFetch<{ plans: Plan[] }>('/api/admin/plans'),
        apiFetch<{ vps: VpsInstance[] }>('/api/admin/vps'),
        apiFetch<{ orders: OrderRecord[]; payments: PaymentRecord[] }>('/api/admin/orders'),
        apiFetch<{ transactions: WalletTransaction[] }>('/api/admin/wallets'),
        apiFetch<{ tickets: SupportTicket[] }>('/api/admin/tickets'),
        apiFetch<{ settings: Record<string, string> }>('/api/admin/settings'),
        apiFetch<{ logs: ActivityLog[] }>('/api/admin/activity-logs'),
      ]);

      setOverview(ov);
      setUsers(usr.users);
      setPlans(pln.plans);
      setVpsList(vps.vps);
      setOrders(ord.orders);
      setPayments(ord.payments);
      setWalletTx(wal.transactions);
      setTickets(tkt.tickets);
      setSettings(setRes.settings);
      setLogs(logRes.logs);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'โหลดข้อมูล Admin ไม่สำเร็จ',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const payload = {
      ...planForm,
      cpu_cores: Number(planForm.cpu_cores),
      ram_gb: Number(planForm.ram_gb),
      storage_gb: Number(planForm.storage_gb),
      bandwidth_tb: Number(planForm.bandwidth_tb),
      ipv4_count: Number(planForm.ipv4_count),
      ddos_protection_gbps: Number(planForm.ddos_protection_gbps),
      monthly_price: Number(planForm.monthly_price),
      yearly_price: Number(planForm.yearly_price),
    };

    try {
      if (editingPlanId) {
        await apiFetch(`/api/admin/plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: 'อัปเดตแพ็กเกจ VPS เรียบร้อยแล้ว' });
      } else {
        await apiFetch('/api/admin/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: 'เพิ่มแพ็กเกจ VPS ใหม่เรียบร้อยแล้ว' });
      }
      setEditingPlanId(null);
      setPlanForm({
        name: '',
        target_audience: 'สำหรับงาน Production',
        description: 'Cloud VPS ประสิทธิภาพสูง NVMe Gen4',
        cpu_cores: '4',
        ram_gb: '8',
        storage_gb: '100',
        storage_type: 'NVMe',
        bandwidth_tb: '8',
        ipv4_count: '1',
        ddos_protection_gbps: '200',
        monthly_price: '690',
        yearly_price: '6620',
        is_customizable: false,
        is_active: true,
      });
      await loadAdminData();
      onPlansChanged();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'บันทึกแพ็กเกจไม่สำเร็จ' });
    }
  };

  const handleTestProxmox = async () => {
    setBanner(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/proxmox/test', { method: 'POST' });
      setBanner({ type: 'success', text: res.message });
      await loadAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'ทดสอบเชื่อมต่อ Proxmox ไม่สำเร็จ' });
    }
  };

  const handleApproveTopup = async (txId: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/wallets/requests/${txId}/approve`, {
        method: 'POST',
      });
      setBanner({ type: 'success', text: res.message });
      await loadAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'อนุมัติไม่สำเร็จ' });
    }
  };

  const handleRejectTopup = async (txId: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/wallets/requests/${txId}/reject`, {
        method: 'POST',
      });
      setBanner({ type: 'info', text: res.message });
      await loadAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'ปฏิเสธไม่สำเร็จ' });
    }
  };

  const handleIssueRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundUserId || !refundAmount) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/wallets/${refundUserId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(refundAmount), reason: refundReason }),
      });
      setBanner({ type: 'success', text: res.message });
      setRefundAmount('');
      setRefundReason('');
      await loadAdminData();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof ApiError ? err.message : 'Refund ไม่สำเร็จ' });
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Admin Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'users', label: 'จัดการสมาชิก', icon: <Users className="w-4 h-4" /> },
    { id: 'plans', label: 'จัดการแพ็กเกจ VPS', icon: <Package className="w-4 h-4" /> },
    { id: 'vps', label: 'จัดการ VPS ทั้งหมด', icon: <Server className="w-4 h-4" /> },
    { id: 'orders', label: 'คำสั่งซื้อ & การชำระเงิน', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'wallets', label: 'Wallet & Refund', icon: <Wallet className="w-4 h-4" /> },
    { id: 'tickets', label: 'Support Tickets', icon: <LifeBuoy className="w-4 h-4" /> },
    { id: 'settings', label: 'ตั้งค่า & Activity Logs', icon: <Settings className="w-4 h-4" /> },
  ];

  const filteredUsers = users.filter(
    (u) =>
      u.full_name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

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
            <span className="text-lg font-bold tracking-tight text-white">PLUS VPS Admin</span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="ปิดแถบเมนู"
              className="lg:hidden p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 border-b border-white/10 flex items-center gap-3">
            <img
              src={avatarEngineerImg}
              alt={user.full_name}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-white/10"
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">{user.full_name}</div>
              <div className="text-xs text-indigo-300">System Administrator</div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={onSwitchToCustomer}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-blue-300 bg-blue-500/10 hover:bg-blue-500/20"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>สลับไป Customer View</span>
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-white/[0.04]"
          >
            <Home className="w-4 h-4" />
            <span>กลับหน้าหลัก</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs text-red-300 hover:bg-red-500/10"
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
            <div className="text-sm text-slate-400">
              Admin Console <span className="mx-1.5">/</span>
              <span className="text-white font-semibold">{navItems.find((i) => i.id === tab)?.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={loadAdminData}
            aria-label="รีเฟรชข้อมูล Admin"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:text-white hover:bg-white/5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>รีเฟรช</span>
          </button>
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
              <button type="button" aria-label="ปิดข้อความ" onClick={() => setBanner(null)}>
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
              {/* OVERVIEW */}
              {tab === 'overview' && overview && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">สมาชิกทั้งหมด</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1">
                        {overview.totalUsers} คน
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">VPS ทั้งหมด (Online / Offline)</div>
                      <div className="text-2xl font-bold text-white font-mono-num mt-1">
                        {overview.totalVps} เครื่อง
                      </div>
                      <div className="text-xs text-slate-400 mt-1 font-mono-num">
                        Online {overview.onlineVps} · Offline/Pending {overview.offlineVps}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">รายได้รวมจากคำสั่งซื้อ</div>
                      <div className="text-2xl font-bold text-emerald-400 font-mono-num mt-1">
                        ฿{formatTHB(overview.totalRevenue)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
                      <div className="text-xs text-slate-400">รายการรอดำเนินการ</div>
                      <div className="text-2xl font-bold text-amber-300 font-mono-num mt-1">
                        {overview.pendingTopups + overview.openTickets}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        เติมเงินรออนุมัติ {overview.pendingTopups} · Tickets {overview.openTickets}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-white">การเชื่อมต่อ Proxmox VE API</h2>
                        <span
                          className={`text-xs font-semibold ${
                            overview.proxmox.connected ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {overview.proxmox.connected ? 'Connected' : 'Not Connected'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{overview.proxmox.message}</p>
                      <button
                        type="button"
                        onClick={handleTestProxmox}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                      >
                        ทดสอบเชื่อมต่อ Proxmox API
                      </button>
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-white">Database & Payment Gateway</h2>
                        <span className="text-xs font-mono-num text-blue-300 uppercase">
                          DB: {overview.dbDriver}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{overview.integrations.message}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* USERS MANAGEMENT */}
              {tab === 'users' && (
                <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-base font-semibold text-white">จัดการสมาชิก ({users.length})</h2>
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="ค้นหาชื่อหรืออีเมล..."
                      className="rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-xs text-white w-full sm:w-64"
                    />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                          <th className="py-3 px-5">สมาชิก</th>
                          <th className="py-3 px-4">สิทธิ์</th>
                          <th className="py-3 px-4 text-right">Wallet</th>
                          <th className="py-3 px-4 text-right">VPS</th>
                          <th className="py-3 px-4">สถานะ</th>
                          <th className="py-3 px-5 text-right">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {filteredUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="py-3 px-5">
                              <div className="font-semibold text-white">{u.full_name}</div>
                              <div className="text-xs text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-3 px-4 text-xs font-mono text-indigo-300">{u.role}</td>
                            <td className="py-3 px-4 text-right font-mono-num text-white">
                              ฿{formatTHB(u.wallet_balance)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-slate-300">{u.vps_count}</td>
                            <td className="py-3 px-4 text-xs">
                              <span className={u.status === 'active' ? 'text-emerald-400' : 'text-red-400'}>
                                {u.status}
                              </span>
                            </td>
                            <td className="py-3 px-5 text-right space-x-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/users/${u.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ status: u.status === 'active' ? 'suspended' : 'active' }),
                                  });
                                  await loadAdminData();
                                }}
                                className="px-2.5 py-1 rounded-lg border border-white/10 text-xs text-slate-300 hover:text-white"
                              >
                                {u.status === 'active' ? 'ระงับบัญชี' : 'ปลดระงับ'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/users/${u.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ role: u.role === 'admin' ? 'user' : 'admin' }),
                                  });
                                  await loadAdminData();
                                }}
                                className="px-2.5 py-1 rounded-lg border border-indigo-500/30 text-xs text-indigo-300 hover:bg-indigo-500/10"
                              >
                                {u.role === 'admin' ? 'ลดเป็น User' : 'ตั้งเป็น Admin'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* PLANS MANAGEMENT */}
              {tab === 'plans' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0B1120] p-6">
                    <h2 className="text-base font-semibold text-white mb-4">
                      {editingPlanId ? 'แก้ไขแพ็กเกจ VPS' : 'เพิ่มแพ็กเกจ VPS ใหม่'}
                    </h2>
                    <form onSubmit={handleSavePlan} className="space-y-3.5">
                      <div>
                        <label htmlFor="pln-name" className="block text-xs text-slate-300 mb-1">
                          ชื่อแพ็กเกจ
                        </label>
                        <input
                          id="pln-name"
                          type="text"
                          required
                          value={planForm.name}
                          onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                          placeholder="เช่น High-Freq Ryzen VPS"
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label htmlFor="pln-cpu" className="block text-xs text-slate-300 mb-1">
                            vCPU
                          </label>
                          <input
                            id="pln-cpu"
                            type="number"
                            min={1}
                            required
                            value={planForm.cpu_cores}
                            onChange={(e) => setPlanForm({ ...planForm, cpu_cores: e.target.value })}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                          />
                        </div>
                        <div>
                          <label htmlFor="pln-ram" className="block text-xs text-slate-300 mb-1">
                            RAM (GB)
                          </label>
                          <input
                            id="pln-ram"
                            type="number"
                            min={1}
                            required
                            value={planForm.ram_gb}
                            onChange={(e) => setPlanForm({ ...planForm, ram_gb: e.target.value })}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                          />
                        </div>
                        <div>
                          <label htmlFor="pln-disk" className="block text-xs text-slate-300 mb-1">
                            Disk (GB)
                          </label>
                          <input
                            id="pln-disk"
                            type="number"
                            min={10}
                            required
                            value={planForm.storage_gb}
                            onChange={(e) => setPlanForm({ ...planForm, storage_gb: e.target.value })}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="pln-m" className="block text-xs text-slate-300 mb-1">
                            ราคารายเดือน (THB)
                          </label>
                          <input
                            id="pln-m"
                            type="number"
                            min={1}
                            required
                            value={planForm.monthly_price}
                            onChange={(e) => setPlanForm({ ...planForm, monthly_price: e.target.value })}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                          />
                        </div>
                        <div>
                          <label htmlFor="pln-y" className="block text-xs text-slate-300 mb-1">
                            ราคารายปี (THB)
                          </label>
                          <input
                            id="pln-y"
                            type="number"
                            min={1}
                            required
                            value={planForm.yearly_price}
                            onChange={(e) => setPlanForm({ ...planForm, yearly_price: e.target.value })}
                            className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-300">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={planForm.is_customizable}
                            onChange={(e) => setPlanForm({ ...planForm, is_customizable: e.target.checked })}
                          />
                          ปรับแต่งสเปคเองได้
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={planForm.is_active}
                            onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                          />
                          เปิดใช้งาน
                        </label>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          <Plus className="w-4 h-4" />
                          {editingPlanId ? 'บันทึกการแก้ไข' : 'สร้างแพ็กเกจ'}
                        </button>
                        {editingPlanId && (
                          <button
                            type="button"
                            onClick={() => setEditingPlanId(null)}
                            className="px-4 py-2.5 rounded-xl border border-white/10 text-xs text-slate-300"
                          >
                            ยกเลิก
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    {plans.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{p.name}</span>
                            <span className={`text-xs ${p.is_active ? 'text-emerald-400' : 'text-red-400'}`}>
                              {p.is_active ? 'Active' : 'Disabled'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 font-mono-num mt-1">
                            {p.cpu_cores} vCPU · {p.ram_gb} GB RAM · {p.storage_gb} GB {p.storage_type} · ฿
                            {formatTHB(p.monthly_price)}/ด.
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlanId(p.id);
                              setPlanForm({
                                name: p.name,
                                target_audience: p.target_audience,
                                description: p.description,
                                cpu_cores: String(p.cpu_cores),
                                ram_gb: String(p.ram_gb),
                                storage_gb: String(p.storage_gb),
                                storage_type: p.storage_type,
                                bandwidth_tb: String(p.bandwidth_tb),
                                ipv4_count: String(p.ipv4_count),
                                ddos_protection_gbps: String(p.ddos_protection_gbps),
                                monthly_price: String(p.monthly_price),
                                yearly_price: String(p.yearly_price),
                                is_customizable: p.is_customizable,
                                is_active: p.is_active,
                              });
                            }}
                            className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-200 hover:bg-white/5"
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/plans/${p.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ is_active: !p.is_active }),
                              });
                              await loadAdminData();
                              onPlansChanged();
                            }}
                            className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-amber-300 hover:bg-white/5"
                          >
                            {p.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          </button>
                          <button
                            type="button"
                            aria-label={`ลบแพ็กเกจ ${p.name}`}
                            onClick={async () => {
                              await apiFetch(`/api/admin/plans/${p.id}`, { method: 'DELETE' });
                              await loadAdminData();
                              onPlansChanged();
                            }}
                            className="p-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* VPS MANAGEMENT */}
              {tab === 'vps' && (
                <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/10">
                    <h2 className="text-base font-semibold text-white">เครื่อง VPS ทั้งหมด ({vpsList.length})</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                          <th className="py-3 px-5">Hostname / เจ้าของ</th>
                          <th className="py-3 px-4">VMID / IPv4</th>
                          <th className="py-3 px-4">สเปค</th>
                          <th className="py-3 px-4">สถานะ</th>
                          <th className="py-3 px-5 text-right">จัดสรรเครื่อง</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {vpsList.map((v) => (
                          <tr key={v.id}>
                            <td className="py-3 px-5">
                              <div className="font-semibold text-white">{v.hostname}</div>
                              <div className="text-xs text-slate-400">{v.owner_email}</div>
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs text-slate-300">
                              VMID: {v.proxmox_vmid ?? '-'} · IP: {v.ip_address || '-'}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs text-slate-300">
                              {v.cpu_cores}C / {v.ram_gb}G / {v.storage_gb}G
                            </td>
                            <td className="py-3 px-4 text-xs text-blue-300">{v.status}</td>
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingVpsId(v.id);
                                  setVpsIpInput(v.ip_address || '');
                                  setVpsVmidInput(v.proxmox_vmid ? String(v.proxmox_vmid) : '');
                                  setVpsStatusInput(v.status);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-200 hover:bg-white/5"
                              >
                                กำหนด VMID / IP
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {editingVpsId && (
                    <div className="p-5 border-t border-white/10 bg-[#080D1A] flex flex-wrap items-end gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Proxmox VMID</label>
                        <input
                          type="number"
                          value={vpsVmidInput}
                          onChange={(e) => setVpsVmidInput(e.target.value)}
                          placeholder="101"
                          className="rounded-lg border border-white/15 bg-[#060913] px-3 py-1.5 text-xs text-white font-mono-num w-28"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">IPv4 Address</label>
                        <input
                          type="text"
                          value={vpsIpInput}
                          onChange={(e) => setVpsIpInput(e.target.value)}
                          placeholder="103.xx.xx.xx"
                          className="rounded-lg border border-white/15 bg-[#060913] px-3 py-1.5 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">สถานะ</label>
                        <select
                          value={vpsStatusInput}
                          onChange={(e) => setVpsStatusInput(e.target.value)}
                          className="rounded-lg border border-white/15 bg-[#060913] px-3 py-1.5 text-xs text-white"
                        >
                          <option value="pending_provisioning">pending_provisioning</option>
                          <option value="running">running</option>
                          <option value="stopped">stopped</option>
                          <option value="suspended">suspended</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/vps/${editingVpsId}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              ipAddress: vpsIpInput,
                              proxmoxVmid: vpsVmidInput,
                              status: vpsStatusInput,
                            }),
                          });
                          setEditingVpsId(null);
                          await loadAdminData();
                        }}
                        className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                      >
                        บันทึก
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingVpsId(null)}
                        className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-400"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ORDERS & PAYMENTS */}
              {tab === 'orders' && (
                <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/10">
                    <h2 className="text-base font-semibold text-white">คำสั่งซื้อทั้งหมด ({orders.length})</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                          <th className="py-3 px-5">เลขที่คำสั่งซื้อ</th>
                          <th className="py-3 px-4">ลูกค้า</th>
                          <th className="py-3 px-4">แพ็กเกจ</th>
                          <th className="py-3 px-4 text-right">ยอดเงิน</th>
                          <th className="py-3 px-5 text-right">สถานะ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td className="py-3 px-5 font-mono-num text-white">{o.order_number}</td>
                            <td className="py-3 px-4 text-xs text-slate-300">{o.customer_email}</td>
                            <td className="py-3 px-4 text-xs text-slate-200">{o.plan_name}</td>
                            <td className="py-3 px-4 text-right font-mono-num text-white">
                              ฿{formatTHB(o.amount)}
                            </td>
                            <td className="py-3 px-5 text-right text-xs text-blue-300">{o.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* WALLETS & REFUNDS */}
              {tab === 'wallets' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0B1120] p-6 h-fit space-y-4">
                    <h2 className="text-base font-semibold text-white">คืนเงินเข้า Wallet (Admin Refund)</h2>
                    <form onSubmit={handleIssueRefund} className="space-y-3">
                      <div>
                        <label htmlFor="ref-user" className="block text-xs text-slate-300 mb-1">
                          เลือกลูกค้า
                        </label>
                        <select
                          id="ref-user"
                          required
                          value={refundUserId}
                          onChange={(e) => setRefundUserId(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white"
                        >
                          <option value="">-- เลือกลูกค้า --</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.full_name} ({u.email})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ref-amt" className="block text-xs text-slate-300 mb-1">
                          จำนวนเงินคืน (THB)
                        </label>
                        <input
                          id="ref-amt"
                          type="number"
                          min={1}
                          required
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label htmlFor="ref-reason" className="block text-xs text-slate-300 mb-1">
                          เหตุผลการคืนเงิน
                        </label>
                        <input
                          id="ref-reason"
                          type="text"
                          required
                          value={refundReason}
                          onChange={(e) => setRefundReason(e.target.value)}
                          placeholder="เช่น ยกเลิกคำสั่งซื้อ / SLA Credit"
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3 py-2 text-sm text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                      >
                        ดำเนินการ Refund เข้า Wallet
                      </button>
                    </form>
                  </div>

                  <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/10">
                      <h2 className="text-base font-semibold text-white">คำขอเติมเงิน & ธุรกรรม Wallet</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#080D1A]">
                            <th className="py-3 px-5">ลูกค้า / รายการ</th>
                            <th className="py-3 px-4 text-right">จำนวนเงิน</th>
                            <th className="py-3 px-4">สถานะ</th>
                            <th className="py-3 px-5 text-right">ดำเนินการ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {walletTx.map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-3 px-5">
                                <div className="text-xs font-semibold text-white">{tx.customer_email}</div>
                                <div className="text-xs text-slate-400">{tx.description}</div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono-num text-white">
                                ฿{formatTHB(tx.amount)}
                              </td>
                              <td className="py-3 px-4 text-xs">
                                <span
                                  className={
                                    tx.status === 'pending'
                                      ? 'text-amber-300'
                                      : tx.status === 'completed'
                                        ? 'text-emerald-400'
                                        : 'text-red-400'
                                  }
                                >
                                  {tx.status}
                                </span>
                              </td>
                              <td className="py-3 px-5 text-right space-x-2">
                                {tx.tx_type === 'topup_request' && tx.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleApproveTopup(tx.id)}
                                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                                    >
                                      อนุมัติ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRejectTopup(tx.id)}
                                      className="px-3 py-1 rounded-lg border border-red-500/40 text-xs text-red-300 hover:bg-red-500/10"
                                    >
                                      ปฏิเสธ
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SUPPORT TICKETS */}
              {tab === 'tickets' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 space-y-2">
                    <h2 className="text-base font-semibold text-white mb-3">Support Tickets ({tickets.length})</h2>
                    {tickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={async () => {
                          setSelectedTicketId(t.id);
                          const res = await apiFetch<{ replies: TicketReply[] }>(`/api/customer/tickets/${t.id}`);
                          setTicketReplies(res.replies);
                        }}
                        className={`w-full text-left p-4 rounded-xl border ${
                          selectedTicketId === t.id
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : 'border-white/10 bg-[#0B1120]'
                        }`}
                      >
                        <div className="flex justify-between text-sm font-semibold text-white">
                          <span>{t.subject}</span>
                          <span className="text-xs text-blue-400">{t.status}</span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          {t.customer_email} · {t.ticket_number}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="lg:col-span-7">
                    {selectedTicketId ? (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-white">การสนทนา Ticket #{selectedTicketId}</h3>
                          <select
                            onChange={async (e) => {
                              await apiFetch(`/api/admin/tickets/${selectedTicketId}/status`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: e.target.value }),
                              });
                              await loadAdminData();
                            }}
                            defaultValue="in_progress"
                            className="rounded-lg border border-white/15 bg-[#060913] px-3 py-1 text-xs text-white"
                          >
                            <option value="open">open</option>
                            <option value="in_progress">in_progress</option>
                            <option value="resolved">resolved</option>
                            <option value="closed">closed</option>
                          </select>
                        </div>

                        <div className="space-y-2.5 max-h-72 overflow-y-auto">
                          {ticketReplies.map((r) => (
                            <div
                              key={r.id}
                              className={`p-3 rounded-xl text-sm border ${
                                r.is_staff ? 'border-indigo-500/30 bg-indigo-500/10' : 'border-white/10 bg-[#060913]'
                              }`}
                            >
                              <div className="text-xs text-slate-400 mb-1">{r.full_name}</div>
                              <p className="text-slate-200">{r.message}</p>
                            </div>
                          ))}
                        </div>

                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!staffReply.trim()) return;
                            await apiFetch(`/api/customer/tickets/${selectedTicketId}/reply`, {
                              method: 'POST',
                              body: JSON.stringify({ message: staffReply }),
                            });
                            setStaffReply('');
                            const res = await apiFetch<{ replies: TicketReply[] }>(
                              `/api/customer/tickets/${selectedTicketId}`
                            );
                            setTicketReplies(res.replies);
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            value={staffReply}
                            onChange={(e) => setStaffReply(e.target.value)}
                            placeholder="ตอบกลับลูกค้า..."
                            className="flex-1 rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                          >
                            ส่งคำตอบ
                          </button>
                        </form>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-8 text-center text-sm text-slate-400">
                        เลือก Ticket ทางซ้ายเพื่อดูรายละเอียดและตอบกลับ
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SETTINGS & ACTIVITY LOGS */}
              {tab === 'settings' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-6">
                    <h2 className="text-base font-semibold text-white mb-4">ตั้งค่าระบบเว็บไซต์</h2>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await apiFetch('/api/admin/settings', {
                          method: 'PATCH',
                          body: JSON.stringify(settings),
                        });
                        setBanner({ type: 'success', text: 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว' });
                        onPlansChanged();
                      }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                    >
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">ชื่อเว็บไซต์</label>
                        <input
                          type="text"
                          value={settings.site_name || ''}
                          onChange={(e) => setSettings({ ...settings, site_name: e.target.value })}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">อีเมลฝ่ายสนับสนุน</label>
                        <input
                          type="text"
                          value={settings.support_email || ''}
                          onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">LINE Official</label>
                        <input
                          type="text"
                          value={settings.support_line || ''}
                          onChange={(e) => setSettings({ ...settings, support_line: e.target.value })}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">ข้อความ Data Center</label>
                        <input
                          type="text"
                          value={settings.datacenter_notice || ''}
                          onChange={(e) => setSettings({ ...settings, datacenter_notice: e.target.value })}
                          className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2 text-sm text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          บันทึกการตั้งค่า
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/10 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-blue-400" />
                      <h2 className="text-base font-semibold text-white">Admin & Security Activity Logs</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-400 bg-[#080D1A]">
                            <th className="py-3 px-5">เวลา</th>
                            <th className="py-3 px-4">ผู้ดำเนินการ</th>
                            <th className="py-3 px-4">Action</th>
                            <th className="py-3 px-4">Target</th>
                            <th className="py-3 px-5">IP Address</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {logs.map((l) => (
                            <tr key={l.id}>
                              <td className="py-2.5 px-5 font-mono-num text-slate-400">
                                {new Date(l.created_at).toLocaleString('th-TH')}
                              </td>
                              <td className="py-2.5 px-4 text-white">
                                {l.actor_email || 'System'} ({l.actor_role})
                              </td>
                              <td className="py-2.5 px-4 font-mono text-blue-300">{l.action}</td>
                              <td className="py-2.5 px-4 font-mono text-slate-300">
                                {l.target_type} {l.target_id ? `#${l.target_id}` : ''}
                              </td>
                              <td className="py-2.5 px-5 font-mono-num text-slate-400">{l.ip_address || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
