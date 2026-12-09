import { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { apiFetch, ApiError, setAuthToken } from '../api';
import type { SystemHealth, UserProfile } from '../types';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'admin-bootstrap';

interface AuthViewProps {
  initialMode?: AuthMode;
  health: SystemHealth | null;
  onBackHome: () => void;
  onAuthenticated: (user: UserProfile, extraNotice?: string) => void;
}

export function AuthView({
  initialMode = 'login',
  health,
  onBackHome,
  onAuthenticated,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const adminSetupAvailable = health ? !health.adminExists : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await apiFetch<{
          token: string;
          user: UserProfile;
          emailVerification?: { message: string; sessionVerifyToken?: string };
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, phone, company }),
        });
        setAuthToken(res.token);
        const notice = res.emailVerification?.sessionVerifyToken
          ? `${res.emailVerification.message} (รหัสยืนยัน: ${res.emailVerification.sessionVerifyToken})`
          : res.emailVerification?.message;
        onAuthenticated(res.user, notice);
      } else if (mode === 'admin-bootstrap') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, passcode }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user, 'สร้างบัญชีผู้ดูแลระบบเริ่มต้นเรียบร้อยแล้ว');
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfoMessage(res.message);
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        setInfoMessage(res.message);
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060913] flex flex-col justify-center px-4 py-12 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[380px] rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-600/15 to-purple-600/20 blur-3xl"
      />

      <div className="w-full max-w-md mx-auto relative z-10">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับหน้าหลัก
          </button>
          <span className="text-lg font-bold tracking-tight text-white">PLUS VPS</span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0B1120]/90 backdrop-blur-md p-6 sm:p-8 shadow-2xl">
          {/* Mode Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#060913] border border-white/10 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              สมัครสมาชิก
            </button>
            {adminSetupAvailable && (
              <button
                type="button"
                onClick={() => {
                  setMode('admin-bootstrap');
                  setError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'admin-bootstrap' ? 'bg-indigo-600 text-white' : 'text-indigo-300 hover:text-white'
                }`}
              >
                ตั้งค่า Admin แรก
              </button>
            )}
          </div>

          <div className="mb-6">
            <h1 className="text-xl font-bold text-white">
              {mode === 'login' && 'เข้าสู่ระบบบัญชี PLUS VPS'}
              {mode === 'register' && 'สร้างบัญชีลูกค้าใหม่'}
              {mode === 'admin-bootstrap' && 'ตั้งค่าบัญชีผู้ดูแลระบบเริ่มต้น'}
              {mode === 'forgot' && 'กู้คืนรหัสผ่าน'}
              {mode === 'reset' && 'ตั้งรหัสผ่านใหม่'}
            </h1>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              {mode === 'login' && 'จัดการเครื่อง VPS, Wallet และประวัติคำสั่งซื้อของคุณ'}
              {mode === 'register' && 'สมัครสมาชิกฟรี พร้อมระบบ Wallet และ Dashboard จัดการ Cloud VPS'}
              {mode === 'admin-bootstrap' &&
                'ยังไม่มีบัญชี Admin ในระบบ กรอกข้อมูลเพื่อสร้างบัญชีผู้ดูแลระบบคนแรก (ล็อกอัตโนมัติหลังสร้างเสร็จ)'}
              {mode === 'forgot' && 'กรอกอีเมลที่ลงทะเบียนไว้เพื่อรับขั้นตอนรีเซ็ตรหัสผ่าน'}
              {mode === 'reset' && 'กรอกโทเคนรีเซ็ตรหัสผ่านและรหัสผ่านใหม่'}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs text-blue-200">
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'register' || mode === 'admin-bootstrap') && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300 mb-1.5">
                  ชื่อ-นามสกุล
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="สมชาย ใจดี"
                  className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  อีเมล
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                    เบอร์โทรศัพท์ (ไม่บังคับ)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08x-xxx-xxxx"
                    className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="auth-company" className="block text-xs font-medium text-slate-300 mb-1.5">
                    บริษัท / องค์กร (ไม่บังคับ)
                  </label>
                  <input
                    id="auth-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Plus Tech Co., Ltd."
                    className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label htmlFor="auth-reset-token" className="block text-xs font-medium text-slate-300 mb-1.5">
                  โทเคนรีเซ็ตรหัสผ่าน
                </label>
                <input
                  id="auth-reset-token"
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white font-mono focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                  {mode === 'reset' ? 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'รหัสผ่าน'}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {mode === 'admin-bootstrap' && health?.envPasscodeConfigured && (
              <div>
                <label htmlFor="auth-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                  รหัสยืนยัน ADMIN_BOOTSTRAP_PASSCODE
                </label>
                <input
                  id="auth-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 py-3 px-4 text-sm font-semibold text-white transition-all"
            >
              {mode === 'login' && <KeyRound className="w-4 h-4" />}
              {mode === 'register' && <UserPlus className="w-4 h-4" />}
              {mode === 'admin-bootstrap' && <ShieldCheck className="w-4 h-4" />}
              {loading
                ? 'กำลังตรวจสอบ...'
                : mode === 'login'
                  ? 'เข้าสู่ระบบ'
                  : mode === 'register'
                    ? 'สมัครสมาชิก'
                    : mode === 'admin-bootstrap'
                      ? 'สร้างบัญชี Admin เริ่มต้น'
                      : mode === 'forgot'
                        ? 'ส่งคำขอกู้คืนรหัสผ่าน'
                        : 'บันทึกรหัสผ่านใหม่'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                  }}
                  className="hover:text-blue-400 transition-colors"
                >
                  ลืมรหัสผ่าน?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                  }}
                  className="hover:text-blue-400 transition-colors"
                >
                  มีโทเคนรีเซ็ตแล้ว?
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="hover:text-blue-400 transition-colors"
              >
                กลับไปหน้าเข้าสู่ระบบ
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
