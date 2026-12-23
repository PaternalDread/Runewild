import type { SaveState } from '../types/schema';
import { getLocalCrashLog } from './crashRecovery';

export interface DebugSnapshot {
  appVersion: string;
  contentVersion: string;
  schemaVersion: number;
  activeWorldTier: number;
  activeRegionId: string;
  tickRateHz: number;
  simSpeedMultiplier: number;
  platform: 'web' | 'electron' | 'android' | 'unknown';
  capturedAtIso: string;
  lastErrors: { message: string; atIso: string }[];
}

function detectPlatform(): DebugSnapshot['platform'] {
  if (typeof window === 'undefined') return 'unknown';
  const w = window as unknown as Record<string, unknown>;
  if (w.runewildDesktop) return 'electron';
  if (w.Capacitor) return 'android';
  return 'web';
}

/**
 * Builds a privacy-safe diagnostic snapshot with zero PII, zero usernames,
 * zero character names, and zero full save payloads.
 */
export function buildDebugSnapshot(state: SaveState, appVersion: string): DebugSnapshot {
  const activeChar = state.characters[state.activeCharacterId];
  const rawErrors = (() => {
    try {
      return getLocalCrashLog();
    } catch {
      return [];
    }
  })();

  return {
    appVersion,
    contentVersion: state.contentVersion,
    schemaVersion: state.schemaVersion,
    activeWorldTier: state.account.activeWorldTier ?? 1,
    activeRegionId: activeChar?.currentRegionId ?? 'unknown',
    tickRateHz: 10,
    simSpeedMultiplier: state.settings.simSpeedMultiplier ?? 1,
    platform: detectPlatform(),
    capturedAtIso: new Date().toISOString(),
    lastErrors: rawErrors.slice(0, 5).map((e) => ({
      message: String(e.message ?? '').slice(0, 160),
      atIso: String(e.timestampIso ?? ''),
    })),
  };
}

export function serializeDebugSnapshot(state: SaveState, appVersion: string): string {
  return JSON.stringify(buildDebugSnapshot(state, appVersion), null, 2);
}
