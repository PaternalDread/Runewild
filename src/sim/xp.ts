import { LEGACY_UPGRADES } from '../content/endgame';
import type { AccountState, XpCurveDef } from '../types/schema';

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
 * Pure deterministic smooth piecewise XP curve capped at MAX_LEVEL = 500 (v1.1.0):
 * - Lv 1..softCapLevel (100 for skills/classes, 99 for masteries): baseXp * growthRate^(L - 1)
 *   (preserves classic 1.12x Lv 1-100 onboarding feel).
 * - Lv (softCapLevel+1)..200: smooth 1.032x per-level geometric scaling.
 * - Lv 201..400: smooth 1.018x per-level geometric scaling.
 * - Lv 401..500: smooth 1.012x per-level geometric scaling (zero cliff jumps, zero 1e14 saturation).
 * Strictly finite, monotonically increasing, safe integer math (zero NaN / Infinity).
 */
export const XP_STEP_RATE_BAND_101_200 = 1.032;
export const XP_STEP_RATE_BAND_201_400 = 1.018;
export const XP_STEP_RATE_BAND_401_500 = 1.012;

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
  const anchorXp = Math.floor(curve.baseXp * Math.pow(curve.growthRate, curve.softCapLevel - 1));
  if (clampedLv <= LEVEL_BAND_ELITE) {
    const delta = clampedLv - curve.softCapLevel;
    const val = Math.floor(anchorXp * Math.pow(XP_STEP_RATE_BAND_101_200, delta));
    return Math.max(1, Math.min(MAX_SINGLE_LEVEL_XP, Number.isFinite(val) ? val : MAX_SINGLE_LEVEL_XP));
  }

  const xpAt200 = anchorXp * Math.pow(XP_STEP_RATE_BAND_101_200, Math.max(0, LEVEL_BAND_ELITE - curve.softCapLevel));
  if (clampedLv <= LEVEL_BAND_PINNACLE) {
    const delta = clampedLv - LEVEL_BAND_ELITE;
    const val = Math.floor(xpAt200 * Math.pow(XP_STEP_RATE_BAND_201_400, delta));
    return Math.max(1, Math.min(MAX_SINGLE_LEVEL_XP, Number.isFinite(val) ? val : MAX_SINGLE_LEVEL_XP));
  }

  const xpAt400 = xpAt200 * Math.pow(XP_STEP_RATE_BAND_201_400, LEVEL_BAND_PINNACLE - LEVEL_BAND_ELITE);
  const deltaPin = clampedLv - LEVEL_BAND_PINNACLE;
  const rawVal = Math.floor(xpAt400 * Math.pow(XP_STEP_RATE_BAND_401_500, deltaPin));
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

// ============================================================================
// v1.1.0 PART 6: LV500 PACING BREAKPOINTS & REBIRTH XP MULTIPLIERS
// ============================================================================

export const REBIRTH_XP_BONUS_PER_PRESTIGE = 0.2;
export const MAX_REBIRTH_XP_PRESTIGES = 5;

export interface Lv500BreakpointDef {
  readonly id: string;
  readonly minLevel: number;
  readonly maxLevel: number;
  readonly requiredWT: number;
  readonly recommendedPrestige: number;
  readonly gearBand: string;
  readonly label: string;
}

export const LV500_PROGRESSION_BREAKPOINTS: readonly Lv500BreakpointDef[] = Object.freeze([
  {
    id: 'bp_early',
    minLevel: 1,
    maxLevel: 100,
    requiredWT: 1,
    recommendedPrestige: 0,
    gearBand: 'T1–T3',
    label: 'Anchor Foundations',
  },
  {
    id: 'bp_mid',
    minLevel: 101,
    maxLevel: 250,
    requiredWT: 3,
    recommendedPrestige: 1,
    gearBand: 'T4–T7',
    label: 'Mastery & Guild Ascent',
  },
  {
    id: 'bp_late',
    minLevel: 251,
    maxLevel: 400,
    requiredWT: 6,
    recommendedPrestige: 2,
    gearBand: 'T8–T10',
    label: 'Artifact Frontier',
  },
  {
    id: 'bp_endgame',
    minLevel: 401,
    maxLevel: 450,
    requiredWT: 8,
    recommendedPrestige: 3,
    gearBand: 'T10–T11',
    label: 'Transcendent Threshold',
  },
  {
    id: 'bp_pinnacle',
    minLevel: 451,
    maxLevel: 500,
    requiredWT: 9,
    recommendedPrestige: 5,
    gearBand: 'T12 Awakened',
    label: 'Sovereign & Abyssal Awakening',
  },
]);

export function getLv500ProgressionBreakpoint(level: number): Lv500BreakpointDef {
  const safeLv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
  return (
    LV500_PROGRESSION_BREAKPOINTS.find((bp) => safeLv >= bp.minLevel && safeLv <= bp.maxLevel) ??
    LV500_PROGRESSION_BREAKPOINTS[LV500_PROGRESSION_BREAKPOINTS.length - 1]
  );
}

const LEG_XP_BOOST_DEF = LEGACY_UPGRADES.find((u) => u.id === 'leg_xp_boost');
export const LEGACY_XP_BOOST_PCT_PER_RANK = LEG_XP_BOOST_DEF?.effectPerRank.xpPct ?? 8;
export const LEGACY_XP_BOOST_MAX_RANK = LEG_XP_BOOST_DEF?.maxRank ?? 10;

export function getEffectiveRebirthPrestigeCount(
  account?: Pick<AccountState, 'accountPrestigeCount' | 'stats'>
): number {
  if (!account) return 0;
  return Math.max(account.accountPrestigeCount ?? 0, account.stats?.totalPrestiges ?? 0);
}

/**
 * Cumulative Rebirth XP multiplier: +20% per Prestige, capped at +100% (2.0x) at Prestige 5.
 */
export function computeRebirthPrestigeXpMult(prestigeCount: number): number {
  const safe = Math.max(0, Math.min(MAX_REBIRTH_XP_PRESTIGES, Math.floor(prestigeCount || 0)));
  return Number((1 + safe * REBIRTH_XP_BONUS_PER_PRESTIGE).toFixed(4));
}

/**
 * Legacy XP upgrade multiplier reconciled directly from LEGACY_UPGRADES
 * (`leg_xp_boost`: +8% per rank, maxRank 10 => max 1.8x).
 */
export function computeLegacyUpgradeXpMult(legacyUpgrades?: Record<string, number>): number {
  const rawRank = Math.floor(legacyUpgrades?.leg_xp_boost ?? 0);
  const rank = Math.max(0, Math.min(LEGACY_XP_BOOST_MAX_RANK, rawRank));
  return Number((1 + (rank * LEGACY_XP_BOOST_PCT_PER_RANK) / 100).toFixed(4));
}

/**
 * Multiplicative XP stacking rule (v1.1.0 Part 6):
 * `totalXP = baseXP * legacyUpgradeMult * rebirthPrestigeMult`
 */
export function computeTotalXpWithMultipliers(
  baseXP: number,
  legacyUpgradeMult: number,
  rebirthPrestigeMult: number
): number {
  const safeBase = Number.isFinite(baseXP) && baseXP > 0 ? baseXP : 0;
  const safeLeg = Number.isFinite(legacyUpgradeMult) && legacyUpgradeMult > 0 ? legacyUpgradeMult : 1;
  const safeReb = Number.isFinite(rebirthPrestigeMult) && rebirthPrestigeMult > 0 ? rebirthPrestigeMult : 1;
  return Math.max(0, Math.round(safeBase * safeLeg * safeReb));
}
