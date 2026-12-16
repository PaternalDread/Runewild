import type { RngStateTuple } from '../types/schema';

/**
 * Pure, deterministic Xoshiro128** PRNG.
 * All state lives explicitly in SaveState.rngState; zero global mutable state or Math.random usage.
 */
function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

function splitMix32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) >>> 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad) >>> 0;
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97) >>> 0;
    t = t ^ (t >>> 15);
    return t >>> 0;
  };
}

export function createSeedState(seed: number): RngStateTuple {
  const next = splitMix32(seed);
  const s0 = next() || 0x12345678;
  const s1 = next() || 0x9abcdef0;
  const s2 = next() || 0x0fedcba9;
  const s3 = next() || 0x87654321;
  return [s0, s1, s2, s3];
}

export interface RngStepResult<T> {
  value: T;
  nextRng: RngStateTuple;
}

export function nextUint32(state: RngStateTuple): RngStepResult<number> {
  const [s0, s1, s2, s3] = state;
  const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
  const t = (s1 << 9) >>> 0;

  let n2 = (s2 ^ s0) >>> 0;
  let n3 = (s3 ^ s1) >>> 0;
  const n1 = (s1 ^ n2) >>> 0;
  const n0 = (s0 ^ n3) >>> 0;

  n2 = (n2 ^ t) >>> 0;
  n3 = rotl(n3, 11);

  return {
    value: result,
    nextRng: [n0, n1, n2, n3],
  };
}

export function nextUint32InPlace(state: RngStateTuple): number {
  const s0 = state[0];
  const s1 = state[1];
  const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
  const t = (s1 << 9) >>> 0;

  let n2 = (state[2] ^ s0) >>> 0;
  let n3 = (state[3] ^ s1) >>> 0;
  state[1] = (s1 ^ n2) >>> 0;
  state[0] = (s0 ^ n3) >>> 0;

  n2 = (n2 ^ t) >>> 0;
  state[2] = n2;
  state[3] = rotl(n3, 11);

  return result;
}

export function nextFloat(state: RngStateTuple): RngStepResult<number> {
  const { value, nextRng } = nextUint32(state);
  return {
    value: value / 0x100000000, // [0, 1)
    nextRng,
  };
}

export function nextFloatInPlace(state: RngStateTuple): number {
  return nextUint32InPlace(state) / 0x100000000;
}

export function nextInt(
  state: RngStateTuple,
  minInclusive: number,
  maxInclusive: number
): RngStepResult<number> {
  const min = Math.ceil(minInclusive);
  const max = Math.floor(maxInclusive);
  if (max <= min) {
    return { value: min, nextRng: state };
  }
  const { value, nextRng } = nextFloat(state);
  const span = max - min + 1;
  return {
    value: min + Math.floor(value * span),
    nextRng,
  };
}

export function nextIntInPlace(
  state: RngStateTuple,
  minInclusive: number,
  maxInclusive: number
): number {
  const min = Math.ceil(minInclusive);
  const max = Math.floor(maxInclusive);
  if (max <= min) {
    return min;
  }
  const span = max - min + 1;
  return min + Math.floor(nextFloatInPlace(state) * span);
}

export function weightedPick<T>(
  state: RngStateTuple,
  entries: ReadonlyArray<{ item: T; weight: number }>
): RngStepResult<T> {
  let totalWeight = 0;
  for (const entry of entries) {
    if (entry.weight > 0) {
      totalWeight += entry.weight;
    }
  }
  if (totalWeight <= 0) {
    return { value: entries[0].item, nextRng: state };
  }
  const { value, nextRng } = nextFloat(state);
  let roll = value * totalWeight;
  for (const entry of entries) {
    if (entry.weight <= 0) continue;
    roll -= entry.weight;
    if (roll <= 0) {
      return { value: entry.item, nextRng };
    }
  }
  return { value: entries[entries.length - 1].item, nextRng };
}
