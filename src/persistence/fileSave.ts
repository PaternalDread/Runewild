import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { importSaveFromString, migrateSaveState } from '../sim/migrations';
import { CURRENT_CONTENT_VERSION } from '../sim/stateFactory';
import type { SaveState } from '../types/schema';
import { getUnifiedStorage } from './nativeSaveBridge';

export const RUNEWILD_SAVE_FORMAT = 'runewild-save' as const;
export const RUNEWILD_SAVE_SCHEMA_VERSION = 2 as const;
export const PRE_IMPORT_BACKUP_KEY = 'runewild_pre_import_backup';
export const EXPORT_ACTIVITY_FEED_CAP = 50;
export const MAX_CLOCK_SKEW_PAST_MS = 365 * 24 * 60 * 60 * 1000; // 1 year safety bound

export interface RunewildSaveEnvelopeMeta {
  saveId: string;
  username: string;
  leaderName: string;
  totalTicks: number;
}

export interface RunewildSaveEnvelope {
  format: typeof RUNEWILD_SAVE_FORMAT;
  schemaVersion: typeof RUNEWILD_SAVE_SCHEMA_VERSION;
  contentVersion: string;
  exportedAt: string;
  checksum: string;
  meta: RunewildSaveEnvelopeMeta;
  payload: SaveState;
}

export interface SaveImportPreview {
  ok: boolean;
  sourceFormat: 'json-v2' | 'rw1-legacy';
  checksumValid: boolean;
  checksumNote: string;
  contentVersion: string;
  schemaVersion: number;
  exportedAt?: string;
  meta: {
    saveId: string;
    username: string;
    leaderName: string;
    leaderLevel: number;
    characterCount: number;
    totalTicks: number;
    playtimeSeconds: number;
    goldTotal: number;
  };
  clockSkewClamped: boolean;
  rawText: string;
  state?: SaveState;
  error?: string;
}

export interface SaveExportAdapterResult {
  ok: boolean;
  method: 'electron' | 'capacitor' | 'web';
  filename: string;
  cancelled?: boolean;
  pathOrUri?: string;
  error?: string;
}

export interface SaveImportAdapterResult {
  ok: boolean;
  method: 'electron' | 'web';
  cancelled?: boolean;
  content?: string;
  filename?: string;
  error?: string;
}

// Pure FIPS 180-4 SHA-256 implementation (UTF-8 safe, zero Node/WebCrypto dependency so
// Web, Electron, Android WebView, and Node SSR produce bit-for-bit identical digests).
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function rotr(n: number, bits: number): number {
  return (n >>> bits) | (n << (32 - bits));
}

export function sha256Hex(input: string): string {
  const bytes = utf8ToBytes(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function normalizeSaveFileText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

export function buildSaveExportFilename(now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  return `runewild-save-${yyyy}-${mm}-${dd}.json`;
}

function getLeaderChar(state: SaveState) {
  const chars = Object.values(state.characters ?? {});
  return (
    state.characters?.[state.account?.partyState?.leaderId ?? ''] ??
    state.characters?.[state.activeCharacterId] ??
    chars[0] ??
    null
  );
}

/**
 * Deep-clones the save payload for export and trims/caps pendingActivityFeedEntries on the
 * exported copy ONLY so live state is never mutated.
 */
export function buildSaveFileEnvelope(
  state: SaveState,
  now: Date = new Date()
): RunewildSaveEnvelope {
  const payloadClone = JSON.parse(JSON.stringify(state)) as SaveState;
  if (
    payloadClone.account &&
    Array.isArray(payloadClone.account.pendingActivityFeedEntries) &&
    payloadClone.account.pendingActivityFeedEntries.length > EXPORT_ACTIVITY_FEED_CAP
  ) {
    payloadClone.account.pendingActivityFeedEntries =
      payloadClone.account.pendingActivityFeedEntries.slice(-EXPORT_ACTIVITY_FEED_CAP);
  }

  const leader = getLeaderChar(payloadClone);
  const meta: RunewildSaveEnvelopeMeta = {
    saveId: payloadClone.saveId || 'rw_local',
    username: payloadClone.account?.profile?.username ?? leader?.name ?? 'Adventurer',
    leaderName: leader?.name ?? 'Adventurer',
    totalTicks: Math.max(0, Math.floor(payloadClone.totalTicks ?? 0)),
  };

  const payloadJson = JSON.stringify(payloadClone);
  const checksum = sha256Hex(payloadJson);

  return {
    format: RUNEWILD_SAVE_FORMAT,
    schemaVersion: RUNEWILD_SAVE_SCHEMA_VERSION,
    contentVersion: payloadClone.contentVersion || CURRENT_CONTENT_VERSION,
    exportedAt: now.toISOString(),
    checksum,
    meta,
    payload: payloadClone,
  };
}

export function serializeSaveFileEnvelope(
  state: SaveState,
  now: Date = new Date()
): { filename: string; json: string; envelope: RunewildSaveEnvelope } {
  const envelope = buildSaveFileEnvelope(state, now);
  return {
    filename: buildSaveExportFilename(now),
    json: JSON.stringify(envelope, null, 2),
    envelope,
  };
}

export function clampClockSkewTimestamp(
  savedEpochMs: number,
  nowEpochMs: number = Date.now()
): { clampedEpochMs: number; wasClamped: boolean } {
  if (!Number.isFinite(savedEpochMs) || savedEpochMs < 0) {
    return { clampedEpochMs: nowEpochMs, wasClamped: true };
  }
  if (savedEpochMs === 0) {
    return { clampedEpochMs: 0, wasClamped: false };
  }
  if (savedEpochMs > nowEpochMs) {
    return { clampedEpochMs: nowEpochMs, wasClamped: true };
  }
  if (nowEpochMs - savedEpochMs > MAX_CLOCK_SKEW_PAST_MS) {
    return { clampedEpochMs: nowEpochMs - MAX_CLOCK_SKEW_PAST_MS, wasClamped: true };
  }
  return { clampedEpochMs: savedEpochMs, wasClamped: false };
}

function summarizeStateMeta(state: SaveState) {
  const chars = Object.values(state.characters ?? {});
  const leader = getLeaderChar(state);
  const totalTicks = Math.max(0, Math.floor(state.totalTicks ?? 0));
  const goldTotal =
    chars.reduce((sum, c) => sum + (Number.isFinite(c.carriedGold) ? c.carriedGold : 0), 0) +
    (Number.isFinite(state.account?.currencies?.gold) ? state.account.currencies.gold : 0);
  const leaderLevel =
    (leader?.classLevels?.[leader.classId]?.level ?? leader?.skills?.sk_hitpoints?.level ?? 1);
  return {
    saveId: state.saveId || 'rw_local',
    username: state.account?.profile?.username ?? leader?.name ?? 'Adventurer',
    leaderName: leader?.name ?? 'Adventurer',
    leaderLevel,
    characterCount: chars.length,
    totalTicks,
    playtimeSeconds: Math.round(totalTicks / 10),
    goldTotal,
  };
}

export function parseImportedSaveContent(
  rawInput: string,
  registry: ContentRegistry = contentRegistry,
  nowEpochMs: number = Date.now()
): SaveImportPreview {
  const normalized = normalizeSaveFileText(rawInput);
  if (!normalized) {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: false,
      checksumNote: 'Empty file',
      contentVersion: 'unknown',
      schemaVersion: 0,
      meta: {
        saveId: '',
        username: '',
        leaderName: '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: 0,
        playtimeSeconds: 0,
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: rawInput,
      error: 'The selected save file is empty.',
    };
  }

  // Legacy RW1:<8-hex>:<base64> fallback
  if (normalized.startsWith('RW1:')) {
    const legacy = importSaveFromString(normalized, registry);
    if (!legacy.ok || !legacy.state) {
      return {
        ok: false,
        sourceFormat: 'rw1-legacy',
        checksumValid: false,
        checksumNote: legacy.error ?? 'Legacy checksum mismatch',
        contentVersion: 'legacy',
        schemaVersion: legacy.migratedFromVersion ?? 1,
        meta: {
          saveId: '',
          username: '',
          leaderName: '',
          leaderLevel: 1,
          characterCount: 0,
          totalTicks: 0,
          playtimeSeconds: 0,
          goldTotal: 0,
        },
        clockSkewClamped: false,
        rawText: normalized,
        error: legacy.error ?? 'Invalid RW1 legacy save string.',
      };
    }
    const skew = clampClockSkewTimestamp(legacy.state.lastSavedAtEpochMs, nowEpochMs);
    if (skew.wasClamped) {
      legacy.state.lastSavedAtEpochMs = skew.clampedEpochMs;
    }
    return {
      ok: true,
      sourceFormat: 'rw1-legacy',
      checksumValid: true,
      checksumNote: 'Legacy RW1 FNV-1a checksum verified',
      contentVersion: legacy.state.contentVersion || CURRENT_CONTENT_VERSION,
      schemaVersion: legacy.migratedFromVersion ?? legacy.state.schemaVersion ?? 1,
      meta: summarizeStateMeta(legacy.state),
      clockSkewClamped: skew.wasClamped,
      rawText: normalized,
      state: legacy.state,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(normalized);
  } catch (err) {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: false,
      checksumNote: 'Invalid JSON',
      contentVersion: 'unknown',
      schemaVersion: 0,
      meta: {
        saveId: '',
        username: '',
        leaderName: '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: 0,
        playtimeSeconds: 0,
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: normalized,
      error: `Failed to parse JSON save file: ${err instanceof Error ? err.message : 'syntax error'}`,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: false,
      checksumNote: 'Malformed save object',
      contentVersion: 'unknown',
      schemaVersion: 0,
      meta: {
        saveId: '',
        username: '',
        leaderName: '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: 0,
        playtimeSeconds: 0,
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: normalized,
      error: 'Save file root must be a JSON object.',
    };
  }

  const obj = parsed as Partial<RunewildSaveEnvelope>;
  if (obj.format !== RUNEWILD_SAVE_FORMAT || !obj.payload || typeof obj.payload !== 'object') {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: false,
      checksumNote: 'Unrecognized format',
      contentVersion: typeof obj.contentVersion === 'string' ? obj.contentVersion : 'unknown',
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0,
      meta: {
        saveId: '',
        username: '',
        leaderName: '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: 0,
        playtimeSeconds: 0,
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: normalized,
      error: 'Unrecognized save format. Expected a "runewild-save" JSON file or legacy RW1 string.',
    };
  }

  const expectedChecksum = sha256Hex(JSON.stringify(obj.payload));
  const checksumValid =
    typeof obj.checksum === 'string' &&
    obj.checksum.toLowerCase() === expectedChecksum.toLowerCase();

  if (!checksumValid) {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: false,
      checksumNote: 'SHA-256 checksum mismatch',
      contentVersion: typeof obj.contentVersion === 'string' ? obj.contentVersion : 'unknown',
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
      meta: {
        saveId: obj.meta?.saveId ?? '',
        username: obj.meta?.username ?? '',
        leaderName: obj.meta?.leaderName ?? '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: obj.meta?.totalTicks ?? 0,
        playtimeSeconds: Math.round((obj.meta?.totalTicks ?? 0) / 10),
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: normalized,
      error: 'SHA-256 integrity check failed. The save file may be corrupted or modified.',
    };
  }

  const migrated = migrateSaveState(obj.payload, registry);
  if (!migrated.ok || !migrated.state) {
    return {
      ok: false,
      sourceFormat: 'json-v2',
      checksumValid: true,
      checksumNote: 'SHA-256 verified, migration failed',
      contentVersion: typeof obj.contentVersion === 'string' ? obj.contentVersion : 'unknown',
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 0,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
      meta: {
        saveId: obj.meta?.saveId ?? '',
        username: obj.meta?.username ?? '',
        leaderName: obj.meta?.leaderName ?? '',
        leaderLevel: 1,
        characterCount: 0,
        totalTicks: obj.meta?.totalTicks ?? 0,
        playtimeSeconds: Math.round((obj.meta?.totalTicks ?? 0) / 10),
        goldTotal: 0,
      },
      clockSkewClamped: false,
      rawText: normalized,
      error: migrated.error ?? 'Save payload failed migration validation.',
    };
  }

  const skew = clampClockSkewTimestamp(migrated.state.lastSavedAtEpochMs, nowEpochMs);
  if (skew.wasClamped) {
    migrated.state.lastSavedAtEpochMs = skew.clampedEpochMs;
  }

  return {
    ok: true,
    sourceFormat: 'json-v2',
    checksumValid: true,
    checksumNote: 'SHA-256 verified',
    contentVersion: migrated.state.contentVersion || String(obj.contentVersion ?? CURRENT_CONTENT_VERSION),
    schemaVersion: Number(obj.schemaVersion ?? migrated.state.schemaVersion ?? RUNEWILD_SAVE_SCHEMA_VERSION),
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
    meta: summarizeStateMeta(migrated.state),
    clockSkewClamped: skew.wasClamped,
    rawText: normalized,
    state: migrated.state,
  };
}

export function writePreImportBackupSnapshot(currentState: SaveState): boolean {
  try {
    const storage = getUnifiedStorage() ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!storage) return false;
    const { json } = serializeSaveFileEnvelope(currentState);
    storage.setItem(PRE_IMPORT_BACKUP_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function readPreImportBackupSnapshot(): string | null {
  try {
    const storage = getUnifiedStorage() ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!storage) return null;
    return storage.getItem(PRE_IMPORT_BACKUP_KEY);
  } catch {
    return null;
  }
}

interface CapacitorFilesystemPlugin {
  writeFile(options: {
    path: string;
    data: string;
    directory: string;
    encoding: string;
  }): Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share(options: {
    title?: string;
    text?: string;
    url?: string;
    dialogTitle?: string;
  }): Promise<void>;
}

function getCapacitorExportPlugins(): {
  filesystem?: CapacitorFilesystemPlugin;
  share?: CapacitorSharePlugin;
} {
  if (typeof window === 'undefined') return {};
  const cap = (window as unknown as {
    Capacitor?: {
      Plugins?: {
        Filesystem?: CapacitorFilesystemPlugin;
        Share?: CapacitorSharePlugin;
      };
      isNativePlatform?: () => boolean;
    };
  }).Capacitor;
  if (!cap?.Plugins) return {};
  return {
    filesystem: cap.Plugins.Filesystem,
    share: cap.Plugins.Share,
  };
}

export async function exportSaveToFile(state: SaveState): Promise<SaveExportAdapterResult> {
  const { filename, json } = serializeSaveFileEnvelope(state);

  // 1. Electron native save dialog via IPC
  if (typeof window !== 'undefined' && window.runewildDesktop?.exportSaveFile) {
    try {
      const res = await window.runewildDesktop.exportSaveFile({ filename, content: json });
      if (res.cancelled) {
        return { ok: false, method: 'electron', filename, cancelled: true };
      }
      return {
        ok: Boolean(res.ok),
        method: 'electron',
        filename,
        pathOrUri: res.filePath,
        error: res.error,
      };
    } catch (err) {
      return {
        ok: false,
        method: 'electron',
        filename,
        error: err instanceof Error ? err.message : 'Desktop export failed.',
      };
    }
  }

  // 2. Capacitor Android (Directory.Cache + Share sheet)
  const capPlugins = getCapacitorExportPlugins();
  if (capPlugins.filesystem && capPlugins.share) {
    try {
      const written = await capPlugins.filesystem.writeFile({
        path: filename,
        data: json,
        directory: 'CACHE',
        encoding: 'utf8',
      });
      await capPlugins.share.share({
        title: 'Runewild Save Backup',
        text: `Runewild save export (${filename})`,
        url: written.uri,
        dialogTitle: 'Export Runewild Save',
      });
      return {
        ok: true,
        method: 'capacitor',
        filename,
        pathOrUri: written.uri,
      };
    } catch (err) {
      // User cancelled share sheet or native plugin unavailable -> fall through to Web Blob download
      const message = err instanceof Error ? err.message : '';
      if (/cancel/i.test(message)) {
        return { ok: false, method: 'capacitor', filename, cancelled: true };
      }
    }
  }

  // 3. Web Blob download
  try {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, method: 'web', filename };
  } catch (err) {
    return {
      ok: false,
      method: 'web',
      filename,
      error: err instanceof Error ? err.message : 'Browser download failed.',
    };
  }
}

export async function importSaveViaElectronDialog(): Promise<SaveImportAdapterResult | null> {
  if (typeof window === 'undefined' || !window.runewildDesktop?.importSaveFile) {
    return null;
  }
  try {
    const res = await window.runewildDesktop.importSaveFile();
    if (res.cancelled) {
      return { ok: false, method: 'electron', cancelled: true };
    }
    return {
      ok: Boolean(res.ok),
      method: 'electron',
      content: res.content,
      filename: res.filename,
      error: res.error,
    };
  } catch (err) {
    return {
      ok: false,
      method: 'electron',
      error: err instanceof Error ? err.message : 'Desktop import dialog failed.',
    };
  }
}
