import type { ContentRegistry } from '../registry/contentRegistry';
import { contentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  DungeonDifficultyId,
  PartyLootPolicy,
  PartyMemberActivityState,
  PartyMemberState,
  PartyMode,
  PartyPreset,
  PartyRole,
  PersistentPartyState,
  SaveState,
  SimEvent,
} from '../types/schema';

export const MAX_PARTY_SIZE = 8;
export const MAX_PARTY_PRESETS = 12;

export function isCombatPartyMode(mode: PartyMode): boolean {
  return mode === 'combat' || mode === 'dungeon' || mode === 'raid' || mode === 'infinite';
}

export function isAssistPartyMode(mode: PartyMode): boolean {
  return mode === 'gathering' || mode === 'crafting';
}

export function inferDefaultPartyRole(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): PartyRole {
  const cls = registry.classes.get(character.classId);
  if (!cls) return 'dps';
  const idStr = `${cls.id} ${character.subclassId ?? ''} ${cls.category}`.toLowerCase();
  if (
    idStr.includes('guardian') ||
    idStr.includes('bulwark') ||
    idStr.includes('vanguard') ||
    idStr.includes('paladin') ||
    idStr.includes('sentinel') ||
    (cls.id === 'warrior' && cls.allowShield)
  ) {
    return 'tank';
  }
  if (
    idStr.includes('cleric') ||
    idStr.includes('druid') ||
    idStr.includes('priest') ||
    idStr.includes('medic') ||
    idStr.includes('healer')
  ) {
    return 'healer';
  }
  if (
    cls.category === 'support' ||
    idStr.includes('bard') ||
    idStr.includes('support') ||
    idStr.includes('oracle') ||
    idStr.includes('chronomancer')
  ) {
    return 'support';
  }
  if (idStr.includes('hybrid') || idStr.includes('spellblade') || idStr.includes('warden')) {
    return 'hybrid';
  }
  return 'dps';
}

export function getPartyRoleModifiers(role: PartyRole): {
  damageMult: number;
  defenseMult: number;
  threatMult: number;
  healPowerPct: number;
  partyAuraPct: number;
} {
  switch (role) {
    case 'tank':
      return { damageMult: 0.78, defenseMult: 1.4, threatMult: 2.2, healPowerPct: 0, partyAuraPct: 4 };
    case 'healer':
      return { damageMult: 0.65, defenseMult: 1.05, threatMult: 0.65, healPowerPct: 18, partyAuraPct: 5 };
    case 'support':
      return { damageMult: 0.78, defenseMult: 1.05, threatMult: 0.8, healPowerPct: 8, partyAuraPct: 12 };
    case 'hybrid':
      return { damageMult: 0.92, defenseMult: 1.15, threatMult: 1.1, healPowerPct: 8, partyAuraPct: 6 };
    default:
      return { damageMult: 1.18, defenseMult: 0.95, threatMult: 1.0, healPowerPct: 0, partyAuraPct: 2 };
  }
}

export function restorePausedMemberSnapshotInPlace(member: CharacterState): void {
  const snap = member.pausedPartySnapshot;
  member.partyPaused = false;
  if (snap) {
    member.activeTask = {
      ...snap.activeTask,
      pausedReason: undefined,
    };
    member.pausedPartySnapshot = null;
  } else if (member.activeTask.pausedReason === 'PAUSED_IN_PARTY') {
    member.activeTask = {
      ...member.activeTask,
      pausedReason: undefined,
    };
  }
}

export function restoreMirroredMemberSnapshotInPlace(
  member: CharacterState,
  partyMember?: PartyMemberState
): void {
  const preSnap = partyMember?.preMirrorSnapshot;
  if (preSnap) {
    member.activeTask = structuredClone(preSnap.activeTask);
    if (member.activeTask.pausedReason === 'PAUSED_IN_PARTY') {
      member.activeTask.pausedReason = undefined;
    }
    member.activeTask.mirroredFromPartyId = undefined;
    member.activeTask.mirroredLeaderTargetId = undefined;
    member.activeTask.mirroredFallback = undefined;
  } else if (member.activeTask.mirroredFromPartyId) {
    member.activeTask = {
      kind: 'idle',
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    };
  }
  if (partyMember) {
    partyMember.preMirrorSnapshot = undefined;
    partyMember.mirroredTargetId = undefined;
    partyMember.mirroredFallback = undefined;
    partyMember.mirroredBlockedReason = undefined;
  }
}

function pauseMemberForCombatPartyInPlace(
  member: CharacterState,
  partyId: string,
  totalTicks: number
): PartyMemberState['pausedSnapshot'] {
  if (!member.pausedPartySnapshot) {
    member.pausedPartySnapshot = {
      partyId,
      pausedAtTick: totalTicks,
      activeTask: { ...member.activeTask },
    };
  }
  member.partyPaused = true;
  member.activeTask = {
    ...member.activeTask,
    pausedReason: 'PAUSED_IN_PARTY',
  };
  return member.pausedPartySnapshot;
}

/**
 * Pure deterministic synchronizer for explicit PartyMemberActivityState across all 6 modes:
 * LEADING | ASSISTING | IN_COMBAT | PAUSED_IN_PARTY | STANDBY
 */
export function syncPartyMemberStatesInPlace(state: SaveState): void {
  const party = state.account.partyState;
  if (!party || !party.active) return;

  const leader = state.characters[party.leaderId];
  const leaderInCombat = Boolean(
    leader &&
      leader.combatState &&
      (leader.activeTask.kind === 'combat' || leader.activeTask.kind === 'dungeon')
  );
  const combatMemberIds = new Set<string>(
    leader?.combatState?.partyMembers?.map((pm) => pm.characterId) ?? []
  );

  for (const m of party.members) {
    const ch = state.characters[m.characterId];
    if (!ch) {
      m.state = 'STANDBY';
      continue;
    }

    if (m.characterId === party.leaderId) {
      m.standby = false;
      m.state = 'LEADING';
      continue;
    }

    if (m.standby) {
      if (ch.partyPaused) {
        restorePausedMemberSnapshotInPlace(ch);
      }
      m.pausedSnapshot = undefined;
      m.state = 'STANDBY';
      continue;
    }

    if (isAssistPartyMode(party.mode)) {
      // Gathering & Crafting modes NEVER pause alts; assistants stay active and mirror leader lifeskills
      if (ch.partyPaused) {
        restorePausedMemberSnapshotInPlace(ch);
      }
      m.pausedSnapshot = undefined;
      if (ch.activeTask.mirroredFromPartyId !== party.id) {
        m.mirroredTargetId = undefined;
        m.mirroredFallback = undefined;
        m.mirroredBlockedReason = undefined;
      }
      m.state = 'ASSISTING';
      continue;
    }

    // Combat / Dungeon / Raid / Infinite modes
    if (leaderInCombat && (combatMemberIds.has(m.characterId) || party.autoFollowLeader !== false)) {
      if (!ch.partyPaused) {
        m.pausedSnapshot = pauseMemberForCombatPartyInPlace(ch, party.id, state.totalTicks);
      } else if (ch.pausedPartySnapshot) {
        m.pausedSnapshot = ch.pausedPartySnapshot;
      }
      m.state = 'IN_COMBAT';
    } else if (ch.partyPaused) {
      if (ch.pausedPartySnapshot) {
        m.pausedSnapshot = ch.pausedPartySnapshot;
      }
      m.state = 'PAUSED_IN_PARTY';
    } else {
      m.state = 'STANDBY';
    }
  }
}

export function getActiveCombatPartyFollowerIds(
  state: SaveState,
  leaderId: string
): string[] {
  const party = state.account.partyState;
  if (!party || !party.active) return [];
  if (party.leaderId !== leaderId) return [];
  if (!isCombatPartyMode(party.mode)) return [];
  if (party.autoFollowLeader === false) return [];
  return party.members
    .filter((m) => m.characterId !== leaderId && !m.standby && Boolean(state.characters[m.characterId]))
    .map((m) => m.characterId);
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
    if (m.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
      restoreMirroredMemberSnapshotInPlace(ch, m);
    }
    if (ch.partyPaused || ch.pausedPartySnapshot) {
      restorePausedMemberSnapshotInPlace(ch);
    }
  }

  const leader = state.characters[party.leaderId];
  if (leader?.combatState?.partyMembers) {
    leader.combatState.partyMembers = undefined;
  }

  const oldId = party.id;
  state.account.partyState = null;

  events.push({
    type: 'PARTY_UPDATED',
    partyId: oldId,
    mode: party.mode,
    memberIds: [],
    active: false,
  });
  return true;
}

export function formPartyOnDraft(params: {
  state: SaveState;
  leaderId: string;
  mode: PartyMode;
  memberIds: string[];
  roles?: Record<string, PartyRole>;
  targetRegionId?: ContentId;
  targetDungeonId?: ContentId;
  difficulty?: DungeonDifficultyId;
  lootPolicy?: PartyLootPolicy;
  requireReadyCheck?: boolean;
  autoFollowLeader?: boolean;
  registry?: ContentRegistry;
  events: SimEvent[];
}): PersistentPartyState | null {
  const {
    state,
    leaderId,
    mode,
    memberIds,
    roles,
    targetRegionId,
    targetDungeonId,
    difficulty,
    lootPolicy,
    requireReadyCheck,
    autoFollowLeader,
    events,
  } = params;
  const registry = params.registry ?? contentRegistry;
  const leader = state.characters[leaderId];
  if (!leader) return null;

  const prevSettings = state.account.partyState
    ? {
        lootPolicy: state.account.partyState.lootPolicy,
        requireReadyCheck: state.account.partyState.requireReadyCheck,
        autoFollowLeader: state.account.partyState.autoFollowLeader,
      }
    : undefined;

  if (state.account.partyState) {
    disbandPartyOnDraft({ state, events });
  }

  const orderedIds: string[] = [leaderId];
  for (const id of memberIds) {
    if (orderedIds.length >= MAX_PARTY_SIZE) break;
    if (id === leaderId || orderedIds.includes(id)) continue;
    if (!state.characters[id]) continue;
    orderedIds.push(id);
  }

  const partyId = `party_${state.totalTicks}_${leaderId}`;
  const members: PartyMemberState[] = [];
  const pauseAlts = isCombatPartyMode(mode);

  for (const id of orderedIds) {
    const ch = state.characters[id];
    const role = roles?.[id] ?? inferDefaultPartyRole(ch, registry);
    let pausedSnapshot: PartyMemberState['pausedSnapshot'];

    if (id !== leaderId && pauseAlts) {
      pausedSnapshot = pauseMemberForCombatPartyInPlace(ch, partyId, state.totalTicks);
    } else if (id === leaderId && ch.partyPaused) {
      restorePausedMemberSnapshotInPlace(ch);
    } else if (id !== leaderId && !pauseAlts && ch.partyPaused) {
      restorePausedMemberSnapshotInPlace(ch);
    }

    const initialState: PartyMemberActivityState =
      id === leaderId ? 'LEADING' : pauseAlts ? 'PAUSED_IN_PARTY' : 'ASSISTING';

    members.push({
      characterId: id,
      role,
      state: initialState,
      standby: false,
      pausedSnapshot,
      contributedTicks: 0,
    });
  }

  const party: PersistentPartyState = {
    id: partyId,
    mode,
    leaderId,
    members,
    targetRegionId,
    targetDungeonId,
    difficulty,
    createdAtTick: state.totalTicks,
    sharedYieldPool: {},
    lootPolicy: lootPolicy ?? prevSettings?.lootPolicy ?? 'leader_bag',
    requireReadyCheck: requireReadyCheck ?? prevSettings?.requireReadyCheck ?? true,
    autoFollowLeader: autoFollowLeader ?? prevSettings?.autoFollowLeader ?? true,
    active: true,
  };

  state.account.partyState = party;
  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: orderedIds,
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
  if (!party) return false;
  const member = party.members.find((m) => m.characterId === characterId);
  if (!member) return false;
  member.role = role;

  const leader = state.characters[party.leaderId];
  const cm = leader?.combatState?.partyMembers?.find((m) => m.characterId === characterId);
  if (cm) {
    cm.role = role;
  }

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: party.active,
  });
  return true;
}

export function setPartyLeaderOnDraft(params: {
  state: SaveState;
  leaderId: string;
  events: SimEvent[];
}): boolean {
  const { state, leaderId, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  const targetMember = party.members.find((m) => m.characterId === leaderId);
  const newLeaderChar = state.characters[leaderId];
  if (!targetMember || !newLeaderChar) return false;
  if (party.leaderId === leaderId) return true;

  const oldLeaderId = party.leaderId;
  const oldLeaderChar = state.characters[oldLeaderId];

  // Clear any active combat party reference on old leader before transfer
  if (oldLeaderChar?.combatState?.partyMembers) {
    oldLeaderChar.combatState.partyMembers = undefined;
  }

  // Restore any mirrored lifeskill tasks cleanly across members before leader transfer
  for (const m of party.members) {
    const ch = state.characters[m.characterId];
    if (!ch) continue;
    if (m.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
      restoreMirroredMemberSnapshotInPlace(ch, m);
    }
  }

  // Restore new leader if previously paused as a follower
  if (newLeaderChar.partyPaused || newLeaderChar.pausedPartySnapshot) {
    restorePausedMemberSnapshotInPlace(newLeaderChar);
  }
  targetMember.standby = false;
  targetMember.pausedSnapshot = undefined;

  party.leaderId = leaderId;

  // Move leader to index 0 for deterministic display ordering
  party.members.sort((a, b) => (a.characterId === leaderId ? -1 : b.characterId === leaderId ? 1 : 0));

  // If combat mode, pause previous leader cleanly as follower
  if (oldLeaderChar && isCombatPartyMode(party.mode)) {
    const oldMember = party.members.find((m) => m.characterId === oldLeaderId);
    if (oldMember && !oldMember.standby) {
      oldMember.pausedSnapshot = pauseMemberForCombatPartyInPlace(
        oldLeaderChar,
        party.id,
        state.totalTicks
      );
    }
  }

  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: party.active,
  });
  return true;
}

export function setPartyModeOnDraft(params: {
  state: SaveState;
  mode: PartyMode;
  events: SimEvent[];
}): boolean {
  const { state, mode, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  if (party.mode === mode) return true;

  party.mode = mode;
  const pauseAlts = isCombatPartyMode(mode);

  for (const m of party.members) {
    if (m.characterId === party.leaderId) continue;
    const ch = state.characters[m.characterId];
    if (!ch) continue;
    if (pauseAlts) {
      if (m.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
        restoreMirroredMemberSnapshotInPlace(ch, m);
      }
      if (!m.standby) {
        m.pausedSnapshot = pauseMemberForCombatPartyInPlace(ch, party.id, state.totalTicks);
      }
    } else {
      restorePausedMemberSnapshotInPlace(ch);
      m.pausedSnapshot = undefined;
    }
  }

  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: party.active,
  });
  return true;
}

export function setPartyMemberStandbyOnDraft(params: {
  state: SaveState;
  characterId: string;
  standby: boolean;
  events: SimEvent[];
}): boolean {
  const { state, characterId, standby, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  if (party.leaderId === characterId) return false;

  const member = party.members.find((m) => m.characterId === characterId);
  const ch = state.characters[characterId];
  if (!member || !ch) return false;

  member.standby = standby;
  if (standby) {
    if (member.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
      restoreMirroredMemberSnapshotInPlace(ch, member);
    }
    if (ch.partyPaused || ch.pausedPartySnapshot) {
      restorePausedMemberSnapshotInPlace(ch);
    }
    member.pausedSnapshot = undefined;
    const leader = state.characters[party.leaderId];
    if (leader?.combatState?.partyMembers) {
      leader.combatState.partyMembers = leader.combatState.partyMembers.filter(
        (pm) => pm.characterId !== characterId
      );
    }
  } else if (isCombatPartyMode(party.mode)) {
    member.pausedSnapshot = pauseMemberForCombatPartyInPlace(ch, party.id, state.totalTicks);
  }

  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: party.active,
  });
  return true;
}

export function updatePartySettingsOnDraft(params: {
  state: SaveState;
  patch: {
    lootPolicy?: PartyLootPolicy;
    requireReadyCheck?: boolean;
    autoFollowLeader?: boolean;
  };
  events: SimEvent[];
}): boolean {
  const { state, patch, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;

  if (patch.lootPolicy !== undefined) party.lootPolicy = patch.lootPolicy;
  if (patch.requireReadyCheck !== undefined) party.requireReadyCheck = patch.requireReadyCheck;
  if (patch.autoFollowLeader !== undefined) party.autoFollowLeader = patch.autoFollowLeader;

  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: party.active,
  });
  return true;
}

export function savePartyPresetOnDraft(params: {
  state: SaveState;
  name: string;
  presetId?: string;
}): PartyPreset | null {
  const { state, name, presetId } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return null;

  const trimmed = name.trim().slice(0, 32) || `Party Preset ${(state.account.partyPresets?.length ?? 0) + 1}`;
  const presets = [...(state.account.partyPresets ?? [])];
  const roles: Record<string, PartyRole> = {};
  for (const m of party.members) {
    roles[m.characterId] = m.role;
  }

  const id = presetId ?? `preset_${state.totalTicks}_${presets.length + 1}`;
  const preset: PartyPreset = {
    id,
    name: trimmed,
    mode: party.mode,
    leaderId: party.leaderId,
    memberIds: party.members.map((m) => m.characterId),
    roles,
    lootPolicy: party.lootPolicy ?? 'leader_bag',
    requireReadyCheck: party.requireReadyCheck ?? true,
    autoFollowLeader: party.autoFollowLeader ?? true,
  };

  const existingIdx = presets.findIndex((p) => p.id === id);
  if (existingIdx >= 0) {
    presets[existingIdx] = preset;
  } else {
    if (presets.length >= MAX_PARTY_PRESETS) {
      presets.shift();
    }
    presets.push(preset);
  }
  state.account.partyPresets = presets;
  return preset;
}

export function applyPartyPresetOnDraft(params: {
  state: SaveState;
  presetId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): PersistentPartyState | null {
  const { state, presetId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const preset = (state.account.partyPresets ?? []).find((p) => p.id === presetId);
  if (!preset) return null;

  const leaderId = state.characters[preset.leaderId]
    ? preset.leaderId
    : state.activeCharacterId;
  const memberIds = preset.memberIds.filter(
    (id) => id !== leaderId && Boolean(state.characters[id])
  );

  return formPartyOnDraft({
    state,
    leaderId,
    mode: preset.mode,
    memberIds,
    roles: preset.roles,
    lootPolicy: preset.lootPolicy,
    requireReadyCheck: preset.requireReadyCheck,
    autoFollowLeader: preset.autoFollowLeader,
    registry,
    events,
  });
}

export function deletePartyPresetOnDraft(params: {
  state: SaveState;
  presetId: string;
}): boolean {
  const { state, presetId } = params;
  const presets = state.account.partyState !== undefined ? state.account.partyPresets ?? [] : state.account.partyPresets ?? [];
  const next = presets.filter((p) => p.id !== presetId);
  if (next.length === presets.length) return false;
  state.account.partyPresets = next;
  return true;
}

export function leavePartyOnDraft(params: {
  state: SaveState;
  characterId: string;
  events: SimEvent[];
}): boolean {
  const { state, characterId, events } = params;
  const party = state.account.partyState;
  if (!party) return false;

  if (party.leaderId === characterId) {
    return disbandPartyOnDraft({ state, events });
  }

  const idx = party.members.findIndex((m) => m.characterId === characterId);
  if (idx < 0) return false;
  const [removedMember] = party.members.splice(idx, 1);

  const ch = state.characters[characterId];
  if (ch) {
    if (removedMember?.preMirrorSnapshot || ch.activeTask.mirroredFromPartyId) {
      restoreMirroredMemberSnapshotInPlace(ch, removedMember);
    }
    restorePausedMemberSnapshotInPlace(ch);
  }

  const leader = state.characters[party.leaderId];
  if (leader?.combatState?.partyMembers) {
    leader.combatState.partyMembers = leader.combatState.partyMembers.filter(
      (pm) => pm.characterId !== characterId
    );
  }

  if (party.members.length <= 1) {
    return disbandPartyOnDraft({ state, events });
  }

  syncPartyMemberStatesInPlace(state);

  events.push({
    type: 'PARTY_UPDATED',
    partyId: party.id,
    mode: party.mode,
    memberIds: party.members.map((m) => m.characterId),
    active: true,
  });
  return true;
}

export function getRaidReadinessSummary(
  state: SaveState,
  minMembers = 4
): {
  memberCount: number;
  hasTank: boolean;
  hasHealer: boolean;
  roleCounts: Record<PartyRole, number>;
  meetsSize: boolean;
  recommendedReady: boolean;
  warnings: string[];
} {
  const party = state.account.partyState;
  const members = (party?.members ?? []).filter((m) => !m.standby);
  const roleCounts: Record<PartyRole, number> = {
    tank: 0,
    healer: 0,
    dps: 0,
    support: 0,
    hybrid: 0,
  };
  for (const m of members) {
    roleCounts[m.role] = (roleCounts[m.role] ?? 0) + 1;
  }
  const hasTank = roleCounts.tank > 0 || roleCounts.hybrid > 0;
  const hasHealer = roleCounts.healer > 0 || roleCounts.support > 0;
  const meetsSize = members.length >= minMembers;
  const warnings: string[] = [];
  if (!meetsSize) warnings.push(`Requires at least ${minMembers} active party members (current: ${members.length}).`);
  if (!hasTank) warnings.push('No Tank/Vanguard assigned — raid boss damage will focus DPS.');
  if (!hasHealer) warnings.push('No Healer/Support assigned — sustain during raid phases will be reduced.');

  return {
    memberCount: members.length,
    hasTank,
    hasHealer,
    roleCounts,
    meetsSize,
    recommendedReady: meetsSize && hasTank && hasHealer,
    warnings,
  };
}

/**
 * Computes cooperative Gathering Party Aura bonuses for the active leader.
 * Assisting members NEVER self-pause and NEVER double-count leader yield.
 * Bonuses scale deterministically with active assisting count and their gathering skill levels.
 */
export function computeGatheringPartyAura(
  state: SaveState,
  characterId: string,
  skillId?: ContentId
): {
  activeMembers: number;
  assistingMembers: number;
  speedPct: number;
  yieldPct: number;
  qsBonus: number;
  rareNodePct: number;
} {
  const party = state.account.partyState;
  if (!party || !party.active || party.mode !== 'gathering') {
    return { activeMembers: 0, assistingMembers: 0, speedPct: 0, yieldPct: 0, qsBonus: 0, rareNodePct: 0 };
  }
  if (party.leaderId !== characterId) {
    return { activeMembers: 0, assistingMembers: 0, speedPct: 0, yieldPct: 0, qsBonus: 0, rareNodePct: 0 };
  }

  let activeMembers = 0;
  let assistingMembers = 0;
  let speedPct = 0;
  let yieldPct = 0;
  let qsBonus = 0;
  let rareNodePct = 0;

  for (const m of party.members) {
    if (m.standby) continue;
    const ch = state.characters[m.characterId];
    if (!ch || ch.partyPaused) continue;
    activeMembers++;
    if (m.characterId === characterId) continue;
    if (assistingMembers >= MAX_PARTY_SIZE - 1) continue;

    assistingMembers++;
    const memberSkillLv = skillId ? ch.skills[skillId]?.level ?? 1 : 1;
    const lvScale = Math.min(1, Math.max(0, (memberSkillLv - 1) / 100));
    speedPct += 3 + lvScale * 1;
    yieldPct += 4 + lvScale * 1.5;
    qsBonus += 0.05 + lvScale * 0.03;
    rareNodePct += 2 + lvScale * 0.5;
  }

  if (assistingMembers <= 0) {
    return { activeMembers, assistingMembers: 0, speedPct: 0, yieldPct: 0, qsBonus: 0, rareNodePct: 0 };
  }

  return {
    activeMembers,
    assistingMembers,
    speedPct: Math.min(28, Math.round(speedPct * 100) / 100),
    yieldPct: Math.min(38.5, Math.round(yieldPct * 100) / 100),
    qsBonus: Math.min(0.56, Math.round(qsBonus * 1000) / 1000),
    rareNodePct: Math.min(17.5, Math.round(rareNodePct * 100) / 100),
  };
}

/**
 * Computes cooperative Crafting / Workshop Processing Party Assist bonuses for the active leader.
 * Assisting members NEVER consume inputs twice, NEVER start conflicting actions, and NEVER self-pause.
 */
export function computeCraftingPartyAura(
  state: SaveState,
  characterId: string,
  skillId?: ContentId
): {
  activeMembers: number;
  assistingMembers: number;
  speedPct: number;
  qsBonus: number;
  failReductionPct: number;
  extraOutputChancePct: number;
} {
  const party = state.account.partyState;
  if (!party || !party.active || party.mode !== 'crafting') {
    return {
      activeMembers: 0,
      assistingMembers: 0,
      speedPct: 0,
      qsBonus: 0,
      failReductionPct: 0,
      extraOutputChancePct: 0,
    };
  }
  if (party.leaderId !== characterId) {
    return {
      activeMembers: 0,
      assistingMembers: 0,
      speedPct: 0,
      qsBonus: 0,
      failReductionPct: 0,
      extraOutputChancePct: 0,
    };
  }

  let activeMembers = 0;
  let assistingMembers = 0;
  let speedPct = 0;
  let qsBonus = 0;
  let failReductionPct = 0;
  let extraOutputChancePct = 0;

  for (const m of party.members) {
    if (m.standby) continue;
    const ch = state.characters[m.characterId];
    if (!ch || ch.partyPaused) continue;
    activeMembers++;
    if (m.characterId === party.leaderId) continue;
    if (assistingMembers >= MAX_PARTY_SIZE - 1) continue;

    assistingMembers++;
    const memberSkillLv = skillId ? ch.skills[skillId]?.level ?? 1 : 1;
    const lvScale = Math.min(1, Math.max(0, (memberSkillLv - 1) / 100));
    speedPct += 3 + lvScale * 1;
    qsBonus += 0.06 + lvScale * 0.04;
    failReductionPct += 2 + lvScale * 0.5;
    extraOutputChancePct += 1.5 + lvScale * 0.5;
  }

  if (assistingMembers <= 0) {
    return {
      activeMembers,
      assistingMembers: 0,
      speedPct: 0,
      qsBonus: 0,
      failReductionPct: 0,
      extraOutputChancePct: 0,
    };
  }

  return {
    activeMembers,
    assistingMembers,
    speedPct: Math.min(28, Math.round(speedPct * 100) / 100),
    qsBonus: Math.min(0.7, Math.round(qsBonus * 1000) / 1000),
    failReductionPct: Math.min(17.5, Math.round(failReductionPct * 100) / 100),
    extraOutputChancePct: Math.min(14, Math.round(extraOutputChancePct * 100) / 100),
  };
}

/**
 * Applies Section 4 party wipe penalties cleanly to all members:
 * - 15% max durability damage across equipped gear (minimum 1 durability retained on wipe, never deletes items)
 * - Resumes paused alt queues cleanly
 */
export function applyPartyWipePenaltyOnDraft(params: {
  state: SaveState;
  leader: CharacterState;
  events: SimEvent[];
}): void {
  const { state, leader, events } = params;
  const party = state.account.partyState;
  const affectedIds = new Set<string>([leader.id]);
  if (party) {
    for (const m of party.members) {
      if (!m.standby) affectedIds.add(m.characterId);
    }
  }
  for (const pm of leader.combatState?.partyMembers ?? []) {
    affectedIds.add(pm.characterId);
  }

  for (const charId of affectedIds) {
    const ch = state.characters[charId];
    if (!ch) continue;
    for (const inst of Object.values(ch.equipment)) {
      if (!inst || !inst.maxDurability) continue;
      const loss = Math.max(1, Math.round(inst.maxDurability * 0.15));
      const cur = inst.durability ?? inst.maxDurability;
      inst.durability = Math.max(0, cur - loss);
    }
    if (charId !== leader.id) {
      restorePausedMemberSnapshotInPlace(ch);
      ch.hp = Math.max(1, Math.round(ch.maxHp * 0.5));
    }
  }

  if (leader.combatState) {
    leader.combatState.partyMembers = undefined;
  }

  if (party && isCombatPartyMode(party.mode)) {
    state.account.partyState = null;
  }

  events.push({
    type: 'PARTY_COMBAT_ENDED',
    leaderId: leader.id,
    memberIds: [...affectedIds].filter((id) => id !== leader.id),
    reason: 'wiped',
  });
}

/**
 * Deterministic proportional yield split for cooperative gathering reports.
 * Sums strictly to `totalYield` via largest-remainder rounding.
 */
export function computeCooperativeYieldShare(
  contributors: { characterId: string; skillLevel: number; contributedTicks: number }[],
  totalYield: number
): Record<string, number> {
  const out: Record<string, number> = {};
  if (contributors.length === 0 || totalYield <= 0) {
    for (const c of contributors) out[c.characterId] = 0;
    return out;
  }
  const weights = contributors.map((c) => ({
    characterId: c.characterId,
    weight: Math.max(0, c.skillLevel * Math.max(0, c.contributedTicks)),
  }));
  const totalWeight = weights.reduce((acc, w) => acc + w.weight, 0);
  if (totalWeight <= 0) {
    const even = Math.floor(totalYield / contributors.length);
    let rem = totalYield - even * contributors.length;
    for (const c of contributors) {
      out[c.characterId] = even + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    }
    return out;
  }

  const parts = weights.map((w) => {
    const exact = (totalYield * w.weight) / totalWeight;
    const base = Math.floor(exact);
    return { characterId: w.characterId, base, frac: exact - base };
  });
  let allocated = 0;
  for (const p of parts) {
    out[p.characterId] = p.base;
    allocated += p.base;
  }
  let remainder = totalYield - allocated;
  parts.sort((a, b) => b.frac - a.frac || a.characterId.localeCompare(b.characterId));
  for (let i = 0; i < parts.length && remainder > 0; i++) {
    out[parts[i].characterId] += 1;
    remainder--;
  }
  return out;
}

/**
 * Legacy-compatible wrapper for applying party wipe durability penalty and restoring paused alts.
 */
export function applyPartyWipeOnDraft(params: {
  state: SaveState;
  leaderId: string;
  wipeTick: number;
  events: SimEvent[];
}): { durabilityDamagedMembers: number; restoredMemberIds: string[] } {
  const { state, leaderId, events } = params;
  const leader = state.characters[leaderId];
  if (!leader) return { durabilityDamagedMembers: 0, restoredMemberIds: [] };

  const party = state.account.partyState;
  const affectedIds = new Set<string>([leaderId]);
  if (party) {
    for (const m of party.members) {
      if (!m.standby) affectedIds.add(m.characterId);
    }
  }
  for (const pm of leader.combatState?.partyMembers ?? []) {
    affectedIds.add(pm.characterId);
  }

  let durabilityDamagedMembers = 0;
  const restoredMemberIds: string[] = [];

  for (const charId of affectedIds) {
    const ch = state.characters[charId];
    if (!ch) continue;
    let damagedAny = false;
    for (const inst of Object.values(ch.equipment)) {
      if (!inst || !inst.maxDurability) continue;
      const loss = Math.max(1, Math.round(inst.maxDurability * 0.15));
      const cur = inst.durability ?? inst.maxDurability;
      inst.durability = Math.max(0, cur - loss);
      damagedAny = true;
    }
    if (damagedAny) durabilityDamagedMembers++;
    if (charId !== leaderId) {
      restorePausedMemberSnapshotInPlace(ch);
      ch.hp = Math.max(1, Math.round(ch.maxHp * 0.5));
      restoredMemberIds.push(charId);
    }
  }

  if (leader.combatState) {
    leader.combatState.partyMembers = undefined;
  }
  if (party && isCombatPartyMode(party.mode)) {
    state.account.partyState = null;
  }

  events.push({
    type: 'PARTY_COMBAT_ENDED',
    leaderId,
    memberIds: restoredMemberIds,
    reason: 'wiped',
  });

  return { durabilityDamagedMembers, restoredMemberIds };
}
