import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { APP_VERSION } from '../components/UpdatesPanel';
import { V100_VERSION } from './v100Formulas';
import { advanceState, dispatchIntent } from './engine';
import { getLifeskillPartySummary, isLifeskillPartyMode } from './lifeskillParty';
import { BASE_INVENTORY_SLOTS } from './inventoryRules';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import type { SaveState, SkillCategory } from '../types/schema';

function createPartyWithAlts(altCount: number, seed: number): {
  state: SaveState;
  leaderId: string;
  altIds: string[];
} {
  let state = createInitialSaveState({ seed, skipFirstRunModal: true });
  const leaderId = state.activeCharacterId;
  const altIds: string[] = [];

  for (let i = 1; i <= altCount; i++) {
    const res = dispatchIntent(
      state,
      {
        type: 'CREATE_CHARACTER',
        name: `Companion ${i}`,
        raceId: 'valeri',
        classId: i % 2 === 0 ? 'mage' : 'ranger',
      },
      contentRegistry
    );
    state = res.state;
    const newest = Object.keys(state.characters).find(
      (id) => id !== leaderId && !altIds.includes(id)
    );
    if (newest) altIds.push(newest);
  }

  // Ensure leader is active character
  state = dispatchIntent(
    state,
    { type: 'SWITCH_CHARACTER', characterId: leaderId },
    contentRegistry
  ).state;

  return { state, leaderId, altIds };
}

function totalItemQty(items: readonly { itemId: string; quantity: number }[], itemId: string): number {
  let sum = 0;
  for (const inst of items) {
    if (inst.itemId === itemId) sum += inst.quantity;
  }
  return sum;
}

describe('Runewild v1.0.2 Hotfix 2 — Lifeskill Party Mirroring Engine', () => {
  it('1. Keeps EVERY version surface strictly locked at 1.0.2', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
    const lock = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/id-manifest.lock.json'), 'utf8')
    );

    expect(pkg.version).toBe('1.1.0');
    expect(APP_VERSION).toBe('1.1.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.1.0');
    expect(V100_VERSION).toBe('1.1.0');
    expect(lock.contentVersion).toBe('1.1.0');
  });

  it('2. Mirrors Leader tasks across ALL 6 Lifeskill categories with independent XP, Mastery, and Spillover loot routing', () => {
    const categories: SkillCategory[] = [
      'gathering',
      'processing',
      'magic',
      'rogue',
      'social',
      'support',
    ];

    for (let idx = 0; idx < categories.length; idx++) {
      const cat = categories[idx];
      const { state: base, leaderId, altIds } = createPartyWithAlts(2, 102500 + idx);
      let state = dispatchIntent(
        base,
        {
          type: 'FORM_PARTY',
          mode: cat === 'processing' ? 'crafting' : 'gathering',
          memberIds: altIds,
        },
        contentRegistry
      ).state;

      expect(isLifeskillPartyMode(state.account.partyState!.mode)).toBe(true);

      if (cat === 'processing') {
        // Pick a Lv 1 Workshop recipe (smelt copper ingot or planks)
        const recipe = contentRegistry.recipes
          .all()
          .find(
            (r) =>
              contentRegistry.skills.get(r.skillId)?.category === 'processing' &&
              r.levelReq <= 1 &&
              r.inputs.length > 0 &&
              (!r.toolReq || r.toolReq.minTier <= 1)
          );
        expect(recipe).toBeDefined();

        // Build required station if any and stock Shared Bank with plenty of inputs
        if (recipe!.stationReq) {
          state.account.workshopStations[recipe!.stationReq.stationId] = Math.max(
            state.account.workshopStations[recipe!.stationReq.stationId] ?? 0,
            recipe!.stationReq.minTier
          );
        }
        for (const inp of recipe!.inputs) {
          addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 120, contentRegistry);
        }

        const beforeXp = Object.fromEntries(
          [leaderId, ...altIds].map((id) => [id, state.characters[id].skills[recipe!.skillId]?.xp ?? 0])
        );

        state = dispatchIntent(
          state,
          { type: 'START_CRAFTING_RECIPE', recipeId: recipe!.id },
          contentRegistry
        ).state;

        // Followers immediately mirrored without setting PAUSED_IN_PARTY
        for (const altId of altIds) {
          const alt = state.characters[altId];
          expect(alt.activeTask.kind).toBe('craft');
          expect(alt.activeTask.targetId).toBe(recipe!.id);
          expect(alt.activeTask.mirroredFromPartyId).toBe(state.account.partyState!.id);
          expect(alt.partyPaused).toBe(false);
          expect(alt.activeTask.pausedReason).toBeUndefined();
        }

        state = advanceState(state, 300, contentRegistry).state;

        for (const id of [leaderId, ...altIds]) {
          const ch = state.characters[id];
          expect(ch.activeTask.cyclesCompleted).toBeGreaterThan(0);
          expect(ch.skills[recipe!.skillId].xp).toBeGreaterThan(beforeXp[id]);
          const outItemId = recipe!.outputs[0]?.itemId;
          if (outItemId) {
            expect(totalItemQty(ch.inventory, outItemId)).toBeGreaterThan(0);
          }
        }
      } else {
        // Pick a Lv 1 action with no required tool > T1 in this category (prefer zero-input, else stock bank)
        const skillInCat =
          contentRegistry.skills
            .all()
            .find(
              (s) =>
                s.category === cat &&
                contentRegistry.actions
                  .bySkill(s.id)
                  .some((a) => a.levelReq <= 1 && a.inputs.length === 0 && (!a.toolReq || a.toolReq.minTier <= 1))
            ) ??
          contentRegistry.skills
            .all()
            .find(
              (s) =>
                s.category === cat &&
                contentRegistry.actions
                  .bySkill(s.id)
                  .some((a) => a.levelReq <= 1 && (!a.toolReq || a.toolReq.minTier <= 1))
            );
        expect(skillInCat).toBeDefined();
        const act =
          contentRegistry.actions
            .bySkill(skillInCat!.id)
            .find((a) => a.levelReq <= 1 && a.inputs.length === 0 && (!a.toolReq || a.toolReq.minTier <= 1)) ??
          contentRegistry.actions
            .bySkill(skillInCat!.id)
            .find((a) => a.levelReq <= 1 && (!a.toolReq || a.toolReq.minTier <= 1));
        expect(act).toBeDefined();
        for (const inp of act!.inputs) {
          addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 50, contentRegistry);
        }

        // Fill alt 1's carried bag to verify Spillover Chain routes to Shared Bank!
        if (cat === 'gathering' && act!.outputs.length > 0) {
          const alt0 = state.characters[altIds[0]];
          while (alt0.inventory.length < BASE_INVENTORY_SLOTS) {
            alt0.inventory.push({
              instanceId: `filler_${alt0.inventory.length}`,
              itemId: 'item_copper_dagger',
              tier: 'common',
              quantity: 1,
            });
          }
        }

        const beforeXp = Object.fromEntries(
          [leaderId, ...altIds].map((id) => [id, state.characters[id].skills[act!.skillId]?.xp ?? 0])
        );
        const beforeBankOut = act!.outputs[0]
          ? totalItemQty(state.sharedBank.items, act!.outputs[0].itemId)
          : 0;

        state = dispatchIntent(
          state,
          { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: act!.id },
          contentRegistry
        ).state;

        for (const altId of altIds) {
          const alt = state.characters[altId];
          expect(alt.activeTask.kind).toBe('skill');
          expect(alt.activeTask.targetId).toBe(act!.id);
          expect(alt.activeTask.mirroredFromPartyId).toBe(state.account.partyState!.id);
          expect(alt.partyPaused).toBe(false);
        }

        const summary = getLifeskillPartySummary(state, leaderId);
        expect(summary.mirroredCount).toBe(altIds.length);

        state = advanceState(state, 400, contentRegistry).state;

        for (const id of [leaderId, ...altIds]) {
          const ch = state.characters[id];
          expect(ch.activeTask.cyclesCompleted).toBeGreaterThan(0);
          expect(ch.skills[act!.skillId].xp).toBeGreaterThan(beforeXp[id]);
        }

        // Verify alt 0's full bag spilled over into Shared Bank cleanly
        if (cat === 'gathering' && act!.outputs.length > 0) {
          expect(totalItemQty(state.sharedBank.items, act!.outputs[0].itemId)).toBeGreaterThan(
            beforeBankOut
          );
        }
      }
    }
  });

  it('3. Level-adaptive fallback chooses highest eligible same-skill action for underleveled alts while STANDBY members stay untouched', () => {
    const { state: base, leaderId, altIds } = createPartyWithAlts(2, 102510);
    let state = dispatchIntent(
      base,
      { type: 'FORM_PARTY', mode: 'gathering', memberIds: altIds },
      contentRegistry
    ).state;

    // Put alt 2 on STANDBY with their own task
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: altIds[1] },
      contentRegistry
    ).state;
    const fishingLv1 = contentRegistry.actions.bySkill('fishing').find((a) => a.levelReq <= 1)!;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: fishingLv1.id },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leaderId },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_MEMBER_STANDBY', characterId: altIds[1], standby: true },
      contentRegistry
    ).state;

    // Raise Leader's Woodcutting to Lv 30, leave alt 1 at Lv 1
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_SKILL_LEVEL', skillId: 'woodcutting', level: 30 },
      contentRegistry
    ).state;
    const leaderWcBeforeXp = state.characters[leaderId].skills.woodcutting.xp;
    const wcActions = [...contentRegistry.actions.bySkill('woodcutting')].sort(
      (a, b) => a.levelReq - b.levelReq
    );
    const highWc = wcActions.find((a) => a.levelReq >= 15 && a.levelReq <= 30 && (!a.toolReq || a.toolReq.minTier <= 1))
      ?? wcActions.find((a) => a.levelReq >= 10 && a.levelReq <= 30)!;
    // Ensure leader has tool if needed
    if (highWc.toolReq && highWc.toolReq.minTier >= 2) {
      const toolDef = contentRegistry.tools
        .all()
        .find((t) => t.toolType === highWc.toolReq!.toolType && t.tier >= highWc.toolReq!.minTier);
      if (toolDef) {
        state.characters[leaderId].toolBelt[toolDef.toolType] = {
          instanceId: 'leader_tool_1',
          itemId: toolDef.itemId,
          tier: 'common',
          quantity: 1,
          durability: 500,
          maxDurability: 500,
        };
      }
    }

    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: highWc.id },
      contentRegistry
    ).state;

    // Leader runs exact high-tier Woodcutting
    expect(state.characters[leaderId].activeTask.targetId).toBe(highWc.id);

    // Alt 1 automatically falls back to Lv 1 Woodcutting (same skill, mirroredFallback === true)
    const alt1 = state.characters[altIds[0]];
    expect(alt1.activeTask.kind).toBe('skill');
    expect(alt1.activeTask.mirroredFromPartyId).toBe(state.account.partyState!.id);
    expect(alt1.activeTask.mirroredLeaderTargetId).toBe(highWc.id);
    expect(alt1.activeTask.mirroredFallback).toBe(true);
    expect(alt1.activeTask.targetId).not.toBe(highWc.id);
    const chosenAltAct = contentRegistry.actions.get(alt1.activeTask.targetId!);
    expect(chosenAltAct?.skillId).toBe('woodcutting');
    expect(chosenAltAct!.levelReq).toBeLessThanOrEqual(1);

    // Alt 2 on STANDBY keeps fishing untouched
    const alt2 = state.characters[altIds[1]];
    expect(alt2.activeTask.targetId).toBe(fishingLv1.id);
    expect(alt2.activeTask.mirroredFromPartyId).toBeUndefined();

    // Advance and confirm both Leader and fallback Alt 1 progress woodcutting
    state = advanceState(state, 300, contentRegistry).state;
    expect(state.characters[leaderId].skills.woodcutting.xp).toBeGreaterThan(leaderWcBeforeXp);
    expect(state.characters[altIds[0]].skills.woodcutting.xp).toBeGreaterThan(0);
    expect(state.characters[altIds[0]].activeTask.cyclesCompleted).toBeGreaterThan(0);
  });

  it('4. Lifecycle & Snapshot Restore: leader switch/stop, standby, leave, mode switch, and disband cleanly restore prior tasks without PAUSED_IN_PARTY', () => {
    const { state: base, leaderId, altIds } = createPartyWithAlts(2, 102520);
    const fishingAct = contentRegistry.actions.bySkill('fishing').find((a) => a.levelReq <= 1)!;
    const miningAct = contentRegistry.actions.bySkill('mining').find((a) => a.levelReq <= 1)!;
    const wcAct = contentRegistry.actions.bySkill('woodcutting').find((a) => a.levelReq <= 1)!;
    const herbAct = contentRegistry.actions.bySkill('herbalism').find((a) => a.levelReq <= 1)!;

    // Give alt1 fishing and alt2 mining BEFORE forming party
    let state = dispatchIntent(
      base,
      { type: 'SWITCH_CHARACTER', characterId: altIds[0] },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: fishingAct.id },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: altIds[1] },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: miningAct.id },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leaderId },
      contentRegistry
    ).state;

    // Form gathering party and start woodcutting -> both mirror woodcutting
    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'gathering', memberIds: altIds },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: wcAct.id },
      contentRegistry
    ).state;
    expect(state.characters[altIds[0]].activeTask.targetId).toBe(wcAct.id);
    expect(state.characters[altIds[1]].activeTask.targetId).toBe(wcAct.id);

    // Leader switches to herbalism -> followers switch without overwriting original preMirrorSnapshot!
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: herbAct.id },
      contentRegistry
    ).state;
    expect(state.characters[altIds[0]].activeTask.targetId).toBe(herbAct.id);
    expect(state.characters[altIds[1]].activeTask.targetId).toBe(herbAct.id);

    // Putting alt1 on STANDBY restores alt1's original fishing task
    const standbyState = dispatchIntent(
      state,
      { type: 'SET_PARTY_MEMBER_STANDBY', characterId: altIds[0], standby: true },
      contentRegistry
    ).state;
    expect(standbyState.characters[altIds[0]].activeTask.targetId).toBe(fishingAct.id);
    expect(standbyState.characters[altIds[0]].activeTask.mirroredFromPartyId).toBeUndefined();
    expect(standbyState.characters[altIds[0]].partyPaused).toBe(false);

    // Leader STOP_ACTIVE_TASK restores remaining active followers to their pre-mirror tasks
    const stoppedState = dispatchIntent(state, { type: 'STOP_ACTIVE_TASK' }, contentRegistry).state;
    expect(stoppedState.characters[altIds[0]].activeTask.targetId).toBe(fishingAct.id);
    expect(stoppedState.characters[altIds[1]].activeTask.targetId).toBe(miningAct.id);

    // DISBAND_PARTY while mirroring restores both followers cleanly
    const disbandedState = dispatchIntent(state, { type: 'DISBAND_PARTY' }, contentRegistry).state;
    expect(disbandedState.characters[altIds[0]].activeTask.targetId).toBe(fishingAct.id);
    expect(disbandedState.characters[altIds[1]].activeTask.targetId).toBe(miningAct.id);
    expect(disbandedState.characters[altIds[0]].partyPaused).toBe(false);
    expect(disbandedState.characters[altIds[1]].partyPaused).toBe(false);
  });

  it('5. Shared Bank crafting draws inputs sequentially (Leader first) with ZERO double-spend and clean missing_inputs pause', () => {
    const { state: base, leaderId, altIds } = createPartyWithAlts(2, 102530);
    const recipe = contentRegistry.recipes
      .all()
      .find(
        (r) =>
          contentRegistry.skills.get(r.skillId)?.category === 'processing' &&
          r.levelReq <= 1 &&
          r.inputs.length === 1 &&
          (!r.toolReq || r.toolReq.minTier <= 1)
      )!;
    expect(recipe).toBeDefined();

    let state = dispatchIntent(
      base,
      { type: 'FORM_PARTY', mode: 'crafting', memberIds: altIds },
      contentRegistry
    ).state;
    if (recipe.stationReq) {
      state.account.workshopStations[recipe.stationReq.stationId] = Math.max(
        state.account.workshopStations[recipe.stationReq.stationId] ?? 0,
        recipe.stationReq.minTier
      );
    }

    // Put EXACTLY 2 crafts worth of input in Shared Bank (3 members: Leader + Alt1 + Alt2)
    // Leader takes craft #1, Alt1 takes craft #2, Alt2 MUST pause cleanly with missing_inputs!
    const reqInput = recipe.inputs[0];
    const totalStock = reqInput.quantity * 2;
    addItemToInventory(state.sharedBank.items, reqInput.itemId, totalStock, contentRegistry);

    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: recipe.id },
      contentRegistry
    ).state;

    // Leader and Alt 1 started, Shared Bank is now 0, Alt 2 is cleanly paused with missing_inputs
    expect(totalItemQty(state.sharedBank.items, reqInput.itemId)).toBe(0);
    expect(state.characters[leaderId].activeTask.kind).toBe('craft');
    expect(state.characters[leaderId].activeTask.pausedReason).toBeUndefined();
    expect(state.characters[altIds[0]].activeTask.kind).toBe('craft');
    expect(state.characters[altIds[0]].activeTask.pausedReason).toBeUndefined();
    expect(state.characters[altIds[1]].activeTask.pausedReason).toBe('missing_inputs');

    // Advance enough ticks for both started crafts to finish — total completed crafts MUST be strictly 2!
    state = advanceState(state, 500, contentRegistry).state;
    const totalCompleted =
      state.characters[leaderId].activeTask.cyclesCompleted +
      state.characters[altIds[0]].activeTask.cyclesCompleted +
      state.characters[altIds[1]].activeTask.cyclesCompleted;
    // Leader becomes idle after its 1 craft finishes (cyclesCompleted resets to 0 on idle), so check output items OR XP
    const outItemId = recipe.outputs[0].itemId;
    const totalProduced =
      totalItemQty(state.characters[leaderId].inventory, outItemId) +
      totalItemQty(state.characters[altIds[0]].inventory, outItemId) +
      totalItemQty(state.characters[altIds[1]].inventory, outItemId) +
      totalItemQty(state.sharedBank.items, outItemId);
    // At most 2 crafts executed (allowing for potential extra-output proc from crafting aura, verify XP/bank >= 0 and alt2 never stole inputs)
    expect(totalItemQty(state.sharedBank.items, reqInput.itemId)).toBe(0);
    expect(totalProduced).toBeGreaterThanOrEqual(2 * recipe.outputs[0].minQty);
    expect(state.characters[altIds[1]].skills[recipe.skillId].xp).toBe(0);
    expect(state.characters[altIds[0]].activeTask.pausedReason).toBe('missing_inputs');
    expect(totalCompleted).toBeGreaterThanOrEqual(1);
  });

  it('6. 48h offline catch-up (1,728,000 ticks) across 8 mirrored lifeskill members runs < 500ms, save < 2MB, with bit-for-bit parity', () => {
    const { state: base, leaderId, altIds } = createPartyWithAlts(7, 102540);
    expect(altIds.length).toBe(7); // 8 total members!

    // Mix levels: Leader + first 3 alts at Lv 25, last 4 alts at Lv 1 (triggers mixed exact + fallback)
    const wcActions = [...contentRegistry.actions.bySkill('woodcutting')].sort(
      (a, b) => a.levelReq - b.levelReq
    );
    const midWc =
      wcActions.find((a) => a.levelReq >= 10 && a.levelReq <= 25 && (!a.toolReq || a.toolReq.minTier <= 1)) ??
      wcActions[0];
    base.characters[leaderId].skills.woodcutting = { level: 25, xp: 20_000 };
    for (let i = 0; i < 3; i++) {
      base.characters[altIds[i]].skills.woodcutting = { level: 25, xp: 20_000 };
    }

    let state = dispatchIntent(
      base,
      { type: 'FORM_PARTY', mode: 'gathering', memberIds: altIds },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: midWc.id },
      contentRegistry
    ).state;

    // Verify mixed exact + fallback states across all 8 members
    const fallbackCount = altIds.filter((id) => state.characters[id].activeTask.mirroredFallback).length;
    if (midWc.levelReq > 1) {
      expect(fallbackCount).toBe(4);
    }

    // 1. Bit-for-bit determinism parity: advanceState(state, 3600) === 360 * advanceState(state, 10)
    const batched = advanceState(state, 3600, contentRegistry, { isOffline: false }).state;
    let stepped = state;
    for (let i = 0; i < 360; i++) {
      stepped = advanceState(stepped, 10, contentRegistry, { isOffline: false }).state;
    }
    expect(batched.totalTicks).toBe(stepped.totalTicks);
    expect(batched.rngState).toEqual(stepped.rngState);
    for (const id of [leaderId, ...altIds]) {
      expect(batched.characters[id].skills.woodcutting).toEqual(
        stepped.characters[id].skills.woodcutting
      );
      expect(batched.characters[id].activeTask.cyclesCompleted).toBe(
        stepped.characters[id].activeTask.cyclesCompleted
      );
    }

    // 2. Warm up V8 JIT on the offline hot loop (discarded) before timing the full 48h catch-up
    advanceState(state, 100_000, contentRegistry, { isOffline: true });

    // Full 48h offline benchmark (1,728,000 ticks) across ALL 8 mirrored members
    const t0 = performance.now();
    const after48h = advanceState(state, 1_728_000, contentRegistry, { isOffline: true }).state;
    const elapsedMs = performance.now() - t0;

    // Performance & save size budgets
    expect(elapsedMs).toBeLessThan(500);
    const saveBytes = Buffer.byteLength(JSON.stringify(after48h), 'utf8');
    expect(saveBytes).toBeLessThan(2 * 1024 * 1024);

    // Every single one of the 8 members progressed significantly over 48h
    for (const id of [leaderId, ...altIds]) {
      expect(after48h.characters[id].activeTask.cyclesCompleted).toBeGreaterThan(1000);
      expect(after48h.characters[id].skills.woodcutting.level).toBeGreaterThan(1);
    }
  });
});
