import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anvil,
  BookOpen,
  CheckCircle2,
  GitBranch,
  Hammer,
  Recycle,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { ActionQueueDrawer } from './ActionQueueDrawer';
import { AssetCrest } from './AssetCrest';
import { CraftingDagViewer } from './CraftingDagViewer';
import { PassiveSlotsPanel } from './PassiveSlotsPanel';
import { SkillsView } from './SkillsView';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import { getLifeskillPartySummary } from '../sim/lifeskillParty';
import {
  computeQualityScore,
  computeSalvageOutputs,
  computeTargetTierCraftPreview,
  getDefaultToolTypeForSkill,
  getEligibleTargetCraftTiers,
  getMilestoneQsBonus,
  getRecipeBlockingStatus,
  getTierRank,
  resolveSalvageXpPreview,
} from '../sim/crafting';
import {
  getCharacterMaxInventorySlots,
  previewBulkSalvage,
} from '../sim/inventoryRules';
import { getStationSpeedBonusPct } from '../sim/itemTiers';
import { computeEffectiveDurationTicks } from '../sim/skills';
import { getEffectiveMasteryLevel } from '../sim/xp';
import { formatCompactNumber } from '../utils/formatters';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  ItemTierId,
  RecipeDef,
  SaveState,
} from '../types/schema';

export type WorkshopSubTab = 'craft' | 'skills' | 'passives' | 'dag';

interface WorkshopViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToSkillAction?: (skillId: ContentId) => void;
  initialStationId?: ContentId;
  initialSkillId?: ContentId;
  initialSubTab?: WorkshopSubTab;
  onOpenParty?: () => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}

type RecipeKindFilter = 'all' | 'refined' | 'equipment' | 'tool' | 'consumable';

const TIER_LABELS: Record<ItemTierId, string> = {
  poor: 'Poor',
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  artifact: 'Artifact',
  transcendent: 'Transcendent',
};

function rankToTierId(rank: number): ItemTierId {
  const found = contentRegistry.itemTiers.all().find((t) => t.rank === rank);
  return found?.id ?? 'common';
}

function previewRecipeInputRarity(
  recipe: RecipeDef,
  inventory: readonly CharacterState['inventory'][number][],
  bank: readonly SaveState['sharedBank']['items'][number][]
): { label: string; isGuaranteed: boolean } | null {
  if (recipe.inputs.length === 0) return null;
  let minRank = Infinity;
  let maxRank = -Infinity;
  for (const req of recipe.inputs) {
    let remaining = req.quantity;
    const pool = [
      ...inventory.filter((i) => i.itemId === req.itemId && i.quantity > 0),
      ...bank.filter((i) => i.itemId === req.itemId && i.quantity > 0),
    ].sort((a, b) => getTierRank(b.tier, contentRegistry) - getTierRank(a.tier, contentRegistry));
    for (const inst of pool) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, inst.quantity);
      if (take > 0) {
        const r = getTierRank(inst.tier, contentRegistry);
        if (r < minRank) minRank = r;
        if (r > maxRank) maxRank = r;
        remaining -= take;
      }
    }
    if (remaining > 0) return null;
  }
  if (!Number.isFinite(minRank) || !Number.isFinite(maxRank)) return null;
  const outDef = contentRegistry.items.get(recipe.outputs[0]?.itemId ?? '');
  const matDef = outDef?.materialId ? contentRegistry.materials.get(outDef.materialId) : undefined;
  const ceilingRank = getTierRank(matDef?.maxItemTierCeiling ?? 'common', contentRegistry);
  const epicRank = getTierRank('epic', contentRegistry);
  const maxAllowedRank = recipe.allowsHighTierCraft
    ? ceilingRank
    : Math.min(ceilingRank, epicRank);
  const effMin = Math.min(minRank, maxAllowedRank);
  const effMax = Math.min(maxRank, maxAllowedRank);
  if (effMin === effMax) {
    return {
      label: `Guaranteed ${TIER_LABELS[rankToTierId(effMin)]}`,
      isGuaranteed: true,
    };
  }
  return {
    label: `${TIER_LABELS[rankToTierId(effMin)]}–${TIER_LABELS[rankToTierId(effMax)]} (QS nudged)`,
    isGuaranteed: false,
  };
}

function matchesRecipeKindFilter(recipe: RecipeDef, filter: RecipeKindFilter): boolean {
  if (filter === 'all') return true;
  const outDef = contentRegistry.items.get(recipe.outputs[0]?.itemId ?? '');
  if (!outDef) return false;
  if (filter === 'refined') {
    return outDef.kind === 'refined' || outDef.kind === 'component';
  }
  return outDef.kind === filter;
}

export function WorkshopView({
  saveState,
  activeChar,
  sendIntent,
  onJumpToSkillAction,
  initialStationId,
  initialSkillId,
  initialSubTab,
  onOpenParty,
  onOpenInCodex,
}: WorkshopViewProps) {
  const allStations = useMemo(() => contentRegistry.stations.all(), []);
  const allRecipes = useMemo(() => contentRegistry.recipes.all(), []);

  const derivedInitialStation = useMemo(() => {
    if (initialStationId) return initialStationId;
    if (initialSkillId) {
      const skillRec = allRecipes.find((r) => r.skillId === initialSkillId && r.stationReq);
      if (skillRec?.stationReq?.stationId) return skillRec.stationReq.stationId;
    }
    return allStations[0]?.id ?? 'station_forge';
  }, [initialStationId, initialSkillId, allRecipes, allStations]);

  const [subTab, setSubTab] = useState<WorkshopSubTab>(initialSubTab ?? 'craft');
  const [selectedStationId, setSelectedStationId] = useState<ContentId | 'all'>(
    derivedInitialStation
  );
  const [skillFilter, setSkillFilter] = useState<ContentId | null>(initialSkillId ?? null);
  const [recipeKindFilter, setRecipeKindFilter] = useState<RecipeKindFilter>('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [selectedTargetTiers, setSelectedTargetTiers] = useState<Record<string, ItemTierId>>({});

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const processingSkills = useMemo(
    () => contentRegistry.skills.all().filter((s) => s.category === 'processing'),
    []
  );

  const processingSkillIdSet = useMemo(
    () => new Set(processingSkills.map((s) => s.id)),
    [processingSkills]
  );

  const workshopRecipes = useMemo(
    () => allRecipes.filter((r) => processingSkillIdSet.has(r.skillId)),
    [allRecipes, processingSkillIdSet]
  );

  const inventoryCounts = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of activeChar.inventory) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [activeChar.inventory]);

  const bankCounts = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of saveState.sharedBank.items) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [saveState.sharedBank.items]);

  const selectedStationDef =
    selectedStationId === 'all' ? undefined : contentRegistry.stations.get(selectedStationId);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return workshopRecipes.filter((r) => {
      if (selectedStationId !== 'all') {
        if (r.stationReq?.stationId !== selectedStationId) return false;
      }
      if (skillFilter && r.skillId !== skillFilter) return false;
      if (!matchesRecipeKindFilter(r, recipeKindFilter)) return false;
      if (!q) return true;
      const name = contentRegistry.strings.t(r.nameKey).toLowerCase();
      return (
        name.includes(q) ||
        r.skillId.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [workshopRecipes, selectedStationId, skillFilter, recipeKindFilter, recipeSearch]);

  const queueUnlocked = saveState.account.unlockedAutomationIds.includes('action_queue');
  const lsParty = useMemo(
    () => getLifeskillPartySummary(saveState, activeChar.id),
    [saveState, activeChar.id]
  );
  const usePartyCraftCta =
    lsParty.active && lsParty.isLifeskillMode && lsParty.isLeader && lsParty.totalActiveCount > 1;
  const leaderClassLabel = useMemo(() => {
    if (!lsParty.leaderClassId) return null;
    const cls = contentRegistry.classes.get(lsParty.leaderClassId);
    return cls ? contentRegistry.strings.t(cls.nameKey) : lsParty.leaderClassId;
  }, [lsParty.leaderClassId]);

  const salvageableItems = useMemo(
    () =>
      activeChar.inventory.filter((inst) => {
        if (inst.locked) return false;
        const def = contentRegistry.items.get(inst.itemId);
        if (!def) return false;
        return computeSalvageOutputs(def, inst.tier, contentRegistry).returnedItems.length > 0;
      }),
    [activeChar.inventory]
  );

  return (
    <div className="space-y-5" data-testid="workshop-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Workshop</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Processing &amp; Artisan Crafting · {allStations.length} stations,{' '}
            {processingSkills.length} Processing skills · Draws materials from Carried Bag &amp;
            Shared Bank automatically
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lsParty.active ? (
            <button
              type="button"
              data-testid="lifeskill-party-status-chip"
              onClick={() => onOpenParty?.()}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                lsParty.isLifeskillMode
                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200 hover:border-emerald-400'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-gold)]'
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
            onOpenParty && (
              <button
                type="button"
                data-testid="lifeskill-open-party-btn"
                onClick={onOpenParty}
                className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Open Party</span>
              </button>
            )
          )}
          <div className="inline-flex flex-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('craft')}
            className={`min-h-[42px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'craft'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Hammer className="h-4 w-4" />
            Stations &amp; Recipes
          </button>
          <button
            type="button"
            onClick={() => setSubTab('skills')}
            className={`min-h-[42px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'skills'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Anvil className="h-4 w-4" />
            Processing Skills ({processingSkills.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('passives')}
            className={`min-h-[42px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'passives'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Passives ({activeChar.passiveSlots.filter((s) => Boolean(s.passiveId)).length}/
            {activeChar.unlockedPassiveSlotCount})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('dag')}
            className={`min-h-[42px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'dag'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GitBranch className="h-4 w-4" />
            Crafting DAG
          </button>
        </div>
        </div>
      </div>

      {subTab === 'dag' ? (
        <CraftingDagViewer
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          onJumpToSkillAction={onJumpToSkillAction}
        />
      ) : subTab === 'skills' ? (
        <SkillsView
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          lockedCategory="processing"
          initialSkillId={skillFilter ?? undefined}
          onOpenParty={onOpenParty}
          onOpenInCodex={onOpenInCodex}
          onOpenWorkshopForSkill={(skillId, stationId) => {
            setSkillFilter(skillId);
            if (stationId) setSelectedStationId(stationId);
            setSubTab('craft');
          }}
          onOpenWorkshopPassives={() => setSubTab('passives')}
        />
      ) : subTab === 'passives' ? (
        <PassiveSlotsPanel
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          focusSkillId={skillFilter ?? undefined}
        />
      ) : (
        <>
          {/* Step 1: Station-First Selector (Build, Upgrade & Focus Recipes) */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Anvil className="h-5 w-5 text-[var(--accent-gold)]" />
                <div>
                  <h3 className="font-display text-base font-bold">
                    Workshop Stations ({allStations.length})
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Select any station card to filter recipes below; upgrade tiers for higher
                    Quality Score
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStationId('all')}
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold ${
                  selectedStationId === 'all'
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Show All Recipes ({workshopRecipes.length})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[360px] overflow-y-auto pr-1">
              {allStations.map((st) => {
                const currentTier = saveState.account.workshopStations[st.id] ?? 0;
                const nextTierDef = st.tiers.find((t) => t.tier === currentTier + 1);
                const curTierDef = st.tiers.find((t) => t.tier === currentTier);
                const stationRecipeCount = contentRegistry.recipes.byStation(st.id).length;
                const isSelected = selectedStationId === st.id;
                const canAffordGold =
                  !nextTierDef || activeChar.carriedGold >= nextTierDef.goldCost;
                const hasMaterials =
                  !nextTierDef ||
                  nextTierDef.buildCost.every(
                    (m) =>
                      (inventoryCounts.get(m.itemId) ?? 0) + (bankCounts.get(m.itemId) ?? 0) >=
                      m.quantity
                  );
                const canUpgrade = !!nextTierDef && canAffordGold && hasMaterials;

                return (
                  <div
                    key={st.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/45'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedStationId(st.id)}
                      className="text-left space-y-1.5 w-full"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold flex items-center gap-2 min-w-0">
                          <AssetCrest
                            imageKey={st.imageKey}
                            alt={contentRegistry.strings.t(st.nameKey)}
                            sizeClass="w-7 h-7"
                          />
                          <span className="truncate">{contentRegistry.strings.t(st.nameKey)}</span>
                        </span>
                        <span className="text-xs font-mono-num text-[var(--accent-gold)] shrink-0">
                          T{currentTier}/{st.tiers.length}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                        {curTierDef
                          ? `${contentRegistry.strings.t(curTierDef.nameKey)} · +${curTierDef.qsBonus} QS${
                              (curTierDef.speedBonusPct ?? 0) > 0
                                ? ` · +${curTierDef.speedBonusPct}% Speed`
                                : ''
                            }`
                          : 'Not yet built'}{' '}
                        · {stationRecipeCount} recipes
                      </div>
                      {curTierDef?.perks && curTierDef.perks.length > 0 && (
                        <div className="text-[10px] text-emerald-300/90 leading-snug">
                          {curTierDef.perks.join(' · ')}
                        </div>
                      )}
                      {nextTierDef && (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Next (T{nextTierDef.tier}
                          {(nextTierDef.speedBonusPct ?? 0) > 0
                            ? `, +${nextTierDef.speedBonusPct}% Spd`
                            : ''}
                          ): {nextTierDef.goldCost}g
                          {nextTierDef.buildCost.length > 0 &&
                            ` · ${nextTierDef.buildCost
                              .map((m) => {
                                const def = contentRegistry.items.get(m.itemId);
                                return `${m.quantity}× ${
                                  def ? contentRegistry.strings.t(def.nameKey) : m.itemId
                                } (${formatCompactNumber(
                                  (inventoryCounts.get(m.itemId) ?? 0) +
                                    (bankCounts.get(m.itemId) ?? 0)
                                )})`;
                              })
                              .join(', ')}`}
                        </div>
                      )}
                    </button>

                    {nextTierDef ? (
                      <button
                        type="button"
                        disabled={!canUpgrade}
                        title={
                          !canAffordGold
                            ? `Need ${nextTierDef.goldCost}g`
                            : !hasMaterials
                              ? 'Missing required materials in bag'
                              : undefined
                        }
                        onClick={() =>
                          sendIntent({ type: 'BUILD_OR_UPGRADE_STATION', stationId: st.id })
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {currentTier === 0
                          ? `Build Tier 1 (${nextTierDef.goldCost}g)`
                          : `Upgrade to T${nextTierDef.tier} (${nextTierDef.goldCost}g)`}
                      </button>
                    ) : (
                      <div className="min-h-[38px] rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> Max Tier
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Step 2: Station-Filtered Recipes */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  2.{' '}
                  {selectedStationDef
                    ? `${contentRegistry.strings.t(selectedStationDef.nameKey)} Recipes`
                    : 'All Workshop Recipes'}{' '}
                  ({filteredRecipes.length})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Uses materials from Carried Bag first, then Shared Bank · Matching input rarity
                  guarantees matching output rarity; mixed rarities roll between lowest &amp; highest
                  input tier nudged by QS
                </p>
                {skillFilter && (
                  <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                    <span className="text-[var(--accent-gold)] font-semibold">
                      Filtered to skill:{' '}
                      {contentRegistry.strings.t(
                        contentRegistry.skills.get(skillFilter)?.nameKey ?? skillFilter
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkillFilter(null)}
                      className="px-2 py-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Clear skill filter
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[160px] flex-1 sm:flex-initial">
                  <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Search recipes"
                    value={recipeSearch}
                    onChange={(e) => setRecipeSearch(e.target.value)}
                    placeholder="Search station recipes..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'refined', label: 'Refined' },
                      { id: 'equipment', label: 'Gear' },
                      { id: 'tool', label: 'Tools' },
                      { id: 'consumable', label: 'Consumables' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRecipeKindFilter(f.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold ${
                        recipeKindFilter === f.id
                          ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredRecipes.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--text-secondary)]">
                No recipes match this station and filter. Try switching the kind filter or selecting
                another station.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
                {filteredRecipes.map((rec) => {
                  const eligibleTargetTiers = getEligibleTargetCraftTiers(rec, contentRegistry);
                  const chosenTierRaw = selectedTargetTiers[rec.id];
                  const activeTargetTier: ItemTierId | undefined =
                    chosenTierRaw && eligibleTargetTiers.includes(chosenTierRaw)
                      ? chosenTierRaw
                      : undefined;
                  const targetPreview = computeTargetTierCraftPreview({
                    recipe: rec,
                    targetTier: activeTargetTier,
                    character: activeChar,
                    bankItems: saveState.sharedBank.items,
                    registry: contentRegistry,
                  });
                  const status = getRecipeBlockingStatus(
                    rec,
                    activeChar,
                    saveState.account,
                    contentRegistry,
                    saveState.sharedBank.items,
                    saveState.sharedBank.maxSlots,
                    activeTargetTier
                  );
                  const outDef = contentRegistry.items.get(rec.outputs[0]?.itemId ?? '');
                  const skillLv = activeChar.skills[rec.skillId]?.level ?? 1;
                  const masteryId = rec.masteryId ?? `mast_${rec.id}`;
                  const mastery = saveState.account.masteryTracks[masteryId] ?? { level: 0, xp: 0 };
                  const effMastery = getEffectiveMasteryLevel(mastery.level, skillLv);
                  const stationTier = rec.stationReq
                    ? saveState.account.workshopStations[rec.stationReq.stationId] ?? 0
                    : 0;
                  const toolType = rec.toolReq?.toolType ?? getDefaultToolTypeForSkill(rec.skillId);
                  const toolInst = toolType ? activeChar.toolBelt[toolType] : undefined;
                  const toolDef = toolInst
                    ? contentRegistry.tools.all().find((t) => t.itemId === toolInst.itemId)
                    : undefined;
                  const toolBroken = !!toolInst && (toolInst.durability ?? 0) <= 0;
                  const qsPreview = computeQualityScore({
                    skillLevel: skillLv,
                    levelReq: rec.levelReq,
                    effectiveMasteryLevel: effMastery,
                    toolTier: (toolDef?.tier ?? 0) * (toolBroken ? 0.01 : 1),
                    stationTier,
                    milestoneQsBonus: getMilestoneQsBonus(saveState.account, contentRegistry),
                  });
                  const matDef = outDef?.materialId
                    ? contentRegistry.materials.get(outDef.materialId)
                    : undefined;
                  const stationSpeedBonus = rec.stationReq
                    ? getStationSpeedBonusPct(rec.stationReq.stationId, stationTier, contentRegistry)
                    : 0;
                  const effectiveCraftTicks = computeEffectiveDurationTicks(
                    rec.durationTicks,
                    stationSpeedBonus
                  );
                  const rarityPreview = activeTargetTier
                    ? {
                        label: `Target ${TIER_LABELS[activeTargetTier]} (${targetPreview.materialMultiplier}× mats)`,
                        isGuaranteed: true,
                      }
                    : previewRecipeInputRarity(
                        rec,
                        activeChar.inventory,
                        saveState.sharedBank.items
                      );
                  const isRunning =
                    activeChar.activeTask.kind === 'craft' &&
                    activeChar.activeTask.targetId === rec.id;

                  return (
                    <div
                      key={rec.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 flex flex-col justify-between ${
                        isRunning
                          ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start gap-2.5">
                          <AssetCrest
                            imageKey={outDef?.imageKey ?? 'item_ingot'}
                            alt={contentRegistry.strings.t(rec.nameKey)}
                            sizeClass="w-10 h-10"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold truncate">
                              {contentRegistry.strings.t(rec.nameKey)}
                            </div>
                            <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                              {rec.skillId} Lv {rec.levelReq} ·{' '}
                              {formatTicksDuration(effectiveCraftTicks)}
                              {stationSpeedBonus > 0 ? ` (+${stationSpeedBonus}% stn)` : ''} · +
                              {rec.xp} XP
                            </div>
                            <div className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                              QS {qsPreview.toFixed(2)}
                              {matDef ? ` · Cap ${matDef.maxItemTierCeiling}` : ''}
                              {` · M${effMastery}`}
                              {rec.allowsHighTierCraft ? ' · Artifact/Transcendent' : ''}
                            </div>
                            {rarityPreview && (
                              <div
                                className={`text-[10px] font-semibold ${
                                  rarityPreview.isGuaranteed
                                    ? 'text-emerald-300'
                                    : 'text-sky-300'
                                }`}
                              >
                                Output Rarity: {rarityPreview.label}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Target Rarity Selector (v1.0.3: honors material ceiling & fixed rarity, never Poor) */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--text-secondary)] font-semibold">
                            Target Rarity:
                          </span>
                          {targetPreview.fixedRarityLock || eligibleTargetTiers.length <= 1 ? (
                            <span
                              data-testid={`workshop-fixed-tier-${rec.id}`}
                              className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono-num text-[10px] text-[var(--accent-gold)]"
                            >
                              Fixed: {TIER_LABELS[targetPreview.fixedRarityLock ?? eligibleTargetTiers[0] ?? 'common']}
                            </span>
                          ) : (
                            <select
                              aria-label={`Target rarity for ${contentRegistry.strings.t(rec.nameKey)}`}
                              data-testid={`workshop-target-tier-${rec.id}`}
                              value={activeTargetTier ?? 'auto'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSelectedTargetTiers((prev) => {
                                  const next = { ...prev };
                                  if (val === 'auto') {
                                    delete next[rec.id];
                                  } else {
                                    next[rec.id] = val as ItemTierId;
                                  }
                                  return next;
                                });
                              }}
                              className="min-h-[28px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold"
                            >
                              <option value="auto">Auto (From Inputs / QS)</option>
                              {eligibleTargetTiers.map((tierId) => (
                                <option key={tierId} value={tierId}>
                                  {TIER_LABELS[tierId]}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Ingredients:{' '}
                          {targetPreview.effectiveInputs
                            .map((inp) => {
                              const def = contentRegistry.items.get(inp.itemId);
                              const inBag = inventoryCounts.get(inp.itemId) ?? 0;
                              const inBank = bankCounts.get(inp.itemId) ?? 0;
                              const total = inBag + inBank;
                              return `${inp.quantity}× ${
                                def ? contentRegistry.strings.t(def.nameKey) : inp.itemId
                              } (${formatCompactNumber(total)}${inBank > 0 ? ` · ${formatCompactNumber(inBank)} Bank` : ''})`;
                            })
                            .join(', ')}
                        </div>

                        {!status.canCraft && status.blockingReason && (
                          <div className="text-[11px] text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>{status.blockingReason}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid={`workshop-recipe-cta-${rec.id}`}
                          disabled={!status.canCraft}
                          onClick={() =>
                            sendIntent({
                              type: 'START_CRAFTING_RECIPE',
                              recipeId: rec.id,
                              targetTier: activeTargetTier,
                            })
                          }
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <Hammer className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isRunning
                              ? usePartyCraftCta
                                ? `Crafting with Party (${lsParty.totalActiveCount})`
                                : 'Crafting'
                              : status.canCraft
                                ? usePartyCraftCta
                                  ? `Craft with Party (${lsParty.totalActiveCount})`
                                  : 'Craft'
                                : 'Blocked'}
                          </span>
                        </button>

                        {queueUnlocked && (
                          <button
                            type="button"
                            disabled={
                              status.missingLevel || status.missingStation || status.missingTool
                            }
                            onClick={() =>
                              sendIntent({
                                type: 'ENQUEUE_ACTION',
                                kind: 'craft',
                                targetId: rec.id,
                                stopCondition: { type: 'resource_exhausted' },
                              })
                            }
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold disabled:opacity-45"
                          >
                            + Queue
                          </button>
                        )}

                        {onOpenInCodex && (
                          <button
                            type="button"
                            data-testid={`workshop-recipe-codex-${rec.id}`}
                            aria-label={`Open ${contentRegistry.strings.t(rec.nameKey)} in Codex`}
                            title="Open recipe in Codex"
                            onClick={() => onOpenInCodex(rec.id, 'crafting')}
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
            )}
          </section>

          {/* Compact Salvage Bench (No duplicate Tool Belt — Tool Belt lives in Inventory) */}
          {salvageableItems.length > 0 && (() => {
            const workshopBulkFilter = {
              categories: ['gear', 'tool'] as ('gear' | 'tool')[],
              tiers: ['poor', 'common', 'uncommon'] as ItemTierId[],
            };
            const workshopBulkPreview = previewBulkSalvage({
              items: activeChar.inventory,
              source: 'inventory',
              maxSlots: getCharacterMaxInventorySlots(activeChar),
              filter: workshopBulkFilter,
              computeSalvage: computeSalvageOutputs,
              computeXp: (itemDef, tier, quantity, reg) =>
                resolveSalvageXpPreview({
                  itemDef,
                  tierId: tier,
                  quantity,
                  character: activeChar,
                  account: saveState.account,
                  registry: reg,
                }).totalXp,
              registry: contentRegistry,
            });
            return (
              <section
                data-testid="workshop-salvage-bench"
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Recycle className="h-5 w-5 text-[var(--accent-gold)]" />
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Quick Salvage Bench ({salvageableItems.length} Unlocked Items)
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Reclaim crafting materials and Salvaging XP from surplus unlocked bag gear
                      </p>
                    </div>
                  </div>
                  {workshopBulkPreview.totalItemCount > 0 && (
                    <button
                      type="button"
                      data-testid="workshop-bulk-salvage-btn"
                      disabled={workshopBulkPreview.blockedByCapacity}
                      onClick={() =>
                        sendIntent({
                          type: 'BULK_SALVAGE',
                          source: 'inventory',
                          filter: workshopBulkFilter,
                        })
                      }
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45"
                    >
                      <Recycle className="h-3.5 w-3.5" />
                      Bulk Salvage &lt;= Uncommon ({workshopBulkPreview.totalItemCount} · +
                      {formatCompactNumber(workshopBulkPreview.totalXp)} Salvaging XP)
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {salvageableItems.slice(0, 9).map((inst) => {
                    const def = contentRegistry.items.get(inst.itemId);
                    if (!def) return null;
                    const out = computeSalvageOutputs(def, inst.tier, contentRegistry);
                    const xpPreview = resolveSalvageXpPreview({
                      itemDef: def,
                      tierId: inst.tier,
                      quantity: 1,
                      character: activeChar,
                      account: saveState.account,
                      registry: contentRegistry,
                    });
                    return (
                      <div
                        key={inst.instanceId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {contentRegistry.strings.t(def.nameKey)} ({TIER_LABELS[inst.tier]}) ×
                            {formatCompactNumber(inst.quantity)}
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--text-secondary)] truncate">
                            +{formatCompactNumber(xpPreview.totalXp)} Salvaging XP · Returns{' '}
                            {TIER_LABELS[inst.tier]}:{' '}
                            {out.returnedItems
                              .map(
                                (r) =>
                                  `${r.quantity}× ${contentRegistry.strings.t(
                                    contentRegistry.items.get(r.itemId)?.nameKey ?? r.itemId
                                  )}`
                              )
                              .join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            sendIntent({ type: 'SALVAGE_ITEM', instanceId: inst.instanceId })
                          }
                          className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold hover:border-[var(--accent-gold)] shrink-0"
                        >
                          Salvage
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}
          <ActionQueueDrawer
            saveState={saveState}
            activeChar={activeChar}
            sendIntent={sendIntent}
          />
        </>
      )}
    </div>
  );
}
