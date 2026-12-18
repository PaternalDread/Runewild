import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CombatView } from './CombatView';
import { EndgameView } from './EndgameView';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { MasterLoreCodex } from './MasterLoreCodex';
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { SkillsView } from './SkillsView';
import { StatsView } from './StatsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';

describe('v0.8.0 QA, Balance & UX Overhaul — UI Regression Suite (Zero Console Errors/Warnings)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders CombatView (4 slots + 3-mode Auto-Cast), SkillsView (Workshop handoff), WorkshopView, QuestsAndNpcView, EndgameView (WT 1-10 & Account Prestige), Bank/Overflow, StatsView, and Codex with 0 errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const noop = () => {};

    let state = createInitialSaveState({
      seed: 8200,
      raceId: 'valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const charId = state.activeCharacterId;

    // Populate multi-rarity gear for Bulk Salvage preview & Bank/Overflow filters
    addItemToInventory(state.characters[charId].inventory, 'item_copper_blade', 1, contentRegistry, undefined, 'common');
    addItemToInventory(state.characters[charId].inventory, 'item_copper_blade', 1, contentRegistry, undefined, 'rare');
    addItemToInventory(state.sharedBank.items, 'item_copper_ingot', 12, contentRegistry, undefined, 'epic');
    addItemToInventory(state.overflowStash, 'item_oak_log', 25, contentRegistry, undefined, 'uncommon');
    state.account.codex!.killCounts.enemy_forest_boar = 7;
    state.account.stats!.totalEnemiesDefeated = 7;
    state.characters[charId].stats!.enemiesDefeated = 7;

    // Accept one quest so Active/Available/Completed filters all have context
    state = dispatchIntent(
      state,
      { type: 'ACCEPT_QUEST', questId: 'quest_oakhaven_provisioning' },
      contentRegistry
    ).state;

    const activeChar = state.characters[charId];

    // 1. CombatView: 4-slot loadout + 3-mode Auto-Cast
    const combatHtml = renderToStaticMarkup(
      createElement(CombatView, { saveState: state, activeChar, sendIntent: noop })
    );
    expect(combatHtml).toContain('Auto-Cast:');
    expect(combatHtml).toContain('Manual');
    expect(combatHtml).toContain('Basic Auto');
    expect(combatHtml).toContain('Full Auto');
    expect(combatHtml).toContain('Ability Loadout');

    // 2. SkillsView: Workshop separation & progression-only passives
    const skillsHtml = renderToStaticMarkup(
      createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        onOpenWorkshopForSkill: noop,
      })
    );
    expect(skillsHtml).toContain('Skills (150)');

    // 3. WorkshopView: station tiers & crafting speed perks
    const workshopHtml = renderToStaticMarkup(
      createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSkillId: 'smithing',
      })
    );
    expect(workshopHtml).toContain('Workshop Stations');

    // 4. QuestsAndNpcView: Active / Available / Completed tabs + Class Trials
    const questsHtml = renderToStaticMarkup(
      createElement(QuestsAndNpcView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    );
    expect(questsHtml).toContain('Active');
    expect(questsHtml).toContain('Available');
    expect(questsHtml).toContain('Completed');

    // 5. EndgameView: Account-Wide Prestige + World Tiers 1-10
    const endgameHtml = renderToStaticMarkup(
      createElement(EndgameView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        onJumpToCombat: noop,
      })
    );
    expect(endgameHtml).toContain('Account-Wide 3-Tier Rebirth Ladder');
    expect(endgameHtml).toContain('World Tiers');

    // 6. Bank & Overflow Stash views (filters, grouping, partial claim, bulk salvage keys)
    const bankHtml = renderToStaticMarkup(
      createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bank',
        onSubTabChange: noop,
      })
    );
    expect(bankHtml).toContain('Set Gear Only');
    expect(bankHtml).toContain('Group:');

    const bagHtml = renderToStaticMarkup(
      createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    );
    expect(bagHtml).toContain('Overflow Stash / Mailbox');
    expect(bagHtml).toContain('Bulk Sell (All Tiers)');
    expect(bagHtml).toContain('Bulk Salvage Gear');

    // 7. StatsView: Account + Hero + Top Enemies + 150 Skills
    const statsHtml = renderToStaticMarkup(
      createElement(StatsView, {
        saveState: state,
        activeChar,
      })
    );
    expect(statsHtml).toContain('Account Lifetime Statistics');
    expect(statsHtml).toContain('Thornback Boar');
    expect(statsHtml).toContain('150');

    // 8. MasterLoreCodex: renders cleanly & sync guard preserves target key
    const codexHtml = renderToStaticMarkup(
      createElement(MasterLoreCodex, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialTarget: { entryId: 'woodcutting', category: 'skills', nonce: 1 },
      })
    );
    expect(codexHtml).toContain('Woodcutting');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
