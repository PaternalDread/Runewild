import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  ActionDef,
  ActionQueueEntry,
  ActionSnapshot,
  CharacterState,
  ContentId,
  ItemDef,
  ItemInstance,
  ItemTierDef,
  ItemTierId,
  MasteryDef,
  PassiveDef,
  QueueStopCondition,
  RngStateTuple,
  SaveState,
  SimEvent,
  SkillDef,
} from '../types/schema';
import {
  BASE_INVENTORY_SLOTS,
  STACKABLE_MAX_STACK,
  addItemToContainerWithCap,
  routeItemWithSpillover,
} from './inventoryRules';
import {
  DEFAULT_RAW_GATHER_TIER_WEIGHTS,
  computeQualityScoreFast,
  findEquippedTool,
  findEquippedToolDef,
  getMilestoneQsBonus,
  getStationQsBonus,
  getTierRank,
  rollCraftedItemTierFast,
  rollCraftedItemTierWithMaxRank,
} from './itemTiers';
import {
  computeRaceClassSkillBonuses,
  getDweorgMasterSmithUpgradeChance,
  type RaceClassSkillBonus,
} from './raceClass';
import { recordQuestProgressOnDraft } from './quests';
import {
  CYCLE_MECHANIC_SCRATCH,
  resolveCycleMechanicsInto,
} from './mechanics';
import { nextFloatInPlace, nextIntInPlace } from './rng';
import {
  applyXpGainInPlaceFast,
  getEffectiveMasteryLevel,
  getXpCurveTable,
} from './xp';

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

interface CompiledSynergyEdge {
  sourceSkillId: ContentId;
  perLevels: number;
  value: number;
  /** 0 = yield, 1 = speed, 2 = xp, -1 = other */
  statKind: number;
}

const incomingSynergyCache = new WeakMap<
  ContentRegistry,
  Map<ContentId, readonly CompiledSynergyEdge[]>
>();
let lastSynReg: ContentRegistry | undefined;
let lastSynMap: Map<ContentId, readonly CompiledSynergyEdge[]> | undefined;

const EMPTY_SYNERGIES: readonly CompiledSynergyEdge[] = [];

function getIncomingSynergies(
  registry: ContentRegistry,
  targetSkillId: ContentId
): readonly CompiledSynergyEdge[] {
  let byTarget: Map<ContentId, readonly CompiledSynergyEdge[]> | undefined;
  if (registry === lastSynReg && lastSynMap) {
    byTarget = lastSynMap;
  } else {
    byTarget = incomingSynergyCache.get(registry);
    if (!byTarget) {
      byTarget = new Map();
      const allSkills = registry.skills.all();
      for (let s = 0; s < allSkills.length; s++) {
        const edges = allSkills[s].synergyEdges;
        for (let e = 0; e < edges.length; e++) {
          const edge = edges[e];
          if (edge.perLevels <= 0) continue;
          const stat = edge.effect.stat;
          let statKind = -1;
          if (stat.includes('Yield') || stat.includes('yield')) {
            statKind = 0;
          } else if (stat.includes('Efficiency') || stat.includes('efficiency')) {
            statKind = 1;
          } else if (stat.includes('Xp') || stat.includes('xp')) {
            statKind = 2;
          }
          if (statKind === -1) continue;
          let list = byTarget.get(edge.targetSkillId) as CompiledSynergyEdge[] | undefined;
          if (!list) {
            list = [];
            byTarget.set(edge.targetSkillId, list);
          }
          list.push({
            sourceSkillId: edge.sourceSkillId,
            perLevels: edge.perLevels,
            value: edge.effect.value,
            statKind,
          });
        }
      }
      incomingSynergyCache.set(registry, byTarget);
    }
    lastSynReg = registry;
    lastSynMap = byTarget;
  }
  return byTarget.get(targetSkillId) ?? EMPTY_SYNERGIES;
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

  // Equipped unbroken tool speed + fail-reduction bonuses (zero-allocation)
  let toolTier = 0;
  if (toolType) {
    const toolDef = findEquippedToolDef(character, toolType, registry);
    if (toolDef) {
      toolTier = toolDef.tier;
      speedPct += toolDef.speedBonusPct;
      failReductionPct += toolDef.failReductionPct;
    }
  }

  // Evaluate incoming pre-compiled synergy edges targeting skillId
  const incoming = getIncomingSynergies(registry, skillId);
  for (let i = 0; i < incoming.length; i++) {
    const edge = incoming[i];
    const sourceLevel = character.skills[edge.sourceSkillId]?.level ?? 1;
    if (sourceLevel < edge.perLevels) continue;
    const bonus = ((sourceLevel / edge.perLevels) | 0) * edge.value;
    if (edge.statKind === 0) {
      yieldPct += bonus;
    } else if (edge.statKind === 1) {
      speedPct += bonus;
    } else {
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
  toolTierSnapshot = 0,
  registry: ContentRegistry = contentRegistry
): ActionSnapshot {
  const skillDef = registry.skills.get(action.skillId);
  const isRawGather =
    skillDef?.category === 'gathering' ||
    (action.inputs.length === 0 && action.outputs.length > 0);
  const mechanicType = action.mechanicType ?? skillDef?.mechanicType;
  const mechanicParams = action.mechanicParams ?? skillDef?.mechanicParams;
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
    mechanicType,
    mechanicParams,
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
  cycleNumber?: number;
  isPassive?: boolean;
}) {
  return resolveSnapshotCycleFast(
    params.snapshot,
    params.character,
    params.account,
    params.state,
    params.rng,
    params.registry,
    params.events,
    params.emitCycleEvents ?? true,
    params.cycleNumber ?? 1,
    params.isPassive ?? false
  );
}

export interface SnapshotHotPlan {
  skillDef: SkillDef | undefined;
  skillXpTable: Float64Array | undefined;
  masteryDef: MasteryDef | undefined;
  masteryXpTable: Float64Array | undefined;
  incomingSynergies: readonly CompiledSynergyEdge[];
  raceClassBonus: RaceClassSkillBonus;
  raceLuck: number;
  smithShiftChance: number;
  tiers: readonly ItemTierDef[];
  outputDefs: readonly (ItemDef | undefined)[];
  outputFastStackable: readonly boolean[];
  outputMaxRanks: readonly number[];
  outputInvHint: Int32Array;
  byproductDefs: readonly (ItemDef | undefined)[];
  byproductFastStackable: readonly boolean[];
  byproductInvHint: Int32Array;
  latestActionDef: ActionDef | undefined;
}

export function buildSnapshotHotPlan(
  snapshot: ActionSnapshot,
  character: CharacterState,
  registry: ContentRegistry
): SnapshotHotPlan {
  const skillDef = registry.skills.get(snapshot.skillId);
  const masteryDef = registry.masteries.get(snapshot.masteryId);
  const incomingSynergies = getIncomingSynergies(registry, snapshot.skillId);
  const raceClassBonus = computeRaceClassSkillBonuses(character, snapshot.skillId, registry);
  const raceLuck = registry.races.get(character.raceId)?.attributeMods.luck ?? 0;
  const smithShiftChance = snapshot.recipeId
    ? getDweorgMasterSmithUpgradeChance(character, registry)
    : 0;
  const tiers = registry.itemTiers.all();
  const epicRank = getTierRank('epic', registry);

  const outLen = snapshot.outputs.length;
  const outputDefs: (ItemDef | undefined)[] = new Array(outLen);
  const outputFastStackable: boolean[] = new Array(outLen);
  const outputMaxRanks: number[] = new Array(outLen);
  const outputInvHint = new Int32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const outDef = registry.items.get(snapshot.outputs[i].itemId);
    outputDefs[i] = outDef;
    outputFastStackable[i] = Boolean(
      outDef && outDef.stackable && outDef.kind !== 'equipment' && outDef.kind !== 'tool'
    );
    const matDef = outDef?.materialId ? registry.materials.get(outDef.materialId) : undefined;
    const ceiling = matDef?.maxItemTierCeiling ?? 'common';
    const ceilingRank = getTierRank(ceiling, registry);
    outputMaxRanks[i] = snapshot.allowsHighTierCraft
      ? ceilingRank
      : ceilingRank < epicRank
        ? ceilingRank
        : epicRank;
    outputInvHint[i] = -1;
  }

  const bypLen = snapshot.byproducts.length;
  const byproductDefs: (ItemDef | undefined)[] = new Array(bypLen);
  const byproductFastStackable: boolean[] = new Array(bypLen);
  const byproductInvHint = new Int32Array(bypLen);
  for (let i = 0; i < bypLen; i++) {
    const bypDef = registry.items.get(snapshot.byproducts[i].itemId);
    byproductDefs[i] = bypDef;
    byproductFastStackable[i] = Boolean(
      bypDef && bypDef.stackable && bypDef.kind !== 'equipment' && bypDef.kind !== 'tool'
    );
    byproductInvHint[i] = -1;
  }

  return {
    skillDef,
    skillXpTable: skillDef ? getXpCurveTable(skillDef.xpCurve) : undefined,
    masteryDef,
    masteryXpTable: masteryDef ? getXpCurveTable(masteryDef.xpCurve) : undefined,
    incomingSynergies,
    raceClassBonus,
    raceLuck,
    smithShiftChance,
    tiers,
    outputDefs,
    outputFastStackable,
    outputMaxRanks,
    outputInvHint,
    byproductDefs,
    byproductFastStackable,
    byproductInvHint,
    latestActionDef: snapshot.recipeId ? undefined : registry.actions.get(snapshot.actionId),
  };
}

export function resolveSnapshotCycleFast(
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  state: SaveState | undefined,
  rng: RngStateTuple,
  registry: ContentRegistry,
  events: SimEvent[],
  emitCycleEvents = true,
  cycleNumber = 1,
  isPassive = false,
  hasActiveQuestHint?: boolean,
  plan?: SnapshotHotPlan
): {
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
  let leveledUp = false;
  let craftedEquipmentOrTool = false;

  const skillLevelNow = character.skills[snapshot.skillId]?.level ?? 1;
  let speedPct: number;
  let yieldPct: number;
  let xpPct: number;
  let failReductionPct: number;
  let effectiveMasteryLevel: number;
  let toolTier: number;
  let racialQsBonus: number;
  let classQsBonus: number;

  if (plan) {
    const rawMasteryLevel = account.masteryTracks[snapshot.masteryId]?.level ?? 0;
    effectiveMasteryLevel = getEffectiveMasteryLevel(rawMasteryLevel, skillLevelNow);
    const mDef = plan.masteryDef;
    if (mDef) {
      speedPct = effectiveMasteryLevel * mDef.bonusesPerLevel.speedPct;
      yieldPct = effectiveMasteryLevel * mDef.bonusesPerLevel.yieldPct;
      xpPct = effectiveMasteryLevel * mDef.bonusesPerLevel.xpPct;
      failReductionPct = effectiveMasteryLevel * mDef.bonusesPerLevel.failReductionPct;
      if (effectiveMasteryLevel > 0) {
        const cps = mDef.checkpoints;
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
    } else {
      speedPct = 0;
      yieldPct = 0;
      xpPct = 0;
      failReductionPct = 0;
    }

    toolTier = 0;
    if (snapshot.toolType) {
      const toolDef = findEquippedToolDef(character, snapshot.toolType, registry);
      if (toolDef) {
        toolTier = toolDef.tier;
        speedPct += toolDef.speedBonusPct;
        failReductionPct += toolDef.failReductionPct;
      }
    }

    const incoming = plan.incomingSynergies;
    for (let i = 0; i < incoming.length; i++) {
      const edge = incoming[i];
      const sourceLevel = character.skills[edge.sourceSkillId]?.level ?? 1;
      if (sourceLevel < edge.perLevels) continue;
      const bonus = ((sourceLevel / edge.perLevels) | 0) * edge.value;
      if (edge.statKind === 0) {
        yieldPct += bonus;
      } else if (edge.statKind === 1) {
        speedPct += bonus;
      } else {
        xpPct += bonus;
      }
    }

    const rcb = plan.raceClassBonus;
    xpPct += rcb.xpPct;
    yieldPct += rcb.yieldPct;
    racialQsBonus = rcb.racialQsBonus;
    classQsBonus = rcb.classQsBonus;
  } else {
    const bonuses = computeSkillBonusesInto(
      BONUS_SCRATCH,
      character,
      account,
      snapshot.skillId,
      snapshot.masteryId,
      snapshot.toolType,
      registry
    );
    speedPct = bonuses.speedPct;
    yieldPct = bonuses.yieldPct;
    xpPct = bonuses.xpPct;
    failReductionPct = bonuses.failReductionPct;
    effectiveMasteryLevel = bonuses.effectiveMasteryLevel;
    toolTier = bonuses.toolTier;
    racialQsBonus = bonuses.racialQsBonus;
    classQsBonus = bonuses.classQsBonus;
  }

  const stationTier = snapshot.stationTierSnapshot ?? 0;
  const stationFailReduction = stationTier * 0.01; // +1% fail reduction per station tier

  // Completion failure check
  const effectiveFailChance = Math.max(
    0,
    Math.min(1, snapshot.failureChance - failReductionPct / 100 - stationFailReduction)
  );
  const rollValue = nextFloatInPlace(rng);
  const succeeded = rollValue >= effectiveFailChance;

  let xpGained = 0;
  let masteryXpGained = 0;

  // Phase 0 Generic Skill Mechanic Hook (zero-allocation scratch resolution)
  const resolvedToolTier = snapshot.toolTierSnapshot ?? toolTier;
  const mech =
    snapshot.mechanicType && snapshot.mechanicType !== 'combat_stat_scaling'
      ? resolveCycleMechanicsInto(
          CYCLE_MECHANIC_SCRATCH,
          snapshot.mechanicType,
          snapshot.mechanicParams,
          cycleNumber,
          resolvedToolTier,
          stationTier,
          skillLevelNow,
          isPassive,
          rng,
          account
        )
      : null;

  // Compute QS lazily only when rolling tiered items on success
  let qs = 0;
  if (succeeded && snapshot.tierRollWeights && snapshot.outputs.length > 0) {
    const raceLuck = plan
      ? plan.raceLuck
      : (registry.races.get(character.raceId)?.attributeMods.luck ?? 0);
    qs =
      computeQualityScoreFast(
        skillLevelNow,
        snapshot.levelReq ?? 1,
        effectiveMasteryLevel,
        resolvedToolTier,
        stationTier,
        racialQsBonus,
        classQsBonus,
        raceLuck,
        getMilestoneQsBonus(account, registry),
        snapshot.avgInputTierRank ?? 1
      ) + (mech ? mech.bonusQs : 0);
  }

  if (succeeded) {
    const canFastDiscardCheck =
      state !== undefined &&
      !state.settings.autoDiscardPoorLoot &&
      !state.settings.autoDiscardCommonLoot;

    // Outputs
    for (let i = 0; i < snapshot.outputs.length; i++) {
      const out = snapshot.outputs[i];
      const produce = out.chance >= 1 || nextFloatInPlace(rng) < out.chance;
      if (produce) {
        let qty =
          out.minQty === out.maxQty
            ? out.minQty
            : nextIntInPlace(rng, out.minQty, out.maxQty);

        if (i === 0 && mech && mech.bonusYield > 0) {
          qty += mech.bonusYield;
        }

        if (yieldPct > 0) {
          if (nextFloatInPlace(rng) < Math.min(1, yieldPct / 100)) {
            qty += 1;
          }
        }

        const outDef = plan ? plan.outputDefs[i] : registry.items.get(out.itemId);
        let outputTier: ItemTierId = 'common';
        if (snapshot.tierRollWeights) {
          let maxAllowedRank: number;
          if (plan) {
            maxAllowedRank = plan.outputMaxRanks[i];
            outputTier = rollCraftedItemTierWithMaxRank(
              qs,
              snapshot.tierRollWeights,
              maxAllowedRank,
              rng,
              plan.tiers
            );
          } else {
            const matDef = outDef?.materialId
              ? registry.materials.get(outDef.materialId)
              : undefined;
            const materialCeiling = matDef?.maxItemTierCeiling ?? 'common';
            outputTier = rollCraftedItemTierFast(
              qs,
              snapshot.tierRollWeights,
              materialCeiling,
              !!snapshot.allowsHighTierCraft,
              rng,
              registry
            );
            const ceilingRank = getTierRank(materialCeiling, registry);
            maxAllowedRank = snapshot.allowsHighTierCraft
              ? ceilingRank
              : Math.min(ceilingRank, getTierRank('epic', registry));
          }

          const smithShiftChance = plan
            ? plan.smithShiftChance
            : snapshot.recipeId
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
            const curIdx = tierOrder.indexOf(outputTier);
            if (curIdx >= 0 && curIdx + 1 < tierOrder.length) {
              const candidateTier = tierOrder[curIdx + 1];
              if (getTierRank(candidateTier, registry) <= maxAllowedRank) {
                outputTier = candidateTier;
              }
            }
          }
        }

        if (outDef && (outDef.kind === 'equipment' || outDef.kind === 'tool')) {
          craftedEquipmentOrTool = true;
        }

        if (state) {
          let fastMerged = false;
          const isFastStackable = plan
            ? plan.outputFastStackable[i]
            : Boolean(
                outDef && outDef.stackable && outDef.kind !== 'equipment' && outDef.kind !== 'tool'
              );
          if (canFastDiscardCheck && isFastStackable) {
            const inv = character.inventory;
            if (plan) {
              const hint = plan.outputInvHint[i];
              if (hint >= 0 && hint < inv.length) {
                const hinted = inv[hint];
                if (
                  hinted.itemId === out.itemId &&
                  hinted.tier === outputTier &&
                  !hinted.locked &&
                  hinted.quantity + qty <= STACKABLE_MAX_STACK
                ) {
                  hinted.quantity += qty;
                  fastMerged = true;
                }
              }
            }
            if (!fastMerged) {
              for (let k = inv.length - 1; k >= 0; k--) {
                const slotItem = inv[k];
                if (
                  slotItem.itemId === out.itemId &&
                  slotItem.tier === outputTier &&
                  !slotItem.locked &&
                  slotItem.quantity + qty <= STACKABLE_MAX_STACK
                ) {
                  slotItem.quantity += qty;
                  if (plan && outputTier === 'common') {
                    plan.outputInvHint[i] = k;
                  }
                  fastMerged = true;
                  break;
                }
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

        let hasActiveQuest = hasActiveQuestHint === true;
        if (hasActiveQuestHint === undefined) {
          for (const _ in character.activeQuests) {
            hasActiveQuest = true;
            break;
          }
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
          if (canFastDiscardCheck) {
            const isFastByp = plan
              ? plan.byproductFastStackable[i]
              : (() => {
                  const bypDef = registry.items.get(byp.itemId);
                  return Boolean(
                    bypDef && bypDef.stackable && bypDef.kind !== 'equipment' && bypDef.kind !== 'tool'
                  );
                })();
            if (isFastByp) {
              const inv = character.inventory;
              if (plan) {
                const hint = plan.byproductInvHint[i];
                if (hint >= 0 && hint < inv.length) {
                  const hinted = inv[hint];
                  if (
                    hinted.itemId === byp.itemId &&
                    hinted.tier === 'common' &&
                    !hinted.locked &&
                    hinted.quantity + byp.quantity <= STACKABLE_MAX_STACK
                  ) {
                    hinted.quantity += byp.quantity;
                    fastMerged = true;
                  }
                }
              }
              if (!fastMerged) {
                for (let k = inv.length - 1; k >= 0; k--) {
                  const slotItem = inv[k];
                  if (
                    slotItem.itemId === byp.itemId &&
                    slotItem.tier === 'common' &&
                    !slotItem.locked &&
                    slotItem.quantity + byp.quantity <= STACKABLE_MAX_STACK
                  ) {
                    slotItem.quantity += byp.quantity;
                    if (plan) {
                      plan.byproductInvHint[i] = k;
                    }
                    fastMerged = true;
                    break;
                  }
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

    // Phase 0 mechanic rare byproduct & recipe discovery hooks
    if (mech?.bonusByproductItemId) {
      if (state) {
        routeItemWithSpillover({
          state,
          character,
          spec: { itemId: mech.bonusByproductItemId, tier: 'common', quantity: 1 },
          source: snapshot.recipeId ? 'craft' : 'skill',
          registry,
          events,
          emitDetailed: emitCycleEvents,
        });
      } else {
        addItemToInventory(character.inventory, mech.bonusByproductItemId, 1, registry);
      }
    }
    if (mech?.discoveredRecipeId) {
      if (!account.discoveredRecipeIds.includes(mech.discoveredRecipeId)) {
        account.discoveredRecipeIds.push(mech.discoveredRecipeId);
        events.push({
          type: 'RECIPE_DISCOVERED',
          recipeId: mech.discoveredRecipeId,
          skillId: snapshot.skillId,
        });
      }
    }
    if (mech && mech.backlashHpLossRatio > 0) {
      const hpLoss = Math.max(1, Math.floor(character.maxHp * mech.backlashHpLossRatio));
      character.hp = Math.max(1, character.hp - hpLoss);
    }

    const mechXpMult = mech ? mech.xpMult : 1;
    xpGained = Math.floor(snapshot.xp * (1 + xpPct / 100) * mechXpMult);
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
  if (snapshot.toolType && !(succeeded && mech?.skipToolWear)) {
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
  const skillDef = plan ? plan.skillDef : registry.skills.get(snapshot.skillId);
  if (skillDef && xpGained > 0) {
    let prog = character.skills[snapshot.skillId];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[snapshot.skillId] = prog;
    }
    const oldLevel = applyXpGainInPlaceFast(prog, xpGained, skillDef.xpCurve, plan?.skillXpTable);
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
  const masteryDef = plan ? plan.masteryDef : registry.masteries.get(snapshot.masteryId);
  if (masteryDef && masteryXpGained > 0) {
    let mProg = account.masteryTracks[snapshot.masteryId];
    if (!mProg) {
      mProg = { level: 0, xp: 0 };
      account.masteryTracks[snapshot.masteryId] = mProg;
    }
    const oldMastLevel = applyXpGainInPlaceFast(
      mProg,
      masteryXpGained,
      masteryDef.xpCurve,
      plan?.masteryXpTable
    );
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
  SNAPSHOT_CYCLE_RESULT_SCRATCH.speedPct = speedPct;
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
    equippedTool?.toolDef.tier ?? 0,
    registry
  );
  if (passive.mechanicType) {
    snapshot.mechanicType = passive.mechanicType;
  }
  if (passive.mechanicParams) {
    snapshot.mechanicParams = passive.mechanicParams;
  }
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
