import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CharacterCreationModal } from './CharacterModals';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { createInitialSaveState } from '../sim/stateFactory';
import { dispatchIntent } from '../sim/engine';
import { contentRegistry } from '../registry/contentRegistry';

describe('Part 3A Dynamic UI Rendering (Zero Console Errors/Warnings)', () => {
  it('renders CharacterCreationModal with all 10 races, 20 classes, and live synergy cleanly', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const html = renderToStaticMarkup(
      <CharacterCreationModal
        isOpen={true}
        mode="first_run"
        sendIntent={() => {}}
      />
    );

    expect(html).toContain('Lineage (10 Races)');
    expect(html).toContain('Sylvani');
    expect(html).toContain('Ironbound');
    expect(html).toContain('Pelagic');
    expect(html).toContain('Paladin');
    expect(html).toContain('Assassin');
    expect(html).toContain('Synergy:');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    errSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('renders CharacterView & CombatView cleanly for new Part 3A race/class combinations with advanced class unlock panel', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({
      seed: 3501,
      raceId: 'ironbound',
      classId: 'guardian',
      racialChoice: { ironboundCore: 'arcane_core' },
      skipFirstRunModal: true,
    });
    const ch = state.characters[state.activeCharacterId];
    ch.inventory.push({
      instanceId: 'ib_ingot',
      itemId: 'item_copper_ingot',
      tier: 'common',
      quantity: 3,
    });

    const charHtml = renderToStaticMarkup(
      <CharacterView
        saveState={state}
        activeChar={ch}
        sendIntent={() => {}}
        onOpenNewCharacter={() => {}}
        onOpenDeleteCharacter={() => {}}
        onJumpToQuests={() => {}}
        onJumpToFactions={() => {}}
      />
    );

    expect(charHtml).toContain('Ironbound');
    expect(charHtml).toContain('Guardian');
    expect(charHtml).toContain('Advanced Classes');
    expect(charHtml).toContain('Tireless');
    expect(charHtml).toContain('arcane core');

    const combatState = dispatchIntent(
      state,
      { type: 'START_COMBAT', enemyId: 'enemy_forest_boar', regionId: 'oakhaven_reach' },
      contentRegistry
    ).state;
    const combatChar = combatState.characters[combatState.activeCharacterId];
    const combatHtml = renderToStaticMarkup(
      <CombatView saveState={combatState} activeChar={combatChar} sendIntent={() => {}} />
    );
    expect(combatHtml).toContain('Repair');
    expect(combatHtml).toContain('ironbound');
    expect(combatHtml).toContain('Overclock');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    errSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
