// Pure, deterministic Unified 13-Slot Equipment & Set Bonus Engine (v0.7.0).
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
  'tool',
];

export interface ActiveSetEntry {
  setId: ContentId;
  setDef: EquipmentSetDef;
  equippedPieces: number;
  totalPieces: number;
  matchingToolEquipped: boolean;
  effectivePieces: number;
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
  skillBonusByCategory: Partial<Record<SkillCategory, SetSkillBonusAggregate>>;
  subclassAbilityBoosts: Record<ContentId, SubclassAbilityBoostAggregate>;
}

function createEmptySkillAgg(): SetSkillBonusAggregate {
  return {
    speedPct: 0,
    yieldPct: 0,
    qsBonus: 0,
    xpPct: 0,
    doubleCraftPct: 0,
    failReductionPct: 0,
    masteryXpPct: 0,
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

/**
 * Pure, deterministic set bonus evaluation across all 13 equipment slots (+ optional toolBelt fallback).
 * Zero hardcoded set IDs: all breakpoints (1pc 2H, 2pc Weapon Pair, 2/4pc Armor, 2/4/6pc Jewelry,
 * 2/4/6/10/11pc Skill Category Hybrid + Matching Tool) are evaluated purely from EquipmentSetDef metadata.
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
    skillBonusByCategory: {},
    subclassAbilityBoosts: {},
  };

  if (!registry.sets) {
    return summary;
  }

  // Track equipped non-broken item counts per setId and distinct slots
  const countBySet = new Map<ContentId, number>();
  const toolPieceEquippedBySet = new Set<ContentId>();
  let equippedToolType: string | undefined;

  const toolSlotInst = equippedGear.tool;
  if (toolSlotInst && isInstanceFunctional(toolSlotInst, registry.items.get(toolSlotInst.itemId))) {
    const tools = registry.tools.all();
    for (let i = 0; i < tools.length; i++) {
      if (tools[i].itemId === toolSlotInst.itemId) {
        equippedToolType = tools[i].toolType;
        break;
      }
    }
  }

  for (let i = 0; i < CANONICAL_EQUIP_SLOTS.length; i++) {
    const slot = CANONICAL_EQUIP_SLOTS[i];
    const inst = equippedGear[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef || !itemDef.setId) continue;
    if (!isInstanceFunctional(inst, itemDef)) continue;

    // For weapon_2h sets, ensure the 2H weapon is equipped in main_hand
    const setDef = registry.sets.get(itemDef.setId);
    if (!setDef || setDef.isGenericFiller || setDef.bonuses.length === 0) continue;

    if (setDef.archetypeTag === 'weapon_2h') {
      if (slot !== 'main_hand' || !itemDef.isTwoHanded) continue;
    }
    if (slot === 'tool') {
      toolPieceEquippedBySet.add(setDef.id);
    }
    countBySet.set(setDef.id, (countBySet.get(setDef.id) ?? 0) + 1);
  }

  if (countBySet.size === 0) {
    return summary;
  }

  const sortedSetIds = [...countBySet.keys()].sort();
  for (let sIdx = 0; sIdx < sortedSetIds.length; sIdx++) {
    const setId = sortedSetIds[sIdx];
    const setDef = registry.sets.get(setId);
    if (!setDef || setDef.isGenericFiller) continue;

    const equippedPieces = countBySet.get(setId) ?? 0;

    // Determine whether a matching tool is equipped (either directly as part of the set in `tool` slot,
    // or matching setDef.matchingToolTypes in `equipment.tool` or `toolBelt`)
    let matchingToolEquipped = toolPieceEquippedBySet.has(setId);
    if (!matchingToolEquipped && setDef.matchingToolTypes && setDef.matchingToolTypes.length > 0) {
      if (equippedToolType && setDef.matchingToolTypes.includes(equippedToolType)) {
        matchingToolEquipped = true;
      } else if (toolBelt) {
        for (let t = 0; t < setDef.matchingToolTypes.length; t++) {
          const beltInst = toolBelt[setDef.matchingToolTypes[t]];
          if (beltInst && isInstanceFunctional(beltInst)) {
            matchingToolEquipped = true;
            break;
          }
        }
      }
    }

    // If a hybrid set has 10 armor+jewelry pieces and a matching tool from toolBelt (not already counted via tool slot),
    // count it toward the 11pc Hybrid Master breakpoint.
    const effectivePieces =
      setDef.archetypeTag === 'skill_category_hybrid' &&
      matchingToolEquipped &&
      !toolPieceEquippedBySet.has(setId)
        ? equippedPieces + 1
        : equippedPieces;

    const activeBonuses: EquipmentSetBonusDef[] = [];
    let nextThreshold: number | undefined;

    for (let b = 0; b < setDef.bonuses.length; b++) {
      const bonus = setDef.bonuses[b];
      const meetsCount = effectivePieces >= bonus.requiredPieces;
      const meetsTool = !bonus.requiresMatchingTool || matchingToolEquipped;
      if (meetsCount && meetsTool) {
        activeBonuses.push(bonus);

        // Apply stat modifiers
        const mods = bonus.modifiers;
        for (let m = 0; m < mods.length; m++) {
          const mod = mods[m];
          if (mod.op !== 'add') continue;

          // Route skill modifiers to the set's skillCategory (if scoped) or globalSkillBonus
          const targetSkillAgg = setDef.skillCategory
            ? (summary.skillBonusByCategory[setDef.skillCategory] ??= createEmptySkillAgg())
            : summary.globalSkillBonus;
          if (applySkillModifier(targetSkillAgg, mod.stat, mod.value)) {
            continue;
          }

          switch (mod.stat) {
            case 'attack':
              summary.combatStats.attack += mod.value;
              break;
            case 'strength':
              summary.combatStats.strength += mod.value;
              break;
            case 'defense':
              summary.combatStats.defense += mod.value;
              break;
            case 'armor':
              summary.combatStats.armor += mod.value;
              break;
            case 'magicPower':
              summary.combatStats.magicPower += mod.value;
              break;
            case 'maxHp':
              summary.combatStats.maxHp += mod.value;
              break;
            case 'luck':
              summary.combatStats.luck += mod.value;
              break;
            case 'critChancePct':
              summary.combatStats.critChancePct += mod.value;
              break;
            case 'critDamageMult':
              summary.combatStats.critDamageMult += mod.value;
              break;
            case 'cooldownReductionPct':
              summary.combatStats.cooldownReductionPct += mod.value;
              break;
            case 'lifestealPct':
              summary.combatStats.lifestealPct += mod.value;
              break;
            case 'blockPct':
              summary.combatStats.blockPct += mod.value;
              break;
            case 'allDamagePct':
              summary.combatStats.allDamagePct += mod.value;
              break;
          }
        }

        // Apply subclass ability boost if present
        if (bonus.subclassAbilityBoost) {
          const sb = bonus.subclassAbilityBoost;
          const prev = (summary.subclassAbilityBoosts[sb.subclassId] ??= {
            damageMultPct: 0,
            cooldownReductionPct: 0,
            healMultPct: 0,
          });
          prev.damageMultPct += sb.damageMultPct ?? 0;
          prev.cooldownReductionPct += sb.cooldownReductionPct ?? 0;
          prev.healMultPct += sb.healMultPct ?? 0;
        }
      } else if (nextThreshold === undefined || bonus.requiredPieces < nextThreshold) {
        nextThreshold = bonus.requiredPieces;
      }
    }

    summary.sets.push({
      setId,
      setDef,
      equippedPieces,
      totalPieces: setDef.pieceItemIds.length,
      matchingToolEquipped,
      effectivePieces,
      activeBonuses,
      nextThreshold,
    });
  }

  return summary;
}

/**
 * Helper for skills/crafting to fetch the total active set skill bonuses for a given SkillCategory.
 */
export function getSetSkillBonusesForCategory(
  character: CharacterState,
  category: SkillCategory | undefined,
  registry: ContentRegistry = contentRegistry
): SetSkillBonusAggregate {
  const summary = calculateActiveSetBonuses(character.equipment, registry, character.toolBelt);
  const g = summary.globalSkillBonus;
  const c = category ? summary.skillBonusByCategory[category] : undefined;
  return {
    speedPct: g.speedPct + (c?.speedPct ?? 0),
    yieldPct: g.yieldPct + (c?.yieldPct ?? 0),
    qsBonus: g.qsBonus + (c?.qsBonus ?? 0),
    xpPct: g.xpPct + (c?.xpPct ?? 0),
    doubleCraftPct: g.doubleCraftPct + (c?.doubleCraftPct ?? 0),
    failReductionPct: g.failReductionPct + (c?.failReductionPct ?? 0),
    masteryXpPct: g.masteryXpPct + (c?.masteryXpPct ?? 0),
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
  score += g.speedPct * 1.2 + g.yieldPct * 1.5 + g.qsBonus * 20 + g.xpPct * 1.0;
  for (const catAgg of Object.values(summary.skillBonusByCategory)) {
    if (!catAgg) continue;
    score += catAgg.speedPct * 1.0 + catAgg.yieldPct * 1.2 + catAgg.qsBonus * 16 + catAgg.xpPct * 0.8;
  }
  return Math.round(score * 100) / 100;
}

/**
 * Checks whether an ItemDef can be placed into a specific canonical equipment slot
 * (handles dual ring/earring slots and dedicated tool slot).
 */
export function itemMatchesEquipSlot(itemDef: ItemDef, slot: EquipSlotId): boolean {
  if (slot === 'tool') {
    return itemDef.kind === 'tool' || itemDef.equipSlot === 'tool';
  }
  if (itemDef.kind !== 'equipment' || !itemDef.equipSlot) return false;
  if (itemDef.equipSlot === slot) return true;
  if ((slot === 'ring_1' || slot === 'ring_2') && (itemDef.equipSlot === 'ring_1' || itemDef.equipSlot === 'ring_2')) {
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
