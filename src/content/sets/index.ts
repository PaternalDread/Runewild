// Modular 12-Slot Equipment & Full Set Pool Builders (v0.9.0).
// Builds via compact typed tables/loops:
// - 40 Base Class Sets (20 classes x [1 Armor 4pc + 1 Jewelry 6pc])
// - 20 Subclass Armor Sets (20 subclasses with subclassAbilityBoost)
// - 12 Weapon Archetype Sets (4x 2H 1pc Mastery, 4x Dual-Wield 2pc, 4x 1H+Shield 2pc)
// - 1 Unified All-Around Non-Combat ("Pathfinder Artisan") Gear Family (10 pieces x T1–T12 = 120 items,
//   2/4/6/8/10pc breakpoints + 25-tool Tool Belt Master Synergy boosting all 126 non-combat skills!)
// - 20 Generic Filler Sets (4 bands x 5 styles, flat stats, NO set bonuses)
// Total active sets: 93 (zero per-category skiller armor clutter).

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
import { T12_LADDER_TABLES, T12_TOOL_DROP_IDS_BY_BAND } from '../ladders/t12Ladders';
import {
  V100_SET_DROP_POOLS_BY_BAND,
  V100_SUBCLASS_SETS,
  V100_SUBCLASS_SET_ITEMS,
  V100_SUBCLASS_SET_RECIPES,
  V100_SUBCLASS_SET_STRINGS,
} from './v100SubclassSets';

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

const BAND_CONFIG: Record<
  1 | 2 | 3 | 4 | 5,
  {
    minLevel: number;
    maxLevel: number;
    craftLevel: number;
    materialId: ContentId;
    ingotId: ContentId;
    secondaryId: ContentId;
    statScale: number;
    durability: number;
    valueBase: number;
    tierWeights: Record<ItemTierId, number>;
    allowsHighTier: boolean;
  }
> = {
  1: {
    minLevel: 1,
    maxLevel: 80,
    craftLevel: 8,
    materialId: 'mat_bronze',
    ingotId: 'item_bronze_ingot',
    secondaryId: 'item_birch_log',
    statScale: 1.0,
    durability: 140,
    valueBase: 110,
    tierWeights: { poor: 4, common: 50, uncommon: 32, rare: 12, epic: 2, artifact: 0, transcendent: 0 },
    allowsHighTier: false,
  },
  2: {
    minLevel: 81,
    maxLevel: 180,
    craftLevel: 45,
    materialId: 'mat_iron',
    ingotId: 'item_iron_ingot',
    secondaryId: 'item_oak_log',
    statScale: 2.1,
    durability: 220,
    valueBase: 280,
    tierWeights: { poor: 2, common: 36, uncommon: 36, rare: 20, epic: 6, artifact: 0, transcendent: 0 },
    allowsHighTier: false,
  },
  3: {
    minLevel: 181,
    maxLevel: 300,
    craftLevel: 110,
    materialId: 'mat_steel',
    ingotId: 'item_steel_ingot',
    secondaryId: 'item_charcoal',
    statScale: 4.0,
    durability: 340,
    valueBase: 720,
    tierWeights: { poor: 0, common: 22, uncommon: 34, rare: 28, epic: 14, artifact: 2, transcendent: 0 },
    allowsHighTier: true,
  },
  4: {
    minLevel: 301,
    maxLevel: 410,
    craftLevel: 240,
    materialId: 'mat_starmetal',
    ingotId: 'item_starmetal_ingot',
    secondaryId: 'item_bloodwood_plank',
    statScale: 7.2,
    durability: 520,
    valueBase: 1950,
    tierWeights: { poor: 0, common: 10, uncommon: 24, rare: 34, epic: 22, artifact: 8, transcendent: 2 },
    allowsHighTier: true,
  },
  5: {
    minLevel: 411,
    maxLevel: 500,
    craftLevel: 380,
    materialId: 'mat_worldstone',
    ingotId: 'item_worldstone_ingot',
    secondaryId: 'item_aetherwood_plank',
    statScale: 12.5,
    durability: 800,
    valueBase: 5200,
    tierWeights: { poor: 0, common: 4, uncommon: 14, rare: 30, epic: 30, artifact: 16, transcendent: 6 },
    allowsHighTier: true,
  },
};

const ARMOR_SLOTS: readonly {
  slot: EquipSlotId;
  suffix: string;
  label: string;
  imageKey: string;
  mult: number;
}[] = [
  { slot: 'head', suffix: 'helm', label: 'Helm', imageKey: 'item_helm', mult: 0.9 },
  { slot: 'chest', suffix: 'chest', label: 'Chestguard', imageKey: 'item_armor_chest', mult: 1.3 },
  { slot: 'legs', suffix: 'legs', label: 'Legguards', imageKey: 'item_armor_chest', mult: 1.1 },
  { slot: 'feet', suffix: 'feet', label: 'Boots', imageKey: 'item_boots', mult: 0.85 },
];

const JEWELRY_SLOTS: readonly {
  slot: EquipSlotId;
  suffix: string;
  label: string;
  imageKey: string;
  mult: number;
}[] = [
  { slot: 'ring_1', suffix: 'ring1', label: 'Signet', imageKey: 'item_jewelry', mult: 0.85 },
  { slot: 'ring_2', suffix: 'ring2', label: 'Band', imageKey: 'item_jewelry', mult: 0.85 },
  { slot: 'earring_1', suffix: 'ear1', label: 'Drop Earring', imageKey: 'item_jewelry', mult: 0.8 },
  { slot: 'earring_2', suffix: 'ear2', label: 'Stud Earring', imageKey: 'item_jewelry', mult: 0.8 },
  { slot: 'necklace', suffix: 'neck', label: 'Necklace', imageKey: 'item_jewelry', mult: 1.15 },
  { slot: 'belt', suffix: 'belt', label: 'Sash', imageKey: 'item_gloves', mult: 1.05 },
];

function registerSetItemAndRecipe(params: {
  id: ContentId;
  name: string;
  desc: string;
  imageKey: string;
  kind: 'equipment' | 'tool';
  band: 1 | 2 | 3 | 4 | 5;
  equipSlot: EquipSlotId;
  setId?: ContentId;
  archetypeTag?: ItemDef['archetypeTag'];
  isTwoHanded?: boolean;
  skillCategoryTag?: SkillCategory;
  subclassId?: ContentId;
  weaponClass?: string;
  armorWeight?: ItemDef['armorWeight'];
  combatStyle?: CombatStyle;
  allowedClassIds?: ContentId[];
  baseStats: Record<string, number>;
  craftSkillId: ContentId;
  stationId?: ContentId;
  tags: string[];
}): ItemDef {
  const b = BAND_CONFIG[params.band];
  const slug = params.id.replace(/^item_/, '');
  const nameKey = `item.${slug}.name`;
  const descriptionKey = `item.${slug}.desc`;
  SET_STRINGS[nameKey] = params.name;
  SET_STRINGS[descriptionKey] = params.desc;

  const item: ItemDef = {
    id: params.id,
    nameKey,
    descriptionKey,
    imageKey: params.imageKey,
    kind: params.kind,
    materialId: b.materialId,
    equipSlot: params.equipSlot,
    setId: params.setId,
    archetypeTag: params.archetypeTag,
    isTwoHanded: params.isTwoHanded,
    progressionBand: params.band,
    skillCategoryTag: params.skillCategoryTag,
    subclassId: params.subclassId,
    weaponClass: params.weaponClass,
    armorWeight: params.armorWeight,
    combatStyle: params.combatStyle,
    allowedClassIds: params.allowedClassIds,
    baseStats: params.baseStats,
    baseDurability: b.durability,
    baseValue: Math.round(b.valueBase * (params.isTwoHanded ? 1.45 : 1)),
    stackable: false,
    salvageYieldRatio: 0.5,
    salvageOutputs: [{ itemId: b.ingotId, quantity: Math.max(1, params.band) }],
    repairCost: {
      goldPerDurability: 0.35 + params.band * 0.15,
      materialItemId: b.ingotId,
      materialQty: 1,
      fieldFailChance: 0.15,
    },
    tags: params.tags,
  };
  SET_ITEMS.push(item);
  SET_DROP_POOLS_BY_BAND[params.band].push(item.id);

  // Acyclic recipe using strictly raw/refined materials (zero DAG cycles!)
  const recipeId = `rec_craft_${slug}`;
  const recNameKey = `recipe.${slug}.name`;
  SET_STRINGS[recNameKey] = `Craft ${params.name}`;
  SET_RECIPES.push({
    id: recipeId,
    skillId: params.craftSkillId,
    nameKey: recNameKey,
    levelReq: b.craftLevel,
    durationTicks: 40 + params.band * 10,
    stationReq: params.stationId
      ? { stationId: params.stationId, minTier: Math.min(2, Math.max(1, Math.ceil(params.band / 2))) }
      : undefined,
    inputs: [
      { itemId: b.ingotId, quantity: 1 + params.band },
      { itemId: b.secondaryId, quantity: params.band },
    ],
    outputs: [{ itemId: item.id, minQty: 1, maxQty: 1 }],
    byproducts: [],
    xp: Math.round(45 * Math.pow(1.9, params.band - 1)),
    masteryXp: Math.round(25 * Math.pow(1.6, params.band - 1)),
    failureChance: 0.04,
    failureRule: {
      consumeInputs: true,
      partialXpRatio: 0.25,
      wasteItemId: 'item_slag_cinder',
      toolWearMult: 1,
    },
    tierRollWeights: b.tierWeights,
    allowsHighTierCraft: b.allowsHighTier,
    unlockConditions: [],
    tags: ['equipment_set', `band_${params.band}`],
  });

  return item;
}

// ============================================================================
// 1. 40 BASE CLASS SETS (20 Classes x [1 Armor 4pc + 1 Jewelry 6pc])
// ============================================================================

interface BaseClassSetSpec {
  classId: ContentId;
  armorSetId: ContentId;
  armorSetName: string;
  jewelrySetId: ContentId;
  jewelrySetName: string;
  armorWeight: 'cloth' | 'light' | 'medium' | 'heavy';
  primaryStat: 'attack' | 'strength' | 'magicPower' | 'defense';
  secondaryStat: 'armor' | 'maxHp' | 'luck' | 'attack' | 'magicPower' | 'defense';
  band: 1 | 2 | 3 | 4 | 5;
  craftSkillId: ContentId;
}

const BASE_CLASS_SPECS: readonly BaseClassSetSpec[] = [
  // Detailed Sample #1: Warrior Vanguard Plate (Armor) + Ironbound Regalia (Jewelry)
  { classId: 'warrior', armorSetId: 'set_warrior_vanguard_plate', armorSetName: 'Vanguard Plate', jewelrySetId: 'set_warrior_ironbound_regalia', jewelrySetName: 'Ironbound Regalia', armorWeight: 'heavy', primaryStat: 'strength', secondaryStat: 'armor', band: 2, craftSkillId: 'smithing' },
  { classId: 'mage', armorSetId: 'set_mage_leyweave_vestments', armorSetName: 'Leyweave Vestments', jewelrySetId: 'set_mage_astral_focus', jewelrySetName: 'Astral Focus', armorWeight: 'cloth', primaryStat: 'magicPower', secondaryStat: 'luck', band: 2, craftSkillId: 'tailoring' },
  { classId: 'paladin', armorSetId: 'set_paladin_dawnplate', armorSetName: 'Dawnplate Bastion', jewelrySetId: 'set_paladin_sunlit_oath', jewelrySetName: 'Sunlit Oath', armorWeight: 'heavy', primaryStat: 'defense', secondaryStat: 'maxHp', band: 3, craftSkillId: 'smithing' },
  { classId: 'berserker', armorSetId: 'set_berserker_bloodfury_hide', armorSetName: 'Bloodfury Hide', jewelrySetId: 'set_berserker_warband_fangs', jewelrySetName: 'Warband Fangs', armorWeight: 'medium', primaryStat: 'strength', secondaryStat: 'attack', band: 3, craftSkillId: 'leatherworking' },
  { classId: 'monk', armorSetId: 'set_monk_stillwind_wraps', armorSetName: 'Stillwind Wraps', jewelrySetId: 'set_monk_lotus_beads', jewelrySetName: 'Lotus Beads', armorWeight: 'light', primaryStat: 'attack', secondaryStat: 'defense', band: 2, craftSkillId: 'tailoring' },
  { classId: 'guardian', armorSetId: 'set_knight_citadel_mail', armorSetName: 'Citadel Mail', jewelrySetId: 'set_knight_crown_seals', jewelrySetName: 'Crown Seals', armorWeight: 'heavy', primaryStat: 'defense', secondaryStat: 'armor', band: 4, craftSkillId: 'smithing' },
  { classId: 'duelist', armorSetId: 'set_duelist_gilded_doublet', armorSetName: 'Gilded Doublet', jewelrySetId: 'set_duelist_fencer_charms', jewelrySetName: 'Fencer Charms', armorWeight: 'light', primaryStat: 'attack', secondaryStat: 'luck', band: 3, craftSkillId: 'leatherworking' },
  { classId: 'ranger', armorSetId: 'set_ranger_wildstrider_garb', armorSetName: 'Wildstrider Garb', jewelrySetId: 'set_ranger_hawkeye_trinkets', jewelrySetName: 'Hawkeye Trinkets', armorWeight: 'medium', primaryStat: 'attack', secondaryStat: 'luck', band: 2, craftSkillId: 'leatherworking' },
  { classId: 'marksman', armorSetId: 'set_rogue_nightstep_leathers', armorSetName: 'Nightstep Leathers', jewelrySetId: 'set_rogue_velvet_knuckles', jewelrySetName: 'Velvet Knuckles', armorWeight: 'light', primaryStat: 'attack', secondaryStat: 'luck', band: 2, craftSkillId: 'leatherworking' },
  { classId: 'assassin', armorSetId: 'set_assassin_voidshroud', armorSetName: 'Voidshroud Garb', jewelrySetId: 'set_assassin_venom_seals', jewelrySetName: 'Venom Seals', armorWeight: 'light', primaryStat: 'attack', secondaryStat: 'attack', band: 4, craftSkillId: 'leatherworking' },
  { classId: 'beastmaster', armorSetId: 'set_hunter_frostpelt_raiment', armorSetName: 'Frostpelt Raiment', jewelrySetId: 'set_hunter_pack_totems', jewelrySetName: 'Pack Totems', armorWeight: 'medium', primaryStat: 'attack', secondaryStat: 'maxHp', band: 3, craftSkillId: 'leatherworking' },
  { classId: 'lancer', armorSetId: 'set_warden_thornbark_plate', armorSetName: 'Thornbark Plate', jewelrySetId: 'set_warden_rootbound_gems', jewelrySetName: 'Rootbound Gems', armorWeight: 'medium', primaryStat: 'defense', secondaryStat: 'maxHp', band: 4, craftSkillId: 'carpentry' },
  { classId: 'warlock', armorSetId: 'set_warlock_crimson_pact', armorSetName: 'Crimson Pact Robes', jewelrySetId: 'set_warlock_covenant_rings', jewelrySetName: 'Covenant Rings', armorWeight: 'cloth', primaryStat: 'magicPower', secondaryStat: 'maxHp', band: 3, craftSkillId: 'tailoring' },
  { classId: 'necromancer', armorSetId: 'set_necromancer_ossuary_shroud', armorSetName: 'Ossuary Shroud', jewelrySetId: 'set_necromancer_soul_phylactery', jewelrySetName: 'Soul Phylactery', armorWeight: 'cloth', primaryStat: 'magicPower', secondaryStat: 'defense', band: 4, craftSkillId: 'tailoring' },
  { classId: 'druid', armorSetId: 'set_druid_verdant_mantle', armorSetName: 'Verdant Mantle', jewelrySetId: 'set_druid_amber_circle', jewelrySetName: 'Amber Circle', armorWeight: 'light', primaryStat: 'magicPower', secondaryStat: 'maxHp', band: 2, craftSkillId: 'tailoring' },
  { classId: 'cleric', armorSetId: 'set_cleric_sanctified_raiment', armorSetName: 'Sanctified Raiment', jewelrySetId: 'set_cleric_chalice_relics', jewelrySetName: 'Chalice Relics', armorWeight: 'medium', primaryStat: 'magicPower', secondaryStat: 'defense', band: 2, craftSkillId: 'tailoring' },
  { classId: 'shaman', armorSetId: 'set_shaman_stormcaller_pelts', armorSetName: 'Stormcaller Pelts', jewelrySetId: 'set_shaman_totem_beads', jewelrySetName: 'Totem Beads', armorWeight: 'medium', primaryStat: 'magicPower', secondaryStat: 'attack', band: 3, craftSkillId: 'leatherworking' },
  { classId: 'spellblade', armorSetId: 'set_battlemage_spellplate', armorSetName: 'Runed Spellplate', jewelrySetId: 'set_battlemage_aether_links', jewelrySetName: 'Aether Links', armorWeight: 'medium', primaryStat: 'magicPower', secondaryStat: 'attack', band: 4, craftSkillId: 'smithing' },
  { classId: 'bard', armorSetId: 'set_bard_starlight_finery', armorSetName: 'Starlight Finery', jewelrySetId: 'set_bard_harmonic_chimes', jewelrySetName: 'Harmonic Chimes', armorWeight: 'light', primaryStat: 'magicPower', secondaryStat: 'luck', band: 3, craftSkillId: 'tailoring' },
  { classId: 'artificer', armorSetId: 'set_artificer_clockwork_rig', armorSetName: 'Clockwork Rig', jewelrySetId: 'set_artificer_aether_cogs', jewelrySetName: 'Aether Cogs', armorWeight: 'medium', primaryStat: 'magicPower', secondaryStat: 'armor', band: 5, craftSkillId: 'smithing' },
];

for (const spec of BASE_CLASS_SPECS) {
  const b = BAND_CONFIG[spec.band];
  const armorPieceIds: ContentId[] = [];
  for (const s of ARMOR_SLOTS) {
    const id = `item_${spec.armorSetId.replace(/^set_/, '')}_${s.suffix}`;
    const stats: Record<string, number> = {
      [spec.primaryStat]: Math.round(9 * b.statScale * s.mult),
      [spec.secondaryStat]: Math.round(7 * b.statScale * s.mult),
      defense: Math.round(6 * b.statScale * s.mult),
      armor: Math.round((spec.armorWeight === 'heavy' ? 11 : spec.armorWeight === 'medium' ? 8 : 5) * b.statScale * s.mult),
    };
    registerSetItemAndRecipe({
      id,
      name: `${spec.armorSetName} ${s.label}`,
      desc: `Part of the ${spec.armorSetName} 4-piece armor set tailored for the ${spec.classId} discipline.`,
      imageKey: s.imageKey,
      kind: 'equipment',
      band: spec.band,
      equipSlot: s.slot,
      setId: spec.armorSetId,
      archetypeTag: 'armor_4pc',
      armorWeight: spec.armorWeight,
      allowedClassIds: [spec.classId],
      baseStats: stats,
      craftSkillId: spec.craftSkillId,
      stationId: spec.craftSkillId === 'smithing' ? 'station_forge' : undefined,
      tags: ['armor', 'class_set', spec.classId, `band_${spec.band}`],
    });
    armorPieceIds.push(id);
  }

  const aNameKey = `set.${spec.armorSetId}.name`;
  const aDescKey = `set.${spec.armorSetId}.desc`;
  SET_STRINGS[aNameKey] = spec.armorSetName;
  SET_STRINGS[aDescKey] = `Base Class 4-piece Armor Set for ${spec.classId} (Band ${spec.band}).`;
  EQUIPMENT_SETS.push({
    id: spec.armorSetId,
    nameKey: aNameKey,
    descriptionKey: aDescKey,
    archetypeTag: 'armor_4pc',
    classId: spec.classId,
    progressionBand: spec.band,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    pieceItemIds: armorPieceIds,
    bonuses: [
      {
        requiredPieces: 2,
        label: '2pc Set Bonus',
        description: `+${Math.round(14 * b.statScale)} ${spec.primaryStat}, +${Math.round(40 * b.statScale)} Max HP`,
        modifiers: [
          { stat: spec.primaryStat, op: 'add', value: Math.round(14 * b.statScale) },
          { stat: 'maxHp', op: 'add', value: Math.round(40 * b.statScale) },
        ],
      },
      {
        requiredPieces: 4,
        label: '4pc Set Bonus',
        description: `+${Math.round(28 * b.statScale)} ${spec.primaryStat}, +${6 + spec.band * 2}% All Damage, +${4 + spec.band}% Crit`,
        modifiers: [
          { stat: spec.primaryStat, op: 'add', value: Math.round(28 * b.statScale) },
          { stat: 'allDamagePct', op: 'add', value: 6 + spec.band * 2 },
          { stat: 'critChancePct', op: 'add', value: 4 + spec.band },
        ],
      },
    ],
  });

  // Jewelry 6pc Set for the same class
  const jBand = Math.min(5, spec.band + (spec.band < 5 ? 1 : 0)) as 1 | 2 | 3 | 4 | 5;
  const jb = BAND_CONFIG[jBand];
  const jewelryPieceIds: ContentId[] = [];
  for (const s of JEWELRY_SLOTS) {
    const id = `item_${spec.jewelrySetId.replace(/^set_/, '')}_${s.suffix}`;
    registerSetItemAndRecipe({
      id,
      name: `${spec.jewelrySetName} ${s.label}`,
      desc: `Part of the ${spec.jewelrySetName} 6-piece jewelry set attuned to ${spec.classId} mastery.`,
      imageKey: s.imageKey,
      kind: 'equipment',
      band: jBand,
      equipSlot: s.slot,
      setId: spec.jewelrySetId,
      archetypeTag: 'jewelry_6pc',
      allowedClassIds: [spec.classId],
      baseStats: {
        [spec.primaryStat]: Math.round(6 * jb.statScale * s.mult),
        luck: Math.round(5 * jb.statScale * s.mult),
        maxHp: Math.round(18 * jb.statScale * s.mult),
      },
      craftSkillId: 'jewelrycrafting',
      tags: ['jewelry', 'class_set', spec.classId, `band_${jBand}`],
    });
    jewelryPieceIds.push(id);
  }

  const jNameKey = `set.${spec.jewelrySetId}.name`;
  const jDescKey = `set.${spec.jewelrySetId}.desc`;
  SET_STRINGS[jNameKey] = spec.jewelrySetName;
  SET_STRINGS[jDescKey] = `Base Class 6-piece Jewelry Set for ${spec.classId} (Band ${jBand}).`;
  EQUIPMENT_SETS.push({
    id: spec.jewelrySetId,
    nameKey: jNameKey,
    descriptionKey: jDescKey,
    archetypeTag: 'jewelry_6pc',
    classId: spec.classId,
    progressionBand: jBand,
    minLevel: jb.minLevel,
    maxLevel: jb.maxLevel,
    pieceItemIds: jewelryPieceIds,
    bonuses: [
      {
        requiredPieces: 2,
        label: '2pc Set Bonus',
        description: `+${Math.round(12 * jb.statScale)} ${spec.primaryStat}, +${Math.round(10 * jb.statScale)} Luck`,
        modifiers: [
          { stat: spec.primaryStat, op: 'add', value: Math.round(12 * jb.statScale) },
          { stat: 'luck', op: 'add', value: Math.round(10 * jb.statScale) },
        ],
      },
      {
        requiredPieces: 4,
        label: '4pc Set Bonus',
        description: `+${5 + jBand * 2}% Cooldown Reduction, +${4 + jBand}% Crit Chance`,
        modifiers: [
          { stat: 'cooldownReductionPct', op: 'add', value: 5 + jBand * 2 },
          { stat: 'critChancePct', op: 'add', value: 4 + jBand },
        ],
      },
      {
        requiredPieces: 6,
        label: '6pc Set Bonus',
        description: `+${Math.round(35 * jb.statScale)} ${spec.primaryStat}, +${10 + jBand * 3}% All Damage, +${2 + jBand}% Lifesteal`,
        modifiers: [
          { stat: spec.primaryStat, op: 'add', value: Math.round(35 * jb.statScale) },
          { stat: 'allDamagePct', op: 'add', value: 10 + jBand * 3 },
          { stat: 'lifestealPct', op: 'add', value: 2 + jBand },
        ],
      },
    ],
  });
}

// ============================================================================
// 2. 20 SUBCLASS ARMOR SETS (Modify Subclass Abilities via subclassAbilityBoost)
// ============================================================================

const SUBCLASS_SET_SPECS: readonly {
  setId: ContentId;
  name: string;
  classId: ContentId;
  subclassId: ContentId;
  armorWeight: 'cloth' | 'light' | 'medium' | 'heavy';
  stat: 'attack' | 'strength' | 'magicPower' | 'defense';
  band: 3 | 4 | 5;
  dmgBoost: number;
  cdBoost: number;
  healBoost: number;
}[] = [
  // Detailed Sample #2: Pyromancer Cinderweave
  { setId: 'set_sub_pyromancer_cinderweave', name: 'Pyromancer Cinderweave', classId: 'mage', subclassId: 'subclass_pyromancer', armorWeight: 'cloth', stat: 'magicPower', band: 4, dmgBoost: 30, cdBoost: 15, healBoost: 0 },
  { setId: 'set_sub_vanguard_aegis', name: 'Vanguard Aegis Plate', classId: 'warrior', subclassId: 'subclass_vanguard', armorWeight: 'heavy', stat: 'defense', band: 4, dmgBoost: 15, cdBoost: 18, healBoost: 20 },
  { setId: 'set_sub_templar_radiance', name: 'Templar Radiance', classId: 'paladin', subclassId: 'subclass_templar', armorWeight: 'heavy', stat: 'defense', band: 4, dmgBoost: 18, cdBoost: 14, healBoost: 25 },
  { setId: 'set_sub_reaver_bloodiron', name: 'Reaver Bloodiron', classId: 'berserker', subclassId: 'subclass_reaver', armorWeight: 'medium', stat: 'strength', band: 4, dmgBoost: 32, cdBoost: 12, healBoost: 12 },
  { setId: 'set_sub_ironfist_gi', name: 'Ironfist Sacred Gi', classId: 'monk', subclassId: 'subclass_way_of_the_fist', armorWeight: 'light', stat: 'attack', band: 3, dmgBoost: 24, cdBoost: 16, healBoost: 10 },
  { setId: 'set_sub_cataphract_barding', name: 'Cataphract Warplate', classId: 'guardian', subclassId: 'subclass_bastion', armorWeight: 'heavy', stat: 'defense', band: 5, dmgBoost: 22, cdBoost: 18, healBoost: 15 },
  { setId: 'set_sub_blademaster_silk', name: 'Blademaster Duel-Silk', classId: 'duelist', subclassId: 'subclass_swordmaster', armorWeight: 'light', stat: 'attack', band: 4, dmgBoost: 28, cdBoost: 18, healBoost: 0 },
  { setId: 'set_sub_sharpshooter_mantle', name: 'Sharpshooter Mantle', classId: 'ranger', subclassId: 'subclass_sharpshooter', armorWeight: 'medium', stat: 'attack', band: 4, dmgBoost: 30, cdBoost: 14, healBoost: 0 },
  { setId: 'set_sub_shadowstep_garb', name: 'Shadowstep Garb', classId: 'marksman', subclassId: 'subclass_siege_marksman', armorWeight: 'light', stat: 'attack', band: 4, dmgBoost: 28, cdBoost: 16, healBoost: 0 },
  { setId: 'set_sub_nightblade_veil', name: 'Nightblade Veil', classId: 'assassin', subclassId: 'subclass_nightblade', armorWeight: 'light', stat: 'attack', band: 5, dmgBoost: 35, cdBoost: 20, healBoost: 0 },
  { setId: 'set_sub_beastmaster_furs', name: 'Beastmaster Wildfurs', classId: 'beastmaster', subclassId: 'subclass_pack_leader', armorWeight: 'medium', stat: 'attack', band: 4, dmgBoost: 26, cdBoost: 15, healBoost: 12 },
  { setId: 'set_sub_sentinel_barkmail', name: 'Sentinel Barkmail', classId: 'lancer', subclassId: 'subclass_sentinel', armorWeight: 'medium', stat: 'defense', band: 5, dmgBoost: 20, cdBoost: 18, healBoost: 22 },
  { setId: 'set_sub_hexweaver_vestments', name: 'Hexweaver Vestments', classId: 'warlock', subclassId: 'subclass_hexblade', armorWeight: 'cloth', stat: 'magicPower', band: 4, dmgBoost: 30, cdBoost: 15, healBoost: 10 },
  { setId: 'set_sub_soulbinder_shroud', name: 'Soulbinder Shroud', classId: 'necromancer', subclassId: 'subclass_bone_lord', armorWeight: 'cloth', stat: 'magicPower', band: 5, dmgBoost: 32, cdBoost: 18, healBoost: 18 },
  { setId: 'set_sub_thornweaver_regalia', name: 'Thornweaver Regalia', classId: 'druid', subclassId: 'subclass_grove_warden', armorWeight: 'light', stat: 'magicPower', band: 4, dmgBoost: 22, cdBoost: 15, healBoost: 28 },
  { setId: 'set_sub_oracle_vestments', name: 'Oracle Vestments', classId: 'cleric', subclassId: 'subclass_priest', armorWeight: 'medium', stat: 'magicPower', band: 4, dmgBoost: 16, cdBoost: 18, healBoost: 35 },
  { setId: 'set_sub_stormbringer_hide', name: 'Stormbringer Hide', classId: 'shaman', subclassId: 'subclass_stormcaller', armorWeight: 'medium', stat: 'magicPower', band: 4, dmgBoost: 28, cdBoost: 16, healBoost: 10 },
  { setId: 'set_sub_spellblade_harness', name: 'Spellblade Harness', classId: 'spellblade', subclassId: 'subclass_runeblade', armorWeight: 'medium', stat: 'magicPower', band: 5, dmgBoost: 34, cdBoost: 18, healBoost: 8 },
  { setId: 'set_sub_virtuoso_attire', name: 'Virtuoso Attire', classId: 'bard', subclassId: 'subclass_virtuoso', armorWeight: 'light', stat: 'magicPower', band: 4, dmgBoost: 22, cdBoost: 20, healBoost: 22 },
  { setId: 'set_sub_runesmith_exosuit', name: 'Runesmith Exosuit', classId: 'artificer', subclassId: 'subclass_engineer', armorWeight: 'medium', stat: 'magicPower', band: 5, dmgBoost: 30, cdBoost: 20, healBoost: 12 },
];

for (const sub of SUBCLASS_SET_SPECS) {
  const b = BAND_CONFIG[sub.band];
  const pieces: ContentId[] = [];
  for (const s of ARMOR_SLOTS) {
    const id = `item_${sub.setId.replace(/^set_/, '')}_${s.suffix}`;
    registerSetItemAndRecipe({
      id,
      name: `${sub.name} ${s.label}`,
      desc: `Subclass Armor Set piece attuned to ${sub.subclassId.replace(/^subclass_/, '')}, amplifying signature subclass abilities.`,
      imageKey: s.imageKey,
      kind: 'equipment',
      band: sub.band,
      equipSlot: s.slot,
      setId: sub.setId,
      archetypeTag: 'subclass_armor',
      armorWeight: sub.armorWeight,
      subclassId: sub.subclassId,
      allowedClassIds: [sub.classId],
      baseStats: {
        [sub.stat]: Math.round(12 * b.statScale * s.mult),
        defense: Math.round(8 * b.statScale * s.mult),
        armor: Math.round(9 * b.statScale * s.mult),
        maxHp: Math.round(28 * b.statScale * s.mult),
      },
      craftSkillId: sub.armorWeight === 'heavy' ? 'smithing' : sub.armorWeight === 'cloth' ? 'tailoring' : 'leatherworking',
      tags: ['armor', 'subclass_set', sub.classId, sub.subclassId, `band_${sub.band}`],
    });
    pieces.push(id);
  }
  const nKey = `set.${sub.setId}.name`;
  const dKey = `set.${sub.setId}.desc`;
  SET_STRINGS[nKey] = sub.name;
  SET_STRINGS[dKey] = `4-piece Subclass Armor Set directly empowering ${sub.subclassId.replace(/^subclass_/, '')} abilities.`;
  EQUIPMENT_SETS.push({
    id: sub.setId,
    nameKey: nKey,
    descriptionKey: dKey,
    archetypeTag: 'subclass_armor',
    classId: sub.classId,
    subclassId: sub.subclassId,
    progressionBand: sub.band,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    pieceItemIds: pieces,
    bonuses: [
      {
        requiredPieces: 2,
        label: '2pc Subclass Resonance',
        description: `+${Math.round(22 * b.statScale)} ${sub.stat}, +${Math.round(sub.cdBoost * 0.5)}% Subclass Ability CDR`,
        modifiers: [{ stat: sub.stat, op: 'add', value: Math.round(22 * b.statScale) }],
        subclassAbilityBoost: {
          subclassId: sub.subclassId,
          cooldownReductionPct: Math.round(sub.cdBoost * 0.5),
        },
      },
      {
        requiredPieces: 4,
        label: '4pc Subclass Mastery',
        description: `+${sub.dmgBoost}% Subclass Ability Damage, +${sub.cdBoost}% CDR${sub.healBoost > 0 ? `, +${sub.healBoost}% Heal` : ''}`,
        modifiers: [
          { stat: 'allDamagePct', op: 'add', value: 12 },
          { stat: 'critDamageMult', op: 'add', value: 0.25 },
        ],
        subclassAbilityBoost: {
          subclassId: sub.subclassId,
          damageMultPct: sub.dmgBoost,
          cooldownReductionPct: sub.cdBoost,
          healMultPct: sub.healBoost,
        },
      },
    ],
  });
}

// ============================================================================
// 3. 12 WEAPON ARCHETYPE SETS (4x 2H Mastery, 4x Dual-Wield Pair, 4x 1H+Shield)
// ============================================================================

// 3A. 4 Two-Handed Weapon Mastery Sets (1pc in main_hand, occupies off_hand)
const WEAPON_2H_SPECS: readonly {
  setId: ContentId;
  name: string;
  itemId: ContentId;
  itemName: string;
  weaponClass: string;
  combatStyle: CombatStyle;
  band: 1 | 2 | 3 | 4 | 5;
  imageKey: string;
  primaryStat: 'strength' | 'attack' | 'magicPower';
}[] = [
  // Detailed Sample #3A: Sunbreaker Greatsword (2H)
  { setId: 'set_wep_sunbreaker_greatsword', name: 'Sunbreaker 2H Mastery', itemId: 'item_sunbreaker_greatsword', itemName: 'Sunbreaker Greatsword', weaponClass: 'blades', combatStyle: 'melee', band: 3, imageKey: 'item_weapon_blade', primaryStat: 'strength' },
  { setId: 'set_wep_worldsplitter_greataxe', name: 'Worldsplitter 2H Mastery', itemId: 'item_worldsplitter_greataxe', itemName: 'Worldsplitter Greataxe', weaponClass: 'axes', combatStyle: 'melee', band: 4, imageKey: 'item_weapon_blade', primaryStat: 'strength' },
  { setId: 'set_wep_starwoven_greatstaff', name: 'Starwoven 2H Mastery', itemId: 'item_starwoven_greatstaff', itemName: 'Starwoven Greatstaff', weaponClass: 'staves', combatStyle: 'magic', band: 4, imageKey: 'item_wand', primaryStat: 'magicPower' },
  { setId: 'set_wep_aether_warbow', name: 'Aether Warbow 2H Mastery', itemId: 'item_aether_warbow', itemName: 'Aether Warbow', weaponClass: 'bows', combatStyle: 'ranged', band: 5, imageKey: 'item_weapon_blade', primaryStat: 'attack' },
];

for (const w of WEAPON_2H_SPECS) {
  const b = BAND_CONFIG[w.band];
  registerSetItemAndRecipe({
    id: w.itemId,
    name: w.itemName,
    desc: `Two-handed weapon occupying both Main Hand and Off-Hand slots. Activates 1pc ${w.name} immediately.`,
    imageKey: w.imageKey,
    kind: 'equipment',
    band: w.band,
    equipSlot: 'main_hand',
    setId: w.setId,
    archetypeTag: 'weapon_2h',
    isTwoHanded: true,
    weaponClass: w.weaponClass,
    combatStyle: w.combatStyle,
    baseStats: {
      [w.primaryStat]: Math.round(28 * b.statScale),
      attack: Math.round(22 * b.statScale),
    },
    craftSkillId: w.combatStyle === 'melee' ? 'smithing' : 'carpentry',
    tags: ['weapon', 'two_handed', 'weapon_set', `band_${w.band}`],
  });
  const nKey = `set.${w.setId}.name`;
  const dKey = `set.${w.setId}.desc`;
  SET_STRINGS[nKey] = w.name;
  SET_STRINGS[dKey] = `1-piece Two-Handed Weapon Mastery Set (occupies Main Hand + Off-Hand).`;
  EQUIPMENT_SETS.push({
    id: w.setId,
    nameKey: nKey,
    descriptionKey: dKey,
    archetypeTag: 'weapon_2h',
    progressionBand: w.band,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    pieceItemIds: [w.itemId],
    bonuses: [
      {
        requiredPieces: 1,
        label: '1pc Two-Handed Mastery',
        description: `+${Math.round(24 * b.statScale)} ${w.primaryStat}, +${12 + w.band * 2}% All Damage, +0.35 Crit Damage`,
        modifiers: [
          { stat: w.primaryStat, op: 'add', value: Math.round(24 * b.statScale) },
          { stat: 'allDamagePct', op: 'add', value: 12 + w.band * 2 },
          { stat: 'critDamageMult', op: 'add', value: 0.35 },
        ],
      },
    ],
  });
}

// 3B. 8 Paired Weapon Sets (4x Dual-Wield + 4x 1H+Shield)
const WEAPON_PAIR_SPECS: readonly {
  setId: ContentId;
  name: string;
  mainId: ContentId;
  mainName: string;
  offId: ContentId;
  offName: string;
  mainWeaponClass: string;
  offWeaponClass: string;
  isShieldPair: boolean;
  combatStyle: CombatStyle;
  band: 1 | 2 | 3 | 4 | 5;
}[] = [
  // Detailed Sample #3B: Twin Fang Daggers (Dual-Wield Pair)
  { setId: 'set_wep_twin_fang_daggers', name: 'Twin Fang Pair', mainId: 'item_twin_fang_main', mainName: 'Twin Fang Kris', offId: 'item_twin_fang_off', offName: 'Twin Fang Stiletto', mainWeaponClass: 'daggers', offWeaponClass: 'daggers', isShieldPair: false, combatStyle: 'melee', band: 2 },
  { setId: 'set_wep_frostfire_blades', name: 'Frostfire Twinblades', mainId: 'item_frostfire_main', mainName: 'Emberfang Saber', offId: 'item_frostfire_off', offName: 'Rimebite Dirk', mainWeaponClass: 'blades', offWeaponClass: 'blades', isShieldPair: false, combatStyle: 'melee', band: 4 },
  { setId: 'set_wep_storm_hatchets', name: 'Storm-Claw Hatchets', mainId: 'item_storm_hatchet_main', mainName: 'Gale-Edge Hatchet', offId: 'item_storm_hatchet_off', offName: 'Thunder-Edge Hatchet', mainWeaponClass: 'axes', offWeaponClass: 'axes', isShieldPair: false, combatStyle: 'melee', band: 3 },
  { setId: 'set_wep_astral_foci', name: 'Astral Conduit Pair', mainId: 'item_astral_wand_main', mainName: 'Astral Spire Wand', offId: 'item_astral_orb_off', offName: 'Astral Conduit Orb', mainWeaponClass: 'focus', offWeaponClass: 'focus', isShieldPair: false, combatStyle: 'magic', band: 5 },
  // 4x 1H + Shield Paired Sets
  { setId: 'set_wep_oakhaven_guard', name: 'Oakhaven Guard Arms', mainId: 'item_oakhaven_sword', mainName: 'Oakhaven Broadsword', offId: 'item_oakhaven_shield', offName: 'Oakhaven Kite Shield', mainWeaponClass: 'blades', offWeaponClass: 'shield', isShieldPair: true, combatStyle: 'melee', band: 1 },
  { setId: 'set_wep_ironhearth_bastion', name: 'Ironhearth Bastion Arms', mainId: 'item_ironhearth_mace', mainName: 'Ironhearth Warhammer', offId: 'item_ironhearth_shield', offName: 'Ironhearth Bulwark', mainWeaponClass: 'hammers', offWeaponClass: 'shield', isShieldPair: true, combatStyle: 'melee', band: 3 },
  { setId: 'set_wep_dawnguard_oath', name: 'Dawnguard Oath Arms', mainId: 'item_dawnguard_blade', mainName: 'Dawnguard Sunblade', offId: 'item_dawnguard_shield', offName: 'Dawnguard Aegis', mainWeaponClass: 'blades', offWeaponClass: 'shield', isShieldPair: true, combatStyle: 'melee', band: 4 },
  { setId: 'set_wep_worldstone_sovereign', name: 'Worldstone Sovereign Arms', mainId: 'item_sovereign_blade', mainName: 'Worldstone Sovereign Blade', offId: 'item_sovereign_shield', offName: 'Worldstone Sovereign Ward', mainWeaponClass: 'blades', offWeaponClass: 'shield', isShieldPair: true, combatStyle: 'melee', band: 5 },
];

for (const wp of WEAPON_PAIR_SPECS) {
  const b = BAND_CONFIG[wp.band];
  registerSetItemAndRecipe({
    id: wp.mainId,
    name: wp.mainName,
    desc: `Main-hand weapon of the ${wp.name} 2-piece weapon set.`,
    imageKey: wp.combatStyle === 'magic' ? 'item_wand' : 'item_weapon_blade',
    kind: 'equipment',
    band: wp.band,
    equipSlot: 'main_hand',
    setId: wp.setId,
    archetypeTag: 'weapon_pair',
    weaponClass: wp.mainWeaponClass,
    combatStyle: wp.combatStyle,
    baseStats:
      wp.combatStyle === 'magic'
        ? { magicPower: Math.round(16 * b.statScale), attack: Math.round(10 * b.statScale) }
        : { attack: Math.round(16 * b.statScale), strength: Math.round(14 * b.statScale) },
    craftSkillId: 'smithing',
    tags: ['weapon', 'main_hand', 'weapon_set', `band_${wp.band}`],
  });
  registerSetItemAndRecipe({
    id: wp.offId,
    name: wp.offName,
    desc: `Off-hand companion of the ${wp.name} 2-piece weapon set.`,
    imageKey: wp.isShieldPair ? 'item_shield' : wp.combatStyle === 'magic' ? 'item_jewelry' : 'item_weapon_blade',
    kind: 'equipment',
    band: wp.band,
    equipSlot: 'off_hand',
    setId: wp.setId,
    archetypeTag: 'weapon_pair',
    weaponClass: wp.offWeaponClass,
    combatStyle: wp.combatStyle,
    baseStats: wp.isShieldPair
      ? { defense: Math.round(16 * b.statScale), armor: Math.round(20 * b.statScale), maxHp: Math.round(30 * b.statScale) }
      : wp.combatStyle === 'magic'
        ? { magicPower: Math.round(14 * b.statScale), luck: Math.round(8 * b.statScale) }
        : { attack: Math.round(13 * b.statScale), strength: Math.round(11 * b.statScale) },
    craftSkillId: 'smithing',
    tags: [wp.isShieldPair ? 'shield' : 'weapon', 'off_hand', 'weapon_set', `band_${wp.band}`],
  });
  const nKey = `set.${wp.setId}.name`;
  const dKey = `set.${wp.setId}.desc`;
  SET_STRINGS[nKey] = wp.name;
  SET_STRINGS[dKey] = wp.isShieldPair
    ? `2-piece 1H + Shield Paired Set granting block, armor, and counter-offense.`
    : `2-piece Dual-Wield Paired Set granting rapid strikes, crit, and lifesteal.`;
  EQUIPMENT_SETS.push({
    id: wp.setId,
    nameKey: nKey,
    descriptionKey: dKey,
    archetypeTag: 'weapon_pair',
    progressionBand: wp.band,
    minLevel: b.minLevel,
    maxLevel: b.maxLevel,
    pieceItemIds: [wp.mainId, wp.offId],
    bonuses: [
      {
        requiredPieces: 2,
        label: wp.isShieldPair ? '2pc Bulwark Synergy' : '2pc Twin-Strike Synergy',
        description: wp.isShieldPair
          ? `+${10 + wp.band * 2}% Block, +${Math.round(25 * b.statScale)} Armor, +${8 + wp.band * 2}% All Damage`
          : `+${8 + wp.band * 2}% Crit Chance, +${3 + wp.band}% Lifesteal, +${10 + wp.band * 2}% All Damage`,
        modifiers: wp.isShieldPair
          ? [
              { stat: 'blockPct', op: 'add', value: 10 + wp.band * 2 },
              { stat: 'armor', op: 'add', value: Math.round(25 * b.statScale) },
              { stat: 'allDamagePct', op: 'add', value: 8 + wp.band * 2 },
            ]
          : [
              { stat: 'critChancePct', op: 'add', value: 8 + wp.band * 2 },
              { stat: 'lifestealPct', op: 'add', value: 3 + wp.band },
              { stat: 'allDamagePct', op: 'add', value: 10 + wp.band * 2 },
            ],
      },
    ],
  });
}

// ============================================================================
// 4. UNIFIED ALL-AROUND NON-COMBAT ("PATHFINDER ARTISAN") GEAR FAMILY (T1–T12)
// 10 Non-Combat Pieces (Head, Chest, Legs, Feet, Ring 1/2, Earring 1/2, Necklace, Belt)
// Scalable across ALL 12 Material Tiers (Lv 1–500) & Poor -> Transcendent rarity.
// Leaves main_hand / off_hand free for combat weapons; empowers with 25-tool Tool Belt Synergy!
// ============================================================================

export const UNIFIED_NON_COMBAT_SET_ID: ContentId = 'set_unified_artisan_pathfinder';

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

const unifiedPieceIds: ContentId[] = [];

for (const row of T12_LADDER_TABLES) {
  const t = row.tier;
  const tierName = PATHFINDER_TIER_NAMES[t - 1];
  const scale = Math.round(Math.pow(1.24, t - 1) * 100) / 100;
  const dur = Math.round(120 + t * 75);
  const valBase = Math.round(row.valueBase * 7.5);
  const stTier = t >= 9 ? 3 : t >= 5 ? 2 : 1;

  for (const s of UNIFIED_NON_COMBAT_SLOTS) {
    const id = `item_pathfinder_t${t}_${s.suffix}`;
    const nameKey = `item.${id.replace(/^item_/, '')}.name`;
    const descKey = `item.${id.replace(/^item_/, '')}.desc`;
    const itemName = `${tierName} ${s.label}`;
    SET_STRINGS[nameKey] = itemName;
    SET_STRINGS[descKey] =
      `Tier ${t} Unified Non-Combat Pathfinder gear (${s.slot}). Mix any T1–T12 pieces for 2/4/6/8/10pc bonuses across all 126 non-combat skills + Tool Belt Master Synergy.`;

    const primaryMat = s.isArmor ? row.fiberMat : row.gemMat;
    const itemDef: ItemDef = {
      id,
      nameKey,
      descriptionKey: descKey,
      imageKey: s.imageKey,
      kind: 'equipment',
      materialId: primaryMat,
      equipSlot: s.slot,
      setId: UNIFIED_NON_COMBAT_SET_ID,
      archetypeTag: 'non_combat_unified',
      progressionBand: row.band,
      armorWeight: s.isArmor ? 'light' : undefined,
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
    unifiedPieceIds.push(id);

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
      tierRollWeights: row.tierWeights,
      allowsHighTierCraft: row.allowsHighTierCraft,
      unlockConditions: [],
      tags: ['non_combat_unified', `t${t}`, `band_${row.band}`],
    });
  }
}

SET_STRINGS[`set.${UNIFIED_NON_COMBAT_SET_ID}.name`] = 'Pathfinder Artisan Regalia';
SET_STRINGS[`set.${UNIFIED_NON_COMBAT_SET_ID}.desc`] =
  'Unified 10-piece Non-Combat Gear Family (T1–T12, Lv 1–500) boosting all 126 non-combat skills. Scales dynamically with piece Tier & Rarity and unlocks Tool Belt Master Synergy with equipped Tool Belt tools (leaving Main/Off-Hand free for combat).';

EQUIPMENT_SETS.push({
  id: UNIFIED_NON_COMBAT_SET_ID,
  nameKey: `set.${UNIFIED_NON_COMBAT_SET_ID}.name`,
  descriptionKey: `set.${UNIFIED_NON_COMBAT_SET_ID}.desc`,
  archetypeTag: 'non_combat_unified',
  appliesToAllNonCombat: true,
  progressionBand: 1,
  minLevel: 1,
  maxLevel: 500,
  pieceItemIds: unifiedPieceIds,
  bonuses: [
    {
      requiredPieces: 2,
      label: '2pc Pathfinder Focus',
      description: '+5% All Non-Combat Speed, +6% All Non-Combat XP (scales with T1–T12 & Rarity)',
      modifiers: [
        { stat: 'speedPct', op: 'add', value: 5 },
        { stat: 'xpPct', op: 'add', value: 6 },
      ],
    },
    {
      requiredPieces: 4,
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

// Lossless Migration & Append-Only Manifest Alias Map for the 21 Scrapped v0.7.0 Category Sets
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

    SCRAPPED_CATEGORY_SET_ALIASES[oldSetId] = UNIFIED_NON_COMBAT_SET_ID;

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

// Add T5/T8/T12 Tool Belt tools to endgame drop pools
SET_DROP_POOLS_BY_BAND[3].push(...T12_TOOL_DROP_IDS_BY_BAND[3]);
SET_DROP_POOLS_BY_BAND[4].push(...T12_TOOL_DROP_IDS_BY_BAND[4]);
SET_DROP_POOLS_BY_BAND[5].push(...T12_TOOL_DROP_IDS_BY_BAND[5]);

// ============================================================================
// 5. 20 GENERIC FILLER SETS (4 Bands x 5 Styles; Flat Stats, NO Set Bonuses)
// ============================================================================

const FILLER_STYLES: readonly {
  slug: string;
  label: string;
  kindGroup: 'heavy' | 'medium' | 'light' | 'cloth' | 'jewelry';
  craftSkillId: ContentId;
}[] = [
  // Detailed Sample #5: Traveler's Gear (light filler T1)
  { slug: 'traveler', label: 'Traveler', kindGroup: 'light', craftSkillId: 'leatherworking' },
  { slug: 'mercenary', label: 'Mercenary', kindGroup: 'heavy', craftSkillId: 'smithing' },
  { slug: 'outlander', label: 'Outlander', kindGroup: 'medium', craftSkillId: 'leatherworking' },
  { slug: 'initiate', label: 'Initiate', kindGroup: 'cloth', craftSkillId: 'tailoring' },
  { slug: 'wayfarer_jewels', label: 'Wayfarer Jewels', kindGroup: 'jewelry', craftSkillId: 'jewelrycrafting' },
];

const FILLER_BANDS: readonly { tierIdx: 1 | 2 | 3 | 4; band: 1 | 2 | 3 | 5; prefix: string }[] = [
  { tierIdx: 1, band: 1, prefix: 'Frontier' },
  { tierIdx: 2, band: 2, prefix: 'Reinforced' },
  { tierIdx: 3, band: 3, prefix: 'Tempered' },
  { tierIdx: 4, band: 5, prefix: 'Runeforged' },
];

for (const fb of FILLER_BANDS) {
  for (const fs of FILLER_STYLES) {
    const setId = `set_filler_${fs.slug}_t${fb.tierIdx}`;
    const setName = `${fb.prefix} ${fs.label}`;
    const b = BAND_CONFIG[fb.band];
    const pieces: ContentId[] = [];
    const slotList = fs.kindGroup === 'jewelry' ? JEWELRY_SLOTS : ARMOR_SLOTS;

    for (const s of slotList) {
      const id = `item_filler_${fs.slug}_t${fb.tierIdx}_${s.suffix}`;
      const baseStats: Record<string, number> =
        fs.kindGroup === 'jewelry'
          ? {
              attack: Math.round(5 * b.statScale * s.mult),
              defense: Math.round(5 * b.statScale * s.mult),
              maxHp: Math.round(15 * b.statScale * s.mult),
              luck: Math.round(4 * b.statScale * s.mult),
            }
          : {
              defense: Math.round(7 * b.statScale * s.mult),
              armor: Math.round(
                (fs.kindGroup === 'heavy' ? 10 : fs.kindGroup === 'medium' ? 7 : 5) *
                  b.statScale *
                  s.mult
              ),
              maxHp: Math.round(16 * b.statScale * s.mult),
              ...(fs.kindGroup === 'cloth'
                ? { magicPower: Math.round(7 * b.statScale * s.mult) }
                : { attack: Math.round(6 * b.statScale * s.mult) }),
            };

      registerSetItemAndRecipe({
        id,
        name: `${setName} ${s.label}`,
        desc: `Reliable generic ${fs.label.toLowerCase()} equipment providing dependable flat stats without set restrictions.`,
        imageKey: s.imageKey,
        kind: 'equipment',
        band: fb.band,
        equipSlot: s.slot,
        setId,
        archetypeTag: 'generic_filler',
        armorWeight: fs.kindGroup === 'jewelry' ? undefined : fs.kindGroup,
        baseStats,
        craftSkillId: fs.craftSkillId,
        tags: ['generic_filler', fs.kindGroup, `band_${fb.band}`],
      });
      pieces.push(id);
    }

    const nKey = `set.${setId}.name`;
    const dKey = `set.${setId}.desc`;
    SET_STRINGS[nKey] = setName;
    SET_STRINGS[dKey] = `Generic flat-stat progression gear (Band ${fb.band}, no set bonuses).`;
    EQUIPMENT_SETS.push({
      id: setId,
      nameKey: nKey,
      descriptionKey: dKey,
      archetypeTag: 'generic_filler',
      progressionBand: fb.band,
      minLevel: b.minLevel,
      maxLevel: b.maxLevel,
      pieceItemIds: pieces,
      bonuses: [],
      isGenericFiller: true,
    });
  }
}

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
    tierRollWeights: BAND_CONFIG[1].tierWeights,
    allowsHighTierCraft: true,
    unlockConditions: [],
    tags: ['tool', 'artisan_tool'],
  });
}

// Merge v1.0.0 600 Subclass Equipment Sets (40 subclasses x 15 sets)
Object.assign(SET_STRINGS, V100_SUBCLASS_SET_STRINGS);
EQUIPMENT_SETS.push(...V100_SUBCLASS_SETS);
SET_ITEMS.push(...V100_SUBCLASS_SET_ITEMS);
SET_RECIPES.push(...V100_SUBCLASS_SET_RECIPES);
for (const band of [1, 2, 3, 4, 5] as const) {
  SET_DROP_POOLS_BY_BAND[band].push(...V100_SET_DROP_POOLS_BY_BAND[band]);
}

