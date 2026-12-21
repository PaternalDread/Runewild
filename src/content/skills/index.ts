import type {
  ActionDef,
  MasteryDef,
  MilestoneDef,
  PassiveDef,
  SkillDef,
  StringTable,
  XpCurveDef,
} from '../../types/schema';
import { RECIPES } from '../recipes';
import {
  EXTRA_ACTIONS_FOR_EXISTING_SKILLS,
  EXTRA_PASSIVES_FOR_EXISTING_SKILLS,
  MEGA_BATCH_1_ACTIONS,
  MEGA_BATCH_1_MILESTONES,
  MEGA_BATCH_1_PASSIVES,
  MEGA_BATCH_1_SKILLS,
} from './megaBatch1Skills';
import {
  MEGA_BATCH_2_AMC_ACTIONS,
  MEGA_BATCH_2_AMC_MILESTONES,
  MEGA_BATCH_2_AMC_PASSIVES,
  MEGA_BATCH_2_AMC_SKILLS,
} from './megaBatch2ArtisanMagicCombat';
import {
  MEGA_BATCH_2_RSS_ACTIONS,
  MEGA_BATCH_2_RSS_MILESTONES,
  MEGA_BATCH_2_RSS_PASSIVES,
  MEGA_BATCH_2_RSS_SKILLS,
} from './megaBatch2RogueSocialSupport';
import { T12_ACTIONS, T12_GATHERING_ACTION_IDS_BY_SKILL, T12_STRINGS } from '../ladders/t12Ladders';

const STANDARD_XP_CURVE: XpCurveDef = {
  baseXp: 80,
  growthRate: 1.12,
  softCapLevel: 100,
  softCapExponent: 1.35,
};

const MASTERY_XP_CURVE: XpCurveDef = {
  baseXp: 60,
  growthRate: 1.09,
  softCapLevel: 99,
  softCapExponent: 1.25,
};

const BASE_SKILLS: SkillDef[] = [
  {
    id: 'woodcutting',
    nameKey: 'skill.woodcutting.name',
    descriptionKey: 'skill.woodcutting.desc',
    category: 'gathering',
    imageKey: 'skill_woodcutting',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.08, rareYieldBonus: 1, rareQsBonus: 0.2 },
    actionIds: [
      'act_chop_birch',
      'act_chop_oak',
      'act_chop_ash',
      'act_chop_yew',
      'act_chop_elderwood',
      'act_chop_ironwood',
    ],
    passiveIds: ['passive_lumber_camp', 'passive_timber_mill_crew'],
    milestoneIds: ['ms_woodcutting_10'],
    synergyEdges: [
      {
        sourceSkillId: 'woodcutting',
        targetSkillId: 'smithing',
        perLevels: 10,
        effect: { stat: 'charcoalYieldPct', op: 'add', value: 2 },
        descriptionKey: 'synergy.woodcutting_smithing',
      },
      {
        sourceSkillId: 'woodcutting',
        targetSkillId: 'cooking',
        perLevels: 10,
        effect: { stat: 'hearthFuelEfficiencyPct', op: 'add', value: 2 },
        descriptionKey: 'synergy.woodcutting_cooking',
      },
    ],
  },
  {
    id: 'mining',
    nameKey: 'skill.mining.name',
    descriptionKey: 'skill.mining.desc',
    category: 'gathering',
    imageKey: 'skill_mining',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'node_quality_and_tool',
    mechanicParams: { rareNodeChance: 0.08, rareYieldBonus: 1, rareQsBonus: 0.25 },
    actionIds: [
      'act_mine_copper',
      'act_mine_tin',
      'act_mine_iron',
      'act_mine_silver',
      'act_mine_gold',
    ],
    passiveIds: ['passive_clockwork_mining_rig', 'passive_deep_bore_drill'],
    milestoneIds: ['ms_mining_10'],
    synergyEdges: [
      {
        sourceSkillId: 'mining',
        targetSkillId: 'smithing',
        perLevels: 10,
        effect: { stat: 'smeltYieldPct', op: 'add', value: 2 },
        descriptionKey: 'synergy.mining_smithing',
      },
    ],
  },
  {
    id: 'smithing',
    nameKey: 'skill.smithing.name',
    descriptionKey: 'skill.smithing.desc',
    category: 'processing',
    imageKey: 'skill_smithing',
    xpCurve: { ...STANDARD_XP_CURVE, baseXp: 95 },
    mechanicType: 'heat_or_window',
    mechanicParams: { windowPeriodCycles: 4, windowQsBonus: 0.2, windowXpMult: 1.15 },
    actionIds: ['act_smelt_copper_bar', 'act_forge_copper_blade'],
    passiveIds: ['passive_blast_furnace'],
    milestoneIds: ['ms_smithing_15'],
    synergyEdges: [
      {
        sourceSkillId: 'smithing',
        targetSkillId: 'attack',
        perLevels: 10,
        effect: { stat: 'forgedWeaponBonusPct', op: 'add', value: 1.5 },
        descriptionKey: 'synergy.smithing_attack',
      },
      {
        sourceSkillId: 'smithing',
        targetSkillId: 'defense',
        perLevels: 10,
        effect: { stat: 'forgedArmorBonusPct', op: 'add', value: 1.5 },
        descriptionKey: 'synergy.smithing_defense',
      },
    ],
  },
  {
    id: 'cooking',
    nameKey: 'skill.cooking.name',
    descriptionKey: 'skill.cooking.desc',
    category: 'processing',
    imageKey: 'skill_cooking',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'heat_or_window',
    mechanicParams: { windowPeriodCycles: 4, windowQsBonus: 0.18, windowXpMult: 1.12 },
    actionIds: ['act_cook_hearth_ration'],
    passiveIds: ['passive_hearth_slow_cooker'],
    milestoneIds: ['ms_cooking_10'],
    synergyEdges: [
      {
        sourceSkillId: 'cooking',
        targetSkillId: 'constitution',
        perLevels: 10,
        effect: { stat: 'foodHealBonusPct', op: 'add', value: 3 },
        descriptionKey: 'synergy.cooking_constitution',
      },
    ],
  },
  // Canonical Combat Skill IDs (Combat is UI grouping only)
  {
    id: 'attack',
    nameKey: 'skill.attack.name',
    descriptionKey: 'skill.attack.desc',
    category: 'combat',
    imageKey: 'skill_attack',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'combat_stat_scaling',
    actionIds: ['act_drill_attack_stance'],
    passiveIds: ['passive_sparring_dummy'],
    milestoneIds: ['ms_attack_10'],
    synergyEdges: [
      {
        sourceSkillId: 'attack',
        targetSkillId: 'strength',
        perLevels: 10,
        effect: { stat: 'critChancePct', op: 'add', value: 0.5 },
        descriptionKey: 'synergy.attack_strength',
      },
    ],
  },
  {
    id: 'strength',
    nameKey: 'skill.strength.name',
    descriptionKey: 'skill.strength.desc',
    category: 'combat',
    imageKey: 'skill_strength',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'combat_stat_scaling',
    actionIds: ['act_drill_strength_lifts'],
    passiveIds: ['passive_stone_lift_rig'],
    milestoneIds: ['ms_strength_10'],
    synergyEdges: [],
  },
  {
    id: 'defense',
    nameKey: 'skill.defense.name',
    descriptionKey: 'skill.defense.desc',
    category: 'combat',
    imageKey: 'skill_defense',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'combat_stat_scaling',
    actionIds: ['act_drill_defense_guard'],
    passiveIds: ['passive_shield_wall_frame'],
    milestoneIds: ['ms_defense_10'],
    synergyEdges: [],
  },
  {
    id: 'constitution',
    nameKey: 'skill.constitution.name',
    descriptionKey: 'skill.constitution.desc',
    category: 'combat',
    imageKey: 'skill_constitution',
    xpCurve: STANDARD_XP_CURVE,
    mechanicType: 'combat_stat_scaling',
    actionIds: ['act_drill_constitution_endurance'],
    passiveIds: ['passive_endurance_march'],
    milestoneIds: ['ms_constitution_10'],
    synergyEdges: [],
  },
  ...MEGA_BATCH_1_SKILLS,
  ...MEGA_BATCH_2_AMC_SKILLS,
  ...MEGA_BATCH_2_RSS_SKILLS,
];

export const GENERATED_PASSIVE_STRINGS: StringTable = {};

const LOW_CEILING_ACTION_LABELS: Record<string, string> = {};
function formatSkillSlugLabel(skillId: string): string {
  return skillId
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const PRE_T12_ACTIONS_WITHOUT_ENDGAME: ActionDef[] = [
  ...EXTRA_ACTIONS_FOR_EXISTING_SKILLS,
  ...MEGA_BATCH_1_ACTIONS,
  ...MEGA_BATCH_2_AMC_ACTIONS,
  ...MEGA_BATCH_2_RSS_ACTIONS,
  ...T12_ACTIONS,
];

// Compute max existing base XP/hr per skill (from base actions + recipes).
// Every skill currently capped below 200k/hr (combat/magic/rogue/social/support) receives
// balanced T6 (Lv 205, 648k/hr) and T12 (Lv 455, 3.84M/hr) endgame mastery drills.
const existingMaxXpHrBySkill = new Map<string, number>();
for (const act of PRE_T12_ACTIONS_WITHOUT_ENDGAME) {
  const rate = (act.xp * 36000) / Math.max(10, act.durationTicks);
  const prev = existingMaxXpHrBySkill.get(act.skillId) ?? 0;
  if (rate > prev) existingMaxXpHrBySkill.set(act.skillId, rate);
}
for (const rec of RECIPES) {
  const rate = (rec.xp * 36000) / Math.max(10, rec.durationTicks);
  const prev = existingMaxXpHrBySkill.get(rec.skillId) ?? 0;
  if (rate > prev) existingMaxXpHrBySkill.set(rec.skillId, rate);
}

const ENDGAME_MASTERY_ACTIONS: ActionDef[] = [];
const ENDGAME_MASTERY_ACTION_IDS_BY_SKILL: Record<string, string[]> = {};
for (const sk of BASE_SKILLS) {
  const maxRate = existingMaxXpHrBySkill.get(sk.id) ?? 0;
  if (maxRate >= 200_000) continue;
  const label = formatSkillSlugLabel(sk.id);
  const t6Id = `act_t6_mastery_${sk.id}`;
  const t12Id = `act_t12_mastery_${sk.id}`;
  const t6Key = `action.t6_mastery_${sk.id}.name`;
  const t12Key = `action.t12_mastery_${sk.id}.name`;
  const t6Label = `Master ${label} Drill`;
  const t12Label = `Grandmaster ${label} Mastery`;
  GENERATED_PASSIVE_STRINGS[t6Key] = t6Label;
  GENERATED_PASSIVE_STRINGS[t12Key] = t12Label;
  LOW_CEILING_ACTION_LABELS[t6Key] = t6Label;
  LOW_CEILING_ACTION_LABELS[t12Key] = t12Label;

  ENDGAME_MASTERY_ACTIONS.push(
    {
      id: t6Id,
      skillId: sk.id,
      nameKey: t6Key,
      levelReq: 205,
      durationTicks: 50,
      inputs: [],
      outputs: [],
      byproducts: [],
      xp: 900,
      masteryXp: 240,
      failureChance: 0,
      failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
      unlockConditions: [{ type: 'skill_level', targetId: sk.id, amount: 205 }],
      masteryId: `mast_${t6Id}`,
      isPassiveEligible: true,
      tags: ['endgame_mastery', sk.category, 't6'],
    },
    {
      id: t12Id,
      skillId: sk.id,
      nameKey: t12Key,
      levelReq: 455,
      durationTicks: 60,
      inputs: [],
      outputs: [],
      byproducts: [],
      xp: 6400,
      masteryXp: 620,
      failureChance: 0,
      failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
      unlockConditions: [{ type: 'skill_level', targetId: sk.id, amount: 455 }],
      masteryId: `mast_${t12Id}`,
      isPassiveEligible: true,
      tags: ['endgame_mastery', sk.category, 't12'],
    }
  );
  ENDGAME_MASTERY_ACTION_IDS_BY_SKILL[sk.id] = [t6Id, t12Id];
}

export const SKILLS: SkillDef[] = BASE_SKILLS.map((sk): SkillDef => {
  const extraGather = T12_GATHERING_ACTION_IDS_BY_SKILL[sk.id] ?? [];
  const extraMastery = ENDGAME_MASTERY_ACTION_IDS_BY_SKILL[sk.id] ?? [];
  if (extraGather.length === 0 && extraMastery.length === 0) return sk;
  return {
    ...sk,
    actionIds: [...sk.actionIds, ...extraGather, ...extraMastery],
  };
});

export const ACTIONS: ActionDef[] = [
  {
    id: 'act_chop_birch',
    skillId: 'woodcutting',
    nameKey: 'action.chop_birch.name',
    levelReq: 1,
    durationTicks: 30,
    inputs: [],
    outputs: [{ itemId: 'item_birch_log', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [{ itemId: 'item_birch_sap', quantity: 1, chance: 0.35 }],
    xp: 14,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    toolReq: { toolType: 'axe', minTier: 1 },
    unlockConditions: [],
    masteryId: 'mast_chop_birch',
    isPassiveEligible: true,
    tags: ['wood', 't1'],
  },
  {
    id: 'act_chop_oak',
    skillId: 'woodcutting',
    nameKey: 'action.chop_oak.name',
    levelReq: 10,
    durationTicks: 40,
    inputs: [],
    outputs: [{ itemId: 'item_oak_log', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 26,
    masteryXp: 14,
    failureChance: 0.02,
    failureRule: { consumeInputs: false, partialXpRatio: 0.25, toolWearMult: 1.2 },
    toolReq: { toolType: 'axe', minTier: 1 },
    unlockConditions: [{ type: 'skill_level', targetId: 'woodcutting', amount: 10 }],
    masteryId: 'mast_chop_oak',
    isPassiveEligible: true,
    tags: ['wood', 't2'],
  },
  {
    id: 'act_mine_copper',
    skillId: 'mining',
    nameKey: 'action.mine_copper.name',
    levelReq: 1,
    durationTicks: 30,
    inputs: [],
    outputs: [{ itemId: 'item_copper_ore', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 16,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    toolReq: { toolType: 'pickaxe', minTier: 1 },
    unlockConditions: [],
    masteryId: 'mast_mine_copper',
    isPassiveEligible: true,
    tags: ['ore', 't1'],
  },
  {
    id: 'act_mine_tin',
    skillId: 'mining',
    nameKey: 'action.mine_tin.name',
    levelReq: 5,
    durationTicks: 30,
    inputs: [],
    outputs: [{ itemId: 'item_tin_ore', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 18,
    masteryXp: 12,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    toolReq: { toolType: 'pickaxe', minTier: 1 },
    unlockConditions: [{ type: 'skill_level', targetId: 'mining', amount: 5 }],
    masteryId: 'mast_mine_tin',
    isPassiveEligible: true,
    tags: ['ore', 't1'],
  },
  {
    id: 'act_mine_iron',
    skillId: 'mining',
    nameKey: 'action.mine_iron.name',
    levelReq: 20,
    durationTicks: 50,
    inputs: [],
    outputs: [{ itemId: 'item_iron_ore', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 38,
    masteryXp: 18,
    failureChance: 0.05,
    failureRule: { consumeInputs: false, partialXpRatio: 0.25, toolWearMult: 1.3 },
    toolReq: { toolType: 'pickaxe', minTier: 2 },
    unlockConditions: [{ type: 'skill_level', targetId: 'mining', amount: 20 }],
    masteryId: 'mast_mine_iron',
    isPassiveEligible: true,
    tags: ['ore', 't3'],
  },
  {
    id: 'act_smelt_copper_bar',
    skillId: 'smithing',
    nameKey: 'action.smelt_copper.name',
    levelReq: 1,
    durationTicks: 30,
    inputs: [{ itemId: 'item_copper_ore', quantity: 2 }],
    outputs: [{ itemId: 'item_copper_ingot', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 18,
    masteryXp: 10,
    failureChance: 0.05,
    failureRule: { consumeInputs: true, partialXpRatio: 0.25, toolWearMult: 1 },
    stationReq: { stationId: 'station_smelter', minTier: 1 },
    unlockConditions: [],
    masteryId: 'mast_smelt_copper',
    isPassiveEligible: true,
    tags: ['smelt', 't1'],
  },
  {
    id: 'act_forge_copper_blade',
    skillId: 'smithing',
    nameKey: 'action.forge_copper_blade.name',
    levelReq: 3,
    durationTicks: 40,
    inputs: [
      { itemId: 'item_copper_ingot', quantity: 2 },
      { itemId: 'item_birch_log', quantity: 1 },
    ],
    outputs: [{ itemId: 'item_copper_blade', minQty: 1, maxQty: 1, chance: 1 }],
    byproducts: [],
    xp: 30,
    masteryXp: 15,
    failureChance: 0.08,
    failureRule: { consumeInputs: true, partialXpRatio: 0.3, toolWearMult: 1.1 },
    stationReq: { stationId: 'station_forge', minTier: 1 },
    unlockConditions: [{ type: 'skill_level', targetId: 'smithing', amount: 3 }],
    masteryId: 'mast_forge_copper_blade',
    isPassiveEligible: false,
    tags: ['smithing', 't1'],
  },
  {
    id: 'act_cook_hearth_ration',
    skillId: 'cooking',
    nameKey: 'action.cook_ration.name',
    levelReq: 1,
    durationTicks: 30,
    inputs: [
      { itemId: 'item_raw_venison', quantity: 1 },
      { itemId: 'item_birch_log', quantity: 1 },
    ],
    outputs: [{ itemId: 'item_hearth_ration', minQty: 1, maxQty: 2, chance: 1 }],
    byproducts: [],
    xp: 22,
    masteryXp: 12,
    failureChance: 0.1,
    failureRule: {
      consumeInputs: true,
      partialXpRatio: 0.2,
      wasteItemId: 'item_charred_scraps',
      toolWearMult: 1,
    },
    stationReq: { stationId: 'station_hearth', minTier: 1 },
    unlockConditions: [],
    masteryId: 'mast_cook_ration',
    isPassiveEligible: true,
    tags: ['food', 't1'],
  },
  {
    id: 'act_drill_attack_stance',
    skillId: 'attack',
    nameKey: 'action.drill_attack.name',
    levelReq: 1,
    durationTicks: 40,
    inputs: [],
    outputs: [],
    byproducts: [],
    xp: 18,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    unlockConditions: [],
    masteryId: 'mast_drill_attack',
    isPassiveEligible: true,
    tags: ['combat_drill'],
  },
  {
    id: 'act_drill_strength_lifts',
    skillId: 'strength',
    nameKey: 'action.drill_strength.name',
    levelReq: 1,
    durationTicks: 40,
    inputs: [],
    outputs: [],
    byproducts: [],
    xp: 18,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    unlockConditions: [],
    masteryId: 'mast_drill_strength',
    isPassiveEligible: true,
    tags: ['combat_drill'],
  },
  {
    id: 'act_drill_defense_guard',
    skillId: 'defense',
    nameKey: 'action.drill_defense.name',
    levelReq: 1,
    durationTicks: 40,
    inputs: [],
    outputs: [],
    byproducts: [],
    xp: 18,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    unlockConditions: [],
    masteryId: 'mast_drill_defense',
    isPassiveEligible: true,
    tags: ['combat_drill'],
  },
  {
    id: 'act_drill_constitution_endurance',
    skillId: 'constitution',
    nameKey: 'action.drill_constitution.name',
    levelReq: 1,
    durationTicks: 40,
    inputs: [],
    outputs: [],
    byproducts: [],
    xp: 18,
    masteryXp: 10,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    unlockConditions: [],
    masteryId: 'mast_drill_constitution',
    isPassiveEligible: true,
    tags: ['combat_drill'],
  },
  ...EXTRA_ACTIONS_FOR_EXISTING_SKILLS,
  ...MEGA_BATCH_1_ACTIONS,
  ...MEGA_BATCH_2_AMC_ACTIONS,
  ...MEGA_BATCH_2_RSS_ACTIONS,
  ...T12_ACTIONS,
  ...ENDGAME_MASTERY_ACTIONS,
];

export const MASTERIES: MasteryDef[] = [
  ...ACTIONS.map((act) => ({
    id: act.masteryId,
    actionId: act.id,
    maxRecommendedLevel: 99,
    xpCurve: MASTERY_XP_CURVE,
    bonusesPerLevel: {
      speedPct: 0.2,
      yieldPct: 0.3,
      qsBonus: 0.01,
      failReductionPct: 0.15,
      xpPct: 0.25,
    },
    checkpoints: [
      {
        level: 25,
        effectKey: 'mastery.checkpoint.25',
        modifiers: [{ stat: 'actionSpeedPct', op: 'add' as const, value: 5 }],
      },
    ],
  })),
  ...RECIPES.map((rec) => ({
    id: rec.masteryId ?? `mast_${rec.id}`,
    actionId: rec.id,
    maxRecommendedLevel: 99,
    xpCurve: MASTERY_XP_CURVE,
    bonusesPerLevel: {
      speedPct: 0.2,
      yieldPct: 0.25,
      qsBonus: 0.01,
      failReductionPct: 0.2,
      xpPct: 0.25,
    },
    checkpoints: [
      {
        level: 25,
        effectKey: 'mastery.checkpoint.25',
        modifiers: [{ stat: 'actionSpeedPct', op: 'add' as const, value: 5 }],
      },
    ],
  })),
];

export const MILESTONES: MilestoneDef[] = [
  {
    id: 'ms_woodcutting_10',
    skillId: 'woodcutting',
    level: 10,
    nameKey: 'milestone.wc_10.name',
    rewards: { unlockActionId: 'act_chop_oak' },
  },
  {
    id: 'ms_mining_10',
    skillId: 'mining',
    level: 10,
    nameKey: 'milestone.mining_10.name',
    rewards: { unlockAutomationId: 'action_queue' },
  },
  {
    id: 'ms_smithing_15',
    skillId: 'smithing',
    level: 15,
    nameKey: 'milestone.smithing_15.name',
    rewards: { modifiers: [{ stat: 'craftingQsBonus', op: 'add', value: 0.1 }] },
  },
  {
    id: 'ms_cooking_10',
    skillId: 'cooking',
    level: 10,
    nameKey: 'milestone.cooking_10.name',
    rewards: { unlockAutomationId: 'auto_eat' },
  },
  {
    id: 'ms_attack_10',
    skillId: 'attack',
    level: 10,
    nameKey: 'milestone.attack_10.name',
    rewards: { modifiers: [{ stat: 'accuracy', op: 'add', value: 5 }] },
  },
  {
    id: 'ms_strength_10',
    skillId: 'strength',
    level: 10,
    nameKey: 'milestone.strength_10.name',
    rewards: { modifiers: [{ stat: 'meleeDamage', op: 'add', value: 3 }] },
  },
  {
    id: 'ms_defense_10',
    skillId: 'defense',
    level: 10,
    nameKey: 'milestone.defense_10.name',
    rewards: { modifiers: [{ stat: 'armor', op: 'add', value: 5 }] },
  },
  {
    id: 'ms_constitution_10',
    skillId: 'constitution',
    level: 10,
    nameKey: 'milestone.constitution_10.name',
    rewards: { modifiers: [{ stat: 'maxHp', op: 'add', value: 25 }] },
  },
  ...MEGA_BATCH_1_MILESTONES,
  ...MEGA_BATCH_2_AMC_MILESTONES,
  ...MEGA_BATCH_2_RSS_MILESTONES,
];

const HANDCRAFTED_PASSIVES: PassiveDef[] = [
  {
    id: 'passive_lumber_camp',
    skillId: 'woodcutting',
    actionId: 'act_chop_birch',
    nameKey: 'passive.lumber_camp.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    unlockConditions: [{ type: 'skill_level', targetId: 'woodcutting', amount: 15 }],
  },
  {
    id: 'passive_clockwork_mining_rig',
    skillId: 'mining',
    actionId: 'act_mine_copper',
    nameKey: 'passive.mining_rig.name',
    slotCost: 1,
    cycleMultiplierTicks: 80,
    unlockConditions: [{ type: 'skill_level', targetId: 'mining', amount: 15 }],
  },
  {
    id: 'passive_blast_furnace',
    skillId: 'smithing',
    actionId: 'act_smelt_copper_bar',
    nameKey: 'passive.blast_furnace.name',
    slotCost: 1,
    cycleMultiplierTicks: 100,
    stationReq: { stationId: 'station_smelter', minTier: 1 },
    unlockConditions: [{ type: 'skill_level', targetId: 'smithing', amount: 16 }],
  },
  {
    id: 'passive_hearth_slow_cooker',
    skillId: 'cooking',
    actionId: 'act_cook_hearth_ration',
    nameKey: 'passive.slow_cooker.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    stationReq: { stationId: 'station_hearth', minTier: 1 },
    unlockConditions: [{ type: 'skill_level', targetId: 'cooking', amount: 16 }],
  },
  {
    id: 'passive_sparring_dummy',
    skillId: 'attack',
    actionId: 'act_drill_attack_stance',
    nameKey: 'passive.sparring_dummy.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    unlockConditions: [{ type: 'skill_level', targetId: 'attack', amount: 15 }],
    altUnlockConditions: [{ type: 'skill_level', targetId: 'strength', amount: 15 }],
  },
  {
    id: 'passive_stone_lift_rig',
    skillId: 'strength',
    actionId: 'act_drill_strength_lifts',
    nameKey: 'passive.stone_lift_rig.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    unlockConditions: [{ type: 'skill_level', targetId: 'strength', amount: 15 }],
  },
  {
    id: 'passive_shield_wall_frame',
    skillId: 'defense',
    actionId: 'act_drill_defense_guard',
    nameKey: 'passive.shield_wall_frame.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    unlockConditions: [{ type: 'skill_level', targetId: 'defense', amount: 15 }],
  },
  {
    id: 'passive_endurance_march',
    skillId: 'constitution',
    actionId: 'act_drill_constitution_endurance',
    nameKey: 'passive.endurance_march.name',
    slotCost: 1,
    cycleMultiplierTicks: 60,
    unlockConditions: [{ type: 'skill_level', targetId: 'constitution', amount: 15 }],
  },
  ...EXTRA_PASSIVES_FOR_EXISTING_SKILLS,
  ...MEGA_BATCH_1_PASSIVES,
  ...MEGA_BATCH_2_AMC_PASSIVES,
  ...MEGA_BATCH_2_RSS_PASSIVES,
];

function formatSlugTitle(raw: string): string {
  return raw
    .replace(/^act_/, '')
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function buildAllPassives(): PassiveDef[] {
  const actionById = new Map<string, ActionDef>();
  for (const act of ACTIONS) {
    actionById.set(act.id, act);
  }

  // Map skillId -> default primary station requirement from RECIPES (for station-bound passives)
  const stationBySkill = new Map<string, { stationId: string; minTier: number }>();
  for (const rec of RECIPES) {
    if (rec.stationReq && !stationBySkill.has(rec.skillId)) {
      stationBySkill.set(rec.skillId, { stationId: rec.stationReq.stationId, minTier: 1 });
    }
  }

  const normalized: PassiveDef[] = [];
  const coveredActionIds = new Set<string>();
  const usedPassiveIds = new Set<string>();

  for (const p of HANDCRAFTED_PASSIVES) {
    const act = actionById.get(p.actionId);
    const minGate = act ? Math.max(15, act.levelReq <= 1 ? 15 : act.levelReq + 14) : 15;
    const normConds = p.unlockConditions.map((c) =>
      c.type === 'skill_level' && c.amount < minGate ? { ...c, amount: minGate } : c
    );
    const normAlt = p.altUnlockConditions?.map((c) =>
      c.type === 'skill_level' && c.amount < minGate ? { ...c, amount: minGate } : c
    );
    const nextPassive: PassiveDef = {
      ...p,
      unlockConditions: normConds,
      altUnlockConditions: normAlt,
      goldUnlockCost: undefined,
    };
    normalized.push(nextPassive);
    coveredActionIds.add(p.actionId);
    usedPassiveIds.add(p.id);
  }

  // Programmatically generate PassiveDefs for EVERY remaining passive-eligible action (100% coverage)
  for (const act of ACTIONS) {
    if (!act.isPassiveEligible) continue;
    if (coveredActionIds.has(act.id)) continue;

    const slug = act.id.replace(/^act_/, '');
    let candidateId = `passive_${slug}`;
    if (usedPassiveIds.has(candidateId)) {
      candidateId = `passive_${act.skillId}_${slug}`;
    }
    const nameKey = `passive.${candidateId.replace(/^passive_/, '')}.name`;
    const cleanActionLabel =
      T12_STRINGS[act.nameKey] ??
      LOW_CEILING_ACTION_LABELS[act.nameKey] ??
      formatSlugTitle(act.id).replace(/\bT\d+\b/gi, '').replace(/\s+/g, ' ').trim();
    GENERATED_PASSIVE_STRINGS[nameKey] = `Auto: ${cleanActionLabel}`;

    const skillStation = stationBySkill.get(act.skillId);
    const isStationCraftAction = act.inputs.length > 0 && Boolean(skillStation);
    const levelGate = Math.max(15, act.levelReq <= 1 ? 15 : act.levelReq + 14);
    const cycleTicks = Math.max(40, Math.round((act.durationTicks * 1.5) / 10) * 10);

    normalized.push({
      id: candidateId,
      skillId: act.skillId,
      actionId: act.id,
      nameKey,
      slotCost: 1,
      cycleMultiplierTicks: cycleTicks,
      stationReq: isStationCraftAction && skillStation ? { ...skillStation } : undefined,
      unlockConditions: [{ type: 'skill_level', targetId: act.skillId, amount: levelGate }],
    });
    coveredActionIds.add(act.id);
    usedPassiveIds.add(candidateId);
  }

  return normalized;
}

export const PASSIVES: PassiveDef[] = buildAllPassives();
