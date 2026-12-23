// Pure Subclass Signature Passives & Swap Cooldown helpers.
// Zero DOM, storage, network, or unseeded RNG usage.

import type { CharacterState, ContentId } from '../types/schema';

export const SUBCLASS_SWAP_COOLDOWN_TICKS = 300; // 30 seconds at 10 ticks/sec

export interface SubclassSignaturePassive {
  subclassId: ContentId;
  name: string;
  summary: string;
  damageMultPct: number;
  maxHpPct: number;
  critChancePct: number;
  cooldownReductionPct: number;
  armorPct: number;
}

export function getSubclassSignaturePassive(
  subclassId?: ContentId
): SubclassSignaturePassive | null {
  if (!subclassId) return null;
  const s = subclassId.toLowerCase();

  if (s.includes('bulwark') || s.includes('vanguard') || s.includes('paladin') || s.includes('sentinel') || s.includes('shield')) {
    return {
      subclassId,
      name: 'Bastion Oath',
      summary: '+12% Max HP · +10% Armor',
      damageMultPct: 0,
      maxHpPct: 12,
      critChancePct: 0,
      cooldownReductionPct: 0,
      armorPct: 10,
    };
  }
  if (s.includes('berserk') || s.includes('slayer') || s.includes('execution') || s.includes('fury') || s.includes('blade')) {
    return {
      subclassId,
      name: 'Blood Momentum',
      summary: '+9% Damage · +5% Crit Chance',
      damageMultPct: 9,
      maxHpPct: 0,
      critChancePct: 5,
      cooldownReductionPct: 0,
      armorPct: 0,
    };
  }
  if (s.includes('cleric') || s.includes('druid') || s.includes('oracle') || s.includes('healer') || s.includes('mender') || s.includes('saint')) {
    return {
      subclassId,
      name: 'Sanctuary Conduit',
      summary: '+8% Max HP · +8% Cooldown Reduction',
      damageMultPct: 0,
      maxHpPct: 8,
      critChancePct: 0,
      cooldownReductionPct: 8,
      armorPct: 4,
    };
  }
  if (s.includes('arcane') || s.includes('frost') || s.includes('pyro') || s.includes('storm') || s.includes('chrono') || s.includes('mage')) {
    return {
      subclassId,
      name: 'Leyline Focus',
      summary: '+8% Damage · +6% Cooldown Reduction',
      damageMultPct: 8,
      maxHpPct: 0,
      critChancePct: 2,
      cooldownReductionPct: 6,
      armorPct: 0,
    };
  }
  if (s.includes('shadow') || s.includes('assassin') || s.includes('stalker') || s.includes('ranger') || s.includes('sniper') || s.includes('rogue')) {
    return {
      subclassId,
      name: 'Keen Precision',
      summary: '+7% Crit Chance · +5% Damage',
      damageMultPct: 5,
      maxHpPct: 0,
      critChancePct: 7,
      cooldownReductionPct: 2,
      armorPct: 0,
    };
  }
  return {
    subclassId,
    name: 'Adept Discipline',
    summary: '+6% Damage · +6% Max HP',
    damageMultPct: 6,
    maxHpPct: 6,
    critChancePct: 2,
    cooldownReductionPct: 2,
    armorPct: 2,
  };
}

export function getSubclassSwapCooldownRemainingTicks(
  character: CharacterState,
  currentTick: number
): number {
  const until = character.subclassSwapCooldownUntilTick ?? 0;
  return Math.max(0, until - currentTick);
}
