import type {
  ConsumableCategory,
  ConsumableFamilyGroup,
  ConsumableSkillCategory,
  ContentId,
  ItemDef,
  ItemTierId,
  Modifier,
  RecipeDef,
  StringTable,
} from '../../types/schema';
import { T12_LADDER_TABLES } from '../ladders/t12Ladders';
import { TIER_LEVEL_BANDS } from '../../sim/v100Formulas';

export const V100_CONSUMABLE_ITEMS: ItemDef[] = [];
export const V100_CONSUMABLE_RECIPES: RecipeDef[] = [];
export const V100_CONSUMABLE_STRINGS: StringTable = {};
export const V100_CONSUMABLE_IDS_BY_TIER: Record<number, ContentId[]> = {};

/**
 * Valid consumable skillCategory values enforced by the v1.1.0 Part 3 CI tier-matrix linter.
 */
export const VALID_CONSUMABLE_SKILL_CATEGORIES: readonly ConsumableSkillCategory[] = Object.freeze([
  'combat',
  'gathering',
  'processing',
  'magic',
  'rogue',
  'social',
  'support',
  'utility',
]);

/**
 * Frozen allowlist of consumables permitted to carry `exemptFromTierMatrix: true`.
 * Strictly frozen to `item_class_change_rune` and the two T1 station starter consumables
 * (`item_hearth_ration` at Hearth, `item_birch_tonic` at Workbench/Alchemy).
 */
export const CONSUMABLE_TIER_MATRIX_EXEMPT_IDS: readonly ContentId[] = Object.freeze([
  'item_class_change_rune',
  'item_hearth_ration',
  'item_birch_tonic',
]);

/**
 * Fixed canonical tier -> rarity mapping for the 216-item consumable roster (18 families × 12 tiers).
 * Exactly ONE canonical rarity per (family, tier); zero duplicate rarity variants.
 * Every entry strictly satisfies <= TIER_MAX_RARITY[tier].
 */
export const CONSUMABLE_TIER_TO_RARITY: Readonly<Record<number, ItemTierId>> = Object.freeze({
  1: 'common',
  2: 'common',
  3: 'uncommon',
  4: 'uncommon',
  5: 'rare',
  6: 'rare',
  7: 'epic',
  8: 'epic',
  9: 'artifact',
  10: 'artifact',
  11: 'transcendent',
  12: 'transcendent',
});

/**
 * Utility/Scroll World Tier gate table (enforced against account.highestWorldTierUnlocked):
 * T1-T4: WT 1 (any WT) | T5-T6: WT 5 | T7-T8: WT 7 | T9-T10: WT 9 | T11-T12: WT 10.
 * Applies ONLY to `dungeon_key_catalyst` and `xp_mastery_scroll` (`salvage_repair_kit` is exempt).
 */
export const UTILITY_CONSUMABLE_MIN_WT_BY_TIER: Readonly<Record<number, number>> = Object.freeze({
  1: 1,
  2: 1,
  3: 1,
  4: 1,
  5: 5,
  6: 5,
  7: 7,
  8: 7,
  9: 9,
  10: 9,
  11: 10,
  12: 10,
});

export function getCanonicalConsumableRarityForTier(tier: number): ItemTierId {
  const clamped = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  return CONSUMABLE_TIER_TO_RARITY[clamped] ?? 'common';
}

export function getUtilityConsumableMinWorldTier(tier: number): number {
  const clamped = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  return UTILITY_CONSUMABLE_MIN_WT_BY_TIER[clamped] ?? 1;
}

export interface ConsumableFamilyDef {
  readonly id: ContentId;
  readonly label: string;
  readonly group: ConsumableFamilyGroup;
  readonly skillCategory: ConsumableSkillCategory;
  readonly category: ConsumableCategory;
  readonly cooldownGroup: string;
  readonly cooldownTicks: number;
  readonly durationTicks: number;
  readonly skillId: ContentId;
  readonly stationId: ContentId;
  readonly imageKey: string;
  readonly wtGated: boolean;
  readonly wtGateExempt?: boolean;
  readonly baseHeal?: number;
  readonly stat: string;
  readonly baseMagnitude: number;
  readonly perTierMagnitude: number;
  readonly inputPattern:
    | 'fish_meat_herb'
    | 'spirit_gem_herb'
    | 'flour_herb'
    | 'herb_spirit'
    | 'herb_plank'
    | 'flour_fish'
    | 'ingot_herb'
    | 'herb_gem'
    | 'fish_herb'
    | 'fish_flour'
    | 'spirit_gem'
    | 'gem_spirit_ingot'
    | 'plank_spirit_gem'
    | 'ingot_leather_plank';
}

const TIER_FLAVORS: readonly string[] = Object.freeze([
  'Meadow',
  'Briar',
  'Ironroot',
  'Silverleaf',
  'Sunpetal',
  'Frostbloom',
  'Duskspore',
  'Starlight',
  'Voidblossom',
  'Aether',
  'Celestial',
  'Worldstone',
]);

/**
 * Finalized v1.1.0 Part 3 Consumable Roster:
 * 18 canonical families × 12 tiers = 216 tier-matrix consumables.
 *   - 6 Combat/Recovery families (NOT WT-gated)
 *   - 9 Lifeskill families (NOT WT-gated)
 *   - 3 Utility families (dungeon_key_catalyst & xp_mastery_scroll WT-gated; salvage_repair_kit exempt)
 */
export const CONSUMABLE_FAMILIES: readonly ConsumableFamilyDef[] = Object.freeze([
  // --- 6 Combat / Recovery Families ---
  {
    id: 'healing_potion',
    label: 'Healing Potion',
    group: 'combat_recovery',
    skillCategory: 'combat',
    category: 'healing_food',
    cooldownGroup: 'healing_cd',
    cooldownTicks: 20,
    durationTicks: 9000,
    skillId: 'cooking',
    stationId: 'station_hearth',
    imageKey: 'item_food_cooked',
    wtGated: false,
    baseHeal: 55,
    stat: 'maxHp',
    baseMagnitude: 24,
    perTierMagnitude: 28,
    inputPattern: 'fish_meat_herb',
  },
  {
    id: 'mana_potion',
    label: 'Mana Potion',
    group: 'combat_recovery',
    skillCategory: 'magic',
    category: 'combat_elixir',
    cooldownGroup: 'mana_cd',
    cooldownTicks: 30,
    durationTicks: 18000,
    skillId: 'alchemy',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'magicPower',
    baseMagnitude: 6,
    perTierMagnitude: 8,
    inputPattern: 'spirit_gem_herb',
  },
  {
    id: 'stamina_tonic',
    label: 'Stamina Tonic',
    group: 'combat_recovery',
    skillCategory: 'combat',
    category: 'combat_food',
    cooldownGroup: 'stamina_cd',
    cooldownTicks: 25,
    durationTicks: 9000,
    skillId: 'baking',
    stationId: 'station_bake_oven',
    imageKey: 'item_food_cooked',
    wtGated: false,
    baseHeal: 36,
    stat: 'speedPct',
    baseMagnitude: 3,
    perTierMagnitude: 2,
    inputPattern: 'flour_herb',
  },
  {
    id: 'attack_elixir',
    label: 'Attack Power Elixir',
    group: 'combat_recovery',
    skillCategory: 'combat',
    category: 'combat_elixir',
    cooldownGroup: 'combat_elixir_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'alchemy',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'attack',
    baseMagnitude: 6,
    perTierMagnitude: 8,
    inputPattern: 'herb_spirit',
  },
  {
    id: 'defense_elixir',
    label: 'Defense Elixir',
    group: 'combat_recovery',
    skillCategory: 'combat',
    category: 'resistance_flask',
    cooldownGroup: 'defense_elixir_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'brewing',
    stationId: 'station_brew_vat',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    baseHeal: 24,
    stat: 'armor',
    baseMagnitude: 7,
    perTierMagnitude: 8,
    inputPattern: 'flour_herb',
  },
  {
    id: 'antidote_tonic',
    label: 'Cleansing Tonic',
    group: 'combat_recovery',
    skillCategory: 'support',
    category: 'resistance_flask',
    cooldownGroup: 'cleanse_cd',
    cooldownTicks: 30,
    durationTicks: 9000,
    skillId: 'herblore',
    stationId: 'station_herbalist_cauldron',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    baseHeal: 40,
    stat: 'defense',
    baseMagnitude: 5,
    perTierMagnitude: 6,
    inputPattern: 'herb_spirit',
  },

  // --- 9 Lifeskill Families ---
  {
    id: 'gathering_speed_tonic',
    label: 'Gathering Speed Tonic',
    group: 'lifeskill',
    skillCategory: 'gathering',
    category: 'gathering_elixir',
    cooldownGroup: 'lifeskill_gather_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'herblore',
    stationId: 'station_herbalist_cauldron',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'gatheringSpeedPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'herb_plank',
  },
  {
    id: 'farming_yield_tonic',
    label: 'Harvest Yield Tonic',
    group: 'lifeskill',
    skillCategory: 'gathering',
    category: 'gathering_food',
    cooldownGroup: 'lifeskill_yield_cd',
    cooldownTicks: 30,
    durationTicks: 18000,
    skillId: 'baking',
    stationId: 'station_bake_oven',
    imageKey: 'item_food_cooked',
    wtGated: false,
    baseHeal: 32,
    stat: 'yieldPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'flour_fish',
  },
  {
    id: 'mining_flux',
    label: 'Smelting Flux',
    group: 'lifeskill',
    skillCategory: 'processing',
    category: 'crafting_elixir',
    cooldownGroup: 'lifeskill_proc_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'alchemy',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'craftingSpeedPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'ingot_herb',
  },
  {
    id: 'crafting_qs_tonic',
    label: 'Artisan Clarity Tonic',
    group: 'lifeskill',
    skillCategory: 'processing',
    category: 'crafting_elixir',
    cooldownGroup: 'lifeskill_qs_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'herblore',
    stationId: 'station_herbalist_cauldron',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'craftingQs',
    baseMagnitude: 0.06,
    perTierMagnitude: 0.03,
    inputPattern: 'herb_gem',
  },
  {
    id: 'skilling_xp_tonic',
    label: 'Skilling Insight Tonic',
    group: 'lifeskill',
    skillCategory: 'support',
    category: 'xp_tonic',
    cooldownGroup: 'lifeskill_xp_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'cooking',
    stationId: 'station_hearth',
    imageKey: 'item_food_cooked',
    wtGated: false,
    baseHeal: 45,
    stat: 'allXpPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'fish_herb',
  },
  {
    id: 'herbalism_tonic',
    label: 'Botanical Essence Tonic',
    group: 'lifeskill',
    skillCategory: 'magic',
    category: 'gathering_elixir',
    cooldownGroup: 'lifeskill_herb_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'distilling',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'yieldPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'herb_spirit',
  },
  {
    id: 'fishing_brew',
    label: 'Angler Reserve Brew',
    group: 'lifeskill',
    skillCategory: 'gathering',
    category: 'gathering_elixir',
    cooldownGroup: 'lifeskill_fish_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'brewing',
    stationId: 'station_brew_vat',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'gatheringSpeedPct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'fish_flour',
  },
  {
    id: 'guile_trade_tonic',
    label: 'Guildbroker Cordial',
    group: 'lifeskill',
    skillCategory: 'rogue',
    category: 'utility_draught',
    cooldownGroup: 'lifeskill_rogue_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'distilling',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'luck',
    baseMagnitude: 5,
    perTierMagnitude: 5,
    inputPattern: 'spirit_gem',
  },
  {
    id: 'lore_research_tonic',
    label: 'Archivist Draught',
    group: 'lifeskill',
    skillCategory: 'social',
    category: 'utility_draught',
    cooldownGroup: 'lifeskill_social_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'brewing',
    stationId: 'station_brew_vat',
    imageKey: 'item_birch_tonic',
    wtGated: false,
    stat: 'accuracy',
    baseMagnitude: 4,
    perTierMagnitude: 4,
    inputPattern: 'herb_plank',
  },

  // --- 3 Utility Families ---
  {
    id: 'dungeon_key_catalyst',
    label: 'Dungeon Key Catalyst',
    group: 'utility',
    skillCategory: 'utility',
    category: 'utility_draught',
    cooldownGroup: 'utility_key_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'alchemy',
    stationId: 'station_alembic_still',
    imageKey: 'item_birch_tonic',
    wtGated: true,
    stat: 'allDamagePct',
    baseMagnitude: 4,
    perTierMagnitude: 2,
    inputPattern: 'gem_spirit_ingot',
  },
  {
    id: 'xp_mastery_scroll',
    label: 'Mastery Insight Scroll',
    group: 'utility',
    skillCategory: 'utility',
    category: 'xp_tonic',
    cooldownGroup: 'utility_scroll_cd',
    cooldownTicks: 60,
    durationTicks: 18000,
    skillId: 'scribing',
    stationId: 'station_scriptorium_press',
    imageKey: 'item_birch_sap',
    wtGated: true,
    stat: 'allXpPct',
    baseMagnitude: 5,
    perTierMagnitude: 3,
    inputPattern: 'plank_spirit_gem',
  },
  {
    id: 'salvage_repair_kit',
    label: 'Salvage & Repair Kit',
    group: 'utility',
    skillCategory: 'utility',
    category: 'utility_draught',
    cooldownGroup: 'utility_kit_cd',
    cooldownTicks: 30,
    durationTicks: 9000,
    skillId: 'smithing',
    stationId: 'station_forge',
    imageKey: 'item_tool_hammer',
    wtGated: false,
    wtGateExempt: true,
    stat: 'craftingSpeedPct',
    baseMagnitude: 3,
    perTierMagnitude: 2,
    inputPattern: 'ingot_leather_plank',
  },
]);

export function getCanonicalConsumableItemId(familyId: ContentId, tier: number): ContentId {
  const clamped = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  return `item_cons_t${clamped}_${familyId}`;
}

export function getCanonicalConsumableRecipeId(familyId: ContentId, tier: number): ContentId {
  const clamped = Math.max(1, Math.min(12, Math.floor(tier || 1)));
  return `recipe_cons_t${clamped}_${familyId}`;
}

export function getCanonicalConsumableMasteryId(familyId: ContentId, tier: number): ContentId {
  return `mast_${getCanonicalConsumableRecipeId(familyId, tier)}`;
}

for (let tIdx = 0; tIdx < T12_LADDER_TABLES.length; tIdx++) {
  const ladder = T12_LADDER_TABLES[tIdx];
  const tier = ladder.tier;
  const flavor = TIER_FLAVORS[tIdx] ?? 'Runic';
  const [minLv] = TIER_LEVEL_BANDS[tier] ?? [1, 20];
  const canonicalRarity = getCanonicalConsumableRarityForTier(tier);
  const idsForTier: ContentId[] = [];

  for (let fIdx = 0; fIdx < CONSUMABLE_FAMILIES.length; fIdx++) {
    const fam = CONSUMABLE_FAMILIES[fIdx];
    const itemId = getCanonicalConsumableItemId(fam.id, tier);
    const recipeId = getCanonicalConsumableRecipeId(fam.id, tier);
    const masteryId = getCanonicalConsumableMasteryId(fam.id, tier);
    const nameKey = `item.${itemId}.name`;
    const descKey = `item.${itemId}.desc`;
    const recipeNameKey = `recipe.${recipeId}.name`;

    const magnitude = Number((fam.baseMagnitude + (tier - 1) * fam.perTierMagnitude).toFixed(2));
    const healHp = fam.baseHeal ? Math.round(fam.baseHeal * (1 + (tier - 1) * 0.65)) : undefined;
    const durationMin = Math.round(fam.durationTicks / 600);
    const baseValue = Math.max(14, Math.round(16 * Math.pow(1.48, tier - 1) + fIdx * 3));
    const minWorldTier = fam.wtGated ? getUtilityConsumableMinWorldTier(tier) : 1;

    V100_CONSUMABLE_STRINGS[nameKey] = `${flavor} ${fam.label}`;
    V100_CONSUMABLE_STRINGS[descKey] = `${
      healHp ? `Restores ${healHp} HP and grants ` : 'Grants '
    }+${magnitude} ${fam.stat} for ${durationMin}m.${
      fam.wtGated && minWorldTier > 1 ? ` Requires World Tier ${minWorldTier}.` : ''
    }`;
    V100_CONSUMABLE_STRINGS[recipeNameKey] = `Prepare ${flavor} ${fam.label}`;

    const modifiers: Modifier[] = [{ stat: fam.stat, op: 'add', value: magnitude }];

    V100_CONSUMABLE_ITEMS.push({
      id: itemId,
      nameKey,
      descriptionKey: descKey,
      imageKey: fam.imageKey,
      kind: 'consumable',
      tierIndex: tier,
      fixedRarity: canonicalRarity,
      consumableFamilyId: fam.id,
      consumableFamilyGroup: fam.group,
      consumableSkillCategory: fam.skillCategory,
      wtGateExempt: fam.wtGateExempt ? true : undefined,
      minWorldTier: fam.wtGated ? minWorldTier : undefined,
      baseStats: {},
      baseDurability: 0,
      baseValue,
      stackable: true,
      consumeEffect: {
        healHp,
        cooldownTicks: fam.cooldownTicks,
        cooldownGroup: fam.cooldownGroup,
        category: fam.category,
        durationTicks: fam.durationTicks,
        modifiers,
      },
      tags: [
        'consumable',
        fam.group,
        fam.id,
        fam.skillCategory,
        fam.category,
        fam.skillId,
        ...(fam.wtGated ? ['wt_gated_utility'] : []),
        ...(fam.wtGateExempt ? ['wt_gate_exempt'] : []),
      ],
    });

    const inputs: { itemId: ContentId; quantity: number }[] = (() => {
      switch (fam.inputPattern) {
        case 'fish_meat_herb':
          return [
            { itemId: ladder.fishItem, quantity: 1 },
            { itemId: ladder.cutMeatItem, quantity: 1 },
            { itemId: ladder.herbItem, quantity: 1 },
          ];
        case 'spirit_gem_herb':
          return [
            { itemId: ladder.spiritItem, quantity: 1 },
            { itemId: ladder.cutGemItem, quantity: 1 },
            { itemId: ladder.herbItem, quantity: 1 },
          ];
        case 'flour_herb':
          return [
            { itemId: ladder.flourItem, quantity: 2 },
            { itemId: ladder.herbItem, quantity: 1 },
          ];
        case 'herb_spirit':
          return [
            { itemId: ladder.herbItem, quantity: 2 },
            { itemId: ladder.spiritItem, quantity: 1 },
          ];
        case 'herb_plank':
          return [
            { itemId: ladder.herbItem, quantity: 2 },
            { itemId: ladder.plankItem, quantity: 1 },
          ];
        case 'flour_fish':
          return [
            { itemId: ladder.flourItem, quantity: 1 },
            { itemId: ladder.fishItem, quantity: 2 },
          ];
        case 'ingot_herb':
          return [
            { itemId: ladder.ingotItem, quantity: 1 },
            { itemId: ladder.herbItem, quantity: 2 },
          ];
        case 'herb_gem':
          return [
            { itemId: ladder.herbItem, quantity: 2 },
            { itemId: ladder.cutGemItem, quantity: 1 },
          ];
        case 'fish_herb':
          return [
            { itemId: ladder.fishItem, quantity: 2 },
            { itemId: ladder.herbItem, quantity: 1 },
          ];
        case 'fish_flour':
          return [
            { itemId: ladder.fishItem, quantity: 2 },
            { itemId: ladder.flourItem, quantity: 1 },
          ];
        case 'spirit_gem':
          return [
            { itemId: ladder.spiritItem, quantity: 1 },
            { itemId: ladder.cutGemItem, quantity: 1 },
          ];
        case 'gem_spirit_ingot':
          return [
            { itemId: ladder.cutGemItem, quantity: 1 },
            { itemId: ladder.spiritItem, quantity: 1 },
            { itemId: ladder.ingotItem, quantity: 1 },
          ];
        case 'plank_spirit_gem':
          return [
            { itemId: ladder.plankItem, quantity: 1 },
            { itemId: ladder.spiritItem, quantity: 1 },
            { itemId: ladder.cutGemItem, quantity: 1 },
          ];
        case 'ingot_leather_plank':
          return [
            { itemId: ladder.ingotItem, quantity: 1 },
            { itemId: ladder.leatherItem, quantity: 1 },
            { itemId: ladder.plankItem, quantity: 1 },
          ];
      }
    })();

    const tierRollWeights: Record<ItemTierId, number> = {
      poor: 0,
      common: canonicalRarity === 'common' ? 100 : 0,
      uncommon: canonicalRarity === 'uncommon' ? 100 : 0,
      rare: canonicalRarity === 'rare' ? 100 : 0,
      epic: canonicalRarity === 'epic' ? 100 : 0,
      artifact: canonicalRarity === 'artifact' ? 100 : 0,
      transcendent: canonicalRarity === 'transcendent' ? 100 : 0,
    };

    // Flat DAG-safe recipe consuming only raw/refined ladder materials; locked to canonical rarity
    V100_CONSUMABLE_RECIPES.push({
      id: recipeId,
      nameKey: recipeNameKey,
      skillId: fam.skillId,
      levelReq: Math.min(490, Math.max(1, minLv + (fIdx % 6))),
      stationReq: { stationId: fam.stationId, minTier: 1 },
      durationTicks: 20 + (tier % 3) * 10, // strictly % 10 === 0 (>= 10)
      inputs,
      outputs: [{ itemId, minQty: 2, maxQty: 3 }],
      byproducts: [],
      xp: Math.round(24 * Math.pow(1.32, tier - 1) + fIdx * 3),
      masteryXp: Math.round(10 * Math.pow(1.22, tier - 1)),
      masteryId,
      failureChance: 0.02,
      failureRule: {
        consumeInputs: true,
        partialXpRatio: 0.25,
        wasteItemId: 'item_charred_scraps',
        toolWearMult: 1,
      },
      allowsHighTierCraft: false,
      tierRollWeights,
      unlockConditions: [],
      tags: ['consumable', fam.group, fam.id, fam.skillCategory, fam.category, fam.skillId],
    });

    idsForTier.push(itemId);
  }

  V100_CONSUMABLE_IDS_BY_TIER[tier] = idsForTier;
}

// ============================================================================
// v1.1.0 PART 3: RETIRED CONSUMABLE ALIAS TABLE (586 legacy items + recipes + masteries)
// ============================================================================

/**
 * Maps every legacy v1.0.0 archetype slug (42 total) to its finalized v1.1.0 family ID.
 * `fallbackNearest: true` flags archetypes with no exact 1:1 family counterpart so migration
 * converts them to nearest family/tier AND sets `legacyClamped: true`.
 */
const LEGACY_V1C_SLUG_TO_FAMILY: Readonly<
  Record<string, { familyId: ContentId; fallbackNearest?: boolean }>
> = Object.freeze({
  might_potion: { familyId: 'attack_elixir' },
  precision_potion: { familyId: 'attack_elixir' },
  ironbark_potion: { familyId: 'defense_elixir' },
  aegis_potion: { familyId: 'defense_elixir' },
  arcanum_potion: { familyId: 'mana_potion' },
  keeneye_potion: { familyId: 'attack_elixir' },
  harvest_potion: { familyId: 'farming_yield_tonic' },
  artisan_potion: { familyId: 'crafting_qs_tonic' },
  swift_gather_potion: { familyId: 'gathering_speed_tonic' },
  swift_craft_potion: { familyId: 'mining_flux' },
  scholar_potion: { familyId: 'skilling_xp_tonic' },
  vitality_potion: { familyId: 'healing_potion' },

  battle_tonic: { familyId: 'attack_elixir' },
  haste_tonic: { familyId: 'stamina_tonic' },
  stone_tonic: { familyId: 'defense_elixir' },
  ley_tonic: { familyId: 'mana_potion' },
  mend_tonic: { familyId: 'healing_potion' },
  fortune_tonic: { familyId: 'guile_trade_tonic', fallbackNearest: true },
  focus_tonic: { familyId: 'lore_research_tonic', fallbackNearest: true },
  shadow_tonic: { familyId: 'guile_trade_tonic', fallbackNearest: true },
  vampiric_tonic: { familyId: 'attack_elixir', fallbackNearest: true },
  tempo_tonic: { familyId: 'stamina_tonic', fallbackNearest: true },

  titan_flask: { familyId: 'healing_potion' },
  warlord_flask: { familyId: 'attack_elixir' },
  archmage_flask: { familyId: 'mana_potion' },
  prospector_flask: { familyId: 'farming_yield_tonic' },
  guildmaster_flask: { familyId: 'crafting_qs_tonic' },
  wayfarer_elixir: { familyId: 'skilling_xp_tonic' },
  bulwark_elixir: { familyId: 'defense_elixir' },
  deadeye_elixir: { familyId: 'attack_elixir' },
  tempest_elixir: { familyId: 'gathering_speed_tonic' },
  lucky_elixir: { familyId: 'guile_trade_tonic', fallbackNearest: true },

  seared_fillet: { familyId: 'healing_potion' },
  hearth_stew: { familyId: 'healing_potion' },
  spiced_roast: { familyId: 'attack_elixir' },
  smoked_chowder: { familyId: 'defense_elixir' },
  herbal_broth: { familyId: 'mana_potion' },
  traveler_loaf: { familyId: 'gathering_speed_tonic' },
  honey_tart: { familyId: 'mining_flux' },
  guild_pie: { familyId: 'farming_yield_tonic' },
  banquet_platter: { familyId: 'skilling_xp_tonic' },
  festival_cake: { familyId: 'guile_trade_tonic', fallbackNearest: true },
});

const LEGACY_T12_SKILL_TO_FAMILY: Readonly<Record<string, ContentId>> = Object.freeze({
  cooking: 'healing_potion',
  baking: 'stamina_tonic',
  brewing: 'defense_elixir',
  herblore: 'antidote_tonic',
  alchemy: 'mana_potion',
});

interface LegacyNamedConsumableMapping {
  oldItemId: ContentId;
  oldRecipeId: ContentId;
  familyId: ContentId;
  tier: number;
  fallbackNearest?: boolean;
}

const LEGACY_NAMED_CONSUMABLES: readonly LegacyNamedConsumableMapping[] = Object.freeze([
  // MegaBatch 1 Cooking (6)
  { oldItemId: 'item_seared_minnow', oldRecipeId: 'recipe_seared_minnow', familyId: 'healing_potion', tier: 1 },
  { oldItemId: 'item_grilled_trout', oldRecipeId: 'recipe_grilled_trout', familyId: 'healing_potion', tier: 2 },
  { oldItemId: 'item_cedar_salmon', oldRecipeId: 'recipe_cedar_salmon', familyId: 'healing_potion', tier: 3 },
  { oldItemId: 'item_spiced_bass', oldRecipeId: 'recipe_spiced_bass', familyId: 'healing_potion', tier: 4 },
  { oldItemId: 'item_swordfish_steak', oldRecipeId: 'recipe_swordfish_steak', familyId: 'healing_potion', tier: 5 },
  { oldItemId: 'item_highland_feast', oldRecipeId: 'recipe_highland_feast', familyId: 'skilling_xp_tonic', tier: 3 },
  // MegaBatch 1 Baking (4)
  { oldItemId: 'item_hearth_loaf', oldRecipeId: 'recipe_hearth_loaf', familyId: 'stamina_tonic', tier: 1 },
  { oldItemId: 'item_berry_tart', oldRecipeId: 'recipe_berry_tart', familyId: 'farming_yield_tonic', tier: 2 },
  { oldItemId: 'item_rye_biscuit', oldRecipeId: 'recipe_rye_biscuit', familyId: 'stamina_tonic', tier: 2 },
  { oldItemId: 'item_royal_brioche', oldRecipeId: 'recipe_royal_brioche', familyId: 'farming_yield_tonic', tier: 4 },
  // MegaBatch 1 Brewing (4)
  { oldItemId: 'item_meadow_ale', oldRecipeId: 'recipe_meadow_ale', familyId: 'defense_elixir', tier: 1 },
  { oldItemId: 'item_honey_mead', oldRecipeId: 'recipe_honey_mead', familyId: 'fishing_brew', tier: 2 },
  { oldItemId: 'item_berry_cider', oldRecipeId: 'recipe_berry_cider', familyId: 'lore_research_tonic', tier: 2 },
  { oldItemId: 'item_hops_elixir', oldRecipeId: 'recipe_hops_elixir', familyId: 'defense_elixir', tier: 4 },
  // MegaBatch 1 Herblore (4)
  { oldItemId: 'item_sage_salve', oldRecipeId: 'recipe_sage_salve', familyId: 'antidote_tonic', tier: 1 },
  { oldItemId: 'item_mint_draught', oldRecipeId: 'recipe_mint_draught', familyId: 'gathering_speed_tonic', tier: 2 },
  { oldItemId: 'item_lavender_vial', oldRecipeId: 'recipe_lavender_vial', familyId: 'crafting_qs_tonic', tier: 3 },
  { oldItemId: 'item_mandrake_elixir', oldRecipeId: 'recipe_mandrake_elixir', familyId: 'antidote_tonic', tier: 4 },
  // MegaBatch 2 Alchemy & Medical Support (4)
  { oldItemId: 'item_philosopher_draught', oldRecipeId: 'rec_alch_philosopher_draught', familyId: 'mana_potion', tier: 4, fallbackNearest: true },
  { oldItemId: 'item_linen_bandage', oldRecipeId: 'rec_support_linen_bandage', familyId: 'healing_potion', tier: 1 },
  { oldItemId: 'item_antidote_tincture', oldRecipeId: 'rec_support_antidote_tincture', familyId: 'antidote_tonic', tier: 2 },
  { oldItemId: 'item_surgical_suture', oldRecipeId: 'rec_support_surgical_suture', familyId: 'antidote_tonic', tier: 3, fallbackNearest: true },
]);

function buildRetiredConsumableAliases(): {
  aliases: Record<ContentId, ContentId>;
  fallbackClampedIds: ReadonlySet<ContentId>;
} {
  const aliases: Record<ContentId, ContentId> = {};
  const fallbackSet = new Set<ContentId>();

  // 1. 504 retired v1.0.0 consumables + 504 recipes + 504 masteries
  for (let tier = 1; tier <= 12; tier++) {
    for (const [slug, mapping] of Object.entries(LEGACY_V1C_SLUG_TO_FAMILY)) {
      const oldItemId = `item_v1c_${tier}_${slug}`;
      const oldRecipeId = `recipe_v1c_${tier}_${slug}`;
      const oldMasteryId = `mast_${oldRecipeId}`;
      const newItemId = getCanonicalConsumableItemId(mapping.familyId, tier);
      const newRecipeId = getCanonicalConsumableRecipeId(mapping.familyId, tier);
      const newMasteryId = getCanonicalConsumableMasteryId(mapping.familyId, tier);
      aliases[oldItemId] = newItemId;
      aliases[oldRecipeId] = newRecipeId;
      aliases[oldMasteryId] = newMasteryId;
      if (mapping.fallbackNearest) {
        fallbackSet.add(oldItemId);
      }
    }
  }

  // 2. 60 retired T12 ladder consumables + 60 recipes + 60 masteries
  for (let tier = 1; tier <= 12; tier++) {
    for (const [skillId, familyId] of Object.entries(LEGACY_T12_SKILL_TO_FAMILY)) {
      const oldItemId = `item_t12_${skillId}_t${tier}`;
      const oldRecipeId = `rec_t12_${skillId}_t${tier}`;
      const oldMasteryId = `mast_${oldRecipeId}`;
      aliases[oldItemId] = getCanonicalConsumableItemId(familyId, tier);
      aliases[oldRecipeId] = getCanonicalConsumableRecipeId(familyId, tier);
      aliases[oldMasteryId] = getCanonicalConsumableMasteryId(familyId, tier);
    }
  }

  // 3. 22 retired MegaBatch 1 & 2 legacy consumables + 22 recipes + any recipe masteries
  for (const row of LEGACY_NAMED_CONSUMABLES) {
    const newItemId = getCanonicalConsumableItemId(row.familyId, row.tier);
    const newRecipeId = getCanonicalConsumableRecipeId(row.familyId, row.tier);
    const newMasteryId = getCanonicalConsumableMasteryId(row.familyId, row.tier);
    aliases[row.oldItemId] = newItemId;
    aliases[row.oldRecipeId] = newRecipeId;
    aliases[`mast_${row.oldRecipeId}`] = newMasteryId;
    if (row.fallbackNearest) {
      fallbackSet.add(row.oldItemId);
    }
  }

  return { aliases, fallbackClampedIds: fallbackSet };
}

const RETIRED_CONSUMABLE_BUILD = buildRetiredConsumableAliases();

export const V110_PART3_RETIRED_CONSUMABLE_ALIASES: Readonly<Record<ContentId, ContentId>> =
  Object.freeze(RETIRED_CONSUMABLE_BUILD.aliases);

/**
 * Legacy consumable IDs with no direct 1:1 family counterpart in the finalized 18-family roster.
 * Migration converts them to their nearest family/tier AND sets `legacyClamped: true`.
 */
export const V110_PART3_NEAREST_FALLBACK_CONSUMABLE_IDS: ReadonlySet<ContentId> =
  RETIRED_CONSUMABLE_BUILD.fallbackClampedIds;
