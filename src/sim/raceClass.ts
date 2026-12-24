import {
  buildRaceClassSynergies,
  type RaceClassSynergyDef,
} from '../content/races/synergyMatrix';
import {
  checkUnlockCondition,
  contentRegistry,
  type ContentRegistry,
} from '../registry/contentRegistry';
import type {
  CharacterState,
  ClassDef,
  ContentId,
  DamageType,
  ResourceId,
  WorldState,
} from '../types/schema';

export type { RaceClassSynergyDef };

export interface RaceClassStatSummary {
  maxHp: number;
  attack: number;
  strength: number;
  defense: number;
  armor: number;
  magicPower: number;
  luck: number;
  accuracyPct: number;
  evasionPct: number;
  critChancePct: number;
  critDamageMult: number;
  blockPct: number;
  cooldownReductionPct: number;
  lifestealPct: number;
  resistances: Partial<Record<DamageType, number>>;
}

export interface RaceClassSkillBonus {
  xpPct: number;
  yieldPct: number;
  qsBonus: number;
  racialQsBonus: number;
  classQsBonus: number;
}

export const STARTER_CLASS_IDS: readonly ContentId[] = [
  'warrior',
  'mage',
  'guardian',
  'ranger',
  'cleric',
  'assassin',
];

export const RACE_CLASS_SYNERGIES: Record<string, RaceClassSynergyDef> = buildRaceClassSynergies();

export function getRaceClassSynergy(
  raceId: ContentId,
  classId: ContentId
): RaceClassSynergyDef | undefined {
  return RACE_CLASS_SYNERGIES[`${raceId}:${classId}`];
}

export function getDefaultResourcesForClass(
  classId: ContentId,
  registry: ContentRegistry = contentRegistry
): Partial<Record<ResourceId, number>> {
  const cls = registry.classes.get(classId);
  const resIds = cls?.resources ?? (classId === 'mage' ? ['mana'] : ['stamina', 'resolve']);
  const out: Partial<Record<ResourceId, number>> = {};
  for (const rId of resIds) {
    const def = registry.resources.get(rId);
    const maxBase = def?.maxBase ?? 100;
    const startsLow = rId === 'resolve' || rId === 'rage' || rId === 'momentum' || rId === 'charge';
    out[rId] = startsLow ? Math.round(maxBase * 0.3) : maxBase;
  }
  return out;
}

export const MAX_SLOTTED_ABILITIES = 8;

export function getDefaultSlottedAbilitiesForClass(
  classId: ContentId,
  registry: ContentRegistry = contentRegistry
): (ContentId | null)[] {
  const cls = registry.classes.get(classId);
  const core = cls?.coreAbilityIds ?? [];
  const bar: (ContentId | null)[] = [];
  for (let i = 0; i < MAX_SLOTTED_ABILITIES; i++) {
    bar.push(core[i] ?? null);
  }
  return bar;
}

export function getStarterKitForClass(
  classId: ContentId
): { itemId: ContentId; quantity: number }[] {
  if (classId === 'mage') {
    return [
      { itemId: 'item_apprentice_wand', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (classId === 'ranger' || classId === 'beastmaster') {
    return [
      { itemId: 'item_birch_shortbow', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (classId === 'marksman' || classId === 'artificer') {
    return [
      { itemId: 'item_birch_crossbow', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (classId === 'lancer') {
    return [
      { itemId: 'item_copper_spear', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (classId === 'guardian' || classId === 'paladin') {
    return [
      { itemId: 'item_copper_blade', quantity: 1 },
      { itemId: 'item_wooden_buckler', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (classId === 'cleric') {
    return [
      { itemId: 'item_birch_staff', quantity: 1 },
      { itemId: 'item_wooden_buckler', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (
    classId === 'assassin' ||
    classId === 'duelist' ||
    classId === 'berserker' ||
    classId === 'spellblade' ||
    classId === 'bard'
  ) {
    return [
      { itemId: 'item_copper_blade', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  if (
    classId === 'warlock' ||
    classId === 'necromancer' ||
    classId === 'druid' ||
    classId === 'shaman' ||
    classId === 'monk'
  ) {
    return [
      { itemId: 'item_birch_staff', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  return [
    { itemId: 'item_copper_blade', quantity: 1 },
    { itemId: 'item_wooden_buckler', quantity: 1 },
    { itemId: 'item_hearth_ration', quantity: 2 },
  ];
}

export function isClassEarnedByProgression(
  classDef: ClassDef,
  character: CharacterState,
  world: WorldState
): boolean {
  if (classDef.isStarter || classDef.unlockConditions.length === 0) return true;
  if (character.completedQuestIds.includes(`quest_class_trial_${classDef.id}`)) return true;
  return classDef.unlockConditions.every((cond) => checkUnlockCondition(cond, character, world));
}

export function formatClassUnlockRequirement(
  classDef: ClassDef,
  registry: ContentRegistry = contentRegistry
): string {
  if (classDef.isStarter || classDef.unlockConditions.length === 0) return 'Starter Class';
  const condText = classDef.unlockConditions
    .map((c) => {
      if (c.type === 'skill_level' && c.targetId) {
        const sk = registry.skills.get(c.targetId);
        return `${sk ? registry.strings.t(sk.nameKey) : c.targetId} Lv ${c.amount}`;
      }
      if (c.type === 'class_level') return `Class Lv ${c.amount}`;
      if (c.type === 'quest_complete' && c.targetId) {
        const q = registry.quests.get(c.targetId);
        return `Quest "${q ? registry.strings.t(q.nameKey) : c.targetId}"`;
      }
      return `${c.type} ${c.amount}`;
    })
    .join(' & ');
  const trialQuest = registry.quests.get(`quest_class_trial_${classDef.id}`);
  if (trialQuest) {
    return `${condText} OR Quest "${registry.strings.t(trialQuest.nameKey)}"`;
  }
  return condText;
}

export function getRacialRuleValue(
  character: CharacterState,
  specialRuleKey: string,
  statName: string,
  registry: ContentRegistry = contentRegistry
): number {
  const raceDef = registry.races.get(character.raceId);
  if (!raceDef) return 0;
  let total = 0;
  for (const p of raceDef.passives) {
    if (p.specialRuleKey !== specialRuleKey) continue;
    for (const mod of p.modifiers) {
      if (mod.stat === statName && mod.op === 'add') {
        total += mod.value;
      }
    }
  }
  return total;
}

export function hasRacialRule(
  character: CharacterState,
  specialRuleKey: string,
  registry: ContentRegistry = contentRegistry
): boolean {
  const raceDef = registry.races.get(character.raceId);
  if (!raceDef) return false;
  return raceDef.passives.some((p) => p.specialRuleKey === specialRuleKey);
}

const masterSmithCache = new WeakMap<ContentRegistry, Map<ContentId, number>>();

export function getDweorgMasterSmithUpgradeChance(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  let map = masterSmithCache.get(registry);
  if (!map) {
    map = new Map();
    masterSmithCache.set(registry, map);
  }
  const cached = map.get(character.raceId);
  if (cached !== undefined) return cached;
  const raceDef = registry.races.get(character.raceId);
  const val = raceDef?.passives.some((p) => p.specialRuleKey === 'master_smith') ? 0.12 : 0;
  map.set(character.raceId, val);
  return val;
}

export function computeRaceClassStatBonuses(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): RaceClassStatSummary {
  const summary: RaceClassStatSummary = {
    maxHp: 0,
    attack: 0,
    strength: 0,
    defense: 0,
    armor: 0,
    magicPower: 0,
    luck: 0,
    accuracyPct: 0,
    evasionPct: 0,
    critChancePct: 0,
    critDamageMult: 0,
    blockPct: 0,
    cooldownReductionPct: 0,
    lifestealPct: 0,
    resistances: {},
  };

  const applyMod = (stat: string, value: number) => {
    switch (stat) {
      case 'maxHp':
        summary.maxHp += value;
        break;
      case 'attack':
        summary.attack += value;
        break;
      case 'strength':
        summary.strength += value;
        break;
      case 'defense':
        summary.defense += value;
        break;
      case 'armor':
        summary.armor += value;
        break;
      case 'magicPower':
        summary.magicPower += value;
        break;
      case 'luck':
        summary.luck += value;
        break;
      case 'agility':
        summary.evasionPct += value * 1.5;
        summary.attack += Math.round(value * 0.5);
        break;
      case 'intelligence':
        summary.magicPower += value * 2;
        break;
      case 'constitution':
        summary.maxHp += value * 5;
        break;
      case 'perception':
        summary.accuracyPct += value * 2;
        break;
      case 'charisma':
        summary.luck += value;
        break;
      case 'accuracyPct':
        summary.accuracyPct += value;
        break;
      case 'evasionPct':
        summary.evasionPct += value;
        break;
      case 'critChancePct':
        summary.critChancePct += value;
        break;
      case 'critDamageMult':
        summary.critDamageMult += value;
        break;
      case 'blockPct':
        summary.blockPct += value;
        break;
      case 'cooldownReductionPct':
        summary.cooldownReductionPct += value;
        break;
      case 'lifestealPct':
        summary.lifestealPct += value;
        break;
      case 'poisonResist':
        summary.resistances.poison = (summary.resistances.poison ?? 0) + value;
        break;
      case 'arcaneResist':
        summary.resistances.arcane = (summary.resistances.arcane ?? 0) + value;
        break;
      case 'fireResist':
        summary.resistances.fire = (summary.resistances.fire ?? 0) + value;
        break;
      case 'iceResist':
        summary.resistances.ice = (summary.resistances.ice ?? 0) + value;
        break;
      case 'lightningResist':
        summary.resistances.lightning = (summary.resistances.lightning ?? 0) + value;
        break;
      case 'shadowResist':
        summary.resistances.shadow = (summary.resistances.shadow ?? 0) + value;
        break;
      case 'holyResist':
        summary.resistances.holy = (summary.resistances.holy ?? 0) + value;
        break;
      case 'physicalResist':
        summary.resistances.physical = (summary.resistances.physical ?? 0) + value;
        break;
    }
  };

  const raceDef = registry.races.get(character.raceId);
  if (raceDef) {
    for (const stat in raceDef.attributeMods) {
      applyMod(stat, raceDef.attributeMods[stat]);
    }
    // Apply Part 3A racial passive combat stat hooks (Valeri/Dweorg already fold stats into attributeMods)
    if (character.raceId !== 'valeri' && character.raceId !== 'dweorg') {
      for (const p of raceDef.passives) {
        for (const mod of p.modifiers) {
          if (mod.op !== 'add') continue;
          if (mod.stat === 'scaleArmorPerCon') {
            const conLv = character.skills.constitution?.level ?? 1;
            summary.armor += Math.max(1, Math.round(conLv * mod.value));
          } else if (mod.stat === 'chosenElementResistPct') {
            if (p.specialRuleKey === 'elemental_blood') {
              const elem: DamageType = character.racialChoice?.drakoniElement ?? 'fire';
              summary.resistances[elem] = (summary.resistances[elem] ?? 0) + mod.value;
            } else if (p.specialRuleKey === 'vaelborn_resist') {
              const elem: DamageType = character.racialChoice?.vaelbornResist ?? 'shadow';
              summary.resistances[elem] = (summary.resistances[elem] ?? 0) + mod.value;
            }
          } else if (mod.stat === 'waterConstitutionBonus') {
            const reg = registry.regions.get(character.currentRegionId);
            const isWater =
              reg?.biome?.includes('water') ||
              reg?.biome?.includes('coast') ||
              reg?.biome?.includes('sea') ||
              reg?.tags?.includes('aquatic');
            if (isWater) {
              summary.maxHp += mod.value * 5;
            }
          } else {
            applyMod(mod.stat, mod.value);
          }
        }
      }
      // Ironbound Modular Frame core module choice
      if (character.raceId === 'ironbound') {
        const core = character.racialChoice?.ironboundCore ?? 'plating';
        if (core === 'plating') summary.armor += 6;
        else if (core === 'servo') summary.accuracyPct += 6;
        else if (core === 'arcane_core') summary.magicPower += 8;
      }
    }
  }

  const classDef = registry.classes.get(character.classId);
  if (classDef) {
    for (const mod of classDef.passiveModifiers) {
      if (mod.op === 'add') {
        applyMod(mod.stat, mod.value);
      }
    }
    if (character.subclassId) {
      const sub = classDef.subclasses.find((s) => s.id === character.subclassId);
      const classLv = character.classLevels[character.classId]?.level ?? 1;
      if (sub && classLv >= sub.unlockClassLevel) {
        for (const mod of sub.passiveModifiers) {
          if (mod.op === 'add') {
            applyMod(mod.stat, mod.value);
          }
        }
      }
    }
  }

  const synergy = getRaceClassSynergy(character.raceId, character.classId);
  if (synergy) {
    for (const [stat, val] of Object.entries(synergy.statMods)) {
      if (val) applyMod(stat, val);
    }
  }

  return summary;
}

const raceClassSkillBonusCache = new WeakMap<
  ContentRegistry,
  Map<ContentId, Map<ContentId, Map<ContentId, RaceClassSkillBonus>>>
>();
let lastRcReg: ContentRegistry | undefined;
let lastRcRace: ContentId | undefined;
let lastRcClass: ContentId | undefined;
let lastRcBySkill: Map<ContentId, RaceClassSkillBonus> | undefined;

export function computeRaceClassSkillBonuses(
  character: CharacterState,
  skillId: ContentId,
  registry: ContentRegistry = contentRegistry
): RaceClassSkillBonus {
  const raceId = character.raceId;
  const classId = character.classId;
  let bySkill: Map<ContentId, RaceClassSkillBonus> | undefined;

  if (
    registry === lastRcReg &&
    raceId === lastRcRace &&
    classId === lastRcClass &&
    lastRcBySkill !== undefined
  ) {
    bySkill = lastRcBySkill;
  } else {
    let byRace = raceClassSkillBonusCache.get(registry);
    if (!byRace) {
      byRace = new Map();
      raceClassSkillBonusCache.set(registry, byRace);
    }
    let byClass = byRace.get(raceId);
    if (!byClass) {
      byClass = new Map();
      byRace.set(raceId, byClass);
    }
    bySkill = byClass.get(classId);
    if (!bySkill) {
      bySkill = new Map();
      byClass.set(classId, bySkill);
    }
    lastRcReg = registry;
    lastRcRace = raceId;
    lastRcClass = classId;
    lastRcBySkill = bySkill;
  }

  const cached = bySkill.get(skillId);
  if (cached) return cached;

  let xpPct = 0;
  let yieldPct = 0;
  let racialQsBonus = 0;
  let classQsBonus = 0;

  const raceDef = registry.races.get(raceId);
  if (raceDef) {
    for (let i = 0; i < raceDef.skillBonuses.length; i++) {
      const sb = raceDef.skillBonuses[i];
      if (sb.skillId === '*' || sb.skillId === skillId) {
        xpPct += sb.xpPct;
        yieldPct += sb.yieldPct ?? 0;
        racialQsBonus += sb.qsBonus ?? 0;
      }
    }
    // Lumen Halfling Luck: +10% crafting QS across crafting skills
    const skillDef = registry.skills.get(skillId);
    if (
      skillDef &&
      skillDef.category === 'processing' &&
      raceDef.passives.some((p) => p.specialRuleKey === 'halfling_luck')
    ) {
      racialQsBonus += 0.1;
    }
  }

  const classDef = registry.classes.get(classId);
  if (classDef) {
    for (let i = 0; i < classDef.skillBonuses.length; i++) {
      const sb = classDef.skillBonuses[i];
      if (sb.skillId === '*' || sb.skillId === skillId) {
        xpPct += sb.xpPct;
        classQsBonus += sb.qsBonus ?? 0;
      }
    }
  }

  const synergy = getRaceClassSynergy(raceId, classId);
  if (synergy) {
    classQsBonus += synergy.craftingQsBonus;
    for (let i = 0; i < synergy.skillXpBonuses.length; i++) {
      const sb = synergy.skillXpBonuses[i];
      if (sb.skillId === '*' || sb.skillId === skillId) {
        xpPct += sb.xpPct;
        classQsBonus += sb.qsBonus ?? 0;
      }
    }
  }

  const result: RaceClassSkillBonus = {
    xpPct,
    yieldPct,
    qsBonus: racialQsBonus + classQsBonus,
    racialQsBonus,
    classQsBonus,
  };
  bySkill.set(skillId, result);
  return result;
}
