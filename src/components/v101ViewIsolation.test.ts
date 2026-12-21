import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App, { type SidebarRouteId } from '../App';
import { contentRegistry } from '../registry/contentRegistry';
import { createInitialSaveState } from '../sim/stateFactory';
import { CombatView } from './CombatView';
import { SkillsView } from './SkillsView';
import { WorkshopView } from './WorkshopView';
import type { SkillCategory } from '../types/schema';

const noop = () => {};

function getSkillDisplayNames(category: SkillCategory): string[] {
  return contentRegistry.skills
    .all()
    .filter((s) => s.category === category)
    .map((s) => contentRegistry.strings.t(s.nameKey));
}

describe('Runewild v1.0.1 — Strict 1:1 View Isolation & Enemy Display Name Cleanup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. isolates every Lifeskills sidebar route (Gathering, Workshop, Magic, Guile & Trade, Lore & Exploration, Science & Medicine) with ZERO cross-category pills or sibling skills', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({ seed: 10101, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    // Sidebar includes Magic directly inside Lifeskills group
    const appHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'magic' }));
    expect(appHtml).toContain('data-testid="sidebar-route-gathering"');
    expect(appHtml).toContain('data-testid="sidebar-route-workshop"');
    expect(appHtml).toContain('data-testid="sidebar-route-magic"');
    expect(appHtml).toContain('data-testid="sidebar-route-guile_trade"');
    expect(appHtml).toContain('data-testid="sidebar-route-lore_exploration"');
    expect(appHtml).toContain('data-testid="sidebar-route-science_medicine"');
    expect(appHtml).toContain('data-testid="skills-view-magic"');
    expect(appHtml).not.toContain('data-testid="skills-category-filter-pills"');

    const isolatedSkillCategories: {
      category: SkillCategory;
      expectedCount: number;
      expectedHeading: string;
      sampleOwnSkill: string;
      forbiddenSiblingSkills: string[];
    }[] = [
      {
        category: 'gathering',
        expectedCount: 16,
        expectedHeading: 'Gathering (16)',
        sampleOwnSkill: 'Woodcutting',
        forbiddenSiblingSkills: ['Smithing', 'Arcana', 'Pickpocketing', 'Cartography', 'Anatomy'],
      },
      {
        category: 'magic',
        expectedCount: 18,
        expectedHeading: 'Magic (18)',
        sampleOwnSkill: 'Arcana',
        forbiddenSiblingSkills: ['Woodcutting', 'Smithing', 'Pickpocketing', 'Cartography', 'Anatomy'],
      },
      {
        category: 'rogue',
        expectedCount: 19,
        expectedHeading: 'Guile &amp; Trade (19)',
        sampleOwnSkill: 'Pickpocketing',
        forbiddenSiblingSkills: ['Woodcutting', 'Smithing', 'Arcana', 'Cartography', 'Anatomy'],
      },
      {
        category: 'social',
        expectedCount: 25,
        expectedHeading: 'Lore &amp; Exploration (25)',
        sampleOwnSkill: 'Cartography',
        forbiddenSiblingSkills: ['Woodcutting', 'Smithing', 'Arcana', 'Pickpocketing', 'Anatomy'],
      },
      {
        category: 'support',
        expectedCount: 10,
        expectedHeading: 'Science &amp; Medicine (10)',
        sampleOwnSkill: 'Anatomy',
        forbiddenSiblingSkills: ['Woodcutting', 'Smithing', 'Arcana', 'Pickpocketing', 'Cartography'],
      },
    ];

    for (const cfg of isolatedSkillCategories) {
      const ownNames = getSkillDisplayNames(cfg.category);
      expect(ownNames).toHaveLength(cfg.expectedCount);

      const html = renderToStaticMarkup(
        createElement(SkillsView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          lockedCategory: cfg.category,
        })
      );

      expect(html).toContain(`data-testid="skills-view-${cfg.category}"`);
      expect(html).toContain(cfg.expectedHeading);
      expect(html).toContain(cfg.sampleOwnSkill);
      // Cross-category filter pills bar MUST NOT appear
      expect(html).not.toContain('data-testid="skills-category-filter-pills"');
      expect(html).not.toContain('All (150)');
      // None of the forbidden sibling category skills may appear
      for (const forbidden of cfg.forbiddenSiblingSkills) {
        expect(html).not.toContain(`>${forbidden}<`);
      }
    }

    // Workshop owns ONLY the 38 Processing skills + Workshop Stations + Recipes + Passive Slots
    const workshopHtml = renderToStaticMarkup(
      createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
      })
    );
    expect(workshopHtml).toContain('data-testid="workshop-view"');
    expect(workshopHtml).toContain('38 Processing skills');
    expect(workshopHtml).toContain('Processing Skills (38)');
    expect(workshopHtml).toContain('Workshop Stations (22)');
    expect(workshopHtml).toContain('Passives (');

    const workshopSkillsTabHtml = renderToStaticMarkup(
      createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSubTab: 'skills',
      })
    );
    expect(workshopSkillsTabHtml).toContain('data-testid="skills-view-processing"');
    expect(workshopSkillsTabHtml).toContain('Processing (38)');
    expect(workshopSkillsTabHtml).toContain('Smithing');
    expect(workshopSkillsTabHtml).not.toContain('data-testid="skills-category-filter-pills"');
    expect(workshopSkillsTabHtml).not.toContain('>Woodcutting<');
    expect(workshopSkillsTabHtml).not.toContain('>Arcana<');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('2. strictly isolates every Combat sidebar route (Combat Training, Hunting Grounds, Dungeons, Infinite Dungeon, Raids) and keeps Party & Loadout in a dedicated drawer', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const state = createInitialSaveState({ seed: 10102, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    // 1) Combat Training: ONLY 24 Combat skills + Ability Loadout; NO Hunting Grounds / Dungeons / Infinite / Raids / inline PartyBuilder
    const trainingHtml = renderToStaticMarkup(
      createElement(CombatView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        isolatedMode: 'training',
      })
    );
    expect(trainingHtml).toContain('data-testid="combat-view-training"');
    expect(trainingHtml).toContain('data-testid="skills-view-combat"');
    expect(trainingHtml).toContain('Combat (24)');
    expect(trainingHtml).toContain('Ability Loadout');
    expect(trainingHtml).toContain('data-testid="combat-party-status-chip"');
    expect(trainingHtml).not.toContain('data-testid="hunting-grounds-panel"');
    expect(trainingHtml).not.toContain('data-testid="dungeons-browser-panel"');
    expect(trainingHtml).not.toContain('data-testid="raids-browser-panel"');
    expect(trainingHtml).not.toContain('data-testid="combat-infinite-dungeon-panel"');
    expect(trainingHtml).not.toContain('data-testid="party-builder-panel"');
    expect(trainingHtml).not.toContain('data-testid="party-loadout-drawer"');
    expect(trainingHtml).not.toContain('data-testid="skills-category-filter-pills"');

    // 2) Hunting Grounds: ONLY Region Selector + Enemy Hunting Grid + Summary Combat Log (NO Branching Dungeons, NO Infinite launcher, NO shared tab bar, NO inline PartyBuilder)
    const huntingHtml = renderToStaticMarkup(
      createElement(CombatView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        isolatedMode: 'hunting',
      })
    );
    expect(huntingHtml).toContain('data-testid="combat-view-hunting"');
    expect(huntingHtml).toContain('data-testid="hunting-grounds-panel"');
    expect(huntingHtml).toContain('Summary Combat Log');
    expect(huntingHtml).toContain('data-testid="combat-party-status-chip"');
    expect(huntingHtml).not.toContain('Branching Dungeons');
    expect(huntingHtml).not.toContain('Endless Challenge Mode');
    expect(huntingHtml).not.toContain('Dungeons (50)');
    expect(huntingHtml).not.toContain('Raids (4–8 Party)');
    expect(huntingHtml).not.toContain('data-testid="dungeons-browser-panel"');
    expect(huntingHtml).not.toContain('data-testid="raids-browser-panel"');
    expect(huntingHtml).not.toContain('data-testid="combat-infinite-dungeon-panel"');
    expect(huntingHtml).not.toContain('data-testid="party-builder-panel"');
    expect(huntingHtml).not.toContain('data-testid="skills-view-combat"');

    // 3) Dungeons: ONLY Dungeons browser (50 dungeons); NO Hunting Grounds / Infinite / Raids / Combat Training / inline PartyBuilder
    const dungeonsHtml = renderToStaticMarkup(
      createElement(CombatView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        isolatedMode: 'dungeons',
      })
    );
    expect(dungeonsHtml).toContain('data-testid="combat-view-dungeons"');
    expect(dungeonsHtml).toContain('data-testid="dungeons-browser-panel"');
    expect(dungeonsHtml).not.toContain('data-testid="hunting-grounds-panel"');
    expect(dungeonsHtml).not.toContain('data-testid="combat-infinite-dungeon-panel"');
    expect(dungeonsHtml).not.toContain('data-testid="raids-browser-panel"');
    expect(dungeonsHtml).not.toContain('data-testid="party-builder-panel"');
    expect(dungeonsHtml).not.toContain('data-testid="skills-view-combat"');

    // 4) Infinite Dungeon: ONLY Infinite Dungeon panel; NO Hunting Grounds / Dungeons / Raids / inline PartyBuilder
    const infiniteHtml = renderToStaticMarkup(
      createElement(CombatView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        isolatedMode: 'infinite',
      })
    );
    expect(infiniteHtml).toContain('data-testid="combat-view-infinite"');
    expect(infiniteHtml).toContain('data-testid="combat-infinite-dungeon-panel"');
    expect(infiniteHtml).not.toContain('data-testid="hunting-grounds-panel"');
    expect(infiniteHtml).not.toContain('data-testid="dungeons-browser-panel"');
    expect(infiniteHtml).not.toContain('data-testid="raids-browser-panel"');
    expect(infiniteHtml).not.toContain('data-testid="party-builder-panel"');

    // 5) Raids: ONLY Raids browser (4-8 party); NO Hunting Grounds / Dungeons / Infinite / inline PartyBuilder
    const raidsHtml = renderToStaticMarkup(
      createElement(CombatView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        isolatedMode: 'raids',
      })
    );
    expect(raidsHtml).toContain('data-testid="combat-view-raids"');
    expect(raidsHtml).toContain('data-testid="raids-browser-panel"');
    expect(raidsHtml).not.toContain('data-testid="hunting-grounds-panel"');
    expect(raidsHtml).not.toContain('data-testid="dungeons-browser-panel"');
    expect(raidsHtml).not.toContain('data-testid="combat-infinite-dungeon-panel"');
    expect(raidsHtml).not.toContain('data-testid="party-builder-panel"');

    // 6) Dedicated top-level Party route renders PartyView; Combat routes have NO party-loadout-drawer
    const partyRouteHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'party' }));
    expect(partyRouteHtml).toContain('data-testid="party-view"');
    expect(raidsHtml).toContain('data-testid="combat-party-status-chip"');
    expect(raidsHtml).not.toContain('data-testid="party-loadout-drawer"');

    // Verify App routes map 1:1 for all Combat routes + Party
    const combatRoutes: [SidebarRouteId, string][] = [
      ['combat_training', 'data-testid="combat-view-training"'],
      ['hunting_grounds', 'data-testid="combat-view-hunting"'],
      ['dungeons', 'data-testid="combat-view-dungeons"'],
      ['infinite_dungeon', 'data-testid="combat-view-infinite"'],
      ['raids', 'data-testid="combat-view-raids"'],
      ['party', 'data-testid="party-view"'],
    ];
    for (const [route, expectedTestId] of combatRoutes) {
      const routeHtml = renderToStaticMarkup(createElement(App, { initialRoute: route }));
      expect(routeHtml).toContain(expectedTestId);
    }

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('3. guarantees all culled registered enemies (180–200) have clean, unique-word, non-truncating display names (<= 24 chars, zero duplicate words, zero tier tokens)', () => {
    const enemies = contentRegistry.enemies.all();
    expect(enemies.length).toBeGreaterThanOrEqual(180);
    expect(enemies.length).toBeLessThanOrEqual(200);

    const tierTokenRe = /\bT(?:[1-9]|1[0-2])\b|\bTier\s+\d+\b/i;

    for (const enemy of enemies) {
      const displayName = contentRegistry.strings.t(enemy.nameKey).trim();
      expect(displayName.length, `Empty enemy name on ${enemy.id}`).toBeGreaterThan(2);
      expect(
        displayName.length,
        `Oversized enemy name that truncates on cards: "${displayName}" (${displayName.length} chars, id=${enemy.id})`
      ).toBeLessThanOrEqual(24);
      expect(
        tierTokenRe.test(displayName),
        `Tier token leaked in enemy name: "${displayName}" (${enemy.id})`
      ).toBe(false);

      // Zero duplicate words (catches "Briar Briar Poacher", "Sovereign ... Sovereign", etc.)
      const words = displayName
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const uniqueWords = new Set(words);
      expect(
        uniqueWords.size,
        `Duplicate word collision in enemy display name: "${displayName}" (${enemy.id})`
      ).toBe(words.length);
    }
  });
});
