import { ASSET_MANIFEST } from '../assets/manifest';
import { CLASSES } from './classes';
import { ABILITIES, RESOURCES } from './combat';
import { DIALOGUES, NPCS } from './dialogue';
import { DUNGEONS } from './dungeons';
import { SHOPS } from './economy/shops';
import { ENEMIES, LOOT_TABLES, STATUS_EFFECTS } from './enemies';
import { WORLD_EVENTS } from './events';
import { FACTIONS } from './factions';
import { FEATURE_FLAGS } from './featureFlags';
import { ITEMS, TOOLS } from './items';
import { ITEM_TIERS } from './items/itemTiers';
import { LORE_ENTRIES } from './lore';
import { MATERIALS } from './materials';
import { QUESTS } from './quests';
import { RACES } from './races';
import { RECIPES } from './recipes';
import { REGIONS } from './regions';
import { EQUIPMENT_SETS } from './sets';
import { ACTIONS, MASTERIES, MILESTONES, PASSIVES, SKILLS } from './skills';
import { STATIONS } from './stations';
import { STRINGS_EN } from './strings/en';
import idManifestLock from './id-manifest.lock.json';
import type {
  AbilityDef,
  ActionDef,
  AssetManifest,
  ClassDef,
  DialogueDef,
  DungeonDef,
  EnemyDef,
  EquipmentSetDef,
  FactionDef,
  ItemDef,
  ItemTierDef,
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
  SkillDef,
  StationDef,
  StatusEffectDef,
  StringTable,
  ToolDef,
  WorldEventDef,
} from '../types/schema';

export interface RetiredIdEntry {
  aliasTo?: string;
  deprecatedIn?: string;
  reason?: string;
}

export interface IdManifestLock {
  manifestVersion: number;
  contentVersion?: string;
  deprecatedAliases: Record<string, string>;
  retiredIds?: Record<string, RetiredIdEntry>;
  shippedIds: Record<string, string[]>;
}

export interface ContentBundle {
  skills: SkillDef[];
  actions: ActionDef[];
  masteries: MasteryDef[];
  milestones: MilestoneDef[];
  passives: PassiveDef[];
  itemTiers: ItemTierDef[];
  materials: MaterialDef[];
  items: ItemDef[];
  tools: ToolDef[];
  equipmentSets?: EquipmentSetDef[];
  shops: ShopDef[];
  stations: StationDef[];
  recipes: RecipeDef[];
  races: RaceDef[];
  classes: ClassDef[];
  resources: ResourceDef[];
  abilities: AbilityDef[];
  enemies: EnemyDef[];
  lootTables: LootTableDef[];
  statusEffects: StatusEffectDef[];
  dungeons: DungeonDef[];
  regions: RegionDef[];
  factions: FactionDef[];
  quests: QuestDef[];
  npcs: NPCDef[];
  dialogues: DialogueDef[];
  loreEntries: LoreEntryDef[];
  worldEvents: WorldEventDef[];
  strings: StringTable;
  assetManifest: AssetManifest;
  idManifestLock: IdManifestLock;
  featureFlags: typeof FEATURE_FLAGS;
}

export const SHIPPED_CONTENT_BUNDLE: ContentBundle = {
  skills: SKILLS,
  actions: ACTIONS,
  masteries: MASTERIES,
  milestones: MILESTONES,
  passives: PASSIVES,
  itemTiers: ITEM_TIERS,
  materials: MATERIALS,
  items: ITEMS,
  tools: TOOLS,
  equipmentSets: EQUIPMENT_SETS,
  shops: SHOPS,
  stations: STATIONS,
  recipes: RECIPES,
  races: RACES,
  classes: CLASSES,
  resources: RESOURCES,
  abilities: ABILITIES,
  enemies: ENEMIES,
  lootTables: LOOT_TABLES,
  statusEffects: STATUS_EFFECTS,
  dungeons: DUNGEONS,
  regions: REGIONS,
  factions: FACTIONS,
  quests: QUESTS,
  npcs: NPCS,
  dialogues: DIALOGUES,
  loreEntries: LORE_ENTRIES,
  worldEvents: WORLD_EVENTS,
  strings: STRINGS_EN,
  assetManifest: ASSET_MANIFEST,
  idManifestLock: idManifestLock as IdManifestLock,
  featureFlags: FEATURE_FLAGS,
};
