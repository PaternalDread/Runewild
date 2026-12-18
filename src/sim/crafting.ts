import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  ActionSnapshot,
  CharacterState,
  ContentId,
  ItemDef,
  ItemInstance,
  ItemTierId,
  RecipeDef,
  RngStateTuple,
  SimEvent,
} from '../types/schema';
import {
  BASE_INVENTORY_SLOTS,
  addItemToContainerWithCap,
  allocateInstanceId,
  canFitAfterConsuming,
  canFitItemsInContainer,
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
import { hasRecipeCurrencyCosts } from './endgame';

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
  inventoryFull: boolean;
  blockingReason?: string;
}

export function getRecipeBlockingStatus(
  recipe: RecipeDef,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry = contentRegistry,
  bankItems?: readonly ItemInstance[]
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

  const missingInputs = !hasCombinedInputs(character.inventory, bankItems, recipe.inputs);

  // Only inputs physically in carried inventory free up carried bag slots
  const invConsumedInputs = recipe.inputs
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

  // Atomic capacity pre-check for outputs + byproducts under the 40-slot hard cap
  const worstCaseOutputs: IncomingItemSpec[] = [
    ...recipe.outputs.map((o) => ({
      itemId: o.itemId,
      tier: 'common' as ItemTierId,
      quantity: o.maxQty,
    })),
    ...recipe.byproducts.map((b) => ({
      itemId: b.itemId,
      tier: 'common' as ItemTierId,
      quantity: b.quantity,
    })),
  ];
  const inventoryFull = !canFitAfterConsuming(
    character.inventory,
    invConsumedInputs,
    worstCaseOutputs,
    BASE_INVENTORY_SLOTS,
    registry
  );

  const missingCurrency = !hasRecipeCurrencyCosts(recipe, account);

  let blockingReason: string | undefined;
  if (missingLevel) blockingReason = `Requires ${recipe.skillId} Lv ${recipe.levelReq}`;
  else if (missingStation) blockingReason = `Requires station tier ${recipe.stationReq?.minTier}`;
  else if (missingTool) blockingReason = `Requires T${recipe.toolReq?.minTier} ${recipe.toolReq?.toolType}`;
  else if (missingInputs) blockingReason = 'Missing required materials';
  else if (missingCurrency) blockingReason = 'Insufficient Resonance or Relic Shards';
  else if (inventoryFull) blockingReason = `Inventory Full (${character.inventory.length}/${BASE_INVENTORY_SLOTS})`;

  return {
    canCraft:
      !missingLevel &&
      !missingStation &&
      !missingTool &&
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
  registry?: ContentRegistry;
}): ActionSnapshot {
  const reg = params.registry ?? contentRegistry;
  const { recipe, character, account, avgInputTierRank, minInputTierRank, maxInputTierRank } = params;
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

  return {
    actionId: recipe.id,
    recipeId: recipe.id,
    skillId: recipe.skillId,
    masteryId,
    levelReq: recipe.levelReq,
    durationTicks,
    inputs: recipe.inputs.map((i) => ({ ...i })),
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

export function computeRepairCost(
  itemDef: ItemDef,
  inst: ItemInstance,
  mode: 'workshop' | 'field_kit' = 'workshop'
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
  if (needed === 0) {
    return { needed: 0, goldCost: 0, materialQty: 0, fieldFailChance: 0 };
  }
  const rule = itemDef.repairCost ?? {
    goldPerDurability: 0.5,
    fieldFailChance: 0.15,
  };
  const goldCost = Math.max(
    1,
    Math.ceil(needed * rule.goldPerDurability * (mode === 'field_kit' ? 0.6 : 1))
  );
  return {
    needed,
    goldCost,
    materialItemId: mode === 'workshop' ? rule.materialItemId : undefined,
    materialQty: mode === 'workshop' ? rule.materialQty ?? 0 : 0,
    fieldFailChance: mode === 'field_kit' ? rule.fieldFailChance ?? 0.15 : 0,
  };
}

export function computeSalvageOutputs(
  itemDef: ItemDef,
  tierId: ItemTierId,
  registry: ContentRegistry = contentRegistry
): { returnedItems: { itemId: ContentId; quantity: number }[]; xpGained: number; skillId: ContentId } {
  const tierDef = registry.itemTiers.get(tierId);
  const ratio = itemDef.salvageYieldRatio ?? tierDef?.salvageYield ?? 0.5;
  const craftingRecipes = registry.recipes.forItem(itemDef.id);
  const baseRecipe = craftingRecipes[0];

  if (itemDef.salvageOutputs && itemDef.salvageOutputs.length > 0) {
    return {
      returnedItems: itemDef.salvageOutputs.map((o) => ({
        itemId: o.itemId,
        quantity: Math.max(1, Math.floor(o.quantity * (ratio / 0.5))),
      })),
      xpGained: 6,
      skillId: baseRecipe?.skillId ?? 'smithing',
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
    return {
      returnedItems,
      xpGained: Math.max(5, Math.floor(baseRecipe.xp * 0.35)),
      skillId: baseRecipe.skillId,
    };
  }

  return { returnedItems: [], xpGained: 0, skillId: 'smithing' };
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
      BASE_INVENTORY_SLOTS,
      registry
    );
    if (!canFitReturn) {
      events.push({
        type: 'INVENTORY_FULL_BLOCKED',
        action: 'EQUIP_TOOL',
        reason: `Inventory Full (${character.inventory.length}/${BASE_INVENTORY_SLOTS})`,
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
      maxSlots: BASE_INVENTORY_SLOTS,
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
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { instanceId, character, account, registry, events } = params;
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
  if (!canFitItemsInContainer(simulatedInv, incomingSpecs, BASE_INVENTORY_SLOTS, registry)) {
    events.push({
      type: 'INVENTORY_FULL_BLOCKED',
      action: 'SALVAGE_ITEM',
      reason: `Inventory Full (${character.inventory.length}/${BASE_INVENTORY_SLOTS})`,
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
      maxSlots: BASE_INVENTORY_SLOTS,
      account,
      idPrefix: 'inst',
      registry,
    });
    totalReturned.push({ itemId: ret.itemId, quantity: amount });
  }

  recordSalvageStatInPlace(account, character, qtyToSalvage);

  const totalXp = preview.xpGained * qtyToSalvage;
  const skillDef = registry.skills.get(preview.skillId);
  if (skillDef && totalXp > 0) {
    let prog = character.skills[preview.skillId];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[preview.skillId] = prog;
    }
    const xpRes = applyXpGainInPlace(prog, totalXp, skillDef.xpCurve);
    if (xpRes.leveledUp) {
      events.push({
        type: 'SKILL_LEVELED_UP',
        characterId: character.id,
        skillId: preview.skillId,
        oldLevel: xpRes.oldLevel,
        newLevel: xpRes.newLevel,
      });
      checkMilestonesForSkill(preview.skillId, xpRes.newLevel, account, registry, events);
    }
  }

  events.push({
    type: 'ITEM_SALVAGED',
    itemId: inst.itemId,
    tier: inst.tier,
    returnedItems: totalReturned,
    xpGained: totalXp,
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
