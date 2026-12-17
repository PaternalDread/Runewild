import type { ItemDef, StringTable, ToolDef } from '../../types/schema';
import { buildToolPair } from '../builders';

export const MEGA_BATCH_2_ITEM_STRINGS: StringTable = {};

function makeStackItem(spec: {
  id: string;
  name: string;
  desc: string;
  imageKey: string;
  kind: 'raw' | 'refined' | 'component' | 'consumable' | 'lore';
  materialId?: string;
  baseValue: number;
  tags: string[];
  consumeEffect?: ItemDef['consumeEffect'];
}): ItemDef {
  const slug = spec.id.replace(/^item_/, '');
  const nameKey = `item.${slug}.name`;
  const descriptionKey = `item.${slug}.desc`;
  MEGA_BATCH_2_ITEM_STRINGS[nameKey] = spec.name;
  MEGA_BATCH_2_ITEM_STRINGS[descriptionKey] = spec.desc;
  return {
    id: spec.id,
    nameKey,
    descriptionKey,
    imageKey: spec.imageKey,
    kind: spec.kind,
    materialId: spec.materialId,
    baseStats: {},
    baseDurability: 0,
    baseValue: spec.baseValue,
    stackable: true,
    consumeEffect: spec.consumeEffect,
    tags: spec.tags,
  };
}

function makeGearItem(spec: {
  id: string;
  name: string;
  desc: string;
  imageKey: string;
  materialId: string;
  equipSlot: ItemDef['equipSlot'];
  weaponClass?: ItemDef['weaponClass'];
  armorWeight?: ItemDef['armorWeight'];
  combatStyle?: ItemDef['combatStyle'];
  baseStats: Record<string, number>;
  baseDurability: number;
  baseValue: number;
  repairMaterialItemId: string;
  tags: string[];
}): ItemDef {
  const slug = spec.id.replace(/^item_/, '');
  const nameKey = `item.${slug}.name`;
  const descriptionKey = `item.${slug}.desc`;
  MEGA_BATCH_2_ITEM_STRINGS[nameKey] = spec.name;
  MEGA_BATCH_2_ITEM_STRINGS[descriptionKey] = spec.desc;
  return {
    id: spec.id,
    nameKey,
    descriptionKey,
    imageKey: spec.imageKey,
    kind: 'equipment',
    materialId: spec.materialId,
    equipSlot: spec.equipSlot,
    weaponClass: spec.weaponClass,
    armorWeight: spec.armorWeight,
    combatStyle: spec.combatStyle,
    baseStats: spec.baseStats,
    baseDurability: spec.baseDurability,
    baseValue: spec.baseValue,
    stackable: false,
    repairCost: {
      goldPerDurability: 0.4,
      materialItemId: spec.repairMaterialItemId,
      materialQty: 1,
      fieldFailChance: 0.14,
    },
    tags: spec.tags,
  };
}

// ============================================================================
// ARTISAN INTERMEDIATES, REAGENTS, RUNES, PAPER, MUNITIONS & MEDICAL SUPPLIES
// ============================================================================
const ARTISAN_AND_REAGENT_ITEMS: ItemDef[] = [
  // Distilling & Alchemy
  makeStackItem({
    id: 'item_pure_spirit',
    name: 'Distilled Pure Spirit',
    desc: 'High-proof clear spirit condensed in a copper alembic for alchemy and perfumery.',
    imageKey: 'item_alchemy_vial',
    kind: 'refined',
    baseValue: 22,
    tags: ['distilling', 'reagent', 'refined'],
  }),
  makeStackItem({
    id: 'item_arcane_solvent',
    name: 'Arcane Alkahest',
    desc: 'Luminescent alchemical catalyst capable of dissolving gem dust and binding reagents.',
    imageKey: 'item_alchemy_vial',
    kind: 'refined',
    baseValue: 54,
    tags: ['alchemy', 'reagent', 'refined'],
  }),
  makeStackItem({
    id: 'item_philosopher_draught',
    name: 'Aurelia Panacea',
    desc: 'Golden alchemical draught restoring 220 HP with a short recovery cooldown.',
    imageKey: 'item_alchemy_vial',
    kind: 'consumable',
    baseValue: 185,
    consumeEffect: { healHp: 220, cooldownTicks: 20 },
    tags: ['alchemy', 'consumable', 'potion'],
  }),

  // Glassblowing, Pottery & Masonry
  makeStackItem({
    id: 'item_glass_vial',
    name: 'Blown Glass Vial',
    desc: 'Clear annealed phial blown from quartz sand for distillates and elixirs.',
    imageKey: 'item_glassware',
    kind: 'component',
    materialId: 'mat_quartz',
    baseValue: 16,
    tags: ['glassblowing', 'component'],
  }),
  makeStackItem({
    id: 'item_crystal_lens',
    name: 'Ground Crystal Lens',
    desc: 'Precision-ground optical lens used in astrolabes, scrying mirrors, and artificing.',
    imageKey: 'item_glassware',
    kind: 'component',
    materialId: 'mat_amethyst',
    baseValue: 64,
    tags: ['glassblowing', 'component', 'optics'],
  }),
  makeStackItem({
    id: 'item_fired_clay_vessel',
    name: 'Kiln-Fired Vessel',
    desc: 'Thick earthenware urn fired for storing powders, oils, and alchemical ash.',
    imageKey: 'item_pottery',
    kind: 'component',
    materialId: 'mat_chalk',
    baseValue: 14,
    tags: ['pottery', 'component'],
  }),
  makeStackItem({
    id: 'item_glazed_amphora',
    name: 'Glazed Relic Amphora',
    desc: 'Mineral-glazed stoneware amphora prized by vintners and relic conservators.',
    imageKey: 'item_pottery',
    kind: 'component',
    materialId: 'mat_limestone',
    baseValue: 48,
    tags: ['pottery', 'component'],
  }),
  makeStackItem({
    id: 'item_dressed_stone',
    name: 'Dressed Ashlar Block',
    desc: 'Square-cut masonry block fitted for strongholds, arches, and workshop plinths.',
    imageKey: 'item_stone',
    kind: 'refined',
    materialId: 'mat_granite',
    baseValue: 32,
    tags: ['masonry', 'stone', 'refined'],
  }),
  makeStackItem({
    id: 'item_warded_keystone',
    name: 'Warded Marble Keystone',
    desc: 'Rune-grooved marble keystone anchoring ritual circles and citadel vaults.',
    imageKey: 'item_stone',
    kind: 'component',
    materialId: 'mat_marble',
    baseValue: 92,
    tags: ['masonry', 'component', 'magic_reagent'],
  }),

  // Gemcutting & Jewelrycrafting
  makeStackItem({
    id: 'item_cut_quartz',
    name: 'Faceted Quartz',
    desc: 'Brilliantly cut quartz crystal ready for enchanting and silver settings.',
    imageKey: 'item_gem',
    kind: 'refined',
    materialId: 'mat_quartz',
    baseValue: 26,
    tags: ['gemcutting', 'gem', 'refined', 'magic_reagent'],
  }),
  makeStackItem({
    id: 'item_cut_ruby',
    name: 'Faceted Sun-Ruby',
    desc: 'Precision-cut crimson ruby concentrating solar and elemental resonance.',
    imageKey: 'item_gem',
    kind: 'refined',
    materialId: 'mat_ruby',
    baseValue: 135,
    tags: ['gemcutting', 'gem', 'refined', 'magic_reagent'],
  }),
  makeStackItem({
    id: 'item_cut_emerald',
    name: 'Faceted Emerald',
    desc: 'Deep verdant emerald cut for sovereign jewelry and druidic focuses.',
    imageKey: 'item_gem',
    kind: 'refined',
    materialId: 'mat_emerald',
    baseValue: 290,
    tags: ['gemcutting', 'gem', 'refined', 'magic_reagent'],
  }),

  // Enchanting & Runecrafting
  makeStackItem({
    id: 'item_arcane_essence',
    name: 'Condensed Arcane Essence',
    desc: 'Crystallized ley-essence harvested at the enchanting altar to fuel spells and wards.',
    imageKey: 'item_rune',
    kind: 'refined',
    baseValue: 44,
    tags: ['enchanting', 'magic_reagent', 'refined'],
  }),
  makeStackItem({
    id: 'item_etched_runestone',
    name: 'Etched Ley-Runestone',
    desc: 'Granite tablet inscribed with binding runes; consumed by ritual and esoteric magic.',
    imageKey: 'item_rune',
    kind: 'component',
    materialId: 'mat_granite',
    baseValue: 48,
    tags: ['runecrafting', 'magic_reagent', 'rune'],
  }),
  makeStackItem({
    id: 'item_astral_runestone',
    name: 'Astral Obsidian Runestone',
    desc: 'Obsidian glyph-stone shimmering with celestial ink for high-tier magic.',
    imageKey: 'item_rune',
    kind: 'component',
    materialId: 'mat_obsidian',
    baseValue: 145,
    tags: ['runecrafting', 'magic_reagent', 'rune'],
  }),

  // Tinkering, Engineering, Artificing & Locksmithing
  makeStackItem({
    id: 'item_clockwork_gear',
    name: 'Brass Clockwork Gear',
    desc: 'Precision-toothed brass wheel driving locks, traps, and mechanical rigs.',
    imageKey: 'item_gear',
    kind: 'component',
    materialId: 'mat_bronze',
    baseValue: 36,
    tags: ['tinkering', 'component'],
  }),
  makeStackItem({
    id: 'item_steam_valve',
    name: 'Pressurized Steam Valve',
    desc: 'Heavy riveted iron regulator powering siege engines and workshop turbines.',
    imageKey: 'item_gear',
    kind: 'component',
    materialId: 'mat_iron',
    baseValue: 74,
    tags: ['engineering', 'component'],
  }),
  makeStackItem({
    id: 'item_aether_coil',
    name: 'Aetheric Resonator Coil',
    desc: 'Silver-wound arcane inductor bridging clockwork engineering and enchantment.',
    imageKey: 'item_gear',
    kind: 'component',
    materialId: 'mat_silver',
    baseValue: 150,
    tags: ['artificing', 'component', 'magic_reagent'],
  }),
  makeStackItem({
    id: 'item_brass_lockbox',
    name: 'Tumbler Brass Lockbox',
    desc: 'Multi-pin security mechanism crafted by locksmiths for vaults and practice picking.',
    imageKey: 'item_gear',
    kind: 'component',
    materialId: 'mat_bronze',
    baseValue: 58,
    tags: ['locksmithing', 'component'],
  }),

  // Paper Making, Scribing, Bookbinding & Printing
  makeStackItem({
    id: 'item_wood_pulp_paper',
    name: 'Pressed Rag Paper',
    desc: 'Smooth deckle-edged sheet pressed from birch pulp and linen fiber.',
    imageKey: 'item_scroll',
    kind: 'refined',
    materialId: 'mat_birch',
    baseValue: 14,
    tags: ['paper_making', 'refined'],
  }),
  makeStackItem({
    id: 'item_vellum_scroll',
    name: 'Prepared Vellum Sheet',
    desc: 'Fine scraped parchment prized by scribes, cartographers, and spellcasters.',
    imageKey: 'item_scroll',
    kind: 'refined',
    materialId: 'mat_deer_hide',
    baseValue: 36,
    tags: ['paper_making', 'scribing', 'refined'],
  }),
  makeStackItem({
    id: 'item_inked_glyph_scroll',
    name: 'Inked Spell Scroll',
    desc: 'Calligraphed rune scroll ready for divination, conjuration, or archival binding.',
    imageKey: 'item_scroll',
    kind: 'component',
    baseValue: 62,
    tags: ['scribing', 'magic_reagent', 'scroll'],
  }),
  makeStackItem({
    id: 'item_bound_grimoire',
    name: 'Leather-Bound Grimoire',
    desc: 'Stitched vellum codex bound in wolf leather for scholars and archmages.',
    imageKey: 'item_tome',
    kind: 'component',
    baseValue: 115,
    tags: ['bookbinding', 'magic_reagent', 'tome'],
  }),
  makeStackItem({
    id: 'item_printed_folio',
    name: 'Typeset Scholarly Folio',
    desc: 'Mass-imprinted treatise spreading guild discoveries across the realm.',
    imageKey: 'item_tome',
    kind: 'lore',
    baseValue: 88,
    tags: ['printing', 'research', 'lore'],
  }),

  // Candle Making, Soap Making, Perfumery & Dyeing
  makeStackItem({
    id: 'item_beeswax_taper',
    name: 'Ritual Beeswax Taper',
    desc: 'Clean-burning hive-wax candle required for ward circles and vigil rituals.',
    imageKey: 'item_candle',
    kind: 'component',
    baseValue: 24,
    tags: ['candle_making', 'magic_reagent'],
  }),
  makeStackItem({
    id: 'item_herbal_soap',
    name: 'Sage & Lye Soap Bar',
    desc: 'Cleansing herbal soap valued by surgeons, apothecaries, and civic bathhouses.',
    imageKey: 'item_candle',
    kind: 'component',
    baseValue: 22,
    tags: ['soap_making', 'support_reagent'],
  }),
  makeStackItem({
    id: 'item_lavender_perfume',
    name: 'Lavender Attar Flacon',
    desc: 'Refined floral essence sought by nobles, diplomats, and merchant houses.',
    imageKey: 'item_alchemy_vial',
    kind: 'component',
    baseValue: 68,
    tags: ['perfumery', 'luxury', 'social'],
  }),
  makeStackItem({
    id: 'item_crimson_dye',
    name: 'Alchemical Crimson Dye',
    desc: 'Fast-setting pigment brewed from berries and mordant for banners and silk.',
    imageKey: 'item_alchemy_vial',
    kind: 'refined',
    baseValue: 28,
    tags: ['dyeing', 'refined'],
  }),

  // Ropemaking, Wheelwrighting & Shipbuilding
  makeStackItem({
    id: 'item_hemp_rope',
    name: 'Braided Rigging Rope',
    desc: 'High-tension three-strand cordage used in rigging, snares, and excavation hoists.',
    imageKey: 'item_rope',
    kind: 'component',
    materialId: 'mat_linen',
    baseValue: 20,
    tags: ['ropemaking', 'component'],
  }),
  makeStackItem({
    id: 'item_reinforced_wheel',
    name: 'Iron-Shod Caravan Wheel',
    desc: 'Spoked ash wheel rimmed with forged iron for supply wagons and siege carriages.',
    imageKey: 'item_gear',
    kind: 'component',
    materialId: 'mat_ash',
    baseValue: 66,
    tags: ['wheelwrighting', 'component'],
  }),
  makeStackItem({
    id: 'item_ironwood_hull_rib',
    name: 'Laminated Ship Hull Rib',
    desc: 'Curved shipwright timber frame engineered to weather abyssal ocean gales.',
    imageKey: 'item_plank',
    kind: 'component',
    materialId: 'mat_ironwood',
    baseValue: 180,
    tags: ['shipbuilding', 'component'],
  }),

  // Combat Munitions, Rogue, Social, & Support/Medical Consumables
  makeStackItem({
    id: 'item_blackpowder_charge',
    name: 'Alchemical Blast Charge',
    desc: 'Volatile charcoal-and-saltpeter satchel used in Explosives and Siege Weapons drills.',
    imageKey: 'item_alchemy_vial',
    kind: 'component',
    baseValue: 42,
    tags: ['explosives', 'combat', 'component'],
  }),
  makeStackItem({
    id: 'item_siege_bolt',
    name: 'Heavy Ballista Bolt',
    desc: 'Iron-headed timber bolt built for siege engines and citadel defense.',
    imageKey: 'item_bow',
    kind: 'component',
    materialId: 'mat_iron',
    baseValue: 55,
    tags: ['siege_weapons', 'ammo', 'component'],
  }),
  makeStackItem({
    id: 'item_linen_bandage',
    name: 'Sterile Linen Bandage',
    desc: 'Clean herb-treated dressing restoring 55 HP quickly in the field.',
    imageKey: 'item_medical',
    kind: 'consumable',
    materialId: 'mat_linen',
    baseValue: 28,
    consumeEffect: { healHp: 55, cooldownTicks: 20 },
    tags: ['first_aid', 'medical', 'consumable'],
  }),
  makeStackItem({
    id: 'item_antidote_tincture',
    name: 'Venom Antidote Tincture',
    desc: 'Neutralizing herbal tonic restoring 90 HP and calming toxic afflictions.',
    imageKey: 'item_medical',
    kind: 'consumable',
    baseValue: 64,
    consumeEffect: { healHp: 90, cooldownTicks: 20 },
    tags: ['medicine', 'toxicology', 'consumable'],
  }),
  makeStackItem({
    id: 'item_surgical_suture',
    name: 'Silk Surgical Field Kit',
    desc: 'Sterilized silk sutures and balm restoring 175 HP after severe trauma.',
    imageKey: 'item_medical',
    kind: 'consumable',
    materialId: 'mat_silk',
    baseValue: 135,
    consumeEffect: { healHp: 175, cooldownTicks: 20 },
    tags: ['surgery', 'medical', 'consumable'],
  }),
  makeStackItem({
    id: 'item_expedition_chart',
    name: 'Surveyed Frontier Chart',
    desc: 'Detailed parchment map charting ley-lines, coves, and ancient ruins.',
    imageKey: 'item_scroll',
    kind: 'lore',
    baseValue: 52,
    tags: ['cartography', 'exploration', 'lore'],
  }),
  makeStackItem({
    id: 'item_ancient_relic',
    name: 'Excavated First-Age Relic',
    desc: 'Weathered bronze-and-quartz artifact unearthed by archaeologists.',
    imageKey: 'item_gem',
    kind: 'lore',
    baseValue: 96,
    tags: ['archaeology', 'excavation', 'lore'],
  }),
  makeStackItem({
    id: 'item_forged_writ',
    name: 'Guild Trade Writ',
    desc: 'Stamped wax-and-vellum dossier used in diplomacy, espionage, and smuggling.',
    imageKey: 'item_scroll',
    kind: 'component',
    baseValue: 46,
    tags: ['forgery', 'espionage', 'social'],
  }),
];

// ============================================================================
// CRAFTABLE ARTISAN EQUIPMENT & ARTIFACT/TRANSCENDENT SPECIAL ITEMS
// ============================================================================
const BATCH_2_EQUIPMENT_ITEMS: ItemDef[] = [
  makeGearItem({
    id: 'item_silver_signet',
    name: 'Silver Quartz Signet',
    desc: 'Filigree silver ring inset with faceted quartz for clarity and fortune.',
    imageKey: 'item_jewelry',
    materialId: 'mat_silver',
    equipSlot: 'ring_1',
    baseStats: { magicPower: 14, luck: 6, critChancePct: 3 },
    baseDurability: 240,
    baseValue: 260,
    repairMaterialItemId: 'item_silver_ingot',
    tags: ['jewelry', 'ring', 'jewelrycrafting'],
  }),
  makeGearItem({
    id: 'item_runic_amulet',
    name: 'Ruby Runic Amulet',
    desc: 'Gold-caged ruby talisman humming with protective wards.',
    imageKey: 'item_jewelry',
    materialId: 'mat_gold',
    equipSlot: 'necklace',
    baseStats: { magicPower: 22, armor: 10, maxHp: 45 },
    baseDurability: 300,
    baseValue: 480,
    repairMaterialItemId: 'item_gold_ingot',
    tags: ['jewelry', 'amulet', 'jewelrycrafting', 'enchanting'],
  }),
  makeGearItem({
    id: 'item_artificer_talisman',
    name: 'Clockwork Aether Talisman',
    desc: 'Self-winding resonator pendant amplifying spell cadence and precision.',
    imageKey: 'item_gear',
    materialId: 'mat_silver',
    equipSlot: 'belt',
    baseStats: { accuracy: 12, cooldownReductionPct: 6, magicPower: 18 },
    baseDurability: 280,
    baseValue: 420,
    repairMaterialItemId: 'item_silver_ingot',
    tags: ['talisman', 'artificing', 'tinkering'],
  }),
  // Special High-Tier Artifact / Transcendent Crafts (allowsHighTierCraft: true)
  makeGearItem({
    id: 'item_starmetal_aegis',
    name: 'Starmetal Ward-Aegis',
    desc: 'Special Artifact-capable bulwark tempered with obsidian runes and star-forged plates.',
    imageKey: 'item_shield',
    materialId: 'mat_starmetal',
    equipSlot: 'off_hand',
    weaponClass: 'shield',
    armorWeight: 'heavy',
    baseStats: { armor: 48, defense: 26, maxHp: 90, arcaneResist: 15 },
    baseDurability: 620,
    baseValue: 1250,
    repairMaterialItemId: 'item_steel_ingot',
    tags: ['offhand', 'shield', 'artifact_craft', 'runecrafting'],
  }),
  makeGearItem({
    id: 'item_aetherium_astrolabe_focus',
    name: 'Aetherium Celestial Focus',
    desc: 'Transcendent-capable artificed astrolabe channeling starlight directly into spells.',
    imageKey: 'item_wand',
    materialId: 'mat_aetherium',
    equipSlot: 'main_hand',
    weaponClass: 'wand',
    combatStyle: 'magic',
    baseStats: { magicPower: 68, critChancePct: 10, cooldownReductionPct: 10 },
    baseDurability: 840,
    baseValue: 2400,
    repairMaterialItemId: 'item_gold_ingot',
    tags: ['weapon', 'wand', 'transcendent_craft', 'artificing'],
  }),
  makeGearItem({
    id: 'item_worldgem_diadem',
    name: 'Worldgem Sovereign Diadem',
    desc: 'Transcendent-capable crownwork circlet radiating unmatched clarity and fortune.',
    imageKey: 'item_jewelry',
    materialId: 'mat_worldgem',
    equipSlot: 'head',
    armorWeight: 'cloth',
    baseStats: { magicPower: 54, luck: 18, maxHp: 110, arcaneResist: 20 },
    baseDurability: 780,
    baseValue: 3200,
    repairMaterialItemId: 'item_gold_ingot',
    tags: ['head', 'jewelry', 'transcendent_craft', 'jewelrycrafting'],
  }),
  makeGearItem({
    id: 'item_worldstone_chronicle_tome',
    name: 'Worldstone Chronicle Grimoire',
    desc: 'Transcendent-capable engraved codex bound in gilded plates and astral runestones.',
    imageKey: 'item_tome',
    materialId: 'mat_worldstone',
    equipSlot: 'belt',
    baseStats: { magicPower: 60, attack: 24, defense: 24, luck: 14 },
    baseDurability: 900,
    baseValue: 3600,
    repairMaterialItemId: 'item_gold_ingot',
    tags: ['talisman', 'tome', 'transcendent_craft', 'bookbinding'],
  }),
];

// ============================================================================
// 8 NEW BATCH-2 TOOL FAMILIES (T1 + T3 PAIRS = 16 TOOLS)
// ============================================================================
const BATCH_2_TOOL_SPECS = [
  // Blowpipe (Glassblowing / Pottery)
  {
    id: 'tool_copper_blowpipe',
    itemId: 'item_copper_blowpipe',
    name: 'Copper Glass Blowpipe',
    desc: 'Hollow copper pipe for gathering molten glass and shaping phials.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'blowpipe',
    tier: 1,
    baseValue: 30,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_iron_blowpipe',
    itemId: 'item_iron_blowpipe',
    name: 'Iron Master Blowpipe',
    desc: 'Heat-resistant iron pipe for optical crystal lenses and grand vessels.',
    imageKey: 'item_tool',
    materialId: 'mat_iron',
    toolType: 'blowpipe',
    tier: 3,
    baseValue: 130,
    repairMaterialItemId: 'item_iron_ingot',
  },
  // Trowel (Masonry / Archaeology / Excavation)
  {
    id: 'tool_copper_trowel',
    itemId: 'item_copper_trowel',
    name: 'Copper Mason Trowel',
    desc: 'Pointed trowel for dressing mortar beds and gentle relic excavation.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'trowel',
    tier: 1,
    baseValue: 28,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_iron_trowel',
    itemId: 'item_iron_trowel',
    name: 'Iron Citadel Trowel',
    desc: 'Tempered masonry and archaeological excavation trowel.',
    imageKey: 'item_tool',
    materialId: 'mat_iron',
    toolType: 'trowel',
    tier: 3,
    baseValue: 125,
    repairMaterialItemId: 'item_iron_ingot',
  },
  // Loupe (Gemcutting / Jewelrycrafting / Appraisal)
  {
    id: 'tool_copper_loupe',
    itemId: 'item_copper_loupe',
    name: 'Copper Jeweler Loupe',
    desc: 'Magnifying glass eyepiece for inspecting facets and appraising wares.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'loupe',
    tier: 1,
    baseValue: 34,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_silver_loupe',
    itemId: 'item_silver_loupe',
    name: 'Silver Lapidary Loupe',
    desc: 'Double-lens silver eyepiece for sovereign gemcutting and artifact appraisal.',
    imageKey: 'item_tool',
    materialId: 'mat_silver',
    toolType: 'loupe',
    tier: 3,
    baseValue: 155,
    repairMaterialItemId: 'item_silver_ingot',
  },
  // Quill (Scribing / Bookbinding / Cartography / Forgery)
  {
    id: 'tool_copper_quill',
    itemId: 'item_copper_quill',
    name: 'Copper-Nib Scribe Quill',
    desc: 'Split-nib drafting pen for crisp runes, charts, and ledgers.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'quill',
    tier: 1,
    baseValue: 26,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_silver_quill',
    itemId: 'item_silver_quill',
    name: 'Silver Enchanted Quill',
    desc: 'Arcane-channeled silver nib accelerating scribing and grimoire illumination.',
    imageKey: 'item_tool',
    materialId: 'mat_silver',
    toolType: 'quill',
    tier: 3,
    baseValue: 145,
    repairMaterialItemId: 'item_silver_ingot',
  },
  // Wrench (Tinkering / Engineering / Artificing / Wheelwrighting)
  {
    id: 'tool_copper_wrench',
    itemId: 'item_copper_wrench',
    name: 'Brass Caliper Wrench',
    desc: 'Adjustable workshop spanner for clockwork gears and steam fittings.',
    imageKey: 'item_tool',
    materialId: 'mat_bronze',
    toolType: 'wrench',
    tier: 1,
    baseValue: 32,
    repairMaterialItemId: 'item_brass_ingot',
  },
  {
    id: 'tool_iron_wrench',
    itemId: 'item_iron_wrench',
    name: 'Iron Engineer Spanner',
    desc: 'Heavy geared spanner built for artificing coils and siege frames.',
    imageKey: 'item_tool',
    materialId: 'mat_iron',
    toolType: 'wrench',
    tier: 3,
    baseValue: 135,
    repairMaterialItemId: 'item_iron_ingot',
  },
  // Lockpick (Lockpicking / Disarm Traps / Locksmithing / Escapology)
  {
    id: 'tool_copper_lockpick',
    itemId: 'item_copper_lockpick',
    name: 'Copper Tension Picks',
    desc: 'Slim starter rakes and tension wrenches for tumbler locks and traps.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'lockpick',
    tier: 1,
    baseValue: 30,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_iron_lockpick',
    itemId: 'item_iron_lockpick',
    name: 'Tempered Master Picks',
    desc: 'Spring-steel precision picks built for citadel vaults and lethal snares.',
    imageKey: 'item_tool',
    materialId: 'mat_iron',
    toolType: 'lockpick',
    tier: 3,
    baseValue: 138,
    repairMaterialItemId: 'item_iron_ingot',
  },
  // Scalpel (First Aid / Medicine / Surgery / Anatomy / Veterinary)
  {
    id: 'tool_copper_scalpel',
    itemId: 'item_copper_scalpel',
    name: 'Copper Field Scalpel',
    desc: 'Cleanly honed medical blade for field dressings and anatomical study.',
    imageKey: 'item_tool',
    materialId: 'mat_copper',
    toolType: 'scalpel',
    tier: 1,
    baseValue: 32,
    repairMaterialItemId: 'item_copper_ingot',
  },
  {
    id: 'tool_silver_scalpel',
    itemId: 'item_silver_scalpel',
    name: 'Silver Surgeon Kit',
    desc: 'Antiseptic silver-edged surgical set for complex trauma and alchemy.',
    imageKey: 'item_tool',
    materialId: 'mat_silver',
    toolType: 'scalpel',
    tier: 3,
    baseValue: 150,
    repairMaterialItemId: 'item_silver_ingot',
  },
  // Astrolabe (Astronomy / Astromancy / Navigation / Sailing / Chronomancy)
  {
    id: 'tool_brass_astrolabe',
    itemId: 'item_brass_astrolabe',
    name: 'Brass Pocket Astrolabe',
    desc: 'Engraved celestial dial used for navigation, sailing, and star-charting.',
    imageKey: 'item_tool',
    materialId: 'mat_bronze',
    toolType: 'astrolabe',
    tier: 1,
    baseValue: 40,
    repairMaterialItemId: 'item_brass_ingot',
  },
  {
    id: 'tool_silver_astrolabe',
    itemId: 'item_silver_astrolabe',
    name: 'Silver Orrery Astrolabe',
    desc: 'Precision multi-ring astrolabe aligning celestial currents and ley tides.',
    imageKey: 'item_tool',
    materialId: 'mat_silver',
    toolType: 'astrolabe',
    tier: 3,
    baseValue: 165,
    repairMaterialItemId: 'item_silver_ingot',
  },
];

const BUILT_BATCH_2_TOOLS = BATCH_2_TOOL_SPECS.map((spec) =>
  buildToolPair(spec, MEGA_BATCH_2_ITEM_STRINGS)
);

export const MEGA_BATCH_2_ITEMS: ItemDef[] = [
  ...ARTISAN_AND_REAGENT_ITEMS,
  ...BATCH_2_EQUIPMENT_ITEMS,
  ...BUILT_BATCH_2_TOOLS.map((t) => t.item),
];

export const MEGA_BATCH_2_TOOLS: ToolDef[] = BUILT_BATCH_2_TOOLS.map((t) => t.tool);
