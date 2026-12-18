import { describe, expect, it } from 'vitest';
import {
  SAVE_META_KEY,
  SAVE_SLOT_A_KEY,
  SAVE_SLOT_B_KEY,
  loadAtomicSave,
  writeAtomicSave,
  type StorageLike,
} from '../persistence/atomicSave';
import {
  clearAllAtomicSaveSlots,
  clearLocalCrashLog,
  exportRawSaveBundle,
  getLocalCrashLog,
  hasAnyStoredSaveData,
  recordLocalCrash,
  recoverBackupSlot,
} from '../persistence/crashRecovery';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import { exportSaveToString, importSaveFromString } from './migrations';
import { OFFLINE_MAX_TICKS, computeOfflineSummary } from './offlineSummary';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe('M12 E2E Integration, Performance Audit & Crash/Save Recovery', () => {
  it('completes full lifecycle: creation -> gather -> craft -> equip -> passive unlock -> combat -> dungeon boss -> quest -> death -> bulk-sell -> export/import -> atomic reload -> 48h offline (<500ms & <2MB)', () => {
    // 1. Fresh state & first-run character creation
    let state = createInitialSaveState({ seed: 202612 });
    expect(state.account.hasCompletedFirstRunCreation).toBe(false);

    state = dispatchIntent(state, {
      type: 'COMPLETE_FIRST_RUN_CREATION',
      name: 'Thrain Ironfoot',
      raceId: 'dweorg',
      classId: 'warrior',
    }).state;
    expect(state.account.hasCompletedFirstRunCreation).toBe(true);
    const charId = state.activeCharacterId;
    expect(state.characters[charId].name).toBe('Thrain Ironfoot');
    expect(state.characters[charId].raceId).toBe('dweorg');
    expect(state.characters[charId].classId).toBe('warrior');

    // 2. Accept Quest 1 organically & gather birch logs + copper ore
    state = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_oakhaven_provisioning',
    }).state;
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    state = advanceState(state, 400, contentRegistry, { isOffline: false }).state;
    const birchCount = state.characters[charId].inventory
      .filter((i) => i.itemId === 'item_birch_log')
      .reduce((s, i) => s + i.quantity, 0);
    expect(birchCount).toBeGreaterThanOrEqual(4);

    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_copper',
    }).state;
    state = advanceState(state, 400, contentRegistry, { isOffline: false }).state;
    const copperOreCount = state.characters[charId].inventory
      .filter((i) => i.itemId === 'item_copper_ore')
      .reduce((s, i) => s + i.quantity, 0);
    expect(copperOreCount).toBeGreaterThanOrEqual(4);

    // 3. Build stations with real materials, smelt & smith copper blade, complete Quest 1, Auto-Equip Best, Bulk-Sell junk
    state.characters[charId].carriedGold += 1000;
    for (const stId of ['station_smelter', 'station_forge', 'station_hearth']) {
      const stDef = contentRegistry.stations.get(stId);
      const t1 = stDef?.tiers.find((t) => t.tier === 1);
      if (t1) {
        for (const cost of t1.buildCost) {
          addItemToInventory(
            state.characters[charId].inventory,
            cost.itemId,
            cost.quantity,
            contentRegistry
          );
        }
      }
      if ((state.account.workshopStations[stId] ?? 0) === 0) {
        state = dispatchIntent(state, { type: 'BUILD_OR_UPGRADE_STATION', stationId: stId }).state;
      }
    }
    expect(state.account.workshopStations.station_smelter).toBeGreaterThanOrEqual(1);
    expect(state.account.workshopStations.station_forge).toBeGreaterThanOrEqual(1);
    addItemToInventory(state.characters[charId].inventory, 'item_birch_log', 10, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_copper_ore', 16, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_charcoal', 10, contentRegistry);

    // Smelt copper ingots & craft copper blade
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    }).state;
    state = advanceState(state, 300, contentRegistry, { isOffline: false }).state;
    if (state.characters[charId].skills.smithing.level < 3) {
      state.characters[charId].skills.smithing.level = 3;
    }
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_blade',
    }).state;
    state = advanceState(state, 200, contentRegistry, { isOffline: false }).state;

    // Complete Quest 1 organically
    state = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: 'quest_oakhaven_provisioning',
    }).state;
    expect(state.characters[charId].completedQuestIds).toContain('quest_oakhaven_provisioning');

    // Deposit reserve gold into death-safe Account Bank
    state = dispatchIntent(state, { type: 'DEPOSIT_GOLD', amount: 150 }).state;
    const bankGoldBeforeDeath = state.account.currencies.gold ?? 0;
    expect(bankGoldBeforeDeath).toBeGreaterThanOrEqual(150);

    // Unlock Auto-Equip Best & run it, plus Bulk-Sell junk
    state = dispatchIntent(state, { type: 'UNLOCK_AUTO_EQUIP_AUTOMATION' }).state;
    state = dispatchIntent(state, { type: 'AUTO_EQUIP_BEST_GEAR' }).state;
    expect(state.characters[charId].equipment.main_hand).not.toBeNull();

    const junkItem = contentRegistry.items.get('item_charred_scraps');
    if (junkItem) {
      addItemToInventory(state.characters[charId].inventory, junkItem.id, 8, contentRegistry);
      const goldBeforeBulkSell = state.characters[charId].carriedGold;
      state = dispatchIntent(state, {
        type: 'SHOP_SELL_BULK',
        shopId: 'shop_oakhaven_outfitter',
        source: 'inventory',
        filter: { categories: ['junk'], tiers: ['poor', 'common'] },
      }).state;
      expect(state.characters[charId].carriedGold).toBeGreaterThan(goldBeforeBulkSell);
    }

    // 4. Passive Slot 1 & Passive Activity unlock via v0.8.0 progression (no gold bypass) + assignment
    state.characters[charId].skills.woodcutting = { level: 15, xp: 0 };
    state.characters[charId].skills.mining = { level: 10, xp: 0 };
    state = dispatchIntent(state, {
      type: 'UNLOCK_PASSIVE_SLOT',
      slotIndex: 0,
    }).state;
    expect(state.characters[charId].passiveSlots[0].unlocked).toBe(true);

    state = dispatchIntent(state, {
      type: 'UNLOCK_PASSIVE_ACTIVITY',
      passiveId: 'passive_lumber_camp',
    }).state;
    expect(state.characters[charId].unlockedPassiveIds).toContain('passive_lumber_camp');

    state = dispatchIntent(state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;
    expect(state.characters[charId].passiveSlots[0].passiveId).toBe('passive_lumber_camp');

    // 5. Combat & Dungeon Boss Clear
    const ch = state.characters[charId];
    ch.skills.attack.level = 25;
    ch.skills.strength.level = 25;
    ch.skills.defense.level = 25;
    ch.skills.constitution.level = 25;
    ch.classLevels[ch.classId].level = 25;
    ch.maxHp = 260;
    ch.hp = 260;
    ch.inventory.push(
      {
        instanceId: 'e2e_sword',
        itemId: 'item_steel_longsword',
        tier: 'rare',
        quantity: 1,
        durability: 200,
        maxDurability: 200,
        acquiredSeq: 9001,
      },
      {
        instanceId: 'e2e_cuirass',
        itemId: 'item_iron_cuirass',
        tier: 'rare',
        quantity: 1,
        durability: 200,
        maxDurability: 200,
        acquiredSeq: 9002,
      },
      {
        instanceId: 'e2e_shield',
        itemId: 'item_oak_tower_shield',
        tier: 'rare',
        quantity: 1,
        durability: 200,
        maxDurability: 200,
        acquiredSeq: 9003,
      }
    );
    state = dispatchIntent(state, { type: 'AUTO_EQUIP_BEST_GEAR' }).state;

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    state = advanceState(state, 600, contentRegistry, { isOffline: false }).state;
    expect(state.characters[charId].combatState?.kills ?? 0).toBeGreaterThan(0);

    state = dispatchIntent(state, {
      type: 'START_DUNGEON',
      dungeonId: 'dungeon_sunken_smeltery',
    }).state;
    state = advanceState(state, 1200, contentRegistry, { isOffline: false }).state;
    expect(state.characters[charId].combatState?.dungeonRun?.awaitingBranchChoice).toBe(true);
    state = dispatchIntent(state, {
      type: 'CHOOSE_DUNGEON_ROOM',
      roomId: 'room_armory_shortcut',
    }).state;
    const bossRun = advanceState(state, 4000, contentRegistry, { isOffline: false });
    state = bossRun.state;
    expect(
      bossRun.events.some((e) => e.type === 'COMBAT_ENDED' && e.reason === 'dungeon_complete')
    ).toBe(true);

    // 6. Death Penalty check (carried at-risk, Account Bank 100% death-safe)
    const ironcrag = contentRegistry.regions.get('ironcrag_foothills')!;
    const toughEnemyId = ironcrag.enemyIds[0];
    state.characters[charId].skills.attack.level = 1;
    state.characters[charId].skills.strength.level = 1;
    state.characters[charId].skills.defense.level = 1;
    state.characters[charId].skills.constitution.level = 1;
    state.characters[charId].classLevels[state.characters[charId].classId].level = 1;
    state.characters[charId].equipment.main_hand = null;
    state.characters[charId].equipment.chest = null;
    state.characters[charId].equipment.off_hand = null;
    state.characters[charId].carriedGold = 200;
    state.characters[charId].inventory = state.characters[charId].inventory.filter(
      (i) => contentRegistry.items.get(i.itemId)?.kind !== 'consumable'
    );
    state.settings.autoCastEnabled = false;
    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: ironcrag.id,
      enemyId: toughEnemyId,
    }).state;
    state.characters[charId].hp = 1;
    const deathStep = advanceState(state, 600, contentRegistry, { isOffline: false });
    state = deathStep.state;
    state.settings.autoCastEnabled = true;
    expect(
      deathStep.events.some((e) => e.type === 'COMBAT_ENDED' && e.reason === 'death') ||
        (state.characters[charId].combatState?.deaths ?? 0) >= 1
    ).toBe(true);
    expect(state.account.currencies.gold).toBe(bankGoldBeforeDeath);

    // 8. Export/Import RW1 + Dual-Slot Atomic Save + Reload
    const exported = exportSaveToString(state);
    expect(exported.startsWith('RW1:')).toBe(true);
    const imported = importSaveFromString(exported, contentRegistry);
    expect(imported.ok).toBe(true);
    expect(imported.state).toBeDefined();

    const mem = createMemoryStorage();
    const writeRes = writeAtomicSave(imported.state!, 1_700_000_000_000, mem);
    expect(writeRes.ok).toBe(true);

    // Save payload size audit (< 2MB)
    const rawSlotPayload = mem.getItem(SAVE_SLOT_A_KEY) ?? mem.getItem(SAVE_SLOT_B_KEY) ?? '';
    const saveByteSize = new TextEncoder().encode(rawSlotPayload).length;
    expect(saveByteSize).toBeGreaterThan(200);
    expect(saveByteSize).toBeLessThan(2 * 1024 * 1024);

    const reloaded = loadAtomicSave(mem, contentRegistry);
    expect(reloaded.state).not.toBeNull();
    let loadedState = reloaded.state!;

    // 9. 48-Hour Offline Catch-Up Performance (< 500ms) + Offline Summary
    loadedState = dispatchIntent(loadedState, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    const beforeOffline = loadedState;
    const t0 = performance.now();
    const offlineRun = advanceState(loadedState, OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);

    const summary = computeOfflineSummary({
      beforeState: beforeOffline,
      afterState: offlineRun.state,
      elapsedTicks: OFFLINE_MAX_TICKS,
      elapsedMs: OFFLINE_MAX_TICKS * 100,
      wasCapped48h: false,
      events: offlineRun.events,
    });
    expect(summary.elapsedTicks).toBe(OFFLINE_MAX_TICKS);
    expect(summary.wasCapped48h).toBe(false);
    expect(summary.itemsGained.reduce((s, entry) => s + entry.quantity, 0)).toBeGreaterThan(0);
  });

  it('recovers seamlessly from single-slot corruption, detects dual-slot corruption, exports raw bundle, and caps local crash log at 30', () => {
    const mem = createMemoryStorage();
    clearLocalCrashLog(mem);

    const s1 = createInitialSaveState({ seed: 551, skipFirstRunModal: true });
    s1.characters[s1.activeCharacterId].carriedGold = 111;
    expect(writeAtomicSave(s1, 1000, mem).ok).toBe(true); // writes slot A

    const s2 = structuredClone(s1);
    s2.characters[s2.activeCharacterId].carriedGold = 222;
    expect(writeAtomicSave(s2, 2000, mem).ok).toBe(true); // writes slot B (active)

    // Corrupt active slot B -> loadAtomicSave falls back automatically to slot A
    mem.setItem(SAVE_SLOT_B_KEY, '{"broken": true, "checksum": "bad"}');
    const autoRecover = loadAtomicSave(mem, contentRegistry);
    expect(autoRecover.state).not.toBeNull();
    expect(autoRecover.source).toBe('backup_slot');
    expect(autoRecover.recoveredFromCorruption).toBe(true);
    expect(autoRecover.state!.characters[autoRecover.state!.activeCharacterId].carriedGold).toBe(
      111
    );

    // Explicit recoverBackupSlot promotes valid backup cleanly
    const backupRes = recoverBackupSlot(mem, contentRegistry);
    expect(backupRes.ok).toBe(true);
    expect(backupRes.state).toBeDefined();

    // Corrupt BOTH slots -> hasAnyStoredSaveData is true, loadAtomicSave returns null
    mem.setItem(SAVE_SLOT_A_KEY, 'CORRUPT_A');
    mem.setItem(SAVE_SLOT_B_KEY, 'CORRUPT_B');
    mem.setItem(SAVE_META_KEY, '{"activeSlot":"a","seq":99}');
    expect(hasAnyStoredSaveData(mem)).toBe(true);
    const totalLoss = loadAtomicSave(mem, contentRegistry);
    expect(totalLoss.state).toBeNull();

    // Local crash log ring buffer caps at 30 entries
    for (let i = 0; i < 40; i++) {
      recordLocalCrash('runtime', new Error(`Simulated error #${i}`), `stack-${i}`, mem);
    }
    const log = getLocalCrashLog(mem);
    expect(log.length).toBe(30);
    expect(log[0].message).toBe('Simulated error #39');

    // Raw save bundle export captures slots + crash log for manual recovery
    const rawBundle = JSON.parse(exportRawSaveBundle(mem)) as {
      slotA: string;
      slotB: string;
      crashLog: unknown[];
    };
    expect(rawBundle.slotA).toBe('CORRUPT_A');
    expect(rawBundle.slotB).toBe('CORRUPT_B');
    expect(rawBundle.crashLog.length).toBe(30);

    // Clear slots resets storage cleanly
    clearAllAtomicSaveSlots(mem);
    expect(hasAnyStoredSaveData(mem)).toBe(false);
  });
});
