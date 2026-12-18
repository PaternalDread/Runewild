import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { OFFLINE_MAX_TICKS } from './offlineSummary';
import { advanceState, dispatchIntent } from './engine';
import { migrateSaveState } from './migrations';
import {
  applyPartyWipeOnDraft,
  computeCooperativeYieldShare,
  computeGatheringPartyAura,
} from './party';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';

describe('Runewild v1.0.0 — Persistent 8-Member Party, Gathering Aura, Wipe Recovery, Migration & 48h Perf/Parity', () => {
  it('1. forms up to 8-member persistent combat party, snapshots/pauses alts with PAUSED_IN_PARTY, supports role overrides, and restores exact alt tasks on leave/disband', () => {
    let state = createInitialSaveState({
      seed: 10101,
      characterName: 'Commander',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    // Unlock all 20 classes so we can form a diverse 8-member party
    state.account.unlockedClassIds = contentRegistry.classes.all().map((c) => c.id);
    const leaderId = state.activeCharacterId;
    const altIds: string[] = [];

    // Create 7 alt characters (total 8) and put each on an active gathering task
    const classes = contentRegistry.classes
      .all()
      .map((c) => c.id)
      .filter((id) => id !== 'warrior')
      .slice(0, 7);
    expect(classes.length).toBe(7);
    for (let i = 0; i < 7; i++) {
      state = dispatchIntent(
        state,
        {
          type: 'CREATE_CHARACTER',
          name: `Ally${i + 1}`,
          raceId: 'valeri',
          classId: classes[i],
        },
        contentRegistry
      ).state;
      const altId = state.activeCharacterId;
      altIds.push(altId);
      state = dispatchIntent(
        state,
        { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
        contentRegistry
      ).state;
    }

    // Switch back to leader and form an 8-member dungeon party
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leaderId },
      contentRegistry
    ).state;
    const formRes = dispatchIntent(
      state,
      {
        type: 'FORM_PARTY',
        mode: 'dungeon',
        memberIds: altIds,
        roles: { [altIds[0]]: 'dps', [altIds[1]]: 'healer' },
      },
      contentRegistry
    );
    state = formRes.state;
    expect(state.account.partyState?.active).toBe(true);
    expect(state.account.partyState?.members.length).toBe(8);
    expect(state.account.partyState?.members.find((m) => m.characterId === altIds[1])?.role).toBe(
      'healer'
    );

    // Every non-leader alt is paused with PAUSED_IN_PARTY snapshot
    for (const id of altIds) {
      expect(state.characters[id].partyPaused).toBe(true);
      expect(state.characters[id].activeTask.pausedReason).toBe('PAUSED_IN_PARTY');
      expect(state.characters[id].pausedPartySnapshot?.activeTask.targetId).toBe('act_chop_birch');
    }

    // Override a member role dynamically
    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_MEMBER_ROLE', characterId: altIds[2], role: 'support' },
      contentRegistry
    ).state;
    expect(state.account.partyState?.members.find((m) => m.characterId === altIds[2])?.role).toBe(
      'support'
    );

    // Single alt leaving restores its exact snapshot while rest of party stays active
    state = dispatchIntent(
      state,
      { type: 'LEAVE_PARTY', characterId: altIds[0] },
      contentRegistry
    ).state;
    expect(state.account.partyState?.members.length).toBe(7);
    expect(state.characters[altIds[0]].partyPaused).toBe(false);
    expect(state.characters[altIds[0]].activeTask.pausedReason).toBeUndefined();
    expect(state.characters[altIds[0]].activeTask.targetId).toBe('act_chop_birch');

    // Disbanding party restores all remaining alts cleanly
    state = dispatchIntent(state, { type: 'DISBAND_PARTY' }, contentRegistry).state;
    expect(state.account.partyState).toBeNull();
    for (const id of altIds) {
      expect(state.characters[id].partyPaused).toBe(false);
      expect(state.characters[id].activeTask.pausedReason).toBeUndefined();
      expect(state.characters[id].activeTask.targetId).toBe('act_chop_birch');
    }
  });

  it('2. runs Cooperative Gathering Party Aura without pausing alts and computes exact deterministic proportional yield shares', () => {
    let state = createInitialSaveState({
      seed: 10102,
      characterName: 'GatherLead',
      skipFirstRunModal: true,
    });
    const leadId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'GatherAlt1', raceId: 'sylvani', classId: 'ranger' },
      contentRegistry
    ).state;
    const alt1 = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'GatherAlt2', raceId: 'dweorg', classId: 'warrior' },
      contentRegistry
    ).state;
    const alt2 = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leadId },
      contentRegistry
    ).state;

    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'gathering', memberIds: [alt1, alt2] },
      contentRegistry
    ).state;

    // Cooperative gathering NEVER pauses alts
    expect(state.characters[alt1].partyPaused).toBe(false);
    expect(state.characters[alt2].partyPaused).toBe(false);

    const aura = computeGatheringPartyAura(state, leadId);
    expect(aura.activeMembers).toBe(3);
    expect(aura.speedPct).toBe(6); // +3% * 2 extra
    expect(aura.yieldPct).toBe(8); // +4% * 2 extra
    expect(aura.qsBonus).toBe(0.1); // +0.05 * 2 extra
    expect(aura.rareNodePct).toBe(4); // +2% * 2 extra

    // Deterministic proportional yield split sums exactly to totalYield
    const shares = computeCooperativeYieldShare(
      [
        { characterId: leadId, skillLevel: 50, contributedTicks: 600 },
        { characterId: alt1, skillLevel: 25, contributedTicks: 600 },
        { characterId: alt2, skillLevel: 25, contributedTicks: 600 },
      ],
      100
    );
    expect(shares[leadId] + shares[alt1] + shares[alt2]).toBe(100);
    expect(shares[leadId]).toBe(50);
    expect(shares[alt1]).toBe(25);
    expect(shares[alt2]).toBe(25);
  });

  it('3. applies Party Wipe 15% durability penalty and restores paused alts so remaining offline ticks resume alt queues', () => {
    let state = createInitialSaveState({
      seed: 10103,
      characterName: 'WipeLeader',
      skipFirstRunModal: true,
    });
    const leadId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'rare', quantity: 1 },
      contentRegistry
    ).state;
    const leadArmor = state.characters[leadId].inventory.find(
      (i) => i.itemId === 'item_iron_cuirass'
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: leadArmor.instanceId },
      contentRegistry
    ).state;
    state.characters[leadId].equipment.chest!.maxDurability = 100;
    state.characters[leadId].equipment.chest!.durability = 100;

    state.account.unlockedClassIds = contentRegistry.classes.all().map((c) => c.id);
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'WipeAlt', raceId: 'valeri', classId: 'cleric' },
      contentRegistry
    ).state;
    const altId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;

    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leadId },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'dungeon', memberIds: [altId] },
      contentRegistry
    ).state;
    expect(state.characters[altId].partyPaused).toBe(true);

    const events: import('../types/schema').SimEvent[] = [];
    const wipeRes = applyPartyWipeOnDraft({
      state,
      leaderId: leadId,
      wipeTick: state.totalTicks,
      events,
    });
    expect(wipeRes.durabilityDamagedMembers).toBeGreaterThanOrEqual(1);
    expect(wipeRes.restoredMemberIds).toContain(altId);
    // 15% durability penalty applied (100 -> 85)
    expect(state.characters[leadId].equipment.chest?.durability).toBe(85);
    // Party disbanded & alt restored cleanly
    expect(state.account.partyState).toBeNull();
    expect(state.characters[altId].partyPaused).toBe(false);
    expect(state.characters[altId].activeTask.targetId).toBe('act_chop_birch');

    // Remaining ticks now progress the resumed alt cleanly
    const cyclesBefore = state.characters[altId].activeTask.cyclesCompleted;
    const afterTicks = advanceState(state, 300, contentRegistry, { isOffline: true }).state;
    expect(afterTicks.characters[altId].activeTask.cyclesCompleted).toBeGreaterThan(cyclesBefore);
  });

  it('4. preserves lossless 0.9.2 -> 1.0.0 migration, bit-for-bit tick-vs-batched parity, save < 2MB, and 48h offline catch-up < 500ms', () => {
    // Lossless 0.9.2 -> 1.0.0 migration
    const v092 = createInitialSaveState({ seed: 10104, skipFirstRunModal: true });
    v092.contentVersion = '0.9.2';
    const charId = v092.activeCharacterId;
    v092.characters[charId].carriedGold = 4321;
    v092.account.legacyPoints = 77;
    const mig = migrateSaveState(v092, contentRegistry);
    expect(mig.ok).toBe(true);
    expect(mig.state!.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(mig.state!.contentVersion).toBe('1.0.2');
    expect(mig.state!.characters[charId].carriedGold).toBe(4321);
    expect(mig.state!.account.legacyPoints).toBe(77);
    expect(mig.state!.account.heirloomVault).toBeDefined();
    expect(mig.state!.account.profile).toBeDefined();

    // Bit-for-bit 1-tick loop vs batched chunk parity (600 ticks)
    let base = createInitialSaveState({ seed: 10105, skipFirstRunModal: true });
    base = dispatchIntent(
      base,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;

    let stepByStep = structuredClone(base);
    for (let i = 0; i < 600; i++) {
      stepByStep = advanceState(stepByStep, 1, contentRegistry, { isOffline: false }).state;
    }
    const batched = advanceState(structuredClone(base), 600, contentRegistry, {
      isOffline: false,
    }).state;
    expect(stepByStep).toEqual(batched);

    // 48h offline catch-up (1,728,000 ticks) < 500ms and serialized save < 2MB
    const t0 = performance.now();
    const offline48h = advanceState(structuredClone(base), OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    });
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
    expect(offline48h.state.totalTicks).toBe(base.totalTicks + OFFLINE_MAX_TICKS);

    const serializedBytes = Buffer.byteLength(JSON.stringify(offline48h.state), 'utf8');
    expect(serializedBytes).toBeLessThan(2 * 1024 * 1024);
  });
});
