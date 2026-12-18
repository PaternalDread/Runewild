import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EndgameView } from './EndgameView';
import { CombatView } from './CombatView';
import { PartyView } from './PartyView';
import { createInitialSaveState } from '../sim/stateFactory';
import { dispatchIntent } from '../sim/engine';
import { contentRegistry } from '../registry/contentRegistry';

describe('Part 3B Endgame UI Rendering (Zero Console Errors/Warnings)', () => {
  it('renders EndgameView cleanly with Prestige, Legacy Shop, Account Level, and Currencies', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({
      seed: 4501,
      characterName: 'Vaelor',
      skipFirstRunModal: true,
    });
    state.account.accountLevel = 6;
    state.account.legacyPoints = 40;
    state.account.currencies.resonance = 35;
    state.account.currencies.relic_shards = 18;
    state = dispatchIntent(
      state,
      { type: 'SYNC_CALENDAR_EVENTS', deviceMonth: 12, deviceDay: 24 },
      contentRegistry
    ).state;

    const html = renderToStaticMarkup(
      <EndgameView
        saveState={state}
        activeChar={state.characters[state.activeCharacterId]}
        sendIntent={() => {}}
        onJumpToCombat={() => {}}
      />
    );

    expect(html).toContain('Endgame &amp; Meta Progression');
    expect(html).toContain('Account Lv 6');
    expect(html).toContain('3-Tier Rebirth &amp; Legacy');
    expect(html).toContain('World Tiers');
    expect(html).toContain('Best Floor:');
    expect(html).toContain('Duel Arena');
    expect(html).toContain('Eternal Tutelage');
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    errSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('renders CombatView cleanly with Party Recruitment, active Party Members strip, and Infinite Dungeon HUD', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({
      seed: 4502,
      characterName: 'Captain',
      skipFirstRunModal: true,
    });
    const leaderId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'CREATE_CHARACTER', name: 'RangerAlly', raceId: 'sylvani', classId: 'ranger' },
      contentRegistry
    ).state;
    const allyId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'SWITCH_CHARACTER', characterId: leaderId },
      contentRegistry
    ).state;

    // Dedicated PartyView renders persistent party management with recruitable alts
    const partyViewHtml = renderToStaticMarkup(
      <PartyView
        saveState={state}
        activeChar={state.characters[leaderId]}
        sendIntent={() => {}}
      />
    );
    expect(partyViewHtml).toContain('Party &amp; Leader-Follow Assist');
    expect(partyViewHtml).toContain('RangerAlly');

    // CombatView renders compact Party status chip (not full party builder)
    const combatChipHtml = renderToStaticMarkup(
      <CombatView
        saveState={state}
        activeChar={state.characters[leaderId]}
        sendIntent={() => {}}
        isolatedMode="hunting"
      />
    );
    expect(combatChipHtml).toContain('data-testid="combat-party-status-chip"');

    // Active Party Combat renders Party Members strip in Hunting Grounds
    const partyState = dispatchIntent(
      state,
      {
        type: 'START_PARTY_COMBAT',
        enemyId: 'enemy_forest_boar',
        regionId: 'oakhaven_reach',
        memberIds: [allyId],
      },
      contentRegistry
    ).state;
    const partyHtml = renderToStaticMarkup(
      <CombatView
        saveState={partyState}
        activeChar={partyState.characters[leaderId]}
        sendIntent={() => {}}
        isolatedMode="hunting"
      />
    );
    expect(partyHtml).toContain('Active Party');
    expect(partyHtml).toContain('RangerAlly');

    // Active Infinite Dungeon renders Floor HUD badge on the dedicated Infinite Dungeon view
    const infState = dispatchIntent(
      state,
      { type: 'START_INFINITE_DUNGEON', startFloor: 1 },
      contentRegistry
    ).state;
    const infHtml = renderToStaticMarkup(
      <CombatView
        saveState={infState}
        activeChar={infState.characters[leaderId]}
        sendIntent={() => {}}
        isolatedMode="infinite"
      />
    );
    expect(infHtml).toContain('Infinite Dungeon Floor 1');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    errSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
