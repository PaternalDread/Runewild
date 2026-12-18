import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { contentRegistry, createContentRegistry } from '../registry/contentRegistry';
import { MAX_OFFLINE_TICKS } from './clock';
import {
  computeQualityScore,
  computeRepairCost,
  computeSalvageOutputs,
  getRecipeBlockingStatus,
  getTierRank,
  rollCraftedItemTier,
} from './crafting';
import { advanceState, dispatchIntent } from './engine';
import { unlockPassivesForTesting } from './passives';
import { createSeedState } from './rng';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';
import type { ItemTierId } from '../types/schema';

describe('Runewild M4 — Crafting DAG, 4-Tier Chain, Stations, Tools & 7-Tier QS Rolls', () => {
  it('completes the full Copper -> Bronze -> Iron -> Steel DAG chain with alternatives and byproducts', () => {
    let state = createInitialSaveState({ seed: 4001 });
    const char = state.characters.char_primary;
    char.skills.smithing = { level: 45, xp: 0 };
    char.carriedGold = 2000;

    // Seed raw materials harvested from Woodcutting & Mining
    addItemToInventory(char.inventory, 'item_birch_log', 60);
    addItemToInventory(char.inventory, 'item_oak_log', 100);
    addItemToInventory(char.inventory, 'item_copper_ore', 50);
    addItemToInventory(char.inventory, 'item_tin_ore', 25);
    addItemToInventory(char.inventory, 'item_iron_ore', 60);

    // Build T1 Smelter + T1 Forge -> craft Bronze & Iron Hammer prerequisites
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_smelter',
    }).state;
    expect(state.account.workshopStations.station_smelter).toBe(1);

    // Alternative charcoal from Oak logs (level 10 smithing)
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_charcoal_from_oak',
    }).state;
    state = advanceState(state, 500).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_charcoal')
    ).toBe(true);

    // Smelt Copper & Bronze Ingots (Copper Ore + Tin Ore)
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    }).state;
    state = advanceState(state, 30 * 10).state;

    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_bronze_ingot',
    }).state;
    state = advanceState(state, 30 * 10).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_bronze_ingot')
    ).toBe(true);

    // Upgrade Smelter to T2 (requires Bronze Ingots + Gold)
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_smelter',
    }).state;
    expect(state.account.workshopStations.station_smelter).toBe(2);

    // Smelt Iron Ingots (requires Iron Ore + Charcoal + Smelter T2)
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_iron_ingot',
    }).state;
    state = advanceState(state, 40 * 20).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_iron_ingot')
    ).toBe(true);

    // Build Forge T1 -> Upgrade Forge T2 -> Forge Iron Hammer -> Equip -> Craft Steel Ingot -> Forge Steel Longsword
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_forge',
    }).state;
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_forge',
    }).state;
    expect(state.account.workshopStations.station_forge).toBe(2);

    // Forge Copper Hammer -> Equip -> Forge Iron Hammer -> Equip
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_hammer',
    }).state;
    state = advanceState(state, 60).state;
    const copperHammer = state.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_copper_hammer'
    )!;
    expect(copperHammer).toBeDefined();
    state = dispatchIntent(state, {
      type: 'EQUIP_TOOL',
      instanceId: copperHammer.instanceId,
    }).state;

    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_iron_hammer',
    }).state;
    state = advanceState(state, 60).state;
    const ironHammer = state.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_iron_hammer'
    )!;
    expect(ironHammer).toBeDefined();
    state = dispatchIntent(state, {
      type: 'EQUIP_TOOL',
      instanceId: ironHammer.instanceId,
    }).state;
    expect(state.characters.char_primary.toolBelt.hammer?.itemId).toBe('item_iron_hammer');

    // Smelt Steel Ingots
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_steel_ingot',
    }).state;
    state = advanceState(state, 50 * 8).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_steel_ingot')
    ).toBe(true);

    // Forge Steel Longsword (requires Steel Ingots + Oak Logs + Forge T2 + Tier 3 Hammer)
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_steel_longsword',
    }).state;
    state = advanceState(state, 70 * 4).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_steel_longsword')
    ).toBe(true);
  });

  it('supports early non-combat Cooking DAG from Birch Sap byproduct without combat loot', () => {
    let state = createInitialSaveState({ seed: 4002 });
    state.characters.char_primary.carriedGold = 100;
    // Chop birch to produce birch logs + birch sap byproduct
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    state = advanceState(state, 30 * 25).state;

    const inv = state.characters.char_primary.inventory;
    expect(inv.some((i) => i.itemId === 'item_birch_log')).toBe(true);
    expect(inv.some((i) => i.itemId === 'item_birch_sap')).toBe(true);

    // Build Hearth T1 & brew Birch Tonic (0 combat loot required)
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_hearth',
    }).state;
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_birch_tonic',
    }).state;
    state = advanceState(state, 80).state;
    expect(
      state.characters.char_primary.inventory.some((i) => i.itemId === 'item_birch_tonic')
    ).toBe(true);
  });

  it('enforces Hybrid Workshop Station blocking indicators and global station unlocks', () => {
    let state = createInitialSaveState({ seed: 4003 });
    const char = state.characters.char_primary;
    char.skills.smithing = { level: 30, xp: 0 };
    char.carriedGold = 500;
    addItemToInventory(char.inventory, 'item_copper_ore', 20);
    addItemToInventory(char.inventory, 'item_iron_ore', 10);
    addItemToInventory(char.inventory, 'item_charcoal', 10);
    addItemToInventory(char.inventory, 'item_bronze_ingot', 10);

    const copperRecipe = contentRegistry.recipes.get('recipe_copper_ingot')!;
    const ironRecipe = contentRegistry.recipes.get('recipe_iron_ingot')!;

    // Blocked initially: missing station_smelter
    const preStatus = getRecipeBlockingStatus(copperRecipe, char, state.account, contentRegistry);
    expect(preStatus.canCraft).toBe(false);
    expect(preStatus.missingStation).toBe(true);
    expect(dispatchIntent(state, { type: 'START_CRAFTING_RECIPE', recipeId: 'recipe_copper_ingot' }).state).toBe(state);

    // Build Smelter T1 -> Copper unblocked globally, Iron still blocked (requires T2)
    state = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_smelter',
    }).state;
    expect(
      getRecipeBlockingStatus(copperRecipe, state.characters.char_primary, state.account, contentRegistry).canCraft
    ).toBe(true);
    const t2Check = getRecipeBlockingStatus(
      ironRecipe,
      state.characters.char_primary,
      state.account,
      contentRegistry
    );
    expect(t2Check.canCraft).toBe(false);
    expect(t2Check.missingStation).toBe(true);
    expect(t2Check.requiredStationTier).toBe(2);
    expect(t2Check.currentStationTier).toBe(1);
  });

  it('tracks tool wear, permanent break at 0 durability, speed bonuses, and Workshop vs Field Kit repair', () => {
    let state = createInitialSaveState({ seed: 4004 });
    const char = state.characters.char_primary;
    char.skills.smithing = { level: 50, xp: 0 };
    char.skills.mining = { level: 25, xp: 0 };
    char.carriedGold = 500;
    state.account.workshopStations.station_forge = 2;
    addItemToInventory(char.inventory, 'item_steel_ingot', 20);
    addItemToInventory(char.inventory, 'item_oak_log', 20);
    addItemToInventory(char.inventory, 'item_copper_ingot', 5);

    // Test tool speed bonus: equipping Iron Hammer speeds up Steel Longsword
    addItemToInventory(char.inventory, 'item_iron_hammer', 1, contentRegistry, undefined, 'common');
    const hammerInst = char.inventory.find((i) => i.itemId === 'item_iron_hammer')!;
    // Low durability so it wears down and permanently breaks mid-run
    hammerInst.durability = 2;

    state = dispatchIntent(state, {
      type: 'EQUIP_TOOL',
      instanceId: hammerInst.instanceId,
    }).state;

    // Workshop repair before wearing -> blocked when already < max? No, at 2/160 it can repair!
    const repairCost = computeRepairCost(
      contentRegistry.items.get('item_iron_hammer')!,
      { ...hammerInst, durability: 20, maxDurability: 160 },
      'workshop'
    );
    expect(repairCost.needed).toBe(140);
    expect(repairCost.materialItemId).toBe('item_iron_ingot');

    // Run crafting with durability=2 hammer -> breaks permanently within 2 cycles and stops strict-tool recipe!
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_steel_longsword',
    }).state;
    // Iron hammer (+18%) + Anvil Forge T3 (+22% v0.8.0 station speed) -> 70 / 1.40 = 50 ticks
    expect(state.characters.char_primary.activeTask.durationTicks).toBe(50);

    const afterBreak = advanceState(state, 200);
    expect(afterBreak.state.characters.char_primary.toolBelt.hammer).not.toBeNull();
    expect(afterBreak.state.characters.char_primary.toolBelt.hammer?.durability).toBe(0);
    expect(
      afterBreak.events.some((e) => e.type === 'TOOL_WORN' && e.broken && e.toolType === 'hammer')
    ).toBe(true);

    // Test Workshop Repair (100%) vs Field Kit Repair (partial on fail + full on pass)
    let repairState = createInitialSaveState({ seed: 4005 });
    const rc = repairState.characters.char_primary;
    rc.carriedGold = 500;
    addItemToInventory(rc.inventory, 'item_copper_ingot', 5);
    addItemToInventory(rc.inventory, 'item_copper_axe', 1);
    const axe = rc.inventory.find((i) => i.itemId === 'item_copper_axe')!;
    repairState = dispatchIntent(repairState, {
      type: 'EQUIP_TOOL',
      instanceId: axe.instanceId,
    }).state;
    repairState.characters.char_primary.toolBelt.axe!.durability = 20;

    // Workshop full repair
    const workshopFixed = dispatchIntent(repairState, {
      type: 'REPAIR_TOOL',
      toolType: 'axe',
      mode: 'workshop',
    });
    expect(workshopFixed.state.characters.char_primary.toolBelt.axe?.durability).toBe(60);

    // Field Kit partial restore check over multiple seeds (at least one fails -> restores 50% = 20 of 40)
    let sawFieldFail = false;
    let sawFieldPass = false;
    for (let s = 1; s <= 40; s++) {
      let fk = createInitialSaveState({ seed: s * 17 });
      fk.characters.char_primary.carriedGold = 200;
      addItemToInventory(fk.characters.char_primary.inventory, 'item_copper_axe', 1);
      const fkAxe = fk.characters.char_primary.inventory.find((i) => i.itemId === 'item_copper_axe')!;
      fk = dispatchIntent(fk, { type: 'EQUIP_TOOL', instanceId: fkAxe.instanceId }).state;
      fk.characters.char_primary.toolBelt.axe!.durability = 20;
      const out = dispatchIntent(fk, {
        type: 'REPAIR_TOOL',
        toolType: 'axe',
        mode: 'field_kit',
      });
      const ev = out.events.find((e) => e.type === 'TOOL_REPAIRED');
      if (ev && ev.type === 'TOOL_REPAIRED') {
        if (ev.succeeded) {
          sawFieldPass = true;
          expect(out.state.characters.char_primary.toolBelt.axe?.durability).toBe(60);
        } else {
          sawFieldFail = true;
          expect(out.state.characters.char_primary.toolBelt.axe?.durability).toBe(40);
        }
      }
    }
    expect(sawFieldFail).toBe(true);
    expect(sawFieldPass).toBe(true);

    // Strict T2+ gathering also blocks & halts if Bronze Pickaxe breaks
    let mineState = createInitialSaveState({ seed: 4006 });
    mineState.characters.char_primary.skills.mining = { level: 25, xp: 0 };
    expect(
      dispatchIntent(mineState, {
        type: 'START_ACTIVE_TASK',
        kind: 'skill',
        targetId: 'act_mine_iron',
      }).state
    ).toBe(mineState); // Blocked without T2 pickaxe
  });

  it('computes exact Quality Score and enforces Material Ceiling & High-Tier gating across 1,000 seeds', () => {
    const exactQs = computeQualityScore({
      skillLevel: 60,
      levelReq: 10,
      effectiveMasteryLevel: 20,
      toolTier: 2,
      stationTier: 2,
      racialBonus: 0.1,
      classBonus: 0.05,
      luck: 20,
      milestoneQsBonus: 0.1,
      avgInputTierRank: 3, // Rare = rank 3 -> (3-1)*0.25 = +0.5
    });
    // 1.0 + 0.2 + 0.3 + 0.3 + 0.1 + 0.05 + 0.1 + 0.1 + 0.5 = 2.65
    expect(exactQs).toBeCloseTo(2.65, 5);

    const extremeWeights: Record<ItemTierId, number> = {
      poor: 5,
      common: 20,
      uncommon: 25,
      rare: 20,
      epic: 15,
      artifact: 10,
      transcendent: 5,
    };

    // Property test 1: copper ceiling ('rare') is never exceeded across 1,000 seeds
    const rng1 = createSeedState(7711);
    const rareRank = getTierRank('rare', contentRegistry);
    for (let i = 0; i < 1000; i++) {
      const tier = rollCraftedItemTier({
        qs: 4.5,
        baseWeights: extremeWeights,
        materialCeiling: 'rare',
        allowsHighTierCraft: true,
        rng: rng1,
        registry: contentRegistry,
      });
      expect(getTierRank(tier, contentRegistry)).toBeLessThanOrEqual(rareRank);
    }

    // Property test 2: allowsHighTierCraft: false never rolls artifact or transcendent even on steel/worldstone
    const rng2 = createSeedState(7722);
    const epicRank = getTierRank('epic', contentRegistry);
    for (let i = 0; i < 1000; i++) {
      const tier = rollCraftedItemTier({
        qs: 5.0,
        baseWeights: extremeWeights,
        materialCeiling: 'transcendent',
        allowsHighTierCraft: false,
        rng: rng2,
        registry: contentRegistry,
      });
      expect(getTierRank(tier, contentRegistry)).toBeLessThanOrEqual(epicRank);
    }

    // Property test 3: special craft allowsHighTierCraft: true on mat_worldstone unlocks artifact/transcendent
    const rng3 = createSeedState(7733);
    const rolledHigh = new Set<ItemTierId>();
    const runeforge = contentRegistry.recipes.get('recipe_runeforged_blade')!;
    for (let i = 0; i < 1000; i++) {
      rolledHigh.add(
        rollCraftedItemTier({
          qs: 3.5,
          baseWeights: runeforge.tierRollWeights,
          materialCeiling: 'transcendent',
          allowsHighTierCraft: runeforge.allowsHighTierCraft,
          rng: rng3,
          registry: contentRegistry,
        })
      );
    }
    expect(rolledHigh.has('artifact')).toBe(true);
    expect(rolledHigh.has('transcendent')).toBe(true);
  });

  it('propagates higher-tier raw materials into higher QS and better refined outputs', () => {
    const runBatch = (oreTier: ItemTierId) => {
      let rankSum = 0;
      let craftedCount = 0;
      for (let seed = 1; seed <= 30; seed++) {
        let s = createInitialSaveState({ seed: seed * 101 });
        s.characters.char_primary.skills.smithing = { level: 25, xp: 0 };
        s.account.workshopStations.station_smelter = 2;
        addItemToInventory(s.characters.char_primary.inventory, 'item_iron_ore', 4, contentRegistry, undefined, oreTier);
        addItemToInventory(s.characters.char_primary.inventory, 'item_charcoal', 2, contentRegistry, undefined, oreTier);
        s = dispatchIntent(s, {
          type: 'START_CRAFTING_RECIPE',
          recipeId: 'recipe_iron_ingot',
        }).state;
        const out = advanceState(s, 40 * 2);
        for (const ev of out.events) {
          if (ev.type === 'ITEM_CRAFTED' && ev.itemId === 'item_iron_ingot') {
            rankSum += getTierRank(ev.tier, contentRegistry);
            craftedCount += 1;
          }
        }
      }
      return rankSum / Math.max(1, craftedCount);
    };

    const avgCommonRank = runBatch('common');
    const avgRareRank = runBatch('rare');
    expect(avgRareRank).toBeGreaterThan(avgCommonRank);
  });

  it('salvages crafted gear for data-driven ~50% inputs + XP and unique post-salvage IDs', () => {
    let state = createInitialSaveState({ seed: 4008 });
    const char = state.characters.char_primary;
    addItemToInventory(char.inventory, 'item_steel_longsword', 2, contentRegistry, undefined, 'epic');
    // Pristine identical epic swords canonically stack up to 20 in 1 slot
    const swords = char.inventory.filter((i) => i.itemId === 'item_steel_longsword');
    expect(swords).toHaveLength(1);
    expect(swords[0].quantity).toBe(2);

    // Salvage yield scales with ItemTierDef.salvageYield (epic = 0.65)
    const preview = computeSalvageOutputs(
      contentRegistry.items.get('item_steel_longsword')!,
      'epic',
      contentRegistry
    );
    expect(preview.returnedItems.length).toBeGreaterThan(0);

    const salvaged = dispatchIntent(state, {
      type: 'SALVAGE_ITEM',
      instanceId: swords[0].instanceId,
      quantity: 1,
    });
    expect(salvaged.state.characters.char_primary.skills.salvaging.xp).toBeGreaterThan(0);
    expect(salvaged.state.characters.char_primary.skills.smithing.xp).toBe(0);
    expect(
      salvaged.events.some((e) => e.type === 'ITEM_SALVAGED' && e.itemId === 'item_steel_longsword')
    ).toBe(true);

    // Adding a damaged/distinct-tier sword after salvage keeps instanceIds unique
    addItemToInventory(
      salvaged.state.characters.char_primary.inventory,
      'item_steel_longsword',
      1,
      contentRegistry,
      undefined,
      'rare'
    );
    const ids = salvaged.state.characters.char_primary.inventory
      .filter((i) => i.itemId === 'item_steel_longsword')
      .map((i) => i.instanceId);
    expect(new Set(ids).size).toBe(2);
  });

  it('preserves mid-cycle ActionSnapshot if recipe definitions change before completion', () => {
    let state = createInitialSaveState({ seed: 4009 });
    state.account.workshopStations.station_smelter = 1;
    addItemToInventory(state.characters.char_primary.inventory, 'item_copper_ore', 10);

    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    }).state;
    const halfway = advanceState(state, 15).state;

    const modifiedBundle = structuredClone(SHIPPED_CONTENT_BUNDLE);
    const recipeDef = modifiedBundle.recipes.find((r) => r.id === 'recipe_copper_ingot')!;
    recipeDef.xp = 9999;
    recipeDef.durationTicks = 90;
    const altReg = createContentRegistry(modifiedBundle);

    const finished = advanceState(halfway, 15, altReg);
    const cycle = finished.events.find((e) => e.type === 'ACTIVE_CYCLE_COMPLETED');
    expect(cycle).toBeDefined();
    if (cycle && cycle.type === 'ACTIVE_CYCLE_COMPLETED') {
      expect(cycle.xpGained).toBe(18);
    }
    expect(finished.state.characters.char_primary.activeTask.durationTicks).toBe(90);
  });

  it('maintains determinism, parity, and 48h offline < 500ms budget with M4 crafting + tool wear', () => {
    let initial = unlockPassivesForTesting(createInitialSaveState({ seed: 4010 }));
    initial.account.workshopStations.station_smelter = 1;
    initial.account.workshopStations.station_forge = 1;
    initial.characters.char_primary.skills.smithing = { level: 20, xp: 0 };
    addItemToInventory(initial.characters.char_primary.inventory, 'item_copper_ore', 20_000);
    addItemToInventory(initial.characters.char_primary.inventory, 'item_copper_hammer', 1);
    const hammer = initial.characters.char_primary.inventory.find((i) => i.itemId === 'item_copper_hammer')!;
    initial = dispatchIntent(initial, { type: 'EQUIP_TOOL', instanceId: hammer.instanceId }).state;
    initial = dispatchIntent(initial, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 1,
      passiveId: 'passive_clockwork_mining_rig',
    }).state;

    const snapBefore = JSON.stringify(initial);
    let tickByTick = structuredClone(initial);
    for (let i = 0; i < 150; i++) {
      tickByTick = advanceState(tickByTick, 1).state;
    }
    const batched = advanceState(initial, 150).state;
    expect(tickByTick).toEqual(batched);
    expect(JSON.stringify(initial)).toBe(snapBefore);

    const t0 = performance.now();
    const offline48h = advanceState(initial, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;
    expect(offline48h.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(offline48h.state.characters.char_primary.skills.smithing.level).toBeGreaterThan(25);
    expect(elapsedMs).toBeLessThan(500);
  });
});
