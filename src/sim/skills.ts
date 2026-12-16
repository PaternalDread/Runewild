import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  ActionDef,
  ActionQueueEntry,
  ActionSnapshot,
  CharacterState,
  ContentId,
  ItemInstance,
  ItemTierId,
  PassiveDef,
  QueueStopCondition,
  RngStateTuple,
  SaveState,
  SimEvent,
  SynergyEdge,
} from '../types/schema';
import {
  BASE_INVENTORY_SLOTS,
  STACKABLE_MAX_STACK,
  addItemToContainerWithCap,
  routeItemWithSpillover,
} from './inventoryRules';
import {
  DEFAULT_RAW_GATHER_TIER_WEIGHTS,
  computeQualityScore,
  findEquippedTool,
  getMilestoneQsBonus,
  getStationQsBonus,
  getTierRank,
  rollCraftedItemTier,
} from './itemTiers';
import {
  computeRaceClassSkillBonuses,
  getDweorgMasterSmithUpgradeChance,
} from './raceClass';
import { recordQuestProgressOnDraft } from './quests';
import { nextFloatInPlace, nextIntInPlace } from './rng';
import { applyXpGainInPlaceFast, getEffectiveMasteryLevel } from './xp';

export interface SkillBonusSummary {
  speedPct: number;
  yieldPct: number;
  xpPct: number;
  failReductionPct: number;
  effectiveMasteryLevel: number;
  toolTier: number;
  racialQsBonus: number;
  classQsBonus: number;
}

const incomingSynergyCache = new WeakMap<
  ContentRegistry,
  Map<ContentId, readonly SynergyEdge[]>
>();

function getIncomingSynergies(
  registry: ContentRegistry,
  targetSkillId: ContentId
): readonly SynergyEdge[] {
  let byTarget = incomingSynergyCache.get(registry);
  if (!byTarget) {
    byTarget = new Map();
    for (const sourceSkill of registry.skills.all()) {
      for (const edge of sourceSkill.synergyEdges) {
        let list = byTarget.get(edge.targetSkillId);
        if (!list) {
          list = [];
          byTarget.set(edge.targetSkillId, list);
        }
        (list as SynergyEdge[]).push(edge);
      }
    }
    incomingSynergyCache.set(registry, byTarget);
  }
  return byTarget.get(targetSkillId) ?? [];
}

export function computeSkillBonusesInto(
  out: SkillBonusSummary,
  character: CharacterState,
  account: AccountState,
  skillId: ContentId,
  masteryId: ContentId,
  toolType: string | undefined,
  registry: ContentRegistry = contentRegistry
): SkillBonusSummary {
  const skillLevel = character.skills[skillId]?.level ?? 1;
  const rawMasteryLevel = account.masteryTracks[masteryId]?.level ?? 0;
  const effectiveMasteryLevel = getEffectiveMasteryLevel(rawMasteryLevel, skillLevel);

  const masteryDef = registry.masteries.get(masteryId);
  let speedPct = effectiveMasteryLevel * (masteryDef?.bonusesPerLevel.speedPct ?? 0);
  let yieldPct = effectiveMasteryLevel * (masteryDef?.bonusesPerLevel.yieldPct ?? 0);
  let xpPct = effectiveMasteryLevel * (masteryDef?.bonusesPerLevel.xpPct ?? 0);
  let failReductionPct =
    effectiveMasteryLevel * (masteryDef?.bonusesPerLevel.failReductionPct ?? 0);

  if (masteryDef && effectiveMasteryLevel > 0) {
    const cps = masteryDef.checkpoints;
    for (let i = 0; i < cps.length; i++) {
      const cp = cps[i];
      if (effectiveMasteryLevel >= cp.level) {
        const mods = cp.modifiers;
        for (let j = 0; j < mods.length; j++) {
          const mod = mods[j];
          if (mod.stat === 'actionSpeedPct' && mod.op === 'add') {
            speedPct += mod.value;
          }
        }
      }
    }
  }

  // Equipped unbroken tool speed + fail-reduction bonuses
  let toolTier = 0;
  if (toolType) {
    const equippedTool = findEquippedTool(character, toolType, registry);
    if (equippedTool) {
      toolTier = equippedTool.toolDef.tier;
      speedPct += equippedTool.toolDef.speedBonusPct;
      failReductionPct += equippedTool.toolDef.failReductionPct;
    }
  }

  // Evaluate incoming data-driven synergy edges targeting skillId
  const incoming = getIncomingSynergies(registry, skillId);
  for (let i = 0; i < incoming.length; i++) {
    const edge = incoming[i];
    if (edge.perLevels <= 0) continue;
    const sourceLevel = character.skills[edge.sourceSkillId]?.level ?? 1;
    if (sourceLevel < edge.perLevels) continue;
    const steps = Math.floor(sourceLevel / edge.perLevels);
    const bonus = steps * edge.effect.value;
    const stat = edge.effect.stat;
    if (stat.includes('Yield') || stat.includes('yield')) {
      yieldPct += bonus;
    } else if (stat.includes('Efficiency') || stat.includes('efficiency')) {
      speedPct += bonus;
    } else if (stat.includes('Xp') || stat.includes('xp')) {
      xpPct += bonus;
    }
  }

  // Evaluate Race & Class skill bonuses
  const raceClassBonus = computeRaceClassSkillBonuses(character, skillId, registry);
  xpPct += raceClassBonus.xpPct;
  yieldPct += raceClassBonus.yieldPct;

  out.speedPct = speedPct;
  out.yieldPct = yieldPct;
  out.xpPct = xpPct;
  out.failReductionPct = failReductionPct;
  out.effectiveMasteryLevel = effectiveMasteryLevel;
  out.toolTier = toolTier;
  out.racialQsBonus = raceClassBonus.racialQsBonus;
  out.classQsBonus = raceClassBonus.classQsBonus;
  return out;
}

export function computeSkillBonuses(
  character: CharacterState,
  account: AccountState,
  action: Pick<ActionDef, 'skillId' | 'masteryId'> & { toolType?: string },
  registry: ContentRegistry = contentRegistry
): SkillBonusSummary {
  return computeSkillBonusesInto(
    {
      speedPct: 0,
      yieldPct: 0,
      xpPct: 0,
      failReductionPct: 0,
      effectiveMasteryLevel: 0,
      toolTier: 0,
      racialQsBonus: 0,
      classQsBonus: 0,
    },
    character,
    account,
    action.skillId,
    action.masteryId,
    action.toolType,
    registry
  );
}

const BONUS_SCRATCH: SkillBonusSummary = {
  speedPct: 0,
  yieldPct: 0,
  xpPct: 0,
  failReductionPct: 0,
  effectiveMasteryLevel: 0,
  toolTier: 0,
  racialQsBonus: 0,
  classQsBonus: 0,
};

export function computeEffectiveDurationTicks(
  baseTicks: number,
  speedPct: number
): number {
  const scaled = baseTicks / (1 + Math.max(0, speedPct) / 100);
  // Keep skill durations integer multiples of 10 ticks (>= 10)
  return Math.max(10, Math.round(scaled / 10) * 10);
}

export function createActionSnapshot(
  action: ActionDef,
  durationTicks: number,
  toolTierSnapshot = 0
): ActionSnapshot {
  const isRawGather = action.skillId === 'woodcutting' || action.skillId === 'mining';
  return {
    actionId: action.id,
    skillId: action.skillId,
    masteryId: action.masteryId,
    levelReq: action.levelReq,
    durationTicks,
    inputs: action.inputs.map((i) => ({ ...i })),
    outputs: action.outputs.map((o) => ({ ...o })),
    byproducts: action.byproducts.map((b) => ({ ...b })),
    xp: action.xp,
    masteryXp: action.masteryXp,
    failureChance: action.failureChance,
    failureRule: { ...action.failureRule },
    tierRollWeights: isRawGather ? DEFAULT_RAW_GATHER_TIER_WEIGHTS : undefined,
    allowsHighTierCraft: false,
    toolType: action.toolReq?.toolType,
    minToolTierReq: action.toolReq?.minTier,
    toolTierSnapshot,
  };
}

export function hasInventoryInputs(
  inventory: readonly ItemInstance[],
  inputs: readonly { itemId: ContentId; quantity: number }[]
): boolean {
  const inputLen = inputs.length;
  if (inputLen === 0) return true;
  const invLen = inventory.length;
  for (let i = 0; i < inputLen; i++) {
    const req = inputs[i];
    let available = 0;
    for (let j = 0; j < invLen; j++) {
      const inst = inventory[j];
      if (inst.itemId === req.itemId) {
        available += inst.quantity;
        if (available >= req.quantity) break;
      }
    }
    if (available < req.quantity) {
      return false;
    }
  }
  return true;
}

export function consumeInventoryInputsWithMeta(
  inventory: ItemInstance[],
  inputs: readonly { itemId: ContentId; quantity: number }[],
  registry: ContentRegistry = contentRegistry,
  preferHighestTier = true
): { ok: boolean; avgInputTierRank: number } {
  if (inputs.length === 0) return { ok: true, avgInputTierRank: 1 };
  if (!hasInventoryInputs(inventory, inputs)) return { ok: false, avgInputTierRank: 1 };

  let totalRankWeight = 0;
  let totalConsumed = 0;

  for (const req of inputs) {
    let remaining = req.quantity;
    if (preferHighestTier) {
      let firstIdx = -1;
      let multiCount = 0;
      for (let i = 0; i < inventory.length; i++) {
        if (inventory[i].itemId === req.itemId && inventory[i].quantity > 0) {
          if (firstIdx === -1) {
            firstIdx = i;
          } else {
            multiCount++;
          }
        }
      }
      if (multiCount === 0 && firstIdx !== -1) {
        const inst = inventory[firstIdx];
        const take = Math.min(remaining, inst.quantity);
        if (take > 0) {
          totalRankWeight += getTierRank(inst.tier, registry) * take;
          totalConsumed += take;
          inst.quantity -= take;
          remaining -= take;
        }
      } else if (firstIdx !== -1) {
        const matchingIndices: number[] = [];
        for (let i = firstIdx; i < inventory.length; i++) {
          if (inventory[i].itemId === req.itemId && inventory[i].quantity > 0) {
            matchingIndices.push(i);
          }
        }
        matchingIndices.sort((a, b) => {
          const rankDiff =
            getTierRank(inventory[b].tier, registry) - getTierRank(inventory[a].tier, registry);
          return rankDiff !== 0 ? rankDiff : a - b;
        });
        for (let m = 0; m < matchingIndices.length && remaining > 0; m++) {
          const inst = inventory[matchingIndices[m]];
          const take = Math.min(remaining, inst.quantity);
          if (take > 0) {
            totalRankWeight += getTierRank(inst.tier, registry) * take;
            totalConsumed += take;
            inst.quantity -= take;
            remaining -= take;
          }
        }
      }
    } else {
      for (let i = 0; i < inventory.length && remaining > 0; i++) {
        const inst = inventory[i];
        if (inst.itemId !== req.itemId) continue;
        const take = Math.min(remaining, inst.quantity);
        if (take > 0) {
          totalRankWeight += getTierRank(inst.tier, registry) * take;
          totalConsumed += take;
          inst.quantity -= take;
          remaining -= take;
        }
      }
    }
  }

  for (let i = inventory.length - 1; i >= 0; i--) {
    if (inventory[i].quantity <= 0) {
      inventory.splice(i, 1);
    }
  }

  return {
    ok: true,
    avgInputTierRank: totalConsumed > 0 ? totalRankWeight / totalConsumed : 1,
  };
}

export function consumeInventoryInputs(
  inventory: ItemInstance[],
  inputs: readonly { itemId: ContentId; quantity: number }[]
): boolean {
  const inputLen = inputs.length;
  if (inputLen === 0) return true;
  if (!hasInventoryInputs(inventory, inputs)) return false;

  const invLen = inventory.length;
  for (let i = 0; i < inputLen; i++) {
    const req = inputs[i];
    let remaining = req.quantity;
    for (let j = 0; j < invLen && remaining > 0; j++) {
      const inst = inventory[j];
      if (inst.itemId !== req.itemId) continue;
      if (inst.quantity <= remaining) {
        remaining -= inst.quantity;
        inst.quantity = 0;
      } else {
        inst.quantity -= remaining;
        remaining = 0;
      }
    }
  }

  for (let i = inventory.length - 1; i >= 0; i--) {
    if (inventory[i].quantity <= 0) {
      inventory.splice(i, 1);
    }
  }
  return true;
}

export function addItemToInventory(
  inventory: ItemInstance[],
  itemId: ContentId,
  quantity: number,
  registry: ContentRegistry = contentRegistry,
  nextInstanceSeq?: () => string,
  tier: ItemTierId = 'common'
): void {
  if (quantity <= 0) return;
  const beforeLen = inventory.length;
  addItemToContainerWithCap({
    items: inventory,
    spec: { itemId, tier, quantity },
    maxSlots: undefined,
    idPrefix: 'inst',
    registry,
  });
  if (nextInstanceSeq && inventory.length > beforeLen) {
    for (let i = beforeLen; i < inventory.length; i++) {
      inventory[i].instanceId = nextInstanceSeq();
    }
  }
}

export function checkMilestonesForSkill(
  skillId: ContentId,
  newLevel: number,
  account: AccountState,
  registry: ContentRegistry,
  events: SimEvent[]
): void {
  const milestones = registry.milestones.bySkill(skillId);
  for (const ms of milestones) {
    if (newLevel >= ms.level && !account.unlockedMilestoneIds.includes(ms.id)) {
      account.unlockedMilestoneIds.push(ms.id);
      if (
        ms.rewards.unlockActionId &&
        !account.unlockedActionIds.includes(ms.rewards.unlockActionId)
      ) {
        account.unlockedActionIds.push(ms.rewards.unlockActionId);
      }
      if (
        ms.rewards.unlockAutomationId &&
        !account.unlockedAutomationIds.includes(ms.rewards.unlockAutomationId)
      ) {
        account.unlockedAutomationIds.push(ms.rewards.unlockAutomationId);
      }
      events.push({
        type: 'MILESTONE_UNLOCKED',
        milestoneId: ms.id,
        skillId,
        level: ms.level,
      });
    }
  }
}

export function resolveSnapshotCycle(params: {
  snapshot: ActionSnapshot;
  character: CharacterState;
  account: AccountState;
  state?: SaveState;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
  emitCycleEvents?: boolean;
}): {
  rng: RngStateTuple;
  succeeded: boolean;
  rollSample: number;
  xpGained: number;
  masteryXpGained: number;
  speedPct: number;
  toolBroken: boolean;
  leveledUp: boolean;
  craftedEquipmentOrTool: boolean;
} {
  const {
    snapshot,
    character,
    account,
    state,
    rng,
    registry,
    events,
    emitCycleEvents = true,
  } = params;
  let leveledUp = false;
  let craftedEquipmentOrTool = false;

  const bonuses = computeSkillBonusesInto(
    BONUS_SCRATCH,
    character,
    account,
    snapshot.skillId,
    snapshot.masteryId,
    snapshot.toolType,
    registry
  );

  const stationTier = snapshot.stationTierSnapshot ?? 0;
  const stationFailReduction = stationTier * 0.01; // +1% fail reduction per station tier

  // Completion failure check
  const effectiveFailChance = Math.max(
    0,
    Math.min(1, snapshot.failureChance - bonuses.failReductionPct / 100 - stationFailReduction)
  );
  const rollValue = nextFloatInPlace(rng);
  const succeeded = rollValue >= effectiveFailChance;

  let xpGained = 0;
  let masteryXpGained = 0;

  // Compute QS lazily only when rolling tiered items on success
  let qs = 0;
  if (succeeded && snapshot.tierRollWeights && snapshot.outputs.length > 0) {
    const toolTier = snapshot.toolTierSnapshot ?? bonuses.toolTier;
    const raceLuck = registry.races.get(character.raceId)?.attributeMods.luck ?? 0;
    qs = computeQualityScore({
      skillLevel: character.skills[snapshot.skillId]?.level ?? 1,
      levelReq: snapshot.levelReq ?? 1,
      effectiveMasteryLevel: bonuses.effectiveMasteryLevel,
      toolTier,
      stationTier,
      racialBonus: bonuses.racialQsBonus,
      classBonus: bonuses.classQsBonus,
      luck: raceLuck,
      milestoneQsBonus: getMilestoneQsBonus(account, registry),
      avgInputTierRank: snapshot.avgInputTierRank ?? 1,
    });
  }

  if (succeeded) {
    // Outputs
    for (let i = 0; i < snapshot.outputs.length; i++) {
      const out = snapshot.outputs[i];
      const produce = out.chance >= 1 || nextFloatInPlace(rng) < out.chance;
      if (produce) {
        let qty =
          out.minQty === out.maxQty
            ? out.minQty
            : nextIntInPlace(rng, out.minQty, out.maxQty);

        if (bonuses.yieldPct > 0) {
          if (nextFloatInPlace(rng) < Math.min(1, bonuses.yieldPct / 100)) {
            qty += 1;
          }
        }

        let outputTier: ItemTierId = 'common';
        if (snapshot.tierRollWeights) {
          const itemDef = registry.items.get(out.itemId);
          const matDef = itemDef?.materialId
            ? registry.materials.get(itemDef.materialId)
            : undefined;
          const materialCeiling = matDef?.maxItemTierCeiling ?? 'common';
          outputTier = rollCraftedItemTier({
            qs,
            baseWeights: snapshot.tierRollWeights,
            materialCeiling,
            allowsHighTierCraft: !!snapshot.allowsHighTierCraft,
            rng,
            registry,
          });

          const smithShiftChance = snapshot.recipeId
            ? getDweorgMasterSmithUpgradeChance(character, registry)
            : 0;
          if (smithShiftChance > 0 && nextFloatInPlace(rng) < smithShiftChance) {
            const tierOrder: ItemTierId[] = [
              'poor',
              'common',
              'uncommon',
              'rare',
              'epic',
              'artifact',
              'transcendent',
            ];
            const ceilingRank = getTierRank(materialCeiling, registry);
            const maxAllowedRank = snapshot.allowsHighTierCraft
              ? ceilingRank
              : Math.min(ceilingRank, getTierRank('epic', registry));
            const curIdx = tierOrder.indexOf(outputTier);
            if (curIdx >= 0 && curIdx + 1 < tierOrder.length) {
              const candidateTier = tierOrder[curIdx + 1];
              if (getTierRank(candidateTier, registry) <= maxAllowedRank) {
                outputTier = candidateTier;
              }
            }
          }
        }

        const outDef = registry.items.get(out.itemId);
        if (outDef && (outDef.kind === 'equipment' || outDef.kind === 'tool')) {
          craftedEquipmentOrTool = true;
        }

        if (state) {
          let fastMerged = false;
          if (
            outDef &&
            outDef.stackable &&
            outDef.kind !== 'equipment' &&
            outDef.kind !== 'tool' &&
            !state.settings.autoDiscardPoorLoot &&
            !state.settings.autoDiscardCommonLoot
          ) {
            const inv = character.inventory;
            for (let k = inv.length - 1; k >= 0; k--) {
              const slotItem = inv[k];
              if (
                slotItem.itemId === out.itemId &&
                slotItem.tier === outputTier &&
                !slotItem.locked &&
                slotItem.quantity + qty <= STACKABLE_MAX_STACK
              ) {
                slotItem.quantity += qty;
                fastMerged = true;
                break;
              }
            }
            if (
              !fastMerged &&
              inv.length >= BASE_INVENTORY_SLOTS &&
              !emitCycleEvents &&
              !state.settings.autoSellJunkWhenFull
            ) {
              const bank = state.sharedBank.items;
              for (let k = bank.length - 1; k >= 0; k--) {
                const slotItem = bank[k];
                if (
                  slotItem.itemId === out.itemId &&
                  slotItem.tier === outputTier &&
                  !slotItem.locked &&
                  slotItem.quantity + qty <= STACKABLE_MAX_STACK
                ) {
                  slotItem.quantity += qty;
                  fastMerged = true;
                  break;
                }
              }
            }
          }
          if (!fastMerged) {
            routeItemWithSpillover({
              state,
              character,
              spec: { itemId: out.itemId, tier: outputTier, quantity: qty },
              source: snapshot.recipeId ? 'craft' : 'skill',
              registry,
              events,
              emitDetailed: emitCycleEvents,
            });
          }
        } else {
          addItemToInventory(character.inventory, out.itemId, qty, registry, undefined, outputTier);
        }

        let hasActiveQuest = false;
        for (const _ in character.activeQuests) {
          hasActiveQuest = true;
          break;
        }
        if (hasActiveQuest) {
          recordQuestProgressOnDraft({
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: out.itemId,
            amount: qty,
            registry,
            events,
            emitDetailed: emitCycleEvents,
          });
        }

        if (snapshot.recipeId && emitCycleEvents) {
          events.push({
            type: 'ITEM_CRAFTED',
            recipeId: snapshot.recipeId,
            itemId: out.itemId,
            tier: outputTier,
            quantity: qty,
            qs: Math.round(qs * 1000) / 1000,
          });
        }
      }
    }

    // Byproducts
    for (let i = 0; i < snapshot.byproducts.length; i++) {
      const byp = snapshot.byproducts[i];
      if (nextFloatInPlace(rng) < byp.chance) {
        if (state) {
          let fastMerged = false;
          if (!state.settings.autoDiscardPoorLoot && !state.settings.autoDiscardCommonLoot) {
            const bypDef = registry.items.get(byp.itemId);
            if (bypDef && bypDef.stackable && bypDef.kind !== 'equipment' && bypDef.kind !== 'tool') {
              const inv = character.inventory;
              for (let k = inv.length - 1; k >= 0; k--) {
                const slotItem = inv[k];
                if (
                  slotItem.itemId === byp.itemId &&
                  slotItem.tier === 'common' &&
                  !slotItem.locked &&
                  slotItem.quantity + byp.quantity <= STACKABLE_MAX_STACK
                ) {
                  slotItem.quantity += byp.quantity;
                  fastMerged = true;
                  break;
                }
              }
              if (
                !fastMerged &&
                inv.length >= BASE_INVENTORY_SLOTS &&
                !emitCycleEvents &&
                !state.settings.autoSellJunkWhenFull
              ) {
                const bank = state.sharedBank.items;
                for (let k = bank.length - 1; k >= 0; k--) {
                  const slotItem = bank[k];
                  if (
                    slotItem.itemId === byp.itemId &&
                    slotItem.tier === 'common' &&
                    !slotItem.locked &&
                    slotItem.quantity + byp.quantity <= STACKABLE_MAX_STACK
                  ) {
                    slotItem.quantity += byp.quantity;
                    fastMerged = true;
                    break;
                  }
                }
              }
            }
          }
          if (!fastMerged) {
            routeItemWithSpillover({
              state,
              character,
              spec: { itemId: byp.itemId, tier: 'common', quantity: byp.quantity },
              source: snapshot.recipeId ? 'craft' : 'skill',
              registry,
              events,
              emitDetailed: emitCycleEvents,
            });
          }
        } else {
          addItemToInventory(character.inventory, byp.itemId, byp.quantity, registry);
        }
      }
    }

    xpGained = Math.floor(snapshot.xp * (1 + bonuses.xpPct / 100));
    masteryXpGained = snapshot.masteryXp;
  } else {
    xpGained = Math.floor(snapshot.xp * snapshot.failureRule.partialXpRatio);
    masteryXpGained = Math.floor(snapshot.masteryXp * 0.25);
    if (snapshot.failureRule.wasteItemId) {
      if (state) {
        routeItemWithSpillover({
          state,
          character,
          spec: { itemId: snapshot.failureRule.wasteItemId, tier: 'poor', quantity: 1 },
          source: snapshot.recipeId ? 'craft' : 'skill',
          registry,
          events,
          emitDetailed: emitCycleEvents,
        });
      } else {
        addItemToInventory(character.inventory, snapshot.failureRule.wasteItemId, 1, registry, undefined, 'poor');
      }
    }
  }

  // Tool wear on both completion and failure; permanent break at 0 durability
  let toolBroken = false;
  if (snapshot.toolType) {
    const equippedInst = character.toolBelt[snapshot.toolType];
    if (equippedInst && (equippedInst.durability ?? 0) > 0) {
      const wearAmount = succeeded
        ? 1
        : Math.max(1, Math.ceil(snapshot.failureRule.toolWearMult));
      const nextDur = Math.max(0, (equippedInst.durability ?? 0) - wearAmount);
      equippedInst.durability = nextDur;
      if (nextDur <= 0) {
        character.toolBelt[snapshot.toolType] = null;
        toolBroken = true;
        events.push({
          type: 'TOOL_WORN',
          toolType: snapshot.toolType,
          remainingDurability: 0,
          broken: true,
        });
      } else if (emitCycleEvents) {
        events.push({
          type: 'TOOL_WORN',
          toolType: snapshot.toolType,
          remainingDurability: nextDur,
          broken: false,
        });
      }
    }
  }

  // Apply Skill XP in-place on cloned draft
  const skillDef = registry.skills.get(snapshot.skillId);
  if (skillDef && xpGained > 0) {
    let prog = character.skills[snapshot.skillId];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[snapshot.skillId] = prog;
    }
    const oldLevel = applyXpGainInPlaceFast(prog, xpGained, skillDef.xpCurve);
    if (oldLevel > 0) {
      leveledUp = true;
      const newLevel = prog.level;
      if (snapshot.skillId === 'constitution') {
        character.maxHp += (newLevel - oldLevel) * 5;
      }
      events.push({
        type: 'SKILL_LEVELED_UP',
        characterId: character.id,
        skillId: snapshot.skillId,
        oldLevel,
        newLevel,
      });
      checkMilestonesForSkill(snapshot.skillId, newLevel, account, registry, events);
    }
  }

  // Apply Per-Action Mastery XP in-place on cloned draft
  const masteryDef = registry.masteries.get(snapshot.masteryId);
  if (masteryDef && masteryXpGained > 0) {
    let mProg = account.masteryTracks[snapshot.masteryId];
    if (!mProg) {
      mProg = { level: 0, xp: 0 };
      account.masteryTracks[snapshot.masteryId] = mProg;
    }
    const oldMastLevel = applyXpGainInPlaceFast(mProg, masteryXpGained, masteryDef.xpCurve);
    if (oldMastLevel > 0) {
      events.push({
        type: 'MASTERY_LEVELED_UP',
        masteryId: snapshot.masteryId,
        oldLevel: oldMastLevel,
        newLevel: mProg.level,
      });
    }
  }

  SNAPSHOT_CYCLE_RESULT_SCRATCH.rng = rng;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.succeeded = succeeded;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.rollSample = emitCycleEvents
    ? Math.round(rollValue * 1_000_000) / 1_000_000
    : 0;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.xpGained = xpGained;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.masteryXpGained = masteryXpGained;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.speedPct = bonuses.speedPct;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.toolBroken = toolBroken;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.leveledUp = leveledUp;
  SNAPSHOT_CYCLE_RESULT_SCRATCH.craftedEquipmentOrTool = craftedEquipmentOrTool;
  return SNAPSHOT_CYCLE_RESULT_SCRATCH;
}

const SNAPSHOT_CYCLE_RESULT_SCRATCH = {
  rng: [0, 0, 0, 0] as RngStateTuple,
  succeeded: true,
  rollSample: 0,
  xpGained: 0,
  masteryXpGained: 0,
  speedPct: 0,
  toolBroken: false,
  leveledUp: false,
  craftedEquipmentOrTool: false,
};

export function isQueueStopMet(
  entry: ActionQueueEntry,
  character: CharacterState
): QueueStopCondition['type'] | null {
  const cond = entry.stopCondition;
  if (!cond) {
    if (entry.stopAtCount !== undefined && entry.completedCount >= entry.stopAtCount) {
      return 'count';
    }
    return null;
  }
  switch (cond.type) {
    case 'count':
      return entry.completedCount >= cond.targetCount ? 'count' : null;
    case 'target_level':
      return (character.skills[cond.skillId]?.level ?? 1) >= cond.targetLevel
        ? 'target_level'
        : null;
    case 'resource_exhausted':
      return null;
  }
}

export function canStartAction(
  action: ActionDef,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry = contentRegistry
): boolean {
  const charLevel = character.skills[action.skillId]?.level ?? 1;
  if (charLevel < action.levelReq) return false;

  // Tier 2+ tools are strictly required for higher-tier nodes (T1 gathering allows bare-handed start)
  if (action.toolReq && action.toolReq.minTier >= 2) {
    const equipped = findEquippedTool(character, action.toolReq.toolType, registry);
    if (!equipped || equipped.toolDef.tier < action.toolReq.minTier) {
      return false;
    }
  }

  for (const cond of action.unlockConditions) {
    if (cond.type === 'skill_level' && cond.targetId) {
      if ((character.skills[cond.targetId]?.level ?? 1) < cond.amount) {
        if (!account.unlockedActionIds.includes(action.id)) return false;
      }
    }
  }
  return true;
}

export function startPassiveFromDef(
  passive: PassiveDef,
  action: ActionDef,
  slotIndex: number,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry
) {
  const bonuses = computeSkillBonuses(
    character,
    account,
    {
      skillId: action.skillId,
      masteryId: action.masteryId,
      toolType: action.toolReq?.toolType,
    },
    registry
  );
  const effectiveDuration = computeEffectiveDurationTicks(
    passive.cycleMultiplierTicks,
    bonuses.speedPct
  );
  const equippedTool = action.toolReq
    ? findEquippedTool(character, action.toolReq.toolType, registry)
    : null;
  const snapshot = createActionSnapshot(
    action,
    effectiveDuration,
    equippedTool?.toolDef.tier ?? 0
  );
  const hasInputs = consumeInventoryInputs(character.inventory, snapshot.inputs);
  return {
    slotIndex,
    passiveId: passive.id,
    progressTicks: 0,
    durationTicks: effectiveDuration,
    cyclesCompleted: 0,
    inputsConsumedForCycle: hasInputs,
    waitingForInputs: !hasInputs,
    actionSnapshot: snapshot,
  };
}

export { getStationQsBonus };
