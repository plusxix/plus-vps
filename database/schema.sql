-- PLUS VPS — Production MySQL 8.0+ Relational Database Schema
-- Charset: utf8mb4 for full Thai & Unicode support

CREATE DATABASE IF NOT EXISTS plus_vps CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE plus_vps;

SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(32) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id INT UNSIGNED NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  phone VARCHAR(32) NULL,
  company VARCHAR(120) NULL,
  password_hash VARCHAR(255) NOT NULL,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role_id),
  INDEX idx_users_status (status),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id) ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_type ENUM('email_verify', 'password_reset') NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auth_tokens_hash (token_hash),
  INDEX idx_auth_tokens_user (user_id, token_type),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS plans (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  target_audience VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  cpu_cores INT UNSIGNED NOT NULL,
  ram_gb INT UNSIGNED NOT NULL,
  storage_gb INT UNSIGNED NOT NULL,
  storage_type ENUM('NVMe', 'SSD') NOT NULL DEFAULT 'NVMe',
  bandwidth_tb DECIMAL(6,2) NOT NULL DEFAULT 5.00,
  ipv4_count INT UNSIGNED NOT NULL DEFAULT 1,
  ddos_protection_gbps INT UNSIGNED NOT NULL DEFAULT 100,
  supported_os JSON NOT NULL,
  monthly_price DECIMAL(10,2) NOT NULL,
  yearly_price DECIMAL(10,2) NOT NULL,
  is_customizable TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_plans_active_sort (is_active, sort_order)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS servers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  datacenter VARCHAR(120) NOT NULL,
  location_code VARCHAR(16) NOT NULL,
  proxmox_node VARCHAR(64) NOT NULL,
  api_endpoint VARCHAR(255) NULL,
  total_cpu_cores INT UNSIGNED NOT NULL,
  total_ram_gb INT UNSIGNED NOT NULL,
  total_storage_gb INT UNSIGNED NOT NULL,
  network_uplink_gbps INT UNSIGNED NOT NULL DEFAULT 10,
  status ENUM('connected', 'not_connected', 'maintenance') NOT NULL DEFAULT 'not_connected',
  last_checked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_servers_location (location_code, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wallets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  balance DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  currency CHAR(3) NOT NULL DEFAULT 'THB',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wallets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(32) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  plan_id BIGINT UNSIGNED NOT NULL,
  billing_cycle ENUM('monthly', 'yearly') NOT NULL,
  os_template VARCHAR(100) NOT NULL,
  hostname VARCHAR(120) NOT NULL,
  custom_cpu_cores INT UNSIGNED NULL,
  custom_ram_gb INT UNSIGNED NULL,
  custom_storage_gb INT UNSIGNED NULL,
  amount DECIMAL(10,2) NOT NULL,
  status ENUM('pending_payment', 'paid', 'pending_provisioning', 'active', 'cancelled', 'refunded') NOT NULL DEFAULT 'pending_payment',
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_orders_user (user_id, created_at),
  INDEX idx_orders_status (status),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_orders_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_ref VARCHAR(64) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  payment_type ENUM('order_checkout', 'wallet_topup', 'refund') NOT NULL,
  method ENUM('wallet', 'promptpay_qr', 'gateway', 'bank_transfer_manual', 'admin_refund') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  status ENUM('pending', 'completed', 'failed', 'refunded', 'not_connected') NOT NULL DEFAULT 'pending',
  gateway_payload JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_payments_user (user_id, created_at),
  INDEX idx_payments_order (order_id),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  wallet_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  tx_type ENUM('topup_request', 'topup_credit', 'order_debit', 'refund_credit', 'admin_adjustment') NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  balance_after DECIMAL(12,2) NOT NULL,
  status ENUM('pending', 'completed', 'rejected') NOT NULL DEFAULT 'completed',
  reference_code VARCHAR(64) NULL,
  description VARCHAR(255) NOT NULL,
  approved_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wtx_wallet (wallet_id, created_at),
  INDEX idx_wtx_user (user_id, status),
  CONSTRAINT fk_wtx_wallet FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
  CONSTRAINT fk_wtx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_wtx_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vps_instances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  plan_id BIGINT UNSIGNED NOT NULL,
  server_id BIGINT UNSIGNED NULL,
  proxmox_vmid INT UNSIGNED NULL,
  hostname VARCHAR(120) NOT NULL,
  ip_address VARCHAR(45) NULL,
  os_template VARCHAR(100) NOT NULL,
  cpu_cores INT UNSIGNED NOT NULL,
  ram_gb INT UNSIGNED NOT NULL,
  storage_gb INT UNSIGNED NOT NULL,
  bandwidth_tb DECIMAL(6,2) NOT NULL,
  status ENUM('pending_provisioning', 'running', 'stopped', 'suspended', 'terminated') NOT NULL DEFAULT 'pending_provisioning',
  billing_cycle ENUM('monthly', 'yearly') NOT NULL,
  expires_at DATETIME NOT NULL,
  last_synced_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vps_user (user_id, status),
  INDEX idx_vps_server_vmid (server_id, proxmox_vmid),
  INDEX idx_vps_expires (expires_at),
  CONSTRAINT fk_vps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_vps_order FOREIGN KEY (order_id) REFERENCES orders(id) ON RESTRICT,
  CONSTRAINT fk_vps_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON RESTRICT,
  CONSTRAINT fk_vps_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS support_tickets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(32) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  vps_id BIGINT UNSIGNED NULL,
  subject VARCHAR(180) NOT NULL,
  category ENUM('technical', 'billing', 'provisioning', 'general') NOT NULL DEFAULT 'general',
  priority ENUM('low', 'normal', 'high', 'urgent') NOT NULL DEFAULT 'normal',
  status ENUM('open', 'in_progress', 'resolved', 'closed') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tickets_user (user_id, status),
  CONSTRAINT fk_tickets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tickets_vps FOREIGN KEY (vps_id) REFERENCES vps_instances(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ticket_replies (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  message TEXT NOT NULL,
  is_staff TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ticket_replies_ticket (ticket_id, created_at),
  CONSTRAINT fk_replies_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_replies_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  level ENUM('info', 'success', 'warning', 'error') NOT NULL DEFAULT 'info',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user (user_id, is_read, created_at),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(100) NOT NULL,
  target_type VARCHAR(64) NOT NULL,
  target_id VARCHAR(64) NULL,
  ip_address VARCHAR(64) NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_actor (actor_user_id, created_at),
  INDEX idx_activity_target (target_type, target_id),
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

INSERT IGNORE INTO roles (id, name, description) VALUES
  (1, 'user', 'Standard VPS Customer'),
  (2, 'admin', 'Platform Administrator');

INSERT IGNORE INTO plans (id, slug, name, target_audience, description, cpu_cores, ram_gb, storage_gb, storage_type, bandwidth_tb, ipv4_count, ddos_protection_gbps, supported_os, monthly_price, yearly_price, is_customizable, is_active, sort_order) VALUES
  (1, 'starter-nvme', 'Starter Cloud NVMe', 'สำหรับเว็บไซต์เริ่มต้นและ Bot', 'เหมาะสำหรับเว็บองค์กร WordPress, API ขนาดเล็ก และสภาพแวดล้อมทดสอบ', 2, 4, 50, 'NVMe', 4.00, 1, 100, '["Ubuntu 24.04 LTS","Ubuntu 22.04 LTS","Debian 12","Rocky Linux 9","Windows Server 2022"]', 290.00, 2780.00, 0, 1, 1),
  (2, 'pro-compute', 'Pro Compute NVMe', 'สำหรับระบบ Production และ SaaS', 'ประสิทธิภาพสูงด้วย NVMe Gen4 RAID-10 พร้อมแบนด์วิดท์ Unmetered Fair-Use', 4, 8, 120, 'NVMe', 8.00, 1, 200, '["Ubuntu 24.04 LTS","Ubuntu 22.04 LTS","Debian 12","AlmaLinux 9","Rocky Linux 9","Windows Server 2022"]', 590.00, 5660.00, 0, 1, 2),
  (3, 'business-scale', 'Business Scale Cluster', 'สำหรับฐานข้อมูลและงานรองรับทราฟฟิกสูง', 'ทรัพยากร Dedicated vCPU พร้อม Snapshot และระบบป้องกัน DDoS ระดับองค์กร', 8, 16, 250, 'NVMe', 15.00, 1, 400, '["Ubuntu 24.04 LTS","Debian 12","AlmaLinux 9","Rocky Linux 9","Windows Server 2022"]', 1190.00, 11420.00, 0, 1, 3),
  (4, 'enterprise-custom', 'Enterprise Custom VPS', 'ปรับแต่งสเปคได้ตามต้องการ', 'กำหนดจำนวน CPU Cores, RAM และพื้นที่ NVMe ได้อย่างอิสระสำหรับสถาปัตยกรรมเฉพาะทาง', 12, 32, 500, 'NVMe', 25.00, 2, 800, '["Ubuntu 24.04 LTS","Debian 12","AlmaLinux 9","Rocky Linux 9","Windows Server 2022"]', 2290.00, 21980.00, 1, 1, 4);

INSERT IGNORE INTO servers (id, name, datacenter, location_code, proxmox_node, api_endpoint, total_cpu_cores, total_ram_gb, total_storage_gb, network_uplink_gbps, status) VALUES
  (1, 'BKK-Node-01', 'CSLoxinfo Tier-III Bangkok', 'BKK', 'pve-bkk-01', NULL, 128, 512, 16000, 10, 'not_connected'),
  (2, 'SGP-Node-01', 'Equinix SG3 Singapore', 'SGP', 'pve-sgp-01', NULL, 128, 512, 16000, 10, 'not_connected');

INSERT IGNORE INTO site_settings (setting_key, setting_value) VALUES
  ('site_name', 'PLUS VPS'),
  ('support_email', 'support@plusvps.co.th'),
  ('support_line', '@plusvps'),
  ('currency', 'THB'),
  ('maintenance_mode', 'false'),
  ('datacenter_notice', 'Bangkok Tier-III & Singapore Equinix SG3');
