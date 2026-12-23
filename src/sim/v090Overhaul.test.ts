import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import manifestLock from '../content/id-manifest.lock.json';
import { T12_LADDER_TABLES } from '../content/ladders/t12Ladders';
import { SCRAPPED_CATEGORY_SET_ALIASES, UNIFIED_NON_COMBAT_SET_ID } from '../content/sets';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { MAX_OFFLINE_TICKS } from './clock';
import { advanceState, dispatchIntent } from './engine';
import {
  CANONICAL_EQUIP_SLOTS,
  calculateActiveSetBonuses,
  getSetSkillBonusesForCategory,
} from './equipmentSets';
import { computeCharacterDerivedStats, EQUIP_SLOTS } from './inventory';
import { migrateSaveState } from './migrations';
import { unlockPassivesForTesting } from './passives';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import type { SkillCategory } from '../types/schema';

describe('Runewild v0.9.0 — Active Task Fix, 12-Slot Unified Non-Combat Gear, T1–T12 Ladders, Migration & Perf', () => {
  it('Part 0: clears stale combatState & releases partyPaused allies when switching from combat/dungeon to skill or craft, and stops skill/craft cleanly without disturbing passives', () => {
    let state = unlockPassivesForTesting(createInitialSaveState({ seed: 9001, skipFirstRunModal: true }));
    const charId = state.activeCharacterId;

    // Create a second character so we can verify partyPaused release
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Companion', raceId: 'dweorg', classId: 'ranger' },
      contentRegistry
    ).state;
    const allyId = Object.keys(state.characters).find((id) => id !== charId)!;
    state = dispatchIntent(state, { type: 'SWITCH_CHARACTER', characterId: charId }, contentRegistry).state;

    // Assign a passive slot first so we verify STOP_ACTIVE_TASK never touches passives
    state = dispatchIntent(
      state,
      { type: 'ASSIGN_PASSIVE_SLOT', slotIndex: 0, passiveId: 'passive_lumber_camp' },
      contentRegistry
    ).state;

    // 1. Start party combat with a valid starter region + enemy from registry
    const starterRegion = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const starterEnemyId = starterRegion.enemyIds[0]!;
    const starterGather = contentRegistry.actions
      .all()
      .find((a) => a.skillId === 'woodcutting' && a.levelReq <= 1)!;
    state = dispatchIntent(
      state,
      { type: 'START_PARTY_COMBAT', regionId: starterRegion.id, enemyId: starterEnemyId, memberIds: [allyId] },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('combat');
    expect(state.characters[charId].combatState).toBeDefined();
    expect(state.characters[allyId].partyPaused).toBe(true);

    // 2. Switch directly to a gathering skill — stale combatState must be cleared & ally unpaused
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: starterGather.id },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('skill');
    expect(state.characters[charId].activeTask.targetId).toBe(starterGather.id);
    expect(state.characters[charId].combatState).toBeUndefined();
    expect(state.characters[allyId].partyPaused).toBeFalsy();

    // 3. STOP_ACTIVE_TASK halts the skill immediately while passive slot 0 keeps running
    state = dispatchIntent(state, { type: 'STOP_ACTIVE_TASK' }, contentRegistry).state;
    expect(state.characters[charId].activeTask.kind).toBe('idle');
    expect(state.characters[charId].combatState).toBeUndefined();
    expect(state.characters[charId].passiveSlots[0].passiveId).toBe('passive_lumber_camp');

    // 4. Start dungeon, then switch directly to crafting — stale combatState cleared & STOP_ACTIVE_TASK stops craft
    const firstDungeon = contentRegistry.dungeons.all()[0]!;
    state = dispatchIntent(
      state,
      { type: 'START_DUNGEON', dungeonId: firstDungeon.id },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('dungeon');
    expect(state.characters[charId].combatState?.dungeonRun).toBeDefined();

    state.account.workshopStations.station_smelter = 1;
    addItemToInventory(state.characters[charId].inventory, 'item_copper_ore', 50);
    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: 'recipe_copper_ingot' },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('craft');
    expect(state.characters[charId].combatState).toBeUndefined();

    state = dispatchIntent(state, { type: 'STOP_ACTIVE_TASK' }, contentRegistry).state;
    expect(state.characters[charId].activeTask.kind).toBe('idle');
    expect(state.characters[charId].combatState).toBeUndefined();

    // 5. FLEE_COMBAT flees active combat cleanly (sets idle + logs flee; starting a skill afterward clears combatState)
    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', regionId: starterRegion.id, enemyId: starterEnemyId },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('combat');
    state = dispatchIntent(state, { type: 'FLEE_COMBAT' }, contentRegistry).state;
    expect(state.characters[charId].activeTask.kind).toBe('idle');
    expect(state.characters[charId].combatState?.dungeonRun).toBeUndefined();
    expect(state.characters[charId].combatState?.summaryLog[0]?.kind).toBe('flee');
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: starterGather.id },
      contentRegistry
    ).state;
    expect(state.characters[charId].combatState).toBeUndefined();
  });

  it('Part 1: enforces 12 canonical gear slots + 25-tool Tool Belt, ships Unified Pathfinder Artisan T1–T12 scaling dynamically with Material Tier & Rarity across all 126 non-combat skills + Tool Belt Master Synergy', () => {
    expect(CANONICAL_EQUIP_SLOTS.length).toBe(12);
    expect(EQUIP_SLOTS.length).toBe(12);
    expect((CANONICAL_EQUIP_SLOTS as readonly string[]).includes('tool')).toBe(false);

    // 252 active sets: 240 Base Class T1-T12 + 12 Pathfinder Artisan T1-T12 (0 scrapped skill_category_hybrid sets)
    const sets = contentRegistry.sets.all();
    expect(sets.length).toBe(252);
    expect(sets.filter((s) => s.archetypeTag === 'skill_category_hybrid').length).toBe(0);
    const pathfinderSets = sets.filter((s) => s.archetypeTag === 'non_combat_unified');
    expect(pathfinderSets.length).toBe(12);
    expect(pathfinderSets.reduce((sum, s) => sum + s.pieceItemIds.length, 0)).toBe(120);
    const unified = contentRegistry.sets.get(UNIFIED_NON_COMBAT_SET_ID)!;
    expect(unified).toBeDefined();
    expect(unified.archetypeTag).toBe('non_combat_unified');
    expect(unified.appliesToAllNonCombat).toBe(true);
    expect(unified.pieceItemIds.length).toBe(10); // 10 non-weapon slots for T12

    // Verify exactly 126 non-combat skills exist across the 6 non-combat categories (and 24 combat skills)
    const nonCombatCategories: SkillCategory[] = [
      'gathering',
      'processing',
      'magic',
      'rogue',
      'social',
      'support',
    ];
    const nonCombatSkills = contentRegistry.skills
      .all()
      .filter((s) => s.category !== 'combat');
    expect(nonCombatSkills.length).toBe(126);

    // Compare T1 Common 10pc vs T12 Common 10pc vs T12 Transcendent 10pc + Tool Belt Master Synergy
    const buildPathfinderChar = (matTier: number, rarity: 'common' | 'epic' | 'transcendent', withTools: boolean) => {
      let s = createInitialSaveState({ seed: 9010 + matTier, skipFirstRunModal: true });
      const suffixes = ['helm', 'chest', 'legs', 'feet', 'ring1', 'ring2', 'ear1', 'ear2', 'neck', 'belt'];
      for (const suf of suffixes) {
        const itemId = `item_pathfinder_t${matTier}_${suf}`;
        s = dispatchIntent(s, { type: 'DEV_SPAWN_ITEM', itemId, tier: rarity, quantity: 1 }, contentRegistry).state;
        const inst = s.characters[s.activeCharacterId].inventory.find((i) => i.itemId === itemId)!;
        s = dispatchIntent(s, { type: 'EQUIP_ITEM', instanceId: inst.instanceId }, contentRegistry).state;
      }
      // Also equip a 2H combat weapon to prove main_hand/off_hand stay completely free for combat weapons!
      const twoHandItemId = `item_${s.characters[s.activeCharacterId].classId}_t6_2h`;
      s = dispatchIntent(
        s,
        { type: 'DEV_SPAWN_ITEM', itemId: twoHandItemId, tier: 'epic', quantity: 1 },
        contentRegistry
      ).state;
      const thInst = s.characters[s.activeCharacterId].inventory.find((i) => i.itemId === twoHandItemId)!;
      s = dispatchIntent(s, { type: 'EQUIP_ITEM', instanceId: thInst.instanceId }, contentRegistry).state;

      if (withTools) {
        for (const toolItemId of [
          'item_t12_tool_pickaxe_t12',
          'item_t12_tool_axe_t12',
          'item_t12_tool_hammer_t12',
          'item_t12_tool_quill_t12',
        ]) {
          s = dispatchIntent(
            s,
            { type: 'DEV_SPAWN_ITEM', itemId: toolItemId, tier: rarity, quantity: 1 },
            contentRegistry
          ).state;
          const tInst = s.characters[s.activeCharacterId].inventory.find((i) => i.itemId === toolItemId)!;
          s = dispatchIntent(s, { type: 'EQUIP_TOOL', instanceId: tInst.instanceId }, contentRegistry).state;
        }
      }
      // Activate Lifeskill Loadout so Pathfinder 10pc + Tool Belt bonuses evaluate cleanly while 2H combat weapon stays preserved in combatEquipment
      s = dispatchIntent(s, { type: 'SET_ACTIVE_LOADOUT', domain: 'lifeskill' }, contentRegistry).state;
      return s.characters[s.activeCharacterId];
    };

    const chT1Common = buildPathfinderChar(1, 'common', false);
    const chT12Common = buildPathfinderChar(12, 'common', false);
    const chT12TransNoTools = buildPathfinderChar(12, 'transcendent', false);
    const chT12TransWithTools = buildPathfinderChar(12, 'transcendent', true);

    // Combat weapon remained preserved in Combat Loadout while all 10 Pathfinder slots are active in Lifeskill Loadout!
    expect(chT12TransWithTools.combatEquipment?.main_hand).toBeDefined();
    expect(Object.keys(chT12TransWithTools.toolBelt).length).toBe(4);

    // Dynamic scaling check: T1 Common < T12 Common < T12 Transcendent < T12 Transcendent + Tool Belt Master
    const bT1 = getSetSkillBonusesForCategory(chT1Common, 'gathering', contentRegistry);
    const bT12 = getSetSkillBonusesForCategory(chT12Common, 'gathering', contentRegistry);
    const bTrans = getSetSkillBonusesForCategory(chT12TransNoTools, 'gathering', contentRegistry);
    const bMaster = getSetSkillBonusesForCategory(chT12TransWithTools, 'gathering', contentRegistry);

    expect(bT1.speedPct).toBeGreaterThan(0);
    expect(bT12.speedPct).toBeGreaterThan(bT1.speedPct);
    expect(bTrans.speedPct).toBeGreaterThan(bT12.speedPct);
    expect(bMaster.speedPct).toBeGreaterThan(bTrans.speedPct);
    expect(bMaster.yieldPct).toBeGreaterThan(bTrans.yieldPct);
    expect(bMaster.qsBonus).toBeGreaterThan(bTrans.qsBonus);
    expect(bMaster.offlineEfficiencyPct).toBeGreaterThan(bTrans.offlineEfficiencyPct);

    // Unified bonus applies equally to ALL 6 non-combat categories, and NEVER to 'combat'
    for (const cat of nonCombatCategories) {
      const catBonus = getSetSkillBonusesForCategory(chT12TransWithTools, cat, contentRegistry);
      expect(catBonus.speedPct).toBeCloseTo(bMaster.speedPct, 4);
      expect(catBonus.yieldPct).toBeCloseTo(bMaster.yieldPct, 4);
      expect(catBonus.xpPct).toBeCloseTo(bMaster.xpPct, 4);
    }
    const combatBonus = getSetSkillBonusesForCategory(chT12TransWithTools, 'combat', contentRegistry);
    expect(combatBonus.speedPct).toBe(0);
    expect(combatBonus.yieldPct).toBe(0);
    expect(combatBonus.doubleCraftPct).toBe(0);

    // Summary flags Tool Belt Master Synergy accurately
    const noToolSum = calculateActiveSetBonuses(
      chT12TransNoTools.equipment,
      contentRegistry,
      chT12TransNoTools.toolBelt
    );
    const withToolSum = calculateActiveSetBonuses(
      chT12TransWithTools.equipment,
      contentRegistry,
      chT12TransWithTools.toolBelt
    );
    const noToolEntry = noToolSum.sets.find((s) => s.setId === UNIFIED_NON_COMBAT_SET_ID)!;
    const withToolEntry = withToolSum.sets.find((s) => s.setId === UNIFIED_NON_COMBAT_SET_ID)!;
    expect(noToolEntry.matchingToolEquipped).toBe(false);
    expect(withToolEntry.matchingToolEquipped).toBe(true);
    expect(withToolEntry.toolBeltSynergyCount).toBe(4);
    expect(withToolEntry.toolBeltSynergyTierAvg).toBe(12);

    // Derived stats remain finite and include unified set
    const derived = computeCharacterDerivedStats(chT12TransWithTools, contentRegistry);
    expect(Number.isFinite(derived.maxHp)).toBe(true);
    expect(derived.activeSetBonuses.sets.some((s) => s.setId === UNIFIED_NON_COMBAT_SET_ID)).toBe(true);
  });

  it('Part 2: completes T1–T12 ladders across all 16 Gathering skills, all 38 Processing skills, all 25 Tool Belt tool types, and upgrades Band 4/5 sets with 0 DAG cycles & 0 orphaned raw items', () => {
    const lint = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(lint.ok).toBe(true);
    expect(lint.issues).toEqual([]);

    // 1. All 16 Gathering skills have >= 12 actions reaching T12 (Lv 455+) with full mastery & passive coverage
    const gatheringSkills = contentRegistry.skills.all().filter((s) => s.category === 'gathering');
    expect(gatheringSkills.length).toBe(16);
    for (const sk of gatheringSkills) {
      const acts = contentRegistry.actions.all().filter((a) => a.skillId === sk.id);
      expect(acts.length).toBeGreaterThanOrEqual(12);
      const maxLv = Math.max(...acts.map((a) => a.levelReq));
      expect(maxLv).toBeGreaterThanOrEqual(450);
    }

    // 2. All 38 Processing/Artisan skills have >= 12 recipes reaching T12 (Lv 455+)
    const processingSkills = contentRegistry.skills.all().filter((s) => s.category === 'processing');
    expect(processingSkills.length).toBe(38);
    for (const sk of processingSkills) {
      const recs = contentRegistry.recipes.all().filter((r) => r.skillId === sk.id);
      expect(recs.length).toBeGreaterThanOrEqual(12);
      const maxLv = Math.max(...recs.map((r) => r.levelReq));
      expect(maxLv).toBeGreaterThanOrEqual(450);
    }

    // 3. All 25 Tool Belt tool types have T12 tools (craftable + registered)
    const toolTypes = Array.from(new Set(contentRegistry.tools.all().map((t) => t.toolType)));
    expect(toolTypes.length).toBe(25);
    for (const tt of toolTypes) {
      const maxTier = Math.max(
        ...contentRegistry.tools
          .all()
          .filter((t) => t.toolType === tt)
          .map((t) => t.tier)
      );
      expect(maxTier).toBe(12);
      const t12Tool = contentRegistry.tools.all().find((t) => t.toolType === tt && t.tier === 12)!;
      const hasRecipe = contentRegistry.recipes
        .all()
        .some((r) => r.outputs.some((o) => o.itemId === t12Tool.itemId));
      expect(hasRecipe).toBe(true);
    }

    // 4. Zero orphaned T12 raw items (every T12 raw item is consumed by at least one recipe)
    const usedInputs = new Set<string>();
    for (const rec of contentRegistry.recipes.all()) {
      for (const inp of rec.inputs) usedInputs.add(inp.itemId);
    }
    const t12RawItems = contentRegistry.items
      .all()
      .filter((i) => i.kind === 'raw' && i.id.startsWith('item_t12_'));
    expect(t12RawItems.length).toBeGreaterThan(0);
    for (const raw of t12RawItems) {
      expect(usedInputs.has(raw.id)).toBe(true);
    }

    // 5. Band 4/5 combat sets use T8 Starmetal/Bloodwood and T12 Worldstone/Aetherwood inputs
    const band4SetRecs = contentRegistry.recipes
      .all()
      .filter((r) => r.id.startsWith('rec_craft_') && r.levelReq >= 280 && r.levelReq < 430);
    const band5SetRecs = contentRegistry.recipes
      .all()
      .filter((r) => r.id.startsWith('rec_craft_') && r.levelReq >= 430);
    expect(
      band4SetRecs.some((r) =>
        r.inputs.some((i) => i.itemId === 'item_starmetal_ingot' || i.itemId === 'item_bloodwood_plank')
      )
    ).toBe(true);
    expect(
      band5SetRecs.some((r) =>
        r.inputs.some((i) => i.itemId === 'item_worldstone_ingot' || i.itemId === 'item_aetherwood_plank')
      )
    ).toBe(true);
    expect(T12_LADDER_TABLES.length).toBe(12);
  });

  it('Part 3 & 4: performs lossless 0.8.0 -> 0.9.0 migration (equipment.tool -> Tool Belt, scrapped 21-category sets -> Pathfinder preserving tier/upgrades/enchants/durability, clears stale combatState), keeps manifest strictly append-only, and runs 48h offline < 500ms', () => {
    const legacy = createInitialSaveState({ seed: 9090, skipFirstRunModal: true });
    legacy.contentVersion = '0.8.0';
    const charId = legacy.activeCharacterId;
    const ch = legacy.characters[charId];

    // Seed scrapped 0.8.0 category set gear in equipment, inventory, sharedBank, overflowStash, and legacy `equipment.tool`
    (ch.equipment as Record<string, unknown>).head = {
      instanceId: 'old_helm',
      itemId: 'item_cat_gathering_t3_helm',
      tier: 'transcendent',
      quantity: 1,
      durability: 400,
      maxDurability: 800, // 50% durability ratio
      upgradeLevel: 7,
      enchantmentIds: ['ench_haste_1'],
      locked: true,
    };
    (ch.equipment as Record<string, unknown>).tool = {
      instanceId: 'old_tool_slot',
      itemId: 'item_cat_gathering_t3_tool',
      tier: 'artifact',
      quantity: 1,
      durability: 300,
      maxDurability: 600,
      locked: true,
    };
    // Existing lower-tier pickaxe on toolBelt so higher-tier migrated tool replaces it and pushes lower-tier to inventory (ZERO loss!)
    ch.toolBelt.pickaxe = {
      instanceId: 'old_copper_pick',
      itemId: 'item_copper_pickaxe',
      tier: 'common',
      quantity: 1,
      durability: 50,
      maxDurability: 80,
      locked: false,
    };
    ch.inventory.push({
      instanceId: 'old_inv_ring',
      itemId: 'item_cat_processing_t2_ring1',
      tier: 'epic',
      quantity: 1,
      upgradeLevel: 4,
      locked: false,
    });
    legacy.sharedBank.items.push({
      instanceId: 'old_bank_belt',
      itemId: 'item_cat_magic_t1_belt',
      tier: 'rare',
      quantity: 1,
      locked: true,
    });
    legacy.overflowStash.push({
      instanceId: 'old_ovf_feet',
      itemId: 'item_cat_rogue_t2_feet',
      tier: 'uncommon',
      quantity: 1,
      locked: false,
    });
    // Also inject stale combatState while activeTask is a skill (Part 0 regression)
    const migRegion = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const realCombatState = dispatchIntent(
      createInitialSaveState({ seed: 9091, skipFirstRunModal: true }),
      { type: 'START_COMBAT', regionId: migRegion.id, enemyId: migRegion.enemyIds[0]! },
      contentRegistry
    ).state.characters[charId].combatState!;
    ch.activeTask = {
      kind: 'skill',
      targetId: 'act_chop_birch',
      label: 'Birch',
      progressTicks: 10,
      durationTicks: 30,
      cyclesCompleted: 2,
    };
    ch.combatState = structuredClone(realCombatState);
    delete (ch as { loadoutConfig?: unknown }).loadoutConfig;
    delete (ch as { combatEquipment?: unknown }).combatEquipment;
    delete (ch as { lifeskillEquipment?: unknown }).lifeskillEquipment;

    const migRes = migrateSaveState(legacy, contentRegistry);
    expect(migRes.ok).toBe(true);
    const mig = migRes.state!;
    const mCh = mig.characters[charId];

    // Content version bumped to latest (1.0.2)
    expect(mig.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(mig.contentVersion).toBe('1.1.2');

    // Legacy `equipment.tool` removed; T12 pickaxe placed into toolBelt.pickaxe, old copper pickaxe preserved in inventory
    expect('tool' in mCh.equipment).toBe(false);
    expect(mCh.toolBelt.pickaxe?.instanceId).toBe('old_tool_slot');
    expect(mCh.toolBelt.pickaxe?.itemId).toBe('item_t12_tool_pickaxe_t12');
    expect(mCh.toolBelt.pickaxe?.tier).toBe('artifact');
    expect(mCh.inventory.some((i) => i.instanceId === 'old_copper_pick')).toBe(true);

    // Equipped scrapped helm converted to Pathfinder T12 helm preserving tier, upgrades, enchants, lock & ~50% durability ratio
    expect(mCh.equipment.head?.itemId).toBe('item_pathfinder_t12_helm');
    expect(mCh.equipment.head?.tier).toBe('transcendent');
    expect(mCh.equipment.head?.upgradeLevel).toBe(7);
    expect(mCh.equipment.head?.enchantmentIds).toEqual(['ench_haste_1']);
    expect(mCh.equipment.head?.locked).toBe(true);
    expect(mCh.equipment.head?.durability).toBe(Math.round((mCh.equipment.head?.maxDurability ?? 0) * 0.5));

    // Inventory, Shared Bank, and Overflow Stash scrapped pieces converted losslessly
    expect(mCh.inventory.find((i) => i.instanceId === 'old_inv_ring')?.itemId).toBe('item_pathfinder_t6_ring1');
    expect(mig.sharedBank.items.find((i) => i.instanceId === 'old_bank_belt')?.itemId).toBe('item_pathfinder_t1_belt');
    expect(mig.overflowStash.find((i) => i.instanceId === 'old_ovf_feet')?.itemId).toBe('item_pathfinder_t6_feet');

    // Stale combatState cleared on skill task
    expect(mCh.activeTask.kind).toBe('skill');
    expect(mCh.combatState).toBeUndefined();

    // Manifest is strictly append-only with all scrapped IDs mapped via deprecatedAliases
    expect(manifestLock.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    const aliases = manifestLock.deprecatedAliases as Record<string, string>;
    for (const [oldId, newId] of Object.entries(SCRAPPED_CATEGORY_SET_ALIASES)) {
      expect(aliases[oldId]).toBe(newId);
    }

    // 48h offline catch-up with Unified Pathfinder gear + offlineEfficiencyPct stays < 500ms & save < 2MB
    let perfState = dispatchIntent(
      createInitialSaveState({ seed: 9095, skipFirstRunModal: true }),
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: UNIFIED_NON_COMBAT_SET_ID, tier: 'transcendent', autoEquip: true },
      contentRegistry
    ).state;
    perfState = dispatchIntent(
      perfState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;
    const t0 = performance.now();
    const offRes = advanceState(perfState, MAX_OFFLINE_TICKS, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(offRes.state.characters[offRes.state.activeCharacterId].skills.mining.level).toBeGreaterThan(20);
    expect(new TextEncoder().encode(JSON.stringify(offRes.state)).length).toBeLessThan(2 * 1024 * 1024);
  });
});
