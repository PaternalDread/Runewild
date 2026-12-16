import type { ShopDef } from '../../types/schema';

export const SHOPS: ShopDef[] = [
  {
    id: 'shop_oakhaven_outfitter',
    nameKey: 'shop.oakhaven_outfitter.name',
    descriptionKey: 'shop.oakhaven_outfitter.desc',
    regionId: 'oakhaven_reach',
    buyPriceMult: 1.4,
    sellPriceMult: 0.55,
    baseStock: [
      { itemId: 'item_copper_axe', tier: 'common' },
      { itemId: 'item_copper_pickaxe', tier: 'common' },
      { itemId: 'item_copper_hammer', tier: 'common' },
      { itemId: 'item_copper_spit', tier: 'common' },
      { itemId: 'item_wooden_buckler', tier: 'common' },
      { itemId: 'item_oak_tower_shield', tier: 'common' },
      { itemId: 'item_apprentice_wand', tier: 'common' },
      { itemId: 'item_copper_helm', tier: 'common' },
      { itemId: 'item_copper_greaves', tier: 'common' },
      { itemId: 'item_leather_gloves', tier: 'common' },
      { itemId: 'item_iron_boots', tier: 'common' },
      { itemId: 'item_copper_ring', tier: 'common' },
      { itemId: 'item_valerian_amulet', tier: 'common' },
      { itemId: 'item_runic_talisman', tier: 'common' },
      { itemId: 'item_dweorg_forge_ring', tier: 'uncommon' },
      { itemId: 'item_hearth_ration', tier: 'common' },
      { itemId: 'item_birch_tonic', tier: 'common' },
      { itemId: 'item_copper_ingot', tier: 'common' },
    ],
    rotatingPool: [
      { itemId: 'item_bronze_pickaxe', tier: 'uncommon' },
      { itemId: 'item_bronze_blade', tier: 'uncommon' },
      { itemId: 'item_iron_cuirass', tier: 'rare' },
    ],
  },
];
