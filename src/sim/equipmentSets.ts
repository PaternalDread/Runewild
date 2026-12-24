// Pure, deterministic Unified 12-Slot Equipment, Non-Combat Gear & Tool Belt Synergy Engine (v0.9.0).
// Zero React/DOM/window/Date/Math.random usage.

import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  EquipSlotId,
  EquipmentSetBonusDef,
  EquipmentSetDef,
  ItemDef,
  ItemInstance,
  SkillCategory,
} from '../types/schema';

export const CANONICAL_EQUIP_SLOTS: readonly EquipSlotId[] = [
  'main_hand',
  'off_hand',
  'head',
  'chest',
  'legs',
  'feet',
  'ring_1',
  'ring_2',
  'earring_1',
  'earring_2',
  'necklace',
  'belt',
];

export const NON_COMBAT_SKILL_CATEGORIES: readonly SkillCategory[] = [
  'gathering',
  'processing',
  'magic',
  'rogue',
  'social',
  'support',
];

export interface ActiveSetEntry {
  setId: ContentId;
  setDef: EquipmentSetDef;
  equippedPieces: number;
  totalPieces: number;
  armorJewelryPieces: number;
  weaponPairPieces: number;
  twoHandMasteryActive: boolean;
  matchingToolEquipped: boolean;
  effectivePieces: number;
  toolBeltSynergyCount: number;
  toolBeltSynergyTierAvg: number;
  unifiedScaleMult: number;
  activeBonuses: EquipmentSetBonusDef[];
  nextThreshold?: number;
}

export interface SetSkillBonusAggregate {
  speedPct: number;
  yieldPct: number;
  qsBonus: number;
  xpPct: number;
  doubleCraftPct: number;
  failReductionPct: number;
  masteryXpPct: number;
  offlineEfficiencyPct: number;
}

export interface SubclassAbilityBoostAggregate {
  damageMultPct: number;
  cooldownReductionPct: number;
  healMultPct: number;
}

export interface ActiveSetBonusSummary {
  sets: ActiveSetEntry[];
  combatStats: {
    attack: number;
    strength: number;
    defense: number;
    armor: number;
    magicPower: number;
    maxHp: number;
    luck: number;
    critChancePct: number;
    critDamageMult: number;
    cooldownReductionPct: number;
    lifestealPct: number;
    blockPct: number;
    allDamagePct: number;
  };
  globalSkillBonus: SetSkillBonusAggregate;
  nonCombatSkillBonus: SetSkillBonusAggregate;
  skillBonusByCategory: Partial<Record<SkillCategory, SetSkillBonusAggregate>>;
  subclassAbilityBoosts: Record<ContentId, SubclassAbilityBoostAggregate>;
}

const RARITY_SCALE_BY_TIER: Record<string, number> = {
  poor: 0.85,
  common: 1.0,
  uncommon: 1.15,
  rare: 1.32,
  epic: 1.55,
  artifact: 1.85,
  transcendent: 2.25,
};

function createEmptySkillAgg(): SetSkillBonusAggregate {
  return {
    speedPct: 0,
    yieldPct: 0,
    qsBonus: 0,
    xpPct: 0,
    doubleCraftPct: 0,
    failReductionPct: 0,
    masteryXpPct: 0,
    offlineEfficiencyPct: 0,
  };
}

function applySkillModifier(
  agg: SetSkillBonusAggregate,
  stat: string,
  value: number
): boolean {
  switch (stat) {
    case 'actionSpeedPct':
    case 'speedPct':
      agg.speedPct += value;
      return true;
    case 'yieldPct':
      agg.yieldPct += value;
      return true;
    case 'qsBonus':
    case 'craftingQs':
      agg.qsBonus += value;
      return true;
    case 'xpPct':
    case 'allXpPct':
      agg.xpPct += value;
      return true;
    case 'doubleCraftPct':
      agg.doubleCraftPct += value;
      return true;
    case 'failReductionPct':
      agg.failReductionPct += value;
      return true;
    case 'masteryXpPct':
      agg.masteryXpPct += value;
      return true;
    case 'offlineEfficiencyPct':
      agg.offlineEfficiencyPct += value;
      return true;
    default:
      return false;
  }
}

function isInstanceFunctional(inst: ItemInstance | null | undefined, itemDef?: ItemDef): boolean {
  if (!inst) return false;
  if (inst.maxDurability !== undefined && inst.maxDurability > 0) {
    return (inst.durability ?? 0) > 0;
  }
  if (itemDef && itemDef.baseDurability > 0 && inst.durability !== undefined) {
    return inst.durability > 0;
  }
  return true;
}

const toolByItemIdCache = new WeakMap<ContentRegistry, Map<ContentId, number>>();

function getToolTierByItemId(registry: ContentRegistry, itemId: ContentId): number {
  let map = toolByItemIdCache.get(registry);
  if (!map) {
    map = new Map();
    const tools = registry.tools.all();
    for (let i = 0; i < tools.length; i++) {
      map.set(tools[i].itemId, tools[i].tier);
    }
    toolByItemIdCache.set(registry, map);
  }
  return map.get(itemId) ?? 1;
}

/**
 * Evaluates functional tools in the 25-tool Tool Belt for Unified Non-Combat Set Synergy.
 * Tools act as conceptual Main/Off-Hand pieces completing/empowering the Master set bonus
 * without occupying combat main_hand / off_hand slots.
 */
function evaluateToolBeltSynergy(
  toolBelt: Record<string, ItemInstance | null> | undefined,
  registry: ContentRegistry
): { count: number; avgTier: number; synergyMult: number } {
  if (!toolBelt) return { count: 0, avgTier: 0, synergyMult: 1 };
  let count = 0;
  let tierSum = 0;
  let raritySum = 0;
  const keys = Object.keys(toolBelt);
  for (let i = 0; i < keys.length; i++) {
    const inst = toolBelt[keys[i]];
    if (!inst) continue;
    const def = registry.items.get(inst.itemId);
    if (!isInstanceFunctional(inst, def)) continue;
    count += 1;
    tierSum += getToolTierByItemId(registry, inst.itemId);
    raritySum += RARITY_SCALE_BY_TIER[inst.tier] ?? 1.0;
  }
  if (count === 0) return { count: 0, avgTier: 0, synergyMult: 1 };
  const avgTier = tierSum / count;
  const avgRarity = raritySum / count;
  // Tool Belt Synergy scaling: 1.0 + up to +0.55 from tool tier (T1..T12) + up to +0.35 from rarity + up to +0.25 from belt breadth
  const tierFactor = ((Math.min(12, Math.max(1, avgTier)) - 1) / 11) * 0.55;
  const rarityFactor = Math.max(0, avgRarity - 1) * 0.28;
  const breadthFactor = Math.min(1, count / 10) * 0.25;
  return {
    count,
    avgTier: Math.round(avgTier * 100) / 100,
    synergyMult: Math.round((1 + tierFactor + rarityFactor + breadthFactor) * 1000) / 1000,
  };
}

/**
 * Pure, deterministic set bonus evaluation across all 12 canonical equipment slots + 25-tool Tool Belt.
 * Zero hardcoded set IDs: evaluates 1pc 2H, 2pc Weapon Pair, 2/4pc Armor, 2/4/6pc Jewelry,
 * Subclass Ability Boosts, and 2/4/6/8/10pc Unified All-Around Non-Combat Gear + Tool Belt Master Synergy.
 */
export function calculateActiveSetBonuses(
  equippedGear: Partial<Record<EquipSlotId | string, ItemInstance | null>>,
  registry: ContentRegistry = contentRegistry,
  toolBelt?: Record<string, ItemInstance | null>
): ActiveSetBonusSummary {
  const summary: ActiveSetBonusSummary = {
    sets: [],
    combatStats: {
      attack: 0,
      strength: 0,
      defense: 0,
      armor: 0,
      magicPower: 0,
      maxHp: 0,
      luck: 0,
      critChancePct: 0,
      critDamageMult: 0,
      cooldownReductionPct: 0,
      lifestealPct: 0,
      blockPct: 0,
      allDamagePct: 0,
    },
    globalSkillBonus: createEmptySkillAgg(),
    nonCombatSkillBonus: createEmptySkillAgg(),
    skillBonusByCategory: {},
    subclassAbilityBoosts: {},
  };

  if (!registry.sets) {
    return summary;
  }

  // Track equipped non-broken item counts & scaling metadata per setId dynamically (zero hardcoded set IDs)
  const countBySet = new Map<ContentId, number>();
  const armorJewelryCountBySet = new Map<ContentId, number>();
  const twoHandEquippedBySet = new Set<ContentId>();
  const weaponMainCountBySet = new Set<ContentId>();
  const weaponOffCountBySet = new Set<ContentId>();
  const tierScaleSumBySet = new Map<ContentId, number>();
  const rarityScaleSumBySet = new Map<ContentId, number>();

  for (let i = 0; i < CANONICAL_EQUIP_SLOTS.length; i++) {
    const slot = CANONICAL_EQUIP_SLOTS[i];
    const inst = equippedGear[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef || !itemDef.setId) continue;
    if (!isInstanceFunctional(inst, itemDef)) continue;

    const setDef = registry.sets.get(itemDef.setId);
    if (!setDef || setDef.isGenericFiller || setDef.bonuses.length === 0) continue;

    if (setDef.archetypeTag === 'weapon_2h') {
      if (slot !== 'main_hand' || !itemDef.isTwoHanded) continue;
    }

    // Unified Non-Combat Gear uses the 10 non-weapon slots (leaving main_hand/off_hand free for combat weapons)
    if (setDef.archetypeTag === 'non_combat_unified' && (slot === 'main_hand' || slot === 'off_hand')) {
      continue;
    }

    countBySet.set(setDef.id, (countBySet.get(setDef.id) ?? 0) + 1);

    if (slot === 'main_hand') {
      if (itemDef.isTwoHanded) {
        twoHandEquippedBySet.add(setDef.id);
      } else {
        weaponMainCountBySet.add(setDef.id);
      }
    } else if (slot === 'off_hand') {
      weaponOffCountBySet.add(setDef.id);
    } else {
      armorJewelryCountBySet.set(setDef.id, (armorJewelryCountBySet.get(setDef.id) ?? 0) + 1);
    }

    if (setDef.archetypeTag === 'non_combat_unified') {
      const matTier = itemDef.tierIndex
        ? itemDef.tierIndex
        : itemDef.materialId
          ? (registry.materials.get(itemDef.materialId)?.tierIndex ?? itemDef.progressionBand ?? 1)
          : (itemDef.progressionBand ?? 1);
      // T1 = 1.0 -> T12 = 2.65 linear-smooth progression
      const matScale = 1 + ((Math.min(12, Math.max(1, matTier)) - 1) / 11) * 1.65;
      const rarScale = RARITY_SCALE_BY_TIER[inst.tier] ?? 1.0;
      tierScaleSumBySet.set(setDef.id, (tierScaleSumBySet.get(setDef.id) ?? 0) + matScale);
      rarityScaleSumBySet.set(setDef.id, (rarityScaleSumBySet.get(setDef.id) ?? 0) + rarScale);
    }
  }

  if (countBySet.size === 0) {
    return summary;
  }

  const toolBeltInfo = evaluateToolBeltSynergy(toolBelt, registry);
  const sortedSetIds = [...countBySet.keys()].sort();

  for (let sIdx = 0; sIdx < sortedSetIds.length; sIdx++) {
    const setId = sortedSetIds[sIdx];
    const setDef = registry.sets.get(setId);
    if (!setDef || setDef.isGenericFiller) continue;

    const equippedPieces = countBySet.get(setId) ?? 0;
    const armorJewelryPieces = armorJewelryCountBySet.get(setId) ?? 0;
    const twoHandMasteryActive = twoHandEquippedBySet.has(setId);
    const weaponPairPieces =
      (weaponMainCountBySet.has(setId) ? 1 : 0) + (weaponOffCountBySet.has(setId) ? 1 : 0);

    const isUnifiedNonCombat =
      setDef.archetypeTag === 'non_combat_unified' || Boolean(setDef.appliesToAllNonCombat);

    // For unified non-combat gear, ANY functional tool in the 25-tool Tool Belt provides Tool Belt Synergy
    let matchingToolEquipped = false;
    if (isUnifiedNonCombat) {
      matchingToolEquipped = toolBeltInfo.count > 0;
    } else if (setDef.matchingToolTypes && setDef.matchingToolTypes.length > 0 && toolBelt) {
      for (let t = 0; t < setDef.matchingToolTypes.length; t++) {
        const beltInst = toolBelt[setDef.matchingToolTypes[t]];
        if (beltInst && isInstanceFunctional(beltInst)) {
          matchingToolEquipped = true;
          break;
        }
      }
    }

    const avgMatScale =
      isUnifiedNonCombat && equippedPieces > 0
        ? (tierScaleSumBySet.get(setId) ?? equippedPieces) / equippedPieces
        : 1;
    const avgRarScale =
      isUnifiedNonCombat && equippedPieces > 0
        ? (rarityScaleSumBySet.get(setId) ?? equippedPieces) / equippedPieces
        : 1;
    const unifiedScaleMult = isUnifiedNonCombat
      ? Math.round(avgMatScale * avgRarScale * 1000) / 1000
      : 1;

    const effectivePieces =
      setDef.archetypeTag === 'class_combat_full' ? armorJewelryPieces : equippedPieces;
    const activeBonuses: EquipmentSetBonusDef[] = [];
    let nextThreshold: number | undefined;

    for (let b = 0; b < setDef.bonuses.length; b++) {
      const bonus = setDef.bonuses[b];
      let meetsCount: boolean;
      if (bonus.bonusSlotScope === 'weapon_2h') {
        meetsCount = twoHandMasteryActive && 1 >= bonus.requiredPieces;
      } else if (bonus.bonusSlotScope === 'weapon_pair') {
        meetsCount = weaponPairPieces >= bonus.requiredPieces;
      } else if (bonus.bonusSlotScope === 'armor_jewelry') {
        meetsCount = armorJewelryPieces >= bonus.requiredPieces;
      } else {
        meetsCount = equippedPieces >= bonus.requiredPieces;
      }

      const needsTool = Boolean(bonus.requiresMatchingTool || bonus.requiresToolBeltSynergy);
      const meetsTool = !needsTool || matchingToolEquipped;
      if (meetsCount && meetsTool) {
        activeBonuses.push(bonus);

        const bonusMult = isUnifiedNonCombat
          ? needsTool
            ? unifiedScaleMult * toolBeltInfo.synergyMult
            : unifiedScaleMult
          : 1;

        const mods = bonus.modifiers;
        for (let m = 0; m < mods.length; m++) {
          const mod = mods[m];
          if (mod.op !== 'add') continue;
          const scaledVal =
            bonusMult === 1 ? mod.value : Math.round(mod.value * bonusMult * 100) / 100;

          if (isUnifiedNonCombat) {
            if (applySkillModifier(summary.nonCombatSkillBonus, mod.stat, scaledVal)) {
              continue;
            }
          } else {
            const targetSkillAgg = setDef.skillCategory
              ? (summary.skillBonusByCategory[setDef.skillCategory] ??= createEmptySkillAgg())
              : summary.globalSkillBonus;
            if (applySkillModifier(targetSkillAgg, mod.stat, scaledVal)) {
              continue;
            }
          }

          switch (mod.stat) {
            case 'attack':
              summary.combatStats.attack += scaledVal;
              break;
            case 'strength':
              summary.combatStats.strength += scaledVal;
              break;
            case 'defense':
              summary.combatStats.defense += scaledVal;
              break;
            case 'armor':
              summary.combatStats.armor += scaledVal;
              break;
            case 'magicPower':
              summary.combatStats.magicPower += scaledVal;
              break;
            case 'maxHp':
              summary.combatStats.maxHp += scaledVal;
              break;
            case 'luck':
              summary.combatStats.luck += scaledVal;
              break;
            case 'critChancePct':
              summary.combatStats.critChancePct += scaledVal;
              break;
            case 'critDamageMult':
              summary.combatStats.critDamageMult += scaledVal;
              break;
            case 'cooldownReductionPct':
              summary.combatStats.cooldownReductionPct += scaledVal;
              break;
            case 'lifestealPct':
              summary.combatStats.lifestealPct += scaledVal;
              break;
            case 'blockPct':
              summary.combatStats.blockPct += scaledVal;
              break;
            case 'allDamagePct':
              summary.combatStats.allDamagePct += scaledVal;
              break;
          }
        }

        const boosts =
          bonus.subclassAbilityBoosts && bonus.subclassAbilityBoosts.length > 0
            ? bonus.subclassAbilityBoosts
            : bonus.subclassAbilityBoost
              ? [bonus.subclassAbilityBoost]
              : [];
        for (let bi = 0; bi < boosts.length; bi++) {
          const sb = boosts[bi];
          const prev = (summary.subclassAbilityBoosts[sb.subclassId] ??= {
            damageMultPct: 0,
            cooldownReductionPct: 0,
            healMultPct: 0,
          });
          prev.damageMultPct += sb.damageMultPct ?? 0;
          prev.cooldownReductionPct += sb.cooldownReductionPct ?? 0;
          prev.healMultPct += sb.healMultPct ?? 0;
        }
      } else if (
        bonus.bonusSlotScope !== 'weapon_2h' &&
        bonus.bonusSlotScope !== 'weapon_pair' &&
        (nextThreshold === undefined || bonus.requiredPieces < nextThreshold)
      ) {
        nextThreshold = bonus.requiredPieces;
      }
    }

    // v1.3.0 High-tier 2pc / 4pc mastery bonus scaling for Tier 6+ combat sets
    if (!isUnifiedNonCombat && (setDef.tierIndex ?? 0) >= 6) {
      if (effectivePieces >= 2) {
        summary.combatStats.allDamagePct += 4;
        summary.combatStats.maxHp += (setDef.tierIndex ?? 6) * 20;
      }
      if (effectivePieces >= 4) {
        summary.combatStats.allDamagePct += 6;
        summary.combatStats.critChancePct += 3;
        summary.combatStats.cooldownReductionPct += 4;
      }
    }

    summary.sets.push({
      setId,
      setDef,
      equippedPieces,
      totalPieces: isUnifiedNonCombat
        ? 10
        : setDef.archetypeTag === 'class_combat_full'
          ? 12
          : setDef.pieceItemIds.length,
      armorJewelryPieces,
      weaponPairPieces,
      twoHandMasteryActive,
      matchingToolEquipped,
      effectivePieces,
      toolBeltSynergyCount: isUnifiedNonCombat ? toolBeltInfo.count : 0,
      toolBeltSynergyTierAvg: isUnifiedNonCombat ? toolBeltInfo.avgTier : 0,
      unifiedScaleMult,
      activeBonuses,
      nextThreshold,
    });
  }

  // v1.4.1 Diminishing returns / explicit stacking rule for overlapping combat sets
  // (e.g., Celestial Tier 11 + Worldstone Tier 12 + Verdant Grove Mantle).
  // Strongest active combat set contributes 100%, 2nd overlapping set 60%, 3rd+ 35%.
  const activeCombatSets = summary.sets
    .filter(
      (s) =>
        s.activeBonuses.length > 0 &&
        s.setDef.archetypeTag !== 'non_combat_unified' &&
        !s.setDef.appliesToAllNonCombat
    )
    .sort((a, b) => (b.setDef.tierIndex ?? 0) - (a.setDef.tierIndex ?? 0) || b.equippedPieces - a.equippedPieces);
  if (activeCombatSets.length > 1) {
    const n = activeCombatSets.length;
    let totalWeight = 0;
    for (let i = 0; i < n; i++) {
      totalWeight += i === 0 ? 1.0 : i === 1 ? 0.6 : 0.35;
    }
    const avgScale = totalWeight / n;
    const scaleStat = (v: number) => Math.round(v * avgScale * 100) / 100;
    summary.combatStats.allDamagePct = scaleStat(summary.combatStats.allDamagePct);
    summary.combatStats.critChancePct = scaleStat(summary.combatStats.critChancePct);
    summary.combatStats.cooldownReductionPct = scaleStat(summary.combatStats.cooldownReductionPct);
    summary.combatStats.lifestealPct = scaleStat(summary.combatStats.lifestealPct);
    summary.combatStats.blockPct = scaleStat(summary.combatStats.blockPct);
    summary.combatStats.armor = Math.round(summary.combatStats.armor * avgScale);
    summary.combatStats.maxHp = Math.round(summary.combatStats.maxHp * avgScale);
  }

  // Soft-cap diminishing returns + hard guardrails on overlapping combat set stats
  summary.combatStats.allDamagePct = applySoftCapDiminishingReturns(
    summary.combatStats.allDamagePct,
    45,
    110,
    0.45
  );
  summary.combatStats.critChancePct = applySoftCapDiminishingReturns(
    summary.combatStats.critChancePct,
    30,
    60,
    0.45
  );
  summary.combatStats.lifestealPct = applySoftCapDiminishingReturns(
    summary.combatStats.lifestealPct,
    12,
    25,
    0.4
  );
  summary.combatStats.cooldownReductionPct = applySoftCapDiminishingReturns(
    summary.combatStats.cooldownReductionPct,
    20,
    40,
    0.45
  );
  summary.combatStats.blockPct = applySoftCapDiminishingReturns(
    summary.combatStats.blockPct,
    28,
    55,
    0.45
  );

  return summary;
}

/**
 * Pure deterministic soft-cap diminishing returns curve.
 * Values <= softCap stay untouched (exact low-level parity); excess scales asymptotically
 * by `slope` and clamps cleanly at `hardCap`. Negative values pass through unchanged.
 */
export function applySoftCapDiminishingReturns(
  raw: number,
  softCap: number,
  hardCap: number,
  slope = 0.5
): number {
  if (!Number.isFinite(raw)) return 0;
  if (raw <= softCap) return Math.round(raw * 100) / 100;
  const excess = raw - softCap;
  const headRoom = Math.max(0, hardCap - softCap);
  const damped = excess * slope;
  const asymptotic = headRoom > 0 ? (damped * headRoom) / (damped + headRoom) : 0;
  return Math.round(Math.min(hardCap, softCap + asymptotic) * 100) / 100;
}

/**
 * Helper for skills/crafting to fetch the total active set skill bonuses for a given SkillCategory.
 * Unified Non-Combat Gear applies to ALL 6 non-combat categories (126 non-combat skills) and NOT 'combat'.
 */
export function getSetSkillBonusesForCategory(
  character: CharacterState,
  category: SkillCategory | undefined,
  registry: ContentRegistry = contentRegistry
): SetSkillBonusAggregate {
  const summary = calculateActiveSetBonuses(character.equipment, registry, character.toolBelt);
  const g = summary.globalSkillBonus;
  const nc = category && category !== 'combat' ? summary.nonCombatSkillBonus : undefined;
  const c = category ? summary.skillBonusByCategory[category] : undefined;
  return {
    speedPct: g.speedPct + (nc?.speedPct ?? 0) + (c?.speedPct ?? 0),
    yieldPct: g.yieldPct + (nc?.yieldPct ?? 0) + (c?.yieldPct ?? 0),
    qsBonus: g.qsBonus + (nc?.qsBonus ?? 0) + (c?.qsBonus ?? 0),
    xpPct: g.xpPct + (nc?.xpPct ?? 0) + (c?.xpPct ?? 0),
    doubleCraftPct: g.doubleCraftPct + (nc?.doubleCraftPct ?? 0) + (c?.doubleCraftPct ?? 0),
    failReductionPct: g.failReductionPct + (nc?.failReductionPct ?? 0) + (c?.failReductionPct ?? 0),
    masteryXpPct: g.masteryXpPct + (nc?.masteryXpPct ?? 0) + (c?.masteryXpPct ?? 0),
    offlineEfficiencyPct:
      g.offlineEfficiencyPct + (nc?.offlineEfficiencyPct ?? 0) + (c?.offlineEfficiencyPct ?? 0),
  };
}

/**
 * Computes a deterministic score contribution from active set bonuses for Auto-Equip Best Gear.
 */
export function scoreLoadoutSetBonusValue(
  equipment: Partial<Record<EquipSlotId | string, ItemInstance | null>>,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  const summary = calculateActiveSetBonuses(equipment, registry, character.toolBelt);
  const cs = summary.combatStats;
  let score =
    cs.attack * 2.2 +
    cs.strength * 2.0 +
    cs.magicPower * 2.1 +
    cs.defense * 1.6 +
    cs.armor * 1.5 +
    cs.maxHp * 0.4 +
    cs.luck * 0.9 +
    cs.critChancePct * 4.5 +
    cs.critDamageMult * 40 +
    cs.cooldownReductionPct * 3.0 +
    cs.lifestealPct * 5.0 +
    cs.blockPct * 3.0 +
    cs.allDamagePct * 4.0;

  if (character.subclassId) {
    const subBoost = summary.subclassAbilityBoosts[character.subclassId];
    if (subBoost) {
      score +=
        subBoost.damageMultPct * 3.5 +
        subBoost.cooldownReductionPct * 3.0 +
        subBoost.healMultPct * 2.5;
    }
  }

  const g = summary.globalSkillBonus;
  const nc = summary.nonCombatSkillBonus;
  score +=
    (g.speedPct + nc.speedPct) * 1.2 +
    (g.yieldPct + nc.yieldPct) * 1.5 +
    (g.qsBonus + nc.qsBonus) * 20 +
    (g.xpPct + nc.xpPct) * 1.0 +
    (g.offlineEfficiencyPct + nc.offlineEfficiencyPct) * 0.8;
  for (const catAgg of Object.values(summary.skillBonusByCategory)) {
    if (!catAgg) continue;
    score += catAgg.speedPct * 1.0 + catAgg.yieldPct * 1.2 + catAgg.qsBonus * 16 + catAgg.xpPct * 0.8;
  }
  return Math.round(score * 100) / 100;
}

/**
 * Checks whether an ItemDef can be placed into a specific canonical 12-slot equipment slot
 * (handles dual ring/earring slots; tools belong strictly in the 25-tool Tool Belt).
 */
export function itemMatchesEquipSlot(itemDef: ItemDef, slot: EquipSlotId): boolean {
  if (itemDef.kind !== 'equipment' || !itemDef.equipSlot) return false;
  if (itemDef.equipSlot === slot) return true;
  if (
    (slot === 'ring_1' || slot === 'ring_2') &&
    (itemDef.equipSlot === 'ring_1' || itemDef.equipSlot === 'ring_2')
  ) {
    return true;
  }
  if (
    (slot === 'earring_1' || slot === 'earring_2') &&
    (itemDef.equipSlot === 'earring_1' || itemDef.equipSlot === 'earring_2')
  ) {
    return true;
  }
  return false;
}
