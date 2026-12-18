import {
  checkUnlockCondition,
  contentRegistry,
  type ContentRegistry,
} from '../registry/contentRegistry';
import type {
  AccountState,
  CharacterState,
  ContentId,
  PassiveDef,
  SaveState,
  SimEvent,
  WorldState,
} from '../types/schema';

export interface PassiveSlotUnlockRule {
  slotIndex: number; // 0..4
  slotNumber: number; // 1..5
  totalSkillLevelReq: number;
  classLevelReq?: number;
  questCompleteId?: ContentId;
  questLabel?: string;
  goldCost: number;
}

export const PASSIVE_SLOT_UNLOCK_RULES: readonly PassiveSlotUnlockRule[] = [
  {
    slotIndex: 0,
    slotNumber: 1,
    totalSkillLevelReq: 25,
    questCompleteId: 'quest_oakhaven_provisioning',
    questLabel: 'Oakhaven Provisioning',
    goldCost: 0,
  },
  {
    slotIndex: 1,
    slotNumber: 2,
    totalSkillLevelReq: 75,
    classLevelReq: 15,
    questCompleteId: 'quest_ironcrag_cull',
    questLabel: 'Ironcrag Cull',
    goldCost: 0,
  },
  {
    slotIndex: 2,
    slotNumber: 3,
    totalSkillLevelReq: 150,
    classLevelReq: 30,
    questCompleteId: 'quest_sunken_smeltery',
    questLabel: 'Sunken Smeltery',
    goldCost: 0,
  },
  {
    slotIndex: 3,
    slotNumber: 4,
    totalSkillLevelReq: 300,
    classLevelReq: 50,
    questCompleteId: 'quest_fanghollow_reclamation',
    questLabel: 'Fanghollow Reclamation',
    goldCost: 0,
  },
  {
    slotIndex: 4,
    slotNumber: 5,
    totalSkillLevelReq: 600,
    classLevelReq: 80,
    questCompleteId: 'quest_anchor_convergence',
    questLabel: 'The Anchor Convergence',
    goldCost: 0,
  },
];

const PASSIVE_PROGRESSION_SKILL_BASELINE = 8;

/**
 * Effective Total Skill Level for passive slot & automation unlock progression.
 * Anchored to the 8-core-skill Lv 1 baseline (8 + total levels gained above Lv 1 across all skills)
 * so adding new post-MVP skills never auto-unlocks Lv 1 progression gates prematurely.
 */
export function getCharacterTotalSkillLevel(char: CharacterState): number {
  let gainedAboveOne = 0;
  const skills = char.skills;
  for (const key in skills) {
    const lv = skills[key]?.level ?? 1;
    if (lv > 1) gainedAboveOne += lv - 1;
  }
  return PASSIVE_PROGRESSION_SKILL_BASELINE + gainedAboveOne;
}

export function getRawTotalSkillLevel(char: CharacterState): number {
  let total = 0;
  const skills = char.skills;
  for (const key in skills) {
    total += skills[key]?.level ?? 1;
  }
  return total;
}

export function getCharacterMaxClassLevel(char: CharacterState): number {
  let maxLv = 1;
  const classes = char.classLevels;
  for (const key in classes) {
    const lv = classes[key]?.level ?? 1;
    if (lv > maxLv) maxLv = lv;
  }
  return maxLv;
}

export function getPassiveSlotRule(slotIndex: number): PassiveSlotUnlockRule | undefined {
  return PASSIVE_SLOT_UNLOCK_RULES[slotIndex];
}

export function isPassiveSlotEarnedByProgression(
  slotIndex: number,
  char: CharacterState
): boolean {
  const rule = getPassiveSlotRule(slotIndex);
  if (!rule) return false;
  // Sylvani racial passive Natural Attunement grants +1 free passive slot (slot 0)
  if (slotIndex === 0 && char.raceId === 'sylvani') return true;
  if (getCharacterTotalSkillLevel(char) >= rule.totalSkillLevelReq) return true;
  if (rule.classLevelReq !== undefined && getCharacterMaxClassLevel(char) >= rule.classLevelReq) {
    return true;
  }
  if (rule.questCompleteId && char.completedQuestIds.includes(rule.questCompleteId)) {
    return true;
  }
  return false;
}

export const MAX_LEGACY_EXTRA_PASSIVE_SLOTS = 3;

export function syncLegacyPassiveSlotsInPlace(
  char: CharacterState,
  account: AccountState
): void {
  const extra = Math.max(
    0,
    Math.min(MAX_LEGACY_EXTRA_PASSIVE_SLOTS, account.legacyUpgrades?.leg_passive_slot ?? 0)
  );
  const targetLen = PASSIVE_SLOT_UNLOCK_RULES.length + extra;
  for (let i = PASSIVE_SLOT_UNLOCK_RULES.length; i < targetLen; i++) {
    let slot = char.passiveSlots.find((s) => s.slotIndex === i);
    if (!slot) {
      slot = {
        slotIndex: i,
        unlocked: true,
        passiveId: null,
        progressTicks: 0,
        durationTicks: 0,
        cyclesCompleted: 0,
      };
      char.passiveSlots.push(slot);
    } else {
      slot.unlocked = true;
    }
  }
  char.unlockedPassiveSlotCount = getUnlockedPassiveSlotCount(char);
}

export function isPassiveSlotUnlocked(
  slotIndex: number,
  char: CharacterState,
  _account?: AccountState
): boolean {
  if (slotIndex < 0) return false;
  const maxSlots = Math.max(PASSIVE_SLOT_UNLOCK_RULES.length, char.passiveSlots.length);
  if (slotIndex >= maxSlots) return false;
  const slot = char.passiveSlots.find((s) => s.slotIndex === slotIndex);
  if (slot && typeof slot.unlocked === 'boolean') return slot.unlocked;
  if (slotIndex < PASSIVE_SLOT_UNLOCK_RULES.length && (char.unlockedPassiveSlotCount ?? 0) > slotIndex) {
    return true;
  }
  return false;
}

export function getUnlockedPassiveSlotCount(char: CharacterState): number {
  const maxSlots = Math.max(PASSIVE_SLOT_UNLOCK_RULES.length, char.passiveSlots.length);
  let count = 0;
  for (let i = 0; i < maxSlots; i++) {
    if (isPassiveSlotUnlocked(i, char)) count++;
  }
  return count;
}

export function getNextLockedPassiveSlotRule(
  char: CharacterState
): { rule: PassiveSlotUnlockRule; totalSkillLevel: number; maxClassLevel: number; questDone: boolean } | null {
  for (const rule of PASSIVE_SLOT_UNLOCK_RULES) {
    if (!isPassiveSlotUnlocked(rule.slotIndex, char)) {
      return {
        rule,
        totalSkillLevel: getCharacterTotalSkillLevel(char),
        maxClassLevel: getCharacterMaxClassLevel(char),
        questDone: rule.questCompleteId
          ? char.completedQuestIds.includes(rule.questCompleteId)
          : false,
      };
    }
  }
  return null;
}

export function formatPassiveSlotRequirement(rule: PassiveSlotUnlockRule): string {
  const parts: string[] = [`Total Skill Lv ${rule.totalSkillLevelReq}`];
  if (rule.classLevelReq !== undefined) {
    parts.push(`Class Lv ${rule.classLevelReq}`);
  }
  if (rule.questLabel) {
    parts.push(`Quest "${rule.questLabel}"`);
  }
  return parts.join(' OR ');
}

export function isPassiveActivityEarnedByProgression(
  passiveDef: PassiveDef,
  char: CharacterState,
  world: WorldState,
  account?: AccountState
): boolean {
  if (passiveDef.stationReq && account) {
    const ownedTier = account.workshopStations?.[passiveDef.stationReq.stationId] ?? 0;
    if (ownedTier < passiveDef.stationReq.minTier) return false;
  }
  const mainOk =
    passiveDef.unlockConditions.length === 0 ||
    passiveDef.unlockConditions.every((cond) => checkUnlockCondition(cond, char, world, account));
  if (mainOk) return true;
  if (passiveDef.altUnlockConditions && passiveDef.altUnlockConditions.length > 0) {
    return passiveDef.altUnlockConditions.every((cond) =>
      checkUnlockCondition(cond, char, world, account)
    );
  }
  return false;
}

export function isPassiveActivityUnlocked(
  passiveDef: PassiveDef,
  char: CharacterState,
  world: WorldState,
  account?: AccountState
): boolean {
  if (char.unlockedPassiveIds?.includes(passiveDef.id)) {
    if (passiveDef.stationReq && account) {
      const ownedTier = account.workshopStations?.[passiveDef.stationReq.stationId] ?? 0;
      if (ownedTier < passiveDef.stationReq.minTier) return false;
    }
    return true;
  }
  return isPassiveActivityEarnedByProgression(passiveDef, char, world, account);
}

export function formatPassiveActivityRequirement(
  passiveDef: PassiveDef,
  registry: ContentRegistry = contentRegistry
): string {
  const formatConds = (conds: PassiveDef['unlockConditions']): string =>
    conds
      .map((c) => {
        if (c.type === 'skill_level' && c.targetId) {
          const sk = registry.skills.get(c.targetId);
          const name = sk ? registry.strings.t(sk.nameKey) : c.targetId;
          return `${name} Lv ${c.amount}`;
        }
        if (c.type === 'class_level') {
          return `Class Lv ${c.amount}`;
        }
        if (c.type === 'quest_complete' && c.targetId) {
          const q = registry.quests.get(c.targetId);
          return `Quest "${q ? registry.strings.t(q.nameKey) : c.targetId}"`;
        }
        return `${c.type} ${c.amount}`;
      })
      .join(' & ');

  const parts: string[] = [];
  if (passiveDef.unlockConditions.length > 0) {
    parts.push(formatConds(passiveDef.unlockConditions));
  }
  if (passiveDef.altUnlockConditions && passiveDef.altUnlockConditions.length > 0) {
    parts.push(formatConds(passiveDef.altUnlockConditions));
  }
  let baseText = parts.length > 0 ? parts.join(' OR ') : 'Unlocked';
  if (passiveDef.stationReq) {
    const st = registry.stations.get(passiveDef.stationReq.stationId);
    const stName = st ? registry.strings.t(st.nameKey) : passiveDef.stationReq.stationId;
    baseText = `${baseText} + ${stName} T${passiveDef.stationReq.minTier}`;
  }
  return baseText;
}

export function getSpendableGold(char: CharacterState, state: SaveState): number {
  return char.carriedGold + (state.account.currencies.gold ?? 0);
}

export function spendGoldFromCarriedThenBank(
  char: CharacterState,
  state: SaveState,
  amount: number
): boolean {
  if (amount <= 0) return true;
  if (getSpendableGold(char, state) < amount) return false;
  const fromCarried = Math.min(char.carriedGold, amount);
  char.carriedGold -= fromCarried;
  const rem = amount - fromCarried;
  if (rem > 0) {
    state.account.currencies.gold = Math.max(0, (state.account.currencies.gold ?? 0) - rem);
  }
  return true;
}

/**
 * Syncs earned passive slots and passive activities on a character draft in place.
 * Called during skill/class/quest progression and save migration.
 */
export function syncEarnedPassiveUnlocksInPlace(
  char: CharacterState,
  world: WorldState,
  registry: ContentRegistry = contentRegistry,
  events?: SimEvent[],
  account?: AccountState
): void {
  if (!Array.isArray(char.unlockedPassiveIds)) {
    char.unlockedPassiveIds = [];
  }

  let unlockedCount = 0;
  for (let i = 0; i < PASSIVE_SLOT_UNLOCK_RULES.length; i++) {
    const slot = char.passiveSlots.find((s) => s.slotIndex === i);
    const alreadyUnlocked =
      slot && typeof slot.unlocked === 'boolean'
        ? slot.unlocked
        : (char.unlockedPassiveSlotCount ?? 0) > i;
    const earned = isPassiveSlotEarnedByProgression(i, char);
    if (alreadyUnlocked || earned) {
      if (slot && !slot.unlocked) {
        slot.unlocked = true;
      }
      if (!alreadyUnlocked && earned && events) {
        events.push({
          type: 'PASSIVE_SLOT_UNLOCKED',
          characterId: char.id,
          slotIndex: i,
          viaGold: false,
          goldSpent: 0,
        });
      }
      unlockedCount++;
    } else if (slot && slot.unlocked === undefined) {
      slot.unlocked = false;
    }
  }
  // Preserve extra permanent legacy passive slots (index >= 5)
  for (const slot of char.passiveSlots) {
    if (slot.slotIndex >= PASSIVE_SLOT_UNLOCK_RULES.length && slot.unlocked) {
      unlockedCount++;
    }
  }
  char.unlockedPassiveSlotCount = unlockedCount;

  const unlockedSet =
    char.unlockedPassiveIds.length > 0 ? new Set(char.unlockedPassiveIds) : null;
  const allPassives = registry.passives.all();
  for (let i = 0; i < allPassives.length; i++) {
    const pDef = allPassives[i];
    if (unlockedSet && unlockedSet.has(pDef.id)) continue;
    if (pDef.stationReq && account) {
      const ownedTier = account.workshopStations?.[pDef.stationReq.stationId] ?? 0;
      if (ownedTier < pDef.stationReq.minTier) continue;
    }
    // Fast-path inline check for the most common single skill_level condition with no alt conditions
    const conds = pDef.unlockConditions;
    if (
      conds.length === 1 &&
      conds[0].type === 'skill_level' &&
      conds[0].targetId &&
      (!pDef.altUnlockConditions || pDef.altUnlockConditions.length === 0)
    ) {
      if ((char.skills[conds[0].targetId]?.level ?? 1) < conds[0].amount) {
        continue;
      }
      char.unlockedPassiveIds.push(pDef.id);
      if (unlockedSet) unlockedSet.add(pDef.id);
      if (events) {
        events.push({
          type: 'PASSIVE_ACTIVITY_UNLOCKED',
          characterId: char.id,
          passiveId: pDef.id,
          viaGold: false,
          goldSpent: 0,
        });
      }
      continue;
    }
    if (isPassiveActivityEarnedByProgression(pDef, char, world, account)) {
      char.unlockedPassiveIds.push(pDef.id);
      if (unlockedSet) unlockedSet.add(pDef.id);
      if (events) {
        events.push({
          type: 'PASSIVE_ACTIVITY_UNLOCKED',
          characterId: char.id,
          passiveId: pDef.id,
          viaGold: false,
          goldSpent: 0,
        });
      }
    }
  }
}

/**
 * Explicit test/sandbox helper to unlock N passive slots and all passive activities on a SaveState.
 */
export function unlockPassivesForTesting(
  state: SaveState,
  slotCount = 5,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const next = structuredClone(state);
  const clamped = Math.max(0, Math.min(PASSIVE_SLOT_UNLOCK_RULES.length, slotCount));
  const allPassives = registry.passives.all();
  const allPassiveIds = allPassives.map((p) => p.id);
  for (const p of allPassives) {
    if (p.stationReq) {
      const curTier = next.account.workshopStations[p.stationReq.stationId] ?? 0;
      if (curTier < p.stationReq.minTier) {
        next.account.workshopStations[p.stationReq.stationId] = p.stationReq.minTier;
      }
    }
  }
  for (const ch of Object.values(next.characters)) {
    ch.unlockedPassiveSlotCount = clamped;
    ch.unlockedPassiveIds = [...allPassiveIds];
    for (const slot of ch.passiveSlots) {
      slot.unlocked = slot.slotIndex < clamped;
    }
  }
  return next;
}
