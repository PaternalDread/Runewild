// Runewild v1.1.0 Part 2 — Retired v1.0.0 Subclass Equipment Set Alias Table.
// All 600 legacy v1.0.0 subclass sets (1,200 items, 1,200 recipes, 1,200 masteries)
// are retired in v1.1.0 and deterministically aliased to the matching Base Class
// T1-T12 set + same Slot + Tier (never deleted from id-manifest.lock.json).

import type { ContentId, EquipmentSetDef, ItemDef, RecipeDef, StringTable } from '../../types/schema';
import { CLASSES } from '../classes';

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

const SET_MOTIFS: readonly {
  key: string;
  tier: number;
  kind: 'armor_upper' | 'armor_lower' | 'weapon' | 'jewelry_ring' | 'jewelry_charm';
}[] = [
  { key: 'initiate', tier: 1, kind: 'armor_upper' },
  { key: 'wayfarer', tier: 2, kind: 'weapon' },
  { key: 'ironbound', tier: 3, kind: 'jewelry_ring' },
  { key: 'steelheart', tier: 4, kind: 'armor_lower' },
  { key: 'oathkeeper', tier: 4, kind: 'weapon' },
  { key: 'silvercrest', tier: 5, kind: 'armor_upper' },
  { key: 'mithrilweave', tier: 6, kind: 'jewelry_charm' },
  { key: 'dawnbreaker', tier: 7, kind: 'weapon' },
  { key: 'runeforged', tier: 8, kind: 'armor_upper' },
  { key: 'starforged', tier: 8, kind: 'jewelry_ring' },
  { key: 'leybound', tier: 9, kind: 'armor_lower' },
  { key: 'aetherial', tier: 10, kind: 'weapon' },
  { key: 'celestial', tier: 11, kind: 'armor_upper' },
  { key: 'worldstone', tier: 12, kind: 'jewelry_charm' },
  { key: 'sovereign', tier: 12, kind: 'weapon' },
];

export const V110_RETIRED_SUBV1_ALIASES: Record<string, string> = {};

for (const cls of CLASSES) {
  const primaryWeaponClass = cls.allowedWeaponClasses[0] ?? 'blades';
  const useTwoHanded =
    !cls.allowShield &&
    (primaryWeaponClass === 'bows' ||
      primaryWeaponClass === 'staves' ||
      primaryWeaponClass === 'polearms' ||
      primaryWeaponClass === 'scythes');

  for (const sub of cls.subclasses) {
    const subSlug = sub.id.replace(/^subclass_/, '');
    for (const motif of SET_MOTIFS) {
      const tier = motif.tier;
      const oldSetId = `set_subv1_${subSlug}_${motif.key}`;
      const newSetId = `set_${cls.id}_t${tier}`;
      V110_RETIRED_SUBV1_ALIASES[oldSetId] = newSetId;

      const pairs: [string, string][] =
        motif.kind === 'armor_upper'
          ? [
              ['helm', 'helm'],
              ['chest', 'chest'],
            ]
          : motif.kind === 'armor_lower'
            ? [
                ['legs', 'legs'],
                ['feet', 'feet'],
              ]
            : motif.kind === 'weapon'
              ? [
                  ['main', useTwoHanded ? '2h' : 'main'],
                  [cls.allowShield ? 'off' : 'sigil', cls.allowShield ? 'off' : 'belt'],
                ]
              : motif.kind === 'jewelry_ring'
                ? [
                    ['ring', 'ring1'],
                    ['neck', 'neck'],
                  ]
                : [
                    ['ear', 'ear1'],
                    ['belt', 'belt'],
                  ];

      for (const [oldSuffix, newSuffix] of pairs) {
        const oldItemId = `item_subv1_${subSlug}_${motif.key}_${oldSuffix}`;
        const newItemId = `item_${cls.id}_t${tier}_${newSuffix}`;
        const oldRecId = `rec_subv1_${subSlug}_${motif.key}_${oldSuffix}`;
        const newRecId = `rec_craft_${cls.id}_t${tier}_${newSuffix}`;
        V110_RETIRED_SUBV1_ALIASES[oldItemId] = newItemId;
        V110_RETIRED_SUBV1_ALIASES[oldRecId] = newRecId;
        V110_RETIRED_SUBV1_ALIASES[`mast_${oldRecId}`] = `mast_${newRecId}`;
      }
    }
  }
}
