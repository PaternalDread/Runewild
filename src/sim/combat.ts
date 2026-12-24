import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import {
  EQUIP_SLOTS,
  autoEquipBestGearOnDraft,
  syncCharacterMaxHp,
} from './inventory';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  addItemToContainerWithCap,
  routeItemWithSpillover,
} from './inventoryRules';
import { getTierRank } from './itemTiers';
import {
  MAX_SLOTTED_ABILITIES,
  computeRaceClassStatBonuses,
  getRacialRuleValue,
} from './raceClass';
import {
  computeTalentCombatResourcePerks,
  progressRebirthTalentBlueprintOnLevelUpInPlace,
} from './talents';
import { creditPartyQuestProgressOnDraft, recordQuestProgressOnDraft } from './quests';
import { getRegionById, resolveFrontierCombatPool } from './frontier';
import {
  computeCombatSpecializationBonuses,
  computeDeathMitigationFactor,
} from './mechanics';
import { nextFloatInPlace, nextIntInPlace } from './rng';
import { checkMilestonesForSkill } from './skills';
import {
  applyXpGainInPlace,
  computeLegacyUpgradeXpMult,
  computeRebirthPrestigeXpMult,
  computeTotalXpWithMultipliers,
  getEffectiveRebirthPrestigeCount,
  xpForLevel,
} from './xp';
import {
  applySoftCapDiminishingReturns,
  calculateActiveSetBonuses,
} from './equipmentSets';
import { SET_DROP_POOLS_BY_BAND } from '../content/sets';
import {
  computeInfiniteDungeonFloorRewards,
  computeWorldTierActiveGoldMult,
  getCanonicalRarityForItem,
  getDungeonDifficultyDef,
} from './v100Formulas';
import {
  capOfflinePassiveGold,
  clampItemRarityPipeline,
  computeInfiniteFrontierScaling,
  computeMemberEffectiveDropWT,
  evaluateOfflineChestPayout,
  getAccountHighestUnlockedWT,
  getEffectiveWorldTierForContext,
  resolveDropEncounterSource,
  type DropEncounterSource,
} from './worldTierRules';
import {
  createEncounterMeter,
  diagnoseWipeCause,
  recordEncounterDamage,
  recordEncounterDamageTaken,
  recordEncounterHealing,
  recordEncounterMissedInterrupt,
  tickEncounterMeter,
} from './encounterMeter';
import { getAbilityRoleTags, processAbilityComboInPlace } from './partyCombos';
import { getSubclassSignaturePassive } from './subclassPassives';
import { getMutatorRuntimeMultipliers } from './ascensionMutators';
import { type CrossClassEchoSummary } from './skillMutations';
import type { AscensionMutatorId } from '../types/schema';
import {
  MAX_PARTY_SIZE,
  appendActivityFeedEntry,
  evaluateRaidReadinessGate,
  inferDefaultPartyRole,
  isCombatPartyMode,
  isRolePriorityLootPolicy,
  resolveRolePriorityLootDestination,
  restorePausedMemberSnapshotInPlace,
  syncPartyMemberStatesInPlace,
  type RolePriorityDestinationStage,
} from './party';
import {
  computeActiveEventBonuses,
  getAccountLevelBonuses,
  getWorldTierDef,
  grantAccountXpOnDraft,
  grantEndgameCurrencyOnDraft,
  syncUnlockedWorldTiersInPlace,
} from './endgame';
import {
  recordAbilityCastStatInPlace,
  recordDamageDealtStatInPlace,
  recordDamageTakenStatInPlace,
  recordDeathStatInPlace,
  recordDungeonClearStatInPlace,
  recordInfiniteFloorClearStatInPlace,
  recordKillStatInPlace,
} from './stats';
import type {
  AbilityDef,
  AccountState,
  ActiveStatusEffect,
  BossDef,
  CharacterState,
  CombatAutoCastMode,
  CombatLogEntry,
  CombatLogKind,
  CombatRuntimeState,
  CombatStyle,
  ContentId,
  DamageType,
  DeathSeverityTier,
  DuelResult,
  DuelRuleSet,
  DungeonDef,
  DungeonDifficultyId,
  DungeonRoomDef,
  EnemyDef,
  InfiniteDungeonRunState,
  ItemTierId,
  LootDropEntry,
  LootTableDef,
  PartyMemberCombatState,
  RegionDef,
  ResourceId,
  RngStateTuple,
  SaveState,
  SettingsState,
  SimEvent,
  TickCount,
} from '../types/schema';

export const AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL = 10;
export const AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL = 20;

export function getMaxUnlockedAutoCastMode(
  character: CharacterState,
  ignoreRequirements = false
): CombatAutoCastMode {
  if (ignoreRequirements) return 'full';
  const classLv = character.classLevels[character.classId]?.level ?? 1;
  if (classLv >= AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL) return 'full';
  if (classLv >= AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL) return 'basic';
  return 'manual';
}

export function getEffectiveCombatAutoCastMode(
  state: SaveState,
  character: CharacterState
): CombatAutoCastMode {
  const ignoreReqs = Boolean(state.settings.devCheats?.ignoreRequirements);
  const maxMode = getMaxUnlockedAutoCastMode(character, ignoreReqs);
  // Explicit character choice takes priority; legacy settings.autoCastEnabled only bridges if set to true on an unlocked character
  const requested: CombatAutoCastMode =
    character.combatAutoCastMode ??
    (state.settings.autoCastEnabled === true && maxMode !== 'manual' ? maxMode : 'manual');
  if (requested === 'manual') return 'manual';
  if (requested === 'full') {
    return maxMode;
  }
  // requested === 'basic'
  return maxMode === 'manual' ? 'manual' : 'basic';
}

export function setCombatAutoCastModeOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  mode: CombatAutoCastMode;
}): boolean {
  const { state, character, mode } = params;
  const ignoreReqs = Boolean(state.settings.devCheats?.ignoreRequirements);
  const maxMode = getMaxUnlockedAutoCastMode(character, ignoreReqs);
  if (mode === 'basic' && maxMode === 'manual') return false;
  if (mode === 'full' && maxMode !== 'full') return false;
  character.combatAutoCastMode = mode;
  state.settings.autoCastEnabled = mode !== 'manual';
  return true;
}

export const COMBAT_TRIANGLE = {
  advantageDmgMult: 1.25,
  advantageAccBonusPct: 15,
  disadvantageDmgMult: 0.75,
  disadvantageAccPenaltyPct: -15,
} as const;

export const DEATH_SEVERITY_ORDER: readonly DeathSeverityTier[] = [
  'minor',
  'moderate',
  'severe',
  'critical',
  'catastrophic',
];

const DEATH_SEVERITY_WEIGHTS: readonly { tier: DeathSeverityTier; weight: number }[] = [
  { tier: 'minor', weight: 50 },
  { tier: 'moderate', weight: 28 },
  { tier: 'severe', weight: 14 },
  { tier: 'critical', weight: 6 },
  { tier: 'catastrophic', weight: 2 },
];

const COMBAT_SKILL_IDS = new Set([
  'attack',
  'strength',
  'defense',
  'constitution',
  'melee',
  'ranged',
  'magic_combat',
  'archery',
  'crossbow',
  'throwing',
  'dual_wield',
  'shield',
  'two_handed',
  'unarmed',
  'polearms',
  'blades',
  'blunt',
  'axes',
  'combat_tactics',
  'war_lore',
  'wrestling',
  'siege_weapons',
  'explosives',
  'dueling',
]);

export interface CombatTriangleResult {
  relation: 'advantage' | 'disadvantage' | 'neutral';
  damageMult: number;
  accuracyModPct: number;
}

export function getCombatTriangleModifiers(
  attackerStyle: CombatStyle,
  defenderStyle: CombatStyle
): CombatTriangleResult {
  if (
    (attackerStyle === 'melee' && defenderStyle === 'ranged') ||
    (attackerStyle === 'ranged' && defenderStyle === 'magic') ||
    (attackerStyle === 'magic' && defenderStyle === 'melee')
  ) {
    return {
      relation: 'advantage',
      damageMult: COMBAT_TRIANGLE.advantageDmgMult,
      accuracyModPct: COMBAT_TRIANGLE.advantageAccBonusPct,
    };
  }
  if (
    (defenderStyle === 'melee' && attackerStyle === 'ranged') ||
    (defenderStyle === 'ranged' && attackerStyle === 'magic') ||
    (defenderStyle === 'magic' && attackerStyle === 'melee')
  ) {
    return {
      relation: 'disadvantage',
      damageMult: COMBAT_TRIANGLE.disadvantageDmgMult,
      accuracyModPct: COMBAT_TRIANGLE.disadvantageAccPenaltyPct,
    };
  }
  return {
    relation: 'neutral',
    damageMult: 1,
    accuracyModPct: 0,
  };
}

export interface CombatDerivedStats {
  hp: number;
  maxHp: number;
  combatStyle: CombatStyle;
  attack: number;
  strength: number;
  defense: number;
  magicPower: number;
  accuracy: number;
  evasion: number;
  critChancePct: number;
  critDamageMult: number;
  blockPct: number;
  armor: number;
  resistances: Record<DamageType, number>;
  attackIntervalTicks: number;
  cooldownReductionPct: number;
  lifestealPct: number;
  damageMultPct: number;
  stunned: boolean;
  effectiveAttackPower: number;
  effectiveDefenseRating: number;
}

const ALL_DAMAGE_TYPES: readonly DamageType[] = [
  'physical',
  'fire',
  'ice',
  'lightning',
  'arcane',
  'shadow',
  'holy',
  'poison',
];

export function computeCombatDerivedStats(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry,
  v140Options?: {
    mutators?: readonly AscensionMutatorId[];
    echoes?: CrossClassEchoSummary;
  }
): CombatDerivedStats {
  const constitutionLv = character.skills.constitution?.level ?? 1;
  const attackLv = character.skills.attack?.level ?? 1;
  const strengthLv = character.skills.strength?.level ?? 1;
  const defenseLv = character.skills.defense?.level ?? 1;

  const rcBonus = computeRaceClassStatBonuses(character, registry);
  const classDef = registry.classes.get(character.classId);

  let bonusMaxHp = 0;
  let bonusAttack = 0;
  let bonusStrength = 0;
  let bonusDefense = 0;
  let bonusArmor = 0;
  let bonusMagic = 0;
  let bonusLuck = 0;

  let accuracyBonus = 0;
  let evasionBonus = 0;
  let critBonus = 0;
  let lifestealBonus = 0;
  let cdrBonus = 0;

  const resistances: Record<DamageType, number> = {
    physical: rcBonus.resistances.physical ?? 0,
    fire: rcBonus.resistances.fire ?? 0,
    ice: rcBonus.resistances.ice ?? 0,
    lightning: rcBonus.resistances.lightning ?? 0,
    arcane: rcBonus.resistances.arcane ?? 0,
    shadow: rcBonus.resistances.shadow ?? 0,
    holy: rcBonus.resistances.holy ?? 0,
    poison: rcBonus.resistances.poison ?? 0,
  };

  const feralShiftActive =
    character.combatState?.playerStatuses.some((s) => s.statusId === 'st_feral_shift') ?? false;

  for (let i = 0; i < EQUIP_SLOTS.length; i++) {
    const slot = EQUIP_SLOTS[i];
    // Lycanth Feral Shift disables weapon & shield slots while active, substituting natural claws/bite
    if (feralShiftActive && (slot === 'main_hand' || slot === 'off_hand')) continue;
    const inst = character.equipment[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef) continue;
    const isBroken = Boolean(
      inst.maxDurability && inst.maxDurability > 0 && (inst.durability ?? 0) <= 0
    );
    const durMult = isBroken ? 0.01 : 1;
    const statMult = (registry.itemTiers.get(inst.tier)?.statMult ?? 1) * durMult;
    const bs = itemDef.baseStats;
    bonusAttack += Math.round((bs.attack ?? 0) * statMult);
    bonusStrength += Math.round((bs.strength ?? 0) * statMult);
    bonusDefense += Math.round((bs.defense ?? 0) * statMult);
    bonusArmor += Math.round((bs.armor ?? 0) * statMult);
    bonusMagic += Math.round((bs.magicPower ?? 0) * statMult);
    bonusLuck += Math.round((bs.luck ?? 0) * statMult);
    bonusMaxHp += Math.round((bs.maxHp ?? 0) * statMult);
    accuracyBonus += (bs.accuracy ?? 0) * statMult;
    evasionBonus += (bs.evasion ?? 0) * statMult;
    critBonus += (bs.critChancePct ?? 0) * statMult;
    lifestealBonus += (bs.lifestealPct ?? 0) * statMult;
    cdrBonus += (bs.cooldownReductionPct ?? 0) * statMult;
    for (let d = 0; d < ALL_DAMAGE_TYPES.length; d++) {
      const dmgType = ALL_DAMAGE_TYPES[d];
      const val = bs[`${dmgType}Resist`];
      if (val) {
        resistances[dmgType] += Math.round(val * statMult);
      }
    }
    if (!isBroken && inst.affixes && inst.affixes.length > 0) {
      for (let a = 0; a < inst.affixes.length; a++) {
        const aff = inst.affixes[a];
        if (aff.stat === 'attack') bonusAttack += Math.round(aff.value);
        else if (aff.stat === 'strength') bonusStrength += Math.round(aff.value);
        else if (aff.stat === 'defense') bonusDefense += Math.round(aff.value);
        else if (aff.stat === 'armor') bonusArmor += Math.round(aff.value);
        else if (aff.stat === 'magicPower') bonusMagic += Math.round(aff.value);
        else if (aff.stat === 'luck') bonusLuck += Math.round(aff.value);
        else if (aff.stat === 'maxHp') bonusMaxHp += Math.round(aff.value);
        else if (aff.stat === 'accuracy') accuracyBonus += aff.value;
        else if (aff.stat === 'evasion') evasionBonus += aff.value;
        else if (aff.stat === 'critChancePct') critBonus += aff.value;
        else if (aff.stat === 'lifestealPct') lifestealBonus += aff.value;
        else if (aff.stat === 'cooldownReductionPct') cdrBonus += aff.value;
      }
    }
  }

  if (feralShiftActive) {
    bonusAttack += 10 + Math.round(attackLv * 0.5);
    bonusStrength += 10 + Math.round(strengthLv * 0.5);
  }

  // v1.0.0 Active Consumable Buffs (Potions, Tonics, Flasks, Elixirs, Buff Foods)
  let consumableDamagePct = 0;
  const activeConsumables = character.activeConsumables;
  if (activeConsumables && activeConsumables.length > 0) {
    for (let i = 0; i < activeConsumables.length; i++) {
      const cb = activeConsumables[i];
      if (cb.remainingTicks <= 0) continue;
      for (let m = 0; m < cb.modifiers.length; m++) {
        const mod = cb.modifiers[m];
        if (mod.stat === 'attack') bonusAttack += Math.round(mod.value);
        else if (mod.stat === 'strength') bonusStrength += Math.round(mod.value);
        else if (mod.stat === 'defense') bonusDefense += Math.round(mod.value);
        else if (mod.stat === 'armor') bonusArmor += Math.round(mod.value);
        else if (mod.stat === 'magicPower') bonusMagic += Math.round(mod.value);
        else if (mod.stat === 'luck') bonusLuck += Math.round(mod.value);
        else if (mod.stat === 'maxHp') bonusMaxHp += Math.round(mod.value);
        else if (mod.stat === 'accuracy') accuracyBonus += mod.value;
        else if (mod.stat === 'evasion') evasionBonus += mod.value;
        else if (mod.stat === 'critChancePct') critBonus += mod.value;
        else if (mod.stat === 'lifestealPct') lifestealBonus += mod.value;
        else if (mod.stat === 'cooldownReductionPct') cdrBonus += mod.value;
        else if (mod.stat === 'allDamagePct' || mod.stat === 'damagePct') consumableDamagePct += mod.value;
      }
    }
  }

  const activeSetBonuses = calculateActiveSetBonuses(
    character.equipment,
    registry,
    character.toolBelt
  );
  const setCs = activeSetBonuses.combatStats;

  const mutRuntime =
    v140Options?.mutators && v140Options.mutators.length > 0
      ? getMutatorRuntimeMultipliers(v140Options.mutators)
      : null;
  const echoHpMult = v140Options?.echoes ? 1 + v140Options.echoes.maxHpPct / 100 : 1;
  const rawMaxHp =
    100 + Math.max(0, constitutionLv - 1) * 5 + bonusMaxHp + rcBonus.maxHp + setCs.maxHp;
  const maxHp = Math.max(
    1,
    Math.round(rawMaxHp * echoHpMult * (mutRuntime?.playerMaxHpMult ?? 1))
  );
  const attack = attackLv + bonusAttack + rcBonus.attack + setCs.attack;
  const strength = strengthLv + bonusStrength + rcBonus.strength + setCs.strength;
  const defense = defenseLv + bonusDefense + rcBonus.defense + setCs.defense;
  let armor = bonusArmor + rcBonus.armor + setCs.armor;
  const magicPower = bonusMagic + rcBonus.magicPower + setCs.magicPower;
  const luck = bonusLuck + rcBonus.luck + setCs.luck;

  const weaponInst = feralShiftActive ? null : character.equipment.main_hand;
  const weaponDef = weaponInst ? registry.items.get(weaponInst.itemId) : undefined;
  const weaponBroken =
    !!weaponInst &&
    !!weaponInst.maxDurability &&
    weaponInst.maxDurability > 0 &&
    (weaponInst.durability ?? 0) <= 0;

  let combatStyle: CombatStyle =
    classDef?.category === 'magic' ? 'magic' : classDef?.category === 'ranged' ? 'ranged' : 'melee';
  if (weaponDef?.combatStyle) {
    combatStyle = weaponDef.combatStyle;
  }

  let accuracy = 65 + attack * 1.4 + rcBonus.accuracyPct + accuracyBonus;
  let evasion = 5 + defense * 0.7 + rcBonus.evasionPct + evasionBonus;
  let critChancePct = 5 + luck * 0.25 + rcBonus.critChancePct + critBonus + setCs.critChancePct;
  const critDamageMult = 1.5 + rcBonus.critDamageMult + setCs.critDamageMult;
  let blockPct = rcBonus.blockPct + setCs.blockPct;
  const cooldownReductionPct = rcBonus.cooldownReductionPct + cdrBonus + setCs.cooldownReductionPct;
  const lifestealPct = rcBonus.lifestealPct + lifestealBonus + setCs.lifestealPct;
  let damageMultPct = (weaponBroken ? -99 : 0) + setCs.allDamagePct + consumableDamagePct;
  let attackIntervalTicks = weaponDef?.combatStyle === 'magic' || classDef?.category === 'magic' ? 12 : 18;
  let stunned = false;
  let stunImmune = false;

  const offhandInst = feralShiftActive ? null : character.equipment.off_hand;
  const offhandDef = offhandInst ? registry.items.get(offhandInst.itemId) : undefined;
  const offhandBroken =
    !!offhandInst &&
    !!offhandInst.maxDurability &&
    offhandInst.maxDurability > 0 &&
    (offhandInst.durability ?? 0) <= 0;
  if (offhandDef?.weaponClass === 'shield') {
    blockPct += offhandBroken ? 0.1 : 10;
  }

  // Sylvani Night Vision (+12%) & Vaelborn Darkvision (+10%) in dark/underground/perilous regions or dungeons
  const activeRegion = registry.regions.get(character.combatState?.regionId ?? character.currentRegionId);
  const isDarkRegion =
    !!character.combatState?.dungeonRun ||
    activeRegion?.safetyProfile === 'perilous' ||
    activeRegion?.safetyProfile === 'abyssal' ||
    activeRegion?.tags?.includes('dark') ||
    activeRegion?.tags?.includes('underground');
  if (isDarkRegion) {
    accuracy += getRacialRuleValue(character, 'night_vision', 'darkAccuracyPct', registry);
    accuracy += getRacialRuleValue(character, 'darkvision', 'darkAccuracyPct', registry);
  }

  // Expanded Combat specialization & Support/Science bonuses (0 at Lv 1 -> exact MVP parity)
  const specBonus = computeCombatSpecializationBonuses(
    character,
    weaponBroken ? undefined : weaponDef?.weaponClass,
    combatStyle
  );
  accuracy += specBonus.accuracyPct;
  evasion += specBonus.evasionPct;
  critChancePct += specBonus.critChancePct;
  const effectiveCritDamageMult = critDamageMult + specBonus.critDamageMult;
  blockPct += specBonus.blockPct;
  armor += specBonus.armorBonus;
  damageMultPct += specBonus.damageMultPct;
  // v1.3.0 Subclass signature passive bonus
  const subPassive = getSubclassSignaturePassive(character.subclassId);
  if (subPassive) {
    critChancePct += subPassive.critChancePct;
    damageMultPct += subPassive.damageMultPct;
    if (subPassive.armorPct > 0) {
      armor = Math.round(armor * (1 + subPassive.armorPct / 100));
    }
  }
  if (v140Options?.echoes) {
    critChancePct += v140Options.echoes.critPct;
  }

  resistances.poison += specBonus.poisonResistPct;

  // Active status modifiers on player
  const statuses = character.combatState?.playerStatuses ?? [];
  for (let i = 0; i < statuses.length; i++) {
    const active = statuses[i];
    const def = registry.statusEffects.get(active.statusId);
    if (!def) continue;
    for (let j = 0; j < def.modifiers.length; j++) {
      const m = def.modifiers[j];
      if (m.stat === 'stunImmune' && m.value > 0) stunImmune = true;
      else if (m.stat === 'actionStunned' && m.value > 0) stunned = true;
      else if (m.stat === 'damagePct') damageMultPct += m.value * active.stacks;
      else if (m.stat === 'critChancePct') critChancePct += m.value * active.stacks;
      else if (m.stat === 'accuracyPct') accuracy += m.value * active.stacks;
      else if (m.stat === 'evasionPct') evasion += m.value * active.stacks;
      else if (m.stat === 'armor') armor += m.value * active.stacks;
      else if (m.stat === 'armorPctPenalty') armor = Math.round(armor * Math.max(0, 1 - m.value / 100));
      else if (m.stat === 'blockPct') blockPct += m.value * active.stacks;
      else if (m.stat === 'attackIntervalAddTicks') {
        attackIntervalTicks += Math.round(m.value / 6) * 6;
      }
    }
  }
  if (stunImmune) {
    stunned = false;
  }

  // Enforce integer multiples of 6 >= 6
  attackIntervalTicks = Math.max(6, Math.round(attackIntervalTicks / 6) * 6);

  const effectiveCritChancePct = applySoftCapDiminishingReturns(
    Math.max(0, critChancePct),
    40,
    75,
    0.55
  );
  const effectiveBlockPct = applySoftCapDiminishingReturns(
    Math.max(0, blockPct),
    30,
    55,
    0.5
  );
  const effectiveCdrPct = applySoftCapDiminishingReturns(
    Math.max(0, cooldownReductionPct),
    24,
    40,
    0.5
  );
  const effectiveLifestealPct = applySoftCapDiminishingReturns(
    Math.max(0, lifestealPct),
    10,
    25,
    0.45
  );
  const effectiveDamageMultPct =
    damageMultPct > 80
      ? applySoftCapDiminishingReturns(damageMultPct, 80, 220, 0.5)
      : damageMultPct;

  return {
    hp: Math.min(character.hp, maxHp),
    maxHp,
    combatStyle,
    attack,
    strength,
    defense,
    magicPower,
    accuracy: Math.max(10, Math.round(accuracy)),
    evasion: Math.max(0, Math.round(evasion)),
    critChancePct: Math.max(0, Math.min(75, effectiveCritChancePct)),
    critDamageMult: effectiveCritDamageMult,
    blockPct: Math.max(0, Math.min(55, effectiveBlockPct)),
    armor: Math.max(0, armor),
    resistances,
    attackIntervalTicks,
    cooldownReductionPct: Math.max(0, Math.min(40, effectiveCdrPct)),
    lifestealPct: Math.max(0, Math.min(25, effectiveLifestealPct)),
    damageMultPct: effectiveDamageMultPct,
    stunned,
    effectiveAttackPower: Math.round(attack * 1.1 + strength * 1.25 + magicPower * 0.6),
    effectiveDefenseRating: Math.round(defense * 1.15 + armor * 1.0),
  };
}

/**
 * v1.4.1 Deterministic level-delta attenuation so high-level encounters
 * (e.g., Lv 189 hero vs. Lv 500 pinnacle foe) stay meaningfully challenging.
 */
export function computeLevelDeltaAttenuation(
  attackerLevel: number,
  defenderLevel: number
): number {
  const delta = Math.max(1, defenderLevel) - Math.max(1, attackerLevel);
  if (delta <= 0) {
    return Math.min(1.25, Number((1 + Math.min(50, -delta) * 0.005).toFixed(4)));
  }
  const atten = 1 / (1 + delta * 0.006);
  return Math.max(0.28, Number(atten.toFixed(4)));
}

/**
 * v1.4.1 Deterministic World Tier enemy armor/mitigation multiplier.
 */
export function computeWorldTierEnemyMitigationMult(worldTier: number): number {
  const wt = Math.max(1, Math.min(10, Math.floor(worldTier || 1)));
  return Number((1 + (wt - 1) * 0.08).toFixed(4));
}

/**
 * v1.4.1 Guard Rating incoming damage mitigation guardrail.
 * Ensures Guard Rating meaningfully softens hits while preserving a strict 0.32 danger floor.
 */
export function computeGuardRatingMitigation(
  guardRating: number,
  enemyLevel: number,
  worldTier: number
): number {
  const g = Math.max(0, Number.isFinite(guardRating) ? guardRating : 0);
  const wt = Math.max(1, Math.min(10, Math.floor(worldTier || 1)));
  const eLv = Math.max(1, Number.isFinite(enemyLevel) ? enemyLevel : 1);
  const denom = 140 + eLv * 3.5 + (wt - 1) * 28;
  const rawMit = denom / (denom + g * 0.85);
  return Math.max(0.32, Math.min(1, Number(rawMit.toFixed(4))));
}

/**
 * v1.4.1 Leech-per-hit guardrail: prevents high-crit / overlapping-set hits
 * from full-healing a hero on every single swing (capped at 12% Max HP per hit).
 */
export function computeLeechPerHit(
  damageDealt: number,
  lifestealPct: number,
  maxHp: number
): number {
  if (!Number.isFinite(damageDealt) || damageDealt <= 0) return 0;
  if (!Number.isFinite(lifestealPct) || lifestealPct <= 0) return 0;
  const raw = Math.round((damageDealt * lifestealPct) / 100);
  if (raw <= 0) return 0;
  const cap = Math.max(1, Math.round(Math.max(1, maxHp) * 0.12));
  return Math.max(1, Math.min(cap, raw));
}

/**
 * v1.4.1 Deterministic on-kill resource pulse for zero-delay combat loops.
 * Keeps 8-slot class kits cycling cleanly instead of stalling dry on back-to-back kills.
 */
export function applyOnKillResourcePulseInPlace(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry,
  extraPulsePct = 0
): void {
  const classDef = registry.classes.get(character.classId);
  const resIds = classDef?.resources ?? ['stamina', 'resolve'];
  const pulsePct = Math.max(0, Math.min(40, 12 + (Number.isFinite(extraPulsePct) ? extraPulsePct : 0)));
  for (let i = 0; i < resIds.length; i++) {
    const rId = resIds[i];
    const def = registry.resources.get(rId);
    const maxBase = Math.max(1, def?.maxBase ?? 100);
    const rawCur = character.resources[rId] ?? 0;
    const cur = Number.isFinite(rawCur) ? Math.max(0, rawCur) : 0;
    const gain = Math.max(8, Math.round((maxBase * pulsePct) / 100));
    character.resources[rId] = Math.min(maxBase, cur + gain);
  }
}

export const MAX_COMBAT_LOG_ENTRIES = 200;

export function dedupeAndCapCombatLog(
  entries: readonly CombatLogEntry[],
  maxEntries: number = MAX_COMBAT_LOG_ENTRIES
): CombatLogEntry[] {
  if (entries.length === 0) return [];
  const seen = new Set<string>();
  const out: CombatLogEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || !entry.id || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push(entry);
    if (out.length >= maxEntries) break;
  }
  return out;
}

function allocateCombatLogSeq(
  cs: CombatRuntimeState,
  account?: AccountState
): number {
  const base = Math.max(
    account?.nextCombatLogSeq ?? 0,
    cs.nextLogSeq ?? 0,
    cs.summaryLog.length
  );
  const next = base + 1;
  if (account) {
    account.nextCombatLogSeq = next;
  }
  cs.nextLogSeq = next;
  return next;
}

function appendCombatLog(
  cs: CombatRuntimeState,
  characterId: string,
  account: AccountState | undefined,
  tick: number,
  kind: CombatLogKind,
  actor: string,
  summary: string,
  emitDetailed: boolean,
  target?: string,
  amount?: number
): void {
  const isMajor =
    kind === 'kill' || kind === 'death' || kind === 'loot' || kind === 'dungeon' || kind === 'flee';
  if (!emitDetailed && !isMajor) return;

  const seq = allocateCombatLogSeq(cs, account);
  const entry: CombatLogEntry = {
    id: `clog_${characterId}_${tick}_${seq}`,
    tick,
    kind,
    actor,
    target,
    amount,
    summary,
  };
  if (cs.summaryLog.length >= MAX_COMBAT_LOG_ENTRIES) {
    cs.summaryLog.length = MAX_COMBAT_LOG_ENTRIES - 1;
  }
  cs.summaryLog.unshift(entry);
}

function buildEnemyInitialState(enemy: EnemyDef, hpMult = 1): {
  enemyHp: number;
  enemyMaxHp: number;
  enemyAbilityCooldowns: Record<ContentId, TickCount>;
} {
  const cooldowns: Record<ContentId, TickCount> = {};
  for (const ab of enemy.abilities) {
    cooldowns[ab.abilityId] = ab.hiddenCooldownTicks;
  }
  const scaledHp = Math.max(1, Math.round(enemy.maxHp * hpMult));
  return {
    enemyHp: scaledHp,
    enemyMaxHp: scaledHp,
    enemyAbilityCooldowns: cooldowns,
  };
}

function getEffectiveEnemyCombatProfile(
  enemy: EnemyDef,
  cs: CombatRuntimeState,
  charStats: CombatDerivedStats,
  registry: ContentRegistry,
  account?: AccountState
): {
  attackIntervalTicks: number;
  damageMult: number;
  armor: number;
  evasion: number;
  accuracy: number;
  stunned: boolean;
  magicVulnPct: number;
  resistBonus: number;
  unlockedBossAbilities: { abilityId: ContentId; hiddenCooldownTicks: TickCount }[];
} {
  let interval = enemy.attackIntervalTicks;
  let armor = enemy.stats.armor ?? 0;
  let dmgPct = 0;
  let stunned = false;
  let magicVulnPct = 0;
  const unlockedBossAbilities: { abilityId: ContentId; hiddenCooldownTicks: TickCount }[] = [
    ...enemy.abilities,
  ];

  // Boss Phase / Stat-check mechanics
  const boss = enemy as BossDef;
  if (boss.phases && boss.phases.length > 0) {
    for (let i = 0; i <= cs.activeBossPhaseIndex && i < boss.phases.length; i++) {
      const phase = boss.phases[i];
      if (!phase) continue;
      for (const abId of phase.unlockAbilityIds) {
        if (!unlockedBossAbilities.some((a) => a.abilityId === abId)) {
          const abDef = registry.abilities.get(abId);
          unlockedBossAbilities.push({
            abilityId: abId,
            hiddenCooldownTicks: abDef?.cooldownTicks ?? 66,
          });
        }
      }
      for (const mod of phase.arenaModifiers) {
        if (mod.stat === 'damagePct') dmgPct += mod.value;
        if (mod.stat === 'armor') armor += mod.value;
      }
    }
  }
  if (boss.bossStyle === 'stat_check' && boss.statCheckReq) {
    const failsPower =
      boss.statCheckReq.minEffectivePower !== undefined &&
      charStats.effectiveAttackPower < boss.statCheckReq.minEffectivePower;
    const failsDef =
      boss.statCheckReq.minEffectiveDefense !== undefined &&
      charStats.effectiveDefenseRating < boss.statCheckReq.minEffectiveDefense;
    if (failsPower || failsDef) {
      dmgPct += 50;
      armor += 20;
    }
  }

  for (const se of cs.enemyStatuses) {
    const def = registry.statusEffects.get(se.statusId);
    if (!def) continue;
    for (const m of def.modifiers) {
      if (m.stat === 'actionStunned' && m.value > 0) stunned = true;
      else if (m.stat === 'attackIntervalAddTicks') interval += Math.round(m.value / 6) * 6;
      else if (m.stat === 'armor') armor += m.value * se.stacks;
      else if (m.stat === 'magicDamageTakenPct') magicVulnPct += m.value * se.stacks;
    }
  }

  // Inside Dungeon / Raid runs, instance difficulty OVERRIDES World Tier scaling.
  const inDungeonInstance = Boolean(cs.dungeonRun);
  const dungeonDiff = inDungeonInstance
    ? getDungeonDifficultyDef(cs.dungeonRun?.difficulty)
    : null;
  const wtDef = getWorldTierDef(account?.activeWorldTier ?? 1);
  const infDmgMult = cs.infiniteDungeonRun?.enemyDmgMult ?? 1;
  const infArmorBonus = cs.infiniteDungeonRun ? Math.floor((cs.infiniteDungeonRun.floor - 1) * 1.5) : 0;
  const effectiveEnemyDmgScale = dungeonDiff ? dungeonDiff.dmgMult : wtDef.enemyDmgMult;
  const resistBonus = dungeonDiff
    ? Math.max(0, (dungeonDiff.rank - 1) * 4)
    : ((wtDef as { enemyResistBonus?: number }).enemyResistBonus ?? 0);

  return {
    attackIntervalTicks: Math.max(6, Math.round(interval / 6) * 6),
    damageMult: (1 + dmgPct / 100) * effectiveEnemyDmgScale * infDmgMult,
    armor: Math.max(0, armor + infArmorBonus),
    evasion: enemy.stats.evasion ?? 0,
    accuracy: 65 + (enemy.stats.accuracy ?? enemy.level * 2),
    stunned,
    magicVulnPct,
    resistBonus,
    unlockedBossAbilities,
  };
}

function applyStatusEffectInPlace(
  targetList: ActiveStatusEffect[],
  statusId: ContentId,
  source: 'player' | 'enemy',
  registry: ContentRegistry
): number {
  const def = registry.statusEffects.get(statusId);
  if (!def) return 0;

  let shieldGranted = 0;
  if (def.kind === 'shield' || (def.kind === 'buff' && def.tickPower > 0 && def.tickIntervalTicks >= 20)) {
    shieldGranted = def.tickPower;
  }

  const existingIdx = targetList.findIndex((s) => s.statusId === statusId);
  if (existingIdx >= 0) {
    const existing = targetList[existingIdx];
    existing.remainingTicks = def.durationTicks;
    if (def.stackRule === 'stack') {
      existing.stacks = Math.min(def.maxStacks, existing.stacks + 1);
    } else if (def.stackRule === 'highest') {
      existing.stacks = Math.max(existing.stacks, 1);
    }
  } else {
    targetList.push({
      statusId,
      source,
      remainingTicks: def.durationTicks,
      tickProgress: 0,
      stacks: 1,
      appliedMagnitude: def.tickPower,
    });
  }

  return shieldGranted;
}

function rollLootEntryTier(
  tierRange: [ItemTierId, ItemTierId],
  rng: RngStateTuple,
  registry: ContentRegistry,
  tierBoost = 0
): ItemTierId {
  const minRank = getTierRank(tierRange[0], registry);
  const maxRank = getTierRank(tierRange[1], registry);
  const allTiers = registry.itemTiers.all();
  const tiers = allTiers.filter((t) => t.rank >= minRank && t.rank <= maxRank);
  const baseTier =
    tiers.length > 1
      ? tiers[nextIntInPlace(rng, 0, tiers.length - 1)]?.id ?? tierRange[0]
      : tierRange[0];
  if (tierBoost <= 0) return baseTier;
  const boostedRank = getTierRank(baseTier, registry) + tierBoost;
  const boosted = allTiers.find((t) => t.rank === boostedRank);
  return boosted?.id ?? baseTier;
}

export interface RiskRewardDropResult {
  itemId: ContentId;
  tier: ItemTierId;
  band: 1 | 2 | 3 | 4 | 5;
  difficultyScore: number;
  awakened?: boolean;
}

function getItemMaterialTierAndCeiling(
  itemId: ContentId,
  registry: ContentRegistry
): { itemTier: number; explicitCeiling?: ItemTierId } {
  const itemDef = registry.items.get(itemId);
  const matDef = itemDef?.materialId ? registry.materials.get(itemDef.materialId) : undefined;
  const itemTier = Math.max(1, Math.min(12, matDef?.tierIndex ?? itemDef?.tierIndex ?? 1));
  return {
    itemTier,
    explicitCeiling: matDef?.maxItemTierCeiling,
  };
}

/**
 * Pure deterministic risk/reward gear drop resolver.
 * Harder content (higher Region levelBand, deeper Frontier ring, higher World Tier,
 * deeper Infinite Dungeon floor, Elite/Boss enemy tier) maps to strictly higher
 * progression bands (1..5) and higher item tier distributions, strictly clamped
 * through the canonical v1.1.0 WT 1-10 rarity pipeline.
 */
export function resolveRiskRewardGearDrop(params: {
  region?: RegionDef;
  enemy?: EnemyDef;
  worldTier: number;
  infiniteFloor: number;
  rng: RngStateTuple;
  forceTranscendent?: boolean;
  registry?: ContentRegistry;
  encounterSource?: DropEncounterSource;
  inInstancedDungeon?: boolean;
  infiniteIsBossFloor?: boolean;
}): RiskRewardDropResult | null {
  const { region, enemy, worldTier, infiniteFloor, rng, forceTranscendent } = params;
  const registry = params.registry ?? contentRegistry;

  const isBoss =
    enemy?.isInstancedBoss === true ||
    enemy?.tier === 'boss' ||
    enemy?.tier === 'world_boss';
  const isElite = enemy?.isElite === true || enemy?.tier === 'elite';

  // Drop rate scales with encounter danger (guaranteed on boss/world_boss/infinite floor)
  const dropChance =
    isBoss || infiniteFloor > 0 ? 1.0 : isElite ? 0.25 : 0.06;
  if (dropChance < 1 && nextFloatInPlace(rng) >= dropChance) {
    return null;
  }

  const regionMaxLv = region?.levelBand?.[1] ?? enemy?.level ?? 15;
  const ringDepth = region?.frontierMeta?.ringDepth ?? 0;
  const wtBonus = Math.max(0, worldTier - 1) * 35;
  const floorBonus = Math.max(0, infiniteFloor) * 14;
  const ringBonus = ringDepth * 22;
  const roleBonus = isBoss ? 55 : isElite ? 20 : 0;

  const difficultyScore = regionMaxLv + ringBonus + wtBonus + floorBonus + roleBonus;

  let band: 1 | 2 | 3 | 4 | 5 = 1;
  if (difficultyScore >= 360) band = 5;
  else if (difficultyScore >= 240) band = 4;
  else if (difficultyScore >= 140) band = 3;
  else if (difficultyScore >= 60) band = 2;
  else band = 1;

  const pool = SET_DROP_POOLS_BY_BAND[band];
  if (!pool || pool.length === 0) return null;

  const pickedIdx = nextIntInPlace(rng, 0, pool.length - 1);
  const itemId = pool[pickedIdx] ?? pool[0];

  let tier: ItemTierId;
  let awakened = false;
  if (forceTranscendent) {
    tier = 'transcendent';
  } else {
    const r = nextFloatInPlace(rng);
    let rolledTier: ItemTierId;
    if (band === 1) {
      rolledTier = r < 0.5 ? 'common' : r < 0.85 ? 'uncommon' : 'rare';
    } else if (band === 2) {
      rolledTier = r < 0.4 ? 'uncommon' : r < 0.85 ? 'rare' : 'epic';
    } else if (band === 3) {
      rolledTier = r < 0.45 ? 'rare' : r < 0.9 ? 'epic' : 'artifact';
    } else if (band === 4) {
      rolledTier = r < 0.4 ? 'epic' : r < 0.88 ? 'artifact' : 'transcendent';
    } else {
      // Band 5 pinnacle content (deep Frontier, WT8+, high Infinite floors, World Bosses)
      rolledTier = r < 0.2 ? 'epic' : r < 0.7 ? 'artifact' : 'transcendent';
    }

    const source: DropEncounterSource =
      params.encounterSource ??
      resolveDropEncounterSource({
        inInstancedDungeon: Boolean(params.inInstancedDungeon),
        inInfiniteDungeon: infiniteFloor > 0,
        infiniteIsBossFloor: params.infiniteIsBossFloor ?? (infiniteFloor > 0 && infiniteFloor % 5 === 0),
        enemy,
      });
    const effectiveWT = getEffectiveWorldTierForContext({
      activeWorldTier: worldTier,
      source,
      infiniteFloor,
    });
    const { itemTier, explicitCeiling } = getItemMaterialTierAndCeiling(itemId, registry);
    const bossTranscendentGateRoll =
      source === 'instanced_boss' && effectiveWT === 7 && rolledTier === 'transcendent'
        ? nextFloatInPlace(rng)
        : undefined;
    const clamped = clampItemRarityPipeline({
      rolledRarity: rolledTier,
      itemTier,
      effectiveWT,
      source,
      explicitTierMaxRarity: explicitCeiling,
      bossTranscendentGateRoll,
      awakeningRequested: effectiveWT >= 10 && itemTier >= 12 && rolledTier === 'transcendent',
    });
    tier = clamped.finalRarity;
    awakened = clamped.awakeningApplied;
  }

  return { itemId, tier, band, difficultyScore, awakened };
}

function grantLootFromTable(params: {
  state: SaveState;
  table: LootTableDef;
  lootMult: number;
  character: CharacterState;
  account: AccountState;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
  cs: CombatRuntimeState;
  currentTick: number;
  emitDetailed: boolean;
  isInstancedBossClearReward?: boolean;
}): number {
  const {
    state,
    table,
    lootMult,
    character,
    account,
    rng,
    registry,
    events,
    cs,
    currentTick,
    emitDetailed,
    isInstancedBossClearReward,
  } = params;

  const baseGold = nextIntInPlace(rng, table.goldRange[0], table.goldRange[1]);
  // World Tier active-kill raw gold scales conservatively (+5%/WT, max 1.45x at WT10),
  // separate from non-gold endgame currency multipliers (up to 17.5x).
  // Inside Dungeon/Raid instances, instance difficulty overrides World Tier.
  const dungeonDiff = cs.dungeonRun ? getDungeonDifficultyDef(cs.dungeonRun.difficulty) : null;
  const goldScaleMult = dungeonDiff
    ? dungeonDiff.rewardMult
    : computeWorldTierActiveGoldMult(account.activeWorldTier ?? 1);
  const goldDropped = Math.max(1, Math.round(baseGold * lootMult * goldScaleMult));
  character.carriedGold += goldDropped;
  let droppedGearOrTool = false;
  const halflingTierBoost = getRacialRuleValue(character, 'halfling_luck', 'lootTierBoost', registry);
  const wtTierBoost = dungeonDiff
    ? Math.floor((dungeonDiff.rank - 1) / 3)
    : getWorldTierDef(account.activeWorldTier ?? 1).lootTierBoost;
  const infTierBoost = cs.infiniteDungeonRun ? Math.floor(cs.infiniteDungeonRun.floor / 5) : 0;
  const totalTierBoost = halflingTierBoost + wtTierBoost + infTierBoost;

  const enemyDefForDrop = registry.enemies.get(cs.enemyId);
  const encounterSource = resolveDropEncounterSource({
    inInstancedDungeon: Boolean(cs.dungeonRun),
    inInfiniteDungeon: Boolean(cs.infiniteDungeonRun),
    infiniteIsBossFloor: Boolean(cs.infiniteDungeonRun?.isBossFloor),
    enemy: enemyDefForDrop,
    isInstancedBossClearReward: Boolean(isInstancedBossClearReward),
  });
  const effectiveWT = getEffectiveWorldTierForContext({
    activeWorldTier: account.activeWorldTier ?? 1,
    highestUnlockedWT: getAccountHighestUnlockedWT(account),
    source: encounterSource,
    infiniteFloor: cs.infiniteDungeonRun?.floor ?? 0,
  });

  const grantEntry = (entry: LootDropEntry) => {
    const rawQty =
      entry.minQty === entry.maxQty ? entry.minQty : nextIntInPlace(rng, entry.minQty, entry.maxQty);
    const qty = Math.max(1, Math.round(rawQty * Math.max(0.4, lootMult)));
    const rawTier: ItemTierId = state.settings.devCheats?.forceTranscendent
      ? 'transcendent'
      : rollLootEntryTier(entry.tierRange, rng, registry, totalTierBoost);
    const itemDef = registry.items.get(entry.itemId);
    const bossGateRoll =
      encounterSource === 'instanced_boss' && effectiveWT === 7 && rawTier === 'transcendent'
        ? nextFloatInPlace(rng)
        : undefined;
    const dropOutcome = routePartyCombatLootDropOnDraft({
      state,
      leader: character,
      itemId: entry.itemId,
      rolledRarity: rawTier,
      quantity: qty,
      encounterEffectiveWT: effectiveWT,
      encounterSource,
      bossTranscendentGateRoll: bossGateRoll,
      forceTranscendent: Boolean(state.settings.devCheats?.forceTranscendent),
      registry,
      events,
      emitDetailed,
    });
    const routed = dropOutcome.routed;
    const tier = dropOutcome.finalRarity;
    if (
      itemDef &&
      (itemDef.kind === 'equipment' || itemDef.kind === 'tool') &&
      (routed.toCarried > 0 || routed.toBank > 0)
    ) {
      droppedGearOrTool = true;
    }
    if (routed.autoDiscarded === 0) {
      creditPartyQuestProgressOnDraft({
        state,
        character,
        kind: 'gather',
        targetId: entry.itemId,
        amount: qty,
        registry,
        events,
        emitDetailed,
      });
    }
    if (emitDetailed && routed.autoDiscarded === 0) {
      events.push({
        type: 'LOOT_DROPPED',
        characterId: dropOutcome.recipientCharacterId ?? character.id,
        itemId: entry.itemId,
        tier,
        quantity: qty,
      });
    }
    const name = itemDef ? registry.strings.t(itemDef.nameKey) : entry.itemId;
    const suffix =
      routed.autoDiscarded > 0
        ? ' (auto-skipped)'
        : routed.autoSoldGold > 0
          ? ` (auto-sold +${routed.autoSoldGold}g)`
          : routed.toOverflow > 0
            ? ' → Overflow'
            : routed.toBank > 0
              ? ' → Bank'
              : '';
    appendCombatLog(
      cs,
      character.id,
      account,
      currentTick,
      'loot',
      'Loot',
      `+${qty}× ${name} [${tier}]${suffix}`,
      emitDetailed,
      character.name,
      qty
    );
  };

  for (let i = 0; i < table.fixedDrops.length; i++) {
    const fd = table.fixedDrops[i];
    if (fd.weightOrChance >= 1 || nextFloatInPlace(rng) < fd.weightOrChance) {
      grantEntry(fd);
    }
  }

  if (table.rollingDrops.length > 0 && table.rollCount > 0) {
    let totalW = 0;
    for (let i = 0; i < table.rollingDrops.length; i++) {
      totalW += table.rollingDrops[i].weightOrChance;
    }
    if (totalW > 0) {
      for (let r = 0; r < table.rollCount; r++) {
        // Safe region reduces rolling drop chance proportionally if < 1.0
        if (lootMult < 1 && nextFloatInPlace(rng) > Math.max(0.4, lootMult)) {
          continue;
        }
        let roll = nextFloatInPlace(rng) * totalW;
        for (let i = 0; i < table.rollingDrops.length; i++) {
          roll -= table.rollingDrops[i].weightOrChance;
          if (roll <= 0) {
            grantEntry(table.rollingDrops[i]);
            break;
          }
        }
      }
    }
  }

  // Risk/Reward Bonus Equipment Set Drop Scaling (Higher Region/Frontier Ring/WT/Infinite Floor/Boss = Higher Band & Tier!)
  const enemyDef = enemyDefForDrop;
  const regionDef = getRegionById(cs.regionId, state.world, registry);
  const bonusDrop = resolveRiskRewardGearDrop({
    region: regionDef,
    enemy: enemyDef,
    worldTier: account.activeWorldTier ?? 1,
    infiniteFloor: cs.infiniteDungeonRun?.floor ?? 0,
    rng,
    forceTranscendent: Boolean(state.settings.devCheats?.forceTranscendent),
    registry,
    encounterSource,
    inInstancedDungeon: Boolean(cs.dungeonRun),
    infiniteIsBossFloor: Boolean(cs.infiniteDungeonRun?.isBossFloor),
  });
  if (bonusDrop) {
    const bonusOutcome = routePartyCombatLootDropOnDraft({
      state,
      leader: character,
      itemId: bonusDrop.itemId,
      rolledRarity: bonusDrop.tier,
      quantity: 1,
      encounterEffectiveWT: effectiveWT,
      encounterSource,
      forceTranscendent: Boolean(state.settings.devCheats?.forceTranscendent),
      awakenedRequested: bonusDrop.awakened,
      registry,
      events,
      emitDetailed,
    });
    const routed = bonusOutcome.routed;
    if (routed.toCarried > 0 || routed.toBank > 0) {
      droppedGearOrTool = true;
    }
    if (routed.autoDiscarded === 0) {
      creditPartyQuestProgressOnDraft({
        state,
        character,
        kind: 'gather',
        targetId: bonusDrop.itemId,
        amount: 1,
        registry,
        events,
        emitDetailed,
      });
    }
    if (emitDetailed && routed.autoDiscarded === 0) {
      events.push({
        type: 'LOOT_DROPPED',
        characterId: bonusOutcome.recipientCharacterId ?? character.id,
        itemId: bonusDrop.itemId,
        tier: bonusOutcome.finalRarity,
        quantity: 1,
      });
    }
  }

  if (
    droppedGearOrTool &&
    state.settings.autoEquipBestGearEnabled &&
    state.account.unlockedAutomationIds.includes(AUTO_EQUIP_AUTOMATION_ID)
  ) {
    autoEquipBestGearOnDraft({ state, character, registry, events });
  }

  return goldDropped;
}

const WEAPON_CLASS_TO_SKILL_MAP: Record<string, ContentId> = {
  sword: 'blades',
  blades: 'blades',
  blade: 'blades',
  daggers: 'blades',
  dagger: 'blades',
  rapiers: 'blades',
  rapier: 'blades',
  sabres: 'blades',
  axe: 'axes',
  axes: 'axes',
  mace: 'blunt',
  maces: 'blunt',
  hammer: 'blunt',
  hammers: 'blunt',
  blunt: 'blunt',
  flails: 'blunt',
  spear: 'polearms',
  spears: 'polearms',
  polearm: 'polearms',
  polearms: 'polearms',
  lances: 'polearms',
  halberds: 'polearms',
  javelins: 'throwing',
  bow: 'archery',
  bows: 'archery',
  archery: 'archery',
  crossbow: 'crossbow',
  crossbows: 'crossbow',
  throwing: 'throwing',
  hand_cannons: 'explosives',
  bombs: 'explosives',
  wand: 'magic_combat',
  wands: 'magic_combat',
  staff: 'magic_combat',
  staves: 'magic_combat',
  tome: 'magic_combat',
  tomes: 'magic_combat',
  focus: 'magic_combat',
  foci: 'magic_combat',
  totems: 'magic_combat',
  unarmed: 'unarmed',
  fist: 'unarmed',
  claws: 'unarmed',
  instruments: 'music',
};

const CLASS_COMBAT_DISCIPLINE_SKILLS: Record<string, readonly ContentId[]> = {
  warrior: ['combat_tactics', 'war_lore'],
  guardian: ['combat_tactics', 'shield'],
  berserker: ['combat_tactics', 'war_lore'],
  paladin: ['divine_magic', 'combat_tactics'],
  monk: ['unarmed', 'wrestling'],
  duelist: ['dueling', 'combat_tactics'],
  ranger: ['tracking', 'archery'],
  marksman: ['crossbow', 'siege_weapons'],
  lancer: ['polearms', 'combat_tactics'],
  mage: ['elemental_magic', 'magic_combat'],
  warlock: ['shadow_magic', 'magic_combat'],
  necromancer: ['necromancy', 'shadow_magic'],
  cleric: ['divine_magic', 'religion'],
  druid: ['nature_magic', 'animal_handling'],
  shaman: ['elemental_magic', 'nature_magic'],
  spellblade: ['magic_combat', 'dueling'],
  beastmaster: ['animal_handling', 'tracking'],
  bard: ['music', 'dueling'],
  artificer: ['artificing', 'explosives'],
  assassin: ['stealth', 'dueling'],
};

function grantSingleCombatSkillXpInPlace(
  character: CharacterState,
  account: AccountState,
  skillId: ContentId,
  xpPart: number,
  registry: ContentRegistry,
  events: SimEvent[]
): void {
  if (xpPart <= 0) return;
  const skillDef = registry.skills.get(skillId);
  if (!skillDef) return;
  let prog = character.skills[skillId];
  if (!prog) {
    prog = { level: 1, xp: 0 };
    character.skills[skillId] = prog;
  }
  const res = applyXpGainInPlace(prog, xpPart, skillDef.xpCurve);
  if (res.leveledUp) {
    if (skillId === 'constitution') {
      syncCharacterMaxHp(character, registry);
      character.hp = Math.min(character.maxHp, character.hp + (res.newLevel - res.oldLevel) * 5);
    }
    events.push({
      type: 'SKILL_LEVELED_UP',
      characterId: character.id,
      skillId,
      oldLevel: res.oldLevel,
      newLevel: res.newLevel,
    });
    checkMilestonesForSkill(skillId, res.newLevel, account, registry, events);
  }
}

function awardCombatDisciplineXpInPlace(
  character: CharacterState,
  account: AccountState,
  totalSkillXp: number,
  registry: ContentRegistry,
  events: SimEvent[]
): void {
  const classDef = registry.classes.get(character.classId);
  const weaponInst = character.equipment.main_hand;
  const weaponDef = weaponInst ? registry.items.get(weaponInst.itemId) : undefined;
  const offhandInst = character.equipment.off_hand;
  const offhandDef = offhandInst ? registry.items.get(offhandInst.itemId) : undefined;

  const style: CombatStyle =
    weaponDef?.combatStyle ??
    (classDef?.category === 'magic' ? 'magic' : classDef?.category === 'ranged' ? 'ranged' : 'melee');

  // 1. Primary style skill (melee / ranged / magic_combat)
  const styleSkillId: ContentId =
    style === 'magic' ? 'magic_combat' : style === 'ranged' ? 'ranged' : 'melee';
  const primaryBonusXp = Math.max(1, Math.round(totalSkillXp * 0.25));
  grantSingleCombatSkillXpInPlace(character, account, styleSkillId, primaryBonusXp, registry, events);

  // 2. Equipped weapon archetype skill (or unarmed + wrestling when barehanded)
  const wClass = weaponDef?.weaponClass?.toLowerCase();
  const weaponSkillId: ContentId = wClass
    ? WEAPON_CLASS_TO_SKILL_MAP[wClass] ?? (style === 'magic' ? 'magic_combat' : 'blades')
    : 'unarmed';
  if (weaponSkillId !== styleSkillId) {
    grantSingleCombatSkillXpInPlace(character, account, weaponSkillId, primaryBonusXp, registry, events);
  }
  if (!weaponDef) {
    grantSingleCombatSkillXpInPlace(
      character,
      account,
      'wrestling',
      Math.max(1, Math.round(totalSkillXp * 0.12)),
      registry,
      events
    );
  }

  // 3. Stance/offhand skill (two_handed / shield / dual_wield)
  const stanceXp = Math.max(1, Math.round(totalSkillXp * 0.18));
  if (weaponDef?.isTwoHanded) {
    grantSingleCombatSkillXpInPlace(character, account, 'two_handed', stanceXp, registry, events);
  } else if (offhandDef?.weaponClass === 'shield' || offhandDef?.tags?.includes('shield')) {
    grantSingleCombatSkillXpInPlace(character, account, 'shield', stanceXp, registry, events);
  } else if (weaponDef && offhandDef && offhandDef.weaponClass && offhandDef.weaponClass !== 'focus' && offhandDef.weaponClass !== 'tome') {
    grantSingleCombatSkillXpInPlace(character, account, 'dual_wield', stanceXp, registry, events);
  }

  // 4. Class signature combat discipline skills (avoid double-awarding same skill already granted above)
  const classSkills = CLASS_COMBAT_DISCIPLINE_SKILLS[character.classId];
  if (classSkills) {
    const classSkillXp = Math.max(1, Math.round(totalSkillXp * 0.14));
    for (let i = 0; i < classSkills.length; i++) {
      const sk = classSkills[i];
      if (sk === styleSkillId || sk === weaponSkillId) continue;
      grantSingleCombatSkillXpInPlace(character, account, sk, classSkillXp, registry, events);
    }
  }
}

function awardCombatKillXp(params: {
  character: CharacterState;
  account: AccountState;
  enemy: EnemyDef;
  xpMult: number;
  registry: ContentRegistry;
  events: SimEvent[];
}): { xpAwarded: number; classXpAwarded: number } {
  const { character, account, enemy, xpMult, registry, events } = params;
  const legacyMult = computeLegacyUpgradeXpMult(account.legacyUpgrades);
  const rebirthMult = computeRebirthPrestigeXpMult(getEffectiveRebirthPrestigeCount(account));
  const totalSkillXp = Math.max(
    1,
    computeTotalXpWithMultipliers(enemy.xpReward * xpMult, legacyMult, rebirthMult)
  );
  const classXpBonusPct = getRacialRuleValue(character, 'crown_ambition', 'classXpPct', registry);
  const totalClassXp = Math.max(
    1,
    computeTotalXpWithMultipliers(
      enemy.classXpReward * xpMult * (1 + classXpBonusPct / 100),
      legacyMult,
      rebirthMult
    )
  );

  const classDef = registry.classes.get(character.classId);
  const weights: readonly [ContentId, number][] =
    classDef?.category === 'magic'
      ? [
          ['attack', 0.4],
          ['defense', 0.25],
          ['constitution', 0.25],
          ['strength', 0.1],
        ]
      : [
          ['attack', 0.35],
          ['strength', 0.3],
          ['defense', 0.2],
          ['constitution', 0.15],
        ];

  for (let i = 0; i < weights.length; i++) {
    const [skillId, share] = weights[i];
    const xpPart = Math.max(1, Math.round(totalSkillXp * share));
    grantSingleCombatSkillXpInPlace(character, account, skillId, xpPart, registry, events);
  }

  // Also grant weapon, combat style, offhand/stance, and class discipline combat skill XP
  awardCombatDisciplineXpInPlace(character, account, totalSkillXp, registry, events);

  // Class XP
  if (classDef) {
    let cProg = character.classLevels[character.classId];
    if (!cProg) {
      cProg = { level: 1, xp: 0 };
      character.classLevels[character.classId] = cProg;
    }
    const prevClassLv = cProg.level;
    applyXpGainInPlace(cProg, totalClassXp, classDef.xpCurve);
    // Auto-unlock default first subclass at Lv 20 if none picked
    if (!character.subclassId && cProg.level >= (classDef.subclasses[0]?.unlockClassLevel ?? 20)) {
      character.subclassId = classDef.subclasses[0]?.id;
    }
    if (cProg.level > prevClassLv) {
      progressRebirthTalentBlueprintOnLevelUpInPlace({ character, registry, events });
    }
  }

  return { xpAwarded: totalSkillXp, classXpAwarded: totalClassXp };
}

export function resolveDeathSeverity(
  rolledTier: DeathSeverityTier,
  isOffline: boolean,
  deathSeverityStep = 0
): DeathSeverityTier {
  const baseIdx = DEATH_SEVERITY_ORDER.indexOf(rolledTier);
  const escalatedIdx = Math.min(
    DEATH_SEVERITY_ORDER.length - 1,
    Math.max(0, baseIdx + Math.max(0, deathSeverityStep))
  );
  if (!isOffline) {
    return DEATH_SEVERITY_ORDER[escalatedIdx] ?? rolledTier;
  }
  // Offline policy: block 'catastrophic' and shift resolved severity down 1 step, floored at 'minor'
  const shiftedIdx = Math.max(0, escalatedIdx - 1);
  const resolved = DEATH_SEVERITY_ORDER[shiftedIdx] ?? 'minor';
  return resolved === 'catastrophic' ? 'critical' : resolved;
}

export function applyCombatDeathPenalty(params: {
  character: CharacterState;
  account?: AccountState;
  region: RegionDef;
  rng: RngStateTuple;
  isOffline: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
}): {
  severityTier: DeathSeverityTier | 'none';
  levelsLost: { skillId: ContentId; lost: number }[];
  goldLost: number;
  itemsLostCount: number;
  brokenSlots: string[];
} {
  const { character, account, region, rng, isOffline, registry, events, currentTick } = params;

  if (region.safetyProfile === 'safe') {
    events.push({
      type: 'PLAYER_DIED',
      characterId: character.id,
      regionId: region.id,
      isOffline,
      safetyProfile: region.safetyProfile,
      severityTier: 'none',
      levelsLost: [],
      goldLost: 0,
      itemsLostCount: 0,
      brokenSlots: [],
    });
    return {
      severityTier: 'none',
      levelsLost: [],
      goldLost: 0,
      itemsLostCount: 0,
      brokenSlots: [],
    };
  }

  // Roll raw severity tier from skewed weights
  let totalW = 0;
  for (const w of DEATH_SEVERITY_WEIGHTS) totalW += w.weight;
  let roll = nextFloatInPlace(rng) * totalW;
  let rolledTier: DeathSeverityTier = 'minor';
  for (const w of DEATH_SEVERITY_WEIGHTS) {
    roll -= w.weight;
    if (roll <= 0) {
      rolledTier = w.tier;
      break;
    }
  }
  const wtStep = getWorldTierDef(account?.activeWorldTier ?? 1).deathSeverityStep;
  const severityTier = resolveDeathSeverity(rolledTier, isOffline, wtStep);

  const tierParams: Record<
    DeathSeverityTier,
    {
      levelRange: [number, number];
      goldLossPct: number;
      maxItemStacks: number;
      durabilityLossPct: number;
    }
  > = {
    minor: { levelRange: [1, 3], goldLossPct: 0.03, maxItemStacks: 1, durabilityLossPct: 0.15 },
    moderate: { levelRange: [3, 10], goldLossPct: 0.05, maxItemStacks: 1, durabilityLossPct: 0.3 },
    severe: { levelRange: [10, 25], goldLossPct: 0.07, maxItemStacks: 2, durabilityLossPct: 0.5 },
    critical: { levelRange: [25, 50], goldLossPct: 0.09, maxItemStacks: 3, durabilityLossPct: 0.7 },
    catastrophic: {
      levelRange: [50, 100],
      goldLossPct: 0.1,
      maxItemStacks: 4,
      durabilityLossPct: 0.9,
    },
  };
  const cfg = tierParams[severityTier];
  const deathMitigation = computeDeathMitigationFactor(character);
  const effectiveDurabilityLossPct = cfg.durabilityLossPct * (1 - deathMitigation);
  const effectiveGoldLossPct = cfg.goldLossPct * (1 - deathMitigation);

  // 1. Gear durability damage (0-durability stays equipped at -99% penalty until repaired; never destroyed)
  const brokenSlots: string[] = [];
  for (const slot of EQUIP_SLOTS) {
    const inst = character.equipment[slot];
    if (!inst || !inst.maxDurability || inst.maxDurability <= 0) continue;
    const dmg = Math.max(1, Math.round(inst.maxDurability * effectiveDurabilityLossPct));
    const nextDur = Math.max(0, (inst.durability ?? inst.maxDurability) - dmg);
    inst.durability = nextDur;
    if (nextDur <= 0) {
      brokenSlots.push(slot);
    }
  }

  // 2. Tiered Level Loss (Combat skills weighted 3x, floored at Lv 1; Sylvani Long-Lived -15%)
  const rawLevelBudget = nextIntInPlace(rng, cfg.levelRange[0], cfg.levelRange[1]);
  const longLivedReductionPct = getRacialRuleValue(
    character,
    'long_lived',
    'deathXpLossReductionPct',
    registry
  );
  const levelBudget =
    longLivedReductionPct > 0
      ? Math.max(1, Math.floor(rawLevelBudget * (1 - longLivedReductionPct / 100)))
      : rawLevelBudget;
  const levelsLostMap: Record<ContentId, number> = {};
  for (let i = 0; i < levelBudget; i++) {
    const candidates: { skillId: ContentId; weight: number }[] = [];
    let candW = 0;
    for (const [skillId, prog] of Object.entries(character.skills)) {
      if (prog.level > 1) {
        const w = COMBAT_SKILL_IDS.has(skillId) ? 3 : 1;
        candidates.push({ skillId, weight: w });
        candW += w;
      }
    }
    if (candidates.length === 0 || candW === 0) break;
    let pick = nextFloatInPlace(rng) * candW;
    let chosenId = candidates[0].skillId;
    for (const c of candidates) {
      pick -= c.weight;
      if (pick <= 0) {
        chosenId = c.skillId;
        break;
      }
    }
    const prog = character.skills[chosenId];
    if (prog && prog.level > 1) {
      prog.level -= 1;
      const skillDef = registry.skills.get(chosenId);
      const maxForPrev = skillDef ? xpForLevel(prog.level, skillDef.xpCurve) - 1 : 0;
      prog.xp = Math.min(prog.xp, Math.max(0, maxForPrev));
      levelsLostMap[chosenId] = (levelsLostMap[chosenId] ?? 0) + 1;
    }
  }
  const levelsLost = Object.entries(levelsLostMap).map(([skillId, lost]) => ({ skillId, lost }));

  // 3. Up to 10% Carried Gold & Inventory Loss (Shared Bank untouched!)
  const goldLost =
    character.carriedGold > 0
      ? Math.max(1, Math.floor(character.carriedGold * effectiveGoldLossPct))
      : 0;
  character.carriedGold = Math.max(0, character.carriedGold - goldLost);

  let itemsLostCount = 0;
  for (let k = 0; k < cfg.maxItemStacks && character.inventory.length > 0; k++) {
    const idx = nextIntInPlace(rng, 0, character.inventory.length - 1);
    const stack = character.inventory[idx];
    if (!stack) continue;
    const lostQty = Math.max(1, Math.ceil(stack.quantity * cfg.goldLossPct));
    stack.quantity -= lostQty;
    itemsLostCount += lostQty;
    if (stack.quantity <= 0) {
      character.inventory.splice(idx, 1);
    }
  }

  syncCharacterMaxHp(character, registry);

  events.push({
    type: 'PLAYER_DIED',
    characterId: character.id,
    regionId: region.id,
    isOffline,
    safetyProfile: region.safetyProfile,
    severityTier,
    levelsLost,
    goldLost,
    itemsLostCount,
    brokenSlots,
  });

  if (character.combatState) {
    appendCombatLog(
      character.combatState,
      character.id,
      account,
      currentTick,
      'death',
      character.name,
      `Fell in ${registry.strings.t(region.nameKey)} [${severityTier.toUpperCase()}]: -${goldLost}g, ${brokenSlots.length} broken gear, ${levelsLost.reduce((s, l) => s + l.lost, 0)} lvl lost`,
      true,
      undefined,
      goldLost
    );
  }

  return {
    severityTier,
    levelsLost,
    goldLost,
    itemsLostCount,
    brokenSlots,
  };
}

function enterDungeonRoom(params: {
  dungeon: DungeonDef;
  room: DungeonRoomDef;
  cs: CombatRuntimeState;
  character: CharacterState;
  account: AccountState;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
  emitDetailed: boolean;
}): void {
  const { dungeon, room, cs, character, account, registry, events, currentTick, emitDetailed } =
    params;
  const run = cs.dungeonRun!;
  run.currentRoomId = room.id;
  if (!run.visitedRoomIds.includes(room.id)) {
    run.visitedRoomIds.push(room.id);
  }
  run.awaitingBranchChoice = false;

  events.push({
    type: 'DUNGEON_ROOM_ENTERED',
    dungeonId: dungeon.id,
    roomId: room.id,
    kind: room.kind,
  });
  appendCombatLog(
    cs,
    character.id,
    account,
    currentTick,
    'dungeon',
    'Dungeon',
    `Entered ${registry.strings.t(room.nameKey)} (${room.kind})`,
    true
  );

  // Rest room heals 35% Max HP & restores resources, then checks outgoing edges
  if (room.kind === 'rest') {
    syncCharacterMaxHp(character, registry);
    const heal = Math.max(10, Math.round(character.maxHp * 0.35));
    character.hp = Math.min(character.maxHp, character.hp + heal);
    for (const rId of Object.keys(character.resources) as ResourceId[]) {
      const maxBase = registry.resources.get(rId)?.maxBase ?? 100;
      character.resources[rId] = Math.min(maxBase, (character.resources[rId] ?? 0) + 35);
    }
    if (!run.clearedRoomIds.includes(room.id)) {
      run.clearedRoomIds.push(room.id);
    }
    appendCombatLog(
      cs,
      character.id,
      account,
      currentTick,
      'heal',
      'Brazier Shrine',
      `Restored +${heal} HP & class resources`,
      true,
      character.name,
      heal
    );
    const outgoing = dungeon.edges.filter((e) => e.fromRoomId === room.id);
    if (outgoing.length === 1) {
      const nextRoom = dungeon.rooms[outgoing[0].toRoomId];
      if (nextRoom) {
        enterDungeonRoom({
          dungeon,
          room: nextRoom,
          cs,
          character,
          account,
          registry,
          events,
          currentTick,
          emitDetailed,
        });
        return;
      }
    } else if (outgoing.length > 1) {
      run.awaitingBranchChoice = true;
      return;
    }
  }

  const queue = [...(room.enemyIds ?? [])];
  run.enemyQueue = queue;
  if (queue.length > 0) {
    const firstEnemy = registry.enemies.get(queue[0]);
    if (firstEnemy) {
      const diffDef = getDungeonDifficultyDef(run.difficulty);
      const init = buildEnemyInitialState(firstEnemy, diffDef.hpMult);
      cs.enemyId = firstEnemy.id;
      cs.enemyHp = init.enemyHp;
      cs.enemyMaxHp = init.enemyMaxHp;
      cs.enemyShield = 0;
      cs.enemyAttackProgressTicks = 0;
      cs.enemyAbilityCooldowns = init.enemyAbilityCooldowns;
      cs.enemyStatuses = [];
      cs.activeBossPhaseIndex = -1;
      character.activeTask = {
        kind: 'dungeon',
        targetId: dungeon.id,
        label: `${registry.strings.t(dungeon.nameKey)} · ${registry.strings.t(firstEnemy.nameKey)}`,
        progressTicks: 0,
        durationTicks: computeCombatDerivedStats(character, registry).attackIntervalTicks,
        cyclesCompleted: character.activeTask.cyclesCompleted,
      };
      events.push({
        type: 'COMBAT_STARTED',
        characterId: character.id,
        regionId: dungeon.regionId,
        enemyId: firstEnemy.id,
        dungeonId: dungeon.id,
      });
    }
  }
}

export function startCombatOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  regionId: ContentId;
  enemyId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, regionId, enemyId, registry, events } = params;
  const region = getRegionById(regionId, state.world, registry);
  const enemy = registry.enemies.get(enemyId);
  if (!region || !enemy) return false;
  const resolvedPool = region.frontierMeta
    ? resolveFrontierCombatPool(region, registry).enemyIds
    : region.enemyIds;
  if (!resolvedPool.includes(enemyId)) return false;

  // Release any previously recruited party members before starting a solo encounter
  releasePartyMembersInPlace(state, character, 'fled', events);

  character.currentRegionId = regionId;
  syncCharacterMaxHp(character, registry);
  if (character.hp <= 0) character.hp = character.maxHp;

  const wtDef = getWorldTierDef(state.account.activeWorldTier ?? 1);
  const init = buildEnemyInitialState(enemy, wtDef.enemyHpMult);
  const stats = computeCombatDerivedStats(character, registry);
  const prevLog = dedupeAndCapCombatLog(
    character.combatState?.summaryLog ?? [],
    MAX_COMBAT_LOG_ENTRIES
  );
  const prevKills = character.combatState?.kills ?? 0;
  const prevDeaths = character.combatState?.deaths ?? 0;
  const prevLogSeq = character.combatState?.nextLogSeq ?? state.account.nextCombatLogSeq ?? 0;

  character.combatState = {
    regionId,
    enemyId: enemy.id,
    enemyHp: init.enemyHp,
    enemyMaxHp: init.enemyMaxHp,
    enemyShield: 0,
    enemyAttackProgressTicks: 0,
    enemyAbilityCooldowns: init.enemyAbilityCooldowns,
    enemyStatuses: [],
    activeBossPhaseIndex: -1,
    playerAttackProgressTicks: 0,
    playerShield: 0,
    playerStatuses: [],
    abilityCooldowns: {},
    resourceTickProgress: 0,
    autoAttackEnabled: character.combatState?.autoAttackEnabled ?? true,
    queuedAbilityId: null,
    usedOncePerCombatAbilityIds: [],
    kills: prevKills,
    deaths: prevDeaths,
    nextLogSeq: prevLogSeq,
    summaryLog: prevLog,
  };

  character.activeTask = {
    kind: 'combat',
    targetId: enemy.id,
    label: `${registry.strings.t(enemy.nameKey)} (${registry.strings.t(region.nameKey)})`,
    progressTicks: 0,
    durationTicks: stats.attackIntervalTicks,
    cyclesCompleted: 0,
  };

  appendCombatLog(
    character.combatState,
    character.id,
    state.account,
    state.totalTicks,
    'dungeon',
    character.name,
    `Engaged ${registry.strings.t(enemy.nameKey)} in ${registry.strings.t(region.nameKey)}`,
    true
  );

  events.push({
    type: 'COMBAT_STARTED',
    characterId: character.id,
    regionId,
    enemyId,
  });
  return true;
}

export function startDungeonOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  dungeonId: ContentId;
  difficulty?: DungeonDifficultyId;
  partyMemberIds?: string[];
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, dungeonId, difficulty, partyMemberIds, registry, events } = params;
  const dungeon = registry.dungeons.get(dungeonId);
  if (!dungeon) return false;
  const entryRoom = dungeon.rooms[dungeon.entryRoomId];
  if (!entryRoom) return false;

  const ignoreReqs = Boolean(state.settings.devCheats?.ignoreRequirements);
  const effectivePartyIds = (partyMemberIds ?? []).filter(
    (id) => id !== character.id && Boolean(state.characters[id])
  );

  // Raid Readiness gate (v1.1.0 Part 5):
  // - Hard-blocks 4-8 member Raid rosters when Raid Readiness is ON and Tank or Healer coverage is missing.
  // - Solo/duo/trio (1-3 members) or toggled-OFF enter freely.
  if (dungeon.isRaid && !ignoreReqs) {
    const readiness = evaluateRaidReadinessGate({
      state,
      dungeon,
      leaderId: character.id,
      effectivePartyIds,
      registry,
    });
    if (!readiness.allowed) {
      if (readiness.reason) {
        appendActivityFeedEntry(state.account, `[Raid Readiness] ${readiness.reason}`);
      }
      return false;
    }
  }

  // Enforce Raid lockout window when applicable
  if (dungeon.isRaid && dungeon.lockoutTicks && dungeon.lockoutTicks > 0 && !ignoreReqs) {
    const lastClearTick = state.account.dungeonLockouts?.[dungeon.id];
    if (lastClearTick !== undefined && state.totalTicks - lastClearTick < dungeon.lockoutTicks) {
      return false;
    }
  }

  releasePartyMembersInPlace(state, character, 'fled', events);

  character.currentRegionId = dungeon.regionId;
  syncCharacterMaxHp(character, registry);
  if (character.hp <= 0) character.hp = character.maxHp;

  const prevLog = dedupeAndCapCombatLog(
    character.combatState?.summaryLog ?? [],
    MAX_COMBAT_LOG_ENTRIES
  );
  const prevKills = character.combatState?.kills ?? 0;
  const prevDeaths = character.combatState?.deaths ?? 0;
  const prevLogSeq = character.combatState?.nextLogSeq ?? state.account.nextCombatLogSeq ?? 0;

  const cs: CombatRuntimeState = {
    regionId: dungeon.regionId,
    enemyId: entryRoom.enemyIds?.[0] ?? '',
    enemyHp: 1,
    enemyMaxHp: 1,
    enemyShield: 0,
    enemyAttackProgressTicks: 0,
    enemyAbilityCooldowns: {},
    enemyStatuses: [],
    activeBossPhaseIndex: -1,
    playerAttackProgressTicks: 0,
    playerShield: 0,
    playerStatuses: [],
    abilityCooldowns: {},
    resourceTickProgress: 0,
    autoAttackEnabled: character.combatState?.autoAttackEnabled ?? true,
    queuedAbilityId: null,
    kills: prevKills,
    deaths: prevDeaths,
    dungeonRun: {
      dungeonId: dungeon.id,
      difficulty: difficulty ?? 'novice',
      currentRoomId: dungeon.entryRoomId,
      visitedRoomIds: [],
      clearedRoomIds: [],
      enemyQueue: [],
      checkpointRoomIds: [],
      bankedLootCount: 0,
      startedAtTick: state.totalTicks,
      awaitingBranchChoice: false,
      completed: false,
    },
    nextLogSeq: prevLogSeq,
    summaryLog: prevLog,
  };

  character.combatState = cs;
  if (effectivePartyIds.length > 0) {
    attachPartyMembersInPlace(state, character, effectivePartyIds, false, registry, events);
  }
  enterDungeonRoom({
    dungeon,
    room: entryRoom,
    cs,
    character,
    account: state.account,
    registry,
    events,
    currentTick: state.totalTicks,
    emitDetailed: true,
  });
  return true;
}

export function startDungeonV100OnDraft(params: {
  state: SaveState;
  character: CharacterState;
  dungeonId: ContentId;
  difficulty?: DungeonDifficultyId;
  partyMemberIds?: string[];
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  return startDungeonOnDraft({
    state: params.state,
    character: params.character,
    dungeonId: params.dungeonId,
    difficulty: params.difficulty,
    partyMemberIds: params.partyMemberIds,
    registry: params.registry ?? contentRegistry,
    events: params.events,
  });
}

export function chooseDungeonRoomOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  roomId: ContentId;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, roomId, registry, events } = params;
  const cs = character.combatState;
  const run = cs?.dungeonRun;
  if (!cs || !run || !run.awaitingBranchChoice) return false;

  const dungeon = registry.dungeons.get(run.dungeonId);
  if (!dungeon) return false;
  const validEdge = dungeon.edges.find(
    (e) => e.fromRoomId === run.currentRoomId && e.toRoomId === roomId
  );
  if (!validEdge) return false;

  const nextRoom = dungeon.rooms[roomId];
  if (!nextRoom) return false;

  enterDungeonRoom({
    dungeon,
    room: nextRoom,
    cs,
    character,
    account: state.account,
    registry,
    events,
    currentTick: state.totalTicks,
    emitDetailed: true,
  });
  return true;
}

export function fleeCombatOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  events: SimEvent[];
}): boolean {
  const { state, character, events } = params;
  if (character.activeTask.kind !== 'combat' && character.activeTask.kind !== 'dungeon') {
    return false;
  }
  const enemyId = character.combatState?.enemyId;
  if (character.combatState) {
    appendCombatLog(
      character.combatState,
      character.id,
      state.account,
      state.totalTicks,
      'flee',
      character.name,
      'Fled safely from battle.',
      true
    );
    character.combatState.dungeonRun = undefined;
    character.combatState.infiniteDungeonRun = undefined;
    releasePartyMembersInPlace(state, character, 'fled', events);
  }
  character.activeTask = {
    kind: 'idle',
    progressTicks: 0,
    durationTicks: 0,
    cyclesCompleted: 0,
  };
  events.push({
    type: 'COMBAT_ENDED',
    characterId: character.id,
    reason: 'flee',
    enemyId,
  });
  return true;
}

export function setSlottedAbilityOnDraft(params: {
  character: CharacterState;
  slotIndex: number;
  abilityId: ContentId | null;
  registry: ContentRegistry;
  ignoreRequirements?: boolean;
}): boolean {
  const { character, slotIndex, abilityId, registry, ignoreRequirements } = params;
  if (slotIndex < 0 || slotIndex >= MAX_SLOTTED_ABILITIES) return false;
  while (character.slottedAbilityIds.length < MAX_SLOTTED_ABILITIES) {
    character.slottedAbilityIds.push(null);
  }
  if (abilityId === null) {
    character.slottedAbilityIds[slotIndex] = null;
    return true;
  }
  const abDef = registry.abilities.get(abilityId);
  if (!abDef) return false;

  const classDef = registry.classes.get(character.classId);
  const raceDef = registry.races.get(character.raceId);
  const allowed =
    raceDef?.signatureAbilityId === abilityId ||
    classDef?.coreAbilityIds.includes(abilityId) ||
    classDef?.subclasses.some(
      (s) => s.id === character.subclassId && s.abilityIds.includes(abilityId)
    );
  if (!allowed) return false;

  const classLv = character.classLevels[character.classId]?.level ?? 1;
  if (!ignoreRequirements && classLv < abDef.unlockClassLevel) return false;

  // Swap cleanly if this ability is already in another slot so players never get stuck
  const existingIdx = character.slottedAbilityIds.indexOf(abilityId);
  if (existingIdx >= 0 && existingIdx !== slotIndex) {
    const prevInTarget = character.slottedAbilityIds[slotIndex] ?? null;
    character.slottedAbilityIds[existingIdx] = prevInTarget;
  }
  character.slottedAbilityIds[slotIndex] = abilityId;
  return true;
}

export const FLEX_ABILITY_UNLOCK_CLASS_LEVEL = 50;

export function isFlexSlotUnlocked(
  character: CharacterState,
  account: AccountState
): boolean {
  const maxClassLv = Math.max(
    character.classLevels[character.classId]?.level ?? 1,
    ...Object.values(character.classLevels).map((c) => c?.level ?? 1)
  );
  if (maxClassLv >= FLEX_ABILITY_UNLOCK_CLASS_LEVEL) return true;
  if ((account.activeWorldTier ?? 1) >= 2 || (account.highestWorldTierUnlocked ?? 1) >= 2) {
    return true;
  }
  if ((account.accountPrestigeCount ?? 0) >= 1) return true;
  return false;
}

export function setFlexAbilityOnDraft(params: {
  character: CharacterState;
  account: AccountState;
  abilityId: ContentId | null;
  registry: ContentRegistry;
  ignoreRequirements?: boolean;
}): { ok: boolean; reason?: string } {
  const { character, account, abilityId, registry, ignoreRequirements } = params;
  if (abilityId === null) {
    character.flexAbilityId = null;
    return { ok: true };
  }
  if (!ignoreRequirements && !isFlexSlotUnlocked(character, account)) {
    return {
      ok: false,
      reason: `Unlocks at Class Lv ${FLEX_ABILITY_UNLOCK_CLASS_LEVEL}, World Tier 2+, or Prestige 1+.`,
    };
  }
  const abDef = registry.abilities.get(abilityId);
  if (!abDef) return { ok: false, reason: 'Ability not found.' };
  // Disallow race signature abilities in the cross-class Flex slot
  const isRaceSignature = registry.races.all().some((r) => r.signatureAbilityId === abilityId);
  if (isRaceSignature) {
    return { ok: false, reason: 'Racial signature abilities cannot occupy the Flex slot.' };
  }
  if (character.slottedAbilityIds.includes(abilityId)) {
    return { ok: false, reason: 'Already slotted in your core 1–8 ability bar.' };
  }
  character.flexAbilityId = abilityId;
  return { ok: true };
}

const ONCE_PER_COMBAT_ABILITIES = new Set([
  'ab_valeri_adapt',
  'ab_lumen_lucky_dodge',
  'ab_drakoni_breath_weapon',
]);

function executePlayerAbilityInCombat(params: {
  state?: SaveState;
  ability: AbilityDef;
  character: CharacterState;
  account: AccountState;
  cs: CombatRuntimeState;
  enemy: EnemyDef;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
  emitDetailed: boolean;
}): boolean {
  const { state, ability, character, account, cs, enemy, rng, registry, events, currentTick, emitDetailed } =
    params;

  const cheats = state?.settings.devCheats;
  if (!cheats?.noCooldowns && (cs.abilityCooldowns[ability.id] ?? 0) > 0) return false;
  if (
    !cheats?.noCooldowns &&
    ONCE_PER_COMBAT_ABILITIES.has(ability.id) &&
    cs.usedOncePerCombatAbilityIds?.includes(ability.id)
  ) {
    return false;
  }
  const currentDay = state?.world.inWorldDay ?? 1;
  if (!cheats?.noCooldowns && ability.id === 'ab_vaelborn_pact' && character.pactUsedDay === currentDay) {
    return false;
  }
  const stats = computeCombatDerivedStats(character, registry);
  if (stats.stunned) return false;

  if (!cheats?.infiniteResources) {
    for (const cost of ability.resourceCost) {
      if ((character.resources[cost.resourceId] ?? 0) < cost.amount) {
        return false;
      }
    }
    for (const cost of ability.resourceCost) {
      character.resources[cost.resourceId] = Math.max(
        0,
        (character.resources[cost.resourceId] ?? 0) - cost.amount
      );
    }
  }

  if (ONCE_PER_COMBAT_ABILITIES.has(ability.id)) {
    cs.usedOncePerCombatAbilityIds = [
      ...(cs.usedOncePerCombatAbilityIds ?? []),
      ability.id,
    ];
  }
  if (ability.id === 'ab_vaelborn_pact') {
    character.pactUsedDay = currentDay;
    if (!cheats?.godMode) {
      const hpCost = Math.max(1, Math.round(character.hp * 0.15));
      character.hp = Math.max(1, character.hp - hpCost);
    }
  }

  // Check active Subclass Armor Set ability boost if this ability belongs to the character's active subclass
  const activeSetSummary = calculateActiveSetBonuses(
    character.equipment,
    registry,
    character.toolBelt
  );
  let subBoostDmgPct = 0;
  let subBoostCdrPct = 0;
  let subBoostHealPct = 0;
  if (character.subclassId) {
    const classDef = registry.classes.get(character.classId);
    const subDef = classDef?.subclasses.find((s) => s.id === character.subclassId);
    if (subDef && subDef.abilityIds.includes(ability.id)) {
      const boost = activeSetSummary.subclassAbilityBoosts[character.subclassId];
      if (boost) {
        subBoostDmgPct = boost.damageMultPct;
        subBoostCdrPct = boost.cooldownReductionPct;
        subBoostHealPct = boost.healMultPct;
      }
    }
  }

  // Vaelborn Rift Affinity: -20% cooldown on shadow/dark/pact abilities
  const isDarkAbility =
    ability.damageType === 'shadow' ||
    ability.resourceCost.some((c) => c.resourceId === 'pact') ||
    ability.id.includes('blink') ||
    ability.id.includes('rift');
  const riftCdrPct = isDarkAbility
    ? getRacialRuleValue(character, 'rift_affinity', 'darkCooldownReductionPct', registry)
    : 0;
  const cdrScale = Math.max(0.35, 1 - (stats.cooldownReductionPct + riftCdrPct + subBoostCdrPct) / 100);
  cs.abilityCooldowns[ability.id] = cheats?.noCooldowns
    ? 0
    : Math.max(10, Math.round((ability.cooldownTicks * cdrScale) / 10) * 10);

  let dmgDealt = 0;
  let healed = 0;

  if (ability.healCoeff && ability.healCoeff > 0) {
    healed = Math.max(1, Math.round(stats.maxHp * ability.healCoeff * (1 + subBoostHealPct / 100)));
    character.hp = Math.min(stats.maxHp, character.hp + healed);
    recordEncounterHealing(cs.encounterMeter, character.id, character.name, 'dps', healed, ability.id);
  }

  if (ability.damageCoeff > 0 && ability.targeting !== 'self') {
    const eProfile = getEffectiveEnemyCombatProfile(enemy, cs, stats, registry, account);
    const tri = getCombatTriangleModifiers(stats.combatStyle, enemy.combatStyle);
    const rawStat =
      stats.combatStyle === 'magic'
        ? Math.max(stats.magicPower, stats.attack) * 1.45
        : stats.attack * 0.7 + stats.strength * 0.85;
    const isCrit = nextFloatInPlace(rng) * 100 < stats.critChancePct;
    const critMult = isCrit ? stats.critDamageMult : 1;
    // Drakoni Breath Weapon inherits chosen elemental lineage
    const dmgType: DamageType =
      ability.id === 'ab_drakoni_breath_weapon'
        ? character.racialChoice?.drakoniElement ?? 'fire'
        : ability.damageType ?? (stats.combatStyle === 'magic' ? 'arcane' : 'physical');
    const enemyResist = (enemy.resistances[dmgType] ?? 0) + eProfile.resistBonus;
    const magicBonus =
      stats.combatStyle === 'magic' || dmgType !== 'physical'
        ? 1 + eProfile.magicVulnPct / 100
        : 1;
    const wtMitMult = computeWorldTierEnemyMitigationMult(account.activeWorldTier ?? 1);
    const mitigation =
      dmgType === 'physical'
        ? Math.max(0.28, 100 / (100 + eProfile.armor * 2.5 * wtMitMult))
        : Math.max(0.45, 1 / (1 + (wtMitMult - 1) * 0.6));
    const attackerLevel = character.classLevels[character.classId]?.level ?? 1;
    const lvlAtten = computeLevelDeltaAttenuation(attackerLevel, enemy.level);
    const talentPerks = computeTalentCombatResourcePerks(character, registry);
    const primaryCost = ability.resourceCost.reduce((sum, c) => sum + c.amount, 0);
    const isBuilderOrPrimer =
      primaryCost <= 16 || getAbilityRoleTags(ability).includes('Primer');
    const builderBonusMult =
      isBuilderOrPrimer && talentPerks.builderDamageBonusPct > 0
        ? 1 + talentPerks.builderDamageBonusPct / 100
        : 1;
    // Lycanth Pack Bond: +25% summon/pet ability damage
    const summonMult = ability.summonId
      ? 1 + getRacialRuleValue(character, 'pack_bond', 'summonDamagePct', registry) / 100
      : 1;
    // Pelagic Depth Hunter: +15% ranged damage vs aquatic enemies/regions
    const isAquaticTarget =
      enemy.id.includes('aquatic') ||
      enemy.id.includes('reef') ||
      enemy.id.includes('sea') ||
      getRegionById(cs.regionId, state?.world, registry)?.tags?.includes('aquatic') ||
      getRegionById(cs.regionId, state?.world, registry)?.biome?.includes('water');
    const depthHunterMult =
      stats.combatStyle === 'ranged' && isAquaticTarget
        ? 1 + getRacialRuleValue(character, 'depth_hunter', 'rangedAquaticDmgPct', registry) / 100
        : 1;

    const rawDamage =
      (8 + rawStat) *
      ability.damageCoeff *
      (1 + (stats.damageMultPct + subBoostDmgPct) / 100) *
      tri.damageMult *
      critMult *
      magicBonus *
      mitigation *
      lvlAtten *
      builderBonusMult *
      summonMult *
      depthHunterMult *
      Math.max(0.15, 1 - enemyResist / 100);

    dmgDealt = cheats?.oneShot
      ? Math.max(1, cs.enemyHp + cs.enemyShield)
      : Math.max(1, Math.round(rawDamage));
    if (cs.enemyShield > 0) {
      const absorbed = Math.min(cs.enemyShield, dmgDealt);
      cs.enemyShield -= absorbed;
      dmgDealt -= absorbed;
    }
    cs.enemyHp = Math.max(0, cs.enemyHp - dmgDealt);
    if (stats.lifestealPct > 0 && dmgDealt > 0 && character.hp > 0) {
      const abLeech = computeLeechPerHit(dmgDealt, stats.lifestealPct * 0.65, stats.maxHp);
      if (abLeech > 0) character.hp = Math.min(stats.maxHp, character.hp + abLeech);
    }
    recordDamageDealtStatInPlace(character, dmgDealt);
    recordEncounterDamage(cs.encounterMeter, character.id, character.name, 'dps', dmgDealt, ability.id);
  }
  if (!cs.lastAbilityCastTick) cs.lastAbilityCastTick = {};
  cs.lastAbilityCastTick[ability.id] = currentTick;
  // v1.3.0 Primer / Detonator party combo resolution
  {
    const comboRes = processAbilityComboInPlace({
      cs,
      character,
      ability,
      baseDamageDealt: dmgDealt,
      currentTick,
      partySize: 1 + (cs.partyMembers?.length ?? 0),
    });
    if (comboRes.triggered && comboRes.bonusDamage > 0 && cs.enemyHp > 0) {
      cs.enemyHp = Math.max(0, cs.enemyHp - comboRes.bonusDamage);
      recordDamageDealtStatInPlace(character, comboRes.bonusDamage);
      recordEncounterDamage(
        cs.encounterMeter,
        character.id,
        character.name,
        'dps',
        comboRes.bonusDamage,
        ability.id
      );
      dmgDealt += comboRes.bonusDamage;
    }
  }
  recordAbilityCastStatInPlace(character);

  if (ability.appliesStatus) {
    for (const app of ability.appliesStatus) {
      if (app.chance >= 1 || nextFloatInPlace(rng) < app.chance) {
        if (app.target === 'self') {
          const shield = applyStatusEffectInPlace(cs.playerStatuses, app.statusId, 'player', registry);
          if (shield > 0) cs.playerShield += shield;
        } else {
          const shield = applyStatusEffectInPlace(cs.enemyStatuses, app.statusId, 'player', registry);
          if (shield > 0) cs.enemyShield += shield;
        }
      }
    }
  }

  const abName = registry.strings.t(ability.nameKey);
  if (emitDetailed) {
    events.push({
      type: 'ABILITY_USED',
      characterId: character.id,
      actor: 'player',
      abilityId: ability.id,
      damage: dmgDealt || undefined,
      healed: healed || undefined,
    });
  }
  appendCombatLog(
    cs,
    character.id,
    account,
    currentTick,
    'ability',
    character.name,
    `${abName}${dmgDealt > 0 ? ` hits for ${dmgDealt}` : ''}${healed > 0 ? ` heals +${healed}` : ''}`,
    emitDetailed,
    registry.strings.t(enemy.nameKey),
    dmgDealt || healed
  );

  return true;
}

export function triggerAbilityOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  abilityId: ContentId;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, abilityId, rng, registry, events } = params;
  const cs = character.combatState;
  if (!cs || (character.activeTask.kind !== 'combat' && character.activeTask.kind !== 'dungeon')) {
    return false;
  }
  const isSlotted =
    character.slottedAbilityIds.includes(abilityId) ||
    character.flexAbilityId === abilityId;
  if (!isSlotted) return false;

  const ability = registry.abilities.get(abilityId);
  const enemy = registry.enemies.get(cs.enemyId);
  if (!ability || !enemy) return false;

  const fired = executePlayerAbilityInCombat({
    state,
    ability,
    character,
    account: state.account,
    cs,
    enemy,
    rng,
    registry,
    events,
    currentTick: state.totalTicks,
    emitDetailed: true,
  });
  if (!fired) return false;

  if (cs.enemyHp <= 0) {
    handleEnemyDefeatedInCombat({
      state,
      character,
      cs,
      enemy,
      rng,
      registry,
      events,
      currentTick: state.totalTicks,
      emitDetailed: true,
    });
  } else {
    checkBossPhaseTransition(enemy, cs, character.id, state.account, registry, state.totalTicks, true);
  }
  return true;
}

function checkBossPhaseTransition(
  enemy: EnemyDef,
  cs: CombatRuntimeState,
  characterId: string,
  account: AccountState,
  registry: ContentRegistry,
  currentTick: number,
  emitDetailed: boolean
): void {
  const boss = enemy as BossDef;
  if (!boss.phases || boss.phases.length === 0) return;
  const hpPct = (cs.enemyHp / Math.max(1, cs.enemyMaxHp)) * 100;
  for (let i = cs.activeBossPhaseIndex + 1; i < boss.phases.length; i++) {
    const phase = boss.phases[i];
    if (hpPct <= phase.hpThresholdPct) {
      cs.activeBossPhaseIndex = i;
      for (const abId of phase.unlockAbilityIds) {
        if (cs.enemyAbilityCooldowns[abId] === undefined) {
          const def = registry.abilities.get(abId);
          cs.enemyAbilityCooldowns[abId] = Math.min(20, def?.cooldownTicks ?? 20);
        }
      }
      appendCombatLog(
        cs,
        characterId,
        account,
        currentTick,
        'status',
        registry.strings.t(enemy.nameKey),
        `Entered Boss Phase ${i + 2} (${Math.round(hpPct)}% HP)!`,
        true
      );
    } else {
      break;
    }
  }
  void emitDetailed;
}

function handleEnemyDefeatedInCombat(params: {
  state: SaveState;
  character: CharacterState;
  cs: CombatRuntimeState;
  enemy: EnemyDef;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
  emitDetailed: boolean;
}): void {
  const { state, character, cs, enemy, rng, registry, events, currentTick, emitDetailed } = params;
  const region = getRegionById(cs.regionId, state.world, registry);
  const wtDef = getWorldTierDef(state.account.activeWorldTier ?? 1);
  const accBonus = getAccountLevelBonuses(state.account.accountLevel ?? 1);
  const evtBonus = computeActiveEventBonuses(state.account, registry);
  const infRewardMult = cs.infiniteDungeonRun?.rewardMult ?? 1;
  // leg_xp_boost and Rebirth prestige are applied multiplicatively inside awardCombatKillXp.
  const metaXpMult = 1 + (accBonus.xpPct + evtBonus.xpPct) / 100;
  const xpMult = (region?.xpMult ?? 1) * wtDef.xpMult * infRewardMult * metaXpMult;
  const lootMult = (region?.lootMult ?? 1) * infRewardMult;

  cs.kills += 1;
  character.activeTask.cyclesCompleted += 1;

  // Gruum Bloodlust: heal 6% Max HP on kill
  const bloodlustPct = getRacialRuleValue(character, 'bloodlust', 'killHealMaxHpPct', registry);
  if (bloodlustPct > 0 && character.hp > 0 && character.hp < character.maxHp) {
    const heal = Math.max(1, Math.round((character.maxHp * bloodlustPct) / 100));
    character.hp = Math.min(character.maxHp, character.hp + heal);
  }

  // v1.4.1 Zero-Delay On-Kill Resource Pulse (+ talent resource-reserve perks)
  const killTalentPerks = computeTalentCombatResourcePerks(character, registry);
  applyOnKillResourcePulseInPlace(character, registry, killTalentPerks.onKillResourcePulsePct);
  if (cs.partyMembers && cs.partyMembers.length > 0) {
    for (const pm of cs.partyMembers) {
      const mChar = state.characters[pm.characterId];
      if (mChar && mChar.id !== character.id) {
        const mPerks = computeTalentCombatResourcePerks(mChar, registry);
        applyOnKillResourcePulseInPlace(mChar, registry, mPerks.onKillResourcePulsePct);
      }
    }
  }

  const { xpAwarded, classXpAwarded } = awardCombatKillXp({
    character,
    account: state.account,
    enemy,
    xpMult,
    registry,
    events,
  });

  // Account XP from combat defeat
  grantAccountXpOnDraft(state, Math.max(2, Math.round(enemy.level * 1.5 * wtDef.xpMult)), events);

  // Endgame currency drops (Bosses + World Tier 2+ kills)
  if (enemy.tier === 'boss' || enemy.tier === 'world_boss') {
    grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'resonance', baseAmount: 3, registry });
    grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'relic_shards', baseAmount: 2, registry });
  } else if (wtDef.tier >= 2) {
    grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'resonance', baseAmount: 1, registry });
    if (cs.kills % 3 === 0) {
      grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'relic_shards', baseAmount: 1, registry });
    }
  }

  const lt = registry.lootTables.get(enemy.lootTableId);
  const goldDropped = lt
    ? grantLootFromTable({
        state,
        table: lt,
        lootMult,
        character,
        account: state.account,
        rng,
        registry,
        events,
        cs,
        currentTick,
        emitDetailed,
      })
    : 0;

  // Party Combat: grant XP & shared loot to recruited party members and revive downed allies on kill
  if (cs.partyMembers && cs.partyMembers.length > 0) {
    for (const pm of cs.partyMembers) {
      const mChar = state.characters[pm.characterId];
      if (!mChar) continue;
      awardCombatKillXp({
        character: mChar,
        account: state.account,
        enemy,
        xpMult,
        registry,
        events,
      });
      if (lt) {
        grantLootFromTable({
          state,
          table: lt,
          lootMult: Math.max(0.5, lootMult * 0.65),
          character: mChar,
          account: state.account,
          rng,
          registry,
          events,
          cs,
          currentTick,
          emitDetailed: false,
        });
      }
      if (!pm.alive) {
        pm.alive = true;
        pm.hp = Math.max(1, Math.round(pm.maxHp * 0.3));
        mChar.hp = pm.hp;
      }
    }
  }

  const codex =
    state.account.codex ??
    (state.account.codex = {
      discoveredIds: [...state.account.discoveredLoreIds],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    });
  codex.killCounts[enemy.id] = (codex.killCounts[enemy.id] ?? 0) + 1;
  recordKillStatInPlace(
    state,
    character,
    1,
    enemy.tier === 'boss' || enemy.tier === 'world_boss',
    goldDropped
  );

  creditPartyQuestProgressOnDraft({
    state,
    character,
    kind: 'kill',
    targetId: enemy.id,
    amount: 1,
    registry,
    events,
    emitDetailed,
  });

  if (emitDetailed) {
    events.push({
      type: 'ENEMY_KILLED',
      characterId: character.id,
      enemyId: enemy.id,
      regionId: cs.regionId,
      xpAwarded,
      classXpAwarded,
      goldDropped,
    });
  }
  appendCombatLog(
    cs,
    character.id,
    state.account,
    currentTick,
    'kill',
    character.name,
    `Defeated ${registry.strings.t(enemy.nameKey)} (+${xpAwarded} XP, +${goldDropped}g)`,
    emitDetailed,
    registry.strings.t(enemy.nameKey),
    xpAwarded
  );

  // Dungeon progression vs endless region hunting
  if (cs.dungeonRun) {
    const run = cs.dungeonRun;
    const dungeon = registry.dungeons.get(run.dungeonId);
    if (dungeon) {
      run.enemyQueue.shift();
      if (run.enemyQueue.length > 0) {
        const nextEnemy = registry.enemies.get(run.enemyQueue[0]);
        if (nextEnemy) {
          const diffDef = getDungeonDifficultyDef(run.difficulty);
          const init = buildEnemyInitialState(nextEnemy, diffDef.hpMult);
          cs.enemyId = nextEnemy.id;
          cs.enemyHp = init.enemyHp;
          cs.enemyMaxHp = init.enemyMaxHp;
          cs.enemyShield = 0;
          cs.enemyAttackProgressTicks = 0;
          cs.enemyAbilityCooldowns = init.enemyAbilityCooldowns;
          cs.enemyStatuses = [];
          cs.activeBossPhaseIndex = -1;
          cs.usedOncePerCombatAbilityIds = [];
          return;
        }
      }

      // Current room cleared!
      const currentRoom = dungeon.rooms[run.currentRoomId];
      if (currentRoom) {
        if (!run.clearedRoomIds.includes(currentRoom.id)) {
          run.clearedRoomIds.push(currentRoom.id);
        }
        if (currentRoom.lootTableId) {
          const chestTable = registry.lootTables.get(currentRoom.lootTableId);
          if (chestTable) {
            grantLootFromTable({
              state,
              table: chestTable,
              lootMult,
              character,
              account: state.account,
              rng,
              registry,
              events,
              cs,
              currentTick,
              emitDetailed,
            });
          }
        }
      }

      if (run.currentRoomId === dungeon.bossRoomId) {
        // Dungeon Victory!
        recordQuestProgressOnDraft({
          character,
          kind: 'explore',
          targetId: dungeon.id,
          amount: 1,
          registry,
          events,
          emitDetailed: true,
        });
        const clearTable = registry.lootTables.get(dungeon.completionRewardTableId);
        if (clearTable) {
          grantLootFromTable({
            state,
            table: clearTable,
            lootMult,
            character,
            account: state.account,
            rng,
            registry,
            events,
            cs,
            currentTick,
            emitDetailed,
            isInstancedBossClearReward: true,
          });
        }
        run.completed = true;
        if (!state.account.dungeonClears) state.account.dungeonClears = {};
        state.account.dungeonClears[dungeon.id] = (state.account.dungeonClears[dungeon.id] ?? 0) + 1;
        if (dungeon.isRaid) {
          if (!state.account.raidClears) state.account.raidClears = {};
          state.account.raidClears[dungeon.id] = (state.account.raidClears[dungeon.id] ?? 0) + 1;
        }
        if (dungeon.isRaid && dungeon.lockoutTicks && dungeon.lockoutTicks > 0) {
          if (!state.account.dungeonLockouts) state.account.dungeonLockouts = {};
          state.account.dungeonLockouts[dungeon.id] = currentTick;
        }
        recordDungeonClearStatInPlace(state, character);
        // Endgame rewards for clearing Anchor Dungeon
        grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'resonance', baseAmount: 8, registry });
        grantEndgameCurrencyOnDraft({ account: state.account, currencyId: 'relic_shards', baseAmount: 5, registry });
        grantAccountXpOnDraft(state, 100, events);
        syncUnlockedWorldTiersInPlace(state);
        appendCombatLog(
          cs,
          character.id,
          state.account,
          currentTick,
          'dungeon',
          character.name,
          `Cleared ${registry.strings.t(dungeon.nameKey)}!`,
          true
        );
        cs.dungeonRun = undefined;
        releasePartyMembersInPlace(state, character, 'cleared', events);
        character.activeTask = {
          kind: 'idle',
          progressTicks: 0,
          durationTicks: 0,
          cyclesCompleted: 0,
        };
        events.push({
          type: 'COMBAT_ENDED',
          characterId: character.id,
          reason: 'dungeon_complete',
          enemyId: enemy.id,
        });
        return;
      }

      const outgoing = dungeon.edges.filter((e) => e.fromRoomId === run.currentRoomId);
      if (outgoing.length === 1) {
        const nextRoom = dungeon.rooms[outgoing[0].toRoomId];
        if (nextRoom) {
          enterDungeonRoom({
            dungeon,
            room: nextRoom,
            cs,
            character,
            account: state.account,
            registry,
            events,
            currentTick,
            emitDetailed,
          });
          return;
        }
      } else if (outgoing.length > 1) {
        run.awaitingBranchChoice = true;
        appendCombatLog(
          cs,
          character.id,
          state.account,
          currentTick,
          'dungeon',
          'Dungeon',
          'Path forks ahead! Choose your next route.',
          true
        );
        return;
      }
    }
  }

  // Infinite Dungeon progression (endless challenge mode, distinct from Anchor dungeons)
  if (cs.infiniteDungeonRun) {
    const inf = cs.infiniteDungeonRun;
    inf.killsOnFloor += 1;
    if (inf.killsOnFloor >= inf.killsRequired) {
      const clearedFloor = inf.floor;
      recordInfiniteFloorClearStatInPlace(state, character);
      state.account.deepestInfiniteDungeonFloor = Math.max(
        state.account.deepestInfiniteDungeonFloor ?? 0,
        clearedFloor
      );
      const infRewards = computeInfiniteDungeonFloorRewards({
        floor: clearedFloor,
        isBossFloor: inf.isBossFloor,
        partySize: 1 + (cs.partyMembers?.length ?? 0),
      });
      const resEarned = grantEndgameCurrencyOnDraft({
        account: state.account,
        currencyId: 'resonance',
        baseAmount: infRewards.resonanceBase,
        registry,
      });
      const shardsEarned = grantEndgameCurrencyOnDraft({
        account: state.account,
        currencyId: 'relic_shards',
        baseAmount: infRewards.relicShardsBase,
        registry,
      });
      grantAccountXpOnDraft(state, 25 + clearedFloor * 8, events);
      syncUnlockedWorldTiersInPlace(state);
      // v1.3.0 Guaranteed checkpoint room unlock every 25 / 50 floors
      if (clearedFloor % 25 === 0) {
        const cps = new Set(state.account.infiniteCheckpointsUnlocked ?? []);
        cps.add(clearedFloor);
        state.account.infiniteCheckpointsUnlocked = Array.from(cps).sort((a, b) => a - b);
        appendCombatLog(
          cs,
          character.id,
          state.account,
          currentTick,
          'dungeon',
          'Infinite Checkpoint',
          `Checkpoint Room unlocked at Floor ${clearedFloor}!`,
          true
        );
      }
      events.push({
        type: 'INFINITE_FLOOR_CLEARED',
        characterId: character.id,
        floorCleared: clearedFloor,
        deepestFloor: state.account.deepestInfiniteDungeonFloor,
        resonanceEarned: resEarned,
        relicShardsEarned: shardsEarned,
      });
      appendCombatLog(
        cs,
        character.id,
        state.account,
        currentTick,
        'dungeon',
        'Infinite Dungeon',
        `Cleared Floor ${clearedFloor}! (+${resEarned} Resonance, +${shardsEarned} Relic Shards)`,
        true
      );
      // Advance seamlessly to next floor
      const nextFloor = clearedFloor + 1;
      const nextCfg = getInfiniteDungeonFloorConfig(nextFloor, registry, {
        activeWT: state.account.activeWorldTier ?? 1,
        highestUnlockedWT: getAccountHighestUnlockedWT(state.account),
      });
      cs.infiniteDungeonRun = {
        floor: nextFloor,
        killsOnFloor: 0,
        killsRequired: nextCfg.killsRequired,
        isBossFloor: nextCfg.isBossFloor,
        enemyHpMult: nextCfg.enemyHpMult,
        enemyDmgMult: nextCfg.enemyDmgMult,
        rewardMult: nextCfg.rewardMult,
        totalFloorsCleared: (inf.totalFloorsCleared ?? 0) + 1,
      };
      const nextEnemy = registry.enemies.get(nextCfg.enemyId) ?? enemy;
      const nextInit = buildEnemyInitialState(nextEnemy, wtDef.enemyHpMult * nextCfg.enemyHpMult);
      cs.enemyId = nextEnemy.id;
      cs.enemyHp = nextInit.enemyHp;
      cs.enemyMaxHp = nextInit.enemyMaxHp;
      cs.enemyShield = 0;
      cs.enemyAttackProgressTicks = 0;
      cs.enemyAbilityCooldowns = nextInit.enemyAbilityCooldowns;
      cs.enemyStatuses = [];
      cs.activeBossPhaseIndex = -1;
      cs.usedOncePerCombatAbilityIds = [];
      character.activeTask.targetId = nextEnemy.id;
      character.activeTask.label = `Infinite Floor ${nextFloor}${nextCfg.isBossFloor ? ' (Boss)' : ''}: ${registry.strings.t(nextEnemy.nameKey)}`;
      return;
    }

    // Respawn next enemy on the same Infinite Dungeon floor
    const sameInit = buildEnemyInitialState(enemy, wtDef.enemyHpMult * inf.enemyHpMult);
    cs.enemyHp = sameInit.enemyHp;
    cs.enemyMaxHp = sameInit.enemyMaxHp;
    cs.enemyShield = 0;
    cs.enemyAttackProgressTicks = 0;
    cs.enemyAbilityCooldowns = sameInit.enemyAbilityCooldowns;
    cs.enemyStatuses = [];
    cs.activeBossPhaseIndex = -1;
    cs.usedOncePerCombatAbilityIds = [];
    return;
  }

  // Open-world hunting respawn (scaled by active World Tier) with seeded 5.0–10.0s delay
  const init = buildEnemyInitialState(enemy, wtDef.enemyHpMult);
  cs.enemyHp = init.enemyHp;
  cs.enemyMaxHp = init.enemyMaxHp;
  cs.enemyShield = 0;
  cs.enemyAttackProgressTicks = 0;
  cs.playerAttackProgressTicks = 0;
  cs.enemyAbilityCooldowns = init.enemyAbilityCooldowns;
  cs.enemyStatuses = [];
  cs.activeBossPhaseIndex = -1;
  cs.usedOncePerCombatAbilityIds = [];
  // Strictly open-world/zone encounters only (never Dungeons, Infinite Dungeon floors, or Raids)
  const respawnTicks = nextIntInPlace(rng, 50, 100);
  character.activeTask.respawnTicksRemaining = respawnTicks;
  character.activeTask.respawnDurationTicks = respawnTicks;
}

export function getNextCombatEventDelta(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry,
  autoCastMode: CombatAutoCastMode | boolean = 'manual',
  inWorldDay = 1
): number {
  const cs = character.combatState;
  if (!cs) return Infinity;
  if (cs.dungeonRun?.awaitingBranchChoice) return Infinity;

  const enemy = registry.enemies.get(cs.enemyId);
  if (!enemy) return Infinity;

  const respawnRem =
    !cs.dungeonRun && !cs.infiniteDungeonRun
      ? character.activeTask.respawnTicksRemaining ?? 0
      : 0;
  if (respawnRem > 0) {
    let waitDelta = respawnRem;
    for (let i = 0; i < cs.playerStatuses.length; i++) {
      const se = cs.playerStatuses[i];
      const def = registry.statusEffects.get(se.statusId);
      if (se.remainingTicks < waitDelta) waitDelta = se.remainingTicks;
      if (def && def.tickIntervalTicks > 0) {
        const td = Math.max(1, def.tickIntervalTicks - se.tickProgress);
        if (td < waitDelta) waitDelta = td;
      }
    }
    return Math.max(1, waitDelta);
  }

  const stats = computeCombatDerivedStats(character, registry);
  const eProfile = getEffectiveEnemyCombatProfile(enemy, cs, stats, registry);

  let minDelta = Infinity;
  const classDef = registry.classes.get(character.classId);
  const resIds = classDef?.resources ?? ['stamina', 'resolve'];
  for (let i = 0; i < resIds.length; i++) {
    const rId = resIds[i];
    const maxBase = registry.resources.get(rId)?.maxBase ?? 100;
    if ((character.resources[rId] ?? 0) < maxBase) {
      const resDelta = Math.max(1, 10 - cs.resourceTickProgress);
      if (resDelta < minDelta) minDelta = resDelta;
      break;
    }
  }
  if (cs.autoAttackEnabled && !stats.stunned) {
    const pDelta = Math.max(1, stats.attackIntervalTicks - cs.playerAttackProgressTicks);
    if (pDelta < minDelta) minDelta = pDelta;
  }
  if (!eProfile.stunned) {
    const enemyDelta = Math.max(1, eProfile.attackIntervalTicks - cs.enemyAttackProgressTicks);
    if (enemyDelta < minDelta) minDelta = enemyDelta;
  }

  const resolvedMode: CombatAutoCastMode =
    typeof autoCastMode === 'boolean' ? (autoCastMode ? 'full' : 'manual') : autoCastMode;

  // Player Auto-Cast ability readiness & cooldown expiry (ensures exact 1-tick vs batched parity)
  if (resolvedMode !== 'manual' && character.hp > 0 && !stats.stunned && cs.enemyHp > 0) {
    const hpRatio = character.hp / Math.max(1, stats.maxHp);
    for (let i = 0; i < character.slottedAbilityIds.length; i++) {
      const abId = character.slottedAbilityIds[i];
      if (!abId) continue;
      if (
        ONCE_PER_COMBAT_ABILITIES.has(abId) &&
        cs.usedOncePerCombatAbilityIds?.includes(abId)
      ) {
        continue;
      }
      if (abId === 'ab_vaelborn_pact' && character.pactUsedDay === inWorldDay) {
        continue;
      }
      const cd = cs.abilityCooldowns[abId] ?? 0;
      if (cd > 0) {
        if (cd < minDelta) minDelta = cd;
        continue;
      }
      const abDef = registry.abilities.get(abId);
      if (!abDef) continue;
      const canAfford = abDef.resourceCost.every(
        (c) => (character.resources[c.resourceId] ?? 0) >= c.amount
      );
      if (!canAfford) continue;

      if (resolvedMode === 'basic') {
        return 1;
      }

      const hasHeal = (abDef.healCoeff ?? 0) > 0;
      const selfStatus = abDef.appliesStatus?.find((s) => s.target === 'self');
      const selfStatusDef = selfStatus
        ? registry.statusEffects.get(selfStatus.statusId)
        : undefined;
      const isShield = selfStatusDef?.kind === 'shield';
      const selfBuffMissing =
        selfStatus !== undefined &&
        !cs.playerStatuses.some((ps) => ps.statusId === selfStatus.statusId);

      const willCast =
        ((hasHeal || isShield) && hpRatio < 0.55) ||
        (selfBuffMissing && abDef.targeting === 'self' && !hasHeal) ||
        (abDef.damageCoeff > 0 && abDef.targeting !== 'self');
      if (willCast) {
        return 1;
      }
    }
  }

  for (let i = 0; i < cs.playerStatuses.length; i++) {
    const se = cs.playerStatuses[i];
    const def = registry.statusEffects.get(se.statusId);
    if (se.remainingTicks < minDelta) minDelta = se.remainingTicks;
    if (def && def.tickIntervalTicks > 0) {
      const td = Math.max(1, def.tickIntervalTicks - se.tickProgress);
      if (td < minDelta) minDelta = td;
    }
  }
  for (let i = 0; i < cs.enemyStatuses.length; i++) {
    const se = cs.enemyStatuses[i];
    const def = registry.statusEffects.get(se.statusId);
    if (se.remainingTicks < minDelta) minDelta = se.remainingTicks;
    if (def && def.tickIntervalTicks > 0) {
      const td = Math.max(1, def.tickIntervalTicks - se.tickProgress);
      if (td < minDelta) minDelta = td;
    }
  }

  if (!eProfile.stunned) {
    for (const ab of eProfile.unlockedBossAbilities) {
      const cd = cs.enemyAbilityCooldowns[ab.abilityId];
      if (cd !== undefined) {
        if (cd <= 0) return 1;
        if (cd < minDelta) minDelta = cd;
      }
    }
  }

  return Math.max(1, minDelta);
}

function tryAutoEatFood(
  character: CharacterState,
  account: AccountState,
  settings: SettingsState,
  cs: CombatRuntimeState,
  registry: ContentRegistry,
  events: SimEvent[],
  currentTick: number,
  emitDetailed: boolean
): void {
  if ((character.foodCooldownTicks ?? 0) > 0) return;
  const threshold = settings.autoEatThresholdPct ?? 40;
  if (threshold <= 0) return;
  if ((character.hp / Math.max(1, character.maxHp)) * 100 > threshold) return;

  const isIronboundRepair =
    getRacialRuleValue(character, 'repair_self', 'metalRepairConsume', registry) > 0;
  const idx = character.inventory.findIndex((inst) => {
    const def = registry.items.get(inst.itemId);
    if (!def) return false;
    if (isIronboundRepair) {
      const mat = def.materialId ? registry.materials.get(def.materialId) : undefined;
      return (
        (mat?.ladder === 'metal' || mat?.ladder === 'stone') &&
        (def.kind === 'refined' || def.kind === 'raw')
      );
    }
    return def.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
  });
  if (idx < 0) return;

  const inst = character.inventory[idx];
  const def = registry.items.get(inst.itemId)!;
  let heal = def.consumeEffect?.healHp ?? 0;
  if (isIronboundRepair) {
    const mat = def.materialId ? registry.materials.get(def.materialId) : undefined;
    heal = 24 + (mat?.tierIndex ?? 1) * 8;
  } else {
    const foodBonusPct = getRacialRuleValue(
      character,
      'second_breakfast',
      'foodHealBonusPct',
      registry
    );
    if (foodBonusPct > 0) {
      heal = Math.round(heal * (1 + foodBonusPct / 100));
    }
  }
  const cd = Math.max(10, def.consumeEffect?.cooldownTicks ?? 20);

  character.hp = Math.min(character.maxHp, character.hp + heal);
  character.foodCooldownTicks = cd;
  if (inst.quantity <= 1) {
    character.inventory.splice(idx, 1);
  } else {
    inst.quantity -= 1;
  }

  if (emitDetailed) {
    events.push({
      type: 'FOOD_CONSUMED',
      itemId: inst.itemId,
      healedHp: heal,
      cooldownTicks: cd,
    });
  }
  appendCombatLog(
    cs,
    character.id,
    account,
    currentTick,
    'heal',
    'Auto-Eat',
    `Ate ${registry.strings.t(def.nameKey)} (+${heal} HP)`,
    emitDetailed,
    character.name,
    heal
  );
}

export function advanceCombatInPlace(params: {
  state: SaveState;
  character: CharacterState;
  step: number;
  rng: RngStateTuple;
  isOffline: boolean;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
  emitDetailed: boolean;
}): void {
  const { state, character, step, rng, isOffline, registry, events, currentTick, emitDetailed } =
    params;
  const cs = character.combatState;
  if (!cs || cs.dungeonRun?.awaitingBranchChoice) return;

  const enemy = registry.enemies.get(cs.enemyId);
  const region = getRegionById(cs.regionId, state.world, registry);
  if (!enemy || !region) {
    character.activeTask = {
      kind: 'idle',
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    };
    return;
  }

  const respawnRemaining = character.activeTask.respawnTicksRemaining ?? 0;
  const isOpenWorldRespawn =
    respawnRemaining > 0 && !cs.dungeonRun && !cs.infiniteDungeonRun;

  // 1. Cooldowns tick down (enemy opening cooldowns stay frozen until it spawns)
  for (const abId of Object.keys(cs.abilityCooldowns)) {
    const rem = (cs.abilityCooldowns[abId] ?? 0) - step;
    if (rem <= 0) delete cs.abilityCooldowns[abId];
    else cs.abilityCooldowns[abId] = rem;
  }
  if (!isOpenWorldRespawn) {
    for (const abId of Object.keys(cs.enemyAbilityCooldowns)) {
      cs.enemyAbilityCooldowns[abId] = Math.max(0, (cs.enemyAbilityCooldowns[abId] ?? 0) - step);
    }
  }

  // 2. Resource Regen every 10 ticks (O(1) batched across multi-tick steps)
  cs.resourceTickProgress += step;
  const regenTicks = Math.floor(cs.resourceTickProgress / 10);
  if (regenTicks > 0) {
    cs.resourceTickProgress -= regenTicks * 10;
    const classDef = registry.classes.get(character.classId);
    const resIds = classDef?.resources ?? ['stamina', 'resolve'];
    for (const rId of resIds) {
      const def = registry.resources.get(rId);
      if (!def) continue;
      const rawCur = character.resources[rId] ?? 0;
      const cur = Number.isFinite(rawCur) ? Math.max(0, rawCur) : 0;
      character.resources[rId] = Math.min(def.maxBase, cur + def.regenPer10Ticks * regenTicks);
    }
    // Support/Medical passive combat sustain from First Aid / Medicine / Surgery (0 at Lv 1)
    if (character.hp > 0 && character.hp < character.maxHp) {
      const medSustain =
        computeCombatSpecializationBonuses(character, undefined, 'melee').sustainHpPer10Ticks *
        regenTicks;
      if (medSustain > 0) {
        character.hp = Math.min(character.maxHp, character.hp + medSustain);
      }
    }
  }

  // 2b. Open-world respawn search delay (pauses enemy/player attacks & auto-cast; regen, cooldowns, statuses & auto-eat stay active)
  if (isOpenWorldRespawn) {
    // Tick player statuses during downtime so 1-tick and batched steps stay bit-for-bit identical
    if (cs.playerStatuses.length > 0) {
      const statsRespawn = computeCombatDerivedStats(character, registry);
      for (let i = cs.playerStatuses.length - 1; i >= 0; i--) {
        const se = cs.playerStatuses[i];
        const def = registry.statusEffects.get(se.statusId);
        se.remainingTicks -= step;
        if (def && def.tickIntervalTicks > 0) {
          se.tickProgress += step;
          if (se.tickProgress >= def.tickIntervalTicks) {
            se.tickProgress -= def.tickIntervalTicks;
            if (def.kind === 'hot' && def.tickPower > 0) {
              const hotHeal = Math.max(1, Math.round(def.tickPower * se.stacks));
              character.hp = Math.min(statsRespawn.maxHp, character.hp + hotHeal);
            } else if (def.kind === 'dot' && def.tickPower > 0) {
              const poisonImmune =
                def.damageType === 'poison' &&
                getRacialRuleValue(character, 'tireless', 'poisonImmune', registry) > 0;
              if (!poisonImmune) {
                const resist = def.damageType ? statsRespawn.resistances[def.damageType] ?? 0 : 0;
                const dotDmg = Math.max(
                  1,
                  Math.round(def.tickPower * se.stacks * Math.max(0.25, 1 - resist / 100))
                );
                character.hp = Math.max(0, character.hp - dotDmg);
              }
            }
          }
        }
        if (se.remainingTicks <= 0) {
          cs.playerStatuses.splice(i, 1);
        }
      }
    }
    // Allow auto-eat during downtime between encounters
    tryAutoEatFood(character, state.account, state.settings, cs, registry, events, currentTick, emitDetailed);
    if (cs.partyMembers && cs.partyMembers.length > 0) {
      for (const pm of cs.partyMembers) {
        const mChar = state.characters[pm.characterId];
        if (mChar && mChar.id !== character.id) {
          tryAutoEatFood(mChar, state.account, state.settings, cs, registry, events, currentTick, false);
        }
      }
    }
    const nextRem = Math.max(0, respawnRemaining - step);
    if (nextRem <= 0) {
      character.activeTask.respawnTicksRemaining = undefined;
      character.activeTask.respawnDurationTicks = undefined;
      cs.enemyAttackProgressTicks = 0;
      cs.playerAttackProgressTicks = 0;
    } else {
      character.activeTask.respawnTicksRemaining = nextRem;
    }
    return;
  }

  // v1.2.0 Encounter DPS Meter (lightweight, O(partySize))
  if (!cs.encounterMeter) {
    const kind = cs.infiniteDungeonRun
      ? 'infinite'
      : cs.dungeonRun
      ? (registry.dungeons.get(cs.dungeonRun.dungeonId)?.isRaid ? 'raid' : 'dungeon')
      : 'open_world';
    const label = cs.infiniteDungeonRun
      ? `Infinite Floor ${cs.infiniteDungeonRun.floor}`
      : cs.dungeonRun
      ? registry.strings.t(registry.dungeons.get(cs.dungeonRun.dungeonId)?.nameKey ?? cs.dungeonRun.dungeonId)
      : registry.strings.t(enemy.nameKey);
    cs.encounterMeter = createEncounterMeter(kind, label, Math.max(0, currentTick - step + 1));
  }
  {
    const cDef = registry.classes.get(character.classId);
    const primRes = cDef?.resources?.[0];
    const primVal = primRes ? character.resources[primRes] : undefined;
    const primRatio = primVal !== undefined ? Math.min(1, Math.max(0, primVal / 100)) : undefined;
    const parts: {
      characterId: string;
      name: string;
      role: 'tank' | 'healer' | 'dps' | 'support' | 'hybrid';
      alive: boolean;
      primaryResourceRatio?: number;
    }[] = [
      {
        characterId: character.id,
        name: character.name,
        role: 'dps',
        alive: character.hp > 0,
        primaryResourceRatio: primRatio,
      },
    ];
    if (cs.partyMembers && cs.partyMembers.length > 0) {
      for (const pm of cs.partyMembers) {
        const mChar = state.characters[pm.characterId];
        if (!mChar || mChar.id === character.id) continue;
        parts.push({
          characterId: pm.characterId,
          name: mChar.name,
          role: pm.role ?? 'dps',
          alive: pm.alive && pm.hp > 0,
        });
      }
    }
    tickEncounterMeter(cs.encounterMeter, parts, step);
  }

  // 3. Status Effects DoTs / HoTs / Expirations
  for (let i = cs.enemyStatuses.length - 1; i >= 0; i--) {
    const se = cs.enemyStatuses[i];
    const def = registry.statusEffects.get(se.statusId);
    se.remainingTicks -= step;
    if (def && def.tickIntervalTicks > 0) {
      se.tickProgress += step;
      if (se.tickProgress >= def.tickIntervalTicks) {
        se.tickProgress -= def.tickIntervalTicks;
        if (def.kind === 'dot' && def.tickPower > 0) {
          const resist = def.damageType ? enemy.resistances[def.damageType] ?? 0 : 0;
          const dotDmg = Math.max(
            1,
            Math.round(def.tickPower * se.stacks * Math.max(0.25, 1 - resist / 100))
          );
          cs.enemyHp = Math.max(0, cs.enemyHp - dotDmg);
          appendCombatLog(
            cs,
            character.id,
            state.account,
            currentTick,
            'status',
            registry.strings.t(def.nameKey),
            `${registry.strings.t(def.nameKey)} deals ${dotDmg} ${def.damageType ?? ''} dmg`,
            emitDetailed,
            registry.strings.t(enemy.nameKey),
            dotDmg
          );
        }
      }
    }
    if (se.remainingTicks <= 0) {
      cs.enemyStatuses.splice(i, 1);
    }
  }

  if (cs.enemyHp <= 0) {
    if (character.hp > 0 && cs.autoAttackEnabled && step > 1) {
      const preStats = computeCombatDerivedStats(character, registry);
      if (!preStats.stunned) {
        cs.playerAttackProgressTicks += step - 1;
        character.activeTask.progressTicks = cs.playerAttackProgressTicks;
      }
    }
    handleEnemyDefeatedInCombat({
      state,
      character,
      cs,
      enemy,
      rng,
      registry,
      events,
      currentTick,
      emitDetailed,
    });
    return;
  }

  const stats = computeCombatDerivedStats(character, registry);
  for (let i = cs.playerStatuses.length - 1; i >= 0; i--) {
    const se = cs.playerStatuses[i];
    const def = registry.statusEffects.get(se.statusId);
    se.remainingTicks -= step;
    if (def && def.tickIntervalTicks > 0) {
      se.tickProgress += step;
      if (se.tickProgress >= def.tickIntervalTicks) {
        se.tickProgress -= def.tickIntervalTicks;
        if (def.kind === 'hot' && def.tickPower > 0) {
          const hotHeal = Math.max(1, Math.round(def.tickPower * se.stacks));
          character.hp = Math.min(stats.maxHp, character.hp + hotHeal);
          appendCombatLog(
            cs,
            character.id,
            state.account,
            currentTick,
            'heal',
            registry.strings.t(def.nameKey),
            `${registry.strings.t(def.nameKey)} restores +${hotHeal} HP`,
            emitDetailed,
            character.name,
            hotHeal
          );
        } else if (def.kind === 'dot' && def.tickPower > 0) {
          // Ironbound Tireless: poison immunity
          const poisonImmune =
            def.damageType === 'poison' &&
            getRacialRuleValue(character, 'tireless', 'poisonImmune', registry) > 0;
          if (!poisonImmune) {
            const resist = def.damageType ? stats.resistances[def.damageType] ?? 0 : 0;
            const dotDmg = Math.max(
              1,
              Math.round(def.tickPower * se.stacks * Math.max(0.25, 1 - resist / 100))
            );
            let remDmg = dotDmg;
            if (cs.playerShield > 0) {
              const abs = Math.min(cs.playerShield, remDmg);
              cs.playerShield -= abs;
              remDmg -= abs;
            }
            character.hp = Math.max(0, character.hp - remDmg);
            appendCombatLog(
              cs,
              character.id,
              state.account,
              currentTick,
              'status',
              registry.strings.t(def.nameKey),
              `${registry.strings.t(def.nameKey)} deals ${dotDmg} dmg to ${character.name}`,
              emitDetailed,
              character.name,
              dotDmg
            );
          }
        }
      }
    }
    if (se.remainingTicks <= 0) {
      if (def?.kind === 'shield') cs.playerShield = 0;
      const expiredId = se.statusId;
      cs.playerStatuses.splice(i, 1);
      // Ironbound Overclock triggers a cooling debuff once the speed surge ends
      if (expiredId === 'st_overclock') {
        applyStatusEffectInPlace(cs.playerStatuses, 'st_overclock_cooling', 'player', registry);
      }
    }
  }

  // 3.5 Deterministic Combat Auto-Cast (Manual by default; Basic unlocked Lv 10; Full unlocked Lv 20)
  const autoCastMode = getEffectiveCombatAutoCastMode(state, character);
  if (
    autoCastMode !== 'manual' &&
    character.hp > 0 &&
    !stats.stunned &&
    cs.enemyHp > 0
  ) {
    const hpRatio = character.hp / Math.max(1, stats.maxHp);
    let chosenAbility: AbilityDef | undefined;
    let bestPriority = -1;
    let bestScore = -1;

    const castableSlots: (ContentId | null)[] = character.flexAbilityId
      ? [...character.slottedAbilityIds, character.flexAbilityId]
      : character.slottedAbilityIds;
    for (let i = 0; i < castableSlots.length; i++) {
      const abId = castableSlots[i];
      if (!abId) continue;
      if ((cs.abilityCooldowns[abId] ?? 0) > 0) continue;
      if (
        ONCE_PER_COMBAT_ABILITIES.has(abId) &&
        cs.usedOncePerCombatAbilityIds?.includes(abId)
      ) {
        continue;
      }
      if (abId === 'ab_vaelborn_pact' && character.pactUsedDay === state.world.inWorldDay) {
        continue;
      }
      const abDef = registry.abilities.get(abId);
      if (!abDef) continue;
      const canAfford = abDef.resourceCost.every(
        (c) => (character.resources[c.resourceId] ?? 0) >= c.amount
      );
      if (!canAfford) continue;

      if (autoCastMode === 'basic') {
        // Basic Auto-Cast fires the first ready slotted ability in left-to-right slot order (0..3)
        chosenAbility = abDef;
        break;
      }

      const hasHeal = (abDef.healCoeff ?? 0) > 0;
      const selfStatus = abDef.appliesStatus?.find((s) => s.target === 'self');
      const selfStatusDef = selfStatus ? registry.statusEffects.get(selfStatus.statusId) : undefined;
      const isShield = selfStatusDef?.kind === 'shield';
      const selfBuffMissing =
        selfStatus !== undefined &&
        !cs.playerStatuses.some((ps) => ps.statusId === selfStatus.statusId);

      const aiCfg = state.account.partyState?.heroAiThresholds?.[character.id];
      const talentPerks = computeTalentCombatResourcePerks(character, registry);
      const classDef = registry.classes.get(character.classId);
      const primResId = classDef?.resources?.[0] ?? 'stamina';
      const primMax = Math.max(1, registry.resources.get(primResId)?.maxBase ?? 100);
      const primCurRaw = character.resources[primResId] ?? 0;
      const primCur = Number.isFinite(primCurRaw) ? Math.max(0, primCurRaw) : 0;
      const primRatio = primCur / primMax;
      const reservePct = Math.max(
        10,
        Math.min(70, (aiCfg?.resourceReservePct ?? 35) - talentPerks.reserveReductionPct)
      );
      const belowReserve = primRatio < reservePct / 100;

      const abTags = getAbilityRoleTags(abDef);
      const totalCost = abDef.resourceCost.reduce((sum, c) => sum + c.amount, 0);
      const isBuilderOrPrimer =
        totalCost <= 16 || abTags.includes('Primer') || abDef.aiRoleHint === 'utility';
      const isSpender = totalCost >= 22 || abDef.damageCoeff >= 1.85;
      const isInterrupt = abTags.includes('Interrupt') || abDef.aiRoleHint === 'interrupt';

      const isEliteOrBoss =
        enemy.tier === 'boss' ||
        enemy.tier === 'world_boss' ||
        enemy.tier === 'elite' ||
        Boolean(enemy.isInstancedBoss) ||
        Boolean(enemy.isElite) ||
        Boolean(cs.infiniteDungeonRun?.isBossFloor) ||
        Boolean(cs.dungeonRun);
      const isBurstAbility = abDef.damageCoeff >= 2.0;
      const isDispel =
        abTags.includes('Cleanse') ||
        abDef.id.includes('dispel') ||
        abDef.id.includes('cleanse') ||
        abDef.id.includes('purge');
      const playerHasDebuff = cs.playerStatuses.some((ps) => {
        const def = registry.statusEffects.get(ps.statusId);
        return def && (def.kind === 'dot' || def.kind === 'debuff');
      });

      // Deterministic rotation recency bonus (prevents collapsing onto 1-2 skills in zero-delay loops)
      const lastCastTick = cs.lastAbilityCastTick?.[abId];
      const ageTicks =
        lastCastTick === undefined ? 1000 : Math.max(0, currentTick - lastCastTick);
      const recencyBonus = Math.min(25, ageTicks * 0.12);

      const healThresh = (aiCfg?.healThresholdPct ?? 55) / 100;
      let priority = -1;
      let score = 0;
      if (aiCfg?.prioritizeDispels && isDispel && playerHasDebuff) {
        priority = 4;
        score = 200 + recencyBonus;
      } else if ((hasHeal || isShield) && hpRatio < healThresh) {
        priority = 3;
        score = (abDef.healCoeff ?? 0) * 100 + (isShield ? 30 : 0) + recencyBonus;
      } else if (selfBuffMissing && abDef.targeting === 'self' && !hasHeal) {
        priority = 2;
        score = 10 + (abDef.damageCoeff ?? 0) + recencyBonus;
      } else if (isInterrupt && isEliteOrBoss && abDef.damageCoeff > 0) {
        priority = 2;
        score = 8 + abDef.damageCoeff + recencyBonus;
      } else if (abDef.damageCoeff > 0 && abDef.targeting !== 'self') {
        if (aiCfg?.holdBurstForEliteOrBoss && isBurstAbility && !isEliteOrBoss) {
          continue;
        }
        if (belowReserve) {
          // Below AI resource reserve: builders/primers strictly outrank spenders;
          // fall back to cheapest affordable spender only if no builder/primer is ready.
          priority = isBuilderOrPrimer ? 1 : 0;
          score =
            (isBuilderOrPrimer ? 20 - totalCost * 0.3 : 5 - totalCost * 0.25) +
            abDef.damageCoeff +
            recencyBonus;
        } else {
          priority = 1;
          // Keep full 8-slot rotation diverse while honoring slight spender preference when healthy
          score =
            (isSpender && !cs.activeComboPrimer ? 0.5 : isBuilderOrPrimer && !cs.activeComboPrimer ? 3 : 1.5) +
            abDef.damageCoeff +
            recencyBonus;
        }
      } else if (belowReserve && isBuilderOrPrimer && !hasHeal && !isShield) {
        // Fallback so utility/primer skills keep rotation active when pool dips low
        priority = 0;
        score = 4 + recencyBonus;
      }

      if (priority > bestPriority || (priority === bestPriority && score > bestScore)) {
        bestPriority = priority;
        bestScore = score;
        chosenAbility = abDef;
      }
    }

    if (chosenAbility) {
      const castOk = executePlayerAbilityInCombat({
        state,
        ability: chosenAbility,
        character,
        account: state.account,
        cs,
        enemy,
        rng,
        registry,
        events,
        currentTick,
        emitDetailed,
      });
      if (castOk && cs.enemyHp <= 0) {
        if (character.hp > 0 && !stats.stunned && cs.autoAttackEnabled && step > 1) {
          cs.playerAttackProgressTicks += step - 1;
          character.activeTask.progressTicks = cs.playerAttackProgressTicks;
        }
        handleEnemyDefeatedInCombat({
          state,
          character,
          cs,
          enemy,
          rng,
          registry,
          events,
          currentTick,
          emitDetailed,
        });
        return;
      }
    }
  }

  // 4. Player Auto-Attack
  const eProfile = getEffectiveEnemyCombatProfile(enemy, cs, stats, registry, state.account);
  character.activeTask.durationTicks = stats.attackIntervalTicks;

  if (character.hp > 0 && !stats.stunned && cs.autoAttackEnabled) {
    cs.playerAttackProgressTicks += step;
    character.activeTask.progressTicks = cs.playerAttackProgressTicks;
    if (cs.playerAttackProgressTicks >= stats.attackIntervalTicks) {
      cs.playerAttackProgressTicks -= stats.attackIntervalTicks;
      character.activeTask.progressTicks = cs.playerAttackProgressTicks;

      const tri = getCombatTriangleModifiers(stats.combatStyle, enemy.combatStyle);
      const hitChance = Math.max(
        20,
        Math.min(98, stats.accuracy - eProfile.evasion + tri.accuracyModPct)
      );
      const devOneShot = Boolean(state.settings.devCheats?.oneShot);
      if (devOneShot || nextFloatInPlace(rng) * 100 < hitChance) {
        const isCrit = nextFloatInPlace(rng) * 100 < stats.critChancePct;
        const critMult = isCrit ? stats.critDamageMult : 1;
        const baseDmg =
          stats.combatStyle === 'magic'
            ? 7 + Math.max(stats.magicPower, stats.attack) * 1.4
            : 6 + stats.attack * 0.65 + stats.strength * 0.8;
        const dmgType: DamageType = stats.combatStyle === 'magic' ? 'arcane' : 'physical';
        const enemyResist = (enemy.resistances[dmgType] ?? 0) + eProfile.resistBonus;
        const magicVulnMult =
          stats.combatStyle === 'magic' ? 1 + eProfile.magicVulnPct / 100 : 1;
        const wtMitMult = computeWorldTierEnemyMitigationMult(state.account.activeWorldTier ?? 1);
        const armorMit =
          dmgType === 'physical'
            ? Math.max(0.28, 100 / (100 + eProfile.armor * 2.5 * wtMitMult))
            : Math.max(0.45, 1 / (1 + (wtMitMult - 1) * 0.6));
        const leaderLevel = character.classLevels[character.classId]?.level ?? 1;
        const lvlAtten = computeLevelDeltaAttenuation(leaderLevel, enemy.level);
        // Pelagic Depth Hunter (+15% ranged vs aquatic)
        const isAquaticTarget =
          enemy.id.includes('aquatic') ||
          enemy.id.includes('reef') ||
          enemy.id.includes('sea') ||
          region.tags?.includes('aquatic') ||
          region.biome?.includes('water');
        const depthHunterMult =
          stats.combatStyle === 'ranged' && isAquaticTarget
            ? 1 + getRacialRuleValue(character, 'depth_hunter', 'rangedAquaticDmgPct', registry) / 100
            : 1;
        // Gruum Warrior Spirit: reroll below-average variance roll once
        const hasWarriorSpirit =
          getRacialRuleValue(character, 'warrior_spirit', 'rerollLowDmg', registry) > 0;
        let variance = 1;
        if (hasWarriorSpirit) {
          let r = 0.85 + nextFloatInPlace(rng) * 0.3;
          if (r < 1) r = 0.85 + nextFloatInPlace(rng) * 0.3;
          variance = r;
        }
        let dmg = devOneShot
          ? Math.max(1, cs.enemyHp + cs.enemyShield)
          : Math.max(
              1,
              Math.round(
                baseDmg *
                  variance *
                  (1 + stats.damageMultPct / 100) *
                  tri.damageMult *
                  critMult *
                  magicVulnMult *
                  armorMit *
                  lvlAtten *
                  depthHunterMult *
                  Math.max(0.15, 1 - enemyResist / 100)
              )
            );
        if (cs.enemyShield > 0) {
          const abs = Math.min(cs.enemyShield, dmg);
          cs.enemyShield -= abs;
          dmg -= abs;
        }
        cs.enemyHp = Math.max(0, cs.enemyHp - dmg);
        recordDamageDealtStatInPlace(character, dmg);
        recordEncounterDamage(cs.encounterMeter, character.id, character.name, 'dps', dmg, null);
        if (stats.lifestealPct > 0 && dmg > 0) {
          const leech = computeLeechPerHit(dmg, stats.lifestealPct, stats.maxHp);
          if (leech > 0) character.hp = Math.min(stats.maxHp, character.hp + leech);
        }
        appendCombatLog(
          cs,
          character.id,
          state.account,
          currentTick,
          'hit',
          character.name,
          `${character.name} strikes for ${dmg}${isCrit ? ' CRIT!' : ''}`,
          emitDetailed,
          registry.strings.t(enemy.nameKey),
          dmg
        );
      } else {
        appendCombatLog(
          cs,
          character.id,
          state.account,
          currentTick,
          'miss',
          character.name,
          `${character.name} misses ${registry.strings.t(enemy.nameKey)}`,
          emitDetailed,
          registry.strings.t(enemy.nameKey)
        );
      }

      if (cs.enemyHp <= 0) {
        handleEnemyDefeatedInCombat({
          state,
          character,
          cs,
          enemy,
          rng,
          registry,
          events,
          currentTick,
          emitDetailed,
        });
        return;
      }
      checkBossPhaseTransition(enemy, cs, character.id, state.account, registry, currentTick, emitDetailed);
    }
  }

  // 4b. Recruited Party Members Auto-Attack & Ability Execution
  if (cs.partyMembers && cs.partyMembers.length > 0 && cs.enemyHp > 0) {
    for (const pm of cs.partyMembers) {
      if (!pm.alive) continue;
      const mChar = state.characters[pm.characterId];
      if (!mChar) continue;
      // Tick member ability cooldowns
      for (const abId of Object.keys(pm.abilityCooldowns)) {
        const rem = (pm.abilityCooldowns[abId] ?? 0) - step;
        if (rem <= 0) delete pm.abilityCooldowns[abId];
        else pm.abilityCooldowns[abId] = rem;
      }
      const mStats = computeCombatDerivedStats(mChar, registry);
      pm.maxHp = mStats.maxHp;
      pm.attackProgressTicks += step;
      if (pm.attackProgressTicks >= mStats.attackIntervalTicks) {
        pm.attackProgressTicks -= mStats.attackIntervalTicks;
        // Fire first ready offensive slotted ability if available
        let abilityCoeff = 1;
        let usedAbId: ContentId | null = null;
        let usedAbName: string | null = null;
        for (const abId of mChar.slottedAbilityIds) {
          if (!abId) continue;
          if ((pm.abilityCooldowns[abId] ?? 0) > 0) continue;
          const abDef = registry.abilities.get(abId);
          if (!abDef) continue;
          if (abDef.healCoeff && abDef.healCoeff > 0 && pm.hp < pm.maxHp * 0.65) {
            pm.abilityCooldowns[abId] = abDef.cooldownTicks;
            const heal = Math.max(1, Math.round(pm.maxHp * abDef.healCoeff));
            pm.hp = Math.min(pm.maxHp, pm.hp + heal);
            mChar.hp = pm.hp;
            recordEncounterHealing(
              cs.encounterMeter,
              pm.characterId,
              mChar.name,
              pm.role ?? 'healer',
              heal,
              abId
            );
            break;
          }
          if (abDef.damageCoeff > 1) {
            pm.abilityCooldowns[abId] = abDef.cooldownTicks;
            abilityCoeff = abDef.damageCoeff;
            usedAbId = abId;
            usedAbName = registry.strings.t(abDef.nameKey);
            break;
          }
        }
        const tri = getCombatTriangleModifiers(mStats.combatStyle, enemy.combatStyle);
        const hitChance = Math.max(20, Math.min(98, mStats.accuracy - eProfile.evasion + tri.accuracyModPct));
        if (nextFloatInPlace(rng) * 100 < hitChance) {
          const isCrit = nextFloatInPlace(rng) * 100 < mStats.critChancePct;
          const baseDmg =
            mStats.combatStyle === 'magic'
              ? 7 + Math.max(mStats.magicPower, mStats.attack) * 1.4
              : 6 + mStats.attack * 0.65 + mStats.strength * 0.8;
          const dmgType: DamageType = mStats.combatStyle === 'magic' ? 'arcane' : 'physical';
          const wtMitMult = computeWorldTierEnemyMitigationMult(state.account.activeWorldTier ?? 1);
          const armorMit =
            dmgType === 'physical'
              ? Math.max(0.28, 100 / (100 + eProfile.armor * 2.5 * wtMitMult))
              : Math.max(0.45, 1 / (1 + (wtMitMult - 1) * 0.6));
          const mLevel = mChar.classLevels[mChar.classId]?.level ?? 1;
          const lvlAtten = computeLevelDeltaAttenuation(mLevel, enemy.level);
          let mDmg = Math.max(
            1,
            Math.round(
              baseDmg *
                abilityCoeff *
                (1 + mStats.damageMultPct / 100) *
                tri.damageMult *
                (isCrit ? mStats.critDamageMult : 1) *
                armorMit *
                lvlAtten
            )
          );
          if (cs.enemyShield > 0) {
            const abs = Math.min(cs.enemyShield, mDmg);
            cs.enemyShield -= abs;
            mDmg -= abs;
          }
          cs.enemyHp = Math.max(0, cs.enemyHp - mDmg);
          recordEncounterDamage(
            cs.encounterMeter,
            pm.characterId,
            mChar.name,
            pm.role ?? 'dps',
            mDmg,
            usedAbId
          );
          appendCombatLog(
            cs,
            character.id,
            state.account,
            currentTick,
            usedAbName ? 'ability' : 'hit',
            mChar.name,
            `${mChar.name} ${usedAbName ? `casts ${usedAbName}` : 'strikes'} for ${mDmg}${isCrit ? ' CRIT!' : ''}`,
            emitDetailed,
            registry.strings.t(enemy.nameKey),
            mDmg
          );
          if (cs.enemyHp <= 0) {
            handleEnemyDefeatedInCombat({
              state,
              character,
              cs,
              enemy,
              rng,
              registry,
              events,
              currentTick,
              emitDetailed,
            });
            return;
          }
        }
      }
    }
  }

  // 5. Enemy Hidden-Cooldown Abilities + Auto-Attack
  if (!eProfile.stunned) {
    // Check any ready hidden ability
    for (const eAb of eProfile.unlockedBossAbilities) {
      if ((cs.enemyAbilityCooldowns[eAb.abilityId] ?? 999) <= 0) {
        const abDef = registry.abilities.get(eAb.abilityId);
        if (abDef) {
          cs.enemyAbilityCooldowns[eAb.abilityId] = eAb.hiddenCooldownTicks;
          const tri = getCombatTriangleModifiers(enemy.combatStyle, stats.combatStyle);
          const enemyRaw =
            enemy.combatStyle === 'magic'
              ? 6 + (enemy.stats.magicPower ?? enemy.level * 1.5) * 1.25
              : 5 + (enemy.stats.attack ?? enemy.level) * 0.65 + (enemy.stats.strength ?? enemy.level) * 0.75;
          const dmgType: DamageType = abDef.damageType ?? 'physical';
          const pResist = stats.resistances[dmgType] ?? 0;
          const guardMit = computeGuardRatingMitigation(
            stats.effectiveDefenseRating,
            enemy.level,
            state.account.activeWorldTier ?? 1
          );
          const pMit =
            dmgType === 'physical'
              ? Math.max(0.32, Math.min(guardMit, 100 / (100 + stats.armor * 2.2)))
              : Math.max(0.45, guardMit);
          // Lumen Lucky Dodge: guaranteed evade consumes status once per fight
          const luckyIdxAb = cs.playerStatuses.findIndex((ps) => ps.statusId === 'st_lucky_dodge');
          if (luckyIdxAb >= 0) {
            cs.playerStatuses.splice(luckyIdxAb, 1);
            appendCombatLog(
              cs,
              character.id,
              state.account,
              currentTick,
              'miss',
              character.name,
              `${character.name} triggers Lucky Dodge vs ${registry.strings.t(abDef.nameKey)}!`,
              emitDetailed,
              registry.strings.t(enemy.nameKey)
            );
            break;
          }
          // Gruum Pain Resistance: -20% damage taken below 20% HP
          const painResPct =
            character.hp / Math.max(1, stats.maxHp) < 0.2
              ? getRacialRuleValue(character, 'pain_resistance', 'lowHpDamageReductionPct', registry)
              : 0;
          let abDmg = Math.max(
            1,
            Math.round(
              enemyRaw *
                abDef.damageCoeff *
                eProfile.damageMult *
                tri.damageMult *
                pMit *
                (1 - painResPct / 100) *
                Math.max(0.2, 1 - pResist / 100)
            )
          );
          if (state.account.activeAscensionMutators?.length) {
            const m = getMutatorRuntimeMultipliers(state.account.activeAscensionMutators);
            abDmg = Math.max(1, Math.round(abDmg * m.enemyDamageMult));
          }
          if (state.settings.devCheats?.godMode) {
            abDmg = 0;
          } else if (cs.playerShield > 0) {
            const abs = Math.min(cs.playerShield, abDmg);
            cs.playerShield -= abs;
            abDmg -= abs;
          }
          character.hp = Math.max(0, character.hp - abDmg);
          recordDamageTakenStatInPlace(character, abDmg);
          recordEncounterDamageTaken(cs.encounterMeter, character.id, character.name, 'dps', abDmg);
          if (abDef.damageCoeff >= 1.5) {
            recordEncounterMissedInterrupt(cs.encounterMeter);
          }
          if (abDef.appliesStatus) {
            const poisonImmune =
              getRacialRuleValue(character, 'tireless', 'poisonImmune', registry) > 0;
            for (const app of abDef.appliesStatus) {
              if (app.chance >= 1 || nextFloatInPlace(rng) < app.chance) {
                if (app.target === 'self') {
                  applyStatusEffectInPlace(cs.enemyStatuses, app.statusId, 'enemy', registry);
                } else {
                  const playerStunImmune = cs.playerStatuses.some((ps) =>
                    registry.statusEffects
                      .get(ps.statusId)
                      ?.modifiers.some((m) => m.stat === 'stunImmune' && m.value > 0)
                  );
                  if (app.statusId === 'st_stunned' && playerStunImmune) {
                    continue;
                  }
                  const statusDef = registry.statusEffects.get(app.statusId);
                  if (poisonImmune && statusDef?.damageType === 'poison') {
                    continue;
                  }
                  applyStatusEffectInPlace(cs.playerStatuses, app.statusId, 'enemy', registry);
                }
              }
            }
          }
          if (emitDetailed) {
            events.push({
              type: 'ABILITY_USED',
              characterId: character.id,
              actor: 'enemy',
              abilityId: abDef.id,
              damage: abDmg,
            });
          }
          appendCombatLog(
            cs,
            character.id,
            state.account,
            currentTick,
            'ability',
            registry.strings.t(enemy.nameKey),
            `${registry.strings.t(enemy.nameKey)} casts ${registry.strings.t(abDef.nameKey)} for ${abDmg}!`,
            emitDetailed,
            character.name,
            abDmg
          );
          break;
        }
      }
    }

    if (character.hp > 0) {
      cs.enemyAttackProgressTicks += step;
      if (cs.enemyAttackProgressTicks >= eProfile.attackIntervalTicks) {
        cs.enemyAttackProgressTicks -= eProfile.attackIntervalTicks;
        const luckyIdxAtk = cs.playerStatuses.findIndex((ps) => ps.statusId === 'st_lucky_dodge');
        if (luckyIdxAtk >= 0) {
          cs.playerStatuses.splice(luckyIdxAtk, 1);
          appendCombatLog(
            cs,
            character.id,
            state.account,
            currentTick,
            'miss',
            character.name,
            `${character.name} triggers Lucky Dodge!`,
            emitDetailed,
            registry.strings.t(enemy.nameKey)
          );
        } else {
          const tri = getCombatTriangleModifiers(enemy.combatStyle, stats.combatStyle);
          const eHitChance = Math.max(
            15,
            Math.min(95, eProfile.accuracy - stats.evasion + tri.accuracyModPct)
          );
          if (nextFloatInPlace(rng) * 100 < eHitChance) {
            const blocked = nextFloatInPlace(rng) * 100 < stats.blockPct;
            const enemyRaw =
              enemy.combatStyle === 'magic'
                ? 5 + (enemy.stats.magicPower ?? enemy.level * 1.4) * 1.2
                : 4 + (enemy.stats.attack ?? enemy.level) * 0.6 + (enemy.stats.strength ?? enemy.level) * 0.7;
            const dmgType: DamageType = enemy.combatStyle === 'magic' ? 'arcane' : 'physical';
            const pResist = stats.resistances[dmgType] ?? 0;
            const guardMit = computeGuardRatingMitigation(
              stats.effectiveDefenseRating,
              enemy.level,
              state.account.activeWorldTier ?? 1
            );
            const pMit =
              dmgType === 'physical'
                ? Math.max(0.32, Math.min(guardMit, 100 / (100 + stats.armor * 2.2)))
                : Math.max(0.45, guardMit);
            const painResPct =
              character.hp / Math.max(1, stats.maxHp) < 0.2
                ? getRacialRuleValue(character, 'pain_resistance', 'lowHpDamageReductionPct', registry)
                : 0;
            let eDmg = Math.max(
              1,
              Math.round(
                enemyRaw *
                  eProfile.damageMult *
                  tri.damageMult *
                  (blocked ? 0.45 : 1) *
                  pMit *
                  (1 - painResPct / 100) *
                  Math.max(0.2, 1 - pResist / 100)
              )
            );
            if (state.account.activeAscensionMutators?.length) {
              const m = getMutatorRuntimeMultipliers(state.account.activeAscensionMutators);
              eDmg = Math.max(1, Math.round(eDmg * m.enemyDamageMult));
            }
            if (state.settings.devCheats?.godMode) {
              eDmg = 0;
            } else if (cs.playerShield > 0) {
              const abs = Math.min(cs.playerShield, eDmg);
              cs.playerShield -= abs;
              eDmg -= abs;
            }
            character.hp = Math.max(0, character.hp - eDmg);
            recordDamageTakenStatInPlace(character, eDmg);
            recordEncounterDamageTaken(cs.encounterMeter, character.id, character.name, 'dps', eDmg);
            appendCombatLog(
              cs,
              character.id,
              state.account,
              currentTick,
              'hit',
              registry.strings.t(enemy.nameKey),
              `${registry.strings.t(enemy.nameKey)} hits for ${eDmg}${blocked ? ' (Blocked)' : ''}`,
              emitDetailed,
              character.name,
              eDmg
            );
          } else {
            appendCombatLog(
              cs,
              character.id,
              state.account,
              currentTick,
              'miss',
              registry.strings.t(enemy.nameKey),
              `${registry.strings.t(enemy.nameKey)} misses`,
              emitDetailed,
              character.name
            );
          }
        }
      }
    }
  }

  // 5b. If leader is down (0 HP) while recruited party members still stand, enemy attacks the next living party member
  if (character.hp <= 0 && cs.partyMembers && cs.partyMembers.length > 0 && !eProfile.stunned) {
    const aliveMember = cs.partyMembers.find((pm) => pm.alive && pm.hp > 0);
    if (aliveMember) {
      cs.enemyAttackProgressTicks += step;
      if (cs.enemyAttackProgressTicks >= eProfile.attackIntervalTicks) {
        cs.enemyAttackProgressTicks -= eProfile.attackIntervalTicks;
        const mChar = state.characters[aliveMember.characterId];
        const mStats = mChar ? computeCombatDerivedStats(mChar, registry) : stats;
        const enemyRaw =
          enemy.combatStyle === 'magic'
            ? 5 + (enemy.stats.magicPower ?? enemy.level * 1.4) * 1.2
            : 4 + (enemy.stats.attack ?? enemy.level) * 0.6 + (enemy.stats.strength ?? enemy.level) * 0.7;
        const pMit = Math.max(0.35, 100 / (100 + mStats.armor * 2.2));
        const eDmg = Math.max(1, Math.round(enemyRaw * eProfile.damageMult * pMit));
        aliveMember.hp = Math.max(0, aliveMember.hp - eDmg);
        if (mChar) mChar.hp = aliveMember.hp;
        if (aliveMember.hp <= 0) {
          aliveMember.alive = false;
        }
      }
    }
  }

  // 6. Auto-Eat check before death check if HP low but > 0
  if (character.hp > 0) {
    tryAutoEatFood(character, state.account, state.settings, cs, registry, events, currentTick, emitDetailed);
  }
  if (cs.partyMembers && cs.partyMembers.length > 0) {
    for (const pm of cs.partyMembers) {
      if (!pm.alive || pm.hp <= 0) continue;
      const mChar = state.characters[pm.characterId];
      if (!mChar) continue;
      mChar.hp = pm.hp;
      tryAutoEatFood(mChar, state.account, state.settings, cs, registry, events, currentTick, false);
      pm.hp = mChar.hp;
    }
  }

  // 7. Player Death / Party Wipe Check
  const anyPartyAlive =
    cs.partyMembers !== undefined &&
    cs.partyMembers.some((pm) => pm.alive && pm.hp > 0);

  if (character.hp <= 0 && !anyPartyAlive) {
    cs.deaths += 1;
    recordDeathStatInPlace(state, character);
    applyCombatDeathPenalty({
      character,
      account: state.account,
      region,
      rng,
      isOffline,
      registry,
      events,
      currentTick,
    });
    // Party wipe: each recruited party member independently suffers their own Section 3 death penalty
    // while Shared Account Bank remains 100% protected.
    if (cs.partyMembers && cs.partyMembers.length > 0) {
      for (const pm of cs.partyMembers) {
        const mChar = state.characters[pm.characterId];
        if (!mChar) continue;
        applyCombatDeathPenalty({
          character: mChar,
          account: state.account,
          region,
          rng,
          isOffline,
          registry,
          events,
          currentTick,
        });
        syncCharacterMaxHp(mChar, registry);
        mChar.hp = mChar.maxHp;
      }
      releasePartyMembersInPlace(state, character, 'wiped', events);
    }

    // v1.2.0 Wipe diagnostic summary
    const diag = diagnoseWipeCause({
      meter: cs.encounterMeter,
      leaderMaxHp: character.maxHp,
    });
    cs.lastWipeCause = diag.cause;
    cs.lastWipeDetail = diag.detail;
    cs.lastWipeTick = currentTick;
    if (cs.encounterMeter) {
      cs.encounterMeter.wipeCause = diag.cause;
      cs.encounterMeter.wipeDiagnosticDetail = diag.detail;
    }

    // Respawn safely and halt combat cleanly
    syncCharacterMaxHp(character, registry);
    character.hp = character.maxHp;
    cs.playerStatuses = [];
    cs.enemyStatuses = [];
    cs.playerShield = 0;
    cs.dungeonRun = undefined;
    cs.infiniteDungeonRun = undefined;
    character.activeTask = {
      kind: 'idle',
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    };
    events.push({
      type: 'COMBAT_ENDED',
      characterId: character.id,
      reason: 'death',
      enemyId: enemy.id,
    });
  }
}

/**
 * Batched offline open-world combat scaling:
 * After resolving a deterministic 12,000-tick (20 min) combat epoch safely without death,
 * scales the remaining full 12,000-tick epochs analytically in O(1) so 48h offline combat
 * completes in well under 500ms without inventory/event bloat.
 */
export function applyBatchedOfflineCombatEpochs(params: {
  state: SaveState;
  character: CharacterState;
  killsInEpoch: number;
  extraEpochs: number;
  rng: RngStateTuple;
  registry: ContentRegistry;
  events: SimEvent[];
  currentTick: number;
}): void {
  const { state, character, killsInEpoch, extraEpochs, rng, registry, events, currentTick } =
    params;
  const cs = character.combatState;
  if (!cs || cs.dungeonRun || killsInEpoch <= 0 || extraEpochs <= 0) return;

  const enemy = registry.enemies.get(cs.enemyId);
  const region = getRegionById(cs.regionId, state.world, registry);
  if (!enemy || !region) return;

  const scaledKills = killsInEpoch * extraEpochs;
  cs.kills += scaledKills;
  character.activeTask.cyclesCompleted += scaledKills;

  const wtDef = getWorldTierDef(state.account.activeWorldTier ?? 1);
  const accBonus = getAccountLevelBonuses(state.account.accountLevel ?? 1);
  const evtBonus = computeActiveEventBonuses(state.account, registry);
  const infRewardMult = cs.infiniteDungeonRun?.rewardMult ?? 1;
  const metaXpMult = 1 + (accBonus.xpPct + evtBonus.xpPct) / 100;
  const xpMult = (region.xpMult ?? 1) * wtDef.xpMult * infRewardMult * metaXpMult;
  const legacyMult = computeLegacyUpgradeXpMult(state.account.legacyUpgrades);
  const rebirthMult = computeRebirthPrestigeXpMult(getEffectiveRebirthPrestigeCount(state.account));
  const lootMult = (region.lootMult ?? 1) * infRewardMult;
  const totalSkillXp =
    Math.max(1, computeTotalXpWithMultipliers(enemy.xpReward * xpMult, legacyMult, rebirthMult)) *
    scaledKills;
  const classXpBonusPct = getRacialRuleValue(character, 'crown_ambition', 'classXpPct', registry);
  const totalClassXp =
    Math.max(
      1,
      computeTotalXpWithMultipliers(
        enemy.classXpReward * xpMult * (1 + classXpBonusPct / 100),
        legacyMult,
        rebirthMult
      )
    ) * scaledKills;

  // Account XP parity for batched offline combat defeats
  grantAccountXpOnDraft(
    state,
    Math.max(2, Math.round(enemy.level * 1.5 * wtDef.xpMult)) * scaledKills,
    events
  );

  creditPartyQuestProgressOnDraft({
    state,
    character,
    kind: 'kill',
    targetId: enemy.id,
    amount: scaledKills,
    registry,
    events,
    emitDetailed: false,
  });

  const classDef = registry.classes.get(character.classId);
  const weights: [ContentId, number][] =
    classDef?.category === 'magic'
      ? [
          ['attack', 0.4],
          ['defense', 0.25],
          ['constitution', 0.25],
          ['strength', 0.1],
        ]
      : [
          ['attack', 0.35],
          ['strength', 0.3],
          ['defense', 0.2],
          ['constitution', 0.15],
        ];

  for (let i = 0; i < weights.length; i++) {
    const [skillId, share] = weights[i];
    const xpPart = Math.max(1, Math.round(totalSkillXp * share));
    grantSingleCombatSkillXpInPlace(character, state.account, skillId, xpPart, registry, events);
  }
  awardCombatDisciplineXpInPlace(character, state.account, totalSkillXp, registry, events);

  if (classDef) {
    let cProg = character.classLevels[character.classId];
    if (!cProg) {
      cProg = { level: 1, xp: 0 };
      character.classLevels[character.classId] = cProg;
    }
    const prevClassLv = cProg.level;
    applyXpGainInPlace(cProg, totalClassXp, classDef.xpCurve);
    if (!character.subclassId && cProg.level >= (classDef.subclasses[0]?.unlockClassLevel ?? 20)) {
      character.subclassId = classDef.subclasses[0]?.id;
    }
    if (cProg.level > prevClassLv) {
      progressRebirthTalentBlueprintOnLevelUpInPlace({ character, registry, events });
    }
  }

  const lt = registry.lootTables.get(enemy.lootTableId);
  let goldGain = 0;
  if (lt) {
    const avgGold = (lt.goldRange[0] + lt.goldRange[1]) * 0.5;
    const rawOfflineGold = Math.max(1, Math.round(avgGold * lootMult)) * scaledKills;
    // v1.1.0: <= 20% offline cap applies strictly to passive/offline gold (NEVER to item drop rarity).
    goldGain = Math.max(1, capOfflinePassiveGold(rawOfflineGold, rawOfflineGold));
    character.carriedGold += goldGain;

    const offlineSource = resolveDropEncounterSource({
      inInstancedDungeon: Boolean(cs.dungeonRun),
      inInfiniteDungeon: Boolean(cs.infiniteDungeonRun),
      infiniteIsBossFloor: Boolean(cs.infiniteDungeonRun?.isBossFloor),
      enemy,
    });
    const offlineWT = getEffectiveWorldTierForContext({
      activeWorldTier: state.account.activeWorldTier ?? 1,
      highestUnlockedWT: getAccountHighestUnlockedWT(state.account),
      source: offlineSource,
      infiniteFloor: cs.infiniteDungeonRun?.floor ?? 0,
    });
    const clampOfflineDropRarity = (itemId: ContentId, rolled: ItemTierId): ItemTierId => {
      const def = registry.items.get(itemId);
      if (def?.fixedRarity) return getCanonicalRarityForItem(itemId, def.fixedRarity, def);
      const { itemTier, explicitCeiling } = getItemMaterialTierAndCeiling(itemId, registry);
      const payout = evaluateOfflineChestPayout({
        rolledRarity: rolled,
        itemTier,
        effectiveWT: offlineWT,
        source: offlineSource,
        explicitTierMaxRarity: explicitCeiling,
        rawGold: 0,
        activeBaselineGold: 0,
      });
      return getCanonicalRarityForItem(itemId, payout.finalRarity, def);
    };

    for (const fd of lt.fixedDrops) {
      const def = registry.items.get(fd.itemId);
      const avgQty = (fd.minQty + fd.maxQty) * 0.5 * fd.weightOrChance * Math.max(0.4, lootMult);
      const totalQty =
        def?.stackable === false
          ? Math.min(20, Math.max(1, Math.round(avgQty)))
          : Math.max(1, Math.round(avgQty * scaledKills));
      const tier = clampOfflineDropRarity(fd.itemId, fd.tierRange[0]);
      routeItemWithSpillover({
        state,
        character,
        spec: { itemId: fd.itemId, tier, quantity: totalQty },
        source: 'combat',
        registry,
        events,
        emitDetailed: false,
      });
    }

    if (lt.rollingDrops.length > 0 && lt.rollCount > 0) {
      let totalW = 0;
      for (const rd of lt.rollingDrops) totalW += rd.weightOrChance;
      if (totalW > 0) {
        const expectedRolls = scaledKills * lt.rollCount * Math.min(1, Math.max(0.4, lootMult));
        for (const rd of lt.rollingDrops) {
          const def = registry.items.get(rd.itemId);
          const expectedCount = expectedRolls * (rd.weightOrChance / totalW);
          if (def?.stackable === false) {
            const cappedGear = Math.min(20, Math.floor(expectedCount));
            if (cappedGear > 0) {
              const rolled = rollLootEntryTier(rd.tierRange, rng, registry);
              const tier = clampOfflineDropRarity(rd.itemId, rolled);
              routeItemWithSpillover({
                state,
                character,
                spec: { itemId: rd.itemId, tier, quantity: cappedGear },
                source: 'combat',
                registry,
                events,
                emitDetailed: false,
              });
            }
          } else {
            const avgQty = (rd.minQty + rd.maxQty) * 0.5;
            const totalQty = Math.floor(expectedCount * avgQty);
            if (totalQty > 0) {
              const tier = clampOfflineDropRarity(rd.itemId, rd.tierRange[0]);
              routeItemWithSpillover({
                state,
                character,
                spec: { itemId: rd.itemId, tier, quantity: totalQty },
                source: 'combat',
                registry,
                events,
                emitDetailed: false,
              });
            }
          }
        }
      }
    }
  }

  const codex =
    state.account.codex ??
    (state.account.codex = {
      discoveredIds: [...state.account.discoveredLoreIds],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    });
  codex.killCounts[enemy.id] = (codex.killCounts[enemy.id] ?? 0) + scaledKills;
  recordKillStatInPlace(
    state,
    character,
    scaledKills,
    enemy.tier === 'boss' || enemy.tier === 'world_boss',
    goldGain
  );

  appendCombatLog(
    cs,
    character.id,
    state.account,
    currentTick,
    'kill',
    'Offline Catch-Up',
    `Batched ${scaledKills}× ${registry.strings.t(enemy.nameKey)} (+${totalSkillXp} XP, +${goldGain}g)`,
    true,
    registry.strings.t(enemy.nameKey),
    scaledKills
  );
}

// ---------------------------------------------------------------------------
// Part 3B — Infinite Dungeon, Party Combat & Character Duels
// ---------------------------------------------------------------------------

const INFINITE_NORMAL_ENEMY_ROTATION: ContentId[] = [
  'enemy_forest_boar',
  'enemy_briar_bowman',
  'enemy_ley_wisp',
  'enemy_ironcrag_marauder',
];

export interface InfiniteFloorConfig {
  floor: number;
  isBossFloor: boolean;
  killsRequired: number;
  enemyId: ContentId;
  enemyHpMult: number;
  enemyDmgMult: number;
  rewardMult: number;
  effectiveLevel: number;
  materialTier: number;
  floorBracketWT: number;
  effectiveWT: number;
  isWt10Uncapped: boolean;
}

export function getInfiniteDungeonFloorConfig(
  floor: number,
  registry: ContentRegistry = contentRegistry,
  options?: { activeWT?: number; highestUnlockedWT?: number }
): InfiniteFloorConfig {
  const f = Math.max(1, Math.floor(floor));
  const isBossFloor = f % 5 === 0;
  const killsRequired = isBossFloor ? 1 : 3;
  const enemyHpMult = Number((1 + (f - 1) * 0.28 + Math.pow(f - 1, 1.35) * 0.08).toFixed(3));
  const enemyDmgMult = Number((1 + (f - 1) * 0.18 + Math.pow(f - 1, 1.2) * 0.04).toFixed(3));
  const rewardMult = Number((1 + (f - 1) * 0.25).toFixed(3));
  const scaling = computeInfiniteFrontierScaling({
    floorNumber: f,
    activeWT: options?.activeWT ?? 1,
    highestUnlockedWT: options?.highestUnlockedWT,
  });

  let enemyId: ContentId = isBossFloor
    ? 'enemy_slagheart_forgemaster'
    : INFINITE_NORMAL_ENEMY_ROTATION[(f - 1) % INFINITE_NORMAL_ENEMY_ROTATION.length];
  if (!registry.enemies.get(enemyId)) {
    const all = registry.enemies.all();
    enemyId = all[0]?.id ?? 'enemy_forest_boar';
  }
  return {
    floor: f,
    isBossFloor,
    killsRequired,
    enemyId,
    enemyHpMult,
    enemyDmgMult,
    rewardMult,
    effectiveLevel: scaling.effectiveLevel,
    materialTier: scaling.materialTier,
    floorBracketWT: scaling.floorBracketWT,
    effectiveWT: scaling.effectiveWT,
    isWt10Uncapped: scaling.isWt10Uncapped,
  };
}

export function releasePartyMembersInPlace(
  state: SaveState,
  leader: CharacterState,
  reason: 'fled' | 'wiped' | 'cleared',
  events?: SimEvent[]
): void {
  const members = leader.combatState?.partyMembers;
  if (!members || members.length === 0) return;
  const memberIds: string[] = [];
  for (const pm of members) {
    memberIds.push(pm.characterId);
    const mChar = state.characters[pm.characterId];
    if (mChar) {
      restorePausedMemberSnapshotInPlace(mChar);
      if (reason !== 'wiped') {
        mChar.hp = Math.max(1, Math.min(mChar.maxHp, pm.hp));
      }
    }
  }
  if (leader.combatState) {
    leader.combatState.partyMembers = undefined;
  }
  if (
    reason === 'wiped' &&
    state.account.partyState &&
    state.account.partyState.leaderId === leader.id &&
    isCombatPartyMode(state.account.partyState.mode)
  ) {
    state.account.partyState = null;
  } else {
    syncPartyMemberStatesInPlace(state);
  }
  if (events) {
    events.push({
      type: 'PARTY_COMBAT_ENDED',
      leaderId: leader.id,
      memberIds,
      reason,
    });
  }
}

export function startInfiniteDungeonOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  startFloor?: number;
  partyMemberIds?: string[];
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, events } = params;
  const registry = params.registry ?? contentRegistry;
  if (character.partyPaused) return false;

  releasePartyMembersInPlace(state, character, 'fled', events);

  const maxAllowedFloor = (state.account.deepestInfiniteDungeonFloor ?? 0) + 1;
  const startFloor = Math.max(1, Math.min(maxAllowedFloor, Math.floor(params.startFloor ?? 1)));
  const cfg = getInfiniteDungeonFloorConfig(startFloor, registry, {
    activeWT: state.account.activeWorldTier ?? 1,
    highestUnlockedWT: getAccountHighestUnlockedWT(state.account),
  });
  const enemy = registry.enemies.get(cfg.enemyId);
  const regionId: ContentId = 'ironcrag_foothills'; // Perilous safety profile for standard Section 3 death rules
  if (!enemy || !registry.regions.get(regionId)) return false;

  character.currentRegionId = regionId;
  syncCharacterMaxHp(character, registry);
  if (character.hp <= 0) character.hp = character.maxHp;

  const wtDef = getWorldTierDef(state.account.activeWorldTier ?? 1);
  const init = buildEnemyInitialState(enemy, wtDef.enemyHpMult * cfg.enemyHpMult);
  const stats = computeCombatDerivedStats(character, registry);
  const prevLog = dedupeAndCapCombatLog(
    character.combatState?.summaryLog ?? [],
    MAX_COMBAT_LOG_ENTRIES
  );
  const prevKills = character.combatState?.kills ?? 0;
  const prevDeaths = character.combatState?.deaths ?? 0;
  const prevLogSeq = character.combatState?.nextLogSeq ?? state.account.nextCombatLogSeq ?? 0;

  const infState: InfiniteDungeonRunState = {
    floor: startFloor,
    killsOnFloor: 0,
    killsRequired: cfg.killsRequired,
    isBossFloor: cfg.isBossFloor,
    enemyHpMult: cfg.enemyHpMult,
    enemyDmgMult: cfg.enemyDmgMult,
    rewardMult: cfg.rewardMult,
    totalFloorsCleared: 0,
  };

  character.combatState = {
    regionId,
    enemyId: enemy.id,
    enemyHp: init.enemyHp,
    enemyMaxHp: init.enemyMaxHp,
    enemyShield: 0,
    enemyAttackProgressTicks: 0,
    enemyAbilityCooldowns: init.enemyAbilityCooldowns,
    enemyStatuses: [],
    activeBossPhaseIndex: -1,
    playerAttackProgressTicks: 0,
    playerShield: 0,
    playerStatuses: [],
    abilityCooldowns: {},
    resourceTickProgress: 0,
    autoAttackEnabled: character.combatState?.autoAttackEnabled ?? true,
    queuedAbilityId: null,
    usedOncePerCombatAbilityIds: [],
    kills: prevKills,
    deaths: prevDeaths,
    infiniteDungeonRun: infState,
    nextLogSeq: prevLogSeq,
    summaryLog: prevLog,
  };

  character.activeTask = {
    kind: 'dungeon',
    targetId: enemy.id,
    label: `Infinite Floor ${startFloor}${cfg.isBossFloor ? ' (Boss)' : ''}: ${registry.strings.t(enemy.nameKey)}`,
    progressTicks: 0,
    durationTicks: stats.attackIntervalTicks,
    cyclesCompleted: 0,
  };

  if (params.partyMemberIds && params.partyMemberIds.length > 0) {
    attachPartyMembersInPlace(state, character, params.partyMemberIds, true, registry, events);
  }

  appendCombatLog(
    character.combatState,
    character.id,
    state.account,
    state.totalTicks,
    'dungeon',
    character.name,
    `Entered Infinite Dungeon Floor ${startFloor} (${registry.strings.t(enemy.nameKey)})`,
    true
  );

  events.push({
    type: 'COMBAT_STARTED',
    characterId: character.id,
    regionId,
    enemyId: enemy.id,
  });
  return true;
}

function attachPartyMembersInPlace(
  state: SaveState,
  leader: CharacterState,
  rawMemberIds: string[],
  infiniteMode: boolean,
  registry: ContentRegistry,
  events: SimEvent[]
): string[] {
  const uniqueIds: string[] = [];
  for (const id of rawMemberIds) {
    if (uniqueIds.length >= MAX_PARTY_SIZE - 1) break;
    if (id === leader.id || uniqueIds.includes(id)) continue;
    const mChar = state.characters[id];
    const isLeadersPartyMember = Boolean(
      state.account.partyState &&
        state.account.partyState.active &&
        state.account.partyState.leaderId === leader.id &&
        state.account.partyState.members.some((m) => m.characterId === id && !m.standby)
    );
    if (!mChar || (mChar.partyPaused && !isLeadersPartyMember)) continue;
    uniqueIds.push(id);
  }
  if (uniqueIds.length === 0 || !leader.combatState) return [];

  const partyId = state.account.partyState?.id ?? `party_${state.totalTicks}_${leader.id}`;
  const partyStates: PartyMemberCombatState[] = [];
  for (const id of uniqueIds) {
    const mChar = state.characters[id];
    syncCharacterMaxHp(mChar, registry);
    if (mChar.hp <= 0) mChar.hp = mChar.maxHp;
    if (!mChar.pausedPartySnapshot) {
      mChar.pausedPartySnapshot = {
        partyId,
        pausedAtTick: state.totalTicks,
        activeTask: { ...mChar.activeTask },
      };
    }
    mChar.partyPaused = true;
    mChar.activeTask = {
      ...mChar.activeTask,
      pausedReason: 'PAUSED_IN_PARTY',
    };
    const role =
      state.account.partyState?.members.find((m) => m.characterId === mChar.id)?.role ??
      inferDefaultPartyRole(mChar, registry);
    partyStates.push({
      characterId: mChar.id,
      role,
      threat: role === 'tank' ? 100 : 10,
      hp: mChar.hp,
      maxHp: mChar.maxHp,
      shield: 0,
      attackProgressTicks: 0,
      abilityCooldowns: {},
      statuses: [],
      alive: true,
    });
  }
  leader.combatState.partyMembers = partyStates;
  syncPartyMemberStatesInPlace(state);
  events.push({
    type: 'PARTY_COMBAT_STARTED',
    leaderId: leader.id,
    memberIds: uniqueIds,
    infiniteMode,
  });
  return uniqueIds;
}

export interface PartyCombatLootDropOutcome {
  readonly routed: ReturnType<typeof routeItemWithSpillover>;
  readonly finalRarity: ItemTierId;
  readonly effectiveMemberWT: number;
  readonly recipientCharacterId?: string;
  readonly destinationStage: RolePriorityDestinationStage;
}

/**
 * Pure deterministic party/solo combat loot routing + per-member live WT clamp (v1.1.0 Part 5):
 * - Enforces per-member live drop WT clamp: `min(activeEncounterWT, member.account.highestUnlockedWT)`.
 * - Applies Role Priority lookup chain (`preferred class/role tag -> equipped loadout -> Shared Bank -> Leader Bag -> Overflow Stash`)
 *   with Activity Feed logging when `lootPolicy` is `'need_greed'` / `'role_priority'`.
 */
export function routePartyCombatLootDropOnDraft(params: {
  state: SaveState;
  leader: CharacterState;
  itemId: ContentId;
  rolledRarity: ItemTierId;
  quantity: number;
  encounterEffectiveWT: number;
  encounterSource: DropEncounterSource;
  bossTranscendentGateRoll?: number;
  forceTranscendent?: boolean;
  awakenedRequested?: boolean;
  registry?: ContentRegistry;
  events: SimEvent[];
  emitDetailed?: boolean;
}): PartyCombatLootDropOutcome {
  const {
    state,
    leader,
    itemId,
    rolledRarity,
    quantity,
    encounterEffectiveWT,
    encounterSource,
    bossTranscendentGateRoll,
    forceTranscendent,
    awakenedRequested,
    events,
    emitDetailed = false,
  } = params;
  const registry = params.registry ?? contentRegistry;
  const itemDef = registry.items.get(itemId);
  const party = state.account.partyState;
  const isActiveParty = Boolean(party && party.active && party.leaderId === leader.id);
  const lootPolicy = party?.lootPolicy ?? 'leader_bag';

  const accountHighestWT = getAccountHighestUnlockedWT(state.account);
  const clampForMemberWT = (memberHighestWT: number): { finalRarity: ItemTierId; effectiveMemberWT: number; awakened: boolean } => {
    const effectiveMemberWT = computeMemberEffectiveDropWT(encounterEffectiveWT, memberHighestWT);
    if (forceTranscendent) {
      return {
        finalRarity: getCanonicalRarityForItem(itemId, 'transcendent', itemDef),
        effectiveMemberWT,
        awakened: Boolean(awakenedRequested),
      };
    }
    if (itemDef?.fixedRarity) {
      return {
        finalRarity: getCanonicalRarityForItem(itemId, itemDef.fixedRarity, itemDef),
        effectiveMemberWT,
        awakened: false,
      };
    }
    const { itemTier, explicitCeiling } = getItemMaterialTierAndCeiling(itemId, registry);
    const clamped = clampItemRarityPipeline({
      rolledRarity,
      itemTier,
      effectiveWT: effectiveMemberWT,
      source: encounterSource,
      explicitTierMaxRarity: explicitCeiling,
      bossTranscendentGateRoll,
      awakeningRequested: Boolean(awakenedRequested),
    });
    return {
      finalRarity: getCanonicalRarityForItem(itemId, clamped.finalRarity, itemDef),
      effectiveMemberWT,
      awakened: clamped.awakeningApplied,
    };
  };

  const getMemberHighestWT = (charId: string | undefined): number => {
    if (!charId || !party) return accountHighestWT;
    const member = party.members.find((m) => m.characterId === charId);
    return typeof member?.accountHighestUnlockedWT === 'number'
      ? Math.max(1, Math.min(10, Math.floor(member.accountHighestUnlockedWT)))
      : accountHighestWT;
  };

  const itemDisplayName = itemDef ? registry.strings.t(itemDef.nameKey) : itemId;

  // Role Priority policy (`need_greed` / `role_priority`)
  if (isActiveParty && isRolePriorityLootPolicy(lootPolicy)) {
    const provisional = clampForMemberWT(accountHighestWT);
    const dest = resolveRolePriorityLootDestination({
      state,
      leader,
      itemId,
      tier: provisional.finalRarity,
      registry,
    });

    const recipientChar =
      (dest.targetCharacterId ? state.characters[dest.targetCharacterId] : undefined) ?? leader;
    const memberWT = getMemberHighestWT(dest.targetCharacterId ?? leader.id);
    const clamped = clampForMemberWT(memberWT);

    if (dest.stage === 'shared_bank') {
      const bankRes = addItemToContainerWithCap({
        items: state.sharedBank.items,
        spec: { itemId, tier: clamped.finalRarity, quantity, awakened: clamped.awakened || undefined },
        maxSlots: state.sharedBank.maxSlots,
        account: state.account,
        idPrefix: 'bank',
        registry,
      });
      let toOverflow = 0;
      if (bankRes.remainderQty > 0) {
        const ovRes = addItemToContainerWithCap({
          items: state.overflowStash,
          spec: { itemId, tier: clamped.finalRarity, quantity: bankRes.remainderQty, awakened: clamped.awakened || undefined },
          account: state.account,
          idPrefix: 'ovf',
          registry,
        });
        toOverflow = ovRes.addedQty;
      }
      appendActivityFeedEntry(
        state.account,
        `[Role Priority] ${quantity}× ${itemDisplayName} [${clamped.finalRarity}] -> ${toOverflow > 0 && bankRes.addedQty === 0 ? 'Overflow Stash' : dest.reason}`
      );
      return {
        routed: {
          toCarried: 0,
          toBank: bankRes.addedQty,
          toOverflow,
          autoSoldGold: 0,
          autoDiscarded: 0,
        },
        finalRarity: clamped.finalRarity,
        effectiveMemberWT: clamped.effectiveMemberWT,
        recipientCharacterId: leader.id,
        destinationStage: toOverflow > 0 && bankRes.addedQty === 0 ? 'overflow_stash' : 'shared_bank',
      };
    }

    if (dest.stage === 'overflow_stash') {
      const ovRes = addItemToContainerWithCap({
        items: state.overflowStash,
        spec: { itemId, tier: clamped.finalRarity, quantity, awakened: clamped.awakened || undefined },
        account: state.account,
        idPrefix: 'ovf',
        registry,
      });
      appendActivityFeedEntry(
        state.account,
        `[Role Priority] ${quantity}× ${itemDisplayName} [${clamped.finalRarity}] -> Overflow Stash (${dest.reason})`
      );
      return {
        routed: {
          toCarried: 0,
          toBank: 0,
          toOverflow: ovRes.addedQty,
          autoSoldGold: 0,
          autoDiscarded: 0,
        },
        finalRarity: clamped.finalRarity,
        effectiveMemberWT: clamped.effectiveMemberWT,
        recipientCharacterId: leader.id,
        destinationStage: 'overflow_stash',
      };
    }

    // Stage 1 (preferred_role_tag), Stage 2 (equipped_loadout), or Stage 4 (leader_bag)
    const routed = routeItemWithSpillover({
      state,
      character: recipientChar,
      spec: { itemId, tier: clamped.finalRarity, quantity, awakened: clamped.awakened || undefined },
      source: 'combat',
      registry,
      events,
      emitDetailed,
    });
    appendActivityFeedEntry(
      state.account,
      `[Role Priority] ${quantity}× ${itemDisplayName} [${clamped.finalRarity}] -> ${dest.reason}`
    );
    return {
      routed,
      finalRarity: clamped.finalRarity,
      effectiveMemberWT: clamped.effectiveMemberWT,
      recipientCharacterId: recipientChar.id,
      destinationStage: dest.stage,
    };
  }

  // Shared Bank policy
  if (isActiveParty && lootPolicy === 'shared_bank') {
    const clamped = clampForMemberWT(getMemberHighestWT(leader.id));
    const bankRes = addItemToContainerWithCap({
      items: state.sharedBank.items,
      spec: { itemId, tier: clamped.finalRarity, quantity, awakened: clamped.awakened || undefined },
      maxSlots: state.sharedBank.maxSlots,
      account: state.account,
      idPrefix: 'bank',
      registry,
    });
    if (bankRes.remainderQty === 0) {
      return {
        routed: {
          toCarried: 0,
          toBank: bankRes.addedQty,
          toOverflow: 0,
          autoSoldGold: 0,
          autoDiscarded: 0,
        },
        finalRarity: clamped.finalRarity,
        effectiveMemberWT: clamped.effectiveMemberWT,
        recipientCharacterId: leader.id,
        destinationStage: 'shared_bank',
      };
    }
    const remRouted = routeItemWithSpillover({
      state,
      character: leader,
      spec: { itemId, tier: clamped.finalRarity, quantity: bankRes.remainderQty, awakened: clamped.awakened || undefined },
      source: 'combat',
      registry,
      events,
      emitDetailed,
    });
    return {
      routed: {
        ...remRouted,
        toBank: remRouted.toBank + bankRes.addedQty,
      },
      finalRarity: clamped.finalRarity,
      effectiveMemberWT: clamped.effectiveMemberWT,
      recipientCharacterId: leader.id,
      destinationStage: 'shared_bank',
    };
  }

  // Default: Leader Bag (solo or leader_bag policy) with per-member WT clamp
  const clamped = clampForMemberWT(getMemberHighestWT(leader.id));
  const routed = routeItemWithSpillover({
    state,
    character: leader,
    spec: { itemId, tier: clamped.finalRarity, quantity, awakened: clamped.awakened || undefined },
    source: 'combat',
    registry,
    events,
    emitDetailed,
  });
  return {
    routed,
    finalRarity: clamped.finalRarity,
    effectiveMemberWT: clamped.effectiveMemberWT,
    recipientCharacterId: leader.id,
    destinationStage: 'leader_bag',
  };
}

/**
 * Next-tick single retry for party members skipped due to temporary zone-transition lock (v1.1.0 Part 5).
 * Runs in O(1) when no pending retries exist. Dead or locked-out members are NEVER auto-retried.
 */
export function tickPartyAutoFollowRetriesOnDraft(
  state: SaveState,
  registry: ContentRegistry,
  events: SimEvent[]
): number {
  const party = state.account.partyState;
  if (!party || !party.active || party.autoFollowLeader === false) return 0;
  const leader = state.characters[party.leaderId];
  const cs = leader?.combatState;
  if (!leader || !cs || (leader.activeTask.kind !== 'combat' && leader.activeTask.kind !== 'dungeon')) {
    return 0;
  }

  const existingIds = new Set<string>((cs.partyMembers ?? []).map((pm) => pm.characterId));
  const retryAttachIds: string[] = [];

  for (const m of party.members) {
    if (m.characterId === leader.id || m.standby) continue;
    if ((m.zoneTransitionLockTicks ?? 0) > 0) {
      m.zoneTransitionLockTicks = Math.max(0, (m.zoneTransitionLockTicks ?? 0) - 1);
    }
    if (!m.pendingAutoFollowRetry) continue;

    // Single retry attempt on the next tick — always clear the retry flag so it retries at most once
    m.pendingAutoFollowRetry = false;
    const ch = state.characters[m.characterId];
    if (!ch || existingIds.has(ch.id)) continue;

    if (ch.hp <= 0 || m.manualRedeployRequired) {
      m.autoFollowSkipReason = ch.hp <= 0 ? 'dead' : (m.autoFollowSkipReason ?? 'lockout');
      m.manualRedeployRequired = true;
      continue;
    }

    if ((m.zoneTransitionLockTicks ?? 0) > 0) {
      m.autoFollowSkipReason = 'zone_transition';
      appendActivityFeedEntry(
        state.account,
        `[Auto-Follow] Next-tick retry skipped ${ch.name}: zone-transition lock still active.`
      );
      continue;
    }

    m.autoFollowSkipReason = null;
    retryAttachIds.push(ch.id);
  }

  if (retryAttachIds.length === 0) return 0;

  const existing = cs.partyMembers ?? [];
  const partyId = party.id;
  let attachedCount = 0;
  for (const id of retryAttachIds) {
    if (existing.length >= MAX_PARTY_SIZE - 1) break;
    const mChar = state.characters[id];
    if (!mChar) continue;
    syncCharacterMaxHp(mChar, registry);
    if (!mChar.pausedPartySnapshot) {
      mChar.pausedPartySnapshot = {
        partyId,
        pausedAtTick: state.totalTicks,
        activeTask: { ...mChar.activeTask },
      };
    }
    mChar.partyPaused = true;
    mChar.activeTask = {
      ...mChar.activeTask,
      pausedReason: 'PAUSED_IN_PARTY',
    };
    const role =
      party.members.find((m) => m.characterId === mChar.id)?.role ??
      inferDefaultPartyRole(mChar, registry);
    existing.push({
      characterId: mChar.id,
      role,
      threat: role === 'tank' ? 100 : 10,
      hp: mChar.hp,
      maxHp: mChar.maxHp,
      shield: 0,
      attackProgressTicks: 0,
      abilityCooldowns: {},
      statuses: [],
      alive: true,
    });
    attachedCount += 1;
    appendActivityFeedEntry(
      state.account,
      `[Auto-Follow] Next-tick retry succeeded: ${mChar.name} joined ${leader.name}.`
    );
  }
  if (attachedCount > 0) {
    cs.partyMembers = existing;
    syncPartyMemberStatesInPlace(state);
    events.push({
      type: 'PARTY_COMBAT_STARTED',
      leaderId: leader.id,
      memberIds: retryAttachIds,
      infiniteMode: Boolean(cs.infiniteDungeonRun),
    });
  }
  return attachedCount;
}

/**
 * Explicit manual re-deploy for a member previously skipped due to death or lockout (v1.1.0 Part 5).
 */
export function redeployPartyMemberInCombatOnDraft(params: {
  state: SaveState;
  characterId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, characterId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const party = state.account.partyState;
  if (!party || !party.active) return false;
  const member = party.members.find((m) => m.characterId === characterId);
  const ch = state.characters[characterId];
  if (!member || !ch) return false;

  // Cannot re-deploy while an active lockout window has not yet expired
  if (typeof member.raidLockoutUntilTick === 'number' && state.totalTicks < member.raidLockoutUntilTick) {
    appendActivityFeedEntry(
      state.account,
      `[Auto-Follow] Manual re-deploy blocked for ${ch.name}: lockout still active.`
    );
    return false;
  }

  syncCharacterMaxHp(ch, registry);
  if (ch.hp <= 0) {
    ch.hp = ch.maxHp;
  }
  member.manualRedeployRequired = false;
  member.autoFollowSkipReason = null;
  member.pendingAutoFollowRetry = false;
  member.standby = false;

  const leader = state.characters[party.leaderId];
  const cs = leader?.combatState;
  if (
    leader &&
    cs &&
    ch.id !== leader.id &&
    (leader.activeTask.kind === 'combat' || leader.activeTask.kind === 'dungeon')
  ) {
    const existing = cs.partyMembers ?? [];
    if (!existing.some((pm) => pm.characterId === ch.id) && existing.length < MAX_PARTY_SIZE - 1) {
      if (!ch.pausedPartySnapshot) {
        ch.pausedPartySnapshot = {
          partyId: party.id,
          pausedAtTick: state.totalTicks,
          activeTask: { ...ch.activeTask },
        };
      }
      ch.partyPaused = true;
      ch.activeTask = {
        ...ch.activeTask,
        pausedReason: 'PAUSED_IN_PARTY',
      };
      existing.push({
        characterId: ch.id,
        role: member.role,
        threat: member.role === 'tank' ? 100 : 10,
        hp: ch.hp,
        maxHp: ch.maxHp,
        shield: 0,
        attackProgressTicks: 0,
        abilityCooldowns: {},
        statuses: [],
        alive: true,
      });
      cs.partyMembers = existing;
      events.push({
        type: 'PARTY_COMBAT_STARTED',
        leaderId: leader.id,
        memberIds: [ch.id],
        infiniteMode: Boolean(cs.infiniteDungeonRun),
      });
    }
  }

  syncPartyMemberStatesInPlace(state);
  appendActivityFeedEntry(
    state.account,
    `[Auto-Follow] Manually re-deployed ${ch.name} into active party.`
  );
  return true;
}

export function startPartyCombatOnDraft(params: {
  state: SaveState;
  leader: CharacterState;
  memberIds: string[];
  regionId?: ContentId;
  enemyId?: ContentId;
  infiniteStartFloor?: number;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, leader, memberIds, regionId, enemyId, infiniteStartFloor, events } = params;
  const registry = params.registry ?? contentRegistry;
  if (leader.partyPaused) return false;

  if (infiniteStartFloor !== undefined) {
    return startInfiniteDungeonOnDraft({
      state,
      character: leader,
      startFloor: infiniteStartFloor,
      partyMemberIds: memberIds,
      registry,
      events,
    });
  }

  if (!regionId || !enemyId) return false;
  const started = startCombatOnDraft({
    state,
    character: leader,
    regionId,
    enemyId,
    registry,
    events,
  });
  if (!started) return false;
  attachPartyMembersInPlace(state, leader, memberIds, false, registry, events);
  return true;
}

export const DEFAULT_DUEL_RULES: DuelRuleSet = {
  allowGear: true,
  allowAbilities: true,
  allowConsumables: false,
  maxTicks: 1200,
};

/**
 * Pure deterministic PvP-Lite arena duel between two saved characters on the same account.
 * Uses the same combat stats, triangle, abilities, and consumable mechanics in complete isolation:
 * ZERO rewards, ZERO death penalties, ZERO progression or inventory mutations on either character.
 */
export function runCharacterDuelOnDraft(params: {
  state: SaveState;
  challengerId: string;
  opponentId: string;
  rules?: Partial<DuelRuleSet>;
  registry?: ContentRegistry;
  events: SimEvent[];
}): DuelResult | null {
  const { state, challengerId, opponentId, events } = params;
  const registry = params.registry ?? contentRegistry;
  if (challengerId === opponentId) return null;
  const rawA = state.characters[challengerId];
  const rawB = state.characters[opponentId];
  if (!rawA || !rawB) return null;

  const rules: DuelRuleSet = {
    allowGear: params.rules?.allowGear ?? DEFAULT_DUEL_RULES.allowGear,
    allowAbilities: params.rules?.allowAbilities ?? DEFAULT_DUEL_RULES.allowAbilities,
    allowConsumables: params.rules?.allowConsumables ?? DEFAULT_DUEL_RULES.allowConsumables,
    maxTicks: Math.max(60, Math.min(3600, Math.floor(params.rules?.maxTicks ?? DEFAULT_DUEL_RULES.maxTicks))),
  };

  // Clone into isolated ephemeral fighters so ZERO real state is mutated
  const cloneFighter = (src: CharacterState) => {
    const clone: CharacterState = structuredClone(src);
    if (!rules.allowGear) {
      clone.equipment = {};
    }
    clone.combatState = undefined;
    const stats = computeCombatDerivedStats(clone, registry);
    clone.maxHp = stats.maxHp;
    clone.hp = stats.maxHp;
    const foods = rules.allowConsumables
      ? clone.inventory
          .filter((i) => {
            const def = registry.items.get(i.itemId);
            return def?.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
          })
          .map((i) => ({
            healHp: registry.items.get(i.itemId)?.consumeEffect?.healHp ?? 0,
            qty: i.quantity,
          }))
      : [];
    return {
      char: clone,
      stats,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      atkProg: 0,
      cooldowns: {} as Record<ContentId, number>,
      foods,
    };
  };

  const a = cloneFighter(rawA);
  const b = cloneFighter(rawB);
  // Fork PRNG without mutating state.rngState
  const duelRng: RngStateTuple = [
    state.rngState[0] ^ 0x9e3779b9,
    state.rngState[1] ^ 0x85ebca6b,
    state.rngState[2] ^ 0xc2b2ae35,
    state.rngState[3] ^ 0x27d4eb2f,
  ];

  const summaryLog: string[] = [
    `Duel started: ${a.char.name} (${a.maxHp} HP) vs ${b.char.name} (${b.maxHp} HP) [Gear:${rules.allowGear ? 'On' : 'Off'}, Abilities:${rules.allowAbilities ? 'On' : 'Off'}, Food:${rules.allowConsumables ? 'On' : 'Off'}]`,
  ];

  const step = 6;
  let elapsed = 0;

  const performTurn = (
    attacker: ReturnType<typeof cloneFighter>,
    defender: ReturnType<typeof cloneFighter>
  ) => {
    for (const k of Object.keys(attacker.cooldowns)) {
      const rem = attacker.cooldowns[k] - step;
      if (rem <= 0) delete attacker.cooldowns[k];
      else attacker.cooldowns[k] = rem;
    }
    attacker.atkProg += step;
    if (attacker.atkProg < attacker.stats.attackIntervalTicks) return;
    attacker.atkProg -= attacker.stats.attackIntervalTicks;

    let coeff = 1;
    let abName: string | null = null;
    if (rules.allowAbilities) {
      for (const abId of attacker.char.slottedAbilityIds) {
        if (!abId) continue;
        if ((attacker.cooldowns[abId] ?? 0) > 0) continue;
        const abDef = registry.abilities.get(abId);
        if (!abDef) continue;
        if (abDef.healCoeff && abDef.healCoeff > 0 && attacker.hp < attacker.maxHp * 0.6) {
          attacker.cooldowns[abId] = abDef.cooldownTicks;
          const heal = Math.max(1, Math.round(attacker.maxHp * abDef.healCoeff));
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
          if (summaryLog.length < 30) {
            summaryLog.push(`${attacker.char.name} casts ${registry.strings.t(abDef.nameKey)} (+${heal} HP)`);
          }
          return;
        }
        if (abDef.damageCoeff > 1) {
          attacker.cooldowns[abId] = abDef.cooldownTicks;
          coeff = abDef.damageCoeff;
          abName = registry.strings.t(abDef.nameKey);
          break;
        }
      }
    }

    const tri = getCombatTriangleModifiers(attacker.stats.combatStyle, defender.stats.combatStyle);
    const hitChance = Math.max(
      20,
      Math.min(98, attacker.stats.accuracy - defender.stats.evasion + tri.accuracyModPct)
    );
    if (nextFloatInPlace(duelRng) * 100 < hitChance) {
      const isCrit = nextFloatInPlace(duelRng) * 100 < attacker.stats.critChancePct;
      const blocked = nextFloatInPlace(duelRng) * 100 < defender.stats.blockPct;
      const baseDmg =
        attacker.stats.combatStyle === 'magic'
          ? 7 + Math.max(attacker.stats.magicPower, attacker.stats.attack) * 1.4
          : 6 + attacker.stats.attack * 0.65 + attacker.stats.strength * 0.8;
      const dmgType: DamageType = attacker.stats.combatStyle === 'magic' ? 'arcane' : 'physical';
      const armorMit = dmgType === 'physical' ? Math.max(0.35, 100 / (100 + defender.stats.armor * 2.2)) : 1;
      const dmg = Math.max(
        1,
        Math.round(
          baseDmg *
            coeff *
            (1 + attacker.stats.damageMultPct / 100) *
            tri.damageMult *
            (isCrit ? attacker.stats.critDamageMult : 1) *
            (blocked ? 0.5 : 1) *
            armorMit
        )
      );
      defender.hp = Math.max(0, defender.hp - dmg);
      if (summaryLog.length < 30) {
        summaryLog.push(
          `${attacker.char.name} ${abName ? `casts ${abName}` : 'hits'} ${defender.char.name} for ${dmg}${isCrit ? ' CRIT!' : ''}${blocked ? ' (Blocked)' : ''}`
        );
      }
      if (defender.hp > 0 && rules.allowConsumables && defender.hp < defender.maxHp * 0.45) {
        const food = defender.foods.find((f) => f.qty > 0);
        if (food) {
          food.qty -= 1;
          defender.hp = Math.min(defender.maxHp, defender.hp + food.healHp);
          if (summaryLog.length < 30) {
            summaryLog.push(`${defender.char.name} consumes ration (+${food.healHp} HP)`);
          }
        }
      }
    }
  };

  while (elapsed < rules.maxTicks && a.hp > 0 && b.hp > 0) {
    elapsed += step;
    performTurn(a, b);
    if (b.hp <= 0) break;
    performTurn(b, a);
  }

  let winnerId: string | null = null;
  if (a.hp > 0 && b.hp <= 0) winnerId = a.char.id;
  else if (b.hp > 0 && a.hp <= 0) winnerId = b.char.id;
  else if (a.hp / a.maxHp > b.hp / b.maxHp) winnerId = a.char.id;
  else if (b.hp / b.maxHp > a.hp / a.maxHp) winnerId = b.char.id;

  const winnerName =
    winnerId === a.char.id ? a.char.name : winnerId === b.char.id ? b.char.name : 'Draw';
  summaryLog.push(
    `Result: ${winnerName} after ${(elapsed / 10).toFixed(1)}s (${a.char.name}: ${a.hp}/${a.maxHp} HP, ${b.char.name}: ${b.hp}/${b.maxHp} HP). No rewards or penalties applied.`
  );

  const result: DuelResult = {
    challengerId: a.char.id,
    opponentId: b.char.id,
    winnerId,
    ticksElapsed: elapsed,
    challengerRemainingHp: a.hp,
    challengerMaxHp: a.maxHp,
    opponentRemainingHp: b.hp,
    opponentMaxHp: b.maxHp,
    rules,
    summaryLog,
  };

  state.account.lastDuelResult = result;
  events.push({
    type: 'DUEL_COMPLETED',
    challengerId: a.char.id,
    opponentId: b.char.id,
    winnerId,
    ticksElapsed: elapsed,
  });
  return result;
}

const ENEMY_TIER_SORT_RANK: Record<EnemyDef['tier'], number> = {
  common: 0,
  elite: 1,
  boss: 2,
  world_boss: 3,
};

/**
 * v1.0.3: Deterministic Hunting Grounds enemy sort:
 * 1) Level ascending
 * 2) Threat / archetype tier (common -> elite -> boss -> world_boss)
 * 3) Display name ascending, then canonical id ascending
 */
export function sortEnemiesForRegion(
  enemies: readonly EnemyDef[],
  registry: ContentRegistry = contentRegistry
): EnemyDef[] {
  return [...enemies].sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    const rankA = ENEMY_TIER_SORT_RANK[a.tier] ?? 0;
    const rankB = ENEMY_TIER_SORT_RANK[b.tier] ?? 0;
    if (rankA !== rankB) return rankA - rankB;
    const nameA = registry.strings.t(a.nameKey);
    const nameB = registry.strings.t(b.nameKey);
    const cmp = nameA.localeCompare(nameB);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });
}



