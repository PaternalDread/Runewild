import type { ContentRegistry } from '../registry/contentRegistry';
import { contentRegistry } from '../registry/contentRegistry';
import { getCharacterMaxInventorySlots } from './inventoryRules';
import { MAX_SLOTTED_ABILITIES } from './raceClass';
import type {
  AccountState,
  CharacterState,
  ContentId,
  DungeonDifficultyId,
  PartyLootPolicy,
  PartyMemberActivityState,
  PartyMemberState,
  PartyMode,
  PartyPreset,
  PartyPresetMemberSnapshot,
  PartyRole,
  PartyTemplateTag,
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
    leaderFollowAuto: true,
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
  preserveAuto?: boolean;
}): boolean {
  const { state, mode, events, preserveAuto = false } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  if (!preserveAuto) {
    party.leaderFollowAuto = false;
    party.pendingAutoPartyMode = undefined;
  }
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
    leaderFollowAuto?: boolean;
  };
  events: SimEvent[];
}): boolean {
  const { state, patch, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;

  if (patch.lootPolicy !== undefined) party.lootPolicy = patch.lootPolicy;
  if (patch.requireReadyCheck !== undefined) party.requireReadyCheck = patch.requireReadyCheck;
  if (patch.autoFollowLeader !== undefined) party.autoFollowLeader = patch.autoFollowLeader;
  if (patch.leaderFollowAuto !== undefined) {
    party.leaderFollowAuto = patch.leaderFollowAuto;
    if (!patch.leaderFollowAuto) {
      party.pendingAutoPartyMode = undefined;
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

export function savePartyPresetOnDraft(params: {
  state: SaveState;
  name: string;
  presetId?: string;
  templateTag?: PartyTemplateTag;
  description?: string;
}): PartyPreset | null {
  const { state, name, presetId, templateTag, description } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return null;

  const trimmed = name.trim().slice(0, 32) || `Party Preset ${(state.account.partyPresets?.length ?? 0) + 1}`;
  const presets = [...(state.account.partyPresets ?? [])];
  const roles: Record<string, PartyRole> = {};
  const memberSnapshots: Record<string, PartyPresetMemberSnapshot> = {};

  for (const m of party.members) {
    roles[m.characterId] = m.role;
    const ch = state.characters[m.characterId];
    if (!ch) continue;
    const loadoutKey = ch.loadoutConfig?.activeDomain ?? 'combat';
    const activeTalents = ch.talents?.activeByLoadout?.[loadoutKey];
    memberSnapshots[m.characterId] = {
      role: m.role,
      activeDomain: loadoutKey,
      combatSlotItemIds: { ...(ch.loadoutConfig?.combatSlotItemIds ?? {}) },
      lifeskillSlotItemIds: { ...(ch.loadoutConfig?.lifeskillSlotItemIds ?? {}) },
      toolSlotItemIds: { ...(ch.loadoutConfig?.toolSlotItemIds ?? {}) },
      slottedAbilityIds: [...ch.slottedAbilityIds],
      flexAbilityId: ch.flexAbilityId ?? null,
      talentLoadoutKey: loadoutKey,
      talentAllocation: activeTalents ? { ...activeTalents } : undefined,
    };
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
    templateTag: templateTag ?? 'custom',
    description: description?.trim().slice(0, 120) || undefined,
    memberSnapshots,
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

  // Restore bundled member loadouts, tool belts, ability bars, flex slot, and talent snapshots safely
  if (preset.memberSnapshots) {
    for (const [charId, snap] of Object.entries(preset.memberSnapshots)) {
      const ch = state.characters[charId];
      if (!ch) continue;
      ch.loadoutConfig = {
        activeDomain: snap.activeDomain,
        combatSlotItemIds: { ...snap.combatSlotItemIds },
        lifeskillSlotItemIds: { ...snap.lifeskillSlotItemIds },
        toolSlotItemIds: { ...snap.toolSlotItemIds },
        lastUpdatedTick: state.totalTicks,
      };
      // Restore ability bar (validated against registry)
      if (Array.isArray(snap.slottedAbilityIds) && snap.slottedAbilityIds.length > 0) {
        const nextBar: (ContentId | null)[] = [];
        for (let i = 0; i < MAX_SLOTTED_ABILITIES; i++) {
          const abId = snap.slottedAbilityIds[i] ?? null;
          nextBar.push(abId && registry.abilities.get(abId) ? abId : null);
        }
        ch.slottedAbilityIds = nextBar;
      }
      if (snap.flexAbilityId !== undefined) {
        ch.flexAbilityId =
          snap.flexAbilityId && registry.abilities.get(snap.flexAbilityId)
            ? snap.flexAbilityId
            : null;
      }
      if (snap.talentAllocation && ch.talents && snap.talentLoadoutKey) {
        const validMap: Record<ContentId, number> = {};
        for (const [nodeId, ranks] of Object.entries(snap.talentAllocation)) {
          if (ranks > 0) validMap[nodeId] = Math.floor(ranks);
        }
        ch.talents.activeByLoadout[snap.talentLoadoutKey] = validMap;
      }
    }
  }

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

// ============================================================================
// v1.1.0 PART 5: ACTIVITY FEED, RAID READINESS, AUTO-FOLLOW & ROLE PRIORITY LOOT
// ============================================================================

const MAX_PENDING_ACTIVITY_FEED = 200;

export function appendActivityFeedEntry(account: AccountState, message: string): void {
  if (!message) return;
  if (!Array.isArray(account.pendingActivityFeedEntries)) {
    account.pendingActivityFeedEntries = [];
  }
  account.pendingActivityFeedEntries.push(message);
  if (account.pendingActivityFeedEntries.length > MAX_PENDING_ACTIVITY_FEED) {
    account.pendingActivityFeedEntries.splice(
      0,
      account.pendingActivityFeedEntries.length - MAX_PENDING_ACTIVITY_FEED
    );
  }
}

export function isRolePriorityLootPolicy(policy?: PartyLootPolicy | null): boolean {
  return policy === 'need_greed' || policy === 'role_priority';
}

export interface RaidReadinessGateResult {
  readonly allowed: boolean;
  readonly rosterSize: number;
  readonly requireReadyCheck: boolean;
  readonly hasTank: boolean;
  readonly hasHealer: boolean;
  readonly missingRoles: readonly ('tank' | 'healer')[];
  readonly reason?: string;
}

/**
 * Raid Readiness gate (v1.1.0 Part 5):
 * - When `requireReadyCheck` is ON and roster size is 4-8 members, missing Tank OR Healer
 *   coverage hard-blocks Raid entry with a clear reason.
 * - Solo/duo/trio (1-3 members) OR `requireReadyCheck === false` (toggled OFF) enter freely.
 */
export function evaluateRaidReadinessGate(params: {
  state: SaveState;
  dungeon: { id: ContentId; isRaid?: boolean; nameKey?: string };
  leaderId: string;
  effectivePartyIds: string[];
  registry?: ContentRegistry;
}): RaidReadinessGateResult {
  const { state, dungeon, leaderId, effectivePartyIds } = params;
  const registry = params.registry ?? contentRegistry;
  const rosterIds = Array.from(
    new Set<string>([leaderId, ...effectivePartyIds.filter((id) => Boolean(state.characters[id]))])
  );
  const rosterSize = rosterIds.length;
  const party = state.account.partyState;
  const requireReadyCheck = party?.requireReadyCheck ?? true;

  const memberRoleMap = new Map<string, PartyRole>();
  if (party) {
    for (const m of party.members) {
      memberRoleMap.set(m.characterId, m.role);
    }
  }

  let hasTank = false;
  let hasHealer = false;
  for (const id of rosterIds) {
    const ch = state.characters[id];
    if (!ch) continue;
    const role = memberRoleMap.get(id) ?? inferDefaultPartyRole(ch, registry);
    if (role === 'tank') hasTank = true;
    if (role === 'healer') hasHealer = true;
  }

  const missingRoles: ('tank' | 'healer')[] = [];
  if (!hasTank) missingRoles.push('tank');
  if (!hasHealer) missingRoles.push('healer');

  if (!dungeon.isRaid) {
    return {
      allowed: true,
      rosterSize,
      requireReadyCheck,
      hasTank,
      hasHealer,
      missingRoles,
    };
  }

  // Solo/duo/trio (1-3 members) or Raid Readiness toggled OFF enter freely
  if (!requireReadyCheck || rosterSize <= 3) {
    return {
      allowed: true,
      rosterSize,
      requireReadyCheck,
      hasTank,
      hasHealer,
      missingRoles,
    };
  }

  // 4-8 member raid rosters require Tank + Healer coverage when Raid Readiness is ON
  if (rosterSize >= 4 && rosterSize <= 8 && missingRoles.length > 0) {
    const missingLabel = missingRoles
      .map((r) => (r === 'tank' ? 'Tank' : 'Healer'))
      .join(' & ');
    const raidName = dungeon.nameKey ? registry.strings.t(dungeon.nameKey) : dungeon.id;
    return {
      allowed: false,
      rosterSize,
      requireReadyCheck,
      hasTank,
      hasHealer,
      missingRoles,
      reason: `Raid Readiness blocked entry to ${raidName}: ${rosterSize}-member roster is missing required ${missingLabel} coverage.`,
    };
  }

  return {
    allowed: true,
    rosterSize,
    requireReadyCheck,
    hasTank,
    hasHealer,
    missingRoles,
  };
}

export type AutoFollowActivityKind = 'hunting' | 'dungeon' | 'infinite' | 'raid';

export interface AutoFollowSkipRecord {
  readonly characterId: string;
  readonly reason: 'dead' | 'lockout' | 'zone_transition';
}

export interface AutoFollowResolutionResult {
  readonly eligibleFollowerIds: string[];
  readonly skipped: AutoFollowSkipRecord[];
}

export function derivePartyModeFromLeaderTask(
  leader: CharacterState | undefined,
  registry: ContentRegistry = contentRegistry
): PartyMode | null {
  if (!leader) return null;
  if (leader.combatState?.infiniteDungeonRun) return 'infinite';
  if (leader.combatState?.dungeonRun) {
    const dg = registry.dungeons.get(leader.combatState.dungeonRun.dungeonId);
    return dg?.isRaid ? 'raid' : 'dungeon';
  }
  const kind = leader.activeTask.kind;
  if (kind === 'dungeon') return 'dungeon';
  if (kind === 'combat') return 'combat';
  if (kind === 'craft') return 'crafting';
  if (kind === 'skill') {
    const tid = leader.activeTask.targetId;
    if (tid) {
      const action = registry.actions.get(tid);
      const skill = registry.skills.get(action?.skillId ?? tid);
      if (skill?.category === 'processing') return 'crafting';
    }
    return 'gathering';
  }
  return null;
}

export function isLeaderInSafeModeSwitchBoundary(leader: CharacterState | undefined): boolean {
  if (!leader?.combatState) return true;
  if (leader.combatState.dungeonRun && !leader.combatState.dungeonRun.completed) {
    return false;
  }
  if (
    leader.combatState.infiniteDungeonRun?.isBossFloor &&
    leader.combatState.enemyHp > 0
  ) {
    return false;
  }
  return true;
}

export function syncLeaderFollowAutoModeOnDraft(params: {
  state: SaveState;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, registry = contentRegistry, events } = params;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  if (party.leaderFollowAuto === false) return false;

  const leader = state.characters[party.leaderId];
  if (!leader) return false;

  const derived = derivePartyModeFromLeaderTask(leader, registry);
  if (!derived) return false;

  if (party.mode === derived) {
    party.pendingAutoPartyMode = undefined;
    return false;
  }

  // Defer mid-boss / mid-floor / mid-dungeon switches until safe boundaries
  if (!isLeaderInSafeModeSwitchBoundary(leader)) {
    party.pendingAutoPartyMode = derived;
    return false;
  }

  party.pendingAutoPartyMode = undefined;
  return setPartyModeOnDraft({
    state,
    mode: derived,
    events,
    preserveAuto: true,
  });
}

/**
 * Evaluates Auto-Follow Leader across Hunts, Dungeons, Infinite Dungeon, and Raids (v1.1.0 Part 5):
 * - Dead member (`hp <= 0`) or active lockout stays skipped until explicit manual re-deploy.
 * - Temporary zone-transition lock (`zoneTransitionLockTicks > 0`) is skipped on trigger tick and
 *   flagged for a single next-tick retry (`pendingAutoFollowRetry = true`).
 * - Logs all follow deployments and skip/delay decisions to the Activity Feed.
 */
export function resolveAutoFollowFollowersOnDraft(params: {
  state: SaveState;
  leaderId: string;
  activityKind: AutoFollowActivityKind;
  dungeonId?: ContentId;
  explicitMemberIds?: string[];
  registry?: ContentRegistry;
}): AutoFollowResolutionResult {
  const { state, leaderId, activityKind, dungeonId, explicitMemberIds } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  const leader = state.characters[leaderId];

  // If explicit member IDs were passed without an active party (or autoFollow off), validate them directly
  if (!party || !party.active || party.leaderId !== leaderId) {
    const ids = (explicitMemberIds ?? []).filter(
      (id) => id !== leaderId && Boolean(state.characters[id])
    );
    return { eligibleFollowerIds: ids, skipped: [] };
  }

  if (party.autoFollowLeader === false) {
    if (explicitMemberIds && explicitMemberIds.length > 0) {
      const ids = explicitMemberIds.filter(
        (id) => id !== leaderId && Boolean(state.characters[id])
      );
      return { eligibleFollowerIds: ids, skipped: [] };
    }
    return { eligibleFollowerIds: [], skipped: [] };
  }

  const dungeon = dungeonId ? registry.dungeons.get(dungeonId) : undefined;
  const accountRaidLockoutActive = Boolean(
    activityKind === 'raid' &&
      dungeon?.isRaid &&
      dungeon.lockoutTicks &&
      dungeon.lockoutTicks > 0 &&
      state.account.dungeonLockouts?.[dungeon.id] !== undefined &&
      state.totalTicks - state.account.dungeonLockouts[dungeon.id] < dungeon.lockoutTicks
  );

  const eligibleFollowerIds: string[] = [];
  const skipped: AutoFollowSkipRecord[] = [];
  const deployedNames: string[] = [];

  const candidateMembers = party.members.filter((m) => {
    if (m.characterId === leaderId || m.standby) return false;
    if (explicitMemberIds && explicitMemberIds.length > 0) {
      return explicitMemberIds.includes(m.characterId);
    }
    return true;
  });

  const activityLabel =
    activityKind === 'raid'
      ? 'Raid'
      : activityKind === 'infinite'
        ? 'Infinite Dungeon'
        : activityKind === 'dungeon'
          ? 'Dungeon'
          : 'Hunt';

  for (const m of candidateMembers) {
    const ch = state.characters[m.characterId];
    if (!ch) continue;

    // 1. Dead member stays skipped until explicit manual re-deploy
    if (ch.hp <= 0 || (m.manualRedeployRequired && m.autoFollowSkipReason === 'dead')) {
      m.autoFollowSkipReason = 'dead';
      m.manualRedeployRequired = true;
      m.pendingAutoFollowRetry = false;
      skipped.push({ characterId: ch.id, reason: 'dead' });
      appendActivityFeedEntry(
        state.account,
        `[Auto-Follow] Skipped ${ch.name} for ${activityLabel}: member is defeated (manual re-deploy required).`
      );
      continue;
    }

    // 2. Active lockout stays skipped until explicit manual re-deploy
    const memberLockoutActive =
      (typeof m.raidLockoutUntilTick === 'number' && state.totalTicks < m.raidLockoutUntilTick) ||
      accountRaidLockoutActive ||
      (m.manualRedeployRequired && m.autoFollowSkipReason === 'lockout');
    if (memberLockoutActive) {
      m.autoFollowSkipReason = 'lockout';
      m.manualRedeployRequired = true;
      m.pendingAutoFollowRetry = false;
      skipped.push({ characterId: ch.id, reason: 'lockout' });
      appendActivityFeedEntry(
        state.account,
        `[Auto-Follow] Skipped ${ch.name} for ${activityLabel}: active lockout (manual re-deploy required).`
      );
      continue;
    }

    // 3. Temporary zone-transition lock retries ONCE on the next tick
    if ((m.zoneTransitionLockTicks ?? 0) > 0) {
      m.autoFollowSkipReason = 'zone_transition';
      m.pendingAutoFollowRetry = true;
      m.manualRedeployRequired = false;
      skipped.push({ characterId: ch.id, reason: 'zone_transition' });
      appendActivityFeedEntry(
        state.account,
        `[Auto-Follow] Delayed ${ch.name} for ${activityLabel}: temporary zone-transition lock (retrying next tick).`
      );
      continue;
    }

    m.autoFollowSkipReason = null;
    m.pendingAutoFollowRetry = false;
    m.manualRedeployRequired = false;
    eligibleFollowerIds.push(ch.id);
    deployedNames.push(ch.name);
  }

  if (deployedNames.length > 0 && leader) {
    appendActivityFeedEntry(
      state.account,
      `[Auto-Follow] ${deployedNames.join(', ')} followed ${leader.name} into ${activityLabel}.`
    );
  }

  return { eligibleFollowerIds, skipped };
}

export type RolePriorityDestinationStage =
  | 'preferred_role_tag'
  | 'equipped_loadout'
  | 'shared_bank'
  | 'leader_bag'
  | 'overflow_stash';

export interface RolePriorityDestinationResult {
  readonly stage: RolePriorityDestinationStage;
  readonly targetCharacterId?: string;
  readonly reason: string;
}

const ITEM_RARITY_ORDER: Record<string, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  artifact: 5,
  transcendent: 6,
};

function hasCarriedBagRoomForSpec(
  ch: CharacterState,
  itemId: ContentId,
  tier: string,
  registry: ContentRegistry
): boolean {
  const def = registry.items.get(itemId);
  if (def?.stackable !== false) {
    const existing = ch.inventory.find((i) => i.itemId === itemId && i.tier === tier);
    if (existing) return true;
  }
  return ch.inventory.length < getCharacterMaxInventorySlots(ch);
}

function hasSharedBankRoomForSpec(
  state: SaveState,
  itemId: ContentId,
  tier: string,
  registry: ContentRegistry
): boolean {
  const def = registry.items.get(itemId);
  if (def?.stackable !== false) {
    const existing = state.sharedBank.items.find((i) => i.itemId === itemId && i.tier === tier);
    if (existing) return true;
  }
  return state.sharedBank.items.length < state.sharedBank.maxSlots;
}

function scoreMemberClassRoleTagAffinity(
  ch: CharacterState,
  role: PartyRole,
  itemId: ContentId,
  registry: ContentRegistry
): number {
  const itemDef = registry.items.get(itemId);
  if (!itemDef) return 0;

  let score = 0;
  // Exact set class match is highest priority
  if (itemDef.setId) {
    const setDef = registry.sets.get(itemDef.setId);
    if (setDef?.classId && setDef.classId === ch.classId) {
      score += 100;
    }
  }

  const tags = (itemDef.tags ?? []).map((t) => t.toLowerCase());
  const clsLower = ch.classId.toLowerCase();
  const subLower = (ch.subclassId ?? '').toLowerCase();
  const roleLower = role.toLowerCase();

  if (tags.includes(clsLower)) score += 80;
  if (subLower && tags.includes(subLower)) score += 60;
  if (tags.includes(roleLower)) score += 50;

  // Role tag heuristics on equipment slots/weapon archetypes
  if (role === 'tank' && (itemDef.equipSlot === 'off_hand' && tags.includes('shield') || tags.includes('tank') || tags.includes('defense') || tags.includes('plate'))) {
    score += 35;
  } else if (role === 'healer' && (tags.includes('healer') || tags.includes('healing') || tags.includes('divine') || tags.includes('restoration') || tags.includes('holy'))) {
    score += 35;
  } else if (role === 'support' && (tags.includes('support') || tags.includes('aura') || tags.includes('buff') || tags.includes('bard'))) {
    score += 35;
  } else if (role === 'dps' && (tags.includes('dps') || tags.includes('crit') || tags.includes('offense') || itemDef.equipSlot === 'main_hand')) {
    // Only count mainhand as preferred tag match if weaponClass matches class category
    const cls = registry.classes.get(ch.classId);
    if (tags.includes('dps') || tags.includes('crit') || tags.includes('offense')) {
      score += 30;
    } else if (cls && itemDef.combatStyle && cls.category === itemDef.combatStyle) {
      score += 20;
    }
  }

  return score;
}

/**
 * Role Priority loot lookup chain (v1.1.0 Part 5):
 * 1. Preferred class/role tag match among active party members (with bag space)
 * 2. Equipped loadout compatibility / upgrade match among active party members (with bag space)
 * 3. Shared Bank (if capacity allows)
 * 4. Leader Bag (if capacity allows)
 * 5. Overflow Stash
 */
export function resolveRolePriorityLootDestination(params: {
  state: SaveState;
  leader: CharacterState;
  itemId: ContentId;
  tier: string;
  registry?: ContentRegistry;
}): RolePriorityDestinationResult {
  const { state, leader, itemId, tier } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  const itemDef = registry.items.get(itemId);

  const memberEntries: Array<{ ch: CharacterState; role: PartyRole }> = [];
  if (party && party.active) {
    for (const m of party.members) {
      if (m.standby) continue;
      const ch = state.characters[m.characterId];
      if (!ch) continue;
      memberEntries.push({ ch, role: m.role });
    }
  }
  if (!memberEntries.some((e) => e.ch.id === leader.id)) {
    memberEntries.unshift({ ch: leader, role: inferDefaultPartyRole(leader, registry) });
  }

  // Stage 1: Preferred class/role tag match
  let bestTagMember: { ch: CharacterState; role: PartyRole; score: number } | null = null;
  for (const entry of memberEntries) {
    if (!hasCarriedBagRoomForSpec(entry.ch, itemId, tier, registry)) continue;
    const score = scoreMemberClassRoleTagAffinity(entry.ch, entry.role, itemId, registry);
    if (score > 0 && (!bestTagMember || score > bestTagMember.score)) {
      bestTagMember = { ch: entry.ch, role: entry.role, score };
    }
  }
  if (bestTagMember) {
    return {
      stage: 'preferred_role_tag',
      targetCharacterId: bestTagMember.ch.id,
      reason: `preferred class/role tag (${bestTagMember.ch.name} · ${bestTagMember.role})`,
    };
  }

  // Stage 2: Equipped loadout match (empty slot or higher rarity/tier upgrade)
  if (itemDef?.equipSlot) {
    const newRank = ITEM_RARITY_ORDER[tier] ?? 1;
    const newTierIdx = itemDef.tierIndex ?? 1;
    let bestLoadoutMember: { ch: CharacterState; delta: number } | null = null;
    for (const entry of memberEntries) {
      if (!hasCarriedBagRoomForSpec(entry.ch, itemId, tier, registry)) continue;
      const equipped = entry.ch.equipment[itemDef.equipSlot];
      if (!equipped) {
        const delta = 100 + newRank * 10 + newTierIdx;
        if (!bestLoadoutMember || delta > bestLoadoutMember.delta) {
          bestLoadoutMember = { ch: entry.ch, delta };
        }
      } else {
        const eqDef = registry.items.get(equipped.itemId);
        const eqRank = ITEM_RARITY_ORDER[equipped.tier] ?? 1;
        const eqTierIdx = eqDef?.tierIndex ?? 1;
        const delta = (newRank - eqRank) * 10 + (newTierIdx - eqTierIdx);
        if (delta > 0 && (!bestLoadoutMember || delta > bestLoadoutMember.delta)) {
          bestLoadoutMember = { ch: entry.ch, delta };
        }
      }
    }
    if (bestLoadoutMember) {
      return {
        stage: 'equipped_loadout',
        targetCharacterId: bestLoadoutMember.ch.id,
        reason: `equipped loadout upgrade (${bestLoadoutMember.ch.name})`,
      };
    }
  }

  // Stage 3: Shared Bank
  if (hasSharedBankRoomForSpec(state, itemId, tier, registry)) {
    return {
      stage: 'shared_bank',
      reason: 'Shared Bank fallback',
    };
  }

  // Stage 4: Leader Bag
  if (hasCarriedBagRoomForSpec(leader, itemId, tier, registry)) {
    return {
      stage: 'leader_bag',
      targetCharacterId: leader.id,
      reason: `Leader Bag fallback (${leader.name})`,
    };
  }

  // Stage 5: Overflow Stash
  return {
    stage: 'overflow_stash',
    reason: 'Overflow Stash fallback',
  };
}

