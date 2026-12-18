import type { ContentId, DungeonDef } from '../../types/schema';
import { V100_DUNGEONS } from './v100Dungeons';

function buildAnchorDungeon(spec: {
  id: ContentId;
  regionId: ContentId;
  recommendedLevel: number;
  trashEnemyId: ContentId;
  eliteEnemyId: ContentId;
  bossEnemyId: ContentId;
}): DungeonDef {
  const key = spec.id.replace(/^dungeon_/, '');
  const entry = `room_${key}_entry`;
  const left = `room_${key}_vault`;
  const right = `room_${key}_shrine`;
  const boss = `room_${key}_boss`;
  return {
    id: spec.id,
    nameKey: `dungeon.${key}.name`,
    regionId: spec.regionId,
    recommendedLevel: spec.recommendedLevel,
    tierIndex: Math.min(12, Math.max(1, Math.ceil(spec.recommendedLevel / 40))),
    pacingTier: spec.recommendedLevel >= 50 ? 'medium' : 'short',
    targetDurationTicks: spec.recommendedLevel >= 50 ? 24000 : 12000,
    minPartySize: 1,
    maxPartySize: 8,
    entryRoomId: entry,
    bossRoomId: boss,
    rooms: {
      [entry]: {
        id: entry,
        nameKey: `dungeon.${key}.room.entry`,
        kind: 'combat',
        enemyIds: [spec.trashEnemyId],
      },
      [left]: {
        id: left,
        nameKey: `dungeon.${key}.room.vault`,
        kind: 'elite',
        enemyIds: [spec.eliteEnemyId],
        lootTableId: 'lt_dungeon_vault',
      },
      [right]: {
        id: right,
        nameKey: `dungeon.${key}.room.shrine`,
        kind: 'rest',
      },
      [boss]: {
        id: boss,
        nameKey: `dungeon.${key}.room.boss`,
        kind: 'boss',
        enemyIds: [spec.bossEnemyId],
      },
    },
    edges: [
      { fromRoomId: entry, toRoomId: left, labelKey: `dungeon.${key}.edge.vault` },
      { fromRoomId: entry, toRoomId: right, labelKey: `dungeon.${key}.edge.shrine` },
      { fromRoomId: left, toRoomId: boss, labelKey: `dungeon.${key}.edge.boss` },
      { fromRoomId: right, toRoomId: boss, labelKey: `dungeon.${key}.edge.boss` },
    ],
    completionRewardTableId: 'lt_anchor_boss',
  };
}

export const DUNGEONS: DungeonDef[] = [
  {
    id: 'dungeon_sunken_smeltery',
    nameKey: 'dungeon.sunken_smeltery.name',
    regionId: 'ironcrag_foothills',
    recommendedLevel: 10,
    tierIndex: 1,
    pacingTier: 'short',
    targetDurationTicks: 9000,
    minPartySize: 1,
    maxPartySize: 8,
    entryRoomId: 'room_smeltery_gate',
    bossRoomId: 'room_forgemaster_sanctum',
    rooms: {
      room_smeltery_gate: {
        id: 'room_smeltery_gate',
        nameKey: 'dungeon.sunken_smeltery.room.gate',
        kind: 'combat',
        enemyIds: ['enemy_briar_bowman'],
      },
      room_armory_shortcut: {
        id: 'room_armory_shortcut',
        nameKey: 'dungeon.sunken_smeltery.room.armory_shortcut',
        kind: 'treasure',
        enemyIds: ['enemy_ley_wisp'],
        lootTableId: 'lt_dungeon_armory',
      },
      room_flooded_vault: {
        id: 'room_flooded_vault',
        nameKey: 'dungeon.sunken_smeltery.room.flooded_vault',
        kind: 'elite',
        enemyIds: ['enemy_ironcrag_marauder'],
        lootTableId: 'lt_dungeon_vault',
      },
      room_embers_shrine: {
        id: 'room_embers_shrine',
        nameKey: 'dungeon.sunken_smeltery.room.embers_shrine',
        kind: 'rest',
      },
      room_forgemaster_sanctum: {
        id: 'room_forgemaster_sanctum',
        nameKey: 'dungeon.sunken_smeltery.room.sanctum',
        kind: 'boss',
        enemyIds: ['boss_slagheart_forgemaster'],
      },
    },
    edges: [
      {
        fromRoomId: 'room_smeltery_gate',
        toRoomId: 'room_armory_shortcut',
        labelKey: 'dungeon.sunken_smeltery.edge.armory',
      },
      {
        fromRoomId: 'room_smeltery_gate',
        toRoomId: 'room_flooded_vault',
        labelKey: 'dungeon.sunken_smeltery.edge.vault',
      },
      {
        fromRoomId: 'room_armory_shortcut',
        toRoomId: 'room_forgemaster_sanctum',
        labelKey: 'dungeon.sunken_smeltery.edge.sanctum',
      },
      {
        fromRoomId: 'room_flooded_vault',
        toRoomId: 'room_embers_shrine',
        labelKey: 'dungeon.sunken_smeltery.edge.shrine',
      },
      {
        fromRoomId: 'room_embers_shrine',
        toRoomId: 'room_forgemaster_sanctum',
        labelKey: 'dungeon.sunken_smeltery.edge.sanctum',
      },
    ],
    completionRewardTableId: 'lt_sunken_smeltery_clear',
  },
  buildAnchorDungeon({
    id: 'dungeon_heartwood_hollow',
    regionId: 'eldrath_canopy',
    recommendedLevel: 24,
    trashEnemyId: 'enemy_canopy_stalker',
    eliteEnemyId: 'enemy_ley_wisp',
    bossEnemyId: 'boss_thornqueen_sylva',
  }),
  buildAnchorDungeon({
    id: 'dungeon_deepdelve_foundry',
    regionId: 'khaz_dweorg_hold',
    recommendedLevel: 36,
    trashEnemyId: 'enemy_ironcrag_marauder',
    eliteEnemyId: 'enemy_deep_automaton',
    bossEnemyId: 'boss_runeforge_colossus',
  }),
  buildAnchorDungeon({
    id: 'dungeon_spore_catacombs',
    regionId: 'fanghollow',
    recommendedLevel: 52,
    trashEnemyId: 'enemy_blight_husk',
    eliteEnemyId: 'enemy_canopy_stalker',
    bossEnemyId: 'boss_blight_broodmother',
  }),
  buildAnchorDungeon({
    id: 'dungeon_rift_sanctum',
    regionId: 'umbra_reach',
    recommendedLevel: 82,
    trashEnemyId: 'enemy_umbral_acolyte',
    eliteEnemyId: 'enemy_obsidian_wyrmling',
    bossEnemyId: 'boss_void_archon_malrik',
  }),
  ...V100_DUNGEONS,
];
