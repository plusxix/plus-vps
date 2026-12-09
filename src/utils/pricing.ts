export type BillingCycle = 'monthly' | 'yearly';

export interface PlanPricingInput {
  id: number;
  name: string;
  cpu_cores: number;
  ram_gb: number;
  storage_gb: number;
  monthly_price: number;
  yearly_price: number;
  is_customizable: boolean | number;
}

export interface CustomSpecInput {
  cpu_cores?: number;
  ram_gb?: number;
  storage_gb?: number;
}

export interface PriceBreakdown {
  baseMonthly: number;
  addonMonthly: number;
  effectiveMonthly: number;
  totalAmount: number;
  yearlySavings: number;
  cpuCores: number;
  ramGb: number;
  storageGb: number;
}

export const CUSTOM_ADDON_RATES = {
  perExtraCpuCoreMonthly: 120,
  perExtraRamGbMonthly: 45,
  perExtra10GbNvmeMonthly: 25,
} as const;

export function calculateOrderPrice(
  plan: PlanPricingInput,
  billingCycle: BillingCycle,
  customSpecs?: CustomSpecInput
): PriceBreakdown {
  const cpuCores =
    plan.is_customizable && customSpecs?.cpu_cores !== undefined
      ? Math.max(plan.cpu_cores, Math.min(64, Math.floor(customSpecs.cpu_cores)))
      : plan.cpu_cores;

  const ramGb =
    plan.is_customizable && customSpecs?.ram_gb !== undefined
      ? Math.max(plan.ram_gb, Math.min(256, Math.floor(customSpecs.ram_gb)))
      : plan.ram_gb;

  const storageGb =
    plan.is_customizable && customSpecs?.storage_gb !== undefined
      ? Math.max(plan.storage_gb, Math.min(4000, Math.floor(customSpecs.storage_gb)))
      : plan.storage_gb;

  const extraCpu = Math.max(0, cpuCores - plan.cpu_cores);
  const extraRam = Math.max(0, ramGb - plan.ram_gb);
  const extraStorage = Math.max(0, storageGb - plan.storage_gb);

  const addonMonthly =
    extraCpu * CUSTOM_ADDON_RATES.perExtraCpuCoreMonthly +
    extraRam * CUSTOM_ADDON_RATES.perExtraRamGbMonthly +
    Math.ceil(extraStorage / 10) * CUSTOM_ADDON_RATES.perExtra10GbNvmeMonthly;

  const baseMonthly = Number(plan.monthly_price);
  const effectiveMonthly = baseMonthly + addonMonthly;

  if (billingCycle === 'yearly') {
    const baseYearly = Number(plan.yearly_price);
    const addonYearly = Math.round(addonMonthly * 12 * 0.8);
    const totalAmount = Number((baseYearly + addonYearly).toFixed(2));
    const full12Months = effectiveMonthly * 12;
    const yearlySavings = Math.max(0, Number((full12Months - totalAmount).toFixed(2)));
    return {
      baseMonthly,
      addonMonthly,
      effectiveMonthly,
      totalAmount,
      yearlySavings,
      cpuCores,
      ramGb,
      storageGb,
    };
  }

  return {
    baseMonthly,
    addonMonthly,
    effectiveMonthly,
    totalAmount: Number(effectiveMonthly.toFixed(2)),
    yearlySavings: 0,
    cpuCores,
    ramGb,
    storageGb,
  };
}

export function isValidHostname(hostname: string): boolean {
  const trimmed = hostname.trim().toLowerCase();
  if (trimmed.length < 3 || trimmed.length > 63) return false;
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/.test(trimmed);
}

export function computeExpirationDate(billingCycle: BillingCycle, fromDate: Date = new Date()): Date {
  const next = new Date(fromDate.getTime());
  if (billingCycle === 'yearly') {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return next;
}

export function formatTHB(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
