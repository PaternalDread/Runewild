import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CraftingDagViewer } from './CraftingDagViewer';
import { BankAndShopView, InventoryBankHubView } from './InventoryAndBankViews';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { TOOL_BELT_SLOTS } from '../sim/inventory';
import { createInitialSaveState } from '../sim/stateFactory';

describe('Post-MVP Mega-Batch 2 — Dynamic Portrait UI for 150 Skills & All 7 Categories', () => {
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

  it('renders all 150 skills across all 7 categories, 22 stations, Artifact crafts, and 25 tool slots with 0 console errors/warnings', () => {
    const noop = () => {};
    const state = createInitialSaveState({ seed: 15000, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    // 1. SkillsView displays all 7 category tabs + counts summing to 150 + Batch 2 mechanic callouts
    const magicHtml = renderToString(
      React.createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'blood_magic',
      })
    ).replace(/<!-- -->/g, '');

    expect(magicHtml).toContain('Skills (150)');
    expect(magicHtml).toContain('All (150)');
    expect(magicHtml).toContain('Gathering (16)');
    expect(magicHtml).toContain('Processing (38)');
    expect(magicHtml).toContain('Magic (18)');
    expect(magicHtml).toContain('Combat (24)');
    expect(magicHtml).toContain('Guile &amp; Trade (19)');
    expect(magicHtml).toContain('Lore &amp; Exploration (25)');
    expect(magicHtml).toContain('Science &amp; Medicine (10)');
    expect(magicHtml).toContain('Blood Magic');
    expect(magicHtml).toContain('Arcane Risk &amp; Backlash');
    expect(magicHtml).toContain('backlash risk');

    // Verify Rogue attention label and Support triage label
    const rogueHtml = renderToString(
      React.createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'stealth',
      })
    ).replace(/<!-- -->/g, '');
    expect(rogueHtml).toContain('Attention &amp; Timing');

    const supportHtml = renderToString(
      React.createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'first_aid',
      })
    ).replace(/<!-- -->/g, '');
    expect(supportHtml).toContain('Field Triage &amp; Sustain');

    // 2. WorkshopView displays all 22 stations, Artisan professions, and Artifact/Transcendent crafts
    const workshopHtml = renderToString(
      React.createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');

    expect(workshopHtml).toContain('Workshop Stations (22)');
    expect(workshopHtml).toContain('Alchemical Alembic &amp; Still');
    expect(workshopHtml).toContain('Arcane Enchanting Altar');
    expect(workshopHtml).toContain('Scriptorium &amp; Printing Press');
    expect(workshopHtml).toContain('Show All Recipes');
    expect(workshopHtml).not.toContain(`0/${TOOL_BELT_SLOTS.length} Equipped`);

    // 3. CraftingDagViewer uses Select-First dependency chain inspector
    const dagHtml = renderToString(
      React.createElement(CraftingDagViewer, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');

    expect(dagHtml).toContain('Crafting Dependency Tree');
    expect(dagHtml).toContain('Select a target item first');
    expect(dagHtml).toContain('dependent skills');

    // 4. InventoryBankHubView, BankAndShopView, CharacterView & App render cleanly with 150 skills
    const invHtml = renderToString(
      React.createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(invHtml).toContain('Carried Inventory: 0 / 40 Slots');

    const shopHtml = renderToString(
      React.createElement(BankAndShopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    ).replace(/<!-- -->/g, '');
    expect(shopHtml).toContain('Shared Account Bank');
    expect(shopHtml).toContain('Overflow Stash');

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
    expect(charHtml).toContain('Across 150 skills');

    const appHtml = renderToString(React.createElement(App));
    expect(appHtml).toContain('Skills');
    expect(appHtml).not.toContain('PRNG:');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
