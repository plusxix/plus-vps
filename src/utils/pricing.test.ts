import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderPrice,
  computeExpirationDate,
  isValidHostname,
} from './pricing';

const samplePlan = {
  id: 1,
  name: 'Pro Compute NVMe',
  cpu_cores: 4,
  ram_gb: 8,
  storage_gb: 120,
  monthly_price: 590,
  yearly_price: 5660,
  is_customizable: false,
};

const customPlan = {
  id: 4,
  name: 'Enterprise Custom VPS',
  cpu_cores: 12,
  ram_gb: 32,
  storage_gb: 500,
  monthly_price: 2290,
  yearly_price: 21980,
  is_customizable: true,
};

test('monthly standard plan pricing returns exact monthly price', () => {
  const res = calculateOrderPrice(samplePlan, 'monthly');
  assert.equal(res.totalAmount, 590);
  assert.equal(res.addonMonthly, 0);
  assert.equal(res.yearlySavings, 0);
});

test('yearly standard plan pricing returns yearly price and savings', () => {
  const res = calculateOrderPrice(samplePlan, 'yearly');
  assert.equal(res.totalAmount, 5660);
  assert.equal(res.yearlySavings, 590 * 12 - 5660);
});

test('customizable plan adds extra CPU, RAM, and NVMe storage accurately', () => {
  const res = calculateOrderPrice(customPlan, 'monthly', {
    cpu_cores: 14, // +2 * 120 = 240
    ram_gb: 40, // +8 * 45 = 360
    storage_gb: 520, // +20GB -> 2 * 25 = 50
  });
  assert.equal(res.addonMonthly, 650);
  assert.equal(res.totalAmount, 2940);
  assert.equal(res.cpuCores, 14);
  assert.equal(res.ramGb, 40);
  assert.equal(res.storageGb, 520);
});

test('non-customizable plan ignores custom spec overrides', () => {
  const res = calculateOrderPrice(samplePlan, 'monthly', {
    cpu_cores: 32,
    ram_gb: 128,
    storage_gb: 2000,
  });
  assert.equal(res.cpuCores, 4);
  assert.equal(res.ramGb, 8);
  assert.equal(res.totalAmount, 590);
});

test('hostname validator accepts valid hostnames and rejects unsafe strings', () => {
  assert.equal(isValidHostname('api-prod-01.plusvps.local'), true);
  assert.equal(isValidHostname('web01'), true);
  assert.equal(isValidHostname('ab'), false);
  assert.equal(isValidHostname('-bad-host'), false);
  assert.equal(isValidHostname('bad host!'), false);
});

test('computeExpirationDate advances 1 month or 1 year accurately', () => {
  const start = new Date('2026-01-15T00:00:00.000Z');
  const nextMonth = computeExpirationDate('monthly', start);
  const nextYear = computeExpirationDate('yearly', start);
  assert.equal(nextMonth.getUTCMonth(), 1);
  assert.equal(nextYear.getUTCFullYear(), 2027);
});
