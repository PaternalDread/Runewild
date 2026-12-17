import type { ContentId, CurrencyId, ItemDef, ItemTierId, RecipeDef } from '../../types/schema';

export interface LegacyUpgradeDef {
  id: ContentId;
  name: string;
  description: string;
  maxRank: number;
  baseCost: number;
  costStep: number;
  effectPerRank: {
    xpPct?: number;
    yieldPct?: number;
    qsBonus?: number;
    extraPassiveSlots?: number;
    offlineSpeedPct?: number;
    starterKitRank?: number;
    currencyPct?: number;
  };
}

export const LEGACY_UPGRADES: readonly LegacyUpgradeDef[] = [
  {
    id: 'leg_xp_boost',
    name: 'Eternal Tutelage',
    description: '+8% All Skill & Class XP per rank across every character and rebirth.',
    maxRank: 10,
    baseCost: 5,
    costStep: 5,
    effectPerRank: { xpPct: 8 },
  },
  {
    id: 'leg_yield_boost',
    name: 'Abundant Harvest',
    description: '+6% Gathering & Crafting bonus yield per rank.',
    maxRank: 10,
    baseCost: 6,
    costStep: 6,
    effectPerRank: { yieldPct: 6 },
  },
  {
    id: 'leg_qs_boost',
    name: 'Runic Precision',
    description: '+0.08 Quality Score (QS) on every craft per rank.',
    maxRank: 8,
    baseCost: 8,
    costStep: 8,
    effectPerRank: { qsBonus: 0.08 },
  },
  {
    id: 'leg_passive_slot',
    name: 'Bound Automaton',
    description: '+1 permanently unlocked extra Passive Slot per rank (up to 8 total).',
    maxRank: 3,
    baseCost: 15,
    costStep: 20,
    effectPerRank: { extraPassiveSlots: 1 },
  },
  {
    id: 'leg_offline_speed',
    name: 'Chrono-Lattice',
    description: '+10% faster offline action & cycle cadence per rank.',
    maxRank: 8,
    baseCost: 10,
    costStep: 10,
    effectPerRank: { offlineSpeedPct: 10 },
  },
  {
    id: 'leg_starter_kit',
    name: 'Ancestral Armory',
    description: 'Upgrades post-prestige & new-hero starter kits (+150g, rations, & iron tools per rank).',
    maxRank: 5,
    baseCost: 8,
    costStep: 10,
    effectPerRank: { starterKitRank: 1 },
  },
  {
    id: 'leg_currency_gain',
    name: 'Resonant Attunement',
    description: '+15% Resonance & Relic Shard earnings from endgame activities per rank.',
    maxRank: 6,
    baseCost: 10,
    costStep: 12,
    effectPerRank: { currencyPct: 15 },
  },
];

export interface WorldTierDef {
  tier: number;
  name: string;
  unlockRequirementLabel: string;
  minAccountLevel: number;
  minPrestigeCount: number;
  minInfiniteFloor: number;
  enemyHpMult: number;
  enemyDmgMult: number;
  xpMult: number;
  currencyMult: number;
  lootTierBoost: number;
  maxMaterialTier: number;
  deathSeverityStep: number;
}

export const WORLD_TIERS: readonly WorldTierDef[] = [
  {
    tier: 1,
    name: 'WT 1 — Settled Kaeldrin',
    unlockRequirementLabel: 'Default starting tier',
    minAccountLevel: 1,
    minPrestigeCount: 0,
    minInfiniteFloor: 0,
    enemyHpMult: 1.0,
    enemyDmgMult: 1.0,
    xpMult: 1.0,
    currencyMult: 1.0,
    lootTierBoost: 0,
    maxMaterialTier: 6,
    deathSeverityStep: 0,
  },
  {
    tier: 2,
    name: 'WT 2 — Ironcrag Escalation',
    unlockRequirementLabel: 'Account Lv 5 OR 1 Prestige OR Infinite Floor 3 OR Sunken Smeltery',
    minAccountLevel: 5,
    minPrestigeCount: 1,
    minInfiniteFloor: 3,
    enemyHpMult: 1.6,
    enemyDmgMult: 1.35,
    xpMult: 1.35,
    currencyMult: 1.5,
    lootTierBoost: 1,
    maxMaterialTier: 8,
    deathSeverityStep: 0,
  },
  {
    tier: 3,
    name: 'WT 3 — Fractured Ley-Storm',
    unlockRequirementLabel: 'Account Lv 12 OR 1 Prestige OR Infinite Floor 8',
    minAccountLevel: 12,
    minPrestigeCount: 1,
    minInfiniteFloor: 8,
    enemyHpMult: 2.5,
    enemyDmgMult: 1.85,
    xpMult: 1.8,
    currencyMult: 2.2,
    lootTierBoost: 2,
    maxMaterialTier: 10,
    deathSeverityStep: 1,
  },
  {
    tier: 4,
    name: 'WT 4 — Abyssal Sundering',
    unlockRequirementLabel: 'Account Lv 22 OR 2 Prestiges OR Infinite Floor 15',
    minAccountLevel: 22,
    minPrestigeCount: 2,
    minInfiniteFloor: 15,
    enemyHpMult: 4.0,
    enemyDmgMult: 2.5,
    xpMult: 2.4,
    currencyMult: 3.2,
    lootTierBoost: 3,
    maxMaterialTier: 12,
    deathSeverityStep: 1,
  },
  {
    tier: 5,
    name: 'WT 5 — Transcendent Frontier',
    unlockRequirementLabel: 'Account Lv 35 OR 3 Prestiges OR Infinite Floor 25',
    minAccountLevel: 35,
    minPrestigeCount: 3,
    minInfiniteFloor: 25,
    enemyHpMult: 6.2,
    enemyDmgMult: 3.3,
    xpMult: 3.2,
    currencyMult: 4.5,
    lootTierBoost: 4,
    maxMaterialTier: 12,
    deathSeverityStep: 2,
  },
];

export interface EndgameVendorOfferDef {
  id: ContentId;
  name: string;
  description: string;
  currencyId: CurrencyId;
  cost: number;
  minWorldTier: number;
  reward:
    | { kind: 'item'; itemId: ContentId; tier: ItemTierId; quantity: number }
    | { kind: 'account_xp'; amount: number }
    | { kind: 'legacy_points'; amount: number };
}

export const ENDGAME_VENDOR_OFFERS: readonly EndgameVendorOfferDef[] = [
  {
    id: 'offer_resonant_core',
    name: 'Resonant Ley Core',
    description: 'Crystallized Resonance conduit required for Transcendent forging.',
    currencyId: 'resonance',
    cost: 15,
    minWorldTier: 1,
    reward: { kind: 'item', itemId: 'item_resonant_core', tier: 'epic', quantity: 1 },
  },
  {
    id: 'offer_relic_sigil',
    name: 'Ancient Relic Sigil',
    description: 'Recovered Seventh-Seal ward amplifying endgame crafting and gear.',
    currencyId: 'relic_shards',
    cost: 12,
    minWorldTier: 1,
    reward: { kind: 'item', itemId: 'item_relic_sigil', tier: 'artifact', quantity: 1 },
  },
  {
    id: 'offer_transcendent_edge_relic',
    name: 'Ley-Shatter Relic Blade',
    description: 'Artifact-tier weapon forged for high World Tiers and deep Infinite floors.',
    currencyId: 'relic_shards',
    cost: 35,
    minWorldTier: 2,
    reward: { kind: 'item', itemId: 'item_transcendent_edge', tier: 'artifact', quantity: 1 },
  },
  {
    id: 'offer_resonance_tome',
    name: 'Chronicle of the Anchor (+250 Account XP)',
    description: 'Distilled Resonance study granting immediate Account Level progression.',
    currencyId: 'resonance',
    cost: 20,
    minWorldTier: 1,
    reward: { kind: 'account_xp', amount: 250 },
  },
  {
    id: 'offer_relic_legacy_cache',
    name: 'Ancestral Legacy Seal (+3 Legacy Points)',
    description: 'Convert rare Relic Shards into permanent Legacy Points.',
    currencyId: 'relic_shards',
    cost: 40,
    minWorldTier: 2,
    reward: { kind: 'legacy_points', amount: 3 },
  },
];

// Compact Part 3B Endgame Items (3)
export const PART3B_ITEMS: ItemDef[] = [
  {
    id: 'item_resonant_core',
    nameKey: 'item.resonant_core.name',
    descriptionKey: 'item.resonant_core.desc',
    kind: 'component',
    imageKey: 'item_jewelry',
    materialId: 'mat_aetherium',
    baseValue: 450,
    baseDurability: 0,
    stackable: true,
    baseStats: {},
    salvageOutputs: [],
    tags: ['endgame', 'resonance', 'component'],
  },
  {
    id: 'item_relic_sigil',
    nameKey: 'item.relic_sigil.name',
    descriptionKey: 'item.relic_sigil.desc',
    kind: 'equipment',
    equipSlot: 'talisman',
    imageKey: 'item_jewelry',
    materialId: 'mat_celestial_ore',
    baseValue: 900,
    baseDurability: 240,
    stackable: false,
    baseStats: { magicPower: 14, luck: 12, armor: 8 },
    salvageYieldRatio: 0.5,
    salvageOutputs: [{ itemId: 'item_resonant_core', quantity: 1 }],
    tags: ['endgame', 'relic', 'accessory', 'talisman'],
  },
  {
    id: 'item_transcendent_edge',
    nameKey: 'item.transcendent_edge.name',
    descriptionKey: 'item.transcendent_edge.desc',
    kind: 'equipment',
    equipSlot: 'weapon',
    weaponClass: 'blades',
    combatStyle: 'melee',
    imageKey: 'item_weapon_blade',
    materialId: 'mat_worldstone',
    baseValue: 1800,
    baseDurability: 320,
    stackable: false,
    baseStats: { attack: 48, strength: 42, magicPower: 18 },
    salvageYieldRatio: 0.5,
    salvageOutputs: [{ itemId: 'item_resonant_core', quantity: 2 }],
    tags: ['endgame', 'weapon', 'melee', 'relic'],
  },
];

const ENDGAME_TIER_WEIGHTS: Record<ItemTierId, number> = {
  poor: 0,
  common: 10,
  uncommon: 20,
  rare: 30,
  epic: 22,
  artifact: 13,
  transcendent: 5,
};

// Compact Part 3B Endgame Recipes (3) wired with Resonance & Relic Shard costs
export const PART3B_RECIPES: RecipeDef[] = [
  {
    id: 'rec_resonant_core',
    nameKey: 'recipe.resonant_core.name',
    skillId: 'runecrafting',
    levelReq: 15,
    stationReq: { stationId: 'station_runic_obelisk', minTier: 1 },
    durationTicks: 80,
    inputs: [{ itemId: 'item_steel_ingot', quantity: 2 }],
    outputs: [{ itemId: 'item_resonant_core', minQty: 1, maxQty: 1 }],
    byproducts: [],
    xp: 180,
    masteryXp: 45,
    failureChance: 0.04,
    failureRule: { consumeInputs: true, partialXpRatio: 0.3, toolWearMult: 1.2 },
    allowsHighTierCraft: true,
    tierRollWeights: { ...ENDGAME_TIER_WEIGHTS },
    unlockConditions: [],
    tags: ['endgame', 'resonance', 'runecrafting'],
    currencyCosts: { resonance: 10 },
  },
  {
    id: 'rec_relic_sigil',
    nameKey: 'recipe.relic_sigil.name',
    skillId: 'enchanting',
    levelReq: 20,
    stationReq: { stationId: 'station_enchanting_altar', minTier: 1 },
    durationTicks: 100,
    inputs: [{ itemId: 'item_resonant_core', quantity: 1 }],
    outputs: [{ itemId: 'item_relic_sigil', minQty: 1, maxQty: 1 }],
    byproducts: [],
    xp: 260,
    masteryXp: 60,
    failureChance: 0.05,
    failureRule: { consumeInputs: true, partialXpRatio: 0.3, toolWearMult: 1.3 },
    allowsHighTierCraft: true,
    tierRollWeights: { ...ENDGAME_TIER_WEIGHTS },
    unlockConditions: [],
    tags: ['endgame', 'relic', 'enchanting'],
    currencyCosts: { relic_shards: 8, resonance: 8 },
  },
  {
    id: 'rec_transcendent_edge',
    nameKey: 'recipe.transcendent_edge.name',
    skillId: 'smithing',
    levelReq: 25,
    stationReq: { stationId: 'station_forge', minTier: 2 },
    durationTicks: 120,
    inputs: [
      { itemId: 'item_steel_ingot', quantity: 4 },
      { itemId: 'item_resonant_core', quantity: 2 },
    ],
    outputs: [{ itemId: 'item_transcendent_edge', minQty: 1, maxQty: 1 }],
    byproducts: [],
    xp: 420,
    masteryXp: 90,
    failureChance: 0.05,
    failureRule: { consumeInputs: true, partialXpRatio: 0.35, toolWearMult: 1.5 },
    allowsHighTierCraft: true,
    tierRollWeights: { ...ENDGAME_TIER_WEIGHTS },
    unlockConditions: [],
    tags: ['endgame', 'weapon', 'relic', 'high_tier'],
    currencyCosts: { resonance: 20, relic_shards: 15 },
  },
];
