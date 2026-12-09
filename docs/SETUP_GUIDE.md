# PLUS VPS — คู่มือติดตั้งและตั้งค่าระบบ (Installation & Setup Guide)

## 1. สถาปัตยกรรมระบบ (System Architecture)
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (Vite SPA)
- **Backend**: Node.js + Express REST API (`server.ts`)
- **Database**: MySQL 8.0+ (Production via `mysql2`) และ SQLite (`node:sqlite` สำหรับ local development / preview)
- **Virtualization**: Proxmox VE REST API (`/api2/json`)
- **Reverse Proxy**: Nginx (`nginx/plus-vps.conf`)

---

## 2. ความต้องการของระบบ (Prerequisites)
- Linux VPS (Ubuntu 22.04 / 24.04 LTS หรือ Debian 12)
- Node.js v22+ และ npm
- MySQL 8.0+ หรือ MariaDB 10.6+
- Nginx และ Certbot (สำหรับ HTTPS)
- Proxmox VE Server (สำหรับสั่งงานและสร้าง VPS จริง)

---

## 3. การติดตั้งฐานข้อมูล MySQL
1. เข้าสู่ MySQL และสร้างฐานข้อมูลจากไฟล์ `database/schema.sql`:
   ```bash
   mysql -u root -p < database/schema.sql
   ```
2. สร้างผู้ใช้งาน MySQL เฉพาะสำหรับแอปพลิเคชัน:
   ```sql
   CREATE USER 'plus_vps'@'127.0.0.1' IDENTIFIED BY 'YOUR_STRONG_PASSWORD';
   GRANT ALL PRIVILEGES ON plus_vps.* TO 'plus_vps'@'127.0.0.1';
   FLUSH PRIVILEGES;
   ```

---

## 4. การตั้งค่า Environment Variables (`.env`)
คัดลอกไฟล์ `.env.example` เป็น `.env` แล้วกรอกค่าจริง:
```bash
cp .env.example .env
```
ค่าสำคัญที่ต้องกำหนด:
- `DB_DRIVER=mysql` พร้อม `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
- `SESSION_SECRET`: สุ่มคีย์ยาวอย่างน้อย 32 ตัวอักษร (`openssl rand -hex 32`)
- `ADMIN_BOOTSTRAP_PASSCODE`: รหัสผ่านสำหรับสร้างบัญชี Admin แรก (หากไม่ตั้งค่า สามารถสมัคร Admin แรกผ่านหน้า `/admin-setup` ได้ 1 ครั้ง)
- **Proxmox VE API**:
  - `PROXMOX_HOST=https://pve.yourdomain.com:8006`
  - `PROXMOX_NODE=pve-bkk-01`
  - `PROXMOX_TOKEN_ID=root@pam!plusvps`
  - `PROXMOX_TOKEN_SECRET=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`
- **Payment Gateway / PromptPay**:
  - `PAYMENT_GATEWAY_PROVIDER=omise` (หรือ `stripe`)
  - `PAYMENT_GATEWAY_API_KEY=...`
  - `PROMPTPAY_ID=...`

> **หมายเหตุสำคัญ**: หากยังไม่ได้ตั้งค่า Proxmox VE API หรือ Payment Gateway ระบบจะแสดงสถานะ **"ยังไม่ได้เชื่อมต่อ"** อย่างชัดเจน และจะไม่จำลองผลสำเร็จปลอม

---

## 5. การติดตั้งและรันแอปพลิเคชัน
```bash
npm install
npm run build
npm run dev   # สำหรับ development (หรือใช้ pm2 / systemd กับ node server.ts ใน production)
```

ตัวอย่าง systemd service (`/etc/systemd/system/plus-vps.service`):
```ini
[Unit]
Description=PLUS VPS Node.js Service
After=network.target mysql.service

[Service]
Type=simple
WorkingDirectory=/var/www/plus-vps
ExecStart=/usr/bin/npx tsx server.ts
Restart=always
Environment=NODE_ENV=production
EnvironmentFile=/var/www/plus-vps/.env

[Install]
WantedBy=multi-user.target
```

---

## 6. การตั้งค่า Nginx Reverse Proxy
คัดลอกไฟล์ `nginx/plus-vps.conf` ไปยัง `/etc/nginx/sites-available/plus-vps.conf` แก้ไข `server_name` และ path ของใบรับรอง SSL จากนั้นรัน:
```bash
sudo ln -s /etc/nginx/sites-available/plus-vps.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

---

## 7. การนำขึ้น GitHub และรันบน GitHub Pages (`github.io`)
โปรเจกต์ถูกตั้งค่าให้รองรับทั้งโหมด Full-Stack (Node.js + MySQL) และโหมด Static Hosting บน **GitHub Pages** (`base: './'` พร้อมโหมด Static Fallback ในเบราว์เซอร์):

1. สร้าง Repository บน GitHub แล้ว Push โค้ดขึ้น Branch `main`:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: PLUS VPS platform"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<REPO>.git
   git push -u origin main
   ```
2. เปิดใช้งาน GitHub Pages ที่ **Settings → Pages → Build and deployment → Source** เลือกอย่างใดอย่างหนึ่ง:
   - **GitHub Actions** *(แนะนำ)*: ระบบจะรัน `.github/workflows/deploy-pages.yml` เพื่อ Build และ Deploy ให้อัตโนมัติทุกครั้งที่ push
   - **Deploy from a branch**: เลือก Branch `main` และโฟลเดอร์ **`/docs`** *(ห้ามเลือก `/ (root)` เพราะไฟล์ `index.html` ที่ root ใช้สำหรับ Vite dev server ซึ่งเบราว์เซอร์ไม่สามารถรัน `.tsx` โดยตรงได้และจะขึ้นหน้าขาว)*
3. เปิดเว็บไซต์ได้ที่ `https://<USERNAME>.github.io/<REPO>/` (ในโหมด Static ระบบจะตรวจจับอัตโนมัติและแจ้งเตือนชัดเจนว่ายังไม่ได้เชื่อมต่อ Backend / Proxmox VE API / Payment Gateway)

