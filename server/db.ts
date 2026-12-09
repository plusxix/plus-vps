import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';

export type DbDriver = 'mysql' | 'sqlite';

export interface DbClient {
  driver: DbDriver;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ insertId: number; affectedRows: number }>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
}

let activeDb: DbClient | null = null;
let mysqlPool: mysql.Pool | null = null;
let sqliteInstance: DatabaseSync | null = null;

function createSqliteClient(db: DatabaseSync): DbClient {
  const client: DbClient = {
    driver: 'sqlite',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      return stmt.all(...(params as never[])) as T[];
    },
    async queryOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as never[])) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ insertId: number; affectedRows: number }> {
      const stmt = db.prepare(sql);
      const res = stmt.run(...(params as never[]));
      return {
        insertId: Number(res.lastInsertRowid ?? 0),
        affectedRows: Number(res.changes ?? 0),
      };
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(client);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return client;
}

function createMysqlClient(pool: mysql.Pool): DbClient {
  const wrapConn = (conn: mysql.PoolConnection | mysql.Pool): DbClient => ({
    driver: 'mysql',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const [rows] = await conn.execute(sql, params as never[]);
      return rows as T[];
    },
    async queryOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const [rows] = await conn.execute(sql, params as never[]);
      const list = rows as T[];
      return list[0] ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ insertId: number; affectedRows: number }> {
      const [result] = await conn.execute(sql, params as never[]);
      const header = result as mysql.ResultSetHeader;
      return {
        insertId: Number(header.insertId ?? 0),
        affectedRows: Number(header.affectedRows ?? 0),
      };
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const connection = await pool.getConnection();
      await connection.beginTransaction();
      try {
        const result = await fn(wrapConn(connection));
        await connection.commit();
        return result;
      } catch (err) {
        await connection.rollback();
        throw err;
      } finally {
        connection.release();
      }
    },
  });

  return wrapConn(pool);
}

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  company TEXT,
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (role_id) REFERENCES roles(id)
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_id);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_type TEXT NOT NULL CHECK (token_type IN ('email_verify', 'password_reset')),
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_hash ON auth_tokens(token_hash);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  description TEXT NOT NULL,
  cpu_cores INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  storage_gb INTEGER NOT NULL,
  storage_type TEXT NOT NULL DEFAULT 'NVMe' CHECK (storage_type IN ('NVMe', 'SSD')),
  bandwidth_tb REAL NOT NULL DEFAULT 5.0,
  ipv4_count INTEGER NOT NULL DEFAULT 1,
  ddos_protection_gbps INTEGER NOT NULL DEFAULT 100,
  supported_os TEXT NOT NULL,
  monthly_price REAL NOT NULL,
  yearly_price REAL NOT NULL,
  is_customizable INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS servers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  datacenter TEXT NOT NULL,
  location_code TEXT NOT NULL,
  proxmox_node TEXT NOT NULL,
  api_endpoint TEXT,
  total_cpu_cores INTEGER NOT NULL,
  total_ram_gb INTEGER NOT NULL,
  total_storage_gb INTEGER NOT NULL,
  network_uplink_gbps INTEGER NOT NULL DEFAULT 10,
  status TEXT NOT NULL DEFAULT 'not_connected' CHECK (status IN ('connected', 'not_connected', 'maintenance')),
  last_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wallets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  balance REAL NOT NULL DEFAULT 0.0,
  currency TEXT NOT NULL DEFAULT 'THB',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
  os_template TEXT NOT NULL,
  hostname TEXT NOT NULL,
  custom_cpu_cores INTEGER,
  custom_ram_gb INTEGER,
  custom_storage_gb INTEGER,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'paid', 'pending_provisioning', 'active', 'cancelled', 'refunded')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_ref TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  order_id INTEGER,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('order_checkout', 'wallet_topup', 'refund')),
  method TEXT NOT NULL CHECK (method IN ('wallet', 'promptpay_qr', 'gateway', 'bank_transfer_manual', 'admin_refund')),
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'refunded', 'not_connected')),
  gateway_payload TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('topup_request', 'topup_credit', 'order_debit', 'refund_credit', 'admin_adjustment')),
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'rejected')),
  reference_code TEXT,
  description TEXT NOT NULL,
  approved_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS vps_instances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  order_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  server_id INTEGER,
  proxmox_vmid INTEGER,
  hostname TEXT NOT NULL,
  ip_address TEXT,
  os_template TEXT NOT NULL,
  cpu_cores INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  storage_gb INTEGER NOT NULL,
  bandwidth_tb REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_provisioning' CHECK (status IN ('pending_provisioning', 'running', 'stopped', 'suspended', 'terminated')),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly')),
  expires_at TEXT NOT NULL,
  last_synced_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT,
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE RESTRICT,
  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_vps_user ON vps_instances(user_id, status);

CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_number TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  vps_id INTEGER,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('technical', 'billing', 'provisioning', 'general')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (vps_id) REFERENCES vps_instances(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ticket_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  message TEXT NOT NULL,
  is_staff INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'success', 'warning', 'error')),
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  ip_address TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

async function seedInitialData(db: DbClient): Promise<void> {
  const existingRoles = await db.query<{ id: number }>('SELECT id FROM roles');
  if (existingRoles.length === 0) {
    await db.execute("INSERT INTO roles (id, name, description) VALUES (1, 'user', 'Standard VPS Customer')");
    await db.execute("INSERT INTO roles (id, name, description) VALUES (2, 'admin', 'Platform Administrator')");
  }

  const existingPlans = await db.query<{ id: number }>('SELECT id FROM plans');
  if (existingPlans.length === 0) {
    const defaultPlans = [
      [
        'starter-nvme',
        'Starter Cloud NVMe',
        'สำหรับเว็บไซต์เริ่มต้นและ Bot',
        'เหมาะสำหรับเว็บองค์กร WordPress, API ขนาดเล็ก และสภาพแวดล้อมทดสอบ',
        2, 4, 50, 'NVMe', 4.0, 1, 100,
        JSON.stringify(['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'Rocky Linux 9', 'Windows Server 2022']),
        290, 2780, 0, 1, 1,
      ],
      [
        'pro-compute',
        'Pro Compute NVMe',
        'สำหรับระบบ Production และ SaaS',
        'ประสิทธิภาพสูงด้วย NVMe Gen4 RAID-10 พร้อมแบนด์วิดท์ความเร็วสูง 10 Gbps',
        4, 8, 120, 'NVMe', 8.0, 1, 200,
        JSON.stringify(['Ubuntu 24.04 LTS', 'Ubuntu 22.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022']),
        590, 5660, 0, 1, 2,
      ],
      [
        'business-scale',
        'Business Scale Cluster',
        'สำหรับฐานข้อมูลและงานรองรับทราฟฟิกสูง',
        'ทรัพยากร Dedicated vCPU พร้อม Snapshot และระบบป้องกัน DDoS ระดับองค์กร',
        8, 16, 250, 'NVMe', 15.0, 1, 400,
        JSON.stringify(['Ubuntu 24.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022']),
        1190, 11420, 0, 1, 3,
      ],
      [
        'enterprise-custom',
        'Enterprise Custom VPS',
        'ปรับแต่งสเปคได้ตามต้องการ',
        'กำหนดจำนวน CPU Cores, RAM และพื้นที่ NVMe ได้อย่างอิสระสำหรับสถาปัตยกรรมเฉพาะทาง',
        12, 32, 500, 'NVMe', 25.0, 2, 800,
        JSON.stringify(['Ubuntu 24.04 LTS', 'Debian 12', 'AlmaLinux 9', 'Rocky Linux 9', 'Windows Server 2022']),
        2290, 21980, 1, 1, 4,
      ],
    ];

    for (const p of defaultPlans) {
      await db.execute(
        `INSERT INTO plans (
          slug, name, target_audience, description, cpu_cores, ram_gb, storage_gb,
          storage_type, bandwidth_tb, ipv4_count, ddos_protection_gbps, supported_os,
          monthly_price, yearly_price, is_customizable, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        p
      );
    }
  }

  const existingServers = await db.query<{ id: number }>('SELECT id FROM servers');
  if (existingServers.length === 0) {
    await db.execute(
      `INSERT INTO servers (name, datacenter, location_code, proxmox_node, api_endpoint, total_cpu_cores, total_ram_gb, total_storage_gb, network_uplink_gbps, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['BKK-Node-01', 'CSLoxinfo Tier-III Bangkok', 'BKK', 'pve-bkk-01', null, 128, 512, 16000, 10, 'not_connected']
    );
    await db.execute(
      `INSERT INTO servers (name, datacenter, location_code, proxmox_node, api_endpoint, total_cpu_cores, total_ram_gb, total_storage_gb, network_uplink_gbps, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ['SGP-Node-01', 'Equinix SG3 Singapore', 'SGP', 'pve-sgp-01', null, 128, 512, 16000, 10, 'not_connected']
    );
  }

  const existingSettings = await db.query<{ setting_key: string }>('SELECT setting_key FROM site_settings');
  if (existingSettings.length === 0) {
    const defaults: Array<[string, string]> = [
      ['site_name', 'PLUS VPS'],
      ['support_email', 'support@plusvps.co.th'],
      ['support_line', '@plusvps'],
      ['currency', 'THB'],
      ['maintenance_mode', 'false'],
      ['datacenter_notice', 'Bangkok Tier-III & Singapore Equinix SG3'],
    ];
    for (const [k, v] of defaults) {
      await db.execute('INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)', [k, v]);
    }
  }
}

export async function initDatabase(): Promise<DbClient> {
  if (activeDb) return activeDb;

  const useMysql =
    process.env.DB_DRIVER?.toLowerCase() === 'mysql' &&
    Boolean(process.env.MYSQL_HOST?.trim()) &&
    Boolean(process.env.MYSQL_USER?.trim());

  if (useMysql) {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'plus_vps',
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false,
    });
    activeDb = createMysqlClient(mysqlPool);
    await seedInitialData(activeDb);
    return activeDb;
  }

  const sqlitePath = path.resolve(process.cwd(), process.env.SQLITE_PATH || './data/plus_vps.sqlite');
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  sqliteInstance = new DatabaseSync(sqlitePath);
  sqliteInstance.exec(SQLITE_SCHEMA);
  activeDb = createSqliteClient(sqliteInstance);
  await seedInitialData(activeDb);
  return activeDb;
}

export async function getDb(): Promise<DbClient> {
  if (!activeDb) {
    return initDatabase();
  }
  return activeDb;
}
