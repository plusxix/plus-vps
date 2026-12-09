import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, HardDrive, Server, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiError } from '../api';
import {
  calculateOrderPrice,
  formatTHB,
  isValidHostname,
  type BillingCycle,
  type CustomSpecInput,
} from '../utils/pricing';
import type { Plan, ProxmoxStatus } from '../types';

interface CustomerOrderViewProps {
  plans: Plan[];
  initialPlan: Plan | null;
  initialCycle: BillingCycle;
  walletBalance: number;
  proxmoxStatus: ProxmoxStatus | null;
  onGoToWallet: () => void;
  onOrderSuccess: (result: { orderNumber: string; vpsId: number; newBalance: number; message: string }) => void;
}

export function CustomerOrderView({
  plans,
  initialPlan,
  initialCycle,
  walletBalance,
  proxmoxStatus,
  onGoToWallet,
  onOrderSuccess,
}: CustomerOrderViewProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<number>(initialPlan?.id ?? plans[0]?.id ?? 0);
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0];

  const [billingCycle, setBillingCycle] = useState<BillingCycle>(initialCycle);
  const [osTemplate, setOsTemplate] = useState<string>(
    selectedPlan?.supported_os[0] || 'Ubuntu 24.04 LTS'
  );
  const [hostname, setHostname] = useState<string>('app-server-01');
  const [customSpecs, setCustomSpecs] = useState<CustomSpecInput>({
    cpu_cores: selectedPlan?.cpu_cores ?? 12,
    ram_gb: selectedPlan?.ram_gb ?? 32,
    storage_gb: selectedPlan?.storage_gb ?? 500,
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<{
    orderNumber: string;
    vpsId: number;
    newBalance: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (initialPlan) {
      setSelectedPlanId(initialPlan.id);
      setOsTemplate(initialPlan.supported_os[0] || 'Ubuntu 24.04 LTS');
      setCustomSpecs({
        cpu_cores: initialPlan.cpu_cores,
        ram_gb: initialPlan.ram_gb,
        storage_gb: initialPlan.storage_gb,
      });
    }
  }, [initialPlan]);

  if (!selectedPlan) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-8 text-center text-sm text-slate-400">
        ยังไม่มีแพ็กเกจ VPS ที่เปิดใช้งานในขณะนี้
      </div>
    );
  }

  const pricing = calculateOrderPrice(selectedPlan, billingCycle, customSpecs);
  const hostnameValid = isValidHostname(hostname);
  const enoughBalance = walletBalance >= pricing.totalAmount;

  const handlePlanChange = (plan: Plan) => {
    setSelectedPlanId(plan.id);
    setOsTemplate(plan.supported_os[0] || 'Ubuntu 24.04 LTS');
    setCustomSpecs({
      cpu_cores: plan.cpu_cores,
      ram_gb: plan.ram_gb,
      storage_gb: plan.storage_gb,
    });
    setErrorMsg(null);
    setCompletedResult(null);
  };

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostnameValid) {
      setErrorMsg('กรุณาระบุ Hostname ให้ถูกต้อง (เช่น api-prod-01)');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        orderNumber: string;
        vpsId: number;
        newBalance: number;
        message: string;
      }>('/api/customer/orders', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.id,
          billingCycle,
          osTemplate,
          hostname: hostname.trim().toLowerCase(),
          customSpecs: selectedPlan.is_customizable ? customSpecs : undefined,
        }),
      });
      setCompletedResult(res);
      onOrderSuccess(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'เกิดข้อผิดพลาดในการสร้างคำสั่งซื้อ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleConfirmOrder} className="space-y-6">
      {/* Header & Billing Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">สั่งซื้อและปรับแต่งสเปค Cloud VPS</h2>
          <p className="text-xs text-slate-400 mt-1">
            เลือกแพ็กเกจ ปรับแต่งสเปค เลือกระบบปฏิบัติการ และชำระเงินจาก Wallet ได้ในหน้าเดียว
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#0B1120] border border-white/10 self-start">
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              billingCycle === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            รายเดือน
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('yearly')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              billingCycle === 'yearly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            รายปี · ประหยัด 20%
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
          <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p>{errorMsg}</p>
            {!enoughBalance && (
              <button
                type="button"
                onClick={onGoToWallet}
                className="mt-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 underline"
              >
                ไปหน้าเติมเงิน Wallet →
              </button>
            )}
          </div>
        </div>
      )}

      {completedResult && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">ทำรายการสั่งซื้อสำเร็จ ({completedResult.orderNumber})</p>
            <p className="text-xs mt-1">{completedResult.message}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Plan Selection + Custom Sliders + OS & Hostname */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Plan Grid */}
          <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">1. เลือกแพ็กเกจ VPS</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {plans.map((p) => {
                const isSelected = p.id === selectedPlan.id;
                const price = billingCycle === 'yearly' ? p.yearly_price : p.monthly_price;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePlanChange(p)}
                    className={`text-left p-4 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-white/10 bg-[#060913] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white text-sm">{p.name}</span>
                      <span className="font-mono-num text-sm font-bold text-blue-400">
                        ฿{formatTHB(price)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{p.target_audience}</p>
                    <div className="text-xs text-slate-300 font-mono-num mt-2 pt-2 border-t border-white/10">
                      {p.cpu_cores} vCPU · {p.ram_gb} GB RAM · {p.storage_gb} GB {p.storage_type}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedPlan.is_customizable && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-4 mt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">ปรับแต่งสเปคเพิ่มเติม</span>
                  <span className="text-xs font-mono-num text-indigo-300">
                    +฿{formatTHB(pricing.addonMonthly)}/เดือน
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300 flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-blue-400" />
                      CPU ({customSpecs.cpu_cores} vCPU)
                    </span>
                    <input
                      type="range"
                      min={selectedPlan.cpu_cores}
                      max={64}
                      step={2}
                      value={customSpecs.cpu_cores}
                      onChange={(e) =>
                        setCustomSpecs((prev) => ({ ...prev, cpu_cores: Number(e.target.value) }))
                      }
                      className="w-full accent-blue-500"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300 flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 text-indigo-400" />
                      RAM ({customSpecs.ram_gb} GB)
                    </span>
                    <input
                      type="range"
                      min={selectedPlan.ram_gb}
                      max={256}
                      step={4}
                      value={customSpecs.ram_gb}
                      onChange={(e) =>
                        setCustomSpecs((prev) => ({ ...prev, ram_gb: Number(e.target.value) }))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-slate-300 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-purple-400" />
                      NVMe ({customSpecs.storage_gb} GB)
                    </span>
                    <input
                      type="range"
                      min={selectedPlan.storage_gb}
                      max={2000}
                      step={50}
                      value={customSpecs.storage_gb}
                      onChange={(e) =>
                        setCustomSpecs((prev) => ({ ...prev, storage_gb: Number(e.target.value) }))
                      }
                      className="w-full accent-purple-500"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 2. OS & Hostname */}
          <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">2. ระบบปฏิบัติการ & ชื่อเครื่อง (OS & Hostname)</h3>

            <div>
              <span className="block text-xs text-slate-400 mb-2">เลือกระบบปฏิบัติการ</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {selectedPlan.supported_os.map((os) => (
                  <button
                    key={os}
                    type="button"
                    onClick={() => setOsTemplate(os)}
                    className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors ${
                      osTemplate === os
                        ? 'border-blue-500 bg-blue-500/15 text-white'
                        : 'border-white/10 bg-[#060913] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {os}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="inline-vps-hostname" className="block text-xs text-slate-300 mb-1.5">
                Hostname ของเครื่อง VPS
              </label>
              <input
                id="inline-vps-hostname"
                type="text"
                required
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                placeholder="เช่น api-prod-01"
                className="w-full rounded-xl border border-white/15 bg-[#060913] px-3.5 py-2.5 text-sm text-white font-mono focus:border-blue-500 focus:outline-none"
              />
              {!hostnameValid && (
                <p className="text-xs text-red-400 mt-1">
                  ใช้ตัวอักษรภาษาอังกฤษพิมพ์เล็ก ตัวเลข หรือขีดกลาง (-) ความยาว 3–63 ตัวอักษร
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Order Summary & Checkout */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#0B1120] p-5 space-y-4 sticky top-24">
            <h3 className="text-sm font-semibold text-white">3. สรุปคำสั่งซื้อ</h3>

            <dl className="space-y-2.5 text-xs border-b border-white/10 pb-4">
              <div className="flex justify-between">
                <dt className="text-slate-400">แพ็กเกจ</dt>
                <dd className="text-white font-semibold">{selectedPlan.name}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">สเปค</dt>
                <dd className="text-slate-200 font-mono-num">
                  {pricing.cpuCores}C · {pricing.ramGb}G · {pricing.storageGb}G
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">ระบบ OS</dt>
                <dd className="text-slate-200">{osTemplate}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">Hostname</dt>
                <dd className="text-slate-200 font-mono">{hostname || '-'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">รอบบิล</dt>
                <dd className="text-slate-200">{billingCycle === 'yearly' ? 'รายปี (12 เดือน)' : 'รายเดือน (1 เดือน)'}</dd>
              </div>
              {pricing.yearlySavings > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <dt>ประหยัดรายปี</dt>
                  <dd className="font-mono-num">-฿{formatTHB(pricing.yearlySavings)}</dd>
                </div>
              )}
            </dl>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">ยอดชำระสุทธิ</span>
                <span className="text-xl font-bold text-blue-400 font-mono-num">
                  ฿{formatTHB(pricing.totalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">ยอดเงิน Wallet ของคุณ</span>
                <span className={`font-mono-num font-semibold ${enoughBalance ? 'text-emerald-400' : 'text-red-400'}`}>
                  ฿{formatTHB(walletBalance)}
                </span>
              </div>
            </div>

            {proxmoxStatus && !proxmoxStatus.connected && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{proxmoxStatus.message}</span>
              </div>
            )}

            {enoughBalance ? (
              <button
                type="submit"
                disabled={submitting || !hostnameValid}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-sm font-semibold text-white transition-all"
              >
                {submitting ? 'กำลังดำเนินการ...' : `ยืนยันชำระเงิน ฿${formatTHB(pricing.totalAmount)}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToWallet}
                className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white transition-colors"
              >
                ยอดเงินไม่พอ · ไปเติมเงิน Wallet
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
