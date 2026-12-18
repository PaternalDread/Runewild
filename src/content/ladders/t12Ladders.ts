// Complete T1–T12 Gathering & Processing/Artisan Ladders + Lv 500 Tool Belt Progression (v0.9.0).
// Compact typed builders guaranteeing:
// - All 16 Gathering skills have full T1–T12 actions/nodes spanning Lv 1–455+ (with 100% passive & mastery coverage)
// - All 38 Processing/Artisan skills have full T1–T12 recipes spanning Lv 1–500 following the strict Tier-to-Tier Pull Rule
// - Strict DAG layering (Layer 0 Raw -> Layer 1 Primary Refined -> Layer 2 Artisan Goods/Consumables/Tools) => 0 DAG cycles
// - All 25 Tool Belt tool types scale cleanly to T12 / Lv 500

import type {
  ActionDef,
  ContentId,
  ItemDef,
  ItemTierId,
  RecipeDef,
  StringTable,
  ToolDef,
} from '../../types/schema';

export const T12_STRINGS: StringTable = {};
export const T12_ITEMS: ItemDef[] = [];
export const T12_TOOLS: ToolDef[] = [];
export const T12_ACTIONS: ActionDef[] = [];
export const T12_RECIPES: RecipeDef[] = [];
export const T12_GATHERING_ACTION_IDS_BY_SKILL: Record<ContentId, ContentId[]> = {};

export interface TierLadderRow {
  tier: number; // 1..12
  band: 1 | 2 | 3 | 4 | 5;
  levelReq: number;
  craftLevelReq: number;
  durationTicks: number; // multiple of 10
  xp: number;
  masteryXp: number;
  valueBase: number;
  allowsHighTierCraft: boolean;
  tierWeights: Record<ItemTierId, number>;
  metalMat: ContentId;
  metalName: string;
  oreItem: ContentId;
  ingotItem: ContentId;
  woodMat: ContentId;
  woodName: string;
  logItem: ContentId;
  plankItem: ContentId;
  stoneMat: ContentId;
  stoneName: string;
  rawStoneItem: ContentId;
  ashlarItem: ContentId;
  fishMat: ContentId;
  fishName: string;
  fishItem: ContentId;
  herbMat: ContentId;
  herbName: string;
  herbItem: ContentId;
  hideMat: ContentId;
  hideName: string;
  hideItem: ContentId;
  leatherItem: ContentId;
  fiberMat: ContentId;
  fiberName: string;
  fiberItem: ContentId;
  boltItem: ContentId;
  gemMat: ContentId;
  gemName: string;
  rawGemItem: ContentId;
  cutGemItem: ContentId;
  // Layer 1 intermediate outputs per tier (consumed by Layer 2 skills)
  flourItem: ContentId;
  cutMeatItem: ContentId;
  spiritItem: ContentId;
  paperItem: ContentId;
  dyeItem: ContentId;
  ropeItem: ContentId;
  waxItem: ContentId;
  cropRawItem: ContentId;
}

const TIER_WEIGHTS_BY_BAND: Record<1 | 2 | 3 | 4 | 5, Record<ItemTierId, number>> = {
  1: { poor: 8, common: 64, uncommon: 22, rare: 6, epic: 0, artifact: 0, transcendent: 0 },
  2: { poor: 4, common: 46, uncommon: 34, rare: 14, epic: 2, artifact: 0, transcendent: 0 },
  3: { poor: 1, common: 26, uncommon: 36, rare: 25, epic: 10, artifact: 2, transcendent: 0 },
  4: { poor: 0, common: 12, uncommon: 26, rare: 32, epic: 20, artifact: 8, transcendent: 2 },
  5: { poor: 0, common: 4, uncommon: 14, rare: 28, epic: 30, artifact: 17, transcendent: 7 },
};

const TIER_LEVELS: readonly { tier: number; band: 1 | 2 | 3 | 4 | 5; lv: number; craftLv: number; dur: number }[] = [
  { tier: 1, band: 1, lv: 1, craftLv: 1, dur: 30 },
  { tier: 2, band: 1, lv: 40, craftLv: 42, dur: 30 },
  { tier: 3, band: 2, lv: 80, craftLv: 84, dur: 40 },
  { tier: 4, band: 2, lv: 120, craftLv: 124, dur: 40 },
  { tier: 5, band: 3, lv: 160, craftLv: 165, dur: 40 },
  { tier: 6, band: 3, lv: 200, craftLv: 205, dur: 50 },
  { tier: 7, band: 3, lv: 240, craftLv: 245, dur: 50 },
  { tier: 8, band: 4, lv: 280, craftLv: 285, dur: 50 },
  { tier: 9, band: 4, lv: 320, craftLv: 325, dur: 50 },
  { tier: 10, band: 4, lv: 360, craftLv: 368, dur: 60 },
  { tier: 11, band: 5, lv: 410, craftLv: 418, dur: 60 },
  { tier: 12, band: 5, lv: 455, craftLv: 470, dur: 60 },
];

export const T12_LADDER_TABLES: readonly TierLadderRow[] = [
  {
    tier: 1, band: 1, levelReq: 1, craftLevelReq: 1, durationTicks: 30, xp: 16, masteryXp: 10, valueBase: 5,
    allowsHighTierCraft: false, tierWeights: TIER_WEIGHTS_BY_BAND[1],
    metalMat: 'mat_copper', metalName: 'Copper', oreItem: 'item_copper_ore', ingotItem: 'item_copper_ingot',
    woodMat: 'mat_birch', woodName: 'Birch', logItem: 'item_birch_log', plankItem: 'item_birch_plank',
    stoneMat: 'mat_chalk', stoneName: 'Chalk', rawStoneItem: 'item_chalk_stone', ashlarItem: 'item_t12_ashlar_t1',
    fishMat: 'mat_minnow', fishName: 'Minnow', fishItem: 'item_raw_minnow',
    herbMat: 'mat_sage', herbName: 'Sage', herbItem: 'item_sage_leaf',
    hideMat: 'mat_rat_pelt', hideName: 'Rat Pelt', hideItem: 'item_rat_pelt', leatherItem: 'item_rat_leather',
    fiberMat: 'mat_linen', fiberName: 'Linen', fiberItem: 'item_linen_fiber', boltItem: 'item_linen_bolt',
    gemMat: 'mat_quartz', gemName: 'Quartz', rawGemItem: 'item_quartz_gem', cutGemItem: 'item_cut_quartz',
    flourItem: 'item_t12_flour_t1', cutMeatItem: 'item_t12_meat_t1', spiritItem: 'item_t12_spirit_t1',
    paperItem: 'item_t12_paper_t1', dyeItem: 'item_t12_dye_t1', ropeItem: 'item_t12_rope_t1',
    waxItem: 'item_t12_wax_t1', cropRawItem: 'item_wheat_grain',
  },
  {
    tier: 2, band: 1, levelReq: 40, craftLevelReq: 42, durationTicks: 30, xp: 45, masteryXp: 18, valueBase: 14,
    allowsHighTierCraft: false, tierWeights: TIER_WEIGHTS_BY_BAND[1],
    metalMat: 'mat_bronze', metalName: 'Bronze', oreItem: 'item_tin_ore', ingotItem: 'item_bronze_ingot',
    woodMat: 'mat_oak', woodName: 'Oak', logItem: 'item_oak_log', plankItem: 'item_oak_plank',
    stoneMat: 'mat_limestone', stoneName: 'Limestone', rawStoneItem: 'item_limestone_block', ashlarItem: 'item_t12_ashlar_t2',
    fishMat: 'mat_trout', fishName: 'Trout', fishItem: 'item_raw_trout',
    herbMat: 'mat_mint', herbName: 'Mint', herbItem: 'item_mint_leaf',
    hideMat: 'mat_wolf_hide', hideName: 'Wolf Hide', hideItem: 'item_wolf_hide', leatherItem: 'item_wolf_leather',
    fiberMat: 'mat_cotton', fiberName: 'Cotton', fiberItem: 'item_cotton_fiber', boltItem: 'item_cotton_bolt',
    gemMat: 'mat_amethyst', gemName: 'Amethyst', rawGemItem: 'item_amethyst_gem', cutGemItem: 'item_cut_amethyst',
    flourItem: 'item_t12_flour_t2', cutMeatItem: 'item_t12_meat_t2', spiritItem: 'item_t12_spirit_t2',
    paperItem: 'item_t12_paper_t2', dyeItem: 'item_t12_dye_t2', ropeItem: 'item_t12_rope_t2',
    waxItem: 'item_t12_wax_t2', cropRawItem: 'item_barley_grain',
  },
  {
    tier: 3, band: 2, levelReq: 80, craftLevelReq: 84, durationTicks: 40, xp: 95, masteryXp: 28, valueBase: 32,
    allowsHighTierCraft: false, tierWeights: TIER_WEIGHTS_BY_BAND[2],
    metalMat: 'mat_iron', metalName: 'Iron', oreItem: 'item_iron_ore', ingotItem: 'item_iron_ingot',
    woodMat: 'mat_ash', woodName: 'Ash', logItem: 'item_ash_log', plankItem: 'item_ash_plank',
    stoneMat: 'mat_sandstone', stoneName: 'Sandstone', rawStoneItem: 'item_sandstone_block', ashlarItem: 'item_t12_ashlar_t3',
    fishMat: 'mat_salmon', fishName: 'Salmon', fishItem: 'item_raw_salmon',
    herbMat: 'mat_chamomile', herbName: 'Chamomile', herbItem: 'item_chamomile_blossom',
    hideMat: 'mat_deer_hide', hideName: 'Deer Hide', hideItem: 'item_deer_hide', leatherItem: 'item_deer_leather',
    fiberMat: 'mat_wool', fiberName: 'Wool', fiberItem: 'item_wool_fiber', boltItem: 'item_wool_bolt',
    gemMat: 'mat_topaz', gemName: 'Topaz', rawGemItem: 'item_topaz_gem', cutGemItem: 'item_cut_topaz',
    flourItem: 'item_t12_flour_t3', cutMeatItem: 'item_t12_meat_t3', spiritItem: 'item_t12_spirit_t3',
    paperItem: 'item_t12_paper_t3', dyeItem: 'item_t12_dye_t3', ropeItem: 'item_t12_rope_t3',
    waxItem: 'item_t12_wax_t3', cropRawItem: 'item_rye_grain',
  },
  {
    tier: 4, band: 2, levelReq: 120, craftLevelReq: 124, durationTicks: 40, xp: 175, masteryXp: 40, valueBase: 68,
    allowsHighTierCraft: false, tierWeights: TIER_WEIGHTS_BY_BAND[2],
    metalMat: 'mat_steel', metalName: 'Steel', oreItem: 'item_coal_seam_ore', ingotItem: 'item_steel_ingot',
    woodMat: 'mat_yew', woodName: 'Yew', logItem: 'item_yew_log', plankItem: 'item_yew_plank',
    stoneMat: 'mat_granite', stoneName: 'Granite', rawStoneItem: 'item_granite_block', ashlarItem: 'item_t12_ashlar_t4',
    fishMat: 'mat_bass', fishName: 'Bass', fishItem: 'item_raw_bass',
    herbMat: 'mat_lavender', herbName: 'Lavender', herbItem: 'item_lavender_sprig',
    hideMat: 'mat_boar_hide', hideName: 'Boar Hide', hideItem: 'item_boar_hide', leatherItem: 'item_boar_leather',
    fiberMat: 'mat_silk', fiberName: 'Silk', fiberItem: 'item_silk_fiber', boltItem: 'item_silk_bolt',
    gemMat: 'mat_ruby', gemName: 'Ruby', rawGemItem: 'item_ruby_gem', cutGemItem: 'item_cut_ruby',
    flourItem: 'item_t12_flour_t4', cutMeatItem: 'item_t12_meat_t4', spiritItem: 'item_t12_spirit_t4',
    paperItem: 'item_t12_paper_t4', dyeItem: 'item_t12_dye_t4', ropeItem: 'item_t12_rope_t4',
    waxItem: 'item_t12_wax_t4', cropRawItem: 'item_golden_hops',
  },
  {
    tier: 5, band: 3, levelReq: 160, craftLevelReq: 165, durationTicks: 40, xp: 310, masteryXp: 58, valueBase: 140,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[3],
    metalMat: 'mat_silver', metalName: 'Silver', oreItem: 'item_silver_ore', ingotItem: 'item_silver_ingot',
    woodMat: 'mat_elderwood', woodName: 'Elderwood', logItem: 'item_elderwood_log', plankItem: 'item_elderwood_plank',
    stoneMat: 'mat_marble', stoneName: 'Marble', rawStoneItem: 'item_marble_slab', ashlarItem: 'item_t12_ashlar_t5',
    fishMat: 'mat_pufferfish', fishName: 'Pufferfish', fishItem: 'item_raw_pufferfish',
    herbMat: 'mat_ginseng', herbName: 'Ginseng', herbItem: 'item_ginseng_root',
    hideMat: 'mat_bear_hide', hideName: 'Bear Hide', hideItem: 'item_bear_hide', leatherItem: 'item_bear_leather',
    fiberMat: 'mat_spider_silk', fiberName: 'Spider Silk', fiberItem: 'item_spider_silk_fiber', boltItem: 'item_spider_silk_bolt',
    gemMat: 'mat_sapphire', gemName: 'Sapphire', rawGemItem: 'item_sapphire_gem', cutGemItem: 'item_cut_sapphire',
    flourItem: 'item_t12_flour_t5', cutMeatItem: 'item_t12_meat_t5', spiritItem: 'item_t12_spirit_t5',
    paperItem: 'item_t12_paper_t5', dyeItem: 'item_t12_dye_t5', ropeItem: 'item_t12_rope_t5',
    waxItem: 'item_t12_wax_t5', cropRawItem: 'item_wild_berries',
  },
  {
    tier: 6, band: 3, levelReq: 200, craftLevelReq: 205, durationTicks: 50, xp: 520, masteryXp: 82, valueBase: 280,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[3],
    metalMat: 'mat_gold', metalName: 'Gold', oreItem: 'item_gold_ore', ingotItem: 'item_gold_ingot',
    woodMat: 'mat_ironwood', woodName: 'Ironwood', logItem: 'item_ironwood_log', plankItem: 'item_ironwood_plank',
    stoneMat: 'mat_obsidian', stoneName: 'Obsidian', rawStoneItem: 'item_obsidian_shard', ashlarItem: 'item_t12_ashlar_t6',
    fishMat: 'mat_swordfish', fishName: 'Swordfish', fishItem: 'item_raw_swordfish',
    herbMat: 'mat_mandrake', herbName: 'Mandrake', herbItem: 'item_mandrake_root',
    hideMat: 'mat_tiger_hide', hideName: 'Tiger Hide', hideItem: 'item_tiger_hide', leatherItem: 'item_tiger_leather',
    fiberMat: 'mat_moonweave', fiberName: 'Moonweave', fiberItem: 'item_moonweave_fiber', boltItem: 'item_moonweave_bolt',
    gemMat: 'mat_emerald', gemName: 'Emerald', rawGemItem: 'item_emerald_gem', cutGemItem: 'item_cut_emerald',
    flourItem: 'item_t12_flour_t6', cutMeatItem: 'item_t12_meat_t6', spiritItem: 'item_t12_spirit_t6',
    paperItem: 'item_t12_paper_t6', dyeItem: 'item_t12_dye_t6', ropeItem: 'item_t12_rope_t6',
    waxItem: 'item_t12_wax_t6', cropRawItem: 'item_forest_mushroom',
  },
  {
    tier: 7, band: 3, levelReq: 240, craftLevelReq: 245, durationTicks: 50, xp: 860, masteryXp: 115, valueBase: 540,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[3],
    metalMat: 'mat_dusk_iron', metalName: 'Dusk Iron', oreItem: 'item_dusk_iron_ore', ingotItem: 'item_dusk_iron_ingot',
    woodMat: 'mat_moonwillow', woodName: 'Moonwillow', logItem: 'item_moonwillow_log', plankItem: 'item_moonwillow_plank',
    stoneMat: 'mat_duskstone', stoneName: 'Duskstone', rawStoneItem: 'item_duskstone_raw', ashlarItem: 'item_t12_ashlar_t7',
    fishMat: 'mat_shark', fishName: 'Shark', fishItem: 'item_raw_shark',
    herbMat: 'mat_bloodroot', herbName: 'Bloodroot', herbItem: 'item_bloodroot_herb',
    hideMat: 'mat_dusk_hide', hideName: 'Dusk Hide', hideItem: 'item_dusk_hide', leatherItem: 'item_dusk_leather',
    fiberMat: 'mat_duskcloth', fiberName: 'Duskcloth', fiberItem: 'item_duskcloth_fiber', boltItem: 'item_duskcloth_bolt',
    gemMat: 'mat_diamond', gemName: 'Diamond', rawGemItem: 'item_diamond_gem', cutGemItem: 'item_cut_diamond',
    flourItem: 'item_t12_flour_t7', cutMeatItem: 'item_t12_meat_t7', spiritItem: 'item_t12_spirit_t7',
    paperItem: 'item_t12_paper_t7', dyeItem: 'item_t12_dye_t7', ropeItem: 'item_t12_rope_t7',
    waxItem: 'item_t12_wax_t7', cropRawItem: 'item_t12_crop_t7',
  },
  {
    tier: 8, band: 4, levelReq: 280, craftLevelReq: 285, durationTicks: 50, xp: 1420, masteryXp: 160, valueBase: 1020,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[4],
    metalMat: 'mat_starmetal', metalName: 'Starmetal', oreItem: 'item_starmetal_ore', ingotItem: 'item_starmetal_ingot',
    woodMat: 'mat_bloodwood', woodName: 'Bloodwood', logItem: 'item_bloodwood_log', plankItem: 'item_bloodwood_plank',
    stoneMat: 'mat_starmetal_rock', stoneName: 'Starmetal Rock', rawStoneItem: 'item_starmetal_rock_raw', ashlarItem: 'item_t12_ashlar_t8',
    fishMat: 'mat_giant_squid', fishName: 'Giant Squid', fishItem: 'item_raw_giant_squid',
    herbMat: 'mat_moonflower', herbName: 'Moonflower', herbItem: 'item_moonflower_petal',
    hideMat: 'mat_dragon_hide', hideName: 'Dragon Hide', hideItem: 'item_dragon_hide', leatherItem: 'item_dragon_leather',
    fiberMat: 'mat_starlight_silk', fiberName: 'Starlight Silk', fiberItem: 'item_starlight_silk_fiber', boltItem: 'item_starlight_silk_bolt',
    gemMat: 'mat_duskstone_gem', gemName: 'Duskstone Gem', rawGemItem: 'item_duskstone_gem', cutGemItem: 'item_cut_duskstone_gem',
    flourItem: 'item_t12_flour_t8', cutMeatItem: 'item_t12_meat_t8', spiritItem: 'item_t12_spirit_t8',
    paperItem: 'item_t12_paper_t8', dyeItem: 'item_t12_dye_t8', ropeItem: 'item_t12_rope_t8',
    waxItem: 'item_t12_wax_t8', cropRawItem: 'item_t12_crop_t8',
  },
  {
    tier: 9, band: 4, levelReq: 320, craftLevelReq: 325, durationTicks: 50, xp: 2350, masteryXp: 225, valueBase: 1900,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[4],
    metalMat: 'mat_void_ore', metalName: 'Voidsteel', oreItem: 'item_void_ore', ingotItem: 'item_void_ingot',
    woodMat: 'mat_starmetal_bark', woodName: 'Starmetal Bark', logItem: 'item_starmetal_bark_log', plankItem: 'item_starmetal_bark_plank',
    stoneMat: 'mat_void_stone', stoneName: 'Void Stone', rawStoneItem: 'item_void_stone_raw', ashlarItem: 'item_t12_ashlar_t9',
    fishMat: 'mat_kraken', fishName: 'Kraken', fishItem: 'item_raw_kraken',
    herbMat: 'mat_starleaf', herbName: 'Starleaf', herbItem: 'item_starleaf_herb',
    hideMat: 'mat_void_hide', hideName: 'Void Hide', hideItem: 'item_void_hide', leatherItem: 'item_void_leather',
    fiberMat: 'mat_voidweave', fiberName: 'Voidweave', fiberItem: 'item_voidweave_fiber', boltItem: 'item_voidweave_bolt',
    gemMat: 'mat_stargem', gemName: 'Stargem', rawGemItem: 'item_stargem_raw', cutGemItem: 'item_cut_stargem',
    flourItem: 'item_t12_flour_t9', cutMeatItem: 'item_t12_meat_t9', spiritItem: 'item_t12_spirit_t9',
    paperItem: 'item_t12_paper_t9', dyeItem: 'item_t12_dye_t9', ropeItem: 'item_t12_rope_t9',
    waxItem: 'item_t12_wax_t9', cropRawItem: 'item_t12_crop_t9',
  },
  {
    tier: 10, band: 4, levelReq: 360, craftLevelReq: 368, durationTicks: 60, xp: 3900, masteryXp: 315, valueBase: 3500,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[4],
    metalMat: 'mat_aetherium', metalName: 'Aetherium', oreItem: 'item_aetherium_ore', ingotItem: 'item_aetherium_ingot',
    woodMat: 'mat_worldroot', woodName: 'Worldroot', logItem: 'item_worldroot_log', plankItem: 'item_worldroot_plank',
    stoneMat: 'mat_aetherium_stone', stoneName: 'Aetherium Stone', rawStoneItem: 'item_aetherium_stone_raw', ashlarItem: 'item_t12_ashlar_t10',
    fishMat: 'mat_leviathan', fishName: 'Leviathan', fishItem: 'item_raw_leviathan',
    herbMat: 'mat_voidbloom', herbName: 'Voidbloom', herbItem: 'item_voidbloom_herb',
    hideMat: 'mat_aether_hide', hideName: 'Aether Hide', hideItem: 'item_aether_hide', leatherItem: 'item_aether_leather',
    fiberMat: 'mat_aetherthread', fiberName: 'Aetherthread', fiberItem: 'item_aetherthread_fiber', boltItem: 'item_aetherthread_bolt',
    gemMat: 'mat_voidgem', gemName: 'Voidgem', rawGemItem: 'item_voidgem_raw', cutGemItem: 'item_cut_voidgem',
    flourItem: 'item_t12_flour_t10', cutMeatItem: 'item_t12_meat_t10', spiritItem: 'item_t12_spirit_t10',
    paperItem: 'item_t12_paper_t10', dyeItem: 'item_t12_dye_t10', ropeItem: 'item_t12_rope_t10',
    waxItem: 'item_t12_wax_t10', cropRawItem: 'item_t12_crop_t10',
  },
  {
    tier: 11, band: 5, levelReq: 410, craftLevelReq: 418, durationTicks: 60, xp: 6400, masteryXp: 440, valueBase: 6400,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[5],
    metalMat: 'mat_celestial_ore', metalName: 'Celestial', oreItem: 'item_celestial_ore', ingotItem: 'item_celestial_ingot',
    woodMat: 'mat_voidwood', woodName: 'Voidwood', logItem: 'item_voidwood_log', plankItem: 'item_voidwood_plank',
    stoneMat: 'mat_celestial_marble', stoneName: 'Celestial Marble', rawStoneItem: 'item_celestial_marble_raw', ashlarItem: 'item_t12_ashlar_t11',
    fishMat: 'mat_voidfish', fishName: 'Voidfish', fishItem: 'item_raw_voidfish',
    herbMat: 'mat_aetherpetal', herbName: 'Aetherpetal', herbItem: 'item_aetherpetal_herb',
    hideMat: 'mat_celestial_hide', hideName: 'Celestial Hide', hideItem: 'item_celestial_hide', leatherItem: 'item_celestial_leather',
    fiberMat: 'mat_celestial_cloth', fiberName: 'Celestial Cloth', fiberItem: 'item_celestial_cloth_fiber', boltItem: 'item_celestial_cloth_bolt',
    gemMat: 'mat_aethergem', gemName: 'Aethergem', rawGemItem: 'item_aethergem_raw', cutGemItem: 'item_cut_aethergem',
    flourItem: 'item_t12_flour_t11', cutMeatItem: 'item_t12_meat_t11', spiritItem: 'item_t12_spirit_t11',
    paperItem: 'item_t12_paper_t11', dyeItem: 'item_t12_dye_t11', ropeItem: 'item_t12_rope_t11',
    waxItem: 'item_t12_wax_t11', cropRawItem: 'item_t12_crop_t11',
  },
  {
    tier: 12, band: 5, levelReq: 455, craftLevelReq: 470, durationTicks: 60, xp: 10500, masteryXp: 620, valueBase: 12000,
    allowsHighTierCraft: true, tierWeights: TIER_WEIGHTS_BY_BAND[5],
    metalMat: 'mat_worldstone', metalName: 'Worldstone', oreItem: 'item_worldstone_ore', ingotItem: 'item_worldstone_ingot',
    woodMat: 'mat_aetherwood', woodName: 'Aetherwood', logItem: 'item_aetherwood_log', plankItem: 'item_aetherwood_plank',
    stoneMat: 'mat_worldstone_rock', stoneName: 'Worldstone Rock', rawStoneItem: 'item_worldstone_rock_raw', ashlarItem: 'item_t12_ashlar_t12',
    fishMat: 'mat_starwhale', fishName: 'Starwhale', fishItem: 'item_raw_starwhale',
    herbMat: 'mat_worldbloom', herbName: 'Worldbloom', herbItem: 'item_worldbloom_herb',
    hideMat: 'mat_worldhide', hideName: 'Worldhide', hideItem: 'item_worldhide', leatherItem: 'item_worldhide_leather',
    fiberMat: 'mat_worldweave', fiberName: 'Worldweave', fiberItem: 'item_worldweave_fiber', boltItem: 'item_worldweave_bolt',
    gemMat: 'mat_worldgem', gemName: 'Worldgem', rawGemItem: 'item_worldgem_raw', cutGemItem: 'item_cut_worldgem',
    flourItem: 'item_t12_flour_t12', cutMeatItem: 'item_t12_meat_t12', spiritItem: 'item_t12_spirit_t12',
    paperItem: 'item_t12_paper_t12', dyeItem: 'item_t12_dye_t12', ropeItem: 'item_t12_rope_t12',
    waxItem: 'item_t12_wax_t12', cropRawItem: 'item_t12_crop_t12',
  },
];

function regItem(params: {
  id: ContentId;
  name: string;
  desc: string;
  imageKey: string;
  kind: ItemDef['kind'];
  materialId?: ContentId;
  baseValue: number;
  baseDurability?: number;
  baseStats?: Record<string, number>;
  stackable?: boolean;
  consumeEffect?: ItemDef['consumeEffect'];
  tags: string[];
}): void {
  const nKey = `item.${params.id}.name`;
  const dKey = `item.${params.id}.desc`;
  T12_STRINGS[nKey] = params.name;
  T12_STRINGS[dKey] = params.desc;
  T12_ITEMS.push({
    id: params.id,
    nameKey: nKey,
    descriptionKey: dKey,
    imageKey: params.imageKey,
    kind: params.kind,
    materialId: params.materialId,
    baseStats: params.baseStats ?? {},
    baseDurability: params.baseDurability ?? 0,
    baseValue: params.baseValue,
    stackable: params.stackable ?? true,
    consumeEffect: params.consumeEffect,
    tags: params.tags,
  });
}

function regGatherAction(params: {
  id: ContentId;
  skillId: ContentId;
  name: string;
  levelReq: number;
  durationTicks: number;
  outputItemId: ContentId;
  xp: number;
  masteryXp: number;
  toolType: string;
  minToolTier: number;
  tags: string[];
}): void {
  const nameKey = `action.${params.id}.name`;
  const mastId = `mast_${params.id}`;
  T12_STRINGS[nameKey] = params.name;

  T12_ACTIONS.push({
    id: params.id,
    skillId: params.skillId,
    nameKey,
    levelReq: params.levelReq,
    durationTicks: params.durationTicks,
    inputs: [],
    outputs: [{ itemId: params.outputItemId, minQty: 1, maxQty: 2, chance: 1 }],
    byproducts: [],
    xp: params.xp,
    masteryXp: params.masteryXp,
    failureChance: 0,
    failureRule: { consumeInputs: false, partialXpRatio: 0, toolWearMult: 1 },
    toolReq: { toolType: params.toolType, minTier: params.minToolTier },
    unlockConditions: [],
    masteryId: mastId,
    isPassiveEligible: true,
    tags: params.tags,
  });

  (T12_GATHERING_ACTION_IDS_BY_SKILL[params.skillId] ??= []).push(params.id);
}

function regRecipe(params: {
  id: ContentId;
  name: string;
  skillId: ContentId;
  levelReq: number;
  stationId?: ContentId;
  minStationTier?: number;
  toolType?: string;
  durationTicks: number;
  inputs: { itemId: ContentId; quantity: number }[];
  outputItemId: ContentId;
  minQty?: number;
  maxQty?: number;
  xp: number;
  masteryXp: number;
  allowsHighTierCraft: boolean;
  tierWeights: Record<ItemTierId, number>;
  tags: string[];
}): void {
  const nKey = `recipe.${params.id}.name`;
  T12_STRINGS[nKey] = params.name;
  T12_RECIPES.push({
    id: params.id,
    nameKey: nKey,
    skillId: params.skillId,
    levelReq: params.levelReq,
    stationReq: params.stationId
      ? { stationId: params.stationId, minTier: params.minStationTier ?? 1 }
      : undefined,
    toolReq: params.toolType ? { toolType: params.toolType, minTier: 1 } : undefined,
    durationTicks: params.durationTicks,
    inputs: params.inputs,
    outputs: [
      {
        itemId: params.outputItemId,
        minQty: params.minQty ?? 1,
        maxQty: params.maxQty ?? 1,
      },
    ],
    byproducts: [],
    xp: params.xp,
    masteryXp: params.masteryXp,
    failureChance: 0.03,
    failureRule: {
      consumeInputs: true,
      partialXpRatio: 0.25,
      toolWearMult: 1,
    },
    allowsHighTierCraft: params.allowsHighTierCraft,
    tierRollWeights: params.tierWeights,
    unlockConditions: [],
    tags: params.tags,
  });
}

// ============================================================================
// 1. REGISTER MISSING LAYER-0 RAW & LAYER-1 REFINED MATERIALS (T1–T12)
// ============================================================================

// T4 Coal Seam Ore (feeds Steel in Mining T4)
regItem({
  id: 'item_coal_seam_ore',
  name: 'Rich Coal-Iron Ore',
  desc: 'Carbon-laced iron seam ideal for forging high-grade Steel ingots.',
  imageKey: 'item_ore',
  kind: 'raw',
  materialId: 'mat_steel',
  baseValue: 48,
  tags: ['ore', 'raw', 't4'],
});

// Missing Cut Gems for T2, T3, T5
const EXTRA_LOW_CUT_GEMS: { id: ContentId; name: string; mat: ContentId; tier: number; val: number }[] = [
  { id: 'item_cut_amethyst', name: 'Cut Amethyst', mat: 'mat_amethyst', tier: 2, val: 28 },
  { id: 'item_cut_topaz', name: 'Cut Topaz', mat: 'mat_topaz', tier: 3, val: 62 },
  { id: 'item_cut_sapphire', name: 'Cut Sapphire', mat: 'mat_sapphire', tier: 5, val: 220 },
];
for (const cg of EXTRA_LOW_CUT_GEMS) {
  regItem({
    id: cg.id,
    name: cg.name,
    desc: `Precision-faceted Tier ${cg.tier} gemstone used in jewelry, runecrafting, and enchanting.`,
    imageKey: 'item_jewelry',
    kind: 'refined',
    materialId: cg.mat,
    baseValue: cg.val,
    tags: ['gem', 'refined', `t${cg.tier}`],
  });
}

// T7–T12 Raw & Primary Refined Materials across all 8 ladders + T7–T12 High-Tier Crops
const HIGH_CROP_NAMES = [
  'Moonwheat Grain',
  'Starbarley Grain',
  'Voidrye Grain',
  'Aether Hops',
  'Celestial Spelt',
  'Worldgrain Harvest',
];

for (const row of T12_LADDER_TABLES) {
  const t = row.tier;
  if (t >= 7) {
    regItem({ id: row.oreItem, name: `${row.metalName} Ore`, desc: `Tier ${t} raw metallic ore mined from deep veins.`, imageKey: 'item_ore', kind: 'raw', materialId: row.metalMat, baseValue: row.valueBase, tags: ['ore', 'raw', `t${t}`] });
    regItem({ id: row.ingotItem, name: `${row.metalName} Ingot`, desc: `Tier ${t} smelted ${row.metalName} bar.`, imageKey: 'item_ingot', kind: 'refined', materialId: row.metalMat, baseValue: Math.round(row.valueBase * 2.2), tags: ['ingot', 'refined', `t${t}`] });

    regItem({ id: row.logItem, name: `${row.woodName} Log`, desc: `Tier ${t} raw timber felled from high-tier groves.`, imageKey: 'item_wood_log', kind: 'raw', materialId: row.woodMat, baseValue: row.valueBase, tags: ['wood', 'raw', `t${t}`] });
    regItem({ id: row.plankItem, name: `${row.woodName} Plank`, desc: `Tier ${t} milled ${row.woodName} lumber.`, imageKey: 'item_wood_log', kind: 'refined', materialId: row.woodMat, baseValue: Math.round(row.valueBase * 2.1), tags: ['plank', 'refined', `t${t}`] });

    regItem({ id: row.rawStoneItem, name: `Raw ${row.stoneName}`, desc: `Tier ${t} quarried stone slab.`, imageKey: 'item_ore', kind: 'raw', materialId: row.stoneMat, baseValue: row.valueBase, tags: ['stone', 'raw', `t${t}`] });
    regItem({ id: row.fishItem, name: `Raw ${row.fishName}`, desc: `Tier ${t} deep-water catch prized by master cooks.`, imageKey: 'item_food_raw', kind: 'raw', materialId: row.fishMat, baseValue: row.valueBase, tags: ['fish', 'raw', `t${t}`] });
    regItem({ id: row.herbItem, name: `${row.herbName}`, desc: `Tier ${t} potent botanical harvested for endgame alchemy and herblore.`, imageKey: 'item_birch_sap', kind: 'raw', materialId: row.herbMat, baseValue: row.valueBase, tags: ['herb', 'raw', `t${t}`] });

    regItem({ id: row.hideItem, name: `${row.hideName}`, desc: `Tier ${t} rugged beast hide.`, imageKey: 'item_armor_chest', kind: 'raw', materialId: row.hideMat, baseValue: row.valueBase, tags: ['hide', 'raw', `t${t}`] });
    regItem({ id: row.leatherItem, name: `${row.hideName.replace(/ Hide$/, '')} Leather`, desc: `Tier ${t} cured artisan leather.`, imageKey: 'item_armor_chest', kind: 'refined', materialId: row.hideMat, baseValue: Math.round(row.valueBase * 2.1), tags: ['leather', 'refined', `t${t}`] });

    regItem({ id: row.fiberItem, name: `${row.fiberName} Fiber`, desc: `Tier ${t} raw textile filament.`, imageKey: 'item_birch_sap', kind: 'raw', materialId: row.fiberMat, baseValue: row.valueBase, tags: ['fiber', 'raw', `t${t}`] });
    regItem({ id: row.boltItem, name: `${row.fiberName} Bolt`, desc: `Tier ${t} loomed artisan cloth bolt.`, imageKey: 'item_armor_chest', kind: 'refined', materialId: row.fiberMat, baseValue: Math.round(row.valueBase * 2.1), tags: ['cloth', 'refined', `t${t}`] });

    regItem({ id: row.rawGemItem, name: `Uncut ${row.gemName}`, desc: `Tier ${t} raw crystalline gemstone.`, imageKey: 'item_jewelry', kind: 'raw', materialId: row.gemMat, baseValue: Math.round(row.valueBase * 1.4), tags: ['gem', 'raw', `t${t}`] });
    regItem({ id: row.cutGemItem, name: `Cut ${row.gemName}`, desc: `Tier ${t} precision-cut gemstone.`, imageKey: 'item_jewelry', kind: 'refined', materialId: row.gemMat, baseValue: Math.round(row.valueBase * 2.8), tags: ['gem', 'refined', `t${t}`] });

    regItem({ id: row.cropRawItem, name: HIGH_CROP_NAMES[t - 7], desc: `Tier ${t} frontier agricultural harvest.`, imageKey: 'item_birch_sap', kind: 'raw', materialId: row.herbMat, baseValue: row.valueBase, tags: ['crop', 'raw', `t${t}`] });
  }

  // Layer 1 Intermediate Refined Materials across all T1–T12 (consumed strictly by Layer 2 skills)
  regItem({ id: row.ashlarItem, name: `${row.stoneName} Ashlar`, desc: `Tier ${t} dressed masonry block.`, imageKey: 'item_ore', kind: 'refined', materialId: row.stoneMat, baseValue: Math.round(row.valueBase * 1.9), tags: ['masonry', 'refined', `t${t}`] });
  regItem({ id: row.flourItem, name: `T${t} ${row.herbName} Meal Flour`, desc: `Tier ${t} stone-milled grain flour.`, imageKey: 'item_food_raw', kind: 'refined', materialId: row.herbMat, baseValue: Math.round(row.valueBase * 1.7), tags: ['milling', 'refined', `t${t}`] });
  regItem({ id: row.cutMeatItem, name: `T${t} ${row.hideName.replace(/ Hide$| Pelt$/, '')} Prime Cut`, desc: `Tier ${t} butchered prime meat cut.`, imageKey: 'item_food_raw', kind: 'refined', materialId: row.hideMat, baseValue: Math.round(row.valueBase * 1.8), tags: ['butchery', 'refined', `t${t}`] });
  regItem({ id: row.spiritItem, name: `T${t} ${row.herbName} Distillate`, desc: `Tier ${t} concentrated alchemical spirit.`, imageKey: 'item_birch_tonic', kind: 'refined', materialId: row.herbMat, baseValue: Math.round(row.valueBase * 2.0), tags: ['distilling', 'refined', `t${t}`] });
  regItem({ id: row.paperItem, name: `${row.woodName} Parchment`, desc: `Tier ${t} pressed craft parchment sheet.`, imageKey: 'item_birch_sap', kind: 'refined', materialId: row.woodMat, baseValue: Math.round(row.valueBase * 1.8), tags: ['paper', 'refined', `t${t}`] });
  regItem({ id: row.dyeItem, name: `${row.herbName} Pigment Dye`, desc: `Tier ${t} vibrant botanical dye.`, imageKey: 'item_birch_tonic', kind: 'refined', materialId: row.herbMat, baseValue: Math.round(row.valueBase * 1.8), tags: ['dye', 'refined', `t${t}`] });
  regItem({ id: row.ropeItem, name: `${row.fiberName} Braided Rope`, desc: `Tier ${t} high-tensile braided cordage.`, imageKey: 'item_wood_log', kind: 'refined', materialId: row.fiberMat, baseValue: Math.round(row.valueBase * 1.8), tags: ['rope', 'refined', `t${t}`] });
  regItem({ id: row.waxItem, name: `T${t} ${row.herbName} Infused Wax`, desc: `Tier ${t} clarified chandlery wax & balm base.`, imageKey: 'item_birch_sap', kind: 'refined', materialId: row.herbMat, baseValue: Math.round(row.valueBase * 1.7), tags: ['wax', 'refined', `t${t}`] });
}

// ============================================================================
// 2. COMPLETE ALL 16 GATHERING SKILLS TO FULL T1–T12 ACTIONS (Lv 1–455+)
// ============================================================================

interface GatherSkillGapSpec {
  skillId: ContentId;
  toolType: string;
  missingTiers: number[]; // Tiers to add so total actions cover all 12 tiers
  actionVerb: string;
  getTarget: (row: TierLadderRow) => { label: string; itemId: ContentId };
}

const GATHER_SKILL_SPECS: readonly GatherSkillGapSpec[] = [
  { skillId: 'woodcutting', toolType: 'axe', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Fell', getTarget: (r) => ({ label: `${r.woodName} Timber`, itemId: r.logItem }) },
  { skillId: 'mining', toolType: 'pickaxe', missingTiers: [4, 7, 8, 9, 10, 11, 12], actionVerb: 'Mine', getTarget: (r) => ({ label: `${r.metalName} Vein`, itemId: r.oreItem }) },
  { skillId: 'quarrying', toolType: 'chisel', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Quarry', getTarget: (r) => ({ label: `${r.stoneName} Seam`, itemId: r.rawStoneItem }) },
  { skillId: 'fishing', toolType: 'rod', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Catch', getTarget: (r) => ({ label: `${r.fishName} Shoal`, itemId: r.fishItem }) },
  { skillId: 'farming', toolType: 'hoe', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Harvest', getTarget: (r) => ({ label: `T${r.tier} ${r.herbName} Field`, itemId: r.cropRawItem }) },
  { skillId: 'ranching', toolType: 'shears', missingTiers: [2, 5, 7, 8, 9, 10, 11, 12], actionVerb: 'Shear', getTarget: (r) => ({ label: `${r.fiberName} Flock`, itemId: r.fiberItem }) },
  { skillId: 'herbalism', toolType: 'sickle', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Gather', getTarget: (r) => ({ label: `${r.herbName} Grove`, itemId: r.herbItem }) },
  { skillId: 'foraging', toolType: 'knife', missingTiers: [3, 4, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Forage', getTarget: (r) => ({ label: `${r.herbName} Wilds`, itemId: r.herbItem }) },
  { skillId: 'hunting', toolType: 'knife', missingTiers: [1, 7, 8, 9, 10, 11, 12], actionVerb: 'Hunt', getTarget: (r) => ({ label: `${r.hideName} Quarry`, itemId: r.hideItem }) },
  { skillId: 'trapping', toolType: 'snare', missingTiers: [3, 5, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Snare', getTarget: (r) => ({ label: `${r.hideName} Trail`, itemId: r.hideItem }) },
  { skillId: 'scavenging', toolType: 'crowbar', missingTiers: [3, 5, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Scavenge', getTarget: (r) => ({ label: `${r.gemName} Reliquary`, itemId: r.rawGemItem }) },
  { skillId: 'insect_catching', toolType: 'net', missingTiers: [2, 3, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Net', getTarget: (r) => ({ label: `${r.fiberName} Silk Swarm`, itemId: r.fiberItem }) },
  { skillId: 'spelunking', toolType: 'pickaxe', missingTiers: [7, 8, 9, 10, 11, 12], actionVerb: 'Delve', getTarget: (r) => ({ label: `${r.gemName} Cavern`, itemId: r.rawGemItem }) },
  { skillId: 'salvaging', toolType: 'crowbar', missingTiers: [2, 4, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Salvage', getTarget: (r) => ({ label: `${r.metalName} Wreckage`, itemId: r.oreItem }) },
  { skillId: 'diving', toolType: 'net', missingTiers: [2, 4, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Dive', getTarget: (r) => ({ label: `${r.fishName} Trench`, itemId: r.fishItem }) },
  { skillId: 'beekeeping', toolType: 'smoker', missingTiers: [3, 5, 6, 7, 8, 9, 10, 11, 12], actionVerb: 'Tend', getTarget: (r) => ({ label: `${r.herbName} Apiary`, itemId: r.herbItem }) },
];

for (const gs of GATHER_SKILL_SPECS) {
  for (const t of gs.missingTiers) {
    const row = T12_LADDER_TABLES[t - 1];
    const target = gs.getTarget(row);
    const minToolTier = t >= 10 ? 5 : t >= 7 ? 3 : 1;
    regGatherAction({
      id: `act_t12_${gs.skillId}_t${t}`,
      skillId: gs.skillId,
      name: `${gs.actionVerb} ${target.label} (T${t})`,
      levelReq: row.levelReq,
      durationTicks: row.durationTicks,
      outputItemId: target.itemId,
      xp: row.xp,
      masteryXp: row.masteryXp,
      toolType: gs.toolType,
      minToolTier,
      tags: ['gathering', gs.skillId, `t${t}`],
    });
  }
}

// ============================================================================
// 3. COMPLETE ALL 38 PROCESSING / ARTISAN SKILLS TO FULL T1–T12 RECIPES (Lv 1–500)
// Strict Layer 0 -> Layer 1 -> Layer 2 DAG (0 cycles guaranteed!)
// ============================================================================

// 3A. LAYER 1: 14 Primary Refining Skills (Layer 0 Raw -> Layer 1 Refined ONLY)
for (const row of T12_LADDER_TABLES) {
  const t = row.tier;
  const stTier = t >= 9 ? 3 : t >= 5 ? 2 : 1;

  // 1. smelting (T1–T12 Ingots)
  regRecipe({
    id: `rec_t12_smelting_t${t}`,
    name: `Smelt ${row.metalName} Ingot (T${t})`,
    skillId: 'smelting',
    levelReq: row.craftLevelReq,
    stationId: 'station_smelter',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.oreItem, quantity: 2 }],
    outputItemId: row.ingotItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['smelting', 'refined', `t${t}`],
  });

  // 2. carpentry (T1–T12 Planks)
  regRecipe({
    id: `rec_t12_carpentry_t${t}`,
    name: `Saw ${row.woodName} Plank (T${t})`,
    skillId: 'carpentry',
    levelReq: row.craftLevelReq,
    stationId: 'station_carpenter_bench',
    minStationTier: stTier,
    toolType: 'saw',
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.logItem, quantity: 2 }],
    outputItemId: row.plankItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['carpentry', 'refined', `t${t}`],
  });

  // 3. tanning (T1–T12 Leathers)
  regRecipe({
    id: `rec_t12_tanning_t${t}`,
    name: `Tan ${row.hideName} Leather (T${t})`,
    skillId: 'tanning',
    levelReq: row.craftLevelReq,
    stationId: 'station_tanning_rack',
    minStationTier: stTier,
    toolType: 'knife',
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.hideItem, quantity: 2 }],
    outputItemId: row.leatherItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['tanning', 'refined', `t${t}`],
  });

  // 4. weaving (T1–T12 Cloth Bolts)
  regRecipe({
    id: `rec_t12_weaving_t${t}`,
    name: `Weave ${row.fiberName} Bolt (T${t})`,
    skillId: 'weaving',
    levelReq: row.craftLevelReq,
    stationId: 'station_loom',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.fiberItem, quantity: 2 }],
    outputItemId: row.boltItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['weaving', 'refined', `t${t}`],
  });

  // 5. gemcutting (T1–T12 Cut Gems)
  regRecipe({
    id: `rec_t12_gemcutting_t${t}`,
    name: `Facet ${row.gemName} (T${t})`,
    skillId: 'gemcutting',
    levelReq: row.craftLevelReq,
    stationId: 'station_jeweler_bench',
    minStationTier: stTier,
    toolType: 'loupe',
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.rawGemItem, quantity: 1 }],
    outputItemId: row.cutGemItem,
    xp: Math.round(row.xp * 1.25),
    masteryXp: Math.round(row.masteryXp * 1.15),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['gemcutting', 'refined', `t${t}`],
  });

  // 6. masonry (T1–T12 Dressed Stone Ashlars)
  regRecipe({
    id: `rec_t12_masonry_t${t}`,
    name: `Dress ${row.stoneName} Ashlar (T${t})`,
    skillId: 'masonry',
    levelReq: row.craftLevelReq,
    stationId: 'station_masonry_yard',
    minStationTier: stTier,
    toolType: 'chisel',
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.rawStoneItem, quantity: 2 }],
    outputItemId: row.ashlarItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['masonry', 'refined', `t${t}`],
  });

  // 7. milling (T1–T12 Flours)
  regRecipe({
    id: `rec_t12_milling_t${t}`,
    name: `Mill T${t} ${row.herbName} Flour`,
    skillId: 'milling',
    levelReq: row.craftLevelReq,
    stationId: 'station_millstone',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.cropRawItem, quantity: 2 }],
    outputItemId: row.flourItem,
    xp: Math.round(row.xp * 1.1),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['milling', 'refined', `t${t}`],
  });

  // 8. butchery (T1–T12 Prime Cuts)
  regRecipe({
    id: `rec_t12_butchery_t${t}`,
    name: `Dress T${t} Prime Cut`,
    skillId: 'butchery',
    levelReq: row.craftLevelReq,
    stationId: 'station_butcher_rack',
    minStationTier: stTier,
    toolType: 'knife',
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.hideItem, quantity: 1 }],
    outputItemId: row.cutMeatItem,
    xp: Math.round(row.xp * 1.1),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['butchery', 'refined', `t${t}`],
  });

  // 9. distilling (T1–T12 Distillate Spirits)
  regRecipe({
    id: `rec_t12_distilling_t${t}`,
    name: `Distill ${row.herbName} Spirit (T${t})`,
    skillId: 'distilling',
    levelReq: row.craftLevelReq,
    stationId: 'station_alembic_still',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [
      { itemId: row.herbItem, quantity: 2 },
      { itemId: row.cropRawItem, quantity: 1 },
    ],
    outputItemId: row.spiritItem,
    xp: Math.round(row.xp * 1.2),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['distilling', 'refined', `t${t}`],
  });

  // 10. paper_making (T1–T12 Parchments)
  regRecipe({
    id: `rec_t12_paper_making_t${t}`,
    name: `Press ${row.woodName} Parchment (T${t})`,
    skillId: 'paper_making',
    levelReq: row.craftLevelReq,
    stationId: 'station_scriptorium_press',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [
      { itemId: row.logItem, quantity: 1 },
      { itemId: row.fiberItem, quantity: 1 },
    ],
    outputItemId: row.paperItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['paper_making', 'refined', `t${t}`],
  });

  // 11. dyeing (T1–T12 Pigment Dyes)
  regRecipe({
    id: `rec_t12_dyeing_t${t}`,
    name: `Extract ${row.herbName} Dye (T${t})`,
    skillId: 'dyeing',
    levelReq: row.craftLevelReq,
    stationId: 'station_chandlery_vat',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.herbItem, quantity: 2 }],
    outputItemId: row.dyeItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['dyeing', 'refined', `t${t}`],
  });

  // 12. ropemaking (T1–T12 Braided Ropes)
  regRecipe({
    id: `rec_t12_ropemaking_t${t}`,
    name: `Braid ${row.fiberName} Rope (T${t})`,
    skillId: 'ropemaking',
    levelReq: row.craftLevelReq,
    stationId: 'station_shipwright_slipway',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [{ itemId: row.fiberItem, quantity: 2 }],
    outputItemId: row.ropeItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['ropemaking', 'refined', `t${t}`],
  });

  // 13. candle_making (T1–T12 Infused Waxes / Tapers)
  regRecipe({
    id: `rec_t12_candle_making_t${t}`,
    name: `Dip ${row.herbName} Taper (T${t})`,
    skillId: 'candle_making',
    levelReq: row.craftLevelReq,
    stationId: 'station_chandlery_vat',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [
      { itemId: row.herbItem, quantity: 1 },
      { itemId: row.fiberItem, quantity: 1 },
    ],
    outputItemId: row.waxItem,
    xp: Math.round(row.xp * 1.15),
    masteryXp: Math.round(row.masteryXp * 1.05),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['candle_making', 'refined', `t${t}`],
  });

  // 14. soap_making (T1–T12 Artisan Soaps - Layer 2 leaf from Layer 0 herb + stone/ash)
  const soapId = `item_t12_soap_t${t}`;
  regItem({
    id: soapId,
    name: `${row.herbName} Artisan Soap (T${t})`,
    desc: `Tier ${t} clarified cleansing soap steeped with ${row.herbName}.`,
    imageKey: 'item_birch_sap',
    kind: 'component',
    materialId: row.herbMat,
    baseValue: Math.round(row.valueBase * 2.4),
    tags: ['soap_making', 'artisan', `t${t}`],
  });
  regRecipe({
    id: `rec_t12_soap_making_t${t}`,
    name: `Saponify ${row.herbName} Soap (T${t})`,
    skillId: 'soap_making',
    levelReq: row.craftLevelReq,
    stationId: 'station_chandlery_vat',
    minStationTier: stTier,
    durationTicks: row.durationTicks,
    inputs: [
      { itemId: row.herbItem, quantity: 2 },
      { itemId: row.rawStoneItem, quantity: 1 },
    ],
    outputItemId: soapId,
    xp: Math.round(row.xp * 1.2),
    masteryXp: Math.round(row.masteryXp * 1.1),
    allowsHighTierCraft: row.allowsHighTierCraft,
    tierWeights: row.tierWeights,
    tags: ['soap_making', `t${t}`],
  });
}

// 3B. LAYER 2: Remaining 24 Artisan / Consumable / Gear / Device Skills (Layer 0+1 -> Layer 2 Leaf Products ONLY)
interface Layer2SkillSpec {
  skillId: ContentId;
  stationId: ContentId;
  toolType?: string;
  itemKind: ItemDef['kind'];
  imageKey: string;
  productNoun: (r: TierLadderRow) => string;
  verb: string;
  getMaterialId: (r: TierLadderRow) => ContentId;
  getInputs: (r: TierLadderRow) => { itemId: ContentId; quantity: number }[];
  getConsumeEffect?: (t: number) => ItemDef['consumeEffect'];
}

const LAYER2_SKILL_SPECS: readonly Layer2SkillSpec[] = [
  {
    skillId: 'smithing', stationId: 'station_forge', toolType: 'hammer', itemKind: 'component', imageKey: 'item_weapon_blade',
    verb: 'Forge', productNoun: (r) => `${r.metalName} Warplate Billet`,
    getMaterialId: (r) => r.metalMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 2 }, { itemId: r.plankItem, quantity: 1 }],
  },
  {
    skillId: 'cooking', stationId: 'station_hearth', toolType: 'spit', itemKind: 'consumable', imageKey: 'item_food_cooked',
    verb: 'Roast', productNoun: (r) => `${r.fishName} Banquet Platter`,
    getMaterialId: (r) => r.fishMat,
    getInputs: (r) => [{ itemId: r.fishItem, quantity: 1 }, { itemId: r.cutMeatItem, quantity: 1 }, { itemId: r.herbItem, quantity: 1 }],
    getConsumeEffect: (t) => ({ healHp: Math.round(35 * Math.pow(1.48, t - 1)), cooldownTicks: 30 }),
  },
  {
    skillId: 'fletching', stationId: 'station_fletching_lathe', toolType: 'knife', itemKind: 'component', imageKey: 'item_weapon_blade',
    verb: 'Fletch', productNoun: (r) => `${r.woodName} Broadhead Quiver`,
    getMaterialId: (r) => r.woodMat,
    getInputs: (r) => [{ itemId: r.plankItem, quantity: 2 }, { itemId: r.ingotItem, quantity: 1 }],
  },
  {
    skillId: 'leatherworking', stationId: 'station_tanning_rack', toolType: 'knife', itemKind: 'component', imageKey: 'item_armor_chest',
    verb: 'Stitch', productNoun: (r) => `${r.hideName.replace(/ Hide$| Pelt$/, '')} Bridle & Harness`,
    getMaterialId: (r) => r.hideMat,
    getInputs: (r) => [{ itemId: r.leatherItem, quantity: 2 }, { itemId: r.ropeItem, quantity: 1 }],
  },
  {
    skillId: 'tailoring', stationId: 'station_loom', toolType: 'shears', itemKind: 'component', imageKey: 'item_armor_chest',
    verb: 'Tailor', productNoun: (r) => `${r.fiberName} Tapestry Vestment`,
    getMaterialId: (r) => r.fiberMat,
    getInputs: (r) => [{ itemId: r.boltItem, quantity: 2 }, { itemId: r.dyeItem, quantity: 1 }],
  },
  {
    skillId: 'baking', stationId: 'station_bake_oven', itemKind: 'consumable', imageKey: 'item_food_cooked',
    verb: 'Bake', productNoun: (r) => `${r.herbName} Hearth Loaf`,
    getMaterialId: (r) => r.herbMat,
    getInputs: (r) => [{ itemId: r.flourItem, quantity: 2 }, { itemId: r.herbItem, quantity: 1 }],
    getConsumeEffect: (t) => ({ healHp: Math.round(30 * Math.pow(1.46, t - 1)), cooldownTicks: 25 }),
  },
  {
    skillId: 'brewing', stationId: 'station_brew_vat', itemKind: 'consumable', imageKey: 'item_birch_tonic',
    verb: 'Brew', productNoun: (r) => `${r.herbName} Reserve Tonic`,
    getMaterialId: (r) => r.herbMat,
    getInputs: (r) => [{ itemId: r.flourItem, quantity: 1 }, { itemId: r.herbItem, quantity: 2 }],
    getConsumeEffect: (t) => ({ healHp: Math.round(32 * Math.pow(1.47, t - 1)), cooldownTicks: 25 }),
  },
  {
    skillId: 'herblore', stationId: 'station_herbalist_cauldron', toolType: 'mortar', itemKind: 'consumable', imageKey: 'item_birch_tonic',
    verb: 'Steep', productNoun: (r) => `${r.herbName} Restoration Draught`,
    getMaterialId: (r) => r.herbMat,
    getInputs: (r) => [{ itemId: r.herbItem, quantity: 2 }, { itemId: r.spiritItem, quantity: 1 }],
    getConsumeEffect: (t) => ({ healHp: Math.round(42 * Math.pow(1.5, t - 1)), cooldownTicks: 25 }),
  },
  {
    skillId: 'alchemy', stationId: 'station_alembic_still', toolType: 'mortar', itemKind: 'consumable', imageKey: 'item_birch_tonic',
    verb: 'Transmute', productNoun: (r) => `${r.gemName} Sovereign Elixir`,
    getMaterialId: (r) => r.gemMat,
    getInputs: (r) => [{ itemId: r.spiritItem, quantity: 1 }, { itemId: r.cutGemItem, quantity: 1 }, { itemId: r.herbItem, quantity: 1 }],
    getConsumeEffect: (t) => ({ healHp: Math.round(52 * Math.pow(1.52, t - 1)), cooldownTicks: 30 }),
  },
  {
    skillId: 'glassblowing', stationId: 'station_glass_kiln', toolType: 'blowpipe', itemKind: 'component', imageKey: 'item_jewelry',
    verb: 'Blow', productNoun: (r) => `${r.gemName} Prism Vessel`,
    getMaterialId: (r) => r.gemMat,
    getInputs: (r) => [{ itemId: r.ashlarItem, quantity: 1 }, { itemId: r.rawGemItem, quantity: 1 }],
  },
  {
    skillId: 'pottery', stationId: 'station_glass_kiln', toolType: 'trowel', itemKind: 'component', imageKey: 'item_ore',
    verb: 'Fire', productNoun: (r) => `${r.stoneName} Glazed Amphora`,
    getMaterialId: (r) => r.stoneMat,
    getInputs: (r) => [{ itemId: r.ashlarItem, quantity: 1 }, { itemId: r.dyeItem, quantity: 1 }],
  },
  {
    skillId: 'jewelrycrafting', stationId: 'station_jeweler_bench', toolType: 'loupe', itemKind: 'component', imageKey: 'item_jewelry',
    verb: 'Set', productNoun: (r) => `${r.metalName} ${r.gemName} Filigree`,
    getMaterialId: (r) => r.gemMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 1 }, { itemId: r.cutGemItem, quantity: 1 }],
  },
  {
    skillId: 'enchanting', stationId: 'station_enchanting_altar', toolType: 'quill', itemKind: 'component', imageKey: 'item_wand',
    verb: 'Imbue', productNoun: (r) => `${r.gemName} Ley-Sigil`,
    getMaterialId: (r) => r.gemMat,
    getInputs: (r) => [{ itemId: r.cutGemItem, quantity: 1 }, { itemId: r.spiritItem, quantity: 1 }],
  },
  {
    skillId: 'runecrafting', stationId: 'station_runic_obelisk', toolType: 'chisel', itemKind: 'component', imageKey: 'item_jewelry',
    verb: 'Inscribe', productNoun: (r) => `${r.stoneName} Carved Runestone`,
    getMaterialId: (r) => r.stoneMat,
    getInputs: (r) => [{ itemId: r.ashlarItem, quantity: 1 }, { itemId: r.cutGemItem, quantity: 1 }],
  },
  {
    skillId: 'artificing', stationId: 'station_enchanting_altar', toolType: 'wrench', itemKind: 'component', imageKey: 'item_jewelry',
    verb: 'Assemble', productNoun: (r) => `${r.metalName} Resonant Core`,
    getMaterialId: (r) => r.metalMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 2 }, { itemId: r.cutGemItem, quantity: 1 }, { itemId: r.spiritItem, quantity: 1 }],
  },
  {
    skillId: 'tinkering', stationId: 'station_tinker_workbench', toolType: 'wrench', itemKind: 'component', imageKey: 'item_tool_hammer',
    verb: 'Tinker', productNoun: (r) => `${r.metalName} Clockwork Escapement`,
    getMaterialId: (r) => r.metalMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 2 }, { itemId: r.plankItem, quantity: 1 }],
  },
  {
    skillId: 'engineering', stationId: 'station_tinker_workbench', toolType: 'wrench', itemKind: 'component', imageKey: 'item_tool_hammer',
    verb: 'Construct', productNoun: (r) => `${r.metalName} Steam Engine Assembly`,
    getMaterialId: (r) => r.metalMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 2 }, { itemId: r.ashlarItem, quantity: 1 }, { itemId: r.ropeItem, quantity: 1 }],
  },
  {
    skillId: 'scribing', stationId: 'station_scriptorium_press', toolType: 'quill', itemKind: 'component', imageKey: 'item_birch_sap',
    verb: 'Scribe', productNoun: (r) => `${r.woodName} Illuminated Scroll`,
    getMaterialId: (r) => r.woodMat,
    getInputs: (r) => [{ itemId: r.paperItem, quantity: 2 }, { itemId: r.dyeItem, quantity: 1 }],
  },
  {
    skillId: 'bookbinding', stationId: 'station_scriptorium_press', toolType: 'quill', itemKind: 'component', imageKey: 'item_birch_sap',
    verb: 'Bind', productNoun: (r) => `${r.hideName.replace(/ Hide$| Pelt$/, '')} Archival Grimoire`,
    getMaterialId: (r) => r.hideMat,
    getInputs: (r) => [{ itemId: r.paperItem, quantity: 2 }, { itemId: r.leatherItem, quantity: 1 }, { itemId: r.ropeItem, quantity: 1 }],
  },
  {
    skillId: 'perfumery', stationId: 'station_chandlery_vat', itemKind: 'component', imageKey: 'item_birch_tonic',
    verb: 'Blend', productNoun: (r) => `${r.herbName} Imperial Perfume`,
    getMaterialId: (r) => r.herbMat,
    getInputs: (r) => [{ itemId: r.herbItem, quantity: 2 }, { itemId: r.spiritItem, quantity: 1 }, { itemId: r.waxItem, quantity: 1 }],
  },
  {
    skillId: 'printing', stationId: 'station_scriptorium_press', itemKind: 'component', imageKey: 'item_birch_sap',
    verb: 'Print', productNoun: (r) => `${r.woodName} Press Folio`,
    getMaterialId: (r) => r.woodMat,
    getInputs: (r) => [{ itemId: r.paperItem, quantity: 2 }, { itemId: r.dyeItem, quantity: 1 }, { itemId: r.ingotItem, quantity: 1 }],
  },
  {
    skillId: 'locksmithing', stationId: 'station_tinker_workbench', toolType: 'lockpick', itemKind: 'component', imageKey: 'item_tool_pick',
    verb: 'Craft', productNoun: (r) => `${r.metalName} Vault Tumbler`,
    getMaterialId: (r) => r.metalMat,
    getInputs: (r) => [{ itemId: r.ingotItem, quantity: 2 }, { itemId: r.cutGemItem, quantity: 1 }],
  },
  {
    skillId: 'shipbuilding', stationId: 'station_shipwright_slipway', toolType: 'saw', itemKind: 'component', imageKey: 'item_wood_log',
    verb: 'Frame', productNoun: (r) => `${r.woodName} Keel & Rigging`,
    getMaterialId: (r) => r.woodMat,
    getInputs: (r) => [{ itemId: r.plankItem, quantity: 3 }, { itemId: r.ropeItem, quantity: 2 }, { itemId: r.ingotItem, quantity: 1 }],
  },
  {
    skillId: 'wheelwrighting', stationId: 'station_carpenter_bench', toolType: 'saw', itemKind: 'component', imageKey: 'item_wood_log',
    verb: 'Join', productNoun: (r) => `${r.woodName} Ironbound Wheel`,
    getMaterialId: (r) => r.woodMat,
    getInputs: (r) => [{ itemId: r.plankItem, quantity: 2 }, { itemId: r.ingotItem, quantity: 1 }, { itemId: r.leatherItem, quantity: 1 }],
  },
];

for (const spec of LAYER2_SKILL_SPECS) {
  for (const row of T12_LADDER_TABLES) {
    const t = row.tier;
    const stTier = t >= 9 ? 3 : t >= 5 ? 2 : 1;
    const prodId = `item_t12_${spec.skillId}_t${t}`;
    const prodName = spec.productNoun(row);
    regItem({
      id: prodId,
      name: `${prodName} (T${t})`,
      desc: `Tier ${t} ${spec.skillId} craft forged from matching Tier ${t} materials.`,
      imageKey: spec.imageKey,
      kind: spec.itemKind,
      materialId: spec.getMaterialId(row),
      baseValue: Math.round(row.valueBase * 3.4),
      consumeEffect: spec.getConsumeEffect ? spec.getConsumeEffect(t) : undefined,
      tags: [spec.skillId, spec.itemKind, `t${t}`],
    });
    regRecipe({
      id: `rec_t12_${spec.skillId}_t${t}`,
      name: `${spec.verb} ${prodName} (T${t})`,
      skillId: spec.skillId,
      levelReq: Math.min(500, row.craftLevelReq + (t === 12 ? 15 : 0)),
      stationId: spec.stationId,
      minStationTier: stTier,
      toolType: spec.toolType,
      durationTicks: row.durationTicks,
      inputs: spec.getInputs(row),
      outputItemId: prodId,
      xp: Math.round(row.xp * 1.45),
      masteryXp: Math.round(row.masteryXp * 1.3),
      allowsHighTierCraft: row.allowsHighTierCraft,
      tierWeights: row.tierWeights,
      tags: [spec.skillId, `t${t}`],
    });
  }
}

// ============================================================================
// 4. FULL TOOL BELT PROGRESSION (ALL 25 TOOL TYPES UP TO T12 / LV 500)
// ============================================================================

const ALL_25_TOOL_SPECS: readonly { toolType: string; label: string; imageKey: string }[] = [
  { toolType: 'axe', label: 'Felling Axe', imageKey: 'item_tool_axe' },
  { toolType: 'pickaxe', label: 'Mining Pickaxe', imageKey: 'item_tool_pick' },
  { toolType: 'hammer', label: 'Smithing Hammer', imageKey: 'item_tool_hammer' },
  { toolType: 'spit', label: 'Roasting Spit', imageKey: 'item_tool_spit' },
  { toolType: 'chisel', label: 'Mason Chisel', imageKey: 'item_tool_pick' },
  { toolType: 'rod', label: 'Fishing Rod', imageKey: 'item_wood_log' },
  { toolType: 'hoe', label: 'Farming Hoe', imageKey: 'item_tool_pick' },
  { toolType: 'shears', label: 'Ranching Shears', imageKey: 'item_weapon_blade' },
  { toolType: 'sickle', label: 'Herb Sickle', imageKey: 'item_weapon_blade' },
  { toolType: 'knife', label: 'Field Knife', imageKey: 'item_weapon_blade' },
  { toolType: 'snare', label: 'Trapper Snare', imageKey: 'item_tool_pick' },
  { toolType: 'crowbar', label: 'Salvage Crowbar', imageKey: 'item_tool_pick' },
  { toolType: 'net', label: 'Catching Net', imageKey: 'item_wood_log' },
  { toolType: 'smoker', label: 'Apiary Smoker', imageKey: 'item_tool_spit' },
  { toolType: 'saw', label: 'Carpenter Saw', imageKey: 'item_tool_axe' },
  { toolType: 'tongs', label: 'Crucible Tongs', imageKey: 'item_tool_hammer' },
  { toolType: 'mortar', label: 'Alchemist Mortar', imageKey: 'item_jewelry' },
  { toolType: 'blowpipe', label: 'Glass Blowpipe', imageKey: 'item_wand' },
  { toolType: 'trowel', label: 'Potter Trowel', imageKey: 'item_tool_hammer' },
  { toolType: 'loupe', label: 'Jeweler Loupe', imageKey: 'item_jewelry' },
  { toolType: 'quill', label: 'Scribe Quill', imageKey: 'item_wand' },
  { toolType: 'wrench', label: 'Tinker Wrench', imageKey: 'item_tool_hammer' },
  { toolType: 'lockpick', label: 'Master Lockpicks', imageKey: 'item_tool_pick' },
  { toolType: 'scalpel', label: 'Surgeon Scalpel', imageKey: 'item_weapon_blade' },
  { toolType: 'astrolabe', label: 'Sage Astrolabe', imageKey: 'item_jewelry' },
];

const TOOL_PROGRESSION_TIERS: readonly { tier: 5 | 8 | 12; speedBonus: number; qsBonus: number; failRed: number; dur: number }[] = [
  { tier: 5, speedBonus: 18, qsBonus: 0.45, failRed: 5, dur: 420 },
  { tier: 8, speedBonus: 32, qsBonus: 0.95, failRed: 9, dur: 820 },
  { tier: 12, speedBonus: 52, qsBonus: 1.75, failRed: 15, dur: 1650 },
];

export const T12_TOOL_DROP_IDS_BY_BAND: Record<3 | 4 | 5, ContentId[]> = {
  3: [],
  4: [],
  5: [],
};

for (const ts of ALL_25_TOOL_SPECS) {
  for (const tp of TOOL_PROGRESSION_TIERS) {
    const row = T12_LADDER_TABLES[tp.tier - 1];
    const itemId = `item_t12_tool_${ts.toolType}_t${tp.tier}`;
    const toolId = `tool_t12_${ts.toolType}_t${tp.tier}`;
    const name = `${row.metalName} ${ts.label}`;
    regItem({
      id: itemId,
      name,
      desc: `Tier ${tp.tier} Tool Belt ${ts.label.toLowerCase()} (+${tp.speedBonus}% Speed, +${tp.qsBonus} QS). Activates Tool Belt Synergy with Unified Pathfinder gear.`,
      imageKey: ts.imageKey,
      kind: 'tool',
      materialId: row.metalMat,
      baseValue: Math.round(row.valueBase * 4.5),
      baseDurability: tp.dur,
      baseStats: { speedPct: tp.speedBonus },
      stackable: false,
      tags: ['tool', 'tool_belt', ts.toolType, `t${tp.tier}`],
    });
    T12_TOOLS.push({
      id: toolId,
      itemId,
      toolType: ts.toolType,
      tier: tp.tier,
      speedBonusPct: tp.speedBonus,
      qsBonus: tp.qsBonus,
      failReductionPct: tp.failRed,
      maxDurability: tp.dur,
    });
    regRecipe({
      id: `rec_t12_tool_${ts.toolType}_t${tp.tier}`,
      name: `Forge ${name}`,
      skillId: 'smithing',
      levelReq: Math.min(500, row.craftLevelReq + 5),
      stationId: 'station_forge',
      minStationTier: tp.tier >= 12 ? 3 : tp.tier >= 8 ? 2 : 1,
      durationTicks: row.durationTicks,
      inputs: [
        { itemId: row.ingotItem, quantity: 3 },
        { itemId: row.plankItem, quantity: 1 },
      ],
      outputItemId: itemId,
      xp: Math.round(row.xp * 1.6),
      masteryXp: Math.round(row.masteryXp * 1.4),
      allowsHighTierCraft: true,
      tierWeights: row.tierWeights,
      tags: ['tool', 'smithing', ts.toolType, `t${tp.tier}`],
    });
    if (tp.tier === 5) T12_TOOL_DROP_IDS_BY_BAND[3].push(itemId);
    else if (tp.tier === 8) T12_TOOL_DROP_IDS_BY_BAND[4].push(itemId);
    else T12_TOOL_DROP_IDS_BY_BAND[5].push(itemId);
  }
}

export const T12_LEVEL_BANDS = TIER_LEVELS;
