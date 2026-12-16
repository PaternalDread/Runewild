import type { StationDef } from '../../types/schema';

export const STATIONS: StationDef[] = [
  {
    id: 'station_smelter',
    nameKey: 'station.smelter.name',
    imageKey: 'station_smelter',
    tiers: [
      { tier: 1, nameKey: 'station.smelter.t1', buildCost: [{ itemId: 'item_copper_ore', quantity: 5 }], goldCost: 25, qsBonus: 0.15 },
      { tier: 2, nameKey: 'station.smelter.t2', buildCost: [{ itemId: 'item_bronze_ingot', quantity: 6 }], goldCost: 120, qsBonus: 0.3 },
    ],
  },
  {
    id: 'station_forge',
    nameKey: 'station.forge.name',
    imageKey: 'station_forge',
    tiers: [
      { tier: 1, nameKey: 'station.forge.t1', buildCost: [{ itemId: 'item_copper_ingot', quantity: 4 }], goldCost: 40, qsBonus: 0.15 },
      { tier: 2, nameKey: 'station.forge.t2', buildCost: [{ itemId: 'item_iron_ingot', quantity: 8 }], goldCost: 250, qsBonus: 0.3 },
    ],
  },
  {
    id: 'station_hearth',
    nameKey: 'station.hearth.name',
    imageKey: 'station.hearth',
    tiers: [
      { tier: 1, nameKey: 'station.hearth.t1', buildCost: [{ itemId: 'item_birch_log', quantity: 6 }], goldCost: 20, qsBonus: 0.15 },
      { tier: 2, nameKey: 'station.hearth.t2', buildCost: [{ itemId: 'item_iron_ingot', quantity: 4 }, { itemId: 'item_oak_log', quantity: 6 }], goldCost: 140, qsBonus: 0.3 },
    ],
  },
];
