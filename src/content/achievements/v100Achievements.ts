import type { ContentId } from '../../types/schema';

export type AchievementCategory =
  | 'Progression'
  | 'Combat'
  | 'Dungeons & Raids'
  | 'Crafting & Gathering'
  | 'Economy'
  | 'Exploration'
  | 'Rebirth & Legacy';

export interface AchievementDef {
  id: ContentId;
  category: AchievementCategory;
  name: string;
  description: string;
  accountXpReward: number;
  titleReward?: string;
  targetValue: number;
  metric:
    | 'account_level'
    | 'max_skill_level'
    | 'skills_lv100'
    | 'skills_lv500'
    | 'unlocked_classes'
    | 'total_kills'
    | 'boss_kills'
    | 'dungeon_clears'
    | 'raid_clears'
    | 'infinite_floor'
    | 'items_crafted'
    | 'stations_built'
    | 'gold_total'
    | 'bank_slots'
    | 'regions_discovered'
    | 'frontier_expansions'
    | 'quests_completed'
    | 'lore_discovered'
    | 'prestige_count'
    | 'paragon_rebirth'
    | 'world_tier'
    | 'sets_collected';
}

export const V100_ACHIEVEMENTS: readonly AchievementDef[] = [
  // Progression (12)
  { id: 'ach_first_harvest', category: 'Progression', name: 'First Footsteps', description: 'Reach Account Level 2.', accountXpReward: 50, targetValue: 2, metric: 'account_level' },
  { id: 'ach_prog_acc_10', category: 'Progression', name: 'Seasoned Wayfarer', description: 'Reach Account Level 10.', accountXpReward: 150, targetValue: 10, metric: 'account_level' },
  { id: 'ach_prog_acc_25', category: 'Progression', name: 'Chartered Champion', description: 'Reach Account Level 25.', accountXpReward: 350, titleReward: 'Chartered Champion', targetValue: 25, metric: 'account_level' },
  { id: 'ach_prog_acc_50', category: 'Progression', name: 'Highwarden of Kaeldrin', description: 'Reach Account Level 50.', accountXpReward: 750, titleReward: 'Highwarden', targetValue: 50, metric: 'account_level' },
  { id: 'ach_prog_acc_100', category: 'Progression', name: 'Centurion Paragon', description: 'Reach Account Level 100.', accountXpReward: 1800, titleReward: 'Centurion Paragon', targetValue: 100, metric: 'account_level' },
  { id: 'ach_prog_skill_50', category: 'Progression', name: 'Adept Specialist', description: 'Train any skill to Level 50.', accountXpReward: 120, targetValue: 50, metric: 'max_skill_level' },
  { id: 'ach_prog_skill_100', category: 'Progression', name: 'Master of Craft', description: 'Train any skill to Level 100.', accountXpReward: 300, targetValue: 100, metric: 'max_skill_level' },
  { id: 'ach_prog_skill_250', category: 'Progression', name: 'Grandmaster Savant', description: 'Train any skill to Level 250.', accountXpReward: 900, targetValue: 250, metric: 'max_skill_level' },
  { id: 'ach_prog_skill_500', category: 'Progression', name: 'Apex Pinnacle', description: 'Train any skill to the Level 500 cap.', accountXpReward: 2500, titleReward: 'Apex Sovereign', targetValue: 500, metric: 'max_skill_level' },
  { id: 'ach_prog_21_100', category: 'Progression', name: 'Polymath of Seven Paths', description: 'Bring 21 skills to Level 100+.', accountXpReward: 600, targetValue: 21, metric: 'skills_lv100' },
  { id: 'ach_prog_70_100', category: 'Progression', name: 'Master of Seventy Disciplines', description: 'Bring 70 skills to Level 100+.', accountXpReward: 1500, targetValue: 70, metric: 'skills_lv100' },
  { id: 'ach_classes_5', category: 'Progression', name: 'Order of Seven Banners', description: 'Unlock 7 playable classes on your account.', accountXpReward: 300, targetValue: 7, metric: 'unlocked_classes' },

  // Combat (10)
  { id: 'ach_combat_kills_25', category: 'Combat', name: 'Road Warden', description: 'Defeat 25 enemies in combat.', accountXpReward: 80, targetValue: 25, metric: 'total_kills' },
  { id: 'ach_combat_kills_250', category: 'Combat', name: 'Frontier Slayer', description: 'Defeat 250 enemies in combat.', accountXpReward: 250, targetValue: 250, metric: 'total_kills' },
  { id: 'ach_combat_kills_1000', category: 'Combat', name: 'Thousandfold Blade', description: 'Defeat 1,000 enemies in combat.', accountXpReward: 600, titleReward: 'Thousandfold Blade', targetValue: 1000, metric: 'total_kills' },
  { id: 'ach_combat_kills_10000', category: 'Combat', name: 'Scourge of the Wilds', description: 'Defeat 10,000 enemies in combat.', accountXpReward: 1600, titleReward: 'Wilds Scourge', targetValue: 10000, metric: 'total_kills' },
  { id: 'ach_combat_boss_1', category: 'Combat', name: 'Boss Breaker', description: 'Defeat your first Boss or World Boss.', accountXpReward: 150, targetValue: 1, metric: 'boss_kills' },
  { id: 'ach_combat_boss_10', category: 'Combat', name: 'Giant Killer', description: 'Defeat 10 Bosses or World Bosses.', accountXpReward: 400, targetValue: 10, metric: 'boss_kills' },
  { id: 'ach_combat_boss_50', category: 'Combat', name: 'Tyrant Bane', description: 'Defeat 50 Bosses or World Bosses.', accountXpReward: 900, titleReward: 'Tyrant Bane', targetValue: 50, metric: 'boss_kills' },
  { id: 'ach_combat_boss_250', category: 'Combat', name: 'Sovereign Hunter', description: 'Defeat 250 Bosses or World Bosses.', accountXpReward: 2000, targetValue: 250, metric: 'boss_kills' },
  { id: 'ach_combat_classes_10', category: 'Combat', name: 'Guild of Ten Arms', description: 'Unlock 10 playable classes.', accountXpReward: 650, targetValue: 10, metric: 'unlocked_classes' },
  { id: 'ach_combat_classes_20', category: 'Combat', name: 'Grandmaster of All Orders', description: 'Unlock all 20 playable classes.', accountXpReward: 1800, titleReward: 'Grandmaster of Orders', targetValue: 20, metric: 'unlocked_classes' },

  // Dungeons & Raids (10)
  { id: 'ach_dung_clear_1', category: 'Dungeons & Raids', name: 'Delver Initiate', description: 'Clear 1 dungeon run.', accountXpReward: 150, targetValue: 1, metric: 'dungeon_clears' },
  { id: 'ach_dung_clear_10', category: 'Dungeons & Raids', name: 'Vault Raider', description: 'Clear 10 dungeon runs.', accountXpReward: 450, targetValue: 10, metric: 'dungeon_clears' },
  { id: 'ach_dung_clear_50', category: 'Dungeons & Raids', name: 'Catacomb Conqueror', description: 'Clear 50 dungeon runs.', accountXpReward: 1100, titleReward: 'Catacomb Conqueror', targetValue: 50, metric: 'dungeon_clears' },
  { id: 'ach_dung_clear_100', category: 'Dungeons & Raids', name: 'Master of Fifty Strongholds', description: 'Clear 100 dungeon runs.', accountXpReward: 2200, targetValue: 100, metric: 'dungeon_clears' },
  { id: 'ach_raid_clear_1', category: 'Dungeons & Raids', name: 'Vanguard Raid Victor', description: 'Conquer a 4–8 member Party Raid.', accountXpReward: 500, titleReward: 'Raid Victor', targetValue: 1, metric: 'raid_clears' },
  { id: 'ach_raid_clear_6', category: 'Dungeons & Raids', name: 'Sixfold Raid Sovereign', description: 'Complete 6 Party Raid clears.', accountXpReward: 1800, titleReward: 'Raid Sovereign', targetValue: 6, metric: 'raid_clears' },
  { id: 'ach_inf_floor_5', category: 'Dungeons & Raids', name: 'Into the Endless Deep', description: 'Reach Floor 5 of the Infinite Dungeon.', accountXpReward: 200, targetValue: 5, metric: 'infinite_floor' },
  { id: 'ach_inf_floor_25', category: 'Dungeons & Raids', name: 'Abyssal Walker', description: 'Reach Floor 25 of the Infinite Dungeon.', accountXpReward: 650, targetValue: 25, metric: 'infinite_floor' },
  { id: 'ach_inf_floor_60', category: 'Dungeons & Raids', name: 'Rift Delver', description: 'Reach Floor 60 of the Infinite Dungeon.', accountXpReward: 1400, targetValue: 60, metric: 'infinite_floor' },
  { id: 'ach_inf_floor_120', category: 'Dungeons & Raids', name: 'Eternal Floorbreaker', description: 'Reach Floor 120 of the Infinite Dungeon.', accountXpReward: 3000, titleReward: 'Eternal Floorbreaker', targetValue: 120, metric: 'infinite_floor' },

  // Crafting & Gathering (10)
  { id: 'ach_stations_3', category: 'Crafting & Gathering', name: 'Master Workshop', description: 'Build 3 Workshop stations.', accountXpReward: 180, targetValue: 3, metric: 'stations_built' },
  { id: 'ach_stations_10', category: 'Crafting & Gathering', name: 'Guild Foundry', description: 'Build 10 Workshop stations.', accountXpReward: 500, targetValue: 10, metric: 'stations_built' },
  { id: 'ach_stations_22', category: 'Crafting & Gathering', name: 'Grand Citadel Workshop', description: 'Build all 22 Workshop stations.', accountXpReward: 1600, titleReward: 'Grand Artificer', targetValue: 22, metric: 'stations_built' },
  { id: 'ach_craft_25', category: 'Crafting & Gathering', name: 'Apprentice Crafter', description: 'Complete 25 crafting cycles.', accountXpReward: 100, targetValue: 25, metric: 'items_crafted' },
  { id: 'ach_craft_250', category: 'Crafting & Gathering', name: 'Journeyman Artisan', description: 'Complete 250 crafting cycles.', accountXpReward: 350, targetValue: 250, metric: 'items_crafted' },
  { id: 'ach_craft_2500', category: 'Crafting & Gathering', name: 'Runesmith Luminary', description: 'Complete 2,500 crafting cycles.', accountXpReward: 1000, titleReward: 'Runesmith Luminary', targetValue: 2500, metric: 'items_crafted' },
  { id: 'ach_craft_10000', category: 'Crafting & Gathering', name: 'Worldstone Forgelord', description: 'Complete 10,000 crafting cycles.', accountXpReward: 2400, targetValue: 10000, metric: 'items_crafted' },
  { id: 'ach_sets_3', category: 'Crafting & Gathering', name: 'Armory Collector', description: 'Discover 3 equipment set pieces.', accountXpReward: 200, targetValue: 3, metric: 'sets_collected' },
  { id: 'ach_sets_25', category: 'Crafting & Gathering', name: 'Regalia Archivist', description: 'Discover 25 equipment set pieces.', accountXpReward: 750, targetValue: 25, metric: 'sets_collected' },
  { id: 'ach_skills_150_100', category: 'Crafting & Gathering', name: 'Omniscient Artisan', description: 'Bring all 150 skills to Level 100+.', accountXpReward: 3500, titleReward: 'Omniscient Artisan', targetValue: 150, metric: 'skills_lv100' },

  // Economy (10)
  { id: 'ach_econ_gold_500', category: 'Economy', name: 'Merchant Pouch', description: 'Hold 500 liquid gold across bag and bank.', accountXpReward: 80, targetValue: 500, metric: 'gold_total' },
  { id: 'ach_econ_gold_5000', category: 'Economy', name: 'Chartered Treasury', description: 'Hold 5,000 liquid gold across bag and bank.', accountXpReward: 250, targetValue: 5000, metric: 'gold_total' },
  { id: 'ach_econ_gold_50000', category: 'Economy', name: 'Golden Ledger Magnate', description: 'Hold 50,000 liquid gold across bag and bank.', accountXpReward: 750, titleReward: 'Ledger Magnate', targetValue: 50000, metric: 'gold_total' },
  { id: 'ach_econ_gold_250000', category: 'Economy', name: 'Crown Financier', description: 'Hold 250,000 liquid gold across bag and bank.', accountXpReward: 1500, targetValue: 250000, metric: 'gold_total' },
  { id: 'ach_econ_gold_1000000', category: 'Economy', name: 'Sovereign Mint', description: 'Hold 1,000,000 liquid gold across bag and bank.', accountXpReward: 3000, titleReward: 'Sovereign Mint', targetValue: 1000000, metric: 'gold_total' },
  { id: 'ach_econ_bank_60', category: 'Economy', name: 'Vault Expansion', description: 'Expand Shared Bank to 60 slots.', accountXpReward: 120, targetValue: 60, metric: 'bank_slots' },
  { id: 'ach_econ_bank_100', category: 'Economy', name: 'Guild Strongroom', description: 'Expand Shared Bank to 100 slots.', accountXpReward: 350, targetValue: 100, metric: 'bank_slots' },
  { id: 'ach_econ_bank_200', category: 'Economy', name: 'Grand Counting Vault', description: 'Expand Shared Bank to 200 slots.', accountXpReward: 900, targetValue: 200, metric: 'bank_slots' },
  { id: 'ach_econ_bank_300', category: 'Economy', name: 'Citadel Treasury', description: 'Expand Shared Bank to 300 slots.', accountXpReward: 1600, targetValue: 300, metric: 'bank_slots' },
  { id: 'ach_econ_bank_500', category: 'Economy', name: 'Infinite Coffer', description: 'Expand Shared Bank to 500 slots.', accountXpReward: 2800, targetValue: 500, metric: 'bank_slots' },

  // Exploration (10)
  { id: 'ach_explore_regions_3', category: 'Exploration', name: 'Wayfarer of Kaeldrin', description: 'Discover 3 anchor or frontier regions.', accountXpReward: 120, targetValue: 3, metric: 'regions_discovered' },
  { id: 'ach_explore_regions_all', category: 'Exploration', name: 'Atlas Cartographer', description: 'Discover all 13 Anchor Regions.', accountXpReward: 650, titleReward: 'Atlas Cartographer', targetValue: 13, metric: 'regions_discovered' },
  { id: 'ach_explore_frontier_1', category: 'Exploration', name: 'Beyond the Threshold', description: 'Expand into your first Procedural Frontier sector.', accountXpReward: 250, targetValue: 1, metric: 'frontier_expansions' },
  { id: 'ach_explore_frontier_5', category: 'Exploration', name: 'Frontier Pioneer', description: 'Chart 5 Procedural Frontier sectors.', accountXpReward: 700, targetValue: 5, metric: 'frontier_expansions' },
  { id: 'ach_explore_frontier_15', category: 'Exploration', name: 'Rimland Pathfinder', description: 'Chart 15 Procedural Frontier sectors.', accountXpReward: 1500, titleReward: 'Rimland Pathfinder', targetValue: 15, metric: 'frontier_expansions' },
  { id: 'ach_quests_5', category: 'Exploration', name: 'Oathkeeper', description: 'Complete 5 quests.', accountXpReward: 150, targetValue: 5, metric: 'quests_completed' },
  { id: 'ach_quests_25', category: 'Exploration', name: 'Chronicler of Ten Realms', description: 'Complete 25 quests.', accountXpReward: 550, targetValue: 25, metric: 'quests_completed' },
  { id: 'ach_quests_100', category: 'Exploration', name: 'Living Legend', description: 'Complete 100 quests.', accountXpReward: 1600, titleReward: 'Living Legend', targetValue: 100, metric: 'quests_completed' },
  { id: 'ach_lore_10', category: 'Exploration', name: 'Rune Archivist', description: 'Discover 20 Lore Codex entries.', accountXpReward: 220, targetValue: 20, metric: 'lore_discovered' },
  { id: 'ach_lore_30', category: 'Exploration', name: 'Keeper of the First Lattice', description: 'Discover 30 Lore Codex entries.', accountXpReward: 800, titleReward: 'Lattice Keeper', targetValue: 30, metric: 'lore_discovered' },

  // Rebirth & Legacy (10)
  { id: 'ach_endgame_prestige', category: 'Rebirth & Legacy', name: 'First Awakening', description: 'Complete your first Account-Wide Rebirth.', accountXpReward: 600, titleReward: 'Awakened', targetValue: 1, metric: 'prestige_count' },
  { id: 'ach_rebirth_3', category: 'Rebirth & Legacy', name: 'Thrice Reborn', description: 'Complete 3 Account-Wide Rebirths.', accountXpReward: 1400, targetValue: 3, metric: 'prestige_count' },
  { id: 'ach_rebirth_5', category: 'Rebirth & Legacy', name: 'Fivefold Heirloom Keeper', description: 'Complete 5 Account-Wide Rebirths (Max Heirloom Vault).', accountXpReward: 2500, titleReward: 'Heirloom Sovereign', targetValue: 5, metric: 'prestige_count' },
  { id: 'ach_rebirth_paragon', category: 'Rebirth & Legacy', name: 'True Paragon of Kaeldrin', description: 'Complete a Tier 3 True Paragon Rebirth (150/150 Lv 100+).', accountXpReward: 5000, titleReward: 'True Paragon', targetValue: 1, metric: 'paragon_rebirth' },
  { id: 'ach_endgame_wt2', category: 'Rebirth & Legacy', name: 'World Tier Ascendant', description: 'Unlock World Tier 2.', accountXpReward: 200, targetValue: 2, metric: 'world_tier' },
  { id: 'ach_wt_4', category: 'Rebirth & Legacy', name: 'Runewild Tempest', description: 'Unlock World Tier 4.', accountXpReward: 700, targetValue: 4, metric: 'world_tier' },
  { id: 'ach_wt_7', category: 'Rebirth & Legacy', name: 'Astral Vanguard', description: 'Unlock World Tier 7.', accountXpReward: 1500, targetValue: 7, metric: 'world_tier' },
  { id: 'ach_wt_10', category: 'Rebirth & Legacy', name: 'Sovereign of World Tier X', description: 'Unlock World Tier 10.', accountXpReward: 3500, titleReward: 'World Tier Sovereign', targetValue: 10, metric: 'world_tier' },
  { id: 'ach_endgame_anchor_spine', category: 'Rebirth & Legacy', name: 'Anchor Spine Conqueror', description: 'Clear 5 Anchor Dungeons and reach World Tier 2.', accountXpReward: 400, targetValue: 5, metric: 'dungeon_clears' },
  { id: 'ach_skills_150_500', category: 'Rebirth & Legacy', name: 'Eternal Apex', description: 'Reach Level 500 in 10 different skills.', accountXpReward: 4000, titleReward: 'Eternal Apex', targetValue: 10, metric: 'skills_lv500' },
];
