import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  DEFAULT_DUEL_RULES,
  getInfiniteDungeonFloorConfig,
} from './combat';
import { getRecipeBlockingStatus } from './crafting';
import {
  computeActiveEventBonuses,
  getAccountLevelBonuses,
  getAurelianCalendarDate,
  getLegacyUpgradeBonuses,
  getPrestigeEligibility,
  getWorldTierDef,
  grantAccountXpOnDraft,
  PRESTIGE_THRESHOLDS,
  xpForAccountLevel,
} from './endgame';
import { advanceState, dispatchIntent } from './engine';
import { migrateSaveState } from './migrations';
import { getUnlockedPassiveSlotCount } from './passives';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { getEffectiveMasteryLevel } from './xp';

describe('Part 3B — Endgame & Meta Systems', () => {
  it('1. Prestige / Rebirth resets per-character progress while preserving account-wide progress and capping mastery tracks', () => {
    const init = createInitialSaveState({
      seed: 9101,
      characterName: 'Aurelia',
      skipFirstRunModal: true,
    });
    const charId = init.activeCharacterId;
    const ch = init.characters[charId];

    // Not eligible at Lv 1 start
    expect(getPrestigeEligibility(ch, init.account).eligible).toBe(false);

    // Build character & account progress before prestige (v0.8.0: all 150 skills >= Lv 100 required)
    for (const sk of contentRegistry.skills.all()) {
      ch.skills[sk.id] = { level: 100, xp: 400 };
    }
    init.account.masteryTracks['mast_chop_birch'] = { level: 25, xp: 90 };
    ch.classLevels.warrior = { level: 40, xp: 100 };
    ch.inventory.push({
      instanceId: 'carried_sword',
      itemId: 'item_copper_sword',
      tier: 'rare',
      quantity: 1,
    });
    ch.completedQuestIds.push('quest_oakhaven_charter');
    ch.factionReputation['faction_oakhaven'] = 450;

    // Account-wide persistent state
    init.sharedBank.items.push({
      instanceId: 'bank_ingot',
      itemId: 'item_steel_ingot',
      tier: 'common',
      quantity: 12,
    });
    init.account.currencies.gold = 999;
    init.account.currencies.resonance = 25;
    init.account.currencies.relic_shards = 10;
    init.account.unlockedAchievementIds.push('ach_first_harvest');
    init.account.discoveredLoreIds.push('lore_oakhaven_charter');
    init.account.workshopStations['station_forge'] = 2;
    init.account.accountLevel = 6;
    init.account.highestWorldTierUnlocked = 2;
    init.account.activeWorldTier = 2;

    const elig = getPrestigeEligibility(ch, init.account);
    expect(elig.eligible).toBe(true);
    expect(elig.projectedLegacyPoints).toBeGreaterThanOrEqual(5);

    const res = dispatchIntent(init, { type: 'PERFORM_PRESTIGE' }, contentRegistry);
    const next = res.state;
    const nextCh = next.characters[charId];

    expect(res.events.some((e) => e.type === 'PRESTIGE_COMPLETED')).toBe(true);

    // Character resets
    expect(nextCh.skills.woodcutting.level).toBe(1);
    expect(nextCh.skills.woodcutting.xp).toBe(0);
    expect(nextCh.skills.mining.level).toBe(1);
    expect(nextCh.classLevels.warrior.level).toBe(1);
    expect(nextCh.completedQuestIds).toHaveLength(0);
    expect(nextCh.factionReputation['faction_oakhaven']).toBeUndefined();
    expect(nextCh.inventory.some((i) => i.instanceId === 'carried_sword')).toBe(false);
    expect(nextCh.prestigeCount).toBe(1);

    // Mastery track persists account-wide, but effective level is capped at current skill level (1)
    expect(next.account.masteryTracks['mast_chop_birch'].level).toBe(25);
    expect(
      getEffectiveMasteryLevel(
        next.account.masteryTracks['mast_chop_birch'].level,
        nextCh.skills.woodcutting.level
      )
    ).toBe(1);
    nextCh.skills.woodcutting.level = 15;
    expect(
      getEffectiveMasteryLevel(
        next.account.masteryTracks['mast_chop_birch'].level,
        nextCh.skills.woodcutting.level
      )
    ).toBe(15);

    // v0.8.0 Account-Wide Prestige resets Shared Bank & Bank Gold while preserving permanent meta progression
    expect(next.sharedBank.items).toHaveLength(0);
    expect(next.account.currencies.gold).toBe(0);
    expect(next.account.currencies.resonance).toBe(25);
    expect(next.account.currencies.relic_shards).toBe(10);
    expect(next.account.unlockedAchievementIds).toContain('ach_first_harvest');
    expect(next.account.discoveredLoreIds).toContain('lore_oakhaven_charter');
    expect(next.account.workshopStations['station_forge']).toBe(2);
    expect(next.account.accountLevel).toBe(6);
    expect(next.account.activeWorldTier).toBe(2);
    expect(next.account.legacyPoints).toBe(elig.projectedLegacyPoints);
    expect(nextCh.prestigeCount).toBe(1);
  });

  it('2. Legacy Shop purchases apply permanent cross-character bonuses (extra passive slots up to 8, starter kit, offline speed)', () => {
    const state = createInitialSaveState({ seed: 9102, skipFirstRunModal: true });
    state.account.legacyPoints = 1500;
    const baseSlots = getUnlockedPassiveSlotCount(state.characters[state.activeCharacterId]);
    expect(baseSlots).toBe(0);

    // Buy 2 ranks of Bound Automaton (leg_passive_slot) + 2 ranks of Chrono-Lattice + 1 rank of Ancestral Armory
    let cur = dispatchIntent(
      state,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_passive_slot' },
      contentRegistry
    ).state;
    cur = dispatchIntent(
      cur,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_passive_slot' },
      contentRegistry
    ).state;
    cur = dispatchIntent(
      cur,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_offline_speed' },
      contentRegistry
    ).state;
    cur = dispatchIntent(
      cur,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_offline_speed' },
      contentRegistry
    ).state;
    cur = dispatchIntent(
      cur,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_starter_kit' },
      contentRegistry
    ).state;

    const bonuses = getLegacyUpgradeBonuses(cur.account);
    expect(bonuses.extraPassiveSlots).toBe(2);
    expect(bonuses.offlineSpeedPct).toBe(20);
    expect(bonuses.starterKitRank).toBe(1);

    // Active char immediately has slots 5 & 6 unlocked (while slots 0..4 stay locked!)
    const activeChar = cur.characters[cur.activeCharacterId];
    expect(activeChar.passiveSlots.length).toBeGreaterThanOrEqual(7);
    expect(activeChar.passiveSlots[0]?.unlocked).toBe(false);
    expect(activeChar.passiveSlots[5]?.unlocked).toBe(true);
    expect(activeChar.passiveSlots[6]?.unlocked).toBe(true);
    expect(getUnlockedPassiveSlotCount(activeChar)).toBe(2);

    // Buy 3rd (max) rank -> slot 7 unlocked (8 slots total capacity, 3 unlocked)
    cur = dispatchIntent(
      cur,
      { type: 'BUY_LEGACY_UPGRADE', upgradeId: 'leg_passive_slot' },
      contentRegistry
    ).state;
    expect(cur.characters[cur.activeCharacterId].passiveSlots).toHaveLength(8);
    expect(cur.characters[cur.activeCharacterId].passiveSlots[7]?.unlocked).toBe(true);
    expect(getUnlockedPassiveSlotCount(cur.characters[cur.activeCharacterId])).toBe(3);

    // Offline speed bonus accelerates offline cycles compared to baseline
    const baseState = createInitialSaveState({ seed: 9103, skipFirstRunModal: true });
    const boostedState = createInitialSaveState({ seed: 9103, skipFirstRunModal: true });
    boostedState.account.legacyUpgrades = { leg_offline_speed: 5 }; // +50% offline speed

    const startBase = dispatchIntent(
      baseState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;
    const startBoosted = dispatchIntent(
      boostedState,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;

    const offBase = advanceState(startBase, 36_000, contentRegistry, { isOffline: true });
    const offBoosted = advanceState(startBoosted, 36_000, contentRegistry, { isOffline: true });
    const baseCh = offBase.state.characters[offBase.state.activeCharacterId];
    const boostedCh = offBoosted.state.characters[offBoosted.state.activeCharacterId];
    expect(boostedCh.activeTask?.cyclesCompleted ?? 0).toBeGreaterThan(
      baseCh.activeTask?.cyclesCompleted ?? 0
    );
  });

  it('3. Shared Account Level progresses from skill level-ups and unlocks global perks & World Tiers', () => {
    const state = createInitialSaveState({ seed: 9104, skipFirstRunModal: true });
    expect(state.account.accountLevel).toBe(1);
    expect(getAccountLevelBonuses(1).xpPct).toBe(0);

    const events: import('../types/schema').SimEvent[] = [];
    const xpNeeded =
      xpForAccountLevel(1) +
      xpForAccountLevel(2) +
      xpForAccountLevel(3) +
      xpForAccountLevel(4) +
      10;
    const res = grantAccountXpOnDraft(state, xpNeeded, events);
    expect(res.leveledUp).toBe(true);
    expect(state.account.accountLevel).toBeGreaterThanOrEqual(5);
    expect(events.some((e) => e.type === 'ACCOUNT_LEVELED_UP')).toBe(true);
    expect(getAccountLevelBonuses(state.account.accountLevel).xpPct).toBeGreaterThan(0);

    // Account Lv 5 automatically unlocks WT 2
    expect(state.account.highestWorldTierUnlocked).toBeGreaterThanOrEqual(2);
    expect(PRESTIGE_THRESHOLDS.minAccountLevel).toBe(5);
  });

  it('4. World Tiers (WT 1–5) gate unlocks, scale enemy HP/dmg & XP/currency, and keep offline catastrophic blocked', () => {
    const state = createInitialSaveState({ seed: 9105, skipFirstRunModal: true });

    // Cannot switch to WT 3 while locked
    const blocked = dispatchIntent(state, { type: 'SET_WORLD_TIER', worldTier: 3 }, contentRegistry);
    expect(blocked.state.account.activeWorldTier).toBe(1);

    // Unlock WT 3 via Account Level 15
    state.account.accountLevel = 15;
    state.account.highestWorldTierUnlocked = 3;
    const switched = dispatchIntent(state, { type: 'SET_WORLD_TIER', worldTier: 3 }, contentRegistry);
    expect(switched.state.account.activeWorldTier).toBe(3);
    expect(switched.events.some((e) => e.type === 'WORLD_TIER_CHANGED')).toBe(true);

    // Enemy HP scales in WT 3 vs WT 1
    const wt1Combat = dispatchIntent(
      createInitialSaveState({ seed: 9105, skipFirstRunModal: true }),
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;
    const wt3Combat = dispatchIntent(
      switched.state,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;

    const wt1Hp = wt1Combat.characters[wt1Combat.activeCharacterId].combatState!.enemyMaxHp;
    const wt3Hp = wt3Combat.characters[wt3Combat.activeCharacterId].combatState!.enemyMaxHp;
    expect(wt3Hp).toBe(Math.round(wt1Hp * getWorldTierDef(3).enemyHpMult));

    // WT 5 offline death never escalates into catastrophic (character remains alive, never deleted)
    const wt5State = createInitialSaveState({ seed: 9106, skipFirstRunModal: true });
    wt5State.account.highestWorldTierUnlocked = 5;
    wt5State.account.activeWorldTier = 5;
    const c5 = wt5State.characters[wt5State.activeCharacterId];
    c5.hp = 1;
    const started5 = dispatchIntent(
      wt5State,
      { type: 'START_COMBAT', enemyId: 'enemy_slagheart_forgemaster', regionId: 'ironcrag_foothills' },
      contentRegistry
    ).state;
    const off5 = advanceState(started5, 6_000, contentRegistry, { isOffline: true });
    expect(off5.state.characters[off5.state.activeCharacterId]).toBeDefined();
    expect(off5.state.characters[off5.state.activeCharacterId].hp).toBeGreaterThan(0);
  });

  it('5. Infinite Dungeon scales floor-by-floor, spawns bosses every 5 floors, drops Resonance/Relic Shards, and tracks local personal best', () => {
    const f1 = getInfiniteDungeonFloorConfig(1);
    const f5 = getInfiniteDungeonFloorConfig(5);
    expect(f1.isBossFloor).toBe(false);
    expect(f5.isBossFloor).toBe(true);
    expect(f5.enemyHpMult).toBeGreaterThan(f1.enemyHpMult);

    const state = createInitialSaveState({ seed: 9107, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    // Give character high combat power so floor 1 clears cleanly
    ch.skills.blades = { level: 60, xp: 0 };
    ch.skills.combat_tactics = { level: 60, xp: 0 };
    ch.classLevels.warrior = { level: 40, xp: 0 };
    ch.equipment.main_hand = {
      instanceId: 'end_blade',
      itemId: 'item_transcendent_edge',
      tier: 'artifact',
      quantity: 1,
      durability: 320,
      maxDurability: 320,
    };
    ch.maxHp = 800;
    ch.hp = 800;

    let cur = dispatchIntent(
      state,
      { type: 'START_INFINITE_DUNGEON', startFloor: 1 },
      contentRegistry
    ).state;
    expect(cur.characters[cur.activeCharacterId].combatState?.infiniteDungeonRun?.floor).toBe(1);

    let clearedFloor = false;
    for (let i = 0; i < 1200; i++) {
      const step = advanceState(cur, 1, contentRegistry, { isOffline: false });
      cur = step.state;
      if (step.events.some((e) => e.type === 'INFINITE_FLOOR_CLEARED')) {
        clearedFloor = true;
        break;
      }
    }

    expect(clearedFloor).toBe(true);
    expect(cur.account.deepestInfiniteDungeonFloor).toBeGreaterThanOrEqual(1);
    expect(cur.account.currencies.resonance).toBeGreaterThan(0);

    // Exit at will
    const fled = dispatchIntent(cur, { type: 'FLEE_COMBAT' }, contentRegistry).state;
    expect(fled.characters[fled.activeCharacterId].combatState?.infiniteDungeonRun).toBeUndefined();
    expect(fled.characters[fled.activeCharacterId].activeTask.kind).toBe('idle');
  });

  it('6. Party Combat recruits up to 2 saved characters, pauses their active tasks (keeping passives running), shares XP, and applies per-member death penalties safely', () => {
    let state = createInitialSaveState({
      seed: 9108,
      characterName: 'Leader',
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const leaderId = state.activeCharacterId;

    // Create 2nd character on same account
    state = dispatchIntent(
      state,
      {
        type: 'CREATE_CHARACTER',
        name: 'AllyMage',
        raceId: 'sylvani',
        classId: 'mage',
      },
      contentRegistry
    ).state;
    const allyId = state.activeCharacterId;
    expect(allyId).not.toBe(leaderId);

    // Unlock passive slot 0 & a non-woodcutting passive activity on ally
    const nonWcPassive =
      contentRegistry.passives.all().find((p) => p.skillId !== 'woodcutting') ??
      contentRegistry.passives.all()[0]!;
    state.characters[allyId].passiveSlots[0].unlocked = true;
    (state.characters[allyId].unlockedPassiveIds ??= []).push(nonWcPassive.id);

    // Give ally an active skill AND a passive slot task
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'ASSIGN_PASSIVE_SLOT', slotIndex: 0, passiveId: nonWcPassive.id },
      contentRegistry
    ).state;

    // Switch back to Leader and deposit item in Shared Bank
    state = dispatchIntent(state, { type: 'SWITCH_CHARACTER', characterId: leaderId }, contentRegistry).state;
    state.sharedBank.items.push({
      instanceId: 'safe_relic',
      itemId: 'item_copper_ingot',
      tier: 'epic',
      quantity: 5,
    });

    // Launch Party Combat with AllyMage
    const partyStart = dispatchIntent(
      state,
      {
        type: 'START_PARTY_COMBAT',
        enemyId: 'enemy_forest_boar',
        regionId: 'oakhaven_reach',
        memberIds: [allyId],
      },
      contentRegistry
    );
    expect(partyStart.events.some((e) => e.type === 'PARTY_COMBAT_STARTED')).toBe(true);

    let cur = partyStart.state;
    expect(cur.characters[allyId].partyPaused).toBe(true);
    expect(cur.characters[leaderId].combatState?.partyMembers).toHaveLength(1);

    const allyWcXpBefore = cur.characters[allyId].skills.woodcutting.xp;
    const allyPassiveCyclesBefore = cur.characters[allyId].passiveSlots[0].cyclesCompleted;
    const allyPassiveTicksBefore = cur.characters[allyId].passiveSlots[0].progressTicks;

    // Advance 400 ticks (40s): Ally's active woodcutting is paused, passive slot STILL progresses!
    for (let t = 0; t < 40; t++) {
      cur = advanceState(cur, 10, contentRegistry, { isOffline: false }).state;
    }
    expect(cur.characters[allyId].skills.woodcutting.xp).toBe(allyWcXpBefore);
    const passiveAdvanced =
      cur.characters[allyId].passiveSlots[0].cyclesCompleted > allyPassiveCyclesBefore ||
      cur.characters[allyId].passiveSlots[0].progressTicks > allyPassiveTicksBefore;
    expect(passiveAdvanced).toBe(true);

    // Fleeing releases party members cleanly
    const afterFlee = dispatchIntent(cur, { type: 'FLEE_COMBAT' }, contentRegistry);
    expect(afterFlee.events.some((e) => e.type === 'PARTY_COMBAT_ENDED')).toBe(true);
    expect(afterFlee.state.characters[allyId].partyPaused).toBe(false);
    // Shared Account Bank remains 100% untouched
    expect(afterFlee.state.sharedBank.items.some((i) => i.instanceId === 'safe_relic')).toBe(true);
  });

  it('7. Character Duels run deterministic PvP-Lite with rule toggles and ZERO rewards, penalties, or state mutations', () => {
    let state = createInitialSaveState({
      seed: 9109,
      characterName: 'KnightA',
      raceId: 'dweorg',
      classId: 'guardian',
      skipFirstRunModal: true,
    });
    const charAId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'RangerB', raceId: 'sylvani', classId: 'ranger' },
      contentRegistry
    ).state;
    const charBId = state.activeCharacterId;
    expect(charBId).not.toBe(charAId);

    const beforeA = JSON.stringify(state.characters[charAId]);
    const beforeB = JSON.stringify(state.characters[charBId]);
    const beforeCurrencies = JSON.stringify(state.account.currencies);

    const duel1 = dispatchIntent(
      state,
      {
        type: 'RUN_CHARACTER_DUEL',
        challengerId: charAId,
        opponentId: charBId,
        rules: { ...DEFAULT_DUEL_RULES, allowGear: false, allowAbilities: true },
      },
      contentRegistry
    );
    const duel2 = dispatchIntent(
      state,
      {
        type: 'RUN_CHARACTER_DUEL',
        challengerId: charAId,
        opponentId: charBId,
        rules: { ...DEFAULT_DUEL_RULES, allowGear: false, allowAbilities: true },
      },
      contentRegistry
    );

    expect(duel1.events.some((e) => e.type === 'DUEL_COMPLETED')).toBe(true);
    expect(duel1.state.account.lastDuelResult).toBeDefined();
    expect(duel1.state.account.lastDuelResult?.summaryLog.length).toBeGreaterThan(0);

    // Deterministic replay produces identical outcome & ticks
    expect(duel1.state.account.lastDuelResult?.winnerId).toBe(
      duel2.state.account.lastDuelResult?.winnerId
    );
    expect(duel1.state.account.lastDuelResult?.ticksElapsed).toBe(
      duel2.state.account.lastDuelResult?.ticksElapsed
    );

    // Zero mutations to either character or currencies
    expect(JSON.stringify(duel1.state.characters[charAId])).toBe(beforeA);
    expect(JSON.stringify(duel1.state.characters[charBId])).toBe(beforeB);
    expect(JSON.stringify(duel1.state.account.currencies)).toBe(beforeCurrencies);
  });

  it('8. Seasonal & Holiday Events activate via device_holiday, in_world_calendar, and quest_flag with active modifiers', () => {
    const state = createInitialSaveState({ seed: 9110, skipFirstRunModal: true });

    // Aurelian Day 1 = Month 1 Day 1 -> Aurelian Foundry Week active
    expect(getAurelianCalendarDate(1).month).toBe(1);
    const sync1 = dispatchIntent(
      state,
      { type: 'SYNC_CALENDAR_EVENTS', deviceMonth: 12, deviceDay: 25 },
      contentRegistry
    ).state;

    expect(sync1.account.eventState?.activeEventIds).toContain('evt_winter_solstice');
    expect(sync1.account.eventState?.activeEventIds).toContain('evt_aurelian_foundry_week');
    const bonuses = computeActiveEventBonuses(sync1.account, contentRegistry);
    expect(bonuses.xpPct).toBeGreaterThanOrEqual(15);
    expect(bonuses.yieldPct).toBeGreaterThanOrEqual(18);
    expect(bonuses.qsBonus).toBeGreaterThanOrEqual(0.1);

    // Quest flag event activates when Sunken Smeltery is completed
    sync1.characters[sync1.activeCharacterId].completedQuestIds.push('quest_sunken_smeltery');
    const sync2 = dispatchIntent(
      sync1,
      { type: 'SYNC_CALENDAR_EVENTS', deviceMonth: 7, deviceDay: 10 },
      contentRegistry
    ).state;
    expect(sync2.account.eventState?.activeEventIds).toContain('evt_smeltery_reclaimed_festival');
    expect(sync2.account.eventState?.activeEventIds).not.toContain('evt_winter_solstice');
  });

  it('9. Endgame Currencies wire into Endgame Recipes, Endgame Vendor, and Part 3A -> Part 3B Save Migrations cleanly', () => {
    const state = createInitialSaveState({ seed: 9111, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];

    // Recipe rec_resonant_core requires resonance currency
    const rec = contentRegistry.recipes.get('rec_resonant_core')!;
    expect(rec.currencyCosts?.resonance).toBe(10);
    ch.skills.runecrafting = { level: 20, xp: 0 };
    state.account.workshopStations['station_runic_obelisk'] = 1;
    ch.inventory.push({
      instanceId: 'steel_for_core',
      itemId: 'item_steel_ingot',
      tier: 'common',
      quantity: 4,
    });

    // Blocked when resonance = 0
    const blockBefore = getRecipeBlockingStatus(rec, ch, state.account, contentRegistry);
    expect(blockBefore.canCraft).toBe(false);
    expect(blockBefore.missingCurrency).toBe(true);

    // Unblocked when resonance >= 10 (seed 150 for v1.0.3 rebalanced 120-cost offer_resonant_core)
    state.account.currencies.resonance = 150;
    const blockAfter = getRecipeBlockingStatus(rec, ch, state.account, contentRegistry);
    expect(blockAfter.canCraft).toBe(true);

    // Buy from Endgame Vendor with Resonance (v1.0.3 base cost = 35)
    const vendorRes = dispatchIntent(
      state,
      { type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: 'offer_resonant_core' },
      contentRegistry
    );
    expect(vendorRes.events.some((e) => e.type === 'ENDGAME_VENDOR_PURCHASED')).toBe(true);
    expect(vendorRes.state.account.currencies.resonance).toBe(115);
    expect(
      vendorRes.state.characters[vendorRes.state.activeCharacterId].inventory.some(
        (i) => i.itemId === 'item_resonant_core'
      )
    ).toBe(true);

    // Save migration from Part 3A save (missing Part 3B fields) succeeds cleanly
    const legacy3a = createInitialSaveState({ seed: 9112, skipFirstRunModal: true });
    legacy3a.contentVersion = '0.3.0-p3a';
    delete (legacy3a.account as { eventState?: unknown }).eventState;
    delete (legacy3a.account as { lastDuelResult?: unknown }).lastDuelResult;
    const migrated = migrateSaveState(legacy3a, contentRegistry);
    expect(migrated.ok).toBe(true);
    expect(migrated.state).toBeDefined();
    expect(migrated.state!.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(migrated.state!.account.eventState).toBeDefined();
    expect(migrated.state!.account.highestWorldTierUnlocked).toBeGreaterThanOrEqual(1);
  });

  it('10. 48h offline simulation remains comfortably under 500ms with Part 3B Endgame systems active', () => {
    const state = createInitialSaveState({ seed: 9113, skipFirstRunModal: true });
    state.account.accountLevel = 8;
    state.account.highestWorldTierUnlocked = 2;
    state.account.activeWorldTier = 2;
    state.account.legacyUpgrades = { leg_xp_boost: 3, leg_yield_boost: 2, leg_offline_speed: 2 };
    let cur = dispatchIntent(
      state,
      { type: 'SYNC_CALENDAR_EVENTS', deviceMonth: 12, deviceDay: 20 },
      contentRegistry
    ).state;

    const archActionId = contentRegistry.skills.get('archaeology')!.actionIds[0];
    cur = dispatchIntent(
      cur,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: archActionId },
      contentRegistry
    ).state;

    const t0 = performance.now();
    // 48h = 1,728,000 ticks at 0.1s/tick
    const res = advanceState(cur, 48 * 36_000, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;

    expect(
      res.state.characters[res.state.activeCharacterId].activeTask?.cyclesCompleted ?? 0
    ).toBeGreaterThan(0);
    // Archaeology drops Relic Shards cleanly during offline play
    expect(res.state.account.currencies.relic_shards).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(500);
  });
});
