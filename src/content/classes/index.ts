import type { ClassDef } from '../../types/schema';
import { PART3A_CLASSES } from './part3aClasses';
import {
  PART4A_EXTRA_CORE_BY_CLASS,
  PART4A_EXTRA_SUBCLASS_ABILITY,
} from '../combat/part4aAbilities';
import { V141_EXTRA_CORE_BY_CLASS } from '../combat/v141ClassExpansion';

export const CLASSES: ClassDef[] = [
  {
    id: 'warrior',
    nameKey: 'class.warrior.name',
    category: 'melee',
    imageKey: 'class_warrior',
    resources: ['stamina', 'resolve'],
    allowedWeaponClasses: ['blades', 'axes', 'hammers'],
    allowedArmorWeights: ['light', 'medium', 'heavy'],
    allowShield: true,
    xpCurve: {
      baseXp: 110,
      growthRate: 1.12,
      softCapLevel: 100,
      softCapExponent: 1.04,
    },
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_warrior_cleave',
      'ab_warrior_shield_bash',
      'ab_warrior_battle_cry',
      'ab_warrior_second_wind',
      ...PART4A_EXTRA_CORE_BY_CLASS.warrior,
      ...(V141_EXTRA_CORE_BY_CLASS.warrior ?? []),
    ],
    subclasses: [
      {
        id: 'subclass_vanguard',
        classId: 'warrior',
        nameKey: 'subclass.vanguard.name',
        descriptionKey: 'subclass.vanguard.desc',
        unlockClassLevel: 20,
        abilityIds: ['ab_vanguard_bulwark', PART4A_EXTRA_SUBCLASS_ABILITY.subclass_vanguard],
        passiveModifiers: [
          { stat: 'armor', op: 'add', value: 12 },
          { stat: 'blockPct', op: 'add', value: 8 },
        ],
      },
      {
        id: 'subclass_executioner',
        classId: 'warrior',
        nameKey: 'subclass.executioner.name',
        descriptionKey: 'subclass.executioner.desc',
        unlockClassLevel: 40,
        abilityIds: ['ab_executioner_guillotine', PART4A_EXTRA_SUBCLASS_ABILITY.subclass_executioner],
        passiveModifiers: [
          { stat: 'critChancePct', op: 'add', value: 6 },
          { stat: 'critDamageMult', op: 'add', value: 0.25 },
        ],
      },
    ],
    skillBonuses: [
      { skillId: 'attack', xpPct: 8 },
      { skillId: 'strength', xpPct: 8 },
      { skillId: 'defense', xpPct: 8 },
    ],
    passiveModifiers: [
      { stat: 'armor', op: 'add', value: 4 },
      { stat: 'blockPct', op: 'add', value: 5 },
    ],
    originQuestId: 'quest_origin_warrior',
  },
  {
    id: 'mage',
    nameKey: 'class.mage.name',
    category: 'magic',
    imageKey: 'class_mage',
    resources: ['mana'],
    allowedWeaponClasses: ['focus', 'staves'],
    allowedArmorWeights: ['cloth', 'light'],
    allowShield: false,
    xpCurve: {
      baseXp: 110,
      growthRate: 1.12,
      softCapLevel: 100,
      softCapExponent: 1.04,
    },
    isStarter: true,
    unlockConditions: [],
    coreAbilityIds: [
      'ab_mage_arcane_bolt',
      'ab_mage_ember_burn',
      'ab_mage_frost_ward',
      'ab_mage_ley_mend',
      ...PART4A_EXTRA_CORE_BY_CLASS.mage,
      ...(V141_EXTRA_CORE_BY_CLASS.mage ?? []),
    ],
    subclasses: [
      {
        id: 'subclass_pyromancer',
        classId: 'mage',
        nameKey: 'subclass.pyromancer.name',
        descriptionKey: 'subclass.pyromancer.desc',
        unlockClassLevel: 20,
        abilityIds: ['ab_pyromancer_cinder_nova', PART4A_EXTRA_SUBCLASS_ABILITY.subclass_pyromancer],
        passiveModifiers: [
          { stat: 'magicPower', op: 'add', value: 12 },
          { stat: 'critDamageMult', op: 'add', value: 0.25 },
        ],
      },
      {
        id: 'subclass_arcanist',
        classId: 'mage',
        nameKey: 'subclass.arcanist.name',
        descriptionKey: 'subclass.arcanist.desc',
        unlockClassLevel: 40,
        abilityIds: ['ab_arcanist_ley_surge', PART4A_EXTRA_SUBCLASS_ABILITY.subclass_arcanist],
        passiveModifiers: [
          { stat: 'cooldownReductionPct', op: 'add', value: 10 },
          { stat: 'arcaneResist', op: 'add', value: 15 },
        ],
      },
    ],
    skillBonuses: [
      { skillId: 'attack', xpPct: 6 },
      { skillId: 'cooking', xpPct: 5, qsBonus: 0.05 },
    ],
    passiveModifiers: [
      { stat: 'magicPower', op: 'add', value: 6 },
      { stat: 'cooldownReductionPct', op: 'add', value: 5 },
    ],
    originQuestId: 'quest_origin_mage',
  },
  ...PART3A_CLASSES,
];
