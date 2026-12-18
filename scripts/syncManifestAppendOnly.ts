import fs from 'node:fs';
import path from 'node:path';
import { SHIPPED_CONTENT_BUNDLE } from '../src/content/bundle';

const lockPath = path.resolve(process.cwd(), 'src/content/id-manifest.lock.json');
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
  manifestVersion: number;
  contentVersion: string;
  shippedIds: Record<string, string[]>;
  deprecatedAliases: Record<string, string>;
};

const bundleByNs: Record<string, { id: string }[] | undefined> = {
  skills: SHIPPED_CONTENT_BUNDLE.skills,
  actions: SHIPPED_CONTENT_BUNDLE.actions,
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

let addedTotal = 0;
for (const [ns, list] of Object.entries(bundleByNs)) {
  if (!list) continue;
  if (!lock.shippedIds[ns]) lock.shippedIds[ns] = [];
  const existing = new Set(lock.shippedIds[ns]);
  let addedNs = 0;
  for (const entry of list) {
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

lock.contentVersion = '1.0.0';
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
console.log(`Manifest append-only sync complete: +${addedTotal} total new IDs.`);
