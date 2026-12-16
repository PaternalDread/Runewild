import type { MaterialDef, StringTable } from '../../types/schema';
import { buildMaterialLadder } from '../builders';

export const EXPANDED_MATERIAL_STRINGS: StringTable = {};

// Existing 16 materials preserved with 100% identical IDs, nameKeys, and values.
const LEGACY_MATERIALS: MaterialDef[] = [
  // 12 Metal Ladder Anchors (Copper -> Worldstone)
  {
    id: 'mat_copper',
    ladder: 'metal',
    tierIndex: 1,
    nameKey: 'mat.copper.name',
    levelBand: [1, 10],
    baseStat: 5,
    baseDurability: 60,
    baseValue: 4,
    maxItemTierCeiling: 'common',
  },
  {
    id: 'mat_bronze',
    ladder: 'metal',
    tierIndex: 2,
    nameKey: 'mat.bronze.name',
    levelBand: [10, 20],
    baseStat: 9,
    baseDurability: 100,
    baseValue: 9,
    maxItemTierCeiling: 'uncommon',
  },
  {
    id: 'mat_iron',
    ladder: 'metal',
    tierIndex: 3,
    nameKey: 'mat.iron.name',
    levelBand: [20, 35],
    baseStat: 15,
    baseDurability: 160,
    baseValue: 18,
    maxItemTierCeiling: 'uncommon',
  },
  {
    id: 'mat_steel',
    ladder: 'metal',
    tierIndex: 4,
    nameKey: 'mat.steel.name',
    levelBand: [35, 50],
    baseStat: 24,
    baseDurability: 240,
    baseValue: 35,
    maxItemTierCeiling: 'epic',
  },
  {
    id: 'mat_silver',
    ladder: 'metal',
    tierIndex: 5,
    nameKey: 'mat.silver.name',
    levelBand: [50, 65],
    baseStat: 36,
    baseDurability: 310,
    baseValue: 65,
    maxItemTierCeiling: 'epic',
  },
  {
    id: 'mat_gold',
    ladder: 'metal',
    tierIndex: 6,
    nameKey: 'mat.gold.name',
    levelBand: [65, 80],
    baseStat: 50,
    baseDurability: 360,
    baseValue: 120,
    maxItemTierCeiling: 'epic',
  },
  {
    id: 'mat_dusk_iron',
    ladder: 'metal',
    tierIndex: 7,
    nameKey: 'mat.dusk_iron.name',
    levelBand: [80, 95],
    baseStat: 72,
    baseDurability: 500,
    baseValue: 220,
    maxItemTierCeiling: 'artifact',
  },
  {
    id: 'mat_starmetal',
    ladder: 'metal',
    tierIndex: 8,
    nameKey: 'mat.starmetal.name',
    levelBand: [95, 110],
    baseStat: 105,
    baseDurability: 700,
    baseValue: 400,
    maxItemTierCeiling: 'artifact',
  },
  {
    id: 'mat_void_ore',
    ladder: 'metal',
    tierIndex: 9,
    nameKey: 'mat.void_ore.name',
    levelBand: [110, 130],
    baseStat: 150,
    baseDurability: 950,
    baseValue: 750,
    maxItemTierCeiling: 'artifact',
  },
  {
    id: 'mat_aetherium',
    ladder: 'metal',
    tierIndex: 10,
    nameKey: 'mat.aetherium.name',
    levelBand: [130, 150],
    baseStat: 220,
    baseDurability: 1300,
    baseValue: 1400,
    maxItemTierCeiling: 'transcendent',
  },
  {
    id: 'mat_celestial_ore',
    ladder: 'metal',
    tierIndex: 11,
    nameKey: 'mat.celestial_ore.name',
    levelBand: [150, 175],
    baseStat: 320,
    baseDurability: 1800,
    baseValue: 2600,
    maxItemTierCeiling: 'transcendent',
  },
  {
    id: 'mat_worldstone',
    ladder: 'metal',
    tierIndex: 12,
    nameKey: 'mat.worldstone.name',
    levelBand: [175, 200],
    baseStat: 460,
    baseDurability: 2600,
    baseValue: 5000,
    maxItemTierCeiling: 'transcendent',
    awakeningScale: { statMult: 1.5, xpMult: 1.35, valueMult: 2.0 },
  },

  // Existing T1-T4 Wood Ladder Anchors (preserved verbatim)
  {
    id: 'mat_birch',
    ladder: 'wood',
    tierIndex: 1,
    nameKey: 'mat.birch.name',
    levelBand: [1, 10],
    baseStat: 3,
    baseDurability: 45,
    baseValue: 3,
    maxItemTierCeiling: 'uncommon',
  },
  {
    id: 'mat_oak',
    ladder: 'wood',
    tierIndex: 2,
    nameKey: 'mat.oak.name',
    levelBand: [10, 20],
    baseStat: 6,
    baseDurability: 75,
    baseValue: 7,
    maxItemTierCeiling: 'rare',
  },
  {
    id: 'mat_ash',
    ladder: 'wood',
    tierIndex: 3,
    nameKey: 'mat.ash.name',
    levelBand: [20, 35],
    baseStat: 11,
    baseDurability: 120,
    baseValue: 14,
    maxItemTierCeiling: 'rare',
  },
  {
    id: 'mat_yew',
    ladder: 'wood',
    tierIndex: 4,
    nameKey: 'mat.yew.name',
    levelBand: [35, 50],
    baseStat: 18,
    baseDurability: 175,
    baseValue: 28,
    maxItemTierCeiling: 'epic',
  },
];

// Wood T5-T12 (completing all 12 Wood tiers)
const WOOD_T5_T12 = buildMaterialLadder(
  'wood',
  [
    { id: 'mat_elderwood', nameKey: 'mat.elderwood.name', label: 'Elderwood', tierIndex: 5 },
    { id: 'mat_ironwood', nameKey: 'mat.ironwood.name', label: 'Ironwood', tierIndex: 6 },
    { id: 'mat_moonwillow', nameKey: 'mat.moonwillow.name', label: 'Moonwillow', tierIndex: 7 },
    { id: 'mat_bloodwood', nameKey: 'mat.bloodwood.name', label: 'Bloodwood', tierIndex: 8 },
    { id: 'mat_starmetal_bark', nameKey: 'mat.starmetal_bark.name', label: 'Starmetal Bark', tierIndex: 9 },
    { id: 'mat_worldroot', nameKey: 'mat.worldroot.name', label: 'Worldroot', tierIndex: 10 },
    { id: 'mat_voidwood', nameKey: 'mat.voidwood.name', label: 'Voidwood', tierIndex: 11 },
    { id: 'mat_aetherwood', nameKey: 'mat.aetherwood.name', label: 'Aetherwood', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.8, durabilityMult: 0.85, valueMult: 0.85 }
);

// Fish T1-T12
const FISH_LADDER = buildMaterialLadder(
  'fish',
  [
    { id: 'mat_minnow', nameKey: 'mat.minnow.name', label: 'Minnow', tierIndex: 1 },
    { id: 'mat_trout', nameKey: 'mat.trout.name', label: 'Trout', tierIndex: 2 },
    { id: 'mat_salmon', nameKey: 'mat.salmon.name', label: 'Salmon', tierIndex: 3 },
    { id: 'mat_bass', nameKey: 'mat.bass.name', label: 'Bass', tierIndex: 4 },
    { id: 'mat_pufferfish', nameKey: 'mat.pufferfish.name', label: 'Pufferfish', tierIndex: 5 },
    { id: 'mat_swordfish', nameKey: 'mat.swordfish.name', label: 'Swordfish', tierIndex: 6 },
    { id: 'mat_shark', nameKey: 'mat.shark.name', label: 'Shark', tierIndex: 7 },
    { id: 'mat_giant_squid', nameKey: 'mat.giant_squid.name', label: 'Giant Squid', tierIndex: 8 },
    { id: 'mat_kraken', nameKey: 'mat.kraken.name', label: 'Kraken', tierIndex: 9 },
    { id: 'mat_leviathan', nameKey: 'mat.leviathan.name', label: 'Leviathan', tierIndex: 10 },
    { id: 'mat_voidfish', nameKey: 'mat.voidfish.name', label: 'Voidfish', tierIndex: 11 },
    { id: 'mat_starwhale', nameKey: 'mat.starwhale.name', label: 'Starwhale', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.65, durabilityMult: 0.4, valueMult: 0.9 }
);

// Herbs T1-T12
const HERB_LADDER = buildMaterialLadder(
  'herb',
  [
    { id: 'mat_sage', nameKey: 'mat.sage.name', label: 'Sage', tierIndex: 1 },
    { id: 'mat_mint', nameKey: 'mat.mint.name', label: 'Mint', tierIndex: 2 },
    { id: 'mat_chamomile', nameKey: 'mat.chamomile.name', label: 'Chamomile', tierIndex: 3 },
    { id: 'mat_lavender', nameKey: 'mat.lavender.name', label: 'Lavender', tierIndex: 4 },
    { id: 'mat_ginseng', nameKey: 'mat.ginseng.name', label: 'Ginseng', tierIndex: 5 },
    { id: 'mat_mandrake', nameKey: 'mat.mandrake.name', label: 'Mandrake', tierIndex: 6 },
    { id: 'mat_bloodroot', nameKey: 'mat.bloodroot.name', label: 'Bloodroot', tierIndex: 7 },
    { id: 'mat_moonflower', nameKey: 'mat.moonflower.name', label: 'Moonflower', tierIndex: 8 },
    { id: 'mat_starleaf', nameKey: 'mat.starleaf.name', label: 'Starleaf', tierIndex: 9 },
    { id: 'mat_voidbloom', nameKey: 'mat.voidbloom.name', label: 'Voidbloom', tierIndex: 10 },
    { id: 'mat_aetherpetal', nameKey: 'mat.aetherpetal.name', label: 'Aetherpetal', tierIndex: 11 },
    { id: 'mat_worldbloom', nameKey: 'mat.worldbloom.name', label: 'Worldbloom', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.7, durabilityMult: 0.35, valueMult: 0.95 }
);

// Hides T1-T12
const HIDE_LADDER = buildMaterialLadder(
  'hide',
  [
    { id: 'mat_rat_pelt', nameKey: 'mat.rat_pelt.name', label: 'Rat Pelt', tierIndex: 1 },
    { id: 'mat_wolf_hide', nameKey: 'mat.wolf_hide.name', label: 'Wolf Hide', tierIndex: 2 },
    { id: 'mat_deer_hide', nameKey: 'mat.deer_hide.name', label: 'Deer Hide', tierIndex: 3 },
    { id: 'mat_boar_hide', nameKey: 'mat.boar_hide.name', label: 'Boar Hide', tierIndex: 4 },
    { id: 'mat_bear_hide', nameKey: 'mat.bear_hide.name', label: 'Bear Hide', tierIndex: 5 },
    { id: 'mat_tiger_hide', nameKey: 'mat.tiger_hide.name', label: 'Tiger Hide', tierIndex: 6 },
    { id: 'mat_dusk_hide', nameKey: 'mat.dusk_hide.name', label: 'Dusk Hide', tierIndex: 7 },
    { id: 'mat_dragon_hide', nameKey: 'mat.dragon_hide.name', label: 'Dragon Hide', tierIndex: 8 },
    { id: 'mat_void_hide', nameKey: 'mat.void_hide.name', label: 'Void Hide', tierIndex: 9 },
    { id: 'mat_aether_hide', nameKey: 'mat.aether_hide.name', label: 'Aether Hide', tierIndex: 10 },
    { id: 'mat_celestial_hide', nameKey: 'mat.celestial_hide.name', label: 'Celestial Hide', tierIndex: 11 },
    { id: 'mat_worldhide', nameKey: 'mat.worldhide.name', label: 'Worldhide', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.85, durabilityMult: 0.8, valueMult: 0.9 }
);

// Fibers T1-T12
const FIBER_LADDER = buildMaterialLadder(
  'fiber',
  [
    { id: 'mat_linen', nameKey: 'mat.linen.name', label: 'Linen', tierIndex: 1 },
    { id: 'mat_cotton', nameKey: 'mat.cotton.name', label: 'Cotton', tierIndex: 2 },
    { id: 'mat_wool', nameKey: 'mat.wool.name', label: 'Wool', tierIndex: 3 },
    { id: 'mat_silk', nameKey: 'mat.silk.name', label: 'Silk', tierIndex: 4 },
    { id: 'mat_spider_silk', nameKey: 'mat.spider_silk.name', label: 'Spider Silk', tierIndex: 5 },
    { id: 'mat_moonweave', nameKey: 'mat.moonweave.name', label: 'Moonweave', tierIndex: 6 },
    { id: 'mat_duskcloth', nameKey: 'mat.duskcloth.name', label: 'Duskcloth', tierIndex: 7 },
    { id: 'mat_starlight_silk', nameKey: 'mat.starlight_silk.name', label: 'Starlight Silk', tierIndex: 8 },
    { id: 'mat_voidweave', nameKey: 'mat.voidweave.name', label: 'Voidweave', tierIndex: 9 },
    { id: 'mat_aetherthread', nameKey: 'mat.aetherthread.name', label: 'Aetherthread', tierIndex: 10 },
    { id: 'mat_celestial_cloth', nameKey: 'mat.celestial_cloth.name', label: 'Celestial Cloth', tierIndex: 11 },
    { id: 'mat_worldweave', nameKey: 'mat.worldweave.name', label: 'Worldweave', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.78, durabilityMult: 0.7, valueMult: 0.95 }
);

// Stone T1-T12 (T12 uses distinct ID mat_worldstone_rock to avoid collision with metal mat_worldstone)
const STONE_LADDER = buildMaterialLadder(
  'stone',
  [
    { id: 'mat_chalk', nameKey: 'mat.chalk.name', label: 'Chalk', tierIndex: 1 },
    { id: 'mat_limestone', nameKey: 'mat.limestone.name', label: 'Limestone', tierIndex: 2 },
    { id: 'mat_sandstone', nameKey: 'mat.sandstone.name', label: 'Sandstone', tierIndex: 3 },
    { id: 'mat_granite', nameKey: 'mat.granite.name', label: 'Granite', tierIndex: 4 },
    { id: 'mat_marble', nameKey: 'mat.marble.name', label: 'Marble', tierIndex: 5 },
    { id: 'mat_obsidian', nameKey: 'mat.obsidian.name', label: 'Obsidian', tierIndex: 6 },
    { id: 'mat_duskstone', nameKey: 'mat.duskstone.name', label: 'Duskstone', tierIndex: 7 },
    { id: 'mat_starmetal_rock', nameKey: 'mat.starmetal_rock.name', label: 'Starmetal Rock', tierIndex: 8 },
    { id: 'mat_void_stone', nameKey: 'mat.void_stone.name', label: 'Void Stone', tierIndex: 9 },
    { id: 'mat_aetherium_stone', nameKey: 'mat.aetherium_stone.name', label: 'Aetherium Stone', tierIndex: 10 },
    { id: 'mat_celestial_marble', nameKey: 'mat.celestial_marble.name', label: 'Celestial Marble', tierIndex: 11 },
    { id: 'mat_worldstone_rock', nameKey: 'mat.worldstone_rock.name', label: 'Worldstone', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 0.95, durabilityMult: 1.15, valueMult: 0.85 }
);

// Gems T1-T12
const GEM_LADDER = buildMaterialLadder(
  'gem',
  [
    { id: 'mat_quartz', nameKey: 'mat.quartz.name', label: 'Quartz', tierIndex: 1 },
    { id: 'mat_amethyst', nameKey: 'mat.amethyst.name', label: 'Amethyst', tierIndex: 2 },
    { id: 'mat_topaz', nameKey: 'mat.topaz.name', label: 'Topaz', tierIndex: 3 },
    { id: 'mat_ruby', nameKey: 'mat.ruby.name', label: 'Ruby', tierIndex: 4 },
    { id: 'mat_sapphire', nameKey: 'mat.sapphire.name', label: 'Sapphire', tierIndex: 5 },
    { id: 'mat_emerald', nameKey: 'mat.emerald.name', label: 'Emerald', tierIndex: 6 },
    { id: 'mat_diamond', nameKey: 'mat.diamond.name', label: 'Diamond', tierIndex: 7 },
    { id: 'mat_duskstone_gem', nameKey: 'mat.duskstone_gem.name', label: 'Duskstone Gem', tierIndex: 8 },
    { id: 'mat_stargem', nameKey: 'mat.stargem.name', label: 'Stargem', tierIndex: 9 },
    { id: 'mat_voidgem', nameKey: 'mat.voidgem.name', label: 'Voidgem', tierIndex: 10 },
    { id: 'mat_aethergem', nameKey: 'mat.aethergem.name', label: 'Aethergem', tierIndex: 11 },
    { id: 'mat_worldgem', nameKey: 'mat.worldgem.name', label: 'Worldgem', tierIndex: 12 },
  ],
  EXPANDED_MATERIAL_STRINGS,
  { statMult: 1.15, durabilityMult: 1.0, valueMult: 1.6 }
);

export const MATERIALS: MaterialDef[] = [
  ...LEGACY_MATERIALS,
  ...WOOD_T5_T12,
  ...FISH_LADDER,
  ...HERB_LADDER,
  ...HIDE_LADDER,
  ...FIBER_LADDER,
  ...STONE_LADDER,
  ...GEM_LADDER,
];
