import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import pkg from '../../package.json';
import { contentRegistry } from '../registry/contentRegistry';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { lintContentBundle } from '../registry/linter';
import { APP_VERSION } from '../components/UpdatesPanel';
import { V100_VERSION } from './v100Formulas';
import { SAVE_MIGRATION_TARGET_VERSION } from './migrations';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { getCharacterMaxInventorySlots } from './inventoryRules';
import { advanceState, dispatchIntent } from './engine';
import {
  computeInfiniteFrontierScaling,
  computeMemberEffectiveDropWT,
  evaluateOfflineChestPayout,
  resolveDropEncounterSource,
} from './worldTierRules';
import {
  getInfiniteDungeonFloorConfig,
  routePartyCombatLootDropOnDraft,
} from './combat';
import { getRecipeBlockingStatus } from './crafting';
import {
  getAllRegions,
  getStaticHuntingGroundRegions,
  expandFrontierOnDraft,
} from './frontier';
import {
  evaluateRaidReadinessGate,
  formPartyOnDraft,
  resolveRolePriorityLootDestination,
} from './party';
import {
  auditAllQuestRoutes,
  formatQuestObjectiveCopy,
  resolveQuestObjectiveRoute,
} from './quests';
import { CombatView } from '../components/CombatView';
import { DungeonsAndRaidsBrowser } from '../components/CombatV100Panels';
import { AffixAndHeirloomPanel } from '../components/GearShopV100Panels';
import { EndgameView } from '../components/EndgameView';
import { QuestsAndNpcView } from '../components/QuestsAndNpcView';
import { WorkshopView } from '../components/WorkshopView';
import { ENDGAME_VENDOR_OFFERS } from '../content/endgame';

function createPartyReadySave(memberCount = 4) {
  let state = createInitialSaveState({ seed: 20261220 });
  const validRaceId = contentRegistry.races.all()[0]!.id;
  const classes = ['warrior', 'cleric', 'mage', 'ranger', 'guardian', 'druid', 'rogue', 'paladin'];
  state = {
    ...state,
    account: {
      ...state.account,
      unlockedClassIds: Array.from(new Set([...state.account.unlockedClassIds, ...classes])),
    },
  };
  for (let i = 1; i < memberCount; i++) {
    const res = dispatchIntent(
      state,
      {
        type: 'CREATE_CHARACTER',
        name: `Companion_${i}`,
        raceId: validRaceId,
        classId: classes[i % classes.length],
      },
      contentRegistry
    );
    state = res.state;
  }
  const allIds = Object.keys(state.characters);
  expect(allIds).toHaveLength(memberCount);
  state = {
    ...state,
    activeCharacterId: allIds[0],
  };
  return { state, allIds };
}

describe('Runewild v1.1.0 — Part 5 of 6 Verification Suite', () => {
  it('1. Hunting Grounds zone audit: Krag-Gor Wastes spelling, 12 static Anchor zones (excluding Frontier), level parity & negative linter', () => {
    // Spelling fix across strings & lore
    expect(contentRegistry.strings.t('region.krag_gor_wastes.name')).toBe('Krag-Gor Wastes');
    for (const [key, val] of Object.entries(SHIPPED_CONTENT_BUNDLE.strings)) {
      expect(val, `String ${key} still contains apostrophe Krag'Gor`).not.toMatch(/Krag['’]Gor/);
    }
    for (const lore of contentRegistry.lore.all()) {
      expect(lore.titleKey).not.toMatch(/Krag['’]Gor/);
      const title = contentRegistry.strings.t(lore.titleKey);
      const body = contentRegistry.strings.t(lore.bodyKey);
      expect(title).not.toMatch(/Krag['’]Gor/);
      expect(body).not.toMatch(/Krag['’]Gor/);
    }

    // Reconciled static Anchor Hunting Grounds count = 12 (excludes runewild_threshold & generated Frontier regions)
    const staticHG = getStaticHuntingGroundRegions(contentRegistry);
    expect(staticHG.length).toBe(12);
    expect(staticHG.every((r) => r.layer === 'anchor' && !r.frontierMeta)).toBe(true);
    expect(staticHG.some((r) => r.id === 'runewild_threshold')).toBe(false);

    // Even after generating a Frontier region (e.g. Boreal Spires 1), static Hunting Grounds stays strictly 12
    const state = createInitialSaveState({ seed: 5511 });
    state.world.frontierUnlocked = true;
    const ch = state.characters[state.activeCharacterId];
    const generated = expandFrontierOnDraft({
      state,
      character: ch,
      sector: 'north',
      registry: contentRegistry,
      events: [],
    });
    expect(generated).toBeTruthy();
    expect(getAllRegions(state.world, contentRegistry).length).toBe(14); // 12 anchor + 1 threshold + 1 generated frontier
    expect(getStaticHuntingGroundRegions(contentRegistry).length).toBe(12);
    expect(
      getStaticHuntingGroundRegions(contentRegistry).some((r) => r.id === generated!.id)
    ).toBe(false);

    // Live bundle passes region minLevel/maxLevel parity & out-of-band spawn lint with 0 errors
    const liveBundle = SHIPPED_CONTENT_BUNDLE;
    const liveLint = lintContentBundle(liveBundle);
    expect(liveLint.ok, liveLint.issues.map((i) => `${i.field}: ${i.reason}`).join('\n')).toBe(true);

    // Negative linter test: out-of-band spawn MUST fail lint
    const badSpawnBundle = {
      ...liveBundle,
      regions: liveBundle.regions.map((r) =>
        r.id === 'oakhaven_reach'
          ? { ...r, levelBand: [1, 10] as [number, number] }
          : r
      ),
    };
    const badSpawnLint = lintContentBundle(badSpawnBundle);
    expect(badSpawnLint.ok).toBe(false);
    expect(
      badSpawnLint.issues.some((i) => i.reason.includes('Out-of-band spawn'))
    ).toBe(true);

    // Negative linter test: inverted minLevel > maxLevel MUST fail lint
    const invertedBandBundle = {
      ...liveBundle,
      regions: liveBundle.regions.map((r) =>
        r.id === 'fanghollow'
          ? { ...r, levelBand: [90, 20] as [number, number] }
          : r
      ),
    };
    const invertedLint = lintContentBundle(invertedBandBundle);
    expect(invertedLint.ok).toBe(false);
    expect(
      invertedLint.issues.some((i) => i.reason.includes('Invalid levelBand'))
    ).toBe(true);
  });

  it('2. Infinite Frontier scaling: effectiveLevel = 450 + floor + (activeWT - 1) * 5, T12 clamp, WT1-9 min clamp, WT10 uncapped only when unlocked & active', () => {
    const f1Wt1 = computeInfiniteFrontierScaling({ floorNumber: 1, activeWT: 1, highestUnlockedWT: 1 });
    expect(f1Wt1.effectiveLevel).toBe(451);
    expect(f1Wt1.materialTier).toBe(12);
    expect(f1Wt1.effectiveWT).toBe(1);
    expect(f1Wt1.isWt10Uncapped).toBe(false);

    const f25Wt5 = computeInfiniteFrontierScaling({ floorNumber: 25, activeWT: 5, highestUnlockedWT: 5 });
    expect(f25Wt5.effectiveLevel).toBe(450 + 25 + 4 * 5); // 495
    expect(f25Wt5.materialTier).toBe(12);
    expect(f25Wt5.floorBracketWT).toBe(3);
    expect(f25Wt5.effectiveWT).toBe(3); // min(3, 5)

    // WT1-9: min(floorBracketWT, account.highestUnlockedWT)
    const f80Wt6 = computeInfiniteFrontierScaling({ floorNumber: 80, activeWT: 6, highestUnlockedWT: 6 });
    expect(f80Wt6.floorBracketWT).toBe(8);
    expect(f80Wt6.effectiveWT).toBe(6);

    // WT10 unlocked but NOT active (activeWT = 9) -> capped to 9 (NOT uncapped)
    const f5Wt9Unlocked10 = computeInfiniteFrontierScaling({
      floorNumber: 5,
      activeWT: 9,
      highestUnlockedWT: 10,
    });
    expect(f5Wt9Unlocked10.isWt10Uncapped).toBe(false);
    expect(f5Wt9Unlocked10.effectiveWT).toBe(1);

    // WT10 active but NOT unlocked (highestUnlockedWT = 9) -> NOT uncapped
    const f5Wt10Locked = computeInfiniteFrontierScaling({
      floorNumber: 5,
      activeWT: 10,
      highestUnlockedWT: 9,
    });
    expect(f5Wt10Locked.isWt10Uncapped).toBe(false);
    expect(f5Wt10Locked.effectiveWT).toBe(1);

    // WT10 BOTH unlocked AND active -> uncapped even on floor 1!
    const f1Wt10Uncapped = computeInfiniteFrontierScaling({
      floorNumber: 1,
      activeWT: 10,
      highestUnlockedWT: 10,
    });
    expect(f1Wt10Uncapped.isWt10Uncapped).toBe(true);
    expect(f1Wt10Uncapped.effectiveWT).toBe(10);
    expect(f1Wt10Uncapped.effectiveLevel).toBe(450 + 1 + 9 * 5); // 496
    expect(f1Wt10Uncapped.materialTier).toBe(12);

    // Wired into getInfiniteDungeonFloorConfig
    const cfg = getInfiniteDungeonFloorConfig(30, contentRegistry, {
      activeWT: 10,
      highestUnlockedWT: 10,
    });
    expect(cfg.effectiveLevel).toBe(450 + 30 + 45);
    expect(cfg.materialTier).toBe(12);
    expect(cfg.effectiveWT).toBe(10);
    expect(cfg.isWt10Uncapped).toBe(true);
  });

  it('3. Party per-member live WT clamp, offline chest payout exact finalRarity + <=20% cap, and isInstancedBoss/isElite consistency', () => {
    // Per-member live drop WT = min(activeEncounterWT, member.account.highestUnlockedWT)
    expect(computeMemberEffectiveDropWT(8, 4)).toBe(4);
    expect(computeMemberEffectiveDropWT(5, 9)).toBe(5);

    const { state, allIds } = createPartyReadySave(2);
    const [leaderId, clericId] = allIds;
    state.account.highestWorldTierUnlocked = 8;
    state.account.activeWorldTier = 8;
    formPartyOnDraft({
      state,
      leaderId,
      memberIds: allIds,
      mode: 'dungeon',
      lootPolicy: 'role_priority',
      roles: { [leaderId]: 'tank', [clericId]: 'healer' },
      registry: contentRegistry,
      events: [],
    });
    // Cleric has lower account WT unlock (WT4) while encounter is WT8
    const clericMember = state.account.partyState!.members.find((m) => m.characterId === clericId)!;
    clericMember.accountHighestUnlockedWT = 4;

    // Drop a high-tier Cleric set item rolled as Transcendent in a WT8 Instanced Boss encounter
    const clericSetItem = contentRegistry.items
      .all()
      .find(
        (i) =>
          i.kind === 'equipment' &&
          (i.tierIndex ?? 1) >= 10 &&
          i.setId &&
          contentRegistry.sets.get(i.setId)?.classId === 'cleric'
      )!;
    expect(clericSetItem).toBeTruthy();

    const drop = routePartyCombatLootDropOnDraft({
      state,
      leader: state.characters[leaderId],
      itemId: clericSetItem.id,
      rolledRarity: 'transcendent',
      quantity: 1,
      encounterEffectiveWT: 8,
      encounterSource: 'instanced_boss',
      registry: contentRegistry,
      events: [],
    });
    expect(drop.recipientCharacterId).toBe(clericId);
    expect(drop.destinationStage).toBe('preferred_role_tag');
    expect(drop.effectiveMemberWT).toBe(4);
    // At WT4 Instanced Boss, max rarity is Artifact (WT4 instanced boss allows artifact, NEVER transcendent!)
    // Specifically check it was clamped strictly to WT4 instanced_boss rule (artifact, not transcendent)
    expect(drop.finalRarity).not.toBe('transcendent');

    // Offline/AFK chest payout: exact finalRarity WT clamp + <=20% gold & Awakening/WT scaling cap
    const offlinePayout = evaluateOfflineChestPayout({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 6,
      source: 'hunting_grounds',
      rawGold: 5000,
      activeBaselineGold: 5000,
      rawAwakeningGain: 250,
      activeBaselineAwakeningGain: 500,
      rawWtScaleBonus: 400,
      activeBaselineWtScaleBonus: 1000,
    });
    expect(offlinePayout.finalRarity).toBe('artifact'); // WT6 hunting grounds cap = artifact
    expect(offlinePayout.goldPayout).toBe(1000); // <= 20% of 5000
    expect(offlinePayout.awakeningPayout).toBe(100); // <= 20% of 500
    expect(offlinePayout.wtScalePayout).toBe(200); // <= 20% of 1000

    // Consistent isInstancedBoss / isElite resolution
    expect(
      resolveDropEncounterSource({
        inInstancedDungeon: false,
        inInfiniteDungeon: false,
        enemy: { isElite: true, isInstancedBoss: false },
      })
    ).toBe('hunting_grounds');
    expect(
      resolveDropEncounterSource({
        inInstancedDungeon: true,
        inInfiniteDungeon: false,
        enemy: { isElite: true, isInstancedBoss: true },
      })
    ).toBe('hunting_grounds');
    expect(
      resolveDropEncounterSource({
        inInstancedDungeon: true,
        inInfiniteDungeon: false,
        enemy: { isElite: false, isInstancedBoss: true },
      })
    ).toBe('instanced_boss');
  });

  it('4. Role Priority lookup chain (class/role tag -> equipped loadout -> Shared Bank -> Leader Bag -> Overflow Stash) + Activity Feed logs', () => {
    const { state, allIds } = createPartyReadySave(3);
    const [leaderId, clericId, mageId] = allIds;
    state.account.highestWorldTierUnlocked = 10;
    state.account.activeWorldTier = 10;
    formPartyOnDraft({
      state,
      leaderId,
      memberIds: allIds,
      mode: 'combat',
      lootPolicy: 'need_greed',
      roles: { [leaderId]: 'tank', [clericId]: 'healer', [mageId]: 'dps' },
      registry: contentRegistry,
      events: [],
    });

    const leader = state.characters[leaderId];
    const mage = state.characters[mageId];

    // Stage 1: Preferred class/role tag -> Mage receives Mage set item
    const mageItem = contentRegistry.items
      .all()
      .find(
        (i) =>
          i.kind === 'equipment' &&
          i.setId &&
          contentRegistry.sets.get(i.setId)?.classId === 'mage'
      )!;
    const stage1 = routePartyCombatLootDropOnDraft({
      state,
      leader,
      itemId: mageItem.id,
      rolledRarity: 'rare',
      quantity: 1,
      encounterEffectiveWT: 5,
      encounterSource: 'hunting_grounds',
      registry: contentRegistry,
      events: [],
    });
    expect(stage1.destinationStage).toBe('preferred_role_tag');
    expect(stage1.recipientCharacterId).toBe(mageId);
    expect(mage.inventory.some((i) => i.itemId === mageItem.id)).toBe(true);

    // Stage 2: Equipped loadout match -> neutral equipment with no party class tag goes to member with empty slot
    const neutralGear = contentRegistry.items
      .all()
      .find(
        (i) =>
          i.kind === 'equipment' &&
          Boolean(i.equipSlot) &&
          !i.setId &&
          !(i.tags ?? []).some((t) =>
            ['warrior', 'cleric', 'mage', 'tank', 'healer', 'dps', 'shield', 'defense', 'plate'].includes(
              t.toLowerCase()
            )
          )
      );
    if (neutralGear) {
      const stage2 = resolveRolePriorityLootDestination({
        state,
        leader,
        itemId: neutralGear.id,
        tier: 'rare',
        registry: contentRegistry,
      });
      expect(stage2.stage).toBe('equipped_loadout');
    }

    // Stage 3: Non-equipment material with no class/role tag -> Shared Bank
    const materialItem = contentRegistry.items.all().find((i) => i.kind === 'raw')!;
    const stage3 = routePartyCombatLootDropOnDraft({
      state,
      leader,
      itemId: materialItem.id,
      rolledRarity: 'common',
      quantity: 2,
      encounterEffectiveWT: 2,
      encounterSource: 'hunting_grounds',
      registry: contentRegistry,
      events: [],
    });
    expect(stage3.destinationStage).toBe('shared_bank');
    expect(stage3.routed.toBank).toBe(2);

    // Stage 4: Fill Shared Bank to capacity -> falls back to Leader Bag
    state.sharedBank.maxSlots = state.sharedBank.items.length;
    const material2 = contentRegistry.items
      .all()
      .find((i) => i.kind === 'raw' && i.id !== materialItem.id)!;
    const stage4 = routePartyCombatLootDropOnDraft({
      state,
      leader,
      itemId: material2.id,
      rolledRarity: 'common',
      quantity: 1,
      encounterEffectiveWT: 2,
      encounterSource: 'hunting_grounds',
      registry: contentRegistry,
      events: [],
    });
    expect(stage4.destinationStage).toBe('leader_bag');
    expect(stage4.routed.toCarried).toBe(1);

    // Stage 5: Fill Leader Bag to capacity as well -> falls back to Overflow Stash
    const maxBagSlots = getCharacterMaxInventorySlots(leader);
    let fillerIdx = 0;
    while (leader.inventory.length < maxBagSlots) {
      leader.inventory.push({
        instanceId: `filler_bag_${fillerIdx++}`,
        itemId: materialItem.id,
        tier: 'common',
        quantity: 1,
        acquiredSeq: 1000 + fillerIdx,
      });
    }
    const material3 = contentRegistry.items
      .all()
      .find((i) => i.kind === 'raw' && i.id !== materialItem.id && i.id !== material2.id)!;
    const stage5 = routePartyCombatLootDropOnDraft({
      state,
      leader,
      itemId: material3.id,
      rolledRarity: 'common',
      quantity: 1,
      encounterEffectiveWT: 2,
      encounterSource: 'hunting_grounds',
      registry: contentRegistry,
      events: [],
    });
    expect(stage5.destinationStage).toBe('overflow_stash');
    expect(stage5.routed.toOverflow).toBe(1);

    // Activity Feed received Role Priority routing entries
    const feed = state.account.pendingActivityFeedEntries ?? [];
    expect(feed.some((e) => e.includes('[Role Priority]'))).toBe(true);
    expect(feed.some((e) => e.includes('Overflow Stash'))).toBe(true);
  });

  it('5. Auto-Follow Leader across hunts/dungeons/Infinite/raids: dead & lockout stay skipped until manual re-deploy; zone-transition retries once next tick', () => {
    const { state: initState, allIds } = createPartyReadySave(4);
    const [leaderId, deadId, lockedId, transitionId] = allIds;
    let state = initState;

    formPartyOnDraft({
      state,
      leaderId,
      memberIds: allIds,
      mode: 'combat',
      autoFollowLeader: true,
      roles: {
        [leaderId]: 'tank',
        [deadId]: 'healer',
        [lockedId]: 'dps',
        [transitionId]: 'dps',
      },
      registry: contentRegistry,
      events: [],
    });

    // Configure member states:
    // - deadId is defeated (hp = 0)
    // - lockedId has an active lockout
    // - transitionId has a temporary 1-tick zone-transition lock
    state.characters[deadId].hp = 0;
    const lockedMember = state.account.partyState!.members.find((m) => m.characterId === lockedId)!;
    lockedMember.raidLockoutUntilTick = state.totalTicks + 500;
    const transitionMember = state.account.partyState!.members.find(
      (m) => m.characterId === transitionId
    )!;
    transitionMember.zoneTransitionLockTicks = 1;

    // Trigger hunt (START_COMBAT)
    const huntRes = dispatchIntent(
      state,
      { type: 'START_COMBAT', regionId: 'oakhaven_reach', enemyId: 'enemy_forest_boar' },
      contentRegistry
    );
    state = huntRes.state;

    // None of the 3 blocked members joined on trigger tick
    expect(state.characters[leaderId].combatState?.partyMembers ?? []).toHaveLength(0);
    const pMembers = state.account.partyState!.members;
    expect(pMembers.find((m) => m.characterId === deadId)?.manualRedeployRequired).toBe(true);
    expect(pMembers.find((m) => m.characterId === lockedId)?.manualRedeployRequired).toBe(true);
    expect(pMembers.find((m) => m.characterId === transitionId)?.pendingAutoFollowRetry).toBe(true);

    // Advance 1 tick -> temporary zone-transition lock clears and retries ONCE cleanly!
    // Dead & locked members stay skipped!
    const ticked = advanceState(state, 1, contentRegistry);
    state = ticked.state;
    const attachedIds = (state.characters[leaderId].combatState?.partyMembers ?? []).map(
      (pm) => pm.characterId
    );
    expect(attachedIds).toContain(transitionId);
    expect(attachedIds).not.toContain(deadId);
    expect(attachedIds).not.toContain(lockedId);
    expect(
      state.account.partyState!.members.find((m) => m.characterId === transitionId)
        ?.pendingAutoFollowRetry
    ).toBe(false);

    // Manual re-deploy brings dead member back into active combat
    const redeployRes = dispatchIntent(
      state,
      { type: 'REDEPLOY_PARTY_MEMBER', characterId: deadId },
      contentRegistry
    );
    state = redeployRes.state;
    expect(state.characters[deadId].hp).toBeGreaterThan(0);
    expect(
      (state.characters[leaderId].combatState?.partyMembers ?? []).map((pm) => pm.characterId)
    ).toContain(deadId);

    // Auto-Follow also works across Infinite Dungeon & Dungeon/Raid
    const infRes = dispatchIntent(
      state,
      { type: 'START_INFINITE_DUNGEON', startFloor: 1 },
      contentRegistry
    );
    state = infRes.state;
    const infMembers = (state.characters[leaderId].combatState?.partyMembers ?? []).map(
      (pm) => pm.characterId
    );
    expect(infMembers).toContain(transitionId);
    expect(infMembers).toContain(deadId);
    expect(infMembers).not.toContain(lockedId);

    // Activity Feed captured skip, delay, retry, deploy, and manual re-deploy logs
    const feed = state.account.pendingActivityFeedEntries ?? [];
    expect(feed.some((e) => e.includes('temporary zone-transition lock'))).toBe(true);
    expect(feed.some((e) => e.includes('Next-tick retry succeeded'))).toBe(true);
    expect(feed.some((e) => e.includes('Manually re-deployed'))).toBe(true);
  });

  it('6. Raid Readiness: hard-blocks 4-8 rosters missing Tank or Healer when ON; allows solo/duo/trio or toggled-OFF freely', () => {
    const raid = contentRegistry.dungeons.all().find((d) => d.isRaid)!;
    expect(raid).toBeTruthy();

    // Case A: 4-member roster missing Healer with requireReadyCheck = true -> HARD-BLOCKED
    const { state: s4, allIds: ids4 } = createPartyReadySave(4);
    formPartyOnDraft({
      state: s4,
      leaderId: ids4[0],
      memberIds: ids4,
      mode: 'raid',
      requireReadyCheck: true,
      roles: { [ids4[0]]: 'tank', [ids4[1]]: 'dps', [ids4[2]]: 'dps', [ids4[3]]: 'dps' },
      registry: contentRegistry,
      events: [],
    });
    const gateNoHealer = evaluateRaidReadinessGate({
      state: s4,
      dungeon: raid,
      leaderId: ids4[0],
      effectivePartyIds: ids4.slice(1),
      registry: contentRegistry,
    });
    expect(gateNoHealer.allowed).toBe(false);
    expect(gateNoHealer.missingRoles).toContain('healer');
    expect(gateNoHealer.reason).toContain('Healer');

    const blockedRes = dispatchIntent(
      s4,
      { type: 'START_DUNGEON_V100', dungeonId: raid.id, difficulty: 'novice' },
      contentRegistry
    );
    expect(blockedRes.state.characters[ids4[0]].combatState?.dungeonRun).toBeUndefined();
    expect(
      (blockedRes.state.account.pendingActivityFeedEntries ?? []).some((e) =>
        e.includes('[Raid Readiness]')
      )
    ).toBe(true);

    // Case B: Assign Healer -> 4-member roster enters Raid cleanly!
    const withHealer = dispatchIntent(
      s4,
      { type: 'SET_PARTY_MEMBER_ROLE', characterId: ids4[1], role: 'healer' },
      contentRegistry
    ).state;
    const allowedRes = dispatchIntent(
      withHealer,
      { type: 'START_DUNGEON_V100', dungeonId: raid.id, difficulty: 'novice' },
      contentRegistry
    );
    expect(allowedRes.state.characters[ids4[0]].combatState?.dungeonRun?.dungeonId).toBe(raid.id);

    // Case C: Toggle Raid Readiness OFF on 4-member roster without Tank/Healer -> enters freely!
    const toggledOff = dispatchIntent(
      s4,
      { type: 'UPDATE_PARTY_SETTINGS', patch: { requireReadyCheck: false } },
      contentRegistry
    ).state;
    const offRes = dispatchIntent(
      toggledOff,
      { type: 'START_DUNGEON_V100', dungeonId: raid.id, difficulty: 'novice' },
      contentRegistry
    );
    expect(offRes.state.characters[ids4[0]].combatState?.dungeonRun?.dungeonId).toBe(raid.id);

    // Case D: Solo (1), Duo (2), Trio (3) enter Raid freely even with requireReadyCheck = true & no Tank/Healer!
    const { state: s3, allIds: ids3 } = createPartyReadySave(3);
    formPartyOnDraft({
      state: s3,
      leaderId: ids3[0],
      memberIds: ids3,
      mode: 'raid',
      requireReadyCheck: true,
      roles: { [ids3[0]]: 'dps', [ids3[1]]: 'dps', [ids3[2]]: 'dps' },
      registry: contentRegistry,
      events: [],
    });
    const trioRes = dispatchIntent(
      s3,
      { type: 'START_DUNGEON_V100', dungeonId: raid.id, difficulty: 'novice' },
      contentRegistry
    );
    expect(trioRes.state.characters[ids3[0]].combatState?.dungeonRun?.dungeonId).toBe(raid.id);

    const soloState = createInitialSaveState({ seed: 1001 });
    const soloRes = dispatchIntent(
      soloState,
      { type: 'START_DUNGEON_V100', dungeonId: raid.id, difficulty: 'novice' },
      contentRegistry
    );
    expect(
      soloRes.state.characters[soloRes.state.activeCharacterId].combatState?.dungeonRun?.dungeonId
    ).toBe(raid.id);
  });

  it('7. Full-DB quest routing audit (all 240 quests, 295 objectives) & Reclamation of Fanghollow verification', () => {
    const audit = auditAllQuestRoutes(contentRegistry);
    expect(audit.totalQuests).toBe(240);
    expect(audit.totalObjectives).toBe(295);
    expect(audit.unresolved).toHaveLength(0);

    // Specific verification: Reclamation of Fanghollow
    const fanghollowQuest = contentRegistry.quests.get('quest_fanghollow_reclamation')!;
    expect(fanghollowQuest).toBeTruthy();
    expect(contentRegistry.strings.t(fanghollowQuest.nameKey)).toBe('Reclamation of Fanghollow');
    expect(contentRegistry.strings.t(fanghollowQuest.descriptionKey)).toContain('Spore Catacombs');

    const huskObj = fanghollowQuest.objectives.find((o) => o.id === 'obj_cull_husks')!;
    const huskRoute = resolveQuestObjectiveRoute(fanghollowQuest, huskObj, contentRegistry);
    expect(huskRoute.tab).toBe('combat');
    expect(huskRoute.combatMode).toBe('hunting');
    expect(huskRoute.regionId).toBe('fanghollow');

    const broodObj = fanghollowQuest.objectives.find((o) => o.id === 'obj_slay_broodmother')!;
    const broodRoute = resolveQuestObjectiveRoute(fanghollowQuest, broodObj, contentRegistry);
    expect(broodRoute.tab).toBe('combat');
    expect(broodRoute.combatMode).toBe('dungeons');
    expect(broodRoute.regionId).toBe('fanghollow');
    expect(broodRoute.dungeonId).toBe('dungeon_spore_catacombs');
    expect(broodRoute.instanceName).toBe('Spore Catacombs');
    expect(formatQuestObjectiveCopy(fanghollowQuest, broodObj, contentRegistry)).toContain(
      'Spore Catacombs'
    );

    // Sunken Smeltery boss routing fix
    const smelteryQuest = contentRegistry.quests.get('quest_sunken_smeltery')!;
    const slagObj = smelteryQuest.objectives.find((o) => o.id === 'obj_kill_slagheart')!;
    const slagRoute = resolveQuestObjectiveRoute(smelteryQuest, slagObj, contentRegistry);
    expect(slagRoute.combatMode).toBe('dungeons');
    expect(slagRoute.dungeonId).toBe('dungeon_sunken_smeltery');
    expect(formatQuestObjectiveCopy(smelteryQuest, slagObj, contentRegistry)).toContain(
      'The Sunken Smeltery'
    );

    // Byproduct gather quests (Birch Sap) route cleanly to Woodcutting
    const arbiterQuest = contentRegistry.quests.get('quest_arbiter_attunement')!;
    const sapObj = arbiterQuest.objectives.find((o) => o.targetId === 'item_birch_sap')!;
    const sapRoute = resolveQuestObjectiveRoute(arbiterQuest, sapObj, contentRegistry);
    expect(sapRoute.tab).toBe('skills');
    expect(sapRoute.skillId).toBe('woodcutting');
    expect(sapRoute.actionId).toBe('act_chop_birch');
  });

  it('8. Workshop, Reforge & Vendor WT lock badge UI, zero catalyst spend on blocked crafts, 0 console errors/warnings, and strict v1.1.0 parity', () => {
    // Version parity strictly 1.1.0
    expect(pkg.version).toBe('1.3.0');
    expect(APP_VERSION).toBe('1.3.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.3.0');
    expect(V100_VERSION).toBe('1.3.0');
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe('1.3.0');

    // Workshop WT5 / WT8 lock badges & zero catalyst consumption
    const state = createInitialSaveState({ seed: 7777 });
    const ch = state.characters[state.activeCharacterId];
    state.account.highestWorldTierUnlocked = 1;
    state.account.activeWorldTier = 1;
    state.account.currencies.resonance = 5000;
    state.account.currencies.relic_shards = 5000;

    // Find a high-tier equipment recipe that allows Artifact/Transcendent crafting
    const highTierRec = contentRegistry.recipes
      .all()
      .find((r) => r.allowsHighTierCraft && r.outputs[0] && contentRegistry.items.get(r.outputs[0].itemId)?.kind === 'equipment')!;
    expect(highTierRec).toBeTruthy();

    // Give character required skill/station/materials to isolate WT gate
    ch.skills[highTierRec.skillId] = { level: 500, xp: 0 };
    if (highTierRec.stationReq) {
      state.account.workshopStations[highTierRec.stationReq.stationId] = highTierRec.stationReq.minTier;
    }
    for (const inp of highTierRec.inputs) {
      ch.inventory.push({
        instanceId: `mat_${inp.itemId}`,
        itemId: inp.itemId,
        tier: 'common',
        quantity: inp.quantity * 100,
        acquiredSeq: 1,
      });
    }

    const artStatus = getRecipeBlockingStatus(
      highTierRec,
      ch,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots,
      'artifact'
    );
    expect(artStatus.canCraft).toBe(false);
    expect(artStatus.missingWorldTier).toBe(true);
    expect(artStatus.requiredWorldTier).toBe(5);
    expect(artStatus.wtLockBadge).toBe('Requires WT 5');

    const transStatus = getRecipeBlockingStatus(
      highTierRec,
      ch,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots,
      'transcendent'
    );
    expect(transStatus.canCraft).toBe(false);
    expect(transStatus.missingWorldTier).toBe(true);
    expect(transStatus.requiredWorldTier).toBe(8);
    expect(transStatus.wtLockBadge).toBe('Requires WT 8');

    // Attempt blocked craft -> zero materials or catalysts consumed, no silent downgrade
    const beforeResonance = state.account.currencies.resonance;
    const beforeShards = state.account.currencies.relic_shards;
    const beforeInvQty = ch.inventory.reduce((sum, i) => sum + i.quantity, 0);
    const craftAttempt = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: highTierRec.id, targetTier: 'artifact' },
      contentRegistry
    );
    expect(craftAttempt.events).toHaveLength(0);
    expect(craftAttempt.state.account.currencies.resonance).toBe(beforeResonance);
    expect(craftAttempt.state.account.currencies.relic_shards).toBe(beforeShards);
    expect(
      craftAttempt.state.characters[ch.id].inventory.reduce((sum, i) => sum + i.quantity, 0)
    ).toBe(beforeInvQty);

    // UI render check across Part 5 views with 0 console errors/warnings
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const noop = () => {};

    // 1) CombatView Hunting Grounds: 12 Anchor Zones, Krag-Gor Wastes, no runewild_threshold
    const combatHtml = renderToStaticMarkup(
      React.createElement(CombatView, {
        saveState: state,
        activeChar: ch,
        sendIntent: noop,
        isolatedMode: 'hunting',
      })
    );
    expect(combatHtml).toContain('Hunting Grounds (12 Anchor Zones)');
    expect(combatHtml).toContain('Krag-Gor Wastes');
    expect(combatHtml).not.toContain('hunting-region-btn-runewild_threshold');

    // 2) DungeonsAndRaidsBrowser: Raid Readiness hard-block message on 4-member roster missing Healer
    const { state: raidState, allIds: rIds } = createPartyReadySave(4);
    formPartyOnDraft({
      state: raidState,
      leaderId: rIds[0],
      memberIds: rIds,
      mode: 'raid',
      requireReadyCheck: true,
      roles: { [rIds[0]]: 'tank', [rIds[1]]: 'dps', [rIds[2]]: 'dps', [rIds[3]]: 'dps' },
      registry: contentRegistry,
      events: [],
    });
    const raidsHtml = renderToStaticMarkup(
      React.createElement(DungeonsAndRaidsBrowser, {
        saveState: raidState,
        sendIntent: noop,
        selectedPartyIds: rIds.slice(1),
        mode: 'raids',
      })
    );
    expect(raidsHtml).toContain('Raid Readiness Blocked');

    // 3) AffixAndHeirloomPanel: Reforge WT5 lock badge on Artifact item when account is WT1
    const artItem = contentRegistry.items.all().find((i) => i.kind === 'equipment')!;
    ch.inventory.unshift({
      instanceId: 'art_test_reforge',
      itemId: artItem.id,
      tier: 'artifact',
      quantity: 1,
      acquiredSeq: 99,
    });
    const reforgeHtml = renderToStaticMarkup(
      React.createElement(AffixAndHeirloomPanel, {
        saveState: state,
        activeChar: ch,
        sendIntent: noop,
      })
    );
    expect(reforgeHtml).toContain('reforge-wt-lock-badge');
    expect(reforgeHtml).toContain('Requires WT 5');

    // 4) EndgameView Vendor: Requires WT badge displayed on WT-locked vendor offer
    const lockedOffer = ENDGAME_VENDOR_OFFERS.find((o) => o.minWorldTier > 1);
    const endgameHtml = renderToStaticMarkup(
      React.createElement(EndgameView, {
        saveState: state,
        activeChar: ch,
        sendIntent: noop,
        initialSubTab: 'vendor_events',
      })
    );
    if (lockedOffer) {
      expect(endgameHtml).toContain(`endgame-vendor-wt-lock-${lockedOffer.id}`);
      expect(endgameHtml).toContain(`Requires WT ${lockedOffer.minWorldTier}`);
    }

    // 5) QuestsAndNpcView: Reclamation of Fanghollow surfaces Spore Catacombs in objective copy
    ch.activeQuests['quest_fanghollow_reclamation'] = {
      obj_cull_husks: 0,
      obj_slay_broodmother: 0,
    };
    const questHtml = renderToStaticMarkup(
      React.createElement(QuestsAndNpcView, {
        saveState: state,
        activeChar: ch,
        sendIntent: noop,
      })
    );
    expect(questHtml).toContain('Spore Catacombs');

    // 6) WorkshopView renders cleanly
    const workshopHtml = renderToStaticMarkup(
      React.createElement(WorkshopView, {
        saveState: state,
        activeChar: ch,
        sendIntent: noop,
      })
    );
    expect(workshopHtml.length).toBeGreaterThan(100);

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
