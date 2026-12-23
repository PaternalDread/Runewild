import {
  SAVE_META_KEY,
  SAVE_SLOT_A_KEY,
  SAVE_SLOT_B_KEY,
  type StorageLike,
} from './atomicSave';

export type DesktopUpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up_to_date'
  | 'offline_or_error'
  | 'unsupported';

export interface DesktopUpdateStatus {
  state: DesktopUpdateState;
  currentVersion: string;
  availableVersion?: string;
  progressPct?: number;
  releaseNotes?: string;
  message: string;
}

export interface RunewildDesktopBridge {
  platform: string;
  readSaveKeySync?: (key: string) => string | null;
  writeSaveKeySync?: (key: string, value: string) => boolean;
  removeSaveKeySync?: (key: string) => boolean;
  mirrorSaveKey?: (key: string, value: string) => Promise<boolean>;
  toggleFullscreen?: () => Promise<boolean>;
  getAppVersion?: () => Promise<string>;
  getUpdateStatus?: () => Promise<DesktopUpdateStatus>;
  checkForUpdates?: () => Promise<DesktopUpdateStatus>;
  installUpdate?: () => Promise<boolean>;
  openReleasesPage?: () => Promise<boolean>;
  exportSaveFile?: (payload: { filename: string; content: string }) => Promise<{
    ok: boolean;
    cancelled?: boolean;
    filePath?: string;
    error?: string;
  }>;
  importSaveFile?: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    content?: string;
    filename?: string;
    error?: string;
  }>;
  onUpdateStatus?: (callback: (status: DesktopUpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    runewildDesktop?: RunewildDesktopBridge;
  }
}

export function isDesktopNativeRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.runewildDesktop);
}

/**
 * Returns a StorageLike backend that transparently uses native desktop app-data JSON files
 * when running inside the Electron wrapper, while mirroring to and falling back gracefully
 * to browser localStorage on web/PWA/mobile.
 */
export function getUnifiedStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;

  const bridge = window.runewildDesktop;
  const local = window.localStorage;

  if (!bridge) {
    return local ?? null;
  }

  const NATIVE_KEYS = new Set([SAVE_SLOT_A_KEY, SAVE_SLOT_B_KEY, SAVE_META_KEY]);

  return {
    getItem(key: string): string | null {
      if (NATIVE_KEYS.has(key) && bridge.readSaveKeySync) {
        try {
          const nativeVal = bridge.readSaveKeySync(key);
          if (nativeVal !== null && nativeVal !== undefined) {
            return nativeVal;
          }
        } catch {
          // Graceful fallback to localStorage
        }
      }
      return local ? local.getItem(key) : null;
    },
    setItem(key: string, value: string): void {
      if (local) {
        local.setItem(key, value);
      }
      if (NATIVE_KEYS.has(key)) {
        try {
          if (bridge.writeSaveKeySync) {
            bridge.writeSaveKeySync(key, value);
          } else if (bridge.mirrorSaveKey) {
            void bridge.mirrorSaveKey(key, value);
          }
        } catch {
          // Keep localStorage intact even if native disk mirror fails
        }
      }
    },
    removeItem(key: string): void {
      if (local) {
        local.removeItem(key);
      }
      if (NATIVE_KEYS.has(key) && bridge.removeSaveKeySync) {
        try {
          bridge.removeSaveKeySync(key);
        } catch {
          // Ignore
        }
      }
    },
  };
}
