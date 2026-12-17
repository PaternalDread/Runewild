import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { MAX_OFFLINE_TICKS } from './clock';
import { advanceState, dispatchIntent } from './engine';
import { unlockPassivesForTesting } from './passives';
import {
  EQUIP_SLOTS,
  computeCharacterDerivedStats,
  computeItemUnitValue,
  computeShopBuyPrice,
  computeShopSellPrice,
  getBankExpandCost,
} from './inventory';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';
import type { ItemTierId } from '../types/schema';

describe('Runewild M5 — Inventory, 10-Slot Gear, Shared Bank & 7-Tier Economy', () => {
  it('supports stack split, merge, and deterministic sorting across all sort modes', () => {
    let state = createInitialSaveState({ seed: 5001 });
    const char = state.characters.char_primary;
    addItemToInventory(char.inventory, 'item_copper_ore', 10, contentRegistry, undefined, 'common');
    addItemToInventory(char.inventory, 'item_steel_longsword', 1, contentRegistry, undefined, 'epic');
    addItemToInventory(char.inventory, 'item_birch_log', 4, contentRegistry, undefined, 'uncommon');

    const oreStack = char.inventory.find((i) => i.itemId === 'item_copper_ore')!;
    state = dispatchIntent(state, {
      type: 'SPLIT_ITEM_STACK',
      instanceId: oreStack.instanceId,
      splitQty: 4,
      target: 'inventory',
    }).state;

    const oreStacks = state.characters.char_primary.inventory.filter(
      (i) => i.itemId === 'item_copper_ore'
    );
    expect(oreStacks).toHaveLength(2);
    expect(oreStacks.map((s) => s.quantity).sort((a, b) => a - b)).toEqual([4, 6]);

    // Merge stacks re-combines compatible copper ore piles
    state = dispatchIntent(state, { type: 'MERGE_INVENTORY_STACKS' }).state;
    const mergedOres = state.characters.char_primary.inventory.filter(
      (i) => i.itemId === 'item_copper_ore'
    );
    expect(mergedOres).toHaveLength(1);
    expect(mergedOres[0].quantity).toBe(10);

    // Deterministic sort modes: tier -> epic sword first; qty -> 10 copper ore first; name -> alphabetical
    const byTier = dispatchIntent(state, { type: 'SORT_INVENTORY', mode: 'tier' }).state;
    expect(byTier.characters.char_primary.inventory[0].itemId).toBe('item_steel_longsword');

    const byQty = dispatchIntent(state, { type: 'SORT_INVENTORY', mode: 'qty' }).state;
    expect(byQty.characters.char_primary.inventory[0].itemId).toBe('item_copper_ore');

    const byName = dispatchIntent(state, { type: 'SORT_INVENTORY', mode: 'name' }).state;
    expect(byName.characters.char_primary.inventory[0].itemId).toBe('item_birch_log');
  });

  it('equips all 10 gear slots, enforces class/race locks, updates derived stats, and handles durability repair/salvage', () => {
    let state = createInitialSaveState({ seed: 5002 });
    const char = state.characters.char_primary; // valeri warrior
    char.carriedGold = 500;

    // Give full 10-slot kit + restricted items (mage wand, dweorg ring)
    const kitItems: { id: string; tier: ItemTierId }[] = [
      { id: 'item_bronze_blade', tier: 'rare' },
      { id: 'item_oak_tower_shield', tier: 'common' },
      { id: 'item_copper_helm', tier: 'common' },
      { id: 'item_iron_cuirass', tier: 'uncommon' },
      { id: 'item_copper_greaves', tier: 'common' },
      { id: 'item_leather_gloves', tier: 'common' },
      { id: 'item_iron_boots', tier: 'common' },
      { id: 'item_copper_ring', tier: 'common' },
      { id: 'item_valerian_amulet', tier: 'common' },
      { id: 'item_runic_talisman', tier: 'common' },
      { id: 'item_apprentice_wand', tier: 'common' }, // locked to mage
      { id: 'item_dweorg_forge_ring', tier: 'uncommon' }, // locked to dweorg
    ];
    for (const entry of kitItems) {
      addItemToInventory(char.inventory, entry.id, 1, contentRegistry, undefined, entry.tier);
    }
    addItemToInventory(char.inventory, 'item_iron_ingot', 4, contentRegistry);

    const baseStats = computeCharacterDerivedStats(char, contentRegistry);
    expect(baseStats.equippedCount).toBe(0);
    expect(baseStats.maxHp).toBe(100);

    // Locked items cannot be equipped by Valeri Warrior
    const wand = state.characters.char_primary.inventory.find((i) => i.itemId === 'item_apprentice_wand')!;
    const dweorgRing = state.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_dweorg_forge_ring'
    )!;
    expect(dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: wand.instanceId }).state).toBe(
      state
    );
    expect(
      dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: dweorgRing.instanceId }).state
    ).toBe(state);

    // Equip all 10 eligible slots
    for (const itemId of kitItems.slice(0, 10).map((k) => k.id)) {
      const inst = state.characters.char_primary.inventory.find((i) => i.itemId === itemId)!;
      state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: inst.instanceId }).state;
    }

    const gearedStats = computeCharacterDerivedStats(
      state.characters.char_primary,
      contentRegistry
    );
    expect(gearedStats.equippedCount).toBe(10);
    expect(EQUIP_SLOTS.length).toBe(13);
    // Valerian amulet (+20) + Oak tower shield (+15) raise maxHp from 100 to 135
    expect(gearedStats.maxHp).toBe(135);
    expect(gearedStats.effectiveAttackPower).toBeGreaterThan(baseStats.effectiveAttackPower + 25);
    expect(gearedStats.effectiveDefenseRating).toBeGreaterThan(baseStats.effectiveDefenseRating + 50);

    // Worn chest at 0 durability loses its stats until repaired
    state.characters.char_primary.equipment.chest!.durability = 0;
    const wornStats = computeCharacterDerivedStats(state.characters.char_primary, contentRegistry);
    expect(wornStats.brokenEquippedSlots).toContain('chest');
    expect(wornStats.armor).toBeLessThan(gearedStats.armor);

    const repaired = dispatchIntent(state, {
      type: 'REPAIR_EQUIPPED_ITEM',
      slot: 'chest',
      mode: 'workshop',
    });
    expect(repaired.state.characters.char_primary.equipment.chest?.durability).toBeGreaterThan(100);
    expect(repaired.events.some((e) => e.type === 'ITEM_REPAIRED')).toBe(true);

    // Unequip weapon returns it to inventory & drops offense power
    const unequipped = dispatchIntent(repaired.state, {
      type: 'UNEQUIP_SLOT',
      slot: 'main_hand',
      isToolSlot: false,
    });
    expect(unequipped.state.characters.char_primary.equipment.main_hand).toBeNull();
    expect(
      unequipped.state.characters.char_primary.inventory.some((i) => i.itemId === 'item_bronze_blade')
    ).toBe(true);

    // Salvage equipped chest removes it and returns iron ingots + smithing XP
    const salvagedEquipped = dispatchIntent(unequipped.state, {
      type: 'SALVAGE_EQUIPPED_ITEM',
      slot: 'chest',
    });
    expect(salvagedEquipped.state.characters.char_primary.equipment.chest).toBeNull();
    expect(salvagedEquipped.events.some((e) => e.type === 'ITEM_SALVAGED')).toBe(true);
  });

  it('guards mid-cycle Tool Belt tools and resolves Food cooldown deterministically', () => {
    let state = createInitialSaveState({ seed: 5003 });
    const char = state.characters.char_primary;
    char.skills.mining = { level: 25, xp: 0 };
    addItemToInventory(char.inventory, 'item_bronze_pickaxe', 1);
    addItemToInventory(char.inventory, 'item_copper_pickaxe', 1);
    addItemToInventory(char.inventory, 'item_hearth_ration', 3);

    const bronzePick = char.inventory.find((i) => i.itemId === 'item_bronze_pickaxe')!;
    const copperPick = char.inventory.find((i) => i.itemId === 'item_copper_pickaxe')!;

    state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: bronzePick.instanceId }).state;
    // Start mining iron (requires minToolTier 2)
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_iron',
    }).state;

    // Mid-cycle: unequipping pickaxe OR downgrading to T1 copper pickaxe must be rejected
    expect(
      dispatchIntent(state, { type: 'UNEQUIP_SLOT', slot: 'pickaxe', isToolSlot: true }).state
    ).toBe(state);
    expect(dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: copperPick.instanceId }).state).toBe(
      state
    );

    // Food consumption & cooldown
    state.characters.char_primary.hp = 60;
    const ration = state.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_hearth_ration'
    )!;
    const ate = dispatchIntent(state, { type: 'CONSUME_ITEM', instanceId: ration.instanceId });
    expect(ate.state.characters.char_primary.hp).toBe(85);
    expect(ate.state.characters.char_primary.foodCooldownTicks).toBe(20);
    expect(ate.events.some((e) => e.type === 'FOOD_CONSUMED' && e.healedHp === 25)).toBe(true);

    // Blocked while cooldown active
    expect(dispatchIntent(ate.state, { type: 'CONSUME_ITEM', instanceId: ration.instanceId }).state).toBe(
      ate.state
    );

    // After 20 ticks, cooldown expires and second ration restores remaining 15 HP (clamped at 100)
    const afterCd = advanceState(ate.state, 20).state;
    expect(afterCd.characters.char_primary.foodCooldownTicks).toBe(0);
    const ate2 = dispatchIntent(afterCd, { type: 'CONSUME_ITEM', instanceId: ration.instanceId });
    expect(ate2.state.characters.char_primary.hp).toBe(100);
  });

  it('operates Shared Account Bank (Death-Safe), slot expansion, gold vault & multi-character sharing', () => {
    let state = createInitialSaveState({ seed: 5004 });
    const char1 = state.characters.char_primary;
    char1.carriedGold = 300;
    addItemToInventory(char1.inventory, 'item_steel_ingot', 12, contentRegistry, undefined, 'uncommon');
    addItemToInventory(char1.inventory, 'item_apprentice_wand', 1, contentRegistry, undefined, 'common');
    addItemToInventory(char1.inventory, 'item_dweorg_forge_ring', 1, contentRegistry, undefined, 'uncommon');

    // Deposit gold and items to shared bank
    state = dispatchIntent(state, { type: 'DEPOSIT_GOLD', amount: 200 }).state;
    expect(state.characters.char_primary.carriedGold).toBe(100);
    expect(state.account.currencies.gold).toBe(200);

    for (const item of [...state.characters.char_primary.inventory]) {
      state = dispatchIntent(state, {
        type: 'DEPOSIT_TO_BANK',
        instanceId: item.instanceId,
      }).state;
    }
    expect(state.characters.char_primary.inventory).toHaveLength(0);
    expect(state.sharedBank.items).toHaveLength(3);

    // Expand bank slots (+10)
    const expandCost = getBankExpandCost(40, 10);
    expect(expandCost).toBe(100);
    state = dispatchIntent(state, { type: 'EXPAND_BANK_SLOTS', packSize: 10 }).state;
    expect(state.sharedBank.maxSlots).toBe(50);

    // Create 2nd character (Dweorg Mage) -> separate inventory/skills/carriedGold, same Shared Bank!
    state = dispatchIntent(state, {
      type: 'CREATE_CHARACTER',
      name: 'Thorek',
      raceId: 'dweorg',
      classId: 'mage',
    }).state;
    const char2Id = state.activeCharacterId;
    expect(char2Id).not.toBe('char_primary');
    expect(state.characters[char2Id].inventory).toHaveLength(0);
    expect(state.sharedBank.items).toHaveLength(3);

    // Withdraw wand, dweorg ring, and half the steel ingots onto Dweorg Mage
    const wandBank = state.sharedBank.items.find((i) => i.itemId === 'item_apprentice_wand')!;
    const ringBank = state.sharedBank.items.find((i) => i.itemId === 'item_dweorg_forge_ring')!;
    const steelBank = state.sharedBank.items.find((i) => i.itemId === 'item_steel_ingot')!;

    state = dispatchIntent(state, { type: 'WITHDRAW_FROM_BANK', instanceId: wandBank.instanceId }).state;
    state = dispatchIntent(state, { type: 'WITHDRAW_FROM_BANK', instanceId: ringBank.instanceId }).state;
    state = dispatchIntent(state, {
      type: 'WITHDRAW_FROM_BANK',
      instanceId: steelBank.instanceId,
      quantity: 5,
    }).state;
    expect(state.sharedBank.items.find((i) => i.itemId === 'item_steel_ingot')?.quantity).toBe(7);

    // Dweorg Mage CAN equip both Mage Wand and Dweorg Forge Ring!
    const mageWand = state.characters[char2Id].inventory.find(
      (i) => i.itemId === 'item_apprentice_wand'
    )!;
    const mageRing = state.characters[char2Id].inventory.find(
      (i) => i.itemId === 'item_dweorg_forge_ring'
    )!;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: mageWand.instanceId }).state;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: mageRing.instanceId }).state;
    expect(state.characters[char2Id].equipment.main_hand?.itemId).toBe('item_apprentice_wand');
    expect(state.characters[char2Id].equipment.ring_1?.itemId).toBe('item_dweorg_forge_ring');

    // Death-safe bank separation invariant: carried items/gold belong to character, vault lives on account/sharedBank
    state.characters[char2Id].inventory = [];
    state.characters[char2Id].carriedGold = 0;
    expect(state.sharedBank.items.length).toBeGreaterThan(0);
    expect(state.account.currencies.gold).toBeGreaterThan(0);

    // Switch back to primary character cleanly
    state = dispatchIntent(state, { type: 'SWITCH_CHARACTER', characterId: 'char_primary' }).state;
    expect(state.activeCharacterId).toBe('char_primary');
  });

  it('scales 7-tier item values and enforces NPC shop buy/sell pricing with zero arbitrage', () => {
    const tiers: ItemTierId[] = [
      'poor',
      'common',
      'uncommon',
      'rare',
      'epic',
      'artifact',
      'transcendent',
    ];
    const values = tiers.map((t) => computeItemUnitValue('item_runeforged_blade', t, contentRegistry));
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThan(values[i - 1]);
    }

    let state = createInitialSaveState({ seed: 5005 });
    state.characters.char_primary.carriedGold = 500;
    const shop = contentRegistry.shops.get('shop_oakhaven_outfitter')!;

    // Buy 2 Hearth Rations
    const stockEntry = shop.baseStock.find((e) => e.itemId === 'item_hearth_ration')!;
    const buyUnit = computeShopBuyPrice(shop, stockEntry, contentRegistry);
    state = dispatchIntent(state, {
      type: 'SHOP_BUY',
      shopId: shop.id,
      itemId: 'item_hearth_ration',
      tier: 'common',
      quantity: 2,
    }).state;
    expect(state.characters.char_primary.carriedGold).toBe(500 - buyUnit * 2);

    // Appraisal hook scales sell price up, while strictly remaining below buy price (no arbitrage)
    const rationInst = state.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_hearth_ration'
    )!;
    const baseSell = computeShopSellPrice(shop, rationInst, state.characters.char_primary, contentRegistry);
    state.characters.char_primary.skills.appraisal = { level: 80, xp: 0 };
    const highAppraisalSell = computeShopSellPrice(
      shop,
      rationInst,
      state.characters.char_primary,
      contentRegistry
    );
    expect(highAppraisalSell).toBeGreaterThanOrEqual(baseSell);
    expect(highAppraisalSell).toBeLessThan(buyUnit);

    state = dispatchIntent(state, {
      type: 'SHOP_SELL',
      shopId: shop.id,
      instanceId: rationInst.instanceId,
      quantity: 2,
    }).state;
    expect(state.characters.char_primary.carriedGold).toBeLessThan(500);
  });

  it('maintains determinism, tick-by-tick parity, and 48h offline < 500ms budget with M5 gear and food cooldown', () => {
    let initial = unlockPassivesForTesting(createInitialSaveState({ seed: 5006 }));
    initial.characters.char_primary.hp = 70;
    addItemToInventory(initial.characters.char_primary.inventory, 'item_copper_blade', 1);
    addItemToInventory(initial.characters.char_primary.inventory, 'item_hearth_ration', 2);

    const blade = initial.characters.char_primary.inventory.find((i) => i.itemId === 'item_copper_blade')!;
    const ration = initial.characters.char_primary.inventory.find(
      (i) => i.itemId === 'item_hearth_ration'
    )!;
    initial = dispatchIntent(initial, { type: 'EQUIP_ITEM', instanceId: blade.instanceId }).state;
    initial = dispatchIntent(initial, { type: 'CONSUME_ITEM', instanceId: ration.instanceId }).state;
    initial = dispatchIntent(initial, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;

    const snap = JSON.stringify(initial);
    let tickByTick = structuredClone(initial);
    for (let i = 0; i < 90; i++) {
      tickByTick = advanceState(tickByTick, 1).state;
    }
    const batched = advanceState(initial, 90).state;
    expect(tickByTick).toEqual(batched);
    expect(JSON.stringify(initial)).toBe(snap);

    const t0 = performance.now();
    const offline48h = advanceState(initial, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;
    expect(offline48h.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(offline48h.state.characters.char_primary.foodCooldownTicks).toBe(0);
    expect(elapsedMs).toBeLessThan(500);
  });
});
