import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { createInitialSaveState, CURRENT_CONTENT_VERSION } from './stateFactory';
import { dispatchIntent } from './engine';
import { computeCharacterDerivedStats } from './inventory';
import { computeSkillBonuses } from './skills';
import { performRebirthOnDraft } from './endgame';
import {
  SAVE_MIGRATION_TARGET_VERSION,
  V110_PART4_MIGRATION_STEPS,
  computeSaveChecksum,
  runV110MigrationPipelineInPlace,
} from './migrations';
import {
  TALENT_ACTIVE_ABILITY_SLOT_CAP,
  TALENT_GRID_COLS,
  TALENT_GRID_ROWS,
  TALENT_POINTS_PER_ROW,
  V103_TREE3_TAG_FALLBACKS,
  allocateTalentPointOnDraft,
  canAllocateTalentNode,
  getClassTalentTrees,
  getCombatPoints,
  getMasteryPoints,
  getTalentPoolSummary,
  isTalentNodeSubclassUnlocked,
  reconcileTalentsOnSubclassSwapInPlace,
  resolveTree3DynamicScopes,
  saveTalentBlueprintOnDraft,
} from './talents';
import { TalentsPanel } from '../components/TalentsPanel';
import { DevToolsPanel } from '../components/DevToolsPanel';
import { APP_VERSION } from '../components/UpdatesPanel';
import { V100_VERSION } from './v100Formulas';
import packageJson from '../../package.json';
import manifestLock from '../content/id-manifest.lock.json';

describe('Runewild v1.1.0 — Part 4 of 6: Lv500 3-Tree Talents, Point Math, Blueprints, Respecs & Dev Sandbox', () => {
  it('verifies exact Combat & Mastery talent point math anchors across Lv1–500', () => {
    expect(getCombatPoints(1)).toBe(0);
    expect(getCombatPoints(2)).toBe(1);
    expect(getCombatPoints(100)).toBe(51);
    expect(getCombatPoints(200)).toBe(85);
    expect(getCombatPoints(300)).toBe(119);
    expect(getCombatPoints(500)).toBe(160);

    expect(getMasteryPoints(1)).toBe(0);
    expect(getMasteryPoints(10)).toBe(1);
    expect(getMasteryPoints(100)).toBe(12);
    expect(getMasteryPoints(300)).toBe(36);
    expect(getMasteryPoints(400)).toBe(48);
    expect(getMasteryPoints(500)).toBe(60);

    // Strictly monotonic and bounded across Lv 1..500
    for (let lv = 2; lv <= 500; lv++) {
      expect(getCombatPoints(lv)).toBeGreaterThanOrEqual(getCombatPoints(lv - 1));
      expect(getMasteryPoints(lv)).toBeGreaterThanOrEqual(getMasteryPoints(lv - 1));
    }
    expect(getCombatPoints(0)).toBe(0);
    expect(getCombatPoints(999)).toBe(160);
    expect(getMasteryPoints(999)).toBe(60);
  });

  it('generates 3 trees (10x4 grid) for all 20 base classes with valid node caps and synergy-only tags', () => {
    const allClasses = contentRegistry.classes.all();
    expect(allClasses.length).toBe(20);

    for (const cls of allClasses) {
      const trees = getClassTalentTrees(cls.id, contentRegistry);
      expect(trees.length).toBe(3);
      expect(trees.map((t) => t.slot)).toEqual(['tree1', 'tree2', 'tree3']);
      expect(trees[0].pool).toBe('combat');
      expect(trees[1].pool).toBe('combat');
      expect(trees[2].pool).toBe('mastery');
      expect(trees[0].subclassId).toBe(cls.subclasses[0].id);
      expect(trees[1].subclassId).toBe(cls.subclasses[1].id);

      for (const tree of trees) {
        expect(tree.rows).toBe(TALENT_GRID_ROWS);
        expect(tree.cols).toBe(TALENT_GRID_COLS);
        expect(tree.nodes.length).toBe(40);
        const totalCap = tree.nodes.reduce((sum, n) => sum + n.maxRanks, 0);
        expect(totalCap).toBeGreaterThanOrEqual(160);

        for (const node of tree.nodes) {
          expect(node.requiredTreePoints).toBe((node.row - 1) * TALENT_POINTS_PER_ROW);
          if (node.kind === 'standard') expect(node.maxRanks).toBe(5);
          else if (node.kind === 'notable') expect(node.maxRanks).toBe(3);
          else if (node.kind === 'keystone') expect(node.maxRanks).toBe(1);
          expect(node.synergyTags.includes('synergy_only')).toBe(true);
        }
      }
    }
  });

  it('enforces strictly in-tree row gates (5 pts/row, Row 10 = 45 pts), zero cross-tree prereqs, and 4 active ability slot cap', () => {
    let state = createInitialSaveState({ seed: 4101, classId: 'warrior' });
    state = dispatchIntent(state, { type: 'DEV_SET_CLASS_LEVEL', level: 500 }).state;
    const ch = state.characters[state.activeCharacterId];
    // Confirm naked character can allocate regardless of weapon/armor tags (synergy-only)
    expect(Object.keys(ch.equipment).length).toBe(0);

    const trees = getClassTalentTrees('warrior', contentRegistry);
    const t1 = trees[0];
    const t2 = trees[1];
    const t1Row2 = t1.nodes.find((n) => n.row === 2 && n.col === 1)!;
    const t1Row10 = t1.nodes.find((n) => n.row === 10 && n.col === 2)!;
    const t2Row2 = t2.nodes.find((n) => n.row === 2 && n.col === 1)!;

    // Row 2 blocked at 0 spent
    expect(canAllocateTalentNode({ character: ch, nodeId: t1Row2.id }).ok).toBe(false);

    // Spend 45 points in Tree 1 (rows 1..3 = 9 standard nodes * 5 = 45)
    const first9 = t1.nodes.filter((n) => n.row <= 3).slice(0, 9);
    for (const n of first9) {
      state = dispatchIntent(state, { type: 'ALLOCATE_TALENT_POINT', nodeId: n.id, ranks: 5 }).state;
    }

    const chAfter45 = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(chAfter45).tree1Spent).toBe(45);
    // Row 10 in Tree 1 is now unlocked (45 spent strictly in Tree 1)
    expect(canAllocateTalentNode({ character: chAfter45, nodeId: t1Row10.id }).ok).toBe(true);
    // Row 2 in Tree 2 is STILL locked because cross-tree totals never unlock another tree!
    expect(canAllocateTalentNode({ character: chAfter45, nodeId: t2Row2.id }).ok).toBe(false);

    // Allocate Row 10 keystone in Tree 1
    state = dispatchIntent(state, { type: 'ALLOCATE_TALENT_POINT', nodeId: t1Row10.id, ranks: 1 }).state;
    const chWithKeystone = state.characters[state.activeCharacterId];
    expect(chWithKeystone.talents!.activeByLoadout.combat[t1Row10.id]).toBe(1);

    // Removing a Row 1 point while Row 10 depends on 45 below is blocked
    const beforeDealloc = state;
    const deallocRes = dispatchIntent(state, {
      type: 'DEALLOCATE_TALENT_POINT',
      nodeId: first9[0].id,
    });
    expect(deallocRes.events.length).toBe(0);
    expect(deallocRes.state).toBe(beforeDealloc);

    // Active ability slots remain strictly 4
    expect(chWithKeystone.slottedAbilityIds.length).toBe(TALENT_ACTIVE_ABILITY_SLOT_CAP);
  });

  it('resolves Tree 3 dynamically from live ContentRegistry across all 5 domains + v1.0.3 fallbacks and applies skill bonuses', () => {
    const scopes = resolveTree3DynamicScopes(contentRegistry);
    expect(scopes.guile_trade.skillIds.length).toBeGreaterThan(0);
    expect(scopes.lore_exploration.skillIds.length).toBeGreaterThan(0);
    expect(scopes.science_medicine.skillIds.length).toBeGreaterThan(0);
    expect(scopes.crafting_gathering.skillIds.length).toBeGreaterThan(0);
    expect(scopes.combat_utility.skillIds.length).toBeGreaterThan(0);
    expect(scopes.guile_trade.usedFallbackTags).toBe(false);

    // Verify v1.0.3 tag fallback when registry has empty skills
    const emptyRegistry = {
      skills: { all: () => [], get: () => undefined },
    } as unknown as ContentRegistry;
    const fallbackScopes = resolveTree3DynamicScopes(emptyRegistry);
    for (const key of Object.keys(V103_TREE3_TAG_FALLBACKS) as (keyof typeof V103_TREE3_TAG_FALLBACKS)[]) {
      expect(fallbackScopes[key].usedFallbackTags).toBe(true);
      expect(fallbackScopes[key].matchedTags.length).toBeGreaterThan(0);
    }

    // Verify Tree 3 talents boost live skill bonuses
    let state = createInitialSaveState({ seed: 4102, classId: 'ranger' });
    const baseMining = computeSkillBonuses(
      state.characters[state.activeCharacterId],
      state.account,
      { skillId: 'mining', masteryId: 'mastery_mining' },
      contentRegistry
    );
    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'full_mastery' }).state;
    const boostedMining = computeSkillBonuses(
      state.characters[state.activeCharacterId],
      state.account,
      { skillId: 'mining', masteryId: 'mastery_mining' },
      contentRegistry
    );
    expect(boostedMining.xpPct).toBeGreaterThan(baseMining.xpPct);
    expect(boostedMining.speedPct).toBeGreaterThan(baseMining.speedPct);
    expect(boostedMining.yieldPct).toBeGreaterThan(baseMining.yieldPct);
    expect(boostedMining.racialQsBonus).toBeGreaterThan(baseMining.racialQsBonus);
  });

  it('supports pre-allocation before Subclass A (Lv20) / B (Lv40) unlock and preserves points across free subclass swaps', () => {
    let state = createInitialSaveState({ seed: 4103, classId: 'warrior' });
    // Class Lv 10 => 5 Combat points, below Subclass A Lv 20 & Subclass B Lv 40
    state = dispatchIntent(state, { type: 'DEV_SET_CLASS_LEVEL', level: 10 }).state;
    const trees = getClassTalentTrees('warrior', contentRegistry);
    const subANode = trees[0].nodes[0];
    const subBNode = trees[1].nodes[0];

    // Pre-allocate 3 pts in Tree 1 and 2 pts in Tree 2
    state = dispatchIntent(state, { type: 'ALLOCATE_TALENT_POINT', nodeId: subANode.id, ranks: 3 }).state;
    state = dispatchIntent(state, { type: 'ALLOCATE_TALENT_POINT', nodeId: subBNode.id, ranks: 2 }).state;
    const chLv10 = state.characters[state.activeCharacterId];
    expect(chLv10.talents!.activeByLoadout.combat[subANode.id]).toBe(3);
    expect(chLv10.talents!.activeByLoadout.combat[subBNode.id]).toBe(2);
    expect(isTalentNodeSubclassUnlocked(subANode, chLv10, contentRegistry)).toBe(false);
    expect(isTalentNodeSubclassUnlocked(subBNode, chLv10, contentRegistry)).toBe(false);

    // Attempting to select Subclass A at Lv 10 is still locked
    const classDef = contentRegistry.classes.get('warrior')!;
    const subResLv10 = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: classDef.subclasses[0].id,
    });
    expect(subResLv10.events.length).toBe(0);
    expect(subResLv10.state.characters[state.activeCharacterId].subclassId).toBeUndefined();

    // Level to 40 -> both subclasses unlock, pre-allocated points are KEPT and now active!
    const statsLv10 = computeCharacterDerivedStats(chLv10, contentRegistry);
    state = dispatchIntent(state, { type: 'DEV_SET_CLASS_LEVEL', level: 40 }).state;
    const chLv40 = state.characters[state.activeCharacterId];
    expect(chLv40.talents!.activeByLoadout.combat[subANode.id]).toBe(3);
    expect(chLv40.talents!.activeByLoadout.combat[subBNode.id]).toBe(2);
    expect(isTalentNodeSubclassUnlocked(subANode, chLv40, contentRegistry)).toBe(true);
    expect(isTalentNodeSubclassUnlocked(subBNode, chLv40, contentRegistry)).toBe(true);
    const statsLv40 = computeCharacterDerivedStats(chLv40, contentRegistry);
    expect(statsLv40.effectiveAttackPower + statsLv40.maxHp).toBeGreaterThan(
      statsLv10.effectiveAttackPower + statsLv10.maxHp
    );

    // Free subclass swap Subclass A <-> Subclass B preserves spent points
    state = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: classDef.subclasses[0].id,
    }).state;
    state = dispatchIntent(state, {
      type: 'SELECT_SUBCLASS',
      subclassId: classDef.subclasses[1].id,
    }).state;
    const chSwapped = state.characters[state.activeCharacterId];
    expect(chSwapped.subclassId).toBe(classDef.subclasses[1].id);
    expect(chSwapped.talents!.activeByLoadout.combat[subANode.id]).toBe(3);
    expect(chSwapped.talents!.activeByLoadout.combat[subBNode.id]).toBe(2);

    // If a subclass swap has a differing tree layout, compatible nodes stay & incompatible move to preserved generic pool
    const validOnlySubA = new Set<string>([subANode.id]);
    const rec = reconcileTalentsOnSubclassSwapInPlace({
      character: chSwapped,
      registry: contentRegistry,
      validNodeIdsOverride: validOnlySubA,
    });
    expect(rec.keptPoints).toBe(3);
    expect(rec.preservedGenericCombat).toBe(2);
    expect(chSwapped.talents!.activeByLoadout.combat[subANode.id]).toBe(3);
    expect(chSwapped.talents!.activeByLoadout.combat[subBNode.id]).toBeUndefined();
    expect(chSwapped.talents!.preservedGenericByLoadout!.combat.combat).toBe(2);

    // Redistributing consumes preserved generic points cleanly
    const redist = allocateTalentPointOnDraft({
      character: chSwapped,
      nodeId: subANode.id,
      ranks: 2,
      loadout: 'combat',
      registry: contentRegistry,
    });
    expect(redist.ok).toBe(true);
    expect(redist.ranksAdded).toBe(2);
    expect(chSwapped.talents!.preservedGenericByLoadout!.combat.combat).toBe(0);
    expect(chSwapped.talents!.activeByLoadout.combat[subANode.id]).toBe(5);
  });

  it('enforces Reset vs Clear Blueprint rules, overwrite warning, auto-save on close, loadout binding, and Rebirth auto-apply', () => {
    let state = createInitialSaveState({ seed: 4104, classId: 'mage' });
    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'hybrid_80_80' }).state;
    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'full_mastery' }).state;

    // Save Rebirth Blueprint for Combat loadout
    state = dispatchIntent(state, { type: 'SAVE_TALENT_BLUEPRINT', loadout: 'combat' }).state;
    let ch = state.characters[state.activeCharacterId];
    expect(ch.talents!.rebirthBlueprints.combat).toBeDefined();
    const bpBeforeOverwrite = { ...ch.talents!.rebirthBlueprints.combat!.nodes };

    // Attempting to save again without confirmOverwrite fails with explicit warning
    const overwriteCheck = saveTalentBlueprintOnDraft({
      character: ch,
      loadout: 'combat',
      confirmOverwrite: false,
    });
    expect(overwriteCheck.ok).toBe(false);
    expect(overwriteCheck.needsOverwriteConfirm).toBe(true);
    expect(overwriteCheck.warning).toMatch(/already exists/i);

    // Manual Reset clears ONLY active points — Rebirth Blueprint stays intact!
    state = dispatchIntent(state, { type: 'RESET_TALENTS', loadout: 'combat' }).state;
    ch = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(ch, 'combat').combatSpent).toBe(0);
    expect(getTalentPoolSummary(ch, 'combat').masterySpent).toBe(0);
    expect(ch.talents!.rebirthBlueprints.combat?.nodes).toEqual(bpBeforeOverwrite);

    // Auto-save on panel close NEVER overwrites an existing Rebirth Blueprint
    state = dispatchIntent(state, { type: 'AUTO_SAVE_TALENTS_ON_CLOSE', loadout: 'combat' }).state;
    ch = state.characters[state.activeCharacterId];
    expect(ch.talents!.lastAutoSavedByLoadout?.combat).toBeDefined();
    expect(ch.talents!.rebirthBlueprints.combat?.nodes).toEqual(bpBeforeOverwrite);

    // Manual Apply Blueprint restores full 160 Combat + 60 Mastery points on same character
    state = dispatchIntent(state, { type: 'APPLY_TALENT_BLUEPRINT', loadout: 'combat' }).state;
    ch = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(ch, 'combat').combatSpent).toBe(160);
    expect(getTalentPoolSummary(ch, 'combat').masterySpent).toBe(60);

    // Combat vs Lifeskill loadout binding: switch to Lifeskill and build a distinct allocation
    state = dispatchIntent(state, { type: 'SET_ACTIVE_LOADOUT', domain: 'lifeskill' }).state;
    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'full_mastery' }).state;
    ch = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(ch, 'lifeskill').combatSpent).toBe(0);
    expect(getTalentPoolSummary(ch, 'lifeskill').masterySpent).toBe(60);
    expect(getTalentPoolSummary(ch, 'combat').combatSpent).toBe(160);

    // Switch back to Combat -> Combat allocation is active again
    state = dispatchIntent(state, { type: 'SET_ACTIVE_LOADOUT', domain: 'combat' }).state;
    ch = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(ch).combatSpent).toBe(160);

    // Rebirth preserves Blueprint and auto-applies as class levels are re-earned!
    state.account.accountLevel = 250;
    for (const sk of contentRegistry.skills.all()) {
      ch.skills[sk.id] = { level: 120, xp: 0 };
    }
    const rebirthRes = performRebirthOnDraft({
      state,
      tier: 1,
      registry: contentRegistry,
      events: [],
    });
    expect(rebirthRes.ok).toBe(true);
    const chPostRebirth = state.characters[state.activeCharacterId];
    expect(chPostRebirth.classLevels[chPostRebirth.classId].level).toBe(1);
    expect(chPostRebirth.talents!.rebirthBlueprints.combat?.nodes).toEqual(bpBeforeOverwrite);
    expect(chPostRebirth.talents!.pendingRebirthAutoApply?.combat).toBe(true);

    // Leveling back up to Lv 500 automatically applies the saved Rebirth Blueprint!
    state = dispatchIntent(state, { type: 'DEV_SET_CLASS_LEVEL', level: 500 }).state;
    const chReleveled = state.characters[state.activeCharacterId];
    expect(getTalentPoolSummary(chReleveled, 'combat').combatSpent).toBe(160);
    expect(getTalentPoolSummary(chReleveled, 'combat').masterySpent).toBe(60);

    // Explicit Clear Blueprint removes it
    state = dispatchIntent(state, { type: 'CLEAR_TALENT_BLUEPRINT', loadout: 'combat' }).state;
    expect(state.characters[state.activeCharacterId].talents!.rebirthBlueprints.combat).toBeUndefined();
  });

  it('executes all 5 Dev Sandbox presets accurately (Max Subclass A, Max Subclass B, Hybrid 80/80, Full Mastery, Reset All)', () => {
    let state = createInitialSaveState({ seed: 4105, classId: 'paladin' });

    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'max_sub_a' }).state;
    let sum = getTalentPoolSummary(state.characters[state.activeCharacterId]);
    expect(sum.tree1Spent).toBe(160);
    expect(sum.tree2Spent).toBe(0);
    expect(sum.combatSpent).toBe(160);

    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'max_sub_b' }).state;
    sum = getTalentPoolSummary(state.characters[state.activeCharacterId]);
    expect(sum.tree1Spent).toBe(0);
    expect(sum.tree2Spent).toBe(160);
    expect(sum.combatSpent).toBe(160);

    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'hybrid_80_80' }).state;
    sum = getTalentPoolSummary(state.characters[state.activeCharacterId]);
    expect(sum.tree1Spent).toBe(80);
    expect(sum.tree2Spent).toBe(80);
    expect(sum.combatSpent).toBe(160);

    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'full_mastery' }).state;
    sum = getTalentPoolSummary(state.characters[state.activeCharacterId]);
    expect(sum.tree3Spent).toBe(60);
    expect(sum.masterySpent).toBe(60);

    // Save blueprint then Reset All -> active cleared, blueprint kept
    state = dispatchIntent(state, { type: 'SAVE_TALENT_BLUEPRINT', loadout: 'combat' }).state;
    state = dispatchIntent(state, { type: 'DEV_APPLY_TALENT_PRESET', preset: 'reset_all' }).state;
    sum = getTalentPoolSummary(state.characters[state.activeCharacterId]);
    expect(sum.combatSpent).toBe(0);
    expect(sum.masterySpent).toBe(0);
    expect(state.characters[state.activeCharacterId].talents!.rebirthBlueprints.combat).toBeDefined();
  });

  it('migrates legacy saves cleanly with V110_PART4_MIGRATION_STEPS (idempotent, zero NaN, strict v1.1.0 parity)', () => {
    expect(V110_PART4_MIGRATION_STEPS.length).toBeGreaterThanOrEqual(1);
    const save = createInitialSaveState({ seed: 4106, classId: 'warrior' });
    const ch = save.characters[save.activeCharacterId];
    // Simulate legacy save missing talents or containing NaN/negative values
    ch.talents = {
      activeByLoadout: {
        combat: { tal_warrior_tree1_r1_c1: Number.NaN, bogus_node: -5 },
        lifeskill: {},
      },
      preservedGenericByLoadout: {
        combat: { combat: -3, mastery: Number.NaN },
        lifeskill: { combat: 0, mastery: 0 },
      },
      rebirthBlueprints: {},
    };

    runV110MigrationPipelineInPlace(save, contentRegistry);
    const checksum1 = computeSaveChecksum(save);
    expect(ch.talents.activeByLoadout.combat.tal_warrior_tree1_r1_c1).toBeUndefined();
    expect(ch.talents.activeByLoadout.combat.bogus_node).toBeUndefined();
    expect(ch.talents.preservedGenericByLoadout!.combat.combat).toBe(0);
    expect(ch.talents.preservedGenericByLoadout!.combat.mastery).toBe(0);

    // Idempotent second run
    runV110MigrationPipelineInPlace(save, contentRegistry);
    expect(computeSaveChecksum(save)).toBe(checksum1);

    // Strict v1.1.0 version parity across all surfaces
    expect(packageJson.version).toBe('1.4.0');
    expect(APP_VERSION).toBe('1.4.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.0');
    expect(V100_VERSION).toBe('1.4.0');
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe('1.4.0');
    expect(manifestLock.contentVersion).toBe('1.4.0');
  });

  it('renders TalentsPanel and DevToolsPanel cleanly with zero console errors or warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      let state = createInitialSaveState({ seed: 4107, classId: 'warrior' });
      state = dispatchIntent(state, { type: 'DEV_SET_CLASS_LEVEL', level: 10 }).state;
      const ch = state.characters[state.activeCharacterId];

      const talentsHtml = renderToStaticMarkup(
        React.createElement(TalentsPanel, {
          character: ch,
          sendIntent: () => {},
          onClose: () => {},
        })
      );
      expect(talentsHtml).toContain('talents-panel');
      expect(talentsHtml).toContain('Save as Rebirth Blueprint');
      expect(talentsHtml).toContain('Reset Active Points (Keeps Blueprint)');
      expect(talentsHtml).toContain('Clear Blueprint');
      expect(talentsHtml).toContain('Pre-allocation enabled');
      expect(talentsHtml).toContain('synergy-only');

      const devHtml = renderToStaticMarkup(
        React.createElement(DevToolsPanel, {
          saveState: state,
          activeChar: ch,
          sendIntent: () => {},
          onStepTicks: () => {},
          onSimulateOffline: () => {},
          onResetSeed: () => {},
          onNewSave: () => {},
          eventLog: [],
          lintReport: null,
          initialTab: 'character',
        })
      );
      expect(devHtml).toContain('dev-tools-expanded-panel');
      expect(devHtml).toContain('dev-talent-preset-max_sub_a');
      expect(devHtml).toContain('dev-talent-preset-max_sub_b');
      expect(devHtml).toContain('dev-talent-preset-hybrid_80_80');
      expect(devHtml).toContain('dev-talent-preset-full_mastery');
      expect(devHtml).toContain('dev-talent-preset-reset_all');
      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
