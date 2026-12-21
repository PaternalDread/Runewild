import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  ActionSnapshot,
  CharacterState,
  ContentId,
  ItemAffixRoll,
  ItemDef,
  ItemInstance,
  ItemTierId,
  RecipeDef,
  RngStateTuple,
  SaveState,
  SimEvent,
} from '../types/schema';
import {
  RARITY_RULES,
  computeItemRepairGoldCost,
  getCanonicalRarityForItem,
  getSlotWeightForItem,
} from './v100Formulas';
import {
  addItemToContainerWithCap,
  allocateInstanceId,
  canFitAfterConsuming,
  canFitItemsInContainer,
  getCharacterMaxInventorySlots,
  type IncomingItemSpec,
} from './inventoryRules';
import {
  computeQualityScore,
  findEquippedTool,
  getMilestoneQsBonus,
  getStationQsBonus,
  getStationSpeedBonusPct,
  getTierRank,
  rollCraftedItemTier,
} from './itemTiers';
import { nextFloatInPlace } from './rng';
import {
  addItemToInventory,
  checkMilestonesForSkill,
  computeEffectiveDurationTicks,
  computeSkillBonuses,
  consumeCombinedInputs,
  hasCombinedInputs,
} from './skills';
import { recordSalvageStatInPlace } from './stats';
import { applyXpGainInPlace, getEffectiveMasteryLevel } from './xp';
import { grantAccountXpOnDraft, hasRecipeCurrencyCosts } from './endgame';
import { evaluateAccountRarityGate, evaluateConsumableWtGate } from './worldTierRules';

export {
  computeQualityScore,
  findEquippedTool,
  getMilestoneQsBonus,
  getStationQsBonus,
  getTierRank,
  rollCraftedItemTier,
};

export interface RecipeBlockingStatus {
  canCraft: boolean;
  missingLevel: boolean;
  requiredLevel: number;
  missingStation: boolean;
  requiredStationId?: ContentId;
  requiredStationTier?: number;
  currentStationTier: number;
  missingTool: boolean;
  requiredToolType?: string;
  requiredToolTier?: number;
  currentToolTier: number;
  missingInputs: boolean;
  missingCurrency?: boolean;
  missingWorldTier?: boolean;
  requiredWorldTier?: number;
  wtLockBadge?: string;
  inventoryFull: boolean;
  blockingReason?: string;
}

export const CRAFTABLE_TARGET_TIERS: readonly ItemTierId[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'artifact',
  'transcendent',
] as const;

export const TARGET_TIER_MATERIAL_MULTIPLIER: Record<ItemTierId, number> = {
  poor: 1,
  common: 1,
  uncommon: 1.5,
  rare: 2,
  epic: 3,
  artifact: 4,
  transcendent: 6,
};

export interface TargetTierCraftPreview {
  targetTier: ItemTierId;
  eligible: boolean;
  canCraft: boolean;
  materialMultiplier: number;
  effectiveInputs: { itemId: ContentId; quantity: number }[];
  missingReason?: string;
  fixedRarityLock?: ItemTierId;
  requiredWorldTier?: number;
  wtLockBadge?: string;
}

export function scaleRecipeInputsForTargetTier(
  recipe: RecipeDef,
  targetTier?: ItemTierId
): { itemId: ContentId; quantity: number }[] {
  const mult = targetTier ? (TARGET_TIER_MATERIAL_MULTIPLIER[targetTier] ?? 1) : 1;
  if (mult <= 1) {
    return recipe.inputs.map((inp) => ({ itemId: inp.itemId, quantity: inp.quantity }));
  }
  return recipe.inputs.map((inp) => ({
    itemId: inp.itemId,
    quantity: Math.max(inp.quantity, Math.ceil(inp.quantity * mult)),
  }));
}

export function getEligibleTargetCraftTiers(
  recipe: RecipeDef,
  registry: ContentRegistry = contentRegistry,
  account?: AccountState
): ItemTierId[] {
  const primaryOut = recipe.outputs[0];
  if (!primaryOut) return ['common'];
  const outDef = registry.items.get(primaryOut.itemId);
  if (!outDef) return ['common'];

  // Fixed-rarity unique items strictly lock to their canonical rarity
  if (outDef.fixedRarity) {
    return [getCanonicalRarityForItem(outDef.id, outDef.fixedRarity, outDef)];
  }
  const canonicalCheck = getCanonicalRarityForItem(outDef.id, 'common', outDef);
  if (canonicalCheck !== 'common') {
    return [canonicalCheck];
  }

  const matDef = outDef.materialId ? registry.materials.get(outDef.materialId) : undefined;
  const materialCeilingRank = matDef
    ? getTierRank(matDef.maxItemTierCeiling ?? 'epic', registry)
    : getTierRank(recipe.allowsHighTierCraft ? 'transcendent' : 'epic', registry);
  const maxAllowedRank = recipe.allowsHighTierCraft
    ? materialCeilingRank
    : Math.min(materialCeilingRank, getTierRank('epic', registry));

  const eligible: ItemTierId[] = [];
  for (const tier of CRAFTABLE_TARGET_TIERS) {
    if (!RARITY_RULES[tier]?.craftable) continue;
    const rank = getTierRank(tier, registry);
    if (rank <= maxAllowedRank) {
      if (account && !evaluateAccountRarityGate(account, tier, 'craft', outDef.kind).allowed) {
        continue;
      }
      eligible.push(tier);
    }
  }
  return eligible.length > 0 ? eligible : ['common'];
}

export function computeTargetTierCraftPreview(params: {
  recipe: RecipeDef;
  targetTier?: ItemTierId;
  character: CharacterState;
  account?: AccountState;
  bankItems?: readonly ItemInstance[];
  registry?: ContentRegistry;
}): TargetTierCraftPreview {
  const registry = params.registry ?? contentRegistry;
  const { recipe, character, account, bankItems } = params;
  const primaryOut = recipe.outputs[0];
  const outDef = primaryOut ? registry.items.get(primaryOut.itemId) : undefined;
  const eligibleTiers = getEligibleTargetCraftTiers(recipe, registry);

  if (outDef?.fixedRarity) {
    const lockedTier = getCanonicalRarityForItem(outDef.id, outDef.fixedRarity, outDef);
    const effectiveInputs = recipe.inputs.map((i) => ({ ...i }));
    const hasMats = hasCombinedInputs(character.inventory, bankItems, effectiveInputs);
    const requestedOk = !params.targetTier || params.targetTier === lockedTier;
    if (outDef.kind === 'consumable') {
      const consGate = account
        ? evaluateConsumableWtGate(account, outDef, 'craft')
        : { allowed: true as const, requiredWT: 1, unlockedWT: 1, badgeLabel: undefined, tooltipReason: undefined };
      return {
        targetTier: lockedTier,
        eligible: requestedOk && consGate.allowed,
        canCraft: requestedOk && consGate.allowed && hasMats,
        materialMultiplier: 1,
        effectiveInputs,
        fixedRarityLock: lockedTier,
        requiredWorldTier: consGate.requiredWT > 1 ? consGate.requiredWT : undefined,
        wtLockBadge: !consGate.allowed ? consGate.badgeLabel : undefined,
        missingReason: !requestedOk
          ? `Fixed rarity locked to ${lockedTier}`
          : !consGate.allowed
            ? consGate.tooltipReason
            : !hasMats
              ? 'Missing required materials'
              : undefined,
      };
    }
    const wtGate = account
      ? evaluateAccountRarityGate(account, lockedTier, 'craft', outDef.kind)
      : { allowed: true as const, requiredWT: 1, tooltipReason: undefined };
    return {
      targetTier: lockedTier,
      eligible: requestedOk && wtGate.allowed,
      canCraft: requestedOk && wtGate.allowed && hasMats,
      materialMultiplier: 1,
      effectiveInputs,
      fixedRarityLock: lockedTier,
      requiredWorldTier: wtGate.requiredWT > 1 ? wtGate.requiredWT : undefined,
      wtLockBadge: !wtGate.allowed ? `Requires WT ${wtGate.requiredWT}` : undefined,
      missingReason: !requestedOk
        ? `Fixed rarity locked to ${lockedTier}`
        : !wtGate.allowed
          ? wtGate.tooltipReason
          : !hasMats
            ? 'Missing required materials'
            : undefined,
    };
  }

  const resolvedTier: ItemTierId = params.targetTier ?? 'common';
  if (resolvedTier === 'poor' || !RARITY_RULES[resolvedTier]?.craftable) {
    return {
      targetTier: resolvedTier,
      eligible: false,
      canCraft: false,
      materialMultiplier: 1,
      effectiveInputs: recipe.inputs.map((i) => ({ ...i })),
      missingReason: 'Poor rarity cannot be crafted',
    };
  }

  if (account) {
    const wtGate = evaluateAccountRarityGate(account, resolvedTier, 'craft', outDef?.kind);
    if (!wtGate.allowed) {
      return {
        targetTier: resolvedTier,
        eligible: false,
        canCraft: false,
        materialMultiplier: TARGET_TIER_MATERIAL_MULTIPLIER[resolvedTier] ?? 1,
        effectiveInputs: scaleRecipeInputsForTargetTier(recipe, resolvedTier),
        requiredWorldTier: wtGate.requiredWT,
        wtLockBadge: `Requires WT ${wtGate.requiredWT}`,
        missingReason: wtGate.tooltipReason,
      };
    }
  }

  if (!eligibleTiers.includes(resolvedTier)) {
    return {
      targetTier: resolvedTier,
      eligible: false,
      canCraft: false,
      materialMultiplier: TARGET_TIER_MATERIAL_MULTIPLIER[resolvedTier] ?? 1,
      effectiveInputs: scaleRecipeInputsForTargetTier(recipe, resolvedTier),
      missingReason: `Exceeds recipe/material rarity ceiling (${eligibleTiers[eligibleTiers.length - 1]})`,
    };
  }

  const effectiveInputs = scaleRecipeInputsForTargetTier(recipe, params.targetTier);
  const hasMats = hasCombinedInputs(character.inventory, bankItems, effectiveInputs);
  return {
    targetTier: resolvedTier,
    eligible: true,
    canCraft: hasMats,
    materialMultiplier: params.targetTier ? (TARGET_TIER_MATERIAL_MULTIPLIER[resolvedTier] ?? 1) : 1,
    effectiveInputs,
    missingReason: hasMats ? undefined : 'Missing required materials for target rarity',
  };
}

export function getRecipeBlockingStatus(
  recipe: RecipeDef,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry = contentRegistry,
  bankItems?: readonly ItemInstance[],
  bankMaxSlots?: number,
  targetTier?: ItemTierId
): RecipeBlockingStatus {
  const skillLevel = character.skills[recipe.skillId]?.level ?? 1;
  const missingLevel = skillLevel < recipe.levelReq;

  const currentStationTier = recipe.stationReq
    ? account.workshopStations[recipe.stationReq.stationId] ?? 0
    : 0;
  const missingStation = !!recipe.stationReq && currentStationTier < recipe.stationReq.minTier;

  const equippedTool = recipe.toolReq
    ? findEquippedTool(character, recipe.toolReq.toolType, registry)
    : null;
  const currentToolTier = equippedTool?.toolDef.tier ?? 0;
  const missingTool = !!recipe.toolReq && currentToolTier < recipe.toolReq.minTier;

  const primaryOutDef = recipe.outputs[0]
    ? registry.items.get(recipe.outputs[0].itemId)
    : undefined;
  const consumableWtGate =
    primaryOutDef?.kind === 'consumable'
      ? evaluateConsumableWtGate(account, primaryOutDef, 'craft')
      : null;
  const effectiveRarityForGate: ItemTierId | undefined =
    targetTier ??
    (primaryOutDef?.fixedRarity
      ? getCanonicalRarityForItem(primaryOutDef.id, primaryOutDef.fixedRarity, primaryOutDef)
      : undefined);
  const rarityWtGate =
    effectiveRarityForGate && primaryOutDef?.kind !== 'consumable'
      ? evaluateAccountRarityGate(account, effectiveRarityForGate, 'craft', primaryOutDef?.kind)
      : null;

  const missingConsumableWt = Boolean(consumableWtGate && !consumableWtGate.allowed);
  const missingRarityWt = Boolean(rarityWtGate && !rarityWtGate.allowed);
  const missingWorldTier = missingConsumableWt || missingRarityWt;
  const requiredWorldTierNum = Math.max(
    consumableWtGate?.requiredWT ?? 1,
    rarityWtGate?.requiredWT ?? 1
  );
  const resolvedWtLockBadge = missingWorldTier
    ? (missingRarityWt
        ? `Requires WT ${rarityWtGate?.requiredWT ?? requiredWorldTierNum}`
        : consumableWtGate?.badgeLabel ?? `Requires WT ${requiredWorldTierNum}`)
    : undefined;

  const tierPreview = targetTier
    ? computeTargetTierCraftPreview({ recipe, targetTier, character, account, bankItems, registry })
    : null;
  const effectiveInputs = tierPreview ? tierPreview.effectiveInputs : recipe.inputs;
  const invalidTargetTier = Boolean(tierPreview && !tierPreview.eligible && !missingRarityWt);

  const missingInputs = !hasCombinedInputs(character.inventory, bankItems, effectiveInputs);

  // Only inputs physically in carried inventory free up carried bag slots
  const invConsumedInputs = effectiveInputs
    .map((req) => {
      let inInv = 0;
      for (let i = 0; i < character.inventory.length; i++) {
        if (character.inventory[i].itemId === req.itemId) {
          inInv += character.inventory[i].quantity;
        }
      }
      return { itemId: req.itemId, quantity: Math.min(inInv, req.quantity) };
    })
    .filter((i) => i.quantity > 0);

  const maxInvSlots = getCharacterMaxInventorySlots(character);
  const outputTierPreview: ItemTierId = targetTier && !invalidTargetTier ? targetTier : 'common';

  // Atomic capacity pre-check: succeeds if outputs fit in Carried Bag (after consuming bag inputs)
  // OR spill cleanly into Shared Account Bank (when bankItems + bankMaxSlots are available).
  const worstCaseOutputs: IncomingItemSpec[] = [
    ...recipe.outputs.map((o) => ({
      itemId: o.itemId,
      tier: outputTierPreview,
      quantity: o.maxQty,
    })),
    ...recipe.byproducts.map((b) => ({
      itemId: b.itemId,
      tier: 'common' as ItemTierId,
      quantity: b.quantity,
    })),
  ];
  const fitsCarried = canFitAfterConsuming(
    character.inventory,
    invConsumedInputs,
    worstCaseOutputs,
    maxInvSlots,
    registry
  );
  const fitsBank =
    !fitsCarried &&
    bankItems !== undefined &&
    bankMaxSlots !== undefined &&
    canFitItemsInContainer(bankItems, worstCaseOutputs, bankMaxSlots, registry);
  const inventoryFull = !fitsCarried && !fitsBank;

  const missingCurrency = !hasRecipeCurrencyCosts(recipe, account);

  let blockingReason: string | undefined;
  if (missingWorldTier) {
    blockingReason =
      (missingRarityWt ? rarityWtGate?.tooltipReason : consumableWtGate?.tooltipReason) ??
      resolvedWtLockBadge ??
      `Requires WT ${requiredWorldTierNum}`;
  } else if (missingLevel) blockingReason = `Requires ${recipe.skillId} Lv ${recipe.levelReq}`;
  else if (missingStation) blockingReason = `Requires station tier ${recipe.stationReq?.minTier}`;
  else if (missingTool) blockingReason = `Requires T${recipe.toolReq?.minTier} ${recipe.toolReq?.toolType}`;
  else if (invalidTargetTier) blockingReason = tierPreview?.missingReason ?? 'Invalid target rarity';
  else if (missingInputs) blockingReason = 'Missing required materials';
  else if (missingCurrency) blockingReason = 'Insufficient Resonance or Relic Shards';
  else if (inventoryFull) {
    blockingReason =
      bankMaxSlots !== undefined
        ? `Inventory & Shared Bank Full (${character.inventory.length}/${maxInvSlots})`
        : `Inventory Full (${character.inventory.length}/${maxInvSlots})`;
  }

  return {
    canCraft:
      !missingWorldTier &&
      !missingLevel &&
      !missingStation &&
      !missingTool &&
      !invalidTargetTier &&
      !missingInputs &&
      !missingCurrency &&
      !inventoryFull,
    missingLevel,
    requiredLevel: recipe.levelReq,
    missingStation,
    requiredStationId: recipe.stationReq?.stationId,
    requiredStationTier: recipe.stationReq?.minTier,
    currentStationTier,
    missingTool,
    requiredToolType: recipe.toolReq?.toolType,
    requiredToolTier: recipe.toolReq?.minTier,
    currentToolTier,
    missingInputs,
    missingCurrency,
    missingWorldTier,
    requiredWorldTier: requiredWorldTierNum > 1 ? requiredWorldTierNum : undefined,
    wtLockBadge: resolvedWtLockBadge,
    inventoryFull,
    blockingReason,
  };
}

export function getDefaultToolTypeForSkill(skillId: ContentId): string | undefined {
  switch (skillId) {
    case 'woodcutting':
      return 'axe';
    case 'mining':
      return 'pickaxe';
    case 'quarrying':
    case 'spelunking':
      return 'chisel';
    case 'fishing':
      return 'rod';
    case 'farming':
    case 'foraging':
      return 'hoe';
    case 'ranching':
    case 'weaving':
    case 'tailoring':
      return 'shears';
    case 'herbalism':
      return 'sickle';
    case 'hunting':
    case 'butchery':
    case 'tanning':
    case 'leatherworking':
    case 'fletching':
      return 'knife';
    case 'trapping':
      return 'snare';
    case 'scavenging':
    case 'salvaging':
      return 'crowbar';
    case 'insect_catching':
    case 'diving':
      return 'net';
    case 'beekeeping':
      return 'smoker';
    case 'smelting':
      return 'tongs';
    case 'smithing':
      return 'hammer';
    case 'cooking':
      return 'spit';
    case 'carpentry':
      return 'saw';
    case 'milling':
    case 'baking':
    case 'brewing':
    case 'herblore':
      return 'mortar';
    default:
      return undefined;
  }
}

export function createRecipeSnapshot(params: {
  recipe: RecipeDef;
  character: CharacterState;
  account: AccountState;
  avgInputTierRank: number;
  minInputTierRank?: number;
  maxInputTierRank?: number;
  targetTier?: ItemTierId;
  registry?: ContentRegistry;
}): ActionSnapshot {
  const reg = params.registry ?? contentRegistry;
  const { recipe, character, account, avgInputTierRank, minInputTierRank, maxInputTierRank, targetTier } = params;
  const masteryId = recipe.masteryId ?? `mast_${recipe.id}`;
  const toolType = recipe.toolReq?.toolType ?? getDefaultToolTypeForSkill(recipe.skillId);
  const equippedTool = toolType ? findEquippedTool(character, toolType, reg) : null;
  const stationTier = recipe.stationReq
    ? account.workshopStations[recipe.stationReq.stationId] ?? 0
    : 0;
  const stationSpeedBonusPct = recipe.stationReq
    ? getStationSpeedBonusPct(recipe.stationReq.stationId, stationTier, reg)
    : 0;
  const skillDef = reg.skills.get(recipe.skillId);

  const bonuses = computeSkillBonuses(
    character,
    account,
    { skillId: recipe.skillId, masteryId, toolType },
    reg
  );
  const durationTicks = computeEffectiveDurationTicks(
    recipe.durationTicks,
    bonuses.speedPct + stationSpeedBonusPct
  );
  const scaledInputs = scaleRecipeInputsForTargetTier(recipe, targetTier);

  return {
    actionId: recipe.id,
    recipeId: recipe.id,
    skillId: recipe.skillId,
    masteryId,
    levelReq: recipe.levelReq,
    durationTicks,
    inputs: scaledInputs,
    outputs: recipe.outputs.map((o) => ({
      itemId: o.itemId,
      minQty: o.minQty,
      maxQty: o.maxQty,
      chance: 1,
    })),
    byproducts: recipe.byproducts.map((b) => ({ ...b })),
    xp: recipe.xp,
    masteryXp: recipe.masteryXp,
    failureChance: recipe.failureChance,
    failureRule: recipe.failureRule
      ? { ...recipe.failureRule }
      : { consumeInputs: true, partialXpRatio: 0.25, toolWearMult: 1 },
    allowsHighTierCraft: recipe.allowsHighTierCraft,
    tierRollWeights: { ...recipe.tierRollWeights },
    targetTier,
    toolType,
    minToolTierReq: recipe.toolReq?.minTier,
    toolTierSnapshot: equippedTool
      ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
      : 0,
    stationTierSnapshot: stationTier,
    avgInputTierRank,
    minInputTierRank,
    maxInputTierRank,
    mechanicType: recipe.mechanicType ?? skillDef?.mechanicType,
    mechanicParams: recipe.mechanicParams ?? skillDef?.mechanicParams,
  };
}

export function getItemTierIndex(
  itemDef: ItemDef,
  registry: ContentRegistry = contentRegistry
): number {
  if (typeof itemDef.tierIndex === 'number' && Number.isFinite(itemDef.tierIndex)) {
    return Math.max(1, Math.min(12, Math.floor(itemDef.tierIndex)));
  }
  if (itemDef.materialId) {
    const mat = registry.materials.get(itemDef.materialId);
    if (mat && typeof mat.tierIndex === 'number') {
      return Math.max(1, Math.min(12, Math.floor(mat.tierIndex)));
    }
  }
  const toolDef = itemDef.kind === 'tool'
    ? registry.tools.all().find((t) => t.itemId === itemDef.id)
    : undefined;
  if (toolDef) {
    return Math.max(1, Math.min(12, Math.floor(toolDef.tier)));
  }
  return 1;
}

const AFFIX_POOL: readonly {
  stat: keyof ItemDef['baseStats'];
  idPrefix: string;
  label: string;
  scale: number;
}[] = [
  { stat: 'attack', idPrefix: 'keen', label: 'Keen Edge', scale: 1.0 },
  { stat: 'strength', idPrefix: 'mighty', label: 'Titan Might', scale: 1.0 },
  { stat: 'defense', idPrefix: 'warded', label: 'Bulwark', scale: 1.0 },
  { stat: 'armor', idPrefix: 'plated', label: 'Ironplate', scale: 1.2 },
  { stat: 'magicPower', idPrefix: 'arcane', label: 'Ley Conduit', scale: 1.0 },
  { stat: 'luck', idPrefix: 'gilded', label: 'Fortune', scale: 0.7 },
  { stat: 'maxHp', idPrefix: 'vital', label: 'Vitality', scale: 3.5 },
];

const CAPSTONE_AFFIX_POOL: readonly {
  stat: keyof ItemDef['baseStats'];
  id: string;
  label: string;
  scale: number;
}[] = [
  { stat: 'attack', id: 'capstone_sovereign_strike', label: 'Sovereign Precision', scale: 1.8 },
  { stat: 'strength', id: 'capstone_worldbreaker', label: 'Worldbreaker Force', scale: 1.8 },
  { stat: 'magicPower', id: 'capstone_ley_ascendance', label: 'Ley Ascendance', scale: 1.8 },
  { stat: 'armor', id: 'capstone_immortal_aegis', label: 'Immortal Aegis', scale: 2.0 },
  { stat: 'maxHp', id: 'capstone_eternal_vigor', label: 'Eternal Vigor', scale: 5.0 },
];

/**
 * Deterministic affix roller obeying canonical v1.0.0 RARITY_RULES:
 * - poor/common: 0 affixes
 * - uncommon: 1 affix
 * - rare: 2 affixes
 * - epic: 3 affixes
 * - artifact: 3 affixes (+15% potency)
 * - transcendent: 4 affixes (+25% potency + unique 4th capstone affix)
 */
export function rollAffixesForItem(
  itemDef: ItemDef,
  rarity: ItemTierId,
  rng: RngStateTuple,
  registry: ContentRegistry = contentRegistry
): ItemAffixRoll[] {
  const rule = RARITY_RULES[rarity];
  if (!rule || rule.affixCount <= 0) return [];
  const tier = getItemTierIndex(itemDef, registry);
  const slotWeight = getSlotWeightForItem(itemDef);
  const baseMagnitude = Math.max(1, Math.round(3 * Math.pow(1.25, tier - 1) * Math.max(0.25, slotWeight) * rule.affixPotencyMult));

  const regularCount = rule.hasCapstoneAffix ? Math.max(0, rule.affixCount - 1) : rule.affixCount;
  const available = [...AFFIX_POOL];
  const result: ItemAffixRoll[] = [];

  for (let i = 0; i < regularCount && available.length > 0; i++) {
    const pickIdx = Math.floor(nextFloatInPlace(rng) * available.length);
    const chosen = available.splice(pickIdx, 1)[0];
    const variance = 0.85 + nextFloatInPlace(rng) * 0.3;
    const value = Math.max(1, Math.round(baseMagnitude * chosen.scale * variance));
    result.push({
      id: `affix_${chosen.idPrefix}_t${tier}`,
      stat: chosen.stat,
      value,
      isCapstone: false,
    });
  }

  if (rule.hasCapstoneAffix) {
    const capIdx = Math.floor(nextFloatInPlace(rng) * CAPSTONE_AFFIX_POOL.length);
    const cap = CAPSTONE_AFFIX_POOL[capIdx];
    const value = Math.max(2, Math.round(baseMagnitude * cap.scale * 1.15));
    result.push({
      id: cap.id,
      stat: cap.stat,
      value,
      isCapstone: true,
    });
  }

  return result;
}

export function computeRepairCost(
  itemDef: ItemDef,
  inst: ItemInstance,
  mode: 'workshop' | 'field_kit' = 'workshop',
  registry: ContentRegistry = contentRegistry
): {
  needed: number;
  goldCost: number;
  materialItemId?: ContentId;
  materialQty: number;
  fieldFailChance: number;
} {
  const maxDur = inst.maxDurability ?? itemDef.baseDurability;
  const curDur = inst.durability ?? maxDur;
  const needed = Math.max(0, maxDur - curDur);
  if (needed === 0 || maxDur <= 0) {
    return { needed: 0, goldCost: 0, materialQty: 0, fieldFailChance: 0 };
  }
  const rule = itemDef.repairCost ?? {
    goldPerDurability: 0.5,
    fieldFailChance: 0.15,
  };
  const tier = getItemTierIndex(itemDef, registry);
  const slotWeight = getSlotWeightForItem(itemDef);
  const missingPct = needed / maxDur;
  const baseGold = computeItemRepairGoldCost({
    tier,
    rarity: inst.tier,
    slotWeight,
    missingDurabilityPct: missingPct,
  });
  const goldCost = Math.max(
    1,
    Math.round(baseGold * (mode === 'field_kit' ? 0.6 : 1))
  );
  return {
    needed,
    goldCost,
    materialItemId: mode === 'workshop' ? rule.materialItemId : undefined,
    materialQty: mode === 'workshop' ? rule.materialQty ?? 0 : 0,
    fieldFailChance: mode === 'field_kit' ? rule.fieldFailChance ?? 0.15 : 0,
  };
}

export const SALVAGING_SKILL_ID: ContentId = 'salvaging';

const SALVAGE_RARITY_XP_MULT: Record<ItemTierId, number> = {
  poor: 0.75,
  common: 1,
  uncommon: 1.15,
  rare: 1.35,
  epic: 1.6,
  artifact: 2.0,
  transcendent: 2.5,
};

function resolveEffectiveSalvageLevel(
  itemDef: ItemDef,
  baseRecipe: RecipeDef | undefined,
  registry: ContentRegistry
): number {
  const mat = itemDef.materialId ? registry.materials.get(itemDef.materialId) : undefined;
  const matLevel = mat ? mat.levelBand[0] : 1;
  const reqLevel = itemDef.requiredSkillLevels?.reduce((max, r) => Math.max(max, r.level), 1) ?? 1;
  const tierLevel = itemDef.tierIndex ? Math.max(1, (itemDef.tierIndex - 1) * 15 + 1) : 1;
  const recipeLevel = baseRecipe?.levelReq ?? 1;
  return Math.max(1, reqLevel, tierLevel, recipeLevel, matLevel);
}

export function resolveSalvageActionMasteryId(
  itemDef: ItemDef,
  _tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): ContentId {
  const baseRecipe = registry.recipes.forItem(itemDef.id)[0];
  const effectiveLevel = resolveEffectiveSalvageLevel(itemDef, baseRecipe, registry);
  const actions = [...registry.actions.bySkill(SALVAGING_SKILL_ID)].sort(
    (a, b) => a.levelReq - b.levelReq
  );
  if (actions.length === 0) return 'mast_act_salvage_wagons';
  let chosen = actions[0];
  for (let i = 0; i < actions.length; i++) {
    if (actions[i].levelReq <= effectiveLevel) {
      chosen = actions[i];
    } else {
      break;
    }
  }
  return chosen.masteryId;
}

export function computeSalvageOutputs(
  itemDef: ItemDef,
  tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): {
  returnedItems: { itemId: ContentId; quantity: number }[];
  xpGained: number;
  skillId: ContentId;
  masteryId: ContentId;
} {
  const tierDef = registry.itemTiers.get(tierId);
  const ratio = itemDef.salvageYieldRatio ?? tierDef?.salvageYield ?? 0.5;
  const rarityMult = SALVAGE_RARITY_XP_MULT[tierId] ?? 1;
  const craftingRecipes = registry.recipes.forItem(itemDef.id);
  const baseRecipe = craftingRecipes[0];
  const masteryId = resolveSalvageActionMasteryId(itemDef, tierId, registry);
  const effectiveLevel = resolveEffectiveSalvageLevel(itemDef, baseRecipe, registry);

  if (itemDef.salvageOutputs && itemDef.salvageOutputs.length > 0) {
    const rawXp = baseRecipe
      ? Math.max(6, Math.floor(baseRecipe.xp * 0.35))
      : Math.max(6, Math.round(6 + effectiveLevel * 0.6));
    return {
      returnedItems: itemDef.salvageOutputs.map((o) => ({
        itemId: o.itemId,
        quantity: Math.max(1, Math.floor(o.quantity * (ratio / 0.5))),
      })),
      xpGained: Math.max(5, Math.round(rawXp * rarityMult)),
      skillId: SALVAGING_SKILL_ID,
      masteryId,
    };
  }

  const returnedItems: { itemId: ContentId; quantity: number }[] = [];
  if (baseRecipe) {
    for (const inp of baseRecipe.inputs) {
      const qty = Math.floor(inp.quantity * ratio);
      if (qty > 0) {
        returnedItems.push({ itemId: inp.itemId, quantity: qty });
      }
    }
    if (
      returnedItems.length === 0 &&
      (itemDef.kind === 'equipment' || itemDef.kind === 'tool') &&
      baseRecipe.inputs.length > 0
    ) {
      returnedItems.push({ itemId: baseRecipe.inputs[0].itemId, quantity: 1 });
    }
    return {
      returnedItems,
      xpGained:
        returnedItems.length > 0
          ? Math.max(5, Math.round(Math.max(5, Math.floor(baseRecipe.xp * 0.35)) * rarityMult))
          : 0,
      skillId: SALVAGING_SKILL_ID,
      masteryId,
    };
  }

  if (
    (itemDef.kind === 'equipment' || itemDef.kind === 'tool') &&
    itemDef.baseValue > 0 &&
    !itemDef.noSell &&
    registry.items.get('item_scrap_metal')
  ) {
    const scrapQty = Math.max(1, Math.round(Math.max(1, effectiveLevel / 15) * ratio));
    const rawXp = Math.max(6, Math.round(8 + effectiveLevel * 0.8));
    return {
      returnedItems: [{ itemId: 'item_scrap_metal', quantity: scrapQty }],
      xpGained: Math.max(5, Math.round(rawXp * rarityMult)),
      skillId: SALVAGING_SKILL_ID,
      masteryId,
    };
  }

  return { returnedItems: [], xpGained: 0, skillId: SALVAGING_SKILL_ID, masteryId };
}

export interface SalvageXpPreview {
  skillId: ContentId;
  masteryId: ContentId;
  baseXp: number;
  totalXp: number;
  masteryXp: number;
  xpMult: number;
}

export function resolveSalvageXpPreview(params: {
  itemDef: ItemDef;
  tierId: ItemTierId;
  quantity?: number;
  character?: CharacterState;
  account?: AccountState;
  registry?: ContentRegistry;
}): SalvageXpPreview {
  const registry = params.registry ?? contentRegistry;
  const out = computeSalvageOutputs(params.itemDef, params.tierId, registry);
  if (out.returnedItems.length === 0 || out.xpGained <= 0) {
    return {
      skillId: SALVAGING_SKILL_ID,
      masteryId: out.masteryId,
      baseXp: 0,
      totalXp: 0,
      masteryXp: 0,
      xpMult: 1,
    };
  }

  const qty = Math.max(1, Math.floor(params.quantity ?? 1));
  const baseXp = out.xpGained * qty;
  let xpMult = 1;
  if (params.character && params.account) {
    const bonuses = computeSkillBonuses(
      params.character,
      params.account,
      {
        skillId: SALVAGING_SKILL_ID,
        masteryId: out.masteryId,
        toolType: 'crowbar',
      },
      registry
    );
    xpMult = Math.max(0.1, 1 + bonuses.xpPct / 100);
  }

  const totalXp = Math.max(1, Math.round(baseXp * xpMult));
  const masteryXp = Math.max(1, Math.round(baseXp * 0.6 * xpMult));
  return {
    skillId: SALVAGING_SKILL_ID,
    masteryId: out.masteryId,
    baseXp,
    totalXp,
    masteryXp,
    xpMult,
  };
}

export function applySalvageRewardsOnDraft(params: {
  entries: readonly { itemDef: ItemDef; tierId: ItemTierId; quantity: number }[];
  character: CharacterState;
  account: AccountState;
  state?: SaveState;
  registry?: ContentRegistry;
  events: SimEvent[];
}): {
  skillId: ContentId;
  totalXp: number;
  totalMasteryXp: number;
  masteryXpById: Record<ContentId, number>;
} {
  const { entries, character, account, state, events } = params;
  const registry = params.registry ?? contentRegistry;
  let totalXp = 0;
  let totalMasteryXp = 0;
  const masteryXpById: Record<ContentId, number> = {};

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.quantity <= 0) continue;
    const xpPreview = resolveSalvageXpPreview({
      itemDef: entry.itemDef,
      tierId: entry.tierId,
      quantity: entry.quantity,
      character,
      account,
      registry,
    });
    if (xpPreview.totalXp <= 0) continue;
    totalXp += xpPreview.totalXp;
    totalMasteryXp += xpPreview.masteryXp;
    masteryXpById[xpPreview.masteryId] =
      (masteryXpById[xpPreview.masteryId] ?? 0) + xpPreview.masteryXp;
  }

  const skillDef = registry.skills.get(SALVAGING_SKILL_ID);
  if (skillDef && totalXp > 0) {
    let prog = character.skills[SALVAGING_SKILL_ID];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[SALVAGING_SKILL_ID] = prog;
    }
    const xpRes = applyXpGainInPlace(prog, totalXp, skillDef.xpCurve);
    if (xpRes.leveledUp) {
      events.push({
        type: 'SKILL_LEVELED_UP',
        characterId: character.id,
        skillId: SALVAGING_SKILL_ID,
        oldLevel: xpRes.oldLevel,
        newLevel: xpRes.newLevel,
      });
      checkMilestonesForSkill(SALVAGING_SKILL_ID, xpRes.newLevel, account, registry, events);
      if (state) {
        grantAccountXpOnDraft(state, (xpRes.newLevel - xpRes.oldLevel) * 10, events);
      }
    }
  }

  for (const [masteryId, mXp] of Object.entries(masteryXpById)) {
    const masteryDef = registry.masteries.get(masteryId);
    if (!masteryDef || mXp <= 0) continue;
    let mProg = account.masteryTracks[masteryId];
    if (!mProg) {
      mProg = { level: 0, xp: 0 };
      account.masteryTracks[masteryId] = mProg;
    }
    const mRes = applyXpGainInPlace(mProg, mXp, masteryDef.xpCurve);
    if (mRes.leveledUp) {
      events.push({
        type: 'MASTERY_LEVELED_UP',
        masteryId,
        oldLevel: mRes.oldLevel,
        newLevel: mRes.newLevel,
      });
    }
  }

  return {
    skillId: SALVAGING_SKILL_ID,
    totalXp,
    totalMasteryXp,
    masteryXpById,
  };
}

export function buildOrUpgradeStationOnDraft(params: {
  stationId: ContentId;
  character: CharacterState;
  account: AccountState;
  bankItems?: ItemInstance[];
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { stationId, character, account, bankItems, registry, events } = params;
  const stationDef = registry.stations.get(stationId);
  if (!stationDef) return false;

  const currentTier = account.workshopStations[stationId] ?? 0;
  const nextTierDef = stationDef.tiers.find((t) => t.tier === currentTier + 1);
  if (!nextTierDef) return false;

  if (character.carriedGold < nextTierDef.goldCost) return false;
  if (!hasCombinedInputs(character.inventory, bankItems, nextTierDef.buildCost)) return false;

  character.carriedGold -= nextTierDef.goldCost;
  consumeCombinedInputs(character.inventory, bankItems, nextTierDef.buildCost);

  account.workshopStations[stationId] = nextTierDef.tier;
  events.push({
    type: 'STATION_BUILT',
    stationId,
    tier: nextTierDef.tier,
  });
  return true;
}

export function equipToolOnDraft(params: {
  instanceId: string;
  character: CharacterState;
  account?: AccountState;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { instanceId, character, account, registry, events } = params;
  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = character.inventory[idx];
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef || itemDef.kind !== 'tool') return false;

  const toolDef = registry.tools.all().find((t) => t.itemId === itemDef.id);
  if (!toolDef) return false;

  // Mid-cycle active task safety: prevent downgrading a tool required by the running cycle
  const snap = character.activeTask.kind !== 'idle' ? character.activeTask.actionSnapshot : undefined;
  if (snap && snap.toolType === toolDef.toolType && (snap.minToolTierReq ?? 0) > 0) {
    if (toolDef.tier < (snap.minToolTierReq ?? 0)) {
      return false;
    }
  }

  const maxInvSlots = getCharacterMaxInventorySlots(character);
  const existing = character.toolBelt[toolDef.toolType];
  const willFreeSlot = inst.quantity <= 1;
  if (existing && !willFreeSlot) {
    const canFitReturn = canFitItemsInContainer(
      character.inventory,
      [
        {
          itemId: existing.itemId,
          tier: existing.tier,
          quantity: 1,
          durability: existing.durability,
          maxDurability: existing.maxDurability,
          enchantmentIds: existing.enchantmentIds,
          uniqueEffectId: existing.uniqueEffectId,
          upgradeLevel: existing.upgradeLevel,
          locked: existing.locked,
        },
      ],
      maxInvSlots,
      registry
    );
    if (!canFitReturn) {
      events.push({
        type: 'INVENTORY_FULL_BLOCKED',
        action: 'EQUIP_TOOL',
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

  if (existing) {
    addItemToContainerWithCap({
      items: character.inventory,
      spec: {
        itemId: existing.itemId,
        tier: existing.tier,
        quantity: 1,
        durability: existing.durability,
        maxDurability: existing.maxDurability,
        enchantmentIds: existing.enchantmentIds,
        uniqueEffectId: existing.uniqueEffectId,
        upgradeLevel: existing.upgradeLevel,
        locked: existing.locked,
      },
      maxSlots: maxInvSlots,
      account,
      idPrefix: 'inst',
      registry,
    });
  }

  const maxDur =
    inst.maxDurability ??
    Math.max(
      1,
      Math.round(
        toolDef.maxDurability * (registry.itemTiers.get(inst.tier)?.durabilityMult ?? 1)
      )
    );
  const equippedInst: ItemInstance = {
    ...inst,
    instanceId: willFreeSlot
      ? inst.instanceId
      : allocateInstanceId(account, `inst_${inst.itemId}_${inst.tier}`, character.inventory),
    quantity: 1,
    maxDurability: maxDur,
    durability: inst.durability ?? maxDur,
  };
  character.toolBelt[toolDef.toolType] = equippedInst;

  events.push({
    type: 'TOOL_EQUIPPED',
    toolType: toolDef.toolType,
    itemId: equippedInst.itemId,
    tier: equippedInst.tier,
  });
  return true;
}

export function repairToolOnDraft(params: {
  toolType: string;
  mode: 'workshop' | 'field_kit';
  character: CharacterState;
  bankItems?: ItemInstance[];
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { toolType, mode, character, bankItems, rng, registry, events } = params;
  const inst = character.toolBelt[toolType];
  if (!inst) return false;
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef) return false;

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
    const roll = nextFloatInPlace(rng);
    if (roll < cost.fieldFailChance) {
      succeeded = false;
      restored = Math.max(1, Math.floor(cost.needed * 0.5));
    }
  }

  inst.durability = Math.min(maxDur, (inst.durability ?? 0) + restored);
  events.push({
    type: 'TOOL_REPAIRED',
    toolType,
    itemId: inst.itemId,
    restoredDurability: restored,
    succeeded,
  });
  return true;
}

export function salvageItemOnDraft(params: {
  instanceId: string;
  quantity: number;
  character: CharacterState;
  account: AccountState;
  state?: SaveState;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { instanceId, character, account, state, registry, events } = params;
  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = character.inventory[idx];
  if (inst.locked) return false;
  const qtyToSalvage = Math.max(1, Math.min(inst.quantity, Math.floor(params.quantity || 1)));
  const itemDef = registry.items.get(inst.itemId);
  if (!itemDef) return false;

  const preview = computeSalvageOutputs(itemDef, inst.tier, registry);
  if (preview.returnedItems.length === 0) return false;

  // Atomic capacity pre-check BEFORE deleting salvaged item
  const simulatedInv = character.inventory
    .map((entry, i) =>
      i === idx ? { ...entry, quantity: entry.quantity - qtyToSalvage } : entry
    )
    .filter((entry) => entry.quantity > 0);
  const incomingSpecs: IncomingItemSpec[] = preview.returnedItems.map((ret) => ({
    itemId: ret.itemId,
    tier: inst.tier,
    quantity: ret.quantity * qtyToSalvage,
  }));
  const maxInvSlots = getCharacterMaxInventorySlots(character);
  if (!canFitItemsInContainer(simulatedInv, incomingSpecs, maxInvSlots, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SALVAGE_ITEM',
      reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
    });
    return false;
  }

  if (inst.quantity <= qtyToSalvage) {
    character.inventory.splice(idx, 1);
  } else {
    inst.quantity -= qtyToSalvage;
  }

  const totalReturned: { itemId: ContentId; quantity: number }[] = [];
  for (const ret of preview.returnedItems) {
    const amount = ret.quantity * qtyToSalvage;
    addItemToContainerWithCap({
      items: character.inventory,
      spec: { itemId: ret.itemId, tier: inst.tier, quantity: amount },
      maxSlots: maxInvSlots,
      account,
      idPrefix: 'inst',
      registry,
    });
    totalReturned.push({ itemId: ret.itemId, quantity: amount });
  }

  recordSalvageStatInPlace(account, character, qtyToSalvage);

  const rewards = applySalvageRewardsOnDraft({
    entries: [{ itemDef, tierId: inst.tier, quantity: qtyToSalvage }],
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

export function getMasteryBonusForCraft(
  character: CharacterState,
  account: AccountState,
  skillId: ContentId,
  masteryId: ContentId
): number {
  const skillLevel = character.skills[skillId]?.level ?? 1;
  const earned = account.masteryTracks[masteryId]?.level ?? 0;
  return getEffectiveMasteryLevel(earned, skillLevel);
}
