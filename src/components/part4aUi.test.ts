import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { CraftingDagViewer } from './CraftingDagViewer';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { OnboardingTourModal } from './OnboardingTour';
import { OverflowScreenRenderer } from './OverflowViews';
import { DialogueModal, QuestsAndNpcView } from './QuestsAndNpcView';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';

describe('Pass 1 UI Overhaul & Part 4A Views (Zero Console Warnings/Errors)', () => {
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

  it('renders all Pass 1 overhauled views cleanly with zero console errors or warnings', () => {
    const noop = () => {};
    let state = createInitialSaveState({
      seed: 4201,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;
    state.account.unlockedAutomationIds.push('action_queue');
    state.characters[charId].carriedGold = 500;
    state.characters[charId].unlockedPassiveSlotCount = 2;
    state.characters[charId].passiveSlots[0].unlocked = true;
    state.characters[charId].passiveSlots[1].unlocked = true;
    state.characters[charId].unlockedPassiveIds = [
      ...(state.characters[charId].unlockedPassiveIds ?? []),
      'passive_lumber_camp',
    ];

    // Equip broken 0-durability weapon to verify Broken (-99%) UI badge
    state.characters[charId].inventory.push({
      instanceId: 'ui_broken_blade',
      itemId: 'item_copper_blade',
      tier: 'common',
      quantity: 1,
      durability: 0,
      maxDurability: 60,
      acquiredSeq: 1,
    });
    state = dispatchIntent(state, { type: 'EQUIP_ITEM', instanceId: 'ui_broken_blade' }).state;
    addItemToInventory(
      state.characters[charId].inventory,
      'item_class_change_rune',
      1,
      contentRegistry
    );

    // Accept quest to verify Quest Go-To button
    state = dispatchIntent(state, {
      type: 'ACCEPT_QUEST',
      questId: 'quest_arbiter_attunement',
    }).state;

    // Open Class Master NPC dialogue
    state = dispatchIntent(state, {
      type: 'START_DIALOGUE',
      npcId: 'npc_class_master',
    }).state;

    const activeChar = state.characters[charId];

    // 1. SkillsView (Req #4 & #5): direct Passive toggle on action card, no Passive Slot <select>, Queue target_item_qty mode
    const skillsHtml = renderToString(
      React.createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'woodcutting',
      })
    ).replace(/<!-- -->/g, '');
    expect(skillsHtml).toContain('aria-checked="false"');
    expect(skillsHtml).toContain('Assign to Passive Slot 1');
    expect(skillsHtml).not.toContain('Select passive activity');
    expect(skillsHtml).toContain('Action Queue');

    // 2. WorkshopView (Req #11) & Select-First DAG (Req #2)
    const workshopHtml = renderToString(
      React.createElement(WorkshopView, { saveState: state, activeChar, sendIntent: noop })
    ).replace(/<!-- -->/g, '');
    expect(workshopHtml).toContain('Workshop Stations (22)');
    expect(workshopHtml).toContain('Shared Bank automatically');

    const dagHtml = renderToString(
      React.createElement(CraftingDagViewer, { saveState: state, activeChar, sendIntent: noop })
    ).replace(/<!-- -->/g, '');
    expect(dagHtml).toContain('Select a target item first');

    // 3. CharacterView (Req #6: Visit Class Master CTA, no gold respec fee) & DialogueModal Class Master panel
    const charHtml = renderToString(
      React.createElement(CharacterView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        onOpenNewCharacter: noop,
        onOpenDeleteCharacter: noop,
        onJumpToQuests: noop,
        onJumpToFactions: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(charHtml).toContain('Class Change Runes');
    expect(charHtml).toContain('Visit Class Master');

    const dlgHtml = renderToString(
      React.createElement(DialogueModal, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(dlgHtml).toContain('Arbiter of Paths');
    expect(dlgHtml).toContain('Change (1 Rune)');

    // 4. Inventory/Equipment Broken (-99%) badge & Bank custom numeric inputs (Req #3 & #19)
    const equipHtml = renderToString(
      React.createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(equipHtml).toContain('Broken (-99%)');

    const bankHtml = renderToString(
      React.createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bank',
        onSubTabChange: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(bankHtml).toContain('Custom gold amount');

    // 5. CombatView Auto-Cast 3-mode selector & expanded ability loadout (Req #17 & #18 + v0.8.0)
    const combatHtml = renderToString(
      React.createElement(CombatView, { saveState: state, activeChar, sendIntent: noop })
    ).replace(/<!-- -->/g, '');
    expect(combatHtml).toContain('Auto-Cast');
    expect(combatHtml).toContain('Manual');
    expect(combatHtml).toContain('Ability Loadout');

    // 6. QuestsAndNpcView Go-To navigation (Req #9)
    const questsHtml = renderToString(
      React.createElement(QuestsAndNpcView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        onGoToQuestTarget: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(questsHtml).toContain('Go To');
    expect(questsHtml).toContain('Vaelor');
    expect(questsHtml).toContain('Arbiter of Paths');

    // 7. Overflow views: 10 Factions + Vendors, 13 Regions + Travel, Categorized Achievements (Req #10), Dev Tools (Req #15)
    const commonOverflowProps = {
      saveState: state,
      activeChar,
      sendIntent: noop,
      isDark: true,
      onToggleTheme: noop,
      isRunning: true,
      onToggleRunning: noop,
      saveMeta: { activeSlot: 'a' as const, seq: 1, savedAtEpochMs: 1_700_000_000_000 },
      onManualSave: noop,
      onExportSave: () => 'RW1:test',
      onImportSave: noop,
      onReplayOnboarding: noop,
      onStepTicks: noop,
      onSimulateOffline: noop,
      onResetSeed: noop,
      onNewSave: noop,
      eventLog: [],
      onJumpToOutfitter: noop,
      onJumpToCombat: noop,
    };

    const factionsHtml = renderToString(
      React.createElement(OverflowScreenRenderer, { ...commonOverflowProps, route: 'factions' })
    ).replace(/<!-- -->/g, '');
    expect(factionsHtml).toContain('Valerian Crown');
    expect(factionsHtml).toContain('Obsidian Drakeflight');
    expect(factionsHtml).toContain('Faction Quartermaster');

    const mapHtml = renderToString(
      React.createElement(OverflowScreenRenderer, { ...commonOverflowProps, route: 'map' })
    ).replace(/<!-- -->/g, '');
    expect(mapHtml).toContain('Valerion Crownlands');
    expect(mapHtml).toContain('Pyrepeak');
    expect(mapHtml).toContain('Umbra Reach');

    const achHtml = renderToString(
      React.createElement(OverflowScreenRenderer, { ...commonOverflowProps, route: 'achievements' })
    ).replace(/<!-- -->/g, '');
    expect(achHtml).toContain('Gathering');
    expect(achHtml).toContain('Crafting');
    expect(achHtml).toContain('Combat');

    const settingsHtml = renderToString(
      React.createElement(OverflowScreenRenderer, { ...commonOverflowProps, route: 'settings' })
    ).replace(/<!-- -->/g, '');
    expect(settingsHtml).toContain('Developer Tools');
    expect(settingsHtml).toContain('aria-expanded="false"');

    // 8. Onboarding 8-Step Guide (Req #13)
    const tourHtml = renderToString(
      React.createElement(OnboardingTourModal, {
        isOpen: true,
        onComplete: noop,
        onTryStepAction: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(tourHtml).toContain('Step 1 of 8');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
