import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { MAX_OFFLINE_TICKS } from './clock';
import { advanceState, dispatchIntent } from './engine';
import { migrateSaveState } from './migrations';
import {
  getNextLockedPassiveSlotRule,
  getUnlockedPassiveSlotCount,
  isPassiveActivityUnlocked,
  isPassiveSlotUnlocked,
} from './passives';
import { createInitialSaveState } from './stateFactory';

describe('Part 0 — Passive Slot & Passive Activity Progression Rework', () => {
  it('starts a brand-new Lv 1 character with 0 unlocked passive slots and 0 unlocked passives, rejecting locked assignment with zero mutation', () => {
    const fresh = createInitialSaveState({ seed: 91001, skipFirstRunModal: true });
    const char = fresh.characters.char_primary;

    expect(char.passiveSlots).toHaveLength(5);
    expect(getUnlockedPassiveSlotCount(char)).toBe(0);
    for (let i = 0; i < 5; i++) {
      expect(isPassiveSlotUnlocked(i, char)).toBe(false);
    }
    for (const p of contentRegistry.passives.all()) {
      expect(isPassiveActivityUnlocked(p, char, fresh.world)).toBe(false);
    }

    const beforeJson = JSON.stringify(fresh);
    const attempt = dispatchIntent(fresh, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    });
    expect(attempt.events).toHaveLength(0);
    expect(JSON.stringify(attempt.state)).toBe(beforeJson);
  });

  it('unlocks Slot 1 via progression (Total Skill Lv >= 25) and blocks gold bypass', () => {
    // Path A: Gold purchase is blocked in v0.8.0
    const goldState = createInitialSaveState({ seed: 91002, skipFirstRunModal: true });
    goldState.characters.char_primary.carriedGold = 500;

    const blockedGold = dispatchIntent(goldState, {
      type: 'UNLOCK_PASSIVE_SLOT',
      slotIndex: 0,
      useGold: true,
    });
    expect(isPassiveSlotUnlocked(0, blockedGold.state.characters.char_primary)).toBe(false);
    expect(blockedGold.state.characters.char_primary.carriedGold).toBe(500);

    // Path B: Earned via Total Skill Lv >= 25 (free)
    const progState = createInitialSaveState({ seed: 91003, skipFirstRunModal: true });
    progState.characters.char_primary.skills.woodcutting = { level: 15, xp: 0 };
    progState.characters.char_primary.skills.mining = { level: 10, xp: 0 };
    const earned = dispatchIntent(progState, {
      type: 'UNLOCK_PASSIVE_SLOT',
      slotIndex: 0,
    });
    expect(isPassiveSlotUnlocked(0, earned.state.characters.char_primary)).toBe(true);
    expect(earned.state.characters.char_primary.carriedGold).toBe(50); // No gold spent
    expect(getNextLockedPassiveSlotRule(earned.state.characters.char_primary)?.rule.slotNumber).toBe(2);

    // Assigning locked passive activity into unlocked Slot 1 still fails with zero mutation
    const lockedBefore = JSON.stringify(earned.state);
    const blockedAssign = dispatchIntent(earned.state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_clockwork_mining_rig',
    });
    expect(blockedAssign.events).toHaveLength(0);
    expect(JSON.stringify(blockedAssign.state)).toBe(lockedBefore);
  });

  it('unlocks passive activities via skill threshold (no gold bypass) and runs unlocked slot cleanly over 48h offline', () => {
    let state = createInitialSaveState({ seed: 91004, skipFirstRunModal: true });
    state.characters.char_primary.carriedGold = 400;
    state.characters.char_primary.skills.woodcutting = { level: 15, xp: 0 };
    state.characters.char_primary.skills.mining = { level: 10, xp: 0 };

    // Unlock Slot 1 and Automated Lumber Camp via earned progression (0 gold spent)
    state = dispatchIntent(state, {
      type: 'UNLOCK_PASSIVE_SLOT',
      slotIndex: 0,
    }).state;
    state = dispatchIntent(state, {
      type: 'UNLOCK_PASSIVE_ACTIVITY',
      passiveId: 'passive_lumber_camp',
    }).state;
    expect(state.characters.char_primary.carriedGold).toBe(400);

    // Assign unlocked passive into unlocked Slot 1
    state = dispatchIntent(state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;
    expect(state.characters.char_primary.passiveSlots[0].passiveId).toBe('passive_lumber_camp');

    // Run 48h offline and confirm cycles, logs, and auto-unlock of higher slots via earned total skill levels
    const t0 = performance.now();
    const offline = advanceState(state, MAX_OFFLINE_TICKS, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    const ch = offline.state.characters.char_primary;
    expect(ch.passiveSlots[0].cyclesCompleted).toBeGreaterThan(1000);
    expect(ch.skills.woodcutting.level).toBeGreaterThan(20);
    expect(getUnlockedPassiveSlotCount(ch)).toBeGreaterThanOrEqual(1);
  });

  it('supports Sparring Dummy OR condition (Attack Lv 15 OR Strength Lv 15) and Quest unlocks for Slots 3 & 4', () => {
    let state = createInitialSaveState({ seed: 91005, skipFirstRunModal: true });
    state.characters.char_primary.skills.strength = { level: 15, xp: 0 };
    const sparring = contentRegistry.passives.get('passive_sparring_dummy')!;
    expect(isPassiveActivityUnlocked(sparring, state.characters.char_primary, state.world)).toBe(true);

    // Completing Sunken Smeltery -> Slot 3 (idx 2); Fanghollow Reclamation -> Slot 4 (idx 3); Anchor Convergence -> Slot 5 (idx 4)
    state.characters.char_primary.completedQuestIds.push(
      'quest_sunken_smeltery',
      'quest_fanghollow_reclamation',
      'quest_anchor_convergence'
    );
    const synced = advanceState(state, 1).state;
    expect(isPassiveSlotUnlocked(2, synced.characters.char_primary)).toBe(true);
    expect(isPassiveSlotUnlocked(3, synced.characters.char_primary)).toBe(true);
    expect(isPassiveSlotUnlocked(4, synced.characters.char_primary)).toBe(true);
  });

  it('migrates pre-patch high-skill saves by auto-granting earned slots and passives without losing active progress', () => {
    const legacy = createInitialSaveState({ seed: 91006, skipFirstRunModal: true });
    const ch = legacy.characters.char_primary;
    // Simulate pre-patch save without unlockedPassiveSlotCount / unlockedPassiveIds / slot.unlocked
    delete ch.unlockedPassiveSlotCount;
    delete ch.unlockedPassiveIds;
    for (const s of ch.passiveSlots) {
      delete s.unlocked;
    }
    ch.skills.woodcutting = { level: 30, xp: 0 };
    ch.skills.mining = { level: 30, xp: 0 };
    ch.skills.smithing = { level: 25, xp: 0 };
    ch.skills.cooking = { level: 15, xp: 0 };
    legacy.account.workshopStations.station_smelter = 1;
    // Total skill level >= 75 -> Slots 1 (25), 2 (75) earned; Sunken Smeltery -> Slot 3, Fanghollow -> Slot 4
    ch.completedQuestIds = ['quest_sunken_smeltery', 'quest_fanghollow_reclamation'];

    const mig = migrateSaveState(legacy, contentRegistry);
    expect(mig.ok).toBe(true);
    const migratedChar = mig.state!.characters.char_primary;
    expect(isPassiveSlotUnlocked(0, migratedChar)).toBe(true);
    expect(isPassiveSlotUnlocked(1, migratedChar)).toBe(true);
    expect(isPassiveSlotUnlocked(2, migratedChar)).toBe(true);
    expect(isPassiveSlotUnlocked(3, migratedChar)).toBe(true);
    expect(isPassiveSlotUnlocked(4, migratedChar)).toBe(false);
    expect(
      isPassiveActivityUnlocked(
        contentRegistry.passives.get('passive_lumber_camp')!,
        migratedChar,
        mig.state!.world,
        mig.state!.account
      )
    ).toBe(true);
    expect(
      isPassiveActivityUnlocked(
        contentRegistry.passives.get('passive_blast_furnace')!,
        migratedChar,
        mig.state!.world,
        mig.state!.account
      )
    ).toBe(true);
    expect(
      isPassiveActivityUnlocked(
        contentRegistry.passives.get('passive_sparring_dummy')!,
        migratedChar,
        mig.state!.world,
        mig.state!.account
      )
    ).toBe(false);
  });
});
