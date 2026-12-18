import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  CharacterState,
  ContentId,
  ItemInstance,
  ItemTierId,
  RngStateTuple,
  ToolDef,
} from '../types/schema';
import { nextFloatInPlace } from './rng';

export const DEFAULT_RAW_GATHER_TIER_WEIGHTS: Record<ItemTierId, number> = {
  poor: 10,
  common: 80,
  uncommon: 10,
  rare: 2,
  epic: 0,
  artifact: 0,
  transcendent: 0,
};

export interface EquippedToolInfo {
  instance: ItemInstance;
  toolDef: ToolDef;
  isBroken: boolean;
}

export function isItemBroken(inst: ItemInstance | null | undefined): boolean {
  if (!inst) return false;
  if (inst.maxDurability !== undefined && inst.maxDurability > 0) {
    return (inst.durability ?? 0) <= 0;
  }
  return inst.durability !== undefined && inst.durability <= 0;
}

export function getBrokenEffectivenessMult(inst: ItemInstance | null | undefined): number {
  return isItemBroken(inst) ? 0.01 : 1;
}

const tierRankMapCache = new WeakMap<ContentRegistry, Record<string, number>>();
let lastTierReg: ContentRegistry | undefined;
let lastTierRanks: Record<string, number> | undefined;

function getTierRankTable(registry: ContentRegistry): Record<string, number> {
  if (registry === lastTierReg && lastTierRanks) {
    return lastTierRanks;
  }
  let ranks = tierRankMapCache.get(registry);
  if (!ranks) {
    ranks = Object.create(null) as Record<string, number>;
    const all = registry.itemTiers.all();
    for (let i = 0; i < all.length; i++) {
      ranks[all[i].id] = all[i].rank;
    }
    tierRankMapCache.set(registry, ranks);
  }
  lastTierReg = registry;
  lastTierRanks = ranks;
  return ranks;
}

export function getTierRank(
  tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): number {
  return getTierRankTable(registry)[tierId] ?? 1;
}

let lastMsReg: ContentRegistry | undefined;
let lastMsLen = -1;
let lastMsTail: string | undefined;
let lastMsBonus = 0;

export function getMilestoneQsBonus(
  account: AccountState,
  registry: ContentRegistry = contentRegistry
): number {
  const unlocked = account.unlockedMilestoneIds;
  const len = unlocked.length;
  if (len === 0) return 0;
  const tail = unlocked[len - 1];
  if (registry === lastMsReg && len === lastMsLen && tail === lastMsTail) {
    return lastMsBonus;
  }
  let bonus = 0;
  for (let i = 0; i < len; i++) {
    const ms = registry.milestones.get(unlocked[i]);
    const mods = ms?.rewards.modifiers;
    if (!mods) continue;
    for (let j = 0; j < mods.length; j++) {
      if (mods[j].stat === 'craftingQsBonus' && mods[j].op === 'add') {
        bonus += mods[j].value;
      }
    }
  }
  lastMsReg = registry;
  lastMsLen = len;
  lastMsTail = tail;
  lastMsBonus = bonus;
  return bonus;
}

const toolByItemIdCache = new WeakMap<ContentRegistry, Map<ContentId, ToolDef>>();
let lastToolReg: ContentRegistry | undefined;
let lastToolMap: Map<ContentId, ToolDef> | undefined;

function getToolByItemId(registry: ContentRegistry, itemId: ContentId): ToolDef | undefined {
  let map: Map<ContentId, ToolDef> | undefined;
  if (registry === lastToolReg && lastToolMap) {
    map = lastToolMap;
  } else {
    map = toolByItemIdCache.get(registry);
    if (!map) {
      map = new Map();
      const tools = registry.tools.all();
      for (let i = 0; i < tools.length; i++) {
        map.set(tools[i].itemId, tools[i]);
      }
      toolByItemIdCache.set(registry, map);
    }
    lastToolReg = registry;
    lastToolMap = map;
  }
  return map.get(itemId);
}

export function findEquippedToolDef(
  character: CharacterState,
  toolType: string,
  registry: ContentRegistry = contentRegistry
): ToolDef | undefined {
  const equipTool = character.equipment.tool;
  if (equipTool) {
    const equipToolDef = getToolByItemId(registry, equipTool.itemId);
    if (equipToolDef && equipToolDef.toolType === toolType) {
      return equipToolDef;
    }
  }
  const inst = character.toolBelt[toolType];
  if (!inst) {
    return undefined;
  }
  const toolDef = getToolByItemId(registry, inst.itemId);
  return toolDef && toolDef.toolType === toolType ? toolDef : undefined;
}

export function findEquippedTool(
  character: CharacterState,
  toolType: string,
  registry: ContentRegistry = contentRegistry
): EquippedToolInfo | null {
  const equipTool = character.equipment.tool;
  if (equipTool) {
    const equipToolDef = getToolByItemId(registry, equipTool.itemId);
    if (equipToolDef && equipToolDef.toolType === toolType) {
      return { instance: equipTool, toolDef: equipToolDef, isBroken: (equipTool.durability ?? 0) <= 0 };
    }
  }
  const inst = character.toolBelt[toolType];
  if (!inst) {
    return null;
  }
  const toolDef = getToolByItemId(registry, inst.itemId);
  if (toolDef && toolDef.toolType === toolType) {
    return { instance: inst, toolDef, isBroken: (inst.durability ?? 0) <= 0 };
  }
  return null;
}

export function getStationQsBonus(
  stationId: ContentId | undefined,
  stationTier: number,
  registry: ContentRegistry = contentRegistry
): number {
  if (!stationId || stationTier <= 0) return 0;
  const station = registry.stations.get(stationId);
  const tierDef = station?.tiers.find((t) => t.tier === stationTier);
  return tierDef?.qsBonus ?? stationTier * 0.15;
}

export function getStationSpeedBonusPct(
  stationId: ContentId | undefined,
  stationTier: number,
  registry: ContentRegistry = contentRegistry
): number {
  if (!stationId || stationTier <= 0) return 0;
  const station = registry.stations.get(stationId);
  const tierDef = station?.tiers.find((t) => t.tier === stationTier);
  if (tierDef?.speedBonusPct !== undefined) return tierDef.speedBonusPct;
  return stationTier >= 3 ? 22 : stationTier === 2 ? 10 : 0;
}

/**
 * Unified Quality Score formula (Section 6.4, extended smoothly to Lv 500):
 * Base skill margin up to +2.0 for (skill - req)/50, plus gentle +0.005/level bonus beyond +100 margin up to +3.5 at Lv 500.
 */
export function computeQualityScoreFast(
  skillLevel: number,
  levelReq: number,
  effectiveMasteryLevel: number,
  toolTier: number,
  stationTier: number,
  racialBonus: number,
  classBonus: number,
  luck: number,
  milestoneQsBonus: number,
  avgInputTierRank: number
): number {
  const rawDiff = skillLevel - levelReq;
  let skillMargin = 0;
  if (rawDiff > 0) {
    if (rawDiff <= 100) {
      skillMargin = rawDiff / 50;
    } else {
      skillMargin = Math.min(3.5, 2.0 + (rawDiff - 100) * 0.004);
    }
  }
  const masteryPart = effectiveMasteryLevel > 0 ? effectiveMasteryLevel * 0.01 : 0;
  const toolPart = toolTier > 0 ? toolTier * 0.15 : 0;
  const stationPart = stationTier > 0 ? stationTier * 0.15 : 0;
  const luckPart = luck / 200;
  const inputTierPart = avgInputTierRank > 1 ? (avgInputTierRank - 1) * 0.25 : 0;

  return (
    skillMargin +
    masteryPart +
    toolPart +
    stationPart +
    racialBonus +
    classBonus +
    luckPart +
    milestoneQsBonus +
    inputTierPart
  );
}

export function computeQualityScore(params: {
  skillLevel: number;
  levelReq: number;
  effectiveMasteryLevel: number;
  toolTier: number;
  stationTier: number;
  racialBonus?: number;
  classBonus?: number;
  luck?: number;
  milestoneQsBonus?: number;
  avgInputTierRank?: number;
}): number {
  return computeQualityScoreFast(
    params.skillLevel,
    params.levelReq,
    params.effectiveMasteryLevel,
    params.toolTier,
    params.stationTier,
    params.racialBonus ?? 0,
    params.classBonus ?? 0,
    params.luck ?? 0,
    params.milestoneQsBonus ?? 0,
    params.avgInputTierRank ?? 1
  );
}

/**
 * Deterministic 7-tier item roll bounded strictly by Material Tier ceiling
 * and Artifact/Transcendent special-recipe gating (`allowsHighTierCraft`).
 */
const TIER_WEIGHT_SCRATCH = new Float64Array(8);

export function rollCraftedItemTierWithMaxRank(
  qs: number,
  baseWeights: Record<ItemTierId, number>,
  maxAllowedRank: number,
  rng: RngStateTuple,
  tiers: readonly { id: ItemTierId; rank: number; shiftCoef: number }[],
  minInputTierRank?: number,
  maxInputTierRank?: number
): ItemTierId {
  const len = tiers.length;

  // v0.8.0 Input-Rarity Crafting Rules:
  // - Matching rarity inputs guarantee output of that rarity (bounded by material ceiling & allowsHighTierCraft).
  // - Mixed rarity inputs roll strictly within [minInputRank, maxInputRank] (clamped by maxAllowedRank),
  //   nudged upward by Quality Score (skill/mastery/station/synergy/tool).
  if (minInputTierRank !== undefined && maxInputTierRank !== undefined) {
    const effMin = Math.max(0, Math.min(minInputTierRank, maxAllowedRank));
    const effMax = Math.max(effMin, Math.min(maxInputTierRank, maxAllowedRank));
    if (effMin === effMax) {
      for (let i = 0; i < len; i++) {
        if (tiers[i].rank === effMin) return tiers[i].id;
      }
      return tiers[0]?.id ?? 'common';
    }

    let totalWeight = 0;
    let lastEligibleIdx = -1;
    const qsBoost = Math.max(0, qs);
    for (let i = 0; i < len; i++) {
      const t = tiers[i];
      if (t.rank < effMin || t.rank > effMax) {
        TIER_WEIGHT_SCRATCH[i] = 0;
        continue;
      }
      const rawBase = baseWeights[t.id] ?? 0;
      const baseW = rawBase > 0 ? rawBase : 20;
      // Nudge probability smoothly toward higher ranks within [effMin, effMax] as QS increases
      const stepFromMin = t.rank - effMin;
      const adjW = baseW * Math.pow(1 + qsBoost * 0.5, stepFromMin);
      TIER_WEIGHT_SCRATCH[i] = adjW;
      totalWeight += adjW;
      lastEligibleIdx = i;
    }

    if (lastEligibleIdx === -1 || totalWeight <= 0) {
      for (let i = 0; i < len; i++) {
        if (tiers[i].rank === effMin) return tiers[i].id;
      }
      return tiers[0]?.id ?? 'common';
    }

    let roll = nextFloatInPlace(rng) * totalWeight;
    for (let i = 0; i < len; i++) {
      const w = TIER_WEIGHT_SCRATCH[i];
      if (w > 0) {
        roll -= w;
        if (roll <= 0) {
          return tiers[i].id;
        }
      }
    }
    return tiers[lastEligibleIdx].id;
  }

  let totalWeight = 0;
  let lastEligibleIdx = -1;

  for (let i = 0; i < len; i++) {
    const t = tiers[i];
    if (t.rank > maxAllowedRank) {
      TIER_WEIGHT_SCRATCH[i] = 0;
      continue;
    }
    const baseW = baseWeights[t.id] ?? 0;
    if (baseW <= 0) {
      TIER_WEIGHT_SCRATCH[i] = 0;
      continue;
    }
    const adjW = baseW * (1 + qs * t.shiftCoef);
    if (adjW > 0) {
      TIER_WEIGHT_SCRATCH[i] = adjW;
      totalWeight += adjW;
      lastEligibleIdx = i;
    } else {
      TIER_WEIGHT_SCRATCH[i] = 0;
    }
  }

  if (lastEligibleIdx === -1 || totalWeight <= 0) {
    const fallbackRank = 1 < maxAllowedRank ? 1 : maxAllowedRank;
    for (let i = 0; i < len; i++) {
      if (tiers[i].rank === fallbackRank) return tiers[i].id;
    }
    return tiers[0]?.id ?? 'common';
  }

  let roll = nextFloatInPlace(rng) * totalWeight;
  for (let i = 0; i < len; i++) {
    const w = TIER_WEIGHT_SCRATCH[i];
    if (w > 0) {
      roll -= w;
      if (roll <= 0) {
        return tiers[i].id;
      }
    }
  }
  return tiers[lastEligibleIdx].id;
}

export function rollCraftedItemTierFast(
  qs: number,
  baseWeights: Record<ItemTierId, number>,
  materialCeiling: ItemTierId,
  allowsHighTierCraft: boolean,
  rng: RngStateTuple,
  reg: ContentRegistry = contentRegistry,
  minInputTierRank?: number,
  maxInputTierRank?: number
): ItemTierId {
  const tiers = reg.itemTiers.all();
  const ranks = getTierRankTable(reg);
  const ceilingRank = ranks[materialCeiling] ?? 1;
  const epicRank = ranks['epic'] ?? 4;
  const maxAllowedRank = allowsHighTierCraft
    ? ceilingRank
    : ceilingRank < epicRank
      ? ceilingRank
      : epicRank;
  return rollCraftedItemTierWithMaxRank(
    qs,
    baseWeights,
    maxAllowedRank,
    rng,
    tiers,
    minInputTierRank,
    maxInputTierRank
  );
}

export function rollCraftedItemTier(params: {
  qs: number;
  baseWeights: Record<ItemTierId, number>;
  materialCeiling: ItemTierId;
  allowsHighTierCraft: boolean;
  rng: RngStateTuple;
  registry?: ContentRegistry;
  minInputTierRank?: number;
  maxInputTierRank?: number;
}): ItemTierId {
  return rollCraftedItemTierFast(
    params.qs,
    params.baseWeights,
    params.materialCeiling,
    params.allowsHighTierCraft,
    params.rng,
    params.registry ?? contentRegistry,
    params.minInputTierRank,
    params.maxInputTierRank
  );
}
