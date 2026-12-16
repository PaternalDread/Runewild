import type { TickCount } from '../types/schema';

export const TICK_DURATION_MS = 100; // 0.1s fundamental tick
export const TICKS_PER_SECOND = 10;
export const TICKS_PER_MINUTE = 600;
export const TICKS_PER_HOUR = 36_000;
export const DEFAULT_MAX_OFFLINE_HOURS = 48;
export const MAX_OFFLINE_TICKS = DEFAULT_MAX_OFFLINE_HOURS * TICKS_PER_HOUR; // 1,728,000 ticks
export const TICKS_PER_IN_WORLD_DAY = 18_000; // 30 real-time minutes = 1 Aurelian day

/**
 * Converts wall-clock elapsed milliseconds into bounded simulation ticks.
 * Handles backward clock shifts safely (clamped to 0) and forward spikes (clamped to cap).
 */
export function computeElapsedTicks(
  lastSavedAtEpochMs: number,
  nowEpochMs: number,
  maxOfflineTicks: TickCount = MAX_OFFLINE_TICKS
): TickCount {
  if (!Number.isFinite(lastSavedAtEpochMs) || !Number.isFinite(nowEpochMs)) {
    return 0;
  }
  const deltaMs = nowEpochMs - lastSavedAtEpochMs;
  if (deltaMs <= 0) {
    return 0;
  }
  const rawTicks = Math.floor(deltaMs / TICK_DURATION_MS);
  return Math.min(rawTicks, Math.max(0, maxOfflineTicks));
}

export function formatTicksDuration(ticks: TickCount): string {
  const safeTicks = Math.max(0, Math.floor(ticks));
  const totalSeconds = Math.floor(safeTicks / TICKS_PER_SECOND);
  const tenths = safeTicks % TICKS_PER_SECOND;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}.${tenths}s`;
}
