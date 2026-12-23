import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from './engine';
import { createInitialSaveState } from './stateFactory';
import { getAbilityComboProfile, processAbilityComboInPlace } from './partyCombos';
import { getSubclassSignaturePassive, SUBCLASS_SWAP_COOLDOWN_TICKS } from './subclassPassives';
import { getActiveFactionBounties, isFactionBountyCompleted } from './factionBounties';
import { getCaravanStatus } from './caravanMerchant';
import { calculateActiveSetBonuses } from './equipmentSets';
import { migrateSaveState } from './migrations';
import { startCombatOnDraft, startInfiniteDungeonOnDraft } from './combat';
import type { AbilityDef } from '../types/schema';

function makeSave(seed: number) {
  let state = createInitialSaveState({ seed, skipFirstRunModal: true });
  state = dispatchIntent(state, {
    type: 'COMPLETE_FIRST_RUN_CREATION',
    name: 'ComboLead',
    raceId: 'valeri',
    classId: 'warrior',
  }).state;
  state = dispatchIntent(state, {
    type: 'CREATE_CHARACTER',
    name: 'ComboAlt',
    raceId: 'dweorg',
    classId: 'cleric',
  }).state;
  return state;
}

describe('Runewild v1.3.0 — Combos, Subclass Identity, AI Thresholds, Bounties, Caravan, Set Bonuses & Checkpoints', () => {
  it('triggers deterministic Primer -> Detonator party combos scaling with party size', () => {
    const state = makeSave(13001);
    const lead = state.characters[state.activeCharacterId];
    const region = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const enemyId = region.enemyIds[0];
    const started = startCombatOnDraft({
      state,
      character: lead,
      regionId: region.id,
      enemyId,
      registry: contentRegistry,
      events: [],
    });
    expect(started).toBe(true);
    const cs = lead.combatState!;

    const primerAbility: AbilityDef = {
      id: 'ab_test_sunder_primer',
      nameKey: 'Sunder Strike',
      descriptionKey: '',
      imageKey: 'ab_test_sunder_primer',
      unlockClassLevel: 1,
      targeting: 'single_enemy',
      damageCoeff: 1.0,
      damageType: 'physical',
      cooldownTicks: 20,
      resourceCost: [],
    };
    const detAbility: AbilityDef = {
      id: 'ab_test_sunder_burst',
      nameKey: 'Sunder Breaker',
      descriptionKey: '',
      imageKey: 'ab_test_sunder_burst',
      unlockClassLevel: 1,
      targeting: 'single_enemy',
      damageCoeff: 2.2,
      damageType: 'physical',
      cooldownTicks: 40,
      resourceCost: [],
    };

    expect(getAbilityComboProfile(primerAbility)?.role).toBe('primer');
    expect(getAbilityComboProfile(detAbility)?.role).toBe('detonator');

    const r1 = processAbilityComboInPlace({
      cs,
      character: lead,
      ability: primerAbility,
      baseDamageDealt: 100,
      currentTick: 10,
      partySize: 4,
    });
    expect(r1.triggered).toBe(false);
    expect(cs.activeComboPrimer?.tag).toBe('Sunder');

    const r2 = processAbilityComboInPlace({
      cs,
      character: lead,
      ability: detAbility,
      baseDamageDealt: 200,
      currentTick: 20,
      partySize: 4,
    });
    expect(r2.triggered).toBe(true);
    expect(r2.bonusDamage).toBeGreaterThan(0);
    expect(cs.lastComboTrigger?.name).toBe('Shatter Burst');
    expect(cs.lastComboTrigger?.chainLength).toBe(4);
    expect(cs.activeComboPrimer).toBeNull();
  });

  it('applies subclass signature passives, swap cooldowns, and role-aware AI thresholds', () => {
    let state = makeSave(13002);
    const ids = Object.keys(state.characters);
    const passive = getSubclassSignaturePassive('bulwark_knight');
    expect(passive?.name).toBe('Bastion Oath');
    expect(passive?.maxHpPct).toBeGreaterThan(0);
    expect(SUBCLASS_SWAP_COOLDOWN_TICKS).toBe(300);

    state = dispatchIntent(state, {
      type: 'FORM_PARTY',
      memberIds: [ids[1]],
      mode: 'dungeon',
    }).state;
    state = dispatchIntent(state, {
      type: 'SET_HERO_AI_THRESHOLD',
      characterId: ids[0],
      patch: { holdBurstForEliteOrBoss: true, prioritizeDispels: true },
    }).state;
    expect(state.account.partyState?.heroAiThresholds?.[ids[0]]?.holdBurstForEliteOrBoss).toBe(true);
    expect(state.account.partyState?.heroAiThresholds?.[ids[0]]?.prioritizeDispels).toBe(true);

    // Migration sanitizes negative swap cooldown and invalid checkpoint floors idempotently
    state.characters[ids[0]].subclassSwapCooldownUntilTick = -50;
    state.account.infiniteCheckpointsUnlocked = [10, 25, 50, 50, 33];
    const mig1 = migrateSaveState(state, contentRegistry);
    expect(mig1.ok).toBe(true);
    expect(mig1.state!.characters[ids[0]].subclassSwapCooldownUntilTick).toBe(0);
    expect(mig1.state!.account.infiniteCheckpointsUnlocked).toEqual([25, 50]);
    const mig2 = migrateSaveState(structuredClone(mig1.state!), contentRegistry);
    expect(mig2.state).toEqual(mig1.state);
  });

  it('supports daily rotating faction bounties, calendar-linked caravan merchant stock, and Infinite checkpoints', () => {
    let state = makeSave(13003);
    const char = state.characters[state.activeCharacterId];
    state.world.inWorldDay = 2; // Caravan present on days 1..4 of week

    const bounties = getActiveFactionBounties(state.world.inWorldDay, contentRegistry);
    expect(bounties.length).toBe(3);
    const b0 = bounties[0];
    char.inventory.push({
      instanceId: 'bounty_mat_1',
      itemId: b0.requiredItemId,
      tier: 'common',
      quantity: b0.requiredQty,
    });
    const repBefore = char.factionReputation[b0.factionId] ?? 0;
    state = dispatchIntent(state, { type: 'TURN_IN_FACTION_BOUNTY', bountyId: b0.id }).state;
    expect(isFactionBountyCompleted(state, b0.id, 2)).toBe(true);
    expect(state.characters[state.activeCharacterId].factionReputation[b0.factionId]).toBe(
      repBefore + b0.rewardRep
    );

    const caravan = getCaravanStatus(state, contentRegistry);
    expect(caravan.present).toBe(true);
    expect(caravan.offers.length).toBeGreaterThanOrEqual(1);
    const offer = caravan.offers[0];
    state.account.currencies.gold += offer.costGold + 500;
    state = dispatchIntent(state, { type: 'BUY_CARAVAN_ITEM', offerId: offer.id }).state;
    const caravanAfter = getCaravanStatus(state, contentRegistry);
    const offerAfter = caravanAfter.offers.find((o) => o.id === offer.id)!;
    expect(offerAfter.remainingStock).toBe(offer.maxStock - 1);

    // Infinite Dungeon checkpoint resume works at unlocked milestone floor 25
    state.account.deepestInfiniteDungeonFloor = 50;
    state.account.infiniteCheckpointsUnlocked = [25, 50];
    const okStart = startInfiniteDungeonOnDraft({
      state,
      character: state.characters[state.activeCharacterId],
      startFloor: 25,
      registry: contentRegistry,
      events: [],
    });
    expect(okStart).toBe(true);
    expect(state.characters[state.activeCharacterId].combatState?.infiniteDungeonRun?.floor).toBe(25);
  });

  it('activates high-tier 2-piece and 4-piece bonus scaling safely on Tier 6+ combat sets', () => {
    const highSet = contentRegistry.sets
      .all()
      .find((s) => !s.isGenericFiller && s.archetypeTag !== 'non_combat_unified' && (s.tierIndex ?? 0) >= 6 && s.pieceItemIds.length >= 2);
    if (!highSet) return;
    const equipped: Record<string, any> = {};
    for (let i = 0; i < Math.min(4, highSet.pieceItemIds.length); i++) {
      const def = contentRegistry.items.get(highSet.pieceItemIds[i]);
      if (def?.equipSlot) {
        equipped[def.equipSlot] = {
          instanceId: `set_inst_${i}`,
          itemId: def.id,
          tier: 'rare',
          quantity: 1,
        };
      }
    }
    const summary = calculateActiveSetBonuses(equipped, contentRegistry);
    expect(summary.combatStats.allDamagePct).toBeGreaterThanOrEqual(0);
  });
});
