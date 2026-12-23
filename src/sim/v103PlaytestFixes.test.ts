import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import manifestLock from '../content/id-manifest.lock.json';
import { APP_VERSION } from '../components/UpdatesPanel';
import { contentRegistry } from '../registry/contentRegistry';
import { sortEnemiesForRegion } from './combat';
import {
  computeTargetTierCraftPreview,
  getEligibleTargetCraftTiers,
  getRecipeBlockingStatus,
} from './crafting';
import {
  evaluateRebirthEligibility,
  getEndgameVendorOffer,
  getEndgameVendorOfferEffectiveCost,
  getEndgameVendorRemainingStock,
} from './endgame';
import { advanceState, dispatchIntent } from './engine';
import {
  checkEquipEligibility,
  getBankExpandCost,
  getInventoryExpandCost,
} from './inventory';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  BASE_INVENTORY_SLOTS,
  MAX_INVENTORY_SLOTS,
  getCharacterMaxInventorySlots,
} from './inventoryRules';
import { migrateSaveState } from './migrations';
import { OFFLINE_MAX_TICKS } from './offlineSummary';
import { getRawTotalSkillLevel } from './passives';
import { getQuestObjectiveVerb } from './quests';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import {
  REBIRTH_TIER_RULES,
  SLOT_EXPANSION_PACK_SIZES,
  V100_VERSION,
  computeInfiniteDungeonFloorRewards,
} from './v100Formulas';

describe('Runewild v1.0.3 — Playtest Fixes, Dual Loadouts, Expandable Bags, Target Craft Rarity, OOC Regen & Economy', () => {
  it('1. stamps 1.0.3 across every version surface and migrates 1.0.2 -> 1.0.3 losslessly with strict domain isolation', () => {
    expect(packageJson.version).toBe('1.4.0');
    expect(APP_VERSION).toBe('1.4.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.0');
    expect(V100_VERSION).toBe('1.4.0');
    expect(manifestLock.contentVersion).toBe('1.4.0');

    // Construct a 1.0.2 save with mixed combat + Pathfinder gear equipped & missing v1.0.3 fields
    const v102 = createInitialSaveState({ seed: 104001, skipFirstRunModal: true });
    v102.contentVersion = '1.0.2';
    const charId = v102.activeCharacterId;
    const ch = v102.characters[charId];
    ch.carriedGold = 9999;
    ch.equipment.main_hand = {
      instanceId: 'mig_sword',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 1,
      upgradeLevel: 4,
    };
    ch.equipment.head = {
      instanceId: 'mig_pf_helm',
      itemId: 'item_pathfinder_t6_helm',
      tier: 'rare',
      quantity: 1,
      upgradeLevel: 3,
    };
    delete (ch as { maxInventorySlots?: number }).maxInventorySlots;
    delete (ch as { inventoryUpgradesPurchased?: number }).inventoryUpgradesPurchased;
    delete (ch as { combatEquipment?: unknown }).combatEquipment;
    delete (ch as { lifeskillEquipment?: unknown }).lifeskillEquipment;
    delete (v102.account as { endgameVendorPurchasesPerRebirth?: unknown })
      .endgameVendorPurchasesPerRebirth;
    v102.account.unlockedAutomationIds = ['auto_repeat'];

    const res = migrateSaveState(v102, contentRegistry);
    expect(res.ok).toBe(true);
    const mig = res.state!;
    const mCh = mig.characters[charId];

    expect(mig.contentVersion).toBe('1.4.0');
    expect(mCh.carriedGold).toBe(9999);
    expect(mCh.maxInventorySlots).toBe(BASE_INVENTORY_SLOTS);
    expect(mCh.inventoryUpgradesPurchased).toBe(0);
    expect(mig.account.endgameVendorPurchasesPerRebirth).toEqual({});
    expect(mig.account.unlockedAutomationIds).toContain(AUTO_EQUIP_AUTOMATION_ID);

    // Strict Combat vs Lifeskill isolation with ZERO item loss:
    // Sword stayed in Combat Loadout; Pathfinder helm routed cleanly into Lifeskill Loadout!
    expect(mCh.equipment.main_hand?.instanceId).toBe('mig_sword');
    expect(mCh.equipment.head).toBeNull();
    expect(mCh.combatEquipment?.main_hand?.instanceId).toBe('mig_sword');
    expect(mCh.lifeskillEquipment?.head?.instanceId).toBe('mig_pf_helm');
    expect(mCh.lifeskillEquipment?.head?.upgradeLevel).toBe(3);
  });

  it('2. Item 3: tracks Echoes of the First Lattice (item_copper_ingot) and Class Trial: Warlock (item_birch_sap) across crafting, byproducts, any rarity, bank reconciliation & party assist', () => {
    let state = createInitialSaveState({
      seed: 104002,
      classId: 'warlock',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];

    // Normalized verbs: refined item -> 'Craft', raw gatherable -> 'Gather'
    expect(getQuestObjectiveVerb({ kind: 'gather', targetId: 'item_copper_ingot' }, contentRegistry)).toBe(
      'Craft'
    );
    expect(getQuestObjectiveVerb({ kind: 'gather', targetId: 'item_birch_sap' }, contentRegistry)).toBe(
      'Gather'
    );

    // Verify Echoes of the First Lattice (quest_v1_main_01) objective is item_copper_ingot and tracks crafting of any rarity
    const echoes = contentRegistry.quests.get('quest_v1_main_01')!;
    expect(echoes).toBeDefined();
    const ingotObj = echoes.objectives.find((o) => o.targetId === 'item_copper_ingot')!;
    expect(ingotObj).toBeDefined();
    expect(getQuestObjectiveVerb(ingotObj, contentRegistry)).toBe('Craft');

    state = dispatchIntent(
      state,
      { type: 'ACCEPT_QUEST', questId: echoes.id },
      contentRegistry
    ).state;

    // Craft copper ingots in Workshop -> progresses quest immediately
    state.account.workshopStations.station_smelter = 1;
    addItemToInventory(
      state.characters[charId].inventory,
      'item_copper_ore',
      40,
      contentRegistry
    );
    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: 'recipe_copper_ingot' },
      contentRegistry
    ).state;
    state = advanceState(state, 400, contentRegistry).state;
    expect(state.characters[charId].activeQuests[echoes.id]?.[ingotObj.id] ?? 0).toBeGreaterThan(0);

    // Verify Class Trial: Warlock tracks item_birch_sap via gathering byproduct AND bank reconciliation without double-counting
    const warlockQuest = contentRegistry.quests.all().find((q) => q.unlocksClassId === 'warlock')!;
    expect(warlockQuest).toBeDefined();
    const sapObj = warlockQuest.objectives.find((o) => o.targetId === 'item_birch_sap')!;
    expect(sapObj).toBeDefined();
    // Satisfy class trial prerequisite cleanly
    state.characters[charId].completedQuestIds.push('quest_oakhaven_provisioning');

    // Pre-stock 2 birch sap in Shared Bank before accepting -> reconciles cleanly on accept without double-counting
    addItemToInventory(state.sharedBank.items, 'item_birch_sap', 2, contentRegistry, undefined, 'rare');
    state = dispatchIntent(
      state,
      { type: 'ACCEPT_QUEST', questId: warlockQuest.id },
      contentRegistry
    ).state;
    const progressAfterBank =
      state.characters[charId].activeQuests[warlockQuest.id]?.[sapObj.id] ?? 0;
    expect(progressAfterBank).toBe(Math.min(2, sapObj.requiredCount));

    // Re-running a no-op tick does NOT double-count existing bank stock
    state = advanceState(state, 10, contentRegistry).state;
    expect(state.characters[charId].activeQuests[warlockQuest.id]?.[sapObj.id]).toBe(
      progressAfterBank
    );

    // Chopping birch produces item_birch_sap as a gathering byproduct and advances the Warlock quest
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;
    state = advanceState(state, 6000, contentRegistry).state;
    const finalSapProg = state.characters[charId].activeQuests[warlockQuest.id]?.[sapObj.id] ?? 0;
    expect(finalSapProg).toBeGreaterThanOrEqual(progressAfterBank);
  });

  it('3. Item 6: supports target crafting rarity (with scaled inputs, no Poor craftable, fixed-rarity lock) and unblocks Workshop when Bag is full but Bank has space', () => {
    let state = createInitialSaveState({ seed: 104003, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];
    state.account.workshopStations.station_forge = 2;
    ch.skills.smithing = { level: 40, xp: 0 };
    const t3Hammer = contentRegistry.tools
      .all()
      .find((t) => t.toolType === 'hammer' && t.tier >= 3)!;
    ch.toolBelt.hammer = {
      instanceId: 'test_t3_hammer',
      itemId: t3Hammer.itemId,
      tier: 'common',
      quantity: 1,
      durability: 200,
      maxDurability: 200,
    };

    const swordRecipe = contentRegistry.recipes.get('recipe_steel_longsword')!;
    const eligible = getEligibleTargetCraftTiers(swordRecipe, contentRegistry);
    expect(eligible).not.toContain('poor');
    expect(eligible).toContain('common');
    expect(eligible).toContain('uncommon');
    expect(eligible).toContain('rare');

    // Poor target tier is explicitly rejected
    const poorPreview = computeTargetTierCraftPreview({
      recipe: swordRecipe,
      targetTier: 'poor',
      character: ch,
      bankItems: state.sharedBank.items,
      registry: contentRegistry,
    });
    expect(poorPreview.eligible).toBe(false);

    // Uncommon target tier scales inputs higher than Common
    const commonPreview = computeTargetTierCraftPreview({
      recipe: swordRecipe,
      targetTier: 'common',
      character: ch,
      bankItems: state.sharedBank.items,
      registry: contentRegistry,
    });
    const uncommonPreview = computeTargetTierCraftPreview({
      recipe: swordRecipe,
      targetTier: 'uncommon',
      character: ch,
      bankItems: state.sharedBank.items,
      registry: contentRegistry,
    });
    expect(uncommonPreview.materialMultiplier).toBeGreaterThan(commonPreview.materialMultiplier);
    expect(uncommonPreview.effectiveInputs[0].quantity).toBeGreaterThan(
      commonPreview.effectiveInputs[0].quantity
    );

    // Fill Carried Bag to 40/40, put recipe inputs in Shared Bank (which still has open slots) -> Workshop MUST NOT be blocked!
    for (let i = 0; i < BASE_INVENTORY_SLOTS; i++) {
      ch.inventory.push({
        instanceId: `bag_fill_${i}`,
        itemId: 'item_copper_blade',
        tier: 'common',
        quantity: 1,
        durability: 10 + (i % 60),
        maxDurability: 80,
      });
    }
    for (const inp of uncommonPreview.effectiveInputs) {
      addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 10, contentRegistry);
    }

    const status = getRecipeBlockingStatus(
      swordRecipe,
      ch,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots,
      'uncommon'
    );
    expect(status.canCraft).toBe(true);
    expect(status.inventoryFull).toBe(false);

    // Start crafting uncommon steel longsword with full bag -> output spills cleanly into Shared Bank at >= uncommon rarity!
    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: 'recipe_steel_longsword', targetTier: 'uncommon' },
      contentRegistry
    ).state;
    expect(state.characters[charId].activeTask.kind).toBe('craft');
    expect(state.characters[charId].activeTask.targetTier).toBe('uncommon');

    state = advanceState(state, 500, contentRegistry).state;
    const craftedSwords = state.sharedBank.items.filter(
      (i) => i.itemId === 'item_steel_longsword' && i.tier !== 'poor' && i.tier !== 'common'
    );
    expect(craftedSwords.length).toBeGreaterThan(0);
  });

  it('4. Item 9: sorts Hunting Grounds enemies deterministically by level asc, threat tier (common -> elite -> boss -> world_boss), then name/id across all regions', () => {
    const threatOrder: Record<string, number> = {
      common: 0,
      elite: 1,
      boss: 2,
      world_boss: 3,
    };

    for (const region of contentRegistry.regions.all()) {
      const enemies = region.enemyIds
        .map((id) => contentRegistry.enemies.get(id))
        .filter((e): e is NonNullable<typeof e> => Boolean(e));
      if (enemies.length < 2) continue;

      const sorted = sortEnemiesForRegion(enemies, contentRegistry);
      expect(sorted.length).toBe(enemies.length);

      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        expect(prev.level).toBeLessThanOrEqual(curr.level);
        if (prev.level === curr.level) {
          const prevRank = threatOrder[prev.tier ?? 'common'] ?? 0;
          const currRank = threatOrder[curr.tier ?? 'common'] ?? 0;
          expect(prevRank).toBeLessThanOrEqual(currRank);
        }
      }
    }
  });

  it('5. Item 10: expands Carried Inventory (40 -> 500 cap) and uncapped Shared Bank with +5/+10/+25/+50 packs cleanly', () => {
    expect(SLOT_EXPANSION_PACK_SIZES).toEqual([5, 10, 25, 50]);
    let state = createInitialSaveState({ seed: 104005, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    state.characters[charId].carriedGold = 50_000_000;

    expect(getCharacterMaxInventorySlots(state.characters[charId])).toBe(40);

    // Purchase +5, +10, +25, +50 packs in sequence
    for (const packSize of SLOT_EXPANSION_PACK_SIZES) {
      const beforeSlots = getCharacterMaxInventorySlots(state.characters[charId]);
      const expectedCost = getInventoryExpandCost(beforeSlots, packSize);
      const beforeGold = state.characters[charId].carriedGold;
      const res = dispatchIntent(
        state,
        { type: 'EXPAND_CARRIED_INVENTORY', packSize },
        contentRegistry
      );
      state = res.state;
      expect(getCharacterMaxInventorySlots(state.characters[charId])).toBe(
        beforeSlots + packSize
      );
      expect(state.characters[charId].carriedGold).toBe(beforeGold - expectedCost);
      expect(res.events.some((e) => e.type === 'INVENTORY_SLOTS_EXPANDED')).toBe(true);
    }

    // Expand up to hard cap 500 and verify further expansion is cleanly blocked
    while (getCharacterMaxInventorySlots(state.characters[charId]) < MAX_INVENTORY_SLOTS) {
      state = dispatchIntent(
        state,
        { type: 'EXPAND_CARRIED_INVENTORY', packSize: 50 },
        contentRegistry
      ).state;
    }
    expect(getCharacterMaxInventorySlots(state.characters[charId])).toBe(500);
    const goldAtCap = state.characters[charId].carriedGold;
    const blockedAtCap = dispatchIntent(
      state,
      { type: 'EXPAND_CARRIED_INVENTORY', packSize: 5 },
      contentRegistry
    );
    expect(getCharacterMaxInventorySlots(blockedAtCap.state.characters[charId])).toBe(500);
    expect(blockedAtCap.state.characters[charId].carriedGold).toBe(goldAtCap);

    // Shared Bank supports +5/+10/+25/+50 and remains uncapped beyond 500
    state.sharedBank.maxSlots = 500;
    const bankCost = getBankExpandCost(500, 50);
    const bankGoldBefore = state.characters[charId].carriedGold;
    state = dispatchIntent(state, { type: 'EXPAND_BANK_SLOTS', packSize: 50 }, contentRegistry).state;
    expect(state.sharedBank.maxSlots).toBe(550);
    expect(state.characters[charId].carriedGold).toBe(bankGoldBefore - bankCost);
  });

  it('6. Item 11: enforces strict Combat vs Lifeskill loadout isolation, explicit SET_ACTIVE_LOADOUT, Lv 1 unlocked Auto-Equip, and atomic Repair All', () => {
    let state = createInitialSaveState({ seed: 104006, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];
    ch.carriedGold = 5000;

    // Auto-Equip is unlocked from Lv 1 with no 250g/Lv20 gate
    expect(state.account.unlockedAutomationIds).toContain(AUTO_EQUIP_AUTOMATION_ID);

    ch.inventory.push(
      {
        instanceId: 'iso_sword',
        itemId: 'item_steel_longsword',
        tier: 'rare',
        quantity: 1,
        durability: 100,
        maxDurability: 240,
      },
      {
        instanceId: 'iso_pf_helm',
        itemId: 'item_pathfinder_t1_helm',
        tier: 'epic',
        quantity: 1,
        durability: 60,
        maxDurability: 100,
      }
    );

    // Attempting to equip Pathfinder helm explicitly into Combat tab is REJECTED
    const badEquip = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: 'iso_pf_helm', targetDomain: 'combat' },
      contentRegistry
    );
    expect(badEquip.state.characters[charId].equipment.head).toBeUndefined();

    // Equip sword into Combat tab and Pathfinder helm into Lifeskill tab (without switching active loadout)
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: 'iso_sword', targetDomain: 'combat' },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: 'iso_pf_helm', targetDomain: 'lifeskill' },
      contentRegistry
    ).state;

    expect(state.characters[charId].loadoutConfig?.activeDomain).toBe('combat');
    expect(state.characters[charId].equipment.main_hand?.instanceId).toBe('iso_sword');
    expect(state.characters[charId].equipment.head).toBeUndefined();
    expect(state.characters[charId].lifeskillEquipment?.head?.instanceId).toBe('iso_pf_helm');

    // Explicit SET_ACTIVE_LOADOUT switches active equipment cleanly while preserving Combat tab
    const swapRes = dispatchIntent(
      state,
      { type: 'SET_ACTIVE_LOADOUT', domain: 'lifeskill' },
      contentRegistry
    );
    state = swapRes.state;
    expect(swapRes.events.some((e) => e.type === 'ACTIVE_LOADOUT_CHANGED')).toBe(true);
    expect(state.characters[charId].loadoutConfig?.activeDomain).toBe('lifeskill');
    expect(state.characters[charId].equipment.head?.instanceId).toBe('iso_pf_helm');
    expect(state.characters[charId].equipment.main_hand).toBeUndefined();
    expect(state.characters[charId].combatEquipment?.main_hand?.instanceId).toBe('iso_sword');

    // Atomic Repair All Gear repairs equipped gear cleanly
    const repairRes = dispatchIntent(
      state,
      { type: 'REPAIR_ALL_GEAR' },
      contentRegistry
    );
    expect(repairRes.state.characters[charId].equipment.head?.durability).toBe(
      repairRes.state.characters[charId].equipment.head?.maxDurability
    );
  });

  it('7. Item 12: regenerates HP deterministically out of combat (1-tick === multi-tick parity), pauses during combat/death, and works during offline catch-up', () => {
    const base = createInitialSaveState({ seed: 104007, skipFirstRunModal: true });
    const charId = base.activeCharacterId;
    base.characters[charId].maxHp = 200;
    base.characters[charId].hp = 40;

    // 1. Out of combat (idle): 1-tick stepping matches batched multi-tick jump bit-for-bit
    let stepped = structuredClone(base);
    for (let i = 0; i < 60; i++) {
      stepped = advanceState(stepped, 1, contentRegistry).state;
    }
    const batched = advanceState(structuredClone(base), 60, contentRegistry).state;
    expect(stepped.characters[charId].hp).toBeGreaterThan(40);
    expect(stepped.characters[charId].hp).toBe(batched.characters[charId].hp);

    // 2. Offline catch-up also heals out-of-combat character to full HP
    const offlineHealed = advanceState(structuredClone(base), 600, contentRegistry, {
      isOffline: true,
    }).state;
    expect(offlineHealed.characters[charId].hp).toBe(200);

    // 3. Dead character (hp === 0) does NOT regen passively
    const dead = structuredClone(base);
    dead.characters[charId].hp = 0;
    const afterDead = advanceState(dead, 100, contentRegistry).state;
    expect(afterDead.characters[charId].hp).toBe(0);

    // 4. Active combat pauses OOC regen (character does not get free OOC ticks while fighting)
    const inCombat = dispatchIntent(
      structuredClone(base),
      { type: 'START_COMBAT', regionId: 'oakhaven_reach', enemyId: 'enemy_briar_wolf' },
      contentRegistry
    ).state;
    inCombat.characters[charId].hp = 40;
    const afterCombatTick = advanceState(inCombat, 1, contentRegistry).state;
    expect(afterCombatTick.characters[charId].hp).toBeLessThanOrEqual(40);
  });

  it('8. Item 13: gates Rebirth Tiers 1 / 2 / 3 on Total Skill Levels (7,500 / 15,000 / 30,000)', () => {
    expect(REBIRTH_TIER_RULES[1].minTotalSkillLevel).toBe(7_500);
    expect(REBIRTH_TIER_RULES[2].minTotalSkillLevel).toBe(15_000);
    expect(REBIRTH_TIER_RULES[3].minTotalSkillLevel).toBe(30_000);

    const state = createInitialSaveState({ seed: 104008, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    state.account.accountLevel = 120;

    const allSkills = contentRegistry.skills.all();
    const byCat = new Map<string, string[]>();
    for (const sk of allSkills) {
      const list = byCat.get(sk.category) ?? [];
      list.push(sk.id);
      byCat.set(sk.category, list);
    }

    // Helper: set N skills per category to Lv 100, and remaining skills to `baseLv`
    const setLevels = (perCatAt100: number, baseLv: number) => {
      for (const sk of allSkills) {
        ch.skills[sk.id] = { level: baseLv, xp: 0 };
      }
      for (const ids of byCat.values()) {
        for (let i = 0; i < Math.min(perCatAt100, ids.length); i++) {
          ch.skills[ids[i]] = { level: 100, xp: 0 };
        }
      }
    };

    // T1: >= 3/cat at Lv 100 (21 skills = 2,100), remaining 129 at Lv 41 -> Total = 7,389 (< 7,500) -> T1 ineligible!
    setLevels(3, 41);
    expect(getRawTotalSkillLevel(ch)).toBeLessThan(7_500);
    expect(evaluateRebirthEligibility(state, 1, contentRegistry).eligible).toBe(false);

    // Raise remaining 129 to Lv 42 -> Total = 7,518 (>= 7,500) -> T1 eligible, T2 ineligible!
    setLevels(3, 42);
    expect(getRawTotalSkillLevel(ch)).toBeGreaterThanOrEqual(7_500);
    expect(evaluateRebirthEligibility(state, 1, contentRegistry).eligible).toBe(true);
    expect(evaluateRebirthEligibility(state, 2, contentRegistry).eligible).toBe(false);

    // T2: 10/cat at Lv 100 (70 skills = 7,000), remaining 80 at Lv 99 -> Total = 14,920 (< 15,000) -> T2 ineligible!
    setLevels(10, 99);
    expect(getRawTotalSkillLevel(ch)).toBeLessThan(15_000);
    expect(evaluateRebirthEligibility(state, 2, contentRegistry).eligible).toBe(false);

    // Set all 150 skills to Lv 100 -> Total = 15,000 -> T2 eligible, T3 ineligible (needs 30,000)!
    for (const sk of allSkills) {
      ch.skills[sk.id] = { level: 100, xp: 0 };
    }
    expect(getRawTotalSkillLevel(ch)).toBe(15_000);
    expect(evaluateRebirthEligibility(state, 2, contentRegistry).eligible).toBe(true);
    expect(evaluateRebirthEligibility(state, 3, contentRegistry).eligible).toBe(false);

    // Set all 150 skills to Lv 200 -> Total = 30,000 -> T3 eligible!
    for (const sk of allSkills) {
      ch.skills[sk.id] = { level: 200, xp: 0 };
    }
    expect(getRawTotalSkillLevel(ch)).toBe(30_000);
    expect(evaluateRebirthEligibility(state, 3, contentRegistry).eligible).toBe(true);
  });

  it('9. Item 14: applies Infinite Dungeon diminishing returns & party damping, and enforces Endgame Vendor escalating cost & per-Rebirth caps that reset on Rebirth', () => {
    const f10Solo = computeInfiniteDungeonFloorRewards({ floor: 10, isBossFloor: true, partySize: 1 });
    const f100Solo = computeInfiniteDungeonFloorRewards({ floor: 100, isBossFloor: true, partySize: 1 });
    const f500Solo = computeInfiniteDungeonFloorRewards({ floor: 500, isBossFloor: true, partySize: 1 });
    const f100Party = computeInfiniteDungeonFloorRewards({ floor: 100, isBossFloor: true, partySize: 6 });

    expect(f100Solo.resonanceBase).toBeGreaterThan(f10Solo.resonanceBase);
    // Hard cap prevents runaway Resonance/Shard printing at extreme floors
    expect(f500Solo.resonanceBase).toBeLessThanOrEqual(42);
    expect(f500Solo.relicShardsBase).toBeLessThanOrEqual(20);
    // Party damping reduces raw per-floor currency compared to solo
    expect(f100Party.resonanceBase).toBeLessThan(f100Solo.resonanceBase);

    // Endgame Vendor escalating cost & per-Rebirth cap (offer_resonance_tome: cap 10, +35% escalation)
    let state = createInitialSaveState({ seed: 104009, skipFirstRunModal: true });
    state.account.currencies.resonance = 10_000;
    const offer = getEndgameVendorOffer('offer_resonance_tome')!;
    expect(offer).toBeDefined();
    expect(offer.maxPurchasesPerRebirth).toBe(10);

    const firstCost = getEndgameVendorOfferEffectiveCost(offer, state.account);
    const firstStock = getEndgameVendorRemainingStock(offer, state.account)!;
    state = dispatchIntent(
      state,
      { type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: offer.id },
      contentRegistry
    ).state;

    const secondCost = getEndgameVendorOfferEffectiveCost(offer, state.account);
    expect(secondCost).toBeGreaterThan(firstCost);
    expect(getEndgameVendorRemainingStock(offer, state.account)).toBe(firstStock - 1);

    // Buy remaining stock up to cap, then verify next purchase is blocked
    while ((getEndgameVendorRemainingStock(offer, state.account) ?? 0) > 0) {
      state.account.currencies.resonance = 100_000;
      state = dispatchIntent(
        state,
        { type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: offer.id },
        contentRegistry
      ).state;
    }
    expect(getEndgameVendorRemainingStock(offer, state.account)).toBe(0);
    const resBeforeBlocked = state.account.currencies.resonance;
    const blockedBuy = dispatchIntent(
      state,
      { type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: offer.id },
      contentRegistry
    );
    expect(blockedBuy.state.account.currencies.resonance).toBe(resBeforeBlocked);

    // Performing a Rebirth (satisfy T1: Account Lv 60+, >= 3/cat at Lv 100+, Total >= 7,500) resets per-Rebirth vendor caps & costs cleanly
    state.account.accountLevel = 60;
    for (const sk of contentRegistry.skills.all()) {
      state.characters[state.activeCharacterId].skills[sk.id] = { level: 100, xp: 0 };
    }
    const rebirthed = dispatchIntent(
      state,
      { type: 'PERFORM_REBIRTH', tier: 1 },
      contentRegistry
    ).state;
    expect(rebirthed.account.endgameVendorPurchasesPerRebirth).toEqual({});
    expect(getEndgameVendorRemainingStock(offer, rebirthed.account)).toBe(firstStock);
    expect(getEndgameVendorOfferEffectiveCost(offer, rebirthed.account)).toBe(firstCost);
  });

  it('10. Item 15 & Perf: removes armor-weight/metal locks while preserving weapon/shield locks, and completes 48h offline < 500ms with save < 2MB', () => {
    const mageState = createInitialSaveState({
      seed: 103010,
      raceId: 'lumen',
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const mage = mageState.characters[mageState.activeCharacterId];
    const heavyCuirass = contentRegistry.items.get('item_iron_cuirass')!;
    const sword = contentRegistry.items.get('item_copper_blade')!;
    const shield = contentRegistry.items.get('item_wooden_buckler')!;

    // Armor-weight & Lumen Small Stature heavy armor restrictions removed
    expect(
      checkEquipEligibility(
        heavyCuirass,
        { instanceId: 'arm_1', itemId: heavyCuirass.id, tier: 'common', quantity: 1 },
        mage,
        contentRegistry
      ).canEquip
    ).toBe(true);

    // Weapon-class & Shield class locks remain enforced
    expect(
      checkEquipEligibility(
        sword,
        { instanceId: 'sw_1', itemId: sword.id, tier: 'common', quantity: 1 },
        mage,
        contentRegistry
      ).canEquip
    ).toBe(false);
    expect(
      checkEquipEligibility(
        shield,
        { instanceId: 'sh_1', itemId: shield.id, tier: 'common', quantity: 1 },
        mage,
        contentRegistry
      ).canEquip
    ).toBe(false);

    // 48h offline perf < 500ms & save size < 2MB
    let perfState = dispatchIntent(
      mageState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;
    const t0 = performance.now();
    perfState = advanceState(perfState, OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    }).state;
    const elapsedMs = performance.now() - t0;
    const saveBytes = Buffer.byteLength(JSON.stringify(perfState), 'utf8');

    expect(elapsedMs).toBeLessThan(500);
    expect(saveBytes).toBeLessThan(2 * 1024 * 1024);
  });
});
