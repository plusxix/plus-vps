export interface UserProfile {
  id: number;
  role: 'user' | 'admin';
  full_name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  status: 'active' | 'suspended';
  email_verified: boolean;
  created_at?: string;
}

export interface Plan {
  id: number;
  slug: string;
  name: string;
  target_audience: string;
  description: string;
  cpu_cores: number;
  ram_gb: number;
  storage_gb: number;
  storage_type: 'NVMe' | 'SSD';
  bandwidth_tb: number;
  ipv4_count: number;
  ddos_protection_gbps: number;
  supported_os: string[];
  monthly_price: number;
  yearly_price: number;
  is_customizable: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ProxmoxStatus {
  connected: boolean;
  host: string | null;
  node: string | null;
  tokenConfigured: boolean;
  message: string;
}

export interface IntegrationsStatus {
  gatewayConnected: boolean;
  provider: string | null;
  promptpayConnected: boolean;
  smtpConnected: boolean;
  message: string;
}

export interface SystemHealth {
  ok: boolean;
  dbDriver: 'mysql' | 'sqlite';
  proxmox: ProxmoxStatus;
  integrations: IntegrationsStatus;
  adminExists: boolean;
  envPasscodeConfigured: boolean;
  settings: Record<string, string>;
}

export interface VpsInstance {
  id: number;
  user_id: number;
  order_id: number;
  plan_id: number;
  plan_name?: string;
  plan_supported_os?: string;
  server_id: number | null;
  server_name?: string | null;
  datacenter?: string | null;
  location_code?: string | null;
  proxmox_vmid: number | null;
  hostname: string;
  ip_address: string | null;
  os_template: string;
  cpu_cores: number;
  ram_gb: number;
  storage_gb: number;
  bandwidth_tb: number;
  status: 'pending_provisioning' | 'running' | 'stopped' | 'suspended' | 'terminated';
  billing_cycle: 'monthly' | 'yearly';
  expires_at: string;
  created_at: string;
  owner_name?: string;
  owner_email?: string;
}

export interface OrderRecord {
  id: number;
  order_number: string;
  user_id: number;
  plan_id: number;
  plan_name?: string;
  customer_name?: string;
  customer_email?: string;
  billing_cycle: 'monthly' | 'yearly';
  os_template: string;
  hostname: string;
  custom_cpu_cores?: number | null;
  custom_ram_gb?: number | null;
  custom_storage_gb?: number | null;
  amount: number;
  status: 'pending_payment' | 'paid' | 'pending_provisioning' | 'active' | 'cancelled' | 'refunded';
  notes?: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: number;
  payment_ref: string;
  user_id: number;
  customer_email?: string;
  order_id: number | null;
  payment_type: 'order_checkout' | 'wallet_topup' | 'refund';
  method: string;
  amount: number;
  status: string;
  created_at: string;
}

export interface WalletTransaction {
  id: number;
  wallet_id: number;
  user_id: number;
  customer_name?: string;
  customer_email?: string;
  tx_type: 'topup_request' | 'topup_credit' | 'order_debit' | 'refund_credit' | 'admin_adjustment';
  amount: number;
  balance_after: number;
  status: 'pending' | 'completed' | 'rejected';
  reference_code: string | null;
  description: string;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  ticket_number: string;
  user_id: number;
  customer_name?: string;
  customer_email?: string;
  vps_id: number | null;
  vps_hostname?: string | null;
  subject: string;
  category: 'technical' | 'billing' | 'provisioning' | 'general';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  created_at: string;
  updated_at: string;
}

export interface TicketReply {
  id: number;
  ticket_id: number;
  user_id: number;
  full_name: string;
  author_role: string;
  message: string;
  is_staff: number;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
  is_read: number;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  actor_user_id: number | null;
  actor_role: string;
  actor_email?: string | null;
  actor_name?: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  ip_address: string | null;
  details: string | null;
  created_at: string;
}
