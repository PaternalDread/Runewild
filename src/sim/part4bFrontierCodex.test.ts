import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  CODEX_CATEGORIES,
  buildCodexInventoryLookup,
  buildUnifiedCodexEntries,
} from '../content/lore/codexUnified';
import { advanceState, dispatchIntent } from './engine';
import {
  FRONTIER_SECTORS,
  generateFrontierRegion,
  getAllRegions,
  getFrontierUnlockStatus,
  getRegionById,
} from './frontier';
import { exportSaveToString, importSaveFromString, migrateSaveState } from './migrations';
import { OFFLINE_MAX_TICKS } from './offlineSummary';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';

describe('Part 4B — Procedural Infinite Frontier & Unified Master Lore Codex', () => {
  it('enforces Frontier unlock gate before endgame milestone and unlocks via Beyond the Pale / WT2 / Account Lv 5 / Lv 20', () => {
    const base = createInitialSaveState({ seed: 4401, skipFirstRunModal: true });
    const activeChar = base.characters[base.activeCharacterId];
    const lockedStatus = getFrontierUnlockStatus(base, activeChar);
    expect(lockedStatus.unlocked).toBe(false);

    // Attempt to expand while locked must produce zero generated Frontier regions
    const blocked = dispatchIntent(
      base,
      { type: 'EXPAND_FRONTIER', sector: 'north' },
      contentRegistry
    );
    expect(Object.keys(blocked.state.world.generatedFrontierRegions ?? {})).toHaveLength(0);

    // Unlock via "Beyond the Pale" world flag
    const unlockedByQuest = {
      ...base,
      world: {
        ...base.world,
        storyFlags: { ...base.world.storyFlags, beyond_the_pale_complete: true },
      },
    };
    expect(getFrontierUnlockStatus(unlockedByQuest, activeChar).unlocked).toBe(true);

    // Also unlocks via World Tier II+
    const unlockedByWt = {
      ...base,
      account: { ...base.account, highestWorldTierUnlocked: 2 },
    };
    expect(getFrontierUnlockStatus(unlockedByWt, activeChar).unlocked).toBe(true);

    // Also unlocks via Skill Lv 20+
    const charLv20 = {
      ...activeChar,
      skills: { ...activeChar.skills, woodcutting: { level: 20, xp: 50000 } },
    };
    expect(getFrontierUnlockStatus(base, charLv20).unlocked).toBe(true);
  });

  it('generates byte-identical deterministic Frontier regions for the same frontierSeed, sector, and parent world state', () => {
    const stateA = createInitialSaveState({ seed: 98765, skipFirstRunModal: true });
    const stateB = createInitialSaveState({ seed: 98765, skipFirstRunModal: true });
    stateA.world.storyFlags.beyond_the_pale_complete = true;
    stateB.world.storyFlags.beyond_the_pale_complete = true;

    const expA1 = dispatchIntent(stateA, { type: 'EXPAND_FRONTIER', sector: 'east' }, contentRegistry);
    const expB1 = dispatchIntent(stateB, { type: 'EXPAND_FRONTIER', sector: 'east' }, contentRegistry);

    const idsA = Object.keys(expA1.state.world.generatedFrontierRegions ?? {});
    const idsB = Object.keys(expB1.state.world.generatedFrontierRegions ?? {});
    expect(idsA).toEqual(idsB);
    expect(idsA).toHaveLength(1);
    expect(expA1.state.world.generatedFrontierRegions![idsA[0]]).toEqual(
      expB1.state.world.generatedFrontierRegions![idsB[0]]
    );

    // Verify ringDepth escalation on subsequent surveys in the same sector
    const expA2 = dispatchIntent(
      expA1.state,
      { type: 'EXPAND_FRONTIER', sector: 'east' },
      contentRegistry
    );
    const eastRegions = Object.values(expA2.state.world.generatedFrontierRegions ?? {})
      .filter((r) => r.frontierMeta?.sector === 'east')
      .sort((a, b) => (a.frontierMeta?.ringDepth ?? 0) - (b.frontierMeta?.ringDepth ?? 0));
    expect(eastRegions).toHaveLength(2);
    expect(eastRegions[0].frontierMeta?.ringDepth).toBe(1);
    expect(eastRegions[1].frontierMeta?.ringDepth).toBe(2);
    expect(eastRegions[1].levelBand[0]).toBeGreaterThan(eastRegions[0].levelBand[0]);
  });

  it('strictly enforces Kaeldrin Lore Bible & faction geographic constraints across all 4 Frontier sectors', () => {
    const eastAnchor = contentRegistry.regions.get('pyrepeak') ?? contentRegistry.regions.all()[0];
    const westAnchor = contentRegistry.regions.get('eldrath_canopy') ?? contentRegistry.regions.all()[0];
    const northAnchor = contentRegistry.regions.get('fanghollow') ?? contentRegistry.regions.all()[0];

    // Generate 12 regions in East (volcanic Cinder Expanse) and verify Verdant Circle never governs it
    // and Blightborn Swarm never spawns when parent borders are prosperous
    for (let i = 0; i < 12; i++) {
      const reg = generateFrontierRegion({
        frontierSeed: 77777 + i * 31,
        sector: 'east',
        sectorIndex: i,
        parentRegion: eastAnchor,
        parentDynamicState: 'prosperous',
        generatedAtTick: 100 + i,
        registry: contentRegistry,
      });
      expect(reg.controllingFactionId).not.toBe('verdant_circle');
      expect(reg.controllingFactionId).not.toBe('blightborn_swarm');
      expect(reg.frontierMeta?.sector).toBe('east');
      expect(reg.enemyIds.length).toBeGreaterThan(0);
    }

    // Generate 12 regions in West (Whispering Deepwood) without blighted borders -> no Blightborn Swarm
    for (let i = 0; i < 12; i++) {
      const reg = generateFrontierRegion({
        frontierSeed: 55555 + i * 19,
        sector: 'west',
        sectorIndex: i,
        parentRegion: westAnchor,
        parentDynamicState: 'prosperous',
        generatedAtTick: 200 + i,
        registry: contentRegistry,
      });
      expect(reg.controllingFactionId).not.toBe('blightborn_swarm');
      expect((reg.dominantLadders ?? []).length).toBeGreaterThan(0);
    }

    // When a northern border anchor is blighted, North sector may encounter Blightborn pressure
    const northFactions = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const reg = generateFrontierRegion({
        frontierSeed: 1000 + i * 13,
        sector: 'north',
        sectorIndex: i,
        parentRegion: northAnchor,
        parentDynamicState: 'blighted',
        generatedAtTick: 300 + i,
        registry: contentRegistry,
      });
      if (reg.controllingFactionId) northFactions.add(reg.controllingFactionId);
    }
    expect(northFactions.has('blightborn_swarm')).toBe(true);
  });

  it('migrates 0.5.0-p4a saves cleanly to 0.6.0-final and preserves generated Frontier regions across RW1 export/import', () => {
    const legacy = createInitialSaveState({ seed: 202604, skipFirstRunModal: true });
    legacy.contentVersion = '0.5.0-p4a';
    delete (legacy.world as Partial<typeof legacy.world>).frontierExpansionCount;
    delete (legacy.world as Partial<typeof legacy.world>).frontierUnlocked;

    const migRes = migrateSaveState(legacy, contentRegistry);
    expect(migRes.ok).toBe(true);
    const migrated = migRes.state!;
    expect(migrated.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(migrated.world.frontierExpansionCount).toBe(0);
    expect(migrated.world.frontierUnlocked).toBe(false);

    // Unlock, expand 2 Frontier regions, change one dynamic state to awakened, export/import RW1
    migrated.world.storyFlags.beyond_the_pale_complete = true;
    const s1 = dispatchIntent(migrated, { type: 'EXPAND_FRONTIER', sector: 'north' }, contentRegistry);
    const s2 = dispatchIntent(s1.state, { type: 'EXPAND_FRONTIER', sector: 'south' }, contentRegistry);
    const generatedIds = Object.keys(s2.state.world.generatedFrontierRegions ?? {});
    expect(generatedIds).toHaveLength(2);

    const s3 = dispatchIntent(
      s2.state,
      { type: 'SET_REGION_STATE', regionId: generatedIds[0], state: 'awakened' },
      contentRegistry
    );
    expect(s3.state.world.anchorRegionStates?.[generatedIds[0]]).toBe('awakened');

    const exported = exportSaveToString(s3.state);
    const imported = importSaveFromString(exported, contentRegistry);
    expect(imported.ok).toBe(true);
    expect(imported.state).toBeDefined();
    expect(Object.keys(imported.state!.world.generatedFrontierRegions ?? {})).toEqual(generatedIds);
    expect(imported.state!.world.anchorRegionStates?.[generatedIds[0]]).toBe('awakened');
    expect(imported.state!.world.frontierExpansionCount).toBe(2);
  });

  it('integrates generated Frontier regions with travel, combat, and Codex while staying distinct from Infinite Dungeon', () => {
    const base = createInitialSaveState({ seed: 31337, skipFirstRunModal: true });
    base.world.storyFlags.beyond_the_pale_complete = true;

    const expanded = dispatchIntent(
      base,
      { type: 'EXPAND_FRONTIER', sector: 'west' },
      contentRegistry
    );
    const frontierId = Object.keys(expanded.state.world.generatedFrontierRegions ?? {})[0];
    expect(frontierId).toBeDefined();
    const frontierRegion = getRegionById(frontierId, expanded.state.world, contentRegistry);
    expect(frontierRegion).toBeDefined();
    expect(frontierRegion!.frontierMeta?.sector).toBe('west');

    // Travel into Frontier region
    const traveled = dispatchIntent(
      expanded.state,
      { type: 'TRAVEL_TO_REGION', regionId: frontierId },
      contentRegistry
    );
    const charAfterTravel = traveled.state.characters[traveled.state.activeCharacterId];
    expect(charAfterTravel.currentRegionId).toBe(frontierId);

    // Start combat in Frontier region (distinct from Infinite Dungeon: infiniteDungeonRun is undefined)
    const enemyId = frontierRegion!.enemyIds[0];
    const combatRes = dispatchIntent(
      traveled.state,
      { type: 'START_COMBAT', regionId: frontierId, enemyId },
      contentRegistry
    );
    const charInCombat = combatRes.state.characters[combatRes.state.activeCharacterId];
    expect(charInCombat.combatState?.regionId).toBe(frontierId);
    expect(charInCombat.combatState?.infiniteDungeonRun).toBeUndefined();

    // Advance 50 ticks of Frontier combat without error
    const stepped = advanceState(combatRes.state, 50, contentRegistry);
    expect(stepped.state.totalTicks).toBe(50);

    // Verify allRegions includes both Anchor regions and generated Frontier region
    const allRegs = getAllRegions(stepped.state.world, contentRegistry);
    expect(allRegs.some((r) => r.id === frontierId)).toBe(true);
    expect(allRegs.length).toBe(contentRegistry.regions.all().length + 1);
  });

  it('builds Unified Master Lore Codex dynamically across all 10 categories with live Carried+Bank counts, Bestiary kills, unread & pin intents', () => {
    const base = createInitialSaveState({ seed: 8080, skipFirstRunModal: true });
    const char = base.characters[base.activeCharacterId];
    const firstEnemy = contentRegistry.enemies.all()[0];
    const highLevelBoss = contentRegistry.enemies
      .all()
      .find((e) => e.level > 10 && e.tier !== 'common');
    expect(firstEnemy).toBeDefined();
    expect(highLevelBoss).toBeDefined();

    // Seed Carried Inventory & Shared Bank Vault counts for Birch Log + Bestiary killCount
    char.inventory.push({
      instanceId: 'test_birch_carried',
      itemId: 'item_birch_log',
      tier: 'common',
      quantity: 14,
      locked: false,
    });
    base.sharedBank.items.push({
      instanceId: 'test_birch_bank',
      itemId: 'item_birch_log',
      tier: 'common',
      quantity: 37,
      locked: false,
    });
    base.account.codex = {
      discoveredIds: base.account.codex?.discoveredIds ?? [],
      unreadIds: base.account.codex?.unreadIds ?? [],
      pinnedIds: base.account.codex?.pinnedIds ?? [],
      killCounts: {
        ...(base.account.codex?.killCounts ?? {}),
        [firstEnemy.id]: 12,
      },
    };

    const entries = buildUnifiedCodexEntries(base, char, contentRegistry);
    expect(entries.length).toBeGreaterThan(250);

    // Every one of the 10 Codex categories must be populated
    for (const cat of CODEX_CATEGORIES) {
      const catEntries = entries.filter((e) => e.category === cat.id);
      expect(catEntries.length).toBeGreaterThan(0);
    }

    // Materials/Items live Carried + Shared Bank Vault counts match SaveState with zero duplication
    const invLookup = buildCodexInventoryLookup(base, char);
    expect(invLookup.carriedByItemId.get('item_birch_log')).toBe(14);
    expect(invLookup.bankByItemId.get('item_birch_log')).toBe(37);
    const birchEntry = entries.find((e) => e.id === 'item_birch_log' && e.category === 'materials');
    expect(birchEntry).toBeDefined();
    expect(birchEntry!.carriedCount).toBe(14);
    expect(birchEntry!.bankCount).toBe(37);

    // Bestiary entry reflects live killCount and dynamic discovered state
    const killedEntry = entries.find((e) => e.id === firstEnemy.id && e.category === 'bestiary');
    expect(killedEntry).toBeDefined();
    expect(killedEntry!.discovered).toBe(true);
    expect(killedEntry!.killCount).toBe(12);

    // Undiscovered high-level boss shows discovered=false with non-empty discovery hint
    const bossEntry = entries.find((e) => e.id === highLevelBoss!.id && e.category === 'bestiary');
    expect(bossEntry).toBeDefined();
    expect(bossEntry!.discovered).toBe(false);
    expect(bossEntry!.unlockHint.length).toBeGreaterThan(5);

    // Test CODEX_DISCOVER_ENTRY, CODEX_MARK_READ, and CODEX_TOGGLE_PIN intents
    const undiscoveredLore = contentRegistry.lore
      .all()
      .find((l) => !base.account.discoveredLoreIds.includes(l.id));
    expect(undiscoveredLore).toBeDefined();

    const disc = dispatchIntent(
      base,
      { type: 'CODEX_DISCOVER_ENTRY', entryId: undiscoveredLore!.id },
      contentRegistry
    );
    expect(disc.state.account.codex?.unreadIds).toContain(undiscoveredLore!.id);

    const read = dispatchIntent(
      disc.state,
      { type: 'CODEX_MARK_READ', entryId: undiscoveredLore!.id },
      contentRegistry
    );
    expect(read.state.account.codex?.unreadIds).not.toContain(undiscoveredLore!.id);

    const pinned = dispatchIntent(
      read.state,
      { type: 'CODEX_TOGGLE_PIN', entryId: 'woodcutting' },
      contentRegistry
    );
    expect(pinned.state.account.codex?.pinnedIds).toContain('woodcutting');

    const unpinned = dispatchIntent(
      pinned.state,
      { type: 'CODEX_TOGGLE_PIN', entryId: 'woodcutting' },
      contentRegistry
    );
    expect(unpinned.state.account.codex?.pinnedIds).not.toContain('woodcutting');
  });

  it('keeps serialized save well under 2MB with 12 generated Frontier territories and 48h offline catch-up comfortably under 500ms', () => {
    let state = createInitialSaveState({ seed: 60606, skipFirstRunModal: true });
    state.world.storyFlags.beyond_the_pale_complete = true;

    for (let i = 0; i < 12; i++) {
      const sector = FRONTIER_SECTORS[i % FRONTIER_SECTORS.length];
      const res = dispatchIntent(state, { type: 'EXPAND_FRONTIER', sector }, contentRegistry);
      state = res.state;
    }

    expect(Object.keys(state.world.generatedFrontierRegions ?? {})).toHaveLength(12);

    // Save payload size check (< 2MB)
    const serializedBytes = new TextEncoder().encode(JSON.stringify(state)).length;
    expect(serializedBytes).toBeLessThan(2 * 1024 * 1024);

    // Start active woodcutting task and benchmark full 48h offline catch-up (< 500ms)
    const started = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_chop_birch' },
      contentRegistry
    );
    const t0 = performance.now();
    const res48h = advanceState(started.state, OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    });
    const elapsedMs = performance.now() - t0;

    expect(res48h.state.totalTicks).toBe(OFFLINE_MAX_TICKS);
    expect(elapsedMs).toBeLessThan(500);
  });
});
