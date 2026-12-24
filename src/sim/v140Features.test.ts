import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from './engine';
import { createInitialSaveState } from './stateFactory';
import {
  ALL_ASCENSION_MUTATOR_IDS,
  computeAscensionMutatorLpMultiplier,
  getMutatorRuntimeMultipliers,
  normalizeActiveMutators,
} from './ascensionMutators';
import {
  CROSS_CLASS_ECHO_DEFS,
  computeCrossClassEchoes,
  getMutationPointsAvailable,
  getSkillMutationBonuses,
  getSkillMutationNodes,
  unlockSkillMutationOnDraft,
} from './skillMutations';
import { advanceState } from './engine';
import { advanceStateChunkedSync } from './offlineChunker';
import { migrateSaveState } from './migrations';
import { computeCombatDerivedStats } from './combat';
import { ALL_RARITY_TIERS, RARITY_MARKERS } from '../utils/rarityMarkers';
import { shouldAllowSfxForSettings } from '../audio/soundEngine';

function makeHeroSave(seed: number) {
  let state = createInitialSaveState({ seed, skipFirstRunModal: true });
  state = dispatchIntent(state, {
    type: 'COMPLETE_FIRST_RUN_CREATION',
    name: 'AscendLead',
    raceId: 'valeri',
    classId: 'warrior',
  }).state;
  return state;
}

describe('Runewild v1.4.1 — Ascension Mutators, Skill Mutations, Echoes, Accessibility, Audio Restraint & Chunked Catch-Up', () => {
  it('toggles Ascension mutators deterministically, clamps multipliers, and migrates idempotently', () => {
    let state = makeHeroSave(14001);
    expect(computeAscensionMutatorLpMultiplier([])).toBe(1.0);

    state = dispatchIntent(state, { type: 'TOGGLE_ASCENSION_MUTATOR', mutatorId: 'ironman' }).state;
    state = dispatchIntent(state, { type: 'TOGGLE_ASCENSION_MUTATOR', mutatorId: 'frenzy' }).state;
    expect(state.account.activeAscensionMutators).toEqual(['ironman', 'frenzy']);
    expect(computeAscensionMutatorLpMultiplier(state.account.activeAscensionMutators)).toBe(1.65);

    const mults = getMutatorRuntimeMultipliers(state.account.activeAscensionMutators);
    expect(mults.playerMaxHpMult).toBe(0.85);
    expect(mults.enemyDamageMult).toBe(1.2);
    expect(mults.xpGainMult).toBe(1.15);

    const allMult = computeAscensionMutatorLpMultiplier(ALL_ASCENSION_MUTATOR_IDS);
    expect(allMult).toBeGreaterThan(1.5);
    expect(allMult).toBeLessThanOrEqual(2.5);

    // Dirty mutators & duplicate titles sanitize idempotently
    (state.account as any).activeAscensionMutators = ['frenzy', 'bogus', 'frenzy', 'ironman'];
    state.account.unlockedAscensionTitles = ['Ironbound', 'Ironbound', ''];
    const mig1 = migrateSaveState(state, contentRegistry);
    expect(mig1.ok).toBe(true);
    expect(mig1.state!.account.activeAscensionMutators).toEqual(['ironman', 'frenzy']);
    expect(mig1.state!.account.unlockedAscensionTitles).toEqual(['Ironbound']);

    const mig2 = migrateSaveState(structuredClone(mig1.state!), contentRegistry);
    expect(mig2.state).toEqual(mig1.state);
    expect(normalizeActiveMutators('bad')).toEqual([]);
  });

  it('enforces 3-tier Skill Mutation prerequisites, respec refunds, and capped Cross-Class Echoes', () => {
    let state = makeHeroSave(14002);
    const char = state.characters[state.activeCharacterId];
    const skillId = 'woodcutting';
    const nodes = getSkillMutationNodes(skillId);
    expect(nodes.length).toBe(3);
    expect(new Set(nodes.map((n) => n.id)).size).toBe(3);

    // Cannot skip Tier 1 to unlock Tier 2
    char.skills[skillId] = { level: 160, xp: 0 };
    expect(getMutationPointsAvailable(char, skillId)).toBe(6);
    expect(unlockSkillMutationOnDraft({ character: char, skillId, nodeId: nodes[1].id }).ok).toBe(
      false
    );

    // Unlock T1 -> T2 -> T3 cleanly
    state = dispatchIntent(state, {
      type: 'UNLOCK_SKILL_MUTATION',
      skillId,
      nodeId: nodes[0].id,
    }).state;
    state = dispatchIntent(state, {
      type: 'UNLOCK_SKILL_MUTATION',
      skillId,
      nodeId: nodes[1].id,
    }).state;
    state = dispatchIntent(state, {
      type: 'UNLOCK_SKILL_MUTATION',
      skillId,
      nodeId: nodes[2].id,
    }).state;

    const updatedChar = state.characters[state.activeCharacterId];
    const bonuses = getSkillMutationBonuses(updatedChar, skillId);
    expect(bonuses.unlockedCount).toBe(3);
    expect(bonuses.xpMult).toBeGreaterThan(1.1);
    expect(bonuses.yieldBonusPct).toBe(8);
    expect(getMutationPointsAvailable(updatedChar, skillId)).toBe(0);

    // Respec refunds 100% of points
    state = dispatchIntent(state, { type: 'RESPEC_SKILL_MUTATIONS', skillId }).state;
    expect(
      getMutationPointsAvailable(state.characters[state.activeCharacterId], skillId)
    ).toBe(6);

    // Cross-Class Echoes unlock at class/account Lv 25 and reflect in combat derived stats
    const baseStats = computeCombatDerivedStats(
      state.characters[state.activeCharacterId],
      contentRegistry
    );
    state.characters[state.activeCharacterId].classLevels.warrior = { level: 25, xp: 0 };
    state.account.accountLevel = 25;
    const echoes = computeCrossClassEchoes(state);
    expect(echoes.maxHpPct).toBe(4);
    expect(echoes.allXpPct).toBe(5);
    expect(echoes.totalUnlocked).toBeGreaterThanOrEqual(2);
    expect(echoes.maxHpPct).toBeLessThanOrEqual(
      CROSS_CLASS_ECHO_DEFS.find((d) => d.stat === 'maxHpPct')!.capPct
    );
    const boostedStats = computeCombatDerivedStats(
      state.characters[state.activeCharacterId],
      contentRegistry,
      { echoes }
    );
    expect(boostedStats.maxHp).toBeGreaterThan(baseStats.maxHp);
  });

  it('provides distinct colorblind markers for all 7 rarities and enforces audio restraint at 20x / reduced motion', () => {
    const symbols = ALL_RARITY_TIERS.map((t) => RARITY_MARKERS[t].symbol);
    expect(symbols.length).toBe(7);
    expect(new Set(symbols).size).toBe(7);

    // 20x speed suppresses noisy combat/loot/craft cues, allows major cues with extended cooldown
    expect(
      shouldAllowSfxForSettings('combat_hit', {
        audioEnabled: true,
        masterVolume: 1,
        sfxVolume: 1,
        simSpeedMultiplier: 20,
      }).allowed
    ).toBe(false);
    expect(
      shouldAllowSfxForSettings('loot_drop', {
        audioEnabled: true,
        masterVolume: 1,
        sfxVolume: 1,
        simSpeedMultiplier: 20,
      }).allowed
    ).toBe(false);
    const majorAt20x = shouldAllowSfxForSettings('level_up', {
      audioEnabled: true,
      masterVolume: 1,
      sfxVolume: 1,
      simSpeedMultiplier: 20,
    });
    expect(majorAt20x.allowed).toBe(true);
    expect(majorAt20x.cooldownMs).toBeGreaterThanOrEqual(1000);

    // Reduced motion suppresses combat spam
    expect(
      shouldAllowSfxForSettings('combat_crit', {
        audioEnabled: true,
        masterVolume: 1,
        sfxVolume: 1,
        reducedMotion: true,
      }).allowed
    ).toBe(false);

    // Muted blocks everything
    expect(
      shouldAllowSfxForSettings('level_up', {
        audioEnabled: false,
        masterVolume: 1,
        sfxVolume: 1,
      }).allowed
    ).toBe(false);
  });

  it('preserves exact bit-for-bit tick parity in chunked offline catch-up', () => {
    const base = makeHeroSave(14004);
    const gatherAct =
      contentRegistry.actions.all().find((a) => a.inputs.length === 0 && a.levelReq <= 1) ??
      contentRegistry.actions.all()[0];
    const startRes = dispatchIntent(base, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: gatherAct.id,
    });
    const init = startRes.state;
    const totalTicks = 2_400; // 4 minutes

    const single = advanceState(structuredClone(init), totalTicks, contentRegistry, {
      isOffline: true,
    });
    const chunked = advanceStateChunkedSync(structuredClone(init), totalTicks, contentRegistry, {
      isOffline: true,
      chunkSize: 333, // intentionally uneven chunk size
    });

    expect(chunked.chunksRun).toBe(Math.ceil(totalTicks / 333));
    expect(chunked.state.totalTicks).toBe(single.state.totalTicks);
    expect(chunked.state.rngState).toEqual(single.state.rngState);
    expect(chunked.state.characters[chunked.state.activeCharacterId]).toEqual(
      single.state.characters[single.state.activeCharacterId]
    );
  });
});
