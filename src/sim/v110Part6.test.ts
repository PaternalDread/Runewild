import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WorkshopView, WORKSHOP_LEVEL_BANDS } from '../components/WorkshopView';
import { V100_RETIRED_ENEMY_ALIASES, resolveEnemyAlias } from '../content/enemies/v100Enemies';
import manifestLock from '../content/id-manifest.lock.json';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import {
  AWAKENING_WT9_10_MULT,
  GEAR_SLOT_WEIGHTS,
  TOTAL_GEAR_SLOT_WEIGHT_BUDGET,
  computeEnemyCurveAnchor,
  computeNormalizedGearPowerAnchor,
  computePerSlotGearPower,
  estimateCombatTTKSeconds,
} from './enemyCurve';
import { dispatchIntent } from './engine';
import {
  autoEquipLoadoutOnDraft,
  previewLegacyGearSalvage,
  salvageAllLegacyGearOnDraft,
} from './inventory';
import {
  LIFESKILL_STAT_KEYS,
  findLifeskillStatViolationsOnCombatItem,
} from './inventoryRules';
import {
  SAVE_MIGRATION_TARGET_VERSION,
  migrateSaveState,
  migrate_v1_0_3_to_v1_1_0,
} from './migrations';
import {
  CLASS_TRIAL_MASTERY_MILESTONES,
  FACTION_CHAIN_PROGRESSION_TIERS,
  applyRetroactiveClassTrialGrantsInPlace,
  auditAllQuestRoutes,
} from './quests';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import {
  LV500_PROGRESSION_BREAKPOINTS,
  MAX_REBIRTH_XP_PRESTIGES,
  REBIRTH_XP_BONUS_PER_PRESTIGE,
  computeLegacyUpgradeXpMult,
  computeRebirthPrestigeXpMult,
  computeTotalXpWithMultipliers,
  getLv500ProgressionBreakpoint,
} from './xp';
import type { EquipSlotId, SaveState, SimEvent } from '../types/schema';

describe('Runewild v1.1.0 — Part 6 of 6 (Final): Enemy Curves, NPC Cull, Lv500 Pacing, Quests, Salvage, Auto-Equip, CI Gate & Workshop Codex', () => {
  it('1. anchors enemy HP/damage/armor to per-slot gear power formula, 1.5x Awakening at WT9-10, 15-25s HG TTK parity, and Infinite Dungeon soft-wall', () => {
    expect(TOTAL_GEAR_SLOT_WEIGHT_BUDGET).toBeCloseTo(12.0, 5);
    expect(AWAKENING_WT9_10_MULT).toBe(1.5);

    const t1MainCommon = computePerSlotGearPower(1, 'main_hand', 'common');
    expect(t1MainCommon).toBe(Math.round(10 * Math.pow(1.28, 0) * GEAR_SLOT_WEIGHTS.main_hand * 1.0));
    const t12MainTrans = computePerSlotGearPower(12, 'main_hand', 'transcendent');
    expect(t12MainTrans).toBe(
      Math.round(10 * Math.pow(1.28, 11) * GEAR_SLOT_WEIGHTS.main_hand * 2.45)
    );

    const allSlots = (Object.keys(GEAR_SLOT_WEIGHTS) as EquipSlotId[]).map((slot) => ({
      slot,
      tier: 12,
      rarity: 'transcendent' as const,
    }));
    const wt8Power = computeNormalizedGearPowerAnchor(allSlots, 8);
    const wt9Power = computeNormalizedGearPowerAnchor(allSlots, 9);
    expect(wt9Power / wt8Power).toBeCloseTo(1.5, 2);

    // Hunting Grounds TTK at parity stays strictly within ~15-25s
    for (const wt of [1, 3, 5, 7, 9, 10]) {
      const hgCommon = computeEnemyCurveAnchor({
        level: wt * 45,
        tier: Math.min(12, Math.max(1, wt)),
        activeWT: wt,
        mode: 'hunting_grounds',
        rank: 'common',
      });
      const ttk = estimateCombatTTKSeconds(hgCommon.hpAnchor, hgCommon.playerParityDps);
      expect(ttk).toBeGreaterThanOrEqual(15);
      expect(ttk).toBeLessThanOrEqual(25);
      expect(hgCommon.awakeningApplied).toBe(wt >= 9);

      const hgElite = computeEnemyCurveAnchor({
        level: wt * 45,
        tier: Math.min(12, Math.max(1, wt)),
        activeWT: wt,
        mode: 'hunting_grounds',
        rank: 'elite',
      });
      expect(hgElite.targetTtkSeconds).toBeGreaterThanOrEqual(15);
      expect(hgElite.targetTtkSeconds).toBeLessThanOrEqual(25);
    }

    // Dungeons & Raids enforce role/phase checks; Infinite Dungeon soft-wall active up to WT9
    const raid = computeEnemyCurveAnchor({
      level: 450,
      tier: 12,
      activeWT: 10,
      mode: 'raid',
      rank: 'world_boss',
    });
    expect(raid.rolePhaseCheckRequired).toBe(true);
    expect(raid.awakeningApplied).toBe(true);

    const infWt9 = computeEnemyCurveAnchor({
      level: 450,
      tier: 12,
      activeWT: 9,
      mode: 'infinite_dungeon',
      infiniteFloor: 140,
    });
    const infWt10 = computeEnemyCurveAnchor({
      level: 450,
      tier: 12,
      activeWT: 10,
      mode: 'infinite_dungeon',
      infiniteFloor: 140,
    });
    expect(infWt9.infiniteSoftWallActive).toBe(true);
    expect(infWt10.infiniteSoftWallActive).toBe(false);
    expect(infWt9.targetTtkSeconds).toBeGreaterThan(infWt10.targetTtkSeconds);
  });

  it('2. culls hostile NPCs to 180-200 canonical archetypes, aliases all 351 retired IDs in append-only manifest with v1.1.0, and merges Bestiary killCounts', () => {
    const enemies = contentRegistry.enemies.all();
    expect(enemies.length).toBeGreaterThanOrEqual(180);
    expect(enemies.length).toBeLessThanOrEqual(200);
    expect(enemies.length).toBe(189);

    const retiredKeys = Object.keys(V100_RETIRED_ENEMY_ALIASES);
    expect(retiredKeys.length).toBe(351);

    const lockRetired = (manifestLock as unknown as { retiredIds?: Record<string, { aliasTo: string; deprecatedIn: string }> }).retiredIds ?? {};
    const lockAliases = (manifestLock as unknown as { deprecatedAliases?: Record<string, string> }).deprecatedAliases ?? {};
    const liveEnemyIds = new Set(enemies.map((e) => e.id));

    for (const oldId of retiredKeys) {
      const targetId = resolveEnemyAlias(oldId);
      expect(liveEnemyIds.has(targetId), `Broken enemy alias target: ${oldId} -> ${targetId}`).toBe(true);
      expect(lockAliases[oldId]).toBe(targetId);
      expect(lockRetired[oldId]?.aliasTo).toBe(targetId);
      expect(lockRetired[oldId]?.deprecatedIn).toBe('v1.1.0');
    }

    // All dungeons & raids reference only live kept enemy IDs
    for (const d of contentRegistry.dungeons.all()) {
      for (const eid of d.bossSequenceIds ?? []) {
        expect(liveEnemyIds.has(eid), `Dangling boss enemy ${eid} in dungeon ${d.id}`).toBe(true);
      }
      for (const room of Object.values(d.rooms ?? {})) {
        for (const eid of room.enemyIds ?? []) {
          expect(liveEnemyIds.has(eid), `Dangling room enemy ${eid} in dungeon ${d.id}`).toBe(true);
        }
      }
    }

    // Migration sum-merges retired enemy killCounts onto target archetype and remaps active combatState.enemyId
    const [sampleRetiredA, sampleRetiredB] = retiredKeys;
    const targetForA = resolveEnemyAlias(sampleRetiredA);
    const seed = createInitialSaveState({ seed: 110602, skipFirstRunModal: true });
    const raw = JSON.parse(JSON.stringify(seed)) as Record<string, any>;
    raw.account.codex.killCounts = {
      [targetForA]: 10,
      [sampleRetiredA]: 5,
      [sampleRetiredB]: 7,
    };
    raw.characters[seed.activeCharacterId].activeTask = {
      kind: 'combat',
      targetId: sampleRetiredA,
      progressTicks: 0,
      durationTicks: 10,
      cyclesCompleted: 0,
    };
    raw.characters[seed.activeCharacterId].combatState = {
      ...(raw.characters[seed.activeCharacterId].combatState ?? {}),
      enemyId: sampleRetiredA,
      enemyHp: 50,
      enemyMaxHp: 100,
    };
    const migrated = migrate_v1_0_3_to_v1_1_0(raw, contentRegistry);
    expect(migrated.account.codex?.killCounts?.[sampleRetiredA]).toBeUndefined();
    expect(migrated.account.codex?.killCounts?.[targetForA]).toBeGreaterThanOrEqual(15);
    expect(migrated.characters[seed.activeCharacterId].combatState?.enemyId).toBe(targetForA);
    expect(migrated.characters[seed.activeCharacterId].activeTask.targetId).toBe(targetForA);
  });

  it('3. verifies Lv500 pacing breakpoints and multiplicative Rebirth XP stacking (+20% per Prestige, cap +100% at P5)', () => {
    expect(LV500_PROGRESSION_BREAKPOINTS.length).toBeGreaterThanOrEqual(5);
    expect(getLv500ProgressionBreakpoint(1).requiredWT).toBe(1);
    expect(getLv500ProgressionBreakpoint(500).requiredWT).toBe(9);
    expect(getLv500ProgressionBreakpoint(500).recommendedPrestige).toBe(5);

    expect(REBIRTH_XP_BONUS_PER_PRESTIGE).toBe(0.2);
    expect(MAX_REBIRTH_XP_PRESTIGES).toBe(5);
    expect(computeRebirthPrestigeXpMult(0)).toBe(1.0);
    expect(computeRebirthPrestigeXpMult(1)).toBe(1.2);
    expect(computeRebirthPrestigeXpMult(3)).toBe(1.6);
    expect(computeRebirthPrestigeXpMult(5)).toBe(2.0);
    expect(computeRebirthPrestigeXpMult(9)).toBe(2.0); // hard cap at P5

    const legacyMult = computeLegacyUpgradeXpMult({ leg_xp_boost: 3 }); // 1.24x (+8%/rank)
    const rebirthMult = computeRebirthPrestigeXpMult(5); // 2.0x
    expect(computeTotalXpWithMultipliers(100, legacyMult, rebirthMult)).toBe(248);
  });

  it('4. grants retroactive Class Trial Mastery milestones idempotently while keeping Trials open, exposes Faction Chain tiers, and routes Fanghollow Reclamation', () => {
    expect(CLASS_TRIAL_MASTERY_MILESTONES.length).toBe(5);
    expect(FACTION_CHAIN_PROGRESSION_TIERS.length).toBe(5);

    const state = createInitialSaveState({ seed: 110604, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    ch.classLevels[ch.classId] = { level: 320, xp: 0 };

    const first = applyRetroactiveClassTrialGrantsInPlace(ch);
    expect(first.newlyGrantedIds).toEqual(['trial_25', 'trial_75', 'trial_150', 'trial_300']);
    expect(first.masteryPointsGranted).toBe(6);

    // Second run must be strictly idempotent
    const second = applyRetroactiveClassTrialGrantsInPlace(ch);
    expect(second.newlyGrantedIds).toEqual([]);
    expect(second.masteryPointsGranted).toBe(0);

    // All quest routes audit cleanly including Reclamation of Fanghollow
    const audit = auditAllQuestRoutes(contentRegistry);
    expect(audit.unresolved.length).toBe(0);
    const fanghollow = audit.routes.filter((r) => r.questId === 'quest_fanghollow_reclamation');
    if (fanghollow.length > 0) {
      expect(fanghollow.every((r) => r.resolved)).toBe(true);
    }
  });

  it('5. performs read-only dry-run legacy gear salvage skipping equipped, Heirloom Vault, locked, and quest items', () => {
    const state = createInitialSaveState({ seed: 110605, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    const startGold = ch.carriedGold;

    const salvageTargetDef = contentRegistry.items.all().find((i) => i.kind === 'equipment' && !i.id.includes('pathfinder'))!;
    const questItemDef = contentRegistry.items.all().find((i) => i.kind === 'quest');

    ch.inventory.push(
      { instanceId: 'leg_ok_1', itemId: salvageTargetDef.id, tier: 'common', quantity: 1, legacyClamped: true },
      { instanceId: 'leg_locked_1', itemId: salvageTargetDef.id, tier: 'common', quantity: 1, legacyClamped: true, locked: true },
      { instanceId: 'leg_heirloom_1', itemId: salvageTargetDef.id, tier: 'common', quantity: 1, legacyClamped: true, isHeirloom: true }
    );
    if (questItemDef) {
      ch.inventory.push({
        instanceId: 'leg_quest_1',
        itemId: questItemDef.id,
        tier: 'common',
        quantity: 1,
        legacyClamped: true,
      });
    }
    ch.equipment.chest = {
      instanceId: 'leg_equipped_1',
      itemId: salvageTargetDef.id,
      tier: 'common',
      quantity: 1,
      legacyClamped: true,
    };

    const preview = previewLegacyGearSalvage(state, ch, contentRegistry);
    expect(preview.eligibleCount).toBe(1);
    expect(preview.eligibleInstanceIds).toEqual(['leg_ok_1']);
    expect(preview.estimatedGold).toBeGreaterThan(0);
    expect(preview.skippedLocked).toBe(1);
    expect(preview.skippedHeirloom).toBe(1);
    expect(preview.skippedQuest).toBe(questItemDef ? 1 : 0);
    // Dry-run must NOT mutate inventory or gold
    expect(ch.inventory.some((i) => i.instanceId === 'leg_ok_1')).toBe(true);
    expect(ch.carriedGold).toBe(startGold);

    const events: SimEvent[] = [];
    const exec = salvageAllLegacyGearOnDraft({ state, character: ch, registry: contentRegistry, events });
    expect(exec.salvagedCount).toBe(1);
    expect(ch.carriedGold).toBe(startGold + preview.estimatedGold);
    expect(ch.inventory.some((i) => i.instanceId === 'leg_ok_1')).toBe(false);
    expect(ch.inventory.some((i) => i.instanceId === 'leg_locked_1')).toBe(true);
    expect(ch.inventory.some((i) => i.instanceId === 'leg_heirloom_1')).toBe(true);
    expect(ch.equipment.chest?.instanceId).toBe('leg_equipped_1');

    // Engine intent dispatch test
    ch.inventory.push({ instanceId: 'leg_ok_2', itemId: salvageTargetDef.id, tier: 'common', quantity: 1, legacyClamped: true });
    const dispatched = dispatchIntent(state, { type: 'SALVAGE_ALL_LEGACY_GEAR' }, contentRegistry);
    expect(dispatched.state.characters[ch.id].inventory.some((i) => i.instanceId === 'leg_ok_2')).toBe(false);
  });

  it('6. enforces domain-isolated auto-equip, skips main_hand/off_hand in Artisan, excludes legacyClamped, and bans lifeskill stats on combat gear', () => {
    // Combat lifeskill-stat ban: clean across shipped bundle + negative linter test
    expect(LIFESKILL_STAT_KEYS.length).toBeGreaterThan(5);
    const liveCombatGear = contentRegistry.items
      .all()
      .filter(
        (i) =>
          i.kind === 'equipment' &&
          !i.id.includes('pathfinder') &&
          i.archetypeTag !== 'non_combat_unified' &&
          i.equipDomain !== 'lifeskill'
      );
    for (const item of liveCombatGear) {
      expect(findLifeskillStatViolationsOnCombatItem(item), `Violation on ${item.id}`).toEqual([]);
    }

    const badBundle = JSON.parse(JSON.stringify(SHIPPED_CONTENT_BUNDLE));
    const badCombatItem = badBundle.items.find(
      (i: any) =>
        i.kind === 'equipment' &&
        !i.id.includes('pathfinder') &&
        i.archetypeTag !== 'non_combat_unified' &&
        i.equipDomain !== 'lifeskill'
    );
    expect(badCombatItem).toBeDefined();
    badCombatItem.baseStats = { ...(badCombatItem.baseStats ?? {}), gatheringSpeedPct: 12 };
    const badLint = lintContentBundle(badBundle);
    expect(badLint.ok).toBe(false);
    expect(
      badLint.issues.some((i) => i.reason.includes('contains forbidden non-zero lifeskill stat'))
    ).toBe(true);

    // Domain-isolated auto-equip checks
    const state = createInitialSaveState({ seed: 110606, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    const cls = contentRegistry.classes.get(ch.classId)!;
    ch.classLevels[ch.classId] = { level: 50, xp: 0 };
    ch.subclassId = cls.subclasses[0]?.id;

    const classChest = contentRegistry.items
      .all()
      .find((i) => i.kind === 'equipment' && i.equipSlot === 'chest' && i.setId && contentRegistry.sets.get(i.setId)?.classId === ch.classId);
    const pathfinderChest = contentRegistry.items
      .all()
      .find((i) => i.kind === 'equipment' && i.equipSlot === 'chest' && i.id.includes('pathfinder'));
    const mainWeapon = contentRegistry.items
      .all()
      .find((i) => i.kind === 'equipment' && i.equipSlot === 'main_hand' && !i.id.includes('pathfinder'));

    if (classChest && pathfinderChest && mainWeapon) {
      ch.inventory.push(
        { instanceId: 'clamped_chest', itemId: classChest.id, tier: 'transcendent', quantity: 1, legacyClamped: true },
        { instanceId: 'valid_class_chest', itemId: classChest.id, tier: 'common', quantity: 1 },
        { instanceId: 'valid_pf_chest', itemId: pathfinderChest.id, tier: 'common', quantity: 1 }
      );
      ch.equipment.main_hand = { instanceId: 'kept_mh', itemId: mainWeapon.id, tier: 'common', quantity: 1 };

      const events: SimEvent[] = [];
      autoEquipLoadoutOnDraft({ state, character: ch, loadout: 'combat', activate: true, registry: contentRegistry, events });
      // Must pick valid_class_chest, NEVER legacyClamped clamped_chest or Pathfinder chest
      expect(ch.equipment.chest?.instanceId).toBe('valid_class_chest');

      // Artisan loadout must NEVER overwrite main_hand / off_hand and must equip Pathfinder, NOT Combat set
      autoEquipLoadoutOnDraft({ state, character: ch, loadout: 'lifeskill', activate: true, registry: contentRegistry, events });
      expect(ch.combatEquipment?.main_hand?.instanceId).toBe('kept_mh');
      expect(ch.equipment.main_hand).toBeUndefined();
      expect(ch.equipment.chest?.instanceId).toBe('valid_pf_chest');
    }
  });

  it('7. migrates full frozen fixture chain 0.9.2 -> 1.0.0 -> 1.0.1 -> 1.0.2 -> 1.0.3 -> 1.1.0 with final migrationSchemaVersion=1.1.0 and strict idempotency', () => {
    expect(CURRENT_CONTENT_VERSION).toBe('1.1.0');
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe('1.1.0');

    const versions = ['0.9.2', '1.0.0', '1.0.1', '1.0.2', '1.0.3'] as const;
    for (const ver of versions) {
      const seed = createInitialSaveState({ seed: 110620 + versions.indexOf(ver), skipFirstRunModal: true });
      const raw = JSON.parse(JSON.stringify(seed)) as Record<string, any>;
      raw.contentVersion = ver;
      delete raw.migrationSchemaVersion;
      raw.characters[seed.activeCharacterId].classLevels[seed.characters[seed.activeCharacterId].classId] = {
        level: 160,
        xp: 0,
      };
      const first = migrateSaveState(raw, contentRegistry);
      expect(first.ok).toBe(true);
      const s1: SaveState = first.state!;
      expect(s1.contentVersion).toBe('1.1.0');
      expect(s1.migrationSchemaVersion).toBe('1.1.0');
      expect(s1.characters[seed.activeCharacterId].retroactiveTrialGrantsApplied).toEqual([
        'trial_25',
        'trial_75',
        'trial_150',
      ]);

      // Double-run strict idempotency
      const s2 = migrate_v1_0_3_to_v1_1_0(JSON.parse(JSON.stringify(s1)), contentRegistry);
      expect(s2.migrationSchemaVersion).toBe('1.1.0');
      expect(s2.characters[seed.activeCharacterId].retroactiveTrialGrantsApplied).toEqual(
        s1.characters[seed.activeCharacterId].retroactiveTrialGrantsApplied
      );
      expect(s2.account.codex?.killCounts).toEqual(s1.account.codex?.killCounts);
    }
  });

  it('8. enforces GitHub Actions desktop workflow release gate for 1.1.0 parity and all 4 required artifacts (latest.yml, .exe, .blockmap, .zip)', () => {
    const workflowPath = resolve(process.cwd(), '.github/workflows/build-desktop.yml');
    const yml = readFileSync(workflowPath, 'utf8');
    expect(yml).toContain('1.1.0');
    expect(yml).toContain('contentVersion');
    expect(yml).toContain('latest.yml');
    expect(yml).toContain('*.exe');
    expect(yml).toContain('*.blockmap');
    expect(yml).toContain('*.zip');
    expect(yml).not.toContain('Write-Warning "No .blockmap file generated');
    expect(yml).toContain('Missing required .blockmap artifact');
  });

  it('9. renders Codex-style 3-column Workshop with exact left-rail order, collapsible Lv1-500 Processing bands, and dry-run Salvage button with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 110699, skipFirstRunModal: true });
      const ch = state.characters[state.activeCharacterId];

      const craftHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar: ch,
          sendIntent: () => {},
          initialSubTab: 'craft',
        })
      );

      // Exact left-rail order check: Processing Skills -> Stations & Recipes -> Passives -> Crafting DAG
      const idxSkills = craftHtml.indexOf('data-testid="workshop-nav-skills"');
      const idxCraft = craftHtml.indexOf('data-testid="workshop-nav-craft"');
      const idxPassives = craftHtml.indexOf('data-testid="workshop-nav-passives"');
      const idxDag = craftHtml.indexOf('data-testid="workshop-nav-dag"');
      expect(idxSkills).toBeGreaterThan(-1);
      expect(idxCraft).toBeGreaterThan(idxSkills);
      expect(idxPassives).toBeGreaterThan(idxCraft);
      expect(idxDag).toBeGreaterThan(idxPassives);

      expect(craftHtml).toContain('data-testid="workshop-inspector-pane"');
      expect(craftHtml).toContain('data-testid="workshop-salvage-legacy-btn"');
      expect(WORKSHOP_LEVEL_BANDS.length).toBe(13);

      const skillsHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar: ch,
          sendIntent: () => {},
          initialSubTab: 'skills',
        })
      );
      expect(skillsHtml).toContain('data-testid="workshop-processing-bands"');
      expect(skillsHtml).toContain('workshop-band-toggle-1_20');
      expect(skillsHtml).toContain('workshop-band-toggle-451_500');

      const passivesHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar: ch,
          sendIntent: () => {},
          initialSubTab: 'passives',
        })
      );
      expect(passivesHtml).toContain('data-testid="workshop-lifeskill-passives"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
