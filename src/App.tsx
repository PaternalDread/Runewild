import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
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
  Shield,
  Sparkles,
  Square,
  Sun,
  Swords,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { playFeedbackForSimEvents, soundEngine, type AmbientContext } from './audio/soundEngine';
import { AssetCrest } from './components/AssetCrest';
import { CharacterCreationModal, DeleteCharacterModal } from './components/CharacterModals';
import { CharacterView } from './components/CharacterView';
import { CombatView } from './components/CombatView';
import { CorruptedSaveRecoveryScreen } from './components/ErrorBoundary';
import { InventoryBankHubView } from './components/InventoryAndBankViews';
import { OfflineSummaryModal } from './components/OfflineSummaryModal';
import { ContextualTipBanner, OnboardingTourModal } from './components/OnboardingTour';
import {
  OverflowScreenRenderer,
  OverflowSheetModal,
  type OverflowRoute,
} from './components/OverflowViews';
import { DialogueModal } from './components/QuestsAndNpcView';
import { SkillsView } from './components/SkillsView';
import { WorkshopView } from './components/WorkshopView';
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
import { BASE_INVENTORY_SLOTS } from './sim/inventoryRules';
import { exportSaveToString, importSaveFromString } from './sim/migrations';
import {
  OFFLINE_MAX_TICKS,
  OFFLINE_MIN_ELAPSED_MS,
  computeOfflineSummary,
} from './sim/offlineSummary';
import type { CodexNavigationTarget } from './components/MasterLoreCodex';
import type { CodexCategoryId } from './content/lore/codexUnified';
import { getRegionById, getRegionDisplayName } from './sim/frontier';
import { getTrackedQuestSummary } from './sim/quests';
import { createInitialSaveState } from './sim/stateFactory';
import { formatCompactNumber, formatExactNumber } from './utils/formatters';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  OfflineSummary,
  SaveState,
  SimEvent,
} from './types/schema';

type PrimaryTab = 'skills' | 'combat' | 'workshop' | 'inventory' | 'character';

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

const SIDEBAR_OVERFLOW_ROUTES: {
  id: OverflowRoute;
  labelKey: string;
  icon: typeof ScrollText;
}[] = [
  { id: 'endgame', labelKey: 'ui.nav.endgame', icon: Sparkles },
  { id: 'quests', labelKey: 'ui.nav.quests', icon: ScrollText },
  { id: 'lore', labelKey: 'ui.nav.lore', icon: BookOpen },
  { id: 'map', labelKey: 'ui.nav.map', icon: Compass },
  { id: 'factions', labelKey: 'ui.nav.factions', icon: Shield },
  { id: 'achievements', labelKey: 'ui.nav.achievements', icon: Trophy },
  { id: 'stats', labelKey: 'ui.nav.stats', icon: BarChart3 },
  { id: 'settings', labelKey: 'ui.nav.settings', icon: SettingsIcon },
];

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

export default function App() {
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
  const [saveMeta, setSaveMeta] = useState<SaveMetaIndex | null>(() =>
    typeof window === 'undefined' ? null : getAtomicSaveMeta(getUnifiedStorage())
  );

  // Navigation state
  const [activeTab, setActiveTab] = useState<PrimaryTab>('skills');
  const [overflowRoute, setOverflowRoute] = useState<OverflowRoute | null>(null);
  const [overflowSheetOpen, setOverflowSheetOpen] = useState(false);
  const [invSubTab, setInvSubTab] = useState<'bag' | 'bank'>('bag');
  const [preferredSkillId, setPreferredSkillId] = useState<ContentId | undefined>(undefined);
  const [preferredStationId, setPreferredStationId] = useState<ContentId | undefined>(undefined);
  const [preferredWorkshopSkillId, setPreferredWorkshopSkillId] = useState<ContentId | undefined>(undefined);
  const [preferredCombatRegionId, setPreferredCombatRegionId] = useState<ContentId | undefined>(undefined);
  const [codexTarget, setCodexTarget] = useState<CodexNavigationTarget | null>(null);

  // Live simulation & UI modals
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [eventLog, setEventLog] = useState<SimEvent[]>([]);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showCharSwitcher, setShowCharSwitcher] = useState<boolean>(false);
  const [deleteTargetChar, setDeleteTargetChar] = useState<CharacterState | null>(null);
  const [onboardingReplayOpen, setOnboardingReplayOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(
    () => initialBootRef.current!.bootNotice
  );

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

  // Auto-dismiss transient toast notifications
  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4400);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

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

  const appendEvents = useCallback((events: SimEvent[]) => {
    if (events.length === 0) return;
    const curSettings = saveStateRef.current.settings;
    playFeedbackForSimEvents(events, curSettings);
    setEventLog((prev) => [...events.slice().reverse(), ...prev].slice(0, 60));

    for (const ev of events) {
      if (ev.type === 'INVENTORY_FULL_BLOCKED') {
        setToastMessage(ev.reason);
      } else if (ev.type === 'SKILL_LEVELED_UP' && curSettings.notifications.levelUp !== false) {
        const sk = contentRegistry.skills.get(ev.skillId);
        setToastMessage(
          `${sk ? contentRegistry.strings.t(sk.nameKey) : ev.skillId} reached Level ${ev.newLevel}!`
        );
      } else if (ev.type === 'PASSIVE_SLOT_UNLOCKED') {
        setToastMessage(
          `Passive Slot ${ev.slotIndex + 1} unlocked${ev.viaGold ? ` (${ev.goldSpent}g)` : ''}!`
        );
      } else if (ev.type === 'PASSIVE_ACTIVITY_UNLOCKED') {
        const p = contentRegistry.passives.get(ev.passiveId);
        setToastMessage(
          `Passive unlocked: ${p ? contentRegistry.strings.t(p.nameKey) : ev.passiveId}`
        );
      } else if (ev.type === 'AUTO_EQUIPPED_GEAR' && ev.slotsChanged.length > 0) {
        setToastMessage(`Auto-equipped upgrades in ${ev.slotsChanged.length} slot(s).`);
      } else if (ev.type === 'BULK_SOLD' && ev.itemCount > 0) {
        setToastMessage(
          `Sold ${formatCompactNumber(ev.itemCount)} items for ${formatCompactNumber(ev.totalGold)}g.`
        );
      } else if (ev.type === 'BULK_SALVAGED' && ev.itemCount > 0) {
        setToastMessage(
          `Salvaged ${formatCompactNumber(ev.itemCount)} items (+${formatCompactNumber(ev.xpGained)} Smithing XP).`
        );
      } else if (ev.type === 'QUEST_COMPLETED' && curSettings.notifications.questComplete !== false) {
        const q = contentRegistry.quests.get(ev.questId);
        setToastMessage(
          `Quest Complete: ${q ? contentRegistry.strings.t(q.nameKey) : ev.questId}`
        );
      } else if (ev.type === 'PLAYER_DIED' && curSettings.notifications.death !== false) {
        setToastMessage(
          ev.severityTier === 'none'
            ? 'Defeated in a Safe Zone — zero penalties applied.'
            : `Defeated (${ev.severityTier} penalty) — lost ${formatCompactNumber(ev.goldLost)}g.`
        );
      } else if (ev.type === 'FRONTIER_REGION_GENERATED') {
        setToastMessage(
          `Surveyed new Frontier territory: ${ev.name} (Ring ${ev.ringDepth}, ${ev.sector.toUpperCase()}).`
        );
      } else if (ev.type === 'FRONTIER_UNLOCKED') {
        setToastMessage('The Procedural Infinite Frontier is now unlocked on the World Map!');
      }
    }
  }, []);

  const sendIntent = useCallback(
    (intent: GameIntent) => {
      const current = saveStateRef.current;
      const result = dispatchIntent(current, intent, contentRegistry);
      if (result.state !== current) {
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

  // PC Keyboard Shortcuts (Esc closes overlays, 1-4 triggers combat abilities, Space toggles pause)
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
        if (overflowSheetOpen) {
          setOverflowSheetOpen(false);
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

      if (anyBlockingModalOpen) return;

      if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        setIsRunning((r) => !r);
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        const ch = activeCharRef.current;
        const abilityId = ch.slottedAbilityIds[idx];
        if (ch.combatState && abilityId) {
          sendIntent({ type: 'TRIGGER_ABILITY', abilityId });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    overflowSheetOpen,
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
      const stepped = advanceState(cur, ticks, contentRegistry, { isOffline: true });
      saveStateRef.current = stepped.state;
      setSaveState(stepped.state);
      appendEvents(stepped.events);
      persistNow(stepped.state);
      setOfflineSummary(
        computeOfflineSummary({
          beforeState: cur,
          afterState: stepped.state,
          events: stepped.events,
          elapsedTicks: ticks,
          elapsedMs: ticks * 100,
          wasCapped48h: ticks >= OFFLINE_MAX_TICKS,
        })
      );
    },
    [appendEvents, persistNow]
  );

  const handleResetSeed = useCallback(() => {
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
    setToastMessage('Simulation reset to clean deterministic seed.');
  }, [persistNow]);

  const handleNewSave = useCallback(() => {
    const fresh = createInitialSaveState({ seed: Date.now() & 0x7fffffff });
    saveStateRef.current = fresh;
    setSaveState(fresh);
    setEventLog([]);
    persistNow(fresh);
    setOverflowRoute(null);
    setActiveTab('skills');
    setToastMessage('Started a new save — create your first character.');
  }, [persistNow]);

  const handleExportSave = useCallback(() => {
    const str = exportSaveToString(saveStateRef.current);
    setToastMessage('Exported RW1 save string.');
    return str;
  }, []);

  const handleImportSave = useCallback(
    (payload: string) => {
      const parsed = importSaveFromString(payload, contentRegistry);
      if (!parsed.ok || !parsed.state) {
        setToastMessage(`Import failed: ${parsed.error ?? 'Invalid save payload'}`);
        return;
      }
      saveStateRef.current = parsed.state;
      setSaveState(parsed.state);
      persistNow(parsed.state);
      setToastMessage('Imported save successfully.');
    },
    [persistNow]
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

  const handleOnboardingStepAction = useCallback(
    (stepIdx: number) => {
      handleCompleteOnboarding();
      if (stepIdx === 0 || stepIdx === 1) {
        setOverflowRoute(null);
        setActiveTab('skills');
        setPreferredSkillId('woodcutting');
        if (stepIdx === 0) {
          sendIntent({
            type: 'START_ACTIVE_TASK',
            kind: 'skill',
            targetId: 'act_chop_birch',
          });
        }
      } else if (stepIdx === 2) {
        setOverflowRoute(null);
        setActiveTab('workshop');
      } else if (stepIdx === 3) {
        setOverflowRoute(null);
        setActiveTab('inventory');
      } else if (stepIdx === 4) {
        sendIntent({ type: 'START_DIALOGUE', npcId: 'npc_class_master' });
      } else if (stepIdx === 5) {
        setOverflowRoute(null);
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

      if (obj.kind === 'gather') {
        const act = contentRegistry.actions
          .all()
          .find((a) => a.outputs.some((out) => out.itemId === obj.targetId));
        if (act) {
          setPreferredSkillId(act.skillId);
        }
        setOverflowRoute(null);
        setActiveTab('skills');
        return;
      }

      if (obj.kind === 'craft') {
        const rec =
          contentRegistry.recipes.get(obj.targetId) ??
          contentRegistry.recipes
            .all()
            .find((r) => r.outputs.some((out) => out.itemId === obj.targetId));
        if (rec?.stationReq?.stationId) {
          setPreferredStationId(rec.stationReq.stationId);
        }
        setOverflowRoute(null);
        setActiveTab('workshop');
        return;
      }

      if (obj.kind === 'kill') {
        const reg = contentRegistry.regions
          .all()
          .find((r) => r.enemyIds.includes(obj.targetId));
        if (reg) {
          setPreferredCombatRegionId(reg.id);
        }
        setOverflowRoute(null);
        setActiveTab('combat');
        return;
      }

      if (obj.kind === 'explore') {
        const dungeon = contentRegistry.dungeons.get(obj.targetId);
        if (dungeon) {
          setPreferredCombatRegionId(dungeon.regionId);
          setOverflowRoute(null);
          setActiveTab('combat');
          return;
        }
        const reg = contentRegistry.regions.get(obj.targetId);
        if (reg) {
          setOverflowRoute('map');
          return;
        }
      }

      if (quest.giverNpcId) {
        sendIntent({ type: 'START_DIALOGUE', npcId: quest.giverNpcId });
      }
    },
    [sendIntent]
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
            setToastMessage(retry.bootNotice);
          }
        }}
        onRecoveredState={(recovered) => {
          saveStateRef.current = recovered;
          setSaveState(recovered);
          setCorruptedSaveError(null);
          setToastMessage('Recovered save from backup slot.');
        }}
        onStartFresh={() => {
          const fresh = createInitialSaveState({ seed: Date.now() & 0x7fffffff });
          saveStateRef.current = fresh;
          setSaveState(fresh);
          setCorruptedSaveError(null);
          setToastMessage('Reset to a fresh Runewild save.');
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
        className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row"
      >
        {/* Widescreen Desktop Navigation Sidebar (>= 1024px) */}
        <aside
          aria-label="Desktop Navigation"
          className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] sticky top-0 h-screen overflow-y-auto"
        >
          {/* Brand & Hero Card */}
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
              <button
                type="button"
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                onClick={handleToggleTheme}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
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

            {/* Persistent Active Task / Combat Status Tracker with Context-Aware Stop/Flee */}
            {(() => {
              const tracker = getActiveTaskTrackerInfo(activeChar);
              return (
                <div
                  data-testid="sidebar-active-task-tracker"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                      {tracker.headerLabel}
                    </span>
                    <span className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                      Passives: {activeChar.passiveSlots.filter((s) => Boolean(s.passiveId)).length}/
                      {activeChar.unlockedPassiveSlotCount}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold truncate">{tracker.detailText}</div>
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
          </div>

          {/* Primary Tabs */}
          <div className="p-3 space-y-1">
            <div className="px-2.5 pb-1 text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
              Core Play
            </div>
            {PRIMARY_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = overflowRoute === null && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => selectPrimaryTab(tab.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/55 text-[var(--accent-gold)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{contentRegistry.strings.t(tab.labelKey)}</span>
                </button>
              );
            })}
          </div>

          {/* World & System Routes */}
          <div className="px-3 pb-3 space-y-1 border-t border-[var(--border-hairline)] pt-3">
            <div className="px-2.5 pb-1 text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
              World &amp; System
            </div>
            {SIDEBAR_OVERFLOW_ROUTES.map((item) => {
              const Icon = item.icon;
              const isActive = overflowRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => selectOverflowRoute(item.id)}
                  className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/55 text-[var(--accent-gold)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{contentRegistry.strings.t(item.labelKey)}</span>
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
              Keys: 1-4 Abilities · Space Pause · Esc Close
            </div>
          </div>
        </aside>

        {/* Right Column (Mobile Sticky Top Bar + Scrollable Viewport + Mobile Bottom Nav) */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Compact Sticky Top Bar (Portrait / Tablet; hidden on widescreen desktop where sidebar leads) */}
          <header className="lg:hidden sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pt-safe">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AssetCrest
                  imageKey={classDef?.imageKey ?? 'race_valeri'}
                  alt="Runewild"
                  sizeClass="w-9 h-9"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm sm:text-base font-bold tracking-wide text-[var(--accent-gold)] shrink-0">
                      {contentRegistry.strings.t('ui.brand.title')}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] truncate hidden sm:inline">
                      · {activeChar.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    <span className="sm:hidden font-semibold text-[var(--text-primary)]">
                      {activeChar.name} ·{' '}
                    </span>
                    {raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId}{' '}
                    {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} ·{' '}
                    {regionDisplayName}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div
                  title={`Carried: ${formatExactNumber(activeChar.carriedGold)}g · Bank: ${formatExactNumber(saveState.account.currencies.gold ?? 0)}g`}
                  className="flex items-center gap-1 text-xs font-mono-num font-bold text-[var(--accent-gold)] px-2"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" />
                  <span>{formatCompactNumber(totalGold)}g</span>
                </div>

                <button
                  type="button"
                  aria-label="Quick Character Switcher"
                  onClick={() => setShowCharSwitcher(true)}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Users className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  onClick={handleToggleTheme}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                <button
                  type="button"
                  aria-label="Open More menu"
                  onClick={() => setOverflowSheetOpen(true)}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                    overflowRoute !== null
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  <Menu className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {contentRegistry.strings.t('ui.nav.more')}
                  </span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Scrollable Viewport */}
          <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 pt-3 pb-28 lg:pb-10 space-y-4">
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
                    className="lg:hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-gold)] mr-1.5">
                        {tracker.mobileTag}
                      </span>
                      <span className="font-semibold truncate">{tracker.detailText}</span>
                    </div>
                    {tracker.canCancel && tracker.cancelIntent && (
                      <button
                        type="button"
                        onClick={() => sendIntent(tracker.cancelIntent!)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-rose-500/45 bg-rose-500/15 text-rose-200 text-[11px] font-bold shrink-0"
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

            {/* Transient Toast Notification */}
            {toastMessage && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] px-4 py-2.5 text-xs flex items-center justify-between gap-3"
              >
                <span>{toastMessage}</span>
                <button
                  type="button"
                  onClick={() => setToastMessage(null)}
                  className="text-[var(--accent-gold)] font-semibold shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Active Route Content */}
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
                  setToastMessage('Progress saved locally.');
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
                  setInvSubTab('bank');
                  setActiveTab('inventory');
                }}
                onJumpToCombat={(regionId) => {
                  if (regionId) setPreferredCombatRegionId(regionId);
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
                onOpenInCodex={handleOpenInCodex}
                onOpenWorkshopForSkill={(skillId) => {
                  setPreferredWorkshopSkillId(skillId);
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
                onOpenInCodex={handleOpenInCodex}
              />
            ) : activeTab === 'workshop' ? (
              <WorkshopView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                initialStationId={preferredStationId}
                initialSkillId={preferredWorkshopSkillId}
                onJumpToSkillAction={(skillId) => {
                  setPreferredSkillId(skillId);
                  setActiveTab('skills');
                }}
                onOpenInCodex={handleOpenInCodex}
              />
            ) : activeTab === 'inventory' ? (
              <InventoryBankHubView
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                subTab={invSubTab}
                onSubTabChange={setInvSubTab}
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

        {/* Overflow Bottom Sheet (Mobile/Tablet) */}
        <OverflowSheetModal
          open={overflowSheetOpen}
          activeRoute={overflowRoute}
          onSelect={selectOverflowRoute}
          onClose={() => setOverflowSheetOpen(false)}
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

        {/* Offline Catch-Up Summary Modal */}
        <OfflineSummaryModal summary={offlineSummary} onDismiss={() => setOfflineSummary(null)} />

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
                    Carried bags hold {BASE_INVENTORY_SLOTS} slots. {saveState.overflowStash.length}{' '}
                    overflow stack(s) are safely preserved here until you claim or tidy them.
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
