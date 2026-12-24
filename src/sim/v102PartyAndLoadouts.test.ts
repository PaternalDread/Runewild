import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import manifestLock from '../content/id-manifest.lock.json';
import { APP_VERSION } from '../components/UpdatesPanel';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import { getItemEquipDomain, isMidRunGearSwapLocked } from './inventory';
import { BASE_INVENTORY_SLOTS } from './inventoryRules';
import { migrateSaveState, migrate_v1_0_x_to_v1_0_2 } from './migrations';
import { OFFLINE_MAX_TICKS } from './offlineSummary';
import {
  computeCraftingPartyAura,
  computeGatheringPartyAura,
  getActiveCombatPartyFollowerIds,
} from './party';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { V100_VERSION } from './v100Formulas';

describe('Runewild v1.0.2 — Leader-Follow Assist Engine, Unified Loadouts/equipDomain & Lossless Migration', () => {
  it('1. enforces 1.0.2 version parity and lossless 1.0.0 / 1.0.1 -> 1.0.2 migration backfilling equipDomain, party states, presets, and loadoutConfig', () => {
    expect(packageJson.version).toBe('1.4.1');
    expect(APP_VERSION).toBe('1.4.1');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.1');
    expect(V100_VERSION).toBe('1.4.1');
    expect(manifestLock.contentVersion).toBe('1.4.1');

    // Simulate a frozen v1.0.1 save missing v1.0.2 fields (equipDomain, party member state/standby, partyPresets, loadoutConfig)
    let fixture = createInitialSaveState({ seed: 104001, skipFirstRunModal: true });
    const charId = fixture.activeCharacterId;
    fixture = dispatchIntent(
      fixture,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_steel_longsword', tier: 'rare', quantity: 1 },
      contentRegistry
    ).state;
    fixture = dispatchIntent(
      fixture,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_pathfinder_t1_helm', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    fixture = dispatchIntent(
      fixture,
      { type: 'CREATE_CHARACTER', name: 'AltMig', raceId: 'sylvani', classId: 'ranger' },
      contentRegistry
    ).state;
    const altId = fixture.activeCharacterId;
    fixture = dispatchIntent(
      fixture,
      { type: 'SWITCH_CHARACTER', characterId: charId },
      contentRegistry
    ).state;
    fixture = dispatchIntent(
      fixture,
      { type: 'FORM_PARTY', mode: 'gathering', memberIds: [altId] },
      contentRegistry
    ).state;

    const raw = JSON.parse(JSON.stringify(fixture)) as Record<string, any>;
    raw.contentVersion = '1.0.1';
    delete raw.account.partyPresets;
    delete raw.characters[charId].loadoutConfig;
    delete raw.characters[altId].loadoutConfig;
    for (const inst of raw.characters[charId].inventory) {
      delete inst.equipDomain;
    }
    if (raw.account.partyState) {
      delete raw.account.partyState.lootPolicy;
      delete raw.account.partyState.autoFollowLeader;
      for (const m of raw.account.partyState.members) {
        delete m.state;
        delete m.standby;
      }
    }

    const migrated = migrate_v1_0_x_to_v1_0_2(raw, contentRegistry);
    expect(migrated.contentVersion).toBe('1.4.1');
    expect(Array.isArray(migrated.account.partyPresets)).toBe(true);
    expect(migrated.characters[charId].loadoutConfig?.activeDomain).toBe('combat');
    expect(migrated.characters[altId].loadoutConfig?.activeDomain).toBe('combat');

    const sword = migrated.characters[charId].inventory.find(
      (i) => i.itemId === 'item_steel_longsword'
    );
    const pfHelm = migrated.characters[charId].inventory.find(
      (i) => i.itemId === 'item_pathfinder_t1_helm'
    );
    expect(sword?.equipDomain).toBe('combat');
    expect(pfHelm?.equipDomain).toBe('lifeskill');

    const pLeader = migrated.account.partyState?.members.find((m) => m.characterId === charId);
    const pAlt = migrated.account.partyState?.members.find((m) => m.characterId === altId);
    expect(pLeader?.state).toBe('LEADING');
    expect(pAlt?.state).toBe('ASSISTING');
    expect(migrated.account.partyState?.lootPolicy).toBe('leader_bag');
    expect(migrated.account.partyState?.autoFollowLeader).toBe(true);

    // Also via full migrateSaveState entrypoint for a 1.0.0 save
    raw.contentVersion = '1.0.0';
    const res = migrateSaveState(raw, contentRegistry);
    expect(res.ok).toBe(true);
    expect(res.state?.contentVersion).toBe('1.4.1');
  });

  it('2. drives Leader-Follow Assist across all 6 modes and all 5 explicit member states (LEADING, ASSISTING, IN_COMBAT, PAUSED_IN_PARTY, STANDBY) with leader transfer, standby, settings, and presets', () => {
    let state = createInitialSaveState({
      seed: 104002,
      characterName: 'Vanguard',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const leadId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Acolyte', raceId: 'valeri', classId: 'cleric' },
      contentRegistry
    ).state;
    const alt1 = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;

    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Artisan', raceId: 'dweorg', classId: 'ranger' },
      contentRegistry
    ).state;
    const alt2 = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;

    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leadId },
      contentRegistry
    ).state;

    // A. Form combat party: leader = LEADING, followers = PAUSED_IN_PARTY
    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'combat', memberIds: [alt1, alt2] },
      contentRegistry
    ).state;
    expect(state.account.partyState?.members.find((m) => m.characterId === leadId)?.state).toBe(
      'LEADING'
    );
    expect(state.account.partyState?.members.find((m) => m.characterId === alt1)?.state).toBe(
      'PAUSED_IN_PARTY'
    );
    expect(state.account.partyState?.members.find((m) => m.characterId === alt2)?.state).toBe(
      'PAUSED_IN_PARTY'
    );

    // B. Toggle alt2 to STANDBY -> alt2 restores its paused task and shows STANDBY
    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_MEMBER_STANDBY', characterId: alt2, standby: true },
      contentRegistry
    ).state;
    expect(state.account.partyState?.members.find((m) => m.characterId === alt2)?.state).toBe(
      'STANDBY'
    );
    expect(state.characters[alt2].partyPaused).toBe(false);
    expect(state.characters[alt2].activeTask.targetId).toBe('act_mine_copper');
    expect(getActiveCombatPartyFollowerIds(state, leadId)).toEqual([alt1]);

    // C. Leader starts normal START_COMBAT -> active follower alt1 auto-follows into IN_COMBAT, STANDBY alt2 stays out
    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', regionId: 'oakhaven_reach', enemyId: 'enemy_forest_boar' },
      contentRegistry
    ).state;
    expect(state.characters[leadId].combatState?.partyMembers?.map((p) => p.characterId)).toEqual([
      alt1,
    ]);
    expect(state.account.partyState?.members.find((m) => m.characterId === alt1)?.state).toBe(
      'IN_COMBAT'
    );
    expect(state.account.partyState?.members.find((m) => m.characterId === alt2)?.state).toBe(
      'STANDBY'
    );

    // Fleeing combat preserves persistent party while releasing combat instance
    state = dispatchIntent(state, { type: 'FLEE_COMBAT' }, contentRegistry).state;
    expect(state.account.partyState?.active).toBe(true);

    // D. Un-standby alt2, save Party Preset, update settings, transfer leader to alt1
    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_MEMBER_STANDBY', characterId: alt2, standby: false },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      {
        type: 'UPDATE_PARTY_SETTINGS',
        patch: {
          lootPolicy: 'shared_bank',
          autoFollowLeader: true,
          requireReadyCheck: true,
        },
      },
      contentRegistry
    ).state;
    expect(state.account.partyState?.lootPolicy).toBe('shared_bank');
    expect(state.account.partyState?.requireReadyCheck).toBe(true);

    state = dispatchIntent(
      state,
      { type: 'SAVE_PARTY_PRESET', name: 'Core Trio' },
      contentRegistry
    ).state;
    expect(state.account.partyPresets?.length).toBe(1);
    const presetId = state.account.partyPresets![0].id;

    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_LEADER', leaderId: alt1 },
      contentRegistry
    ).state;
    expect(state.account.partyState?.leaderId).toBe(alt1);
    expect(state.characters[alt1].partyPaused).toBe(false);
    expect(state.characters[leadId].partyPaused).toBe(true);
    expect(state.account.partyState?.members.find((m) => m.characterId === alt1)?.state).toBe(
      'LEADING'
    );

    // E. Switch modes across dungeon / raid / infinite / gathering / crafting
    for (const mode of ['dungeon', 'raid', 'infinite', 'gathering', 'crafting'] as const) {
      state = dispatchIntent(state, { type: 'SET_PARTY_MODE', mode }, contentRegistry).state;
      expect(state.account.partyState?.mode).toBe(mode);
    }
    // In crafting mode, nobody is paused and non-leaders are ASSISTING
    expect(state.characters[leadId].partyPaused).toBe(false);
    expect(state.characters[alt2].partyPaused).toBe(false);
    expect(state.account.partyState?.members.find((m) => m.characterId === leadId)?.state).toBe(
      'ASSISTING'
    );

    // F. Disband, apply saved preset, and delete preset
    state = dispatchIntent(state, { type: 'DISBAND_PARTY' }, contentRegistry).state;
    expect(state.account.partyState).toBeNull();
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leadId },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'APPLY_PARTY_PRESET', presetId },
      contentRegistry
    ).state;
    expect(state.account.partyState?.active).toBe(true);
    expect(state.account.partyState?.members.length).toBe(3);

    state = dispatchIntent(
      state,
      { type: 'DELETE_PARTY_PRESET', presetId },
      contentRegistry
    ).state;
    expect(state.account.partyPresets?.length).toBe(0);
  });

  it('3. applies Crafting & Gathering Assist Auras cleanly without double-spending inputs, without pausing alts, and keeps 48h offline < 500ms', () => {
    let state = createInitialSaveState({
      seed: 104003,
      characterName: 'MasterSmith',
      skipFirstRunModal: true,
    });
    const leadId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'HelperOne', raceId: 'dweorg', classId: 'warrior' },
      contentRegistry
    ).state;
    const alt1 = state.activeCharacterId;
    state.characters[alt1].skills.smithing.level = 100;
    state.characters[alt1].skills.mining.level = 100;

    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leadId },
      contentRegistry
    ).state;

    // Give leader exact birch logs to test zero double-spend in Crafting Assist mode
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_birch_log', tier: 'common', quantity: 20 },
      contentRegistry
    ).state;

    // Verify Crafting Party Assist Aura
    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'crafting', memberIds: [alt1] },
      contentRegistry
    ).state;
    expect(state.characters[alt1].partyPaused).toBe(false);
    const craftAura = computeCraftingPartyAura(state, leadId, 'smithing');
    expect(craftAura.assistingMembers).toBe(1);
    expect(craftAura.speedPct).toBeGreaterThan(0);
    expect(craftAura.qsBonus).toBeGreaterThan(0);
    expect(craftAura.failReductionPct).toBeGreaterThan(0);
    expect(craftAura.extraOutputChancePct).toBeGreaterThan(0);

    // Non-leader gets zero assist aura (never double-counts)
    expect(computeCraftingPartyAura(state, alt1, 'smithing').assistingMembers).toBe(0);

    // Start Lv1 charcoal recipe via START_CRAFTING_RECIPE and verify logs consumed strictly once per craft
    state.account.workshopStations['station_smelter'] = 1;
    const recipe = contentRegistry.recipes.get('recipe_charcoal_from_birch')!;
    const logsPerCraft = recipe.inputs.find((i) => i.itemId === 'item_birch_log')!.quantity;
    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: recipe.id },
      contentRegistry
    ).state;
    const afterCraft = advanceState(state, 100, contentRegistry, { isOffline: false }).state;
    const cycles = afterCraft.characters[leadId].activeTask.cyclesCompleted;
    expect(cycles).toBeGreaterThanOrEqual(1);
    const inProgressStarted = afterCraft.characters[leadId].activeTask.kind === 'craft' ? 1 : 0;
    const logsLeft =
      afterCraft.characters[leadId].inventory.find((i) => i.itemId === 'item_birch_log')
        ?.quantity ?? 0;
    // Inputs are reserved once per started cycle (completed + 1 in-progress), NEVER double-spent by assisting party members
    expect(logsLeft).toBe(20 - (cycles + inProgressStarted) * logsPerCraft);

    // Switch to Gathering mode and verify level-scaled Gathering Assist Aura + 48h offline < 500ms
    let gatherState = dispatchIntent(
      state,
      { type: 'SET_PARTY_MODE', mode: 'gathering' },
      contentRegistry
    ).state;
    const gAura = computeGatheringPartyAura(gatherState, leadId, 'mining');
    expect(gAura.assistingMembers).toBe(1);
    expect(gAura.speedPct).toBeGreaterThan(3); // Lv100 scales above base 3%
    expect(computeGatheringPartyAura(gatherState, alt1, 'mining').assistingMembers).toBe(0);

    gatherState = dispatchIntent(
      gatherState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;
    const t0 = performance.now();
    const offline = advanceState(gatherState, OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(offline.state.totalTicks).toBe(gatherState.totalTicks + OFFLINE_MAX_TICKS);
  });

  it('4. enforces canonical equipDomain separation, alt-equipment isolation, Abyssal swap lock, affix-preserving spillover, concise summary, and atomic Repair All', () => {
    let state = createInitialSaveState({
      seed: 104004,
      characterName: 'Quartermaster',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const mainId = state.activeCharacterId;

    // Create an alt and equip a high-tier weapon on the alt -> main's Auto-Equip must NEVER steal it!
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'AltOwner', raceId: 'valeri', classId: 'warrior' },
      contentRegistry
    ).state;
    const altId = state.activeCharacterId;
    state.characters[altId].skills.attack.level = 100;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_steel_longsword', tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const altSwordId = state.characters[altId].inventory.find(
      (i) => i.itemId === 'item_steel_longsword'
    )!.instanceId;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: altSwordId },
      contentRegistry
    ).state;
    expect(state.characters[altId].equipment.main_hand?.instanceId).toBe(altSwordId);

    // Switch back to main and spawn combat gear + lifeskill gear + tool
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: mainId },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_steel_longsword', tier: 'rare', quantity: 1 },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_pathfinder_t1_helm', tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_copper_pickaxe', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;

    // Verify canonical equipDomain tags
    expect(getItemEquipDomain(contentRegistry.items.get('item_steel_longsword')!)).toBe('combat');
    expect(getItemEquipDomain(contentRegistry.items.get('item_pathfinder_t1_helm')!)).toBe(
      'lifeskill'
    );

    // A. Combat Loadout equips ONLY combat gear (NOT Pathfinder lifeskill helm, NOT AltOwner's artifact sword)
    const combatRes = dispatchIntent(
      state,
      { type: 'AUTO_EQUIP_LOADOUT', loadout: 'combat' },
      contentRegistry
    );
    state = combatRes.state;
    expect(state.characters[mainId].equipment.main_hand?.itemId).toBe('item_steel_longsword');
    expect(state.characters[mainId].equipment.main_hand?.tier).toBe('rare');
    expect(state.characters[mainId].equipment.chest?.itemId).toBe('item_iron_cuirass');
    expect(state.characters[mainId].equipment.head).toBeUndefined(); // Lifeskill helm NOT mixed into Combat Loadout!
    expect(state.characters[altId].equipment.main_hand?.instanceId).toBe(altSwordId); // Alt untouched!
    expect(state.characters[mainId].loadoutConfig?.activeDomain).toBe('combat');
    const combatLoadoutEvent = combatRes.events.find((e) => e.type === 'LOADOUT_EQUIPPED');
    expect(combatLoadoutEvent?.type === 'LOADOUT_EQUIPPED' && combatLoadoutEvent.summary).toContain(
      'Combat Loadout'
    );

    // B. Lifeskill Loadout equips Pathfinder helm + copper pickaxe into Tool Belt
    const lsRes = dispatchIntent(
      state,
      { type: 'AUTO_EQUIP_LOADOUT', loadout: 'lifeskill' },
      contentRegistry
    );
    state = lsRes.state;
    expect(state.characters[mainId].equipment.head?.itemId).toBe('item_pathfinder_t1_helm');
    expect(state.characters[mainId].toolBelt.pickaxe?.itemId).toBe('item_copper_pickaxe');
    expect(state.characters[mainId].loadoutConfig?.activeDomain).toBe('lifeskill');

    // C. Affix-preserving spillover when bag is full during swap (Combat chest preserved in combatEquipment during Lifeskill!)
    expect(state.characters[mainId].equipment.chest).toBeUndefined(); // Strict Lifeskill isolation!
    state = dispatchIntent(
      state,
      { type: 'SET_ACTIVE_LOADOUT', domain: 'combat' },
      contentRegistry
    ).state;
    const equippedChest = state.characters[mainId].equipment.chest!;
    equippedChest.affixes = [{ id: 'aff_might', stat: 'might', value: 12 }];
    equippedChest.upgradeLevel = 3;
    while (state.characters[mainId].inventory.length < BASE_INVENTORY_SLOTS) {
      state.characters[mainId].inventory.push({
        instanceId: `filler_${state.characters[mainId].inventory.length}`,
        itemId: 'item_steel_longsword',
        tier: 'common',
        quantity: 1,
      });
    }
    state.sharedBank.items.push({
      instanceId: 'bank_trans_cuirass',
      itemId: 'item_iron_cuirass',
      tier: 'transcendent',
      quantity: 1,
      equipDomain: 'combat',
    });
    const spillRes = dispatchIntent(
      state,
      { type: 'AUTO_EQUIP_LOADOUT', loadout: 'combat' },
      contentRegistry
    );
    state = spillRes.state;
    expect(state.characters[mainId].equipment.chest?.instanceId).toBe('bank_trans_cuirass');
    const spilledOldChest =
      state.sharedBank.items.find((i) => i.itemId === 'item_iron_cuirass' && i.tier === 'epic') ??
      state.overflowStash.find((i) => i.itemId === 'item_iron_cuirass' && i.tier === 'epic');
    expect(spilledOldChest).toBeDefined();
    expect(spilledOldChest?.affixes?.[0]?.value).toBe(12);
    expect(spilledOldChest?.upgradeLevel).toBe(3);

    // D. Abyssal mid-run swap lock blocks Auto-Equip Loadout cleanly
    state.characters[mainId].activeTask = {
      kind: 'dungeon',
      targetId: 'dng_oakhaven_depths',
      progressTicks: 0,
      durationTicks: 100,
      cyclesCompleted: 0,
    };
    state.characters[mainId].combatState = {
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
      enemyHp: 100,
      enemyMaxHp: 100,
      enemyShield: 0,
      enemyAttackProgressTicks: 0,
      enemyAbilityCooldowns: {},
      enemyStatuses: [],
      activeBossPhaseIndex: 0,
      playerAttackProgressTicks: 0,
      playerShield: 0,
      playerStatuses: [],
      abilityCooldowns: {},
      resourceTickProgress: 0,
      autoAttackEnabled: true,
      queuedAbilityId: null,
      kills: 0,
      deaths: 0,
      dungeonRun: {
        dungeonId: 'dng_oakhaven_depths',
        difficulty: 'abyssal',
        currentRoomId: 'room_1',
        visitedRoomIds: ['room_1'],
        clearedRoomIds: [],
        enemyQueue: ['enemy_forest_boar'],
        awaitingBranchChoice: false,
        completed: false,
      },
      summaryLog: [],
    };
    expect(isMidRunGearSwapLocked(state.characters[mainId])).toBe(true);
    const blockedRes = dispatchIntent(
      state,
      { type: 'AUTO_EQUIP_LOADOUT', loadout: 'all' },
      contentRegistry
    );
    expect(blockedRes.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // E. Atomic Repair All splits payment cleanly across Carried Gold + Bank Vault
    state.characters[mainId].equipment.chest!.maxDurability = 100;
    state.characters[mainId].equipment.chest!.durability = 20;
    state.characters[mainId].carriedGold = 5;
    state.account.currencies.gold = 50_000;
    const repRes = dispatchIntent(state, { type: 'REPAIR_ALL_GEAR' }, contentRegistry);
    state = repRes.state;
    expect(state.characters[mainId].equipment.chest!.durability).toBe(100);
    const repEvent = repRes.events.find((e) => e.type === 'REPAIR_ALL_COMPLETED');
    expect(repEvent?.type === 'REPAIR_ALL_COMPLETED' && repEvent.repairedCount).toBeGreaterThanOrEqual(1);
    expect(repEvent?.type === 'REPAIR_ALL_COMPLETED' && repEvent.totalCost).toBeGreaterThan(0);
    expect(repEvent?.type === 'REPAIR_ALL_COMPLETED' && repEvent.paidFromBank).toBeGreaterThan(0);
  });
});
