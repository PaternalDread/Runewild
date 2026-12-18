import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MultiShopBrowserPanel } from './GearShopV100Panels';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';

const noop = () => {};

describe('Runewild v1.0.2 Hotfix 2 — Bank / Shop / Salvage View Boundary Cleanup', () => {
  it('1. Bank view renders Shared Vault Storage & Routing + compact Go to Shop jump button, with ZERO vendor, Buy/Sell, or Bulk Salvage UI', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 102910, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];

      const bankHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'bank',
          onOpenShop: noop,
        })
      );

      expect(bankHtml).toContain('data-testid="bank-view"');
      expect(bankHtml).toContain('data-testid="bank-go-to-shop-btn"');
      expect(bankHtml).toContain('Go to Shop');
      expect(bankHtml).toContain('data-testid="bank-overflow-access"');

      // Strictly NO vendor card, NO Buy/Sell controls, NO Bulk Salvage UI inside Bank
      expect(bankHtml).not.toContain('Oakhaven Outfitter');
      expect(bankHtml).not.toContain('Buy Stock');
      expect(bankHtml).not.toContain('Sell Items');
      expect(bankHtml).not.toContain('data-testid="shop-bulk-sell-panel"');
      expect(bankHtml).not.toContain('data-testid="inventory-bulk-salvage-panel"');
      expect(bankHtml).not.toContain('Bulk Salvage');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. Shop view renders vendor catalogs, Buy Stock / Sell Items, Bag/Bank/Overflow sell toggle, and Bulk Sell panel, with ZERO Shared Vault management and ZERO Bulk Salvage', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 102911, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];
      addItemToInventory(activeChar.inventory, 'item_steel_longsword', 2, contentRegistry, undefined, 'poor');
      state.overflowStash.push({
        instanceId: 'ovf_shop_1',
        itemId: 'item_copper_ore',
        tier: 'common',
        quantity: 5,
      });

      const shopBuyHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'shop',
        })
      );
      expect(shopBuyHtml).toContain('data-testid="shop-view"');
      expect(shopBuyHtml).toContain('data-testid="shop-mode-buy"');
      expect(shopBuyHtml).toContain('data-testid="shop-mode-sell"');
      expect(shopBuyHtml).toContain('Regional Outfitters');

      const shopSellHtml = renderToStaticMarkup(
        createElement(MultiShopBrowserPanel, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialMode: 'sell',
        })
      );
      expect(shopSellHtml).toContain('data-testid="shop-sell-source-inventory"');
      expect(shopSellHtml).toContain('data-testid="shop-sell-source-bank"');
      expect(shopSellHtml).toContain('data-testid="shop-sell-source-overflow"');
      expect(shopSellHtml).toContain('data-testid="shop-bulk-sell-panel"');
      expect(shopSellHtml).toContain('data-testid="shop-bulk-sell-trigger-btn"');

      // Strictly NO Bulk Salvage and NO Shared Bank Vault management inside Shop
      expect(shopSellHtml).not.toContain('Bulk Salvage');
      expect(shopSellHtml).not.toContain('Shared Account Bank');
      expect(shopSellHtml).not.toContain('+10 Slots');
      expect(shopSellHtml).not.toContain('data-testid="inventory-bulk-salvage-panel"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. Inventory hosts dedicated Bulk Salvage Tooling and Workshop hosts upgraded Quick Salvage Bench with Salvaging XP preview & quick Bulk Salvage', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 102912, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];
      addItemToInventory(activeChar.inventory, 'item_steel_longsword', 2, contentRegistry, undefined, 'common');
      state.overflowStash.push({
        instanceId: 'ovf_salv_ui_1',
        itemId: 'item_steel_longsword',
        tier: 'uncommon',
        quantity: 1,
      });

      const invHtml = renderToStaticMarkup(
        createElement(InventoryBankHubView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          subTab: 'bag',
        })
      );
      expect(invHtml).toContain('data-testid="inventory-bulk-salvage-panel"');
      expect(invHtml).toContain('data-testid="inventory-bulk-salvage-trigger-btn"');
      expect(invHtml).toContain('data-testid="bulk-salvage-source-inventory"');
      expect(invHtml).toContain('data-testid="bulk-salvage-source-overflow"');
      expect(invHtml).toContain('Salvaging XP');

      const workshopHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
        })
      );
      expect(workshopHtml).toContain('data-testid="workshop-salvage-bench"');
      expect(workshopHtml).toContain('data-testid="workshop-bulk-salvage-btn"');
      expect(workshopHtml).toContain('Salvaging XP');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
