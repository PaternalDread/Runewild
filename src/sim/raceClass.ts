import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  DamageType,
  ResourceId,
} from '../types/schema';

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

export interface RaceClassSynergyDef {
  id: string;
  raceId: ContentId;
  classId: ContentId;
  title: string;
  summary: string;
  statMods: {
    maxHp?: number;
    attack?: number;
    armor?: number;
    magicPower?: number;
    accuracyPct?: number;
    blockPct?: number;
    cooldownReductionPct?: number;
  };
  skillXpBonuses: { skillId: ContentId; xpPct: number; qsBonus?: number }[];
  craftingQsBonus: number;
}

export const RACE_CLASS_SYNERGIES: Record<string, RaceClassSynergyDef> = {
  'valeri:warrior': {
    id: 'syn_valeri_warrior',
    raceId: 'valeri',
    classId: 'warrior',
    title: 'Crown Vanguard',
    summary: '+4 Attack, +5% Accuracy, +4% Attack/Defense XP, +0.04 Crafting QS',
    statMods: {
      attack: 4,
      accuracyPct: 5,
    },
    skillXpBonuses: [
      { skillId: 'attack', xpPct: 4 },
      { skillId: 'defense', xpPct: 4 },
    ],
    craftingQsBonus: 0.04,
  },
  'valeri:mage': {
    id: 'syn_valeri_mage',
    raceId: 'valeri',
    classId: 'mage',
    title: 'Academy Arcanist',
    summary: '+5 Magic Power, +8% Cooldown Reduction, +5% Attack/Cooking XP, +0.04 QS',
    statMods: {
      magicPower: 5,
      cooldownReductionPct: 8,
    },
    skillXpBonuses: [
      { skillId: 'attack', xpPct: 5 },
      { skillId: 'cooking', xpPct: 5 },
    ],
    craftingQsBonus: 0.04,
  },
  'dweorg:warrior': {
    id: 'syn_dweorg_warrior',
    raceId: 'dweorg',
    classId: 'warrior',
    title: 'Ironcrag Bastion',
    summary: '+10 Max HP, +10 Armor, +6% Block, +5% Defense/Smithing XP',
    statMods: {
      maxHp: 10,
      armor: 10,
      blockPct: 6,
    },
    skillXpBonuses: [
      { skillId: 'defense', xpPct: 5 },
      { skillId: 'smithing', xpPct: 5 },
    ],
    craftingQsBonus: 0.03,
  },
  'dweorg:mage': {
    id: 'syn_dweorg_mage',
    raceId: 'dweorg',
    classId: 'mage',
    title: 'Ironcrag Runesmith',
    summary: '+8 Armor, +6 Magic Power, +5% Mining/Smithing XP, +0.08 Smithing QS',
    statMods: {
      armor: 8,
      magicPower: 6,
    },
    skillXpBonuses: [
      { skillId: 'mining', xpPct: 5 },
      { skillId: 'smithing', xpPct: 5, qsBonus: 0.08 },
    ],
    craftingQsBonus: 0.04,
  },
};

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
    out[rId] = rId === 'resolve' ? Math.round(maxBase * 0.3) : maxBase;
  }
  return out;
}

export function getDefaultSlottedAbilitiesForClass(
  classId: ContentId,
  registry: ContentRegistry = contentRegistry
): (ContentId | null)[] {
  const cls = registry.classes.get(classId);
  const core = cls?.coreAbilityIds ?? [];
  return [
    core[0] ?? null,
    core[1] ?? null,
    core[2] ?? null,
    core[3] ?? null,
  ];
}

export function getStarterKitForClass(classId: ContentId): { itemId: ContentId; quantity: number }[] {
  if (classId === 'mage') {
    return [
      { itemId: 'item_apprentice_wand', quantity: 1 },
      { itemId: 'item_hearth_ration', quantity: 2 },
    ];
  }
  return [
    { itemId: 'item_copper_blade', quantity: 1 },
    { itemId: 'item_wooden_buckler', quantity: 1 },
    { itemId: 'item_hearth_ration', quantity: 2 },
  ];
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
