/**
 * Pure mobile/Android hardware & browser back-button priority resolver.
 * Kept outside src/sim/** so simulation purity remains 100% untouched.
 */

export interface BackHandlerSnapshot {
  overflowSheetOpen: boolean;
  mobileDockOpen: boolean;
  hasActiveDialogue: boolean;
  showCreateModal: boolean;
  showCharSwitcher: boolean;
  hasDeleteTargetChar: boolean;
  hasOfflineSummary: boolean;
  onboardingReplayOpen: boolean;
  showOverflowModal: boolean;
  historyDepth: number;
}

export type BackHandlerAction =
  | 'close_drawer'
  | 'close_mobile_dock'
  | 'close_dialogue'
  | 'close_create_modal'
  | 'close_char_switcher'
  | 'close_delete_modal'
  | 'close_offline_summary'
  | 'close_onboarding'
  | 'close_overflow_modal'
  | 'pop_route'
  | 'exit_or_noop';

export function resolveBackAction(snapshot: BackHandlerSnapshot): BackHandlerAction {
  if (snapshot.overflowSheetOpen) return 'close_drawer';
  if (snapshot.mobileDockOpen) return 'close_mobile_dock';
  if (snapshot.hasActiveDialogue) return 'close_dialogue';
  if (snapshot.showCreateModal) return 'close_create_modal';
  if (snapshot.showCharSwitcher) return 'close_char_switcher';
  if (snapshot.hasDeleteTargetChar) return 'close_delete_modal';
  if (snapshot.hasOfflineSummary) return 'close_offline_summary';
  if (snapshot.onboardingReplayOpen) return 'close_onboarding';
  if (snapshot.showOverflowModal) return 'close_overflow_modal';
  if (snapshot.historyDepth > 0) return 'pop_route';
  return 'exit_or_noop';
}

export interface CapacitorAppPluginLike {
  addListener?: {
    (
      eventName: 'backButton',
      listenerFunc: (data: { canGoBack?: boolean }) => void
    ): Promise<{ remove: () => Promise<void> | void }> | { remove: () => void };
    (
      eventName: 'appStateChange',
      listenerFunc: (state: { isActive: boolean }) => void
    ): Promise<{ remove: () => Promise<void> | void }> | { remove: () => void };
  };
  exitApp?: () => Promise<void> | void;
}

export function getCapacitorAppPlugin(): CapacitorAppPluginLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    Capacitor?: {
      Plugins?: {
        App?: CapacitorAppPluginLike;
      };
    };
  };
  return win.Capacitor?.Plugins?.App ?? null;
}
