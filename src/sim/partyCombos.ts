// Pure deterministic Primer / Detonator Party Combo engine.
// Zero DOM, storage, network, or unseeded RNG usage.

import type {
  AbilityDef,
  ActiveComboPrimer,
  CombatRuntimeState,
  ComboTag,
  ComboTriggerFlash,
  CharacterState,
} from '../types/schema';

export type ComboRole = 'primer' | 'detonator' | 'none';
export type AbilityRoleTag =
  | 'Primer'
  | 'Detonator'
  | 'Interrupt'
  | 'Cleanse'
  | 'Ward'
  | 'Block'
  | 'Sustain';

export interface AbilityComboProfile {
  tag: ComboTag;
  role: ComboRole;
}

const COMBO_PAIR_RESULTS: Record<
  ComboTag,
  { name: string; kind: ComboTriggerFlash['kind']; damageMult: number; shieldPct: number; staggerTicks: number }
> = {
  Sunder: { name: 'Shatter Burst', kind: 'burst', damageMult: 0.35, shieldPct: 0, staggerTicks: 15 },
  Mark: { name: 'Precision Execute', kind: 'stagger', damageMult: 0.3, shieldPct: 0, staggerTicks: 25 },
  Hex: { name: 'Void Detonation', kind: 'burst', damageMult: 0.4, shieldPct: 0, staggerTicks: 15 },
  Bleed: { name: 'Crimson Rupture', kind: 'burst', damageMult: 0.32, shieldPct: 0, staggerTicks: 10 },
  Shock: { name: 'Arc Overload', kind: 'stagger', damageMult: 0.28, shieldPct: 0, staggerTicks: 30 },
  Ward: { name: 'Aegis Pulse', kind: 'shield', damageMult: 0.12, shieldPct: 0.12, staggerTicks: 0 },
};

export function getAbilityComboProfile(ability: AbilityDef): AbilityComboProfile | null {
  const hay = `${ability.id} ${ability.nameKey} ${ability.damageType ?? ''}`.toLowerCase();
  const hasHeal = (ability.healCoeff ?? 0) > 0;
  const hasStatus = Boolean(ability.appliesStatus && ability.appliesStatus.length > 0);
  const highCoeff = ability.damageCoeff >= 1.5;

  if (hay.includes('ward') || hay.includes('shield') || hay.includes('aegis') || (hasHeal && ability.targeting === 'self')) {
    return { tag: 'Ward', role: hasHeal ? 'detonator' : 'primer' };
  }
  if (hay.includes('sunder') || hay.includes('break') || hay.includes('armor')) {
    return { tag: 'Sunder', role: highCoeff ? 'detonator' : 'primer' };
  }
  if (hay.includes('mark') || hay.includes('hunt') || hay.includes('aim')) {
    return { tag: 'Mark', role: highCoeff ? 'detonator' : 'primer' };
  }
  if (hay.includes('hex') || hay.includes('curse') || ability.damageType === 'shadow') {
    return { tag: 'Hex', role: highCoeff ? 'detonator' : 'primer' };
  }
  if (hay.includes('bleed') || hay.includes('rend') || hay.includes('slash')) {
    return { tag: 'Bleed', role: highCoeff ? 'detonator' : 'primer' };
  }
  if (hay.includes('shock') || hay.includes('volt') || ability.damageType === 'lightning') {
    return { tag: 'Shock', role: highCoeff ? 'detonator' : 'primer' };
  }
  if (hasStatus && ability.damageCoeff > 0 && ability.damageCoeff < 1.5) {
    return { tag: 'Mark', role: 'primer' };
  }
  if (highCoeff) {
    return { tag: 'Sunder', role: 'detonator' };
  }
  return null;
}

/**
 * Deterministic role tagging for all active/subclass/race abilities across the 8-slot bar,
 * AI thresholds, and 3-tier mutation breakdowns.
 */
export function getAbilityRoleTags(ability: AbilityDef): AbilityRoleTag[] {
  if (ability.roleTags && ability.roleTags.length > 0) {
    return Array.from(new Set(ability.roleTags));
  }
  const tags = new Set<AbilityRoleTag>();
  const hay = `${ability.id} ${ability.nameKey} ${ability.descriptionKey ?? ''}`.toLowerCase();
  const profile = getAbilityComboProfile(ability);
  if (profile?.role === 'primer') tags.add('Primer');
  if (profile?.role === 'detonator') tags.add('Detonator');

  if (
    hay.includes('stun') ||
    hay.includes('bash') ||
    hay.includes('interrupt') ||
    hay.includes('silence') ||
    hay.includes('shock') ||
    hay.includes('slam') ||
    hay.includes('kick')
  ) {
    tags.add('Interrupt');
  }
  if (
    hay.includes('cleanse') ||
    hay.includes('dispel') ||
    hay.includes('purge') ||
    hay.includes('purify') ||
    hay.includes('cure')
  ) {
    tags.add('Cleanse');
  }
  if (
    hay.includes('block') ||
    hay.includes('ward') ||
    hay.includes('aegis') ||
    hay.includes('bulwark') ||
    hay.includes('guard') ||
    hay.includes('barrier') ||
    hay.includes('shield') ||
    hay.includes('fortify')
  ) {
    tags.add('Ward');
    tags.add('Block');
  }
  if (
    (ability.healCoeff ?? 0) > 0 ||
    hay.includes('mend') ||
    hay.includes('heal') ||
    hay.includes('renew') ||
    hay.includes('wind') ||
    hay.includes('drain') ||
    hay.includes('siphon')
  ) {
    tags.add('Sustain');
  }

  if (tags.size === 0) {
    tags.add(ability.damageCoeff >= 1.45 ? 'Detonator' : 'Primer');
  }
  return Array.from(tags);
}

export interface ComboResolution {
  triggered: boolean;
  bonusDamage: number;
  sharedShield: number;
  staggerTicks: number;
  flash?: ComboTriggerFlash;
}

/**
 * Evaluates whether an ability primes or detonates the active party combo primer.
 * Deterministic and O(1).
 */
export function processAbilityComboInPlace(params: {
  cs: CombatRuntimeState;
  character: CharacterState;
  ability: AbilityDef;
  baseDamageDealt: number;
  currentTick: number;
  partySize: number;
}): ComboResolution {
  const { cs, character, ability, baseDamageDealt, currentTick, partySize } = params;
  const profile = getAbilityComboProfile(ability);
  if (!profile) {
    return { triggered: false, bonusDamage: 0, sharedShield: 0, staggerTicks: 0 };
  }

  // Expire stale primer deterministically
  const existing: ActiveComboPrimer | null =
    cs.activeComboPrimer && cs.activeComboPrimer.expiresAtTick >= currentTick
      ? cs.activeComboPrimer
      : null;
  if (!existing && cs.activeComboPrimer) {
    cs.activeComboPrimer = null;
  }

  if (existing && profile.role === 'detonator') {
    const spec = COMBO_PAIR_RESULTS[existing.tag];
    // Scale gently with party size (up to 8-member chain synergy)
    const chainScale = 1 + Math.min(7, Math.max(0, partySize - 1)) * 0.08;
    const bonusDamage = Math.round(Math.max(0, baseDamageDealt) * spec.damageMult * chainScale);
    const sharedShield =
      spec.shieldPct > 0 ? Math.max(1, Math.round(character.maxHp * spec.shieldPct * chainScale)) : 0;
    const staggerTicks = Math.round(spec.staggerTicks * (existing.sourceCharId !== character.id ? 1.2 : 1));

    const flash: ComboTriggerFlash = {
      name: spec.name,
      primerTag: existing.tag,
      detonatorTag: profile.tag,
      kind: spec.kind,
      bonusValue: spec.kind === 'shield' ? sharedShield : bonusDamage,
      triggeredAtTick: currentTick,
      sourceName: character.name,
      chainLength: Math.max(1, Math.min(8, partySize)),
    };
    cs.lastComboTrigger = flash;
    cs.activeComboPrimer = null;
    if (staggerTicks > 0) {
      cs.enemyAttackProgressTicks = Math.max(0, cs.enemyAttackProgressTicks - staggerTicks);
    }
    if (sharedShield > 0) {
      cs.playerShield = (cs.playerShield ?? 0) + sharedShield;
      if (cs.partyMembers) {
        for (const pm of cs.partyMembers) {
          if (pm.alive) pm.shield = (pm.shield ?? 0) + sharedShield;
        }
      }
    }
    return { triggered: true, bonusDamage, sharedShield, staggerTicks, flash };
  }

  // Otherwise prime the target for 80 ticks (8.0s)
  if (profile.role === 'primer') {
    cs.activeComboPrimer = {
      tag: profile.tag,
      sourceCharId: character.id,
      sourceName: character.name,
      expiresAtTick: currentTick + 80,
    };
  }
  return { triggered: false, bonusDamage: 0, sharedShield: 0, staggerTicks: 0 };
}
