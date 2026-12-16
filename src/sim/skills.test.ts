import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { contentRegistry, createContentRegistry } from '../registry/contentRegistry';
import { MAX_OFFLINE_TICKS } from './clock';
import { advanceState, dispatchIntent } from './engine';
import { unlockPassivesForTesting } from './passives';
import {
  addItemToInventory,
  computeSkillBonuses,
} from './skills';
import { createInitialSaveState } from './stateFactory';
import { applyXpGain, getEffectiveMasteryLevel, xpForLevel } from './xp';

describe('Runewild M3 — Skill System, Mastery Cap, 5 Passives & Action Queue', () => {
  it('supports uncapped long-tail XP curves past Lv 100+ with per-skill differentiation', () => {
    const wcSkill = contentRegistry.skills.get('woodcutting')!;
    const smithSkill = contentRegistry.skills.get('smithing')!;

    // Per-skill curves differ (smithing baseXp 95 vs woodcutting baseXp 80)
    expect(xpForLevel(1, smithSkill.xpCurve)).toBeGreaterThan(
      xpForLevel(1, wcSkill.xpCurve)
    );

    // No hard cap past Lv 100: levels 105, 130, 150 remain finite and strictly increasing
    const xp99 = xpForLevel(99, wcSkill.xpCurve);
    const xp100 = xpForLevel(100, wcSkill.xpCurve);
    const xp105 = xpForLevel(105, wcSkill.xpCurve);
    const xp130 = xpForLevel(130, wcSkill.xpCurve);
    const xp150 = xpForLevel(150, wcSkill.xpCurve);

    expect(Number.isFinite(xp150)).toBe(true);
    expect(xp100).toBeGreaterThan(xp99);
    expect(xp105).toBeGreaterThan(xp100);
    expect(xp130).toBeGreaterThan(xp105);
    expect(xp150).toBeGreaterThan(xp130);

    // Soft-cap damping: growth factor from 100->110 is gentler than pure exponential continuation
    const pureExp110 = wcSkill.xpCurve.baseXp * Math.pow(wcSkill.xpCurve.growthRate, 109);
    const actual110 = xpForLevel(110, wcSkill.xpCurve);
    expect(actual110).toBeLessThan(pureExp110);

    // applyXpGain crosses past level 100+ cleanly
    const res = applyXpGain({ level: 100, xp: 0 }, actual110 * 5, wcSkill.xpCurve);
    expect(res.leveledUp).toBe(true);
    expect(res.newLevel).toBeGreaterThan(102);
  });

  it('caps effective Mastery level at current Skill level while preserving earned Mastery persistence', () => {
    expect(getEffectiveMasteryLevel(40, 5)).toBe(5);
    expect(getEffectiveMasteryLevel(40, 40)).toBe(40);
    expect(getEffectiveMasteryLevel(40, 65)).toBe(40);

    const state = createInitialSaveState({ seed: 1010 });
    // Simulate a prestiged / reset character whose account still holds Lv 40 mastery
    state.account.masteryTracks.mast_chop_birch = { level: 40, xp: 0 };
    state.characters.char_primary.skills.woodcutting = { level: 5, xp: 0 };

    const action = contentRegistry.actions.get('act_chop_birch')!;
    const cappedBonuses = computeSkillBonuses(
      state.characters.char_primary,
      state.account,
      action,
      contentRegistry
    );
    expect(cappedBonuses.effectiveMasteryLevel).toBe(5);
    // Checkpoint at Lv 25 must NOT trigger while effective level is capped at 5
    expect(cappedBonuses.speedPct).toBeCloseTo(5 * 0.2, 5);

    // Re-leveling woodcutting to Lv 30 unlocks effective Lv 30 + Lv 25 checkpoint (+5% speed)
    state.characters.char_primary.skills.woodcutting = { level: 30, xp: 0 };
    const restoredBonuses = computeSkillBonuses(
      state.characters.char_primary,
      state.account,
      action,
      contentRegistry
    );
    expect(restoredBonuses.effectiveMasteryLevel).toBe(30);
    expect(restoredBonuses.speedPct).toBeCloseTo(30 * 0.2 + 5, 5);
  });

  it('resolves all 8 canonical MVP skills including all 4 combat skills with zero empty skills', () => {
    const canonicalIds = [
      'woodcutting',
      'mining',
      'smithing',
      'cooking',
      'attack',
      'strength',
      'defense',
      'constitution',
    ];

    for (const skillId of canonicalIds) {
      const skill = contentRegistry.skills.get(skillId);
      expect(skill).toBeDefined();
      expect(skill!.actionIds.length).toBeGreaterThan(0);

      const actionId = skill!.actionIds[0];
      let s = createInitialSaveState({ seed: 2026 });
      // Seed required inputs for processing skills so each canonical skill completes multiple cycles
      if (skillId === 'smithing') {
        addItemToInventory(s.characters.char_primary.inventory, 'item_copper_ore', 20);
      } else if (skillId === 'cooking') {
        addItemToInventory(s.characters.char_primary.inventory, 'item_raw_venison', 20);
        addItemToInventory(s.characters.char_primary.inventory, 'item_birch_log', 20);
      }

      s = dispatchIntent(s, {
        type: 'START_ACTIVE_TASK',
        kind: 'skill',
        targetId: actionId,
      }).state;

      const stepped = advanceState(s, 200);
      const char = stepped.state.characters.char_primary;
      const completedCycles = stepped.events.filter(
        (e) => e.type === 'ACTIVE_CYCLE_COMPLETED'
      ).length;
      expect(completedCycles).toBeGreaterThanOrEqual(4);
      expect(char.skills[skillId].level).toBeGreaterThanOrEqual(1);
      expect(char.skills[skillId].xp + (char.skills[skillId].level - 1) * 80).toBeGreaterThan(0);
      expect(
        stepped.state.account.masteryTracks[contentRegistry.actions.get(actionId)!.masteryId]
      ).toBeDefined();
    }
  });

  it('handles failure rules, waste items, and cross-skill synergy bonuses', () => {
    let base = createInitialSaveState({ seed: 8844 });
    // Level woodcutting & mining to 20 -> +4% + +4% = +8% yield synergy on smithing
    base.characters.char_primary.skills.woodcutting = { level: 20, xp: 0 };
    base.characters.char_primary.skills.mining = { level: 20, xp: 0 };

    const smithBonuses = computeSkillBonuses(
      base.characters.char_primary,
      base.account,
      contentRegistry.actions.get('act_smelt_copper_bar')!,
      contentRegistry
    );
    expect(smithBonuses.yieldPct).toBeCloseTo(8, 5);

    // Run 60 cycles of Cooking (10% failure chance) and confirm both rations and charred scraps occur
    addItemToInventory(base.characters.char_primary.inventory, 'item_raw_venison', 60);
    addItemToInventory(base.characters.char_primary.inventory, 'item_birch_log', 60);
    base = dispatchIntent(base, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_cook_hearth_ration',
    }).state;

    const cooked = advanceState(base, 60 * 30);
    const inv = cooked.state.characters.char_primary.inventory;
    const rations = inv.find((i) => i.itemId === 'item_hearth_ration')?.quantity ?? 0;
    const scraps = inv.find((i) => i.itemId === 'item_charred_scraps')?.quantity ?? 0;
    expect(rations).toBeGreaterThan(0);
    expect(scraps).toBeGreaterThan(0);
  });

  it('runs 5 concurrent Passive Slots alongside an active task, respects partyPaused, and wakes waiting slots', () => {
    let state = unlockPassivesForTesting(createInitialSaveState({ seed: 3311 }));

    // Active task: Attack drill
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_drill_attack_stance',
    }).state;

    // Assign all 5 passive slots (note slot 2 blast furnace starts waiting for copper ore!)
    const passives = [
      'passive_lumber_camp',
      'passive_clockwork_mining_rig',
      'passive_blast_furnace',
      'passive_stone_lift_rig',
      'passive_endurance_march',
    ];
    for (let i = 0; i < 5; i++) {
      state = dispatchIntent(state, {
        type: 'ASSIGN_PASSIVE_SLOT',
        slotIndex: i,
        passiveId: passives[i],
      }).state;
    }

    // Slot 2 (blast furnace) starts waiting because inventory has 0 copper ore
    expect(state.characters.char_primary.passiveSlots[2].waitingForInputs).toBe(true);

    // Advance 600 ticks: slot 1 mines copper ore, waking slot 2 blast furnace to smelt copper ingots
    const res = advanceState(state, 600);
    const char = res.state.characters.char_primary;
    expect(char.activeTask.cyclesCompleted).toBe(15);
    for (let i = 0; i < 5; i++) {
      expect(char.passiveSlots[i].cyclesCompleted).toBeGreaterThan(0);
    }
    expect(
      char.inventory.some((item) => item.itemId === 'item_copper_ingot' && item.quantity > 0)
    ).toBe(true);

    // Pausing character halts active task while keeping all 5 passives running
    const paused = structuredClone(res.state);
    paused.characters.char_primary.partyPaused = true;
    const afterPause = advanceState(paused, 240).state;
    expect(afterPause.characters.char_primary.activeTask.cyclesCompleted).toBe(
      char.activeTask.cyclesCompleted
    );
    expect(afterPause.characters.char_primary.passiveSlots[0].cyclesCompleted).toBeGreaterThan(
      char.passiveSlots[0].cyclesCompleted
    );
  });

  it('enforces Action Queue lock/unlock and transitions across count, target_level, and resource_exhausted stop conditions', () => {
    let state = createInitialSaveState({ seed: 7788 });

    // Locked initially -> ENQUEUE_ACTION is rejected
    const rejected = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      targetId: 'act_chop_birch',
      stopCondition: { type: 'count', targetCount: 3 },
    });
    expect(rejected.state.characters.char_primary.actionQueue).toHaveLength(0);

    // Milestone unlock via Mining Lv 10
    let miner = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_mine_copper',
    }).state;
    miner = advanceState(miner, 30 * 100).state; // plenty of cycles to reach Mining Lv 10
    expect(miner.characters.char_primary.skills.mining.level).toBeGreaterThanOrEqual(10);
    expect(miner.account.unlockedMilestoneIds).toContain('ms_mining_10');
    expect(miner.account.unlockedAutomationIds).toContain('action_queue');

    // Also verify explicit gold unlock path works from fresh state
    state = dispatchIntent(state, {
      type: 'UNLOCK_AUTOMATION',
      automationId: 'action_queue',
      goldCost: 25,
    }).state;
    expect(state.account.unlockedAutomationIds).toContain('action_queue');
    expect(state.characters.char_primary.carriedGold).toBe(25);

    // Seed 3 copper ore for resource_exhausted stop test (2 ore per smelt -> 1 smelt completes, 2nd runs out)
    addItemToInventory(state.characters.char_primary.inventory, 'item_copper_ore', 3);

    // Enqueue 3 entries covering all 3 stop condition variants:
    // 1) count: 2 cycles of chop birch
    state = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      targetId: 'act_chop_birch',
      stopCondition: { type: 'count', targetCount: 2 },
    }).state;
    // 2) target_level: mine copper until mining Lv 2
    state = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      targetId: 'act_mine_copper',
      stopCondition: { type: 'target_level', skillId: 'mining', targetLevel: 2 },
    }).state;
    // 3) resource_exhausted: smelt copper bars until copper ore runs out
    state = dispatchIntent(state, {
      type: 'ENQUEUE_ACTION',
      targetId: 'act_smelt_copper_bar',
      stopCondition: { type: 'resource_exhausted' },
    }).state;

    const progressed = advanceState(state, 1000);
    const reasons = progressed.events
      .filter((e) => e.type === 'QUEUE_ADVANCED')
      .map((e) => (e.type === 'QUEUE_ADVANCED' ? e.reason : ''));

    expect(reasons).toContain('count');
    expect(reasons).toContain('target_level');
    expect(reasons).toContain('resource_exhausted');
    expect(progressed.state.characters.char_primary.skills.mining.level).toBeGreaterThanOrEqual(2);
    expect(progressed.state.characters.char_primary.actionQueue).toHaveLength(0);
    expect(progressed.state.characters.char_primary.activeTask.kind).toBe('idle');
  });

  it('preserves in-progress ActionSnapshot parameters if registry definitions change mid-cycle', () => {
    const started = dispatchIntent(createInitialSaveState({ seed: 909 }), {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;

    // Advance partway (15 of 30 ticks)
    const halfway = advanceState(started, 15).state;
    expect(halfway.characters.char_primary.activeTask.progressTicks).toBe(15);

    // Mutate registry copy so act_chop_birch grants 999 XP and 100 ticks
    const modifiedBundle = structuredClone(SHIPPED_CONTENT_BUNDLE);
    const birchDef = modifiedBundle.actions.find((a) => a.id === 'act_chop_birch')!;
    birchDef.xp = 999;
    birchDef.durationTicks = 100;
    const alteredRegistry = createContentRegistry(modifiedBundle);

    // Finish remaining 15 ticks of the snapshotted 30-tick cycle
    const finished = advanceState(halfway, 15, alteredRegistry);
    const cycleEvent = finished.events.find((e) => e.type === 'ACTIVE_CYCLE_COMPLETED');
    expect(cycleEvent).toBeDefined();
    if (cycleEvent && cycleEvent.type === 'ACTIVE_CYCLE_COMPLETED') {
      // Snapshotted cycle must resolve with original 14 XP, NOT altered 999 XP
      expect(cycleEvent.xpGained).toBe(14);
    }
    // Next cycle picks up the updated registry duration
    expect(finished.state.characters.char_primary.activeTask.durationTicks).toBe(100);
  });

  it('maintains tick-by-tick vs batched parity, immutability, and 48h offline < 500ms budget with full M3 skills + 5 passives', () => {
    let initial = unlockPassivesForTesting(createInitialSaveState({ seed: 5150 }));
    initial = dispatchIntent(initial, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 1,
      passiveId: 'passive_clockwork_mining_rig',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 2,
      passiveId: 'passive_blast_furnace',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 3,
      passiveId: 'passive_sparring_dummy',
    }).state;
    initial = dispatchIntent(initial, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 4,
      passiveId: 'passive_endurance_march',
    }).state;

    const initialSnapshot = JSON.stringify(initial);

    // Tick-by-tick vs batched parity across 200 ticks
    let stepped = structuredClone(initial);
    for (let i = 0; i < 200; i++) {
      stepped = advanceState(stepped, 1).state;
    }
    const batched = advanceState(initial, 200).state;
    expect(stepped).toEqual(batched);
    expect(JSON.stringify(initial)).toBe(initialSnapshot);

    // 48h offline benchmark (1,728,000 ticks) with active task + 5 live passives
    const t0 = performance.now();
    const offline48h = advanceState(initial, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;

    expect(offline48h.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(offline48h.state.characters.char_primary.skills.woodcutting.level).toBeGreaterThan(20);
    expect(elapsedMs).toBeLessThan(500);
  });
});
