// Pure, deterministic Workshop Crafting DAG & prerequisite chain planner.
// Zero DOM, storage, network, or unseeded RNG usage.

import type { ContentRegistry } from '../registry/contentRegistry';
import { contentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  ItemInstance,
  RecipeDef,
  SaveState,
  SimEvent,
} from '../types/schema';
import { getRecipeBlockingStatus } from './crafting';

export interface RecipeDagStepPlan {
  recipeId: ContentId;
  itemId: ContentId;
  itemName: string;
  skillId: ContentId;
  stationId?: ContentId;
  requiredStationTier: number;
  requiredToolTier: number;
  requiredWorldTier: number;
  neededQty: number;
  ownedInventory: number;
  ownedBank: number;
  ownedOverflow: number;
  ownedTotal: number;
  deficitQty: number;
  craftRuns: number;
  outputPerRun: number;
  estDurationTicks: number;
  estDurationSec: number;
  blockedReasons: string[];
  stageLabel: 'Refining' | 'Component' | 'Final Item';
  depth: number;
}

export interface RawMaterialDeficit {
  itemId: ContentId;
  itemName: string;
  neededQty: number;
  ownedInventory: number;
  ownedBank: number;
  ownedOverflow: number;
  ownedTotal: number;
  deficitQty: number;
  gatherSkillId?: ContentId;
  gatherActionId?: ContentId;
}

export interface RecipePrerequisitePlan {
  targetRecipeId: ContentId;
  targetItemId: ContentId;
  targetQuantity: number;
  steps: RecipeDagStepPlan[];
  rawDeficits: RawMaterialDeficit[];
  slowestStep: RecipeDagStepPlan | null;
  totalEstDurationTicks: number;
  totalEstDurationSec: number;
  canQueueAll: boolean;
  blockedSummary: string[];
}

function sumByItem(items: readonly ItemInstance[] | undefined): Map<ContentId, number> {
  const map = new Map<ContentId, number>();
  if (!items) return map;
  for (const inst of items) {
    map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + Math.max(0, inst.quantity));
  }
  return map;
}

function pickPrimaryRecipeByOutput(registry: ContentRegistry): Map<ContentId, RecipeDef> {
  const byOutput = new Map<ContentId, RecipeDef>();
  for (const r of registry.recipes.all()) {
    const out = r.outputs[0];
    if (!out) continue;
    const existing = byOutput.get(out.itemId);
    if (!existing) {
      byOutput.set(out.itemId, r);
      continue;
    }
    // Prefer lower levelReq / simpler refining recipe deterministically
    if (r.levelReq < existing.levelReq || (r.levelReq === existing.levelReq && r.id < existing.id)) {
      byOutput.set(out.itemId, r);
    }
  }
  return byOutput;
}

function pickGatherActionByOutput(
  registry: ContentRegistry
): Map<ContentId, { skillId: ContentId; actionId: ContentId }> {
  const map = new Map<ContentId, { skillId: ContentId; actionId: ContentId }>();
  for (const a of registry.actions.all()) {
    if (a.inputs.length > 0) continue;
    for (const out of a.outputs) {
      if (!map.has(out.itemId)) {
        map.set(out.itemId, { skillId: a.skillId, actionId: a.id });
      }
    }
  }
  return map;
}

function classifyStage(recipe: RecipeDef, isTarget: boolean, depthFromTarget: number): RecipeDagStepPlan['stageLabel'] {
  if (isTarget) return 'Final Item';
  const sk = recipe.skillId.toLowerCase();
  if (
    depthFromTarget >= 2 ||
    sk.includes('smelt') ||
    sk.includes('mill') ||
    sk.includes('saw') ||
    sk.includes('tan') ||
    sk.includes('spin') ||
    sk.includes('refine') ||
    recipe.id.includes('ingot') ||
    recipe.id.includes('plank')
  ) {
    return 'Refining';
  }
  return 'Component';
}

function getBlockedReasonsForRecipe(
  recipe: RecipeDef,
  character: CharacterState,
  state: SaveState,
  registry: ContentRegistry
): {
  reasons: string[];
  requiredStationTier: number;
  requiredToolTier: number;
  requiredWorldTier: number;
} {
  const status = getRecipeBlockingStatus(
    recipe,
    character,
    state.account,
    registry,
    state.sharedBank.items
  );
  const reasons: string[] = [];
  const requiredWt = Math.max(1, (recipe as { requiredWorldTier?: number }).requiredWorldTier ?? 1);
  if (state.account.activeWorldTier < requiredWt) {
    reasons.push(`Requires WT${requiredWt}`);
  }
  if (status.missingLevel) {
    reasons.push(`Need ${recipe.skillId} Lv ${recipe.levelReq}`);
  }
  if (status.missingStation && status.requiredStationTier) {
    reasons.push(`Need Station T${status.requiredStationTier}`);
  }
  if (status.missingTool && status.requiredToolTier) {
    reasons.push(`Need Tool T${status.requiredToolTier}`);
  }
  return {
    reasons,
    requiredStationTier: status.requiredStationTier ?? 0,
    requiredToolTier: status.requiredToolTier ?? 0,
    requiredWorldTier: requiredWt,
  };
}

/**
 * Computes upstream crafting dependencies bottom-up across Inventory, Shared Bank, and Overflow Stash
 * with virtual reservation so shared materials are never double-spent across DAG branches.
 */
export function computeRecipePrerequisitePlan(params: {
  recipeId: ContentId;
  quantity?: number;
  state: SaveState;
  character: CharacterState;
  registry?: ContentRegistry;
}): RecipePrerequisitePlan | null {
  const { recipeId, state, character } = params;
  const registry = params.registry ?? contentRegistry;
  const targetRecipe = registry.recipes.get(recipeId);
  if (!targetRecipe || !targetRecipe.outputs[0]) return null;

  const targetQty = Math.max(1, Math.floor(params.quantity ?? 1));
  const targetOut = targetRecipe.outputs[0];

  const invOwned = sumByItem(character.inventory);
  const bankOwned = sumByItem(state.sharedBank.items);
  const overflowOwned = sumByItem(state.overflowStash);

  const getOwnedTotal = (itemId: ContentId) =>
    (invOwned.get(itemId) ?? 0) + (bankOwned.get(itemId) ?? 0) + (overflowOwned.get(itemId) ?? 0);

  // Virtual remaining pool prevents double-spending across sibling branches
  const availablePool = new Map<ContentId, number>();
  const reserveFromPool = (itemId: ContentId, need: number): number => {
    if (!availablePool.has(itemId)) {
      availablePool.set(itemId, getOwnedTotal(itemId));
    }
    const have = availablePool.get(itemId)!;
    const used = Math.min(have, need);
    availablePool.set(itemId, have - used);
    return need - used;
  };

  const primaryByOutput = pickPrimaryRecipeByOutput(registry);
  const gatherByOutput = pickGatherActionByOutput(registry);

  const aggregatedSteps = new Map<
    ContentId,
    {
      recipe: RecipeDef;
      itemId: ContentId;
      neededQty: number;
      deficitQty: number;
      craftRuns: number;
      depth: number;
      isTarget: boolean;
    }
  >();
  const rawNeeded = new Map<ContentId, number>();
  const visitOrder: ContentId[] = [];

  const expand = (
    itemId: ContentId,
    neededQty: number,
    recipeOverride: RecipeDef | undefined,
    depth: number,
    isTarget: boolean,
    visiting: Set<ContentId>
  ) => {
    if (neededQty <= 0) return;
    if (visiting.has(itemId) || depth > 8) {
      rawNeeded.set(itemId, (rawNeeded.get(itemId) ?? 0) + neededQty);
      return;
    }

    const recipe = recipeOverride ?? primaryByOutput.get(itemId);
    if (!recipe || !recipe.outputs[0]) {
      rawNeeded.set(itemId, (rawNeeded.get(itemId) ?? 0) + neededQty);
      return;
    }

    // For target recipe we always plan to craft the requested quantity;
    // for upstream components we consume available Inventory + Bank + Overflow first.
    const deficit = isTarget ? neededQty : reserveFromPool(itemId, neededQty);
    const outPerRun = Math.max(1, recipe.outputs[0].minQty);
    const runs = deficit > 0 ? Math.ceil(deficit / outPerRun) : 0;

    visiting.add(itemId);
    if (runs > 0) {
      for (const inp of recipe.inputs) {
        expand(inp.itemId, inp.quantity * runs, undefined, depth + 1, false, visiting);
      }
    }
    visiting.delete(itemId);

    const prev = aggregatedSteps.get(recipe.id);
    if (prev) {
      prev.neededQty += neededQty;
      prev.deficitQty += deficit;
      prev.craftRuns += runs;
      prev.depth = Math.max(prev.depth, depth);
      prev.isTarget = prev.isTarget || isTarget;
    } else {
      aggregatedSteps.set(recipe.id, {
        recipe,
        itemId,
        neededQty,
        deficitQty: deficit,
        craftRuns: runs,
        depth,
        isTarget,
      });
      visitOrder.push(recipe.id);
    }
  };

  expand(targetOut.itemId, targetQty * Math.max(1, targetOut.minQty), targetRecipe, 0, true, new Set());

  const steps: RecipeDagStepPlan[] = visitOrder.map((rId) => {
    const entry = aggregatedSteps.get(rId)!;
    const itemDef = registry.items.get(entry.itemId);
    const outPerRun = Math.max(1, entry.recipe.outputs[0]?.minQty ?? 1);
    const estTicks = entry.craftRuns * Math.max(1, entry.recipe.durationTicks);
    const blockInfo = getBlockedReasonsForRecipe(entry.recipe, character, state, registry);
    return {
      recipeId: entry.recipe.id,
      itemId: entry.itemId,
      itemName: itemDef ? registry.strings.t(itemDef.nameKey) : entry.itemId,
      skillId: entry.recipe.skillId,
      stationId: entry.recipe.stationReq?.stationId,
      requiredStationTier: blockInfo.requiredStationTier,
      requiredToolTier: blockInfo.requiredToolTier,
      requiredWorldTier: blockInfo.requiredWorldTier,
      neededQty: entry.neededQty,
      ownedInventory: invOwned.get(entry.itemId) ?? 0,
      ownedBank: bankOwned.get(entry.itemId) ?? 0,
      ownedOverflow: overflowOwned.get(entry.itemId) ?? 0,
      ownedTotal: getOwnedTotal(entry.itemId),
      deficitQty: entry.deficitQty,
      craftRuns: entry.craftRuns,
      outputPerRun: outPerRun,
      estDurationTicks: estTicks,
      estDurationSec: Number((estTicks * 0.1).toFixed(1)),
      blockedReasons: entry.craftRuns > 0 ? blockInfo.reasons : [],
      stageLabel: classifyStage(entry.recipe, entry.isTarget, entry.depth),
      depth: entry.depth,
    };
  });

  // Sort strictly Refining/deepest upstream -> Component -> Final Item
  steps.sort((a, b) => {
    if (a.stageLabel === 'Final Item' && b.stageLabel !== 'Final Item') return 1;
    if (b.stageLabel === 'Final Item' && a.stageLabel !== 'Final Item') return -1;
    return b.depth - a.depth || a.recipeId.localeCompare(b.recipeId);
  });

  const rawDeficits: RawMaterialDeficit[] = [];
  for (const [itemId, need] of rawNeeded.entries()) {
    const ownedInv = invOwned.get(itemId) ?? 0;
    const ownedB = bankOwned.get(itemId) ?? 0;
    const ownedO = overflowOwned.get(itemId) ?? 0;
    const ownedTot = ownedInv + ownedB + ownedO;
    const deficit = Math.max(0, need - ownedTot);
    const itemDef = registry.items.get(itemId);
    const gather = gatherByOutput.get(itemId);
    rawDeficits.push({
      itemId,
      itemName: itemDef ? registry.strings.t(itemDef.nameKey) : itemId,
      neededQty: need,
      ownedInventory: ownedInv,
      ownedBank: ownedB,
      ownedOverflow: ownedO,
      ownedTotal: ownedTot,
      deficitQty: deficit,
      gatherSkillId: gather?.skillId,
      gatherActionId: gather?.actionId,
    });
  }
  rawDeficits.sort((a, b) => b.deficitQty - a.deficitQty || a.itemName.localeCompare(b.itemName));

  let slowestStep: RecipeDagStepPlan | null = null;
  let totalEstDurationTicks = 0;
  const blockedSummary: string[] = [];
  for (const step of steps) {
    totalEstDurationTicks += step.estDurationTicks;
    if (step.craftRuns > 0) {
      if (!slowestStep || step.estDurationTicks > slowestStep.estDurationTicks) {
        slowestStep = step;
      }
      if (step.blockedReasons.length > 0) {
        blockedSummary.push(`${step.itemName}: ${step.blockedReasons.join(', ')}`);
      }
    }
  }

  return {
    targetRecipeId: targetRecipe.id,
    targetItemId: targetOut.itemId,
    targetQuantity: targetQty,
    steps,
    rawDeficits,
    slowestStep,
    totalEstDurationTicks,
    totalEstDurationSec: Number((totalEstDurationTicks * 0.1).toFixed(1)),
    canQueueAll: blockedSummary.length === 0 && steps.some((s) => s.craftRuns > 0),
    blockedSummary,
  };
}

/**
 * Enqueues Refining -> Component -> Final Item craft entries into character.actionQueue.
 * Refuses to enqueue if any required step fails WT, T2+ tool, station tier, or skill level gates.
 */
export function enqueueRecipePrerequisiteChainOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  recipeId: ContentId;
  quantity?: number;
  registry?: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; queuedCount: number; blockedReasons: string[]; plan: RecipePrerequisitePlan | null } {
  const { state, character, recipeId, quantity, events } = params;
  const registry = params.registry ?? contentRegistry;
  const plan = computeRecipePrerequisitePlan({ recipeId, quantity, state, character, registry });
  if (!plan) {
    return { ok: false, queuedCount: 0, blockedReasons: ['Recipe not found'], plan: null };
  }
  if (plan.blockedSummary.length > 0) {
    return { ok: false, queuedCount: 0, blockedReasons: plan.blockedSummary, plan };
  }

  let queued = 0;
  const baseTick = state.totalTicks;
  for (const step of plan.steps) {
    if (step.craftRuns <= 0) continue;
    character.actionQueue.push({
      queueId: `q_dag_${baseTick}_${character.actionQueue.length + 1}_${queued}`,
      kind: 'craft',
      targetId: step.recipeId,
      stopAtCount: step.craftRuns,
      completedCount: 0,
    });
    queued += 1;
  }

  if (queued > 0) {
    events.push({
      type: 'INTENT_APPLIED',
      intentType: 'ENQUEUE_RECIPE_CHAIN',
    });
  }
  return { ok: queued > 0, queuedCount: queued, blockedReasons: [], plan };
}
