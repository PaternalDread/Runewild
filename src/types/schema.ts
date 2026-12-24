// Canonical schema types for Runewild.
// All simulation, content registry, save/migration, and presentation layers import from this module.

export type ContentId = string;
export type TickCount = number; // Fundamental tick = 0.1s (10 ticks/sec)

export type SkillCategory =
  | 'gathering'
  | 'processing'
  | 'magic'
  | 'combat'
  | 'rogue'
  | 'social'
  | 'support';

export type ItemTierId =
  | 'poor'
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'artifact'
  | 'transcendent';

export type CombatStyle = 'melee' | 'ranged' | 'magic';

export type DamageType =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'arcane'
  | 'shadow'
  | 'holy'
  | 'poison';

export type ResourceId =
  | 'stamina'
  | 'resolve'
  | 'rage'
  | 'faith'
  | 'chi'
  | 'momentum'
  | 'focus'
  | 'mana'
  | 'pact'
  | 'blood'
  | 'spirit'
  | 'bond'
  | 'rhythm'
  | 'charge';

export type CurrencyId = 'gold' | 'resonance' | 'relic_shards';

export type DeathSeverityTier =
  | 'minor'
  | 'moderate'
  | 'severe'
  | 'critical'
  | 'catastrophic';

/**
 * Unambiguous death severity policy:
 * - Online deaths allow all 5 tiers including 'catastrophic'.
 * - Offline deaths block 'catastrophic' and shift the rolled severity tier down 1 step, floored at 'minor'.
 */
export interface DeathPenaltyPolicy {
  allowCatastrophicOnline: true;
  blockCatastrophicOffline: true;
  offlineSeverityShiftSteps: -1;
  offlineSeverityFloor: 'minor';
}

export interface UnlockCondition {
  type:
    | 'skill_level'
    | 'class_level'
    | 'quest_complete'
    | 'not_quest_complete'
    | 'faction_rep'
    | 'item_owned'
    | 'lore_discovered'
    | 'world_tier'
    | 'account_level'
    | 'gold'
    | 'race'
    | 'class'
    | 'world_flag';
  targetId?: ContentId;
  amount: number;
  flagValue?: string | boolean | number;
}

export interface Modifier {
  stat: string;
  op: 'add' | 'mul' | 'override';
  value: number;
  condition?: {
    biome?: string;
    combatStyle?: CombatStyle;
    enemyType?: string;
  };
}

// ============================================================================
// ASSET MANIFEST & LOCALIZATION
// ============================================================================

export interface AssetEntry {
  imageKey: string;
  path: string; // e.g. /assets/skills/skill_woodcutting.webp (512x512)
  fallbackIcon: string;
  fallbackGlyph: string;
  accentHex: string;
  bgGradient: [string, string];
  label: string;
}

export type AssetManifest = Record<string, AssetEntry>;
export type StringTable = Record<string, string>;

// ============================================================================
// SKILLS, ACTIONS, MASTERY, MILESTONES, SYNERGIES & PASSIVES
// ============================================================================

export interface XpCurveDef {
  baseXp: number;
  growthRate: number;
  softCapLevel: number;
  softCapExponent: number;
}

export interface SynergyEdge {
  sourceSkillId: ContentId;
  targetSkillId: ContentId;
  perLevels: number;
  effect: Modifier;
  descriptionKey: string;
}

export type SkillMechanicType =
  | 'node_quality_and_tool'
  | 'passive_workshop_cycle'
  | 'heat_or_window'
  | 'breeding_or_crop_cycle'
  | 'recipe_discovery'
  | 'risk_backlash'
  | 'tiered_tool_wear'
  | 'combat_stat_scaling';

export interface SkillMechanicParams {
  rareNodeChance?: number;
  rareYieldBonus?: number;
  rareQsBonus?: number;
  windowPeriodCycles?: number;
  windowQsBonus?: number;
  windowXpMult?: number;
  cycleStages?: number;
  matureYieldBonus?: number;
  rareByproductItemId?: ContentId;
  rareByproductChance?: number;
  discoveryChance?: number;
  discoverableRecipeIds?: ContentId[];
  backlashChance?: number;
  backlashDamageRatio?: number;
  backlashFlavor?:
    | 'hp_burn'
    | 'ward_shock'
    | 'soul_chill'
    | 'mana_overload'
    | 'temporal_lag'
    | 'explosive_mishap';
  manaBurnRatio?: number;
  attentionRiskChance?: number;
  attentionBonusYield?: number;
  attentionBonusXpMult?: number;
  researchNodeIds?: ContentId[];
  researchChance?: number;
  sustainHealRatio?: number;
  workshopEfficiencyPct?: number;
  toolTierWearReductionPerTier?: number;
}

export interface SkillDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  category: SkillCategory;
  imageKey: string;
  xpCurve: XpCurveDef;
  mechanicType: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  actionIds: ContentId[];
  passiveIds: ContentId[];
  milestoneIds: ContentId[];
  synergyEdges: SynergyEdge[];
  featureFlag?: string;
}

export interface ActionDef {
  id: ContentId;
  skillId: ContentId;
  nameKey: string;
  levelReq: number;
  durationTicks: TickCount; // Integer multiple of 10
  inputs: { itemId: ContentId; quantity: number }[];
  outputs: { itemId: ContentId; minQty: number; maxQty: number; chance: number }[];
  byproducts: { itemId: ContentId; quantity: number; chance: number }[];
  xp: number;
  masteryXp: number;
  failureChance: number;
  failureRule: {
    consumeInputs: boolean;
    partialXpRatio: number;
    wasteItemId?: ContentId;
    toolWearMult: number;
  };
  stationReq?: { stationId: ContentId; minTier: number };
  toolReq?: { toolType: string; minTier: number };
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  unlockConditions: UnlockCondition[];
  masteryId: ContentId;
  isPassiveEligible: boolean;
  tags: string[];
}

export interface MasteryDef {
  id: ContentId;
  actionId: ContentId;
  maxRecommendedLevel: number;
  xpCurve: XpCurveDef;
  bonusesPerLevel: {
    speedPct: number;
    yieldPct: number;
    qsBonus: number;
    failReductionPct: number;
    xpPct: number;
  };
  checkpoints: {
    level: number;
    effectKey: string;
    modifiers: Modifier[];
  }[];
}

export interface MilestoneDef {
  id: ContentId;
  skillId: ContentId;
  level: number;
  nameKey: string;
  rewards: {
    unlockActionId?: ContentId;
    unlockPassiveSlot?: number;
    unlockAutomationId?: ContentId;
    modifiers?: Modifier[];
  };
}

export interface PassiveDef {
  id: ContentId;
  skillId: ContentId;
  actionId: ContentId;
  nameKey: string;
  slotCost: 1;
  cycleMultiplierTicks: number;
  stationReq?: { stationId: ContentId; minTier: number };
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  unlockConditions: UnlockCondition[];
  altUnlockConditions?: UnlockCondition[];
  goldUnlockCost?: number;
  tags?: string[];
  requiredBiomes?: string[];
}

// ============================================================================
// CRAFTING, ITEMS, MATERIALS, TIERS, STATIONS & TOOLS
// ============================================================================

export interface ItemTierDef {
  id: ItemTierId;
  rank: number;
  nameKey: string;
  colorHex: string;
  iconShape: string;
  statMult: number;
  valueMult: number;
  enchantSlots: number;
  uniqueEffectSlots: number;
  specialSlots: number;
  durabilityMult: number;
  salvageYield: number;
  shiftCoef: number;
}

export interface MaterialDef {
  id: ContentId;
  ladder: 'metal' | 'wood' | 'fish' | 'herb' | 'hide' | 'fiber' | 'stone' | 'gem';
  tierIndex: number; // Implicit 1..12+ (never displayed numerically in UI)
  nameKey: string;
  levelBand: [number, number];
  baseStat: number;
  baseDurability: number;
  baseValue: number;
  maxItemTierCeiling: ItemTierId;
  awakeningScale?: {
    statMult: number;
    xpMult: number;
    valueMult: number;
  };
}

export type EquipSlotId =
  | 'main_hand'
  | 'off_hand'
  | 'head'
  | 'chest'
  | 'legs'
  | 'feet'
  | 'ring_1'
  | 'ring_2'
  | 'earring_1'
  | 'earring_2'
  | 'necklace'
  | 'belt';

export type LegacyEquipSlotId =
  | 'weapon'
  | 'offhand'
  | 'hands'
  | 'ring'
  | 'amulet'
  | 'talisman'
  | 'tool';

export type SetArchetypeTag =
  | 'weapon_2h'
  | 'weapon_pair'
  | 'armor_4pc'
  | 'jewelry_6pc'
  | 'class_combat_full'
  | 'skill_category_hybrid'
  | 'non_combat_unified'
  | 'subclass_armor'
  | 'generic_filler';

export interface SubclassAbilityBoostDef {
  subclassId: ContentId;
  damageMultPct?: number;
  cooldownReductionPct?: number;
  healMultPct?: number;
}

export interface EquipmentSetBonusDef {
  requiredPieces: number; // 1, 2, 4, 6, 8, or 10
  bonusSlotScope?: 'armor_jewelry' | 'weapon_2h' | 'weapon_pair';
  requiresMatchingTool?: boolean;
  requiresToolBeltSynergy?: boolean;
  label: string;
  description: string;
  modifiers: Modifier[];
  subclassAbilityBoost?: SubclassAbilityBoostDef;
  subclassAbilityBoosts?: SubclassAbilityBoostDef[];
}

export interface EquipmentSetDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  archetypeTag: SetArchetypeTag;
  classId?: ContentId;
  subclassId?: ContentId;
  tierIndex?: number; // 1..12
  skillCategory?: SkillCategory;
  appliesToAllNonCombat?: boolean;
  progressionBand: 1 | 2 | 3 | 4 | 5;
  minLevel: number;
  maxLevel: number;
  pieceItemIds: ContentId[];
  matchingToolTypes?: string[];
  bonuses: EquipmentSetBonusDef[];
  isGenericFiller?: boolean;
}

export type ConsumableCategory =
  | 'healing_food'
  | 'combat_food'
  | 'gathering_food'
  | 'crafting_food'
  | 'combat_elixir'
  | 'gathering_elixir'
  | 'crafting_elixir'
  | 'resistance_flask'
  | 'xp_tonic'
  | 'utility_draught';

export type ConsumableSkillCategory =
  | 'combat'
  | 'gathering'
  | 'processing'
  | 'magic'
  | 'rogue'
  | 'social'
  | 'support'
  | 'utility';

export type ConsumableFamilyGroup = 'combat_recovery' | 'lifeskill' | 'utility';

export interface ItemAffixRoll {
  id: string;
  stat: string;
  value: number;
  isCapstone?: boolean;
}

export type EquipDomain = 'combat' | 'lifeskill' | 'universal';

export interface ItemDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  imageKey: string;
  kind:
    | 'raw'
    | 'refined'
    | 'component'
    | 'equipment'
    | 'tool'
    | 'consumable'
    | 'quest'
    | 'lore'
    | 'blueprint';
  materialId?: ContentId;
  tierIndex?: number;
  fixedRarity?: ItemTierId;
  fixedPrice?: number;
  slotWeight?: number;
  equipSlot?: EquipSlotId;
  equipDomain?: EquipDomain;
  setId?: ContentId;
  archetypeTag?: SetArchetypeTag;
  isTwoHanded?: boolean;
  progressionBand?: number;
  skillCategoryTag?: SkillCategory;
  skillIdTag?: ContentId;
  subclassId?: ContentId;
  weaponClass?: string;
  armorWeight?: 'cloth' | 'light' | 'medium' | 'heavy';
  combatStyle?: CombatStyle;
  allowedClassIds?: ContentId[];
  allowedRaceIds?: ContentId[];
  requiredSkillLevels?: { skillId: ContentId; level: number }[];
  baseStats: Record<string, number>;
  baseDurability: number;
  baseValue: number;
  stackable: boolean;
  consumeEffect?: {
    healHp?: number;
    cooldownTicks?: number;
    cooldownGroup?: string;
    category?: ConsumableCategory;
    durationTicks?: number;
    statusEffectId?: ContentId;
    modifiers?: Modifier[];
  };
  salvageYieldRatio?: number;
  salvageOutputs?: { itemId: ContentId; quantity: number }[];
  repairCost?: {
    goldPerDurability: number;
    materialItemId?: ContentId;
    materialQty?: number;
    fieldFailChance?: number;
  };
  consumableFamilyId?: ContentId;
  consumableFamilyGroup?: ConsumableFamilyGroup;
  consumableSkillCategory?: ConsumableSkillCategory;
  exemptFromTierMatrix?: boolean;
  wtGateExempt?: boolean;
  minWorldTier?: number;
  noSell?: boolean;
  tags: string[];
}

export type ItemSortMode = 'newest' | 'tier' | 'value' | 'qty' | 'type' | 'name';

export type BulkItemCategory = 'junk' | 'gear' | 'tool' | 'material' | 'consumable';

export interface BulkActionFilter {
  categories: BulkItemCategory[];
  tiers: ItemTierId[];
  /** Optional rule-based protection: protect gear with at least this many affixes/enchantments. */
  minAffixCountToProtect?: number;
  /** Optional rule-based protection: protect gear usable by the active character's class. */
  protectMatchingClassGear?: boolean;
  /** Optional rule-based protection: protect lifeskill/gathering/crafting gear & tools. */
  protectLifeskillGear?: boolean;
}

export interface ShopStockEntry {
  itemId: ContentId;
  tier: ItemTierId;
  priceOverride?: number;
  tokenCost?: number;
  minFactionRep?: number;
  requiredQuestId?: ContentId;
}

export interface ShopDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  regionId: ContentId;
  shopKind?: 'outfitter' | 'quartermaster' | 'endgame';
  factionId?: ContentId;
  minFactionRep?: number;
  requiredQuestId?: ContentId;
  tierIndex?: number;
  buyPriceMult: number;
  sellPriceMult: number;
  baseStock: ShopStockEntry[];
  rotatingPool: ShopStockEntry[];
}

export interface RecipeDef {
  id: ContentId;
  nameKey: string;
  skillId: ContentId;
  levelReq: number;
  stationReq?: { stationId: ContentId; minTier: number };
  toolReq?: { toolType: string; minTier: number };
  durationTicks: TickCount; // Integer multiple of 10
  inputs: { itemId: ContentId; quantity: number }[];
  outputs: { itemId: ContentId; minQty: number; maxQty: number }[];
  byproducts: { itemId: ContentId; quantity: number; chance: number }[];
  xp: number;
  masteryXp: number;
  masteryId?: ContentId;
  failureChance: number;
  currencyCosts?: Partial<Record<CurrencyId, number>>;
  failureRule?: {
    consumeInputs: boolean;
    partialXpRatio: number;
    wasteItemId?: ContentId;
    toolWearMult: number;
  };
  allowsHighTierCraft: boolean;
  tierRollWeights: Record<ItemTierId, number>;
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  unlockConditions: UnlockCondition[];
  tags: string[];
}

export interface StationDef {
  id: ContentId;
  nameKey: string;
  imageKey: string;
  tiers: {
    tier: number;
    nameKey: string;
    buildCost: { itemId: ContentId; quantity: number }[];
    goldCost: number;
    qsBonus: number;
    speedBonusPct?: number;
    perks?: string[];
  }[];
}

export interface ToolDef {
  id: ContentId;
  itemId: ContentId;
  toolType: string;
  tier: number;
  speedBonusPct: number;
  qsBonus: number;
  failReductionPct: number;
  maxDurability: number;
}

// ============================================================================
// RACES, CLASSES, SUBCLASSES, ABILITIES & RESOURCES
// ============================================================================

export interface ResourceDef {
  id: ResourceId;
  nameKey: string;
  colorHex: string;
  maxBase: number;
  regenPer10Ticks: number;
  decayOutOfCombatPer10Ticks: number;
}

export interface StatusEffectDef {
  id: ContentId;
  nameKey: string;
  imageKey: string;
  kind: 'buff' | 'debuff' | 'dot' | 'hot' | 'cc' | 'shield';
  durationTicks: TickCount;
  maxStacks: number;
  stackRule: 'refresh' | 'stack' | 'highest';
  tickIntervalTicks: TickCount;
  damageType?: DamageType;
  tickPower: number;
  modifiers: Modifier[];
}

export interface AbilityDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  imageKey: string;
  unlockClassLevel: number;
  resourceCost: { resourceId: ResourceId; amount: number }[];
  cooldownTicks: TickCount;
  targeting: 'self' | 'single_enemy' | 'all_enemies' | 'party';
  damageType?: DamageType;
  damageCoeff: number;
  healCoeff?: number;
  appliesStatus?: {
    statusId: ContentId;
    chance: number;
    target: 'self' | 'enemy';
  }[];
  summonId?: ContentId;
  /** v1.4.1 explicit tactical role tags for ability bar, combos & CI validation. */
  roleTags?: ('Primer' | 'Detonator' | 'Interrupt' | 'Cleanse' | 'Ward' | 'Block' | 'Sustain')[];
  /** v1.4.1 AI threshold routing hint matching HeroAiThresholdConfig. */
  aiRoleHint?: 'burst' | 'aoe' | 'dispel' | 'sustain' | 'interrupt' | 'utility';
}

export interface RaceDef {
  id: ContentId;
  nameKey: string;
  loreKey: string;
  imageKey: string;
  attributeMods: Record<string, number>;
  skillBonuses: {
    skillId: ContentId;
    xpPct: number;
    yieldPct?: number;
    qsBonus?: number;
  }[];
  signatureAbilityId: ContentId;
  passives: {
    id: ContentId;
    nameKey: string;
    modifiers: Modifier[];
    specialRuleKey?: string;
  }[];
  factionRepMods: {
    factionId?: ContentId;
    factionTag?: string;
    repPct: number;
  }[];
  originQuestId: ContentId;
}

export interface SubclassDef {
  id: ContentId;
  classId: ContentId;
  nameKey: string;
  descriptionKey: string;
  unlockClassLevel: number;
  abilityIds: ContentId[];
  passiveModifiers: Modifier[];
}

export interface ClassDef {
  id: ContentId;
  nameKey: string;
  category: 'melee' | 'ranged' | 'magic' | 'support';
  imageKey: string;
  resources: ResourceId[];
  allowedWeaponClasses: string[];
  allowedArmorWeights: ('cloth' | 'light' | 'medium' | 'heavy')[];
  allowShield: boolean;
  xpCurve: XpCurveDef;
  isStarter: boolean;
  unlockConditions: UnlockCondition[];
  goldUnlockCost?: number;
  disallowMetalArmor?: boolean;
  coreAbilityIds: ContentId[];
  subclasses: [SubclassDef, SubclassDef];
  skillBonuses: {
    skillId: ContentId;
    xpPct: number;
    qsBonus?: number;
  }[];
  passiveModifiers: Modifier[];
  originQuestId: ContentId;
}

// ============================================================================
// COMBAT: ENEMIES, BOSSES, DUNGEONS, RAIDS & LOOT
// ============================================================================

export interface LootDropEntry {
  itemId: ContentId;
  minQty: number;
  maxQty: number;
  tierRange: [ItemTierId, ItemTierId];
  weightOrChance: number;
  conditions?: UnlockCondition[];
}

export interface LootTableDef {
  id: ContentId;
  fixedDrops: LootDropEntry[];
  rollingDrops: LootDropEntry[];
  rollCount: number;
  goldRange: [number, number];
}

export interface EnemyDef {
  id: ContentId;
  nameKey: string;
  imageKey: string;
  tier: 'common' | 'elite' | 'boss' | 'world_boss';
  /** Explicit mutually-exclusive encounter classification flags (v1.1.0). */
  isInstancedBoss?: boolean;
  isElite?: boolean;
  archetype?: string;
  tierIndex?: number;
  affixes?: ContentId[];
  combatStyle: CombatStyle;
  level: number;
  maxHp: number;
  attackIntervalTicks: TickCount; // Integer multiple of 6
  stats: Record<string, number>;
  resistances: Partial<Record<DamageType, number>>;
  abilities: {
    abilityId: ContentId;
    hiddenCooldownTicks: TickCount;
  }[];
  lootTableId: ContentId;
  xpReward: number;
  classXpReward: number;
  factionId?: ContentId;
}

export interface BossDef extends EnemyDef {
  bossStyle: 'phase_based' | 'stat_check';
  statCheckReq?: {
    minEffectivePower?: number;
    minEffectiveDefense?: number;
    minCombatLevel?: number;
  };
  phases: {
    hpThresholdPct: number;
    addEnemyIds?: ContentId[];
    unlockAbilityIds: ContentId[];
    arenaModifiers: Modifier[];
  }[];
}

export interface DungeonRoomDef {
  id: ContentId;
  nameKey: string;
  kind: 'combat' | 'elite' | 'treasure' | 'rest' | 'hazard' | 'boss';
  enemyIds?: ContentId[];
  lootTableId?: ContentId;
  hazardCheckSkillId?: ContentId;
}

export interface DungeonDef {
  id: ContentId;
  nameKey: string;
  regionId: ContentId;
  recommendedLevel: number;
  tierIndex?: number;
  pacingTier?: 'short' | 'medium' | 'long';
  targetDurationTicks?: TickCount;
  isRaid?: boolean;
  minPartySize?: number;
  maxPartySize?: number;
  lockoutTicks?: TickCount;
  bossSequenceIds?: ContentId[];
  resonanceReward?: number;
  worldTierMin?: number;
  entryRoomId: ContentId;
  bossRoomId: ContentId;
  rooms: Record<ContentId, DungeonRoomDef>;
  edges: {
    fromRoomId: ContentId;
    toRoomId: ContentId;
    labelKey: string;
  }[];
  completionRewardTableId: ContentId;
}

export interface RaidDef extends DungeonDef {
  bossSequenceIds: ContentId[];
  resonanceReward: number;
  worldTierMin: number;
}

// ============================================================================
// WORLD, FACTIONS, NPCS, QUESTS, DIALOGUE, LORE & EVENTS
// ============================================================================

export type RegionDynamicState =
  | 'prosperous'
  | 'contested'
  | 'corrupted'
  | 'blighted'
  | 'awakened'
  | 'reclaimed'
  | 'blessed';

export type FrontierSectorId = 'north' | 'east' | 'south' | 'west';

export interface FrontierRegionMeta {
  sector: FrontierSectorId;
  sectorIndex: number;
  ringDepth: number;
  originAnchorId: ContentId;
  parentRegionId: ContentId;
  landmassName: string;
  riverName?: string;
  mountainRange?: string;
  geographyFeatures: string[];
  localLoreFragment: string;
  seedHash: number;
  worldTierMin: number;
  generatedAtTick: number;
}

export interface RegionDef {
  id: ContentId;
  nameKey: string;
  descriptionKey?: string;
  cultureKey?: string;
  capitalName?: string;
  settlements?: string[];
  landmarks?: string[];
  resourceTierBand?: [number, number];
  layer: 'anchor' | 'frontier';
  biome: string;
  controllingFactionId: ContentId;
  safetyProfile: 'safe' | 'standard' | 'perilous' | 'abyssal';
  xpMult: number;
  lootMult: number;
  levelBand: [number, number];
  resourceNodeIds: ContentId[];
  enemyIds: ContentId[];
  dungeonIds: ContentId[];
  raidIds?: ContentId[];
  npcIds: ContentId[];
  loreIds?: ContentId[];
  adjacentRegionIds: ContentId[];
  defaultDynamicState?: RegionDynamicState;
  mapCoord?: { x: number; y: number };
  tags?: string[];
  unlockConditions?: UnlockCondition[];
  biomeHazards?: string[];
  dominantLadders?: MaterialDef['ladder'][];
  frontierMeta?: FrontierRegionMeta;
}

export interface FactionDef {
  id: ContentId;
  nameKey: string;
  philosophyKey: string;
  imageKey: string;
  disposition: 'political' | 'hostile_all';
  homeRegionId: ContentId;
  leaderNpcId?: ContentId;
  ranks: {
    rank: number;
    nameKey: string;
    repThreshold: number;
  }[];
  relationships: Record<ContentId, 'ally' | 'neutral' | 'hostile' | 'war'>;
  vendorItemIds: ContentId[];
  tags?: string[];
  unlockConditions?: UnlockCondition[];
  biomeAffinities?: string[];
}

export interface NPCDef {
  id: ContentId;
  nameKey: string;
  titleKey: string;
  imageKey: string;
  regionId: ContentId;
  factionId: ContentId;
  isVendor: boolean;
  shopBaseStockIds: ContentId[];
  shopRotatingPoolIds: ContentId[];
  dialogueRootId: ContentId;
}

export interface DialogueChoice {
  textKey: string;
  nextNodeId?: ContentId;
  gates?: UnlockCondition[];
  effects?: {
    setWorldFlag?: string;
    addRep?: { factionId: ContentId; amount: number };
    startQuestId?: ContentId;
    completeQuestId?: ContentId;
    giveItemId?: ContentId;
    giveGold?: number;
    discoverLoreId?: ContentId;
    setRegionState?: { regionId: ContentId; state: RegionDynamicState };
    progressQuestObj?: { questId: ContentId; objectiveId: string; amount?: number };
  };
}

export interface DialogueDef {
  id: ContentId;
  speakerNpcId: ContentId;
  nodes: Record<string, { textKey: string; choices: DialogueChoice[] }>;
}

export interface ActiveDialogueState {
  npcId: ContentId;
  dialogueId: ContentId;
  nodeId: string;
}

export interface QuestDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  questKind:
    | 'kill'
    | 'gather'
    | 'craft'
    | 'deliver'
    | 'escort'
    | 'explore'
    | 'story'
    | 'puzzle'
    | 'choice';
  giverNpcId: ContentId;
  factionId?: ContentId;
  prerequisites: UnlockCondition[];
  objectives: {
    id: string;
    kind: string;
    targetId: ContentId;
    requiredCount: number;
  }[];
  rewards: {
    xp: { skillId: ContentId; amount: number }[];
    gold: number;
    factionRep: number;
    items: { itemId: ContentId; tier: ItemTierId; qty: number }[];
    loreIds?: ContentId[];
  };
  worldStateEffects?: Record<string, string | boolean | number>;
  questline?: 'main' | 'faction' | 'side' | 'class' | 'class_unlock' | 'dungeon' | 'raid' | 'daily';
  isDaily?: boolean;
  chainId?: ContentId;
  stageIndex?: number;
  branchChoiceFlags?: string[];
  recommendedLevel?: number;
  chapterOrder?: number;
  unlocksClassId?: ContentId;
}

export interface AchievementDef {
  id: ContentId;
  nameKey: string;
  descriptionKey: string;
  category: 'progression' | 'combat' | 'dungeons' | 'crafting' | 'economy' | 'exploration' | 'rebirth';
  iconKey: string;
  statKey: string;
  threshold: number;
  rewardTitle?: string;
  rewardGold?: number;
  rewardLegacyPoints?: number;
}

export interface LoreEntryDef {
  id: ContentId;
  titleKey: string;
  taglineKey?: string;
  category: 'cosmology' | 'history' | 'faction' | 'race' | 'artifact' | 'region';
  bodyKey: string;
  authorNoteKey?: string;
  relatedIds?: ContentId[];
  unlockConditions: UnlockCondition[];
}

export interface WorldEventDef {
  id: ContentId;
  nameKey: string;
  trigger:
    | { kind: 'in_world_calendar'; month: number; dayRange: [number, number] }
    | { kind: 'device_holiday'; month: number; dayRange: [number, number] }
    | { kind: 'quest_flag'; flag: string };
  globalModifiers: Modifier[];
  exclusiveEnemyIds: ContentId[];
  exclusiveRecipeIds: ContentId[];
}

// ============================================================================
// RUNTIME SAVE STATE SNAPSHOT & SIMULATION EVENTS
// ============================================================================

export type RngStateTuple = [number, number, number, number];

export interface ItemSocket {
  id: string;
  kind: 'standard' | 'transcendent' | 'awakened';
  gemId?: ContentId;
}

export interface ItemInstance {
  instanceId: string;
  itemId: ContentId;
  tier: ItemTierId;
  quantity: number;
  acquiredSeq?: number;
  durability?: number;
  maxDurability?: number;
  enchantmentIds?: ContentId[];
  affixes?: ItemAffixRoll[];
  affixRerollCount?: number;
  uniqueEffectId?: ContentId;
  upgradeLevel?: number;
  awakened?: boolean;
  sockets?: ItemSocket[];
  quarantinedSockets?: ItemSocket[];
  legacyClamped?: boolean;
  locked?: boolean;
  isHeirloom?: boolean;
  equipDomain?: EquipDomain;
}

export interface ActionSnapshot {
  actionId: ContentId;
  recipeId?: ContentId;
  skillId: ContentId;
  masteryId: ContentId;
  levelReq?: number;
  durationTicks: TickCount;
  inputs: { itemId: ContentId; quantity: number }[];
  outputs: { itemId: ContentId; minQty: number; maxQty: number; chance: number }[];
  byproducts: { itemId: ContentId; quantity: number; chance: number }[];
  xp: number;
  masteryXp: number;
  failureChance: number;
  failureRule: {
    consumeInputs: boolean;
    partialXpRatio: number;
    wasteItemId?: ContentId;
    toolWearMult: number;
  };
  allowsHighTierCraft?: boolean;
  tierRollWeights?: Record<ItemTierId, number>;
  toolType?: string;
  minToolTierReq?: number;
  toolTierSnapshot?: number;
  stationTierSnapshot?: number;
  avgInputTierRank?: number;
  minInputTierRank?: number;
  maxInputTierRank?: number;
  mechanicType?: SkillMechanicType;
  mechanicParams?: SkillMechanicParams;
  targetTier?: ItemTierId;
}

export interface ActiveTaskState {
  kind: 'idle' | 'skill' | 'craft' | 'combat' | 'dungeon';
  targetId?: ContentId;
  label?: string;
  progressTicks: number;
  durationTicks: number;
  cyclesCompleted: number;
  inputsConsumedForCycle?: boolean;
  snapshotInputs?: { itemId: ContentId; quantity: number }[];
  actionSnapshot?: ActionSnapshot;
  queueEntryId?: string;
  pausedReason?: 'inventory_full' | 'PAUSED_IN_PARTY' | 'missing_inputs' | 'missing_tool';
  mirroredFromPartyId?: string;
  mirroredLeaderTargetId?: ContentId;
  mirroredFallback?: boolean;
  targetTier?: ItemTierId;
  respawnTicksRemaining?: number;
  respawnDurationTicks?: number;
}

export type QueueStopCondition =
  | { type: 'count'; targetCount: number }
  | { type: 'target_level'; skillId: ContentId; targetLevel: number }
  | { type: 'target_item_qty'; itemId: ContentId; targetQty: number }
  | { type: 'resource_exhausted' };

export interface ActionQueueEntry {
  queueId: string;
  kind: 'skill' | 'craft' | 'combat';
  targetId: ContentId;
  stopAtCount?: number;
  stopCondition?: QueueStopCondition;
  completedCount: number;
  held?: boolean;
  heldReason?: string;
}

export interface PassiveSlotState {
  slotIndex: number;
  unlocked?: boolean;
  passiveId: ContentId | null;
  progressTicks: number;
  durationTicks: number;
  cyclesCompleted: number;
  inputsConsumedForCycle?: boolean;
  waitingForInputs?: boolean;
  pausedReason?: 'inventory_full';
  actionSnapshot?: ActionSnapshot;
}

export interface ActiveStatusEffect {
  statusId: ContentId;
  source: 'player' | 'enemy';
  remainingTicks: TickCount;
  tickProgress: TickCount;
  stacks: number;
  appliedMagnitude: number;
}

export type CombatLogKind =
  | 'hit'
  | 'miss'
  | 'ability'
  | 'status'
  | 'heal'
  | 'kill'
  | 'death'
  | 'loot'
  | 'dungeon'
  | 'flee';

export interface CombatLogEntry {
  id: string;
  tick: TickCount;
  kind: CombatLogKind;
  actor: string;
  target?: string;
  amount?: number;
  summary: string;
}

export type PartyRole = 'tank' | 'healer' | 'dps' | 'support' | 'hybrid';
export type PartyMode = 'combat' | 'dungeon' | 'raid' | 'infinite' | 'gathering' | 'crafting';
export type PartyMemberActivityState =
  | 'LEADING'
  | 'ASSISTING'
  | 'IN_COMBAT'
  | 'PAUSED_IN_PARTY'
  | 'STANDBY';
export type PartyLootPolicy = 'leader_bag' | 'shared_bank' | 'need_greed' | 'role_priority';
export type LoadoutKind = 'combat' | 'lifeskill' | 'all' | 'crafting' | 'gathering';
export type DungeonDifficultyId =
  | 'novice'
  | 'adept'
  | 'veteran'
  | 'heroic'
  | 'mythic'
  | 'torment'
  | 'cataclysm'
  | 'astral'
  | 'sovereign'
  | 'abyssal';

export interface PausedTaskSnapshot {
  partyId: string;
  pausedAtTick: TickCount;
  activeTask: ActiveTaskState;
}

export interface PartyMemberState {
  characterId: string;
  role: PartyRole;
  state?: PartyMemberActivityState;
  standby?: boolean;
  pausedSnapshot?: PausedTaskSnapshot;
  preMirrorSnapshot?: PausedTaskSnapshot;
  mirroredTargetId?: ContentId;
  mirroredFallback?: boolean;
  mirroredBlockedReason?: 'missing_tool' | 'missing_inputs' | 'inventory_full';
  contributedTicks?: number;
  /** Optional per-member account WT unlock override for cross-account/co-op WT clamping (defaults to state.account.highestWorldTierUnlocked). */
  accountHighestUnlockedWT?: number;
  /** Optional active raid/instance lockout expiration tick for this member. */
  raidLockoutUntilTick?: TickCount;
  /** Temporary zone-transition lock ticks; Auto-Follow retries once on the next tick when > 0. */
  zoneTransitionLockTicks?: number;
  /** True when Auto-Follow deferred this member for a single next-tick retry after zone transition. */
  pendingAutoFollowRetry?: boolean;
  /** Most recent Auto-Follow skip reason (dead/lockout remain skipped until manual re-deploy). */
  autoFollowSkipReason?: 'dead' | 'lockout' | 'zone_transition' | null;
  /** True when member was skipped due to death or lockout and requires explicit manual re-deploy. */
  manualRedeployRequired?: boolean;
}

export type PartyTemplateTag = 'speed_farm' | 'dungeon_push' | 'gathering_crew' | 'custom';

export interface PartyPresetMemberSnapshot {
  role: PartyRole;
  activeDomain: 'combat' | 'lifeskill';
  combatSlotItemIds: Record<string, string | null>;
  lifeskillSlotItemIds: Record<string, string | null>;
  toolSlotItemIds: Record<string, string | null>;
  slottedAbilityIds: (ContentId | null)[];
  flexAbilityId?: ContentId | null;
  talentLoadoutKey?: TalentLoadoutKey;
  talentAllocation?: TalentAllocationMap;
}

export interface PartyPreset {
  id: string;
  name: string;
  mode: PartyMode;
  leaderId: string;
  memberIds: string[];
  roles: Record<string, PartyRole>;
  lootPolicy: PartyLootPolicy;
  requireReadyCheck?: boolean;
  autoFollowLeader?: boolean;
  /** v1.2.0 optional template tag and bundled loadout/bar/talent snapshots. */
  templateTag?: PartyTemplateTag;
  description?: string;
  memberSnapshots?: Record<string, PartyPresetMemberSnapshot>;
}

export interface HeroAiThresholdConfig {
  holdBurstForEliteOrBoss?: boolean;
  aoeMinTargets?: number;
  prioritizeDispels?: boolean;
  healThresholdPct?: number;
  /** v1.4.1 AI resource reserve % threshold below which builders/primers take priority over spenders. */
  resourceReservePct?: number;
}

export interface PersistentPartyState {
  id: string;
  mode: PartyMode;
  leaderId: string;
  members: PartyMemberState[];
  targetRegionId?: ContentId;
  targetDungeonId?: ContentId;
  difficulty?: DungeonDifficultyId;
  createdAtTick: TickCount;
  sharedYieldPool?: Record<ContentId, number>;
  lootPolicy?: PartyLootPolicy;
  requireReadyCheck?: boolean;
  autoFollowLeader?: boolean;
  leaderFollowAuto?: boolean;
  pendingAutoPartyMode?: PartyMode;
  /** v1.3.0 per-hero role-aware auto-cast AI thresholds. */
  heroAiThresholds?: Record<string, HeroAiThresholdConfig>;
  active: boolean;
}

export interface CharacterLoadoutConfig {
  activeDomain: 'combat' | 'lifeskill';
  combatSlotItemIds: Record<string, string | null>;
  lifeskillSlotItemIds: Record<string, string | null>;
  toolSlotItemIds: Record<string, string | null>;
  lastUpdatedTick?: TickCount;
}

export type TalentTreeSlot = 'tree1' | 'tree2' | 'tree3';
export type TalentPoolKind = 'combat' | 'mastery';
export type TalentLoadoutKey = 'combat' | 'lifeskill';
export type TalentNodeKind = 'standard' | 'notable' | 'keystone';
export type TalentTree3ScopeKey =
  | 'guile_trade'
  | 'lore_exploration'
  | 'science_medicine'
  | 'crafting_gathering'
  | 'combat_utility';
export type DevTalentPresetId =
  | 'max_sub_a'
  | 'max_sub_b'
  | 'hybrid_80_80'
  | 'full_mastery'
  | 'reset_all';

export interface TalentSkillBonusPerRank {
  scopeKey?: TalentTree3ScopeKey;
  skillCategories?: SkillCategory[];
  skillIds?: ContentId[];
  xpPct?: number;
  yieldPct?: number;
  speedPct?: number;
  qsBonus?: number;
}

export interface TalentProcEffect {
  trigger: 'on_crit' | 'on_kill' | 'on_interrupt' | 'low_resource' | 'on_block';
  summary: string;
  resourcePulsePct?: number;
  damageBonusPct?: number;
  shieldPct?: number;
}

export interface TalentResourceReservePerk {
  reserveReductionPct?: number;
  onKillResourcePulsePct?: number;
  builderDamageBonusPct?: number;
}

export type TalentPassiveLaneTag =
  | 'gathering'
  | 'magic'
  | 'guile_trade'
  | 'lore_exploration'
  | 'science_medicine'
  | 'combat_training'
  | 'active_only';

export interface TalentNodeDef {
  id: ContentId;
  classId: ContentId;
  treeSlot: TalentTreeSlot;
  pool: TalentPoolKind;
  row: number;
  col: number;
  kind: TalentNodeKind;
  maxRanks: number;
  requiredTreePoints: number;
  name: string;
  description: string;
  /** Strictly synergy-only tags (never hard equip or allocation requirements). */
  synergyTags: string[];
  /** For Tree 1 (0) and Tree 2 (1), indicates linked subclass index. */
  subclassIndex?: 0 | 1;
  subclassId?: ContentId;
  abilityRefId?: ContentId;
  /** Optional branching connector parents within the same tree (visual + pathing metadata; row gates remain authoritative). */
  parentNodeIds?: ContentId[];
  /** Optional split/choice node indicator for WoW-style branching silhouettes. */
  isChoiceNode?: boolean;
  choiceGroupId?: string;
  /** Optional ability unlocked/amplified from the expanded 20-skill class kit. */
  unlocksAbilityId?: ContentId;
  /** Optional conditional / proc bonus payload for notables and keystones. */
  procEffect?: TalentProcEffect;
  /** Optional resource-reserve / on-kill pulse perk for full-auto rotation sustainability. */
  resourceReservePerk?: TalentResourceReservePerk;
  /** Eligible passive lane tag (crafting/workshop remains strictly active_only). */
  passiveLaneTag?: TalentPassiveLaneTag;
  tree3Scope?: TalentTree3ScopeKey;
  resolvedSkillIds?: ContentId[];
  modifiersPerRank: Modifier[];
  skillBonusPerRank?: TalentSkillBonusPerRank;
}

export interface TalentTreeDef {
  classId: ContentId;
  slot: TalentTreeSlot;
  pool: TalentPoolKind;
  name: string;
  subtitle: string;
  subclassIndex?: 0 | 1;
  subclassId?: ContentId;
  unlockClassLevel?: number;
  rows: 10;
  cols: 4;
  nodes: TalentNodeDef[];
}

export type TalentAllocationMap = Record<ContentId, number>;

export interface TalentBlueprint {
  classId: ContentId;
  subclassId?: ContentId;
  loadout: TalentLoadoutKey;
  nodes: TalentAllocationMap;
  savedAtTick: TickCount;
  label?: string;
}

export interface CharacterTalentState {
  activeByLoadout: Record<TalentLoadoutKey, TalentAllocationMap>;
  preservedGenericByLoadout?: Record<
    TalentLoadoutKey,
    { combat: number; mastery: number }
  >;
  rebirthBlueprints: Partial<Record<TalentLoadoutKey, TalentBlueprint>>;
  lastAutoSavedByLoadout?: Partial<
    Record<TalentLoadoutKey, { nodes: TalentAllocationMap; savedAtTick: TickCount }>
  >;
  autoApplyBlueprintOnRebirth?: boolean;
  pendingRebirthAutoApply?: Partial<Record<TalentLoadoutKey, boolean>>;
}

export interface ActiveConsumableBuff {
  itemId: ContentId;
  category: ConsumableCategory;
  cooldownGroup: string;
  remainingTicks: TickCount;
  totalTicks: TickCount;
  modifiers: Modifier[];
}

export interface HeirloomVaultState {
  maxSlots: number;
  items: ItemInstance[];
}

export interface AccountProfileState {
  username: string;
  avatarId: string;
  title: string;
  featuredCharacterId: string;
}

export interface DungeonRunState {
  dungeonId: ContentId;
  difficulty?: DungeonDifficultyId;
  currentRoomId: ContentId;
  visitedRoomIds: ContentId[];
  clearedRoomIds: ContentId[];
  enemyQueue: ContentId[];
  checkpointRoomIds?: ContentId[];
  bankedLootCount?: number;
  startedAtTick?: TickCount;
  awaitingBranchChoice: boolean;
  completed: boolean;
}

export interface InfiniteDungeonRunState {
  floor: number;
  killsOnFloor: number;
  killsRequired: number;
  isBossFloor: boolean;
  enemyHpMult: number;
  enemyDmgMult: number;
  rewardMult: number;
  totalFloorsCleared: number;
}

export interface PartyMemberCombatState {
  characterId: string;
  role?: PartyRole;
  threat?: number;
  hp: number;
  maxHp: number;
  shield: number;
  attackProgressTicks: TickCount;
  abilityCooldowns: Record<ContentId, TickCount>;
  statuses: ActiveStatusEffect[];
  alive: boolean;
}

export interface DuelRuleSet {
  allowGear: boolean;
  allowAbilities: boolean;
  allowConsumables: boolean;
  maxTicks: number;
}

export interface DuelResult {
  challengerId: string;
  opponentId: string;
  winnerId: string | null;
  ticksElapsed: number;
  challengerRemainingHp: number;
  challengerMaxHp: number;
  opponentRemainingHp: number;
  opponentMaxHp: number;
  rules: DuelRuleSet;
  summaryLog: string[];
}

export interface ActiveEventState {
  activeEventIds: ContentId[];
  lastSyncedInWorldDay: number;
  lastDeviceMonth?: number;
  lastDeviceDay?: number;
}

export interface EncounterMemberMeter {
  characterId: string;
  name: string;
  role: PartyRole;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  activeTicks: number;
  totalResourceTicks: number;
  overcappedResourceTicks: number;
  dryResourceTicks: number;
  castsByAbility: Record<string, number>;
  damageByAbility: Record<string, number>;
}

export interface EncounterMeterState {
  encounterKind: 'open_world' | 'dungeon' | 'raid' | 'infinite';
  label: string;
  startedAtTick: TickCount;
  elapsedTicks: number;
  members: Record<string, EncounterMemberMeter>;
  missedInterruptCount?: number;
  peakSingleHitTaken?: number;
  wipeCause?: string | null;
  wipeDiagnosticDetail?: string | null;
}

export type ComboTag = 'Sunder' | 'Mark' | 'Hex' | 'Bleed' | 'Shock' | 'Ward';

export interface ActiveComboPrimer {
  tag: ComboTag;
  sourceCharId: string;
  sourceName: string;
  expiresAtTick: TickCount;
}

export interface ComboTriggerFlash {
  name: string;
  primerTag: ComboTag;
  detonatorTag: ComboTag;
  kind: 'stagger' | 'burst' | 'shield';
  bonusValue: number;
  triggeredAtTick: TickCount;
  sourceName: string;
  chainLength: number;
}

export interface CombatRuntimeState {
  regionId: ContentId;
  enemyId: ContentId;
  enemyHp: number;
  enemyMaxHp: number;
  enemyShield: number;
  enemyAttackProgressTicks: TickCount;
  enemyAbilityCooldowns: Record<ContentId, TickCount>;
  enemyStatuses: ActiveStatusEffect[];
  activeBossPhaseIndex: number;
  playerAttackProgressTicks: TickCount;
  playerShield: number;
  playerStatuses: ActiveStatusEffect[];
  abilityCooldowns: Record<ContentId, TickCount>;
  resourceTickProgress: TickCount;
  autoAttackEnabled: boolean;
  queuedAbilityId: ContentId | null;
  kills: number;
  deaths: number;
  dungeonRun?: DungeonRunState;
  infiniteDungeonRun?: InfiniteDungeonRunState;
  partyMembers?: PartyMemberCombatState[];
  usedOncePerCombatAbilityIds?: ContentId[];
  nextLogSeq?: number;
  summaryLog: CombatLogEntry[];
  /** v1.2.0 Encounter DPS meter & wipe diagnostics. */
  encounterMeter?: EncounterMeterState;
  lastWipeCause?: string | null;
  lastWipeDetail?: string | null;
  lastWipeTick?: TickCount;
  /** v1.3.0 Primer / Detonator party combo state. */
  activeComboPrimer?: ActiveComboPrimer | null;
  lastComboTrigger?: ComboTriggerFlash | null;
  /** v1.4.1 Deterministic recency tracker (last tick each ability was cast) for 8-slot rotation diversity. */
  lastAbilityCastTick?: Record<ContentId, TickCount>;
}

export interface RacialChoiceState {
  drakoniElement?: 'fire' | 'ice' | 'lightning';
  vaelbornResist?: 'fire' | 'shadow';
  ironboundCore?: 'plating' | 'servo' | 'arcane_core';
}

export type CombatAutoCastMode = 'manual' | 'basic' | 'full';

export interface CharacterStats {
  ticksPlayed: number;
  enemiesDefeated: number;
  bossesDefeated: number;
  deaths: number;
  dungeonsCleared: number;
  infiniteFloorsCleared: number;
  damageDealt: number;
  damageTaken: number;
  abilitiesCast: number;
  itemsGathered: number;
  itemsCrafted: number;
  itemsSalvaged: number;
  goldEarned: number;
  goldSpent: number;
  questsCompleted: number;
}

export interface AccountStats {
  totalTicksPlayed: number;
  totalEnemiesDefeated: number;
  totalBossesDefeated: number;
  totalDeaths: number;
  totalDungeonsCleared: number;
  totalInfiniteFloorsCleared: number;
  highestWorldTierCleared: number;
  totalItemsGathered: number;
  totalItemsCrafted: number;
  totalItemsSalvaged: number;
  totalGoldEarned: number;
  totalGoldSpent: number;
  totalQuestsCompleted: number;
  totalPrestiges: number;
}

export interface CharacterState {
  id: string;
  name: string;
  raceId: ContentId;
  racialChoice?: RacialChoiceState;
  pactUsedDay?: number;
  classId: ContentId;
  subclassId?: ContentId;
  /** v1.3.0 swap cooldown tick timestamp after changing subclass. */
  subclassSwapCooldownUntilTick?: TickCount;
  /** v1.4.0 Unlocked 3-tier skill mutation node IDs keyed by skillId. */
  skillMutations?: Record<ContentId, string[]>;
  classLevels: Record<ContentId, { level: number; xp: number }>;
  skills: Record<ContentId, { level: number; xp: number }>;
  hp: number;
  maxHp: number;
  foodCooldownTicks?: number;
  resources: Partial<Record<ResourceId, number>>;
  slottedAbilityIds: (ContentId | null)[];
  /** v1.2.0 higher-tier Flex cross-class ability slot (unlocked at Class Lv 50, WT2+, or Prestige 1+). */
  flexAbilityId?: ContentId | null;
  combatAutoCastMode?: CombatAutoCastMode;
  equipment: Record<string, ItemInstance | null>;
  combatEquipment?: Record<string, ItemInstance | null>;
  lifeskillEquipment?: Record<string, ItemInstance | null>;
  toolBelt: Record<string, ItemInstance | null>;
  inventory: ItemInstance[];
  maxInventorySlots?: number;
  inventoryUpgradesPurchased?: number;
  carriedGold: number;
  currentRegionId: ContentId;
  activeTask: ActiveTaskState;
  actionQueue: ActionQueueEntry[];
  passiveSlots: PassiveSlotState[];
  unlockedPassiveSlotCount?: number;
  unlockedPassiveIds?: ContentId[];
  combatState?: CombatRuntimeState;
  factionReputation: Record<ContentId, number>;
  /** Faction tokens are per-character, matching per-character factionReputation. */
  factionTokens: Record<ContentId, number>;
  npcStanding: Record<ContentId, number>;
  activeQuests: Record<ContentId, Record<string, number>>;
  completedQuestIds: ContentId[];
  /** Idempotent record of retroactive Lv500 Class Trial Mastery milestone grants (e.g. ["trial_25", "trial_75"]). */
  retroactiveTrialGrantsApplied?: string[];
  failedQuestIds: ContentId[];
  trackedQuestId?: ContentId;
  partyPaused: boolean;
  pausedPartySnapshot?: PausedTaskSnapshot | null;
  activeConsumables?: ActiveConsumableBuff[];
  consumableCooldowns?: Record<string, TickCount>;
  dailyQuestResetDay?: number;
  dailyQuestLastEpochMs?: number;
  affixRerollCounts?: Record<string, number>;
  loadoutConfig?: CharacterLoadoutConfig;
  talents?: CharacterTalentState;
  prestigeCount: number;
  stats?: CharacterStats;
}

export interface AccountState {
  hasCompletedFirstRunCreation: boolean;
  accountLevel: number;
  accountXp: number;
  legacyPoints: number;
  legacyUpgrades: Record<ContentId, number>;
  accountPrestigeCount?: number;
  rebirthTierCounts?: {
    tier1: number;
    tier2: number;
    tier3: number;
  };
  paragonUnlocked?: boolean;
  bankUpgradesPurchased?: number;
  endgameVendorPurchasesPerRebirth?: Record<ContentId, number>;
  stationTiers?: Record<ContentId, number>;
  affixRerollCounts?: Record<string, number>;
  heirloomSlots?: ItemInstance[];
  heirloomVault?: HeirloomVaultState;
  partyState?: PersistentPartyState | null;
  partyPresets?: PartyPreset[];
  profile?: AccountProfileState;
  dungeonLockouts?: Record<ContentId, TickCount>;
  dungeonClears?: Record<ContentId, number>;
  raidClears?: Record<ContentId, number>;
  currencies: Record<CurrencyId, number>;
  masteryTracks: Record<ContentId, { level: number; xp: number }>;
  unlockedAutomationIds: ContentId[];
  unlockedMilestoneIds: ContentId[];
  unlockedActionIds: ContentId[];
  unlockedClassIds: ContentId[];
  unlockedAchievementIds: ContentId[];
  discoveredLoreIds: ContentId[];
  discoveredRecipeIds: ContentId[];
  unlockedResearchIds?: ContentId[];
  collectionProgress: Record<string, ContentId[]>;
  codex?: {
    discoveredIds: ContentId[];
    unreadIds: ContentId[];
    killCounts: Record<ContentId, number>;
    pinnedIds: ContentId[];
  };
  activeWorldTier: number;
  highestWorldTierUnlocked: number;
  deepestInfiniteDungeonFloor: number;
  workshopStations: Record<ContentId, number>;
  eventState?: ActiveEventState;
  lastDuelResult?: DuelResult | null;
  nextInstanceSeq?: number;
  nextCombatLogSeq?: number;
  needsOverflowResolutionModal?: boolean;
  pendingActivityFeedEntries?: string[];
  consumableMigrationApplied?: boolean;
  consumableMigrationSummary?: string;
  /** v1.2.0 Account-wide Rebirth Blueprint (party formations, loadouts, tool belts, salvage preset). */
  rebirthAccountBlueprint?: RebirthAccountBlueprint;
  /** v1.2.0 Rolling gold economy telemetry for effective Net Gold/hr. */
  goldTelemetry?: GoldEconomyTelemetry;
  /** v1.3.0 Rotating faction bounty completions by in-world day. */
  completedBountiesByDay?: Record<string, string[]>;
  /** v1.3.0 Traveling caravan merchant purchase counts by weekly window. */
  caravanPurchasesByWindow?: Record<string, Record<string, number>>;
  /** v1.3.0 Guaranteed Infinite Dungeon checkpoint floors (every 25/50 floors). */
  infiniteCheckpointsUnlocked?: number[];
  /** v1.4.0 Active optional Rebirth/Ascension mutators. */
  activeAscensionMutators?: AscensionMutatorId[];
  /** v1.4.0 Cosmetic titles unlocked by completing Rebirths under mutators. */
  unlockedAscensionTitles?: string[];
  stats?: AccountStats;
}

export type AscensionMutatorId = 'ironman' | 'scarcity' | 'frenzy';

export interface RebirthCharacterLoadoutSnapshot {
  activeDomain: 'combat' | 'lifeskill';
  combatSlotItemIds: Record<string, string | null>;
  lifeskillSlotItemIds: Record<string, string | null>;
  toolSlotItemIds: Record<string, string | null>;
  slottedAbilityIds: (ContentId | null)[];
  flexAbilityId?: ContentId | null;
}

export interface RebirthAccountBlueprint {
  savedAtTick: TickCount;
  label?: string;
  partyPresets: PartyPreset[];
  characterLoadouts: Record<string, RebirthCharacterLoadoutSnapshot>;
  salvageRuleFilter?: BulkActionFilter;
}

export interface GoldEconomyTelemetry {
  windowStartTick: TickCount;
  grossGoldEarned: number;
  vendorTaxPaid: number;
  repairWearGold: number;
  consumableBurnGold: number;
}

export interface WorldState {
  anchorRegionStates: Record<ContentId, RegionDynamicState>;
  frontierSeed: number;
  generatedFrontierRegions: Record<ContentId, RegionDef>;
  frontierExpansionCount?: number;
  frontierUnlocked?: boolean;
  storyFlags: Record<string, string | boolean | number>;
  inWorldDay: number;
  discoveredRegionIds?: ContentId[];
  activeBiomeTags?: string[];
  factionStandingsGlobal?: Record<ContentId, number>;
}

export interface DevCheatFlags {
  godMode?: boolean;
  oneShot?: boolean;
  noCooldowns?: boolean;
  infiniteResources?: boolean;
  instantActions?: boolean;
  zeroFailure?: boolean;
  forceTranscendent?: boolean;
  ignoreRequirements?: boolean;
  autoCraft?: boolean;
}

export interface SettingsState {
  theme: 'dark' | 'light';
  colorblindMode: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'monochrome';
  textSize: 'sm' | 'md' | 'lg' | 'xl';
  reducedMotion: boolean;
  highContrast: boolean;
  largeTapTargets: boolean;
  audioEnabled: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  hapticsEnabled: boolean;
  autosaveIntervalSec: number;
  autoEatThresholdPct: number;
  autoDiscardPoorLoot?: boolean;
  autoDiscardCommonLoot?: boolean;
  autoSellJunkWhenFull?: boolean;
  autoEquipBestGearEnabled?: boolean;
  autoCastEnabled?: boolean;
  simSpeedMultiplier?: number;
  autoCheckUpdates?: boolean;
  /** v1.1.3 QoL: auto-repair equipped gear/tools below this durability % (0 = off). */
  autoRepairThresholdPct?: number;
  /** v1.1.3 QoL: tighter list/card padding density mode. */
  compactDensity?: boolean;
  /** v1.1.3 QoL: optional Screen Wake Lock for mobile play. */
  wakeLockEnabled?: boolean;
  devCheats?: DevCheatFlags;
  notifications: Record<string, boolean>;
  onboardingCompleted: boolean;
  dismissedTipIds?: string[];
}

export interface SaveState {
  schemaVersion: number;
  /** Final v1.1.0 migration one-shot guard stamp (keeps numeric schemaVersion = 2 for atomicSave compatibility). */
  migrationSchemaVersion?: string;
  contentVersion: string;
  saveId: string;
  totalTicks: number;
  lastSavedAtEpochMs: number;
  rngState: RngStateTuple;
  activeCharacterId: string;
  characters: Record<string, CharacterState>;
  sharedBank: {
    maxSlots: number;
    tabs: string[];
    items: ItemInstance[];
  };
  overflowStash: ItemInstance[];
  account: AccountState;
  world: WorldState;
  settings: SettingsState;
  activeDialogue?: ActiveDialogueState | null;
}

export interface OfflineSummary {
  elapsedTicks: number;
  elapsedMs: number;
  wasCapped48h: boolean;
  xpBySkill: { skillId: ContentId; xp: number }[];
  levelUps: { skillId: ContentId; oldLevel: number; newLevel: number }[];
  itemsGained: { itemId: ContentId; tier: ItemTierId; quantity: number }[];
  craftsCompleted: number;
  combatKills: number;
  deaths: number;
  offlineDeathShifts: { severityTier: DeathSeverityTier | 'none'; goldLost: number }[];
  goldDelta: number;
  questsProgressed: ContentId[];
  spilledToBankCount: number;
  overflowStashAddedCount: number;
  pausedSlotLabels: string[];
  /** v1.1.3 Offline Debrief bottleneck telemetry. */
  bottlenecks?: OfflineBottleneck[];
}

export interface OfflineBottleneck {
  id: 'bank_cap' | 'missing_tool' | 'empty_food' | 'repair_wear';
  label: string;
  detail: string;
}

export type SimEvent =
  | {
      type: 'TICK_BATCH_APPLIED';
      ticks: number;
      totalTicks: number;
    }
  | {
      type: 'ACTIVE_CYCLE_COMPLETED';
      characterId: string;
      kind: ActiveTaskState['kind'];
      targetId?: ContentId;
      cycleNumber: number;
      rollSample: number;
      succeeded?: boolean;
      xpGained?: number;
      masteryXpGained?: number;
    }
  | {
      type: 'PASSIVE_CYCLE_COMPLETED';
      characterId: string;
      slotIndex: number;
      passiveId: ContentId;
      cycleNumber: number;
      succeeded?: boolean;
      xpGained?: number;
    }
  | {
      type: 'SKILL_LEVELED_UP';
      characterId: string;
      skillId: ContentId;
      oldLevel: number;
      newLevel: number;
    }
  | {
      type: 'MASTERY_LEVELED_UP';
      masteryId: ContentId;
      oldLevel: number;
      newLevel: number;
    }
  | {
      type: 'MILESTONE_UNLOCKED';
      milestoneId: ContentId;
      skillId: ContentId;
      level: number;
    }
  | {
      type: 'RECIPE_DISCOVERED';
      recipeId: ContentId;
      skillId: ContentId;
    }
  | {
      type: 'RESEARCH_UNLOCKED';
      researchId: ContentId;
      skillId: ContentId;
    }
  | {
      type: 'BACKLASH_TRIGGERED';
      characterId: string;
      skillId: ContentId;
      flavor: string;
      hpLoss: number;
      manaLoss: number;
    }
  | {
      type: 'QUEUE_ADVANCED';
      characterId: string;
      reason: 'count' | 'target_level' | 'target_item_qty' | 'resource_exhausted' | 'started';
      nextTargetId?: ContentId;
    }
  | {
      type: 'DAY_ADVANCED';
      inWorldDay: number;
    }
  | {
      type: 'STATION_BUILT';
      stationId: ContentId;
      tier: number;
    }
  | {
      type: 'TOOL_EQUIPPED';
      toolType: string;
      itemId: ContentId;
      tier: ItemTierId;
    }
  | {
      type: 'TOOL_WORN';
      toolType: string;
      remainingDurability: number;
      broken: boolean;
    }
  | {
      type: 'ITEM_CRAFTED';
      recipeId: ContentId;
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
      qs: number;
    }
  | {
      type: 'ITEM_SALVAGED';
      itemId: ContentId;
      tier: ItemTierId;
      returnedItems: { itemId: ContentId; quantity: number }[];
      xpGained: number;
    }
  | {
      type: 'TOOL_REPAIRED';
      toolType: string;
      itemId: ContentId;
      restoredDurability: number;
      succeeded: boolean;
    }
  | {
      type: 'ITEM_EQUIPPED';
      slot: string;
      itemId: ContentId;
      tier: ItemTierId;
    }
  | {
      type: 'ITEM_UNEQUIPPED';
      slot: string;
      itemId: ContentId;
    }
  | {
      type: 'ITEM_REPAIRED';
      slot: string;
      itemId: ContentId;
      restoredDurability: number;
      succeeded: boolean;
    }
  | {
      type: 'FOOD_CONSUMED';
      itemId: ContentId;
      healedHp: number;
      cooldownTicks: number;
    }
  | {
      type: 'BANK_TRANSFERRED';
      direction: 'deposit' | 'withdraw';
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
    }
  | {
      type: 'BANK_SLOTS_EXPANDED';
      newMaxSlots: number;
      goldSpent: number;
    }
  | {
      type: 'INVENTORY_SLOTS_EXPANDED';
      characterId: string;
      newMaxSlots: number;
      goldSpent: number;
    }
  | {
      type: 'ACTIVE_LOADOUT_CHANGED';
      characterId: string;
      activeDomain: 'combat' | 'lifeskill';
    }
  | {
      type: 'BANK_GOLD_MOVED';
      direction: 'deposit' | 'withdraw';
      amount: number;
    }
  | {
      type: 'SHOP_TRADED';
      mode: 'buy' | 'sell';
      shopId: ContentId;
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
      totalGold: number;
    }
  | {
      type: 'CHARACTER_CREATED';
      characterId: string;
      name: string;
      raceId: ContentId;
      classId: ContentId;
    }
  | {
      type: 'FIRST_RUN_COMPLETED';
      characterId: string;
      name: string;
      raceId: ContentId;
      classId: ContentId;
    }
  | {
      type: 'CHARACTER_SWITCHED';
      characterId: string;
    }
  | {
      type: 'CHARACTER_DELETED';
      characterId: string;
      nextActiveCharacterId: string;
    }
  | {
      type: 'COMBAT_STARTED';
      characterId: string;
      regionId: ContentId;
      enemyId: ContentId;
      dungeonId?: ContentId;
    }
  | {
      type: 'COMBAT_ENDED';
      characterId: string;
      reason: 'stop' | 'flee' | 'death' | 'dungeon_complete';
      enemyId?: ContentId;
    }
  | {
      type: 'ENEMY_KILLED';
      characterId: string;
      enemyId: ContentId;
      regionId: ContentId;
      xpAwarded: number;
      classXpAwarded: number;
      goldDropped: number;
    }
  | {
      type: 'PLAYER_DIED';
      characterId: string;
      regionId: ContentId;
      isOffline: boolean;
      safetyProfile: RegionDef['safetyProfile'];
      severityTier: DeathSeverityTier | 'none';
      levelsLost: { skillId: ContentId; lost: number }[];
      goldLost: number;
      itemsLostCount: number;
      brokenSlots: string[];
    }
  | {
      type: 'LOOT_DROPPED';
      characterId: string;
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
    }
  | {
      type: 'DUNGEON_ROOM_ENTERED';
      dungeonId: ContentId;
      roomId: ContentId;
      kind: DungeonRoomDef['kind'];
    }
  | {
      type: 'ABILITY_USED';
      characterId: string;
      actor: 'player' | 'enemy';
      abilityId: ContentId;
      damage?: number;
      healed?: number;
    }
  | {
      type: 'QUEST_ACCEPTED';
      characterId: string;
      questId: ContentId;
    }
  | {
      type: 'QUEST_PROGRESSED';
      characterId: string;
      questId: ContentId;
      objectiveId: string;
      count: number;
      requiredCount: number;
    }
  | {
      type: 'QUEST_COMPLETED';
      characterId: string;
      questId: ContentId;
      gold: number;
      factionRep: number;
    }
  | {
      type: 'DIALOGUE_CHOICE_SELECTED';
      npcId: ContentId;
      dialogueId: ContentId;
      nodeId: string;
    }
  | {
      type: 'CLASS_RESPECCED';
      characterId: string;
      fromClassId: ContentId;
      toClassId: ContentId;
      goldCost: number;
      runeConsumed?: boolean;
      unequippedSlots: string[];
    }
  | {
      type: 'CLASS_UNLOCKED';
      characterId: string;
      classId: ContentId;
      viaGold: boolean;
      goldSpent: number;
    }
  | {
      type: 'SUBCLASS_SELECTED';
      characterId: string;
      classId: ContentId;
      subclassId: ContentId;
    }
  | {
      type: 'INVENTORY_FULL_BLOCKED';
      action: string;
      reason: string;
    }
  | {
      type: 'BANK_DEPOSIT_BLOCKED';
      action: string;
      instanceId: string;
      itemId: ContentId;
      reason: string;
      code: 'legacy_clamped';
    }
  | {
      type: 'ITEM_SPILLED';
      destination: 'bank' | 'overflow';
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
    }
  | {
      type: 'ITEM_AUTO_ACTION';
      action: 'discarded' | 'auto_sold';
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
      goldGained?: number;
    }
  | {
      type: 'ITEM_DISCARDED';
      source: 'inventory' | 'bank' | 'overflow';
      itemId: ContentId;
      tier: ItemTierId;
      quantity: number;
    }
  | {
      type: 'BULK_SOLD';
      source: 'inventory' | 'bank' | 'overflow';
      shopId: ContentId;
      itemCount: number;
      stackCount: number;
      totalGold: number;
      sentToBank: boolean;
    }
  | {
      type: 'BULK_SALVAGED';
      source: 'inventory' | 'bank' | 'overflow';
      itemCount: number;
      stackCount: number;
      xpGained: number;
      returnedCount: number;
    }
  | {
      type: 'AUTO_EQUIPPED_GEAR';
      equippedCount: number;
      deferredToolCount: number;
      spilledCount: number;
      slotsChanged: string[];
    }
  | {
      type: 'TASK_PAUSED';
      characterId: string;
      source: 'active' | 'passive';
      slotIndex?: number;
      label: string;
      reason: 'inventory_full' | 'missing_inputs' | 'missing_tool' | 'PAUSED_IN_PARTY';
    }
  | {
      type: 'PASSIVE_SLOT_UNLOCKED';
      characterId: string;
      slotIndex: number;
      viaGold: boolean;
      goldSpent: number;
    }
  | {
      type: 'PASSIVE_ACTIVITY_UNLOCKED';
      characterId: string;
      passiveId: ContentId;
      viaGold: boolean;
      goldSpent: number;
    }
  | {
      type: 'PRESTIGE_COMPLETED';
      characterId: string;
      prestigeCount: number;
      legacyPointsEarned: number;
      totalLegacyPoints: number;
    }
  | {
      type: 'LEGACY_UPGRADE_PURCHASED';
      upgradeId: ContentId;
      newRank: number;
      cost: number;
    }
  | {
      type: 'ACCOUNT_LEVELED_UP';
      newLevel: number;
    }
  | {
      type: 'WORLD_TIER_CHANGED';
      worldTier: number;
    }
  | {
      type: 'INFINITE_FLOOR_CLEARED';
      characterId: string;
      floorCleared: number;
      deepestFloor: number;
      resonanceEarned: number;
      relicShardsEarned: number;
    }
  | {
      type: 'PARTY_COMBAT_STARTED';
      leaderId: string;
      memberIds: string[];
      infiniteMode: boolean;
    }
  | {
      type: 'PARTY_COMBAT_ENDED';
      leaderId: string;
      memberIds: string[];
      reason: 'fled' | 'wiped' | 'cleared';
    }
  | {
      type: 'DUEL_COMPLETED';
      challengerId: string;
      opponentId: string;
      winnerId: string | null;
      ticksElapsed: number;
    }
  | {
      type: 'WORLD_EVENTS_SYNCED';
      activeEventIds: ContentId[];
    }
  | {
      type: 'ENDGAME_VENDOR_PURCHASED';
      offerId: ContentId;
      currencyId: CurrencyId;
      cost: number;
    }
  | {
      type: 'FACTION_VENDOR_PURCHASED';
      factionId: ContentId;
      itemId: ContentId;
      tokensSpent: number;
    }
  | {
      type: 'REGION_TRAVELED';
      characterId: string;
      fromRegionId: ContentId;
      toRegionId: ContentId;
    }
  | {
      type: 'REGION_STATE_CHANGED';
      regionId: ContentId;
      state: RegionDynamicState;
    }
  | {
      type: 'LORE_DISCOVERED';
      loreId: ContentId;
    }
  | {
      type: 'FRONTIER_REGION_GENERATED';
      regionId: ContentId;
      name: string;
      originAnchorId: ContentId;
      sector: FrontierSectorId;
      ringDepth: number;
    }
  | {
      type: 'FRONTIER_UNLOCKED';
      reason: string;
    }
  | {
      type: 'REPAIR_ALL_COMPLETED';
      scope: 'all' | 'tools';
      repairedCount: number;
      totalCost: number;
      paidFromCarried: number;
      paidFromBank: number;
    }
  | {
      type: 'LOADOUT_EQUIPPED';
      loadout: LoadoutKind;
      equippedCount: number;
      slotsChanged: string[];
      combatUpdated?: number;
      lifeskillGearUpdated?: number;
      toolsUpdated?: number;
      deferredCount?: number;
      spilledCount?: number;
      summary?: string;
    }
  | {
      type: 'AFFIXES_REROLLED';
      instanceId: string;
      costGold: number;
      rerollCount: number;
    }
  | {
      type: 'REBIRTH_COMPLETED';
      characterId: string;
      rebirthTier: 1 | 2 | 3;
      prestigeCount: number;
      legacyPointsEarned: number;
      totalLegacyPoints: number;
      goldCarriedOver: number;
    }
  | {
      type: 'PARTY_UPDATED';
      partyId: string | null;
      mode?: PartyMode;
      memberIds: string[];
      active: boolean;
    }
  | {
      type: 'CONSUMABLE_BUFF_APPLIED';
      characterId: string;
      itemId: ContentId;
      category: ConsumableCategory;
      durationTicks: TickCount;
    }
  | {
      type: 'ACHIEVEMENT_UNLOCKED';
      achievementId: ContentId;
    }
  | {
      type: 'TALENT_UPDATED';
      characterId: string;
      action:
        | 'allocate'
        | 'deallocate'
        | 'reset'
        | 'save_blueprint'
        | 'clear_blueprint'
        | 'apply_blueprint'
        | 'auto_save'
        | 'rebirth_auto_apply'
        | 'subclass_reconcile';
      loadout: TalentLoadoutKey;
      summary: string;
    }
  | {
      type: 'DEV_CHEAT_APPLIED';
      action: string;
      summary: string;
    }
  | {
      type: 'INTENT_APPLIED';
      intentType: GameIntent['type'];
    };

export type GameIntent =
  | {
      type: 'START_ACTIVE_TASK';
      kind: ActiveTaskState['kind'];
      targetId?: ContentId;
      label?: string;
      durationTicks?: number;
    }
  | {
      type: 'START_CRAFTING_RECIPE';
      recipeId: ContentId;
      targetTier?: ItemTierId;
    }
  | {
      type: 'STOP_ACTIVE_TASK';
    }
  | {
      type: 'ASSIGN_PASSIVE_SLOT';
      slotIndex: number;
      passiveId: ContentId | null;
      durationTicks?: number;
    }
  | {
      type: 'UNLOCK_PASSIVE_SLOT';
      slotIndex?: number;
      useGold?: boolean;
    }
  | {
      type: 'UNLOCK_PASSIVE_ACTIVITY';
      passiveId: ContentId;
      useGold?: boolean;
    }
  | {
      type: 'ENQUEUE_ACTION';
      kind?: 'skill' | 'craft';
      targetId: ContentId;
      stopCondition: QueueStopCondition;
    }
  | {
      type: 'REMOVE_QUEUE_ENTRY';
      queueId: string;
    }
  | {
      type: 'CLEAR_ACTION_QUEUE';
    }
  | {
      type: 'UNLOCK_AUTOMATION';
      automationId: ContentId;
      goldCost?: number;
    }
  | {
      type: 'BUILD_OR_UPGRADE_STATION';
      stationId: ContentId;
    }
  | {
      type: 'EQUIP_TOOL';
      instanceId: string;
    }
  | {
      type: 'REPAIR_TOOL';
      toolType: string;
      mode?: 'workshop' | 'field_kit';
    }
  | {
      type: 'SALVAGE_ITEM';
      instanceId: string;
      quantity?: number;
    }
  | {
      type: 'EQUIP_ITEM';
      instanceId: string;
      targetDomain?: 'combat' | 'lifeskill';
      targetSlotOverride?: EquipSlotId;
    }
  | {
      type: 'UNEQUIP_SLOT';
      slot: string;
      isToolSlot?: boolean;
      targetDomain?: 'combat' | 'lifeskill';
    }
  | {
      type: 'REPAIR_EQUIPPED_ITEM';
      slot: EquipSlotId;
      mode?: 'workshop' | 'field_kit';
    }
  | {
      type: 'SALVAGE_EQUIPPED_ITEM';
      slot: EquipSlotId;
    }
  | {
      type: 'MERGE_INVENTORY_STACKS';
    }
  | {
      type: 'SPLIT_ITEM_STACK';
      instanceId: string;
      splitQty: number;
      target?: 'inventory' | 'bank';
    }
  | {
      type: 'SORT_INVENTORY';
      mode: ItemSortMode;
    }
  | {
      type: 'CONSUME_ITEM';
      instanceId: string;
    }
  | {
      type: 'DEPOSIT_TO_BANK';
      instanceId: string;
      quantity?: number;
    }
  | {
      type: 'DEPOSIT_ALL_MATERIALS';
    }
  | {
      type: 'WITHDRAW_FROM_BANK';
      instanceId: string;
      quantity?: number;
    }
  | {
      type: 'SORT_BANK';
      mode: ItemSortMode;
    }
  | {
      type: 'EXPAND_BANK_SLOTS';
      packSize?: number;
    }
  | {
      type: 'EXPAND_CARRIED_INVENTORY';
      packSize?: number;
    }
  | {
      type: 'SET_ACTIVE_LOADOUT';
      domain: 'combat' | 'lifeskill';
    }
  | {
      type: 'DEPOSIT_GOLD';
      amount: number;
    }
  | {
      type: 'WITHDRAW_GOLD';
      amount: number;
    }
  | {
      type: 'SHOP_BUY';
      shopId: ContentId;
      itemId: ContentId;
      tier?: ItemTierId;
      quantity: number;
    }
  | {
      type: 'SHOP_SELL';
      shopId: ContentId;
      instanceId: string;
      quantity: number;
      fromBank?: boolean;
      source?: 'inventory' | 'bank' | 'overflow';
      sendProceedsToBank?: boolean;
    }
  | {
      type: 'COMPLETE_FIRST_RUN_CREATION';
      name: string;
      raceId: ContentId;
      classId: ContentId;
      racialChoice?: RacialChoiceState;
    }
  | {
      type: 'CREATE_CHARACTER';
      name: string;
      raceId: ContentId;
      classId: ContentId;
      grantStarterKit?: boolean;
      racialChoice?: RacialChoiceState;
    }
  | {
      type: 'SWITCH_CHARACTER';
      characterId: string;
    }
  | {
      type: 'DELETE_CHARACTER';
      characterId: string;
    }
  | {
      type: 'START_COMBAT';
      regionId: ContentId;
      enemyId: ContentId;
    }
  | {
      type: 'START_DUNGEON';
      dungeonId: ContentId;
    }
  | {
      type: 'CHOOSE_DUNGEON_ROOM';
      roomId: ContentId;
    }
  | {
      type: 'TRIGGER_ABILITY';
      abilityId: ContentId;
    }
  | {
      type: 'SET_SLOTTED_ABILITY';
      slotIndex: number;
      abilityId: ContentId | null;
    }
  | {
      type: 'TOGGLE_AUTO_ATTACK';
      enabled: boolean;
    }
  | {
      type: 'FLEE_COMBAT';
    }
  | {
      type: 'START_DIALOGUE';
      npcId: ContentId;
    }
  | {
      type: 'SELECT_DIALOGUE_CHOICE';
      choiceIndex: number;
    }
  | {
      type: 'CLOSE_DIALOGUE';
    }
  | {
      type: 'ACCEPT_QUEST';
      questId: ContentId;
    }
  | {
      type: 'COMPLETE_QUEST';
      questId: ContentId;
    }
  | {
      type: 'TRACK_QUEST';
      questId: ContentId | null;
    }
  | {
      type: 'RESPEC_CLASS';
      classId: ContentId;
      subclassId?: ContentId;
    }
  | {
      type: 'CHANGE_SUBCLASS_WITH_RUNE';
      subclassId: ContentId;
    }
  | {
      type: 'UNLOCK_CLASS';
      classId: ContentId;
      useGold?: boolean;
    }
  | {
      type: 'SELECT_SUBCLASS';
      subclassId: ContentId;
    }
  | {
      type: 'MERGE_BANK_STACKS';
    }
  | {
      type: 'TOGGLE_ITEM_LOCK';
      instanceId: string;
      source: 'inventory' | 'bank';
    }
  | {
      type: 'DISCARD_ITEM';
      instanceId: string;
      source: 'inventory' | 'bank' | 'overflow';
      quantity?: number;
    }
  | {
      type: 'CLAIM_OVERFLOW_ITEM';
      instanceId: string;
      destination: 'inventory' | 'bank';
      quantity?: number;
    }
  | {
      type: 'CLAIM_ALL_OVERFLOW';
    }
  | {
      type: 'DISMISS_OVERFLOW_MODAL';
    }
  | {
      type: 'SHOP_SELL_BULK';
      shopId: ContentId;
      source: 'inventory' | 'bank' | 'overflow';
      filter: BulkActionFilter;
      sendProceedsToBank?: boolean;
    }
  | {
      type: 'BULK_SALVAGE';
      source: 'inventory' | 'bank' | 'overflow';
      filter: BulkActionFilter;
    }
  | {
      type: 'SET_COMBAT_AUTO_CAST_MODE';
      mode: CombatAutoCastMode;
    }
  | {
      type: 'AUTO_EQUIP_BEST_GEAR';
    }
  | {
      type: 'UNLOCK_AUTO_EQUIP_AUTOMATION';
    }
  | {
      type: 'UPDATE_SETTINGS';
      patch: Partial<SettingsState>;
    }
  | {
      type: 'PERFORM_PRESTIGE';
      characterId?: string;
    }
  | {
      type: 'BUY_LEGACY_UPGRADE';
      upgradeId: ContentId;
    }
  | {
      type: 'SET_WORLD_TIER';
      worldTier: number;
    }
  | {
      type: 'START_INFINITE_DUNGEON';
      startFloor?: number;
      partyMemberIds?: string[];
    }
  | {
      type: 'START_PARTY_COMBAT';
      enemyId?: ContentId;
      regionId?: ContentId;
      memberIds: string[];
      infiniteStartFloor?: number;
    }
  | {
      type: 'RUN_CHARACTER_DUEL';
      challengerId: string;
      opponentId: string;
      rules?: Partial<DuelRuleSet>;
    }
  | {
      type: 'SYNC_CALENDAR_EVENTS';
      deviceMonth?: number;
      deviceDay?: number;
    }
  | {
      type: 'BUY_ENDGAME_VENDOR_ITEM';
      offerId: ContentId;
    }
  | {
      type: 'BUY_FACTION_VENDOR_ITEM';
      factionId: ContentId;
      itemId: ContentId;
    }
  | {
      type: 'TRAVEL_TO_REGION';
      regionId: ContentId;
    }
  | {
      type: 'SET_REGION_STATE';
      regionId: ContentId;
      state: RegionDynamicState;
    }
  | {
      type: 'DISCOVER_LORE';
      loreId: ContentId;
    }
  | {
      type: 'ADVANCE_QUEST_OBJECTIVE';
      questId: ContentId;
      objectiveId: string;
      amount?: number;
    }
  | {
      type: 'EXPAND_FRONTIER';
      sector?: FrontierSectorId;
      fromRegionId?: ContentId;
    }
  | {
      type: 'CODEX_MARK_READ';
      entryId: ContentId;
    }
  | {
      type: 'CODEX_TOGGLE_PIN';
      entryId: ContentId;
    }
  | {
      type: 'CODEX_DISCOVER_ENTRY';
      entryId: ContentId;
    }
  | {
      type: 'DEV_SPAWN_ITEM';
      itemId: ContentId;
      quantity: number;
      tier?: ItemTierId;
      durability?: number;
    }
  | {
      type: 'DEV_SET_SKILL_LEVEL';
      skillId: ContentId;
      level: number;
    }
  | {
      type: 'DEV_SET_SKILL_XP';
      skillId: ContentId;
      xp: number;
    }
  | {
      type: 'DEV_SET_ALL_SKILLS_LEVEL';
      level: number;
    }
  | {
      type: 'DEV_SET_CLASS_LEVEL';
      classId?: ContentId;
      level: number;
    }
  | {
      type: 'DEV_SET_CHARACTER_FIELD';
      name?: string;
      raceId?: ContentId;
      classId?: ContentId;
      subclassId?: ContentId | null;
    }
  | {
      type: 'DEV_GRANT_CURRENCY';
      currency:
        | 'carried_gold'
        | 'bank_gold'
        | 'resonance'
        | 'relic_shards'
        | 'legacy_points'
        | 'faction_tokens';
      amount: number;
      factionId?: ContentId;
      mode?: 'add' | 'set';
    }
  | {
      type: 'DEV_SET_ACCOUNT_LEVEL';
      level: number;
      xp?: number;
    }
  | {
      type: 'DEV_SPAWN_EQUIPMENT_SET';
      setId: ContentId;
      tier?: ItemTierId;
      autoEquip?: boolean;
    }
  | {
      type: 'DEV_REPAIR_ALL';
    }
  | {
      type: 'DEV_CLEAR_CONTAINER';
      target: 'inventory' | 'bank' | 'overflow';
    }
  | {
      type: 'DEV_EXPAND_BANK';
      addSlots: number;
    }
  | {
      type: 'DEV_UNLOCK_ALL';
      scope:
        | 'recipes'
        | 'passives'
        | 'classes'
        | 'regions'
        | 'lore'
        | 'world_tiers'
        | 'achievements'
        | 'everything';
    }
  | {
      type: 'DEV_QUEST_ACTION';
      questId: ContentId;
      action: 'start' | 'complete' | 'reset';
    }
  | {
      type: 'DEV_COMBAT_ACTION';
      action: 'full_heal' | 'force_kill' | 'reset_deaths';
    }
  | {
      type: 'DEV_TRIGGER_WORLD_EVENT';
      eventId: ContentId;
      active?: boolean;
    }
  | {
      type: 'DEV_EXPAND_FRONTIER_BATCH';
      count: number;
      sector?: FrontierSectorId;
    }
  | {
      type: 'DEV_SET_CHEAT_FLAGS';
      patch: Partial<DevCheatFlags>;
    }
  | {
      type: 'SET_SIM_SPEED';
      multiplier: number;
    }
  | {
      type: 'REPAIR_ALL_GEAR';
    }
  | {
      type: 'REPAIR_ALL_TOOLS';
    }
  | {
      type: 'AUTO_EQUIP_LOADOUT';
      loadout: LoadoutKind;
      activate?: boolean;
    }
  | {
      type: 'REROLL_ITEM_AFFIXES';
      instanceId: string;
      source: 'inventory' | 'equipment';
      slot?: EquipSlotId;
    }
  | {
      type: 'STORE_HEIRLOOM';
      instanceId: string;
    }
  | {
      type: 'RETRIEVE_HEIRLOOM';
      instanceId: string;
    }
  | {
      type: 'PERFORM_REBIRTH';
      tier: 1 | 2 | 3;
      characterId?: string;
    }
  | {
      type: 'FORM_PARTY';
      mode: PartyMode;
      memberIds: string[];
      roles?: Record<string, PartyRole>;
      targetRegionId?: ContentId;
      targetDungeonId?: ContentId;
      difficulty?: DungeonDifficultyId;
      lootPolicy?: PartyLootPolicy;
      requireReadyCheck?: boolean;
      autoFollowLeader?: boolean;
    }
  | {
      type: 'SET_PARTY_MEMBER_ROLE';
      characterId: string;
      role: PartyRole;
    }
  | {
      type: 'SET_PARTY_LEADER';
      leaderId: string;
    }
  | {
      type: 'SET_PARTY_MODE';
      mode: PartyMode;
      manualOverride?: boolean;
    }
  | {
      type: 'SET_PARTY_MEMBER_STANDBY';
      characterId: string;
      standby: boolean;
    }
  | {
      type: 'UPDATE_PARTY_SETTINGS';
      patch: {
        lootPolicy?: PartyLootPolicy;
        requireReadyCheck?: boolean;
        autoFollowLeader?: boolean;
        leaderFollowAuto?: boolean;
      };
    }
  | {
      type: 'SAVE_PARTY_PRESET';
      name: string;
      presetId?: string;
    }
  | {
      type: 'APPLY_PARTY_PRESET';
      presetId: string;
    }
  | {
      type: 'DELETE_PARTY_PRESET';
      presetId: string;
    }
  | {
      type: 'LEAVE_PARTY';
      characterId?: string;
    }
  | {
      type: 'DISBAND_PARTY';
    }
  | {
      type: 'START_DUNGEON_V100';
      dungeonId: ContentId;
      difficulty?: DungeonDifficultyId;
      partyMemberIds?: string[];
    }
  | {
      type: 'UPDATE_ACCOUNT_PROFILE';
      patch: Partial<AccountProfileState>;
    }
  | {
      type: 'RESET_DAILY_QUESTS';
      inWorldDay?: number;
      deviceEpochMs?: number;
    }
  | {
      type: 'ALLOCATE_TALENT_POINT';
      nodeId: ContentId;
      ranks?: number;
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'DEALLOCATE_TALENT_POINT';
      nodeId: ContentId;
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'RESET_TALENTS';
      loadout?: TalentLoadoutKey;
      pool?: 'all' | TalentPoolKind;
    }
  | {
      type: 'SAVE_TALENT_BLUEPRINT';
      loadout?: TalentLoadoutKey;
      confirmOverwrite?: boolean;
      label?: string;
    }
  | {
      type: 'CLEAR_TALENT_BLUEPRINT';
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'APPLY_TALENT_BLUEPRINT';
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'AUTO_SAVE_TALENTS_ON_CLOSE';
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'DEV_APPLY_TALENT_PRESET';
      preset: DevTalentPresetId;
      loadout?: TalentLoadoutKey;
    }
  | {
      type: 'REDEPLOY_PARTY_MEMBER';
      characterId: string;
    }
  | {
      type: 'SALVAGE_ALL_LEGACY_GEAR';
    }
  | {
      type: 'COMPACT_ALL_STACKS';
      source?: 'inventory' | 'bank' | 'both';
    }
  | {
      type: 'REFILL_FOOD_FROM_BANK';
    }
  | {
      type: 'UNDO_LAST_SINGLE_DISPOSITION';
      item: ItemInstance;
      goldDelta: number;
    }
  | {
      type: 'ENQUEUE_RECIPE_CHAIN';
      recipeId: ContentId;
      quantity?: number;
    }
  | {
      type: 'SET_FLEX_ABILITY';
      characterId?: string;
      abilityId: ContentId | null;
    }
  | {
      type: 'SAVE_REBIRTH_ACCOUNT_BLUEPRINT';
      label?: string;
      salvageRuleFilter?: BulkActionFilter;
    }
  | {
      type: 'APPLY_REBIRTH_ACCOUNT_BLUEPRINT';
    }
  | {
      type: 'CLEAR_REBIRTH_ACCOUNT_BLUEPRINT';
    }
  | {
      type: 'SAVE_PARTY_PRESET_EXTENDED';
      name: string;
      presetId?: string;
      templateTag?: PartyTemplateTag;
      description?: string;
    }
  | {
      type: 'SET_HERO_AI_THRESHOLD';
      characterId: string;
      patch: Partial<HeroAiThresholdConfig>;
    }
  | {
      type: 'TURN_IN_FACTION_BOUNTY';
      bountyId: string;
    }
  | {
      type: 'BUY_CARAVAN_ITEM';
      offerId: string;
    }
  | {
      type: 'TOGGLE_ASCENSION_MUTATOR';
      mutatorId: AscensionMutatorId;
    }
  | {
      type: 'UNLOCK_SKILL_MUTATION';
      skillId: ContentId;
      nodeId: string;
    }
  | {
      type: 'RESPEC_SKILL_MUTATIONS';
      skillId?: ContentId;
    };
