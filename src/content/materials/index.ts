import type { MaterialDef } from '../../types/schema';

export const MATERIALS: MaterialDef[] = [
  // 12 Anchor Metal Tiers (Copper -> Worldstone)
  { id: 'mat_copper', ladder: 'metal', tierIndex: 1, nameKey: 'mat.copper.name', levelBand: [1, 10], baseStat: 6, baseDurability: 60, baseValue: 5, maxItemTierCeiling: 'common' },
  { id: 'mat_bronze', ladder: 'metal', tierIndex: 2, nameKey: 'mat.bronze.name', levelBand: [10, 20], baseStat: 12, baseDurability: 100, baseValue: 14, maxItemTierCeiling: 'common' },
  { id: 'mat_iron', ladder: 'metal', tierIndex: 3, nameKey: 'mat.iron.name', levelBand: [20, 35], baseStat: 22, baseDurability: 160, baseValue: 32, maxItemTierCeiling: 'uncommon' },
  { id: 'mat_steel', ladder: 'metal', tierIndex: 4, nameKey: 'mat.steel.name', levelBand: [35, 50], baseStat: 36, baseDurability: 240, baseValue: 75, maxItemTierCeiling: 'uncommon' },
  { id: 'mat_silver', ladder: 'metal', tierIndex: 5, nameKey: 'mat.silver.name', levelBand: [50, 65], baseStat: 54, baseDurability: 320, baseValue: 160, maxItemTierCeiling: 'rare' },
  { id: 'mat_gold', ladder: 'metal', tierIndex: 6, nameKey: 'mat.gold.name', levelBand: [65, 80], baseStat: 76, baseDurability: 420, baseValue: 340, maxItemTierCeiling: 'rare' },
  { id: 'mat_dusk_iron', ladder: 'metal', tierIndex: 7, nameKey: 'mat.dusk_iron.name', levelBand: [80, 95], baseStat: 108, baseDurability: 560, baseValue: 720, maxItemTierCeiling: 'epic' },
  { id: 'mat_starmetal', ladder: 'metal', tierIndex: 8, nameKey: 'mat.starmetal.name', levelBand: [95, 110], baseStat: 150, baseDurability: 740, baseValue: 1500, maxItemTierCeiling: 'epic' },
  { id: 'mat_void_ore', ladder: 'metal', tierIndex: 9, nameKey: 'mat.void_ore.name', levelBand: [110, 130], baseStat: 210, baseDurability: 980, baseValue: 3200, maxItemTierCeiling: 'artifact' },
  { id: 'mat_aetherium', ladder: 'metal', tierIndex: 10, nameKey: 'mat.aetherium.name', levelBand: [130, 150], baseStat: 290, baseDurability: 1300, baseValue: 6800, maxItemTierCeiling: 'artifact' },
  { id: 'mat_celestial_ore', ladder: 'metal', tierIndex: 11, nameKey: 'mat.celestial_ore.name', levelBand: [150, 175], baseStat: 400, baseDurability: 1750, baseValue: 14500, maxItemTierCeiling: 'transcendent' },
  { id: 'mat_worldstone', ladder: 'metal', tierIndex: 12, nameKey: 'mat.worldstone.name', levelBand: [175, 200], baseStat: 560, baseDurability: 2400, baseValue: 32000, maxItemTierCeiling: 'transcendent', awakeningScale: { statMult: 1.35, xpMult: 1.5, valueMult: 1.8 } },

  // 4 MVP Wood Anchor Tiers (Birch -> Yew)
  { id: 'mat_birch', ladder: 'wood', tierIndex: 1, nameKey: 'mat.birch.name', levelBand: [1, 10], baseStat: 4, baseDurability: 45, baseValue: 3, maxItemTierCeiling: 'common' },
  { id: 'mat_oak', ladder: 'wood', tierIndex: 2, nameKey: 'mat.oak.name', levelBand: [10, 20], baseStat: 9, baseDurability: 80, baseValue: 9, maxItemTierCeiling: 'common' },
  { id: 'mat_ash', ladder: 'wood', tierIndex: 3, nameKey: 'mat.ash.name', levelBand: [20, 35], baseStat: 16, baseDurability: 130, baseValue: 22, maxItemTierCeiling: 'uncommon' },
  { id: 'mat_yew', ladder: 'wood', tierIndex: 4, nameKey: 'mat.yew.name', levelBand: [35, 50], baseStat: 26, baseDurability: 190, baseValue: 48, maxItemTierCeiling: 'uncommon' },
];
