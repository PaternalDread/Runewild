// Pure Gold Economy Telemetry helper for effective Net Gold/hr calculations.
// Zero DOM, storage, network, or unseeded RNG usage.

import type { AccountState, GoldEconomyTelemetry } from '../types/schema';

export interface NetGoldPerHourBreakdown {
  elapsedHours: number;
  grossPerHr: number;
  vendorTaxPerHr: number;
  repairWearPerHr: number;
  consumableBurnPerHr: number;
  netPerHr: number;
  grossTotal: number;
  vendorTaxTotal: number;
  repairWearTotal: number;
  consumableBurnTotal: number;
}

export function ensureGoldTelemetryInPlace(account: AccountState, currentTick: number): GoldEconomyTelemetry {
  if (!account.goldTelemetry) {
    account.goldTelemetry = {
      windowStartTick: Math.max(0, currentTick),
      grossGoldEarned: 0,
      vendorTaxPaid: 0,
      repairWearGold: 0,
      consumableBurnGold: 0,
    };
  }
  return account.goldTelemetry;
}

export function recordGrossGoldEarnedInPlace(account: AccountState, currentTick: number, amount: number): void {
  if (amount <= 0 || !Number.isFinite(amount)) return;
  const t = ensureGoldTelemetryInPlace(account, currentTick);
  t.grossGoldEarned += Math.round(amount);
}

export function recordVendorTaxInPlace(account: AccountState, currentTick: number, amount: number): void {
  if (amount <= 0 || !Number.isFinite(amount)) return;
  const t = ensureGoldTelemetryInPlace(account, currentTick);
  t.vendorTaxPaid += Math.round(amount);
}

export function recordRepairWearGoldInPlace(account: AccountState, currentTick: number, amount: number): void {
  if (amount <= 0 || !Number.isFinite(amount)) return;
  const t = ensureGoldTelemetryInPlace(account, currentTick);
  t.repairWearGold += Math.round(amount);
}

export function recordConsumableBurnGoldInPlace(account: AccountState, currentTick: number, amount: number): void {
  if (amount <= 0 || !Number.isFinite(amount)) return;
  const t = ensureGoldTelemetryInPlace(account, currentTick);
  t.consumableBurnGold += Math.round(amount);
}

export function computeNetGoldPerHour(account: AccountState, currentTick: number): NetGoldPerHourBreakdown {
  const t = account.goldTelemetry;
  if (!t) {
    return {
      elapsedHours: 0,
      grossPerHr: 0,
      vendorTaxPerHr: 0,
      repairWearPerHr: 0,
      consumableBurnPerHr: 0,
      netPerHr: 0,
      grossTotal: 0,
      vendorTaxTotal: 0,
      repairWearTotal: 0,
      consumableBurnTotal: 0,
    };
  }
  const elapsedTicks = Math.max(10, currentTick - t.windowStartTick);
  const elapsedHours = elapsedTicks / 36_000; // 10 ticks/sec * 3600 sec/hr
  const grossPerHr = Math.round(t.grossGoldEarned / elapsedHours);
  const vendorTaxPerHr = Math.round(t.vendorTaxPaid / elapsedHours);
  const repairWearPerHr = Math.round(t.repairWearGold / elapsedHours);
  const consumableBurnPerHr = Math.round(t.consumableBurnGold / elapsedHours);
  return {
    elapsedHours: Number(elapsedHours.toFixed(2)),
    grossPerHr,
    vendorTaxPerHr,
    repairWearPerHr,
    consumableBurnPerHr,
    netPerHr: grossPerHr - vendorTaxPerHr - repairWearPerHr - consumableBurnPerHr,
    grossTotal: t.grossGoldEarned,
    vendorTaxTotal: t.vendorTaxPaid,
    repairWearTotal: t.repairWearGold,
    consumableBurnTotal: t.consumableBurnGold,
  };
}
