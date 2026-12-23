import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { TICKS_PER_IN_WORLD_DAY } from './clock';
import {
  buildOrUpgradeStationOnDraft,
  createRecipeSnapshot,
  equipToolOnDraft,
  getRecipeBlockingStatus,
  repairToolOnDraft,
  salvageItemOnDraft,
  scaleRecipeInputsForTargetTier,
} from './crafting';
import { enqueueRecipePrerequisiteChainOnDraft } from './craftingDag';
import {
  recordConsumableBurnGoldInPlace,
  recordGrossGoldEarnedInPlace,
  recordRepairWearGoldInPlace,
  recordVendorTaxInPlace,
} from './economyTelemetry';
import { turnInFactionBountyOnDraft } from './factionBounties';
import { buyCaravanOfferOnDraft } from './caravanMerchant';
import { toggleAscensionMutatorOnDraft } from './ascensionMutators';
import {
  respecSkillMutationsOnDraft,
  unlockSkillMutationOnDraft,
} from './skillMutations';
import { getStationSpeedBonusPct } from './itemTiers';
import {
  advanceCombatInPlace,
  applyBatchedOfflineCombatEpochs,
  chooseDungeonRoomOnDraft,
  fleeCombatOnDraft,
  getEffectiveCombatAutoCastMode,
  getNextCombatEventDelta,
  redeployPartyMemberInCombatOnDraft,
  runCharacterDuelOnDraft,
  setCombatAutoCastModeOnDraft,
  setFlexAbilityOnDraft,
  setSlottedAbilityOnDraft,
  startCombatOnDraft,
  startDungeonOnDraft,
  startDungeonV100OnDraft,
  startInfiniteDungeonOnDraft,
  startPartyCombatOnDraft,
  tickPartyAutoFollowRetriesOnDraft,
  triggerAbilityOnDraft,
} from './combat';
import {
  applyPartyPresetOnDraft,
  deletePartyPresetOnDraft,
  disbandPartyOnDraft,
  formPartyOnDraft,
  leavePartyOnDraft,
  resolveAutoFollowFollowersOnDraft,
  savePartyPresetOnDraft,
  setPartyLeaderOnDraft,
  setPartyMemberRoleOnDraft,
  setPartyMemberStandbyOnDraft,
  setPartyModeOnDraft,
  syncLeaderFollowAutoModeOnDraft,
  syncPartyMemberStatesInPlace,
  updatePartySettingsOnDraft,
} from './party';
import {
  mirrorLeaderActionToFollowersOnDraft,
  mirrorLeaderRecipeToFollowersOnDraft,
  stopMirroredLifeskillFollowersOnDraft,
  syncActiveLifeskillMirrorForPartyOnDraft,
} from './lifeskillParty';
import {
  ensureAccountStats,
  ensureCharacterStats,
  recordQuestCompletedStatInPlace,
} from './stats';
import {
  applyRebirthAccountBlueprintOnDraft,
  buyEndgameVendorOfferOnDraft,
  buyLegacyUpgradeOnDraft,
  clearRebirthAccountBlueprintOnDraft,
  consumeRecipeCurrencyCosts,
  getLegacyUpgradeBonuses,
  hasRecipeCurrencyCosts,
  performPrestigeOnDraft,
  performRebirthOnDraft,
  retrieveHeirloomOnDraft,
  saveRebirthAccountBlueprintOnDraft,
  setWorldTierOnDraft,
  storeHeirloomOnDraft,
  syncCalendarEventsOnDraft,
  syncUnlockedWorldTiersInPlace,
} from './endgame';
import { evaluateAchievementsOnDraft } from './achievements';
import {
  allocateTalentPointOnDraft,
  applyDevTalentPresetOnDraft,
  applyTalentBlueprintOnDraft,
  autoSaveTalentsOnCloseDraft,
  clearTalentBlueprintOnDraft,
  deallocateTalentPointOnDraft,
  progressRebirthTalentBlueprintOnLevelUpInPlace,
  resetActiveTalentsOnDraft,
  saveTalentBlueprintOnDraft,
} from './talents';
import {
  autoEquipBestGearOnDraft,
  autoEquipLoadoutOnDraft,
  bulkSalvageOnDraft,
  changeSubclassWithRuneOnDraft,
  claimAllOverflowOnDraft,
  claimOverflowItemOnDraft,
  completeFirstRunCreationOnDraft,
  consumeFoodOnDraft,
  createCharacterOnDraft,
  deleteCharacterOnDraft,
  depositToBankOnDraft,
  discardItemOnDraft,
  equipItemOnDraft,
  expandBankSlotsOnDraft,
  expandCarriedInventoryOnDraft,
  mergeStacksOnList,
  moveGoldBankOnDraft,
  repairAllEquipmentAndToolsOnDraft,
  repairEquippedItemOnDraft,
  rerollItemAffixesOnDraft,
  respecClassOnDraft,
  salvageAllLegacyGearOnDraft,
  salvageEquippedItemOnDraft,
  selectSubclassOnDraft,
  setActiveLoadoutOnDraft,
  shopBuyOnDraft,
  shopSellBulkOnDraft,
  shopSellOnDraft,
  sortItemList,
  splitItemStackOnList,
  switchCharacterOnDraft,
  syncCharacterMaxHp,
  toggleItemLockOnDraft,
  unequipSlotOnDraft,
  unlockAutoEquipAutomationOnDraft,
  unlockClassOnDraft,
  withdrawFromBankOnDraft,
} from './inventory';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  STACKABLE_MAX_STACK,
  canFitAfterConsuming,
  canFitItemsInContainer,
  canFitOutputsInCarriedOrBank,
  compactStacksInPlace,
  getCharacterMaxInventorySlots,
  routeItemWithSpillover,
  type IncomingItemSpec,
} from './inventoryRules';
import {
  buyFactionVendorItemOnDraft,
  discoverCodexEntryOnDraft,
  discoverLoreOnDraft,
  markCodexReadOnDraft,
  setRegionStateOnDraft,
  toggleCodexPinOnDraft,
  travelToRegionOnDraft,
} from './factions';
import { expandFrontierOnDraft } from './frontier';
import {
  acceptQuestOnDraft,
  advanceQuestObjectiveOnDraft,
  buildActiveQuestTargetSet,
  closeDialogueOnDraft,
  completeQuestOnDraft,
  reconcileQuestInventoryAndBankOnDraft,
  recordQuestProgressOnDraft,
  resetDailyQuestsOnDraft,
  selectDialogueChoiceOnDraft,
  startDialogueOnDraft,
} from './quests';
import { findEquippedTool } from './itemTiers';
import { getSetSkillBonusesForCategory } from './equipmentSets';
import {
  getNextLockedPassiveSlotRule,
  getPassiveSlotRule,
  isPassiveActivityEarnedByProgression,
  isPassiveActivityUnlocked,
  isPassiveSlotEarnedByProgression,
  isPassiveSlotUnlocked,
  spendGoldFromCarriedThenBank,
  syncEarnedPassiveUnlocksInPlace,
} from './passives';
import { nextFloatInPlace } from './rng';
import {
  buildSnapshotHotPlan,
  canStartAction,
  checkMilestonesForSkill,
  computeEffectiveDurationTicks,
  computeSkillBonuses,
  consumeCombinedInputs,
  consumeCombinedInputsWithMeta,
  createActionSnapshot,
  isQueueStopMet,
  resolveSnapshotCycleFast,
  runSimpleLifeskillBatchFast,
  startPassiveFromDef,
  type SnapshotHotPlan,
} from './skills';
import { applyXpGainInPlace, MAX_LEVEL } from './xp';
import { EQUIP_SLOTS } from './inventory';
import type {
  ActionSnapshot,
  ActiveTaskState,
  CharacterState,
  GameIntent,
  ItemTierId,
  RngStateTuple,
  SaveState,
  SimEvent,
  TickCount,
} from '../types/schema';

function buildSnapshotExpectedOutputs(snap: ActionSnapshot): IncomingItemSpec[] {
  const specs: IncomingItemSpec[] = [];
  for (const out of snap.outputs) {
    specs.push({
      itemId: out.itemId,
      tier: 'common' as ItemTierId,
      quantity: out.maxQty,
    });
  }
  for (const byp of snap.byproducts) {
    specs.push({
      itemId: byp.itemId,
      tier: 'common' as ItemTierId,
      quantity: byp.quantity,
    });
  }
  return specs;
}

function hasCapacityForSnapshotOutputs(
  char: CharacterState,
  draft: SaveState,
  snap: ActionSnapshot,
  registry: ContentRegistry
): boolean {
  const outCount = snap.outputs.length + snap.byproducts.length;
  if (outCount === 0) return true;
  const maxInvSlots = getCharacterMaxInventorySlots(char);
  // O(1) zero-allocation fast path when Carried Bag or Shared Bank clearly has free slots
  if (char.inventory.length + outCount <= maxInvSlots) {
    return true;
  }
  if (draft.sharedBank.items.length + outCount <= draft.sharedBank.maxSlots) {
    return true;
  }

  // Zero-allocation fast path for no-input gathering actions with standard stackable outputs
  if (snap.inputs.length === 0) {
    const inv = char.inventory;
    const bank = draft.sharedBank.items;
    const invFree = Math.max(0, maxInvSlots - inv.length);
    const bankFree = Math.max(0, draft.sharedBank.maxSlots - bank.length);

    let allStackable = true;
    const checkFitsList = (list: readonly { itemId: string; tier: string; locked?: boolean; quantity: number }[], freeSlots: number): boolean => {
      let remFree = freeSlots;
      for (let i = 0; i < snap.outputs.length; i++) {
        const out = snap.outputs[i];
        const def = registry.items.get(out.itemId);
        if (!def || !def.stackable || def.kind === 'equipment' || def.kind === 'tool') {
          allStackable = false;
          return false;
        }
        let need = out.maxQty;
        for (let k = list.length - 1; k >= 0 && need > 0; k--) {
          const inst = list[k];
          if (
            inst.itemId === out.itemId &&
            inst.tier === 'common' &&
            !inst.locked &&
            inst.quantity < STACKABLE_MAX_STACK
          ) {
            need -= STACKABLE_MAX_STACK - inst.quantity;
          }
        }
        if (need > 0) {
          const slotsNeeded = Math.ceil(need / STACKABLE_MAX_STACK);
          if (slotsNeeded > remFree) return false;
          remFree -= slotsNeeded;
        }
      }
      for (let i = 0; i < snap.byproducts.length; i++) {
        const byp = snap.byproducts[i];
        const def = registry.items.get(byp.itemId);
        if (!def || !def.stackable || def.kind === 'equipment' || def.kind === 'tool') {
          allStackable = false;
          return false;
        }
        let need = byp.quantity;
        for (let k = list.length - 1; k >= 0 && need > 0; k--) {
          const inst = list[k];
          if (
            inst.itemId === byp.itemId &&
            inst.tier === 'common' &&
            !inst.locked &&
            inst.quantity < STACKABLE_MAX_STACK
          ) {
            need -= STACKABLE_MAX_STACK - inst.quantity;
          }
        }
        if (need > 0) {
          const slotsNeeded = Math.ceil(need / STACKABLE_MAX_STACK);
          if (slotsNeeded > remFree) return false;
          remFree -= slotsNeeded;
        }
      }
      return true;
    };

    if (checkFitsList(inv, invFree)) return true;
    if (allStackable) {
      return checkFitsList(bank, bankFree);
    }
  }

  const expected = buildSnapshotExpectedOutputs(snap);
  if (snap.inputs.length > 0) {
    if (
      canFitAfterConsuming(
        char.inventory,
        snap.inputs,
        expected,
        maxInvSlots,
        registry
      )
    ) {
      return true;
    }
    return canFitItemsInContainer(
      draft.sharedBank.items,
      expected,
      draft.sharedBank.maxSlots,
      registry
    );
  }
  return canFitOutputsInCarriedOrBank(char, draft, expected, registry);
}

function wakePausedTasksIfSpaceAvailable(
  char: CharacterState,
  draft: SaveState,
  registry: ContentRegistry,
  events: SimEvent[]
): void {
  const activePaused = char.activeTask.pausedReason === 'inventory_full';
  let anyPassivePaused = false;
  for (let i = 0; i < char.passiveSlots.length; i++) {
    if (char.passiveSlots[i].pausedReason === 'inventory_full') {
      anyPassivePaused = true;
      break;
    }
  }
  if (!activePaused && !anyPassivePaused) return;

  if (activePaused && char.activeTask.kind !== 'idle' && char.activeTask.actionSnapshot) {
    if (hasCapacityForSnapshotOutputs(char, draft, char.activeTask.actionSnapshot, registry)) {
      if (!char.activeTask.inputsConsumedForCycle) {
        const started = prepareNextActiveCycle(char, draft, registry, 0, false);
        if (!started) {
          if (char.activeTask.mirroredFromPartyId) {
            char.activeTask.pausedReason = 'missing_inputs';
            const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
            if (pm) pm.mirroredBlockedReason = 'missing_inputs';
          } else {
            char.activeTask.pausedReason = undefined;
            if (!tryStartNextQueueEntry(char, draft, registry, events)) {
              char.activeTask = {
                kind: 'idle',
                progressTicks: 0,
                durationTicks: 0,
                cyclesCompleted: 0,
              };
            }
          }
        } else {
          char.activeTask.inputsConsumedForCycle = true;
          char.activeTask.pausedReason = undefined;
          if (char.activeTask.mirroredFromPartyId) {
            const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
            if (pm) pm.mirroredBlockedReason = undefined;
          }
        }
      } else {
        char.activeTask.pausedReason = undefined;
        if (char.activeTask.mirroredFromPartyId) {
          const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
          if (pm) pm.mirroredBlockedReason = undefined;
        }
      }
    }
  }

  if (anyPassivePaused) {
    for (const slot of char.passiveSlots) {
      if (slot.passiveId && slot.pausedReason === 'inventory_full' && slot.actionSnapshot) {
        if (hasCapacityForSnapshotOutputs(char, draft, slot.actionSnapshot, registry)) {
          slot.pausedReason = undefined;
          if (!slot.inputsConsumedForCycle) {
            if (consumeCombinedInputs(char.inventory, draft.sharedBank.items, slot.actionSnapshot.inputs)) {
              slot.waitingForInputs = false;
              slot.inputsConsumedForCycle = true;
              slot.progressTicks = 0;
            } else {
              slot.waitingForInputs = true;
              slot.inputsConsumedForCycle = false;
            }
          }
        }
      }
    }
  }
}

export interface SimStepResult {
  state: SaveState;
  events: SimEvent[];
}

function tryStartNextQueueEntry(
  char: CharacterState,
  draft: SaveState,
  registry: ContentRegistry,
  events: SimEvent[]
): boolean {
  while (char.actionQueue.length > 0) {
    const head = char.actionQueue[0];
    const preStop = isQueueStopMet(head, char, draft.sharedBank.items);
    if (preStop) {
      char.actionQueue.shift();
      events.push({
        type: 'QUEUE_ADVANCED',
        characterId: char.id,
        reason: preStop,
        nextTargetId: char.actionQueue[0]?.targetId,
      });
      continue;
    }

    if (head.kind === 'craft') {
      const resolvedTargetId = registry.resolveId(head.targetId);
      if (resolvedTargetId !== head.targetId) {
        head.targetId = resolvedTargetId;
      }
      const recipeDef = registry.recipes.get(head.targetId);
      if (!recipeDef) {
        char.actionQueue.shift();
        events.push({
          type: 'QUEUE_ADVANCED',
          characterId: char.id,
          reason: 'resource_exhausted',
        });
        continue;
      }
      const blocking = getRecipeBlockingStatus(
        recipeDef,
        char,
        draft.account,
        registry,
        draft.sharedBank.items,
        draft.sharedBank.maxSlots
      );
      if (!blocking.canCraft) {
        if (blocking.missingWorldTier) {
          // Part 3 rule: Hold WT-gated craft entries in queue (never drop or consume inputs/catalysts)
          head.held = true;
          head.heldReason = blocking.wtLockBadge ?? `Requires WT ${blocking.requiredWorldTier ?? 5}`;
          char.activeTask = {
            kind: 'idle',
            progressTicks: 0,
            durationTicks: 0,
            cyclesCompleted: 0,
          };
          return false;
        }
        if (head.held) {
          head.heldReason = blocking.missingInputs ? 'Missing Catalyst' : (blocking.blockingReason ?? head.heldReason);
          char.activeTask = {
            kind: 'idle',
            progressTicks: 0,
            durationTicks: 0,
            cyclesCompleted: 0,
          };
          return false;
        }
        char.actionQueue.shift();
        events.push({
          type: 'QUEUE_ADVANCED',
          characterId: char.id,
          reason: 'resource_exhausted',
        });
        continue;
      }
      if (head.held) {
        delete head.held;
        delete head.heldReason;
      }
      const consumed = consumeCombinedInputsWithMeta(
        char.inventory,
        draft.sharedBank.items,
        recipeDef.inputs,
        registry,
        true
      );
      if (!consumed.ok) {
        char.actionQueue.shift();
        events.push({
          type: 'QUEUE_ADVANCED',
          characterId: char.id,
          reason: 'resource_exhausted',
        });
        continue;
      }
      const snapshot = createRecipeSnapshot({
        recipe: recipeDef,
        character: char,
        account: draft.account,
        avgInputTierRank: consumed.avgInputTierRank,
        minInputTierRank: consumed.minInputTierRank,
        maxInputTierRank: consumed.maxInputTierRank,
        registry,
      });
      char.activeTask = {
        kind: 'craft',
        targetId: recipeDef.id,
        label: registry.strings.t(recipeDef.nameKey),
        progressTicks: 0,
        durationTicks: snapshot.durationTicks,
        cyclesCompleted: 0,
        inputsConsumedForCycle: true,
        snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
        actionSnapshot: snapshot,
        queueEntryId: head.queueId,
      };
      events.push({
        type: 'QUEUE_ADVANCED',
        characterId: char.id,
        reason: 'started',
        nextTargetId: recipeDef.id,
      });
      return true;
    }

    const actionDef = registry.actions.get(head.targetId);
    if (!actionDef || !canStartAction(actionDef, char, draft.account, registry)) {
      char.actionQueue.shift();
      events.push({
        type: 'QUEUE_ADVANCED',
        characterId: char.id,
        reason: 'resource_exhausted',
      });
      continue;
    }

    const bonuses = computeSkillBonuses(
      char,
      draft.account,
      {
        skillId: actionDef.skillId,
        masteryId: actionDef.masteryId,
        toolType: actionDef.toolReq?.toolType,
      },
      registry
    );
    const effectiveDuration = computeEffectiveDurationTicks(
      actionDef.durationTicks,
      bonuses.speedPct
    );
    const equippedTool = actionDef.toolReq
      ? findEquippedTool(char, actionDef.toolReq.toolType, registry)
      : null;
    const effectiveToolTier = equippedTool
      ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
      : 0;
    const snapshot = createActionSnapshot(
      actionDef,
      effectiveDuration,
      effectiveToolTier,
      registry
    );

    if (!consumeCombinedInputs(char.inventory, draft.sharedBank.items, snapshot.inputs)) {
      char.actionQueue.shift();
      events.push({
        type: 'QUEUE_ADVANCED',
        characterId: char.id,
        reason: 'resource_exhausted',
      });
      continue;
    }

    char.activeTask = {
      kind: 'skill',
      targetId: actionDef.id,
      label: registry.strings.t(actionDef.nameKey),
      progressTicks: 0,
      durationTicks: effectiveDuration,
      cyclesCompleted: 0,
      inputsConsumedForCycle: true,
      snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
      actionSnapshot: snapshot,
      queueEntryId: head.queueId,
    };
    events.push({
      type: 'QUEUE_ADVANCED',
      characterId: char.id,
      reason: 'started',
      nextTargetId: actionDef.id,
    });
    return true;
  }

  char.activeTask = {
    kind: 'idle',
    progressTicks: 0,
    durationTicks: 0,
    cyclesCompleted: 0,
  };
  return false;
}

function prepareNextActiveCycle(
  char: CharacterState,
  draft: SaveState,
  registry: ContentRegistry,
  lastSpeedPct: number,
  toolBroken: boolean,
  plan?: SnapshotHotPlan
): boolean {
  const snap = char.activeTask.actionSnapshot;
  if (!snap) return false;

  if (snap.recipeId) {
    const latestRecipe = plan?.latestRecipeDef ?? registry.recipes.get(snap.recipeId);
    if (!latestRecipe) {
      return consumeCombinedInputs(char.inventory, draft.sharedBank.items, snap.inputs);
    }
    const skillLevel = plan ? plan.skillProg.level : (char.skills[latestRecipe.skillId]?.level ?? 1);
    if (skillLevel < latestRecipe.levelReq) {
      return false;
    }
    const nextStationTier = latestRecipe.stationReq
      ? draft.account.workshopStations[latestRecipe.stationReq.stationId] ?? 0
      : 0;
    if (latestRecipe.stationReq && nextStationTier < latestRecipe.stationReq.minTier) {
      return false;
    }
    const resolvedToolType = latestRecipe.toolReq?.toolType ?? snap.toolType;
    let nextToolTier = 0;
    let effectiveToolTier = 0;
    if (resolvedToolType) {
      if (plan && snap.toolType === resolvedToolType && char.toolBelt[resolvedToolType] === plan.cachedToolInst) {
        nextToolTier = plan.cachedToolTier;
        const isBroken = Boolean(plan.cachedToolInst && (plan.cachedToolInst.durability ?? 0) <= 0);
        effectiveToolTier = nextToolTier * (isBroken ? 0.01 : 1);
      } else {
        const equippedTool = findEquippedTool(char, resolvedToolType, registry);
        nextToolTier = equippedTool?.toolDef.tier ?? 0;
        effectiveToolTier = equippedTool
          ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
          : 0;
      }
    }
    if (latestRecipe.toolReq && nextToolTier < latestRecipe.toolReq.minTier) {
      return false;
    }
    if ((!plan || plan.recipeHasCurrencyCost) && !hasRecipeCurrencyCosts(latestRecipe, draft.account)) {
      return false;
    }
    const scaledInputs = scaleRecipeInputsForTargetTier(latestRecipe, snap.targetTier);
    const consumed = consumeCombinedInputsWithMeta(
      char.inventory,
      draft.sharedBank.items,
      scaledInputs,
      registry,
      true
    );
    if (!consumed.ok) {
      return false;
    }
    if (!plan || plan.recipeHasCurrencyCost) {
      consumeRecipeCurrencyCosts(latestRecipe, draft.account);
    }
    let stationSpeedBonusPct = 0;
    if (latestRecipe.stationReq) {
      if (plan && plan.cachedStationTier === nextStationTier) {
        stationSpeedBonusPct = plan.cachedStationSpeedPct;
      } else {
        stationSpeedBonusPct = getStationSpeedBonusPct(
          latestRecipe.stationReq.stationId,
          nextStationTier,
          registry
        );
        if (plan) {
          plan.cachedStationTier = nextStationTier;
          plan.cachedStationSpeedPct = stationSpeedBonusPct;
        }
      }
    }
    const nextDur = computeEffectiveDurationTicks(
      latestRecipe.durationTicks,
      lastSpeedPct + stationSpeedBonusPct
    );

    if (
      !toolBroken &&
      nextDur === snap.durationTicks &&
      effectiveToolTier === (snap.toolTierSnapshot ?? 0) &&
      nextStationTier === (snap.stationTierSnapshot ?? 0) &&
      latestRecipe.xp === snap.xp &&
      latestRecipe.masteryXp === snap.masteryXp
    ) {
      snap.avgInputTierRank = consumed.avgInputTierRank;
      snap.minInputTierRank = consumed.minInputTierRank;
      snap.maxInputTierRank = consumed.maxInputTierRank;
      return true;
    }

    const nextSnap = createRecipeSnapshot({
      recipe: latestRecipe,
      character: char,
      account: draft.account,
      avgInputTierRank: consumed.avgInputTierRank,
      minInputTierRank: consumed.minInputTierRank,
      maxInputTierRank: consumed.maxInputTierRank,
      targetTier: snap.targetTier,
      registry,
    });
    char.activeTask.actionSnapshot = nextSnap;
    char.activeTask.durationTicks = nextSnap.durationTicks;
    char.activeTask.snapshotInputs = nextSnap.inputs.map((i) => ({ ...i }));
    return true;
  }

  const latestDef = plan ? plan.latestActionDef : registry.actions.get(snap.actionId);
  if (latestDef) {
    if (toolBroken || (latestDef.toolReq && latestDef.toolReq.minTier >= 2)) {
      if (!canStartAction(latestDef, char, draft.account, registry)) {
        return false;
      }
    }
    const equippedTool = latestDef.toolReq
      ? findEquippedTool(char, latestDef.toolReq.toolType, registry)
      : null;
    const resolvedToolTier = equippedTool
      ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
      : 0;
    const recomputedSpeedPct = toolBroken
      ? computeSkillBonuses(
          char,
          draft.account,
          {
            skillId: latestDef.skillId,
            masteryId: latestDef.masteryId,
            toolType: latestDef.toolReq?.toolType,
          },
          registry
        ).speedPct
      : lastSpeedPct;
    const nextDur = computeEffectiveDurationTicks(latestDef.durationTicks, recomputedSpeedPct);
    if (
      nextDur !== snap.durationTicks ||
      toolBroken ||
      latestDef.xp !== snap.xp ||
      resolvedToolTier !== (snap.toolTierSnapshot ?? 0)
    ) {
      char.activeTask.actionSnapshot = createActionSnapshot(
        latestDef,
        nextDur,
        resolvedToolTier,
        registry
      );
      char.activeTask.durationTicks = nextDur;
    }
  }

  const activeSnap = char.activeTask.actionSnapshot;
  if (!activeSnap) return false;
  if (activeSnap.inputs.length === 0) return true;
  return consumeCombinedInputs(char.inventory, draft.sharedBank.items, activeSnap.inputs);
}

function createSimpleLifeskillColdTail(
  chars: readonly CharacterState[],
  tasks: ActiveTaskState[],
  charActiveSimple: Uint8Array,
  charMaxInvSlots: Int32Array,
  draft: SaveState,
  registry: ContentRegistry,
  events: SimEvent[],
  autoEquipActive: boolean
): (
  c: number,
  snap: ActionSnapshot,
  snapPlan: SnapshotHotPlan,
  speedPct: number,
  toolBroken: boolean,
  leveledUp: boolean,
  craftedEquipmentOrTool: boolean
) => boolean {
  return (c, snap, snapPlan, speedPct, toolBroken, leveledUp, craftedEquipmentOrTool) => {
    const char = chars[c];
    const task = tasks[c];
    let shouldYield = false;
    if (autoEquipActive && (leveledUp || craftedEquipmentOrTool)) {
      autoEquipBestGearOnDraft({
        state: draft,
        character: char,
        registry,
        events,
      });
    }
    const outCount = snap.outputs.length + snap.byproducts.length;
    if (
      outCount > 0 &&
      char.inventory.length + outCount > charMaxInvSlots[c] &&
      !hasCapacityForSnapshotOutputs(char, draft, snap, registry)
    ) {
      task.pausedReason = 'inventory_full';
      task.inputsConsumedForCycle = false;
      charActiveSimple[c] = 0;
      if (task.mirroredFromPartyId) {
        const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
        if (pm) pm.mirroredBlockedReason = 'inventory_full';
      }
      events.push({
        type: 'TASK_PAUSED',
        characterId: char.id,
        source: 'active',
        label: task.label ?? snap.actionId,
        reason: 'inventory_full',
      });
      return true;
    }
    const canFastRepeat =
      !toolBroken &&
      snapPlan.cachedLastSpeedPct === speedPct &&
      (snapPlan.canFastRepeatStatic ||
        (!snap.recipeId &&
          snap.inputs.length === 0 &&
          snapPlan.latestActionDef !== undefined &&
          snapPlan.latestActionDef.toolReq !== undefined &&
          char.toolBelt[snapPlan.latestActionDef.toolReq.toolType] === snapPlan.cachedToolInst &&
          snapPlan.cachedToolTier >= snapPlan.latestActionDef.toolReq.minTier));
    if (!canFastRepeat) {
      if (!prepareNextActiveCycle(char, draft, registry, speedPct, toolBroken, snapPlan)) {
        if (task.mirroredFromPartyId) {
          const blockedReason: 'missing_inputs' | 'missing_tool' = toolBroken
            ? 'missing_tool'
            : 'missing_inputs';
          task.pausedReason = blockedReason;
          task.inputsConsumedForCycle = false;
          charActiveSimple[c] = 0;
          const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
          if (pm) pm.mirroredBlockedReason = blockedReason;
          shouldYield = true;
        } else {
          char.activeTask = {
            kind: 'idle',
            progressTicks: 0,
            durationTicks: 0,
            cyclesCompleted: 0,
          };
          tasks[c] = char.activeTask;
          charActiveSimple[c] = 0;
        }
      } else if (char.activeTask.actionSnapshot === snap) {
        snapPlan.cachedLastSpeedPct = speedPct;
      }
    }
    return shouldYield;
  };
}

/**
 * Pure deterministic simulation step: advanceState(state, ticks, registry?)
 * Uses exact event-jumping so batched advancement is bit-for-bit identical to tick-by-tick
 * while resolving 48h (1,728,000 ticks) well under 500ms.
 */
export function advanceState(
  state: SaveState,
  rawTicks: TickCount,
  registry: ContentRegistry = contentRegistry,
  options?: { isOffline?: boolean }
): SimStepResult {
  const ticks = Math.max(0, Math.floor(rawTicks));
  if (ticks === 0) {
    return { state, events: [] };
  }

  const draft: SaveState = structuredClone(state);
  const events: SimEvent[] = [];
  const sortedCharIds = Object.keys(draft.characters).sort();
  const activeParty = draft.account.partyState;
  let charIds: string[];
  if (activeParty && activeParty.active) {
    const ordered: string[] = [];
    const seen = new Set<string>();
    if (draft.characters[activeParty.leaderId]) {
      ordered.push(activeParty.leaderId);
      seen.add(activeParty.leaderId);
    }
    for (let i = 0; i < activeParty.members.length; i++) {
      const cid = activeParty.members[i].characterId;
      if (!seen.has(cid) && draft.characters[cid]) {
        ordered.push(cid);
        seen.add(cid);
      }
    }
    for (let i = 0; i < sortedCharIds.length; i++) {
      const cid = sortedCharIds[i];
      if (!seen.has(cid)) {
        ordered.push(cid);
      }
    }
    charIds = ordered;
  } else {
    charIds = sortedCharIds;
  }

  let remaining = ticks;
  const rng: RngStateTuple = [
    draft.rngState[0],
    draft.rngState[1],
    draft.rngState[2],
    draft.rngState[3],
  ];
  const emitCycleEvents = ticks <= 36_000;
  const isOffline = options?.isOffline ?? ticks >= 1200;
  let offlineSpeedPct = isOffline ? getLegacyUpgradeBonuses(draft.account).offlineSpeedPct : 0;
  if (isOffline) {
    const activeChar = draft.characters[draft.activeCharacterId];
    if (activeChar && activeChar.activeTask.kind !== 'combat' && activeChar.activeTask.kind !== 'dungeon') {
      const unifiedOfflinePct = getSetSkillBonusesForCategory(
        activeChar,
        'gathering',
        registry
      ).offlineEfficiencyPct;
      if (unifiedOfflinePct > 0) {
        offlineSpeedPct += unifiedOfflinePct;
      }
    }
  }
  const effectiveTicks =
    offlineSpeedPct > 0 ? Math.max(ticks, Math.round(ticks * (1 + offlineSpeedPct / 100))) : ticks;
  remaining = effectiveTicks;
  let inventoryDirty = true;
  let spaceDirty = false;
  const OFFLINE_COMBAT_EPOCH_TICKS = 12_000;
  const canTryOfflineCombatBatch =
    isOffline &&
    !emitCycleEvents &&
    charIds.length === 1 &&
    draft.characters[charIds[0]]?.activeTask.kind === 'combat' &&
    !draft.characters[charIds[0]]?.combatState?.dungeonRun &&
    !draft.characters[charIds[0]]?.combatState?.infiniteDungeonRun &&
    !(draft.characters[charIds[0]]?.combatState?.partyMembers?.length);
  const initialSampleKills = canTryOfflineCombatBatch
    ? draft.characters[charIds[0]]?.combatState?.kills ?? 0
    : 0;
  let offlineBatchApplied = false;

  const charCount = charIds.length;
  const chars = charIds.map((id) => draft.characters[id]);
  // Bind hot imported function once per call to avoid ESM live-binding getter overhead inside tight loops
  const resolveCycle = resolveSnapshotCycleFast;
  const autoEquipActive = Boolean(
    draft.settings.autoEquipBestGearEnabled &&
      draft.account.unlockedAutomationIds.includes(AUTO_EQUIP_AUTOMATION_ID)
  );
  // Pre-normalize slot.unlocked and precompute per-character hot-loop flags/caps once outside loop
  const charHasActiveQuest = new Uint8Array(charCount);
  const charHasActivePassive = new Uint8Array(charCount);
  const charMaxInvSlots = new Int32Array(charCount);
  const charActiveSimple = new Uint8Array(charCount);
  const charNeedsOocRegen = new Uint8Array(charCount);
  const charHasFoodCd = new Uint8Array(charCount);
  const charHasQueue = new Uint8Array(charCount);
  const tasks: ActiveTaskState[] = new Array(charCount);
  let hasAnyPassive = false;
  let anyCombatChar = false;
  let anyHasQueue = false;
  let oocRegenActiveCount = 0;
  let foodCdActiveCount = 0;
  let waitingPassiveCount = 0;
  let waitingMirroredCount = 0;
  const activeQuestTargetSet = buildActiveQuestTargetSet(chars, registry);
  const simEpoch = { skillLevelVer: 0 };
  // Direct O(1) flat slot plan caches (avoids per-cycle Map.get hashing across 250k+ 48h cycles)
  const useHotPlan = ticks >= 100;
  const activeSnapCache: (ActionSnapshot | undefined)[] = useHotPlan ? new Array(charCount) : [];
  const activePlanCache: (SnapshotHotPlan | undefined)[] = useHotPlan ? new Array(charCount) : [];
  const passiveSnapCache: (ActionSnapshot | undefined)[][] = useHotPlan
    ? Array.from({ length: charCount }, (_, idx) => new Array(chars[idx].passiveSlots.length))
    : [];
  const passivePlanCache: (SnapshotHotPlan | undefined)[][] = useHotPlan
    ? Array.from({ length: charCount }, (_, idx) => new Array(chars[idx].passiveSlots.length))
    : [];

  for (let c = 0; c < charCount; c++) {
    const ch = chars[c];
    const t = ch.activeTask;
    tasks[c] = t;
    charMaxInvSlots[c] = getCharacterMaxInventorySlots(ch);
    if (ch.foodCooldownTicks && ch.foodCooldownTicks > 0) {
      charHasFoodCd[c] = 1;
      foodCdActiveCount++;
    }
    if (
      !ch.partyPaused &&
      (t.kind === 'skill' || t.kind === 'craft') &&
      !t.pausedReason &&
      t.durationTicks > 0
    ) {
      charActiveSimple[c] = 1;
    }
    if (!ch.partyPaused && (t.kind === 'combat' || t.kind === 'dungeon')) {
      anyCombatChar = true;
    }
    if (ch.actionQueue.length > 0) {
      charHasQueue[c] = 1;
      anyHasQueue = true;
    }
    if (
      ch.hp > 0 &&
      ch.hp < ch.maxHp &&
      !ch.partyPaused &&
      !ch.combatState &&
      t.kind !== 'combat' &&
      t.kind !== 'dungeon'
    ) {
      charNeedsOocRegen[c] = 1;
      oocRegenActiveCount++;
    }
    for (const _ in ch.activeQuests) {
      charHasActiveQuest[c] = 1;
      break;
    }
    if (t.mirroredFromPartyId && t.pausedReason === 'missing_inputs') {
      waitingMirroredCount++;
    }
    for (let s = 0; s < ch.passiveSlots.length; s++) {
      const slot = ch.passiveSlots[s];
      if (slot.unlocked === undefined) {
        slot.unlocked = isPassiveSlotUnlocked(slot.slotIndex, ch);
      }
      if (slot.unlocked && slot.passiveId) {
        charHasActivePassive[c] = 1;
        hasAnyPassive = true;
        if (slot.waitingForInputs) {
          waitingPassiveCount++;
        }
      }
    }
  }

  const baseTotalTicks = draft.totalTicks;
  let elapsedTicks = 0;

  while (remaining > 0) {
    // Fast same-module TurboFan hot path for pure offline lifeskill batches (e.g. 8 mirrored members over 48h)
    if (
      !anyCombatChar &&
      !hasAnyPassive &&
      !anyHasQueue &&
      !emitCycleEvents &&
      useHotPlan &&
      !spaceDirty &&
      oocRegenActiveCount === 0 &&
      foodCdActiveCount === 0 &&
      waitingMirroredCount === 0 &&
      activeQuestTargetSet === null
    ) {
      const prevRem = remaining;
      remaining = runSimpleLifeskillBatchFast(
        chars,
        tasks,
        charActiveSimple,
        charMaxInvSlots,
        activeSnapCache,
        activePlanCache,
        draft,
        rng,
        registry,
        events,
        simEpoch,
        remaining,
        autoEquipActive,
        createSimpleLifeskillColdTail(
          chars,
          tasks,
          charActiveSimple,
          charMaxInvSlots,
          draft,
          registry,
          events,
          autoEquipActive
        )
      );
      elapsedTicks += prevRem - remaining;
      if (remaining <= 0) break;
      // Re-sync yield flags (e.g. backlash HP drop or mirrored missing_inputs pause)
      waitingMirroredCount = 0;
      for (let c = 0; c < charCount; c++) {
        const ch = chars[c];
        const t = tasks[c];
        if (t.mirroredFromPartyId && t.pausedReason === 'missing_inputs') {
          waitingMirroredCount++;
        }
        if (
          ch.hp > 0 &&
          ch.hp < ch.maxHp &&
          !ch.partyPaused &&
          !ch.combatState &&
          t.kind !== 'combat' &&
          t.kind !== 'dungeon' &&
          charNeedsOocRegen[c] === 0
        ) {
          charNeedsOocRegen[c] = 1;
          oocRegenActiveCount++;
        }
      }
      if (waitingMirroredCount > 0) {
        inventoryDirty = true;
      }
      continue;
    }

    // Wake any passive slots or paused tasks waiting on inputs/space if inventory changed
    if (spaceDirty || (inventoryDirty && (waitingPassiveCount > 0 || waitingMirroredCount > 0))) {
      const checkSpace = spaceDirty;
      const checkMissingMirrored = inventoryDirty && waitingMirroredCount > 0;
      inventoryDirty = false;
      spaceDirty = false;
      for (let c = 0; c < charCount; c++) {
        const char = chars[c];
        if (checkSpace) {
          wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
          const wt = char.activeTask;
          tasks[c] = wt;
          charActiveSimple[c] =
            !char.partyPaused &&
            (wt.kind === 'skill' || wt.kind === 'craft') &&
            !wt.pausedReason &&
            wt.durationTicks > 0
              ? 1
              : 0;
        }
        if (
          checkMissingMirrored &&
          char.activeTask.mirroredFromPartyId &&
          char.activeTask.pausedReason === 'missing_inputs' &&
          char.activeTask.actionSnapshot
        ) {
          if (hasCapacityForSnapshotOutputs(char, draft, char.activeTask.actionSnapshot, registry)) {
            if (prepareNextActiveCycle(char, draft, registry, 0, false)) {
              char.activeTask.pausedReason = undefined;
              char.activeTask.inputsConsumedForCycle = true;
              char.activeTask.progressTicks = 0;
              waitingMirroredCount = Math.max(0, waitingMirroredCount - 1);
              const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
              if (pm) pm.mirroredBlockedReason = undefined;
              spaceDirty = true;
              tasks[c] = char.activeTask;
              charActiveSimple[c] =
                !char.partyPaused &&
                (char.activeTask.kind === 'skill' || char.activeTask.kind === 'craft') &&
                char.activeTask.durationTicks > 0
                  ? 1
                  : 0;
            }
          }
        }
        const slots = char.passiveSlots;
        for (let s = 0; s < slots.length; s++) {
          const slot = slots[s];
          if (
            slot.unlocked &&
            slot.passiveId &&
            !slot.pausedReason &&
            slot.waitingForInputs &&
            slot.actionSnapshot
          ) {
            if (!hasCapacityForSnapshotOutputs(char, draft, slot.actionSnapshot, registry)) {
              slot.pausedReason = 'inventory_full';
              continue;
            }
            if (consumeCombinedInputs(char.inventory, draft.sharedBank.items, slot.actionSnapshot.inputs)) {
              slot.waitingForInputs = false;
              slot.inputsConsumedForCycle = true;
              slot.progressTicks = 0;
              waitingPassiveCount = Math.max(0, waitingPassiveCount - 1);
              spaceDirty = true;
            }
          }
        }
      }
    } else if (inventoryDirty) {
      inventoryDirty = false;
    }

    // Find smallest delta to the next completion event across all characters
    let minDelta = remaining;
    if (!anyCombatChar && !hasAnyPassive) {
      for (let c = 0; c < charCount; c++) {
        if (charActiveSimple[c] === 1) {
          const t = tasks[c];
          const delta = t.durationTicks - t.progressTicks;
          if (delta > 0 && delta < minDelta) minDelta = delta;
        }
      }
    } else {
      for (let c = 0; c < charCount; c++) {
        const char = chars[c];
        const task = tasks[c];
        if (charActiveSimple[c] === 1) {
          const delta = task.durationTicks - task.progressTicks;
          if (delta > 0 && delta < minDelta) minDelta = delta;
        } else if (!char.partyPaused && task.kind !== 'idle' && !task.pausedReason) {
          if (task.kind === 'combat' || task.kind === 'dungeon') {
            const cDelta = getNextCombatEventDelta(
              char,
              registry,
              getEffectiveCombatAutoCastMode(draft, char),
              draft.world.inWorldDay
            );
            if (cDelta > 0 && cDelta < minDelta) minDelta = cDelta;
          } else if (task.durationTicks > 0) {
            const delta = task.durationTicks - task.progressTicks;
            if (delta > 0 && delta < minDelta) minDelta = delta;
          }
        }
        if (hasAnyPassive && charHasActivePassive[c] === 1) {
          const slots = char.passiveSlots;
          for (let s = 0; s < slots.length; s++) {
            const slot = slots[s];
            if (
              slot.unlocked &&
              slot.passiveId &&
              !slot.waitingForInputs &&
              !slot.pausedReason &&
              slot.durationTicks > 0
            ) {
              const delta = slot.durationTicks - slot.progressTicks;
              if (delta > 0 && delta < minDelta) minDelta = delta;
            }
          }
        }
      }
    }

    // Advance progress by minDelta
    const step = minDelta > 1 ? minDelta : 1;
    const prevTickAtStepStart = baseTotalTicks + elapsedTicks;
    const currentTickAtStepEnd = prevTickAtStepStart + step;
    elapsedTicks += step;
    remaining -= step;

    // v1.0.3: Batched/closed-form Out-of-Combat HP Regeneration (1.5% maxHp / sec, min 1 HP/s)
    // Zero-cost when all characters are at full HP; exact parity with 1-tick stepping when healing.
    if (oocRegenActiveCount > 0) {
      const oocRegenIntervals =
        Math.floor(currentTickAtStepEnd / 10) - Math.floor(prevTickAtStepStart / 10);
      if (oocRegenIntervals > 0) {
        for (let c = 0; c < charCount; c++) {
          if (charNeedsOocRegen[c] === 1) {
            const ch = chars[c];
            if (
              ch.hp > 0 &&
              ch.hp < ch.maxHp &&
              !ch.partyPaused &&
              !ch.combatState &&
              tasks[c].kind !== 'combat' &&
              tasks[c].kind !== 'dungeon'
            ) {
              const healPerSec = Math.max(1, Math.round(ch.maxHp * 0.015));
              const nextHp = ch.hp + healPerSec * oocRegenIntervals;
              if (nextHp >= ch.maxHp) {
                ch.hp = ch.maxHp;
                charNeedsOocRegen[c] = 0;
                oocRegenActiveCount--;
              } else {
                ch.hp = nextHp;
              }
            } else {
              charNeedsOocRegen[c] = 0;
              oocRegenActiveCount--;
            }
          }
        }
      }
    }

    if (foodCdActiveCount > 0) {
      for (let c = 0; c < charCount; c++) {
        if (charHasFoodCd[c] === 1) {
          const ch = chars[c];
          if (ch.foodCooldownTicks && ch.foodCooldownTicks > step) {
            ch.foodCooldownTicks -= step;
          } else {
            ch.foodCooldownTicks = 0;
            charHasFoodCd[c] = 0;
            foodCdActiveCount--;
          }
        }
      }
    }

    for (let c = 0; c < charCount; c++) {
      const char = chars[c];
      const task = tasks[c];

      // 1. Active Task step & completion
      if (charActiveSimple[c] === 1) {
        task.progressTicks += step;
        if (task.progressTicks >= task.durationTicks) {
          task.progressTicks = 0;
          task.cyclesCompleted += 1;

          const snap = task.actionSnapshot;
          if (snap) {
            let snapPlan: SnapshotHotPlan | undefined;
            if (useHotPlan) {
              if (activeSnapCache[c] === snap) {
                snapPlan = activePlanCache[c];
              } else {
                snapPlan = buildSnapshotHotPlan(snap, char, draft.account, registry, draft, simEpoch);
                activeSnapCache[c] = snap;
                activePlanCache[c] = snapPlan;
              }
            }
            const res = resolveCycle(
              snap,
              char,
              draft.account,
              draft,
              rng,
              registry,
              events,
              emitCycleEvents,
              task.cyclesCompleted,
              false,
              charHasActiveQuest[c] === 1,
              snapPlan,
              activeQuestTargetSet
            );
            if (res.leveledUp) {
              simEpoch.skillLevelVer += 1;
            }
            if (char.hp > 0 && char.hp < char.maxHp && charNeedsOocRegen[c] === 0 && !char.combatState) {
              charNeedsOocRegen[c] = 1;
              oocRegenActiveCount++;
            }
            if (
              (waitingPassiveCount > 0 || waitingMirroredCount > 0) &&
              (snapPlan ? snapPlan.cachedHasOutputs : (snap.outputs.length > 0 || snap.byproducts.length > 0))
            ) {
              inventoryDirty = true;
            }
            if (autoEquipActive && (res.leveledUp || res.craftedEquipmentOrTool)) {
              autoEquipBestGearOnDraft({
                state: draft,
                character: char,
                registry,
                events,
              });
            }
            if (emitCycleEvents) {
              events.push({
                type: 'ACTIVE_CYCLE_COMPLETED',
                characterId: char.id,
                kind: task.kind,
                targetId: task.targetId,
                cycleNumber: task.cyclesCompleted,
                rollSample: res.rollSample,
                succeeded: res.succeeded,
                xpGained: res.xpGained,
                masteryXpGained: res.masteryXpGained,
              });
            }

            // Check Action Queue progression if active task was spawned by queue head
            const queueHead = anyHasQueue && charHasQueue[c] === 1 ? char.actionQueue[0] : undefined;
            if (queueHead && task.queueEntryId === queueHead.queueId) {
              queueHead.completedCount += 1;
              const stopReason = isQueueStopMet(queueHead, char, draft.sharedBank.items);
              if (stopReason) {
                char.actionQueue.shift();
                events.push({
                  type: 'QUEUE_ADVANCED',
                  characterId: char.id,
                  reason: stopReason,
                  nextTargetId: char.actionQueue[0]?.targetId,
                });
                tryStartNextQueueEntry(char, draft, registry, events);
                const nt = char.activeTask;
                tasks[c] = nt;
                charActiveSimple[c] =
                  !char.partyPaused &&
                  (nt.kind === 'skill' || nt.kind === 'craft') &&
                  !nt.pausedReason &&
                  nt.durationTicks > 0
                    ? 1
                    : 0;
                if (!char.partyPaused && (nt.kind === 'combat' || nt.kind === 'dungeon')) {
                  anyCombatChar = true;
                }
                charHasQueue[c] = char.actionQueue.length > 0 ? 1 : 0;
              } else if (!hasCapacityForSnapshotOutputs(char, draft, snap, registry)) {
                task.pausedReason = 'inventory_full';
                task.inputsConsumedForCycle = false;
                charActiveSimple[c] = 0;
                events.push({
                  type: 'TASK_PAUSED',
                  characterId: char.id,
                  source: 'active',
                  label: task.label ?? snap.actionId,
                  reason: 'inventory_full',
                });
              } else if (
                !prepareNextActiveCycle(char, draft, registry, res.speedPct, res.toolBroken, snapPlan)
              ) {
                char.actionQueue.shift();
                events.push({
                  type: 'QUEUE_ADVANCED',
                  characterId: char.id,
                  reason: 'resource_exhausted',
                  nextTargetId: char.actionQueue[0]?.targetId,
                });
                tryStartNextQueueEntry(char, draft, registry, events);
                const nt = char.activeTask;
                tasks[c] = nt;
                charActiveSimple[c] =
                  !char.partyPaused &&
                  (nt.kind === 'skill' || nt.kind === 'craft') &&
                  !nt.pausedReason &&
                  nt.durationTicks > 0
                    ? 1
                    : 0;
                if (!char.partyPaused && (nt.kind === 'combat' || nt.kind === 'dungeon')) {
                  anyCombatChar = true;
                }
                charHasQueue[c] = char.actionQueue.length > 0 ? 1 : 0;
              }
            } else {
              // Auto-repeat standalone active task — pause cleanly if both Carried & Bank are full
              const outCount = snap.outputs.length + snap.byproducts.length;
              if (
                outCount > 0 &&
                char.inventory.length + outCount > charMaxInvSlots[c] &&
                !hasCapacityForSnapshotOutputs(char, draft, snap, registry)
              ) {
                task.pausedReason = 'inventory_full';
                task.inputsConsumedForCycle = false;
                charActiveSimple[c] = 0;
                if (task.mirroredFromPartyId) {
                  const pm = draft.account.partyState?.members.find((m) => m.characterId === char.id);
                  if (pm) pm.mirroredBlockedReason = 'inventory_full';
                }
                events.push({
                  type: 'TASK_PAUSED',
                  characterId: char.id,
                  source: 'active',
                  label: task.label ?? snap.actionId,
                  reason: 'inventory_full',
                });
              } else {
                const canFastRepeat =
                  snapPlan !== undefined &&
                  !res.toolBroken &&
                  snapPlan.cachedLastSpeedPct === res.speedPct &&
                  (snapPlan.canFastRepeatStatic ||
                    (!snap.recipeId &&
                      snap.inputs.length === 0 &&
                      snapPlan.latestActionDef !== undefined &&
                      snapPlan.latestActionDef.toolReq !== undefined &&
                      char.toolBelt[snapPlan.latestActionDef.toolReq.toolType] === snapPlan.cachedToolInst &&
                      snapPlan.cachedToolTier >= snapPlan.latestActionDef.toolReq.minTier));
                if (!canFastRepeat) {
                  if (
                    !prepareNextActiveCycle(
                      char,
                      draft,
                      registry,
                      res.speedPct,
                      res.toolBroken,
                      snapPlan
                    )
                  ) {
                    if (task.mirroredFromPartyId) {
                      const blockedReason: 'missing_inputs' | 'missing_tool' = res.toolBroken
                        ? 'missing_tool'
                        : 'missing_inputs';
                      task.pausedReason = blockedReason;
                      task.inputsConsumedForCycle = false;
                      charActiveSimple[c] = 0;
                      if (blockedReason === 'missing_inputs') {
                        waitingMirroredCount++;
                      }
                      const pm = draft.account.partyState?.members.find(
                        (m) => m.characterId === char.id
                      );
                      if (pm) pm.mirroredBlockedReason = blockedReason;
                      if (emitCycleEvents) {
                        events.push({
                          type: 'TASK_PAUSED',
                          characterId: char.id,
                          source: 'active',
                          label: task.label ?? snap.actionId,
                          reason: blockedReason,
                        });
                      }
                    } else {
                      char.activeTask = {
                        kind: 'idle',
                        progressTicks: 0,
                        durationTicks: 0,
                        cyclesCompleted: 0,
                      };
                      tasks[c] = char.activeTask;
                      charActiveSimple[c] = 0;
                    }
                  } else if (snapPlan && char.activeTask.actionSnapshot === snap) {
                    snapPlan.cachedLastSpeedPct = res.speedPct;
                  }
                }
              }
            }
          } else {
            // Raw M1 deterministic tick fixture mode
            const rollValue = nextFloatInPlace(rng);
            if (emitCycleEvents) {
              events.push({
                type: 'ACTIVE_CYCLE_COMPLETED',
                characterId: char.id,
                kind: task.kind,
                targetId: task.targetId,
                cycleNumber: task.cyclesCompleted,
                rollSample: Math.round(rollValue * 1_000_000) / 1_000_000,
              });
            }
          }
        }
      } else if (
        anyCombatChar &&
        !char.partyPaused &&
        (task.kind === 'combat' || task.kind === 'dungeon') &&
        char.combatState
      ) {
        const prevKills = char.combatState.kills;
        advanceCombatInPlace({
          state: draft,
          character: char,
          step,
          rng,
          isOffline,
          registry,
          events,
          currentTick: currentTickAtStepEnd,
          emitDetailed: emitCycleEvents,
        });
        if (char.combatState && char.combatState.kills > prevKills) {
          inventoryDirty = true;
        }
        if (char.foodCooldownTicks && char.foodCooldownTicks > 0 && charHasFoodCd[c] === 0) {
          charHasFoodCd[c] = 1;
          foodCdActiveCount++;
        }
        if (!char.combatState) {
          const nt = char.activeTask;
          tasks[c] = nt;
          charActiveSimple[c] =
            !char.partyPaused &&
            (nt.kind === 'skill' || nt.kind === 'craft') &&
            !nt.pausedReason &&
            nt.durationTicks > 0
              ? 1
              : 0;
          if (
            char.hp > 0 &&
            char.hp < char.maxHp &&
            !char.partyPaused &&
            nt.kind !== 'combat' &&
            nt.kind !== 'dungeon' &&
            charNeedsOocRegen[c] === 0
          ) {
            charNeedsOocRegen[c] = 1;
            oocRegenActiveCount++;
          }
        }
      }

      // 2. Passive Slots (continue running even when partyPaused)
      if (hasAnyPassive && charHasActivePassive[c] === 1) {
        const passiveSlots = char.passiveSlots;
        for (let s = 0; s < passiveSlots.length; s++) {
          const slot = passiveSlots[s];
          if (
            !slot.unlocked ||
            !slot.passiveId ||
            slot.waitingForInputs ||
            slot.pausedReason ||
            slot.durationTicks <= 0
          ) {
            continue;
          }
          slot.progressTicks += step;
          if (slot.progressTicks >= slot.durationTicks) {
            slot.progressTicks = 0;
            slot.cyclesCompleted += 1;

            if (slot.actionSnapshot) {
              const snap = slot.actionSnapshot;
              let pPlan: SnapshotHotPlan | undefined;
              if (useHotPlan) {
                if (passiveSnapCache[c][s] === snap) {
                  pPlan = passivePlanCache[c][s];
                } else {
                  pPlan = buildSnapshotHotPlan(snap, char, draft.account, registry, draft, simEpoch);
                  passiveSnapCache[c][s] = snap;
                  passivePlanCache[c][s] = pPlan;
                }
              }
              const res = resolveCycle(
                snap,
                char,
                draft.account,
                draft,
                rng,
                registry,
                events,
                emitCycleEvents,
                slot.cyclesCompleted,
                true,
                charHasActiveQuest[c] === 1,
                pPlan,
                activeQuestTargetSet
              );
              if (res.leveledUp) {
                simEpoch.skillLevelVer += 1;
              }
              if (
                (waitingPassiveCount > 0 || waitingMirroredCount > 0) &&
                (pPlan ? pPlan.cachedHasOutputs : (snap.outputs.length > 0 || snap.byproducts.length > 0))
              ) {
                inventoryDirty = true;
              }
              if (autoEquipActive && (res.leveledUp || res.craftedEquipmentOrTool)) {
                autoEquipBestGearOnDraft({
                  state: draft,
                  character: char,
                  registry,
                  events,
                });
              }
              if (emitCycleEvents) {
                events.push({
                  type: 'PASSIVE_CYCLE_COMPLETED',
                  characterId: char.id,
                  slotIndex: slot.slotIndex,
                  passiveId: slot.passiveId,
                  cycleNumber: slot.cyclesCompleted,
                  succeeded: res.succeeded,
                  xpGained: res.xpGained,
                });
              }

              if (res.toolBroken) {
                const latestAct = registry.actions.get(snap.actionId);
                if (latestAct && !canStartAction(latestAct, char, draft.account, registry)) {
                  slot.passiveId = null;
                  slot.durationTicks = 0;
                  slot.waitingForInputs = false;
                  slot.pausedReason = undefined;
                  slot.actionSnapshot = undefined;
                  continue;
                }
                const eqTool = snap.toolType
                  ? findEquippedTool(char, snap.toolType, registry)
                  : null;
                snap.toolTierSnapshot = eqTool
                  ? eqTool.toolDef.tier * (eqTool.isBroken ? 0.01 : 1)
                  : 0;
              }

              const passiveOutCount = snap.outputs.length + snap.byproducts.length;
              if (
                passiveOutCount > 0 &&
                char.inventory.length + passiveOutCount > charMaxInvSlots[c] &&
                !hasCapacityForSnapshotOutputs(char, draft, snap, registry)
              ) {
                slot.pausedReason = 'inventory_full';
                slot.inputsConsumedForCycle = false;
                const pDef = registry.passives.get(slot.passiveId);
                events.push({
                  type: 'TASK_PAUSED',
                  characterId: char.id,
                  source: 'passive',
                  slotIndex: slot.slotIndex,
                  label: pDef ? registry.strings.t(pDef.nameKey) : slot.passiveId,
                  reason: 'inventory_full',
                });
                continue;
              }

              if (
                snap.inputs.length > 0 &&
                !consumeCombinedInputs(char.inventory, draft.sharedBank.items, snap.inputs)
              ) {
                slot.waitingForInputs = true;
                slot.inputsConsumedForCycle = false;
                waitingPassiveCount++;
              }
            } else {
              nextFloatInPlace(rng);
              if (emitCycleEvents) {
                events.push({
                  type: 'PASSIVE_CYCLE_COMPLETED',
                  characterId: char.id,
                  slotIndex: slot.slotIndex,
                  passiveId: slot.passiveId,
                  cycleNumber: slot.cyclesCompleted,
                });
              }
            }
          }
        }
      }
    }

    if (
      canTryOfflineCombatBatch &&
      !offlineBatchApplied &&
      elapsedTicks >= OFFLINE_COMBAT_EPOCH_TICKS
    ) {
      offlineBatchApplied = true;
      const batchChar = draft.characters[charIds[0]];
      const cs = batchChar?.combatState;
      const killsInEpoch = cs ? cs.kills - initialSampleKills : 0;
      const extraEpochs = Math.floor(remaining / OFFLINE_COMBAT_EPOCH_TICKS);
      const allPassivesInactive =
        batchChar?.passiveSlots.every(
          (s) => !s.unlocked || !s.passiveId || Boolean(s.pausedReason) || s.waitingForInputs
        ) ?? false;
      if (
        batchChar &&
        cs &&
        allPassivesInactive &&
        batchChar.activeTask.kind === 'combat' &&
        !cs.dungeonRun &&
        killsInEpoch > 0 &&
        extraEpochs > 0
      ) {
        const skippedTicks = extraEpochs * OFFLINE_COMBAT_EPOCH_TICKS;
        applyBatchedOfflineCombatEpochs({
          state: draft,
          character: batchChar,
          killsInEpoch,
          extraEpochs,
          rng,
          registry,
          events,
          currentTick: baseTotalTicks + elapsedTicks + skippedTicks,
        });
        elapsedTicks += skippedTicks;
        remaining -= skippedTicks;
        inventoryDirty = true;
      }
    }
  }

  draft.totalTicks += ticks;
  draft.rngState = rng;

  // Next-tick single Auto-Follow retry for temporary zone-transition locks (O(1) skip when none pending)
  if (
    ticks > 0 &&
    draft.account.partyState?.active &&
    draft.account.partyState.members.some(
      (m) => m.pendingAutoFollowRetry || (m.zoneTransitionLockTicks ?? 0) > 0
    )
  ) {
    tickPartyAutoFollowRetriesOnDraft(draft, registry, events);
  }

  // Record played ticks once per advanceState call (O(1) overhead)
  ensureAccountStats(draft.account).totalTicksPlayed += ticks;
  const activeForStats = draft.characters[draft.activeCharacterId];
  if (activeForStats) {
    ensureCharacterStats(activeForStats).ticksPlayed += ticks;
  }

  // Sync earned passive slot & activity unlocks deterministically after progression
  // and tick down active consumable buffs & per-group cooldowns in O(1) per character
  for (const ch of Object.values(draft.characters)) {
    if (ch.activeConsumables && ch.activeConsumables.length > 0) {
      for (let i = ch.activeConsumables.length - 1; i >= 0; i--) {
        ch.activeConsumables[i].remainingTicks -= ticks;
        if (ch.activeConsumables[i].remainingTicks <= 0) {
          ch.activeConsumables.splice(i, 1);
        }
      }
    }
    if (ch.consumableCooldowns) {
      for (const group of Object.keys(ch.consumableCooldowns)) {
        const nextCd = ch.consumableCooldowns[group] - ticks;
        if (nextCd <= 0) {
          delete ch.consumableCooldowns[group];
        } else {
          ch.consumableCooldowns[group] = nextCd;
        }
      }
    }
    syncEarnedPassiveUnlocksInPlace(ch, draft.world, registry, events, draft.account);
  }

  const nextDay = 1 + Math.floor(draft.totalTicks / TICKS_PER_IN_WORLD_DAY);
  if (nextDay > draft.world.inWorldDay) {
    draft.world.inWorldDay = nextDay;
    for (const ch of Object.values(draft.characters)) {
      resetDailyQuestsOnDraft({ state: draft, character: ch, inWorldDay: nextDay, registry });
    }
    events.push({
      type: 'DAY_ADVANCED',
      inWorldDay: nextDay,
    });
    syncCalendarEventsOnDraft({ state: draft, registry, events });
  }

  events.push({
    type: 'TICK_BATCH_APPLIED',
    ticks,
    totalTicks: draft.totalTicks,
  });

  return { state: draft, events };
}

/**
 * Pure intent dispatcher: UI dispatches intents rather than mutating SaveState.
 */
export function dispatchIntent(
  state: SaveState,
  intent: GameIntent,
  registry: ContentRegistry = contentRegistry
): SimStepResult {
  const activeChar = state.characters[state.activeCharacterId];
  if (
    !activeChar &&
    intent.type !== 'UPDATE_SETTINGS' &&
    intent.type !== 'COMPLETE_FIRST_RUN_CREATION' &&
    intent.type !== 'CREATE_CHARACTER'
  ) {
    return { state, events: [] };
  }

  const draft: SaveState = structuredClone(state);
  const char = draft.characters[draft.activeCharacterId];
  const events: SimEvent[] = [];

  switch (intent.type) {
    case 'START_ACTIVE_TASK': {
      const actionDef = intent.targetId ? registry.actions.get(intent.targetId) : undefined;
      const ignoreReqs = Boolean(draft.settings.devCheats?.ignoreRequirements);
      const instantActs = Boolean(draft.settings.devCheats?.instantActions);
      const isNonCombatStart = intent.kind !== 'combat' && intent.kind !== 'dungeon';
      if (actionDef) {
        if (!ignoreReqs && !canStartAction(actionDef, char, draft.account, registry)) {
          return { state, events: [] };
        }
        const bonuses = computeSkillBonuses(
          char,
          draft.account,
          {
            skillId: actionDef.skillId,
            masteryId: actionDef.masteryId,
            toolType: actionDef.toolReq?.toolType,
          },
          registry
        );
        const computedDuration = computeEffectiveDurationTicks(
          actionDef.durationTicks,
          bonuses.speedPct
        );
        const effectiveDuration = instantActs ? 10 : computedDuration;
        const equippedTool = actionDef.toolReq
          ? findEquippedTool(char, actionDef.toolReq.toolType, registry)
          : null;
        const effectiveToolTier = equippedTool
          ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
          : 0;
        const snapshot = createActionSnapshot(
          actionDef,
          effectiveDuration,
          effectiveToolTier,
          registry
        );
        if (!ignoreReqs && !consumeCombinedInputs(char.inventory, draft.sharedBank.items, snapshot.inputs)) {
          return { state, events: [] };
        }
        if (isNonCombatStart) {
          if (char.activeTask.kind === 'combat' || char.activeTask.kind === 'dungeon') {
            fleeCombatOnDraft({ state: draft, character: char, events });
          }
          char.combatState = undefined;
        }
        char.activeTask = {
          kind: intent.kind,
          targetId: actionDef.id,
          label: intent.label ?? registry.strings.t(actionDef.nameKey),
          progressTicks: 0,
          durationTicks: effectiveDuration,
          cyclesCompleted: 0,
          inputsConsumedForCycle: true,
          snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
          actionSnapshot: snapshot,
        };
        if (isNonCombatStart) {
          mirrorLeaderActionToFollowersOnDraft({
            state: draft,
            leaderId: char.id,
            actionDef,
            ignoreReqs,
            instantActs,
            registry,
          });
        }
      } else {
        if (isNonCombatStart) {
          if (char.activeTask.kind === 'combat' || char.activeTask.kind === 'dungeon') {
            fleeCombatOnDraft({ state: draft, character: char, events });
          }
          char.combatState = undefined;
        }
        const duration = instantActs
          ? 10
          : Math.max(10, Math.round((intent.durationTicks ?? 30) / 10) * 10);
        const nextTask: ActiveTaskState = {
          kind: intent.kind,
          targetId: intent.targetId,
          label: intent.label,
          progressTicks: 0,
          durationTicks: duration,
          cyclesCompleted: 0,
        };
        char.activeTask = nextTask;
      }
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_CRAFTING_RECIPE': {
      const recipeDef = registry.recipes.get(intent.recipeId);
      if (!recipeDef) return { state, events: [] };
      const ignoreReqs = Boolean(draft.settings.devCheats?.ignoreRequirements);
      const instantActs = Boolean(draft.settings.devCheats?.instantActions);
      let avgInputTierRank = 1;
      let minInputTierRank: number | undefined;
      let maxInputTierRank: number | undefined;
      const targetTier = intent.targetTier;
      const scaledInputs = scaleRecipeInputsForTargetTier(recipeDef, targetTier);
      if (!ignoreReqs) {
        const blocking = getRecipeBlockingStatus(
          recipeDef,
          char,
          draft.account,
          registry,
          draft.sharedBank.items,
          draft.sharedBank.maxSlots,
          targetTier
        );
        if (!blocking.canCraft) {
          if (blocking.inventoryFull) {
            events.push({
              type: 'INVENTORY_FULL_BLOCKED',
              action: 'START_CRAFTING_RECIPE',
              reason:
                blocking.blockingReason ??
                `Inventory Full (${char.inventory.length}/${getCharacterMaxInventorySlots(char)})`,
            });
          }
          return { state, events };
        }

        const consumed = consumeCombinedInputsWithMeta(
          char.inventory,
          draft.sharedBank.items,
          scaledInputs,
          registry,
          true
        );
        if (!consumed.ok) return { state, events: [] };
        if (!consumeRecipeCurrencyCosts(recipeDef, draft.account)) {
          return { state, events: [] };
        }
        avgInputTierRank = consumed.avgInputTierRank;
        minInputTierRank = consumed.minInputTierRank;
        maxInputTierRank = consumed.maxInputTierRank;
      }

      const snapshot = createRecipeSnapshot({
        recipe: recipeDef,
        character: char,
        account: draft.account,
        avgInputTierRank,
        minInputTierRank,
        maxInputTierRank,
        targetTier,
        registry,
      });
      if (instantActs) {
        snapshot.durationTicks = 10;
      }

      if (char.activeTask.kind === 'combat' || char.activeTask.kind === 'dungeon') {
        fleeCombatOnDraft({ state: draft, character: char, events });
      }
      char.combatState = undefined;

      char.activeTask = {
        kind: 'craft',
        targetId: recipeDef.id,
        label: registry.strings.t(recipeDef.nameKey),
        progressTicks: 0,
        durationTicks: snapshot.durationTicks,
        cyclesCompleted: 0,
        inputsConsumedForCycle: true,
        snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
        actionSnapshot: snapshot,
        ...(targetTier ? { targetTier } : {}),
      };
      mirrorLeaderRecipeToFollowersOnDraft({
        state: draft,
        leaderId: char.id,
        recipeDef,
        ignoreReqs,
        instantActs,
        registry,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'STOP_ACTIVE_TASK': {
      if (char.activeTask.kind === 'combat' || char.activeTask.kind === 'dungeon') {
        fleeCombatOnDraft({ state: draft, character: char, events });
      } else {
        char.combatState = undefined;
      }
      char.activeTask = {
        kind: 'idle',
        progressTicks: 0,
        durationTicks: 0,
        cyclesCompleted: 0,
      };
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ASSIGN_PASSIVE_SLOT': {
      const slotIdx = char.passiveSlots.findIndex((s) => s.slotIndex === intent.slotIndex);
      if (slotIdx < 0) return { state, events: [] };

      // Enforce slot unlock gate (allow clearing null only on unlocked slots too, reject locked slot with zero mutation)
      if (!isPassiveSlotUnlocked(intent.slotIndex, char)) {
        return { state, events: [] };
      }

      if (!intent.passiveId) {
        char.passiveSlots[slotIdx] = {
          slotIndex: intent.slotIndex,
          unlocked: true,
          passiveId: null,
          progressTicks: 0,
          durationTicks: 0,
          cyclesCompleted: 0,
        };
        events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
        return { state: draft, events };
      }

      const passiveDef = registry.passives.get(intent.passiveId);
      const actionDef = passiveDef ? registry.actions.get(passiveDef.actionId) : undefined;

      if (passiveDef) {
        if (
          !isPassiveActivityUnlocked(passiveDef, char, draft.world, draft.account) &&
          !draft.settings.devCheats?.ignoreRequirements
        ) {
          return { state, events: [] };
        }
      }

      if (passiveDef && actionDef) {
        const ignoreReqs = Boolean(draft.settings.devCheats?.ignoreRequirements);
        if (!ignoreReqs && actionDef.toolReq && actionDef.toolReq.minTier >= 2) {
          const equippedTool = findEquippedTool(char, actionDef.toolReq.toolType, registry);
          if (!equippedTool || equippedTool.toolDef.tier < actionDef.toolReq.minTier) {
            return { state, events: [] };
          }
        }
        const started = startPassiveFromDef(
          passiveDef,
          actionDef,
          intent.slotIndex,
          char,
          draft.account,
          registry,
          draft.sharedBank.items
        );
        char.passiveSlots[slotIdx] = {
          ...started,
          unlocked: true,
        };
      } else {
        const slotDuration = Math.max(10, Math.round((intent.durationTicks ?? 60) / 10) * 10);
        char.passiveSlots[slotIdx] = {
          slotIndex: intent.slotIndex,
          unlocked: true,
          passiveId: intent.passiveId,
          progressTicks: 0,
          durationTicks: slotDuration,
          cyclesCompleted: 0,
        };
      }
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNLOCK_PASSIVE_SLOT': {
      const nextLocked = getNextLockedPassiveSlotRule(char);
      const targetIndex =
        intent.slotIndex !== undefined ? intent.slotIndex : nextLocked?.rule.slotIndex;
      if (targetIndex === undefined) return { state, events: [] };
      const rule = getPassiveSlotRule(targetIndex);
      if (!rule) return { state, events: [] };
      if (isPassiveSlotUnlocked(targetIndex, char, draft.account)) return { state, events: [] };

      const earnedFree =
        isPassiveSlotEarnedByProgression(targetIndex, char) ||
        Boolean(draft.settings.devCheats?.ignoreRequirements);
      if (!earnedFree) {
        return { state, events: [] };
      }

      const slotObj = char.passiveSlots.find((s) => s.slotIndex === targetIndex);
      if (slotObj) {
        slotObj.unlocked = true;
      }
      char.unlockedPassiveSlotCount = char.passiveSlots.filter((s) => s.unlocked).length;
      events.push({
        type: 'PASSIVE_SLOT_UNLOCKED',
        characterId: char.id,
        slotIndex: targetIndex,
        viaGold: false,
        goldSpent: 0,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNLOCK_PASSIVE_ACTIVITY': {
      const passiveDef = registry.passives.get(intent.passiveId);
      if (!passiveDef) return { state, events: [] };
      if (!Array.isArray(char.unlockedPassiveIds)) {
        char.unlockedPassiveIds = [];
      }
      if (char.unlockedPassiveIds.includes(passiveDef.id)) {
        return { state, events: [] };
      }

      const earnedFree =
        isPassiveActivityEarnedByProgression(passiveDef, char, draft.world, draft.account) ||
        Boolean(draft.settings.devCheats?.ignoreRequirements);
      if (!earnedFree) {
        return { state, events: [] };
      }

      char.unlockedPassiveIds.push(passiveDef.id);
      events.push({
        type: 'PASSIVE_ACTIVITY_UNLOCKED',
        characterId: char.id,
        passiveId: passiveDef.id,
        viaGold: false,
        goldSpent: 0,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ENQUEUE_ACTION': {
      if (!draft.account.unlockedAutomationIds.includes('action_queue')) {
        return { state, events: [] };
      }
      const ignoreReqs = Boolean(draft.settings.devCheats?.ignoreRequirements);
      const entryKind = intent.kind ?? 'skill';
      if (entryKind === 'craft') {
        const recipeDef = registry.recipes.get(intent.targetId);
        if (!recipeDef) return { state, events: [] };
        if (!ignoreReqs && recipeDef.toolReq && recipeDef.toolReq.minTier >= 2) {
          const equippedTool = findEquippedTool(char, recipeDef.toolReq.toolType, registry);
          if (!equippedTool || equippedTool.toolDef.tier < recipeDef.toolReq.minTier) {
            return { state, events: [] };
          }
        }
      } else {
        const actionDef = registry.actions.get(intent.targetId);
        if (!actionDef) return { state, events: [] };
        if (!ignoreReqs && actionDef.toolReq && actionDef.toolReq.minTier >= 2) {
          const equippedTool = findEquippedTool(char, actionDef.toolReq.toolType, registry);
          if (!equippedTool || equippedTool.toolDef.tier < actionDef.toolReq.minTier) {
            return { state, events: [] };
          }
        }
      }

      const queueId = `q_${draft.totalTicks}_${char.actionQueue.length + 1}`;
      char.actionQueue.push({
        queueId,
        kind: entryKind,
        targetId: intent.targetId,
        stopCondition: intent.stopCondition,
        completedCount: 0,
      });

      if (char.activeTask.kind === 'idle') {
        tryStartNextQueueEntry(char, draft, registry, events);
      }
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REMOVE_QUEUE_ENTRY': {
      char.actionQueue = char.actionQueue.filter((e) => e.queueId !== intent.queueId);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLEAR_ACTION_QUEUE': {
      char.actionQueue = [];
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNLOCK_AUTOMATION': {
      if (draft.account.unlockedAutomationIds.includes(intent.automationId)) {
        return { state, events: [] };
      }
      const cost = Math.max(0, intent.goldCost ?? 0);
      if (char.carriedGold < cost) {
        return { state, events: [] };
      }
      char.carriedGold -= cost;
      draft.account.unlockedAutomationIds.push(intent.automationId);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'BUILD_OR_UPGRADE_STATION': {
      const ok = buildOrUpgradeStationOnDraft({
        stationId: intent.stationId,
        character: char,
        account: draft.account,
        bankItems: draft.sharedBank.items,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'EQUIP_TOOL': {
      const ok = equipToolOnDraft({
        instanceId: intent.instanceId,
        character: char,
        account: draft.account,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REPAIR_TOOL': {
      const rng: RngStateTuple = [
        draft.rngState[0],
        draft.rngState[1],
        draft.rngState[2],
        draft.rngState[3],
      ];
      const goldBeforeRepair = char.carriedGold + draft.account.currencies.gold;
      const ok = repairToolOnDraft({
        toolType: intent.toolType,
        mode: intent.mode ?? 'workshop',
        character: char,
        bankItems: draft.sharedBank.items,
        rng,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      const goldAfterRepair = char.carriedGold + draft.account.currencies.gold;
      if (goldBeforeRepair > goldAfterRepair) {
        recordRepairWearGoldInPlace(draft.account, draft.totalTicks, goldBeforeRepair - goldAfterRepair);
      }
      draft.rngState = rng;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SALVAGE_ITEM': {
      const ok = salvageItemOnDraft({
        instanceId: intent.instanceId,
        quantity: intent.quantity ?? 1,
        character: char,
        account: draft.account,
        state: draft,
        registry,
        events,
      });
      if (!ok) return { state, events };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'EQUIP_ITEM': {
      const ok = equipItemOnDraft({
        instanceId: intent.instanceId,
        character: char,
        account: draft.account,
        targetDomain: intent.targetDomain,
        targetSlotOverride: intent.targetSlotOverride,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNEQUIP_SLOT': {
      const ok = unequipSlotOnDraft({
        slot: intent.slot,
        isToolSlot: !!intent.isToolSlot,
        targetDomain: intent.targetDomain,
        character: char,
        account: draft.account,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REPAIR_EQUIPPED_ITEM': {
      const rng: RngStateTuple = [
        draft.rngState[0],
        draft.rngState[1],
        draft.rngState[2],
        draft.rngState[3],
      ];
      const ok = repairEquippedItemOnDraft({
        slot: intent.slot,
        mode: intent.mode ?? 'workshop',
        character: char,
        bankItems: draft.sharedBank.items,
        rng,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      draft.rngState = rng;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SALVAGE_EQUIPPED_ITEM': {
      const ok = salvageEquippedItemOnDraft({
        slot: intent.slot,
        character: char,
        account: draft.account,
        state: draft,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'MERGE_INVENTORY_STACKS': {
      mergeStacksOnList(char.inventory, registry, draft.account, 'inv');
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'MERGE_BANK_STACKS': {
      compactStacksInPlace(draft.sharedBank.items, registry, draft.account, 'bank');
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TOGGLE_ITEM_LOCK': {
      const ok = toggleItemLockOnDraft({
        state: draft,
        character: char,
        source: intent.source,
        instanceId: intent.instanceId,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DISCARD_ITEM': {
      const ok = discardItemOnDraft({
        state: draft,
        character: char,
        source: intent.source,
        instanceId: intent.instanceId,
        quantity: intent.quantity,
        events,
      });
      if (!ok) return { state, events };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLAIM_OVERFLOW_ITEM': {
      const ok = claimOverflowItemOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        destination: intent.destination,
        quantity: intent.quantity,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLAIM_ALL_OVERFLOW': {
      const claimed = claimAllOverflowOnDraft({
        state: draft,
        character: char,
        registry,
      });
      if (claimed === 0) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DISMISS_OVERFLOW_MODAL': {
      draft.account.needsOverflowResolutionModal = false;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SPLIT_ITEM_STACK': {
      const targetList = intent.target === 'bank' ? draft.sharedBank.items : char.inventory;
      const maxSlots =
        intent.target === 'bank'
          ? draft.sharedBank.maxSlots
          : getCharacterMaxInventorySlots(char);
      const ok = splitItemStackOnList({
        items: targetList,
        instanceId: intent.instanceId,
        splitQty: intent.splitQty,
        maxSlots,
        account: draft.account,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SORT_INVENTORY': {
      sortItemList(char.inventory, intent.mode, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CONSUME_ITEM': {
      const targetInst = char.inventory.find((i) => i.instanceId === intent.instanceId);
      const targetDef = targetInst ? registry.items.get(targetInst.itemId) : undefined;
      const ok = consumeFoodOnDraft({
        instanceId: intent.instanceId,
        character: char,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      if (targetDef && targetDef.baseValue > 0) {
        recordConsumableBurnGoldInPlace(draft.account, draft.totalTicks, targetDef.baseValue);
      }
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEPOSIT_TO_BANK': {
      const ok = depositToBankOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        quantity: intent.quantity,
        registry,
        events,
      });
      if (!ok) return { state, events };
      reconcileQuestInventoryAndBankOnDraft({
        state: draft,
        character: char,
        registry,
        events,
        emitDetailed: true,
      });
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEPOSIT_ALL_MATERIALS': {
      const MATERIAL_KINDS = new Set(['raw', 'refined', 'component', 'gem', 'currency']);
      const candidates = char.inventory
        .filter((inst) => {
          if (inst.locked) return false;
          const def = registry.items.get(inst.itemId);
          if (!def) return false;
          return MATERIAL_KINDS.has(def.kind);
        })
        .map((inst) => inst.instanceId);
      let movedAny = false;
      for (const instanceId of candidates) {
        const ok = depositToBankOnDraft({
          state: draft,
          character: char,
          instanceId,
          registry,
          events,
        });
        if (ok) movedAny = true;
      }
      if (!movedAny) return { state, events: [] };
      compactStacksInPlace(char.inventory, registry, draft.account, 'inv');
      compactStacksInPlace(draft.sharedBank.items, registry, draft.account, 'bank');
      reconcileQuestInventoryAndBankOnDraft({
        state: draft,
        character: char,
        registry,
        events,
        emitDetailed: true,
      });
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'WITHDRAW_FROM_BANK': {
      const ok = withdrawFromBankOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        quantity: intent.quantity,
        registry,
        events,
      });
      if (!ok) return { state, events };
      reconcileQuestInventoryAndBankOnDraft({
        state: draft,
        character: char,
        registry,
        events,
        emitDetailed: true,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SORT_BANK': {
      sortItemList(draft.sharedBank.items, intent.mode, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'EXPAND_BANK_SLOTS': {
      const ok = expandBankSlotsOnDraft({
        state: draft,
        character: char,
        packSize: intent.packSize ?? 10,
        events,
      });
      if (!ok) return { state, events: [] };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'EXPAND_CARRIED_INVENTORY': {
      const ok = expandCarriedInventoryOnDraft({
        state: draft,
        character: char,
        packSize: intent.packSize ?? 10,
        events,
      });
      if (!ok) return { state, events: [] };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEPOSIT_GOLD': {
      const ok = moveGoldBankOnDraft({
        state: draft,
        character: char,
        direction: 'deposit',
        amount: intent.amount,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'WITHDRAW_GOLD': {
      const ok = moveGoldBankOnDraft({
        state: draft,
        character: char,
        direction: 'withdraw',
        amount: intent.amount,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SHOP_BUY': {
      const ok = shopBuyOnDraft({
        state: draft,
        character: char,
        shopId: intent.shopId,
        itemId: intent.itemId,
        tier: intent.tier,
        quantity: intent.quantity,
        registry,
        events,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SHOP_SELL': {
      const goldBeforeSell = char.carriedGold + draft.account.currencies.gold;
      const ok = shopSellOnDraft({
        state: draft,
        character: char,
        shopId: intent.shopId,
        instanceId: intent.instanceId,
        quantity: intent.quantity,
        fromBank: !!intent.fromBank,
        source: intent.source,
        sendProceedsToBank: intent.sendProceedsToBank,
        registry,
        events,
      });
      if (!ok) return { state, events };
      const gained = char.carriedGold + draft.account.currencies.gold - goldBeforeSell;
      if (gained > 0) {
        // Track net proceeds as gross earned and 5% standard vendor brokerage fee
        const grossEst = Math.round(gained / 0.95);
        recordGrossGoldEarnedInPlace(draft.account, draft.totalTicks, grossEst);
        recordVendorTaxInPlace(draft.account, draft.totalTicks, Math.max(0, grossEst - gained));
      }
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SHOP_SELL_BULK': {
      const goldBeforeBulk = char.carriedGold + draft.account.currencies.gold;
      const ok = shopSellBulkOnDraft({
        state: draft,
        character: char,
        shopId: intent.shopId,
        source: intent.source,
        filter: intent.filter,
        sendProceedsToBank: !!intent.sendProceedsToBank,
        registry,
        events,
      });
      if (!ok) return { state, events };
      const gainedBulk = char.carriedGold + draft.account.currencies.gold - goldBeforeBulk;
      if (gainedBulk > 0) {
        const grossEst = Math.round(gainedBulk / 0.95);
        recordGrossGoldEarnedInPlace(draft.account, draft.totalTicks, grossEst);
        recordVendorTaxInPlace(draft.account, draft.totalTicks, Math.max(0, grossEst - gainedBulk));
      }
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'BULK_SALVAGE': {
      const ok = bulkSalvageOnDraft({
        state: draft,
        character: char,
        source: intent.source,
        filter: intent.filter,
        registry,
        events,
      });
      if (!ok) return { state, events };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'AUTO_EQUIP_BEST_GEAR': {
      autoEquipBestGearOnDraft({
        state: draft,
        character: char,
        registry,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNLOCK_AUTO_EQUIP_AUTOMATION': {
      const ok = unlockAutoEquipAutomationOnDraft({
        state: draft,
        character: char,
      });
      if (!ok) return { state, events };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'COMPLETE_FIRST_RUN_CREATION': {
      const ok = completeFirstRunCreationOnDraft({
        state: draft,
        name: intent.name,
        raceId: intent.raceId,
        classId: intent.classId,
        racialChoice: intent.racialChoice,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CREATE_CHARACTER': {
      const ok = createCharacterOnDraft({
        state: draft,
        name: intent.name,
        raceId: intent.raceId,
        classId: intent.classId,
        racialChoice: intent.racialChoice,
        registry,
        grantStarterKit: intent.grantStarterKit,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SWITCH_CHARACTER': {
      const ok = switchCharacterOnDraft({
        state: draft,
        characterId: intent.characterId,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DELETE_CHARACTER': {
      const ok = deleteCharacterOnDraft({
        state: draft,
        characterId: intent.characterId,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_COMBAT': {
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      const followRes = resolveAutoFollowFollowersOnDraft({
        state: draft,
        leaderId: char.id,
        activityKind: 'hunting',
        registry,
      });
      const followerIds = followRes.eligibleFollowerIds;
      const ok =
        followerIds.length > 0
          ? startPartyCombatOnDraft({
              state: draft,
              leader: char,
              memberIds: followerIds,
              regionId: intent.regionId,
              enemyId: intent.enemyId,
              registry,
              events,
            })
          : startCombatOnDraft({
              state: draft,
              character: char,
              regionId: intent.regionId,
              enemyId: intent.enemyId,
              registry,
              events,
            });
      if (!ok) return { state, events: [] };
      syncPartyMemberStatesInPlace(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_DUNGEON': {
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      const dungDef = registry.dungeons.get(intent.dungeonId);
      const followRes = resolveAutoFollowFollowersOnDraft({
        state: draft,
        leaderId: char.id,
        activityKind: dungDef?.isRaid ? 'raid' : 'dungeon',
        dungeonId: intent.dungeonId,
        registry,
      });
      const followerIds = followRes.eligibleFollowerIds;
      const ok =
        followerIds.length > 0
          ? startDungeonV100OnDraft({
              state: draft,
              character: char,
              dungeonId: intent.dungeonId,
              partyMemberIds: followerIds,
              registry,
              events,
            })
          : startDungeonOnDraft({
              state: draft,
              character: char,
              dungeonId: intent.dungeonId,
              registry,
              events,
            });
      if (!ok) return { state, events: [] };
      syncPartyMemberStatesInPlace(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CHOOSE_DUNGEON_ROOM': {
      const ok = chooseDungeonRoomOnDraft({
        state: draft,
        character: char,
        roomId: intent.roomId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TRIGGER_ABILITY': {
      const rng: RngStateTuple = [
        draft.rngState[0],
        draft.rngState[1],
        draft.rngState[2],
        draft.rngState[3],
      ];
      const ok = triggerAbilityOnDraft({
        state: draft,
        character: char,
        abilityId: intent.abilityId,
        rng,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      draft.rngState = rng;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_SLOTTED_ABILITY': {
      const ok = setSlottedAbilityOnDraft({
        character: char,
        slotIndex: intent.slotIndex,
        abilityId: intent.abilityId,
        registry,
        ignoreRequirements: Boolean(draft.settings.devCheats?.ignoreRequirements),
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_COMBAT_AUTO_CAST_MODE': {
      const ok = setCombatAutoCastModeOnDraft({
        state: draft,
        character: char,
        mode: intent.mode,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TOGGLE_AUTO_ATTACK': {
      if (!char.combatState) return { state, events: [] };
      char.combatState.autoAttackEnabled = intent.enabled;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'FLEE_COMBAT': {
      const ok = fleeCombatOnDraft({
        state: draft,
        character: char,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_DIALOGUE': {
      const ok = startDialogueOnDraft({
        state: draft,
        npcId: intent.npcId,
        registry,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SELECT_DIALOGUE_CHOICE': {
      const ok = selectDialogueChoiceOnDraft({
        state: draft,
        character: char,
        choiceIndex: intent.choiceIndex,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLOSE_DIALOGUE': {
      closeDialogueOnDraft(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ACCEPT_QUEST': {
      const ok = acceptQuestOnDraft({
        state: draft,
        character: char,
        questId: intent.questId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'COMPLETE_QUEST': {
      const ok = completeQuestOnDraft({
        state: draft,
        character: char,
        questId: intent.questId,
        registry,
        events,
      });
      if (!ok) return { state, events };
      recordQuestCompletedStatInPlace(draft.account, char);
      syncEarnedPassiveUnlocksInPlace(char, draft.world, registry, events, draft.account);
      syncUnlockedWorldTiersInPlace(draft);
      syncCalendarEventsOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TRACK_QUEST': {
      if (intent.questId && !char.activeQuests[intent.questId]) {
        return { state, events: [] };
      }
      char.trackedQuestId = intent.questId ?? undefined;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RESPEC_CLASS': {
      const ok = respecClassOnDraft({
        state: draft,
        character: char,
        toClassId: intent.classId,
        subclassId: intent.subclassId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CHANGE_SUBCLASS_WITH_RUNE': {
      const ok = changeSubclassWithRuneOnDraft({
        state: draft,
        character: char,
        subclassId: intent.subclassId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNLOCK_CLASS': {
      const ok = unlockClassOnDraft({
        state: draft,
        character: char,
        classId: intent.classId,
        useGold: intent.useGold,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SELECT_SUBCLASS': {
      const ok = selectSubclassOnDraft({
        character: char,
        subclassId: intent.subclassId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UPDATE_SETTINGS': {
      draft.settings = {
        ...draft.settings,
        ...intent.patch,
      };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'PERFORM_PRESTIGE': {
      const targetCharId = intent.characterId ?? draft.activeCharacterId;
      const res = performPrestigeOnDraft({
        state: draft,
        characterId: targetCharId,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'BUY_LEGACY_UPGRADE': {
      const ok = buyLegacyUpgradeOnDraft({
        state: draft,
        upgradeId: intent.upgradeId,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_WORLD_TIER': {
      const ok = setWorldTierOnDraft({
        state: draft,
        worldTier: intent.worldTier,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_INFINITE_DUNGEON': {
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      const followRes = resolveAutoFollowFollowersOnDraft({
        state: draft,
        leaderId: char.id,
        activityKind: 'infinite',
        explicitMemberIds: intent.partyMemberIds,
        registry,
      });
      const followerIds = followRes.eligibleFollowerIds;
      const ok = startInfiniteDungeonOnDraft({
        state: draft,
        character: char,
        startFloor: intent.startFloor,
        partyMemberIds: followerIds.length > 0 ? followerIds : undefined,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      syncPartyMemberStatesInPlace(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_PARTY_COMBAT': {
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      const ok = startPartyCombatOnDraft({
        state: draft,
        leader: char,
        memberIds: intent.memberIds,
        regionId: intent.regionId,
        enemyId: intent.enemyId,
        infiniteStartFloor: intent.infiniteStartFloor,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      syncPartyMemberStatesInPlace(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RUN_CHARACTER_DUEL': {
      const res = runCharacterDuelOnDraft({
        state: draft,
        challengerId: intent.challengerId,
        opponentId: intent.opponentId,
        rules: intent.rules,
        registry,
        events,
      });
      if (!res) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SYNC_CALENDAR_EVENTS': {
      syncCalendarEventsOnDraft({
        state: draft,
        deviceMonth: intent.deviceMonth,
        deviceDay: intent.deviceDay,
        registry,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'BUY_ENDGAME_VENDOR_ITEM': {
      const ok = buyEndgameVendorOfferOnDraft({
        state: draft,
        character: char,
        offerId: intent.offerId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'BUY_FACTION_VENDOR_ITEM': {
      const ok = buyFactionVendorItemOnDraft({
        state: draft,
        character: char,
        factionId: intent.factionId,
        itemId: intent.itemId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TRAVEL_TO_REGION': {
      const ok = travelToRegionOnDraft({
        state: draft,
        character: char,
        regionId: intent.regionId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      recordQuestProgressOnDraft({
        character: char,
        kind: 'explore',
        targetId: intent.regionId,
        amount: 1,
        registry,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_REGION_STATE': {
      const ok = setRegionStateOnDraft({
        state: draft,
        regionId: intent.regionId,
        dynamicState: intent.state,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DISCOVER_LORE': {
      discoverLoreOnDraft({
        state: draft,
        loreId: intent.loreId,
        registry,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ADVANCE_QUEST_OBJECTIVE': {
      const ok = advanceQuestObjectiveOnDraft({
        state: draft,
        character: char,
        questId: intent.questId,
        objectiveId: intent.objectiveId,
        amount: intent.amount,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'EXPAND_FRONTIER': {
      const created = expandFrontierOnDraft({
        state: draft,
        character: char,
        sector: intent.sector,
        fromRegionId: intent.fromRegionId,
        registry,
        events,
      });
      if (!created) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CODEX_MARK_READ': {
      const changed = markCodexReadOnDraft({
        state: draft,
        entryId: intent.entryId,
      });
      if (!changed) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CODEX_TOGGLE_PIN': {
      toggleCodexPinOnDraft({
        state: draft,
        entryId: intent.entryId,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CODEX_DISCOVER_ENTRY': {
      const changed = discoverCodexEntryOnDraft({
        state: draft,
        entryId: intent.entryId,
      });
      if (!changed) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SPAWN_ITEM': {
      const itemDef = registry.items.get(intent.itemId);
      const qty = Math.max(1, Math.min(999_999, Math.floor(intent.quantity || 1)));
      if (!itemDef) return { state, events: [] };
      const tier = intent.tier ?? 'common';
      const maxDur = itemDef.baseDurability;
      const customDur =
        intent.durability !== undefined && maxDur
          ? Math.max(0, Math.min(maxDur, Math.floor(intent.durability)))
          : undefined;
      routeItemWithSpillover({
        state: draft,
        character: char,
        spec: {
          itemId: itemDef.id,
          tier,
          quantity: qty,
          ...(customDur !== undefined ? { durability: customDur, maxDurability: maxDur } : {}),
        },
        source: 'quest',
        registry,
        events,
      });
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'spawn_item',
        summary: `${qty}× ${itemDef.id} (${tier})`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_SKILL_LEVEL': {
      const skillDef = registry.skills.get(intent.skillId);
      if (!skillDef) return { state, events: [] };
      const targetLv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(intent.level)));
      char.skills[skillDef.id] = { level: targetLv, xp: 0 };
      if (skillDef.id === 'constitution') {
        syncCharacterMaxHp(char, registry);
        char.hp = char.maxHp;
      }
      checkMilestonesForSkill(skillDef.id, targetLv, draft.account, registry, events);
      syncEarnedPassiveUnlocksInPlace(char, draft.world, registry, events, draft.account);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_skill_level',
        summary: `${skillDef.id} -> Lv ${targetLv}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_SKILL_XP': {
      const skillDef = registry.skills.get(intent.skillId);
      if (!skillDef) return { state, events: [] };
      const xpGain = Math.max(0, Math.floor(intent.xp || 0));
      if (!char.skills[skillDef.id]) {
        char.skills[skillDef.id] = { level: 1, xp: 0 };
      }
      applyXpGainInPlace(char.skills[skillDef.id], xpGain, skillDef.xpCurve);
      if (skillDef.id === 'constitution') {
        syncCharacterMaxHp(char, registry);
        char.hp = char.maxHp;
      }
      checkMilestonesForSkill(skillDef.id, char.skills[skillDef.id].level, draft.account, registry, events);
      syncEarnedPassiveUnlocksInPlace(char, draft.world, registry, events, draft.account);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_skill_xp',
        summary: `${skillDef.id} +${xpGain} XP (Lv ${char.skills[skillDef.id].level})`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_ALL_SKILLS_LEVEL': {
      const requested = Math.max(1, Math.min(MAX_LEVEL, Math.floor(intent.level)));
      for (const skillDef of registry.skills.all()) {
        char.skills[skillDef.id] = { level: requested, xp: 0 };
        checkMilestonesForSkill(skillDef.id, requested, draft.account, registry, events);
      }
      syncCharacterMaxHp(char, registry);
      char.hp = char.maxHp;
      syncEarnedPassiveUnlocksInPlace(char, draft.world, registry, events, draft.account);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_all_skills_level',
        summary: `All ${registry.skills.all().length} skills -> Lv ${requested}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_CLASS_LEVEL': {
      const targetClassId = intent.classId ?? char.classId;
      if (!registry.classes.get(targetClassId)) return { state, events: [] };
      const targetLv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(intent.level)));
      const prevLv = char.classLevels[targetClassId]?.level ?? 1;
      char.classLevels[targetClassId] = { level: targetLv, xp: 0 };
      if (targetClassId === char.classId && targetLv > prevLv) {
        progressRebirthTalentBlueprintOnLevelUpInPlace({ character: char, registry, events });
      }
      syncCharacterMaxHp(char, registry);
      char.hp = char.maxHp;
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_class_level',
        summary: `${targetClassId} -> Lv ${targetLv}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_CHARACTER_FIELD': {
      if (intent.name !== undefined && intent.name.trim().length > 0) {
        char.name = intent.name.trim().slice(0, 32);
      }
      if (intent.raceId && registry.races.get(intent.raceId)) {
        char.raceId = intent.raceId;
      }
      if (intent.classId && registry.classes.get(intent.classId)) {
        char.classId = intent.classId;
        if (!draft.account.unlockedClassIds.includes(intent.classId)) {
          draft.account.unlockedClassIds.push(intent.classId);
        }
        if (!char.classLevels[intent.classId]) {
          char.classLevels[intent.classId] = { level: 1, xp: 0 };
        }
        // Clear subclass if it doesn't belong to new class
        const nextCls = registry.classes.get(intent.classId);
        if (
          char.subclassId &&
          !nextCls?.subclasses.some((s) => s.id === char.subclassId)
        ) {
          char.subclassId = undefined;
        }
      }
      if (intent.subclassId !== undefined) {
        if (intent.subclassId === null) {
          char.subclassId = undefined;
        } else {
          const curCls = registry.classes.get(char.classId);
          if (curCls?.subclasses.some((s) => s.id === intent.subclassId)) {
            char.subclassId = intent.subclassId;
          }
        }
      }
      syncCharacterMaxHp(char, registry);
      char.hp = Math.min(char.hp, char.maxHp);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_character_field',
        summary: `Updated ${char.name} (${char.raceId}/${char.classId})`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_GRANT_CURRENCY': {
      const amount = Math.max(0, Math.floor(intent.amount || 0));
      const isSet = intent.mode === 'set';
      if (intent.currency === 'carried_gold') {
        char.carriedGold = isSet ? amount : char.carriedGold + amount;
      } else if (intent.currency === 'bank_gold') {
        draft.account.currencies.gold = isSet
          ? amount
          : (draft.account.currencies.gold ?? 0) + amount;
      } else if (intent.currency === 'resonance') {
        draft.account.currencies.resonance = isSet
          ? amount
          : (draft.account.currencies.resonance ?? 0) + amount;
      } else if (intent.currency === 'relic_shards') {
        draft.account.currencies.relic_shards = isSet
          ? amount
          : (draft.account.currencies.relic_shards ?? 0) + amount;
      } else if (intent.currency === 'legacy_points') {
        draft.account.legacyPoints = isSet ? amount : draft.account.legacyPoints + amount;
      } else if (intent.currency === 'faction_tokens') {
        const fid = intent.factionId ?? 'valerian_crown';
        char.factionTokens[fid] = isSet ? amount : (char.factionTokens[fid] ?? 0) + amount;
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'grant_currency',
        summary: `${isSet ? 'Set' : '+'}${amount} ${intent.currency}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_ACCOUNT_LEVEL': {
      draft.account.accountLevel = Math.max(1, Math.min(MAX_LEVEL, Math.floor(intent.level)));
      if (intent.xp !== undefined) {
        draft.account.accountXp = Math.max(0, Math.floor(intent.xp));
      }
      syncUnlockedWorldTiersInPlace(draft);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_account_level',
        summary: `Account Lv -> ${draft.account.accountLevel}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SPAWN_EQUIPMENT_SET': {
      const setDef = registry.sets.get(intent.setId);
      if (!setDef) return { state, events: [] };
      const tier = intent.tier ?? 'rare';
      let targetPieceIds: readonly string[] = setDef.pieceItemIds;
      if (setDef.pieceItemIds.length > 12) {
        // Multi-tier family (e.g. Unified Pathfinder T1–T12): spawn highest-tier piece per unique slot (10pc)
        const bySlot = new Map<string, string>();
        for (const pid of setDef.pieceItemIds) {
          const pDef = registry.items.get(pid);
          if (pDef?.equipSlot) {
            bySlot.set(pDef.equipSlot, pid);
          }
        }
        targetPieceIds = Array.from(bySlot.values());
      }
      const spawnedIds: string[] = [];
      for (const pieceId of targetPieceIds) {
        const pieceDef = registry.items.get(pieceId);
        if (!pieceDef) continue;
        routeItemWithSpillover({
          state: draft,
          character: char,
          spec: { itemId: pieceDef.id, tier, quantity: 1 },
          source: 'quest',
          registry,
          events,
        });
        const newest = char.inventory.find(
          (i) => i.itemId === pieceDef.id && i.tier === tier
        );
        if (newest) spawnedIds.push(newest.instanceId);
      }
      if (intent.autoEquip) {
        const targetDomain: 'combat' | 'lifeskill' =
          setDef.archetypeTag === 'non_combat_unified' ? 'lifeskill' : 'combat';
        for (const instId of spawnedIds) {
          equipItemOnDraft({
            instanceId: instId,
            character: char,
            account: draft.account,
            registry,
            events,
            targetDomain,
          });
        }
        setActiveLoadoutOnDraft({
          state: draft,
          character: char,
          domain: targetDomain,
          registry,
          events,
        });
        syncCharacterMaxHp(char, registry);
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'spawn_equipment_set',
        summary: `Spawned set ${setDef.id} (${targetPieceIds.length} pcs, ${tier})`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_REPAIR_ALL': {
      const repairInst = (inst: { itemId: string; durability?: number; maxDurability?: number } | null | undefined) => {
        if (!inst) return;
        const def = registry.items.get(inst.itemId);
        const maxD = inst.maxDurability ?? def?.baseDurability;
        if (maxD && maxD > 0) {
          inst.maxDurability = maxD;
          inst.durability = maxD;
        }
      };
      for (const slot of EQUIP_SLOTS) repairInst(char.equipment[slot]);
      for (const tKey of Object.keys(char.toolBelt)) repairInst(char.toolBelt[tKey]);
      for (const inst of char.inventory) repairInst(inst);
      for (const inst of draft.sharedBank.items) repairInst(inst);
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'repair_all',
        summary: 'Repaired all equipped, toolbelt, carried, and bank gear to 100%',
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_CLEAR_CONTAINER': {
      if (intent.target === 'inventory') {
        char.inventory = [];
      } else if (intent.target === 'bank') {
        draft.sharedBank.items = [];
      } else if (intent.target === 'overflow') {
        draft.overflowStash = [];
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'clear_container',
        summary: `Cleared ${intent.target}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_EXPAND_BANK': {
      const add = Math.max(1, Math.min(500, Math.floor(intent.addSlots || 20)));
      draft.sharedBank.maxSlots += add;
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'expand_bank',
        summary: `Bank capacity -> ${draft.sharedBank.maxSlots} slots`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_UNLOCK_ALL': {
      const scope = intent.scope;
      const allFlag = scope === 'everything';
      if (allFlag || scope === 'recipes') {
        draft.account.discoveredRecipeIds = Array.from(
          new Set([
            ...draft.account.discoveredRecipeIds,
            ...registry.recipes.all().map((r) => r.id),
          ])
        );
      }
      if (allFlag || scope === 'passives') {
        for (const sl of char.passiveSlots) sl.unlocked = true;
        char.unlockedPassiveSlotCount = char.passiveSlots.length;
        char.unlockedPassiveIds = Array.from(
          new Set([
            ...(char.unlockedPassiveIds ?? []),
            ...registry.passives.all().map((p) => p.id),
          ])
        );
      }
      if (allFlag || scope === 'classes') {
        draft.account.unlockedClassIds = registry.classes.all().map((c) => c.id);
      }
      if (allFlag || scope === 'regions') {
        draft.world.discoveredRegionIds = Array.from(
          new Set([
            ...(draft.world.discoveredRegionIds ?? []),
            ...registry.regions.all().map((r) => r.id),
            ...Object.keys(draft.world.generatedFrontierRegions ?? {}),
          ])
        );
        draft.world.frontierUnlocked = true;
      }
      if (allFlag || scope === 'lore') {
        draft.account.discoveredLoreIds = Array.from(
          new Set([
            ...draft.account.discoveredLoreIds,
            ...registry.lore.all().map((l) => l.id),
          ])
        );
      }
      if (allFlag || scope === 'world_tiers') {
        draft.account.highestWorldTierUnlocked = 10;
      }
      if (allFlag || scope === 'achievements') {
        draft.account.unlockedAchievementIds = Array.from(
          new Set([
            ...draft.account.unlockedAchievementIds,
            ...registry.milestones.all().map((m) => m.id),
          ])
        );
        draft.account.unlockedAutomationIds = Array.from(
          new Set([
            ...draft.account.unlockedAutomationIds,
            'action_queue',
            AUTO_EQUIP_AUTOMATION_ID,
          ])
        );
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'unlock_all',
        summary: `Unlocked scope: ${scope}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_QUEST_ACTION': {
      const qDef = registry.quests.get(intent.questId);
      if (!qDef) return { state, events: [] };
      if (intent.action === 'start') {
        char.completedQuestIds = char.completedQuestIds.filter((id) => id !== qDef.id);
        const objMap: Record<string, number> = {};
        for (const o of qDef.objectives) objMap[o.id] = 0;
        char.activeQuests[qDef.id] = objMap;
        char.trackedQuestId = qDef.id;
      } else if (intent.action === 'complete') {
        if (!char.activeQuests[qDef.id]) {
          char.activeQuests[qDef.id] = {};
        }
        for (const o of qDef.objectives) {
          char.activeQuests[qDef.id][o.id] = o.requiredCount;
        }
        completeQuestOnDraft({
          state: draft,
          character: char,
          questId: qDef.id,
          registry,
          events,
        });
      } else if (intent.action === 'reset') {
        delete char.activeQuests[qDef.id];
        char.completedQuestIds = char.completedQuestIds.filter((id) => id !== qDef.id);
        char.failedQuestIds = char.failedQuestIds.filter((id) => id !== qDef.id);
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'quest_action',
        summary: `Quest ${qDef.id}: ${intent.action}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_COMBAT_ACTION': {
      if (intent.action === 'full_heal') {
        syncCharacterMaxHp(char, registry);
        char.hp = char.maxHp;
        char.foodCooldownTicks = 0;
        for (const rKey of Object.keys(char.resources)) {
          char.resources[rKey as keyof typeof char.resources] = 100;
        }
      } else if (intent.action === 'force_kill') {
        if (char.combatState) {
          char.combatState.enemyHp = 0;
          char.combatState.enemyShield = 0;
        }
      } else if (intent.action === 'reset_deaths') {
        if (char.combatState) {
          char.combatState.deaths = 0;
        }
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'combat_action',
        summary: `Combat action: ${intent.action}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_TRIGGER_WORLD_EVENT': {
      const evDef = registry.worldEvents.get(intent.eventId);
      if (!evDef) return { state, events: [] };
      if (!draft.account.eventState) {
        draft.account.eventState = {
          activeEventIds: [],
          lastSyncedInWorldDay: draft.world.inWorldDay,
        };
      }
      const shouldActivate =
        intent.active !== undefined
          ? intent.active
          : !draft.account.eventState.activeEventIds.includes(evDef.id);
      if (shouldActivate) {
        if (!draft.account.eventState.activeEventIds.includes(evDef.id)) {
          draft.account.eventState.activeEventIds.push(evDef.id);
        }
      } else {
        draft.account.eventState.activeEventIds =
          draft.account.eventState.activeEventIds.filter((id) => id !== evDef.id);
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'trigger_world_event',
        summary: `${shouldActivate ? 'Activated' : 'Deactivated'} event ${evDef.id}`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_EXPAND_FRONTIER_BATCH': {
      draft.world.frontierUnlocked = true;
      const count = Math.max(1, Math.min(20, Math.floor(intent.count || 1)));
      let createdCount = 0;
      for (let i = 0; i < count; i++) {
        const created = expandFrontierOnDraft({
          state: draft,
          character: char,
          sector: intent.sector,
          registry,
          events,
        });
        if (created) createdCount += 1;
      }
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'expand_frontier_batch',
        summary: `Generated ${createdCount} Frontier regions`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_SET_CHEAT_FLAGS': {
      draft.settings.devCheats = {
        ...(draft.settings.devCheats ?? {}),
        ...intent.patch,
      };
      events.push({
        type: 'DEV_CHEAT_APPLIED',
        action: 'set_cheat_flags',
        summary: `Updated cheat flags`,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_SIM_SPEED': {
      const clamped = Math.max(1, Math.min(20, Math.round(intent.multiplier)));
      draft.settings.simSpeedMultiplier = clamped;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REPAIR_ALL_GEAR': {
      const res = repairAllEquipmentAndToolsOnDraft({
        state: draft,
        character: char,
        includeGear: true,
        includeTools: true,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REPAIR_ALL_TOOLS': {
      const res = repairAllEquipmentAndToolsOnDraft({
        state: draft,
        character: char,
        includeGear: false,
        includeTools: true,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'AUTO_EQUIP_LOADOUT': {
      autoEquipLoadoutOnDraft({
        state: draft,
        character: char,
        loadout: intent.loadout,
        activate: intent.activate,
        registry,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_ACTIVE_LOADOUT': {
      const ok = setActiveLoadoutOnDraft({
        state: draft,
        character: char,
        domain: intent.domain,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REROLL_ITEM_AFFIXES': {
      const ok = rerollItemAffixesOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        source: intent.source,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UPDATE_ACCOUNT_PROFILE': {
      const cur = draft.account.profile ?? {
        username: char.name || 'Wayfarer',
        avatarId: `race_${char.raceId}`,
        title: 'Wayfarer of Kaeldrin',
        featuredCharacterId: draft.activeCharacterId,
      };
      const nextUsername =
        intent.patch.username !== undefined
          ? intent.patch.username.trim().slice(0, 24) || cur.username
          : cur.username;
      const nextAvatar = intent.patch.avatarId ?? cur.avatarId;
      const nextTitle =
        intent.patch.title !== undefined
          ? intent.patch.title.trim().slice(0, 40) || cur.title
          : cur.title;
      const nextFeatured =
        intent.patch.featuredCharacterId && draft.characters[intent.patch.featuredCharacterId]
          ? intent.patch.featuredCharacterId
          : cur.featuredCharacterId;
      draft.account.profile = {
        username: nextUsername,
        avatarId: nextAvatar,
        title: nextTitle,
        featuredCharacterId: nextFeatured,
      };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'FORM_PARTY': {
      const party = formPartyOnDraft({
        state: draft,
        mode: intent.mode,
        leaderId: draft.activeCharacterId,
        memberIds: intent.memberIds,
        roles: intent.roles,
        targetRegionId: intent.targetRegionId,
        targetDungeonId: intent.targetDungeonId,
        difficulty: intent.difficulty,
        lootPolicy: intent.lootPolicy,
        requireReadyCheck: intent.requireReadyCheck,
        autoFollowLeader: intent.autoFollowLeader,
        registry,
        events,
      });
      if (!party) return { state, events: [] };
      syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_PARTY_MEMBER_ROLE': {
      const ok = setPartyMemberRoleOnDraft({
        state: draft,
        characterId: intent.characterId,
        role: intent.role,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_PARTY_LEADER': {
      const ok = setPartyLeaderOnDraft({
        state: draft,
        leaderId: intent.leaderId,
        events,
      });
      if (!ok) return { state, events: [] };
      syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_PARTY_MODE': {
      const ok = setPartyModeOnDraft({
        state: draft,
        mode: intent.mode,
        events,
        preserveAuto: intent.manualOverride === false,
      });
      if (!ok) return { state, events: [] };
      syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_PARTY_MEMBER_STANDBY': {
      const ok = setPartyMemberStandbyOnDraft({
        state: draft,
        characterId: intent.characterId,
        standby: intent.standby,
        events,
      });
      if (!ok) return { state, events: [] };
      if (!intent.standby) {
        syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      }
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UPDATE_PARTY_SETTINGS': {
      const ok = updatePartySettingsOnDraft({
        state: draft,
        patch: intent.patch,
        events,
      });
      if (!ok) return { state, events: [] };
      if (intent.patch.leaderFollowAuto) {
        syncLeaderFollowAutoModeOnDraft({ state: draft, registry, events });
      }
      syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SAVE_PARTY_PRESET': {
      const preset = savePartyPresetOnDraft({
        state: draft,
        name: intent.name,
        presetId: intent.presetId,
      });
      if (!preset) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'APPLY_PARTY_PRESET': {
      const party = applyPartyPresetOnDraft({
        state: draft,
        presetId: intent.presetId,
        registry,
        events,
      });
      if (!party) return { state, events: [] };
      syncActiveLifeskillMirrorForPartyOnDraft({ state: draft, registry, events });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DELETE_PARTY_PRESET': {
      const ok = deletePartyPresetOnDraft({
        state: draft,
        presetId: intent.presetId,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'LEAVE_PARTY': {
      const ok = leavePartyOnDraft({
        state: draft,
        characterId: intent.characterId ?? draft.activeCharacterId,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DISBAND_PARTY': {
      const ok = disbandPartyOnDraft({
        state: draft,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'START_DUNGEON_V100': {
      stopMirroredLifeskillFollowersOnDraft({ state: draft, leaderId: char.id });
      const dungDef = registry.dungeons.get(intent.dungeonId);
      const followRes = resolveAutoFollowFollowersOnDraft({
        state: draft,
        leaderId: char.id,
        activityKind: dungDef?.isRaid ? 'raid' : 'dungeon',
        dungeonId: intent.dungeonId,
        explicitMemberIds: intent.partyMemberIds,
        registry,
      });
      const activePartyIds = followRes.eligibleFollowerIds;
      const ok = startDungeonV100OnDraft({
        state: draft,
        character: char,
        dungeonId: intent.dungeonId,
        difficulty: intent.difficulty,
        partyMemberIds: activePartyIds.length > 0 ? activePartyIds : undefined,
        registry,
        events,
      });
      if (!ok) {
        // Preserve any Raid Readiness / Auto-Follow Activity Feed entries when raid entry is hard-blocked
        if (
          draft.account.pendingActivityFeedEntries &&
          draft.account.pendingActivityFeedEntries.length >
            (state.account.pendingActivityFeedEntries?.length ?? 0)
        ) {
          return {
            state: {
              ...state,
              account: {
                ...state.account,
                pendingActivityFeedEntries: [...draft.account.pendingActivityFeedEntries],
              },
            },
            events: [],
          };
        }
        return { state, events: [] };
      }
      syncPartyMemberStatesInPlace(draft);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REDEPLOY_PARTY_MEMBER': {
      const ok = redeployPartyMemberInCombatOnDraft({
        state: draft,
        characterId: intent.characterId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SALVAGE_ALL_LEGACY_GEAR': {
      const res = salvageAllLegacyGearOnDraft({
        state: draft,
        character: char,
        registry,
        events,
      });
      if (res.salvagedCount === 0) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'PERFORM_REBIRTH': {
      const res = performRebirthOnDraft({
        state: draft,
        characterId: intent.characterId ?? char.id,
        tier: intent.tier,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      evaluateAchievementsOnDraft(draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'STORE_HEIRLOOM': {
      const ok = storeHeirloomOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        registry,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RETRIEVE_HEIRLOOM': {
      const ok = retrieveHeirloomOnDraft({
        state: draft,
        character: char,
        instanceId: intent.instanceId,
        registry,
        events,
      });
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RESET_DAILY_QUESTS': {
      const res = resetDailyQuestsOnDraft({
        state: draft,
        character: char,
        inWorldDay: intent.inWorldDay,
        deviceEpochMs: intent.deviceEpochMs,
        registry,
      });
      if (res.blockedByRollback) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ALLOCATE_TALENT_POINT': {
      const res = allocateTalentPointOnDraft({
        character: char,
        nodeId: intent.nodeId,
        ranks: intent.ranks,
        loadout: intent.loadout,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      syncCharacterMaxHp(char, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEALLOCATE_TALENT_POINT': {
      const res = deallocateTalentPointOnDraft({
        character: char,
        nodeId: intent.nodeId,
        loadout: intent.loadout,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      syncCharacterMaxHp(char, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RESET_TALENTS': {
      resetActiveTalentsOnDraft({
        character: char,
        loadout: intent.loadout,
        pool: intent.pool,
        registry,
        events,
      });
      syncCharacterMaxHp(char, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SAVE_TALENT_BLUEPRINT': {
      const res = saveTalentBlueprintOnDraft({
        character: char,
        loadout: intent.loadout,
        confirmOverwrite: intent.confirmOverwrite,
        label: intent.label,
        currentTick: draft.totalTicks,
        events,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLEAR_TALENT_BLUEPRINT': {
      const res = clearTalentBlueprintOnDraft({
        character: char,
        loadout: intent.loadout,
        events,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'APPLY_TALENT_BLUEPRINT': {
      const res = applyTalentBlueprintOnDraft({
        character: char,
        loadout: intent.loadout,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      syncCharacterMaxHp(char, registry);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'AUTO_SAVE_TALENTS_ON_CLOSE': {
      autoSaveTalentsOnCloseDraft({
        character: char,
        loadout: intent.loadout,
        currentTick: draft.totalTicks,
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'DEV_APPLY_TALENT_PRESET': {
      const res = applyDevTalentPresetOnDraft({
        character: char,
        preset: intent.preset,
        loadout: intent.loadout,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      syncCharacterMaxHp(char, registry);
      char.hp = char.maxHp;
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'COMPACT_ALL_STACKS': {
      const src = intent.source ?? 'both';
      let merged = 0;
      if (src === 'inventory' || src === 'both') {
        merged += compactStacksInPlace(char.inventory, registry, draft.account, 'inv').mergedCount;
      }
      if (src === 'bank' || src === 'both') {
        merged += compactStacksInPlace(draft.sharedBank.items, registry, draft.account, 'bank').mergedCount;
      }
      if (merged === 0) return { state, events: [] };
      wakePausedTasksIfSpaceAvailable(char, draft, registry, events);
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'REFILL_FOOD_FROM_BANK': {
      const foodCandidates = draft.sharedBank.items
        .filter((inst) => {
          const def = registry.items.get(inst.itemId);
          return def?.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
        })
        .sort((a, b) => {
          const ha = registry.items.get(a.itemId)?.consumeEffect?.healHp ?? 0;
          const hb = registry.items.get(b.itemId)?.consumeEffect?.healHp ?? 0;
          return hb - ha;
        });
      if (foodCandidates.length === 0) return { state, events: [] };
      let withdrewAny = false;
      for (const food of foodCandidates.slice(0, 3)) {
        const qtyToTake = Math.min(food.quantity, 50);
        const ok = withdrawFromBankOnDraft({
          state: draft,
          character: char,
          instanceId: food.instanceId,
          quantity: qtyToTake,
          registry,
          events,
        });
        if (ok) withdrewAny = true;
      }
      if (!withdrewAny) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'UNDO_LAST_SINGLE_DISPOSITION': {
      const restored = intent.item;
      if (!restored || !restored.itemId || restored.quantity <= 0) {
        return { state, events: [] };
      }
      char.carriedGold = Math.max(0, char.carriedGold - Math.max(0, intent.goldDelta));
      routeItemWithSpillover({
        state: draft,
        character: char,
        spec: {
          itemId: restored.itemId,
          tier: restored.tier,
          quantity: restored.quantity,
          durability: restored.durability,
          maxDurability: restored.maxDurability,
          upgradeLevel: restored.upgradeLevel,
          enchantmentIds: restored.enchantmentIds,
          affixes: restored.affixes,
          locked: restored.locked,
        },
        registry,
        source: 'generic',
        events,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'ENQUEUE_RECIPE_CHAIN': {
      const res = enqueueRecipePrerequisiteChainOnDraft({
        state: draft,
        character: char,
        recipeId: intent.recipeId,
        quantity: intent.quantity ?? 1,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      return { state: draft, events };
    }

    case 'SET_FLEX_ABILITY': {
      const targetChar = intent.characterId ? draft.characters[intent.characterId] : char;
      if (!targetChar) return { state, events: [] };
      const res = setFlexAbilityOnDraft({
        character: targetChar,
        account: draft.account,
        abilityId: intent.abilityId,
        registry,
        ignoreRequirements: draft.settings.devCheats?.ignoreRequirements,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SAVE_PARTY_PRESET_EXTENDED': {
      const preset = savePartyPresetOnDraft({
        state: draft,
        name: intent.name,
        presetId: intent.presetId,
        templateTag: intent.templateTag,
        description: intent.description,
      });
      if (!preset) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SAVE_REBIRTH_ACCOUNT_BLUEPRINT': {
      saveRebirthAccountBlueprintOnDraft({
        state: draft,
        label: intent.label,
        salvageRuleFilter: intent.salvageRuleFilter,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'APPLY_REBIRTH_ACCOUNT_BLUEPRINT': {
      const res = applyRebirthAccountBlueprintOnDraft({
        state: draft,
        registry,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'CLEAR_REBIRTH_ACCOUNT_BLUEPRINT': {
      const ok = clearRebirthAccountBlueprintOnDraft(draft);
      if (!ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'SET_HERO_AI_THRESHOLD': {
      const party = draft.account.partyState;
      if (!party) return { state, events: [] };
      if (!party.heroAiThresholds) party.heroAiThresholds = {};
      party.heroAiThresholds[intent.characterId] = {
        ...party.heroAiThresholds[intent.characterId],
        ...intent.patch,
      };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'TURN_IN_FACTION_BOUNTY': {
      const res = turnInFactionBountyOnDraft({
        state: draft,
        character: char,
        bountyId: intent.bountyId,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      return { state: draft, events };
    }

    case 'BUY_CARAVAN_ITEM': {
      const res = buyCaravanOfferOnDraft({
        state: draft,
        character: char,
        offerId: intent.offerId,
        registry,
        events,
      });
      if (!res.ok) return { state, events: [] };
      return { state: draft, events };
    }

    case 'TOGGLE_ASCENSION_MUTATOR': {
      const res = toggleAscensionMutatorOnDraft({
        account: draft.account,
        mutatorId: intent.mutatorId,
        events,
      });
      if (!res.ok) return { state, events: [] };
      return { state: draft, events };
    }

    case 'UNLOCK_SKILL_MUTATION': {
      const res = unlockSkillMutationOnDraft({
        character: char,
        skillId: intent.skillId,
        nodeId: intent.nodeId,
      });
      if (!res.ok) return { state, events: [] };
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    case 'RESPEC_SKILL_MUTATIONS': {
      respecSkillMutationsOnDraft({
        character: char,
        skillId: intent.skillId,
      });
      events.push({ type: 'INTENT_APPLIED', intentType: intent.type });
      return { state: draft, events };
    }

    default:
      return { state, events: [] };
  }
}
