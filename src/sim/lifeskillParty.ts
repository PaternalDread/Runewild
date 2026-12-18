import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  ActionDef,
  CharacterState,
  ContentId,
  PartyMemberState,
  PartyMode,
  RecipeDef,
  SaveState,
  SimEvent,
} from '../types/schema';
import { createRecipeSnapshot, getRecipeBlockingStatus } from './crafting';
import { consumeRecipeCurrencyCosts } from './endgame';
import { findEquippedTool } from './itemTiers';
import {
  isAssistPartyMode,
  restoreMirroredMemberSnapshotInPlace,
  syncPartyMemberStatesInPlace,
} from './party';
import {
  canStartAction,
  computeEffectiveDurationTicks,
  computeSkillBonuses,
  consumeCombinedInputs,
  consumeCombinedInputsWithMeta,
  createActionSnapshot,
  hasCombinedInputs,
} from './skills';

/**
 * Pure deterministic Lifeskill Party Mirroring Engine (all 6 Lifeskill categories:
 * Gathering, Processing/Workshop, Magic, Guile & Trade, Lore & Exploration, Science & Medicine).
 * Zero React/DOM/window/document/localStorage/Date.now/Math.random usage.
 */

export function isLifeskillPartyMode(mode: PartyMode): boolean {
  return isAssistPartyMode(mode);
}

export function getActiveLifeskillPartyFollowerIds(
  state: SaveState,
  leaderId: string
): string[] {
  const party = state.account.partyState;
  if (!party || !party.active) return [];
  if (party.leaderId !== leaderId) return [];
  if (!isLifeskillPartyMode(party.mode)) return [];
  if (party.autoFollowLeader === false) return [];

  const followers: string[] = [];
  for (let i = 0; i < party.members.length; i++) {
    const m = party.members[i];
    if (m.characterId === leaderId || m.standby) continue;
    if (state.characters[m.characterId]) {
      followers.push(m.characterId);
    }
  }
  return followers;
}

export interface LifeskillPartyUiSummary {
  active: boolean;
  isLifeskillMode: boolean;
  isLeader: boolean;
  totalActiveCount: number;
  followerIds: string[];
  mode: PartyMode | null;
  leaderId: string | null;
  leaderName: string | null;
  leaderClassId: ContentId | null;
  mirroredCount: number;
  currentTaskLabel: string | null;
}

export function getLifeskillPartySummary(
  state: SaveState,
  activeCharId: string
): LifeskillPartyUiSummary {
  const party = state.account.partyState;
  if (!party || !party.active) {
    return {
      active: false,
      isLifeskillMode: false,
      isLeader: false,
      totalActiveCount: 1,
      followerIds: [],
      mode: null,
      leaderId: null,
      leaderName: null,
      leaderClassId: null,
      mirroredCount: 0,
      currentTaskLabel: null,
    };
  }
  const leader = state.characters[party.leaderId];
  const isLsMode = isLifeskillPartyMode(party.mode);
  const followerIds = isLsMode ? getActiveLifeskillPartyFollowerIds(state, party.leaderId) : [];
  const activeMembers = party.members.filter(
    (m) => !m.standby && Boolean(state.characters[m.characterId])
  );
  let mirroredCount = 0;
  for (let i = 0; i < followerIds.length; i++) {
    const ch = state.characters[followerIds[i]];
    if (ch?.activeTask.mirroredFromPartyId === party.id) {
      mirroredCount++;
    }
  }
  const currentTaskLabel =
    leader && (leader.activeTask.kind === 'skill' || leader.activeTask.kind === 'craft')
      ? leader.activeTask.label ?? leader.activeTask.targetId ?? null
      : null;

  return {
    active: true,
    isLifeskillMode: isLsMode,
    isLeader: party.leaderId === activeCharId,
    totalActiveCount: Math.max(1, activeMembers.length),
    followerIds,
    mode: party.mode,
    leaderId: party.leaderId,
    leaderName: leader?.name ?? null,
    leaderClassId: leader?.classId ?? null,
    mirroredCount,
    currentTaskLabel,
  };
}

export type ResolvedMirroredAction =
  | { status: 'exact'; actionDef: ActionDef }
  | { status: 'fallback'; actionDef: ActionDef }
  | { status: 'blocked'; reason: 'missing_inputs' | 'missing_tool'; candidateAction?: ActionDef };

export function resolveMirroredActionForMember(params: {
  targetAction: ActionDef;
  member: CharacterState;
  state: SaveState;
  registry?: ContentRegistry;
  ignoreReqs?: boolean;
}): ResolvedMirroredAction {
  const { targetAction, member, state, ignoreReqs = false } = params;
  const registry = params.registry ?? contentRegistry;

  if (
    ignoreReqs ||
    (canStartAction(targetAction, member, state.account, registry) &&
      hasCombinedInputs(member.inventory, state.sharedBank.items, targetAction.inputs))
  ) {
    return { status: 'exact', actionDef: targetAction };
  }

  // Level-adaptive fallback in the SAME skill: highest eligible action first
  const candidates = [...registry.actions.bySkill(targetAction.skillId)].sort(
    (a, b) => b.levelReq - a.levelReq || a.id.localeCompare(b.id)
  );

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.id === targetAction.id) continue;
    if (
      canStartAction(cand, member, state.account, registry) &&
      hasCombinedInputs(member.inventory, state.sharedBank.items, cand.inputs)
    ) {
      return { status: 'fallback', actionDef: cand };
    }
  }

  // Diagnose why no action in this skill can currently run
  if (canStartAction(targetAction, member, state.account, registry)) {
    return { status: 'blocked', reason: 'missing_inputs', candidateAction: targetAction };
  }
  for (let i = 0; i < candidates.length; i++) {
    if (canStartAction(candidates[i], member, state.account, registry)) {
      return { status: 'blocked', reason: 'missing_inputs', candidateAction: candidates[i] };
    }
  }

  return { status: 'blocked', reason: 'missing_tool', candidateAction: targetAction };
}

export type ResolvedMirroredRecipe =
  | { status: 'exact'; recipeDef: RecipeDef }
  | { status: 'fallback'; recipeDef: RecipeDef }
  | {
      status: 'blocked';
      reason: 'missing_inputs' | 'missing_tool' | 'inventory_full';
      candidateRecipe?: RecipeDef;
    };

export function resolveMirroredRecipeForMember(params: {
  targetRecipe: RecipeDef;
  member: CharacterState;
  state: SaveState;
  registry?: ContentRegistry;
  ignoreReqs?: boolean;
}): ResolvedMirroredRecipe {
  const { targetRecipe, member, state, ignoreReqs = false } = params;
  const registry = params.registry ?? contentRegistry;

  const exactBlocking = getRecipeBlockingStatus(
    targetRecipe,
    member,
    state.account,
    registry,
    state.sharedBank.items
  );
  if (ignoreReqs || exactBlocking.canCraft) {
    return { status: 'exact', recipeDef: targetRecipe };
  }

  // If the member meets level/station/tool for the exact recipe and is ONLY missing inputs or bag space,
  // check if any same-skill recipe is craftable, otherwise report missing_inputs / inventory_full cleanly.
  const candidates = [...registry.recipes.bySkill(targetRecipe.skillId)].sort(
    (a, b) => b.levelReq - a.levelReq || a.id.localeCompare(b.id)
  );

  // Only fall back to a different recipe when underleveled or missing tool/station for the leader's recipe.
  // When inputs for the leader's exact recipe run dry, do NOT randomly consume other bank materials unless
  // the alt was genuinely ineligible (level/tool/station).
  const needsFallback =
    exactBlocking.missingLevel || exactBlocking.missingTool || exactBlocking.missingStation;

  if (needsFallback) {
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (cand.id === targetRecipe.id) continue;
      const st = getRecipeBlockingStatus(cand, member, state.account, registry, state.sharedBank.items);
      if (st.canCraft) {
        return { status: 'fallback', recipeDef: cand };
      }
    }
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const st = getRecipeBlockingStatus(cand, member, state.account, registry, state.sharedBank.items);
      if (!st.missingLevel && !st.missingStation && !st.missingTool) {
        return {
          status: 'blocked',
          reason: st.inventoryFull ? 'inventory_full' : 'missing_inputs',
          candidateRecipe: cand,
        };
      }
    }
    return { status: 'blocked', reason: 'missing_tool', candidateRecipe: targetRecipe };
  }

  return {
    status: 'blocked',
    reason: exactBlocking.inventoryFull ? 'inventory_full' : 'missing_inputs',
    candidateRecipe: targetRecipe,
  };
}

function capturePreMirrorSnapshotIfNeeded(
  member: CharacterState,
  partyMember: PartyMemberState,
  partyId: string,
  totalTicks: number
): void {
  if (!member.activeTask.mirroredFromPartyId && !partyMember.preMirrorSnapshot) {
    partyMember.preMirrorSnapshot = {
      partyId,
      pausedAtTick: totalTicks,
      activeTask: structuredClone(member.activeTask),
    };
  }
  // Lifeskill mirroring NEVER sets PAUSED_IN_PARTY
  member.partyPaused = false;
  if (member.activeTask.pausedReason === 'PAUSED_IN_PARTY') {
    member.activeTask.pausedReason = undefined;
  }
}

function startMirroredActionOnMember(params: {
  state: SaveState;
  partyId: string;
  partyMember: PartyMemberState;
  member: CharacterState;
  targetAction: ActionDef;
  ignoreReqs: boolean;
  instantActs: boolean;
  registry: ContentRegistry;
}): void {
  const { state, partyId, partyMember, member, targetAction, ignoreReqs, instantActs, registry } =
    params;

  capturePreMirrorSnapshotIfNeeded(member, partyMember, partyId, state.totalTicks);

  // Cleanly exit any solo combat state before starting a mirrored lifeskill task
  if (member.activeTask.kind === 'combat' || member.activeTask.kind === 'dungeon') {
    member.combatState = undefined;
  }

  const resolved = resolveMirroredActionForMember({
    targetAction,
    member,
    state,
    registry,
    ignoreReqs,
  });

  if (resolved.status === 'blocked') {
    const blockedAct = resolved.candidateAction ?? targetAction;
    member.activeTask = {
      kind: 'skill',
      targetId: blockedAct.id,
      label: registry.strings.t(blockedAct.nameKey),
      progressTicks: 0,
      durationTicks: Math.max(10, blockedAct.durationTicks),
      cyclesCompleted: 0,
      pausedReason: resolved.reason,
      mirroredFromPartyId: partyId,
      mirroredLeaderTargetId: targetAction.id,
      mirroredFallback: blockedAct.id !== targetAction.id,
    };
    partyMember.mirroredTargetId = blockedAct.id;
    partyMember.mirroredFallback = blockedAct.id !== targetAction.id;
    partyMember.mirroredBlockedReason = resolved.reason;
    return;
  }

  const chosen = resolved.actionDef;
  const bonuses = computeSkillBonuses(
    member,
    state.account,
    {
      skillId: chosen.skillId,
      masteryId: chosen.masteryId,
      toolType: chosen.toolReq?.toolType,
    },
    registry
  );
  const computedDuration = computeEffectiveDurationTicks(chosen.durationTicks, bonuses.speedPct);
  const effectiveDuration = instantActs ? 10 : computedDuration;
  const equippedTool = chosen.toolReq
    ? findEquippedTool(member, chosen.toolReq.toolType, registry)
    : null;
  const effectiveToolTier = equippedTool
    ? equippedTool.toolDef.tier * (equippedTool.isBroken ? 0.01 : 1)
    : 0;
  const snapshot = createActionSnapshot(chosen, effectiveDuration, effectiveToolTier, registry);

  if (
    !ignoreReqs &&
    snapshot.inputs.length > 0 &&
    !consumeCombinedInputs(member.inventory, state.sharedBank.items, snapshot.inputs)
  ) {
    member.activeTask = {
      kind: 'skill',
      targetId: chosen.id,
      label: registry.strings.t(chosen.nameKey),
      progressTicks: 0,
      durationTicks: effectiveDuration,
      cyclesCompleted: 0,
      pausedReason: 'missing_inputs',
      mirroredFromPartyId: partyId,
      mirroredLeaderTargetId: targetAction.id,
      mirroredFallback: resolved.status === 'fallback',
    };
    partyMember.mirroredTargetId = chosen.id;
    partyMember.mirroredFallback = resolved.status === 'fallback';
    partyMember.mirroredBlockedReason = 'missing_inputs';
    return;
  }

  member.activeTask = {
    kind: 'skill',
    targetId: chosen.id,
    label: registry.strings.t(chosen.nameKey),
    progressTicks: 0,
    durationTicks: effectiveDuration,
    cyclesCompleted: 0,
    inputsConsumedForCycle: true,
    snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
    actionSnapshot: snapshot,
    mirroredFromPartyId: partyId,
    mirroredLeaderTargetId: targetAction.id,
    mirroredFallback: resolved.status === 'fallback',
  };
  partyMember.mirroredTargetId = chosen.id;
  partyMember.mirroredFallback = resolved.status === 'fallback';
  partyMember.mirroredBlockedReason = undefined;
}

function startMirroredRecipeOnMember(params: {
  state: SaveState;
  partyId: string;
  partyMember: PartyMemberState;
  member: CharacterState;
  targetRecipe: RecipeDef;
  ignoreReqs: boolean;
  instantActs: boolean;
  registry: ContentRegistry;
}): void {
  const { state, partyId, partyMember, member, targetRecipe, ignoreReqs, instantActs, registry } =
    params;

  capturePreMirrorSnapshotIfNeeded(member, partyMember, partyId, state.totalTicks);

  if (member.activeTask.kind === 'combat' || member.activeTask.kind === 'dungeon') {
    member.combatState = undefined;
  }

  const resolved = resolveMirroredRecipeForMember({
    targetRecipe,
    member,
    state,
    registry,
    ignoreReqs,
  });

  if (resolved.status === 'blocked') {
    const blockedRec = resolved.candidateRecipe ?? targetRecipe;
    member.activeTask = {
      kind: 'craft',
      targetId: blockedRec.id,
      label: registry.strings.t(blockedRec.nameKey),
      progressTicks: 0,
      durationTicks: Math.max(10, blockedRec.durationTicks),
      cyclesCompleted: 0,
      pausedReason: resolved.reason,
      mirroredFromPartyId: partyId,
      mirroredLeaderTargetId: targetRecipe.id,
      mirroredFallback: blockedRec.id !== targetRecipe.id,
    };
    partyMember.mirroredTargetId = blockedRec.id;
    partyMember.mirroredFallback = blockedRec.id !== targetRecipe.id;
    partyMember.mirroredBlockedReason = resolved.reason;
    return;
  }

  const chosen = resolved.recipeDef;
  let avgInputTierRank = 1;
  let minInputTierRank: number | undefined;
  let maxInputTierRank: number | undefined;

  if (!ignoreReqs) {
    const consumed = consumeCombinedInputsWithMeta(
      member.inventory,
      state.sharedBank.items,
      chosen.inputs,
      registry,
      true
    );
    if (!consumed.ok) {
      member.activeTask = {
        kind: 'craft',
        targetId: chosen.id,
        label: registry.strings.t(chosen.nameKey),
        progressTicks: 0,
        durationTicks: Math.max(10, chosen.durationTicks),
        cyclesCompleted: 0,
        pausedReason: 'missing_inputs',
        mirroredFromPartyId: partyId,
        mirroredLeaderTargetId: targetRecipe.id,
        mirroredFallback: resolved.status === 'fallback',
      };
      partyMember.mirroredTargetId = chosen.id;
      partyMember.mirroredFallback = resolved.status === 'fallback';
      partyMember.mirroredBlockedReason = 'missing_inputs';
      return;
    }
    if (!consumeRecipeCurrencyCosts(chosen, state.account)) {
      member.activeTask = {
        kind: 'craft',
        targetId: chosen.id,
        label: registry.strings.t(chosen.nameKey),
        progressTicks: 0,
        durationTicks: Math.max(10, chosen.durationTicks),
        cyclesCompleted: 0,
        pausedReason: 'missing_inputs',
        mirroredFromPartyId: partyId,
        mirroredLeaderTargetId: targetRecipe.id,
        mirroredFallback: resolved.status === 'fallback',
      };
      partyMember.mirroredTargetId = chosen.id;
      partyMember.mirroredFallback = resolved.status === 'fallback';
      partyMember.mirroredBlockedReason = 'missing_inputs';
      return;
    }
    avgInputTierRank = consumed.avgInputTierRank;
    minInputTierRank = consumed.minInputTierRank;
    maxInputTierRank = consumed.maxInputTierRank;
  }

  const snapshot = createRecipeSnapshot({
    recipe: chosen,
    character: member,
    account: state.account,
    avgInputTierRank,
    minInputTierRank,
    maxInputTierRank,
    registry,
  });
  if (instantActs) {
    snapshot.durationTicks = 10;
  }

  member.activeTask = {
    kind: 'craft',
    targetId: chosen.id,
    label: registry.strings.t(chosen.nameKey),
    progressTicks: 0,
    durationTicks: snapshot.durationTicks,
    cyclesCompleted: 0,
    inputsConsumedForCycle: true,
    snapshotInputs: snapshot.inputs.map((i) => ({ ...i })),
    actionSnapshot: snapshot,
    mirroredFromPartyId: partyId,
    mirroredLeaderTargetId: targetRecipe.id,
    mirroredFallback: resolved.status === 'fallback',
  };
  partyMember.mirroredTargetId = chosen.id;
  partyMember.mirroredFallback = resolved.status === 'fallback';
  partyMember.mirroredBlockedReason = undefined;
}

export function mirrorLeaderActionToFollowersOnDraft(params: {
  state: SaveState;
  leaderId: string;
  actionDef: ActionDef;
  ignoreReqs: boolean;
  instantActs: boolean;
  registry?: ContentRegistry;
}): number {
  const { state, leaderId, actionDef, ignoreReqs, instantActs } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  if (!party || !party.active || party.leaderId !== leaderId) return 0;
  if (!isLifeskillPartyMode(party.mode) || party.autoFollowLeader === false) return 0;

  let mirrored = 0;
  for (let i = 0; i < party.members.length; i++) {
    const pm = party.members[i];
    if (pm.characterId === leaderId || pm.standby) continue;
    const member = state.characters[pm.characterId];
    if (!member) continue;
    startMirroredActionOnMember({
      state,
      partyId: party.id,
      partyMember: pm,
      member,
      targetAction: actionDef,
      ignoreReqs,
      instantActs,
      registry,
    });
    mirrored++;
  }
  syncPartyMemberStatesInPlace(state);
  return mirrored;
}

export function mirrorLeaderRecipeToFollowersOnDraft(params: {
  state: SaveState;
  leaderId: string;
  recipeDef: RecipeDef;
  ignoreReqs: boolean;
  instantActs: boolean;
  registry?: ContentRegistry;
}): number {
  const { state, leaderId, recipeDef, ignoreReqs, instantActs } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  if (!party || !party.active || party.leaderId !== leaderId) return 0;
  if (!isLifeskillPartyMode(party.mode) || party.autoFollowLeader === false) return 0;

  let mirrored = 0;
  for (let i = 0; i < party.members.length; i++) {
    const pm = party.members[i];
    if (pm.characterId === leaderId || pm.standby) continue;
    const member = state.characters[pm.characterId];
    if (!member) continue;
    startMirroredRecipeOnMember({
      state,
      partyId: party.id,
      partyMember: pm,
      member,
      targetRecipe: recipeDef,
      ignoreReqs,
      instantActs,
      registry,
    });
    mirrored++;
  }
  syncPartyMemberStatesInPlace(state);
  return mirrored;
}

export function stopMirroredLifeskillFollowersOnDraft(params: {
  state: SaveState;
  leaderId?: string;
}): number {
  const { state, leaderId } = params;
  const party = state.account.partyState;
  if (!party) return 0;
  if (leaderId && party.leaderId !== leaderId) return 0;

  let restored = 0;
  for (let i = 0; i < party.members.length; i++) {
    const pm = party.members[i];
    if (pm.characterId === party.leaderId) continue;
    const ch = state.characters[pm.characterId];
    if (!ch) continue;
    if (pm.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
      restoreMirroredMemberSnapshotInPlace(ch, pm);
      restored++;
    }
  }
  syncPartyMemberStatesInPlace(state);
  return restored;
}

/**
 * Synchronizes active (non-STANDBY) followers with the Leader's currently running lifeskill task
 * when forming a lifeskill party, switching into gathering/crafting mode, resuming a follower
 * from STANDBY, or toggling autoFollowLeader.
 */
export function syncActiveLifeskillMirrorForPartyOnDraft(params: {
  state: SaveState;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): void {
  const { state } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  if (!party || !party.active) return;

  if (!isLifeskillPartyMode(party.mode) || party.autoFollowLeader === false) {
    stopMirroredLifeskillFollowersOnDraft({ state });
    return;
  }

  const leader = state.characters[party.leaderId];
  if (!leader) return;
  const ignoreReqs = Boolean(state.settings.devCheats?.ignoreRequirements);
  const instantActs = Boolean(state.settings.devCheats?.instantActions);

  if (leader.activeTask.kind === 'skill' && leader.activeTask.targetId) {
    const act = registry.actions.get(leader.activeTask.targetId);
    if (!act) return;
    for (let i = 0; i < party.members.length; i++) {
      const pm = party.members[i];
      if (pm.characterId === party.leaderId || pm.standby) continue;
      const member = state.characters[pm.characterId];
      if (!member) continue;
      if (
        member.activeTask.mirroredFromPartyId === party.id &&
        member.activeTask.mirroredLeaderTargetId === act.id &&
        !member.activeTask.pausedReason
      ) {
        continue;
      }
      startMirroredActionOnMember({
        state,
        partyId: party.id,
        partyMember: pm,
        member,
        targetAction: act,
        ignoreReqs,
        instantActs,
        registry,
      });
    }
    syncPartyMemberStatesInPlace(state);
    return;
  }

  if (leader.activeTask.kind === 'craft' && leader.activeTask.targetId) {
    const rec = registry.recipes.get(leader.activeTask.targetId);
    if (!rec) return;
    for (let i = 0; i < party.members.length; i++) {
      const pm = party.members[i];
      if (pm.characterId === party.leaderId || pm.standby) continue;
      const member = state.characters[pm.characterId];
      if (!member) continue;
      if (
        member.activeTask.mirroredFromPartyId === party.id &&
        member.activeTask.mirroredLeaderTargetId === rec.id &&
        !member.activeTask.pausedReason
      ) {
        continue;
      }
      startMirroredRecipeOnMember({
        state,
        partyId: party.id,
        partyMember: pm,
        member,
        targetRecipe: rec,
        ignoreReqs,
        instantActs,
        registry,
      });
    }
    syncPartyMemberStatesInPlace(state);
  }
}
