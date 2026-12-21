import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import type { ContentBundle } from '../content/bundle';
import type {
  AbilityDef,
  AccountState,
  ActionDef,
  CharacterState,
  ClassDef,
  ContentId,
  DialogueDef,
  DungeonDef,
  EnemyDef,
  EquipmentSetDef,
  FactionDef,
  ItemDef,
  ItemTierDef,
  ItemTierId,
  LootTableDef,
  LoreEntryDef,
  MasteryDef,
  MaterialDef,
  MilestoneDef,
  NPCDef,
  PassiveDef,
  QuestDef,
  RaceDef,
  RecipeDef,
  RegionDef,
  ResourceDef,
  ShopDef,
  SkillCategory,
  SkillDef,
  StationDef,
  StatusEffectDef,
  ToolDef,
  UnlockCondition,
  WorldEventDef,
  WorldState,
} from '../types/schema';

function deepFreeze<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (!Object.isFrozen(obj)) {
    Object.freeze(obj);
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      deepFreeze(item);
    }
  } else {
    for (const key of Object.keys(obj)) {
      deepFreeze((obj as Record<string, unknown>)[key]);
    }
  }
  return obj;
}

function indexById<T extends { id: string }>(items: readonly T[]): ReadonlyMap<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return map;
}

export function checkUnlockCondition(
  cond: UnlockCondition,
  char: CharacterState,
  world: WorldState,
  account?: AccountState
): boolean {
  switch (cond.type) {
    case 'skill_level': {
      const target = cond.targetId ? char.skills[cond.targetId] : undefined;
      return (target?.level ?? 0) >= cond.amount;
    }
    case 'class_level': {
      const target = cond.targetId ? char.classLevels[cond.targetId] : undefined;
      return (target?.level ?? 0) >= cond.amount;
    }
    case 'quest_complete':
      return !!cond.targetId && char.completedQuestIds.includes(cond.targetId);
    case 'not_quest_complete':
      return (
        !!cond.targetId &&
        !char.completedQuestIds.includes(cond.targetId) &&
        !char.activeQuests[cond.targetId]
      );
    case 'faction_rep':
      return !!cond.targetId && (char.factionReputation[cond.targetId] ?? 0) >= cond.amount;
    case 'gold':
      return char.carriedGold >= cond.amount;
    case 'item_owned':
      return (
        !!cond.targetId &&
        char.inventory
          .filter((inst) => inst.itemId === cond.targetId)
          .reduce((sum, inst) => sum + inst.quantity, 0) >= cond.amount
      );
    case 'race':
      return !!cond.targetId && char.raceId === cond.targetId;
    case 'class':
      return !!cond.targetId && char.classId === cond.targetId;
    case 'lore_discovered':
      return (
        !!cond.targetId &&
        Boolean(
          account?.discoveredLoreIds.includes(cond.targetId) ||
            account?.codex?.discoveredIds.includes(cond.targetId)
        )
      );
    case 'world_flag': {
      if (!cond.targetId) return false;
      const val = world.storyFlags[cond.targetId];
      if (cond.flagValue !== undefined) {
        if (cond.flagValue === false) {
          return !val;
        }
        return val === cond.flagValue;
      }
      return Boolean(val);
    }
    default:
      return true;
  }
}

export interface ContentRegistry {
  readonly resolveId: (id: ContentId) => ContentId;
  readonly skills: {
    all: () => readonly SkillDef[];
    get: (id: ContentId) => SkillDef | undefined;
    byCategory: (category: SkillCategory) => readonly SkillDef[];
  };
  readonly actions: {
    all: () => readonly ActionDef[];
    get: (id: ContentId) => ActionDef | undefined;
    bySkill: (skillId: ContentId) => readonly ActionDef[];
  };
  readonly masteries: {
    all: () => readonly MasteryDef[];
    get: (id: ContentId) => MasteryDef | undefined;
    byAction: (actionId: ContentId) => MasteryDef | undefined;
  };
  readonly milestones: {
    all: () => readonly MilestoneDef[];
    get: (id: ContentId) => MilestoneDef | undefined;
    bySkill: (skillId: ContentId) => readonly MilestoneDef[];
  };
  readonly passives: {
    all: () => readonly PassiveDef[];
    get: (id: ContentId) => PassiveDef | undefined;
    bySkill: (skillId: ContentId) => readonly PassiveDef[];
  };
  readonly itemTiers: {
    all: () => readonly ItemTierDef[];
    get: (id: ItemTierId) => ItemTierDef | undefined;
  };
  readonly materials: {
    all: () => readonly MaterialDef[];
    get: (id: ContentId) => MaterialDef | undefined;
    byLadder: (ladder: MaterialDef['ladder']) => readonly MaterialDef[];
  };
  readonly items: {
    all: () => readonly ItemDef[];
    get: (id: ContentId) => ItemDef | undefined;
    byMaterial: (materialId: ContentId) => readonly ItemDef[];
    byKind: (kind: ItemDef['kind']) => readonly ItemDef[];
  };
  readonly tools: {
    all: () => readonly ToolDef[];
    get: (id: ContentId) => ToolDef | undefined;
    byType: (toolType: string) => readonly ToolDef[];
  };
  readonly sets: {
    all: () => readonly EquipmentSetDef[];
    get: (id: ContentId) => EquipmentSetDef | undefined;
    byClass: (classId: ContentId) => readonly EquipmentSetDef[];
    bySkillCategory: (category: SkillCategory) => readonly EquipmentSetDef[];
    byBand: (band: number) => readonly EquipmentSetDef[];
  };
  readonly shops: {
    all: () => readonly ShopDef[];
    get: (id: ContentId) => ShopDef | undefined;
    byRegion: (regionId: ContentId) => readonly ShopDef[];
  };
  readonly stations: {
    all: () => readonly StationDef[];
    get: (id: ContentId) => StationDef | undefined;
  };
  readonly recipes: {
    all: () => readonly RecipeDef[];
    get: (id: ContentId) => RecipeDef | undefined;
    bySkill: (skillId: ContentId) => readonly RecipeDef[];
    byStation: (stationId: ContentId) => readonly RecipeDef[];
    forItem: (itemId: ContentId) => readonly RecipeDef[];
  };
  readonly races: {
    all: () => readonly RaceDef[];
    get: (id: ContentId) => RaceDef | undefined;
  };
  readonly classes: {
    all: () => readonly ClassDef[];
    get: (id: ContentId) => ClassDef | undefined;
  };
  readonly resources: {
    all: () => readonly ResourceDef[];
    get: (id: ContentId) => ResourceDef | undefined;
  };
  readonly abilities: {
    all: () => readonly AbilityDef[];
    get: (id: ContentId) => AbilityDef | undefined;
  };
  readonly enemies: {
    all: () => readonly EnemyDef[];
    get: (id: ContentId) => EnemyDef | undefined;
    byRegion: (regionId: ContentId) => readonly EnemyDef[];
  };
  readonly lootTables: {
    all: () => readonly LootTableDef[];
    get: (id: ContentId) => LootTableDef | undefined;
  };
  readonly statusEffects: {
    all: () => readonly StatusEffectDef[];
    get: (id: ContentId) => StatusEffectDef | undefined;
  };
  readonly dungeons: {
    all: () => readonly DungeonDef[];
    get: (id: ContentId) => DungeonDef | undefined;
    byRegion: (regionId: ContentId) => readonly DungeonDef[];
  };
  readonly regions: {
    all: () => readonly RegionDef[];
    get: (id: ContentId) => RegionDef | undefined;
    byLayer: (layer: RegionDef['layer']) => readonly RegionDef[];
  };
  readonly factions: {
    all: () => readonly FactionDef[];
    get: (id: ContentId) => FactionDef | undefined;
  };
  readonly quests: {
    all: () => readonly QuestDef[];
    get: (id: ContentId) => QuestDef | undefined;
    availableFor: (
      charState: CharacterState,
      worldState: WorldState,
      accountState?: AccountState
    ) => readonly QuestDef[];
  };
  readonly npcs: {
    all: () => readonly NPCDef[];
    get: (id: ContentId) => NPCDef | undefined;
    byRegion: (regionId: ContentId) => readonly NPCDef[];
  };
  readonly dialogues: {
    all: () => readonly DialogueDef[];
    get: (id: ContentId) => DialogueDef | undefined;
  };
  readonly lore: {
    all: () => readonly LoreEntryDef[];
    get: (id: ContentId) => LoreEntryDef | undefined;
  };
  readonly worldEvents: {
    all: () => readonly WorldEventDef[];
    get: (id: ContentId) => WorldEventDef | undefined;
  };
  readonly strings: {
    t: (key: string) => string;
  };
}

export function createContentRegistry(bundle: ContentBundle): ContentRegistry {
  const aliases: Record<string, string> = { ...(bundle.idManifestLock.deprecatedAliases ?? {}) };
  for (const [retiredId, entry] of Object.entries(bundle.idManifestLock.retiredIds ?? {})) {
    if (entry && typeof entry.aliasTo === 'string' && entry.aliasTo.trim().length > 0) {
      aliases[retiredId] = entry.aliasTo;
    }
  }
  const hasAliases = Object.keys(aliases).length > 0;
  const resolveId = hasAliases
    ? (id: ContentId): ContentId => {
        if (!aliases[id]) return id;
        let current = id;
        const seen = new Set<string>();
        while (aliases[current] && !seen.has(current)) {
          seen.add(current);
          current = aliases[current];
        }
        return current;
      }
    : (id: ContentId): ContentId => id;

  const skillsList = deepFreeze(structuredClone(bundle.skills));
  const actionsList = deepFreeze(structuredClone(bundle.actions));
  const masteriesList = deepFreeze(structuredClone(bundle.masteries));
  const milestonesList = deepFreeze(structuredClone(bundle.milestones));
  const passivesList = deepFreeze(structuredClone(bundle.passives));
  const itemTiersList = deepFreeze(structuredClone(bundle.itemTiers));
  const materialsList = deepFreeze(structuredClone(bundle.materials));
  const itemsList = deepFreeze(structuredClone(bundle.items));
  const toolsList = deepFreeze(structuredClone(bundle.tools));
  const setsList = deepFreeze(structuredClone(bundle.equipmentSets ?? []));
  const shopsList = deepFreeze(structuredClone(bundle.shops ?? []));
  const stationsList = deepFreeze(structuredClone(bundle.stations));
  const recipesList = deepFreeze(structuredClone(bundle.recipes));
  const racesList = deepFreeze(structuredClone(bundle.races));
  const classesList = deepFreeze(structuredClone(bundle.classes));
  const resourcesList = deepFreeze(structuredClone(bundle.resources ?? []));
  const abilitiesList = deepFreeze(structuredClone(bundle.abilities ?? []));
  const enemiesList = deepFreeze(structuredClone(bundle.enemies));
  const lootTablesList = deepFreeze(structuredClone(bundle.lootTables));
  const statusEffectsList = deepFreeze(structuredClone(bundle.statusEffects));
  const dungeonsList = deepFreeze(structuredClone(bundle.dungeons));
  const regionsList = deepFreeze(structuredClone(bundle.regions));
  const factionsList = deepFreeze(structuredClone(bundle.factions));
  const questsList = deepFreeze(structuredClone(bundle.quests));
  const npcsList = deepFreeze(structuredClone(bundle.npcs));
  const dialoguesList = deepFreeze(structuredClone(bundle.dialogues));
  const loreList = deepFreeze(structuredClone(bundle.loreEntries));
  const worldEventsList = deepFreeze(structuredClone(bundle.worldEvents));
  const stringsMap = deepFreeze({ ...bundle.strings });

  const skillMap = indexById(skillsList);
  const actionMap = indexById(actionsList);
  const masteryMap = indexById(masteriesList);
  const masteryByActionMap = new Map<string, MasteryDef>();
  for (const m of masteriesList) {
    masteryByActionMap.set(m.actionId, m);
  }
  const milestoneMap = indexById(milestonesList);
  const passiveMap = indexById(passivesList);
  const itemTierMap = indexById(itemTiersList);
  const materialMap = indexById(materialsList);
  const itemMap = indexById(itemsList);
  const toolMap = indexById(toolsList);
  const setMap = indexById(setsList);
  const shopMap = indexById(shopsList);
  const stationMap = indexById(stationsList);
  const recipeMap = indexById(recipesList);
  const raceMap = indexById(racesList);
  const classMap = indexById(classesList);
  const resourceMap = indexById(resourcesList);
  const abilityMap = indexById(abilitiesList);
  const enemyMap = indexById(enemiesList);
  const lootTableMap = indexById(lootTablesList);
  const statusEffectMap = indexById(statusEffectsList);
  const dungeonMap = indexById(dungeonsList);
  const regionMap = indexById(regionsList);
  const factionMap = indexById(factionsList);
  const questMap = indexById(questsList);
  const npcMap = indexById(npcsList);
  const dialogueMap = indexById(dialoguesList);
  const loreMap = indexById(loreList);
  const worldEventMap = indexById(worldEventsList);

  const groupBy = <T>(
    list: readonly T[],
    keyFn: (item: T) => string | undefined
  ): ReadonlyMap<string, readonly T[]> => {
    const tmp = new Map<string, T[]>();
    for (const item of list) {
      const k = keyFn(item);
      if (!k) continue;
      let bucket = tmp.get(k);
      if (!bucket) {
        bucket = [];
        tmp.set(k, bucket);
      }
      bucket.push(item);
    }
    const frozen = new Map<string, readonly T[]>();
    for (const [k, v] of tmp) {
      frozen.set(k, Object.freeze(v));
    }
    return frozen;
  };

  const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
  const skillsByCategoryMap = groupBy(skillsList, (s) => s.category);
  const actionsBySkillMap = groupBy(actionsList, (a) => a.skillId);
  const milestonesBySkillMap = groupBy(milestonesList, (m) => m.skillId);
  const passivesBySkillMap = groupBy(passivesList, (p) => p.skillId);
  const materialsByLadderMap = groupBy(materialsList, (m) => m.ladder);
  const itemsByMaterialMap = groupBy(itemsList, (i) => i.materialId);
  const itemsByKindMap = groupBy(itemsList, (i) => i.kind);
  const toolsByTypeMap = groupBy(toolsList, (t) => t.toolType);
  const setsByClassMap = groupBy(setsList, (s) => s.classId);
  const setsByCategoryMap = groupBy(setsList, (s) => s.skillCategory);
  const setsByBandMap = groupBy(setsList, (s) => String(s.progressionBand));
  const shopsByRegionMap = groupBy(shopsList, (s) => s.regionId);
  const recipesBySkillMap = groupBy(recipesList, (r) => r.skillId);
  const recipesByStationMap = groupBy(recipesList, (r) => r.stationReq?.stationId);
  const recipesForItemMap = (() => {
    const tmp = new Map<string, RecipeDef[]>();
    for (const r of recipesList) {
      for (const o of r.outputs) {
        let bucket = tmp.get(o.itemId);
        if (!bucket) {
          bucket = [];
          tmp.set(o.itemId, bucket);
        }
        if (!bucket.includes(r)) bucket.push(r);
      }
    }
    const frozen = new Map<string, readonly RecipeDef[]>();
    for (const [k, v] of tmp) frozen.set(k, Object.freeze(v));
    return frozen;
  })();

  const registry: ContentRegistry = {
    resolveId,
    skills: {
      all: () => skillsList,
      get: (id) => skillMap.get(resolveId(id)),
      byCategory: (category) => skillsByCategoryMap.get(category) ?? EMPTY_ARRAY,
    },
    actions: {
      all: () => actionsList,
      get: (id) => actionMap.get(resolveId(id)),
      bySkill: (skillId) => actionsBySkillMap.get(resolveId(skillId)) ?? EMPTY_ARRAY,
    },
    masteries: {
      all: () => masteriesList,
      get: (id) => masteryMap.get(resolveId(id)),
      byAction: (actionId) => masteryByActionMap.get(resolveId(actionId)),
    },
    milestones: {
      all: () => milestonesList,
      get: (id) => milestoneMap.get(resolveId(id)),
      bySkill: (skillId) => milestonesBySkillMap.get(resolveId(skillId)) ?? EMPTY_ARRAY,
    },
    passives: {
      all: () => passivesList,
      get: (id) => passiveMap.get(resolveId(id)),
      bySkill: (skillId) => passivesBySkillMap.get(resolveId(skillId)) ?? EMPTY_ARRAY,
    },
    itemTiers: {
      all: () => itemTiersList,
      get: (id) => itemTierMap.get(id),
    },
    materials: {
      all: () => materialsList,
      get: (id) => materialMap.get(resolveId(id)),
      byLadder: (ladder) => materialsByLadderMap.get(ladder) ?? EMPTY_ARRAY,
    },
    items: {
      all: () => itemsList,
      get: (id) => itemMap.get(resolveId(id)),
      byMaterial: (materialId) =>
        itemsByMaterialMap.get(resolveId(materialId)) ?? EMPTY_ARRAY,
      byKind: (kind) => itemsByKindMap.get(kind) ?? EMPTY_ARRAY,
    },
    tools: {
      all: () => toolsList,
      get: (id) => toolMap.get(resolveId(id)),
      byType: (toolType) => toolsByTypeMap.get(toolType) ?? EMPTY_ARRAY,
    },
    sets: {
      all: () => setsList,
      get: (id) => setMap.get(resolveId(id)),
      byClass: (classId) => setsByClassMap.get(resolveId(classId)) ?? EMPTY_ARRAY,
      bySkillCategory: (category) => setsByCategoryMap.get(category) ?? EMPTY_ARRAY,
      byBand: (band) => setsByBandMap.get(String(band)) ?? EMPTY_ARRAY,
    },
    shops: {
      all: () => shopsList,
      get: (id) => shopMap.get(resolveId(id)),
      byRegion: (regionId) => shopsByRegionMap.get(resolveId(regionId)) ?? EMPTY_ARRAY,
    },
    stations: {
      all: () => stationsList,
      get: (id) => stationMap.get(resolveId(id)),
    },
    recipes: {
      all: () => recipesList,
      get: (id) => recipeMap.get(resolveId(id)),
      bySkill: (skillId) => recipesBySkillMap.get(resolveId(skillId)) ?? EMPTY_ARRAY,
      byStation: (stationId) =>
        recipesByStationMap.get(resolveId(stationId)) ?? EMPTY_ARRAY,
      forItem: (itemId) => recipesForItemMap.get(resolveId(itemId)) ?? EMPTY_ARRAY,
    },
    races: {
      all: () => racesList,
      get: (id) => raceMap.get(resolveId(id)),
    },
    classes: {
      all: () => classesList,
      get: (id) => classMap.get(resolveId(id)),
    },
    resources: {
      all: () => resourcesList,
      get: (id) => resourceMap.get(resolveId(id)),
    },
    abilities: {
      all: () => abilitiesList,
      get: (id) => abilityMap.get(resolveId(id)),
    },
    enemies: {
      all: () => enemiesList,
      get: (id) => enemyMap.get(resolveId(id)),
      byRegion: (regionId) => {
        const region = regionMap.get(resolveId(regionId));
        if (!region) return [];
        return deepFreeze(
          region.enemyIds
            .map((eid) => enemyMap.get(resolveId(eid)))
            .filter((e): e is EnemyDef => !!e)
        );
      },
    },
    lootTables: {
      all: () => lootTablesList,
      get: (id) => lootTableMap.get(resolveId(id)),
    },
    statusEffects: {
      all: () => statusEffectsList,
      get: (id) => statusEffectMap.get(resolveId(id)),
    },
    dungeons: {
      all: () => dungeonsList,
      get: (id) => dungeonMap.get(resolveId(id)),
      byRegion: (regionId) => {
        const resolved = resolveId(regionId);
        return deepFreeze(dungeonsList.filter((d) => d.regionId === resolved));
      },
    },
    regions: {
      all: () => regionsList,
      get: (id) => regionMap.get(resolveId(id)),
      byLayer: (layer) => deepFreeze(regionsList.filter((r) => r.layer === layer)),
    },
    factions: {
      all: () => factionsList,
      get: (id) => factionMap.get(resolveId(id)),
    },
    quests: {
      all: () => questsList,
      get: (id) => questMap.get(resolveId(id)),
      availableFor: (charState, worldState, accountState) =>
        deepFreeze(
          questsList.filter(
            (q) =>
              !charState.completedQuestIds.includes(q.id) &&
              !charState.failedQuestIds.includes(q.id) &&
              !charState.activeQuests[q.id] &&
              q.prerequisites.every((cond) =>
                checkUnlockCondition(cond, charState, worldState, accountState)
              )
          )
        ),
    },
    npcs: {
      all: () => npcsList,
      get: (id) => npcMap.get(resolveId(id)),
      byRegion: (regionId) => {
        const resolved = resolveId(regionId);
        return deepFreeze(npcsList.filter((n) => n.regionId === resolved));
      },
    },
    dialogues: {
      all: () => dialoguesList,
      get: (id) => dialogueMap.get(resolveId(id)),
    },
    lore: {
      all: () => loreList,
      get: (id) => loreMap.get(resolveId(id)),
    },
    worldEvents: {
      all: () => worldEventsList,
      get: (id) => worldEventMap.get(resolveId(id)),
    },
    strings: {
      t: (key) => stringsMap[key] ?? key,
    },
  };

  return Object.freeze(registry);
}

export const contentRegistry: ContentRegistry = createContentRegistry(
  SHIPPED_CONTENT_BUNDLE
);
