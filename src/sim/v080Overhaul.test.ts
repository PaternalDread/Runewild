import { describe, expect, it } from 'vitest';
import { WORLD_TIERS } from '../content/endgame/index';
import { contentRegistry } from '../registry/contentRegistry';
import {
  AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL,
  AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL,
  getEffectiveCombatAutoCastMode,
  getMaxUnlockedAutoCastMode,
} from './combat';
import { computeSalvageOutputs } from './crafting';
import {
  PRESTIGE_MIN_ALL_SKILLS_LEVEL,
  calculatePrestigeLegacyPoints,
  evaluateWorldTierUnlock,
  getPrestigeEligibility,
  getWorldTierAccountSnapshot,
  getWorldTierDef,
} from './endgame';
import { advanceState, dispatchIntent } from './engine';
import { getTierRank } from './itemTiers';
import { migrateSaveState } from './migrations';
import {
  PASSIVE_SLOT_UNLOCK_RULES,
  isPassiveActivityUnlocked,
} from './passives';
import { isClassEarnedByProgression } from './raceClass';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import type { ItemTierId } from '../types/schema';

describe('v0.8.0 QA, Balance & UX Overhaul — Simulation Regression Suite', () => {
  it('1A: all 20 classes unlock 4 baseline abilities at Lv 1 and all 4 slots (0..3) are independently swappable', () => {
    const allClasses = contentRegistry.classes.all();
    expect(allClasses.length).toBe(20);

    for (const cls of allClasses) {
      let state = createInitialSaveState({
        seed: 8100,
        raceId: 'valeri',
        classId: cls.id,
        skipFirstRunModal: true,
      });
      const char = state.characters[state.activeCharacterId];
      const lv1Abilities = cls.coreAbilityIds
        .map((id) => contentRegistry.abilities.get(id))
        .filter((ab) => ab && ab.unlockClassLevel <= 1);
      expect(lv1Abilities.length, `${cls.id} should have >=4 Lv1 abilities`).toBeGreaterThanOrEqual(4);
      expect(char.slottedAbilityIds.length).toBe(4);

      const raceSig = contentRegistry.races.get('valeri')!.signatureAbilityId;
      state = dispatchIntent(
        state,
        { type: 'SET_SLOTTED_ABILITY', slotIndex: 3, abilityId: raceSig },
        contentRegistry
      ).state;
      expect(state.characters[state.activeCharacterId].slottedAbilityIds[3]).toBe(raceSig);

      const targetCore = lv1Abilities[0]!.id;
      state = dispatchIntent(
        state,
        { type: 'SET_SLOTTED_ABILITY', slotIndex: 2, abilityId: targetCore },
        contentRegistry
      ).state;
      expect(state.characters[state.activeCharacterId].slottedAbilityIds[2]).toBe(targetCore);
    }
  });

  it('1B: all 20 classes have starter craftable/equippable weapons and shields equip cleanly on shield-permitted classes regardless of armor weight', () => {
    const allItems = contentRegistry.items.all();
    const allRecipes = contentRegistry.recipes.all();
    const craftableItemIds = new Set(
      allRecipes.flatMap((r) => r.outputs.map((o) => o.itemId))
    );

    for (const cls of contentRegistry.classes.all()) {
      const matchingCraftableStarter = allItems.find(
        (it) =>
          it.kind === 'equipment' &&
          it.equipSlot === 'main_hand' &&
          it.weaponClass &&
          cls.allowedWeaponClasses.includes(it.weaponClass) &&
          craftableItemIds.has(it.id)
      );
      expect(
        matchingCraftableStarter,
        `${cls.id} must have at least one craftable weapon matching allowedWeaponClasses (${cls.allowedWeaponClasses.join(', ')})`
      ).toBeDefined();
    }

    const shieldItem = allItems.find(
      (it) => it.equipSlot === 'off_hand' && it.weaponClass === 'shield'
    )!;
    expect(shieldItem).toBeDefined();

    for (const classId of ['cleric', 'warrior', 'paladin', 'guardian']) {
      let state = createInitialSaveState({
        seed: 8102,
        raceId: 'valeri',
        classId,
        skipFirstRunModal: true,
      });
      const char = state.characters[state.activeCharacterId];
      char.inventory.push({
        instanceId: `test_shield_${classId}`,
        itemId: shieldItem.id,
        tier: 'common',
        quantity: 1,
        durability: shieldItem.baseDurability,
        maxDurability: shieldItem.baseDurability,
        acquiredSeq: 1,
      });
      delete char.equipment.main_hand;
      state = dispatchIntent(
        state,
        { type: 'EQUIP_ITEM', instanceId: `test_shield_${classId}` },
        contentRegistry
      ).state;
      expect(
        state.characters[state.activeCharacterId].equipment.off_hand?.itemId,
        `${classId} should equip ${shieldItem.id} in off_hand`
      ).toBe(shieldItem.id);
    }
  });

  it('1C: 100% of passive-eligible skill actions across all 150 skills have a registered PassiveDef', () => {
    const passivesByAction = new Set<string>();
    for (const p of contentRegistry.passives.all()) {
      if (p.actionId) passivesByAction.add(p.actionId);
    }
    const missing: string[] = [];
    for (const skill of contentRegistry.skills.all()) {
      for (const act of contentRegistry.actions.bySkill(skill.id)) {
        if (act.isPassiveEligible && !passivesByAction.has(act.id)) {
          missing.push(`${skill.id}:${act.id}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('1D & 1G: combat kills award combat discipline XP, Bestiary killCounts, and Account/Hero lifetime stats', () => {
    let state = createInitialSaveState({
      seed: 8105,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.inventory.push({
      instanceId: 'v080_blade',
      itemId: 'item_copper_blade',
      tier: 'uncommon',
      quantity: 1,
      durability: 80,
      maxDurability: 80,
      acquiredSeq: 1,
    });
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: 'v080_blade' }, contentRegistry).state;
    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;

    const beforeAttackXp = state.characters[charId].skills.attack.xp;
    const beforeMeleeXp = state.characters[charId].skills.melee.xp;
    const beforeDefXp = state.characters[charId].skills.defense.xp;
    const beforeConXp = state.characters[charId].skills.constitution.xp;

    const stepped = advanceState(state, 350, contentRegistry);
    state = stepped.state;
    const afterChar = state.characters[charId];

    const boarKills = state.account.codex?.killCounts.enemy_forest_boar ?? 0;
    expect(boarKills).toBeGreaterThanOrEqual(1);
    expect(state.account.stats?.totalEnemiesDefeated ?? 0).toBeGreaterThanOrEqual(boarKills);
    expect(afterChar.stats?.enemiesDefeated ?? 0).toBeGreaterThanOrEqual(boarKills);

    expect(
      afterChar.skills.attack.xp > beforeAttackXp || afterChar.skills.attack.level > 1
    ).toBe(true);
    expect(
      afterChar.skills.melee.xp > beforeMeleeXp || afterChar.skills.melee.level > 1
    ).toBe(true);
    expect(
      afterChar.skills.defense.xp > beforeDefXp || afterChar.skills.defense.level > 1
    ).toBe(true);
    expect(
      afterChar.skills.constitution.xp > beforeConXp || afterChar.skills.constitution.level > 1
    ).toBe(true);
  });

  it('1E: salvaging Rare/Epic/Artifact gear preserves rarity tier in single and bulk salvage outputs', () => {
    const tiersToTest: ItemTierId[] = ['rare', 'epic', 'artifact'];
    const bladeDef = contentRegistry.items.get('item_copper_blade')!;

    for (const tier of tiersToTest) {
      const outputs = computeSalvageOutputs(bladeDef, tier, contentRegistry);
      expect(outputs.returnedItems.length).toBeGreaterThan(0);
    }

    let state = createInitialSaveState({ seed: 8110, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    state.characters[charId].inventory.push(
      {
        instanceId: 'salv_epic_1',
        itemId: 'item_copper_blade',
        tier: 'epic',
        quantity: 1,
        durability: 60,
        maxDurability: 60,
        acquiredSeq: 1,
      },
      {
        instanceId: 'salv_rare_2',
        itemId: 'item_copper_blade',
        tier: 'rare',
        quantity: 1,
        durability: 60,
        maxDurability: 60,
        acquiredSeq: 2,
      }
    );

    // Single salvage epic blade -> returns EPIC materials
    state = dispatchIntent(
      state,
      { type: 'SALVAGE_ITEM', instanceId: 'salv_epic_1' },
      contentRegistry
    ).state;
    const epicSalvageMats = state.characters[charId].inventory.filter((i) => i.tier === 'epic');
    expect(epicSalvageMats.length).toBeGreaterThan(0);

    // Bulk salvage rare blade -> returns RARE materials
    state = dispatchIntent(
      state,
      {
        type: 'BULK_SALVAGE',
        source: 'inventory',
        filter: { tiers: ['rare'], categories: ['gear'] },
      },
      contentRegistry
    ).state;
    const rareSalvageMats = state.characters[charId].inventory.filter((i) => i.tier === 'rare');
    expect(rareSalvageMats.length).toBeGreaterThan(0);
    expect(state.account.stats?.totalItemsSalvaged ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('2: Combat Auto-Cast defaults to manual, gates Basic at Class Lv 10 and Full at Class Lv 20, and casts accordingly', () => {
    let state = createInitialSaveState({
      seed: 8120,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;

    expect(getEffectiveCombatAutoCastMode(state, state.characters[charId])).toBe('manual');
    expect(getMaxUnlockedAutoCastMode(state.characters[charId])).toBe('manual');

    // Blocked below Lv 10
    state = dispatchIntent(state, { type: 'SET_COMBAT_AUTO_CAST_MODE', mode: 'basic' }, contentRegistry).state;
    expect(getEffectiveCombatAutoCastMode(state, state.characters[charId])).toBe('manual');

    // Manual mode never auto-casts abilities during combat
    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;
    const manualRes = advanceState(state, 120, contentRegistry);
    const manualAbilityEvents = manualRes.events.filter(
      (ev) => ev.type === 'ABILITY_USED' && ev.actor === 'player'
    ).length;
    expect(manualAbilityEvents).toBe(0);
    state = manualRes.state;

    // Class Lv 10 unlocks Basic Auto, still blocks Full Auto
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_CLASS_LEVEL', classId: 'warrior', level: AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL },
      contentRegistry
    ).state;
    expect(getMaxUnlockedAutoCastMode(state.characters[charId])).toBe('basic');

    state = dispatchIntent(state, { type: 'SET_COMBAT_AUTO_CAST_MODE', mode: 'full' }, contentRegistry).state;
    expect(getEffectiveCombatAutoCastMode(state, state.characters[charId])).toBe('manual');

    state = dispatchIntent(state, { type: 'SET_COMBAT_AUTO_CAST_MODE', mode: 'basic' }, contentRegistry).state;
    expect(getEffectiveCombatAutoCastMode(state, state.characters[charId])).toBe('basic');

    // Class Lv 20 unlocks Full Auto and triggers automatic ability casts
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_CLASS_LEVEL', classId: 'warrior', level: AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL },
      contentRegistry
    ).state;
    expect(getMaxUnlockedAutoCastMode(state.characters[charId])).toBe('full');
    state = dispatchIntent(state, { type: 'SET_COMBAT_AUTO_CAST_MODE', mode: 'full' }, contentRegistry).state;
    expect(getEffectiveCombatAutoCastMode(state, state.characters[charId])).toBe('full');

    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', enemyId: 'enemy_ironcrag_golem', regionId: 'ironcrag_foothills' },
      contentRegistry
    ).state;
    const autoRes = advanceState(state, 180, contentRegistry);
    const autoAbilityCasts = autoRes.events.filter((ev) => ev.type === 'ABILITY_USED').length;
    expect(autoAbilityCasts).toBeGreaterThanOrEqual(1);
  });

  it('3: crafting with matching input rarity guarantees output >= input rarity, and Workshop station T2/T3 apply speed bonuses', () => {
    let state = createInitialSaveState({ seed: 8130, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    // Use recipe_steel_longsword (mat_steel ceiling >= 'rare') with Forge T2 & T3 Hammer
    const recipe = contentRegistry.recipes.get('recipe_steel_longsword')!;
    expect(recipe).toBeDefined();

    state.account.workshopStations.station_forge = 2;
    state.characters[charId].skills.smithing.level = 60;
    const t3Hammer = contentRegistry.tools.all().find((t) => t.toolType === 'hammer' && t.tier >= 3)!;
    expect(t3Hammer).toBeDefined();
    state.characters[charId].toolBelt.hammer = {
      instanceId: 'test_t3_hammer',
      itemId: t3Hammer.itemId,
      tier: 'rare',
      quantity: 1,
      durability: 200,
      maxDurability: 200,
      acquiredSeq: 1,
    };

    for (const inp of recipe.inputs) {
      addItemToInventory(
        state.characters[charId].inventory,
        inp.itemId,
        inp.quantity * 8,
        contentRegistry,
        undefined,
        'rare'
      );
    }

    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: recipe.id },
      contentRegistry
    ).state;
    const t1Duration = state.characters[charId].activeTask.durationTicks;
    expect(t1Duration).toBeGreaterThan(0);

    state = advanceState(state, t1Duration * 4 + 10, contentRegistry).state;

    const outItemId = recipe.outputs[0].itemId;
    const craftedItems = state.characters[charId].inventory.filter(
      (i) => i.itemId === outItemId
    );
    expect(craftedItems.length).toBeGreaterThanOrEqual(1);
    for (const crafted of craftedItems) {
      expect(getTierRank(crafted.tier)).toBeGreaterThanOrEqual(getTierRank('rare'));
    }

    // Compare Forge T1 vs T3 station speed bonus on recipe_copper_blade (40 base ticks, un-hammered)
    delete state.characters[charId].toolBelt.hammer;
    const copperRecipe = contentRegistry.recipes.get('recipe_copper_blade')!;
    for (const inp of copperRecipe.inputs) {
      addItemToInventory(state.characters[charId].inventory, inp.itemId, inp.quantity * 4, contentRegistry);
    }
    state.account.workshopStations.station_forge = 1;
    state = dispatchIntent(state, { type: 'START_CRAFTING_RECIPE', recipeId: copperRecipe.id }, contentRegistry).state;
    const forgeT1Dur = state.characters[charId].activeTask.durationTicks;

    state.account.workshopStations.station_forge = 3;
    state = dispatchIntent(state, { type: 'START_CRAFTING_RECIPE', recipeId: copperRecipe.id }, contentRegistry).state;
    const forgeT3Dur = state.characters[charId].activeTask.durationTicks;
    expect(forgeT3Dur).toBeLessThan(forgeT1Dur);
  });

  it('4: passive slots/activities & advanced classes have zero gold bypasses; Class Trial quests unlock advanced classes; Main Story chains sequentially', () => {
    for (const rule of PASSIVE_SLOT_UNLOCK_RULES) {
      expect(rule.goldCost).toBe(0);
    }

    const state0 = createInitialSaveState({ seed: 8140, skipFirstRunModal: true });
    const c0 = state0.characters[state0.activeCharacterId];
    c0.carriedGold = 999_999;
    const lumberPassive = contentRegistry.passives.get('passive_lumber_camp')!;
    expect(isPassiveActivityUnlocked(lumberPassive, c0, state0.world, state0.account)).toBe(false);

    // Advanced class cannot be unlocked via gold, unlocks via its Class Trial quest
    const paladinDef = contentRegistry.classes.get('paladin')!;
    expect(isClassEarnedByProgression(paladinDef, c0, state0.world)).toBe(false);

    const trialQuest = contentRegistry.quests.get('quest_class_trial_paladin');
    expect(trialQuest).toBeDefined();
    expect(trialQuest?.questline).toBe('class');

    c0.completedQuestIds.push(trialQuest!.id);
    expect(isClassEarnedByProgression(paladinDef, c0, state0.world)).toBe(true);

    // Main Story chain prereqs & chapter ordering
    const qOakhaven = contentRegistry.quests.get('quest_oakhaven_provisioning')!;
    const qIroncrag = contentRegistry.quests.get('quest_ironcrag_cull')!;
    const qSmeltery = contentRegistry.quests.get('quest_sunken_smeltery')!;
    const qFang = contentRegistry.quests.get('quest_fanghollow_reclamation')!;
    const qAnchor = contentRegistry.quests.get('quest_anchor_convergence')!;
    expect(qOakhaven.chapterOrder).toBe(1);
    expect(qIroncrag.chapterOrder).toBe(2);
    expect(qSmeltery.chapterOrder).toBe(3);
    expect(qSmeltery.prerequisites.some((p) => p.targetId === 'quest_ironcrag_cull')).toBe(true);
    expect(qFang.prerequisites.some((p) => p.targetId === 'quest_sunken_smeltery')).toBe(true);
    expect(qAnchor.prerequisites.some((p) => p.targetId === 'quest_fanghollow_reclamation')).toBe(true);
  });

  it('5: Account-Wide Prestige requires ALL 150 skills Lv 100+, scales LP steeply Lv 100..500, and resets all chars + Bank + Overflow while preserving permanent meta', () => {
    let state = createInitialSaveState({
      seed: 8150,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Alt Mage', raceId: 'sylvani', classId: 'mage' },
      contentRegistry
    ).state;
    const primaryId = 'char_primary';
    const altId = Object.keys(state.characters).find((id) => id !== primaryId)!;
    state = dispatchIntent(state, { type: 'SWITCH_CHARACTER', characterId: primaryId }, contentRegistry).state;

    state.account.currencies.gold = 50_000;
    addItemToInventory(state.sharedBank.items, 'item_copper_ingot', 25, contentRegistry, undefined, 'epic');
    addItemToInventory(state.overflowStash, 'item_birch_log', 40, contentRegistry, undefined, 'rare');
    state.account.workshopStations.station_forge = 3;
    state.account.masteryTracks.mast_wc_birch = { level: 12, xp: 40 };
    state.account.codex!.killCounts.enemy_forest_boar = 9;
    state.characters[altId].skills.woodcutting.level = 77;
    state.characters[altId].carriedGold = 9999;

    const primary = state.characters[primaryId];
    const allSkills = contentRegistry.skills.all();
    expect(allSkills.length).toBe(150);
    for (let i = 0; i < allSkills.length; i++) {
      primary.skills[allSkills[i].id].level = i === 0 ? 99 : PRESTIGE_MIN_ALL_SKILLS_LEVEL;
    }
    expect(getPrestigeEligibility(primary, state.account, contentRegistry).eligible).toBe(false);

    const lpByLevel: number[] = [];
    for (const lv of [100, 200, 300, 400, 500]) {
      for (const sk of allSkills) primary.skills[sk.id].level = lv;
      lpByLevel.push(calculatePrestigeLegacyPoints(primary, state.account, contentRegistry));
    }
    expect(lpByLevel[0]).toBeLessThan(lpByLevel[1]);
    expect(lpByLevel[1]).toBeLessThan(lpByLevel[2]);
    expect(lpByLevel[2]).toBeLessThan(lpByLevel[3]);
    expect(lpByLevel[3]).toBeLessThan(lpByLevel[4]);
    expect(lpByLevel[4]).toBeGreaterThanOrEqual(1800);

    for (const sk of allSkills) primary.skills[sk.id].level = 100;
    expect(getPrestigeEligibility(primary, state.account, contentRegistry).eligible).toBe(true);

    const res = dispatchIntent(state, { type: 'PERFORM_PRESTIGE' }, contentRegistry);
    state = res.state;

    expect(state.characters[primaryId].skills.woodcutting.level).toBe(1);
    expect(state.characters[altId].skills.woodcutting.level).toBe(1);
    expect(state.characters[altId].carriedGold).toBe(50);
    expect(state.sharedBank.items.length).toBe(0);
    expect(state.overflowStash.length).toBe(0);
    expect(state.account.currencies.gold).toBe(0);

    expect(state.account.legacyPoints).toBeGreaterThanOrEqual(25);
    expect(state.account.workshopStations.station_forge).toBe(3);
    expect(state.account.masteryTracks.mast_wc_birch.level).toBe(12);
    expect(state.account.codex?.killCounts.enemy_forest_boar).toBe(9);
    expect(state.account.stats?.totalPrestiges).toBe(1);
  });

  it('6: World Tiers 1-10 exist with escalating HP/DMG/Resistance and strict multi-criteria WT 6-10 gating', () => {
    expect(WORLD_TIERS.length).toBe(10);
    for (let t = 1; t <= 10; t++) {
      const wt = getWorldTierDef(t);
      expect(wt.tier).toBe(t);
      if (t > 1) {
        const prev = getWorldTierDef(t - 1);
        expect(wt.enemyHpMult).toBeGreaterThan(prev.enemyHpMult);
        expect(wt.enemyDmgMult).toBeGreaterThan(prev.enemyDmgMult);
        expect(wt.enemyResistBonus).toBeGreaterThanOrEqual(prev.enemyResistBonus);
      }
    }
    expect(getWorldTierDef(10).enemyResistBonus).toBeGreaterThanOrEqual(50);

    const wt6 = getWorldTierDef(6);
    expect(wt6.requireAllGates).toBe(true);

    const state = createInitialSaveState({ seed: 8160, skipFirstRunModal: true });
    state.account.accountLevel = 999;
    const snap = getWorldTierAccountSnapshot(state, contentRegistry);
    const evalWt6 = evaluateWorldTierUnlock(wt6, snap);
    expect(evalWt6.unlocked).toBe(false);
    expect(evalWt6.checks.length).toBeGreaterThanOrEqual(4);
  });

  it('7 & 8D: Overflow Stash supports partial claim (quantity) and direct bulk sell/salvage', () => {
    let state = createInitialSaveState({ seed: 8170, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    addItemToInventory(state.overflowStash, 'item_birch_log', 50, contentRegistry, undefined, 'common');
    addItemToInventory(state.overflowStash, 'item_copper_blade', 1, contentRegistry, undefined, 'rare');
    const logInstId = state.overflowStash.find((i) => i.itemId === 'item_birch_log')!.instanceId;

    state = dispatchIntent(
      state,
      { type: 'CLAIM_OVERFLOW_ITEM', instanceId: logInstId, destination: 'inventory', quantity: 15 },
      contentRegistry
    ).state;
    const remainingLog = state.overflowStash.find((i) => i.itemId === 'item_birch_log');
    expect(remainingLog?.quantity).toBe(35);
    const claimedLog = state.characters[charId].inventory.find((i) => i.itemId === 'item_birch_log');
    expect(claimedLog?.quantity).toBe(15);

    state = dispatchIntent(
      state,
      {
        type: 'BULK_SALVAGE',
        source: 'overflow',
        filter: { tiers: ['rare'], categories: ['gear'] },
      },
      contentRegistry
    ).state;
    expect(state.overflowStash.some((i) => i.itemId === 'item_copper_blade')).toBe(false);

    const goldBefore = state.characters[charId].carriedGold + state.account.currencies.gold;
    state = dispatchIntent(
      state,
      {
        type: 'SHOP_SELL_BULK',
        shopId: 'shop_oakhaven_outfitter',
        source: 'overflow',
        filter: { tiers: ['common'], categories: ['material'] },
      },
      contentRegistry
    ).state;
    expect(state.overflowStash.some((i) => i.itemId === 'item_birch_log')).toBe(false);
    expect(state.characters[charId].carriedGold + state.account.currencies.gold).toBeGreaterThan(
      goldBefore
    );
  });

  it('Migration (0.7.0-final -> 0.8.0), Save Size < 2MB, and 48h Offline Catch-up < 500ms', () => {
    const legacy = createInitialSaveState({ seed: 8180, skipFirstRunModal: true });
    legacy.contentVersion = '0.7.0-final';
    legacy.account.highestWorldTierUnlocked = 14;
    legacy.account.activeWorldTier = 12;
    delete (legacy.account as Partial<typeof legacy.account>).stats;
    const charId = legacy.activeCharacterId;
    delete (legacy.characters[charId] as Partial<typeof legacy.characters[string]>).combatAutoCastMode;
    delete (legacy.characters[charId] as Partial<typeof legacy.characters[string]>).stats;

    const migRes = migrateSaveState(legacy, contentRegistry);
    expect(migRes.state).toBeDefined();
    const migrated = migRes.state!;
    expect(migrated.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(migrated.contentVersion).toBe('0.8.0');
    expect(migrated.account.highestWorldTierUnlocked).toBe(10);
    expect(migrated.account.activeWorldTier).toBe(10);
    expect(migrated.account.stats).toBeDefined();
    expect(migrated.characters[charId].combatAutoCastMode).toBe('manual');
    expect(migrated.characters[charId].stats).toBeDefined();

    const bytes = new TextEncoder().encode(JSON.stringify(migrated)).length;
    expect(bytes).toBeLessThan(2 * 1024 * 1024);

    const active = dispatchIntent(
      migrated,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_wc_birch' },
      contentRegistry
    ).state;
    const t0 = performance.now();
    const offline = advanceState(active, 48 * 3600 * 10, contentRegistry);
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(offline.state.totalTicks).toBe(active.totalTicks + 48 * 3600 * 10);
  });
});
