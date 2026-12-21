import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import { unlockPassivesForTesting } from './passives';
import { computeShopSellPrice } from './inventory';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  AUTO_EQUIP_UNLOCK_REQUIREMENTS,
  BASE_INVENTORY_SLOTS,
  BULK_FILTER_PRESETS,
  GEAR_MAX_STACK,
  STACKABLE_MAX_STACK,
  computeItemStackKey,
  previewBulkSell,
  routeItemWithSpillover,
} from './inventoryRules';
import { migrateSaveState } from './migrations';
import { OFFLINE_MAX_TICKS, computeOfflineSummary } from './offlineSummary';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';
import type { ItemInstance, ItemTierId, SaveState, SimEvent } from '../types/schema';

function fillCarriedBagToCap(
  state: SaveState,
  slots = BASE_INVENTORY_SLOTS,
  locked = false
): void {
  const char = state.characters[state.activeCharacterId];
  char.inventory = [];
  for (let i = 0; i < slots; i++) {
    // Unique upgraded blades so each occupies exactly 1 slot and never merges with incoming items
    char.inventory.push({
      instanceId: `filler_${i}`,
      itemId: 'item_copper_blade',
      tier: 'common',
      quantity: 1,
      durability: 10 + (i % 45),
      maxDurability: 60,
      upgradeLevel: i + 1,
      ...(locked ? { locked: true } : {}),
    });
  }
}

function fillSharedBankToCap(state: SaveState): void {
  state.sharedBank.items = [];
  for (let i = 0; i < state.sharedBank.maxSlots; i++) {
    state.sharedBank.items.push({
      instanceId: `bank_filler_${i}`,
      itemId: 'item_copper_blade',
      tier: 'common',
      quantity: 1,
      durability: 10 + (i % 45),
      maxDurability: 60,
      upgradeLevel: 1000 + i,
    });
  }
}

describe('Inventory Patch A–F: Canonical Stacking, 40-Slot Cap, Spillover, Bulk Sell/Salvage & Auto-Equip', () => {
  it('A1: canonically stacks materials/consumables infinitely in 1 slot and identical pristine gear/tools up to 20 while isolating damaged/modified gear', () => {
    const state = createInitialSaveState({ seed: 9101 });
    const char = state.characters.char_primary;

    // 1. Stackables (materials/consumables) merge infinitely in a single slot per itemId|tier
    expect(STACKABLE_MAX_STACK).toBe(Number.MAX_SAFE_INTEGER);
    addItemToInventory(char.inventory, 'item_copper_ore', 3209, contentRegistry, undefined, 'common');
    addItemToInventory(char.inventory, 'item_copper_ore', 15000, contentRegistry, undefined, 'common');
    const oreStacks = char.inventory.filter((i) => i.itemId === 'item_copper_ore');
    expect(oreStacks).toHaveLength(1);
    expect(oreStacks[0].quantity).toBe(18209);

    // 2. Identical pristine gear merges up to 20 per slot
    addItemToInventory(char.inventory, 'item_steel_longsword', 25, contentRegistry, undefined, 'common');
    const pristineSwords = char.inventory.filter((i) => i.itemId === 'item_steel_longsword');
    expect(pristineSwords).toHaveLength(2);
    expect(pristineSwords[0].quantity).toBe(GEAR_MAX_STACK);
    expect(pristineSwords[1].quantity).toBe(5);

    // 3. Damaged, enchanted, upgraded, or unique-effect gear never merges with pristine
    const basePristine = pristineSwords[0];
    const damaged: ItemInstance = {
      instanceId: 'dmg_1',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 1,
      durability: 45,
      maxDurability: 240,
    };
    const enchanted: ItemInstance = {
      instanceId: 'ench_1',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 1,
      durability: 240,
      maxDurability: 240,
      enchantmentIds: ['ench_ember', 'ench_keen'],
    };
    const upgraded: ItemInstance = {
      instanceId: 'upg_1',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 1,
      durability: 240,
      maxDurability: 240,
      upgradeLevel: 2,
    };
    const uniqueFx: ItemInstance = {
      instanceId: 'ufx_1',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 1,
      durability: 240,
      maxDurability: 240,
      uniqueEffectId: 'fx_runewild_spark',
    };

    const keys = new Set([
      computeItemStackKey(basePristine, contentRegistry),
      computeItemStackKey(damaged, contentRegistry),
      computeItemStackKey(enchanted, contentRegistry),
      computeItemStackKey(upgraded, contentRegistry),
      computeItemStackKey(uniqueFx, contentRegistry),
    ]);
    expect(keys.size).toBe(5);

    // Compact action merges scattered pristine stacks in both Bag and Bank without touching modified gear
    char.inventory.push(damaged, enchanted, upgraded, uniqueFx);
    char.inventory.push({
      instanceId: 'loose_pristine_1',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 3,
      durability: 240,
      maxDurability: 240,
    });
    const merged = dispatchIntent(state, { type: 'MERGE_INVENTORY_STACKS' }).state;
    const afterSwords = merged.characters.char_primary.inventory.filter(
      (i) => i.itemId === 'item_steel_longsword'
    );
    // 28 pristine -> 2 stacks (20 + 8) + 4 modified = 6 stacks total
    expect(afterSwords).toHaveLength(6);
    expect(afterSwords.reduce((s, i) => s + i.quantity, 0)).toBe(32);

    // Bank compaction merges massive material counts into 1 single stack
    merged.sharedBank.items.push(
      { instanceId: 'b1', itemId: 'item_birch_log', tier: 'common', quantity: 5000 },
      { instanceId: 'b2', itemId: 'item_birch_log', tier: 'common', quantity: 7500 }
    );
    const mergedBank = dispatchIntent(merged, { type: 'MERGE_BANK_STACKS' }).state;
    const bankLogs = mergedBank.sharedBank.items.filter((i) => i.itemId === 'item_birch_log');
    expect(bankLogs).toHaveLength(1);
    expect(bankLogs[0].quantity).toBe(12500);
  });

  it('A2: legacy migration auto-compacts 3,209 unstacked swords to 161 stacks (20/slot) and 3,209 materials to 1 stack with zero item loss', () => {
    // 1. 3,209 scattered copper ore -> 1 single stack with zero overflow
    const matLegacy = createInitialSaveState({ seed: 91020 });
    const matChar = matLegacy.characters.char_primary;
    matChar.inventory = [];
    for (let i = 0; i < 3209; i++) {
      matChar.inventory.push({
        instanceId: `legacy_ore_${i}`,
        itemId: 'item_copper_ore',
        tier: 'common',
        quantity: 1,
      });
    }
    const matMig = migrateSaveState(matLegacy, contentRegistry);
    expect(matMig.ok).toBe(true);
    expect(matMig.state!.characters.char_primary.inventory).toHaveLength(1);
    expect(matMig.state!.characters.char_primary.inventory[0].quantity).toBe(3209);
    expect(matMig.state!.overflowStash).toHaveLength(0);
    expect(Boolean(matMig.state!.account.needsOverflowResolutionModal)).toBe(false);

    // 2. 3,209 unstacked pristine swords -> 160 stacks of 20 + 1 stack of 9 = 161 stacks total
    const legacy = createInitialSaveState({ seed: 9102 });
    const char = legacy.characters.char_primary;
    char.inventory = [];
    for (let i = 0; i < 3209; i++) {
      char.inventory.push({
        instanceId: `legacy_sword_${i}`,
        itemId: 'item_steel_longsword',
        tier: 'common',
        quantity: 1,
        durability: 240,
        maxDurability: 240,
      });
    }

    const migratedResult = migrateSaveState(legacy, contentRegistry);
    expect(migratedResult.ok).toBe(true);
    const migrated = migratedResult.state!;
    const afterChar = migrated.characters.char_primary;

    // 40 Carried + 50 Bank + 71 Overflow = 161 stacks, total quantity 3,209 (ZERO LOSS!)
    expect(afterChar.inventory.length).toBe(BASE_INVENTORY_SLOTS);
    expect(migrated.sharedBank.items.length).toBe(migrated.sharedBank.maxSlots);
    expect(migrated.overflowStash.length).toBe(161 - BASE_INVENTORY_SLOTS - migrated.sharedBank.maxSlots);

    const totalQty =
      afterChar.inventory.reduce((s, i) => s + i.quantity, 0) +
      migrated.sharedBank.items.reduce((s, i) => s + i.quantity, 0) +
      migrated.overflowStash.reduce((s, i) => s + i.quantity, 0);
    expect(totalQty).toBe(3209);
    expect(migrated.account.needsOverflowResolutionModal).toBe(true);

    // Dismissing the one-time modal clears the flag
    const dismissed = dispatchIntent(migrated, { type: 'DISMISS_OVERFLOW_MODAL' }).state;
    expect(dismissed.account.needsOverflowResolutionModal).toBe(false);
  });

  it('B: enforces hard 40-slot Carried Inventory cap with atomic pre-checks (zero loss on craft, salvage, split, buy, withdraw, unequip, quest reward)', () => {
    const state = createInitialSaveState({ seed: 9103 });
    state.account.workshopStations.station_smelter = 1;
    state.characters.char_primary.carriedGold = 500;
    fillCarriedBagToCap(state, BASE_INVENTORY_SLOTS);

    // Put a stack of 10 copper ore into slot 39 so total slots == 40
    state.characters.char_primary.inventory[39] = {
      instanceId: 'ore_slot',
      itemId: 'item_copper_ore',
      tier: 'common',
      quantity: 10,
    };

    // 1. Craft succeeds when Shared Bank has space (v1.0.3 Item 6), and blocks only when BOTH bag & bank are full
    const stateBankFull = structuredClone(state);
    while (stateBankFull.sharedBank.items.length < stateBankFull.sharedBank.maxSlots) {
      stateBankFull.sharedBank.items.push({
        instanceId: `bank_fill_${stateBankFull.sharedBank.items.length}`,
        itemId: 'item_steel_longsword',
        tier: 'common',
        quantity: 1,
        durability: 10 + (stateBankFull.sharedBank.items.length % 90),
        maxDurability: 240,
      });
    }
    const craftBlocked = dispatchIntent(stateBankFull, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_ingot',
    });
    expect(craftBlocked.state).toBe(stateBankFull);
    expect(craftBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);
    expect(
      craftBlocked.state.characters.char_primary.inventory.find((i) => i.instanceId === 'ore_slot')?.quantity
    ).toBe(10);

    // 2. Stack split blocked cleanly at 40/40
    const splitBlocked = dispatchIntent(state, {
      type: 'SPLIT_ITEM_STACK',
      instanceId: 'ore_slot',
      splitQty: 5,
      target: 'inventory',
    });
    expect(splitBlocked.state).toBe(state);
    expect(splitBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // 3. Shop buy blocked cleanly without losing gold
    const buyBlocked = dispatchIntent(state, {
      type: 'SHOP_BUY',
      shopId: 'shop_oakhaven_outfitter',
      itemId: 'item_wooden_buckler',
      tier: 'common',
      quantity: 1,
    });
    expect(buyBlocked.state).toBe(state);
    expect(buyBlocked.state.characters.char_primary.carriedGold).toBe(500);
    expect(buyBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // 4. Bank withdraw blocked cleanly without losing bank item
    state.sharedBank.items.push({
      instanceId: 'bank_log_1',
      itemId: 'item_oak_log',
      tier: 'common',
      quantity: 5,
    });
    const withdrawBlocked = dispatchIntent(state, {
      type: 'WITHDRAW_FROM_BANK',
      instanceId: 'bank_log_1',
    });
    expect(withdrawBlocked.state).toBe(state);
    expect(withdrawBlocked.state.sharedBank.items).toHaveLength(1);
    expect(withdrawBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // 5. Unequip blocked cleanly without losing equipped weapon
    state.characters.char_primary.equipment.main_hand = {
      instanceId: 'eq_wep_1',
      itemId: 'item_bronze_blade',
      tier: 'uncommon',
      quantity: 1,
      durability: 100,
      maxDurability: 100,
    };
    const unequipBlocked = dispatchIntent(state, {
      type: 'UNEQUIP_SLOT',
      slot: 'main_hand',
      isToolSlot: false,
    });
    expect(unequipBlocked.state).toBe(state);
    expect(unequipBlocked.state.characters.char_primary.equipment.main_hand?.instanceId).toBe('eq_wep_1');
    expect(unequipBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // 6. Salvage of stacked gear (qty 2 -> still occupies slot, return materials need new slot) blocked cleanly
    state.characters.char_primary.inventory[38] = {
      instanceId: 'sword_stack_2',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 2,
      durability: 240,
      maxDurability: 240,
    };
    const salvageBlocked = dispatchIntent(state, {
      type: 'SALVAGE_ITEM',
      instanceId: 'sword_stack_2',
      quantity: 1,
    });
    expect(salvageBlocked.state).toBe(state);
    expect(salvageBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);

    // 7. Quest reward turn-in blocked cleanly at 40/40 without losing quest completion state
    const qDef = contentRegistry.quests.get('quest_oakhaven_provisioning')!;
    const qAccepted = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: qDef.id,
    }).state;
    const progressMap: Record<string, number> = {};
    for (const obj of qDef.objectives) {
      progressMap[obj.id] = obj.requiredCount;
    }
    qAccepted.characters.char_primary.activeQuests[qDef.id] = progressMap;
    const questBlocked = dispatchIntent(qAccepted, {
      type: 'COMPLETE_QUEST',
      questId: qDef.id,
    });
    expect(questBlocked.state).toBe(qAccepted);
    expect(questBlocked.state.characters.char_primary.completedQuestIds).not.toContain(qDef.id);
    expect(questBlocked.events.some((e) => e.type === 'INVENTORY_FULL_BLOCKED')).toBe(true);
  });

  it('C & D: Spillover Chain (Bag -> Bank -> Overflow Stash), Auto-Actions When Full, Claim & Discard', () => {
    const state = createInitialSaveState({ seed: 9104 });
    const char = state.characters.char_primary;
    fillCarriedBagToCap(state, BASE_INVENTORY_SLOTS);

    // 1. Bag full -> spills to Shared Bank
    const ev1: SimEvent[] = [];
    const r1 = routeItemWithSpillover({
      state,
      character: char,
      spec: { itemId: 'item_iron_ore', tier: 'common', quantity: 5 },
      source: 'combat',
      registry: contentRegistry,
      events: ev1,
    });
    expect(r1.toBank).toBe(5);
    expect(r1.toOverflow).toBe(0);
    expect(state.sharedBank.items.some((i) => i.itemId === 'item_iron_ore' && i.quantity === 5)).toBe(true);

    // 2. Both Bag & Bank full -> spills to Overflow Stash (ZERO ITEM LOSS)
    fillSharedBankToCap(state);
    const ev2: SimEvent[] = [];
    const r2 = routeItemWithSpillover({
      state,
      character: char,
      spec: { itemId: 'item_coal', tier: 'common', quantity: 7 },
      source: 'combat',
      registry: contentRegistry,
      events: ev2,
    });
    expect(r2.toOverflow).toBe(7);
    expect(state.overflowStash.some((i) => i.itemId === 'item_coal' && i.quantity === 7)).toBe(true);
    expect(ev2.some((e) => e.type === 'ITEM_SPILLED' && e.destination === 'overflow')).toBe(true);

    // 3. Auto-Actions When Full: autoDiscardPoorLoot
    state.settings.autoDiscardPoorLoot = true;
    const ev3: SimEvent[] = [];
    const r3 = routeItemWithSpillover({
      state,
      character: char,
      spec: { itemId: 'item_birch_log', tier: 'poor', quantity: 3 },
      source: 'combat',
      registry: contentRegistry,
      events: ev3,
    });
    expect(r3.autoDiscarded).toBe(3);
    expect(ev3.some((e) => e.type === 'ITEM_AUTO_ACTION' && e.action === 'discarded')).toBe(true);

    // 4. Auto-Actions When Full: autoSellJunkWhenFull
    state.settings.autoDiscardPoorLoot = false;
    state.settings.autoSellJunkWhenFull = true;
    const goldBefore = char.carriedGold;
    const ev4: SimEvent[] = [];
    const r4 = routeItemWithSpillover({
      state,
      character: char,
      spec: { itemId: 'item_charred_scraps', tier: 'poor', quantity: 4 },
      source: 'combat',
      registry: contentRegistry,
      events: ev4,
    });
    expect(r4.autoSoldGold).toBeGreaterThan(0);
    expect(char.carriedGold).toBeGreaterThan(goldBefore);
    expect(ev4.some((e) => e.type === 'ITEM_AUTO_ACTION' && e.action === 'auto_sold')).toBe(true);

    // 5. Manual DISCARD_ITEM frees a slot, then CLAIM_ALL_OVERFLOW moves coal into Carried Bag
    const discarded = dispatchIntent(state, {
      type: 'DISCARD_ITEM',
      source: 'inventory',
      instanceId: char.inventory[0].instanceId,
    });
    expect(discarded.state.characters.char_primary.inventory.length).toBe(BASE_INVENTORY_SLOTS - 1);
    expect(discarded.events.some((e) => e.type === 'ITEM_DISCARDED')).toBe(true);

    const claimed = dispatchIntent(discarded.state, { type: 'CLAIM_ALL_OVERFLOW' }).state;
    expect(claimed.overflowStash).toHaveLength(0);
    expect(
      claimed.characters.char_primary.inventory.some((i) => i.itemId === 'item_coal' && i.quantity === 7)
    ).toBe(true);
  });

  it('C2: 48h offline at cap keeps combat running via spillover, pauses full passives, reports in OfflineSummary, and finishes < 500ms', () => {
    let state = createInitialSaveState({ seed: 9105 });
    const char = state.characters.char_primary;
    char.skills.attack = { level: 55, xp: 0 };
    char.skills.strength = { level: 55, xp: 0 };
    char.skills.defense = { level: 55, xp: 0 };
    char.skills.constitution = { level: 55, xp: 0 };
    char.equipment.main_hand = {
      instanceId: 'c2_steel_sword',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 1,
      durability: 360,
      maxDurability: 360,
    };
    char.hp = 900;
    char.maxHp = 900;
    fillCarriedBagToCap(state, BASE_INVENTORY_SLOTS);
    fillSharedBankToCap(state);

    // Assign passive lumber camp (will pause on inventory_full because bag & bank are 100% full)
    state = unlockPassivesForTesting(state, 1);
    state = dispatchIntent(state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;

    // Start combat against Forest Boar (combat must NOT halt on full bag/bank — loot spills to Overflow Stash!)
    state = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;

    const before = structuredClone(state);
    // Warm up V8 JIT on the offline combat/spillover path (discarded) before timing 48h catch-up
    advanceState(state, 50_000, contentRegistry, { isOffline: true });
    const t0 = performance.now();
    const res = advanceState(state, OFFLINE_MAX_TICKS, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    expect(res.state.characters.char_primary.combatState?.kills ?? 0).toBeGreaterThan(100);
    expect(res.state.characters.char_primary.inventory.length).toBeLessThanOrEqual(BASE_INVENTORY_SLOTS);
    expect(res.state.overflowStash.length).toBeGreaterThan(0);
    expect(res.state.characters.char_primary.passiveSlots[0].pausedReason).toBe('inventory_full');

    const summary = computeOfflineSummary({
      beforeState: before,
      afterState: res.state,
      events: res.events,
      elapsedTicks: OFFLINE_MAX_TICKS,
      elapsedMs: OFFLINE_MAX_TICKS * 100,
      wasCapped48h: true,
    });
    expect(summary.overflowStashAddedCount).toBeGreaterThan(0);
    expect(summary.pausedSlotLabels?.length ?? 0).toBeGreaterThan(0);
  });

  it('E: Bulk Sell & Bulk Salvage honor source, filters, presets, hard protections, Appraisal math, and Bank Vault proceeds', () => {
    const state = createInitialSaveState({ seed: 9106 });
    const char = state.characters.char_primary;
    char.carriedGold = 100;
    state.account.currencies.gold = 0;
    const shop = contentRegistry.shops.get('shop_oakhaven_outfitter')!;

    char.equipment.main_hand = {
      instanceId: 'equipped_wep',
      itemId: 'item_copper_blade',
      tier: 'poor',
      quantity: 1,
      durability: 60,
      maxDurability: 60,
    };
    char.inventory = [
      { instanceId: 'junk_1', itemId: 'item_charred_scraps', tier: 'poor', quantity: 10 },
      { instanceId: 'junk_locked', itemId: 'item_charred_scraps', tier: 'poor', quantity: 5, locked: true },
      { instanceId: 'mat_1', itemId: 'item_birch_log', tier: 'common', quantity: 20 },
      {
        instanceId: 'gear_1',
        itemId: 'item_copper_blade',
        tier: 'uncommon',
        quantity: 3,
        durability: 60,
        maxDurability: 60,
      },
      {
        instanceId: 'gear_rare',
        itemId: 'item_steel_longsword',
        tier: 'rare',
        quantity: 1,
        durability: 240,
        maxDurability: 240,
      },
    ];

    // Preview matches exact sell math and excludes locked + equipped + higher tiers
    const poorJunkFilter = {
      categories: [...BULK_FILTER_PRESETS.poor_junk.filter.categories],
      tiers: [...BULK_FILTER_PRESETS.poor_junk.filter.tiers] as ItemTierId[],
    };
    const preview = previewBulkSell({
      items: char.inventory,
      shop,
      character: char,
      filter: poorJunkFilter,
      computeSellUnitPrice: computeShopSellPrice,
      registry: contentRegistry,
    });
    const expectedUnit = computeShopSellPrice(shop, char.inventory[0], char, contentRegistry);
    expect(preview.totalItemCount).toBe(10);
    expect(preview.grandTotalGold).toBe(expectedUnit * 10);

    // Execute SHOP_SELL_BULK with sendProceedsToBank = true
    const soldRes = dispatchIntent(state, {
      type: 'SHOP_SELL_BULK',
      shopId: shop.id,
      source: 'inventory',
      filter: poorJunkFilter,
      sendProceedsToBank: true,
    });
    expect(soldRes.state.account.currencies.gold).toBe(preview.grandTotalGold);
    expect(soldRes.state.characters.char_primary.carriedGold).toBe(100);
    // Locked scraps and equipped weapon untouched!
    expect(
      soldRes.state.characters.char_primary.inventory.some((i) => i.instanceId === 'junk_locked')
    ).toBe(true);
    expect(soldRes.state.characters.char_primary.equipment.main_hand?.instanceId).toBe('equipped_wep');
    expect(soldRes.events.some((e) => e.type === 'BULK_SOLD' && e.sentToBank === true)).toBe(true);

    // Bulk Salvage Gear <= Uncommon salvages the 3 uncommon copper blades and leaves the rare steel longsword untouched
    const salvRes = dispatchIntent(soldRes.state, {
      type: 'BULK_SALVAGE',
      source: 'inventory',
      filter: {
        categories: ['gear'],
        tiers: ['poor', 'common', 'uncommon'],
      },
    });
    expect(salvRes.events.some((e) => e.type === 'BULK_SALVAGED' && e.itemCount === 3)).toBe(true);
    expect(
      salvRes.state.characters.char_primary.inventory.some((i) => i.instanceId === 'gear_1')
    ).toBe(false);
    expect(
      salvRes.state.characters.char_primary.inventory.some((i) => i.instanceId === 'gear_rare')
    ).toBe(true);
    expect(salvRes.state.characters.char_primary.skills.salvaging.xp).toBeGreaterThan(0);
    expect(salvRes.state.characters.char_primary.skills.smithing.xp).toBe(0);

    // Lock toggle prevents single-item sell too
    const blockedSell = dispatchIntent(salvRes.state, {
      type: 'SHOP_SELL',
      shopId: shop.id,
      instanceId: 'junk_locked',
      quantity: 1,
    });
    expect(blockedSell.state).toBe(salvRes.state);
  });

  it('F1: Auto-Equip Best Gear evaluates Bag & Bank, enforces class/broken/lock rules, defers active Tool Belt mid-cycle, and returns old gear via spillover', () => {
    let state = createInitialSaveState({ seed: 9107 });
    const char = state.characters.char_primary; // Valeri Warrior
    char.classId = 'warrior';
    char.equipment.main_hand = {
      instanceId: 'old_copper_blade',
      itemId: 'item_copper_blade',
      tier: 'common',
      quantity: 1,
      durability: 60,
      maxDurability: 60,
    };
    char.toolBelt.axe = {
      instanceId: 'old_copper_axe',
      itemId: 'item_copper_axe',
      tier: 'common',
      quantity: 1,
      durability: 60,
      maxDurability: 60,
    };

    // Start an active Woodcutting cycle so 'axe' is locked mid-cycle!
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;

    // Fill bag to 39 locked filler slots + 1 locked epic sword = 40/40 so spillover is also verified
    fillCarriedBagToCap(state, BASE_INVENTORY_SLOTS - 1, true);
    // - Epic Steel Longsword (LOCKED — must be skipped!)
    state.characters.char_primary.inventory.push({
      instanceId: 'locked_epic_sword',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 1,
      durability: 240,
      maxDurability: 240,
      locked: true,
    });
    // - Broken Epic Steel Longsword in Bank (0 durability — must be skipped!)
    state.sharedBank.items.push({
      instanceId: 'broken_steel_sword',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 1,
      durability: 0,
      maxDurability: 240,
    });
    // - Mage-only apprentice wand in Bank (illegal for Warrior — must be skipped!)
    state.sharedBank.items.push({
      instanceId: 'mage_wand_bank',
      itemId: 'item_apprentice_wand',
      tier: 'epic',
      quantity: 1,
      durability: 80,
      maxDurability: 80,
    });
    // - Valid Rare Steel Longsword in Bank (MUST be equipped!)
    state.sharedBank.items.push({
      instanceId: 'valid_rare_sword',
      itemId: 'item_steel_longsword',
      tier: 'rare',
      quantity: 1,
      durability: 240,
      maxDurability: 240,
    });
    // - Valid Iron Axe in Bank (MUST be DEFERRED because active Woodcutting cycle uses axe!)
    state.sharedBank.items.push({
      instanceId: 'valid_iron_axe',
      itemId: 'item_iron_axe',
      tier: 'rare',
      quantity: 1,
      durability: 160,
      maxDurability: 160,
    });
    // - Valid Iron Pickaxe in Bank (MUST be equipped because pickaxe is idle!)
    state.sharedBank.items.push({
      instanceId: 'valid_iron_pickaxe',
      itemId: 'item_iron_pickaxe',
      tier: 'uncommon',
      quantity: 1,
      durability: 160,
      maxDurability: 160,
    });

    const autoRes = dispatchIntent(state, { type: 'AUTO_EQUIP_BEST_GEAR' });
    const afterChar = autoRes.state.characters.char_primary;

    // 1. Equipped valid Rare Steel Longsword from Bank (skipped locked epic, broken epic, and mage wand)
    expect(afterChar.equipment.main_hand?.itemId).toBe('item_steel_longsword');
    expect(afterChar.equipment.main_hand?.tier).toBe('rare');
    // 2. Old Copper Blade was NOT lost (spilled cleanly to Shared Bank since bag was 40/40)
    const oldBladeStillExists =
      afterChar.inventory.some((i) => i.itemId === 'item_copper_blade' && i.tier === 'common' && i.durability === 60) ||
      autoRes.state.sharedBank.items.some((i) => i.itemId === 'item_copper_blade' && i.tier === 'common') ||
      autoRes.state.overflowStash.some((i) => i.itemId === 'item_copper_blade' && i.tier === 'common');
    expect(oldBladeStillExists).toBe(true);
    // 3. Axe was DEFERRED mid-cycle while Pickaxe was equipped!
    expect(afterChar.toolBelt.axe?.itemId).toBe('item_copper_axe');
    expect(afterChar.toolBelt.pickaxe?.itemId).toBe('item_iron_pickaxe');

    const autoEv = autoRes.events.find((e) => e.type === 'AUTO_EQUIPPED_GEAR');
    expect(autoEv).toBeDefined();
    if (autoEv && autoEv.type === 'AUTO_EQUIPPED_GEAR') {
      expect(autoEv.equippedCount).toBe(2);
      expect(autoEv.deferredToolCount).toBe(1);
    }
  });

  it('F2: Optional Auto-Equip automation is unlocked by default (v1.0.3) and runs automatically after craft/loot', () => {
    let state = createInitialSaveState({ seed: 9108 });
    const char = state.characters.char_primary;
    char.carriedGold = 500;

    // v1.0.3 Item 11: Auto-Equip is unlocked from Lv 1 with zero gold/skill gate
    expect(state.account.unlockedAutomationIds).toContain(AUTO_EQUIP_AUTOMATION_ID);
    state = dispatchIntent(state, { type: 'UNLOCK_AUTO_EQUIP_AUTOMATION' }).state;
    expect(state.account.unlockedAutomationIds).toContain(AUTO_EQUIP_AUTOMATION_ID);
    expect(state.settings.autoEquipBestGearEnabled).toBe(true);
    expect(state.characters.char_primary.carriedGold).toBe(500);

    // Craft a copper blade (Smithing Lv 5, still well below legacy Lv 20 Auto-Equip gate) with empty weapon slot -> auto-equips automatically!
    state.account.workshopStations.station_forge = 1;
    state.characters.char_primary.skills.smithing = { level: 5, xp: 0 };
    state.characters.char_primary.equipment.main_hand = null;
    addItemToInventory(
      state.characters.char_primary.inventory,
      'item_copper_ingot',
      10,
      contentRegistry
    );
    addItemToInventory(
      state.characters.char_primary.inventory,
      'item_birch_log',
      10,
      contentRegistry
    );
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_blade',
    }).state;
    const afterCraft = advanceState(state, 100);
    expect(afterCraft.state.characters.char_primary.equipment.main_hand?.itemId).toBe(
      'item_copper_blade'
    );
    expect(afterCraft.events.some((e) => e.type === 'AUTO_EQUIPPED_GEAR')).toBe(true);
  });
});
