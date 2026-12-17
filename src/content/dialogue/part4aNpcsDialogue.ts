import type { DialogueDef, NPCDef } from '../../types/schema';

export const PART4A_NPCS: NPCDef[] = [
  {
    id: 'npc_class_master',
    nameKey: 'npc.class_master.name',
    titleKey: 'npc.class_master.title',
    imageKey: 'npc_class_master',
    regionId: 'oakhaven_reach',
    factionId: 'valerian_crown',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_class_master',
  },
  {
    id: 'npc_high_marshal_aldric',
    nameKey: 'npc.high_marshal_aldric.name',
    titleKey: 'npc.high_marshal_aldric.title',
    imageKey: 'npc_high_marshal_aldric',
    regionId: 'valerion_crownlands',
    factionId: 'valerian_crown',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_aldric',
  },
  {
    id: 'npc_archdruid_lyra',
    nameKey: 'npc.archdruid_lyra.name',
    titleKey: 'npc.archdruid_lyra.title',
    imageKey: 'npc_archdruid_lyra',
    regionId: 'eldrath_canopy',
    factionId: 'verdant_circle',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_lyra',
  },
  {
    id: 'npc_forgelord_bram',
    nameKey: 'npc.forgelord_bram.name',
    titleKey: 'npc.forgelord_bram.title',
    imageKey: 'npc_forgelord_bram',
    regionId: 'khaz_dweorg_hold',
    factionId: 'ironhearth_guild',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_bram',
  },
  {
    id: 'npc_warchief_korr',
    nameKey: 'npc.warchief_korr.name',
    titleKey: 'npc.warchief_korr.title',
    imageKey: 'npc_warchief_korr',
    regionId: 'krag_gor_wastes',
    factionId: 'ashclaw_vanguard',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_korr',
  },
  {
    id: 'npc_syndic_mira',
    nameKey: 'npc.syndic_mira.name',
    titleKey: 'npc.syndic_mira.title',
    imageKey: 'npc_syndic_mira',
    regionId: 'hearthmeadow',
    factionId: 'golden_ledger',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_mira',
  },
  {
    id: 'npc_tidecaller_neris',
    nameKey: 'npc.tidecaller_neris.name',
    titleKey: 'npc.tidecaller_neris.title',
    imageKey: 'npc_tidecaller_neris',
    regionId: 'nereid_shoals',
    factionId: 'tidebound_concord',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_neris',
  },
  {
    id: 'npc_arch_artificer_vex',
    nameKey: 'npc.arch_artificer_vex.name',
    titleKey: 'npc.arch_artificer_vex.title',
    imageKey: 'npc_arch_artificer_vex',
    regionId: 'cogspire_enclave',
    factionId: 'clockwork_collegium',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_vex',
  },
  {
    id: 'npc_warden_fenrik',
    nameKey: 'npc.warden_fenrik.name',
    titleKey: 'npc.warden_fenrik.title',
    imageKey: 'npc_warden_fenrik',
    regionId: 'fanghollow',
    factionId: 'valerian_crown',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_fenrik',
  },
  {
    id: 'npc_flamekeeper_ignis',
    nameKey: 'npc.flamekeeper_ignis.name',
    titleKey: 'npc.flamekeeper_ignis.title',
    imageKey: 'npc_flamekeeper_ignis',
    regionId: 'pyrepeak',
    factionId: 'obsidian_drakeflight',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_ignis',
  },
  {
    id: 'npc_archon_seraphine',
    nameKey: 'npc.archon_seraphine.name',
    titleKey: 'npc.archon_seraphine.title',
    imageKey: 'npc_archon_seraphine',
    regionId: 'umbra_reach',
    factionId: 'crimson_pact',
    isVendor: false,
    shopBaseStockIds: [],
    shopRotatingPoolIds: [],
    dialogueRootId: 'dlg_seraphine',
  },
];

export const PART4A_DIALOGUES: DialogueDef[] = [
  {
    id: 'dlg_class_master',
    speakerNpcId: 'npc_class_master',
    nodes: {
      root: {
        textKey: 'dialogue.class_master.root',
        choices: [
          {
            textKey: 'dialogue.class_master.choice.explain_runes',
            nextNodeId: 'explain_runes',
            effects: { discoverLoreId: 'lore_class_change_runes' },
          },
          {
            textKey: 'dialogue.class_master.choice.rune_trial',
            nextNodeId: 'trial_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_arbiter_attunement', amount: 1 }],
            effects: { startQuestId: 'quest_arbiter_attunement' },
          },
          {
            textKey: 'dialogue.class_master.choice.leave',
          },
        ],
      },
      explain_runes: {
        textKey: 'dialogue.class_master.explain_runes',
        choices: [
          { textKey: 'dialogue.common.back', nextNodeId: 'root' },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      trial_started: {
        textKey: 'dialogue.class_master.trial_started',
        choices: [
          { textKey: 'dialogue.common.back', nextNodeId: 'root' },
          { textKey: 'dialogue.common.leave' },
        ],
      },
    },
  },
  {
    id: 'dlg_aldric',
    speakerNpcId: 'npc_high_marshal_aldric',
    nodes: {
      root: {
        textKey: 'dialogue.aldric.root',
        choices: [
          {
            textKey: 'dialogue.aldric.choice.escort_quest',
            nextNodeId: 'escort_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_crownlands_convoy', amount: 1 }],
            effects: {
              startQuestId: 'quest_crownlands_convoy',
              discoverLoreId: 'lore_region_valerion_crownlands',
            },
          },
          {
            textKey: 'dialogue.aldric.choice.anchor_spine',
            nextNodeId: 'spine_started',
            gates: [
              { type: 'not_quest_complete', targetId: 'quest_anchor_convergence', amount: 1 },
            ],
            effects: {
              startQuestId: 'quest_anchor_convergence',
              discoverLoreId: 'lore_the_sundering',
            },
          },
          {
            textKey: 'dialogue.aldric.choice.bless_crownlands',
            nextNodeId: 'blessed',
            gates: [{ type: 'faction_rep', targetId: 'valerian_crown', amount: 250 }],
            effects: {
              setRegionState: { regionId: 'valerion_crownlands', state: 'blessed' },
              addRep: { factionId: 'valerian_crown', amount: 30 },
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      escort_started: {
        textKey: 'dialogue.aldric.escort_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      spine_started: {
        textKey: 'dialogue.aldric.spine_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      blessed: {
        textKey: 'dialogue.aldric.blessed',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_lyra',
    speakerNpcId: 'npc_archdruid_lyra',
    nodes: {
      root: {
        textKey: 'dialogue.lyra.root',
        choices: [
          {
            textKey: 'dialogue.lyra.choice.canopy_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_eldrath_blight_ward', amount: 1 }],
            effects: {
              startQuestId: 'quest_eldrath_blight_ward',
              discoverLoreId: 'lore_faction_verdant_circle',
            },
          },
          {
            textKey: 'dialogue.lyra.choice.sylvani_blessing',
            nextNodeId: 'sylvani_blessing',
            gates: [
              { type: 'race', targetId: 'sylvani', amount: 1 },
              { type: 'world_flag', targetId: 'lyra_sylvani_gift', amount: 1, flagValue: false },
            ],
            effects: {
              setWorldFlag: 'lyra_sylvani_gift',
              addRep: { factionId: 'verdant_circle', amount: 100 },
              discoverLoreId: 'lore_race_sylvani',
            },
          },
          {
            textKey: 'dialogue.lyra.choice.herbalism_insight',
            nextNodeId: 'herbal_lore',
            gates: [{ type: 'skill_level', targetId: 'herbalism', amount: 5 }],
            effects: { discoverLoreId: 'lore_region_eldrath_canopy' },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.lyra.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      sylvani_blessing: {
        textKey: 'dialogue.lyra.sylvani_blessing',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      herbal_lore: {
        textKey: 'dialogue.lyra.herbal_lore',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_bram',
    speakerNpcId: 'npc_forgelord_bram',
    nodes: {
      root: {
        textKey: 'dialogue.bram.root',
        choices: [
          {
            textKey: 'dialogue.bram.choice.forge_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_khaz_dweorg_tithe', amount: 1 }],
            effects: {
              startQuestId: 'quest_khaz_dweorg_tithe',
              discoverLoreId: 'lore_faction_ironhearth_guild',
            },
          },
          {
            textKey: 'dialogue.bram.choice.dweorg_toast',
            nextNodeId: 'dweorg_toast',
            gates: [
              { type: 'race', targetId: 'dweorg', amount: 1 },
              { type: 'world_flag', targetId: 'bram_dweorg_toast', amount: 1, flagValue: false },
            ],
            effects: {
              setWorldFlag: 'bram_dweorg_toast',
              addRep: { factionId: 'ironhearth_guild', amount: 100 },
              discoverLoreId: 'lore_region_khaz_dweorg_hold',
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.bram.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      dweorg_toast: {
        textKey: 'dialogue.bram.dweorg_toast',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_korr',
    speakerNpcId: 'npc_warchief_korr',
    nodes: {
      root: {
        textKey: 'dialogue.korr.root',
        choices: [
          {
            textKey: 'dialogue.korr.choice.trial_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_ashclaw_blood_trial', amount: 1 }],
            effects: {
              startQuestId: 'quest_ashclaw_blood_trial',
              discoverLoreId: 'lore_faction_ashclaw_vanguard',
            },
          },
          {
            textKey: 'dialogue.korr.choice.gruum_salute',
            nextNodeId: 'gruum_salute',
            gates: [{ type: 'race', targetId: 'gruum', amount: 1 }],
            effects: { discoverLoreId: 'lore_race_gruum', addRep: { factionId: 'ashclaw_vanguard', amount: 50 } },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.korr.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      gruum_salute: {
        textKey: 'dialogue.korr.gruum_salute',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_mira',
    speakerNpcId: 'npc_syndic_mira',
    nodes: {
      root: {
        textKey: 'dialogue.mira.root',
        choices: [
          {
            textKey: 'dialogue.mira.choice.deliver_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_ledger_caravan_delivery', amount: 1 }],
            effects: {
              startQuestId: 'quest_ledger_caravan_delivery',
              discoverLoreId: 'lore_faction_golden_ledger',
            },
          },
          {
            textKey: 'dialogue.mira.choice.trade_lore',
            nextNodeId: 'trade_lore',
            effects: { discoverLoreId: 'lore_region_hearthmeadow' },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.mira.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      trade_lore: {
        textKey: 'dialogue.mira.trade_lore',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_neris',
    speakerNpcId: 'npc_tidecaller_neris',
    nodes: {
      root: {
        textKey: 'dialogue.neris.root',
        choices: [
          {
            textKey: 'dialogue.neris.choice.shoal_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_nereid_reef_survey', amount: 1 }],
            effects: {
              startQuestId: 'quest_nereid_reef_survey',
              discoverLoreId: 'lore_faction_tidebound_concord',
            },
          },
          {
            textKey: 'dialogue.neris.choice.sea_pantheon',
            nextNodeId: 'sea_lore',
            effects: { discoverLoreId: 'lore_pantheon_tempest' },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.neris.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      sea_lore: {
        textKey: 'dialogue.neris.sea_lore',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_vex',
    speakerNpcId: 'npc_arch_artificer_vex',
    nodes: {
      root: {
        textKey: 'dialogue.vex.root',
        choices: [
          {
            textKey: 'dialogue.vex.choice.puzzle_quest',
            nextNodeId: 'puzzle_node',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_cogspire_cipher', amount: 1 }],
            effects: {
              startQuestId: 'quest_cogspire_cipher',
              discoverLoreId: 'lore_faction_clockwork_collegium',
            },
          },
          {
            textKey: 'dialogue.vex.choice.solve_cipher',
            nextNodeId: 'cipher_solved',
            gates: [{ type: 'lore_discovered', targetId: 'lore_threefold_loom', amount: 1 }],
            effects: {
              progressQuestObj: { questId: 'quest_cogspire_cipher', objectiveId: 'obj_solve_triad_cipher', amount: 1 },
              addRep: { factionId: 'clockwork_collegium', amount: 60 },
              discoverLoreId: 'lore_region_cogspire_enclave',
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      puzzle_node: {
        textKey: 'dialogue.vex.puzzle_node',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      cipher_solved: {
        textKey: 'dialogue.vex.cipher_solved',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_fenrik',
    speakerNpcId: 'npc_warden_fenrik',
    nodes: {
      root: {
        textKey: 'dialogue.fenrik.root',
        choices: [
          {
            textKey: 'dialogue.fenrik.choice.reclaim_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_fanghollow_reclamation', amount: 1 }],
            effects: {
              startQuestId: 'quest_fanghollow_reclamation',
              discoverLoreId: 'lore_faction_blightborn_swarm',
            },
          },
          {
            textKey: 'dialogue.fenrik.choice.declare_reclaimed',
            nextNodeId: 'reclaimed_done',
            gates: [{ type: 'quest_complete', targetId: 'quest_fanghollow_reclamation', amount: 1 }],
            effects: {
              setRegionState: { regionId: 'fanghollow', state: 'reclaimed' },
              discoverLoreId: 'lore_region_fanghollow',
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.fenrik.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      reclaimed_done: {
        textKey: 'dialogue.fenrik.reclaimed_done',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_ignis',
    speakerNpcId: 'npc_flamekeeper_ignis',
    nodes: {
      root: {
        textKey: 'dialogue.ignis.root',
        choices: [
          {
            textKey: 'dialogue.ignis.choice.story_quest',
            nextNodeId: 'quest_started',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_pyrepeak_ember_oath', amount: 1 }],
            effects: {
              startQuestId: 'quest_pyrepeak_ember_oath',
              discoverLoreId: 'lore_faction_obsidian_drakeflight',
            },
          },
          {
            textKey: 'dialogue.ignis.choice.drakoni_kin',
            nextNodeId: 'drakoni_kin',
            gates: [{ type: 'race', targetId: 'drakoni', amount: 1 }],
            effects: {
              discoverLoreId: 'lore_race_drakoni',
              addRep: { factionId: 'obsidian_drakeflight', amount: 80 },
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      quest_started: {
        textKey: 'dialogue.ignis.quest_started',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      drakoni_kin: {
        textKey: 'dialogue.ignis.drakoni_kin',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
  {
    id: 'dlg_seraphine',
    speakerNpcId: 'npc_archon_seraphine',
    nodes: {
      root: {
        textKey: 'dialogue.seraphine.root',
        choices: [
          {
            textKey: 'dialogue.seraphine.choice.pact_quest',
            nextNodeId: 'choice_node',
            gates: [{ type: 'not_quest_complete', targetId: 'quest_umbra_rift_accord', amount: 1 }],
            effects: {
              startQuestId: 'quest_umbra_rift_accord',
              discoverLoreId: 'lore_faction_crimson_pact',
            },
          },
          {
            textKey: 'dialogue.seraphine.choice.seal_rift',
            nextNodeId: 'rift_sealed',
            gates: [{ type: 'world_flag', targetId: 'umbra_choice_made', amount: 1, flagValue: false }],
            effects: {
              setWorldFlag: 'umbra_choice_made',
              setRegionState: { regionId: 'umbra_reach', state: 'reclaimed' },
              addRep: { factionId: 'valerian_crown', amount: 120 },
              progressQuestObj: { questId: 'quest_umbra_rift_accord', objectiveId: 'obj_choose_umbra_fate', amount: 1 },
              discoverLoreId: 'lore_region_umbra_reach',
            },
          },
          {
            textKey: 'dialogue.seraphine.choice.harness_rift',
            nextNodeId: 'rift_harnessed',
            gates: [{ type: 'world_flag', targetId: 'umbra_choice_made', amount: 1, flagValue: false }],
            effects: {
              setWorldFlag: 'umbra_choice_made',
              setRegionState: { regionId: 'umbra_reach', state: 'corrupted' },
              addRep: { factionId: 'crimson_pact', amount: 180 },
              progressQuestObj: { questId: 'quest_umbra_rift_accord', objectiveId: 'obj_choose_umbra_fate', amount: 1 },
              discoverLoreId: 'lore_pantheon_twilight',
            },
          },
          { textKey: 'dialogue.common.leave' },
        ],
      },
      choice_node: {
        textKey: 'dialogue.seraphine.choice_node',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      rift_sealed: {
        textKey: 'dialogue.seraphine.rift_sealed',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
      rift_harnessed: {
        textKey: 'dialogue.seraphine.rift_harnessed',
        choices: [{ textKey: 'dialogue.common.back', nextNodeId: 'root' }, { textKey: 'dialogue.common.leave' }],
      },
    },
  },
];
