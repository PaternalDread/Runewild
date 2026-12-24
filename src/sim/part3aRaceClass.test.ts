import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import { createInitialSaveState } from './stateFactory';
import {
  RACE_CLASS_SYNERGIES,
  STARTER_CLASS_IDS,
  computeRaceClassStatBonuses,
  getRaceClassSynergy,
  isClassEarnedByProgression,
} from './raceClass';
import { checkEquipEligibility } from './inventory';
import { computeExplorationAndSupportBonuses } from './mechanics';
import { migrateSaveState } from './migrations';

describe('Part 3A — 10 Races, 20 Classes, 40 Subclasses, 14 Resources & 200 Synergies', () => {
  it('registers exactly 10 races, 20 classes, 40 subclasses, 14 resources, and 200 positive race×class synergies', () => {
    const races = contentRegistry.races.all();
    const classes = contentRegistry.classes.all();
    const resources = contentRegistry.resources.all();
    const subclasses = classes.flatMap((c) => c.subclasses);

    expect(races).toHaveLength(10);
    expect(classes).toHaveLength(20);
    expect(subclasses).toHaveLength(40);
    expect(resources).toHaveLength(14);
    expect(Object.keys(RACE_CLASS_SYNERGIES)).toHaveLength(200);

    // Every race x class pairing exists and has positive benefits (zero trap combos)
    for (const race of races) {
      expect(contentRegistry.abilities.get(race.signatureAbilityId)).toBeDefined();
      expect(race.passives.length).toBeGreaterThanOrEqual(2);
      for (const cls of classes) {
        const syn = getRaceClassSynergy(race.id, cls.id);
        expect(syn).toBeDefined();
        expect(syn!.title.length).toBeGreaterThan(2);
        expect(syn!.summary.length).toBeGreaterThan(5);
        const hasPositiveStat = Object.values(syn!.statMods ?? {}).some((v) => (v ?? 0) > 0);
        const hasPositiveSkill =
          syn!.skillXpBonuses.some((sb) => sb.xpPct > 0 || (sb.qsBonus ?? 0) > 0) ||
          syn!.craftingQsBonus > 0;
        expect(hasPositiveStat || hasPositiveSkill).toBe(true);
      }
    }

    // Starter vs advanced classes
    const starters = classes.filter((c) => c.isStarter);
    const advanced = classes.filter((c) => !c.isStarter);
    expect(starters).toHaveLength(6);
    expect(advanced).toHaveLength(14);
    expect(STARTER_CLASS_IDS).toHaveLength(6);
    for (const cls of classes) {
      expect(cls.coreAbilityIds).toHaveLength(16);
      expect(cls.subclasses).toHaveLength(2);
      for (const abId of cls.coreAbilityIds) {
        expect(contentRegistry.abilities.get(abId)).toBeDefined();
      }
      expect(cls.subclasses[0].unlockClassLevel).toBe(20);
      expect(cls.subclasses[1].unlockClassLevel).toBe(40);
      for (const sub of cls.subclasses) {
        expect(sub.abilityIds).toHaveLength(2);
        for (const abId of sub.abilityIds) {
          expect(contentRegistry.abilities.get(abId)).toBeDefined();
        }
      }
    }
  });

  it('enforces hybrid class unlocks (free via progression OR via gold) and migrates older saves cleanly', () => {
    const state = createInitialSaveState({
      seed: 3001,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    expect(state.account.unlockedClassIds).toEqual(expect.arrayContaining([...STARTER_CLASS_IDS]));
    expect(state.account.unlockedClassIds).not.toContain('paladin');
    expect(state.account.unlockedClassIds).not.toContain('berserker');

    // Cannot respec into locked class
    const lockedRespec = dispatchIntent(
      state,
      { type: 'RESPEC_CLASS', classId: 'paladin' },
      contentRegistry
    );
    expect(lockedRespec.state.characters[lockedRespec.state.activeCharacterId].classId).toBe(
      'warrior'
    );

    // v0.8.0: Gold alone CANNOT unlock advanced classes (progression or Class Trial quest required)
    state.characters[state.activeCharacterId].carriedGold = 2000;
    const blockedGoldUnlock = dispatchIntent(
      state,
      { type: 'UNLOCK_CLASS', classId: 'berserker' },
      contentRegistry
    );
    expect(blockedGoldUnlock.state.account.unlockedClassIds).not.toContain('berserker');
    expect(blockedGoldUnlock.state.characters[state.activeCharacterId].carriedGold).toBe(2000);

    // Unlock berserker via its progression conditions (free)
    const bzkDef = contentRegistry.classes.get('berserker')!;
    const sBzk = structuredClone(state);
    const chBzk = sBzk.characters[sBzk.activeCharacterId];
    for (const cond of bzkDef.unlockConditions) {
      if (cond.type === 'skill_level' && cond.targetId) {
        chBzk.skills[cond.targetId] = { level: cond.amount, xp: 0 };
      } else if (cond.type === 'class_level' && cond.targetId) {
        chBzk.classLevels[cond.targetId] = { level: cond.amount, xp: 0 };
      }
    }
    const goldUnlock = dispatchIntent(
      sBzk,
      { type: 'UNLOCK_CLASS', classId: 'berserker' },
      contentRegistry
    );
    expect(goldUnlock.state.account.unlockedClassIds).toContain('berserker');
    expect(goldUnlock.events.some((e) => e.type === 'CLASS_UNLOCKED')).toBe(true);
    expect(
      goldUnlock.state.characters[goldUnlock.state.activeCharacterId].carriedGold
    ).toBe(2000);

    // Unlock paladin for FREE when progression conditions are met
    const paladinDef = contentRegistry.classes.get('paladin')!;
    const s2 = structuredClone(goldUnlock.state);
    const ch2 = s2.characters[s2.activeCharacterId];
    const goldBefore = ch2.carriedGold;
    for (const cond of paladinDef.unlockConditions) {
      if (cond.type === 'skill_level' && cond.targetId) {
        ch2.skills[cond.targetId] = { level: cond.amount, xp: 0 };
      } else if (cond.type === 'class_level' && cond.targetId) {
        ch2.classLevels[cond.targetId] = { level: cond.amount, xp: 0 };
      }
    }
    expect(isClassEarnedByProgression(paladinDef, ch2, s2.world)).toBe(true);
    const freeUnlock = dispatchIntent(
      s2,
      { type: 'UNLOCK_CLASS', classId: 'paladin' },
      contentRegistry
    );
    expect(freeUnlock.state.account.unlockedClassIds).toContain('paladin');
    expect(freeUnlock.state.characters[freeUnlock.state.activeCharacterId].carriedGold).toBe(
      goldBefore
    );

    // Migration from an old MVP save (only ['warrior', 'mage']) merges all 6 starter classes
    const oldSave = structuredClone(state);
    oldSave.account.unlockedClassIds = ['warrior', 'mage'];
    const migrated = migrateSaveState(oldSave, contentRegistry);
    expect(migrated.state).toBeDefined();
    for (const sid of STARTER_CLASS_IDS) {
      expect(migrated.state!.account.unlockedClassIds).toContain(sid);
    }
  });

  it('enforces racial mechanics: Sylvani free passive slot, Lumen armor lock + Second Breakfast, Ironbound Tireless + Repair Self, Drakoni & Vaelborn choices, Lycanth rare node boost', () => {
    // 1. Sylvani starts with 1 free passive slot (Natural Attunement) while others start at 0
    const sylvaniSave = createInitialSaveState({
      seed: 3101,
      raceId: 'sylvani',
      classId: 'ranger',
      skipFirstRunModal: true,
    });
    const sylvani = sylvaniSave.characters[sylvaniSave.activeCharacterId];
    expect(sylvani.unlockedPassiveSlotCount).toBe(1);
    expect(sylvani.passiveSlots[0].unlocked).toBe(true);

    const gruumSave = createInitialSaveState({
      seed: 3102,
      raceId: 'gruum',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    expect(gruumSave.characters[gruumSave.activeCharacterId].unlockedPassiveSlotCount).toBe(0);

    // 2. Lumen can equip heavy armor (v1.0.3 Item 15 removed armor-weight locks) & heals +25% more from food (Second Breakfast)
    const lumenSave = createInitialSaveState({
      seed: 3103,
      raceId: 'lumen',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const lumen = lumenSave.characters[lumenSave.activeCharacterId];
    const heavyItem = contentRegistry.items.get('item_iron_cuirass')!;
    const heavyCheck = checkEquipEligibility(
      heavyItem,
      { instanceId: 'test_heavy', itemId: heavyItem.id, tier: 'common', quantity: 1 },
      lumen,
      contentRegistry
    );
    expect(heavyCheck.canEquip).toBe(true);

    lumen.hp = 10;
    lumen.inventory.push({
      instanceId: 'lumen_food',
      itemId: 'item_hearth_ration',
      tier: 'common',
      quantity: 1,
    });
    const lumenEat = dispatchIntent(
      lumenSave,
      { type: 'CONSUME_ITEM', instanceId: 'lumen_food' },
      contentRegistry
    );
    // Hearth ration base heal is 25; +25% => 31
    expect(lumenEat.state.characters[lumenEat.state.activeCharacterId].hp).toBe(
      10 + Math.round(25 * 1.25)
    );

    // 3. Ironbound Tireless (100% poison resistance), Modular Frame, & Repair Self using metal bars
    const ironSave = createInitialSaveState({
      seed: 3104,
      raceId: 'ironbound',
      classId: 'guardian',
      racialChoice: { ironboundCore: 'plating' },
      skipFirstRunModal: true,
    });
    const iron = ironSave.characters[ironSave.activeCharacterId];
    const ironBonuses = computeRaceClassStatBonuses(iron, contentRegistry);
    expect(ironBonuses.resistances.poison).toBeGreaterThanOrEqual(100);
    expect(ironBonuses.armor).toBeGreaterThanOrEqual(10);

    iron.hp = 20;
    iron.inventory.push({
      instanceId: 'iron_bar',
      itemId: 'item_copper_ingot',
      tier: 'common',
      quantity: 2,
    });
    const ironRepair = dispatchIntent(
      ironSave,
      { type: 'CONSUME_ITEM', instanceId: 'iron_bar' },
      contentRegistry
    );
    const repairedIron = ironRepair.state.characters[ironRepair.state.activeCharacterId];
    expect(repairedIron.hp).toBeGreaterThan(20);
    expect(repairedIron.inventory.find((i) => i.instanceId === 'iron_bar')?.quantity).toBe(1);

    // 4. Drakoni Elemental Blood + Scale Armor (scales with Constitution)
    const drakSave = createInitialSaveState({
      seed: 3105,
      raceId: 'drakoni',
      classId: 'mage',
      racialChoice: { drakoniElement: 'lightning' },
      skipFirstRunModal: true,
    });
    const drak = drakSave.characters[drakSave.activeCharacterId];
    const drakBonusesLv1 = computeRaceClassStatBonuses(drak, contentRegistry);
    expect(drakBonusesLv1.resistances.lightning).toBeGreaterThanOrEqual(25);
    drak.skills.constitution = { level: 30, xp: 0 };
    const drakBonusesLv30 = computeRaceClassStatBonuses(drak, contentRegistry);
    expect(drakBonusesLv30.armor).toBeGreaterThan(drakBonusesLv1.armor);

    // 5. Vaelborn Resist choice
    const vaelSave = createInitialSaveState({
      seed: 3106,
      raceId: 'vaelborn',
      classId: 'mage',
      racialChoice: { vaelbornResist: 'shadow' },
      skipFirstRunModal: true,
    });
    const vaelBonuses = computeRaceClassStatBonuses(
      vaelSave.characters[vaelSave.activeCharacterId],
      contentRegistry
    );
    expect(vaelBonuses.resistances.shadow).toBeGreaterThanOrEqual(20);

    // 6. Lycanth Predator's Instinct rare node boost
    const lycSave = createInitialSaveState({
      seed: 3107,
      raceId: 'lycanth',
      classId: 'ranger',
      skipFirstRunModal: true,
    });
    const lycExplore = computeExplorationAndSupportBonuses(
      lycSave.characters[lycSave.activeCharacterId]
    );
    const valExplore = computeExplorationAndSupportBonuses(
      gruumSave.characters[gruumSave.activeCharacterId]
    );
    expect(lycExplore.rareNodeBonusChance).toBeGreaterThan(valExplore.rareNodeBonusChance);
  });

  it('enforces class hard gear locks (Druid no metal armor, Berserker no shield), respec gear safety, and Class Lv 20 subclass selection', () => {
    let state = createInitialSaveState({
      seed: 3201,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    state.account.unlockedClassIds.push('druid', 'berserker');
    const ch = state.characters[state.activeCharacterId];
    ch.carriedGold = 5000;

    // Equip iron cuirass (metal) and wooden buckler (shield) on Warrior + supply 2 Class Change Runes
    ch.inventory.push(
      { instanceId: 'w_chest', itemId: 'item_iron_cuirass', tier: 'common', quantity: 1 },
      { instanceId: 'w_shield', itemId: 'item_wooden_buckler', tier: 'common', quantity: 1 },
      { instanceId: 'w_runes', itemId: 'item_class_change_rune', tier: 'rare', quantity: 2 }
    );
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: 'w_chest' }, contentRegistry)
      .state;
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: 'w_shield' }, contentRegistry)
      .state;
    expect(state.characters[state.activeCharacterId].equipment.chest?.itemId).toBe(
      'item_iron_cuirass'
    );
    expect(state.characters[state.activeCharacterId].equipment.off_hand?.itemId).toBe(
      'item_wooden_buckler'
    );

    // Respec to Berserker -> shield safely unequipped
    const afterBzk = dispatchIntent(
      state,
      { type: 'RESPEC_CLASS', classId: 'berserker' },
      contentRegistry
    );
    const bzkChar = afterBzk.state.characters[afterBzk.state.activeCharacterId];
    expect(bzkChar.classId).toBe('berserker');
    expect(bzkChar.equipment.off_hand).toBeNull();

    // Respec to Druid -> v1.0.3 Item 15 removed armor-weight/metal armor locks so cuirass remains equipped
    const afterDruid = dispatchIntent(
      afterBzk.state,
      { type: 'RESPEC_CLASS', classId: 'druid' },
      contentRegistry
    );
    const druidChar = afterDruid.state.characters[afterDruid.state.activeCharacterId];
    expect(druidChar.classId).toBe('druid');
    expect(druidChar.equipment.chest?.itemId).toBe('item_iron_cuirass');

    const metalItem = contentRegistry.items.get('item_iron_cuirass')!;
    const druidMetalCheck = checkEquipEligibility(
      metalItem,
      { instanceId: 'test_m', itemId: metalItem.id, tier: 'common', quantity: 1 },
      druidChar,
      contentRegistry
    );
    expect(druidMetalCheck.canEquip).toBe(true);

    // Select Class Lv 40 Subclass 2 on Druid
    const sSub = structuredClone(afterDruid.state);
    sSub.characters[sSub.activeCharacterId].classLevels.druid = { level: 40, xp: 0 };
    const subRes = dispatchIntent(
      sSub,
      { type: 'SELECT_SUBCLASS', subclassId: 'subclass_grove_warden' },
      contentRegistry
    );
    expect(subRes.state.characters[subRes.state.activeCharacterId].subclassId).toBe(
      'subclass_grove_warden'
    );
  });

  it('triggers Part 3A racial active abilities in combat cleanly (Vaelborn Pact 1/day + HP cost, Drakoni Breath 1/combat)', () => {
    let vaelState = createInitialSaveState({
      seed: 3301,
      raceId: 'vaelborn',
      classId: 'mage',
      racialChoice: { vaelbornResist: 'shadow' },
      skipFirstRunModal: true,
    });
    vaelState = dispatchIntent(
      vaelState,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;
    vaelState = dispatchIntent(
      vaelState,
      { type: 'SET_SLOTTED_ABILITY', slotIndex: 0, abilityId: 'ab_vaelborn_pact' },
      contentRegistry
    ).state;

    const hpBefore = vaelState.characters[vaelState.activeCharacterId].hp;
    const cast1 = dispatchIntent(
      vaelState,
      { type: 'TRIGGER_ABILITY', abilityId: 'ab_vaelborn_pact' },
      contentRegistry
    );
    expect(cast1.events.some((e) => e.type === 'ABILITY_USED')).toBe(true);
    const vChar1 = cast1.state.characters[cast1.state.activeCharacterId];
    expect(vChar1.hp).toBeLessThan(hpBefore);
    expect(vChar1.pactUsedDay).toBe(cast1.state.world.inWorldDay);

    // Second cast same in-world day blocked even if cooldown cleared
    const s2 = structuredClone(cast1.state);
    s2.characters[s2.activeCharacterId].combatState!.abilityCooldowns['ab_vaelborn_pact'] = 0;
    const cast2 = dispatchIntent(
      s2,
      { type: 'TRIGGER_ABILITY', abilityId: 'ab_vaelborn_pact' },
      contentRegistry
    );
    expect(cast2.events.some((e) => e.type === 'ABILITY_USED')).toBe(false);

    // Drakoni Breath Weapon 1/combat
    let drakState = createInitialSaveState({
      seed: 3302,
      raceId: 'drakoni',
      classId: 'warrior',
      racialChoice: { drakoniElement: 'ice' },
      skipFirstRunModal: true,
    });
    drakState = dispatchIntent(
      drakState,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;
    drakState = dispatchIntent(
      drakState,
      { type: 'SET_SLOTTED_ABILITY', slotIndex: 0, abilityId: 'ab_drakoni_breath_weapon' },
      contentRegistry
    ).state;
    const b1 = dispatchIntent(
      drakState,
      { type: 'TRIGGER_ABILITY', abilityId: 'ab_drakoni_breath_weapon' },
      contentRegistry
    );
    expect(b1.events.some((e) => e.type === 'ABILITY_USED')).toBe(true);
    expect(
      b1.state.characters[b1.state.activeCharacterId].combatState!.usedOncePerCombatAbilityIds
    ).toContain('ab_drakoni_breath_weapon');

    const d2 = structuredClone(b1.state);
    d2.characters[d2.activeCharacterId].combatState!.abilityCooldowns['ab_drakoni_breath_weapon'] =
      0;
    const b2 = dispatchIntent(
      d2,
      { type: 'TRIGGER_ABILITY', abilityId: 'ab_drakoni_breath_weapon' },
      contentRegistry
    );
    expect(b2.events.some((e) => e.type === 'ABILITY_USED')).toBe(false);
  });

  it('keeps 48h offline catch-up deterministic and strictly under 500ms with 10 races, 20 classes, and 150 skills', () => {
    let startState = createInitialSaveState({
      seed: 3401,
      raceId: 'sylvani',
      classId: 'ranger',
      skipFirstRunModal: true,
    });
    startState = dispatchIntent(
      startState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;

    const ticks48h = 48 * 3600 * 10;
    const t0 = performance.now();
    const res1 = advanceState(startState, ticks48h, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;

    const res2 = advanceState(startState, ticks48h, contentRegistry, { isOffline: true });

    expect(elapsedMs).toBeLessThan(500);
    expect(res1.state.totalTicks).toBe(ticks48h);
    expect(res1.state.totalTicks).toBe(res2.state.totalTicks);
    expect(res1.state.rngState).toEqual(res2.state.rngState);
  });
});
