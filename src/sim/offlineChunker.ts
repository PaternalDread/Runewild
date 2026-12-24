// Pure chunked offline catch-up runner (Runewild v1.4.0).
// Preserves 100% bit-exact tick parity with single-call advanceState() while
// yielding between chunks so 48h+ simulations never freeze the UI thread.

import type { ContentRegistry } from '../registry/contentRegistry';
import type { SaveState, SimEvent } from '../types/schema';
import { advanceState } from './engine';

export const DEFAULT_OFFLINE_CHUNK_TICKS = 12_000; // 20 real-time minutes per chunk

export interface ChunkedAdvanceResult {
  state: SaveState;
  events: SimEvent[];
  chunksRun: number;
  aborted?: boolean;
}

export function advanceStateChunkedSync(
  initialState: SaveState,
  totalTicks: number,
  registry: ContentRegistry,
  options?: {
    isOffline?: boolean;
    chunkSize?: number;
  }
): ChunkedAdvanceResult {
  const safeTotal = Math.max(0, Math.floor(totalTicks));
  const chunkSize = Math.max(1, Math.floor(options?.chunkSize ?? DEFAULT_OFFLINE_CHUNK_TICKS));
  let curState = initialState;
  const allEvents: SimEvent[] = [];
  let remaining = safeTotal;
  let chunksRun = 0;

  while (remaining > 0) {
    const step = Math.min(remaining, chunkSize);
    const res = advanceState(curState, step, registry, {
      isOffline: options?.isOffline ?? true,
    });
    curState = res.state;
    for (let i = 0; i < res.events.length; i++) {
      allEvents.push(res.events[i]);
    }
    remaining -= step;
    chunksRun += 1;
  }

  return { state: curState, events: allEvents, chunksRun };
}

export async function advanceStateChunkedAsync(
  initialState: SaveState,
  totalTicks: number,
  registry: ContentRegistry,
  options?: {
    isOffline?: boolean;
    chunkSize?: number;
    onProgress?: (doneTicks: number, totalTicks: number) => void;
    yieldFn?: () => Promise<void>;
    shouldAbort?: () => boolean;
  }
): Promise<ChunkedAdvanceResult> {
  const safeTotal = Math.max(0, Math.floor(totalTicks));
  const chunkSize = Math.max(1, Math.floor(options?.chunkSize ?? DEFAULT_OFFLINE_CHUNK_TICKS));
  const yieldTick =
    options?.yieldFn ??
    (() =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      }));

  let curState = initialState;
  const allEvents: SimEvent[] = [];
  let done = 0;
  let chunksRun = 0;

  while (done < safeTotal) {
    if (options?.shouldAbort?.()) {
      return { state: curState, events: allEvents, chunksRun, aborted: true };
    }
    const step = Math.min(safeTotal - done, chunkSize);
    const res = advanceState(curState, step, registry, {
      isOffline: options?.isOffline ?? true,
    });
    curState = res.state;
    for (let i = 0; i < res.events.length; i++) {
      allEvents.push(res.events[i]);
    }
    done += step;
    chunksRun += 1;
    if (!options?.shouldAbort?.()) {
      options?.onProgress?.(done, safeTotal);
    }
    if (done < safeTotal) {
      await yieldTick();
    }
  }

  return { state: curState, events: allEvents, chunksRun, aborted: false };
}
