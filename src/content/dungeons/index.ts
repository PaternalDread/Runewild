import type { DungeonDef } from '../../types/schema';

export const DUNGEONS: DungeonDef[] = [
  {
    id: 'dungeon_sunken_smeltery',
    nameKey: 'dungeon.sunken_smeltery.name',
    regionId: 'ironcrag_foothills',
    recommendedLevel: 10,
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
];
