import {
  LEGACY_SAVE_KEY_V1,
  SAVE_META_KEY,
  SAVE_SLOT_A_KEY,
  SAVE_SLOT_B_KEY,
  getAtomicSaveMeta,
  loadAtomicSave,
  writeAtomicSave,
  type SaveSlotName,
  type StorageLike,
} from './atomicSave';
import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type { SaveState } from '../types/schema';

export const CRASH_LOG_KEY = 'runewild_crash_log_v1';
const MAX_CRASH_LOG_ENTRIES = 30;

export interface LocalCrashEntry {
  timestampIso: string;
  source: 'error_boundary' | 'save_hydration' | 'runtime';
  message: string;
  detail?: string;
}

const inMemoryCrashLog: LocalCrashEntry[] = [];

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function recordLocalCrash(
  source: LocalCrashEntry['source'],
  error: unknown,
  detail?: string,
  storage?: StorageLike | null
): LocalCrashEntry {
  const entry: LocalCrashEntry = {
    timestampIso: new Date().toISOString(),
    source,
    message: error instanceof Error ? error.message : String(error ?? 'Unknown error'),
    detail: detail ? detail.slice(0, 600) : undefined,
  };

  inMemoryCrashLog.unshift(entry);
  if (inMemoryCrashLog.length > MAX_CRASH_LOG_ENTRIES) {
    inMemoryCrashLog.length = MAX_CRASH_LOG_ENTRIES;
  }

  const store = getStorage(storage);
  if (store) {
    try {
      const existingRaw = store.getItem(CRASH_LOG_KEY);
      const existing: LocalCrashEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      const merged = [entry, ...(Array.isArray(existing) ? existing : [])].slice(
        0,
        MAX_CRASH_LOG_ENTRIES
      );
      store.setItem(CRASH_LOG_KEY, JSON.stringify(merged));
    } catch {
      // Never throw while logging a crash
    }
  }
  return entry;
}

export function getLocalCrashLog(storage?: StorageLike | null): LocalCrashEntry[] {
  const store = getStorage(storage);
  if (store) {
    try {
      const raw = store.getItem(CRASH_LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as LocalCrashEntry[];
      }
    } catch {
      // Fall back to in-memory ring buffer
    }
  }
  return [...inMemoryCrashLog];
}

export function clearLocalCrashLog(storage?: StorageLike | null): void {
  inMemoryCrashLog.length = 0;
  const store = getStorage(storage);
  if (store?.removeItem) {
    try {
      store.removeItem(CRASH_LOG_KEY);
    } catch {
      // Ignore
    }
  }
}

export function hasAnyStoredSaveData(storage?: StorageLike | null): boolean {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    return Boolean(
      store.getItem(SAVE_SLOT_A_KEY) ||
        store.getItem(SAVE_SLOT_B_KEY) ||
        store.getItem(SAVE_META_KEY) ||
        store.getItem(LEGACY_SAVE_KEY_V1)
    );
  } catch {
    return false;
  }
}

export function exportRawSaveBundle(storage?: StorageLike | null): string {
  const store = getStorage(storage);
  const bundle = {
    exportedAtIso: new Date().toISOString(),
    meta: store?.getItem(SAVE_META_KEY) ?? null,
    slotA: store?.getItem(SAVE_SLOT_A_KEY) ?? null,
    slotB: store?.getItem(SAVE_SLOT_B_KEY) ?? null,
    legacyV1: store?.getItem(LEGACY_SAVE_KEY_V1) ?? null,
    crashLog: getLocalCrashLog(store),
  };
  return JSON.stringify(bundle, null, 2);
}

export function clearAllAtomicSaveSlots(storage?: StorageLike | null): void {
  const store = getStorage(storage);
  if (!store) return;
  const keys = [SAVE_SLOT_A_KEY, SAVE_SLOT_B_KEY, SAVE_META_KEY, LEGACY_SAVE_KEY_V1];
  for (const k of keys) {
    try {
      if (store.removeItem) {
        store.removeItem(k);
      } else {
        store.setItem(k, '');
      }
    } catch {
      // Ignore storage removal errors
    }
  }
}

/**
 * Attempts to recover a valid SaveState from the alternate backup slot
 * (or either valid slot) and promotes it as the clean active save.
 */
export function recoverBackupSlot(
  storage?: StorageLike | null,
  registry: ContentRegistry = contentRegistry
): { ok: boolean; state?: SaveState; slotUsed?: SaveSlotName; error?: string } {
  const store = getStorage(storage);
  if (!store) return { ok: false, error: 'Storage unavailable.' };

  const meta = getAtomicSaveMeta(store);
  const currentActive: SaveSlotName = meta?.activeSlot ?? 'a';
  const backupSlot: SaveSlotName = currentActive === 'a' ? 'b' : 'a';

  // Point meta temporarily at backup slot so loadAtomicSave prioritizes it
  try {
    store.setItem(
      SAVE_META_KEY,
      JSON.stringify({
        activeSlot: backupSlot,
        seq: (meta?.seq ?? 0) + 1,
        savedAtEpochMs: Date.now(),
      })
    );
  } catch {
    // Continue and attempt load
  }

  const loaded = loadAtomicSave(store, registry);
  if (loaded.state) {
    writeAtomicSave(loaded.state, Date.now(), store);
    return { ok: true, state: loaded.state, slotUsed: loaded.slotUsed ?? backupSlot };
  }
  return {
    ok: false,
    error: loaded.error ?? 'No valid backup slot could be recovered.',
  };
}
