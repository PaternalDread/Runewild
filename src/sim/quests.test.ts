import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';

describe('M7: Anchor NPCs, Branching Dialogue & 3 Playable Quests', () => {
  it('ships 2 Anchor NPCs bound to Oakhaven Reach and Ironcrag Foothills with shop stock parity', () => {
    const bren = contentRegistry.npcs.get('npc_quartermaster_bren');
    const torin = contentRegistry.npcs.get('npc_elder_torin');
    expect(bren).toBeDefined();
    expect(torin).toBeDefined();
    expect(bren!.regionId).toBe('oakhaven_reach');
    expect(torin!.regionId).toBe('ironcrag_foothills');

    const oakhaven = contentRegistry.regions.get('oakhaven_reach');
    const ironcrag = contentRegistry.regions.get('ironcrag_foothills');
    expect(oakhaven?.npcIds).toContain('npc_quartermaster_bren');
    expect(ironcrag?.npcIds).toContain('npc_elder_torin');

    const shop = contentRegistry.shops.get('shop_oakhaven_outfitter');
    expect(shop).toBeDefined();
    const shopIds = new Set(shop!.baseStock.map((e) => e.itemId));
    for (const id of bren!.shopBaseStockIds) {
      expect(shopIds.has(id)).toBe(true);
    }
  });

  it('enforces branching dialogue gates (race, class, skill, world_flag one-time guard, quest_complete)', () => {
    let state = createInitialSaveState({
      seed: 707,
      raceId: 'valeri',
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const goldBefore = state.characters[state.activeCharacterId].carriedGold;

    // Open Quartermaster Bren dialogue as Valeri Mage
    let res = dispatchIntent(state, { type: 'START_DIALOGUE', npcId: 'npc_quartermaster_bren' });
    state = res.state;
    expect(state.activeDialogue?.npcId).toBe('npc_quartermaster_bren');
    expect(state.activeDialogue?.nodeId).toBe('root');

    // Choice 1: Valeri-only Royal Seal stipend (+20g, +25 rep with Valeri +10% bonus = +28 rep, sets flag)
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 1 });
    state = res.state;
    const ch = state.characters[state.activeCharacterId];
    expect(ch.carriedGold).toBe(goldBefore + 20);
    expect(ch.factionReputation.valerian_crown).toBe(28); // 25 * 1.1 = 27.5 -> 28
    expect(ch.factionTokens.valerian_crown).toBe(5);
    expect(state.world.storyFlags.bren_valeri_seal_claimed).toBe(true);
    expect(state.activeDialogue?.nodeId).toBe('valeri_stipend');

    // Back to root and try claiming Valeri Seal a second time -> blocked by world_flag === false gate
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 0 });
    state = res.state;
    expect(state.activeDialogue?.nodeId).toBe('root');
    const goldAfterFirstClaim = state.characters[state.activeCharacterId].carriedGold;
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 1 });
    state = res.state;
    expect(state.characters[state.activeCharacterId].carriedGold).toBe(goldAfterFirstClaim);

    // Choice 2: Mage-gated counsel succeeds
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 2 });
    state = res.state;
    expect(state.activeDialogue?.nodeId).toBe('mage_counsel');

    // Back to root; Choice 3: Smithing >= 3 fails at Lv 1
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 0 });
    state = res.state;
    res = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 3 });
    state = res.state;
    expect(state.activeDialogue?.nodeId).toBe('root');

    // Close dialogue cleanly
    res = dispatchIntent(state, { type: 'CLOSE_DIALOGUE' });
    state = res.state;
    expect(state.activeDialogue).toBeNull();
  });

  it('completes Quest 1 (Oakhaven Provisioning) via dialogue start, gathering & crafting, and sets story flag', () => {
    let state = createInitialSaveState({
      seed: 1001,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    // Build Forge & Smelter T1 and seed fuel + Lv 3 smithing for Copper Blade
    state.account.workshopStations.station_smelter = 1;
    state.account.workshopStations.station_forge = 1;
    state.characters[state.activeCharacterId].skills.smithing.level = 3;
    addItemToInventory(state.characters[state.activeCharacterId].inventory, 'item_charcoal', 4, contentRegistry);

    // Accept Quest 1 through Bren's dialogue choice 0
    state = dispatchIntent(state, { type: 'START_DIALOGUE', npcId: 'npc_quartermaster_bren' }).state;
    state = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 0 }).state;
    expect(state.characters[state.activeCharacterId].activeQuests.quest_oakhaven_provisioning).toBeDefined();

    // Gather 4+ birch logs via woodcutting ticks
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    state = advanceState(state, 400).state;

    // Mine 4+ copper ore
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_copper',
    }).state;
    state = advanceState(state, 400).state;

    // Smelt copper ingots then forge copper blade
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    }).state;
    state = advanceState(state, 200).state;

    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_blade',
    }).state;
    state = advanceState(state, 200).state;

    const prog = state.characters[state.activeCharacterId].activeQuests.quest_oakhaven_provisioning;
    expect(prog.obj_gather_birch).toBeGreaterThanOrEqual(4);
    expect(prog.obj_gather_copper).toBeGreaterThanOrEqual(4);
    expect(prog.obj_craft_copper_blade).toBeGreaterThanOrEqual(1);

    const goldBefore = state.characters[state.activeCharacterId].carriedGold;
    const compRes = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: 'quest_oakhaven_provisioning',
    });
    state = compRes.state;
    const ch = state.characters[state.activeCharacterId];
    expect(ch.completedQuestIds).toContain('quest_oakhaven_provisioning');
    expect(ch.activeQuests.quest_oakhaven_provisioning).toBeUndefined();
    expect(ch.carriedGold).toBe(goldBefore + 45);
    expect(state.world.storyFlags.oakhaven_provisioned).toBe(true);
    expect(compRes.events.some((e) => e.type === 'QUEST_COMPLETED')).toBe(true);

    // Double claim must fail
    const doubleRes = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: 'quest_oakhaven_provisioning',
    });
    expect(doubleRes.state.characters[doubleRes.state.activeCharacterId].carriedGold).toBe(ch.carriedGold);
  });

  it('completes Quest 2 (Ironcrag Cull) then unlocks and completes Quest 3 (Sunken Smeltery) with Lore discovery', () => {
    let state = createInitialSaveState({
      seed: 2026,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;

    // Quest 3 is locked before Quest 2 completion
    const prereqBlocked = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_sunken_smeltery',
    });
    expect(prereqBlocked.state.characters[charId].activeQuests.quest_sunken_smeltery).toBeUndefined();

    // Buff hero stats and equip a starter blade for crisp combat wins (auto-cast defaults to manual in v0.8.0)
    state.characters[charId].skills.attack.level = 30;
    state.characters[charId].skills.strength.level = 30;
    state.characters[charId].skills.defense.level = 30;
    state.characters[charId].skills.constitution.level = 30;
    state.characters[charId].maxHp = 245;
    state.characters[charId].hp = 245;
    state.characters[charId].equipment.main_hand = {
      instanceId: 'q2_blade',
      itemId: 'item_copper_blade',
      tier: 'uncommon',
      quantity: 1,
      durability: 100,
      maxDurability: 100,
    };

    // Accept Quest 2
    state = dispatchIntent(state, { type: 'ACCEPT_QUEST', questId: 'quest_ironcrag_cull' }).state;
    expect(state.characters[charId].activeQuests.quest_ironcrag_cull).toBeDefined();

    // Kill 3+ Briar Bowmen
    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'ironcrag_foothills',
      enemyId: 'enemy_briar_bowman',
    }).state;
    state = advanceState(state, 1000).state;

    // Kill 2+ Ironcrag Marauders
    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'ironcrag_foothills',
      enemyId: 'enemy_ironcrag_marauder',
    }).state;
    state = advanceState(state, 1200).state;
    state = dispatchIntent(state, { type: 'FLEE_COMBAT' }).state;

    // Claim Quest 2
    state = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: 'quest_ironcrag_cull',
    }).state;
    expect(state.characters[charId].completedQuestIds).toContain('quest_ironcrag_cull');

    // Now accept Quest 3 via Torin's dialogue
    state = dispatchIntent(state, { type: 'START_DIALOGUE', npcId: 'npc_elder_torin' }).state;
    state = dispatchIntent(state, { type: 'SELECT_DIALOGUE_CHOICE', choiceIndex: 1 }).state;
    state = dispatchIntent(state, { type: 'CLOSE_DIALOGUE' }).state;
    expect(state.characters[charId].activeQuests.quest_sunken_smeltery).toBeDefined();

    // Craft 2x Hearth Rations
    state.account.workshopStations.station_hearth = 1;
    addItemToInventory(state.characters[charId].inventory, 'item_raw_venison', 4, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_birch_log', 4, contentRegistry);
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_hearth_ration',
    }).state;
    state = advanceState(state, 200).state;
    state = dispatchIntent(state, { type: 'STOP_ACTIVE_TASK' }).state;

    // Equip steel weapon, tower shield, and iron armor for Sunken Smeltery boss fight
    state.characters[charId].skills.attack.level = 35;
    state.characters[charId].skills.strength.level = 35;
    state.characters[charId].skills.defense.level = 35;
    state.characters[charId].skills.constitution.level = 35;
    state.characters[charId].maxHp = 320;
    state.characters[charId].hp = 320;
    const gearIds = [
      'item_steel_longsword',
      'item_oak_tower_shield',
      'item_iron_cuirass',
      'item_iron_boots',
      'item_copper_helm',
      'item_copper_ring',
      'item_valerian_amulet',
    ];
    for (const gid of gearIds) {
      addItemToInventory(state.characters[charId].inventory, gid, 1, contentRegistry);
      const inst = state.characters[charId].inventory.find((i) => i.itemId === gid)!;
      state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: inst.instanceId }).state;
    }
    addItemToInventory(state.characters[charId].inventory, 'item_hearth_ration', 12, contentRegistry);

    // Clear Sunken Smeltery branching dungeon (slaying boss_slagheart_forgemaster)
    state = dispatchIntent(state, {
      type: 'START_DUNGEON',
      dungeonId: 'dungeon_sunken_smeltery',
    }).state;
    for (let step = 0; step < 30; step++) {
      state = advanceState(state, 60).state;
      const run = state.characters[charId].combatState?.dungeonRun;
      if (run?.awaitingBranchChoice) {
        const nextEdge = contentRegistry.dungeons
          .get('dungeon_sunken_smeltery')!
          .edges.find((e) => e.fromRoomId === run.currentRoomId);
        if (nextEdge) {
          state = dispatchIntent(state, {
            type: 'CHOOSE_DUNGEON_ROOM',
            roomId: nextEdge.toRoomId,
          }).state;
        }
      }
      if (state.characters[charId].activeTask.kind !== 'dungeon') break;
    }

    const q3Prog = state.characters[charId].activeQuests.quest_sunken_smeltery;
    expect(q3Prog.obj_cook_rations).toBeGreaterThanOrEqual(2);
    expect(q3Prog.obj_kill_slagheart).toBe(1);
    expect(q3Prog.obj_clear_smeltery).toBe(1);

    // Complete Quest 3 & verify Lore + Story Flag + Uncommon Steel Longsword
    state = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: 'quest_sunken_smeltery',
    }).state;
    expect(state.characters[charId].completedQuestIds).toContain('quest_sunken_smeltery');
    expect(state.world.storyFlags.sunken_smeltery_cleared).toBe(true);
    expect(state.account.discoveredLoreIds).toContain('lore_the_runewild');
    expect(
      state.characters[charId].inventory.some(
        (i) => i.itemId === 'item_steel_longsword' && i.tier === 'uncommon'
      )
    ).toBe(true);
  });
});
