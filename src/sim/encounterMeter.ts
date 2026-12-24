// Pure Encounter DPS Meter & Wipe Diagnostics module.
// Zero DOM, storage, network, or unseeded RNG usage.

import type {
  ContentId,
  EncounterMemberMeter,
  EncounterMeterState,
  PartyRole,
} from '../types/schema';

export interface EncounterMemberSummary {
  characterId: string;
  name: string;
  role: PartyRole;
  dps: number;
  hps: number;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  uptimePct: number;
  overcappedResourcePct: number;
  dryResourcePct: number;
  topAbilityId: string | null;
  topAbilityDamage: number;
  totalCasts: number;
}

export function createEncounterMeter(
  encounterKind: EncounterMeterState['encounterKind'],
  label: string,
  startedAtTick: number
): EncounterMeterState {
  return {
    encounterKind,
    label,
    startedAtTick,
    elapsedTicks: 0,
    members: {},
    missedInterruptCount: 0,
    peakSingleHitTaken: 0,
    wipeCause: null,
    wipeDiagnosticDetail: null,
  };
}

function ensureMember(
  meter: EncounterMeterState,
  characterId: string,
  name: string,
  role: PartyRole
): EncounterMemberMeter {
  let m = meter.members[characterId];
  if (!m) {
    m = {
      characterId,
      name,
      role,
      damageDealt: 0,
      healingDone: 0,
      damageTaken: 0,
      activeTicks: 0,
      totalResourceTicks: 0,
      overcappedResourceTicks: 0,
      dryResourceTicks: 0,
      castsByAbility: {},
      damageByAbility: {},
    };
    meter.members[characterId] = m;
  } else {
    m.name = name;
    m.role = role;
  }
  return m;
}

export function recordEncounterDamage(
  meter: EncounterMeterState | undefined,
  characterId: string,
  name: string,
  role: PartyRole,
  amount: number,
  abilityId?: ContentId | null
): void {
  if (!meter || amount <= 0 || !Number.isFinite(amount)) return;
  const m = ensureMember(meter, characterId, name, role);
  const rounded = Math.round(amount);
  m.damageDealt += rounded;
  const key = abilityId ?? 'auto_attack';
  m.damageByAbility[key] = (m.damageByAbility[key] ?? 0) + rounded;
  if (abilityId) {
    m.castsByAbility[key] = (m.castsByAbility[key] ?? 0) + 1;
  }
}

export function recordEncounterHealing(
  meter: EncounterMeterState | undefined,
  characterId: string,
  name: string,
  role: PartyRole,
  amount: number,
  abilityId?: ContentId | null
): void {
  if (!meter || amount <= 0 || !Number.isFinite(amount)) return;
  const m = ensureMember(meter, characterId, name, role);
  m.healingDone += Math.round(amount);
  if (abilityId) {
    m.castsByAbility[abilityId] = (m.castsByAbility[abilityId] ?? 0) + 1;
  }
}

export function recordEncounterDamageTaken(
  meter: EncounterMeterState | undefined,
  characterId: string,
  name: string,
  role: PartyRole,
  amount: number
): void {
  if (!meter || amount <= 0 || !Number.isFinite(amount)) return;
  const m = ensureMember(meter, characterId, name, role);
  const rounded = Math.round(amount);
  m.damageTaken += rounded;
  if (rounded > (meter.peakSingleHitTaken ?? 0)) {
    meter.peakSingleHitTaken = rounded;
  }
}

export function recordEncounterMissedInterrupt(
  meter: EncounterMeterState | undefined
): void {
  if (!meter) return;
  meter.missedInterruptCount = (meter.missedInterruptCount ?? 0) + 1;
}

export function tickEncounterMeter(
  meter: EncounterMeterState | undefined,
  participants: readonly {
    characterId: string;
    name: string;
    role: PartyRole;
    alive: boolean;
    primaryResourceRatio?: number;
  }[],
  ticks = 1
): void {
  if (!meter || ticks <= 0) return;
  meter.elapsedTicks += ticks;
  for (const p of participants) {
    const m = ensureMember(meter, p.characterId, p.name, p.role);
    if (p.alive) {
      m.activeTicks += ticks;
      if (typeof p.primaryResourceRatio === 'number' && Number.isFinite(p.primaryResourceRatio)) {
        m.totalResourceTicks += ticks;
        if (p.primaryResourceRatio >= 0.99) {
          m.overcappedResourceTicks += ticks;
        } else if (p.primaryResourceRatio <= 0.05) {
          m.dryResourceTicks += ticks;
        }
      }
    }
  }
}

export function summarizeEncounterMeter(meter: EncounterMeterState | undefined): EncounterMemberSummary[] {
  if (!meter) return [];
  const seconds = Math.max(0.1, meter.elapsedTicks * 0.1);
  return Object.values(meter.members)
    .map((m) => {
      let topAbilityId: string | null = null;
      let topAbilityDamage = 0;
      for (const [abId, dmg] of Object.entries(m.damageByAbility)) {
        if (dmg > topAbilityDamage) {
          topAbilityDamage = dmg;
          topAbilityId = abId;
        }
      }
      let totalCasts = 0;
      for (const c of Object.values(m.castsByAbility)) {
        totalCasts += c;
      }
      // Never default zero-activity heroes to 100% uptime!
      const uptimePct =
        meter.elapsedTicks > 0 && m.activeTicks > 0
          ? Math.min(100, Math.round((m.activeTicks / meter.elapsedTicks) * 100))
          : 0;
      const overcappedResourcePct =
        m.totalResourceTicks > 0 ? Math.round((m.overcappedResourceTicks / m.totalResourceTicks) * 100) : 0;
      const dryResourcePct =
        m.totalResourceTicks > 0 ? Math.round((m.dryResourceTicks / m.totalResourceTicks) * 100) : 0;
      return {
        characterId: m.characterId,
        name: m.name,
        role: m.role,
        dps: Math.round(m.damageDealt / seconds),
        hps: Math.round(m.healingDone / seconds),
        damageDealt: m.damageDealt,
        healingDone: m.healingDone,
        damageTaken: m.damageTaken,
        uptimePct,
        overcappedResourcePct,
        dryResourcePct,
        topAbilityId,
        topAbilityDamage,
        totalCasts,
      };
    })
    .sort((a, b) => b.dps - a.dps || b.hps - a.hps || a.name.localeCompare(b.name));
}

export function diagnoseWipeCause(params: {
  meter: EncounterMeterState | undefined;
  leaderMaxHp: number;
}): { cause: string; detail: string } {
  const { meter, leaderMaxHp } = params;
  if (!meter) {
    return { cause: 'Sustained attrition', detail: 'Outlasted by enemy damage over time.' };
  }

  const members = Object.values(meter.members);
  const totalDamageTaken = members.reduce((sum, m) => sum + m.damageTaken, 0);
  const totalHealingDone = members.reduce((sum, m) => sum + m.healingDone, 0);
  const peakHit = meter.peakSingleHitTaken ?? 0;

  if ((meter.missedInterruptCount ?? 0) > 0) {
    return {
      cause: 'Missed interrupt',
      detail: `${meter.missedInterruptCount} unmitigated enemy cast${meter.missedInterruptCount === 1 ? '' : 's'} landed.`,
    };
  }

  if (leaderMaxHp > 0 && peakHit >= leaderMaxHp * 0.45) {
    return {
      cause: 'Tank burst',
      detail: `Peak hit of ${Math.round(peakHit).toLocaleString()} exceeded 45% of max HP.`,
    };
  }

  const dryMembers = members.filter(
    (m) => m.totalResourceTicks > 10 && m.dryResourceTicks / m.totalResourceTicks >= 0.35
  );
  if (dryMembers.length > 0) {
    return {
      cause: 'Mana dry',
      detail: `${dryMembers[0].name} spent ${Math.round((dryMembers[0].dryResourceTicks / dryMembers[0].totalResourceTicks) * 100)}% of encounter resource-starved.`,
    };
  }

  if (totalDamageTaken > 0 && totalHealingDone < totalDamageTaken * 0.25) {
    return {
      cause: 'Heal starved',
      detail: `Healing covered ${Math.round((totalHealingDone / totalDamageTaken) * 100)}% of incoming damage.`,
    };
  }

  return {
    cause: 'Sustained attrition',
    detail: `Took ${Math.round(totalDamageTaken).toLocaleString()} damage across ${Math.max(1, Math.round(meter.elapsedTicks * 0.1))}s.`,
  };
}
