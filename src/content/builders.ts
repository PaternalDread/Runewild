// Typed, deterministic content builders for Runewild Post-MVP expansion.
// Generates T1-T12 material ladders, tools, actions, recipes, masteries, milestones, passives,
// and matching English string entries with static deterministic IDs.

import { computeTieredToolStats } from '../sim/mechanics';
import type {
  ActionDef,
  ContentId,
  ItemDef,
  ItemTierId,
  MasteryDef,
  MaterialDef,
  MilestoneDef,
  Modifier,
  PassiveDef,
  RecipeDef,
  SkillMechanicParams,
  SkillMechanicType,
  StringTable,
  ToolDef,
  UnlockCondition,
  XpCurveDef,
} from '../types/schema';

export const STANDARD_SKILL_XP_CURVE: XpCurveDef = {
  baseXp: 80,
  growthRate: 1.12,
  softCapLevel: 100,
  softCapExponent: 1.35,
};

export const STANDARD_MASTERY_XP_CURVE: XpCurveDef = {
  baseXp: 60,
  growthRate: 1.09,
  softCapLevel: 99,
  softCapExponent: 1.25,
};

export const MATERIAL_TIER_LEVEL_BANDS: readonly [number, number][] = [
  [1, 10],
  [10, 20],
  [20, 35],
  [35, 50],
  [50, 65],
  [65, 80],
  [80, 95],
  [95, 110],
  [110, 130],
  [130, 150],
  [150, 175],
  [175, 200],
];

export const MATERIAL_TIER_CEILINGS: readonly ItemTierId[] = [
  'uncommon',
  'rare',
  'rare',
  'epic',
  'epic',
  'epic',
  'artifact',
  'artifact',
  'artifact',
  'transcendent',
  'transcendent',
  'transcendent',
];

export const STANDARD_RECIPE_TIER_WEIGHTS: Record<ItemTierId, number> = {
  poor: 12,
  common: 72,
  uncommon: 14,
  rare: 2,
  epic: 0,
  artifact: 0,
  transcendent: 0,
};

export const MID_RECIPE_TIER_WEIGHTS: Record<ItemTierId, number> = {
  poor: 6,
  common: 54,
  uncommon: 28,
  rare: 10,
  epic: 2,
  artifact: 0,
  transcendent: 0,
};

export interface MaterialLadderEntrySpec {
  id: ContentId;
  nameKey: string;
  label: string;
  tierIndex: number; // 1..12
}

export function buildMaterialLadder(
  ladder: MaterialDef['ladder'],
  entries: readonly MaterialLadderEntrySpec[],
  strings: StringTable,
  scale = { statMult: 1, durabilityMult: 1, valueMult: 1 }
): MaterialDef[] {
  return entries.map((entry) => {
    const t = Math.max(1, Math.min(12, entry.tierIndex));
    const band = MATERIAL_TIER_LEVEL_BANDS[t - 1];
    const ceiling = MATERIAL_TIER_CEILINGS[t - 1];
    strings[entry.nameKey] = entry.label;

    const baseStat = Math.max(
      2,
      Math.round((5 * Math.pow(1.48, t - 1)) * scale.statMult)
    );
    const baseDurability = Math.max(
      10,
      Math.round((35 + (t - 1) * 40 + (t - 1) * (t - 1) * 16) * scale.durabilityMult)
    );
    const baseValue = Math.max(
      2,
      Math.round((4 * Math.pow(1.9, t - 1)) * scale.valueMult)
    );

    const def: MaterialDef = {
      id: entry.id,
      ladder,
      tierIndex: t,
      nameKey: entry.nameKey,
      levelBand: [band[0], band[1]],
      baseStat,
      baseDurability,
      baseValue,
      maxItemTierCeiling: ceiling,
    };

    if (t === 12) {
      def.awakeningScale = { statMult: 1.5, xpMult: 1.35, valueMult: 2.0 };
    }
    return def;
  });
}

export interface ToolSpec {
  id: ContentId; // tool def id e.g. tool_copper_chisel
  itemId: ContentId; // item def id e.g. item_copper_chisel
  name: string;
  desc: string;
  imageKey: string;
  materialId: ContentId;
  toolType: string;
  tier: number;
  baseValue: number;
  repairMaterialItemId: ContentId;
}

export function buildToolPair(
  spec: ToolSpec,
  strings: StringTable
): { item: ItemDef; tool: ToolDef } {
  const stats = computeTieredToolStats(spec.tier);
  const nameKey = `item.${spec.itemId.replace(/^item_/, '')}.name`;
  const descriptionKey = `item.${spec.itemId.replace(/^item_/, '')}.desc`;
  strings[nameKey] = spec.name;
  strings[descriptionKey] = spec.desc;

  const item: ItemDef = {
    id: spec.itemId,
    nameKey,
    descriptionKey,
    imageKey: spec.imageKey,
    kind: 'tool',
    materialId: spec.materialId,
    baseStats: { speedBonusPct: stats.speedBonusPct, qsBonus: stats.qsBonus },
    baseDurability: stats.maxDurability,
    baseValue: spec.baseValue,
    stackable: false,
    repairCost: {
      goldPerDurability: Math.round((0.18 + spec.tier * 0.08) * 100) / 100,
      materialItemId: spec.repairMaterialItemId,
      materialQty: 1,
      fieldFailChance: Math.max(0.08, 0.2 - spec.tier * 0.02),
    },
    tags: ['tool', spec.toolType, `tier_${spec.tier}`],
  };

  const tool: ToolDef = {
    id: spec.id,
    itemId: spec.itemId,
    toolType: spec.toolType,
    tier: spec.tier,
    speedBonusPct: stats.speedBonusPct,
    qsBonus: stats.qsBonus,
    failReductionPct: stats.failReductionPct,
    maxDurability: stats.maxDurability,
  };

  return { item, tool };
}

export interface ActionBuilderSpec {
  id: ContentId;
  skillId: ContentId;
  name: string;
  levelReq: number;
  durationTicks: number; // Must be integer multiple of 10
  inputs?: { itemId: ContentId; quantity: number }[];
  outputs: { itemId: ContentId; minQty: number; maxQty: number; chance?: number }[];
  byproducts?: { itemId: ContentId; quantity: number; chance: number }[];
  xp: number;
  masteryXp?: number;
  failureChance?: number;
  wasteItemId?: ContentId;
  stationReq?: { stationId: ContentId; minTier: number };
  toolReq?: { toolType: string; minTier: number };
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  unlockConditions?: UnlockCondition[];
  isPassiveEligible?: boolean;
  tags: string[];
}

export function buildActionWithMastery(
  spec: ActionBuilderSpec,
  strings: StringTable
): { action: ActionDef; mastery: MasteryDef } {
  const safeTicks = Math.max(10, Math.round(spec.durationTicks / 10) * 10);
  const keySlug = spec.id.replace(/^act_/, '');
  const nameKey = `action.${keySlug}.name`;
  strings[nameKey] = spec.name;

  const masteryId = `mast_${spec.id}`;
  const action: ActionDef = {
    id: spec.id,
    skillId: spec.skillId,
    nameKey,
    levelReq: spec.levelReq,
    durationTicks: safeTicks,
    inputs: spec.inputs ?? [],
    outputs: spec.outputs.map((o) => ({
      itemId: o.itemId,
      minQty: o.minQty,
      maxQty: o.maxQty,
      chance: o.chance ?? 1,
    })),
    byproducts: spec.byproducts ?? [],
    xp: spec.xp,
    masteryXp: spec.masteryXp ?? Math.max(6, Math.round(spec.xp * 0.4)),
    failureChance: spec.failureChance ?? 0.04,
    failureRule: {
      consumeInputs: (spec.inputs?.length ?? 0) > 0,
      partialXpRatio: 0.25,
      wasteItemId: spec.wasteItemId,
      toolWearMult: 1,
    },
    stationReq: spec.stationReq,
    toolReq: spec.toolReq,
    mechanicType: spec.mechanicType,
    mechanicParams: spec.mechanicParams,
    unlockConditions: spec.unlockConditions ?? [],
    masteryId,
    isPassiveEligible: spec.isPassiveEligible ?? true,
    tags: spec.tags,
  };

  const mastery: MasteryDef = {
    id: masteryId,
    actionId: spec.id,
    maxRecommendedLevel: 99,
    xpCurve: STANDARD_MASTERY_XP_CURVE,
    bonusesPerLevel: {
      speedPct: 0.35,
      yieldPct: 0.35,
      qsBonus: 0.02,
      failReductionPct: 0.25,
      xpPct: 0.5,
    },
    checkpoints: [
      {
        level: 25,
        effectKey: 'mastery.checkpoint.25',
        modifiers: [{ stat: 'action_speed_pct', op: 'add', value: 5 }],
      },
    ],
  };

  return { action, mastery };
}

export interface RecipeBuilderSpec {
  id: ContentId;
  skillId: ContentId;
  name: string;
  levelReq: number;
  durationTicks: number;
  stationReq?: { stationId: ContentId; minTier: number };
  toolReq?: { toolType: string; minTier: number };
  inputs: { itemId: ContentId; quantity: number }[];
  outputs: { itemId: ContentId; minQty: number; maxQty: number }[];
  byproducts?: { itemId: ContentId; quantity: number; chance: number }[];
  xp: number;
  masteryXp?: number;
  failureChance?: number;
  wasteItemId?: ContentId;
  allowsHighTierCraft?: boolean;
  midTierWeights?: boolean;
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  tags: string[];
}

export function buildRecipeWithMastery(
  spec: RecipeBuilderSpec,
  strings: StringTable
): { recipe: RecipeDef; mastery: MasteryDef } {
  const safeTicks = Math.max(10, Math.round(spec.durationTicks / 10) * 10);
  const keySlug = spec.id.replace(/^recipe_/, '');
  const nameKey = `recipe.${keySlug}.name`;
  strings[nameKey] = spec.name;

  const masteryId = `mast_${spec.id}`;
  const recipe: RecipeDef = {
    id: spec.id,
    nameKey,
    skillId: spec.skillId,
    levelReq: spec.levelReq,
    stationReq: spec.stationReq,
    toolReq: spec.toolReq,
    durationTicks: safeTicks,
    inputs: spec.inputs,
    outputs: spec.outputs,
    byproducts: spec.byproducts ?? [],
    xp: spec.xp,
    masteryXp: spec.masteryXp ?? Math.max(8, Math.round(spec.xp * 0.35)),
    masteryId,
    failureChance: spec.failureChance ?? 0.06,
    failureRule: {
      consumeInputs: true,
      partialXpRatio: 0.25,
      wasteItemId: spec.wasteItemId,
      toolWearMult: 1.1,
    },
    allowsHighTierCraft: spec.allowsHighTierCraft ?? false,
    tierRollWeights: spec.midTierWeights
      ? { ...MID_RECIPE_TIER_WEIGHTS }
      : { ...STANDARD_RECIPE_TIER_WEIGHTS },
    mechanicType: spec.mechanicType,
    mechanicParams: spec.mechanicParams,
    unlockConditions: [],
    tags: spec.tags,
  };

  const mastery: MasteryDef = {
    id: masteryId,
    actionId: spec.id,
    maxRecommendedLevel: 99,
    xpCurve: STANDARD_MASTERY_XP_CURVE,
    bonusesPerLevel: {
      speedPct: 0.3,
      yieldPct: 0.25,
      qsBonus: 0.03,
      failReductionPct: 0.35,
      xpPct: 0.45,
    },
    checkpoints: [
      {
        level: 25,
        effectKey: 'mastery.checkpoint.25',
        modifiers: [{ stat: 'action_speed_pct', op: 'add', value: 5 }],
      },
    ],
  };

  return { recipe, mastery };
}

export function buildMilestone(
  spec: {
    id: ContentId;
    skillId: ContentId;
    level: number;
    name: string;
    modifiers?: Modifier[];
    unlockActionId?: ContentId;
  },
  strings: StringTable
): MilestoneDef {
  const keySlug = spec.id.replace(/^ms_/, '');
  const nameKey = `milestone.${keySlug}.name`;
  strings[nameKey] = spec.name;
  return {
    id: spec.id,
    skillId: spec.skillId,
    level: spec.level,
    nameKey,
    rewards: {
      unlockActionId: spec.unlockActionId,
      modifiers: spec.modifiers,
    },
  };
}

export function buildPassive(
  spec: {
    id: ContentId;
    skillId: ContentId;
    actionId: ContentId;
    name: string;
    cycleMultiplierTicks: number;
    skillLevelReq: number;
    goldUnlockCost: number;
    stationReq?: { stationId: ContentId; minTier: number };
    mechanicType?: SkillMechanicType;
    mechanicParams?: SkillMechanicParams;
    tags?: string[];
  },
  strings: StringTable
): PassiveDef {
  const safeTicks = Math.max(10, Math.round(spec.cycleMultiplierTicks / 10) * 10);
  const keySlug = spec.id.replace(/^passive_/, '');
  const nameKey = `passive.${keySlug}.name`;
  strings[nameKey] = spec.name;
  return {
    id: spec.id,
    skillId: spec.skillId,
    actionId: spec.actionId,
    nameKey,
    slotCost: 1,
    cycleMultiplierTicks: safeTicks,
    stationReq: spec.stationReq,
    mechanicType: spec.mechanicType ?? 'passive_workshop_cycle',
    mechanicParams: spec.mechanicParams,
    unlockConditions: [
      { type: 'skill_level', targetId: spec.skillId, amount: spec.skillLevelReq },
    ],
    goldUnlockCost: spec.goldUnlockCost,
    tags: spec.tags,
  };
}
