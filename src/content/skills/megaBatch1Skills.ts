import type {
  ActionDef,
  ContentId,
  MasteryDef,
  MilestoneDef,
  PassiveDef,
  SkillDef,
  SkillMechanicParams,
  SkillMechanicType,
  StringTable,
  SynergyEdge,
} from '../../types/schema';
import {
  STANDARD_SKILL_XP_CURVE,
  buildActionWithMastery,
  buildMilestone,
  buildPassive,
  type ActionBuilderSpec,
} from '../builders';

export const MEGA_BATCH_1_SKILL_STRINGS: StringTable = {};

export const EXTRA_ACTIONS_FOR_EXISTING_SKILLS: ActionDef[] = [];
export const EXTRA_PASSIVES_FOR_EXISTING_SKILLS: PassiveDef[] = [];
export const MEGA_BATCH_1_SKILLS: SkillDef[] = [];
export const MEGA_BATCH_1_ACTIONS: ActionDef[] = [];
export const MEGA_BATCH_1_MASTERIES: MasteryDef[] = [];
export const MEGA_BATCH_1_MILESTONES: MilestoneDef[] = [];
export const MEGA_BATCH_1_PASSIVES: PassiveDef[] = [];

function registerAction(spec: ActionBuilderSpec, forExistingSkill = false): ActionDef {
  const { action, mastery } = buildActionWithMastery(spec, MEGA_BATCH_1_SKILL_STRINGS);
  MEGA_BATCH_1_MASTERIES.push(mastery);
  if (forExistingSkill) {
    EXTRA_ACTIONS_FOR_EXISTING_SKILLS.push(action);
  } else {
    MEGA_BATCH_1_ACTIONS.push(action);
  }
  return action;
}

function registerSynergy(
  sourceSkillId: ContentId,
  targetSkillId: ContentId,
  perLevels: number,
  stat: string,
  value: number,
  desc: string
): SynergyEdge {
  const descriptionKey = `synergy.${sourceSkillId}_${targetSkillId}`;
  MEGA_BATCH_1_SKILL_STRINGS[descriptionKey] = desc;
  return {
    sourceSkillId,
    targetSkillId,
    perLevels,
    effect: { stat, op: 'add', value },
    descriptionKey,
  };
}

interface SkillPackSpec {
  id: ContentId;
  name: string;
  desc: string;
  category: 'gathering' | 'processing';
  imageKey: string;
  mechanicType: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  actions: Omit<ActionBuilderSpec, 'skillId'>[];
  milestones: { level: number; slug: string; name: string; stat: string; value: number }[];
  passive: {
    id: ContentId;
    name: string;
    actionId: ContentId;
    cycleMultiplierTicks: number;
    skillLevelReq: number;
    goldUnlockCost: number;
    stationReq?: { stationId: ContentId; minTier: number };
    tags?: string[];
  };
  synergies: { targetSkillId: ContentId; perLevels: number; stat: string; value: number; desc: string }[];
}

function registerSkillPack(pack: SkillPackSpec): void {
  const nameKey = `skill.${pack.id}.name`;
  const descriptionKey = `skill.${pack.id}.desc`;
  MEGA_BATCH_1_SKILL_STRINGS[nameKey] = pack.name;
  MEGA_BATCH_1_SKILL_STRINGS[descriptionKey] = pack.desc;

  const actionIds: ContentId[] = [];
  for (const aSpec of pack.actions) {
    const act = registerAction({
      ...aSpec,
      skillId: pack.id,
      mechanicType: aSpec.mechanicType ?? pack.mechanicType,
      mechanicParams: aSpec.mechanicParams ?? pack.mechanicParams,
    });
    actionIds.push(act.id);
  }

  const milestoneIds: ContentId[] = [];
  for (const m of pack.milestones) {
    const ms = buildMilestone(
      {
        id: `ms_${pack.id}_${m.slug}`,
        skillId: pack.id,
        level: m.level,
        name: m.name,
        modifiers: [{ stat: m.stat, op: 'add', value: m.value }],
      },
      MEGA_BATCH_1_SKILL_STRINGS
    );
    MEGA_BATCH_1_MILESTONES.push(ms);
    milestoneIds.push(ms.id);
  }

  const passive = buildPassive(
    {
      id: pack.passive.id,
      skillId: pack.id,
      actionId: pack.passive.actionId,
      name: pack.passive.name,
      cycleMultiplierTicks: pack.passive.cycleMultiplierTicks,
      skillLevelReq: pack.passive.skillLevelReq,
      goldUnlockCost: pack.passive.goldUnlockCost,
      stationReq: pack.passive.stationReq,
      mechanicType: 'passive_workshop_cycle',
      mechanicParams: { workshopEfficiencyPct: 10 },
      tags: pack.passive.tags,
    },
    MEGA_BATCH_1_SKILL_STRINGS
  );
  MEGA_BATCH_1_PASSIVES.push(passive);

  const synergyEdges = pack.synergies.map((s) =>
    registerSynergy(pack.id, s.targetSkillId, s.perLevels, s.stat, s.value, s.desc)
  );

  MEGA_BATCH_1_SKILLS.push({
    id: pack.id,
    nameKey,
    descriptionKey,
    category: pack.category,
    imageKey: pack.imageKey,
    xpCurve: STANDARD_SKILL_XP_CURVE,
    mechanicType: pack.mechanicType,
    mechanicParams: pack.mechanicParams,
    actionIds,
    passiveIds: [passive.id],
    milestoneIds,
    synergyEdges,
  });
}

// ============================================================================
// UPGRADES FOR EXISTING WOODCUTTING & MINING (T3-T6 ACTIONS + 2ND PASSIVES)
// ============================================================================
registerAction(
  {
    id: 'act_chop_ash',
    skillId: 'woodcutting',
    name: 'Chop Ash Timber',
    levelReq: 20,
    durationTicks: 40,
    outputs: [{ itemId: 'item_ash_log', minQty: 1, maxQty: 2 }],
    byproducts: [{ itemId: 'item_birch_sap', quantity: 1, chance: 0.12 }],
    xp: 48,
    toolReq: { toolType: 'axe', minTier: 1 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.1, rareYieldBonus: 1, rareQsBonus: 0.25 },
    tags: ['woodcutting', 'gathering', 'ash'],
  },
  true
);
registerAction(
  {
    id: 'act_chop_yew',
    skillId: 'woodcutting',
    name: 'Chop Yew Timber',
    levelReq: 35,
    durationTicks: 50,
    outputs: [{ itemId: 'item_yew_log', minQty: 1, maxQty: 2 }],
    xp: 82,
    toolReq: { toolType: 'axe', minTier: 3 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.12, rareYieldBonus: 1, rareQsBonus: 0.3 },
    tags: ['woodcutting', 'gathering', 'yew'],
  },
  true
);
registerAction(
  {
    id: 'act_chop_elderwood',
    skillId: 'woodcutting',
    name: 'Fell Elderwood Heart',
    levelReq: 50,
    durationTicks: 60,
    outputs: [{ itemId: 'item_elderwood_log', minQty: 1, maxQty: 2 }],
    xp: 135,
    toolReq: { toolType: 'axe', minTier: 3 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.14, rareYieldBonus: 1, rareQsBonus: 0.35 },
    tags: ['woodcutting', 'gathering', 'elderwood'],
  },
  true
);
registerAction(
  {
    id: 'act_chop_ironwood',
    skillId: 'woodcutting',
    name: 'Fell Ironwood Trunk',
    levelReq: 65,
    durationTicks: 70,
    outputs: [{ itemId: 'item_ironwood_log', minQty: 1, maxQty: 2 }],
    xp: 210,
    toolReq: { toolType: 'axe', minTier: 5 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.15, rareYieldBonus: 1, rareQsBonus: 0.4 },
    tags: ['woodcutting', 'gathering', 'ironwood'],
  },
  true
);

registerAction(
  {
    id: 'act_mine_silver',
    skillId: 'mining',
    name: 'Mine Silver Vein',
    levelReq: 50,
    durationTicks: 60,
    outputs: [{ itemId: 'item_silver_ore', minQty: 1, maxQty: 2 }],
    byproducts: [{ itemId: 'item_quartz_gem', quantity: 1, chance: 0.12 }],
    xp: 140,
    toolReq: { toolType: 'pickaxe', minTier: 3 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.12, rareYieldBonus: 1, rareQsBonus: 0.35 },
    tags: ['mining', 'gathering', 'silver'],
  },
  true
);
registerAction(
  {
    id: 'act_mine_gold',
    skillId: 'mining',
    name: 'Mine Gold Seam',
    levelReq: 65,
    durationTicks: 70,
    outputs: [{ itemId: 'item_gold_ore', minQty: 1, maxQty: 2 }],
    byproducts: [{ itemId: 'item_amethyst_gem', quantity: 1, chance: 0.14 }],
    xp: 220,
    toolReq: { toolType: 'pickaxe', minTier: 4 },
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.14, rareYieldBonus: 1, rareQsBonus: 0.4 },
    tags: ['mining', 'gathering', 'gold'],
  },
  true
);

EXTRA_PASSIVES_FOR_EXISTING_SKILLS.push(
  buildPassive(
    {
      id: 'passive_timber_mill_crew',
      skillId: 'woodcutting',
      actionId: 'act_chop_oak',
      name: 'Frontier Timber Crew',
      cycleMultiplierTicks: 100,
      skillLevelReq: 18,
      goldUnlockCost: 350,
      tags: ['gathering', 'woodcutting'],
    },
    MEGA_BATCH_1_SKILL_STRINGS
  ),
  buildPassive(
    {
      id: 'passive_deep_bore_drill',
      skillId: 'mining',
      actionId: 'act_mine_iron',
      name: 'Deep-Bore Mining Drill',
      cycleMultiplierTicks: 110,
      skillLevelReq: 25,
      goldUnlockCost: 480,
      tags: ['gathering', 'mining'],
    },
    MEGA_BATCH_1_SKILL_STRINGS
  )
);

// ============================================================================
// 14 NEW GATHERING SKILLS (TOTAL = 16 WITH WOODCUTTING & MINING)
// ============================================================================

// 3. Quarrying
registerSkillPack({
  id: 'quarrying',
  name: 'Quarrying',
  desc: 'Cleave dressed chalk, limestone, granite, marble, and obsidian for stations and masonry.',
  category: 'gathering',
  imageKey: 'skill_quarrying',
  mechanicType: 'tiered_tool_wear',
  mechanicParams: { toolTierWearReductionPerTier: 0.06 },
  actions: [
    {
      id: 'act_quarry_chalk',
      name: 'Quarry Chalk Face',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_chalk_stone', minQty: 1, maxQty: 2 }],
      xp: 14,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
    {
      id: 'act_quarry_limestone',
      name: 'Cut Limestone Blocks',
      levelReq: 10,
      durationTicks: 40,
      outputs: [{ itemId: 'item_limestone_block', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_quartz_gem', quantity: 1, chance: 0.08 }],
      xp: 28,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
    {
      id: 'act_quarry_sandstone',
      name: 'Dress Sandstone Ridge',
      levelReq: 20,
      durationTicks: 40,
      outputs: [{ itemId: 'item_sandstone_block', minQty: 1, maxQty: 2 }],
      xp: 48,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
    {
      id: 'act_quarry_granite',
      name: 'Split Granite Seam',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_granite_block', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_topaz_gem', quantity: 1, chance: 0.1 }],
      xp: 84,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
    {
      id: 'act_quarry_marble',
      name: 'Carve Marble Slabs',
      levelReq: 50,
      durationTicks: 60,
      outputs: [{ itemId: 'item_marble_slab', minQty: 1, maxQty: 2 }],
      xp: 138,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
    {
      id: 'act_quarry_obsidian',
      name: 'Cleave Obsidian Glass',
      levelReq: 65,
      durationTicks: 70,
      outputs: [{ itemId: 'item_obsidian_shard', minQty: 1, maxQty: 2 }],
      xp: 215,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['quarrying', 'stone', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Quarryman Eye (+0.08 QS)', stat: 'qs_bonus', value: 0.08 },
    { level: 35, slug: '35', name: 'Master Mason (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_quarry_derrick',
    name: 'Quarry Winch Derrick',
    actionId: 'act_quarry_chalk',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 110,
    tags: ['gathering', 'quarrying'],
  },
  synergies: [
    {
      targetSkillId: 'milling',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Dressed millstones from Quarrying increase Milling flour yield.',
    },
  ],
});

// 4. Fishing
registerSkillPack({
  id: 'fishing',
  name: 'Fishing',
  desc: 'Angle rivers, lakes, and coastal reefs for restorative fish across T1-T6.',
  category: 'gathering',
  imageKey: 'skill_fishing',
  mechanicType: 'heat_or_window',
  mechanicParams: { windowPeriodCycles: 4, windowQsBonus: 0.22, windowXpMult: 1.18 },
  actions: [
    {
      id: 'act_fish_minnow',
      name: 'Net River Minnows',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_raw_minnow', minQty: 1, maxQty: 2 }],
      xp: 14,
      toolReq: { toolType: 'rod', minTier: 1 },
      tags: ['fishing', 'fish', 'gathering'],
    },
    {
      id: 'act_fish_trout',
      name: 'Cast for Brook Trout',
      levelReq: 10,
      durationTicks: 40,
      outputs: [{ itemId: 'item_raw_trout', minQty: 1, maxQty: 2 }],
      xp: 28,
      toolReq: { toolType: 'rod', minTier: 1 },
      tags: ['fishing', 'fish', 'gathering'],
    },
    {
      id: 'act_fish_salmon',
      name: 'Hook River Salmon',
      levelReq: 20,
      durationTicks: 40,
      outputs: [{ itemId: 'item_raw_salmon', minQty: 1, maxQty: 2 }],
      xp: 50,
      toolReq: { toolType: 'rod', minTier: 1 },
      tags: ['fishing', 'fish', 'gathering'],
    },
    {
      id: 'act_fish_bass',
      name: 'Angle Lake Bass',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_raw_bass', minQty: 1, maxQty: 2 }],
      xp: 86,
      toolReq: { toolType: 'rod', minTier: 3 },
      tags: ['fishing', 'fish', 'gathering'],
    },
    {
      id: 'act_fish_pufferfish',
      name: 'Reef-Line Pufferfish',
      levelReq: 50,
      durationTicks: 60,
      outputs: [{ itemId: 'item_raw_pufferfish', minQty: 1, maxQty: 2 }],
      xp: 138,
      toolReq: { toolType: 'rod', minTier: 3 },
      tags: ['fishing', 'fish', 'gathering'],
    },
    {
      id: 'act_fish_swordfish',
      name: 'Harpoon Deep Swordfish',
      levelReq: 65,
      durationTicks: 70,
      outputs: [{ itemId: 'item_raw_swordfish', minQty: 1, maxQty: 2 }],
      xp: 220,
      toolReq: { toolType: 'rod', minTier: 3 },
      tags: ['fishing', 'fish', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Steady Float (+5% Speed)', stat: 'speed_pct', value: 5 },
    { level: 30, slug: '30', name: 'Tide Reader (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_fishing_nets',
    name: 'River Fishing Nets',
    actionId: 'act_fish_minnow',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 100,
    tags: ['gathering', 'fishing'],
  },
  synergies: [
    {
      targetSkillId: 'cooking',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Cleanly filleted catches from Fishing boost Cooking yields.',
    },
  ],
});

// 5. Farming
registerSkillPack({
  id: 'farming',
  name: 'Farming',
  desc: 'Cultivate staple grains, flax, cotton, and hops through rotating crop harvests.',
  category: 'gathering',
  imageKey: 'skill_farming',
  mechanicType: 'breeding_or_crop_cycle',
  mechanicParams: { cycleStages: 3, matureYieldBonus: 1, rareByproductItemId: 'item_sage_leaf', rareByproductChance: 0.25 },
  actions: [
    {
      id: 'act_farm_wheat',
      name: 'Harvest Valley Wheat',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_wheat_grain', minQty: 1, maxQty: 2 }],
      xp: 14,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['farming', 'crop', 'gathering'],
    },
    {
      id: 'act_farm_flax',
      name: 'Reap Flax for Linen',
      levelReq: 5,
      durationTicks: 30,
      outputs: [{ itemId: 'item_linen_fiber', minQty: 1, maxQty: 2 }],
      xp: 18,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['farming', 'fiber', 'gathering'],
    },
    {
      id: 'act_farm_barley',
      name: 'Reap Highland Barley',
      levelReq: 12,
      durationTicks: 40,
      outputs: [{ itemId: 'item_barley_grain', minQty: 1, maxQty: 2 }],
      xp: 32,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['farming', 'crop', 'gathering'],
    },
    {
      id: 'act_farm_cotton',
      name: 'Pick Cotton Bolls',
      levelReq: 20,
      durationTicks: 40,
      outputs: [{ itemId: 'item_cotton_fiber', minQty: 1, maxQty: 2 }],
      xp: 48,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['farming', 'fiber', 'gathering'],
    },
    {
      id: 'act_farm_rye',
      name: 'Harvest Dark Rye',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_rye_grain', minQty: 1, maxQty: 2 }],
      xp: 84,
      toolReq: { toolType: 'hoe', minTier: 3 },
      tags: ['farming', 'crop', 'gathering'],
    },
    {
      id: 'act_farm_hops',
      name: 'Gather Golden Hops',
      levelReq: 50,
      durationTicks: 60,
      outputs: [{ itemId: 'item_golden_hops', minQty: 1, maxQty: 2 }],
      xp: 136,
      toolReq: { toolType: 'hoe', minTier: 3 },
      tags: ['farming', 'crop', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Crop Rotation (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Rich Loam (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_irrigated_plots',
    name: 'Irrigated Crop Plots',
    actionId: 'act_farm_wheat',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 110,
    tags: ['gathering', 'farming'],
  },
  synergies: [
    {
      targetSkillId: 'milling',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2.5,
      desc: 'Dry cured harvests from Farming increase Milling output.',
    },
    {
      targetSkillId: 'weaving',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Long-staple flax and cotton from Farming improve Weaving yield.',
    },
  ],
});

// 6. Ranching
registerSkillPack({
  id: 'ranching',
  name: 'Ranching',
  desc: 'Raise highland flocks and herds for wool, raw silk, hides, and butcher-grade cuts.',
  category: 'gathering',
  imageKey: 'skill_ranching',
  mechanicType: 'breeding_or_crop_cycle',
  mechanicParams: { cycleStages: 4, matureYieldBonus: 1, rareByproductItemId: 'item_wolf_hide', rareByproductChance: 0.2 },
  actions: [
    {
      id: 'act_ranch_sheep',
      name: 'Shear Wool Flocks',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_wool_fiber', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_venison', quantity: 1, chance: 0.25 }],
      xp: 16,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['ranching', 'fiber', 'gathering'],
    },
    {
      id: 'act_ranch_livestock',
      name: 'Tend Highland Cattle',
      levelReq: 15,
      durationTicks: 40,
      outputs: [{ itemId: 'item_livestock_carcass', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_deer_hide', quantity: 1, chance: 0.35 }],
      xp: 38,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['ranching', 'meat', 'gathering'],
    },
    {
      id: 'act_ranch_silkmoths',
      name: 'Cultivate Silkmoth Cocoons',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_silk_fiber', minQty: 1, maxQty: 2 }],
      xp: 88,
      toolReq: { toolType: 'shears', minTier: 3 },
      tags: ['ranching', 'fiber', 'gathering'],
    },
    {
      id: 'act_ranch_moonweave',
      name: 'Tend Night-Moth Looms',
      levelReq: 60,
      durationTicks: 60,
      outputs: [{ itemId: 'item_moonweave_fiber', minQty: 1, maxQty: 2 }],
      xp: 185,
      toolReq: { toolType: 'shears', minTier: 3 },
      tags: ['ranching', 'fiber', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Breeder Instinct (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 35, slug: '35', name: 'Prime Bloodlines (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_ranching_pens',
    name: 'Automated Ranching Pens',
    actionId: 'act_ranch_sheep',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 130,
    tags: ['gathering', 'ranching'],
  },
  synergies: [
    {
      targetSkillId: 'butchery',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2.5,
      desc: 'Well-fed livestock from Ranching increases Butchery yields.',
    },
  ],
});

// 7. Herbalism
registerSkillPack({
  id: 'herbalism',
  name: 'Herbalism',
  desc: 'Harvest medicinal leaves, blossoms, and arcane roots from Sage to Mandrake.',
  category: 'gathering',
  imageKey: 'skill_herbalism',
  mechanicType: 'node_quality_and_tool',
  mechanicParams: { rareNodeChance: 0.1, rareYieldBonus: 1, rareQsBonus: 0.25 },
  actions: [
    {
      id: 'act_herb_sage',
      name: 'Gather Wild Sage',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_sage_leaf', minQty: 1, maxQty: 2 }],
      xp: 15,
      toolReq: { toolType: 'sickle', minTier: 1 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
    {
      id: 'act_herb_mint',
      name: 'Clip Brook Mint',
      levelReq: 10,
      durationTicks: 40,
      outputs: [{ itemId: 'item_mint_leaf', minQty: 1, maxQty: 2 }],
      xp: 30,
      toolReq: { toolType: 'sickle', minTier: 1 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
    {
      id: 'act_herb_chamomile',
      name: 'Pick Meadow Chamomile',
      levelReq: 20,
      durationTicks: 40,
      outputs: [{ itemId: 'item_chamomile_blossom', minQty: 1, maxQty: 2 }],
      xp: 52,
      toolReq: { toolType: 'sickle', minTier: 1 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
    {
      id: 'act_herb_lavender',
      name: 'Harvest Ridge Lavender',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_lavender_sprig', minQty: 1, maxQty: 2 }],
      xp: 88,
      toolReq: { toolType: 'sickle', minTier: 3 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
    {
      id: 'act_herb_ginseng',
      name: 'Dig Highland Ginseng',
      levelReq: 50,
      durationTicks: 60,
      outputs: [{ itemId: 'item_ginseng_root', minQty: 1, maxQty: 2 }],
      xp: 142,
      toolReq: { toolType: 'sickle', minTier: 3 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
    {
      id: 'act_herb_mandrake',
      name: 'Unroot Mandrake',
      levelReq: 65,
      durationTicks: 70,
      outputs: [{ itemId: 'item_mandrake_root', minQty: 1, maxQty: 2 }],
      xp: 225,
      toolReq: { toolType: 'sickle', minTier: 3 },
      tags: ['herbalism', 'herb', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Clean Shear (+0.08 QS)', stat: 'qs_bonus', value: 0.08 },
    { level: 35, slug: '35', name: 'Essence Preservation (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_herb_greenhouse',
    name: 'Botanical Greenhouse',
    actionId: 'act_herb_sage',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 110,
    tags: ['gathering', 'herbalism'],
  },
  synergies: [
    {
      targetSkillId: 'herblore',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2.5,
      desc: 'Fresh uncut botanicals from Herbalism boost Herblore yields.',
    },
  ],
});

// 8. Foraging
registerSkillPack({
  id: 'foraging',
  name: 'Foraging',
  desc: 'Search forest floors for wild berries, mushrooms, spider silk, and hidden recipes.',
  category: 'gathering',
  imageKey: 'skill_foraging',
  mechanicType: 'recipe_discovery',
  mechanicParams: {
    discoveryChance: 0.08,
    discoverableRecipeIds: [
      'recipe_cons_t2_farming_yield_tonic',
      'recipe_cons_t2_lore_research_tonic',
      'recipe_cons_t4_farming_yield_tonic',
    ],
  },
  actions: [
    {
      id: 'act_forage_berries',
      name: 'Forage Wild Berries',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_wild_berries', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_sage_leaf', quantity: 1, chance: 0.15 }],
      xp: 14,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['foraging', 'gathering'],
    },
    {
      id: 'act_forage_mushrooms',
      name: 'Gather Forest Mushrooms',
      levelReq: 12,
      durationTicks: 40,
      outputs: [{ itemId: 'item_forest_mushroom', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_birch_sap', quantity: 1, chance: 0.18 }],
      xp: 32,
      toolReq: { toolType: 'hoe', minTier: 1 },
      tags: ['foraging', 'gathering'],
    },
    {
      id: 'act_forage_spider_silk',
      name: 'Collect Canopy Spider Silk',
      levelReq: 45,
      durationTicks: 60,
      outputs: [{ itemId: 'item_spider_silk_fiber', minQty: 1, maxQty: 2 }],
      xp: 126,
      toolReq: { toolType: 'hoe', minTier: 3 },
      tags: ['foraging', 'fiber', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Trailwise Eye (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Wild Lore (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_forager_cart',
    name: 'Automated Forager Cart',
    actionId: 'act_forage_berries',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 105,
    tags: ['gathering', 'foraging'],
  },
  synergies: [
    {
      targetSkillId: 'baking',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Sweet wild berries from Foraging boost Baking output.',
    },
  ],
});

// 9. Hunting
registerSkillPack({
  id: 'hunting',
  name: 'Hunting',
  desc: 'Track frontier beasts for raw hides and fresh game carcasses.',
  category: 'gathering',
  imageKey: 'skill_hunting',
  mechanicType: 'node_quality_and_tool',
  mechanicParams: { rareNodeChance: 0.1, rareYieldBonus: 1, rareQsBonus: 0.25 },
  actions: [
    {
      id: 'act_hunt_wolf',
      name: 'Track Timber Wolves',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_wolf_hide', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_venison', quantity: 1, chance: 0.45 }],
      xp: 16,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['hunting', 'hide', 'gathering'],
    },
    {
      id: 'act_hunt_deer',
      name: 'Stalk Forest Deer',
      levelReq: 15,
      durationTicks: 40,
      outputs: [{ itemId: 'item_deer_hide', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_game_carcass', quantity: 1, chance: 0.55 }],
      xp: 40,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['hunting', 'hide', 'gathering'],
    },
    {
      id: 'act_hunt_boar',
      name: 'Hunt Tusker Boar',
      levelReq: 30,
      durationTicks: 50,
      outputs: [{ itemId: 'item_boar_hide', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_game_carcass', quantity: 1, chance: 0.65 }],
      xp: 76,
      toolReq: { toolType: 'knife', minTier: 3 },
      tags: ['hunting', 'hide', 'gathering'],
    },
    {
      id: 'act_hunt_bear',
      name: 'Hunt Ridge Bears',
      levelReq: 50,
      durationTicks: 60,
      outputs: [{ itemId: 'item_bear_hide', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_livestock_carcass', quantity: 1, chance: 0.6 }],
      xp: 142,
      toolReq: { toolType: 'knife', minTier: 3 },
      tags: ['hunting', 'hide', 'gathering'],
    },
    {
      id: 'act_hunt_tiger',
      name: 'Hunt Highland Tigers',
      levelReq: 65,
      durationTicks: 70,
      outputs: [{ itemId: 'item_tiger_hide', minQty: 1, maxQty: 2 }],
      xp: 220,
      toolReq: { toolType: 'knife', minTier: 3 },
      tags: ['hunting', 'hide', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Clean Pelt Cut (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Master Tracker (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_auto_crossbow_blind',
    name: 'Auto-Crossbow Blind',
    actionId: 'act_hunt_wolf',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 130,
    tags: ['gathering', 'hunting'],
  },
  synergies: [
    {
      targetSkillId: 'tanning',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2.5,
      desc: 'Unblemished hides from Hunting boost Tanning efficiency.',
    },
  ],
});

// 10. Trapping
registerSkillPack({
  id: 'trapping',
  name: 'Trapping',
  desc: 'Run snares and deadfall lines for steady pelts, hides, and field meat.',
  category: 'gathering',
  imageKey: 'skill_trapping',
  mechanicType: 'passive_workshop_cycle',
  mechanicParams: { workshopEfficiencyPct: 12 },
  actions: [
    {
      id: 'act_trap_rat',
      name: 'Check Rat Snares',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_rat_pelt', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_venison', quantity: 1, chance: 0.2 }],
      xp: 14,
      toolReq: { toolType: 'snare', minTier: 1 },
      tags: ['trapping', 'hide', 'gathering'],
    },
    {
      id: 'act_trap_wolf',
      name: 'Set Forest Wolf Snares',
      levelReq: 12,
      durationTicks: 40,
      outputs: [{ itemId: 'item_wolf_hide', minQty: 1, maxQty: 2 }],
      xp: 32,
      toolReq: { toolType: 'snare', minTier: 1 },
      tags: ['trapping', 'hide', 'gathering'],
    },
    {
      id: 'act_trap_boar',
      name: 'Set Boar Deadfalls',
      levelReq: 35,
      durationTicks: 50,
      outputs: [{ itemId: 'item_boar_hide', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_game_carcass', quantity: 1, chance: 0.45 }],
      xp: 84,
      toolReq: { toolType: 'snare', minTier: 3 },
      tags: ['trapping', 'hide', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Hair-Trigger Rig (+5% Speed)', stat: 'speed_pct', value: 5 },
    { level: 30, slug: '30', name: 'Double Trapline (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_trapline',
    name: 'Frontier Trapline',
    actionId: 'act_trap_rat',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 105,
    tags: ['gathering', 'trapping'],
  },
  synergies: [
    {
      targetSkillId: 'leatherworking',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Steady pelt supply from Trapping improves Leatherworking.',
    },
  ],
});

// 11. Scavenging
registerSkillPack({
  id: 'scavenging',
  name: 'Scavenging',
  desc: 'Ransack ruins and abandoned camps for scrap metal, charcoal, cloth, and lost gems.',
  category: 'gathering',
  imageKey: 'skill_scavenging',
  mechanicType: 'recipe_discovery',
  mechanicParams: {
    discoveryChance: 0.08,
    discoverableRecipeIds: ['recipe_brass_ingot', 'recipe_silver_claymore'],
  },
  actions: [
    {
      id: 'act_scavenge_ruins',
      name: 'Sift Roadside Ruins',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_scrap_metal', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_linen_fiber', quantity: 1, chance: 0.3 }],
      xp: 15,
      toolReq: { toolType: 'crowbar', minTier: 1 },
      tags: ['scavenging', 'gathering'],
    },
    {
      id: 'act_scavenge_camps',
      name: 'Ransack Old Smelter Camps',
      levelReq: 15,
      durationTicks: 40,
      outputs: [{ itemId: 'item_charcoal', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_copper_ore', quantity: 1, chance: 0.35 }],
      xp: 38,
      toolReq: { toolType: 'crowbar', minTier: 1 },
      tags: ['scavenging', 'gathering'],
    },
    {
      id: 'act_scavenge_vaults',
      name: 'Plunder Collapsed Vaults',
      levelReq: 40,
      durationTicks: 50,
      outputs: [{ itemId: 'item_amethyst_gem', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_silver_ore', quantity: 1, chance: 0.28 }],
      xp: 102,
      toolReq: { toolType: 'crowbar', minTier: 3 },
      tags: ['scavenging', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Relic Sifter (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Keen Appraiser (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_sifting_sieve',
    name: 'Rotary Sifting Sieve',
    actionId: 'act_scavenge_ruins',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 110,
    tags: ['gathering', 'scavenging'],
  },
  synergies: [
    {
      targetSkillId: 'smelting',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Clean reclaimed scrap from Scavenging boosts Smelting recovery.',
    },
  ],
});

// 12. Insect Catching
registerSkillPack({
  id: 'insect_catching',
  name: 'Insect Catching',
  desc: 'Net meadow beetles, silkgrubs, and venomous wasps for silk, chitin, and alchemical glands.',
  category: 'gathering',
  imageKey: 'skill_insect_catching',
  mechanicType: 'heat_or_window',
  mechanicParams: { windowPeriodCycles: 3, windowQsBonus: 0.18, windowXpMult: 1.15 },
  actions: [
    {
      id: 'act_catch_beetles',
      name: 'Net Meadow Beetles',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_chitin_husk', minQty: 1, maxQty: 2 }],
      xp: 15,
      toolReq: { toolType: 'net', minTier: 1 },
      tags: ['insect_catching', 'gathering'],
    },
    {
      id: 'act_catch_silkgrubs',
      name: 'Gather Wild Silkgrubs',
      levelReq: 20,
      durationTicks: 40,
      outputs: [{ itemId: 'item_silk_fiber', minQty: 1, maxQty: 2 }],
      xp: 52,
      toolReq: { toolType: 'net', minTier: 1 },
      tags: ['insect_catching', 'fiber', 'gathering'],
    },
    {
      id: 'act_catch_wasps',
      name: 'Trap Venom Wasps',
      levelReq: 40,
      durationTicks: 50,
      outputs: [{ itemId: 'item_venom_gland', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_spider_silk_fiber', quantity: 1, chance: 0.25 }],
      xp: 104,
      toolReq: { toolType: 'net', minTier: 3 },
      tags: ['insect_catching', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Swift Sweep (+5% Speed)', stat: 'speed_pct', value: 5 },
    { level: 30, slug: '30', name: 'Swarm Cadence (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_pheromone_hive',
    name: 'Pheromone Lure Hive',
    actionId: 'act_catch_beetles',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 115,
    tags: ['gathering', 'insect_catching'],
  },
  synergies: [
    {
      targetSkillId: 'herblore',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.04,
      desc: 'Potent glands and chitin from Insect Catching elevate Herblore quality.',
    },
  ],
});

// 13. Spelunking
registerSkillPack({
  id: 'spelunking',
  name: 'Spelunking',
  desc: 'Delve underground crystal grottos for Quartz through Emerald gemstones.',
  category: 'gathering',
  imageKey: 'skill_spelunking',
  mechanicType: 'node_quality_and_tool',
  mechanicParams: { rareNodeChance: 0.12, rareYieldBonus: 1, rareQsBonus: 0.3 },
  actions: [
    {
      id: 'act_spelunk_quartz',
      name: 'Delve Quartz Grotto',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_quartz_gem', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_chalk_stone', quantity: 1, chance: 0.3 }],
      xp: 16,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
    {
      id: 'act_spelunk_amethyst',
      name: 'Delve Amethyst Hollow',
      levelReq: 12,
      durationTicks: 40,
      outputs: [{ itemId: 'item_amethyst_gem', minQty: 1, maxQty: 2 }],
      xp: 34,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
    {
      id: 'act_spelunk_topaz',
      name: 'Delve Topaz Rift',
      levelReq: 24,
      durationTicks: 50,
      outputs: [{ itemId: 'item_topaz_gem', minQty: 1, maxQty: 2 }],
      xp: 62,
      toolReq: { toolType: 'chisel', minTier: 1 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
    {
      id: 'act_spelunk_ruby',
      name: 'Delve Ruby Cavern',
      levelReq: 38,
      durationTicks: 50,
      outputs: [{ itemId: 'item_ruby_gem', minQty: 1, maxQty: 2 }],
      xp: 98,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
    {
      id: 'act_spelunk_sapphire',
      name: 'Delve Sapphire Deep',
      levelReq: 52,
      durationTicks: 60,
      outputs: [{ itemId: 'item_sapphire_gem', minQty: 1, maxQty: 2 }],
      xp: 152,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
    {
      id: 'act_spelunk_emerald',
      name: 'Delve Emerald Chasm',
      levelReq: 65,
      durationTicks: 70,
      outputs: [{ itemId: 'item_emerald_gem', minQty: 1, maxQty: 2 }],
      xp: 230,
      toolReq: { toolType: 'chisel', minTier: 3 },
      tags: ['spelunking', 'gem', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Lantern Bearer (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Deep Delver (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_winch_hoist',
    name: 'Cavern Winch Hoist',
    actionId: 'act_spelunk_quartz',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 135,
    tags: ['gathering', 'spelunking'],
  },
  synergies: [
    {
      targetSkillId: 'tailoring',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.04,
      desc: 'Faceted focus gems from Spelunking heighten Tailoring quality.',
    },
  ],
});

// 14. Salvaging
registerSkillPack({
  id: 'salvaging',
  name: 'Salvaging',
  desc: 'Strip broken wagons, millworks, and old forge contraptions for reusable ores and scrap.',
  category: 'gathering',
  imageKey: 'skill_salvaging',
  mechanicType: 'tiered_tool_wear',
  mechanicParams: { toolTierWearReductionPerTier: 0.06 },
  actions: [
    {
      id: 'act_salvage_wagons',
      name: 'Strip Wrecked Wagons',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_copper_ore', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_birch_log', quantity: 1, chance: 0.35 }],
      xp: 15,
      toolReq: { toolType: 'crowbar', minTier: 1 },
      tags: ['salvaging', 'gathering'],
    },
    {
      id: 'act_salvage_gears',
      name: 'Dismantle Mill Gears',
      levelReq: 18,
      durationTicks: 40,
      outputs: [{ itemId: 'item_iron_ore', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_scrap_metal', quantity: 1, chance: 0.45 }],
      xp: 44,
      toolReq: { toolType: 'crowbar', minTier: 1 },
      tags: ['salvaging', 'gathering'],
    },
    {
      id: 'act_salvage_golem',
      name: 'Reclaim Forge Contraptions',
      levelReq: 48,
      durationTicks: 60,
      outputs: [{ itemId: 'item_silver_ore', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_scrap_metal', quantity: 2, chance: 0.4 }],
      xp: 132,
      toolReq: { toolType: 'crowbar', minTier: 3 },
      tags: ['salvaging', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Clean Stripping (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Master Reclaimer (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_scrap_hopper',
    name: 'Automated Scrap Hopper',
    actionId: 'act_salvage_wagons',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 125,
    tags: ['gathering', 'salvaging'],
  },
  synergies: [
    {
      targetSkillId: 'smithing',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Structural insight from Salvaging improves Smithing material efficiency.',
    },
  ],
});

// 15. Diving
registerSkillPack({
  id: 'diving',
  name: 'Diving',
  desc: 'Plunge into coastal reefs and flooded trenches for sea salt, pearls, deep fish, and sapphires.',
  category: 'gathering',
  imageKey: 'skill_diving',
  mechanicType: 'heat_or_window',
  mechanicParams: { windowPeriodCycles: 4, windowQsBonus: 0.25, windowXpMult: 1.2 },
  actions: [
    {
      id: 'act_dive_reef',
      name: 'Wade Shallow Reef',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_sea_salt', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_minnow', quantity: 1, chance: 0.35 }],
      xp: 15,
      toolReq: { toolType: 'net', minTier: 1 },
      tags: ['diving', 'gathering'],
    },
    {
      id: 'act_dive_pearls',
      name: 'Dive Pearl Trench',
      levelReq: 25,
      durationTicks: 50,
      outputs: [{ itemId: 'item_pearl_shell', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_bass', quantity: 1, chance: 0.3 }],
      xp: 66,
      toolReq: { toolType: 'net', minTier: 1 },
      tags: ['diving', 'gathering'],
    },
    {
      id: 'act_dive_galley',
      name: 'Dive Sunken Galley',
      levelReq: 52,
      durationTicks: 60,
      outputs: [{ itemId: 'item_sapphire_gem', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_swordfish', quantity: 1, chance: 0.25 }],
      xp: 154,
      toolReq: { toolType: 'net', minTier: 3 },
      tags: ['diving', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Deep Breath (+5% Speed)', stat: 'speed_pct', value: 5 },
    { level: 35, slug: '35', name: 'Trench Diver (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_diving_bell',
    name: 'Brass Diving Bell',
    actionId: 'act_dive_reef',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 135,
    tags: ['gathering', 'diving'],
  },
  synergies: [
    {
      targetSkillId: 'cooking',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.04,
      desc: 'Pure sea salt from Diving seasons Cooking dishes to higher quality.',
    },
  ],
});

// 16. Beekeeping
registerSkillPack({
  id: 'beekeeping',
  name: 'Beekeeping',
  desc: 'Maintain wooden apiaries for wildflower honey, beeswax cakes, and royal jelly.',
  category: 'gathering',
  imageKey: 'skill_beekeeping',
  mechanicType: 'breeding_or_crop_cycle',
  mechanicParams: { cycleStages: 3, matureYieldBonus: 1, rareByproductItemId: 'item_royal_jelly', rareByproductChance: 0.22 },
  actions: [
    {
      id: 'act_bee_honey',
      name: 'Harvest Meadow Comb',
      levelReq: 1,
      durationTicks: 30,
      outputs: [{ itemId: 'item_raw_honey', minQty: 1, maxQty: 2 }],
      xp: 15,
      toolReq: { toolType: 'smoker', minTier: 1 },
      tags: ['beekeeping', 'gathering'],
    },
    {
      id: 'act_bee_wax',
      name: 'Press Filtered Beeswax',
      levelReq: 15,
      durationTicks: 40,
      outputs: [{ itemId: 'item_beeswax', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_honey', quantity: 1, chance: 0.4 }],
      xp: 38,
      toolReq: { toolType: 'smoker', minTier: 1 },
      tags: ['beekeeping', 'gathering'],
    },
    {
      id: 'act_bee_royal',
      name: 'Collect Royal Jelly',
      levelReq: 40,
      durationTicks: 50,
      outputs: [{ itemId: 'item_royal_jelly', minQty: 1, maxQty: 2 }],
      xp: 105,
      toolReq: { toolType: 'smoker', minTier: 1 },
      tags: ['beekeeping', 'gathering'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Calm Smoke (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Queen Selection (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_automated_apiary',
    name: 'Automated Apiary',
    actionId: 'act_bee_honey',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 115,
    tags: ['gathering', 'beekeeping'],
  },
  synergies: [
    {
      targetSkillId: 'brewing',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2.5,
      desc: 'Rich wildflower honey from Beekeeping boosts Brewing yield.',
    },
  ],
});

// ============================================================================
// 12 NEW PROCESSING / ARTISAN SKILLS (TOTAL = 14 WITH SMITHING & COOKING)
// ============================================================================

// 1. Smelting (first-class Processing skill alongside existing Smithing)
registerSkillPack({
  id: 'smelting',
  name: 'Smelting',
  desc: 'Refine raw ores and reclaimed scrap into copper, bronze, brass, silver, and gold ingots.',
  category: 'processing',
  imageKey: 'skill_smelting',
  mechanicType: 'heat_or_window',
  mechanicParams: { windowPeriodCycles: 4, windowQsBonus: 0.25, windowXpMult: 1.15 },
  actions: [
    {
      id: 'act_smelt_brass',
      name: 'Smelt Brass Ingot',
      levelReq: 1,
      durationTicks: 30,
      inputs: [
        { itemId: 'item_copper_ore', quantity: 1 },
        { itemId: 'item_scrap_metal', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_brass_ingot', minQty: 1, maxQty: 1 }],
      byproducts: [{ itemId: 'item_slag_cinder', quantity: 1, chance: 0.15 }],
      xp: 22,
      toolReq: { toolType: 'tongs', minTier: 1 },
      stationReq: { stationId: 'station_smelter', minTier: 1 },
      tags: ['smelting', 'processing'],
    },
    {
      id: 'act_smelt_silver',
      name: 'Smelt Silver Ingot',
      levelReq: 50,
      durationTicks: 50,
      inputs: [
        { itemId: 'item_silver_ore', quantity: 2 },
        { itemId: 'item_charcoal', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_silver_ingot', minQty: 1, maxQty: 1 }],
      xp: 145,
      toolReq: { toolType: 'tongs', minTier: 3 },
      stationReq: { stationId: 'station_smelter', minTier: 2 },
      tags: ['smelting', 'processing'],
    },
    {
      id: 'act_smelt_gold',
      name: 'Smelt Gold Ingot',
      levelReq: 65,
      durationTicks: 60,
      inputs: [
        { itemId: 'item_gold_ore', quantity: 2 },
        { itemId: 'item_charcoal', quantity: 2 },
      ],
      outputs: [{ itemId: 'item_gold_ingot', minQty: 1, maxQty: 1 }],
      xp: 230,
      toolReq: { toolType: 'tongs', minTier: 3 },
      stationReq: { stationId: 'station_smelter', minTier: 2 },
      tags: ['smelting', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Flux Mastery (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Clean Pour (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_crucible_kiln',
    name: 'Crucible Kiln Loop',
    actionId: 'act_smelt_brass',
    cycleMultiplierTicks: 100,
    skillLevelReq: 6,
    goldUnlockCost: 150,
    stationReq: { stationId: 'station_smelter', minTier: 1 },
    tags: ['processing', 'smelting'],
  },
  synergies: [
    {
      targetSkillId: 'smithing',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Pure fluxed ingots from Smelting raise Smithing Quality Score.',
    },
  ],
});

// 2. Carpentry
registerSkillPack({
  id: 'carpentry',
  name: 'Carpentry',
  desc: 'Saw raw logs into seasoned planks, structural timber, and reinforced wooden shields.',
  category: 'processing',
  imageKey: 'skill_carpentry',
  mechanicType: 'tiered_tool_wear',
  mechanicParams: { toolTierWearReductionPerTier: 0.06 },
  actions: [
    {
      id: 'act_saw_birch_plank',
      name: 'Saw Birch Planks',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_birch_log', quantity: 2 }],
      outputs: [{ itemId: 'item_birch_plank', minQty: 1, maxQty: 2 }],
      xp: 18,
      toolReq: { toolType: 'saw', minTier: 1 },
      tags: ['carpentry', 'processing'],
    },
    {
      id: 'act_saw_oak_plank',
      name: 'Saw Oak Planks',
      levelReq: 10,
      durationTicks: 40,
      inputs: [{ itemId: 'item_oak_log', quantity: 2 }],
      outputs: [{ itemId: 'item_oak_plank', minQty: 1, maxQty: 2 }],
      xp: 34,
      toolReq: { toolType: 'saw', minTier: 1 },
      tags: ['carpentry', 'processing'],
    },
    {
      id: 'act_saw_ash_plank',
      name: 'Saw Ash Planks',
      levelReq: 20,
      durationTicks: 40,
      inputs: [{ itemId: 'item_ash_log', quantity: 2 }],
      outputs: [{ itemId: 'item_ash_plank', minQty: 1, maxQty: 2 }],
      xp: 56,
      toolReq: { toolType: 'saw', minTier: 1 },
      tags: ['carpentry', 'processing'],
    },
    {
      id: 'act_saw_yew_plank',
      name: 'Saw Yew Planks',
      levelReq: 35,
      durationTicks: 50,
      inputs: [{ itemId: 'item_yew_log', quantity: 2 }],
      outputs: [{ itemId: 'item_yew_plank', minQty: 1, maxQty: 2 }],
      xp: 92,
      toolReq: { toolType: 'saw', minTier: 3 },
      tags: ['carpentry', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Straight Kerf (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Master Joiner (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_waterwheel_sawmill',
    name: 'Waterwheel Sawmill',
    actionId: 'act_saw_birch_plank',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 130,
    tags: ['processing', 'carpentry'],
  },
  synergies: [
    {
      targetSkillId: 'fletching',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Seasoned planks from Carpentry elevate Fletching bow quality.',
    },
  ],
});

// 3. Fletching
registerSkillPack({
  id: 'fletching',
  name: 'Fletching',
  desc: 'Shape seasoned planks into balanced bows and metal-tipped arrows.',
  category: 'processing',
  imageKey: 'skill_fletching',
  mechanicType: 'node_quality_and_tool',
  mechanicParams: { rareNodeChance: 0.08, rareYieldBonus: 1, rareQsBonus: 0.25 },
  actions: [
    {
      id: 'act_fletch_copper_arrows',
      name: 'Fletch Copper Arrows',
      levelReq: 1,
      durationTicks: 30,
      inputs: [
        { itemId: 'item_birch_plank', quantity: 1 },
        { itemId: 'item_copper_ingot', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_copper_arrows', minQty: 2, maxQty: 3 }],
      xp: 22,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['fletching', 'processing'],
    },
    {
      id: 'act_fletch_birch_bow',
      name: 'Carve Birch Shortbow',
      levelReq: 8,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_birch_plank', quantity: 2 },
        { itemId: 'item_linen_fiber', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_birch_shortbow', minQty: 1, maxQty: 1 }],
      xp: 36,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['fletching', 'weapon', 'processing'],
    },
    {
      id: 'act_fletch_iron_arrows',
      name: 'Fletch Iron Arrows',
      levelReq: 25,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_ash_plank', quantity: 1 },
        { itemId: 'item_iron_ingot', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_iron_arrows', minQty: 2, maxQty: 4 }],
      xp: 68,
      toolReq: { toolType: 'knife', minTier: 3 },
      tags: ['fletching', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'True Spine (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Master Bowyer (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_fletching_jig',
    name: 'Automated Fletching Jig',
    actionId: 'act_fletch_copper_arrows',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 140,
    tags: ['processing', 'fletching'],
  },
  synergies: [
    {
      targetSkillId: 'hunting',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'True-flight arrows from Fletching boost Hunting success.',
    },
  ],
});

// 4. Tanning
registerSkillPack({
  id: 'tanning',
  name: 'Tanning',
  desc: 'Cure raw pelts and hides into supple, durable leather across T1-T6.',
  category: 'processing',
  imageKey: 'skill_tanning',
  mechanicType: 'passive_workshop_cycle',
  mechanicParams: { workshopEfficiencyPct: 10 },
  actions: [
    {
      id: 'act_tan_rat',
      name: 'Cure Rat Pelts',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_rat_pelt', quantity: 2 }],
      outputs: [{ itemId: 'item_rat_leather', minQty: 1, maxQty: 2 }],
      xp: 18,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['tanning', 'processing'],
    },
    {
      id: 'act_tan_wolf',
      name: 'Tan Wolf Leather',
      levelReq: 10,
      durationTicks: 40,
      inputs: [{ itemId: 'item_wolf_hide', quantity: 2 }],
      outputs: [{ itemId: 'item_wolf_leather', minQty: 1, maxQty: 2 }],
      xp: 34,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['tanning', 'processing'],
    },
    {
      id: 'act_tan_deer',
      name: 'Tan Deerskin Leather',
      levelReq: 20,
      durationTicks: 40,
      inputs: [{ itemId: 'item_deer_hide', quantity: 2 }],
      outputs: [{ itemId: 'item_deer_leather', minQty: 1, maxQty: 2 }],
      xp: 56,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['tanning', 'processing'],
    },
    {
      id: 'act_tan_bear',
      name: 'Tan Bearhide Leather',
      levelReq: 50,
      durationTicks: 60,
      inputs: [
        { itemId: 'item_bear_hide', quantity: 2 },
        { itemId: 'item_beeswax', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_bear_leather', minQty: 1, maxQty: 2 }],
      xp: 145,
      toolReq: { toolType: 'knife', minTier: 3 },
      tags: ['tanning', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Alum Balance (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Supple Grain (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_tanning_vats',
    name: 'Automated Tanning Vats',
    actionId: 'act_tan_rat',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 130,
    tags: ['processing', 'tanning'],
  },
  synergies: [
    {
      targetSkillId: 'leatherworking',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Evenly cured hides from Tanning raise Leatherworking gear quality.',
    },
  ],
});

// 5. Leatherworking
registerSkillPack({
  id: 'leatherworking',
  name: 'Leatherworking',
  desc: 'Stitch tanned hides into nimble frontier jerkins, boots, and reinforced brigandine.',
  category: 'processing',
  imageKey: 'skill_leatherworking',
  mechanicType: 'recipe_discovery',
  mechanicParams: {
    discoveryChance: 0.08,
    discoverableRecipeIds: ['recipe_deerskin_boots', 'recipe_bearhide_brigandine'],
  },
  actions: [
    {
      id: 'act_lw_wolf_jerkin',
      name: 'Stitch Wolfhide Jerkin',
      levelReq: 1,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_wolf_leather', quantity: 2 },
        { itemId: 'item_linen_fiber', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_wolfhide_jerkin', minQty: 1, maxQty: 1 }],
      xp: 36,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['leatherworking', 'armor', 'processing'],
    },
    {
      id: 'act_lw_deer_boots',
      name: 'Stitch Deerskin Boots',
      levelReq: 20,
      durationTicks: 50,
      inputs: [
        { itemId: 'item_deer_leather', quantity: 2 },
        { itemId: 'item_beeswax', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_deerskin_boots', minQty: 1, maxQty: 1 }],
      xp: 68,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['leatherworking', 'armor', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Saddle Stitch (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Master Saddler (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_stitching_frame',
    name: 'Leather Stitching Frame',
    actionId: 'act_lw_wolf_jerkin',
    cycleMultiplierTicks: 100,
    skillLevelReq: 6,
    goldUnlockCost: 150,
    tags: ['processing', 'leatherworking'],
  },
  synergies: [
    {
      targetSkillId: 'defense',
      perLevels: 10,
      stat: 'armor',
      value: 1,
      desc: 'Reinforced leather layering boosts Defense armor rating.',
    },
  ],
});

// 6. Weaving
registerSkillPack({
  id: 'weaving',
  name: 'Weaving',
  desc: 'Spin and weave raw fibers into linen, cotton, wool, silk, spider silk, and moonweave bolts.',
  category: 'processing',
  imageKey: 'skill_weaving',
  mechanicType: 'passive_workshop_cycle',
  mechanicParams: { workshopEfficiencyPct: 10 },
  actions: [
    {
      id: 'act_weave_linen',
      name: 'Weave Linen Bolt',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_linen_fiber', quantity: 2 }],
      outputs: [{ itemId: 'item_linen_bolt', minQty: 1, maxQty: 2 }],
      xp: 18,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['weaving', 'cloth', 'processing'],
    },
    {
      id: 'act_weave_cotton',
      name: 'Weave Cotton Bolt',
      levelReq: 12,
      durationTicks: 40,
      inputs: [{ itemId: 'item_cotton_fiber', quantity: 2 }],
      outputs: [{ itemId: 'item_cotton_bolt', minQty: 1, maxQty: 2 }],
      xp: 36,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['weaving', 'cloth', 'processing'],
    },
    {
      id: 'act_weave_wool',
      name: 'Weave Wool Bolt',
      levelReq: 20,
      durationTicks: 40,
      inputs: [{ itemId: 'item_wool_fiber', quantity: 2 }],
      outputs: [{ itemId: 'item_wool_bolt', minQty: 1, maxQty: 2 }],
      xp: 56,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['weaving', 'cloth', 'processing'],
    },
    {
      id: 'act_weave_silk',
      name: 'Weave Silk Bolt',
      levelReq: 35,
      durationTicks: 50,
      inputs: [{ itemId: 'item_silk_fiber', quantity: 2 }],
      outputs: [{ itemId: 'item_silk_bolt', minQty: 1, maxQty: 2 }],
      xp: 94,
      toolReq: { toolType: 'shears', minTier: 3 },
      tags: ['weaving', 'cloth', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Even Tension (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Fine Threading (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_clockwork_loom',
    name: 'Clockwork Shuttle Loom',
    actionId: 'act_weave_linen',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 130,
    tags: ['processing', 'weaving'],
  },
  synergies: [
    {
      targetSkillId: 'tailoring',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Tightly woven cloth from Weaving boosts Tailoring vestments.',
    },
  ],
});

// 7. Tailoring
registerSkillPack({
  id: 'tailoring',
  name: 'Tailoring',
  desc: 'Cut and embroider woven bolts into spellweave robes, hoods, and arch-mantles.',
  category: 'processing',
  imageKey: 'skill_tailoring',
  mechanicType: 'recipe_discovery',
  mechanicParams: {
    discoveryChance: 0.08,
    discoverableRecipeIds: ['recipe_silk_vestments', 'recipe_moonweave_mantle'],
  },
  actions: [
    {
      id: 'act_tailor_linen_robe',
      name: 'Tailor Linen Robe',
      levelReq: 1,
      durationTicks: 40,
      inputs: [{ itemId: 'item_linen_bolt', quantity: 2 }],
      outputs: [{ itemId: 'item_linen_robe', minQty: 1, maxQty: 1 }],
      xp: 34,
      toolReq: { toolType: 'shears', minTier: 1 },
      tags: ['tailoring', 'armor', 'processing'],
    },
    {
      id: 'act_tailor_silk_vestments',
      name: 'Tailor Silk Vestments',
      levelReq: 35,
      durationTicks: 50,
      inputs: [
        { itemId: 'item_silk_bolt', quantity: 2 },
        { itemId: 'item_quartz_gem', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_silk_vestments', minQty: 1, maxQty: 1 }],
      xp: 112,
      toolReq: { toolType: 'shears', minTier: 3 },
      tags: ['tailoring', 'armor', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Arcane Seam (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Master Couturier (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_tailor_mannequin',
    name: 'Enchanted Tailor Mannequin',
    actionId: 'act_tailor_linen_robe',
    cycleMultiplierTicks: 100,
    skillLevelReq: 6,
    goldUnlockCost: 150,
    tags: ['processing', 'tailoring'],
  },
  synergies: [
    {
      targetSkillId: 'constitution',
      perLevels: 15,
      stat: 'max_hp',
      value: 3,
      desc: 'Warded vestments from Tailoring reinforce resilience.',
    },
  ],
});

// 8. Milling
registerSkillPack({
  id: 'milling',
  name: 'Milling',
  desc: 'Grind farmed wheat, barley, and rye into fine flours and brewing malts.',
  category: 'processing',
  imageKey: 'skill_milling',
  mechanicType: 'passive_workshop_cycle',
  mechanicParams: { workshopEfficiencyPct: 12 },
  actions: [
    {
      id: 'act_mill_wheat',
      name: 'Mill Wheat Flour',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_wheat_grain', quantity: 2 }],
      outputs: [{ itemId: 'item_wheat_flour', minQty: 1, maxQty: 2 }],
      xp: 18,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['milling', 'processing'],
    },
    {
      id: 'act_mill_barley',
      name: 'Crack Barley Malt',
      levelReq: 12,
      durationTicks: 40,
      inputs: [{ itemId: 'item_barley_grain', quantity: 2 }],
      outputs: [{ itemId: 'item_barley_malt', minQty: 1, maxQty: 2 }],
      xp: 36,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['milling', 'processing'],
    },
    {
      id: 'act_mill_rye',
      name: 'Grind Dark Rye Flour',
      levelReq: 35,
      durationTicks: 50,
      inputs: [{ itemId: 'item_rye_grain', quantity: 2 }],
      outputs: [{ itemId: 'item_rye_flour', minQty: 1, maxQty: 2 }],
      xp: 88,
      toolReq: { toolType: 'mortar', minTier: 3 },
      tags: ['milling', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Fine Grist (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Stone Rhythm (+6% Speed)', stat: 'speed_pct', value: 6 },
  ],
  passive: {
    id: 'passive_wind_millstone',
    name: 'Wind-Driven Millstone',
    actionId: 'act_mill_wheat',
    cycleMultiplierTicks: 80,
    skillLevelReq: 5,
    goldUnlockCost: 120,
    tags: ['processing', 'milling'],
  },
  synergies: [
    {
      targetSkillId: 'baking',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Sifted flour from Milling improves Baking pastry quality.',
    },
    {
      targetSkillId: 'brewing',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Evenly cracked malt from Milling boosts Brewing yields.',
    },
  ],
});

// 9. Butchery
registerSkillPack({
  id: 'butchery',
  name: 'Butchery',
  desc: 'Dress hunted and ranched carcasses into prime cuts, cured roasts, and bonus pelts.',
  category: 'processing',
  imageKey: 'skill_butchery',
  mechanicType: 'node_quality_and_tool',
  mechanicParams: { rareNodeChance: 0.1, rareYieldBonus: 1, rareQsBonus: 0.2 },
  actions: [
    {
      id: 'act_butcher_game',
      name: 'Dress Game Carcass',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_game_carcass', quantity: 1 }],
      outputs: [{ itemId: 'item_butchered_cut', minQty: 1, maxQty: 2 }],
      byproducts: [{ itemId: 'item_raw_venison', quantity: 1, chance: 0.35 }],
      xp: 22,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['butchery', 'processing'],
    },
    {
      id: 'act_butcher_roast',
      name: 'Cure Highland Roast',
      levelReq: 20,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_livestock_carcass', quantity: 1 },
        { itemId: 'item_sea_salt', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_cured_roast', minQty: 1, maxQty: 2 }],
      xp: 58,
      toolReq: { toolType: 'knife', minTier: 1 },
      tags: ['butchery', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Clean Trim (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Master Cleaver (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
  ],
  passive: {
    id: 'passive_curing_smokehouse',
    name: 'Curing Smokehouse',
    actionId: 'act_butcher_game',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 125,
    tags: ['processing', 'butchery'],
  },
  synergies: [
    {
      targetSkillId: 'cooking',
      perLevels: 10,
      stat: 'qs_bonus',
      value: 0.05,
      desc: 'Prime trimmed cuts from Butchery elevate Cooking feasts.',
    },
  ],
});

// 10. Baking
registerSkillPack({
  id: 'baking',
  name: 'Baking',
  desc: 'Bake milled flour, wild berries, and hive honey into restorative loaves and pastries.',
  category: 'processing',
  imageKey: 'skill_baking',
  mechanicType: 'heat_or_window',
  mechanicParams: { windowPeriodCycles: 3, windowQsBonus: 0.22, windowXpMult: 1.15 },
  actions: [
    {
      id: 'act_bake_loaf',
      name: 'Bake Hearth Loaf',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_wheat_flour', quantity: 2 }],
      outputs: [{ itemId: 'item_cons_t1_stamina_tonic', minQty: 1, maxQty: 2 }],
      xp: 22,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['baking', 'food', 'processing'],
    },
    {
      id: 'act_bake_tart',
      name: 'Bake Wild Berry Tart',
      levelReq: 15,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_wheat_flour', quantity: 1 },
        { itemId: 'item_wild_berries', quantity: 2 },
      ],
      outputs: [{ itemId: 'item_cons_t2_farming_yield_tonic', minQty: 1, maxQty: 2 }],
      xp: 48,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['baking', 'food', 'processing'],
    },
    {
      id: 'act_bake_brioche',
      name: 'Bake Royal Brioche',
      levelReq: 45,
      durationTicks: 50,
      inputs: [
        { itemId: 'item_rye_flour', quantity: 1 },
        { itemId: 'item_royal_jelly', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_cons_t4_farming_yield_tonic', minQty: 1, maxQty: 2 }],
      xp: 128,
      toolReq: { toolType: 'mortar', minTier: 3 },
      tags: ['baking', 'food', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Golden Crust (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Master Baker (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_brick_hearth_oven',
    name: 'Automated Brick Oven',
    actionId: 'act_bake_loaf',
    cycleMultiplierTicks: 90,
    skillLevelReq: 5,
    goldUnlockCost: 130,
    tags: ['processing', 'baking'],
  },
  synergies: [
    {
      targetSkillId: 'constitution',
      perLevels: 10,
      stat: 'food_heal_pct',
      value: 2,
      desc: 'Hearty baked goods strengthen Constitution recovery.',
    },
  ],
});

// 11. Brewing
registerSkillPack({
  id: 'brewing',
  name: 'Brewing',
  desc: 'Ferment barley malt, wildflower honey, berries, and golden hops into restorative brews.',
  category: 'processing',
  imageKey: 'skill_brewing',
  mechanicType: 'breeding_or_crop_cycle',
  mechanicParams: { cycleStages: 3, matureYieldBonus: 1 },
  actions: [
    {
      id: 'act_brew_ale',
      name: 'Brew Meadow Ale',
      levelReq: 1,
      durationTicks: 30,
      inputs: [{ itemId: 'item_barley_malt', quantity: 2 }],
      outputs: [{ itemId: 'item_cons_t1_defense_elixir', minQty: 1, maxQty: 2 }],
      xp: 24,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['brewing', 'drink', 'processing'],
    },
    {
      id: 'act_brew_mead',
      name: 'Ferment Wildflower Mead',
      levelReq: 15,
      durationTicks: 40,
      inputs: [{ itemId: 'item_raw_honey', quantity: 2 }],
      outputs: [{ itemId: 'item_cons_t2_fishing_brew', minQty: 1, maxQty: 2 }],
      xp: 48,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['brewing', 'drink', 'processing'],
    },
    {
      id: 'act_brew_hops',
      name: 'Brew Golden Hops Elixir',
      levelReq: 48,
      durationTicks: 50,
      inputs: [
        { itemId: 'item_barley_malt', quantity: 1 },
        { itemId: 'item_golden_hops', quantity: 2 },
      ],
      outputs: [{ itemId: 'item_cons_t4_defense_elixir', minQty: 1, maxQty: 2 }],
      xp: 136,
      toolReq: { toolType: 'mortar', minTier: 3 },
      tags: ['brewing', 'drink', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Clean Mash (+5% Yield)', stat: 'yield_pct', value: 5 },
    { level: 30, slug: '30', name: 'Cellar Master (+0.12 QS)', stat: 'qs_bonus', value: 0.12 },
  ],
  passive: {
    id: 'passive_fermentation_casks',
    name: 'Fermentation Cask Rack',
    actionId: 'act_brew_ale',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 140,
    tags: ['processing', 'brewing'],
  },
  synergies: [
    {
      targetSkillId: 'herblore',
      perLevels: 10,
      stat: 'yield_pct',
      value: 2,
      desc: 'Distillation mastery from Brewing boosts Herblore yields.',
    },
  ],
});

// 12. Herblore
registerSkillPack({
  id: 'herblore',
  name: 'Herblore',
  desc: 'Infuse gathered herbs, honey, and glands into potent healing salves and restoration elixirs.',
  category: 'processing',
  imageKey: 'skill_herblore',
  mechanicType: 'recipe_discovery',
  mechanicParams: {
    discoveryChance: 0.08,
    discoverableRecipeIds: ['recipe_cons_t3_crafting_qs_tonic', 'recipe_cons_t4_antidote_tonic'],
  },
  actions: [
    {
      id: 'act_herb_salve',
      name: 'Steep Sage Salve',
      levelReq: 1,
      durationTicks: 30,
      inputs: [
        { itemId: 'item_sage_leaf', quantity: 2 },
        { itemId: 'item_birch_sap', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_cons_t1_antidote_tonic', minQty: 1, maxQty: 2 }],
      xp: 24,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['herblore', 'potion', 'processing'],
    },
    {
      id: 'act_mint_draught',
      name: 'Brew Mint Draught',
      levelReq: 15,
      durationTicks: 40,
      inputs: [
        { itemId: 'item_mint_leaf', quantity: 2 },
        { itemId: 'item_raw_honey', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_cons_t2_gathering_speed_tonic', minQty: 1, maxQty: 2 }],
      xp: 50,
      toolReq: { toolType: 'mortar', minTier: 1 },
      tags: ['herblore', 'potion', 'processing'],
    },
    {
      id: 'act_mandrake_elixir',
      name: 'Distill Mandrake Elixir',
      levelReq: 60,
      durationTicks: 60,
      inputs: [
        { itemId: 'item_mandrake_root', quantity: 2 },
        { itemId: 'item_royal_jelly', quantity: 1 },
      ],
      outputs: [{ itemId: 'item_cons_t4_antidote_tonic', minQty: 1, maxQty: 2 }],
      xp: 215,
      toolReq: { toolType: 'mortar', minTier: 3 },
      tags: ['herblore', 'potion', 'processing'],
    },
  ],
  milestones: [
    { level: 10, slug: '10', name: 'Pure Infusion (+0.10 QS)', stat: 'qs_bonus', value: 0.1 },
    { level: 35, slug: '35', name: 'Apothecary Hand (+6% Yield)', stat: 'yield_pct', value: 6 },
  ],
  passive: {
    id: 'passive_alembic_still',
    name: 'Simmering Alembic Still',
    actionId: 'act_herb_salve',
    cycleMultiplierTicks: 90,
    skillLevelReq: 6,
    goldUnlockCost: 145,
    tags: ['processing', 'herblore'],
  },
  synergies: [
    {
      targetSkillId: 'constitution',
      perLevels: 10,
      stat: 'food_heal_pct',
      value: 2.5,
      desc: 'Restorative elixirs from Herblore amplify combat recovery.',
    },
  ],
});
