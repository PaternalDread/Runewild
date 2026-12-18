import type { StationDef, StringTable } from '../../types/schema';

export const EXPANDED_STATION_STRINGS: StringTable = {};

function makeStation(spec: {
  id: string;
  name: string;
  imageKey: string;
  t1Name: string;
  t1Cost: { itemId: string; quantity: number }[];
  t1Gold: number;
  t2Name: string;
  t2Cost: { itemId: string; quantity: number }[];
  t2Gold: number;
  t3Name: string;
  t3Cost: { itemId: string; quantity: number }[];
  t3Gold: number;
}): StationDef {
  const slug = spec.id.replace(/^station_/, '');
  const nameKey = `station.${slug}.name`;
  const t1Key = `station.${slug}.t1`;
  const t2Key = `station.${slug}.t2`;
  const t3Key = `station.${slug}.t3`;
  EXPANDED_STATION_STRINGS[nameKey] = spec.name;
  EXPANDED_STATION_STRINGS[t1Key] = spec.t1Name;
  EXPANDED_STATION_STRINGS[t2Key] = spec.t2Name;
  EXPANDED_STATION_STRINGS[t3Key] = spec.t3Name;
  return {
    id: spec.id,
    nameKey,
    imageKey: spec.imageKey,
    tiers: [
      {
        tier: 1,
        nameKey: t1Key,
        buildCost: spec.t1Cost,
        goldCost: spec.t1Gold,
        qsBonus: 0.25,
        speedBonusPct: 0,
        perks: ['Unlocks Tier 1 Workshop recipes', '+0.25 Quality Score'],
      },
      {
        tier: 2,
        nameKey: t2Key,
        buildCost: spec.t2Cost,
        goldCost: spec.t2Gold,
        qsBonus: 0.55,
        speedBonusPct: 10,
        perks: ['+10% Crafting Speed', '+0.55 Quality Score', 'Unlocks T2 masterwork & passive crafting'],
      },
      {
        tier: 3,
        nameKey: t3Key,
        buildCost: spec.t3Cost,
        goldCost: spec.t3Gold,
        qsBonus: 0.9,
        speedBonusPct: 22,
        perks: ['+22% Crafting Speed', '+0.90 Quality Score', 'Unlocks T3 Artisan & High-Tier crafts'],
      },
    ],
  };
}

EXPANDED_STATION_STRINGS['station.smelter.t3'] = 'Blast Crucible Foundry';
EXPANDED_STATION_STRINGS['station.forge.t3'] = 'Grand Runic Anvil';
EXPANDED_STATION_STRINGS['station.hearth.t3'] = 'Royal Banquet Hearth';

export const STATIONS: StationDef[] = [
  // Existing 3 MVP Workshop Stations (upgraded with speed bonuses, perks, and Tier 3)
  {
    id: 'station_smelter',
    nameKey: 'station.smelter.name',
    imageKey: 'station_smelter',
    tiers: [
      {
        tier: 1,
        nameKey: 'station.smelter.t1',
        buildCost: [{ itemId: 'item_copper_ore', quantity: 5 }],
        goldCost: 25,
        qsBonus: 0.25,
        speedBonusPct: 0,
        perks: ['Unlocks Bronze & Copper smelting', '+0.25 Quality Score'],
      },
      {
        tier: 2,
        nameKey: 'station.smelter.t2',
        buildCost: [
          { itemId: 'item_bronze_ingot', quantity: 4 },
          { itemId: 'item_charcoal', quantity: 6 },
        ],
        goldCost: 120,
        qsBonus: 0.55,
        speedBonusPct: 10,
        perks: ['+10% Smelting Speed', '+0.55 Quality Score', 'Unlocks Iron/Steel & passive smelting'],
      },
      {
        tier: 3,
        nameKey: 'station.smelter.t3',
        buildCost: [
          { itemId: 'item_steel_ingot', quantity: 6 },
          { itemId: 'item_granite_block', quantity: 6 },
        ],
        goldCost: 480,
        qsBonus: 0.9,
        speedBonusPct: 22,
        perks: ['+22% Smelting Speed', '+0.90 Quality Score', 'High-heat alloy & Starmetal refinement'],
      },
    ],
  },
  {
    id: 'station_forge',
    nameKey: 'station.forge.name',
    imageKey: 'station_forge',
    tiers: [
      {
        tier: 1,
        nameKey: 'station.forge.t1',
        buildCost: [
          { itemId: 'item_copper_ingot', quantity: 4 },
          { itemId: 'item_birch_log', quantity: 4 },
        ],
        goldCost: 30,
        qsBonus: 0.25,
        speedBonusPct: 0,
        perks: ['Unlocks Copper & Bronze arms/armor', '+0.25 Quality Score'],
      },
      {
        tier: 2,
        nameKey: 'station.forge.t2',
        buildCost: [
          { itemId: 'item_iron_ingot', quantity: 5 },
          { itemId: 'item_oak_log', quantity: 6 },
        ],
        goldCost: 160,
        qsBonus: 0.55,
        speedBonusPct: 10,
        perks: ['+10% Forging Speed', '+0.55 Quality Score', 'Unlocks Iron/Steel gear & passive forging'],
      },
      {
        tier: 3,
        nameKey: 'station.forge.t3',
        buildCost: [
          { itemId: 'item_steel_ingot', quantity: 8 },
          { itemId: 'item_silver_ingot', quantity: 4 },
        ],
        goldCost: 560,
        qsBonus: 0.9,
        speedBonusPct: 22,
        perks: ['+22% Forging Speed', '+0.90 Quality Score', 'Masterwork Artifact & Set forging'],
      },
    ],
  },
  {
    id: 'station_hearth',
    nameKey: 'station.hearth.name',
    imageKey: 'station_hearth',
    tiers: [
      {
        tier: 1,
        nameKey: 'station.hearth.t1',
        buildCost: [{ itemId: 'item_birch_log', quantity: 4 }],
        goldCost: 15,
        qsBonus: 0.2,
        speedBonusPct: 0,
        perks: ['Unlocks Hearth rations & field meals', '+0.20 Quality Score'],
      },
      {
        tier: 2,
        nameKey: 'station.hearth.t2',
        buildCost: [
          { itemId: 'item_oak_log', quantity: 6 },
          { itemId: 'item_iron_ingot', quantity: 2 },
        ],
        goldCost: 90,
        qsBonus: 0.5,
        speedBonusPct: 10,
        perks: ['+10% Cooking Speed', '+0.50 Quality Score', 'Unlocks hearty feasts & passive cooking'],
      },
      {
        tier: 3,
        nameKey: 'station.hearth.t3',
        buildCost: [
          { itemId: 'item_marble_slab', quantity: 4 },
          { itemId: 'item_steel_ingot', quantity: 4 },
        ],
        goldCost: 400,
        qsBonus: 0.85,
        speedBonusPct: 22,
        perks: ['+22% Cooking Speed', '+0.85 Quality Score', 'Master culinary feast quality boost'],
      },
    ],
  },

  // 9 New Mega-Batch 1 Workshop Stations (Total = 12)
  makeStation({
    id: 'station_carpenter_bench',
    name: 'Carpenter Bench & Sawmill',
    imageKey: 'station_carpenter_bench',
    t1Name: 'Hand-Saw Bench',
    t1Cost: [
      { itemId: 'item_birch_log', quantity: 6 },
      { itemId: 'item_copper_ingot', quantity: 2 },
    ],
    t1Gold: 30,
    t2Name: 'Geared Timber Mill',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 6 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t2Gold: 140,
    t3Name: 'Master Joinery Workshop',
    t3Cost: [
      { itemId: 'item_yew_plank', quantity: 6 },
      { itemId: 'item_silver_ingot', quantity: 4 },
    ],
    t3Gold: 420,
  }),
  makeStation({
    id: 'station_fletching_lathe',
    name: 'Fletching Lathe',
    imageKey: 'station_fletching_lathe',
    t1Name: 'Bowyer Trestle',
    t1Cost: [
      { itemId: 'item_birch_plank', quantity: 4 },
      { itemId: 'item_linen_fiber', quantity: 4 },
    ],
    t1Gold: 35,
    t2Name: 'Precision Draw Lathe',
    t2Cost: [
      { itemId: 'item_ash_plank', quantity: 5 },
      { itemId: 'item_iron_ingot', quantity: 3 },
    ],
    t2Gold: 150,
    t3Name: 'Master Fletcher Rig',
    t3Cost: [
      { itemId: 'item_yew_plank', quantity: 6 },
      { itemId: 'item_steel_ingot', quantity: 4 },
    ],
    t3Gold: 440,
  }),
  makeStation({
    id: 'station_tanning_rack',
    name: 'Tanning Rack & Leather Bench',
    imageKey: 'station_tanning_rack',
    t1Name: 'Oak Curing Frame',
    t1Cost: [
      { itemId: 'item_birch_log', quantity: 5 },
      { itemId: 'item_chalk_stone', quantity: 4 },
    ],
    t1Gold: 30,
    t2Name: 'Alum Brine Vats',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 5 },
      { itemId: 'item_limestone_block', quantity: 6 },
    ],
    t2Gold: 135,
    t3Name: 'Master Saddlery Tannery',
    t3Cost: [
      { itemId: 'item_ash_plank', quantity: 6 },
      { itemId: 'item_beeswax', quantity: 6 },
    ],
    t3Gold: 410,
  }),
  makeStation({
    id: 'station_loom',
    name: 'Artisan Loom & Tailor Table',
    imageKey: 'station_loom',
    t1Name: 'Frame Handloom',
    t1Cost: [
      { itemId: 'item_birch_plank', quantity: 4 },
      { itemId: 'item_linen_fiber', quantity: 6 },
    ],
    t1Gold: 30,
    t2Name: 'Fly-Shuttle Loom',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 5 },
      { itemId: 'item_wool_fiber', quantity: 6 },
    ],
    t2Gold: 145,
    t3Name: 'Spellweave Jacquard Loom',
    t3Cost: [
      { itemId: 'item_yew_plank', quantity: 5 },
      { itemId: 'item_silk_bolt', quantity: 5 },
    ],
    t3Gold: 430,
  }),
  makeStation({
    id: 'station_millstone',
    name: 'Grain Millstone',
    imageKey: 'station_millstone',
    t1Name: 'Hand-Crank Quern',
    t1Cost: [
      { itemId: 'item_chalk_stone', quantity: 6 },
      { itemId: 'item_birch_log', quantity: 4 },
    ],
    t1Gold: 25,
    t2Name: 'Sandstone Gristmill',
    t2Cost: [
      { itemId: 'item_sandstone_block', quantity: 6 },
      { itemId: 'item_oak_plank', quantity: 5 },
    ],
    t2Gold: 130,
    t3Name: 'Granite Windmill',
    t3Cost: [
      { itemId: 'item_granite_block', quantity: 6 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t3Gold: 380,
  }),
  makeStation({
    id: 'station_butcher_rack',
    name: 'Butcher Rack & Smokehouse',
    imageKey: 'station_butcher_rack',
    t1Name: 'Timber Carving Block',
    t1Cost: [
      { itemId: 'item_birch_log', quantity: 5 },
      { itemId: 'item_copper_ingot', quantity: 2 },
    ],
    t1Gold: 25,
    t2Name: 'Salted Curing Shed',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 5 },
      { itemId: 'item_sea_salt', quantity: 6 },
    ],
    t2Gold: 125,
    t3Name: 'Master Provisioner Larder',
    t3Cost: [
      { itemId: 'item_granite_block', quantity: 5 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t3Gold: 360,
  }),
  makeStation({
    id: 'station_bake_oven',
    name: 'Stone Bake Oven',
    imageKey: 'station_bake_oven',
    t1Name: 'Clay Bread Oven',
    t1Cost: [
      { itemId: 'item_chalk_stone', quantity: 5 },
      { itemId: 'item_birch_log', quantity: 4 },
    ],
    t1Gold: 28,
    t2Name: 'Limestone Hearth Oven',
    t2Cost: [
      { itemId: 'item_limestone_block', quantity: 6 },
      { itemId: 'item_charcoal', quantity: 6 },
    ],
    t2Gold: 130,
    t3Name: 'Master Brick Patisserie',
    t3Cost: [
      { itemId: 'item_marble_slab', quantity: 4 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t3Gold: 390,
  }),
  makeStation({
    id: 'station_brew_vat',
    name: 'Fermentation Brew Vat',
    imageKey: 'station_brew_vat',
    t1Name: 'Copper Mash Tun',
    t1Cost: [
      { itemId: 'item_copper_ingot', quantity: 4 },
      { itemId: 'item_birch_plank', quantity: 4 },
    ],
    t1Gold: 35,
    t2Name: 'Oak Aging Cellar',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 6 },
      { itemId: 'item_brass_ingot', quantity: 4 },
    ],
    t2Gold: 150,
    t3Name: 'Alchemical Distillery Vat',
    t3Cost: [
      { itemId: 'item_elderwood_plank', quantity: 4 },
      { itemId: 'item_silver_ingot', quantity: 4 },
    ],
    t3Gold: 450,
  }),
  makeStation({
    id: 'station_herbalist_cauldron',
    name: 'Herbalist Cauldron',
    imageKey: 'station_herbalist_cauldron',
    t1Name: 'Copper Simmer Kettle',
    t1Cost: [
      { itemId: 'item_copper_ingot', quantity: 3 },
      { itemId: 'item_limestone_block', quantity: 4 },
    ],
    t1Gold: 35,
    t2Name: 'Iron Apothecary Retort',
    t2Cost: [
      { itemId: 'item_iron_ingot', quantity: 4 },
      { itemId: 'item_quartz_gem', quantity: 4 },
    ],
    t2Gold: 160,
    t3Name: 'Marble Alembic Cauldron',
    t3Cost: [
      { itemId: 'item_marble_slab', quantity: 5 },
      { itemId: 'item_amethyst_gem', quantity: 4 },
    ],
    t3Gold: 460,
  }),

  // 10 New Mega-Batch 2 Workshop Stations (Total = 22)
  makeStation({
    id: 'station_alembic_still',
    name: 'Alchemical Alembic & Still',
    imageKey: 'station_alembic_still',
    t1Name: 'Copper Condenser Coil',
    t1Cost: [
      { itemId: 'item_copper_ingot', quantity: 4 },
      { itemId: 'item_quartz_gem', quantity: 2 },
    ],
    t1Gold: 45,
    t2Name: 'Brass Fractional Still',
    t2Cost: [
      { itemId: 'item_brass_ingot', quantity: 5 },
      { itemId: 'item_charcoal', quantity: 8 },
    ],
    t2Gold: 180,
    t3Name: 'Silver Grand Alembic',
    t3Cost: [
      { itemId: 'item_silver_ingot', quantity: 5 },
      { itemId: 'item_amethyst_gem', quantity: 4 },
    ],
    t3Gold: 520,
  }),
  makeStation({
    id: 'station_glass_kiln',
    name: 'Glassblowing & Pottery Kiln',
    imageKey: 'station_glass_kiln',
    t1Name: 'Brick Beehive Kiln',
    t1Cost: [
      { itemId: 'item_sandstone_block', quantity: 5 },
      { itemId: 'item_charcoal', quantity: 6 },
    ],
    t1Gold: 40,
    t2Name: 'Glory-Hole Glass Furnace',
    t2Cost: [
      { itemId: 'item_granite_block', quantity: 5 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t2Gold: 170,
    t3Name: 'Obsidian Annealing Kiln',
    t3Cost: [
      { itemId: 'item_obsidian_shard', quantity: 4 },
      { itemId: 'item_silver_ingot', quantity: 4 },
    ],
    t3Gold: 490,
  }),
  makeStation({
    id: 'station_masonry_yard',
    name: 'Stonecutter Masonry Yard',
    imageKey: 'station_masonry_yard',
    t1Name: 'Timber Hoist Frame',
    t1Cost: [
      { itemId: 'item_chalk_stone', quantity: 6 },
      { itemId: 'item_oak_plank', quantity: 4 },
    ],
    t1Gold: 40,
    t2Name: 'Granite Dressing Rig',
    t2Cost: [
      { itemId: 'item_granite_block', quantity: 6 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t2Gold: 175,
    t3Name: 'Citadel Keystone Crane',
    t3Cost: [
      { itemId: 'item_marble_slab', quantity: 6 },
      { itemId: 'item_steel_ingot', quantity: 4 },
    ],
    t3Gold: 500,
  }),
  makeStation({
    id: 'station_jeweler_bench',
    name: 'Lapidary & Jeweler Bench',
    imageKey: 'station_jeweler_bench',
    t1Name: 'Facet Wheel Desk',
    t1Cost: [
      { itemId: 'item_birch_plank', quantity: 5 },
      { itemId: 'item_copper_ingot', quantity: 3 },
    ],
    t1Gold: 45,
    t2Name: 'Brass Filigree Bench',
    t2Cost: [
      { itemId: 'item_brass_ingot', quantity: 5 },
      { itemId: 'item_topaz_gem', quantity: 3 },
    ],
    t2Gold: 190,
    t3Name: 'Gilded Crownwork Table',
    t3Cost: [
      { itemId: 'item_gold_ingot', quantity: 4 },
      { itemId: 'item_ruby_gem', quantity: 3 },
    ],
    t3Gold: 560,
  }),
  makeStation({
    id: 'station_enchanting_altar',
    name: 'Arcane Enchanting Altar',
    imageKey: 'station_enchanting_altar',
    t1Name: 'Quartz Resonance Pedestal',
    t1Cost: [
      { itemId: 'item_limestone_block', quantity: 6 },
      { itemId: 'item_quartz_gem', quantity: 4 },
    ],
    t1Gold: 55,
    t2Name: 'Amethyst Ley-Altar',
    t2Cost: [
      { itemId: 'item_marble_slab', quantity: 4 },
      { itemId: 'item_amethyst_gem', quantity: 5 },
    ],
    t2Gold: 220,
    t3Name: 'Astral Sanctum Dais',
    t3Cost: [
      { itemId: 'item_obsidian_shard', quantity: 5 },
      { itemId: 'item_sapphire_gem', quantity: 4 },
    ],
    t3Gold: 620,
  }),
  makeStation({
    id: 'station_runic_obelisk',
    name: 'Runic Engraving Obelisk',
    imageKey: 'station_runic_obelisk',
    t1Name: 'Carved Slate Stele',
    t1Cost: [
      { itemId: 'item_sandstone_block', quantity: 6 },
      { itemId: 'item_copper_ingot', quantity: 4 },
    ],
    t1Gold: 50,
    t2Name: 'Silver-Inlaid Monolith',
    t2Cost: [
      { itemId: 'item_granite_block', quantity: 6 },
      { itemId: 'item_silver_ingot', quantity: 4 },
    ],
    t2Gold: 210,
    t3Name: 'Worldstone Ley-Obelisk',
    t3Cost: [
      { itemId: 'item_obsidian_shard', quantity: 6 },
      { itemId: 'item_emerald_gem', quantity: 3 },
    ],
    t3Gold: 640,
  }),
  makeStation({
    id: 'station_tinker_workbench',
    name: 'Artificer & Engineer Workbench',
    imageKey: 'station_tinker_workbench',
    t1Name: 'Clockwork Vise Bench',
    t1Cost: [
      { itemId: 'item_oak_plank', quantity: 5 },
      { itemId: 'item_brass_ingot', quantity: 4 },
    ],
    t1Gold: 50,
    t2Name: 'Geared Precision Lathe',
    t2Cost: [
      { itemId: 'item_iron_ingot', quantity: 6 },
      { itemId: 'item_scrap_metal', quantity: 8 },
    ],
    t2Gold: 200,
    t3Name: 'Aether-Dynamo Forgebench',
    t3Cost: [
      { itemId: 'item_steel_ingot', quantity: 6 },
      { itemId: 'item_gold_ingot', quantity: 4 },
    ],
    t3Gold: 580,
  }),
  makeStation({
    id: 'station_scriptorium_press',
    name: 'Scriptorium & Printing Press',
    imageKey: 'station_scriptorium_press',
    t1Name: 'Scribe Slanted Desk',
    t1Cost: [
      { itemId: 'item_birch_plank', quantity: 5 },
      { itemId: 'item_linen_fiber', quantity: 5 },
    ],
    t1Gold: 35,
    t2Name: 'Oak Screw Printing Press',
    t2Cost: [
      { itemId: 'item_oak_plank', quantity: 6 },
      { itemId: 'item_iron_ingot', quantity: 4 },
    ],
    t2Gold: 165,
    t3Name: 'Archival Type Foundry',
    t3Cost: [
      { itemId: 'item_yew_plank', quantity: 6 },
      { itemId: 'item_silver_ingot', quantity: 4 },
    ],
    t3Gold: 480,
  }),
  makeStation({
    id: 'station_chandlery_vat',
    name: 'Chandlery, Dye & Perfumery Vat',
    imageKey: 'station_chandlery_vat',
    t1Name: 'Wax & Soap Kettle',
    t1Cost: [
      { itemId: 'item_copper_ingot', quantity: 3 },
      { itemId: 'item_beeswax', quantity: 4 },
    ],
    t1Gold: 35,
    t2Name: 'Alum Mordant Dye Vat',
    t2Cost: [
      { itemId: 'item_brass_ingot', quantity: 4 },
      { itemId: 'item_lavender_sprig', quantity: 5 },
    ],
    t2Gold: 155,
    t3Name: 'Royal Perfumer Stillhouse',
    t3Cost: [
      { itemId: 'item_marble_slab', quantity: 4 },
      { itemId: 'item_royal_jelly', quantity: 4 },
    ],
    t3Gold: 450,
  }),
  makeStation({
    id: 'station_shipwright_slipway',
    name: 'Shipwright & Wainwright Slipway',
    imageKey: 'station_shipwright_slipway',
    t1Name: 'Timber Keel Ways',
    t1Cost: [
      { itemId: 'item_oak_plank', quantity: 6 },
      { itemId: 'item_linen_fiber', quantity: 6 },
    ],
    t1Gold: 45,
    t2Name: 'Rigging & Wheelwright Yard',
    t2Cost: [
      { itemId: 'item_ash_plank', quantity: 6 },
      { itemId: 'item_iron_ingot', quantity: 5 },
    ],
    t2Gold: 185,
    t3Name: 'Ironwood Drydock',
    t3Cost: [
      { itemId: 'item_ironwood_plank', quantity: 6 },
      { itemId: 'item_steel_ingot', quantity: 5 },
    ],
    t3Gold: 540,
  }),
];
