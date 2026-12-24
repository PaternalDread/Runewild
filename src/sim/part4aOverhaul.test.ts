import { describe, expect, it } from 'vitest';
import { ASSET_MANIFEST, resolveAssetEntry } from '../assets/manifest';
import { ALL_FACTION_IDS, FACTION_VENDOR_CATALOG } from '../content/factions';
import { contentRegistry } from '../registry/contentRegistry';
import { computeCombatDerivedStats } from './combat';
import { createRecipeSnapshot, getRecipeBlockingStatus } from './crafting';
import { advanceState, dispatchIntent } from './engine';
import {
  RESPEC_CLASS_GOLD_COST,
  computeCharacterDerivedStats,
} from './inventory';
import { getBrokenEffectivenessMult, isItemBroken } from './itemTiers';
import { migrateSaveState } from './migrations';
import { addItemToInventory, computeSkillBonuses } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import type { ContentId, QuestDef } from '../types/schema';

const GATHERING_SKILL_IDS = new Set<ContentId>([
  'woodcutting',
  'mining',
  'quarrying',
  'fishing',
  'farming',
  'ranching',
  'herbalism',
  'foraging',
  'hunting',
  'trapping',
  'scavenging',
  'insect_catching',
  'spelunking',
  'salvaging',
  'diving',
  'beekeeping',
]);

describe('Pass 1 — Part 4A World Content, Class Master NPC & Core Systems Overhaul', () => {
  it('Req #1: preserves all 16 Gathering skill icons untouched and gives unique bespoke SVG icons to all 134 non-gathering skills and all 20 classes', () => {
    const skills = contentRegistry.skills.all();
    expect(skills).toHaveLength(150);

    let gatheringPreservedCount = 0;
    const nonGatheringImageKeys = new Set<string>();
    const nonGatheringPaths = new Set<string>();

    for (const sk of skills) {
      const entry = resolveAssetEntry(sk.imageKey);
      if (GATHERING_SKILL_IDS.has(sk.id)) {
        // Gathering icons stay completely untouched (existing JPGs or existing Mega-Batch 1 glyphs, never overwritten with Part 4A SVG data URIs)
        expect(entry.path.startsWith('data:image/svg+xml')).toBe(false);
        expect(entry.path.length > 0 || (entry.fallbackGlyph?.length ?? 0) > 0).toBe(true);
        gatheringPreservedCount++;
      } else {
        expect(entry.path.startsWith('data:image/svg+xml')).toBe(true);
        nonGatheringImageKeys.add(sk.imageKey);
        nonGatheringPaths.add(entry.path);
      }
    }

    expect(gatheringPreservedCount).toBe(16);
    expect(nonGatheringImageKeys.size).toBe(134);
    expect(nonGatheringPaths.size).toBe(134);

    // All 20 classes must have unique bespoke SVG crests
    const classes = contentRegistry.classes.all();
    expect(classes).toHaveLength(20);
    const classPaths = new Set<string>();
    for (const cls of classes) {
      const entry = ASSET_MANIFEST[cls.imageKey];
      expect(entry).toBeDefined();
      expect(entry.path.startsWith('data:image/svg+xml')).toBe(true);
      classPaths.add(entry.path);
    }
    expect(classPaths.size).toBe(20);
  });

  it('Req #3: applies -99% effectiveness at 0 durability without destroying equipment or tools, and restores 100% on repair', () => {
    let state = createInitialSaveState({
      seed: 4101,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];
    ch.carriedGold = 500;
    ch.skills.attack.level = 15;
    ch.skills.smithing.level = 20;

    ch.inventory.push(
      {
        instanceId: 'test_sword_dur',
        itemId: 'item_copper_blade',
        tier: 'rare',
        quantity: 1,
        durability: 80,
        maxDurability: 80,
        acquiredSeq: 1,
      },
      {
        instanceId: 'test_hammer_dur',
        itemId: 'item_iron_hammer',
        tier: 'uncommon',
        quantity: 1,
        durability: 100,
        maxDurability: 100,
        acquiredSeq: 2,
      }
    );
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: 'test_sword_dur' }).state;
    state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: 'test_hammer_dur' }).state;

    const smithAction = {
      skillId: 'smithing',
      masteryId: 'mast_smith_copper_blade',
      toolType: 'hammer',
    };
    const intactChar = state.characters[charId];
    const intactStats = computeCharacterDerivedStats(intactChar, contentRegistry);
    const intactCombat = computeCombatDerivedStats(intactChar, contentRegistry);
    const intactSkill = computeSkillBonuses(
      intactChar,
      state.account,
      smithAction,
      contentRegistry
    );
    expect(isItemBroken(intactChar.toolBelt.hammer)).toBe(false);
    expect(getBrokenEffectivenessMult(intactChar.toolBelt.hammer)).toBe(1);

    // Drop weapon & tool durability to 0 (broken, NOT destroyed)
    intactChar.equipment.main_hand!.durability = 0;
    intactChar.toolBelt.hammer!.durability = 0;

    expect(isItemBroken(intactChar.equipment.main_hand)).toBe(true);
    expect(isItemBroken(intactChar.toolBelt.hammer)).toBe(true);
    expect(getBrokenEffectivenessMult(intactChar.equipment.main_hand)).toBeCloseTo(0.01, 4);
    expect(getBrokenEffectivenessMult(intactChar.toolBelt.hammer)).toBeCloseTo(0.01, 4);

    const brokenStats = computeCharacterDerivedStats(intactChar, contentRegistry);
    const brokenCombat = computeCombatDerivedStats(intactChar, contentRegistry);
    const brokenSkill = computeSkillBonuses(
      intactChar,
      state.account,
      smithAction,
      contentRegistry
    );

    expect(intactChar.equipment.main_hand).not.toBeNull();
    expect(intactChar.toolBelt.hammer).not.toBeNull();
    expect(brokenStats.effectiveAttackPower).toBeLessThan(intactStats.effectiveAttackPower);
    expect(brokenCombat.attack).toBeLessThan(intactCombat.attack);
    expect(brokenSkill.speedPct).toBeLessThan(intactSkill.speedPct);

    // Repair broken weapon & broken tool using materials pulled from Shared Bank
    addItemToInventory(state.sharedBank.items, 'item_copper_ingot', 5, contentRegistry);
    addItemToInventory(state.sharedBank.items, 'item_iron_ingot', 5, contentRegistry);

    state = dispatchIntent(state, {
      type: 'REPAIR_EQUIPPED_ITEM',
      slot: 'main_hand',
      mode: 'workshop',
    }).state;
    state = dispatchIntent(state, {
      type: 'REPAIR_TOOL',
      toolType: 'hammer',
      mode: 'workshop',
    }).state;

    const repairedChar = state.characters[charId];
    expect(repairedChar.equipment.main_hand?.durability).toBe(
      repairedChar.equipment.main_hand?.maxDurability
    );
    expect(repairedChar.toolBelt.hammer?.durability).toBe(
      repairedChar.toolBelt.hammer?.maxDurability
    );
    expect(computeCharacterDerivedStats(repairedChar, contentRegistry).effectiveAttackPower).toBe(
      intactStats.effectiveAttackPower
    );
    expect(
      computeSkillBonuses(repairedChar, state.account, smithAction, contentRegistry).speedPct
    ).toBeCloseTo(intactSkill.speedPct, 4);
  });

  it('Req #16: draws crafting and station-building materials from Carried Bag first, then Shared Bank', () => {
    let state = createInitialSaveState({
      seed: 4102,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];
    ch.carriedGold = 500;
    state.account.workshopStations.station_smelter = 1;

    const recipe = contentRegistry.recipes.get('recipe_copper_ingot')!;
    const firstInput = recipe.inputs[0];
    addItemToInventory(ch.inventory, firstInput.itemId, 1, contentRegistry);
    for (const inp of recipe.inputs) {
      const bankQty =
        inp.itemId === firstInput.itemId ? Math.max(1, inp.quantity - 1) + 2 : inp.quantity + 2;
      addItemToInventory(state.sharedBank.items, inp.itemId, bankQty, contentRegistry);
    }

    const status = getRecipeBlockingStatus(
      recipe,
      ch,
      state.account,
      contentRegistry,
      state.sharedBank.items
    );
    expect(status.canCraft).toBe(true);
    expect(status.missingInputs).toBe(false);

    const bankCountBefore = state.sharedBank.items
      .filter((i) => i.itemId === firstInput.itemId)
      .reduce((s, i) => s + i.quantity, 0);

    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: recipe.id,
    }).state;
    const snap = createRecipeSnapshot({
      recipe,
      character: state.characters[charId],
      account: state.account,
      avgInputTierRank: 1,
      registry: contentRegistry,
    });
    state = advanceState(state, snap.durationTicks + 2, contentRegistry).state;

    const bagRem = state.characters[charId].inventory
      .filter((i) => i.itemId === firstInput.itemId)
      .reduce((s, i) => s + i.quantity, 0);
    const bankRem = state.sharedBank.items
      .filter((i) => i.itemId === firstInput.itemId)
      .reduce((s, i) => s + i.quantity, 0);
    expect(bagRem).toBe(0);
    expect(bankRem).toBeLessThan(bankCountBefore);
    expect(
      state.characters[charId].inventory.some((i) => i.itemId === recipe.outputs[0].itemId)
    ).toBe(true);
  });

  it('Req #5: supports target_item_qty stop condition in the Action Queue', () => {
    let state = createInitialSaveState({
      seed: 4103,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    state.account.unlockedAutomationIds.push('action_queue');

    // Enqueueing while idle auto-starts the head entry and transitions on target_item_qty >= 4
    state = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      kind: 'skill',
      targetId: 'act_chop_birch',
      stopCondition: { type: 'target_item_qty', itemId: 'item_birch_log', targetQty: 4 },
    }).state;
    state = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      kind: 'skill',
      targetId: 'act_mine_copper',
      stopCondition: { type: 'count', targetCount: 2 },
    }).state;

    state = advanceState(state, 500, contentRegistry).state;
    const ch = state.characters[state.activeCharacterId];
    const birchOwned =
      ch.inventory
        .filter((i) => i.itemId === 'item_birch_log')
        .reduce((s, i) => s + i.quantity, 0) +
      state.sharedBank.items
        .filter((i) => i.itemId === 'item_birch_log')
        .reduce((s, i) => s + i.quantity, 0);
    expect(birchOwned).toBeGreaterThanOrEqual(4);
    expect(ch.inventory.some((i) => i.itemId === 'item_copper_ore')).toBe(true);
  });

  it('Req #6 & #17: Class Master NPC + Class Change Rune respec & subclass switch, plus 16 core + 2x2 subclass abilities for all 20 classes', () => {
    expect(RESPEC_CLASS_GOLD_COST).toBe(0);
    const arbiter = contentRegistry.npcs.get('npc_class_master');
    expect(arbiter).toBeDefined();
    expect(arbiter?.dialogueRootId).toBe('dlg_class_master');
    expect(contentRegistry.dialogues.get('dlg_class_master')).toBeDefined();
    expect(contentRegistry.items.get('item_class_change_rune')).toBeDefined();
    expect(contentRegistry.recipes.get('rec_class_change_rune')).toBeDefined();

    let totalCore = 0;
    let totalSub = 0;
    for (const cls of contentRegistry.classes.all()) {
      expect(cls.coreAbilityIds).toHaveLength(16);
      totalCore += cls.coreAbilityIds.length;
      for (const abId of cls.coreAbilityIds) {
        expect(contentRegistry.abilities.get(abId)).toBeDefined();
      }
      expect(cls.subclasses).toHaveLength(2);
      for (const sub of cls.subclasses) {
        expect(sub.abilityIds).toHaveLength(2);
        totalSub += sub.abilityIds.length;
        for (const abId of sub.abilityIds) {
          expect(contentRegistry.abilities.get(abId)).toBeDefined();
        }
      }
    }
    expect(totalCore).toBe(320);
    expect(totalSub).toBe(80);

    let state = createInitialSaveState({
      seed: 4104,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    state.characters[charId].classLevels.warrior.level = 40;

    const blockedRespec = dispatchIntent(state, { type: 'RESPEC_CLASS', classId: 'mage' });
    expect(blockedRespec.state.characters[charId].classId).toBe('warrior');

    state = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: 'subclass_vanguard',
    }).state;
    expect(state.characters[charId].subclassId).toBe('subclass_vanguard');

    addItemToInventory(state.sharedBank.items, 'item_class_change_rune', 1, contentRegistry);
    const goldBefore = state.characters[charId].carriedGold;

    // v0.7.0: Subclass swapping is 100% FREE once unlocked (0 Runes, 0 gold)
    state = dispatchIntent(state, {
      type: 'CHANGE_SUBCLASS_WITH_RUNE',
      subclassId: 'subclass_executioner',
    }).state;
    expect(state.characters[charId].subclassId).toBe('subclass_executioner');
    expect(state.characters[charId].carriedGold).toBe(goldBefore);
    expect(state.sharedBank.items.some((i) => i.itemId === 'item_class_change_rune')).toBe(true);

    // Base Class respec still consumes 1 Class Change Rune
    state = dispatchIntent(state, { type: 'RESPEC_CLASS', classId: 'mage' }).state;
    expect(state.characters[charId].classId).toBe('mage');
    expect(state.characters[charId].classLevels.warrior.level).toBe(40);
    expect(state.sharedBank.items.some((i) => i.itemId === 'item_class_change_rune')).toBe(false);
  });

  it('Req #18: runs Combat Auto-Cast deterministically when ON vs OFF and tracks codex kill counts', () => {
    const makeCombatState = (autoCastEnabled: boolean) => {
      let s = createInitialSaveState({
        seed: 4105,
        raceId: 'dweorg',
        classId: 'warrior',
        skipFirstRunModal: true,
      });
      const ch = s.characters[s.activeCharacterId];
      ch.classLevels.warrior = { level: 20, xp: 0 };
      ch.skills.attack.level = 12;
      ch.skills.strength.level = 12;
      ch.skills.defense.level = 12;
      ch.skills.constitution.level = 12;
      ch.maxHp = 200;
      ch.hp = 200;
      s = dispatchIntent(s, {
        type: 'SET_COMBAT_AUTO_CAST_MODE',
        mode: autoCastEnabled ? 'full' : 'manual',
      }).state;
      s = dispatchIntent(s, {
        type: 'START_COMBAT',
        regionId: 'oakhaven_reach',
        enemyId: 'enemy_briar_bowman',
      }).state;
      return advanceState(s, 120, contentRegistry, { isOffline: false });
    };

    const withAuto = makeCombatState(true);
    const withoutAuto = makeCombatState(false);

    const withAutoChar = withAuto.state.characters[withAuto.state.activeCharacterId];
    const withoutAutoChar = withoutAuto.state.characters[withoutAuto.state.activeCharacterId];
    expect(withAutoChar.activeTask.kind).toBe('combat');
    expect(withAuto.events.some((e) => e.type === 'ABILITY_USED' && e.actor === 'player')).toBe(
      true
    );
    expect(
      withoutAuto.events.some((e) => e.type === 'ABILITY_USED' && e.actor === 'player')
    ).toBe(false);
    expect(
      withoutAutoChar.combatState?.summaryLog.some(
        (l) => l.kind === 'ability' && l.actor === withoutAutoChar.name
      )
    ).toBe(false);
    expect(withAuto.state.account.codex?.killCounts.enemy_briar_bowman).toBeGreaterThan(0);
  });

  it('Part 4A: validates 10 Factions, Faction Vendors, 10 Anchor Regions + Travel, 32 Lore Entries, all 9 Quest kinds, and Anchor Spine convergence', () => {
    expect(contentRegistry.factions.all()).toHaveLength(10);
    expect(ALL_FACTION_IDS).toHaveLength(10);
    for (const f of contentRegistry.factions.all()) {
      expect(Object.keys(f.relationships)).toHaveLength(10);
      expect(f.ranks.length).toBeGreaterThanOrEqual(5);
    }

    const regions = contentRegistry.regions.all();
    expect(regions.length).toBeGreaterThanOrEqual(13);
    for (const r of regions) {
      expect(r.mapCoord).toBeDefined();
      expect(r.defaultDynamicState).toBeDefined();
    }

    expect(contentRegistry.lore.all().length).toBeGreaterThanOrEqual(32);

    const questKinds = new Set<NonNullable<QuestDef['questKind']>>(
      contentRegistry.quests
        .all()
        .map((q) => q.questKind)
        .filter((k): k is NonNullable<QuestDef['questKind']> => !!k)
    );
    expect(questKinds.size).toBe(9);

    let state = createInitialSaveState({
      seed: 4106,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    state = dispatchIntent(state, {
      type: 'TRAVEL_TO_REGION',
      regionId: 'valerion_crownlands',
    }).state;
    expect(state.characters[charId].currentRegionId).toBe('valerion_crownlands');
    expect(state.world.discoveredRegionIds).toContain('valerion_crownlands');
    expect(state.account.codex?.discoveredIds).toContain('lore_region_valerion_crownlands');

    const offer = FACTION_VENDOR_CATALOG.find(
      (o) => o.factionId === 'valerian_crown' && o.minRank === 1
    )!;
    expect(offer).toBeDefined();
    state.characters[charId].factionTokens.valerian_crown = offer.tokenCost + 10;
    const buyRes = dispatchIntent(state, {
      type: 'BUY_FACTION_VENDOR_ITEM',
      factionId: offer.factionId,
      itemId: offer.itemId,
    });
    expect(buyRes.state.characters[charId].factionTokens.valerian_crown).toBe(10);
    expect(buyRes.state.characters[charId].inventory.some((i) => i.itemId === offer.itemId)).toBe(
      true
    );

    const convergenceQuest = contentRegistry.quests.get('quest_anchor_convergence')!;
    expect(convergenceQuest).toBeDefined();
    expect(convergenceQuest.worldStateEffects?.anchor_spine_complete).toBe(true);
  });

  it('Req #15 & Migration: Dev cheats (Spawn Item, Set Skill, Set All Skills, 1-20x Speed) and safe Part 3B -> 0.5.0-p4a migration + 48h offline < 500ms', () => {
    let state = createInitialSaveState({
      seed: 4107,
      raceId: 'sylvani',
      classId: 'ranger',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;

    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 99 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(20);
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 0 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(1);
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 12 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(12);

    state = dispatchIntent(state, {
      type: 'DEV_SPAWN_ITEM',
      itemId: 'item_class_change_rune',
      tier: 'rare',
      quantity: 3,
    }).state;
    expect(
      state.characters[charId].inventory
        .filter((i) => i.itemId === 'item_class_change_rune')
        .reduce((s, i) => s + i.quantity, 0)
    ).toBe(3);

    state = dispatchIntent(state, {
      type: 'DEV_SET_SKILL_LEVEL',
      skillId: 'runecrafting',
      level: 45,
    }).state;
    expect(state.characters[charId].skills.runecrafting.level).toBe(45);

    state = dispatchIntent(state, { type: 'DEV_SET_ALL_SKILLS_LEVEL', level: 25 }).state;
    expect(state.characters[charId].skills.woodcutting.level).toBe(25);
    expect(state.characters[charId].skills.attack.level).toBe(25);

    const p3bFixture = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    p3bFixture.contentVersion = '0.4.0-p3b';
    delete (p3bFixture.account as Record<string, unknown>).codex;
    delete (p3bFixture.settings as Record<string, unknown>).autoCastEnabled;
    delete (p3bFixture.settings as Record<string, unknown>).simSpeedMultiplier;

    const mig = migrateSaveState(p3bFixture, contentRegistry);
    expect(mig.ok).toBe(true);
    expect(mig.state?.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(mig.state?.account.codex).toBeDefined();
    expect(mig.state?.settings.autoCastEnabled).toBe(false);
    expect(mig.state?.characters[charId].combatAutoCastMode).toBe('manual');
    expect(mig.state?.settings.simSpeedMultiplier).toBe(1);

    const perfState = dispatchIntent(mig.state!, {
      type: 'START_COMBAT',
      regionId: 'valerion_crownlands',
      enemyId: 'enemy_crownlands_brigand',
    }).state;
    const t0 = performance.now();
    const res48h = advanceState(perfState, 1_728_000, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(res48h.state.account.codex?.killCounts.enemy_crownlands_brigand).toBeGreaterThan(100);
  });
});
