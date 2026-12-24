import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { computeQualityScore } from './crafting';
import { advanceState, dispatchIntent } from './engine';
import { checkEquipEligibility, computeCharacterDerivedStats } from './inventory';
import { computeRaceClassSkillBonuses, computeRaceClassStatBonuses } from './raceClass';
import { computeSkillBonuses } from './skills';
import { createInitialSaveState } from './stateFactory';

describe('Part A — First-Run Creation, Delete Character & Real MVP Race/Class Wiring', () => {
  it('starts with hasCompletedFirstRunCreation = false and completes first-run creation with starter kit, resources, and abilities', () => {
    const initial = createInitialSaveState({ seed: 1001 });
    expect(initial.account.hasCompletedFirstRunCreation).toBe(false);

    const res = dispatchIntent(initial, {
      type: 'COMPLETE_FIRST_RUN_CREATION',
      name: 'Lyra',
      raceId: 'valeri',
      classId: 'mage',
    });

    expect(res.state.account.hasCompletedFirstRunCreation).toBe(true);
    expect(res.state.settings.onboardingCompleted).toBe(false);
    const active = res.state.characters[res.state.activeCharacterId];
    expect(active.name).toBe('Lyra');
    expect(active.raceId).toBe('valeri');
    expect(active.classId).toBe('mage');
    expect(active.resources.mana).toBe(100);
    expect(active.slottedAbilityIds).toEqual([
      'ab_mage_arcane_bolt',
      'ab_mage_ember_burn',
      'ab_mage_frost_ward',
      'ab_mage_ley_mend',
      'ab_mage_aether_nova',
      'ab_mage_mana_conduit',
      'ab_mage_frost_lance',
      'ab_mage_astral_comet',
    ]);
    expect(active.inventory.some((i) => i.itemId === 'item_apprentice_wand')).toBe(true);
    expect(
      active.inventory
        .filter((i) => i.itemId === 'item_hearth_ration')
        .reduce((s, i) => s + i.quantity, 0)
    ).toBe(2);
    expect(res.events.some((e) => e.type === 'FIRST_RUN_COMPLETED')).toBe(true);
  });

  it('supports creating multiple characters, blocks deleting the last character, and preserves shared bank & account on delete', () => {
    let state = createInitialSaveState({ seed: 1002, skipFirstRunModal: true });
    const firstId = state.activeCharacterId;

    // Cannot delete last remaining character
    const blockedDelete = dispatchIntent(state, {
      type: 'DELETE_CHARACTER',
      characterId: firstId,
    });
    expect(Object.keys(blockedDelete.state.characters)).toHaveLength(1);
    expect(blockedDelete.events).toHaveLength(0);

    // Put items & gold in shared bank + upgrade a workshop station
    state.characters[firstId].inventory.push({
      instanceId: 'inst_bank_copper_1',
      itemId: 'item_copper_ingot',
      tier: 'common',
      quantity: 10,
      acquiredSeq: 1,
    });
    state = dispatchIntent(state, {
      type: 'DEPOSIT_TO_BANK',
      instanceId: 'inst_bank_copper_1',
      quantity: 10,
    }).state;
    state = dispatchIntent(state, { type: 'DEPOSIT_GOLD', amount: 25 }).state;

    // Create second character with starter kit
    const created = dispatchIntent(state, {
      type: 'CREATE_CHARACTER',
      name: 'Thorek',
      raceId: 'dweorg',
      classId: 'warrior',
      grantStarterKit: true,
    });
    state = created.state;
    const secondId = state.activeCharacterId;
    expect(secondId).not.toBe(firstId);
    expect(Object.keys(state.characters)).toHaveLength(2);
    expect(state.characters[secondId].inventory.some((i) => i.itemId === 'item_copper_blade')).toBe(true);

    // Delete the active second character -> switches deterministically back to firstId & preserves shared bank
    const deleted = dispatchIntent(state, {
      type: 'DELETE_CHARACTER',
      characterId: secondId,
    });
    expect(Object.keys(deleted.state.characters)).toEqual([firstId]);
    expect(deleted.state.activeCharacterId).toBe(firstId);
    expect(deleted.state.sharedBank.items.some((i) => i.itemId === 'item_copper_ingot' && i.quantity === 10)).toBe(true);
    expect(deleted.state.account.currencies.gold).toBe(25);
    expect(deleted.events.some((e) => e.type === 'CHARACTER_DELETED')).toBe(true);
  });

  it('wires Dweorg vs Valeri stat, XP, yield, and QS differences into pure simulation', () => {
    const valeriState = createInitialSaveState({
      seed: 1003,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const dweorgState = createInitialSaveState({
      seed: 1003,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });

    const valeriChar = valeriState.characters[valeriState.activeCharacterId];
    const dweorgChar = dweorgState.characters[dweorgState.activeCharacterId];

    const vStats = computeCharacterDerivedStats(valeriChar, contentRegistry);
    const dStats = computeCharacterDerivedStats(dweorgChar, contentRegistry);

    expect(dStats.maxHp).toBe(vStats.maxHp + 25); // +15 Dweorg + 10 Ironcrag Bastion
    expect(dStats.strength).toBe(vStats.strength + 1); // +3 Dweorg vs +2 Valeri
    expect(dStats.armor).toBe(vStats.armor + 18); // +8 Dweorg + 10 Ironcrag Bastion
    expect(vStats.luck).toBe(5);

    const vMining = computeSkillBonuses(
      valeriChar,
      valeriState.account,
      { skillId: 'mining', masteryId: 'mast_mine_copper' },
      contentRegistry
    );
    const dMining = computeSkillBonuses(
      dweorgChar,
      dweorgState.account,
      { skillId: 'mining', masteryId: 'mast_mine_copper' },
      contentRegistry
    );
    expect(vMining.xpPct).toBe(5);
    expect(dMining.xpPct).toBe(10);
    expect(dMining.yieldPct).toBeGreaterThan(vMining.yieldPct);

    const vRcSkill = computeRaceClassSkillBonuses(valeriChar, 'smithing', contentRegistry);
    const dRcSkill = computeRaceClassSkillBonuses(dweorgChar, 'smithing', contentRegistry);
    const vRcStat = computeRaceClassStatBonuses(valeriChar, contentRegistry);
    const dRcStat = computeRaceClassStatBonuses(dweorgChar, contentRegistry);

    const vQs = computeQualityScore({
      skillLevel: 10,
      levelReq: 1,
      effectiveMasteryLevel: 5,
      toolTier: 1,
      stationTier: 1,
      racialBonus: vRcSkill.racialQsBonus,
      classBonus: vRcSkill.classQsBonus,
      luck: vRcStat.luck,
      milestoneQsBonus: 0,
    });
    const dQs = computeQualityScore({
      skillLevel: 10,
      levelReq: 1,
      effectiveMasteryLevel: 5,
      toolTier: 1,
      stationTier: 1,
      racialBonus: dRcSkill.racialQsBonus,
      classBonus: dRcSkill.classQsBonus,
      luck: dRcStat.luck,
      milestoneQsBonus: 0,
    });
    expect(dQs).toBeGreaterThan(vQs);

    // Verify Mining XP diverges: Dweorg (+10% Mining) > Valeri (+5% all)
    let vMine = dispatchIntent(valeriState, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_copper',
    }).state;
    let dMine = dispatchIntent(dweorgState, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_copper',
    }).state;
    vMine = advanceState(vMine, 400).state;
    dMine = advanceState(dMine, 400).state;
    expect(dMine.characters[dMine.activeCharacterId].skills.mining.xp).toBeGreaterThan(
      vMine.characters[vMine.activeCharacterId].skills.mining.xp
    );
  });

  it('enforces real Warrior vs Mage weapon, shield, and armor weight restrictions', () => {
    const warriorState = createInitialSaveState({
      seed: 1004,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const mageState = createInitialSaveState({
      seed: 1004,
      raceId: 'valeri',
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const warrior = warriorState.characters[warriorState.activeCharacterId];
    const mage = mageState.characters[mageState.activeCharacterId];

    const sword = contentRegistry.items.get('item_copper_blade')!;
    const shield = contentRegistry.items.get('item_wooden_buckler')!;
    const cuirass = contentRegistry.items.get('item_iron_cuirass')!;
    const wand = contentRegistry.items.get('item_apprentice_wand')!;

    expect(
      checkEquipEligibility(sword, { instanceId: '1', itemId: sword.id, tier: 'common', quantity: 1 }, warrior, contentRegistry)
        .canEquip
    ).toBe(true);
    expect(
      checkEquipEligibility(sword, { instanceId: '1', itemId: sword.id, tier: 'common', quantity: 1 }, mage, contentRegistry)
        .canEquip
    ).toBe(false);
    expect(
      checkEquipEligibility(shield, { instanceId: '2', itemId: shield.id, tier: 'common', quantity: 1 }, mage, contentRegistry)
        .canEquip
    ).toBe(false);
    expect(
      checkEquipEligibility(cuirass, { instanceId: '3', itemId: cuirass.id, tier: 'common', quantity: 1 }, mage, contentRegistry)
        .canEquip
    ).toBe(true);
    expect(
      checkEquipEligibility(wand, { instanceId: '4', itemId: wand.id, tier: 'common', quantity: 1 }, mage, contentRegistry)
        .canEquip
    ).toBe(true);
    expect(
      checkEquipEligibility(wand, { instanceId: '4', itemId: wand.id, tier: 'common', quantity: 1 }, warrior, contentRegistry)
        .canEquip
    ).toBe(false);
  });
});
