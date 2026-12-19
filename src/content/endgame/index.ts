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
    baseCost: 20,
    costStep: 25,
    effectPerRank: { xpPct: 8 },
  },
  {
    id: 'leg_yield_boost',
    name: 'Abundant Harvest',
    description: '+6% Gathering & Crafting bonus yield per rank.',
    maxRank: 10,
    baseCost: 22,
    costStep: 28,
    effectPerRank: { yieldPct: 6 },
  },
  {
    id: 'leg_qs_boost',
    name: 'Runic Precision',
    description: '+0.08 Quality Score (QS) on every craft per rank.',
    maxRank: 8,
    baseCost: 25,
    costStep: 35,
    effectPerRank: { qsBonus: 0.08 },
  },
  {
    id: 'leg_passive_slot',
    name: 'Bound Automaton',
    description: '+1 permanently unlocked extra Passive Slot per rank (up to 8 total).',
    maxRank: 3,
    baseCost: 60,
    costStep: 90,
    effectPerRank: { extraPassiveSlots: 1 },
  },
  {
    id: 'leg_offline_speed',
    name: 'Chrono-Lattice',
    description: '+10% faster offline action & cycle cadence per rank.',
    maxRank: 8,
    baseCost: 30,
    costStep: 40,
    effectPerRank: { offlineSpeedPct: 10 },
  },
  {
    id: 'leg_starter_kit',
    name: 'Ancestral Armory',
    description: 'Upgrades post-prestige & new-hero starter kits (+150g, rations, & iron tools per rank).',
    maxRank: 5,
    baseCost: 25,
    costStep: 35,
    effectPerRank: { starterKitRank: 1 },
  },
  {
    id: 'leg_currency_gain',
    name: 'Resonant Attunement',
    description: '+15% Resonance & Relic Shard earnings from endgame activities per rank.',
    maxRank: 6,
    baseCost: 35,
    costStep: 45,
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
  minAverageSkillLevel?: number;
  minFrontierRing?: number;
  requiredBossIds?: ContentId[];
  minGearPower?: number;
  requireAllGates?: boolean;
  enemyHpMult: number;
  enemyDmgMult: number;
  enemyResistBonus: number;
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
    unlockRequirementLabel: '0 Prestiges · Default starting tier (Gear Power 0)',
    minAccountLevel: 1,
    minPrestigeCount: 0,
    minInfiniteFloor: 0,
    minGearPower: 0,
    enemyHpMult: 1.0,
    enemyDmgMult: 1.0,
    enemyResistBonus: 0,
    xpMult: 1.0,
    currencyMult: 1.0,
    lootTierBoost: 0,
    maxMaterialTier: 6,
    deathSeverityStep: 0,
  },
  {
    tier: 2,
    name: 'WT 2 — Ironcrag Escalation',
    unlockRequirementLabel: '0 Prestiges + ANY: Account Lv 5 · Inf. Floor 3 · Gear Power 60 · Sunken Smeltery',
    minAccountLevel: 5,
    minPrestigeCount: 0,
    minInfiniteFloor: 3,
    minGearPower: 60,
    enemyHpMult: 1.6,
    enemyDmgMult: 1.35,
    enemyResistBonus: 4,
    xpMult: 1.35,
    currencyMult: 1.5,
    lootTierBoost: 1,
    maxMaterialTier: 8,
    deathSeverityStep: 0,
  },
  {
    tier: 3,
    name: 'WT 3 — Fractured Ley-Storm',
    unlockRequirementLabel: '0 Prestiges + ANY: Account Lv 12 · Inf. Floor 8 · Frontier Ring 1 · Gear Power 150',
    minAccountLevel: 12,
    minPrestigeCount: 0,
    minInfiniteFloor: 8,
    minFrontierRing: 1,
    minGearPower: 150,
    minAverageSkillLevel: 25,
    enemyHpMult: 2.6,
    enemyDmgMult: 1.9,
    enemyResistBonus: 8,
    xpMult: 1.8,
    currencyMult: 2.2,
    lootTierBoost: 2,
    maxMaterialTier: 10,
    deathSeverityStep: 1,
  },
  {
    tier: 4,
    name: 'WT 4 — Abyssal Sundering',
    unlockRequirementLabel: '1 Prestige + ANY: Account Lv 22 · Inf. Floor 15 · Avg Skill Lv 50 · Gear Power 280',
    minAccountLevel: 22,
    minPrestigeCount: 1,
    minInfiniteFloor: 15,
    minAverageSkillLevel: 50,
    minGearPower: 280,
    enemyHpMult: 4.2,
    enemyDmgMult: 2.6,
    enemyResistBonus: 14,
    xpMult: 2.4,
    currencyMult: 3.2,
    lootTierBoost: 3,
    maxMaterialTier: 12,
    deathSeverityStep: 1,
  },
  {
    tier: 5,
    name: 'WT 5 — Transcendent Frontier',
    unlockRequirementLabel: '1 Prestige + Gear Power 450 + ANY: Account Lv 35 · Inf. Floor 25 · Avg Skill Lv 85',
    minAccountLevel: 35,
    minPrestigeCount: 1,
    minInfiniteFloor: 25,
    minAverageSkillLevel: 85,
    minGearPower: 450,
    enemyHpMult: 6.8,
    enemyDmgMult: 3.5,
    enemyResistBonus: 20,
    xpMult: 3.2,
    currencyMult: 4.5,
    lootTierBoost: 4,
    maxMaterialTier: 12,
    deathSeverityStep: 2,
  },
  {
    tier: 6,
    name: 'WT 6 — Cataclysmic Rift',
    unlockRequirementLabel:
      'ALL: 1 Prestige · Account Lv 45 · Gear Power 700 · Inf. Floor 30 · Slagheart Cleared',
    minAccountLevel: 45,
    minPrestigeCount: 1,
    minInfiniteFloor: 30,
    minGearPower: 700,
    requiredBossIds: ['boss_slagheart_forgemaster'],
    requireAllGates: true,
    enemyHpMult: 10.5,
    enemyDmgMult: 4.7,
    enemyResistBonus: 26,
    xpMult: 4.2,
    currencyMult: 6.0,
    lootTierBoost: 4,
    maxMaterialTier: 12,
    deathSeverityStep: 2,
  },
  {
    tier: 7,
    name: 'WT 7 — Astral Crucible',
    unlockRequirementLabel:
      'ALL: 2 Prestiges · Account Lv 55 · Gear Power 1050 · Inf. Floor 45 · Slagheart & Broodmother',
    minAccountLevel: 55,
    minPrestigeCount: 2,
    minInfiniteFloor: 45,
    minGearPower: 1050,
    requiredBossIds: ['boss_slagheart_forgemaster', 'boss_blight_broodmother'],
    requireAllGates: true,
    enemyHpMult: 16.0,
    enemyDmgMult: 6.2,
    enemyResistBonus: 33,
    xpMult: 5.4,
    currencyMult: 8.0,
    lootTierBoost: 5,
    maxMaterialTier: 12,
    deathSeverityStep: 2,
  },
  {
    tier: 8,
    name: 'WT 8 — Sovereign Abyss',
    unlockRequirementLabel:
      'ALL: 3 Prestiges · Account Lv 70 · Gear Power 1500 · Inf. Floor 65 · Frontier Ring 6',
    minAccountLevel: 70,
    minPrestigeCount: 3,
    minInfiniteFloor: 65,
    minFrontierRing: 6,
    minGearPower: 1500,
    requireAllGates: true,
    enemyHpMult: 23.5,
    enemyDmgMult: 8.0,
    enemyResistBonus: 40,
    xpMult: 6.8,
    currencyMult: 10.5,
    lootTierBoost: 5,
    maxMaterialTier: 12,
    deathSeverityStep: 3,
  },
  {
    tier: 9,
    name: 'WT 9 — Primordial Collapse',
    unlockRequirementLabel:
      'ALL: 4 Prestiges · Account Lv 85 · Gear Power 2100 · Inf. Floor 90 · Void Archon Cleared',
    minAccountLevel: 85,
    minPrestigeCount: 4,
    minInfiniteFloor: 90,
    minGearPower: 2100,
    requiredBossIds: ['boss_void_archon_malrik'],
    requireAllGates: true,
    enemyHpMult: 33.0,
    enemyDmgMult: 10.0,
    enemyResistBonus: 48,
    xpMult: 8.5,
    currencyMult: 13.5,
    lootTierBoost: 6,
    maxMaterialTier: 12,
    deathSeverityStep: 3,
  },
  {
    tier: 10,
    name: 'WT 10 — Eternal Runewild',
    unlockRequirementLabel:
      'ALL: 5 Prestiges · Account Lv 100 · Gear Power 2900 · Inf. Floor 120 · Frontier Ring 10 · Pinnacle Bosses',
    minAccountLevel: 100,
    minPrestigeCount: 5,
    minInfiniteFloor: 120,
    minFrontierRing: 10,
    minGearPower: 2900,
    requiredBossIds: ['boss_slagheart_forgemaster', 'boss_blight_broodmother', 'boss_void_archon_malrik'],
    requireAllGates: true,
    enemyHpMult: 45.0,
    enemyDmgMult: 12.5,
    enemyResistBonus: 55,
    xpMult: 10.5,
    currencyMult: 17.5,
    lootTierBoost: 6,
    maxMaterialTier: 12,
    deathSeverityStep: 3,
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
  /** Optional per-Rebirth purchase cap (resets on Rebirth). */
  maxPurchasesPerRebirth?: number;
  /** Optional percentage price escalation per purchase in the current Rebirth cycle. */
  costEscalationPct?: number;
}

export const ENDGAME_VENDOR_OFFERS: readonly EndgameVendorOfferDef[] = [
  {
    id: 'offer_resonant_core',
    name: 'Resonant Ley Core',
    description: 'Crystallized Resonance conduit required for Transcendent forging.',
    currencyId: 'resonance',
    cost: 35,
    minWorldTier: 1,
    reward: { kind: 'item', itemId: 'item_resonant_core', tier: 'epic', quantity: 1 },
  },
  {
    id: 'offer_relic_sigil',
    name: 'Ancient Relic Sigil',
    description: 'Recovered Seventh-Seal ward amplifying endgame crafting and gear.',
    currencyId: 'relic_shards',
    cost: 30,
    minWorldTier: 1,
    reward: { kind: 'item', itemId: 'item_relic_sigil', tier: 'artifact', quantity: 1 },
  },
  {
    id: 'offer_transcendent_edge_relic',
    name: 'Ley-Shatter Relic Blade',
    description: 'Artifact-tier weapon forged for high World Tiers and deep Infinite floors.',
    currencyId: 'relic_shards',
    cost: 90,
    minWorldTier: 2,
    reward: { kind: 'item', itemId: 'item_transcendent_edge', tier: 'artifact', quantity: 1 },
  },
  {
    id: 'offer_resonance_tome',
    name: 'Chronicle of the Anchor (+250 Account XP)',
    description: 'Distilled Resonance study granting immediate Account Level progression. Price escalates per purchase and resets on Rebirth.',
    currencyId: 'resonance',
    cost: 120,
    minWorldTier: 1,
    maxPurchasesPerRebirth: 10,
    costEscalationPct: 35,
    reward: { kind: 'account_xp', amount: 250 },
  },
  {
    id: 'offer_relic_legacy_cache',
    name: 'Ancestral Legacy Seal (+3 Legacy Points)',
    description: 'Convert rare Relic Shards into permanent Legacy Points. Capped per Rebirth cycle with escalating cost.',
    currencyId: 'relic_shards',
    cost: 200,
    minWorldTier: 2,
    maxPurchasesPerRebirth: 5,
    costEscalationPct: 50,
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
    equipSlot: 'belt',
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
    equipSlot: 'main_hand',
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
