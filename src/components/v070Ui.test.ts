import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import electronBuilderConfig from '../../electron-builder.json';
import { CharacterView } from './CharacterView';
import { DevToolsPanel } from './DevToolsPanel';
import { InventoryGearView } from './InventoryAndBankViews';
import { MasterLoreCodex } from './MasterLoreCodex';
import { SettingsView } from './OverflowViews';
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { UpdatesPanel } from './UpdatesPanel';
import { CODEX_CATEGORIES, buildUnifiedCodexEntries } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { createInitialSaveState } from '../sim/stateFactory';

describe('v0.7.0-final UI — Codex Duplicate Key Regression, 13-Slot Equipment & Sets, Lv 500/Free Subclass UI, Dev Tools & Updates Panel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof (globalThis as Record<string, unknown>).window !== 'undefined') {
      delete (globalThis as Record<string, unknown>).window;
    }
  });

  it('Codex Regression Test: renders all 10 Codex categories and Bestiary Thornback Boar (item_raw_venison) with ZERO React duplicate key warnings or console errors', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({ seed: 8001, skipFirstRunModal: true });
    // Mark Thornback Boar as encountered so its full Bestiary drop table & cross-links render
    const codexState = state.account.codex ?? {
      discoveredIds: [],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    };
    codexState.killCounts.enemy_forest_boar = 12;
    state.account.codex = codexState;
    const activeChar = state.characters[state.activeCharacterId];

    // Verify zero duplicate `${category}::${id}` entries or duplicate cross-links in the unified builder
    const entries = buildUnifiedCodexEntries(state, activeChar, contentRegistry);
    const seenKeys = new Set<string>();
    for (const entry of entries) {
      const composite = `${entry.category}::${entry.id}`;
      expect(seenKeys.has(composite)).toBe(false);
      seenKeys.add(composite);

      const seenLinks = new Set<string>();
      for (const link of entry.relatedLinks) {
        const linkKey = `${link.category}_${link.id}`;
        expect(seenLinks.has(linkKey)).toBe(false);
        seenLinks.add(linkKey);
      }
    }

    // Specifically verify Thornback Boar has only ONE deduplicated cross-link to materials::item_raw_venison
    const boarEntry = entries.find((e) => e.category === 'bestiary' && e.id === 'enemy_forest_boar');
    expect(boarEntry).toBeDefined();
    const venisonLinks = boarEntry!.relatedLinks.filter(
      (l) => l.category === 'materials' && l.id === 'item_raw_venison'
    );
    expect(venisonLinks.length).toBe(1);

    // Render MasterLoreCodex jumping directly to Thornback Boar
    const boarHtml = renderToStaticMarkup(
      createElement(MasterLoreCodex, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        initialTarget: { entryId: 'enemy_forest_boar', category: 'bestiary', nonce: 1 },
      })
    );
    expect(boarHtml).toContain('Thornback Boar');

    // Render MasterLoreCodex across every single one of the 10 categories
    for (let i = 0; i < CODEX_CATEGORIES.length; i++) {
      const cat = CODEX_CATEGORIES[i].id;
      const firstInCat = entries.find((e) => e.category === cat);
      expect(firstInCat).toBeDefined();
      const html = renderToStaticMarkup(
        createElement(MasterLoreCodex, {
          saveState: state,
          activeChar,
          sendIntent: () => {},
          initialTarget: { entryId: firstInCat!.id, category: cat, nonce: i + 10 },
        })
      );
      expect(html).toContain('Master Lore Codex');
    }

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  }, 15000);

  it('renders 12-slot Equipment Paperdoll, 2H Occupied indicator, Active Set Bonuses, and Unified Pathfinder Tool Belt Master badge cleanly', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({ seed: 8002, skipFirstRunModal: true });
    const unifiedSet = contentRegistry.sets
      .all()
      .find((s) => s.id === 'set_pathfinder_t12')!;

    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: unifiedSet.id, tier: 'artifact', autoEquip: true },
      contentRegistry
    ).state;
    const activeClsId = state.characters[state.activeCharacterId].classId;
    const twoHandItemId = `item_${activeClsId}_t6_2h`;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: twoHandItemId, tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const twoHandInst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === twoHandItemId
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: twoHandInst.instanceId },
      contentRegistry
    ).state;
    // Equip a Tool Belt tool to complete the 10pc + Tool Belt Master Synergy
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_t12_tool_pickaxe_t12', tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const pickaxeInst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_t12_tool_pickaxe_t12'
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_TOOL', instanceId: pickaxeInst.instanceId },
      contentRegistry
    ).state;

    // Combat tab: activate Combat loadout to verify 12-slot Combat paperdoll + 2H Occupied
    state = dispatchIntent(
      state,
      { type: 'SET_ACTIVE_LOADOUT', domain: 'combat' },
      contentRegistry
    ).state;
    const activeCharCombat = state.characters[state.activeCharacterId];
    const combatHtml = renderToStaticMarkup(
      createElement(InventoryGearView, {
        saveState: state,
        activeChar: activeCharCombat,
        sendIntent: () => {},
      })
    );
    expect(combatHtml).toContain('data-testid="equipment-tab-combat"');
    expect(combatHtml).toContain('data-testid="equipment-tab-lifeskill"');
    expect(combatHtml).toContain('2H Occupied');
    expect(combatHtml).toContain('Active Set Bonuses');
    expect(combatHtml).toContain('Earring 1');
    expect(combatHtml).toContain('Earring 2');
    expect(combatHtml).toContain('Necklace');
    expect(combatHtml).toContain('Belt');
    expect(combatHtml).not.toContain('Dedicated Tool Slot (1)');

    // Lifeskill tab (activate Lifeskill loadout): Unified Pathfinder 10pc + Tool Belt Master
    state = dispatchIntent(
      state,
      { type: 'SET_ACTIVE_LOADOUT', domain: 'lifeskill' },
      contentRegistry
    ).state;
    const activeCharLs = state.characters[state.activeCharacterId];
    const lsHtml = renderToStaticMarkup(
      createElement(InventoryGearView, {
        saveState: state,
        activeChar: activeCharLs,
        sendIntent: () => {},
      })
    );
    expect(lsHtml).toContain('Tool Belt Master');
    expect(lsHtml).not.toContain('Dedicated Tool Slot (1)');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders CharacterView and QuestsAndNpcView with / 500 level cap and Free Lv 20/40 Subclass Switching', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({ seed: 8003, skipFirstRunModal: true });
    const activeChar0 = state.characters[state.activeCharacterId];
    const cls = contentRegistry.classes.get(activeChar0.classId)!;
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_CLASS_LEVEL', classId: cls.id, level: 40 },
      contentRegistry
    ).state;
    // Select Subclass 1 so Subclass 2 button renders "Switch Free"
    state = dispatchIntent(
      state,
      { type: 'SELECT_SUBCLASS', subclassId: cls.subclasses[0].id },
      contentRegistry
    ).state;
    const activeChar = state.characters[state.activeCharacterId];

    const charHtml = renderToStaticMarkup(
      createElement(CharacterView, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        onOpenNewCharacter: () => {},
        onOpenDeleteCharacter: () => {},
        onJumpToQuests: () => {},
        onJumpToFactions: () => {},
      })
    );
    expect(charHtml).toContain('/ 500');
    expect(charHtml).toContain('Subclasses (Free Swap)');
    expect(charHtml).toContain('Switch Free');

    const questsHtml = renderToStaticMarkup(
      createElement(QuestsAndNpcView, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
      })
    );
    expect(questsHtml).toContain('Vaelor');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('verifies Electron NSIS auto-update config, renders UpdatesPanel (Web & mocked Desktop NSIS), and keeps SettingsView DevToolsPanel collapsed by default', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Verify Electron NSIS + GitHub Releases auto-update configuration
    expect(electronBuilderConfig.nsis?.deleteAppDataOnUninstall).toBe(false);
    expect(
      (electronBuilderConfig.win?.target as Array<{ target: string }>).some(
        (t) => t.target === 'nsis'
      )
    ).toBe(true);
    expect(electronBuilderConfig.publish?.[0]?.provider).toBe('github');
    expect(electronBuilderConfig.publish?.[0]?.owner).toBe('paternaldread');
    expect(electronBuilderConfig.publish?.[0]?.repo).toBe('runewild');

    const state = createInitialSaveState({ seed: 8004, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    // 1. Web / PWA mode rendering
    const updatesHtml = renderToStaticMarkup(
      createElement(UpdatesPanel, {
        settings: state.settings,
        onPatchSettings: () => {},
      })
    );
    expect(updatesHtml).toContain('v1.4.0');
    expect(updatesHtml).toContain('Web / PWA');
    expect(updatesHtml).toContain('https://github.com/paternaldread/runewild/releases');
    expect(updatesHtml).toContain('Check for Updates');
    expect(updatesHtml).toContain('Auto-check on Startup');
    expect(updatesHtml).toContain('%APPDATA%');

    // 2. Mocked Electron Desktop runtime rendering
    (globalThis as Record<string, unknown>).window = {
      runewildDesktop: {
        isDesktop: true,
        readSlot: () => null,
        writeSlot: () => true,
        deleteSlot: () => true,
        getAppVersion: async () => '1.4.0',
        getUpdateStatus: async () => ({
          state: 'idle',
          currentVersion: '1.4.0',
          message: 'Ready',
        }),
        checkForUpdates: async () => ({
          state: 'up_to_date',
          currentVersion: '1.4.0',
          message: 'Up to date',
        }),
        installUpdate: async () => true,
        onUpdateStatus: () => () => {},
        openReleasesPage: async () => true,
      },
    };
    const desktopUpdatesHtml = renderToStaticMarkup(
      createElement(UpdatesPanel, {
        settings: state.settings,
        onPatchSettings: () => {},
      })
    );
    expect(desktopUpdatesHtml).toContain('Desktop (NSIS Auto-Update)');
    expect(desktopUpdatesHtml).toContain('GitHub Releases');
    delete (globalThis as Record<string, unknown>).window;

    // 3. SettingsView keeps DevToolsPanel collapsed by default
    const settingsHtml = renderToStaticMarkup(
      createElement(SettingsView, {
        saveState: state,
        activeChar,
        isDark: true,
        onToggleTheme: () => {},
        isRunning: true,
        onToggleRunning: () => {},
        saveMeta: { activeSlot: 'a', seq: 1, savedAtEpochMs: 0 },
        onManualSave: () => {},
        onExportSave: () => 'RW1:test',
        onImportSave: () => ({ ok: true }),
        onReplayOnboarding: () => {},
        sendIntent: () => {},
        onStepTicks: () => {},
        onSimulateOffline: () => {},
        onResetSeed: () => {},
        onNewSave: () => {},
        eventLog: [],
      })
    );
    expect(settingsHtml).toContain('Updates &amp; Release Channel');
    expect(settingsHtml).toContain('Developer Tools');
    expect(settingsHtml).not.toContain('data-testid="dev-tools-panel"');

    // 4. Full 8-tab DevToolsPanel renders cleanly
    const devHtml = renderToStaticMarkup(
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
      })
    );
    expect(devHtml).toContain('Simulation');
    expect(devHtml).toContain('Character');
    expect(devHtml).toContain('Currencies');
    expect(devHtml).toContain('Items &amp; Sets');
    expect(devHtml).toContain('Unlocks');
    expect(devHtml).toContain('Combat &amp; World');
    expect(devHtml).toContain('Skills &amp; Craft');
    expect(devHtml).toContain('Save &amp; System');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
