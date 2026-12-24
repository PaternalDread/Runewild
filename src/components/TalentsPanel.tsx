import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  CircleDot,
  GitBranch,
  Lock,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { getAbilityRoleTags } from '../sim/partyCombos';
import {
  TALENT_GRID_ROWS,
  TALENT_POINTS_PER_ROW,
  canAllocateTalentNode,
  getActiveTalentLoadoutKey,
  getCharacterClassLevel,
  getClassTalentTrees,
  getTalentNodeMapForClass,
  getTalentPoolSummary,
  getTreePointsSpent,
  isTalentNodeSubclassUnlocked,
} from '../sim/talents';
import type {
  CharacterState,
  GameIntent,
  TalentLoadoutKey,
  TalentNodeDef,
  TalentPassiveLaneTag,
  TalentTreeSlot,
} from '../types/schema';

interface TalentsPanelProps {
  character: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onClose?: () => void;
}

const ROW_HEIGHT = 76;
const ROW_GAP = 14;
const GRAPH_HEIGHT = TALENT_GRID_ROWS * ROW_HEIGHT + (TALENT_GRID_ROWS - 1) * ROW_GAP;
const GRAPH_VIEW_WIDTH = 640;

function getNodeCenterSvg(row: number, col: number): { x: number; y: number } {
  const colWidth = GRAPH_VIEW_WIDTH / 4;
  return {
    x: (col - 0.5) * colWidth,
    y: (row - 1) * (ROW_HEIGHT + ROW_GAP) + ROW_HEIGHT / 2,
  };
}

function formatPassiveLaneLabel(tag: TalentPassiveLaneTag): string {
  switch (tag) {
    case 'gathering':
      return 'Gathering (Passive-Eligible)';
    case 'magic':
      return 'Magic (Passive-Eligible)';
    case 'guile_trade':
      return 'Guile & Trade (Passive-Eligible)';
    case 'lore_exploration':
      return 'Lore & Exploration (Passive-Eligible)';
    case 'science_medicine':
      return 'Science & Medicine (Passive-Eligible)';
    case 'combat_training':
      return 'Combat Training (Passive-Eligible)';
    case 'active_only':
      return 'Crafting / Workshop (Active-Only)';
  }
}

export function TalentsPanel({ character, sendIntent, onClose }: TalentsPanelProps) {
  const activeLoadout: TalentLoadoutKey = getActiveTalentLoadoutKey(character);
  const [selectedTreeSlot, setSelectedTreeSlot] = useState<TalentTreeSlot>('tree1');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [pendingOverwriteConfirm, setPendingOverwriteConfirm] = useState(false);

  const sendIntentRef = useRef(sendIntent);
  sendIntentRef.current = sendIntent;
  const activeLoadoutRef = useRef<TalentLoadoutKey>(activeLoadout);
  activeLoadoutRef.current = activeLoadout;
  const closedViaButtonRef = useRef(false);

  // Auto-save current allocation on panel exit/unmount (never overwrites existing Rebirth Blueprint)
  useEffect(() => {
    return () => {
      if (!closedViaButtonRef.current) {
        sendIntentRef.current({
          type: 'AUTO_SAVE_TALENTS_ON_CLOSE',
          loadout: activeLoadoutRef.current,
        });
      }
    };
  }, []);

  const classLv = getCharacterClassLevel(character);
  const trees = useMemo(
    () => getClassTalentTrees(character.classId, contentRegistry),
    [character.classId]
  );
  const nodeMap = useMemo(
    () => getTalentNodeMapForClass(character.classId, contentRegistry),
    [character.classId]
  );
  const summary = useMemo(
    () => getTalentPoolSummary(character, activeLoadout, contentRegistry),
    [character, activeLoadout]
  );

  const allocation = character.talents?.activeByLoadout?.[activeLoadout] ?? {};
  const savedBlueprint = character.talents?.rebirthBlueprints?.[activeLoadout];
  const savedBlueprintPoints = useMemo(() => {
    if (!savedBlueprint) return 0;
    return Object.values(savedBlueprint.nodes).reduce(
      (sum, v) => sum + Math.max(0, Math.floor(v || 0)),
      0
    );
  }, [savedBlueprint]);

  const activeTree = trees.find((t) => t.slot === selectedTreeSlot) ?? trees[0];
  const selectedNode: TalentNodeDef | undefined =
    (selectedNodeId ? nodeMap.get(selectedNodeId) : undefined) ?? activeTree?.nodes[0];

  const handleClosePanel = () => {
    closedViaButtonRef.current = true;
    sendIntent({ type: 'AUTO_SAVE_TALENTS_ON_CLOSE', loadout: activeLoadout });
    onClose?.();
  };

  const handleSaveBlueprintClick = () => {
    if (savedBlueprint && !pendingOverwriteConfirm) {
      setPendingOverwriteConfirm(true);
      return;
    }
    setPendingOverwriteConfirm(false);
    sendIntent({
      type: 'SAVE_TALENT_BLUEPRINT',
      loadout: activeLoadout,
      confirmOverwrite: Boolean(savedBlueprint),
    });
  };

  const handleConfirmOverwrite = () => {
    setPendingOverwriteConfirm(false);
    sendIntent({
      type: 'SAVE_TALENT_BLUEPRINT',
      loadout: activeLoadout,
      confirmOverwrite: true,
    });
  };

  const handleClearBlueprint = () => {
    setPendingOverwriteConfirm(false);
    sendIntent({
      type: 'CLEAR_TALENT_BLUEPRINT',
      loadout: activeLoadout,
    });
  };

  const treeSpent = activeTree
    ? getTreePointsSpent(allocation, activeTree.slot, nodeMap)
    : 0;
  const activeTreeUnlocked =
    !activeTree ||
    activeTree.slot === 'tree3' ||
    classLv >= (activeTree.unlockClassLevel ?? 20);

  // Build deterministic SVG connector edges for the branching graph
  const branchEdges = useMemo(() => {
    if (!activeTree) return [];
    const byId = new Map<string, TalentNodeDef>();
    for (const n of activeTree.nodes) byId.set(n.id, n);

    const edges: {
      key: string;
      d: string;
      state: 'locked' | 'open' | 'active' | 'maxed';
    }[] = [];

    for (const child of activeTree.nodes) {
      const parents = child.parentNodeIds ?? [];
      const childRanks = Math.max(0, Math.floor(allocation[child.id] ?? 0));
      const childMaxed = childRanks >= child.maxRanks;
      const rowUnlocked = treeSpent >= child.requiredTreePoints;
      const to = getNodeCenterSvg(child.row, child.col);

      for (const pid of parents) {
        const parent = byId.get(pid);
        if (!parent) continue;
        const parentRanks = Math.max(0, Math.floor(allocation[parent.id] ?? 0));
        const parentMaxed = parentRanks >= parent.maxRanks;
        const from = getNodeCenterSvg(parent.row, parent.col);
        const midY = (from.y + to.y) / 2;
        const d = `M ${from.x} ${from.y} C ${from.x} ${midY}, ${to.x} ${midY}, ${to.x} ${to.y}`;
        const state: 'locked' | 'open' | 'active' | 'maxed' =
          parentMaxed && childMaxed
            ? 'maxed'
            : parentRanks > 0 && childRanks > 0
              ? 'active'
              : parentRanks > 0 || rowUnlocked
                ? 'open'
                : 'locked';
        edges.push({ key: `${pid}->${child.id}`, d, state });
      }
    }
    return edges;
  }, [activeTree, allocation, treeSpent]);

  const linkedAbility = useMemo(() => {
    const abId = selectedNode?.unlocksAbilityId ?? selectedNode?.abilityRefId;
    if (!abId) return null;
    const def = contentRegistry.abilities.get(abId);
    if (!def) return null;
    return {
      def,
      name: contentRegistry.strings.t(def.nameKey),
      desc: contentRegistry.strings.t(def.descriptionKey),
      tags: getAbilityRoleTags(def),
    };
  }, [selectedNode]);

  return (
    <div
      data-testid="talents-panel"
      className="rounded-2xl border border-[var(--accent-gold)]/35 bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      {/* Header + Loadout Binding + Close */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--accent-gold)]" />
            <h3 className="font-display text-base font-bold">
              Class Talents — 3-Tree Branching Mastery (Lv {classLv} / 500)
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            8 active ability slots supported; branching nodes unlock &amp; amplify skills from your 20-skill class pool, procs, resource-reserve perks, and eligible passive lanes (crafting/workshop stay active-only). Weapon &amp; armor tags are synergy-only, never hard requirements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 text-xs">
            <button
              type="button"
              data-testid="talents-loadout-combat"
              onClick={() => sendIntent({ type: 'SET_ACTIVE_LOADOUT', domain: 'combat' })}
              className={`min-h-[34px] px-3 rounded-lg font-semibold ${
                activeLoadout === 'combat'
                  ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Combat Loadout
            </button>
            <button
              type="button"
              data-testid="talents-loadout-lifeskill"
              onClick={() => sendIntent({ type: 'SET_ACTIVE_LOADOUT', domain: 'lifeskill' })}
              className={`min-h-[34px] px-3 rounded-lg font-semibold ${
                activeLoadout === 'lifeskill'
                  ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Lifeskill Loadout
            </button>
          </div>
          {onClose && (
            <button
              type="button"
              data-testid="talents-close-btn"
              onClick={handleClosePanel}
              aria-label="Close Talents Panel"
              className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              Save &amp; Close
            </button>
          )}
        </div>
      </div>

      {/* Dual Pool Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div
          data-testid="talents-combat-pool"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
        >
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
            Combat Pool (Trees 1 &amp; 2)
          </div>
          <div className="font-mono-num text-sm font-bold text-[var(--accent-gold)] mt-0.5">
            {summary.combatSpent} / {summary.combatTotal} Spent ({summary.combatAvailable} Avail)
          </div>
          {summary.combatPreservedGeneric > 0 && (
            <div className="text-[11px] text-amber-300 mt-0.5">
              +{summary.combatPreservedGeneric} Preserved Generic (ready to redistribute)
            </div>
          )}
        </div>

        <div
          data-testid="talents-mastery-pool"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
        >
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
            Mastery Pool (Tree 3)
          </div>
          <div className="font-mono-num text-sm font-bold text-emerald-300 mt-0.5">
            {summary.masterySpent} / {summary.masteryTotal} Spent ({summary.masteryAvailable} Avail)
          </div>
          {summary.masteryPreservedGeneric > 0 && (
            <div className="text-[11px] text-amber-300 mt-0.5">
              +{summary.masteryPreservedGeneric} Preserved Generic (ready to redistribute)
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
            Bound Loadout
          </div>
          <div className="text-sm font-bold capitalize mt-0.5">{activeLoadout} Allocation</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Auto-saved on panel exit
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
            Rebirth Blueprint ({activeLoadout})
          </div>
          <div className="font-mono-num text-sm font-bold mt-0.5 flex items-center gap-1.5">
            {savedBlueprint ? (
              <>
                <BookmarkCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-emerald-300">Saved ({savedBlueprintPoints} pts)</span>
              </>
            ) : (
              <span className="text-[var(--text-secondary)]">None Saved</span>
            )}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Auto-applies on Rebirth
          </div>
        </div>
      </div>

      {/* Reset & Blueprint Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="talents-save-blueprint-btn"
          onClick={handleSaveBlueprintClick}
          className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          Save as Rebirth Blueprint
        </button>

        <button
          type="button"
          data-testid="talents-apply-blueprint-btn"
          disabled={!savedBlueprint}
          onClick={() =>
            sendIntent({ type: 'APPLY_TALENT_BLUEPRINT', loadout: activeLoadout })
          }
          className="min-h-[38px] px-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Play className="h-3.5 w-3.5" />
          Apply Blueprint
        </button>

        <button
          type="button"
          data-testid="talents-reset-btn"
          onClick={() => sendIntent({ type: 'RESET_TALENTS', loadout: activeLoadout })}
          className="min-h-[38px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Active Points (Keeps Blueprint)
        </button>

        <button
          type="button"
          data-testid="talents-clear-blueprint-btn"
          disabled={!savedBlueprint}
          onClick={handleClearBlueprint}
          className="min-h-[38px] px-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Blueprint
        </button>
      </div>

      {/* Explicit Overwrite Warning */}
      {pendingOverwriteConfirm && savedBlueprint && (
        <div
          data-testid="talent-blueprint-overwrite-warning"
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-500/15 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2 text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Overwrite existing Rebirth Blueprint?</div>
              <p className="text-[11px] text-amber-100/90">
                Your {activeLoadout} loadout already has a saved Rebirth Blueprint ({savedBlueprintPoints} pts). Confirm overwrite to replace it, or use Clear Blueprint first.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="talents-confirm-overwrite-btn"
              onClick={handleConfirmOverwrite}
              className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-stone-950 font-bold"
            >
              Confirm Overwrite
            </button>
            <button
              type="button"
              data-testid="talents-cancel-overwrite-btn"
              onClick={() => setPendingOverwriteConfirm(false)}
              className="min-h-[34px] px-3 rounded-lg border border-amber-500/40 text-amber-100 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 3-Tree Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {trees.map((tree) => {
          const spent = getTreePointsSpent(allocation, tree.slot, nodeMap);
          const isSelected = activeTree?.slot === tree.slot;
          const isUnlocked =
            tree.slot === 'tree3' || classLv >= (tree.unlockClassLevel ?? 20);
          return (
            <button
              key={tree.slot}
              type="button"
              data-testid={`talent-tree-tab-${tree.slot}`}
              onClick={() => {
                setSelectedTreeSlot(tree.slot);
                setSelectedNodeId(tree.nodes[0]?.id ?? null);
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                isSelected
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold truncate">
                  {tree.slot === 'tree1'
                    ? `Tree 1: ${tree.name}`
                    : tree.slot === 'tree2'
                      ? `Tree 2: ${tree.name}`
                      : `Tree 3: ${tree.name}`}
                </span>
                <span className="font-mono-num text-[11px] font-bold text-[var(--accent-gold)] shrink-0">
                  {spent} pts
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 flex items-center gap-1">
                {!isUnlocked && <Lock className="h-3 w-3 text-amber-400 shrink-0" />}
                <span className="truncate">{tree.subtitle}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Pre-allocation notice for Subclass A/B before Lv20/Lv40 */}
      {activeTree && !activeTreeUnlocked && (
        <div
          data-testid="talent-preallocation-notice"
          className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200 flex items-center gap-2"
        >
          <Lock className="h-4 w-4 text-sky-400 shrink-0" />
          <span>
            Pre-allocation enabled: You can spend Combat points in {activeTree.name} now. Subclass abilities stay locked until Class Lv {activeTree.unlockClassLevel}, and your spent points are kept.
          </span>
        </div>
      )}

      {/* Colorblind-safe Silhouette & State Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[var(--text-secondary)]" />
            Standard (0/5)
          </span>
          <span className="inline-flex items-center gap-1 text-sky-300">
            <GitBranch className="h-3 w-3" />
            Split Choice
          </span>
          <span className="inline-flex items-center gap-1 text-indigo-300">
            <span className="inline-block h-2.5 w-2.5 rotate-45 border border-indigo-300" />
            Notable (0/3)
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--accent-gold)] font-semibold">
            <Star className="h-3 w-3" />
            KEYSTONE (0/1)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" /> Locked
          </span>
          <span className="inline-flex items-center gap-1 text-sky-300">
            <CircleDot className="h-3 w-3" /> Available
          </span>
          <span className="inline-flex items-center gap-1 text-amber-300">
            <Zap className="h-3 w-3" /> Allocated
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> Maxed
          </span>
        </div>
      </div>

      {/* WoW-Style Branching 10-Row x 4-Column Connector Graph + Right Inspector */}
      {activeTree && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4">
          <div className="overflow-x-auto pb-1">
            <div
              className="flex gap-2.5 min-w-[580px]"
              data-testid={`talent-grid-${activeTree.slot}`}
            >
              {/* Left Row-Gate Requirement Markers Rail */}
              <div
                className="flex flex-col w-[62px] shrink-0"
                style={{ gap: `${ROW_GAP}px` }}
              >
                {Array.from({ length: TALENT_GRID_ROWS }, (_, idx) => {
                  const row = idx + 1;
                  const reqPts = (row - 1) * TALENT_POINTS_PER_ROW;
                  const rowUnlocked = treeSpent >= reqPts;
                  const progressPct =
                    reqPts === 0 ? 100 : Math.min(100, Math.round((treeSpent / reqPts) * 100));
                  return (
                    <div
                      key={`gate_${row}`}
                      style={{ height: `${ROW_HEIGHT}px` }}
                      className={`rounded-xl border px-1.5 py-2 flex flex-col items-center justify-center text-center font-mono-num text-[10px] gap-1 ${
                        rowUnlocked
                          ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="font-bold flex items-center gap-0.5">
                        {rowUnlocked ? (
                          <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />
                        ) : (
                          <Lock className="h-2.5 w-2.5" />
                        )}
                        R{row}
                      </span>
                      <span>{reqPts}p</span>
                      <div className="w-full h-1 rounded-full bg-black/35 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            rowUnlocked ? 'bg-emerald-400' : 'bg-amber-400/70'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Branching Graph Canvas (SVG connectors + positioned silhouette nodes) */}
              <div
                className="relative flex-1 rounded-2xl border border-[var(--border-hairline)] bg-[#0b101b]/90 p-0"
                style={{ height: `${GRAPH_HEIGHT}px` }}
              >
                <svg
                  role="img"
                  aria-label={`${activeTree.name} branching connector graph`}
                  viewBox={`0 0 ${GRAPH_VIEW_WIDTH} ${GRAPH_HEIGHT}`}
                  preserveAspectRatio="none"
                  data-testid={`talent-connectors-${activeTree.slot}`}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {branchEdges.map((edge) => {
                    const stroke =
                      edge.state === 'maxed'
                        ? '#10b981'
                        : edge.state === 'active'
                          ? '#f59e0b'
                          : edge.state === 'open'
                            ? '#38bdf8'
                            : '#475569';
                    const strokeWidth =
                      edge.state === 'maxed' || edge.state === 'active' ? 3.2 : edge.state === 'open' ? 2 : 1.5;
                    const opacity =
                      edge.state === 'maxed' || edge.state === 'active'
                        ? 0.95
                        : edge.state === 'open'
                          ? 0.5
                          : 0.35;
                    return (
                      <g key={edge.key}>
                        {(edge.state === 'active' || edge.state === 'maxed') && (
                          <path
                            d={edge.d}
                            fill="none"
                            stroke={stroke}
                            strokeWidth={7}
                            strokeOpacity={0.18}
                            strokeLinecap="round"
                          />
                        )}
                        <path
                          d={edge.d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={strokeWidth}
                          strokeOpacity={opacity}
                          strokeDasharray={edge.state === 'locked' ? '6 5' : undefined}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Node Tiles Layer */}
                <div
                  className="relative z-10 grid grid-cols-4 h-full px-2"
                  style={{
                    gridTemplateRows: `repeat(${TALENT_GRID_ROWS}, ${ROW_HEIGHT}px)`,
                    rowGap: `${ROW_GAP}px`,
                    columnGap: '10px',
                  }}
                >
                  {activeTree.nodes.map((node) => {
                    const ranks = Math.max(0, Math.floor(allocation[node.id] ?? 0));
                    const allocCheck = canAllocateTalentNode({
                      character,
                      nodeId: node.id,
                      loadout: activeLoadout,
                      registry: contentRegistry,
                    });
                    const isPicked = selectedNode?.id === node.id;
                    const maxed = ranks >= node.maxRanks;
                    const rowUnlocked = treeSpent >= node.requiredTreePoints;
                    const subUnlocked = isTalentNodeSubclassUnlocked(
                      node,
                      character,
                      contentRegistry
                    );
                    const pct = Math.round((ranks / Math.max(1, node.maxRanks)) * 100);

                    const silhouetteClass =
                      node.kind === 'keystone'
                        ? 'rounded-[18px] border-2 shadow-[0_0_16px_rgba(245,158,11,0.18)]'
                        : node.kind === 'notable'
                          ? 'rounded-2xl border-2 border-double'
                          : node.isChoiceNode
                            ? 'rounded-lg border-2 border-dashed'
                            : 'rounded-xl border';

                    const stateClass = isPicked
                      ? 'ring-2 ring-[var(--accent-gold)] border-[var(--accent-gold)] bg-[#1d2233]'
                      : maxed
                        ? 'border-emerald-400 bg-emerald-950/85'
                        : ranks > 0
                          ? 'border-amber-400 bg-amber-950/75'
                          : rowUnlocked
                            ? 'border-sky-400/50 bg-[#141c2c] hover:border-[var(--accent-gold)]'
                            : 'border-slate-700 bg-[#0e1420]/90 opacity-65';

                    return (
                      <button
                        key={node.id}
                        type="button"
                        data-testid={`talent-node-${node.id}`}
                        onClick={() => {
                          setSelectedNodeId(node.id);
                          if (allocCheck.ok) {
                            sendIntent({
                              type: 'ALLOCATE_TALENT_POINT',
                              nodeId: node.id,
                              ranks: 1,
                              loadout: activeLoadout,
                            });
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedNodeId(node.id);
                          if (ranks > 0) {
                            sendIntent({
                              type: 'DEALLOCATE_TALENT_POINT',
                              nodeId: node.id,
                              loadout: activeLoadout,
                            });
                          }
                        }}
                        className={`p-2 text-left transition-colors flex flex-col justify-between h-full overflow-hidden ${silhouetteClass} ${stateClass}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[10.5px] font-semibold leading-tight line-clamp-2 text-[var(--text-primary)]">
                            {node.name}
                          </span>
                          <span className="shrink-0 mt-0.5">
                            {maxed ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            ) : ranks > 0 ? (
                              <Zap className="h-3.5 w-3.5 text-amber-400" />
                            ) : rowUnlocked ? (
                              <CircleDot className="h-3.5 w-3.5 text-sky-400" />
                            ) : (
                              <Lock className="h-3 w-3 text-slate-400" />
                            )}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1 font-mono-num text-[9.5px]">
                            <span
                              className={
                                maxed
                                  ? 'text-emerald-300 font-bold'
                                  : ranks > 0
                                    ? 'text-amber-300 font-bold'
                                    : 'text-[var(--text-secondary)]'
                              }
                            >
                              {ranks}/{node.maxRanks}
                            </span>
                            {node.kind === 'keystone' ? (
                              <span className="inline-flex items-center gap-0.5 text-[var(--accent-gold)] font-bold uppercase">
                                <Star className="h-2.5 w-2.5" /> KEY
                              </span>
                            ) : node.kind === 'notable' ? (
                              <span className="text-indigo-300 font-bold uppercase">◆ NOT</span>
                            ) : node.isChoiceNode ? (
                              <span className="inline-flex items-center gap-0.5 text-sky-300 font-bold uppercase">
                                <GitBranch className="h-2.5 w-2.5" /> Split
                              </span>
                            ) : !subUnlocked && ranks > 0 ? (
                              <span className="text-sky-300">Pre</span>
                            ) : null}
                          </div>
                          <div className="h-1 w-full rounded-full bg-black/45 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                maxed ? 'bg-emerald-400' : 'bg-amber-400'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right-Hand Node Details Inspector */}
          {selectedNode && (
            <div
              data-testid="talent-node-inspector"
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3 h-fit xl:sticky xl:top-3"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      {selectedNode.kind === 'keystone' && (
                        <Star className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                      )}
                      {selectedNode.isChoiceNode && (
                        <GitBranch className="h-4 w-4 text-sky-300 shrink-0" />
                      )}
                      <span className="font-display text-sm font-bold">{selectedNode.name}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] capitalize mt-0.5">
                      Row {selectedNode.row} · Col {selectedNode.col} ·{' '}
                      {selectedNode.isChoiceNode ? 'split choice' : selectedNode.kind} ·{' '}
                      {selectedNode.pool} pool (Req {selectedNode.requiredTreePoints}p)
                    </div>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[var(--accent-gold)] shrink-0">
                    {allocation[selectedNode.id] ?? 0}/{selectedNode.maxRanks}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {selectedNode.description}
              </p>

              {/* Linked 20-Skill Class Pool Ability */}
              {linkedAbility && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    {selectedNode.unlocksAbilityId
                      ? 'Unlocks / Amplifies Class Skill'
                      : 'Amplifies Class Skill'}
                  </div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {linkedAbility.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {linkedAbility.desc}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {linkedAbility.tags.map((t) => (
                      <span
                        key={t}
                        className="px-1.5 py-0.5 rounded bg-black/30 border border-amber-400/25 text-[10px] font-semibold text-amber-200"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Conditional Proc Effect */}
              {selectedNode.procEffect && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1">
                    <Zap className="h-3 w-3" />
                    Proc · {selectedNode.procEffect.trigger.replace('_', ' ')}
                  </div>
                  <p className="text-[11px] text-sky-100/90">
                    {selectedNode.procEffect.summary}
                  </p>
                </div>
              )}

              {/* Resource-Reserve / On-Kill Pulse Perk */}
              {selectedNode.resourceReservePerk && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Shield className="h-3 w-3" />
                    Resource-Reserve &amp; Zero-Delay Perk
                  </div>
                  <ul className="text-[11px] text-emerald-100/90 space-y-0.5">
                    {selectedNode.resourceReservePerk.onKillResourcePulsePct !== undefined && (
                      <li>
                        +{selectedNode.resourceReservePerk.onKillResourcePulsePct}% on-kill resource pulse (at max rank)
                      </li>
                    )}
                    {selectedNode.resourceReservePerk.reserveReductionPct !== undefined && (
                      <li>
                        -{selectedNode.resourceReservePerk.reserveReductionPct}% AI reserve threshold (more spender uptime)
                      </li>
                    )}
                    {selectedNode.resourceReservePerk.builderDamageBonusPct !== undefined && (
                      <li>
                        +{selectedNode.resourceReservePerk.builderDamageBonusPct}% builder / primer damage
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* Eligible Passive Lane Tag */}
              {selectedNode.passiveLaneTag && (
                <div
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    selectedNode.passiveLaneTag === 'active_only'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  {formatPassiveLaneLabel(selectedNode.passiveLaneTag)}
                </div>
              )}

              {/* Connected Branch Parents */}
              {selectedNode.parentNodeIds && selectedNode.parentNodeIds.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Branch Connections
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedNode.parentNodeIds.map((pid) => {
                      const pNode = nodeMap.get(pid);
                      if (!pNode) return null;
                      const pRanks = Math.max(0, Math.floor(allocation[pid] ?? 0));
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => setSelectedNodeId(pid)}
                          className={`px-2 py-0.5 rounded border text-[10px] ${
                            pRanks > 0
                              ? 'border-amber-400/50 bg-amber-500/10 text-amber-200'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {pNode.name} ({pRanks}/{pNode.maxRanks})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1">
                {Array.from(new Set(selectedNode.synergyTags)).map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] text-[var(--text-secondary)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={
                    !canAllocateTalentNode({
                      character,
                      nodeId: selectedNode.id,
                      loadout: activeLoadout,
                      registry: contentRegistry,
                    }).ok
                  }
                  onClick={() =>
                    sendIntent({
                      type: 'ALLOCATE_TALENT_POINT',
                      nodeId: selectedNode.id,
                      ranks: 1,
                      loadout: activeLoadout,
                    })
                  }
                  className="flex-1 min-h-[36px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  +1 Rank
                </button>
                <button
                  type="button"
                  disabled={(allocation[selectedNode.id] ?? 0) <= 0}
                  onClick={() =>
                    sendIntent({
                      type: 'DEALLOCATE_TALENT_POINT',
                      nodeId: selectedNode.id,
                      loadout: activeLoadout,
                    })
                  }
                  className="flex-1 min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  -1 Rank
                </button>
              </div>

              {savedBlueprint && (
                <div className="pt-2 border-t border-[var(--border-hairline)] text-[11px] text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Rebirth Blueprint active ({savedBlueprintPoints} pts). Manual Reset will not delete it.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
