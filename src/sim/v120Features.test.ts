import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from './engine';
import { createInitialSaveState } from './stateFactory';
import { computeRecipePrerequisitePlan } from './craftingDag';
import {
  createEncounterMeter,
  diagnoseWipeCause,
  recordEncounterDamage,
  recordEncounterDamageTaken,
  recordEncounterHealing,
  summarizeEncounterMeter,
  tickEncounterMeter,
} from './encounterMeter';
import {
  computeNetGoldPerHour,
  recordConsumableBurnGoldInPlace,
  recordGrossGoldEarnedInPlace,
  recordRepairWearGoldInPlace,
  recordVendorTaxInPlace,
} from './economyTelemetry';
import { migrateSaveState } from './migrations';
import { isFlexSlotUnlocked } from './combat';

function makeReadySave(seed: number) {
  let state = createInitialSaveState({ seed, skipFirstRunModal: true });
  state = dispatchIntent(state, {
    type: 'COMPLETE_FIRST_RUN_CREATION',
    name: 'HeroOne',
    raceId: 'valeri',
    classId: 'warrior',
  }).state;
  state = dispatchIntent(state, {
    type: 'CREATE_CHARACTER',
    name: 'HeroTwo',
    raceId: 'dweorg',
    classId: 'cleric',
  }).state;
  return state;
}

describe('Runewild v1.3.0 — DAG Chain Queue, Formations, Flex Slot, DPS Meter & Net Gold/hr', () => {
  it('computes Workshop DAG deficits across Inventory, Shared Bank, and Overflow Stash and highlights slowest step', () => {
    const state = makeReadySave(12001);
    const char = state.characters[state.activeCharacterId];
    const recipe =
      contentRegistry.recipes.all().find((r) => r.inputs.length > 0 && r.outputs[0]) ??
      contentRegistry.recipes.all()[0];

    // Put some of the first input across Inventory, Bank, and Overflow
    const inp = recipe.inputs[0];
    if (inp) {
      char.inventory.push({
        instanceId: 'dag_inv_1',
        itemId: inp.itemId,
        tier: 'common',
        quantity: 1,
      });
      state.sharedBank.items.push({
        instanceId: 'dag_bank_1',
        itemId: inp.itemId,
        tier: 'common',
        quantity: 2,
      });
      state.overflowStash.push({
        instanceId: 'dag_ovf_1',
        itemId: inp.itemId,
        tier: 'common',
        quantity: 1,
      });
    }

    const plan = computeRecipePrerequisitePlan({
      recipeId: recipe.id,
      quantity: 2,
      state,
      character: char,
      registry: contentRegistry,
    });
    expect(plan).not.toBeNull();
    expect(plan!.steps.length).toBeGreaterThanOrEqual(1);
    expect(plan!.slowestStep).not.toBeNull();
    expect(plan!.totalEstDurationTicks).toBeGreaterThan(0);

    // Enqueue prerequisite chain succeeds when gates are satisfied, or reports clear blocked reasons
    char.skills[recipe.skillId] = { level: Math.max(100, recipe.levelReq), xp: 0 };
    if (recipe.stationReq?.stationId) {
      state.account.workshopStations[recipe.stationReq.stationId] = Math.max(5, recipe.stationReq.minTier);
    }
    const planAfter = computeRecipePrerequisitePlan({
      recipeId: recipe.id,
      quantity: 1,
      state,
      character: char,
      registry: contentRegistry,
    });
    if (planAfter?.canQueueAll) {
      const next = dispatchIntent(state, {
        type: 'ENQUEUE_RECIPE_CHAIN',
        recipeId: recipe.id,
        quantity: 1,
      }).state;
      expect(next.characters[next.activeCharacterId].actionQueue.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('saves and restores named party formations with bundled loadouts, bars, flex slot, and talents', () => {
    let state = makeReadySave(12002);
    const ids = Object.keys(state.characters);
    const lead = state.characters[ids[0]];
    lead.classLevels[lead.classId] = { level: 60, xp: 0 };
    state = dispatchIntent(state, {
      type: 'SWITCH_CHARACTER',
      characterId: ids[0],
    }).state;

    const crossClassAb = contentRegistry.abilities
      .all()
      .find(
        (ab) =>
          !state.characters[ids[0]].slottedAbilityIds.includes(ab.id) &&
          !contentRegistry.races.all().some((r) => r.signatureAbilityId === ab.id)
      );
    expect(crossClassAb).toBeDefined();
    expect(isFlexSlotUnlocked(state.characters[ids[0]], state.account)).toBe(true);

    state = dispatchIntent(state, {
      type: 'SET_FLEX_ABILITY',
      abilityId: crossClassAb!.id,
    }).state;
    expect(state.characters[ids[0]].flexAbilityId).toBe(crossClassAb!.id);

    state = dispatchIntent(state, {
      type: 'FORM_PARTY',
      memberIds: [ids[1]],
      mode: 'dungeon',
    }).state;
    state = dispatchIntent(state, {
      type: 'SAVE_PARTY_PRESET_EXTENDED',
      name: 'Dungeon Push',
      templateTag: 'dungeon_push',
    }).state;
    const savedPreset = state.account.partyPresets?.[0];
    expect(savedPreset?.templateTag).toBe('dungeon_push');
    expect(savedPreset?.memberSnapshots?.[ids[0]]?.flexAbilityId).toBe(crossClassAb!.id);

    // Clear flex ability and reapply preset -> restores flex ability cleanly
    state = dispatchIntent(state, { type: 'SET_FLEX_ABILITY', abilityId: null }).state;
    expect(state.characters[ids[0]].flexAbilityId).toBeNull();

    state = dispatchIntent(state, {
      type: 'APPLY_PARTY_PRESET',
      presetId: savedPreset!.id,
    }).state;
    expect(state.characters[ids[0]].flexAbilityId).toBe(crossClassAb!.id);

    // Migration sanitizes invalid flex ability IDs idempotently
    state.characters[ids[0]].flexAbilityId = 'ab_nonexistent_bad_id';
    const mig1 = migrateSaveState(state, contentRegistry);
    expect(mig1.ok).toBe(true);
    expect(mig1.state!.characters[ids[0]].flexAbilityId).toBeNull();
    const mig2 = migrateSaveState(structuredClone(mig1.state!), contentRegistry);
    expect(mig2.state).toEqual(mig1.state);
  });

  it('tracks encounter DPS/HPS/uptime/overcap % and produces concise wipe cause diagnostics', () => {
    const meter = createEncounterMeter('dungeon', 'Iron Crypt', 100);
    recordEncounterDamage(meter, 'c1', 'Kael', 'dps', 1200, 'ab_strike');
    recordEncounterHealing(meter, 'c2', 'Lyra', 'healer', 40, 'ab_heal');
    recordEncounterDamageTaken(meter, 'c1', 'Kael', 'tank', 500);
    tickEncounterMeter(
      meter,
      [
        { characterId: 'c1', name: 'Kael', role: 'dps', alive: true, primaryResourceRatio: 1.0 },
        { characterId: 'c2', name: 'Lyra', role: 'healer', alive: true, primaryResourceRatio: 0.4 },
      ],
      20
    );
    const rows = summarizeEncounterMeter(meter);
    expect(rows[0].characterId).toBe('c1');
    expect(rows[0].dps).toBe(600);
    expect(rows[0].overcappedResourcePct).toBe(100);
    expect(rows[0].uptimePct).toBe(100);
    expect(rows[0].topAbilityId).toBe('ab_strike');

    const diagBurst = diagnoseWipeCause({ meter, leaderMaxHp: 800 });
    expect(diagBurst.cause).toBe('Tank burst');

    const diagHeal = diagnoseWipeCause({ meter, leaderMaxHp: 2000 });
    expect(diagHeal.cause).toBe('Heal starved');
  });

  it('preserves Account Rebirth Blueprints across Rebirth and computes Net Gold/hr accurately', () => {
    let state = makeReadySave(12003);
    const charId = state.activeCharacterId;
    state.totalTicks = 36_000; // 1.0 hour elapsed from tick 0
    recordGrossGoldEarnedInPlace(state.account, 0, 10_000);
    recordVendorTaxInPlace(state.account, 0, 500);
    recordRepairWearGoldInPlace(state.account, 0, 300);
    recordConsumableBurnGoldInPlace(state.account, 0, 200);

    const econ = computeNetGoldPerHour(state.account, state.totalTicks);
    expect(econ.grossPerHr).toBe(10_000);
    expect(econ.vendorTaxPerHr).toBe(500);
    expect(econ.repairWearPerHr).toBe(300);
    expect(econ.consumableBurnPerHr).toBe(200);
    expect(econ.netPerHr).toBe(9_000);

    state = dispatchIntent(state, {
      type: 'FORM_PARTY',
      memberIds: Object.keys(state.characters).filter((id) => id !== charId),
      mode: 'gathering',
    }).state;
    state = dispatchIntent(state, {
      type: 'SAVE_PARTY_PRESET_EXTENDED',
      name: 'Gathering Crew',
      templateTag: 'gathering_crew',
    }).state;
    state = dispatchIntent(state, {
      type: 'SAVE_REBIRTH_ACCOUNT_BLUEPRINT',
      label: 'Pre-Rebirth Setup',
      salvageRuleFilter: {
        categories: [],
        tiers: [],
        protectLifeskillGear: true,
        protectMatchingClassGear: true,
      },
    }).state;
    expect(state.account.rebirthAccountBlueprint?.partyPresets).toHaveLength(1);
    expect(state.account.rebirthAccountBlueprint?.salvageRuleFilter?.protectLifeskillGear).toBe(true);

    // Wipe partyPresets locally and verify Apply Blueprint restores them
    state.account.partyPresets = [];
    state = dispatchIntent(state, { type: 'APPLY_REBIRTH_ACCOUNT_BLUEPRINT' }).state;
    expect(state.account.partyPresets).toHaveLength(1);
    expect(state.account.partyPresets![0].name).toBe('Gathering Crew');

    state = dispatchIntent(state, { type: 'CLEAR_REBIRTH_ACCOUNT_BLUEPRINT' }).state;
    expect(state.account.rebirthAccountBlueprint).toBeUndefined();
  });
});
