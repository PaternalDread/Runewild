import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { InteractiveWorldMap } from './InteractiveWorldMap';
import { MasterLoreCodex } from './MasterLoreCodex';
import { LoreCodexView, WorldMapView } from './OverflowViews';
import { TalentsPanel } from './TalentsPanel';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { createInitialSaveState } from '../sim/stateFactory';

describe('Part 4B UI — Interactive World Map, 3-Pane Master Lore Codex & Full App Render Hygiene', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders InteractiveWorldMap with SVG continent map, Anchor regions, Frontier expansion panel, and Open in Codex button with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({ seed: 9012, skipFirstRunModal: true });
    state.world.storyFlags.beyond_the_pale_complete = true;
    state = dispatchIntent(
      state,
      { type: 'EXPAND_FRONTIER', sector: 'north' },
      contentRegistry
    ).state;
    const activeChar = state.characters[state.activeCharacterId];

    const html = renderToStaticMarkup(
      createElement(InteractiveWorldMap, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        onTravelToCombat: () => {},
        onOpenInCodex: () => {},
      })
    );

    expect(html).toContain('Atlas of Kaeldrin');
    expect(html).toContain('Procedural Infinite Frontier');
    expect(html).toContain('Open in Codex');
    expect(html).toContain('<svg');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders MasterLoreCodex 3-pane layout with Left Spine, Middle Index, Right Reader Sheet, initialTarget jump, and Carried+Bank counts with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({ seed: 9013, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];
    activeChar.inventory.push({
      instanceId: 'ui_birch_1',
      itemId: 'item_birch_log',
      tier: 'common',
      quantity: 9,
      locked: false,
    });
    state.sharedBank.items.push({
      instanceId: 'ui_birch_2',
      itemId: 'item_birch_log',
      tier: 'common',
      quantity: 22,
      locked: false,
    });

    // Render jumping directly to Birch Log in Materials & Items
    const htmlMaterials = renderToStaticMarkup(
      createElement(MasterLoreCodex, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        initialTarget: { entryId: 'item_birch_log', category: 'materials', nonce: 1 },
      })
    );

    expect(htmlMaterials).toContain('Master Lore Codex');
    expect(htmlMaterials).toContain('Birch Log');
    expect(htmlMaterials).toContain('Carried');
    expect(htmlMaterials).toContain('Shared Bank');

    // Render jumping directly to an actual undiscovered high-level boss (verifies ??? silhouette & hint)
    const undiscoveredBoss = contentRegistry.enemies
      .all()
      .find((e) => e.level > 10 && e.tier !== 'common');
    expect(undiscoveredBoss).toBeDefined();

    const htmlBestiary = renderToStaticMarkup(
      createElement(MasterLoreCodex, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        initialTarget: { entryId: undiscoveredBoss!.id, category: 'bestiary', nonce: 2 },
      })
    );
    expect(htmlBestiary).toContain('??? (Unencountered Foe)');

    // Backwards-compatible wrapper checks
    const htmlLegacyLore = renderToStaticMarkup(
      createElement(LoreCodexView, { saveState: state })
    );
    expect(htmlLegacyLore).toContain('Master Lore Codex');

    const htmlLegacyMap = renderToStaticMarkup(
      createElement(WorldMapView, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        onTravelToCombat: () => {},
      })
    );
    expect(htmlLegacyMap).toContain('Atlas of Kaeldrin');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders full App shell end-to-end with 0 console errors or warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('Runewild');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders WoW-style branching TalentsPanel SVG connectors, silhouettes, and node inspector with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({ seed: 9014, classId: 'warrior', skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];
    activeChar.classLevels.warrior = { level: 500, xp: 0 };

    const html = renderToStaticMarkup(
      createElement(TalentsPanel, {
        character: activeChar,
        sendIntent: () => {},
      })
    );

    expect(html).toContain('talent-connectors-tree1');
    expect(html).toContain('talent-node-inspector');
    expect(html).toContain('KEY');
    expect(html).toContain('Split');
    expect(html).toContain('8 active ability slots supported');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
