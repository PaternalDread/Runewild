// Phase 0 Generic Skill Mechanic Framework (Pure Sim, Deterministic via Xoshiro128**).
// Zero React/DOM/browser/clock/Math.random imports.
// Zero-allocation scratch path keeps 48h offline catch-up well under 500ms.

import type {
  AccountState,
  ContentId,
  RngStateTuple,
  SkillMechanicParams,
  SkillMechanicType,
} from '../../types/schema';
import { nextFloatInPlace, nextIntInPlace } from '../rng';

export const ALL_SKILL_MECHANIC_TYPES: readonly SkillMechanicType[] = [
  'node_quality_and_tool',
  'passive_workshop_cycle',
  'heat_or_window',
  'breeding_or_crop_cycle',
  'recipe_discovery',
  'risk_backlash',
  'tiered_tool_wear',
  'combat_stat_scaling',
];

export interface TieredToolScalingStats {
  tier: number;
  speedBonusPct: number;
  qsBonus: number;
  failReductionPct: number;
  maxDurability: number;
  wearPreservationChance: number;
}

/**
 * Deterministic T1-T12 tool scaling curve for `tiered_tool_wear`.
 * Scales speed, Quality Score bonus, failure reduction, durability, and wear preservation cleanly.
 */
export function computeTieredToolStats(tier: number): TieredToolScalingStats {
  const clamped = Math.max(1, Math.min(12, Math.floor(tier)));
  const speedBonusPct = Math.round(5 + (clamped - 1) * 5.5);
  const qsBonus = Math.round((0.1 + (clamped - 1) * 0.14) * 100) / 100;
  const failReductionPct = Math.round((2 + (clamped - 1) * 1.5) * 10) / 10;
  const maxDurability = Math.round(80 + (clamped - 1) * 75 + (clamped - 1) * (clamped - 1) * 14);
  const wearPreservationChance = Math.min(0.65, Math.max(0, (clamped - 1) * 0.05));
  return {
    tier: clamped,
    speedBonusPct,
    qsBonus,
    failReductionPct,
    maxDurability,
    wearPreservationChance,
  };
}

export interface NodeQualityResult {
  rareNodeProc: boolean;
  bonusYield: number;
  bonusQs: number;
}

/**
 * `node_quality_and_tool`: rolls rare/rich resource nodes scaled by tool tier.
 */
export function resolveNodeQualityAndTool(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  toolTier: number
): NodeQualityResult {
  const baseChance = params?.rareNodeChance ?? 0.08;
  const effectiveChance = Math.min(0.45, baseChance + Math.max(0, toolTier) * 0.015);
  const proc = nextFloatInPlace(rng) < effectiveChance;
  if (!proc) {
    return { rareNodeProc: false, bonusYield: 0, bonusQs: 0 };
  }
  return {
    rareNodeProc: true,
    bonusYield: params?.rareYieldBonus ?? 1,
    bonusQs: params?.rareQsBonus ?? 0.25,
  };
}

export interface PassiveWorkshopResult {
  efficiencyApplied: boolean;
  bonusYieldChance: number;
  xpMult: number;
}

/**
 * `passive_workshop_cycle`: grants workshop automation efficiency for traps/pens/plots/looms/vats/apiaries.
 */
export function resolvePassiveWorkshopCycle(
  params: SkillMechanicParams | undefined,
  isPassive: boolean,
  stationTier: number
): PassiveWorkshopResult {
  const basePct = params?.workshopEfficiencyPct ?? 8;
  const effectivePct = (isPassive ? basePct : basePct * 0.5) + Math.max(0, stationTier) * 2.5;
  return {
    efficiencyApplied: effectivePct > 0,
    bonusYieldChance: Math.min(0.5, effectivePct / 100),
    xpMult: 1 + Math.min(0.25, effectivePct / 200),
  };
}

export interface HeatWindowResult {
  inPeakWindow: boolean;
  bonusQs: number;
  xpMult: number;
}

/**
 * `heat_or_window`: deterministic timed cadence window (e.g. peak furnace heat, prime bite window).
 */
export function resolveHeatOrWindow(
  cycleNumber: number,
  params: SkillMechanicParams | undefined
): HeatWindowResult {
  const period = Math.max(2, Math.floor(params?.windowPeriodCycles ?? 4));
  const inPeakWindow = cycleNumber > 0 && cycleNumber % period === 0;
  if (!inPeakWindow) {
    return { inPeakWindow: false, bonusQs: 0, xpMult: 1 };
  }
  return {
    inPeakWindow: true,
    bonusQs: params?.windowQsBonus ?? 0.2,
    xpMult: params?.windowXpMult ?? 1.15,
  };
}

export interface BreedingCropResult {
  matureCycle: boolean;
  bonusYield: number;
  bonusByproductItemId?: ContentId;
}

/**
 * `breeding_or_crop_cycle`: deterministic multi-stage crop rotation / ranching trait maturity bonus.
 */
export function resolveBreedingOrCropCycle(
  cycleNumber: number,
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined
): BreedingCropResult {
  const stages = Math.max(2, Math.floor(params?.cycleStages ?? 3));
  const matureCycle = cycleNumber > 0 && cycleNumber % stages === 0;
  if (!matureCycle) {
    return { matureCycle: false, bonusYield: 0 };
  }
  let bonusByproductItemId: ContentId | undefined;
  if (params?.rareByproductItemId) {
    const chance = params.rareByproductChance ?? 0.25;
    if (nextFloatInPlace(rng) < chance) {
      bonusByproductItemId = params.rareByproductItemId;
    }
  }
  return {
    matureCycle: true,
    bonusYield: params?.matureYieldBonus ?? 1,
    bonusByproductItemId,
  };
}

export interface RecipeDiscoveryResult {
  discoveredRecipeId?: ContentId;
}

/**
 * `recipe_discovery`: deterministic roll to unlock bonus variant recipes into account.discoveredRecipeIds.
 */
export function resolveRecipeDiscovery(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  account: AccountState
): RecipeDiscoveryResult {
  const pool = params?.discoverableRecipeIds;
  if (!pool || pool.length === 0) return {};
  const chance = params?.discoveryChance ?? 0.05;
  if (nextFloatInPlace(rng) >= chance) return {};

  // Pick deterministically from undiscovered candidates
  let undiscoveredCount = 0;
  for (let i = 0; i < pool.length; i++) {
    if (!account.discoveredRecipeIds.includes(pool[i])) {
      undiscoveredCount++;
    }
  }
  if (undiscoveredCount === 0) return {};
  const pick = nextIntInPlace(rng, 0, undiscoveredCount - 1);
  let seen = 0;
  for (let i = 0; i < pool.length; i++) {
    if (!account.discoveredRecipeIds.includes(pool[i])) {
      if (seen === pick) {
        return { discoveredRecipeId: pool[i] };
      }
      seen++;
    }
  }
  return {};
}

export interface RiskBacklashResult {
  triggered: boolean;
  hpLossRatio: number;
  xpPenaltyMult: number;
}

/**
 * `risk_backlash`: scaffolded esoteric backlash check mitigated by skill level.
 */
export function resolveRiskBacklash(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  skillLevel: number
): RiskBacklashResult {
  const baseChance = params?.backlashChance ?? 0.08;
  const mitigation = Math.min(0.75, Math.max(0, (skillLevel - 1) * 0.008));
  const effectiveChance = Math.max(0.01, baseChance * (1 - mitigation));
  if (nextFloatInPlace(rng) >= effectiveChance) {
    return { triggered: false, hpLossRatio: 0, xpPenaltyMult: 1 };
  }
  return {
    triggered: true,
    hpLossRatio: Math.max(0.01, (params?.backlashDamageRatio ?? 0.05) * (1 - mitigation * 0.5)),
    xpPenaltyMult: 0.75,
  };
}

export interface CycleMechanicOutcome {
  bonusYield: number;
  bonusQs: number;
  xpMult: number;
  skipToolWear: boolean;
  bonusByproductItemId?: ContentId;
  discoveredRecipeId?: ContentId;
  backlashHpLossRatio: number;
}

export const CYCLE_MECHANIC_SCRATCH: CycleMechanicOutcome = {
  bonusYield: 0,
  bonusQs: 0,
  xpMult: 1,
  skipToolWear: false,
  bonusByproductItemId: undefined,
  discoveredRecipeId: undefined,
  backlashHpLossRatio: 0,
};

/**
 * Zero-allocation unified Phase 0 hook resolver for active & passive skill/craft cycles.
 */
export function resolveCycleMechanicsInto(
  out: CycleMechanicOutcome,
  mechanicType: SkillMechanicType | undefined,
  params: SkillMechanicParams | undefined,
  cycleNumber: number,
  toolTier: number,
  stationTier: number,
  skillLevel: number,
  isPassive: boolean,
  rng: RngStateTuple,
  account: AccountState
): CycleMechanicOutcome {
  out.bonusYield = 0;
  out.bonusQs = 0;
  out.xpMult = 1;
  out.skipToolWear = false;
  out.bonusByproductItemId = undefined;
  out.discoveredRecipeId = undefined;
  out.backlashHpLossRatio = 0;

  if (!mechanicType || mechanicType === 'combat_stat_scaling') {
    return out;
  }

  switch (mechanicType) {
    case 'node_quality_and_tool': {
      const baseChance = params?.rareNodeChance ?? 0.08;
      const effectiveChance = Math.min(0.45, baseChance + (toolTier > 0 ? toolTier * 0.015 : 0));
      if (nextFloatInPlace(rng) < effectiveChance) {
        out.bonusYield = params?.rareYieldBonus ?? 1;
        out.bonusQs = params?.rareQsBonus ?? 0.25;
      }
      break;
    }
    case 'passive_workshop_cycle': {
      const basePct = params?.workshopEfficiencyPct ?? 8;
      const effectivePct =
        (isPassive ? basePct : basePct * 0.5) + (stationTier > 0 ? stationTier * 2.5 : 0);
      if (effectivePct > 0 && nextFloatInPlace(rng) < Math.min(0.5, effectivePct / 100)) {
        out.bonusYield = 1;
      }
      out.xpMult = 1 + Math.min(0.25, effectivePct / 200);
      break;
    }
    case 'heat_or_window': {
      const period = Math.max(2, Math.floor(params?.windowPeriodCycles ?? 4));
      if (cycleNumber > 0 && cycleNumber % period === 0) {
        out.bonusQs = params?.windowQsBonus ?? 0.2;
        out.xpMult = params?.windowXpMult ?? 1.15;
      }
      break;
    }
    case 'breeding_or_crop_cycle': {
      const stages = Math.max(2, Math.floor(params?.cycleStages ?? 3));
      if (cycleNumber > 0 && cycleNumber % stages === 0) {
        out.bonusYield = params?.matureYieldBonus ?? 1;
        if (
          params?.rareByproductItemId &&
          nextFloatInPlace(rng) < (params.rareByproductChance ?? 0.25)
        ) {
          out.bonusByproductItemId = params.rareByproductItemId;
        }
      }
      break;
    }
    case 'recipe_discovery': {
      const pool = params?.discoverableRecipeIds;
      if (pool && pool.length > 0 && nextFloatInPlace(rng) < (params?.discoveryChance ?? 0.05)) {
        let count = 0;
        for (let i = 0; i < pool.length; i++) {
          if (!account.discoveredRecipeIds.includes(pool[i])) count++;
        }
        if (count > 0) {
          const pick = nextIntInPlace(rng, 0, count - 1);
          let seen = 0;
          for (let i = 0; i < pool.length; i++) {
            if (!account.discoveredRecipeIds.includes(pool[i])) {
              if (seen === pick) {
                out.discoveredRecipeId = pool[i];
                break;
              }
              seen++;
            }
          }
        }
      }
      break;
    }
    case 'risk_backlash': {
      const baseChance = params?.backlashChance ?? 0.08;
      const mitigation = Math.min(0.75, skillLevel > 1 ? (skillLevel - 1) * 0.008 : 0);
      const effectiveChance = Math.max(0.01, baseChance * (1 - mitigation));
      if (nextFloatInPlace(rng) < effectiveChance) {
        out.backlashHpLossRatio = Math.max(
          0.01,
          (params?.backlashDamageRatio ?? 0.05) * (1 - mitigation * 0.5)
        );
        out.xpMult = 0.75;
      }
      break;
    }
    case 'tiered_tool_wear': {
      const perTier = params?.toolTierWearReductionPerTier ?? 0.05;
      const preserveChance = Math.min(0.65, toolTier > 1 ? (toolTier - 1) * perTier : 0);
      if (preserveChance > 0 && nextFloatInPlace(rng) < preserveChance) {
        out.skipToolWear = true;
      }
      if (toolTier >= 2) {
        out.bonusQs = Math.min(0.5, (toolTier - 1) * 0.08);
      }
      break;
    }
  }

  return out;
}

export function formatMechanicLabel(mechanicType: SkillMechanicType): string {
  switch (mechanicType) {
    case 'node_quality_and_tool':
      return 'Node Quality & Tool';
    case 'passive_workshop_cycle':
      return 'Workshop Automation';
    case 'heat_or_window':
      return 'Peak Window Cadence';
    case 'breeding_or_crop_cycle':
      return 'Growth / Rotation Cycle';
    case 'recipe_discovery':
      return 'Discovery Rolls';
    case 'risk_backlash':
      return 'Arcane Risk & Ward';
    case 'tiered_tool_wear':
      return 'Tiered Tool Scaling';
    case 'combat_stat_scaling':
      return 'Combat Mastery';
  }
}
