import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CombatView } from './CombatView';
import { ItemTooltipCard } from './ItemTooltipCard';
import { SettingsView } from './OverflowViews';
import { PartyView } from './PartyView';
import { contentRegistry } from '../registry/contentRegistry';
import { startCombatOnDraft } from '../sim/combat';
import { dispatchIntent } from '../sim/engine';
import { createInitialSaveState } from '../sim/stateFactory';

describe('Runewild v1.1.2 — UI Verification (File Save, Combat Juice, Party Auto-Follow, 3-Layer Tooltip)', () => {
  it('SettingsView shows universal file Export/Import buttons and omits Firebase & RW1 textarea', () => {
    const state = createInitialSaveState({ seed: 101, skipFirstRunModal: true });
    const html = renderToStaticMarkup(
      React.createElement(SettingsView, {
        saveState: state,
        activeChar: state.characters[state.activeCharacterId],
        isDark: true,
        onToggleTheme: vi.fn(),
        isRunning: true,
        onToggleRunning: vi.fn(),
        saveMeta: null,
        onManualSave: vi.fn(),
        onExportSave: () => '',
        onImportSave: vi.fn(),
        sendIntent: vi.fn(),
        onStepTicks: vi.fn(),
        onSimulateOffline: vi.fn(),
        onResetSeed: vi.fn(),
        onNewSave: vi.fn(),
        eventLog: [],
      })
    );
    expect(html).toContain('Export Save (.json)');
    expect(html).toContain('Import Save File');
    expect(html).not.toContain('Export RW1');
    expect(html).not.toContain('Cloud Save');
    expect(html).not.toContain('Firebase');
  });

  it('CombatView renders stance pill, enemy intent/cast bar, and open-world respawn banner', () => {
    const state = createInitialSaveState({ seed: 202, skipFirstRunModal: true });
    const char = state.characters[state.activeCharacterId];
    const region = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const enemy = contentRegistry.enemies.get(region.enemyIds[0])!;
    startCombatOnDraft({
      state,
      character: char,
      regionId: region.id,
      enemyId: enemy.id,
      registry: contentRegistry,
      events: [],
    });

    const activeHtml = renderToStaticMarkup(
      React.createElement(CombatView, {
        saveState: state,
        activeChar: char,
        sendIntent: vi.fn(),
        isolatedMode: 'hunting',
      })
    );
    expect(activeHtml).toContain('data-testid="combat-stance-pill"');
    expect(activeHtml).toContain('data-testid="enemy-intent-bar"');

    // During open-world respawn delay
    char.activeTask.respawnTicksRemaining = 65;
    char.activeTask.respawnDurationTicks = 80;
    const respawnHtml = renderToStaticMarkup(
      React.createElement(CombatView, {
        saveState: state,
        activeChar: char,
        sendIntent: vi.fn(),
        isolatedMode: 'hunting',
      })
    );
    expect(respawnHtml).toContain('data-testid="combat-respawn-banner"');
    expect(respawnHtml).toContain('Searching for next enemy...');
  });

  it('PartyView renders Auto-Follow On badge and Manual Lock + Resume Auto when overridden', () => {
    let state = createInitialSaveState({ seed: 303, skipFirstRunModal: true });
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'Sera', raceId: 'valeri', classId: 'cleric' },
      contentRegistry
    ).state;
    const altId = Object.keys(state.characters).find((id) => id !== state.activeCharacterId)!;
    state = dispatchIntent(
      state,
      { type: 'FORM_PARTY', mode: 'combat', memberIds: [altId] },
      contentRegistry
    ).state;

    const autoHtml = renderToStaticMarkup(
      React.createElement(PartyView, {
        saveState: state,
        activeChar: state.characters[state.activeCharacterId],
        sendIntent: vi.fn(),
      })
    );
    expect(autoHtml).toContain('data-testid="party-auto-follow-badge"');

    state = dispatchIntent(
      state,
      { type: 'SET_PARTY_MODE', mode: 'gathering', manualOverride: true },
      contentRegistry
    ).state;
    const lockedHtml = renderToStaticMarkup(
      React.createElement(PartyView, {
        saveState: state,
        activeChar: state.characters[state.activeCharacterId],
        sendIntent: vi.fn(),
      })
    );
    expect(lockedHtml).toContain('data-testid="party-manual-lock-badge"');
    expect(lockedHtml).toContain('data-testid="party-resume-auto-btn"');
    expect(lockedHtml).toContain('Resume Auto');
  });

  it('ItemTooltipCard enforces 3-layer format and strips generic clichés', () => {
    const clean = renderToStaticMarkup(
      React.createElement(ItemTooltipCard, {
        title: 'Runed Iron Greatsword',
        tags: ['T3', 'Rare'],
        mechanics: React.createElement('div', null, '+42 Attack Power'),
        flavorLine: 'Tempered in the ash-hearths of Kaeldrin.',
      })
    );
    expect(clean).toContain('data-testid="three-layer-tooltip-card"');
    expect(clean).toContain('Runed Iron Greatsword');
    expect(clean).toContain('+42 Attack Power');
    expect(clean).toContain('Tempered in the ash-hearths of Kaeldrin.');

    const stripped = renderToStaticMarkup(
      React.createElement(ItemTooltipCard, {
        title: 'Test Blade',
        mechanics: React.createElement('div', null, '+10 Power'),
        flavorLine: 'Unleash your potential and forge your destiny!',
      })
    );
    expect(stripped).not.toContain('Unleash your potential');
  });
});
