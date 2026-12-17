import type { DialogueDef, NPCDef } from '../../types/schema';
import { PART4A_DIALOGUES, PART4A_NPCS } from './part4aNpcsDialogue';

export const NPCS: NPCDef[] = [
  {
    id: 'npc_quartermaster_bren',
    nameKey: 'npc.quartermaster_bren.name',
    titleKey: 'npc.quartermaster_bren.title',
    imageKey: 'npc_quartermaster_bren',
    regionId: 'oakhaven_reach',
    factionId: 'valerian_crown',
    isVendor: true,
    shopBaseStockIds: [
      'item_copper_axe',
      'item_copper_pickaxe',
      'item_copper_hammer',
      'item_copper_spit',
      'item_wooden_buckler',
      'item_oak_tower_shield',
      'item_apprentice_wand',
      'item_copper_helm',
      'item_copper_greaves',
      'item_leather_gloves',
      'item_iron_boots',
      'item_copper_ring',
      'item_valerian_amulet',
      'item_runic_talisman',
      'item_dweorg_forge_ring',
      'item_hearth_ration',
      'item_birch_tonic',
      'item_copper_ingot',
    ],
    shopRotatingPoolIds: [
      'item_bronze_pickaxe',
      'item_bronze_blade',
      'item_iron_cuirass',
    ],
    dialogueRootId: 'dlg_bren_intro',
  },
  {
    id: 'npc_elder_torin',
    nameKey: 'npc.elder_torin.name',
    titleKey: 'npc.elder_torin.title',
    imageKey: 'npc_elder_torin',
    regionId: 'ironcrag_foothills',
    factionId: 'valerian_crown',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_torin_intro',
  },
  ...PART4A_NPCS,
];

export const DIALOGUES: DialogueDef[] = [
  {
    id: 'dlg_bren_intro',
    speakerNpcId: 'npc_quartermaster_bren',
    nodes: {
      root: {
        textKey: 'dialogue.bren.root',
        choices: [
          {
            textKey: 'dialogue.bren.choice.accept_provisioning',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_oakhaven_provisioning', amount: 1 }],
            effects: { startQuestId: 'quest_oakhaven_provisioning' },
          },
          {
            textKey: 'dialogue.bren.choice.valeri_seal',
            nextNodeId: 'valeri_stipend',
            gates: [
              { type: 'race', targetId: 'valeri', amount: 1 },
              { type: 'world_flag', targetId: 'bren_valeri_seal_claimed', amount: 1, flagValue: false },
            ],
            effects: {
              setWorldFlag: 'bren_valeri_seal_claimed',
              addRep: { factionId: 'valerian_crown', amount: 25 },
              giveGold: 20,
            },
          },
          {
            textKey: 'dialogue.bren.choice.mage_supplies',
            nextNodeId: 'mage_counsel',
            gates: [{ type: 'class', targetId: 'mage', amount: 1 }],
          },
          {
            textKey: 'dialogue.bren.choice.craft_counsel',
            nextNodeId: 'craft_counsel',
            gates: [{ type: 'skill_level', targetId: 'smithing', amount: 3 }],
          },
          {
            textKey: 'dialogue.bren.choice.leave',
          },
        ],
      },
      quest_started: {
        textKey: 'dialogue.bren.quest_started',
        choices: [
          {
            textKey: 'dialogue.bren.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.bren.choice.leave',
          },
        ],
      },
      valeri_stipend: {
        textKey: 'dialogue.bren.valeri_stipend',
        choices: [
          {
            textKey: 'dialogue.bren.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.bren.choice.leave',
          },
        ],
      },
      mage_counsel: {
        textKey: 'dialogue.bren.mage_counsel',
        choices: [
          {
            textKey: 'dialogue.bren.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.bren.choice.leave',
          },
        ],
      },
      craft_counsel: {
        textKey: 'dialogue.bren.craft_counsel',
        choices: [
          {
            textKey: 'dialogue.bren.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.bren.choice.leave',
          },
        ],
      },
    },
  },
  {
    id: 'dlg_torin_intro',
    speakerNpcId: 'npc_elder_torin',
    nodes: {
      root: {
        textKey: 'dialogue.torin.root',
        choices: [
          {
            textKey: 'dialogue.torin.choice.accept_cull',
            nextNodeId: 'cull_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_ironcrag_cull', amount: 1 }],
            effects: { startQuestId: 'quest_ironcrag_cull' },
          },
          {
            textKey: 'dialogue.torin.choice.accept_smeltery',
            nextNodeId: 'smeltery_started',
            gates: [
              { type: 'quest_complete', targetId: 'quest_ironcrag_cull', amount: 1 },
              { type: 'not_quest_complete', targetId: 'quest_sunken_smeltery', amount: 1 },
            ],
            effects: { startQuestId: 'quest_sunken_smeltery' },
          },
          {
            textKey: 'dialogue.torin.choice.dweorg_kin',
            nextNodeId: 'dweorg_kin',
            gates: [
              { type: 'race', targetId: 'dweorg', amount: 1 },
              { type: 'world_flag', targetId: 'torin_dweorg_ration_claimed', amount: 1, flagValue: false },
            ],
            effects: {
              setWorldFlag: 'torin_dweorg_ration_claimed',
              giveItemId: 'item_hearth_ration',
              addRep: { factionId: 'valerian_crown', amount: 25 },
            },
          },
          {
            textKey: 'dialogue.torin.choice.smeltery_cleared',
            nextNodeId: 'after_smeltery',
            gates: [{ type: 'world_flag', targetId: 'sunken_smeltery_cleared', amount: 1 }],
          },
          {
            textKey: 'dialogue.torin.choice.leave',
          },
        ],
      },
      cull_started: {
        textKey: 'dialogue.torin.cull_started',
        choices: [
          {
            textKey: 'dialogue.torin.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.torin.choice.leave',
          },
        ],
      },
      smeltery_started: {
        textKey: 'dialogue.torin.smeltery_started',
        choices: [
          {
            textKey: 'dialogue.torin.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.torin.choice.leave',
          },
        ],
      },
      dweorg_kin: {
        textKey: 'dialogue.torin.dweorg_kin',
        choices: [
          {
            textKey: 'dialogue.torin.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.torin.choice.leave',
          },
        ],
      },
      after_smeltery: {
        textKey: 'dialogue.torin.after_smeltery',
        choices: [
          {
            textKey: 'dialogue.torin.choice.back',
            nextNodeId: 'root',
          },
          {
            textKey: 'dialogue.torin.choice.leave',
          },
        ],
      },
    },
  },
  ...PART4A_DIALOGUES,
];
