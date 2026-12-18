import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentRegistry } from '../registry/contentRegistry';
import { createInitialSaveState } from '../sim/stateFactory';
import {
  DEV_ITEM_CATEGORIES,
  DEV_SET_CATEGORIES,
  DevToolsPanel,
  classifyDevItemCategory,
  classifyDevSetCategory,
} from './DevToolsPanel';
import { EndgameView } from './EndgameView';

describe('Runewild v0.9.1 UI — Fresh-Save Prestige Preview Separation & Revamped Dev Tools Item/Set Spawners', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. EndgameView Prestige screen renders Current Legacy Points: 0 LP, Locked Reward Preview, and disabled prestige button on a fresh save with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const fresh = createInitialSaveState({ seed: 9198, skipFirstRunModal: true });
    const activeChar = fresh.characters[fresh.activeCharacterId];

    const html = renderToStaticMarkup(
      createElement(EndgameView, {
        saveState: fresh,
        activeChar,
        sendIntent: () => {},
        onJumpToCombat: () => {},
      })
    );

    expect(html).toContain('Current Legacy Points');
    expect(html).toContain('0 LP');
    expect(html).toContain('Reward Preview (Locked');
    expect(html).toContain('Prestige Locked (Requires All 150 Skills Lv 100+)');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('Rebirth Reward Ready');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('2. DevToolsPanel Items & Sets tab covers 100% of registry items & all 93 sets, renders category tabs/filters, piece grid with individual Spawn buttons, and Spawn Full Set with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Verify 100% exhaustive item and set classification (zero missing IDs)
    const allItems = contentRegistry.items.all();
    const allSets = contentRegistry.sets.all();
    let categorizedItemCount = 0;
    const itemCatIds = new Set(DEV_ITEM_CATEGORIES.map((c) => c.id));
    for (const it of allItems) {
      const cat = classifyDevItemCategory(it);
      expect(itemCatIds.has(cat)).toBe(true);
      categorizedItemCount += 1;
    }
    expect(categorizedItemCount).toBe(allItems.length);

    let categorizedSetCount = 0;
    const setCatIds = new Set(DEV_SET_CATEGORIES.map((c) => c.id));
    for (const s of allSets) {
      const cat = classifyDevSetCategory(s);
      expect(setCatIds.has(cat)).toBe(true);
      categorizedSetCount += 1;
    }
    expect(categorizedSetCount).toBe(allSets.length);
    expect(allSets.length).toBe(93);

    const state = createInitialSaveState({ seed: 9199, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    const html = renderToStaticMarkup(
      createElement(DevToolsPanel, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        onStepTicks: () => {},
        onSimulateOffline: () => {},
        onResetSeed: () => {},
        onNewSave: () => {},
        eventLog: [],
        lintReport: null,
        initialTab: 'items',
      })
    );

    // Item Spawner checks
    expect(html).toContain(`Spawn Any Item (${allItems.length} Registry Items`);
    expect(html).toContain(`All (${allItems.length})`);
    expect(html).toContain('Materials (');
    expect(html).toContain('Components (');
    expect(html).toContain('Weapons (');
    expect(html).toContain('Armor (');
    expect(html).toContain('Jewelry (');
    expect(html).toContain('Tools (');
    expect(html).toContain('Consumables (');
    expect(html).toContain('Quest &amp; Special (');
    expect(html).toContain('All Material Ladders');
    expect(html).toContain('All Slots');

    // Equipment Set Spawner checks (piece grid + individual piece Spawn + Spawn Full Set)
    expect(html).toContain(`Spawn Equipment Set or Individual Pieces (${allSets.length} Sets)`);
    expect(html).toContain(`All Sets (${allSets.length})`);
    expect(html).toContain('Base Class (');
    expect(html).toContain('Subclass (');
    expect(html).toContain('Weapon Archetype (');
    expect(html).toContain('Pathfinder Artisan (1)');
    expect(html).toContain('Generic Filler (');
    expect(html).toContain('data-testid="dev-set-piece-grid"');
    expect(html).toContain('data-testid="dev-spawn-full-set-btn"');
    expect(html).toContain('Spawn Full Set');

    // First selected set's pieces are individually listed with individual Spawn buttons
    const firstSet = allSets[0]!;
    for (const pid of firstSet.pieceItemIds) {
      expect(html).toContain(`data-testid="dev-set-piece-${pid}"`);
      expect(html).toContain(`data-testid="dev-spawn-piece-${pid}"`);
    }

    // Container tools preserved
    expect(html).toContain('Repair All (100%)');
    expect(html).toContain('Clear Bag');
    expect(html).toContain('Clear Bank');
    expect(html).toContain('Clear Overflow');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
