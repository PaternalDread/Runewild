import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getActiveTaskTrackerInfo } from '../App';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { UNIFIED_NON_COMBAT_SET_ID } from '../content/sets';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';
import { InventoryGearView } from './InventoryAndBankViews';
import { SkillsView } from './SkillsView';

describe('Runewild v0.9.0 UI — Sidebar Active Task Cancel Fix, 12-Slot Paperdoll & Unified Pathfinder Synergy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Part 0: getActiveTaskTrackerInfo maps every task state cleanly and NEVER labels an active skill or craft as Flee Combat (even if stale combatState existed)', () => {
    let state = createInitialSaveState({ seed: 9101, skipFirstRunModal: true });
    const charId = state.activeCharacterId;

    // 1. Idle
    const idleInfo = getActiveTaskTrackerInfo(state.characters[charId]);
    expect(idleInfo.canCancel).toBe(false);
    expect(idleInfo.cancelIntent).toBeNull();
    expect(idleInfo.headerLabel).toBe('Status: Idle');

    // 2. Active Skill (including regression check with manually injected stale combatState!)
    const starterRegion = contentRegistry.regions.all().find((r) => r.enemyIds.length > 0)!;
    const starterEnemyId = starterRegion.enemyIds[0]!;
    const combatTemplate = dispatchIntent(
      state,
      { type: 'START_COMBAT', regionId: starterRegion.id, enemyId: starterEnemyId },
      contentRegistry
    ).state.characters[charId].combatState!;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;
    const skillCharWithStaleCombat = structuredClone(state.characters[charId]);
    skillCharWithStaleCombat.combatState = structuredClone(combatTemplate);
    const skillInfo = getActiveTaskTrackerInfo(skillCharWithStaleCombat);
    expect(skillInfo.canCancel).toBe(true);
    expect(skillInfo.headerLabel).toBe('Active: Skill');
    expect(skillInfo.cancelLabel).toBe('Stop Skill');
    expect(skillInfo.mobileCancelLabel).toBe('Stop');
    expect(skillInfo.cancelIntent).toEqual({ type: 'STOP_ACTIVE_TASK' });

    // 3. Active Craft
    state.account.workshopStations.station_smelter = 1;
    addItemToInventory(state.characters[charId].inventory, 'item_copper_ore', 20);
    state = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: 'recipe_copper_ingot' },
      contentRegistry
    ).state;
    const craftInfo = getActiveTaskTrackerInfo(state.characters[charId]);
    expect(craftInfo.canCancel).toBe(true);
    expect(craftInfo.headerLabel).toBe('Active: Craft');
    expect(craftInfo.cancelLabel).toBe('Stop Craft');
    expect(craftInfo.mobileCancelLabel).toBe('Stop');
    expect(craftInfo.cancelIntent).toEqual({ type: 'STOP_ACTIVE_TASK' });

    // 4. Active Combat
    state = dispatchIntent(
      state,
      { type: 'START_COMBAT', regionId: starterRegion.id, enemyId: starterEnemyId },
      contentRegistry
    ).state;
    const combatInfo = getActiveTaskTrackerInfo(state.characters[charId]);
    expect(combatInfo.canCancel).toBe(true);
    expect(combatInfo.headerLabel).toBe('Active Combat');
    expect(combatInfo.cancelLabel).toBe('Flee Combat');
    expect(combatInfo.mobileCancelLabel).toBe('Flee');
    expect(combatInfo.cancelIntent).toEqual({ type: 'FLEE_COMBAT' });

    // 5. Active Dungeon
    const dungeon = contentRegistry.dungeons.all()[0]!;
    state = dispatchIntent(
      state,
      { type: 'START_DUNGEON', dungeonId: dungeon.id },
      contentRegistry
    ).state;
    const dungeonInfo = getActiveTaskTrackerInfo(state.characters[charId]);
    expect(dungeonInfo.canCancel).toBe(true);
    expect(dungeonInfo.headerLabel).toBe('Active Dungeon');
    expect(dungeonInfo.cancelLabel).toBe('Flee Dungeon');
    expect(dungeonInfo.mobileCancelLabel).toBe('Flee');
    expect(dungeonInfo.cancelIntent).toEqual({ type: 'FLEE_COMBAT' });

    // 6. Party Paused
    const pausedChar = structuredClone(state.characters[charId]);
    pausedChar.partyPaused = true;
    const pausedInfo = getActiveTaskTrackerInfo(pausedChar);
    expect(pausedInfo.headerLabel).toBe('Party Combat (Paused)');
    expect(pausedInfo.canCancel).toBe(false);
    expect(pausedInfo.cancelIntent).toBeNull();
  });

  it('Part 0 & 1 UI: SkillsView and InventoryGearView render cleanly with 12-slot paperdoll, 25-tool Tool Belt, Unified Pathfinder Synergy, and 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({ seed: 9102, skipFirstRunModal: true });
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: UNIFIED_NON_COMBAT_SET_ID, tier: 'transcendent', autoEquip: true },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_t12_tool_axe_t12', tier: 'transcendent', quantity: 1 },
      contentRegistry
    ).state;
    const axeInst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_t12_tool_axe_t12'
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_TOOL', instanceId: axeInst.instanceId },
      contentRegistry
    ).state;

    const activeChar = state.characters[state.activeCharacterId];

    // SkillsView renders Active state on active action card (global Stop button lives in persistent Sidebar Live Activity Card in v1.0.0)
    const skillsHtml = renderToStaticMarkup(
      createElement(SkillsView, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
        initialSkillId: 'woodcutting',
      })
    );
    expect(skillsHtml).toContain('Active');
    expect(skillsHtml).not.toContain('>Flee</button>');

    // InventoryGearView renders 12-slot Lifeskill Loadout paperdoll (no Dedicated Tool Slot) + Unified Pathfinder + Tool Belt Master
    const invHtml = renderToStaticMarkup(
      createElement(InventoryGearView, {
        saveState: state,
        activeChar,
        sendIntent: () => {},
      })
    );
    expect(invHtml).toContain('data-testid="equipment-tab-lifeskill"');
    expect(invHtml).not.toContain('Dedicated Tool Slot (1)');
    expect(invHtml).toContain('All 126 Non-Combat');
    expect(invHtml).toContain('Tool Belt Master');
    expect(invHtml).toContain('[10pc+Belt]');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
