import fs from 'node:fs';
import path from 'node:path';
import { SHIPPED_CONTENT_BUNDLE } from '../src/content/bundle';
import { SCRAPPED_CATEGORY_SET_ALIASES, V110_PART2_RETIRED_ALIASES } from '../src/content/sets';
import { V110_PART3_RETIRED_CONSUMABLE_ALIASES } from '../src/content/items/v100Consumables';

const lockPath = path.resolve(process.cwd(), 'src/content/id-manifest.lock.json');
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
  manifestVersion: number;
  contentVersion: string;
  shippedIds: Record<string, string[]>;
  deprecatedAliases: Record<string, string>;
  retiredIds?: Record<string, { aliasTo: string; deprecatedIn: string }>;
};

const bundleByNs: Record<string, { id: string }[] | undefined> = {
  skills: SHIPPED_CONTENT_BUNDLE.skills,
  actions: SHIPPED_CONTENT_BUNDLE.actions,
  masteries: SHIPPED_CONTENT_BUNDLE.masteries,
  passives: SHIPPED_CONTENT_BUNDLE.passives,
  materials: SHIPPED_CONTENT_BUNDLE.materials,
  itemTiers: SHIPPED_CONTENT_BUNDLE.itemTiers,
  items: SHIPPED_CONTENT_BUNDLE.items,
  recipes: SHIPPED_CONTENT_BUNDLE.recipes,
  stations: SHIPPED_CONTENT_BUNDLE.stations,
  tools: SHIPPED_CONTENT_BUNDLE.tools,
  milestones: SHIPPED_CONTENT_BUNDLE.milestones,
  races: SHIPPED_CONTENT_BUNDLE.races,
  classes: SHIPPED_CONTENT_BUNDLE.classes,
  abilities: SHIPPED_CONTENT_BUNDLE.abilities,
  enemies: SHIPPED_CONTENT_BUNDLE.enemies,
  lootTables: SHIPPED_CONTENT_BUNDLE.lootTables,
  dungeons: SHIPPED_CONTENT_BUNDLE.dungeons,
  shops: SHIPPED_CONTENT_BUNDLE.shops,
  regions: SHIPPED_CONTENT_BUNDLE.regions,
  factions: SHIPPED_CONTENT_BUNDLE.factions,
  npcs: SHIPPED_CONTENT_BUNDLE.npcs,
  quests: SHIPPED_CONTENT_BUNDLE.quests,
  dialogues: SHIPPED_CONTENT_BUNDLE.dialogues,
  loreEntries: SHIPPED_CONTENT_BUNDLE.loreEntries,
  equipmentSets: SHIPPED_CONTENT_BUNDLE.equipmentSets,
};

const allActiveIds = new Set<string>();
let addedTotal = 0;
for (const [ns, list] of Object.entries(bundleByNs)) {
  if (!list) continue;
  if (!lock.shippedIds[ns]) lock.shippedIds[ns] = [];
  const existing = new Set(lock.shippedIds[ns]);
  let addedNs = 0;
  for (const entry of list) {
    allActiveIds.add(entry.id);
    if (!existing.has(entry.id)) {
      lock.shippedIds[ns].push(entry.id);
      existing.add(entry.id);
      addedNs += 1;
      addedTotal += 1;
    }
  }
  if (addedNs > 0) {
    console.log(`Appended ${addedNs} new ID(s) to shippedIds["${ns}"]`);
  }
}

const ALL_V110_RETIRED_ALIASES: Record<string, string> = {
  ...V110_PART2_RETIRED_ALIASES,
  ...V110_PART3_RETIRED_CONSUMABLE_ALIASES,
};

// Re-target any legacy pre-v1.1.0 deprecatedAliases pointing at retired v1.1.0 IDs
// (strictly preserves all keys in deprecatedAliases & shippedIds)
for (const [oldId, targetId] of Object.entries(lock.deprecatedAliases)) {
  if (SCRAPPED_CATEGORY_SET_ALIASES[oldId] && allActiveIds.has(SCRAPPED_CATEGORY_SET_ALIASES[oldId])) {
    lock.deprecatedAliases[oldId] = SCRAPPED_CATEGORY_SET_ALIASES[oldId];
  } else if (ALL_V110_RETIRED_ALIASES[targetId] && allActiveIds.has(ALL_V110_RETIRED_ALIASES[targetId])) {
    lock.deprecatedAliases[oldId] = ALL_V110_RETIRED_ALIASES[targetId];
  }
}

// Populate v1.1.0 retiredIds for every retired ID (append-only; requires aliasTo + deprecatedIn)
if (!lock.retiredIds) {
  lock.retiredIds = {};
}
let retiredAdded = 0;
for (const [oldId, newId] of Object.entries(ALL_V110_RETIRED_ALIASES)) {
  if (allActiveIds.has(oldId)) continue;
  if (!allActiveIds.has(newId)) {
    throw new Error(`Retired alias "${oldId}" -> "${newId}" targets a non-active ID!`);
  }
  if (!lock.retiredIds[oldId]) {
    retiredAdded += 1;
  }
  lock.retiredIds[oldId] = {
    aliasTo: newId,
    deprecatedIn: 'v1.1.0',
  };
}

lock.contentVersion = '1.1.0';
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
console.log(
  `Manifest append-only sync complete: +${addedTotal} new shipped IDs, +${retiredAdded} retiredIds entries (total retiredIds=${Object.keys(lock.retiredIds).length}).`
);
