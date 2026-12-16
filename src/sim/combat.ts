import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import {
  EQUIP_SLOTS,
  autoEquipBestGearOnDraft,
  syncCharacterMaxHp,
} from './inventory';
import { AUTO_EQUIP_AUTOMATION_ID, routeItemWithSpillover } from './inventoryRules';
import { getTierRank } from './itemTiers';
import {
  computeRaceClassStatBonuses,
  getRacialRuleValue,
} from './raceClass';
import { recordQuestProgressOnDraft } from './quests';
import { nextFloatInPlace, nextIntInPlace } from './rng';
import { checkMilestonesForSkill } from './skills';
import { applyXpGainInPlace, xpForLevel } from './xp';
import type {
  AbilityDef,
  AccountState,
  ActiveStatusEffect,
  BossDef,
  CharacterState,
  CombatLogEntry,
  CombatLogKind,
  CombatRuntimeState,
  CombatStyle,
  ContentId,
  DamageType,
  DeathSeverityTier,
  DungeonDef,
  DungeonRoomDef,
  EnemyDef,
  ItemTierId,
  LootDropEntry,
  LootTableDef,
  RegionDef,
  ResourceId,
  RngStateTuple,
  SaveState,
  SettingsState,
  SimEvent,
  TickCount,
} from '../types/schema';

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

const COMBAT_SKILL_IDS = new Set(['attack', 'strength', 'defense', 'constitution']);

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
  registry: ContentRegistry = contentRegistry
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

  for (let i = 0; i < EQUIP_SLOTS.length; i++) {
    const slot = EQUIP_SLOTS[i];
    const inst = character.equipment[slot];
    if (!inst) continue;
    const itemDef = registry.items.get(inst.itemId);
    if (!itemDef) continue;
    if (inst.maxDurability && inst.maxDurability > 0 && (inst.durability ?? 0) <= 0) {
      continue;
    }
    const statMult = registry.itemTiers.get(inst.tier)?.statMult ?? 1;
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
  }

  const maxHp = 100 + Math.max(0, constitutionLv - 1) * 5 + bonusMaxHp + rcBonus.maxHp;
  const attack = attackLv + bonusAttack + rcBonus.attack;
  const strength = strengthLv + bonusStrength + rcBonus.strength;
  const defense = defenseLv + bonusDefense + rcBonus.defense;
  let armor = bonusArmor + rcBonus.armor;
  const magicPower = bonusMagic + rcBonus.magicPower;
  const luck = bonusLuck + rcBonus.luck;

  const weaponInst = character.equipment.weapon;
  const weaponDef = weaponInst ? registry.items.get(weaponInst.itemId) : undefined;
  const weaponBroken =
    !!weaponInst &&
    !!weaponInst.maxDurability &&
    weaponInst.maxDurability > 0 &&
    (weaponInst.durability ?? 0) <= 0;

  let combatStyle: CombatStyle =
    classDef?.category === 'magic' ? 'magic' : classDef?.category === 'ranged' ? 'ranged' : 'melee';
  if (weaponDef?.combatStyle && !weaponBroken) {
    combatStyle = weaponDef.combatStyle;
  }

  let accuracy = 65 + attack * 1.4 + rcBonus.accuracyPct + accuracyBonus;
  let evasion = 5 + defense * 0.7 + rcBonus.evasionPct + evasionBonus;
  let critChancePct = 5 + luck * 0.25 + rcBonus.critChancePct + critBonus;
  const critDamageMult = 1.5 + rcBonus.critDamageMult;
  let blockPct = rcBonus.blockPct;
  const cooldownReductionPct = rcBonus.cooldownReductionPct + cdrBonus;
  const lifestealPct = rcBonus.lifestealPct + lifestealBonus;
  let damageMultPct = 0;
  let attackIntervalTicks = weaponDef?.combatStyle === 'magic' || classDef?.category === 'magic' ? 12 : 18;
  let stunned = false;
  let stunImmune = false;

  const offhandInst = character.equipment.offhand;
  const offhandDef = offhandInst ? registry.items.get(offhandInst.itemId) : undefined;
  const offhandBroken =
    !!offhandInst &&
    !!offhandInst.maxDurability &&
    offhandInst.maxDurability > 0 &&
    (offhandInst.durability ?? 0) <= 0;
  if (offhandDef?.weaponClass === 'shield' && !offhandBroken) {
    blockPct += 10;
  }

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
      else if (m.stat === 'armor') armor += m.value * active.stacks;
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
    critChancePct: Math.max(0, Math.min(75, critChancePct)),
    critDamageMult,
    blockPct: Math.max(0, Math.min(60, blockPct)),
    armor: Math.max(0, armor),
    resistances,
    attackIntervalTicks,
    cooldownReductionPct: Math.max(0, Math.min(50, cooldownReductionPct)),
    lifestealPct: Math.max(0, Math.min(35, lifestealPct)),
    damageMultPct,
    stunned,
    effectiveAttackPower: Math.round(attack * 1.1 + strength * 1.25 + magicPower * 0.6),
    effectiveDefenseRating: Math.round(defense * 1.15 + armor * 1.0),
  };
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
  cs.summaryLog = dedupeAndCapCombatLog([entry, ...cs.summaryLog], MAX_COMBAT_LOG_ENTRIES);
}

function buildEnemyInitialState(enemy: EnemyDef): {
  enemyHp: number;
  enemyMaxHp: number;
  enemyAbilityCooldowns: Record<ContentId, TickCount>;
} {
  const cooldowns: Record<ContentId, TickCount> = {};
  for (const ab of enemy.abilities) {
    cooldowns[ab.abilityId] = ab.hiddenCooldownTicks;
  }
  return {
    enemyHp: enemy.maxHp,
    enemyMaxHp: enemy.maxHp,
    enemyAbilityCooldowns: cooldowns,
  };
}

function getEffectiveEnemyCombatProfile(
  enemy: EnemyDef,
  cs: CombatRuntimeState,
  charStats: CombatDerivedStats,
  registry: ContentRegistry
): {
  attackIntervalTicks: number;
  damageMult: number;
  armor: number;
  evasion: number;
  accuracy: number;
  stunned: boolean;
  magicVulnPct: number;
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

  return {
    attackIntervalTicks: Math.max(6, Math.round(interval / 6) * 6),
    damageMult: 1 + dmgPct / 100,
    armor: Math.max(0, armor),
    evasion: enemy.stats.evasion ?? 0,
    accuracy: 65 + (enemy.stats.accuracy ?? enemy.level * 2),
    stunned,
    magicVulnPct,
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
  registry: ContentRegistry
): ItemTierId {
  const minRank = getTierRank(tierRange[0], registry);
  const maxRank = getTierRank(tierRange[1], registry);
  if (maxRank <= minRank) return tierRange[0];
  const tiers = registry.itemTiers.all().filter((t) => t.rank >= minRank && t.rank <= maxRank);
  if (tiers.length === 0) return tierRange[0];
  const idx = nextIntInPlace(rng, 0, tiers.length - 1);
  return tiers[idx]?.id ?? tierRange[0];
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
}): number {
  const { state, table, lootMult, character, account, rng, registry, events, cs, currentTick, emitDetailed } =
    params;

  const baseGold = nextIntInPlace(rng, table.goldRange[0], table.goldRange[1]);
  const goldDropped = Math.max(1, Math.round(baseGold * lootMult));
  character.carriedGold += goldDropped;
  let droppedGearOrTool = false;

  const grantEntry = (entry: LootDropEntry) => {
    const rawQty =
      entry.minQty === entry.maxQty ? entry.minQty : nextIntInPlace(rng, entry.minQty, entry.maxQty);
    const qty = Math.max(1, Math.round(rawQty * Math.max(0.4, lootMult)));
    const tier = rollLootEntryTier(entry.tierRange, rng, registry);
    const routed = routeItemWithSpillover({
      state,
      character,
      spec: { itemId: entry.itemId, tier, quantity: qty },
      source: 'combat',
      registry,
      events,
      emitDetailed,
    });
    const itemDef = registry.items.get(entry.itemId);
    if (
      itemDef &&
      (itemDef.kind === 'equipment' || itemDef.kind === 'tool') &&
      (routed.toCarried > 0 || routed.toBank > 0)
    ) {
      droppedGearOrTool = true;
    }
    if (emitDetailed && routed.autoDiscarded === 0) {
      events.push({
        type: 'LOOT_DROPPED',
        characterId: character.id,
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

  if (
    droppedGearOrTool &&
    state.settings.autoEquipBestGearEnabled &&
    state.account.unlockedAutomationIds.includes(AUTO_EQUIP_AUTOMATION_ID)
  ) {
    autoEquipBestGearOnDraft({ state, character, registry, events });
  }

  return goldDropped;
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
  const totalSkillXp = Math.max(1, Math.round(enemy.xpReward * xpMult));
  const classXpBonusPct = getRacialRuleValue(character, 'crown_ambition', 'classXpPct', registry);
  const totalClassXp = Math.max(
    1,
    Math.round(enemy.classXpReward * xpMult * (1 + classXpBonusPct / 100))
  );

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
    const skillDef = registry.skills.get(skillId);
    if (!skillDef) continue;
    const xpPart = Math.max(1, Math.round(totalSkillXp * share));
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

  // Class XP
  if (classDef) {
    let cProg = character.classLevels[character.classId];
    if (!cProg) {
      cProg = { level: 1, xp: 0 };
      character.classLevels[character.classId] = cProg;
    }
    applyXpGainInPlace(cProg, totalClassXp, classDef.xpCurve);
    // Auto-unlock default first subclass at Lv 20 if none picked
    if (!character.subclassId && cProg.level >= (classDef.subclasses[0]?.unlockClassLevel ?? 20)) {
      character.subclassId = classDef.subclasses[0]?.id;
    }
  }

  return { xpAwarded: totalSkillXp, classXpAwarded: totalClassXp };
}

export function resolveDeathSeverity(
  rolledTier: DeathSeverityTier,
  isOffline: boolean
): DeathSeverityTier {
  if (!isOffline) {
    return rolledTier;
  }
  // Offline policy: block 'catastrophic' and shift rolled severity down 1 step, floored at 'minor'
  const idx = DEATH_SEVERITY_ORDER.indexOf(rolledTier);
  const shiftedIdx = Math.max(0, idx - 1);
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
  const severityTier = resolveDeathSeverity(rolledTier, isOffline);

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

  // 1. Gear durability damage + destruction at 0 durability
  const brokenSlots: string[] = [];
  for (const slot of EQUIP_SLOTS) {
    const inst = character.equipment[slot];
    if (!inst || !inst.maxDurability || inst.maxDurability <= 0) continue;
    const dmg = Math.max(1, Math.round(inst.maxDurability * cfg.durabilityLossPct));
    const nextDur = Math.max(0, (inst.durability ?? inst.maxDurability) - dmg);
    inst.durability = nextDur;
    if (nextDur <= 0) {
      character.equipment[slot] = null;
      brokenSlots.push(slot);
    }
  }

  // 2. Tiered Level Loss (Combat skills weighted 3x, floored at Lv 1)
  const levelBudget = nextIntInPlace(rng, cfg.levelRange[0], cfg.levelRange[1]);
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
    character.carriedGold > 0 ? Math.max(1, Math.floor(character.carriedGold * cfg.goldLossPct)) : 0;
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
      const init = buildEnemyInitialState(firstEnemy);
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
  const region = registry.regions.get(regionId);
  const enemy = registry.enemies.get(enemyId);
  if (!region || !enemy) return false;
  if (!region.enemyIds.includes(enemyId)) return false;

  character.currentRegionId = regionId;
  syncCharacterMaxHp(character, registry);
  if (character.hp <= 0) character.hp = character.maxHp;

  const init = buildEnemyInitialState(enemy);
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
  registry: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, dungeonId, registry, events } = params;
  const dungeon = registry.dungeons.get(dungeonId);
  if (!dungeon) return false;
  const entryRoom = dungeon.rooms[dungeon.entryRoomId];
  if (!entryRoom) return false;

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
      currentRoomId: dungeon.entryRoomId,
      visitedRoomIds: [],
      clearedRoomIds: [],
      enemyQueue: [],
      awaitingBranchChoice: false,
      completed: false,
    },
    nextLogSeq: prevLogSeq,
    summaryLog: prevLog,
  };

  character.combatState = cs;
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
}): boolean {
  const { character, slotIndex, abilityId, registry } = params;
  if (slotIndex < 0 || slotIndex >= 4) return false;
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
  if (classLv < abDef.unlockClassLevel) return false;

  character.slottedAbilityIds[slotIndex] = abilityId;
  return true;
}

function executePlayerAbilityInCombat(params: {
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
  const { ability, character, account, cs, enemy, rng, registry, events, currentTick, emitDetailed } =
    params;

  if ((cs.abilityCooldowns[ability.id] ?? 0) > 0) return false;
  if (
    ability.id === 'ab_valeri_adapt' &&
    cs.usedOncePerCombatAbilityIds?.includes(ability.id)
  ) {
    return false;
  }
  const stats = computeCombatDerivedStats(character, registry);
  if (stats.stunned) return false;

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

  if (ability.id === 'ab_valeri_adapt') {
    cs.usedOncePerCombatAbilityIds = [
      ...(cs.usedOncePerCombatAbilityIds ?? []),
      ability.id,
    ];
  }

  const cdrScale = Math.max(0.5, 1 - stats.cooldownReductionPct / 100);
  cs.abilityCooldowns[ability.id] = Math.max(10, Math.round((ability.cooldownTicks * cdrScale) / 10) * 10);

  let dmgDealt = 0;
  let healed = 0;

  if (ability.healCoeff && ability.healCoeff > 0) {
    healed = Math.max(1, Math.round(stats.maxHp * ability.healCoeff));
    character.hp = Math.min(stats.maxHp, character.hp + healed);
  }

  if (ability.damageCoeff > 0 && ability.targeting !== 'self') {
    const eProfile = getEffectiveEnemyCombatProfile(enemy, cs, stats, registry);
    const tri = getCombatTriangleModifiers(stats.combatStyle, enemy.combatStyle);
    const rawStat =
      stats.combatStyle === 'magic'
        ? Math.max(stats.magicPower, stats.attack) * 1.45
        : stats.attack * 0.7 + stats.strength * 0.85;
    const isCrit = nextFloatInPlace(rng) * 100 < stats.critChancePct;
    const critMult = isCrit ? stats.critDamageMult : 1;
    const dmgType: DamageType = ability.damageType ?? (stats.combatStyle === 'magic' ? 'arcane' : 'physical');
    const enemyResist = enemy.resistances[dmgType] ?? 0;
    const magicBonus =
      stats.combatStyle === 'magic' || dmgType !== 'physical'
        ? 1 + eProfile.magicVulnPct / 100
        : 1;
    const mitigation =
      dmgType === 'physical' ? Math.max(0.35, 100 / (100 + eProfile.armor * 2.5)) : 1;

    const rawDamage =
      (8 + rawStat) *
      ability.damageCoeff *
      (1 + stats.damageMultPct / 100) *
      tri.damageMult *
      critMult *
      magicBonus *
      mitigation *
      Math.max(0.2, 1 - enemyResist / 100);

    dmgDealt = Math.max(1, Math.round(rawDamage));
    if (cs.enemyShield > 0) {
      const absorbed = Math.min(cs.enemyShield, dmgDealt);
      cs.enemyShield -= absorbed;
      dmgDealt -= absorbed;
    }
    cs.enemyHp = Math.max(0, cs.enemyHp - dmgDealt);
  }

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
  if (!character.slottedAbilityIds.includes(abilityId)) return false;

  const ability = registry.abilities.get(abilityId);
  const enemy = registry.enemies.get(cs.enemyId);
  if (!ability || !enemy) return false;

  const fired = executePlayerAbilityInCombat({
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
  const region = registry.regions.get(cs.regionId);
  const xpMult = region?.xpMult ?? 1;
  const lootMult = region?.lootMult ?? 1;

  cs.kills += 1;
  character.activeTask.cyclesCompleted += 1;

  const { xpAwarded, classXpAwarded } = awardCombatKillXp({
    character,
    account: state.account,
    enemy,
    xpMult,
    registry,
    events,
  });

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

  recordQuestProgressOnDraft({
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
          const init = buildEnemyInitialState(nextEnemy);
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
          });
        }
        run.completed = true;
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

  // Open-world hunting respawn
  const init = buildEnemyInitialState(enemy);
  cs.enemyHp = init.enemyHp;
  cs.enemyMaxHp = init.enemyMaxHp;
  cs.enemyShield = 0;
  cs.enemyAttackProgressTicks = 0;
  cs.enemyAbilityCooldowns = init.enemyAbilityCooldowns;
  cs.enemyStatuses = [];
  cs.activeBossPhaseIndex = -1;
  cs.usedOncePerCombatAbilityIds = [];
}

export function getNextCombatEventDelta(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  const cs = character.combatState;
  if (!cs) return Infinity;
  if (cs.dungeonRun?.awaitingBranchChoice) return Infinity;

  const enemy = registry.enemies.get(cs.enemyId);
  if (!enemy) return Infinity;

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

  for (const ab of eProfile.unlockedBossAbilities) {
    const cd = cs.enemyAbilityCooldowns[ab.abilityId] ?? 0;
    if (cd > 0 && cd < minDelta) minDelta = cd;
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

  const idx = character.inventory.findIndex((inst) => {
    const def = registry.items.get(inst.itemId);
    return def?.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
  });
  if (idx < 0) return;

  const inst = character.inventory[idx];
  const def = registry.items.get(inst.itemId)!;
  const heal = def.consumeEffect?.healHp ?? 0;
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
  const region = registry.regions.get(cs.regionId);
  if (!enemy || !region) {
    character.activeTask = {
      kind: 'idle',
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    };
    return;
  }

  // 1. Cooldowns tick down
  for (const abId of Object.keys(cs.abilityCooldowns)) {
    const rem = (cs.abilityCooldowns[abId] ?? 0) - step;
    if (rem <= 0) delete cs.abilityCooldowns[abId];
    else cs.abilityCooldowns[abId] = rem;
  }
  for (const abId of Object.keys(cs.enemyAbilityCooldowns)) {
    cs.enemyAbilityCooldowns[abId] = Math.max(0, (cs.enemyAbilityCooldowns[abId] ?? 0) - step);
  }

  // 2. Resource Regen every 10 ticks
  cs.resourceTickProgress += step;
  if (cs.resourceTickProgress >= 10) {
    cs.resourceTickProgress -= 10;
    const classDef = registry.classes.get(character.classId);
    const resIds = classDef?.resources ?? ['stamina', 'resolve'];
    for (const rId of resIds) {
      const def = registry.resources.get(rId);
      if (!def) continue;
      const cur = character.resources[rId] ?? 0;
      character.resources[rId] = Math.min(def.maxBase, cur + def.regenPer10Ticks);
    }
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
    if (se.remainingTicks <= 0) {
      if (def?.kind === 'shield') cs.playerShield = 0;
      cs.playerStatuses.splice(i, 1);
    }
  }

  // 4. Player Auto-Attack
  const eProfile = getEffectiveEnemyCombatProfile(enemy, cs, stats, registry);
  character.activeTask.durationTicks = stats.attackIntervalTicks;

  if (!stats.stunned && cs.autoAttackEnabled) {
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
      if (nextFloatInPlace(rng) * 100 < hitChance) {
        const isCrit = nextFloatInPlace(rng) * 100 < stats.critChancePct;
        const critMult = isCrit ? stats.critDamageMult : 1;
        const baseDmg =
          stats.combatStyle === 'magic'
            ? 7 + Math.max(stats.magicPower, stats.attack) * 1.4
            : 6 + stats.attack * 0.65 + stats.strength * 0.8;
        const dmgType: DamageType = stats.combatStyle === 'magic' ? 'arcane' : 'physical';
        const enemyResist = enemy.resistances[dmgType] ?? 0;
        const magicVulnMult =
          stats.combatStyle === 'magic' ? 1 + eProfile.magicVulnPct / 100 : 1;
        const armorMit =
          dmgType === 'physical' ? Math.max(0.35, 100 / (100 + eProfile.armor * 2.5)) : 1;
        let dmg = Math.max(
          1,
          Math.round(
            baseDmg *
              (1 + stats.damageMultPct / 100) *
              tri.damageMult *
              critMult *
              magicVulnMult *
              armorMit *
              Math.max(0.2, 1 - enemyResist / 100)
          )
        );
        if (cs.enemyShield > 0) {
          const abs = Math.min(cs.enemyShield, dmg);
          cs.enemyShield -= abs;
          dmg -= abs;
        }
        cs.enemyHp = Math.max(0, cs.enemyHp - dmg);
        if (stats.lifestealPct > 0 && dmg > 0) {
          const leech = Math.max(1, Math.round((dmg * stats.lifestealPct) / 100));
          character.hp = Math.min(stats.maxHp, character.hp + leech);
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
          const pMit = dmgType === 'physical' ? Math.max(0.35, 100 / (100 + stats.armor * 2.2)) : 1;
          let abDmg = Math.max(
            1,
            Math.round(
              enemyRaw *
                abDef.damageCoeff *
                eProfile.damageMult *
                tri.damageMult *
                pMit *
                Math.max(0.2, 1 - pResist / 100)
            )
          );
          if (cs.playerShield > 0) {
            const abs = Math.min(cs.playerShield, abDmg);
            cs.playerShield -= abs;
            abDmg -= abs;
          }
          character.hp = Math.max(0, character.hp - abDmg);
          if (abDef.appliesStatus) {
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
          const pMit = dmgType === 'physical' ? Math.max(0.35, 100 / (100 + stats.armor * 2.2)) : 1;
          let eDmg = Math.max(
            1,
            Math.round(
              enemyRaw *
                eProfile.damageMult *
                tri.damageMult *
                (blocked ? 0.45 : 1) *
                pMit *
                Math.max(0.2, 1 - pResist / 100)
            )
          );
          if (cs.playerShield > 0) {
            const abs = Math.min(cs.playerShield, eDmg);
            cs.playerShield -= abs;
            eDmg -= abs;
          }
          character.hp = Math.max(0, character.hp - eDmg);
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

  // 6. Auto-Eat check before death check if HP low but > 0
  if (character.hp > 0) {
    tryAutoEatFood(character, state.account, state.settings, cs, registry, events, currentTick, emitDetailed);
  }

  // 7. Player Death Check
  if (character.hp <= 0) {
    cs.deaths += 1;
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
    // Respawn safely and halt combat cleanly
    syncCharacterMaxHp(character, registry);
    character.hp = character.maxHp;
    cs.playerStatuses = [];
    cs.enemyStatuses = [];
    cs.playerShield = 0;
    cs.dungeonRun = undefined;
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
  const region = registry.regions.get(cs.regionId);
  if (!enemy || !region) return;

  const scaledKills = killsInEpoch * extraEpochs;
  cs.kills += scaledKills;
  character.activeTask.cyclesCompleted += scaledKills;

  const xpMult = region.xpMult ?? 1;
  const lootMult = region.lootMult ?? 1;
  const totalSkillXp = Math.max(1, Math.round(enemy.xpReward * xpMult)) * scaledKills;
  const classXpBonusPct = getRacialRuleValue(character, 'crown_ambition', 'classXpPct', registry);
  const totalClassXp =
    Math.max(1, Math.round(enemy.classXpReward * xpMult * (1 + classXpBonusPct / 100))) *
    scaledKills;

  recordQuestProgressOnDraft({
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
    const skillDef = registry.skills.get(skillId);
    if (!skillDef) continue;
    const xpPart = Math.max(1, Math.round(totalSkillXp * share));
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
      checkMilestonesForSkill(skillId, res.newLevel, state.account, registry, events);
    }
  }

  if (classDef) {
    let cProg = character.classLevels[character.classId];
    if (!cProg) {
      cProg = { level: 1, xp: 0 };
      character.classLevels[character.classId] = cProg;
    }
    applyXpGainInPlace(cProg, totalClassXp, classDef.xpCurve);
    if (!character.subclassId && cProg.level >= (classDef.subclasses[0]?.unlockClassLevel ?? 20)) {
      character.subclassId = classDef.subclasses[0]?.id;
    }
  }

  const lt = registry.lootTables.get(enemy.lootTableId);
  let goldGain = 0;
  if (lt) {
    const avgGold = (lt.goldRange[0] + lt.goldRange[1]) * 0.5;
    goldGain = Math.max(1, Math.round(avgGold * lootMult)) * scaledKills;
    character.carriedGold += goldGain;

    for (const fd of lt.fixedDrops) {
      const def = registry.items.get(fd.itemId);
      const avgQty = (fd.minQty + fd.maxQty) * 0.5 * fd.weightOrChance * Math.max(0.4, lootMult);
      const totalQty =
        def?.stackable === false
          ? Math.min(20, Math.max(1, Math.round(avgQty)))
          : Math.max(1, Math.round(avgQty * scaledKills));
      routeItemWithSpillover({
        state,
        character,
        spec: { itemId: fd.itemId, tier: fd.tierRange[0], quantity: totalQty },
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
              const tier = rollLootEntryTier(rd.tierRange, rng, registry);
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
              routeItemWithSpillover({
                state,
                character,
                spec: { itemId: rd.itemId, tier: rd.tierRange[0], quantity: totalQty },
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

