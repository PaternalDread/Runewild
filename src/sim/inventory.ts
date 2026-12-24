import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { SUBCLASS_SWAP_COOLDOWN_TICKS } from './subclassPassives';
import type {
  AccountState,
  BulkActionFilter,
  CharacterState,
  ContentId,
  EquipDomain,
  EquipSlotId,
  ItemDef,
  ItemInstance,
  ItemSortMode,
  ItemTierId,
  LoadoutKind,
  RacialChoiceState,
  RngStateTuple,
  SaveState,
  ShopDef,
  ShopStockEntry,
  SimEvent,
} from '../types/schema';
import {
  applySalvageRewardsOnDraft,
  computeRepairCost,
  computeSalvageOutputs,
  getItemTierIndex,
  resolveSalvageXpPreview,
  rollAffixesForItem,
} from './crafting';
import {
  RARITY_RULES,
  computeAffixRerollCost,
  computeTieredSlotExpansionCost,
  getCanonicalRarityForItem,
  getDungeonDifficultyDef,
  getFixedPriceForItem,
} from './v100Formulas';
import {
  LEGACY_CLAMPED_BANK_DEPOSIT_REASON,
  T12_AWAKENING_STAT_MULT,
  evaluateAccountRarityGate,
  evaluateConsumableWtGate,
  type AccountRarityGateResult,
} from './worldTierRules';
import { syncLegacyPassiveSlotsInPlace } from './passives';
import { appendActivityFeedEntry } from './party';
import {
  computeTalentCombatBonuses,
  reconcileTalentsOnSubclassSwapInPlace,
} from './talents';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  AUTO_EQUIP_UNLOCK_REQUIREMENTS,
  BASE_INVENTORY_SLOTS,
  MAX_INVENTORY_SLOTS,
  addItemToContainerWithCap,
  allocateInstanceId,
  canFitItemsInContainer,
  canUnlockAutoEquipAutomation,
  compactStacksInPlace,
  compareCandidateTieBreak,
  getCharacterMaxInventorySlots,
  isItemProtectedFromBulk,
  isToolTypeLockedByActiveOrPassive,
  previewBulkSalvage,
  previewBulkSell,
  routeItemWithSpillover,
  scoreEquipmentForCharacter,
  scoreToolInstance,
  type IncomingItemSpec,
} from './inventoryRules';
import { findEquippedTool, getTierRank } from './itemTiers';
import {
  MAX_SLOTTED_ABILITIES,
  computeRaceClassStatBonuses,
  getDefaultResourcesForClass,
  getDefaultSlottedAbilitiesForClass,
  getRacialRuleValue,
  getStarterKitForClass,
  isClassEarnedByProgression,
} from './raceClass';
import { spendGoldFromCarriedThenBank } from './passives';
import { nextFloatInPlace } from './rng';
import { computeTradeEconomyBonus } from './mechanics';
import {
  addItemToInventory,
  checkMilestonesForSkill,
  consumeCombinedInputs,
  countCombinedItemQty,
  hasCombinedInputs,
} from './skills';
import { createInitialCharacter } from './stateFactory';
import { recordGoldStatInPlace, recordSalvageStatInPlace } from './stats';
import { applyXpGainInPlace } from './xp';
import {
  CANONICAL_EQUIP_SLOTS,
  calculateActiveSetBonuses,
  itemMatchesEquipSlot,
  scoreLoadoutSetBonusValue,
  type ActiveSetBonusSummary,
} from './equipmentSets';

export const EQUIP_SLOTS: readonly EquipSlotId[] = CANONICAL_EQUIP_SLOTS;

export const TOOL_BELT_SLOTS = [
  'axe',
  'pickaxe',
  'hammer',
  'spit',
  'chisel',
  'rod',
  'hoe',
  'shears',
  'sickle',
  'knife',
  'snare',
  'crowbar',
  'net',
  'smoker',
  'saw',
  'mortar',
  'tongs',
  'blowpipe',
  'trowel',
  'loupe',
  'quill',
  'wrench',
  'lockpick',
  'scalpel',
  'astrolabe',
] as const;

export interface DerivedCharacterStats {
  hp: number;
  maxHp: number;
  attack: number;
  strength: number;
  defense: number;
  armor: number;
  magicPower: number;
  luck: number;
  effectiveAttackPower: number;
  effectiveDefenseRating: number;
  equippedCount: number;
  brokenEquippedSlots: EquipSlotId[];
  activeSetBonuses: ActiveSetBonusSummary;
  toolBeltSummary: Record<
    string,
    {
      itemId: ContentId;
      tier: ItemTierId;
      toolTier: number;
      speedBonusPct: number;
      qsBonus: number;
      durability: number;
      maxDurability: number;
    } | null
  >;
}

export interface EquipCheckResult {
  canEquip: boolean;
  reason?: string;
}

export function allocateInstanceSeq(account: AccountState): number {
  const next = (account.nextInstanceSeq ?? 100) + 1;
  account.nextInstanceSeq = next;
  return next;
}

export function isToolTypeLockedByActiveCycle(
  character: CharacterState,
  toolType: string
): boolean {
  if (character.activeTask.kind === 'idle' || !character.activeTask.actionSnapshot) {
    return false;
  }
  const snap = character.activeTask.actionSnapshot;
  return snap.toolType === toolType && (snap.minToolTierReq ?? 0) > 0;
}

/**
 * 7-tier item value formula:
 * ItemDef.baseValue * ItemTierDef.valueMult * materialValueMult
 */
export function computeItemUnitValue(
  itemId: ContentId,
  tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): number {
  const itemDef = registry.items.get(itemId);
  if (!itemDef) return 1;
  const tierDef = registry.itemTiers.get(tierId);
  const matDef = itemDef.materialId ? registry.materials.get(itemDef.materialId) : undefined;
  const materialValueMult = matDef
    ? matDef.awakeningScale?.valueMult ?? 1 + (matDef.tierIndex - 1) * 0.15
    : 1;
  return Math.max(
    1,
    Math.round(itemDef.baseValue * (tierDef?.valueMult ?? 1) * materialValueMult)
  );
}

export function getEffectiveShopBuyMultiplier(
  shop: ShopDef,
  character?: CharacterState
): number {
  if (!character) return shop.buyPriceMult;
  const trade = computeTradeEconomyBonus(character);
  // Floor buy multiplier safely above 0.75 * base and always > 0.5
  return Math.max(0.5, shop.buyPriceMult * (1 - trade.buyDiscountFrac));
}

export function getAppraisalSellMultiplier(
  character: CharacterState,
  shop: ShopDef,
  registry: ContentRegistry = contentRegistry
): number {
  const trade = computeTradeEconomyBonus(character);
  const diplomatPct = getRacialRuleValue(character, 'diplomat_appraisal', 'sellAppraisalPct', registry) / 100;
  const rawSell = shop.sellPriceMult * (1 + trade.sellBonusFrac + diplomatPct);
  const effectiveBuy = getEffectiveShopBuyMultiplier(shop, character);
  // Guarantee sell price stays strictly below effective buy price so buy/sell arbitrage cannot occur.
  return Math.max(0.05, Math.min(effectiveBuy - 0.05, rawSell));
}

export function computeShopBuyPrice(
  shop: ShopDef,
  entry: ShopStockEntry,
  registry: ContentRegistry = contentRegistry,
  character?: CharacterState
): number {
  const itemDef = registry.items.get(entry.itemId);
  const fixedPrice = getFixedPriceForItem(entry.itemId, itemDef);
  if (fixedPrice !== undefined) {
    return Math.max(1, Math.round(fixedPrice));
  }
  if (entry.priceOverride !== undefined) {
    if (!character) return Math.max(1, Math.round(entry.priceOverride));
    const trade = computeTradeEconomyBonus(character);
    return Math.max(1, Math.ceil(entry.priceOverride * (1 - trade.buyDiscountFrac)));
  }
  const canonicalTier = getCanonicalRarityForItem(entry.itemId, entry.tier, itemDef);
  const unitVal = computeItemUnitValue(entry.itemId, canonicalTier, registry);
  return Math.max(1, Math.ceil(unitVal * getEffectiveShopBuyMultiplier(shop, character)));
}

export function computeShopSellPrice(
  shop: ShopDef,
  inst: ItemInstance,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  const unitVal = computeItemUnitValue(inst.itemId, inst.tier, registry);
  const durRatio =
    inst.maxDurability && inst.maxDurability > 0 && inst.durability !== undefined
      ? Math.max(0.25, inst.durability / inst.maxDurability)
      : 1;
  return Math.max(
    1,
    Math.floor(unitVal * getAppraisalSellMultiplier(character, shop, registry) * durRatio)
  );
}

export function checkEquipEligibility(
  itemDef: ItemDef,
  inst: ItemInstance,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): EquipCheckResult {
  if (itemDef.kind === 'tool') {
    return { canEquip: true };
  }
  if (itemDef.kind !== 'equipment' || !itemDef.equipSlot) {
    return { canEquip: false, reason: 'Item is not equippable gear.' };
  }
  if (itemDef.allowedClassIds && itemDef.allowedClassIds.length > 0) {
    if (!itemDef.allowedClassIds.includes(character.classId)) {
      return {
        canEquip: false,
        reason: `Requires class: ${itemDef.allowedClassIds.join(' / ')}.`,
      };
    }
  }
  if (itemDef.allowedRaceIds && itemDef.allowedRaceIds.length > 0) {
    if (!itemDef.allowedRaceIds.includes(character.raceId)) {
      return {
        canEquip: false,
        reason: `Requires race: ${itemDef.allowedRaceIds.join(' / ')}.`,
      };
    }
  }
  if (itemDef.requiredSkillLevels) {
    for (const req of itemDef.requiredSkillLevels) {
      const lvl = character.skills[req.skillId]?.level ?? 1;
      if (lvl < req.level) {
        return {
          canEquip: false,
          reason: `Requires ${req.skillId} Lv ${req.level}.`,
        };
      }
    }
  }

  // Evaluate ClassDef weapon/shield rules automatically
  // v1.0.3: Armor-weight (Light/Medium/Heavy) and metal-material equip restrictions are removed across all classes & races.
  const classDef = registry.classes.get(character.classId);
  if (classDef) {
    if (
      (itemDef.weaponClass === 'shield' ||
        (itemDef.equipSlot === 'off_hand' && itemDef.tags.includes('shield'))) &&
      !classDef.allowShield
    ) {
      return { canEquip: false, reason: `${character.classId} cannot wield shields.` };
    }
    if (itemDef.weaponClass && itemDef.weaponClass !== 'shield') {
      const normalized = normalizeWeaponClass(itemDef.weaponClass);
      const allowedSet = classDef.allowedWeaponClasses;
      const matches =
        allowedSet.includes(itemDef.weaponClass) ||
        normalized.some((alias) => allowedSet.includes(alias));
      if (!matches) {
        return {
          canEquip: false,
          reason: `${character.classId} cannot wield ${itemDef.weaponClass}.`,
        };
      }
    }
  }

  return { canEquip: true };
}

export const WEAPON_CLASS_ALIASES: Record<string, string[]> = {
  sword: ['blades', 'two_handed'],
  blades: ['sword', 'daggers', 'two_handed'],
  dagger: ['daggers', 'blades'],
  daggers: ['blades'],
  bow: ['bows'],
  bows: ['bow'],
  wand: ['wands', 'focus'],
  wands: ['focus'],
  focus: ['wands', 'staves'],
  hammer: ['blunt', 'hammers', 'two_handed'],
  hammers: ['blunt', 'two_handed'],
  blunt: ['hammers', 'two_handed'],
  axe: ['axes', 'two_handed'],
  axes: ['axe', 'two_handed'],
  staff: ['staves'],
  staves: ['staff', 'focus'],
  crossbow: ['crossbows'],
  crossbows: ['crossbow'],
  polearm: ['polearms', 'two_handed'],
  polearms: ['polearm', 'spear', 'two_handed'],
  spear: ['polearms'],
  scythe: ['scythes', 'two_handed'],
  scythes: ['scythe', 'two_handed'],
  totem: ['totems'],
  totems: ['totem', 'focus'],
  instrument: ['instruments'],
  instruments: ['instrument'],
  wrench: ['wrenches'],
  wrenches: ['wrench'],
  throwing: ['daggers'],
  unarmed: ['knuckles'],
  knuckles: ['unarmed'],
};

function normalizeWeaponClass(wc: string): string[] {
  return WEAPON_CLASS_ALIASES[wc] ?? [wc];
}

export function computeCharacterDerivedStats(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): DerivedCharacterStats {
  const constitutionLv = character.skills.constitution?.level ?? 1;
  const attackLv = character.skills.attack?.level ?? 1;
  const strengthLv = character.skills.strength?.level ?? 1;
  const defenseLv = character.skills.defense?.level ?? 1;

  let bonusMaxHp = 0;
  let bonusAttack = 0;
  let bonusStrength = 0;
  let bonusDefense = 0;
  let bonusArmor = 0;
  let bonusMagic = 0;
  let bonusLuck = 0;
  let equippedCount = 0;
  const brokenEquippedSlots: EquipSlotId[] = [];

  for (const slot of EQUIP_SLOTS) {
    const inst = character.equipment[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef) continue;
    const isBroken = Boolean(
      inst.maxDurability && inst.maxDurability > 0 && (inst.durability ?? 0) <= 0
    );
    if (isBroken) {
      brokenEquippedSlots.push(slot);
    }
    equippedCount += 1;
    const durMult = isBroken ? 0.01 : 1;
    // v1.1.0: T12 Awakening (1.5x) applies strictly AFTER finalRarity clamp (transcendent + T12 only)
    const awakeningMult =
      inst.awakened === true &&
      inst.tier === 'transcendent' &&
      getItemTierIndex(itemDef, registry) >= 12
        ? T12_AWAKENING_STAT_MULT
        : 1.0;
    const statMult = (registry.itemTiers.get(inst.tier)?.statMult ?? 1) * awakeningMult * durMult;
    bonusAttack += Math.round((itemDef.baseStats.attack ?? 0) * statMult);
    bonusStrength += Math.round((itemDef.baseStats.strength ?? 0) * statMult);
    bonusDefense += Math.round((itemDef.baseStats.defense ?? 0) * statMult);
    bonusArmor += Math.round((itemDef.baseStats.armor ?? 0) * statMult);
    bonusMagic += Math.round((itemDef.baseStats.magicPower ?? 0) * statMult);
    bonusLuck += Math.round((itemDef.baseStats.luck ?? 0) * statMult);
    bonusMaxHp += Math.round((itemDef.baseStats.maxHp ?? 0) * statMult);

    if (inst.affixes && inst.affixes.length > 0 && !isBroken) {
      for (const af of inst.affixes) {
        if (!Number.isFinite(af.value)) continue;
        const val = Math.round(af.value);
        if (af.stat === 'attack') bonusAttack += val;
        else if (af.stat === 'strength') bonusStrength += val;
        else if (af.stat === 'defense') bonusDefense += val;
        else if (af.stat === 'armor') bonusArmor += val;
        else if (af.stat === 'magicPower') bonusMagic += val;
        else if (af.stat === 'luck') bonusLuck += val;
        else if (af.stat === 'maxHp') bonusMaxHp += val;
      }
    }
  }

  const rcBonus = computeRaceClassStatBonuses(character, registry);
  const activeSetBonuses = calculateActiveSetBonuses(
    character.equipment,
    registry,
    character.toolBelt
  );
  const setCs = activeSetBonuses.combatStats;
  const talBonus = computeTalentCombatBonuses(character, registry);

  const maxHp =
    100 +
    Math.max(0, constitutionLv - 1) * 5 +
    bonusMaxHp +
    rcBonus.maxHp +
    setCs.maxHp +
    talBonus.maxHp;
  const attack = attackLv + bonusAttack + rcBonus.attack + setCs.attack + talBonus.attack;
  const strength = strengthLv + bonusStrength + rcBonus.strength + setCs.strength + talBonus.strength;
  const defense = defenseLv + bonusDefense + rcBonus.defense + setCs.defense + talBonus.defense;
  const armor = bonusArmor + rcBonus.armor + setCs.armor + talBonus.armor;
  const magicPower = bonusMagic + rcBonus.magicPower + setCs.magicPower + talBonus.magicPower;
  const luck = bonusLuck + rcBonus.luck + setCs.luck + talBonus.luck;

  const toolBeltSummary: DerivedCharacterStats['toolBeltSummary'] = {};
  for (const toolType of TOOL_BELT_SLOTS) {
    const info = findEquippedTool(character, toolType, registry);
    if (info) {
      const durMult = info.isBroken ? 0.01 : 1;
      toolBeltSummary[toolType] = {
        itemId: info.instance.itemId,
        tier: info.instance.tier,
        toolTier: info.toolDef.tier,
        speedBonusPct: Math.round(info.toolDef.speedBonusPct * durMult * 100) / 100,
        qsBonus: Math.round(info.toolDef.qsBonus * durMult * 1000) / 1000,
        durability: info.instance.durability ?? info.toolDef.maxDurability,
        maxDurability: info.instance.maxDurability ?? info.toolDef.maxDurability,
      };
    } else {
      toolBeltSummary[toolType] = null;
    }
  }

  return {
    hp: Math.min(character.hp, maxHp),
    maxHp,
    attack,
    strength,
    defense,
    armor,
    magicPower,
    luck,
    effectiveAttackPower: Math.round(attack * 1.1 + strength * 1.25 + magicPower * 0.6),
    effectiveDefenseRating: Math.round(defense * 1.15 + armor * 1.0),
    equippedCount,
    brokenEquippedSlots,
    activeSetBonuses,
    toolBeltSummary,
  };
}

export function syncCharacterMaxHp(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): void {
  const stats = computeCharacterDerivedStats(character, registry);
  character.maxHp = stats.maxHp;
  if (character.hp > character.maxHp) {
    character.hp = character.maxHp;
  }
}

export function getCharacterActiveLoadoutDomain(
  character: CharacterState
): 'combat' | 'lifeskill' {
  return character.loadoutConfig?.activeDomain === 'lifeskill' ? 'lifeskill' : 'combat';
}

export function ensureCharacterLoadoutMapsInPlace(
  character: CharacterState
): {
  activeDomain: 'combat' | 'lifeskill';
  combatMap: Record<string, ItemInstance | null>;
  lifeskillMap: Record<string, ItemInstance | null>;
} {
  const activeDomain = getCharacterActiveLoadoutDomain(character);
  if (!character.combatEquipment) {
    character.combatEquipment = activeDomain === 'combat' ? { ...character.equipment } : {};
  }
  if (!character.lifeskillEquipment) {
    character.lifeskillEquipment = activeDomain === 'lifeskill' ? { ...character.equipment } : {};
  }
  if (activeDomain === 'combat') {
    character.combatEquipment = { ...character.equipment };
  } else {
    character.lifeskillEquipment = { ...character.equipment };
  }
  return {
    activeDomain,
    combatMap: character.combatEquipment,
    lifeskillMap: character.lifeskillEquipment,
  };
}

export function getEquipmentMapForDomain(
  character: CharacterState,
  domain: 'combat' | 'lifeskill'
): Record<string, ItemInstance | null> {
  const activeDomain = getCharacterActiveLoadoutDomain(character);
  if (domain === activeDomain) {
    return character.equipment;
  }
  if (domain === 'combat') {
    if (!character.combatEquipment) character.combatEquipment = {};
    return character.combatEquipment;
  }
  if (!character.lifeskillEquipment) character.lifeskillEquipment = {};
  return character.lifeskillEquipment;
}

export function syncActiveEquipmentToDomainMirrorInPlace(character: CharacterState): void {
  const activeDomain = getCharacterActiveLoadoutDomain(character);
  if (activeDomain === 'combat') {
    character.combatEquipment = { ...character.equipment };
  } else {
    character.lifeskillEquipment = { ...character.equipment };
  }
}

export function setActiveLoadoutOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  domain: 'combat' | 'lifeskill';
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, domain, registry, events } = params;
  if (isMidRunGearSwapLocked(character)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SET_ACTIVE_LOADOUT',
      reason: 'Gear swap blocked: Abyssal dungeon mid-run swap lock is active.',
    });
    return false;
  }

  const prevDomain = getCharacterActiveLoadoutDomain(character);
  if (!character.combatEquipment) {
    character.combatEquipment = prevDomain === 'combat' ? { ...character.equipment } : {};
  }
  if (!character.lifeskillEquipment) {
    character.lifeskillEquipment = prevDomain === 'lifeskill' ? { ...character.equipment } : {};
  }

  // Persist current active equipment into its domain mirror
  if (prevDomain === 'combat') {
    character.combatEquipment = { ...character.equipment };
  } else {
    character.lifeskillEquipment = { ...character.equipment };
  }

  // Swap target domain map into active character.equipment
  const targetMap = domain === 'combat' ? character.combatEquipment : character.lifeskillEquipment;
  const nextEquipment: Record<string, ItemInstance | null> = {};
  for (const slot of EQUIP_SLOTS) {
    const inst = targetMap[slot];
    if (inst) {
      nextEquipment[slot] = inst;
    }
  }
  character.equipment = nextEquipment;
  if (domain === 'combat') {
    character.combatEquipment = { ...character.equipment };
  } else {
    character.lifeskillEquipment = { ...character.equipment };
  }

  const combatSlotItemIds: Record<string, string | null> = {};
  const lifeskillSlotItemIds: Record<string, string | null> = {};
  const toolSlotItemIds: Record<string, string | null> = {};
  for (const slot of EQUIP_SLOTS) {
    combatSlotItemIds[slot] = character.combatEquipment[slot]?.itemId ?? null;
    lifeskillSlotItemIds[slot] = character.lifeskillEquipment[slot]?.itemId ?? null;
  }
  for (const t of TOOL_BELT_SLOTS) {
    toolSlotItemIds[t] = character.toolBelt[t]?.itemId ?? null;
  }
  character.loadoutConfig = {
    activeDomain: domain,
    combatSlotItemIds,
    lifeskillSlotItemIds,
    toolSlotItemIds,
    lastUpdatedTick: state.totalTicks,
  };

  syncCharacterMaxHp(character, registry);

  events.push({
    type: 'ACTIVE_LOADOUT_CHANGED',
    characterId: character.id,
    activeDomain: domain,
  });
  return true;
}

export function equipItemOnDraft(params: {
  instanceId: string;
  character: CharacterState;
  account: AccountState;
  registry: ContentRegistry;
  events: SimEvent[];
  targetSlotOverride?: EquipSlotId;
  targetDomain?: 'combat' | 'lifeskill';
}): boolean {
  const { instanceId, character, account, registry, events, targetSlotOverride, targetDomain } = params;
  if (
    character.combatState?.dungeonRun &&
    !getDungeonDifficultyDef(character.combatState.dungeonRun.difficulty).allowMidRunGearSwap
  ) {
    return false;
  }
  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = character.inventory[idx];
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef) return false;

  const eligibility = checkEquipEligibility(itemDef, inst, character, registry);
  if (!eligibility.canEquip) return false;

  const activeDomain = getCharacterActiveLoadoutDomain(character);
  const itemDomain = getItemEquipDomain(itemDef, registry);
  // Strict domain isolation: when targetDomain is explicitly specified, cross-domain equip is rejected.
  // When omitted (e.g. equipping from Carried Inventory), route to the item's matching domain tab.
  let resolvedDomain: 'combat' | 'lifeskill';
  if (targetDomain) {
    if (itemDomain !== 'universal' && itemDomain !== targetDomain) {
      return false;
    }
    resolvedDomain = targetDomain;
  } else if (itemDomain === 'lifeskill') {
    resolvedDomain = 'lifeskill';
  } else if (itemDomain === 'combat') {
    resolvedDomain = 'combat';
  } else {
    resolvedDomain = activeDomain;
  }

  ensureCharacterLoadoutMapsInPlace(character);
  const isEditingActiveDomain = resolvedDomain === activeDomain;
  const targetEquipMap = isEditingActiveDomain
    ? character.equipment
    : resolvedDomain === 'combat'
      ? character.combatEquipment!
      : character.lifeskillEquipment!;

  let slot: EquipSlotId;
  if (targetSlotOverride && itemMatchesEquipSlot(itemDef, targetSlotOverride)) {
    slot = targetSlotOverride;
  } else if (itemDef.equipSlot) {
    slot = itemDef.equipSlot;
    if (slot === 'ring_1' && targetEquipMap.ring_1 && !targetEquipMap.ring_2) {
      slot = 'ring_2';
    } else if (slot === 'ring_2' && targetEquipMap.ring_2 && !targetEquipMap.ring_1) {
      slot = 'ring_1';
    } else if (
      slot === 'earring_1' &&
      targetEquipMap.earring_1 &&
      !targetEquipMap.earring_2
    ) {
      slot = 'earring_2';
    } else if (
      slot === 'earring_2' &&
      targetEquipMap.earring_2 &&
      !targetEquipMap.earring_1
    ) {
      slot = 'earring_1';
    }
  } else {
    return false;
  }

  const maxInvSlots = getCharacterMaxInventorySlots(character);
  const prevEquipped = targetEquipMap[slot];
  const willFreeSlot = inst.quantity <= 1;

  // Handle Two-Handed weapon <-> Off-Hand mutual exclusion
  const extraToUnequip: { slot: EquipSlotId; inst: ItemInstance }[] = [];
  if (slot === 'main_hand' && itemDef.isTwoHanded && targetEquipMap.off_hand) {
    extraToUnequip.push({ slot: 'off_hand', inst: targetEquipMap.off_hand });
  } else if (slot === 'off_hand' && targetEquipMap.main_hand) {
    const mainDef = registry.items.get(targetEquipMap.main_hand.itemId);
    if (mainDef?.isTwoHanded) {
      extraToUnequip.push({ slot: 'main_hand', inst: targetEquipMap.main_hand });
    }
  }

  const returnedSpecs: IncomingItemSpec[] = [];
  const toSpec = (x: ItemInstance): IncomingItemSpec => ({
    itemId: x.itemId,
    tier: x.tier,
    quantity: 1,
    durability: x.durability,
    maxDurability: x.maxDurability,
    enchantmentIds: x.enchantmentIds,
    uniqueEffectId: x.uniqueEffectId,
    upgradeLevel: x.upgradeLevel,
    affixes: x.affixes,
    affixRerollCount: x.affixRerollCount,
    locked: x.locked,
    equipDomain: x.equipDomain,
  });
  if (prevEquipped) returnedSpecs.push(toSpec(prevEquipped));
  for (const ex of extraToUnequip) returnedSpecs.push(toSpec(ex.inst));

  // Verify inventory capacity when returning swapped-out item(s)
  const netExtraSlotsNeeded = returnedSpecs.length - (willFreeSlot ? 1 : 0);
  if (netExtraSlotsNeeded > 0) {
    const effectiveInventory = willFreeSlot
      ? character.inventory.filter((_, i) => i !== idx)
      : character.inventory;
    if (!canFitItemsInContainer(effectiveInventory, returnedSpecs, maxInvSlots, registry)) {
      events.push({
        type: 'INVENTORY_FULL_BLOCKED',
        action: 'EQUIP_ITEM',
        reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
      });
      return false;
    }
  }

  if (willFreeSlot) {
    character.inventory.splice(idx, 1);
  } else {
    inst.quantity -= 1;
  }

  for (const ex of extraToUnequip) {
    targetEquipMap[ex.slot] = null;
    events.push({
      type: 'ITEM_UNEQUIPPED',
      slot: ex.slot,
      itemId: ex.inst.itemId,
    });
  }

  for (const spec of returnedSpecs) {
    addItemToContainerWithCap({
      items: character.inventory,
      spec,
      maxSlots: maxInvSlots,
      account,
      idPrefix: 'inst',
      registry,
    });
  }

  const tierDurMult = registry.itemTiers.get(inst.tier)?.durabilityMult ?? 1;
  const maxDur =
    inst.maxDurability ??
    (itemDef.baseDurability > 0
      ? Math.max(1, Math.round(itemDef.baseDurability * tierDurMult))
      : undefined);

  const equippedInst: ItemInstance = {
    ...inst,
    equipDomain: itemDomain,
    instanceId: willFreeSlot
      ? inst.instanceId
      : allocateInstanceId(account, `inst_${inst.itemId}_${inst.tier}`, character.inventory),
    quantity: 1,
    maxDurability: maxDur,
    durability: inst.durability ?? maxDur,
  };
  targetEquipMap[slot] = equippedInst;
  if (isEditingActiveDomain) {
    syncActiveEquipmentToDomainMirrorInPlace(character);
    syncCharacterMaxHp(character, registry);
  }

  events.push({
    type: 'ITEM_EQUIPPED',
    slot,
    itemId: equippedInst.itemId,
    tier: equippedInst.tier,
  });
  return true;
}

export function unequipSlotOnDraft(params: {
  slot: string;
  isToolSlot: boolean;
  character: CharacterState;
  account: AccountState;
  registry?: ContentRegistry;
  events: SimEvent[];
  targetDomain?: 'combat' | 'lifeskill';
}): boolean {
  const { slot, isToolSlot, character, account, events, targetDomain } = params;
  const registry = params.registry ?? contentRegistry;
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  if (
    !isToolSlot &&
    character.combatState?.dungeonRun &&
    !getDungeonDifficultyDef(character.combatState.dungeonRun.difficulty).allowMidRunGearSwap
  ) {
    return false;
  }
  if (isToolSlot) {
    if (isToolTypeLockedByActiveOrPassive(character, slot)) {
      return false;
    }
    const existingTool = character.toolBelt[slot];
    if (!existingTool) return false;
    const spec: IncomingItemSpec = {
      itemId: existingTool.itemId,
      tier: existingTool.tier,
      quantity: 1,
      durability: existingTool.durability,
      maxDurability: existingTool.maxDurability,
      enchantmentIds: existingTool.enchantmentIds,
      uniqueEffectId: existingTool.uniqueEffectId,
      upgradeLevel: existingTool.upgradeLevel,
      locked: existingTool.locked,
      equipDomain: existingTool.equipDomain ?? 'lifeskill',
    };
    if (!canFitItemsInContainer(character.inventory, [spec], maxInvSlots, registry)) {
      events.push({
        type: 'INVENTORY_FULL_BLOCKED',
        action: 'UNEQUIP_SLOT',
        reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
      });
      return false;
    }
    character.toolBelt[slot] = null;
    addItemToContainerWithCap({
      items: character.inventory,
      spec,
      maxSlots: maxInvSlots,
      account,
      idPrefix: 'inst',
      registry,
    });
    events.push({
      type: 'ITEM_UNEQUIPPED',
      slot: `tool:${slot}`,
      itemId: existingTool.itemId,
    });
    return true;
  }

  ensureCharacterLoadoutMapsInPlace(character);
  const activeDomain = getCharacterActiveLoadoutDomain(character);
  const resolvedDomain = targetDomain ?? activeDomain;
  const isEditingActiveDomain = resolvedDomain === activeDomain;
  const targetEquipMap = isEditingActiveDomain
    ? character.equipment
    : resolvedDomain === 'combat'
      ? character.combatEquipment!
      : character.lifeskillEquipment!;

  const existing = targetEquipMap[slot];
  if (!existing) return false;
  const spec: IncomingItemSpec = {
    itemId: existing.itemId,
    tier: existing.tier,
    quantity: 1,
    durability: existing.durability,
    maxDurability: existing.maxDurability,
    enchantmentIds: existing.enchantmentIds,
    uniqueEffectId: existing.uniqueEffectId,
    upgradeLevel: existing.upgradeLevel,
    affixes: existing.affixes,
    affixRerollCount: existing.affixRerollCount,
    locked: existing.locked,
    equipDomain: existing.equipDomain,
  };
  if (!canFitItemsInContainer(character.inventory, [spec], maxInvSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'UNEQUIP_SLOT',
      reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }
  targetEquipMap[slot] = null;
  addItemToContainerWithCap({
    items: character.inventory,
    spec,
    maxSlots: maxInvSlots,
    account,
    idPrefix: 'inst',
    registry,
  });
  if (isEditingActiveDomain) {
    syncActiveEquipmentToDomainMirrorInPlace(character);
    syncCharacterMaxHp(character, registry);
  }
  events.push({
    type: 'ITEM_UNEQUIPPED',
    slot,
    itemId: existing.itemId,
  });
  return true;
}

export function repairEquippedItemOnDraft(params: {
  slot: EquipSlotId;
  mode: 'workshop' | 'field_kit';
  character: CharacterState;
  bankItems?: ItemInstance[];
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { slot, mode, character, bankItems, rng, registry, events } = params;
  const inst = character.equipment[slot];
  if (!inst) return false;
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef || itemDef.baseDurability <= 0) return false;

  const cost = computeRepairCost(itemDef, inst, mode);
  if (cost.needed <= 0) return false;
  if (character.carriedGold < cost.goldCost) return false;
  const matReq =
    cost.materialItemId && cost.materialQty > 0
      ? [{ itemId: cost.materialItemId, quantity: cost.materialQty }]
      : [];
  if (matReq.length > 0 && !hasCombinedInputs(character.inventory, bankItems, matReq)) {
    return false;
  }

  character.carriedGold -= cost.goldCost;
  if (matReq.length > 0) {
    consumeCombinedInputs(character.inventory, bankItems, matReq);
  }

  const maxDur = inst.maxDurability ?? itemDef.baseDurability;
  let succeeded = true;
  let restored = cost.needed;
  if (mode === 'field_kit' && cost.fieldFailChance > 0) {
    if (nextFloatInPlace(rng) < cost.fieldFailChance) {
      succeeded = false;
      restored = Math.max(1, Math.floor(cost.needed * 0.5));
    }
  }
  inst.durability = Math.min(maxDur, (inst.durability ?? 0) + restored);
  syncCharacterMaxHp(character, registry);

  events.push({
    type: 'ITEM_REPAIRED',
    slot,
    itemId: inst.itemId,
    restoredDurability: restored,
    succeeded,
  });
  return true;
}

export function salvageEquippedItemOnDraft(params: {
  slot: EquipSlotId;
  character: CharacterState;
  account: AccountState;
  state?: SaveState;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { slot, character, account, state, registry, events } = params;
  const inst = character.equipment[slot];
  if (!inst) return false;
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef) return false;

  const preview = computeSalvageOutputs(itemDef, inst.tier, registry);
  if (preview.returnedItems.length === 0) return false;

  const incomingSpecs: IncomingItemSpec[] = preview.returnedItems.map((ret) => ({
    itemId: ret.itemId,
    tier: inst.tier,
    quantity: ret.quantity,
  }));
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  if (!canFitItemsInContainer(character.inventory, incomingSpecs, maxInvSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SALVAGE_EQUIPPED_ITEM',
      reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }

  character.equipment[slot] = null;
  syncActiveEquipmentToDomainMirrorInPlace(character);
  syncCharacterMaxHp(character, registry);

  const totalReturned: { itemId: ContentId; quantity: number }[] = [];
  for (const ret of preview.returnedItems) {
    addItemToContainerWithCap({
      items: character.inventory,
      spec: { itemId: ret.itemId, tier: inst.tier, quantity: ret.quantity },
      maxSlots: maxInvSlots,
      account,
      idPrefix: 'inst',
      registry,
    });
    totalReturned.push({ itemId: ret.itemId, quantity: ret.quantity });
  }

  recordSalvageStatInPlace(account, character, 1);

  const rewards = applySalvageRewardsOnDraft({
    entries: [{ itemDef, tierId: inst.tier, quantity: 1 }],
    character,
    account,
    state,
    registry,
    events,
  });

  events.push({
    type: 'ITEM_SALVAGED',
    itemId: inst.itemId,
    tier: inst.tier,
    returnedItems: totalReturned,
    xpGained: rewards.totalXp,
  });
  return true;
}

export function mergeStacksOnList(
  items: ItemInstance[],
  registry: ContentRegistry = contentRegistry,
  account?: AccountState,
  idPrefix = 'inst'
): number {
  return compactStacksInPlace(items, registry, account, idPrefix).mergedCount;
}

export function splitItemStackOnList(params: {
  items: ItemInstance[];
  instanceId: string;
  splitQty: number;
  maxSlots?: number;
  account: AccountState;
  registry: ContentRegistry;
  events?: SimEvent[];
}): boolean {
  const { items, instanceId, splitQty, maxSlots, account, registry, events } = params;
  const idx = items.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = items[idx];
  const qty = Math.floor(splitQty);
  if (!Number.isFinite(qty) || qty < 1 || qty >= inst.quantity) return false;
  if (maxSlots !== undefined && items.length >= maxSlots) {
    events?.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SPLIT_ITEM_STACK',
      reason: `Inventory Full (${items.length}/${maxSlots})`,
    });
    return false;
  }

  const seq = allocateInstanceSeq(account);
  inst.quantity -= qty;
  items.splice(idx + 1, 0, {
    ...inst,
    instanceId: `inst_${inst.itemId}_${inst.tier}_s${seq}`,
    quantity: qty,
    acquiredSeq: seq,
  });
  return true;
}

const KIND_ORDER: Record<ItemDef['kind'], number> = {
  equipment: 0,
  tool: 1,
  consumable: 2,
  refined: 3,
  component: 4,
  raw: 5,
  blueprint: 6,
  quest: 7,
  lore: 8,
};

export function sortItemList(
  items: ItemInstance[],
  mode: ItemSortMode,
  registry: ContentRegistry = contentRegistry
): void {
  items.sort((a, b) => {
    const defA = registry.items.get(a.itemId);
    const defB = registry.items.get(b.itemId);
    let cmp = 0;

    switch (mode) {
      case 'newest': {
        cmp = (b.acquiredSeq ?? 0) - (a.acquiredSeq ?? 0);
        break;
      }
      case 'tier': {
        cmp = getTierRank(b.tier, registry) - getTierRank(a.tier, registry);
        break;
      }
      case 'value': {
        const valA = computeItemUnitValue(a.itemId, a.tier, registry) * a.quantity;
        const valB = computeItemUnitValue(b.itemId, b.tier, registry) * b.quantity;
        cmp = valB - valA;
        break;
      }
      case 'qty': {
        cmp = b.quantity - a.quantity;
        break;
      }
      case 'type': {
        const ordA = defA ? KIND_ORDER[defA.kind] ?? 99 : 99;
        const ordB = defB ? KIND_ORDER[defB.kind] ?? 99 : 99;
        cmp = ordA - ordB;
        break;
      }
      case 'name': {
        const nameA = defA ? registry.strings.t(defA.nameKey) : a.itemId;
        const nameB = defB ? registry.strings.t(defB.nameKey) : b.itemId;
        cmp = nameA.localeCompare(nameB);
        break;
      }
    }

    if (cmp !== 0) return cmp;
    const rankCmp = getTierRank(b.tier, registry) - getTierRank(a.tier, registry);
    if (rankCmp !== 0) return rankCmp;
    return a.instanceId.localeCompare(b.instanceId);
  });
}

export function consumeFoodOnDraft(params: {
  instanceId: string;
  character: CharacterState;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { instanceId, character, registry, events } = params;

  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = character.inventory[idx];
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef) return false;

  const consumeEffect = itemDef.consumeEffect;
  const cooldownGroup = consumeEffect?.cooldownGroup ?? 'food_cd';
  if (cooldownGroup === 'food_cd' && (character.foodCooldownTicks ?? 0) > 0) return false;
  if ((character.consumableCooldowns?.[cooldownGroup] ?? 0) > 0) return false;

  const hasTimedBuff =
    Boolean(consumeEffect?.modifiers && consumeEffect.modifiers.length > 0) &&
    (consumeEffect?.durationTicks ?? 0) > 0;

  const isIronboundRepair =
    getRacialRuleValue(character, 'repair_self', 'metalRepairConsume', registry) > 0;
  let baseHeal = consumeEffect?.healHp ?? 0;

  if (isIronboundRepair && !hasTimedBuff) {
    // Ironbound Repair Self: consume metal bars or stone blocks instead of food
    const mat = itemDef.materialId ? registry.materials.get(itemDef.materialId) : undefined;
    const isMetalOrStoneBar =
      (mat?.ladder === 'metal' || mat?.ladder === 'stone') &&
      (itemDef.kind === 'refined' || itemDef.kind === 'raw');
    if (isMetalOrStoneBar) {
      baseHeal = 24 + (mat?.tierIndex ?? 1) * 8;
    } else {
      return false;
    }
  } else {
    if (itemDef.kind !== 'consumable' || (baseHeal <= 0 && !hasTimedBuff)) {
      return false;
    }
    if (baseHeal > 0) {
      // Lumen Second Breakfast: +25% food healing
      const foodBonusPct = getRacialRuleValue(
        character,
        'second_breakfast',
        'foodHealBonusPct',
        registry
      );
      if (foodBonusPct > 0) {
        baseHeal = Math.round(baseHeal * (1 + foodBonusPct / 100));
      }
    }
  }

  syncCharacterMaxHp(character, registry);
  // Pure healing food cannot be wasted at full HP, whereas timed buff potions/flasks/buff-foods CAN be used at full HP.
  if (!hasTimedBuff && character.hp >= character.maxHp) {
    return false;
  }

  const prevHp = character.hp;
  if (baseHeal > 0 && character.hp < character.maxHp) {
    character.hp = Math.min(character.maxHp, character.hp + baseHeal);
  }
  const healedHp = character.hp - prevHp;
  const cooldownTicks = Math.max(10, consumeEffect?.cooldownTicks ?? 20);
  if (cooldownGroup === 'food_cd') {
    character.foodCooldownTicks = cooldownTicks;
  }
  if (!character.consumableCooldowns) character.consumableCooldowns = {};
  character.consumableCooldowns[cooldownGroup] = cooldownTicks;

  if (hasTimedBuff && consumeEffect?.modifiers && consumeEffect.durationTicks) {
    const category = consumeEffect.category ?? 'combat_elixir';
    if (!character.activeConsumables) character.activeConsumables = [];
    const existingIdx = character.activeConsumables.findIndex((b) => b.category === category);
    const nextBuff = {
      itemId: inst.itemId,
      category,
      cooldownGroup,
      remainingTicks: consumeEffect.durationTicks,
      totalTicks: consumeEffect.durationTicks,
      modifiers: consumeEffect.modifiers.map((m) => ({ ...m })),
    };
    if (existingIdx >= 0) {
      // Same category refreshes duration & replaces active buff in that category
      character.activeConsumables[existingIdx] = nextBuff;
    } else {
      // Distinct categories stack cleanly
      character.activeConsumables.push(nextBuff);
    }
    events.push({
      type: 'CONSUMABLE_BUFF_APPLIED',
      characterId: character.id,
      itemId: inst.itemId,
      category,
      durationTicks: consumeEffect.durationTicks,
    });
  }

  if (inst.quantity <= 1) {
    character.inventory.splice(idx, 1);
  } else {
    inst.quantity -= 1;
  }

  events.push({
    type: 'FOOD_CONSUMED',
    itemId: inst.itemId,
    healedHp,
    cooldownTicks,
  });
  return true;
}

export function getBankExpandCost(currentMaxSlots: number, packSize = 10): number {
  return computeTieredSlotExpansionCost(currentMaxSlots, packSize, BASE_INVENTORY_SLOTS);
}

export function getInventoryExpandCost(currentMaxSlots: number, packSize = 10): number {
  const safeCurrent = Math.max(BASE_INVENTORY_SLOTS, Math.min(MAX_INVENTORY_SLOTS, Math.floor(currentMaxSlots || BASE_INVENTORY_SLOTS)));
  const remaining = Math.max(0, MAX_INVENTORY_SLOTS - safeCurrent);
  const effectivePack = Math.min(remaining, Math.max(5, Math.min(50, Math.floor(packSize || 10))));
  if (effectivePack <= 0) return 0;
  return computeTieredSlotExpansionCost(safeCurrent, effectivePack, BASE_INVENTORY_SLOTS);
}

export function expandCarriedInventoryOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  packSize: number;
  events: SimEvent[];
}): boolean {
  const { state, character, packSize, events } = params;
  const currentMax = getCharacterMaxInventorySlots(character);
  if (currentMax >= MAX_INVENTORY_SLOTS) return false;

  const requested = Math.max(5, Math.min(50, Math.floor(packSize || 10)));
  const addSlots = Math.min(requested, MAX_INVENTORY_SLOTS - currentMax);
  if (addSlots <= 0) return false;

  const cost = getInventoryExpandCost(currentMax, addSlots);
  const totalAvailableGold = character.carriedGold + (state.account.currencies.gold ?? 0);
  if (totalAvailableGold < cost) return false;

  if (character.carriedGold >= cost) {
    character.carriedGold -= cost;
  } else {
    const rem = cost - character.carriedGold;
    character.carriedGold = 0;
    state.account.currencies.gold = Math.max(0, (state.account.currencies.gold ?? 0) - rem);
  }
  recordGoldStatInPlace(state.account, character, -cost);

  character.maxInventorySlots = currentMax + addSlots;
  character.inventoryUpgradesPurchased = (character.inventoryUpgradesPurchased ?? 0) + 1;

  events.push({
    type: 'INVENTORY_SLOTS_EXPANDED',
    characterId: character.id,
    newMaxSlots: character.maxInventorySlots,
    goldSpent: cost,
  });
  return true;
}

export function depositToBankOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  quantity?: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, registry, events } = params;
  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = character.inventory[idx];
  // v1.1.0 Part 2: legacyClamped items cannot be deposited into Shared Bank (withdrawal to Carried Bag is allowed).
  if (inst.legacyClamped) {
    events.push({
      type: 'BANK_DEPOSIT_BLOCKED',
      action: 'DEPOSIT_TO_BANK',
      instanceId: inst.instanceId,
      itemId: inst.itemId,
      reason: LEGACY_CLAMPED_BANK_DEPOSIT_REASON,
      code: 'legacy_clamped',
    });
    return false;
  }

  const moveQty = Math.max(1, Math.min(inst.quantity, Math.floor(params.quantity ?? inst.quantity)));

  const spec: IncomingItemSpec = {
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: moveQty,
    durability: inst.durability,
    maxDurability: inst.maxDurability,
    enchantmentIds: inst.enchantmentIds,
    uniqueEffectId: inst.uniqueEffectId,
    upgradeLevel: inst.upgradeLevel,
    affixes: inst.affixes,
    affixRerollCount: inst.affixRerollCount,
    awakened: inst.awakened,
    sockets: inst.sockets,
    quarantinedSockets: inst.quarantinedSockets,
    legacyClamped: inst.legacyClamped,
    locked: inst.locked,
    isHeirloom: inst.isHeirloom,
    equipDomain: inst.equipDomain,
  };

  if (!canFitItemsInContainer(state.sharedBank.items, [spec], state.sharedBank.maxSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'DEPOSIT_TO_BANK',
      reason: `Shared Bank Full (${state.sharedBank.items.length}/${state.sharedBank.maxSlots})`,
    });
    return false;
  }

  addItemToContainerWithCap({
    items: state.sharedBank.items,
    spec,
    maxSlots: state.sharedBank.maxSlots,
    account: state.account,
    idPrefix: 'bank',
    registry,
  });

  if (inst.quantity <= moveQty) {
    character.inventory.splice(idx, 1);
  } else {
    inst.quantity -= moveQty;
  }

  events.push({
    type: 'BANK_TRANSFERRED',
    direction: 'deposit',
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: moveQty,
  });
  return true;
}

export function withdrawFromBankOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  quantity?: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, registry, events } = params;
  const idx = state.sharedBank.items.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = state.sharedBank.items[idx];
  const moveQty = Math.max(1, Math.min(inst.quantity, Math.floor(params.quantity ?? inst.quantity)));

  const spec: IncomingItemSpec = {
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: moveQty,
    durability: inst.durability,
    maxDurability: inst.maxDurability,
    enchantmentIds: inst.enchantmentIds,
    uniqueEffectId: inst.uniqueEffectId,
    upgradeLevel: inst.upgradeLevel,
    affixes: inst.affixes,
    affixRerollCount: inst.affixRerollCount,
    awakened: inst.awakened,
    sockets: inst.sockets,
    quarantinedSockets: inst.quarantinedSockets,
    legacyClamped: inst.legacyClamped,
    locked: inst.locked,
    isHeirloom: inst.isHeirloom,
    equipDomain: inst.equipDomain,
  };

  const maxInvSlots = getCharacterMaxInventorySlots(character);
  if (!canFitItemsInContainer(character.inventory, [spec], maxInvSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'WITHDRAW_FROM_BANK',
      reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }

  addItemToContainerWithCap({
    items: character.inventory,
    spec,
    maxSlots: maxInvSlots,
    account: state.account,
    idPrefix: 'inst',
    registry,
  });

  if (inst.quantity <= moveQty) {
    state.sharedBank.items.splice(idx, 1);
  } else {
    inst.quantity -= moveQty;
  }

  events.push({
    type: 'BANK_TRANSFERRED',
    direction: 'withdraw',
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: moveQty,
  });
  return true;
}

export function expandBankSlotsOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  packSize: number;
  events: SimEvent[];
}): boolean {
  const { state, character, packSize, events } = params;
  const size = Math.max(5, Math.min(50, Math.floor(packSize || 10)));
  const cost = getBankExpandCost(state.sharedBank.maxSlots, size);
  const totalAvailableGold = character.carriedGold + (state.account.currencies.gold ?? 0);
  if (totalAvailableGold < cost) return false;

  if (character.carriedGold >= cost) {
    character.carriedGold -= cost;
  } else {
    const rem = cost - character.carriedGold;
    character.carriedGold = 0;
    state.account.currencies.gold = Math.max(0, (state.account.currencies.gold ?? 0) - rem);
  }
  recordGoldStatInPlace(state.account, character, -cost);

  state.sharedBank.maxSlots += size;
  state.account.bankUpgradesPurchased = (state.account.bankUpgradesPurchased ?? 0) + 1;
  events.push({
    type: 'BANK_SLOTS_EXPANDED',
    newMaxSlots: state.sharedBank.maxSlots,
    goldSpent: cost,
  });
  return true;
}

export function moveGoldBankOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  direction: 'deposit' | 'withdraw';
  amount: number;
  events: SimEvent[];
}): boolean {
  const { state, character, direction, events } = params;
  const amt = Math.floor(params.amount);
  if (!Number.isFinite(amt) || amt <= 0) return false;

  if (direction === 'deposit') {
    const move = Math.min(character.carriedGold, amt);
    if (move <= 0) return false;
    character.carriedGold -= move;
    state.account.currencies.gold = (state.account.currencies.gold ?? 0) + move;
    events.push({ type: 'BANK_GOLD_MOVED', direction: 'deposit', amount: move });
    return true;
  }

  const vaultGold = state.account.currencies.gold ?? 0;
  const move = Math.min(vaultGold, amt);
  if (move <= 0) return false;
  state.account.currencies.gold = vaultGold - move;
  character.carriedGold += move;
  events.push({ type: 'BANK_GOLD_MOVED', direction: 'withdraw', amount: move });
  return true;
}

export function shopBuyOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  shopId: ContentId;
  itemId: ContentId;
  tier?: ItemTierId;
  quantity: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, shopId, itemId, quantity, registry, events } = params;
  const shop = registry.shops.get(shopId);
  if (!shop) return false;

  const qty = Math.floor(quantity);
  if (!Number.isFinite(qty) || qty < 1) return false;

  const stockEntry = shop.baseStock.find(
    (e) => e.itemId === itemId && (!params.tier || e.tier === params.tier)
  );
  if (!stockEntry) return false;

  // v1.0.0: Enforce vendor gating (minFactionRep, requiredQuestId, tokenCost)
  const ignoreReqs = Boolean(state.settings.devCheats?.ignoreRequirements);
  if (!ignoreReqs) {
    if (stockEntry.minFactionRep !== undefined && shop.factionId) {
      const rep = character.factionReputation[shop.factionId] ?? 0;
      if (rep < stockEntry.minFactionRep) return false;
    }
    if (stockEntry.requiredQuestId) {
      if (!character.completedQuestIds.includes(stockEntry.requiredQuestId)) return false;
    }
    if (stockEntry.tokenCost && stockEntry.tokenCost > 0) {
      const tokenFaction = shop.factionId;
      if (!tokenFaction) return false;
      const haveTokens = character.factionTokens[tokenFaction] ?? 0;
      if (haveTokens < stockEntry.tokenCost * qty) return false;
    }
  }

  const itemDef = registry.items.get(stockEntry.itemId);
  const canonicalTier = getCanonicalRarityForItem(stockEntry.itemId, stockEntry.tier, itemDef);

  // Standard Outfitters (gold-only) NEVER sell Uncommon+ unless unique fixed-rarity item
  if (
    shop.shopKind === 'outfitter' &&
    canonicalTier !== 'common' &&
    !itemDef?.fixedRarity
  ) {
    return false;
  }

  // v1.1.0: Account-wide WT gates on shops:
  // - Consumables use Utility/Scroll WT gating (Combat/Lifeskill/Salvage exempt).
  // - Non-consumables use WT5 (Artifact) & WT8 (Transcendent) rarity gating.
  if (!ignoreReqs) {
    if (itemDef?.kind === 'consumable') {
      const consGate = evaluateConsumableWtGate(state.account, itemDef, 'shop');
      if (!consGate.allowed) {
        return false;
      }
    } else {
      const wtGate = evaluateAccountRarityGate(state.account, canonicalTier, 'shop', itemDef?.kind);
      if (!wtGate.allowed) {
        return false;
      }
    }
  }

  const unitPrice = computeShopBuyPrice(shop, stockEntry, registry, character);
  const totalCost = unitPrice * qty;
  if (character.carriedGold < totalCost) return false;

  const buySpec: IncomingItemSpec = {
    itemId: stockEntry.itemId,
    tier: canonicalTier,
    quantity: qty,
  };
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  if (!canFitItemsInContainer(character.inventory, [buySpec], maxInvSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SHOP_BUY',
      reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }

  character.carriedGold -= totalCost;
  if (!ignoreReqs && stockEntry.tokenCost && stockEntry.tokenCost > 0) {
    const tokenFaction = shop.factionId;
    if (tokenFaction) {
      character.factionTokens[tokenFaction] = Math.max(
        0,
        (character.factionTokens[tokenFaction] ?? 0) - stockEntry.tokenCost * qty
      );
    }
  }
  recordGoldStatInPlace(state.account, character, -totalCost);
  addItemToContainerWithCap({
    items: character.inventory,
    spec: buySpec,
    maxSlots: maxInvSlots,
    account: state.account,
    idPrefix: 'inst',
    registry,
  });

  events.push({
    type: 'SHOP_TRADED',
    mode: 'buy',
    shopId,
    itemId: stockEntry.itemId,
    tier: canonicalTier,
    quantity: qty,
    totalGold: totalCost,
  });
  return true;
}

export function shopSellOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  shopId: ContentId;
  instanceId: string;
  quantity: number;
  fromBank: boolean;
  source?: 'inventory' | 'bank' | 'overflow';
  sendProceedsToBank?: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const {
    state,
    character,
    shopId,
    instanceId,
    quantity,
    fromBank,
    source,
    sendProceedsToBank,
    registry,
    events,
  } = params;
  const shop = registry.shops.get(shopId);
  if (!shop) return false;

  const resolvedSource = source ?? (fromBank ? 'bank' : 'inventory');
  const sourceList =
    resolvedSource === 'bank'
      ? state.sharedBank.items
      : resolvedSource === 'overflow'
        ? state.overflowStash
        : character.inventory;
  const idx = sourceList.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = sourceList[idx];
  const itemDef = registry.items.get(inst.itemId);
  if (isItemProtectedFromBulk(inst, itemDef)) return false;

  const sellQty = Math.max(1, Math.min(inst.quantity, Math.floor(quantity || 1)));
  const unitPrice = computeShopSellPrice(shop, inst, character, registry);
  const totalGold = unitPrice * sellQty;

  if (inst.quantity <= sellQty) {
    sourceList.splice(idx, 1);
  } else {
    inst.quantity -= sellQty;
  }
  if (resolvedSource === 'overflow' && state.overflowStash.length === 0) {
    state.account.needsOverflowResolutionModal = false;
  }

  if (sendProceedsToBank || resolvedSource === 'bank') {
    state.account.currencies.gold = (state.account.currencies.gold ?? 0) + totalGold;
  } else {
    character.carriedGold += totalGold;
  }
  recordGoldStatInPlace(state.account, character, totalGold);

  events.push({
    type: 'SHOP_TRADED',
    mode: 'sell',
    shopId,
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: sellQty,
    totalGold,
  });
  return true;
}

export function completeFirstRunCreationOnDraft(params: {
  state: SaveState;
  name: string;
  raceId: ContentId;
  classId: ContentId;
  racialChoice?: RacialChoiceState;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, raceId, classId, racialChoice, registry, events } = params;
  const trimmed = params.name.trim().slice(0, 24);
  if (!trimmed) return false;
  if (!registry.races.get(raceId)) return false;
  if (!state.account.unlockedClassIds.includes(classId)) return false;

  const targetId = state.characters[state.activeCharacterId]
    ? state.activeCharacterId
    : 'char_primary';

  const freshChar = createInitialCharacter({
    id: targetId,
    name: trimmed,
    raceId,
    classId,
    racialChoice,
  });
  freshChar.resources = getDefaultResourcesForClass(classId, registry);
  freshChar.slottedAbilityIds = getDefaultSlottedAbilitiesForClass(classId, registry);
  syncCharacterMaxHp(freshChar, registry);
  freshChar.hp = freshChar.maxHp;

  for (const starter of getStarterKitForClass(classId)) {
    addItemToInventory(
      freshChar.inventory,
      starter.itemId,
      starter.quantity,
      registry,
      () => `inst_${starter.itemId}_common_${allocateInstanceSeq(state.account)}`
    );
  }

  state.characters[targetId] = freshChar;
  state.activeCharacterId = targetId;
  state.account.hasCompletedFirstRunCreation = true;
  // Leave onboardingCompleted false so the Guided Onboarding Tour auto-launches for new players

  events.push({
    type: 'FIRST_RUN_COMPLETED',
    characterId: targetId,
    name: trimmed,
    raceId,
    classId,
  });
  return true;
}

export function createCharacterOnDraft(params: {
  state: SaveState;
  name: string;
  raceId: ContentId;
  classId: ContentId;
  racialChoice?: RacialChoiceState;
  registry?: ContentRegistry;
  grantStarterKit?: boolean;
  events: SimEvent[];
}): boolean {
  const { state, raceId, classId, racialChoice, events } = params;
  const registry = params.registry ?? contentRegistry;
  const trimmed = params.name.trim().slice(0, 24);
  if (!trimmed) return false;
  if (!registry.races.get(raceId)) return false;
  if (!state.account.unlockedClassIds.includes(classId)) return false;

  const seq = allocateInstanceSeq(state.account);
  const charId = `char_${seq}`;
  const created = createInitialCharacter({
    id: charId,
    name: trimmed,
    raceId,
    classId,
    racialChoice,
  });
  created.resources = getDefaultResourcesForClass(classId, registry);
  created.slottedAbilityIds = getDefaultSlottedAbilitiesForClass(classId, registry);
  syncCharacterMaxHp(created, registry);
  created.hp = created.maxHp;
  syncLegacyPassiveSlotsInPlace(created, state.account);
  const starterKitRank = state.account.legacyUpgrades?.leg_starter_kit ?? 0;
  if (starterKitRank > 0) {
    created.carriedGold += starterKitRank * 150;
  }

  if (params.grantStarterKit) {
    for (const starter of getStarterKitForClass(classId)) {
      addItemToInventory(
        created.inventory,
        starter.itemId,
        starter.quantity,
        registry,
        () => `inst_${starter.itemId}_common_${allocateInstanceSeq(state.account)}`
      );
    }
  }

  state.characters[charId] = created;
  state.activeCharacterId = charId;
  state.account.hasCompletedFirstRunCreation = true;

  events.push({
    type: 'CHARACTER_CREATED',
    characterId: charId,
    name: trimmed,
    raceId,
    classId,
  });
  return true;
}

export function switchCharacterOnDraft(params: {
  state: SaveState;
  characterId: string;
  events: SimEvent[];
}): boolean {
  const { state, characterId, events } = params;
  if (!state.characters[characterId] || state.activeCharacterId === characterId) {
    return false;
  }
  state.activeCharacterId = characterId;
  events.push({
    type: 'CHARACTER_SWITCHED',
    characterId,
  });
  return true;
}

export function deleteCharacterOnDraft(params: {
  state: SaveState;
  characterId: string;
  events: SimEvent[];
}): boolean {
  const { state, characterId, events } = params;
  const allIds = Object.keys(state.characters).sort();
  if (allIds.length <= 1) {
    return false;
  }
  const target = state.characters[characterId];
  if (!target) {
    return false;
  }

  // Cleanly stop active task, action queue, passives, and combat state before removal
  target.activeTask = {
    kind: 'idle',
    progressTicks: 0,
    durationTicks: 0,
    cyclesCompleted: 0,
  };
  target.actionQueue = [];
  target.combatState = undefined;
  delete state.characters[characterId];

  const remainingIds = Object.keys(state.characters).sort();
  if (state.activeCharacterId === characterId) {
    state.activeCharacterId = remainingIds[0] ?? '';
  }

  events.push({
    type: 'CHARACTER_DELETED',
    characterId,
    nextActiveCharacterId: state.activeCharacterId,
  });
  return true;
}

export const RESPEC_CLASS_GOLD_COST = 0;
export const CLASS_CHANGE_RUNE_ITEM_ID: ContentId = 'item_class_change_rune';

export function countClassChangeRunes(
  character: CharacterState,
  state: SaveState
): number {
  return countCombinedItemQty(
    character.inventory,
    state.sharedBank.items,
    CLASS_CHANGE_RUNE_ITEM_ID
  );
}

export function respecClassOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  toClassId: ContentId;
  subclassId?: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, toClassId, subclassId, registry, events } = params;
  const fromClassId = character.classId;
  if (!toClassId || toClassId === fromClassId) return false;
  if (!state.account.unlockedClassIds.includes(toClassId)) return false;

  const targetClassDef = registry.classes.get(toClassId);
  if (!targetClassDef) return false;

  // Cannot respec while actively in combat/dungeon
  if (
    character.activeTask.kind === 'combat' ||
    character.activeTask.kind === 'dungeon'
  ) {
    return false;
  }

  // Require and consume 1 Class Change Rune (carried inventory first, then Shared Bank)
  const consumed = consumeCombinedInputs(
    character.inventory,
    state.sharedBank.items,
    [{ itemId: CLASS_CHANGE_RUNE_ITEM_ID, quantity: 1 }]
  );
  if (!consumed) return false;

  // Preserve old class progress & initialize/restore target class progress
  if (!character.classLevels[fromClassId]) {
    character.classLevels[fromClassId] = { level: 1, xp: 0 };
  }
  if (!character.classLevels[toClassId]) {
    character.classLevels[toClassId] = { level: 1, xp: 0 };
  }

  character.classId = toClassId;
  const targetLv = character.classLevels[toClassId].level;
  const requestedSub = subclassId
    ? targetClassDef.subclasses.find((s) => s.id === subclassId && targetLv >= s.unlockClassLevel)
    : undefined;
  character.subclassId =
    requestedSub?.id ??
    (targetLv >= (targetClassDef.subclasses[0]?.unlockClassLevel ?? 20)
      ? targetClassDef.subclasses[0]?.id
      : undefined);

  character.resources = getDefaultResourcesForClass(toClassId, registry);
  character.slottedAbilityIds = getDefaultSlottedAbilitiesForClass(toClassId, registry);
  if (character.subclassId) {
    const subDef = targetClassDef.subclasses.find((s) => s.id === character.subclassId);
    const subAb = subDef?.abilityIds[0];
    if (subAb && !character.slottedAbilityIds.includes(subAb)) {
      const emptyIdx = character.slottedAbilityIds.findIndex((x) => !x);
      character.slottedAbilityIds[emptyIdx >= 0 ? emptyIdx : MAX_SLOTTED_ABILITIES - 1] = subAb;
    }
  }

  // Safely unequip any gear that violates the new class armor/weapon/shield locks
  const unequippedSlots: string[] = [];
  for (const slot of EQUIP_SLOTS) {
    const inst = character.equipment[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef) continue;
    const check = checkEquipEligibility(itemDef, inst, character, registry);
    if (!check.canEquip) {
      character.equipment[slot] = null;
      routeItemWithSpillover({
        state,
        character,
        spec: {
          itemId: inst.itemId,
          tier: inst.tier,
          quantity: 1,
          durability: inst.durability,
          maxDurability: inst.maxDurability,
          enchantmentIds: inst.enchantmentIds,
          uniqueEffectId: inst.uniqueEffectId,
          upgradeLevel: inst.upgradeLevel,
          locked: inst.locked,
        },
        source: 'unequip',
        registry,
        events,
      });
      unequippedSlots.push(slot);
      events.push({
        type: 'ITEM_UNEQUIPPED',
        slot,
        itemId: inst.itemId,
      });
    }
  }

  syncCharacterMaxHp(character, registry);

  events.push({
    type: 'CLASS_RESPECCED',
    characterId: character.id,
    fromClassId,
    toClassId,
    goldCost: 0,
    runeConsumed: true,
    unequippedSlots,
  });
  return true;
}

export function changeSubclassWithRuneOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  subclassId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  // v0.7.0: Swapping between already-unlocked subclasses (Class Lv 20 / Lv 40) is ALWAYS FREE
  // v1.3.0: Applies a deterministic 30s swap cooldown (bypassable in Dev Sandbox).
  const { state, character, subclassId, registry, events } = params;
  const ignoreCd = Boolean(state.settings.devCheats?.ignoreRequirements);
  if (
    !ignoreCd &&
    character.subclassId &&
    character.subclassId !== subclassId &&
    (character.subclassSwapCooldownUntilTick ?? 0) > state.totalTicks
  ) {
    return false;
  }
  const ok = selectSubclassOnDraft({
    character,
    subclassId,
    registry,
    events,
  });
  if (ok && !ignoreCd) {
    character.subclassSwapCooldownUntilTick = state.totalTicks + SUBCLASS_SWAP_COOLDOWN_TICKS;
  }
  return ok;
}

export function unlockClassOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  classId: ContentId;
  useGold?: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, classId, registry, events } = params;
  const classDef = registry.classes.get(classId);
  if (!classDef) return false;
  if (state.account.unlockedClassIds.includes(classId)) return false;

  const earned =
    isClassEarnedByProgression(classDef, character, state.world) ||
    Boolean(state.settings.devCheats?.ignoreRequirements);
  if (earned) {
    state.account.unlockedClassIds.push(classId);
    events.push({
      type: 'CLASS_UNLOCKED',
      characterId: character.id,
      classId,
      viaGold: false,
      goldSpent: 0,
    });
    return true;
  }

  return false;
}

export function selectSubclassOnDraft(params: {
  character: CharacterState;
  subclassId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { character, subclassId, registry, events } = params;
  const classDef = registry.classes.get(character.classId);
  if (!classDef) return false;
  const sub = classDef.subclasses.find((s) => s.id === subclassId);
  if (!sub) return false;

  const classLv = character.classLevels[character.classId]?.level ?? 1;
  if (classLv < sub.unlockClassLevel) return false;

  character.subclassId = sub.id;

  // Strip abilities from the other subclass and slot the new subclass ability if slot 3 is free/stale
  const otherSubAbilityIds = new Set(
    classDef.subclasses
      .filter((s) => s.id !== sub.id)
      .flatMap((s) => s.abilityIds)
  );
  for (let i = 0; i < MAX_SLOTTED_ABILITIES; i++) {
    const cur = character.slottedAbilityIds[i];
    if (cur && otherSubAbilityIds.has(cur)) {
      character.slottedAbilityIds[i] = sub.abilityIds[0] ?? null;
    }
  }
  const primarySubAb = sub.abilityIds[0];
  if (primarySubAb && !character.slottedAbilityIds.includes(primarySubAb)) {
    const emptyIdx = character.slottedAbilityIds.findIndex((x) => !x);
    if (emptyIdx >= 0) {
      character.slottedAbilityIds[emptyIdx] = primarySubAb;
    } else {
      character.slottedAbilityIds[MAX_SLOTTED_ABILITIES - 1] = primarySubAb;
    }
  }

  // v1.1.0 Part 4: Free subclass swap preserves spent talent points (compatible stay; incompatible preserved in generic pool)
  reconcileTalentsOnSubclassSwapInPlace({ character, registry, events });

  syncCharacterMaxHp(character, registry);

  events.push({
    type: 'SUBCLASS_SELECTED',
    characterId: character.id,
    classId: character.classId,
    subclassId: sub.id,
  });
  return true;
}

export function toggleItemLockOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  source: 'inventory' | 'bank';
}): boolean {
  const list = params.source === 'bank' ? params.state.sharedBank.items : params.character.inventory;
  const inst = list.find((i) => i.instanceId === params.instanceId);
  if (!inst) return false;
  inst.locked = !inst.locked;
  return true;
}

export function discardItemOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  source: 'inventory' | 'bank' | 'overflow';
  quantity?: number;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, source, events } = params;
  const list =
    source === 'bank'
      ? state.sharedBank.items
      : source === 'overflow'
        ? state.overflowStash
        : character.inventory;
  const idx = list.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = list[idx];
  if (inst.locked) return false;
  const qty = Math.max(1, Math.min(inst.quantity, Math.floor(params.quantity ?? inst.quantity)));

  if (inst.quantity <= qty) {
    list.splice(idx, 1);
  } else {
    inst.quantity -= qty;
  }

  events.push({
    type: 'ITEM_DISCARDED',
    source,
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: qty,
  });
  return true;
}

export function claimOverflowItemOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  destination: 'inventory' | 'bank';
  quantity?: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, destination, registry, events } = params;
  const idx = state.overflowStash.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = state.overflowStash[idx];
  if (destination === 'bank' && inst.legacyClamped) {
    events.push({
      type: 'BANK_DEPOSIT_BLOCKED',
      action: 'CLAIM_OVERFLOW_ITEM',
      instanceId: inst.instanceId,
      itemId: inst.itemId,
      reason: LEGACY_CLAMPED_BANK_DEPOSIT_REASON,
      code: 'legacy_clamped',
    });
    return false;
  }
  const claimQty =
    params.quantity !== undefined && params.quantity > 0
      ? Math.min(inst.quantity, Math.floor(params.quantity))
      : inst.quantity;
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  const targetList = destination === 'bank' ? state.sharedBank.items : character.inventory;
  const maxSlots = destination === 'bank' ? state.sharedBank.maxSlots : maxInvSlots;
  const idPrefix = destination === 'bank' ? 'bank' : 'inst';

  const res = addItemToContainerWithCap({
    items: targetList,
    spec: {
      itemId: inst.itemId,
      tier: inst.tier,
      quantity: claimQty,
      durability: inst.durability,
      maxDurability: inst.maxDurability,
      enchantmentIds: inst.enchantmentIds,
      uniqueEffectId: inst.uniqueEffectId,
      upgradeLevel: inst.upgradeLevel,
      affixes: inst.affixes,
      affixRerollCount: inst.affixRerollCount,
      awakened: inst.awakened,
      sockets: inst.sockets,
      quarantinedSockets: inst.quarantinedSockets,
      legacyClamped: inst.legacyClamped,
      locked: inst.locked,
      isHeirloom: inst.isHeirloom,
      equipDomain: inst.equipDomain,
    },
    maxSlots,
    account: state.account,
    idPrefix,
    registry,
  });

  if (res.addedQty <= 0) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'CLAIM_OVERFLOW_ITEM',
      reason:
        destination === 'bank'
          ? `Shared Bank Full (${state.sharedBank.items.length}/${state.sharedBank.maxSlots})`
          : `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }

  const remainingInOverflow = inst.quantity - res.addedQty;
  if (remainingInOverflow <= 0) {
    state.overflowStash.splice(idx, 1);
  } else {
    inst.quantity = remainingInOverflow;
  }
  if (state.overflowStash.length === 0) {
    state.account.needsOverflowResolutionModal = false;
  }
  return true;
}

export function claimAllOverflowOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  registry: ContentRegistry;
}): number {
  const { state, character, registry } = params;
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  let movedTotal = 0;
  for (let i = state.overflowStash.length - 1; i >= 0; i--) {
    const inst = state.overflowStash[i];
    const spec: IncomingItemSpec = {
      itemId: inst.itemId,
      tier: inst.tier,
      quantity: inst.quantity,
      durability: inst.durability,
      maxDurability: inst.maxDurability,
      enchantmentIds: inst.enchantmentIds,
      uniqueEffectId: inst.uniqueEffectId,
      upgradeLevel: inst.upgradeLevel,
      affixes: inst.affixes,
      affixRerollCount: inst.affixRerollCount,
      awakened: inst.awakened,
      sockets: inst.sockets,
      quarantinedSockets: inst.quarantinedSockets,
      legacyClamped: inst.legacyClamped,
      locked: inst.locked,
      isHeirloom: inst.isHeirloom,
      equipDomain: inst.equipDomain,
    };
    const bagTry = addItemToContainerWithCap({
      items: character.inventory,
      spec,
      maxSlots: maxInvSlots,
      account: state.account,
      idPrefix: 'inst',
      registry,
    });
    movedTotal += bagTry.addedQty;
    let rem = bagTry.remainderQty;

    // v1.1.0 Part 2: never deposit legacyClamped items into Shared Bank
    if (rem > 0 && !inst.legacyClamped) {
      const bankTry = addItemToContainerWithCap({
        items: state.sharedBank.items,
        spec: { ...spec, quantity: rem },
        maxSlots: state.sharedBank.maxSlots,
        account: state.account,
        idPrefix: 'bank',
        registry,
      });
      movedTotal += bankTry.addedQty;
      rem = bankTry.remainderQty;
    }

    if (rem <= 0) {
      state.overflowStash.splice(i, 1);
    } else {
      inst.quantity = rem;
    }
  }
  if (state.overflowStash.length === 0) {
    state.account.needsOverflowResolutionModal = false;
  }
  return movedTotal;
}

export function shopSellBulkOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  shopId: ContentId;
  source: 'inventory' | 'bank' | 'overflow';
  filter: BulkActionFilter;
  sendProceedsToBank: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, shopId, source, filter, sendProceedsToBank, registry, events } = params;
  const shop = registry.shops.get(shopId);
  if (!shop) return false;

  const sourceList =
    source === 'bank'
      ? state.sharedBank.items
      : source === 'overflow'
        ? state.overflowStash
        : character.inventory;
  const preview = previewBulkSell({
    items: sourceList,
    filter,
    shop,
    character,
    computeSellUnitPrice: computeShopSellPrice,
    registry,
  });
  if (preview.matchedInstanceIds.length === 0) return false;

  const matchedSet = new Set(preview.matchedInstanceIds);
  for (let i = sourceList.length - 1; i >= 0; i--) {
    if (matchedSet.has(sourceList[i].instanceId)) {
      sourceList.splice(i, 1);
    }
  }
  if (source === 'overflow' && state.overflowStash.length === 0) {
    state.account.needsOverflowResolutionModal = false;
  }

  const toVault = sendProceedsToBank || source === 'bank';
  if (toVault) {
    state.account.currencies.gold = (state.account.currencies.gold ?? 0) + preview.grandTotalGold;
  } else {
    character.carriedGold += preview.grandTotalGold;
  }
  recordGoldStatInPlace(state.account, character, preview.grandTotalGold);

  events.push({
    type: 'BULK_SOLD',
    source: source === 'bank' ? 'bank' : 'inventory',
    shopId,
    itemCount: preview.totalItemCount,
    stackCount: preview.totalStackCount,
    totalGold: preview.grandTotalGold,
    sentToBank: toVault,
  });
  return true;
}

export function bulkSalvageOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  source: 'inventory' | 'bank' | 'overflow';
  filter: BulkActionFilter;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, source, filter, registry, events } = params;
  const sourceList =
    source === 'bank'
      ? state.sharedBank.items
      : source === 'overflow'
        ? state.overflowStash
        : character.inventory;
  const maxSlots =
    source === 'bank'
      ? state.sharedBank.maxSlots
      : source === 'overflow'
        ? Number.MAX_SAFE_INTEGER
        : getCharacterMaxInventorySlots(character);

  const preview = previewBulkSalvage({
    items: sourceList,
    source,
    maxSlots,
    filter,
    activeClassId: character.classId,
    computeSalvage: computeSalvageOutputs,
    computeXp: (itemDef, tier, quantity, reg) =>
      resolveSalvageXpPreview({
        itemDef,
        tierId: tier,
        quantity,
        character,
        account: state.account,
        registry: reg,
      }).totalXp,
    registry,
  });
  if (preview.matchedInstanceIds.length === 0) return false;
  if (preview.blockedByCapacity) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'BULK_SALVAGE',
      reason:
        source === 'bank'
          ? `Shared Bank Full (${sourceList.length}/${maxSlots})`
          : `Inventory Full (${sourceList.length}/${maxSlots})`,
    });
    return false;
  }

  const matchedSet = new Set(preview.matchedInstanceIds);
  const salvagedEntries: { itemDef: ItemDef; tierId: ItemTierId; quantity: number }[] = [];

  for (let i = sourceList.length - 1; i >= 0; i--) {
    const inst = sourceList[i];
    if (!matchedSet.has(inst.instanceId)) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (itemDef) {
      salvagedEntries.push({
        itemDef,
        tierId: inst.tier,
        quantity: inst.quantity,
      });
    }
    sourceList.splice(i, 1);
  }

  let returnedCount = 0;
  for (const ret of preview.returnedTotals) {
    returnedCount += ret.quantity;
    if (source === 'overflow') {
      routeItemWithSpillover({
        state,
        character,
        spec: { itemId: ret.itemId, tier: ret.tier, quantity: ret.quantity },
        source: 'salvage',
        registry,
        events,
      });
    } else {
      addItemToContainerWithCap({
        items: sourceList,
        spec: { itemId: ret.itemId, tier: ret.tier, quantity: ret.quantity },
        maxSlots,
        account: state.account,
        idPrefix: source === 'bank' ? 'bank' : 'inst',
        registry,
      });
    }
  }
  if (source === 'overflow' && state.overflowStash.length === 0) {
    state.account.needsOverflowResolutionModal = false;
  }
  recordSalvageStatInPlace(state.account, character, preview.totalItemCount);

  const rewards = applySalvageRewardsOnDraft({
    entries: salvagedEntries,
    character,
    account: state.account,
    state,
    registry,
    events,
  });

  events.push({
    type: 'BULK_SALVAGED',
    source: source === 'bank' ? 'bank' : 'inventory',
    itemCount: preview.totalItemCount,
    stackCount: preview.totalStackCount,
    xpGained: rewards.totalXp,
    returnedCount,
  });
  return true;
}

export function isMidRunGearSwapLocked(character: CharacterState): boolean {
  const diff = character.combatState?.dungeonRun?.difficulty;
  return Boolean(diff && !getDungeonDifficultyDef(diff).allowMidRunGearSwap);
}

export function autoEquipBestGearOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  registry: ContentRegistry;
  events: SimEvent[];
}): { equippedCount: number; deferredToolCount: number; spilledCount: number; slotsChanged: string[] } {
  const { state, character, registry, events } = params;
  if (isMidRunGearSwapLocked(character)) {
    return { equippedCount: 0, deferredToolCount: 0, spilledCount: 0, slotsChanged: [] };
  }
  let equippedCount = 0;
  let deferredToolCount = 0;
  let spilledCount = 0;
  const slotsChanged: string[] = [];

  // 1. Evaluate all 13 canonical gear slots (respecting 2H mutual exclusion & Set Bonus synergy)
  for (const slot of EQUIP_SLOTS) {
    // Skip off_hand if main_hand currently holds a 2H weapon
    if (slot === 'off_hand' && character.equipment.main_hand) {
      const mhDef = registry.items.get(character.equipment.main_hand.itemId);
      if (mhDef?.isTwoHanded) continue;
    }

    const baseSetScore = scoreLoadoutSetBonusValue(character.equipment, character, registry);
    const current = character.equipment[slot];
    const currentDef = current ? registry.items.get(current.itemId) : undefined;
    const currentBroken =
      current && currentDef && currentDef.baseDurability > 0 && (current.durability ?? 0) <= 0;
    const currentEligible =
      current && currentDef && !currentBroken
        ? checkEquipEligibility(currentDef, current, character, registry).canEquip
        : false;
    const currentScore =
      current && currentDef && currentEligible
        ? scoreEquipmentForCharacter(current, currentDef, character, registry) + baseSetScore
        : -1;

    const candidates: {
      score: number;
      inst: ItemInstance;
      source: 'inventory' | 'bank';
      itemDef: ItemDef;
    }[] = [];

    const scanList = (list: ItemInstance[], source: 'inventory' | 'bank') => {
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        if (inst.locked) continue;
        // v1.1.0 Part 6: Exclude legacyClamped items from Auto-Equip pools
        if (inst.legacyClamped === true) continue;
        const def = registry.items.get(inst.itemId);
        if (!def || !itemMatchesEquipSlot(def, slot)) continue;
        // Never auto-equip broken (0-durability) gear over functional gear
        if (def.baseDurability > 0 && (inst.durability ?? def.baseDurability) <= 0) continue;
        if (!checkEquipEligibility(def, inst, character, registry).canEquip) continue;
        // Simulate equipping this candidate to capture Set Bonus threshold completions!
        const trialEquip = { ...character.equipment, [slot]: inst };
        if (slot === 'main_hand' && def.isTwoHanded) {
          trialEquip.off_hand = null;
        }
        const setBonusVal = scoreLoadoutSetBonusValue(trialEquip, character, registry);
        const itemScore = scoreEquipmentForCharacter(inst, def, character, registry);
        candidates.push({ score: itemScore + setBonusVal, inst, source, itemDef: def });
      }
    };

    scanList(character.inventory, 'inventory');
    scanList(state.sharedBank.items, 'bank');

    if (candidates.length === 0) continue;
    candidates.sort((a, b) => compareCandidateTieBreak(a, b, registry));
    const best = candidates[0];

    // Equip only if slot empty/broken/ineligible OR strictly better score
    if (currentScore >= 0 && best.score <= currentScore + 1e-6) {
      continue;
    }

    const srcList = best.source === 'bank' ? state.sharedBank.items : character.inventory;
    const srcIdx = srcList.findIndex((i) => i.instanceId === best.inst.instanceId);
    if (srcIdx < 0) continue;

    const chosen = srcList[srcIdx];
    const tookWholeStack = chosen.quantity <= 1;
    if (tookWholeStack) {
      srcList.splice(srcIdx, 1);
    } else {
      chosen.quantity -= 1;
    }

    const tierDurMult = registry.itemTiers.get(chosen.tier)?.durabilityMult ?? 1;
    const maxDur =
      chosen.maxDurability ??
      (best.itemDef.baseDurability > 0
        ? Math.max(1, Math.round(best.itemDef.baseDurability * tierDurMult))
        : undefined);

    // If equipping a 2H weapon in main_hand, safely return existing off_hand
    if (slot === 'main_hand' && best.itemDef.isTwoHanded && character.equipment.off_hand) {
      const oldOff = character.equipment.off_hand;
      character.equipment.off_hand = null;
      const spillOff = routeItemWithSpillover({
        state,
        character,
        spec: {
          itemId: oldOff.itemId,
          tier: oldOff.tier,
          quantity: 1,
          durability: oldOff.durability,
          maxDurability: oldOff.maxDurability,
          enchantmentIds: oldOff.enchantmentIds,
          uniqueEffectId: oldOff.uniqueEffectId,
          upgradeLevel: oldOff.upgradeLevel,
          locked: oldOff.locked,
        },
        source: 'unequip',
        registry,
        events,
      });
      if (spillOff.toBank > 0 || spillOff.toOverflow > 0) spilledCount += 1;
    }

    character.equipment[slot] = {
      ...chosen,
      instanceId: tookWholeStack
        ? chosen.instanceId
        : allocateInstanceId(state.account, `inst_${chosen.itemId}_${chosen.tier}`, character.inventory),
      quantity: 1,
      maxDurability: maxDur,
      durability: chosen.durability ?? maxDur,
    };

    if (current) {
      const spill = routeItemWithSpillover({
        state,
        character,
        spec: {
          itemId: current.itemId,
          tier: current.tier,
          quantity: 1,
          durability: current.durability,
          maxDurability: current.maxDurability,
          enchantmentIds: current.enchantmentIds,
          uniqueEffectId: current.uniqueEffectId,
          upgradeLevel: current.upgradeLevel,
          locked: current.locked,
        },
        source: 'unequip',
        registry,
        events,
      });
      if (spill.toBank > 0 || spill.toOverflow > 0) {
        spilledCount += 1;
      }
    }

    equippedCount += 1;
    slotsChanged.push(slot);
    events.push({
      type: 'ITEM_EQUIPPED',
      slot,
      itemId: chosen.itemId,
      tier: chosen.tier,
    });
  }

  // 2. Evaluate all 4 Tool Belt slots with mid-cycle active/passive safety
  for (const toolType of TOOL_BELT_SLOTS) {
    const current = character.toolBelt[toolType];
    const currentToolDef = current
      ? registry.tools.all().find((t) => t.itemId === current.itemId)
      : undefined;
    const currentBroken = current && (current.durability ?? 0) <= 0;
    const currentScore =
      current && currentToolDef && !currentBroken
        ? scoreToolInstance(current, currentToolDef, registry)
        : -1;

    const candidates: {
      score: number;
      inst: ItemInstance;
      source: 'inventory' | 'bank';
      toolDef: NonNullable<typeof currentToolDef>;
    }[] = [];

    const scanTools = (list: ItemInstance[], source: 'inventory' | 'bank') => {
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        if (inst.locked) continue;
        const itemDef = registry.items.get(inst.itemId);
        if (!itemDef || itemDef.kind !== 'tool') continue;
        const tDef = registry.tools.all().find((t) => t.itemId === itemDef.id);
        if (!tDef || tDef.toolType !== toolType) continue;
        if ((inst.durability ?? tDef.maxDurability) <= 0) continue;
        const score = scoreToolInstance(inst, tDef, registry);
        candidates.push({ score, inst, source, toolDef: tDef });
      }
    };

    scanTools(character.inventory, 'inventory');
    scanTools(state.sharedBank.items, 'bank');

    if (candidates.length === 0) continue;
    candidates.sort((a, b) => compareCandidateTieBreak(a, b, registry));
    const best = candidates[0];

    if (currentScore >= 0 && best.score <= currentScore + 1e-6) {
      continue;
    }

    // Tool Belt safety: NEVER unequip/replace a tool required by an active action/passive mid-cycle
    if (isToolTypeLockedByActiveOrPassive(character, toolType)) {
      deferredToolCount += 1;
      continue;
    }

    const srcList = best.source === 'bank' ? state.sharedBank.items : character.inventory;
    const srcIdx = srcList.findIndex((i) => i.instanceId === best.inst.instanceId);
    if (srcIdx < 0) continue;

    const chosen = srcList[srcIdx];
    const tookWholeStack = chosen.quantity <= 1;
    if (tookWholeStack) {
      srcList.splice(srcIdx, 1);
    } else {
      chosen.quantity -= 1;
    }

    const maxDur =
      chosen.maxDurability ??
      Math.max(
        1,
        Math.round(
          best.toolDef.maxDurability * (registry.itemTiers.get(chosen.tier)?.durabilityMult ?? 1)
        )
      );

    character.toolBelt[toolType] = {
      ...chosen,
      instanceId: tookWholeStack
        ? chosen.instanceId
        : allocateInstanceId(state.account, `inst_${chosen.itemId}_${chosen.tier}`, character.inventory),
      quantity: 1,
      maxDurability: maxDur,
      durability: chosen.durability ?? maxDur,
    };

    if (current) {
      const spill = routeItemWithSpillover({
        state,
        character,
        spec: {
          itemId: current.itemId,
          tier: current.tier,
          quantity: 1,
          durability: current.durability,
          maxDurability: current.maxDurability,
          enchantmentIds: current.enchantmentIds,
          uniqueEffectId: current.uniqueEffectId,
          upgradeLevel: current.upgradeLevel,
          locked: current.locked,
        },
        source: 'unequip',
        registry,
        events,
      });
      if (spill.toBank > 0 || spill.toOverflow > 0) {
        spilledCount += 1;
      }
    }

    equippedCount += 1;
    slotsChanged.push(`tool:${toolType}`);
    events.push({
      type: 'TOOL_EQUIPPED',
      toolType,
      itemId: chosen.itemId,
      tier: chosen.tier,
    });
  }

  if (equippedCount > 0) {
    syncCharacterMaxHp(character, registry);
  }

  events.push({
    type: 'AUTO_EQUIPPED_GEAR',
    equippedCount,
    deferredToolCount,
    spilledCount,
    slotsChanged,
  });

  return { equippedCount, deferredToolCount, spilledCount, slotsChanged };
}

export function unlockAutoEquipAutomationOnDraft(params: {
  state: SaveState;
  character: CharacterState;
}): boolean {
  const { state } = params;
  if (!state.account.unlockedAutomationIds.includes(AUTO_EQUIP_AUTOMATION_ID)) {
    state.account.unlockedAutomationIds.push(AUTO_EQUIP_AUTOMATION_ID);
  }
  state.settings.autoEquipBestGearEnabled = true;
  return true;
}

// ============================================================================
// v1.0.0: ATOMIC REPAIR ALL (12-SLOT + TOOL BELT), REPAIR TOOLS, AFFIX REROLL & 3 LOADOUTS
// ============================================================================

export interface RepairAllSummary {
  repairedGearCount: number;
  repairedToolCount: number;
  totalGoldCost: number;
  carriedGoldSpent: number;
  bankGoldSpent: number;
}

export function previewRepairAllCosts(
  character: CharacterState,
  includeGear: boolean,
  includeTools: boolean,
  registry: ContentRegistry = contentRegistry
): { gearCount: number; toolCount: number; totalGoldCost: number } {
  let gearCount = 0;
  let toolCount = 0;
  let totalGoldCost = 0;

  if (includeGear) {
    for (const slot of EQUIP_SLOTS) {
      const inst = character.equipment[slot];
      if (!inst) continue;
      const def = registry.items.get(inst.itemId);
      if (!def || def.baseDurability <= 0) continue;
      const cost = computeRepairCost(def, inst, 'workshop', registry);
      if (cost.needed > 0) {
        gearCount += 1;
        totalGoldCost += cost.goldCost;
      }
    }
  }

  if (includeTools) {
    for (const toolType of Object.keys(character.toolBelt)) {
      const inst = character.toolBelt[toolType];
      if (!inst) continue;
      const def = registry.items.get(inst.itemId);
      if (!def || def.baseDurability <= 0) continue;
      const cost = computeRepairCost(def, inst, 'workshop', registry);
      if (cost.needed > 0) {
        toolCount += 1;
        totalGoldCost += cost.goldCost;
      }
    }
  }

  return { gearCount, toolCount, totalGoldCost };
}

/**
 * Atomic Repair All covering 12-slot equipped gear + Tool Belt tools (or tools-only).
 * Pre-validates (carriedGold + bankGold) >= totalCost BEFORE mutating any gold or durability.
 * Deducts carriedGold first, then Shared Bank gold.
 */
export function repairAllEquipmentAndToolsOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  includeGear: boolean;
  includeTools: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; summary: RepairAllSummary } {
  const { state, character, includeGear, includeTools, registry, events } = params;
  const preview = previewRepairAllCosts(character, includeGear, includeTools, registry);
  const zeroSummary: RepairAllSummary = {
    repairedGearCount: 0,
    repairedToolCount: 0,
    totalGoldCost: preview.totalGoldCost,
    carriedGoldSpent: 0,
    bankGoldSpent: 0,
  };
  if (preview.gearCount + preview.toolCount === 0 || preview.totalGoldCost <= 0) {
    return { ok: false, summary: zeroSummary };
  }

  const carriedBefore = Math.max(0, Math.floor(character.carriedGold || 0));
  const bankBefore = Math.max(0, Math.floor(state.account.currencies.gold || 0));
  if (carriedBefore + bankBefore < preview.totalGoldCost) {
    return { ok: false, summary: zeroSummary };
  }

  // Atomic deduction: carriedGold first, then bank gold
  const carriedGoldSpent = Math.min(carriedBefore, preview.totalGoldCost);
  const bankGoldSpent = preview.totalGoldCost - carriedGoldSpent;
  character.carriedGold = carriedBefore - carriedGoldSpent;
  state.account.currencies.gold = bankBefore - bankGoldSpent;
  recordGoldStatInPlace(state.account, character, -preview.totalGoldCost);

  let repairedGearCount = 0;
  let repairedToolCount = 0;

  if (includeGear) {
    for (const slot of EQUIP_SLOTS) {
      const inst = character.equipment[slot];
      if (!inst) continue;
      const def = registry.items.get(inst.itemId);
      if (!def || def.baseDurability <= 0) continue;
      const maxDur = inst.maxDurability ?? def.baseDurability;
      if ((inst.durability ?? maxDur) < maxDur) {
        inst.maxDurability = maxDur;
        inst.durability = maxDur;
        repairedGearCount += 1;
      }
    }
  }

  if (includeTools) {
    for (const toolType of Object.keys(character.toolBelt)) {
      const inst = character.toolBelt[toolType];
      if (!inst) continue;
      const def = registry.items.get(inst.itemId);
      if (!def || def.baseDurability <= 0) continue;
      const maxDur = inst.maxDurability ?? def.baseDurability;
      if ((inst.durability ?? maxDur) < maxDur) {
        inst.maxDurability = maxDur;
        inst.durability = maxDur;
        repairedToolCount += 1;
      }
    }
  }

  syncCharacterMaxHp(character, registry);

  const summary: RepairAllSummary = {
    repairedGearCount,
    repairedToolCount,
    totalGoldCost: preview.totalGoldCost,
    carriedGoldSpent,
    bankGoldSpent,
  };

  events.push({
    type: 'REPAIR_ALL_COMPLETED',
    scope: includeGear && includeTools ? 'all' : 'tools',
    repairedCount: repairedGearCount + repairedToolCount,
    totalCost: preview.totalGoldCost,
    paidFromCarried: carriedGoldSpent,
    paidFromBank: bankGoldSpent,
  });

  return { ok: true, summary };
}

/**
 * Affix Reroll sink: Math.round(0.15 * BaseActiveGold(Tier) * (1.5 ^ rerollCount)).
 * Rerolls affixes strictly obeying RARITY_RULES[rarity].
 */
export function rerollItemAffixesOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  source: 'inventory' | 'equipment' | 'bank';
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, source, registry, events } = params;
  let target: ItemInstance | undefined;
  if (source === 'equipment') {
    for (const slot of EQUIP_SLOTS) {
      if (character.equipment[slot]?.instanceId === instanceId) {
        target = character.equipment[slot] ?? undefined;
        break;
      }
    }
  } else {
    const list = source === 'bank' ? state.sharedBank.items : character.inventory;
    target = list.find((i) => i.instanceId === instanceId);
  }
  if (!target) return false;

  const itemDef = registry.items.get(target.itemId);
  if (!itemDef || itemDef.kind !== 'equipment') return false;
  const rule = RARITY_RULES[target.tier];
  if (!rule || rule.affixCount <= 0) return false;

  // v1.1.0: Account-wide WT5 (Artifact) & WT8 (Transcendent) reforge gate
  if (!state.settings.devCheats?.ignoreRequirements) {
    const wtGate = evaluateAccountRarityGate(state.account, target.tier, 'reforge', itemDef.kind);
    if (!wtGate.allowed) {
      return false;
    }
  }

  const tier = getItemTierIndex(itemDef, registry);
  const rerollCount = target.affixRerollCount ?? character.affixRerollCounts?.[target.instanceId] ?? 0;
  const cost = computeAffixRerollCost(tier, rerollCount);

  if (!spendGoldFromCarriedThenBank(character, state, cost)) {
    return false;
  }
  recordGoldStatInPlace(state.account, character, -cost);

  target.affixes = rollAffixesForItem(itemDef, target.tier, state.rngState, registry);
  target.affixRerollCount = rerollCount + 1;
  character.affixRerollCounts = character.affixRerollCounts ?? {};
  character.affixRerollCounts[target.instanceId] = target.affixRerollCount;

  if (source === 'equipment') {
    syncCharacterMaxHp(character, registry);
  }

  events.push({
    type: 'AFFIXES_REROLLED',
    instanceId: target.instanceId,
    costGold: cost,
    rerollCount: target.affixRerollCount,
  });
  return true;
}

/**
 * Pure v1.1.0 gamble gate check:
 * - When an explicit consumable ItemDef is supplied, enforces Part 3 Utility/Scroll WT gating
 *   (Combat/Lifeskill/Salvage exempt; Dungeon Key Catalyst & XP/Mastery Scroll gated by tier WT).
 * - Otherwise enforces Part 1 WT5 Artifact / WT8 Transcendent account unlock uniformly.
 */
export function evaluateGambleRarityAttempt(
  account: AccountState,
  targetRarity: ItemTierId,
  itemKind?: ItemDef['kind'] | 'artisan_gear',
  itemDef?: ItemDef
): AccountRarityGateResult {
  if (itemDef && itemDef.kind === 'consumable') {
    const consGate = evaluateConsumableWtGate(account, itemDef, 'gamble');
    return {
      allowed: consGate.allowed,
      targetRarity,
      requiredWT: consGate.requiredWT,
      unlockedWT: consGate.unlockedWT,
      code: !consGate.allowed
        ? consGate.requiredWT >= 8
          ? 'WT8_REQUIRED'
          : 'WT5_REQUIRED'
        : undefined,
      tooltipReason: consGate.tooltipReason,
    };
  }
  return evaluateAccountRarityGate(account, targetRarity, 'gamble', itemKind);
}

function isNonCombatArtisanItem(itemDef: ItemDef, registry: ContentRegistry): boolean {
  if (itemDef.archetypeTag === 'non_combat_unified' || itemDef.archetypeTag === 'skill_category_hybrid') {
    return true;
  }
  if (itemDef.setId) {
    const setDef = registry.sets.get(itemDef.setId);
    if (setDef && (setDef.archetypeTag === 'non_combat_unified' || setDef.archetypeTag === 'skill_category_hybrid')) {
      return true;
    }
  }
  return false;
}

/**
 * Canonical item equip domain resolver:
 * - 'lifeskill': Pathfinder Artisan / non-combat skill-category gear and all 25 Tool Belt tools.
 * - 'combat': Class/subclass/weapon/armor/jewelry combat gear.
 * - 'universal': Explicitly tagged cross-domain gear (if any).
 */
export function getItemEquipDomain(
  itemDef: ItemDef | undefined,
  registry: ContentRegistry = contentRegistry
): EquipDomain {
  if (!itemDef) return 'combat';
  if (itemDef.equipDomain) return itemDef.equipDomain;
  if (itemDef.kind === 'tool') return 'lifeskill';
  if (isNonCombatArtisanItem(itemDef, registry)) return 'lifeskill';
  return 'combat';
}

const GATHERING_TOOL_TYPES = new Set([
  'axe',
  'pickaxe',
  'chisel',
  'rod',
  'hoe',
  'shears',
  'sickle',
  'knife',
  'snare',
  'crowbar',
  'net',
  'smoker',
]);

function matchesLoadoutDomain(
  def: ItemDef,
  domain: 'combat' | 'lifeskill',
  registry: ContentRegistry
): boolean {
  const itemDomain = getItemEquipDomain(def, registry);
  if (itemDomain === 'universal') return true;
  return itemDomain === domain;
}

function scoreItemForLoadout(
  inst: ItemInstance,
  def: ItemDef,
  domain: 'combat' | 'lifeskill',
  preferenceHint: LoadoutKind,
  character: CharacterState,
  registry: ContentRegistry
): number {
  if (inst.legacyClamped === true) return -1;
  if (!matchesLoadoutDomain(def, domain, registry)) return -1;

  const setDef = def.setId ? registry.sets.get(def.setId) : undefined;
  const isPathfinderOrArtisanSet =
    def.id.includes('pathfinder') ||
    def.archetypeTag === 'non_combat_unified' ||
    Boolean(setDef && setDef.id.includes('pathfinder'));
  const isCombatSet = Boolean(setDef && !isPathfinderOrArtisanSet);

  if (domain === 'combat') {
    // Combat domain NEVER pulls Artisan/Lifeskill set gear
    if (isPathfinderOrArtisanSet) return -1;
    let score = scoreEquipmentForCharacter(inst, def, character, registry);
    if (inst.affixes) {
      for (const af of inst.affixes) score += af.value * 1.2;
    }
    // Prefer active subclass gear first, fall back cleanly to matching Base Class set gear
    if (character.subclassId && def.tags.includes(character.subclassId)) {
      score += 40;
    } else if (setDef?.classId && setDef.classId === character.classId) {
      score += 25;
    }
    return score;
  }

  // Lifeskill/Artisan domain: strictly block Combat-set items
  if (isCombatSet) return -1;
  const tier = getItemTierIndex(def, registry);
  const rank = getTierRank(inst.tier, registry);
  let score = 500 + tier * 60 + rank * 35;
  if (preferenceHint === 'gathering' && def.skillCategoryTag === 'gathering') score += 120;
  if (preferenceHint === 'crafting' && def.skillCategoryTag === 'processing') score += 120;
  if (def.archetypeTag === 'non_combat_unified' || isPathfinderOrArtisanSet) score += 150;
  if (inst.affixes) {
    for (const af of inst.affixes) score += af.value * 0.8;
  }
  return score;
}

function toSpilloverSpec(inst: ItemInstance): IncomingItemSpec {
  return {
    itemId: inst.itemId,
    tier: inst.tier,
    quantity: 1,
    durability: inst.durability,
    maxDurability: inst.maxDurability,
    enchantmentIds: inst.enchantmentIds,
    uniqueEffectId: inst.uniqueEffectId,
    upgradeLevel: inst.upgradeLevel,
    affixes: inst.affixes,
    affixRerollCount: inst.affixRerollCount,
    awakened: inst.awakened,
    sockets: inst.sockets,
    quarantinedSockets: inst.quarantinedSockets,
    legacyClamped: inst.legacyClamped,
    locked: inst.locked,
    isHeirloom: inst.isHeirloom,
    equipDomain: inst.equipDomain,
  };
}

function planDomainSlotMap(
  state: SaveState,
  character: CharacterState,
  domain: 'combat' | 'lifeskill',
  preferenceHint: LoadoutKind,
  registry: ContentRegistry
): { slotMap: Record<string, string | null>; matchCount: number } {
  const slotMap: Record<string, string | null> = {};
  let matchCount = 0;

  for (const slot of EQUIP_SLOTS) {
    // v1.1.0 Part 6: Artisan/Lifeskill loadout NEVER touches main_hand or off_hand
    if (domain === 'lifeskill' && (slot === 'main_hand' || slot === 'off_hand')) {
      slotMap[slot] = character.equipment[slot]?.itemId ?? null;
      continue;
    }
    let bestScore = -1;
    let bestItemId: string | null = null;

    const consider = (inst: ItemInstance | null | undefined) => {
      if (!inst || inst.locked || inst.legacyClamped === true) return;
      const def = registry.items.get(inst.itemId);
      if (!def || !itemMatchesEquipSlot(def, slot)) return;
      if (def.baseDurability > 0 && (inst.durability ?? def.baseDurability) <= 0) return;
      if (!checkEquipEligibility(def, inst, character, registry).canEquip) return;
      const sc = scoreItemForLoadout(inst, def, domain, preferenceHint, character, registry);
      if (sc > bestScore) {
        bestScore = sc;
        bestItemId = inst.itemId;
      }
    };

    consider(character.equipment[slot]);
    for (let i = 0; i < character.inventory.length; i++) consider(character.inventory[i]);
    for (let i = 0; i < state.sharedBank.items.length; i++) consider(state.sharedBank.items[i]);

    slotMap[slot] = bestItemId;
    if (bestItemId) matchCount++;
  }

  return { slotMap, matchCount };
}

function equipGearDomainInPlace(params: {
  state: SaveState;
  character: CharacterState;
  domain: 'combat' | 'lifeskill';
  preferenceHint: LoadoutKind;
  targetEquipmentMap: Record<string, ItemInstance | null>;
  registry: ContentRegistry;
  events: SimEvent[];
}): { updatedCount: number; spilledCount: number; slotsChanged: string[] } {
  const { state, character, domain, preferenceHint, targetEquipmentMap, registry, events } = params;
  let updatedCount = 0;
  let spilledCount = 0;
  const slotsChanged: string[] = [];

  for (const slot of EQUIP_SLOTS) {
    // v1.1.0 Part 6: Artisan/Lifeskill domain strictly skips main_hand and off_hand
    if (domain === 'lifeskill' && (slot === 'main_hand' || slot === 'off_hand')) continue;
    if (slot === 'off_hand' && targetEquipmentMap.main_hand) {
      const mhDef = registry.items.get(targetEquipmentMap.main_hand.itemId);
      if (mhDef?.isTwoHanded) continue;
    }

    const current = targetEquipmentMap[slot];
    const currentDef = current ? registry.items.get(current.itemId) : undefined;
    const currentBroken =
      current && currentDef && currentDef.baseDurability > 0 && (current.durability ?? 0) <= 0;
    const currentEligible =
      current && currentDef && !currentBroken
        ? checkEquipEligibility(currentDef, current, character, registry).canEquip
        : false;
    const currentScore =
      current && currentDef && currentEligible
        ? scoreItemForLoadout(current, currentDef, domain, preferenceHint, character, registry)
        : -1;

    const candidates: {
      score: number;
      inst: ItemInstance;
      source: 'inventory' | 'bank';
      itemDef: ItemDef;
    }[] = [];

    // SAFETY RULE: Pull ONLY from active character's Carried Inventory + unequipped Shared Account Bank Vault.
    // NEVER touch another character's equipped gear or tool belt!
    const scanList = (list: ItemInstance[], source: 'inventory' | 'bank') => {
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        if (inst.locked || inst.legacyClamped === true) continue;
        const def = registry.items.get(inst.itemId);
        if (!def || !itemMatchesEquipSlot(def, slot)) continue;
        if (def.baseDurability > 0 && (inst.durability ?? def.baseDurability) <= 0) continue;
        if (!checkEquipEligibility(def, inst, character, registry).canEquip) continue;
        const itemScore = scoreItemForLoadout(inst, def, domain, preferenceHint, character, registry);
        if (itemScore < 0) continue;
        const trialEquip = { ...targetEquipmentMap, [slot]: inst };
        if (slot === 'main_hand' && def.isTwoHanded) trialEquip.off_hand = null;
        const setBonusVal =
          domain === 'combat'
            ? scoreLoadoutSetBonusValue(trialEquip, character, registry)
            : 0;
        candidates.push({ score: itemScore + setBonusVal, inst, source, itemDef: def });
      }
    };

    scanList(character.inventory, 'inventory');
    scanList(state.sharedBank.items, 'bank');

    if (candidates.length === 0) continue;
    candidates.sort((a, b) => compareCandidateTieBreak(a, b, registry));
    const best = candidates[0];

    // If current item is from the WRONG domain (currentScore < 0), always replace with best valid domain item.
    if (currentScore >= 0 && best.score <= currentScore + 1e-6) {
      continue;
    }

    const srcList = best.source === 'bank' ? state.sharedBank.items : character.inventory;
    const srcIdx = srcList.findIndex((i) => i.instanceId === best.inst.instanceId);
    if (srcIdx < 0) continue;

    const chosen = srcList[srcIdx];
    const tookWholeStack = chosen.quantity <= 1;
    if (tookWholeStack) {
      srcList.splice(srcIdx, 1);
    } else {
      chosen.quantity -= 1;
    }

    const tierDurMult = registry.itemTiers.get(chosen.tier)?.durabilityMult ?? 1;
    const maxDur =
      chosen.maxDurability ??
      (best.itemDef.baseDurability > 0
        ? Math.max(1, Math.round(best.itemDef.baseDurability * tierDurMult))
        : undefined);

    if (slot === 'main_hand' && best.itemDef.isTwoHanded && targetEquipmentMap.off_hand) {
      const oldOff = targetEquipmentMap.off_hand;
      targetEquipmentMap.off_hand = null;
      const spillOff = routeItemWithSpillover({
        state,
        character,
        spec: toSpilloverSpec(oldOff),
        source: 'unequip',
        registry,
        events,
      });
      if (spillOff.toBank > 0 || spillOff.toOverflow > 0) spilledCount += 1;
    }

    targetEquipmentMap[slot] = {
      ...chosen,
      equipDomain: getItemEquipDomain(best.itemDef, registry),
      instanceId: tookWholeStack
        ? chosen.instanceId
        : allocateInstanceId(state.account, `inst_${chosen.itemId}_${chosen.tier}`, character.inventory),
      quantity: 1,
      maxDurability: maxDur,
      durability: chosen.durability ?? maxDur,
    };

    if (current) {
      const spill = routeItemWithSpillover({
        state,
        character,
        spec: toSpilloverSpec(current),
        source: 'unequip',
        registry,
        events,
      });
      if (spill.toBank > 0 || spill.toOverflow > 0) spilledCount += 1;
    }

    updatedCount += 1;
    slotsChanged.push(slot);
    events.push({
      type: 'ITEM_EQUIPPED',
      slot,
      itemId: chosen.itemId,
      tier: chosen.tier,
    });
  }

  return { updatedCount, spilledCount, slotsChanged };
}

function equipToolBeltInPlace(params: {
  state: SaveState;
  character: CharacterState;
  toolFilter: 'all' | 'gathering' | 'crafting';
  registry: ContentRegistry;
  events: SimEvent[];
}): { toolsUpdated: number; deferredToolCount: number; spilledCount: number; slotsChanged: string[] } {
  const { state, character, toolFilter, registry, events } = params;
  let toolsUpdated = 0;
  let deferredToolCount = 0;
  let spilledCount = 0;
  const slotsChanged: string[] = [];

  for (const toolType of TOOL_BELT_SLOTS) {
    const isGatheringTool = GATHERING_TOOL_TYPES.has(toolType);
    if (toolFilter === 'gathering' && !isGatheringTool) continue;
    if (toolFilter === 'crafting' && isGatheringTool) continue;

    const current = character.toolBelt[toolType];
    const currentToolDef = current
      ? registry.tools.all().find((t) => t.itemId === current.itemId)
      : undefined;
    const currentBroken = current && (current.durability ?? 0) <= 0;
    const currentScore =
      current && currentToolDef && !currentBroken
        ? scoreToolInstance(current, currentToolDef, registry)
        : -1;

    const candidates: {
      score: number;
      inst: ItemInstance;
      source: 'inventory' | 'bank';
      toolDef: NonNullable<typeof currentToolDef>;
    }[] = [];

    const scanTools = (list: ItemInstance[], source: 'inventory' | 'bank') => {
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        if (inst.locked || inst.legacyClamped === true) continue;
        const itemDef = registry.items.get(inst.itemId);
        if (!itemDef || itemDef.kind !== 'tool') continue;
        if (getItemEquipDomain(itemDef, registry) !== 'lifeskill') continue;
        const tDef = registry.tools.all().find((t) => t.itemId === itemDef.id);
        if (!tDef || tDef.toolType !== toolType) continue;
        if ((inst.durability ?? tDef.maxDurability) <= 0) continue;
        const score = scoreToolInstance(inst, tDef, registry);
        candidates.push({ score, inst, source, toolDef: tDef });
      }
    };

    scanTools(character.inventory, 'inventory');
    scanTools(state.sharedBank.items, 'bank');
    if (candidates.length === 0) continue;
    candidates.sort((a, b) => compareCandidateTieBreak(a, b, registry));
    const best = candidates[0];
    if (currentScore >= 0 && best.score <= currentScore + 1e-6) continue;
    if (isToolTypeLockedByActiveOrPassive(character, toolType)) {
      deferredToolCount += 1;
      continue;
    }

    const srcList = best.source === 'bank' ? state.sharedBank.items : character.inventory;
    const srcIdx = srcList.findIndex((i) => i.instanceId === best.inst.instanceId);
    if (srcIdx < 0) continue;
    const chosen = srcList[srcIdx];
    const tookWholeStack = chosen.quantity <= 1;
    if (tookWholeStack) srcList.splice(srcIdx, 1);
    else chosen.quantity -= 1;

    const maxDur =
      chosen.maxDurability ??
      Math.max(
        1,
        Math.round(
          best.toolDef.maxDurability * (registry.itemTiers.get(chosen.tier)?.durabilityMult ?? 1)
        )
      );
    character.toolBelt[toolType] = {
      ...chosen,
      equipDomain: 'lifeskill',
      instanceId: tookWholeStack
        ? chosen.instanceId
        : allocateInstanceId(state.account, `inst_${chosen.itemId}_${chosen.tier}`, character.inventory),
      quantity: 1,
      maxDurability: maxDur,
      durability: chosen.durability ?? maxDur,
    };
    if (current) {
      const spill = routeItemWithSpillover({
        state,
        character,
        spec: toSpilloverSpec(current),
        source: 'unequip',
        registry,
        events,
      });
      if (spill.toBank > 0 || spill.toOverflow > 0) spilledCount += 1;
    }
    toolsUpdated += 1;
    slotsChanged.push(`tool:${toolType}`);
    events.push({
      type: 'TOOL_EQUIPPED',
      toolType,
      itemId: chosen.itemId,
      tier: chosen.tier,
    });
  }

  return { toolsUpdated, deferredToolCount, spilledCount, slotsChanged };
}

function isCharacterDoingNonCombatTask(character: CharacterState, registry: ContentRegistry): boolean {
  if (character.activeTask.kind === 'craft') return true;
  if (character.activeTask.kind === 'skill' && character.activeTask.targetId) {
    const act = registry.actions.get(character.activeTask.targetId);
    const skill = act ? registry.skills.get(act.skillId) : undefined;
    if (skill && skill.category !== 'combat') return true;
  }
  return false;
}

/**
 * Unified Loadout Auto-Equip (v1.0.3):
 * - Two-tab isolated equipment maps (`combatEquipment` & `lifeskillEquipment`) synced with active `character.equipment`.
 * - `activate` (default true): when false, optimizes the target tab's stored loadout WITHOUT changing the active domain!
 * - 'combat': equips best combat gear across 12 canonical slots (strict equipDomain === 'combat' | 'universal').
 * - 'lifeskill' (and legacy aliases 'crafting' | 'gathering'): equips best Pathfinder Artisan gear + Tool Belt tools.
 * - 'all' (Auto-Equip All): optimizes BOTH Combat & Lifeskill tabs + all 25 Tool Belt tools and activates the task-relevant domain.
 *
 * Enforces Abyssal mid-run swap lock, alt-equipment isolation, item locks, 0-durability skip, eligibility, and full spillover chain.
 * Emits ONE concise summary on LOADOUT_EQUIPPED for the Activity Feed.
 */
export function autoEquipLoadoutOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  loadout: LoadoutKind;
  activate?: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
}): {
  equippedCount: number;
  combatUpdated: number;
  lifeskillGearUpdated: number;
  toolsUpdated: number;
  deferredToolCount: number;
  spilledCount: number;
  slotsChanged: string[];
  summary: string;
} {
  const { state, character, loadout, registry, events } = params;
  const shouldActivate = params.activate !== false;

  if (isMidRunGearSwapLocked(character)) {
    const summary = 'Gear swap blocked: Abyssal dungeon mid-run swap lock is active.';
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'auto_equip_loadout',
      reason: summary,
    });
    return {
      equippedCount: 0,
      combatUpdated: 0,
      lifeskillGearUpdated: 0,
      toolsUpdated: 0,
      deferredToolCount: 0,
      spilledCount: 0,
      slotsChanged: [],
      summary,
    };
  }

  ensureCharacterLoadoutMapsInPlace(character);
  let activeDomain = getCharacterActiveLoadoutDomain(character);
  let combatUpdated = 0;
  let lifeskillGearUpdated = 0;
  let toolsUpdated = 0;
  let deferredToolCount = 0;
  let spilledCount = 0;
  const slotsChanged: string[] = [];

  if (loadout === 'combat') {
    if (shouldActivate && activeDomain !== 'combat') {
      setActiveLoadoutOnDraft({ state, character, domain: 'combat', registry, events });
      activeDomain = 'combat';
    }
    const targetMap = activeDomain === 'combat' ? character.equipment : character.combatEquipment!;
    const res = equipGearDomainInPlace({
      state,
      character,
      domain: 'combat',
      preferenceHint: 'combat',
      targetEquipmentMap: targetMap,
      registry,
      events,
    });
    if (activeDomain === 'combat') {
      syncActiveEquipmentToDomainMirrorInPlace(character);
    }
    combatUpdated = res.updatedCount;
    spilledCount += res.spilledCount;
    slotsChanged.push(...res.slotsChanged);
  } else if (loadout === 'lifeskill' || loadout === 'crafting' || loadout === 'gathering') {
    if (shouldActivate && activeDomain !== 'lifeskill') {
      setActiveLoadoutOnDraft({ state, character, domain: 'lifeskill', registry, events });
      activeDomain = 'lifeskill';
    }
    const targetMap = activeDomain === 'lifeskill' ? character.equipment : character.lifeskillEquipment!;
    const gearRes = equipGearDomainInPlace({
      state,
      character,
      domain: 'lifeskill',
      preferenceHint: loadout,
      targetEquipmentMap: targetMap,
      registry,
      events,
    });
    if (activeDomain === 'lifeskill') {
      syncActiveEquipmentToDomainMirrorInPlace(character);
    }
    lifeskillGearUpdated = gearRes.updatedCount;
    spilledCount += gearRes.spilledCount;
    slotsChanged.push(...gearRes.slotsChanged);

    const toolFilter =
      loadout === 'gathering' ? 'gathering' : loadout === 'crafting' ? 'crafting' : 'all';
    const toolRes = equipToolBeltInPlace({
      state,
      character,
      toolFilter,
      registry,
      events,
    });
    toolsUpdated = toolRes.toolsUpdated;
    deferredToolCount += toolRes.deferredToolCount;
    spilledCount += toolRes.spilledCount;
    slotsChanged.push(...toolRes.slotsChanged);
  } else {
    // 'all': Auto-Equip All — optimize primary domain + Tool Belt tools
    const preferLifeskill = isCharacterDoingNonCombatTask(character, registry);
    const combatPlan = planDomainSlotMap(state, character, 'combat', 'combat', registry);
    const lifeskillPlan = planDomainSlotMap(state, character, 'lifeskill', 'lifeskill', registry);
    const desiredDomain: 'combat' | 'lifeskill' =
      preferLifeskill || (combatPlan.matchCount === 0 && lifeskillPlan.matchCount > 0)
        ? 'lifeskill'
        : 'combat';

    if (shouldActivate && activeDomain !== desiredDomain) {
      setActiveLoadoutOnDraft({ state, character, domain: desiredDomain, registry, events });
      activeDomain = desiredDomain;
    }

    const gearRes = equipGearDomainInPlace({
      state,
      character,
      domain: activeDomain,
      preferenceHint: activeDomain,
      targetEquipmentMap: character.equipment,
      registry,
      events,
    });
    syncActiveEquipmentToDomainMirrorInPlace(character);
    if (activeDomain === 'combat') {
      combatUpdated = gearRes.updatedCount;
    } else {
      lifeskillGearUpdated = gearRes.updatedCount;
    }
    spilledCount += gearRes.spilledCount;
    slotsChanged.push(...gearRes.slotsChanged);

    const toolRes = equipToolBeltInPlace({
      state,
      character,
      toolFilter: 'all',
      registry,
      events,
    });
    toolsUpdated = toolRes.toolsUpdated;
    deferredToolCount += toolRes.deferredToolCount;
    spilledCount += toolRes.spilledCount;
    slotsChanged.push(...toolRes.slotsChanged);
  }

  const equippedCount = combatUpdated + lifeskillGearUpdated + toolsUpdated;
  if (equippedCount > 0) {
    syncCharacterMaxHp(character, registry);
  }

  // Persist unified loadout config snapshot cleanly on character
  const combatSlotItemIds: Record<string, string | null> = {};
  const lifeskillSlotItemIds: Record<string, string | null> = {};
  const toolSlotItemIds: Record<string, string | null> = {};
  for (const slot of EQUIP_SLOTS) {
    combatSlotItemIds[slot] = character.combatEquipment?.[slot]?.itemId ?? null;
    lifeskillSlotItemIds[slot] = character.lifeskillEquipment?.[slot]?.itemId ?? null;
  }
  for (const t of TOOL_BELT_SLOTS) {
    toolSlotItemIds[t] = character.toolBelt[t]?.itemId ?? null;
  }
  character.loadoutConfig = {
    activeDomain,
    combatSlotItemIds,
    lifeskillSlotItemIds,
    toolSlotItemIds,
    lastUpdatedTick: state.totalTicks,
  };

  // Build ONE concise summary string
  const suffixParts: string[] = [];
  if (deferredToolCount > 0) suffixParts.push(`${deferredToolCount} deferred`);
  if (spilledCount > 0) suffixParts.push(`${spilledCount} stored to bank`);
  const suffix = suffixParts.length > 0 ? `, ${suffixParts.join(', ')}` : '';

  let summary: string;
  if (loadout === 'all') {
    summary = `Auto-Equip All: Combat ${combatUpdated} slots + Lifeskill ${lifeskillGearUpdated} gear + ${toolsUpdated} tools updated${suffix}`;
  } else if (loadout === 'combat') {
    summary =
      combatUpdated > 0
        ? `Combat Loadout: ${combatUpdated} slot(s) updated${suffix}`
        : `Combat Loadout: already optimal (0 changes)${suffix}`;
    if (character.subclassId) {
      const combatMap = activeDomain === 'combat' ? character.equipment : character.combatEquipment;
      let hasSubclassPiece = false;
      let hasBaseClassPiece = false;
      for (const inst of Object.values(combatMap ?? {})) {
        if (!inst) continue;
        const d = registry.items.get(inst.itemId);
        if (!d) continue;
        if (d.tags.includes(character.subclassId)) hasSubclassPiece = true;
        const sd = d.setId ? registry.sets.get(d.setId) : undefined;
        if (sd?.classId === character.classId) hasBaseClassPiece = true;
      }
      if (!hasSubclassPiece && hasBaseClassPiece) {
        appendActivityFeedEntry(
          state.account,
          `No subclass-specific gear found for ${character.subclassId}; using matching Base Class (${character.classId}) set gear.`
        );
      }
    }
  } else {
    summary =
      lifeskillGearUpdated > 0 || toolsUpdated > 0
        ? `Lifeskill Loadout: ${lifeskillGearUpdated} gear + ${toolsUpdated} tools updated${suffix}`
        : `Lifeskill Loadout: already optimal (0 changes)${suffix}`;
  }

  events.push({
    type: 'LOADOUT_EQUIPPED',
    loadout,
    equippedCount,
    slotsChanged,
    combatUpdated,
    lifeskillGearUpdated,
    toolsUpdated,
    deferredCount: deferredToolCount,
    spilledCount,
    summary,
  });

  return {
    equippedCount,
    combatUpdated,
    lifeskillGearUpdated,
    toolsUpdated,
    deferredToolCount,
    spilledCount,
    slotsChanged,
    summary,
  };
}

// ============================================================================
// v1.1.0 PART 6: MISC / LEGACY GEAR DRY-RUN SALVAGE PREVIEW & EXECUTOR
// Strictly read-only preview; skips equipped, Heirloom Vault, locked, and quest items.
// ============================================================================

export interface LegacyGearSalvagePreview {
  eligibleCount: number;
  eligibleInstanceIds: string[];
  estimatedGold: number;
  estimatedMaterials: { itemId: ContentId; quantity: number }[];
  skippedLocked: number;
  skippedHeirloom: number;
  skippedQuest: number;
}

function getActiveEquippedInstanceIds(character: CharacterState): Set<string> {
  const ids = new Set<string>();
  const addMap = (m: Record<string, ItemInstance | null | undefined> | undefined) => {
    if (!m) return;
    for (const inst of Object.values(m)) {
      if (inst?.instanceId) ids.add(inst.instanceId);
    }
  };
  addMap(character.equipment);
  addMap(character.combatEquipment);
  addMap(character.lifeskillEquipment);
  addMap(character.toolBelt);
  return ids;
}

function isLegacySalvageQuestItem(def: ItemDef | undefined): boolean {
  if (!def) return false;
  if (def.kind === 'quest') return true;
  return def.tags.includes('quest') || def.tags.includes('quest_item');
}

function estimateLegacySalvageGoldForItem(
  inst: ItemInstance,
  def: ItemDef,
  registry: ContentRegistry
): number {
  const tierIdx = getItemTierIndex(def, registry);
  const rank = getTierRank(inst.tier, registry);
  const qty = Math.max(1, Math.floor(inst.quantity));
  const unitGold = Math.max(5, Math.round(15 * Math.pow(1.28, tierIdx - 1) * (1 + rank * 0.15)));
  return unitGold * qty;
}

export function previewLegacyGearSalvage(
  state: SaveState,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): LegacyGearSalvagePreview {
  const equippedIds = getActiveEquippedInstanceIds(character);
  const heirloomIds = new Set<string>(
    (state.account.heirloomVault?.items ?? []).map((h) => h.instanceId)
  );
  const eligibleInstanceIds: string[] = [];
  const matTotals = new Map<ContentId, number>();
  let estimatedGold = 0;
  let skippedLocked = 0;
  let skippedHeirloom = 0;
  let skippedQuest = 0;

  for (const inst of character.inventory) {
    if (inst.legacyClamped !== true) continue;
    if (equippedIds.has(inst.instanceId)) continue;
    if (inst.isHeirloom || heirloomIds.has(inst.instanceId)) {
      skippedHeirloom += 1;
      continue;
    }
    if (inst.locked) {
      skippedLocked += 1;
      continue;
    }
    const def = registry.items.get(inst.itemId);
    if (!def || isLegacySalvageQuestItem(def)) {
      skippedQuest += 1;
      continue;
    }

    eligibleInstanceIds.push(inst.instanceId);
    estimatedGold += estimateLegacySalvageGoldForItem(inst, def, registry);

    const salvOut = computeSalvageOutputs(def, inst.tier, registry);
    const qty = Math.max(1, Math.floor(inst.quantity));
    if (salvOut.returnedItems.length > 0) {
      for (const r of salvOut.returnedItems) {
        matTotals.set(r.itemId, (matTotals.get(r.itemId) ?? 0) + r.quantity * qty);
      }
    } else {
      const tierIdx = getItemTierIndex(def, registry);
      const fallbackMatId = `item_ingot_t${Math.max(1, Math.min(12, tierIdx))}`;
      if (registry.items.get(fallbackMatId)) {
        matTotals.set(fallbackMatId, (matTotals.get(fallbackMatId) ?? 0) + qty);
      }
    }
  }

  const estimatedMaterials = Array.from(matTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([itemId, quantity]) => ({ itemId, quantity }));

  return {
    eligibleCount: eligibleInstanceIds.length,
    eligibleInstanceIds,
    estimatedGold,
    estimatedMaterials,
    skippedLocked,
    skippedHeirloom,
    skippedQuest,
  };
}

export function salvageAllLegacyGearOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  registry: ContentRegistry;
  events: SimEvent[];
}): { salvagedCount: number; goldGranted: number; materialsGranted: { itemId: ContentId; quantity: number }[] } {
  const { state, character, registry, events } = params;
  const preview = previewLegacyGearSalvage(state, character, registry);
  if (preview.eligibleCount === 0) {
    return { salvagedCount: 0, goldGranted: 0, materialsGranted: [] };
  }

  const removeSet = new Set<string>(preview.eligibleInstanceIds);
  const removedItems: ItemInstance[] = [];
  character.inventory = character.inventory.filter((inst) => {
    if (removeSet.has(inst.instanceId)) {
      removedItems.push(inst);
      return false;
    }
    return true;
  });

  character.carriedGold = Math.max(0, Math.floor((character.carriedGold ?? 0) + preview.estimatedGold));
  events.push({
    type: 'BULK_SALVAGED',
    source: 'inventory',
    itemCount: removedItems.length,
    stackCount: removedItems.length,
    xpGained: 0,
    returnedCount: preview.estimatedMaterials.reduce((s, m) => s + m.quantity, 0),
  });

  for (const mat of preview.estimatedMaterials) {
    const def = registry.items.get(mat.itemId);
    const tier: ItemTierId = getCanonicalRarityForItem(mat.itemId, 'common', def);
    routeItemWithSpillover({
      state,
      character,
      spec: {
        itemId: mat.itemId,
        tier,
        quantity: mat.quantity,
      },
      source: 'salvage',
      registry,
      events,
    });
  }

  appendActivityFeedEntry(
    state.account,
    `Salvaged ${removedItems.length} legacy item(s) for ${preview.estimatedGold.toLocaleString()}g and ${preview.estimatedMaterials.reduce((s, m) => s + m.quantity, 0)} material(s).`
  );

  return {
    salvagedCount: removedItems.length,
    goldGranted: preview.estimatedGold,
    materialsGranted: preview.estimatedMaterials,
  };
}

