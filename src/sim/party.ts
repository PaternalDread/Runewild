import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { EQUIP_SLOTS } from './inventory';
import type {
  ActiveTaskState,
  CharacterState,
  ContentId,
  DungeonDifficultyId,
  PartyMemberState,
  PartyMode,
  PartyRole,
  PersistentPartyState,
  SaveState,
  SimEvent,
  TickCount,
} from '../types/schema';

export const MAX_PARTY_SIZE = 8;

const TANK_CLASSES = new Set<ContentId>(['guardian', 'paladin', 'warrior']);
const HEALER_CLASSES = new Set<ContentId>(['cleric', 'druid', 'shaman']);
const SUPPORT_CLASSES = new Set<ContentId>(['bard', 'artificer']);
const HYBRID_CLASSES = new Set<ContentId>(['spellblade', 'monk', 'beastmaster']);

export function inferDefaultPartyRole(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): PartyRole {
  const offhand = character.equipment.off_hand;
  const offDef = offhand ? registry.items.get(offhand.itemId) : undefined;
  if (offDef?.weaponClass === 'shield' || TANK_CLASSES.has(character.classId)) {
    return 'tank';
  }
  if (HEALER_CLASSES.has(character.classId)) return 'healer';
  if (SUPPORT_CLASSES.has(character.classId)) return 'support';
  if (HYBRID_CLASSES.has(character.classId)) return 'hybrid';
  return 'dps';
}

function cloneActiveTask(task: ActiveTaskState): ActiveTaskState {
  return {
    kind: task.kind,
    targetId: task.targetId,
    label: task.label,
    progressTicks: task.progressTicks,
    durationTicks: task.durationTicks,
    cyclesCompleted: task.cyclesCompleted,
    inputsConsumedForCycle: task.inputsConsumedForCycle,
    snapshotInputs: task.snapshotInputs ? task.snapshotInputs.map((i) => ({ ...i })) : undefined,
    actionSnapshot: task.actionSnapshot,
    queueEntryId: task.queueEntryId,
    pausedReason: task.pausedReason,
  };
}

export function restorePausedMemberSnapshotInPlace(member: CharacterState): void {
  member.partyPaused = false;
  if (member.pausedPartySnapshot) {
    const restored = cloneActiveTask(member.pausedPartySnapshot.activeTask);
    if (restored.pausedReason === 'PAUSED_IN_PARTY') {
      restored.pausedReason = undefined;
    }
    member.activeTask = restored;
    member.pausedPartySnapshot = undefined;
  } else if (member.activeTask.pausedReason === 'PAUSED_IN_PARTY') {
    member.activeTask.pausedReason = undefined;
  }
}

export function disbandPartyOnDraft(params: {
  state: SaveState;
  events: SimEvent[];
}): boolean {
  const { state, events } = params;
  const party = state.account.partyState;
  if (!party) return false;

  for (const m of party.members) {
    const ch = state.characters[m.characterId];
    if (!ch) continue;
    if (ch.id !== party.leaderId) {
      restorePausedMemberSnapshotInPlace(ch);
    }
  }

  const leader = state.characters[party.leaderId];
  if (leader?.combatState?.partyMembers) {
    leader.combatState.partyMembers = undefined;
  }

  state.account.partyState = null;
  events.push({
    type: 'PARTY_UPDATED',
    partyId: null,
    memberIds: [],
    active: false,
  });
  return true;
}

export function formPartyOnDraft(params: {
  state: SaveState;
  mode: PartyMode;
  leaderId: string;
  memberIds: string[];
  roles?: Record<string, PartyRole>;
  targetRegionId?: ContentId;
  targetDungeonId?: ContentId;
  difficulty?: DungeonDifficultyId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): PersistentPartyState | null {
  const {
    state,
    mode,
    leaderId,
    memberIds,
    roles,
    targetRegionId,
    targetDungeonId,
    difficulty,
    events,
  } = params;
  const registry = params.registry ?? contentRegistry;
  const leader = state.characters[leaderId];
  if (!leader) return null;

  // Cleanly disband any prior party before forming a new one
  if (state.account.partyState) {
    disbandPartyOnDraft({ state, events });
  }

  const uniqueMemberIds: string[] = [leader.id];
  for (const id of memberIds) {
    if (uniqueMemberIds.length >= MAX_PARTY_SIZE) break;
    if (id === leader.id || uniqueMemberIds.includes(id)) continue;
    if (!state.characters[id]) continue;
    uniqueMemberIds.push(id);
  }

  const partyId = `party_${state.totalTicks}_${leader.id}`;
  const shouldPauseAlts = mode !== 'gathering';
  const members: PartyMemberState[] = [];

  for (const id of uniqueMemberIds) {
    const ch = state.characters[id];
    if (!ch) continue;
    const role: PartyRole = roles?.[id] ?? inferDefaultPartyRole(ch, registry);
    let pausedSnapshot: PartyMemberState['pausedSnapshot'];

    if (shouldPauseAlts && id !== leader.id) {
      const snap = {
        partyId,
        pausedAtTick: state.totalTicks,
        activeTask: cloneActiveTask(ch.activeTask),
      };
      ch.partyPaused = true;
      ch.pausedPartySnapshot = snap;
      ch.activeTask = {
        ...cloneActiveTask(ch.activeTask),
        pausedReason: 'PAUSED_IN_PARTY',
      };
      pausedSnapshot = snap;
    } else if (!shouldPauseAlts) {
      // Cooperative gathering NEVER pauses alts
      ch.partyPaused = false;
      ch.pausedPartySnapshot = undefined;
      if (ch.activeTask.pausedReason === 'PAUSED_IN_PARTY') {
        ch.activeTask.pausedReason = undefined;
      }
    }

    members.push({
      characterId: id,
      role,
      pausedSnapshot,
      contributedTicks: 0,
    });
  }

  const party: PersistentPartyState = {
    id: partyId,
    mode,
    leaderId: leader.id,
    members,
    targetRegionId,
    targetDungeonId,
    difficulty,
    createdAtTick: state.totalTicks,
    sharedYieldPool: mode === 'gathering' ? {} : undefined,
    active: true,
  };

  state.account.partyState = party;
  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: uniqueMemberIds,
    active: true,
  });

  return party;
}

export function setPartyMemberRoleOnDraft(params: {
  state: SaveState;
  characterId: string;
  role: PartyRole;
  events: SimEvent[];
}): boolean {
  const { state, characterId, role, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  const member = party.members.find((m) => m.characterId === characterId);
  if (!member) return false;

  member.role = role;
  const leader = state.characters[party.leaderId];
  const combatMember = leader?.combatState?.partyMembers?.find(
    (pm) => pm.characterId === characterId
  );
  if (combatMember) {
    combatMember.role = role;
  }

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: true,
  });
  return true;
}

export function leavePartyOnDraft(params: {
  state: SaveState;
  characterId: string;
  events: SimEvent[];
}): boolean {
  const { state, characterId, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;

  const idx = party.members.findIndex((m) => m.characterId === characterId);
  if (idx < 0) return false;

  if (characterId === party.leaderId || party.members.length <= 2) {
    return disbandPartyOnDraft({ state, events });
  }

  const leaving = state.characters[characterId];
  if (leaving) {
    restorePausedMemberSnapshotInPlace(leaving);
  }
  party.members.splice(idx, 1);

  const leader = state.characters[party.leaderId];
  if (leader?.combatState?.partyMembers) {
    leader.combatState.partyMembers = leader.combatState.partyMembers.filter(
      (pm) => pm.characterId !== characterId
    );
  }

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: true,
  });
  return true;
}

export interface GatheringPartyAura {
  activeMembers: number;
  speedPct: number;
  yieldPct: number;
  qsBonus: number;
  rareNodePct: number;
}

/**
 * Cooperative Gathering Party Aura:
 * +3% speed, +4% yield, +0.05 QS, +2% rare-node per extra active member (capped at 7 extra = 8 total).
 */
export function computeGatheringPartyAura(
  state: SaveState,
  characterId: string
): GatheringPartyAura {
  const party = state.account.partyState;
  if (!party || !party.active || party.mode !== 'gathering') {
    return { activeMembers: 1, speedPct: 0, yieldPct: 0, qsBonus: 0, rareNodePct: 0 };
  }
  const isMember = party.members.some((m) => m.characterId === characterId);
  if (!isMember) {
    return { activeMembers: 1, speedPct: 0, yieldPct: 0, qsBonus: 0, rareNodePct: 0 };
  }
  let activeCount = 0;
  for (const m of party.members) {
    const ch = state.characters[m.characterId];
    if (ch && !ch.partyPaused) {
      activeCount++;
    }
  }
  const activeMembers = Math.max(1, Math.min(MAX_PARTY_SIZE, activeCount));
  const extra = Math.max(0, activeMembers - 1);
  return {
    activeMembers,
    speedPct: Math.min(21, extra * 3),
    yieldPct: Math.min(28, extra * 4),
    qsBonus: Number(Math.min(0.35, extra * 0.05).toFixed(2)),
    rareNodePct: Math.min(14, extra * 2),
  };
}

export interface CooperativeYieldParticipant {
  characterId: string;
  skillLevel: number;
  contributedTicks: number;
}

/**
 * Deterministic proportional split of cooperative gathering yield across participants.
 * Guarantees exact integer sum === totalYield with deterministic tie-breaking by characterId.
 */
export function computeCooperativeYieldShare(
  participants: readonly CooperativeYieldParticipant[],
  totalYield: number
): Record<string, number> {
  const out: Record<string, number> = {};
  const safeTotal = Math.max(0, Math.floor(totalYield));
  if (participants.length === 0 || safeTotal === 0) {
    for (const p of participants) out[p.characterId] = 0;
    return out;
  }

  const weights = participants.map((p) => ({
    characterId: p.characterId,
    weight: Math.max(1, p.skillLevel) * Math.max(1, p.contributedTicks),
  }));
  const sumWeight = weights.reduce((acc, w) => acc + w.weight, 0);

  let assigned = 0;
  const remainders: { characterId: string; frac: number }[] = [];
  for (const w of weights) {
    const exact = (safeTotal * w.weight) / sumWeight;
    const base = Math.floor(exact);
    out[w.characterId] = base;
    assigned += base;
    remainders.push({ characterId: w.characterId, frac: exact - base });
  }

  remainders.sort((a, b) => {
    if (b.frac !== a.frac) return b.frac - a.frac;
    return a.characterId.localeCompare(b.characterId);
  });

  let leftover = safeTotal - assigned;
  let idx = 0;
  while (leftover > 0 && remainders.length > 0) {
    const pick = remainders[idx % remainders.length];
    out[pick.characterId] = (out[pick.characterId] ?? 0) + 1;
    leftover--;
    idx++;
  }

  return out;
}

/**
 * Party Wipe Policy:
 * - 15% durability loss across party members' equipped gear (never destroys gear).
 * - Restores every non-leader alt's exact paused task snapshot so remaining offline ticks resume alt queues cleanly.
 * - Disbands the active combat/dungeon/raid party cleanly.
 */
export function applyPartyWipeOnDraft(params: {
  state: SaveState;
  leaderId: string;
  wipeTick: TickCount;
  events: SimEvent[];
}): { durabilityDamagedMembers: number; restoredMemberIds: string[] } {
  const { state, leaderId, events } = params;
  const party = state.account.partyState;
  const restoredMemberIds: string[] = [];
  let durabilityDamagedMembers = 0;

  const targetIds = new Set<string>([leaderId]);
  if (party && party.active && party.leaderId === leaderId) {
    for (const m of party.members) targetIds.add(m.characterId);
  }
  const leader = state.characters[leaderId];
  if (leader?.combatState?.partyMembers) {
    for (const pm of leader.combatState.partyMembers) targetIds.add(pm.characterId);
  }

  for (const id of targetIds) {
    const ch = state.characters[id];
    if (!ch) continue;
    let damagedAny = false;
    for (const slot of EQUIP_SLOTS) {
      const inst = ch.equipment[slot];
      if (!inst || !inst.maxDurability || inst.maxDurability <= 0) continue;
      const loss = Math.max(1, Math.round(inst.maxDurability * 0.15));
      inst.durability = Math.max(0, (inst.durability ?? inst.maxDurability) - loss);
      damagedAny = true;
    }
    if (damagedAny) durabilityDamagedMembers++;

    if (id !== leaderId) {
      restorePausedMemberSnapshotInPlace(ch);
      restoredMemberIds.push(id);
    }
  }

  if (leader?.combatState?.partyMembers) {
    leader.combatState.partyMembers = undefined;
  }
  if (party && party.leaderId === leaderId) {
    state.account.partyState = null;
    events.push({
      type: 'PARTY_UPDATED',
      partyId: null,
      memberIds: [],
      active: false,
    });
  }

  return { durabilityDamagedMembers, restoredMemberIds };
}
