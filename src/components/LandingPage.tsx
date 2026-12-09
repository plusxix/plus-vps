import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Cpu,
  Globe,
  HardDrive,
  Menu,
  Network,
  Server,
  Shield,
  X,
} from 'lucide-react';
import { formatTHB, type BillingCycle } from '../utils/pricing';
import type { Plan, ProxmoxStatus, UserProfile } from '../types';
import heroDatacenterImg from '../assets/images/hero_datacenter_rack_1796802254953.jpg';
import infraFiberImg from '../assets/images/infra_fiber_network_1796802252556.jpg';

interface PublicServer {
  id: number;
  name: string;
  datacenter: string;
  location_code: string;
  network_uplink_gbps: number;
  status: string;
}

interface LandingPageProps {
  plans: Plan[];
  servers: PublicServer[];
  proxmox: ProxmoxStatus | null;
  siteSettings: Record<string, string>;
  user: UserProfile | null;
  billingCycle: BillingCycle;
  onChangeBillingCycle: (cycle: BillingCycle) => void;
  onSelectPlan: (plan: Plan) => void;
  onOpenAuth: (mode?: 'login' | 'register' | 'admin-bootstrap') => void;
  onOpenDashboard: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'PLUS VPS ใช้เทคโนโลยี Virtualization แบบใด และรองรับ OS อะไรบ้าง?',
    a: 'เราใช้ Proxmox VE (KVM Full Virtualization) แยกทรัพยากร CPU, RAM และพื้นที่ NVMe Gen4 RAID-10 ออกจากกันอย่างสมบูรณ์ รองรับ Ubuntu, Debian, AlmaLinux, Rocky Linux และ Windows Server รวมถึงสั่ง Reinstall OS ใหม่ได้เองผ่าน Dashboard',
  },
  {
    q: 'ระบบสั่งงานเครื่อง (Start / Stop / Restart / Reinstall) ทำงานอย่างไร?',
    a: 'Dashboard ของ PLUS VPS เชื่อมต่อตรงกับ Proxmox VE REST API พร้อมตรวจสอบสิทธิ์ความเป็นเจ้าของเครื่องทุกคำสั่ง หากระบบยังไม่ได้เชื่อมต่อ Proxmox VE Host จริง ระบบจะแจ้งสถานะอย่างตรงไปตรงมาและไม่จำลองผลลัพธ์ปลอม',
  },
  {
    q: 'สามารถปรับแต่งสเปค CPU, RAM และ SSD/NVMe เองได้หรือไม่?',
    a: 'ได้ แพ็กเกจ Enterprise Custom VPS รองรับการปรับเพิ่มจำนวน vCPU, RAM และพื้นที่ NVMe ได้ตามต้องการ และผู้ดูแลระบบยังสามารถสร้างแพ็กเกจแบบกำหนดเองเพิ่มเติมจากหลังบ้านได้ตลอดเวลา',
  },
  {
    q: 'การชำระเงินและเติมเงิน Wallet รองรับช่องทางใดบ้าง?',
    a: 'รองรับการตัดยอดอัตโนมัติผ่าน Wallet สำหรับสั่งซื้อและต่ออายุ VPS โดยมีระบบแจ้งโอนเงินรอผู้ดูแลตรวจสอบ และพร้อมเชื่อมต่อ Payment Gateway / PromptPay QR เมื่อกำหนดค่า API Key ของผู้ให้บริการ',
  },
  {
    q: 'Data Center ตั้งอยู่ที่ไหนและมีระบบป้องกัน DDoS หรือไม่?',
    a: 'เซิร์ฟเวอร์ตั้งอยู่ที่ Data Center มาตรฐาน Tier-III ในกรุงเทพฯ (CSLoxinfo) และสิงคโปร์ (Equinix SG3) พร้อมโครงข่าย BGP Multi-Homed 10 Gbps และระบบกรอง DDoS Protection สูงสุด 800 Gbps',
  },
];

export function LandingPage({
  plans,
  servers,
  proxmox,
  siteSettings,
  user,
  billingCycle,
  onChangeBillingCycle,
  onSelectPlan,
  onOpenAuth,
  onOpenDashboard,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [infraImgFailed, setInfraImgFailed] = useState(false);

  const siteName = siteSettings.site_name || 'PLUS VPS';
  const supportEmail = siteSettings.support_email || 'support@plusvps.co.th';
  const supportLine = siteSettings.support_line || '@plusvps';

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060913]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {siteName}
          </a>

          {/* Zone 2: 4 concise single-line links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => scrollToSection('plans')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              แพ็กเกจ
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('compare')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              เปรียบเทียบ
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('infrastructure')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              โครงสร้างพื้นฐาน
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              คำถามที่พบบ่อย
            </button>
          </nav>

          {/* Zone 3: 1 primary action (+ mobile menu button on small screens) */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-xs sm:text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
              >
                ไปยังแดชบอร์ด
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-xs sm:text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
              >
                เริ่มต้นใช้งาน
              </button>
            )}

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#0B1120] px-4 py-3 space-y-2">
            <button
              type="button"
              onClick={() => scrollToSection('plans')}
              className="block w-full text-left py-2 text-sm text-slate-200 hover:text-white"
            >
              แพ็กเกจ VPS
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('compare')}
              className="block w-full text-left py-2 text-sm text-slate-200 hover:text-white"
            >
              เปรียบเทียบแพ็กเกจ
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('infrastructure')}
              className="block w-full text-left py-2 text-sm text-slate-200 hover:text-white"
            >
              โครงสร้างพื้นฐาน
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="block w-full text-left py-2 text-sm text-slate-200 hover:text-white"
            >
              คำถามที่พบบ่อย
            </button>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 right-0 w-[640px] h-[420px] rounded-full bg-gradient-to-br from-blue-600/20 via-indigo-600/15 to-purple-700/20 blur-3xl"
          />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 lg:pt-20 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              {/* Left Copy */}
              <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                <p className="text-sm font-medium text-blue-400">
                  Cloud VPS Infrastructure · Bangkok & Singapore Tier-III
                </p>
                <h1 className="text-[clamp(2.25rem,4vw,3.6rem)] font-bold tracking-tight text-white leading-[1.12] text-balance">
                  เซิร์ฟเวอร์เสมือนความเร็วสูง สำหรับระบบงานที่ต้องการความเสถียรจริง
                </h1>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  เช่า Cloud VPS บนสถาปัตยกรรม KVM ผ่าน Proxmox VE API พร้อมสตอเรจ NVMe Gen4 RAID-10 โครงข่าย 10 Gbps และระบบ Wallet อัตโนมัติที่โปร่งใส ตรวจสอบได้ทุกขั้นตอน
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => (user ? onOpenDashboard() : onOpenAuth('login'))}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-sm font-semibold text-white shadow-lg shadow-blue-950/50 transition-all whitespace-nowrap"
                  >
                    เริ่มต้นใช้งาน VPS
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('plans')}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-sm font-semibold text-slate-200 transition-colors whitespace-nowrap"
                  >
                    ดูแพ็กเกจทั้งหมด
                  </button>
                </div>
              </div>

              {/* Right 16:9 Architectural Media Frame */}
              <div className="lg:col-span-6">
                <div className="relative h-full min-h-[260px] lg:min-h-[380px] rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden">
                  {!heroImgFailed ? (
                    <img
                      src={heroDatacenterImg}
                      alt="ห้องเซิร์ฟเวอร์ Data Center มาตรฐาน Tier-III ของ PLUS VPS"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1120] via-[#111936] to-[#060913] p-8 text-center">
                      <Server className="w-14 h-14 text-blue-400 mb-3" />
                      <span className="text-sm font-semibold text-white">PLUS VPS Enterprise Rack</span>
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#060913]/85 via-[#060913]/20 to-transparent"
                  />
                  <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-4 text-xs text-slate-200">
                    <span>Proxmox VE KVM Hypervisor · Dedicated IPv4</span>
                    <span className="font-mono-num text-blue-300">10 Gbps BGP Uplinks</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width 4-column SLA & Hardware KPI Strip */}
            <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Network Uptime SLA', value: '99.99%', sub: 'รับประกันความพร้อมระบบ' },
                { label: 'Storage Array', value: 'NVMe Gen4', sub: 'RAID-10 Enterprise SSD' },
                { label: 'DDoS Mitigation', value: '800 Gbps', sub: 'กรองทราฟฟิกอัตโนมัติ' },
                { label: 'Port Speed', value: '10 Gbps', sub: 'BGP Multi-Homed Peer' },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-white/10 bg-[#0B1120]/70 backdrop-blur-sm px-5 py-4"
                >
                  <div className="text-xs text-slate-400">{kpi.label}</div>
                  <div className="text-xl sm:text-2xl font-bold text-white font-mono-num mt-1">
                    {kpi.value}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{kpi.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Features — Asymmetric Bento Grid */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              สถาปัตยกรรมที่ออกแบบเพื่อความเร็วและความปลอดภัยระดับ Production
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-3 leading-relaxed">
              ทุกเครื่อง VPS ทำงานบนฮาร์ดแวร์ระดับองค์กรพร้อมระบบควบคุมผ่าน API จริงและระบบบัญชีที่ตรวจสอบย้อนหลังได้
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 rounded-2xl border border-white/10 bg-[#0B1120]/80 p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-blue-400 font-mono-num">
                  01. Enterprise NVMe & KVM Isolation
                </span>
                <h3 className="text-xl font-semibold text-white mt-2">
                  ประสิทธิภาพ IOPS สูงสุดด้วย NVMe Gen4 RAID-10
                </h3>
                <p className="text-sm text-slate-300 mt-2.5 leading-relaxed max-w-2xl">
                  แยก Kernel และหน่วยความจำด้วย KVM เต็มรูปแบบ ไม่มีการแย่งทรัพยากรระหว่างผู้เช่า เหมาะสำหรับฐานข้อมูล, เว็บแอปพลิเคชัน, Docker และระบบ API ที่ต้องการ Latency ต่ำสม่ำเสมอ
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap gap-6 text-xs text-slate-400 font-mono-num">
                <span>Read up to 6,800 MB/s</span>
                <span>·</span>
                <span>Hardware Virtualization</span>
                <span>·</span>
                <span>IPv4 Dedicated</span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0B1120]/80 p-7">
              <Shield className="w-6 h-6 text-indigo-400 mb-4" />
              <span className="text-xs font-semibold text-indigo-400 font-mono-num">
                02. Network Security
              </span>
              <h3 className="text-lg font-semibold text-white mt-2">
                ป้องกันการโจมตี DDoS แบบ Real-time
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                ระบบคัดกรองทราฟฟิกผิดปกติ L3/L4/L7 อัตโนมัติ รองรับทราฟฟิกโจมตีสูงสุด 800 Gbps โดยไม่กระทบ Latency การใช้งานปกติ
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0B1120]/80 p-7">
              <Cpu className="w-6 h-6 text-blue-400 mb-4" />
              <span className="text-xs font-semibold text-blue-400 font-mono-num">
                03. Proxmox VE Control
              </span>
              <h3 className="text-lg font-semibold text-white mt-2">
                ควบคุมเครื่องผ่าน API จริง 100%
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Start, Stop, Restart และ Reinstall OS ผ่าน Proxmox VE API พร้อมระบบตรวจสอบสิทธิ์เจ้าของเครื่องและบันทึก Activity Log ทุกคำสั่ง
              </p>
            </div>

            <div className="md:col-span-2 rounded-2xl border border-white/10 bg-[#0B1120]/80 p-7 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold text-purple-400 font-mono-num">
                  04. Transparent Wallet & Billing
                </span>
                <h3 className="text-xl font-semibold text-white mt-2">
                  ระบบ Wallet และการจัดการคำสั่งซื้อแบบ Atomic Transaction
                </h3>
                <p className="text-sm text-slate-300 mt-2.5 leading-relaxed max-w-2xl">
                  เติมเงิน ตรวจสอบประวัติธุรกรรม และชำระค่าบริการอัตโนมัติในคลิกเดียว พร้อมระบบ Refund โดยผู้ดูแลและระบบแจ้งเตือนวันหมดอายุใน Dashboard
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap gap-6 text-xs text-slate-400">
                <span>บัญชีธุรกรรมโปร่งใส</span>
                <span>·</span>
                <span>รองรับ Payment Gateway เมื่อเชื่อมต่อ</span>
                <span>·</span>
                <span>Support Ticket ในตัว</span>
              </div>
            </div>
          </div>
        </section>

        {/* VPS Plans Section */}
        <section id="plans" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                แพ็กเกจ Cloud VPS ประสิทธิภาพสูง
              </h2>
              <p className="text-sm sm:text-base text-slate-400 mt-2">
                เลือกสเปคมาตรฐานหรือปรับแต่ง CPU, RAM และพื้นที่ NVMe ตามขนาดโปรเจกต์ของคุณ
              </p>
            </div>

            {/* Interactive Segmented Billing Cycle Control */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0B1120] border border-white/10 self-start">
              <button
                type="button"
                onClick={() => onChangeBillingCycle('monthly')}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'monthly'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                รายเดือน
              </button>
              <button
                type="button"
                onClick={() => onChangeBillingCycle('yearly')}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'yearly'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                รายปี · ประหยัด 20%
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
            {plans.map((plan, index) => {
              const price = billingCycle === 'yearly' ? plan.yearly_price : plan.monthly_price;
              const isFeatured = index === 1;
              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl border p-6 flex flex-col justify-between transition-all ${
                    isFeatured
                      ? 'border-blue-500/60 bg-gradient-to-b from-blue-950/35 to-[#0B1120]'
                      : 'border-white/10 bg-[#0B1120]/80 hover:border-white/20'
                  }`}
                >
                  <div>
                    <div className="text-xs text-slate-400 mb-1">{plan.target_audience}</div>
                    <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                    <p className="text-xs text-slate-400 mt-2 leading-relaxed min-h-[36px]">
                      {plan.description}
                    </p>

                    <div className="mt-5 pb-5 border-b border-white/10">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold text-white font-mono-num">
                          ฿{formatTHB(price)}
                        </span>
                        <span className="text-xs text-slate-400">
                          / {billingCycle === 'yearly' ? 'ปี' : 'เดือน'}
                        </span>
                      </div>
                    </div>

                    <dl className="mt-5 space-y-2.5 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-slate-400">CPU</dt>
                        <dd className="text-white font-medium font-mono-num">{plan.cpu_cores} vCPU</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-400">RAM</dt>
                        <dd className="text-white font-medium font-mono-num">{plan.ram_gb} GB</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-400">Storage</dt>
                        <dd className="text-white font-medium font-mono-num">
                          {plan.storage_gb} GB {plan.storage_type}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-400">Bandwidth</dt>
                        <dd className="text-white font-medium font-mono-num">{plan.bandwidth_tb} TB</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-400">IPv4</dt>
                        <dd className="text-white font-medium font-mono-num">{plan.ipv4_count} IP</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-400">Anti-DDoS</dt>
                        <dd className="text-white font-medium font-mono-num">
                          {plan.ddos_protection_gbps} Gbps
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectPlan(plan)}
                    className={`mt-6 w-full py-3 px-4 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                      isFeatured
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border border-white/10'
                    }`}
                  >
                    {plan.is_customizable ? 'ปรับแต่งและสั่งซื้อ' : 'เลือกแพ็กเกจนี้'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Plan Comparison Table */}
        <section id="compare" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
          <div className="mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              ตารางเปรียบเทียบสเปคแพ็กเกจ VPS
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              เปรียบเทียบทรัพยากรจริงและขีดจำกัดของแต่ละแพ็กเกจเพื่อเลือกสเปคที่คุ้มค่าที่สุด
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0B1120]/80">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-[#080D1A] text-xs text-slate-400">
                  <th className="py-3.5 px-5 font-semibold">แพ็กเกจ</th>
                  <th className="py-3.5 px-4 font-semibold text-right">CPU Cores</th>
                  <th className="py-3.5 px-4 font-semibold text-right">RAM</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Storage</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Bandwidth</th>
                  <th className="py-3.5 px-4 font-semibold text-right">IPv4</th>
                  <th className="py-3.5 px-4 font-semibold text-right">DDoS</th>
                  <th className="py-3.5 px-5 font-semibold text-right">รายเดือน</th>
                  <th className="py-3.5 px-5 font-semibold text-right">รายปี</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {plans.map((p) => (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 px-5 font-semibold text-white">
                      {p.name}
                      {p.is_customizable && (
                        <span className="block text-xs font-normal text-indigo-300">
                          ปรับแต่งสเปคเพิ่มเติมได้
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">{p.cpu_cores} vCPU</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">{p.ram_gb} GB</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">
                      {p.storage_gb} GB {p.storage_type}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">{p.bandwidth_tb} TB</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">{p.ipv4_count}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-200">
                      {p.ddos_protection_gbps} Gbps
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-white font-semibold">
                      ฿{formatTHB(p.monthly_price)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-blue-400 font-semibold">
                      ฿{formatTHB(p.yearly_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Data Center & Network Infrastructure */}
        <section id="infrastructure" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 border-b border-white/10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] rounded-2xl border border-white/10 bg-[#0B1120] overflow-hidden relative">
                {!infraImgFailed ? (
                  <img
                    src={infraFiberImg}
                    alt="โครงข่ายไฟเบอร์ออปติกและสวิตช์ความเร็วสูงใน Data Center ของ PLUS VPS"
                    referrerPolicy="no-referrer"
                    onError={() => setInfraImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1120] to-[#060913] p-8">
                    <Network className="w-14 h-14 text-blue-400 mb-3" />
                    <span className="text-sm font-semibold text-white">10 Gbps Core Fiber Network</span>
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#060913]/80 via-transparent to-transparent"
                />
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  Data Center & โครงข่าย Multi-Homed BGP
                </h2>
                <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed">
                  เชื่อมต่อตรงกับผู้ให้บริการอินเทอร์เน็ตหลักในประเทศไทยและศูนย์แลกเปลี่ยนข้อมูลสากล (BKNIX / SGIX) เพื่อค่า Ping ที่ต่ำและเสถียรภาพระดับ Tier-III
                </p>
              </div>

              <div className="space-y-3">
                {servers.map((srv) => (
                  <div
                    key={srv.id}
                    className="rounded-xl border border-white/10 bg-[#0B1120]/80 px-5 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <Globe className="w-5 h-5 text-blue-400 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {srv.name} · {srv.datacenter}
                        </div>
                        <div className="text-xs text-slate-400 font-mono-num">
                          Region {srv.location_code} · Uplink {srv.network_uplink_gbps} Gbps
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        srv.status === 'connected' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {srv.status === 'connected' ? 'Connected' : 'ยังไม่เชื่อมต่อ Proxmox API'}
                    </span>
                  </div>
                ))}
              </div>

              {proxmox && !proxmox.connected && (
                <p className="text-xs text-slate-400">
                  หมายเหตุ: สถานะ Node แสดงผลตามการตั้งค่า Proxmox VE API จริงบนเซิร์ฟเวอร์ ({proxmox.message})
                </p>
              )}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              คำถามที่พบบ่อย (FAQ)
            </h2>
            <p className="text-sm text-slate-400 mt-2">
              รายละเอียดการใช้งานระบบเช่า VPS, การเชื่อมต่อ Proxmox และการชำระเงิน
            </p>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-xl border border-white/10 bg-[#0B1120]/80 overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors"
                  >
                    <span className="text-sm sm:text-base font-semibold text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-blue-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 pt-1 text-sm text-slate-300 leading-relaxed border-t border-white/5">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/10 bg-[#050811]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="text-base font-bold text-white">{siteName}</div>
            <p className="text-xs text-slate-400 mt-1">
              © {new Date().getFullYear()} {siteName}. Cloud VPS Infrastructure Platform.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <span>Email: {supportEmail}</span>
            <span>·</span>
            <span>LINE Official: {supportLine}</span>
            <span>·</span>
            <span>{siteSettings.datacenter_notice || 'Bangkok & Singapore Tier-III'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
