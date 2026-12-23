import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  EXPORT_ACTIVITY_FEED_CAP,
  PRE_IMPORT_BACKUP_KEY,
  buildSaveFileEnvelope,
  clampClockSkewTimestamp,
  parseImportedSaveContent,
  serializeSaveFileEnvelope,
  sha256Hex,
} from '../persistence/fileSave';
import { contentRegistry } from '../registry/contentRegistry';
import { startCombatOnDraft } from './combat';
import { advanceState, dispatchIntent } from './engine';
import { addItemToInventory } from './skills';
import { exportSaveToString } from './migrations';
import {
  derivePartyModeFromLeaderTask,
  isLeaderInSafeModeSwitchBoundary,
  syncLeaderFollowAutoModeOnDraft,
} from './party';
import { createInitialSaveState } from './stateFactory';
import { sortByLevelTierName, warnIfOutOfLevelOrder } from '../utils/sortHelpers';

describe('Runewild v1.1.2 — Universal File Save, Respawn, Leader-Follow, Tool Gates & QoL', () => {
  it('computes FIPS 180-4 SHA-256 matching Node crypto bit-for-bit', () => {
    for (const sample of ['', 'runewild', 'Kaeldrin — v1.1.2', JSON.stringify({ a: 1, b: [2, 3] })]) {
      const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(sha256Hex(sample)).toBe(expected);
    }
  });

  it('builds a valid runewild-save JSON v2 envelope and trims pendingActivityFeedEntries on copy only', () => {
    const state = createInitialSaveState({ seed: 20261222, skipFirstRunModal: true });
    state.account.pendingActivityFeedEntries = Array.from({ length: 80 }, (_, i) => `Entry ${i}`);

    const { filename, json, envelope } = serializeSaveFileEnvelope(
      state,
      new Date('2026-12-22T12:00:00.000Z')
    );

    expect(filename).toBe('runewild-save-2026-12-22.json');
    expect(envelope.format).toBe('runewild-save');
    expect(envelope.schemaVersion).toBe(2);
    expect(envelope.contentVersion).toBe('1.4.0');
    expect(envelope.payload.account.pendingActivityFeedEntries).toHaveLength(EXPORT_ACTIVITY_FEED_CAP);
    // Live state must remain untouched
    expect(state.account.pendingActivityFeedEntries).toHaveLength(80);
    // Verify checksum
    const expectedHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(envelope.payload), 'utf8')
      .digest('hex');
    expect(envelope.checksum).toBe(expectedHash);

    // Strip BOM + CRLF normalization on import
    const bomCrlf = `\uFEFF${json.replace(/\n/g, '\r\n')}`;
    const parsed = parseImportedSaveContent(bomCrlf, contentRegistry);
    expect(parsed.ok).toBe(true);
    expect(parsed.sourceFormat).toBe('json-v2');
    expect(parsed.checksumValid).toBe(true);
    expect(parsed.state?.contentVersion).toBe('1.4.0');
  });

  it('rejects tampered SHA-256 save envelopes and supports legacy RW1 fallback', () => {
    const state = createInitialSaveState({ seed: 42, skipFirstRunModal: true });
    const env = buildSaveFileEnvelope(state);
    env.payload.totalTicks += 999; // tamper payload without recomputing checksum
    const tampered = parseImportedSaveContent(JSON.stringify(env), contentRegistry);
    expect(tampered.ok).toBe(false);
    expect(tampered.checksumValid).toBe(false);

    // Legacy RW1 fallback
    const rw1 = exportSaveToString(state);
    const legacy = parseImportedSaveContent(rw1, contentRegistry);
    expect(legacy.ok).toBe(true);
    expect(legacy.sourceFormat).toBe('rw1-legacy');
    expect(legacy.checksumValid).toBe(true);
  });

  it('clamps future clock-skew lastSavedAtEpochMs timestamps safely on import', () => {
    const now = 1_800_000_000_000;
    const future = clampClockSkewTimestamp(now + 60_000 * 60, now);
    expect(future.wasClamped).toBe(true);
    expect(future.clampedEpochMs).toBe(now);

    const state = createInitialSaveState({ seed: 99, skipFirstRunModal: true });
    state.lastSavedAtEpochMs = now + 999_999;
    const { json } = serializeSaveFileEnvelope(state);
    const preview = parseImportedSaveContent(json, contentRegistry, now);
    expect(preview.ok).toBe(true);
    expect(preview.clockSkewClamped).toBe(true);
    expect(preview.state?.lastSavedAtEpochMs).toBe(now);
    expect(PRE_IMPORT_BACKUP_KEY).toBe('runewild_pre_import_backup');
  });

  it('rolls a 5.0-10.0s (50-100 ticks) respawn delay ONLY in open-world combat', () => {
    let state = createInitialSaveState({ seed: 777, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    const region = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const openEnemy = contentRegistry.enemies.get(region.enemyIds[0])!;

    const started = startCombatOnDraft({
      state,
      character: char,
      regionId: region.id,
      enemyId: openEnemy.id,
      registry: contentRegistry,
      events: [],
    });
    expect(started).toBe(true);
    // Force kill on next tick via lethal attack
    char.combatState!.enemyHp = 1;
    char.combatState!.autoAttackEnabled = true;
    char.combatState!.playerAttackProgressTicks = 999;
    char.combatState!.enemyAttackProgressTicks = 0;

    // Advance until enemy killed (or respawn begins)
    const afterKill = advanceState(state, 5, contentRegistry, { isOffline: false });
    const postChar = afterKill.state.characters[charId];
    const rem = postChar.activeTask.respawnTicksRemaining ?? 0;
    const dur = postChar.activeTask.respawnDurationTicks ?? 0;
    expect(dur).toBeGreaterThanOrEqual(50);
    expect(dur).toBeLessThanOrEqual(100);
    expect(rem).toBeGreaterThan(0);
    expect(rem).toBeLessThanOrEqual(dur);

    // Attacks stay paused while respawn counts down
    const enemyHpBefore = postChar.combatState!.enemyHp;
    const midRespawn = advanceState(afterKill.state, 10, contentRegistry, { isOffline: false });
    const midChar = midRespawn.state.characters[charId];
    expect(midChar.combatState!.enemyHp).toBe(enemyHpBefore);
    expect((midChar.activeTask.respawnTicksRemaining ?? 0)).toBeLessThan(rem);

    // Finish respawn cleanly
    const afterRespawn = advanceState(midRespawn.state, 110, contentRegistry, { isOffline: false });
    expect(afterRespawn.state.characters[charId].activeTask.respawnTicksRemaining).toBeUndefined();
  });

  it('tracks leaderFollowAuto, locks on manual mode change, and defers switches mid-dungeon', () => {
    let state = createInitialSaveState({ seed: 123, skipFirstRunModal: true });
    // Create second character
    const created = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Lyra', raceId: 'vaelari', classId: 'ranger' },
      contentRegistry
    );
    state = created.state;
    const altId = Object.keys(state.characters).find((id) => id !== state.activeCharacterId)!;

    // Form party (leaderFollowAuto defaults true)
    const formed = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'combat', memberIds: [altId] },
      contentRegistry
    );
    state = formed.state;
    expect(state.account.partyState?.leaderFollowAuto).toBe(true);

    const leader = state.characters[state.activeCharacterId];
    leader.activeTask = { kind: 'craft', progressTicks: 0, durationTicks: 20, cyclesCompleted: 0 };
    expect(derivePartyModeFromLeaderTask(leader, contentRegistry)).toBe('crafting');
    expect(isLeaderInSafeModeSwitchBoundary(leader)).toBe(true);
    syncLeaderFollowAutoModeOnDraft({ state, registry: contentRegistry, events: [] });
    expect(state.account.partyState?.mode).toBe('crafting');

    // Manual override locks mode
    const manual = dispatchIntent(
      state,
      { type: 'SET_PARTY_MODE', mode: 'gathering', manualOverride: true },
      contentRegistry
    );
    state = manual.state;
    expect(state.account.partyState?.leaderFollowAuto).toBe(false);
    expect(state.account.partyState?.mode).toBe('gathering');

    // Deferred switch when leader is mid-dungeon
    const dg = contentRegistry.dungeons.all().find((d) => !d.isRaid)!;
    state.characters[state.activeCharacterId].combatState = {
      regionId: 'oakhaven_reach',
      enemyId: contentRegistry.enemies.all()[0].id,
      enemyHp: 50,
      enemyMaxHp: 50,
      enemyShield: 0,
      playerShield: 0,
      autoAttackEnabled: true,
      playerAttackProgressTicks: 0,
      enemyAttackProgressTicks: 0,
      resourceTickProgress: 0,
      abilityCooldowns: {},
      enemyAbilityCooldowns: {},
      playerStatuses: [],
      enemyStatuses: [],
      activeBossPhaseIndex: -1,
      queuedAbilityId: null,
      kills: 0,
      deaths: 0,
      summaryLog: [],
      dungeonRun: {
        dungeonId: dg.id,
        currentRoomId: dg.rooms[0]?.id ?? 'room_1',
        visitedRoomIds: [],
        clearedRoomIds: [],
        enemyQueue: [],
        awaitingBranchChoice: false,
        completed: false,
      },
    };
    const resumed = dispatchIntent(
      state,
      { type: 'UPDATE_PARTY_SETTINGS', patch: { leaderFollowAuto: true } },
      contentRegistry
    );
    expect(resumed.state.account.partyState?.pendingAutoPartyMode).toBe('dungeon');
    expect(resumed.state.account.partyState?.mode).toBe('gathering'); // deferred safely!
  });

  it('enforces T2+ tool gates on ENQUEUE_ACTION and ASSIGN_PASSIVE_SLOT', () => {
    let state = createInitialSaveState({ seed: 303, skipFirstRunModal: true });
    state.account.unlockedAutomationIds.push('action_queue');
    const char = state.characters[state.activeCharacterId];
    const t2Action = contentRegistry.actions
      .all()
      .find((a) => a.toolReq && a.toolReq.minTier >= 2)!;
    expect(t2Action).toBeDefined();
    char.skills[t2Action.skillId].level = 500;
    char.toolBelt = {}; // no tool equipped

    const qRes = dispatchIntent(
      state,
      {
        type: 'ENQUEUE_ACTION',
        kind: 'skill',
        targetId: t2Action.id,
        stopCondition: { type: 'count', targetCount: 1 },
      },
      contentRegistry
    );
    expect(qRes.state.characters[char.id].actionQueue).toHaveLength(0);

    const passive = contentRegistry.passives.all().find((p) => p.actionId === t2Action.id);
    if (passive) {
      char.unlockedPassiveIds = [...(char.unlockedPassiveIds ?? []), passive.id];
      const pRes = dispatchIntent(
        state,
        { type: 'ASSIGN_PASSIVE_SLOT', slotIndex: 0, passiveId: passive.id },
        contentRegistry
      );
      expect(pRes.state.characters[char.id].passiveSlots[0].passiveId).toBeNull();
    }
  });

  it('deposits only unlocked materials via DEPOSIT_ALL_MATERIALS', () => {
    let state = createInitialSaveState({ seed: 555, skipFirstRunModal: true });
    const char = state.characters[state.activeCharacterId];
    const rawMat = contentRegistry.items.all().find((i) => i.kind === 'raw')!;
    const gear = contentRegistry.items.all().find((i) => i.kind === 'equipment')!;
    addItemToInventory(char.inventory, rawMat.id, 10, contentRegistry);
    addItemToInventory(char.inventory, rawMat.id, 5, contentRegistry);
    char.inventory.push({
      instanceId: 'locked_mat_test',
      itemId: rawMat.id,
      tier: 'common',
      quantity: 3,
      locked: true,
    });
    addItemToInventory(char.inventory, gear.id, 1, contentRegistry);

    const res = dispatchIntent(state, { type: 'DEPOSIT_ALL_MATERIALS' }, contentRegistry);
    const afterChar = res.state.characters[char.id];
    // Locked material and gear remain in bag
    expect(afterChar.inventory.some((i) => i.instanceId === 'locked_mat_test')).toBe(true);
    expect(afterChar.inventory.some((i) => i.itemId === gear.id)).toBe(true);
    // Unlocked material moved to Shared Bank
    expect(res.state.sharedBank.items.some((i) => i.itemId === rawMat.id)).toBe(true);
  });

  it('sorts strictly by (level, tier, name) and detects out-of-order inputs', () => {
    const unsorted = [
      { level: 10, tier: 2, name: 'Beta' },
      { level: 5, tier: 3, name: 'Zeta' },
      { level: 10, tier: 2, name: 'Alpha' },
      { level: 10, tier: 1, name: 'Gamma' },
    ];
    expect(warnIfOutOfLevelOrder('test', unsorted, (x) => x)).toBe(true);
    const sorted = sortByLevelTierName(unsorted, (x) => x);
    expect(sorted.map((x) => x.name)).toEqual(['Zeta', 'Gamma', 'Alpha', 'Beta']);
    expect(warnIfOutOfLevelOrder('test-sorted', sorted, (x) => x)).toBe(false);
  });
});
