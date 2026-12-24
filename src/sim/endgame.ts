import {
  ENDGAME_VENDOR_OFFERS,
  LEGACY_UPGRADES,
  WORLD_TIERS,
  type EndgameVendorOfferDef,
  type LegacyUpgradeDef,
  type WorldTierDef,
} from '../content/endgame';
import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  AscensionMutatorId,
  BulkActionFilter,
  CharacterState,
  ContentId,
  CurrencyId,
  RebirthAccountBlueprint,
  RebirthCharacterLoadoutSnapshot,
  RecipeDef,
  SaveState,
  SimEvent,
} from '../types/schema';
import {
  computeAscensionMutatorLpMultiplier,
  getMutatorTitlesForSet,
  normalizeActiveMutators,
} from './ascensionMutators';
import { routeItemWithSpillover } from './inventoryRules';
import {
  PASSIVE_SLOT_UNLOCK_RULES,
  getCharacterTotalSkillLevel,
  syncEarnedPassiveUnlocksInPlace,
  syncLegacyPassiveSlotsInPlace,
} from './passives';
import {
  MAX_SLOTTED_ABILITIES,
  getDefaultResourcesForClass,
  getDefaultSlottedAbilitiesForClass,
} from './raceClass';
import { recordPrestigeStatInPlace } from './stats';
import {
  CANONICAL_SKILL_CATEGORIES,
  REBIRTH_TIER_RULES,
  computeHeirloomSlotCapacity,
  computeRebirthBaseLp,
  computeRebirthGoldCarryover,
  computeRebirthTotalLp,
  computeSkillBandLpForLevel,
  type RebirthTierNumber,
} from './v100Formulas';
import { disbandPartyOnDraft } from './party';
import { evaluateAccountRarityGate, evaluateConsumableWtGate } from './worldTierRules';
import { handleTalentsOnRebirthInPlace } from './talents';
import type { SkillCategory } from '../types/schema';

// ---------------------------------------------------------------------------
// 1. Account Level & Account XP
// ---------------------------------------------------------------------------

export function xpForAccountLevel(level: number): number {
  const safeLv = Math.max(1, Math.floor(level));
  return Math.round(150 * Math.pow(safeLv, 1.45));
}

export interface AccountLevelBonuses {
  xpPct: number;
  yieldPct: number;
  qsBonus: number;
  currencyPct: number;
}

export function getAccountLevelBonuses(accountLevel: number): AccountLevelBonuses {
  const aboveOne = Math.max(0, Math.floor(accountLevel) - 1);
  return {
    xpPct: aboveOne * 1.5,
    yieldPct: aboveOne * 0.5,
    qsBonus: aboveOne * 0.01,
    currencyPct: aboveOne * 2,
  };
}

export function grantAccountXpOnDraft(
  state: SaveState,
  amount: number,
  events?: SimEvent[]
): { leveledUp: boolean; newLevel: number } {
  if (amount <= 0) {
    return { leveledUp: false, newLevel: state.account.accountLevel };
  }
  const account = state.account;
  account.accountXp = (account.accountXp ?? 0) + Math.floor(amount);
  let leveledUp = false;
  while (account.accountXp >= xpForAccountLevel(account.accountLevel)) {
    account.accountXp -= xpForAccountLevel(account.accountLevel);
    account.accountLevel += 1;
    leveledUp = true;
    if (events) {
      events.push({
        type: 'ACCOUNT_LEVELED_UP',
        newLevel: account.accountLevel,
      });
    }
  }
  if (leveledUp) {
    syncUnlockedWorldTiersInPlace(state);
  }
  return { leveledUp, newLevel: account.accountLevel };
}

// ---------------------------------------------------------------------------
// 2. Legacy Upgrades
// ---------------------------------------------------------------------------

export interface LegacyUpgradeBonuses {
  xpPct: number;
  yieldPct: number;
  qsBonus: number;
  extraPassiveSlots: number;
  offlineSpeedPct: number;
  starterKitRank: number;
  currencyPct: number;
}

export function getLegacyUpgradeDef(id: ContentId): LegacyUpgradeDef | undefined {
  return LEGACY_UPGRADES.find((u) => u.id === id);
}

export function getLegacyUpgradeCost(def: LegacyUpgradeDef, currentRank: number): number {
  return def.baseCost + Math.max(0, currentRank) * def.costStep;
}

export function getLegacyUpgradeBonuses(account: AccountState): LegacyUpgradeBonuses {
  const ranks = account.legacyUpgrades;
  if (!ranks) {
    return {
      xpPct: 0,
      yieldPct: 0,
      qsBonus: 0,
      extraPassiveSlots: 0,
      offlineSpeedPct: 0,
      starterKitRank: 0,
      currencyPct: 0,
    };
  }
  let xpPct = 0;
  let yieldPct = 0;
  let qsBonus = 0;
  let extraPassiveSlots = 0;
  let offlineSpeedPct = 0;
  let starterKitRank = 0;
  let currencyPct = 0;
  for (let i = 0; i < LEGACY_UPGRADES.length; i++) {
    const def = LEGACY_UPGRADES[i];
    const rank = ranks[def.id] ?? 0;
    if (rank <= 0) continue;
    const eff = def.effectPerRank;
    if (eff.xpPct) xpPct += eff.xpPct * rank;
    if (eff.yieldPct) yieldPct += eff.yieldPct * rank;
    if (eff.qsBonus) qsBonus += eff.qsBonus * rank;
    if (eff.extraPassiveSlots) extraPassiveSlots += eff.extraPassiveSlots * rank;
    if (eff.offlineSpeedPct) offlineSpeedPct += eff.offlineSpeedPct * rank;
    if (eff.starterKitRank) starterKitRank += eff.starterKitRank * rank;
    if (eff.currencyPct) currencyPct += eff.currencyPct * rank;
  }
  return {
    xpPct,
    yieldPct,
    qsBonus,
    extraPassiveSlots,
    offlineSpeedPct,
    starterKitRank,
    currencyPct,
  };
}

export function buyLegacyUpgradeOnDraft(params: {
  state: SaveState;
  upgradeId: ContentId;
  events: SimEvent[];
}): boolean {
  const { state, upgradeId, events } = params;
  const def = getLegacyUpgradeDef(upgradeId);
  if (!def) return false;
  const account = state.account;
  if (!account.legacyUpgrades) account.legacyUpgrades = {};
  const currentRank = account.legacyUpgrades[upgradeId] ?? 0;
  if (currentRank >= def.maxRank) return false;
  const cost = getLegacyUpgradeCost(def, currentRank);
  if (account.legacyPoints < cost) return false;

  account.legacyPoints -= cost;
  const newRank = currentRank + 1;
  account.legacyUpgrades[upgradeId] = newRank;

  if (def.effectPerRank.extraPassiveSlots) {
    for (const ch of Object.values(state.characters)) {
      if (ch) syncLegacyPassiveSlotsInPlace(ch, account);
    }
  }

  events.push({
    type: 'LEGACY_UPGRADE_PURCHASED',
    upgradeId,
    newRank,
    cost,
  });
  return true;
}

// ---------------------------------------------------------------------------
// 3. Account-Wide Prestige / Rebirth & Steep Lv 100-500 Legacy Points
// ---------------------------------------------------------------------------

export const PRESTIGE_MIN_ALL_SKILLS_LEVEL = 100;

export const PRESTIGE_THRESHOLDS = {
  minAllSkillsLevel: PRESTIGE_MIN_ALL_SKILLS_LEVEL,
  minTotalSkillLevel: 15000,
  minAccountLevel: 5,
  requiredQuestId: 'quest_sunken_smeltery' as ContentId,
} as const;

export interface PrestigeEligibility {
  eligible: boolean;
  totalSkillLevel: number;
  averageSkillLevel: number;
  lowestSkillLevel: number;
  skillsAtMinCount: number;
  totalSkillsRequired: number;
  accountLevel: number;
  smelteryCleared: boolean;
  /** Actual LP earned if prestiging right now (0 whenever eligible === false). */
  projectedLegacyPoints: number;
  /** Preview-only LP estimate at the Lv 100+ Awakening Gate (or current eligible band). */
  nextRewardPreviewLp: number;
  bandLabel: string;
  reason?: string;
}

export function getCharacterSkillProgressSummary(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): {
  totalSkillsRequired: number;
  skillsAtMinCount: number;
  lowestSkillLevel: number;
  averageSkillLevel: number;
  rawTotalSkillLevel: number;
} {
  const allSkills = registry.skills.all();
  const totalSkillsRequired = allSkills.length;
  let skillsAtMinCount = 0;
  let lowestSkillLevel = 500;
  let sum = 0;
  for (let i = 0; i < allSkills.length; i++) {
    const lv = character.skills[allSkills[i].id]?.level ?? 1;
    sum += lv;
    if (lv >= PRESTIGE_MIN_ALL_SKILLS_LEVEL) skillsAtMinCount++;
    if (lv < lowestSkillLevel) lowestSkillLevel = lv;
  }
  if (totalSkillsRequired === 0) lowestSkillLevel = 1;
  return {
    totalSkillsRequired,
    skillsAtMinCount,
    lowestSkillLevel,
    averageSkillLevel: totalSkillsRequired > 0 ? sum / totalSkillsRequired : 1,
    rawTotalSkillLevel: sum,
  };
}

function interpolateSteepBandLp(avgLevel: number): number {
  // Anchors: Lv 100 -> 25 LP, Lv 200 -> 120 LP, Lv 300 -> 350 LP, Lv 400 -> 800 LP, Lv 500 -> 1800 LP
  if (avgLevel < 100) {
    return 0;
  }
  if (avgLevel <= 200) {
    return Math.round(25 + ((avgLevel - 100) / 100) * (120 - 25));
  }
  if (avgLevel <= 300) {
    return Math.round(120 + ((avgLevel - 200) / 100) * (350 - 120));
  }
  if (avgLevel <= 400) {
    return Math.round(350 + ((avgLevel - 300) / 100) * (800 - 350));
  }
  const clamped = Math.min(500, avgLevel);
  return Math.round(800 + ((clamped - 400) / 100) * (1800 - 800));
}

function getPrestigeBandLabel(avgLevel: number): string {
  if (avgLevel >= 450) return 'Apex Sovereign (Lv 450–500)';
  if (avgLevel >= 350) return 'Transcendent (Lv 350–449)';
  if (avgLevel >= 250) return 'Mythic Ascendant (Lv 250–349)';
  if (avgLevel >= 150) return 'Grandmaster (Lv 150–249)';
  if (avgLevel >= 100) return 'Awakened Baseline (Lv 100–149)';
  return 'Below Awakening (< Lv 100)';
}

function computeAccountPrestigeBonusLp(account: AccountState): number {
  const fromAccount = Math.floor(Math.max(1, account.accountLevel) * 1.2);
  const fromWorldTier = Math.max(0, (account.highestWorldTierUnlocked ?? 1) - 1) * 6;
  const fromInfinite = Math.floor(Math.max(0, account.deepestInfiniteDungeonFloor ?? 0) * 1.2);
  const fromAchievements = (account.unlockedAchievementIds?.length ?? 0) * 2;
  return fromAccount + fromWorldTier + fromInfinite + fromAchievements;
}

export function calculateMinimumGatePrestigePreviewLp(account: AccountState): number {
  return Math.max(25, interpolateSteepBandLp(PRESTIGE_MIN_ALL_SKILLS_LEVEL) + computeAccountPrestigeBonusLp(account));
}

export function calculatePrestigeLegacyPoints(
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry = contentRegistry
): number {
  const summary = getCharacterSkillProgressSummary(character, registry);
  const meetsGate =
    summary.totalSkillsRequired > 0 &&
    summary.skillsAtMinCount >= summary.totalSkillsRequired &&
    summary.lowestSkillLevel >= PRESTIGE_MIN_ALL_SKILLS_LEVEL;
  if (!meetsGate) {
    return 0;
  }
  const baseBandLp = interpolateSteepBandLp(summary.averageSkillLevel);
  return Math.max(25, baseBandLp + computeAccountPrestigeBonusLp(account));
}

export function getPrestigeEligibility(
  character: CharacterState,
  account: AccountState,
  registry: ContentRegistry = contentRegistry
): PrestigeEligibility {
  const totalSkillLevel = getCharacterTotalSkillLevel(character);
  const summary = getCharacterSkillProgressSummary(character, registry);
  const accountLevel = account.accountLevel ?? 1;
  const smelteryCleared = character.completedQuestIds.includes(PRESTIGE_THRESHOLDS.requiredQuestId);
  const bandLabel = getPrestigeBandLabel(summary.averageSkillLevel);

  const meetsAllSkills =
    summary.totalSkillsRequired > 0 &&
    summary.skillsAtMinCount >= summary.totalSkillsRequired &&
    summary.lowestSkillLevel >= PRESTIGE_MIN_ALL_SKILLS_LEVEL;

  const eligible = meetsAllSkills && !character.partyPaused;
  const projectedLegacyPoints = eligible
    ? calculatePrestigeLegacyPoints(character, account, registry)
    : 0;
  const nextRewardPreviewLp = eligible
    ? projectedLegacyPoints
    : calculateMinimumGatePrestigePreviewLp(account);

  if (character.partyPaused) {
    return {
      eligible: false,
      totalSkillLevel,
      averageSkillLevel: Number(summary.averageSkillLevel.toFixed(1)),
      lowestSkillLevel: summary.lowestSkillLevel,
      skillsAtMinCount: summary.skillsAtMinCount,
      totalSkillsRequired: summary.totalSkillsRequired,
      accountLevel,
      smelteryCleared,
      projectedLegacyPoints: 0,
      nextRewardPreviewLp,
      bandLabel,
      reason: 'Cannot prestige while deployed in an active party.',
    };
  }

  return {
    eligible: meetsAllSkills,
    totalSkillLevel,
    averageSkillLevel: Number(summary.averageSkillLevel.toFixed(1)),
    lowestSkillLevel: summary.lowestSkillLevel,
    skillsAtMinCount: summary.skillsAtMinCount,
    totalSkillsRequired: summary.totalSkillsRequired,
    accountLevel,
    smelteryCleared,
    projectedLegacyPoints,
    nextRewardPreviewLp,
    bandLabel,
    reason: meetsAllSkills
      ? undefined
      : `Requires ALL ${summary.totalSkillsRequired} skills at Lv ${PRESTIGE_MIN_ALL_SKILLS_LEVEL}+ (${summary.skillsAtMinCount}/${summary.totalSkillsRequired} ready; lowest Lv ${summary.lowestSkillLevel}).`,
  };
}

function resetSingleCharacterForAccountPrestige(
  char: CharacterState,
  state: SaveState,
  legacyBonuses: LegacyUpgradeBonuses,
  registry: ContentRegistry,
  events: SimEvent[]
): void {
  const allSkills = registry.skills.all();
  const resetSkills: CharacterState['skills'] = {};
  for (let i = 0; i < allSkills.length; i++) {
    resetSkills[allSkills[i].id] = { level: 1, xp: 0 };
  }
  char.skills = resetSkills;
  char.subclassId = undefined;
  char.classLevels = { [char.classId]: { level: 1, xp: 0 } };
  char.slottedAbilityIds = getDefaultSlottedAbilitiesForClass(char.classId, registry);
  char.resources = getDefaultResourcesForClass(char.classId, registry);
  char.combatAutoCastMode = 'manual';
  // v1.1.0 Part 4: Clear active points on Rebirth while preserving Rebirth Blueprints and enabling auto-apply
  handleTalentsOnRebirthInPlace({ character: char, registry, events });

  const raceBonusHp = char.raceId === 'dweorg' ? 15 : char.raceId === 'ironbound' ? 35 : 0;
  char.maxHp = 100 + raceBonusHp;
  char.hp = char.maxHp;

  char.inventory = [];
  char.equipment = {};
  char.combatEquipment = {};
  char.lifeskillEquipment = {};
  char.toolBelt = {};

  char.carriedGold = 50 + legacyBonuses.starterKitRank * 150;
  char.currentRegionId = 'oakhaven_reach';
  char.activeTask = {
    kind: 'idle',
    progressTicks: 0,
    durationTicks: 0,
    cyclesCompleted: 0,
  };
  char.actionQueue = [];
  char.combatState = undefined;

  const sylvaniFreeSlot = char.raceId === 'sylvani' ? 1 : 0;
  char.passiveSlots = PASSIVE_SLOT_UNLOCK_RULES.map((rule) => ({
    slotIndex: rule.slotIndex,
    unlocked: rule.slotIndex < sylvaniFreeSlot,
    passiveId: null,
    progressTicks: 0,
    durationTicks: 0,
    cyclesCompleted: 0,
  }));
  char.unlockedPassiveSlotCount = sylvaniFreeSlot;
  char.unlockedPassiveIds = [];
  syncLegacyPassiveSlotsInPlace(char, state.account);

  char.activeQuests = {};
  char.completedQuestIds = [];
  char.failedQuestIds = [];
  char.factionReputation = { valerian_crown: 0 };
  char.factionTokens = { valerian_crown: 0 };
  char.npcStanding = {};
  char.partyPaused = false;

  if (legacyBonuses.starterKitRank > 0) {
    routeItemWithSpillover({
      state,
      character: char,
      spec: {
        itemId: 'item_hearth_ration',
        tier: 'common',
        quantity: legacyBonuses.starterKitRank * 4,
      },
      source: 'quest',
      registry,
      events,
      emitDetailed: false,
    });
    if (legacyBonuses.starterKitRank >= 2) {
      routeItemWithSpillover({
        state,
        character: char,
        spec: { itemId: 'item_iron_pickaxe', tier: 'uncommon', quantity: 1 },
        source: 'quest',
        registry,
        events,
        emitDetailed: false,
      });
    }
    if (legacyBonuses.starterKitRank >= 3) {
      routeItemWithSpillover({
        state,
        character: char,
        spec: { itemId: 'item_bronze_blade', tier: 'uncommon', quantity: 1 },
        source: 'quest',
        registry,
        events,
        emitDetailed: false,
      });
    }
  }

  syncEarnedPassiveUnlocksInPlace(char, state.world, registry, undefined, state.account);
}

export function performPrestigeOnDraft(params: {
  state: SaveState;
  characterId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; legacyPointsEarned: number } {
  const { state, characterId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const char = state.characters[characterId];
  if (!char) return { ok: false, legacyPointsEarned: 0 };

  const eligibility = getPrestigeEligibility(char, state.account, registry);
  if (!eligibility.eligible) return { ok: false, legacyPointsEarned: 0 };

  const earnedLp = eligibility.projectedLegacyPoints;
  state.account.legacyPoints = (state.account.legacyPoints ?? 0) + earnedLp;
  recordPrestigeStatInPlace(state.account);

  // Increment prestige count on the triggering character (and keep account meta prestige synced)
  char.prestigeCount = (char.prestigeCount ?? 0) + 1;

  // Grant Account XP for completing an Account-Wide Prestige rebirth
  grantAccountXpOnDraft(state, 150 + earnedLp * 8, events);

  // Account-Wide Economic Reset (anti-exploit): clear Shared Bank, Overflow Stash & Bank Gold
  // while preserving permanent meta progression: Legacy Points/Upgrades, Workshop Stations,
  // Masteries, Lore Codex, Achievements, Unlocked Classes, World Tiers, Resonance/Relic Shards, Stats.
  state.sharedBank.items = [];
  state.overflowStash = [];
  state.account.currencies.gold = 0;

  const legacyBonuses = getLegacyUpgradeBonuses(state.account);

  // Reset ALL characters on the account
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    resetSingleCharacterForAccountPrestige(ch, state, legacyBonuses, registry, events);
  }

  syncUnlockedWorldTiersInPlace(state, registry);

  events.push({
    type: 'PRESTIGE_COMPLETED',
    characterId: char.id,
    prestigeCount: char.prestigeCount,
    legacyPointsEarned: earnedLp,
    totalLegacyPoints: state.account.legacyPoints,
  });

  return { ok: true, legacyPointsEarned: earnedLp };
}

// ---------------------------------------------------------------------------
// 3B. v1.0.0 3-Tier Account-Wide Rebirth Ladder & Heirloom Vault
// ---------------------------------------------------------------------------

export interface RebirthCategorySummary {
  category: SkillCategory;
  skillsAt100Count: number;
  totalSkillsInCategory: number;
  requiredPerCategory: number;
  met: boolean;
}

export interface RebirthEligibilityResult {
  tier: RebirthTierNumber;
  eligible: boolean;
  accountLevel: number;
  minAccountLevel: number;
  totalSkillLevel: number;
  minTotalSkillLevel: number;
  averageSkillLevel: number;
  minAverageSkillLevel: number;
  totalSkillsAt100: number;
  minTotalSkillsLv100: number;
  categoryBreakdown: RebirthCategorySummary[];
  allCategoriesMet: boolean;
  reason?: string;
}

export interface RebirthPreview {
  tier: RebirthTierNumber;
  label: string;
  eligible: boolean;
  eligibility: RebirthEligibilityResult;
  baseLp: number;
  skillBandLp: number;
  tierMultiplier: number;
  mutatorMultiplier: number;
  activeMutators: AscensionMutatorId[];
  unlockedTitlesFromMutators: string[];
  totalLp: number;
  liquidGoldBefore: number;
  goldCarryover: number;
  nextPrestigeCount: number;
  heirloomCapacityAfter: number;
  grantsParagonTitle: boolean;
  retainedAssets: string[];
  wipedAssets: string[];
}

function getBestCharacterForRebirth(
  state: SaveState,
  characterId?: string
): CharacterState | undefined {
  if (characterId && state.characters[characterId]) {
    return state.characters[characterId];
  }
  return state.characters[state.activeCharacterId] ?? Object.values(state.characters)[0];
}

export function evaluateRebirthEligibility(
  state: SaveState,
  tier: RebirthTierNumber,
  registry: ContentRegistry = contentRegistry,
  characterId?: string
): RebirthEligibilityResult {
  const rule = REBIRTH_TIER_RULES[tier];
  const char = getBestCharacterForRebirth(state, characterId);
  const allSkills = registry.skills.all();
  const accountLevel = state.account.accountLevel ?? 1;

  const countsByCat: Record<SkillCategory, { at100: number; total: number }> = {
    gathering: { at100: 0, total: 0 },
    processing: { at100: 0, total: 0 },
    magic: { at100: 0, total: 0 },
    combat: { at100: 0, total: 0 },
    rogue: { at100: 0, total: 0 },
    social: { at100: 0, total: 0 },
    support: { at100: 0, total: 0 },
  };

  let sumLevels = 0;
  let totalSkillsAt100 = 0;

  for (let i = 0; i < allSkills.length; i++) {
    const sk = allSkills[i];
    const lv = char?.skills[sk.id]?.level ?? 1;
    sumLevels += lv;
    const cat = sk.category as SkillCategory;
    if (countsByCat[cat]) {
      countsByCat[cat].total += 1;
      if (lv >= 100) {
        countsByCat[cat].at100 += 1;
      }
    }
    if (lv >= 100) {
      totalSkillsAt100 += 1;
    }
  }

  const averageSkillLevel =
    allSkills.length > 0 ? Number((sumLevels / allSkills.length).toFixed(1)) : 1;

  const isParagonTier = tier === 3;
  const categoryBreakdown: RebirthCategorySummary[] = CANONICAL_SKILL_CATEGORIES.map((cat) => {
    const bucket = countsByCat[cat];
    const req = isParagonTier ? bucket.total : rule.minPerCategoryAt100;
    return {
      category: cat,
      skillsAt100Count: bucket.at100,
      totalSkillsInCategory: bucket.total,
      requiredPerCategory: req,
      met: bucket.at100 >= req,
    };
  });

  const allCategoriesMet = categoryBreakdown.every((c) => c.met);
  const meetsAcc = accountLevel >= rule.minAccountLevel;
  const meetsTotalSkillLevel = sumLevels >= rule.minTotalSkillLevel;
  const meetsTotal100 = isParagonTier
    ? totalSkillsAt100 >= allSkills.length && allSkills.length > 0
    : totalSkillsAt100 >= rule.minSkillsAt100;

  const eligible = Boolean(
    char && !char.partyPaused && meetsAcc && meetsTotalSkillLevel && meetsTotal100 && allCategoriesMet
  );

  let reason: string | undefined;
  if (!char) {
    reason = 'No character available.';
  } else if (char.partyPaused) {
    reason = 'Cannot rebirth while deployed in an active party.';
  } else if (!meetsAcc) {
    reason = `Requires Account Level ${rule.minAccountLevel}+ (current ${accountLevel}).`;
  } else if (!meetsTotalSkillLevel) {
    reason = `Requires Total Skill Levels ${rule.minTotalSkillLevel.toLocaleString()}+ (current ${sumLevels.toLocaleString()}).`;
  } else if (!meetsTotal100) {
    reason = `Requires ${rule.minSkillsAt100} skills at Lv 100+ (current ${totalSkillsAt100}/${allSkills.length}).`;
  } else if (!allCategoriesMet) {
    const missing = categoryBreakdown.filter((c) => !c.met).map((c) => `${c.category} (${c.skillsAt100Count}/${c.requiredPerCategory})`);
    reason = `Requires >= ${rule.minPerCategoryAt100} Lv 100+ skills per category: ${missing.join(', ')}.`;
  }

  return {
    tier,
    eligible,
    accountLevel,
    minAccountLevel: rule.minAccountLevel,
    totalSkillLevel: sumLevels,
    minTotalSkillLevel: rule.minTotalSkillLevel,
    averageSkillLevel,
    minAverageSkillLevel: rule.minAverageSkillLevel,
    totalSkillsAt100,
    minTotalSkillsLv100: rule.minSkillsAt100,
    categoryBreakdown,
    allCategoriesMet,
    reason,
  };
}

export function computeRebirthPreview(
  state: SaveState,
  tier: RebirthTierNumber,
  registry: ContentRegistry = contentRegistry,
  characterId?: string
): RebirthPreview {
  const rule = REBIRTH_TIER_RULES[tier];
  const eligibility = evaluateRebirthEligibility(state, tier, registry, characterId);
  const char = getBestCharacterForRebirth(state, characterId);
  const allSkills = registry.skills.all();

  let skillBandLp = 0;
  if (char) {
    for (let i = 0; i < allSkills.length; i++) {
      const lv = char.skills[allSkills[i].id]?.level ?? 1;
      skillBandLp += computeSkillBandLpForLevel(lv);
    }
  }

  const baseLp = computeRebirthBaseLp({
    accountLevel: state.account.accountLevel ?? 1,
    highestWorldTier: state.account.highestWorldTierUnlocked ?? 1,
    deepestInfiniteFloor: state.account.deepestInfiniteDungeonFloor ?? 0,
  });

  const activeMutators = normalizeActiveMutators(state.account.activeAscensionMutators);
  const mutatorMultiplier = computeAscensionMutatorLpMultiplier(activeMutators);
  const unlockedTitlesFromMutators = getMutatorTitlesForSet(activeMutators);

  // Fresh save / ineligible rebirth strictly reports 0 projected LP!
  const baseTotalLp = eligibility.eligible
    ? computeRebirthTotalLp({ baseLp, skillBandLp, tier })
    : 0;
  const totalLp = eligibility.eligible ? Math.round(baseTotalLp * mutatorMultiplier) : 0;

  let liquidGoldBefore = state.account.currencies.gold ?? 0;
  for (const ch of Object.values(state.characters)) {
    if (ch) liquidGoldBefore += ch.carriedGold ?? 0;
  }

  const currentPrestige = Math.max(
    state.account.accountPrestigeCount ?? 0,
    state.account.stats?.totalPrestiges ?? 0
  );
  const nextPrestigeCount = currentPrestige + 1;
  const goldCarryover = computeRebirthGoldCarryover(liquidGoldBefore, nextPrestigeCount);
  const heirloomCapacityAfter = computeHeirloomSlotCapacity(nextPrestigeCount);

  return {
    tier,
    label: rule.name,
    eligible: eligibility.eligible,
    eligibility,
    baseLp,
    skillBandLp,
    tierMultiplier: rule.lpMultiplier,
    mutatorMultiplier,
    activeMutators,
    unlockedTitlesFromMutators,
    totalLp,
    liquidGoldBefore,
    goldCarryover,
    nextPrestigeCount,
    heirloomCapacityAfter,
    grantsParagonTitle: tier === 3,
    retainedAssets: [
      'Legacy Points & Legacy Upgrades',
      'Account Level & Account XP',
      `Shared Bank Slot Capacity (${state.sharedBank.maxSlots} slots; items cleared)`,
      'Workshop Stations & Tiers',
      'Account Masteries (scaling resumes cleanly)',
      'Lore Codex, Achievements & Unlocked Classes',
      'Unlocked World Tiers & Frontier Discovery',
      `Heirloom Vault (${state.account.heirloomVault?.items.length ?? 0}/${heirloomCapacityAfter} slots after rebirth)`,
      `5% Liquid Gold Carryover (+${goldCarryover.toLocaleString()}g, capped)`,
      'Account Profile & Lifetime Statistics',
    ],
    wipedAssets: [
      'All Character Skill Levels & XP (reset to Lv 1)',
      'All Character Class Levels, XP & Subclass Selections',
      'All Character Inventories, 12-Slot Equipment & Tool Belt Items',
      'Shared Bank Item Contents & Overflow Stash',
      'Carried & Bank Gold (beyond 5% capped carryover)',
      'Active & Completed Quest Progress & Per-Character Faction Standing',
      'Active Parties & Active Dungeon/Raid Runs',
    ],
  };
}

export function performRebirthOnDraft(params: {
  state: SaveState;
  characterId?: string;
  tier: RebirthTierNumber;
  registry?: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; legacyPointsEarned: number; goldCarriedOver: number } {
  const { state, tier, events } = params;
  const registry = params.registry ?? contentRegistry;
  const char = getBestCharacterForRebirth(state, params.characterId);
  if (!char) return { ok: false, legacyPointsEarned: 0, goldCarriedOver: 0 };

  const preview = computeRebirthPreview(state, tier, registry, char.id);
  if (!preview.eligible || preview.totalLp <= 0) {
    return { ok: false, legacyPointsEarned: 0, goldCarriedOver: 0 };
  }

  // Disband any active party first so no stale locks or paused snapshots survive
  if (state.account.partyState) {
    disbandPartyOnDraft({ state, events });
  }

  const earnedLp = preview.totalLp;
  const goldCarryover = preview.goldCarryover;
  const nextPrestige = preview.nextPrestigeCount;

  state.account.legacyPoints = (state.account.legacyPoints ?? 0) + earnedLp;
  state.account.accountPrestigeCount = nextPrestige;
  if (!state.account.rebirthTierCounts) {
    state.account.rebirthTierCounts = { tier1: 0, tier2: 0, tier3: 0 };
  }
  if (tier === 1) state.account.rebirthTierCounts.tier1 += 1;
  else if (tier === 2) state.account.rebirthTierCounts.tier2 += 1;
  else if (tier === 3) {
    state.account.rebirthTierCounts.tier3 += 1;
    state.account.paragonUnlocked = true;
  }

  if (preview.unlockedTitlesFromMutators.length > 0) {
    const titleSet = new Set(state.account.unlockedAscensionTitles ?? []);
    for (const t of preview.unlockedTitlesFromMutators) titleSet.add(t);
    state.account.unlockedAscensionTitles = Array.from(titleSet);
  }

  if (!state.account.heirloomVault) {
    state.account.heirloomVault = { maxSlots: preview.heirloomCapacityAfter, items: [] };
  } else {
    state.account.heirloomVault.maxSlots = Math.max(
      state.account.heirloomVault.maxSlots,
      preview.heirloomCapacityAfter
    );
  }

  recordPrestigeStatInPlace(state.account);
  char.prestigeCount = (char.prestigeCount ?? 0) + 1;

  // Account XP bonus for completing Rebirth
  grantAccountXpOnDraft(state, 200 + earnedLp * 4, events);

  // Wipe Shared Bank contents & Overflow Stash (KEEP maxSlots & bankUpgradesPurchased!)
  state.sharedBank.items = [];
  state.overflowStash = [];
  state.account.currencies.gold = goldCarryover;
  state.account.dungeonLockouts = {};
  state.account.endgameVendorPurchasesPerRebirth = {};

  const legacyBonuses = getLegacyUpgradeBonuses(state.account);

  // Reset ALL characters on the account
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    resetSingleCharacterForAccountPrestige(ch, state, legacyBonuses, registry, events);
    ch.activeConsumables = [];
    ch.consumableCooldowns = {};
    ch.pausedPartySnapshot = undefined;
  }

  syncUnlockedWorldTiersInPlace(state, registry);

  events.push({
    type: 'REBIRTH_COMPLETED',
    characterId: char.id,
    rebirthTier: tier,
    prestigeCount: nextPrestige,
    legacyPointsEarned: earnedLp,
    totalLegacyPoints: state.account.legacyPoints,
    goldCarriedOver: goldCarryover,
  });

  events.push({
    type: 'PRESTIGE_COMPLETED',
    characterId: char.id,
    prestigeCount: nextPrestige,
    legacyPointsEarned: earnedLp,
    totalLegacyPoints: state.account.legacyPoints,
  });

  return { ok: true, legacyPointsEarned: earnedLp, goldCarriedOver: goldCarryover };
}

export function storeHeirloomOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  registry?: ContentRegistry;
}): boolean {
  const { state, character, instanceId } = params;
  const registry = params.registry ?? contentRegistry;
  const prestige = Math.max(
    state.account.accountPrestigeCount ?? 0,
    state.account.stats?.totalPrestiges ?? 0
  );
  const maxSlots = computeHeirloomSlotCapacity(prestige);
  if (!state.account.heirloomVault) {
    state.account.heirloomVault = { maxSlots, items: [] };
  } else {
    state.account.heirloomVault.maxSlots = Math.max(state.account.heirloomVault.maxSlots, maxSlots);
  }
  const vault = state.account.heirloomVault;
  if (vault.items.length >= vault.maxSlots) return false;

  const idx = character.inventory.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;
  const inst = character.inventory[idx];
  const def = registry.items.get(inst.itemId);
  if (!def || (def.kind !== 'equipment' && def.kind !== 'tool')) return false;

  // Preserve exact tier/rarity, durability, upgradeLevel, enchantments, and affixes!
  vault.items.push({
    ...inst,
    quantity: 1,
    affixes: inst.affixes ? inst.affixes.map((a) => ({ ...a })) : undefined,
    enchantmentIds: inst.enchantmentIds ? [...inst.enchantmentIds] : undefined,
    locked: true,
  });
  character.inventory.splice(idx, 1);
  return true;
}

export function retrieveHeirloomOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  instanceId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, instanceId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const vault = state.account.heirloomVault;
  if (!vault) return false;

  const idx = vault.items.findIndex((i) => i.instanceId === instanceId);
  if (idx < 0) return false;

  const inst = vault.items[idx];
  // Heirloom retrieval preserves all stats/affixes/durability and obeys normal repair costs;
  // it NEVER bypasses World Tier, Dungeon/Raid, or Faction Rep gates.
  routeItemWithSpillover({
    state,
    character,
    spec: {
      itemId: inst.itemId,
      tier: inst.tier,
      quantity: 1,
      durability: inst.durability,
      maxDurability: inst.maxDurability,
      enchantmentIds: inst.enchantmentIds,
      uniqueEffectId: inst.uniqueEffectId,
      upgradeLevel: inst.upgradeLevel,
      affixes: inst.affixes,
      locked: inst.locked,
    },
    source: 'generic',
    registry,
    events,
    emitDetailed: true,
  });
  vault.items.splice(idx, 1);
  return true;
}

// ---------------------------------------------------------------------------
// 4. World Tiers (WT 1-10)
// ---------------------------------------------------------------------------

export function getWorldTierDef(tier: number): WorldTierDef {
  const safeTier = Math.max(1, Math.floor(tier || 1));
  const found = WORLD_TIERS.find((w) => w.tier === safeTier);
  if (found) return found;
  const last = WORLD_TIERS[WORLD_TIERS.length - 1];
  const extra = safeTier - last.tier;
  return {
    tier: safeTier,
    name: `WT ${safeTier} — Mythic Frontier`,
    unlockRequirementLabel: `Account Lv ${100 + extra * 15} · ${8 + extra * 2} Prestiges`,
    minAccountLevel: 100 + extra * 15,
    minPrestigeCount: 8 + extra * 2,
    minInfiniteFloor: 120 + extra * 25,
    minAverageSkillLevel: Math.min(500, 430 + extra * 20),
    minFrontierRing: 12 + extra * 3,
    requireAllGates: true,
    enemyHpMult: Number((last.enemyHpMult * Math.pow(1.45, extra)).toFixed(2)),
    enemyDmgMult: Number((last.enemyDmgMult * Math.pow(1.28, extra)).toFixed(2)),
    enemyResistBonus: Math.min(75, last.enemyResistBonus + extra * 4),
    xpMult: Number((last.xpMult + extra * 2.0).toFixed(2)),
    currencyMult: Number((last.currencyMult + extra * 3.5).toFixed(2)),
    lootTierBoost: last.lootTierBoost + extra,
    maxMaterialTier: 12,
    deathSeverityStep: 3,
  };
}

export interface WorldTierAccountSnapshot {
  accountLevel: number;
  maxPrestige: number;
  deepestInfiniteFloor: number;
  bestAverageSkillLevel: number;
  deepestFrontierRing: number;
  bestGearPower: number;
  anySmelteryCleared: boolean;
  killCounts: Record<string, number>;
}

export function computeCharacterGearPower(
  ch: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  let power = 0;
  for (const inst of Object.values(ch.equipment)) {
    if (!inst) continue;
    const def = registry.items.get(inst.itemId);
    if (!def?.baseStats) continue;
    const mult = registry.itemTiers.get(inst.tier)?.statMult ?? 1;
    const upgMult = 1 + (inst.upgradeLevel ?? 0) * 0.08;
    const s = def.baseStats;
    power +=
      ((s.attack ?? 0) * 2 +
        (s.strength ?? 0) * 2 +
        (s.magicPower ?? 0) * 2 +
        (s.armor ?? 0) * 1.5 +
        (s.defense ?? 0) * 1.5 +
        (s.maxHp ?? 0) * 0.5 +
        (s.critChancePct ?? 0) * 2) *
      mult *
      upgMult;
    if (inst.affixes && inst.affixes.length > 0) {
      for (let a = 0; a < inst.affixes.length; a++) {
        const aff = inst.affixes[a];
        if (aff.stat === 'attack' || aff.stat === 'strength' || aff.stat === 'magicPower') {
          power += aff.value * 2;
        } else if (aff.stat === 'armor' || aff.stat === 'defense') {
          power += aff.value * 1.5;
        } else if (aff.stat === 'maxHp') {
          power += aff.value * 0.5;
        } else if (aff.stat === 'critChancePct' || aff.stat === 'allDamagePct') {
          power += aff.value * 2;
        } else {
          power += aff.value;
        }
      }
    }
  }
  return Math.round(power);
}

export function getWorldTierAccountSnapshot(
  state: SaveState,
  registry: ContentRegistry = contentRegistry
): WorldTierAccountSnapshot {
  const account = state.account;
  let maxPrestige = Math.max(
    account.accountPrestigeCount ?? 0,
    account.stats?.totalPrestiges ?? 0
  );
  let anySmelteryCleared = Boolean(state.world.storyFlags?.sunken_smeltery_cleared);
  let bestAverageSkillLevel = 1;
  let bestGearPower = 0;

  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    if ((ch.prestigeCount ?? 0) > maxPrestige) maxPrestige = ch.prestigeCount ?? 0;
    if (ch.completedQuestIds.includes('quest_sunken_smeltery')) anySmelteryCleared = true;

    const summary = getCharacterSkillProgressSummary(ch, registry);
    if (summary.averageSkillLevel > bestAverageSkillLevel) {
      bestAverageSkillLevel = summary.averageSkillLevel;
    }

    const gearPower = computeCharacterGearPower(ch, registry);
    if (gearPower > bestGearPower) bestGearPower = gearPower;
  }

  let deepestFrontierRing = 0;
  for (const reg of Object.values(state.world.generatedFrontierRegions ?? {})) {
    const ring = reg?.frontierMeta?.ringDepth;
    if (typeof ring === 'number' && ring > deepestFrontierRing) {
      deepestFrontierRing = ring;
    }
  }

  return {
    accountLevel: account.accountLevel ?? 1,
    maxPrestige,
    deepestInfiniteFloor: account.deepestInfiniteDungeonFloor ?? 0,
    bestAverageSkillLevel: Number(bestAverageSkillLevel.toFixed(1)),
    deepestFrontierRing,
    bestGearPower,
    anySmelteryCleared,
    killCounts: account.codex?.killCounts ?? {},
  };
}

export function evaluateWorldTierUnlock(
  wt: WorldTierDef,
  snap: WorldTierAccountSnapshot
): { unlocked: boolean; checks: { label: string; met: boolean }[] } {
  if (wt.tier <= 1) return { unlocked: true, checks: [] };

  const prestigeMet = snap.maxPrestige >= wt.minPrestigeCount;
  const accountLvMet = snap.accountLevel >= wt.minAccountLevel;
  const infFloorMet = snap.deepestInfiniteFloor >= wt.minInfiniteFloor;
  const gearPowerMet =
    wt.minGearPower === undefined ? true : snap.bestGearPower >= wt.minGearPower;
  const avgSkillMet =
    wt.minAverageSkillLevel === undefined
      ? false
      : snap.bestAverageSkillLevel >= wt.minAverageSkillLevel;
  const frontierRingMet =
    wt.minFrontierRing === undefined
      ? false
      : snap.deepestFrontierRing >= wt.minFrontierRing;

  const checks: { label: string; met: boolean }[] = [
    {
      label: `Account Lv ${snap.accountLevel}/${wt.minAccountLevel}`,
      met: accountLvMet,
    },
    {
      label: `Prestiges ${snap.maxPrestige}/${wt.minPrestigeCount}`,
      met: prestigeMet,
    },
    {
      label: `Inf. Floor ${snap.deepestInfiniteFloor}/${wt.minInfiniteFloor}`,
      met: infFloorMet,
    },
  ];

  if (wt.minAverageSkillLevel !== undefined) {
    checks.push({
      label: `Avg Skill Lv ${snap.bestAverageSkillLevel}/${wt.minAverageSkillLevel}`,
      met: avgSkillMet,
    });
  }
  if (wt.minFrontierRing !== undefined) {
    checks.push({
      label: `Frontier Ring ${snap.deepestFrontierRing}/${wt.minFrontierRing}`,
      met: frontierRingMet,
    });
  }
  if (wt.minGearPower !== undefined) {
    checks.push({
      label: `Gear Power ${snap.bestGearPower}/${wt.minGearPower}`,
      met: gearPowerMet,
    });
  }
  if (wt.requiredBossIds && wt.requiredBossIds.length > 0) {
    const defeatedAll = wt.requiredBossIds.every((id) => (snap.killCounts[id] ?? 0) > 0);
    checks.push({
      label: `Bosses Cleared (${wt.requiredBossIds.filter((id) => (snap.killCounts[id] ?? 0) > 0).length}/${wt.requiredBossIds.length})`,
      met: defeatedAll,
    });
  }

  if (wt.requireAllGates) {
    return {
      unlocked: checks.every((c) => c.met),
      checks,
    };
  }

  // WT 4 & WT 5 require mandatory Prestige >= 1 (and WT 5 also requires Gear Power >= 450)
  // alongside any single progression bypass check.
  if (wt.minPrestigeCount > 0 && !prestigeMet) {
    return { unlocked: false, checks };
  }
  if (wt.tier >= 5 && wt.minGearPower !== undefined && !gearPowerMet) {
    return { unlocked: false, checks };
  }

  const optionalMet =
    accountLvMet ||
    infFloorMet ||
    avgSkillMet ||
    frontierRingMet ||
    (wt.tier <= 4 && wt.minGearPower !== undefined && gearPowerMet) ||
    (wt.tier === 2 && snap.anySmelteryCleared);

  return { unlocked: optionalMet, checks };
}

export function syncUnlockedWorldTiersInPlace(
  state: SaveState,
  registry: ContentRegistry = contentRegistry
): number {
  const account = state.account;
  const snap = getWorldTierAccountSnapshot(state, registry);

  let highest = Math.max(1, account.highestWorldTierUnlocked ?? 1);
  for (const wt of WORLD_TIERS) {
    if (wt.tier <= highest) continue;
    // Sequential gate for WT 6-10: must have unlocked WT (tier - 1) first
    if (wt.requireAllGates && wt.tier > highest + 1) continue;
    const evalRes = evaluateWorldTierUnlock(wt, snap);
    if (evalRes.unlocked) {
      highest = wt.tier;
    }
  }
  account.highestWorldTierUnlocked = highest;
  return highest;
}

export function setWorldTierOnDraft(params: {
  state: SaveState;
  worldTier: number;
  events: SimEvent[];
}): boolean {
  const { state, worldTier, events } = params;
  const highest = syncUnlockedWorldTiersInPlace(state);
  const requested = Math.floor(worldTier);
  if (requested < 1 || requested > highest) return false;
  if (state.account.activeWorldTier === requested) return true;
  state.account.activeWorldTier = requested;
  events.push({
    type: 'WORLD_TIER_CHANGED',
    worldTier: requested,
  });
  return true;
}

// ---------------------------------------------------------------------------
// 5. Seasonal & Holiday World Events (Device Calendar + In-World Aurelian + Quest Flags)
// ---------------------------------------------------------------------------

const AURELIAN_MONTH_NAMES = [
  'Frostwane',
  'Rimebreak',
  'Seedwake',
  'Verdantide',
  'Suncrest',
  'Highforge',
  'Emberfall',
  'Harvestmoon',
  'Amberveil',
  'Duskwatch',
  'Gloomtide',
  'Solstice',
] as const;

export interface AurelianCalendarDate {
  year: number;
  month: number; // 1..12
  dayOfMonth: number; // 1..30
  monthName: string;
}

export function getAurelianCalendarDate(inWorldDay: number): AurelianCalendarDate {
  const safeDay = Math.max(1, Math.floor(inWorldDay || 1));
  const zeroBased = safeDay - 1;
  const year = Math.floor(zeroBased / 360) + 1;
  const dayOfYear = zeroBased % 360;
  const month = Math.floor(dayOfYear / 30) + 1;
  const dayOfMonth = (dayOfYear % 30) + 1;
  return {
    year,
    month,
    dayOfMonth,
    monthName: AURELIAN_MONTH_NAMES[month - 1] ?? 'Frostwane',
  };
}

export function evaluateActiveWorldEvents(params: {
  state: SaveState;
  deviceMonth?: number;
  deviceDay?: number;
  registry?: ContentRegistry;
}): ContentId[] {
  const { state, deviceMonth, deviceDay } = params;
  const registry = params.registry ?? contentRegistry;
  const aurelian = getAurelianCalendarDate(state.world.inWorldDay);
  const active: ContentId[] = [];

  for (const evt of registry.worldEvents.all()) {
    const trig = evt.trigger;
    let isActive = false;
    if (trig.kind === 'device_holiday') {
      const m = deviceMonth ?? state.account.eventState?.lastDeviceMonth;
      const d = deviceDay ?? state.account.eventState?.lastDeviceDay;
      const [dayStart, dayEnd] = trig.dayRange;
      if (
        m !== undefined &&
        d !== undefined &&
        trig.month === m &&
        dayStart <= d &&
        d <= dayEnd
      ) {
        isActive = true;
      }
    } else if (trig.kind === 'in_world_calendar') {
      const [dayStart, dayEnd] = trig.dayRange;
      if (
        trig.month === aurelian.month &&
        dayStart <= aurelian.dayOfMonth &&
        aurelian.dayOfMonth <= dayEnd
      ) {
        isActive = true;
      }
    } else if (trig.kind === 'quest_flag' && trig.flag) {
      if (state.world.storyFlags?.[trig.flag]) {
        isActive = true;
      } else {
        for (const ch of Object.values(state.characters)) {
          if (
            ch?.completedQuestIds.includes(trig.flag) ||
            (trig.flag === 'sunken_smeltery_cleared' &&
              ch?.completedQuestIds.includes('quest_sunken_smeltery'))
          ) {
            isActive = true;
            break;
          }
        }
      }
    }
    if (isActive) active.push(evt.id);
  }

  active.sort();
  return active;
}

export function syncCalendarEventsOnDraft(params: {
  state: SaveState;
  deviceMonth?: number;
  deviceDay?: number;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): ContentId[] {
  const { state, deviceMonth, deviceDay, events } = params;
  const registry = params.registry ?? contentRegistry;
  const prev = state.account.eventState?.activeEventIds ?? [];
  const next = evaluateActiveWorldEvents({ state, deviceMonth, deviceDay, registry });

  state.account.eventState = {
    activeEventIds: next,
    lastSyncedInWorldDay: state.world.inWorldDay,
    lastDeviceMonth: deviceMonth ?? state.account.eventState?.lastDeviceMonth,
    lastDeviceDay: deviceDay ?? state.account.eventState?.lastDeviceDay,
  };

  const changed =
    prev.length !== next.length || prev.some((id, idx) => id !== next[idx]);
  if (events && (changed || deviceMonth !== undefined)) {
    events.push({
      type: 'WORLD_EVENTS_SYNCED',
      activeEventIds: next,
    });
  }
  return next;
}

export interface ActiveEventBonuses {
  xpPct: number;
  yieldPct: number;
  speedPct: number;
  currencyPct: number;
  qsBonus: number;
}

export function computeActiveEventBonuses(
  account: AccountState,
  registry: ContentRegistry = contentRegistry
): ActiveEventBonuses {
  const ids = account.eventState?.activeEventIds;
  if (!ids || ids.length === 0) {
    return { xpPct: 0, yieldPct: 0, speedPct: 0, currencyPct: 0, qsBonus: 0 };
  }
  let xpPct = 0;
  let yieldPct = 0;
  let speedPct = 0;
  let currencyPct = 0;
  let qsBonus = 0;
  for (let i = 0; i < ids.length; i++) {
    const evt = registry.worldEvents.get(ids[i]);
    if (!evt) continue;
    for (let m = 0; m < evt.globalModifiers.length; m++) {
      const mod = evt.globalModifiers[m];
      if (mod.stat === 'xpPct' || mod.stat === 'allXpPct') xpPct += mod.value;
      else if (mod.stat === 'yieldPct') yieldPct += mod.value;
      else if (mod.stat === 'speedPct') speedPct += mod.value;
      else if (mod.stat === 'currencyPct') currencyPct += mod.value;
      else if (mod.stat === 'qsBonus' || mod.stat === 'craftingQs') qsBonus += mod.value;
    }
  }
  return { xpPct, yieldPct, speedPct, currencyPct, qsBonus };
}

// ---------------------------------------------------------------------------
// 6. Endgame Currencies (Resonance & Relic Shards) & Endgame Vendor
// ---------------------------------------------------------------------------

export function grantEndgameCurrencyOnDraft(params: {
  account: AccountState;
  currencyId: 'resonance' | 'relic_shards';
  baseAmount: number;
  registry?: ContentRegistry;
}): number {
  const { account, currencyId, baseAmount } = params;
  if (baseAmount <= 0) return 0;
  const registry = params.registry ?? contentRegistry;
  const wt = getWorldTierDef(account.activeWorldTier ?? 1);
  const accBonus = getAccountLevelBonuses(account.accountLevel ?? 1);
  const legBonus = getLegacyUpgradeBonuses(account);
  const evtBonus = computeActiveEventBonuses(account, registry);
  const totalPct = accBonus.currencyPct + legBonus.currencyPct + evtBonus.currencyPct;
  const finalAmount = Math.max(1, Math.round(baseAmount * wt.currencyMult * (1 + totalPct / 100)));
  account.currencies[currencyId] = (account.currencies[currencyId] ?? 0) + finalAmount;
  return finalAmount;
}

export function hasRecipeCurrencyCosts(
  recipe: Pick<RecipeDef, 'currencyCosts'>,
  account: AccountState
): boolean {
  const costs = recipe.currencyCosts;
  if (!costs) return true;
  if ((costs.resonance ?? 0) > (account.currencies.resonance ?? 0)) return false;
  if ((costs.relic_shards ?? 0) > (account.currencies.relic_shards ?? 0)) return false;
  if ((costs.gold ?? 0) > (account.currencies.gold ?? 0)) return false;
  return true;
}

export function consumeRecipeCurrencyCosts(
  recipe: Pick<RecipeDef, 'currencyCosts'>,
  account: AccountState
): boolean {
  if (!hasRecipeCurrencyCosts(recipe, account)) return false;
  const costs = recipe.currencyCosts;
  if (!costs) return true;
  if (costs.resonance) account.currencies.resonance -= costs.resonance;
  if (costs.relic_shards) account.currencies.relic_shards -= costs.relic_shards;
  if (costs.gold) account.currencies.gold -= costs.gold;
  return true;
}

export function getEndgameVendorOffer(id: ContentId): EndgameVendorOfferDef | undefined {
  return ENDGAME_VENDOR_OFFERS.find((o) => o.id === id);
}

export function getEndgameVendorPurchaseCount(
  offerId: ContentId,
  account: AccountState
): number {
  return Math.max(0, Math.floor(account.endgameVendorPurchasesPerRebirth?.[offerId] ?? 0));
}

export function getEndgameVendorRemainingStock(
  offer: EndgameVendorOfferDef,
  account: AccountState
): number | null {
  if (offer.maxPurchasesPerRebirth === undefined) return null;
  const purchased = getEndgameVendorPurchaseCount(offer.id, account);
  return Math.max(0, offer.maxPurchasesPerRebirth - purchased);
}

export function getEndgameVendorOfferEffectiveCost(
  offer: EndgameVendorOfferDef,
  account: AccountState
): number {
  const purchased = getEndgameVendorPurchaseCount(offer.id, account);
  const escalationPct = offer.costEscalationPct ?? 0;
  if (purchased <= 0 || escalationPct <= 0) return offer.cost;
  return Math.max(offer.cost, Math.round(offer.cost * Math.pow(1 + escalationPct / 100, purchased)));
}

export function buyEndgameVendorOfferOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  offerId: ContentId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, offerId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const offer = getEndgameVendorOffer(offerId);
  if (!offer) return false;
  const account = state.account;
  if ((account.highestWorldTierUnlocked ?? 1) < offer.minWorldTier) return false;
  if (offer.reward.kind === 'item') {
    const rewardDef = registry.items.get(offer.reward.itemId);
    if (rewardDef?.kind === 'consumable') {
      const consGate = evaluateConsumableWtGate(account, rewardDef, 'shop');
      if (!consGate.allowed) return false;
    } else {
      const wtGate = evaluateAccountRarityGate(account, offer.reward.tier, 'shop', rewardDef?.kind);
      if (!wtGate.allowed) return false;
    }
  }

  const remaining = getEndgameVendorRemainingStock(offer, account);
  if (remaining !== null && remaining <= 0) return false;

  const effectiveCost = getEndgameVendorOfferEffectiveCost(offer, account);
  const balance = account.currencies[offer.currencyId as Exclude<CurrencyId, 'faction_token'>] ?? 0;
  if (balance < effectiveCost) return false;

  account.currencies[offer.currencyId as Exclude<CurrencyId, 'faction_token'>] =
    balance - effectiveCost;
  if (!account.endgameVendorPurchasesPerRebirth) {
    account.endgameVendorPurchasesPerRebirth = {};
  }
  account.endgameVendorPurchasesPerRebirth[offer.id] =
    getEndgameVendorPurchaseCount(offer.id, account) + 1;

  if (offer.reward.kind === 'item') {
    routeItemWithSpillover({
      state,
      character,
      spec: {
        itemId: offer.reward.itemId,
        tier: offer.reward.tier,
        quantity: offer.reward.quantity,
      },
      source: 'generic',
      registry,
      events,
      emitDetailed: true,
    });
  } else if (offer.reward.kind === 'account_xp') {
    grantAccountXpOnDraft(state, offer.reward.amount, events);
  } else if (offer.reward.kind === 'legacy_points') {
    account.legacyPoints = (account.legacyPoints ?? 0) + offer.reward.amount;
  }

  events.push({
    type: 'ENDGAME_VENDOR_PURCHASED',
    offerId: offer.id,
    currencyId: offer.currencyId,
    cost: effectiveCost,
  });
  return true;
}

/**
 * v1.2.0 Account-wide Rebirth Blueprint: captures party formations, character loadouts,
 * tool belts, ability bars, flex slots, and optional salvage preset across Prestige/Rebirth.
 */
export function saveRebirthAccountBlueprintOnDraft(params: {
  state: SaveState;
  label?: string;
  salvageRuleFilter?: BulkActionFilter;
}): RebirthAccountBlueprint {
  const { state, label, salvageRuleFilter } = params;
  const characterLoadouts: Record<string, RebirthCharacterLoadoutSnapshot> = {};

  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    characterLoadouts[ch.id] = {
      activeDomain: ch.loadoutConfig?.activeDomain ?? 'combat',
      combatSlotItemIds: { ...(ch.loadoutConfig?.combatSlotItemIds ?? {}) },
      lifeskillSlotItemIds: { ...(ch.loadoutConfig?.lifeskillSlotItemIds ?? {}) },
      toolSlotItemIds: { ...(ch.loadoutConfig?.toolSlotItemIds ?? {}) },
      slottedAbilityIds: [...ch.slottedAbilityIds],
      flexAbilityId: ch.flexAbilityId ?? null,
    };
  }

  const blueprint: RebirthAccountBlueprint = {
    savedAtTick: state.totalTicks,
    label: label?.trim().slice(0, 48) || 'Rebirth Account Blueprint',
    partyPresets: structuredClone(state.account.partyPresets ?? []),
    characterLoadouts,
    salvageRuleFilter: salvageRuleFilter ? structuredClone(salvageRuleFilter) : undefined,
  };
  state.account.rebirthAccountBlueprint = blueprint;
  return blueprint;
}

export function applyRebirthAccountBlueprintOnDraft(params: {
  state: SaveState;
  registry?: ContentRegistry;
}): {
  ok: boolean;
  restoredPresets: number;
  restoredCharacters: number;
  salvageRuleFilter?: BulkActionFilter;
} {
  const { state } = params;
  const registry = params.registry ?? contentRegistry;
  const bp = state.account.rebirthAccountBlueprint;
  if (!bp) {
    return { ok: false, restoredPresets: 0, restoredCharacters: 0 };
  }

  state.account.partyPresets = structuredClone(bp.partyPresets ?? []);
  let restoredCharacters = 0;

  for (const [charId, snap] of Object.entries(bp.characterLoadouts ?? {})) {
    const ch = state.characters[charId];
    if (!ch) continue;
    ch.loadoutConfig = {
      activeDomain: snap.activeDomain,
      combatSlotItemIds: { ...snap.combatSlotItemIds },
      lifeskillSlotItemIds: { ...snap.lifeskillSlotItemIds },
      toolSlotItemIds: { ...snap.toolSlotItemIds },
      lastUpdatedTick: state.totalTicks,
    };
    if (Array.isArray(snap.slottedAbilityIds) && snap.slottedAbilityIds.length > 0) {
      const nextBar: (ContentId | null)[] = [];
      for (let i = 0; i < MAX_SLOTTED_ABILITIES; i++) {
        const abId = snap.slottedAbilityIds[i] ?? null;
        nextBar.push(abId && registry.abilities.get(abId) ? abId : null);
      }
      ch.slottedAbilityIds = nextBar;
    }
    if (snap.flexAbilityId !== undefined) {
      ch.flexAbilityId =
        snap.flexAbilityId && registry.abilities.get(snap.flexAbilityId)
          ? snap.flexAbilityId
          : null;
    }
    restoredCharacters += 1;
  }

  return {
    ok: true,
    restoredPresets: state.account.partyPresets.length,
    restoredCharacters,
    salvageRuleFilter: bp.salvageRuleFilter ? structuredClone(bp.salvageRuleFilter) : undefined,
  };
}

export function clearRebirthAccountBlueprintOnDraft(state: SaveState): boolean {
  if (!state.account.rebirthAccountBlueprint) return false;
  delete state.account.rebirthAccountBlueprint;
  return true;
}

