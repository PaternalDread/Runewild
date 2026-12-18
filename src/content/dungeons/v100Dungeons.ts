// Runewild v1.0.0 — 45 New Branching Dungeons (Total = 50 Dungeons) + 6 Multi-Phase 4–8 Party Raids.
// Tiered pacing metadata:
// - T1–T3: 'short' (10–30m = 6,000–18,000 ticks)
// - T4–T7: 'medium' (30–90m = 18,000–54,000 ticks)
// - T8–T12: 'long' (~2h = 72,000 ticks)
// Clean tier-free names, acyclic branching room DAGs (0 cycles), checkpoints, lockouts, and BiS reward tables.

import type { ContentId, DungeonDef, StringTable } from '../../types/schema';
import { V100_ENEMY_IDS_BY_REGION } from '../enemies/v100Enemies';
import { TIER_LEVEL_BANDS } from '../../sim/v100Formulas';

export const V100_DUNGEON_STRINGS: StringTable = {};
export const V100_DUNGEONS: DungeonDef[] = [];

interface DungeonBlueprint {
  slug: string;
  name: string;
  regionId: ContentId;
  tier: number;
  isRaid?: boolean;
}

// 45 Dungeons + 6 Raids = 51 new instances (plus 5 existing = 50 Dungeons + 6 Raids = 56 total!)
const BLUEPRINTS: readonly DungeonBlueprint[] = [
  // T1–T3 Short Dungeons (15)
  { slug: 'briar_warren', name: 'Briarroot Warren', regionId: 'oakhaven_reach', tier: 1 },
  { slug: 'moss_crypt', name: 'Mossveil Crypt', regionId: 'oakhaven_reach', tier: 1 },
  { slug: 'old_mill_cellars', name: 'Sunken Mill Cellars', regionId: 'oakhaven_reach', tier: 1 },
  { slug: 'slag_quarry', name: 'Slagstone Quarry', regionId: 'ironcrag_foothills', tier: 1 },
  { slug: 'cinder_shaft', name: 'Cindervein Shaft', regionId: 'ironcrag_foothills', tier: 2 },
  { slug: 'iron_redoubt', name: 'Broken Iron Redoubt', regionId: 'ironcrag_foothills', tier: 2 },
  { slug: 'ley_watchtower', name: 'Fractured Watchtower', regionId: 'runewild_threshold', tier: 2 },
  { slug: 'prism_hollow', name: 'Prismshard Hollow', regionId: 'runewild_threshold', tier: 2 },
  { slug: 'wild_sanctuary', name: 'Overgrown Sanctuary', regionId: 'runewild_threshold', tier: 3 },
  { slug: 'crown_catacombs', name: 'Crownlands Catacombs', regionId: 'valerion_crownlands', tier: 3 },
  { slug: 'sunroad_bastion', name: 'Sunroad Bastion', regionId: 'valerion_crownlands', tier: 3 },
  { slug: 'gilded_vaults', name: 'Gilded Tax Vaults', regionId: 'valerion_crownlands', tier: 3 },
  { slug: 'bramble_barrows', name: 'Bramble Barrows', regionId: 'hearthmeadow', tier: 3 },
  { slug: 'fallow_abbey', name: 'Fallowfield Abbey', regionId: 'hearthmeadow', tier: 3 },
  { slug: 'orchard_depths', name: 'Rootbound Orchard Depths', regionId: 'hearthmeadow', tier: 3 },

  // T4–T7 Medium Dungeons (16)
  { slug: 'sylvan_reliquary', name: 'Sylvan Reliquary', regionId: 'eldrath_canopy', tier: 4 },
  { slug: 'moonbough_spire', name: 'Moonbough Spire', regionId: 'eldrath_canopy', tier: 4 },
  { slug: 'elder_roots', name: 'Labyrinth of Elder Roots', regionId: 'eldrath_canopy', tier: 4 },
  { slug: 'anvil_halls', name: 'Halls of the First Anvil', regionId: 'khaz_dweorg_hold', tier: 5 },
  { slug: 'mithril_vault', name: 'Deepdelve Mithril Vault', regionId: 'khaz_dweorg_hold', tier: 5 },
  { slug: 'faultline_chasms', name: 'Faultline Chasms', regionId: 'khaz_dweorg_hold', tier: 5 },
  { slug: 'sunken_galleon', name: 'Grave of the Sunken Armada', regionId: 'nereid_shoals', tier: 5 },
  { slug: 'coral_labyrinth', name: 'Coral Labyrinth', regionId: 'nereid_shoals', tier: 6 },
  { slug: 'tempest_lighthouse', name: 'Tempest Spire Lighthouse', regionId: 'nereid_shoals', tier: 6 },
  { slug: 'abyssal_trench', name: 'Nereid Abyssal Trench', regionId: 'nereid_shoals', tier: 6 },
  { slug: 'gearworks_core', name: 'Clockwork Foundry Core', regionId: 'cogspire_enclave', tier: 6 },
  { slug: 'voltaic_conduit', name: 'Voltaic Conduit', regionId: 'cogspire_enclave', tier: 7 },
  { slug: 'chrono_archive', name: 'Chronometric Archive', regionId: 'cogspire_enclave', tier: 7 },
  { slug: 'aether_pendulum', name: 'Hall of the Aether Pendulum', regionId: 'cogspire_enclave', tier: 7 },
  { slug: 'mycelial_depths', name: 'Mycelial Depths', regionId: 'fanghollow', tier: 7 },
  { slug: 'venom_hive', name: 'Chitinous Venom Hive', regionId: 'fanghollow', tier: 7 },

  // T8–T12 Long Dungeons (14)
  { slug: 'plague_ossuary', name: 'Plagueborn Ossuary', regionId: 'fanghollow', tier: 8 },
  { slug: 'crimson_crucible', name: 'Crimson Crucible', regionId: 'krag_gor_wastes', tier: 8 },
  { slug: 'bloodiron_citadel', name: 'Bloodiron Citadel', regionId: 'krag_gor_wastes', tier: 8 },
  { slug: 'scourge_arena', name: 'Arena of the Scourge', regionId: 'krag_gor_wastes', tier: 9 },
  { slug: 'dread_bastion', name: 'Dreadspire Bastion', regionId: 'krag_gor_wastes', tier: 9 },
  { slug: 'caldera_maw', name: 'Maw of the Caldera', regionId: 'pyrepeak', tier: 9 },
  { slug: 'obsidian_aerie', name: 'Obsidian Drake Aerie', regionId: 'pyrepeak', tier: 10 },
  { slug: 'magma_forges', name: 'Primordial Magma Forges', regionId: 'pyrepeak', tier: 10 },
  { slug: 'solar_sanctum', name: 'Ashen Solar Sanctum', regionId: 'pyrepeak', tier: 10 },
  { slug: 'eclipse_bastion', name: 'Eclipse Bastion', regionId: 'umbra_reach', tier: 11 },
  { slug: 'astral_observatory', name: 'Shattered Astral Observatory', regionId: 'umbra_reach', tier: 11 },
  { slug: 'void_cathedral', name: 'Cathedral of the Void', regionId: 'umbra_reach', tier: 11 },
  { slug: 'ley_convergence', name: 'Seventh Seal Convergence', regionId: 'umbra_reach', tier: 12 },
  { slug: 'worldstone_heart', name: 'Heart of the Worldstone', regionId: 'umbra_reach', tier: 12 },

  // 6 Dedicated 4–8 Party Raids (multi-boss phases, BiS loot tables)
  { slug: 'raid_iron_citadel', name: 'Siege of the Iron Citadel', regionId: 'khaz_dweorg_hold', tier: 5, isRaid: true },
  { slug: 'raid_maelstrom_throne', name: 'Throne of the Maelstrom', regionId: 'nereid_shoals', tier: 7, isRaid: true },
  { slug: 'raid_blight_nexus', name: 'The Blightborn Nexus', regionId: 'fanghollow', tier: 8, isRaid: true },
  { slug: 'raid_crimson_stronghold', name: 'Stronghold of the Crimson Pact', regionId: 'krag_gor_wastes', tier: 10, isRaid: true },
  { slug: 'raid_pyrepeak_caldera', name: 'Ascent of Pyrepeak Caldera', regionId: 'pyrepeak', tier: 11, isRaid: true },
  { slug: 'raid_eternal_rift', name: 'The Eternal Runewild Rift', regionId: 'umbra_reach', tier: 12, isRaid: true },
];

for (let i = 0; i < BLUEPRINTS.length; i++) {
  const bp = BLUEPRINTS[i];
  const id: ContentId = bp.isRaid ? bp.slug : `dungeon_${bp.slug}`;
  const [minLv, maxLv] = TIER_LEVEL_BANDS[bp.tier] ?? [1, 30];
  const recLevel = Math.round((minLv + maxLv) / 2);

  const regionEnemies = V100_ENEMY_IDS_BY_REGION[bp.regionId] ?? [];
  const trashId = regionEnemies[(i * 3) % Math.max(1, regionEnemies.length)] ?? 'enemy_ironcrag_marauder';
  const eliteId = regionEnemies[Math.min(regionEnemies.length - 1, 25 + (i % 10))] ?? 'enemy_deep_automaton';
  const boss1Id = regionEnemies[Math.max(0, regionEnemies.length - 3)] ?? 'boss_slagheart_forgemaster';
  const boss2Id = regionEnemies[Math.max(0, regionEnemies.length - 2)] ?? 'boss_blight_broodmother';
  const boss3Id = regionEnemies[Math.max(0, regionEnemies.length - 1)] ?? 'boss_void_archon_malrik';

  const pacingTier: 'short' | 'medium' | 'long' =
    bp.tier <= 3 ? 'short' : bp.tier <= 7 ? 'medium' : 'long';
  const targetDurationTicks =
    pacingTier === 'short'
      ? 6000 + bp.tier * 3600 // 9,600–16,800 ticks (16–28m)
      : pacingTier === 'medium'
        ? 18000 + (bp.tier - 3) * 8000 // 26,000–50,000 ticks (43–83m)
        : 72000; // ~2h

  const entry = `room_${bp.slug}_entry`;
  const left = `room_${bp.slug}_vault`;
  const right = `room_${bp.slug}_shrine`;
  const midBoss = `room_${bp.slug}_ward`;
  const boss = `room_${bp.slug}_boss`;

  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.name`] = bp.name;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.room.entry`] = `${bp.name} Approach`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.room.vault`] = `Guarded Reliquary`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.room.shrine`] = `Wayfarer Checkpoint Shrine`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.room.ward`] = `Inner Sanctum Vanguard`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.room.boss`] = bp.isRaid ? `Raid Apex Chamber` : `Sanctum Boss Chamber`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.edge.vault`] = `Breach the Reliquary (Elite + Loot)`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.edge.shrine`] = `Secure Checkpoint Shrine (Rest)`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.edge.ward`] = `Advance to Inner Vanguard`;
  V100_DUNGEON_STRINGS[`dungeon.${bp.slug}.edge.boss`] = `Challenge the Final Boss`;

  const rooms: DungeonDef['rooms'] = {
    [entry]: {
      id: entry,
      nameKey: `dungeon.${bp.slug}.room.entry`,
      kind: 'combat',
      enemyIds: [trashId],
    },
    [left]: {
      id: left,
      nameKey: `dungeon.${bp.slug}.room.vault`,
      kind: 'elite',
      enemyIds: [eliteId],
      lootTableId: `lt_v100_tier_${bp.tier}`,
    },
    [right]: {
      id: right,
      nameKey: `dungeon.${bp.slug}.room.shrine`,
      kind: 'rest',
    },
    [boss]: {
      id: boss,
      nameKey: `dungeon.${bp.slug}.room.boss`,
      kind: 'boss',
      enemyIds: bp.isRaid ? [boss1Id, boss2Id, boss3Id] : [boss3Id],
    },
  };

  const edges: DungeonDef['edges'] = [
    { fromRoomId: entry, toRoomId: left, labelKey: `dungeon.${bp.slug}.edge.vault` },
    { fromRoomId: entry, toRoomId: right, labelKey: `dungeon.${bp.slug}.edge.shrine` },
  ];

  if (bp.isRaid) {
    rooms[midBoss] = {
      id: midBoss,
      nameKey: `dungeon.${bp.slug}.room.ward`,
      kind: 'elite',
      enemyIds: [boss1Id],
      lootTableId: `lt_v100_tier_${bp.tier}`,
    };
    edges.push(
      { fromRoomId: left, toRoomId: midBoss, labelKey: `dungeon.${bp.slug}.edge.ward` },
      { fromRoomId: right, toRoomId: midBoss, labelKey: `dungeon.${bp.slug}.edge.ward` },
      { fromRoomId: midBoss, toRoomId: boss, labelKey: `dungeon.${bp.slug}.edge.boss` }
    );
  } else {
    edges.push(
      { fromRoomId: left, toRoomId: boss, labelKey: `dungeon.${bp.slug}.edge.boss` },
      { fromRoomId: right, toRoomId: boss, labelKey: `dungeon.${bp.slug}.edge.boss` }
    );
  }

  V100_DUNGEONS.push({
    id,
    nameKey: `dungeon.${bp.slug}.name`,
    regionId: bp.regionId,
    recommendedLevel: recLevel,
    entryRoomId: entry,
    bossRoomId: boss,
    rooms,
    edges,
    completionRewardTableId: `lt_v100_tier_${bp.tier}`,
    tierIndex: bp.tier,
    pacingTier,
    targetDurationTicks,
    isRaid: Boolean(bp.isRaid),
    minPartySize: bp.isRaid ? 4 : 1,
    maxPartySize: 8,
    lockoutTicks: bp.isRaid ? 72000 : 0,
    bossSequenceIds: bp.isRaid ? [boss1Id, boss2Id, boss3Id] : [boss3Id],
  });
}
