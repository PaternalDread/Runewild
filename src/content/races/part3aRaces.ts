import type { ContentId, Modifier, RaceDef } from '../../types/schema';

interface RaceBuilderSpec {
  id: ContentId;
  attributeMods: Record<string, number>;
  skillBonuses: Array<[ContentId, number]>;
  signatureAbilityId: ContentId;
  passives: Array<{
    id: ContentId;
    specialRuleKey: string;
    modifiers: Modifier[];
  }>;
  factionRepDeltaPct: number;
}

function buildRace(spec: RaceBuilderSpec): RaceDef {
  return {
    id: spec.id,
    nameKey: `race.${spec.id}.name`,
    loreKey: `race.${spec.id}.lore`,
    imageKey: `race_${spec.id}`,
    attributeMods: spec.attributeMods,
    skillBonuses: spec.skillBonuses.map(([skillId, pct]) => ({
      skillId,
      xpPct: pct,
      yieldPct: Math.round(pct * 0.5),
    })),
    signatureAbilityId: spec.signatureAbilityId,
    passives: spec.passives.map((p) => ({
      id: p.id,
      nameKey: `race.${spec.id}.passive.${p.specialRuleKey}`,
      modifiers: p.modifiers,
      specialRuleKey: p.specialRuleKey,
    })),
    factionRepMods: [{ factionId: 'valerian_crown', repPct: spec.factionRepDeltaPct }],
    originQuestId: 'quest_oakhaven_provisioning',
  };
}

const PART3A_RACE_SPECS: readonly RaceBuilderSpec[] = [
  {
    id: 'sylvani',
    attributeMods: { agility: 3, intelligence: 3, constitution: -2 },
    skillBonuses: [
      ['arcana', 10],
      ['divination', 10],
      ['druidism', 10],
      ['astromancy', 10],
      ['herbalism', 10],
      ['foraging', 10],
      ['archery', 10],
      ['fletching', 10],
    ],
    signatureAbilityId: 'ab_sylvani_verdant_step',
    passives: [
      {
        id: 'race_sylvani_long_lived',
        specialRuleKey: 'long_lived',
        modifiers: [{ stat: 'deathXpLossReductionPct', op: 'add', value: 15 }],
      },
      {
        id: 'race_sylvani_natural_attunement',
        specialRuleKey: 'natural_attunement',
        modifiers: [{ stat: 'freePassiveSlots', op: 'add', value: 1 }],
      },
      {
        id: 'race_sylvani_night_vision',
        specialRuleKey: 'night_vision',
        modifiers: [{ stat: 'darkAccuracyPct', op: 'add', value: 12 }],
      },
    ],
    factionRepDeltaPct: 5,
  },
  {
    id: 'gruum',
    attributeMods: { strength: 4, constitution: 3, intelligence: -2 },
    skillBonuses: [
      ['melee', 15],
      ['axes', 15],
      ['blunt', 15],
      ['wrestling', 15],
      ['combat_tactics', 15],
      ['survival', 10],
      ['hunting', 10],
    ],
    signatureAbilityId: 'ab_gruum_battle_fury',
    passives: [
      {
        id: 'race_gruum_bloodlust',
        specialRuleKey: 'bloodlust',
        modifiers: [{ stat: 'killHealMaxHpPct', op: 'add', value: 6 }],
      },
      {
        id: 'race_gruum_pain_resistance',
        specialRuleKey: 'pain_resistance',
        modifiers: [{ stat: 'lowHpDamageReductionPct', op: 'add', value: 20 }],
      },
      {
        id: 'race_gruum_warrior_spirit',
        specialRuleKey: 'warrior_spirit',
        modifiers: [{ stat: 'rerollLowDmg', op: 'add', value: 1 }],
      },
    ],
    factionRepDeltaPct: -5,
  },
  {
    id: 'lumen',
    attributeMods: { agility: 3, luck: 4, strength: -2 },
    skillBonuses: [
      ['cooking', 15],
      ['baking', 15],
      ['brewing', 15],
      ['farming', 15],
      ['ranching', 15],
      ['foraging', 15],
      ['stealth', 15],
      ['pickpocketing', 15],
      ['sleight_of_hand', 15],
    ],
    signatureAbilityId: 'ab_lumen_lucky_dodge',
    passives: [
      {
        id: 'race_lumen_halfling_luck',
        specialRuleKey: 'halfling_luck',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 5 },
          { stat: 'lootTierBoost', op: 'add', value: 1 },
          { stat: 'craftingQsPct', op: 'add', value: 10 },
        ],
      },
      {
        id: 'race_lumen_small_stature',
        specialRuleKey: 'small_stature',
        modifiers: [
          { stat: 'evasionPct', op: 'add', value: 10 },
          { stat: 'disallowHeavyArmor', op: 'add', value: 1 },
        ],
      },
      {
        id: 'race_lumen_second_breakfast',
        specialRuleKey: 'second_breakfast',
        modifiers: [{ stat: 'foodHealBonusPct', op: 'add', value: 25 }],
      },
    ],
    factionRepDeltaPct: 10,
  },
  {
    id: 'lycanth',
    attributeMods: { agility: 4, perception: 3, intelligence: -2 },
    skillBonuses: [
      ['tracking', 15],
      ['hunting', 15],
      ['survival', 15],
      ['camouflage', 15],
      ['animal_handling', 15],
      ['riding', 15],
      ['insect_catching', 15],
      ['trapping', 15],
      ['leatherworking', 10],
      ['tailoring', 10],
    ],
    signatureAbilityId: 'ab_lycanth_feral_shift',
    passives: [
      {
        id: 'race_lycanth_scent',
        specialRuleKey: 'scent',
        modifiers: [{ stat: 'accuracyPct', op: 'add', value: 6 }],
      },
      {
        id: 'race_lycanth_pack_bond',
        specialRuleKey: 'pack_bond',
        modifiers: [{ stat: 'summonDamagePct', op: 'add', value: 25 }],
      },
      {
        id: 'race_lycanth_predators_instinct',
        specialRuleKey: 'predators_instinct',
        modifiers: [{ stat: 'rareNodeBonusPct', op: 'add', value: 20 }],
      },
    ],
    factionRepDeltaPct: 0,
  },
  {
    id: 'drakoni',
    attributeMods: { strength: 3, intelligence: 3, agility: -2 },
    skillBonuses: [
      ['elementalism', 15],
      ['blood_magic', 15],
      ['combat_tactics', 15],
      ['war_lore', 15],
      ['two_handed', 15],
      ['polearms', 15],
      ['enchanting', 10],
      ['runecrafting', 10],
    ],
    signatureAbilityId: 'ab_drakoni_breath_weapon',
    passives: [
      {
        id: 'race_drakoni_elemental_blood',
        specialRuleKey: 'elemental_blood',
        modifiers: [{ stat: 'chosenElementResistPct', op: 'add', value: 25 }],
      },
      {
        id: 'race_drakoni_scale_armor',
        specialRuleKey: 'scale_armor',
        modifiers: [{ stat: 'scaleArmorPerCon', op: 'add', value: 1 }],
      },
      {
        id: 'race_drakoni_dragonspeech',
        specialRuleKey: 'dragonspeech',
        modifiers: [{ stat: 'repGainPct', op: 'add', value: 10 }],
      },
    ],
    factionRepDeltaPct: 5,
  },
  {
    id: 'vaelborn',
    attributeMods: { intelligence: 4, charisma: 3, constitution: -2 },
    skillBonuses: [
      ['necromancy', 15],
      ['blood_magic', 15],
      ['hexcraft', 15],
      ['demonology', 15],
      ['spirit_calling', 15],
      ['disguise', 15],
      ['espionage', 15],
    ],
    signatureAbilityId: 'ab_vaelborn_pact',
    passives: [
      {
        id: 'race_vaelborn_darkvision',
        specialRuleKey: 'darkvision',
        modifiers: [{ stat: 'darkAccuracyPct', op: 'add', value: 10 }],
      },
      {
        id: 'race_vaelborn_resist_lineage',
        specialRuleKey: 'vaelborn_resist',
        modifiers: [{ stat: 'chosenElementResistPct', op: 'add', value: 25 }],
      },
      {
        id: 'race_vaelborn_rift_affinity',
        specialRuleKey: 'rift_affinity',
        modifiers: [{ stat: 'darkCooldownReductionPct', op: 'add', value: 20 }],
      },
    ],
    factionRepDeltaPct: -10,
  },
  {
    id: 'ironbound',
    attributeMods: { constitution: 4, strength: 3, charisma: -2 },
    skillBonuses: [
      ['smithing', 15],
      ['engineering', 15],
      ['tinkering', 15],
      ['artificing', 15],
      ['masonry', 15],
      ['gemcutting', 15],
      ['salvaging', 10],
      ['spelunking', 10],
    ],
    signatureAbilityId: 'ab_ironbound_overclock',
    passives: [
      {
        id: 'race_ironbound_tireless',
        specialRuleKey: 'tireless',
        modifiers: [
          { stat: 'poisonResist', op: 'add', value: 100 },
          { stat: 'poisonImmune', op: 'add', value: 1 },
        ],
      },
      {
        id: 'race_ironbound_repair_self',
        specialRuleKey: 'repair_self',
        modifiers: [{ stat: 'metalRepairConsume', op: 'add', value: 1 }],
      },
      {
        id: 'race_ironbound_modular_frame',
        specialRuleKey: 'modular_frame',
        modifiers: [
          { stat: 'armor', op: 'add', value: 6 },
          { stat: 'maxHp', op: 'add', value: 15 },
        ],
      },
    ],
    factionRepDeltaPct: 5,
  },
  {
    id: 'pelagic',
    attributeMods: { intelligence: 3, agility: 3, constitution: -2 },
    skillBonuses: [
      ['fishing', 15],
      ['diving', 15],
      ['sailing', 15],
      ['navigation', 15],
      ['elementalism', 15],
      ['shipbuilding', 15],
      ['ropemaking', 15],
      ['tracking', 10],
      ['scrying', 10],
      ['appraisal', 10],
    ],
    signatureAbilityId: 'ab_pelagic_tidal_call',
    passives: [
      {
        id: 'race_pelagic_amphibious',
        specialRuleKey: 'amphibious',
        modifiers: [{ stat: 'waterConstitutionBonus', op: 'add', value: 5 }],
      },
      {
        id: 'race_pelagic_sea_legs',
        specialRuleKey: 'sea_legs',
        modifiers: [{ stat: 'shipDmgReductionPct', op: 'add', value: 40 }],
      },
      {
        id: 'race_pelagic_depth_hunter',
        specialRuleKey: 'depth_hunter',
        modifiers: [{ stat: 'rangedAquaticDmgPct', op: 'add', value: 15 }],
      },
    ],
    factionRepDeltaPct: 5,
  },
];

export const PART3A_RACES: RaceDef[] = PART3A_RACE_SPECS.map(buildRace);
