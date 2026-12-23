import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  AccountStats,
  ActionDef,
  ActionQueueEntry,
  ActionSnapshot,
  ActiveTaskState,
  CharacterState,
  CharacterStats,
  ContentId,
  ItemDef,
  ItemInstance,
  ItemTierDef,
  ItemTierId,
  MasteryDef,
  PassiveDef,
  QueueStopCondition,
  RecipeDef,
  RngStateTuple,
  SaveState,
  SimEvent,
  SkillDef,
} from '../types/schema';
import {
  STACKABLE_MAX_STACK,
  addItemToContainerWithCap,
  getCharacterMaxInventorySlots,
  routeItemWithSpillover,
} from './inventoryRules';
import {
  DEFAULT_RAW_GATHER_TIER_WEIGHTS,
  computeQualityScoreFast,
  findEquippedTool,
  findEquippedToolDef,
  getMilestoneQsBonus,
  getStationQsBonus,
  getStationSpeedBonusPct,
  getTierRank,
  rollCraftedItemTierFast,
  rollCraftedItemTierWithMaxRank,
} from './itemTiers';
import { getCanonicalRarityForItem } from './v100Formulas';
import { getAccountMaxCraftOrShopRarity } from './worldTierRules';
import { computeTalentSkillBonuses } from './talents';
import { getSkillMutationBonuses } from './skillMutations';
import {
  computeRaceClassSkillBonuses,
  getDweorgMasterSmithUpgradeChance,
  type RaceClassSkillBonus,
} from './raceClass';
import { creditPartyQuestProgressOnDraft, recordQuestProgressOnDraft } from './quests';
import {
  CYCLE_MECHANIC_SCRATCH,
  resolveCycleMechanicsInto,
} from './mechanics';
import { nextFloatInPlace, nextIntInPlace } from './rng';
import {
  applyXpGainInPlaceFast,
  computeLegacyUpgradeXpMult,
  computeRebirthPrestigeXpMult,
  computeTotalXpWithMultipliers,
  getEffectiveMasteryLevel,
  getEffectiveRebirthPrestigeCount,
  getXpCurveTable,
  type SkillProgress,
} from './xp';
import {
  computeActiveEventBonuses,
  getAccountLevelBonuses,
  getLegacyUpgradeBonuses,
  getWorldTierDef,
  grantAccountXpOnDraft,
  grantEndgameCurrencyOnDraft,
} from './endgame';
import { getSetSkillBonusesForCategory, type SetSkillBonusAggregate } from './equipmentSets';
import {
  ensureAccountStats,
  ensureCharacterStats,
  recordGatherOrCraftStatInPlace,
} from './stats';

// Capture constant once at module load to avoid cross-module ESM live-binding getter calls in hot loops
const LOCAL_STACKABLE_MAX_STACK = STACKABLE_MAX_STACK;

// Module-local exact Xoshiro128** helpers (bit-for-bit identical to ./rng) to allow V8 inlining in hot loops
function fastNextFloatInPlace(state: RngStateTuple): number {
  const s0 = state[0];
  const s1 = state[1];
  const m5 = Math.imul(s1, 5) >>> 0;
  const rot7 = ((m5 << 7) | (m5 >>> 25)) >>> 0;
  const result = Math.imul(rot7, 9) >>> 0;
  const t = (s1 << 9) >>> 0;
  let n2 = (state[2] ^ s0) >>> 0;
  const n3 = (state[3] ^ s1) >>> 0;
  state[1] = (s1 ^ n2) >>> 0;
  state[0] = (s0 ^ n3) >>> 0;
  n2 = (n2 ^ t) >>> 0;
  state[2] = n2;
  state[3] = ((n3 << 11) | (n3 >>> 21)) >>> 0;
  return result / 0x100000000;
}

function fastNextIntInPlace(
  state: RngStateTuple,
  minInclusive: number,
  maxInclusive: number
): number {
  const min = Math.ceil(minInclusive);
  const max = Math.floor(maxInclusive);
  if (max <= min) {
    return min;
  }
  const span = max - min + 1;
  return min + Math.floor(fastNextFloatInPlace(state) * span);
}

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

  // Equipped tool speed + fail-reduction bonuses (zero-allocation; 0-durability tools suffer -99% penalty)
  let toolTier = 0;
  if (toolType) {
    const toolDef = findEquippedToolDef(character, toolType, registry);
    if (toolDef) {
      const equippedInst = character.toolBelt[toolType];
      const durMult = equippedInst && (equippedInst.durability ?? 0) <= 0 ? 0.01 : 1;
      toolTier = toolDef.tier * durMult;
      speedPct += toolDef.speedBonusPct * durMult;
      failReductionPct += toolDef.failReductionPct * durMult;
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

  // Evaluate Part 3B Endgame Bonuses (Account Level, Legacy Upgrades, World Tier XP, Active World Events)
  const accBonus = getAccountLevelBonuses(account.accountLevel ?? 1);
  const legBonus = getLegacyUpgradeBonuses(account);
  const wtDef = getWorldTierDef(account.activeWorldTier ?? 1);
  const evtBonus = computeActiveEventBonuses(account, registry);
  const wtXpPct = (wtDef.xpMult - 1) * 100;

  // Evaluate v0.7.0 Equipment Set Skill Bonuses (including 11pc Skill Category Hybrid + Tool Master Bonus)
  const skillDef = registry.skills.get(skillId);
  const setSkillBonus = getSetSkillBonusesForCategory(character, skillDef?.category, registry);

  // Evaluate v1.0.2 Cooperative Gathering & Crafting/Workshop Party Assist Aura
  // Assisting members NEVER self-pause, NEVER double-count leader yield, and NEVER consume crafting inputs twice.
  let partySpeedPct = 0;
  let partyYieldPct = 0;
  let partyQsBonus = 0;
  let partyFailReductionPct = 0;
  const party = account.partyState;
  if (party && party.active && party.members.length > 1) {
    if (
      party.mode === 'gathering' &&
      party.members.some((m) => m.characterId === character.id && !m.standby)
    ) {
      let assistingCount = 0;
      for (let i = 0; i < party.members.length; i++) {
        const m = party.members[i];
        if (m.characterId === character.id || m.standby) continue;
        if (assistingCount >= 7) break;
        assistingCount++;
      }
      partySpeedPct = Math.min(28, assistingCount * 3);
      partyYieldPct = Math.min(38.5, assistingCount * 4);
      partyQsBonus = Math.min(0.56, Number((assistingCount * 0.05).toFixed(3)));
    } else if (party.mode === 'crafting' && party.leaderId === character.id) {
      let assistingCount = 0;
      for (let i = 0; i < party.members.length; i++) {
        const m = party.members[i];
        if (m.characterId === party.leaderId || m.standby) continue;
        if (assistingCount >= 7) break;
        assistingCount++;
      }
      partySpeedPct = Math.min(28, assistingCount * 3);
      partyQsBonus = Math.min(0.7, Number((assistingCount * 0.06).toFixed(3)));
      partyFailReductionPct = Math.min(17.5, assistingCount * 2);
      partyYieldPct = Math.min(14, Number((assistingCount * 1.5).toFixed(2)));
    }
  }

  // Evaluate v1.0.0 Active Consumable Buffs
  let buffSpeedPct = 0;
  let buffYieldPct = 0;
  let buffXpPct = 0;
  let buffQsBonus = 0;
  const activeBuffs = character.activeConsumables;
  if (activeBuffs && activeBuffs.length > 0) {
    for (let i = 0; i < activeBuffs.length; i++) {
      const b = activeBuffs[i];
      if (b.remainingTicks <= 0) continue;
      for (let m = 0; m < b.modifiers.length; m++) {
        const mod = b.modifiers[m];
        if (mod.stat === 'speedPct' || mod.stat === 'gatheringSpeedPct' || mod.stat === 'craftingSpeedPct') {
          buffSpeedPct += mod.value;
        } else if (mod.stat === 'yieldPct') {
          buffYieldPct += mod.value;
        } else if (mod.stat === 'xpPct' || mod.stat === 'allXpPct') {
          buffXpPct += mod.value;
        } else if (mod.stat === 'qsBonus' || mod.stat === 'craftingQs') {
          buffQsBonus += mod.value;
        }
      }
    }
  }

  // Evaluate v1.1.0 Part 4 Tree 3 Signature/Mastery dynamic talent skill bonuses
  const talentSkillBonus = computeTalentSkillBonuses(character, skillId, registry);

  const mutBonus = getSkillMutationBonuses(character, skillId);
  const mutXpPct = (mutBonus.xpMult - 1) * 100;
  speedPct += mutBonus.speedBonusPct;
  yieldPct += mutBonus.yieldBonusPct;
  const mutQsBonus = mutBonus.qualityBonusPct / 100;

  speedPct +=
    evtBonus.speedPct + setSkillBonus.speedPct + partySpeedPct + buffSpeedPct + talentSkillBonus.speedPct;
  yieldPct +=
    accBonus.yieldPct +
    legBonus.yieldPct +
    evtBonus.yieldPct +
    setSkillBonus.yieldPct +
    partyYieldPct +
    buffYieldPct +
    talentSkillBonus.yieldPct;
  const otherXpPct =
    xpPct +
    accBonus.xpPct +
    wtXpPct +
    evtBonus.xpPct +
    setSkillBonus.xpPct +
    buffXpPct +
    talentSkillBonus.xpPct +
    mutXpPct;
  const legacyXpMult = computeLegacyUpgradeXpMult(account.legacyUpgrades);
  const rebirthXpMult = computeRebirthPrestigeXpMult(getEffectiveRebirthPrestigeCount(account));
  const combinedXpMult = Math.max(0.1, 1 + otherXpPct / 100) * legacyXpMult * rebirthXpMult;
  xpPct = Number(((combinedXpMult - 1) * 100).toFixed(4));
  failReductionPct += setSkillBonus.failReductionPct + partyFailReductionPct;

  out.speedPct = speedPct;
  out.yieldPct = yieldPct;
  out.xpPct = xpPct;
  out.failReductionPct = failReductionPct;
  out.effectiveMasteryLevel = effectiveMasteryLevel;
  out.toolTier = toolTier;
  out.racialQsBonus =
    raceClassBonus.racialQsBonus +
    accBonus.qsBonus +
    legBonus.qsBonus +
    evtBonus.qsBonus +
    setSkillBonus.qsBonus +
    partyQsBonus +
    buffQsBonus +
    talentSkillBonus.qsBonus +
    mutQsBonus;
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
): {
  ok: boolean;
  avgInputTierRank: number;
  minInputTierRank?: number;
  maxInputTierRank?: number;
} {
  if (inputs.length === 0) return { ok: true, avgInputTierRank: 1 };

  // Zero-allocation single-input fast path (covers 90%+ of smelting/refining/processing recipes)
  if (inputs.length === 1) {
    const req = inputs[0];
    if (preferHighestTier) {
      let bestIdx = -1;
      let bestRank = -1;
      for (let i = 0; i < inventory.length; i++) {
        const inst = inventory[i];
        if (inst.itemId === req.itemId && inst.quantity > 0) {
          const rank = getTierRank(inst.tier, registry);
          if (rank > bestRank) {
            bestRank = rank;
            bestIdx = i;
          }
        }
      }
      if (bestIdx === -1) return { ok: false, avgInputTierRank: 1 };
      const bestInst = inventory[bestIdx];
      if (bestInst.quantity >= req.quantity) {
        bestInst.quantity -= req.quantity;
        if (bestInst.quantity <= 0) {
          inventory.splice(bestIdx, 1);
        }
        return {
          ok: true,
          avgInputTierRank: bestRank,
          minInputTierRank: bestRank,
          maxInputTierRank: bestRank,
        };
      }
    } else {
      for (let i = 0; i < inventory.length; i++) {
        const inst = inventory[i];
        if (inst.itemId === req.itemId && inst.quantity >= req.quantity) {
          const rank = getTierRank(inst.tier, registry);
          inst.quantity -= req.quantity;
          if (inst.quantity <= 0) {
            inventory.splice(i, 1);
          }
          return {
            ok: true,
            avgInputTierRank: rank,
            minInputTierRank: rank,
            maxInputTierRank: rank,
          };
        }
      }
    }
  }

  if (!hasInventoryInputs(inventory, inputs)) return { ok: false, avgInputTierRank: 1 };

  let totalRankWeight = 0;
  let totalConsumed = 0;
  let minRank = Infinity;
  let maxRank = -Infinity;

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
          const rank = getTierRank(inst.tier, registry);
          if (rank < minRank) minRank = rank;
          if (rank > maxRank) maxRank = rank;
          totalRankWeight += rank * take;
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
            const rank = getTierRank(inst.tier, registry);
            if (rank < minRank) minRank = rank;
            if (rank > maxRank) maxRank = rank;
            totalRankWeight += rank * take;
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
          const rank = getTierRank(inst.tier, registry);
          if (rank < minRank) minRank = rank;
          if (rank > maxRank) maxRank = rank;
          totalRankWeight += rank * take;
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
    minInputTierRank: totalConsumed > 0 ? minRank : undefined,
    maxInputTierRank: totalConsumed > 0 ? maxRank : undefined,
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

export function countCombinedItemQty(
  inventory: readonly ItemInstance[],
  bankItems: readonly ItemInstance[] | undefined,
  itemId: ContentId
): number {
  let total = 0;
  for (let i = 0; i < inventory.length; i++) {
    if (inventory[i].itemId === itemId) total += inventory[i].quantity;
  }
  if (bankItems) {
    for (let i = 0; i < bankItems.length; i++) {
      if (bankItems[i].itemId === itemId) total += bankItems[i].quantity;
    }
  }
  return total;
}

export function hasCombinedInputs(
  inventory: readonly ItemInstance[],
  bankItems: readonly ItemInstance[] | undefined,
  inputs: readonly { itemId: ContentId; quantity: number }[]
): boolean {
  const inputLen = inputs.length;
  if (inputLen === 0) return true;
  if (!bankItems || bankItems.length === 0) {
    return hasInventoryInputs(inventory, inputs);
  }
  for (let i = 0; i < inputLen; i++) {
    const req = inputs[i];
    if (countCombinedItemQty(inventory, bankItems, req.itemId) < req.quantity) {
      return false;
    }
  }
  return true;
}

export function consumeCombinedInputsWithMeta(
  inventory: ItemInstance[],
  bankItems: ItemInstance[] | undefined,
  inputs: readonly { itemId: ContentId; quantity: number }[],
  registry: ContentRegistry = contentRegistry,
  preferHighestTier = true
): {
  ok: boolean;
  avgInputTierRank: number;
  minInputTierRank?: number;
  maxInputTierRank?: number;
} {
  if (inputs.length === 0) return { ok: true, avgInputTierRank: 1 };
  if (!bankItems || bankItems.length === 0) {
    return consumeInventoryInputsWithMeta(inventory, inputs, registry, preferHighestTier);
  }
  if (!hasCombinedInputs(inventory, bankItems, inputs)) {
    return { ok: false, avgInputTierRank: 1 };
  }

  let totalRankWeight = 0;
  let totalConsumed = 0;
  let minRank = Infinity;
  let maxRank = -Infinity;

  const consumeFromList = (list: ItemInstance[], itemId: ContentId, needed: number): number => {
    let remaining = needed;
    if (remaining <= 0) return 0;
    if (preferHighestTier) {
      const matchingIndices: number[] = [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].itemId === itemId && list[i].quantity > 0) {
          matchingIndices.push(i);
        }
      }
      if (matchingIndices.length > 1) {
        matchingIndices.sort((a, b) => {
          const rankDiff =
            getTierRank(list[b].tier, registry) - getTierRank(list[a].tier, registry);
          return rankDiff !== 0 ? rankDiff : a - b;
        });
      }
      for (let m = 0; m < matchingIndices.length && remaining > 0; m++) {
        const inst = list[matchingIndices[m]];
        const take = Math.min(remaining, inst.quantity);
        if (take > 0) {
          const rank = getTierRank(inst.tier, registry);
          if (rank < minRank) minRank = rank;
          if (rank > maxRank) maxRank = rank;
          totalRankWeight += rank * take;
          totalConsumed += take;
          inst.quantity -= take;
          remaining -= take;
        }
      }
    } else {
      for (let i = 0; i < list.length && remaining > 0; i++) {
        const inst = list[i];
        if (inst.itemId !== itemId || inst.quantity <= 0) continue;
        const take = Math.min(remaining, inst.quantity);
        if (take > 0) {
          const rank = getTierRank(inst.tier, registry);
          if (rank < minRank) minRank = rank;
          if (rank > maxRank) maxRank = rank;
          totalRankWeight += rank * take;
          totalConsumed += take;
          inst.quantity -= take;
          remaining -= take;
        }
      }
    }
    return remaining;
  };

  for (const req of inputs) {
    // Consume from carried inventory first, then pull remainder from Shared Bank
    const remAfterInv = consumeFromList(inventory, req.itemId, req.quantity);
    if (remAfterInv > 0) {
      consumeFromList(bankItems, req.itemId, remAfterInv);
    }
  }

  for (let i = inventory.length - 1; i >= 0; i--) {
    if (inventory[i].quantity <= 0) inventory.splice(i, 1);
  }
  for (let i = bankItems.length - 1; i >= 0; i--) {
    if (bankItems[i].quantity <= 0) bankItems.splice(i, 1);
  }

  return {
    ok: true,
    avgInputTierRank: totalConsumed > 0 ? totalRankWeight / totalConsumed : 1,
    minInputTierRank: totalConsumed > 0 ? minRank : undefined,
    maxInputTierRank: totalConsumed > 0 ? maxRank : undefined,
  };
}

export function consumeCombinedInputs(
  inventory: ItemInstance[],
  bankItems: ItemInstance[] | undefined,
  inputs: readonly { itemId: ContentId; quantity: number }[]
): boolean {
  if (inputs.length === 0) return true;
  if (!bankItems || bankItems.length === 0) {
    return consumeInventoryInputs(inventory, inputs);
  }
  if (!hasCombinedInputs(inventory, bankItems, inputs)) return false;

  for (let i = 0; i < inputs.length; i++) {
    const req = inputs[i];
    let remaining = req.quantity;
    for (let j = 0; j < inventory.length && remaining > 0; j++) {
      const inst = inventory[j];
      if (inst.itemId !== req.itemId || inst.quantity <= 0) continue;
      const take = Math.min(remaining, inst.quantity);
      inst.quantity -= take;
      remaining -= take;
    }
    for (let j = 0; j < bankItems.length && remaining > 0; j++) {
      const inst = bankItems[j];
      if (inst.itemId !== req.itemId || inst.quantity <= 0) continue;
      const take = Math.min(remaining, inst.quantity);
      inst.quantity -= take;
      remaining -= take;
    }
  }

  for (let i = inventory.length - 1; i >= 0; i--) {
    if (inventory[i].quantity <= 0) inventory.splice(i, 1);
  }
  for (let i = bankItems.length - 1; i >= 0; i--) {
    if (bankItems[i].quantity <= 0) bankItems.splice(i, 1);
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

function tierIdToSlotIndex(tier: ItemTierId): number {
  switch (tier) {
    case 'poor':
      return 0;
    case 'common':
      return 1;
    case 'uncommon':
      return 2;
    case 'rare':
      return 3;
    case 'epic':
      return 4;
    case 'artifact':
      return 5;
    case 'transcendent':
      return 6;
    default:
      return 1;
  }
}

export interface SnapshotHotPlanCold {
  incomingSynergies: readonly CompiledSynergyEdge[];
  synergyProgs: readonly (SkillProgress | undefined)[];
  cachedSkillLv: number;
  cachedRawMasteryLv: number;
  cachedMstSpeedPct: number;
  cachedMstYieldPct: number;
  cachedMstXpPct: number;
  cachedMstFailRedPct: number;
  cachedToolSpeedPct: number;
  cachedToolFailRedPct: number;
  raceClassBonus: RaceClassSkillBonus;
  raceLuck: number;
  smithShiftChance: number;
  tiers: readonly ItemTierDef[];
  tierSlotIndices: Uint8Array;
  outputDefs: readonly (ItemDef | undefined)[];
  outputFastStackable: readonly boolean[];
  outputMaxRanks: readonly number[];
  outputFixedRarity: readonly (ItemTierId | null)[];
  outputInvHint: Int32Array;
  byproductDefs: readonly (ItemDef | undefined)[];
  mechBypItemId: ContentId | undefined;
  mechBypFastStackable: boolean;
  mechBypInvHint: number;
  cachedAccountLevel: number;
  cachedWorldTier: number;
  cachedPrestigeCount: number;
  cachedLegXpRank: number;
  cachedLegacyXpMult: number;
  cachedRebirthXpMult: number;
  cachedMetaSpeedPct: number;
  cachedMetaYieldPct: number;
  cachedMetaXpPct: number;
  cachedMetaQsBonus: number;
  cachedMilestoneLen: number;
  cachedMilestoneQsBonus: number;
  cachedTierQs: number;
  cachedTierMaxRank: number;
  cachedTierWeights: Float64Array;
  cachedTierLastIdx: number;
  cachedTierQsAlt: number;
  cachedTierMaxRankAlt: number;
  cachedTierWeightsAlt: Float64Array;
  cachedTierLastIdxAlt: number;
  setSkillBonus: SetSkillBonusAggregate;
  partyAuraMode: 0 | 1 | 2;
  partyAuraSkillProgs: readonly (SkillProgress | undefined)[];
  partyAuraMemberCount: number;
  cachedPartyAuraLvSum: number;
  cachedPartySpeedPct: number;
  cachedPartyYieldPct: number;
  cachedPartyQsBonus: number;
  cachedPartyFailRedPct: number;
  cachedSynLvSum: number;
  cachedSynSpeedPct: number;
  cachedSynYieldPct: number;
  cachedSynXpPct: number;
  cachedPartyAuraVer: number;
  cachedSynVer: number;
  cachedQsSkillLv: number;
  cachedQsMasteryLv: number;
  cachedQsToolTier: number;
  cachedQsRacial: number;
  cachedBaseQs: number;
  hasZeroFailure: boolean;
  cachedTotalYieldPct: number;
  cachedTotalXpPct: number;
  cachedTotalFailRedPct: number;
  cachedTotalRacialQs: number;
  cachedTotalClassQs: number;
  cachedTotalToolTier: number;
  scratchYieldPct: number;
  scratchMechBonusYield: number;
  scratchMechBonusQs: number;
  scratchSkillLv: number;
  scratchEffMastLv: number;
  scratchToolTier: number;
  scratchStationTier: number;
  scratchRacialQs: number;
  scratchClassQs: number;
}

export interface SnapshotHotPlan {
  cold: SnapshotHotPlanCold;
  skillDef: SkillDef | undefined;
  skillXpTable: Float64Array | undefined;
  skillProg: SkillProgress;
  masteryDef: MasteryDef | undefined;
  masteryXpTable: Float64Array | undefined;
  masteryProg: SkillProgress;
  cachedEffectiveMasteryLv: number;
  cachedToolInst: ItemInstance | null | undefined;
  cachedToolTier: number;
  outputTierInvHint: Int32Array;
  byproductFastStackable: readonly boolean[];
  byproductInvHint: Int32Array;
  latestActionDef: ActionDef | undefined;
  latestRecipeDef: RecipeDef | undefined;
  recipeHasCurrencyCost: boolean;
  cachedStationTier: number;
  cachedStationSpeedPct: number;
  cachedLastSpeedPct: number;
  cachedTierTotalWeight: number;
  cachedTierTotalWeightAlt: number;
  charStats: CharacterStats;
  acctStats: AccountStats;
  sharedEpoch?: { skillLevelVer: number };
  cachedQsMilestoneLen: number;
  isNodeQualityMech: boolean;
  rareNodeChance: number;
  rareYieldBonus: number;
  rareQsBonus: number;
  endgameCurrencyKind: 0 | 1 | 2;
  canInlineSingleOutput: boolean;
  cachedSteadySkillLv: number;
  cachedSteadyMastLv: number;
  cachedSteadyAccLv: number;
  cachedSteadyWt: number;
  cachedSteadyEpochVer: number;
  cachedSteadyToolBroken: number;
  cachedTotalSpeedPct: number;
  cachedTierCumW: Float64Array;
  cachedTierActiveIds: ItemTierId[];
  cachedTierActiveSlots: Uint8Array;
  cachedTierActiveLen: number;
  cachedTierCumWAlt: Float64Array;
  cachedTierActiveIdsAlt: ItemTierId[];
  cachedTierActiveSlotsAlt: Uint8Array;
  cachedTierActiveLenAlt: number;
  maxInvSlots: number;
  canFastDiscard: boolean;
  forceTranscendent: boolean;
  canFastRepeatStatic: boolean;
  canUltraFastStatic: boolean;
  hasTierWeights: boolean;
  cachedOut0ItemId: ContentId;
  cachedOut0Chance: number;
  cachedOut0MinQty: number;
  cachedOut0MaxQty: number;
  cachedBypLen: number;
  cachedOutPlusByp: number;
  cachedByp0ItemId: ContentId;
  cachedByp0Qty: number;
  cachedByp0Chance: number;
  cachedHasOutputs: boolean;
  cachedSteadyFailChance: number;
  cachedSteadyRareNodeChance: number;
  cachedSteadyYieldProb: number;
  cachedSteadyXpGained: number;
  cachedSteadyMastXpGained: number;
  cachedBaseTierReady: boolean;
  cachedAltTierReady: boolean;
  cachedSkillNextReq: number;
  cachedMastNextReq: number;
}

export function buildSnapshotHotPlan(
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry,
  state?: SaveState,
  sharedEpoch?: { skillLevelVer: number }
): SnapshotHotPlan {
  const skillDef = registry.skills.get(snapshot.skillId);
  const masteryDef = registry.masteries.get(snapshot.masteryId);
  let skillProg = character.skills[snapshot.skillId];
  if (!skillProg) {
    skillProg = { level: 1, xp: 0 };
    character.skills[snapshot.skillId] = skillProg;
  }
  let masteryProg = account.masteryTracks[snapshot.masteryId];
  if (!masteryProg) {
    masteryProg = { level: 0, xp: 0 };
    account.masteryTracks[snapshot.masteryId] = masteryProg;
  }
  const incomingSynergies = getIncomingSynergies(registry, snapshot.skillId);
  const synergyProgs: (SkillProgress | undefined)[] = new Array(incomingSynergies.length);
  for (let i = 0; i < incomingSynergies.length; i++) {
    synergyProgs[i] = character.skills[incomingSynergies[i].sourceSkillId];
  }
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
  const outputFixedRarity: (ItemTierId | null)[] = new Array(outLen);
  const outputInvHint = new Int32Array(outLen);
  const outputTierInvHint = new Int32Array(outLen * 7);
  outputTierInvHint.fill(-1);
  const accountCraftMaxRank =
    snapshot.recipeId && !state?.settings.devCheats?.ignoreRequirements
      ? getTierRank(getAccountMaxCraftOrShopRarity(account), registry)
      : 6;

  for (let i = 0; i < outLen; i++) {
    const outItemId = snapshot.outputs[i].itemId;
    const outDef = registry.items.get(outItemId);
    outputDefs[i] = outDef;
    outputFastStackable[i] = Boolean(
      outDef && outDef.stackable && outDef.kind !== 'equipment' && outDef.kind !== 'tool'
    );
    const matDef = outDef?.materialId ? registry.materials.get(outDef.materialId) : undefined;
    const ceiling = matDef?.maxItemTierCeiling ?? 'common';
    const ceilingRank = getTierRank(ceiling, registry);
    const rawMaxRank = snapshot.allowsHighTierCraft
      ? ceilingRank
      : ceilingRank < epicRank
        ? ceilingRank
        : epicRank;
    outputMaxRanks[i] = rawMaxRank < accountCraftMaxRank ? rawMaxRank : accountCraftMaxRank;
    const canonProbe = getCanonicalRarityForItem(outItemId, 'common', outDef);
    const canonProbe2 = getCanonicalRarityForItem(outItemId, 'rare', outDef);
    outputFixedRarity[i] = canonProbe === canonProbe2 ? canonProbe : null;
    outputInvHint[i] = -1;
  }
  const tierSlotIndices = new Uint8Array(tiers.length);
  for (let t = 0; t < tiers.length; t++) {
    tierSlotIndices[t] = tierIdToSlotIndex(tiers[t].id);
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

  const mechBypItemId = snapshot.mechanicParams?.rareByproductItemId;
  const mechBypDef = mechBypItemId ? registry.items.get(mechBypItemId) : undefined;
  const mechBypFastStackable = Boolean(
    mechBypDef && mechBypDef.stackable && mechBypDef.kind !== 'equipment' && mechBypDef.kind !== 'tool'
  );

  const latestRecipeDef = snapshot.recipeId ? registry.recipes.get(snapshot.recipeId) : undefined;
  const recipeHasCurrencyCost = Boolean(
    latestRecipeDef?.currencyCosts &&
      Object.values(latestRecipeDef.currencyCosts).some((v) => (v ?? 0) > 0)
  );
  const cachedStationTier = latestRecipeDef?.stationReq
    ? (account.workshopStations[latestRecipeDef.stationReq.stationId] ?? 0)
    : 0;
  const cachedStationSpeedPct = latestRecipeDef?.stationReq
    ? getStationSpeedBonusPct(latestRecipeDef.stationReq.stationId, cachedStationTier, registry)
    : 0;

  let partyAuraMode: 0 | 1 | 2 = 0;
  const partyAuraSkillProgs: (SkillProgress | undefined)[] = [];
  const party = account.partyState;
  if (party && party.active && party.members.length > 1) {
    if (
      party.mode === 'gathering' &&
      party.members.some((m) => m.characterId === character.id && !m.standby)
    ) {
      partyAuraMode = 1;
      for (let i = 0; i < party.members.length && partyAuraSkillProgs.length < 7; i++) {
        const m = party.members[i];
        if (m.characterId === character.id || m.standby) continue;
        const mChar = state?.characters[m.characterId];
        if (mChar?.partyPaused) continue;
        partyAuraSkillProgs.push(mChar ? mChar.skills[snapshot.skillId] : undefined);
      }
    } else if (party.mode === 'crafting' && party.leaderId === character.id) {
      partyAuraMode = 2;
      for (let i = 0; i < party.members.length && partyAuraSkillProgs.length < 7; i++) {
        const m = party.members[i];
        if (m.characterId === party.leaderId || m.standby) continue;
        const mChar = state?.characters[m.characterId];
        if (mChar?.partyPaused) continue;
        partyAuraSkillProgs.push(mChar ? mChar.skills[snapshot.skillId] : undefined);
      }
    }
  }

  const setSkillBonus = getSetSkillBonusesForCategory(character, skillDef?.category, registry);
  const isNodeQualityMech = snapshot.mechanicType === 'node_quality_and_tool';
  const mp = snapshot.mechanicParams;
  const endgameCurrencyKind: 0 | 1 | 2 =
    snapshot.skillId === 'runecrafting'
      ? 2
      : snapshot.skillId === 'archaeology' || snapshot.skillId === 'spelunking'
        ? 1
        : 0;
  const canInlineSingleOutput =
    outLen === 1 &&
    !snapshot.recipeId &&
    snapshot.minInputTierRank === undefined &&
    snapshot.maxInputTierRank === undefined &&
    outputFastStackable[0] &&
    outputFixedRarity[0] === null &&
    smithShiftChance === 0 &&
    setSkillBonus.doubleCraftPct === 0;

  const latestActionDef = snapshot.recipeId ? undefined : registry.actions.get(snapshot.actionId);
  const canFastRepeatStatic =
    !snapshot.recipeId &&
    snapshot.inputs.length === 0 &&
    latestActionDef !== undefined &&
    (!latestActionDef.toolReq || latestActionDef.toolReq.minTier < 2);
  const canFastDiscard =
    state !== undefined &&
    !state.settings.autoDiscardPoorLoot &&
    !state.settings.autoDiscardCommonLoot;
  const forceTranscendent = Boolean(state?.settings.devCheats?.forceTranscendent);
  const canUltraFastStatic =
    canInlineSingleOutput &&
    canFastDiscard &&
    !forceTranscendent &&
    canFastRepeatStatic &&
    endgameCurrencyKind === 0 &&
    (isNodeQualityMech || !snapshot.mechanicType || snapshot.mechanicType === 'combat_stat_scaling') &&
    bypLen <= 1 &&
    (bypLen === 0 || byproductFastStackable[0]);

  const out0 = outLen > 0 ? snapshot.outputs[0] : undefined;
  const byp0 = bypLen > 0 ? snapshot.byproducts[0] : undefined;

  const cold: SnapshotHotPlanCold = {
    incomingSynergies,
    synergyProgs,
    cachedSkillLv: -1,
    cachedRawMasteryLv: -1,
    cachedMstSpeedPct: 0,
    cachedMstYieldPct: 0,
    cachedMstXpPct: 0,
    cachedMstFailRedPct: 0,
    cachedToolSpeedPct: 0,
    cachedToolFailRedPct: 0,
    raceClassBonus,
    raceLuck,
    smithShiftChance,
    tiers,
    tierSlotIndices,
    outputDefs,
    outputFastStackable,
    outputMaxRanks,
    outputFixedRarity,
    outputInvHint,
    byproductDefs,
    mechBypItemId,
    mechBypFastStackable,
    mechBypInvHint: -1,
    cachedAccountLevel: -1,
    cachedWorldTier: -1,
    cachedPrestigeCount: -1,
    cachedLegXpRank: -1,
    cachedLegacyXpMult: 1,
    cachedRebirthXpMult: 1,
    cachedMetaSpeedPct: 0,
    cachedMetaYieldPct: 0,
    cachedMetaXpPct: 0,
    cachedMetaQsBonus: 0,
    cachedMilestoneLen: -1,
    cachedMilestoneQsBonus: 0,
    cachedTierQs: Number.NaN,
    cachedTierMaxRank: -1,
    cachedTierWeights: new Float64Array(8),
    cachedTierLastIdx: -1,
    cachedTierQsAlt: Number.NaN,
    cachedTierMaxRankAlt: -1,
    cachedTierWeightsAlt: new Float64Array(8),
    cachedTierLastIdxAlt: -1,
    setSkillBonus,
    partyAuraMode,
    partyAuraSkillProgs,
    partyAuraMemberCount: partyAuraSkillProgs.length,
    cachedPartyAuraLvSum: -1,
    cachedPartySpeedPct: 0,
    cachedPartyYieldPct: 0,
    cachedPartyQsBonus: 0,
    cachedPartyFailRedPct: 0,
    cachedSynLvSum: -1,
    cachedSynSpeedPct: 0,
    cachedSynYieldPct: 0,
    cachedSynXpPct: 0,
    cachedPartyAuraVer: -1,
    cachedSynVer: -1,
    cachedQsSkillLv: -1,
    cachedQsMasteryLv: -1,
    cachedQsToolTier: Number.NaN,
    cachedQsRacial: Number.NaN,
    cachedBaseQs: 0,
    hasZeroFailure: Boolean(state?.settings.devCheats?.zeroFailure),
    cachedTotalYieldPct: 0,
    cachedTotalXpPct: 0,
    cachedTotalFailRedPct: 0,
    cachedTotalRacialQs: 0,
    cachedTotalClassQs: 0,
    cachedTotalToolTier: 0,
    scratchYieldPct: 0,
    scratchMechBonusYield: 0,
    scratchMechBonusQs: 0,
    scratchSkillLv: 1,
    scratchEffMastLv: 0,
    scratchToolTier: 0,
    scratchStationTier: 0,
    scratchRacialQs: 0,
    scratchClassQs: 0,
  };

  return {
    cold,
    skillDef,
    skillXpTable: skillDef ? getXpCurveTable(skillDef.xpCurve) : undefined,
    skillProg,
    masteryDef,
    masteryXpTable: masteryDef ? getXpCurveTable(masteryDef.xpCurve) : undefined,
    masteryProg,
    cachedEffectiveMasteryLv: 0,
    cachedToolInst: undefined,
    cachedToolTier: 0,
    outputTierInvHint,
    byproductFastStackable,
    byproductInvHint,
    latestActionDef,
    latestRecipeDef,
    recipeHasCurrencyCost,
    cachedStationTier,
    cachedStationSpeedPct,
    cachedLastSpeedPct: Number.NaN,
    cachedTierTotalWeight: 0,
    cachedTierTotalWeightAlt: 0,
    charStats: ensureCharacterStats(character),
    acctStats: ensureAccountStats(account),
    sharedEpoch,
    cachedQsMilestoneLen: -1,
    isNodeQualityMech,
    rareNodeChance: mp?.rareNodeChance ?? 0.08,
    rareYieldBonus: mp?.rareYieldBonus ?? 1,
    rareQsBonus: mp?.rareQsBonus ?? 0.25,
    endgameCurrencyKind,
    canInlineSingleOutput,
    cachedSteadySkillLv: -1,
    cachedSteadyMastLv: -1,
    cachedSteadyAccLv: -1,
    cachedSteadyWt: -1,
    cachedSteadyEpochVer: -1,
    cachedSteadyToolBroken: -1,
    cachedTotalSpeedPct: 0,
    cachedTierCumW: new Float64Array(8),
    cachedTierActiveIds: new Array<ItemTierId>(8),
    cachedTierActiveSlots: new Uint8Array(8),
    cachedTierActiveLen: 0,
    cachedTierCumWAlt: new Float64Array(8),
    cachedTierActiveIdsAlt: new Array<ItemTierId>(8),
    cachedTierActiveSlotsAlt: new Uint8Array(8),
    cachedTierActiveLenAlt: 0,
    maxInvSlots: getCharacterMaxInventorySlots(character),
    canFastDiscard,
    forceTranscendent,
    canFastRepeatStatic,
    canUltraFastStatic,
    hasTierWeights: Boolean(snapshot.tierRollWeights),
    cachedOut0ItemId: out0 ? out0.itemId : '',
    cachedOut0Chance: out0 ? out0.chance : 0,
    cachedOut0MinQty: out0 ? Math.ceil(out0.minQty) : 1,
    cachedOut0MaxQty: out0 ? Math.floor(out0.maxQty) : 1,
    cachedBypLen: bypLen,
    cachedOutPlusByp: outLen + bypLen,
    cachedByp0ItemId: byp0 ? byp0.itemId : '',
    cachedByp0Qty: byp0 ? byp0.quantity : 1,
    cachedByp0Chance: byp0 ? byp0.chance : 0,
    cachedHasOutputs: outLen > 0 || bypLen > 0,
    cachedSteadyFailChance: 0,
    cachedSteadyRareNodeChance: 0,
    cachedSteadyYieldProb: 0,
    cachedSteadyXpGained: 0,
    cachedSteadyMastXpGained: 0,
    cachedBaseTierReady: false,
    cachedAltTierReady: false,
    cachedSkillNextReq: 0,
    cachedMastNextReq: 0,
  };
}

function resolveSingleOutputInlineFast(
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  state: SaveState,
  rng: RngStateTuple,
  registry: ContentRegistry,
  events: SimEvent[],
  plan: SnapshotHotPlan,
  isSteady: boolean
): void {
  const cold = plan.cold;
  const outChance = plan.cachedOut0Chance;
  if (outChance >= 1 || fastNextFloatInPlace(rng) < outChance) {
    const minQ = plan.cachedOut0MinQty;
    const maxQ = plan.cachedOut0MaxQty;
    let qty = minQ === maxQ ? minQ : fastNextIntInPlace(rng, minQ, maxQ);
    const mechBonusYield = cold.scratchMechBonusYield;
    if (mechBonusYield > 0) qty += mechBonusYield;
    const yieldProb = isSteady
      ? plan.cachedSteadyYieldProb
      : cold.scratchYieldPct > 0
        ? cold.scratchYieldPct >= 100
          ? 1
          : cold.scratchYieldPct / 100
        : 0;
    if (yieldProb > 0 && fastNextFloatInPlace(rng) < yieldProb) {
      qty += 1;
    }
    let outputTier: ItemTierId = 'common';
    let outputTierSlot = 1;
    if (snapshot.tierRollWeights) {
      const mechBonusQs = cold.scratchMechBonusQs;
      const msLen = account.unlockedMilestoneIds.length;
      let cumW: Float64Array;
      let ids: ItemTierId[];
      let slots: Uint8Array;
      let activeLen: number;
      let totalW: number;
      if (mechBonusQs === 0 && isSteady && plan.cachedBaseTierReady && msLen === plan.cachedQsMilestoneLen) {
        cumW = plan.cachedTierCumW;
        ids = plan.cachedTierActiveIds;
        slots = plan.cachedTierActiveSlots;
        activeLen = plan.cachedTierActiveLen;
        totalW = plan.cachedTierTotalWeight;
      } else if (
        mechBonusQs !== 0 &&
        isSteady &&
        plan.cachedAltTierReady &&
        msLen === plan.cachedQsMilestoneLen &&
        mechBonusQs === plan.rareQsBonus
      ) {
        cumW = plan.cachedTierCumWAlt;
        ids = plan.cachedTierActiveIdsAlt;
        slots = plan.cachedTierActiveSlotsAlt;
        activeLen = plan.cachedTierActiveLenAlt;
        totalW = plan.cachedTierTotalWeightAlt;
      } else {
        const skillLevelNow = cold.scratchSkillLv;
        const effectiveMasteryLevel = cold.scratchEffMastLv;
        const resolvedToolTier = cold.scratchToolTier;
        const racialQsBonus = cold.scratchRacialQs;
        if (
          skillLevelNow !== cold.cachedQsSkillLv ||
          effectiveMasteryLevel !== cold.cachedQsMasteryLv ||
          resolvedToolTier !== cold.cachedQsToolTier ||
          racialQsBonus !== cold.cachedQsRacial ||
          msLen !== plan.cachedQsMilestoneLen
        ) {
          if (msLen !== cold.cachedMilestoneLen) {
            cold.cachedMilestoneLen = msLen;
            cold.cachedMilestoneQsBonus = getMilestoneQsBonus(account, registry);
          }
          cold.cachedQsSkillLv = skillLevelNow;
          cold.cachedQsMasteryLv = effectiveMasteryLevel;
          cold.cachedQsToolTier = resolvedToolTier;
          cold.cachedQsRacial = racialQsBonus;
          plan.cachedQsMilestoneLen = msLen;
          cold.cachedBaseQs = computeQualityScoreFast(
            skillLevelNow,
            snapshot.levelReq ?? 1,
            effectiveMasteryLevel,
            resolvedToolTier,
            cold.scratchStationTier,
            racialQsBonus,
            cold.scratchClassQs,
            cold.raceLuck,
            cold.cachedMilestoneQsBonus,
            snapshot.avgInputTierRank ?? 1
          );
        }
        const qs = cold.cachedBaseQs + mechBonusQs;
        const maxAllowedRank = cold.outputMaxRanks[0];
        if (mechBonusQs === 0) {
          if (qs !== cold.cachedTierQs || maxAllowedRank !== cold.cachedTierMaxRank) {
            cold.cachedTierQs = qs;
            cold.cachedTierMaxRank = maxAllowedRank;
            const tiers = cold.tiers;
            const tLen = tiers.length;
            const bw = snapshot.tierRollWeights;
            const cArr = plan.cachedTierCumW;
            const idArr = plan.cachedTierActiveIds;
            const slArr = plan.cachedTierActiveSlots;
            let tw = 0;
            let aLen = 0;
            for (let t = 0; t < tLen; t++) {
              const tierDef = tiers[t];
              if (tierDef.rank > maxAllowedRank) continue;
              const baseW = bw[tierDef.id] ?? 0;
              if (baseW <= 0) continue;
              const adjW = baseW * (1 + qs * tierDef.shiftCoef);
              if (adjW > 0) {
                tw += adjW;
                cArr[aLen] = tw;
                idArr[aLen] = tierDef.id;
                slArr[aLen] = cold.tierSlotIndices[t];
                aLen++;
              }
            }
            plan.cachedTierTotalWeight = tw;
            plan.cachedTierActiveLen = aLen;
          }
          if (isSteady && plan.cachedTierActiveLen > 0 && plan.cachedTierTotalWeight > 0) {
            plan.cachedBaseTierReady = true;
          }
          cumW = plan.cachedTierCumW;
          ids = plan.cachedTierActiveIds;
          slots = plan.cachedTierActiveSlots;
          activeLen = plan.cachedTierActiveLen;
          totalW = plan.cachedTierTotalWeight;
        } else {
          if (qs !== cold.cachedTierQsAlt || maxAllowedRank !== cold.cachedTierMaxRankAlt) {
            cold.cachedTierQsAlt = qs;
            cold.cachedTierMaxRankAlt = maxAllowedRank;
            const tiers = cold.tiers;
            const tLen = tiers.length;
            const bw = snapshot.tierRollWeights;
            const cArr = plan.cachedTierCumWAlt;
            const idArr = plan.cachedTierActiveIdsAlt;
            const slArr = plan.cachedTierActiveSlotsAlt;
            let tw = 0;
            let aLen = 0;
            for (let t = 0; t < tLen; t++) {
              const tierDef = tiers[t];
              if (tierDef.rank > maxAllowedRank) continue;
              const baseW = bw[tierDef.id] ?? 0;
              if (baseW <= 0) continue;
              const adjW = baseW * (1 + qs * tierDef.shiftCoef);
              if (adjW > 0) {
                tw += adjW;
                cArr[aLen] = tw;
                idArr[aLen] = tierDef.id;
                slArr[aLen] = cold.tierSlotIndices[t];
                aLen++;
              }
            }
            plan.cachedTierTotalWeightAlt = tw;
            plan.cachedTierActiveLenAlt = aLen;
          }
          if (
            isSteady &&
            mechBonusQs === plan.rareQsBonus &&
            plan.cachedTierActiveLenAlt > 0 &&
            plan.cachedTierTotalWeightAlt > 0
          ) {
            plan.cachedAltTierReady = true;
          }
          cumW = plan.cachedTierCumWAlt;
          ids = plan.cachedTierActiveIdsAlt;
          slots = plan.cachedTierActiveSlotsAlt;
          activeLen = plan.cachedTierActiveLenAlt;
          totalW = plan.cachedTierTotalWeightAlt;
        }
      }
      if (activeLen === 0 || totalW <= 0) {
        const tiers = cold.tiers;
        const maxAllowedRank = cold.outputMaxRanks[0];
        const fallbackRank = 1 < maxAllowedRank ? 1 : maxAllowedRank;
        outputTier = tiers[0]?.id ?? 'common';
        outputTierSlot = cold.tierSlotIndices[0] ?? 1;
        for (let t = 0; t < tiers.length; t++) {
          if (tiers[t].rank === fallbackRank) {
            outputTier = tiers[t].id;
            outputTierSlot = cold.tierSlotIndices[t];
            break;
          }
        }
      } else {
        const roll = fastNextFloatInPlace(rng) * totalW;
        let picked = activeLen - 1;
        for (let t = 0; t < activeLen; t++) {
          if (roll <= cumW[t]) {
            picked = t;
            break;
          }
        }
        outputTier = ids[picked];
        outputTierSlot = slots[picked];
      }
    }
    if (qty > 0) {
      plan.charStats.itemsGathered += qty;
      plan.acctStats.totalItemsGathered += qty;
    }
    const outItemId = plan.cachedOut0ItemId;
    const inv = character.inventory;
    const invLen = inv.length;
    let fastMerged = false;
    const hint = plan.outputTierInvHint[outputTierSlot];
    if (hint >= 0 && hint < invLen) {
      const hinted = inv[hint];
      if (
        hinted.itemId === outItemId &&
        hinted.tier === outputTier &&
        !hinted.locked &&
        hinted.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
      ) {
        hinted.quantity += qty;
        fastMerged = true;
      }
    }
    if (!fastMerged) {
      for (let k = invLen - 1; k >= 0; k--) {
        const slotItem = inv[k];
        if (
          slotItem.itemId === outItemId &&
          slotItem.tier === outputTier &&
          !slotItem.locked &&
          slotItem.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
        ) {
          slotItem.quantity += qty;
          plan.outputTierInvHint[outputTierSlot] = k;
          fastMerged = true;
          break;
        }
      }
    }
    if (!fastMerged) {
      routeItemWithSpillover({
        state,
        character,
        spec: { itemId: outItemId, tier: outputTier, quantity: qty },
        source: 'skill',
        registry,
        events,
        emitDetailed: false,
      });
    }
  }
  const bypLen = plan.cachedBypLen;
  if (bypLen > 0) {
    const byps = snapshot.byproducts;
    for (let i = 0; i < bypLen; i++) {
      const byp = byps[i];
      if (fastNextFloatInPlace(rng) >= byp.chance) continue;
      let bypMerged = false;
      if (plan.byproductFastStackable[i]) {
        const inv = character.inventory;
        const invLen = inv.length;
        const hint = plan.byproductInvHint[i];
        if (hint >= 0 && hint < invLen) {
          const hinted = inv[hint];
          if (
            hinted.itemId === byp.itemId &&
            hinted.tier === 'common' &&
            !hinted.locked &&
            hinted.quantity + byp.quantity <= LOCAL_STACKABLE_MAX_STACK
          ) {
            hinted.quantity += byp.quantity;
            bypMerged = true;
          }
        }
        if (!bypMerged) {
          for (let k = invLen - 1; k >= 0; k--) {
            const slotItem = inv[k];
            if (
              slotItem.itemId === byp.itemId &&
              slotItem.tier === 'common' &&
              !slotItem.locked &&
              slotItem.quantity + byp.quantity <= LOCAL_STACKABLE_MAX_STACK
            ) {
              slotItem.quantity += byp.quantity;
              plan.byproductInvHint[i] = k;
              bypMerged = true;
              break;
            }
          }
        }
      }
      if (!bypMerged) {
        routeItemWithSpillover({
          state,
          character,
          spec: { itemId: byp.itemId, tier: 'common', quantity: byp.quantity },
          source: 'skill',
          registry,
          events,
          emitDetailed: false,
        });
      }
    }
  }
}

function resolveCycleOutputsCold(
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  state: SaveState | undefined,
  rng: RngStateTuple,
  registry: ContentRegistry,
  events: SimEvent[],
  emitCycleEvents: boolean,
  hasActiveQuestHint: boolean | undefined,
  plan: SnapshotHotPlan | undefined,
  skillLevelNow: number,
  effectiveMasteryLevel: number,
  resolvedToolTier: number,
  stationTier: number,
  racialQsBonus: number,
  classQsBonus: number,
  yieldPct: number,
  mechBonusYield: number,
  mechBonusQs: number,
  activeQuestTargetSet?: Set<ContentId> | null
): boolean {
  let craftedEquipmentOrTool = false;
  const cold = plan?.cold;

  let qs = 0;
  if (snapshot.tierRollWeights && snapshot.outputs.length > 0) {
    const raceLuck = cold
      ? cold.raceLuck
      : (registry.races.get(character.raceId)?.attributeMods.luck ?? 0);
    let msQsBonus: number;
    if (cold) {
      const msLen = account.unlockedMilestoneIds.length;
      if (msLen !== cold.cachedMilestoneLen) {
        cold.cachedMilestoneLen = msLen;
        cold.cachedMilestoneQsBonus = getMilestoneQsBonus(account, registry);
      }
      msQsBonus = cold.cachedMilestoneQsBonus;
    } else {
      msQsBonus = getMilestoneQsBonus(account, registry);
    }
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
        msQsBonus,
        snapshot.avgInputTierRank ?? 1
      ) + mechBonusQs;
  }

  const canFastDiscardCheck =
    state !== undefined &&
    !state.settings.autoDiscardPoorLoot &&
    !state.settings.autoDiscardCommonLoot;

  for (let i = 0; i < snapshot.outputs.length; i++) {
    const out = snapshot.outputs[i];
    const produce = out.chance >= 1 || nextFloatInPlace(rng) < out.chance;
    if (!produce) continue;

    let qty =
      out.minQty === out.maxQty ? out.minQty : nextIntInPlace(rng, out.minQty, out.maxQty);
    if (i === 0 && mechBonusYield > 0) {
      qty += mechBonusYield;
    }
    if (yieldPct > 0 && nextFloatInPlace(rng) < Math.min(1, yieldPct / 100)) {
      qty += 1;
    }

    const outDef = cold ? cold.outputDefs[i] : registry.items.get(out.itemId);
    let outputTier: ItemTierId = 'common';
    let outputTierSlot = 1;
    if (snapshot.tierRollWeights) {
      let maxAllowedRank: number;
      if (plan && cold) {
        maxAllowedRank = cold.outputMaxRanks[i];
        if (snapshot.minInputTierRank === undefined && snapshot.maxInputTierRank === undefined) {
          const tiers = cold.tiers;
          const tLen = tiers.length;
          const useAltSlot = mechBonusQs !== 0;
          let cw: Float64Array;
          let totalW: number;
          let lastIdx: number;
          if (!useAltSlot) {
            if (qs !== cold.cachedTierQs || maxAllowedRank !== cold.cachedTierMaxRank) {
              cold.cachedTierQs = qs;
              cold.cachedTierMaxRank = maxAllowedRank;
              let tw = 0;
              let li = -1;
              const bw = snapshot.tierRollWeights;
              const wArr = cold.cachedTierWeights;
              for (let t = 0; t < tLen; t++) {
                const tierDef = tiers[t];
                if (tierDef.rank > maxAllowedRank) {
                  wArr[t] = 0;
                  continue;
                }
                const baseW = bw[tierDef.id] ?? 0;
                if (baseW <= 0) {
                  wArr[t] = 0;
                  continue;
                }
                const adjW = baseW * (1 + qs * tierDef.shiftCoef);
                if (adjW > 0) {
                  wArr[t] = adjW;
                  tw += adjW;
                  li = t;
                } else {
                  wArr[t] = 0;
                }
              }
              plan.cachedTierTotalWeight = tw;
              cold.cachedTierLastIdx = li;
            }
            cw = cold.cachedTierWeights;
            totalW = plan.cachedTierTotalWeight;
            lastIdx = cold.cachedTierLastIdx;
          } else {
            if (qs !== cold.cachedTierQsAlt || maxAllowedRank !== cold.cachedTierMaxRankAlt) {
              cold.cachedTierQsAlt = qs;
              cold.cachedTierMaxRankAlt = maxAllowedRank;
              let tw = 0;
              let li = -1;
              const bw = snapshot.tierRollWeights;
              const wArr = cold.cachedTierWeightsAlt;
              for (let t = 0; t < tLen; t++) {
                const tierDef = tiers[t];
                if (tierDef.rank > maxAllowedRank) {
                  wArr[t] = 0;
                  continue;
                }
                const baseW = bw[tierDef.id] ?? 0;
                if (baseW <= 0) {
                  wArr[t] = 0;
                  continue;
                }
                const adjW = baseW * (1 + qs * tierDef.shiftCoef);
                if (adjW > 0) {
                  wArr[t] = adjW;
                  tw += adjW;
                  li = t;
                } else {
                  wArr[t] = 0;
                }
              }
              plan.cachedTierTotalWeightAlt = tw;
              cold.cachedTierLastIdxAlt = li;
            }
            cw = cold.cachedTierWeightsAlt;
            totalW = plan.cachedTierTotalWeightAlt;
            lastIdx = cold.cachedTierLastIdxAlt;
          }

          if (lastIdx === -1 || totalW <= 0) {
            const fallbackRank = 1 < maxAllowedRank ? 1 : maxAllowedRank;
            outputTier = tiers[0]?.id ?? 'common';
            outputTierSlot = cold.tierSlotIndices[0] ?? 1;
            for (let t = 0; t < tLen; t++) {
              if (tiers[t].rank === fallbackRank) {
                outputTier = tiers[t].id;
                outputTierSlot = cold.tierSlotIndices[t];
                break;
              }
            }
          } else {
            let roll = nextFloatInPlace(rng) * totalW;
            outputTier = tiers[lastIdx].id;
            outputTierSlot = cold.tierSlotIndices[lastIdx];
            for (let t = 0; t < tLen; t++) {
              const w = cw[t];
              if (w > 0) {
                roll -= w;
                if (roll <= 0) {
                  outputTier = tiers[t].id;
                  outputTierSlot = cold.tierSlotIndices[t];
                  break;
                }
              }
            }
          }
        } else {
          outputTier = rollCraftedItemTierWithMaxRank(
            qs,
            snapshot.tierRollWeights,
            maxAllowedRank,
            rng,
            cold.tiers,
            snapshot.minInputTierRank,
            snapshot.maxInputTierRank
          );
          outputTierSlot = tierIdToSlotIndex(outputTier);
        }
      } else {
        const matDef = outDef?.materialId ? registry.materials.get(outDef.materialId) : undefined;
        const materialCeiling = matDef?.maxItemTierCeiling ?? 'common';
        outputTier = rollCraftedItemTierFast(
          qs,
          snapshot.tierRollWeights,
          materialCeiling,
          !!snapshot.allowsHighTierCraft,
          rng,
          registry,
          snapshot.minInputTierRank,
          snapshot.maxInputTierRank
        );
        const ceilingRank = getTierRank(materialCeiling, registry);
        const accountCraftMaxRank =
          snapshot.recipeId && !state?.settings.devCheats?.ignoreRequirements
            ? getTierRank(getAccountMaxCraftOrShopRarity(account), registry)
            : 6;
        maxAllowedRank = Math.min(
          snapshot.allowsHighTierCraft
            ? ceilingRank
            : Math.min(ceilingRank, getTierRank('epic', registry)),
          accountCraftMaxRank
        );
        if (getTierRank(outputTier, registry) > maxAllowedRank) {
          outputTier = getAccountMaxCraftOrShopRarity(account);
          outputTierSlot = tierIdToSlotIndex(outputTier);
        }
      }

      const smithShiftChance = cold
        ? cold.smithShiftChance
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
            outputTierSlot = curIdx + 1;
          }
        }
      }
      if (snapshot.recipeId && snapshot.targetTier && snapshot.targetTier !== 'poor') {
        if (getTierRank(snapshot.targetTier, registry) <= maxAllowedRank) {
          outputTier = snapshot.targetTier;
          outputTierSlot = tierIdToSlotIndex(snapshot.targetTier);
        }
      }
    }

    if (state?.settings.devCheats?.forceTranscendent) {
      outputTier = 'transcendent';
      outputTierSlot = 6;
    }

    // v1.0.0: Poor rarity (0.80x) is NEVER craftable on recipes
    if (snapshot.recipeId && outputTier === 'poor') {
      outputTier = 'common';
      outputTierSlot = 1;
    }
    // v1.0.0: Unique fixed-rarity items (e.g. Class Change Rune) strictly lock to canonical rarity
    if (cold) {
      const fixed = cold.outputFixedRarity[i];
      if (fixed !== null) {
        outputTier = fixed;
        outputTierSlot = tierIdToSlotIndex(fixed);
      }
    } else {
      outputTier = getCanonicalRarityForItem(out.itemId, outputTier, outDef);
    }

    // 11pc Skill Category Hybrid Set double-output chance
    const doubleCraftPct = cold ? cold.setSkillBonus.doubleCraftPct : 0;
    if (i === 0 && doubleCraftPct > 0 && nextFloatInPlace(rng) * 100 < doubleCraftPct) {
      qty *= 2;
    }

    if (outDef && (outDef.kind === 'equipment' || outDef.kind === 'tool')) {
      craftedEquipmentOrTool = true;
    }

    if (plan) {
      if (qty > 0) {
        if (snapshot.recipeId) {
          plan.charStats.itemsCrafted += qty;
          plan.acctStats.totalItemsCrafted += qty;
        } else {
          plan.charStats.itemsGathered += qty;
          plan.acctStats.totalItemsGathered += qty;
        }
      }
    } else {
      recordGatherOrCraftStatInPlace(account, character, Boolean(snapshot.recipeId), qty);
    }

    if (state) {
      let fastMerged = false;
      const isFastStackable = cold
        ? cold.outputFastStackable[i]
        : Boolean(
            outDef && outDef.stackable && outDef.kind !== 'equipment' && outDef.kind !== 'tool'
          );
      if (canFastDiscardCheck && isFastStackable) {
        const inv = character.inventory;
        const tierHintIdx = plan ? i * 7 + outputTierSlot : -1;
        if (plan) {
          const hint = plan.outputTierInvHint[tierHintIdx];
          if (hint >= 0 && hint < inv.length) {
            const hinted = inv[hint];
            if (
              hinted.itemId === out.itemId &&
              hinted.tier === outputTier &&
              !hinted.locked &&
              hinted.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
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
              slotItem.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
            ) {
              slotItem.quantity += qty;
              if (plan && cold) {
                plan.outputTierInvHint[tierHintIdx] = k;
                if (outputTier === 'common') {
                  cold.outputInvHint[i] = k;
                }
              }
              fastMerged = true;
              break;
            }
          }
        }
        if (
          !fastMerged &&
          inv.length >= (plan ? plan.maxInvSlots : getCharacterMaxInventorySlots(character)) &&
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
              slotItem.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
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

    if (activeQuestTargetSet !== null) {
      let hasActiveQuest = hasActiveQuestHint === true;
      if (hasActiveQuestHint === undefined) {
        for (const _ in character.activeQuests) {
          hasActiveQuest = true;
          break;
        }
      }
      if (hasActiveQuest || (activeQuestTargetSet !== undefined || Boolean(state?.account.partyState?.active))) {
        if (state) {
          creditPartyQuestProgressOnDraft({
            state,
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: out.itemId,
            amount: qty,
            registry,
            events,
            emitDetailed: emitCycleEvents,
            activeQuestTargetSet,
          });
        } else if (hasActiveQuest) {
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
      }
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

  for (let i = 0; i < snapshot.byproducts.length; i++) {
    const byp = snapshot.byproducts[i];
    if (nextFloatInPlace(rng) >= byp.chance) continue;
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
                hinted.quantity + byp.quantity <= LOCAL_STACKABLE_MAX_STACK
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
                slotItem.quantity + byp.quantity <= LOCAL_STACKABLE_MAX_STACK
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
            inv.length >= (plan ? plan.maxInvSlots : getCharacterMaxInventorySlots(character)) &&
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
                slotItem.quantity + byp.quantity <= LOCAL_STACKABLE_MAX_STACK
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

    if (activeQuestTargetSet !== null) {
      let hasActiveQuestByp = hasActiveQuestHint === true;
      if (hasActiveQuestHint === undefined) {
        for (const _ in character.activeQuests) {
          hasActiveQuestByp = true;
          break;
        }
      }
      if (hasActiveQuestByp || (activeQuestTargetSet !== undefined || Boolean(state?.account.partyState?.active))) {
        if (state) {
          creditPartyQuestProgressOnDraft({
            state,
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: byp.itemId,
            amount: byp.quantity,
            registry,
            events,
            emitDetailed: emitCycleEvents,
            activeQuestTargetSet,
          });
        } else if (hasActiveQuestByp) {
          recordQuestProgressOnDraft({
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: byp.itemId,
            amount: byp.quantity,
            registry,
            events,
            emitDetailed: emitCycleEvents,
          });
        }
      }
    }
  }

  return craftedEquipmentOrTool;
}

function applyMechanicSideEffectsCold(
  mech: typeof CYCLE_MECHANIC_SCRATCH,
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  state: SaveState | undefined,
  registry: ContentRegistry,
  events: SimEvent[],
  emitCycleEvents: boolean,
  plan?: SnapshotHotPlan,
  activeQuestTargetSet?: Set<ContentId> | null
): void {
  if (mech.bonusByproductItemId) {
    if (state) {
      let fastMerged = false;
      const cold = plan?.cold;
      if (
        plan &&
        cold &&
        cold.mechBypFastStackable &&
        cold.mechBypItemId === mech.bonusByproductItemId &&
        plan.canFastDiscard
      ) {
        const inv = character.inventory;
        const hint = cold.mechBypInvHint;
        if (hint >= 0 && hint < inv.length) {
          const hinted = inv[hint];
          if (
            hinted.itemId === mech.bonusByproductItemId &&
            hinted.tier === 'common' &&
            !hinted.locked &&
            hinted.quantity + 1 <= LOCAL_STACKABLE_MAX_STACK
          ) {
            hinted.quantity += 1;
            fastMerged = true;
          }
        }
        if (!fastMerged) {
          for (let k = inv.length - 1; k >= 0; k--) {
            const slotItem = inv[k];
            if (
              slotItem.itemId === mech.bonusByproductItemId &&
              slotItem.tier === 'common' &&
              !slotItem.locked &&
              slotItem.quantity + 1 <= LOCAL_STACKABLE_MAX_STACK
            ) {
              slotItem.quantity += 1;
              cold.mechBypInvHint = k;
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
          spec: { itemId: mech.bonusByproductItemId, tier: 'common', quantity: 1 },
          source: snapshot.recipeId ? 'craft' : 'skill',
          registry,
          events,
          emitDetailed: emitCycleEvents,
        });
      }
    } else {
      addItemToInventory(character.inventory, mech.bonusByproductItemId, 1, registry);
    }
    if (activeQuestTargetSet !== null) {
      let hasQuestMech = activeQuestTargetSet !== undefined || Boolean(state?.account.partyState?.active);
      if (!hasQuestMech) {
        for (const _ in character.activeQuests) {
          hasQuestMech = true;
          break;
        }
      }
      if (hasQuestMech) {
        if (state) {
          creditPartyQuestProgressOnDraft({
            state,
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: mech.bonusByproductItemId,
            amount: 1,
            registry,
            events,
            emitDetailed: emitCycleEvents,
            activeQuestTargetSet,
          });
        } else {
          recordQuestProgressOnDraft({
            character,
            kind: snapshot.recipeId ? 'craft' : 'gather',
            targetId: mech.bonusByproductItemId,
            amount: 1,
            registry,
            events,
            emitDetailed: emitCycleEvents,
          });
        }
      }
    }
  }
  if (mech.discoveredRecipeId) {
    if (!account.discoveredRecipeIds.includes(mech.discoveredRecipeId)) {
      account.discoveredRecipeIds.push(mech.discoveredRecipeId);
      events.push({
        type: 'RECIPE_DISCOVERED',
        recipeId: mech.discoveredRecipeId,
        skillId: snapshot.skillId,
      });
    }
  }
  if (mech.discoveredResearchId) {
    if (!account.unlockedResearchIds) {
      account.unlockedResearchIds = [];
    }
    if (!account.unlockedResearchIds.includes(mech.discoveredResearchId)) {
      account.unlockedResearchIds.push(mech.discoveredResearchId);
      events.push({
        type: 'RESEARCH_UNLOCKED',
        researchId: mech.discoveredResearchId,
        skillId: snapshot.skillId,
      });
    }
  }
  if (mech.backlashHpLossRatio > 0 || mech.backlashManaLossRatio > 0) {
    const hpLoss =
      mech.backlashHpLossRatio > 0
        ? Math.max(1, Math.floor(character.maxHp * mech.backlashHpLossRatio))
        : 0;
    if (hpLoss > 0) {
      character.hp = Math.max(1, character.hp - hpLoss);
    }
    let manaLoss = 0;
    if (mech.backlashManaLossRatio > 0 && (character.resources.mana ?? 0) > 0) {
      manaLoss = Math.max(
        1,
        Math.floor((character.resources.mana ?? 0) * mech.backlashManaLossRatio)
      );
      character.resources.mana = Math.max(0, (character.resources.mana ?? 0) - manaLoss);
    }
    if (emitCycleEvents) {
      events.push({
        type: 'BACKLASH_TRIGGERED',
        characterId: character.id,
        skillId: snapshot.skillId,
        flavor: mech.backlashFlavor ?? 'ward_shock',
        hpLoss,
        manaLoss,
      });
    }
  }
  if (mech.sustainHealRatio > 0 && character.hp < character.maxHp) {
    const heal = Math.max(1, Math.floor(character.maxHp * mech.sustainHealRatio));
    character.hp = Math.min(character.maxHp, character.hp + heal);
  }
}

function applyToolWearCold(
  snapshot: ActionSnapshot,
  character: CharacterState,
  succeeded: boolean,
  events: SimEvent[],
  emitCycleEvents: boolean
): boolean {
  const toolType = snapshot.toolType;
  if (!toolType) return false;
  const equippedInst = character.toolBelt[toolType];
  if (!equippedInst || (equippedInst.durability ?? 0) <= 0) return false;
  const wearAmount = succeeded ? 1 : Math.max(1, Math.ceil(snapshot.failureRule.toolWearMult));
  const nextDur = Math.max(0, (equippedInst.durability ?? 0) - wearAmount);
  equippedInst.durability = nextDur;
  if (nextDur <= 0) {
    // Keep broken tool equipped at 0 durability (-99% effectiveness) so it can be repaired, never destroyed
    events.push({
      type: 'TOOL_WORN',
      toolType,
      remainingDurability: 0,
      broken: true,
    });
    return true;
  }
  if (emitCycleEvents) {
    events.push({
      type: 'TOOL_WORN',
      toolType,
      remainingDurability: nextDur,
      broken: false,
    });
  }
  return false;
}

function recomputePlanBonusesCold(
  plan: SnapshotHotPlan,
  snapshot: ActionSnapshot,
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry,
  skillLevelNow: number,
  rawMasteryLevel: number,
  accLvNow: number,
  wtNow: number,
  epochVer: number,
  hasActiveBuffs: boolean,
  curToolInst: ItemInstance | null,
  curToolBroken: number
): boolean {
  const cold = plan.cold;
  plan.cachedBaseTierReady = false;
  plan.cachedAltTierReady = false;
  if (skillLevelNow !== cold.cachedSkillLv || rawMasteryLevel !== cold.cachedRawMasteryLv) {
    cold.cachedSkillLv = skillLevelNow;
    cold.cachedRawMasteryLv = rawMasteryLevel;
    const effLv = getEffectiveMasteryLevel(rawMasteryLevel, skillLevelNow);
    plan.cachedEffectiveMasteryLv = effLv;
    const mDef = plan.masteryDef;
    if (mDef) {
      let sp = effLv * mDef.bonusesPerLevel.speedPct;
      const yp = effLv * mDef.bonusesPerLevel.yieldPct;
      const xp = effLv * mDef.bonusesPerLevel.xpPct;
      const fp = effLv * mDef.bonusesPerLevel.failReductionPct;
      if (effLv > 0) {
        const cps = mDef.checkpoints;
        for (let i = 0; i < cps.length; i++) {
          const cp = cps[i];
          if (effLv >= cp.level) {
            const mods = cp.modifiers;
            for (let j = 0; j < mods.length; j++) {
              const mod = mods[j];
              if (mod.stat === 'actionSpeedPct' && mod.op === 'add') {
                sp += mod.value;
              }
            }
          }
        }
      }
      cold.cachedMstSpeedPct = sp;
      cold.cachedMstYieldPct = yp;
      cold.cachedMstXpPct = xp;
      cold.cachedMstFailRedPct = fp;
    } else {
      cold.cachedMstSpeedPct = 0;
      cold.cachedMstYieldPct = 0;
      cold.cachedMstXpPct = 0;
      cold.cachedMstFailRedPct = 0;
    }
  }
  let speedPct = cold.cachedMstSpeedPct;
  let yieldPct = cold.cachedMstYieldPct;
  let xpPct = cold.cachedMstXpPct;
  let failReductionPct = cold.cachedMstFailRedPct;

  let toolTier = 0;
  if (snapshot.toolType) {
    if (curToolInst !== plan.cachedToolInst) {
      plan.cachedToolInst = curToolInst;
      const toolDef = curToolInst ? findEquippedToolDef(character, snapshot.toolType, registry) : null;
      if (toolDef) {
        plan.cachedToolTier = toolDef.tier;
        cold.cachedToolSpeedPct = toolDef.speedBonusPct;
        cold.cachedToolFailRedPct = toolDef.failReductionPct;
      } else {
        plan.cachedToolTier = 0;
        cold.cachedToolSpeedPct = 0;
        cold.cachedToolFailRedPct = 0;
      }
    }
    const durMult = curToolBroken === 1 ? 0.01 : 1;
    toolTier = plan.cachedToolTier * durMult;
    speedPct += cold.cachedToolSpeedPct * durMult;
    failReductionPct += cold.cachedToolFailRedPct * durMult;
  }

  const incoming = cold.incomingSynergies;
  const incLen = incoming.length;
  if (incLen > 0) {
    if (epochVer < 0 || cold.cachedSynVer !== epochVer) {
      if (epochVer >= 0) cold.cachedSynVer = epochVer;
      const synProgs = cold.synergyProgs;
      let synLvSum = 0;
      for (let i = 0; i < incLen; i++) {
        synLvSum += synProgs[i]?.level ?? 1;
      }
      if (synLvSum !== cold.cachedSynLvSum) {
        cold.cachedSynLvSum = synLvSum;
        let ss = 0;
        let sy = 0;
        let sx = 0;
        for (let i = 0; i < incLen; i++) {
          const edge = incoming[i];
          const sourceLevel = synProgs[i]?.level ?? 1;
          if (sourceLevel < edge.perLevels) continue;
          const bonus = ((sourceLevel / edge.perLevels) | 0) * edge.value;
          if (edge.statKind === 0) {
            sy += bonus;
          } else if (edge.statKind === 1) {
            ss += bonus;
          } else {
            sx += bonus;
          }
        }
        cold.cachedSynSpeedPct = ss;
        cold.cachedSynYieldPct = sy;
        cold.cachedSynXpPct = sx;
      }
    }
    speedPct += cold.cachedSynSpeedPct;
    yieldPct += cold.cachedSynYieldPct;
    xpPct += cold.cachedSynXpPct;
  }

  const rcb = cold.raceClassBonus;
  const prestigeNow = getEffectiveRebirthPrestigeCount(account);
  const legXpRankNow = Math.max(0, Math.floor(account.legacyUpgrades?.leg_xp_boost ?? 0));
  if (
    accLvNow !== cold.cachedAccountLevel ||
    wtNow !== cold.cachedWorldTier ||
    prestigeNow !== cold.cachedPrestigeCount ||
    legXpRankNow !== cold.cachedLegXpRank
  ) {
    cold.cachedAccountLevel = accLvNow;
    cold.cachedWorldTier = wtNow;
    cold.cachedPrestigeCount = prestigeNow;
    cold.cachedLegXpRank = legXpRankNow;
    cold.cachedLegacyXpMult = computeLegacyUpgradeXpMult(account.legacyUpgrades);
    cold.cachedRebirthXpMult = computeRebirthPrestigeXpMult(prestigeNow);
    const accB = getAccountLevelBonuses(accLvNow);
    const legB = getLegacyUpgradeBonuses(account);
    const wtB = getWorldTierDef(wtNow);
    const evtB = computeActiveEventBonuses(account, registry);
    cold.cachedMetaSpeedPct = evtB.speedPct;
    cold.cachedMetaYieldPct = accB.yieldPct + legB.yieldPct + evtB.yieldPct;
    // Keep leg_xp_boost out of additive cachedMetaXpPct; applied multiplicatively via computeTotalXpWithMultipliers.
    cold.cachedMetaXpPct = accB.xpPct + (wtB.xpMult - 1) * 100 + evtB.xpPct;
    cold.cachedMetaQsBonus = accB.qsBonus + legB.qsBonus + evtB.qsBonus;
  }
  const setB = cold.setSkillBonus;
  let partySpeedPct = 0;
  let partyYieldPct = 0;
  let partyQsBonus = 0;
  let partyFailReductionPct = 0;
  const pAuraMode = cold.partyAuraMode;
  if (pAuraMode !== 0 && cold.partyAuraMemberCount > 0) {
    if (epochVer < 0 || cold.cachedPartyAuraVer !== epochVer) {
      if (epochVer >= 0) cold.cachedPartyAuraVer = epochVer;
      const progs = cold.partyAuraSkillProgs;
      const pLen = cold.partyAuraMemberCount;
      let clampedSum = 0;
      for (let i = 0; i < pLen; i++) {
        const lv = progs[i]?.level ?? 1;
        clampedSum += lv > 101 ? 101 : lv;
      }
      if (clampedSum !== cold.cachedPartyAuraLvSum) {
        cold.cachedPartyAuraLvSum = clampedSum;
        let ps = 0;
        let py = 0;
        let pq = 0;
        let pf = 0;
        if (pAuraMode === 1) {
          for (let i = 0; i < pLen; i++) {
            const lv = progs[i]?.level ?? 1;
            const lvScale = Math.min(1, Math.max(0, (lv - 1) / 100));
            ps += 3 + lvScale * 1;
            py += 4 + lvScale * 1.5;
            pq += 0.05 + lvScale * 0.03;
          }
          cold.cachedPartySpeedPct = Math.min(28, ps);
          cold.cachedPartyYieldPct = Math.min(38.5, py);
          cold.cachedPartyQsBonus = Math.min(0.56, Number(pq.toFixed(3)));
          cold.cachedPartyFailRedPct = 0;
        } else {
          for (let i = 0; i < pLen; i++) {
            const lv = progs[i]?.level ?? 1;
            const lvScale = Math.min(1, Math.max(0, (lv - 1) / 100));
            ps += 3 + lvScale * 1;
            pq += 0.06 + lvScale * 0.04;
            pf += 2 + lvScale * 0.5;
            py += 1.5 + lvScale * 0.5;
          }
          cold.cachedPartySpeedPct = Math.min(28, ps);
          cold.cachedPartyQsBonus = Math.min(0.7, Number(pq.toFixed(3)));
          cold.cachedPartyFailRedPct = Math.min(17.5, pf);
          cold.cachedPartyYieldPct = Math.min(14, py);
        }
      }
    }
    partySpeedPct = cold.cachedPartySpeedPct;
    partyYieldPct = cold.cachedPartyYieldPct;
    partyQsBonus = cold.cachedPartyQsBonus;
    partyFailReductionPct = cold.cachedPartyFailRedPct;
  }
  let buffSpeedPct = 0;
  let buffYieldPct = 0;
  let buffXpPct = 0;
  let buffQsBonus = 0;
  const activeBuffs = character.activeConsumables;
  if (hasActiveBuffs && activeBuffs) {
    for (let i = 0; i < activeBuffs.length; i++) {
      const b = activeBuffs[i];
      if (b.remainingTicks <= 0) continue;
      for (let m = 0; m < b.modifiers.length; m++) {
        const mod = b.modifiers[m];
        if (mod.stat === 'speedPct' || mod.stat === 'gatheringSpeedPct' || mod.stat === 'craftingSpeedPct') {
          buffSpeedPct += mod.value;
        } else if (mod.stat === 'yieldPct') {
          buffYieldPct += mod.value;
        } else if (mod.stat === 'xpPct' || mod.stat === 'allXpPct') {
          buffXpPct += mod.value;
        } else if (mod.stat === 'qsBonus' || mod.stat === 'craftingQs') {
          buffQsBonus += mod.value;
        }
      }
    }
  }
  speedPct += cold.cachedMetaSpeedPct + setB.speedPct + partySpeedPct + buffSpeedPct;
  xpPct += rcb.xpPct + cold.cachedMetaXpPct + setB.xpPct + buffXpPct;
  yieldPct += rcb.yieldPct + cold.cachedMetaYieldPct + setB.yieldPct + partyYieldPct + buffYieldPct;
  failReductionPct += setB.failReductionPct + partyFailReductionPct;
  const racialQsBonus =
    rcb.racialQsBonus + cold.cachedMetaQsBonus + setB.qsBonus + partyQsBonus + buffQsBonus;
  const classQsBonus = rcb.classQsBonus;

  cold.cachedTotalToolTier = toolTier;
  plan.cachedTotalSpeedPct = speedPct;
  cold.cachedTotalYieldPct = yieldPct;
  cold.cachedTotalXpPct = xpPct;
  cold.cachedTotalFailRedPct = failReductionPct;
  cold.cachedTotalRacialQs = racialQsBonus;
  cold.cachedTotalClassQs = classQsBonus;

  if (!hasActiveBuffs && epochVer >= 0) {
    plan.cachedSteadySkillLv = skillLevelNow;
    plan.cachedSteadyMastLv = rawMasteryLevel;
    plan.cachedSteadyAccLv = accLvNow;
    plan.cachedSteadyWt = wtNow;
    plan.cachedSteadyEpochVer = epochVer;
    plan.cachedSteadyToolBroken = curToolBroken;
    const stTier = snapshot.stationTierSnapshot ?? 0;
    const fc = cold.hasZeroFailure
      ? 0
      : snapshot.failureChance - failReductionPct / 100 - stTier * 0.01;
    plan.cachedSteadyFailChance = fc <= 0 ? 0 : fc >= 1 ? 1 : fc;
    const rToolTier = snapshot.toolTierSnapshot ?? toolTier;
    const rChance = plan.rareNodeChance + (rToolTier > 0 ? rToolTier * 0.015 : 0);
    plan.cachedSteadyRareNodeChance = rChance < 0.45 ? rChance : 0.45;
    plan.cachedSteadyYieldProb = yieldPct > 0 ? (yieldPct >= 100 ? 1 : yieldPct / 100) : 0;
    plan.cachedSteadyXpGained = computeTotalXpWithMultipliers(
      Math.floor(snapshot.xp * (1 + xpPct / 100) + 1e-9),
      cold.cachedLegacyXpMult,
      cold.cachedRebirthXpMult
    );
    plan.cachedSteadyMastXpGained = computeTotalXpWithMultipliers(
      snapshot.masteryXp,
      cold.cachedLegacyXpMult,
      cold.cachedRebirthXpMult
    );
    const sTable = plan.skillXpTable;
    plan.cachedSkillNextReq =
      sTable && skillLevelNow >= 1 && skillLevelNow < 500 ? sTable[skillLevelNow] : 0;
    const mTable = plan.masteryXpTable;
    plan.cachedMastNextReq =
      mTable && rawMasteryLevel >= 1 && rawMasteryLevel < 500 ? mTable[rawMasteryLevel] : 0;
    return true;
  }
  return false;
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
  plan?: SnapshotHotPlan,
  activeQuestTargetSet?: Set<ContentId> | null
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
  let isSteady = false;

  const skillLevelNow = plan ? plan.skillProg.level : (character.skills[snapshot.skillId]?.level ?? 1);
  let speedPct: number;
  let yieldPct: number;
  let xpPct: number;
  let failReductionPct: number;
  let effectiveMasteryLevel: number;
  let toolTier: number;
  let racialQsBonus: number;
  let classQsBonus: number;

  if (plan) {
    const rawMasteryLevel = plan.masteryProg.level;
    const accLvNow = account.accountLevel ?? 1;
    const wtNow = account.activeWorldTier ?? 1;
    const epochVer = plan.sharedEpoch ? plan.sharedEpoch.skillLevelVer : -2;
    const activeBuffs = character.activeConsumables;
    const hasActiveBuffs = activeBuffs !== undefined && activeBuffs.length > 0;
    const curToolInst = snapshot.toolType ? (character.toolBelt[snapshot.toolType] ?? null) : null;
    const curToolBroken = curToolInst !== null && (curToolInst.durability ?? 0) <= 0 ? 1 : 0;

    if (
      !hasActiveBuffs &&
      epochVer >= 0 &&
      skillLevelNow === plan.cachedSteadySkillLv &&
      rawMasteryLevel === plan.cachedSteadyMastLv &&
      accLvNow === plan.cachedSteadyAccLv &&
      wtNow === plan.cachedSteadyWt &&
      epochVer === plan.cachedSteadyEpochVer &&
      (!snapshot.toolType ||
        (curToolInst === plan.cachedToolInst && curToolBroken === plan.cachedSteadyToolBroken))
    ) {
      isSteady = true;
    } else {
      isSteady = recomputePlanBonusesCold(
        plan,
        snapshot,
        character,
        account,
        registry,
        skillLevelNow,
        rawMasteryLevel,
        accLvNow,
        wtNow,
        epochVer,
        hasActiveBuffs,
        curToolInst,
        curToolBroken
      );
    }
    const cold = plan.cold;
    effectiveMasteryLevel = plan.cachedEffectiveMasteryLv;
    toolTier = cold.cachedTotalToolTier;
    speedPct = plan.cachedTotalSpeedPct;
    yieldPct = cold.cachedTotalYieldPct;
    xpPct = cold.cachedTotalXpPct;
    failReductionPct = cold.cachedTotalFailRedPct;
    racialQsBonus = cold.cachedTotalRacialQs;
    classQsBonus = cold.cachedTotalClassQs;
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
  let effectiveFailChance: number;
  if (isSteady && plan) {
    effectiveFailChance = plan.cachedSteadyFailChance;
  } else {
    effectiveFailChance = (plan ? plan.cold.hasZeroFailure : Boolean(state?.settings.devCheats?.zeroFailure))
      ? 0
      : Math.max(
          0,
          Math.min(1, snapshot.failureChance - failReductionPct / 100 - stationTier * 0.01)
        );
  }
  const rollValue = fastNextFloatInPlace(rng);
  const succeeded = rollValue >= effectiveFailChance;

  const resolvedToolTier = snapshot.toolTierSnapshot ?? toolTier;
  let mechBonusYield = 0;
  let mechBonusQs = 0;
  let mechXpMult = 1;
  let mechSkipToolWear = false;
  let mech: typeof CYCLE_MECHANIC_SCRATCH | null = null;
  if (plan ? plan.isNodeQualityMech : snapshot.mechanicType === 'node_quality_and_tool') {
    let effChance: number;
    if (isSteady && plan) {
      effChance = plan.cachedSteadyRareNodeChance;
    } else {
      const baseChance = plan ? plan.rareNodeChance : (snapshot.mechanicParams?.rareNodeChance ?? 0.08);
      const rawChance = baseChance + (resolvedToolTier > 0 ? resolvedToolTier * 0.015 : 0);
      effChance = rawChance < 0.45 ? rawChance : 0.45;
    }
    if (fastNextFloatInPlace(rng) < effChance) {
      mechBonusYield = plan ? plan.rareYieldBonus : (snapshot.mechanicParams?.rareYieldBonus ?? 1);
      mechBonusQs = plan ? plan.rareQsBonus : (snapshot.mechanicParams?.rareQsBonus ?? 0.25);
    }
  } else if (snapshot.mechanicType && snapshot.mechanicType !== 'combat_stat_scaling') {
    mech = resolveCycleMechanicsInto(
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
    );
    mechBonusYield = mech.bonusYield;
    mechBonusQs = mech.bonusQs;
    mechXpMult = mech.xpMult;
    mechSkipToolWear = mech.skipToolWear;
  }

  let xpGained = 0;
  let masteryXpGained = 0;

  if (succeeded) {
    if (
      plan &&
      plan.canInlineSingleOutput &&
      state !== undefined &&
      !emitCycleEvents &&
      hasActiveQuestHint === false &&
      activeQuestTargetSet === null &&
      plan.canFastDiscard &&
      !plan.forceTranscendent
    ) {
      const cold = plan.cold;
      cold.scratchSkillLv = skillLevelNow;
      cold.scratchEffMastLv = effectiveMasteryLevel;
      cold.scratchToolTier = resolvedToolTier;
      cold.scratchStationTier = stationTier;
      cold.scratchRacialQs = racialQsBonus;
      cold.scratchClassQs = classQsBonus;
      cold.scratchYieldPct = yieldPct;
      cold.scratchMechBonusYield = mechBonusYield;
      cold.scratchMechBonusQs = mechBonusQs;
      resolveSingleOutputInlineFast(
        snapshot,
        character,
        account,
        state,
        rng,
        registry,
        events,
        plan,
        isSteady
      );
    } else if (plan ? plan.cachedHasOutputs : (snapshot.outputs.length > 0 || snapshot.byproducts.length > 0)) {
      craftedEquipmentOrTool = resolveCycleOutputsCold(
        snapshot,
        character,
        account,
        state,
        rng,
        registry,
        events,
        emitCycleEvents,
        hasActiveQuestHint,
        plan,
        skillLevelNow,
        effectiveMasteryLevel,
        resolvedToolTier,
        stationTier,
        racialQsBonus,
        classQsBonus,
        yieldPct,
        mechBonusYield,
        mechBonusQs,
        activeQuestTargetSet
      );
    }

    if (
      mech &&
      (mech.bonusByproductItemId !== undefined ||
        mech.discoveredRecipeId !== undefined ||
        mech.discoveredResearchId !== undefined ||
        mech.backlashHpLossRatio > 0 ||
        mech.backlashManaLossRatio > 0 ||
        mech.sustainHealRatio > 0)
    ) {
      applyMechanicSideEffectsCold(
        mech,
        snapshot,
        character,
        account,
        state,
        registry,
        events,
        emitCycleEvents,
        plan,
        activeQuestTargetSet
      );
    }

    const legMult = plan ? plan.cold.cachedLegacyXpMult : computeLegacyUpgradeXpMult(account.legacyUpgrades);
    const rebMult = plan
      ? plan.cold.cachedRebirthXpMult
      : computeRebirthPrestigeXpMult(getEffectiveRebirthPrestigeCount(account));
    xpGained =
      isSteady && plan && mechXpMult === 1
        ? plan.cachedSteadyXpGained
        : plan
          ? computeTotalXpWithMultipliers(
              Math.floor(snapshot.xp * (1 + xpPct / 100) * mechXpMult + 1e-9),
              legMult,
              rebMult
            )
          : Math.max(0, Math.floor(snapshot.xp * (1 + xpPct / 100) * mechXpMult + 1e-9));
    masteryXpGained =
      isSteady && plan
        ? plan.cachedSteadyMastXpGained
        : computeTotalXpWithMultipliers(snapshot.masteryXp, legMult, rebMult);

    // Deterministic endgame currency drops from Archaeology, Spelunking, and Runecrafting
    const egKind = plan
      ? plan.endgameCurrencyKind
      : snapshot.skillId === 'runecrafting'
        ? 2
        : snapshot.skillId === 'archaeology' || snapshot.skillId === 'spelunking'
          ? 1
          : 0;
    if (egKind !== 0 && cycleNumber % 5 === 0) {
      grantEndgameCurrencyOnDraft({
        account,
        currencyId: egKind === 2 ? 'resonance' : 'relic_shards',
        baseAmount: 1,
        registry,
      });
    }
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
        addItemToInventory(
          character.inventory,
          snapshot.failureRule.wasteItemId,
          1,
          registry,
          undefined,
          'poor'
        );
      }
    }
  }

  let toolBroken = false;
  if (snapshot.toolType && !(succeeded && mechSkipToolWear)) {
    if (!plan || (plan.cachedToolInst && (plan.cachedToolInst.durability ?? 0) > 0)) {
      toolBroken = applyToolWearCold(snapshot, character, succeeded, events, emitCycleEvents);
    }
  }

  const skillDef = plan ? plan.skillDef : registry.skills.get(snapshot.skillId);
  if (skillDef && xpGained > 0) {
    let prog = plan ? plan.skillProg : character.skills[snapshot.skillId];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[snapshot.skillId] = prog;
    }
    const sTable = plan?.skillXpTable;
    const sLv = prog.level;
    const sReq = sTable && sLv >= 1 && sLv < 500 ? sTable[sLv] : 0;
    if (sReq > 0 && prog.xp >= 0 && prog.xp + xpGained < sReq) {
      prog.xp += xpGained;
    } else {
      const oldLevel = applyXpGainInPlaceFast(prog, xpGained, skillDef.xpCurve, sTable);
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
        if (state) {
          grantAccountXpOnDraft(state, (newLevel - oldLevel) * 10, events);
        }
      }
    }
  }

  const masteryDef = plan ? plan.masteryDef : registry.masteries.get(snapshot.masteryId);
  if (masteryDef && masteryXpGained > 0) {
    let mProg = plan ? plan.masteryProg : account.masteryTracks[snapshot.masteryId];
    if (!mProg) {
      mProg = { level: 0, xp: 0 };
      account.masteryTracks[snapshot.masteryId] = mProg;
    }
    const mTable = plan?.masteryXpTable;
    const mLv = mProg.level;
    const mReq = mTable && mLv >= 1 && mLv < 500 ? mTable[mLv] : 0;
    if (mReq > 0 && mProg.xp >= 0 && mProg.xp + masteryXpGained < mReq) {
      mProg.xp += masteryXpGained;
    } else {
      const oldMastLevel = applyXpGainInPlaceFast(
        mProg,
        masteryXpGained,
        masteryDef.xpCurve,
        mTable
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

/**
 * Compact, zero-closure, same-module hot loop for pure offline lifeskill batches
 * (e.g. 48h offline catch-up across 8 mirrored party members).
 * Stays well under V8 TurboFan bytecode limits and executes bit-for-bit identical
 * chronological RNG & cycle resolution to the general advanceState loop.
 */
export function runSimpleLifeskillBatchFast(
  chars: readonly CharacterState[],
  tasks: ActiveTaskState[],
  charActiveSimple: Uint8Array,
  charMaxInvSlots: Int32Array,
  activeSnapCache: (ActionSnapshot | undefined)[],
  activePlanCache: (SnapshotHotPlan | undefined)[],
  draft: SaveState,
  rng: RngStateTuple,
  registry: ContentRegistry,
  events: SimEvent[],
  simEpoch: { skillLevelVer: number },
  remaining: number,
  autoEquipActive: boolean,
  onColdTail: (
    c: number,
    snap: ActionSnapshot,
    snapPlan: SnapshotHotPlan,
    speedPct: number,
    toolBroken: boolean,
    leveledUp: boolean,
    craftedEquipmentOrTool: boolean
  ) => boolean
): number {
  const charCount = chars.length;
  const account = draft.account;
  let r0 = rng[0] >>> 0;
  let r1 = rng[1] >>> 0;
  let r2 = rng[2] >>> 0;
  let r3 = rng[3] >>> 0;

  while (remaining > 0) {
    let minDelta = remaining;
    for (let c = 0; c < charCount; c++) {
      if (charActiveSimple[c] === 1) {
        const t = tasks[c];
        const delta = t.durationTicks - t.progressTicks;
        if (delta > 0 && delta < minDelta) minDelta = delta;
      }
    }

    const step = minDelta > 1 ? minDelta : 1;
    remaining -= step;
    let shouldYield = false;

    for (let c = 0; c < charCount; c++) {
      if (charActiveSimple[c] !== 1) continue;
      const task = tasks[c];
      task.progressTicks += step;
      if (task.progressTicks < task.durationTicks) continue;

      task.progressTicks = 0;
      task.cyclesCompleted += 1;

      const snap = task.actionSnapshot;
      if (!snap) {
        const rt = r1 << 9;
        r2 ^= r0;
        r3 ^= r1;
        r1 ^= r2;
        r0 ^= r3;
        r2 ^= rt;
        r3 = (r3 << 11) | (r3 >>> 21);
        continue;
      }

      const char = chars[c];
      let snapPlan = activePlanCache[c];
      if (activeSnapCache[c] !== snap || snapPlan === undefined) {
        snapPlan = buildSnapshotHotPlan(snap, char, account, registry, draft, simEpoch);
        activeSnapCache[c] = snap;
        activePlanCache[c] = snapPlan;
      }

      // Ultra-fast register-local steady-state inline cycle (bit-for-bit identical to resolveSnapshotCycleFast)
      const skillProg = snapPlan.skillProg;
      const mastProg = snapPlan.masteryProg;
      const steadySkillXp = snapPlan.cachedSteadyXpGained;
      const mastXp = snapPlan.cachedSteadyMastXpGained;
      const inv = char.inventory;
      const maxSlots = charMaxInvSlots[c];
      if (
        snapPlan.canUltraFastStatic &&
        snapPlan.cachedLastSpeedPct === snapPlan.cachedTotalSpeedPct &&
        skillProg.level === snapPlan.cachedSteadySkillLv &&
        mastProg.level === snapPlan.cachedSteadyMastLv &&
        (account.accountLevel ?? 1) === snapPlan.cachedSteadyAccLv &&
        (account.activeWorldTier ?? 1) === snapPlan.cachedSteadyWt &&
        simEpoch.skillLevelVer === snapPlan.cachedSteadyEpochVer &&
        (!snapPlan.hasTierWeights ||
          (snapPlan.cachedBaseTierReady &&
            (!snapPlan.isNodeQualityMech ||
              snapPlan.rareQsBonus === 0 ||
              snapPlan.cachedAltTierReady) &&
            account.unlockedMilestoneIds.length === snapPlan.cachedQsMilestoneLen)) &&
        (!snap.toolType ||
          ((char.toolBelt[snap.toolType] ?? null) === snapPlan.cachedToolInst &&
            (snapPlan.cachedToolInst === null || (snapPlan.cachedToolInst.durability ?? 0) <= 0))) &&
        !(char.activeConsumables && char.activeConsumables.length > 0) &&
        (steadySkillXp <= 0 ||
          (snapPlan.cachedSkillNextReq > 0 &&
            skillProg.xp >= 0 &&
            skillProg.xp + steadySkillXp < snapPlan.cachedSkillNextReq)) &&
        (mastXp <= 0 ||
          (snapPlan.cachedMastNextReq > 0 &&
            mastProg.xp >= 0 &&
            mastProg.xp + mastXp < snapPlan.cachedMastNextReq)) &&
        inv.length + snapPlan.cachedOutPlusByp <= maxSlots &&
        (char.hp <= 0 || char.hp >= char.maxHp)
      ) {
        // Save RNG registers in case fail roll triggers fallback to full cycle resolver
        const pr0 = r0;
        const pr1 = r1;
        const pr2 = r2;
        const pr3 = r3;

        // 1. Failure check roll
        let rt0 = Math.imul(r1, 5);
        let rr0 = (rt0 << 7) | (rt0 >>> 25);
        let rv = Math.imul(rr0, 9) >>> 0;
        let rt = r1 << 9;
        r2 ^= r0;
        r3 ^= r1;
        r1 ^= r2;
        r0 ^= r3;
        r2 ^= rt;
        r3 = (r3 << 11) | (r3 >>> 21);

        const failChance = snapPlan.cachedSteadyFailChance;
        if (failChance <= 0 || rv / 4294967296 >= failChance) {
          // 2. Rare node roll (if node_quality_and_tool)
          let isRare = false;
          if (snapPlan.isNodeQualityMech) {
            rt0 = Math.imul(r1, 5);
            rr0 = (rt0 << 7) | (rt0 >>> 25);
            rv = Math.imul(rr0, 9) >>> 0;
            rt = r1 << 9;
            r2 ^= r0;
            r3 ^= r1;
            r1 ^= r2;
            r0 ^= r3;
            r2 ^= rt;
            r3 = (r3 << 11) | (r3 >>> 21);
            isRare = rv / 4294967296 < snapPlan.cachedSteadyRareNodeChance;
          }

          // 3. Single output roll + quantity + tier + inline inventory merge
          let produce = true;
          const outChance = snapPlan.cachedOut0Chance;
          if (outChance < 1) {
            rt0 = Math.imul(r1, 5);
            rr0 = (rt0 << 7) | (rt0 >>> 25);
            rv = Math.imul(rr0, 9) >>> 0;
            rt = r1 << 9;
            r2 ^= r0;
            r3 ^= r1;
            r1 ^= r2;
            r0 ^= r3;
            r2 ^= rt;
            r3 = (r3 << 11) | (r3 >>> 21);
            produce = rv / 4294967296 < outChance;
          }

          let spilled = false;
          if (produce) {
            const minQ = snapPlan.cachedOut0MinQty;
            const maxQ = snapPlan.cachedOut0MaxQty;
            let qty = minQ;
            if (maxQ > minQ) {
              rt0 = Math.imul(r1, 5);
              rr0 = (rt0 << 7) | (rt0 >>> 25);
              rv = Math.imul(rr0, 9) >>> 0;
              rt = r1 << 9;
              r2 ^= r0;
              r3 ^= r1;
              r1 ^= r2;
              r0 ^= r3;
              r2 ^= rt;
              r3 = (r3 << 11) | (r3 >>> 21);
              qty = minQ + Math.floor((rv / 4294967296) * (maxQ - minQ + 1));
            }
            if (isRare) qty += snapPlan.rareYieldBonus;
            const yProb = snapPlan.cachedSteadyYieldProb;
            if (yProb > 0) {
              rt0 = Math.imul(r1, 5);
              rr0 = (rt0 << 7) | (rt0 >>> 25);
              rv = Math.imul(rr0, 9) >>> 0;
              rt = r1 << 9;
              r2 ^= r0;
              r3 ^= r1;
              r1 ^= r2;
              r0 ^= r3;
              r2 ^= rt;
              r3 = (r3 << 11) | (r3 >>> 21);
              if (rv / 4294967296 < yProb) qty += 1;
            }

            let outputTier: ItemTierId = 'common';
            let outputTierSlot = 1;
            if (snapPlan.hasTierWeights) {
              const useAlt = isRare && snapPlan.rareQsBonus !== 0;
              const cumW = useAlt ? snapPlan.cachedTierCumWAlt : snapPlan.cachedTierCumW;
              const ids = useAlt ? snapPlan.cachedTierActiveIdsAlt : snapPlan.cachedTierActiveIds;
              const slots = useAlt ? snapPlan.cachedTierActiveSlotsAlt : snapPlan.cachedTierActiveSlots;
              const activeLen = useAlt ? snapPlan.cachedTierActiveLenAlt : snapPlan.cachedTierActiveLen;
              const totalW = useAlt ? snapPlan.cachedTierTotalWeightAlt : snapPlan.cachedTierTotalWeight;
              rt0 = Math.imul(r1, 5);
              rr0 = (rt0 << 7) | (rt0 >>> 25);
              rv = Math.imul(rr0, 9) >>> 0;
              rt = r1 << 9;
              r2 ^= r0;
              r3 ^= r1;
              r1 ^= r2;
              r0 ^= r3;
              r2 ^= rt;
              r3 = (r3 << 11) | (r3 >>> 21);
              const roll = (rv / 4294967296) * totalW;
              let picked = activeLen - 1;
              for (let t = 0; t < activeLen; t++) {
                if (roll <= cumW[t]) {
                  picked = t;
                  break;
                }
              }
              outputTier = ids[picked];
              outputTierSlot = slots[picked];
            }

            if (qty > 0) {
              snapPlan.charStats.itemsGathered += qty;
              snapPlan.acctStats.totalItemsGathered += qty;
            }

            const outItemId = snapPlan.cachedOut0ItemId;
            const invLen = inv.length;
            const hint = snapPlan.outputTierInvHint[outputTierSlot];
            let merged = false;
            if (hint >= 0 && hint < invLen) {
              const hinted = inv[hint];
              if (
                hinted.itemId === outItemId &&
                hinted.tier === outputTier &&
                !hinted.locked &&
                hinted.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
              ) {
                hinted.quantity += qty;
                merged = true;
              }
            }
            if (!merged) {
              for (let k = invLen - 1; k >= 0; k--) {
                const slotItem = inv[k];
                if (
                  slotItem.itemId === outItemId &&
                  slotItem.tier === outputTier &&
                  !slotItem.locked &&
                  slotItem.quantity + qty <= LOCAL_STACKABLE_MAX_STACK
                ) {
                  slotItem.quantity += qty;
                  snapPlan.outputTierInvHint[outputTierSlot] = k;
                  merged = true;
                  break;
                }
              }
              if (!merged) {
                rng[0] = r0 >>> 0;
                rng[1] = r1 >>> 0;
                rng[2] = r2 >>> 0;
                rng[3] = r3 >>> 0;
                routeItemWithSpillover({
                  state: draft,
                  character: char,
                  spec: { itemId: outItemId, tier: outputTier, quantity: qty },
                  source: 'skill',
                  registry,
                  events,
                  emitDetailed: false,
                });
                spilled = true;
              }
            }
          }

          // 4. Single byproduct roll (if cachedBypLen === 1)
          if (snapPlan.cachedBypLen === 1) {
            rt0 = Math.imul(r1, 5);
            rr0 = (rt0 << 7) | (rt0 >>> 25);
            rv = Math.imul(rr0, 9) >>> 0;
            rt = r1 << 9;
            r2 ^= r0;
            r3 ^= r1;
            r1 ^= r2;
            r0 ^= r3;
            r2 ^= rt;
            r3 = (r3 << 11) | (r3 >>> 21);
            if (rv / 4294967296 < snapPlan.cachedByp0Chance) {
              const bypId = snapPlan.cachedByp0ItemId;
              const bypQty = snapPlan.cachedByp0Qty;
              const invLen = inv.length;
              const hint = snapPlan.byproductInvHint[0];
              let bMerged = false;
              if (hint >= 0 && hint < invLen) {
                const hinted = inv[hint];
                if (
                  hinted.itemId === bypId &&
                  hinted.tier === 'common' &&
                  !hinted.locked &&
                  hinted.quantity + bypQty <= LOCAL_STACKABLE_MAX_STACK
                ) {
                  hinted.quantity += bypQty;
                  bMerged = true;
                }
              }
              if (!bMerged) {
                for (let k = invLen - 1; k >= 0; k--) {
                  const slotItem = inv[k];
                  if (
                    slotItem.itemId === bypId &&
                    slotItem.tier === 'common' &&
                    !slotItem.locked &&
                    slotItem.quantity + bypQty <= LOCAL_STACKABLE_MAX_STACK
                  ) {
                    slotItem.quantity += bypQty;
                    snapPlan.byproductInvHint[0] = k;
                    bMerged = true;
                    break;
                  }
                }
                if (!bMerged) {
                  rng[0] = r0 >>> 0;
                  rng[1] = r1 >>> 0;
                  rng[2] = r2 >>> 0;
                  rng[3] = r3 >>> 0;
                  routeItemWithSpillover({
                    state: draft,
                    character: char,
                    spec: { itemId: bypId, tier: 'common', quantity: bypQty },
                    source: 'skill',
                    registry,
                    events,
                    emitDetailed: false,
                  });
                  spilled = true;
                }
              }
            }
          }

          // 5. Direct XP & mastery XP updates (verified below next level threshold)
          if (steadySkillXp > 0 && snapPlan.skillDef) {
            skillProg.xp += steadySkillXp;
          }
          if (mastXp > 0 && snapPlan.masteryDef) {
            mastProg.xp += mastXp;
          }

          if (spilled && inv.length + snapPlan.cachedOutPlusByp > maxSlots) {
            rng[0] = r0 >>> 0;
            rng[1] = r1 >>> 0;
            rng[2] = r2 >>> 0;
            rng[3] = r3 >>> 0;
            if (onColdTail(c, snap, snapPlan, snapPlan.cachedTotalSpeedPct, false, false, false)) {
              shouldYield = true;
            }
            r0 = rng[0] >>> 0;
            r1 = rng[1] >>> 0;
            r2 = rng[2] >>> 0;
            r3 = rng[3] >>> 0;
          }
          continue;
        }
        // Fail roll hit: restore RNG registers and fall through to standard cycle resolver
        r0 = pr0;
        r1 = pr1;
        r2 = pr2;
        r3 = pr3;
      }

      // Standard cold/transition cycle path (level-ups, tool wear, failure, first-cycle cache warm)
      rng[0] = r0 >>> 0;
      rng[1] = r1 >>> 0;
      rng[2] = r2 >>> 0;
      rng[3] = r3 >>> 0;
      const res = resolveSnapshotCycleFast(
        snap,
        char,
        account,
        draft,
        rng,
        registry,
        events,
        false,
        task.cyclesCompleted,
        false,
        false,
        snapPlan,
        null
      );
      r0 = rng[0] >>> 0;
      r1 = rng[1] >>> 0;
      r2 = rng[2] >>> 0;
      r3 = rng[3] >>> 0;

      if (res.leveledUp) {
        simEpoch.skillLevelVer += 1;
      }
      if (char.hp > 0 && char.hp < char.maxHp) {
        shouldYield = true;
      }

      const outCount = snapPlan.cachedOutPlusByp;
      const needsSlowTail =
        (outCount > 0 && inv.length + outCount > maxSlots) ||
        (autoEquipActive && (res.leveledUp || res.craftedEquipmentOrTool)) ||
        res.toolBroken ||
        snapPlan.cachedLastSpeedPct !== res.speedPct ||
        !snapPlan.canFastRepeatStatic;

      if (needsSlowTail) {
        rng[0] = r0 >>> 0;
        rng[1] = r1 >>> 0;
        rng[2] = r2 >>> 0;
        rng[3] = r3 >>> 0;
        if (
          onColdTail(
            c,
            snap,
            snapPlan,
            res.speedPct,
            res.toolBroken,
            res.leveledUp,
            res.craftedEquipmentOrTool
          )
        ) {
          shouldYield = true;
        }
        r0 = rng[0] >>> 0;
        r1 = rng[1] >>> 0;
        r2 = rng[2] >>> 0;
        r3 = rng[3] >>> 0;
      }
    }

    if (shouldYield) {
      break;
    }
  }

  rng[0] = r0 >>> 0;
  rng[1] = r1 >>> 0;
  rng[2] = r2 >>> 0;
  rng[3] = r3 >>> 0;
  return remaining;
}

export function isQueueStopMet(
  entry: ActionQueueEntry,
  character: CharacterState,
  bankItems?: readonly ItemInstance[]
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
    case 'target_item_qty':
      return countCombinedItemQty(character.inventory, bankItems, cond.itemId) >= cond.targetQty
        ? 'target_item_qty'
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
  registry: ContentRegistry,
  bankItems?: ItemInstance[]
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
  const effectiveToolTier = equippedTool
    ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
    : 0;
  const snapshot = createActionSnapshot(
    action,
    effectiveDuration,
    effectiveToolTier,
    registry
  );
  if (passive.mechanicType) {
    snapshot.mechanicType = passive.mechanicType;
  }
  if (passive.mechanicParams) {
    snapshot.mechanicParams = passive.mechanicParams;
  }
  const hasInputs = consumeCombinedInputs(character.inventory, bankItems, snapshot.inputs);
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
