import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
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
  TalentTreeSlot,
} from '../types/schema';

interface TalentsPanelProps {
  character: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onClose?: () => void;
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
    return Object.values(savedBlueprint.nodes).reduce((sum, v) => sum + Math.max(0, Math.floor(v || 0)), 0);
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
              Class Talents — 3-Tree Mastery (Lv {classLv} / 500)
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            4 active ability slots remain fixed; talents enhance passives, notables, and cross-loadout mastery. Weapon &amp; armor tags are synergy-only, never hard requirements.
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

      {/* 10 Rows x 4 Columns Talent Grid + Node Inspector */}
      {activeTree && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-4">
          <div className="space-y-2" data-testid={`talent-grid-${activeTree.slot}`}>
            {Array.from({ length: TALENT_GRID_ROWS }, (_, idx) => {
              const row = idx + 1;
              const reqPts = (row - 1) * TALENT_POINTS_PER_ROW;
              const rowUnlocked = treeSpent >= reqPts;
              const rowNodes = activeTree.nodes.filter((n) => n.row === row);

              return (
                <div
                  key={row}
                  className="grid grid-cols-[54px_repeat(4,minmax(0,1fr))] gap-2 items-stretch"
                >
                  <div
                    className={`rounded-lg border px-1.5 py-2 flex flex-col items-center justify-center text-center font-mono-num text-[10px] ${
                      rowUnlocked
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="font-bold">R{row}</span>
                    <span>{reqPts}p</span>
                  </div>

                  {rowNodes.map((node) => {
                    const ranks = Math.max(0, Math.floor(allocation[node.id] ?? 0));
                    const allocCheck = canAllocateTalentNode({
                      character,
                      nodeId: node.id,
                      loadout: activeLoadout,
                      registry: contentRegistry,
                    });
                    const isPicked = selectedNode?.id === node.id;
                    const maxed = ranks >= node.maxRanks;
                    const subUnlocked = isTalentNodeSubclassUnlocked(
                      node,
                      character,
                      contentRegistry
                    );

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
                        className={`rounded-xl border p-2 text-left transition-colors flex flex-col justify-between min-h-[58px] ${
                          isPicked
                            ? 'ring-1 ring-[var(--accent-gold)] border-[var(--accent-gold)]'
                            : maxed
                              ? 'border-emerald-500/55 bg-emerald-500/15'
                              : ranks > 0
                                ? 'border-[var(--accent-gold)]/60 bg-[var(--accent-gold)]/10'
                                : rowUnlocked
                                  ? 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-55'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-semibold leading-tight line-clamp-2">
                            {node.name}
                          </span>
                          {node.kind === 'keystone' && (
                            <span className="text-[9px] font-bold uppercase text-[var(--accent-gold)] shrink-0">
                              Key
                            </span>
                          )}
                          {node.kind === 'notable' && (
                            <span className="text-[9px] font-bold uppercase text-sky-300 shrink-0">
                              Not
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-1 font-mono-num text-[10px]">
                          <span
                            className={
                              maxed
                                ? 'text-emerald-300 font-bold'
                                : ranks > 0
                                  ? 'text-[var(--accent-gold)] font-bold'
                                  : 'text-[var(--text-secondary)]'
                            }
                          >
                            {ranks}/{node.maxRanks}
                          </span>
                          {!subUnlocked && ranks > 0 && (
                            <span className="text-[9px] text-sky-300">Pre-alloc</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* Node Details Inspector */}
          {selectedNode && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3 h-fit">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold">{selectedNode.name}</span>
                  <span className="font-mono-num text-xs font-bold text-[var(--accent-gold)]">
                    {allocation[selectedNode.id] ?? 0}/{selectedNode.maxRanks}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] capitalize">
                  Row {selectedNode.row} · Col {selectedNode.col} · {selectedNode.kind} ·{' '}
                  {selectedNode.pool} pool (Req {selectedNode.requiredTreePoints} pts in tree)
                </div>
              </div>

              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {selectedNode.description}
              </p>

              <div className="flex flex-wrap gap-1">
                {selectedNode.synergyTags.map((tag) => (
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
