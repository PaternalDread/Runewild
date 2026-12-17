import { describe, expect, it } from 'vitest';
import {
  LEGACY_SAVE_KEY_V1,
  SAVE_META_KEY,
  SAVE_SLOT_A_KEY,
  SAVE_SLOT_B_KEY,
  type StorageLike,
  loadAtomicSave,
  writeAtomicSave,
} from '../persistence/atomicSave';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from './engine';
import {
  exportSaveToString,
  importSaveFromString,
  migrateSaveState,
} from './migrations';
import {
  OFFLINE_MAX_TICKS,
  computeOfflineSummary,
} from './offlineSummary';
import { createInitialSaveState } from './stateFactory';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe('M9: Atomic Dual-Slot Saves, Migrations, RW1 Export/Import & Offline Catch-Up', () => {
  it('migrates frozen v1 fixture to v2, resolves legacy combat skill alias, and rejects unknown future schemaVersion', () => {
    const base = createInitialSaveState({ seed: 901, skipFirstRunModal: true });
    const v1Fixture = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    v1Fixture.schemaVersion = 1;
    delete v1Fixture.activeDialogue;
    const v1Chars = v1Fixture.characters as Record<string, Record<string, unknown>>;
    const primarySkills = v1Chars.char_primary.skills as Record<string, unknown>;
    primarySkills.combat = { level: 7, xp: 42 };
    delete primarySkills.attack;
    delete v1Chars.char_primary.factionTokens;

    const migrated = migrateSaveState(v1Fixture, contentRegistry);
    expect(migrated.ok).toBe(true);
    expect(migrated.migratedFromVersion).toBe(1);
    expect(migrated.state?.schemaVersion).toBe(2);
    expect(migrated.state?.characters.char_primary.skills.attack).toEqual({
      level: 7,
      xp: 42,
    });
    expect(migrated.state?.characters.char_primary.skills.combat).toBeUndefined();
    expect(migrated.state?.characters.char_primary.factionTokens).toMatchObject({
      valerian_crown: 0,
    });
    expect(Object.keys(migrated.state?.characters.char_primary.factionTokens ?? {})).toHaveLength(
      10
    );

    const future = { ...v1Fixture, schemaVersion: 99 };
    const rejected = migrateSaveState(future, contentRegistry);
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toContain('v99');
  });

  it('round-trips RW1: export/import and rejects tampered payload or checksum', () => {
    let state = createInitialSaveState({
      seed: 902,
      characterName: 'Kaelen',
      raceId: 'valeri',
      classId: 'mage',
      skipFirstRunModal: true,
    });
    state = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_oakhaven_provisioning',
    }).state;
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    state = advanceState(state, 200).state;

    const token = exportSaveToString(state);
    expect(token.startsWith('RW1:')).toBe(true);

    const imported = importSaveFromString(token);
    expect(imported.ok).toBe(true);
    expect(imported.state).toEqual(state);

    // Tamper checksum
    const parts = token.split(':');
    const badChecksum = `RW1:deadbeef:${parts[2]}`;
    expect(importSaveFromString(badChecksum).ok).toBe(false);

    // Tamper base64 payload character
    const badPayload = `RW1:${parts[1]}:${parts[2].slice(0, -4)}AAAA`;
    expect(importSaveFromString(badPayload).ok).toBe(false);
  });

  it('writes alternating atomic dual-slots, recovers from simulated mid-write corruption, and migrates legacy v1 storage', () => {
    const storage = createMemoryStorage();
    const s1 = createInitialSaveState({ seed: 903, skipFirstRunModal: true });

    const w1 = writeAtomicSave(s1, 1000, storage);
    expect(w1.ok).toBe(true);
    expect(w1.slot).toBe('a');

    const s2 = advanceState(s1, 50).state;
    const w2 = writeAtomicSave(s2, 6000, storage);
    expect(w2.ok).toBe(true);
    expect(w2.slot).toBe('b');

    // Simulate interrupted mid-write on next commit (writes truncated slot A without flipping meta)
    const s3 = advanceState(s2, 50).state;
    const wFail = writeAtomicSave(s3, 11000, storage, { simulateWriteError: true });
    expect(wFail.ok).toBe(false);
    expect(JSON.parse(storage.getItem(SAVE_META_KEY)!).activeSlot).toBe('b');

    const loadedIntact = loadAtomicSave(storage);
    expect(loadedIntact.source).toBe('primary_slot');
    expect(loadedIntact.state?.totalTicks).toBe(50);

    // Now complete a clean write to slot A (totalTicks: 100), then corrupt active slot A
    const w3 = writeAtomicSave(s3, 12000, storage);
    expect(w3.ok).toBe(true);
    expect(w3.slot).toBe('a');
    storage.setItem(SAVE_SLOT_A_KEY, '{corrupt_json');
    const recovered = loadAtomicSave(storage);
    expect(recovered.source).toBe('backup_slot');
    expect(recovered.slotUsed).toBe('b');
    expect(recovered.recoveredFromCorruption).toBe(true);
    expect(recovered.state?.totalTicks).toBe(50);

    // Legacy v1 fallback migration
    const legacyStorage = createMemoryStorage();
    const legacyV1 = { ...s1, schemaVersion: 1 };
    legacyStorage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1));
    const legacyLoad = loadAtomicSave(legacyStorage);
    expect(legacyLoad.source).toBe('legacy_v1');
    expect(legacyLoad.state?.schemaVersion).toBe(2);
    expect(legacyStorage.getItem(SAVE_SLOT_A_KEY)).toBeNull();
  });

  it('computes accurate OfflineSummary including 48h cap and completes 48h offline with quests active under 500ms', () => {
    let before = createInitialSaveState({
      seed: 904,
      raceId: 'dweorg',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    before = dispatchIntent(before, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_oakhaven_provisioning',
    }).state;
    before = dispatchIntent(before, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;

    const start = performance.now();
    const res = advanceState(before, OFFLINE_MAX_TICKS, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(500);

    const summary = computeOfflineSummary({
      beforeState: before,
      afterState: res.state,
      events: res.events,
      elapsedTicks: OFFLINE_MAX_TICKS,
      wasCapped48h: true,
    });

    expect(summary.elapsedTicks).toBe(OFFLINE_MAX_TICKS);
    expect(summary.wasCapped48h).toBe(true);
    expect(summary.xpBySkill.some((x) => x.skillId === 'woodcutting' && x.xp > 0)).toBe(true);
    expect(summary.levelUps.some((l) => l.skillId === 'woodcutting')).toBe(true);
    expect(summary.itemsGained.some((i) => i.itemId === 'item_birch_log')).toBe(true);
    expect(summary.questsProgressed).toContain('quest_oakhaven_provisioning');
    // Verify offline death shifts never report catastrophic
    expect(summary.offlineDeathShifts.every((d) => d.severityTier !== 'catastrophic')).toBe(true);
  });
});
