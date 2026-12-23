// Pure, deterministic Runewild v1.0.0 Canonical Formulas & Constants.
// Zero React/DOM/window/document/localStorage/Date.now/Math.random/WebAudio/Electron/Capacitor.

import type {
  ContentId,
  EquipSlotId,
  ItemDef,
  ItemTierId,
  SkillCategory,
} from '../types/schema';

export const V100_VERSION = '1.1.2';

// ============================================================================
// 1. CANONICAL 7 SKILL CATEGORIES (INTERNAL IDS STABLE; DISPLAY LABELS RENAMED)
// ============================================================================

export const CANONICAL_SKILL_CATEGORIES: readonly SkillCategory[] = [
  'gathering',
  'processing',
  'magic',
  'combat',
  'rogue',
  'social',
  'support',
] as const;

export const SKILL_CATEGORY_DISPLAY_NAMES: Record<SkillCategory, string> = {
  gathering: 'Gathering',
  processing: 'Processing',
  magic: 'Magic',
  combat: 'Combat',
  rogue: 'Guile & Trade',
  social: 'Lore & Exploration',
  support: 'Science & Medicine',
};

export function getSkillCategoryDisplayName(cat: SkillCategory): string {
  return SKILL_CATEGORY_DISPLAY_NAMES[cat] ?? cat;
}

// ============================================================================
// 2. MATERIAL TIER BANDS (T1–T12 MAPPED ACROSS LV 1–500; T12 = 455–500)
// ============================================================================

export const TIER_LEVEL_BANDS: Record<number, [number, number]> = {
  1: [1, 30],
  2: [31, 65],
  3: [66, 105],
  4: [106, 150],
  5: [151, 195],
  6: [196, 240],
  7: [241, 285],
  8: [286, 330],
  9: [331, 375],
  10: [376, 415],
  11: [416, 454],
  12: [455, 500],
};

export function getMaterialTierForLevel(level: number): number {
  const lv = Math.max(1, Math.min(500, Math.floor(level || 1)));
  for (let t = 12; t >= 1; t--) {
    if (lv >= TIER_LEVEL_BANDS[t][0]) return t;
  }
  return 1;
}

export function clampTierIndex(tier: number): number {
  return Math.max(1, Math.min(12, Math.floor(tier || 1)));
}

// ============================================================================
// 3. GEAR MATH, SLOT WEIGHTS, RARITY MULTIPLIERS & AFFIX RULES
// ============================================================================

export const SLOT_WEIGHTS: Record<string, number> = {
  weapon_2h: 1.35,
  main_hand: 1.0,
  tool: 1.0,
  dual_wield: 0.65,
  off_hand: 0.5,
  chest: 0.4,
  legs: 0.4,
  head: 0.25,
  hands: 0.25,
  feet: 0.25,
  ring_1: 0.2,
  ring_2: 0.2,
  earring_1: 0.2,
  earring_2: 0.2,
  necklace: 0.2,
  belt: 0.2,
  jewelry: 0.2,
};

export interface RarityRuleDef {
  id: ItemTierId;
  rank: number;
  mult: number;
  affixCount: number;
  affixPotencyMult: number;
  hasCapstoneAffix: boolean;
  craftable: boolean;
}

export const RARITY_RULES: Record<ItemTierId, RarityRuleDef> = {
  poor: {
    id: 'poor',
    rank: 0,
    mult: 0.8,
    affixCount: 0,
    affixPotencyMult: 1.0,
    hasCapstoneAffix: false,
    craftable: false,
  },
  common: {
    id: 'common',
    rank: 1,
    mult: 1.0,
    affixCount: 0,
    affixPotencyMult: 1.0,
    hasCapstoneAffix: false,
    craftable: true,
  },
  uncommon: {
    id: 'uncommon',
    rank: 2,
    mult: 1.15,
    affixCount: 1,
    affixPotencyMult: 1.0,
    hasCapstoneAffix: false,
    craftable: true,
  },
  rare: {
    id: 'rare',
    rank: 3,
    mult: 1.35,
    affixCount: 2,
    affixPotencyMult: 1.0,
    hasCapstoneAffix: false,
    craftable: true,
  },
  epic: {
    id: 'epic',
    rank: 4,
    mult: 1.6,
    affixCount: 3,
    affixPotencyMult: 1.0,
    hasCapstoneAffix: false,
    craftable: true,
  },
  artifact: {
    id: 'artifact',
    rank: 5,
    mult: 1.95,
    affixCount: 3,
    affixPotencyMult: 1.15,
    hasCapstoneAffix: false,
    craftable: true,
  },
  transcendent: {
    id: 'transcendent',
    rank: 6,
    mult: 2.4,
    affixCount: 4,
    affixPotencyMult: 1.25,
    hasCapstoneAffix: true,
    craftable: true,
  },
};

export function getSlotWeightForItem(itemDef?: Pick<ItemDef, 'kind' | 'equipSlot' | 'isTwoHanded' | 'slotWeight' | 'archetypeTag'>): number {
  if (!itemDef) return 0.4;
  if (typeof itemDef.slotWeight === 'number' && Number.isFinite(itemDef.slotWeight) && itemDef.slotWeight > 0) {
    return itemDef.slotWeight;
  }
  if (itemDef.kind === 'tool') return SLOT_WEIGHTS.tool;
  if (itemDef.isTwoHanded) return SLOT_WEIGHTS.weapon_2h;
  if (itemDef.archetypeTag === 'weapon_pair' && (itemDef.equipSlot === 'main_hand' || itemDef.equipSlot === 'off_hand')) {
    return SLOT_WEIGHTS.dual_wield;
  }
  const slot = itemDef.equipSlot;
  if (!slot) return 0.4;
  return SLOT_WEIGHTS[slot] ?? 0.4;
}

/**
 * Canonical v1.0.0 Primary Gear Stat formula (Tiers 1–12):
 * Math.round((10 * (1.28 ^ (Tier - 1))) * SlotWeight * RarityMult)
 */
export function computePrimaryGearStat(
  tier: number,
  slotWeight: number,
  rarity: ItemTierId
): number {
  const t = clampTierIndex(tier);
  const mult = RARITY_RULES[rarity]?.mult ?? 1.0;
  return Math.round(10 * Math.pow(1.28, t - 1) * slotWeight * mult);
}

// ============================================================================
// 4. UNIQUE FIXED-RARITY ITEMS (E.G. CLASS CHANGE RUNE)
// ============================================================================

export const UNIQUE_FIXED_RARITY_ITEMS: Record<ContentId, { rarity: ItemTierId; fixedPrice: number }> = {
  item_class_change_rune: { rarity: 'rare', fixedPrice: 1250 },
};

export function getCanonicalRarityForItem(
  itemId: ContentId,
  requestedRarity: ItemTierId,
  itemDef?: Pick<ItemDef, 'fixedRarity'>
): ItemTierId {
  if (itemDef?.fixedRarity) return itemDef.fixedRarity;
  const unique = UNIQUE_FIXED_RARITY_ITEMS[itemId];
  if (unique) return unique.rarity;
  return requestedRarity;
}

export function getFixedPriceForItem(
  itemId: ContentId,
  itemDef?: Pick<ItemDef, 'fixedPrice'>
): number | undefined {
  if (itemDef?.fixedPrice !== undefined) return itemDef.fixedPrice;
  return UNIQUE_FIXED_RARITY_ITEMS[itemId]?.fixedPrice;
}

// ============================================================================
// 5. REPAIR FORMULAS (NORMALIZED BY / 3.0)
// ============================================================================

/**
 * BaseSetRepair(Tier, Rarity) = Math.round((25 * (1.40 ^ (Tier - 1))) * RarityMult)
 */
export function computeBaseSetRepairCost(tier: number, rarity: ItemTierId): number {
  const t = clampTierIndex(tier);
  const mult = RARITY_RULES[rarity]?.mult ?? 1.0;
  return Math.round(25 * Math.pow(1.4, t - 1) * mult);
}

/**
 * Per-item repair = Math.round(BaseSetRepair * (SlotWeight / 3.0)) * missingDurabilityPct
 */
export function computeItemRepairGoldCost(params: {
  tier: number;
  rarity: ItemTierId;
  slotWeight: number;
  missingDurabilityPct: number;
}): number {
  const pct = Math.max(0, Math.min(1, params.missingDurabilityPct));
  if (pct <= 0) return 0;
  const baseSet = computeBaseSetRepairCost(params.tier, params.rarity);
  const fullItemCost = Math.round(baseSet * (params.slotWeight / 3.0));
  return Math.max(1, Math.round(fullItemCost * pct));
}

// ============================================================================
// 6. ECONOMY, GOLD ANCHORS, SINKS & BANK EXPANSION
// ============================================================================

/**
 * BaseActiveGold(Tier) = 250 * (1.42 ^ (Tier - 1))
 */
export function computeBaseActiveGold(tier: number): number {
  const t = clampTierIndex(tier);
  return 250 * Math.pow(1.42, t - 1);
}

/**
 * Passive / Offline Gold/Hr cap: <= 20% of BaseActiveGold(Tier) (max 50 * 1.42^(T-1)).
 * Always anchored against unboosted BaseActiveGold(Tier), NEVER WT-boosted active kill rate.
 */
export function computeMaxPassiveGoldPerHour(tier: number): number {
  return 0.2 * computeBaseActiveGold(tier);
}

/**
 * Quests / Bounties reward anchor: 50% of 1h BaseActiveGold(Tier).
 */
export function computeQuestBountyGold(tier: number): number {
  return Math.round(0.5 * computeBaseActiveGold(tier));
}

/**
 * Tier Shop Ceiling = Math.round(180 * (1.40 ^ (Tier - 1))).
 */
export function computeTierShopCeiling(tier: number): number {
  const t = clampTierIndex(tier);
  return Math.round(180 * Math.pow(1.4, t - 1));
}

/**
 * Poor/Common vendor sell floor/anchor: 5% of Tier Shop Ceiling.
 */
export function computePoorCommonVendorSellValue(tier: number): number {
  return Math.max(1, Math.round(0.05 * computeTierShopCeiling(tier)));
}

/**
 * Bank expansion (40 base, +10/upgrade):
 * Bracket 1 (40->100, upgradeIdx 0..5): Math.round(100 * (1.4678 ^ idx))
 * Bracket 2 (100+, upgradeIdx >= 6): Math.round(1000 * (1.15 ^ (idx - 6)))
 * Exact checkpoints: idx=5 (90->100) = 681 (<1000g), idx=6 (100->110) = 1000g, idx=7 (110->120) = 1150g.
 */
export function computeBankUpgradeCost(upgradeIndex: number): number {
  const idx = Math.max(0, Math.floor(upgradeIndex || 0));
  if (idx < 6) {
    return Math.round(100 * Math.pow(1.4678, idx));
  }
  return Math.round(1000 * Math.pow(1.15, idx - 6));
}

export const SLOT_EXPANSION_PACK_SIZES = [5, 10, 25, 50] as const;
export type SlotExpansionPackSize = (typeof SLOT_EXPANSION_PACK_SIZES)[number];

/**
 * Tiered slot expansion cost curve (+5 / +10 / +25 / +50) shared by Carried Inventory (40->500 cap)
 * and Shared Bank (40->uncapped). Uses exact 5-slot half-steps on computeBankUpgradeCost so
 * +10 at 10-slot boundaries matches legacy checkpoints identically and multi-packs have zero arbitrage.
 */
export function computeTieredSlotExpansionCost(
  currentMaxSlots: number,
  packSize: number,
  baseSlots = 40
): number {
  const stepSlots = Math.max(5, Math.floor((packSize || 10) / 5) * 5);
  const start = Math.max(baseSlots, Math.floor(currentMaxSlots || baseSlots));
  let total = 0;
  let cursor = start;
  let remaining = stepSlots;
  while (remaining > 0) {
    const idx = Math.max(0, Math.floor((cursor - baseSlots) / 10));
    const full10Cost = computeBankUpgradeCost(idx);
    if (remaining >= 10 && (cursor - baseSlots) % 10 === 0) {
      total += full10Cost;
      cursor += 10;
      remaining -= 10;
    } else {
      total += Math.round(full10Cost / 2);
      cursor += 5;
      remaining -= 5;
    }
  }
  return Math.max(1, total);
}

/**
 * v1.0.3 Infinite Dungeon Economy Rebalance:
 * Applies soft diminishing returns & hard per-floor caps on high-floor Resonance and Relic Shards,
 * plus party-size damping so full-party speed clears cannot print unbounded endgame currency.
 */
export function computeInfiniteDungeonFloorRewards(params: {
  floor: number;
  isBossFloor: boolean;
  partySize?: number;
}): { resonanceBase: number; relicShardsBase: number } {
  const f = Math.max(1, Math.floor(params.floor || 1));
  const partySize = Math.max(1, Math.min(8, Math.floor(params.partySize || 1)));
  // Party clears faster and reaches higher floors, so apply gentle per-member damping on raw floor currency
  const partyDamping = partySize <= 1 ? 1.0 : Math.max(0.62, 1 - (partySize - 1) * 0.055);

  const rawRes =
    f <= 25
      ? 2 + Math.floor(f * 0.65)
      : Math.floor(18 + Math.sqrt(f - 25) * 3.0);
  const cappedRes = Math.min(42, rawRes);

  const rawShards =
    f <= 25
      ? 1 + Math.floor(f / 4) + (params.isBossFloor ? 2 : 0)
      : Math.floor(7 + Math.sqrt(f - 25) * 1.35) + (params.isBossFloor ? 2 : 0);
  const cappedShards = Math.min(params.isBossFloor ? 20 : 18, rawShards);

  return {
    resonanceBase: Math.max(1, Math.round(cappedRes * partyDamping)),
    relicShardsBase: Math.max(1, Math.round(cappedShards * partyDamping)),
  };
}

/**
 * Station unlock gold sink: Math.round(500 * (1.45 ^ (Tier - 1))).
 */
export function computeStationUnlockGold(tier: number): number {
  const t = clampTierIndex(tier);
  return Math.round(500 * Math.pow(1.45, t - 1));
}

/**
 * Action Queue fee sink: 1g * Tier / item.
 */
export function computeActionQueueFee(tier: number, itemCount: number): number {
  const t = clampTierIndex(tier);
  const qty = Math.max(0, Math.floor(itemCount || 0));
  return t * qty;
}

/**
 * Affix reroll sink: Math.round(0.15 * BaseActiveGold(Tier) * (1.5 ^ rerollCount)).
 */
export function computeAffixRerollCost(tier: number, rerollCount: number): number {
  const count = Math.max(0, Math.floor(rerollCount || 0));
  return Math.round(0.15 * computeBaseActiveGold(tier) * Math.pow(1.5, count));
}

/**
 * Skill/talent/subclass respec fee (base class change uses Class Change Rune + Vaelor ONLY):
 * 100g * level.
 */
export function computeSkillRespecGoldCost(level: number): number {
  return 100 * Math.max(1, Math.floor(level || 1));
}

// ============================================================================
// 7. WORLD TIER GOLD VS NON-GOLD CURRENCY SPLIT
// ============================================================================

/**
 * Raw active-kill gold multiplier for WT1–WT10:
 * +5% per World Tier above WT1 (1.00x at WT1 .. 1.45x max at WT10).
 * Non-gold currencies (tokens, Resonance, Relic Shards, Rep) use full WorldTierDef.currencyMult (up to 17.5x).
 */
export function computeWorldTierActiveGoldMult(worldTier: number): number {
  const wt = Math.max(1, Math.min(10, Math.floor(worldTier || 1)));
  return Number((1 + (wt - 1) * 0.05).toFixed(2));
}

// ============================================================================
// 8. ACCOUNT-WIDE 3-TIER REBIRTH / PRESTIGE LP FORMULAS
// ============================================================================

export type RebirthTierNumber = 1 | 2 | 3;

export interface RebirthTierRule {
  tier: RebirthTierNumber;
  name: string;
  minAccountLevel: number;
  minTotalSkillLevel: number;
  /** Informational equivalent (minTotalSkillLevel / 150) preserved for legacy telemetry compatibility. */
  minAverageSkillLevel: number;
  minSkillsAt100: number;
  minPerCategoryAt100: number;
  lpMultiplier: number;
  grantsParagonPassive: boolean;
}

export const REBIRTH_TIER_RULES: Record<RebirthTierNumber, RebirthTierRule> = {
  1: {
    tier: 1,
    name: 'Soft Awakening',
    minAccountLevel: 25,
    minTotalSkillLevel: 7500,
    minAverageSkillLevel: 50,
    minSkillsAt100: 21,
    minPerCategoryAt100: 3,
    lpMultiplier: 1.0,
    grantsParagonPassive: false,
  },
  2: {
    tier: 2,
    name: 'Standard Rebirth',
    minAccountLevel: 50,
    minTotalSkillLevel: 15000,
    minAverageSkillLevel: 100,
    minSkillsAt100: 70,
    minPerCategoryAt100: 10,
    lpMultiplier: 1.75,
    grantsParagonPassive: false,
  },
  3: {
    tier: 3,
    name: 'True Paragon',
    minAccountLevel: 100,
    minTotalSkillLevel: 30000,
    minAverageSkillLevel: 200,
    minSkillsAt100: 150,
    minPerCategoryAt100: 0, // 150/150 all skills >= 100 automatically satisfies every category
    lpMultiplier: 3.0,
    grantsParagonPassive: true,
  },
};

/**
 * Cumulative Skill Band LP per skill:
 * Lv100 +1, Lv200 +3, Lv300 +6, Lv400 +10, Lv500 +15 (max +35 per skill).
 */
export function computeSkillBandLpForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level || 1));
  let lp = 0;
  if (lv >= 100) lp += 1;
  if (lv >= 200) lp += 3;
  if (lv >= 300) lp += 6;
  if (lv >= 400) lp += 10;
  if (lv >= 500) lp += 15;
  return lp;
}

/**
 * BaseLP = Math.floor(accountLevel * 1.5 + highestWorldTier * 5 + Math.floor(deepestInfiniteFloor / 10) * 2)
 */
export function computeRebirthBaseLp(params: {
  accountLevel: number;
  highestWorldTier: number;
  deepestInfiniteFloor: number;
}): number {
  const accLv = Math.max(1, Math.floor(params.accountLevel || 1));
  const wt = Math.max(1, Math.floor(params.highestWorldTier || 1));
  const inf = Math.max(0, Math.floor(params.deepestInfiniteFloor || 0));
  return Math.floor(accLv * 1.5 + wt * 5 + Math.floor(inf / 10) * 2);
}

/**
 * TotalLP = Math.round((BaseLP + SkillBandLP) * RebirthTierMultiplier)
 */
export function computeRebirthTotalLp(params: {
  baseLp: number;
  skillBandLp: number;
  tier: RebirthTierNumber;
}): number {
  const mult = REBIRTH_TIER_RULES[params.tier]?.lpMultiplier ?? 1.0;
  return Math.round((params.baseLp + params.skillBandLp) * mult);
}

/**
 * Liquid gold carryover on Rebirth: 5% of total liquid gold, capped at min(1000 * prestigeCount, 10000).
 */
export function computeRebirthGoldCarryover(totalLiquidGold: number, nextPrestigeCount: number): number {
  const fivePct = Math.floor(Math.max(0, totalLiquidGold) * 0.05);
  const cap = Math.min(10000, Math.max(0, Math.floor(nextPrestigeCount)) * 1000);
  return Math.min(fivePct, cap);
}

/**
 * Heirloom Vault slot capacity: 1 slot per Prestige, max 5.
 */
export function computeHeirloomSlotCapacity(prestigeCount: number): number {
  return Math.max(0, Math.min(5, Math.floor(prestigeCount || 0)));
}

// ============================================================================
// 9. DUNGEON / RAID 10-TIER DIFFICULTY SCALING (NOVICE -> ABYSSAL)
// ============================================================================

export type DungeonDifficultyKey =
  | 'novice'
  | 'adept'
  | 'veteran'
  | 'heroic'
  | 'mythic'
  | 'torment'
  | 'cataclysm'
  | 'astral'
  | 'sovereign'
  | 'abyssal';

export interface DungeonDifficultyDef {
  id: DungeonDifficultyKey;
  rank: number;
  name: string;
  hpMult: number;
  dmgMult: number;
  affixCount: number;
  enrageTicks: number;
  hazardDmgPct: number;
  healingReductionPct: number;
  allowMidRunGearSwap: boolean;
  rewardMult: number;
  minLootRarity: ItemTierId;
}

export const DUNGEON_DIFFICULTIES: readonly DungeonDifficultyDef[] = [
  { id: 'novice', rank: 1, name: 'Novice', hpMult: 1.0, dmgMult: 1.0, affixCount: 0, enrageTicks: 0, hazardDmgPct: 0, healingReductionPct: 0, allowMidRunGearSwap: true, rewardMult: 1.0, minLootRarity: 'common' },
  { id: 'adept', rank: 2, name: 'Adept', hpMult: 1.45, dmgMult: 1.35, affixCount: 1, enrageTicks: 0, hazardDmgPct: 2, healingReductionPct: 0, allowMidRunGearSwap: true, rewardMult: 1.35, minLootRarity: 'uncommon' },
  { id: 'veteran', rank: 3, name: 'Veteran', hpMult: 1.95, dmgMult: 1.75, affixCount: 1, enrageTicks: 9000, hazardDmgPct: 4, healingReductionPct: 5, allowMidRunGearSwap: true, rewardMult: 1.65, minLootRarity: 'uncommon' },
  { id: 'heroic', rank: 4, name: 'Heroic', hpMult: 2.5, dmgMult: 2.15, affixCount: 2, enrageTicks: 7800, hazardDmgPct: 6, healingReductionPct: 10, allowMidRunGearSwap: true, rewardMult: 2.05, minLootRarity: 'rare' },
  { id: 'mythic', rank: 5, name: 'Mythic', hpMult: 3.2, dmgMult: 2.65, affixCount: 2, enrageTicks: 6600, hazardDmgPct: 8, healingReductionPct: 15, allowMidRunGearSwap: true, rewardMult: 2.6, minLootRarity: 'rare' },
  { id: 'torment', rank: 6, name: 'Torment', hpMult: 4.0, dmgMult: 3.3, affixCount: 3, enrageTicks: 5400, hazardDmgPct: 10, healingReductionPct: 20, allowMidRunGearSwap: true, rewardMult: 3.3, minLootRarity: 'epic' },
  { id: 'cataclysm', rank: 7, name: 'Cataclysm', hpMult: 4.9, dmgMult: 4.1, affixCount: 3, enrageTicks: 4800, hazardDmgPct: 12, healingReductionPct: 25, allowMidRunGearSwap: true, rewardMult: 4.2, minLootRarity: 'epic' },
  { id: 'astral', rank: 8, name: 'Astral', hpMult: 5.8, dmgMult: 5.0, affixCount: 4, enrageTicks: 4200, hazardDmgPct: 15, healingReductionPct: 30, allowMidRunGearSwap: true, rewardMult: 5.2, minLootRarity: 'artifact' },
  { id: 'sovereign', rank: 9, name: 'Sovereign', hpMult: 6.4, dmgMult: 6.0, affixCount: 4, enrageTicks: 3600, hazardDmgPct: 18, healingReductionPct: 35, allowMidRunGearSwap: true, rewardMult: 6.5, minLootRarity: 'artifact' },
  { id: 'abyssal', rank: 10, name: 'Abyssal', hpMult: 7.0, dmgMult: 7.0, affixCount: 5, enrageTicks: 3000, hazardDmgPct: 22, healingReductionPct: 45, allowMidRunGearSwap: false, rewardMult: 8.5, minLootRarity: 'transcendent' },
] as const;

export function getDungeonDifficultyDef(id?: DungeonDifficultyKey): DungeonDifficultyDef {
  return DUNGEON_DIFFICULTIES.find((d) => d.id === id) ?? DUNGEON_DIFFICULTIES[0];
}
