import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Crown,
  DoorOpen,
  Flame,
  Footprints,
  Heart,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Users,
  Utensils,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import {
  DungeonsAndRaidsBrowser,
  InfiniteDungeonPanel,
} from './CombatV100Panels';
import { SkillsView } from './SkillsView';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import {
  AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL,
  AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL,
  FLEX_ABILITY_UNLOCK_CLASS_LEVEL,
  MAX_COMBAT_LOG_ENTRIES,
  computeCombatDerivedStats,
  dedupeAndCapCombatLog,
  getCombatTriangleModifiers,
  getEffectiveCombatAutoCastMode,
  getMaxUnlockedAutoCastMode,
  isFlexSlotUnlocked,
  sortEnemiesForRegion,
} from '../sim/combat';
import { summarizeEncounterMeter } from '../sim/encounterMeter';
import {
  getSubclassSignaturePassive,
  getSubclassSwapCooldownRemainingTicks,
} from '../sim/subclassPassives';
import {
  getRegionById,
  getRegionDisplayName,
  getStaticHuntingGroundRegions,
  resolveFrontierCombatPool,
} from '../sim/frontier';
import { getAbilityRoleTags } from '../sim/partyCombos';
import { MAX_PARTY_SIZE } from '../sim/party';
import { MAX_SLOTTED_ABILITIES, getRaceClassSynergy } from '../sim/raceClass';
import type {
  CharacterState,
  CombatLogKind,
  ContentId,
  GameIntent,
  SaveState,
} from '../types/schema';

export type CombatModeTab = 'hunting' | 'dungeons' | 'infinite' | 'raids' | 'training';

interface CombatViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  initialRegionId?: ContentId;
  initialMode?: CombatModeTab;
  /** Strictly locks this CombatView to a single standalone sidebar route view. */
  isolatedMode?: CombatModeTab;
  initialSkillId?: ContentId;
  onOpenParty?: () => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
  onOpenWorkshopPassives?: () => void;
}

type LogFilter = 'all' | 'hits' | 'abilities' | 'status' | 'outcomes';

function matchesLogFilter(kind: CombatLogKind, filter: LogFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'hits') return kind === 'hit' || kind === 'miss';
  if (filter === 'abilities') return kind === 'ability';
  if (filter === 'status') return kind === 'status' || kind === 'heal';
  return kind === 'kill' || kind === 'death' || kind === 'loot' || kind === 'dungeon' || kind === 'flee';
}

const COMBAT_VIEW_META: Record<
  CombatModeTab,
  { title: string; subtitle: string; icon: typeof Swords }
> = {
  training: {
    title: 'Combat Training',
    subtitle: 'Train the 24 martial disciplines, tune class ability slots, and configure auto-cast.',
    icon: Sparkles,
  },
  hunting: {
    title: 'Hunting Grounds',
    subtitle: 'Safe zones waive death penalties at reduced rewards; Perilous zones grant full rewards and carry full death risk.',
    icon: Swords,
  },
  dungeons: {
    title: 'Dungeons',
    subtitle: '50 structured dungeons across 10 difficulties with checkpoints, boss mechanics, and scaling rewards.',
    icon: DoorOpen,
  },
  infinite: {
    title: 'Infinite Dungeon',
    subtitle: 'Endless scaling floors with bosses every 5 floors, Resonance, Relic Shards, and Perilous death rules.',
    icon: Flame,
  },
  raids: {
    title: 'Raids',
    subtitle: '4–8 member endgame raid encounters with weekly lockouts, readiness checks, and BiS raid loot.',
    icon: Crown,
  },
};

export function CombatView({
  saveState,
  activeChar,
  sendIntent,
  initialRegionId,
  initialMode,
  isolatedMode,
  initialSkillId,
  onOpenParty,
  onOpenInCodex,
  onOpenWorkshopPassives,
}: CombatViewProps) {
  const huntingGroundRegions = useMemo(() => {
    const base = getStaticHuntingGroundRegions(contentRegistry);
    const frontier = Object.values(saveState.world.generatedFrontierRegions ?? {})
      .sort((a, b) => (a.frontierMeta?.ringDepth ?? 0) - (b.frontierMeta?.ringDepth ?? 0))
      .map((reg) => {
        const pool = resolveFrontierCombatPool(reg, contentRegistry);
        return pool.enemyIds.length > 0 && reg.enemyIds.length === 0
          ? { ...reg, enemyIds: pool.enemyIds }
          : reg;
      });
    return [...base, ...frontier];
  }, [saveState.world.generatedFrontierRegions]);
  const combatMode: CombatModeTab = isolatedMode ?? initialMode ?? 'hunting';
  const [selectedRegionId, setSelectedRegionId] = useState<ContentId>(() => {
    const preferred = initialRegionId || activeChar.currentRegionId;
    if (preferred && huntingGroundRegions.some((r) => r.id === preferred)) {
      return preferred;
    }
    return huntingGroundRegions[0]?.id || 'oakhaven_reach';
  });
  useEffect(() => {
    if (initialRegionId && huntingGroundRegions.some((r) => r.id === initialRegionId)) {
      setSelectedRegionId(initialRegionId);
    }
  }, [initialRegionId, huntingGroundRegions]);
  const ignoreReqs = Boolean(saveState.settings.devCheats?.ignoreRequirements);
  const autoCastMode = getEffectiveCombatAutoCastMode(saveState, activeChar);
  const maxAutoCastMode = getMaxUnlockedAutoCastMode(activeChar, ignoreReqs);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [logExpanded, setLogExpanded] = useState(false);
  const [meterExpanded, setMeterExpanded] = useState(true);
  const [stance, setStance] = useState<'aggressive' | 'balanced' | 'defensive'>('balanced');

  // Reduced-motion guard (settings toggle OR system prefers-reduced-motion)
  const reduceMotion = useMemo(() => {
    if (saveState.settings.reducedMotion) return true;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  }, [saveState.settings.reducedMotion]);

  // Micro-juice: trailing ghost HP bars, 80ms transform/opacity impact pulses, expiring floating numbers
  const inCombatActive =
    (activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon') &&
    Boolean(activeChar.combatState);
  const isRespawning =
    inCombatActive &&
    (activeChar.activeTask.respawnTicksRemaining ?? 0) > 0 &&
    !activeChar.combatState?.dungeonRun &&
    !activeChar.combatState?.infiniteDungeonRun;
  const activeEnemyId = activeChar.combatState?.enemyId ?? null;
  const simSpeed = saveState.settings.simSpeedMultiplier ?? 1;
  const floaterTtlMs = simSpeed >= 10 ? 450 : 950;
  const allowPopups = !reduceMotion && inCombatActive && !isRespawning;

  const liveEnemyHp = activeChar.combatState?.enemyHp ?? 0;
  const liveEnemyMaxHp = Math.max(1, activeChar.combatState?.enemyMaxHp ?? 1);
  const livePlayerHp = activeChar.hp;
  const livePlayerMaxHp = Math.max(1, activeChar.maxHp);
  const primaryResourceId = contentRegistry.classes.get(activeChar.classId)?.resources[0];
  const primaryResourceMax = primaryResourceId
    ? (contentRegistry.resources.get(primaryResourceId)?.maxBase ?? 100)
    : 100;
  const primaryResourceCur = primaryResourceId ? (activeChar.resources[primaryResourceId] ?? 0) : 0;
  const isPrimaryOvercapped = primaryResourceId ? primaryResourceCur >= primaryResourceMax : false;

  const [enemyGhostHp, setEnemyGhostHp] = useState<number>(liveEnemyHp);
  const [playerGhostHp, setPlayerGhostHp] = useState<number>(livePlayerHp);
  const [enemyPulse, setEnemyPulse] = useState<boolean>(false);
  const [playerPulse, setPlayerPulse] = useState<boolean>(false);
  const [floaters, setFloaters] = useState<
    { id: number; target: 'player' | 'enemy'; text: string; tone: 'dmg' | 'heal' | 'overcap'; expiresAtMs: number }[]
  >([]);
  const prevEnemyHpRef = useRef<number>(liveEnemyHp);
  const prevPlayerHpRef = useRef<number>(livePlayerHp);
  const prevEnemyIdRef = useRef<string | null>(activeEnemyId);
  const prevCharIdRef = useRef<string>(activeChar.id);
  const prevOvercapRef = useRef<boolean>(false);
  const floaterSeqRef = useRef<number>(1);

  // Immediately clear stale popups on combat end, respawn ("Searching for next enemy..."), enemy swap, or character switch
  useEffect(() => {
    if (!inCombatActive || isRespawning) {
      setFloaters([]);
      setEnemyPulse(false);
      setPlayerPulse(false);
      setEnemyGhostHp(liveEnemyHp);
      setPlayerGhostHp(livePlayerHp);
      prevEnemyHpRef.current = liveEnemyHp;
      prevPlayerHpRef.current = livePlayerHp;
      prevOvercapRef.current = false;
      prevEnemyIdRef.current = activeEnemyId;
      prevCharIdRef.current = activeChar.id;
      return;
    }
    if (prevEnemyIdRef.current !== activeEnemyId || prevCharIdRef.current !== activeChar.id) {
      setFloaters([]);
      setEnemyPulse(false);
      setPlayerPulse(false);
      setEnemyGhostHp(liveEnemyHp);
      setPlayerGhostHp(livePlayerHp);
      prevEnemyHpRef.current = liveEnemyHp;
      prevPlayerHpRef.current = livePlayerHp;
      prevOvercapRef.current = false;
      prevEnemyIdRef.current = activeEnemyId;
      prevCharIdRef.current = activeChar.id;
    }
  }, [inCombatActive, isRespawning, activeEnemyId, activeChar.id, liveEnemyHp, livePlayerHp]);

  // Dedicated TTL auto-pruning loop so consecutive hits never cancel earlier expiration timers
  useEffect(() => {
    if (floaters.length === 0) return undefined;
    const pruneTimer = setInterval(() => {
      const now = Date.now();
      setFloaters((prev) => {
        const next = prev.filter((x) => x.expiresAtMs > now);
        return next.length === prev.length ? prev : next;
      });
    }, 120);
    return () => clearInterval(pruneTimer);
  }, [floaters.length]);

  useEffect(() => {
    const prev = prevEnemyHpRef.current;
    prevEnemyHpRef.current = liveEnemyHp;
    if (allowPopups && liveEnemyHp < prev && prev - liveEnemyHp > 0 && liveEnemyHp >= 0) {
      const delta = prev - liveEnemyHp;
      setEnemyPulse(true);
      const pulseTimer = setTimeout(() => setEnemyPulse(false), 80);
      const id = floaterSeqRef.current++;
      const expiresAtMs = Date.now() + floaterTtlMs;
      setFloaters((f) => [
        ...f.filter((x) => x.expiresAtMs > Date.now()).slice(-5),
        { id, target: 'enemy', text: `-${delta}`, tone: 'dmg', expiresAtMs },
      ]);
      const ghostTimer = setTimeout(() => setEnemyGhostHp(liveEnemyHp), 280);
      return () => {
        clearTimeout(pulseTimer);
        clearTimeout(ghostTimer);
      };
    }
    setEnemyGhostHp(liveEnemyHp);
    return undefined;
  }, [liveEnemyHp, liveEnemyMaxHp, allowPopups, floaterTtlMs]);

  useEffect(() => {
    const prev = prevPlayerHpRef.current;
    prevPlayerHpRef.current = livePlayerHp;
    if (allowPopups && livePlayerHp !== prev) {
      const delta = livePlayerHp - prev;
      if (delta < 0) {
        setPlayerPulse(true);
        const pulseTimer = setTimeout(() => setPlayerPulse(false), 80);
        const id = floaterSeqRef.current++;
        const expiresAtMs = Date.now() + floaterTtlMs;
        setFloaters((f) => [
          ...f.filter((x) => x.expiresAtMs > Date.now()).slice(-5),
          { id, target: 'player', text: `${delta}`, tone: 'dmg', expiresAtMs },
        ]);
        const ghostTimer = setTimeout(() => setPlayerGhostHp(livePlayerHp), 280);
        return () => {
          clearTimeout(pulseTimer);
          clearTimeout(ghostTimer);
        };
      }
      if (delta > 0) {
        const id = floaterSeqRef.current++;
        const expiresAtMs = Date.now() + floaterTtlMs;
        setFloaters((f) => [
          ...f.filter((x) => x.expiresAtMs > Date.now()).slice(-5),
          { id, target: 'player', text: `+${delta}`, tone: 'heal', expiresAtMs },
        ]);
      }
    }
    setPlayerGhostHp(livePlayerHp);
    return undefined;
  }, [livePlayerHp, livePlayerMaxHp, allowPopups, floaterTtlMs]);

  // Subtle one-shot overcap warning popup when primary resource hits max at <= 4x speed
  useEffect(() => {
    const was = prevOvercapRef.current;
    prevOvercapRef.current = isPrimaryOvercapped;
    if (allowPopups && simSpeed < 10 && isPrimaryOvercapped && !was) {
      const id = floaterSeqRef.current++;
      const expiresAtMs = Date.now() + floaterTtlMs;
      setFloaters((f) => [
        ...f.filter((x) => x.expiresAtMs > Date.now()).slice(-5),
        { id, target: 'player', text: 'Overcap!', tone: 'overcap', expiresAtMs },
      ]);
    }
  }, [isPrimaryOvercapped, allowPopups, simSpeed, floaterTtlMs]);

  const activeParty = saveState.account.partyState;
  const activePartyFollowerIds = useMemo(() => {
    if (!activeParty || !activeParty.active || activeParty.leaderId !== activeChar.id) return [];
    return activeParty.members
      .filter((m) => m.characterId !== activeChar.id && !m.standby)
      .map((m) => m.characterId);
  }, [activeParty, activeChar.id]);

  const selectedRegion = useMemo(() => {
    const found =
      huntingGroundRegions.find((r) => r.id === selectedRegionId) ??
      getRegionById(selectedRegionId, saveState.world, contentRegistry) ??
      huntingGroundRegions[0];
    if (found?.frontierMeta) {
      const pool = resolveFrontierCombatPool(found, contentRegistry);
      if (pool.enemyIds.length > 0 && found.enemyIds.length === 0) {
        return { ...found, enemyIds: pool.enemyIds };
      }
    }
    return found;
  }, [huntingGroundRegions, selectedRegionId, saveState.world]);

  const playerStats = useMemo(
    () => computeCombatDerivedStats(activeChar, contentRegistry),
    [activeChar]
  );

  const classDef = contentRegistry.classes.get(activeChar.classId);
  const raceDef = contentRegistry.races.get(activeChar.raceId);
  const currentClassLv = activeChar.classLevels[activeChar.classId]?.level ?? 1;
  const synergy = useMemo(
    () => getRaceClassSynergy(activeChar.raceId, activeChar.classId),
    [activeChar.raceId, activeChar.classId]
  );

  const availableAbilities = useMemo(() => {
    const ids = new Set<ContentId>();
    if (raceDef?.signatureAbilityId) ids.add(raceDef.signatureAbilityId);
    for (const id of classDef?.coreAbilityIds ?? []) ids.add(id);
    for (const sub of classDef?.subclasses ?? []) {
      if (activeChar.subclassId === sub.id) {
        for (const id of sub.abilityIds) ids.add(id);
      }
    }
    return [...ids]
      .map((id) => contentRegistry.abilities.get(id))
      .filter((ab): ab is NonNullable<typeof ab> => !!ab)
      .map((ab) => ({
        ab,
        unlocked: ignoreReqs || currentClassLv >= ab.unlockClassLevel,
      }));
  }, [raceDef, classDef, currentClassLv, activeChar.subclassId, ignoreReqs]);

  const unlockedAbilitiesCount = useMemo(
    () => availableAbilities.filter((entry) => entry.unlocked).length,
    [availableAbilities]
  );

  const inCombat =
    (activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon') &&
    !!activeChar.combatState;
  const cs = activeChar.combatState;
  const currentEnemy = cs ? contentRegistry.enemies.get(cs.enemyId) : undefined;
  const currentDungeon = cs?.dungeonRun
    ? contentRegistry.dungeons.get(cs.dungeonRun.dungeonId)
    : undefined;
  const currentDungeonRoom =
    currentDungeon && cs?.dungeonRun
      ? currentDungeon.rooms[cs.dungeonRun.currentRoomId]
      : undefined;
  const outgoingEdges = useMemo(() => {
    if (!currentDungeon || !cs?.dungeonRun?.awaitingBranchChoice) return [];
    return currentDungeon.edges.filter(
      (e) => e.fromRoomId === cs.dungeonRun!.currentRoomId
    );
  }, [currentDungeon, cs?.dungeonRun]);

  const isIronbound = activeChar.raceId === 'ironbound';
  const firstFood = activeChar.inventory.find((inst) => {
    const def = contentRegistry.items.get(inst.itemId);
    if (!def) return false;
    if (isIronbound) {
      const mat = def.materialId ? contentRegistry.materials.get(def.materialId) : undefined;
      return (
        (mat?.ladder === 'metal' || mat?.ladder === 'stone') &&
        (def.kind === 'refined' || def.kind === 'raw')
      );
    }
    return def.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
  });
  const firstFoodDef = firstFood ? contentRegistry.items.get(firstFood.itemId) : undefined;

  const dedupedSummaryLog = useMemo(
    () => dedupeAndCapCombatLog(cs?.summaryLog ?? [], MAX_COMBAT_LOG_ENTRIES),
    [cs?.summaryLog]
  );
  const visibleSummaryLog = useMemo(
    () => dedupedSummaryLog.filter((e) => matchesLogFilter(e.kind, logFilter)),
    [dedupedSummaryLog, logFilter]
  );

  const combatSkills = ['attack', 'strength', 'defense', 'constitution'] as const;
  const viewMeta = COMBAT_VIEW_META[combatMode];
  const ViewIcon = viewMeta.icon;
  const activePartySize = activeParty && activeParty.active ? activeParty.members.length : 1;
  const partyRoleBadge = useMemo(() => {
    if (!activeParty || !activeParty.active || activeParty.members.length <= 1) {
      return `Solo (1/${MAX_PARTY_SIZE})`;
    }
    const counts = { tank: 0, healer: 0, dps: 0, support: 0, hybrid: 0 };
    for (const m of activeParty.members) {
      if (m.standby) continue;
      counts[m.role] = (counts[m.role] ?? 0) + 1;
    }
    const parts: string[] = [];
    if (counts.tank) parts.push(`${counts.tank}T`);
    if (counts.healer) parts.push(`${counts.healer}H`);
    if (counts.dps) parts.push(`${counts.dps}D`);
    if (counts.support) parts.push(`${counts.support}S`);
    if (counts.hybrid) parts.push(`${counts.hybrid}Hy`);
    return `Party ${activePartySize}/${MAX_PARTY_SIZE}${parts.length > 0 ? ` · ${parts.join(' ')}` : ''} · ${activeParty.mode}`;
  }, [activeParty, activePartySize]);

  const isInfiniteCombat = Boolean(inCombat && cs?.infiniteDungeonRun);
  const isRaidCombat = Boolean(inCombat && cs?.dungeonRun && currentDungeon?.isRaid && !cs.infiniteDungeonRun);
  const isDungeonCombat = Boolean(inCombat && cs?.dungeonRun && !currentDungeon?.isRaid && !cs.infiniteDungeonRun);
  const isHuntingCombat = Boolean(inCombat && !cs?.dungeonRun && !cs?.infiniteDungeonRun);

  const showActiveArenaHere =
    (combatMode === 'hunting' && isHuntingCombat) ||
    (combatMode === 'dungeons' && isDungeonCombat) ||
    (combatMode === 'infinite' && isInfiniteCombat) ||
    (combatMode === 'raids' && isRaidCombat);

  return (
    <div className="space-y-6" data-testid={`combat-view-${combatMode}`}>
      {/* Dedicated Standalone Route Header + Compact Party Status/Jump Chip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ViewIcon className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold leading-tight">{viewMeta.title}</h1>
            <p className="text-xs text-[var(--text-secondary)]">{viewMeta.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          data-testid="combat-party-status-chip"
          onClick={() => onOpenParty?.()}
          className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-mono-num font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)]/60 inline-flex items-center gap-1.5 transition-colors"
        >
          <Users className="h-3.5 w-3.5 text-[var(--accent-gold)] shrink-0" />
          <span>{partyRoleBadge}</span>
          <span className="text-[var(--accent-gold)] font-bold">· Open Party</span>
        </button>
      </div>

      {/* Combat Stats, Auto-Cast & 4-Slot Ability Loadout (shown on Combat Training & Hunting Grounds) */}
      {(combatMode === 'training' || combatMode === 'hunting') && (
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Combat Readiness &amp; Triangle ({playerStats.combatStyle.toUpperCase()})
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Melee &gt; Ranged &gt; Magic &gt; Melee (+25% dmg / +15% acc)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num">
            <span className="text-[var(--text-secondary)]">Auto-Cast:</span>
            {(
              [
                { mode: 'manual' as const, label: 'Manual', locked: false, req: 1 },
                {
                  mode: 'basic' as const,
                  label: `Basic Auto`,
                  locked: maxAutoCastMode === 'manual',
                  req: AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL,
                },
                {
                  mode: 'full' as const,
                  label: `Full Auto`,
                  locked: maxAutoCastMode !== 'full',
                  req: AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.mode}
                type="button"
                disabled={opt.locked}
                title={
                  opt.locked
                    ? `Requires Class Level ${opt.req} to unlock ${opt.label}`
                    : opt.mode === 'manual'
                      ? 'Basic auto-attack runs automatically; cast active abilities manually'
                      : opt.mode === 'basic'
                        ? `Casts ready slotted abilities in order (Slot 1 -> ${MAX_SLOTTED_ABILITIES})`
                        : 'Smart priority auto-cast (Heals/Shields when low HP, buffs, then damage)'
                }
                onClick={() =>
                  sendIntent({
                    type: 'SET_COMBAT_AUTO_CAST_MODE',
                    mode: opt.mode,
                  })
                }
                className={`min-h-[36px] px-2.5 rounded-lg border font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  autoCastMode === opt.mode
                    ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-300'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
                {opt.locked ? ` (Lv ${opt.req})` : ''}
              </button>
            ))}
            <span className="text-[var(--text-secondary)] ml-1">Auto-Eat:</span>
            {([25, 40, 55, 70] as const).map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'UPDATE_SETTINGS',
                    patch: { autoEatThresholdPct: pct },
                  })
                }
                className={`min-h-[36px] px-2.5 rounded-lg border font-semibold ${
                  saveState.settings.autoEatThresholdPct === pct
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
            {synergy && (
              <span
                title={synergy.summary}
                className="px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]"
              >
                {synergy.title}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              Class Lv {activeChar.classLevels[activeChar.classId]?.level ?? 1}
              {activeChar.subclassId ? ` (${activeChar.subclassId.replace('subclass_', '')})` : ''}
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              Power {playerStats.effectiveAttackPower} · Def {playerStats.effectiveDefenseRating}
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              Atk {playerStats.attackIntervalTicks / 10}s · Crit{' '}
              {playerStats.critChancePct.toFixed(1)}% · Block {playerStats.blockPct}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {combatSkills.map((sk) => {
            const prog = activeChar.skills[sk] ?? { level: 1, xp: 0 };
            return (
              <div
                key={sk}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between"
              >
                <span className="text-xs font-semibold capitalize">{sk}</span>
                <span className="text-xs font-mono-num text-[var(--accent-gold)]">
                  Lv {prog.level}
                </span>
              </div>
            );
          })}
        </div>

        {/* Pre-combat 8-Slot Ability Loadout Customizer */}
        {!inCombat && (
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Ability Loadout ({MAX_SLOTTED_ABILITIES} Active Slots · {unlockedAbilitiesCount}/{availableAbilities.length} Unlocked)
              </span>
              <span className="text-[10px] font-mono-num">
                Selecting an already-slotted ability swaps slots cleanly
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {Array.from({ length: MAX_SLOTTED_ABILITIES }, (_, slotIdx) => slotIdx).map((slotIdx) => {
                const abId = activeChar.slottedAbilityIds[slotIdx] ?? null;
                return (
                  <label
                    key={slotIdx}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-mono-num shrink-0">
                      Slot {slotIdx + 1}
                    </span>
                    <select
                      aria-label={`Select ability for slot ${slotIdx + 1}`}
                      value={abId ?? ''}
                      onChange={(e) =>
                        sendIntent({
                          type: 'SET_SLOTTED_ABILITY',
                          slotIndex: slotIdx,
                          abilityId: e.target.value || null,
                        })
                      }
                      className="min-w-0 flex-1 text-[11px] rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-1"
                    >
                      <option value="">Empty</option>
                      {availableAbilities.map(({ ab: opt, unlocked }) => (
                        <option key={opt.id} value={opt.id} disabled={!unlocked}>
                          {contentRegistry.strings.t(opt.nameKey)}
                          {!unlocked ? ` (Unlocks Class Lv ${opt.unlockClassLevel})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            {/* v1.2.0 Flex Cross-Class Ability Slot */}
            {(() => {
              const flexUnlocked = isFlexSlotUnlocked(activeChar, saveState.account);
              const crossClassOptions = contentRegistry.abilities
                .all()
                .filter(
                  (ab) =>
                    !activeChar.slottedAbilityIds.includes(ab.id) &&
                    !contentRegistry.races.all().some((r) => r.signatureAbilityId === ab.id)
                )
                .slice(0, 60);
              return (
                <label
                  data-testid="flex-ability-slot"
                  className="rounded-xl border border-violet-500/40 bg-violet-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="text-[11px] font-bold text-violet-200 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-violet-300 shrink-0" />
                    Flex Cross-Class Slot
                    {!flexUnlocked && (
                      <span className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                        (Unlocks Class Lv {FLEX_ABILITY_UNLOCK_CLASS_LEVEL} / WT2+ / P1+)
                      </span>
                    )}
                  </span>
                  <select
                    aria-label="Select Flex cross-class ability"
                    disabled={!flexUnlocked}
                    value={activeChar.flexAbilityId ?? ''}
                    onChange={(e) =>
                      sendIntent({
                        type: 'SET_FLEX_ABILITY',
                        abilityId: e.target.value || null,
                      })
                    }
                    className="min-w-[180px] text-[11px] rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 disabled:opacity-50"
                  >
                    <option value="">Empty</option>
                    {crossClassOptions.map((ab) => (
                      <option key={ab.id} value={ab.id}>
                        {contentRegistry.strings.t(ab.nameKey)}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })()}
            {/* Ability Pool Quick-Assign Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
              {availableAbilities.map(({ ab, unlocked }) => {
                const slottedIdx = activeChar.slottedAbilityIds.indexOf(ab.id);
                const nextEmpty = Array.from(
                  { length: MAX_SLOTTED_ABILITIES },
                  (_, idx) => idx
                ).find((idx) => !activeChar.slottedAbilityIds[idx]);
                const roleTags = getAbilityRoleTags(ab);
                return (
                  <div
                    key={ab.id}
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                      slottedIdx >= 0
                        ? 'border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10'
                        : unlocked
                          ? 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 opacity-60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {contentRegistry.strings.t(ab.nameKey)}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)] font-mono-num">
                        {unlocked
                          ? slottedIdx >= 0
                            ? `In Slot ${slottedIdx + 1}`
                            : `CD ${(ab.cooldownTicks / 10).toFixed(0)}s`
                          : `Class Lv ${ab.unlockClassLevel}`}
                        {roleTags.length > 0 ? ` · ${roleTags.join('/')}` : ''}
                      </div>
                    </div>
                    {unlocked && slottedIdx < 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          sendIntent({
                            type: 'SET_SLOTTED_ABILITY',
                            slotIndex: nextEmpty ?? MAX_SLOTTED_ABILITIES - 1,
                            abilityId: ab.id,
                          })
                        }
                        className="px-2 py-1 rounded border border-[var(--accent-gold)]/45 text-[10px] font-bold text-[var(--accent-gold)] hover:bg-[var(--accent-gold)]/15 shrink-0"
                      >
                        Slot
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
      )}

      {/* COMBAT TRAINING (Isolated): 24 Combat Skills Only */}
      {combatMode === 'training' && (
        <SkillsView
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          lockedCategory="combat"
          initialSkillId={initialSkillId}
          onOpenInCodex={onOpenInCodex}
          onOpenWorkshopPassives={onOpenWorkshopPassives}
        />
      )}

      {/* Active Combat Arena (rendered strictly inside its owning route: hunting / dungeons / infinite / raids) */}
      {showActiveArenaHere && cs && currentEnemy && (
        <section className="rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[var(--accent-gold)] font-semibold">
                {cs.infiniteDungeonRun
                  ? `Infinite Dungeon Floor ${cs.infiniteDungeonRun.floor}${
                      cs.infiniteDungeonRun.isBossFloor ? ' (BOSS)' : ''
                    } · Progress ${cs.infiniteDungeonRun.killsOnFloor}/${cs.infiniteDungeonRun.killsRequired} · WT ${
                      saveState.account.activeWorldTier
                    }`
                  : cs.dungeonRun
                    ? `${contentRegistry.strings.t(currentDungeon?.nameKey ?? cs.dungeonRun.dungeonId)} · ${
                        currentDungeonRoom
                          ? contentRegistry.strings.t(currentDungeonRoom.nameKey)
                          : cs.dungeonRun.currentRoomId
                      }`
                    : `Hunting in ${
                        (() => {
                          const reg = getRegionById(cs.regionId, saveState.world, contentRegistry);
                          return reg ? getRegionDisplayName(reg, contentRegistry) : cs.regionId;
                        })()
                      } · WT ${saveState.account.activeWorldTier}`}
              </span>
              <h3 className="font-display text-lg font-bold">
                Battle vs {contentRegistry.strings.t(currentEnemy.nameKey)}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'TOGGLE_AUTO_ATTACK',
                    enabled: !cs.autoAttackEnabled,
                  })
                }
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border ${
                  cs.autoAttackEnabled
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Auto-Attack: {cs.autoAttackEnabled ? 'ON' : 'OFF'}
              </button>

              {firstFood && firstFoodDef && (
                <button
                  type="button"
                  disabled={
                    (activeChar.foodCooldownTicks ?? 0) > 0 ||
                    activeChar.hp >= playerStats.maxHp
                  }
                  onClick={() =>
                    sendIntent({ type: 'CONSUME_ITEM', instanceId: firstFood.instanceId })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 hover:border-[var(--accent-gold)]"
                >
                  <Utensils className="h-3.5 w-3.5 text-emerald-400" />
                  {isIronbound ? 'Repair' : 'Eat'} ({firstFood.quantity}×)
                  {(activeChar.foodCooldownTicks ?? 0) > 0
                    ? ` ${(activeChar.foodCooldownTicks! / 10).toFixed(1)}s`
                    : ''}
                </button>
              )}

              <button
                type="button"
                onClick={() => sendIntent({ type: 'FLEE_COMBAT' })}
                className="min-h-[44px] px-3.5 rounded-xl border border-red-500/40 bg-red-500/15 text-red-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Footprints className="h-3.5 w-3.5" />
                Flee
              </button>
            </div>
          </div>

          {/* Dungeon Breadcrumb & Branch Choice */}
          {cs.dungeonRun && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num">
                <DoorOpen className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                <span className="text-[var(--text-secondary)]">Route:</span>
                {cs.dungeonRun.visitedRoomIds.map((rId, idx) => {
                  const rDef = currentDungeon?.rooms[rId];
                  const isCurrent = rId === cs.dungeonRun!.currentRoomId;
                  return (
                    <span
                      key={rId}
                      className={`px-2 py-0.5 rounded border ${
                        isCurrent
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {idx > 0 ? '→ ' : ''}
                      {rDef ? contentRegistry.strings.t(rDef.nameKey) : rId}
                    </span>
                  );
                })}
              </div>

              {cs.dungeonRun.awaitingBranchChoice && outgoingEdges.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                  <div className="text-xs font-bold text-[var(--accent-gold)]">
                    Path Forks Ahead — Choose Your Next Chamber:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {outgoingEdges.map((edge) => {
                      const nextRoom = currentDungeon?.rooms[edge.toRoomId];
                      return (
                        <button
                          key={edge.toRoomId}
                          type="button"
                          onClick={() =>
                            sendIntent({
                              type: 'CHOOSE_DUNGEON_ROOM',
                              roomId: edge.toRoomId,
                            })
                          }
                          className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
                        >
                          {contentRegistry.strings.t(edge.labelKey)} (
                          {nextRoom?.kind ?? 'room'})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Combatants Side-by-Side (NO enemy cooldown/intent telemetry!) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Player Card */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-display text-sm font-bold">{activeChar.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] capitalize">
                    {activeChar.raceId} {activeChar.classId} · {playerStats.combatStyle}
                  </div>
                </div>
                {(() => {
                  const tri = getCombatTriangleModifiers(
                    playerStats.combatStyle,
                    currentEnemy.combatStyle
                  );
                  return (
                    <span
                      className={`text-[11px] font-mono-num px-2 py-0.5 rounded border ${
                        tri.relation === 'advantage'
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : tri.relation === 'disadvantage'
                            ? 'border-red-500/40 bg-red-500/15 text-red-300'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {tri.relation === 'advantage'
                        ? 'Triangle +25%'
                        : tri.relation === 'disadvantage'
                          ? 'Triangle -25%'
                          : 'Neutral'}
                    </span>
                  );
                })()}
                <button
                  type="button"
                  data-testid="combat-stance-pill"
                  onClick={() =>
                    setStance((prev) =>
                      prev === 'balanced'
                        ? 'aggressive'
                        : prev === 'aggressive'
                          ? 'defensive'
                          : 'balanced'
                    )
                  }
                  className={`min-h-[26px] text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full border transition-colors ${
                    stance === 'aggressive'
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : stance === 'defensive'
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)]'
                  }`}
                >
                  {stance === 'aggressive'
                    ? 'Aggressive'
                    : stance === 'defensive'
                      ? 'Defensive'
                      : 'Balanced'}
                </button>
              </div>

              {/* Player HP with trailing ghost bar & floating damage/heal numbers */}
              <div
                className={`relative space-y-1 transition-all duration-[80ms] ${
                  playerPulse ? 'scale-[0.985] opacity-85' : 'scale-100 opacity-100'
                }`}
              >
                {!isRespawning && floaters
                  .filter((f) => f.target === 'player')
                  .map((f, idx) => (
                    <span
                      key={f.id}
                      aria-hidden="true"
                      className={`pointer-events-none absolute right-2 -top-2 z-10 font-mono-num text-xs font-extrabold drop-shadow ${
                        f.tone === 'heal'
                          ? 'text-emerald-300'
                          : f.tone === 'overcap'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                      }`}
                      style={{ transform: `translateY(${-idx * 10}px)` }}
                    >
                      {f.text}
                    </span>
                  ))}
                <div className="flex justify-between text-xs font-mono-num">
                  <span className="flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-rose-400" /> HP
                  </span>
                  <span>
                    {activeChar.hp} / {playerStats.maxHp}
                    {cs.playerShield > 0 ? ` (+${cs.playerShield} Shield)` : ''}
                  </span>
                </div>
                <div className="relative h-2.5 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 w-full bg-rose-200/45 origin-left transition-transform duration-300"
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, Math.max(activeChar.hp, playerGhostHp) / Math.max(1, playerStats.maxHp))
                      )})`,
                    }}
                  />
                  <div
                    className="relative h-full bg-rose-500 origin-left transition-transform duration-100"
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, activeChar.hp / Math.max(1, playerStats.maxHp))
                      )})`,
                    }}
                  />
                </div>
              </div>

              {/* Class Resources */}
              <div className="space-y-1.5">
                {(classDef?.resources ?? []).map((rId) => {
                  const rDef = contentRegistry.resources.get(rId);
                  const maxBase = rDef?.maxBase ?? 100;
                  const cur = activeChar.resources[rId] ?? 0;
                  return (
                    <div key={rId} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
                        <span className="capitalize">
                          {rDef ? contentRegistry.strings.t(rDef.nameKey) : rId}
                        </span>
                        <span>
                          {cur} / {maxBase}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                        <div
                          className="h-full origin-left transition-transform duration-100"
                          style={{
                            transform: `scaleX(${Math.max(0, Math.min(1, cur / maxBase))})`,
                            backgroundColor: rDef?.colorHex ?? '#60A5FA',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Player Active Statuses */}
              {cs.playerStatuses.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {cs.playerStatuses.map((se) => {
                    const sDef = contentRegistry.statusEffects.get(se.statusId);
                    return (
                      <span
                        key={se.statusId}
                        className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      >
                        {sDef ? contentRegistry.strings.t(sDef.nameKey) : se.statusId}
                        {se.stacks > 1 ? ` ×${se.stacks}` : ''} ({(se.remainingTicks / 10).toFixed(1)}s)
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Enemy Card (narrow-screen safe title, ghost HP bar, intent/cast bar & respawn banner) */}
            <div
              className={`relative rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3 transition-all duration-[80ms] ${
                enemyPulse ? 'scale-[0.985] opacity-85' : 'scale-100 opacity-100'
              }`}
            >
              {!isRespawning && floaters
                .filter((f) => f.target === 'enemy')
                .map((f, idx) => (
                  <span
                    key={f.id}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-2 z-10 font-mono-num text-sm font-extrabold text-amber-300 drop-shadow"
                    style={{ transform: `translateY(${-idx * 10}px)` }}
                  >
                    {f.text}
                  </span>
                ))}

              {(activeChar.activeTask.respawnTicksRemaining ?? 0) > 0 &&
              !cs.dungeonRun &&
              !cs.infiniteDungeonRun ? (
                <div
                  data-testid="combat-respawn-banner"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-200">
                    <span>Searching for next enemy...</span>
                    <span className="font-mono-num">
                      {((activeChar.activeTask.respawnTicksRemaining ?? 0) / 10).toFixed(1)}s
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-black/30 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 origin-left transition-transform duration-100"
                      style={{
                        transform: `scaleX(${Math.max(
                          0,
                          Math.min(
                            1,
                            1 -
                              (activeChar.activeTask.respawnTicksRemaining ?? 0) /
                                Math.max(1, activeChar.activeTask.respawnDurationTicks ?? 100)
                          )
                        )})`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Recovery active: HP regen, cooldowns, and auto-eat continue between hunts.
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2.5">
                    <AssetCrest
                      imageKey={currentEnemy.imageKey}
                      alt={contentRegistry.strings.t(currentEnemy.nameKey)}
                      sizeClass="w-11 h-11"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-display text-sm font-bold leading-snug break-words min-w-0">
                          {contentRegistry.strings.t(currentEnemy.nameKey)}
                        </span>
                        <span className="shrink-0 text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                          Lv {currentEnemy.level} · {currentEnemy.combatStyle}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] capitalize flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {currentEnemy.tier}
                          {cs.activeBossPhaseIndex >= 0
                            ? ` · Phase ${cs.activeBossPhaseIndex + 2}`
                            : ''}
                          {` · Defeated: ${saveState.account.codex?.killCounts?.[currentEnemy.id] ?? 0}`}
                        </span>
                        {onOpenInCodex && (
                          <button
                            type="button"
                            onClick={() => onOpenInCodex(currentEnemy.id, 'bestiary')}
                            className="text-[10px] font-semibold text-[var(--accent-gold)] hover:underline inline-flex items-center gap-1 normal-case"
                          >
                            <BookOpen className="h-3 w-3" />
                            Bestiary
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Enemy HP with trailing ghost bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-mono-num">
                      <span className="flex items-center gap-1">
                        <Skull className="h-3.5 w-3.5 text-amber-400" /> Enemy HP
                      </span>
                      <span>
                        {cs.enemyHp} / {cs.enemyMaxHp}
                        {cs.enemyShield > 0 ? ` (+${cs.enemyShield} Shield)` : ''}
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full rounded-full bg-black/25 overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 w-full bg-amber-200/45 origin-left transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(
                            0,
                            Math.min(1, Math.max(cs.enemyHp, enemyGhostHp) / Math.max(1, cs.enemyMaxHp))
                          )})`,
                        }}
                      />
                      <div
                        className="relative h-full bg-amber-500 origin-left transition-transform duration-100"
                        style={{
                          transform: `scaleX(${Math.max(
                            0,
                            Math.min(1, cs.enemyHp / Math.max(1, cs.enemyMaxHp))
                          )})`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Enemy Intent / Cast Bar with Counter Tags */}
                  {(() => {
                    const interval = Math.max(1, currentEnemy.attackIntervalTicks || 24);
                    const pct = Math.max(
                      0,
                      Math.min(100, Math.round((cs.enemyAttackProgressTicks / interval) * 100))
                    );
                    const isCaster =
                      currentEnemy.combatStyle === 'magic' ||
                      currentEnemy.tier === 'boss' ||
                      currentEnemy.tier === 'elite';
                    const intentTag: 'Interruptible' | 'Cleanse' | 'Block' =
                      currentEnemy.combatStyle === 'magic'
                        ? 'Interruptible'
                        : currentEnemy.tier === 'boss'
                          ? 'Cleanse'
                          : 'Block';
                    const intentLabel = isCaster ? 'Channeling Strike' : 'Heavy Attack';
                    const tagCls =
                      intentTag === 'Interruptible'
                        ? 'border-cyan-500/45 bg-cyan-500/12 text-cyan-300'
                        : intentTag === 'Cleanse'
                          ? 'border-violet-500/45 bg-violet-500/12 text-violet-300'
                          : 'border-amber-500/45 bg-amber-500/12 text-amber-300';
                    return (
                      <div
                        data-testid="enemy-intent-bar"
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            Intent: <strong className="text-[var(--text-primary)]">{intentLabel}</strong>
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border font-bold uppercase tracking-wide ${tagCls}`}>
                            {intentTag}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                          <div
                            className="h-full bg-amber-400/90 origin-left transition-transform duration-100"
                            style={{ transform: `scaleX(${pct / 100})` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Enemy Active Statuses */}
                  {cs.enemyStatuses.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {cs.enemyStatuses.map((se) => {
                        const sDef = contentRegistry.statusEffects.get(se.statusId);
                        return (
                          <span
                            key={se.statusId}
                            className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-200"
                          >
                            {sDef ? contentRegistry.strings.t(sDef.nameKey) : se.statusId}
                            {se.stacks > 1 ? ` ×${se.stacks}` : ''} ({(se.remainingTicks / 10).toFixed(1)}s)
                          </span>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Active Party Members Readout (Kept Expanded by Default — Tight 8-Hero Rows + Role/Status Micro-Tags) */}
          {cs.partyMembers && cs.partyMembers.length > 0 && (
            <div
              data-testid="combat-party-roster"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 sm:p-3 space-y-1.5"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)] flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  Active Party ({cs.partyMembers.length + 1} Heroes)
                </span>
                <span className="text-[10px] font-mono-num text-[var(--text-secondary)] normal-case">
                  Stance: {stance}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                {cs.partyMembers.map((pm) => {
                  const mChar = saveState.characters[pm.characterId];
                  const hpPct = Math.max(0, Math.min(100, Math.round((pm.hp / Math.max(1, pm.maxHp)) * 100)));
                  const roleTag = (pm.role ?? 'dps').toUpperCase().slice(0, 4);
                  return (
                    <div
                      key={pm.characterId}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 space-y-1 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="shrink-0 px-1 py-0.25 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[9px] font-mono-num font-bold text-[var(--accent-gold)]">
                            {roleTag}
                          </span>
                          <span className="font-bold truncate">{mChar?.name ?? pm.characterId}</span>
                        </div>
                        <span
                          className={`shrink-0 font-mono-num text-[10px] font-semibold ${
                            pm.alive ? 'text-emerald-300' : 'text-red-400'
                          }`}
                        >
                          {pm.alive ? `${hpPct}%` : 'DOWN'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-black/25 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            pm.alive ? 'bg-emerald-400' : 'bg-red-500/70'
                          }`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 8-Slot Ability Bar + Loadout Customizer */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Active Ability Bar ({MAX_SLOTTED_ABILITIES} Slots)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {Array.from({ length: MAX_SLOTTED_ABILITIES }, (_, slotIdx) => slotIdx).map((slotIdx) => {
                const abId = activeChar.slottedAbilityIds[slotIdx] ?? null;
                const ab = abId ? contentRegistry.abilities.get(abId) : undefined;
                const cdTicks = ab ? cs.abilityCooldowns[ab.id] ?? 0 : 0;
                const hasResources = ab
                  ? ab.resourceCost.every(
                      (c) => (activeChar.resources[c.resourceId] ?? 0) >= c.amount
                    )
                  : false;
                const oncePerCombatUsed =
                  !!ab &&
                  (ab.id === 'ab_valeri_adapt' ||
                    ab.id === 'ab_lumen_lucky_dodge' ||
                    ab.id === 'ab_drakoni_breath_weapon') &&
                  (cs.usedOncePerCombatAbilityIds ?? []).includes(ab.id);
                const oncePerDayUsed =
                  !!ab &&
                  ab.id === 'ab_vaelborn_pact' &&
                  activeChar.pactUsedDay === saveState.world.inWorldDay;
                const canTrigger =
                  !!ab &&
                  cdTicks <= 0 &&
                  hasResources &&
                  !oncePerCombatUsed &&
                  !oncePerDayUsed &&
                  !cs.dungeonRun?.awaitingBranchChoice;

                return (
                  <div
                    key={slotIdx}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-mono-num">
                        Slot {slotIdx + 1}
                      </span>
                      <select
                        aria-label={`Select ability for slot ${slotIdx + 1}`}
                        value={abId ?? ''}
                        onChange={(e) =>
                          sendIntent({
                            type: 'SET_SLOTTED_ABILITY',
                            slotIndex: slotIdx,
                            abilityId: e.target.value || null,
                          })
                        }
                        className="max-w-[140px] text-[10px] rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5"
                      >
                        <option value="">Empty</option>
                        {availableAbilities.map(({ ab: opt, unlocked }) => (
                          <option key={opt.id} value={opt.id} disabled={!unlocked}>
                            {contentRegistry.strings.t(opt.nameKey)}
                            {!unlocked ? ` (Lv ${opt.unlockClassLevel})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {ab ? (
                      <>
                        <div className="text-xs font-bold truncate">
                          {contentRegistry.strings.t(ab.nameKey)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)] line-clamp-2 min-h-[28px]">
                          {contentRegistry.strings.t(ab.descriptionKey)}
                        </div>
                        <button
                          type="button"
                          disabled={!canTrigger}
                          onClick={() =>
                            sendIntent({ type: 'TRIGGER_ABILITY', abilityId: ab.id })
                          }
                          className="w-full min-h-[44px] px-2.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {oncePerCombatUsed
                            ? 'Used (1/Combat)'
                            : oncePerDayUsed
                              ? 'Used (1/Day)'
                              : cdTicks > 0
                                ? `CD ${(cdTicks / 10).toFixed(1)}s`
                                : ab.resourceCost.length > 0
                                  ? `Cast (${ab.resourceCost
                                      .map((c) => `${c.amount} ${c.resourceId}`)
                                      .join(', ')})`
                                  : 'Cast (Free)'}
                        </button>
                      </>
                    ) : (
                      <div className="text-[11px] text-[var(--text-secondary)] py-4 text-center">
                        Empty Slot
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* HUNTING GROUNDS (Isolated): Region Selector & Enemy Hunting Grid ONLY */}
      {combatMode === 'hunting' && !isHuntingCombat && (
        <section
          data-testid="hunting-grounds-panel"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold">
                  {(() => {
                    const frontierCount = Object.keys(saveState.world.generatedFrontierRegions ?? {}).length;
                    const anchorCount = huntingGroundRegions.length - frontierCount;
                    return frontierCount > 0
                      ? `Hunting Grounds (${anchorCount} Anchor Zones + ${frontierCount} Frontier)`
                      : `Hunting Grounds (${anchorCount} Anchor Zones)`;
                  })()}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Select an Anchor or surveyed Frontier zone to hunt enemies and farm drops, XP, and bestiary progress.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" data-testid="hunting-grounds-region-list">
              {huntingGroundRegions.map((reg) => {
                const active = reg.id === selectedRegion?.id;
                const isSafe = reg.safetyProfile === 'safe';
                return (
                  <button
                    key={reg.id}
                    type="button"
                    data-testid={`hunting-region-btn-${reg.id}`}
                    onClick={() => setSelectedRegionId(reg.id)}
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isSafe ? (
                      <Shield className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Flame className="h-3.5 w-3.5 text-amber-400" />
                    )}
                    {getRegionDisplayName(reg, contentRegistry)}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedRegion && (
            <>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-mono-num uppercase text-[10px] font-bold border ${
                      selectedRegion.safetyProfile === 'safe'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-red-500/40 bg-red-500/15 text-red-300'
                    }`}
                  >
                    {selectedRegion.safetyProfile}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    Lv {selectedRegion.levelBand[0]}–{selectedRegion.levelBand[1]} ·{' '}
                    {selectedRegion.safetyProfile === 'safe'
                      ? '0 Death Penalty (Gear/Gold/Levels Protected)'
                      : 'Online allows Catastrophic · Offline caps at Critical'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[var(--accent-gold)]">
                    {selectedRegion.xpMult}x XP · {selectedRegion.lootMult}x Loot
                  </span>
                  {onOpenInCodex && (
                    <button
                      type="button"
                      onClick={() => onOpenInCodex(selectedRegion.id, 'regions_factions')}
                      className="min-h-[26px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[10px] font-semibold inline-flex items-center gap-1"
                    >
                      <BookOpen className="h-3 w-3" />
                      Codex
                    </button>
                  )}
                </div>
              </div>

              {/* Enemies Grid (v1.0.3 sorted by Level asc, Threat Tier, Name) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-testid="hunting-grounds-enemy-grid">
                {sortEnemiesForRegion(
                  selectedRegion.enemyIds
                    .map((id) => contentRegistry.enemies.get(id))
                    .filter((e): e is NonNullable<typeof e> => Boolean(e)),
                  contentRegistry
                ).map((enemy) => {
                  const tri = getCombatTriangleModifiers(
                    playerStats.combatStyle,
                    enemy.combatStyle
                  );
                  return (
                    <div
                      key={enemy.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-2.5">
                          <AssetCrest
                            imageKey={enemy.imageKey}
                            alt={contentRegistry.strings.t(enemy.nameKey)}
                            sizeClass="w-11 h-11"
                          />
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold truncate">
                              {contentRegistry.strings.t(enemy.nameKey)}
                            </div>
                            <div className="text-[11px] font-mono-num text-[var(--text-secondary)] capitalize">
                              Lv {enemy.level} · {enemy.maxHp} HP · {enemy.combatStyle}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num">
                          <span
                            className={`px-1.5 py-0.5 rounded border ${
                              tri.relation === 'advantage'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                : tri.relation === 'disadvantage'
                                  ? 'border-red-500/40 bg-red-500/10 text-red-300'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {tri.relation === 'advantage'
                              ? 'Your Advantage (+25%)'
                              : tri.relation === 'disadvantage'
                                ? 'Disadvantage (-25%)'
                                : 'Neutral Matchup'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                            {Math.round(enemy.xpReward * selectedRegion.xpMult)} XP
                          </span>
                          <span className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                            Kills: {saveState.account.codex?.killCounts?.[enemy.id] ?? 0}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            activePartyFollowerIds.length > 0
                              ? sendIntent({
                                  type: 'START_PARTY_COMBAT',
                                  memberIds: activePartyFollowerIds,
                                  regionId: selectedRegion.id,
                                  enemyId: enemy.id,
                                })
                              : sendIntent({
                                  type: 'START_COMBAT',
                                  regionId: selectedRegion.id,
                                  enemyId: enemy.id,
                                })
                          }
                          className="flex-1 min-h-[44px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Swords className="h-4 w-4" />
                          {activePartyFollowerIds.length > 0
                            ? `Engage with Party (${activePartyFollowerIds.length + 1})`
                            : 'Engage'}
                        </button>
                        {onOpenInCodex && (
                          <button
                            type="button"
                            aria-label={`Open ${contentRegistry.strings.t(enemy.nameKey)} in Bestiary Codex`}
                            title="Open in Bestiary Codex"
                            onClick={() => onOpenInCodex(enemy.id, 'bestiary')}
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-gold)] hover:border-[var(--accent-gold)] flex items-center justify-center"
                          >
                            <BookOpen className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* DUNGEONS (Isolated): 50 Dungeons Browser ONLY */}
      {combatMode === 'dungeons' && (
        <DungeonsAndRaidsBrowser
          saveState={saveState}
          sendIntent={sendIntent}
          mode="dungeons"
          selectedPartyIds={activePartyFollowerIds}
        />
      )}

      {/* INFINITE DUNGEON (Isolated): Endless Floor Panel ONLY */}
      {combatMode === 'infinite' && (
        <InfiniteDungeonPanel
          saveState={saveState}
          sendIntent={sendIntent}
          selectedPartyIds={activePartyFollowerIds}
        />
      )}

      {/* RAIDS (Isolated): 4-8 Party Raids Browser ONLY */}
      {combatMode === 'raids' && (
        <DungeonsAndRaidsBrowser
          saveState={saveState}
          sendIntent={sendIntent}
          mode="raids"
          selectedPartyIds={activePartyFollowerIds}
        />
      )}

      {/* v1.3.0 Subclass Signature Passive & Swap Cooldown */}
      {(() => {
        const sp = getSubclassSignaturePassive(activeChar.subclassId);
        const cdTicks = getSubclassSwapCooldownRemainingTicks(activeChar, saveState.totalTicks);
        if (!sp && cdTicks <= 0) return null;
        return (
          <div
            data-testid="subclass-passive-banner"
            className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
          >
            {sp && (
              <span>
                <strong className="text-indigo-200">{sp.name}:</strong>{' '}
                <span className="text-[var(--text-secondary)] font-mono-num">{sp.summary}</span>
              </span>
            )}
            {cdTicks > 0 && (
              <span className="font-mono-num tabular-nums text-amber-300">
                Swap CD: {Math.ceil(cdTicks * 0.1)}s
              </span>
            )}
          </div>
        );
      })()}

      {/* v1.3.0 Primer / Detonator Combo Trigger Flash (honors reduced motion) */}
      {cs?.lastComboTrigger && (
        <div
          data-testid="combo-trigger-flash"
          className={`rounded-xl border border-amber-400/60 bg-amber-500/15 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-200 ${
            reduceMotion ? '' : 'transition-all duration-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
            <span className="truncate">
              <strong>{cs.lastComboTrigger.name}</strong> ({cs.lastComboTrigger.primerTag} →{' '}
              {cs.lastComboTrigger.detonatorTag}) ·{' '}
              {cs.lastComboTrigger.kind === 'shield'
                ? `+${cs.lastComboTrigger.bonusValue.toLocaleString()} Party Shield`
                : `+${cs.lastComboTrigger.bonusValue.toLocaleString()} Burst`}
            </span>
          </div>
          <span className="font-mono-num tabular-nums text-[10px] shrink-0">
            {cs.lastComboTrigger.chainLength}x Chain
          </span>
        </div>
      )}

      {/* v1.2.0 Wipe Cause Diagnostic Banner */}
      {cs?.lastWipeCause && (
        <div
          data-testid="wipe-cause-banner"
          className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-rose-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Skull className="h-4 w-4 text-rose-400 shrink-0" />
            <span className="truncate">
              <strong>Last Wipe Cause: {cs.lastWipeCause}</strong>
              {cs.lastWipeDetail ? ` — ${cs.lastWipeDetail}` : ''}
            </span>
          </div>
          {cs.lastWipeTick !== undefined && (
            <span className="font-mono-num tabular-nums text-[10px] text-rose-300 shrink-0">
              {Math.round(cs.lastWipeTick * 0.1)}s
            </span>
          )}
        </div>
      )}

      {/* v1.2.0 Encounter DPS Meter */}
      {(combatMode === 'hunting' || showActiveArenaHere) && cs?.encounterMeter && (() => {
        const rows = summarizeEncounterMeter(cs.encounterMeter);
        if (rows.length === 0) return null;
        return (
          <section
            data-testid="encounter-dps-meter"
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setMeterExpanded((v) => !v)}
              aria-expanded={meterExpanded}
              className="w-full min-h-[48px] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40"
            >
              <div>
                <h2 className="font-display text-sm font-bold">
                  Encounter DPS Meter — {cs.encounterMeter.label}
                </h2>
                <p className="text-[11px] font-mono-num tabular-nums text-[var(--text-secondary)]">
                  {rows.length} hero{rows.length === 1 ? '' : 'es'} ·{' '}
                  {Math.max(1, Math.round(cs.encounterMeter.elapsedTicks * 0.1))}s elapsed
                </p>
              </div>
              {meterExpanded ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
            </button>
            {meterExpanded && (
              <div className="px-4 sm:px-5 pb-4 overflow-x-auto">
                <table className="w-full text-[11px] font-mono-num tabular-nums">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wider text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                      <th className="py-1.5 pr-3">Hero</th>
                      <th className="py-1.5 pr-3 text-right">DPS</th>
                      <th className="py-1.5 pr-3 text-right">HPS</th>
                      <th className="py-1.5 pr-3 text-right">Uptime</th>
                      <th className="py-1.5 pr-3 text-right">Overcap %</th>
                      <th className="py-1.5">Top Ability</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const hasActivity = r.damageDealt > 0 || r.healingDone > 0 || r.totalCasts > 0;
                      const topAbName = !hasActivity
                        ? '—'
                        : r.topAbilityId && r.topAbilityId !== 'auto_attack'
                          ? contentRegistry.strings.t(
                              contentRegistry.abilities.get(r.topAbilityId)?.nameKey ?? r.topAbilityId
                            )
                          : 'Auto-Attack';
                      return (
                        <tr key={r.characterId} className="border-b border-[var(--border-hairline)]/40 last:border-0">
                          <td className="py-1.5 pr-3 font-bold font-sans">{r.name}</td>
                          <td className="py-1.5 pr-3 text-right text-amber-300">{r.dps.toLocaleString()}</td>
                          <td className="py-1.5 pr-3 text-right text-emerald-300">{r.hps.toLocaleString()}</td>
                          <td className="py-1.5 pr-3 text-right">{r.uptimePct}%</td>
                          <td className={`py-1.5 pr-3 text-right ${r.overcappedResourcePct >= 40 ? 'text-amber-400' : ''}`}>
                            {r.overcappedResourcePct}%
                          </td>
                          <td className="py-1.5 truncate max-w-[160px] font-sans">{topAbName}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* Collapsible Summary Combat Log (Hunting Grounds or active encounter) */}
      {(combatMode === 'hunting' || showActiveArenaHere) && (
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => setLogExpanded((v) => !v)}
          aria-expanded={logExpanded}
          className="w-full min-h-[52px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40 transition-colors"
        >
          <div>
            <h2 className="font-display text-sm font-bold">
              Summary Combat Log ({dedupedSummaryLog.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)] font-mono-num">
              Kills: {cs?.kills ?? 0} · Deaths: {cs?.deaths ?? 0}
              {dedupedSummaryLog[0] ? ` · Latest: ${dedupedSummaryLog[0].summary}` : ''}
            </p>
          </div>
          {logExpanded ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
          )}
        </button>

        {logExpanded && (
          <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-[var(--border-hairline)] space-y-3">
            <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'hits', label: 'Hits/Misses' },
                  { id: 'abilities', label: 'Abilities' },
                  { id: 'status', label: 'Status/Heals' },
                  { id: 'outcomes', label: 'Kills/Loot/Death' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLogFilter(f.id)}
                  className={`min-h-[36px] px-2.5 text-[11px] font-medium rounded-lg transition-colors ${
                    logFilter === f.id
                      ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {!cs || visibleSummaryLog.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Engage an enemy or delve into Sunken Smeltery to record combat events.
                </p>
              ) : (
                visibleSummaryLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="text-xs font-mono-num rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] shrink-0">
                        {entry.kind}
                      </span>
                      <span className="truncate">{entry.summary}</span>
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)] shrink-0">
                      {entry.tick}t
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
      )}
    </div>
  );
}
