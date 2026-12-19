import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { EndgameView } from './EndgameView';
import { InventoryBankHubView, InventoryGearView } from './InventoryAndBankViews';
import { MasterLoreCodex } from './MasterLoreCodex';
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { BASE_INVENTORY_SLOTS, MAX_INVENTORY_SLOTS } from '../sim/inventoryRules';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';

const noop = () => {};

describe('Runewild v1.0.3 — Playtest Fixes UI Regression Suite', () => {
  it('1. Item 1 & 2: Bank renders 8 category filters + restored Bulk Salvage (0 vendor UI); App docks Activity Feed beneath Active Task with no top toast banner', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 103101, skipFirstRunModal: true });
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

      // 8 category tabs + restored Bank Bulk Salvage panel + zero vendor UI
      for (const cat of [
        'all',
        'weapons',
        'armor',
        'jewelry',
        'tools',
        'consumables',
        'materials',
        'misc',
      ]) {
        expect(bankHtml).toContain(`data-testid="bank-cat-${cat}"`);
      }
      expect(bankHtml).toContain('data-testid="bank-bulk-salvage-panel"');
      expect(bankHtml).toContain('data-testid="bank-bulk-salvage-trigger-btn"');
      expect(bankHtml).toContain('Shared Bank');
      expect(bankHtml).toContain('Carried Inventory');
      expect(bankHtml).not.toContain('Oakhaven Outfitter');
      expect(bankHtml).not.toContain('Buy Stock');

      // App renders Sidebar Activity Feed docked under Active Task Tracker and NO top layout-shifting toast banner
      const appHtml = renderToStaticMarkup(createElement(App));
      expect(appHtml).toContain('data-testid="sidebar-active-task-tracker"');
      expect(appHtml).toContain('data-testid="sidebar-notification-dock"');
      expect(appHtml).toContain('data-testid="sidebar-activity-feed"');
      expect(appHtml.indexOf('sidebar-active-task-tracker')).toBeLessThan(
        appHtml.indexOf('sidebar-notification-dock')
      );
      expect(appHtml).not.toContain('role="status"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. Item 4, 5 & 8: CharacterView owns Class Mastery/Synergy (absent from InventoryGearView); Lore Codex uses canonical category names + sort/tag pills; index.css themes dark scrollbars', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 103102, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];

      // Item 4: Class Mastery & Race x Class Synergy live in CharacterView ONLY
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
      expect(charHtml).toContain('Class Mastery');
      expect(charHtml).toContain('Subclasses');
      expect(charHtml).toContain('data-testid="character-class-xp-bar"');

      const invHtml = renderToStaticMarkup(
        createElement(InventoryGearView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
        })
      );
      expect(invHtml).not.toContain('Class Mastery &amp; Subclasses');
      expect(invHtml).not.toContain('Race × Class Synergy');

      // Item 5: Lore Codex displays canonical skill category labels, sort dropdown, and full tag pills
      const codexHtml = renderToStaticMarkup(
        createElement(MasterLoreCodex, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialTarget: { entryId: 'thieving', category: 'skills', nonce: 1 },
        })
      );
      expect(codexHtml).toContain('data-testid="codex-sort-select"');
      expect(codexHtml).toContain('data-testid="codex-tag-pills"');
      expect(codexHtml).toContain('Guile &amp; Trade');
      expect(codexHtml).toContain('Lore &amp; Exploration');
      expect(codexHtml).toContain('Science &amp; Medicine');

      // Item 8: Obsidian/Gold dark scrollbar rules exist in src/index.css
      const indexCss = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
      expect(indexCss).toContain('--scrollbar-track');
      expect(indexCss).toContain('--scrollbar-thumb');
      expect(indexCss).toContain('::-webkit-scrollbar');
      expect(indexCss).toContain('scrollbar-color');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. Item 3, 6, 7 & 9: Quest labels use Craft for ingots; Workshop target rarity selector works even with full bag + Bank space; EXP bars compute non-zero mid-level progress; Hunting Grounds enemies sort cleanly', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      let state = createInitialSaveState({ seed: 103103, skipFirstRunModal: true });
      const charId = state.activeCharacterId;
      state.account.workshopStations.station_forge = 2;
      state.characters[charId].skills.smithing = { level: 30, xp: 0 };
      // Give mid-level within-level XP to Mining Lv 15 and Warrior Class Lv 12 so EXP bars MUST be > 0%
      state.characters[charId].skills.mining = { level: 15, xp: 250 };
      state.characters[charId].classLevels.warrior = { level: 12, xp: 300 };

      // Fill bag to 40/40 and put recipe_steel_longsword materials in Shared Bank
      for (let i = 0; i < BASE_INVENTORY_SLOTS; i++) {
        state.characters[charId].inventory.push({
          instanceId: `ui_bag_fill_${i}`,
          itemId: 'item_copper_blade',
          tier: 'common',
          quantity: 1,
          durability: 10 + (i % 60),
          maxDurability: 80,
        });
      }
      const swordRec = contentRegistry.recipes.get('recipe_steel_longsword')!;
      for (const inp of swordRec.inputs) {
        addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 20, contentRegistry);
      }

      // Accept Echoes of the First Lattice (quest_v1_main_01)
      state = dispatchIntent(
        state,
        { type: 'ACCEPT_QUEST', questId: 'quest_v1_main_01' },
        contentRegistry
      ).state;
      const activeChar = state.characters[charId];

      // Item 3: Quests UI labels copper ingot objective with 'Craft' instead of 'Gather'
      const questsHtml = renderToStaticMarkup(
        createElement(QuestsAndNpcView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
        })
      );
      expect(questsHtml).toContain('Echoes of the First Lattice');
      expect(questsHtml).toContain('Craft:');

      // Item 6: Workshop renders Target Rarity selector for recipe_steel_longsword and is NOT blocked by Bag Full
      const workshopHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialStationId: 'station_forge',
        })
      );
      expect(workshopHtml).toContain('data-testid="workshop-target-tier-recipe_steel_longsword"');
      expect(workshopHtml).not.toContain('Bag Full (40/40)');

      // Item 6 & 7: SkillsView Processing cards have no stray passive toggle; Mining Lv 15 XP bar has non-zero width > 0%
      const procHtml = renderToStaticMarkup(
        createElement(SkillsView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          lockedCategory: 'processing',
        })
      );
      expect(procHtml).not.toContain('Passive Crafting');

      const gatherHtml = renderToStaticMarkup(
        createElement(SkillsView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          lockedCategory: 'gathering',
          initialSkillId: 'mining',
          onOpenParty: noop,
        })
      );
      expect(gatherHtml).toContain('data-testid="selected-skill-xp-bar"');
      expect(gatherHtml).toContain('data-testid="skill-card-xp-mining"');
      expect(gatherHtml).not.toContain('data-testid="lifeskill-open-party-btn"');
      // Verify within-level XP bar for Mining Lv 15 (xp: 250) does NOT collapse to 0%
      expect(gatherHtml).not.toContain('data-testid="selected-skill-xp-bar" style="width:0%"');

      // Item 7: CharacterView class XP bar at Lv 12 (xp: 300) does NOT collapse to 0%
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
      expect(charHtml).toContain('data-testid="character-class-xp-bar"');
      expect(charHtml).not.toContain('data-testid="character-class-xp-bar" style="width:0%"');

      // Item 9: CombatView renders sorted Hunting Grounds enemy grid
      const combatHtml = renderToStaticMarkup(
        createElement(CombatView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          isolatedMode: 'hunting',
        })
      );
      expect(combatHtml).toContain('data-testid="hunting-grounds-enemy-grid"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('4. Item 10, 11, 13 & 14: renders Carried Bag +5/+10/+25/+50 & Max (500) controls, Two-Tab Equipment window (no 250g/Lv20 gate), Rebirth Total Skill Levels (7,500/15,000/30,000), and Endgame Vendor stock/cost UI', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 103104, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];

      // Carried Inventory +5/+10/+25/+50 expansion controls & Two-Tab Equipment window (no legacy 250g/Lv20 unlock gate)
      const invHtml = renderToStaticMarkup(
        createElement(InventoryGearView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
        })
      );
      expect(invHtml).toContain('data-testid="equipment-tab-combat"');
      expect(invHtml).toContain('data-testid="equipment-tab-lifeskill"');
      expect(invHtml).toContain('data-testid="equipment-set-active-btn"');
      expect(invHtml).toContain('data-testid="carried-inventory-expand-controls"');
      expect(invHtml).toContain('data-testid="expand-inventory-5"');
      expect(invHtml).toContain('data-testid="expand-inventory-10"');
      expect(invHtml).toContain('data-testid="expand-inventory-25"');
      expect(invHtml).toContain('data-testid="expand-inventory-50"');
      expect(invHtml).not.toContain('Smithing Lv 20');
      expect(invHtml).not.toContain('250g');

      // At cap (500), shows Max (500 Slots) badge
      const maxedChar = { ...activeChar, maxInventorySlots: MAX_INVENTORY_SLOTS };
      const invMaxHtml = renderToStaticMarkup(
        createElement(InventoryGearView, {
          saveState: {
            ...state,
            characters: { ...state.characters, [state.activeCharacterId]: maxedChar },
          },
          activeChar: maxedChar,
          sendIntent: noop,
        })
      );
      expect(invMaxHtml).toContain('data-testid="carried-inventory-max-badge"');
      expect(invMaxHtml).toContain('Max (500 Slots)');

      // Item 13 & 14: EndgameView renders Rebirth Total Skill Level requirements (7,500 / 15,000 / 30,000) & Vendor caps
      const prestigeHtml = renderToStaticMarkup(
        createElement(EndgameView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialSubTab: 'prestige',
        })
      );
      expect(prestigeHtml).toContain('data-testid="rebirth-total-skill-req-1"');
      expect(prestigeHtml).toContain('7,500');
      expect(prestigeHtml).toContain('15,000');
      expect(prestigeHtml).toContain('30,000');

      const vendorHtml = renderToStaticMarkup(
        createElement(EndgameView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialSubTab: 'vendor_events',
        })
      );
      expect(vendorHtml).toContain('data-testid="endgame-vendor-offer-offer_resonance_tome"');
      expect(vendorHtml).toContain('per Rebirth');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
