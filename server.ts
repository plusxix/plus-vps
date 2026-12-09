import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { getDb, initDatabase, type DbClient } from './server/db';
import {
  canAccessVps,
  createSessionToken,
  csrfGuard,
  generateRandomToken,
  hashPassword,
  hashToken,
  requireAdmin,
  requireAuth,
  verifyPassword,
  type AuthenticatedUser,
  type AuthRequest,
} from './server/security';
import {
  executeProxmoxPowerAction,
  getProxmoxStatus,
  isProxmoxConfigured,
  provisionProxmoxVm,
  testProxmoxConnection,
} from './server/proxmox';
import { getIntegrationsStatus } from './server/payment';
import {
  calculateOrderPrice,
  computeExpirationDate,
  isValidHostname,
  type BillingCycle,
  type PlanPricingInput,
} from './src/utils/pricing';

interface UserRow {
  id: number;
  role_id: number;
  role_name: 'user' | 'admin';
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  password_hash: string;
  email_verified: number;
  status: 'active' | 'suspended';
  created_at: string;
}

interface PlanRow extends PlanPricingInput {
  slug: string;
  target_audience: string;
  description: string;
  storage_type: 'NVMe' | 'SSD';
  bandwidth_tb: number;
  ipv4_count: number;
  ddos_protection_gbps: number;
  supported_os: string;
  is_active: number;
  sort_order: number;
}

async function logActivity(
  db: DbClient,
  params: {
    actorUserId: number | null;
    actorRole: string;
    action: string;
    targetType: string;
    targetId?: string | number | null;
    ipAddress?: string | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  await db.execute(
    `INSERT INTO activity_logs (actor_user_id, actor_role, action, target_type, target_id, ip_address, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      params.actorUserId,
      params.actorRole,
      params.action,
      params.targetType,
      params.targetId !== undefined && params.targetId !== null ? String(params.targetId) : null,
      params.ipAddress || null,
      params.details ? JSON.stringify(params.details) : null,
    ]
  );
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function sanitizePlan(row: PlanRow) {
  let supportedOs: string[] = [];
  try {
    supportedOs = typeof row.supported_os === 'string' ? JSON.parse(row.supported_os) : (row.supported_os as unknown as string[]);
  } catch {
    supportedOs = ['Ubuntu 24.04 LTS'];
  }
  return {
    ...row,
    supported_os: supportedOs,
    is_customizable: Boolean(row.is_customizable),
    is_active: Boolean(row.is_active),
  };
}

async function startServer() {
  const db = await initDatabase();
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (without X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', csrfGuard);

  const loadUserById = async (id: number): Promise<AuthenticatedUser | null> => {
    const row = await db.queryOne<UserRow>(
      `SELECT u.*, r.name AS role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`,
      [id]
    );
    if (!row) return null;
    return {
      id: row.id,
      role: row.role_name,
      email: row.email,
      full_name: row.full_name,
      status: row.status,
      email_verified: Boolean(row.email_verified),
    };
  };

  const authMiddleware = requireAuth(loadUserById);

  // =========================================================================
  // PUBLIC HEALTH, SETTINGS & PLANS
  // =========================================================================
  app.get('/api/health', async (_req, res) => {
    const adminRow = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin'`
    );
    const settingsRows = await db.query<{ setting_key: string; setting_value: string }>(
      'SELECT setting_key, setting_value FROM site_settings'
    );
    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.setting_key] = s.setting_value;

    res.json({
      ok: true,
      dbDriver: db.driver,
      proxmox: getProxmoxStatus(),
      integrations: getIntegrationsStatus(),
      adminExists: Number(adminRow?.cnt ?? 0) > 0,
      envPasscodeConfigured: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim()),
      settings,
    });
  });

  app.get('/api/plans', async (_req, res) => {
    const rows = await db.query<PlanRow>(
      'SELECT * FROM plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    );
    res.json({ plans: rows.map(sanitizePlan) });
  });

  app.get('/api/servers/public', async (_req, res) => {
    const rows = await db.query<{
      id: number;
      name: string;
      datacenter: string;
      location_code: string;
      network_uplink_gbps: number;
      status: string;
    }>('SELECT id, name, datacenter, location_code, network_uplink_gbps, status FROM servers ORDER BY id ASC');
    res.json({ servers: rows, proxmox: getProxmoxStatus() });
  });

  // =========================================================================
  // AUTHENTICATION & FIRST-RUN ADMIN BOOTSTRAP
  // =========================================================================
  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    const adminRow = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin'`
    );
    res.json({
      adminExists: Number(adminRow?.cnt ?? 0) > 0,
      envPasscodeConfigured: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim()),
    });
  });

  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    const { fullName, email, password, passcode } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';

    if (!trimmedName || !trimmedEmail || !trimmedEmail.includes('@') || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'กรุณากรอกชื่อ อีเมล และรหัสผ่านอย่างน้อย 8 ตัวอักษร' });
      return;
    }

    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (envPasscode && passcode !== envPasscode) {
      res.status(403).json({ error: 'รหัสยืนยัน ADMIN_BOOTSTRAP_PASSCODE ไม่ถูกต้อง' });
      return;
    }

    const existingAdmin = await db.queryOne<{ id: number }>(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' LIMIT 1`
    );
    if (existingAdmin) {
      res.status(409).json({ error: 'ระบบมีบัญชีผู้ดูแลระบบอยู่แล้ว ไม่สามารถใช้หน้าตั้งค่าเริ่มต้นซ้ำได้' });
      return;
    }

    const existingEmail = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [trimmedEmail]);
    if (existingEmail) {
      res.status(409).json({ error: 'อีเมลนี้ถูกใช้งานแล้ว' });
      return;
    }

    const passwordHash = hashPassword(password);
    const adminId = await db.transaction(async (tx) => {
      const role = await tx.queryOne<{ id: number }>("SELECT id FROM roles WHERE name = 'admin'");
      if (!role) throw new Error('Admin role missing');

      const inserted = await tx.execute(
        `INSERT INTO users (role_id, full_name, email, password_hash, email_verified, status)
         VALUES (?, ?, ?, ?, 1, 'active')`,
        [role.id, trimmedName, trimmedEmail, passwordHash]
      );
      await tx.execute('INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, ?)', [inserted.insertId, 'THB']);
      await logActivity(tx, {
        actorUserId: inserted.insertId,
        actorRole: 'admin',
        action: 'ADMIN_BOOTSTRAP_CLAIMED',
        targetType: 'user',
        targetId: inserted.insertId,
        ipAddress: getClientIp(req),
        details: { email: trimmedEmail },
      });
      return inserted.insertId;
    });

    const token = createSessionToken(adminId, 'admin', trimmedEmail);
    res.status(201).json({
      token,
      user: {
        id: adminId,
        role: 'admin',
        full_name: trimmedName,
        email: trimmedEmail,
        status: 'active',
        email_verified: true,
      },
    });
  });

  app.post('/api/auth/register', async (req, res) => {
    const { fullName, email, password, phone, company } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';

    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุชื่อ-นามสกุล' });
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      res.status(400).json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร' });
      return;
    }

    const existing = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [trimmedEmail]);
    if (existing) {
      res.status(409).json({ error: 'อีเมลนี้ถูกลงทะเบียนไว้แล้ว' });
      return;
    }

    const passwordHash = hashPassword(password);
    const verifyTokenRaw = generateRandomToken(20);
    const verifyTokenHash = hashToken(verifyTokenRaw);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const userId = await db.transaction(async (tx) => {
      const role = await tx.queryOne<{ id: number }>("SELECT id FROM roles WHERE name = 'user'");
      if (!role) throw new Error('User role missing');

      const inserted = await tx.execute(
        `INSERT INTO users (role_id, full_name, email, phone, company, password_hash, email_verified, status)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'active')`,
        [
          role.id,
          trimmedName,
          trimmedEmail,
          typeof phone === 'string' ? phone.trim() || null : null,
          typeof company === 'string' ? company.trim() || null : null,
          passwordHash,
        ]
      );
      await tx.execute('INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, ?)', [inserted.insertId, 'THB']);
      await tx.execute(
        `INSERT INTO auth_tokens (user_id, token_type, token_hash, expires_at)
         VALUES (?, 'email_verify', ?, ?)`,
        [inserted.insertId, verifyTokenHash, expiresAt]
      );
      await tx.execute(
        `INSERT INTO notifications (user_id, title, message, level)
         VALUES (?, ?, ?, 'info')`,
        [
          inserted.insertId,
          'ยินดีต้อนรับสู่ PLUS VPS',
          'บัญชีของคุณถูกสร้างเรียบร้อยแล้ว กรุณายืนยันอีเมลของคุณในหน้าโปรไฟล์เพื่อความปลอดภัยสูงสุด',
        ]
      );
      await logActivity(tx, {
        actorUserId: inserted.insertId,
        actorRole: 'user',
        action: 'USER_REGISTERED',
        targetType: 'user',
        targetId: inserted.insertId,
        ipAddress: getClientIp(req),
        details: { email: trimmedEmail },
      });
      return inserted.insertId;
    });

    const token = createSessionToken(userId, 'user', trimmedEmail);
    const integrations = getIntegrationsStatus();
    res.status(201).json({
      token,
      user: {
        id: userId,
        role: 'user',
        full_name: trimmedName,
        email: trimmedEmail,
        status: 'active',
        email_verified: false,
      },
      emailVerification: {
        smtpConnected: integrations.smtpConnected,
        message: integrations.smtpConnected
          ? 'ระบบได้ส่งลิงก์ยืนยันตัวตนไปยังอีเมลของคุณแล้ว'
          : 'ยังไม่ได้เชื่อมต่อ SMTP Mail Server — คุณสามารถยืนยันอีเมลในหน้าโปรไฟล์ด้วยรหัสยืนยันของเซสชันนี้ได้',
        ...(integrations.smtpConnected ? {} : { sessionVerifyToken: verifyTokenRaw }),
      },
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!trimmedEmail || typeof password !== 'string') {
      res.status(400).json({ error: 'กรุณากรอกอีเมลและรหัสผ่าน' });
      return;
    }

    const user = await db.queryOne<UserRow>(
      `SELECT u.*, r.name AS role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.email = ?`,
      [trimmedEmail]
    );

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อฝ่ายสนับสนุน' });
      return;
    }

    await logActivity(db, {
      actorUserId: user.id,
      actorRole: user.role_name,
      action: 'USER_LOGIN',
      targetType: 'user',
      targetId: user.id,
      ipAddress: getClientIp(req),
    });

    const token = createSessionToken(user.id, user.role_name, user.email);
    res.json({
      token,
      user: {
        id: user.id,
        role: user.role_name,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        company: user.company,
        status: user.status,
        email_verified: Boolean(user.email_verified),
      },
    });
  });

  app.get('/api/auth/me', authMiddleware, async (req: AuthRequest, res) => {
    const userRow = await db.queryOne<UserRow>(
      `SELECT u.*, r.name AS role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`,
      [req.user!.id]
    );
    const wallet = await db.queryOne<{ balance: number; currency: string }>(
      'SELECT balance, currency FROM wallets WHERE user_id = ?',
      [req.user!.id]
    );
    const unread = await db.queryOne<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0',
      [req.user!.id]
    );

    res.json({
      user: userRow
        ? {
            id: userRow.id,
            role: userRow.role_name,
            full_name: userRow.full_name,
            email: userRow.email,
            phone: userRow.phone,
            company: userRow.company,
            status: userRow.status,
            email_verified: Boolean(userRow.email_verified),
            created_at: userRow.created_at,
          }
        : req.user,
      wallet: wallet || { balance: 0, currency: 'THB' },
      unreadNotifications: Number(unread?.cnt ?? 0),
    });
  });

  app.patch('/api/auth/profile', authMiddleware, async (req: AuthRequest, res) => {
    const { fullName, phone, company } = req.body ?? {};
    const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';
    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุชื่อ-นามสกุลอย่างน้อย 2 ตัวอักษร' });
      return;
    }

    await db.execute(
      `UPDATE users SET full_name = ?, phone = ?, company = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [
        trimmedName,
        typeof phone === 'string' ? phone.trim() || null : null,
        typeof company === 'string' ? company.trim() || null : null,
        req.user!.id,
      ]
    );

    res.json({ ok: true, message: 'อัปเดตข้อมูลโปรไฟล์สำเร็จ' });
  });

  app.post('/api/auth/change-password', authMiddleware, async (req: AuthRequest, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' });
      return;
    }

    const row = await db.queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [
      req.user!.id,
    ]);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
      return;
    }

    await db.execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      hashPassword(newPassword),
      req.user!.id,
    ]);
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PASSWORD_CHANGED',
      targetType: 'user',
      targetId: req.user!.id,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
  });

  app.post('/api/auth/verify-email/request', authMiddleware, async (req: AuthRequest, res) => {
    if (req.user!.email_verified) {
      res.json({ ok: true, alreadyVerified: true, message: 'อีเมลของคุณได้รับการยืนยันแล้ว' });
      return;
    }

    const rawToken = generateRandomToken(20);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    await db.execute(
      `INSERT INTO auth_tokens (user_id, token_type, token_hash, expires_at) VALUES (?, 'email_verify', ?, ?)`,
      [req.user!.id, tokenHash, expiresAt]
    );

    const integrations = getIntegrationsStatus();
    res.json({
      ok: true,
      smtpConnected: integrations.smtpConnected,
      message: integrations.smtpConnected
        ? 'ส่งอีเมลยืนยันเรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมาย'
        : 'ยังไม่ได้เชื่อมต่อ SMTP Server — กรุณาใช้รหัสยืนยันด้านล่างเพื่อยืนยันอีเมลในระบบ',
      ...(integrations.smtpConnected ? {} : { sessionVerifyToken: rawToken }),
    });
  });

  app.post('/api/auth/verify-email/confirm', authMiddleware, async (req: AuthRequest, res) => {
    const { token } = req.body ?? {};
    if (typeof token !== 'string' || !token.trim()) {
      res.status(400).json({ error: 'กรุณาระบุรหัสยืนยันอีเมล' });
      return;
    }
    const tokenHash = hashToken(token.trim());
    const record = await db.queryOne<{ id: number; expires_at: string; used_at: string | null }>(
      `SELECT id, expires_at, used_at FROM auth_tokens
       WHERE user_id = ? AND token_type = 'email_verify' AND token_hash = ?
       ORDER BY id DESC LIMIT 1`,
      [req.user!.id, tokenHash]
    );

    if (!record || record.used_at || new Date(record.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'รหัสยืนยันไม่ถูกต้องหรือหมดอายุแล้ว' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.execute('UPDATE auth_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [record.id]);
      await tx.execute('UPDATE users SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
        req.user!.id,
      ]);
    });

    res.json({ ok: true, message: 'ยืนยันอีเมลสำเร็จแล้ว' });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body ?? {};
    const trimmedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      res.status(400).json({ error: 'กรุณากรอกอีเมลที่ถูกต้อง' });
      return;
    }

    const user = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [trimmedEmail]);
    const integrations = getIntegrationsStatus();

    if (user) {
      const rawToken = generateRandomToken(24);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      await db.execute(
        `INSERT INTO auth_tokens (user_id, token_type, token_hash, expires_at) VALUES (?, 'password_reset', ?, ?)`,
        [user.id, tokenHash, expiresAt]
      );
    }

    res.json({
      ok: true,
      smtpConnected: integrations.smtpConnected,
      message: integrations.smtpConnected
        ? 'หากอีเมลนี้อยู่ในระบบ เราได้ส่งลิงก์รีเซ็ตรหัสผ่านไปแล้ว'
        : 'ยังไม่ได้เชื่อมต่อ SMTP Mail Server — คำขอรีเซ็ตถูกบันทึกแล้ว กรุณาติดต่อผู้ดูแลระบบหรือตั้งค่า SMTP ใน Environment Variables',
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== 'string' || !token.trim() || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'กรุณาระบุโทเคนรีเซ็ตและรหัสผ่านใหม่อย่างน้อย 8 ตัวอักษร' });
      return;
    }

    const tokenHash = hashToken(token.trim());
    const record = await db.queryOne<{ id: number; user_id: number; expires_at: string; used_at: string | null }>(
      `SELECT id, user_id, expires_at, used_at FROM auth_tokens
       WHERE token_type = 'password_reset' AND token_hash = ?
       ORDER BY id DESC LIMIT 1`,
      [tokenHash]
    );

    if (!record || record.used_at || new Date(record.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'โทเคนรีเซ็ตรหัสผ่านไม่ถูกต้องหรือหมดอายุ' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.execute('UPDATE auth_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [record.id]);
      await tx.execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
        hashPassword(newPassword),
        record.user_id,
      ]);
    });

    res.json({ ok: true, message: 'ตั้งรหัสผ่านใหม่สำเร็จ กรุณาเข้าสู่ระบบ' });
  });

  // =========================================================================
  // CUSTOMER DASHBOARD ENDPOINTS
  // =========================================================================
  app.get('/api/customer/overview', authMiddleware, async (req: AuthRequest, res) => {
    const uid = req.user!.id;
    const wallet = await db.queryOne<{ balance: number; currency: string }>(
      'SELECT balance, currency FROM wallets WHERE user_id = ?',
      [uid]
    );
    const vpsList = await db.query<{
      id: number;
      hostname: string;
      status: string;
      ip_address: string | null;
      os_template: string;
      cpu_cores: number;
      ram_gb: number;
      storage_gb: number;
      expires_at: string;
    }>('SELECT id, hostname, status, ip_address, os_template, cpu_cores, ram_gb, storage_gb, expires_at FROM vps_instances WHERE user_id = ? ORDER BY id DESC', [uid]);

    const ordersCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?', [uid]);
    const openTickets = await db.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM support_tickets WHERE user_id = ? AND status IN ('open', 'in_progress')",
      [uid]
    );
    const unreadNotifs = await db.queryOne<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0',
      [uid]
    );

    res.json({
      wallet: wallet || { balance: 0, currency: 'THB' },
      vpsCount: vpsList.length,
      runningVpsCount: vpsList.filter((v) => v.status === 'running').length,
      pendingVpsCount: vpsList.filter((v) => v.status === 'pending_provisioning').length,
      ordersCount: Number(ordersCount?.cnt ?? 0),
      openTicketsCount: Number(openTickets?.cnt ?? 0),
      unreadNotificationsCount: Number(unreadNotifs?.cnt ?? 0),
      recentVps: vpsList.slice(0, 5),
      proxmox: getProxmoxStatus(),
      integrations: getIntegrationsStatus(),
    });
  });

  app.get('/api/customer/vps', authMiddleware, async (req: AuthRequest, res) => {
    const rows = await db.query(
      `SELECT v.*, p.name AS plan_name, p.supported_os AS plan_supported_os, s.name AS server_name, s.datacenter, s.location_code
       FROM vps_instances v
       JOIN plans p ON p.id = v.plan_id
       LEFT JOIN servers s ON s.id = v.server_id
       WHERE v.user_id = ?
       ORDER BY v.id DESC`,
      [req.user!.id]
    );
    res.json({ vps: rows, proxmox: getProxmoxStatus() });
  });

  app.get('/api/customer/vps/:id', authMiddleware, async (req: AuthRequest, res) => {
    const vpsId = Number(req.params.id);
    if (!Number.isInteger(vpsId) || vpsId <= 0) {
      res.status(400).json({ error: 'รหัส VPS ไม่ถูกต้อง' });
      return;
    }

    const vps = await db.queryOne<{
      id: number;
      user_id: number;
      proxmox_vmid: number | null;
      hostname: string;
      ip_address: string | null;
      os_template: string;
      cpu_cores: number;
      ram_gb: number;
      storage_gb: number;
      bandwidth_tb: number;
      status: string;
      billing_cycle: string;
      expires_at: string;
      plan_name: string;
      plan_supported_os: string;
      server_name: string | null;
      datacenter: string | null;
    }>(
      `SELECT v.*, p.name AS plan_name, p.supported_os AS plan_supported_os, s.name AS server_name, s.datacenter
       FROM vps_instances v
       JOIN plans p ON p.id = v.plan_id
       LEFT JOIN servers s ON s.id = v.server_id
       WHERE v.id = ?`,
      [vpsId]
    );

    if (!vps) {
      res.status(404).json({ error: 'ไม่พบเครื่อง VPS นี้' });
      return;
    }

    if (!canAccessVps(req.user!, vps)) {
      await logActivity(db, {
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        action: 'UNAUTHORIZED_VPS_ACCESS',
        targetType: 'vps',
        targetId: vpsId,
        ipAddress: getClientIp(req),
      });
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึง VPS เครื่องนี้' });
      return;
    }

    res.json({ vps, proxmox: getProxmoxStatus() });
  });

  app.post('/api/customer/vps/:id/action', authMiddleware, async (req: AuthRequest, res) => {
    const vpsId = Number(req.params.id);
    const { action, osTemplate } = req.body ?? {};
    const allowedActions = ['start', 'stop', 'restart', 'reinstall'] as const;

    if (!Number.isInteger(vpsId) || vpsId <= 0 || !allowedActions.includes(action)) {
      res.status(400).json({ error: 'คำสั่งไม่ถูกต้อง' });
      return;
    }

    const vps = await db.queryOne<{
      id: number;
      user_id: number;
      proxmox_vmid: number | null;
      os_template: string;
      status: string;
      plan_id: number;
    }>('SELECT id, user_id, proxmox_vmid, os_template, status, plan_id FROM vps_instances WHERE id = ?', [vpsId]);

    if (!vps) {
      res.status(404).json({ error: 'ไม่พบเครื่อง VPS นี้' });
      return;
    }

    if (!canAccessVps(req.user!, vps)) {
      await logActivity(db, {
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        action: 'UNAUTHORIZED_VPS_COMMAND',
        targetType: 'vps',
        targetId: vpsId,
        ipAddress: getClientIp(req),
        details: { attemptedAction: action },
      });
      res.status(403).json({ error: 'ห้ามสั่งงาน VPS ของผู้ใช้งานอื่น' });
      return;
    }

    if (vps.status === 'suspended' || vps.status === 'terminated') {
      res.status(400).json({ error: 'เครื่อง VPS ถูกระงับหรือยกเลิกแล้ว ไม่สามารถสั่งงานได้' });
      return;
    }

    // Real Proxmox VE API call — NEVER simulates success when disconnected
    const result = await executeProxmoxPowerAction(
      vps.proxmox_vmid,
      action,
      typeof osTemplate === 'string' ? osTemplate : vps.os_template
    );

    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: `VPS_${action.toUpperCase()}`,
      targetType: 'vps',
      targetId: vpsId,
      ipAddress: getClientIp(req),
      details: { ok: result.ok, code: result.code, connected: result.connected },
    });

    if (!result.ok) {
      res.status(result.connected ? 502 : 503).json(result);
      return;
    }

    const nextStatus = action === 'stop' ? 'stopped' : 'running';
    const nextOs = action === 'reinstall' && typeof osTemplate === 'string' ? osTemplate : vps.os_template;

    await db.execute(
      `UPDATE vps_instances SET status = ?, os_template = ?, last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [nextStatus, nextOs, vpsId]
    );

    res.json({ ...result, status: nextStatus, os_template: nextOs });
  });

  app.get('/api/customer/orders', authMiddleware, async (req: AuthRequest, res) => {
    const orders = await db.query(
      `SELECT o.*, p.name AS plan_name
       FROM orders o
       JOIN plans p ON p.id = o.plan_id
       WHERE o.user_id = ?
       ORDER BY o.id DESC`,
      [req.user!.id]
    );
    const payments = await db.query(
      'SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC',
      [req.user!.id]
    );
    res.json({ orders, payments });
  });

  app.post('/api/customer/orders', authMiddleware, async (req: AuthRequest, res) => {
    const { planId, billingCycle, osTemplate, hostname, customSpecs } = req.body ?? {};
    const numericPlanId = Number(planId);
    const cycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const cleanHostname = typeof hostname === 'string' ? hostname.trim().toLowerCase() : '';

    if (!Number.isInteger(numericPlanId) || numericPlanId <= 0) {
      res.status(400).json({ error: 'กรุณาเลือกแพ็กเกจ VPS' });
      return;
    }
    if (!isValidHostname(cleanHostname)) {
      res.status(400).json({ error: 'Hostname ไม่ถูกต้อง (ใช้ตัวอักษรภาษาอังกฤษพิมพ์เล็ก ตัวเลข และเครื่องหมาย - เท่านั้น ความยาว 3-63 ตัวอักษร)' });
      return;
    }

    const planRow = await db.queryOne<PlanRow>('SELECT * FROM plans WHERE id = ? AND is_active = 1', [numericPlanId]);
    if (!planRow) {
      res.status(404).json({ error: 'ไม่พบแพ็กเกจที่เลือก หรือแพ็กเกจถูกปิดใช้งานแล้ว' });
      return;
    }

    const plan = sanitizePlan(planRow);
    const selectedOs = typeof osTemplate === 'string' ? osTemplate.trim() : '';
    if (!plan.supported_os.includes(selectedOs)) {
      res.status(400).json({ error: 'ระบบปฏิบัติการที่เลือกไม่รองรับในแพ็กเกจนี้' });
      return;
    }

    const pricing = calculateOrderPrice(plan, cycle, customSpecs);
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const paymentRef = `PAY-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const expiresAt = computeExpirationDate(cycle).toISOString();

    const proxmoxConnected = isProxmoxConfigured();
    let vpsId = 0;
    let orderId = 0;

    try {
      const txResult = await db.transaction(async (tx) => {
        const wallet = await tx.queryOne<{ id: number; balance: number }>(
          'SELECT id, balance FROM wallets WHERE user_id = ?',
          [req.user!.id]
        );
        if (!wallet || Number(wallet.balance) < pricing.totalAmount) {
          throw new Error('INSUFFICIENT_WALLET');
        }

        const newBalance = Number((Number(wallet.balance) - pricing.totalAmount).toFixed(2));
        await tx.execute('UPDATE wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
          newBalance,
          wallet.id,
        ]);

        const initialOrderStatus = proxmoxConnected ? 'paid' : 'pending_provisioning';
        const orderInsert = await tx.execute(
          `INSERT INTO orders (
            order_number, user_id, plan_id, billing_cycle, os_template, hostname,
            custom_cpu_cores, custom_ram_gb, custom_storage_gb, amount, status, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderNumber,
            req.user!.id,
            plan.id,
            cycle,
            selectedOs,
            cleanHostname,
            pricing.cpuCores,
            pricing.ramGb,
            pricing.storageGb,
            pricing.totalAmount,
            initialOrderStatus,
            proxmoxConnected
              ? 'ชำระด้วย Wallet สำเร็จ กำลังสร้าง VPS ผ่าน Proxmox VE API'
              : 'ชำระด้วย Wallet สำเร็จ — รอการเชื่อมต่อ Proxmox VE API / จัดสรรเครื่อง',
          ]
        );
        orderId = orderInsert.insertId;

        await tx.execute(
          `INSERT INTO payments (payment_ref, user_id, order_id, payment_type, method, amount, status)
           VALUES (?, ?, ?, 'order_checkout', 'wallet', ?, 'completed')`,
          [paymentRef, req.user!.id, orderId, pricing.totalAmount]
        );

        await tx.execute(
          `INSERT INTO wallet_transactions (wallet_id, user_id, tx_type, amount, balance_after, status, reference_code, description)
           VALUES (?, ?, 'order_debit', ?, ?, 'completed', ?, ?)`,
          [
            wallet.id,
            req.user!.id,
            -pricing.totalAmount,
            newBalance,
            orderNumber,
            `ชำระค่าบริการ VPS (${plan.name} - ${cycle === 'yearly' ? 'รายปี' : 'รายเดือน'})`,
          ]
        );

        const defaultServer = await tx.queryOne<{ id: number }>('SELECT id FROM servers ORDER BY id ASC LIMIT 1');
        const vpsInsert = await tx.execute(
          `INSERT INTO vps_instances (
            user_id, order_id, plan_id, server_id, hostname, os_template,
            cpu_cores, ram_gb, storage_gb, bandwidth_tb, status, billing_cycle, expires_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_provisioning', ?, ?)`,
          [
            req.user!.id,
            orderId,
            plan.id,
            defaultServer?.id ?? null,
            cleanHostname,
            selectedOs,
            pricing.cpuCores,
            pricing.ramGb,
            pricing.storageGb,
            plan.bandwidth_tb,
            cycle,
            expiresAt,
          ]
        );
        vpsId = vpsInsert.insertId;

        await tx.execute(
          `INSERT INTO notifications (user_id, title, message, level) VALUES (?, ?, ?, ?)`,
          [
            req.user!.id,
            `คำสั่งซื้อ ${orderNumber} ชำระเงินสำเร็จ`,
            proxmoxConnected
              ? `ระบบกำลังสร้างเครื่อง ${cleanHostname} ผ่าน Proxmox VE API`
              : `ตัดยอด Wallet ฿${pricing.totalAmount.toLocaleString()} สำเร็จ เครื่อง ${cleanHostname} อยู่ในสถานะรอเชื่อมต่อ Proxmox VE API`,
            proxmoxConnected ? 'success' : 'warning',
          ]
        );

        await logActivity(tx, {
          actorUserId: req.user!.id,
          actorRole: req.user!.role,
          action: 'ORDER_CREATED',
          targetType: 'order',
          targetId: orderId,
          ipAddress: getClientIp(req),
          details: { orderNumber, planId: plan.id, amount: pricing.totalAmount, cycle },
        });

        return { newBalance };
      });

      // Attempt real Proxmox provisioning outside DB transaction if configured
      let proxmoxResult = getProxmoxStatus();
      let provisionOutcome: { ok: boolean; code: string; message: string } | null = null;
      if (proxmoxConnected) {
        const candidateVmid = 100 + vpsId;
        const pveRes = await provisionProxmoxVm({
          vmid: candidateVmid,
          hostname: cleanHostname,
          cpuCores: pricing.cpuCores,
          ramGb: pricing.ramGb,
          storageGb: pricing.storageGb,
          osTemplate: selectedOs,
        });
        provisionOutcome = { ok: pveRes.ok, code: pveRes.code, message: pveRes.message };
        if (pveRes.ok) {
          await db.execute(
            `UPDATE vps_instances SET proxmox_vmid = ?, status = 'running', last_synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [candidateVmid, vpsId]
          );
          await db.execute(`UPDATE orders SET status = 'active' WHERE id = ?`, [orderId]);
        }
      }

      res.status(201).json({
        ok: true,
        orderNumber,
        orderId,
        vpsId,
        newBalance: txResult.newBalance,
        proxmox: proxmoxResult,
        provisionOutcome,
        message: proxmoxConnected
          ? provisionOutcome?.message || 'สร้างคำสั่งซื้อสำเร็จ'
          : 'สั่งซื้อและชำระผ่าน Wallet สำเร็จ (สถานะ: รอการเชื่อมต่อ Proxmox VE API เพื่อสร้างเครื่องจริง)',
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_WALLET') {
        res.status(400).json({
          error: 'ยอดเงินใน Wallet ไม่เพียงพอ กรุณาเติมเงินก่อนทำการสั่งซื้อ',
          requiredAmount: pricing.totalAmount,
        });
        return;
      }
      throw err;
    }
  });

  app.get('/api/customer/wallet', authMiddleware, async (req: AuthRequest, res) => {
    const wallet = await db.queryOne<{ id: number; balance: number; currency: string; updated_at: string }>(
      'SELECT * FROM wallets WHERE user_id = ?',
      [req.user!.id]
    );
    const transactions = await db.query(
      'SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC',
      [req.user!.id]
    );
    res.json({
      wallet: wallet || { balance: 0, currency: 'THB' },
      transactions,
      integrations: getIntegrationsStatus(),
    });
  });

  app.post('/api/customer/wallet/topup', authMiddleware, async (req: AuthRequest, res) => {
    const { amount, method, referenceCode } = req.body ?? {};
    const numAmount = Number(amount);

    if (!Number.isFinite(numAmount) || numAmount < 50 || numAmount > 1000000) {
      res.status(400).json({ error: 'จำนวนเงินเติมต้องอยู่ระหว่าง ฿50 ถึง ฿1,000,000' });
      return;
    }

    const integrations = getIntegrationsStatus();
    const chosenMethod = method === 'promptpay_qr' || method === 'gateway' ? method : 'bank_transfer_manual';

    if ((chosenMethod === 'gateway' && !integrations.gatewayConnected) || (chosenMethod === 'promptpay_qr' && !integrations.promptpayConnected)) {
      res.status(503).json({
        ok: false,
        code: 'PAYMENT_GATEWAY_NOT_CONNECTED',
        integrations,
        message:
          chosenMethod === 'promptpay_qr'
            ? 'ยังไม่ได้เชื่อมต่อระบบ PromptPay QR — กรุณาใช้วิธีแจ้งโอนเงิน (Manual Transfer) เพื่อรอผู้ดูแลระบบตรวจสอบและเติมเครดิต'
            : 'ยังไม่ได้เชื่อมต่อ Payment Gateway — กรุณาใช้วิธีแจ้งโอนเงินเพื่อรอผู้ดูแลระบบตรวจสอบอนุมัติ',
      });
      return;
    }

    const cleanRef =
      typeof referenceCode === 'string' && referenceCode.trim().length >= 3
        ? referenceCode.trim().slice(0, 64)
        : `TOPUP-${Date.now().toString().slice(-6)}`;

    await db.transaction(async (tx) => {
      const wallet = await tx.queryOne<{ id: number; balance: number }>(
        'SELECT id, balance FROM wallets WHERE user_id = ?',
        [req.user!.id]
      );
      if (!wallet) throw new Error('Wallet missing');

      await tx.execute(
        `INSERT INTO wallet_transactions (wallet_id, user_id, tx_type, amount, balance_after, status, reference_code, description)
         VALUES (?, ?, 'topup_request', ?, ?, 'pending', ?, ?)`,
        [
          wallet.id,
          req.user!.id,
          numAmount,
          wallet.balance,
          cleanRef,
          `คำขอเติมเงิน ฿${numAmount.toLocaleString()} (อ้างอิง: ${cleanRef}) — รอผู้ดูแลระบบตรวจสอบ`,
        ]
      );

      await tx.execute(
        `INSERT INTO payments (payment_ref, user_id, payment_type, method, amount, status)
         VALUES (?, ?, 'wallet_topup', ?, ?, 'pending')`,
        [`PAY-TOP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 90)}`, req.user!.id, chosenMethod, numAmount]
      );
    });

    res.status(201).json({
      ok: true,
      message: 'ส่งคำขอเติมเงินสำเร็จแล้ว รายการอยู่ในสถานะรอผู้ดูแลระบบตรวจสอบและอนุมัติ',
      integrations,
    });
  });

  app.get('/api/customer/notifications', authMiddleware, async (req: AuthRequest, res) => {
    const notifications = await db.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50',
      [req.user!.id]
    );
    res.json({ notifications });
  });

  app.post('/api/customer/notifications/:id/read', authMiddleware, async (req: AuthRequest, res) => {
    await db.execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
      Number(req.params.id),
      req.user!.id,
    ]);
    res.json({ ok: true });
  });

  app.post('/api/customer/notifications/read-all', authMiddleware, async (req: AuthRequest, res) => {
    await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user!.id]);
    res.json({ ok: true });
  });

  app.get('/api/customer/tickets', authMiddleware, async (req: AuthRequest, res) => {
    const tickets = await db.query(
      `SELECT t.*, v.hostname AS vps_hostname
       FROM support_tickets t
       LEFT JOIN vps_instances v ON v.id = t.vps_id
       WHERE t.user_id = ?
       ORDER BY t.id DESC`,
      [req.user!.id]
    );
    res.json({ tickets });
  });

  app.post('/api/customer/tickets', authMiddleware, async (req: AuthRequest, res) => {
    const { subject, category, priority, message, vpsId } = req.body ?? {};
    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    const cleanMessage = typeof message === 'string' ? message.trim() : '';

    if (!cleanSubject || !cleanMessage) {
      res.status(400).json({ error: 'กรุณาระบุหัวข้อและรายละเอียดปัญหา' });
      return;
    }

    let validVpsId: number | null = null;
    if (vpsId) {
      const vps = await db.queryOne<{ id: number; user_id: number }>(
        'SELECT id, user_id FROM vps_instances WHERE id = ?',
        [Number(vpsId)]
      );
      if (vps && canAccessVps(req.user!, vps)) {
        validVpsId = vps.id;
      }
    }

    const ticketNumber = `TKT-${Date.now().toString().slice(-6)}`;
    const ticketId = await db.transaction(async (tx) => {
      const inserted = await tx.execute(
        `INSERT INTO support_tickets (ticket_number, user_id, vps_id, subject, category, priority, status)
         VALUES (?, ?, ?, ?, ?, ?, 'open')`,
        [
          ticketNumber,
          req.user!.id,
          validVpsId,
          cleanSubject,
          ['technical', 'billing', 'provisioning', 'general'].includes(category) ? category : 'general',
          ['low', 'normal', 'high', 'urgent'].includes(priority) ? priority : 'normal',
        ]
      );
      await tx.execute(
        `INSERT INTO ticket_replies (ticket_id, user_id, message, is_staff) VALUES (?, ?, ?, 0)`,
        [inserted.insertId, req.user!.id, cleanMessage]
      );
      return inserted.insertId;
    });

    res.status(201).json({ ok: true, ticketId, ticketNumber, message: 'เปิด Ticket แจ้งปัญหาเรียบร้อยแล้ว' });
  });

  app.get('/api/customer/tickets/:id', authMiddleware, async (req: AuthRequest, res) => {
    const ticketId = Number(req.params.id);
    const ticket = await db.queryOne<{ id: number; user_id: number }>(
      'SELECT * FROM support_tickets WHERE id = ?',
      [ticketId]
    );
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบ Ticket นี้' });
      return;
    }
    if (req.user!.role !== 'admin' && ticket.user_id !== req.user!.id) {
      res.status(403).json({ error: 'ไม่มีสิทธิ์เข้าถึง Ticket นี้' });
      return;
    }
    const replies = await db.query(
      `SELECT tr.*, u.full_name, r.name AS author_role
       FROM ticket_replies tr
       JOIN users u ON u.id = tr.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE tr.ticket_id = ?
       ORDER BY tr.id ASC`,
      [ticketId]
    );
    res.json({ ticket, replies });
  });

  app.post('/api/customer/tickets/:id/reply', authMiddleware, async (req: AuthRequest, res) => {
    const ticketId = Number(req.params.id);
    const { message } = req.body ?? {};
    const cleanMsg = typeof message === 'string' ? message.trim() : '';
    if (!cleanMsg) {
      res.status(400).json({ error: 'กรุณาพิมพ์ข้อความตอบกลับ' });
      return;
    }
    const ticket = await db.queryOne<{ id: number; user_id: number }>(
      'SELECT id, user_id FROM support_tickets WHERE id = ?',
      [ticketId]
    );
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบ Ticket นี้' });
      return;
    }
    if (req.user!.role !== 'admin' && ticket.user_id !== req.user!.id) {
      res.status(403).json({ error: 'ไม่มีสิทธิ์ตอบกลับ Ticket นี้' });
      return;
    }

    await db.execute(
      `INSERT INTO ticket_replies (ticket_id, user_id, message, is_staff) VALUES (?, ?, ?, ?)`,
      [ticketId, req.user!.id, cleanMsg, req.user!.role === 'admin' ? 1 : 0]
    );
    await db.execute(`UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [ticketId]);
    res.status(201).json({ ok: true });
  });

  // =========================================================================
  // ADMIN PANEL ENDPOINTS (STRICTLY requireAdmin)
  // =========================================================================
  app.get('/api/admin/overview', authMiddleware, requireAdmin, async (_req, res) => {
    const totalUsers = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
    const totalVps = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM vps_instances');
    const onlineVps = await db.queryOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM vps_instances WHERE status = 'running'");
    const offlineVps = await db.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM vps_instances WHERE status IN ('stopped', 'pending_provisioning', 'suspended')"
    );
    const revenue = await db.queryOne<{ total: number }>(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE payment_type = 'order_checkout' AND status = 'completed'"
    );
    const pendingTopups = await db.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM wallet_transactions WHERE tx_type = 'topup_request' AND status = 'pending'"
    );
    const openTickets = await db.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM support_tickets WHERE status IN ('open', 'in_progress')"
    );

    res.json({
      totalUsers: Number(totalUsers?.cnt ?? 0),
      totalVps: Number(totalVps?.cnt ?? 0),
      onlineVps: Number(onlineVps?.cnt ?? 0),
      offlineVps: Number(offlineVps?.cnt ?? 0),
      totalRevenue: Number(revenue?.total ?? 0),
      pendingTopups: Number(pendingTopups?.cnt ?? 0),
      openTickets: Number(openTickets?.cnt ?? 0),
      proxmox: getProxmoxStatus(),
      integrations: getIntegrationsStatus(),
      dbDriver: db.driver,
    });
  });

  app.get('/api/admin/users', authMiddleware, requireAdmin, async (_req, res) => {
    const users = await db.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.company, u.email_verified, u.status, u.created_at,
              r.name AS role, COALESCE(w.balance, 0) AS wallet_balance,
              (SELECT COUNT(*) FROM vps_instances v WHERE v.user_id = u.id) AS vps_count
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY u.id DESC`
    );
    res.json({ users });
  });

  app.patch('/api/admin/users/:id', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const targetId = Number(req.params.id);
    const { role, status, emailVerified } = req.body ?? {};
    const target = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE id = ?', [targetId]);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบบัญชีสมาชิก' });
      return;
    }

    if (role === 'user' || role === 'admin') {
      const roleRow = await db.queryOne<{ id: number }>('SELECT id FROM roles WHERE name = ?', [role]);
      if (roleRow) {
        await db.execute('UPDATE users SET role_id = ? WHERE id = ?', [roleRow.id, targetId]);
      }
    }
    if (status === 'active' || status === 'suspended') {
      await db.execute('UPDATE users SET status = ? WHERE id = ?', [status, targetId]);
    }
    if (typeof emailVerified === 'boolean') {
      await db.execute('UPDATE users SET email_verified = ? WHERE id = ?', [emailVerified ? 1 : 0, targetId]);
    }

    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_USER_UPDATED',
      targetType: 'user',
      targetId,
      ipAddress: getClientIp(req),
      details: { role, status, emailVerified },
    });

    res.json({ ok: true, message: 'อัปเดตข้อมูลสมาชิกสำเร็จ' });
  });

  app.get('/api/admin/plans', authMiddleware, requireAdmin, async (_req, res) => {
    const rows = await db.query<PlanRow>('SELECT * FROM plans ORDER BY sort_order ASC, id ASC');
    res.json({ plans: rows.map(sanitizePlan) });
  });

  app.post('/api/admin/plans', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const b = req.body ?? {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    const slug = (typeof b.slug === 'string' && b.slug.trim() ? b.slug.trim() : name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
      .replace(/^-|-$/g, '') || `plan-${Date.now()}`;
    const cpuCores = Number(b.cpu_cores);
    const ramGb = Number(b.ram_gb);
    const storageGb = Number(b.storage_gb);
    const monthlyPrice = Number(b.monthly_price);
    const yearlyPrice = Number(b.yearly_price);

    if (!name || cpuCores < 1 || ramGb < 1 || storageGb < 10 || monthlyPrice <= 0 || yearlyPrice <= 0) {
      res.status(400).json({ error: 'กรุณากรอกข้อมูลสเปคและราคาแพ็กเกจให้ครบถ้วนและถูกต้อง' });
      return;
    }

    const supportedOs = Array.isArray(b.supported_os) && b.supported_os.length > 0
      ? b.supported_os
      : ['Ubuntu 24.04 LTS', 'Debian 12', 'Rocky Linux 9'];

    const inserted = await db.execute(
      `INSERT INTO plans (
        slug, name, target_audience, description, cpu_cores, ram_gb, storage_gb,
        storage_type, bandwidth_tb, ipv4_count, ddos_protection_gbps, supported_os,
        monthly_price, yearly_price, is_customizable, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slug,
        name,
        typeof b.target_audience === 'string' && b.target_audience.trim() ? b.target_audience.trim() : 'สำหรับงาน Cloud ทั่วไป',
        typeof b.description === 'string' && b.description.trim() ? b.description.trim() : 'Cloud VPS ประสิทธิภาพสูง NVMe Gen4',
        cpuCores,
        ramGb,
        storageGb,
        b.storage_type === 'SSD' ? 'SSD' : 'NVMe',
        Number(b.bandwidth_tb || 5),
        Number(b.ipv4_count || 1),
        Number(b.ddos_protection_gbps || 100),
        JSON.stringify(supportedOs),
        monthlyPrice,
        yearlyPrice,
        b.is_customizable ? 1 : 0,
        b.is_active === false ? 0 : 1,
        Number(b.sort_order || 10),
      ]
    );

    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_PLAN_CREATED',
      targetType: 'plan',
      targetId: inserted.insertId,
      ipAddress: getClientIp(req),
      details: { name, monthlyPrice, yearlyPrice },
    });

    res.status(201).json({ ok: true, id: inserted.insertId, message: 'สร้างแพ็กเกจ VPS ใหม่สำเร็จ' });
  });

  app.patch('/api/admin/plans/:id', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const planId = Number(req.params.id);
    const existing = await db.queryOne<PlanRow>('SELECT * FROM plans WHERE id = ?', [planId]);
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบแพ็กเกจนี้' });
      return;
    }

    const b = req.body ?? {};
    const supportedOs = Array.isArray(b.supported_os)
      ? JSON.stringify(b.supported_os)
      : existing.supported_os;

    await db.execute(
      `UPDATE plans SET
        name = ?, target_audience = ?, description = ?, cpu_cores = ?, ram_gb = ?, storage_gb = ?,
        storage_type = ?, bandwidth_tb = ?, ipv4_count = ?, ddos_protection_gbps = ?, supported_os = ?,
        monthly_price = ?, yearly_price = ?, is_customizable = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        typeof b.name === 'string' ? b.name.trim() : existing.name,
        typeof b.target_audience === 'string' ? b.target_audience.trim() : existing.target_audience,
        typeof b.description === 'string' ? b.description.trim() : existing.description,
        b.cpu_cores !== undefined ? Number(b.cpu_cores) : existing.cpu_cores,
        b.ram_gb !== undefined ? Number(b.ram_gb) : existing.ram_gb,
        b.storage_gb !== undefined ? Number(b.storage_gb) : existing.storage_gb,
        b.storage_type === 'SSD' || b.storage_type === 'NVMe' ? b.storage_type : existing.storage_type,
        b.bandwidth_tb !== undefined ? Number(b.bandwidth_tb) : existing.bandwidth_tb,
        b.ipv4_count !== undefined ? Number(b.ipv4_count) : existing.ipv4_count,
        b.ddos_protection_gbps !== undefined ? Number(b.ddos_protection_gbps) : existing.ddos_protection_gbps,
        supportedOs,
        b.monthly_price !== undefined ? Number(b.monthly_price) : existing.monthly_price,
        b.yearly_price !== undefined ? Number(b.yearly_price) : existing.yearly_price,
        b.is_customizable !== undefined ? (b.is_customizable ? 1 : 0) : existing.is_customizable,
        b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
        planId,
      ]
    );

    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_PLAN_UPDATED',
      targetType: 'plan',
      targetId: planId,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'อัปเดตแพ็กเกจสำเร็จ' });
  });

  app.delete('/api/admin/plans/:id', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const planId = Number(req.params.id);
    const refs = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM orders WHERE plan_id = ?', [planId]);
    if (Number(refs?.cnt ?? 0) > 0) {
      await db.execute('UPDATE plans SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [planId]);
      await logActivity(db, {
        actorUserId: req.user!.id,
        actorRole: 'admin',
        action: 'ADMIN_PLAN_DISABLED',
        targetType: 'plan',
        targetId: planId,
        ipAddress: getClientIp(req),
        details: { reason: 'Referenced by existing orders' },
      });
      res.json({ ok: true, disabledInstead: true, message: 'แพ็กเกจนี้มีประวัติคำสั่งซื้อ ระบบได้ปิดการใช้งานแทนการลบถาวร' });
      return;
    }

    await db.execute('DELETE FROM plans WHERE id = ?', [planId]);
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_PLAN_DELETED',
      targetType: 'plan',
      targetId: planId,
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true, message: 'ลบแพ็กเกจสำเร็จ' });
  });

  app.get('/api/admin/vps', authMiddleware, requireAdmin, async (_req, res) => {
    const rows = await db.query(
      `SELECT v.*, u.full_name AS owner_name, u.email AS owner_email, p.name AS plan_name, s.name AS server_name
       FROM vps_instances v
       JOIN users u ON u.id = v.user_id
       JOIN plans p ON p.id = v.plan_id
       LEFT JOIN servers s ON s.id = v.server_id
       ORDER BY v.id DESC`
    );
    res.json({ vps: rows, proxmox: getProxmoxStatus() });
  });

  app.patch('/api/admin/vps/:id', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const vpsId = Number(req.params.id);
    const { ipAddress, proxmoxVmid, status, serverId } = req.body ?? {};
    const existing = await db.queryOne<{ id: number }>('SELECT id FROM vps_instances WHERE id = ?', [vpsId]);
    if (!existing) {
      res.status(404).json({ error: 'ไม่พบเครื่อง VPS' });
      return;
    }

    await db.execute(
      `UPDATE vps_instances SET
        ip_address = COALESCE(?, ip_address),
        proxmox_vmid = COALESCE(?, proxmox_vmid),
        status = COALESCE(?, status),
        server_id = COALESCE(?, server_id),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        typeof ipAddress === 'string' && ipAddress.trim() ? ipAddress.trim() : null,
        proxmoxVmid !== undefined && proxmoxVmid !== null && proxmoxVmid !== '' ? Number(proxmoxVmid) : null,
        ['pending_provisioning', 'running', 'stopped', 'suspended', 'terminated'].includes(status) ? status : null,
        serverId ? Number(serverId) : null,
        vpsId,
      ]
    );

    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_VPS_UPDATED',
      targetType: 'vps',
      targetId: vpsId,
      ipAddress: getClientIp(req),
      details: { ipAddress, proxmoxVmid, status },
    });

    res.json({ ok: true, message: 'อัปเดตข้อมูล VPS สำเร็จ' });
  });

  app.get('/api/admin/orders', authMiddleware, requireAdmin, async (_req, res) => {
    const orders = await db.query(
      `SELECT o.*, u.full_name AS customer_name, u.email AS customer_email, p.name AS plan_name
       FROM orders o
       JOIN users u ON u.id = o.user_id
       JOIN plans p ON p.id = o.plan_id
       ORDER BY o.id DESC`
    );
    const payments = await db.query(
      `SELECT pay.*, u.email AS customer_email
       FROM payments pay
       JOIN users u ON u.id = pay.user_id
       ORDER BY pay.id DESC`
    );
    res.json({ orders, payments });
  });

  app.patch('/api/admin/orders/:id', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const orderId = Number(req.params.id);
    const { status } = req.body ?? {};
    const validStatuses = ['pending_payment', 'paid', 'pending_provisioning', 'active', 'cancelled', 'refunded'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'สถานะคำสั่งซื้อไม่ถูกต้อง' });
      return;
    }

    await db.execute('UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, orderId]);
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_ORDER_STATUS_UPDATED',
      targetType: 'order',
      targetId: orderId,
      ipAddress: getClientIp(req),
      details: { status },
    });

    res.json({ ok: true, message: 'อัปเดตสถานะคำสั่งซื้อสำเร็จ' });
  });

  app.get('/api/admin/wallets', authMiddleware, requireAdmin, async (_req, res) => {
    const transactions = await db.query(
      `SELECT wt.*, u.full_name AS customer_name, u.email AS customer_email
       FROM wallet_transactions wt
       JOIN users u ON u.id = wt.user_id
       ORDER BY wt.id DESC LIMIT 100`
    );
    res.json({ transactions, integrations: getIntegrationsStatus() });
  });

  app.post('/api/admin/wallets/requests/:txId/approve', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const txId = Number(req.params.txId);
    try {
      await db.transaction(async (tx) => {
        const reqRow = await tx.queryOne<{
          id: number;
          wallet_id: number;
          user_id: number;
          amount: number;
          status: string;
          reference_code: string | null;
        }>("SELECT * FROM wallet_transactions WHERE id = ? AND tx_type = 'topup_request'", [txId]);

        if (!reqRow) throw new Error('NOT_FOUND');
        if (reqRow.status !== 'pending') throw new Error('ALREADY_PROCESSED');

        const wallet = await tx.queryOne<{ id: number; balance: number }>('SELECT id, balance FROM wallets WHERE id = ?', [
          reqRow.wallet_id,
        ]);
        if (!wallet) throw new Error('WALLET_MISSING');

        const newBalance = Number((Number(wallet.balance) + Number(reqRow.amount)).toFixed(2));
        await tx.execute('UPDATE wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
          newBalance,
          wallet.id,
        ]);
        await tx.execute(
          `UPDATE wallet_transactions
           SET status = 'completed', tx_type = 'topup_credit', balance_after = ?, approved_by = ?
           WHERE id = ?`,
          [newBalance, req.user!.id, txId]
        );
        await tx.execute(
          `INSERT INTO notifications (user_id, title, message, level) VALUES (?, ?, ?, 'success')`,
          [
            reqRow.user_id,
            'อนุมัติเติมเงิน Wallet สำเร็จ',
            `ยอดเงิน ฿${Number(reqRow.amount).toLocaleString()} (อ้างอิง ${reqRow.reference_code || '-'}) ถูกเพิ่มเข้า Wallet ของคุณแล้ว`,
          ]
        );
        await logActivity(tx, {
          actorUserId: req.user!.id,
          actorRole: 'admin',
          action: 'ADMIN_TOPUP_APPROVED',
          targetType: 'wallet_transaction',
          targetId: txId,
          ipAddress: getClientIp(req),
          details: { userId: reqRow.user_id, amount: reqRow.amount, newBalance },
        });
      });

      res.json({ ok: true, message: 'อนุมัติรายการเติมเงินและปรับยอด Wallet สำเร็จ' });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'ไม่พบคำขอเติมเงินนี้' });
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_PROCESSED') {
        res.status(409).json({ error: 'รายการนี้ถูกดำเนินการไปแล้ว' });
        return;
      }
      throw err;
    }
  });

  app.post('/api/admin/wallets/requests/:txId/reject', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const txId = Number(req.params.txId);
    const reqRow = await db.queryOne<{ id: number; user_id: number; status: string }>(
      "SELECT id, user_id, status FROM wallet_transactions WHERE id = ? AND tx_type = 'topup_request'",
      [txId]
    );
    if (!reqRow) {
      res.status(404).json({ error: 'ไม่พบคำขอเติมเงินนี้' });
      return;
    }
    if (reqRow.status !== 'pending') {
      res.status(409).json({ error: 'รายการนี้ถูกดำเนินการไปแล้ว' });
      return;
    }

    await db.execute(`UPDATE wallet_transactions SET status = 'rejected', approved_by = ? WHERE id = ?`, [
      req.user!.id,
      txId,
    ]);
    await db.execute(
      `INSERT INTO notifications (user_id, title, message, level) VALUES (?, ?, ?, 'error')`,
      [reqRow.user_id, 'คำขอเติมเงินถูกปฏิเสธ', 'กรุณาตรวจสอบสลิปหรือติดต่อฝ่ายสนับสนุน']
    );
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_TOPUP_REJECTED',
      targetType: 'wallet_transaction',
      targetId: txId,
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, message: 'ปฏิเสธคำขอเติมเงินแล้ว' });
  });

  app.post('/api/admin/wallets/:userId/refund', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const targetUserId = Number(req.params.userId);
    const { amount, reason, orderId } = req.body ?? {};
    const numAmount = Number(amount);

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      res.status(400).json({ error: 'กรุณาระบุจำนวนเงินคืนที่มากกว่า 0' });
      return;
    }

    await db.transaction(async (tx) => {
      const wallet = await tx.queryOne<{ id: number; balance: number }>(
        'SELECT id, balance FROM wallets WHERE user_id = ?',
        [targetUserId]
      );
      if (!wallet) throw new Error('WALLET_NOT_FOUND');

      const newBalance = Number((Number(wallet.balance) + numAmount).toFixed(2));
      await tx.execute('UPDATE wallets SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
        newBalance,
        wallet.id,
      ]);

      const refCode = `REF-${Date.now().toString().slice(-6)}`;
      await tx.execute(
        `INSERT INTO wallet_transactions (wallet_id, user_id, tx_type, amount, balance_after, status, reference_code, description, approved_by)
         VALUES (?, ?, 'refund_credit', ?, ?, 'completed', ?, ?, ?)`,
        [
          wallet.id,
          targetUserId,
          numAmount,
          newBalance,
          refCode,
          typeof reason === 'string' && reason.trim() ? `Refund: ${reason.trim()}` : 'Admin Refund to Wallet',
          req.user!.id,
        ]
      );

      await tx.execute(
        `INSERT INTO payments (payment_ref, user_id, order_id, payment_type, method, amount, status)
         VALUES (?, ?, ?, 'refund', 'admin_refund', ?, 'refunded')`,
        [refCode, targetUserId, orderId ? Number(orderId) : null, numAmount]
      );

      if (orderId) {
        await tx.execute(`UPDATE orders SET status = 'refunded', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [
          Number(orderId),
        ]);
      }

      await tx.execute(
        `INSERT INTO notifications (user_id, title, message, level) VALUES (?, ?, ?, 'info')`,
        [
          targetUserId,
          'คืนเงินเข้า Wallet สำเร็จ',
          `ผู้ดูแลระบบได้คืนเงินจำนวน ฿${numAmount.toLocaleString()} เข้า Wallet ของคุณแล้ว`,
        ]
      );

      await logActivity(tx, {
        actorUserId: req.user!.id,
        actorRole: 'admin',
        action: 'ADMIN_WALLET_REFUND',
        targetType: 'wallet',
        targetId: wallet.id,
        ipAddress: getClientIp(req),
        details: { targetUserId, amount: numAmount, orderId: orderId || null, reason },
      });
    });

    res.json({ ok: true, message: 'ดำเนินการ Refund เข้า Wallet ของลูกค้าเรียบร้อยแล้ว' });
  });

  app.get('/api/admin/tickets', authMiddleware, requireAdmin, async (_req, res) => {
    const tickets = await db.query(
      `SELECT t.*, u.full_name AS customer_name, u.email AS customer_email
       FROM support_tickets t
       JOIN users u ON u.id = t.user_id
       ORDER BY t.id DESC`
    );
    res.json({ tickets });
  });

  app.patch('/api/admin/tickets/:id/status', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const ticketId = Number(req.params.id);
    const { status } = req.body ?? {};
    if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      res.status(400).json({ error: 'สถานะ Ticket ไม่ถูกต้อง' });
      return;
    }
    await db.execute('UPDATE support_tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      status,
      ticketId,
    ]);
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_TICKET_STATUS',
      targetType: 'support_ticket',
      targetId: ticketId,
      ipAddress: getClientIp(req),
      details: { status },
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/servers', authMiddleware, requireAdmin, async (_req, res) => {
    const servers = await db.query('SELECT * FROM servers ORDER BY id ASC');
    res.json({ servers, proxmox: getProxmoxStatus() });
  });

  app.post('/api/admin/proxmox/test', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const result = await testProxmoxConnection();
    await db.execute(`UPDATE servers SET status = ?, last_checked_at = CURRENT_TIMESTAMP`, [
      result.ok ? 'connected' : 'not_connected',
    ]);
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_PROXMOX_TEST',
      targetType: 'proxmox',
      ipAddress: getClientIp(req),
      details: { ok: result.ok, code: result.code },
    });
    res.status(result.ok ? 200 : 503).json(result);
  });

  app.get('/api/admin/settings', authMiddleware, requireAdmin, async (_req, res) => {
    const rows = await db.query<{ setting_key: string; setting_value: string }>(
      'SELECT setting_key, setting_value FROM site_settings'
    );
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.setting_key] = r.setting_value;
    res.json({ settings });
  });

  app.patch('/api/admin/settings', authMiddleware, requireAdmin, async (req: AuthRequest, res) => {
    const updates = req.body ?? {};
    const allowedKeys = ['site_name', 'support_email', 'support_line', 'currency', 'maintenance_mode', 'datacenter_notice'];
    for (const key of allowedKeys) {
      if (typeof updates[key] === 'string') {
        await db.execute(
          `INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)
           ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP`,
          [key, updates[key].trim()]
        ).catch(async () => {
          // MySQL syntax fallback if running against MySQL
          await db.execute(
            `INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
            [key, updates[key].trim()]
          );
        });
      }
    }
    await logActivity(db, {
      actorUserId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_SETTINGS_UPDATED',
      targetType: 'site_settings',
      ipAddress: getClientIp(req),
      details: updates,
    });
    res.json({ ok: true, message: 'บันทึกการตั้งค่าระบบสำเร็จ' });
  });

  app.get('/api/admin/activity-logs', authMiddleware, requireAdmin, async (_req, res) => {
    const logs = await db.query(
      `SELECT l.*, u.email AS actor_email, u.full_name AS actor_name
       FROM activity_logs l
       LEFT JOIN users u ON u.id = l.actor_user_id
       ORDER BY l.id DESC LIMIT 100`
    );
    res.json({ logs });
  });

  // =========================================================================
  // VITE / STATIC SERVING ON PORT 3000
  // =========================================================================
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`PLUS VPS server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PLUS VPS server:', err);
  process.exit(1);
});
