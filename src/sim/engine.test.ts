import { describe, expect, it } from 'vitest';
import { ASSET_MANIFEST, resolveAssetEntry } from '../assets/manifest';
import {
  DEFAULT_MAX_OFFLINE_HOURS,
  MAX_OFFLINE_TICKS,
  TICKS_PER_IN_WORLD_DAY,
  computeElapsedTicks,
  formatTicksDuration,
} from './clock';
import { advanceState, dispatchIntent } from './engine';
import { unlockPassivesForTesting } from './passives';
import { createSeedState, nextFloat, nextInt, nextUint32, weightedPick } from './rng';
import { createInitialSaveState } from './stateFactory';

describe('Runewild M1 — Pure Simulation Core & Determinism', () => {
  it('enforces exact determinism across identical saves and tick sequences', () => {
    const baseA = unlockPassivesForTesting(createInitialSaveState({ seed: 998877, characterName: 'Kael' }));
    const baseB = unlockPassivesForTesting(createInitialSaveState({ seed: 998877, characterName: 'Kael' }));

    const startA = dispatchIntent(baseA, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'woodcutting',
      label: 'Chop Birch',
      durationTicks: 30,
    }).state;

    const startB = dispatchIntent(baseB, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'woodcutting',
      label: 'Chop Birch',
      durationTicks: 30,
    }).state;

    const passiveA = dispatchIntent(startA, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'lumber_camp',
      durationTicks: 60,
    }).state;

    const passiveB = dispatchIntent(startB, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'lumber_camp',
      durationTicks: 60,
    }).state;

    const resA = advanceState(passiveA, 19_000);
    const resB = advanceState(passiveB, 19_000);

    expect(resA.state).toEqual(resB.state);
    expect(resA.events).toEqual(resB.events);
    expect(resA.state.world.inWorldDay).toBe(2);
    expect(resA.state.characters.char_primary.activeTask.cyclesCompleted).toBe(
      Math.floor(19_000 / 30)
    );
    expect(resA.state.characters.char_primary.passiveSlots[0].cyclesCompleted).toBe(
      Math.floor(19_000 / 60)
    );
  });

  it('replays +1 / +10 / +600 / +36k tick sequence twice from same seed with deep equality', () => {
    const runSequence = (seed: number) => {
      let s = dispatchIntent(unlockPassivesForTesting(createInitialSaveState({ seed })), {
        type: 'START_ACTIVE_TASK',
        kind: 'skill',
        targetId: 'woodcutting',
        label: 'Chop Birch Logs',
        durationTicks: 30,
      }).state;
      s = dispatchIntent(s, {
        type: 'ASSIGN_PASSIVE_SLOT',
        slotIndex: 0,
        passiveId: 'lumber_camp',
        durationTicks: 60,
      }).state;

      const allEvents = [];
      for (const step of [1, 10, 600, 36_000]) {
        const res = advanceState(s, step);
        s = res.state;
        allEvents.push(...res.events);
      }
      return { state: s, events: allEvents };
    };

    const run1 = runSequence(20261215);
    const run2 = runSequence(20261215);
    expect(run1.state).toEqual(run2.state);
    expect(run1.events).toEqual(run2.events);
    expect(run1.state.totalTicks).toBe(36_611);
  });

  it('persists rngState across JSON serialization and resumes deterministically', () => {
    const start = dispatchIntent(createInitialSaveState({ seed: 314159 }), {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'mining',
      durationTicks: 20,
    }).state;

    const mid = advanceState(start, 150).state;
    const serialized = JSON.stringify(mid);
    const rehydrated = JSON.parse(serialized) as typeof mid;

    expect(rehydrated.rngState).toEqual(mid.rngState);

    const continuedOriginal = advanceState(mid, 500);
    const continuedRehydrated = advanceState(rehydrated, 500);

    expect(continuedRehydrated.state).toEqual(continuedOriginal.state);
    expect(continuedRehydrated.events).toEqual(continuedOriginal.events);
  });

  it('produces identical state whether stepped tick-by-tick or batched', () => {
    let stepped = dispatchIntent(unlockPassivesForTesting(createInitialSaveState({ seed: 424242 })), {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'mining',
      durationTicks: 20,
    }).state;
    stepped = dispatchIntent(stepped, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 2,
      passiveId: 'clockwork_rig',
      durationTicks: 50,
    }).state;

    const batchedInput = structuredClone(stepped);
    for (let i = 0; i < 250; i++) {
      stepped = advanceState(stepped, 1).state;
    }
    const batched = advanceState(batchedInput, 250).state;

    expect(stepped).toEqual(batched);
  });

  it('never mutates input state objects', () => {
    const initial = createInitialSaveState({ seed: 101 });
    const snapshot = JSON.stringify(initial);

    const started = dispatchIntent(initial, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'smithing',
      durationTicks: 40,
    }).state;
    advanceState(started, 400);

    expect(JSON.stringify(initial)).toBe(snapshot);
  });

  it('pauses active task for partyPaused character while keeping passives active', () => {
    let state = dispatchIntent(unlockPassivesForTesting(createInitialSaveState({ seed: 77 })), {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'cooking',
      durationTicks: 20,
    }).state;
    state = dispatchIntent(state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 1,
      passiveId: 'hearth_slow_cooker',
      durationTicks: 40,
    }).state;

    const pausedState = {
      ...state,
      characters: {
        ...state.characters,
        char_primary: {
          ...state.characters.char_primary,
          partyPaused: true,
        },
      },
    };

    const next = advanceState(pausedState, 200).state;
    expect(next.characters.char_primary.activeTask.cyclesCompleted).toBe(0);
    expect(next.characters.char_primary.passiveSlots[1].cyclesCompleted).toBe(5);
  });

  it('resolves 48h offline ticks well under 500ms budget', () => {
    const start = dispatchIntent(createInitialSaveState({ seed: 555 }), {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'woodcutting',
      durationTicks: 30,
    }).state;

    const t0 = performance.now();
    const res = advanceState(start, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;

    expect(res.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(res.state.world.inWorldDay).toBe(
      1 + Math.floor(MAX_OFFLINE_TICKS / TICKS_PER_IN_WORLD_DAY)
    );
    expect(elapsedMs).toBeLessThan(500);
  });

  it('handles backward clocks and 48h forward clamp in computeElapsedTicks', () => {
    expect(DEFAULT_MAX_OFFLINE_HOURS).toBe(48);
    expect(MAX_OFFLINE_TICKS).toBe(1_728_000);
    // Backward clock -> 0 ticks
    expect(computeElapsedTicks(1_000_000, 900_000)).toBe(0);
    // Normal 5 seconds -> 50 ticks
    expect(computeElapsedTicks(100_000, 105_000)).toBe(50);
    // 100 hours forward -> clamped to 48h (1,728,000 ticks)
    expect(computeElapsedTicks(0, 100 * 3600 * 1000)).toBe(MAX_OFFLINE_TICKS);
    expect(formatTicksDuration(36_615)).toBe('1h 01m 01s');
  });

  it('maintains Xoshiro128** PRNG distribution and deterministic replay', () => {
    const seedA = createSeedState(123456);
    const seedB = createSeedState(123456);
    const rA = nextUint32(seedA);
    const rB = nextUint32(seedB);
    expect(rA).toEqual(rB);

    let rng = seedA;
    for (let i = 0; i < 200; i++) {
      const f = nextFloat(rng);
      expect(f.value).toBeGreaterThanOrEqual(0);
      expect(f.value).toBeLessThan(1);
      const n = nextInt(f.nextRng, 3, 9);
      expect(n.value).toBeGreaterThanOrEqual(3);
      expect(n.value).toBeLessThanOrEqual(9);
      rng = n.nextRng;
    }

    const picked = weightedPick(rng, [
      { item: 'poor', weight: 10 },
      { item: 'common', weight: 90 },
    ]);
    expect(['poor', 'common']).toContain(picked.value);
  });

  it('defines all 5 MVP skill asset manifest entries with non-empty fallback metadata', () => {
    const mvpKeys = [
      'skill_woodcutting',
      'skill_mining',
      'skill_smithing',
      'skill_cooking',
      'skill_combat',
    ];
    for (const key of mvpKeys) {
      const entry = ASSET_MANIFEST[key];
      expect(entry).toBeDefined();
      expect(entry.path.length).toBeGreaterThan(0);
      expect(entry.fallbackGlyph.length).toBeGreaterThan(0);
      expect(entry.accentHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    const missing = resolveAssetEntry('unknown_future_skill');
    expect(missing.path).toBe('');
    expect(missing.fallbackGlyph.length).toBeGreaterThan(0);
  });
});
