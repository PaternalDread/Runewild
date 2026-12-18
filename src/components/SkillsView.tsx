import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckSquare,
  Hammer,
  ListOrdered,
  Lock,
  Minus,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import { formatMechanicLabel } from '../sim/mechanics';
import {
  formatPassiveActivityRequirement,
  formatPassiveSlotRequirement,
  getCharacterMaxClassLevel,
  getCharacterTotalSkillLevel,
  getNextLockedPassiveSlotRule,
  getPassiveSlotRule,
  getSpendableGold,
  getUnlockedPassiveSlotCount,
  isPassiveActivityEarnedByProgression,
  isPassiveActivityUnlocked,
  isPassiveSlotEarnedByProgression,
  isPassiveSlotUnlocked,
} from '../sim/passives';
import {
  canStartAction,
  computeEffectiveDurationTicks,
  computeSkillBonuses,
  hasCombinedInputs,
} from '../sim/skills';
import { getEffectiveMasteryLevel, xpForLevel } from '../sim/xp';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  QueueStopCondition,
  SaveState,
  SkillCategory,
} from '../types/schema';

interface SkillsViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  initialSkillId?: ContentId;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
  onOpenWorkshopForSkill?: (skillId: ContentId, stationId?: ContentId) => void;
}

export function SkillsView({
  saveState,
  activeChar,
  sendIntent,
  initialSkillId,
  onOpenInCodex,
  onOpenWorkshopForSkill,
}: SkillsViewProps) {
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const [selectedCategory, setSelectedCategory] = useState<'all' | SkillCategory>('all');
  const [skillSearch, setSkillSearch] = useState('');
  const [passiveScope, setPassiveScope] = useState<'selected' | 'all'>('all');
  const [selectedSkillId, setSelectedSkillId] = useState<ContentId>(
    initialSkillId ?? allSkills[0]?.id ?? 'woodcutting'
  );
  const [queueStopType, setQueueStopType] = useState<QueueStopCondition['type']>('count');
  const [queueStopValue, setQueueStopValue] = useState<number>(10);

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | SkillCategory, number> = {
      all: allSkills.length,
      gathering: 0,
      processing: 0,
      magic: 0,
      combat: 0,
      rogue: 0,
      social: 0,
      support: 0,
    };
    for (const s of allSkills) {
      counts[s.category] = (counts[s.category] ?? 0) + 1;
    }
    return counts;
  }, [allSkills]);

  const visibleSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    return allSkills.filter((s) => {
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (!q) return true;
      const name = contentRegistry.strings.t(s.nameKey).toLowerCase();
      return name.includes(q) || s.id.toLowerCase().includes(q);
    });
  }, [allSkills, selectedCategory, skillSearch]);

  const effectiveSkillId = visibleSkills.some((s) => s.id === selectedSkillId)
    ? selectedSkillId
    : visibleSkills[0]?.id ?? allSkills[0]?.id ?? 'woodcutting';

  const selectedSkillDef = contentRegistry.skills.get(effectiveSkillId);
  const selectedSkillProg = activeChar.skills[effectiveSkillId] ?? { level: 1, xp: 0 };
  const selectedSkillActions = useMemo(
    () => contentRegistry.actions.bySkill(effectiveSkillId),
    [effectiveSkillId]
  );
  const selectedSkillRecipes = useMemo(
    () => contentRegistry.recipes.bySkill(effectiveSkillId),
    [effectiveSkillId]
  );
  const selectedSkillStations = useMemo(() => {
    const ids = new Set<ContentId>();
    for (const r of selectedSkillRecipes) {
      if (r.stationReq?.stationId) ids.add(r.stationReq.stationId);
    }
    return [...ids]
      .map((id) => contentRegistry.stations.get(id))
      .filter((s): s is NonNullable<typeof s> => !!s);
  }, [selectedSkillRecipes]);
  const { visibleSkillActions, workshopMovedActions } = useMemo(() => {
    if (selectedSkillRecipes.length === 0) {
      return { visibleSkillActions: selectedSkillActions, workshopMovedActions: [] as typeof selectedSkillActions };
    }
    const recipeOutputIds = new Set<ContentId>();
    for (const r of selectedSkillRecipes) {
      for (const o of r.outputs) recipeOutputIds.add(o.itemId);
    }
    const kept: Array<(typeof selectedSkillActions)[number]> = [];
    const moved: Array<(typeof selectedSkillActions)[number]> = [];
    for (const act of selectedSkillActions) {
      const isStationCraftDuplicate =
        act.outputs.length > 0 && act.outputs.every((o) => recipeOutputIds.has(o.itemId));
      if (isStationCraftDuplicate) {
        moved.push(act);
      } else {
        kept.push(act);
      }
    }
    return { visibleSkillActions: kept, workshopMovedActions: moved };
  }, [selectedSkillActions, selectedSkillRecipes]);
  const selectedSkillPassives = useMemo(
    () => contentRegistry.passives.bySkill(effectiveSkillId),
    [effectiveSkillId]
  );
  const selectedSkillMilestones = useMemo(() => {
    if (!selectedSkillDef) return [];
    return selectedSkillDef.milestoneIds
      .map((id) => contentRegistry.milestones.get(id))
      .filter((m): m is NonNullable<typeof m> => !!m)
      .sort((a, b) => a.level - b.level);
  }, [selectedSkillDef]);

  const inventoryCounts = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of activeChar.inventory) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    for (const inst of saveState.sharedBank.items) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [activeChar.inventory, saveState.sharedBank.items]);

  const passiveByActionId = useMemo(() => {
    const map = new Map<ContentId, (typeof selectedSkillPassives)[number]>();
    for (const p of contentRegistry.passives.all()) {
      map.set(p.actionId, p);
    }
    return map;
  }, []);

  const activeTask = activeChar.activeTask;
  const activeTaskAction =
    activeTask.kind === 'skill' && activeTask.targetId
      ? contentRegistry.actions.get(activeTask.targetId)
      : undefined;
  const activeTaskRecipe =
    activeTask.kind === 'craft' && activeTask.targetId
      ? contentRegistry.recipes.get(activeTask.targetId)
      : undefined;
  const activeTaskProgressPct =
    activeTask.kind !== 'idle' && activeTask.durationTicks > 0
      ? Math.min(100, Math.round((activeTask.progressTicks / activeTask.durationTicks) * 100))
      : 0;

  const queueUnlocked = saveState.account.unlockedAutomationIds.includes('action_queue');
  const totalSkillLevel = getCharacterTotalSkillLevel(activeChar);
  const canUnlockQueueNow = totalSkillLevel >= 12 || activeChar.carriedGold >= 50;

  const xpCurve = selectedSkillDef?.xpCurve ?? {
    baseXp: 80,
    growthRate: 1.12,
    softCapLevel: 100,
    softCapExponent: 2.2,
  };
  const currentLevelXpFloor = xpForLevel(selectedSkillProg.level, xpCurve);
  const nextLevelXp = xpForLevel(selectedSkillProg.level + 1, xpCurve);
  const xpIntoLevel = Math.max(0, selectedSkillProg.xp - currentLevelXpFloor);
  const xpNeededForLevel = Math.max(1, nextLevelXp - currentLevelXpFloor);
  const xpPct = Math.min(100, Math.round((xpIntoLevel / xpNeededForLevel) * 100));

  return (
    <div className="space-y-5">
      {/* Active Training Status Strip */}
      {activeTask.kind !== 'idle' && (
        <section className="rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--accent-gold)]">
                Active Training
              </div>
              <div className="font-display text-sm font-bold truncate">
                {activeTaskRecipe
                  ? contentRegistry.strings.t(activeTaskRecipe.nameKey)
                  : activeTaskAction
                    ? contentRegistry.strings.t(activeTaskAction.nameKey)
                    : activeTask.kind === 'combat' || activeTask.kind === 'dungeon'
                      ? 'In Combat'
                      : activeTask.label ?? 'Training'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono-num text-[var(--text-secondary)]">
                {activeTaskProgressPct}%
              </span>
              <button
                type="button"
                onClick={() =>
                  sendIntent(
                    activeTask.kind === 'combat' || activeTask.kind === 'dungeon'
                      ? { type: 'FLEE_COMBAT' }
                      : { type: 'STOP_ACTIVE_TASK' }
                  )
                }
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold hover:border-red-400/60"
              >
                {activeTask.kind === 'combat' || activeTask.kind === 'dungeon' ? 'Flee' : 'Stop'}
              </button>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
            <div
              className="h-full bg-[var(--accent-gold)] origin-left transition-transform duration-100"
              style={{ transform: `scaleX(${activeTaskProgressPct / 100})` }}
            />
          </div>
        </section>
      )}

      {/* Skill Category Filter & Skill Cards */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">
              Skills ({allSkills.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Select a skill to train actions, inspect mastery caps, mechanics, and unlock milestones
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[160px] flex-1 sm:flex-initial">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search skills"
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder="Search skills..."
                className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              {(
                [
                  { id: 'all', label: `All (${categoryCounts.all})` },
                  { id: 'gathering', label: `Gathering (${categoryCounts.gathering})` },
                  { id: 'processing', label: `Processing (${categoryCounts.processing})` },
                  { id: 'magic', label: `Magic (${categoryCounts.magic})` },
                  { id: 'combat', label: `Combat (${categoryCounts.combat})` },
                  { id: 'rogue', label: `Rogue (${categoryCounts.rogue})` },
                  { id: 'social', label: `Social (${categoryCounts.social})` },
                  { id: 'support', label: `Support (${categoryCounts.support})` },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Skill Selector Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
          {visibleSkills.map((sk) => {
            const prog = activeChar.skills[sk.id] ?? { level: 1, xp: 0 };
            const selected = sk.id === effectiveSkillId;
            const isTraining =
              activeTask.kind === 'skill' && activeTask.actionSnapshot?.skillId === sk.id;
            const floor = xpForLevel(prog.level, sk.xpCurve);
            const next = xpForLevel(prog.level + 1, sk.xpCurve);
            const pct = Math.min(
              100,
              Math.round(((prog.xp - floor) / Math.max(1, next - floor)) * 100)
            );

            return (
              <button
                key={sk.id}
                type="button"
                onClick={() => setSelectedSkillId(sk.id)}
                className={`min-h-[76px] rounded-xl border p-3 text-left transition-colors space-y-2 ${
                  selected
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <AssetCrest
                    imageKey={sk.imageKey}
                    alt={contentRegistry.strings.t(sk.nameKey)}
                    sizeClass="w-9 h-9"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">
                      {contentRegistry.strings.t(sk.nameKey)}
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                      Lv {prog.level}
                      {isTraining ? ' · Active' : ''}
                    </div>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-gold)] origin-left"
                    style={{ transform: `scaleX(${pct / 100})` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Skill Detail, XP Bar & Milestones */}
        {selectedSkillDef && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <AssetCrest
                  imageKey={selectedSkillDef.imageKey}
                  alt={contentRegistry.strings.t(selectedSkillDef.nameKey)}
                  sizeClass="w-11 h-11"
                />
                <div>
                  <h3 className="font-display text-base font-bold">
                    {contentRegistry.strings.t(selectedSkillDef.nameKey)} · Lv{' '}
                    {selectedSkillProg.level} / 500
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {contentRegistry.strings.t(selectedSkillDef.descriptionKey)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  title={`Total XP: ${formatExactNumber(selectedSkillProg.xp)}`}
                  className="text-xs font-mono-num text-[var(--text-secondary)]"
                >
                  {formatCompactNumber(xpIntoLevel)} / {formatCompactNumber(xpNeededForLevel)} XP (
                  {xpPct}%)
                </div>
                {onOpenInCodex && (
                  <button
                    type="button"
                    onClick={() => onOpenInCodex(selectedSkillDef.id, 'skills')}
                    className="min-h-[30px] px-2.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <BookOpen className="h-3 w-3" />
                    Codex
                  </button>
                )}
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
              <div
                className="h-full bg-[var(--accent-gold)] origin-left transition-transform"
                style={{ transform: `scaleX(${xpPct / 100})` }}
              />
            </div>

            {/* Phase 0 / Batch 2 Skill Mechanic & Synergy Details */}
            {(selectedSkillDef.mechanicType || (selectedSkillDef.synergyEdges?.length ?? 0) > 0) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                {selectedSkillDef.mechanicType && (
                  <span>
                    <strong className="text-[var(--accent-gold)]">Mechanic:</strong>{' '}
                    {formatMechanicLabel(
                      selectedSkillDef.mechanicType,
                      selectedSkillDef.mechanicParams
                    )}
                    {selectedSkillDef.mechanicParams?.backlashChance
                      ? ` (${Math.round(selectedSkillDef.mechanicParams.backlashChance * 100)}% backlash risk)`
                      : selectedSkillDef.mechanicParams?.attentionRiskChance
                        ? ` (${Math.round(selectedSkillDef.mechanicParams.attentionRiskChance * 100)}% slip risk)`
                        : selectedSkillDef.mechanicParams?.researchNodeIds?.length
                          ? ` (${(saveState.account.unlockedResearchIds ?? []).filter((id) => selectedSkillDef.mechanicParams?.researchNodeIds?.includes(id)).length}/${selectedSkillDef.mechanicParams.researchNodeIds.length} research)`
                          : selectedSkillDef.mechanicParams?.sustainHealRatio
                            ? ` (+${Math.round(selectedSkillDef.mechanicParams.sustainHealRatio * 100)}% HP mend)`
                            : ''}
                  </span>
                )}
                {(selectedSkillDef.synergyEdges?.length ?? 0) > 0 && (
                  <span>
                    <strong className="text-[var(--text-primary)]">Synergies:</strong>{' '}
                    {selectedSkillDef.synergyEdges
                      .map((syn) => {
                        const target = contentRegistry.skills.get(syn.targetSkillId);
                        const targetName = target
                          ? contentRegistry.strings.t(target.nameKey)
                          : syn.targetSkillId;
                        return `+${syn.effect.value}% to ${targetName} / ${syn.perLevels} lv`;
                      })
                      .join(' · ')}
                  </span>
                )}
              </div>
            )}

            {/* Milestones Row */}
            {selectedSkillMilestones.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                  <Award className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  Milestones:
                </span>
                {selectedSkillMilestones.map((m) => {
                  const reached = selectedSkillProg.level >= m.level;
                  return (
                    <span
                      key={m.id}
                      className={`font-mono-num ${
                        reached
                          ? 'text-emerald-400 font-semibold'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {reached ? '✓ ' : ''}Lv {m.level} ({contentRegistry.strings.t(m.nameKey)})
                    </span>
                  );
                })}
              </div>
            )}

            {/* Workshop Station Crafting Separation Banner (v0.8.0) */}
            {selectedSkillRecipes.length > 0 && (
              <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Hammer className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        Workshop Station Crafting ({selectedSkillRecipes.length} Recipes)
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Station recipes live in the Workshop tab so crafting &amp; station upgrades
                        stay in one place:{' '}
                        {selectedSkillStations
                          .map((st) => {
                            const tier = saveState.account.workshopStations[st.id] ?? 0;
                            return `${contentRegistry.strings.t(st.nameKey)} (T${tier}/${st.tiers.length})`;
                          })
                          .join(', ')}
                      </div>
                    </div>
                  </div>
                  {onOpenWorkshopForSkill && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenWorkshopForSkill(
                          selectedSkillDef.id,
                          selectedSkillStations[0]?.id
                        )
                      }
                      className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      Open in Workshop
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {workshopMovedActions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--accent-gold)]/20">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Background Passives:
                    </span>
                    {workshopMovedActions.map((act) => {
                      const linkedPassive = passiveByActionId.get(act.id);
                      if (!linkedPassive) return null;
                      const activePassiveSlotIdx = activeChar.passiveSlots.findIndex(
                        (s) => s.passiveId === linkedPassive.id
                      );
                      const passiveUnlockedForAct = isPassiveActivityUnlocked(
                        linkedPassive,
                        activeChar,
                        saveState.world,
                        saveState.account
                      );
                      const firstEmptyUnlockedSlotIdx = activeChar.passiveSlots.findIndex(
                        (s, sIdx) =>
                          isPassiveSlotUnlocked(sIdx, activeChar, saveState.account) && !s.passiveId
                      );
                      return (
                        <button
                          key={act.id}
                          type="button"
                          role="switch"
                          aria-checked={activePassiveSlotIdx >= 0}
                          aria-label={`Toggle passive for ${contentRegistry.strings.t(act.nameKey)}`}
                          disabled={
                            activePassiveSlotIdx < 0 &&
                            (!passiveUnlockedForAct || firstEmptyUnlockedSlotIdx < 0)
                          }
                          title={
                            activePassiveSlotIdx >= 0
                              ? `Running in Passive Slot ${activePassiveSlotIdx + 1} — click to stop`
                              : !passiveUnlockedForAct
                                ? `Passive locked (${formatPassiveActivityRequirement(linkedPassive, contentRegistry)})`
                                : firstEmptyUnlockedSlotIdx < 0
                                  ? 'No free unlocked passive slot available'
                                  : `Assign to Passive Slot ${firstEmptyUnlockedSlotIdx + 1}`
                          }
                          onClick={() => {
                            if (activePassiveSlotIdx >= 0) {
                              sendIntent({
                                type: 'ASSIGN_PASSIVE_SLOT',
                                slotIndex: activePassiveSlotIdx,
                                passiveId: null,
                              });
                            } else if (firstEmptyUnlockedSlotIdx >= 0) {
                              sendIntent({
                                type: 'ASSIGN_PASSIVE_SLOT',
                                slotIndex: firstEmptyUnlockedSlotIdx,
                                passiveId: linkedPassive.id,
                              });
                            }
                          }}
                          className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${
                            activePassiveSlotIdx >= 0
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-gold)]'
                          }`}
                        >
                          {activePassiveSlotIdx >= 0 ? (
                            <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Square className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          )}
                          {contentRegistry.strings.t(act.nameKey)}
                          {activePassiveSlotIdx >= 0
                            ? ` (#${activePassiveSlotIdx + 1})`
                            : !passiveUnlockedForAct
                              ? ' (Locked)'
                              : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Actions Grid (Non-station training & gathering actions) */}
            {visibleSkillActions.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {visibleSkillActions.map((act) => {
                const startOk = canStartAction(
                  act,
                  activeChar,
                  saveState.account,
                  contentRegistry
                );
                const masteryRec = saveState.account.masteryTracks[act.masteryId] ?? {
                  level: 0,
                  xp: 0,
                };
                const effectiveMastery = getEffectiveMasteryLevel(
                  masteryRec.level,
                  selectedSkillProg.level
                );
                const masteryCapped = masteryRec.level > selectedSkillProg.level;
                const bonuses = computeSkillBonuses(
                  activeChar,
                  saveState.account,
                  {
                    skillId: selectedSkillDef.id,
                    masteryId: act.masteryId,
                    toolType: act.toolReq?.toolType,
                  },
                  contentRegistry
                );
                const effectiveTicks = computeEffectiveDurationTicks(
                  act.durationTicks,
                  bonuses.speedPct
                );
                const isRunning = activeTask.kind === 'skill' && activeTask.targetId === act.id;
                const hasInputs = hasCombinedInputs(
                  activeChar.inventory,
                  saveState.sharedBank.items,
                  act.inputs
                );
                const disabledReason =
                  selectedSkillProg.level < act.levelReq
                    ? `Requires Lv ${act.levelReq}`
                    : act.toolReq && act.toolReq.minTier >= 2 && bonuses.toolTier < act.toolReq.minTier
                      ? `Need T${act.toolReq.minTier} ${act.toolReq.toolType}`
                      : !startOk
                        ? 'Locked'
                        : undefined;
                const linkedPassive = passiveByActionId.get(act.id);
                const activePassiveSlotIdx = linkedPassive
                  ? activeChar.passiveSlots.findIndex((s) => s.passiveId === linkedPassive.id)
                  : -1;
                const passiveUnlockedForAct = linkedPassive
                  ? isPassiveActivityUnlocked(linkedPassive, activeChar, saveState.world)
                  : false;
                const firstEmptyUnlockedSlotIdx = activeChar.passiveSlots.findIndex(
                  (s, sIdx) => isPassiveSlotUnlocked(sIdx, activeChar) && !s.passiveId
                );

                return (
                  <div
                    key={act.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 flex flex-col justify-between ${
                      isRunning
                        ? 'border-[var(--accent-gold)] bg-[var(--bg-surface)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">
                            {contentRegistry.strings.t(act.nameKey)}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                            Lv {act.levelReq} · {formatTicksDuration(effectiveTicks)} · +{act.xp} XP
                          </div>
                        </div>
                        <div className="text-right text-[11px] font-mono-num shrink-0">
                          <div className="text-[var(--accent-gold)]">
                            Mastery {effectiveMastery}
                            {masteryCapped ? ` (cap ${selectedSkillProg.level})` : ''}
                          </div>
                          {bonuses.yieldPct > 0 && (
                            <div className="text-[10px] text-emerald-400">
                              +{bonuses.yieldPct.toFixed(0)}% yield
                            </div>
                          )}
                        </div>
                      </div>

                      {act.inputs.length > 0 && (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Requires:{' '}
                          {act.inputs
                            .map((inp) => {
                              const def = contentRegistry.items.get(inp.itemId);
                              const owned = inventoryCounts.get(inp.itemId) ?? 0;
                              return `${inp.quantity}× ${
                                def ? contentRegistry.strings.t(def.nameKey) : inp.itemId
                              } (${formatCompactNumber(owned)})`;
                            })
                            .join(', ')}
                        </div>
                      )}

                      {act.outputs.length > 0 && (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Yields:{' '}
                          {act.outputs
                            .map((out) => {
                              const def = contentRegistry.items.get(out.itemId);
                              const qty =
                                out.minQty === out.maxQty
                                  ? `${out.minQty}`
                                  : `${out.minQty}–${out.maxQty}`;
                              return `${qty}× ${
                                def ? contentRegistry.strings.t(def.nameKey) : out.itemId
                              }`;
                            })
                            .join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!startOk}
                        title={disabledReason}
                        onClick={() =>
                          sendIntent({
                            type: 'START_ACTIVE_TASK',
                            kind: 'skill',
                            targetId: act.id,
                          })
                        }
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {isRunning
                          ? 'Training'
                          : disabledReason
                            ? disabledReason
                            : !hasInputs
                              ? 'Need Inputs'
                              : 'Train'}
                      </button>

                      {linkedPassive && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={activePassiveSlotIdx >= 0}
                          aria-label={`Toggle passive for ${contentRegistry.strings.t(act.nameKey)}`}
                          disabled={
                            activePassiveSlotIdx < 0 &&
                            (!passiveUnlockedForAct || firstEmptyUnlockedSlotIdx < 0)
                          }
                          title={
                            activePassiveSlotIdx >= 0
                              ? `Running in Passive Slot ${activePassiveSlotIdx + 1} — click to stop`
                              : !passiveUnlockedForAct
                                ? `Passive locked (${formatPassiveActivityRequirement(linkedPassive, contentRegistry)})`
                                : firstEmptyUnlockedSlotIdx < 0
                                  ? 'No free unlocked passive slot available'
                                  : `Assign to Passive Slot ${firstEmptyUnlockedSlotIdx + 1}`
                          }
                          onClick={() => {
                            if (activePassiveSlotIdx >= 0) {
                              sendIntent({
                                type: 'ASSIGN_PASSIVE_SLOT',
                                slotIndex: activePassiveSlotIdx,
                                passiveId: null,
                              });
                            } else if (firstEmptyUnlockedSlotIdx >= 0) {
                              sendIntent({
                                type: 'ASSIGN_PASSIVE_SLOT',
                                slotIndex: firstEmptyUnlockedSlotIdx,
                                passiveId: linkedPassive.id,
                              });
                            }
                          }}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${
                            activePassiveSlotIdx >= 0
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-gold)]'
                          }`}
                        >
                          {activePassiveSlotIdx >= 0 ? (
                            <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Square className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          )}
                          {activePassiveSlotIdx >= 0
                            ? `Passive #${activePassiveSlotIdx + 1}`
                            : !passiveUnlockedForAct
                              ? 'Passive Locked'
                              : firstEmptyUnlockedSlotIdx < 0
                                ? 'Slots Full'
                                : 'Passive'}
                        </button>
                      )}

                      {queueUnlocked && (
                        <button
                          type="button"
                          disabled={selectedSkillProg.level < act.levelReq}
                          title={
                            selectedSkillProg.level < act.levelReq
                              ? `Requires Lv ${act.levelReq}`
                              : 'Append to Action Queue'
                          }
                          onClick={() =>
                            sendIntent({
                              type: 'ENQUEUE_ACTION',
                              kind: 'skill',
                              targetId: act.id,
                              stopCondition:
                                queueStopType === 'count'
                                  ? { type: 'count', targetCount: Math.max(1, queueStopValue) }
                                  : queueStopType === 'target_level'
                                    ? {
                                        type: 'target_level',
                                        skillId: act.skillId,
                                        targetLevel: Math.max(2, queueStopValue),
                                      }
                                    : queueStopType === 'target_item_qty' && act.outputs[0]
                                      ? {
                                          type: 'target_item_qty',
                                          itemId: act.outputs[0].itemId,
                                          targetQty: Math.max(1, queueStopValue),
                                        }
                                      : { type: 'resource_exhausted' },
                            })
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          + Queue
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        )}
      </section>

      {/* Progressive Passive Slots (0 -> 5) & Unlockable Action Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          {(() => {
            const unlockedSlotCount = getUnlockedPassiveSlotCount(activeChar);
            const nextLocked = getNextLockedPassiveSlotRule(activeChar);
            const totalSkillsNow = getCharacterTotalSkillLevel(activeChar);
            const maxClassLvNow = getCharacterMaxClassLevel(activeChar);
            const allPassives = contentRegistry.passives.all();
            const lockedPassives = allPassives.filter(
              (p) => !isPassiveActivityUnlocked(p, activeChar, saveState.world, saveState.account)
            );

            return (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                    <h3 className="font-display text-sm font-bold leading-snug">
                      Passive Slots ({unlockedSlotCount}/5 Unlocked)
                    </h3>
                  </div>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Runs alongside active training &amp; offline
                  </span>
                </div>

                {nextLocked ? (
                  <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--accent-gold)]/10 px-3 py-2.5 text-xs space-y-1">
                    <div className="font-semibold text-[var(--accent-gold)]">
                      Next Passive Slot (Slot {nextLocked.rule.slotNumber}):{' '}
                      <span className="font-mono-num">
                        Total Skill Lv {totalSkillsNow}/{nextLocked.rule.totalSkillLevelReq}
                      </span>
                      {nextLocked.rule.classLevelReq !== undefined && (
                        <span className="font-mono-num">
                          {' '}
                          · Class Lv {maxClassLvNow}/{nextLocked.rule.classLevelReq}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Unlock via {formatPassiveSlotRequirement(nextLocked.rule)}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 font-medium">
                    All 5 concurrent passive slots unlocked!
                  </div>
                )}

                <div className="space-y-2">
                  {activeChar.passiveSlots.map((slot, idx) => {
                    const unlocked = isPassiveSlotUnlocked(idx, activeChar);
                    const rule = getPassiveSlotRule(idx);

                    if (!unlocked && rule) {
                      const earnedFree = isPassiveSlotEarnedByProgression(idx, activeChar);
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                                Slot {rule.slotNumber} — Locked
                              </span>
                            </div>
                            {earnedFree ? (
                              <button
                                type="button"
                                onClick={() =>
                                  sendIntent({
                                    type: 'UNLOCK_PASSIVE_SLOT',
                                    slotIndex: idx,
                                  })
                                }
                                className="min-h-[38px] px-3 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                              >
                                Claim Free
                              </button>
                            ) : (
                              <span className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[11px] font-semibold inline-flex items-center gap-1">
                                <Lock className="h-3 w-3" />
                                Progression Locked
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                            Requires: {formatPassiveSlotRequirement(rule)}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                            Progress: Total Skill Lv {totalSkillsNow}/{rule.totalSkillLevelReq}
                            {rule.classLevelReq !== undefined
                              ? ` · Class Lv ${maxClassLvNow}/${rule.classLevelReq}`
                              : ''}
                            {rule.questCompleteId
                              ? ` · Quest "${rule.questLabel}": ${
                                  activeChar.completedQuestIds.includes(rule.questCompleteId)
                                    ? 'Done'
                                    : 'Incomplete'
                                }`
                              : ''}
                          </div>
                        </div>
                      );
                    }

                    const pDef = slot.passiveId
                      ? contentRegistry.passives.get(slot.passiveId)
                      : undefined;
                    const linkedAction = pDef ? contentRegistry.actions.get(pDef.actionId) : undefined;
                    const pct =
                      pDef && slot.durationTicks > 0
                        ? Math.min(100, Math.round((slot.progressTicks / slot.durationTicks) * 100))
                        : 0;
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold">Slot {idx + 1}</span>
                            <span className="text-xs text-[var(--text-secondary)] ml-2">
                              {pDef
                                ? contentRegistry.strings.t(pDef.nameKey)
                                : 'Empty — toggle Passive on any unlocked skill card'}
                            </span>
                          </div>
                          {pDef && (
                            <button
                              type="button"
                              aria-label={`Clear passive slot ${idx + 1}`}
                              onClick={() =>
                                sendIntent({
                                  type: 'ASSIGN_PASSIVE_SLOT',
                                  slotIndex: idx,
                                  passiveId: null,
                                })
                              }
                              className="min-h-[34px] px-2.5 rounded-lg border border-red-500/35 text-red-300 text-[11px] font-semibold flex items-center gap-1"
                            >
                              <X className="h-3.5 w-3.5" />
                              Clear
                            </button>
                          )}
                        </div>
                        {pDef && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
                              <span>
                                {slot.pausedReason
                                  ? `Paused: ${slot.pausedReason}`
                                  : slot.waitingForInputs
                                    ? 'Waiting for inputs'
                                    : linkedAction
                                      ? `${contentRegistry.strings.t(linkedAction.nameKey)} (${formatTicksDuration(slot.durationTicks)})`
                                      : contentRegistry.strings.t(pDef.nameKey)}
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`Slot ${idx + 1} progress`}
                              aria-valuenow={pct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden"
                            >
                              <div
                                className="h-full bg-emerald-400 origin-left"
                                style={{ transform: `scaleX(${pct / 100})` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {lockedPassives.length > 0 && (() => {
                  const displayedLocked =
                    passiveScope === 'selected'
                      ? lockedPassives.filter((p) => p.skillId === effectiveSkillId)
                      : lockedPassives;
                  return (
                    <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          Locked Passive Activities ({displayedLocked.length}/{lockedPassives.length})
                        </div>
                        <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setPassiveScope('selected')}
                            className={`px-2 py-0.5 rounded-md font-semibold ${
                              passiveScope === 'selected'
                                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            This Skill
                          </button>
                          <button
                            type="button"
                            onClick={() => setPassiveScope('all')}
                            className={`px-2 py-0.5 rounded-md font-semibold ${
                              passiveScope === 'all'
                                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            All
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
                        {displayedLocked.length === 0 ? (
                          <div className="text-[11px] text-[var(--text-secondary)] py-1">
                            All passives for this skill are unlocked.
                          </div>
                        ) : (
                          displayedLocked.map((p) => {
                            const earnedFree = isPassiveActivityEarnedByProgression(
                              p,
                              activeChar,
                              saveState.world,
                              saveState.account
                            );
                            return (
                              <div
                                key={p.id}
                                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold truncate">
                                    {contentRegistry.strings.t(p.nameKey)}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-secondary)]">
                                    {formatPassiveActivityRequirement(p, contentRegistry)}
                                  </div>
                                </div>
                                {earnedFree ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      sendIntent({
                                        type: 'UNLOCK_PASSIVE_ACTIVITY',
                                        passiveId: p.id,
                                      })
                                    }
                                    className="min-h-[36px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-bold"
                                  >
                                    Unlock
                                  </button>
                                ) : (
                                  <span className="px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] text-[var(--text-secondary)] inline-flex items-center gap-1">
                                    <Lock className="h-3 w-3" />
                                    Locked
                                  </span>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })()}

                {selectedSkillPassives.length > 0 && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Tip: {contentRegistry.strings.t(selectedSkillDef?.nameKey ?? effectiveSkillId)}{' '}
                    unlocks{' '}
                    {selectedSkillPassives
                      .map((p) => contentRegistry.strings.t(p.nameKey))
                      .join(', ')}
                    .
                  </p>
                )}
              </>
            );
          })()}
        </section>

        {/* Unlockable Action Queue */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-[var(--accent-gold)]" />
              <h3 className="font-display text-sm font-bold">Action Queue</h3>
            </div>
            {queueUnlocked ? (
              <span className="text-[11px] font-mono-num text-emerald-400 inline-flex items-center gap-1">
                <Unlock className="h-3.5 w-3.5" /> Unlocked
              </span>
            ) : (
              <span className="text-[11px] font-mono-num text-[var(--text-secondary)] inline-flex items-center gap-1">
                <Lock className="h-3.5 w-3.5" /> Locked
              </span>
            )}
          </div>

          {!queueUnlocked ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Sequence different skills &amp; crafting recipes with automatic stop conditions
                (count, target level, or resource exhaustion). Unlocks at Total Skill Lv 12 or 50g.
              </p>
              <button
                type="button"
                disabled={!canUnlockQueueNow}
                onClick={() =>
                  sendIntent({
                    type: 'UNLOCK_AUTOMATION',
                    automationId: 'action_queue',
                    goldCost: totalSkillLevel >= 12 ? 0 : 50,
                  })
                }
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {canUnlockQueueNow
                  ? totalSkillLevel >= 12
                    ? 'Unlock Action Queue (Free)'
                    : 'Unlock Action Queue (50g)'
                  : `Need Total Lv 12 (${totalSkillLevel}/12) or 50g`}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Segmented Queue Stop Mode Pills */}
              <div className="flex flex-wrap gap-1 p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                {(
                  [
                    { id: 'count', label: 'Completions' },
                    { id: 'target_level', label: 'Target Level' },
                    { id: 'target_item_qty', label: 'Harvest Qty' },
                    { id: 'resource_exhausted', label: 'Until Empty' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setQueueStopType(mode.id)}
                    className={`flex-1 min-w-[90px] min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      queueStopType === mode.id
                        ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {queueStopType !== 'resource_exhausted' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Decrease queue target"
                      onClick={() => setQueueStopValue((v) => Math.max(1, v - 1))}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      aria-label="Queue stop target value"
                      value={queueStopValue}
                      onChange={(e) => setQueueStopValue(Math.max(1, Number(e.target.value) || 1))}
                      className="w-16 min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-center text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      aria-label="Increase queue target"
                      onClick={() => setQueueStopValue((v) => Math.min(999, v + 1))}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 5, 10, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQueueStopValue(preset)}
                        className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-mono-num font-semibold ${
                          queueStopValue === preset
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeChar.actionQueue.length > 0 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => sendIntent({ type: 'CLEAR_ACTION_QUEUE' })}
                    className="min-h-[36px] px-3 rounded-lg border border-red-500/35 text-red-300 text-xs font-semibold"
                  >
                    Clear All
                  </button>
                </div>
              )}

              {activeChar.actionQueue.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Queue is empty. Tap &ldquo;+ Queue&rdquo; on any skill action or workshop recipe
                  to sequence tasks automatically.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeChar.actionQueue.map((entry, idx) => {
                    const label =
                      entry.kind === 'craft'
                        ? contentRegistry.strings.t(
                            contentRegistry.recipes.get(entry.targetId)?.nameKey ?? entry.targetId
                          )
                        : contentRegistry.strings.t(
                            contentRegistry.actions.get(entry.targetId)?.nameKey ?? entry.targetId
                          );
                    const sc = entry.stopCondition;
                    const stopText = !sc
                      ? `${entry.completedCount}/${entry.stopAtCount ?? '∞'}`
                      : sc.type === 'count'
                        ? `${entry.completedCount}/${sc.targetCount}`
                        : sc.type === 'target_level'
                          ? `Target Lv ${sc.targetLevel}`
                          : sc.type === 'target_item_qty'
                            ? `Harvest ${sc.targetQty}× ${contentRegistry.strings.t(
                                contentRegistry.items.get(sc.itemId)?.nameKey ?? sc.itemId
                              )}`
                            : 'Until mats empty';

                    return (
                      <div
                        key={entry.queueId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {idx + 1}. {label}
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                            {stopText}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove queued entry ${label}`}
                          onClick={() =>
                            sendIntent({ type: 'REMOVE_QUEUE_ENTRY', queueId: entry.queueId })
                          }
                          className="min-h-[40px] min-w-[40px] rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
