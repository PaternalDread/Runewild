import type { FactionDef } from '../../types/schema';

export const FACTIONS: FactionDef[] = [
  {
    id: 'valerian_crown',
    nameKey: 'faction.valerian_crown.name',
    philosophyKey: 'faction.valerian_crown.philosophy',
    imageKey: 'faction_valerian_crown',
    disposition: 'political',
    homeRegionId: 'oakhaven_reach',
    ranks: [
      { rank: 1, nameKey: 'faction.rank.initiate', repThreshold: 0 },
      { rank: 2, nameKey: 'faction.rank.citizen', repThreshold: 250 },
      { rank: 3, nameKey: 'faction.rank.warden', repThreshold: 1000 },
    ],
    relationships: {
      valerian_crown: 'ally',
    },
    vendorItemIds: ['item_copper_blade', 'item_hearth_ration'],
  },
];
