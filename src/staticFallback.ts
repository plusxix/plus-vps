import { calculateOrderPrice, computeExpirationDate, isValidHostname, type BillingCycle } from './utils/pricing';
import type {
  ActivityLog,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  Plan,
  SupportTicket,
  TicketReply,
  UserProfile,
  VpsInstance,
  WalletTransaction,
} from './types';

const STORAGE_KEY = 'plus_vps_github_pages_store_v1';

interface StoredUser extends UserProfile {
  password: string;
  wallet_balance: number;
}

interface StaticDbState {
  users: StoredUser[];
  plans: Plan[];
  vps: VpsInstance[];
  orders: OrderRecord[];
  payments: PaymentRecord[];
  walletTx: WalletTransaction[];
  tickets: SupportTicket[];
  ticketReplies: TicketReply[];
  notifications: NotificationItem[];
  logs: ActivityLog[];
  settings: Record<string, string>;
}

const DEFAULT_PLANS: Plan[] = [
  {
    id: 1,
    slug: 'starter-nvme',
    name: 'Starter Cloud NVMe',
    target_audience: 'สำหรับเว็บไซต์เริ่มต้นและ Bot',
    description: 'เหมาะสำหรับเว็บองค์กร WordPress, API ขนาดเล็ก และสภาพแวดล้อมทดสอบ',
    cpu_cores: 2,
    ram_gb: 4,
    storage_gb: 50,
    storage_type: 'NVMe',
    bandwidth_tb: 4,
    ipv4_count: 1,
    ddos_protection_gbps: 100,
    supported_os: ['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'Rocky Linux 9', 'Windows Server 2022'],
    monthly_price: 290,
    yearly_price: 2780,
    is_customizable: false,
    is_active: true,
    sort_order: 1,
  },
  {
    id: 2,
    slug: 'pro-compute',
    name: 'Pro Compute NVMe',
    target_audience: 'สำหรับระบบ Production และ SaaS',
    description: 'ประสิทธิภาพสูงด้วย NVMe Gen4 RAID-10 พร้อมแบนด์วิดท์ความเร็วสูง 10 Gbps',
    cpu_cores: 4,
    ram_gb: 8,
    storage_gb: 120,
    storage_type: 'NVMe',
    bandwidth_tb: 8,
    ipv4_count: 1,
    ddos_protection_gbps: 200,
    supported_os: ['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022'],
    monthly_price: 590,
    yearly_price: 5660,
    is_customizable: false,
    is_active: true,
    sort_order: 2,
  },
  {
    id: 3,
    slug: 'business-scale',
    name: 'Business Scale Cluster',
    target_audience: 'สำหรับฐานข้อมูลและงานรองรับทราฟฟิกสูง',
    description: 'ทรัพยากร Dedicated vCPU พร้อม Snapshot และระบบป้องกัน DDoS ระดับองค์กร',
    cpu_cores: 8,
    ram_gb: 16,
    storage_gb: 250,
    storage_type: 'NVMe',
    bandwidth_tb: 15,
    ipv4_count: 1,
    ddos_protection_gbps: 400,
    supported_os: ['Ubuntu 24.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022'],
    monthly_price: 1190,
    yearly_price: 11420,
    is_customizable: false,
    is_active: true,
    sort_order: 3,
  },
  {
    id: 4,
    slug: 'enterprise-custom',
    name: 'Enterprise Custom VPS',
    target_audience: 'ปรับแต่งสเปคได้ตามต้องการ',
    description: 'กำหนดจำนวน CPU Cores, RAM และพื้นที่ NVMe ได้อย่างอิสระสำหรับสถาปัตยกรรมเฉพาะทาง',
    cpu_cores: 12,
    ram_gb: 32,
    storage_gb: 500,
    storage_type: 'NVMe',
    bandwidth_tb: 25,
    ipv4_count: 2,
    ddos_protection_gbps: 800,
    supported_os: ['Ubuntu 24.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022'],
    monthly_price: 2290,
    yearly_price: 21980,
    is_customizable: true,
    is_active: true,
    sort_order: 4,
  },
];

function getInitialState(): StaticDbState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StaticDbState;
  } catch {
    // ignore storage errors
  }
  const initial: StaticDbState = {
    users: [],
    plans: DEFAULT_PLANS,
    vps: [],
    orders: [],
    payments: [],
    walletTx: [],
    tickets: [],
    ticketReplies: [],
    notifications: [],
    logs: [],
    settings: {
      site_name: 'PLUS VPS',
      support_email: 'support@plusvps.co.th',
      support_line: '@plusvps',
      currency: 'THB',
      maintenance_mode: 'false',
      datacenter_notice: 'Bangkok Tier-III & Singapore Equinix SG3',
    },
  };
  saveState(initial);
  return initial;
}

function saveState(state: StaticDbState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

const STATIC_PROXMOX = {
  connected: false,
  host: null,
  node: null,
  tokenConfigured: false,
  message: 'โหมด Static GitHub Pages (github.io) — ยังไม่ได้เชื่อมต่อ Backend / Proxmox VE API จริง',
};

const STATIC_INTEGRATIONS = {
  gatewayConnected: false,
  provider: null,
  promptpayConnected: false,
  smtpConnected: false,
  message: 'โหมด Static GitHub Pages — ยังไม่ได้เชื่อมต่อ Payment Gateway, PromptPay QR และ SMTP',
};

function makeStaticError(message: string, status = 400, code?: string) {
  return { __staticError: true, message, status, code };
}

export async function handleStaticApiRequest(
  url: string,
  options: RequestInit,
  token: string | null
): Promise<unknown> {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {};
  const state = getInitialState();

  const currentUserId = token?.startsWith('static-') ? Number(token.replace('static-', '')) : null;
  const currentUser = currentUserId ? state.users.find((u) => u.id === currentUserId) || null : null;

  const requireUser = () => {
    if (!currentUser) throw makeStaticError('กรุณาเข้าสู่ระบบก่อนดำเนินการ', 401);
    if (currentUser.status === 'suspended') throw makeStaticError('บัญชีถูกระงับการใช้งาน', 403);
    return currentUser;
  };

  const requireAdminUser = () => {
    const u = requireUser();
    if (u.role !== 'admin') throw makeStaticError('เฉพาะผู้ดูแลระบบเท่านั้น', 403);
    return u;
  };

  if (url === '/api/health') {
    return {
      ok: true,
      dbDriver: 'sqlite',
      proxmox: STATIC_PROXMOX,
      integrations: STATIC_INTEGRATIONS,
      adminExists: state.users.some((u) => u.role === 'admin'),
      envPasscodeConfigured: false,
      settings: state.settings,
    };
  }

  if (url === '/api/plans') {
    return { plans: state.plans.filter((p) => p.is_active) };
  }

  if (url === '/api/servers/public') {
    return {
      servers: [
        { id: 1, name: 'BKK-Node-01', datacenter: 'CSLoxinfo Tier-III Bangkok', location_code: 'BKK', network_uplink_gbps: 10, status: 'not_connected' },
        { id: 2, name: 'SGP-Node-01', datacenter: 'Equinix SG3 Singapore', location_code: 'SGP', network_uplink_gbps: 10, status: 'not_connected' },
      ],
      proxmox: STATIC_PROXMOX,
    };
  }

  if (url === '/api/auth/bootstrap-admin' && method === 'POST') {
    if (state.users.some((u) => u.role === 'admin')) {
      throw makeStaticError('ระบบมีบัญชี Admin อยู่แล้ว', 409);
    }
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    const password = String(body.password || '');
    if (!fullName || !email.includes('@') || password.length < 8) {
      throw makeStaticError('กรุณากรอกข้อมูลให้ครบถ้วน (รหัสผ่านอย่างน้อย 8 ตัวอักษร)', 400);
    }
    const id = (state.users.at(-1)?.id ?? 0) + 1;
    const newUser: StoredUser = {
      id,
      role: 'admin',
      full_name: fullName,
      email,
      password,
      status: 'active',
      email_verified: true,
      wallet_balance: 0,
      created_at: new Date().toISOString(),
    };
    state.users.push(newUser);
    saveState(state);
    return { token: `static-${id}`, user: newUser };
  }

  if (url === '/api/auth/register' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.fullName || '').trim();
    const password = String(body.password || '');
    if (!fullName || !email.includes('@') || password.length < 8) {
      throw makeStaticError('กรุณากรอกข้อมูลให้ครบถ้วน (รหัสผ่านอย่างน้อย 8 ตัวอักษร)', 400);
    }
    if (state.users.some((u) => u.email === email)) {
      throw makeStaticError('อีเมลนี้ถูกลงทะเบียนไว้แล้ว', 409);
    }
    const id = (state.users.at(-1)?.id ?? 0) + 1;
    const newUser: StoredUser = {
      id,
      role: 'user',
      full_name: fullName,
      email,
      phone: body.phone ? String(body.phone) : null,
      company: body.company ? String(body.company) : null,
      password,
      status: 'active',
      email_verified: false,
      wallet_balance: 0,
      created_at: new Date().toISOString(),
    };
    state.users.push(newUser);
    state.notifications.unshift({
      id: Date.now(),
      user_id: id,
      title: 'ยินดีต้อนรับสู่ PLUS VPS',
      message: 'บัญชีของคุณถูกสร้างในโหมด GitHub Pages Preview เรียบร้อยแล้ว',
      level: 'info',
      is_read: 0,
      created_at: new Date().toISOString(),
    });
    saveState(state);
    return {
      token: `static-${id}`,
      user: newUser,
      emailVerification: {
        smtpConnected: false,
        message: 'โหมด Static GitHub Pages — ยังไม่ได้เชื่อมต่อ SMTP Server',
        sessionVerifyToken: `VERIFY-${id}-STATIC`,
      },
    };
  }

  if (url === '/api/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const found = state.users.find((u) => u.email === email && u.password === password);
    if (!found) throw makeStaticError('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401);
    return { token: `static-${found.id}`, user: found };
  }

  if (url === '/api/auth/me') {
    const u = requireUser();
    return {
      user: u,
      wallet: { balance: u.wallet_balance, currency: 'THB' },
      unreadNotifications: state.notifications.filter((n) => n.user_id === u.id && !n.is_read).length,
    };
  }

  if (url === '/api/customer/overview') {
    const u = requireUser();
    return {
      wallet: { balance: u.wallet_balance, currency: 'THB' },
      proxmox: STATIC_PROXMOX,
      integrations: STATIC_INTEGRATIONS,
    };
  }

  if (url === '/api/customer/vps') {
    const u = requireUser();
    return { vps: state.vps.filter((v) => v.user_id === u.id), proxmox: STATIC_PROXMOX };
  }

  if (url.match(/^\/api\/customer\/vps\/\d+\/action$/) && method === 'POST') {
    requireUser();
    throw makeStaticError(
      'ยังไม่ได้เชื่อมต่อ Proxmox VE API — โหมด Static GitHub Pages ไม่อนุญาตให้จำลองคำสั่ง Start/Stop/Restart/Reinstall',
      503,
      'PROXMOX_NOT_CONNECTED'
    );
  }

  if (url === '/api/customer/orders' && method === 'GET') {
    const u = requireUser();
    return {
      orders: state.orders.filter((o) => o.user_id === u.id),
      payments: state.payments.filter((p) => p.user_id === u.id),
    };
  }

  if (url === '/api/customer/orders' && method === 'POST') {
    const u = requireUser();
    const plan = state.plans.find((p) => p.id === Number(body.planId) && p.is_active);
    if (!plan) throw makeStaticError('ไม่พบแพ็กเกจ', 404);
    const hostname = String(body.hostname || '').trim().toLowerCase();
    if (!isValidHostname(hostname)) throw makeStaticError('Hostname ไม่ถูกต้อง', 400);
    const cycle: BillingCycle = body.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const pricing = calculateOrderPrice(plan, cycle, body.customSpecs as Record<string, number> | undefined);
    if (u.wallet_balance < pricing.totalAmount) {
      throw makeStaticError('ยอดเงินใน Wallet ไม่เพียงพอ กรุณาเติมเงินก่อนสั่งซื้อ', 400);
    }

    u.wallet_balance = Number((u.wallet_balance - pricing.totalAmount).toFixed(2));
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;
    const orderId = (state.orders.at(-1)?.id ?? 0) + 1;
    const vpsId = (state.vps.at(-1)?.id ?? 0) + 1;

    state.orders.unshift({
      id: orderId,
      order_number: orderNumber,
      user_id: u.id,
      plan_id: plan.id,
      plan_name: plan.name,
      customer_email: u.email,
      billing_cycle: cycle,
      os_template: String(body.osTemplate || 'Ubuntu 24.04 LTS'),
      hostname,
      amount: pricing.totalAmount,
      status: 'pending_provisioning',
      created_at: new Date().toISOString(),
    });
    state.payments.unshift({
      id: Date.now(),
      payment_ref: `PAY-${Date.now().toString().slice(-6)}`,
      user_id: u.id,
      order_id: orderId,
      payment_type: 'order_checkout',
      method: 'wallet',
      amount: pricing.totalAmount,
      status: 'completed',
      created_at: new Date().toISOString(),
    });
    state.walletTx.unshift({
      id: Date.now(),
      wallet_id: u.id,
      user_id: u.id,
      customer_email: u.email,
      tx_type: 'order_debit',
      amount: -pricing.totalAmount,
      balance_after: u.wallet_balance,
      status: 'completed',
      reference_code: orderNumber,
      description: `ชำระค่าบริการ VPS (${plan.name})`,
      created_at: new Date().toISOString(),
    });
    state.vps.unshift({
      id: vpsId,
      user_id: u.id,
      order_id: orderId,
      plan_id: plan.id,
      plan_name: plan.name,
      server_id: 1,
      proxmox_vmid: null,
      hostname,
      ip_address: null,
      os_template: String(body.osTemplate || 'Ubuntu 24.04 LTS'),
      cpu_cores: pricing.cpuCores,
      ram_gb: pricing.ramGb,
      storage_gb: pricing.storageGb,
      bandwidth_tb: plan.bandwidth_tb,
      status: 'pending_provisioning',
      billing_cycle: cycle,
      expires_at: computeExpirationDate(cycle).toISOString(),
      created_at: new Date().toISOString(),
      owner_email: u.email,
    });
    saveState(state);
    return {
      ok: true,
      orderNumber,
      orderId,
      vpsId,
      newBalance: u.wallet_balance,
      message: 'สั่งซื้อสำเร็จ (โหมด GitHub Pages — สถานะรอเชื่อมต่อ Proxmox VE API)',
    };
  }

  if (url === '/api/customer/wallet' && method === 'GET') {
    const u = requireUser();
    return {
      wallet: { balance: u.wallet_balance, currency: 'THB' },
      transactions: state.walletTx.filter((t) => t.user_id === u.id),
      integrations: STATIC_INTEGRATIONS,
    };
  }

  if (url === '/api/customer/wallet/topup' && method === 'POST') {
    const u = requireUser();
    const numAmount = Number(body.amount);
    const chosenMethod = String(body.method || 'bank_transfer_manual');
    if (chosenMethod === 'gateway' || chosenMethod === 'promptpay_qr') {
      throw makeStaticError('ยังไม่ได้เชื่อมต่อ Payment Gateway / PromptPay QR', 503, 'PAYMENT_GATEWAY_NOT_CONNECTED');
    }
    const txId = Date.now();
    state.walletTx.unshift({
      id: txId,
      wallet_id: u.id,
      user_id: u.id,
      customer_email: u.email,
      tx_type: 'topup_request',
      amount: numAmount,
      balance_after: u.wallet_balance,
      status: 'pending',
      reference_code: String(body.referenceCode || `TOPUP-${txId.toString().slice(-6)}`),
      description: `คำขอเติมเงิน ฿${numAmount.toLocaleString()} (รอผู้ดูแลอนุมัติ)`,
      created_at: new Date().toISOString(),
    });
    saveState(state);
    return { ok: true, message: 'ส่งคำขอเติมเงินสำเร็จ (รอผู้ดูแลอนุมัติ)' };
  }

  if (url === '/api/customer/tickets' && method === 'GET') {
    const u = requireUser();
    return { tickets: state.tickets.filter((t) => t.user_id === u.id) };
  }

  if (url === '/api/customer/tickets' && method === 'POST') {
    const u = requireUser();
    const id = Date.now();
    const ticketNumber = `TKT-${id.toString().slice(-6)}`;
    state.tickets.unshift({
      id,
      ticket_number: ticketNumber,
      user_id: u.id,
      customer_email: u.email,
      vps_id: body.vpsId ? Number(body.vpsId) : null,
      subject: String(body.subject || ''),
      category: (body.category as SupportTicket['category']) || 'general',
      priority: (body.priority as SupportTicket['priority']) || 'normal',
      status: 'open',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    state.ticketReplies.push({
      id: id + 1,
      ticket_id: id,
      user_id: u.id,
      full_name: u.full_name,
      author_role: u.role,
      message: String(body.message || ''),
      is_staff: 0,
      created_at: new Date().toISOString(),
    });
    saveState(state);
    return { ok: true, ticketId: id, ticketNumber, message: 'เปิด Ticket แจ้งปัญหาเรียบร้อยแล้ว' };
  }

  if (url.match(/^\/api\/customer\/tickets\/\d+$/) && method === 'GET') {
    requireUser();
    const tid = Number(url.split('/').pop());
    return {
      ticket: state.tickets.find((t) => t.id === tid),
      replies: state.ticketReplies.filter((r) => r.ticket_id === tid),
    };
  }

  if (url.match(/^\/api\/customer\/tickets\/\d+\/reply$/) && method === 'POST') {
    const u = requireUser();
    const tid = Number(url.split('/')[4]);
    state.ticketReplies.push({
      id: Date.now(),
      ticket_id: tid,
      user_id: u.id,
      full_name: u.full_name,
      author_role: u.role,
      message: String(body.message || ''),
      is_staff: u.role === 'admin' ? 1 : 0,
      created_at: new Date().toISOString(),
    });
    saveState(state);
    return { ok: true };
  }

  if (url === '/api/customer/notifications') {
    const u = requireUser();
    return { notifications: state.notifications.filter((n) => n.user_id === u.id) };
  }

  if (url.startsWith('/api/customer/notifications/') && method === 'POST') {
    const u = requireUser();
    for (const n of state.notifications) {
      if (n.user_id === u.id) n.is_read = 1;
    }
    saveState(state);
    return { ok: true };
  }

  // Admin endpoints in static mode
  if (url === '/api/admin/overview') {
    requireAdminUser();
    return {
      totalUsers: state.users.length,
      totalVps: state.vps.length,
      onlineVps: state.vps.filter((v) => v.status === 'running').length,
      offlineVps: state.vps.filter((v) => v.status !== 'running').length,
      totalRevenue: state.payments.filter((p) => p.payment_type === 'order_checkout').reduce((s, p) => s + p.amount, 0),
      pendingTopups: state.walletTx.filter((t) => t.tx_type === 'topup_request' && t.status === 'pending').length,
      openTickets: state.tickets.filter((t) => t.status === 'open').length,
      dbDriver: 'static-browser',
      proxmox: STATIC_PROXMOX,
      integrations: STATIC_INTEGRATIONS,
    };
  }

  if (url === '/api/admin/users') {
    requireAdminUser();
    return {
      users: state.users.map((u) => ({
        ...u,
        vps_count: state.vps.filter((v) => v.user_id === u.id).length,
      })),
    };
  }

  if (url === '/api/admin/plans' && method === 'GET') {
    requireAdminUser();
    return { plans: state.plans };
  }

  if (url === '/api/admin/plans' && method === 'POST') {
    requireAdminUser();
    const id = (state.plans.at(-1)?.id ?? 0) + 1;
    state.plans.push({
      id,
      slug: `plan-${id}`,
      name: String(body.name || 'Custom Plan'),
      target_audience: String(body.target_audience || 'สำหรับงาน Cloud'),
      description: String(body.description || 'Cloud VPS'),
      cpu_cores: Number(body.cpu_cores || 2),
      ram_gb: Number(body.ram_gb || 4),
      storage_gb: Number(body.storage_gb || 50),
      storage_type: 'NVMe',
      bandwidth_tb: Number(body.bandwidth_tb || 5),
      ipv4_count: Number(body.ipv4_count || 1),
      ddos_protection_gbps: Number(body.ddos_protection_gbps || 100),
      supported_os: ['Ubuntu 24.04 LTS', 'Debian 12', 'Rocky Linux 9'],
      monthly_price: Number(body.monthly_price || 290),
      yearly_price: Number(body.yearly_price || 2780),
      is_customizable: Boolean(body.is_customizable),
      is_active: body.is_active !== false,
      sort_order: id,
    });
    saveState(state);
    return { ok: true, id };
  }

  if (url === '/api/admin/vps') {
    requireAdminUser();
    return { vps: state.vps, proxmox: STATIC_PROXMOX };
  }

  if (url === '/api/admin/orders') {
    requireAdminUser();
    return { orders: state.orders, payments: state.payments };
  }

  if (url === '/api/admin/wallets') {
    requireAdminUser();
    return { transactions: state.walletTx, integrations: STATIC_INTEGRATIONS };
  }

  if (url.match(/^\/api\/admin\/wallets\/requests\/\d+\/approve$/) && method === 'POST') {
    requireAdminUser();
    const txId = Number(url.split('/')[5]);
    const tx = state.walletTx.find((t) => t.id === txId);
    if (!tx) throw makeStaticError('ไม่พบรายการ', 404);
    const targetUser = state.users.find((u) => u.id === tx.user_id);
    if (targetUser) {
      targetUser.wallet_balance += tx.amount;
      tx.status = 'completed';
      tx.tx_type = 'topup_credit';
      tx.balance_after = targetUser.wallet_balance;
    }
    saveState(state);
    return { ok: true, message: 'อนุมัติเติมเงินสำเร็จ' };
  }

  if (url === '/api/admin/tickets') {
    requireAdminUser();
    return { tickets: state.tickets };
  }

  if (url === '/api/admin/settings' && method === 'GET') {
    requireAdminUser();
    return { settings: state.settings };
  }

  if (url === '/api/admin/activity-logs') {
    requireAdminUser();
    return { logs: state.logs };
  }

  if (url === '/api/admin/proxmox/test' && method === 'POST') {
    requireAdminUser();
    throw makeStaticError(STATIC_PROXMOX.message, 503, 'PROXMOX_NOT_CONNECTED');
  }

  return { ok: true };
}
