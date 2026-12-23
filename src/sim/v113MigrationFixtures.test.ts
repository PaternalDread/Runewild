import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { exportSaveToString, importSaveFromString, migrateSaveState } from './migrations';
import { createInitialSaveState } from './stateFactory';
import { dispatchIntent } from './engine';
import type { SaveState } from '../types/schema';

describe('Runewild v1.3.0 — Anonymized Migration Fixtures & Idempotency', () => {
  function assertIdempotentMigration(input: unknown) {
    const first = migrateSaveState(input, contentRegistry);
    expect(first.ok).toBe(true);
    expect(first.state).toBeDefined();

    const second = migrateSaveState(structuredClone(first.state!), contentRegistry);
    expect(second.ok).toBe(true);
    expect(second.state).toEqual(first.state);
    return first.state!;
  }

  it('migrates legacy RW1: serialized save idempotently without data loss', () => {
    const base = createInitialSaveState({ seed: 11301, skipFirstRunModal: true });
    const legacy = dispatchIntent(base, {
      type: 'COMPLETE_FIRST_RUN_CREATION',
      name: 'AnonHero',
      raceId: 'valeri',
      classId: 'warrior',
    }).state;
    legacy.contentVersion = '1.0.0';
    legacy.characters[legacy.activeCharacterId].carriedGold = 420;
    legacy.account.currencies.gold = 1200;

    const rw1 = exportSaveToString(legacy);
    expect(rw1.startsWith('RW1:')).toBe(true);

    const imported = importSaveFromString(rw1, contentRegistry);
    expect(imported.ok).toBe(true);
    expect(imported.state).toBeDefined();
    expect(imported.state!.characters[imported.state!.activeCharacterId].carriedGold).toBe(420);
    expect(imported.state!.account.currencies.gold).toBe(1200);

    // Re-migrating the migrated save must be bit-for-bit identical
    const second = migrateSaveState(structuredClone(imported.state!), contentRegistry);
    expect(second.ok).toBe(true);
    expect(second.state).toEqual(imported.state);
  });

  it('migrates anonymized mid-tier party save fixture idempotently', () => {
    let state: SaveState = createInitialSaveState({ seed: 11302, skipFirstRunModal: true });
    state = dispatchIntent(state, {
      type: 'COMPLETE_FIRST_RUN_CREATION',
      name: 'PartyLead',
      raceId: 'dweorg',
      classId: 'warrior',
    }).state;
    state = dispatchIntent(state, {
      type: 'CREATE_CHARACTER',
      name: 'PartyAlt1',
      raceId: 'valeri',
      classId: 'mage',
    }).state;
    state = dispatchIntent(state, {
      type: 'CREATE_CHARACTER',
      name: 'PartyAlt2',
      raceId: 'valeri',
      classId: 'ranger',
    }).state;
    const ids = Object.keys(state.characters);
    state = dispatchIntent(state, {
      type: 'FORM_PARTY',
      memberIds: ids.slice(1),
      mode: 'gathering',
    }).state;
    state.contentVersion = '1.1.0';
    state.characters[ids[0]].skills.mining = { level: 45, xp: 1200 };
    state.characters[ids[1]].skills.woodcutting = { level: 40, xp: 800 };

    const migrated = assertIdempotentMigration(state);
    expect(Object.keys(migrated.characters)).toHaveLength(3);
    expect(migrated.characters[ids[0]].skills.mining.level).toBe(45);
    expect(migrated.characters[ids[1]].skills.woodcutting.level).toBe(40);
    expect(migrated.account.partyState?.members.length).toBeGreaterThanOrEqual(2);
  });

  it('migrates anonymized high-floor bank & heirloom fixture idempotently', () => {
    let state: SaveState = createInitialSaveState({ seed: 11303, skipFirstRunModal: true });
    state = dispatchIntent(state, {
      type: 'COMPLETE_FIRST_RUN_CREATION',
      name: 'VaultKeeper',
      raceId: 'valeri',
      classId: 'cleric',
    }).state;
    state.contentVersion = '1.1.1';
    state.account.deepestInfiniteDungeonFloor = 42;
    state.account.activeWorldTier = 4;
    state.account.currencies.gold = 950_000;
    state.sharedBank.maxSlots = 120;
    state.sharedBank.items.push({
      instanceId: 'fixture_bank_mat_1',
      itemId: 'item_copper_ore',
      tier: 'common',
      quantity: 500,
    });
    state.sharedBank.items.push({
      instanceId: 'fixture_bank_locked_1',
      itemId: 'item_steel_longsword',
      tier: 'rare',
      quantity: 1,
      durability: 180,
      maxDurability: 200,
      locked: true,
    });

    const migrated = assertIdempotentMigration(state);
    expect(migrated.account.deepestInfiniteDungeonFloor).toBe(42);
    expect(migrated.account.currencies.gold).toBe(950_000);
    expect(migrated.sharedBank.items.some((i) => i.instanceId === 'fixture_bank_locked_1' && i.locked)).toBe(true);
    expect(migrated.sharedBank.items.find((i) => i.itemId === 'item_copper_ore')?.quantity).toBe(500);
  });
});
