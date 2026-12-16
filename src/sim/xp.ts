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

/**
 * Pure long-tail XP curve with NO hard level cap.
 * Up to softCapLevel (default 100): exponential growth (baseXp * growthRate^(level - 1)).
 * Past softCapLevel: smooth polynomial soft-cap scaling so progression stays meaningful past Lv 100+ without numeric overflow.
 */
const xpCurveTableCache = new WeakMap<XpCurveDef, Float64Array>();
const CACHE_LEVEL_LIMIT = 256;
let lastXpCurve: XpCurveDef | undefined;
let lastXpTable: Float64Array | undefined;

function computeXpForLevelRaw(safeLevel: number, curve: XpCurveDef): number {
  if (safeLevel <= curve.softCapLevel) {
    return Math.max(1, Math.floor(curve.baseXp * Math.pow(curve.growthRate, safeLevel - 1)));
  }
  const anchorXp = curve.baseXp * Math.pow(curve.growthRate, curve.softCapLevel - 1);
  const beyond = safeLevel - curve.softCapLevel;
  const softFactor = Math.pow(1 + beyond / 10, curve.softCapExponent);
  return Math.max(1, Math.floor(anchorXp * softFactor));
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
  const safeLevel = level >= 1 ? (level | 0) : 1;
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
  const safeTarget = Math.max(1, Math.floor(targetLevel));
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
  const oldLevel = Math.max(1, base.level);
  const safeGain = Math.max(0, Math.floor(xpGain));

  let level = oldLevel;
  let xp = Math.max(0, base.xp) + safeGain;

  // Uncapped loop — soft cap prevents runaway cost while still converging cleanly
  let req = xpForLevel(level, curve);
  while (xp >= req) {
    xp -= req;
    level += 1;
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
  const oldLevel = target.level >= 1 ? target.level : 1;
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

  while (xp >= req) {
    xp -= req;
    level += 1;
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
  const oldLevel = Math.max(1, target.level);
  const safeGain = Math.max(0, Math.floor(xpGain));
  let level = oldLevel;
  let xp = Math.max(0, target.xp) + safeGain;

  let req = xpForLevel(level, curve);
  while (xp >= req) {
    xp -= req;
    level += 1;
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
 * Effective mastery level is strictly capped at the character's current skill level
 * (Section 9 Prestige & Crafting consistency rule).
 */
export function getEffectiveMasteryLevel(
  earnedMasteryLevel: number,
  currentSkillLevel: number
): number {
  return Math.max(0, Math.min(Math.floor(earnedMasteryLevel), Math.floor(currentSkillLevel)));
}
