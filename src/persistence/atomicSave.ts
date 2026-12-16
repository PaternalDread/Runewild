import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { computeSaveChecksum, migrateSaveState } from '../sim/migrations';
import type { SaveState } from '../types/schema';

export const SAVE_SLOT_A_KEY = 'runewild_save_slot_a';
export const SAVE_SLOT_B_KEY = 'runewild_save_slot_b';
export const SAVE_META_KEY = 'runewild_save_meta_v2';
export const LEGACY_SAVE_KEY_V1 = 'runewild_save_v1';

export type SaveSlotName = 'a' | 'b';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SaveSlotEnvelope {
  schemaVersion: number;
  savedAtEpochMs: number;
  checksum: string;
  payload: SaveState;
}

export interface SaveMetaIndex {
  activeSlot: SaveSlotName;
  seq: number;
  savedAtEpochMs: number;
}

export interface AtomicWriteResult {
  ok: boolean;
  slot?: SaveSlotName;
  checksum?: string;
  error?: string;
}

export interface AtomicLoadResult {
  state: SaveState | null;
  source: 'primary_slot' | 'backup_slot' | 'legacy_v1' | 'fresh';
  slotUsed?: SaveSlotName;
  recoveredFromCorruption?: boolean;
  migratedFromVersion?: number;
  error?: string;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function slotToKey(slot: SaveSlotName): string {
  return slot === 'a' ? SAVE_SLOT_A_KEY : SAVE_SLOT_B_KEY;
}

function otherSlot(slot: SaveSlotName): SaveSlotName {
  return slot === 'a' ? 'b' : 'a';
}

function readMeta(storage: StorageLike): SaveMetaIndex | null {
  try {
    const raw = storage.getItem(SAVE_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveMetaIndex;
    if (
      parsed &&
      (parsed.activeSlot === 'a' || parsed.activeSlot === 'b') &&
      typeof parsed.seq === 'number'
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupt meta index
  }
  return null;
}

function tryLoadSlot(
  storage: StorageLike,
  slot: SaveSlotName,
  registry: ContentRegistry
): { ok: boolean; state?: SaveState; migratedFromVersion?: number; error?: string } {
  try {
    const raw = storage.getItem(slotToKey(slot));
    if (!raw) return { ok: false, error: `Slot ${slot} is empty.` };
    const env = JSON.parse(raw) as SaveSlotEnvelope;
    if (!env || typeof env !== 'object' || !env.payload || typeof env.checksum !== 'string') {
      return { ok: false, error: `Slot ${slot} envelope is malformed.` };
    }
    const actualChecksum = computeSaveChecksum(env.payload);
    if (actualChecksum !== env.checksum) {
      return {
        ok: false,
        error: `Slot ${slot} checksum mismatch (${env.checksum} vs ${actualChecksum}).`,
      };
    }
    const migrated = migrateSaveState(env.payload, registry);
    if (!migrated.ok || !migrated.state) {
      return { ok: false, error: migrated.error };
    }
    return {
      ok: true,
      state: migrated.state,
      migratedFromVersion: migrated.migratedFromVersion,
    };
  } catch {
    return { ok: false, error: `Slot ${slot} failed to parse.` };
  }
}

export function writeAtomicSave(
  state: SaveState,
  nowEpochMs: number,
  storage: StorageLike | null = getDefaultStorage(),
  options?: { simulateWriteError?: boolean }
): AtomicWriteResult {
  if (!storage) {
    return { ok: false, error: 'No storage backend available.' };
  }
  const meta = readMeta(storage);
  const nextSlot: SaveSlotName = meta ? otherSlot(meta.activeSlot) : 'a';
  const nextSeq = (meta?.seq ?? 0) + 1;

  const payloadWithTimestamp: SaveState = {
    ...state,
    lastSavedAtEpochMs: nowEpochMs,
  };
  const checksum = computeSaveChecksum(payloadWithTimestamp);
  const envelope: SaveSlotEnvelope = {
    schemaVersion: payloadWithTimestamp.schemaVersion,
    savedAtEpochMs: nowEpochMs,
    checksum,
    payload: payloadWithTimestamp,
  };

  try {
    const serialized = JSON.stringify(envelope);
    if (options?.simulateWriteError) {
      // Simulate mid-write truncation before meta commit
      storage.setItem(slotToKey(nextSlot), serialized.slice(0, Math.floor(serialized.length / 2)));
      throw new Error('Simulated interrupted slot write');
    }
    storage.setItem(slotToKey(nextSlot), serialized);

    // Read-back verification before committing active slot pointer
    const readBack = storage.getItem(slotToKey(nextSlot));
    if (readBack !== serialized) {
      throw new Error('Slot write verification mismatch');
    }

    const nextMeta: SaveMetaIndex = {
      activeSlot: nextSlot,
      seq: nextSeq,
      savedAtEpochMs: nowEpochMs,
    };
    storage.setItem(SAVE_META_KEY, JSON.stringify(nextMeta));
    return { ok: true, slot: nextSlot, checksum };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Atomic save failed.',
    };
  }
}

export function loadAtomicSave(
  storage: StorageLike | null = getDefaultStorage(),
  registry: ContentRegistry = contentRegistry
): AtomicLoadResult {
  if (!storage) {
    return { state: null, source: 'fresh' };
  }

  const meta = readMeta(storage);
  const primarySlot: SaveSlotName = meta?.activeSlot ?? 'a';
  const backupSlot: SaveSlotName = otherSlot(primarySlot);

  const primaryRes = tryLoadSlot(storage, primarySlot, registry);
  if (primaryRes.ok && primaryRes.state) {
    return {
      state: primaryRes.state,
      source: 'primary_slot',
      slotUsed: primarySlot,
      migratedFromVersion: primaryRes.migratedFromVersion,
    };
  }

  const backupRes = tryLoadSlot(storage, backupSlot, registry);
  if (backupRes.ok && backupRes.state) {
    return {
      state: backupRes.state,
      source: 'backup_slot',
      slotUsed: backupSlot,
      recoveredFromCorruption: !!primaryRes.error && storage.getItem(slotToKey(primarySlot)) !== null,
      migratedFromVersion: backupRes.migratedFromVersion,
      error: primaryRes.error,
    };
  }

  // Fallback to legacy v1 save key if present
  try {
    const legacyRaw = storage.getItem(LEGACY_SAVE_KEY_V1);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      const migrated = migrateSaveState(parsed, registry);
      if (migrated.ok && migrated.state) {
        return {
          state: migrated.state,
          source: 'legacy_v1',
          migratedFromVersion: migrated.migratedFromVersion,
        };
      }
    }
  } catch {
    // Ignore corrupt legacy v1
  }

  return {
    state: null,
    source: 'fresh',
    error: primaryRes.error ?? backupRes.error,
  };
}

export function getAtomicSaveMeta(
  storage: StorageLike | null = getDefaultStorage()
): SaveMetaIndex | null {
  if (!storage) return null;
  return readMeta(storage);
}
