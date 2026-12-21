import { SKILLS } from '../content/skills';
import { REGIONS } from '../content/regions';
import { ALL_FACTION_IDS } from '../content/factions';
import { PART4A_DEFAULT_DISCOVERED_LORE_IDS } from '../content/lore/part4aLore';
import { createSeedState } from './rng';
import {
  STARTER_CLASS_IDS,
  getDefaultResourcesForClass,
  getDefaultSlottedAbilitiesForClass,
} from './raceClass';
import { createEmptyAccountStats, createEmptyCharacterStats } from './stats';
import { createInitialCharacterTalentState } from './talents';
import type { CharacterState, RacialChoiceState, RegionDynamicState, SaveState } from '../types/schema';

export const CURRENT_SCHEMA_VERSION = 2;
export const CURRENT_CONTENT_VERSION = '1.1.0';

export interface InitialSaveOptions {
  seed?: number;
  characterName?: string;
  raceId?: string;
  classId?: string;
  createdAtEpochMs?: number;
  saveId?: string;
  skipFirstRunModal?: boolean;
  racialChoice?: RacialChoiceState;
}

export function createInitialCharacter(params: {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  racialChoice?: RacialChoiceState;
}): CharacterState {
  const raceBonusHp = params.raceId === 'dweorg' ? 15 : params.raceId === 'ironbound' ? 35 : 0;
  const maxHp = 100 + raceBonusHp;
  const initialSkills: CharacterState['skills'] = {};
  for (const sk of SKILLS) {
    initialSkills[sk.id] = { level: 1, xp: 0 };
  }
  const sylvaniFreeSlot = params.raceId === 'sylvani' ? 1 : 0;
  const defaultRacialChoice: RacialChoiceState | undefined =
    params.racialChoice ??
    (params.raceId === 'drakoni'
      ? { drakoniElement: 'fire' }
      : params.raceId === 'vaelborn'
        ? { vaelbornResist: 'shadow' }
        : params.raceId === 'ironbound'
          ? { ironboundCore: 'plating' }
          : undefined);
  return {
    id: params.id,
    name: params.name,
    raceId: params.raceId,
    racialChoice: defaultRacialChoice,
    classId: params.classId,
    classLevels: {
      [params.classId]: { level: 1, xp: 0 },
    },
    skills: initialSkills,
    hp: maxHp,
    maxHp,
    resources: getDefaultResourcesForClass(params.classId),
    slottedAbilityIds: getDefaultSlottedAbilitiesForClass(params.classId),
    combatAutoCastMode: 'manual',
    equipment: {},
    combatEquipment: {},
    lifeskillEquipment: {},
    toolBelt: {},
    inventory: [],
    maxInventorySlots: 40,
    inventoryUpgradesPurchased: 0,
    carriedGold: 50,
    currentRegionId: 'oakhaven_reach',
    activeTask: {
      kind: 'idle',
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    },
    actionQueue: [],
    passiveSlots: [0, 1, 2, 3, 4].map((slotIndex) => ({
      slotIndex,
      unlocked: slotIndex < sylvaniFreeSlot,
      passiveId: null,
      progressTicks: 0,
      durationTicks: 0,
      cyclesCompleted: 0,
    })),
    unlockedPassiveSlotCount: sylvaniFreeSlot,
    unlockedPassiveIds: [],
    factionReputation: Object.fromEntries(ALL_FACTION_IDS.map((fid) => [fid, 0])),
    factionTokens: Object.fromEntries(ALL_FACTION_IDS.map((fid) => [fid, 0])),
    npcStanding: {},
    activeQuests: {},
    completedQuestIds: [],
    failedQuestIds: [],
    partyPaused: false,
    pausedPartySnapshot: null,
    activeConsumables: [],
    consumableCooldowns: {},
    dailyQuestResetDay: 1,
    dailyQuestLastEpochMs: 0,
    affixRerollCounts: {},
    prestigeCount: 0,
    loadoutConfig: {
      activeDomain: 'combat',
      combatSlotItemIds: {},
      lifeskillSlotItemIds: {},
      toolSlotItemIds: {},
      lastUpdatedTick: 0,
    },
    retroactiveTrialGrantsApplied: [],
    talents: createInitialCharacterTalentState(),
    stats: createEmptyCharacterStats(),
  };
}

export function createInitialSaveState(options: InitialSaveOptions = {}): SaveState {
  const seed = options.seed ?? 20261215;
  const charId = 'char_primary';
  const character = createInitialCharacter({
    id: charId,
    name: options.characterName ?? 'Aelindor',
    raceId: options.raceId ?? 'valeri',
    classId: options.classId ?? 'warrior',
    racialChoice: options.racialChoice,
  });

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    migrationSchemaVersion: CURRENT_CONTENT_VERSION,
    contentVersion: CURRENT_CONTENT_VERSION,
    saveId: options.saveId ?? `save_${seed}`,
    totalTicks: 0,
    lastSavedAtEpochMs: options.createdAtEpochMs ?? 0,
    rngState: createSeedState(seed),
    activeCharacterId: charId,
    activeDialogue: null,
    characters: {
      [charId]: character,
    },
    sharedBank: {
      maxSlots: 40,
      tabs: ['General', 'Materials', 'Gear'],
      items: [],
    },
    overflowStash: [],
    account: {
      hasCompletedFirstRunCreation: options.skipFirstRunModal ?? false,
      accountLevel: 1,
      accountXp: 0,
      legacyPoints: 0,
      legacyUpgrades: {},
      accountPrestigeCount: 0,
      rebirthTierCounts: { tier1: 0, tier2: 0, tier3: 0 },
      paragonUnlocked: false,
      bankUpgradesPurchased: 0,
      endgameVendorPurchasesPerRebirth: {},
      stationTiers: {},
      affixRerollCounts: {},
      heirloomSlots: [],
      heirloomVault: { maxSlots: 0, items: [] },
      partyState: null,
      partyPresets: [],
      profile: {
        username: options.characterName ?? 'Wayfarer',
        avatarId: `race_${options.raceId ?? 'valeri'}`,
        title: 'Wayfarer of Kaeldrin',
        featuredCharacterId: charId,
      },
      dungeonLockouts: {},
      dungeonClears: {},
      raidClears: {},
      currencies: {
        gold: 0,
        resonance: 0,
        relic_shards: 0,
      },
      masteryTracks: {},
      unlockedAutomationIds: ['auto_repeat', 'auto_equip_best_gear'],
      unlockedMilestoneIds: [],
      unlockedActionIds: [],
      unlockedClassIds: [...STARTER_CLASS_IDS],
      unlockedAchievementIds: [],
      discoveredLoreIds: ['lore_kaeldrin_anchor', ...PART4A_DEFAULT_DISCOVERED_LORE_IDS],
      discoveredRecipeIds: [],
      collectionProgress: {},
      codex: {
        discoveredIds: ['lore_kaeldrin_anchor', ...PART4A_DEFAULT_DISCOVERED_LORE_IDS],
        unreadIds: [],
        killCounts: {},
        pinnedIds: [],
      },
      activeWorldTier: 1,
      highestWorldTierUnlocked: 1,
      deepestInfiniteDungeonFloor: 0,
      workshopStations: {},
      eventState: {
        activeEventIds: [],
        lastSyncedInWorldDay: 1,
      },
      lastDuelResult: null,
      nextCombatLogSeq: 0,
      stats: createEmptyAccountStats(),
    },
    world: {
      anchorRegionStates: Object.fromEntries(
        REGIONS.filter((r) => r.layer === 'anchor').map((r) => [
          r.id,
          (r.defaultDynamicState ?? 'prosperous') as RegionDynamicState,
        ])
      ),
      frontierSeed: seed ^ 0x5f3759df,
      generatedFrontierRegions: {},
      frontierExpansionCount: 0,
      frontierUnlocked: false,
      storyFlags: {},
      inWorldDay: 1,
      discoveredRegionIds: ['oakhaven_reach'],
      activeBiomeTags: ['temperate_forest'],
      factionStandingsGlobal: {},
    },
    settings: {
      theme: 'dark',
      colorblindMode: 'none',
      textSize: 'md',
      reducedMotion: false,
      highContrast: false,
      largeTapTargets: false,
      audioEnabled: true,
      masterVolume: 0.7,
      musicVolume: 0.4,
      sfxVolume: 0.7,
      hapticsEnabled: false,
      autosaveIntervalSec: 30,
      autoEatThresholdPct: 40,
      autoDiscardPoorLoot: false,
      autoDiscardCommonLoot: false,
      autoSellJunkWhenFull: false,
      autoEquipBestGearEnabled: false,
      autoCastEnabled: false,
      simSpeedMultiplier: 1,
      autoCheckUpdates: true,
      devCheats: {},
      notifications: {
        levelUp: true,
        questComplete: true,
        death: true,
        offlineCap: true,
      },
      onboardingCompleted: false,
      dismissedTipIds: [],
    },
  };
}
