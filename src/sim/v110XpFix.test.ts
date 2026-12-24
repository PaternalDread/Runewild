import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import manifestLock from '../content/id-manifest.lock.json';
import { LEGACY_UPGRADES } from '../content/endgame';
import { contentRegistry } from '../registry/contentRegistry';
import { APP_VERSION } from '../components/UpdatesPanel';
import { dispatchIntent } from './engine';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { V100_VERSION } from './v100Formulas';
import { migrateSaveState } from './migrations';
import { computeSkillBonuses, createActionSnapshot, resolveSnapshotCycleFast } from './skills';
import { applyBatchedOfflineCombatEpochs } from './combat';
import { computeRebirthPreview, getWorldTierDef } from './endgame';
import { completeQuestOnDraft } from './quests';
import {
  LEGACY_XP_BOOST_MAX_RANK,
  LEGACY_XP_BOOST_PCT_PER_RANK,
  MAX_LEVEL,
  MAX_SINGLE_LEVEL_XP,
  XP_STEP_RATE_BAND_101_200,
  XP_STEP_RATE_BAND_201_400,
  XP_STEP_RATE_BAND_401_500,
  applyXpGain,
  computeLegacyUpgradeXpMult,
  computeRebirthPrestigeXpMult,
  computeTotalXpWithMultipliers,
  totalXpToReachLevel,
  xpForLevel,
} from './xp';

describe('v1.1.0 Pre-Release XP Curve, Multiplier Parity, Speed Clamp & T12 Coverage', () => {
  it('1. maintains strict 1.1.0 version parity across all surfaces', () => {
    expect(pkg.version).toBe('1.4.1');
    expect(APP_VERSION).toBe('1.4.1');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.1');
    expect(V100_VERSION).toBe('1.4.1');
    expect(manifestLock.contentVersion).toBe('1.4.1');
  });

  it('2. smooth piecewise XP curve removes 1.2x+ cliffs, eliminates exp=2.2 outliers, avoids 1e14 saturation, and preserves Lv 1-100', () => {
    const core = contentRegistry.skills.get('woodcutting')!.xpCurve;

    // Preserves Lv 1..100 classic exponential feel exactly
    expect(xpForLevel(1, core)).toBe(80);
    expect(xpForLevel(10, core)).toBe(221);
    expect(xpForLevel(50, core)).toBe(20643);
    expect(xpForLevel(100, core)).toBe(5965876);
    expect(totalXpToReachLevel(100, core)).toBe(49714919);

    // Smooth piecewise constants
    expect(XP_STEP_RATE_BAND_101_200).toBe(1.032);
    expect(XP_STEP_RATE_BAND_201_400).toBe(1.018);
    expect(XP_STEP_RATE_BAND_401_500).toBe(1.012);

    // Zero exp>=2.0 outliers across all 150 skills
    const skills = contentRegistry.skills.all();
    expect(skills.length).toBe(150);
    for (const sk of skills) {
      expect(sk.xpCurve.softCapExponent).toBeLessThan(2.0);
      expect(sk.xpCurve.softCapExponent).toBe(1.35);

      // Monotonicity, no >=1.2x step ratio anywhere Lv 1..499, and strictly below 1e14 cap
      for (let lv = 1; lv < MAX_LEVEL; lv++) {
        const cur = xpForLevel(lv, sk.xpCurve);
        const nxt = xpForLevel(lv + 1, sk.xpCurve);
        expect(nxt).toBeGreaterThanOrEqual(cur);
        expect(nxt).toBeLessThan(MAX_SINGLE_LEVEL_XP);
        expect(nxt / cur).toBeLessThan(1.2);
      }
      expect(xpForLevel(MAX_LEVEL, sk.xpCurve)).toBeLessThan(MAX_SINGLE_LEVEL_XP);
    }

    // Check classes also avoid premature 1e14 saturation and >=1.2x cliffs
    for (const cl of contentRegistry.classes.all()) {
      for (let lv = 100; lv < MAX_LEVEL; lv++) {
        const cur = xpForLevel(lv, cl.xpCurve);
        const nxt = xpForLevel(lv + 1, cl.xpCurve);
        expect(nxt).toBeGreaterThanOrEqual(cur);
        expect(nxt).toBeLessThan(MAX_SINGLE_LEVEL_XP);
        expect(nxt / cur).toBeLessThan(1.2);
      }
    }

    // Lv 500 hard cap intact
    const capped = applyXpGain({ level: MAX_LEVEL, xp: 0 }, 999999999, core);
    expect(capped.next.level).toBe(MAX_LEVEL);
    expect(capped.next.xp).toBe(0);
    expect(capped.leveledUp).toBe(false);
  });

  it('3. reconciles computeLegacyUpgradeXpMult directly with LEGACY_UPGRADES (+8%/rank, maxRank 10) and wires Rebirth prestige + multiplicative stacking across skills and quests', () => {
    const legDef = LEGACY_UPGRADES.find((u) => u.id === 'leg_xp_boost')!;
    expect(LEGACY_XP_BOOST_PCT_PER_RANK).toBe(legDef.effectPerRank.xpPct);
    expect(LEGACY_XP_BOOST_MAX_RANK).toBe(legDef.maxRank);
    expect(computeLegacyUpgradeXpMult({ leg_xp_boost: 0 })).toBe(1.0);
    expect(computeLegacyUpgradeXpMult({ leg_xp_boost: 3 })).toBe(1.24);
    expect(computeLegacyUpgradeXpMult({ leg_xp_boost: 10 })).toBe(1.8);
    expect(computeLegacyUpgradeXpMult({ leg_xp_boost: 99 })).toBe(1.8); // clamped to maxRank 10

    expect(computeRebirthPrestigeXpMult(0)).toBe(1.0);
    expect(computeRebirthPrestigeXpMult(2)).toBe(1.4);
    expect(computeRebirthPrestigeXpMult(5)).toBe(2.0);
    expect(computeRebirthPrestigeXpMult(99)).toBe(2.0); // hard cap at P5

    // Verify skill bonuses apply legacyMult * rebirthMult multiplicatively without double-counting
    const state = createInitialSaveState({ seed: 110991, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    const baseBonuses = computeSkillBonuses(
      ch,
      state.account,
      { skillId: 'woodcutting', masteryId: 'mast_chop_birch' },
      contentRegistry
    );
    state.account.legacyUpgrades = { leg_xp_boost: 5 }; // 1.4x
    state.account.accountPrestigeCount = 5; // 2.0x
    const boostedBonuses = computeSkillBonuses(
      ch,
      state.account,
      { skillId: 'woodcutting', masteryId: 'mast_chop_birch' },
      contentRegistry
    );
    const expectedMult = (1 + baseBonuses.xpPct / 100) * 1.4 * 2.0;
    const actualMult = 1 + boostedBonuses.xpPct / 100;
    expect(actualMult).toBeCloseTo(expectedMult, 3);

    // Verify snapshot cycle resolution wires Rebirth & Legacy multipliers to BOTH skill XP and mastery XP
    const act = contentRegistry.actions.get('act_chop_birch')!;
    const snap = createActionSnapshot(act, act.durationTicks, 0, contentRegistry);
    const cycleRes = resolveSnapshotCycleFast(
      snap,
      ch,
      state.account,
      state,
      [1, 2, 3, 4],
      contentRegistry,
      [],
      false,
      1,
      false
    );
    expect(cycleRes.masteryXpGained).toBe(
      computeTotalXpWithMultipliers(act.masteryXp, 1.4, 2.0)
    );
    expect(cycleRes.xpGained).toBeGreaterThanOrEqual(
      computeTotalXpWithMultipliers(act.xp, 1.4, 2.0)
    );

    // Verify quest turn-in applies legacy/rebirth multipliers and grants Account XP
    const quest = contentRegistry.quests.all().find((q) => q.rewards.xp.length > 0 && q.rewards.items.length === 0)
      ?? contentRegistry.quests.all().find((q) => q.rewards.xp.length > 0)!;
    const qState = createInitialSaveState({ seed: 110992, skipFirstRunModal: true });
    const qChar = qState.characters[qState.activeCharacterId];
    const baseAccLv = qState.account.accountLevel ?? 1;
    const baseAccXp = qState.account.accountXp ?? 0;
    qState.account.legacyUpgrades = { leg_xp_boost: 5 }; // 1.4x
    qState.account.accountPrestigeCount = 5; // 2.0x
    const qId = quest.id;
    qChar.activeQuests[qId] = Object.fromEntries(
      quest.objectives.map((o) => [o.id, o.requiredCount])
    );
    const firstReward = quest.rewards.xp[0];
    const beforeSkillTotal =
      totalXpToReachLevel(
        qChar.skills[firstReward.skillId]?.level ?? 1,
        contentRegistry.skills.get(firstReward.skillId)!.xpCurve
      ) + (qChar.skills[firstReward.skillId]?.xp ?? 0);
    const ok = completeQuestOnDraft({
      state: qState,
      character: qChar,
      questId: qId,
      registry: contentRegistry,
      events: [],
    });
    expect(ok).toBe(true);
    const afterSkillTotal =
      totalXpToReachLevel(
        qChar.skills[firstReward.skillId]?.level ?? 1,
        contentRegistry.skills.get(firstReward.skillId)!.xpCurve
      ) + (qChar.skills[firstReward.skillId]?.xp ?? 0);
    expect(afterSkillTotal - beforeSkillTotal).toBe(
      computeTotalXpWithMultipliers(firstReward.amount, 1.4, 2.0)
    );
    expect(
      (qState.account.accountLevel ?? 1) > baseAccLv || (qState.account.accountXp ?? 0) > baseAccXp
    ).toBe(true);
  });

  it('4. restores WT XP mult (up to 10.5x), account/legacy/rebirth multipliers, and Account XP parity in batched offline combat', () => {
    const baseState = createInitialSaveState({ seed: 110993, skipFirstRunModal: true });
    const boostedState = createInitialSaveState({ seed: 110993, skipFirstRunModal: true });
    const enemy = contentRegistry.enemies.all().find((e) => e.xpReward >= 20)!;
    const region = contentRegistry.regions.all()[0];

    for (const s of [baseState, boostedState]) {
      const ch = s.characters[s.activeCharacterId];
      ch.combatState = {
        regionId: region.id,
        enemyId: enemy.id,
        enemyHp: enemy.maxHp,
        enemyMaxHp: enemy.maxHp,
        enemyShield: 0,
        enemyAttackProgressTicks: 0,
        enemyAbilityCooldowns: {},
        enemyStatuses: [],
        activeBossPhaseIndex: 0,
        playerAttackProgressTicks: 0,
        playerShield: 0,
        playerStatuses: [],
        abilityCooldowns: {},
        resourceTickProgress: 0,
        autoAttackEnabled: true,
        queuedAbilityId: null,
        kills: 0,
        deaths: 0,
        summaryLog: [],
      };
    }

    boostedState.account.activeWorldTier = 10; // 10.5x
    boostedState.account.highestWorldTierUnlocked = 10;
    boostedState.account.legacyUpgrades = { leg_xp_boost: 5 }; // 1.4x
    boostedState.account.accountPrestigeCount = 5; // 2.0x
    expect(getWorldTierDef(10).xpMult).toBe(10.5);

    applyBatchedOfflineCombatEpochs({
      state: baseState,
      character: baseState.characters[baseState.activeCharacterId],
      killsInEpoch: 1,
      extraEpochs: 5,
      rng: [11, 22, 33, 44],
      registry: contentRegistry,
      events: [],
      currentTick: 1000,
    });
    applyBatchedOfflineCombatEpochs({
      state: boostedState,
      character: boostedState.characters[boostedState.activeCharacterId],
      killsInEpoch: 1,
      extraEpochs: 5,
      rng: [11, 22, 33, 44],
      registry: contentRegistry,
      events: [],
      currentTick: 1000,
    });

    const bChar = baseState.characters[baseState.activeCharacterId];
    const hChar = boostedState.characters[boostedState.activeCharacterId];
    const atkCurve = contentRegistry.skills.get('attack')!.xpCurve;
    const baseAtkXp = totalXpToReachLevel(bChar.skills.attack.level, atkCurve) + bChar.skills.attack.xp;
    const highAtkXp = totalXpToReachLevel(hChar.skills.attack.level, atkCurve) + hChar.skills.attack.xp;

    // 10.5 * 1.4 * 2.0 = 29.4x expected ratio
    expect(highAtkXp / Math.max(1, baseAtkXp)).toBeGreaterThan(25);
    expect(boostedState.account.accountLevel ?? 1).toBeGreaterThan(
      baseState.account.accountLevel ?? 1
    );
  });

  it('5. unifies simSpeedMultiplier clamping to 1..20 across SET_SIM_SPEED and migrations', () => {
    let state = createInitialSaveState({ seed: 110994, skipFirstRunModal: true });
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 50 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(20);
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 0 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(1);
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 20 }).state;
    expect(state.settings.simSpeedMultiplier).toBe(20);

    const forged = structuredClone(state);
    forged.settings.simSpeedMultiplier = 50;
    const migrated = migrateSaveState(forged);
    expect(migrated.ok).toBe(true);
    expect(migrated.state?.settings.simSpeedMultiplier).toBe(20);
  });

  it('6. provides >=200k/hr base XP/hr content ceiling across ALL 150 skills and keeps Rebirth projected LP strictly 0 when ineligible', () => {
    const maxBySkill = new Map<string, number>();
    for (const sk of contentRegistry.skills.all()) maxBySkill.set(sk.id, 0);
    for (const a of contentRegistry.actions.all()) {
      const r = (a.xp * 36000) / Math.max(10, a.durationTicks);
      if (r > (maxBySkill.get(a.skillId) ?? 0)) maxBySkill.set(a.skillId, r);
    }
    for (const rc of contentRegistry.recipes.all()) {
      const r = (rc.xp * 36000) / Math.max(10, rc.durationTicks);
      if (r > (maxBySkill.get(rc.skillId) ?? 0)) maxBySkill.set(rc.skillId, r);
    }
    expect(maxBySkill.size).toBe(150);
    for (const [, rate] of maxBySkill.entries()) {
      expect(rate).toBeGreaterThanOrEqual(200_000);
    }

    // Fresh save Rebirth preview strictly reports 0 projected LP
    const fresh = createInitialSaveState({ seed: 110995, skipFirstRunModal: true });
    for (const tier of [1, 2, 3] as const) {
      const prev = computeRebirthPreview(fresh, tier, contentRegistry);
      expect(prev.eligible).toBe(false);
      expect(prev.totalLp).toBe(0);
    }

    // New piecewise curve makes Lv 500 cum drastically lower than old 7.51e15 (~1.22e12)
    const core = contentRegistry.skills.get('woodcutting')!.xpCurve;
    expect(totalXpToReachLevel(500, core)).toBeLessThan(2e12);
  });
});
