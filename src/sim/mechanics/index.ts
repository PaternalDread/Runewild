// Phase 0 + Mega-Batch 2 Generic Skill Mechanic Framework (Pure Sim, Deterministic via Xoshiro128**).
// Zero React/DOM/browser/clock/Math.random imports.
// Zero-allocation scratch path keeps 48h offline catch-up well under 500ms across all 150 skills.

import type {
  AccountState,
  CharacterState,
  CombatStyle,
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

export function resolveRecipeDiscovery(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  account: AccountState
): RecipeDiscoveryResult {
  const pool = params?.discoverableRecipeIds;
  if (!pool || pool.length === 0) return {};
  const chance = params?.discoveryChance ?? 0.05;
  if (nextFloatInPlace(rng) >= chance) return {};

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
  manaLossRatio: number;
  xpPenaltyMult: number;
  flavor: string;
}

/**
 * `risk_backlash`: deterministic esoteric & explosive backlash check mitigated by skill level.
 */
export function resolveRiskBacklash(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  skillLevel: number
): RiskBacklashResult {
  const baseChance = params?.backlashChance ?? 0.08;
  const mitigation = Math.min(0.75, Math.max(0, (skillLevel - 1) * 0.008));
  const effectiveChance = Math.max(0.01, baseChance * (1 - mitigation));
  const flavor = params?.backlashFlavor ?? 'ward_shock';
  if (nextFloatInPlace(rng) >= effectiveChance) {
    return { triggered: false, hpLossRatio: 0, manaLossRatio: 0, xpPenaltyMult: 1, flavor };
  }
  return {
    triggered: true,
    hpLossRatio: Math.max(0.01, (params?.backlashDamageRatio ?? 0.05) * (1 - mitigation * 0.5)),
    manaLossRatio: Math.max(0, (params?.manaBurnRatio ?? 0.1) * (1 - mitigation * 0.4)),
    xpPenaltyMult: 0.75,
    flavor,
  };
}

export interface AttentionCheckResult {
  caught: boolean;
  cleanBonusYield: number;
  xpMult: number;
}

/**
 * Rogue time-pressure / attention-meter check (Stealth, Lockpicking, Pickpocketing, Disarm Traps, etc.).
 * High skill lowers detection risk; clean runs reward bonus loot/XP.
 */
export function resolveAttentionCheck(
  rng: RngStateTuple,
  params: SkillMechanicParams | undefined,
  skillLevel: number
): AttentionCheckResult {
  const baseRisk = params?.attentionRiskChance ?? 0.14;
  const mitigation = Math.min(0.8, Math.max(0, (skillLevel - 1) * 0.009));
  const effectiveRisk = Math.max(0.02, baseRisk * (1 - mitigation));
  if (nextFloatInPlace(rng) < effectiveRisk) {
    return {
      caught: true,
      cleanBonusYield: 0,
      xpMult: 0.8,
    };
  }
  return {
    caught: false,
    cleanBonusYield: params?.attentionBonusYield ?? 1,
    xpMult: params?.attentionBonusXpMult ?? 1.15,
  };
}

export interface CombatSpecializationBonus {
  damageMultPct: number;
  accuracyPct: number;
  evasionPct: number;
  critChancePct: number;
  critDamageMult: number;
  blockPct: number;
  armorBonus: number;
  poisonResistPct: number;
  sustainHpPer10Ticks: number;
}

/**
 * Aggregates bonuses from the 20 expanded Combat skills + Support/Science skills (Anatomy,
 * Toxicology, First Aid, Medicine, Surgery). At Lv 1 across all skills, returns all zeros
 * so MVP Lv 1 combat parity is 100% preserved.
 */
export function computeCombatSpecializationBonuses(
  character: CharacterState,
  weaponClass: string | undefined,
  combatStyle: CombatStyle
): CombatSpecializationBonus {
  const s = character.skills;
  const lv = (id: ContentId): number => Math.max(0, (s[id]?.level ?? 1) - 1);

  let damageMultPct = 0;
  let accuracyPct = 0;
  let evasionPct = 0;
  let critChancePct = 0;
  let critDamageMult = 0;
  let blockPct = 0;
  let armorBonus = 0;

  // Combat-style mastery (melee / ranged / magic_combat)
  if (combatStyle === 'melee') {
    const m = lv('melee');
    damageMultPct += m * 0.25;
    accuracyPct += m * 0.15;
  } else if (combatStyle === 'ranged') {
    const r = lv('ranged');
    damageMultPct += r * 0.25;
    accuracyPct += r * 0.2;
  } else if (combatStyle === 'magic') {
    const mc = lv('magic_combat');
    damageMultPct += mc * 0.28;
    critChancePct += mc * 0.08;
  }

  // Weapon-class specialization
  switch (weaponClass) {
    case 'sword':
    case 'dagger': {
      const b = lv('blades');
      damageMultPct += b * 0.3;
      critChancePct += b * 0.1;
      break;
    }
    case 'axe': {
      const a = lv('axes');
      damageMultPct += a * 0.35;
      critDamageMult += a * 0.004;
      break;
    }
    case 'mace': {
      const bl = lv('blunt');
      damageMultPct += bl * 0.3;
      armorBonus += Math.floor(bl * 0.2);
      break;
    }
    case 'polearm': {
      const p = lv('polearms');
      damageMultPct += p * 0.28;
      accuracyPct += p * 0.2;
      break;
    }
    case 'bow': {
      const ar = lv('archery');
      damageMultPct += ar * 0.3;
      critChancePct += ar * 0.12;
      break;
    }
    case 'crossbow': {
      const cb = lv('crossbow');
      damageMultPct += cb * 0.32;
      accuracyPct += cb * 0.18;
      break;
    }
    case 'staff':
    case 'wand': {
      const ar = lv('arcana');
      damageMultPct += ar * 0.2;
      break;
    }
    default: {
      const u = lv('unarmed') + lv('wrestling') * 0.5;
      damageMultPct += u * 0.25;
      evasionPct += lv('wrestling') * 0.15;
      break;
    }
  }

  // Stance / Tactical / Specialist combat skills
  const shieldLv = lv('shield');
  if (shieldLv > 0) {
    blockPct += Math.min(18, shieldLv * 0.2);
    armorBonus += Math.floor(shieldLv * 0.25);
  }
  const dualLv = lv('dual_wield');
  const twoHandLv = lv('two_handed');
  const throwingLv = lv('throwing');
  const tacticsLv = lv('combat_tactics');
  const warLoreLv = lv('war_lore');
  const duelingLv = lv('dueling');
  const siegeLv = lv('siege_weapons');
  const explosivesLv = lv('explosives');

  damageMultPct +=
    dualLv * 0.12 +
    twoHandLv * 0.15 +
    throwingLv * 0.1 +
    tacticsLv * 0.2 +
    warLoreLv * 0.18 +
    siegeLv * 0.15 +
    explosivesLv * 0.2;
  accuracyPct += tacticsLv * 0.15 + duelingLv * 0.2;
  evasionPct += duelingLv * 0.18 + dualLv * 0.1;

  // Support / Science combat hooks (Anatomy weak-point crit, Toxicology poison ward, Medical sustain)
  const anatomyLv = lv('anatomy');
  critChancePct += Math.min(15, anatomyLv * 0.15);
  critDamageMult += Math.min(0.4, anatomyLv * 0.005);

  const poisonResistPct = Math.min(45, lv('toxicology') * 0.5);
  const medicalScore = lv('first_aid') * 0.25 + lv('medicine') * 0.35 + lv('surgery') * 0.45;
  const sustainHpPer10Ticks = medicalScore > 0 ? Math.min(35, Math.floor(medicalScore)) : 0;

  return {
    damageMultPct: Math.min(120, damageMultPct),
    accuracyPct: Math.min(30, accuracyPct),
    evasionPct: Math.min(25, evasionPct),
    critChancePct: Math.min(25, critChancePct),
    critDamageMult: Math.min(0.6, critDamageMult),
    blockPct: Math.min(20, blockPct),
    armorBonus: Math.min(40, armorBonus),
    poisonResistPct,
    sustainHpPer10Ticks,
  };
}

/**
 * Death-penalty mitigation from First Aid, Medicine, and Surgery.
 * 0 at Lv 1; capped at 0.25 (25% reduction in gold/durability loss).
 */
export function computeDeathMitigationFactor(character: CharacterState): number {
  const s = character.skills;
  const score =
    Math.max(0, (s.first_aid?.level ?? 1) - 1) * 0.002 +
    Math.max(0, (s.medicine?.level ?? 1) - 1) * 0.0025 +
    Math.max(0, (s.surgery?.level ?? 1) - 1) * 0.003;
  return Math.min(0.25, score);
}

export interface TradeEconomyBonus {
  sellBonusFrac: number;
  buyDiscountFrac: number;
}

/**
 * Computes strictly bounded shop sell bonus & buy discount from Rogue/Social trade skills
 * (Appraisal, Bartering, Merchanting, Negotiation, Persuasion, Smuggling, Economics).
 * At Lv 1 across all skills, both values are 0.
 */
export function computeTradeEconomyBonus(character: CharacterState): TradeEconomyBonus {
  const s = character.skills;
  const lv = (id: ContentId): number => Math.max(0, (s[id]?.level ?? 1) - 1);
  const sellBonusFrac = Math.min(
    0.45,
    lv('appraisal') * 0.005 +
      lv('merchanting') * 0.0035 +
      lv('smuggling') * 0.002 +
      lv('economics') * 0.0025
  );
  const buyDiscountFrac = Math.min(
    0.2,
    lv('bartering') * 0.003 + lv('negotiation') * 0.002 + lv('persuasion') * 0.0015
  );
  return { sellBonusFrac, buyDiscountFrac };
}

export interface FieldExplorationBonus {
  rareNodeBonusChance: number;
  hazardReductionPct: number;
  herbSeedYieldPct: number;
  oreDiscoveryPct: number;
  celestialXpPct: number;
  companionPreservationPct: number;
}

/**
 * Pure-sim hooks for Rogue field skills + Support/Science + Social/Exploration skills.
 */
export function computeExplorationAndSupportBonuses(
  character: CharacterState
): FieldExplorationBonus {
  const s = character.skills;
  const lv = (id: ContentId): number => Math.max(0, (s[id]?.level ?? 1) - 1);
  // Lycanth Predator's Instinct grants +20% relative rare node discovery (+0.08 flat chance boost)
  const lycanthRareBoost = character.raceId === 'lycanth' ? 0.08 : 0;
  return {
    rareNodeBonusChance: Math.min(
      0.3,
      lv('tracking') * 0.0015 + lv('exploration') * 0.0015 + lv('geology') * 0.002 + lycanthRareBoost
    ),
    hazardReductionPct: Math.min(
      35,
      lv('survival') * 0.3 + lv('camouflage') * 0.25 + lv('navigation') * 0.2
    ),
    herbSeedYieldPct: Math.min(40, lv('botany') * 0.45),
    oreDiscoveryPct: Math.min(40, lv('geology') * 0.45),
    celestialXpPct: Math.min(20, lv('astronomy') * 0.2 + lv('astromancy') * 0.15),
    companionPreservationPct: Math.min(35, lv('veterinary') * 0.35 + lv('zoology') * 0.25),
  };
}

export interface CycleMechanicOutcome {
  bonusYield: number;
  bonusQs: number;
  xpMult: number;
  skipToolWear: boolean;
  bonusByproductItemId?: ContentId;
  discoveredRecipeId?: ContentId;
  discoveredResearchId?: ContentId;
  backlashHpLossRatio: number;
  backlashManaLossRatio: number;
  backlashFlavor?: string;
  sustainHealRatio: number;
  attentionSpike: boolean;
}

export const CYCLE_MECHANIC_SCRATCH: CycleMechanicOutcome = {
  bonusYield: 0,
  bonusQs: 0,
  xpMult: 1,
  skipToolWear: false,
  bonusByproductItemId: undefined,
  discoveredRecipeId: undefined,
  discoveredResearchId: undefined,
  backlashHpLossRatio: 0,
  backlashManaLossRatio: 0,
  backlashFlavor: undefined,
  sustainHealRatio: 0,
  attentionSpike: false,
};

/**
 * Zero-allocation unified Phase 0 + Mega-Batch 2 hook resolver for active & passive cycles.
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
  out.discoveredResearchId = undefined;
  out.backlashHpLossRatio = 0;
  out.backlashManaLossRatio = 0;
  out.backlashFlavor = undefined;
  out.sustainHealRatio = 0;
  out.attentionSpike = false;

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
      if (params?.sustainHealRatio && params.sustainHealRatio > 0) {
        out.sustainHealRatio = params.sustainHealRatio;
      }
      break;
    }
    case 'heat_or_window': {
      if (params?.attentionRiskChance !== undefined) {
        // Rogue attention-meter / time-pressure check
        const mitigation = Math.min(0.8, skillLevel > 1 ? (skillLevel - 1) * 0.009 : 0);
        const effectiveRisk = Math.max(0.02, params.attentionRiskChance * (1 - mitigation));
        if (nextFloatInPlace(rng) < effectiveRisk) {
          out.attentionSpike = true;
          out.xpMult = 0.8;
        } else {
          out.bonusYield = params.attentionBonusYield ?? 1;
          out.xpMult = params.attentionBonusXpMult ?? 1.15;
        }
      } else {
        const period = Math.max(2, Math.floor(params?.windowPeriodCycles ?? 4));
        if (cycleNumber > 0 && cycleNumber % period === 0) {
          out.bonusQs = params?.windowQsBonus ?? 0.2;
          out.xpMult = params?.windowXpMult ?? 1.15;
        }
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
      const researchPool = params?.researchNodeIds;
      if (
        researchPool &&
        researchPool.length > 0 &&
        nextFloatInPlace(rng) < (params?.researchChance ?? 0.1)
      ) {
        const unlocked = account.unlockedResearchIds;
        let rCount = 0;
        for (let i = 0; i < researchPool.length; i++) {
          if (!unlocked || !unlocked.includes(researchPool[i])) rCount++;
        }
        if (rCount > 0) {
          const pick = nextIntInPlace(rng, 0, rCount - 1);
          let seen = 0;
          for (let i = 0; i < researchPool.length; i++) {
            if (!unlocked || !unlocked.includes(researchPool[i])) {
              if (seen === pick) {
                out.discoveredResearchId = researchPool[i];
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
        out.backlashManaLossRatio = Math.max(
          0,
          (params?.manaBurnRatio ?? 0.1) * (1 - mitigation * 0.4)
        );
        out.backlashFlavor = params?.backlashFlavor ?? 'ward_shock';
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

export function formatMechanicLabel(
  mechanicType: SkillMechanicType,
  params?: SkillMechanicParams
): string {
  if (mechanicType === 'heat_or_window' && params?.attentionRiskChance !== undefined) {
    return 'Attention & Timing';
  }
  if (mechanicType === 'recipe_discovery' && params?.researchNodeIds?.length) {
    return 'Research & Discovery';
  }
  if (mechanicType === 'passive_workshop_cycle' && params?.sustainHealRatio) {
    return 'Field Triage & Sustain';
  }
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
      return 'Arcane Risk & Backlash';
    case 'tiered_tool_wear':
      return 'Tiered Tool Scaling';
    case 'combat_stat_scaling':
      return 'Combat Mastery';
  }
}
