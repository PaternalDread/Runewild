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
}

export function getTierRank(
  tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): number {
  return registry.itemTiers.get(tierId)?.rank ?? 1;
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

function getToolByItemId(registry: ContentRegistry, itemId: ContentId): ToolDef | undefined {
  let map = toolByItemIdCache.get(registry);
  if (!map) {
    map = new Map();
    const tools = registry.tools.all();
    for (let i = 0; i < tools.length; i++) {
      map.set(tools[i].itemId, tools[i]);
    }
    toolByItemIdCache.set(registry, map);
  }
  return map.get(itemId);
}

export function findEquippedTool(
  character: CharacterState,
  toolType: string,
  registry: ContentRegistry = contentRegistry
): EquippedToolInfo | null {
  const inst = character.toolBelt[toolType];
  if (!inst || (inst.durability ?? 0) <= 0) {
    return null;
  }
  const toolDef = getToolByItemId(registry, inst.itemId);
  if (toolDef && toolDef.toolType === toolType) {
    return { instance: inst, toolDef };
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

/**
 * Unified Quality Score formula (Section 6.4):
 * QS = clamp((skill - req)/50, 0, 2.0) + mastery_lvl*0.01 + tool_tier*0.15 + station_tier*0.15
 *    + racial_bonus + class_bonus + luck/200 + milestone_qs_bonus + input_tier_bonus
 */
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
  const skillMargin = Math.max(0, Math.min(2.0, (params.skillLevel - params.levelReq) / 50));
  const masteryPart = Math.max(0, params.effectiveMasteryLevel) * 0.01;
  const toolPart = Math.max(0, params.toolTier) * 0.15;
  const stationPart = Math.max(0, params.stationTier) * 0.15;
  const racialPart = params.racialBonus ?? 0;
  const classPart = params.classBonus ?? 0;
  const luckPart = (params.luck ?? 0) / 200;
  const milestonePart = params.milestoneQsBonus ?? 0;
  const inputTierPart = Math.max(0, ((params.avgInputTierRank ?? 1) - 1) * 0.25);

  return (
    skillMargin +
    masteryPart +
    toolPart +
    stationPart +
    racialPart +
    classPart +
    luckPart +
    milestonePart +
    inputTierPart
  );
}

/**
 * Deterministic 7-tier item roll bounded strictly by Material Tier ceiling
 * and Artifact/Transcendent special-recipe gating (`allowsHighTierCraft`).
 */
const TIER_WEIGHT_SCRATCH = new Float64Array(8);

export function rollCraftedItemTier(params: {
  qs: number;
  baseWeights: Record<ItemTierId, number>;
  materialCeiling: ItemTierId;
  allowsHighTierCraft: boolean;
  rng: RngStateTuple;
  registry?: ContentRegistry;
}): ItemTierId {
  const reg = params.registry ?? contentRegistry;
  const tiers = reg.itemTiers.all();
  const ceilingRank = getTierRank(params.materialCeiling, reg);
  const epicRank = getTierRank('epic', reg);
  const maxAllowedRank = params.allowsHighTierCraft
    ? ceilingRank
    : Math.min(ceilingRank, epicRank);

  const qs = params.qs;
  const baseWeights = params.baseWeights;
  const len = tiers.length;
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
    const fallbackRank = Math.min(1, maxAllowedRank);
    for (let i = 0; i < len; i++) {
      if (tiers[i].rank === fallbackRank) return tiers[i].id;
    }
    return tiers[0]?.id ?? 'common';
  }

  let roll = nextFloatInPlace(params.rng) * totalWeight;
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
