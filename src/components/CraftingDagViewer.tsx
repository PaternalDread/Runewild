import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Hammer,
  ListTree,
  Maximize2,
  Minus,
  Pickaxe,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import { getRecipeBlockingStatus } from '../sim/crafting';
import { computeRecipePrerequisitePlan } from '../sim/craftingDag';
import { canStartAction } from '../sim/skills';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type {
  ActionDef,
  CharacterState,
  ContentId,
  GameIntent,
  ItemDef,
  RecipeDef,
  SaveState,
} from '../types/schema';

interface CraftingDagViewerProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToSkillAction?: (skillId: ContentId) => void;
}

type DagViewMode = 'graph' | 'list';
type DagSkillFilter = 'all' | ContentId;
type DagTierFilter = 'all' | '1' | '2' | '3' | '4' | '5' | '6' | 'high';

interface DagNodeData {
  itemId: ContentId;
  itemDef: ItemDef;
  recipe?: RecipeDef;
  gatherAction?: ActionDef;
  depth: number;
  tierIndex: number;
  ingredientIds: ContentId[];
}

interface PositionedNode extends DagNodeData {
  x: number;
  y: number;
}

const NODE_W = 200;
const NODE_H = 84;
const COL_GAP = 64;
const ROW_GAP = 22;
const PAD_X = 28;
const PAD_Y = 28;

function getItemTierIndex(itemDef: ItemDef): number {
  if (itemDef.materialId) {
    return contentRegistry.materials.get(itemDef.materialId)?.tierIndex ?? 1;
  }
  const id = itemDef.id;
  if (
    id.includes('gold') ||
    id.includes('ironwood') ||
    id.includes('sturgeon') ||
    id.includes('bloodmoss') ||
    id.includes('wyvern') ||
    id.includes('runesilk') ||
    id.includes('obsidian') ||
    id.includes('diamond')
  ) {
    return 6;
  }
  if (
    id.includes('silver') ||
    id.includes('yew') ||
    id.includes('barracuda') ||
    id.includes('frostleaf') ||
    id.includes('drake') ||
    id.includes('gossamer') ||
    id.includes('marble') ||
    id.includes('amethyst')
  ) {
    return 5;
  }
  if (id.includes('steel') || id.includes('feast') || id.includes('coal') || id.includes('maple')) {
    return 4;
  }
  if (id.includes('iron') || id.includes('ash') || id.includes('stew')) return 3;
  if (id.includes('bronze') || id.includes('tin') || id.includes('oak') || id.includes('skewer')) {
    return 2;
  }
  return 1;
}

function getBlockingBadges(
  node: DagNodeData,
  activeChar: CharacterState,
  saveState: SaveState
): { label: string; kind: 'ok' | 'block' }[] {
  if (node.recipe) {
    const status = getRecipeBlockingStatus(
      node.recipe,
      activeChar,
      saveState.account,
      contentRegistry,
      saveState.sharedBank.items
    );
    if (status.canCraft) {
      return [{ label: 'Ready', kind: 'ok' }];
    }
    const badges: { label: string; kind: 'ok' | 'block' }[] = [];
    if (status.missingLevel) {
      badges.push({
        label: `${node.recipe.skillId} Lv ${node.recipe.levelReq}`,
        kind: 'block',
      });
    }
    if (status.missingStation && status.requiredStationTier) {
      badges.push({
        label: `Station T${status.requiredStationTier}`,
        kind: 'block',
      });
    }
    if (status.missingTool && status.requiredToolTier) {
      badges.push({
        label: `Tool T${status.requiredToolTier}`,
        kind: 'block',
      });
    }
    if (status.missingInputs) {
      badges.push({ label: 'Need Mats', kind: 'block' });
    }
    if (status.inventoryFull) {
      badges.push({ label: 'Bag Full', kind: 'block' });
    }
    return badges;
  }

  if (node.gatherAction) {
    const ok = canStartAction(node.gatherAction, activeChar, saveState.account, contentRegistry);
    if (ok) {
      return [{ label: 'Gatherable', kind: 'ok' }];
    }
    return [{ label: `${node.gatherAction.skillId} Lv ${node.gatherAction.levelReq}`, kind: 'block' }];
  }

  return [{ label: 'Drop / Shop', kind: 'ok' }];
}

export function CraftingDagViewer({
  saveState,
  activeChar,
  sendIntent,
  onJumpToSkillAction,
}: CraftingDagViewerProps) {
  const [viewMode, setViewMode] = useState<DagViewMode>('graph');
  const [skillFilter, setSkillFilter] = useState<DagSkillFilter>('all');
  const [tierFilter, setTierFilter] = useState<DagTierFilter>('all');
  const [unlockedOnly, setUnlockedOnly] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [selectedTargetId, setSelectedTargetId] = useState<ContentId>('item_steel_longsword');
  const [breadcrumbIds, setBreadcrumbIds] = useState<ContentId[]>(['item_steel_longsword']);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const ownedByItem = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of activeChar.inventory) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [activeChar.inventory]);

  const bankOwnedByItem = useMemo(() => {
    const map = new Map<ContentId, number>();
    for (const inst of saveState.sharedBank.items) {
      map.set(inst.itemId, (map.get(inst.itemId) ?? 0) + inst.quantity);
    }
    return map;
  }, [saveState.sharedBank.items]);

  const craftingSkills = useMemo(() => {
    const ids = new Set<ContentId>();
    for (const r of contentRegistry.recipes.all()) ids.add(r.skillId);
    return contentRegistry.skills.all().filter((s) => ids.has(s.id));
  }, []);

  const { nodeMap, recipeByOutput } = useMemo(() => {
    const recipes = contentRegistry.recipes.all();
    const actions = contentRegistry.actions.all();
    const byOutput = new Map<ContentId, RecipeDef>();
    const gatherByOutput = new Map<ContentId, ActionDef>();

    for (const r of recipes) {
      const primary = r.outputs[0];
      if (primary && !byOutput.has(primary.itemId)) {
        byOutput.set(primary.itemId, r);
      }
    }
    for (const a of actions) {
      if (a.inputs.length > 0) continue;
      for (const out of a.outputs) {
        if (!gatherByOutput.has(out.itemId)) {
          gatherByOutput.set(out.itemId, a);
        }
      }
    }

    const relevantItemIds = new Set<ContentId>();
    for (const r of recipes) {
      for (const o of r.outputs) relevantItemIds.add(o.itemId);
      for (const inp of r.inputs) relevantItemIds.add(inp.itemId);
    }

    const depthMemo = new Map<ContentId, number>();
    const computeDepth = (itemId: ContentId, visiting = new Set<ContentId>()): number => {
      if (depthMemo.has(itemId)) return depthMemo.get(itemId)!;
      if (visiting.has(itemId)) return 0;
      visiting.add(itemId);
      const r = byOutput.get(itemId);
      if (!r || r.inputs.length === 0) {
        depthMemo.set(itemId, 0);
        return 0;
      }
      let maxParent = 0;
      for (const inp of r.inputs) {
        maxParent = Math.max(maxParent, computeDepth(inp.itemId, visiting) + 1);
      }
      depthMemo.set(itemId, maxParent);
      return maxParent;
    };

    const map = new Map<ContentId, DagNodeData>();
    for (const itemId of relevantItemIds) {
      const itemDef = contentRegistry.items.get(itemId);
      if (!itemDef) continue;
      const recipe = byOutput.get(itemId);
      const gatherAction = gatherByOutput.get(itemId);
      const depth = computeDepth(itemId);
      map.set(itemId, {
        itemId,
        itemDef,
        recipe,
        gatherAction,
        depth,
        tierIndex: getItemTierIndex(itemDef),
        ingredientIds: recipe ? recipe.inputs.map((i) => i.itemId) : [],
      });
    }

    return { nodeMap: map, recipeByOutput: byOutput };
  }, []);

  // Select-First: Filter selectable craftable items for the item picker
  const selectableItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const list: DagNodeData[] = [];
    for (const node of nodeMap.values()) {
      if (!node.recipe) continue;
      if (skillFilter !== 'all' && node.recipe.skillId !== skillFilter) continue;
      if (tierFilter !== 'all') {
        if (tierFilter === 'high') {
          if (node.tierIndex < 7) continue;
        } else if (String(node.tierIndex) !== tierFilter) {
          continue;
        }
      }
      if (unlockedOnly) {
        const st = getRecipeBlockingStatus(
          node.recipe,
          activeChar,
          saveState.account,
          contentRegistry,
          saveState.sharedBank.items
        );
        if (st.missingLevel || st.missingStation || st.missingTool) continue;
      }
      if (q) {
        const name = contentRegistry.strings.t(node.itemDef.nameKey).toLowerCase();
        if (!name.includes(q) && !node.itemId.toLowerCase().includes(q) && !node.recipe.skillId.toLowerCase().includes(q)) {
          continue;
        }
      }
      list.push(node);
    }
    return list.sort((a, b) => a.tierIndex - b.tierIndex || a.itemId.localeCompare(b.itemId));
  }, [
    nodeMap,
    skillFilter,
    tierFilter,
    unlockedOnly,
    itemSearch,
    activeChar,
    saveState.account,
    saveState.sharedBank.items,
  ]);

  const activeTargetId = useMemo<ContentId | null>(() => {
    if (selectableItems.some((n) => n.itemId === selectedTargetId)) {
      return selectedTargetId;
    }
    return selectableItems[0]?.itemId ?? null;
  }, [selectableItems, selectedTargetId]);

  // Build ONLY the selected target item's focused dependency tree (clean, zero clutter!)
  const visibleNodeIds = useMemo(() => {
    const included = new Set<ContentId>();
    if (!activeTargetId) return included;
    const addWithUpstream = (itemId: ContentId) => {
      if (included.has(itemId) || !nodeMap.has(itemId)) return;
      included.add(itemId);
      if (collapsedNodes[itemId]) return;
      const node = nodeMap.get(itemId)!;
      for (const dep of node.ingredientIds) {
        addWithUpstream(dep);
      }
    };
    addWithUpstream(activeTargetId);
    return included;
  }, [activeTargetId, nodeMap, collapsedNodes]);

  const dependentSkills = useMemo(() => {
    const skillIds = new Set<ContentId>();
    for (const id of visibleNodeIds) {
      const node = nodeMap.get(id);
      if (node?.recipe) skillIds.add(node.recipe.skillId);
      if (node?.gatherAction) skillIds.add(node.gatherAction.skillId);
    }
    return [...skillIds]
      .map((id) => contentRegistry.skills.get(id))
      .filter((s): s is NonNullable<typeof s> => !!s);
  }, [visibleNodeIds, nodeMap]);

  const focusedItemId = useMemo<ContentId | null>(() => {
    for (let i = breadcrumbIds.length - 1; i >= 0; i--) {
      if (visibleNodeIds.has(breadcrumbIds[i])) {
        return breadcrumbIds[i];
      }
    }
    return activeTargetId;
  }, [breadcrumbIds, visibleNodeIds, activeTargetId]);

  const focusedChainIds = useMemo(() => {
    const set = new Set<ContentId>();
    if (!focusedItemId) return set;
    const visit = (id: ContentId) => {
      if (set.has(id)) return;
      set.add(id);
      const n = nodeMap.get(id);
      if (!n) return;
      for (const dep of n.ingredientIds) {
        visit(dep);
      }
    };
    visit(focusedItemId);
    return set;
  }, [focusedItemId, nodeMap]);

  const { positionedNodes, edges, canvasWidth, canvasHeight } = useMemo(() => {
    const byDepth = new Map<number, DagNodeData[]>();
    for (const id of visibleNodeIds) {
      const node = nodeMap.get(id);
      if (!node) continue;
      const list = byDepth.get(node.depth) ?? [];
      list.push(node);
      byDepth.set(node.depth, list);
    }

    const depths = [...byDepth.keys()].sort((a, b) => a - b);
    const placed = new Map<ContentId, PositionedNode>();
    let maxRows = 1;

    depths.forEach((depth, colIdx) => {
      const list = (byDepth.get(depth) ?? []).sort((a, b) => {
        if (a.tierIndex !== b.tierIndex) return a.tierIndex - b.tierIndex;
        return a.itemId.localeCompare(b.itemId);
      });
      maxRows = Math.max(maxRows, list.length);
      list.forEach((node, rowIdx) => {
        placed.set(node.itemId, {
          ...node,
          x: PAD_X + colIdx * (NODE_W + COL_GAP),
          y: PAD_Y + rowIdx * (NODE_H + ROW_GAP),
        });
      });
    });

    const edgeList: { from: PositionedNode; to: PositionedNode; qty: number }[] = [];
    for (const target of placed.values()) {
      if (!target.recipe || collapsedNodes[target.itemId]) continue;
      for (const inp of target.recipe.inputs) {
        const source = placed.get(inp.itemId);
        if (source) {
          edgeList.push({ from: source, to: target, qty: inp.quantity });
        }
      }
    }

    const width = Math.max(
      520,
      PAD_X * 2 + Math.max(1, depths.length) * (NODE_W + COL_GAP) - COL_GAP
    );
    const height = Math.max(280, PAD_Y * 2 + maxRows * (NODE_H + ROW_GAP) - ROW_GAP);

    return {
      positionedNodes: [...placed.values()],
      edges: edgeList,
      canvasWidth: width,
      canvasHeight: height,
    };
  }, [visibleNodeIds, nodeMap, collapsedNodes]);

  const focusedNode = focusedItemId ? nodeMap.get(focusedItemId) ?? null : null;

  const selectTargetItem = (itemId: ContentId) => {
    setSelectedTargetId(itemId);
    setBreadcrumbIds([itemId]);
    setPan({ x: 0, y: 0 });
  };

  const focusNode = (itemId: ContentId) => {
    setBreadcrumbIds((prev) => {
      const existingIdx = prev.indexOf(itemId);
      if (existingIdx >= 0) {
        return prev.slice(0, existingIdx + 1);
      }
      return [...prev.slice(-4), itemId];
    });
  };

  const toggleCollapseNode = (itemId: ContentId) => {
    setCollapsedNodes((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current?.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({
      x: dragRef.current.origPanX + dx,
      y: dragRef.current.origPanY + dy,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const renderRequirementBranch = (
    itemId: ContentId,
    requiredQty: number,
    depth: number,
    pathKey: string
  ) => {
    const node = nodeMap.get(itemId);
    const itemDef = node?.itemDef ?? contentRegistry.items.get(itemId);
    if (!itemDef) return null;
    const owned = ownedByItem.get(itemId) ?? 0;
    const inBank = bankOwnedByItem.get(itemId) ?? 0;
    const combined = owned + inBank;
    const hasEnough = combined >= requiredQty;
    const recipe = node?.recipe ?? recipeByOutput.get(itemId);
    const gatherAction = node?.gatherAction;
    const isCollapsed = !!collapsedNodes[pathKey];
    const hasChildren = !!recipe && recipe.inputs.length > 0;
    const badges = node ? getBlockingBadges(node, activeChar, saveState) : [];

    return (
      <div
        key={pathKey}
        className={depth > 0 ? 'pl-4 border-l border-[var(--border-hairline)] ml-2.5' : ''}
      >
        <div
          className={`rounded-xl border p-3 my-1.5 flex flex-wrap items-center justify-between gap-2.5 ${
            hasEnough
              ? 'border-emerald-500/35 bg-[var(--bg-elevated)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                aria-label={isCollapsed ? 'Expand ingredients' : 'Collapse ingredients'}
                onClick={() => toggleCollapseNode(pathKey)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center shrink-0"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4 text-[var(--accent-gold)]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[var(--accent-gold)]" />
                )}
              </button>
            ) : (
              <span className="w-2 h-2 rounded-full bg-[var(--accent-gold)]/55 mx-3 shrink-0" />
            )}

            <AssetCrest
              imageKey={itemDef.imageKey}
              alt={contentRegistry.strings.t(itemDef.nameKey)}
              sizeClass="w-9 h-9"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold flex flex-wrap items-center gap-1.5">
                <span className="truncate">{contentRegistry.strings.t(itemDef.nameKey)}</span>
                <span
                  title={`Bag: ${formatExactNumber(owned)}${inBank > 0 ? ` · Bank: ${formatExactNumber(inBank)}` : ''}`}
                  className={`font-mono-num text-[11px] ${
                    hasEnough ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {formatCompactNumber(combined)} / {formatCompactNumber(requiredQty)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono-num">
                {badges.map((b, idx) => (
                  <span
                    key={`${b.label}_${idx}`}
                    className={b.kind === 'ok' ? 'text-emerald-400' : 'text-amber-300'}
                  >
                    {idx > 0 ? '· ' : ''}
                    {b.label}
                  </span>
                ))}
                {inBank > 0 && (
                  <span className="text-[var(--text-secondary)]">
                    · Bank {formatCompactNumber(inBank)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {recipe && (
              <button
                type="button"
                disabled={
                  !getRecipeBlockingStatus(
                    recipe,
                    activeChar,
                    saveState.account,
                    contentRegistry,
                    saveState.sharedBank.items
                  ).canCraft
                }
                onClick={() => sendIntent({ type: 'START_CRAFTING_RECIPE', recipeId: recipe.id })}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Hammer className="h-3.5 w-3.5" />
                Craft
              </button>
            )}
            {!recipe && gatherAction && (
              <button
                type="button"
                disabled={
                  !canStartAction(gatherAction, activeChar, saveState.account, contentRegistry)
                }
                onClick={() => {
                  sendIntent({
                    type: 'START_ACTIVE_TASK',
                    kind: 'skill',
                    targetId: gatherAction.id,
                  });
                  onJumpToSkillAction?.(gatherAction.skillId);
                }}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Pickaxe className="h-3.5 w-3.5" />
                Gather
              </button>
            )}
          </div>
        </div>

        {hasChildren && !isCollapsed && recipe && (
          <div className="space-y-0.5">
            {recipe.inputs.map((inp) =>
              renderRequirementBranch(
                inp.itemId,
                inp.quantity *
                  Math.max(1, Math.ceil(requiredQty / Math.max(1, recipe.outputs[0]?.minQty ?? 1))),
                depth + 1,
                `${pathKey}>${inp.itemId}`
              )
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Crafting Dependency Graph"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <GitBranch className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold">Crafting Dependency Tree</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Select a target item first to trace only its focused raw-to-finished crafting chain
              and dependent skills
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 gap-1">
          <button
            type="button"
            onClick={() => setViewMode('graph')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'graph'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Graph
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'list'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ListTree className="h-3.5 w-3.5" />
            This item requires
          </button>
        </div>
      </div>

      {/* Step 1: Select Target Item & Filters */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search craftable item"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder="Search target item to trace..."
              className="w-full min-h-[40px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs"
            />
          </div>

          <select
            aria-label="Filter DAG by skill"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-medium"
          >
            <option value="all">All Professions ({craftingSkills.length})</option>
            {craftingSkills.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {contentRegistry.strings.t(sk.nameKey)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter DAG by tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as DagTierFilter)}
            className="min-h-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs"
          >
            <option value="all">All Tiers (T1–T12)</option>
            <option value="1">Tier 1 · Copper &amp; Basics</option>
            <option value="2">Tier 2 · Bronze &amp; Oak</option>
            <option value="3">Tier 3 · Iron &amp; Ash</option>
            <option value="4">Tier 4 · Steel &amp; Maple</option>
            <option value="5">Tier 5 · Silver &amp; Yew</option>
            <option value="6">Tier 6 · Gold &amp; Ironwood</option>
            <option value="high">Tiers 7–12 · High Tier</option>
          </select>

          <label className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={unlockedOnly}
              onChange={(e) => setUnlockedOnly(e.target.checked)}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Unlocked only
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="dag-target-item-select"
            className="text-xs font-semibold text-[var(--accent-gold)] shrink-0"
          >
            Target Item ({selectableItems.length}):
          </label>
          <select
            id="dag-target-item-select"
            aria-label="Select target item for dependency tree"
            value={activeTargetId ?? ''}
            onChange={(e) => {
              if (e.target.value) selectTargetItem(e.target.value);
            }}
            className="flex-1 min-w-[220px] min-h-[42px] rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] px-3 text-xs font-semibold"
          >
            {selectableItems.length === 0 ? (
              <option value="">No matching craftable items</option>
            ) : (
              selectableItems.map((n) => (
                <option key={n.itemId} value={n.itemId}>
                  {contentRegistry.strings.t(n.itemDef.nameKey)} (T{n.tierIndex} ·{' '}
                  {n.recipe?.skillId})
                </option>
              ))
            )}
          </select>
        </div>

        {dependentSkills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[var(--text-secondary)] font-semibold">Dependent Skills:</span>
            {dependentSkills.map((sk) => (
              <button
                key={sk.id}
                type="button"
                onClick={() => onJumpToSkillAction?.(sk.id)}
                className="px-2 py-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-gold)] font-mono-num"
              >
                {contentRegistry.strings.t(sk.nameKey)} Lv {activeChar.skills[sk.id]?.level ?? 1}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Breadcrumb Trail */}
      {breadcrumbIds.length > 0 && activeTargetId && (
        <nav
          aria-label="Dependency breadcrumb trail"
          className="flex flex-wrap items-center gap-1.5 text-xs border-y border-[var(--border-hairline)] py-2"
        >
          <span className="text-[11px] font-semibold text-[var(--text-secondary)] mr-1">
            Focus Path:
          </span>
          {breadcrumbIds.map((id, idx) => {
            const def = contentRegistry.items.get(id);
            const isCurrent = id === focusedItemId;
            return (
              <div key={`${id}_${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" />}
                <button
                  type="button"
                  onClick={() => focusNode(id)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                    isCurrent
                      ? 'bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] border border-[var(--accent-gold)]/45'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {def ? contentRegistry.strings.t(def.nameKey) : id}
                </button>
              </div>
            );
          })}
        </nav>
      )}

      {viewMode === 'graph' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Showing {positionedNodes.length} nodes in selected item&apos;s chain · Drag to pan ·
              Tap nodes to focus
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="font-mono-num text-xs w-12 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.75, Math.round((z + 0.15) * 100) / 100))}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Reset graph zoom and pan"
                onClick={() => {
                  setZoom(0.95);
                  setPan({ x: 0, y: 0 });
                }}
                className="min-h-[40px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center gap-1 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative h-[340px] sm:h-[400px] w-full overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] touch-none select-none cursor-grab active:cursor-grabbing"
          >
            {positionedNodes.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--text-secondary)] p-6 text-center">
                No recipes match the current filters. Clear &ldquo;Unlocked only&rdquo; or adjust
                your item search.
              </div>
            ) : (
              <div
                style={{
                  width: canvasWidth,
                  height: canvasHeight,
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
                className="relative"
              >
                <svg
                  width={canvasWidth}
                  height={canvasHeight}
                  className="absolute inset-0 pointer-events-none"
                >
                  {edges.map((edge) => {
                    const x1 = edge.from.x + NODE_W;
                    const y1 = edge.from.y + NODE_H / 2;
                    const x2 = edge.to.x;
                    const y2 = edge.to.y + NODE_H / 2;
                    const cx = (x1 + x2) / 2;
                    const highlighted =
                      focusedChainIds.has(edge.from.itemId) &&
                      focusedChainIds.has(edge.to.itemId);
                    return (
                      <g key={`${edge.from.itemId}->${edge.to.itemId}`}>
                        <path
                          d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={highlighted ? '#D4A853' : 'rgba(156, 163, 178, 0.35)'}
                          strokeWidth={highlighted ? 2.5 : 1.5}
                        />
                        <text
                          x={cx}
                          y={(y1 + y2) / 2 - 4}
                          textAnchor="middle"
                          fontSize="10"
                          fill={highlighted ? '#D4A853' : '#9CA3B2'}
                          className="font-mono-num"
                        >
                          ×{edge.qty}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {positionedNodes.map((node) => {
                  const owned =
                    (ownedByItem.get(node.itemId) ?? 0) + (bankOwnedByItem.get(node.itemId) ?? 0);
                  const badges = getBlockingBadges(node, activeChar, saveState);
                  const isFocused = node.itemId === focusedItemId;
                  const inChain = focusedChainIds.size === 0 || focusedChainIds.has(node.itemId);
                  const isCollapsed = !!collapsedNodes[node.itemId];
                  const hasDeps = node.ingredientIds.length > 0;

                  return (
                    <div
                      key={node.itemId}
                      style={{
                        left: node.x,
                        top: node.y,
                        width: NODE_W,
                        height: NODE_H,
                      }}
                      className={`absolute rounded-xl border p-2.5 flex flex-col justify-between transition-opacity bg-[var(--bg-surface)] ${
                        isFocused
                          ? 'border-[var(--accent-gold)] ring-2 ring-[var(--accent-gold)]/30'
                          : inChain
                            ? 'border-[var(--border-hairline)]'
                            : 'border-[var(--border-hairline)] opacity-45'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => focusNode(node.itemId)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left"
                        >
                          <AssetCrest
                            imageKey={node.itemDef.imageKey}
                            alt={contentRegistry.strings.t(node.itemDef.nameKey)}
                            sizeClass="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold truncate">
                              {contentRegistry.strings.t(node.itemDef.nameKey)}
                            </div>
                            <div
                              title={`Bag + Bank: ${formatExactNumber(owned)}`}
                              className="text-[10px] font-mono-num text-[var(--text-secondary)]"
                            >
                              Owned {formatCompactNumber(owned)}
                            </div>
                          </div>
                        </button>

                        {hasDeps && (
                          <button
                            type="button"
                            aria-label={isCollapsed ? 'Expand dependencies' : 'Collapse dependencies'}
                            title={isCollapsed ? 'Expand ingredients' : 'Collapse ingredients'}
                            onClick={() => toggleCollapseNode(node.itemId)}
                            className="h-7 w-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center shrink-0"
                          >
                            {isCollapsed ? (
                              <Maximize2 className="h-3 w-3 text-[var(--accent-gold)]" />
                            ) : (
                              <Minus className="h-3 w-3 text-[var(--text-secondary)]" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num truncate">
                        <span
                          className={
                            badges[0]?.kind === 'ok'
                              ? 'text-emerald-400 flex items-center gap-1'
                              : 'text-amber-300 flex items-center gap-1 truncate'
                          }
                        >
                          {badges[0]?.kind === 'ok' ? (
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                          ) : (
                            <AlertCircle className="h-3 w-3 shrink-0" />
                          )}
                          <span className="truncate">
                            {badges.map((b) => b.label).join(' · ')}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {focusedItemId ? (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--accent-gold)]">
                This item requires (draws from Carried Bag + Shared Bank):
              </div>
              {renderRequirementBranch(focusedItemId, 1, 0, focusedItemId)}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Select a target item above to inspect its full ingredient tree.
            </p>
          )}
        </div>
      )}

      {viewMode === 'graph' && focusedNode && (
        <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AssetCrest
              imageKey={focusedNode.itemDef.imageKey}
              alt={contentRegistry.strings.t(focusedNode.itemDef.nameKey)}
              sizeClass="w-10 h-10"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold truncate">
                {contentRegistry.strings.t(focusedNode.itemDef.nameKey)}
              </div>
              <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-2">
                <span>
                  Bag: {formatCompactNumber(ownedByItem.get(focusedNode.itemId) ?? 0)}
                  {(bankOwnedByItem.get(focusedNode.itemId) ?? 0) > 0
                    ? ` · Bank: ${formatCompactNumber(bankOwnedByItem.get(focusedNode.itemId) ?? 0)}`
                    : ''}
                </span>
                {focusedNode.recipe && (
                  <span>
                    Needs:{' '}
                    {focusedNode.recipe.inputs
                      .map((inp) => {
                        const d = contentRegistry.items.get(inp.itemId);
                        return `${inp.quantity}× ${
                          d ? contentRegistry.strings.t(d.nameKey) : inp.itemId
                        }`;
                      })
                      .join(', ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {focusedNode.recipe && (
              <>
                <button
                  type="button"
                  disabled={
                    !getRecipeBlockingStatus(
                      focusedNode.recipe,
                      activeChar,
                      saveState.account,
                      contentRegistry,
                      saveState.sharedBank.items
                    ).canCraft
                  }
                  onClick={() =>
                    sendIntent({
                      type: 'START_CRAFTING_RECIPE',
                      recipeId: focusedNode.recipe!.id,
                    })
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Hammer className="h-4 w-4" />
                  Craft Now
                </button>
                <button
                  type="button"
                  data-testid="dag-queue-chain-btn"
                  disabled={
                    !computeRecipePrerequisitePlan({
                      recipeId: focusedNode.recipe!.id,
                      quantity: 1,
                      state: saveState,
                      character: activeChar,
                      registry: contentRegistry,
                    })?.canQueueAll
                  }
                  onClick={() =>
                    sendIntent({
                      type: 'ENQUEUE_RECIPE_CHAIN',
                      recipeId: focusedNode.recipe!.id,
                      quantity: 1,
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ListTree className="h-4 w-4" />
                  Queue Prerequisite Chain
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold"
                >
                  View Ingredients
                </button>
              </>
            )}
            {focusedNode.recipe && (() => {
              const plan = computeRecipePrerequisitePlan({
                recipeId: focusedNode.recipe!.id,
                quantity: 1,
                state: saveState,
                character: activeChar,
                registry: contentRegistry,
              });
              if (!plan) return null;
              return (
                <div
                  data-testid="dag-prerequisite-plan"
                  className="w-full mt-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)]">
                      Prerequisite Chain ({plan.steps.filter((s) => s.craftRuns > 0).length} craft step
                      {plan.steps.filter((s) => s.craftRuns > 0).length === 1 ? '' : 's'})
                    </span>
                    <span className="font-mono-num tabular-nums text-[var(--text-secondary)]">
                      Est. {plan.totalEstDurationSec.toFixed(1)}s
                      {plan.slowestStep
                        ? ` · Slowest: ${plan.slowestStep.skillId} (${plan.slowestStep.estDurationSec.toFixed(1)}s)`
                        : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {plan.steps.map((s) => (
                      <div
                        key={s.recipeId}
                        className={`rounded-lg border px-2 py-1 font-mono-num tabular-nums ${
                          plan.slowestStep?.recipeId === s.recipeId
                            ? 'border-amber-500/50 bg-amber-500/12 text-amber-200'
                            : s.craftRuns > 0
                              ? 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        }`}
                      >
                        {s.stageLabel}: {s.itemName} ×{s.craftRuns} (Bag {s.ownedInventory} · Bank {s.ownedBank} · Stash {s.ownedOverflow})
                      </div>
                    ))}
                  </div>
                  {plan.rawDeficits.some((r) => r.deficitQty > 0) && (
                    <div className="text-amber-300 font-mono-num tabular-nums">
                      Raw deficits:{' '}
                      {plan.rawDeficits
                        .filter((r) => r.deficitQty > 0)
                        .slice(0, 4)
                        .map((r) => `${r.itemName} -${r.deficitQty}`)
                        .join(', ')}
                    </div>
                  )}
                  {plan.blockedSummary.length > 0 && (
                    <div className="text-rose-300 font-mono-num">
                      Blocked: {plan.blockedSummary.slice(0, 3).join(' · ')}
                    </div>
                  )}
                </div>
              );
            })()}
            {!focusedNode.recipe && focusedNode.gatherAction && (
              <button
                type="button"
                disabled={
                  !canStartAction(
                    focusedNode.gatherAction,
                    activeChar,
                    saveState.account,
                    contentRegistry
                  )
                }
                onClick={() => {
                  sendIntent({
                    type: 'START_ACTIVE_TASK',
                    kind: 'skill',
                    targetId: focusedNode.gatherAction!.id,
                  });
                  onJumpToSkillAction?.(focusedNode.gatherAction!.skillId);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Pickaxe className="h-4 w-4" />
                Start Gathering
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
