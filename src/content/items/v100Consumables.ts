import type {
  ConsumableCategory,
  ContentId,
  ItemDef,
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

interface ConsumableArchetype {
  slug: string;
  label: string;
  category: ConsumableCategory;
  cooldownGroup: string;
  cooldownTicks: number;
  durationTicks: number; // 18000 = 30m, 9000 = 15m, 3000 = 5m
  skillId: ContentId;
  stationId: ContentId;
  imageKey: string;
  baseHeal?: number;
  stat: string;
  baseMagnitude: number;
  perTierMagnitude: number;
  inputKind: 'herb' | 'fish' | 'timber' | 'gem';
}

const TIER_FLAVORS: readonly string[] = [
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
];

// 42 distinct consumable archetypes across 6 crafting skills × 12 tiers = 504 consumables
const ARCHETYPES: readonly ConsumableArchetype[] = [
  // Potions & Elixirs (30m = 18000 ticks, alchemy / herblore)
  { slug: 'might_potion', label: 'Potion of Might', category: 'combat_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'strength', baseMagnitude: 4, perTierMagnitude: 6, inputKind: 'herb' },
  { slug: 'precision_potion', label: 'Potion of Precision', category: 'combat_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'attack', baseMagnitude: 4, perTierMagnitude: 6, inputKind: 'herb' },
  { slug: 'ironbark_potion', label: 'Ironbark Potion', category: 'resistance_flask', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'armor', baseMagnitude: 5, perTierMagnitude: 7, inputKind: 'herb' },
  { slug: 'aegis_potion', label: 'Aegis Ward Potion', category: 'resistance_flask', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'defense', baseMagnitude: 4, perTierMagnitude: 6, inputKind: 'herb' },
  { slug: 'arcanum_potion', label: 'Arcanum Surge Potion', category: 'combat_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'magicPower', baseMagnitude: 5, perTierMagnitude: 7, inputKind: 'gem' },
  { slug: 'keeneye_potion', label: 'Keeneye Draught', category: 'combat_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'critChancePct', baseMagnitude: 2, perTierMagnitude: 1, inputKind: 'herb' },
  { slug: 'harvest_potion', label: 'Harvester Draught', category: 'gathering_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'yieldPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'artisan_potion', label: 'Artisan Clarity Draught', category: 'crafting_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'craftingQs', baseMagnitude: 0.05, perTierMagnitude: 0.03, inputKind: 'herb' },
  { slug: 'swift_gather_potion', label: 'Quicksilver Gather Draught', category: 'gathering_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'gatheringSpeedPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'swift_craft_potion', label: 'Nimble Craft Draught', category: 'crafting_elixir', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'craftingSpeedPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'scholar_potion', label: 'Scholar Insight Potion', category: 'xp_tonic', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'allXpPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'gem' },
  { slug: 'vitality_potion', label: 'Heartblood Potion', category: 'resistance_flask', cooldownGroup: 'potion_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', baseHeal: 35, stat: 'maxHp', baseMagnitude: 20, perTierMagnitude: 25, inputKind: 'herb' },

  // Shorter Combat/Utility Tonics (5m–15m = 3000–9000 ticks, brewing / distilling)
  { slug: 'battle_tonic', label: 'Battlefury Tonic', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'brewing', stationId: 'station_brew_vat', imageKey: 'item_birch_tonic', baseHeal: 20, stat: 'allDamagePct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'haste_tonic', label: 'Windstep Tonic', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 3000, skillId: 'brewing', stationId: 'station_brew_vat', imageKey: 'item_birch_tonic', stat: 'speedPct', baseMagnitude: 4, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'stone_tonic', label: 'Stoneguard Tonic', category: 'resistance_flask', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'brewing', stationId: 'station_brew_vat', imageKey: 'item_birch_tonic', baseHeal: 24, stat: 'armor', baseMagnitude: 6, perTierMagnitude: 6, inputKind: 'herb' },
  { slug: 'ley_tonic', label: 'Leyspark Tonic', category: 'combat_elixir', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'magicPower', baseMagnitude: 6, perTierMagnitude: 7, inputKind: 'gem' },
  { slug: 'mend_tonic', label: 'Mending Cordial', category: 'healing_food', cooldownGroup: 'tonic_cd', cooldownTicks: 20, durationTicks: 3000, skillId: 'brewing', stationId: 'station_brew_vat', imageKey: 'item_birch_tonic', baseHeal: 45, stat: 'defense', baseMagnitude: 3, perTierMagnitude: 4, inputKind: 'herb' },
  { slug: 'fortune_tonic', label: 'Fortune Cordial', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 9000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'luck', baseMagnitude: 4, perTierMagnitude: 4, inputKind: 'gem' },
  { slug: 'focus_tonic', label: 'Focus Spirit', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 9000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'accuracy', baseMagnitude: 4, perTierMagnitude: 3, inputKind: 'herb' },
  { slug: 'shadow_tonic', label: 'Shadowstep Spirit', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'evasion', baseMagnitude: 4, perTierMagnitude: 3, inputKind: 'herb' },
  { slug: 'vampiric_tonic', label: 'Crimson Leech Tonic', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'lifestealPct', baseMagnitude: 1, perTierMagnitude: 1, inputKind: 'herb' },
  { slug: 'tempo_tonic', label: 'Chrono-Tempo Tonic', category: 'utility_draught', cooldownGroup: 'tonic_cd', cooldownTicks: 30, durationTicks: 6000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'cooldownReductionPct', baseMagnitude: 2, perTierMagnitude: 1, inputKind: 'gem' },

  // Flasks & Elixirs (30m = 18000 ticks, stack cleanly with foods & tonics!)
  { slug: 'titan_flask', label: 'Titan Bastion Flask', category: 'resistance_flask', cooldownGroup: 'flask_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'maxHp', baseMagnitude: 35, perTierMagnitude: 38, inputKind: 'gem' },
  { slug: 'warlord_flask', label: 'Warlord Fury Flask', category: 'combat_elixir', cooldownGroup: 'flask_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'attack', baseMagnitude: 6, perTierMagnitude: 8, inputKind: 'gem' },
  { slug: 'archmage_flask', label: 'Archmage Ley Flask', category: 'combat_elixir', cooldownGroup: 'flask_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'magicPower', baseMagnitude: 7, perTierMagnitude: 8, inputKind: 'gem' },
  { slug: 'prospector_flask', label: 'Prospector Yield Flask', category: 'gathering_elixir', cooldownGroup: 'flask_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'yieldPct', baseMagnitude: 4, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'guildmaster_flask', label: 'Guildmaster Forge Flask', category: 'crafting_elixir', cooldownGroup: 'flask_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'craftingQs', baseMagnitude: 0.06, perTierMagnitude: 0.03, inputKind: 'gem' },
  { slug: 'wayfarer_elixir', label: 'Wayfarer Mastery Elixir', category: 'xp_tonic', cooldownGroup: 'elixir_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'allXpPct', baseMagnitude: 4, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'bulwark_elixir', label: 'Bulwark Ward Elixir', category: 'resistance_flask', cooldownGroup: 'elixir_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'alchemy', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'armor', baseMagnitude: 7, perTierMagnitude: 8, inputKind: 'gem' },
  { slug: 'deadeye_elixir', label: 'Deadeye Crit Elixir', category: 'combat_elixir', cooldownGroup: 'elixir_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'critChancePct', baseMagnitude: 2, perTierMagnitude: 1, inputKind: 'herb' },
  { slug: 'tempest_elixir', label: 'Tempest Cadence Elixir', category: 'gathering_elixir', cooldownGroup: 'elixir_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'distilling', stationId: 'station_alembic_still', imageKey: 'item_birch_tonic', stat: 'speedPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'lucky_elixir', label: 'Golden Clover Elixir', category: 'utility_draught', cooldownGroup: 'elixir_cd', cooldownTicks: 60, durationTicks: 18000, skillId: 'herblore', stationId: 'station_herbalist_cauldron', imageKey: 'item_birch_tonic', stat: 'luck', baseMagnitude: 5, perTierMagnitude: 5, inputKind: 'herb' },

  // Foods & Feasts (HP heal + 15m buff = 9000 ticks, cooking / baking)
  { slug: 'seared_fillet', label: 'Seared Fillet', category: 'combat_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 40, stat: 'attack', baseMagnitude: 3, perTierMagnitude: 4, inputKind: 'fish' },
  { slug: 'hearth_stew', label: 'Hearty Hunter Stew', category: 'healing_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 55, stat: 'maxHp', baseMagnitude: 22, perTierMagnitude: 28, inputKind: 'fish' },
  { slug: 'spiced_roast', label: 'Spiced Trail Roast', category: 'combat_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 50, stat: 'strength', baseMagnitude: 3, perTierMagnitude: 4, inputKind: 'herb' },
  { slug: 'smoked_chowder', label: 'Smoked Sea Chowder', category: 'combat_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 48, stat: 'defense', baseMagnitude: 3, perTierMagnitude: 4, inputKind: 'fish' },
  { slug: 'herbal_broth', label: 'Aromatic Herbal Broth', category: 'combat_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 44, stat: 'magicPower', baseMagnitude: 4, perTierMagnitude: 5, inputKind: 'herb' },
  { slug: 'traveler_loaf', label: 'Crusty Wayfarer Loaf', category: 'gathering_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'baking', stationId: 'station_bake_oven', imageKey: 'item_food_cooked', baseHeal: 42, stat: 'gatheringSpeedPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'timber' },
  { slug: 'honey_tart', label: 'Spiced Honey Tart', category: 'crafting_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'baking', stationId: 'station_bake_oven', imageKey: 'item_food_cooked', baseHeal: 36, stat: 'craftingSpeedPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'herb' },
  { slug: 'guild_pie', label: 'Artisan Savory Pie', category: 'gathering_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 9000, skillId: 'baking', stationId: 'station_bake_oven', imageKey: 'item_food_cooked', baseHeal: 52, stat: 'yieldPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'fish' },
  { slug: 'banquet_platter', label: 'Royal Banquet Platter', category: 'xp_tonic', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 18000, skillId: 'cooking', stationId: 'station_hearth', imageKey: 'item_food_cooked', baseHeal: 70, stat: 'allXpPct', baseMagnitude: 3, perTierMagnitude: 2, inputKind: 'fish' },
  { slug: 'festival_cake', label: 'Solstice Spice Cake', category: 'crafting_food', cooldownGroup: 'food_cd', cooldownTicks: 20, durationTicks: 18000, skillId: 'baking', stationId: 'station_bake_oven', imageKey: 'item_food_cooked', baseHeal: 60, stat: 'luck', baseMagnitude: 4, perTierMagnitude: 4, inputKind: 'herb' },
];

for (let tIdx = 0; tIdx < T12_LADDER_TABLES.length; tIdx++) {
  const ladder = T12_LADDER_TABLES[tIdx];
  const tier = ladder.tier;
  const flavor = TIER_FLAVORS[tIdx] ?? 'Runic';
  const [minLv] = TIER_LEVEL_BANDS[tier] ?? [1, 20];
  const idsForTier: ContentId[] = [];

  for (let aIdx = 0; aIdx < ARCHETYPES.length; aIdx++) {
    const arch = ARCHETYPES[aIdx];
    const itemId = `item_v1c_${tier}_${arch.slug}`;
    const recipeId = `recipe_v1c_${tier}_${arch.slug}`;
    const nameKey = `item.${itemId}.name`;
    const descKey = `item.${itemId}.desc`;
    const recipeNameKey = `recipe.${recipeId}.name`;

    const magnitude = Number(
      (arch.baseMagnitude + (tier - 1) * arch.perTierMagnitude).toFixed(2)
    );
    const healHp = arch.baseHeal
      ? Math.round(arch.baseHeal * (1 + (tier - 1) * 0.65))
      : undefined;
    const durationMin = Math.round(arch.durationTicks / 600);
    const baseValue = Math.max(12, Math.round(14 * Math.pow(1.48, tier - 1) + aIdx * 2));

    V100_CONSUMABLE_STRINGS[nameKey] = `${flavor} ${arch.label}`;
    V100_CONSUMABLE_STRINGS[descKey] = `${
      healHp ? `Restores ${healHp} HP and grants ` : 'Grants '
    }+${magnitude} ${arch.stat} for ${durationMin}m.`;
    V100_CONSUMABLE_STRINGS[recipeNameKey] = `Prepare ${flavor} ${arch.label}`;

    const modifiers: Modifier[] = [
      { stat: arch.stat, op: 'add', value: magnitude },
    ];

    V100_CONSUMABLE_ITEMS.push({
      id: itemId,
      nameKey,
      descriptionKey: descKey,
      imageKey: arch.imageKey,
      kind: 'consumable',
      tierIndex: tier,
      baseStats: {},
      baseDurability: 0,
      baseValue,
      stackable: true,
      consumeEffect: {
        healHp,
        cooldownTicks: arch.cooldownTicks,
        cooldownGroup: arch.cooldownGroup,
        category: arch.category,
        durationTicks: arch.durationTicks,
        modifiers,
      },
      tags: ['consumable', arch.category, arch.skillId],
    });

    const primaryInput =
      arch.inputKind === 'fish'
        ? ladder.fishItem
        : arch.inputKind === 'gem'
          ? ladder.cutGemItem
          : arch.inputKind === 'timber'
            ? ladder.plankItem
            : ladder.herbItem;
    const secondaryInput = arch.inputKind === 'herb' ? ladder.fishItem : ladder.herbItem;

    // Flat DAG-safe recipe consuming only raw/refined ladder materials, Poor strictly non-craftable (0)
    V100_CONSUMABLE_RECIPES.push({
      id: recipeId,
      nameKey: recipeNameKey,
      skillId: arch.skillId,
      levelReq: Math.min(490, Math.max(1, minLv + (aIdx % 12))),
      stationReq: { stationId: arch.stationId, minTier: 1 },
      durationTicks: 20 + (tier % 3) * 10, // strictly % 10 === 0 (>= 10)
      inputs: [
        { itemId: primaryInput, quantity: 2 },
        { itemId: secondaryInput, quantity: 1 },
      ],
      outputs: [{ itemId, minQty: 2, maxQty: 3 }],
      byproducts: [],
      xp: Math.round(22 * Math.pow(1.32, tier - 1) + aIdx * 3),
      masteryXp: Math.round(10 * Math.pow(1.22, tier - 1)),
      masteryId: `mast_${recipeId}`,
      failureChance: 0.02,
      failureRule: {
        consumeInputs: true,
        partialXpRatio: 0.25,
        wasteItemId: 'item_charred_scraps',
        toolWearMult: 1,
      },
      allowsHighTierCraft: tier >= 5,
      tierRollWeights: {
        poor: 0,
        common: 60,
        uncommon: 26,
        rare: 10,
        epic: 3,
        artifact: 1,
        transcendent: 0,
      },
      unlockConditions: [],
      tags: ['consumable', arch.category, arch.skillId],
    });

    idsForTier.push(itemId);
  }

  V100_CONSUMABLE_IDS_BY_TIER[tier] = idsForTier;
}
