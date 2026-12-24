import type { AssetEntry, AssetManifest } from '../types/schema';
import { PART4A_ABILITY_IDS } from '../content/combat/part4aAbilities';
import { V141_EXPANSION_ABILITIES } from '../content/combat/v141ClassExpansion';

/**
 * Req #1 — Unique bespoke SVG icons for all 134 non-gathering skills,
 * all 20 classes, plus Part 4A factions, NPCs, enemies, Class Change Rune,
 * and 80 expanded abilities.
 *
 * All 16 Gathering skill icons are intentionally omitted here so their
 * existing shipped icons in ASSET_MANIFEST remain 100% untouched.
 */

type IconTuple = [
  key: string,
  label: string,
  fallbackIcon: string,
  glyph: string,
  accentHex: string,
  bg: [string, string],
];

const UNIQUE_NON_GATHERING_SKILLS: IconTuple[] = [
  // Core Artisan / Processing (14 existing + 24 Mega-Batch 2 = 38)
  ['skill_smithing', 'Smithing', 'hammer', 'M4 11h16l-2 4H6l-2-4zM8 15v5M16 15v5M7 7l5-3 5 3', '#FB923C', ['#261914', '#42261A']],
  ['skill_cooking', 'Cooking', 'flame', 'M5 12h14a6 6 0 01-12 0zM9 7c0-2 1.5-3 3-3s3 1 3 3M4 20h16', '#FBBF24', ['#261E13', '#403119']],
  ['skill_smelting', 'Smelting', 'flame', 'M6 19h12l-2-9H8l-2 9zM12 4c2 2 3 4 2 6h-4c-1-2 0-4 2-6z', '#F97316', ['#2A1811', '#472517']],
  ['skill_carpentry', 'Carpentry', 'trees', 'M4 17l15-9M5 20h14M7 15v5M17 10v10', '#D97706', ['#251A12', '#3E2B1A']],
  ['skill_fletching', 'Fletching', 'feather', 'M19 5L5 19M19 5l-7 1M19 5l-1 7M6 14l4 4', '#34D399', ['#11251D', '#1C3D30']],
  ['skill_tanning', 'Tanning', 'shield', 'M5 5h14l-2 7 2 7H5l2-7-2-7zM9 12h6', '#C2410C', ['#251912', '#3F281A']],
  ['skill_leatherworking', 'Leatherworking', 'shirt', 'M6 4l6 3 6-3 2 5-3 2v9H7v-9l-3-2 2-5zm4 7h4', '#EA580C', ['#271712', '#422519']],
  ['skill_weaving', 'Weaving', 'grid', 'M4 7h16M4 12h16M4 17h16M8 4v16M16 4v16', '#818CF8', ['#17192D', '#26294A']],
  ['skill_tailoring', 'Tailoring', 'scissors', 'M6 6a2.2 2.2 0 100 4.4A2.2 2.2 0 006 6zm0 7.6a2.2 2.2 0 100 4.4 2.2 2.2 0 000-4.4zM9 9l11 8M9 15l11-8', '#C084FC', ['#22162C', '#38224A']],
  ['skill_milling', 'Milling', 'disc', 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 6a3 3 0 100 6 3 3 0 000-6zM12 3v6', '#FDE047', ['#252212', '#3D381B']],
  ['skill_butchery', 'Butchery', 'utensils', 'M6 4v16M6 9h8l4-5v16l-4-4H6', '#F87171', ['#291516', '#441F21']],
  ['skill_baking', 'Baking', 'flame', 'M3 15a9 6 0 0118 0v4H3v-4zM8 11c0-2 1-3 2-3M14 11c0-2 1-3 2-3', '#F59E0B', ['#271D12', '#42301A']],
  ['skill_brewing', 'Brewing', 'flask', 'M7 4h10v3l-2 3v8a2 2 0 01-2 2h-2a2 2 0 01-2-2v-8L7 7V4zM7 12h10', '#EAB308', ['#261E11', '#403219']],
  ['skill_herblore', 'Herblore', 'flask', 'M9 3h6M10 3v6l-4 8a2 2 0 002 3h8a2 2 0 002-3l-4-8V3M8 15c2-1 6-1 8 0', '#10B981', ['#0F261D', '#183F30']],
  ['skill_distilling', 'Distilling', 'flask', 'M7 4h5v5l-4 8h8l-4-8V4M12 6h5l2 4v8', '#38BDF8', ['#0F212E', '#17354A']],
  ['skill_alchemy', 'Alchemy', 'flask', 'M8 3h8M10 3v4l-5 10a2 2 0 001.8 3h10.4a2 2 0 001.8-3L14 7V3M12 13l2 2-2 2-2-2 2-2z', '#2DD4BF', ['#0F2423', '#173C3A']],
  ['skill_glassblowing', 'Glassblowing', 'sparkles', 'M4 6l8 5m0 0a4.5 4.5 0 116 6 4.5 4.5 0 01-6-6z', '#67E8F9', ['#10242B', '#183A47']],
  ['skill_pottery', 'Pottery', 'box', 'M8 4h8l-1 4 3 5-2 7H8l-2-7 3-5-1-4z', '#FB7185', ['#281619', '#422026']],
  ['skill_masonry', 'Masonry', 'mountain', 'M3 19h18M4 14h7v5H4zm9 0h7v5h-7zM7 9h10v5H7z', '#94A3B8', ['#191E26', '#2B3340']],
  ['skill_gemcutting', 'Gemcutting', 'gem', 'M12 2l7 7-7 13L5 9l7-7zm0 0v20M5 9h14', '#F472B6', ['#291422', '#441E38']],
  ['skill_jewelrycrafting', 'Jewelrycrafting', 'gem', 'M12 7a6 6 0 100 12 6 6 0 000-12zm0-4l3 3-3 2-3-2 3-3z', '#FBBF24', ['#261F12', '#40331A']],
  ['skill_enchanting', 'Enchanting', 'sparkles', 'M12 2l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5zm6 13l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z', '#A855F7', ['#1E142D', '#321E4D']],
  ['skill_runecrafting', 'Runecrafting', 'sparkles', 'M12 3l6 4v10l-6 4-6-4V7l6-4zm0 3v12M8 9l8 6', '#818CF8', ['#16182F', '#242850']],
  ['skill_artificing', 'Artificing', 'wrench', 'M12 4a8 8 0 100 16 8 8 0 000-16zm-4 8h8M12 8v8', '#38BDF8', ['#10202D', '#18344A']],
  ['skill_tinkering', 'Tinkering', 'wrench', 'M12 7a5 5 0 100 10 5 5 0 000-10zm0-4v3m0 12v3M3 12h3m12 0h3', '#F59E0B', ['#251C12', '#3E2E1B']],
  ['skill_engineering', 'Engineering', 'wrench', 'M4 18h16M6 18V9l6-5 6 5v9M10 13h4v5h-4z', '#FB923C', ['#261913', '#40261A']],
  ['skill_scribing', 'Scribing', 'book', 'M19 4l-6 12-4 2 2-4L17 2l2 2zM4 20h10', '#FCD34D', ['#252012', '#3E351B']],
  ['skill_bookbinding', 'Bookbinding', 'book', 'M5 4h11a3 3 0 013 3v13H7a2 2 0 01-2-2V4zm3 0v16M11 8h5', '#C084FC', ['#20152B', '#342048']],
  ['skill_candle_making', 'Candle Making', 'flame', 'M12 2c1.8 2 2.8 3.6 2.8 5.2a2.8 2.8 0 11-5.6 0c0-1.6 1-3.2 2.8-5.2zM8 11h8v9H8z', '#FEF08A', ['#262313', '#3F3A1C']],
  ['skill_soap_making', 'Soap Making', 'sparkles', 'M5 10h14a3 3 0 013 3v4a3 3 0 01-3 3H5a3 3 0 01-3-3v-4a3 3 0 013-3zm4-5a2 2 0 110 4 2 2 0 010-4zm7-1a1.5 1.5 0 110 3 1.5 1.5 0 010-3z', '#6EE7B7', ['#10251F', '#183D33']],
  ['skill_perfumery', 'Perfumery', 'flask', 'M9 3h6v3H9zm-2 6h10l2 9a2 2 0 01-2 2H7a2 2 0 01-2-2l2-9zm5 3v4', '#F472B6', ['#281421', '#421E36']],
  ['skill_paper_making', 'Paper Making', 'book', 'M6 3h9l4 4v14H6V3zm8 0v5h5', '#E2E8F0', ['#1A1F28', '#2A3242']],
  ['skill_printing', 'Printing', 'book', 'M6 9V4h12v5M5 9h14a2 2 0 012 2v5h-3v4H6v-4H3v-5a2 2 0 012-2z', '#60A5FA', ['#141F30', '#1E314D']],
  ['skill_dyeing', 'Dyeing', 'droplet', 'M12 3c4 5 6 8 6 11a6 6 0 11-12 0c0-3 2-6 6-11zm-2 11a2 2 0 004 0', '#EC4899', ['#291321', '#451C36']],
  ['skill_locksmithing', 'Locksmithing', 'wrench', 'M8 10V7a4 4 0 118 0v3M6 10h12v10H6V10zm6 4v3', '#D4A853', ['#211C12', '#382E1C']],
  ['skill_shipbuilding', 'Shipbuilding', 'anchor', 'M3 16l3 4h12l3-4H3zm9-13v13M12 5l6 7h-6', '#0EA5E9', ['#0E202E', '#15344C']],
  ['skill_ropemaking', 'Ropemaking', 'anchor', 'M5 12a4 4 0 018 0 4 4 0 008 0M5 16a4 4 0 018 0 4 4 0 008 0', '#B45309', ['#241A12', '#3C2A1A']],
  ['skill_wheelwrighting', 'Wheelwrighting', 'disc', 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 0v18M3 12h18M6 6l12 12M18 6L6 18', '#D97706', ['#251B12', '#3E2C1B']],

  // 18 Magic / Esoteric
  ['skill_arcana', 'Arcana', 'sparkles', 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7z', '#A855F7', ['#1E142C', '#331E4B']],
  ['skill_divination', 'Divination', 'eye', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10-3a3 3 0 100 6 3 3 0 000-6z', '#38BDF8', ['#0F212E', '#18364C']],
  ['skill_necromancy', 'Necromancy', 'skull', 'M7 11a5 5 0 0110 0v4l-2 2v3H9v-3l-2-2v-4zm3 0h.01M14 11h.01', '#6366F1', ['#15162E', '#22244D']],
  ['skill_summoning', 'Summoning', 'sparkles', 'M12 3l8 15H4L12 3zm0 5l-4 7h8l-4-7z', '#C084FC', ['#21152D', '#37204C']],
  ['skill_conjuration', 'Conjuration', 'sparkles', 'M6 6h12v12H6zM12 2l10 10-10 10L2 12 12 2z', '#8B5CF6', ['#1C152E', '#2E214D']],
  ['skill_elementalism', 'Elementalism', 'flame', 'M12 3c3 4 5 6 5 10a5 5 0 11-10 0c0-4 2-6 5-10zM4 19h16', '#F97316', ['#291812', '#452419']],
  ['skill_blood_magic', 'Blood Magic', 'droplet', 'M12 3c3.5 5 6 8 6 11a6 6 0 11-12 0c0-3 2.5-6 6-11zM12 10v6M9 13h6', '#DC2626', ['#2A1315', '#471B1E']],
  ['skill_rune_mastery', 'Rune Mastery', 'sparkles', 'M7 4v16M7 4l10 6-10 5M12 12l6 8', '#60A5FA', ['#141E30', '#1E304D']],
  ['skill_wardcraft', 'Wardcraft', 'shield', 'M12 3l8 3v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-3zm0 4v10M8 12h8', '#22D3EE', ['#0F242B', '#173B47']],
  ['skill_ritualism', 'Ritualism', 'sparkles', 'M12 4a8 8 0 100 16 8 8 0 000-16zm0 1l5 13-11-8h12l-11 8 5-13z', '#E879F9', ['#26142B', '#401E4A']],
  ['skill_astromancy', 'Astromancy', 'sparkles', 'M15 4a7 7 0 105 12 6 6 0 11-5-12zM6 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z', '#818CF8', ['#16182F', '#242850']],
  ['skill_spirit_calling', 'Spirit Calling', 'sparkles', 'M12 4a5 5 0 015 5v9l-2.5-2-2.5 2-2.5-2L7 18V9a5 5 0 015-5z', '#5EEAD4', ['#0F2423', '#173C3A']],
  ['skill_druidism', 'Druidism', 'leaf', 'M12 21V9m0 0C7 9 4 6 4 3c4 0 8 2 8 6zm0 0c5 0 8-3 8-6-4 0-8 2-8 6z', '#22C55E', ['#102519', '#193E29']],
  ['skill_shamanism', 'Shamanism', 'zap', 'M13 2L4 13h7l-1 9 10-12h-7l0-8z', '#06B6D4', ['#0F232B', '#163A47']],
  ['skill_demonology', 'Demonology', 'flame', 'M6 4c0 4 2 6 6 6s6-2 6-6M7 11l5 10 5-10', '#EF4444', ['#2B1417', '#471C21']],
  ['skill_chronomancy', 'Chronomancy', 'clock', 'M7 3h10M7 21h10M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4', '#FBBF24', ['#251F12', '#3F341A']],
  ['skill_scrying', 'Scrying', 'eye', 'M12 5a6 6 0 100 12 6 6 0 000-12zm-5 15h10M9 17l-1 3M15 17l1 3', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_hexcraft', 'Hexcraft', 'sparkles', 'M12 2l8.5 5v10L12 22l-8.5-5V7L12 2zm0 5l4 5-4 5-4-5 4-5z', '#D946EF', ['#26132B', '#401C4A']],

  // 24 Combat Skills (4 existing + 20 Mega-Batch 2 — zero shared JPG paths!)
  ['skill_attack', 'Attack', 'sword', 'M15 18L4 7V3h4l11 11M13 20l7-7M17 17l4 4', '#EF4444', ['#281417', '#421C21']],
  ['skill_strength', 'Strength', 'flame', 'M5 17c0-5 3-9 7-11 4 2 7 6 7 11M8 17h8M12 10v7', '#F97316', ['#2A1712', '#452418']],
  ['skill_defense', 'Defense', 'shield', 'M12 2l8 3.5V12c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5.5L12 2zm0 4v12', '#60A5FA', ['#141F30', '#1E314D']],
  ['skill_constitution', 'Constitution', 'heart', 'M12 20s-7.5-4.5-7.5-10A4.2 4.2 0 0112 6.8 4.2 4.2 0 0119.5 10c0 5.5-7.5 10-7.5 10z', '#F43F5E', ['#29131A', '#441B26']],
  ['skill_melee', 'Melee', 'sword', 'M5 19L19 5M19 19L5 5M8 19l-3-3M16 19l3-3', '#DC2626', ['#291416', '#441C1F']],
  ['skill_ranged', 'Ranged', 'target', 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4a5 5 0 100 10 5 5 0 000-10zm0 3a2 2 0 100 4 2 2 0 000-4z', '#4ADE80', ['#12251A', '#1B3D2A']],
  ['skill_magic_combat', 'Magic', 'sparkles', 'M5 19L15 9M14 5l1.5 3 3 1.5-3 1.5L14 14l-1.5-3L9.5 9.5l3-1.5L14 5z', '#A78BFA', ['#1D162D', '#2F224A']],
  ['skill_archery', 'Archery', 'feather', 'M6 4c8 4 8 12 0 16M6 4v16M9 12h11m-3-3l3 3-3 3', '#34D399', ['#11251D', '#1B3D30']],
  ['skill_crossbow', 'Crossbow', 'target', 'M4 10h16M12 4v16M6 10l6-4 6 4', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_throwing', 'Throwing', 'sword', 'M4 12l8-6-2 6 2 6-8-6zm10 0h6', '#FB923C', ['#271812', '#42261A']],
  ['skill_dual_wield', 'Dual Wield', 'sword', 'M6 4l10 10M18 4L8 14M6 17l3-3M18 17l-3-3', '#F43F5E', ['#29131A', '#441B26']],
  ['skill_shield', 'Shield', 'shield', 'M5 5h14v7c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V5zm3 4h8', '#3B82F6', ['#141E30', '#1D2F4D']],
  ['skill_two_handed', 'Two-Handed', 'sword', 'M12 2v16M8 14h8M10 18v3h4v-3', '#B91C1C', ['#281315', '#421B1E']],
  ['skill_unarmed', 'Unarmed', 'hand', 'M7 11V7a1.5 1.5 0 013 0v4m0-4a1.5 1.5 0 013 0v4m0-3a1.5 1.5 0 013 0v7a4 4 0 01-4 4H9a3 3 0 01-3-3v-5z', '#2DD4BF', ['#0F2423', '#173C3A']],
  ['skill_polearms', 'Polearms', 'sword', 'M4 20L17 7M14 4l6 0 0 6-6-6z', '#F59E0B', ['#261D12', '#40301A']],
  ['skill_blades', 'Blades', 'sword', 'M19 3L7 15l-3 5 5-3L21 5l-2-2z', '#EF4444', ['#291417', '#441D21']],
  ['skill_blunt', 'Blunt', 'hammer', 'M6 5h12v6H6zM12 11v10M9 21h6', '#94A3B8', ['#1A1F26', '#2B3340']],
  ['skill_axes', 'Axes', 'axe', 'M11 4c4 0 7 2 7 6s-3 6-7 6V4zM11 16v5M8 4v17', '#EA580C', ['#281812', '#422519']],
  ['skill_combat_tactics', 'Combat Tactics', 'shield', 'M4 5h16v14H4zM8 9l4 4 4-4M8 15h8', '#FBBF24', ['#251E12', '#3E321A']],
  ['skill_war_lore', 'War Lore', 'book', 'M6 3v18M6 4h11l-2 4 2 4H6', '#D4A853', ['#221C12', '#392F1C']],
  ['skill_wrestling', 'Wrestling', 'hand', 'M5 12a4 4 0 017-2.6A4 4 0 0119 12c0 4-4 7-7 8-3-1-7-4-7-8z', '#FB7185', ['#281519', '#421F26']],
  ['skill_siege_weapons', 'Siege Weapons', 'hammer', 'M4 18h16M7 18a2 2 0 100 4 2 2 0 000-4zm10 0a2 2 0 100 4 2 2 0 000-4zM6 15l10-9 3 3', '#F97316', ['#2A1812', '#472518']],
  ['skill_explosives', 'Explosives', 'flame', 'M10 14a5 5 0 100-10 5 5 0 000 10zm4-8l3-3m1 0l2 1m-1-3v2', '#EF4444', ['#2B1416', '#471B1E']],
  ['skill_dueling', 'Dueling', 'sword', 'M4 19L18 5M7 12l5 5M14 5h4v4', '#F472B6', ['#281420', '#421E34']],

  // 19 Rogue / Utility
  ['skill_stealth', 'Stealth', 'eye', 'M3 12c2.5-4.5 5.5-6.5 9-6.5s6.5 2 9 6.5M5 17l14-10', '#94A3B8', ['#181C24', '#272E3B']],
  ['skill_lockpicking', 'Lockpicking', 'wrench', 'M6 19l9-9 2 2 3-3M7 12a4 4 0 116-3', '#F59E0B', ['#251C12', '#3E2E1A']],
  ['skill_pickpocketing', 'Pickpocketing', 'hand', 'M7 8h10l2 11H5L7 8zm3-4h4v4h-4V4z', '#EAB308', ['#252011', '#3E351A']],
  ['skill_disarm_traps', 'Disarm Traps', 'wrench', 'M4 16l4-8 4 5 4-5 4 8H4zM12 4v5', '#FB923C', ['#271812', '#42261A']],
  ['skill_tracking', 'Tracking', 'footprints', 'M8 14c0-3 2-5 3-5s2 2 2 5-1 5-2.5 5S8 17 8 14zm6-6c0-2 1.5-4 2.5-4s2 1.5 2 4-1 4-2 4-2.5-1.5-2.5-4z', '#84CC16', ['#172413', '#263D1D']],
  ['skill_survival', 'Survival', 'flame', 'M4 19l8-14 8 14H4zm8-6v6', '#22C55E', ['#102518', '#193D27']],
  ['skill_camouflage', 'Camouflage', 'leaf', 'M4 18c3-7 8-12 16-14-2 8-7 13-16 14zm6-5l4-4', '#10B981', ['#0F251D', '#183D30']],
  ['skill_smuggling', 'Smuggling', 'box', 'M4 8l8-4 8 4v8l-8 4-8-4V8zm0 0l8 4 8-4M12 12v8', '#A78BFA', ['#1C162B', '#2E2247']],
  ['skill_negotiation', 'Negotiation', 'users', 'M4 12h6l2 2 2-2h6M7 8l5 4 5-4', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_persuasion', 'Persuasion', 'sparkles', 'M4 6h16v10H9l-5 4V6zm4 4h8', '#F472B6', ['#281421', '#421E36']],
  ['skill_intimidation', 'Intimidation', 'flame', 'M6 7l4 3-4 3M18 7l-4 3 4 3M7 17h10', '#EF4444', ['#2A1417', '#451C21']],
  ['skill_bartering', 'Bartering', 'coins', 'M7 8h11l-3-3M17 16H6l3 3', '#FBBF24', ['#261E12', '#40321A']],
  ['skill_appraisal', 'Appraisal', 'search', 'M10 4a6 6 0 100 12 6 6 0 000-12zm4.5 10.5L20 20M8 10h4', '#22D3EE', ['#0F232B', '#173A47']],
  ['skill_merchanting', 'Merchanting', 'coins', 'M12 3v18M8 7h7a2.5 2.5 0 010 5H9a2.5 2.5 0 000 5h7', '#FACC15', ['#262111', '#403618']],
  ['skill_forgery', 'Forgery', 'book', 'M5 19l4-1 10-10-3-3L6 15l-1 4zm10-12l3 3', '#C084FC', ['#20152B', '#35204A']],
  ['skill_sleight_of_hand', 'Sleight of Hand', 'sparkles', 'M5 6h9v12H5zM10 4h9v12', '#F43F5E', ['#29131A', '#441B26']],
  ['skill_disguise', 'Disguise', 'eye', 'M4 8c2-2 5-3 8-3s6 1 8 3v4c0 4-3.5 7-8 7s-8-3-8-7V8zm4 3h2m4 0h2', '#A855F7', ['#1E142B', '#321E4A']],
  ['skill_escapology', 'Escapology', 'wrench', 'M9 12a3 3 0 11-6 0 3 3 0 016 0zm12 0a3 3 0 11-6 0 3 3 0 016 0zM10 9l4 6', '#2DD4BF', ['#0F2423', '#173C3A']],
  ['skill_espionage', 'Espionage', 'eye', 'M3 10l9-5 9 5-9 5-9-5zm3 4v4l6 3 6-3v-4', '#6366F1', ['#15162E', '#22244D']],

  // 25 Social / Civic / Knowledge
  ['skill_leadership', 'Leadership', 'crown', 'M3 18l2-10 7 5 7-5 2 10H3zm9-14v4', '#FACC15', ['#262111', '#403618']],
  ['skill_diplomacy', 'Diplomacy', 'book', 'M4 7h16v10H4zM4 7l8 6 8-6', '#60A5FA', ['#141F30', '#1E314D']],
  ['skill_lore', 'Lore', 'book', 'M4 5c3 0 6 1 8 3 2-2 5-3 8-3v13c-3 0-6 1-8 3-2-2-5-3-8-3V5z', '#D4A853', ['#221C12', '#392F1C']],
  ['skill_history', 'History', 'book', 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h4', '#B45309', ['#241A12', '#3C2A1A']],
  ['skill_religion', 'Religion', 'sparkles', 'M12 3v18M6 9h12M8 20h8', '#FDE047', ['#262212', '#40381B']],
  ['skill_linguistics', 'Linguistics', 'book', 'M4 6h9M8.5 6v10M5 16c2-2 4-5 5-8M14 18l3-10 3 10M15 15h4', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_teaching', 'Teaching', 'book', 'M3 9l9-4 9 4-9 4-9-4zm3 3v5c0 2 3 3 6 3s6-1 6-3v-5', '#34D399', ['#11251D', '#1B3D30']],
  ['skill_animal_handling', 'Animal Handling', 'paw', 'M8 14a4 4 0 018 0c0 2-1.5 3.5-4 3.5S8 16 8 14zM6 9a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm4-3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm4 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm4 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3z', '#A3E635', ['#182413', '#283D1D']],
  ['skill_riding', 'Riding', 'paw', 'M5 17l3-7 5-3 4 2 2-3v7l-3 4H5z', '#D97706', ['#251B12', '#3E2C1A']],
  ['skill_sailing', 'Sailing', 'anchor', 'M4 17h16l-2 3H6l-2-3zM11 4v13M11 5l7 9h-7', '#0EA5E9', ['#0F202E', '#16344C']],
  ['skill_navigation', 'Navigation', 'compass', 'M12 3a9 9 0 100 18 9 9 0 000-18zm3 6l-2 5-5 2 2-5 5-2z', '#22D3EE', ['#0F232B', '#173A47']],
  ['skill_exploration', 'Exploration', 'compass', 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6zm6-2v14m6-12v14', '#4ADE80', ['#12251B', '#1C3D2C']],
  ['skill_archaeology', 'Archaeology', 'mountain', 'M4 20h16M6 20V8M12 20V8M18 20V8M4 8l8-4 8 4H4z', '#F59E0B', ['#251C12', '#3E2E1A']],
  ['skill_excavation', 'Excavation', 'pickaxe', 'M14 4l6 6-3 3-6-6 3-3zM12 12l-7 7M4 20h5', '#FB923C', ['#271812', '#42261A']],
  ['skill_research', 'Research', 'search', 'M9 3v6l-4 9a2 2 0 002 2h10a2 2 0 002-2l-4-9V3M8 3h8', '#818CF8', ['#16182F', '#242850']],
  ['skill_scholarship', 'Scholarship', 'book', 'M5 4h14v16H5zM9 4v16M13 9h3M13 13h3', '#A78BFA', ['#1D162B', '#2F2247']],
  ['skill_inventing', 'Inventing', 'sparkles', 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.8L9 16h6l.5-2.2A6 6 0 0012 3z', '#FACC15', ['#262111', '#403618']],
  ['skill_cartography', 'Cartography', 'compass', 'M4 5h16v14H4zM8 15l3-4 3 2 3-5', '#34D399', ['#11251D', '#1B3D30']],
  ['skill_philosophy', 'Philosophy', 'book', 'M12 4v16M5 9h14M5 9l-2 5h4l-2-5zm14 0l-2 5h4l-2-5z', '#C084FC', ['#20152B', '#35204A']],
  ['skill_mathematics', 'Mathematics', 'grid', 'M6 5h12M6 19h12M6 5l6 7-6 7', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_physics', 'Physics', 'sparkles', 'M12 12m-2 0a2 2 0 104 0 2 2 0 10-4 0M4 12a8 4 0 1016 0 8 4 0 10-16 0M12 4a4 8 0 100 16 4 8 0 100-16', '#22D3EE', ['#0F232B', '#173A47']],
  ['skill_biology', 'Biology', 'leaf', 'M7 4c6 4 6 12 0 16M17 4c-6 4-6 12 0 16M8 8h8M8 16h8', '#22C55E', ['#102519', '#193E29']],
  ['skill_cryptography', 'Cryptography', 'wrench', 'M8 11V7a4 4 0 118 0v4M5 11h14v9H5v-9zm4 4h2m2 0h2', '#6366F1', ['#15162E', '#22244D']],
  ['skill_economics', 'Economics', 'coins', 'M4 19h16M6 16v-4M10 16V9M14 16v-6M18 16V6', '#FBBF24', ['#261F12', '#40331A']],
  ['skill_law', 'Law', 'shield', 'M7 6h10l-2 5H9L7 6zM12 11v8M6 19h12', '#D4A853', ['#221C12', '#392F1C']],

  // 10 Support / Science
  ['skill_first_aid', 'First Aid', 'heart', 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4z', '#34D399', ['#10251D', '#193D30']],
  ['skill_medicine', 'Medicine', 'flask', 'M8 4h8v4h4v8h-4v4H8v-4H4V8h4V4zm2 8h4M12 10v4', '#10B981', ['#0F251C', '#173D2E']],
  ['skill_anatomy', 'Anatomy', 'heart', 'M12 4a2.5 2.5 0 110 5 2.5 2.5 0 010-5zM6 11h12M12 9v7m0 0l-4 5m4-5l4 5', '#FB7185', ['#28151A', '#421F27']],
  ['skill_toxicology', 'Toxicology', 'droplet', 'M9 3h6v4l4 8a3 3 0 01-3 5H8a3 3 0 01-3-5l4-8V3zm1 11h4', '#84CC16', ['#172413', '#263D1D']],
  ['skill_botany', 'Botany', 'leaf', 'M12 21V8m0 0a4 4 0 10-4-4c0 2 2 4 4 4zm0 0a4 4 0 114-4c0 2-2 4-4 4zm-5 7h10', '#4ADE80', ['#12251A', '#1B3D2A']],
  ['skill_zoology', 'Zoology', 'paw', 'M6 13c0-4 3-7 6-7s6 3 6 7-2 6-6 6-6-2-6-6zm3-2h.01M15 11h.01M10 15h4', '#F59E0B', ['#251C12', '#3E2E1A']],
  ['skill_geology', 'Geology', 'mountain', 'M3 18l5-10 4 6 4-8 5 12H3zm5-3h8', '#94A3B8', ['#191E26', '#2B3340']],
  ['skill_astronomy', 'Astronomy', 'sparkles', 'M4 18l4-8 10-5 2 3-10 5-2 5M12 13l5 7', '#818CF8', ['#16182F', '#242850']],
  ['skill_surgery', 'Surgery', 'scissors', 'M4 20l9-9 4-7 3 3-7 4-9 9z', '#38BDF8', ['#10212E', '#18354A']],
  ['skill_veterinary', 'Veterinary', 'heart', 'M12 19s-6-3.8-6-8a3.5 3.5 0 016-2.4A3.5 3.5 0 0118 11c0 4.2-6 8-6 8zm-2-8h4M12 9v4', '#2DD4BF', ['#0F2423', '#173C3A']],
];

const UNIQUE_CLASSES: IconTuple[] = [
  ['class_warrior', 'Warrior', 'sword', 'M18 4L6 16M5 17l3 3M14 4h4v4', '#EF4444', ['#281417', '#421C21']],
  ['class_mage', 'Mage', 'sparkles', 'M12 2l3 6.5L21 12l-6 3.5L12 22l-3-6.5L3 12l6-3.5L12 2z', '#60A5FA', ['#141F30', '#1E314D']],
  ['class_guardian', 'Guardian', 'shield', 'M12 2l8 3.5V12c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5.5L12 2zm0 5v10M8 11h8', '#3B82F6', ['#131E30', '#1C2F4D']],
  ['class_berserker', 'Berserker', 'axe', 'M5 6c3 0 6 2 6 6s-3 6-6 6M19 6c-3 0-6 2-6 6s3 6 6 6M12 3v18', '#DC2626', ['#2A1315', '#471A1E']],
  ['class_paladin', 'Paladin', 'shield', 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zm0 3v9M9 9h6', '#FACC15', ['#262111', '#403618']],
  ['class_monk', 'Monk', 'hand', 'M12 4a8 8 0 100 16 8 8 0 000-16zm0 0a4 4 0 010 8 4 4 0 000 8', '#2DD4BF', ['#0F2423', '#173C3A']],
  ['class_duelist', 'Duelist', 'sword', 'M4 20L19 5M14 5h5v5M7 13l4 4', '#FB923C', ['#261812', '#40261A']],
  ['class_ranger', 'Ranger', 'feather', 'M6 4c8 4 8 12 0 16M6 4v16M9 12h11', '#4ADE80', ['#13251D', '#1E3A2B']],
  ['class_marksman', 'Marksman', 'target', 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 5a4 4 0 100 8 4 4 0 000-8zM12 2v4m0 12v4', '#38BDF8', ['#10212E', '#18344A']],
  ['class_lancer', 'Lancer', 'sword', 'M4 20L18 6M14 4l6 0 0 6-6-6zM8 16l4 4', '#F59E0B', ['#241C12', '#3B2D1B']],
  ['class_warlock', 'Warlock', 'sparkles', 'M12 3a9 9 0 100 18 9 9 0 000-18zm-4 9l4-5 4 5-4 5-4-5z', '#A855F7', ['#1E142B', '#321E4A']],
  ['class_necromancer', 'Necromancer', 'skull', 'M7 10a5 5 0 0110 0v4l-2 2v4H9v-4l-2-2v-4zm3 1h.01M14 11h.01', '#818CF8', ['#17192E', '#24284D']],
  ['class_cleric', 'Cleric', 'heart', 'M12 3l2 5h5l-4 3 1.5 5-4.5-3-4.5 3L9 11 5 8h5l2-5z', '#FDE047', ['#262213', '#3F381B']],
  ['class_druid', 'Druid', 'leaf', 'M5 19c2-9 9-14 15-14 0 7-4 13-15 14zm3-3l8-8', '#34D399', ['#11251E', '#1B3D30']],
  ['class_shaman', 'Shaman', 'zap', 'M13 2L4 14h7l-1 8 10-12h-7V2z', '#22D3EE', ['#10232B', '#173745']],
  ['class_spellblade', 'Spellblade', 'sword', 'M5 19L19 5M14 4l2 3 3 2-3 2-2 3-2-3-3-2 3-2 2-3z', '#C084FC', ['#20152B', '#35204A']],
  ['class_beastmaster', 'Beastmaster', 'paw', 'M6 16c1-4 4-6 6-6s5 2 6 6M7 9l2-3M17 9l-2-3M12 7V4', '#A3E635', ['#192414', '#2A3D1D']],
  ['class_bard', 'Bard', 'music', 'M9 18a3 3 0 110-6 3 3 0 010 6zm9-2a3 3 0 110-6 3 3 0 010 6zM12 15V5l9-2v10', '#EC4899', ['#291320', '#451C34']],
  ['class_artificer', 'Artificer', 'wrench', 'M12 6a6 6 0 100 12 6 6 0 000-12zm0-3v3m0 12v3M3 12h3m12 0h3', '#F59E0B', ['#241C12', '#3B2D1B']],
  ['class_assassin', 'Assassin', 'sword', 'M4 19l5-5 10-10-2 8-8 8-5-1z', '#F43F5E', ['#28141B', '#421C27']],
];

const PART4A_WORLD_ASSETS: IconTuple[] = [
  // Class Change Rune
  ['item_class_change_rune', 'Class Change Rune', 'sparkles', 'M12 2l7 5v10l-7 5-7-5V7l7-5zm0 4l4 6-4 6-4-6 4-6z', '#C084FC', ['#21152E', '#38204F']],
  // 9 New Factions
  ['faction_verdant_circle', 'Verdant Circle', 'leaf', 'M12 3a9 9 0 100 18 9 9 0 000-18zm-3 11c2-5 5-7 8-7-1 4-4 7-8 7z', '#34D399', ['#10251C', '#1A3D2E']],
  ['faction_ironhearth_guild', 'Ironhearth Guild', 'hammer', 'M5 10h14l-2 4H7l-2-4zM6 19h12M12 4v6', '#FB923C', ['#261914', '#40251A']],
  ['faction_ashclaw_vanguard', 'Ashclaw Vanguard', 'axe', 'M5 5l5 14M12 4v16M19 5l-5 14', '#EF4444', ['#2A1416', '#451B1F']],
  ['faction_golden_ledger', 'Golden Ledger', 'coins', 'M5 5h14v14H5zM12 8v8M9 11h6', '#FACC15', ['#262111', '#403618']],
  ['faction_tidebound_concord', 'Tidebound Concord', 'waves', 'M3 11c3-3 6-3 9 0s6 3 9 0M3 16c3-3 6-3 9 0s6 3 9 0M12 4v5', '#38BDF8', ['#0F212E', '#17364A']],
  ['faction_clockwork_collegium', 'Clockwork Collegium', 'wrench', 'M12 5a7 7 0 100 14 7 7 0 000-14zm0 4a3 3 0 100 6 3 3 0 000-6z', '#F59E0B', ['#241C12', '#3B2D1B']],
  ['faction_blightborn_swarm', 'Blightborn Swarm', 'bug', 'M12 4c4 0 7 3 7 6H5c0-3 3-6 7-6zM9 10v9M15 10v9', '#84CC16', ['#182413', '#273D1D']],
  ['faction_crimson_pact', 'Crimson Pact', 'eye', 'M12 3l8 9-8 9-8-9 8-9zm0 5a4 4 0 100 8 4 4 0 000-8z', '#DC2626', ['#2A1315', '#471B1E']],
  ['faction_obsidian_drakeflight', 'Obsidian Drakeflight', 'flame', 'M4 16l4-10 4 5 4-5 4 10-8 4-8-4z', '#F97316', ['#281712', '#442419']],
  // 11 New NPCs (including Class Master)
  ['npc_class_master', 'Vaelor, Arbiter of Paths', 'sparkles', 'M12 3l3 5h5l-4 4 1.5 6L12 15l-5.5 3L8 12 4 8h5l3-5z', '#C084FC', ['#20152D', '#35204C']],
  ['npc_high_marshal_aldric', 'High Marshal Aldric', 'crown', 'M5 17l2-8 5 3 5-3 2 8H5zM12 4v5', '#D4A853', ['#211C12', '#382F1B']],
  ['npc_archdruid_lyra', 'Archdruid Lyra', 'leaf', 'M12 20V6m0 4c-4 0-6-2-6-5 3 0 6 2 6 5zm0 0c4 0 6-2 6-5-3 0-6 2-6 5z', '#34D399', ['#11251D', '#1B3D30']],
  ['npc_forgelord_bram', 'Forgelord Bram', 'hammer', 'M5 8h14v5H5zM10 13v8M14 13v8', '#FB923C', ['#261914', '#40251A']],
  ['npc_warchief_korr', 'Warchief Korr', 'axe', 'M6 5l12 14M18 5L6 19M4 12h16', '#EF4444', ['#2A1416', '#451C1F']],
  ['npc_syndic_mira', 'Syndic Mira', 'coins', 'M12 4a5 5 0 110 10 5 5 0 010-10zM6 20a6 6 0 0112 0', '#FACC15', ['#262111', '#403618']],
  ['npc_tidecaller_neris', 'Tidecaller Neris', 'waves', 'M12 4v16M7 9l5-5 5 5M5 16c2-2 5-2 7 0s5 2 7 0', '#38BDF8', ['#0F212E', '#17364A']],
  ['npc_arch_artificer_vex', 'Arch-Artificer Vex', 'wrench', 'M12 6a5 5 0 100 10 5 5 0 000-10zM6 20h12', '#F59E0B', ['#241C12', '#3B2D1B']],
  ['npc_warden_fenrik', 'Warden Fenrik', 'shield', 'M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6l7-3z', '#4ADE80', ['#12251B', '#1C3D2C']],
  ['npc_flamekeeper_ignis', 'Flamekeeper Ignis', 'flame', 'M12 3c3 4 5 7 5 11a5 5 0 11-10 0c0-4 2-7 5-11z', '#F97316', ['#291812', '#452418']],
  ['npc_archon_seraphine', 'Archon Seraphine', 'eye', 'M4 12s3.5-6 8-6 8 6 8 6-3.5 6-8 6-8-6-8-6z', '#DC2626', ['#291315', '#451A1E']],
  // 15 Part 4A Enemies & Bosses
  ['enemy_crownlands_brigand', 'Crownlands Highwayman', 'sword', 'M5 19L19 5M14 5h5v5', '#D97706', ['#241B12', '#3C2B1A']],
  ['enemy_meadow_boar_alpha', 'Hearthmeadow Tusker Alpha', 'sword', 'M4 16c2-5 5-7 8-7s6 2 8 7H4z', '#B45309', ['#241A12', '#3B291A']],
  ['enemy_canopy_stalker', 'Eldrath Canopy Stalker', 'feather', 'M5 18l7-14 7 14-7-4-7 4z', '#22C55E', ['#102519', '#193D29']],
  ['enemy_deep_automaton', 'Runed Deep Automaton', 'shield', 'M6 5h12v14H6zM9 9h6v4H9z', '#94A3B8', ['#191E26', '#2B3340']],
  ['enemy_shoal_leviathan', 'Abyssal Shoal Leviathan', 'waves', 'M3 13c4-6 12-6 18 0-6 6-14 6-18 0z', '#0EA5E9', ['#0F202E', '#16344C']],
  ['enemy_clockwork_sentinel', 'Brass Cogspire Sentinel', 'wrench', 'M12 4l6 4v8l-6 4-6-4V8l6-4z', '#F59E0B', ['#251C12', '#3E2E1A']],
  ['enemy_blight_husk', 'Blightborn Spore-Husk', 'bug', 'M6 12a6 6 0 0112 0v7H6v-7z', '#84CC16', ['#182413', '#273D1D']],
  ['enemy_ashclaw_reaver', 'Ashclaw Cinder-Reaver', 'axe', 'M6 4l12 12M18 4L6 16', '#EF4444', ['#2A1416', '#451C1F']],
  ['enemy_obsidian_wyrmling', 'Obsidian Pyre-Wyrmling', 'flame', 'M4 15l5-9 3 4 3-4 5 9-8 4-8-4z', '#F97316', ['#291812', '#452418']],
  ['enemy_umbral_acolyte', 'Crimson Pact Umbral Acolyte', 'sparkles', 'M12 3l6 15H6L12 3z', '#A855F7', ['#1E142B', '#321E4A']],
  ['boss_thornqueen_sylva', 'Thornqueen Sylva', 'leaf', 'M4 18l3-10 5 4 5-4 3 10H4z', '#10B981', ['#0F251C', '#183E2F']],
  ['boss_runeforge_colossus', 'Runeforge Colossus', 'hammer', 'M5 6h14v12H5zM9 10h6', '#FB923C', ['#281812', '#422519']],
  ['boss_blight_broodmother', 'Blight Broodmother', 'bug', 'M12 3l8 6-3 11H7L4 9l8-6z', '#84CC16', ['#182413', '#283D1D']],
  ['boss_cinderwing_tyrant', 'Cinderwing Tyrant', 'flame', 'M3 12l5-7 4 4 4-4 5 7-9 9-9-9z', '#EF4444', ['#2B1416', '#471B1E']],
  ['boss_void_archon_malrik', 'Archon Malrik', 'eye', 'M12 2l9 10-9 10-9-10 9-10z', '#C084FC', ['#20142C', '#351F4B']],
];

function buildSvgDataUri(
  glyph: string,
  accentHex: string,
  bg: [string, string],
  tag: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" data-id="${tag}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg[0]}"/><stop offset="100%" stop-color="${bg[1]}"/></linearGradient></defs><rect width="48" height="48" rx="10" fill="url(#g)"/><rect x="1.5" y="1.5" width="45" height="45" rx="8.5" fill="none" stroke="${accentHex}" stroke-opacity="0.45" stroke-width="1.5"/><g transform="translate(12,12)" fill="none" stroke="${accentHex}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${glyph}"/></g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function tupleToEntry([key, label, fallbackIcon, fallbackGlyph, accentHex, bgGradient]: IconTuple): AssetEntry {
  return {
    imageKey: key,
    path: buildSvgDataUri(fallbackGlyph, accentHex, bgGradient, key),
    fallbackIcon,
    fallbackGlyph,
    accentHex,
    bgGradient,
    label,
  };
}

export function buildPart4aAssets(): AssetManifest {
  const out: AssetManifest = {};
  for (const t of UNIQUE_NON_GATHERING_SKILLS) {
    out[t[0]] = tupleToEntry(t);
  }
  for (const t of UNIQUE_CLASSES) {
    out[t[0]] = tupleToEntry(t);
  }
  for (const t of PART4A_WORLD_ASSETS) {
    out[t[0]] = tupleToEntry(t);
  }
  for (const abId of PART4A_ABILITY_IDS) {
    const glyph = 'M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3 3-6z';
    const bg: [string, string] = ['#1E1A12', '#332B1A'];
    out[abId] = {
      imageKey: abId,
      path: buildSvgDataUri(glyph, '#D4A853', bg, abId),
      fallbackIcon: 'sparkles',
      fallbackGlyph: glyph,
      accentHex: '#D4A853',
      bgGradient: bg,
      label: abId.replace(/^ab_/, '').replace(/_/g, ' '),
    };
  }
  const paletteByType: Record<string, [string, [string, string]]> = {
    physical: ['#E2E8F0', ['#1E222A', '#323845']],
    fire: ['#FB923C', ['#2B1810', '#4A2516']],
    ice: ['#67E8F9', ['#10242D', '#183A4A']],
    lightning: ['#FDE047', ['#292310', '#423718']],
    arcane: ['#C084FC', ['#221430', '#38204F']],
    shadow: ['#A78BFA', ['#171326', '#281E42']],
    holy: ['#FCD34D', ['#2B2412', '#473B1B']],
    poison: ['#4ADE80', ['#11261B', '#1B402D']],
  };
  const glyphByHint: Record<string, [string, string]> = {
    burst: ['flame', 'M12 3l2.6 5.4L20 11l-5.4 2.6L12 19l-2.6-5.4L4 11l5.4-2.6L12 3z'],
    aoe: ['sun', 'M12 4v4M12 16v4M4 12h4M16 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8'],
    interrupt: ['zap', 'M13 2L4 14h7l-1 8 10-12h-7l0-8z'],
    dispel: ['droplet', 'M12 3c3.5 5 6 8.2 6 11a6 6 0 11-12 0c0-2.8 2.5-6 6-11z'],
    sustain: ['shield', 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3zm0 5v6m-3-3h6'],
    utility: ['target', 'M12 4a8 8 0 100 16 8 8 0 000-16zm0 4a4 4 0 100 8 4 4 0 000-8z'],
  };
  for (const ab of V141_EXPANSION_ABILITIES) {
    if (out[ab.id]) continue;
    const [accent, bg] = paletteByType[ab.damageType ?? 'holy'] ?? ['#D4A853', ['#1E1A12', '#332B1A']];
    const [fallbackIcon, glyph] = glyphByHint[ab.aiRoleHint ?? 'utility'] ?? [
      'sparkles',
      'M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3 3-6z',
    ];
    out[ab.id] = {
      imageKey: ab.id,
      path: buildSvgDataUri(glyph, accent, bg, ab.id),
      fallbackIcon,
      fallbackGlyph: glyph,
      accentHex: accent,
      bgGradient: bg,
      label: ab.id.replace(/^ab_/, '').replace(/_/g, ' '),
    };
  }
  return out;
}
