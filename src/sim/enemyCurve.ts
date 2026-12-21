import type { EquipSlotId, ItemTierId } from '../types/schema';

export type EnemyCurveMode =
  | 'hunting_grounds'
  | 'dungeon'
  | 'raid'
  | 'infinite_dungeon';

export type EnemyCurveRank = 'common' | 'elite' | 'boss' | 'world_boss';

/**
 * Per-slot gear weight budget across all 12 equipped combat slots.
 * Normalized sum equals TOTAL_GEAR_SLOT_WEIGHT_BUDGET = 12.0.
 */
export const GEAR_SLOT_WEIGHTS: Readonly<Record<EquipSlotId, number>> = Object.freeze({
  main_hand: 2.2,
  off_hand: 1.4,
  chest: 1.6,
  legs: 1.2,
  head: 1.0,
  feet: 0.9,
  necklace: 0.8,
  belt: 0.7,
  ring_1: 0.6,
  ring_2: 0.6,
  earring_1: 0.5,
  earring_2: 0.5,
});

export const TOTAL_GEAR_SLOT_WEIGHT_BUDGET = Object.values(GEAR_SLOT_WEIGHTS).reduce(
  (sum, w) => sum + w,
  0
);

export const RARITY_POWER_MULTS: Readonly<Record<ItemTierId, number>> = Object.freeze({
  poor: 0.8,
  common: 1.0,
  uncommon: 1.18,
  rare: 1.38,
  epic: 1.65,
  artifact: 2.0,
  transcendent: 2.45,
});

export const AWAKENING_WT9_10_MULT = 1.5;

export interface EquippedSlotPowerInput {
  slot: EquipSlotId;
  tier: number;
  rarity: ItemTierId;
  awakened?: boolean;
}

/**
 * Canonical per-slot gear power formula (Runewild v1.1.0 Part 6):
 * `round(10 * 1.28^(Tier - 1) * SlotWeight * RarityMult)`
 */
export function computePerSlotGearPower(
  tier: number,
  slot: EquipSlotId,
  rarity: ItemTierId
): number {
  const safeTier = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  const slotWeight = GEAR_SLOT_WEIGHTS[slot] ?? 1;
  const rarityMult = RARITY_POWER_MULTS[rarity] ?? 1;
  return Math.round(10 * Math.pow(1.28, safeTier - 1) * slotWeight * rarityMult);
}

/**
 * Computes normalized gear power anchor summed across active equipped slots and normalized
 * by TOTAL_GEAR_SLOT_WEIGHT_BUDGET. Applies the 1.5× Awakening benchmark at WT9–10.
 */
export function computeNormalizedGearPowerAnchor(
  slots: readonly EquippedSlotPowerInput[],
  activeWT: number
): number {
  const safeWT = Math.max(1, Math.min(10, Math.floor(activeWT || 1)));
  let rawSum = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    rawSum += computePerSlotGearPower(s.tier, s.slot, s.rarity);
  }
  const normalized = rawSum / TOTAL_GEAR_SLOT_WEIGHT_BUDGET;
  const awakeningBenchmark = safeWT >= 9 ? AWAKENING_WT9_10_MULT : 1.0;
  return Math.round(normalized * awakeningBenchmark * 100) / 100;
}

/**
 * Parity reference loadout power for a given material tier & WT (all 12 slots at parity).
 * Uses 0 Awakening below WT9 and applies the 1.5× Awakening benchmark at WT9–10.
 */
export function getParityGearPowerAnchor(tier: number, activeWT: number): number {
  const safeTier = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  const safeWT = Math.max(1, Math.min(10, Math.floor(activeWT || 1)));
  const parityRarity: ItemTierId =
    safeWT >= 9
      ? 'transcendent'
      : safeWT >= 7
        ? 'artifact'
        : safeWT >= 5
          ? 'epic'
          : safeWT >= 3
            ? 'rare'
            : safeTier <= 2
              ? 'common'
              : 'uncommon';
  const slots = (Object.keys(GEAR_SLOT_WEIGHTS) as EquipSlotId[]).map((slot) => ({
    slot,
    tier: safeTier,
    rarity: parityRarity,
  }));
  return computeNormalizedGearPowerAnchor(slots, safeWT);
}

export interface EnemyCurveAnchor {
  readonly normalizedPower: number;
  readonly playerParityDps: number;
  readonly hpAnchor: number;
  readonly damageAnchor: number;
  readonly armorAnchor: number;
  readonly targetTtkSeconds: number;
  readonly awakeningApplied: boolean;
  readonly rolePhaseCheckRequired: boolean;
  readonly infiniteSoftWallActive: boolean;
}

const RANK_HP_MULT: Readonly<Record<EnemyCurveRank, number>> = {
  common: 1.0,
  elite: 1.45,
  boss: 2.35,
  world_boss: 3.4,
};

const RANK_DMG_MULT: Readonly<Record<EnemyCurveRank, number>> = {
  common: 1.0,
  elite: 1.2,
  boss: 1.45,
  world_boss: 1.75,
};

/**
 * Re-anchored enemy stat envelope derived from normalized player gear power:
 * - Hunting Grounds: targets ~15–25s TTK at parity (baseline 18s common, ~24s elite).
 * - Dungeons/Raids: role & phase check multipliers (Tank/Healer/DPS mechanics required on raids).
 * - Infinite Dungeon: applies progressive soft-wall up to WT9 (WT10 uses uncapped Awakening curve).
 */
export function computeEnemyCurveAnchor(params: {
  level: number;
  tier: number;
  activeWT: number;
  mode?: EnemyCurveMode;
  rank?: EnemyCurveRank;
  infiniteFloor?: number;
}): EnemyCurveAnchor {
  const mode = params.mode ?? 'hunting_grounds';
  const rank = params.rank ?? 'common';
  const safeWT = Math.max(1, Math.min(10, Math.floor(params.activeWT || 1)));
  const safeTier = Math.max(1, Math.min(12, Math.floor(params.tier || 1)));
  const floor = Math.max(1, Math.floor(params.infiniteFloor ?? 1));

  const normalizedPower = getParityGearPowerAnchor(safeTier, safeWT);
  // Effective DPS scales directly with normalized gear power anchor
  const playerParityDps = Math.max(1, normalizedPower * 1.45);

  const awakeningApplied = safeWT >= 9;
  const rolePhaseCheckRequired = mode === 'dungeon' || mode === 'raid';
  const infiniteSoftWallActive = mode === 'infinite_dungeon' && safeWT < 10;

  // Target TTK calibrated strictly inside 15-25s for Hunting Grounds common at parity
  let baseTtkSec = 18;
  if (mode === 'hunting_grounds') {
    baseTtkSec = rank === 'common' ? 18 : rank === 'elite' ? 23 : rank === 'boss' ? 32 : 42;
  } else if (mode === 'dungeon') {
    baseTtkSec = rank === 'boss' ? 52 : rank === 'elite' ? 26 : 20;
  } else if (mode === 'raid') {
    baseTtkSec = rank === 'world_boss' ? 95 : rank === 'boss' ? 75 : 30;
  } else {
    // Infinite Dungeon progressive soft-wall up to WT9
    const floorPressure = infiniteSoftWallActive ? 1 + Math.max(0, floor - safeWT * 10) * 0.08 : 1 + floor * 0.015;
    baseTtkSec = 20 * floorPressure;
  }

  const hpAnchor = Math.max(
    45,
    Math.round(playerParityDps * baseTtkSec * (mode === 'hunting_grounds' ? 1 : RANK_HP_MULT[rank] * 0.65))
  );
  const modeDmgMult = mode === 'raid' ? 1.55 : mode === 'dungeon' ? 1.25 : mode === 'infinite_dungeon' ? 1.2 : 1.0;
  const damageAnchor = Math.max(
    4,
    Math.round(normalizedPower * 0.22 * RANK_DMG_MULT[rank] * modeDmgMult)
  );
  const armorAnchor = Math.max(
    2,
    Math.round(normalizedPower * 0.18 * (rank === 'boss' || rank === 'world_boss' ? 1.35 : 1.0))
  );

  return {
    normalizedPower,
    playerParityDps: Math.round(playerParityDps * 100) / 100,
    hpAnchor,
    damageAnchor,
    armorAnchor,
    targetTtkSeconds: Math.round(baseTtkSec * 100) / 100,
    awakeningApplied,
    rolePhaseCheckRequired,
    infiniteSoftWallActive,
  };
}

export function estimateCombatTTKSeconds(hpAnchor: number, playerDps: number): number {
  const safeDps = Math.max(0.01, playerDps);
  return Math.round((Math.max(0, hpAnchor) / safeDps) * 100) / 100;
}
