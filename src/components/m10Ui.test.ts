import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { CraftingDagViewer } from './CraftingDagViewer';
import { InventoryBankHubView } from './InventoryAndBankViews';
import {
  OverflowScreenRenderer,
  OverflowSheetModal,
  type OverflowRoute,
} from './OverflowViews';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from '../sim/engine';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';

describe('M10 Portrait Mobile Shell, Infinite Stack Formatting, Crafting DAG Viewer & Hidden Dev Chrome', () => {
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

  it('formats large unlimited material stacks cleanly with compact notation and exact numbers', () => {
    expect(formatCompactNumber(0)).toBe('0');
    expect(formatCompactNumber(999)).toBe('999');
    expect(formatCompactNumber(1200)).toBe('1.2K');
    expect(formatCompactNumber(3209)).toBe('3.2K');
    expect(formatCompactNumber(1_500_000)).toBe('1.5M');
    expect(formatExactNumber(3209)).toBe('3,209');
  });

  it('renders Portrait Mobile Shell with 5 bottom tabs and hides all dev/engineering chrome in normal play', () => {
    const html = renderToString(React.createElement(App));

    // 5 primary bottom navigation tabs present
    expect(html).toContain('Skills');
    expect(html).toContain('Combat');
    expect(html).toContain('Workshop');
    expect(html).toContain('Inventory');
    expect(html).toContain('Character');

    // Dev / engineering chrome strictly hidden from normal play
    expect(html).not.toContain('Bundle 1');
    expect(html).not.toContain('Milestone ');
    expect(html).not.toContain('PRNG:');
    expect(html).not.toContain('+36k');
    expect(html).not.toContain('Sim 48h');
    expect(html).not.toContain('Active Tick Fixtures');
    expect(html).not.toContain('Reset Seed');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders all 5 core screens, CraftingDagViewer, and all 6 Overflow screens (with collapsed Developer Tools) cleanly with 0 warnings/errors', () => {
    const noop = () => {};
    let state = createInitialSaveState({ seed: 10101, skipFirstRunModal: true });
    addItemToInventory(
      state.characters[state.activeCharacterId].inventory,
      'item_copper_ore',
      3209,
      contentRegistry,
      undefined,
      'common'
    );
    // Start active gathering + combat test state
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_chop_birch',
    }).state;
    // Simulate 60s (600 ticks) live runtime
    state = advanceState(state, 600, contentRegistry, { isOffline: false }).state;
    const activeChar = state.characters[state.activeCharacterId];

    // 1. SkillsView (Passive Slots live in Workshop -> Passives in v1.0.0)
    const skillsHtml = renderToString(
      React.createElement(SkillsView, { saveState: state, activeChar, sendIntent: noop })
    );
    const cleanSkillsHtml = skillsHtml.replace(/<!-- -->/g, '');
    expect(cleanSkillsHtml).toContain('Action Queue');

    // 2. WorkshopView (Stations + Passives sub-tab) & CraftingDagViewer
    const workshopHtml = renderToString(
      React.createElement(WorkshopView, { saveState: state, activeChar, sendIntent: noop })
    );
    expect(workshopHtml).toContain('Workshop Stations');
    expect(workshopHtml).toContain('Crafting DAG');

    const workshopPassivesHtml = renderToString(
      React.createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSubTab: 'passives',
      })
    ).replace(/<!-- -->/g, '');
    expect(workshopPassivesHtml).toContain('Passive Slots');
    expect(workshopPassivesHtml).toContain('/5 Unlocked');

    const dagHtml = renderToString(
      React.createElement(CraftingDagViewer, { saveState: state, activeChar, sendIntent: noop })
    );
    expect(dagHtml).toContain('Crafting Dependency Tree');
    expect(dagHtml).toContain('This item requires');
    expect(dagHtml).toContain('Select a target item first');

    // 3. InventoryBankHubView (displays compact 3.2K stack for 3,209 copper ore)
    const invHubHtml = renderToString(
      React.createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    );
    expect(invHubHtml.replace(/<!-- -->/g, '')).toContain('×3.2K');
    expect(invHubHtml.replace(/<!-- -->/g, '')).toContain('Expandable per character up to 500 slots');

    // 4. CharacterView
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
    );
    expect(charHtml).toContain('Character Roster');
    expect(charHtml).toContain('Class Mastery');

    // 5. CombatView in active battle (verify NO enemy cooldown/intent telegraphs)
    const combatState = dispatchIntent(state, {
      type: 'START_COMBAT',
      regionId: 'oakhaven_reach',
      enemyId: 'enemy_briar_wolf',
    }).state;
    const afterCombat = advanceState(combatState, 60, contentRegistry, { isOffline: false }).state;
    const combatChar = afterCombat.characters[afterCombat.activeCharacterId];
    const combatHtml = renderToString(
      React.createElement(CombatView, {
        saveState: afterCombat,
        activeChar: combatChar,
        sendIntent: noop,
      })
    );
    expect(combatHtml).toContain('Summary Combat Log');
    expect(combatHtml).not.toContain('Enemy Intent');
    expect(combatHtml).not.toContain('Enemy Cooldown');

    // 6. Overflow Bottom Sheet & all 6 Overflow views
    const sheetHtml = renderToString(
      React.createElement(OverflowSheetModal, {
        open: true,
        activeRoute: 'lore',
        onSelect: noop,
        onClose: noop,
      })
    );
    expect(sheetHtml).toContain('Lore Codex');
    expect(sheetHtml).toContain('Achievements');

    const routes: OverflowRoute[] = [
      'quests',
      'lore',
      'map',
      'factions',
      'achievements',
      'settings',
    ];
    for (const route of routes) {
      const html = renderToString(
        React.createElement(OverflowScreenRenderer, {
          route,
          saveState: state,
          activeChar,
          sendIntent: noop,
          isDark: true,
          onToggleTheme: noop,
          isRunning: true,
          onToggleRunning: noop,
          saveMeta: null,
          onManualSave: noop,
          onExportSave: () => 'RW1:test',
          onImportSave: noop,
          onStepTicks: noop,
          onSimulateOffline: noop,
          onResetSeed: noop,
          onNewSave: noop,
          eventLog: [],
          onJumpToOutfitter: noop,
          onJumpToCombat: noop,
        })
      );
      if (route === 'lore') {
        expect(html).toContain('The Runewild');
      }
      if (route === 'settings') {
        expect(html).toContain('Developer Tools');
        // Developer Tools collapsed by default -> debug buttons hidden
        expect(html).not.toContain('PRNG:');
        expect(html).not.toContain('+48h Offline');
      }
    }

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
