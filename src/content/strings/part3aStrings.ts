import type { StringTable } from '../../types/schema';

function buildAbilityStrings(
  entries: ReadonlyArray<readonly [string, string, string]>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, name, desc] of entries) {
    const key = id.replace(/^ab_/, '');
    out[`ability.${key}.name`] = name;
    out[`ability.${key}.desc`] = desc;
  }
  return out;
}

export const PART3A_STRINGS: StringTable = {
  // 8 Part 3A Races
  'race.sylvani.name': 'Sylvani',
  'race.sylvani.lore':
    'Canopy-dwellers of the elder boughs—agile bowyers, star-readers, and wardens of living ley-lines.',
  'race.sylvani.passive.long_lived': 'Long-Lived (-15% XP Loss on Death)',
  'race.sylvani.passive.natural_attunement': 'Natural Attunement (+1 Free Passive Slot)',
  'race.sylvani.passive.night_vision': 'Night Vision (+12% Accuracy in Dark & Dungeons)',

  'race.gruum.name': 'Gruum',
  'race.gruum.lore':
    'Fierce highland clans forged by hard iron and harsh winters—relentless shock-troops and fearless hunters.',
  'race.gruum.passive.bloodlust': 'Bloodlust (Heal 6% Max HP on Enemy Kill)',
  'race.gruum.passive.pain_resistance': 'Pain Resistance (-20% Damage Taken Below 20% HP)',
  'race.gruum.passive.warrior_spirit': 'Warrior Spirit (Reroll Below-Average Damage Variance)',

  'race.lumen.name': 'Lumen',
  'race.lumen.lore':
    'Quick-witted hearthfolk and caravan factors—uncanny bargainers blessed with improbable fortune.',
  'race.lumen.passive.halfling_luck': 'Halfling Luck (+10% Crit, +10% Evasion, +10% Drop Luck, +10% Crafting QS)',
  'race.lumen.passive.small_stature': 'Small Stature (+12% Evasion, Cannot Equip Heavy Armor)',
  'race.lumen.passive.second_breakfast': 'Second Breakfast (+25% Healing From Food)',

  'race.lycanth.name': 'Lycanth',
  'race.lycanth.lore':
    'Shapeshifting frontier trackers bound to ancient pack oaths—keen of scent and ferocious in close quarters.',
  'race.lycanth.passive.scent': 'Scent (+15% Hunting, Tracking & Herbalism Efficiency)',
  'race.lycanth.passive.pack_bond': 'Pack Bond (+25% Summon & Companion Damage)',
  'race.lycanth.passive.predators_instinct': "Predator's Instinct (+8% Rare Node Discovery)",

  'race.drakoni.name': 'Drakoni',
  'race.drakoni.lore':
    'Scaled scions of primordial wyrms—commanding innate elemental affinity and proud draconic bearing.',
  'race.drakoni.passive.elemental_blood': 'Elemental Blood (+25% Chosen Element Resist & +10% Damage)',
  'race.drakoni.passive.scale_armor': 'Scale Armor (Natural Armor Scaling With Constitution)',
  'race.drakoni.passive.dragonspeech': 'Dragonspeech (+10% Intimidation & Lore Affinity)',

  'race.vaelborn.name': 'Vaelborn',
  'race.vaelborn.lore':
    'Rift-touched exiles carrying resonant sigils of the Seventh Seal—scholars of forbidden arcs and shadows.',
  'race.vaelborn.passive.darkvision': 'Darkvision (+10% Accuracy in Dark & Dungeons)',
  'race.vaelborn.passive.vaelborn_resist': 'Planar Ward (+20% Chosen Fire or Shadow Resistance)',
  'race.vaelborn.passive.rift_affinity': 'Rift Affinity (-20% Dark & Pact Ability Cooldowns)',

  'race.ironbound.name': 'Ironbound',
  'race.ironbound.lore':
    'Rune-animated constructs awakened from elder foundries—unyielding frames powered by modular cores.',
  'race.ironbound.passive.tireless': 'Tireless (Immune to Poison & Exhaustion)',
  'race.ironbound.passive.repair_self': 'Repair Self (Restores HP Using Metal Bars or Stone)',
  'race.ironbound.passive.modular_frame': 'Modular Frame (Plating, Servo, or Arcane Core Attunement)',

  'race.pelagic.name': 'Pelagic',
  'race.pelagic.lore':
    'Tide-born navigators and abyssal divers of the outer reefs—masters of current, cordage, and harpoon.',
  'race.pelagic.passive.amphibious': 'Amphibious (+5 Constitution & Underwater Mastery)',
  'race.pelagic.passive.sea_legs': 'Sea Legs (-40% Ship & Storm Hazard Damage)',
  'race.pelagic.passive.depth_hunter': 'Depth Hunter (+15% Ranged Damage vs Aquatic Foes)',

  // 18 Part 3A Classes
  'class.guardian.name': 'Guardian',
  'class.berserker.name': 'Berserker',
  'class.paladin.name': 'Paladin',
  'class.monk.name': 'Monk',
  'class.duelist.name': 'Duelist',
  'class.ranger.name': 'Ranger',
  'class.marksman.name': 'Marksman',
  'class.lancer.name': 'Lancer',
  'class.warlock.name': 'Warlock',
  'class.necromancer.name': 'Necromancer',
  'class.cleric.name': 'Cleric',
  'class.druid.name': 'Druid',
  'class.shaman.name': 'Shaman',
  'class.spellblade.name': 'Spellblade',
  'class.beastmaster.name': 'Beastmaster',
  'class.bard.name': 'Bard',
  'class.artificer.name': 'Artificer',
  'class.assassin.name': 'Assassin',

  // 36 Part 3A Subclasses
  'subclass.bastion.name': 'Bastion',
  'subclass.bastion.desc': 'Immovable shield fortress maximizing Armor, Block, and damage absorption.',
  'subclass.crusader.name': 'Crusader',
  'subclass.crusader.desc': 'Shield-striking vanguard turning defensive resolve into radiant retaliation.',
  'subclass.bloodletter.name': 'Bloodletter',
  'subclass.bloodletter.desc': 'Frenzied cutter stacking vicious bleeds and crimson siphon strikes.',
  'subclass.reaver.name': 'Reaver',
  'subclass.reaver.desc': 'Two-handed juggernaut crushing foes with raw strength and critical cleaves.',
  'subclass.templar.name': 'Templar',
  'subclass.templar.desc': 'Zealous oath-blade channeling Faith into searing holy lances.',
  'subclass.justiciar.name': 'Justiciar',
  'subclass.justiciar.desc': 'Sanctified protector raising radiant wards and restorative auras.',
  'subclass.way_of_the_fist.name': 'Way of the Fist',
  'subclass.way_of_the_fist.desc': 'Relentless martial artist weaving blinding unarmed crit flurries.',
  'subclass.way_of_the_mountain.name': 'Way of the Mountain',
  'subclass.way_of_the_mountain.desc': 'Centered stone-body adept shrugging off blows with iron poise.',
  'subclass.swashbuckler.name': 'Swashbuckler',
  'subclass.swashbuckler.desc': 'Daring blade-dancer thriving on evasion, momentum, and lethal ripostes.',
  'subclass.swordmaster.name': 'Swordmaster',
  'subclass.swordmaster.desc': 'Peerless fencing virtuoso striking with surgical accuracy and speed.',
  'subclass.sharpshooter.name': 'Sharpshooter',
  'subclass.sharpshooter.desc': 'Dead-eye longbow sniper landing devastating precision heartseekers.',
  'subclass.windrunner.name': 'Windrunner',
  'subclass.windrunner.desc': 'Fleet woodland skirmisher unleashing rapid wind-borne arrow volleys.',
  'subclass.siege_marksman.name': 'Siege Marksman',
  'subclass.siege_marksman.desc': 'Heavy arbalest gunner punching straight through plate with explosive bolts.',
  'subclass.skirmisher.name': 'Skirmisher',
  'subclass.skirmisher.desc': 'Mobile marksman peppering targets with swift flash-salvos and traps.',
  'subclass.dragoon.name': 'Dragoon',
  'subclass.dragoon.desc': 'Sky-leaping spearman plunging from above with devastating polearm strikes.',
  'subclass.sentinel.name': 'Sentinel',
  'subclass.sentinel.desc': 'Phalanx polearm guardian holding the line with sweeping halberd wards.',
  'subclass.demonologist.name': 'Demonologist',
  'subclass.demonologist.desc': 'Pact-binder summoning abyssal fiends to overwhelm foes with hellfire.',
  'subclass.hexblade.name': 'Hexblade',
  'subclass.hexblade.desc': 'Cursed-edge pact caster blending dark curses with lethal martial strikes.',
  'subclass.bone_lord.name': 'Bone Lord',
  'subclass.bone_lord.desc': 'Grave commander marshaling skeletal legions and bone bastions.',
  'subclass.reaper.name': 'Reaper',
  'subclass.reaper.desc': 'Soul-harvesting dread mage reaping weakened foes with necrotic scythes.',
  'subclass.priest.name': 'Priest',
  'subclass.priest.desc': 'Devout healer pouring radiant grace into sustained mending and shields.',
  'subclass.warpriest.name': 'Warpriest',
  'subclass.warpriest.desc': 'Armored battle-cleric smiting foes with dawn-lit maces and prayer.',
  'subclass.shapeshifter.name': 'Shapeshifter',
  'subclass.shapeshifter.desc': 'Primal skin-changer mauling enemies with savage beast-form fury.',
  'subclass.grove_warden.name': 'Grove Warden',
  'subclass.grove_warden.desc': 'Ancient forest steward weaving worldtree blooms and treant guardians.',
  'subclass.stormcaller.name': 'Stormcaller',
  'subclass.stormcaller.desc': 'Tempest channeler calling rolling thunderbolts and crackling arcs.',
  'subclass.ancestral.name': 'Ancestral',
  'subclass.ancestral.desc': 'Spirit-guide invoking ancestral wards, totems, and deep mending.',
  'subclass.runeblade.name': 'Runeblade',
  'subclass.runeblade.desc': 'Etched-steel duelist fusing melee slashes with volatile arcane surges.',
  'subclass.spellbreaker.name': 'Spellbreaker',
  'subclass.spellbreaker.desc': 'Antimagic vanguard shattering hostile wards and neutralizing casters.',
  'subclass.pack_leader.name': 'Pack Leader',
  'subclass.pack_leader.desc': 'Alpha commander empowering bonded beasts with coordinated pack howls.',
  'subclass.alpha.name': 'Alpha',
  'subclass.alpha.desc': 'Primal hunter lunging alongside apex companions for brutal takedowns.',
  'subclass.lorekeeper.name': 'Lorekeeper',
  'subclass.lorekeeper.desc': 'Master chronicler reciting sagas that bolster allies and unravel foes.',
  'subclass.virtuoso.name': 'Virtuoso',
  'subclass.virtuoso.desc': 'Peerless performer striking resonant crescendos and shattering chords.',
  'subclass.engineer.name': 'Engineer',
  'subclass.engineer.desc': 'Master machinist deploying heavy clockwork cannons and armored turrets.',
  'subclass.alchemist.name': 'Alchemist',
  'subclass.alchemist.desc': 'Transmutation savant brewing volatile flasks and grand restorative elixirs.',
  'subclass.nightblade.name': 'Nightblade',
  'subclass.nightblade.desc': 'Shadow-veiled killer emerging from smoke for catastrophic ambush crits.',
  'subclass.bounty_hunter.name': 'Bounty Hunter',
  'subclass.bounty_hunter.desc': 'Relentless tracker marking prey for inescapable precision executions.',

  // 11 Part 3A Resources
  'resource.rage.name': 'Rage',
  'resource.faith.name': 'Faith',
  'resource.chi.name': 'Chi',
  'resource.momentum.name': 'Momentum',
  'resource.focus.name': 'Focus',
  'resource.pact.name': 'Pact',
  'resource.blood.name': 'Blood',
  'resource.spirit.name': 'Spirit',
  'resource.bond.name': 'Bond',
  'resource.rhythm.name': 'Rhythm',
  'resource.charge.name': 'Charge',

  // 15 Part 3A Status Effects
  'status.verdant_step.name': 'Verdant Step',
  'status.battle_fury.name': 'Battle Fury',
  'status.lucky_dodge.name': 'Lucky Dodge',
  'status.feral_shift.name': 'Feral Shift',
  'status.vaelborn_pact.name': 'Vaelborn Pact',
  'status.overclock.name': 'Overclocked',
  'status.overclock_cooling.name': 'Cooling Vent',
  'status.tidal_call.name': 'Tidal Call',
  'status.bulwark_aegis.name': 'Bulwark Aegis',
  'status.shadow_curse.name': 'Shadow Curse',
  'status.holy_radiance.name': 'Holy Radiance',
  'status.hunter_mark.name': "Hunter's Mark",
  'status.storm_surge.name': 'Storm Surge',
  'status.bardic_tempo.name': 'Bardic Tempo',
  'status.summon_spirit.name': 'Bound Companion',

  // 116 Part 3A Abilities (8 Racial + 72 Class Core + 36 Subclass)
  ...buildAbilityStrings([
    // 8 Racial Signature Abilities
    ['ab_sylvani_verdant_step', 'Verdant Step', 'Slip through living canopy shadows (+18% Evasion, +10% Accuracy for 7s).'],
    ['ab_gruum_battle_fury', 'Battle Fury', 'Unleash clan rage (+50% Damage, -30% Armor for 7s).'],
    ['ab_lumen_lucky_dodge', 'Lucky Dodge', 'Once per combat: guarantee an evade against the next enemy strike.'],
    ['ab_lycanth_feral_shift', 'Feral Shift', 'Transform into primal beast form for 8s—unarmed claws & bite at blinding speed.'],
    ['ab_drakoni_breath_weapon', 'Breath Weapon', 'Once per combat: exhale draconic breath matching your chosen elemental bloodline.'],
    ['ab_vaelborn_pact', 'Rift Pact', 'Once per in-world day: sacrifice 15% HP for +40% Damage and +15% Crit for 12s.'],
    ['ab_ironbound_overclock', 'Overclock', 'Drive core output (+25% Damage, faster attacks for 6s), followed by brief cooling.'],
    ['ab_pelagic_tidal_call', 'Tidal Call', 'Summon rushing reef currents to strike, chill the foe, and mend 12% HP.'],

    // Guardian
    ['ab_guardian_aegis_slam', 'Aegis Slam', 'Heavy shield-edge bash dealing 1.35x physical damage with a 75% Stun chance.'],
    ['ab_guardian_iron_wall', 'Iron Wall', 'Lock shields to gain Bulwark Aegis (+45 Shield, +20 Armor, +18% Block).'],
    ['ab_guardian_taunting_roar', 'Taunting Roar', 'Bellow a challenge that shakes enemy guard and boosts Battle Fervor.'],
    ['ab_guardian_stalwart_vow', 'Stalwart Vow', 'Steady your breath to recover 24% Max HP and gain Regeneration.'],
    ['ab_bastion_fortress', 'Bastion Fortress', 'Lv 20 Bastion: Unbreakable shield stance restoring 22% HP with massive Bulwark Aegis.'],
    ['ab_crusader_judgement_bash', 'Judgement Bash', 'Lv 20 Crusader: Radiant 1.9x shield-strike that stuns and calls Holy Radiance.'],

    // Berserker
    ['ab_berserker_savage_hew', 'Savage Hew', 'Furious 1.65x slash tearing open stacking Bleed wounds.'],
    ['ab_berserker_blood_frenzy', 'Blood Frenzy', 'Enter ferocious momentum (+50% Damage at reduced Armor).'],
    ['ab_berserker_reckless_cleave', 'Reckless Cleave', 'All-out 1.85x physical cleave fueled by pure Rage.'],
    ['ab_berserker_crimson_roar', 'Crimson Roar', 'Channel combat bloodlust to restore 18% HP and trigger Battle Fervor.'],
    ['ab_bloodletter_exsanguinate', 'Exsanguinate', 'Lv 20 Bloodletter: Visceral 2.15x rend guaranteeing deep Bleed and 12% lifesteal.'],
    ['ab_reaver_skullsplitter', 'Skullsplitter', 'Lv 20 Reaver: Crushing 2.35x overhead blow built to shatter armored targets.'],

    // Paladin
    ['ab_paladin_smite', 'Radiant Smite', 'Channel Faith into a 1.55x holy strike blessed with Holy Radiance.'],
    ['ab_paladin_lay_of_light', 'Lay of Light', 'Invoke sacred grace to restore 28% Max HP and grant Regeneration.'],
    ['ab_paladin_shield_of_oaths', 'Shield of Oaths', 'Raise a sworn Bulwark Aegis absorbing incoming blows.'],
    ['ab_paladin_consecrate', 'Consecrate', 'Sanctify the battleground for 1.35x fire-holy damage and stacking Burn.'],
    ['ab_templar_solar_lance', 'Solar Lance', 'Lv 20 Templar: Blinding 2.2x sun-forged spear burning all in its path.'],
    ['ab_justiciar_sanctuary', 'Sanctuary', 'Lv 20 Justiciar: Restore 30% HP and raise an impervious Bulwark Aegis + Holy Radiance.'],

    // Monk
    ['ab_monk_palm_strike', 'Palm Strike', 'Focused 1.45x chi strike capable of stunning the target.'],
    ['ab_monk_flurry_blows', 'Flurry of Blows', 'Rapid 1.6x multi-hit combo accelerating rhythm and accuracy.'],
    ['ab_monk_inner_breath', 'Inner Breath', 'Harmonize chi to restore 22% Max HP and calm incoming wounds.'],
    ['ab_monk_iron_stance', 'Iron Stance', 'Root your footing in Stone Guard (+18 Armor, +15% Block).'],
    ['ab_way_of_the_fist_dragon_palm', 'Dragon Palm', 'Lv 20 Way of the Fist: Explosive 2.25x chi-infused strike shattering guard.'],
    ['ab_way_of_the_mountain_stillness', 'Mountain Stillness', 'Lv 20 Way of the Mountain: Restore 25% HP and fortify with Bulwark Aegis.'],

    // Duelist
    ['ab_duelist_riposte', 'Riposte', 'Counter-thrust for 1.55x physical damage with lethal precision.'],
    ['ab_duelist_feint_lunge', 'Feint Lunge', 'Deceptive 1.45x thrust exposing target defenses with Shadow Curse.'],
    ['ab_duelist_en_garde', 'En Garde', 'Assume an agile duelist stance (+18% Evasion, +10% Accuracy).'],
    ['ab_duelist_crimson_flourish', 'Crimson Flourish', 'Sweeping 1.7x rapier arc inflicting stacking Bleed.'],
    ['ab_swashbuckler_gambit', 'Swashbuckler Gambit', 'Lv 20 Swashbuckler: Daring 2.05x strike paired with Verdant Step evasion.'],
    ['ab_swordmaster_blade_dance', 'Blade Dance', 'Lv 20 Swordmaster: Blinding 2.3x flurry of flawless sword strikes.'],

    // Ranger
    ['ab_ranger_aimed_shot', 'Aimed Shot', 'Measured 1.6x arrow shot marking the target with Hunter\'s Mark.'],
    ['ab_ranger_briar_snare', 'Briar Snare', 'Thorn-bound volley dealing 1.35x nature damage and Chilling the enemy.'],
    ['ab_ranger_hawk_strike', 'Hawk Strike', 'Call a trained falcon companion to rake the foe for 1.5x damage.'],
    ['ab_ranger_wild_stride', 'Wild Stride', 'Weave through cover (+18% Evasion, +10% Accuracy) while catching breath.'],
    ['ab_sharpshooter_heartseeker', 'Heartseeker', 'Lv 20 Sharpshooter: Piercing 2.3x longbow shot against marked prey.'],
    ['ab_windrunner_gale_volley', 'Gale Volley', 'Lv 20 Windrunner: Swift 2.05x gale-driven arrow barrage chilling the target.'],

    // Marksman
    ['ab_marksman_heavy_bolt', 'Heavy Bolt', 'High-velocity 1.65x crossbow bolt punching straight through armor.'],
    ['ab_marksman_blast_quarrel', 'Blast Quarrel', 'Alchemical bolt exploding for 1.5x fire damage and stacking Burn.'],
    ['ab_marksman_lock_on', 'Lock On', 'Zero in sights to apply Hunter\'s Mark and boost critical precision.'],
    ['ab_marksman_shrapnel_mine', 'Shrapnel Mine', 'Detonate a barbed charge for 1.45x damage and stacking Bleed.'],
    ['ab_siege_marksman_ballista_shot', 'Ballista Shot', 'Lv 20 Siege Marksman: Devastating 2.4x heavy siege bolt.'],
    ['ab_skirmisher_flash_salvo', 'Flash Salvo', 'Lv 20 Skirmisher: Blinding 2.0x volley with a chance to Stun.'],

    // Lancer
    ['ab_lancer_piercing_thrust', 'Piercing Thrust', 'Extended 1.55x spear lunge inflicting Bleed.'],
    ['ab_lancer_javelin_toss', 'Javelin Toss', 'Hurl a weighted javelin for 1.5x damage and Hunter\'s Mark.'],
    ['ab_lancer_phalanx_brace', 'Phalanx Brace', 'Plant your haft to raise Bulwark Aegis and weather incoming blows.'],
    ['ab_lancer_skyward_dive', 'Skyward Dive', 'Vault high and slam down for 1.85x physical impact.'],
    ['ab_dragoon_meteor_lance', 'Meteor Lance', 'Lv 20 Dragoon: Blazing 2.3x aerial plunge igniting the target.'],
    ['ab_sentinel_halberd_ward', 'Halberd Ward', 'Lv 20 Sentinel: Sweeping 1.8x halberd arc raising Bulwark Aegis.'],

    // Warlock
    ['ab_warlock_eldritch_hex', 'Eldritch Hex', 'Unravel enemy defenses with 1.5x dark magic and Shadow Curse.'],
    ['ab_warlock_siphon_life', 'Siphon Life', 'Drain 1.35x shadow essence from the foe, restoring 16% Max HP.'],
    ['ab_warlock_imp_familiar', 'Summon Imp Familiar', 'Bind an abyssal imp to scorch foes for 1.45x fire damage + Bound Companion.'],
    ['ab_warlock_rift_torment', 'Rift Torment', 'Tear open a 1.75x planar fissure exposing Arcane Vulnerability.'],
    ['ab_demonologist_abyssal_fiend', 'Summon Abyssal Fiend', 'Lv 20 Demonologist: Unleash an abyssal fiend for 2.2x fire-shadow devastation.'],
    ['ab_hexblade_cursed_edge', 'Cursed Edge', 'Lv 20 Hexblade: Runic 2.15x dark strike deepening Shadow Curse.'],

    // Necromancer
    ['ab_necro_grave_bolt', 'Grave Bolt', 'Hurl a 1.5x necrotic bolt chilling and cursing the target.'],
    ['ab_necro_raise_skeleton', 'Raise Skeleton', 'Call a skeletal warrior to strike for 1.45x damage + Bound Companion.'],
    ['ab_necro_bone_armor', 'Bone Armor', 'Weave ossified plates into a protective Frost Barrier shield.'],
    ['ab_necro_soul_harvest', 'Soul Harvest', 'Reap 1.4x vital essence to heal 18% Max HP.'],
    ['ab_bone_lord_skeletal_legion', 'Skeletal Legion', 'Lv 20 Bone Lord: Summon a relentless skeletal host for 2.2x damage + Bound Companion.'],
    ['ab_reaper_death_scythe', 'Death Scythe', 'Lv 20 Reaper: Sweeping 2.3x shadow execution inflicting Shadow Curse.'],

    // Cleric
    ['ab_cleric_radiant_bolt', 'Radiant Bolt', 'Fire a 1.45x beam of dawnlight invoking Holy Radiance.'],
    ['ab_cleric_mending_prayer', 'Mending Prayer', 'Restore 30% Max HP and bless yourself with sustained Regeneration.'],
    ['ab_cleric_ward_of_dawn', 'Ward of Dawn', 'Envelop yourself in a radiant Bulwark Aegis shield.'],
    ['ab_cleric_purifying_flame', 'Purifying Flame', 'Scorch corruption for 1.55x fire damage and stacking Burn.'],
    ['ab_priest_divine_chorus', 'Divine Chorus', 'Lv 20 Priest: Heal 34% Max HP, grant Regeneration, and raise Holy Radiance.'],
    ['ab_warpriest_dawnbreaker', 'Dawnbreaker', 'Lv 20 Warpriest: Radiant 2.15x mace strike burning and stunning the foe.'],

    // Druid
    ['ab_druid_thorn_lash', 'Thorn Lash', 'Whip razor vines for 1.45x nature damage and Briar Toxin.'],
    ['ab_druid_grove_mend', 'Grove Mend', 'Draw living sap to heal 26% Max HP + Ley Bloom HoT.'],
    ['ab_druid_treant_call', 'Call Treant', 'Awaken an oak guardian to smash foes for 1.5x damage + Bound Companion.'],
    ['ab_druid_wild_aspect', 'Wild Aspect', 'Channel forest vigor for Battle Fervor and bark-hard resilience.'],
    ['ab_shapeshifter_dire_maul', 'Dire Maul', 'Lv 20 Shapeshifter: Savage 2.25x primal rend inflicting deep Bleed.'],
    ['ab_grove_warden_worldtree_bloom', 'Worldtree Bloom', 'Lv 20 Grove Warden: Heal 32% HP, raise Bulwark Aegis, and bloom Ley Bloom.'],

    // Shaman
    ['ab_shaman_lightning_jolt', 'Lightning Jolt', 'Crackling 1.55x storm bolt charging Storm Surge.'],
    ['ab_shaman_earth_totem', 'Earth Totem', 'Plant an earthen totem granting Stone Guard and 14% HP mend.'],
    ['ab_shaman_frost_shock', 'Frost Shock', 'Snap-freeze the foe for 1.4x ice damage and Chilled delay.'],
    ['ab_shaman_ancestral_storm', 'Ancestral Storm', 'Summon a spirit squall dealing 1.7x lightning damage + Storm Surge.'],
    ['ab_stormcaller_tempest', 'Call Tempest', 'Lv 20 Stormcaller: Cataclysmic 2.3x lightning strike fueling Storm Surge.'],
    ['ab_ancestral_spirit_ward', 'Ancestral Spirit Ward', 'Lv 20 Ancestral: Heal 28% HP and summon an ancestral guardian shield.'],

    // Spellblade
    ['ab_spellblade_rune_slash', 'Rune Slash', 'Arcane-channeled 1.55x blade strike applying Arcane Vulnerability.'],
    ['ab_spellblade_aether_guard', 'Aether Guard', 'Conjure a crystalline Frost Barrier and empower Ley Surge.'],
    ['ab_spellblade_blink_strike', 'Blink Strike', 'Phase through space for a swift 1.65x arcane-steel strike.'],
    ['ab_spellblade_overload_edge', 'Overload Edge', 'Detonate etched runes for 1.8x lightning-arcane damage.'],
    ['ab_runeblade_aether_cleave', 'Aether Cleave', 'Lv 20 Runeblade: Brilliant 2.25x ley-charged cleave exposing enemy wards.'],
    ['ab_spellbreaker_null_ward', 'Null Ward', 'Lv 20 Spellbreaker: Disruptive 1.85x strike granting Bulwark Aegis and Stun.'],

    // Beastmaster
    ['ab_beastmaster_pack_strike', 'Pack Strike', 'Command your bonded hound to lunge for 1.55x damage + Bound Companion.'],
    ['ab_beastmaster_lash_command', 'Lash Command', 'Coordinate a 1.5x flank strike inflicting Bleed and Hunter\'s Mark.'],
    ['ab_beastmaster_mend_companion', 'Mend Companion', 'Tend wounds to restore 22% Max HP and renew Bound Companion vigor.'],
    ['ab_beastmaster_stampede', 'Stampede', 'Unleash a thundering 1.8x beast charge capable of stunning.'],
    ['ab_pack_leader_howl', 'Alpha Howl', 'Lv 20 Pack Leader: Rally companions for 2.05x damage + Battle Fervor & Bound Companion.'],
    ['ab_alpha_apex_pounce', 'Apex Pounce', 'Lv 20 Alpha: Ferocious 2.3x synchronized takedown inflicting Bleed.'],

    // Bard
    ['ab_bard_discordant_chord', 'Discordant Chord', 'Strike a jarring 1.45x sonic note applying Shadow Curse.'],
    ['ab_bard_ballad_of_valor', 'Ballad of Valor', 'Inspire Bardic Tempo (+18% Damage, +10% Crit, +10% Accuracy).'],
    ['ab_bard_soothing_lullaby', 'Soothing Lullaby', 'Play a gentle cadence restoring 24% Max HP and Regeneration.'],
    ['ab_bard_crescendo', 'Crescendo', 'Build rhythm into a 1.75x resonant blast empowering Bardic Tempo.'],
    ['ab_lorekeeper_saga_of_kings', 'Saga of Kings', 'Lv 20 Lorekeeper: Recite ancient deeds granting Bardic Tempo, Holy Radiance, and 22% HP heal.'],
    ['ab_virtuoso_sonic_finale', 'Sonic Finale', 'Lv 20 Virtuoso: Shattering 2.25x grand finale chord with Stun chance.'],

    // Artificer
    ['ab_artificer_arc_bolt', 'Arc Bolt', 'Fire a 1.55x voltaic bolt charging Storm Surge.'],
    ['ab_artificer_clockwork_turret', 'Clockwork Turret', 'Deploy an automated firing turret for 1.5x damage + Bound Companion.'],
    ['ab_artificer_aether_tonic', 'Aether Tonic', 'Administer a distilled tonic restoring 24% Max HP and Shielding.'],
    ['ab_artificer_volatile_flask', 'Volatile Flask', 'Lob an alchemical bomb dealing 1.65x fire damage and stacking Burn.'],
    ['ab_engineer_automaton_cannon', 'Automaton Cannon', 'Lv 20 Engineer: Deploy a heavy clockwork cannon unleashing 2.25x ordnance.'],
    ['ab_alchemist_grand_elixir', 'Grand Elixir', 'Lv 20 Alchemist: Restore 34% Max HP, grant Regeneration, and raise Bulwark Aegis.'],

    // Assassin
    ['ab_assassin_shadow_stab', 'Shadow Stab', 'Lethal 1.65x dagger strike from the blind spot.'],
    ['ab_assassin_venom_coat', 'Venom Coat', 'Slash with poisoned steel for 1.45x damage and Briar Toxin.'],
    ['ab_assassin_smoke_vanish', 'Smoke Vanish', 'Drop a smoke canister gaining Verdant Step evasion (+18% Evasion).'],
    ['ab_assassin_eviscerate', 'Eviscerate', 'Expend Momentum for a vicious 1.9x physical finisher with Bleed.'],
    ['ab_nightblade_umbral_ambush', 'Umbral Ambush', 'Lv 20 Nightblade: Vanishing 2.35x shadow strike applying Shadow Curse.'],
    ['ab_bounty_hunter_marked_kill', 'Marked Kill', 'Lv 20 Bounty Hunter: Surgical 2.3x execution applying Hunter\'s Mark.'],
  ]),
};
