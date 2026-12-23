import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anvil,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Coins,
  GitBranch,
  Hammer,
  Pin,
  PinOff,
  Recycle,
  Search,
  Sparkles,
  Users,
  X,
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
import { previewLegacyGearSalvage } from '../sim/inventory';
import {
  getCharacterMaxInventorySlots,
  previewBulkSalvage,
} from '../sim/inventoryRules';
import { getStationSpeedBonusPct } from '../sim/itemTiers';
import { computeEffectiveDurationTicks } from '../sim/skills';
import { getEffectiveMasteryLevel } from '../sim/xp';
import { formatCompactNumber } from '../utils/formatters';
import { compareByLevelTierName } from '../utils/sortHelpers';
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
type RecipeSortMode = 'level_asc' | 'level_desc' | 'name_asc' | 'xp_desc';
type WtFilterMode = 'all' | 'unlocked' | 'wt5' | 'wt8';

interface LevelBandDef {
  id: string;
  label: string;
  min: number;
  max: number;
}

export const WORKSHOP_LEVEL_BANDS: readonly LevelBandDef[] = Object.freeze([
  { id: '1_20', label: 'Lv 1–20', min: 1, max: 20 },
  { id: '21_40', label: 'Lv 21–40', min: 21, max: 40 },
  { id: '41_60', label: 'Lv 41–60', min: 41, max: 60 },
  { id: '61_80', label: 'Lv 61–80', min: 61, max: 80 },
  { id: '81_100', label: 'Lv 81–100', min: 81, max: 100 },
  { id: '101_150', label: 'Lv 101–150', min: 101, max: 150 },
  { id: '151_200', label: 'Lv 151–200', min: 151, max: 200 },
  { id: '201_250', label: 'Lv 201–250', min: 201, max: 250 },
  { id: '251_300', label: 'Lv 251–300', min: 251, max: 300 },
  { id: '301_350', label: 'Lv 301–350', min: 301, max: 350 },
  { id: '351_400', label: 'Lv 351–400', min: 351, max: 400 },
  { id: '401_450', label: 'Lv 401–450', min: 401, max: 450 },
  { id: '451_500', label: 'Lv 451–500', min: 451, max: 500 },
]);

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

function findBandForLevel(level: number): LevelBandDef {
  const safeLv = Math.max(1, Math.min(500, Math.floor(level || 1)));
  return (
    WORKSHOP_LEVEL_BANDS.find((b) => safeLv >= b.min && safeLv <= b.max) ??
    WORKSHOP_LEVEL_BANDS[0]
  );
}

/**
 * Computes a canonical signature for exact Workshop recipe equivalence:
 * same station + same sorted inputs + same sorted output item IDs.
 */
export function getRecipeDedupSignature(recipe: RecipeDef): string {
  const stationKey = recipe.stationReq?.stationId ?? 'none';
  const inputKey = [...recipe.inputs]
    .map((inp) => `${inp.itemId}:${inp.quantity}`)
    .sort()
    .join('|');
  const outputKey = [...recipe.outputs]
    .map((out) => `${out.itemId}`)
    .sort()
    .join('|');
  return `${stationKey}||${inputKey}||${outputKey}`;
}

function compareCanonicalRecipePreference(a: RecipeDef, b: RecipeDef): number {
  const aIsT12 = a.id.startsWith('rec_t12_') ? 1 : 0;
  const bIsT12 = b.id.startsWith('rec_t12_') ? 1 : 0;
  if (aIsT12 !== bIsT12) return aIsT12 - bIsT12;
  if (a.levelReq !== b.levelReq) return a.levelReq - b.levelReq;
  return a.id.localeCompare(b.id);
}

/**
 * Eliminates exact duplicate Workshop recipes (e.g., `recipe_copper_ingot` vs
 * `rec_t12_smelting_t1` on Stone Smelter) while preserving all shipped IDs in
 * `contentRegistry` and `id-manifest.lock.json` for save compatibility.
 *
 * When a `skillFilter` is active, prefers the recipe belonging to that skill.
 */
export function dedupeWorkshopRecipes(
  recipes: readonly RecipeDef[],
  skillFilter?: ContentId | null
): RecipeDef[] {
  const bySignature = new Map<string, RecipeDef>();
  for (const recipe of recipes) {
    const sig = getRecipeDedupSignature(recipe);
    const existing = bySignature.get(sig);
    if (!existing) {
      bySignature.set(sig, recipe);
      continue;
    }
    if (skillFilter) {
      const existingMatches = existing.skillId === skillFilter ? 0 : 1;
      const nextMatches = recipe.skillId === skillFilter ? 0 : 1;
      if (existingMatches !== nextMatches) {
        if (nextMatches < existingMatches) {
          bySignature.set(sig, recipe);
        }
        continue;
      }
    }
    if (compareCanonicalRecipePreference(recipe, existing) < 0) {
      bySignature.set(sig, recipe);
    }
  }
  return Array.from(bySignature.values());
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
  const [onlyCraftable, setOnlyCraftable] = useState(false);
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [wtFilter, setWtFilter] = useState<WtFilterMode>('all');
  const [levelBandFilter, setLevelBandFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<RecipeSortMode>('level_asc');
  const [selectedRecipeId, setSelectedRecipeId] = useState<ContentId | null>(null);
  const [selectedTargetTiers, setSelectedTargetTiers] = useState<Record<string, ItemTierId>>({});
  const [collapsedBands, setCollapsedBands] = useState<Record<string, boolean>>({});
  const [legacySalvageModalOpen, setLegacySalvageModalOpen] = useState(false);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setSkillFilter(initialSkillId ?? null);
    if (initialStationId) {
      setSelectedStationId(initialStationId);
    } else if (initialSkillId) {
      const skillRec = allRecipes.find((r) => r.skillId === initialSkillId && r.stationReq);
      if (skillRec?.stationReq?.stationId) {
        setSelectedStationId(skillRec.stationReq.stationId);
      }
    }
  }, [initialSkillId, initialStationId, allRecipes]);

  const processingSkills = useMemo(
    () => contentRegistry.skills.all().filter((s) => s.category === 'processing'),
    []
  );

  const processingSkillIdSet = useMemo(
    () => new Set(processingSkills.map((s) => s.id)),
    [processingSkills]
  );

  const workshopRecipes = useMemo(
    () =>
      dedupeWorkshopRecipes(
        allRecipes.filter((r) => processingSkillIdSet.has(r.skillId)),
        skillFilter
      ),
    [allRecipes, processingSkillIdSet, skillFilter]
  );

  const stationRecipeCounts = useMemo(() => {
    const counts = new Map<ContentId, number>();
    for (const r of workshopRecipes) {
      const stId = r.stationReq?.stationId;
      if (stId) counts.set(stId, (counts.get(stId) ?? 0) + 1);
    }
    return counts;
  }, [workshopRecipes]);

  const pinnedIds = useMemo(
    () => new Set(saveState.account.codex?.pinnedIds ?? []),
    [saveState.account.codex?.pinnedIds]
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

  const legacySalvagePreview = useMemo(
    () => previewLegacyGearSalvage(saveState, activeChar, contentRegistry),
    [saveState, activeChar]
  );

  const recipeStatusMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getRecipeBlockingStatus>>();
    for (const rec of workshopRecipes) {
      const chosenTierRaw = selectedTargetTiers[rec.id];
      const eligible = getEligibleTargetCraftTiers(rec, contentRegistry);
      const activeTargetTier =
        chosenTierRaw && eligible.includes(chosenTierRaw) ? chosenTierRaw : undefined;
      map.set(
        rec.id,
        getRecipeBlockingStatus(
          rec,
          activeChar,
          saveState.account,
          contentRegistry,
          saveState.sharedBank.items,
          saveState.sharedBank.maxSlots,
          activeTargetTier
        )
      );
    }
    return map;
  }, [workshopRecipes, activeChar, saveState.account, saveState.sharedBank, selectedTargetTiers]);

  const craftableCount = useMemo(() => {
    let c = 0;
    for (const st of recipeStatusMap.values()) {
      if (st.canCraft) c += 1;
    }
    return c;
  }, [recipeStatusMap]);

  const pinnedWorkshopCount = useMemo(
    () => workshopRecipes.filter((r) => pinnedIds.has(r.id)).length,
    [workshopRecipes, pinnedIds]
  );

  const selectedStationDef =
    selectedStationId === 'all' ? undefined : contentRegistry.stations.get(selectedStationId);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    const list = workshopRecipes.filter((r) => {
      if (selectedStationId !== 'all' && r.stationReq?.stationId !== selectedStationId) {
        return false;
      }
      if (skillFilter && r.skillId !== skillFilter) return false;
      if (!matchesRecipeKindFilter(r, recipeKindFilter)) return false;
      if (onlyPinned && !pinnedIds.has(r.id)) return false;
      const st = recipeStatusMap.get(r.id);
      if (onlyCraftable && !st?.canCraft) return false;
      if (wtFilter === 'unlocked' && st?.missingWorldTier) return false;
      if (wtFilter === 'wt5' && (st?.requiredWorldTier ?? 0) < 5) return false;
      if (wtFilter === 'wt8' && (st?.requiredWorldTier ?? 0) < 8) return false;
      if (levelBandFilter !== 'all') {
        const band = findBandForLevel(r.levelReq);
        if (band.id !== levelBandFilter) return false;
      }
      if (!q) return true;
      const name = contentRegistry.strings.t(r.nameKey).toLowerCase();
      return (
        name.includes(q) ||
        r.skillId.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'name_asc') {
        return contentRegistry.strings
          .t(a.nameKey)
          .localeCompare(contentRegistry.strings.t(b.nameKey));
      }
      if (sortBy === 'level_desc') {
        return b.levelReq - a.levelReq || a.id.localeCompare(b.id);
      }
      if (sortBy === 'xp_desc') {
        return b.xp - a.xp || a.levelReq - b.levelReq;
      }
      return compareByLevelTierName(
        {
          level: a.levelReq,
          tier: a.toolReq?.minTier ?? a.stationReq?.minTier ?? 0,
          name: contentRegistry.strings.t(a.nameKey),
          id: a.id,
        },
        {
          level: b.levelReq,
          tier: b.toolReq?.minTier ?? b.stationReq?.minTier ?? 0,
          name: contentRegistry.strings.t(b.nameKey),
          id: b.id,
        }
      );
    });
    return sorted;
  }, [
    workshopRecipes,
    selectedStationId,
    skillFilter,
    recipeKindFilter,
    onlyPinned,
    pinnedIds,
    onlyCraftable,
    wtFilter,
    levelBandFilter,
    recipeSearch,
    recipeStatusMap,
    sortBy,
  ]);

  const groupedRecipesByBand = useMemo(() => {
    const groups = new Map<string, { band: LevelBandDef; recipes: RecipeDef[] }>();
    for (const band of WORKSHOP_LEVEL_BANDS) {
      groups.set(band.id, { band, recipes: [] });
    }
    for (const rec of filteredRecipes) {
      const band = findBandForLevel(rec.levelReq);
      groups.get(band.id)!.recipes.push(rec);
    }
    return Array.from(groups.values()).filter((g) => g.recipes.length > 0);
  }, [filteredRecipes]);

  const activeSelectedRecipe = useMemo(() => {
    if (selectedRecipeId) {
      const match = filteredRecipes.find((r) => r.id === selectedRecipeId);
      if (match) return match;
    }
    return filteredRecipes[0] ?? null;
  }, [filteredRecipes, selectedRecipeId]);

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

  // Exact required left-rail order:
  // 1. Processing Skills, 2. Stations & Recipes, 3. Passives, 4. Crafting DAG
  const navItems: readonly { id: WorkshopSubTab; label: string; count: string; icon: typeof Hammer }[] = [
    {
      id: 'skills',
      label: 'Processing Skills',
      count: String(processingSkills.length),
      icon: Anvil,
    },
    {
      id: 'craft',
      label: 'Stations & Recipes',
      count: String(workshopRecipes.length),
      icon: Hammer,
    },
    {
      id: 'passives',
      label: 'Passives',
      count: `${activeChar.passiveSlots.filter((s) => Boolean(s.passiveId)).length}/${activeChar.unlockedPassiveSlotCount}`,
      icon: Sparkles,
    },
    {
      id: 'dag',
      label: 'Crafting DAG',
      count: 'Live',
      icon: GitBranch,
    },
  ];

  const toggleBand = (bandId: string) => {
    setCollapsedBands((prev) => ({ ...prev, [bandId]: !prev[bandId] }));
  };

  const togglePin = (recipeId: ContentId) => {
    sendIntent({ type: 'CODEX_TOGGLE_PIN', entryId: recipeId });
  };

  const renderInspectorPane = (rec: RecipeDef | null) => {
    if (!rec) {
      return (
        <div
          data-testid="workshop-inspector-empty"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)]"
        >
          Select a recipe from the list to inspect material costs, Quality Score, and World Tier
          requirements.
        </div>
      );
    }

    const eligibleTargetTiers = getEligibleTargetCraftTiers(rec, contentRegistry);
    const chosenTierRaw = selectedTargetTiers[rec.id];
    const activeTargetTier: ItemTierId | undefined =
      chosenTierRaw && eligibleTargetTiers.includes(chosenTierRaw) ? chosenTierRaw : undefined;
    const targetPreview = computeTargetTierCraftPreview({
      recipe: rec,
      targetTier: activeTargetTier,
      character: activeChar,
      account: saveState.account,
      bankItems: saveState.sharedBank.items,
      registry: contentRegistry,
    });
    const status =
      recipeStatusMap.get(rec.id) ??
      getRecipeBlockingStatus(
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
    const matDef = outDef?.materialId ? contentRegistry.materials.get(outDef.materialId) : undefined;
    const stationSpeedBonus = rec.stationReq
      ? getStationSpeedBonusPct(rec.stationReq.stationId, stationTier, contentRegistry)
      : 0;
    const effectiveCraftTicks = computeEffectiveDurationTicks(rec.durationTicks, stationSpeedBonus);
    const rarityPreview = activeTargetTier
      ? {
          label: `Target ${TIER_LABELS[activeTargetTier]} (${targetPreview.materialMultiplier}× mats)`,
          isGuaranteed: true,
        }
      : previewRecipeInputRarity(rec, activeChar.inventory, saveState.sharedBank.items);
    const isRunning =
      activeChar.activeTask.kind === 'craft' && activeChar.activeTask.targetId === rec.id;
    const isPinned = pinnedIds.has(rec.id);

    return (
      <aside
        data-testid="workshop-inspector-pane"
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4 h-fit"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AssetCrest
              imageKey={outDef?.imageKey ?? 'item_ingot'}
              alt={contentRegistry.strings.t(rec.nameKey)}
              sizeClass="w-12 h-12 shrink-0"
            />
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)] leading-snug">
                {contentRegistry.strings.t(rec.nameKey)}
              </h3>
              <div className="text-xs text-[var(--text-secondary)] font-mono-num mt-0.5">
                {rec.skillId} Lv {rec.levelReq} · {formatTicksDuration(effectiveCraftTicks)} · +
                {rec.xp} XP
              </div>
              <div className="text-[11px] font-mono-num text-[var(--accent-gold)] mt-0.5">
                QS {qsPreview.toFixed(2)}
                {matDef ? ` · Cap ${matDef.maxItemTierCeiling}` : ''} · M{effMastery}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid={`workshop-pin-btn-${rec.id}`}
            aria-label={isPinned ? 'Unpin recipe' : 'Pin recipe'}
            onClick={() => togglePin(rec.id)}
            className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-gold)] hover:border-[var(--accent-gold)] shrink-0"
          >
            {isPinned ? <PinOff className="h-4 w-4 text-[var(--accent-gold)]" /> : <Pin className="h-4 w-4" />}
          </button>
        </div>

        <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
          <div className="text-xs font-semibold text-[var(--text-primary)]">Materials &amp; Costs</div>
          <div className="space-y-1.5 text-xs">
            {targetPreview.effectiveInputs.map((inp) => {
              const def = contentRegistry.items.get(inp.itemId);
              const inBag = inventoryCounts.get(inp.itemId) ?? 0;
              const inBank = bankCounts.get(inp.itemId) ?? 0;
              const total = inBag + inBank;
              const enough = total >= inp.quantity;
              return (
                <div key={inp.itemId} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--text-secondary)]">
                    {def ? contentRegistry.strings.t(def.nameKey) : inp.itemId}
                  </span>
                  <span
                    className={`font-mono-num shrink-0 ${enough ? 'text-[var(--text-primary)]' : 'text-amber-300'}`}
                  >
                    {inp.quantity}× ({formatCompactNumber(total)}
                    {inBank > 0 ? ` · ${formatCompactNumber(inBank)} Bank` : ''})
                  </span>
                </div>
              );
            })}
            {rec.currencyCosts &&
              Object.entries(rec.currencyCosts)
                .filter(([, amt]) => (amt ?? 0) > 0)
                .map(([currencyId, amount]) => {
                  const owned =
                    saveState.account.currencies[
                      currencyId as keyof typeof saveState.account.currencies
                    ] ?? 0;
                  const label =
                    currencyId === 'resonance'
                      ? 'Resonance'
                      : currencyId === 'relic_shards'
                        ? 'Relic Shards'
                        : currencyId;
                  return (
                    <div key={currencyId} className="flex items-center justify-between gap-2 text-cyan-300">
                      <span>{label}</span>
                      <span className="font-mono-num">
                        {Number(amount).toLocaleString()} ({owned.toLocaleString()})
                      </span>
                    </div>
                  );
                })}
          </div>
          {rarityPreview && (
            <div className="text-xs text-[var(--text-secondary)] pt-1">
              Output Rarity:{' '}
              <span className={rarityPreview.isGuaranteed ? 'text-emerald-300' : 'text-sky-300'}>
                {rarityPreview.label}
              </span>
            </div>
          )}
        </div>

        {!status.canCraft && status.blockingReason && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {status.missingWorldTier && status.wtLockBadge && (
                <div className="font-bold">{status.wtLockBadge}</div>
              )}
              <div>{status.blockingReason}</div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={!status.canCraft}
            title={status.missingWorldTier ? status.blockingReason : undefined}
            onClick={() =>
              sendIntent({
                type: 'START_CRAFTING_RECIPE',
                recipeId: rec.id,
                targetTier: activeTargetTier,
              })
            }
            className="flex-1 min-h-[42px] px-4 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Hammer className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isRunning
                ? usePartyCraftCta
                  ? `Crafting (${lsParty.totalActiveCount})`
                  : 'Crafting'
                : status.canCraft
                  ? usePartyCraftCta
                    ? `Craft with Party (${lsParty.totalActiveCount})`
                    : 'Craft'
                  : status.missingWorldTier && status.wtLockBadge
                    ? status.wtLockBadge
                    : 'Blocked'}
            </span>
          </button>

          {queueUnlocked && (
            <button
              type="button"
              disabled={
                status.missingWorldTier ||
                status.missingLevel ||
                status.missingStation ||
                status.missingTool
              }
              title={status.missingWorldTier ? status.blockingReason : undefined}
              onClick={() =>
                sendIntent({
                  type: 'ENQUEUE_ACTION',
                  kind: 'craft',
                  targetId: rec.id,
                  stopCondition: { type: 'resource_exhausted' },
                })
              }
              className="min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              + Queue
            </button>
          )}

          {onOpenInCodex && (
            <button
              type="button"
              aria-label={`Inspect ${contentRegistry.strings.t(rec.nameKey)} in Codex`}
              onClick={() => onOpenInCodex(rec.id, 'crafting')}
              className="min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] hover:border-[var(--accent-gold)] flex items-center justify-center shrink-0"
            >
              <BookOpen className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Dry-Run Legacy Gear Salvage Action */}
        <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">Legacy Gear Cleanup</span>
            <span className="font-mono-num text-[var(--text-secondary)]">
              {legacySalvagePreview.eligibleCount} eligible
            </span>
          </div>
          <button
            type="button"
            data-testid="workshop-salvage-legacy-btn"
            disabled={legacySalvagePreview.eligibleCount === 0}
            onClick={() => setLegacySalvageModalOpen(true)}
            className="w-full min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)] flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Recycle className="h-3.5 w-3.5 shrink-0" />
            <span>Salvage All Legacy Gear</span>
          </button>
        </div>
      </aside>
    );
  };

  return (
    <div className="space-y-4" data-testid="workshop-view">
      {/* Compact Codex-Style Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Workshop</h2>
          <p className="text-xs text-[var(--text-secondary)] font-mono-num">
            {processingSkills.length} Processing skills · {workshopRecipes.length} recipes ·{' '}
            {craftableCount} craftable · {pinnedWorkshopCount} pinned · {allStations.length}{' '}
            stations · Draws materials from Carried Bag &amp; Shared Bank automatically ·{' '}
            {legacySalvagePreview.eligibleCount} legacy salvageable
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lsParty.active ? (
            <button
              type="button"
              data-testid="lifeskill-party-status-chip"
              onClick={() => onOpenParty?.()}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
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
              </span>
            </button>
          ) : (
            onOpenParty && (
              <button
                type="button"
                data-testid="lifeskill-open-party-btn"
                onClick={onOpenParty}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Open Party</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* 3-Column Codex Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-4 items-start">
        {/* LEFT RAIL — Exact Order: Processing Skills, Stations & Recipes, Passives, Crafting DAG */}
        <nav
          data-testid="workshop-left-rail"
          aria-label="Workshop sections"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 space-y-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`workshop-nav-${item.id}`}
                onClick={() => setSubTab(item.id)}
                className={`w-full min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0 truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {item.id === 'skills' || item.id === 'passives'
                      ? `${item.label} (${item.count})`
                      : item.label}
                  </span>
                </span>
                {item.id !== 'skills' && item.id !== 'passives' && (
                  <span className="font-mono-num text-[11px] opacity-80 shrink-0">{item.count}</span>
                )}
              </button>
            );
          })}

          {subTab === 'craft' && (
            <div className="border-t border-[var(--border-hairline)] mt-2 pt-2 space-y-1">
              <div className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                Workshop Stations ({allStations.length})
              </div>
              <button
                type="button"
                onClick={() => setSelectedStationId('all')}
                className={`w-full min-h-[44px] lg:min-h-[34px] px-2.5 rounded-lg text-xs flex items-center justify-between gap-2 ${
                  selectedStationId === 'all'
                    ? 'bg-[var(--bg-elevated)] text-[var(--accent-gold)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="truncate">Show All Recipes ({workshopRecipes.length})</span>
              </button>
              <div className="max-h-[320px] overflow-y-auto space-y-0.5 pr-0.5">
                {allStations.map((st) => {
                  const currentTier = saveState.account.workshopStations[st.id] ?? 0;
                  const isSelected = selectedStationId === st.id;
                  const stRecipes = stationRecipeCounts.get(st.id) ?? 0;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStationId(st.id)}
                      className={`w-full min-h-[44px] lg:min-h-[34px] px-2.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[var(--bg-elevated)] text-[var(--accent-gold)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate">{contentRegistry.strings.t(st.nameKey)}</span>
                      <span className="font-mono-num text-[10px] shrink-0">
                        T{currentTier} · {stRecipes}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {subTab === 'skills' && (
            <div
              data-testid="workshop-processing-bands"
              className="border-t border-[var(--border-hairline)] mt-2 pt-2 space-y-1 max-h-[360px] overflow-y-auto pr-0.5"
            >
              <div className="px-2 pb-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                Level Bands
              </div>
              {WORKSHOP_LEVEL_BANDS.map((band) => {
                const count = workshopRecipes.filter(
                  (r) => r.levelReq >= band.min && r.levelReq <= band.max
                ).length;
                const isCollapsed = Boolean(collapsedBands[band.id]);
                return (
                  <button
                    key={band.id}
                    type="button"
                    data-testid={`workshop-band-toggle-${band.id}`}
                    onClick={() => toggleBand(band.id)}
                    className="w-full min-h-[30px] px-2 rounded-lg text-[11px] flex items-center justify-between gap-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <span className="flex items-center gap-1 whitespace-nowrap">
                      {isCollapsed ? (
                        <ChevronRight className="h-3 w-3 shrink-0" />
                      ) : (
                        <ChevronDown className="h-3 w-3 shrink-0" />
                      )}
                      {band.label}
                    </span>
                    <span className="font-mono-num">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* CENTER + RIGHT AREA */}
        <div className="min-w-0 space-y-4">
          {subTab === 'dag' ? (
            <CraftingDagViewer
              saveState={saveState}
              activeChar={activeChar}
              sendIntent={sendIntent}
              onJumpToSkillAction={onJumpToSkillAction}
            />
          ) : subTab === 'skills' ? (
            <div className="space-y-4">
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
              {/* Collapsible Level-Band Index matching Hunting Grounds density */}
              <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Processing Level Bands (Lv 1–500)
                </h3>
                <div className="space-y-2">
                  {groupedRecipesByBand.map(({ band, recipes }) => {
                    const isCollapsed = Boolean(collapsedBands[band.id]);
                    return (
                      <div
                        key={band.id}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
                      >
                        <button
                          type="button"
                          onClick={() => toggleBand(band.id)}
                          className="w-full min-h-[36px] px-3 flex items-center justify-between text-xs font-semibold"
                        >
                          <span className="flex items-center gap-1.5">
                            {isCollapsed ? (
                              <ChevronRight className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {band.label}
                          </span>
                          <span className="font-mono-num text-[var(--text-secondary)]">
                            {recipes.length} recipes
                          </span>
                        </button>
                        {!isCollapsed && (
                          <div className="px-3 pb-2.5 pt-1 border-t border-[var(--border-hairline)] flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
                            {recipes.slice(0, 12).map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setSelectedRecipeId(r.id);
                                  setSelectedStationId(r.stationReq?.stationId ?? 'all');
                                  setSubTab('craft');
                                }}
                                className="hover:text-[var(--accent-gold)] font-mono-num"
                              >
                                {contentRegistry.strings.t(r.nameKey)} (Lv {r.levelReq})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : subTab === 'passives' ? (
            <div data-testid="workshop-lifeskill-passives" className="space-y-2">
              <div className="text-xs text-[var(--text-secondary)]">
                Lifeskill &amp; crafting passive perks only (Combat &amp; Subclass talent trees live
                on the Talents view).
              </div>
              <PassiveSlotsPanel
                saveState={saveState}
                activeChar={activeChar}
                sendIntent={sendIntent}
                focusSkillId={skillFilter ?? undefined}
              />
            </div>
          ) : (
            <>
              {/* Station Upgrade Card (full visible costs, Bag+Bank counts, prereqs & next-tier bonuses — no hover needed) */}
              {selectedStationDef && (() => {
                const currentTier = saveState.account.workshopStations[selectedStationDef.id] ?? 0;
                const nextTierDef = selectedStationDef.tiers.find((t) => t.tier === currentTier + 1);
                const curTierDef = selectedStationDef.tiers.find((t) => t.tier === currentTier);
                const canAffordGold =
                  !nextTierDef || activeChar.carriedGold >= nextTierDef.goldCost;
                const goldDeficit = nextTierDef
                  ? Math.max(0, nextTierDef.goldCost - activeChar.carriedGold)
                  : 0;
                const materialRows = nextTierDef
                  ? nextTierDef.buildCost.map((m) => {
                      const carried = inventoryCounts.get(m.itemId) ?? 0;
                      const inBank = bankCounts.get(m.itemId) ?? 0;
                      const total = carried + inBank;
                      const itemDef = contentRegistry.items.get(m.itemId);
                      const label = itemDef ? contentRegistry.strings.t(itemDef.nameKey) : m.itemId;
                      return {
                        itemId: m.itemId,
                        label,
                        needed: m.quantity,
                        carried,
                        inBank,
                        total,
                        met: total >= m.quantity,
                      };
                    })
                  : [];
                const hasMaterials = materialRows.every((row) => row.met);
                const tierSkillReq = (
                  nextTierDef as
                    | (typeof nextTierDef & { skillReq?: { skillId: ContentId; level: number } })
                    | undefined
                )?.skillReq;
                const playerReqSkillLv = tierSkillReq
                  ? activeChar.skills[tierSkillReq.skillId]?.level ?? 1
                  : 0;
                const meetsSkillReq = !tierSkillReq || playerReqSkillLv >= tierSkillReq.level;
                const canUpgrade = !!nextTierDef && canAffordGold && hasMaterials && meetsSkillReq;
                const qsDelta = nextTierDef
                  ? Number((nextTierDef.qsBonus - (curTierDef?.qsBonus ?? 0)).toFixed(2))
                  : 0;
                const speedDelta = nextTierDef
                  ? (nextTierDef.speedBonusPct ?? 0) - (curTierDef?.speedBonusPct ?? 0)
                  : 0;

                return (
                  <section
                    data-testid={`workshop-station-upgrade-card-${selectedStationDef.id}`}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <AssetCrest
                          imageKey={selectedStationDef.imageKey}
                          alt={contentRegistry.strings.t(selectedStationDef.nameKey)}
                          sizeClass="w-10 h-10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                            {contentRegistry.strings.t(selectedStationDef.nameKey)} · T{currentTier}/
                            {selectedStationDef.tiers.length}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] font-mono-num">
                            {curTierDef
                              ? `${contentRegistry.strings.t(curTierDef.nameKey)} · +${curTierDef.qsBonus.toFixed(2)} QS${
                                  (curTierDef.speedBonusPct ?? 0) > 0
                                    ? ` · +${curTierDef.speedBonusPct}% Speed`
                                    : ''
                                }`
                              : 'Not yet built'}
                          </div>
                        </div>
                      </div>
                      {nextTierDef ? (
                        <button
                          type="button"
                          data-testid={`workshop-station-upgrade-btn-${selectedStationDef.id}`}
                          disabled={!canUpgrade}
                          onClick={() =>
                            sendIntent({
                              type: 'BUILD_OR_UPGRADE_STATION',
                              stationId: selectedStationDef.id,
                            })
                          }
                          className="min-h-[44px] w-full sm:w-auto px-4 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {currentTier === 0
                            ? `Build T1 (${nextTierDef.goldCost}g)`
                            : `Upgrade to T${nextTierDef.tier} (${nextTierDef.goldCost}g)`}
                        </button>
                      ) : (
                        <div
                          data-testid={`workshop-station-max-badge-${selectedStationDef.id}`}
                          className="min-h-[36px] px-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0" /> Max Tier
                        </div>
                      )}
                    </div>

                    {nextTierDef && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-hairline)]">
                        {/* Upgrade Requirements */}
                        <div
                          data-testid={`station-upgrade-requirements-${selectedStationDef.id}`}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-3 space-y-2 min-w-0"
                        >
                          <div className="text-[11px] uppercase tracking-wider font-bold text-[var(--text-secondary)]">
                            {currentTier === 0
                              ? 'Build T1 Requirements'
                              : `Upgrade to T${nextTierDef.tier} Requirements`}
                          </div>

                          {/* Gold Cost */}
                          <div
                            data-testid={`station-upgrade-gold-${selectedStationDef.id}`}
                            className={`flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num ${
                              canAffordGold ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 font-semibold">
                              <Coins className="h-3.5 w-3.5 shrink-0" />
                              Gold: {nextTierDef.goldCost}g
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px]">
                              {canAffordGold ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  Carried {activeChar.carriedGold}g
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  Carried {activeChar.carriedGold}g (need +{goldDeficit}g)
                                </>
                              )}
                            </span>
                          </div>

                          {/* Material Costs */}
                          <div className="space-y-1.5">
                            {materialRows.length === 0 ? (
                              <div
                                data-testid={`station-upgrade-no-mats-${selectedStationDef.id}`}
                                className="text-xs text-[var(--text-secondary)] italic"
                              >
                                No extra materials required
                              </div>
                            ) : (
                              materialRows.map((row) => (
                                <div
                                  key={row.itemId}
                                  data-testid={`station-upgrade-mat-${selectedStationDef.id}-${row.itemId}`}
                                  className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs ${
                                    row.met ? 'text-emerald-300' : 'text-rose-300'
                                  }`}
                                >
                                  <span className="font-semibold min-w-0 truncate">
                                    {row.needed}× {row.label}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-num shrink-0">
                                    {row.met ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    ) : (
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    )}
                                    {row.total}/{row.needed} (Bag {row.carried} + Bank {row.inBank})
                                  </span>
                                </div>
                              ))
                            )}
                          </div>

                          {/* Skill / Level Prerequisite */}
                          <div
                            data-testid={`station-upgrade-prereq-${selectedStationDef.id}`}
                            className={`text-[11px] pt-1 border-t border-[var(--border-hairline)]/60 flex flex-wrap items-center justify-between gap-1 ${
                              tierSkillReq
                                ? meetsSkillReq
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {tierSkillReq ? (
                              <>
                                <span>
                                  Prerequisite: {tierSkillReq.skillId} Lv {tierSkillReq.level}
                                </span>
                                <span className="font-mono-num">
                                  {meetsSkillReq
                                    ? `Lv ${playerReqSkillLv} (Met)`
                                    : `Lv ${playerReqSkillLv} (Missing)`}
                                </span>
                              </>
                            ) : (
                              <span>Skill / Level Prerequisite: None</span>
                            )}
                          </div>
                        </div>

                        {/* Next-Tier Bonus Preview */}
                        <div
                          data-testid={`station-upgrade-bonuses-${selectedStationDef.id}`}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-3 space-y-2 min-w-0"
                        >
                          <div className="text-[11px] uppercase tracking-wider font-bold text-[var(--accent-gold)]">
                            T{nextTierDef.tier} Bonus Preview ·{' '}
                            {contentRegistry.strings.t(nextTierDef.nameKey)}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num">
                            <span className="text-[var(--text-primary)] font-semibold">
                              +{nextTierDef.qsBonus.toFixed(2)} QS
                              {currentTier > 0 && qsDelta > 0 ? ` (+${qsDelta.toFixed(2)})` : ''}
                            </span>
                            {(nextTierDef.speedBonusPct ?? 0) > 0 && (
                              <span className="text-cyan-300 font-semibold">
                                +{nextTierDef.speedBonusPct}% Speed
                                {currentTier > 0 && speedDelta > 0 ? ` (+${speedDelta}%)` : ''}
                              </span>
                            )}
                          </div>
                          {(nextTierDef.perks?.length ?? 0) > 0 && (
                            <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                              {(nextTierDef.perks ?? []).map((perk) => (
                                <li key={perk} className="flex items-start gap-1.5">
                                  <Sparkles className="h-3 w-3 text-[var(--accent-gold)] shrink-0 mt-0.5" />
                                  <span>{perk}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* MIDDLE LIST + RIGHT INSPECTOR */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
                <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 min-w-0">
                  {/* Search, Sort & Filter Toolbar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        aria-label="Search recipes"
                        value={recipeSearch}
                        onChange={(e) => setRecipeSearch(e.target.value)}
                        placeholder="Search recipes..."
                        className="w-full min-h-[36px] pl-8 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
                      />
                    </div>
                    <select
                      aria-label="Sort recipes"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as RecipeSortMode)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                    >
                      <option value="level_asc">Level (Low–High)</option>
                      <option value="level_desc">Level (High–Low)</option>
                      <option value="name_asc">Name (A–Z)</option>
                      <option value="xp_desc">XP (High–Low)</option>
                    </select>
                    <select
                      aria-label="Filter by level band"
                      value={levelBandFilter}
                      onChange={(e) => setLevelBandFilter(e.target.value)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                    >
                      <option value="all">All Levels</option>
                      {WORKSHOP_LEVEL_BANDS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Interactive Segmented Filter Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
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
                          className={`min-h-[44px] lg:min-h-[30px] px-3 lg:px-2.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
                            recipeKindFilter === f.id
                              ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setOnlyCraftable((v) => !v)}
                      className={`min-h-[44px] lg:min-h-[32px] px-3 lg:px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                        onlyCraftable
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Craftable
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyPinned((v) => !v)}
                      className={`min-h-[44px] lg:min-h-[32px] px-3 lg:px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                        onlyPinned
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Pinned
                    </button>
                    <select
                      aria-label="Filter by World Tier"
                      value={wtFilter}
                      onChange={(e) => setWtFilter(e.target.value as WtFilterMode)}
                      className="min-h-[44px] lg:min-h-[32px] px-2.5 lg:px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                    >
                      <option value="all">All WT</option>
                      <option value="unlocked">Unlocked WT</option>
                      <option value="wt5">WT 5+</option>
                      <option value="wt8">WT 8+</option>
                    </select>
                    {skillFilter && (
                      <button
                        type="button"
                        onClick={() => setSkillFilter(null)}
                        className="min-h-[44px] lg:min-h-[32px] px-3 lg:px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs text-[var(--accent-gold)] whitespace-nowrap shrink-0"
                      >
                        Clear {skillFilter}
                      </button>
                    )}
                  </div>

                  {/* Recipe List */}
                  {filteredRecipes.length === 0 ? (
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 text-center text-xs text-[var(--text-secondary)]">
                      No recipes match your filters. Try adjusting the station, search, or WT
                      filter.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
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
                          account: saveState.account,
                          bankItems: saveState.sharedBank.items,
                          registry: contentRegistry,
                        });
                        const status =
                          recipeStatusMap.get(rec.id) ??
                          getRecipeBlockingStatus(
                            rec,
                            activeChar,
                            saveState.account,
                            contentRegistry,
                            saveState.sharedBank.items,
                            saveState.sharedBank.maxSlots,
                            activeTargetTier
                          );
                        const outDef = contentRegistry.items.get(rec.outputs[0]?.itemId ?? '');
                        const isSelected = activeSelectedRecipe?.id === rec.id;
                        const isRunning =
                          activeChar.activeTask.kind === 'craft' &&
                          activeChar.activeTask.targetId === rec.id;

                        return (
                          <div
                            key={rec.id}
                            onClick={() => setSelectedRecipeId(rec.id)}
                            className={`rounded-lg border p-3 space-y-2 cursor-pointer transition-colors ${
                              isSelected || isRunning
                                ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/65 hover:border-[var(--accent-gold)]/55'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <AssetCrest
                                  imageKey={outDef?.imageKey ?? 'item_ingot'}
                                  alt={contentRegistry.strings.t(rec.nameKey)}
                                  sizeClass="w-9 h-9 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                                    {contentRegistry.strings.t(rec.nameKey)}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                                    {rec.skillId} Lv {rec.levelReq} · +{rec.xp} XP
                                    {pinnedIds.has(rec.id) ? ' · Pinned' : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {status.missingWorldTier && status.wtLockBadge && (
                                  <span
                                    data-testid={`workshop-wt-lock-${rec.id}`}
                                    title={status.blockingReason}
                                    className="text-[11px] font-bold text-amber-200 whitespace-nowrap"
                                  >
                                    {status.wtLockBadge}
                                  </span>
                                )}
                                {onOpenInCodex && (
                                  <button
                                    type="button"
                                    data-testid={`workshop-recipe-codex-${rec.id}`}
                                    aria-label={`Open ${contentRegistry.strings.t(rec.nameKey)} in Codex`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenInCodex(rec.id, 'crafting');
                                    }}
                                    className="min-h-[30px] min-w-[30px] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-gold)] flex items-center justify-center"
                                  >
                                    <BookOpen className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div
                                data-testid={`workshop-recipe-costs-${rec.id}`}
                                className="text-[var(--text-secondary)] min-w-0 break-words"
                              >
                                {targetPreview.effectiveInputs
                                  .map((inp) => {
                                    const def = contentRegistry.items.get(inp.itemId);
                                    return `${inp.quantity}× ${def ? contentRegistry.strings.t(def.nameKey) : inp.itemId}`;
                                  })
                                  .join(', ')}
                              </div>

                              {targetPreview.fixedRarityLock || eligibleTargetTiers.length <= 1 ? (
                                <span
                                  data-testid={`workshop-fixed-tier-${rec.id}`}
                                  className="font-mono-num text-[11px] text-[var(--accent-gold)] shrink-0"
                                >
                                  {TIER_LABELS[targetPreview.fixedRarityLock ?? eligibleTargetTiers[0] ?? 'common']}
                                </span>
                              ) : (
                                <select
                                  aria-label={`Target rarity for ${contentRegistry.strings.t(rec.nameKey)}`}
                                  data-testid={`workshop-target-tier-${rec.id}`}
                                  value={activeTargetTier ?? 'auto'}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedTargetTiers((prev) => {
                                      const next = { ...prev };
                                      if (val === 'auto') delete next[rec.id];
                                      else next[rec.id] = val as ItemTierId;
                                      return next;
                                    });
                                  }}
                                  className="min-h-[28px] px-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold"
                                >
                                  <option value="auto">Auto</option>
                                  {eligibleTargetTiers.map((tierId) => (
                                    <option key={tierId} value={tierId}>
                                      {TIER_LABELS[tierId]}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                data-testid={`workshop-recipe-cta-${rec.id}`}
                                disabled={!status.canCraft}
                                title={status.missingWorldTier ? status.blockingReason : undefined}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  sendIntent({
                                    type: 'START_CRAFTING_RECIPE',
                                    recipeId: rec.id,
                                    targetTier: activeTargetTier,
                                  });
                                }}
                                className="flex-1 min-h-[34px] px-3 rounded-md bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Hammer className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {isRunning
                                    ? 'Crafting'
                                    : status.canCraft
                                      ? usePartyCraftCta
                                        ? `Craft with Party (${lsParty.totalActiveCount})`
                                        : 'Craft'
                                      : status.missingWorldTier && status.wtLockBadge
                                        ? status.wtLockBadge
                                        : 'Blocked'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* RIGHT INSPECTOR PANE */}
                {renderInspectorPane(activeSelectedRecipe)}
              </div>

              {/* Compact Salvage Bench */}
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
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold">
                          Quick Salvage Bench ({salvageableItems.length} Unlocked)
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Reclaim materials and Salvaging XP from surplus unlocked bag gear.
                        </p>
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
                          className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45"
                        >
                          <Recycle className="h-3.5 w-3.5" />
                          Bulk Salvage &lt;= Uncommon ({workshopBulkPreview.totalItemCount} · +
                          {formatCompactNumber(workshopBulkPreview.totalXp)} XP)
                        </button>
                      )}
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
      </div>

      {/* Dry-Run Confirmation Modal: Salvage All Legacy Gear */}
      {legacySalvageModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Salvage All Legacy Gear"
          data-testid="workshop-legacy-salvage-modal"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-base font-bold">Salvage All Legacy Gear</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setLegacySalvageModalOpen(false)}
                className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Dry-run preview (read-only). Equipped items, Heirloom Vault items, locked items, and
              quest items are always skipped.
            </p>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5 text-xs font-mono-num">
              <div className="flex justify-between">
                <span>Eligible legacy items</span>
                <span>{legacySalvagePreview.eligibleCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Estimated gold refund</span>
                <span>{legacySalvagePreview.estimatedGold.toLocaleString()}g</span>
              </div>
              <div className="flex justify-between">
                <span>Estimated materials</span>
                <span>
                  {legacySalvagePreview.estimatedMaterials.reduce((s, m) => s + m.quantity, 0)}
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Skipped (Locked / Heirloom / Quest)</span>
                <span>
                  {legacySalvagePreview.skippedLocked} / {legacySalvagePreview.skippedHeirloom} /{' '}
                  {legacySalvagePreview.skippedQuest}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLegacySalvageModalOpen(false)}
                className="min-h-[38px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="workshop-legacy-salvage-confirm-btn"
                disabled={legacySalvagePreview.eligibleCount === 0}
                onClick={() => {
                  sendIntent({ type: 'SALVAGE_ALL_LEGACY_GEAR' });
                  setLegacySalvageModalOpen(false);
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45"
              >
                Confirm Salvage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
