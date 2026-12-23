import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { NAV_SIDEBAR_GROUPS, OverflowSheetModal } from './OverflowViews';
import { APP_VERSION } from './UpdatesPanel';
import { CURRENT_CONTENT_VERSION } from '../sim/stateFactory';
import { resolveBackAction, type BackHandlerSnapshot } from '../utils/mobileBackHandler';

const noop = () => {};

function baseBackSnapshot(overrides: Partial<BackHandlerSnapshot> = {}): BackHandlerSnapshot {
  return {
    overflowSheetOpen: false,
    mobileDockOpen: false,
    hasActiveDialogue: false,
    showCreateModal: false,
    showCharSwitcher: false,
    hasDeleteTargetChar: false,
    hasOfflineSummary: false,
    onboardingReplayOpen: false,
    showOverflowModal: false,
    historyDepth: 0,
    ...overrides,
  };
}

describe('Runewild v1.1.0 — Mobile Navigation Parity, Quick-Switch Rail & Back Handling', () => {
  it('1. renders compact non-overlapping mobile header with 44px+ targets and safe-area classes', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = renderToStaticMarkup(createElement(App, { initialRoute: 'gathering' }));
      expect(html).toContain('pt-safe');
      expect(html).toContain('pb-safe');
      expect(html).toContain('px-safe');
      expect(html).toContain('data-testid="mobile-header-gold-badge"');
      expect(html).toContain('data-testid="mobile-menu-drawer-btn"');
      expect(html).toContain('min-h-[44px] min-w-[44px]');
      expect(html).toContain('overflow-x-clip');
      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. mobile drawer exposes full 4-group parity with desktop sidebar (23 routes + Settings) and synced active highlighting', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const expectedGroups = [
        { id: 'character', count: 7 },
        { id: 'lifeskills', count: 6 },
        { id: 'combat', count: 6 },
        { id: 'world_progression', count: 4 },
      ];
      expect(NAV_SIDEBAR_GROUPS).toHaveLength(4);
      for (const g of expectedGroups) {
        const found = NAV_SIDEBAR_GROUPS.find((x) => x.id === g.id);
        expect(found?.items).toHaveLength(g.count);
      }

      const html = renderToStaticMarkup(
        createElement(OverflowSheetModal, {
          open: true,
          activeRoute: null,
          activeSidebarRoute: 'dungeons',
          onSelect: noop,
          onSelectSidebarRoute: noop,
          onClose: noop,
          onOpenCharSwitcher: noop,
          onToggleTheme: noop,
          isDark: true,
          unreadCodexCount: 3,
          characterSummary: {
            name: 'Aldric',
            subtitle: 'Valeri Warrior · Oakhaven Reach',
            totalChars: 2,
            hpText: 'HP 120/120',
            wtText: 'WT1',
            goldText: '50g',
          },
        })
      );

      expect(html).toContain('data-testid="mobile-nav-drawer"');
      for (const g of expectedGroups) {
        expect(html).toContain(`data-testid="mobile-drawer-group-${g.id}"`);
      }
      for (const group of NAV_SIDEBAR_GROUPS) {
        for (const item of group.items) {
          expect(html).toContain(`data-testid="mobile-overflow-route-${item.id}"`);
        }
      }
      expect(html).toContain('data-testid="mobile-overflow-route-settings"');
      expect(html).toContain('data-testid="mobile-drawer-char-switcher-btn"');
      expect(html).toContain('data-testid="mobile-drawer-theme-btn"');
      expect(html).toMatch(
        /data-testid="mobile-overflow-route-dungeons"[^>]*aria-current="page"/
      );

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. renders sticky horizontally scrollable quick-switch rails on Skills and Combat routes only', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const skillsHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'magic' }));
      expect(skillsHtml).toContain('data-testid="mobile-quick-switch-rail-skills"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-gathering"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-workshop"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-magic"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-guile_trade"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-lore_exploration"');
      expect(skillsHtml).toContain('data-testid="mobile-rail-science_medicine"');
      expect(skillsHtml).toMatch(/data-testid="mobile-rail-magic"[^>]*aria-current="page"/);
      expect(skillsHtml).not.toContain('data-testid="mobile-quick-switch-rail-combat"');

      const combatHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'raids' }));
      expect(combatHtml).toContain('data-testid="mobile-quick-switch-rail-combat"');
      expect(combatHtml).toContain('data-testid="mobile-rail-combat_training"');
      expect(combatHtml).toContain('data-testid="mobile-rail-hunting_grounds"');
      expect(combatHtml).toContain('data-testid="mobile-rail-dungeons"');
      expect(combatHtml).toContain('data-testid="mobile-rail-infinite_dungeon"');
      expect(combatHtml).toContain('data-testid="mobile-rail-raids"');
      expect(combatHtml).toContain('data-testid="mobile-rail-map"');
      expect(combatHtml).toMatch(/data-testid="mobile-rail-raids"[^>]*aria-current="page"/);
      expect(combatHtml).not.toContain('data-testid="mobile-quick-switch-rail-skills"');

      const charHtml = renderToStaticMarkup(createElement(App, { initialRoute: 'character' }));
      expect(charHtml).not.toContain('data-testid="mobile-quick-switch-rail-skills"');
      expect(charHtml).not.toContain('data-testid="mobile-quick-switch-rail-combat"');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('4. back-button resolver closes drawers and modals before popping route history and keeps v1.1.0 parity', () => {
    expect(resolveBackAction(baseBackSnapshot({ overflowSheetOpen: true, historyDepth: 3 }))).toBe(
      'close_drawer'
    );
    expect(resolveBackAction(baseBackSnapshot({ mobileDockOpen: true, historyDepth: 2 }))).toBe(
      'close_mobile_dock'
    );
    expect(resolveBackAction(baseBackSnapshot({ hasActiveDialogue: true, historyDepth: 2 }))).toBe(
      'close_dialogue'
    );
    expect(resolveBackAction(baseBackSnapshot({ showCreateModal: true, historyDepth: 2 }))).toBe(
      'close_create_modal'
    );
    expect(resolveBackAction(baseBackSnapshot({ showCharSwitcher: true, historyDepth: 2 }))).toBe(
      'close_char_switcher'
    );
    expect(resolveBackAction(baseBackSnapshot({ hasDeleteTargetChar: true, historyDepth: 1 }))).toBe(
      'close_delete_modal'
    );
    expect(resolveBackAction(baseBackSnapshot({ hasOfflineSummary: true, historyDepth: 1 }))).toBe(
      'close_offline_summary'
    );
    expect(resolveBackAction(baseBackSnapshot({ onboardingReplayOpen: true, historyDepth: 1 }))).toBe(
      'close_onboarding'
    );
    expect(resolveBackAction(baseBackSnapshot({ showOverflowModal: true, historyDepth: 1 }))).toBe(
      'close_overflow_modal'
    );
    expect(resolveBackAction(baseBackSnapshot({ historyDepth: 2 }))).toBe('pop_route');
    expect(resolveBackAction(baseBackSnapshot({ historyDepth: 0 }))).toBe('exit_or_noop');

    // Strict 1.1.0 parity check
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/id-manifest.lock.json'), 'utf8')
    );
    expect(pkg.version).toBe('1.4.0');
    expect(APP_VERSION).toBe('1.4.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.0');
    expect(manifest.contentVersion).toBe('1.4.0');
  });
});
