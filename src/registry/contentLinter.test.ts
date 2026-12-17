import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE, type ContentBundle } from '../content/bundle';
import { createInitialSaveState } from '../sim/stateFactory';
import { contentRegistry, createContentRegistry } from './contentRegistry';
import { formatLintIssue, lintContentBundle } from './linter';

function cloneBundle(): ContentBundle {
  return structuredClone(SHIPPED_CONTENT_BUNDLE);
}

describe('Runewild M2 — Content Registry, Query API & DAG Linter', () => {
  it('passes lintContentBundle on the shipped content bundle with zero issues', () => {
    const report = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(report.issues).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.stats.skills).toBe(150); // Full 150-skill registry (16 gathering + 38 processing + 18 magic + 24 combat + 19 rogue + 25 social + 10 support)
    expect(report.stats.recipes).toBeGreaterThanOrEqual(150);
    expect(report.stats.materials).toBe(96);
    expect(report.stats.stations).toBe(22);
    expect(report.stats.dagNodes).toBeGreaterThanOrEqual(80);
  });

  it('enforces immutable registry and exercises runtime Query API + alias resolution', () => {
    expect(Object.isFrozen(contentRegistry)).toBe(true);
    expect(Object.isFrozen(contentRegistry.skills.all())).toBe(true);

    // Canonical combat skill grouping (4 core + 20 Batch 2 combat specializations = 24)
    const combatSkills = contentRegistry.skills.byCategory('combat');
    const combatIds = combatSkills.map((s) => s.id);
    expect(combatSkills.length).toBe(24);
    expect(combatIds).toEqual(
      expect.arrayContaining(['attack', 'strength', 'defense', 'constitution'])
    );
    // Deprecated alias 'combat' resolves cleanly to 'attack'
    expect(contentRegistry.resolveId('combat')).toBe('attack');
    expect(contentRegistry.skills.get('combat')?.id).toBe('attack');

    // Query API: actions.bySkill, recipes.byStation, recipes.forItem, items.byMaterial
    expect(contentRegistry.actions.bySkill('mining').length).toBeGreaterThanOrEqual(3);
    expect(contentRegistry.recipes.byStation('station_forge').length).toBeGreaterThanOrEqual(14);
    expect(contentRegistry.recipes.forItem('item_steel_longsword').map((r) => r.id)).toEqual([
      'recipe_steel_longsword',
    ]);
    expect(contentRegistry.items.byMaterial('mat_copper').length).toBeGreaterThanOrEqual(4);
    expect(contentRegistry.materials.byLadder('metal').length).toBe(12);
    expect(contentRegistry.itemTiers.all().length).toBe(7);

    // Query API: enemies.byRegion and quests.availableFor using complete typed fixtures
    const bundle = cloneBundle();
    bundle.strings['enemy.bog_slime.name'] = 'Bog Slime';
    bundle.strings['npc.aldric.name'] = 'Warden Aldric';
    bundle.strings['npc.aldric.title'] = 'Gate Captain';
    bundle.strings['dialogue.aldric.hello'] = 'Hold the line.';
    bundle.strings['quest.clear_slimes.name'] = 'Clear the Bog';
    bundle.strings['quest.clear_slimes.desc'] = 'Defeat bog slimes near Oakhaven.';
    bundle.assetManifest['enemy_bog_slime'] = {
      imageKey: 'enemy_bog_slime',
      path: '',
      fallbackIcon: 'bug',
      fallbackGlyph: 'M12 4a6 6 0 100 12 6 6 0 000-12z',
      accentHex: '#4ADE80',
      bgGradient: ['#142419', '#1D3324'],
      label: 'Bog Slime',
    };
    bundle.assetManifest['npc_aldric'] = {
      imageKey: 'npc_aldric',
      path: '',
      fallbackIcon: 'user',
      fallbackGlyph: 'M12 6a4 4 0 110 8 4 4 0 010-8z',
      accentHex: '#D4A853',
      bgGradient: ['#1E1A12', '#302819'],
      label: 'Aldric',
    };
    bundle.lootTables.push({
      id: 'lt_bog_slime',
      fixedDrops: [],
      rollingDrops: [
        {
          itemId: 'item_copper_ore',
          minQty: 1,
          maxQty: 1,
          tierRange: ['poor', 'common'],
          weightOrChance: 100,
        },
      ],
      rollCount: 1,
      goldRange: [1, 5],
    });
    bundle.enemies.push({
      id: 'enemy_bog_slime',
      nameKey: 'enemy.bog_slime.name',
      imageKey: 'enemy_bog_slime',
      tier: 'common',
      combatStyle: 'melee',
      level: 2,
      maxHp: 30,
      attackIntervalTicks: 18,
      stats: { attack: 4, strength: 4, defense: 2 },
      resistances: {},
      abilities: [],
      lootTableId: 'lt_bog_slime',
      xpReward: 15,
      classXpReward: 10,
    });
    bundle.regions[0].enemyIds.push('enemy_bog_slime');
    bundle.dialogues.push({
      id: 'dlg_aldric_root',
      speakerNpcId: 'npc_aldric',
      nodes: { root: { textKey: 'dialogue.aldric.hello', choices: [] } },
    });
    bundle.npcs.push({
      id: 'npc_aldric',
      nameKey: 'npc.aldric.name',
      titleKey: 'npc.aldric.title',
      imageKey: 'npc_aldric',
      regionId: 'oakhaven_reach',
      factionId: 'valerian_crown',
      isVendor: false,
      shopBaseStockIds: [],
      shopRotatingPoolIds: [],
      dialogueRootId: 'dlg_aldric_root',
    });
    bundle.quests.push({
      id: 'quest_clear_slimes',
      nameKey: 'quest.clear_slimes.name',
      descriptionKey: 'quest.clear_slimes.desc',
      questKind: 'kill',
      giverNpcId: 'npc_aldric',
      factionId: 'valerian_crown',
      prerequisites: [{ type: 'skill_level', targetId: 'attack', amount: 1 }],
      objectives: [{ id: 'obj_1', kind: 'kill', targetId: 'enemy_bog_slime', requiredCount: 5 }],
      rewards: { xp: [{ skillId: 'attack', amount: 50 }], gold: 25, factionRep: 20, items: [] },
    });

    expect(lintContentBundle(bundle).ok).toBe(true);
    const fixtureReg = createContentRegistry(bundle);
    expect(fixtureReg.enemies.byRegion('oakhaven_reach').map((e) => e.id)).toContain(
      'enemy_bog_slime'
    );
    const save = createInitialSaveState();
    const char = save.characters[save.activeCharacterId];
    const availableIds = fixtureReg.quests.availableFor(char, save.world).map((q) => q.id);
    expect(availableIds).toContain('quest_clear_slimes');
    expect(availableIds).toContain('quest_oakhaven_provisioning');
    expect(availableIds).toContain('quest_ironcrag_cull');
  });

  it('catches duplicate IDs', () => {
    const bundle = cloneBundle();
    bundle.items.push({ ...bundle.items[0] });
    const report = lintContentBundle(bundle);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.reason.includes('Duplicate ID'))).toBe(true);
  });

  it('catches broken item, skill, station, imageKey, and stringKey references with formatted output', () => {
    const bundle = cloneBundle();
    bundle.recipes[0].inputs[0].itemId = 'item_nonexistent_ore';
    bundle.recipes[0].stationReq = { stationId: 'station_missing', minTier: 1 };
    bundle.items[0].imageKey = 'missing_img_key';
    bundle.items[0].nameKey = 'missing.string.key';

    const report = lintContentBundle(bundle);
    expect(report.ok).toBe(false);
    const formatted = report.issues.map(formatLintIssue);
    expect(formatted.some((line) => line.includes('item_nonexistent_ore'))).toBe(true);
    expect(formatted.some((line) => line.includes('station_missing'))).toBe(true);
    expect(formatted.some((line) => line.includes('missing_img_key'))).toBe(true);
    expect(formatted.some((line) => line.includes('missing.string.key'))).toBe(true);
    expect(formatted[0]).toMatch(/^\[.+\] \[.+\] \[.+\]$/);
  });

  it('catches removed/renamed shipped IDs against id-manifest.lock.json and rejects alias reuse', () => {
    const bundle = cloneBundle();
    bundle.skills = bundle.skills.filter((s) => s.id !== 'mining');
    const missingReport = lintContentBundle(bundle);
    expect(missingReport.ok).toBe(false);
    expect(
      missingReport.issues.some((i) => i.reason.includes('Shipped ID "mining" was removed'))
    ).toBe(true);

    // Alias collision with active ID
    const aliasReuse = cloneBundle();
    aliasReuse.idManifestLock.deprecatedAliases['woodcutting'] = 'mining';
    const reuseReport = lintContentBundle(aliasReuse);
    expect(reuseReport.ok).toBe(false);
    expect(
      reuseReport.issues.some((i) => i.reason.includes('collides with an active ID'))
    ).toBe(true);
  });

  it('catches cycles in the crafting DAG using Kahn topological sort', () => {
    const bundle = cloneBundle();
    bundle.strings['recipe.cycle_test.name'] = 'Cycle Test';
    // Create a cycle: item_steel_ingot -> item_iron_ore (which feeds iron_ingot -> steel_ingot)
    bundle.recipes.push({
      id: 'recipe_cycle_breaker',
      nameKey: 'recipe.cycle_test.name',
      skillId: 'smithing',
      levelReq: 1,
      durationTicks: 20,
      inputs: [{ itemId: 'item_steel_ingot', quantity: 1 }],
      outputs: [{ itemId: 'item_iron_ore', minQty: 1, maxQty: 1 }],
      byproducts: [],
      xp: 10,
      masteryXp: 5,
      failureChance: 0,
      allowsHighTierCraft: false,
      tierRollWeights: { ...bundle.recipes[0].tierRollWeights },
      unlockConditions: [],
      tags: [],
    });

    const report = lintContentBundle(bundle);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.field === 'craftingDAG' && i.reason.includes('Cycle detected'))).toBe(
      true
    );
  });

  it('catches invalid tick divisibility for skills (% 10) and combat enemies (% 6)', () => {
    const bundle = cloneBundle();
    bundle.actions[0].durationTicks = 15; // Not divisible by 10
    bundle.recipes[0].durationTicks = 25; // Not divisible by 10
    bundle.strings['enemy.bad_tick.name'] = 'Bad Tick Mob';
    bundle.lootTables.push({
      id: 'lt_bad_tick',
      fixedDrops: [],
      rollingDrops: [],
      rollCount: 0,
      goldRange: [0, 0],
    });
    bundle.enemies.push({
      id: 'enemy_bad_tick',
      nameKey: 'enemy.bad_tick.name',
      imageKey: 'skill_attack',
      tier: 'common',
      combatStyle: 'melee',
      level: 1,
      maxHp: 20,
      attackIntervalTicks: 10, // Not divisible by 6
      stats: {},
      resistances: {},
      abilities: [],
      lootTableId: 'lt_bad_tick',
      xpReward: 5,
      classXpReward: 5,
    });

    const report = lintContentBundle(bundle);
    expect(report.ok).toBe(false);
    expect(report.issues.some((i) => i.field.includes('durationTicks') && i.reason.includes('multiple of 10'))).toBe(true);
    expect(report.issues.some((i) => i.field.includes('attackIntervalTicks') && i.reason.includes('multiple of 6'))).toBe(true);
  });
});
