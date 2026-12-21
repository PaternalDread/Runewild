// Pure, deterministic Runewild v1.1.0 Canonical World Tier Matrix, Rarity Clamp Pipeline,
// Account-Wide Craft/Gamble/Reforge/Shop Gates, and Offline/Passive Cap Scope.
// Zero React/DOM/window/document/localStorage/Date.now/Math.random/WebAudio/Electron/Capacitor.

import type {
  AccountState,
  ItemDef,
  ItemInstance,
  ItemSocket,
  ItemTierId,
} from '../types/schema';

const ITEM_TIER_ORDER: readonly ItemTierId[] = Object.freeze([
  'poor',
  'common',
  'uncommon',
  'rare',
  'epic',
  'artifact',
  'transcendent',
]);

const ITEM_TIER_RANK_MAP: Readonly<Record<ItemTierId, number>> = Object.freeze({
  poor: 0,
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  artifact: 5,
  transcendent: 6,
});

export function getItemTierRank(tier: ItemTierId): number {
  return ITEM_TIER_RANK_MAP[tier] ?? 1;
}

export function getItemTierByRank(rank: number): ItemTierId {
  const clamped = Math.max(0, Math.min(ITEM_TIER_ORDER.length - 1, Math.floor(rank)));
  return ITEM_TIER_ORDER[clamped] ?? 'common';
}

// ============================================================================
// 1. CANONICAL WT 1-10 DISPLAY NAMES & LEGACY REMAP
// ============================================================================

export const WT_DISPLAY_NAMES: Readonly<Record<number, string>> = Object.freeze({
  1: 'WT 1 — Novice',
  2: 'WT 2 — Adept',
  3: 'WT 3 — Veteran',
  4: 'WT 4 — Heroic',
  5: 'WT 5 — Mythic',
  6: 'WT 6 — Torment',
  7: 'WT 7 — Cataclysm',
  8: 'WT 8 — Astral',
  9: 'WT 9 — Sovereign',
  10: 'WT 10 — Abyssal',
});

export const LEGACY_WT_NAME_REMAP: Readonly<Record<string, string>> = Object.freeze({
  'WT 1 — Settled Kaeldrin': WT_DISPLAY_NAMES[1],
  'WT 2 — Ironcrag Escalation': WT_DISPLAY_NAMES[2],
  'WT 3 — Fractured Ley-Storm': WT_DISPLAY_NAMES[3],
  'WT 4 — Abyssal Sundering': WT_DISPLAY_NAMES[4],
  'WT 5 — Transcendent Frontier': WT_DISPLAY_NAMES[5],
  'WT 6 — Cataclysmic Rift': WT_DISPLAY_NAMES[6],
  'WT 7 — Astral Crucible': WT_DISPLAY_NAMES[7],
  'WT 8 — Sovereign Abyss': WT_DISPLAY_NAMES[8],
  'WT 9 — Primordial Collapse': WT_DISPLAY_NAMES[9],
  'WT 10 — Eternal Runewild': WT_DISPLAY_NAMES[10],
  'Settled Kaeldrin': 'Novice',
  'Ironcrag Escalation': 'Adept',
  'Fractured Ley-Storm': 'Veteran',
  'Abyssal Sundering': 'Heroic',
  'Transcendent Frontier': 'Mythic',
  'Cataclysmic Rift': 'Torment',
  'Astral Crucible': 'Cataclysm',
  'Sovereign Abyss': 'Astral',
  'Primordial Collapse': 'Sovereign',
});

export function getCanonicalWtDisplayName(worldTier: number): string {
  const clamped = Math.max(1, Math.min(10, Math.floor(worldTier || 1)));
  return WT_DISPLAY_NAMES[clamped] ?? WT_DISPLAY_NAMES[1];
}

export function remapLegacyWtNameInString(input: string): string {
  if (!input) return input;
  let next = input;
  for (const [legacy, canonical] of Object.entries(LEGACY_WT_NAME_REMAP)) {
    if (next.includes(legacy)) {
      next = next.split(legacy).join(canonical);
    }
  }
  return next;
}

// ============================================================================
// 2. CANONICAL WT 1-10 RARITY MATRIX & TIER MAX RARITY TABLE
// ============================================================================

export type DropEncounterSource =
  | 'hunting_grounds'
  | 'instanced_boss'
  | 'infinite_normal'
  | 'infinite_milestone_boss';

export type DropRateBand = 'none' | 'ultra_low' | 'low' | 'standard' | 'high' | 'uncapped';

export interface WorldTierRarityRule {
  readonly worldTier: number;
  readonly displayName: string;
  /** Max rarity for Hunting Grounds (common + elite mobs; elites NEVER trigger instanced boss exception). */
  readonly huntingGroundsMaxRarity: ItemTierId;
  readonly huntingGroundsTopBand: DropRateBand;
  /** Max rarity for Instanced Dungeon/Raid Bosses (strictly isInstancedBoss === true && !isElite). */
  readonly instancedBossMaxRarity: ItemTierId;
  readonly instancedBossTopBand: DropRateBand;
  /** Hard probability cap for Transcendent drops on Instanced Dungeon/Raid Bosses (WT7 <= 1.5%). */
  readonly instancedBossTranscendentMaxChance?: number;
  /** Max rarity for Infinite Dungeon standard floors (floor-scaled within effective WT). */
  readonly infiniteNormalMaxRarity: ItemTierId;
  /** Max rarity for Infinite Dungeon Milestone Boss floors (WT7 capped at Artifact, NOT Transcendent). */
  readonly infiniteMilestoneBossMaxRarity: ItemTierId;
  /** True only on WT10 where Infinite/Boss T12 Awakening is unlocked. */
  readonly awakeningAllowed: boolean;
  /** True only on WT10 where Infinite Dungeon rarity cap is uncapped (Transcendent + Awakening). */
  readonly infiniteUncapped: boolean;
}

export const WT7_INSTANCED_BOSS_TRANSCENDENT_MAX_CHANCE = 0.015; // <= 1.5%

export const WT_RARITY_MATRIX: Readonly<Record<number, WorldTierRarityRule>> = Object.freeze({
  1: Object.freeze({
    worldTier: 1,
    displayName: WT_DISPLAY_NAMES[1],
    huntingGroundsMaxRarity: 'uncommon',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'rare',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'uncommon',
    infiniteMilestoneBossMaxRarity: 'rare',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  2: Object.freeze({
    worldTier: 2,
    displayName: WT_DISPLAY_NAMES[2],
    huntingGroundsMaxRarity: 'rare',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'rare',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'rare',
    infiniteMilestoneBossMaxRarity: 'rare',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  3: Object.freeze({
    worldTier: 3,
    displayName: WT_DISPLAY_NAMES[3],
    huntingGroundsMaxRarity: 'epic',
    huntingGroundsTopBand: 'ultra_low',
    instancedBossMaxRarity: 'epic',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'epic',
    infiniteMilestoneBossMaxRarity: 'epic',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  4: Object.freeze({
    worldTier: 4,
    displayName: WT_DISPLAY_NAMES[4],
    huntingGroundsMaxRarity: 'epic',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'epic',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'epic',
    infiniteMilestoneBossMaxRarity: 'epic',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  5: Object.freeze({
    worldTier: 5,
    displayName: WT_DISPLAY_NAMES[5],
    huntingGroundsMaxRarity: 'artifact',
    huntingGroundsTopBand: 'ultra_low',
    instancedBossMaxRarity: 'artifact',
    instancedBossTopBand: 'low',
    infiniteNormalMaxRarity: 'artifact',
    infiniteMilestoneBossMaxRarity: 'artifact',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  6: Object.freeze({
    worldTier: 6,
    displayName: WT_DISPLAY_NAMES[6],
    huntingGroundsMaxRarity: 'artifact',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'artifact',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'artifact',
    infiniteMilestoneBossMaxRarity: 'artifact',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  7: Object.freeze({
    worldTier: 7,
    displayName: WT_DISPLAY_NAMES[7],
    huntingGroundsMaxRarity: 'artifact',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'transcendent',
    instancedBossTopBand: 'ultra_low',
    instancedBossTranscendentMaxChance: WT7_INSTANCED_BOSS_TRANSCENDENT_MAX_CHANCE,
    infiniteNormalMaxRarity: 'artifact',
    // CRITICAL RULE: WT7 Infinite Milestone Boss is strictly capped at Artifact (NOT Transcendent).
    infiniteMilestoneBossMaxRarity: 'artifact',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  8: Object.freeze({
    worldTier: 8,
    displayName: WT_DISPLAY_NAMES[8],
    huntingGroundsMaxRarity: 'transcendent',
    huntingGroundsTopBand: 'ultra_low',
    instancedBossMaxRarity: 'transcendent',
    instancedBossTopBand: 'low',
    infiniteNormalMaxRarity: 'transcendent',
    infiniteMilestoneBossMaxRarity: 'transcendent',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  9: Object.freeze({
    worldTier: 9,
    displayName: WT_DISPLAY_NAMES[9],
    huntingGroundsMaxRarity: 'transcendent',
    huntingGroundsTopBand: 'low',
    instancedBossMaxRarity: 'transcendent',
    instancedBossTopBand: 'standard',
    infiniteNormalMaxRarity: 'transcendent',
    infiniteMilestoneBossMaxRarity: 'transcendent',
    awakeningAllowed: false,
    infiniteUncapped: false,
  }),
  10: Object.freeze({
    worldTier: 10,
    displayName: WT_DISPLAY_NAMES[10],
    huntingGroundsMaxRarity: 'transcendent',
    huntingGroundsTopBand: 'standard',
    instancedBossMaxRarity: 'transcendent',
    instancedBossTopBand: 'high',
    infiniteNormalMaxRarity: 'transcendent',
    infiniteMilestoneBossMaxRarity: 'transcendent',
    awakeningAllowed: true,
    infiniteUncapped: true,
  }),
});

/** Canonical material-tier rarity ceiling (T1..T12). */
export const TIER_MAX_RARITY: Readonly<Record<number, ItemTierId>> = Object.freeze({
  1: 'common',
  2: 'uncommon',
  3: 'uncommon',
  4: 'epic',
  5: 'epic',
  6: 'epic',
  7: 'artifact',
  8: 'artifact',
  9: 'artifact',
  10: 'transcendent',
  11: 'transcendent',
  12: 'transcendent',
});

export function getWorldTierRarityRule(worldTier: number): WorldTierRarityRule {
  const clamped = Math.max(1, Math.min(10, Math.floor(worldTier || 1)));
  return WT_RARITY_MATRIX[clamped] ?? WT_RARITY_MATRIX[1];
}

export function getTierMaxRarity(itemTier: number, explicitCeiling?: ItemTierId): ItemTierId {
  if (explicitCeiling) return explicitCeiling;
  const clampedTier = Math.max(1, Math.min(12, Math.floor(itemTier || 1)));
  return TIER_MAX_RARITY[clampedTier] ?? 'common';
}

export interface InfiniteFrontierScalingResult {
  readonly floorNumber: number;
  readonly activeWT: number;
  readonly highestUnlockedWT: number;
  readonly effectiveLevel: number;
  readonly materialTier: number;
  readonly floorBracketWT: number;
  readonly effectiveWT: number;
  readonly isWt10Uncapped: boolean;
}

/**
 * Infinite Frontier scaling formula (v1.1.0 Part 5):
 * - effectiveLevel = 450 + floorNumber + (activeWT - 1) * 5
 * - materialTier clamped strictly to T12 max
 * - WT1-9: effectiveWT = min(floorBracketWT, account.highestUnlockedWT) (and <= activeWT)
 * - WT10: uncapped ONLY when BOTH unlocked (highestUnlockedWT >= 10) AND active (activeWT === 10).
 */
export function computeInfiniteFrontierScaling(params: {
  floorNumber: number;
  activeWT: number;
  highestUnlockedWT?: number;
}): InfiniteFrontierScalingResult {
  const floorNumber = Math.max(1, Math.floor(params.floorNumber || 1));
  const activeWT = Math.max(1, Math.min(10, Math.floor(params.activeWT || 1)));
  const highestUnlockedWT = Math.max(
    1,
    Math.min(10, Math.floor(params.highestUnlockedWT ?? activeWT))
  );
  const effectiveLevel = 450 + floorNumber + (activeWT - 1) * 5;
  const materialTier = 12; // Clamped to T12 maximum tier ceiling
  const floorBracketWT = Math.max(1, Math.min(10, Math.ceil(floorNumber / 10)));
  const isWt10Uncapped = highestUnlockedWT >= 10 && activeWT >= 10;
  const effectiveWT = isWt10Uncapped
    ? 10
    : Math.max(1, Math.min(floorBracketWT, activeWT, highestUnlockedWT));

  return {
    floorNumber,
    activeWT,
    highestUnlockedWT,
    effectiveLevel,
    materialTier,
    floorBracketWT,
    effectiveWT,
    isWt10Uncapped,
  };
}

/**
 * Infinite Dungeon floor-scaled effective WT:
 * - WT1-9: min(floorBracketWT, activeWT, highestUnlockedWT)
 * - WT10: uncapped ONLY when BOTH unlocked (highestUnlockedWT >= 10) AND active (activeWorldTier >= 10).
 */
export function getEffectiveWorldTierForContext(params: {
  activeWorldTier: number;
  source: DropEncounterSource;
  infiniteFloor?: number;
  highestUnlockedWT?: number;
}): number {
  const activeWT = Math.max(1, Math.min(10, Math.floor(params.activeWorldTier || 1)));
  const highestWT = Math.max(
    1,
    Math.min(10, Math.floor(params.highestUnlockedWT ?? activeWT))
  );
  if (params.source === 'infinite_normal' || params.source === 'infinite_milestone_boss') {
    const scaling = computeInfiniteFrontierScaling({
      floorNumber: params.infiniteFloor ?? 1,
      activeWT,
      highestUnlockedWT: highestWT,
    });
    return scaling.effectiveWT;
  }
  return Math.min(activeWT, highestWT);
}

/**
 * Per-member live party drop WT clamp (v1.1.0 Part 5):
 * Effective drop WT for each party member = min(activeEncounterWT, member.account.highestUnlockedWT).
 */
export function computeMemberEffectiveDropWT(
  activeEncounterWT: number,
  memberHighestUnlockedWT: number
): number {
  const encWT = Math.max(1, Math.min(10, Math.floor(activeEncounterWT || 1)));
  const memWT = Math.max(1, Math.min(10, Math.floor(memberHighestUnlockedWT || 1)));
  return Math.max(1, Math.min(encWT, memWT));
}

/**
 * Resolve encounter source strictly from combat runtime + explicit enemy flags.
 * Hunting Grounds elites (`isElite: true, isInstancedBoss: false`) ALWAYS resolve to `hunting_grounds`
 * and NEVER trigger the Instanced Boss exception.
 */
export function resolveDropEncounterSource(params: {
  inInstancedDungeon: boolean;
  inInfiniteDungeon: boolean;
  infiniteIsBossFloor?: boolean;
  enemy?: { isInstancedBoss?: boolean; isElite?: boolean } | null;
  isInstancedBossClearReward?: boolean;
}): DropEncounterSource {
  if (params.inInfiniteDungeon) {
    return params.infiniteIsBossFloor ? 'infinite_milestone_boss' : 'infinite_normal';
  }
  if (params.inInstancedDungeon) {
    if (params.isInstancedBossClearReward) return 'instanced_boss';
    if (params.enemy && params.enemy.isInstancedBoss === true && params.enemy.isElite !== true) {
      return 'instanced_boss';
    }
  }
  return 'hunting_grounds';
}

export function getWtMaxRarityForContext(params: {
  effectiveWT: number;
  source: DropEncounterSource;
}): ItemTierId {
  const rule = getWorldTierRarityRule(params.effectiveWT);
  switch (params.source) {
    case 'instanced_boss':
      return rule.instancedBossMaxRarity;
    case 'infinite_milestone_boss':
      return rule.infiniteMilestoneBossMaxRarity;
    case 'infinite_normal':
      return rule.infiniteNormalMaxRarity;
    case 'hunting_grounds':
    default:
      return rule.huntingGroundsMaxRarity;
  }
}

// ============================================================================
// 3. STRICT ORDER-OF-OPERATIONS RARITY CLAMP PIPELINE
// ============================================================================

export const T12_AWAKENING_STAT_MULT = 1.5;

export interface RarityClampPipelineInput {
  rolledRarity: ItemTierId;
  itemTier: number;
  effectiveWT: number;
  source: DropEncounterSource;
  /** Optional material-specific maxItemTierCeiling override from MaterialDef. */
  explicitTierMaxRarity?: ItemTierId;
  /**
   * Optional deterministic roll in [0, 1) used when WT7 Instanced Boss rolls Transcendent
   * to enforce the strict <= 1.5% chance ceiling.
   */
  bossTranscendentGateRoll?: number;
  /** Whether the drop source attempted to awaken a T12 item. */
  awakeningRequested?: boolean;
}

export interface RarityClampPipelineResult {
  readonly rolledRarity: ItemTierId;
  readonly tierMaxRarity: ItemTierId;
  readonly wtMaxRarity: ItemTierId;
  readonly finalRarity: ItemTierId;
  readonly wasClamped: boolean;
  readonly clampedByTier: boolean;
  readonly clampedByWt: boolean;
  readonly clampedByWt7BossChance: boolean;
  /** T12 Awakening (1.5x) runs strictly AFTER finalRarity clamp. */
  readonly awakeningApplied: boolean;
  readonly awakeningStatMult: number;
  /** Downstream item-generation budgets derived strictly from finalRarity (never rolledRarity). */
  readonly allowedAffixSlots: number;
  readonly allowedUniqueEffects: number;
  readonly allowedCapstoneSlots: number;
  readonly allowedTranscendentSockets: number;
  readonly allowedAwakenedSockets: number;
}

export function getAllowedSocketsForRarity(
  rarity: ItemTierId,
  awakened: boolean
): { transcendentSockets: number; awakenedSockets: number; capstoneSlots: number; maxAffixes: number } {
  const rank = getItemTierRank(rarity);
  const maxAffixes =
    rank <= 1 ? 0 : rank === 2 ? 1 : rank === 3 ? 2 : rank === 4 ? 3 : rank === 5 ? 4 : 5;
  const capstoneSlots = rarity === 'transcendent' ? 1 : 0;
  const transcendentSockets = rarity === 'transcendent' ? 1 : 0;
  const awakenedSockets = rarity === 'transcendent' && awakened ? 1 : 0;
  return { transcendentSockets, awakenedSockets, capstoneSlots, maxAffixes };
}

/**
 * STRICT ORDER OF OPERATIONS:
 *   Step 1: finalRarity = min(rolledRarity, tierMaxRarity[itemTier], wtMaxRarity[effectiveWT])
 *           (+ WT7 Instanced Boss <= 1.5% Transcendent probability gate)
 *   Step 2: Evaluate T12 Awakening (1.5x) ONLY if itemTier >= 12 AND finalRarity === 'transcendent' AND WT allows Awakening
 *   Step 3: Derive affix count, unique effects, capstone slots, and transcendent/awakened sockets strictly from finalRarity
 */
export function clampItemRarityPipeline(input: RarityClampPipelineInput): RarityClampPipelineResult {
  const rule = getWorldTierRarityRule(input.effectiveWT);
  const tierMaxRarity = getTierMaxRarity(input.itemTier, input.explicitTierMaxRarity);
  const wtMaxRarity = getWtMaxRarityForContext({
    effectiveWT: rule.worldTier,
    source: input.source,
  });

  const rolledRank = getItemTierRank(input.rolledRarity);
  const tierMaxRank = getItemTierRank(tierMaxRarity);
  const wtMaxRank = getItemTierRank(wtMaxRarity);

  let finalRank = Math.min(rolledRank, tierMaxRank, wtMaxRank);
  let clampedByWt7BossChance = false;

  // Enforce WT7 Instanced Dungeon/Raid Boss Transcendent chance <= 1.5%
  if (
    input.source === 'instanced_boss' &&
    rule.instancedBossTranscendentMaxChance !== undefined &&
    finalRank >= getItemTierRank('transcendent')
  ) {
    const roll = input.bossTranscendentGateRoll ?? 1; // deterministic default: fail unless explicitly rolled < 0.015
    if (!(roll >= 0 && roll < rule.instancedBossTranscendentMaxChance)) {
      finalRank = getItemTierRank('artifact');
      clampedByWt7BossChance = true;
    }
  }

  const finalRarity = getItemTierByRank(finalRank);
  const wasClamped = finalRank < rolledRank;
  const clampedByTier = tierMaxRank < rolledRank && finalRank === tierMaxRank;
  const clampedByWt = wtMaxRank < rolledRank && finalRank === wtMaxRank;

  // Step 2: Awakening strictly AFTER finalRarity clamp
  const awakeningApplied =
    Boolean(input.awakeningRequested) &&
    input.itemTier >= 12 &&
    finalRarity === 'transcendent' &&
    rule.awakeningAllowed;
  const awakeningStatMult = awakeningApplied ? T12_AWAKENING_STAT_MULT : 1.0;

  // Step 3: Downstream affix / unique / capstone / socket budgets strictly from finalRarity
  const budgets = getAllowedSocketsForRarity(finalRarity, awakeningApplied);
  const allowedUniqueEffects = finalRarity === 'transcendent' ? 2 : finalRarity === 'artifact' ? 1 : 0;

  return {
    rolledRarity: input.rolledRarity,
    tierMaxRarity,
    wtMaxRarity,
    finalRarity,
    wasClamped,
    clampedByTier,
    clampedByWt,
    clampedByWt7BossChance,
    awakeningApplied,
    awakeningStatMult,
    allowedAffixSlots: budgets.maxAffixes,
    allowedUniqueEffects,
    allowedCapstoneSlots: budgets.capstoneSlots,
    allowedTranscendentSockets: budgets.transcendentSockets,
    allowedAwakenedSockets: budgets.awakenedSockets,
  };
}

export interface SanitizeItemResult {
  changed: boolean;
  removedCapstoneAffixes: number;
  quarantinedSocketsCount: number;
  clearedAwakened: boolean;
}

/**
 * Prevents orphaned Transcendent/Awakened sockets, capstone affixes, excess affixes, or
 * awakened flags from surviving on an item whose finalRarity is below Transcendent or not awakened.
 */
export function sanitizeClampedItemInstanceInPlace(
  inst: ItemInstance,
  options?: { itemTier?: number; quarantineRemovedSockets?: boolean }
): SanitizeItemResult {
  let changed = false;
  let removedCapstoneAffixes = 0;
  let quarantinedSocketsCount = 0;
  let clearedAwakened = false;

  const isTranscendent = inst.tier === 'transcendent';
  const itemTier = options?.itemTier ?? 12;

  if (inst.awakened && (!isTranscendent || itemTier < 12)) {
    inst.awakened = false;
    clearedAwakened = true;
    changed = true;
  }

  const budgets = getAllowedSocketsForRarity(inst.tier, Boolean(inst.awakened));

  // Strip capstone affixes if below transcendent, and trim excess affixes above tier budget
  if (Array.isArray(inst.affixes) && inst.affixes.length > 0) {
    const kept = [];
    for (const af of inst.affixes) {
      if (af.isCapstone && budgets.capstoneSlots === 0) {
        removedCapstoneAffixes += 1;
        changed = true;
        continue;
      }
      if (kept.length < budgets.maxAffixes) {
        kept.push(af);
      } else {
        changed = true;
      }
    }
    if (kept.length !== inst.affixes.length) {
      inst.affixes = kept;
    }
  }

  // Strip or quarantine orphaned transcendent / awakened sockets
  if (Array.isArray(inst.sockets) && inst.sockets.length > 0) {
    const keptSockets: ItemSocket[] = [];
    const removedSockets: ItemSocket[] = [];
    let transcendentKept = 0;
    let awakenedKept = 0;

    for (const sock of inst.sockets) {
      if (sock.kind === 'transcendent') {
        if (transcendentKept < budgets.transcendentSockets) {
          keptSockets.push(sock);
          transcendentKept += 1;
        } else {
          removedSockets.push(sock);
        }
      } else if (sock.kind === 'awakened') {
        if (awakenedKept < budgets.awakenedSockets) {
          keptSockets.push(sock);
          awakenedKept += 1;
        } else {
          removedSockets.push(sock);
        }
      } else {
        keptSockets.push(sock);
      }
    }

    if (removedSockets.length > 0) {
      inst.sockets = keptSockets;
      quarantinedSocketsCount = removedSockets.length;
      changed = true;
      if (options?.quarantineRemovedSockets) {
        const existingQuarantine = Array.isArray(inst.quarantinedSockets)
          ? inst.quarantinedSockets
          : [];
        const existingIds = new Set(existingQuarantine.map((s) => s.id));
        for (const rm of removedSockets) {
          if (!existingIds.has(rm.id)) {
            existingQuarantine.push({ ...rm });
            existingIds.add(rm.id);
          }
        }
        inst.quarantinedSockets = existingQuarantine;
      }
    }
  }

  // Clear uniqueEffectId if tier does not support unique effects (below artifact)
  const rank = getItemTierRank(inst.tier);
  if (inst.uniqueEffectId && rank < getItemTierRank('artifact')) {
    delete inst.uniqueEffectId;
    changed = true;
  }

  return {
    changed,
    removedCapstoneAffixes,
    quarantinedSocketsCount,
    clearedAwakened,
  };
}

// ============================================================================
// 4. ACCOUNT-WIDE CRAFT / GAMBLE / REFORGE / SHOP RARITY GATES (WT5 / WT8)
// ============================================================================

export type RarityGatedActionKind = 'craft' | 'gamble' | 'reforge' | 'shop';

export const REQUIRED_WT_FOR_RARITY: Readonly<Partial<Record<ItemTierId, number>>> = Object.freeze({
  artifact: 5,
  transcendent: 8,
});

export interface AccountRarityGateResult {
  readonly allowed: boolean;
  readonly targetRarity: ItemTierId;
  readonly requiredWT: number;
  readonly unlockedWT: number;
  readonly code?: 'WT5_REQUIRED' | 'WT8_REQUIRED';
  readonly tooltipReason?: string;
}

/**
 * Canonical account-wide unlock check. Persists across Rebirth (highestWorldTierUnlocked is
 * preserved on account rebirth) and applies uniformly across gear, tools, artisan gear, and consumables.
 */
export function getAccountHighestUnlockedWT(account?: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null): number {
  if (!account) return 1;
  const highest = Math.max(
    1,
    Math.floor(account.highestWorldTierUnlocked || 1),
    Math.floor(account.activeWorldTier || 1)
  );
  return Math.min(10, highest);
}

/**
 * Enforce WT5 (Artifact) and WT8 (Transcendent) account-wide gates on crafting, gambling,
 * reforging, and shops across ALL item kinds (gear, tools, artisan gear, consumables, materials).
 */
export function evaluateAccountRarityGate(
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined,
  targetRarity: ItemTierId,
  actionKind: RarityGatedActionKind,
  itemKind?: ItemDef['kind'] | 'artisan_gear'
): AccountRarityGateResult {
  const unlockedWT = getAccountHighestUnlockedWT(account);
  const requiredWT = REQUIRED_WT_FOR_RARITY[targetRarity] ?? 1;

  if (unlockedWT >= requiredWT) {
    return {
      allowed: true,
      targetRarity,
      requiredWT,
      unlockedWT,
    };
  }

  const rarityLabel = targetRarity === 'transcendent' ? 'Transcendent' : 'Artifact';
  const wtLabel = getCanonicalWtDisplayName(requiredWT);
  const actionVerb =
    actionKind === 'craft'
      ? 'crafting'
      : actionKind === 'gamble'
        ? 'gambling'
        : actionKind === 'reforge'
          ? 'reforging'
          : 'purchasing';
  const kindSuffix = itemKind ? ` (${itemKind.replace('_', ' ')})` : '';
  const code = requiredWT >= 8 ? 'WT8_REQUIRED' : 'WT5_REQUIRED';

  return {
    allowed: false,
    targetRarity,
    requiredWT,
    unlockedWT,
    code,
    tooltipReason: `Requires ${wtLabel} account unlock for ${rarityLabel} ${actionVerb}${kindSuffix} (current highest WT: ${unlockedWT}).`,
  };
}

/**
 * Maximum rarity an account is permitted to roll/acquire via craft/gamble/reforge/shop.
 * Returns 'epic' if highestUnlockedWT < 5, 'artifact' if < 8, 'transcendent' if >= 8.
 */
export function getAccountMaxCraftOrShopRarity(
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined
): ItemTierId {
  const unlockedWT = getAccountHighestUnlockedWT(account);
  if (unlockedWT >= 8) return 'transcendent';
  if (unlockedWT >= 5) return 'artifact';
  return 'epic';
}

// ============================================================================
// 5. OFFLINE / PASSIVE <= 20% CAP SCOPE (GOLD + AWAKENING ONLY — NEVER RARITY)
// ============================================================================

export const OFFLINE_PASSIVE_CAP_RATIO = 0.2;

export const OFFLINE_PASSIVE_CAP_SCOPE = Object.freeze({
  appliesToPassiveGold: true,
  appliesToOfflineGold: true,
  appliesToOfflineAwakeningScale: true,
  appliesToItemDropRarity: false,
} as const);

/**
 * Clamp passive or offline gold earnings to <= 20% of the active baseline rate.
 * NEVER applies to item drop rarity (item drops obey exact WT clamp matrix).
 */
export function capOfflinePassiveGold(rawGold: number, activeBaselineGold: number): number {
  const safeRaw = Math.max(0, Number.isFinite(rawGold) ? rawGold : 0);
  const safeBaseline = Math.max(0, Number.isFinite(activeBaselineGold) ? activeBaselineGold : 0);
  const maxAllowed = Math.floor(safeBaseline * OFFLINE_PASSIVE_CAP_RATIO);
  return Math.min(safeRaw, maxAllowed);
}

/**
 * Clamp offline Awakening progress/scaling to <= 20% of active Awakening progression.
 * NEVER alters item drop rarity ceilings.
 */
export function capOfflineAwakeningScale(rawAwakeningGain: number, activeBaselineGain: number): number {
  const safeRaw = Math.max(0, Number.isFinite(rawAwakeningGain) ? rawAwakeningGain : 0);
  const safeBaseline = Math.max(0, Number.isFinite(activeBaselineGain) ? activeBaselineGain : 0);
  const maxAllowed = safeBaseline * OFFLINE_PASSIVE_CAP_RATIO;
  return Math.min(safeRaw, maxAllowed);
}

export interface OfflineChestPayoutInput {
  rolledRarity: ItemTierId;
  itemTier: number;
  effectiveWT: number;
  source: DropEncounterSource;
  explicitTierMaxRarity?: ItemTierId;
  bossTranscendentGateRoll?: number;
  awakeningRequested?: boolean;
  rawGold: number;
  activeBaselineGold: number;
  rawAwakeningGain?: number;
  activeBaselineAwakeningGain?: number;
  rawWtScaleBonus?: number;
  activeBaselineWtScaleBonus?: number;
}

export interface OfflineChestPayoutResult {
  readonly finalRarity: ItemTierId;
  readonly awakeningApplied: boolean;
  readonly goldPayout: number;
  readonly awakeningPayout: number;
  readonly wtScalePayout: number;
  readonly pipelineResult: RarityClampPipelineResult;
}

/**
 * Offline/AFK chest payout evaluator (v1.1.0 Part 5):
 * - Applies exact finalRarity WT clamp pipeline (NEVER degraded by offline 20% cap).
 * - Caps offline gold AND offline Awakening/WT scaling at <= 20% passive gold/active anchor.
 */
export function evaluateOfflineChestPayout(
  input: OfflineChestPayoutInput
): OfflineChestPayoutResult {
  const pipelineResult = clampItemRarityPipeline({
    rolledRarity: input.rolledRarity,
    itemTier: input.itemTier,
    effectiveWT: input.effectiveWT,
    source: input.source,
    explicitTierMaxRarity: input.explicitTierMaxRarity,
    bossTranscendentGateRoll: input.bossTranscendentGateRoll,
    awakeningRequested: input.awakeningRequested,
  });
  const goldPayout = capOfflinePassiveGold(input.rawGold, input.activeBaselineGold);
  const awakeningPayout = capOfflineAwakeningScale(
    input.rawAwakeningGain ?? 0,
    input.activeBaselineAwakeningGain ?? input.activeBaselineGold
  );
  const wtScalePayout = capOfflineAwakeningScale(
    input.rawWtScaleBonus ?? 0,
    input.activeBaselineWtScaleBonus ?? input.activeBaselineGold
  );
  return {
    finalRarity: pipelineResult.finalRarity,
    awakeningApplied: pipelineResult.awakeningApplied,
    goldPayout,
    awakeningPayout,
    wtScalePayout,
    pipelineResult,
  };
}

// ============================================================================
// 6. v1.1.0 PART 2: LEGACY-CLAMPED DETECTION & SHARED BANK DEPOSIT RULE
// ============================================================================

export const LEGACY_CLAMPED_BANK_DEPOSIT_REASON =
  'Legacy-clamped items exceed your current World Tier cap and cannot be deposited into the Shared Bank (withdrawal to Carried Bag is allowed).';

/**
 * Maximum unrestricted item rarity allowed for an account's highest unlocked World Tier.
 * WT1-2: Rare | WT3-4: Epic | WT5-7: Artifact | WT8-10: Transcendent.
 */
export function getAccountMaxUnclampedRarity(
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined
): ItemTierId {
  const unlockedWT = getAccountHighestUnlockedWT(account);
  const bossCap = getWtMaxRarityForContext({
    effectiveWT: unlockedWT,
    source: 'instanced_boss',
  });
  const accountGateCap = getAccountMaxCraftOrShopRarity(account);
  const minRank = Math.min(getItemTierRank(bossCap), getItemTierRank(accountGateCap));
  return getItemTierByRank(minRank);
}

/**
 * Returns true if an equipment/tool ItemInstance exceeds the canonical WT clamp
 * or material-tier rarity ceiling for the account's highest unlocked World Tier.
 */
export function isItemExceedingAccountWtClamp(params: {
  inst: Pick<ItemInstance, 'tier' | 'awakened'>;
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined;
  itemTier: number;
  explicitTierMaxRarity?: ItemTierId;
}): boolean {
  const { inst, account, itemTier, explicitTierMaxRarity } = params;
  const unlockedWT = getAccountHighestUnlockedWT(account);
  const instRank = getItemTierRank(inst.tier);
  const tierMaxRarity = getTierMaxRarity(itemTier, explicitTierMaxRarity);
  const accountWtMaxRarity = getAccountMaxUnclampedRarity(account);
  const effectiveMaxRank = Math.min(
    getItemTierRank(tierMaxRarity),
    getItemTierRank(accountWtMaxRarity)
  );
  if (instRank > effectiveMaxRank) {
    return true;
  }
  if (inst.awakened && (unlockedWT < 10 || itemTier < 12 || inst.tier !== 'transcendent')) {
    return true;
  }
  return false;
}

// ============================================================================
// 7. v1.1.0 PART 3: UTILITY/SCROLL CONSUMABLE WORLD TIER GATING
// ============================================================================

export const WT_GATED_UTILITY_CONSUMABLE_FAMILIES: readonly string[] = Object.freeze([
  'dungeon_key_catalyst',
  'xp_mastery_scroll',
]);

export const UTILITY_CONSUMABLE_WT_BY_TIER: Readonly<Record<number, number>> = Object.freeze({
  1: 1,
  2: 1,
  3: 1,
  4: 1,
  5: 5,
  6: 5,
  7: 7,
  8: 7,
  9: 9,
  10: 9,
  11: 10,
  12: 10,
});

export interface ConsumableWtGateResult {
  readonly allowed: boolean;
  readonly requiredWT: number;
  readonly unlockedWT: number;
  readonly code?: 'CONSUMABLE_WT_REQUIRED';
  readonly badgeLabel?: string;
  readonly tooltipReason?: string;
}

/**
 * Resolve required account World Tier for a consumable item.
 * - Combat/Recovery (6 families) and Lifeskill (9 families): NOT WT-gated (returns 1).
 * - Salvage/Repair Kit (`wtGateExempt: true`): EXEMPT (returns 1).
 * - Exempt station/rune consumables (`exemptFromTierMatrix: true`): NOT WT-gated (returns 1).
 * - Utility/Scroll (`dungeon_key_catalyst`, `xp_mastery_scroll`):
 *   T1-T4 -> WT1, T5-T6 -> WT5, T7-T8 -> WT7, T9-T10 -> WT9, T11-T12 -> WT10.
 */
export function getConsumableMinWorldTier(
  itemDef:
    | Pick<
        ItemDef,
        | 'kind'
        | 'tierIndex'
        | 'consumableFamilyId'
        | 'consumableFamilyGroup'
        | 'wtGateExempt'
        | 'minWorldTier'
        | 'exemptFromTierMatrix'
      >
    | null
    | undefined
): number {
  if (!itemDef || itemDef.kind !== 'consumable') return 1;
  if (itemDef.exemptFromTierMatrix || itemDef.wtGateExempt) return 1;
  if (
    itemDef.consumableFamilyGroup === 'combat_recovery' ||
    itemDef.consumableFamilyGroup === 'lifeskill'
  ) {
    return 1;
  }
  if (
    itemDef.consumableFamilyId &&
    WT_GATED_UTILITY_CONSUMABLE_FAMILIES.includes(itemDef.consumableFamilyId)
  ) {
    const tier = Math.max(1, Math.min(12, Math.floor(itemDef.tierIndex ?? 1)));
    return UTILITY_CONSUMABLE_WT_BY_TIER[tier] ?? 1;
  }
  if (typeof itemDef.minWorldTier === 'number' && Number.isFinite(itemDef.minWorldTier)) {
    return Math.max(1, Math.min(10, Math.floor(itemDef.minWorldTier)));
  }
  return 1;
}

/**
 * Evaluate Utility/Scroll World Tier gate against `account.highestWorldTierUnlocked`
 * (which persists across Rebirth). Never consumes inputs/catalysts or downgrades output.
 */
export function evaluateConsumableWtGate(
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined,
  itemDef:
    | Pick<
        ItemDef,
        | 'kind'
        | 'tierIndex'
        | 'consumableFamilyId'
        | 'consumableFamilyGroup'
        | 'wtGateExempt'
        | 'minWorldTier'
        | 'exemptFromTierMatrix'
      >
    | null
    | undefined,
  actionKind: RarityGatedActionKind = 'craft'
): ConsumableWtGateResult {
  const unlockedWT = getAccountHighestUnlockedWT(account);
  const requiredWT = getConsumableMinWorldTier(itemDef);
  if (requiredWT <= 1 || unlockedWT >= requiredWT) {
    return {
      allowed: true,
      requiredWT,
      unlockedWT,
    };
  }
  const actionVerb =
    actionKind === 'craft'
      ? 'craft'
      : actionKind === 'gamble'
        ? 'gamble'
        : actionKind === 'reforge'
          ? 'reforge'
          : 'purchase';
  const wtLabel = getCanonicalWtDisplayName(requiredWT);
  return {
    allowed: false,
    requiredWT,
    unlockedWT,
    code: 'CONSUMABLE_WT_REQUIRED',
    badgeLabel: `Requires WT ${requiredWT}`,
    tooltipReason: `Requires WT ${requiredWT} (${wtLabel}) account unlock to ${actionVerb} this Utility consumable (current highest WT: ${unlockedWT}).`,
  };
}

export function isConsumableExceedingAccountWtGate(
  account: Pick<AccountState, 'highestWorldTierUnlocked' | 'activeWorldTier'> | null | undefined,
  itemDef:
    | Pick<
        ItemDef,
        | 'kind'
        | 'tierIndex'
        | 'consumableFamilyId'
        | 'consumableFamilyGroup'
        | 'wtGateExempt'
        | 'minWorldTier'
        | 'exemptFromTierMatrix'
      >
    | null
    | undefined
): boolean {
  return !evaluateConsumableWtGate(account, itemDef, 'craft').allowed;
}


