import type { ContentBundle } from '../content/bundle';
import type { ContentId } from '../types/schema';
import {
  CONSUMABLE_FAMILIES,
  CONSUMABLE_TIER_MATRIX_EXEMPT_IDS,
  CONSUMABLE_TIER_TO_RARITY,
  VALID_CONSUMABLE_SKILL_CATEGORIES,
} from '../content/items/v100Consumables';

export interface ContentLintIssue {
  file: string;
  field: string;
  reason: string;
}

export interface ContentLintReport {
  ok: boolean;
  issues: ContentLintIssue[];
  stats: {
    skills: number;
    actions: number;
    materials: number;
    items: number;
    recipes: number;
    stations: number;
    regions: number;
    factions: number;
    dagNodes: number;
    dagEdges: number;
  };
}

export function formatLintIssue(issue: ContentLintIssue): string {
  return `[${issue.file}] [${issue.field}] [${issue.reason}]`;
}

function checkUniqueIds(
  file: string,
  field: string,
  records: ReadonlyArray<{ id: string }>,
  issues: ContentLintIssue[]
): Set<string> {
  const seen = new Set<string>();
  for (const rec of records) {
    if (!rec.id || rec.id.trim().length === 0) {
      issues.push({ file, field, reason: 'Empty content ID found.' });
      continue;
    }
    if (seen.has(rec.id)) {
      issues.push({
        file,
        field: `${field}.${rec.id}`,
        reason: `Duplicate ID "${rec.id}".`,
      });
    }
    seen.add(rec.id);
  }
  return seen;
}

export function lintContentBundle(bundle: ContentBundle): ContentLintReport {
  const issues: ContentLintIssue[] = [];

  // 1. ID Uniqueness
  const skillIds = checkUniqueIds('src/content/skills/index.ts', 'skills', bundle.skills, issues);
  const actionIds = checkUniqueIds('src/content/skills/index.ts', 'actions', bundle.actions, issues);
  const masteryIds = checkUniqueIds('src/content/skills/index.ts', 'masteries', bundle.masteries, issues);
  const milestoneIds = checkUniqueIds('src/content/skills/index.ts', 'milestones', bundle.milestones, issues);
  const passiveIds = checkUniqueIds('src/content/skills/index.ts', 'passives', bundle.passives, issues);
  const itemTierIds = checkUniqueIds('src/content/items/itemTiers.ts', 'itemTiers', bundle.itemTiers, issues);
  const materialIds = checkUniqueIds('src/content/materials/index.ts', 'materials', bundle.materials, issues);
  const itemIds = checkUniqueIds('src/content/items/index.ts', 'items', bundle.items, issues);
  const toolIds = checkUniqueIds('src/content/items/index.ts', 'tools', bundle.tools, issues);
  const setIds = checkUniqueIds('src/content/sets/index.ts', 'equipmentSets', bundle.equipmentSets ?? [], issues);
  const shopIds = checkUniqueIds('src/content/economy/shops.ts', 'shops', bundle.shops ?? [], issues);
  const stationIds = checkUniqueIds('src/content/stations/index.ts', 'stations', bundle.stations, issues);
  const recipeIds = checkUniqueIds('src/content/recipes/index.ts', 'recipes', bundle.recipes, issues);
  const raceIds = checkUniqueIds('src/content/races/index.ts', 'races', bundle.races, issues);
  const classIds = checkUniqueIds('src/content/classes/index.ts', 'classes', bundle.classes, issues);
  const resourceIds = checkUniqueIds('src/content/combat/index.ts', 'resources', bundle.resources ?? [], issues);
  const abilityIds = checkUniqueIds('src/content/combat/index.ts', 'abilities', bundle.abilities ?? [], issues);
  const enemyIds = checkUniqueIds('src/content/enemies/index.ts', 'enemies', bundle.enemies, issues);
  const lootTableIds = checkUniqueIds('src/content/enemies/index.ts', 'lootTables', bundle.lootTables, issues);
  const statusEffectIds = checkUniqueIds('src/content/enemies/index.ts', 'statusEffects', bundle.statusEffects, issues);
  const dungeonIds = checkUniqueIds('src/content/dungeons/index.ts', 'dungeons', bundle.dungeons, issues);
  const regionIds = checkUniqueIds('src/content/regions/index.ts', 'regions', bundle.regions, issues);
  const factionIds = checkUniqueIds('src/content/factions/index.ts', 'factions', bundle.factions, issues);
  const questIds = checkUniqueIds('src/content/quests/index.ts', 'quests', bundle.quests, issues);
  const npcIds = checkUniqueIds('src/content/dialogue/index.ts', 'npcs', bundle.npcs, issues);
  const dialogueIds = checkUniqueIds('src/content/dialogue/index.ts', 'dialogues', bundle.dialogues, issues);
  const loreIds = checkUniqueIds('src/content/lore/index.ts', 'loreEntries', bundle.loreEntries, issues);
  checkUniqueIds('src/content/events/index.ts', 'worldEvents', bundle.worldEvents, issues);

  const allActiveIds = new Set<string>([
    ...skillIds,
    ...actionIds,
    ...masteryIds,
    ...milestoneIds,
    ...passiveIds,
    ...itemTierIds,
    ...materialIds,
    ...itemIds,
    ...toolIds,
    ...setIds,
    ...shopIds,
    ...stationIds,
    ...recipeIds,
    ...raceIds,
    ...classIds,
    ...resourceIds,
    ...abilityIds,
    ...enemyIds,
    ...lootTableIds,
    ...statusEffectIds,
    ...dungeonIds,
    ...regionIds,
    ...factionIds,
    ...questIds,
    ...npcIds,
    ...dialogueIds,
    ...loreIds,
  ]);

  const domainIdSets: Record<string, Set<string>> = {
    skills: skillIds,
    actions: actionIds,
    masteries: masteryIds,
    milestones: milestoneIds,
    passives: passiveIds,
    itemTiers: itemTierIds,
    materials: materialIds,
    items: itemIds,
    tools: toolIds,
    equipmentSets: setIds,
    shops: shopIds,
    stations: stationIds,
    recipes: recipeIds,
    races: raceIds,
    classes: classIds,
    resources: resourceIds,
    abilities: abilityIds,
    enemies: enemyIds,
    lootTables: lootTableIds,
    statusEffects: statusEffectIds,
    dungeons: dungeonIds,
    regions: regionIds,
    factions: factionIds,
    quests: questIds,
    npcs: npcIds,
    dialogues: dialogueIds,
    loreEntries: loreIds,
  };

  // 2. ID Stability, Deprecated Aliases & v1.1.0 Manifest Retirement Rules
  const aliases: Record<string, string> = { ...(bundle.idManifestLock.deprecatedAliases ?? {}) };
  const retiredIds = bundle.idManifestLock.retiredIds ?? {};

  for (const [aliasId, targetId] of Object.entries(bundle.idManifestLock.deprecatedAliases ?? {})) {
    if (allActiveIds.has(aliasId)) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `deprecatedAliases.${aliasId}`,
        reason: `Deprecated alias "${aliasId}" collides with an active ID (ID reuse forbidden).`,
      });
    }
    if (!allActiveIds.has(targetId)) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `deprecatedAliases.${aliasId}`,
        reason: `Deprecated alias target "${targetId}" does not resolve to an active content ID.`,
      });
    }
  }

  for (const [retiredId, entry] of Object.entries(retiredIds)) {
    const aliasTo = typeof entry?.aliasTo === 'string' ? entry.aliasTo.trim() : '';
    const deprecatedIn = typeof entry?.deprecatedIn === 'string' ? entry.deprecatedIn.trim() : '';

    if (allActiveIds.has(retiredId)) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `retiredIds.${retiredId}`,
        reason: `Retired ID "${retiredId}" collides with an active ID (ID reuse forbidden).`,
      });
    }
    if (!aliasTo) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `retiredIds.${retiredId}.aliasTo`,
        reason: `Retired ID "${retiredId}" is missing required aliasTo target.`,
      });
    } else if (aliasTo === retiredId) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `retiredIds.${retiredId}.aliasTo`,
        reason: `Retired ID "${retiredId}" cannot aliasTo itself.`,
      });
    } else if (!allActiveIds.has(aliasTo)) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `retiredIds.${retiredId}.aliasTo`,
        reason: `Retired ID "${retiredId}" aliasTo target "${aliasTo}" does not resolve to an active content ID.`,
      });
    } else {
      aliases[retiredId] = aliasTo;
    }

    if (!deprecatedIn) {
      issues.push({
        file: 'src/content/id-manifest.lock.json',
        field: `retiredIds.${retiredId}.deprecatedIn`,
        reason: `Retired ID "${retiredId}" is missing required deprecatedIn version stamp (e.g. "v1.1.0").`,
      });
    }
  }

  const legacyDeprecatedAliases = bundle.idManifestLock.deprecatedAliases ?? {};
  for (const [domain, lockedList] of Object.entries(bundle.idManifestLock.shippedIds)) {
    const activeSet = domainIdSets[domain];
    if (!activeSet) continue;
    for (const lockedId of lockedList) {
      if (!activeSet.has(lockedId)) {
        const retiredEntry = retiredIds[lockedId];
        const retiredAlias = typeof retiredEntry?.aliasTo === 'string' ? retiredEntry.aliasTo.trim() : '';
        const retiredVersion =
          typeof retiredEntry?.deprecatedIn === 'string' ? retiredEntry.deprecatedIn.trim() : '';
        const hasValidRetirement = Boolean(retiredAlias && retiredVersion && activeSet.has(retiredAlias));
        const legacyAlias = legacyDeprecatedAliases[lockedId];
        const hasValidLegacyAlias = Boolean(!retiredEntry && legacyAlias && activeSet.has(legacyAlias));
        if (!hasValidRetirement && !hasValidLegacyAlias) {
          issues.push({
            file: 'src/content/id-manifest.lock.json',
            field: `shippedIds.${domain}`,
            reason: `Shipped ID "${lockedId}" was removed or renamed without a valid retiredIds entry (requires both aliasTo -> active ID and deprecatedIn).`,
          });
        }
      }
    }
  }

  const resolve = (id: ContentId): ContentId => aliases[id] ?? id;

  const checkStringKey = (file: string, field: string, key: string) => {
    if (!key || !(key in bundle.strings)) {
      issues.push({
        file,
        field,
        reason: `Missing stringKey "${key}" in StringTable.`,
      });
    }
  };

  const checkImageKey = (file: string, field: string, key: string) => {
    if (!key || !(key in bundle.assetManifest)) {
      issues.push({
        file,
        field,
        reason: `Missing imageKey "${key}" in AssetManifest.`,
      });
    }
  };

  const stationMaxTier = new Map<string, number>();
  for (const st of bundle.stations) {
    stationMaxTier.set(st.id, Math.max(0, ...st.tiers.map((t) => t.tier)));
  }
  const toolTypes = new Set(bundle.tools.map((t) => t.toolType));

  // 3. Skills, Actions, Masteries, Milestones, Passives
  for (const skill of bundle.skills) {
    const file = 'src/content/skills/index.ts';
    checkStringKey(file, `skills.${skill.id}.nameKey`, skill.nameKey);
    checkStringKey(file, `skills.${skill.id}.descriptionKey`, skill.descriptionKey);
    checkImageKey(file, `skills.${skill.id}.imageKey`, skill.imageKey);

    for (const aid of skill.actionIds) {
      if (!actionIds.has(resolve(aid))) {
        issues.push({ file, field: `skills.${skill.id}.actionIds`, reason: `Unknown actionId "${aid}".` });
      }
    }
    for (const pid of skill.passiveIds) {
      if (!passiveIds.has(resolve(pid))) {
        issues.push({ file, field: `skills.${skill.id}.passiveIds`, reason: `Unknown passiveId "${pid}".` });
      }
    }
    for (const msid of skill.milestoneIds) {
      if (!milestoneIds.has(resolve(msid))) {
        issues.push({ file, field: `skills.${skill.id}.milestoneIds`, reason: `Unknown milestoneId "${msid}".` });
      }
    }
    for (const edge of skill.synergyEdges) {
      if (!skillIds.has(resolve(edge.sourceSkillId))) {
        issues.push({ file, field: `skills.${skill.id}.synergyEdges`, reason: `Unknown sourceSkillId "${edge.sourceSkillId}".` });
      }
      if (!skillIds.has(resolve(edge.targetSkillId))) {
        issues.push({ file, field: `skills.${skill.id}.synergyEdges`, reason: `Unknown targetSkillId "${edge.targetSkillId}".` });
      }
      if (edge.perLevels <= 0) {
        issues.push({ file, field: `skills.${skill.id}.synergyEdges`, reason: `perLevels must be > 0.` });
      }
      checkStringKey(file, `skills.${skill.id}.synergyEdges.descriptionKey`, edge.descriptionKey);
    }
  }

  for (const act of bundle.actions) {
    const file = 'src/content/skills/index.ts';
    checkStringKey(file, `actions.${act.id}.nameKey`, act.nameKey);
    if (!skillIds.has(resolve(act.skillId))) {
      issues.push({ file, field: `actions.${act.id}.skillId`, reason: `Unknown skillId "${act.skillId}".` });
    }
    if (!masteryIds.has(resolve(act.masteryId))) {
      issues.push({ file, field: `actions.${act.id}.masteryId`, reason: `Unknown masteryId "${act.masteryId}".` });
    }
    if (act.durationTicks < 10 || act.durationTicks % 10 !== 0 || !Number.isInteger(act.durationTicks)) {
      issues.push({
        file,
        field: `actions.${act.id}.durationTicks`,
        reason: `Skill action durationTicks (${act.durationTicks}) must be an integer multiple of 10 (>= 10).`,
      });
    }
    if (act.levelReq < 1 || act.xp < 0 || act.masteryXp < 0 || act.failureChance < 0 || act.failureChance > 1) {
      issues.push({
        file,
        field: `actions.${act.id}`,
        reason: 'Invalid numeric bounds on levelReq/xp/masteryXp/failureChance.',
      });
    }
    for (const inp of act.inputs) {
      if (!itemIds.has(resolve(inp.itemId))) {
        issues.push({ file, field: `actions.${act.id}.inputs`, reason: `Unknown itemId "${inp.itemId}".` });
      }
      if (inp.quantity < 1) {
        issues.push({ file, field: `actions.${act.id}.inputs`, reason: `Input quantity must be >= 1.` });
      }
    }
    for (const out of act.outputs) {
      if (!itemIds.has(resolve(out.itemId))) {
        issues.push({ file, field: `actions.${act.id}.outputs`, reason: `Unknown itemId "${out.itemId}".` });
      }
      if (out.minQty < 1 || out.minQty > out.maxQty) {
        issues.push({ file, field: `actions.${act.id}.outputs`, reason: `Invalid minQty/maxQty range.` });
      }
    }
    if (act.failureRule.wasteItemId && !itemIds.has(resolve(act.failureRule.wasteItemId))) {
      issues.push({
        file,
        field: `actions.${act.id}.failureRule.wasteItemId`,
        reason: `Unknown wasteItemId "${act.failureRule.wasteItemId}".`,
      });
    }
    if (act.stationReq) {
      if (!stationIds.has(resolve(act.stationReq.stationId))) {
        issues.push({ file, field: `actions.${act.id}.stationReq`, reason: `Unknown stationId "${act.stationReq.stationId}".` });
      } else if ((stationMaxTier.get(resolve(act.stationReq.stationId)) ?? 0) < act.stationReq.minTier) {
        issues.push({ file, field: `actions.${act.id}.stationReq.minTier`, reason: `Requested station tier exceeds station max tier.` });
      }
    }
    if (act.toolReq && !toolTypes.has(act.toolReq.toolType)) {
      issues.push({ file, field: `actions.${act.id}.toolReq`, reason: `Unknown toolType "${act.toolReq.toolType}".` });
    }
  }

  for (const mast of bundle.masteries) {
    const file = 'src/content/skills/index.ts';
    if (!actionIds.has(resolve(mast.actionId)) && !recipeIds.has(resolve(mast.actionId))) {
      issues.push({ file, field: `masteries.${mast.id}.actionId`, reason: `Unknown actionId/recipeId "${mast.actionId}".` });
    }
    for (const cp of mast.checkpoints) {
      checkStringKey(file, `masteries.${mast.id}.checkpoints`, cp.effectKey);
    }
  }

  for (const ms of bundle.milestones) {
    const file = 'src/content/skills/index.ts';
    checkStringKey(file, `milestones.${ms.id}.nameKey`, ms.nameKey);
    if (!skillIds.has(resolve(ms.skillId))) {
      issues.push({ file, field: `milestones.${ms.id}.skillId`, reason: `Unknown skillId "${ms.skillId}".` });
    }
    if (ms.rewards.unlockActionId && !actionIds.has(resolve(ms.rewards.unlockActionId))) {
      issues.push({ file, field: `milestones.${ms.id}.rewards.unlockActionId`, reason: `Unknown actionId "${ms.rewards.unlockActionId}".` });
    }
  }

  for (const pas of bundle.passives) {
    const file = 'src/content/skills/index.ts';
    checkStringKey(file, `passives.${pas.id}.nameKey`, pas.nameKey);
    if (!skillIds.has(resolve(pas.skillId))) {
      issues.push({ file, field: `passives.${pas.id}.skillId`, reason: `Unknown skillId "${pas.skillId}".` });
    }
    if (!actionIds.has(resolve(pas.actionId))) {
      issues.push({ file, field: `passives.${pas.id}.actionId`, reason: `Unknown actionId "${pas.actionId}".` });
    }
    if (pas.cycleMultiplierTicks < 10 || pas.cycleMultiplierTicks % 10 !== 0) {
      issues.push({
        file,
        field: `passives.${pas.id}.cycleMultiplierTicks`,
        reason: `Passive cycleMultiplierTicks (${pas.cycleMultiplierTicks}) must be multiple of 10 (>= 10).`,
      });
    }
    if (pas.stationReq && !stationIds.has(resolve(pas.stationReq.stationId))) {
      issues.push({ file, field: `passives.${pas.id}.stationReq`, reason: `Unknown stationId "${pas.stationReq.stationId}".` });
    }
  }

  // 4. ItemTiers, Materials, Items, Tools, Stations
  bundle.itemTiers.forEach((tier, idx) => {
    checkStringKey('src/content/items/itemTiers.ts', `itemTiers.${tier.id}.nameKey`, tier.nameKey);
    if (tier.rank !== idx) {
      issues.push({
        file: 'src/content/items/itemTiers.ts',
        field: `itemTiers.${tier.id}.rank`,
        reason: `Expected sequential rank ${idx}, got ${tier.rank}.`,
      });
    }
  });

  for (const mat of bundle.materials) {
    const file = 'src/content/materials/index.ts';
    checkStringKey(file, `materials.${mat.id}.nameKey`, mat.nameKey);
    if (!itemTierIds.has(mat.maxItemTierCeiling)) {
      issues.push({ file, field: `materials.${mat.id}.maxItemTierCeiling`, reason: `Unknown itemTier "${mat.maxItemTierCeiling}".` });
    }
    if (mat.tierIndex < 1 || mat.levelBand[0] > mat.levelBand[1] || mat.baseStat <= 0) {
      issues.push({ file, field: `materials.${mat.id}`, reason: 'Invalid numeric range on tierIndex/levelBand/baseStat.' });
    }
  }

  for (const item of bundle.items) {
    const file = 'src/content/items/index.ts';
    checkStringKey(file, `items.${item.id}.nameKey`, item.nameKey);
    checkStringKey(file, `items.${item.id}.descriptionKey`, item.descriptionKey);
    checkImageKey(file, `items.${item.id}.imageKey`, item.imageKey);
    if (item.materialId && !materialIds.has(resolve(item.materialId))) {
      issues.push({ file, field: `items.${item.id}.materialId`, reason: `Unknown materialId "${item.materialId}".` });
    }
    if (item.consumeEffect?.statusEffectId && !statusEffectIds.has(resolve(item.consumeEffect.statusEffectId))) {
      issues.push({ file, field: `items.${item.id}.consumeEffect.statusEffectId`, reason: `Unknown statusEffectId "${item.consumeEffect.statusEffectId}".` });
    }
    if (item.repairCost?.materialItemId && !itemIds.has(resolve(item.repairCost.materialItemId))) {
      issues.push({ file, field: `items.${item.id}.repairCost.materialItemId`, reason: `Unknown itemId "${item.repairCost.materialItemId}".` });
    }
    if (item.salvageOutputs) {
      for (const sout of item.salvageOutputs) {
        if (!itemIds.has(resolve(sout.itemId))) {
          issues.push({ file, field: `items.${item.id}.salvageOutputs`, reason: `Unknown itemId "${sout.itemId}".` });
        }
      }
    }
    if (item.baseValue < 0 || item.baseDurability < 0) {
      issues.push({ file, field: `items.${item.id}`, reason: 'Negative baseValue or baseDurability.' });
    }
    if (item.requiredSkillLevels) {
      for (const req of item.requiredSkillLevels) {
        if (!skillIds.has(resolve(req.skillId))) {
          issues.push({ file, field: `items.${item.id}.requiredSkillLevels`, reason: `Unknown skillId "${req.skillId}".` });
        }
      }
    }
  }

  for (const shop of bundle.shops ?? []) {
    const file = 'src/content/economy/shops.ts';
    checkStringKey(file, `shops.${shop.id}.nameKey`, shop.nameKey);
    checkStringKey(file, `shops.${shop.id}.descriptionKey`, shop.descriptionKey);
    if (!regionIds.has(resolve(shop.regionId))) {
      issues.push({ file, field: `shops.${shop.id}.regionId`, reason: `Unknown regionId "${shop.regionId}".` });
    }
    if (shop.sellPriceMult >= shop.buyPriceMult) {
      issues.push({ file, field: `shops.${shop.id}`, reason: 'Shop sellPriceMult must be strictly < buyPriceMult to prevent buy/sell arbitrage.' });
    }
    for (const entry of [...shop.baseStock, ...shop.rotatingPool]) {
      if (!itemIds.has(resolve(entry.itemId))) {
        issues.push({ file, field: `shops.${shop.id}.stock`, reason: `Unknown itemId "${entry.itemId}".` });
      }
      if (!itemTierIds.has(entry.tier)) {
        issues.push({ file, field: `shops.${shop.id}.stock`, reason: `Unknown tier "${entry.tier}".` });
      }
    }
  }

  for (const tool of bundle.tools) {
    if (!itemIds.has(resolve(tool.itemId))) {
      issues.push({ file: 'src/content/items/index.ts', field: `tools.${tool.id}.itemId`, reason: `Unknown itemId "${tool.itemId}".` });
    }
    if (tool.tier < 1 || tool.maxDurability <= 0) {
      issues.push({ file: 'src/content/items/index.ts', field: `tools.${tool.id}`, reason: 'Invalid tool tier or maxDurability.' });
    }
  }

  for (const eqSet of bundle.equipmentSets ?? []) {
    const file = 'src/content/sets/index.ts';
    checkStringKey(file, `equipmentSets.${eqSet.id}.nameKey`, eqSet.nameKey);
    checkStringKey(file, `equipmentSets.${eqSet.id}.descriptionKey`, eqSet.descriptionKey);
    if (eqSet.classId && !classIds.has(resolve(eqSet.classId))) {
      issues.push({ file, field: `equipmentSets.${eqSet.id}.classId`, reason: `Unknown classId "${eqSet.classId}".` });
    }
    for (const pid of eqSet.pieceItemIds) {
      if (!itemIds.has(resolve(pid))) {
        issues.push({ file, field: `equipmentSets.${eqSet.id}.pieceItemIds`, reason: `Unknown piece itemId "${pid}".` });
      }
    }
  }

  for (const station of bundle.stations) {
    const file = 'src/content/stations/index.ts';
    checkStringKey(file, `stations.${station.id}.nameKey`, station.nameKey);
    checkImageKey(file, `stations.${station.id}.imageKey`, station.imageKey);
    for (const tier of station.tiers) {
      checkStringKey(file, `stations.${station.id}.tiers.${tier.tier}.nameKey`, tier.nameKey);
      for (const cost of tier.buildCost) {
        if (!itemIds.has(resolve(cost.itemId))) {
          issues.push({ file, field: `stations.${station.id}.tiers.${tier.tier}.buildCost`, reason: `Unknown itemId "${cost.itemId}".` });
        }
      }
    }
  }

  // 5. Recipes + Kahn's Topological Sort for Crafting DAG Acyclicity
  const dagNodes = new Set<string>();
  const adjacency = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();
  let dagEdges = 0;

  const ensureNode = (id: string) => {
    if (!dagNodes.has(id)) {
      dagNodes.add(id);
      adjacency.set(id, new Set());
      inDegree.set(id, 0);
    }
  };

  for (const recipe of bundle.recipes) {
    const file = 'src/content/recipes/index.ts';
    checkStringKey(file, `recipes.${recipe.id}.nameKey`, recipe.nameKey);
    if (!skillIds.has(resolve(recipe.skillId))) {
      issues.push({ file, field: `recipes.${recipe.id}.skillId`, reason: `Unknown skillId "${recipe.skillId}".` });
    }
    if (recipe.durationTicks < 10 || recipe.durationTicks % 10 !== 0 || !Number.isInteger(recipe.durationTicks)) {
      issues.push({
        file,
        field: `recipes.${recipe.id}.durationTicks`,
        reason: `Recipe durationTicks (${recipe.durationTicks}) must be an integer multiple of 10 (>= 10).`,
      });
    }
    if (recipe.levelReq < 1 || recipe.xp < 0 || recipe.failureChance < 0 || recipe.failureChance > 1) {
      issues.push({ file, field: `recipes.${recipe.id}`, reason: 'Invalid numeric bounds on levelReq/xp/failureChance.' });
    }
    if (recipe.stationReq) {
      if (!stationIds.has(resolve(recipe.stationReq.stationId))) {
        issues.push({ file, field: `recipes.${recipe.id}.stationReq`, reason: `Unknown stationId "${recipe.stationReq.stationId}".` });
      } else if ((stationMaxTier.get(resolve(recipe.stationReq.stationId)) ?? 0) < recipe.stationReq.minTier) {
        issues.push({ file, field: `recipes.${recipe.id}.stationReq.minTier`, reason: `Requested station tier exceeds station max tier.` });
      }
    }
    if (recipe.toolReq && !toolTypes.has(recipe.toolReq.toolType)) {
      issues.push({ file, field: `recipes.${recipe.id}.toolReq`, reason: `Unknown toolType "${recipe.toolReq.toolType}".` });
    }
    if (recipe.masteryId && !masteryIds.has(resolve(recipe.masteryId))) {
      issues.push({ file, field: `recipes.${recipe.id}.masteryId`, reason: `Unknown masteryId "${recipe.masteryId}".` });
    }
    if (recipe.failureRule?.wasteItemId && !itemIds.has(resolve(recipe.failureRule.wasteItemId))) {
      issues.push({ file, field: `recipes.${recipe.id}.failureRule.wasteItemId`, reason: `Unknown wasteItemId "${recipe.failureRule.wasteItemId}".` });
    }
    let totalWeight = 0;
    for (const [tierKey, weight] of Object.entries(recipe.tierRollWeights)) {
      if (!itemTierIds.has(tierKey)) {
        issues.push({ file, field: `recipes.${recipe.id}.tierRollWeights`, reason: `Unknown tier "${tierKey}".` });
      }
      if (weight < 0) {
        issues.push({ file, field: `recipes.${recipe.id}.tierRollWeights.${tierKey}`, reason: 'Weight cannot be negative.' });
      }
      totalWeight += weight;
    }
    if (totalWeight <= 0) {
      issues.push({ file, field: `recipes.${recipe.id}.tierRollWeights`, reason: 'Sum of tierRollWeights must be > 0.' });
    }

    for (const inp of recipe.inputs) {
      if (!itemIds.has(resolve(inp.itemId))) {
        issues.push({ file, field: `recipes.${recipe.id}.inputs`, reason: `Unknown itemId "${inp.itemId}".` });
      }
    }
    for (const out of recipe.outputs) {
      if (!itemIds.has(resolve(out.itemId))) {
        issues.push({ file, field: `recipes.${recipe.id}.outputs`, reason: `Unknown itemId "${out.itemId}".` });
      }
      if (out.minQty < 1 || out.minQty > out.maxQty) {
        issues.push({ file, field: `recipes.${recipe.id}.outputs`, reason: 'Invalid minQty/maxQty range.' });
      }
    }
    for (const byp of recipe.byproducts) {
      if (!itemIds.has(resolve(byp.itemId))) {
        issues.push({ file, field: `recipes.${recipe.id}.byproducts`, reason: `Unknown itemId "${byp.itemId}".` });
      }
    }

    for (const inp of recipe.inputs) {
      const from = resolve(inp.itemId);
      ensureNode(from);
      for (const out of recipe.outputs) {
        const to = resolve(out.itemId);
        ensureNode(to);
        const neighbors = adjacency.get(from)!;
        if (!neighbors.has(to)) {
          neighbors.add(to);
          inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
          dagEdges += 1;
        }
      }
    }
  }

  // Kahn's topological sort
  const queue: string[] = [];
  for (const [node, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(node);
  }
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const neighbor of adjacency.get(current) ?? []) {
      const nextDeg = (inDegree.get(neighbor) ?? 0) - 1;
      inDegree.set(neighbor, nextDeg);
      if (nextDeg === 0) {
        queue.push(neighbor);
      }
    }
  }
  if (visited < dagNodes.size) {
    const cycleNodes = [...inDegree.entries()]
      .filter(([, deg]) => deg > 0)
      .map(([node]) => node);
    issues.push({
      file: 'src/content/recipes/index.ts',
      field: 'craftingDAG',
      reason: `Cycle detected in crafting DAG involving items: ${cycleNodes.join(', ')}.`,
    });
  }

  // 6. Races, Classes, Resources, Abilities, Combat, Dungeons, Regions, Factions, Quests, NPCs, Dialogues, Lore
  for (const res of bundle.resources ?? []) {
    const file = 'src/content/combat/index.ts';
    checkStringKey(file, `resources.${res.id}.nameKey`, res.nameKey);
    if (res.maxBase <= 0) {
      issues.push({ file, field: `resources.${res.id}.maxBase`, reason: 'Resource maxBase must be > 0.' });
    }
  }

  for (const ab of bundle.abilities ?? []) {
    const file = 'src/content/combat/index.ts';
    checkStringKey(file, `abilities.${ab.id}.nameKey`, ab.nameKey);
    checkStringKey(file, `abilities.${ab.id}.descriptionKey`, ab.descriptionKey);
    checkImageKey(file, `abilities.${ab.id}.imageKey`, ab.imageKey);
    for (const cost of ab.resourceCost) {
      if (!resourceIds.has(cost.resourceId)) {
        issues.push({ file, field: `abilities.${ab.id}.resourceCost`, reason: `Unknown resourceId "${cost.resourceId}".` });
      }
    }
    if (ab.appliesStatus) {
      for (const app of ab.appliesStatus) {
        if (!statusEffectIds.has(resolve(app.statusId))) {
          issues.push({ file, field: `abilities.${ab.id}.appliesStatus`, reason: `Unknown statusId "${app.statusId}".` });
        }
      }
    }
  }

  for (const race of bundle.races) {
    const file = 'src/content/races/index.ts';
    checkStringKey(file, `races.${race.id}.nameKey`, race.nameKey);
    checkStringKey(file, `races.${race.id}.loreKey`, race.loreKey);
    checkImageKey(file, `races.${race.id}.imageKey`, race.imageKey);
    if (!abilityIds.has(resolve(race.signatureAbilityId))) {
      issues.push({ file, field: `races.${race.id}.signatureAbilityId`, reason: `Unknown abilityId "${race.signatureAbilityId}".` });
    }
    for (const sb of race.skillBonuses) {
      if (sb.skillId !== '*' && !skillIds.has(resolve(sb.skillId))) {
        issues.push({ file, field: `races.${race.id}.skillBonuses`, reason: `Unknown skillId "${sb.skillId}".` });
      }
    }
    for (const p of race.passives) {
      checkStringKey(file, `races.${race.id}.passives.${p.id}`, p.nameKey);
    }
  }

  for (const cls of bundle.classes) {
    const file = 'src/content/classes/index.ts';
    checkStringKey(file, `classes.${cls.id}.nameKey`, cls.nameKey);
    checkImageKey(file, `classes.${cls.id}.imageKey`, cls.imageKey);
    for (const rId of cls.resources) {
      if (!resourceIds.has(rId)) {
        issues.push({ file, field: `classes.${cls.id}.resources`, reason: `Unknown resourceId "${rId}".` });
      }
    }
    for (const aid of cls.coreAbilityIds) {
      if (!abilityIds.has(resolve(aid))) {
        issues.push({ file, field: `classes.${cls.id}.coreAbilityIds`, reason: `Unknown abilityId "${aid}".` });
      }
    }
    for (const sub of cls.subclasses) {
      checkStringKey(file, `classes.${cls.id}.subclasses.${sub.id}.nameKey`, sub.nameKey);
      checkStringKey(file, `classes.${cls.id}.subclasses.${sub.id}.descriptionKey`, sub.descriptionKey);
      for (const aid of sub.abilityIds) {
        if (!abilityIds.has(resolve(aid))) {
          issues.push({ file, field: `classes.${cls.id}.subclasses.${sub.id}.abilityIds`, reason: `Unknown abilityId "${aid}".` });
        }
      }
    }
    for (const sb of cls.skillBonuses) {
      if (sb.skillId !== '*' && !skillIds.has(resolve(sb.skillId))) {
        issues.push({ file, field: `classes.${cls.id}.skillBonuses`, reason: `Unknown skillId "${sb.skillId}".` });
      }
    }
  }

  for (const enemy of bundle.enemies) {
    const file = 'src/content/enemies/index.ts';
    checkStringKey(file, `enemies.${enemy.id}.nameKey`, enemy.nameKey);
    checkImageKey(file, `enemies.${enemy.id}.imageKey`, enemy.imageKey);
    if (enemy.attackIntervalTicks < 6 || enemy.attackIntervalTicks % 6 !== 0 || !Number.isInteger(enemy.attackIntervalTicks)) {
      issues.push({
        file,
        field: `enemies.${enemy.id}.attackIntervalTicks`,
        reason: `Enemy attackIntervalTicks (${enemy.attackIntervalTicks}) must be an integer multiple of 6 (>= 6).`,
      });
    }
    if (!lootTableIds.has(resolve(enemy.lootTableId))) {
      issues.push({ file, field: `enemies.${enemy.id}.lootTableId`, reason: `Unknown lootTableId "${enemy.lootTableId}".` });
    }
    if (enemy.factionId && !factionIds.has(resolve(enemy.factionId))) {
      issues.push({ file, field: `enemies.${enemy.id}.factionId`, reason: `Unknown factionId "${enemy.factionId}".` });
    }
    if (enemy.isInstancedBoss === true && enemy.isElite === true) {
      issues.push({
        file,
        field: `enemies.${enemy.id}`,
        reason: `Enemy "${enemy.id}" cannot have both isInstancedBoss=true and isElite=true (flags must be mutually exclusive).`,
      });
    }
    for (const eab of enemy.abilities) {
      if (!abilityIds.has(resolve(eab.abilityId))) {
        issues.push({ file, field: `enemies.${enemy.id}.abilities`, reason: `Unknown abilityId "${eab.abilityId}".` });
      }
    }
  }

  for (const lt of bundle.lootTables) {
    const file = 'src/content/enemies/index.ts';
    for (const drop of [...lt.fixedDrops, ...lt.rollingDrops]) {
      if (!itemIds.has(resolve(drop.itemId))) {
        issues.push({ file, field: `lootTables.${lt.id}`, reason: `Unknown itemId "${drop.itemId}".` });
      }
    }
  }

  for (const se of bundle.statusEffects) {
    const file = 'src/content/enemies/index.ts';
    checkStringKey(file, `statusEffects.${se.id}.nameKey`, se.nameKey);
    checkImageKey(file, `statusEffects.${se.id}.imageKey`, se.imageKey);
  }

  for (const dungeon of bundle.dungeons) {
    const file = 'src/content/dungeons/index.ts';
    checkStringKey(file, `dungeons.${dungeon.id}.nameKey`, dungeon.nameKey);
    if (!regionIds.has(resolve(dungeon.regionId))) {
      issues.push({ file, field: `dungeons.${dungeon.id}.regionId`, reason: `Unknown regionId "${dungeon.regionId}".` });
    }
    if (!lootTableIds.has(resolve(dungeon.completionRewardTableId))) {
      issues.push({ file, field: `dungeons.${dungeon.id}.completionRewardTableId`, reason: `Unknown lootTableId "${dungeon.completionRewardTableId}".` });
    }
    if (!dungeon.rooms[dungeon.entryRoomId]) {
      issues.push({ file, field: `dungeons.${dungeon.id}.entryRoomId`, reason: `Missing entryRoomId "${dungeon.entryRoomId}".` });
    }
    if (!dungeon.rooms[dungeon.bossRoomId]) {
      issues.push({ file, field: `dungeons.${dungeon.id}.bossRoomId`, reason: `Missing bossRoomId "${dungeon.bossRoomId}".` });
    }
    for (const room of Object.values(dungeon.rooms)) {
      checkStringKey(file, `dungeons.${dungeon.id}.rooms.${room.id}.nameKey`, room.nameKey);
      for (const eid of room.enemyIds ?? []) {
        if (!enemyIds.has(resolve(eid))) {
          issues.push({ file, field: `dungeons.${dungeon.id}.rooms.${room.id}.enemyIds`, reason: `Unknown enemyId "${eid}".` });
        }
      }
      if (room.lootTableId && !lootTableIds.has(resolve(room.lootTableId))) {
        issues.push({ file, field: `dungeons.${dungeon.id}.rooms.${room.id}.lootTableId`, reason: `Unknown lootTableId "${room.lootTableId}".` });
      }
    }
    for (const edge of dungeon.edges) {
      checkStringKey(file, `dungeons.${dungeon.id}.edges.labelKey`, edge.labelKey);
      if (!dungeon.rooms[edge.fromRoomId] || !dungeon.rooms[edge.toRoomId]) {
        issues.push({ file, field: `dungeons.${dungeon.id}.edges`, reason: `Edge references missing room "${edge.fromRoomId}" -> "${edge.toRoomId}".` });
      }
    }
  }

  for (const region of bundle.regions) {
    const file = 'src/content/regions/index.ts';
    checkStringKey(file, `regions.${region.id}.nameKey`, region.nameKey);
    if (!factionIds.has(resolve(region.controllingFactionId))) {
      issues.push({ file, field: `regions.${region.id}.controllingFactionId`, reason: `Unknown factionId "${region.controllingFactionId}".` });
    }
    for (const actId of region.resourceNodeIds) {
      if (!actionIds.has(resolve(actId))) {
        issues.push({ file, field: `regions.${region.id}.resourceNodeIds`, reason: `Unknown actionId "${actId}".` });
      }
    }
    const [bandMin, bandMax] = region.levelBand;
    if (!Number.isFinite(bandMin) || !Number.isFinite(bandMax) || bandMin < 1 || bandMin > bandMax) {
      issues.push({
        file,
        field: `regions.${region.id}.levelBand`,
        reason: `Invalid levelBand [${bandMin}, ${bandMax}]: expected 1 <= minLevel <= maxLevel.`,
      });
    }
    if (region.layer === 'anchor' && region.frontierMeta) {
      issues.push({
        file,
        field: `regions.${region.id}.layer`,
        reason: `Static Anchor region "${region.id}" must not carry frontierMeta.`,
      });
    }
    for (const eid of region.enemyIds) {
      const resolvedEid = resolve(eid);
      if (!enemyIds.has(resolvedEid)) {
        issues.push({ file, field: `regions.${region.id}.enemyIds`, reason: `Unknown enemyId "${eid}".` });
      } else {
        const enemy = bundle.enemies.find((e) => e.id === resolvedEid);
        if (enemy && (enemy.level < bandMin || enemy.level > bandMax)) {
          issues.push({
            file,
            field: `regions.${region.id}.enemyIds`,
            reason: `Out-of-band spawn "${enemy.id}" (Lv ${enemy.level}) outside region "${region.id}" levelBand [${bandMin}, ${bandMax}].`,
          });
        }
      }
    }
    for (const did of region.dungeonIds) {
      if (!dungeonIds.has(resolve(did))) {
        issues.push({ file, field: `regions.${region.id}.dungeonIds`, reason: `Unknown dungeonId "${did}".` });
      }
    }
    for (const nid of region.npcIds) {
      if (!npcIds.has(resolve(nid))) {
        issues.push({ file, field: `regions.${region.id}.npcIds`, reason: `Unknown npcId "${nid}".` });
      }
    }
    for (const adj of region.adjacentRegionIds) {
      if (!regionIds.has(resolve(adj))) {
        issues.push({ file, field: `regions.${region.id}.adjacentRegionIds`, reason: `Unknown adjacent regionId "${adj}".` });
      }
    }
  }

  for (const faction of bundle.factions) {
    const file = 'src/content/factions/index.ts';
    checkStringKey(file, `factions.${faction.id}.nameKey`, faction.nameKey);
    checkStringKey(file, `factions.${faction.id}.philosophyKey`, faction.philosophyKey);
    checkImageKey(file, `factions.${faction.id}.imageKey`, faction.imageKey);
    if (!regionIds.has(resolve(faction.homeRegionId))) {
      issues.push({ file, field: `factions.${faction.id}.homeRegionId`, reason: `Unknown regionId "${faction.homeRegionId}".` });
    }
    if (faction.leaderNpcId && !npcIds.has(resolve(faction.leaderNpcId))) {
      issues.push({ file, field: `factions.${faction.id}.leaderNpcId`, reason: `Unknown npcId "${faction.leaderNpcId}".` });
    }
    for (const vid of faction.vendorItemIds) {
      if (!itemIds.has(resolve(vid))) {
        issues.push({ file, field: `factions.${faction.id}.vendorItemIds`, reason: `Unknown itemId "${vid}".` });
      }
    }
    for (const targetFaction of Object.keys(faction.relationships)) {
      if (!factionIds.has(resolve(targetFaction))) {
        issues.push({ file, field: `factions.${faction.id}.relationships`, reason: `Unknown factionId "${targetFaction}".` });
      }
    }
    for (const rank of faction.ranks) {
      checkStringKey(file, `factions.${faction.id}.ranks.${rank.rank}`, rank.nameKey);
    }
  }

  for (const npc of bundle.npcs) {
    const file = 'src/content/dialogue/index.ts';
    checkStringKey(file, `npcs.${npc.id}.nameKey`, npc.nameKey);
    checkStringKey(file, `npcs.${npc.id}.titleKey`, npc.titleKey);
    checkImageKey(file, `npcs.${npc.id}.imageKey`, npc.imageKey);
    if (!regionIds.has(resolve(npc.regionId))) {
      issues.push({ file, field: `npcs.${npc.id}.regionId`, reason: `Unknown regionId "${npc.regionId}".` });
    }
    if (!factionIds.has(resolve(npc.factionId))) {
      issues.push({ file, field: `npcs.${npc.id}.factionId`, reason: `Unknown factionId "${npc.factionId}".` });
    }
    if (!dialogueIds.has(resolve(npc.dialogueRootId))) {
      issues.push({ file, field: `npcs.${npc.id}.dialogueRootId`, reason: `Unknown dialogueId "${npc.dialogueRootId}".` });
    }
    for (const sid of [...npc.shopBaseStockIds, ...npc.shopRotatingPoolIds]) {
      if (!itemIds.has(resolve(sid))) {
        issues.push({ file, field: `npcs.${npc.id}.shopStock`, reason: `Unknown shop itemId "${sid}".` });
      }
    }
  }

  for (const dlg of bundle.dialogues) {
    const file = 'src/content/dialogue/index.ts';
    if (!npcIds.has(resolve(dlg.speakerNpcId))) {
      issues.push({ file, field: `dialogues.${dlg.id}.speakerNpcId`, reason: `Unknown npcId "${dlg.speakerNpcId}".` });
    }
    if (!dlg.nodes.root) {
      issues.push({ file, field: `dialogues.${dlg.id}.nodes`, reason: 'Dialogue must define a "root" node.' });
    }
    for (const [nodeId, node] of Object.entries(dlg.nodes)) {
      checkStringKey(file, `dialogues.${dlg.id}.nodes.${nodeId}.textKey`, node.textKey);
      for (const ch of node.choices) {
        checkStringKey(file, `dialogues.${dlg.id}.nodes.${nodeId}.choice`, ch.textKey);
        if (ch.nextNodeId && !dlg.nodes[ch.nextNodeId]) {
          issues.push({ file, field: `dialogues.${dlg.id}.nodes.${nodeId}.nextNodeId`, reason: `Missing node "${ch.nextNodeId}".` });
        }
        if (ch.effects?.startQuestId && !questIds.has(resolve(ch.effects.startQuestId))) {
          issues.push({ file, field: `dialogues.${dlg.id}.effects.startQuestId`, reason: `Unknown questId "${ch.effects.startQuestId}".` });
        }
        if (ch.effects?.completeQuestId && !questIds.has(resolve(ch.effects.completeQuestId))) {
          issues.push({ file, field: `dialogues.${dlg.id}.effects.completeQuestId`, reason: `Unknown questId "${ch.effects.completeQuestId}".` });
        }
        if (ch.effects?.giveItemId && !itemIds.has(resolve(ch.effects.giveItemId))) {
          issues.push({ file, field: `dialogues.${dlg.id}.effects.giveItemId`, reason: `Unknown itemId "${ch.effects.giveItemId}".` });
        }
        if (ch.effects?.addRep && !factionIds.has(resolve(ch.effects.addRep.factionId))) {
          issues.push({ file, field: `dialogues.${dlg.id}.effects.addRep`, reason: `Unknown factionId "${ch.effects.addRep.factionId}".` });
        }
      }
    }
  }

  for (const quest of bundle.quests) {
    const file = 'src/content/quests/index.ts';
    checkStringKey(file, `quests.${quest.id}.nameKey`, quest.nameKey);
    checkStringKey(file, `quests.${quest.id}.descriptionKey`, quest.descriptionKey);
    if (!npcIds.has(resolve(quest.giverNpcId))) {
      issues.push({ file, field: `quests.${quest.id}.giverNpcId`, reason: `Unknown npcId "${quest.giverNpcId}".` });
    }
    if (quest.factionId && !factionIds.has(resolve(quest.factionId))) {
      issues.push({ file, field: `quests.${quest.id}.factionId`, reason: `Unknown factionId "${quest.factionId}".` });
    }
    for (const obj of quest.objectives) {
      if (obj.requiredCount < 1) {
        issues.push({ file, field: `quests.${quest.id}.objectives.${obj.id}`, reason: 'Objective requiredCount must be >= 1.' });
      }
      if ((obj.kind === 'gather' || obj.kind === 'craft' || obj.kind === 'deliver') && !itemIds.has(resolve(obj.targetId))) {
        issues.push({ file, field: `quests.${quest.id}.objectives.${obj.id}`, reason: `Unknown item targetId "${obj.targetId}".` });
      }
      if (obj.kind === 'kill' && !enemyIds.has(resolve(obj.targetId))) {
        issues.push({ file, field: `quests.${quest.id}.objectives.${obj.id}`, reason: `Unknown enemy targetId "${obj.targetId}".` });
      }
      if (obj.kind === 'explore' && !dungeonIds.has(resolve(obj.targetId)) && !regionIds.has(resolve(obj.targetId))) {
        issues.push({ file, field: `quests.${quest.id}.objectives.${obj.id}`, reason: `Unknown explore targetId "${obj.targetId}".` });
      }
    }
    for (const rewardXp of quest.rewards.xp) {
      if (!skillIds.has(resolve(rewardXp.skillId))) {
        issues.push({ file, field: `quests.${quest.id}.rewards.xp`, reason: `Unknown skillId "${rewardXp.skillId}".` });
      }
    }
    for (const rewardItem of quest.rewards.items) {
      if (!itemIds.has(resolve(rewardItem.itemId))) {
        issues.push({ file, field: `quests.${quest.id}.rewards.items`, reason: `Unknown itemId "${rewardItem.itemId}".` });
      }
    }
    for (const lid of quest.rewards.loreIds ?? []) {
      if (!loreIds.has(resolve(lid))) {
        issues.push({ file, field: `quests.${quest.id}.rewards.loreIds`, reason: `Unknown loreId "${lid}".` });
      }
    }
  }

  for (const lore of bundle.loreEntries) {
    const file = 'src/content/lore/index.ts';
    checkStringKey(file, `loreEntries.${lore.id}.titleKey`, lore.titleKey);
    checkStringKey(file, `loreEntries.${lore.id}.bodyKey`, lore.bodyKey);
  }

  // 11. Display-Name Hygiene (v0.9.1): forbid tier numbers (T1-T12, (T10), Tier 8, etc.) in player-facing names/titles
  const checkCleanDisplayName = (file: string, field: string, keyOrText: string | undefined) => {
    if (!keyOrText) return;
    const text = bundle.strings[keyOrText] ?? keyOrText;
    if (DISPLAY_NAME_TIER_REGEX.test(text)) {
      issues.push({
        file,
        field,
        reason: `Player-facing display name "${text}" contains a tier label (T1-T12 / Tier N). Keep tier in metadata only.`,
      });
    }
  };

  for (const [strKey, strVal] of Object.entries(bundle.strings)) {
    if (strKey.endsWith('.name') || strKey.endsWith('.title')) {
      if (DISPLAY_NAME_TIER_REGEX.test(strVal)) {
        issues.push({
          file: 'src/content/strings/en.ts',
          field: `strings.${strKey}`,
          reason: `Player-facing display name "${strVal}" contains a tier label (T1-T12 / Tier N).`,
        });
      }
    }
  }
  for (const st of bundle.stations) {
    checkCleanDisplayName('src/content/stations/index.ts', `stations.${st.id}.nameKey`, st.nameKey);
  }
  for (const setDef of bundle.equipmentSets ?? []) {
    checkCleanDisplayName('src/content/sets/index.ts', `equipmentSets.${setDef.id}.nameKey`, setDef.nameKey);
  }
  for (const sh of bundle.shops ?? []) {
    checkCleanDisplayName('src/content/economy/shops.ts', `shops.${sh.id}.nameKey`, sh.nameKey);
  }
  for (const cls of bundle.classes) {
    checkCleanDisplayName('src/content/classes/index.ts', `classes.${cls.id}.nameKey`, cls.nameKey);
    for (const sub of cls.subclasses) {
      checkCleanDisplayName('src/content/classes/index.ts', `classes.${cls.id}.subclasses.${sub.id}.nameKey`, sub.nameKey);
    }
  }

  // 12. Consumable Tier-Matrix, Canonical Rarity & Exemption Parity (v1.1.0 Part 3)
  const validConsumableFamilyIds = new Set<string>(CONSUMABLE_FAMILIES.map((f) => f.id));
  const validConsumableSkillCats = new Set<string>(VALID_CONSUMABLE_SKILL_CATEGORIES);
  const frozenExemptSet = new Set<string>(CONSUMABLE_TIER_MATRIX_EXEMPT_IDS);
  const familyTierItems = new Map<string, string[]>();
  const categoryTierItems = new Map<string, string[]>();

  const obtainableItemIds = new Set<string>();
  for (const rec of bundle.recipes) {
    for (const out of rec.outputs) obtainableItemIds.add(resolve(out.itemId));
    for (const byp of rec.byproducts) obtainableItemIds.add(resolve(byp.itemId));
  }
  for (const act of bundle.actions) {
    for (const out of act.outputs) obtainableItemIds.add(resolve(out.itemId));
  }
  for (const lt of bundle.lootTables) {
    for (const drop of [...lt.fixedDrops, ...lt.rollingDrops]) obtainableItemIds.add(resolve(drop.itemId));
  }
  for (const shop of bundle.shops ?? []) {
    for (const entry of [...shop.baseStock, ...shop.rotatingPool]) obtainableItemIds.add(resolve(entry.itemId));
  }

  for (const item of bundle.items) {
    if (item.kind !== 'consumable') continue;
    const file = 'src/content/items/v100Consumables.ts';
    if (item.exemptFromTierMatrix === true) {
      if (!frozenExemptSet.has(item.id)) {
        issues.push({
          file,
          field: `items.${item.id}.exemptFromTierMatrix`,
          reason: `Consumable "${item.id}" sets exemptFromTierMatrix=true but is not in the frozen allowlist (${CONSUMABLE_TIER_MATRIX_EXEMPT_IDS.join(', ')}).`,
        });
      }
      continue;
    }

    const famId = item.consumableFamilyId;
    const skillCat = item.consumableSkillCategory;
    const tierIdx = item.tierIndex;

    if (!famId || !validConsumableFamilyIds.has(famId)) {
      issues.push({
        file,
        field: `items.${item.id}.consumableFamilyId`,
        reason: `Non-exempt consumable "${item.id}" must declare a valid consumableFamilyId (or be in the frozen exemptFromTierMatrix allowlist).`,
      });
      continue;
    }
    if (!skillCat || !validConsumableSkillCats.has(skillCat)) {
      issues.push({
        file,
        field: `items.${item.id}.consumableSkillCategory`,
        reason: `Consumable "${item.id}" has invalid or missing consumableSkillCategory "${String(skillCat ?? '')}".`,
      });
    }
    if (typeof tierIdx !== 'number' || !Number.isInteger(tierIdx) || tierIdx < 1 || tierIdx > 12) {
      issues.push({
        file,
        field: `items.${item.id}.tierIndex`,
        reason: `Consumable "${item.id}" must declare an integer tierIndex in 1..12.`,
      });
      continue;
    }

    const expectedRarity = CONSUMABLE_TIER_TO_RARITY[tierIdx];
    if (item.fixedRarity !== expectedRarity) {
      issues.push({
        file,
        field: `items.${item.id}.fixedRarity`,
        reason: `Consumable "${item.id}" (T${tierIdx}) must have canonical fixedRarity "${expectedRarity}", got "${String(item.fixedRarity ?? 'none')}".`,
      });
    }

    if (!obtainableItemIds.has(item.id)) {
      issues.push({
        file,
        field: `items.${item.id}`,
        reason: `Orphaned consumable "${item.id}" is neither craftable nor droppable.`,
      });
    }

    const famKey = `${famId}::${tierIdx}`;
    const famBucket = familyTierItems.get(famKey) ?? [];
    famBucket.push(item.id);
    familyTierItems.set(famKey, famBucket);

    if (skillCat && validConsumableSkillCats.has(skillCat)) {
      const catKey = `${skillCat}::${tierIdx}`;
      const catBucket = categoryTierItems.get(catKey) ?? [];
      catBucket.push(item.id);
      categoryTierItems.set(catKey, catBucket);
    }
  }

  for (const fam of CONSUMABLE_FAMILIES) {
    for (let tier = 1; tier <= 12; tier += 1) {
      const ids = familyTierItems.get(`${fam.id}::${tier}`) ?? [];
      if (ids.length === 0) {
        issues.push({
          file: 'src/content/items/v100Consumables.ts',
          field: `consumableMatrix.family.${fam.id}.T${tier}`,
          reason: `Empty consumable tier-matrix slot for family "${fam.id}" at tier ${tier}.`,
        });
      } else if (ids.length > 1) {
        issues.push({
          file: 'src/content/items/v100Consumables.ts',
          field: `consumableMatrix.family.${fam.id}.T${tier}`,
          reason: `Duplicate consumable rarity/variant entries for family "${fam.id}" at tier ${tier}: ${ids.join(', ')}.`,
        });
      }
    }
  }

  for (const cat of VALID_CONSUMABLE_SKILL_CATEGORIES) {
    for (let tier = 1; tier <= 12; tier += 1) {
      const ids = categoryTierItems.get(`${cat}::${tier}`) ?? [];
      if (ids.length === 0) {
        issues.push({
          file: 'src/content/items/v100Consumables.ts',
          field: `consumableMatrix.skillCategory.${cat}.T${tier}`,
          reason: `Empty consumable tier-matrix slot for skillCategory "${cat}" at tier ${tier}.`,
        });
      }
    }
  }

  // v1.1.0 Part 6: Combat gear lifeskill-stat ban (lifeskill stats allowed ONLY on Pathfinder Artisan, toolBelt, consumables & Tree 3 Mastery)
  for (const item of bundle.items) {
    if (item.kind !== 'equipment') continue;
    if (item.equipDomain === 'lifeskill') continue;
    if (item.archetypeTag === 'non_combat_unified') continue;
    if (item.setId && item.setId.startsWith('set_pathfinder')) continue;
    const stats = item.baseStats as Record<string, unknown> | undefined;
    if (!stats) continue;
    for (const [statKey, val] of Object.entries(stats)) {
      if (
        (statKey === 'guileAndTrade' ||
          statKey === 'loreAndExploration' ||
          statKey === 'scienceAndMedicine' ||
          statKey === 'gatheringSpeedPct' ||
          statKey === 'gatherSpeedPct' ||
          statKey === 'craftingSpeedPct' ||
          statKey === 'multiCraftChancePct' ||
          statKey === 'yieldPct' ||
          statKey === 'skillingXpPct' ||
          statKey === 'qsBonus' ||
          statKey === 'toolSpeedPct' ||
          statKey === 'toolFailReductionPct' ||
          statKey === 'doubleDropPct' ||
          statKey === 'foragingYieldPct' ||
          statKey === 'miningYieldPct' ||
          statKey === 'fishingSpeedPct') &&
        typeof val === 'number' &&
        val !== 0
      ) {
        issues.push({
          file: 'src/content/items',
          field: `items.${item.id}.baseStats.${statKey}`,
          reason: `Combat equipment "${item.id}" contains forbidden non-zero lifeskill stat "${statKey}" (${val}).`,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    stats: {
      skills: bundle.skills.length,
      actions: bundle.actions.length,
      materials: bundle.materials.length,
      items: bundle.items.length,
      recipes: bundle.recipes.length,
      stations: bundle.stations.length,
      regions: bundle.regions.length,
      factions: bundle.factions.length,
      dagNodes: dagNodes.size,
      dagEdges,
    },
  };
}

export const DISPLAY_NAME_TIER_REGEX = /\bT\d+\b|\(\s*T\d+\s*\)|Tier\s*\d+/i;
