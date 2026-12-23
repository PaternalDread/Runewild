// Pure Ascension / Rebirth Mutators module (Runewild v1.4.0).
// Zero DOM, storage, network, or unseeded RNG usage.

import type { AccountState, AscensionMutatorId, SimEvent } from '../types/schema';

export interface AscensionMutatorDef {
  id: AscensionMutatorId;
  name: string;
  badge: string;
  title: string;
  summary: string;
  lpBonusMult: number;
  playerMaxHpMult: number;
  enemyDamageMult: number;
  goldGainMult: number;
  xpGainMult: number;
  bannerClass: string;
}

export const ASCENSION_MUTATOR_MAX_LP_MULT = 2.5;

export const ASCENSION_MUTATOR_DEFS: Record<AscensionMutatorId, AscensionMutatorDef> = {
  ironman: {
    id: 'ironman',
    name: 'Ironman Oath',
    badge: 'IRON',
    title: 'Ironbound',
    summary: '-15% Max HP & -15% Gold gain in exchange for +0.35x Legacy Points.',
    lpBonusMult: 0.35,
    playerMaxHpMult: 0.85,
    enemyDamageMult: 1.0,
    goldGainMult: 0.85,
    xpGainMult: 1.0,
    bannerClass: 'border-rose-500/60 bg-rose-500/12 text-rose-200',
  },
  scarcity: {
    id: 'scarcity',
    name: 'Scarcity Vow',
    badge: 'SCARCE',
    title: 'Ascetic',
    summary: '-25% Gold gain in exchange for +0.25x Legacy Points.',
    lpBonusMult: 0.25,
    playerMaxHpMult: 1.0,
    enemyDamageMult: 1.0,
    goldGainMult: 0.75,
    xpGainMult: 1.0,
    bannerClass: 'border-amber-500/60 bg-amber-500/12 text-amber-200',
  },
  frenzy: {
    id: 'frenzy',
    name: 'Frenzy Trial',
    badge: 'FRENZY',
    title: 'Stormborn',
    summary: 'Enemies deal +20% damage; heroes gain +15% XP & +0.30x Legacy Points.',
    lpBonusMult: 0.3,
    playerMaxHpMult: 1.0,
    enemyDamageMult: 1.2,
    goldGainMult: 1.0,
    xpGainMult: 1.15,
    bannerClass: 'border-violet-500/60 bg-violet-500/12 text-violet-200',
  },
};

export const ALL_ASCENSION_MUTATOR_IDS: readonly AscensionMutatorId[] = [
  'ironman',
  'scarcity',
  'frenzy',
];

const VALID_MUTATOR_SET = new Set<string>(ALL_ASCENSION_MUTATOR_IDS);

export function normalizeActiveMutators(raw: unknown): AscensionMutatorId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AscensionMutatorId>();
  for (const id of raw) {
    if (typeof id === 'string' && VALID_MUTATOR_SET.has(id)) {
      seen.add(id as AscensionMutatorId);
    }
  }
  return ALL_ASCENSION_MUTATOR_IDS.filter((id) => seen.has(id));
}

export function computeAscensionMutatorLpMultiplier(
  mutators?: readonly AscensionMutatorId[]
): number {
  const normalized = normalizeActiveMutators(mutators);
  let bonus = 0;
  for (const id of normalized) {
    bonus += ASCENSION_MUTATOR_DEFS[id].lpBonusMult;
  }
  const raw = 1 + bonus;
  return Math.max(1.0, Math.min(ASCENSION_MUTATOR_MAX_LP_MULT, Number(raw.toFixed(4))));
}

export interface MutatorRuntimeMultipliers {
  lpMult: number;
  playerMaxHpMult: number;
  enemyDamageMult: number;
  goldGainMult: number;
  xpGainMult: number;
}

export function getMutatorRuntimeMultipliers(
  mutators?: readonly AscensionMutatorId[]
): MutatorRuntimeMultipliers {
  const normalized = normalizeActiveMutators(mutators);
  let playerMaxHpMult = 1.0;
  let enemyDamageMult = 1.0;
  let goldGainMult = 1.0;
  let xpGainMult = 1.0;

  for (const id of normalized) {
    const def = ASCENSION_MUTATOR_DEFS[id];
    playerMaxHpMult *= def.playerMaxHpMult;
    enemyDamageMult *= def.enemyDamageMult;
    goldGainMult *= def.goldGainMult;
    xpGainMult *= def.xpGainMult;
  }

  return {
    lpMult: computeAscensionMutatorLpMultiplier(normalized),
    playerMaxHpMult: Math.max(0.5, Math.min(1.0, Number(playerMaxHpMult.toFixed(4)))),
    enemyDamageMult: Math.max(1.0, Math.min(2.0, Number(enemyDamageMult.toFixed(4)))),
    goldGainMult: Math.max(0.4, Math.min(1.0, Number(goldGainMult.toFixed(4)))),
    xpGainMult: Math.max(0.75, Math.min(1.5, Number(xpGainMult.toFixed(4)))),
  };
}

export function getMutatorTitlesForSet(mutators?: readonly AscensionMutatorId[]): string[] {
  const normalized = normalizeActiveMutators(mutators);
  return normalized.map((id) => ASCENSION_MUTATOR_DEFS[id].title);
}

export function toggleAscensionMutatorOnDraft(params: {
  account: AccountState;
  mutatorId: AscensionMutatorId;
  events: SimEvent[];
}): { ok: boolean; active: AscensionMutatorId[] } {
  const { account, mutatorId, events } = params;
  if (!VALID_MUTATOR_SET.has(mutatorId)) {
    return { ok: false, active: normalizeActiveMutators(account.activeAscensionMutators) };
  }
  const current = new Set(normalizeActiveMutators(account.activeAscensionMutators));
  if (current.has(mutatorId)) {
    current.delete(mutatorId);
  } else {
    current.add(mutatorId);
  }
  const next = ALL_ASCENSION_MUTATOR_IDS.filter((id) => current.has(id));
  account.activeAscensionMutators = next;
  events.push({ type: 'INTENT_APPLIED', intentType: 'TOGGLE_ASCENSION_MUTATOR' });
  return { ok: true, active: next };
}
