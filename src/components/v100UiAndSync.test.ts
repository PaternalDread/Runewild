import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASSET_MANIFEST } from '../assets/manifest';
import { V100_ACHIEVEMENTS } from '../content/achievements/v100Achievements';
import { CODEX_CATEGORIES, buildUnifiedCodexEntries } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { dispatchIntent } from '../sim/engine';
import { createInitialSaveState } from '../sim/stateFactory';
import App from '../App';
import { CharacterView } from './CharacterView';
import { CombatView } from './CombatView';
import { EndgameView } from './EndgameView';
import { InventoryBankHubView } from './InventoryAndBankViews';
import { AchievementsView } from './OverflowViews';
import { SkillsView } from './SkillsView';
import { formatReleaseNotesToPlainText } from './UpdatesPanel';
import { WorkshopView } from './WorkshopView';

const noop = () => {};

describe('Runewild v1.0.0 — UI Architecture, Codex/Achievements Sync, Icon Uniqueness & Release Notes Sanitizer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. renders App 4-group sidebar, Settings cog beside Theme toggle (NOT in sidebar nav), Live Activity Card, and Notification Dock with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('Character');
    expect(html).toContain('Lifeskills');
    expect(html).toContain('Combat');
    expect(html).toContain('World &amp; Progression');
    expect(html).toContain('data-testid="header-settings-cog-btn"');
    expect(html).toContain('data-testid="sidebar-active-task-tracker"');
    expect(html).toContain('data-testid="live-activity-passives-btn"');
    expect(html).toContain('data-testid="sidebar-notification-dock"');
    expect(html).toContain('Activity Feed');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('2. renders SkillsView renames, WorkshopView Passives, CombatView Dungeons/Raids/Party/Infinite, InventoryBankHubView Shops/Loadouts/Heirloom, CharacterView Profile, and Rebirth Preview Modal with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let state = createInitialSaveState({ seed: 10201, skipFirstRunModal: true });
    state = dispatchIntent(
      state,
      { type: 'UPDATE_ACCOUNT_PROFILE', patch: { username: 'KaeldrinHero', title: 'Wayfarer' } },
      contentRegistry
    ).state;
    const activeChar = state.characters[state.activeCharacterId];

    // SkillsView display renames
    const skillsHtml = renderToStaticMarkup(
      createElement(SkillsView, { saveState: state, activeChar, sendIntent: noop })
    );
    expect(skillsHtml).toContain('Guile &amp; Trade');
    expect(skillsHtml).toContain('Lore &amp; Exploration');
    expect(skillsHtml).toContain('Science &amp; Medicine');

    // WorkshopView Passives sub-tab
    const workshopPassivesHtml = renderToStaticMarkup(
      createElement(WorkshopView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialSubTab: 'passives',
      })
    );
    expect(workshopPassivesHtml).toContain('Passive Slots');

    // CombatView isolated modes: Dungeons (50), Raids (4–8 Party), Infinite Dungeon & Party & Loadout drawer trigger
    const dungeonsHtml = renderToStaticMarkup(
      createElement(CombatView, { saveState: state, activeChar, sendIntent: noop, isolatedMode: 'dungeons' })
    );
    expect(dungeonsHtml).toContain('Dungeons');
    expect(dungeonsHtml).toContain('data-testid="combat-party-status-chip"');

    const raidsHtml = renderToStaticMarkup(
      createElement(CombatView, { saveState: state, activeChar, sendIntent: noop, isolatedMode: 'raids' })
    );
    expect(raidsHtml).toContain('Raids');

    const infiniteHtml = renderToStaticMarkup(
      createElement(CombatView, { saveState: state, activeChar, sendIntent: noop, isolatedMode: 'infinite' })
    );
    expect(infiniteHtml).toContain('Infinite Dungeon');

    // InventoryBankHubView: Bag (Loadout/Repair + Affix/Heirloom) & Multi-Shop Browser
    const bagHtml = renderToStaticMarkup(
      createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'bag',
        onSubTabChange: noop,
      })
    );
    expect(bagHtml).toContain('Repair All');
    expect(bagHtml).toContain('Heirloom Vault');

    const shopHtml = renderToStaticMarkup(
      createElement(InventoryBankHubView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        subTab: 'shop',
        onSubTabChange: noop,
      })
    );
    expect(shopHtml).toContain('Oakhaven');
    expect(shopHtml).toContain('Quartermaster');

    // CharacterView Account Profile editor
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
    expect(charHtml).toContain('KaeldrinHero');
    expect(charHtml).toContain('Account Profile');

    // EndgameView + Honest 3-Tier Rebirth Preview Modal
    const rebirthModalHtml = renderToStaticMarkup(
      createElement(EndgameView, {
        saveState: state,
        activeChar,
        sendIntent: noop,
        initialPreviewRebirthTier: 1,
      })
    );
    expect(rebirthModalHtml).toContain('BaseLP');
    expect(rebirthModalHtml).toContain('SkillBandLP');
    expect(rebirthModalHtml).toContain('Tier Multiplier');
    expect(rebirthModalHtml).toContain('TotalLP Earned');
    expect(rebirthModalHtml).toContain('Retained Permanently');
    expect(rebirthModalHtml).toContain('Wiped Account-Wide');
    expect(rebirthModalHtml).toContain('data-testid="confirm-rebirth-btn"');

    // AchievementsView synced with all 72 achievements across 7 categories
    const achHtml = renderToStaticMarkup(
      createElement(AchievementsView, { saveState: state, activeChar })
    );
    expect(achHtml).toContain(`(0/${V100_ACHIEVEMENTS.length})`);
    expect(achHtml).toContain('Dungeons &amp; Raids');
    expect(achHtml).toContain('Rebirth &amp; Legacy');

    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('3. guarantees Codex 0 duplicate keys across all categories, strict icon uniqueness across ASSET_MANIFEST, and clean HTML + Markdown release-notes stripping', () => {
    const state = createInitialSaveState({ seed: 10202, skipFirstRunModal: true });
    const entries = buildUnifiedCodexEntries(
      state,
      state.characters[state.activeCharacterId],
      contentRegistry
    );
    expect(entries.length).toBeGreaterThan(1000);
    const seenIds = new Set<string>();
    for (const entry of entries) {
      const compositeKey = `${entry.category}::${entry.id}`;
      expect(seenIds.has(compositeKey), `Duplicate codex key: ${compositeKey}`).toBe(false);
      seenIds.add(compositeKey);
    }
    expect(CODEX_CATEGORIES.length).toBeGreaterThanOrEqual(8);

    // Strict icon uniqueness audit across ALL asset keys in ASSET_MANIFEST
    const manifestEntries = Object.values(ASSET_MANIFEST);
    expect(manifestEntries.length).toBeGreaterThan(200);
    const seenGlyphs = new Set<string>();
    for (const entry of manifestEntries) {
      expect(entry.fallbackGlyph.length).toBeGreaterThan(0);
      expect(
        seenGlyphs.has(entry.fallbackGlyph),
        `Duplicate fallbackGlyph on ${entry.imageKey}`
      ).toBe(false);
      seenGlyphs.add(entry.fallbackGlyph);
    }

    // Markdown + HTML sanitization in UpdatesPanel release notes formatter
    const mdAndHtml =
      '## Runewild **v1.0.0**\n- **3-Tier Rebirth** & `Heirloom Vault`\n- [Release Notes](https://github.com/paternaldread/runewild/releases)\n<p>Clean &amp; safe.</p>';
    const cleaned = formatReleaseNotesToPlainText(mdAndHtml);
    expect(cleaned).toBeDefined();
    expect(cleaned).not.toContain('##');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('`');
    expect(cleaned).not.toContain('<p>');
    expect(cleaned).toContain('Runewild v1.0.0');
    expect(cleaned).toContain('3-Tier Rebirth');
    expect(cleaned).toContain('Clean & safe.');
  });
});
