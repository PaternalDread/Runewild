import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckSquare,
  Hammer,
  Play,
  Search,
  Sparkles,
  Square,
  Users,
} from 'lucide-react';
import { ActionQueueDrawer } from './ActionQueueDrawer';
import { AssetCrest } from './AssetCrest';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import { getLifeskillPartySummary } from '../sim/lifeskillParty';
import { formatMechanicLabel } from '../sim/mechanics';
import {
  formatPassiveActivityRequirement,
  isPassiveActivityUnlocked,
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
import { sortByLevelTierName, warnIfOutOfLevelOrder } from '../utils/sortHelpers';
import {
  CROSS_CLASS_ECHO_DEFS,
  computeCrossClassEchoes,
  getMutationPointsAvailable,
  getMutationPointsTotal,
  getSkillMutationNodes,
  getUnlockedMutationIds,
} from '../sim/skillMutations';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  QueueStopCondition,
  SaveState,
  SkillCategory,
} from '../types/schema';

export const SKILL_CATEGORY_DISPLAY_LABELS: Record<SkillCategory, string> = {
  gathering: 'Gathering',
  processing: 'Processing',
  magic: 'Magic',
  combat: 'Combat',
  rogue: 'Guile & Trade',
  social: 'Lore & Exploration',
  support: 'Science & Medicine',
};

export const SKILL_CATEGORY_SUBTITLES: Record<SkillCategory, string> = {
  gathering: 'Harvest timber, ores, herbs, fish, wildlife, and salvaged curios across Kaeldrin',
  processing: 'Refine raw resources and craft masterwork gear across 38 artisan professions',
  magic: 'Channel arcane ley-lines, rituals, wards, summoning, and astral mysteries',
  combat: 'Train martial stances, weapon arts, defenses, and combat disciplines',
  rogue: 'Master stealth, lockpicking, brokerage, smuggling, appraisal, and guildcraft',
  social: 'Uncover cartography, lore, archaeology, diplomacy, and chronicle mastery',
  support: 'Advance anatomy, alchemy medicine, triage, diagnostics, and field science',
};

export function getLifeskillActionVerb(skillId: ContentId, category?: SkillCategory): string {
  if (category === 'gathering') {
    if (skillId === 'woodcutting') return 'Chop';
    if (skillId === 'mining' || skillId === 'quarrying') return 'Mine';
    if (skillId === 'fishing' || skillId === 'diving') return 'Fish';
    if (
      skillId === 'farming' ||
      skillId === 'herbalism' ||
      skillId === 'foraging' ||
      skillId === 'beekeeping'
    ) {
      return 'Harvest';
    }
    return 'Gather';
  }
  if (category === 'processing') return 'Craft';
  return 'Train';
}

interface SkillsViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  initialSkillId?: ContentId;
  initialCategory?: 'all' | SkillCategory;
  /** When set, strictly isolates the view to this single category and hides cross-category filter pills. */
  lockedCategory?: SkillCategory;
  onOpenParty?: () => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
  onOpenWorkshopForSkill?: (skillId: ContentId, stationId?: ContentId) => void;
  onOpenWorkshopPassives?: () => void;
}

export function SkillsView({
  saveState,
  activeChar,
  sendIntent,
  initialSkillId,
  initialCategory,
  lockedCategory,
  onOpenParty,
  onOpenInCodex,
  onOpenWorkshopForSkill,
  onOpenWorkshopPassives,
}: SkillsViewProps) {
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const [selectedCategory, setSelectedCategory] = useState<'all' | SkillCategory>(
    lockedCategory ?? initialCategory ?? 'all'
  );
  const [skillSearch, setSkillSearch] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<ContentId>(
    initialSkillId ??
      (lockedCategory
        ? allSkills.find((s) => s.category === lockedCategory)?.id
        : allSkills[0]?.id) ??
      'woodcutting'
  );
  const [queueStopType, setQueueStopType] = useState<QueueStopCondition['type']>('count');
  const [queueStopValue, setQueueStopValue] = useState<number>(10);

  const effectiveCategory: 'all' | SkillCategory = lockedCategory ?? selectedCategory;

  useEffect(() => {
    if (lockedCategory) {
      setSelectedCategory(lockedCategory);
      setSkillSearch('');
      setSelectedSkillId((prev) => {
        if (initialSkillId && allSkills.some((s) => s.id === initialSkillId && s.category === lockedCategory)) {
          return initialSkillId;
        }
        if (allSkills.some((s) => s.id === prev && s.category === lockedCategory)) {
          return prev;
        }
        return allSkills.find((s) => s.category === lockedCategory)?.id ?? prev;
      });
    } else if (initialCategory) {
      setSelectedCategory(initialCategory);
    }
  }, [lockedCategory, initialCategory, initialSkillId, allSkills]);

  useEffect(() => {
    if (initialSkillId) {
      setSelectedSkillId(initialSkillId);
    }
  }, [initialSkillId]);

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

  const categoryPoolSkills = useMemo(
    () =>
      effectiveCategory === 'all'
        ? allSkills
        : allSkills.filter((s) => s.category === effectiveCategory),
    [allSkills, effectiveCategory]
  );

  const visibleSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    return categoryPoolSkills.filter((s) => {
      if (!q) return true;
      const name = contentRegistry.strings.t(s.nameKey).toLowerCase();
      return name.includes(q) || s.id.toLowerCase().includes(q);
    });
  }, [categoryPoolSkills, skillSearch]);

  const effectiveSkillId = visibleSkills.some((s) => s.id === selectedSkillId)
    ? selectedSkillId
    : visibleSkills[0]?.id ?? categoryPoolSkills[0]?.id ?? allSkills[0]?.id ?? 'woodcutting';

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
    const keyFn = (a: (typeof kept)[number]) => ({
      level: a.levelReq,
      tier: a.toolReq?.minTier ?? 0,
      name: contentRegistry.strings.t(a.nameKey),
      id: a.id,
    });
    warnIfOutOfLevelOrder(`SkillsView:${effectiveSkillId}`, kept, keyFn);
    return {
      visibleSkillActions: sortByLevelTierName(kept, keyFn),
      workshopMovedActions: sortByLevelTierName(moved, keyFn),
    };
  }, [selectedSkillActions, selectedSkillRecipes, effectiveSkillId]);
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
  const queueUnlocked = saveState.account.unlockedAutomationIds.includes('action_queue');
  const lsParty = useMemo(
    () => getLifeskillPartySummary(saveState, activeChar.id),
    [saveState, activeChar.id]
  );
  const isLifeskillContext = selectedSkillDef
    ? selectedSkillDef.category !== 'combat'
    : lockedCategory !== 'combat';
  const useLifeskillPartyCta =
    isLifeskillContext &&
    lsParty.active &&
    lsParty.isLifeskillMode &&
    lsParty.isLeader &&
    lsParty.totalActiveCount > 1;
  const leaderClassLabel = useMemo(() => {
    if (!lsParty.leaderClassId) return null;
    const cls = contentRegistry.classes.get(lsParty.leaderClassId);
    return cls ? contentRegistry.strings.t(cls.nameKey) : lsParty.leaderClassId;
  }, [lsParty.leaderClassId]);

  const xpCurve = selectedSkillDef?.xpCurve ?? {
    baseXp: 80,
    growthRate: 1.12,
    softCapLevel: 100,
    softCapExponent: 1.35,
  };
  const xpNeededForLevel = Math.max(1, xpForLevel(selectedSkillProg.level, xpCurve));
  const xpIntoLevel =
    selectedSkillProg.level >= 500
      ? xpNeededForLevel
      : Math.max(0, Math.min(xpNeededForLevel, Math.floor(selectedSkillProg.xp)));
  const xpPct =
    selectedSkillProg.level >= 500
      ? 100
      : Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpNeededForLevel) * 100)));

  return (
    <div
      className="space-y-5"
      data-testid={lockedCategory ? `skills-view-${lockedCategory}` : 'skills-view-all'}
    >
      {/* Skill Category Header & Skill Cards */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">
              {lockedCategory
                ? `${SKILL_CATEGORY_DISPLAY_LABELS[lockedCategory]} (${categoryCounts[lockedCategory]})`
                : `Skills (${allSkills.length})`}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {lockedCategory
                ? SKILL_CATEGORY_SUBTITLES[lockedCategory]
                : 'Select a skill to train actions, inspect mastery caps, mechanics, and unlock milestones'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isLifeskillContext && lsParty.active ? (
              <button
                type="button"
                data-testid="lifeskill-party-status-chip"
                onClick={() => onOpenParty?.()}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  lsParty.isLifeskillMode
                    ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:border-emerald-400'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent-gold)]'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {lsParty.isLifeskillMode ? 'Lifeskill Party' : `Party (${lsParty.mode})`} (
                  {lsParty.totalActiveCount})
                  {lsParty.leaderName
                    ? ` · ${lsParty.leaderName}${leaderClassLabel ? ` (${leaderClassLabel})` : ''}`
                    : ''}
                  {lsParty.isLifeskillMode && lsParty.currentTaskLabel
                    ? ` · ${lsParty.currentTaskLabel}`
                    : ''}
                </span>
              </button>
            ) : (
              isLifeskillContext &&
              lockedCategory !== 'gathering' &&
              onOpenParty && (
                <button
                  type="button"
                  data-testid="lifeskill-open-party-btn"
                  onClick={onOpenParty}
                  className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Open Party</span>
                </button>
              )
            )}
            <div className="relative min-w-[180px] flex-1 sm:flex-initial">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label={
                  lockedCategory
                    ? `Search ${SKILL_CATEGORY_DISPLAY_LABELS[lockedCategory]} skills`
                    : 'Search skills'
                }
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder={
                  lockedCategory
                    ? `Search ${SKILL_CATEGORY_DISPLAY_LABELS[lockedCategory]} skills...`
                    : 'Search skills...'
                }
                className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
              />
            </div>
            {!lockedCategory && (
              <div
                data-testid="skills-category-filter-pills"
                className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]"
              >
                {(
                  [
                    { id: 'all', label: `All (${categoryCounts.all})` },
                    { id: 'gathering', label: `Gathering (${categoryCounts.gathering})` },
                    { id: 'processing', label: `Processing (${categoryCounts.processing})` },
                    { id: 'magic', label: `Magic (${categoryCounts.magic})` },
                    { id: 'combat', label: `Combat (${categoryCounts.combat})` },
                    { id: 'rogue', label: `Guile & Trade (${categoryCounts.rogue})` },
                    { id: 'social', label: `Lore & Exploration (${categoryCounts.social})` },
                    { id: 'support', label: `Science & Medicine (${categoryCounts.support})` },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                      effectiveCategory === cat.id
                        ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Skill Selector Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
          {visibleSkills.map((sk) => {
            const prog = activeChar.skills[sk.id] ?? { level: 1, xp: 0 };
            const selected = sk.id === effectiveSkillId;
            const isTraining =
              activeTask.kind === 'skill' && activeTask.actionSnapshot?.skillId === sk.id;
            const nextNeeded = Math.max(1, xpForLevel(prog.level, sk.xpCurve));
            const pct =
              prog.level >= 500
                ? 100
                : Math.min(100, Math.max(0, Math.round((prog.xp / nextNeeded) * 100)));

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
                <div
                  data-testid={`skill-card-xp-${sk.id}`}
                  data-xp-pct={pct}
                  className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden"
                >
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

            <div
              data-testid="selected-skill-xp-bar"
              data-xp-pct={xpPct}
              className="h-2 w-full rounded-full bg-black/25 overflow-hidden"
            >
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

                {workshopMovedActions.length > 0 && selectedSkillDef.category !== 'processing' && (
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
                      {(() => {
                        const actionVerb = getLifeskillActionVerb(
                          selectedSkillDef.id,
                          selectedSkillDef.category
                        );
                        const readyLabel = useLifeskillPartyCta
                          ? `${actionVerb} with Party (${lsParty.totalActiveCount})`
                          : actionVerb;
                        const activeLabel = useLifeskillPartyCta
                          ? `Active with Party (${lsParty.totalActiveCount})`
                          : 'Training';
                        return (
                          <button
                            type="button"
                            data-testid={`lifeskill-action-cta-${act.id}`}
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
                            <Play className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isRunning
                                ? activeLabel
                                : disabledReason
                                  ? disabledReason
                                  : !hasInputs
                                    ? 'Need Inputs'
                                    : readyLabel}
                            </span>
                          </button>
                        );
                      })()}

                      {onOpenInCodex && (
                        <button
                          type="button"
                          data-testid={`lifeskill-action-codex-${act.id}`}
                          aria-label={`Open ${contentRegistry.strings.t(act.nameKey)} in Codex`}
                          title="Open in Codex"
                          onClick={() =>
                            onOpenInCodex(
                              act.outputs[0]?.itemId ?? selectedSkillDef.id,
                              act.outputs[0]?.itemId ? 'materials' : 'skills'
                            )
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] hover:border-[var(--accent-gold)] flex items-center justify-center shrink-0"
                        >
                          <BookOpen className="h-4 w-4" />
                        </button>
                      )}

                      {linkedPassive && selectedSkillDef.category !== 'processing' && (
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

      {/* Shared Collapsible Action Queue Drawer + Quick Jump to Workshop Passives */}
      <ActionQueueDrawer
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        queueStopType={queueStopType}
        onChangeQueueStopType={setQueueStopType}
        queueStopValue={queueStopValue}
        onChangeQueueStopValue={setQueueStopValue}
      />

      {/* v1.4.0 Skill Mutations (3-Tier) & Account-Wide Cross-Class Echoes */}
      {(() => {
        const skillLv = activeChar.skills[effectiveSkillId]?.level ?? 1;
        const nodes = getSkillMutationNodes(effectiveSkillId);
        const unlockedIds = new Set(getUnlockedMutationIds(activeChar, effectiveSkillId));
        const ptsAvail = getMutationPointsAvailable(activeChar, effectiveSkillId);
        const ptsTotal = getMutationPointsTotal(skillLv);
        const echoes = computeCrossClassEchoes(saveState);
        return (
          <section
            data-testid="skill-mutations-and-echoes-panel"
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold">
                  Skill Mutations ({contentRegistry.skills.get(effectiveSkillId)?.nameKey ?? effectiveSkillId})
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  3-tier nodes unlock every 25 skill levels · Points:{' '}
                  <span className="font-mono-num tabular-nums text-[var(--text-primary)] font-semibold">
                    {ptsAvail}/{ptsTotal}
                  </span>
                </p>
              </div>
              {unlockedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    sendIntent({ type: 'RESPEC_SKILL_MUTATIONS', skillId: effectiveSkillId })
                  }
                  className="min-h-[32px] px-3 rounded-lg border border-amber-500/45 bg-amber-500/12 text-amber-200 font-semibold"
                >
                  Respec &amp; Refund
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {nodes.map((node) => {
                const isUnlocked = unlockedIds.has(node.id);
                const prereqMet =
                  !node.prerequisiteNodeId || unlockedIds.has(node.prerequisiteNodeId);
                const levelMet = skillLv >= node.requiredSkillLevel;
                const canUnlock = !isUnlocked && prereqMet && levelMet && ptsAvail >= node.pointCost;
                return (
                  <div
                    key={node.id}
                    className={`rounded-xl border p-2.5 space-y-1.5 ${
                      isUnlocked
                        ? 'border-emerald-500/55 bg-emerald-500/10'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        T{node.tier}: {node.name}
                      </span>
                      <span className="font-mono-num text-[10px] text-[var(--text-secondary)]">
                        {isUnlocked ? 'Unlocked' : `${node.pointCost} pt`}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {node.description}
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                      Req: Lv {node.requiredSkillLevel}
                      {node.prerequisiteNodeId ? ` · T${node.tier - 1}` : ''}
                    </div>
                    {!isUnlocked && (
                      <button
                        type="button"
                        disabled={!canUnlock}
                        onClick={() =>
                          sendIntent({
                            type: 'UNLOCK_SKILL_MUTATION',
                            skillId: effectiveSkillId,
                            nodeId: node.id,
                          })
                        }
                        className="w-full min-h-[30px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold text-[11px] disabled:opacity-45"
                      >
                        Unlock
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[var(--border-hairline)]/60 pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  Account Cross-Class Echoes ({echoes.totalUnlocked}/{CROSS_CLASS_ECHO_DEFS.length})
                </span>
                <span className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                  HP +{echoes.maxHpPct}% · Crit +{echoes.critPct}% · XP +{echoes.allXpPct}%
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                {CROSS_CLASS_ECHO_DEFS.map((def) => {
                  const active = echoes.unlockedEchoIds.includes(def.id);
                  return (
                    <div
                      key={def.id}
                      className={`rounded-lg border px-2.5 py-1.5 text-[10px] ${
                        active
                          ? 'border-sky-500/45 bg-sky-500/10 text-sky-100'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>{def.name}</span>
                        <span className="font-mono-num">{def.sourceLabel}</span>
                      </div>
                      <div className="truncate opacity-85">{def.description}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })()}

      {onOpenWorkshopPassives && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[var(--text-secondary)]">
            <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>
              Manage all 5 concurrent Passive Slots &amp; locked passive unlocks inside{' '}
              <strong className="text-[var(--text-primary)]">Workshop → Passives</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenWorkshopPassives}
            className="min-h-[34px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold"
          >
            Open Workshop Passives
          </button>
        </div>
      )}
    </div>
  );
}
