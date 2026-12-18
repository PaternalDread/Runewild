// Runewild v1.0.0 — 600 New Subclass Equipment Sets (40 Subclasses x 15 Sets = 600 Sets).
// Compact deterministic generator:
// - Spans T1–T12 across Lv 1–500 using canonical computePrimaryGearStat(tier, slotWeight, 'common')
// - Zero tier numbers ("T1"–"T12", "(T10)", "Tier N") in any player-facing display name
// - Flat single-step crafting recipes (Layer 1 refined mats -> Layer 2 gear, 0 DAG cycles, poor: 0)
// - 100% registered in SET_DROP_POOLS_BY_BAND (zero orphaned gear)

import type {
  ContentId,
  EquipSlotId,
  EquipmentSetDef,
  ItemDef,
  ItemTierId,
  RecipeDef,
  StringTable,
} from '../../types/schema';

type ArmorWeight = 'cloth' | 'light' | 'medium' | 'heavy';
import { CLASSES } from '../classes';
import { T12_LADDER_TABLES } from '../ladders/t12Ladders';
import {
  SLOT_WEIGHTS,
  TIER_LEVEL_BANDS,
  computePrimaryGearStat,
} from '../../sim/v100Formulas';

export const V100_SUBCLASS_SET_STRINGS: StringTable = {};
export const V100_SUBCLASS_SETS: EquipmentSetDef[] = [];
export const V100_SUBCLASS_SET_ITEMS: ItemDef[] = [];
export const V100_SUBCLASS_SET_RECIPES: RecipeDef[] = [];
export const V100_SET_DROP_POOLS_BY_BAND: Record<1 | 2 | 3 | 4 | 5, ContentId[]> = {
  1: [],
  2: [],
  3: [],
  4: [],
  5: [],
};

// 15 themed progression motifs per subclass (strictly tier-free evocative names)
const SET_MOTIFS: readonly {
  key: string;
  title: string;
  tier: number;
  kind: 'armor_upper' | 'armor_lower' | 'weapon' | 'jewelry_ring' | 'jewelry_charm';
}[] = [
  { key: 'initiate', title: 'Initiate', tier: 1, kind: 'armor_upper' },
  { key: 'wayfarer', title: 'Wayfarer', tier: 2, kind: 'weapon' },
  { key: 'ironbound', title: 'Ironbound', tier: 3, kind: 'jewelry_ring' },
  { key: 'steelheart', title: 'Steelheart', tier: 4, kind: 'armor_lower' },
  { key: 'oathkeeper', title: 'Oathkeeper', tier: 4, kind: 'weapon' },
  { key: 'silvercrest', title: 'Silvercrest', tier: 5, kind: 'armor_upper' },
  { key: 'mithrilweave', title: 'Mithrilweave', tier: 6, kind: 'jewelry_charm' },
  { key: 'dawnbreaker', title: 'Dawnbreaker', tier: 7, kind: 'weapon' },
  { key: 'runeforged', title: 'Runeforged', tier: 8, kind: 'armor_upper' },
  { key: 'starforged', title: 'Starforged', tier: 8, kind: 'jewelry_ring' },
  { key: 'leybound', title: 'Leybound', tier: 9, kind: 'armor_lower' },
  { key: 'aetherial', title: 'Aetherial', tier: 10, kind: 'weapon' },
  { key: 'celestial', title: 'Celestial', tier: 11, kind: 'armor_upper' },
  { key: 'worldstone', title: 'Worldstone', tier: 12, kind: 'jewelry_charm' },
  { key: 'sovereign', title: 'Sovereign', tier: 12, kind: 'weapon' },
];

const TIER_CRAFT_WEIGHTS: Record<1 | 2 | 3 | 4 | 5, Record<ItemTierId, number>> = {
  1: { poor: 0, common: 56, uncommon: 30, rare: 12, epic: 2, artifact: 0, transcendent: 0 },
  2: { poor: 0, common: 38, uncommon: 36, rare: 20, epic: 6, artifact: 0, transcendent: 0 },
  3: { poor: 0, common: 22, uncommon: 34, rare: 28, epic: 14, artifact: 2, transcendent: 0 },
  4: { poor: 0, common: 10, uncommon: 24, rare: 34, epic: 22, artifact: 8, transcendent: 2 },
  5: { poor: 0, common: 4, uncommon: 14, rare: 30, epic: 30, artifact: 16, transcendent: 6 },
};

function formatSubclassLabel(subId: string): string {
  return subId
    .replace(/^subclass_/, '')
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function pickArmorWeight(allowed: ArmorWeight[], disallowMetal?: boolean): ArmorWeight {
  if (disallowMetal) {
    if (allowed.includes('medium')) return 'medium';
    if (allowed.includes('light')) return 'light';
    return 'cloth';
  }
  if (allowed.includes('heavy')) return 'heavy';
  if (allowed.includes('medium')) return 'medium';
  if (allowed.includes('light')) return 'light';
  return 'cloth';
}

function getArmorCraftSkill(weight: ArmorWeight): {
  skillId: ContentId;
  stationId: ContentId;
} {
  if (weight === 'cloth') return { skillId: 'tailoring', stationId: 'station_loom' };
  if (weight === 'light' || weight === 'medium') {
    return { skillId: 'leatherworking', stationId: 'station_tanning_rack' };
  }
  return { skillId: 'smithing', stationId: 'station_forge' };
}

function getWeaponCraftSkill(weaponClass: string): {
  skillId: ContentId;
  stationId: ContentId;
} {
  if (
    weaponClass === 'bows' ||
    weaponClass === 'crossbows' ||
    weaponClass === 'staves' ||
    weaponClass === 'totems' ||
    weaponClass === 'instruments'
  ) {
    return { skillId: 'carpentry', stationId: 'station_carpenter_bench' };
  }
  if (weaponClass === 'focus' || weaponClass === 'wands') {
    return { skillId: 'enchanting', stationId: 'station_enchanting_altar' };
  }
  return { skillId: 'smithing', stationId: 'station_forge' };
}

function getWeaponLabel(weaponClass: string): string {
  switch (weaponClass) {
    case 'blades':
      return 'Blade';
    case 'daggers':
      return 'Dirk';
    case 'axes':
      return 'Greataxe';
    case 'hammers':
    case 'blunt':
      return 'Warhammer';
    case 'bows':
      return 'Longbow';
    case 'crossbows':
      return 'Arbalest';
    case 'polearms':
      return 'Halberd';
    case 'staves':
      return 'Staff';
    case 'focus':
    case 'wands':
      return 'Focus';
    case 'scythes':
      return 'Scythe';
    case 'totems':
      return 'Totem';
    case 'instruments':
      return 'Lute';
    case 'wrenches':
      return 'Spanner';
    case 'unarmed':
      return 'Cestus';
    default:
      return 'Armament';
  }
}

for (const cls of CLASSES) {
  const armorWeight = pickArmorWeight(cls.allowedArmorWeights, cls.disallowMetalArmor);
  const primaryWeaponClass = cls.allowedWeaponClasses[0] ?? 'blades';
  const isMagicClass = cls.category === 'magic' || cls.category === 'support';
  const isRangedClass = cls.category === 'ranged';

  for (const sub of cls.subclasses) {
    const subSlug = sub.id.replace(/^subclass_/, '');
    const subLabel = formatSubclassLabel(sub.id);

    for (let mIdx = 0; mIdx < SET_MOTIFS.length; mIdx++) {
      const motif = SET_MOTIFS[mIdx];
      const tier = motif.tier;
      const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
      const band = ladder.band;
      const [minLv, maxLv] = TIER_LEVEL_BANDS[tier] ?? [1, 30];
      const craftLv = Math.max(1, Math.min(480, ladder.craftLevelReq));
      const setId = `set_subv1_${subSlug}_${motif.key}`;
      const setName = `${subLabel} ${motif.title} Regalia`;
      const setNameKey = `set.${setId}.name`;
      const setDescKey = `set.${setId}.desc`;
      V100_SUBCLASS_SET_STRINGS[setNameKey] = setName;
      V100_SUBCLASS_SET_STRINGS[setDescKey] =
        `Specialized ${subLabel} equipment set forged for ${motif.title} mastery (Lv ${minLv}–${maxLv}).`;

      const pieceSpecs: {
        suffix: string;
        label: string;
        slot: EquipSlotId;
        imageKey: string;
        slotWeight: number;
        isWeapon: boolean;
        isTwoHanded?: boolean;
        weaponClass?: string;
        armorW?: ArmorWeight;
        craftSkillId: ContentId;
        stationId: ContentId;
        matInputId: ContentId;
      }[] = [];

      if (motif.kind === 'armor_upper' || motif.kind === 'armor_lower') {
        const craft = getArmorCraftSkill(armorWeight);
        const matInput =
          armorWeight === 'cloth'
            ? ladder.boltItem
            : armorWeight === 'light' || armorWeight === 'medium'
              ? ladder.leatherItem
              : ladder.ingotItem;
        if (motif.kind === 'armor_upper') {
          pieceSpecs.push(
            {
              suffix: 'helm',
              label: armorWeight === 'cloth' ? 'Cowl' : 'Helm',
              slot: 'head',
              imageKey: 'item_helm',
              slotWeight: SLOT_WEIGHTS.head,
              isWeapon: false,
              armorW: armorWeight,
              craftSkillId: craft.skillId,
              stationId: craft.stationId,
              matInputId: matInput,
            },
            {
              suffix: 'chest',
              label: armorWeight === 'cloth' ? 'Vestments' : armorWeight === 'heavy' ? 'Cuirass' : 'Brigandine',
              slot: 'chest',
              imageKey: 'item_armor_chest',
              slotWeight: SLOT_WEIGHTS.chest,
              isWeapon: false,
              armorW: armorWeight,
              craftSkillId: craft.skillId,
              stationId: craft.stationId,
              matInputId: matInput,
            }
          );
        } else {
          pieceSpecs.push(
            {
              suffix: 'legs',
              label: armorWeight === 'cloth' ? 'Trousers' : 'Greaves',
              slot: 'legs',
              imageKey: 'item_armor_chest',
              slotWeight: SLOT_WEIGHTS.legs,
              isWeapon: false,
              armorW: armorWeight,
              craftSkillId: craft.skillId,
              stationId: craft.stationId,
              matInputId: matInput,
            },
            {
              suffix: 'feet',
              label: armorWeight === 'cloth' ? 'Slippers' : 'Sabatons',
              slot: 'feet',
              imageKey: 'item_boots',
              slotWeight: SLOT_WEIGHTS.feet,
              isWeapon: false,
              armorW: armorWeight,
              craftSkillId: craft.skillId,
              stationId: craft.stationId,
              matInputId: matInput,
            }
          );
        }
      } else if (motif.kind === 'weapon') {
        const craft = getWeaponCraftSkill(primaryWeaponClass);
        const matInput =
          craft.skillId === 'carpentry'
            ? ladder.plankItem
            : craft.skillId === 'enchanting'
              ? ladder.cutGemItem
              : ladder.ingotItem;
        const wLabel = getWeaponLabel(primaryWeaponClass);
        const useTwoHanded = !cls.allowShield && (primaryWeaponClass === 'bows' || primaryWeaponClass === 'staves' || primaryWeaponClass === 'polearms' || primaryWeaponClass === 'scythes');

        pieceSpecs.push({
          suffix: 'main',
          label: wLabel,
          slot: 'main_hand',
          imageKey: isMagicClass ? 'item_wand' : isRangedClass ? 'item_bow' : 'item_sword',
          slotWeight: useTwoHanded ? SLOT_WEIGHTS.weapon_2h : SLOT_WEIGHTS.main_hand,
          isWeapon: true,
          isTwoHanded: useTwoHanded,
          weaponClass: primaryWeaponClass,
          craftSkillId: craft.skillId,
          stationId: craft.stationId,
          matInputId: matInput,
        });

        if (cls.allowShield) {
          pieceSpecs.push({
            suffix: 'off',
            label: 'Aegis',
            slot: 'off_hand',
            imageKey: 'item_shield',
            slotWeight: SLOT_WEIGHTS.off_hand,
            isWeapon: true,
            weaponClass: 'shield',
            craftSkillId: 'smithing',
            stationId: 'station_forge',
            matInputId: ladder.ingotItem,
          });
        } else {
          // Pair with a signature belt/signet so 2pc weapon set bonuses always activate cleanly even for 2H classes
          pieceSpecs.push({
            suffix: 'sigil',
            label: 'Warband Sash',
            slot: 'belt',
            imageKey: 'item_gloves',
            slotWeight: SLOT_WEIGHTS.belt,
            isWeapon: false,
            craftSkillId: 'jewelrycrafting',
            stationId: 'station_jeweler_bench',
            matInputId: ladder.cutGemItem,
          });
        }
      } else if (motif.kind === 'jewelry_ring') {
        pieceSpecs.push(
          {
            suffix: 'ring',
            label: 'Signet',
            slot: 'ring_1',
            imageKey: 'item_jewelry',
            slotWeight: SLOT_WEIGHTS.ring_1,
            isWeapon: false,
            craftSkillId: 'jewelrycrafting',
            stationId: 'station_jeweler_bench',
            matInputId: ladder.cutGemItem,
          },
          {
            suffix: 'neck',
            label: 'Pendant',
            slot: 'necklace',
            imageKey: 'item_jewelry',
            slotWeight: SLOT_WEIGHTS.necklace,
            isWeapon: false,
            craftSkillId: 'jewelrycrafting',
            stationId: 'station_jeweler_bench',
            matInputId: ladder.cutGemItem,
          }
        );
      } else {
        pieceSpecs.push(
          {
            suffix: 'ear',
            label: 'Earring',
            slot: 'earring_1',
            imageKey: 'item_jewelry',
            slotWeight: SLOT_WEIGHTS.earring_1,
            isWeapon: false,
            craftSkillId: 'jewelrycrafting',
            stationId: 'station_jeweler_bench',
            matInputId: ladder.cutGemItem,
          },
          {
            suffix: 'belt',
            label: 'Cord',
            slot: 'belt',
            imageKey: 'item_gloves',
            slotWeight: SLOT_WEIGHTS.belt,
            isWeapon: false,
            craftSkillId: 'jewelrycrafting',
            stationId: 'station_jeweler_bench',
            matInputId: ladder.cutGemItem,
          }
        );
      }

      const pieceIds: ContentId[] = [];
      for (const p of pieceSpecs) {
        const itemId = `item_subv1_${subSlug}_${motif.key}_${p.suffix}`;
        const itemName = `${subLabel} ${motif.title} ${p.label}`;
        const itemNameKey = `item.${itemId}.name`;
        const itemDescKey = `item.${itemId}.desc`;
        V100_SUBCLASS_SET_STRINGS[itemNameKey] = itemName;
        V100_SUBCLASS_SET_STRINGS[itemDescKey] =
          `${setName} piece attuned to ${subLabel} combat arts.`;

        const primaryStat = computePrimaryGearStat(tier, p.slotWeight, 'common');
        const baseStats: ItemDef['baseStats'] = {};
        if (p.isWeapon && p.weaponClass !== 'shield') {
          if (isMagicClass) {
            baseStats.magicPower = primaryStat;
            baseStats.attack = Math.max(1, Math.round(primaryStat * 0.55));
          } else {
            baseStats.attack = primaryStat;
            baseStats.strength = Math.max(1, Math.round(primaryStat * 0.85));
          }
        } else if (p.weaponClass === 'shield' || p.slot === 'head' || p.slot === 'chest' || p.slot === 'legs' || p.slot === 'feet') {
          baseStats.armor = primaryStat;
          baseStats.defense = Math.max(1, Math.round(primaryStat * 0.8));
          baseStats.maxHp = Math.max(4, Math.round(primaryStat * 2.2));
        } else {
          // Jewelry / belt
          baseStats.luck = Math.max(1, Math.round(primaryStat * 0.5));
          if (isMagicClass) {
            baseStats.magicPower = primaryStat;
          } else {
            baseStats.attack = Math.max(1, Math.round(primaryStat * 0.7));
            baseStats.strength = Math.max(1, Math.round(primaryStat * 0.7));
          }
          baseStats.maxHp = Math.max(3, Math.round(primaryStat * 1.5));
        }

        const baseDurability = Math.round(120 + tier * 55);
        const baseValue = Math.max(15, Math.round(35 * Math.pow(1.38, tier - 1) * Math.max(0.4, p.slotWeight)));

        V100_SUBCLASS_SET_ITEMS.push({
          id: itemId,
          nameKey: itemNameKey,
          descriptionKey: itemDescKey,
          kind: 'equipment',
          imageKey: p.imageKey,
          materialId: ladder.metalMat,
          equipSlot: p.slot,
          weaponClass: p.weaponClass,
          armorWeight: p.armorW,
          isTwoHanded: p.isTwoHanded,
          setId,
          archetypeTag: 'subclass_armor',
          allowedClassIds: [cls.id],
          progressionBand: band,
          tierIndex: tier,
          slotWeight: p.slotWeight,
          baseStats,
          baseDurability,
          baseValue,
          stackable: false,
          tags: ['set_gear', 'subclass_set', cls.id, sub.id, `band_${band}`],
        });

        pieceIds.push(itemId);
        V100_SET_DROP_POOLS_BY_BAND[band].push(itemId);

        // Flat single-step recipe (Layer 1 refined material + secondary catalyst -> Layer 2 gear)
        const recId = `rec_subv1_${subSlug}_${motif.key}_${p.suffix}`;
        const recNameKey = `recipe.${recId}.name`;
        V100_SUBCLASS_SET_STRINGS[recNameKey] = `Craft ${itemName}`;
        const secondaryMat =
          p.matInputId === ladder.cutGemItem ? ladder.ingotItem : ladder.cutGemItem;
        const durationTicks = Math.max(20, Math.round((20 + tier * 3) / 10) * 10);

        V100_SUBCLASS_SET_RECIPES.push({
          id: recId,
          nameKey: recNameKey,
          skillId: p.craftSkillId,
          levelReq: craftLv,
          stationReq: { stationId: p.stationId, minTier: 1 },
          durationTicks,
          inputs: [
            { itemId: p.matInputId, quantity: Math.max(2, Math.min(6, Math.ceil(tier / 2) + 1)) },
            { itemId: secondaryMat, quantity: 1 },
          ],
          outputs: [{ itemId, minQty: 1, maxQty: 1 }],
          byproducts: [],
          xp: Math.round(32 * Math.pow(1.32, tier - 1)),
          masteryXp: Math.round(14 + tier * 6),
          failureChance: 0.03,
          failureRule: {
            consumeInputs: true,
            partialXpRatio: 0.25,
            wasteItemId: 'item_slag_cinder',
            toolWearMult: 1,
          },
          tierRollWeights: TIER_CRAFT_WEIGHTS[band],
          allowsHighTierCraft: band >= 3,
          unlockConditions: [],
          tags: ['set_gear', 'subclass_set', cls.id, sub.id],
        });
      }

      const bonusScale = Math.max(2, Math.round(computePrimaryGearStat(tier, 0.4, 'common') * 0.55));
      V100_SUBCLASS_SETS.push({
        id: setId,
        nameKey: setNameKey,
        descriptionKey: setDescKey,
        archetypeTag: 'subclass_armor',
        classId: cls.id,
        subclassId: sub.id,
        progressionBand: band,
        minLevel: minLv,
        maxLevel: maxLv,
        pieceItemIds: pieceIds,
        bonuses: [
          {
            requiredPieces: 2,
            label: `${motif.title} Resonance`,
            description: `+${bonusScale} ${isMagicClass ? 'Magic Power' : 'Attack & Strength'}, +${Math.round(bonusScale * 1.6)} Max HP, and +${8 + tier}% ${subLabel} signature ability potency.`,
            modifiers: isMagicClass
              ? [
                  { stat: 'magicPower', op: 'add', value: bonusScale },
                  { stat: 'maxHp', op: 'add', value: Math.round(bonusScale * 1.6) },
                  { stat: 'armor', op: 'add', value: Math.round(bonusScale * 0.6) },
                ]
              : [
                  { stat: 'attack', op: 'add', value: bonusScale },
                  { stat: 'strength', op: 'add', value: bonusScale },
                  { stat: 'maxHp', op: 'add', value: Math.round(bonusScale * 1.6) },
                ],
            subclassAbilityBoost: {
              subclassId: sub.id,
              damageMultPct: 8 + tier,
              cooldownReductionPct: Math.min(20, 4 + Math.floor(tier / 2)),
            },
          },
        ],
      });
    }
  }
}
