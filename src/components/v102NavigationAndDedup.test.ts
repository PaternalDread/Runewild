import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { OverflowSheetModal } from './OverflowViews';
import { PartyView } from './PartyView';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { createInitialSaveState } from '../sim/stateFactory';

const noop = () => {};

describe('Runewild v1.0.2 — Dedicated Party Route, Combat Chip Isolation, Inventory/Bank/Shop Deduplication & Unified Loadout Menu', () => {
  it('1. exposes dedicated top-level Party sidebar route and mobile OverflowSheet entry rendering PartyView with 6 modes, 5 explicit member states, presets, and loot/readiness settings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      let state = createInitialSaveState({
        seed: 102101,
        characterName: 'Commander',
        skipFirstRunModal: true,
      });
      const leadId = state.activeCharacterId;
      state = dispatchIntent(
        state,
        { type: 'CREATE_CHARACTER', name: 'ScoutAlt', raceId: 'sylvani', classId: 'ranger' },
        contentRegistry
      ).state;
      const altId = state.activeCharacterId;
      state = dispatchIntent(
        state,
        { type: 'SWITCH_CHARACTER', characterId: leadId },
        contentRegistry
      ).state;
      state = dispatchIntent(
        state,
        { type: 'FORM_PARTY', mode: 'crafting', memberIds: [altId] },
        contentRegistry
      ).state;

      // Desktop sidebar has dedicated top-level Party route and renders PartyView
      const appPartyHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'party' }));
      expect(appPartyHtml).toContain('data-testid="sidebar-route-party"');
      expect(appPartyHtml).toContain('data-testid="party-view"');

      // Mobile OverflowSheetModal exposes Party parity entry
      const mobileSheetHtml = renderToStaticMarkup(
        createElement(OverflowSheetModal, {
          open: true,
          activeRoute: null,
          onClose: noop,
          onSelect: noop,
        })
      );
      expect(mobileSheetHtml).toContain('data-testid="mobile-overflow-route-party"');

      // PartyView renders all 6 modes, explicit states, presets, and loot/readiness controls
      const partyHtml = renderToStaticMarkup(
        createElement(PartyView, {
          saveState: state,
          activeChar: state.characters[leadId],
          sendIntent: noop,
        })
      );
      expect(partyHtml).toContain('data-testid="party-view"');
      expect(partyHtml).toContain('data-testid="party-mode-combat"');
      expect(partyHtml).toContain('data-testid="party-mode-dungeon"');
      expect(partyHtml).toContain('data-testid="party-mode-raid"');
      expect(partyHtml).toContain('data-testid="party-mode-infinite"');
      expect(partyHtml).toContain('data-testid="party-mode-gathering"');
      expect(partyHtml).toContain('data-testid="party-mode-crafting"');
      expect(partyHtml).toContain('LEADING');
      expect(partyHtml).toContain('ASSISTING');
      expect(partyHtml).toContain('Party Presets');
      expect(partyHtml).toContain('Loot Routing Policy');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. removes Party & Loadout Manager from all Combat routes (leaving only compact combat-party-status-chip) and removes duplicate Loadout bar from CharacterView', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 102102, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];

      for (const mode of ['training', 'hunting', 'dungeons', 'infinite', 'raids'] as const) {
        const html = renderToStaticMarkup(
          createElement(CombatView, {
            saveState: state,
            activeChar,
            sendIntent: noop,
            isolatedMode: mode,
            onOpenParty: noop,
          })
        );
        expect(html).toContain('data-testid="combat-party-status-chip"');
        expect(html).not.toContain('data-testid="party-builder-panel"');
        expect(html).not.toContain('data-testid="party-loadout-drawer"');
        expect(html).not.toContain('data-testid="open-party-loadout-btn"');
        expect(html).not.toContain('data-testid="unified-loadout-menu"');
      }

      // CharacterView has NO duplicate loadout bar
      const charHtml = renderToStaticMarkup(
        createElement(CharacterView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          onOpenNewCharacter: noop,
          onOpenDeleteCharacter: noop,
          onJumpToQuests: noop,
          onJumpToFactions: noop,
        })
      );
      expect(charHtml).not.toContain('data-testid="unified-loadout-menu"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. strictly deduplicates Inventory, Bank, and Shop routes (no redundant sub-tab bar, single unified Loadouts menu in Inventory, no embedded Shop in Bank, Buy/Sell tabs in Shop)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 102103, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];

      // Inventory route: ONE unified Loadouts menu, NO redundant Bag & Gear / Shared Bank / Shops sub-tab bar, NO duplicate Auto-Equip Best Gear button
      const invHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'bag',
        })
      );
      expect(invHtml).toContain('data-testid="inventory-view"');
      expect(invHtml).toContain('data-testid="unified-loadout-menu"');
      expect(invHtml).toContain('data-testid="loadout-combat-btn"');
      expect(invHtml).toContain('data-testid="loadout-lifeskill-btn"');
      expect(invHtml).toContain('data-testid="loadout-all-btn"');
      expect(invHtml).toContain('data-testid="repair-all-gear-btn"');
      expect(invHtml).toContain('data-testid="repair-all-tools-btn"');
      expect(invHtml).not.toContain('Auto-Equip Best Gear');
      expect(invHtml).not.toContain('Bag &amp; Gear (');
      expect(invHtml).not.toContain('Inventory, Bank &amp; Shops');

      // Bank route: Shared Account Bank + Overflow Stash access, NO embedded NPC Shop, NO redundant sub-tab bar
      const bankHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'bank',
        })
      );
      expect(bankHtml).toContain('data-testid="bank-view"');
      expect(bankHtml).toContain('data-testid="bank-overflow-access"');
      expect(bankHtml).not.toContain('Oakhaven Outfitter');
      expect(bankHtml).not.toContain('Buy Stock');
      expect(bankHtml).not.toContain('Bag &amp; Gear (');
      expect(bankHtml).not.toContain('Inventory, Bank &amp; Shops');

      // Shop route: MultiShopBrowserPanel with Buy Stock / Sell Items tabs, NO redundant sub-tab bar
      const shopHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'shop',
        })
      );
      expect(shopHtml).toContain('data-testid="shop-view"');
      expect(shopHtml).toContain('data-testid="shop-mode-buy"');
      expect(shopHtml).toContain('data-testid="shop-mode-sell"');
      expect(shopHtml).toContain('Oakhaven Outfitter');
      expect(shopHtml).not.toContain('Bag &amp; Gear (');
      expect(shopHtml).not.toContain('Inventory, Bank &amp; Shops');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
