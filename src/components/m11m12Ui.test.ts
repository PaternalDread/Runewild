import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import {
  isHapticsSupported,
  playFeedbackForSimEvents,
  soundEngine,
  triggerHaptic,
} from '../audio/soundEngine';
import { CorruptedSaveRecoveryScreen, RecoveryPanel } from './ErrorBoundary';
import { ContextualTipBanner, OnboardingTourModal } from './OnboardingTour';
import { OverflowScreenRenderer } from './OverflowViews';
import { createInitialSaveState } from '../sim/stateFactory';

describe('M11 & M12 UI: Onboarding, Settings/Accessibility, Recovery Screens, Desktop Shell & Audio/Haptics', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('renders 8-Step OnboardingTourModal and dismissible ContextualTipBanner cleanly', () => {
    const noop = () => {};
    const tourHtml = renderToString(
      React.createElement(OnboardingTourModal, {
        isOpen: true,
        onComplete: noop,
        onTryStepAction: noop,
      })
    );
    expect(tourHtml.replace(/<!-- -->/g, '')).toContain('Step 1 of 8');
    expect(tourHtml).toContain('Skip Tour');
    expect(tourHtml).toContain('Next');

    const closedTourHtml = renderToString(
      React.createElement(OnboardingTourModal, {
        isOpen: false,
        onComplete: noop,
      })
    );
    expect(closedTourHtml).toBe('');

    const tipHtml = renderToString(
      React.createElement(ContextualTipBanner, {
        tipId: 'skills',
        stringKey: 'tip.skills',
        dismissedTipIds: [],
        onDismiss: noop,
      })
    );
    expect(tipHtml).toContain('Got it');
    expect(tipHtml).toContain('Passive Slots');

    const dismissedTipHtml = renderToString(
      React.createElement(ContextualTipBanner, {
        tipId: 'skills',
        stringKey: 'tip.skills',
        dismissedTipIds: ['skills'],
        onDismiss: noop,
      })
    );
    expect(dismissedTipHtml).toBe('');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders upgraded SettingsView with Audio, Haptics, Accessibility Suite, Onboarding Replay, and collapsed Developer Tools', () => {
    const noop = () => {};
    const state = createInitialSaveState({ seed: 1112, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];

    const settingsHtml = renderToString(
      React.createElement(OverflowScreenRenderer, {
        route: 'settings',
        saveState: state,
        activeChar,
        sendIntent: noop,
        isDark: true,
        onToggleTheme: noop,
        isRunning: true,
        onToggleRunning: noop,
        saveMeta: { activeSlot: 'a', seq: 4, savedAtEpochMs: 1_700_000_000_000 },
        onManualSave: noop,
        onExportSave: () => 'RW1:demo',
        onImportSave: noop,
        onReplayOnboarding: noop,
        onStepTicks: noop,
        onSimulateOffline: noop,
        onResetSeed: noop,
        onNewSave: noop,
        eventLog: [],
        onJumpToOutfitter: noop,
        onJumpToCombat: noop,
      })
    );

    // M11 Audio & Haptics controls
    expect(settingsHtml).toContain('Master Volume');
    expect(settingsHtml).toContain('Test Chime');
    expect(settingsHtml).toContain('Haptics');

    // M11 Accessibility Suite controls
    expect(settingsHtml).toContain('Accessibility');
    expect(settingsHtml).toContain('Protanopia');
    expect(settingsHtml).toContain('Deuteranopia');
    expect(settingsHtml).toContain('Tritanopia');
    expect(settingsHtml).toContain('Monochrome');
    expect(settingsHtml).toContain('Reduced Motion');
    expect(settingsHtml).toContain('High Contrast');
    expect(settingsHtml).toContain('Larger Tap Targets');

    // M11 Onboarding Replay & Notifications
    expect(settingsHtml).toContain('Replay');
    expect(settingsHtml).toContain('Notifications');

    // Developer Tools MUST stay collapsed by default
    expect(settingsHtml).toContain('Developer Tools');
    expect(settingsHtml).not.toContain('PRNG:');
    expect(settingsHtml).not.toContain('+48h Offline');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders ErrorBoundary RecoveryPanel and CorruptedSaveRecoveryScreen with all recovery options', () => {
    const noop = () => {};
    const corruptHtml = renderToString(
      React.createElement(CorruptedSaveRecoveryScreen, {
        errorMessage: 'Slot A and Slot B checksum mismatch.',
        onRetry: noop,
        onRecoveredState: noop,
        onStartFresh: noop,
      })
    );
    expect(corruptHtml).toContain('Slot A and Slot B checksum mismatch.');
    expect(corruptHtml).toContain('Retry');
    expect(corruptHtml).toContain('Load Backup Slot');
    expect(corruptHtml).toContain('Export Raw Save Data');
    expect(corruptHtml).toContain('Reset to New Save');

    const crashHtml = renderToString(
      React.createElement(RecoveryPanel, {
        title: 'Runewild Recovery',
        subtitle: 'An unexpected error occurred.',
        errorMessage: 'Simulated fatal render error',
        onRetry: noop,
        onResetComplete: noop,
      })
    );
    expect(crashHtml).toContain('Simulated fatal render error');
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders responsive desktop sidebar + SVG colorblind filters in App and safely no-ops Web Audio/Haptics in headless node', () => {
    const html = renderToString(React.createElement(App));
    expect(html).toContain('cb-filter-protanopia');
    expect(html).toContain('cb-filter-deuteranopia');
    expect(html).toContain('cb-filter-tritanopia');
    expect(html).toContain('Fullscreen');

    // Headless audio & haptics must never throw
    const state = createInitialSaveState({ seed: 42, skipFirstRunModal: true });
    expect(() => soundEngine.playSfx('level_up', state.settings)).not.toThrow();
    expect(() => soundEngine.syncAmbient('town', state.settings)).not.toThrow();
    expect(() => soundEngine.stopAmbient()).not.toThrow();
    expect(() =>
      playFeedbackForSimEvents(
        [
          {
            type: 'SKILL_LEVELED_UP',
            characterId: state.activeCharacterId,
            skillId: 'woodcutting',
            oldLevel: 1,
            newLevel: 2,
          },
        ],
        state.settings
      )
    ).not.toThrow();
    expect(isHapticsSupported()).toBe(false);
    expect(triggerHaptic('level_up', true)).toBe(false);

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
