import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CombatView } from './CombatView';
import { BankAndShopView, InventoryGearView } from './InventoryAndBankViews';
import { OfflineSummaryModal } from './OfflineSummaryModal';
import { DialogueModal, QuestsAndNpcView } from './QuestsAndNpcView';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from '../sim/engine';
import { unlockPassivesForTesting } from '../sim/passives';
import { OFFLINE_MAX_TICKS, computeOfflineSummary } from '../sim/offlineSummary';
import { createInitialSaveState } from '../sim/stateFactory';

describe('UI Stability & React Update-Depth Hotfix Regression', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('renders full quest -> dialogue -> completion -> offline summary -> inventory/bank/combat flows with 0 console errors or warnings', () => {
    const noop = () => {};

    // 1. Render root App shell cleanly
    const appHtml = renderToString(React.createElement(App));
    expect(appHtml).toContain('Runewild');

    // 2. Start from a post-creation character and exercise quest accept + dialogue + completion
    let state = createInitialSaveState({ seed: 7777, skipFirstRunModal: true });
    state = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_oakhaven_provisioning',
    }).state;

    const activeChar1 = state.characters[state.activeCharacterId];
    const questsHtml = renderToString(
      React.createElement(QuestsAndNpcView, {
        saveState: state,
        activeChar: activeChar1,
        sendIntent: noop,
        onJumpToOutfitter: noop,
      })
    );
    expect(questsHtml).toContain('Oakhaven');

    // 3. Open NPC dialogue, render modal, choose option, close dialogue
    state = dispatchIntent(state, {
      type: 'START_DIALOGUE',
      npcId: 'npc_quartermaster_bren',
    }).state;
    const dlgOpenHtml = renderToString(
      React.createElement(DialogueModal, {
        saveState: state,
        activeChar: state.characters[state.activeCharacterId],
        sendIntent: noop,
      })
    );
    expect(dlgOpenHtml.length).toBeGreaterThan(100);

    state = dispatchIntent(state, {
      type: 'SELECT_DIALOGUE_CHOICE',
      choiceIndex: 0,
    }).state;
    state = dispatchIntent(state, { type: 'CLOSE_DIALOGUE' }).state;
    const dlgClosedHtml = renderToString(
      React.createElement(DialogueModal, {
        saveState: state,
        activeChar: state.characters[state.activeCharacterId],
        sendIntent: noop,
      })
    );
    expect(dlgClosedHtml).toBe('');

    // 4. Complete quest cleanly
    const qDef = contentRegistry.quests.get('quest_oakhaven_provisioning')!;
    const progMap: Record<string, number> = {};
    for (const obj of qDef.objectives) {
      progMap[obj.id] = obj.requiredCount;
    }
    state.characters[state.activeCharacterId].activeQuests[qDef.id] = progMap;
    state = dispatchIntent(state, {
      type: 'COMPLETE_QUEST',
      questId: qDef.id,
    }).state;
    expect(state.characters[state.activeCharacterId].completedQuestIds).toContain(qDef.id);

    // 5. Simulate offline catch-up and render OfflineSummaryModal (open + dismissed)
    state = unlockPassivesForTesting(state, 1);
    state = dispatchIntent(state, {
      type: 'ASSIGN_PASSIVE_SLOT',
      slotIndex: 0,
      passiveId: 'passive_lumber_camp',
    }).state;
    const beforeOffline = structuredClone(state);
    const offlineStep = advanceState(state, 3600, contentRegistry, { isOffline: true });
    const summary = computeOfflineSummary({
      beforeState: beforeOffline,
      afterState: offlineStep.state,
      events: offlineStep.events,
      elapsedTicks: 3600,
      elapsedMs: 360_000,
      wasCapped48h: false,
    });
    const summaryOpenHtml = renderToString(
      React.createElement(OfflineSummaryModal, { summary, onDismiss: noop })
    );
    expect(summaryOpenHtml).toContain('While You Were Away');

    const summaryClosedHtml = renderToString(
      React.createElement(OfflineSummaryModal, { summary: null, onDismiss: noop })
    );
    expect(summaryClosedHtml).toBe('');

    // 6. Switch across Inventory/Gear, Bank/Outfitter, and Combat views with zero warnings/errors
    const afterChar = offlineStep.state.characters[offlineStep.state.activeCharacterId];
    const invHtml = renderToString(
      React.createElement(InventoryGearView, {
        saveState: offlineStep.state,
        activeChar: afterChar,
        sendIntent: noop,
      })
    );
    expect(invHtml.replace(/<!-- -->/g, '')).toContain('/ 40 Slots');
    expect(invHtml).toContain('data-testid="equipment-tab-combat"');
    expect(invHtml).toContain('data-testid="equipment-tab-lifeskill"');
    expect(invHtml).toContain('data-testid="equipment-set-active-btn"');

    const bankHtml = renderToString(
      React.createElement(BankAndShopView, {
        saveState: offlineStep.state,
        activeChar: afterChar,
        sendIntent: noop,
      })
    );
    expect(bankHtml).toContain('Shared Account Bank');

    const combatHtml = renderToString(
      React.createElement(CombatView, {
        saveState: offlineStep.state,
        activeChar: afterChar,
        sendIntent: noop,
      })
    );
    expect(combatHtml.length).toBeGreaterThan(200);

    // 7. 48h offline capped summary renders cleanly with cap banner
    const cappedStep = advanceState(offlineStep.state, OFFLINE_MAX_TICKS, contentRegistry, {
      isOffline: true,
    });
    const cappedSummary = computeOfflineSummary({
      beforeState: offlineStep.state,
      afterState: cappedStep.state,
      events: cappedStep.events,
      elapsedTicks: OFFLINE_MAX_TICKS,
      elapsedMs: OFFLINE_MAX_TICKS * 100,
      wasCapped48h: true,
    });
    const cappedHtml = renderToString(
      React.createElement(OfflineSummaryModal, { summary: cappedSummary, onDismiss: noop })
    );
    expect(cappedHtml).toContain('48h Offline Cap Applied');

    // Assert ZERO React/console errors or warnings across all flows
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
