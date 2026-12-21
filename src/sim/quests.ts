import {
  checkUnlockCondition,
  contentRegistry,
  type ContentRegistry,
} from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  QuestDef,
  SaveState,
  SimEvent,
  WorldState,
} from '../types/schema';
import { discoverLoreOnDraft, setRegionStateOnDraft } from './factions';
import {
  addItemToContainerWithCap,
  canFitItemsInContainer,
  getCharacterMaxInventorySlots,
  routeItemWithSpillover,
} from './inventoryRules';
import { checkMilestonesForSkill, consumeCombinedInputs, countCombinedItemQty } from './skills';
import { recordGoldStatInPlace } from './stats';
import {
  computeActiveEventBonuses,
  getAccountLevelBonuses,
  grantAccountXpOnDraft,
} from './endgame';
import {
  applyXpGainInPlace,
  computeLegacyUpgradeXpMult,
  computeRebirthPrestigeXpMult,
  computeTotalXpWithMultipliers,
  getEffectiveRebirthPrestigeCount,
} from './xp';

export function addFactionReputationWithRaceBonus(
  character: CharacterState,
  factionId: ContentId,
  baseAmount: number,
  registry: ContentRegistry = contentRegistry
): number {
  if (baseAmount === 0) return 0;
  const raceDef = registry.races.get(character.raceId);
  let multPct = 0;
  if (raceDef && baseAmount > 0) {
    for (const mod of raceDef.factionRepMods) {
      if (mod.factionId === factionId) {
        multPct += mod.repPct;
      }
    }
  }
  const effective = Math.round(baseAmount * (1 + multPct / 100));
  character.factionReputation[factionId] =
    (character.factionReputation[factionId] ?? 0) + effective;
  if (effective > 0) {
    const tokens = Math.max(5, Math.floor(effective / 5));
    character.factionTokens[factionId] = (character.factionTokens[factionId] ?? 0) + tokens;
  }
  return effective;
}

export function areQuestObjectivesComplete(
  quest: QuestDef,
  progress: Record<string, number> | undefined
): boolean {
  if (!progress) return false;
  for (let i = 0; i < quest.objectives.length; i++) {
    const obj = quest.objectives[i];
    if ((progress[obj.id] ?? 0) < obj.requiredCount) {
      return false;
    }
  }
  return true;
}

export interface TrackedObjectiveView {
  status: 'active' | 'available' | 'all_complete';
  quest?: QuestDef;
  readyToTurnIn?: boolean;
  objectives?: {
    id: string;
    kind: string;
    targetId: ContentId;
    current: number;
    required: number;
  }[];
}

export function getTrackedQuestSummary(
  character: CharacterState,
  world: WorldState,
  registry: ContentRegistry = contentRegistry
): TrackedObjectiveView {
  const activeIds = Object.keys(character.activeQuests);
  let targetQuest: QuestDef | undefined;

  if (character.trackedQuestId && character.activeQuests[character.trackedQuestId]) {
    targetQuest = registry.quests.get(character.trackedQuestId);
  }
  if (!targetQuest && activeIds.length > 0) {
    targetQuest = registry.quests.get(activeIds[0]);
  }

  if (targetQuest) {
    const progress = character.activeQuests[targetQuest.id] ?? {};
    return {
      status: 'active',
      quest: targetQuest,
      readyToTurnIn: areQuestObjectivesComplete(targetQuest, progress),
      objectives: targetQuest.objectives.map((obj) => ({
        id: obj.id,
        kind: obj.kind,
        targetId: obj.targetId,
        current: Math.min(obj.requiredCount, progress[obj.id] ?? 0),
        required: obj.requiredCount,
      })),
    };
  }

  const available = registry.quests.availableFor(character, world);
  if (available.length > 0) {
    return {
      status: 'available',
      quest: available[0],
    };
  }

  return { status: 'all_complete' };
}

const ITEM_ACQUISITION_KINDS = new Set(['gather', 'craft']);

/**
 * Returns a player-facing normalized verb for a quest objective:
 * refined/crafted items display 'Craft' instead of misleading 'Gather'.
 */
export function getQuestObjectiveVerb(
  obj: { kind: string; targetId: ContentId },
  registry: ContentRegistry = contentRegistry
): string {
  if (obj.kind === 'kill') return 'Defeat';
  if (obj.kind === 'deliver') return 'Deliver';
  if (obj.kind === 'explore') return 'Explore';
  if (obj.kind === 'escort') return 'Escort';
  if (obj.kind === 'puzzle') return 'Solve';
  if (obj.kind === 'choice' || obj.kind === 'story') return 'Complete';
  if (obj.kind === 'craft') return 'Craft';
  if (obj.kind === 'gather') {
    const itemDef = registry.items.get(obj.targetId);
    if (
      itemDef &&
      (itemDef.kind === 'refined' ||
        itemDef.kind === 'equipment' ||
        itemDef.kind === 'tool' ||
        itemDef.kind === 'component' ||
        itemDef.kind === 'consumable')
    ) {
      return 'Craft';
    }
    return 'Gather';
  }
  return 'Obtain';
}

/**
 * Reconciles active item-based quest objectives (gather / craft) against combined
 * unique stock across Carried Inventory + Shared Account Bank without double-counting.
 */
export function reconcileQuestInventoryAndBankOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  registry?: ContentRegistry;
  events?: SimEvent[];
  emitDetailed?: boolean;
}): number {
  const { state, character, events, emitDetailed = false } = params;
  const registry = params.registry ?? contentRegistry;
  let updatedCount = 0;

  for (const qId in character.activeQuests) {
    const quest = registry.quests.get(qId);
    if (!quest) continue;
    const progress = character.activeQuests[qId];
    if (!progress) continue;

    for (let j = 0; j < quest.objectives.length; j++) {
      const obj = quest.objectives[j];
      if (!ITEM_ACQUISITION_KINDS.has(obj.kind)) continue;
      const prev = progress[obj.id] ?? 0;
      if (prev >= obj.requiredCount) continue;

      // Single canonical count across Carried Bag + Shared Bank (each stack counted once, any rarity)
      const combinedStock = countCombinedItemQty(
        character.inventory,
        state.sharedBank.items,
        obj.targetId
      );
      const next = Math.min(obj.requiredCount, Math.max(prev, combinedStock));
      if (next > prev) {
        progress[obj.id] = next;
        updatedCount += 1;
        if (emitDetailed && events) {
          events.push({
            type: 'QUEST_PROGRESSED',
            characterId: character.id,
            questId: qId,
            objectiveId: obj.id,
            count: next,
            requiredCount: obj.requiredCount,
          });
        }
      }
    }
  }

  return updatedCount;
}

export function acceptQuestOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  questId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, questId, registry, events } = params;
  const quest = registry.quests.get(questId);
  if (!quest) return false;
  if (character.completedQuestIds.includes(quest.id)) return false;
  if (character.failedQuestIds.includes(quest.id)) return false;
  if (character.activeQuests[quest.id]) return false;

  const prereqOk = quest.prerequisites.every((cond) =>
    checkUnlockCondition(cond, character, state.world, state.account)
  );
  if (!prereqOk) return false;

  const progressMap: Record<string, number> = {};
  for (const obj of quest.objectives) {
    progressMap[obj.id] = 0;
  }
  character.activeQuests[quest.id] = progressMap;
  if (!character.trackedQuestId || !character.activeQuests[character.trackedQuestId]) {
    character.trackedQuestId = quest.id;
  }

  // Immediately reconcile existing Carried + Shared Bank stock for item objectives
  reconcileQuestInventoryAndBankOnDraft({
    state,
    character,
    registry,
    events,
    emitDetailed: false,
  });

  events.push({
    type: 'QUEST_ACCEPTED',
    characterId: character.id,
    questId: quest.id,
  });
  return true;
}

export function recordQuestProgressOnDraft(params: {
  character: CharacterState;
  kind:
    | 'kill'
    | 'gather'
    | 'craft'
    | 'deliver'
    | 'escort'
    | 'explore'
    | 'story'
    | 'puzzle'
    | 'choice';
  targetId: ContentId;
  amount?: number;
  registry: ContentRegistry;
  events: SimEvent[];
  emitDetailed?: boolean;
}): void {
  let hasActive = false;
  for (const _ in params.character.activeQuests) {
    hasActive = true;
    break;
  }
  if (!hasActive) return;

  const { character, kind, targetId, registry, events, emitDetailed = true } = params;
  const inc = Math.max(1, Math.floor(params.amount ?? 1));
  const canonicalTargetId = registry.resolveId(targetId);
  const isItemEvent = ITEM_ACQUISITION_KINDS.has(kind);

  for (const qId in character.activeQuests) {
    const quest = registry.quests.get(qId);
    if (!quest) continue;
    const progress = character.activeQuests[qId];
    if (!progress) continue;

    for (let j = 0; j < quest.objectives.length; j++) {
      const obj = quest.objectives[j];
      const kindMatches =
        obj.kind === kind || (isItemEvent && ITEM_ACQUISITION_KINDS.has(obj.kind));
      if (!kindMatches) continue;
      if (registry.resolveId(obj.targetId) !== canonicalTargetId) continue;

      const prev = progress[obj.id] ?? 0;
      if (prev >= obj.requiredCount) continue;
      const next = Math.min(obj.requiredCount, prev + inc);
      progress[obj.id] = next;
      if (emitDetailed) {
        events.push({
          type: 'QUEST_PROGRESSED',
          characterId: character.id,
          questId: qId,
          objectiveId: obj.id,
          count: next,
          requiredCount: obj.requiredCount,
        });
      }
    }
  }
}

/**
 * Pre-indexes canonical targetIds of all incomplete active quest objectives across
 * a list of characters outside hot loops. Returns null (zero allocations) when no
 * character has any incomplete active quest objective.
 */
export function buildActiveQuestTargetSet(
  characters: readonly CharacterState[],
  registry: ContentRegistry = contentRegistry
): Set<ContentId> | null {
  let set: Set<ContentId> | null = null;
  for (let c = 0; c < characters.length; c++) {
    const activeQuests = characters[c].activeQuests;
    for (const qId in activeQuests) {
      const quest = registry.quests.get(qId);
      if (!quest) continue;
      const progress = activeQuests[qId];
      if (!progress) continue;
      const objs = quest.objectives;
      for (let j = 0; j < objs.length; j++) {
        const obj = objs[j];
        if ((progress[obj.id] ?? 0) >= obj.requiredCount) continue;
        if (!set) set = new Set<ContentId>();
        set.add(registry.resolveId(obj.targetId));
      }
    }
  }
  return set;
}

function hasAnyActiveQuest(activeQuests: Record<string, Record<string, number>>): boolean {
  for (const _ in activeQuests) {
    return true;
  }
  return false;
}

/**
 * Credits quest progress on the acting character AND propagates item/kill progress
 * to active party members (e.g. leader-follow gathering/crafting & party combat)
 * without double-crediting the actor.
 */
export function creditPartyQuestProgressOnDraft(params: {
  state?: SaveState;
  character: CharacterState;
  kind:
    | 'kill'
    | 'gather'
    | 'craft'
    | 'deliver'
    | 'escort'
    | 'explore'
    | 'story'
    | 'puzzle'
    | 'choice';
  targetId: ContentId;
  amount?: number;
  registry: ContentRegistry;
  events: SimEvent[];
  emitDetailed?: boolean;
  activeQuestTargetSet?: Set<ContentId> | null;
}): void {
  const {
    state,
    character,
    kind,
    targetId,
    amount,
    registry,
    events,
    emitDetailed = true,
    activeQuestTargetSet,
  } = params;
  if (activeQuestTargetSet !== undefined) {
    if (activeQuestTargetSet === null) return;
    if (!activeQuestTargetSet.has(registry.resolveId(targetId))) return;
  }

  if (hasAnyActiveQuest(character.activeQuests)) {
    recordQuestProgressOnDraft({
      character,
      kind,
      targetId,
      amount,
      registry,
      events,
      emitDetailed,
    });
  }

  const party = state?.account.partyState;
  if (!state || !party || !party.active) return;

  const actorId = character.id;
  const members = party.members;
  let isMember = party.leaderId === actorId;
  if (!isMember) {
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.characterId === actorId && !m.standby) {
        isMember = true;
        break;
      }
    }
  }
  if (!isMember) return;

  // Propagate to leader and non-standby party mates (excluding actor) with zero allocations
  const leaderId = party.leaderId;
  if (leaderId !== actorId) {
    const leaderChar = state.characters[leaderId];
    if (leaderChar && hasAnyActiveQuest(leaderChar.activeQuests)) {
      recordQuestProgressOnDraft({
        character: leaderChar,
        kind,
        targetId,
        amount,
        registry,
        events,
        emitDetailed,
      });
    }
  }
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m.standby || m.characterId === actorId || m.characterId === leaderId) continue;
    const mate = state.characters[m.characterId];
    if (!mate || !hasAnyActiveQuest(mate.activeQuests)) continue;
    recordQuestProgressOnDraft({
      character: mate,
      kind,
      targetId,
      amount,
      registry,
      events,
      emitDetailed,
    });
  }
}

export function advanceQuestObjectiveOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  questId: ContentId;
  objectiveId: string;
  amount?: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, questId, objectiveId, registry, events } = params;
  const quest = registry.quests.get(questId);
  if (!quest) return false;
  const progress = character.activeQuests[quest.id];
  if (!progress) return false;
  const obj = quest.objectives.find((o) => o.id === objectiveId);
  if (!obj) return false;

  const prev = progress[obj.id] ?? 0;
  if (prev >= obj.requiredCount) return false;

  const inc = Math.max(1, Math.min(obj.requiredCount - prev, Math.floor(params.amount ?? 1)));
  if (obj.kind === 'deliver') {
    const consumed = consumeCombinedInputs(
      character.inventory,
      state.sharedBank.items,
      [{ itemId: obj.targetId, quantity: inc }]
    );
    if (!consumed) return false;
  }

  const next = Math.min(obj.requiredCount, prev + inc);
  progress[obj.id] = next;
  events.push({
    type: 'QUEST_PROGRESSED',
    characterId: character.id,
    questId: quest.id,
    objectiveId: obj.id,
    count: next,
    requiredCount: obj.requiredCount,
  });
  return true;
}

export function completeQuestOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  questId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, questId, registry, events } = params;
  const quest = registry.quests.get(questId);
  if (!quest) return false;
  if (character.completedQuestIds.includes(quest.id)) return false;

  const progress = character.activeQuests[quest.id];
  if (!progress) return false;
  reconcileQuestInventoryAndBankOnDraft({
    state,
    character,
    registry,
    events,
    emitDetailed: false,
  });
  if (!areQuestObjectivesComplete(quest, progress)) {
    return false;
  }

  const maxInvSlots = getCharacterMaxInventorySlots(character);
  // Atomic capacity pre-check for quest item rewards under character's carried cap
  if (quest.rewards.items.length > 0) {
    const rewardSpecs = quest.rewards.items.map((r) => ({
      itemId: r.itemId,
      tier: r.tier,
      quantity: r.qty,
    }));
    if (!canFitItemsInContainer(character.inventory, rewardSpecs, maxInvSlots, registry)) {
      events.push({
        type: 'INVENTORY_FULL_BLOCKED',
        action: 'COMPLETE_QUEST',
        reason: `Inventory Full (${character.inventory.length}/${maxInvSlots})`,
      });
      return false;
    }
  }

  delete character.activeQuests[quest.id];
  character.completedQuestIds.push(quest.id);

  if (character.trackedQuestId === quest.id) {
    const remaining = Object.keys(character.activeQuests);
    character.trackedQuestId = remaining[0];
  }

  if (quest.rewards.gold > 0) {
    character.carriedGold += quest.rewards.gold;
    recordGoldStatInPlace(state.account, character, quest.rewards.gold);
  }

  let effectiveRep = 0;
  if (quest.factionId && quest.rewards.factionRep !== 0) {
    effectiveRep = addFactionReputationWithRaceBonus(
      character,
      quest.factionId,
      quest.rewards.factionRep,
      registry
    );
  }

  const questAccBonus = getAccountLevelBonuses(state.account.accountLevel ?? 1);
  const questEvtBonus = computeActiveEventBonuses(state.account, registry);
  const questOtherMult = 1 + (questAccBonus.xpPct + questEvtBonus.xpPct) / 100;
  const questLegacyMult = computeLegacyUpgradeXpMult(state.account.legacyUpgrades);
  const questRebirthMult = computeRebirthPrestigeXpMult(getEffectiveRebirthPrestigeCount(state.account));
  let totalBaseQuestXp = 0;

  for (const rewardXp of quest.rewards.xp) {
    const skillDef = registry.skills.get(rewardXp.skillId);
    if (!skillDef || rewardXp.amount <= 0) continue;
    totalBaseQuestXp += rewardXp.amount;
    let prog = character.skills[rewardXp.skillId];
    if (!prog) {
      prog = { level: 1, xp: 0 };
      character.skills[rewardXp.skillId] = prog;
    }
    const scaledQuestXp = computeTotalXpWithMultipliers(
      rewardXp.amount * questOtherMult,
      questLegacyMult,
      questRebirthMult
    );
    const xpRes = applyXpGainInPlace(prog, scaledQuestXp, skillDef.xpCurve);
    if (xpRes.leveledUp) {
      if (rewardXp.skillId === 'constitution') {
        character.maxHp += (xpRes.newLevel - xpRes.oldLevel) * 5;
        character.hp = Math.min(character.maxHp, character.hp + (xpRes.newLevel - xpRes.oldLevel) * 5);
      }
      events.push({
        type: 'SKILL_LEVELED_UP',
        characterId: character.id,
        skillId: rewardXp.skillId,
        oldLevel: xpRes.oldLevel,
        newLevel: xpRes.newLevel,
      });
      checkMilestonesForSkill(
        rewardXp.skillId,
        xpRes.newLevel,
        state.account,
        registry,
        events
      );
    }
  }
  if (totalBaseQuestXp > 0) {
    grantAccountXpOnDraft(state, Math.max(10, Math.round(totalBaseQuestXp * 0.25)), events);
  }

  for (const rewardItem of quest.rewards.items) {
    addItemToContainerWithCap({
      items: character.inventory,
      spec: {
        itemId: rewardItem.itemId,
        tier: rewardItem.tier,
        quantity: rewardItem.qty,
      },
      maxSlots: maxInvSlots,
      account: state.account,
      idPrefix: 'inst',
      registry,
    });
  }

  for (const loreId of quest.rewards.loreIds ?? []) {
    discoverLoreOnDraft({
      state,
      loreId,
      registry,
      events,
    });
  }

  if (quest.worldStateEffects) {
    for (const [k, v] of Object.entries(quest.worldStateEffects)) {
      state.world.storyFlags[k] = v;
    }
  }

  if (
    quest.unlocksClassId &&
    !state.account.unlockedClassIds.includes(quest.unlocksClassId)
  ) {
    state.account.unlockedClassIds.push(quest.unlocksClassId);
    events.push({
      type: 'CLASS_UNLOCKED',
      characterId: character.id,
      classId: quest.unlocksClassId,
      viaGold: false,
      goldSpent: 0,
    });
  }

  events.push({
    type: 'QUEST_COMPLETED',
    characterId: character.id,
    questId: quest.id,
    gold: quest.rewards.gold,
    factionRep: effectiveRep,
  });
  return true;
}

export function startDialogueOnDraft(params: {
  state: SaveState;
  npcId: ContentId;
  registry: ContentRegistry;
}): boolean {
  const { state, npcId, registry } = params;
  const npc = registry.npcs.get(npcId);
  if (!npc) return false;
  const dialogue = registry.dialogues.get(npc.dialogueRootId);
  if (!dialogue || !dialogue.nodes.root) return false;

  state.activeDialogue = {
    npcId: npc.id,
    dialogueId: dialogue.id,
    nodeId: 'root',
  };
  return true;
}

export function selectDialogueChoiceOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  choiceIndex: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, choiceIndex, registry, events } = params;
  const activeDlg = state.activeDialogue;
  if (!activeDlg) return false;

  const dialogue = registry.dialogues.get(activeDlg.dialogueId);
  const node = dialogue?.nodes[activeDlg.nodeId];
  if (!dialogue || !node) return false;

  const choice = node.choices[choiceIndex];
  if (!choice) return false;

  if (choice.gates && choice.gates.length > 0) {
    const allowed = choice.gates.every((g) =>
      checkUnlockCondition(g, character, state.world, state.account)
    );
    if (!allowed) return false;
  }

  if (choice.effects) {
    if (choice.effects.setWorldFlag) {
      state.world.storyFlags[choice.effects.setWorldFlag] = true;
    }
    if (choice.effects.addRep) {
      addFactionReputationWithRaceBonus(
        character,
        choice.effects.addRep.factionId,
        choice.effects.addRep.amount,
        registry
      );
    }
    if (choice.effects.startQuestId) {
      acceptQuestOnDraft({
        state,
        character,
        questId: choice.effects.startQuestId,
        registry,
        events,
      });
    }
    if (choice.effects.completeQuestId) {
      completeQuestOnDraft({
        state,
        character,
        questId: choice.effects.completeQuestId,
        registry,
        events,
      });
    }
    if (choice.effects.giveItemId) {
      routeItemWithSpillover({
        state,
        character,
        spec: {
          itemId: choice.effects.giveItemId,
          tier: 'common',
          quantity: 1,
        },
        source: 'quest',
        registry,
        events,
      });
    }
    if (choice.effects.giveGold && choice.effects.giveGold > 0) {
      character.carriedGold += choice.effects.giveGold;
      recordGoldStatInPlace(state.account, character, choice.effects.giveGold);
    }
    if (choice.effects.discoverLoreId) {
      discoverLoreOnDraft({
        state,
        loreId: choice.effects.discoverLoreId,
        registry,
        events,
      });
    }
    if (choice.effects.setRegionState) {
      setRegionStateOnDraft({
        state,
        regionId: choice.effects.setRegionState.regionId,
        dynamicState: choice.effects.setRegionState.state,
        registry,
        events,
      });
    }
    if (choice.effects.progressQuestObj) {
      advanceQuestObjectiveOnDraft({
        state,
        character,
        questId: choice.effects.progressQuestObj.questId,
        objectiveId: choice.effects.progressQuestObj.objectiveId,
        amount: choice.effects.progressQuestObj.amount ?? 1,
        registry,
        events,
      });
    }
  }

  events.push({
    type: 'DIALOGUE_CHOICE_SELECTED',
    npcId: activeDlg.npcId,
    dialogueId: activeDlg.dialogueId,
    nodeId: activeDlg.nodeId,
  });

  if (choice.nextNodeId && dialogue.nodes[choice.nextNodeId]) {
    state.activeDialogue = {
      npcId: activeDlg.npcId,
      dialogueId: activeDlg.dialogueId,
      nodeId: choice.nextNodeId,
    };
  } else {
    state.activeDialogue = null;
  }

  return true;
}

export function closeDialogueOnDraft(state: SaveState): void {
  state.activeDialogue = null;
}

/**
 * Rollback-guarded daily reputation quest reset:
 * Resets completed/active daily quests (`quest.isDaily === true`) ONLY when:
 * 1) `effectiveDay > (character.dailyQuestResetDay ?? 0)`, AND
 * 2) `deviceEpochMs` (when provided) is >= `(character.dailyQuestLastEpochMs ?? 0)` (blocks clock rollback exploits).
 */
export function resetDailyQuestsOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  inWorldDay?: number;
  deviceEpochMs?: number;
  registry?: ContentRegistry;
}): { resetCount: number; blockedByRollback: boolean } {
  const { state, character, deviceEpochMs } = params;
  const registry = params.registry ?? contentRegistry;
  const effectiveDay = params.inWorldDay ?? state.world.inWorldDay;
  const lastResetDay = character.dailyQuestResetDay ?? 0;
  const lastEpoch = character.dailyQuestLastEpochMs ?? 0;

  if (deviceEpochMs !== undefined && deviceEpochMs < lastEpoch) {
    return { resetCount: 0, blockedByRollback: true };
  }
  if (effectiveDay <= lastResetDay) {
    return { resetCount: 0, blockedByRollback: false };
  }

  let resetCount = 0;
  const dailyIds = new Set<ContentId>();
  for (const q of registry.quests.all()) {
    if (q.isDaily) dailyIds.add(q.id);
  }

  const prevLen = character.completedQuestIds.length;
  character.completedQuestIds = character.completedQuestIds.filter((qId) => !dailyIds.has(qId));
  resetCount += prevLen - character.completedQuestIds.length;

  for (const qId of Object.keys(character.activeQuests)) {
    if (dailyIds.has(qId)) {
      delete character.activeQuests[qId];
      resetCount++;
    }
  }

  character.dailyQuestResetDay = effectiveDay;
  if (deviceEpochMs !== undefined) {
    character.dailyQuestLastEpochMs = deviceEpochMs;
  }

  return { resetCount, blockedByRollback: false };
}

// ============================================================================
// v1.1.0 PART 5: FULL-DB QUEST OBJECTIVE ROUTING & DUNGEON/RAID COPY FORMATTER
// ============================================================================

export type QuestRouteTab = 'combat' | 'skills' | 'workshop' | 'map' | 'quests';

export interface QuestObjectiveRoute {
  readonly questId: ContentId;
  readonly objectiveId: ContentId;
  readonly kind: QuestDef['objectives'][number]['kind'];
  readonly targetId: ContentId;
  readonly tab: QuestRouteTab;
  readonly combatMode?: 'hunting' | 'dungeons' | 'raids';
  readonly regionId?: ContentId;
  readonly dungeonId?: ContentId;
  readonly skillId?: ContentId;
  readonly actionId?: ContentId;
  readonly stationId?: ContentId;
  readonly recipeId?: ContentId;
  readonly npcId?: ContentId;
  readonly mapCoord?: { x: number; y: number };
  readonly instanceName?: string;
  readonly locationLabel: string;
  readonly isDungeonOrRaid: boolean;
  readonly resolved: boolean;
}

/**
 * Pure deterministic Go-To target router covering ALL 240 quests (boss & non-boss objectives):
 * - `kill`: checks static Anchor Hunting Grounds first, then Frontier regions, then Dungeons/Raids
 *   (e.g., `boss_blight_broodmother` -> `dungeon_spore_catacombs` in `fanghollow`;
 *    `boss_slagheart_forgemaster` -> `dungeon_sunken_smeltery` in `ironcrag_foothills`).
 * - `gather`: checks action `outputs`, then action `byproducts` (e.g. `item_birch_sap` -> `act_chop_birch`),
 *   then crafting recipes, then enemy loot tables.
 * - `craft`: routes to exact recipe & station in Workshop.
 * - `explore`: routes Dungeons/Raids to Combat -> Dungeons/Raids tab + region, and regions to World Map + coordinates.
 * - `deliver` | `puzzle` | `choice` | `story` | `escort`: routes to giver NPC dialogue + region coordinates.
 */
export function resolveQuestObjectiveRoute(
  quest: QuestDef,
  objective: QuestDef['objectives'][number],
  registry: ContentRegistry = contentRegistry
): QuestObjectiveRoute {
  const allRegions = registry.regions.all();
  const allDungeons = registry.dungeons.all();

  if (objective.kind === 'kill') {
    // 1. Prefer static Anchor Hunting Grounds where this enemy spawns
    const anchorReg = allRegions.find(
      (r) => r.layer === 'anchor' && !r.frontierMeta && r.enemyIds.includes(objective.targetId)
    );
    const anyReg = anchorReg ?? allRegions.find((r) => r.enemyIds.includes(objective.targetId));
    if (anyReg) {
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'combat',
        combatMode: 'hunting',
        regionId: anyReg.id,
        mapCoord: anyReg.mapCoord,
        locationLabel: registry.strings.t(anyReg.nameKey),
        isDungeonOrRaid: false,
        resolved: true,
      };
    }

    // 2. Boss/instanced enemy inside a Dungeon or Raid
    const dung = allDungeons.find(
      (d) =>
        (d.bossSequenceIds ?? []).includes(objective.targetId) ||
        Object.values(d.rooms).some((rm) => (rm.enemyIds ?? []).includes(objective.targetId))
    );
    if (dung) {
      const reg = registry.regions.get(dung.regionId);
      const dungName = registry.strings.t(dung.nameKey);
      const regName = reg ? registry.strings.t(reg.nameKey) : dung.regionId;
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'combat',
        combatMode: dung.isRaid ? 'raids' : 'dungeons',
        regionId: dung.regionId,
        dungeonId: dung.id,
        mapCoord: reg?.mapCoord,
        instanceName: dungName,
        locationLabel: `${dungName} (${regName})`,
        isDungeonOrRaid: true,
        resolved: true,
      };
    }
  }

  if (objective.kind === 'gather') {
    const actions = registry.actions.all();
    const outAct = actions.find((a) => a.outputs.some((o) => o.itemId === objective.targetId));
    const bypAct =
      outAct ?? actions.find((a) => a.byproducts.some((b) => b.itemId === objective.targetId));
    if (bypAct) {
      const sk = registry.skills.get(bypAct.skillId);
      const skName = sk ? registry.strings.t(sk.nameKey) : bypAct.skillId;
      const actName = registry.strings.t(bypAct.nameKey);
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'skills',
        skillId: bypAct.skillId,
        actionId: bypAct.id,
        locationLabel: `${skName} · ${actName}`,
        isDungeonOrRaid: false,
        resolved: true,
      };
    }

    const rec = registry.recipes
      .all()
      .find(
        (r) =>
          r.outputs.some((o) => o.itemId === objective.targetId) ||
          r.byproducts.some((b) => b.itemId === objective.targetId)
      );
    if (rec) {
      const st = rec.stationReq ? registry.stations.get(rec.stationReq.stationId) : undefined;
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'workshop',
        stationId: rec.stationReq?.stationId,
        recipeId: rec.id,
        locationLabel: st ? registry.strings.t(st.nameKey) : 'Workshop',
        isDungeonOrRaid: false,
        resolved: true,
      };
    }

    const dropEnemy = registry.enemies.all().find((e) => {
      const lt = registry.lootTables.get(e.lootTableId);
      if (!lt) return false;
      return [...lt.fixedDrops, ...lt.rollingDrops].some((d) => d.itemId === objective.targetId);
    });
    if (dropEnemy) {
      const reg = allRegions.find((r) => r.enemyIds.includes(dropEnemy.id));
      if (reg) {
        return {
          questId: quest.id,
          objectiveId: objective.id,
          kind: objective.kind,
          targetId: objective.targetId,
          tab: 'combat',
          combatMode: 'hunting',
          regionId: reg.id,
          mapCoord: reg.mapCoord,
          locationLabel: registry.strings.t(reg.nameKey),
          isDungeonOrRaid: false,
          resolved: true,
        };
      }
    }
  }

  if (objective.kind === 'craft') {
    const rec =
      registry.recipes.get(objective.targetId) ??
      registry.recipes
        .all()
        .find((r) => r.outputs.some((out) => out.itemId === objective.targetId));
    if (rec) {
      const st = rec.stationReq ? registry.stations.get(rec.stationReq.stationId) : undefined;
      const stName = st ? registry.strings.t(st.nameKey) : 'Workshop';
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'workshop',
        stationId: rec.stationReq?.stationId,
        recipeId: rec.id,
        locationLabel: stName,
        isDungeonOrRaid: false,
        resolved: true,
      };
    }
  }

  if (objective.kind === 'explore') {
    const dung = registry.dungeons.get(objective.targetId);
    if (dung) {
      const reg = registry.regions.get(dung.regionId);
      const dungName = registry.strings.t(dung.nameKey);
      const regName = reg ? registry.strings.t(reg.nameKey) : dung.regionId;
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'combat',
        combatMode: dung.isRaid ? 'raids' : 'dungeons',
        regionId: dung.regionId,
        dungeonId: dung.id,
        mapCoord: reg?.mapCoord,
        instanceName: dungName,
        locationLabel: `${dungName} (${regName})`,
        isDungeonOrRaid: true,
        resolved: true,
      };
    }

    const reg = registry.regions.get(objective.targetId);
    if (reg) {
      return {
        questId: quest.id,
        objectiveId: objective.id,
        kind: objective.kind,
        targetId: objective.targetId,
        tab: 'map',
        regionId: reg.id,
        mapCoord: reg.mapCoord,
        locationLabel: registry.strings.t(reg.nameKey),
        isDungeonOrRaid: false,
        resolved: true,
      };
    }
  }

  // Fallback for deliver / puzzle / choice / story / escort -> Giver NPC + region coordinate
  const giverNpc = registry.npcs.get(quest.giverNpcId);
  const giverReg = giverNpc ? registry.regions.get(giverNpc.regionId) : undefined;
  const npcName = giverNpc ? registry.strings.t(giverNpc.nameKey) : quest.giverNpcId;
  const regName = giverReg ? registry.strings.t(giverReg.nameKey) : giverNpc?.regionId ?? '';
  const isDialogueKind =
    objective.kind === 'deliver' ||
    objective.kind === 'puzzle' ||
    objective.kind === 'choice' ||
    objective.kind === 'story' ||
    objective.kind === 'escort';

  return {
    questId: quest.id,
    objectiveId: objective.id,
    kind: objective.kind,
    targetId: objective.targetId,
    tab: 'quests',
    npcId: giverNpc?.id,
    regionId: giverReg?.id,
    mapCoord: giverReg?.mapCoord,
    locationLabel: regName ? `${npcName} (${regName})` : npcName,
    isDungeonOrRaid: false,
    resolved: Boolean(isDialogueKind && giverNpc),
  };
}

/**
 * Formats player-facing quest objective copy, surfacing Dungeon/Raid names directly
 * whenever an objective targets an instanced boss or dungeon/raid clear.
 */
export function formatQuestObjectiveCopy(
  quest: QuestDef,
  objective: QuestDef['objectives'][number],
  registry: ContentRegistry = contentRegistry
): string {
  const verb = getQuestObjectiveVerb(objective, registry);
  let targetName = objective.targetId;
  if (objective.kind === 'gather' || objective.kind === 'craft' || objective.kind === 'deliver') {
    const item = registry.items.get(objective.targetId);
    if (item) targetName = registry.strings.t(item.nameKey);
  } else if (objective.kind === 'kill') {
    const enemy = registry.enemies.get(objective.targetId);
    if (enemy) targetName = registry.strings.t(enemy.nameKey);
  } else if (objective.kind === 'explore') {
    const dung = registry.dungeons.get(objective.targetId);
    if (dung) {
      targetName = registry.strings.t(dung.nameKey);
    } else {
      const reg = registry.regions.get(objective.targetId);
      if (reg) targetName = registry.strings.t(reg.nameKey);
    }
  } else {
    targetName = objective.targetId.replace(/_/g, ' ');
  }

  const route = resolveQuestObjectiveRoute(quest, objective, registry);
  if (
    route.isDungeonOrRaid &&
    route.instanceName &&
    !targetName.toLowerCase().includes(route.instanceName.toLowerCase())
  ) {
    return `${verb}: ${targetName} (${route.instanceName})`;
  }
  return `${verb}: ${targetName}`;
}

export interface QuestRoutingAuditSummary {
  readonly totalQuests: number;
  readonly totalObjectives: number;
  readonly unresolved: QuestObjectiveRoute[];
  readonly dungeonRoutedObjectives: QuestObjectiveRoute[];
  readonly byproductGatherObjectives: QuestObjectiveRoute[];
  readonly routes: QuestObjectiveRoute[];
}

/**
 * Automated full-DB quest routing audit across every quest & objective in the registry.
 */
export function auditAllQuestRoutes(
  registry: ContentRegistry = contentRegistry
): QuestRoutingAuditSummary {
  const quests = registry.quests.all();
  const routes: QuestObjectiveRoute[] = [];
  const unresolved: QuestObjectiveRoute[] = [];
  const dungeonRoutedObjectives: QuestObjectiveRoute[] = [];
  const byproductGatherObjectives: QuestObjectiveRoute[] = [];

  for (const q of quests) {
    for (const obj of q.objectives) {
      const route = resolveQuestObjectiveRoute(q, obj, registry);
      routes.push(route);
      if (!route.resolved) {
        unresolved.push(route);
      }
      if (route.isDungeonOrRaid) {
        dungeonRoutedObjectives.push(route);
      }
      if (obj.kind === 'gather' && route.actionId) {
        const act = registry.actions.get(route.actionId);
        if (act && !act.outputs.some((o) => o.itemId === obj.targetId)) {
          byproductGatherObjectives.push(route);
        }
      }
    }
  }

  return {
    totalQuests: quests.length,
    totalObjectives: routes.length,
    unresolved,
    dungeonRoutedObjectives,
    byproductGatherObjectives,
    routes,
  };
}

// ============================================================================
// v1.1.0 PART 6: CLASS TRIAL MASTERY MILESTONES & FACTION CHAIN OVERHAUL
// ============================================================================

export interface ClassTrialMasteryMilestoneDef {
  readonly id: string;
  readonly level: number;
  readonly masteryPoints: number;
  readonly title: string;
  readonly description: string;
}

export const CLASS_TRIAL_MASTERY_MILESTONES: readonly ClassTrialMasteryMilestoneDef[] = Object.freeze([
  {
    id: 'trial_25',
    level: 25,
    masteryPoints: 1,
    title: 'Initiate of the Order',
    description: 'First Class Trial milestone at Lv 25 — unlocks +1 Mastery Point & Initiate title.',
  },
  {
    id: 'trial_75',
    level: 75,
    masteryPoints: 1,
    title: 'Warden of Discipline',
    description: 'Second Class Trial milestone at Lv 75 — unlocks +1 Mastery Point & Warden title.',
  },
  {
    id: 'trial_150',
    level: 150,
    masteryPoints: 2,
    title: 'Vanguard Exemplar',
    description: 'Third Class Trial milestone at Lv 150 — unlocks +2 Mastery Points & Exemplar title.',
  },
  {
    id: 'trial_300',
    level: 300,
    masteryPoints: 2,
    title: 'Master of Kaeldrin',
    description: 'Fourth Class Trial milestone at Lv 300 — unlocks +2 Mastery Points & Master title.',
  },
  {
    id: 'trial_450',
    level: 450,
    masteryPoints: 3,
    title: 'Sovereign Paragon',
    description: 'Pinnacle Class Trial milestone at Lv 450 — unlocks +3 Mastery Points & Sovereign title.',
  },
]);

export interface FactionChainProgressionTier {
  readonly tier: number;
  readonly minRep: number;
  readonly requiredWT: number;
  readonly unlocksVendorTier: string;
  readonly unlocksRecipesLabel: string;
}

export const FACTION_CHAIN_PROGRESSION_TIERS: readonly FactionChainProgressionTier[] = Object.freeze([
  { tier: 1, minRep: 0, requiredWT: 1, unlocksVendorTier: 'Initiate', unlocksRecipesLabel: 'T1–T3 Faction Writs' },
  { tier: 2, minRep: 250, requiredWT: 2, unlocksVendorTier: 'Trusted', unlocksRecipesLabel: 'T4–T6 Artisan Blueprints' },
  { tier: 3, minRep: 750, requiredWT: 4, unlocksVendorTier: 'Honored', unlocksRecipesLabel: 'T7–T9 Refined Catalysts' },
  { tier: 4, minRep: 1500, requiredWT: 6, unlocksVendorTier: 'Exalted', unlocksRecipesLabel: 'T10–T11 Artifact Schematics' },
  { tier: 5, minRep: 3000, requiredWT: 9, unlocksVendorTier: 'Sovereign', unlocksRecipesLabel: 'T12 Awakened Seals' },
]);

/**
 * Retroactive idempotent Class Trial Mastery grant (v1.1.0 Part 6):
 * Grants missed Mastery milestone points for any already-reached level milestone
 * (Lv25, 75, 150, 300, 450), recording granted IDs in `character.retroactiveTrialGrantsApplied`.
 * Keeps the Trial quest itself OPEN for its 1x title + XP clear!
 */
export function applyRetroactiveClassTrialGrantsInPlace(
  character: CharacterState
): { newlyGrantedIds: string[]; masteryPointsGranted: number } {
  const highestClassLv = Math.max(
    1,
    character.classLevels[character.classId]?.level ?? 1,
    ...Object.values(character.classLevels).map((cl) => (Number.isFinite(cl?.level) ? cl.level : 1))
  );

  const applied = new Set<string>(
    Array.isArray(character.retroactiveTrialGrantsApplied)
      ? character.retroactiveTrialGrantsApplied
      : []
  );
  const newlyGrantedIds: string[] = [];
  let masteryPointsGranted = 0;

  for (const milestone of CLASS_TRIAL_MASTERY_MILESTONES) {
    if (highestClassLv >= milestone.level && !applied.has(milestone.id)) {
      applied.add(milestone.id);
      newlyGrantedIds.push(milestone.id);
      masteryPointsGranted += milestone.masteryPoints;
    }
  }

  character.retroactiveTrialGrantsApplied = Array.from(applied);
  if (masteryPointsGranted > 0) {
    const talentBag = (character.talents ??= {
      activeByLoadout: { combat: {}, lifeskill: {} },
      rebirthBlueprints: {},
    });
    const ext = talentBag as unknown as { bonusMasteryPoints?: number };
    ext.bonusMasteryPoints = Math.max(0, (ext.bonusMasteryPoints ?? 0) + masteryPointsGranted);
  }

  return { newlyGrantedIds, masteryPointsGranted };
}


