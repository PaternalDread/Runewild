import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  Coins,
  Hammer,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Pause,
  Play,
  Plus,
  ScrollText,
  Settings as SettingsIcon,
  Sparkles,
  Square,
  Sun,
  Swords,
  User,
  Users,
  X,
} from 'lucide-react';
import { playFeedbackForSimEvents, soundEngine, type AmbientContext } from './audio/soundEngine';
import { AssetCrest } from './components/AssetCrest';
import { CharacterCreationModal, DeleteCharacterModal } from './components/CharacterModals';
import { CharacterView } from './components/CharacterView';
import { CombatView, type CombatModeTab } from './components/CombatView';
import { CorruptedSaveRecoveryScreen } from './components/ErrorBoundary';
import {
  InventoryBankHubView,
  type InventorySubTab,
} from './components/InventoryAndBankViews';
import { OfflineSummaryModal } from './components/OfflineSummaryModal';
import { HotkeysHelpModal } from './components/HotkeysHelpModal';
import { ContextualTipBanner, OnboardingTourModal } from './components/OnboardingTour';
import {
  NAV_SIDEBAR_GROUPS,
  OverflowScreenRenderer,
  OverflowSheetModal,
  type OverflowRoute,
  type SidebarRouteId,
} from './components/OverflowViews';
import { DialogueModal } from './components/QuestsAndNpcView';
import { SkillsView } from './components/SkillsView';
import { WorkshopView, type WorkshopSubTab } from './components/WorkshopView';
import {
  getAtomicSaveMeta,
  loadAtomicSave,
  writeAtomicSave,
  type SaveMetaIndex,
} from './persistence/atomicSave';
import {
  hasAnyStoredSaveData,
  recordLocalCrash,
} from './persistence/crashRecovery';
import { getUnifiedStorage } from './persistence/nativeSaveBridge';
import { contentRegistry } from './registry/contentRegistry';
import { TICKS_PER_SECOND } from './sim/clock';
import { advanceState, dispatchIntent } from './sim/engine';
import { getLifeskillPartySummary } from './sim/lifeskillParty';
import { getCharacterMaxInventorySlots } from './sim/inventoryRules';
import { exportSaveToString } from './sim/migrations';
import {
  parseImportedSaveContent,
  writePreImportBackupSnapshot,
} from './persistence/fileSave';
import {
  OFFLINE_MAX_TICKS,
  OFFLINE_MIN_ELAPSED_MS,
  computeOfflineSummary,
} from './sim/offlineSummary';
import { advanceStateChunkedAsync, DEFAULT_OFFLINE_CHUNK_TICKS } from './sim/offlineChunker';
import type { CodexNavigationTarget } from './components/MasterLoreCodex';
import type { CodexCategoryId } from './content/lore/codexUnified';
import { getRegionById, getRegionDisplayName } from './sim/frontier';
import { getTrackedQuestSummary, resolveQuestObjectiveRoute } from './sim/quests';
import { createInitialSaveState } from './sim/stateFactory';
import { formatCompactNumber, formatExactNumber } from './utils/formatters';
import { getCapacitorAppPlugin, resolveBackAction } from './utils/mobileBackHandler';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  ItemInstance,
  OfflineSummary,
  SaveState,
  SimEvent,
  SkillCategory,
} from './types/schema';

type PrimaryTab = 'skills' | 'combat' | 'workshop' | 'inventory' | 'character';

interface SidebarNotificationItem {
  id: string;
  text: string;
  baseText?: string;
  groupKey?: string;
  count?: number;
  tone: 'info' | 'success' | 'warn';
}

interface InitialBootResult {
  saveState: SaveState;
  offlineSummary: OfflineSummary | null;
  bootNotice: string | null;
  corruptedSaveError: string | null;
}

function loadInitialBootState(): InitialBootResult {
  if (typeof window === 'undefined') {
    return {
      saveState: createInitialSaveState({ seed: 20261215 }),
      offlineSummary: null,
      bootNotice: null,
      corruptedSaveError: null,
    };
  }

  const storage = getUnifiedStorage();
  const loaded = loadAtomicSave(storage, contentRegistry);
  if (!loaded.state) {
    // Distinguish genuine corruption from a clean first launch
    if (hasAnyStoredSaveData(storage)) {
      const errMsg =
        loaded.error ?? 'Stored save data in both atomic slots failed checksum or schema validation.';
      recordLocalCrash('save_hydration', errMsg, undefined, storage);
      return {
        saveState: createInitialSaveState({ seed: 20261215 }),
        offlineSummary: null,
        bootNotice: null,
        corruptedSaveError: errMsg,
      };
    }
    return {
      saveState: createInitialSaveState({ seed: 20261215 }),
      offlineSummary: null,
      bootNotice: null,
      corruptedSaveError: null,
    };
  }

  let notice: string | null = null;
  if (loaded.recoveredFromCorruption && loaded.slotUsed) {
    notice = `Recovered intact save from backup slot ${loaded.slotUsed.toUpperCase()}.`;
  } else if (loaded.source === 'legacy_v1') {
    notice = 'Migrated save to atomic dual-slot storage.';
  }

  const state = loaded.state;
  if (state.account.hasCompletedFirstRunCreation && state.lastSavedAtEpochMs > 0) {
    const elapsedMs = Math.max(0, Date.now() - state.lastSavedAtEpochMs);
    if (elapsedMs >= OFFLINE_MIN_ELAPSED_MS) {
      const rawTicks = Math.floor(elapsedMs / 100);
      if (rawTicks > 0) {
        const wasCapped48h = rawTicks > OFFLINE_MAX_TICKS;
        const ticks = Math.min(OFFLINE_MAX_TICKS, rawTicks);
        const simRes = advanceState(state, ticks, contentRegistry, { isOffline: true });
        const summary = computeOfflineSummary({
          beforeState: state,
          afterState: simRes.state,
          events: simRes.events,
          elapsedTicks: ticks,
          elapsedMs,
          wasCapped48h,
        });
        return {
          saveState: simRes.state,
          offlineSummary: summary,
          bootNotice: notice,
          corruptedSaveError: null,
        };
      }
    }
  }

  return {
    saveState: state,
    offlineSummary: null,
    bootNotice: notice,
    corruptedSaveError: null,
  };
}

const PRIMARY_TABS: {
  id: PrimaryTab;
  labelKey: string;
  tipKey: string;
  icon: typeof Sparkles;
}[] = [
  { id: 'skills', labelKey: 'ui.nav.skills', tipKey: 'tip.skills', icon: Sparkles },
  { id: 'combat', labelKey: 'ui.nav.combat', tipKey: 'tip.combat', icon: Swords },
  { id: 'workshop', labelKey: 'ui.nav.workshop', tipKey: 'tip.workshop', icon: Hammer },
  { id: 'inventory', labelKey: 'ui.nav.inventory', tipKey: 'tip.inventory', icon: Backpack },
  { id: 'character', labelKey: 'ui.nav.character', tipKey: 'tip.character', icon: User },
];

export type { SidebarRouteId };

const SIDEBAR_GROUPS = NAV_SIDEBAR_GROUPS;

const MOBILE_LIFESKILL_QUICK_RAIL: { id: SidebarRouteId; label: string }[] = [
  { id: 'gathering', label: 'Gathering' },
  { id: 'workshop', label: 'Workshop' },
  { id: 'magic', label: 'Magic' },
  { id: 'guile_trade', label: 'Guile & Trade' },
  { id: 'lore_exploration', label: 'Lore & Exploration' },
  { id: 'science_medicine', label: 'Science & Medicine' },
];

const MOBILE_COMBAT_QUICK_RAIL: { id: SidebarRouteId; label: string }[] = [
  { id: 'combat_training', label: 'Training' },
  { id: 'hunting_grounds', label: 'Hunting' },
  { id: 'dungeons', label: 'Dungeons' },
  { id: 'infinite_dungeon', label: 'Infinite' },
  { id: 'raids', label: 'Raids' },
  { id: 'map', label: 'World Map' },
];

interface NavHistoryEntry {
  activeTab: PrimaryTab;
  overflowRoute: OverflowRoute | null;
  invSubTab: InventorySubTab;
  preferredSkillCategory: SkillCategory;
  preferredCombatMode: CombatModeTab;
  preferredWorkshopSubTab: WorkshopSubTab;
}

export interface ActiveTaskTrackerInfo {
  headerLabel: string;
  mobileTag: string;
  detailText: string;
  canCancel: boolean;
  cancelLabel: string;
  mobileCancelLabel: string;
  cancelIntent: GameIntent | null;
}

export function getActiveTaskTrackerInfo(char: CharacterState): ActiveTaskTrackerInfo {
  if (char.partyPaused) {
    return {
      headerLabel: 'Party Combat (Paused)',
      mobileTag: 'Party',
      detailText: 'Fighting alongside active party leader (passives running)',
      canCancel: false,
      cancelLabel: '',
      mobileCancelLabel: '',
      cancelIntent: null,
    };
  }

  const kind = char.activeTask.kind;
  if (kind === 'idle') {
    return {
      headerLabel: 'Status: Idle',
      mobileTag: 'Idle',
      detailText: 'Idle — choose a skill, craft, or fight',
      canCancel: false,
      cancelLabel: '',
      mobileCancelLabel: '',
      cancelIntent: null,
    };
  }

  if (kind === 'combat' || kind === 'dungeon') {
    const cs = char.combatState;
    const isInf = Boolean(cs?.infiniteDungeonRun);
    const isParty = Boolean(cs?.partyMembers && cs.partyMembers.length > 0);
    const headerLabel =
      kind === 'dungeon'
        ? isInf
          ? `Infinite Dungeon F${cs?.infiniteDungeonRun?.floor ?? 1}`
          : 'Active Dungeon'
        : isParty
          ? 'Active Party Combat'
          : 'Active Combat';
    const detailText = cs
      ? `${contentRegistry.strings.t(
          contentRegistry.enemies.get(cs.enemyId)?.nameKey ?? cs.enemyId
        )} (${cs.enemyHp}/${cs.enemyMaxHp} HP)`
      : (char.activeTask.label ?? char.activeTask.targetId ?? 'In Combat');
    return {
      headerLabel,
      mobileTag: kind === 'dungeon' ? 'Dungeon' : 'Combat',
      detailText,
      canCancel: true,
      cancelLabel: kind === 'dungeon' ? 'Flee Dungeon' : 'Flee Combat',
      mobileCancelLabel: 'Flee',
      cancelIntent: { type: 'FLEE_COMBAT' },
    };
  }

  if (kind === 'craft') {
    const recDef = char.activeTask.targetId
      ? contentRegistry.recipes.get(char.activeTask.targetId)
      : undefined;
    const detailText =
      (recDef ? contentRegistry.strings.t(recDef.nameKey) : undefined) ??
      char.activeTask.label ??
      char.activeTask.targetId ??
      'Crafting';
    return {
      headerLabel: 'Active: Craft',
      mobileTag: 'Craft',
      detailText,
      canCancel: true,
      cancelLabel: 'Stop Craft',
      mobileCancelLabel: 'Stop',
      cancelIntent: { type: 'STOP_ACTIVE_TASK' },
    };
  }

  const actDef = char.activeTask.targetId
    ? contentRegistry.actions.get(char.activeTask.targetId)
    : undefined;
  const detailText =
    (actDef ? contentRegistry.strings.t(actDef.nameKey) : undefined) ??
    char.activeTask.label ??
    char.activeTask.targetId ??
    'Training Skill';
  return {
    headerLabel: 'Active: Skill',
    mobileTag: 'Skill',
    detailText,
    canCancel: true,
    cancelLabel: 'Stop Skill',
    mobileCancelLabel: 'Stop',
    cancelIntent: { type: 'STOP_ACTIVE_TASK' },
  };
}

export default function App({ initialRoute }: { initialRoute?: SidebarRouteId }) {
  const initialBootRef = useRef<InitialBootResult | null>(null);
  if (initialBootRef.current === null) {
    initialBootRef.current = loadInitialBootState();
  }

  const [corruptedSaveError, setCorruptedSaveError] = useState<string | null>(
    () => initialBootRef.current!.corruptedSaveError
  );
  const [saveState, setSaveState] = useState<SaveState>(() => initialBootRef.current!.saveState);
  const saveStateRef = useRef<SaveState>(saveState);
  saveStateRef.current = saveState;

  const [offlineSummary, setOfflineSummary] = useState<OfflineSummary | null>(
    () => initialBootRef.current!.offlineSummary
  );
  const [showHotkeysModal, setShowHotkeysModal] = useState(false);
  const [offlineCatchupPct, setOfflineCatchupPct] = useState<number | null>(null);
  const catchupRunIdRef = useRef(0);
  useEffect(() => {
    return () => {
      catchupRunIdRef.current += 1;
    };
  }, []);
  const [undoToast, setUndoToast] = useState<{
    label: string;
    item: ItemInstance;
    goldDelta: number;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [saveMeta, setSaveMeta] = useState<SaveMetaIndex | null>(() =>
    typeof window === 'undefined' ? null : getAtomicSaveMeta(getUnifiedStorage())
  );

  // Navigation state (strictly 1:1 sidebar route -> dedicated isolated view)
  const initialNav = useMemo(() => {
    const base = {
      activeTab: 'skills' as PrimaryTab,
      overflowRoute: null as OverflowRoute | null,
      invSubTab: 'bag' as InventorySubTab,
      skillCategory: 'gathering' as SkillCategory,
      combatMode: 'hunting' as CombatModeTab,
    };
    switch (initialRoute) {
      case 'character':
        return { ...base, activeTab: 'character' as PrimaryTab };
      case 'inventory':
        return { ...base, activeTab: 'inventory' as PrimaryTab, invSubTab: 'bag' as InventorySubTab };
      case 'bank':
        return { ...base, activeTab: 'inventory' as PrimaryTab, invSubTab: 'bank' as InventorySubTab };
      case 'shop':
        return { ...base, activeTab: 'inventory' as PrimaryTab, invSubTab: 'shop' as InventorySubTab };
      case 'party':
      case 'stats':
      case 'achievements':
      case 'map':
      case 'quests':
      case 'factions':
      case 'endgame':
      case 'lore':
        return { ...base, overflowRoute: initialRoute as OverflowRoute };
      case 'gathering':
        return { ...base, activeTab: 'skills' as PrimaryTab, skillCategory: 'gathering' as SkillCategory };
      case 'workshop':
        return { ...base, activeTab: 'workshop' as PrimaryTab };
      case 'magic':
        return { ...base, activeTab: 'skills' as PrimaryTab, skillCategory: 'magic' as SkillCategory };
      case 'guile_trade':
        return { ...base, activeTab: 'skills' as PrimaryTab, skillCategory: 'rogue' as SkillCategory };
      case 'lore_exploration':
        return { ...base, activeTab: 'skills' as PrimaryTab, skillCategory: 'social' as SkillCategory };
      case 'science_medicine':
        return { ...base, activeTab: 'skills' as PrimaryTab, skillCategory: 'support' as SkillCategory };
      case 'combat_training':
        return { ...base, activeTab: 'combat' as PrimaryTab, combatMode: 'training' as CombatModeTab };
      case 'hunting_grounds':
        return { ...base, activeTab: 'combat' as PrimaryTab, combatMode: 'hunting' as CombatModeTab };
      case 'dungeons':
        return { ...base, activeTab: 'combat' as PrimaryTab, combatMode: 'dungeons' as CombatModeTab };
      case 'infinite_dungeon':
        return { ...base, activeTab: 'combat' as PrimaryTab, combatMode: 'infinite' as CombatModeTab };
      case 'raids':
        return { ...base, activeTab: 'combat' as PrimaryTab, combatMode: 'raids' as CombatModeTab };
      default:
        return base;
    }
  }, [initialRoute]);

  const [activeTab, setActiveTab] = useState<PrimaryTab>(initialNav.activeTab);
  const [overflowRoute, setOverflowRoute] = useState<OverflowRoute | null>(initialNav.overflowRoute);
  const [overflowSheetOpen, setOverflowSheetOpen] = useState(false);
  const [invSubTab, setInvSubTab] = useState<InventorySubTab>(initialNav.invSubTab);
  const [preferredSkillId, setPreferredSkillId] = useState<ContentId | undefined>(undefined);
  const [preferredSkillCategory, setPreferredSkillCategory] = useState<SkillCategory>(
    initialNav.skillCategory
  );
  const [preferredStationId, setPreferredStationId] = useState<ContentId | undefined>(undefined);
  const [preferredWorkshopSkillId, setPreferredWorkshopSkillId] = useState<ContentId | undefined>(
    undefined
  );
  const [preferredWorkshopSubTab, setPreferredWorkshopSubTab] = useState<WorkshopSubTab>('craft');
  const [preferredCombatRegionId, setPreferredCombatRegionId] = useState<ContentId | undefined>(
    undefined
  );
  const [preferredCombatMode, setPreferredCombatMode] = useState<CombatModeTab>(
    initialNav.combatMode
  );
  const [codexTarget, setCodexTarget] = useState<CodexNavigationTarget | null>(null);

  // Live simulation & UI modals
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [eventLog, setEventLog] = useState<SimEvent[]>([]);
  const [notifications, setNotifications] = useState<SidebarNotificationItem[]>(() => {
    const initial: SidebarNotificationItem[] = [];
    if (initialBootRef.current!.bootNotice) {
      initial.push({ id: 'boot_0', text: initialBootRef.current!.bootNotice, tone: 'info' });
    }
    const migrationFeed = initialBootRef.current!.saveState.account.pendingActivityFeedEntries ?? [];
    for (let i = 0; i < migrationFeed.length; i++) {
      initial.push({
        id: `mig_${i}`,
        text: migrationFeed[i],
        tone: 'info',
      });
    }
    return initial;
  });
  const notifSeqRef = useRef<number>(1);
  const [mobileDockOpen, setMobileDockOpen] = useState<boolean>(false);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showCharSwitcher, setShowCharSwitcher] = useState<boolean>(false);
  const [deleteTargetChar, setDeleteTargetChar] = useState<CharacterState | null>(null);
  const [onboardingReplayOpen, setOnboardingReplayOpen] = useState<boolean>(false);

  const pushNotification = useCallback(
    (text: string, tone: SidebarNotificationItem['tone'] = 'info') => {
      const normalizedKey = text
        .toLowerCase()
        .replace(/\d+(?:,\d{3})*(?:\.\d+)?/g, '#')
        .replace(/\s+/g, ' ')
        .trim();
      setNotifications((prev) => {
        const matchIdx = prev.findIndex(
          (item) =>
            item.tone === tone &&
            (item.groupKey === normalizedKey || item.baseText === text)
        );
        if (matchIdx >= 0) {
          const existing = prev[matchIdx];
          const nextCount = (existing.count ?? 1) + 1;
          const updated: SidebarNotificationItem = {
            ...existing,
            baseText: text,
            groupKey: normalizedKey,
            count: nextCount,
            text: `${text} (×${nextCount})`,
          };
          return [updated, ...prev.filter((_, i) => i !== matchIdx)].slice(0, 12);
        }
        const id = `n_${notifSeqRef.current++}`;
        return [
          { id, text, baseText: text, groupKey: normalizedKey, count: 1, tone },
          ...prev,
        ].slice(0, 12);
      });
    },
    []
  );

  // Per-tab / route scroll memory so switching tabs preserves reading position
  const scrollMemoryRef = useRef<Map<string, number>>(new Map());
  const activeScrollKey = overflowRoute
    ? `ov:${overflowRoute}`
    : `tab:${activeTab}:${preferredSkillCategory ?? ''}:${preferredCombatMode ?? ''}:${preferredWorkshopSubTab ?? ''}:${invSubTab}`;
  const activeScrollKeyRef = useRef<string>(activeScrollKey);
  activeScrollKeyRef.current = activeScrollKey;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      scrollMemoryRef.current.set(activeScrollKeyRef.current, window.scrollY);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = scrollMemoryRef.current.get(activeScrollKey) ?? 0;
    const raf = window.requestAnimationFrame(() => {
      window.scrollTo({ top: saved, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeScrollKey]);

  const lastPersistedAtRef = useRef<number>(0);

  const activeChar = useMemo<CharacterState>(() => {
    const found = saveState.characters[saveState.activeCharacterId];
    return found ?? Object.values(saveState.characters)[0];
  }, [saveState]);

  const activeCharRef = useRef<CharacterState>(activeChar);
  activeCharRef.current = activeChar;

  const settings = saveState.settings;
  const isDark = settings.theme !== 'light';

  const needsFirstRunModal = !saveState.account.hasCompletedFirstRunCreation;
  const showOverflowModal = Boolean(
    saveState.account.needsOverflowResolutionModal && saveState.overflowStash.length > 0
  );
  const showOnboardingModal =
    !needsFirstRunModal &&
    !showCreateModal &&
    !deleteTargetChar &&
    !offlineSummary &&
    !showOverflowModal &&
    !saveState.activeDialogue &&
    (onboardingReplayOpen || !settings.onboardingCompleted);

  const anyBlockingModalOpen =
    Boolean(corruptedSaveError) ||
    needsFirstRunModal ||
    showCreateModal ||
    showCharSwitcher ||
    deleteTargetChar !== null ||
    offlineSummary !== null ||
    showOverflowModal ||
    showOnboardingModal ||
    saveState.activeDialogue !== null;

  // Sync local device calendar + Aurelian seasonal world events once on launch
  useEffect(() => {
    const now = new Date();
    const res = dispatchIntent(
      saveStateRef.current,
      {
        type: 'SYNC_CALENDAR_EVENTS',
        deviceMonth: now.getMonth() + 1,
        deviceDay: now.getDate(),
      },
      contentRegistry
    );
    if (res.state !== saveStateRef.current) {
      setSaveState(res.state);
    }
  }, []);

  // Apply M11 theme + full Accessibility Suite attributes/classes to <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('high-contrast', Boolean(settings.highContrast));
    root.classList.toggle('reduced-motion', Boolean(settings.reducedMotion));
    root.classList.toggle('large-taps', Boolean(settings.largeTapTargets));
    root.dataset.textSize = settings.textSize ?? 'md';
    root.dataset.colorblind = settings.colorblindMode ?? 'none';
  }, [
    isDark,
    settings.highContrast,
    settings.reducedMotion,
    settings.largeTapTargets,
    settings.textSize,
    settings.colorblindMode,
  ]);

  // Sync Web Audio Ambient Context cleanly & mute on page hide
  const ambientContext: AmbientContext =
    activeChar.combatState?.dungeonRun
      ? 'dungeon'
      : activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon'
        ? 'wilderness'
        : 'town';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => {
      soundEngine.syncAmbient(
        ambientContext,
        {
          audioEnabled: settings.audioEnabled,
          masterVolume: settings.masterVolume,
          musicVolume: settings.musicVolume,
        },
        document.visibilityState === 'hidden'
      );
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      soundEngine.stopAmbient();
    };
  }, [ambientContext, settings.audioEnabled, settings.masterVolume, settings.musicVolume]);


  const persistNow = useCallback((stateToPersist: SaveState) => {
    if (typeof window === 'undefined') return;
    const storage = getUnifiedStorage();
    const now = Date.now();
    const res = writeAtomicSave(stateToPersist, now, storage);
    if (res.ok) {
      setSaveMeta(getAtomicSaveMeta(storage));
      lastPersistedAtRef.current = now;
    }
  }, []);

  // Throttled autosave obeying user's autosaveIntervalSec setting
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (corruptedSaveError || !saveState.account.hasCompletedFirstRunCreation) return;
    const intervalMs = Math.max(3000, (settings.autosaveIntervalSec || 30) * 1000);
    const now = Date.now();
    if (now - lastPersistedAtRef.current >= intervalMs) {
      persistNow(saveState);
    }
  }, [saveState, corruptedSaveError, settings.autosaveIntervalSec, persistNow]);

  // Flush save when hiding tab or leaving page
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flush = () => {
      const cur = saveStateRef.current;
      if (cur.account.hasCompletedFirstRunCreation) {
        writeAtomicSave(cur, Date.now(), getUnifiedStorage());
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const appendEvents = useCallback(
    (events: SimEvent[]) => {
      if (events.length === 0) return;
      const curSettings = saveStateRef.current.settings;
      playFeedbackForSimEvents(events, curSettings);
      setEventLog((prev) => [...events.slice().reverse(), ...prev].slice(0, 60));

      for (const ev of events) {
        if (ev.type === 'INVENTORY_FULL_BLOCKED' || ev.type === 'BANK_DEPOSIT_BLOCKED') {
          pushNotification(ev.reason, 'warn');
        } else if (ev.type === 'TASK_PAUSED' && ev.reason !== 'PAUSED_IN_PARTY') {
          const pausedChar = saveStateRef.current.characters[ev.characterId];
          const charPrefix =
            ev.characterId !== saveStateRef.current.activeCharacterId && pausedChar
              ? `${pausedChar.name}: `
              : '';
          const reasonLabel =
            ev.reason === 'missing_inputs'
              ? 'Missing inputs'
              : ev.reason === 'missing_tool'
                ? 'Missing tool'
                : 'Inventory & Bank full';
          pushNotification(`${charPrefix}Paused ${ev.label} (${reasonLabel}).`, 'warn');
        } else if (ev.type === 'SKILL_LEVELED_UP' && curSettings.notifications.levelUp !== false) {
          const sk = contentRegistry.skills.get(ev.skillId);
          const lvChar = saveStateRef.current.characters[ev.characterId];
          const charPrefix =
            ev.characterId !== saveStateRef.current.activeCharacterId && lvChar
              ? `${lvChar.name}: `
              : '';
          pushNotification(
            `${charPrefix}${sk ? contentRegistry.strings.t(sk.nameKey) : ev.skillId} reached Level ${ev.newLevel}!`,
            'success'
          );
        } else if (ev.type === 'PASSIVE_SLOT_UNLOCKED') {
          pushNotification(
            `Passive Slot ${ev.slotIndex + 1} unlocked${ev.viaGold ? ` (${ev.goldSpent}g)` : ''}!`,
            'success'
          );
        } else if (ev.type === 'PASSIVE_ACTIVITY_UNLOCKED') {
          const p = contentRegistry.passives.get(ev.passiveId);
          pushNotification(
            `Passive unlocked: ${p ? contentRegistry.strings.t(p.nameKey) : ev.passiveId}`,
            'success'
          );
        } else if (ev.type === 'AUTO_EQUIPPED_GEAR' && ev.slotsChanged.length > 0) {
          pushNotification(`Auto-equipped upgrades in ${ev.slotsChanged.length} slot(s).`, 'success');
        } else if (ev.type === 'LOADOUT_EQUIPPED') {
          pushNotification(
            ev.summary ?? `Equipped ${ev.loadout} loadout (${ev.equippedCount} slot(s) updated).`,
            'success'
          );
        } else if (ev.type === 'REPAIR_ALL_COMPLETED') {
          pushNotification(
            `Repaired ${ev.repairedCount} item(s) for ${formatCompactNumber(ev.totalCost)}g (${formatCompactNumber(ev.paidFromCarried)}g carried + ${formatCompactNumber(ev.paidFromBank)}g bank).`,
            'success'
          );
        } else if (ev.type === 'AFFIXES_REROLLED') {
          pushNotification(
            `Reforged affixes for ${formatCompactNumber(ev.costGold)}g (Roll #${ev.rerollCount}).`,
            'info'
          );
        } else if (ev.type === 'REBIRTH_COMPLETED') {
          pushNotification(
            `Rebirth Tier ${ev.rebirthTier} complete! +${formatCompactNumber(ev.legacyPointsEarned)} LP · ${formatCompactNumber(ev.goldCarriedOver)}g carried over.`,
            'success'
          );
        } else if (ev.type === 'ACHIEVEMENT_UNLOCKED') {
          pushNotification(`Achievement Unlocked: ${ev.achievementId}`, 'success');
        } else if (ev.type === 'PARTY_COMBAT_ENDED' && ev.reason === 'wiped') {
          pushNotification(
            'Party wiped — 15% durability penalty applied; alts resumed previous queues.',
            'warn'
          );
        } else if (ev.type === 'BULK_SOLD' && ev.itemCount > 0) {
          pushNotification(
            `Sold ${formatCompactNumber(ev.itemCount)} items for ${formatCompactNumber(ev.totalGold)}g.`,
            'success'
          );
        } else if (ev.type === 'BULK_SALVAGED' && ev.itemCount > 0) {
          pushNotification(
            `Salvaged ${formatCompactNumber(ev.itemCount)} items (+${formatCompactNumber(ev.xpGained)} Salvaging XP).`,
            'success'
          );
        } else if (
          ev.type === 'QUEST_COMPLETED' &&
          curSettings.notifications.questComplete !== false
        ) {
          const q = contentRegistry.quests.get(ev.questId);
          pushNotification(
            `Quest Complete: ${q ? contentRegistry.strings.t(q.nameKey) : ev.questId}`,
            'success'
          );
        } else if (ev.type === 'PLAYER_DIED' && curSettings.notifications.death !== false) {
          pushNotification(
            ev.severityTier === 'none'
              ? 'Defeated in a Safe Zone — zero penalties applied.'
              : `Defeated (${ev.severityTier} penalty) — lost ${formatCompactNumber(ev.goldLost)}g.`,
            'warn'
          );
        } else if (ev.type === 'FRONTIER_REGION_GENERATED') {
          pushNotification(
            `Surveyed new Frontier territory: ${ev.name} (Ring ${ev.ringDepth}, ${ev.sector.toUpperCase()}).`,
            'success'
          );
        } else if (ev.type === 'FRONTIER_UNLOCKED') {
          pushNotification(
            'The Procedural Infinite Frontier is now unlocked on the World Map!',
            'success'
          );
        }
      }
    },
    [pushNotification]
  );

  const sendIntent = useCallback(
    (intent: GameIntent) => {
      if (intent.type === 'SWITCH_CHARACTER' || intent.type === 'DELETE_CHARACTER') {
        catchupRunIdRef.current += 1;
        setOfflineCatchupPct(null);
      }
      const current = saveStateRef.current;
      let capturedUndo: { label: string; item: ItemInstance; goldDelta: number } | null = null;
      if (intent.type === 'SHOP_SELL' || intent.type === 'SALVAGE_ITEM') {
        const curChar = current.characters[current.activeCharacterId];
        const found = curChar?.inventory.find((i) => i.instanceId === intent.instanceId);
        if (found) {
          const itemDef = contentRegistry.items.get(found.itemId);
          const itemName = itemDef ? contentRegistry.strings.t(itemDef.nameKey) : found.itemId;
          capturedUndo = {
            label: `${intent.type === 'SHOP_SELL' ? 'Sold' : 'Salvaged'} ${found.quantity}× ${itemName}`,
            item: { ...found },
            goldDelta: 0,
          };
        }
      }
      const result = dispatchIntent(current, intent, contentRegistry);
      if (result.state !== current) {
        if (capturedUndo) {
          const beforeGold = current.characters[current.activeCharacterId]?.carriedGold ?? 0;
          const afterGold = result.state.characters[result.state.activeCharacterId]?.carriedGold ?? 0;
          capturedUndo.goldDelta = Math.max(0, afterGold - beforeGold);
          setUndoToast(capturedUndo);
          if (undoTimerRef.current !== null) {
            window.clearTimeout(undoTimerRef.current);
          }
          undoTimerRef.current = window.setTimeout(() => {
            setUndoToast(null);
            undoTimerRef.current = null;
          }, 5000);
        }
        saveStateRef.current = result.state;
        setSaveState(result.state);
        if (
          intent.type === 'COMPLETE_FIRST_RUN_CREATION' ||
          intent.type === 'CREATE_CHARACTER' ||
          intent.type === 'DELETE_CHARACTER' ||
          intent.type === 'COMPLETE_QUEST' ||
          intent.type === 'UNLOCK_PASSIVE_SLOT' ||
          intent.type === 'UNLOCK_PASSIVE_ACTIVITY' ||
          intent.type === 'UPDATE_SETTINGS' ||
          intent.type === 'EXPAND_FRONTIER'
        ) {
          persistNow(result.state);
        }
      }
      if (result.events.length > 0) {
        appendEvents(result.events);
      }
    },
    [appendEvents, persistNow]
  );

  // Optional Screen Wake Lock for mobile play (safely guarded where unsupported)
  useEffect(() => {
    if (!saveState.settings.wakeLockEnabled) return;
    if (typeof navigator === 'undefined') return;
    const wakeLockApi = (navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    }).wakeLock;
    if (!wakeLockApi?.request) return;
    let active = true;
    let sentinel: { release: () => Promise<void> } | null = null;
    void wakeLockApi
      .request('screen')
      .then((s) => {
        if (!active) {
          void s.release();
          return;
        }
        sentinel = s;
      })
      .catch(() => {
        // Ignore permission/battery-saver rejections silently
      });
    return () => {
      active = false;
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [saveState.settings.wakeLockEnabled]);

  // Live 10Hz Simulation Loop (0.1s ticks, scaled by Dev simSpeedMultiplier 1-20x); pauses safely when blocking modals are open
  useEffect(() => {
    if (!isRunning || anyBlockingModalOpen) return;
    const intervalMs = Math.round(1000 / TICKS_PER_SECOND);
    const id = window.setInterval(() => {
      const cur = saveStateRef.current;
      const speed = Math.max(1, Math.min(20, Math.floor(cur.settings.simSpeedMultiplier ?? 1)));
      const stepped = advanceState(cur, speed, contentRegistry);
      saveStateRef.current = stepped.state;
      setSaveState(stepped.state);
      if (stepped.events.length > 0) {
        appendEvents(stepped.events);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isRunning, anyBlockingModalOpen, appendEvents]);

  // Mobile / Android hardware back-button history stack (closes modals/drawers before popping views)
  const routeHistoryRef = useRef<NavHistoryEntry[]>([]);
  const lastNavKeyRef = useRef<string>('');
  const suppressHistoryPushRef = useRef<boolean>(false);

  const currentNavSnapshotRef = useRef<NavHistoryEntry>({
    activeTab,
    overflowRoute,
    invSubTab,
    preferredSkillCategory,
    preferredCombatMode,
    preferredWorkshopSubTab,
  });

  useEffect(() => {
    const nextEntry: NavHistoryEntry = {
      activeTab,
      overflowRoute,
      invSubTab,
      preferredSkillCategory,
      preferredCombatMode,
      preferredWorkshopSubTab,
    };
    const nextKey = `${activeTab}|${overflowRoute ?? ''}|${invSubTab}|${preferredSkillCategory}|${preferredCombatMode}|${preferredWorkshopSubTab}`;
    if (lastNavKeyRef.current && lastNavKeyRef.current !== nextKey && !suppressHistoryPushRef.current) {
      routeHistoryRef.current = [...routeHistoryRef.current, currentNavSnapshotRef.current].slice(-30);
      if (typeof window !== 'undefined' && window.history?.pushState) {
        try {
          window.history.pushState({ runewildBack: true }, '');
        } catch {
          // Ignore in restricted iframe origins
        }
      }
    }
    suppressHistoryPushRef.current = false;
    lastNavKeyRef.current = nextKey;
    currentNavSnapshotRef.current = nextEntry;
  }, [
    activeTab,
    overflowRoute,
    invSubTab,
    preferredSkillCategory,
    preferredCombatMode,
    preferredWorkshopSubTab,
  ]);

  const handleBackNavigation = useCallback(() => {
    const action = resolveBackAction({
      overflowSheetOpen,
      mobileDockOpen,
      hasActiveDialogue: Boolean(saveStateRef.current.activeDialogue),
      showCreateModal,
      showCharSwitcher,
      hasDeleteTargetChar: deleteTargetChar !== null,
      hasOfflineSummary: offlineSummary !== null,
      onboardingReplayOpen,
      showOverflowModal,
      historyDepth: routeHistoryRef.current.length,
    });

    switch (action) {
      case 'close_drawer':
        setOverflowSheetOpen(false);
        return true;
      case 'close_mobile_dock':
        setMobileDockOpen(false);
        return true;
      case 'close_dialogue':
        sendIntent({ type: 'CLOSE_DIALOGUE' });
        return true;
      case 'close_create_modal':
        setShowCreateModal(false);
        return true;
      case 'close_char_switcher':
        setShowCharSwitcher(false);
        return true;
      case 'close_delete_modal':
        setDeleteTargetChar(null);
        return true;
      case 'close_offline_summary':
        setOfflineSummary(null);
        return true;
      case 'close_onboarding':
        setOnboardingReplayOpen(false);
        return true;
      case 'close_overflow_modal':
        sendIntent({ type: 'DISMISS_OVERFLOW_MODAL' });
        return true;
      case 'pop_route': {
        const prev = routeHistoryRef.current.pop();
        if (!prev) return false;
        suppressHistoryPushRef.current = true;
        setOverflowRoute(prev.overflowRoute);
        setActiveTab(prev.activeTab);
        setInvSubTab(prev.invSubTab);
        setPreferredSkillCategory(prev.preferredSkillCategory);
        setPreferredCombatMode(prev.preferredCombatMode);
        setPreferredWorkshopSubTab(prev.preferredWorkshopSubTab);
        return true;
      }
      case 'exit_or_noop':
        return false;
    }
  }, [
    overflowSheetOpen,
    mobileDockOpen,
    showCreateModal,
    showCharSwitcher,
    deleteTargetChar,
    offlineSummary,
    onboardingReplayOpen,
    showOverflowModal,
    sendIntent,
  ]);

  // Browser history popstate + optional Capacitor Android hardware Back button wiring
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      handleBackNavigation();
    };
    window.addEventListener('popstate', onPopState);

    const capApp = getCapacitorAppPlugin();
    let capHandle: { remove: () => Promise<void> | void } | null = null;
    if (capApp?.addListener) {
      const maybePromise = capApp.addListener('backButton', () => {
        const handled = handleBackNavigation();
        if (!handled && capApp.exitApp) {
          void capApp.exitApp();
        }
      });
      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        void (maybePromise as Promise<{ remove: () => Promise<void> | void }>).then((h) => {
          capHandle = h;
        });
      } else if (maybePromise && typeof (maybePromise as { remove?: () => void }).remove === 'function') {
        capHandle = maybePromise as { remove: () => void };
      }
    }

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (capHandle) {
        void capHandle.remove();
      }
    };
  }, [handleBackNavigation]);

  // PC Keyboard Shortcuts (Esc closes overlays, 1-8 triggers combat abilities, Space toggles pause)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (showHotkeysModal) {
          setShowHotkeysModal(false);
        } else if (overflowSheetOpen) {
          setOverflowSheetOpen(false);
        } else if (mobileDockOpen) {
          setMobileDockOpen(false);
        } else if (saveStateRef.current.activeDialogue) {
          sendIntent({ type: 'CLOSE_DIALOGUE' });
        } else if (showCreateModal) {
          setShowCreateModal(false);
        } else if (showCharSwitcher) {
          setShowCharSwitcher(false);
        } else if (deleteTargetChar) {
          setDeleteTargetChar(null);
        } else if (offlineSummary) {
          setOfflineSummary(null);
        } else if (onboardingReplayOpen) {
          setOnboardingReplayOpen(false);
        }
        return;
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShowHotkeysModal((v) => !v);
        return;
      }

      if (anyBlockingModalOpen || showHotkeysModal || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        setIsRunning((r) => !r);
        return;
      }

      if (e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) - 1;
        const ch = activeCharRef.current;
        const abilityId = ch.slottedAbilityIds[idx];
        if (ch.combatState && abilityId) {
          sendIntent({ type: 'TRIGGER_ABILITY', abilityId });
        }
        return;
      }

      if (e.repeat) return;
      const lower = e.key.toLowerCase();
      if (lower === 'g') {
        setOverflowRoute(null);
        setActiveTab('skills');
      } else if (lower === 'c') {
        setOverflowRoute(null);
        setActiveTab('combat');
      } else if (lower === 'i' || lower === 'b') {
        setOverflowRoute(null);
        setActiveTab('inventory');
        if (lower === 'b') setInvSubTab('bank');
      } else if (lower === 'w') {
        setOverflowRoute(null);
        setActiveTab('workshop');
      } else if (lower === 'p') {
        setOverflowRoute('party');
      } else if (lower === 'e') {
        setOverflowRoute('endgame');
      } else if (lower === 'f') {
        setOverflowRoute('factions');
      } else if (lower === 'm') {
        const curAudio = saveStateRef.current.settings.audioEnabled;
        sendIntent({ type: 'UPDATE_SETTINGS', patch: { audioEnabled: !curAudio } });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showHotkeysModal,
    overflowSheetOpen,
    mobileDockOpen,
    showCreateModal,
    showCharSwitcher,
    deleteTargetChar,
    offlineSummary,
    onboardingReplayOpen,
    anyBlockingModalOpen,
    sendIntent,
  ]);

  const handleToggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (window.runewildDesktop?.toggleFullscreen) {
        const next = await window.runewildDesktop.toggleFullscreen();
        setIsFullscreen(Boolean(next));
        return;
      }
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Gracefully ignore in restricted iframes
    }
  }, []);

  const handleStepTicks = useCallback(
    (ticks: number, isOffline = false) => {
      const cur = saveStateRef.current;
      const stepped = advanceState(cur, ticks, contentRegistry, { isOffline });
      saveStateRef.current = stepped.state;
      setSaveState(stepped.state);
      appendEvents(stepped.events);
      persistNow(stepped.state);
    },
    [appendEvents, persistNow]
  );

  const handleSimulateOffline = useCallback(
    (ticks: number) => {
      const cur = saveStateRef.current;
      const safeTicks = Math.max(0, Math.floor(ticks));
      if (safeTicks <= DEFAULT_OFFLINE_CHUNK_TICKS) {
        const stepped = advanceState(cur, safeTicks, contentRegistry, { isOffline: true });
        saveStateRef.current = stepped.state;
        setSaveState(stepped.state);
        appendEvents(stepped.events);
        persistNow(stepped.state);
        setOfflineSummary(
          computeOfflineSummary({
            beforeState: cur,
            afterState: stepped.state,
            events: stepped.events,
            elapsedTicks: safeTicks,
            elapsedMs: safeTicks * 100,
            wasCapped48h: safeTicks >= OFFLINE_MAX_TICKS,
          })
        );
        return;
      }
      const runId = ++catchupRunIdRef.current;
      setOfflineCatchupPct(0);
      void advanceStateChunkedAsync(cur, safeTicks, contentRegistry, {
        isOffline: true,
        chunkSize: DEFAULT_OFFLINE_CHUNK_TICKS,
        shouldAbort: () => catchupRunIdRef.current !== runId,
        onProgress: (done, total) => {
          if (catchupRunIdRef.current !== runId) return;
          setOfflineCatchupPct(Math.min(100, Math.round((done / Math.max(1, total)) * 100)));
        },
      })
        .then((stepped) => {
          if (stepped.aborted || catchupRunIdRef.current !== runId) return;
          saveStateRef.current = stepped.state;
          setSaveState(stepped.state);
          appendEvents(stepped.events);
          persistNow(stepped.state);
          setOfflineSummary(
            computeOfflineSummary({
              beforeState: cur,
              afterState: stepped.state,
              events: stepped.events,
              elapsedTicks: safeTicks,
              elapsedMs: safeTicks * 100,
              wasCapped48h: safeTicks >= OFFLINE_MAX_TICKS,
            })
          );
        })
        .finally(() => {
          if (catchupRunIdRef.current === runId) {
            setOfflineCatchupPct(null);
          }
        });
    },
    [appendEvents, persistNow]
  );

  const handleResetSeed = useCallback(() => {
    catchupRunIdRef.current += 1;
    setOfflineCatchupPct(null);
    const fresh = createInitialSaveState({
      seed: 20261215,
      skipFirstRunModal: true,
      characterName: activeCharRef.current.name,
      raceId: activeCharRef.current.raceId,
      classId: activeCharRef.current.classId,
    });
    saveStateRef.current = fresh;
    setSaveState(fresh);
    setEventLog([]);
    persistNow(fresh);
    pushNotification('Simulation reset to clean deterministic seed.', 'info');
  }, [persistNow, pushNotification]);

  const handleNewSave = useCallback(() => {
    catchupRunIdRef.current += 1;
    setOfflineCatchupPct(null);
    const fresh = createInitialSaveState({ seed: Date.now() & 0x7fffffff });
    saveStateRef.current = fresh;
    setSaveState(fresh);
    setEventLog([]);
    persistNow(fresh);
    setOverflowRoute(null);
    setActiveTab('skills');
    pushNotification('Started a new save — create your first character.', 'info');
  }, [persistNow, pushNotification]);

  const handleExportSave = useCallback(() => {
    const str = exportSaveToString(saveStateRef.current);
    pushNotification('Save exported.', 'success');
    return str;
  }, [pushNotification]);

  const handleImportSave = useCallback(
    (payload: string) => {
      const parsed = parseImportedSaveContent(payload, contentRegistry);
      if (!parsed.ok || !parsed.state) {
        pushNotification(`Import failed: ${parsed.error ?? 'Invalid save payload'}`, 'warn');
        return;
      }
      catchupRunIdRef.current += 1;
      setOfflineCatchupPct(null);
      writePreImportBackupSnapshot(saveStateRef.current);
      saveStateRef.current = parsed.state;
      setSaveState(parsed.state);
      persistNow(parsed.state);
      pushNotification(
        parsed.clockSkewClamped
          ? 'Save imported (future timestamp clamped safely).'
          : 'Imported save successfully.',
        'success'
      );
    },
    [persistNow, pushNotification]
  );

  const handleCompleteOnboarding = useCallback(() => {
    setOnboardingReplayOpen(false);
    if (!saveStateRef.current.settings.onboardingCompleted) {
      sendIntent({
        type: 'UPDATE_SETTINGS',
        patch: { onboardingCompleted: true },
      });
    }
  }, [sendIntent]);

  const navigateToSkill = useCallback((skillId: ContentId) => {
    const skillDef = contentRegistry.skills.get(skillId);
    setOverflowRoute(null);
    if (skillDef?.category === 'processing') {
      setPreferredWorkshopSkillId(skillId);
      setPreferredWorkshopSubTab('skills');
      setActiveTab('workshop');
      return;
    }
    if (skillDef?.category === 'combat') {
      setPreferredSkillId(skillId);
      setPreferredCombatMode('training');
      setActiveTab('combat');
      return;
    }
    setPreferredSkillCategory(skillDef?.category ?? 'gathering');
    setPreferredSkillId(skillId);
    setActiveTab('skills');
  }, []);

  const handleOnboardingStepAction = useCallback(
    (stepIdx: number) => {
      handleCompleteOnboarding();
      if (stepIdx === 0 || stepIdx === 1) {
        setOverflowRoute(null);
        setPreferredSkillCategory('gathering');
        setPreferredSkillId('woodcutting');
        setActiveTab('skills');
        if (stepIdx === 0) {
          sendIntent({
            type: 'START_ACTIVE_TASK',
            kind: 'skill',
            targetId: 'act_chop_birch',
          });
        }
      } else if (stepIdx === 2) {
        setOverflowRoute(null);
        setPreferredWorkshopSubTab('craft');
        setActiveTab('workshop');
      } else if (stepIdx === 3) {
        setOverflowRoute(null);
        setInvSubTab('bag');
        setActiveTab('inventory');
      } else if (stepIdx === 4) {
        sendIntent({ type: 'START_DIALOGUE', npcId: 'npc_class_master' });
      } else if (stepIdx === 5) {
        setOverflowRoute(null);
        setPreferredCombatMode('hunting');
        setActiveTab('combat');
      } else if (stepIdx === 6) {
        setOverflowRoute('quests');
      } else if (stepIdx === 7) {
        setOverflowRoute('map');
      }
    },
    [handleCompleteOnboarding, sendIntent]
  );

  const handleGoToQuestTarget = useCallback(
    (questId: ContentId, objectiveId: ContentId) => {
      const quest = contentRegistry.quests.get(questId);
      const obj = quest?.objectives.find((o) => o.id === objectiveId);
      if (!quest || !obj) return;

      const route = resolveQuestObjectiveRoute(quest, obj, contentRegistry);

      if (route.tab === 'skills') {
        if (route.skillId) {
          navigateToSkill(route.skillId);
          return;
        }
        setOverflowRoute(null);
        setPreferredSkillCategory('gathering');
        setActiveTab('skills');
        return;
      }

      if (route.tab === 'workshop') {
        if (route.stationId) {
          setPreferredStationId(route.stationId);
        }
        setOverflowRoute(null);
        setPreferredWorkshopSubTab('craft');
        setActiveTab('workshop');
        return;
      }

      if (route.tab === 'combat') {
        if (route.regionId) {
          setPreferredCombatRegionId(route.regionId);
        }
        setPreferredCombatMode(route.combatMode ?? 'hunting');
        setOverflowRoute(null);
        setActiveTab('combat');
        return;
      }

      if (route.tab === 'map') {
        if (route.regionId) {
          setPreferredCombatRegionId(route.regionId);
        }
        setOverflowRoute('map');
        return;
      }

      if (route.npcId ?? quest.giverNpcId) {
        sendIntent({ type: 'START_DIALOGUE', npcId: route.npcId ?? quest.giverNpcId });
      }
    },
    [navigateToSkill, sendIntent]
  );

  const handleDismissTip = useCallback(
    (tipId: string) => {
      const prev = saveStateRef.current.settings.dismissedTipIds ?? [];
      if (prev.includes(tipId)) return;
      sendIntent({
        type: 'UPDATE_SETTINGS',
        patch: { dismissedTipIds: [...prev, tipId] },
      });
    },
    [sendIntent]
  );

  const handleToggleTheme = useCallback(() => {
    soundEngine.playSfx('ui_tap', saveStateRef.current.settings);
    sendIntent({
      type: 'UPDATE_SETTINGS',
      patch: { theme: isDark ? 'light' : 'dark' },
    });
  }, [isDark, sendIntent]);

  const handleOpenInCodex = useCallback(
    (entryId: ContentId, category?: CodexCategoryId) => {
      soundEngine.playSfx('ui_tap', saveStateRef.current.settings);
      setCodexTarget({ entryId, category, nonce: Date.now() });
      setOverflowRoute('lore');
    },
    []
  );

  const trackedQuest = useMemo(
    () => getTrackedQuestSummary(activeChar, saveState.world, contentRegistry),
    [activeChar, saveState.world]
  );

  // Startup Corrupted-Save Recovery Screen (only if stored data exists & failed hydration)
  if (corruptedSaveError) {
    return (
      <CorruptedSaveRecoveryScreen
        errorMessage={corruptedSaveError}
        onRetry={() => {
          const retry = loadInitialBootState();
          setCorruptedSaveError(retry.corruptedSaveError);
          if (!retry.corruptedSaveError) {
            saveStateRef.current = retry.saveState;
            setSaveState(retry.saveState);
            setOfflineSummary(retry.offlineSummary);
            if (retry.bootNotice) pushNotification(retry.bootNotice, 'info');
          }
        }}
        onRecoveredState={(recovered) => {
          saveStateRef.current = recovered;
          setSaveState(recovered);
          setCorruptedSaveError(null);
          pushNotification('Recovered save from backup slot.', 'success');
        }}
        onStartFresh={() => {
          const fresh = createInitialSaveState({ seed: Date.now() & 0x7fffffff });
          saveStateRef.current = fresh;
          setSaveState(fresh);
          setCorruptedSaveError(null);
          pushNotification('Reset to a fresh Runewild save.', 'info');
        }}
      />
    );
  }

  const raceDef = contentRegistry.races.get(activeChar.raceId);
  const classDef = contentRegistry.classes.get(activeChar.classId);
  const regionDef = getRegionById(activeChar.currentRegionId, saveState.world, contentRegistry);
  const regionDisplayName = regionDef
    ? getRegionDisplayName(regionDef, contentRegistry)
    : activeChar.currentRegionId;
  const unreadCodexCount = saveState.account.codex?.unreadIds?.length ?? 0;
  const totalGold = activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);
  const currentPrimaryMeta = PRIMARY_TABS.find((t) => t.id === activeTab);

  const selectPrimaryTab = (tab: PrimaryTab) => {
    soundEngine.playSfx('ui_tap', settings);
    setOverflowRoute(null);
    setActiveTab(tab);
  };

  const selectOverflowRoute = (route: OverflowRoute) => {
    soundEngine.playSfx('ui_tap', settings);
    setOverflowRoute(route);
  };

  const selectSidebarRoute = (routeId: SidebarRouteId) => {
    soundEngine.playSfx('ui_tap', settings);
    setMobileDockOpen(false);
    switch (routeId) {
      case 'character':
        setOverflowRoute(null);
        setActiveTab('character');
        return;
      case 'party':
        setOverflowRoute('party');
        return;
      case 'inventory':
        setOverflowRoute(null);
        setInvSubTab('bag');
        setActiveTab('inventory');
        return;
      case 'bank':
        setOverflowRoute(null);
        setInvSubTab('bank');
        setActiveTab('inventory');
        return;
      case 'shop':
        setOverflowRoute(null);
        setInvSubTab('shop');
        setActiveTab('inventory');
        return;
      case 'stats':
        setOverflowRoute('stats');
        return;
      case 'achievements':
        setOverflowRoute('achievements');
        return;
      case 'gathering':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredSkillCategory('gathering');
        setActiveTab('skills');
        return;
      case 'workshop':
        setOverflowRoute(null);
        setPreferredStationId(undefined);
        setPreferredWorkshopSkillId(undefined);
        setPreferredWorkshopSubTab('craft');
        setActiveTab('workshop');
        return;
      case 'magic':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredSkillCategory('magic');
        setActiveTab('skills');
        return;
      case 'guile_trade':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredSkillCategory('rogue');
        setActiveTab('skills');
        return;
      case 'lore_exploration':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredSkillCategory('social');
        setActiveTab('skills');
        return;
      case 'science_medicine':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredSkillCategory('support');
        setActiveTab('skills');
        return;
      case 'combat_training':
        setOverflowRoute(null);
        setPreferredSkillId(undefined);
        setPreferredCombatMode('training');
        setActiveTab('combat');
        return;
      case 'map':
        setOverflowRoute('map');
        return;
      case 'hunting_grounds':
        setOverflowRoute(null);
        setPreferredCombatMode('hunting');
        setActiveTab('combat');
        return;
      case 'dungeons':
        setOverflowRoute(null);
        setPreferredCombatMode('dungeons');
        setActiveTab('combat');
        return;
      case 'infinite_dungeon':
        setOverflowRoute(null);
        setPreferredCombatMode('infinite');
        setActiveTab('combat');
        return;
      case 'raids':
        setOverflowRoute(null);
        setPreferredCombatMode('raids');
        setActiveTab('combat');
        return;
      case 'quests':
        setOverflowRoute('quests');
        return;
      case 'factions':
        setOverflowRoute('factions');
        return;
      case 'endgame':
        setOverflowRoute('endgame');
        return;
      case 'lore':
        setOverflowRoute('lore');
        return;
    }
  };

  const isSidebarRouteActive = (routeId: SidebarRouteId): boolean => {
    if (overflowRoute !== null) {
      return overflowRoute === routeId;
    }
    switch (routeId) {
      case 'character':
        return activeTab === 'character';
      case 'inventory':
        return activeTab === 'inventory' && invSubTab === 'bag';
      case 'bank':
        return activeTab === 'inventory' && invSubTab === 'bank';
      case 'shop':
        return activeTab === 'inventory' && invSubTab === 'shop';
      case 'gathering':
        return activeTab === 'skills' && preferredSkillCategory === 'gathering';
      case 'workshop':
        return activeTab === 'workshop';
      case 'magic':
        return activeTab === 'skills' && preferredSkillCategory === 'magic';
      case 'guile_trade':
        return activeTab === 'skills' && preferredSkillCategory === 'rogue';
      case 'lore_exploration':
        return activeTab === 'skills' && preferredSkillCategory === 'social';
      case 'science_medicine':
        return activeTab === 'skills' && preferredSkillCategory === 'support';
      case 'combat_training':
        return activeTab === 'combat' && preferredCombatMode === 'training';
      case 'hunting_grounds':
        return activeTab === 'combat' && preferredCombatMode === 'hunting';
      case 'dungeons':
        return activeTab === 'combat' && preferredCombatMode === 'dungeons';
      case 'infinite_dungeon':
        return activeTab === 'combat' && preferredCombatMode === 'infinite';
      case 'raids':
        return activeTab === 'combat' && preferredCombatMode === 'raids';
      default:
        return false;
    }
  };

  const activeSidebarRoute: SidebarRouteId | null = (() => {
    if (overflowRoute !== null) {
      return overflowRoute === 'settings' ? null : overflowRoute;
    }
    if (activeTab === 'character') return 'character';
    if (activeTab === 'workshop') return 'workshop';
    if (activeTab === 'inventory') {
      if (invSubTab === 'bank') return 'bank';
      if (invSubTab === 'shop') return 'shop';
      return 'inventory';
    }
    if (activeTab === 'skills') {
      if (preferredSkillCategory === 'magic') return 'magic';
      if (preferredSkillCategory === 'rogue') return 'guile_trade';
      if (preferredSkillCategory === 'social') return 'lore_exploration';
      if (preferredSkillCategory === 'support') return 'science_medicine';
      return 'gathering';
    }
    if (activeTab === 'combat') {
      if (preferredCombatMode === 'training') return 'combat_training';
      if (preferredCombatMode === 'dungeons') return 'dungeons';
      if (preferredCombatMode === 'infinite') return 'infinite_dungeon';
      if (preferredCombatMode === 'raids') return 'raids';
      return 'hunting_grounds';
    }
    return null;
  })();

  const activeParty = saveState.account.partyState;
  const activeTaskProgressPct = useMemo(() => {
    if (activeChar.activeTask.kind === 'skill' && activeChar.activeTask.targetId) {
      const act = contentRegistry.actions.get(activeChar.activeTask.targetId);
      const dur = Math.max(10, act?.durationTicks ?? 30);
      return Math.min(100, Math.round(((activeChar.activeTask.progressTicks % dur) / dur) * 100));
    }
    if (activeChar.activeTask.kind === 'craft' && activeChar.activeTask.targetId) {
      const rec = contentRegistry.recipes.get(activeChar.activeTask.targetId);
      const dur = Math.max(10, rec?.durationTicks ?? 30);
      return Math.min(100, Math.round(((activeChar.activeTask.progressTicks % dur) / dur) * 100));
    }
    if (activeChar.combatState) {
      const { enemyHp, enemyMaxHp } = activeChar.combatState;
      return Math.max(0, Math.min(100, Math.round(((enemyMaxHp - enemyHp) / Math.max(1, enemyMaxHp)) * 100)));
    }
    return 0;
  }, [activeChar.activeTask, activeChar.combatState]);

  return (
    <>
      {/* Hidden SVG Colorblind Filter Definitions (M11 Accessibility) */}
      <svg aria-hidden="true" className="sr-only" width="0" height="0">
        <defs>
          <filter id="cb-filter-protanopia">
            <feColorMatrix
              type="matrix"
              values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id="cb-filter-deuteranopia">
            <feColorMatrix
              type="matrix"
              values="0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id="cb-filter-tritanopia">
            <feColorMatrix
              type="matrix"
              values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>

      <div
        id="runewild-app-shell"
        data-density={saveState.settings.compactDensity ? 'compact' : 'comfortable'}
        className={`min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row ${
          saveState.settings.compactDensity ? 'text-[13px]' : ''
        }`}
      >
        {/* Widescreen Desktop Navigation Sidebar (>= 1024px) */}
        <aside
          aria-label="Desktop Navigation"
          className="hidden lg:flex lg:flex-col lg:w-68 lg:shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] sticky top-0 h-screen overflow-y-auto"
        >
          {/* Brand, Theme Toggle & Settings Cog Header */}
          <div className="p-4 border-b border-[var(--border-hairline)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AssetCrest
                  imageKey={classDef?.imageKey ?? 'race_valeri'}
                  alt="Runewild"
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0">
                  <div className="font-display text-base font-bold tracking-wide text-[var(--accent-gold)]">
                    {contentRegistry.strings.t('ui.brand.title')}
                  </div>
                  <div className="text-xs font-semibold truncate">{activeChar.name}</div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  onClick={handleToggleTheme}
                  className="min-h-[36px] min-w-[36px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  data-testid="header-settings-cog-btn"
                  aria-label="Open Settings"
                  title="Settings"
                  onClick={() => selectOverflowRoute('settings')}
                  className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center transition-colors ${
                    overflowRoute === 'settings'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SettingsIcon className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs space-y-1">
              <div className="text-[var(--text-secondary)] truncate">
                {raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId}{' '}
                {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} ·{' '}
                {regionDisplayName}
              </div>
              <div className="flex items-center justify-between font-mono-num pt-0.5">
                <span className="text-emerald-400 font-semibold">
                  HP {activeChar.hp}/{activeChar.maxHp}
                </span>
                <span
                  title={`Carried: ${formatExactNumber(activeChar.carriedGold)}g · Bank: ${formatExactNumber(saveState.account.currencies.gold ?? 0)}g`}
                  className="text-[var(--accent-gold)] font-bold flex items-center gap-1"
                >
                  <Coins className="h-3.5 w-3.5" />
                  {formatCompactNumber(totalGold)}g
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono-num text-[var(--text-secondary)]">
                <span>Acc Lv {saveState.account.accountLevel}</span>
                <span>· WT {saveState.account.activeWorldTier}</span>
                {(saveState.account.currencies.resonance ?? 0) > 0 && (
                  <span className="text-cyan-300">· {saveState.account.currencies.resonance} Res</span>
                )}
                {(saveState.account.currencies.relic_shards ?? 0) > 0 && (
                  <span className="text-violet-300">· {saveState.account.currencies.relic_shards} Shards</span>
                )}
                {saveState.account.legacyPoints > 0 && (
                  <span className="text-amber-300">· {saveState.account.legacyPoints} LP</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[var(--border-hairline)]/60">
                <button
                  type="button"
                  onClick={() => setShowCharSwitcher(true)}
                  aria-label="Quick Character Switcher"
                  className="flex-1 min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold flex items-center justify-center gap-1.5 hover:border-[var(--accent-gold)]"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  Swap ({Object.keys(saveState.characters).length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  aria-label="Create New Character"
                  title="Create New Character"
                  className="min-h-[30px] px-2 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-[11px] font-bold flex items-center gap-1 hover:bg-[var(--accent-gold)]/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
              </div>
            </div>

            {/* Persistent Live Activity Card with Progress Bar, Passives Jump & Party Status */}
            {(() => {
              const tracker = getActiveTaskTrackerInfo(activeChar);
              const activePassivesCount = activeChar.passiveSlots.filter((s) =>
                Boolean(s.passiveId)
              ).length;
              return (
                <div
                  data-testid="sidebar-active-task-tracker"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                      {tracker.headerLabel}
                    </span>
                    <button
                      type="button"
                      data-testid="live-activity-passives-btn"
                      onClick={() => {
                        setOverflowRoute(null);
                        setPreferredWorkshopSubTab('passives');
                        setActiveTab('workshop');
                      }}
                      className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] hover:bg-[var(--accent-gold)]/20"
                    >
                      Passives {activePassivesCount}/{activeChar.unlockedPassiveSlotCount}
                    </button>
                  </div>
                  <div className="text-[11px] font-semibold truncate">{tracker.detailText}</div>
                  {activeChar.activeTask.kind !== 'idle' && (
                    <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent-gold)] transition-all duration-150"
                        style={{ width: `${activeTaskProgressPct}%` }}
                      />
                    </div>
                  )}
                  {activeParty && activeParty.members.length > 1 && (() => {
                    const lsSummary = getLifeskillPartySummary(saveState, activeChar.id);
                    return (
                      <button
                        type="button"
                        data-testid="sidebar-party-live-btn"
                        onClick={() => selectSidebarRoute('party')}
                        className="text-[10px] font-mono-num text-cyan-300 flex items-center gap-1 hover:underline"
                      >
                        <Users className="h-3 w-3 shrink-0" />
                        {lsSummary.isLifeskillMode
                          ? `Lifeskill Party: ${lsSummary.totalActiveCount}/8${lsSummary.mirroredCount > 0 ? ` · ${lsSummary.mirroredCount} mirroring` : ''}`
                          : `Party: ${activeParty.members.length}/8 (${activeParty.mode})`}
                      </button>
                    );
                  })()}
                  {tracker.canCancel && tracker.cancelIntent && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        data-testid="sidebar-active-task-cancel-btn"
                        onClick={() => sendIntent(tracker.cancelIntent!)}
                        className="flex-1 min-h-[28px] px-2 rounded-lg border border-rose-500/45 bg-rose-500/15 text-rose-200 text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-rose-500/25"
                      >
                        <Square className="h-3 w-3" />
                        {tracker.cancelLabel}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Docked Compact Activity Feed directly beneath Active Skill display (zero top layout shift) */}
            <div
              data-testid="sidebar-notification-dock"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 space-y-1.5"
            >
              <div
                data-testid="sidebar-activity-feed"
                className="space-y-1.5"
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Bell className="h-3 w-3 text-[var(--accent-gold)]" />
                    Activity Feed ({notifications.length})
                  </span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      data-testid="sidebar-activity-feed-clear-btn"
                      onClick={() => setNotifications([])}
                      className="text-[10px] text-[var(--accent-gold)] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div className="text-[10px] text-[var(--text-secondary)] italic px-0.5">
                    No recent activity.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
                    {notifications.slice(0, 6).map((item) => (
                      <div
                        key={item.id}
                        className={`rounded-lg border px-2 py-1 text-[10px] leading-snug ${
                          item.tone === 'warn'
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                            : item.tone === 'success'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {item.text}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-Group Sidebar Navigation (Settings lives in Header Cog beside Theme Toggle) */}
          <nav aria-label="Sidebar Groups" className="p-3 space-y-3">
            {SIDEBAR_GROUPS.map((group) => (
              <div
                key={group.id}
                data-testid={`sidebar-group-${group.id}`}
                className="space-y-1"
              >
                <div className="px-2.5 pb-0.5 text-[10px] uppercase tracking-wider font-bold text-[var(--text-secondary)]">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = isSidebarRouteActive(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`sidebar-route-${item.id}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => selectSidebarRoute(item.id)}
                      className={`w-full min-h-[36px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/55 text-[var(--accent-gold)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'lore' && unreadCodexCount > 0 && (
                        <span className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] shrink-0">
                          {unreadCodexCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Desktop Footer Controls & Shortcut Legend */}
          <div className="mt-auto p-3 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsRunning((r) => !r)}
                className="flex-1 min-h-[38px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isRunning ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                title="Toggle Fullscreen"
                onClick={() => void handleToggleFullscreen()}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
            <div className="text-[10px] font-mono-num text-[var(--text-secondary)] text-center">
              Keys: 1-8 Abilities · Space Pause · Esc Close
            </div>
          </div>
        </aside>

        {/* Right Column (Mobile Sticky Top Bar + Scrollable Viewport + Mobile Bottom Nav) */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Compact Sticky Top Bar (Portrait / Tablet; zero-overlap on 360-430px with 44px+ tap targets) */}
          <header className="lg:hidden sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pt-safe px-safe">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <AssetCrest
                  imageKey={classDef?.imageKey ?? 'race_valeri'}
                  alt="Runewild"
                  sizeClass="w-8 h-8 sm:w-9 sm:h-9 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display text-sm sm:text-base font-bold tracking-wide text-[var(--accent-gold)] truncate">
                      {contentRegistry.strings.t('ui.brand.title')}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] truncate hidden sm:inline">
                      · {activeChar.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    <span className="sm:hidden font-semibold text-[var(--text-primary)]">
                      {activeChar.name}
                    </span>
                    <span className="sm:hidden"> · WT{saveState.account.activeWorldTier}</span>
                    <span className="hidden sm:inline">
                      {raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId}{' '}
                      {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} ·{' '}
                      {regionDisplayName}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <div
                  data-testid="mobile-header-gold-badge"
                  title={`Carried: ${formatExactNumber(activeChar.carriedGold)}g · Bank: ${formatExactNumber(saveState.account.currencies.gold ?? 0)}g`}
                  className="flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-1.5 sm:px-2 py-1 text-[11px] sm:text-xs font-mono-num font-bold text-[var(--accent-gold)] max-w-[78px] sm:max-w-none shrink-0"
                >
                  <Coins className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                  <span className="truncate">{formatCompactNumber(totalGold)}g</span>
                </div>

                <button
                  type="button"
                  aria-label="Toggle Alerts Feed"
                  onClick={() => setMobileDockOpen((v) => !v)}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] relative shrink-0"
                >
                  <Bell className="h-4 w-4" />
                  {notifications.length > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[9px] font-bold flex items-center justify-center">
                      {notifications.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-label="Quick Character Switcher"
                  onClick={() => setShowCharSwitcher(true)}
                  className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
                >
                  <Users className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  onClick={handleToggleTheme}
                  className="hidden sm:flex min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                <button
                  type="button"
                  aria-label="Open Settings"
                  onClick={() => selectOverflowRoute('settings')}
                  className={`hidden sm:flex min-h-[44px] min-w-[44px] rounded-xl border items-center justify-center shrink-0 ${
                    overflowRoute === 'settings'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <SettingsIcon className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  data-testid="mobile-menu-drawer-btn"
                  aria-label="Open Navigation Menu"
                  onClick={() => setOverflowSheetOpen(true)}
                  className={`min-h-[44px] min-w-[44px] sm:px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 ${
                    overflowSheetOpen || (overflowRoute !== null && overflowRoute !== 'settings')
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  <Menu className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">Menu</span>
                </button>
              </div>
            </div>

            {mobileDockOpen && (
              <div className="px-3 pb-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] space-y-1.5">
                <div className="flex items-center justify-between pt-2 text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                  <span>Recent Activity Feed</span>
                  <button
                    type="button"
                    onClick={() => setNotifications([])}
                    className="min-h-[36px] px-2 text-[var(--accent-gold)] font-semibold"
                  >
                    Clear
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className="text-xs text-[var(--text-secondary)]">No recent alerts.</div>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto overscroll-contain">
                    {notifications.slice(0, 6).map((item) => (
                      <div key={item.id} className="text-[11px] text-[var(--text-primary)]">
                        • {item.text}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sticky Horizontally Scrollable Quick-Switch Rail on Mobile (Skills & Combat sibling views) */}
            {overflowRoute === null && (activeTab === 'skills' || activeTab === 'combat') && (
              <div
                data-testid={
                  activeTab === 'skills'
                    ? 'mobile-quick-switch-rail-skills'
                    : 'mobile-quick-switch-rail-combat'
                }
                aria-label={activeTab === 'skills' ? 'Skill Categories' : 'Combat Modes'}
                className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none"
              >
                {(activeTab === 'skills' ? MOBILE_LIFESKILL_QUICK_RAIL : MOBILE_COMBAT_QUICK_RAIL).map(
                  (railItem) => {
                    const isRailActive = isSidebarRouteActive(railItem.id);
                    return (
                      <button
                        key={railItem.id}
                        type="button"
                        data-testid={`mobile-rail-${railItem.id}`}
                        aria-current={isRailActive ? 'page' : undefined}
                        onClick={() => selectSidebarRoute(railItem.id)}
                        className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          isRailActive
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {railItem.label}
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </header>

          {/* Main Scrollable Viewport */}
          <main className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-3 sm:px-6 pt-3 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-10 space-y-4">
            {/* Active Seasonal / Holiday World Event Banner */}
            {(saveState.account.eventState?.activeEventIds?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => selectOverflowRoute('endgame')}
                className="w-full text-left rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 flex items-center justify-between gap-2 text-xs hover:border-emerald-400 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" />
                  <span className="font-semibold text-emerald-200 truncate">
                    Active Event:{' '}
                    {(saveState.account.eventState?.activeEventIds ?? [])
                      .map((id) => {
                        const evt = contentRegistry.worldEvents.get(id);
                        return evt ? contentRegistry.strings.t(evt.nameKey) : id;
                      })
                      .join(' · ')}
                  </span>
                </div>
                <span className="text-[11px] font-mono-num text-emerald-300 shrink-0">
                  View Events
                </span>
              </button>
            )}

            {/* Compact Mobile Persistent Active Task / Combat Strip */}
            {(activeChar.activeTask.kind !== 'idle' || activeChar.partyPaused) &&
              (() => {
                const tracker = getActiveTaskTrackerInfo(activeChar);
                return (
                  <div
                    data-testid="mobile-active-task-strip"
                    className="lg:hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-gold)] shrink-0">
                        {tracker.mobileTag}
                      </span>
                      <span className="font-semibold truncate">{tracker.detailText}</span>
                    </div>
                    {tracker.canCancel && tracker.cancelIntent && (
                      <button
                        type="button"
                        onClick={() => sendIntent(tracker.cancelIntent!)}
                        className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-rose-500/45 bg-rose-500/15 text-rose-200 text-xs font-bold shrink-0"
                      >
                        {tracker.mobileCancelLabel}
                      </button>
                    )}
                  </div>
                );
              })()}

            {/* Compact Objective Strip */}
            {trackedQuest.quest && (
              <button
                type="button"
                onClick={() => selectOverflowRoute('quests')}
                className="w-full text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-[var(--accent-gold)]/60 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {trackedQuest.readyToTurnIn ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ScrollText className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                  )}
                  <span className="text-xs font-semibold truncate">
                    {contentRegistry.strings.t(trackedQuest.quest.nameKey)}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)] truncate hidden sm:inline">
                    —{' '}
                    {trackedQuest.status === 'available'
                      ? 'Available to accept'
                      : trackedQuest.readyToTurnIn
                        ? 'Ready to turn in'
                        : trackedQuest.objectives?.[0]
                          ? `${trackedQuest.objectives[0].current}/${trackedQuest.objectives[0].required}`
                          : 'In progress'}
                  </span>
                </div>
                {trackedQuest.objectives && trackedQuest.objectives.length > 0 && (
                  <span className="text-[11px] font-mono-num text-[var(--accent-gold)] shrink-0">
                    {trackedQuest.objectives.filter((o) => o.current >= o.required).length}/
                    {trackedQuest.objectives.length}
                  </span>
                )}
              </button>
            )}

            {/* First-Use Contextual Tip Banner (once per primary feature tab) */}
            {overflowRoute === null &&
              currentPrimaryMeta &&
              saveState.account.hasCompletedFirstRunCreation &&
              settings.onboardingCompleted && (
                <ContextualTipBanner
                  tipId={`tab_${currentPrimaryMeta.id}`}
                  stringKey={currentPrimaryMeta.tipKey}
                  dismissedTipIds={settings.dismissedTipIds}
                  onDismiss={handleDismissTip}
                />
              )}

            {/* Active Route Content (v1.0.3: zero top layout-shifting notification banner — all alerts dock in left sidebar Activity Feed) */}
            {overflowRoute ? (
              <OverflowScreenRenderer
                route={overflowRoute}
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                isDark={isDark}
                onToggleTheme={handleToggleTheme}
                isRunning={isRunning}
                onToggleRunning={() => setIsRunning((r) => !r)}
                saveMeta={saveMeta}
                onManualSave={() => {
                  persistNow(saveStateRef.current);
                  pushNotification('Progress saved locally.', 'success');
                }}
                onExportSave={handleExportSave}
                onImportSave={handleImportSave}
                onReplayOnboarding={() => setOnboardingReplayOpen(true)}
                onStepTicks={handleStepTicks}
                onSimulateOffline={handleSimulateOffline}
                onResetSeed={handleResetSeed}
                onNewSave={handleNewSave}
                eventLog={eventLog}
                onJumpToOutfitter={() => {
                  setOverflowRoute(null);
                  setInvSubTab('shop');
                  setActiveTab('inventory');
                }}
                onJumpToCombat={(regionId) => {
                  if (regionId) setPreferredCombatRegionId(regionId);
                  setPreferredCombatMode('hunting');
                  setOverflowRoute(null);
                  setActiveTab('combat');
                }}
                onGoToQuestTarget={handleGoToQuestTarget}
                codexTarget={codexTarget}
                onOpenInCodex={handleOpenInCodex}
              />
            ) : activeTab === 'skills' ? (
              <SkillsView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                initialSkillId={preferredSkillId}
                lockedCategory={preferredSkillCategory}
                onOpenParty={() => selectSidebarRoute('party')}
                onOpenInCodex={handleOpenInCodex}
                onOpenWorkshopForSkill={(skillId) => {
                  setPreferredWorkshopSkillId(skillId);
                  setPreferredWorkshopSubTab('craft');
                  setOverflowRoute(null);
                  setActiveTab('workshop');
                }}
                onOpenWorkshopPassives={() => {
                  setPreferredWorkshopSubTab('passives');
                  setOverflowRoute(null);
                  setActiveTab('workshop');
                }}
              />
            ) : activeTab === 'combat' ? (
              <CombatView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                initialRegionId={preferredCombatRegionId}
                isolatedMode={preferredCombatMode}
                initialSkillId={preferredSkillId}
                onOpenParty={() => selectSidebarRoute('party')}
                onOpenInCodex={handleOpenInCodex}
                onOpenWorkshopPassives={() => {
                  setPreferredWorkshopSubTab('passives');
                  setOverflowRoute(null);
                  setActiveTab('workshop');
                }}
              />
            ) : activeTab === 'workshop' ? (
              <WorkshopView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                initialStationId={preferredStationId}
                initialSkillId={preferredWorkshopSkillId}
                initialSubTab={preferredWorkshopSubTab}
                onJumpToSkillAction={navigateToSkill}
                onOpenParty={() => selectSidebarRoute('party')}
                onOpenInCodex={handleOpenInCodex}
              />
            ) : activeTab === 'inventory' ? (
              <InventoryBankHubView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                subTab={invSubTab}
                onSubTabChange={setInvSubTab}
                onOpenShop={() => selectSidebarRoute('shop')}
                onOpenInCodex={handleOpenInCodex}
              />
            ) : (
              <CharacterView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                onOpenNewCharacter={() => setShowCreateModal(true)}
                onOpenDeleteCharacter={(char) => setDeleteTargetChar(char)}
                onJumpToQuests={() => selectOverflowRoute('quests')}
                onJumpToFactions={() => selectOverflowRoute('factions')}
                onOpenInCodex={handleOpenInCodex}
              />
            )}
          </main>

          {/* Fixed 5-Tab Portrait Bottom Navigation Bar (Mobile/Tablet only; lg:hidden on Desktop) */}
          <nav
            aria-label="Primary Navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe"
          >
            <div className="max-w-6xl mx-auto grid grid-cols-5">
              {PRIMARY_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = overflowRoute === null && activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectPrimaryTab(tab.id)}
                    className={`min-h-[58px] py-2 px-1 flex flex-col items-center justify-center gap-1 transition-colors ${
                      isActive
                        ? 'text-[var(--accent-gold)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-semibold leading-none">
                      {contentRegistry.strings.t(tab.labelKey)}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>

        {/* Full 4-Group Mobile Navigation Drawer (Parity with Desktop Sidebar) */}
        <OverflowSheetModal
          open={overflowSheetOpen}
          activeRoute={overflowRoute}
          activeSidebarRoute={activeSidebarRoute}
          onSelect={selectOverflowRoute}
          onSelectSidebarRoute={selectSidebarRoute}
          onClose={() => setOverflowSheetOpen(false)}
          onOpenCharSwitcher={() => setShowCharSwitcher(true)}
          onToggleTheme={handleToggleTheme}
          isDark={isDark}
          unreadCodexCount={unreadCodexCount}
          characterSummary={{
            name: activeChar.name,
            subtitle: `${raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId} ${classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} · ${regionDisplayName}`,
            totalChars: Object.keys(saveState.characters).length,
            hpText: `HP ${activeChar.hp}/${activeChar.maxHp}`,
            wtText: `WT${saveState.account.activeWorldTier}`,
            goldText: `${formatCompactNumber(totalGold)}g`,
          }}
        />

        {/* Light 5-Step Onboarding Tour Modal (skippable, replayable from Settings) */}
        <OnboardingTourModal
          isOpen={showOnboardingModal}
          onComplete={handleCompleteOnboarding}
          onTryStepAction={handleOnboardingStepAction}
        />

        {/* Quick Character Switcher Modal (8B) */}
        {showCharSwitcher && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Quick Character Switcher"
          >
            <div className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-[var(--accent-gold)]" />
                  <h2 className="font-display text-base font-bold">
                    Switch Character ({Object.keys(saveState.characters).length})
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close character switcher"
                  onClick={() => setShowCharSwitcher(false)}
                  className="p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {Object.values(saveState.characters).map((ch) => {
                  const isCurrent = ch.id === activeChar.id;
                  const chRace = contentRegistry.races.get(ch.raceId);
                  const chClass = contentRegistry.classes.get(ch.classId);
                  const chClassLv = ch.classLevels[ch.classId]?.level ?? 1;
                  return (
                    <div
                      key={ch.id}
                      className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'border-[var(--accent-gold)]/65 bg-[var(--accent-gold)]/10'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-2">
                          <span>{ch.name}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[var(--accent-gold)]/20 text-[var(--accent-gold)]">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate">
                          {chRace ? contentRegistry.strings.t(chRace.nameKey) : ch.raceId}{' '}
                          {chClass ? contentRegistry.strings.t(chClass.nameKey) : ch.classId} Lv {chClassLv} ·{' '}
                          {ch.activeTask.kind === 'idle' ? 'Idle' : `Active: ${ch.activeTask.kind}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => {
                          sendIntent({ type: 'SWITCH_CHARACTER', characterId: ch.id });
                          setShowCharSwitcher(false);
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 shrink-0"
                      >
                        {isCurrent ? 'Current' : 'Switch'}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => {
                    setShowCharSwitcher(false);
                    setShowCreateModal(true);
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create New Character
                </button>
              </div>
            </div>
          </div>
        )}

        {/* First-Run or New Character Creation Modal */}
        <CharacterCreationModal
          isOpen={needsFirstRunModal || showCreateModal}
          mode={needsFirstRunModal ? 'first_run' : 'create'}
          unlockedClassIds={saveState.account.unlockedClassIds}
          onClose={needsFirstRunModal ? undefined : () => setShowCreateModal(false)}
          sendIntent={sendIntent}
        />

        {/* Delete Character Confirmation Modal */}
        <DeleteCharacterModal
          character={deleteTargetChar}
          totalCharacters={Object.keys(saveState.characters).length}
          onClose={() => setDeleteTargetChar(null)}
          sendIntent={sendIntent}
        />

        {/* NPC Branching Dialogue Modal */}
        <DialogueModal saveState={saveState} activeChar={activeChar} sendIntent={sendIntent} />

        {/* Offline Debrief Modal with One-Tap Recovery Actions */}
        <OfflineSummaryModal
          summary={offlineSummary}
          onDismiss={() => setOfflineSummary(null)}
          onJumpToBank={() => {
            setOverflowRoute(null);
            setActiveTab('inventory');
            setInvSubTab('bank');
          }}
          onOpenWorkshop={() => {
            setOverflowRoute(null);
            setActiveTab('workshop');
          }}
          onRefillFood={() => {
            sendIntent({ type: 'REFILL_FOOD_FROM_BANK' });
            pushNotification('Attempted to pull healing food from Shared Bank.', 'info');
          }}
          onRepairAll={() => {
            sendIntent({ type: 'REPAIR_ALL_GEAR' });
            sendIntent({ type: 'REPAIR_ALL_TOOLS' });
            pushNotification('Repaired worn gear and tools.', 'info');
          }}
        />

        {/* v1.4.0 Desktop Keyboard Shortcuts Help Overlay */}
        <HotkeysHelpModal
          open={showHotkeysModal}
          onClose={() => setShowHotkeysModal(false)}
        />

        {/* v1.4.0 Non-blocking Chunked Offline Catch-Up Progress Indicator */}
        {offlineCatchupPct !== null && (
          <div
            data-testid="offline-catchup-progress"
            className="fixed bottom-4 right-4 z-50 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-4 py-2.5 shadow-xl text-xs font-mono-num tabular-nums flex items-center gap-2.5"
          >
            <span>Catching up offline ticks…</span>
            <span className="font-bold text-[var(--accent-gold)]">{offlineCatchupPct}%</span>
          </div>
        )}

        {/* Subtle Jump-to-Active-Task Pill when viewing another tab */}
        {activeChar.activeTask.kind !== 'idle' &&
          (() => {
            const taskTab: PrimaryTab =
              activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon'
                ? 'combat'
                : activeChar.activeTask.kind === 'craft'
                  ? 'workshop'
                  : 'skills';
            if (!overflowRoute && activeTab === taskTab) return null;
            return (
              <button
                type="button"
                data-testid="jump-to-active-task-pill"
                onClick={() => {
                  setOverflowRoute(null);
                  setActiveTab(taskTab);
                }}
                className="fixed bottom-20 lg:bottom-4 right-3 z-40 px-3 py-1.5 rounded-full border border-[var(--accent-gold)]/55 bg-[var(--bg-surface)]/95 backdrop-blur-sm shadow-lg text-[11px] font-semibold text-[var(--accent-gold)] flex items-center gap-1.5 hover:bg-[var(--bg-elevated)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="max-w-[140px] truncate">
                  {activeChar.activeTask.label ?? activeChar.activeTask.kind}
                </span>
              </button>
            );
          })()}

        {/* 5-Second Undo Toast on Accidental Single Sale / Salvage */}
        {undoToast && (
          <div
            role="status"
            data-testid="undo-disposition-toast"
            className="fixed bottom-24 lg:bottom-14 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-4 py-2.5 shadow-2xl flex items-center gap-3 text-xs"
          >
            <span className="text-[var(--text-primary)]">{undoToast.label}</span>
            <button
              type="button"
              data-testid="undo-disposition-btn"
              onClick={() => {
                sendIntent({
                  type: 'UNDO_LAST_SINGLE_DISPOSITION',
                  item: undoToast.item,
                  goldDelta: undoToast.goldDelta,
                });
                if (undoTimerRef.current !== null) {
                  window.clearTimeout(undoTimerRef.current);
                  undoTimerRef.current = null;
                }
                setUndoToast(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
            >
              Undo
            </button>
          </div>
        )}

        {/* One-Time Migration Overflow Resolution Modal */}
        {showOverflowModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="overflow-modal-title"
          >
            <div className="w-full max-w-xl rounded-2xl border border-amber-500/45 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 id="overflow-modal-title" className="font-display text-base font-bold">
                    Legacy Inventory Compacted into Overflow Stash
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    Carried bags hold {getCharacterMaxInventorySlots(activeChar)} slots.{' '}
                    {saveState.overflowStash.length} overflow stack(s) are safely preserved here
                    until you claim or tidy them.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => sendIntent({ type: 'CLAIM_ALL_OVERFLOW' })}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
                >
                  Claim Available to Bag / Bank
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sendIntent({ type: 'DISMISS_OVERFLOW_MODAL' });
                    setOverflowRoute(null);
                    setActiveTab('inventory');
                    setInvSubTab('bag');
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                >
                  Manage in Inventory
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
