import type { RaceDef } from '../../types/schema';
import { PART3A_RACES } from './part3aRaces';

export const RACES: RaceDef[] = [
  {
    id: 'valeri',
    nameKey: 'race.valeri.name',
    loreKey: 'race.valeri.lore',
    imageKey: 'race_valeri',
    attributeMods: {
      attack: 2,
      strength: 2,
      defense: 2,
      magicPower: 2,
      luck: 5,
      critChancePct: 2,
    },
    skillBonuses: [
      {
        skillId: '*',
        xpPct: 5,
        qsBonus: 0.05,
      },
    ],
    signatureAbilityId: 'ab_valeri_adapt',
    passives: [
      {
        id: 'passive_valeri_adaptability',
        nameKey: 'race.valeri.passive.adaptability',
        specialRuleKey: 'crown_ambition',
        modifiers: [
          { stat: 'allSkillXpPct', op: 'add', value: 5 },
          { stat: 'craftingQsBonus', op: 'add', value: 0.05 },
          { stat: 'classXpPct', op: 'add', value: 10 },
        ],
      },
      {
        id: 'passive_valeri_ambition',
        nameKey: 'race.valeri.passive.ambition',
        specialRuleKey: 'diplomat_appraisal',
        modifiers: [
          { stat: 'critChancePct', op: 'add', value: 2 },
          { stat: 'luck', op: 'add', value: 5 },
          { stat: 'sellAppraisalPct', op: 'add', value: 5 },
        ],
      },
      {
        id: 'passive_valeri_lucky_break',
        nameKey: 'race.valeri.passive.lucky_break',
        specialRuleKey: 'lucky_break',
        modifiers: [{ stat: 'bonusYieldLuckPct', op: 'add', value: 5 }],
      },
    ],
    factionRepMods: [{ factionId: 'valerian_crown', repPct: 10 }],
    originQuestId: 'quest_oakhaven_provisioning',
  },
  {
    id: 'dweorg',
    nameKey: 'race.dweorg.name',
    loreKey: 'race.dweorg.lore',
    imageKey: 'race_dweorg',
    attributeMods: {
      maxHp: 15,
      strength: 3,
      armor: 8,
      poisonResist: 15,
      evasionPct: -2,
    },
    skillBonuses: [
      {
        skillId: 'mining',
        xpPct: 10,
        yieldPct: 8,
        qsBonus: 0.1,
      },
      {
        skillId: 'smithing',
        xpPct: 10,
        yieldPct: 5,
        qsBonus: 0.15,
      },
    ],
    signatureAbilityId: 'ab_dweorg_stone_form',
    passives: [
      {
        id: 'passive_dweorg_master_smith',
        nameKey: 'race.dweorg.passive.master_smith',
        specialRuleKey: 'master_smith',
        modifiers: [
          { stat: 'miningXpPct', op: 'add', value: 10 },
          { stat: 'smithingXpPct', op: 'add', value: 10 },
          { stat: 'craftingQsBonus', op: 'add', value: 0.15 },
        ],
      },
      {
        id: 'passive_dweorg_stone_lungs',
        nameKey: 'race.dweorg.passive.stone_lungs',
        specialRuleKey: 'stone_sense',
        modifiers: [
          { stat: 'armor', op: 'add', value: 8 },
          { stat: 'poisonResist', op: 'add', value: 15 },
        ],
      },
    ],
    factionRepMods: [{ factionTag: 'forge_guilds', repPct: 15 }],
    originQuestId: 'quest_ironcrag_cull',
  },
  ...PART3A_RACES,
];
