import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CraftingDagViewer } from './CraftingDagViewer';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { TOOL_BELT_SLOTS } from '../sim/inventory';
import { createInitialSaveState } from '../sim/stateFactory';

describe('Post-MVP Mega-Batch 1 — Dynamic UI Rendering (34 Skills, 12 Stations, 14 Professions DAG, 17 Tool Belt Slots)', () => {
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

  it('renders SkillsView, WorkshopView, CraftingDagViewer, InventoryBankHubView, CharacterView, and App dynamically with 0 console errors/warnings', () => {
    const noop = () => {};
    const state = createInitialSaveState({ seed: 20261, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    // 1. SkillsView dynamically renders all 34 skills + category counts + Phase 0 mechanic badge
    const skillsHtml = renderToString(
      React.createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'fishing',
      })
    ).replace(/<!-- -->/g, '');

    expect(skillsHtml).toContain('Skills (150)');
    expect(skillsHtml).toContain('Gathering (16)');
    expect(skillsHtml).toContain('Processing (38)');
    expect(skillsHtml).toContain('Combat (24)');
    expect(skillsHtml).toContain('Fishing');
    expect(skillsHtml).toContain('Beekeeping');
    expect(skillsHtml).toContain('Carpentry');
    expect(skillsHtml).toContain('Herblore');
    expect(skillsHtml).toContain('Mechanic:');

    // 2. WorkshopView dynamically renders all 22 stations, crafting professions, and tool belt slots
    const workshopHtml = renderToString(
      React.createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');

    expect(workshopHtml).toContain('Workshop Stations (22)');
    expect(workshopHtml).toContain('Show All Recipes (');
    expect(workshopHtml).not.toContain(`0/${TOOL_BELT_SLOTS.length} Equipped`);
    expect(workshopHtml).toContain('Carpenter Bench');
    expect(workshopHtml).toContain('Herbalist Cauldron');
    expect(workshopHtml).toContain('Artisan Loom');

    // 3. CraftingDagViewer dynamically lists all crafting professions and T1-T12 tier options
    const dagHtml = renderToString(
      React.createElement(CraftingDagViewer, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');

    expect(dagHtml).toContain('All Professions (');
    expect(dagHtml).toContain('All Tiers (T1–T12)');
    expect(dagHtml).toContain('Tier 5 · Silver');
    expect(dagHtml).toContain('Tier 6 · Gold');
    expect(dagHtml).toContain('Fletching');
    expect(dagHtml).toContain('Tailoring');

    // 4. InventoryBankHubView shows dynamic Tool Belt slot count (25) inside Lifeskill Loadout tab (v1.0.3)
    const lsChar = {
      ...activeChar,
      loadoutConfig: {
        activeDomain: 'lifeskill' as const,
        combatSlotItemIds: {},
        lifeskillSlotItemIds: {},
        toolSlotItemIds: {},
        lastUpdatedTick: 0,
      },
    };
    const invHtml = renderToString(
      React.createElement(InventoryBankHubView, {
        saveState: { ...state, characters: { ...state.characters, [state.activeCharacterId]: lsChar } },
        activeChar: lsChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    ).replace(/<!-- -->/g, '');

    expect(invHtml).toContain(`Tool Belt (0/${TOOL_BELT_SLOTS.length} Equipped)`);

    // 5. CharacterView renders cleanly with all 34 skills initialized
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

    expect(charHtml).toContain(`Across ${contentRegistry.skills.all().length} skills`);

    // 6. Full App shell still hides dev chrome and renders 5 primary tabs cleanly
    const appHtml = renderToString(React.createElement(App));
    expect(appHtml).toContain('Skills');
    expect(appHtml).toContain('Workshop');
    expect(appHtml).not.toContain('PRNG:');
    expect(appHtml).not.toContain('+36k');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
