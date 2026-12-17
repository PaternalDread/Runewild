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
  CharacterState,
  ContentId,
  CurrencyId,
  RecipeDef,
  SaveState,
  SimEvent,
} from '../types/schema';
import { routeItemWithSpillover } from './inventoryRules';
import {
  PASSIVE_SLOT_UNLOCK_RULES,
  getCharacterTotalSkillLevel,
  syncEarnedPassiveUnlocksInPlace,
  syncLegacyPassiveSlotsInPlace,
} from './passives';
import { getDefaultResourcesForClass, getDefaultSlottedAbilitiesForClass } from './raceClass';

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
// 3. Prestige / Rebirth & Legacy Points
// ---------------------------------------------------------------------------

export const PRESTIGE_THRESHOLDS = {
  minTotalSkillLevel: 60,
  minAccountLevel: 5,
  requiredQuestId: 'quest_sunken_smeltery' as ContentId,
} as const;

export interface PrestigeEligibility {
  eligible: boolean;
  totalSkillLevel: number;
  accountLevel: number;
  smelteryCleared: boolean;
  projectedLegacyPoints: number;
  reason?: string;
}

export function calculatePrestigeLegacyPoints(
  character: CharacterState,
  account: AccountState
): number {
  const totalSkillLv = getCharacterTotalSkillLevel(character);
  const fromSkills = Math.floor(Math.max(0, totalSkillLv - 8) / 8);
  const fromAccount = Math.floor(Math.max(1, account.accountLevel) * 1.5);
  const fromWorldTier = Math.max(0, (account.highestWorldTierUnlocked ?? 1) - 1) * 5;
  const fromInfinite = Math.floor(Math.max(0, account.deepestInfiniteDungeonFloor ?? 0) * 1.5);
  const fromAchievements = (account.unlockedAchievementIds?.length ?? 0) * 2;
  return Math.max(5, fromSkills + fromAccount + fromWorldTier + fromInfinite + fromAchievements);
}

export function getPrestigeEligibility(
  character: CharacterState,
  account: AccountState
): PrestigeEligibility {
  const totalSkillLevel = getCharacterTotalSkillLevel(character);
  const accountLevel = account.accountLevel ?? 1;
  const smelteryCleared = character.completedQuestIds.includes(PRESTIGE_THRESHOLDS.requiredQuestId);
  const projectedLegacyPoints = calculatePrestigeLegacyPoints(character, account);

  if (character.partyPaused) {
    return {
      eligible: false,
      totalSkillLevel,
      accountLevel,
      smelteryCleared,
      projectedLegacyPoints,
      reason: 'Cannot prestige while deployed in an active party.',
    };
  }

  const meetsThreshold =
    totalSkillLevel >= PRESTIGE_THRESHOLDS.minTotalSkillLevel ||
    accountLevel >= PRESTIGE_THRESHOLDS.minAccountLevel ||
    smelteryCleared;

  return {
    eligible: meetsThreshold,
    totalSkillLevel,
    accountLevel,
    smelteryCleared,
    projectedLegacyPoints,
    reason: meetsThreshold
      ? undefined
      : `Requires Total Skill Lv ${PRESTIGE_THRESHOLDS.minTotalSkillLevel}, Account Lv ${PRESTIGE_THRESHOLDS.minAccountLevel}, or Sunken Smeltery cleared.`,
  };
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

  const eligibility = getPrestigeEligibility(char, state.account);
  if (!eligibility.eligible) return { ok: false, legacyPointsEarned: 0 };

  // Release any recruited party members if active in party combat
  if (char.combatState?.partyMembers && char.combatState.partyMembers.length > 0) {
    for (const pm of char.combatState.partyMembers) {
      const mChar = state.characters[pm.characterId];
      if (mChar) mChar.partyPaused = false;
    }
  }

  const earnedLp = eligibility.projectedLegacyPoints;
  state.account.legacyPoints = (state.account.legacyPoints ?? 0) + earnedLp;
  char.prestigeCount = (char.prestigeCount ?? 0) + 1;

  // Grant Account XP for completing a Prestige rebirth
  grantAccountXpOnDraft(state, 100 + earnedLp * 10, events);

  // Reset per-character state while preserving ALL account-wide records:
  // Shared Bank, unlocks, achievements, Lore Codex, collections, masteryTracks (capped at skill level),
  // currencies, Account Level, Legacy Points, Legacy Upgrades, World Tier, workshopStations.
  const allSkills = registry.skills.all();
  const resetSkills: CharacterState['skills'] = {};
  for (let i = 0; i < allSkills.length; i++) {
    resetSkills[allSkills[i].id] = { level: 1, xp: 0 };
  }
  char.skills = resetSkills;
  char.subclassId = undefined;
  char.classLevels = { [char.classId]: { level: 1, xp: 0 } };
  char.slottedAbilityIds = getDefaultSlottedAbilitiesForClass(char.classId);
  char.resources = getDefaultResourcesForClass(char.classId);

  const raceBonusHp = char.raceId === 'dweorg' ? 15 : char.raceId === 'ironbound' ? 35 : 0;
  char.maxHp = 100 + raceBonusHp;
  char.hp = char.maxHp;

  char.inventory = [];
  char.equipment = {};
  char.toolBelt = {};

  const legacyBonuses = getLegacyUpgradeBonuses(state.account);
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

  // Apply upgraded starter kit items from Ancestral Armory (leg_starter_kit)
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

  syncEarnedPassiveUnlocksInPlace(char, state.world, registry);
  syncUnlockedWorldTiersInPlace(state);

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
// 4. World Tiers
// ---------------------------------------------------------------------------

export function getWorldTierDef(tier: number): WorldTierDef {
  const safeTier = Math.max(1, Math.floor(tier || 1));
  const found = WORLD_TIERS.find((w) => w.tier === safeTier);
  if (found) return found;
  // Endless WT scaling beyond WT 5
  const last = WORLD_TIERS[WORLD_TIERS.length - 1];
  const extra = safeTier - last.tier;
  return {
    tier: safeTier,
    name: `WT ${safeTier} — Mythic Frontier`,
    unlockRequirementLabel: `Account Lv ${35 + extra * 15} OR ${3 + extra} Prestiges`,
    minAccountLevel: 35 + extra * 15,
    minPrestigeCount: 3 + extra,
    minInfiniteFloor: 25 + extra * 10,
    enemyHpMult: Number((last.enemyHpMult * Math.pow(1.55, extra)).toFixed(2)),
    enemyDmgMult: Number((last.enemyDmgMult * Math.pow(1.32, extra)).toFixed(2)),
    xpMult: Number((last.xpMult + extra * 0.8).toFixed(2)),
    currencyMult: Number((last.currencyMult + extra * 1.4).toFixed(2)),
    lootTierBoost: last.lootTierBoost + extra,
    maxMaterialTier: 12,
    deathSeverityStep: 2,
  };
}

export function syncUnlockedWorldTiersInPlace(state: SaveState): number {
  const account = state.account;
  let maxPrestige = 0;
  let anySmelteryCleared = Boolean(state.world.storyFlags?.sunken_smeltery_cleared);
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    if ((ch.prestigeCount ?? 0) > maxPrestige) maxPrestige = ch.prestigeCount ?? 0;
    if (ch.completedQuestIds.includes('quest_sunken_smeltery')) anySmelteryCleared = true;
  }

  let highest = Math.max(1, account.highestWorldTierUnlocked ?? 1);
  for (const wt of WORLD_TIERS) {
    if (wt.tier <= highest) continue;
    const unlocked =
      account.accountLevel >= wt.minAccountLevel ||
      maxPrestige >= wt.minPrestigeCount ||
      (account.deepestInfiniteDungeonFloor ?? 0) >= wt.minInfiniteFloor ||
      (wt.tier === 2 && anySmelteryCleared);
    if (unlocked) {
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

  const balance = account.currencies[offer.currencyId as Exclude<CurrencyId, 'faction_token'>] ?? 0;
  if (balance < offer.cost) return false;

  account.currencies[offer.currencyId as Exclude<CurrencyId, 'faction_token'>] =
    balance - offer.cost;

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
    cost: offer.cost,
  });
  return true;
}
