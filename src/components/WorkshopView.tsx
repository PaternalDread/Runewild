import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anvil,
  CheckCircle2,
  GitBranch,
  Hammer,
  Recycle,
  Search,
  Wrench,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { CraftingDagViewer } from './CraftingDagViewer';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import {
  computeQualityScore,
  computeRepairCost,
  computeSalvageOutputs,
  getDefaultToolTypeForSkill,
  getMilestoneQsBonus,
  getRecipeBlockingStatus,
} from '../sim/crafting';
import { TOOL_BELT_SLOTS } from '../sim/inventory';
import { isToolTypeLockedByActiveOrPassive } from '../sim/inventoryRules';
import { getEffectiveMasteryLevel } from '../sim/xp';
import { formatCompactNumber } from '../utils/formatters';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  RecipeDef,
  SaveState,
} from '../types/schema';

interface WorkshopViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToSkillAction?: (skillId: ContentId) => void;
}

type WorkshopSubTab = 'craft' | 'dag';
type RecipeKindFilter = 'all' | 'refined' | 'equipment' | 'tool' | 'consumable';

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
}: WorkshopViewProps) {
  const [subTab, setSubTab] = useState<WorkshopSubTab>('craft');
  const [recipeKindFilter, setRecipeKindFilter] = useState<RecipeKindFilter>('all');
  const [recipeSkillFilter, setRecipeSkillFilter] = useState<'all' | ContentId>('all');
  const [recipeSearch, setRecipeSearch] = useState('');

  const allStations = useMemo(() => contentRegistry.stations.all(), []);
  const allRecipes = useMemo(() => contentRegistry.recipes.all(), []);
  const craftingSkills = useMemo(() => {
    const skillIds = new Set<ContentId>();
    for (const r of allRecipes) skillIds.add(r.skillId);
    return contentRegistry.skills.all().filter((s) => skillIds.has(s.id));
  }, [allRecipes]);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    return allRecipes.filter((r) => {
      if (recipeSkillFilter !== 'all' && r.skillId !== recipeSkillFilter) return false;
      if (!matchesRecipeKindFilter(r, recipeKindFilter)) return false;
      if (!q) return true;
      const name = contentRegistry.strings.t(r.nameKey).toLowerCase();
      return name.includes(q) || r.skillId.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    });
  }, [allRecipes, recipeSkillFilter, recipeKindFilter, recipeSearch]);

  const sortedToolSlots = useMemo(() => {
    return [...TOOL_BELT_SLOTS].sort((a, b) => {
      const hasA = activeChar.toolBelt[a] ? 0 : 1;
      const hasB = activeChar.toolBelt[b] ? 0 : 1;
      return hasA - hasB;
    });
  }, [activeChar.toolBelt]);
  const equippedToolCount = useMemo(
    () => TOOL_BELT_SLOTS.filter((slot) => !!activeChar.toolBelt[slot]).length,
    [activeChar.toolBelt]
  );

  const inventoryCounts = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of activeChar.inventory) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [activeChar.inventory]);

  const queueUnlocked = saveState.account.unlockedAutomationIds.includes('action_queue');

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Workshop</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {allStations.length} global stations, {craftingSkills.length} artisan professions,
            T1–T12 crafting chains, tool upkeep, and dependency graph
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('craft')}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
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
            onClick={() => setSubTab('dag')}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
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

      {subTab === 'dag' ? (
        <CraftingDagViewer
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          onJumpToSkillAction={onJumpToSkillAction}
        />
      ) : (
        <>
          {/* Global Stations (Build & Upgrade) */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Anvil className="h-5 w-5 text-[var(--accent-gold)]" />
              <div>
                <h3 className="font-display text-base font-bold">
                  Workshop Stations ({allStations.length})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Account-wide unlocks that raise crafting Quality Score and unlock higher-tier
                  recipes
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
              {allStations.map((st) => {
                const currentTier = saveState.account.workshopStations[st.id] ?? 0;
                const nextTierDef = st.tiers.find((t) => t.tier === currentTier + 1);
                const curTierDef = st.tiers.find((t) => t.tier === currentTier);
                const canAffordGold =
                  !nextTierDef || activeChar.carriedGold >= nextTierDef.goldCost;
                const hasMaterials =
                  !nextTierDef ||
                  nextTierDef.buildCost.every(
                    (m) => (inventoryCounts.get(m.itemId) ?? 0) >= m.quantity
                  );
                const canUpgrade = !!nextTierDef && canAffordGold && hasMaterials;

                return (
                  <div
                    key={st.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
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
                          Tier {currentTier}/{st.tiers.length}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                        {curTierDef
                          ? `${contentRegistry.strings.t(curTierDef.nameKey)} · +${curTierDef.qsBonus} QS`
                          : 'Not yet built'}
                      </div>
                      {nextTierDef && (
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Next (T{nextTierDef.tier}): {nextTierDef.goldCost}g
                          {nextTierDef.buildCost.length > 0 &&
                            ` · ${nextTierDef.buildCost
                              .map((m) => {
                                const def = contentRegistry.items.get(m.itemId);
                                return `${m.quantity}× ${
                                  def ? contentRegistry.strings.t(def.nameKey) : m.itemId
                                } (${formatCompactNumber(inventoryCounts.get(m.itemId) ?? 0)})`;
                              })
                              .join(', ')}`}
                        </div>
                      )}
                    </div>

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
                        className="w-full min-h-[44px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {currentTier === 0
                          ? `Build Tier 1 (${nextTierDef.goldCost}g)`
                          : `Upgrade to T${nextTierDef.tier} (${nextTierDef.goldCost}g)`}
                      </button>
                    ) : (
                      <div className="min-h-[40px] rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> Max Tier
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Filterable Recipes */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  Recipes ({filteredRecipes.length}/{allRecipes.length})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Quality Score scales tier output up to the material ceiling
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[160px] flex-1 sm:flex-initial">
                  <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Search recipes"
                    value={recipeSearch}
                    onChange={(e) => setRecipeSearch(e.target.value)}
                    placeholder="Search recipes..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
                  />
                </div>
                <select
                  aria-label="Filter recipes by profession"
                  value={recipeSkillFilter}
                  onChange={(e) => setRecipeSkillFilter(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
                >
                  <option value="all">All Professions ({craftingSkills.length})</option>
                  {craftingSkills.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {contentRegistry.strings.t(sk.nameKey)}
                    </option>
                  ))}
                </select>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
              {filteredRecipes.map((rec) => {
                const status = getRecipeBlockingStatus(
                  rec,
                  activeChar,
                  saveState.account,
                  contentRegistry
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
                const qsPreview = computeQualityScore({
                  skillLevel: skillLv,
                  levelReq: rec.levelReq,
                  effectiveMasteryLevel: effMastery,
                  toolTier: toolDef?.tier ?? 0,
                  stationTier,
                  milestoneQsBonus: getMilestoneQsBonus(saveState.account, contentRegistry),
                });
                const matDef = outDef?.materialId
                  ? contentRegistry.materials.get(outDef.materialId)
                  : undefined;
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
                            {rec.skillId} Lv {rec.levelReq} · {formatTicksDuration(rec.durationTicks)}{' '}
                            · +{rec.xp} XP
                          </div>
                          <div className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                            QS {qsPreview.toFixed(2)}
                            {matDef ? ` · Cap ${matDef.maxItemTierCeiling}` : ''}
                            {` · M${effMastery}`}
                            {rec.allowsHighTierCraft ? ' · Artifact/Transcendent' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Ingredients:{' '}
                        {rec.inputs
                          .map((inp) => {
                            const def = contentRegistry.items.get(inp.itemId);
                            const owned = inventoryCounts.get(inp.itemId) ?? 0;
                            return `${inp.quantity}× ${
                              def ? contentRegistry.strings.t(def.nameKey) : inp.itemId
                            } (${formatCompactNumber(owned)})`;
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
                        disabled={!status.canCraft}
                        onClick={() =>
                          sendIntent({ type: 'START_CRAFTING_RECIPE', recipeId: rec.id })
                        }
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {isRunning ? 'Crafting' : status.canCraft ? 'Craft' : 'Blocked'}
                      </button>

                      {queueUnlocked && (
                        <button
                          type="button"
                          disabled={status.missingLevel || status.missingStation || status.missingTool}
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
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Tool Belt Durability, Repair & Quick Salvage */}
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Wrench className="h-5 w-5 text-[var(--accent-gold)]" />
              <div>
                <h3 className="font-display text-base font-bold">
                  Tool Belt ({equippedToolCount}/{TOOL_BELT_SLOTS.length} Equipped) &amp; Salvage
                  Bench
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Maintain crafted tools across all gathering &amp; artisan professions and reclaim
                  materials from surplus gear
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {sortedToolSlots.map((toolType) => {
                const inst = activeChar.toolBelt[toolType];
                const itemDef = inst ? contentRegistry.items.get(inst.itemId) : undefined;
                const toolDef = inst
                  ? contentRegistry.tools.all().find((t) => t.itemId === inst.itemId)
                  : undefined;
                const cost = inst && itemDef ? computeRepairCost(itemDef, inst, 'workshop') : null;
                const canRepair =
                  !!cost &&
                  cost.needed > 0 &&
                  activeChar.carriedGold >= cost.goldCost &&
                  (!cost.materialItemId ||
                    (inventoryCounts.get(cost.materialItemId) ?? 0) >= cost.materialQty);
                const locked = isToolTypeLockedByActiveOrPassive(activeChar, toolType);
                const maxDur = inst?.maxDurability ?? toolDef?.maxDurability ?? 1;
                const curDur = inst?.durability ?? maxDur;
                const pct = Math.max(0, Math.min(100, Math.round((curDur / maxDur) * 100)));

                return (
                  <div
                    key={toolType}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                      <span>{toolType}</span>
                      {toolDef && (
                        <span className="font-mono-num text-[var(--accent-gold)]">
                          T{toolDef.tier}
                        </span>
                      )}
                    </div>
                    {inst && itemDef && toolDef ? (
                      <>
                        <div className="text-xs font-bold truncate">
                          {contentRegistry.strings.t(itemDef.nameKey)}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                          +{toolDef.speedBonusPct}% spd · +{toolDef.qsBonus} QS · {curDur}/{maxDur}
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                          <div
                            className="h-full origin-left"
                            style={{
                              transform: `scaleX(${pct / 100})`,
                              backgroundColor: pct > 25 ? '#10B981' : '#EF4444',
                            }}
                          />
                        </div>
                        {cost && cost.needed > 0 && (
                          <button
                            type="button"
                            disabled={!canRepair}
                            onClick={() =>
                              sendIntent({ type: 'REPAIR_TOOL', toolType, mode: 'workshop' })
                            }
                            className="w-full min-h-[40px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45"
                          >
                            Repair ({cost.goldCost}g)
                          </button>
                        )}
                        {locked && (
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            In use by active or passive task
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-xs text-[var(--text-secondary)] py-2">
                        No {toolType} equipped
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {salvageableItems.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Recycle className="h-4 w-4 text-[var(--accent-gold)]" />
                  Quick Salvage (Unlocked Bag Gear)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {salvageableItems.slice(0, 9).map((inst) => {
                    const def = contentRegistry.items.get(inst.itemId);
                    if (!def) return null;
                    const out = computeSalvageOutputs(def, inst.tier, contentRegistry);
                    return (
                      <div
                        key={inst.instanceId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {contentRegistry.strings.t(def.nameKey)} ×
                            {formatCompactNumber(inst.quantity)}
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--text-secondary)] truncate">
                            +{out.xpGained} XP ·{' '}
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
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
