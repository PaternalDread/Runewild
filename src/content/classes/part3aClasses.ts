import type {
  ClassDef,
  ContentId,
  Modifier,
  ResourceId,
  SubclassDef,
  UnlockCondition,
} from '../../types/schema';
import {
  PART4A_EXTRA_CORE_BY_CLASS,
  PART4A_EXTRA_SUBCLASS_ABILITY,
} from '../combat/part4aAbilities';

interface SubclassSpec {
  id: ContentId;
  abilityId: ContentId;
  modifiers: Modifier[];
}

interface ClassBuilderSpec {
  id: ContentId;
  category: ClassDef['category'];
  resources: ResourceId[];
  allowedWeaponClasses: string[];
  allowedArmorWeights: ClassDef['allowedArmorWeights'];
  allowShield: boolean;
  disallowMetalArmor?: boolean;
  isStarter: boolean;
  unlockConditions: UnlockCondition[];
  goldUnlockCost?: number;
  coreAbilityIds: ContentId[];
  subclasses: [SubclassSpec, SubclassSpec];
  skillBonuses: Array<[ContentId, number, number?]>;
  passiveModifiers: Modifier[];
}

const STANDARD_CLASS_XP_CURVE = {
  baseXp: 110,
  growthRate: 1.12,
  softCapLevel: 100,
  softCapExponent: 1.04,
};

function buildClass(spec: ClassBuilderSpec): ClassDef {
  const extraSub0 = PART4A_EXTRA_SUBCLASS_ABILITY[spec.subclasses[0].id];
  const extraSub1 = PART4A_EXTRA_SUBCLASS_ABILITY[spec.subclasses[1].id];
  const extraCore = PART4A_EXTRA_CORE_BY_CLASS[spec.id] ?? [];
  const subs: [SubclassDef, SubclassDef] = [
    {
      id: spec.subclasses[0].id,
      classId: spec.id,
      nameKey: `subclass.${spec.subclasses[0].id.replace(/^subclass_/, '')}.name`,
      descriptionKey: `subclass.${spec.subclasses[0].id.replace(/^subclass_/, '')}.desc`,
      unlockClassLevel: 20,
      abilityIds: extraSub0
        ? [spec.subclasses[0].abilityId, extraSub0]
        : [spec.subclasses[0].abilityId],
      passiveModifiers: spec.subclasses[0].modifiers,
    },
    {
      id: spec.subclasses[1].id,
      classId: spec.id,
      nameKey: `subclass.${spec.subclasses[1].id.replace(/^subclass_/, '')}.name`,
      descriptionKey: `subclass.${spec.subclasses[1].id.replace(/^subclass_/, '')}.desc`,
      unlockClassLevel: 40,
      abilityIds: extraSub1
        ? [spec.subclasses[1].abilityId, extraSub1]
        : [spec.subclasses[1].abilityId],
      passiveModifiers: spec.subclasses[1].modifiers,
    },
  ];
  return {
    id: spec.id,
    nameKey: `class.${spec.id}.name`,
    category: spec.category,
    imageKey: `class_${spec.id}`,
    resources: spec.resources,
    allowedWeaponClasses: spec.allowedWeaponClasses,
    allowedArmorWeights: spec.allowedArmorWeights,
    allowShield: spec.allowShield,
    disallowMetalArmor: spec.disallowMetalArmor,
    xpCurve: STANDARD_CLASS_XP_CURVE,
    isStarter: spec.isStarter,
    unlockConditions: spec.unlockConditions,
    goldUnlockCost: spec.goldUnlockCost,
    coreAbilityIds: [...spec.coreAbilityIds, ...extraCore],
    subclasses: subs,
    skillBonuses: spec.skillBonuses.map(([skillId, xpPct, qsBonus]) => ({
      skillId,
      xpPct,
      qsBonus,
    })),
    passiveModifiers: spec.passiveModifiers,
    originQuestId: 'quest_oakhaven_provisioning',
  };
}

const PART3A_CLASS_SPECS: readonly ClassBuilderSpec[] = [
  // ==================== MELEE (5 NEW) ====================
  {
    id: 'guardian',
    category: 'melee',
    resources: ['resolve', 'stamina'],
    allowedWeaponClasses: ['blunt', 'hammers', 'blades'],
    allowedArmorWeights: ['medium', 'heavy'],
    allowShield: true,
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_guardian_aegis_slam',
      'ab_guardian_iron_wall',
      'ab_guardian_taunting_roar',
      'ab_guardian_stalwart_vow',
    ],
    subclasses: [
      {
        id: 'subclass_bastion',
        abilityId: 'ab_bastion_fortress',
        modifiers: [
          { stat: 'armor', op: 'add', value: 18 },
          { stat: 'blockPct', op: 'add', value: 14 },
        ],
      },
      {
        id: 'subclass_crusader',
        abilityId: 'ab_crusader_judgement_bash',
        modifiers: [
          { stat: 'strength', op: 'add', value: 8 },
          { stat: 'maxHp', op: 'add', value: 25 },
        ],
      },
    ],
    skillBonuses: [
      ['defense', 15],
      ['shield', 15],
      ['blunt', 10],
    ],
    passiveModifiers: [
      { stat: 'armor', op: 'add', value: 10 },
      { stat: 'blockPct', op: 'add', value: 8 },
    ],
  },
  {
    id: 'berserker',
    category: 'melee',
    resources: ['rage', 'blood'],
    allowedWeaponClasses: ['two_handed', 'axes', 'blades'],
    allowedArmorWeights: ['light', 'medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'strength', amount: 8 }],
    goldUnlockCost: 350,
    coreAbilityIds: [
      'ab_berserker_savage_hew',
      'ab_berserker_blood_frenzy',
      'ab_berserker_reckless_cleave',
      'ab_berserker_crimson_roar',
    ],
    subclasses: [
      {
        id: 'subclass_bloodletter',
        abilityId: 'ab_bloodletter_exsanguinate',
        modifiers: [
          { stat: 'lifestealPct', op: 'add', value: 8 },
          { stat: 'strength', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_reaver',
        abilityId: 'ab_reaver_skullsplitter',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 10 },
          { stat: 'critDamageMult', op: 'add', value: 0.25 },
        ],
      },
    ],
    skillBonuses: [
      ['strength', 15],
      ['axes', 15],
      ['two_handed', 15],
    ],
    passiveModifiers: [
      { stat: 'strength', op: 'add', value: 6 },
      { stat: 'lifestealPct', op: 'add', value: 4 },
    ],
  },
  {
    id: 'paladin',
    category: 'melee',
    resources: ['faith', 'resolve'],
    allowedWeaponClasses: ['blades', 'blunt', 'hammers'],
    allowedArmorWeights: ['medium', 'heavy'],
    allowShield: true,
    isStarter: false,
    unlockConditions: [
      { type: 'skill_level', targetId: 'defense', amount: 8 },
      { type: 'skill_level', targetId: 'religion', amount: 4 },
    ],
    goldUnlockCost: 450,
    coreAbilityIds: [
      'ab_paladin_smite',
      'ab_paladin_lay_of_light',
      'ab_paladin_shield_of_oaths',
      'ab_paladin_consecrate',
    ],
    subclasses: [
      {
        id: 'subclass_templar',
        abilityId: 'ab_templar_solar_lance',
        modifiers: [
          { stat: 'attack', op: 'add', value: 9 },
          { stat: 'magicPower', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_justiciar',
        abilityId: 'ab_justiciar_sanctuary',
        modifiers: [
          { stat: 'armor', op: 'add', value: 14 },
          { stat: 'maxHp', op: 'add', value: 35 },
        ],
      },
    ],
    skillBonuses: [
      ['defense', 12],
      ['religion', 15],
      ['shield', 12],
    ],
    passiveModifiers: [
      { stat: 'armor', op: 'add', value: 7 },
      { stat: 'maxHp', op: 'add', value: 18 },
    ],
  },
  {
    id: 'monk',
    category: 'melee',
    resources: ['chi', 'stamina'],
    allowedWeaponClasses: ['unarmed', 'staves'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'unarmed', amount: 5 }],
    goldUnlockCost: 350,
    coreAbilityIds: [
      'ab_monk_palm_strike',
      'ab_monk_flurry_blows',
      'ab_monk_inner_breath',
      'ab_monk_iron_stance',
    ],
    subclasses: [
      {
        id: 'subclass_way_of_the_fist',
        abilityId: 'ab_way_of_the_fist_dragon_palm',
        modifiers: [
          { stat: 'attack', op: 'add', value: 10 },
          { stat: 'critChancePct', op: 'add', value: 9 },
        ],
      },
      {
        id: 'subclass_way_of_the_mountain',
        abilityId: 'ab_way_of_the_mountain_stillness',
        modifiers: [
          { stat: 'evasionPct', op: 'add', value: 12 },
          { stat: 'armor', op: 'add', value: 14 },
        ],
      },
    ],
    skillBonuses: [
      ['unarmed', 20],
      ['constitution', 12],
      ['wrestling', 12],
    ],
    passiveModifiers: [
      { stat: 'evasionPct', op: 'add', value: 8 },
      { stat: 'attack', op: 'add', value: 4 },
    ],
  },
  {
    id: 'duelist',
    category: 'melee',
    resources: ['momentum', 'stamina'],
    allowedWeaponClasses: ['blades'],
    allowedArmorWeights: ['light'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'dueling', amount: 5 }],
    goldUnlockCost: 400,
    coreAbilityIds: [
      'ab_duelist_riposte',
      'ab_duelist_feint_lunge',
      'ab_duelist_en_garde',
      'ab_duelist_crimson_flourish',
    ],
    subclasses: [
      {
        id: 'subclass_swashbuckler',
        abilityId: 'ab_swashbuckler_gambit',
        modifiers: [
          { stat: 'evasionPct', op: 'add', value: 12 },
          { stat: 'luck', op: 'add', value: 8 },
        ],
      },
      {
        id: 'subclass_swordmaster',
        abilityId: 'ab_swordmaster_blade_dance',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 10 },
          { stat: 'accuracyPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['blades', 15],
      ['dueling', 20],
      ['attack', 10],
    ],
    passiveModifiers: [
      { stat: 'evasionPct', op: 'add', value: 7 },
      { stat: 'critChancePct', op: 'add', value: 5 },
    ],
  },

  // ==================== RANGED (3 NEW) ====================
  {
    id: 'ranger',
    category: 'ranged',
    resources: ['focus', 'bond'],
    allowedWeaponClasses: ['bows', 'traps'],
    allowedArmorWeights: ['light', 'medium'],
    allowShield: false,
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_ranger_aimed_shot',
      'ab_ranger_briar_snare',
      'ab_ranger_hawk_strike',
      'ab_ranger_wild_stride',
    ],
    subclasses: [
      {
        id: 'subclass_sharpshooter',
        abilityId: 'ab_sharpshooter_heartseeker',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 11 },
          { stat: 'accuracyPct', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_windrunner',
        abilityId: 'ab_windrunner_gale_volley',
        modifiers: [
          { stat: 'evasionPct', op: 'add', value: 10 },
          { stat: 'cooldownReductionPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['archery', 15],
      ['ranged', 15],
      ['tracking', 12],
      ['fletching', 10, 0.3],
    ],
    passiveModifiers: [
      { stat: 'accuracyPct', op: 'add', value: 8 },
      { stat: 'critChancePct', op: 'add', value: 4 },
    ],
  },
  {
    id: 'marksman',
    category: 'ranged',
    resources: ['focus', 'charge'],
    allowedWeaponClasses: ['crossbows', 'explosives', 'bows'],
    allowedArmorWeights: ['medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'crossbow', amount: 5 }],
    goldUnlockCost: 450,
    coreAbilityIds: [
      'ab_marksman_heavy_bolt',
      'ab_marksman_blast_quarrel',
      'ab_marksman_lock_on',
      'ab_marksman_shrapnel_mine',
    ],
    subclasses: [
      {
        id: 'subclass_siege_marksman',
        abilityId: 'ab_siege_marksman_ballista_shot',
        modifiers: [
          { stat: 'critDamageMult', op: 'add', value: 0.3 },
          { stat: 'attack', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_skirmisher',
        abilityId: 'ab_skirmisher_flash_salvo',
        modifiers: [
          { stat: 'evasionPct', op: 'add', value: 9 },
          { stat: 'cooldownReductionPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['crossbow', 18],
      ['explosives', 15],
      ['siege_weapons', 12],
    ],
    passiveModifiers: [
      { stat: 'accuracyPct', op: 'add', value: 10 },
      { stat: 'attack', op: 'add', value: 4 },
    ],
  },
  {
    id: 'lancer',
    category: 'ranged',
    resources: ['momentum', 'stamina'],
    allowedWeaponClasses: ['polearms', 'throwing'],
    allowedArmorWeights: ['medium', 'heavy'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'polearms', amount: 5 }],
    goldUnlockCost: 400,
    coreAbilityIds: [
      'ab_lancer_piercing_thrust',
      'ab_lancer_javelin_toss',
      'ab_lancer_phalanx_brace',
      'ab_lancer_skyward_dive',
    ],
    subclasses: [
      {
        id: 'subclass_dragoon',
        abilityId: 'ab_dragoon_meteor_lance',
        modifiers: [
          { stat: 'strength', op: 'add', value: 10 },
          { stat: 'critChancePct', op: 'add', value: 8 },
        ],
      },
      {
        id: 'subclass_sentinel',
        abilityId: 'ab_sentinel_halberd_ward',
        modifiers: [
          { stat: 'armor', op: 'add', value: 15 },
          { stat: 'defense', op: 'add', value: 8 },
        ],
      },
    ],
    skillBonuses: [
      ['polearms', 18],
      ['throwing', 15],
      ['riding', 10],
    ],
    passiveModifiers: [
      { stat: 'attack', op: 'add', value: 5 },
      { stat: 'armor', op: 'add', value: 5 },
    ],
  },

  // ==================== MAGIC (6 NEW) ====================
  {
    id: 'warlock',
    category: 'magic',
    resources: ['pact', 'blood'],
    allowedWeaponClasses: ['wands', 'focus', 'daggers', 'blades'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'hexcraft', amount: 5 }],
    goldUnlockCost: 500,
    coreAbilityIds: [
      'ab_warlock_eldritch_hex',
      'ab_warlock_siphon_life',
      'ab_warlock_imp_familiar',
      'ab_warlock_rift_torment',
    ],
    subclasses: [
      {
        id: 'subclass_demonologist',
        abilityId: 'ab_demonologist_abyssal_fiend',
        modifiers: [
          { stat: 'magicPower', op: 'add', value: 14 },
          { stat: 'cooldownReductionPct', op: 'add', value: 8 },
        ],
      },
      {
        id: 'subclass_hexblade',
        abilityId: 'ab_hexblade_cursed_edge',
        modifiers: [
          { stat: 'attack', op: 'add', value: 8 },
          { stat: 'lifestealPct', op: 'add', value: 7 },
        ],
      },
    ],
    skillBonuses: [
      ['demonology', 18],
      ['hexcraft', 18],
      ['blood_magic', 12],
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 8 },
      { stat: 'lifestealPct', op: 'add', value: 4 },
    ],
  },
  {
    id: 'necromancer',
    category: 'magic',
    resources: ['mana', 'spirit'],
    allowedWeaponClasses: ['staves', 'scythes', 'focus'],
    allowedArmorWeights: ['cloth'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'necromancy', amount: 5 }],
    goldUnlockCost: 500,
    coreAbilityIds: [
      'ab_necro_grave_bolt',
      'ab_necro_raise_skeleton',
      'ab_necro_bone_armor',
      'ab_necro_soul_harvest',
    ],
    subclasses: [
      {
        id: 'subclass_bone_lord',
        abilityId: 'ab_bone_lord_skeletal_legion',
        modifiers: [
          { stat: 'armor', op: 'add', value: 12 },
          { stat: 'magicPower', op: 'add', value: 12 },
        ],
      },
      {
        id: 'subclass_reaper',
        abilityId: 'ab_reaper_death_scythe',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 9 },
          { stat: 'lifestealPct', op: 'add', value: 8 },
        ],
      },
    ],
    skillBonuses: [
      ['necromancy', 20],
      ['spirit_calling', 15],
      ['summoning', 15],
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 7 },
      { stat: 'cooldownReductionPct', op: 'add', value: 5 },
    ],
  },
  {
    id: 'cleric',
    category: 'magic',
    resources: ['faith', 'mana'],
    allowedWeaponClasses: ['blunt', 'hammers', 'staves'],
    allowedArmorWeights: ['cloth', 'medium'],
    allowShield: true,
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_cleric_radiant_bolt',
      'ab_cleric_mending_prayer',
      'ab_cleric_ward_of_dawn',
      'ab_cleric_purifying_flame',
    ],
    subclasses: [
      {
        id: 'subclass_priest',
        abilityId: 'ab_priest_divine_chorus',
        modifiers: [
          { stat: 'magicPower', op: 'add', value: 12 },
          { stat: 'maxHp', op: 'add', value: 30 },
        ],
      },
      {
        id: 'subclass_warpriest',
        abilityId: 'ab_warpriest_dawnbreaker',
        modifiers: [
          { stat: 'strength', op: 'add', value: 8 },
          { stat: 'armor', op: 'add', value: 12 },
        ],
      },
    ],
    skillBonuses: [
      ['religion', 18],
      ['first_aid', 15],
      ['medicine', 12],
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 6 },
      { stat: 'maxHp', op: 'add', value: 15 },
    ],
  },
  {
    id: 'druid',
    category: 'magic',
    resources: ['spirit', 'mana'],
    allowedWeaponClasses: ['staves', 'totems'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    disallowMetalArmor: true,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'druidism', amount: 5 }],
    goldUnlockCost: 450,
    coreAbilityIds: [
      'ab_druid_thorn_lash',
      'ab_druid_grove_mend',
      'ab_druid_treant_call',
      'ab_druid_wild_aspect',
    ],
    subclasses: [
      {
        id: 'subclass_shapeshifter',
        abilityId: 'ab_shapeshifter_dire_maul',
        modifiers: [
          { stat: 'strength', op: 'add', value: 10 },
          { stat: 'maxHp', op: 'add', value: 35 },
        ],
      },
      {
        id: 'subclass_grove_warden',
        abilityId: 'ab_grove_warden_worldtree_bloom',
        modifiers: [
          { stat: 'magicPower', op: 'add', value: 12 },
          { stat: 'armor', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['druidism', 20],
      ['herbalism', 15],
      ['botany', 12],
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 6 },
      { stat: 'evasionPct', op: 'add', value: 5 },
    ],
  },
  {
    id: 'shaman',
    category: 'magic',
    resources: ['spirit', 'charge'],
    allowedWeaponClasses: ['axes', 'totems', 'staves'],
    allowedArmorWeights: ['medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'shamanism', amount: 5 }],
    goldUnlockCost: 450,
    coreAbilityIds: [
      'ab_shaman_lightning_jolt',
      'ab_shaman_earth_totem',
      'ab_shaman_frost_shock',
      'ab_shaman_ancestral_storm',
    ],
    subclasses: [
      {
        id: 'subclass_stormcaller',
        abilityId: 'ab_stormcaller_tempest',
        modifiers: [
          { stat: 'magicPower', op: 'add', value: 14 },
          { stat: 'critChancePct', op: 'add', value: 8 },
        ],
      },
      {
        id: 'subclass_ancestral',
        abilityId: 'ab_ancestral_spirit_ward',
        modifiers: [
          { stat: 'armor', op: 'add', value: 12 },
          { stat: 'maxHp', op: 'add', value: 30 },
        ],
      },
    ],
    skillBonuses: [
      ['shamanism', 20],
      ['elementalism', 15],
      ['spirit_calling', 12],
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 7 },
      { stat: 'armor', op: 'add', value: 5 },
    ],
  },
  {
    id: 'spellblade',
    category: 'magic',
    resources: ['mana', 'charge'],
    allowedWeaponClasses: ['blades', 'focus'],
    allowedArmorWeights: ['light', 'medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [
      { type: 'skill_level', targetId: 'blades', amount: 5 },
      { type: 'skill_level', targetId: 'arcana', amount: 5 },
    ],
    goldUnlockCost: 550,
    coreAbilityIds: [
      'ab_spellblade_rune_slash',
      'ab_spellblade_aether_guard',
      'ab_spellblade_blink_strike',
      'ab_spellblade_overload_edge',
    ],
    subclasses: [
      {
        id: 'subclass_runeblade',
        abilityId: 'ab_runeblade_aether_cleave',
        modifiers: [
          { stat: 'attack', op: 'add', value: 9 },
          { stat: 'magicPower', op: 'add', value: 12 },
        ],
      },
      {
        id: 'subclass_spellbreaker',
        abilityId: 'ab_spellbreaker_null_ward',
        modifiers: [
          { stat: 'armor', op: 'add', value: 12 },
          { stat: 'cooldownReductionPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['blades', 12],
      ['arcana', 15],
      ['runecrafting', 15, 0.3],
    ],
    passiveModifiers: [
      { stat: 'attack', op: 'add', value: 5 },
      { stat: 'magicPower', op: 'add', value: 7 },
    ],
  },

  // ==================== SUPPORT / SPECIALIST (4 NEW) ====================
  {
    id: 'beastmaster',
    category: 'support',
    resources: ['bond', 'stamina'],
    allowedWeaponClasses: ['bows', 'polearms', 'whip'],
    allowedArmorWeights: ['light', 'medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'animal_handling', amount: 5 }],
    goldUnlockCost: 400,
    coreAbilityIds: [
      'ab_beastmaster_pack_strike',
      'ab_beastmaster_lash_command',
      'ab_beastmaster_mend_companion',
      'ab_beastmaster_stampede',
    ],
    subclasses: [
      {
        id: 'subclass_pack_leader',
        abilityId: 'ab_pack_leader_howl',
        modifiers: [
          { stat: 'attack', op: 'add', value: 9 },
          { stat: 'maxHp', op: 'add', value: 25 },
        ],
      },
      {
        id: 'subclass_alpha',
        abilityId: 'ab_alpha_apex_pounce',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 10 },
          { stat: 'strength', op: 'add', value: 9 },
        ],
      },
    ],
    skillBonuses: [
      ['animal_handling', 20],
      ['ranching', 15],
      ['hunting', 12],
      ['veterinary', 12],
    ],
    passiveModifiers: [
      { stat: 'attack', op: 'add', value: 5 },
      { stat: 'maxHp', op: 'add', value: 15 },
    ],
  },
  {
    id: 'bard',
    category: 'support',
    resources: ['rhythm', 'focus'],
    allowedWeaponClasses: ['instruments', 'blades'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'diplomacy', amount: 5 }],
    goldUnlockCost: 400,
    coreAbilityIds: [
      'ab_bard_discordant_chord',
      'ab_bard_ballad_of_valor',
      'ab_bard_soothing_lullaby',
      'ab_bard_crescendo',
    ],
    subclasses: [
      {
        id: 'subclass_lorekeeper',
        abilityId: 'ab_lorekeeper_saga_of_kings',
        modifiers: [
          { stat: 'cooldownReductionPct', op: 'add', value: 12 },
          { stat: 'magicPower', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_virtuoso',
        abilityId: 'ab_virtuoso_sonic_finale',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 10 },
          { stat: 'accuracyPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['diplomacy', 15],
      ['persuasion', 15],
      ['lore', 15],
      ['leadership', 12],
    ],
    passiveModifiers: [
      { stat: 'cooldownReductionPct', op: 'add', value: 6 },
      { stat: 'luck', op: 'add', value: 6 },
    ],
  },
  {
    id: 'artificer',
    category: 'support',
    resources: ['charge', 'focus'],
    allowedWeaponClasses: ['crossbows', 'wrenches', 'constructs', 'bows'],
    allowedArmorWeights: ['medium'],
    allowShield: false,
    isStarter: false,
    unlockConditions: [{ type: 'skill_level', targetId: 'artificing', amount: 5 }],
    goldUnlockCost: 500,
    coreAbilityIds: [
      'ab_artificer_arc_bolt',
      'ab_artificer_clockwork_turret',
      'ab_artificer_aether_tonic',
      'ab_artificer_volatile_flask',
    ],
    subclasses: [
      {
        id: 'subclass_engineer',
        abilityId: 'ab_engineer_automaton_cannon',
        modifiers: [
          { stat: 'armor', op: 'add', value: 12 },
          { stat: 'attack', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_alchemist',
        abilityId: 'ab_alchemist_grand_elixir',
        modifiers: [
          { stat: 'magicPower', op: 'add', value: 12 },
          { stat: 'maxHp', op: 'add', value: 25 },
        ],
      },
    ],
    skillBonuses: [
      ['artificing', 20, 0.4],
      ['tinkering', 18, 0.3],
      ['engineering', 15, 0.3],
      ['alchemy', 12, 0.3],
    ],
    passiveModifiers: [
      { stat: 'armor', op: 'add', value: 6 },
      { stat: 'cooldownReductionPct', op: 'add', value: 6 },
    ],
  },
  {
    id: 'assassin',
    category: 'support',
    resources: ['momentum', 'focus'],
    allowedWeaponClasses: ['daggers', 'throwing', 'blades'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_assassin_shadow_stab',
      'ab_assassin_venom_coat',
      'ab_assassin_smoke_vanish',
      'ab_assassin_eviscerate',
    ],
    subclasses: [
      {
        id: 'subclass_nightblade',
        abilityId: 'ab_nightblade_umbral_ambush',
        modifiers: [
          { stat: 'critDamageMult', op: 'add', value: 0.3 },
          { stat: 'evasionPct', op: 'add', value: 10 },
        ],
      },
      {
        id: 'subclass_bounty_hunter',
        abilityId: 'ab_bounty_hunter_marked_kill',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 12 },
          { stat: 'accuracyPct', op: 'add', value: 10 },
        ],
      },
    ],
    skillBonuses: [
      ['stealth', 18],
      ['toxicology', 15],
      ['blades', 12],
      ['throwing', 12],
    ],
    passiveModifiers: [
      { stat: 'critChancePct', op: 'add', value: 7 },
      { stat: 'evasionPct', op: 'add', value: 6 },
    ],
  },
];

export const PART3A_CLASSES: ClassDef[] = PART3A_CLASS_SPECS.map(buildClass);
