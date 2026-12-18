import type { StringTable } from '../../types/schema';
import { EXPANDED_MATERIAL_STRINGS } from '../materials';
import { MEGA_BATCH_1_ITEM_STRINGS } from '../items/megaBatch1Items';
import { EXPANDED_STATION_STRINGS } from '../stations';
import { MEGA_BATCH_1_SKILL_STRINGS } from '../skills/megaBatch1Skills';
import { MEGA_BATCH_1_RECIPE_STRINGS } from '../recipes/megaBatch1Recipes';
import { MEGA_BATCH_2_ITEM_STRINGS } from '../items/megaBatch2Items';
import { MEGA_BATCH_2_RECIPE_STRINGS } from '../recipes/megaBatch2Recipes';
import { MEGA_BATCH_2_AMC_STRINGS } from '../skills/megaBatch2ArtisanMagicCombat';
import { MEGA_BATCH_2_RSS_STRINGS } from '../skills/megaBatch2RogueSocialSupport';
import { PART3A_STRINGS } from './part3aStrings';
import { PART3B_STRINGS } from './part3bStrings';
import { PART4A_STRINGS } from './part4aStrings';
import { SET_STRINGS } from '../sets';
import { T12_STRINGS } from '../ladders/t12Ladders';
import { GENERATED_PASSIVE_STRINGS } from '../skills';
import { CLASS_TRIAL_QUEST_STRINGS } from '../quests/part4aQuests';
import { SHOP_STRINGS } from '../economy/shops';
import { V100_ENEMY_STRINGS } from '../enemies/v100Enemies';
import { V100_DUNGEON_STRINGS } from '../dungeons/v100Dungeons';
import { V100_CONSUMABLE_STRINGS } from '../items/v100Consumables';
import { V100_QUEST_STRINGS } from '../quests/v100Quests';

export const STRINGS_EN: StringTable = {
  ...SHOP_STRINGS,
  // 7 Item Tiers
  'tier.poor.name': 'Poor',
  'tier.common.name': 'Common',
  'tier.uncommon.name': 'Uncommon',
  'tier.rare.name': 'Rare',
  'tier.epic.name': 'Epic',
  'tier.artifact.name': 'Artifact',
  'tier.transcendent.name': 'Transcendent',

  // Materials (12 Metal Anchors + 4 MVP Wood Anchors)
  'mat.copper.name': 'Copper',
  'mat.bronze.name': 'Bronze',
  'mat.iron.name': 'Iron',
  'mat.steel.name': 'Steel',
  'mat.silver.name': 'Silver',
  'mat.gold.name': 'Gold',
  'mat.dusk_iron.name': 'Dusk Iron',
  'mat.starmetal.name': 'Starmetal',
  'mat.void_ore.name': 'Void Ore',
  'mat.aetherium.name': 'Aetherium',
  'mat.celestial_ore.name': 'Celestial Ore',
  'mat.worldstone.name': 'Worldstone',
  'mat.birch.name': 'Birch',
  'mat.oak.name': 'Oak',
  'mat.ash.name': 'Ash',
  'mat.yew.name': 'Yew',

  // Skills & Synergies
  'skill.woodcutting.name': 'Woodcutting',
  'skill.woodcutting.desc': 'Fell timber across Kaeldrin and the Runewild frontier using tiered axes.',
  'skill.mining.name': 'Mining',
  'skill.mining.desc': 'Extract ores and mineral veins from mountain holds and deep seams.',
  'skill.smithing.name': 'Smithing',
  'skill.smithing.desc': 'Smelt ores into alloys and hammer weapons, armor, and tools.',
  'skill.cooking.name': 'Cooking',
  'skill.cooking.desc': 'Prepare restorative hearth rations to sustain adventurers in battle.',
  'skill.attack.name': 'Attack',
  'skill.attack.desc': 'Governs martial precision, hit chance, and melee weapon mastery.',
  'skill.strength.name': 'Strength',
  'skill.strength.desc': 'Governs raw physical impact and heavy armor-crushing blows.',
  'skill.defense.name': 'Defense',
  'skill.defense.desc': 'Governs damage mitigation, shield wardings, and armor proficiency.',
  'skill.constitution.name': 'Constitution',
  'skill.constitution.desc': 'Governs maximum health, endurance, and recovery from wounds.',
  'synergy.woodcutting_smithing': 'High-grade timber boosts charcoal kiln yield for Smithing.',
  'synergy.woodcutting_cooking': 'Seasoned logs improve Cooking hearth fuel efficiency.',
  'synergy.mining_smithing': 'Ore purity intuition increases Smithing smelt yields.',
  'synergy.smithing_attack': 'Masterwork edge-tempering boosts Attack weapon effectiveness.',
  'synergy.smithing_defense': 'Masterwork plate-fitting boosts Defense armor ratings.',
  'synergy.cooking_constitution': 'Culinary mastery amplifies Constitution food healing.',
  'synergy.attack_strength': 'Precision strikes elevate Strength critical openings.',

  // Actions, Masteries, Milestones, Passives
  'action.chop_birch.name': 'Chop Birch Timber',
  'action.chop_oak.name': 'Chop Oak Timber',
  'action.mine_copper.name': 'Mine Copper Vein',
  'action.mine_tin.name': 'Mine Tin Seam',
  'action.mine_iron.name': 'Mine Iron Lode',
  'action.smelt_copper.name': 'Smelt Copper Ingot',
  'action.forge_copper_blade.name': 'Forge Copper Shortsword',
  'action.cook_ration.name': 'Roast Hearth Ration',
  'action.drill_attack.name': 'Form Drills: Precision',
  'action.drill_strength.name': 'Weighted Stone-Lifts',
  'action.drill_defense.name': 'Shield-Wall Guard Drills',
  'action.drill_constitution.name': 'Endurance Conditioning',
  'mastery.checkpoint.25': 'Seasoned Cadence (+5% Action Speed)',
  'milestone.wc_10.name': 'Oak Felling Permit',
  'milestone.mining_10.name': 'Action Queue Charter',
  'milestone.smithing_15.name': 'Tempered Eye (+0.10 QS)',
  'milestone.cooking_10.name': 'Auto-Eat Instinct',
  'milestone.attack_10.name': 'Keen Strike (+5 Accuracy)',
  'milestone.strength_10.name': 'Heavy Swing (+3 Melee Damage)',
  'milestone.defense_10.name': 'Iron Guard (+5 Armor)',
  'milestone.constitution_10.name': 'Stalwart Heart (+25 Max HP)',
  'passive.lumber_camp.name': 'Automated Lumber Camp',
  'passive.mining_rig.name': 'Clockwork Mining Rig',
  'passive.blast_furnace.name': 'Blast Furnace Queue',
  'passive.slow_cooker.name': 'Hearth Slow-Cooker',
  'passive.sparring_dummy.name': 'Sparring Dummy Drills',
  'passive.stone_lift_rig.name': 'Weighted Stone-Lift Rig',
  'passive.shield_wall_frame.name': 'Shield-Wall Sparring Frame',
  'passive.endurance_march.name': 'Endurance Conditioning Loop',

  // Items
  'item.birch_log.name': 'Birch Log',
  'item.birch_log.desc': 'Supple pale timber used for hafts, fuel, and early carpentry.',
  'item.oak_log.name': 'Oak Log',
  'item.oak_log.desc': 'Dense heartwood prized for sturdy tool handles and kiln fires.',
  'item.charcoal.name': 'Charcoal',
  'item.charcoal.desc': 'Kiln-cured carbon fuel required to smelt iron and steel alloys.',
  'item.birch_sap.name': 'Birch Sap',
  'item.birch_sap.desc': 'Sweet golden resin tapped while felling silver-barked birch.',
  'item.copper_ore.name': 'Copper Ore',
  'item.copper_ore.desc': 'Raw green-veined ore chipped from surface outcrops.',
  'item.tin_ore.name': 'Tin Ore',
  'item.tin_ore.desc': 'Silvery mineral alloyed with copper to cast bronze.',
  'item.iron_ore.name': 'Iron Ore',
  'item.iron_ore.desc': 'Heavy ferromagnetic ore drawn from deeper foothills.',
  'item.copper_ingot.name': 'Copper Ingot',
  'item.copper_ingot.desc': 'Refined bar of malleable copper.',
  'item.bronze_ingot.name': 'Bronze Ingot',
  'item.bronze_ingot.desc': 'Durable copper-tin alloy bar.',
  'item.iron_ingot.name': 'Iron Ingot',
  'item.iron_ingot.desc': 'Forged iron bar ready for weapons and heavy plate.',
  'item.steel_ingot.name': 'Steel Ingot',
  'item.steel_ingot.desc': 'Carburized high-tensile steel bar.',
  'item.slag_cinder.name': 'Slag Cinder',
  'item.slag_cinder.desc': 'Mineral-rich forge cinder reusable in refining or salvage.',
  'item.copper_axe.name': 'Copper Felling Axe',
  'item.copper_axe.desc': 'Entry-tier woodcutting axe.',
  'item.iron_axe.name': 'Iron Felling Axe',
  'item.iron_axe.desc': 'Heavy iron-bitted axe for rapid felling.',
  'item.copper_pickaxe.name': 'Copper Pickaxe',
  'item.copper_pickaxe.desc': 'Entry-tier mining pickaxe.',
  'item.bronze_pickaxe.name': 'Bronze Pickaxe',
  'item.bronze_pickaxe.desc': 'Hardened bronze pick capable of cleaving iron veins.',
  'item.iron_pickaxe.name': 'Iron Pickaxe',
  'item.iron_pickaxe.desc': 'Balanced forged-iron pickaxe for deep ore seams.',
  'item.steel_pickaxe.name': 'Steel Pickaxe',
  'item.steel_pickaxe.desc': 'High-tensile steel pickaxe built for tireless excavation.',
  'item.copper_hammer.name': 'Copper Smithing Hammer',
  'item.copper_hammer.desc': 'Starter forging mallet boosting smithing cadence and quality.',
  'item.iron_hammer.name': 'Iron Smithing Hammer',
  'item.iron_hammer.desc': 'Heavy iron cross-peen hammer required for steelwork.',
  'item.copper_spit.name': 'Copper Roasting Spit',
  'item.copper_spit.desc': 'Even-heating copper spit reducing hearth scorching.',
  'item.iron_spit.name': 'Iron Hearth Spit',
  'item.iron_spit.desc': 'Precision iron rotisserie rig for masterwork rations.',
  'item.copper_blade.name': 'Copper Shortsword',
  'item.copper_blade.desc': 'Balanced beginner blade.',
  'item.bronze_blade.name': 'Bronze Broadsword',
  'item.bronze_blade.desc': 'Reliable bronze-forged infantry sword.',
  'item.iron_cuirass.name': 'Iron Cuirass',
  'item.iron_cuirass.desc': 'Heavy riveted breastplate.',
  'item.steel_longsword.name': 'Steel Longsword',
  'item.steel_longsword.desc': 'Master-tempered steel blade.',
  'item.runeforged_blade.name': 'Runeforged Blade',
  'item.runeforged_blade.desc': 'Ley-tempered masterwork capable of Artifact and Transcendent resonance.',
  'item.wooden_buckler.name': 'Birch Buckler',
  'item.wooden_buckler.desc': 'Light wooden parrying shield usable by any adventurer.',
  'item.oak_tower_shield.name': 'Oak Tower Shield',
  'item.oak_tower_shield.desc': 'Heavy iron-rimmed oak bulwark reserved for trained Warriors.',
  'item.apprentice_wand.name': 'Ley-Spark Wand',
  'item.apprentice_wand.desc': 'Carved birch arcane focus attuned strictly to Mages.',
  'item.copper_helm.name': 'Copper Open Helm',
  'item.copper_helm.desc': 'Hammered copper cap guarding against overhead blows.',
  'item.copper_greaves.name': 'Copper Greaves',
  'item.copper_greaves.desc': 'Riveted copper shin and thigh plates.',
  'item.leather_gloves.name': 'Outrider Gloves',
  'item.leather_gloves.desc': 'Supple hide gauntlets improving grip and parrying.',
  'item.iron_boots.name': 'Iron Sabatons',
  'item.iron_boots.desc': 'Heavy iron-shod boots anchoring defensive stances.',
  'item.copper_ring.name': 'Engraved Copper Ring',
  'item.copper_ring.desc': 'Simple signet etched with martial balance runes.',
  'item.valerian_amulet.name': 'Valerian Silver Amulet',
  'item.valerian_amulet.desc': 'Crownward silver charm bolstering vitality and poise.',
  'item.runic_talisman.name': 'Runic Ley Talisman',
  'item.runic_talisman.desc': 'Resonant frontier talisman amplifying spellcraft and fortune.',
  'item.dweorg_forge_ring.name': 'Dweorg Forge Band',
  'item.dweorg_forge_ring.desc': 'Ancestral bronze signet sized strictly for Dweorg artisans.',
  'item.raw_venison.name': 'Raw Venison',
  'item.raw_venison.desc': 'Fresh cut of wild valley game.',
  'item.birch_tonic.name': 'Birch Sap Tonic',
  'item.birch_tonic.desc': 'Warm woodland infusion restoring 12 HP.',
  'item.hearth_ration.name': 'Hearth Ration',
  'item.hearth_ration.desc': 'Savory roasted ration restoring 25 HP in combat.',
  'item.charred_scraps.name': 'Charred Scraps',
  'item.charred_scraps.desc': 'Overcooked ash waste from a ruined hearth batch.',

  // Shops
  'shop.oakhaven_outfitter.name': 'Oakhaven Outfitter & Guild Quartermaster',
  'shop.oakhaven_outfitter.desc': 'Provisions tools, 10-slot armor kits, rations, and buys surplus crafted goods.',

  // Recipes
  'recipe.charcoal.name': 'Burn Birch into Charcoal',
  'recipe.charcoal_oak.name': 'Kiln-Burn Oak Charcoal',
  'recipe.copper_ingot.name': 'Smelt Copper Ingot',
  'recipe.copper_blade.name': 'Forge Copper Shortsword',
  'recipe.copper_axe.name': 'Forge Copper Axe',
  'recipe.copper_pickaxe.name': 'Forge Copper Pickaxe',
  'recipe.copper_hammer.name': 'Forge Copper Hammer',
  'recipe.copper_spit.name': 'Forge Copper Spit',
  'recipe.bronze_ingot.name': 'Alloy Bronze Ingot',
  'recipe.bronze_blade.name': 'Forge Bronze Broadsword',
  'recipe.bronze_pickaxe.name': 'Forge Bronze Pickaxe',
  'recipe.iron_ingot.name': 'Smelt Iron Ingot',
  'recipe.iron_cuirass.name': 'Forge Iron Cuirass',
  'recipe.iron_axe.name': 'Forge Iron Axe',
  'recipe.iron_pickaxe.name': 'Forge Iron Pickaxe',
  'recipe.iron_hammer.name': 'Forge Iron Hammer',
  'recipe.iron_spit.name': 'Forge Iron Spit',
  'recipe.steel_ingot.name': 'Refine Steel Ingot',
  'recipe.steel_longsword.name': 'Forge Steel Longsword',
  'recipe.steel_pickaxe.name': 'Forge Steel Pickaxe',
  'recipe.runeforged_blade.name': 'Runeforge Ley-Tempered Blade',
  'recipe.birch_tonic.name': 'Brew Birch Sap Tonic',
  'recipe.hearth_ration.name': 'Cook Hearth Ration',

  // Stations
  'station.smelter.name': 'Stone Smelter',
  'station.smelter.t1': 'Field Bloomery',
  'station.smelter.t2': 'Bellows Blast Smelter',
  'station.forge.name': 'Anvil Forge',
  'station.forge.t1': 'Ironshod Anvil',
  'station.forge.t2': 'Masterwork Trip-Forge',
  'station.hearth.name': 'Hearth Kitchen',
  'station.hearth.t1': 'Stone Camp Hearth',
  'station.hearth.t2': 'Iron Hearth Oven',

  // Regions, Factions & Lore
  'region.oakhaven_reach.name': 'Oakhaven Reach',
  'region.ironcrag_foothills.name': 'Ironcrag Foothills',
  'region.runewild_threshold.name': 'The Runewild Threshold',
  'faction.valerian_crown.name': 'The Valerian Crown',
  'faction.valerian_crown.philosophy': 'Civic law, road-warding, and chartered trade across Kaeldrin.',
  'faction.rank.initiate': 'Outrider',
  'faction.rank.citizen': 'Chartered Citizen',
  'faction.rank.warden': 'Crown Warden',
  'lore.kaeldrin_anchor.title': 'Kaeldrin: The Anchor Continent',
  'lore.kaeldrin_anchor.body': 'Bound by the First Rune-Lattice, Kaeldrin stands as the ten-kingdom bastion of settled craft, law, and ancient stone.',
  'lore.the_runewild.title': 'The Runewild Beyond the Rim',
  'lore.the_runewild.body': 'Beyond Kaeldrin lies The Runewild—the fractured ley-lattice Frontier born of the Seventh Seal Sundering, where raw magic continually reshapes uncharted continents, biomes, and forgotten ruins.',

  // Races
  'race.valeri.name': 'Valeri',
  'race.valeri.lore': 'Heartland citizens of the Valerian Crown—adaptable artisans, road-wardens, and quick studies across every guild discipline.',
  'race.valeri.passive.adaptability': 'Adaptability (+5% All Skill XP, +10% Class XP, +0.05 Crafting QS)',
  'race.valeri.passive.ambition': 'Diplomat & Crown Ambition (+2% Crit, +5 Luck, +10% Crown Rep, +5% Sell Appraisal)',
  'race.valeri.passive.lucky_break': 'Lucky Break (+5% Bonus Yield & Drop Luck)',
  'race.dweorg.name': 'Dweorg',
  'race.dweorg.lore': 'Deep-delving stonecraft folk of the Ironcrag spurs—born to iron, blast furnaces, and unyielding shield walls.',
  'race.dweorg.passive.master_smith': 'Master Smith (+10% Mining/Smithing XP, +0.15 QS, 12% +1 Tier Forge Roll)',
  'race.dweorg.passive.stone_lungs': 'Stone Sense & Deep Lungs (+8 Armor, +15 Max HP, +15% Poison Resist, -2% Evasion)',

  // Classes & Subclasses
  'class.warrior.name': 'Warrior',
  'class.mage.name': 'Mage',
  'subclass.vanguard.name': 'Vanguard',
  'subclass.vanguard.desc': 'Shield-wall bastion specializing in Armor, Block, and battle sustain.',
  'subclass.executioner.name': 'Executioner',
  'subclass.executioner.desc': 'Heavy-weapon specialist maximizing Crit Chance and devastating bleeds.',
  'subclass.pyromancer.name': 'Pyromancer',
  'subclass.pyromancer.desc': 'Ley-flame caster amplifying Fire burn damage and Spell Crit power.',
  'subclass.arcanist.name': 'Arcanist',
  'subclass.arcanist.desc': 'Rune-lattice scholar focused on Cooldown Reduction, Arcane wards, and mana flow.',

  // Combat Resources
  'resource.stamina.name': 'Stamina',
  'resource.resolve.name': 'Resolve',
  'resource.mana.name': 'Mana',

  // Abilities
  'ability.valeri_adapt.name': 'Adaptive Surge',
  'ability.valeri_adapt.desc': 'Restores 10% HP and sharpens Accuracy (+12%) & Crit (+8%) for 8s.',
  'ability.dweorg_stone_form.name': 'Stone Form',
  'ability.dweorg_stone_form.desc': 'Hardens skin (+18 Armor, +15% Block) and restores 15% HP.',
  'ability.warrior_cleave.name': 'Iron Cleave',
  'ability.warrior_cleave.desc': 'Heavy 1.45x physical slash with 80% chance to inflict stacking Bleed.',
  'ability.warrior_shield_bash.name': 'Shield Bash',
  'ability.warrior_shield_bash.desc': '1.1x physical impact with 75% chance to Stun target for 2s.',
  'ability.warrior_battle_cry.name': 'Battle Cry',
  'ability.warrior_battle_cry.desc': 'Spend Resolve for Battle Fervor (+20% Damage, +10% Crit for 8s).',
  'ability.warrior_second_wind.name': 'Second Wind',
  'ability.warrior_second_wind.desc': 'Heals 25% Max HP immediately and grants Regeneration over 6s.',
  'ability.mage_arcane_bolt.name': 'Arcane Bolt',
  'ability.mage_arcane_bolt.desc': 'Focused 1.55x arcane blast inflicting Arcane Vulnerability (+20% magic dmg taken).',
  'ability.mage_ember_burn.name': 'Ember Lance',
  'ability.mage_ember_burn.desc': '1.35x fire strike with 90% chance to ignite stacking Burn.',
  'ability.mage_frost_ward.name': 'Frost Ward',
  'ability.mage_frost_ward.desc': 'Raises a Frost Barrier shield and Chills enemy (+0.6s attack delay).',
  'ability.mage_ley_mend.name': 'Ley Mend',
  'ability.mage_ley_mend.desc': 'Channels ley energy to heal 28% Max HP + Ley Bloom HoT.',
  'ability.vanguard_bulwark.name': 'Vanguard Bulwark',
  'ability.vanguard_bulwark.desc': 'Lv 20 Vanguard: Restores 20% HP and raises Vanguard Aegis (+40 Shield, +22 Armor, +20% Block, Stun Immune).',
  'ability.executioner_guillotine.name': 'Executioner Guillotine',
  'ability.executioner_guillotine.desc': 'Lv 20 Executioner: Devastating 2.2x physical cleave that guarantees Bleed.',
  'ability.pyromancer_cinder_nova.name': 'Cinder Nova',
  'ability.pyromancer_cinder_nova.desc': 'Lv 20 Pyromancer: Seething 2.1x fire blast that guarantees stacking Burn.',
  'ability.arcanist_ley_surge.name': 'Arcanist Ley Surge',
  'ability.arcanist_ley_surge.desc': 'Lv 20 Arcanist: 1.4x arcane lance granting Ley Surge (+18% Dmg, +10% Crit) and exposing target.',
  'ability.enemy_tusk_gore.name': 'Tusk Gore',
  'ability.enemy_tusk_gore.desc': 'Ferocious tusk strike that tears open bleeding wounds.',
  'ability.enemy_briar_volley.name': 'Briar Volley',
  'ability.enemy_briar_volley.desc': 'Thorn-tipped shafts coated in mire toxin.',
  'ability.enemy_ley_pulse.name': 'Fractured Ley Pulse',
  'ability.enemy_ley_pulse.desc': 'Unstable arcane burst that weakens magical defenses.',
  'ability.enemy_shield_breaker.name': 'Cragbreaker Slam',
  'ability.enemy_shield_breaker.desc': 'Crushing overhead blow capable of stunning careless foes.',
  'ability.enemy_molten_slam.name': 'Slagheart Eruption',
  'ability.enemy_molten_slam.desc': 'Superheated anvil slam igniting the arena and hardening molten armor.',

  // Status Effects
  'status.bleed.name': 'Bleed',
  'status.stunned.name': 'Stunned',
  'status.battle_fervor.name': 'Battle Fervor',
  'status.regeneration.name': 'Regeneration',
  'status.arcane_vulnerability.name': 'Arcane Vulnerability',
  'status.burn.name': 'Burn',
  'status.frost_barrier.name': 'Frost Barrier',
  'status.chilled.name': 'Chilled',
  'status.ley_bloom.name': 'Ley Bloom',
  'status.stone_guard.name': 'Stone Guard',
  'status.adaptable_surge.name': 'Adaptive Surge',
  'status.slag_poison.name': 'Briar Toxin',
  'status.molten_armor.name': 'Molten Armor',
  'status.vanguard_aegis.name': 'Vanguard Aegis',
  'status.ley_surge.name': 'Ley Surge',

  // Enemies & Bosses
  'enemy.forest_boar.name': 'Thornback Boar',
  'enemy.briar_bowman.name': 'Briarwood Poacher',
  'enemy.ley_wisp.name': 'Fractured Ley Wisp',
  'enemy.ironcrag_marauder.name': 'Ironcrag Marauder',
  'enemy.slagheart_forgemaster.name': 'Slagheart Forgemaster',

  // Sunken Smeltery Dungeon
  'dungeon.sunken_smeltery.name': 'The Sunken Smeltery',
  'dungeon.sunken_smeltery.room.gate': 'Smeltery Gatehouse',
  'dungeon.sunken_smeltery.room.armory_shortcut': 'Collapsed Armory (Shortcut & Chest)',
  'dungeon.sunken_smeltery.room.flooded_vault': 'Flooded Ore Vault (Elite Guard)',
  'dungeon.sunken_smeltery.room.embers_shrine': 'Brazier Shrine (Rest & Mend)',
  'dungeon.sunken_smeltery.room.sanctum': "Forgemaster's Crucible (Boss)",
  'dungeon.sunken_smeltery.edge.armory': 'Take Armory Shortcut (Wisp + Chest)',
  'dungeon.sunken_smeltery.edge.vault': 'Delve Flooded Vault (Elite + Shrine)',
  'dungeon.sunken_smeltery.edge.shrine': 'Rest at Brazier Shrine',
  'dungeon.sunken_smeltery.edge.sanctum': "Enter Forgemaster's Crucible",

  // Anchor NPCs & Branching Dialogues
  'npc.quartermaster_bren.name': 'Quartermaster Bren',
  'npc.quartermaster_bren.title': 'Oakhaven Crown Outfitter',
  'npc.elder_torin.name': 'Watch-Elder Torin',
  'npc.elder_torin.title': 'Ironcrag Warden & Master Smelter',

  'dialogue.bren.root':
    'Supply trains from the Capital run thin with The Runewild pulsing beyond the rim. Keep your pack light and your vault locked, traveler.',
  'dialogue.bren.choice.accept_provisioning': '[Quest] Accept "Oakhaven Provisioning"',
  'dialogue.bren.choice.valeri_seal': '[Valeri] Present Crown Charter Seal (+25 Rep, +20g)',
  'dialogue.bren.choice.mage_supplies': '[Mage] Ask about ley-foci & arcane wards',
  'dialogue.bren.choice.craft_counsel': '[Smithing Lv 3] Discuss alloy quality ceilings',
  'dialogue.bren.choice.back': 'Back to topics',
  'dialogue.bren.choice.leave': 'Step away from the counter',
  'dialogue.bren.quest_started':
    'Good. Bring four birch logs, four copper ore, and forge a copper shortsword—my anvil and smelter schematics are open to you.',
  'dialogue.bren.valeri_stipend':
    'A stamped Crown writ! Take this twenty-gold stipend and my commendation to the Valerian ledger.',
  'dialogue.bren.mage_counsel':
    'Mages cannot bear shields or iron mail—lean on Frost Ward, Apprentice Wands, and hearth rations when delving Ironcrag.',
  'dialogue.bren.craft_counsel':
    'Upgrade your Anvil Forge and equip Copper or Bronze tools. A Dweorg smith can even coax an alloy one tier higher—never past its metal limit.',

  'dialogue.torin.root':
    'Stay sharp past this ridge. Briar poachers and Ironcrag marauders watch the road, and Slagheart holds The Sunken Smeltery below.',
  'dialogue.torin.choice.accept_cull': '[Quest] Accept "Ironcrag Ridge Cull"',
  'dialogue.torin.choice.accept_smeltery': '[Quest] Accept "Into the Sunken Smeltery"',
  'dialogue.torin.choice.dweorg_kin': '[Dweorg] Strike iron-salute with Torin (+25 Rep, Hearth Ration)',
  'dialogue.torin.choice.smeltery_cleared': 'Report Slagheart defeated and the Smeltery reclaimed',
  'dialogue.torin.choice.back': 'Back to Torin',
  'dialogue.torin.choice.leave': 'Return to the ridge watch',
  'dialogue.torin.cull_started':
    'Thin out three Briarwood Poachers and two Ironcrag Marauders on the crags. Watch your durability—bank surplus ingots in Oakhaven first.',
  'dialogue.torin.smeltery_started':
    'Roast two Hearth Rations before descending, then break Slagheart in his Crucible. Reclaiming that forge opens Kaeldrin lore on The Runewild.',
  'dialogue.torin.dweorg_kin':
    'Stone remembers stone, cousin! Take a hot ration for the deep tunnels and hold your Stone Form when the marauders swing.',
  'dialogue.torin.after_smeltery':
    'The Crucible runs clean again, yet the fractured ley-lattice hums louder from The Runewild Threshold. Kaeldrin owes you a debt.',

  // Playable Quests (M7)
  'quest.oakhaven_provisioning.name': 'Oakhaven Provisioning',
  'quest.oakhaven_provisioning.desc':
    'Gather birch timber and copper ore in Oakhaven Reach, then smelt and forge a Copper Shortsword for Quartermaster Bren.',
  'quest.ironcrag_cull.name': 'Ironcrag Ridge Cull',
  'quest.ironcrag_cull.desc':
    'Venture into the perilous Ironcrag Foothills to defeat Briarwood Poachers and Ironcrag Marauders.',
  'quest.sunken_smeltery.name': 'Into the Sunken Smeltery',
  'quest.sunken_smeltery.desc':
    'Cook Hearth Rations for survival, descend into The Sunken Smeltery, defeat Slagheart the Forgemaster, and clear the dungeon.',

  // M11 Navigation & Shell UI Strings
  'ui.brand.title': 'Runewild',
  'ui.nav.skills': 'Skills',
  'ui.nav.combat': 'Combat',
  'ui.nav.workshop': 'Workshop',
  'ui.nav.inventory': 'Inventory',
  'ui.nav.character': 'Character',
  'ui.nav.more': 'More',
  'ui.nav.quests': 'Quests & NPCs',
  'ui.nav.lore': 'Lore Codex',
  'ui.nav.map': 'World Map',
  'ui.nav.factions': 'Factions',
  'ui.nav.achievements': 'Achievements',
  'ui.nav.stats': 'Statistics',
  'ui.nav.settings': 'Settings',

  // M11 5-Step Onboarding Tour
  'onboarding.badge': 'Quick Start Guide',
  'onboarding.skip': 'Skip Tour',
  'onboarding.back': 'Back',
  'onboarding.next': 'Next Step',
  'onboarding.finish': 'Start Playing',
  'onboarding.step1.title': 'Skills & Active Training',
  'onboarding.step1.body':
    'Pick any skill such as Woodcutting and press Train on Chop Birch Timber. Your character trains automatically in real time and offline, building Skill levels, Mastery, and unlocking Passive Slots as you grow.',
  'onboarding.step1.cta': 'Start Chop Birch Timber',
  'onboarding.step2.title': 'Workshop & Crafting Chains',
  'onboarding.step2.body':
    'Build global Workshop Stations (Stone Smelter, Anvil Forge, Hearth Kitchen) once per account to smelt Copper through Steel, forge tools and armor, and explore the interactive Crafting DAG Viewer.',
  'onboarding.step2.cta': 'Preview Workshop',
  'onboarding.step3.title': 'Combat, Zones & Auto-Eat',
  'onboarding.step3.body':
    'Oakhaven Reach is a Safe zone with zero death penalties. Ironcrag Foothills and The Sunken Smeltery are Perilous—pack Hearth Rations, configure Auto-Eat, and fire slotted abilities (keys 1-4 on PC).',
  'onboarding.step3.cta': 'Preview Combat',
  'onboarding.step4.title': 'Inventory, 40-Slot Cap & Shared Bank',
  'onboarding.step4.body':
    'Materials and consumables stack infinitely by tier. Your Carried Bag holds 40 at-risk slots, while your Shared Account Bank protects items across all characters and death. Use Auto-Equip & Bulk Sell to stay tidy.',
  'onboarding.step4.cta': 'Preview Inventory',
  'onboarding.step5.title': 'Quests, Objectives & Offline Saves',
  'onboarding.step5.body':
    'Tap the Objective Strip to visit Anchor NPCs, accept quests, and claim rewards. Your progress auto-saves locally to dual atomic slots (with RW1 export/import) and catches up offline for up to 48 hours.',
  'onboarding.step5.cta': 'Open Quests Journal',

  // M11 First-Use Contextual Tips
  'tip.skills':
    'Tip: Unlock Passive Slots (0/5) by raising Total Skill Levels, advancing Class Levels, or completing Main Story quests so multiple activities run concurrently.',
  'tip.workshop':
    'Tip: Stations built in the Workshop unlock permanently for every character on your account. Switch to Crafting DAG to trace any material chain.',
  'tip.combat':
    'Tip: Melee beats Ranged, Ranged beats Magic, and Magic beats Melee (+25% dmg / +15% acc). Set your Auto-Eat threshold before entering Ironcrag.',
  'tip.inventory':
    'Tip: Lock favorite gear to shield it from Bulk Sell/Salvage. Deposit valuable bars and gold into the death-safe Shared Account Bank.',
  'tip.character':
    'Tip: At Class Level 20, specialize into a permanent Subclass or Respec between Warrior and Mage whenever out of combat.',

  // M11 Settings & Accessibility
  'settings.title': 'Settings & Preferences',
  'settings.audio.title': 'Audio & Synthesized SFX',
  'settings.haptics.title': 'Haptics & Notifications',
  'settings.gameplay.title': 'Gameplay, Autosave & Automation',
  'settings.a11y.title': 'Accessibility',
  'settings.saves.title': 'Local Saves, Export & Import',
  'settings.onboarding.replay': 'Replay 5-Step Onboarding Tour',
  'settings.dev.title': 'Developer Tools',

  // M12 Crash & Save Recovery UI
  'recovery.crash.title': 'Runewild Encountered a Display Error',
  'recovery.crash.subtitle':
    'Your simulation saves are protected in dual atomic slots. Choose an action below to recover cleanly.',
  'recovery.save.title': 'Save Data Recovery Required',
  'recovery.save.subtitle':
    'Stored save data could not be hydrated cleanly. You can load the backup slot, export the raw save payload, or start fresh.',
  'recovery.action.retry': 'Retry Launch',
  'recovery.action.backup': 'Load Backup Slot',
  'recovery.action.export': 'Export Raw Save Data',
  'recovery.action.reset': 'Reset to New Save',

  // Mega-Batch 1 Generated Strings (Materials, Items, Tools, Stations, Skills, Actions, Milestones, Passives, Recipes)
  ...EXPANDED_MATERIAL_STRINGS,
  ...MEGA_BATCH_1_ITEM_STRINGS,
  ...EXPANDED_STATION_STRINGS,
  ...MEGA_BATCH_1_SKILL_STRINGS,
  ...MEGA_BATCH_1_RECIPE_STRINGS,

  // Mega-Batch 2 Generated Strings (116 Skills, 10 Stations, 62 Items/Tools, 44 Recipes)
  ...MEGA_BATCH_2_ITEM_STRINGS,
  ...MEGA_BATCH_2_RECIPE_STRINGS,
  ...MEGA_BATCH_2_AMC_STRINGS,
  ...MEGA_BATCH_2_RSS_STRINGS,

  // Part 3A Generated Strings (8 Races, 18 Classes, 36 Subclasses, 11 Resources, 15 Statuses, 116 Abilities)
  ...PART3A_STRINGS,

  // Part 3B Endgame Strings (3 Endgame Items, 3 Endgame Recipes, 6 World Events)
  ...PART3B_STRINGS,

  // Part 4A World, Factions, Lore, Quests, NPCs, Class Master & Expanded Abilities
  ...PART4A_STRINGS,

  // Part 4B Infinite Frontier Chapter 3 Handoff
  'quest.beyond_the_pale.name': 'Beyond the Pale (Chapter 3)',
  'quest.beyond_the_pale.desc':
    'Chart the Runewild Threshold and Umbra Reach to stabilize the outer ley-beacons and open the Procedural Infinite Frontier.',

  // v0.7.0 Equipment Sets, Items & Recipes
  ...SET_STRINGS,

  // v0.8.0 Generated Action Passives & Class Trial Quests
  ...GENERATED_PASSIVE_STRINGS,
  ...CLASS_TRIAL_QUEST_STRINGS,

  // v0.9.0 Complete T1–T12 Gathering & Processing Ladders + Tool Belt T12
  ...T12_STRINGS,

  // v1.0.0 Enemies (520), Dungeons/Raids (45 + 6), Consumables (504), Quests (210)
  ...V100_ENEMY_STRINGS,
  ...V100_DUNGEON_STRINGS,
  ...V100_CONSUMABLE_STRINGS,
  ...V100_QUEST_STRINGS,
};

