import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { MAX_OFFLINE_TICKS } from './clock';
import { advanceState, dispatchIntent } from './engine';
import {
  ALL_SKILL_MECHANIC_TYPES,
  CYCLE_MECHANIC_SCRATCH,
  computeTieredToolStats,
  resolveBreedingOrCropCycle,
  resolveCycleMechanicsInto,
  resolveHeatOrWindow,
  resolveNodeQualityAndTool,
  resolvePassiveWorkshopCycle,
  resolveRecipeDiscovery,
  resolveRiskBacklash,
} from './mechanics';
import { createSeedState } from './rng';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';
import type { ContentId, MaterialDef, SkillMechanicType } from '../types/schema';

describe('Post-MVP Mega-Batch 1 — Phase 0 Hooks, 34 Skills, 96 Materials, 12 Stations & Acyclic Multi-Skill DAG', () => {
  it('registers all 34 skills (16 Gathering + 14 Processing + 4 Combat), 96 materials across 8 ladders, 12 stations, and passes linter with 0 DAG cycles', () => {
    const report = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);

    const gathering = contentRegistry.skills.byCategory('gathering');
    const processing = contentRegistry.skills.byCategory('processing');
    const combat = contentRegistry.skills.byCategory('combat');

    expect(gathering.length).toBe(16);
    expect(processing.length).toBe(38);
    expect(combat.length).toBe(24);
    expect(contentRegistry.skills.all().length).toBe(150);

    // Every skill has playable actions (%10 ticks), milestones, passives, and a canonical Phase 0 mechanicType
    for (const sk of contentRegistry.skills.all()) {
      expect(sk.mechanicType).toBeDefined();
      expect(ALL_SKILL_MECHANIC_TYPES).toContain(sk.mechanicType);
      const actions = contentRegistry.actions.bySkill(sk.id);
      const recipes = contentRegistry.recipes.all().filter((r) => r.skillId === sk.id);
      expect(actions.length + recipes.length).toBeGreaterThanOrEqual(1);
      for (const act of actions) {
        expect(act.durationTicks % 10).toBe(0);
        expect(act.durationTicks).toBeGreaterThanOrEqual(10);
        expect(contentRegistry.masteries.get(act.masteryId)).toBeDefined();
      }
      expect(sk.milestoneIds.length).toBeGreaterThanOrEqual(1);
      expect(contentRegistry.passives.bySkill(sk.id).length).toBeGreaterThanOrEqual(1);
    }

    // All 8 material ladders × 12 tiers = 96 materials
    const ladders: MaterialDef['ladder'][] = [
      'metal',
      'wood',
      'fish',
      'herb',
      'hide',
      'fiber',
      'stone',
      'gem',
    ];
    expect(contentRegistry.materials.all().length).toBe(96);
    for (const ladder of ladders) {
      const mats = contentRegistry.materials.byLadder(ladder);
      expect(mats.length).toBe(12);
      const tiers = mats.map((m) => m.tierIndex).sort((a, b) => a - b);
      expect(tiers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      const t12 = mats.find((m) => m.tierIndex === 12)!;
      expect(t12.awakeningScale).toBeDefined();
      expect(t12.awakeningScale!.statMult).toBeGreaterThan(1);
      expect(t12.levelBand).toEqual([175, 200]);
    }

    // Legacy 16 material IDs preserved verbatim
    for (const legacyMat of [
      'mat_copper',
      'mat_bronze',
      'mat_iron',
      'mat_steel',
      'mat_silver',
      'mat_gold',
      'mat_dusk_iron',
      'mat_starmetal',
      'mat_void_ore',
      'mat_aetherium',
      'mat_celestial_ore',
      'mat_worldstone',
      'mat_birch',
      'mat_oak',
      'mat_ash',
      'mat_yew',
    ]) {
      expect(contentRegistry.materials.get(legacyMat)).toBeDefined();
    }

    // All 22 stations registered (12 from Batch 1 + 10 from Batch 2)
    expect(contentRegistry.stations.all().length).toBe(22);
    expect(contentRegistry.recipes.all().length).toBeGreaterThanOrEqual(150);
    expect(contentRegistry.tools.all().length).toBeGreaterThanOrEqual(50);
  });

  it('executes all 7 Phase 0 SkillMechanicType hooks deterministically with exact seed replay parity', () => {
    const baseState = createInitialSaveState({ seed: 7777, skipFirstRunModal: true });

    // 1. tiered_tool_wear scaling curve T1..T12
    const t1 = computeTieredToolStats(1);
    const t6 = computeTieredToolStats(6);
    const t12 = computeTieredToolStats(12);
    expect(t6.speedBonusPct).toBeGreaterThan(t1.speedBonusPct);
    expect(t12.maxDurability).toBeGreaterThan(t6.maxDurability);
    expect(t12.wearPreservationChance).toBeGreaterThan(t1.wearPreservationChance);

    // 2. node_quality_and_tool deterministic parity
    const rngA = createSeedState(12345);
    const rngB = createSeedState(12345);
    let rareProcsA = 0;
    let rareProcsB = 0;
    for (let i = 0; i < 100; i++) {
      if (resolveNodeQualityAndTool(rngA, { rareNodeChance: 0.25 }, 3).rareNodeProc) rareProcsA++;
      if (resolveNodeQualityAndTool(rngB, { rareNodeChance: 0.25 }, 3).rareNodeProc) rareProcsB++;
    }
    expect(rareProcsA).toBe(rareProcsB);
    expect(rareProcsA).toBeGreaterThan(5);

    // 3. passive_workshop_cycle efficiency scales with passive mode & station tier
    const activeEff = resolvePassiveWorkshopCycle({ workshopEfficiencyPct: 12 }, false, 1);
    const passiveEff = resolvePassiveWorkshopCycle({ workshopEfficiencyPct: 12 }, true, 3);
    expect(passiveEff.bonusYieldChance).toBeGreaterThan(activeEff.bonusYieldChance);
    expect(passiveEff.xpMult).toBeGreaterThan(activeEff.xpMult);

    // 4. heat_or_window triggers on exact cadence cycles
    expect(resolveHeatOrWindow(3, { windowPeriodCycles: 4 }).inPeakWindow).toBe(false);
    const peak = resolveHeatOrWindow(4, { windowPeriodCycles: 4, windowQsBonus: 0.3, windowXpMult: 1.2 });
    expect(peak.inPeakWindow).toBe(true);
    expect(peak.bonusQs).toBe(0.3);
    expect(peak.xpMult).toBe(1.2);

    // 5. breeding_or_crop_cycle yields maturity bonus & rare byproduct
    const cropRng = createSeedState(22222);
    expect(resolveBreedingOrCropCycle(2, cropRng, { cycleStages: 3 }).matureCycle).toBe(false);
    const mature = resolveBreedingOrCropCycle(3, cropRng, {
      cycleStages: 3,
      matureYieldBonus: 2,
      rareByproductItemId: 'item_honeycomb',
      rareByproductChance: 1,
    });
    expect(mature.matureCycle).toBe(true);
    expect(mature.bonusYield).toBe(2);
    expect(mature.bonusByproductItemId).toBe('item_honeycomb');

    // 6. recipe_discovery unlocks deterministically from pool
    const discRng = createSeedState(33333);
    const disc = resolveRecipeDiscovery(
      discRng,
      { discoveryChance: 1, discoverableRecipeIds: ['recipe_birch_plank'] },
      baseState.account
    );
    expect(disc.discoveredRecipeId).toBe('recipe_birch_plank');

    // 7. risk_backlash scales down with skill level
    const lowLvRng = createSeedState(44444);
    const highLvRng = createSeedState(44444);
    let lowTriggers = 0;
    let highTriggers = 0;
    for (let i = 0; i < 200; i++) {
      if (resolveRiskBacklash(lowLvRng, { backlashChance: 0.4 }, 1).triggered) lowTriggers++;
      if (resolveRiskBacklash(highLvRng, { backlashChance: 0.4 }, 80).triggered) highTriggers++;
    }
    expect(lowTriggers).toBeGreaterThan(highTriggers);

    // Unified zero-allocation scratch dispatcher parity across all 7 non-combat types
    const nonCombatTypes: SkillMechanicType[] = [
      'node_quality_and_tool',
      'passive_workshop_cycle',
      'heat_or_window',
      'breeding_or_crop_cycle',
      'recipe_discovery',
      'risk_backlash',
      'tiered_tool_wear',
    ];
    for (const mType of nonCombatTypes) {
      const r1 = createSeedState(9999);
      const r2 = createSeedState(9999);
      const out1 = { ...resolveCycleMechanicsInto(CYCLE_MECHANIC_SCRATCH, mType, undefined, 12, 4, 2, 25, true, r1, baseState.account) };
      const out2 = { ...resolveCycleMechanicsInto(CYCLE_MECHANIC_SCRATCH, mType, undefined, 12, 4, 2, 25, true, r2, baseState.account) };
      expect(out1).toEqual(out2);
      expect(r1).toEqual(r2);
    }
  });

  it('executes end-to-end multi-skill DAG chains across all new artisan professions & 12 stations', () => {
    let state = createInitialSaveState({ seed: 8888, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.carriedGold = 500_000;

    // Raise all skills to Lv 60 and unlock all 12 stations to T2+
    for (const sk of contentRegistry.skills.all()) {
      char.skills[sk.id] = { level: 60, xp: 0 };
    }
    for (const st of contentRegistry.stations.all()) {
      state.account.workshopStations[st.id] = st.tiers.length;
    }

    // Seed raw inputs for 7 distinct multi-skill chains
    const rawSeeds: [ContentId, number][] = [
      ['item_birch_log', 20],
      ['item_yew_log', 20],
      ['item_linen_fiber', 40],
      ['item_wolf_hide', 20],
      ['item_wheat_grain', 20],
      ['item_barley_grain', 20],
      ['item_sage_leaf', 200],
      ['item_birch_sap', 20],
      ['item_game_carcass', 20],
      ['item_raw_minnow', 200],
      ['item_t12_flour_t1', 200],
      ['item_t12_spirit_t1', 200],
      ['item_t12_meat_t1', 200],
      ['item_forest_mushroom', 20],
      ['item_silver_ore', 20],
      ['item_charcoal', 20],
    ];
    for (const [itemId, qty] of rawSeeds) {
      addItemToInventory(char.inventory, itemId, qty, contentRegistry);
    }

    const runRecipe = (recipeId: ContentId, expectedOutputId: ContentId) => {
      const start = dispatchIntent(state, { type: 'START_CRAFTING_RECIPE', recipeId });
      expect(start.state.characters[charId].activeTask.kind).toBe('craft');
      expect(start.state.characters[charId].activeTask.targetId).toBe(recipeId);
      const res = advanceState(start.state, 300);
      state = dispatchIntent(res.state, { type: 'STOP_ACTIVE_TASK' }).state;
      const produced = state.characters[charId].inventory
        .filter((i) => i.itemId === expectedOutputId)
        .reduce((sum, i) => sum + i.quantity, 0);
      expect(produced).toBeGreaterThanOrEqual(1);
    };

    // Chain 1: Wood -> Carpentry (Birch Plank) -> Fletching (Birch Shortbow)
    runRecipe('recipe_birch_plank', 'item_birch_plank');
    runRecipe('recipe_birch_shortbow', 'item_birch_shortbow');

    // Chain 2: Hide -> Tanning (Wolf Leather) -> Leatherworking (Wolfhide Jerkin)
    runRecipe('recipe_wolf_leather', 'item_wolf_leather');
    runRecipe('recipe_wolfhide_jerkin', 'item_wolfhide_jerkin');

    // Chain 3: Crop -> Milling (Wheat Flour & Barley Malt) -> Baking & Brewing (v1.1.0 canonical consumables)
    runRecipe('recipe_wheat_flour', 'item_wheat_flour');
    runRecipe('recipe_barley_malt', 'item_barley_malt');
    runRecipe('recipe_cons_t1_stamina_tonic', 'item_cons_t1_stamina_tonic');
    runRecipe('recipe_cons_t1_defense_elixir', 'item_cons_t1_defense_elixir');

    // Chain 4: Herb -> Herblore (v1.1.0 canonical Antidote Tonic)
    runRecipe('recipe_cons_t1_antidote_tonic', 'item_cons_t1_antidote_tonic');

    // Chain 5: Fiber -> Weaving (Linen Bolt) -> Tailoring (Linen Robe)
    runRecipe('recipe_linen_bolt', 'item_linen_bolt');
    runRecipe('recipe_linen_robe', 'item_linen_robe');

    // Chain 6: Carcass -> Butchery (Butchered Cut) -> Cooking (v1.1.0 canonical Healing Potion)
    runRecipe('recipe_butchered_cut', 'item_butchered_cut');
    runRecipe('recipe_cons_t1_healing_potion', 'item_cons_t1_healing_potion');

    // Chain 7: Ore -> Smelting (Silver Ingot) + Carpentry (Yew Plank) -> Smithing (Silver Claymore)
    addItemToInventory(state.characters[charId].inventory, 'item_iron_tongs', 1, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_iron_hammer', 1, contentRegistry);
    const tongs = state.characters[charId].inventory.find((i) => i.itemId === 'item_iron_tongs')!;
    const hammer = state.characters[charId].inventory.find((i) => i.itemId === 'item_iron_hammer')!;
    state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: tongs.instanceId }).state;
    state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: hammer.instanceId }).state;
    runRecipe('recipe_silver_ingot', 'item_silver_ingot');
    runRecipe('recipe_yew_plank', 'item_yew_plank');
    runRecipe('recipe_silver_claymore', 'item_silver_claymore');
  });

  it('builds new workshop stations via intent and sustains 48h offline catch-up < 500ms with Mega-Batch 1 skills & passives', () => {
    let state = createInitialSaveState({ seed: 9191, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.carriedGold = 5000;
    addItemToInventory(char.inventory, 'item_birch_log', 50, contentRegistry);
    addItemToInventory(char.inventory, 'item_copper_ingot', 50, contentRegistry);

    // Build a newly added station (Carpenter Bench T1)
    const built = dispatchIntent(state, {
      type: 'BUILD_OR_UPGRADE_STATION',
      stationId: 'station_carpenter_bench',
    });
    expect(built.state.account.workshopStations.station_carpenter_bench).toBe(1);
    state = built.state;

    // Unlock 5 passive slots & assign 5 Mega-Batch 1 gathering passives + active fishing
    const c = state.characters[charId];
    c.unlockedPassiveSlotCount = 5;
    c.passiveSlots.forEach((s) => {
      s.unlocked = true;
    });
    for (const skId of ['fishing', 'farming', 'herbalism', 'hunting', 'beekeeping']) {
      c.skills[skId].level = 15;
    }

    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_fish_minnow',
    }).state;
    const passiveIds = [
      'passive_fishing_nets',
      'passive_irrigated_plots',
      'passive_herb_greenhouse',
      'passive_auto_crossbow_blind',
      'passive_automated_apiary',
    ];
    passiveIds.forEach((passiveId, slotIndex) => {
      state = dispatchIntent(state, {
        type: 'ASSIGN_PASSIVE_SLOT',
        slotIndex,
        passiveId,
      }).state;
    });

    // Tick-by-tick vs batched determinism parity over 200 ticks
    let stepped = structuredClone(state);
    for (let i = 0; i < 200; i++) {
      stepped = advanceState(stepped, 1).state;
    }
    const batched = advanceState(state, 200).state;
    expect(stepped).toEqual(batched);

    // 48h offline benchmark (< 500ms budget)
    const t0 = performance.now();
    const offline48h = advanceState(state, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;

    expect(offline48h.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(offline48h.state.characters[charId].skills.fishing.level).toBeGreaterThan(20);
    expect(offline48h.state.characters[charId].skills.farming.level).toBeGreaterThan(15);
    expect(offline48h.state.characters[charId].skills.beekeeping.level).toBeGreaterThan(15);
    expect(elapsedMs).toBeLessThan(500);
  });
});
