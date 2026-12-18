import { useEffect, useMemo, useState } from 'react';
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
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import {
  DungeonsAndRaidsBrowser,
  InfiniteDungeonPanel,
  PartyBuilderPanel,
} from './CombatV100Panels';
import { LoadoutAndRepairBar } from './GearShopV100Panels';
import { SkillsView } from './SkillsView';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import {
  AUTO_CAST_BASIC_UNLOCK_CLASS_LEVEL,
  AUTO_CAST_FULL_UNLOCK_CLASS_LEVEL,
  MAX_COMBAT_LOG_ENTRIES,
  computeCombatDerivedStats,
  dedupeAndCapCombatLog,
  getCombatTriangleModifiers,
  getEffectiveCombatAutoCastMode,
  getMaxUnlockedAutoCastMode,
} from '../sim/combat';
import {
  getAllRegions,
  getRegionById,
  getRegionDisplayName,
} from '../sim/frontier';
import { MAX_PARTY_SIZE } from '../sim/party';
import { getRaceClassSynergy } from '../sim/raceClass';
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
  initialPartyDrawerOpen?: boolean;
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
  initialPartyDrawerOpen = false,
  onOpenInCodex,
  onOpenWorkshopPassives,
}: CombatViewProps) {
  const allRegions = useMemo(
    () => getAllRegions(saveState.world, contentRegistry),
    [saveState.world]
  );
  const combatMode: CombatModeTab = isolatedMode ?? initialMode ?? 'hunting';
  const [selectedRegionId, setSelectedRegionId] = useState<ContentId>(
    initialRegionId || activeChar.currentRegionId || allRegions[0]?.id || 'oakhaven_reach'
  );
  useEffect(() => {
    if (initialRegionId) setSelectedRegionId(initialRegionId);
  }, [initialRegionId]);
  const ignoreReqs = Boolean(saveState.settings.devCheats?.ignoreRequirements);
  const autoCastMode = getEffectiveCombatAutoCastMode(saveState, activeChar);
  const maxAutoCastMode = getMaxUnlockedAutoCastMode(activeChar, ignoreReqs);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [logExpanded, setLogExpanded] = useState(false);
  const [partyDrawerOpen, setPartyDrawerOpen] = useState(initialPartyDrawerOpen);
  const [selectedPartyIds, setSelectedPartyIds] = useState<string[]>([]);

  const togglePartyMember = (id: string) => {
    setSelectedPartyIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PARTY_SIZE - 1) return prev;
      return [...prev, id];
    });
  };

  const selectedRegion =
    getRegionById(selectedRegionId, saveState.world, contentRegistry) ?? allRegions[0];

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
  const activePartySize = saveState.account.partyState
    ? saveState.account.partyState.members.length
    : 1 + selectedPartyIds.length;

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
      {/* Dedicated Standalone Route Header + Party & Loadout Drawer Trigger */}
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
          data-testid="open-party-loadout-btn"
          onClick={() => setPartyDrawerOpen((v) => !v)}
          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors ${
            partyDrawerOpen
              ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-gold)]/60'
          }`}
        >
          <Users className="h-4 w-4 text-[var(--accent-gold)]" />
          Party &amp; Loadout ({activePartySize}/{MAX_PARTY_SIZE})
        </button>
      </div>

      {/* Dedicated Party & Loadout Modal/Drawer (only mounted when opened) */}
      {partyDrawerOpen && (
        <div
          data-testid="party-loadout-drawer"
          className="rounded-2xl border border-[var(--accent-gold)]/55 bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4 shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--accent-gold)]" />
              <h2 className="font-display text-sm font-bold">Party &amp; Loadout Manager</h2>
            </div>
            <button
              type="button"
              aria-label="Close Party & Loadout"
              onClick={() => setPartyDrawerOpen(false)}
              className="min-h-[32px] min-w-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <LoadoutAndRepairBar saveState={saveState} activeChar={activeChar} sendIntent={sendIntent} />
          <PartyBuilderPanel
            saveState={saveState}
            activeChar={activeChar}
            sendIntent={sendIntent}
            selectedPartyIds={selectedPartyIds}
            onTogglePartyMember={togglePartyMember}
          />
        </div>
      )}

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
                        ? 'Casts ready slotted abilities in order (Slot 1 -> 4)'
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

        {/* Pre-combat 4-Slot Ability Loadout Customizer */}
        {!inCombat && (
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Ability Loadout (4 Active Slots · {unlockedAbilitiesCount}/{availableAbilities.length} Unlocked)
              </span>
              <span className="text-[10px] font-mono-num">
                Selecting an already-slotted ability swaps slots cleanly
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((slotIdx) => {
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
            {/* Ability Pool Quick-Assign Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
              {availableAbilities.map(({ ab, unlocked }) => {
                const slottedIdx = activeChar.slottedAbilityIds.indexOf(ab.id);
                const nextEmpty = [0, 1, 2, 3].find((idx) => !activeChar.slottedAbilityIds[idx]);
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
                      </div>
                    </div>
                    {unlocked && slottedIdx < 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          sendIntent({
                            type: 'SET_SLOTTED_ABILITY',
                            slotIndex: nextEmpty ?? 3,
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
              </div>

              {/* Player HP */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono-num">
                  <span className="flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-rose-400" /> HP
                  </span>
                  <span>
                    {activeChar.hp} / {playerStats.maxHp}
                    {cs.playerShield > 0 ? ` (+${cs.playerShield} Shield)` : ''}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 origin-left transition-transform duration-100"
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

            {/* Enemy Card (strictly static stats + HP + active statuses — ZERO ability cooldown telemetry) */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
              <div className="flex items-center gap-2.5">
                <AssetCrest
                  imageKey={currentEnemy.imageKey}
                  alt={contentRegistry.strings.t(currentEnemy.nameKey)}
                  sizeClass="w-11 h-11"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold truncate">
                      {contentRegistry.strings.t(currentEnemy.nameKey)}
                    </span>
                    <span className="text-[10px] font-mono-num uppercase px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                      Lv {currentEnemy.level} · {currentEnemy.combatStyle}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] capitalize flex items-center justify-between gap-2">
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

              {/* Enemy HP */}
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
                <div className="h-2.5 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 origin-left transition-transform duration-100"
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, cs.enemyHp / Math.max(1, cs.enemyMaxHp))
                      )})`,
                    }}
                  />
                </div>
              </div>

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
            </div>
          </div>

          {/* Active Party Members Readout */}
          {cs.partyMembers && cs.partyMembers.length > 0 && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)] flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                Active Party ({cs.partyMembers.length + 1} Heroes · Recruits Active Tasks Paused, Passives Running)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {cs.partyMembers.map((pm) => {
                  const mChar = saveState.characters[pm.characterId];
                  const hpPct = Math.max(0, Math.min(100, Math.round((pm.hp / Math.max(1, pm.maxHp)) * 100)));
                  return (
                    <div
                      key={pm.characterId}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold truncate">{mChar?.name ?? pm.characterId}</span>
                        <span className={`font-mono-num text-[11px] ${pm.alive ? 'text-emerald-300' : 'text-red-400'}`}>
                          {pm.alive ? `${pm.hp}/${pm.maxHp} HP` : 'Downed'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div className="h-full bg-emerald-400" style={{ width: `${hpPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4-Slot Ability Bar + Loadout Customizer */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Active Ability Bar (4 Slots)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map((slotIdx) => {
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
                  Hunting Grounds
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Select a region to hunt enemies and farm drops, XP, and bestiary progress.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {allRegions.map((reg) => {
                const active = reg.id === selectedRegion?.id;
                const isSafe = reg.safetyProfile === 'safe';
                return (
                  <button
                    key={reg.id}
                    type="button"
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
                    {reg.frontierMeta ? ' ★' : ''}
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

              {/* Enemies Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {selectedRegion.enemyIds.map((enemyId) => {
                  const enemy = contentRegistry.enemies.get(enemyId);
                  if (!enemy) return null;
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
                            selectedPartyIds.length > 0
                              ? sendIntent({
                                  type: 'START_PARTY_COMBAT',
                                  memberIds: selectedPartyIds,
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
                          {selectedPartyIds.length > 0
                            ? `Engage with Party (${selectedPartyIds.length + 1})`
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
          selectedPartyIds={selectedPartyIds}
        />
      )}

      {/* INFINITE DUNGEON (Isolated): Endless Floor Panel ONLY */}
      {combatMode === 'infinite' && (
        <InfiniteDungeonPanel
          saveState={saveState}
          sendIntent={sendIntent}
          selectedPartyIds={selectedPartyIds}
        />
      )}

      {/* RAIDS (Isolated): 4-8 Party Raids Browser ONLY */}
      {combatMode === 'raids' && (
        <DungeonsAndRaidsBrowser
          saveState={saveState}
          sendIntent={sendIntent}
          mode="raids"
          selectedPartyIds={selectedPartyIds}
        />
      )}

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
