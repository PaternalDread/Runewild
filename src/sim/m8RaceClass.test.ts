import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { computeCombatDerivedStats } from './combat';
import { advanceState, dispatchIntent } from './engine';
import {
  RESPEC_CLASS_GOLD_COST,
  computeShopBuyPrice,
  computeShopSellPrice,
} from './inventory';
import {
  RACE_CLASS_SYNERGIES,
  computeRaceClassStatBonuses,
  getDweorgMasterSmithUpgradeChance,
  getRaceClassSynergy,
} from './raceClass';
import { addItemToInventory, computeSkillBonuses } from './skills';
import { createInitialSaveState } from './stateFactory';

describe('M8: Complete Valeri/Dweorg & Warrior/Mage Kits, Synergies, Subclasses & Respec', () => {
  it('applies distinct racial passives and stats for Valeri and Dweorg', () => {
    const valeriState = createInitialSaveState({
      seed: 801,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const dweorgState = createInitialSaveState({
      seed: 801,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });

    const vChar = valeriState.characters[valeriState.activeCharacterId];
    const dChar = dweorgState.characters[dweorgState.activeCharacterId];

    const vBonus = computeRaceClassStatBonuses(vChar, contentRegistry);
    const dBonus = computeRaceClassStatBonuses(dChar, contentRegistry);

    expect(vBonus.luck).toBeGreaterThanOrEqual(5);
    expect(vBonus.critChancePct).toBeGreaterThanOrEqual(2);
    expect(dBonus.maxHp).toBeGreaterThanOrEqual(25); // 15 Dweorg + 10 Ironcrag Bastion
    expect(dBonus.armor).toBeGreaterThanOrEqual(18); // 8 Dweorg + 10 Ironcrag Bastion
    expect(dBonus.resistances.poison).toBe(15);
    expect(dBonus.evasionPct).toBe(-2);
    expect(getDweorgMasterSmithUpgradeChance(dChar, contentRegistry)).toBe(0.12);
    expect(getDweorgMasterSmithUpgradeChance(vChar, contentRegistry)).toBe(0);
  });

  it('wires all 4 MVP Race x Class Synergy Matrix entries cleanly within the 200-pairing matrix', () => {
    expect(Object.keys(RACE_CLASS_SYNERGIES)).toHaveLength(200);
    expect(getRaceClassSynergy('valeri', 'warrior')?.title).toBe('Crown Vanguard');
    expect(getRaceClassSynergy('valeri', 'mage')?.title).toBe('Academy Arcanist');
    expect(getRaceClassSynergy('dweorg', 'warrior')?.title).toBe('Ironcrag Bastion');
    expect(getRaceClassSynergy('dweorg', 'mage')?.title).toBe('Ironcrag Runesmith');

    const dMageState = createInitialSaveState({
      seed: 802,
      raceId: 'dweorg',
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const dMage = dMageState.characters[dMageState.activeCharacterId];
    const smithBonus = computeSkillBonuses(
      dMage,
      dMageState.account,
      { skillId: 'smithing', masteryId: 'mast_smelt_copper' },
      contentRegistry
    );
    expect(smithBonus.xpPct).toBeGreaterThanOrEqual(5);
    expect(smithBonus.racialQsBonus).toBe(0.15);
    expect(smithBonus.classQsBonus).toBe(0.12);
  });

  it('enforces Dweorg Stone Guard stun immunity and Valeri Adapt once-per-combat limit', () => {
    // Dweorg Stone Form applies st_stone_guard which blocks incoming stun
    let dState = createInitialSaveState({
      seed: 803,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const dId = dState.activeCharacterId;
    dState = dispatchIntent(dState, {
      type: 'SET_SLOTTED_ABILITY',
      slotIndex: 3,
      abilityId: 'ab_dweorg_stone_form',
    }).state;
    dState = dispatchIntent(dState, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    dState = dispatchIntent(dState, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_dweorg_stone_form',
    }).state;
    expect(dState.characters[dId].combatState).toBeDefined();
    dState.characters[dId].combatState!.playerStatuses.push({
      statusId: 'st_stunned',
      source: 'enemy',
      remainingTicks: 20,
      tickProgress: 0,
      stacks: 1,
      appliedMagnitude: 0,
    });
    const dDerived = computeCombatDerivedStats(dState.characters[dId], contentRegistry);
    expect(dDerived.stunned).toBe(false);

    // Valeri Adapt can only be cast once per combat, then resets on new combat
    let vState = createInitialSaveState({
      seed: 804,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const vId = vState.activeCharacterId;
    vState = dispatchIntent(vState, {
      type: 'SET_SLOTTED_ABILITY',
      slotIndex: 3,
      abilityId: 'ab_valeri_adapt',
    }).state;
    vState = dispatchIntent(vState, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;

    vState = dispatchIntent(vState, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_valeri_adapt',
    }).state;
    expect(vState.characters[vId].combatState?.usedOncePerCombatAbilityIds).toContain(
      'ab_valeri_adapt'
    );

    // Advance 130 ticks so cooldown expires, then verify second cast in same combat is blocked
    vState = advanceState(vState, 130).state;
    const secondCast = dispatchIntent(vState, {
      type: 'TRIGGER_ABILITY',
      abilityId: 'ab_valeri_adapt',
    });
    expect(secondCast.events.some((e) => e.type === 'ABILITY_USED')).toBe(false);
  });

  it('applies Valeri Diplomat Appraisal safely below buy price (anti-arbitrage) and Crown Ambition +10% class XP', () => {
    const valeriState = createInitialSaveState({
      seed: 805,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const dweorgState = createInitialSaveState({
      seed: 805,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const shop = contentRegistry.shops.get('shop_oakhaven_outfitter')!;
    const vChar = valeriState.characters[valeriState.activeCharacterId];
    const dChar = dweorgState.characters[dweorgState.activeCharacterId];

    for (const entry of shop.baseStock) {
      const buy = computeShopBuyPrice(shop, entry, contentRegistry);
      const vSell = computeShopSellPrice(
        shop,
        { instanceId: 'x', itemId: entry.itemId, tier: entry.tier, quantity: 1 },
        vChar,
        contentRegistry
      );
      const dSell = computeShopSellPrice(
        shop,
        { instanceId: 'y', itemId: entry.itemId, tier: entry.tier, quantity: 1 },
        dChar,
        contentRegistry
      );
      expect(vSell).toBeGreaterThanOrEqual(dSell);
      expect(vSell).toBeLessThan(buy);
    }

    // Crown Ambition +10% class XP on kill
    let vCombat = dispatchIntent(valeriState, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    let dCombat = dispatchIntent(dweorgState, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
    }).state;
    vCombat.characters[vCombat.activeCharacterId].skills.attack.level = 25;
    vCombat.characters[vCombat.activeCharacterId].skills.strength.level = 25;
    dCombat.characters[dCombat.activeCharacterId].skills.attack.level = 25;
    dCombat.characters[dCombat.activeCharacterId].skills.strength.level = 25;

    vCombat = advanceState(vCombat, 300).state;
    dCombat = advanceState(dCombat, 300).state;
    const vKills = vCombat.characters[vCombat.activeCharacterId].combatState?.kills ?? 0;
    const dKills = dCombat.characters[dCombat.activeCharacterId].combatState?.kills ?? 0;
    expect(vKills).toBeGreaterThan(0);
    expect(dKills).toBeGreaterThan(0);
    const vClassXpPerKill =
      (vCombat.characters[vCombat.activeCharacterId].classLevels.warrior?.xp ?? 0) / vKills;
    const dClassXpPerKill =
      (dCombat.characters[dCombat.activeCharacterId].classLevels.warrior?.xp ?? 0) / dKills;
    expect(vClassXpPerKill).toBeGreaterThan(dClassXpPerKill);
  });

  it('triggers Dweorg Master Smith tier upgrade bounded by materialCeiling and allowsHighTierCraft', () => {
    let state = createInitialSaveState({
      seed: 806,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    state.account.workshopStations.station_smelter = 1;
    state.account.workshopStations.station_forge = 3;
    state.characters[charId].skills.smithing.level = 30;

    // 1. Copper blades: mat_copper ceiling is 'common', so Master Smith must never exceed 'common'
    addItemToInventory(state.characters[charId].inventory, 'item_copper_ingot', 100, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_birch_log', 100, contentRegistry);
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_copper_blade',
    }).state;
    const copperRes = advanceState(state, 1200);
    state = copperRes.state;
    const copperCrafted = copperRes.events.filter((e) => e.type === 'ITEM_CRAFTED');
    expect(copperCrafted.length).toBeGreaterThan(10);
    expect(
      copperCrafted.every(
        (e) => e.type === 'ITEM_CRAFTED' && (e.tier === 'poor' || e.tier === 'common')
      )
    ).toBe(true);

    // 2. Iron cuirasses: mat_iron ceiling is 'uncommon', so Dweorg produces 'uncommon' but never 'rare'+
    state = dispatchIntent(state, { type: 'STOP_ACTIVE_TASK' }).state;
    addItemToInventory(state.characters[charId].inventory, 'item_copper_hammer', 1, contentRegistry);
    const hammer = state.characters[charId].inventory.find((i) => i.itemId === 'item_copper_hammer')!;
    state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: hammer.instanceId }).state;
    addItemToInventory(state.characters[charId].inventory, 'item_iron_ingot', 120, contentRegistry);
    state = dispatchIntent(state, {
      type: 'START_CRAFTING_RECIPE',
      recipeId: 'recipe_iron_cuirass',
    }).state;
    const ironRes = advanceState(state, 2000);
    state = ironRes.state;
    const ironCrafted = ironRes.events.filter((e) => e.type === 'ITEM_CRAFTED');
    expect(ironCrafted.length).toBeGreaterThan(15);

    const ironTiers = ironCrafted.map((e) => (e.type === 'ITEM_CRAFTED' ? e.tier : 'common'));
    expect(ironTiers.every((t) => ['poor', 'common', 'uncommon'].includes(t))).toBe(true);
    expect(ironTiers.some((t) => t === 'uncommon')).toBe(true);
  });

  it('unlocks Lv 20 Subclasses (Vanguard/Executioner/Pyromancer/Arcanist) and supports safe Class Respec', () => {
    let state = createInitialSaveState({
      seed: 807,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    state.characters[charId].carriedGold = 200;

    // Subclass locked below Lv 20
    const blockedSub = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: 'subclass_executioner',
    });
    expect(blockedSub.state.characters[charId].subclassId).toBeUndefined();

    // Reach Warrior Lv 40 and select Executioner (Subclass 2 unlocks at Lv 40; Vanguard unlocks at Lv 20)
    state.characters[charId].classLevels.warrior.level = 40;
    state = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: 'subclass_executioner',
    }).state;
    expect(state.characters[charId].subclassId).toBe('subclass_executioner');
    expect(state.characters[charId].slottedAbilityIds).toContain('ab_executioner_guillotine');

    // Reject slotting Vanguard ability while Executioner is selected
    const wrongSub = dispatchIntent(state, {
      type: 'SET_SLOTTED_ABILITY',
      slotIndex: 0,
      abilityId: 'ab_vanguard_bulwark',
    });
    expect(wrongSub.state.characters[charId].slottedAbilityIds[0]).not.toBe('ab_vanguard_bulwark');

    // Equip Warrior-locked sword + wooden buckler + ring before Respec -> Mage
    addItemToInventory(state.characters[charId].inventory, 'item_copper_blade', 1, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_wooden_buckler', 1, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_copper_ring', 1, contentRegistry);
    const bladeInst = state.characters[charId].inventory.find((i) => i.itemId === 'item_copper_blade')!;
    const shieldInst = state.characters[charId].inventory.find((i) => i.itemId === 'item_wooden_buckler')!;
    const ringInst = state.characters[charId].inventory.find((i) => i.itemId === 'item_copper_ring')!;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: bladeInst.instanceId }).state;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: shieldInst.instanceId }).state;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: ringInst.instanceId }).state;
    expect(state.characters[charId].equipment.main_hand?.itemId).toBe('item_copper_blade');
    expect(state.characters[charId].equipment.off_hand?.itemId).toBe('item_wooden_buckler');

    // Respec Warrior -> Mage via Class Master Rune (0g gold fee)
    addItemToInventory(
      state.characters[charId].inventory,
      'item_class_change_rune',
      1,
      contentRegistry
    );
    const goldBefore = state.characters[charId].carriedGold;
    const respecRes = dispatchIntent(state, {
      type: 'RESPEC_CLASS',
      classId: 'mage',
    });
    state = respecRes.state;
    const ch = state.characters[charId];
    expect(ch.classId).toBe('mage');
    expect(RESPEC_CLASS_GOLD_COST).toBe(0);
    expect(ch.carriedGold).toBe(goldBefore);
    expect(ch.inventory.some((i) => i.itemId === 'item_class_change_rune')).toBe(false);
    expect(ch.classLevels.warrior.level).toBe(40); // Preserved!
    expect(ch.classLevels.mage.level).toBe(1);
    expect(ch.resources.mana).toBe(100);
    expect(ch.slottedAbilityIds).toContain('ab_mage_arcane_bolt');
    // Illegal Warrior weapon & shield safely unequipped to inventory; ring kept equipped
    expect(ch.equipment.main_hand).toBeNull();
    expect(ch.equipment.off_hand).toBeNull();
    expect(ch.equipment.ring_1?.itemId).toBe('item_copper_ring');
    expect(ch.inventory.some((i) => i.itemId === 'item_copper_blade')).toBe(true);
    expect(ch.inventory.some((i) => i.itemId === 'item_wooden_buckler')).toBe(true);

    // Raise Mage Lv 40 -> select Arcanist (Subclass 2) -> verify Ley Surge
    state.characters[charId].classLevels.mage.level = 40;
    state = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: 'subclass_arcanist',
    }).state;
    expect(state.characters[charId].slottedAbilityIds).toContain('ab_arcanist_ley_surge');
  });
});
