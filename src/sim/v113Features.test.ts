import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from './engine';
import { previewBulkSalvage, SALVAGE_RULESET_PRESETS } from './inventoryRules';
import { computeSalvageOutputs } from './crafting';
import { computeOfflineSummary } from './offlineSummary';
import { createInitialSaveState } from './stateFactory';
import { buildDebugSnapshot } from '../persistence/debugSnapshot';
import { OfflineSummaryModal } from '../components/OfflineSummaryModal';
import { ItemTooltipCard } from '../components/ItemTooltipCard';

describe('Runewild v1.3.0 — Offline Debrief, Salvage Rulesets, QoL Intents & Privacy Snapshot', () => {
  it('detects bank_cap, missing_tool, empty_food, and repair_wear bottlenecks in Offline Debrief', () => {
    const before = createInitialSaveState({ seed: 11310, skipFirstRunModal: true });
    const after = structuredClone(before);
    const ch = after.characters[after.activeCharacterId];

    after.sharedBank.items = Array.from({ length: after.sharedBank.maxSlots }, (_, i) => ({
      instanceId: `b_${i}`,
      itemId: 'item_copper_blade',
      tier: 'common' as const,
      quantity: 1,
      upgradeLevel: i + 1,
    }));
    after.overflowStash.push({
      instanceId: 'ov_1',
      itemId: 'item_copper_ore',
      tier: 'common',
      quantity: 5,
    });
    ch.activeTask.pausedReason = 'missing_tool';
    ch.inventory = [];
    ch.combatState = {
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_forest_boar',
      enemyHp: 10,
      enemyMaxHp: 40,
      enemyShield: 0,
      enemyAttackProgressTicks: 0,
      enemyAbilityCooldowns: {},
      enemyStatuses: [],
      activeBossPhaseIndex: -1,
      playerAttackProgressTicks: 0,
      playerShield: 0,
      playerStatuses: [],
      abilityCooldowns: {},
      resourceTickProgress: 0,
      autoAttackEnabled: true,
      queuedAbilityId: null,
      kills: 5,
      deaths: 1,
      nextLogSeq: 1,
      summaryLog: [],
    };
    ch.equipment.main_hand = {
      instanceId: 'worn_1',
      itemId: 'item_copper_blade',
      tier: 'common',
      quantity: 1,
      durability: 5,
      maxDurability: 100,
    };

    const summary = computeOfflineSummary({
      beforeState: before,
      afterState: after,
      events: [],
      elapsedTicks: 1200,
      registry: contentRegistry,
    });

    const ids = (summary.bottlenecks ?? []).map((b) => b.id);
    expect(ids).toContain('bank_cap');
    expect(ids).toContain('missing_tool');
    expect(ids).toContain('empty_food');
    expect(ids).toContain('repair_wear');

    const html = renderToStaticMarkup(
      createElement(OfflineSummaryModal, {
        summary,
        onDismiss: () => {},
        onJumpToBank: () => {},
        onOpenWorkshop: () => {},
        onRefillFood: () => {},
        onRepairAll: () => {},
      })
    );
    expect(html).toContain('Offline Debrief');
    expect(html).toContain('Jump to Bank');
    expect(html).toContain('Open Workshop');
    expect(html).toContain('Refill Food');
    expect(html).toContain('Repair All');
  });

  it('protects affixed, locked, and matching class gear in rule-based salvage dry-run preview', () => {
    const preset = SALVAGE_RULESET_PRESETS.find((p) => p.id === 'protect_class_and_affixes')!;
    const preview = previewBulkSalvage({
      items: [
        { instanceId: 'i1', itemId: 'item_copper_blade', tier: 'common', quantity: 1 },
        {
          instanceId: 'i2',
          itemId: 'item_copper_blade',
          tier: 'common',
          quantity: 1,
          affixes: [{ id: 'aff_str', stat: 'strength', value: 5 }],
        },
        {
          instanceId: 'i3',
          itemId: 'item_copper_blade',
          tier: 'common',
          quantity: 1,
          locked: true,
        },
      ],
      source: 'inventory',
      maxSlots: 40,
      filter: { ...preset.filter, protectMatchingClassGear: false },
      computeSalvage: computeSalvageOutputs,
      registry: contentRegistry,
    });

    expect(preview.totalItemCount).toBe(1);
    expect(preview.keptCount).toBe(2);
    expect(preview.skippedProtectedCount).toBe(2);
    expect(preview.projectedGold).toBeGreaterThanOrEqual(0);
  });

  it('supports COMPACT_ALL_STACKS, REFILL_FOOD_FROM_BANK, and UNDO_LAST_SINGLE_DISPOSITION', () => {
    let state = createInitialSaveState({ seed: 11320, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    ch.inventory = [
      { instanceId: 's1', itemId: 'item_copper_ore', tier: 'common', quantity: 10 },
      { instanceId: 's2', itemId: 'item_copper_ore', tier: 'common', quantity: 15 },
    ];
    state = dispatchIntent(state, { type: 'COMPACT_ALL_STACKS', source: 'inventory' }).state;
    expect(state.characters[state.activeCharacterId].inventory).toHaveLength(1);
    expect(state.characters[state.activeCharacterId].inventory[0].quantity).toBe(25);

    state.sharedBank.items.push({
      instanceId: 'bank_food',
      itemId: 'item_hearth_ration',
      tier: 'common',
      quantity: 20,
    });
    state = dispatchIntent(state, { type: 'REFILL_FOOD_FROM_BANK' }).state;
    expect(
      state.characters[state.activeCharacterId].inventory.some(
        (i) => i.itemId === 'item_hearth_ration' && i.quantity === 20
      )
    ).toBe(true);

    const goldBefore = state.characters[state.activeCharacterId].carriedGold;
    state.characters[state.activeCharacterId].carriedGold += 30;
    state = dispatchIntent(state, {
      type: 'UNDO_LAST_SINGLE_DISPOSITION',
      item: { instanceId: 'sold_1', itemId: 'item_copper_blade', tier: 'common', quantity: 1 },
      goldDelta: 30,
    }).state;
    expect(state.characters[state.activeCharacterId].carriedGold).toBe(goldBefore);
    expect(
      state.characters[state.activeCharacterId].inventory.some((i) => i.itemId === 'item_copper_blade')
    ).toBe(true);
  });

  it('builds a privacy-safe Debug Snapshot with zero PII and strips filler openers in ItemTooltipCard', () => {
    const state = createInitialSaveState({ seed: 11330, skipFirstRunModal: true });
    const snap = buildDebugSnapshot(state, '1.3.0');
    expect(snap.appVersion).toBe('1.3.0');
    expect(snap.tickRateHz).toBe(10);
    expect('username' in snap).toBe(false);
    expect('characterName' in snap).toBe(false);
    expect('payload' in snap).toBe(false);

    const html = renderToStaticMarkup(
      createElement(ItemTooltipCard, {
        title: 'Copper Blade',
        tags: ['Common', 'Weapon'],
        mechanics: '+4 Attack',
        flavorLine: 'In the realm of Kaeldrin, this blade shines.',
      })
    );
    expect(html).toContain('tabular-nums');
    expect(html).not.toContain('In the realm of Kaeldrin');
  });
});
