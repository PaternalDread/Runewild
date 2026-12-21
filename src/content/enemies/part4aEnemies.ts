import type { BossDef, ContentId, EnemyDef, LootTableDef } from '../../types/schema';

export const PART4A_LOOT_TABLES: LootTableDef[] = [
  {
    id: 'lt_crownlands_brigand',
    fixedDrops: [{ itemId: 'item_copper_ore', minQty: 1, maxQty: 2, tierRange: ['common', 'common'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_hearth_ration', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 55 },
      { itemId: 'item_copper_blade', minQty: 1, maxQty: 1, tierRange: ['common', 'uncommon'], weightOrChance: 35 },
      { itemId: 'item_valerian_amulet', minQty: 1, maxQty: 1, tierRange: ['common', 'rare'], weightOrChance: 10 },
    ],
    rollCount: 2,
    goldRange: [12, 26],
  },
  {
    id: 'lt_canopy_stalker',
    fixedDrops: [{ itemId: 'item_birch_sap', minQty: 1, maxQty: 2, tierRange: ['common', 'common'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_oak_log', minQty: 1, maxQty: 3, tierRange: ['common', 'uncommon'], weightOrChance: 50 },
      { itemId: 'item_birch_tonic', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 35 },
      { itemId: 'item_runic_talisman', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 15 },
    ],
    rollCount: 2,
    goldRange: [20, 42],
  },
  {
    id: 'lt_deep_automaton',
    fixedDrops: [{ itemId: 'item_iron_ore', minQty: 2, maxQty: 3, tierRange: ['common', 'uncommon'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_iron_ingot', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 50 },
      { itemId: 'item_iron_boots', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 35 },
      { itemId: 'item_dweorg_forge_ring', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 15 },
    ],
    rollCount: 2,
    goldRange: [32, 60],
  },
  {
    id: 'lt_shoal_leviathan',
    fixedDrops: [{ itemId: 'item_birch_tonic', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_valerian_amulet', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 45 },
      { itemId: 'item_runic_talisman', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 45 },
      { itemId: 'item_class_change_rune', minQty: 1, maxQty: 1, tierRange: ['rare', 'rare'], weightOrChance: 10 },
    ],
    rollCount: 2,
    goldRange: [40, 75],
  },
  {
    id: 'lt_blight_husk',
    fixedDrops: [{ itemId: 'item_slag_cinder', minQty: 2, maxQty: 4, tierRange: ['common', 'uncommon'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_iron_ingot', minQty: 2, maxQty: 3, tierRange: ['uncommon', 'rare'], weightOrChance: 50 },
      { itemId: 'item_steel_ingot', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 40 },
      { itemId: 'item_class_change_rune', minQty: 1, maxQty: 1, tierRange: ['rare', 'rare'], weightOrChance: 10 },
    ],
    rollCount: 2,
    goldRange: [55, 98],
  },
  {
    id: 'lt_ashclaw_reaver',
    fixedDrops: [{ itemId: 'item_steel_ingot', minQty: 1, maxQty: 2, tierRange: ['common', 'uncommon'], weightOrChance: 1 }],
    rollingDrops: [
      { itemId: 'item_steel_longsword', minQty: 1, maxQty: 1, tierRange: ['uncommon', 'rare'], weightOrChance: 45 },
      { itemId: 'item_iron_cuirass', minQty: 1, maxQty: 1, tierRange: ['rare', 'epic'], weightOrChance: 45 },
      { itemId: 'item_class_change_rune', minQty: 1, maxQty: 1, tierRange: ['rare', 'rare'], weightOrChance: 10 },
    ],
    rollCount: 2,
    goldRange: [75, 130],
  },
  {
    id: 'lt_anchor_boss',
    fixedDrops: [
      { itemId: 'item_steel_ingot', minQty: 2, maxQty: 4, tierRange: ['uncommon', 'rare'], weightOrChance: 1 },
      { itemId: 'item_hearth_ration', minQty: 2, maxQty: 3, tierRange: ['uncommon', 'uncommon'], weightOrChance: 1 },
    ],
    rollingDrops: [
      { itemId: 'item_steel_longsword', minQty: 1, maxQty: 1, tierRange: ['rare', 'epic'], weightOrChance: 35 },
      { itemId: 'item_runeforged_blade', minQty: 1, maxQty: 1, tierRange: ['rare', 'epic'], weightOrChance: 25 },
      { itemId: 'item_class_change_rune', minQty: 1, maxQty: 1, tierRange: ['rare', 'rare'], weightOrChance: 40 },
    ],
    rollCount: 2,
    goldRange: [110, 220],
  },
];

function mkEnemy(
  id: ContentId,
  level: number,
  tier: EnemyDef['tier'],
  style: EnemyDef['combatStyle'],
  maxHp: number,
  lootTableId: ContentId,
  factionId: ContentId,
  abilityId: ContentId,
  attackIntervalTicks = 18
): EnemyDef {
  return {
    id,
    nameKey: `enemy.${id.replace(/^enemy_/, '')}.name`,
    imageKey: id,
    tier,
    isInstancedBoss: tier === 'boss' || tier === 'world_boss',
    isElite: tier === 'elite',
    combatStyle: style,
    level,
    maxHp,
    attackIntervalTicks,
    stats: {
      attack: Math.round(level * 1.45),
      strength: Math.round(level * 1.5),
      defense: Math.round(level * 1.25),
      armor: Math.round(level * 1.2),
      magicPower: style === 'magic' ? Math.round(level * 1.7) : Math.round(level * 0.5),
      accuracy: Math.round(level * 1.35),
      evasion: Math.round(level * 0.75),
      critChancePct: Math.min(25, 5 + Math.floor(level / 4)),
    },
    resistances:
      style === 'magic'
        ? { arcane: 20, physical: 5 }
        : style === 'ranged'
          ? { poison: 15, physical: 10 }
          : { physical: 15, fire: 10 },
    abilities: [{ abilityId, hiddenCooldownTicks: 60 }],
    lootTableId,
    xpReward: Math.round(35 + level * 14),
    classXpReward: Math.round(20 + level * 8),
    factionId,
  };
}

function mkBoss(
  id: ContentId,
  level: number,
  style: EnemyDef['combatStyle'],
  maxHp: number,
  factionId: ContentId,
  baseAbility: ContentId,
  phaseAbility: ContentId
): BossDef {
  return {
    ...mkEnemy(id, level, 'boss', style, maxHp, 'lt_anchor_boss', factionId, baseAbility, 18),
    isInstancedBoss: true,
    isElite: false,
    nameKey: `enemy.${id.replace(/^boss_/, '')}.name`,
    bossStyle: 'phase_based',
    statCheckReq: {
      minEffectivePower: Math.round(level * 1.3),
      minEffectiveDefense: Math.round(level * 1.0),
    },
    phases: [
      {
        hpThresholdPct: 60,
        unlockAbilityIds: [phaseAbility],
        arenaModifiers: [{ stat: 'damagePct', op: 'add', value: 15 }],
      },
      {
        hpThresholdPct: 25,
        unlockAbilityIds: [phaseAbility],
        arenaModifiers: [{ stat: 'armor', op: 'add', value: 18 }],
      },
    ],
  };
}

export const PART4A_ENEMIES: (EnemyDef | BossDef)[] = [
  mkEnemy('enemy_crownlands_brigand', 8, 'common', 'melee', 140, 'lt_crownlands_brigand', 'valerian_crown', 'ab_enemy_shield_breaker'),
  mkEnemy('enemy_meadow_boar_alpha', 12, 'common', 'melee', 215, 'lt_crownlands_brigand', 'golden_ledger', 'ab_enemy_tusk_gore'),
  mkEnemy('enemy_canopy_stalker', 18, 'common', 'ranged', 320, 'lt_canopy_stalker', 'verdant_circle', 'ab_enemy_briar_volley'),
  mkEnemy('enemy_deep_automaton', 24, 'elite', 'melee', 480, 'lt_deep_automaton', 'ironhearth_guild', 'ab_enemy_shield_breaker'),
  mkEnemy('enemy_shoal_leviathan', 30, 'elite', 'magic', 640, 'lt_shoal_leviathan', 'tidebound_concord', 'ab_enemy_ley_pulse', 12),
  mkEnemy('enemy_clockwork_sentinel', 36, 'elite', 'ranged', 810, 'lt_deep_automaton', 'clockwork_collegium', 'ab_enemy_briar_volley'),
  mkEnemy('enemy_blight_husk', 44, 'elite', 'melee', 1050, 'lt_blight_husk', 'blightborn_swarm', 'ab_enemy_tusk_gore'),
  mkEnemy('enemy_ashclaw_reaver', 52, 'elite', 'melee', 1320, 'lt_ashclaw_reaver', 'ashclaw_vanguard', 'ab_enemy_shield_breaker'),
  mkEnemy('enemy_obsidian_wyrmling', 64, 'elite', 'magic', 1750, 'lt_ashclaw_reaver', 'obsidian_drakeflight', 'ab_enemy_molten_slam', 12),
  mkEnemy('enemy_umbral_acolyte', 76, 'elite', 'magic', 2250, 'lt_blight_husk', 'crimson_pact', 'ab_enemy_ley_pulse', 12),
  mkBoss('boss_thornqueen_sylva', 26, 'magic', 1100, 'verdant_circle', 'ab_enemy_briar_volley', 'ab_enemy_ley_pulse'),
  mkBoss('boss_runeforge_colossus', 38, 'melee', 1850, 'ironhearth_guild', 'ab_enemy_shield_breaker', 'ab_enemy_molten_slam'),
  mkBoss('boss_blight_broodmother', 54, 'melee', 2950, 'blightborn_swarm', 'ab_enemy_tusk_gore', 'ab_enemy_briar_volley'),
  mkBoss('boss_cinderwing_tyrant', 72, 'magic', 4400, 'obsidian_drakeflight', 'ab_enemy_molten_slam', 'ab_enemy_ley_pulse'),
  mkBoss('boss_void_archon_malrik', 88, 'magic', 6200, 'crimson_pact', 'ab_enemy_ley_pulse', 'ab_enemy_molten_slam'),
];

export const PART4A_ENEMY_NAMES: Record<string, string> = {
  'enemy.crownlands_brigand.name': 'Crownlands Highwayman',
  'enemy.meadow_boar_alpha.name': 'Meadow Tusker Alpha',
  'enemy.canopy_stalker.name': 'Eldrath Canopy Stalker',
  'enemy.deep_automaton.name': 'Runed Deep Automaton',
  'enemy.shoal_leviathan.name': 'Shoal Leviathan',
  'enemy.clockwork_sentinel.name': 'Cogspire Sentinel',
  'enemy.blight_husk.name': 'Blightborn Spore-Husk',
  'enemy.ashclaw_reaver.name': 'Ashclaw Cinder-Reaver',
  'enemy.obsidian_wyrmling.name': 'Obsidian Pyre-Wyrmling',
  'enemy.umbral_acolyte.name': 'Crimson Umbral Acolyte',
  'enemy.thornqueen_sylva.name': 'Thornqueen Sylva',
  'enemy.runeforge_colossus.name': 'Runeforge Colossus',
  'enemy.blight_broodmother.name': 'Blight Broodmother',
  'enemy.cinderwing_tyrant.name': 'Ignaroth Cinderwing',
  'enemy.void_archon_malrik.name': 'Void Archon Malrik',
};
