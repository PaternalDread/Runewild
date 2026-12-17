import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  MAX_COMBAT_LOG_ENTRIES,
  applyCombatDeathPenalty,
  computeCombatDerivedStats,
  dedupeAndCapCombatLog,
  getCombatTriangleModifiers,
  resolveDeathSeverity,
} from './combat';
import { advanceState, dispatchIntent } from './engine';
import { createSeedState } from './rng';
import { createInitialSaveState } from './stateFactory';
import type { SaveState } from '../types/schema';

function createGearedCharacterState(params: {
  seed: number;
  raceId: 'valeri' | 'dweorg';
  classId: 'warrior' | 'mage';
  combatLevel?: number;
  heavyGear?: boolean;
}): SaveState {
  let state = createInitialSaveState({
    seed: params.seed,
    skipFirstRunModal: true,
  });
  state = dispatchIntent(state, {
    type: 'COMPLETE_FIRST_RUN_CREATION',
    name: params.classId === 'mage' ? 'Lyra' : 'Thorek',
    raceId: params.raceId,
    classId: params.classId,
  }).state;
  const char = state.characters[state.activeCharacterId];
  const lv = params.combatLevel ?? 1;
  if (lv > 1) {
    char.skills.attack.level = lv;
    char.skills.strength.level = lv;
    char.skills.defense.level = lv;
    char.skills.constitution.level = lv;
    char.classLevels[char.classId].level = lv;
    char.maxHp = 100 + (params.raceId === 'dweorg' ? 15 : 0) + (lv - 1) * 5;
    char.hp = char.maxHp;
  }
  const weaponId = params.classId === 'mage' ? 'item_apprentice_wand' : 'item_copper_blade';
  const wInst = char.inventory.find((i) => i.itemId === weaponId);
  if (wInst) {
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: wInst.instanceId }).state;
  }
  if (params.heavyGear && params.classId === 'warrior') {
    const c = state.characters[state.activeCharacterId];
    c.inventory.push(
      { instanceId: 'test_gear_sword', itemId: 'item_steel_longsword', tier: 'rare', quantity: 1, durability: 200, maxDurability: 200, acquiredSeq: 901 },
      { instanceId: 'test_gear_cuirass', itemId: 'item_iron_cuirass', tier: 'rare', quantity: 1, durability: 200, maxDurability: 200, acquiredSeq: 902 },
      { instanceId: 'test_gear_shield', itemId: 'item_oak_tower_shield', tier: 'rare', quantity: 1, durability: 200, maxDurability: 200, acquiredSeq: 903 },
      { instanceId: 'test_gear_helm', itemId: 'item_copper_helm', tier: 'uncommon', quantity: 1, durability: 150, maxDurability: 150, acquiredSeq: 904 },
      { instanceId: 'test_gear_boots', itemId: 'item_iron_boots', tier: 'uncommon', quantity: 1, durability: 150, maxDurability: 150, acquiredSeq: 905 }
    );
    for (const id of ['test_gear_sword', 'test_gear_cuirass', 'test_gear_shield', 'test_gear_helm', 'test_gear_boots']) {
      state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: id }).state;
    }
    const updated = state.characters[state.activeCharacterId];
    updated.hp = updated.maxHp;
  }
  return state;
}

describe('Milestone 6 — Combat System, 5 Enemies, Sunken Smeltery Dungeon & Death Policy', () => {
  it('runs 0.1s tick combat loop on integer multiples of 6, kills enemies, and awards canonical combat skills + class XP', () => {
    let state = createGearedCharacterState({
      seed: 6001,
      raceId: 'dweorg',
      classId: 'warrior',
      combatLevel: 5,
    });
    const charBefore = state.characters[state.activeCharacterId];
    const stats = computeCombatDerivedStats(charBefore, contentRegistry);
    expect(stats.attackIntervalTicks % 6).toBe(0);
    expect(stats.attackIntervalTicks).toBeGreaterThanOrEqual(6);

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;

    const res = advanceState(state, 600, contentRegistry, { isOffline: false });
    const afterChar = res.state.characters[res.state.activeCharacterId];
    expect(afterChar.combatState?.kills ?? 0).toBeGreaterThanOrEqual(1);
    expect(res.events.some((e) => e.type === 'ENEMY_KILLED')).toBe(true);

    // Canonical combat skills ONLY (never standalone 'combat')
    expect(afterChar.skills).not.toHaveProperty('combat');
    expect(afterChar.skills.attack.xp).toBeGreaterThan(0);
    expect(afterChar.skills.strength.xp).toBeGreaterThan(0);
    expect(afterChar.skills.defense.xp).toBeGreaterThan(0);
    expect(afterChar.skills.constitution.xp).toBeGreaterThan(0);
    expect(afterChar.classLevels.warrior.xp).toBeGreaterThan(0);
  });

  it('implements the Combat Triangle (Melee > Ranged > Magic > Melee, +/-25% dmg, +/-15% acc)', () => {
    expect(getCombatTriangleModifiers('melee', 'ranged')).toEqual({
      relation: 'advantage',
      damageMult: 1.25,
      accuracyModPct: 15,
    });
    expect(getCombatTriangleModifiers('ranged', 'magic')).toEqual({
      relation: 'advantage',
      damageMult: 1.25,
      accuracyModPct: 15,
    });
    expect(getCombatTriangleModifiers('magic', 'melee')).toEqual({
      relation: 'advantage',
      damageMult: 1.25,
      accuracyModPct: 15,
    });
    expect(getCombatTriangleModifiers('melee', 'magic')).toEqual({
      relation: 'disadvantage',
      damageMult: 0.75,
      accuracyModPct: -15,
    });
    expect(getCombatTriangleModifiers('melee', 'melee')).toEqual({
      relation: 'neutral',
      damageMult: 1,
      accuracyModPct: 0,
    });
  });

  it('supports 4-slot manual abilities, cooldowns, resources, status effects, and racial ability slotting', () => {
    let state = createGearedCharacterState({
      seed: 6002,
      raceId: 'valeri',
      classId: 'mage',
      combatLevel: 4,
    });

    // Slot Valeri signature ability into slot 3
    state = dispatchIntent(state, {
      type: 'SET_SLOTTED_ABILITY',
      slotIndex: 3,
      abilityId: 'ab_valeri_adapt',
    }).state;
    expect(state.characters[state.activeCharacterId].slottedAbilityIds[3]).toBe('ab_valeri_adapt');

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'ironcrag_foothills',
      enemyId: 'enemy_ironcrag_marauder',
    }).state;

    // Trigger Mage Arcane Bolt (spends 15 mana, sets 30t CD, applies arcane vulnerability)
    const cast1 = dispatchIntent(state, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_mage_arcane_bolt',
    });
    expect(cast1.events.some((e) => e.type === 'ABILITY_USED')).toBe(true);
    const mageAfter = cast1.state.characters[cast1.state.activeCharacterId];
    expect(mageAfter.resources.mana).toBe(85);
    expect(mageAfter.combatState?.abilityCooldowns.ab_mage_arcane_bolt).toBeGreaterThan(0);
    expect(mageAfter.combatState?.enemyHp).toBeLessThan(mageAfter.combatState?.enemyMaxHp ?? 999);

    // Cannot recast while on cooldown
    const castOnCd = dispatchIntent(cast1.state, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_mage_arcane_bolt',
    });
    expect(castOnCd.events).toHaveLength(0);

    // Trigger Valeri racial signature ability
    const castRacial = dispatchIntent(cast1.state, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_valeri_adapt',
    });
    const csRacial = castRacial.state.characters[castRacial.state.activeCharacterId].combatState;
    expect(csRacial?.playerStatuses.some((s) => s.statusId === 'st_adaptable_surge')).toBe(true);
  });

  it('enforces Safe vs Risky zones and Online vs Offline Death Severity Policy + Shared Bank immunity', () => {
    // Direct unit check on offline severity down-shift
    expect(resolveDeathSeverity('catastrophic', false)).toBe('catastrophic');
    expect(resolveDeathSeverity('catastrophic', true)).toBe('critical');
    expect(resolveDeathSeverity('critical', true)).toBe('severe');
    expect(resolveDeathSeverity('severe', true)).toBe('moderate');
    expect(resolveDeathSeverity('moderate', true)).toBe('minor');
    expect(resolveDeathSeverity('minor', true)).toBe('minor');

    // Safe zone death = 0 penalty
    let safeState = createGearedCharacterState({
      seed: 6003,
      raceId: 'valeri',
      classId: 'warrior',
      combatLevel: 10,
    });
    const safeChar = safeState.characters[safeState.activeCharacterId];
    safeChar.carriedGold = 200;
    const safeRegion = contentRegistry.regions.get('oakhaven_reach')!;
    const safeOutcome = applyCombatDeathPenalty({
      character: safeChar,
      region: safeRegion,
      rng: createSeedState(6003),
      isOffline: false,
      registry: contentRegistry,
      events: [],
      currentTick: 100,
    });
    expect(safeOutcome.severityTier).toBe('none');
    expect(safeOutcome.goldLost).toBe(0);
    expect(safeOutcome.levelsLost).toHaveLength(0);
    expect(safeChar.carriedGold).toBe(200);

    // Risky zone death destroys 0-durability gear, takes <=10% carried gold, keeps shared bank 100% safe
    let riskyState = createGearedCharacterState({
      seed: 6004,
      raceId: 'dweorg',
      classId: 'warrior',
      combatLevel: 15,
    });
    const riskyChar = riskyState.characters[riskyState.activeCharacterId];
    riskyChar.carriedGold = 500;
    riskyState.account.currencies.gold = 999;
    riskyState.sharedBank.items.push({
      instanceId: 'bank_protected_ingot',
      itemId: 'item_steel_ingot',
      tier: 'epic',
      quantity: 20,
      acquiredSeq: 99,
    });
    // Set weapon durability low so death breaks it cleanly
    if (riskyChar.equipment.main_hand) {
      riskyChar.equipment.main_hand.durability = 1;
    }

    const perilousRegion = contentRegistry.regions.get('ironcrag_foothills')!;
    const riskyEvents: SaveState['characters'] extends never ? never : Parameters<typeof applyCombatDeathPenalty>[0]['events'] = [];
    const riskyOutcome = applyCombatDeathPenalty({
      character: riskyChar,
      region: perilousRegion,
      rng: createSeedState(6004),
      isOffline: true,
      registry: contentRegistry,
      events: riskyEvents,
      currentTick: 200,
    });
    expect(riskyOutcome.severityTier).not.toBe('none');
    expect(riskyOutcome.severityTier).not.toBe('catastrophic');
    expect(riskyOutcome.goldLost).toBeGreaterThan(0);
    expect(riskyOutcome.goldLost).toBeLessThanOrEqual(50); // <= 10% of 500
    expect(riskyOutcome.brokenSlots).toContain('main_hand');
    expect(riskyChar.equipment.main_hand).not.toBeNull();
    expect(riskyChar.equipment.main_hand?.durability).toBe(0);
    // Shared Bank is 100% immune
    expect(riskyState.account.currencies.gold).toBe(999);
    expect(riskyState.sharedBank.items[0].quantity).toBe(20);
  });

  it('supports both branching paths in Sunken Smeltery dungeon and defeats Slagheart Forgemaster', () => {
    const runDungeonRoute = (branchRoomId: 'room_armory_shortcut' | 'room_flooded_vault') => {
      let state = createGearedCharacterState({
        seed: 6005,
        raceId: 'dweorg',
        classId: 'warrior',
        combatLevel: 25,
        heavyGear: true,
      });
      state = dispatchIntent(state, {
        type: 'START_DUNGEON',
        dungeonId: 'dungeon_sunken_smeltery',
      }).state;

      // Clear room_smeltery_gate -> pauses at branch choice
      state = advanceState(state, 1200, contentRegistry, { isOffline: false }).state;
      const csAtFork = state.characters[state.activeCharacterId].combatState;
      expect(csAtFork?.dungeonRun?.awaitingBranchChoice).toBe(true);

      // Choose branch route
      state = dispatchIntent(state, {
        type: 'CHOOSE_DUNGEON_ROOM',
        roomId: branchRoomId,
      }).state;
      expect(state.characters[state.activeCharacterId].combatState?.dungeonRun?.visitedRoomIds).toContain(
        branchRoomId
      );

      // Advance until dungeon clears boss_slagheart_forgemaster
      const res = advanceState(state, 4000, contentRegistry, { isOffline: false });
      return res;
    };

    const routeA = runDungeonRoute('room_armory_shortcut');
    expect(routeA.events.some((e) => e.type === 'COMBAT_ENDED' && e.reason === 'dungeon_complete')).toBe(
      true
    );
    expect(routeA.state.characters[routeA.state.activeCharacterId].activeTask.kind).toBe('idle');

    const routeB = runDungeonRoute('room_flooded_vault');
    expect(routeB.events.some((e) => e.type === 'COMBAT_ENDED' && e.reason === 'dungeon_complete')).toBe(
      true
    );
    expect(
      routeB.events.some(
        (e) => e.type === 'DUNGEON_ROOM_ENTERED' && e.roomId === 'room_embers_shrine'
      )
    ).toBe(true);
  });

  it('connects Forest Boar Raw Venison drops to Cooking Hearth Ration and combat Auto-Eat', () => {
    let state = createGearedCharacterState({
      seed: 6006,
      raceId: 'valeri',
      classId: 'warrior',
      combatLevel: 8,
    });
    // Build Hearth T1 so Cooking recipe_hearth_ration is unlocked
    state.account.workshopStations.station_hearth = 1;
    // Give birch log fuel for cooking
    state.characters[state.activeCharacterId].inventory.push({
      instanceId: 'inst_log_fuel',
      itemId: 'item_birch_log',
      tier: 'common',
      quantity: 5,
      acquiredSeq: 10,
    });

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    state = advanceState(state, 900, contentRegistry, { isOffline: false }).state;
    state = dispatchIntent(state, { type: 'FLEE_COMBAT' }).state;

    const venisonQty = state.characters[state.activeCharacterId].inventory
      .filter((i) => i.itemId === 'item_raw_venison')
      .reduce((s, i) => s + i.quantity, 0);
    expect(venisonQty).toBeGreaterThanOrEqual(1);

    // Cook Heart Ration from dropped Raw Venison
    const startCook = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_hearth_ration',
    });
    expect(startCook.state.characters[startCook.state.activeCharacterId].activeTask.kind).toBe(
      'craft'
    );
    const cooked = advanceState(startCook.state, 100, contentRegistry, { isOffline: false });
    expect(
      cooked.state.characters[cooked.state.activeCharacterId].inventory.some(
        (i) => i.itemId === 'item_hearth_ration'
      )
    ).toBe(true);
  });

  it('maintains bit-for-bit combat determinism, step-by-step parity, and 48h offline combat under 500ms', () => {
    const startA = dispatchIntent(
      createGearedCharacterState({
        seed: 6007,
        raceId: 'dweorg',
        classId: 'warrior',
        combatLevel: 12,
        heavyGear: true,
      }),
      {
        type: 'START_COMBAT',
        regionId: 'oakhaven_reach',
        enemyId: 'enemy_briar_bowman',
      }
    ).state;

    // Step-by-step parity (120 steps of 1 vs batched 120 ticks)
    let stepped = startA;
    for (let i = 0; i < 120; i++) {
      stepped = advanceState(stepped, 1, contentRegistry, { isOffline: false }).state;
    }
    const batched = advanceState(startA, 120, contentRegistry, { isOffline: false }).state;
    expect(batched).toEqual(stepped);

    // 48h offline combat (1,728,000 ticks) budget < 500ms
    const t0 = performance.now();
    const offline48h = advanceState(startA, 1_728_000, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(offline48h.state.totalTicks).toBe(1_728_000);
    expect(
      offline48h.state.characters[offline48h.state.activeCharacterId].combatState?.kills ?? 0
    ).toBeGreaterThan(100);
  });

  it('guarantees globally unique combat log IDs across same-tick multi-events, 160k+ ticks, offline catch-up, and ring-buffer dedupe', () => {
    let state = createGearedCharacterState({
      seed: 6008,
      raceId: 'dweorg',
      classId: 'mage',
      combatLevel: 18,
    });
    const char0 = state.characters[state.activeCharacterId];
    char0.name = 'Yostliea';

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'ironcrag_foothills',
      enemyId: 'enemy_ironcrag_marauder',
    }).state;

    // 1. Run 4 x 36,000 ticks + 15,929 ticks + 600 online ticks (>159,929 ticks)
    //    and trigger abilities + online ticks that generate >50 log entries & same-tick multi-events
    state = advanceState(state, 144_000, contentRegistry, { isOffline: true }).state;
    state = advanceState(state, 15_929, contentRegistry, { isOffline: false }).state;

    const seenAllIds = new Set<string>();
    for (let i = 0; i < 600; i++) {
      if (i % 40 === 0) {
        state = dispatchIntent(state, {
          type: 'TRIGGER_ABILITY',
          abilityId: 'ab_mage_arcane_bolt',
        }).state;
      }
      state = advanceState(state, 1, contentRegistry, { isOffline: false }).state;
      const log = state.characters[state.activeCharacterId].combatState?.summaryLog ?? [];
      expect(log.length).toBeLessThanOrEqual(MAX_COMBAT_LOG_ENTRIES);
      const batchIds = log.map((e) => e.id);
      expect(new Set(batchIds).size).toBe(batchIds.length);
      for (const id of batchIds) {
        seenAllIds.add(id);
      }
    }

    // 2. Restart combat & run dungeon + offline catch-up; sequence stays strictly monotonic
    const seqBeforeBatch = state.account.nextCombatLogSeq ?? 0;
    expect(seqBeforeBatch).toBeGreaterThan(50);

    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    state = advanceState(state, 72_000, contentRegistry, { isOffline: true }).state;
    const seqAfterBatch = state.account.nextCombatLogSeq ?? 0;
    expect(seqAfterBatch).toBeGreaterThan(seqBeforeBatch);

    const finalLog = state.characters[state.activeCharacterId].combatState?.summaryLog ?? [];
    expect(finalLog.length).toBeLessThanOrEqual(MAX_COMBAT_LOG_ENTRIES);
    expect(new Set(finalLog.map((e) => e.id)).size).toBe(finalLog.length);
    // Ensure offline catch-up entry did not collide with any earlier ID
    const latestOfflineEntry = finalLog[0];
    expect(latestOfflineEntry).toBeDefined();
    expect(seenAllIds.has(latestOfflineEntry.id)).toBe(false);

    // 3. Legacy duplicate IDs like clog_154031_51 are deduplicated cleanly and capped at MAX_COMBAT_LOG_ENTRIES
    const corrupted = [
      { id: 'clog_154031_51', tick: 154031, kind: 'hit' as const, actor: 'A', summary: 'newest' },
      { id: 'clog_154031_51', tick: 154031, kind: 'loot' as const, actor: 'B', summary: 'dup' },
      ...Array.from({ length: 250 }, (_, idx) => ({
        id: `clog_legacy_${idx}`,
        tick: 150000 - idx,
        kind: 'hit' as const,
        actor: 'A',
        summary: `entry ${idx}`,
      })),
    ];
    const cleaned = dedupeAndCapCombatLog(corrupted);
    expect(cleaned).toHaveLength(MAX_COMBAT_LOG_ENTRIES);
    expect(cleaned.filter((e) => e.id === 'clog_154031_51')).toHaveLength(1);
    expect(cleaned[0].summary).toBe('newest');
  });
});
