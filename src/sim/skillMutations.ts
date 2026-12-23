// Pure 3-tier Skill Mutations & Capped Account-Wide Cross-Class Echoes (Runewild v1.4.0).
// Zero DOM, storage, network, or unseeded RNG usage.

import type { CharacterState, ContentId, SaveState } from '../types/schema';

export type MutationTier = 1 | 2 | 3;

export interface SkillMutationNodeDef {
  id: string;
  skillId: ContentId;
  tier: MutationTier;
  name: string;
  description: string;
  requiredSkillLevel: number;
  pointCost: number;
  prerequisiteNodeId: string | null;
  xpBonusPct: number;
  speedBonusPct: number;
  yieldBonusPct: number;
  qualityBonusPct: number;
}

export interface CrossClassEchoDef {
  id: string;
  name: string;
  sourceLabel: string;
  description: string;
  kind: 'class_level' | 'account_level';
  classId?: ContentId;
  requiredLevel: number;
  stat: 'maxHpPct' | 'healingPct' | 'cdrPct' | 'critPct' | 'attackSpeedPct' | 'allXpPct';
  bonusPct: number;
  capPct: number;
}

export const CROSS_CLASS_ECHO_DEFS: readonly CrossClassEchoDef[] = [
  {
    id: 'echo_warrior_vitality',
    name: 'Bulwark Echo',
    sourceLabel: 'Warrior Lv 25',
    description: '+4% Max HP across all heroes (Echo cap: +12%).',
    kind: 'class_level',
    classId: 'warrior',
    requiredLevel: 25,
    stat: 'maxHpPct',
    bonusPct: 4,
    capPct: 12,
  },
  {
    id: 'echo_cleric_grace',
    name: 'Aegis Hymn Echo',
    sourceLabel: 'Cleric Lv 25',
    description: '+4% Healing & Shielding across all heroes (Echo cap: +12%).',
    kind: 'class_level',
    classId: 'cleric',
    requiredLevel: 25,
    stat: 'healingPct',
    bonusPct: 4,
    capPct: 12,
  },
  {
    id: 'echo_mage_cadence',
    name: 'Ley Cadence Echo',
    sourceLabel: 'Mage Lv 25',
    description: '+3% Cooldown Reduction across all heroes (Echo cap: +9%).',
    kind: 'class_level',
    classId: 'mage',
    requiredLevel: 25,
    stat: 'cdrPct',
    bonusPct: 3,
    capPct: 9,
  },
  {
    id: 'echo_rogue_edge',
    name: 'Shadow Edge Echo',
    sourceLabel: 'Rogue Lv 25',
    description: '+3% Critical Chance across all heroes (Echo cap: +9%).',
    kind: 'class_level',
    classId: 'rogue',
    requiredLevel: 25,
    stat: 'critPct',
    bonusPct: 3,
    capPct: 9,
  },
  {
    id: 'echo_ranger_tempo',
    name: 'Windstep Echo',
    sourceLabel: 'Ranger Lv 25',
    description: '+4% Attack Speed across all heroes (Echo cap: +12%).',
    kind: 'class_level',
    classId: 'ranger',
    requiredLevel: 25,
    stat: 'attackSpeedPct',
    bonusPct: 4,
    capPct: 12,
  },
  {
    id: 'echo_account_sage',
    name: 'Chronicler Echo',
    sourceLabel: 'Account Lv 25',
    description: '+5% All Skill & Combat XP account-wide (Echo cap: +15%).',
    kind: 'account_level',
    requiredLevel: 25,
    stat: 'allXpPct',
    bonusPct: 5,
    capPct: 15,
  },
];

export function getSkillMutationNodes(skillId: ContentId): readonly SkillMutationNodeDef[] {
  const t1Id = `${skillId}_mut_t1`;
  const t2Id = `${skillId}_mut_t2`;
  const t3Id = `${skillId}_mut_t3`;
  return [
    {
      id: t1Id,
      skillId,
      tier: 1,
      name: 'Refined Cadence',
      description: '+5% Skill XP & +4% Action Speed.',
      requiredSkillLevel: 25,
      pointCost: 1,
      prerequisiteNodeId: null,
      xpBonusPct: 5,
      speedBonusPct: 4,
      yieldBonusPct: 0,
      qualityBonusPct: 0,
    },
    {
      id: t2Id,
      skillId,
      tier: 2,
      name: 'Focused Resonance',
      description: '+6% Skill XP & +8% Double Yield Chance.',
      requiredSkillLevel: 75,
      pointCost: 2,
      prerequisiteNodeId: t1Id,
      xpBonusPct: 6,
      speedBonusPct: 0,
      yieldBonusPct: 8,
      qualityBonusPct: 0,
    },
    {
      id: t3Id,
      skillId,
      tier: 3,
      name: 'Apex Mastery',
      description: '+8% Skill XP, +6% Action Speed & +12% Quality Score Bonus.',
      requiredSkillLevel: 150,
      pointCost: 3,
      prerequisiteNodeId: t2Id,
      xpBonusPct: 8,
      speedBonusPct: 6,
      yieldBonusPct: 0,
      qualityBonusPct: 12,
    },
  ];
}

export function getMutationPointsTotal(skillLevel: number): number {
  return Math.max(0, Math.floor(Math.max(0, skillLevel) / 25));
}

export function getUnlockedMutationIds(
  character: CharacterState,
  skillId: ContentId
): string[] {
  const raw = character.skillMutations?.[skillId];
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const nodes = getSkillMutationNodes(skillId);
  const validSet = new Set(nodes.map((n) => n.id));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of raw) {
    if (!validSet.has(id) || seen.has(id)) continue;
    const node = nodes.find((n) => n.id === id)!;
    if (node.prerequisiteNodeId && !seen.has(node.prerequisiteNodeId)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function getMutationPointsSpent(character: CharacterState, skillId: ContentId): number {
  const unlocked = new Set(getUnlockedMutationIds(character, skillId));
  let spent = 0;
  for (const node of getSkillMutationNodes(skillId)) {
    if (unlocked.has(node.id)) spent += node.pointCost;
  }
  return spent;
}

export function getMutationPointsAvailable(character: CharacterState, skillId: ContentId): number {
  const skillLv = character.skills[skillId]?.level ?? 1;
  return Math.max(0, getMutationPointsTotal(skillLv) - getMutationPointsSpent(character, skillId));
}

export interface SkillMutationBonuses {
  xpMult: number;
  speedBonusPct: number;
  yieldBonusPct: number;
  qualityBonusPct: number;
  unlockedCount: number;
}

export function getSkillMutationBonuses(
  character: CharacterState,
  skillId: ContentId
): SkillMutationBonuses {
  const unlocked = new Set(getUnlockedMutationIds(character, skillId));
  let xpPct = 0;
  let speedBonusPct = 0;
  let yieldBonusPct = 0;
  let qualityBonusPct = 0;
  for (const node of getSkillMutationNodes(skillId)) {
    if (!unlocked.has(node.id)) continue;
    xpPct += node.xpBonusPct;
    speedBonusPct += node.speedBonusPct;
    yieldBonusPct += node.yieldBonusPct;
    qualityBonusPct += node.qualityBonusPct;
  }
  return {
    xpMult: Number((1 + xpPct / 100).toFixed(4)),
    speedBonusPct,
    yieldBonusPct,
    qualityBonusPct,
    unlockedCount: unlocked.size,
  };
}

export function unlockSkillMutationOnDraft(params: {
  character: CharacterState;
  skillId: ContentId;
  nodeId: string;
}): { ok: boolean; reason?: string } {
  const { character, skillId, nodeId } = params;
  const nodes = getSkillMutationNodes(skillId);
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, reason: 'Mutation node not found.' };

  const current = getUnlockedMutationIds(character, skillId);
  if (current.includes(nodeId)) return { ok: false, reason: 'Already unlocked.' };

  const skillLv = character.skills[skillId]?.level ?? 1;
  if (skillLv < node.requiredSkillLevel) {
    return { ok: false, reason: `Requires Skill Lv ${node.requiredSkillLevel}.` };
  }
  if (node.prerequisiteNodeId && !current.includes(node.prerequisiteNodeId)) {
    return { ok: false, reason: `Unlock Tier ${node.tier - 1} first.` };
  }
  const available = getMutationPointsAvailable(character, skillId);
  if (available < node.pointCost) {
    return { ok: false, reason: `Needs ${node.pointCost} mutation point(s).` };
  }

  if (!character.skillMutations) character.skillMutations = {};
  character.skillMutations[skillId] = [...current, nodeId];
  return { ok: true };
}

export function respecSkillMutationsOnDraft(params: {
  character: CharacterState;
  skillId?: ContentId;
}): { ok: boolean; refundedPoints: number } {
  const { character, skillId } = params;
  if (!character.skillMutations) return { ok: true, refundedPoints: 0 };

  let refunded = 0;
  if (skillId) {
    refunded = getMutationPointsSpent(character, skillId);
    delete character.skillMutations[skillId];
  } else {
    for (const sId of Object.keys(character.skillMutations)) {
      refunded += getMutationPointsSpent(character, sId);
    }
    character.skillMutations = {};
  }
  return { ok: true, refundedPoints: refunded };
}

export interface CrossClassEchoSummary {
  maxHpPct: number;
  healingPct: number;
  cdrPct: number;
  critPct: number;
  attackSpeedPct: number;
  allXpPct: number;
  unlockedEchoIds: string[];
  totalUnlocked: number;
}

export function computeCrossClassEchoes(state: SaveState): CrossClassEchoSummary {
  const chars = Object.values(state.characters).filter((c): c is CharacterState => Boolean(c));
  const bestClassLv = new Map<ContentId, number>();
  for (const ch of chars) {
    for (const [classId, prog] of Object.entries(ch.classLevels ?? {})) {
      const cur = bestClassLv.get(classId) ?? 0;
      const lv = prog?.level ?? 1;
      if (lv > cur) bestClassLv.set(classId, lv);
    }
  }
  const accountLv = state.account.accountLevel ?? 1;

  const summary: CrossClassEchoSummary = {
    maxHpPct: 0,
    healingPct: 0,
    cdrPct: 0,
    critPct: 0,
    attackSpeedPct: 0,
    allXpPct: 0,
    unlockedEchoIds: [],
    totalUnlocked: 0,
  };

  for (const def of CROSS_CLASS_ECHO_DEFS) {
    let unlocked = false;
    if (def.kind === 'account_level') {
      unlocked = accountLv >= def.requiredLevel;
    } else if (def.classId) {
      unlocked = (bestClassLv.get(def.classId) ?? 0) >= def.requiredLevel;
    }
    if (!unlocked) continue;
    summary.unlockedEchoIds.push(def.id);
    summary[def.stat] = Math.min(def.capPct, summary[def.stat] + def.bonusPct);
  }
  summary.totalUnlocked = summary.unlockedEchoIds.length;
  return summary;
}

export function sanitizeCharacterSkillMutations(
  raw: Record<string, string[]> | undefined
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned: Record<string, string[]> = {};
  for (const [skillId, ids] of Object.entries(raw)) {
    if (!Array.isArray(ids) || ids.length === 0) continue;
    const nodes = getSkillMutationNodes(skillId);
    const validSet = new Set(nodes.map((n) => n.id));
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const id of ids) {
      if (typeof id !== 'string' || !validSet.has(id) || seen.has(id)) continue;
      const node = nodes.find((n) => n.id === id)!;
      if (node.prerequisiteNodeId && !seen.has(node.prerequisiteNodeId)) continue;
      seen.add(id);
      kept.push(id);
    }
    if (kept.length > 0) cleaned[skillId] = kept;
  }
  return cleaned;
}
