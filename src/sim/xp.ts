import type { XpCurveDef } from '../types/schema';

export interface SkillProgress {
  level: number;
  xp: number;
}

export interface XpApplyResult {
  next: SkillProgress;
  leveledUp: boolean;
  oldLevel: number;
  newLevel: number;
}

export const MAX_LEVEL = 500;
export const MAX_MASTERY_LEVEL = 500;
export const LEVEL_BAND_ELITE = 200;
export const LEVEL_BAND_PINNACLE = 400;
export const MAX_SINGLE_LEVEL_XP = 1e14;

export type LevelBandId = 'standard' | 'elite' | 'pinnacle';

export function getLevelBand(level: number): LevelBandId {
  if (level >= 401) return 'pinnacle';
  if (level >= 201) return 'elite';
  return 'standard';
}

/**
 * Pure deterministic 3-band XP curve capped at MAX_LEVEL = 500:
 * - Band 1 (1..200): Classic exponential up to softCapLevel (100), then smooth soft-cap polynomial up to 200.
 * - Band 2 (201..400): Elite steep progression band requiring Mastery, Set Bonuses, Synergies, World Tiers, and automation.
 * - Band 3 (401..500): Pinnacle ultra-endgame band requiring deep meta-stacking (Prestige/Legacy, Account Level, WT, 13-slot sets).
 * Strictly finite, monotonically increasing, safe integer math (zero NaN / Infinity).
 */
const xpCurveTableCache = new WeakMap<XpCurveDef, Float64Array>();
const CACHE_LEVEL_LIMIT = 512;
let lastXpCurve: XpCurveDef | undefined;
let lastXpTable: Float64Array | undefined;

function computeXpForLevelRaw(safeLevel: number, curve: XpCurveDef): number {
  const clampedLv = Math.max(1, Math.min(MAX_LEVEL, safeLevel));
  if (clampedLv <= curve.softCapLevel) {
    return Math.max(
      1,
      Math.min(MAX_SINGLE_LEVEL_XP, Math.floor(curve.baseXp * Math.pow(curve.growthRate, clampedLv - 1)))
    );
  }
  const anchorXp = curve.baseXp * Math.pow(curve.growthRate, curve.softCapLevel - 1);
  if (clampedLv <= LEVEL_BAND_ELITE) {
    const beyond = clampedLv - curve.softCapLevel;
    const softFactor = Math.pow(1 + beyond / 10, curve.softCapExponent);
    return Math.max(1, Math.min(MAX_SINGLE_LEVEL_XP, Math.floor(anchorXp * softFactor)));
  }

  const beyond200Base = LEVEL_BAND_ELITE - curve.softCapLevel;
  const xpAt200 = anchorXp * Math.pow(1 + Math.max(0, beyond200Base) / 10, curve.softCapExponent);

  if (clampedLv <= LEVEL_BAND_PINNACLE) {
    const delta = clampedLv - LEVEL_BAND_ELITE;
    const eliteFactor = Math.pow(1 + delta / 18, curve.softCapExponent + 0.9) * Math.pow(1.016, delta);
    const val = Math.floor(xpAt200 * eliteFactor);
    return Math.max(1, Math.min(MAX_SINGLE_LEVEL_XP, Number.isFinite(val) ? val : MAX_SINGLE_LEVEL_XP));
  }

  const deltaAt400 = LEVEL_BAND_PINNACLE - LEVEL_BAND_ELITE;
  const xpAt400 =
    xpAt200 * Math.pow(1 + deltaAt400 / 18, curve.softCapExponent + 0.9) * Math.pow(1.016, deltaAt400);
  const deltaPin = clampedLv - LEVEL_BAND_PINNACLE;
  const pinnacleFactor =
    Math.pow(1 + deltaPin / 12, curve.softCapExponent + 1.35) * Math.pow(1.028, deltaPin);
  const rawVal = Math.floor(xpAt400 * pinnacleFactor);
  return Math.max(1, Math.min(MAX_SINGLE_LEVEL_XP, Number.isFinite(rawVal) ? rawVal : MAX_SINGLE_LEVEL_XP));
}

export function getXpCurveTable(curve: XpCurveDef): Float64Array | undefined {
  if (curve === lastXpCurve && lastXpTable) {
    return lastXpTable;
  }
  let table = xpCurveTableCache.get(curve);
  if (!table && Object.isFrozen(curve)) {
    table = new Float64Array(CACHE_LEVEL_LIMIT + 1);
    xpCurveTableCache.set(curve, table);
  }
  if (table) {
    lastXpCurve = curve;
    lastXpTable = table;
  }
  return table;
}

export function xpForLevel(level: number, curve: XpCurveDef): number {
  const safeLevel = level >= 1 ? Math.min(MAX_LEVEL, level | 0) : 1;
  if (safeLevel <= CACHE_LEVEL_LIMIT) {
    const table = getXpCurveTable(curve);
    if (table) {
      const cached = table[safeLevel];
      if (cached !== 0) return cached;
      const computed = computeXpForLevelRaw(safeLevel, curve);
      table[safeLevel] = computed;
      return computed;
    }
  }
  return computeXpForLevelRaw(safeLevel, curve);
}

export function totalXpToReachLevel(targetLevel: number, curve: XpCurveDef): number {
  const safeTarget = Math.max(1, Math.min(MAX_LEVEL, Math.floor(targetLevel)));
  let total = 0;
  for (let lvl = 1; lvl < safeTarget; lvl++) {
    total += xpForLevel(lvl, curve);
  }
  return total;
}

export function applyXpGain(
  current: SkillProgress | undefined,
  xpGain: number,
  curve: XpCurveDef
): XpApplyResult {
  const base = current ?? { level: 1, xp: 0 };
  const oldLevel = Math.max(1, Math.min(MAX_LEVEL, base.level));
  if (oldLevel >= MAX_LEVEL) {
    return {
      next: { level: MAX_LEVEL, xp: 0 },
      leveledUp: false,
      oldLevel: MAX_LEVEL,
      newLevel: MAX_LEVEL,
    };
  }
  const safeGain = Math.max(0, Math.floor(xpGain));

  let level = oldLevel;
  let xp = Math.max(0, base.xp) + safeGain;

  let req = xpForLevel(level, curve);
  while (level < MAX_LEVEL && xp >= req) {
    xp -= req;
    level += 1;
    if (level >= MAX_LEVEL) {
      xp = 0;
      break;
    }
    req = xpForLevel(level, curve);
  }

  return {
    next: { level, xp },
    leveledUp: level > oldLevel,
    oldLevel,
    newLevel: level,
  };
}

export function applyXpGainInPlaceFast(
  target: SkillProgress,
  xpGain: number,
  curve: XpCurveDef,
  preloadedTable?: Float64Array
): number {
  const oldLevel = target.level >= 1 ? (target.level > MAX_LEVEL ? MAX_LEVEL : target.level) : 1;
  if (oldLevel >= MAX_LEVEL) {
    target.level = MAX_LEVEL;
    target.xp = 0;
    return 0;
  }
  const safeGain = xpGain > 0 ? Math.floor(xpGain) : 0;
  let level = oldLevel;
  let xp = (target.xp > 0 ? target.xp : 0) + safeGain;

  let req: number;
  if (preloadedTable && level <= CACHE_LEVEL_LIMIT) {
    req = preloadedTable[level];
    if (req === 0) {
      req = computeXpForLevelRaw(level, curve);
      preloadedTable[level] = req;
    }
  } else {
    req = xpForLevel(level, curve);
  }

  if (xp < req) {
    target.level = level;
    target.xp = xp;
    return 0;
  }

  while (level < MAX_LEVEL && xp >= req) {
    xp -= req;
    level += 1;
    if (level >= MAX_LEVEL) {
      xp = 0;
      break;
    }
    if (preloadedTable && level <= CACHE_LEVEL_LIMIT) {
      req = preloadedTable[level];
      if (req === 0) {
        req = computeXpForLevelRaw(level, curve);
        preloadedTable[level] = req;
      }
    } else {
      req = xpForLevel(level, curve);
    }
  }

  target.level = level;
  target.xp = xp;
  return oldLevel;
}

export function applyXpGainInPlace(
  target: SkillProgress,
  xpGain: number,
  curve: XpCurveDef
): { leveledUp: boolean; oldLevel: number; newLevel: number } {
  const oldLevel = Math.max(1, Math.min(MAX_LEVEL, target.level));
  if (oldLevel >= MAX_LEVEL) {
    target.level = MAX_LEVEL;
    target.xp = 0;
    return { leveledUp: false, oldLevel: MAX_LEVEL, newLevel: MAX_LEVEL };
  }
  const safeGain = Math.max(0, Math.floor(xpGain));
  let level = oldLevel;
  let xp = Math.max(0, target.xp) + safeGain;

  let req = xpForLevel(level, curve);
  while (level < MAX_LEVEL && xp >= req) {
    xp -= req;
    level += 1;
    if (level >= MAX_LEVEL) {
      xp = 0;
      break;
    }
    req = xpForLevel(level, curve);
  }

  target.level = level;
  target.xp = xp;

  return {
    leveledUp: level > oldLevel,
    oldLevel,
    newLevel: level,
  };
}

/**
 * Effective mastery level is strictly capped at the character's current skill level (up to MAX_MASTERY_LEVEL = 500).
 */
export function getEffectiveMasteryLevel(
  earnedMasteryLevel: number,
  currentSkillLevel: number
): number {
  return Math.max(
    0,
    Math.min(MAX_MASTERY_LEVEL, Math.floor(earnedMasteryLevel), Math.floor(currentSkillLevel))
  );
}
