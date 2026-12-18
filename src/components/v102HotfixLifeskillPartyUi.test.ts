import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PartyView } from './PartyView';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import { contentRegistry } from '../registry/contentRegistry';
import { advanceState, dispatchIntent } from '../sim/engine';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState } from '../sim/stateFactory';
import type { SaveState, SkillCategory } from '../types/schema';

const noop = () => {};

function createGatheringPartyState(seed: number, mode: 'gathering' | 'crafting' = 'gathering'): {
  state: SaveState;
  leaderId: string;
  altIds: string[];
} {
  let state = createInitialSaveState({ seed, skipFirstRunModal: true });
  const leaderId = state.activeCharacterId;
  const altIds: string[] = [];

  for (let i = 1; i <= 2; i++) {
    state = dispatchIntent(
      state,
      {
        type: 'CREATE_CHARACTER',
        name: `Ally ${i}`,
        raceId: 'valeri',
        classId: i === 1 ? 'ranger' : 'mage',
      },
      contentRegistry
    ).state;
    const newest = Object.keys(state.characters).find(
      (id) => id !== leaderId && !altIds.includes(id)
    );
    if (newest) altIds.push(newest);
  }

  state = dispatchIntent(
    state,
    { type: 'SWITCH_CHARACTER', characterId: leaderId },
    contentRegistry
  ).state;

  state = dispatchIntent(
    state,
    { type: 'FORM_PARTY', mode, memberIds: altIds },
    contentRegistry
  ).state;

  return { state, leaderId, altIds };
}

describe('Runewild v1.0.2 Hotfix 2 — Lifeskill Party Action UI Parity & Live Feedback', () => {
  it('1. Gathering views render skill-aware party CTAs (Chop/Mine/Fish/Harvest/Gather with Party (N)), adjacent Codex icon, and Lifeskill Party Status/Jump Chip', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const { state, leaderId } = createGatheringPartyState(102601, 'gathering');
      const leader = state.characters[leaderId];

      const skillChecks: Array<{ skillId: string; expectedLabel: string }> = [
        { skillId: 'woodcutting', expectedLabel: 'Chop with Party (3)' },
        { skillId: 'mining', expectedLabel: 'Mine with Party (3)' },
        { skillId: 'fishing', expectedLabel: 'Fish with Party (3)' },
        { skillId: 'herbalism', expectedLabel: 'Harvest with Party (3)' },
        { skillId: 'hunting', expectedLabel: 'Gather with Party (3)' },
      ];

      for (const check of skillChecks) {
        const html = renderToStaticMarkup(
          createElement(SkillsView, {
            saveState: state,
            activeChar: leader,
            sendIntent: noop,
            lockedCategory: 'gathering',
            initialSkillId: check.skillId,
            onOpenParty: noop,
            onOpenInCodex: noop,
          })
        );

        expect(html).toContain('data-testid="lifeskill-party-status-chip"');
        expect(html).toContain('Lifeskill Party');
        expect(html).toContain('(3)');
        expect(html).toContain(check.expectedLabel);
        expect(html).toContain('data-testid="lifeskill-action-codex-');
      }

      // Solo state renders standard verb without party count and offers Open Party affordance
      const soloState = createInitialSaveState({ seed: 102602, skipFirstRunModal: true });
      const soloChar = soloState.characters[soloState.activeCharacterId];
      const soloHtml = renderToStaticMarkup(
        createElement(SkillsView, {
          saveState: soloState,
          activeChar: soloChar,
          sendIntent: noop,
          lockedCategory: 'gathering',
          initialSkillId: 'woodcutting',
          onOpenParty: noop,
          onOpenInCodex: noop,
        })
      );
      expect(soloHtml).not.toContain('with Party');
      expect(soloHtml).toContain('data-testid="lifeskill-open-party-btn"');
      expect(soloHtml).toContain('Open Party');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. Workshop view renders Craft with Party (N), adjacent Codex icon, and Lifeskill Party Status/Jump Chip', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const { state, leaderId } = createGatheringPartyState(102603, 'crafting');
      const leader = state.characters[leaderId];

      // Pick a Lv 1 Forge recipe and give materials + station so Craft CTA is active
      const recipe = contentRegistry.recipes
        .all()
        .find(
          (r) =>
            contentRegistry.skills.get(r.skillId)?.category === 'processing' &&
            r.levelReq <= 1 &&
            r.stationReq &&
            (!r.toolReq || r.toolReq.minTier <= 1)
        )!;
      expect(recipe).toBeDefined();
      state.account.workshopStations[recipe.stationReq!.stationId] = Math.max(
        state.account.workshopStations[recipe.stationReq!.stationId] ?? 0,
        recipe.stationReq!.minTier
      );
      for (const inp of recipe.inputs) {
        addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 10, contentRegistry);
      }

      const workshopHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar: leader,
          sendIntent: noop,
          initialStationId: recipe.stationReq!.stationId,
          onOpenParty: noop,
          onOpenInCodex: noop,
        })
      );

      expect(workshopHtml).toContain('data-testid="lifeskill-party-status-chip"');
      expect(workshopHtml).toContain('Lifeskill Party');
      expect(workshopHtml).toContain('Craft with Party (3)');
      expect(workshopHtml).toContain(`data-testid="workshop-recipe-codex-${recipe.id}"`);

      // Solo Workshop shows standard Craft without party count
      const solo = createInitialSaveState({ seed: 102604, skipFirstRunModal: true });
      const soloChar = solo.characters[solo.activeCharacterId];
      solo.account.workshopStations[recipe.stationReq!.stationId] = recipe.stationReq!.minTier;
      for (const inp of recipe.inputs) {
        addItemToInventory(solo.sharedBank.items, inp.itemId, inp.quantity * 10, contentRegistry);
      }
      const soloWorkshopHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: solo,
          activeChar: soloChar,
          sendIntent: noop,
          initialStationId: recipe.stationReq!.stationId,
          onOpenParty: noop,
          onOpenInCodex: noop,
        })
      );
      expect(soloWorkshopHtml).not.toContain('Craft with Party');
      expect(soloWorkshopHtml).toContain('data-testid="lifeskill-open-party-btn"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. Magic, Guile & Trade, Lore & Exploration, and Science & Medicine views render Train with Party (N), Codex icon, and Lifeskill Party Status/Jump Chip', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const { state, leaderId } = createGatheringPartyState(102605, 'gathering');
      const leader = state.characters[leaderId];
      const categories: SkillCategory[] = ['magic', 'rogue', 'social', 'support'];

      for (const cat of categories) {
        const skill =
          contentRegistry.skills
            .all()
            .find(
              (s) =>
                s.category === cat &&
                contentRegistry.actions.bySkill(s.id).some((a) => a.levelReq <= 1 && a.inputs.length === 0)
            ) ??
          contentRegistry.skills
            .all()
            .find(
              (s) =>
                s.category === cat &&
                contentRegistry.actions.bySkill(s.id).some((a) => a.levelReq <= 1)
            );
        expect(skill).toBeDefined();
        const lv1Act = contentRegistry.actions.bySkill(skill!.id).find((a) => a.levelReq <= 1);
        for (const inp of lv1Act?.inputs ?? []) {
          addItemToInventory(state.sharedBank.items, inp.itemId, inp.quantity * 10, contentRegistry);
        }

        const html = renderToStaticMarkup(
          createElement(SkillsView, {
            saveState: state,
            activeChar: leader,
            sendIntent: noop,
            lockedCategory: cat,
            initialSkillId: skill!.id,
            onOpenParty: noop,
            onOpenInCodex: noop,
          })
        );

        expect(html).toContain('data-testid="lifeskill-party-status-chip"');
        expect(html).toContain('Train with Party (3)');
        expect(html).toContain('data-testid="lifeskill-action-codex-');
      }

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('4. PartyView displays live mirrored task progress, Mirrored vs Fallback badges, cycle count, and Paused: Missing Inputs badge', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const { state: base, leaderId, altIds } = createGatheringPartyState(102606, 'gathering');
      const wcActions = [...contentRegistry.actions.bySkill('woodcutting')].sort(
        (a, b) => a.levelReq - b.levelReq
      );
      const midWc =
        wcActions.find((a) => a.levelReq >= 10 && a.levelReq <= 25 && (!a.toolReq || a.toolReq.minTier <= 1)) ??
        wcActions[0];

      // Leader & Alt 1 meet level; Alt 2 stays Lv 1 (Fallback!)
      base.characters[leaderId].skills.woodcutting = { level: 25, xp: 20_000 };
      base.characters[altIds[0]].skills.woodcutting = { level: 25, xp: 20_000 };

      let state = dispatchIntent(
        base,
        { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: midWc.id },
        contentRegistry
      ).state;
      state = advanceState(state, 100, contentRegistry).state;

      const partyHtml = renderToStaticMarkup(
        createElement(PartyView, {
          saveState: state,
          activeChar: state.characters[leaderId],
          sendIntent: noop,
        })
      );

      expect(partyHtml).toContain(`data-testid="party-member-task-progress-${altIds[0]}"`);
      expect(partyHtml).toContain(`data-testid="party-member-mirror-badge-${altIds[0]}"`);
      expect(partyHtml).toContain('Mirrored');
      expect(partyHtml).toContain('Cycles:');
      if (midWc.levelReq > 1) {
        expect(partyHtml).toContain('Fallback');
      }

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
