// Runewild v1.1.0 Part 2 — Consolidated 252 Equipment Sets (693 -> 252).
// - 240 Combat Sets: 20 Base Classes x 12 Material Tiers (T1-T12)
//   Each set contains all 10 Armor+Jewelry slots + 2H weapon (1pc mastery) + Paired Main/Off-Hand (2pc DW or Sword+Shield)
//   Zero armor-weight equip locks; dynamic bonus evaluation (1pc 2H, 2pc Weapon Pair, 2/4/6/8/10pc Armor+Jewelry).
// - 12 Lifeskill Sets: 1 universal Pathfinder Artisan set per Tier (T1-T12)
//   Each owns its 10 non-weapon slots with 2/4/6/8/10pc + 10pc Tool Belt Master Synergy.
// - Complete append-only retirement alias map (V110_PART2_RETIRED_ALIASES) covering every retired v0.7-v1.0.3 set/item/recipe/mastery.

import type {
  CombatStyle,
  ContentId,
  EquipSlotId,
  EquipmentSetDef,
  ItemDef,
  ItemTierId,
  RecipeDef,
  SkillCategory,
  StringTable,
  ToolDef,
} from '../../types/schema';
import { CLASSES } from '../classes';
import { T12_LADDER_TABLES, T12_TOOL_DROP_IDS_BY_BAND } from '../ladders/t12Ladders';
import {
  SLOT_WEIGHTS,
  TIER_LEVEL_BANDS,
  computePrimaryGearStat,
} from '../../sim/v100Formulas';
import { V110_RETIRED_SUBV1_ALIASES } from './v100SubclassSets';

export const SET_STRINGS: StringTable = {};
export const EQUIPMENT_SETS: EquipmentSetDef[] = [];
export const SET_ITEMS: ItemDef[] = [];
export const SET_TOOLS: ToolDef[] = [];
export const SET_RECIPES: RecipeDef[] = [];
export const SET_DROP_POOLS_BY_BAND: Record<1 | 2 | 3 | 4 | 5, ContentId[]> = {
  1: [],
  2: [],
  3: [],
  4: [],
  5: [],
};

// Canonical T1-T12 tier-free evocative prefixes (zero T1-T12 / Tier N text in player-facing names)
const COMBAT_TIER_PREFIXES: readonly string[] = [
  'Initiate',
  'Wayfarer',
  'Ironbound',
  'Steelheart',
  'Silvercrest',
  'Mithrilweave',
  'Dawnbreaker',
  'Runeforged',
  'Starforged',
  'Aetherial',
  'Celestial',
  'Worldstone',
];

const TIER_CRAFT_WEIGHTS: Record<1 | 2 | 3 | 4 | 5, Record<ItemTierId, number>> = {
  1: { poor: 0, common: 56, uncommon: 30, rare: 12, epic: 2, artifact: 0, transcendent: 0 },
  2: { poor: 0, common: 38, uncommon: 36, rare: 20, epic: 6, artifact: 0, transcendent: 0 },
  3: { poor: 0, common: 22, uncommon: 34, rare: 28, epic: 14, artifact: 2, transcendent: 0 },
  4: { poor: 0, common: 10, uncommon: 24, rare: 34, epic: 22, artifact: 8, transcendent: 2 },
  5: { poor: 0, common: 4, uncommon: 14, rare: 30, epic: 30, artifact: 16, transcendent: 6 },
};

const ARMOR_SLOTS: readonly {
  slot: EquipSlotId;
  suffix: string;
  label: string;
  imageKey: string;
  slotWeight: number;
}[] = [
  { slot: 'head', suffix: 'helm', label: 'Helm', imageKey: 'item_helm', slotWeight: SLOT_WEIGHTS.head },
  { slot: 'chest', suffix: 'chest', label: 'Chestguard', imageKey: 'item_armor_chest', slotWeight: SLOT_WEIGHTS.chest },
  { slot: 'legs', suffix: 'legs', label: 'Legguards', imageKey: 'item_armor_chest', slotWeight: SLOT_WEIGHTS.legs },
  { slot: 'feet', suffix: 'feet', label: 'Boots', imageKey: 'item_boots', slotWeight: SLOT_WEIGHTS.feet },
];

const JEWELRY_SLOTS: readonly {
  slot: EquipSlotId;
  suffix: string;
  label: string;
  imageKey: string;
  slotWeight: number;
}[] = [
  { slot: 'ring_1', suffix: 'ring1', label: 'Signet', imageKey: 'item_jewelry', slotWeight: SLOT_WEIGHTS.ring_1 },
  { slot: 'ring_2', suffix: 'ring2', label: 'Band', imageKey: 'item_jewelry', slotWeight: SLOT_WEIGHTS.ring_2 },
  { slot: 'earring_1', suffix: 'ear1', label: 'Drop Earring', imageKey: 'item_jewelry', slotWeight: SLOT_WEIGHTS.earring_1 },
  { slot: 'earring_2', suffix: 'ear2', label: 'Stud Earring', imageKey: 'item_jewelry', slotWeight: SLOT_WEIGHTS.earring_2 },
  { slot: 'necklace', suffix: 'neck', label: 'Necklace', imageKey: 'item_jewelry', slotWeight: SLOT_WEIGHTS.necklace },
  { slot: 'belt', suffix: 'belt', label: 'Warbelt', imageKey: 'item_gloves', slotWeight: SLOT_WEIGHTS.belt },
];

interface ClassThemeSpec {
  setTheme: string;
  primaryStat: 'attack' | 'strength' | 'magicPower' | 'defense';
  secondaryStat: 'armor' | 'maxHp' | 'luck' | 'attack' | 'magicPower' | 'defense' | 'strength';
  combatStyle: CombatStyle;
  craftSkillId: ContentId;
  stationId: ContentId;
  twoHandName: string;
  mainHandName: string;
  offHandName: string;
  twoHandWeaponClass: string;
  mainWeaponClass: string;
  offWeaponClass: string;
  armorStyle: 'heavy' | 'medium' | 'light' | 'cloth';
}

const CLASS_THEMES: Record<ContentId, ClassThemeSpec> = {
  warrior: {
    setTheme: 'Vanguard Battlegear',
    primaryStat: 'strength',
    secondaryStat: 'armor',
    combatStyle: 'melee',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Greatsword',
    mainHandName: 'Broadsword',
    offHandName: 'Kite Shield',
    twoHandWeaponClass: 'blades',
    mainWeaponClass: 'blades',
    offWeaponClass: 'shield',
    armorStyle: 'heavy',
  },
  mage: {
    setTheme: 'Leyweave Vestments',
    primaryStat: 'magicPower',
    secondaryStat: 'luck',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Greatstaff',
    mainHandName: 'Spire Wand',
    offHandName: 'Conduit Orb',
    twoHandWeaponClass: 'staves',
    mainWeaponClass: 'focus',
    offWeaponClass: 'focus',
    armorStyle: 'cloth',
  },
  guardian: {
    setTheme: 'Citadel Bastion',
    primaryStat: 'defense',
    secondaryStat: 'armor',
    combatStyle: 'melee',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Warhammer',
    mainHandName: 'Bastion Mace',
    offHandName: 'Tower Bulwark',
    twoHandWeaponClass: 'hammers',
    mainWeaponClass: 'blunt',
    offWeaponClass: 'shield',
    armorStyle: 'heavy',
  },
  berserker: {
    setTheme: 'Bloodfury Warplate',
    primaryStat: 'strength',
    secondaryStat: 'attack',
    combatStyle: 'melee',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Greataxe',
    mainHandName: 'Cleaver Axe',
    offHandName: 'Reaver Hatchet',
    twoHandWeaponClass: 'axes',
    mainWeaponClass: 'axes',
    offWeaponClass: 'axes',
    armorStyle: 'medium',
  },
  paladin: {
    setTheme: 'Dawnplate Regalia',
    primaryStat: 'defense',
    secondaryStat: 'maxHp',
    combatStyle: 'melee',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Sunblade Greatsword',
    mainHandName: 'Oathblade',
    offHandName: 'Radiant Aegis',
    twoHandWeaponClass: 'blades',
    mainWeaponClass: 'blades',
    offWeaponClass: 'shield',
    armorStyle: 'heavy',
  },
  monk: {
    setTheme: 'Stillwind Vestments',
    primaryStat: 'attack',
    secondaryStat: 'defense',
    combatStyle: 'melee',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Bo Staff',
    mainHandName: 'Iron Cestus',
    offHandName: 'Palm Wraps',
    twoHandWeaponClass: 'staves',
    mainWeaponClass: 'unarmed',
    offWeaponClass: 'unarmed',
    armorStyle: 'light',
  },
  duelist: {
    setTheme: 'Gilded Fencer Attire',
    primaryStat: 'attack',
    secondaryStat: 'luck',
    combatStyle: 'melee',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Estoc Claymore',
    mainHandName: 'Rapier',
    offHandName: 'Parrying Saber',
    twoHandWeaponClass: 'blades',
    mainWeaponClass: 'blades',
    offWeaponClass: 'blades',
    armorStyle: 'light',
  },
  ranger: {
    setTheme: 'Wildstrider Garb',
    primaryStat: 'attack',
    secondaryStat: 'luck',
    combatStyle: 'ranged',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Warbow',
    mainHandName: 'Recurve Shortbow',
    offHandName: 'Snare Quiver',
    twoHandWeaponClass: 'bows',
    mainWeaponClass: 'bows',
    offWeaponClass: 'traps',
    armorStyle: 'medium',
  },
  marksman: {
    setTheme: 'Siegecraft Leathers',
    primaryStat: 'attack',
    secondaryStat: 'luck',
    combatStyle: 'ranged',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Heavy Arbalest',
    mainHandName: 'Hand Crossbow',
    offHandName: 'Alchemical Satchel',
    twoHandWeaponClass: 'crossbows',
    mainWeaponClass: 'crossbows',
    offWeaponClass: 'explosives',
    armorStyle: 'medium',
  },
  lancer: {
    setTheme: 'Thornbark Lancer Plate',
    primaryStat: 'defense',
    secondaryStat: 'maxHp',
    combatStyle: 'melee',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Halberd',
    mainHandName: 'War Spear',
    offHandName: 'Javelin Rack',
    twoHandWeaponClass: 'polearms',
    mainWeaponClass: 'polearms',
    offWeaponClass: 'throwing',
    armorStyle: 'medium',
  },
  warlock: {
    setTheme: 'Crimson Pact Robes',
    primaryStat: 'magicPower',
    secondaryStat: 'maxHp',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Covenant Rod',
    mainHandName: 'Hex Wand',
    offHandName: 'Pact Grimoire',
    twoHandWeaponClass: 'focus',
    mainWeaponClass: 'wands',
    offWeaponClass: 'focus',
    armorStyle: 'cloth',
  },
  necromancer: {
    setTheme: 'Ossuary Shroud',
    primaryStat: 'magicPower',
    secondaryStat: 'defense',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Soul Scythe',
    mainHandName: 'Bone Staff',
    offHandName: 'Phylactery Focus',
    twoHandWeaponClass: 'scythes',
    mainWeaponClass: 'staves',
    offWeaponClass: 'focus',
    armorStyle: 'cloth',
  },
  cleric: {
    setTheme: 'Sanctified Raiment',
    primaryStat: 'magicPower',
    secondaryStat: 'defense',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Crozier Staff',
    mainHandName: 'Blessed Mace',
    offHandName: 'Sanctuary Shield',
    twoHandWeaponClass: 'staves',
    mainWeaponClass: 'blunt',
    offWeaponClass: 'shield',
    armorStyle: 'medium',
  },
  druid: {
    setTheme: 'Verdant Grove Mantle',
    primaryStat: 'magicPower',
    secondaryStat: 'maxHp',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Heartwood Greatstaff',
    mainHandName: 'Grove Staff',
    offHandName: 'Wild Totem',
    twoHandWeaponClass: 'staves',
    mainWeaponClass: 'staves',
    offWeaponClass: 'totems',
    armorStyle: 'light',
  },
  shaman: {
    setTheme: 'Stormcaller Pelts',
    primaryStat: 'magicPower',
    secondaryStat: 'attack',
    combatStyle: 'magic',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Tempest Staff',
    mainHandName: 'Storm Hatchet',
    offHandName: 'Spirit Totem',
    twoHandWeaponClass: 'staves',
    mainWeaponClass: 'axes',
    offWeaponClass: 'totems',
    armorStyle: 'medium',
  },
  spellblade: {
    setTheme: 'Runed Spellplate',
    primaryStat: 'magicPower',
    secondaryStat: 'attack',
    combatStyle: 'magic',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Runic Greatsword',
    mainHandName: 'Aether Saber',
    offHandName: 'Spell Focus',
    twoHandWeaponClass: 'blades',
    mainWeaponClass: 'blades',
    offWeaponClass: 'focus',
    armorStyle: 'medium',
  },
  beastmaster: {
    setTheme: 'Frostpelt Wildfurs',
    primaryStat: 'attack',
    secondaryStat: 'maxHp',
    combatStyle: 'ranged',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Hunting Longbow',
    mainHandName: 'Stalker Spear',
    offHandName: 'Pack Lash',
    twoHandWeaponClass: 'bows',
    mainWeaponClass: 'polearms',
    offWeaponClass: 'whip',
    armorStyle: 'medium',
  },
  bard: {
    setTheme: 'Starlight Virtuoso Finery',
    primaryStat: 'magicPower',
    secondaryStat: 'luck',
    combatStyle: 'magic',
    craftSkillId: 'tailoring',
    stationId: 'station_loom',
    twoHandName: 'Grand Harp',
    mainHandName: 'Harmonic Lute',
    offHandName: 'Silver Rapier',
    twoHandWeaponClass: 'instruments',
    mainWeaponClass: 'instruments',
    offWeaponClass: 'blades',
    armorStyle: 'light',
  },
  artificer: {
    setTheme: 'Clockwork Rig',
    primaryStat: 'magicPower',
    secondaryStat: 'armor',
    combatStyle: 'ranged',
    craftSkillId: 'smithing',
    stationId: 'station_forge',
    twoHandName: 'Aether Repeater',
    mainHandName: 'Gear Wrench',
    offHandName: 'Clockwork Construct',
    twoHandWeaponClass: 'crossbows',
    mainWeaponClass: 'wrenches',
    offWeaponClass: 'constructs',
    armorStyle: 'medium',
  },
  assassin: {
    setTheme: 'Voidshroud Garb',
    primaryStat: 'attack',
    secondaryStat: 'strength',
    combatStyle: 'melee',
    craftSkillId: 'leatherworking',
    stationId: 'station_tanning_rack',
    twoHandName: 'Shadow Katana',
    mainHandName: 'Night Kris',
    offHandName: 'Venom Stiletto',
    twoHandWeaponClass: 'blades',
    mainWeaponClass: 'daggers',
    offWeaponClass: 'daggers',
    armorStyle: 'light',
  },
};

function getWeaponCraftSkill(weaponClass: string): { skillId: ContentId; stationId: ContentId } {
  if (
    weaponClass === 'bows' ||
    weaponClass === 'crossbows' ||
    weaponClass === 'staves' ||
    weaponClass === 'totems' ||
    weaponClass === 'instruments' ||
    weaponClass === 'traps' ||
    weaponClass === 'whip'
  ) {
    return { skillId: 'carpentry', stationId: 'station_carpenter_bench' };
  }
  if (weaponClass === 'focus' || weaponClass === 'wands') {
    return { skillId: 'enchanting', stationId: 'station_enchanting_altar' };
  }
  return { skillId: 'smithing', stationId: 'station_forge' };
}

function getWeaponImageKey(weaponClass: string, combatStyle: CombatStyle): string {
  if (weaponClass === 'shield') return 'item_shield';
  if (weaponClass === 'bows' || weaponClass === 'crossbows') return 'item_bow';
  if (weaponClass === 'staves' || weaponClass === 'wands' || weaponClass === 'focus' || combatStyle === 'magic') {
    return 'item_wand';
  }
  return 'item_weapon_blade';
}

// ============================================================================
// 1. 240 BASE CLASS COMBAT SETS (20 Base Classes x 12 Tiers)
// ============================================================================

for (const cls of CLASSES) {
  const theme = CLASS_THEMES[cls.id];
  if (!theme) continue;
  const isShieldClass = Boolean(cls.allowShield);

  for (const row of T12_LADDER_TABLES) {
    const t = row.tier;
    const band = row.band;
    const prefix = COMBAT_TIER_PREFIXES[t - 1];
    const [minLv, maxLv] = TIER_LEVEL_BANDS[t] ?? [1, 30];
    const craftLv = Math.max(1, Math.min(485, row.craftLevelReq));
    const stTier = t >= 9 ? 3 : t >= 5 ? 2 : 1;
    const setId: ContentId = `set_${cls.id}_t${t}`;
    const setName = `${prefix} ${theme.setTheme}`;
    const setNameKey = `set.${setId}.name`;
    const setDescKey = `set.${setId}.desc`;

    SET_STRINGS[setNameKey] = setName;
    SET_STRINGS[setDescKey] =
      `Complete ${cls.id} combat set (${minLv}–${maxLv}): 1pc Two-Handed Mastery, 2pc ${
        isShieldClass ? 'Sword & Shield Bulwark' : 'Paired Weapon'
      } Synergy, and 2/4/6/8/10pc Armor & Jewelry breakpoints.`;

    const pieceIds: ContentId[] = [];
    const durBase = Math.round(125 + t * 60);
    const valBase = Math.max(25, Math.round(40 * Math.pow(1.4, t - 1)));
    const durationTicks = Math.max(20, Math.round((25 + t * 3) / 10) * 10);
    const matQty = Math.max(2, Math.min(7, Math.ceil(t / 2) + 1));

    const registerCombatPiece = (spec: {
      suffix: string;
      label: string;
      slot: EquipSlotId;
      imageKey: string;
      slotWeight: number;
      isWeapon: boolean;
      isTwoHanded?: boolean;
      weaponClass?: string;
      craftSkillId: ContentId;
      stationId: ContentId;
      primaryMatId: ContentId;
      primaryInputItem: ContentId;
      secondaryInputItem: ContentId;
      tags: string[];
    }) => {
      const itemId: ContentId = `item_${cls.id}_t${t}_${spec.suffix}`;
      const slug = itemId.replace(/^item_/, '');
      const itemName = `${prefix} ${theme.setTheme.split(' ')[0]} ${spec.label}`;
      const nameKey = `item.${slug}.name`;
      const descKey = `item.${slug}.desc`;
      SET_STRINGS[nameKey] = itemName;
      SET_STRINGS[descKey] = `Part of the ${setName} combat set tailored for ${cls.id} builds.`;

      const pStat = computePrimaryGearStat(t, spec.slotWeight, 'common');
      const baseStats: ItemDef['baseStats'] = {};

      if (spec.isWeapon && spec.weaponClass !== 'shield') {
        baseStats[theme.primaryStat] = pStat;
        baseStats.attack =
          theme.primaryStat === 'attack' ? pStat : Math.max(1, Math.round(pStat * 0.72));
        if (theme.primaryStat === 'strength') {
          baseStats.strength = pStat;
        }
      } else if (spec.weaponClass === 'shield') {
        baseStats.armor = Math.round(pStat * 1.15);
        baseStats.defense = pStat;
        baseStats.maxHp = Math.max(6, Math.round(pStat * 2.5));
      } else if (
        spec.slot === 'head' ||
        spec.slot === 'chest' ||
        spec.slot === 'legs' ||
        spec.slot === 'feet'
      ) {
        baseStats[theme.primaryStat] = Math.max(1, Math.round(pStat * 0.85));
        baseStats.armor = Math.max(
          1,
          Math.round(
            pStat *
              (theme.armorStyle === 'heavy' ? 1.15 : theme.armorStyle === 'medium' ? 0.95 : 0.75)
          )
        );
        baseStats.defense = Math.max(1, Math.round(pStat * 0.8));
        baseStats.maxHp = Math.max(5, Math.round(pStat * 2.1));
      } else {
        // Jewelry / Belt
        baseStats[theme.primaryStat] = Math.max(1, Math.round(pStat * 0.9));
        baseStats.luck = Math.max(1, Math.round(pStat * 0.55));
        baseStats.maxHp = Math.max(4, Math.round(pStat * 1.6));
      }

      const itemDef: ItemDef = {
        id: itemId,
        nameKey,
        descriptionKey: descKey,
        imageKey: spec.imageKey,
        kind: 'equipment',
        materialId: spec.primaryMatId,
        equipSlot: spec.slot,
        setId,
        archetypeTag: 'class_combat_full',
        isTwoHanded: spec.isTwoHanded,
        progressionBand: band,
        tierIndex: t,
        slotWeight: spec.slotWeight,
        weaponClass: spec.weaponClass,
        combatStyle: spec.isWeapon ? theme.combatStyle : undefined,
        allowedClassIds: [cls.id],
        baseStats,
        baseDurability: Math.round(durBase * (spec.isTwoHanded ? 1.25 : 1)),
        baseValue: Math.max(
          15,
          Math.round(valBase * Math.max(0.45, spec.slotWeight) * (spec.isTwoHanded ? 1.35 : 1))
        ),
        stackable: false,
        salvageYieldRatio: 0.5,
        salvageOutputs: [{ itemId: spec.primaryInputItem, quantity: Math.max(1, Math.ceil(t / 3)) }],
        repairCost: {
          goldPerDurability: 0.28 + t * 0.08,
          materialItemId: spec.primaryInputItem,
          materialQty: 1,
          fieldFailChance: 0.14,
        },
        tags: ['class_set', cls.id, `t${t}`, `band_${band}`, ...spec.tags],
      };
      SET_ITEMS.push(itemDef);
      SET_DROP_POOLS_BY_BAND[band].push(itemId);
      pieceIds.push(itemId);

      // Single-step acyclic recipe (Layer 1 refined mats -> Layer 2 gear; 0 DAG cycles; poor: 0)
      const recId: ContentId = `rec_craft_${slug}`;
      const recNameKey = `recipe.${slug}.name`;
      SET_STRINGS[recNameKey] = `Craft ${itemName}`;
      SET_RECIPES.push({
        id: recId,
        nameKey: recNameKey,
        skillId: spec.craftSkillId,
        levelReq: craftLv,
        stationReq: { stationId: spec.stationId, minTier: stTier },
        durationTicks,
        inputs: [
          { itemId: spec.primaryInputItem, quantity: matQty },
          { itemId: spec.secondaryInputItem, quantity: Math.max(1, Math.floor(matQty / 2)) },
        ],
        outputs: [{ itemId, minQty: 1, maxQty: 1 }],
        byproducts: [],
        xp: Math.round(row.xp * 1.8),
        masteryXp: Math.round(row.masteryXp * 1.45),
        failureChance: 0.03,
        failureRule: {
          consumeInputs: true,
          partialXpRatio: 0.25,
          wasteItemId: 'item_slag_cinder',
          toolWearMult: 1,
        },
        tierRollWeights: TIER_CRAFT_WEIGHTS[band],
        allowsHighTierCraft: band >= 3,
        unlockConditions: [],
        tags: ['equipment_set', 'class_set', cls.id, `t${t}`, `band_${band}`],
      });
    };

    // Order weapons as 2h FIRST, then main & off so DEV_SPAWN_EQUIPMENT_SET selects main + off + 10 armor/jewelry cleanly
    const twoHandCraft = getWeaponCraftSkill(theme.twoHandWeaponClass);
    const twoHandInput =
      twoHandCraft.skillId === 'carpentry'
        ? row.plankItem
        : twoHandCraft.skillId === 'enchanting'
          ? row.cutGemItem
          : row.ingotItem;
    const twoHandMat =
      twoHandCraft.skillId === 'carpentry'
        ? row.woodMat
        : twoHandCraft.skillId === 'enchanting'
          ? row.gemMat
          : row.metalMat;

    registerCombatPiece({
      suffix: '2h',
      label: theme.twoHandName,
      slot: 'main_hand',
      imageKey: getWeaponImageKey(theme.twoHandWeaponClass, theme.combatStyle),
      slotWeight: SLOT_WEIGHTS.weapon_2h,
      isWeapon: true,
      isTwoHanded: true,
      weaponClass: theme.twoHandWeaponClass,
      craftSkillId: twoHandCraft.skillId,
      stationId: twoHandCraft.stationId,
      primaryMatId: twoHandMat,
      primaryInputItem: twoHandInput,
      secondaryInputItem: twoHandInput === row.ingotItem ? row.plankItem : row.ingotItem,
      tags: ['weapon', 'two_handed', 'weapon_set'],
    });

    const mainCraft = getWeaponCraftSkill(theme.mainWeaponClass);
    const mainInput =
      mainCraft.skillId === 'carpentry'
        ? row.plankItem
        : mainCraft.skillId === 'enchanting'
          ? row.cutGemItem
          : row.ingotItem;
    const mainMat =
      mainCraft.skillId === 'carpentry'
        ? row.woodMat
        : mainCraft.skillId === 'enchanting'
          ? row.gemMat
          : row.metalMat;

    registerCombatPiece({
      suffix: 'main',
      label: theme.mainHandName,
      slot: 'main_hand',
      imageKey: getWeaponImageKey(theme.mainWeaponClass, theme.combatStyle),
      slotWeight: SLOT_WEIGHTS.main_hand,
      isWeapon: true,
      isTwoHanded: false,
      weaponClass: theme.mainWeaponClass,
      craftSkillId: mainCraft.skillId,
      stationId: mainCraft.stationId,
      primaryMatId: mainMat,
      primaryInputItem: mainInput,
      secondaryInputItem: mainInput === row.ingotItem ? row.cutGemItem : row.ingotItem,
      tags: ['weapon', 'main_hand', 'weapon_set'],
    });

    const offCraft = isShieldClass
      ? { skillId: 'smithing' as ContentId, stationId: 'station_forge' as ContentId }
      : getWeaponCraftSkill(theme.offWeaponClass);
    const offInput =
      offCraft.skillId === 'carpentry'
        ? row.plankItem
        : offCraft.skillId === 'enchanting'
          ? row.cutGemItem
          : row.ingotItem;
    const offMat =
      offCraft.skillId === 'carpentry'
        ? row.woodMat
        : offCraft.skillId === 'enchanting'
          ? row.gemMat
          : row.metalMat;

    registerCombatPiece({
      suffix: 'off',
      label: theme.offHandName,
      slot: 'off_hand',
      imageKey: getWeaponImageKey(theme.offWeaponClass, theme.combatStyle),
      slotWeight: SLOT_WEIGHTS.off_hand,
      isWeapon: true,
      isTwoHanded: false,
      weaponClass: theme.offWeaponClass,
      craftSkillId: offCraft.skillId,
      stationId: offCraft.stationId,
      primaryMatId: offMat,
      primaryInputItem: offInput,
      secondaryInputItem: offInput === row.ingotItem ? row.leatherItem : row.ingotItem,
      tags: [isShieldClass ? 'shield' : 'weapon', 'off_hand', 'weapon_set'],
    });

    // 4 Armor pieces
    const armorInput =
      theme.armorStyle === 'cloth'
        ? row.boltItem
        : theme.armorStyle === 'light' || theme.armorStyle === 'medium'
          ? row.leatherItem
          : row.ingotItem;
    const armorMat =
      theme.armorStyle === 'cloth'
        ? row.fiberMat
        : theme.armorStyle === 'light' || theme.armorStyle === 'medium'
          ? row.hideMat
          : row.metalMat;

    for (const s of ARMOR_SLOTS) {
      registerCombatPiece({
        suffix: s.suffix,
        label: s.label,
        slot: s.slot,
        imageKey: s.imageKey,
        slotWeight: s.slotWeight,
        isWeapon: false,
        craftSkillId: theme.craftSkillId,
        stationId: theme.stationId,
        primaryMatId: armorMat,
        primaryInputItem: armorInput,
        secondaryInputItem: armorInput === row.ingotItem ? row.leatherItem : row.boltItem,
        tags: ['armor'],
      });
    }

    // 6 Jewelry pieces
    for (const s of JEWELRY_SLOTS) {
      registerCombatPiece({
        suffix: s.suffix,
        label: s.label,
        slot: s.slot,
        imageKey: s.imageKey,
        slotWeight: s.slotWeight,
        isWeapon: false,
        craftSkillId: 'jewelrycrafting',
        stationId: 'station_jeweler_bench',
        primaryMatId: row.gemMat,
        primaryInputItem: row.cutGemItem,
        secondaryInputItem: row.ingotItem,
        tags: ['jewelry'],
      });
    }

    const tierScale = Math.round(Math.pow(1.26, t - 1) * 100) / 100;
    const subclassBoosts = cls.subclasses.map((sub) => ({
      subclassId: sub.id,
      damageMultPct: Math.round(12 + t * 1.8),
      cooldownReductionPct: Math.round(6 + t * 0.9),
      healMultPct: cls.category === 'support' || cls.id === 'paladin' || cls.id === 'druid' ? Math.round(10 + t * 1.5) : 0,
    }));

    EQUIPMENT_SETS.push({
      id: setId,
      nameKey: setNameKey,
      descriptionKey: setDescKey,
      archetypeTag: 'class_combat_full',
      classId: cls.id,
      tierIndex: t,
      progressionBand: band,
      minLevel: minLv,
      maxLevel: maxLv,
      pieceItemIds: pieceIds,
      bonuses: [
        {
          requiredPieces: 1,
          bonusSlotScope: 'weapon_2h',
          label: '1pc Two-Handed Mastery',
          description: `+${Math.round(16 * tierScale)} ${theme.primaryStat}, +${10 + band * 2}% All Damage, +0.35 Crit Damage`,
          modifiers: [
            { stat: theme.primaryStat, op: 'add', value: Math.round(16 * tierScale) },
            { stat: 'allDamagePct', op: 'add', value: 10 + band * 2 },
            { stat: 'critDamageMult', op: 'add', value: 0.35 },
          ],
        },
        {
          requiredPieces: 2,
          bonusSlotScope: 'weapon_pair',
          label: isShieldClass ? '2pc Bulwark Synergy' : '2pc Twin-Strike Synergy',
          description: isShieldClass
            ? `+${10 + band * 2}% Block, +${Math.round(18 * tierScale)} Armor, +${8 + band * 2}% All Damage`
            : `+${8 + band * 2}% Crit Chance, +${3 + band}% Lifesteal, +${10 + band * 2}% All Damage`,
          modifiers: isShieldClass
            ? [
                { stat: 'blockPct', op: 'add', value: 10 + band * 2 },
                { stat: 'armor', op: 'add', value: Math.round(18 * tierScale) },
                { stat: 'allDamagePct', op: 'add', value: 8 + band * 2 },
              ]
            : [
                { stat: 'critChancePct', op: 'add', value: 8 + band * 2 },
                { stat: 'lifestealPct', op: 'add', value: 3 + band },
                { stat: 'allDamagePct', op: 'add', value: 10 + band * 2 },
              ],
        },
        {
          requiredPieces: 2,
          bonusSlotScope: 'armor_jewelry',
          label: '2pc Set Bonus',
          description: `+${Math.round(12 * tierScale)} ${theme.primaryStat}, +${Math.round(32 * tierScale)} Max HP`,
          modifiers: [
            { stat: theme.primaryStat, op: 'add', value: Math.round(12 * tierScale) },
            { stat: 'maxHp', op: 'add', value: Math.round(32 * tierScale) },
          ],
        },
        {
          requiredPieces: 4,
          bonusSlotScope: 'armor_jewelry',
          label: '4pc Set Bonus',
          description: `+${Math.round(20 * tierScale)} ${theme.primaryStat}, +${4 + band}% Crit Chance, +${4 + band}% CDR`,
          modifiers: [
            { stat: theme.primaryStat, op: 'add', value: Math.round(20 * tierScale) },
            { stat: 'critChancePct', op: 'add', value: 4 + band },
            { stat: 'cooldownReductionPct', op: 'add', value: 4 + band },
          ],
        },
        {
          requiredPieces: 6,
          bonusSlotScope: 'armor_jewelry',
          label: '6pc Set Bonus',
          description: `+${8 + band * 2}% All Damage, +${Math.round(14 * tierScale)} Luck, +${Math.round(18 * tierScale)} ${theme.secondaryStat}`,
          modifiers: [
            { stat: 'allDamagePct', op: 'add', value: 8 + band * 2 },
            { stat: 'luck', op: 'add', value: Math.round(14 * tierScale) },
            { stat: theme.secondaryStat, op: 'add', value: Math.round(18 * tierScale) },
          ],
        },
        {
          requiredPieces: 8,
          bonusSlotScope: 'armor_jewelry',
          label: '8pc Set Bonus',
          description: `+${Math.round(28 * tierScale)} ${theme.primaryStat}, +0.25 Crit Damage, +${2 + band}% Lifesteal`,
          modifiers: [
            { stat: theme.primaryStat, op: 'add', value: Math.round(28 * tierScale) },
            { stat: 'critDamageMult', op: 'add', value: 0.25 },
            { stat: 'lifestealPct', op: 'add', value: 2 + band },
          ],
        },
        {
          requiredPieces: 10,
          bonusSlotScope: 'armor_jewelry',
          label: '10pc Paragon Mastery',
          description: `+${Math.round(42 * tierScale)} ${theme.primaryStat}, +${12 + band * 3}% All Damage, +${6 + band}% CDR & Subclass Ability Mastery`,
          modifiers: [
            { stat: theme.primaryStat, op: 'add', value: Math.round(42 * tierScale) },
            { stat: 'allDamagePct', op: 'add', value: 12 + band * 3 },
            { stat: 'cooldownReductionPct', op: 'add', value: 6 + band },
          ],
          subclassAbilityBoost: subclassBoosts[0],
          subclassAbilityBoosts: subclassBoosts,
        },
      ],
    });
  }
}

// ============================================================================
// 2. 12 UNIVERSAL PATHFINDER ARTISAN LIFESKILL SETS (T1-T12)
// Preserves all 120 existing item_pathfinder_t1..12_* IDs & recipes!
// ============================================================================

export const PATHFINDER_SET_IDS_BY_TIER: Record<number, ContentId> = {
  1: 'set_pathfinder_t1',
  2: 'set_pathfinder_t2',
  3: 'set_pathfinder_t3',
  4: 'set_pathfinder_t4',
  5: 'set_pathfinder_t5',
  6: 'set_pathfinder_t6',
  7: 'set_pathfinder_t7',
  8: 'set_pathfinder_t8',
  9: 'set_pathfinder_t9',
  10: 'set_pathfinder_t10',
  11: 'set_pathfinder_t11',
  12: 'set_pathfinder_t12',
};

// Canonical reference for apex Pathfinder set (also target of retired set_unified_artisan_pathfinder)
export const UNIFIED_NON_COMBAT_SET_ID: ContentId = PATHFINDER_SET_IDS_BY_TIER[12];

const PATHFINDER_TIER_NAMES: readonly string[] = [
  'Apprentice Pathfinder',
  'Journeyman Pathfinder',
  'Wayfarer Pathfinder',
  'Guildsmith Pathfinder',
  'Silverhand Pathfinder',
  'Gilded Artisan',
  'Duskweaver Artisan',
  'Starforged Artisan',
  'Voidtouched Artisan',
  'Aetherium Grandmaster',
  'Celestial Sovereign',
  'Worldstone Ascendant',
];

const UNIFIED_NON_COMBAT_SLOTS: readonly {
  slot: EquipSlotId;
  suffix: string;
  label: string;
  imageKey: string;
  mult: number;
  isArmor: boolean;
}[] = [
  { slot: 'head', suffix: 'helm', label: 'Cowl', imageKey: 'item_helm', mult: 0.9, isArmor: true },
  { slot: 'chest', suffix: 'chest', label: 'Apron Tunic', imageKey: 'item_armor_chest', mult: 1.3, isArmor: true },
  { slot: 'legs', suffix: 'legs', label: 'Trousers', imageKey: 'item_armor_chest', mult: 1.1, isArmor: true },
  { slot: 'feet', suffix: 'feet', label: 'Strider Boots', imageKey: 'item_boots', mult: 0.85, isArmor: true },
  { slot: 'ring_1', suffix: 'ring1', label: 'Artisan Signet', imageKey: 'item_jewelry', mult: 0.85, isArmor: false },
  { slot: 'ring_2', suffix: 'ring2', label: 'Pathfinder Band', imageKey: 'item_jewelry', mult: 0.85, isArmor: false },
  { slot: 'earring_1', suffix: 'ear1', label: 'Focus Stud', imageKey: 'item_jewelry', mult: 0.8, isArmor: false },
  { slot: 'earring_2', suffix: 'ear2', label: 'Precision Drop', imageKey: 'item_jewelry', mult: 0.8, isArmor: false },
  { slot: 'necklace', suffix: 'neck', label: 'Guild Medallion', imageKey: 'item_jewelry', mult: 1.15, isArmor: false },
  { slot: 'belt', suffix: 'belt', label: 'Utility Sash', imageKey: 'item_gloves', mult: 1.05, isArmor: false },
];

for (const row of T12_LADDER_TABLES) {
  const t = row.tier;
  const setId = PATHFINDER_SET_IDS_BY_TIER[t];
  const tierName = PATHFINDER_TIER_NAMES[t - 1];
  const [minLv, maxLv] = TIER_LEVEL_BANDS[t] ?? [1, 30];
  const scale = Math.round(Math.pow(1.24, t - 1) * 100) / 100;
  const dur = Math.round(120 + t * 75);
  const valBase = Math.round(row.valueBase * 7.5);
  const stTier = t >= 9 ? 3 : t >= 5 ? 2 : 1;
  const tierPieceIds: ContentId[] = [];

  for (const s of UNIFIED_NON_COMBAT_SLOTS) {
    const id = `item_pathfinder_t${t}_${s.suffix}`;
    const nameKey = `item.${id.replace(/^item_/, '')}.name`;
    const descKey = `item.${id.replace(/^item_/, '')}.desc`;
    const itemName = `${tierName} ${s.label}`;
    SET_STRINGS[nameKey] = itemName;
    SET_STRINGS[descKey] =
      `${tierName} universal lifeskill gear (${s.slot}). Unlocks 2/4/6/8/10pc bonuses across all 126 non-combat skills + Tool Belt Master Synergy.`;

    const primaryMat = s.isArmor ? row.fiberMat : row.gemMat;
    const itemDef: ItemDef = {
      id,
      nameKey,
      descriptionKey: descKey,
      imageKey: s.imageKey,
      kind: 'equipment',
      materialId: primaryMat,
      equipSlot: s.slot,
      setId,
      archetypeTag: 'non_combat_unified',
      progressionBand: row.band,
      tierIndex: t,
      baseStats: s.isArmor
        ? {
            defense: Math.round(4 * scale * s.mult),
            luck: Math.round(6 * scale * s.mult),
            maxHp: Math.round(16 * scale * s.mult),
          }
        : {
            luck: Math.round(8 * scale * s.mult),
            maxHp: Math.round(12 * scale * s.mult),
          },
      baseDurability: dur,
      baseValue: Math.round(valBase * s.mult),
      stackable: false,
      salvageYieldRatio: 0.5,
      salvageOutputs: [{ itemId: s.isArmor ? row.boltItem : row.ingotItem, quantity: Math.max(1, Math.ceil(t / 3)) }],
      repairCost: {
        goldPerDurability: 0.25 + t * 0.1,
        materialItemId: s.isArmor ? row.boltItem : row.ingotItem,
        materialQty: 1,
        fieldFailChance: 0.12,
      },
      tags: ['non_combat_unified', s.isArmor ? 'armor' : 'jewelry', `t${t}`, `band_${row.band}`],
    };
    SET_ITEMS.push(itemDef);
    SET_DROP_POOLS_BY_BAND[row.band].push(id);
    tierPieceIds.push(id);

    const recId = `rec_craft_pathfinder_t${t}_${s.suffix}`;
    const recNameKey = `recipe.${recId.replace(/^rec_/, '')}.name`;
    SET_STRINGS[recNameKey] = `Craft ${itemName}`;
    SET_RECIPES.push({
      id: recId,
      nameKey: recNameKey,
      skillId: s.isArmor ? 'tailoring' : 'jewelrycrafting',
      levelReq: Math.min(500, row.craftLevelReq + (t === 12 ? 20 : 4)),
      stationReq: {
        stationId: s.isArmor ? 'station_loom' : 'station_jeweler_bench',
        minTier: stTier,
      },
      durationTicks: row.durationTicks,
      inputs: s.isArmor
        ? [
            { itemId: row.boltItem, quantity: 2 },
            { itemId: row.leatherItem, quantity: 1 },
          ]
        : [
            { itemId: row.ingotItem, quantity: 2 },
            { itemId: row.cutGemItem, quantity: 1 },
          ],
      outputs: [{ itemId: id, minQty: 1, maxQty: 1 }],
      byproducts: [],
      xp: Math.round(row.xp * 1.65),
      masteryXp: Math.round(row.masteryXp * 1.4),
      failureChance: 0.03,
      failureRule: {
        consumeInputs: true,
        partialXpRatio: 0.25,
        toolWearMult: 1,
      },
      tierRollWeights: TIER_CRAFT_WEIGHTS[row.band],
      allowsHighTierCraft: row.allowsHighTierCraft,
      unlockConditions: [],
      tags: ['non_combat_unified', `t${t}`, `band_${row.band}`],
    });
  }

  const pfNameKey = `set.${setId}.name`;
  const pfDescKey = `set.${setId}.desc`;
  SET_STRINGS[pfNameKey] = `${tierName} Regalia`;
  SET_STRINGS[pfDescKey] =
    `Universal 10-piece Lifeskill Set (${minLv}–${maxLv}) boosting all 126 non-combat skills. Scales with Tier & Rarity and unlocks Tool Belt Master Synergy.`;

  EQUIPMENT_SETS.push({
    id: setId,
    nameKey: pfNameKey,
    descriptionKey: pfDescKey,
    archetypeTag: 'non_combat_unified',
    appliesToAllNonCombat: true,
    tierIndex: t,
    progressionBand: row.band,
    minLevel: minLv,
    maxLevel: maxLv,
    pieceItemIds: tierPieceIds,
    bonuses: [
      {
        requiredPieces: 2,
        bonusSlotScope: 'armor_jewelry',
        label: '2pc Pathfinder Focus',
        description: '+5% All Non-Combat Speed, +6% All Non-Combat XP (scales with Tier & Rarity)',
        modifiers: [
          { stat: 'speedPct', op: 'add', value: 5 },
          { stat: 'xpPct', op: 'add', value: 6 },
        ],
      },
      {
        requiredPieces: 4,
        bonusSlotScope: 'armor_jewelry',
        label: '4pc Artisan Rhythm',
        description: '+6% Non-Combat Yield, +0.20 Quality Score, +3% Failure Reduction',
        modifiers: [
          { stat: 'yieldPct', op: 'add', value: 6 },
          { stat: 'qsBonus', op: 'add', value: 0.2 },
          { stat: 'failReductionPct', op: 'add', value: 3 },
        ],
      },
      {
        requiredPieces: 6,
        bonusSlotScope: 'armor_jewelry',
        label: '6pc Guild Mastery',
        description: '+8% Non-Combat Speed, +8% Mastery XP, +6% Offline Efficiency',
        modifiers: [
          { stat: 'speedPct', op: 'add', value: 8 },
          { stat: 'masteryXpPct', op: 'add', value: 8 },
          { stat: 'offlineEfficiencyPct', op: 'add', value: 6 },
        ],
      },
      {
        requiredPieces: 8,
        bonusSlotScope: 'armor_jewelry',
        label: '8pc Grand Harmony',
        description: '+10% Non-Combat Yield, +5% Double Craft/Gather, +0.30 Quality Score',
        modifiers: [
          { stat: 'yieldPct', op: 'add', value: 10 },
          { stat: 'doubleCraftPct', op: 'add', value: 5 },
          { stat: 'qsBonus', op: 'add', value: 0.3 },
        ],
      },
      {
        requiredPieces: 10,
        bonusSlotScope: 'armor_jewelry',
        label: '10pc Sovereign Artisan',
        description: '+12% Non-Combat Speed & XP, +6% Double Output, +8% Offline Efficiency',
        modifiers: [
          { stat: 'speedPct', op: 'add', value: 12 },
          { stat: 'xpPct', op: 'add', value: 12 },
          { stat: 'doubleCraftPct', op: 'add', value: 6 },
          { stat: 'offlineEfficiencyPct', op: 'add', value: 8 },
        ],
      },
      {
        requiredPieces: 10,
        bonusSlotScope: 'armor_jewelry',
        requiresToolBeltSynergy: true,
        label: '10pc + Tool Belt Master Synergy',
        description:
          'Equipped Tool Belt tools complete the Master Set: +15% Speed, +15% Yield, +0.55 QS, +10% Double Output, +10% Failure Reduction, +12% Mastery XP, +12% Offline Efficiency (scales with Tool Belt Tier & Rarity)',
        modifiers: [
          { stat: 'speedPct', op: 'add', value: 15 },
          { stat: 'yieldPct', op: 'add', value: 15 },
          { stat: 'qsBonus', op: 'add', value: 0.55 },
          { stat: 'doubleCraftPct', op: 'add', value: 10 },
          { stat: 'failReductionPct', op: 'add', value: 10 },
          { stat: 'masteryXpPct', op: 'add', value: 12 },
          { stat: 'offlineEfficiencyPct', op: 'add', value: 12 },
        ],
      },
    ],
  });
}

// Add T5/T8/T12 Tool Belt tools to endgame drop pools
SET_DROP_POOLS_BY_BAND[3].push(...T12_TOOL_DROP_IDS_BY_BAND[3]);
SET_DROP_POOLS_BY_BAND[4].push(...T12_TOOL_DROP_IDS_BY_BAND[4]);
SET_DROP_POOLS_BY_BAND[5].push(...T12_TOOL_DROP_IDS_BY_BAND[5]);

// ====================================================================
// 100% GEAR/TOOL OBTAINABILITY GUARANTEE (0 Orphaned Equipment/Tools)
// ====================================================================
const PREEXISTING_ARTISAN_TOOLS: { itemId: ContentId; label: string; ingotId: ContentId; lv: number }[] = [
  { itemId: 'item_iron_blowpipe', label: 'Iron Blowpipe', ingotId: 'item_iron_ingot', lv: 15 },
  { itemId: 'item_iron_trowel', label: 'Iron Trowel', ingotId: 'item_iron_ingot', lv: 15 },
  { itemId: 'item_silver_loupe', label: 'Silver Jeweler Loupe', ingotId: 'item_silver_ingot', lv: 25 },
  { itemId: 'item_silver_quill', label: 'Silver Scribe Quill', ingotId: 'item_silver_ingot', lv: 25 },
  { itemId: 'item_iron_wrench', label: 'Iron Gear Wrench', ingotId: 'item_iron_ingot', lv: 18 },
  { itemId: 'item_silver_scalpel', label: 'Silver Scalpel', ingotId: 'item_silver_ingot', lv: 25 },
  { itemId: 'item_silver_astrolabe', label: 'Silver Astrolabe', ingotId: 'item_silver_ingot', lv: 28 },
];

for (const pt of PREEXISTING_ARTISAN_TOOLS) {
  SET_DROP_POOLS_BY_BAND[1].push(pt.itemId);
  const rId = `rec_artisan_${pt.itemId.replace(/^item_/, '')}`;
  const rNameKey = `recipe.${rId}.name`;
  SET_STRINGS[rNameKey] = `Forge ${pt.label}`;
  SET_RECIPES.push({
    id: rId,
    nameKey: rNameKey,
    skillId: 'smithing',
    levelReq: pt.lv,
    stationReq: { stationId: 'station_forge', minTier: 1 },
    durationTicks: 30,
    inputs: [
      { itemId: pt.ingotId, quantity: 3 },
      { itemId: 'item_oak_plank', quantity: 1 },
    ],
    outputs: [{ itemId: pt.itemId, minQty: 1, maxQty: 1 }],
    byproducts: [],
    xp: 55,
    masteryXp: 24,
    failureChance: 0.04,
    failureRule: {
      consumeInputs: true,
      partialXpRatio: 0.25,
      wasteItemId: 'item_slag_cinder',
      toolWearMult: 1,
    },
    tierRollWeights: TIER_CRAFT_WEIGHTS[1],
    allowsHighTierCraft: true,
    unlockConditions: [],
    tags: ['tool', 'artisan_tool'],
  });
}

// ============================================================================
// 3. COMPLETE APPEND-ONLY RETIREMENT ALIAS MAPS (v0.7-v1.0.3 -> v1.1.0 252 Sets)
// ============================================================================

// Legacy v0.7.0 21 Category Sets -> Pathfinder T1/T6/T12
const SCRAPPED_CATEGORIES: readonly { category: SkillCategory; toolType: string }[] = [
  { category: 'gathering', toolType: 'pickaxe' },
  { category: 'processing', toolType: 'hammer' },
  { category: 'magic', toolType: 'quill' },
  { category: 'combat', toolType: 'knife' },
  { category: 'rogue', toolType: 'lockpick' },
  { category: 'social', toolType: 'loupe' },
  { category: 'support', toolType: 'astrolabe' },
];
const SCRAPPED_TIER_TO_UNIFIED: Record<1 | 2 | 3, { gearTier: number; toolTier: 5 | 8 | 12 }> = {
  1: { gearTier: 1, toolTier: 5 },
  2: { gearTier: 6, toolTier: 8 },
  3: { gearTier: 12, toolTier: 12 },
};

export const SCRAPPED_CATEGORY_SET_ALIASES: Record<string, string> = {};
for (const sc of SCRAPPED_CATEGORIES) {
  for (const oldTier of [1, 2, 3] as const) {
    const oldSetId = `set_cat_${sc.category}_t${oldTier}`;
    const slug = `cat_${sc.category}_t${oldTier}`;
    const mapped = SCRAPPED_TIER_TO_UNIFIED[oldTier];

    SCRAPPED_CATEGORY_SET_ALIASES[oldSetId] = PATHFINDER_SET_IDS_BY_TIER[mapped.gearTier];

    for (const s of UNIFIED_NON_COMBAT_SLOTS) {
      const oldItemId = `item_${slug}_${s.suffix}`;
      const newItemId = `item_pathfinder_t${mapped.gearTier}_${s.suffix}`;
      const oldRecId = `rec_craft_${slug}_${s.suffix}`;
      const newRecId = `rec_craft_pathfinder_t${mapped.gearTier}_${s.suffix}`;
      SCRAPPED_CATEGORY_SET_ALIASES[oldItemId] = newItemId;
      SCRAPPED_CATEGORY_SET_ALIASES[oldRecId] = newRecId;
      SCRAPPED_CATEGORY_SET_ALIASES[`mast_${oldRecId}`] = `mast_${newRecId}`;
    }

    const oldToolItemId = `item_${slug}_tool`;
    const newToolItemId = `item_t12_tool_${sc.toolType}_t${mapped.toolTier}`;
    const oldToolRecId = `rec_craft_${slug}_tool`;
    const newToolRecId = `rec_t12_tool_${sc.toolType}_t${mapped.toolTier}`;
    SCRAPPED_CATEGORY_SET_ALIASES[oldToolItemId] = newToolItemId;
    SCRAPPED_CATEGORY_SET_ALIASES[`tool_${slug}`] = `tool_t12_${sc.toolType}_t${mapped.toolTier}`;
    SCRAPPED_CATEGORY_SET_ALIASES[oldToolRecId] = newToolRecId;
    SCRAPPED_CATEGORY_SET_ALIASES[`mast_${oldToolRecId}`] = `mast_${newToolRecId}`;
  }
}

const BAND_TO_TIER: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 2,
  2: 4,
  3: 6,
  4: 9,
  5: 12,
};

export const V110_PART2_RETIRED_ALIASES: Record<string, string> = {
  ...V110_RETIRED_SUBV1_ALIASES,
  set_unified_artisan_pathfinder: UNIFIED_NON_COMBAT_SET_ID,
};

// 3A. 40 Retired Legacy Base Class Sets (20 Armor 4pc + 20 Jewelry 6pc) -> Matching Base Class T1-T12 Set
const LEGACY_BASE_CLASS_SPECS: readonly {
  classId: ContentId;
  armorSetId: ContentId;
  jewelrySetId: ContentId;
  band: 1 | 2 | 3 | 4 | 5;
}[] = [
  { classId: 'warrior', armorSetId: 'set_warrior_vanguard_plate', jewelrySetId: 'set_warrior_ironbound_regalia', band: 2 },
  { classId: 'mage', armorSetId: 'set_mage_leyweave_vestments', jewelrySetId: 'set_mage_astral_focus', band: 2 },
  { classId: 'paladin', armorSetId: 'set_paladin_dawnplate', jewelrySetId: 'set_paladin_sunlit_oath', band: 3 },
  { classId: 'berserker', armorSetId: 'set_berserker_bloodfury_hide', jewelrySetId: 'set_berserker_warband_fangs', band: 3 },
  { classId: 'monk', armorSetId: 'set_monk_stillwind_wraps', jewelrySetId: 'set_monk_lotus_beads', band: 2 },
  { classId: 'guardian', armorSetId: 'set_knight_citadel_mail', jewelrySetId: 'set_knight_crown_seals', band: 4 },
  { classId: 'duelist', armorSetId: 'set_duelist_gilded_doublet', jewelrySetId: 'set_duelist_fencer_charms', band: 3 },
  { classId: 'ranger', armorSetId: 'set_ranger_wildstrider_garb', jewelrySetId: 'set_ranger_hawkeye_trinkets', band: 2 },
  { classId: 'marksman', armorSetId: 'set_rogue_nightstep_leathers', jewelrySetId: 'set_rogue_velvet_knuckles', band: 2 },
  { classId: 'assassin', armorSetId: 'set_assassin_voidshroud', jewelrySetId: 'set_assassin_venom_seals', band: 4 },
  { classId: 'beastmaster', armorSetId: 'set_hunter_frostpelt_raiment', jewelrySetId: 'set_hunter_pack_totems', band: 3 },
  { classId: 'lancer', armorSetId: 'set_warden_thornbark_plate', jewelrySetId: 'set_warden_rootbound_gems', band: 4 },
  { classId: 'warlock', armorSetId: 'set_warlock_crimson_pact', jewelrySetId: 'set_warlock_covenant_rings', band: 3 },
  { classId: 'necromancer', armorSetId: 'set_necromancer_ossuary_shroud', jewelrySetId: 'set_necromancer_soul_phylactery', band: 4 },
  { classId: 'druid', armorSetId: 'set_druid_verdant_mantle', jewelrySetId: 'set_druid_amber_circle', band: 2 },
  { classId: 'cleric', armorSetId: 'set_cleric_sanctified_raiment', jewelrySetId: 'set_cleric_chalice_relics', band: 2 },
  { classId: 'shaman', armorSetId: 'set_shaman_stormcaller_pelts', jewelrySetId: 'set_shaman_totem_beads', band: 3 },
  { classId: 'spellblade', armorSetId: 'set_battlemage_spellplate', jewelrySetId: 'set_battlemage_aether_links', band: 4 },
  { classId: 'bard', armorSetId: 'set_bard_starlight_finery', jewelrySetId: 'set_bard_harmonic_chimes', band: 3 },
  { classId: 'artificer', armorSetId: 'set_artificer_clockwork_rig', jewelrySetId: 'set_artificer_aether_cogs', band: 5 },
];

for (const spec of LEGACY_BASE_CLASS_SPECS) {
  const aTier = BAND_TO_TIER[spec.band];
  const jBand = Math.min(5, spec.band + (spec.band < 5 ? 1 : 0)) as 1 | 2 | 3 | 4 | 5;
  const jTier = BAND_TO_TIER[jBand];

  V110_PART2_RETIRED_ALIASES[spec.armorSetId] = `set_${spec.classId}_t${aTier}`;
  V110_PART2_RETIRED_ALIASES[spec.jewelrySetId] = `set_${spec.classId}_t${jTier}`;

  const aSlug = spec.armorSetId.replace(/^set_/, '');
  for (const s of ARMOR_SLOTS) {
    const oldItem = `item_${aSlug}_${s.suffix}`;
    const newItem = `item_${spec.classId}_t${aTier}_${s.suffix}`;
    const oldRec = `rec_craft_${aSlug}_${s.suffix}`;
    const newRec = `rec_craft_${spec.classId}_t${aTier}_${s.suffix}`;
    V110_PART2_RETIRED_ALIASES[oldItem] = newItem;
    V110_PART2_RETIRED_ALIASES[oldRec] = newRec;
    V110_PART2_RETIRED_ALIASES[`mast_${oldRec}`] = `mast_${newRec}`;
  }

  const jSlug = spec.jewelrySetId.replace(/^set_/, '');
  for (const s of JEWELRY_SLOTS) {
    const oldItem = `item_${jSlug}_${s.suffix}`;
    const newItem = `item_${spec.classId}_t${jTier}_${s.suffix}`;
    const oldRec = `rec_craft_${jSlug}_${s.suffix}`;
    const newRec = `rec_craft_${spec.classId}_t${jTier}_${s.suffix}`;
    V110_PART2_RETIRED_ALIASES[oldItem] = newItem;
    V110_PART2_RETIRED_ALIASES[oldRec] = newRec;
    V110_PART2_RETIRED_ALIASES[`mast_${oldRec}`] = `mast_${newRec}`;
  }
}

// 3B. 20 Retired Legacy Subclass Armor Sets -> Matching Base Class T1-T12 Set
const LEGACY_SUBCLASS_SET_SPECS: readonly { setId: ContentId; classId: ContentId; band: 3 | 4 | 5 }[] = [
  { setId: 'set_sub_pyromancer_cinderweave', classId: 'mage', band: 4 },
  { setId: 'set_sub_vanguard_aegis', classId: 'warrior', band: 4 },
  { setId: 'set_sub_templar_radiance', classId: 'paladin', band: 4 },
  { setId: 'set_sub_reaver_bloodiron', classId: 'berserker', band: 4 },
  { setId: 'set_sub_ironfist_gi', classId: 'monk', band: 3 },
  { setId: 'set_sub_cataphract_barding', classId: 'guardian', band: 5 },
  { setId: 'set_sub_blademaster_silk', classId: 'duelist', band: 4 },
  { setId: 'set_sub_sharpshooter_mantle', classId: 'ranger', band: 4 },
  { setId: 'set_sub_shadowstep_garb', classId: 'marksman', band: 4 },
  { setId: 'set_sub_nightblade_veil', classId: 'assassin', band: 5 },
  { setId: 'set_sub_beastmaster_furs', classId: 'beastmaster', band: 4 },
  { setId: 'set_sub_sentinel_barkmail', classId: 'lancer', band: 5 },
  { setId: 'set_sub_hexweaver_vestments', classId: 'warlock', band: 4 },
  { setId: 'set_sub_soulbinder_shroud', classId: 'necromancer', band: 5 },
  { setId: 'set_sub_thornweaver_regalia', classId: 'druid', band: 4 },
  { setId: 'set_sub_oracle_vestments', classId: 'cleric', band: 4 },
  { setId: 'set_sub_stormbringer_hide', classId: 'shaman', band: 4 },
  { setId: 'set_sub_spellblade_harness', classId: 'spellblade', band: 5 },
  { setId: 'set_sub_virtuoso_attire', classId: 'bard', band: 4 },
  { setId: 'set_sub_runesmith_exosuit', classId: 'artificer', band: 5 },
];

for (const sub of LEGACY_SUBCLASS_SET_SPECS) {
  const tier = BAND_TO_TIER[sub.band];
  V110_PART2_RETIRED_ALIASES[sub.setId] = `set_${sub.classId}_t${tier}`;
  const slug = sub.setId.replace(/^set_/, '');
  for (const s of ARMOR_SLOTS) {
    const oldItem = `item_${slug}_${s.suffix}`;
    const newItem = `item_${sub.classId}_t${tier}_${s.suffix}`;
    const oldRec = `rec_craft_${slug}_${s.suffix}`;
    const newRec = `rec_craft_${sub.classId}_t${tier}_${s.suffix}`;
    V110_PART2_RETIRED_ALIASES[oldItem] = newItem;
    V110_PART2_RETIRED_ALIASES[oldRec] = newRec;
    V110_PART2_RETIRED_ALIASES[`mast_${oldRec}`] = `mast_${newRec}`;
  }
}

// 3C. 12 Retired Legacy Weapon Archetype Sets (4x 2H + 8x Paired) -> Matching Base Class Weapons
const LEGACY_WEAPON_2H_ALIASES: readonly { setId: ContentId; itemId: ContentId; classId: ContentId; tier: number }[] = [
  { setId: 'set_wep_sunbreaker_greatsword', itemId: 'item_sunbreaker_greatsword', classId: 'warrior', tier: 6 },
  { setId: 'set_wep_worldsplitter_greataxe', itemId: 'item_worldsplitter_greataxe', classId: 'berserker', tier: 9 },
  { setId: 'set_wep_starwoven_greatstaff', itemId: 'item_starwoven_greatstaff', classId: 'mage', tier: 9 },
  { setId: 'set_wep_aether_warbow', itemId: 'item_aether_warbow', classId: 'ranger', tier: 12 },
];

for (const w of LEGACY_WEAPON_2H_ALIASES) {
  V110_PART2_RETIRED_ALIASES[w.setId] = `set_${w.classId}_t${w.tier}`;
  const newItem = `item_${w.classId}_t${w.tier}_2h`;
  const oldRec = `rec_craft_${w.itemId.replace(/^item_/, '')}`;
  const newRec = `rec_craft_${w.classId}_t${w.tier}_2h`;
  V110_PART2_RETIRED_ALIASES[w.itemId] = newItem;
  V110_PART2_RETIRED_ALIASES[oldRec] = newRec;
  V110_PART2_RETIRED_ALIASES[`mast_${oldRec}`] = `mast_${newRec}`;
}

const LEGACY_WEAPON_PAIR_ALIASES: readonly {
  setId: ContentId;
  mainId: ContentId;
  offId: ContentId;
  classId: ContentId;
  tier: number;
}[] = [
  { setId: 'set_wep_twin_fang_daggers', mainId: 'item_twin_fang_main', offId: 'item_twin_fang_off', classId: 'assassin', tier: 4 },
  { setId: 'set_wep_frostfire_blades', mainId: 'item_frostfire_main', offId: 'item_frostfire_off', classId: 'duelist', tier: 9 },
  { setId: 'set_wep_storm_hatchets', mainId: 'item_storm_hatchet_main', offId: 'item_storm_hatchet_off', classId: 'shaman', tier: 6 },
  { setId: 'set_wep_astral_foci', mainId: 'item_astral_wand_main', offId: 'item_astral_orb_off', classId: 'warlock', tier: 12 },
  { setId: 'set_wep_oakhaven_guard', mainId: 'item_oakhaven_sword', offId: 'item_oakhaven_shield', classId: 'warrior', tier: 2 },
  { setId: 'set_wep_ironhearth_bastion', mainId: 'item_ironhearth_mace', offId: 'item_ironhearth_shield', classId: 'guardian', tier: 6 },
  { setId: 'set_wep_dawnguard_oath', mainId: 'item_dawnguard_blade', offId: 'item_dawnguard_shield', classId: 'paladin', tier: 9 },
  { setId: 'set_wep_worldstone_sovereign', mainId: 'item_sovereign_blade', offId: 'item_sovereign_shield', classId: 'guardian', tier: 12 },
];

for (const wp of LEGACY_WEAPON_PAIR_ALIASES) {
  V110_PART2_RETIRED_ALIASES[wp.setId] = `set_${wp.classId}_t${wp.tier}`;
  const newMain = `item_${wp.classId}_t${wp.tier}_main`;
  const newOff = `item_${wp.classId}_t${wp.tier}_off`;
  const oldMainRec = `rec_craft_${wp.mainId.replace(/^item_/, '')}`;
  const oldOffRec = `rec_craft_${wp.offId.replace(/^item_/, '')}`;
  const newMainRec = `rec_craft_${wp.classId}_t${wp.tier}_main`;
  const newOffRec = `rec_craft_${wp.classId}_t${wp.tier}_off`;
  V110_PART2_RETIRED_ALIASES[wp.mainId] = newMain;
  V110_PART2_RETIRED_ALIASES[wp.offId] = newOff;
  V110_PART2_RETIRED_ALIASES[oldMainRec] = newMainRec;
  V110_PART2_RETIRED_ALIASES[oldOffRec] = newOffRec;
  V110_PART2_RETIRED_ALIASES[`mast_${oldMainRec}`] = `mast_${newMainRec}`;
  V110_PART2_RETIRED_ALIASES[`mast_${oldOffRec}`] = `mast_${newOffRec}`;
}

// 3D. 20 Retired Generic Filler Sets (no Base Class -> Pathfinder Artisan for exact same Slot + Tier)
const LEGACY_FILLER_STYLES = ['traveler', 'mercenary', 'outlander', 'initiate', 'wayfarer_jewels'] as const;
const LEGACY_FILLER_TIER_MAP: Record<1 | 2 | 3 | 4, number> = { 1: 1, 2: 4, 3: 7, 4: 12 };

for (const tierIdx of [1, 2, 3, 4] as const) {
  const targetTier = LEGACY_FILLER_TIER_MAP[tierIdx];
  for (const styleSlug of LEGACY_FILLER_STYLES) {
    const oldSetId = `set_filler_${styleSlug}_t${tierIdx}`;
    V110_PART2_RETIRED_ALIASES[oldSetId] = PATHFINDER_SET_IDS_BY_TIER[targetTier];
    const slots = styleSlug === 'wayfarer_jewels' ? JEWELRY_SLOTS : ARMOR_SLOTS;
    for (const s of slots) {
      const oldItem = `item_filler_${styleSlug}_t${tierIdx}_${s.suffix}`;
      const newItem = `item_pathfinder_t${targetTier}_${s.suffix}`;
      const oldRec = `rec_craft_filler_${styleSlug}_t${tierIdx}_${s.suffix}`;
      const newRec = `rec_craft_pathfinder_t${targetTier}_${s.suffix}`;
      V110_PART2_RETIRED_ALIASES[oldItem] = newItem;
      V110_PART2_RETIRED_ALIASES[oldRec] = newRec;
      V110_PART2_RETIRED_ALIASES[`mast_${oldRec}`] = `mast_${newRec}`;
    }
  }
}
