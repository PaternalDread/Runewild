import type { QuestDef } from '../../types/schema';
import { PART4A_QUESTS } from './part4aQuests';
import { V100_QUESTS } from './v100Quests';

export const QUESTS: QuestDef[] = [
  {
    id: 'quest_oakhaven_provisioning',
    nameKey: 'quest.oakhaven_provisioning.name',
    descriptionKey: 'quest.oakhaven_provisioning.desc',
    questKind: 'craft',
    questline: 'main',
    chapterOrder: 1,
    recommendedLevel: 1,
    giverNpcId: 'npc_quartermaster_bren',
    factionId: 'valerian_crown',
    prerequisites: [],
    objectives: [
      {
        id: 'obj_gather_birch',
        kind: 'gather',
        targetId: 'item_birch_log',
        requiredCount: 4,
      },
      {
        id: 'obj_gather_copper',
        kind: 'gather',
        targetId: 'item_copper_ore',
        requiredCount: 4,
      },
      {
        id: 'obj_craft_copper_blade',
        kind: 'craft',
        targetId: 'item_copper_blade',
        requiredCount: 1,
      },
    ],
    rewards: {
      xp: [
        { skillId: 'woodcutting', amount: 90 },
        { skillId: 'smithing', amount: 120 },
      ],
      gold: 45,
      factionRep: 50,
      items: [{ itemId: 'item_copper_hammer', tier: 'common', qty: 1 }],
    },
    worldStateEffects: {
      oakhaven_provisioned: true,
    },
  },
  {
    id: 'quest_ironcrag_cull',
    nameKey: 'quest.ironcrag_cull.name',
    descriptionKey: 'quest.ironcrag_cull.desc',
    questKind: 'kill',
    questline: 'main',
    chapterOrder: 2,
    recommendedLevel: 3,
    giverNpcId: 'npc_elder_torin',
    factionId: 'valerian_crown',
    prerequisites: [{ type: 'skill_level', targetId: 'attack', amount: 1 }],
    objectives: [
      {
        id: 'obj_kill_bowmen',
        kind: 'kill',
        targetId: 'enemy_briar_bowman',
        requiredCount: 3,
      },
      {
        id: 'obj_kill_marauders',
        kind: 'kill',
        targetId: 'enemy_ironcrag_marauder',
        requiredCount: 2,
      },
    ],
    rewards: {
      xp: [
        { skillId: 'attack', amount: 180 },
        { skillId: 'strength', amount: 140 },
      ],
      gold: 85,
      factionRep: 75,
      items: [{ itemId: 'item_hearth_ration', tier: 'common', qty: 3 }],
    },
  },
  {
    id: 'quest_sunken_smeltery',
    nameKey: 'quest.sunken_smeltery.name',
    descriptionKey: 'quest.sunken_smeltery.desc',
    questKind: 'explore',
    questline: 'main',
    chapterOrder: 3,
    recommendedLevel: 10,
    giverNpcId: 'npc_elder_torin',
    factionId: 'valerian_crown',
    prerequisites: [{ type: 'quest_complete', targetId: 'quest_ironcrag_cull', amount: 1 }],
    objectives: [
      {
        id: 'obj_cook_rations',
        kind: 'craft',
        targetId: 'item_hearth_ration',
        requiredCount: 2,
      },
      {
        id: 'obj_kill_slagheart',
        kind: 'kill',
        targetId: 'boss_slagheart_forgemaster',
        requiredCount: 1,
      },
      {
        id: 'obj_clear_smeltery',
        kind: 'explore',
        targetId: 'dungeon_sunken_smeltery',
        requiredCount: 1,
      },
    ],
    rewards: {
      xp: [
        { skillId: 'cooking', amount: 160 },
        { skillId: 'constitution', amount: 240 },
        { skillId: 'defense', amount: 200 },
      ],
      gold: 180,
      factionRep: 150,
      items: [{ itemId: 'item_steel_longsword', tier: 'uncommon', qty: 1 }],
      loreIds: ['lore_the_runewild'],
    },
    worldStateEffects: {
      sunken_smeltery_cleared: true,
    },
  },
  ...PART4A_QUESTS,
  ...V100_QUESTS,
];
