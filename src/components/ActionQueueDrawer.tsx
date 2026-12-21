import { useState } from 'react';
import { ChevronDown, ChevronUp, ListOrdered, Lock, Minus, Plus, Trash2, Unlock } from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { getCharacterTotalSkillLevel } from '../sim/passives';
import type { CharacterState, GameIntent, QueueStopCondition, SaveState } from '../types/schema';

interface ActionQueueDrawerProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  queueStopType?: QueueStopCondition['type'];
  onChangeQueueStopType?: (next: QueueStopCondition['type']) => void;
  queueStopValue?: number;
  onChangeQueueStopValue?: (next: number) => void;
  defaultExpanded?: boolean;
}

export function ActionQueueDrawer({
  saveState,
  activeChar,
  sendIntent,
  queueStopType: controlledType,
  onChangeQueueStopType,
  queueStopValue: controlledVal,
  onChangeQueueStopValue,
  defaultExpanded = false,
}: ActionQueueDrawerProps) {
  const [expanded, setExpanded] = useState(
    defaultExpanded || activeChar.actionQueue.length > 0
  );
  const [localType, setLocalType] = useState<QueueStopCondition['type']>('count');
  const [localVal, setLocalVal] = useState<number>(10);

  const queueStopType = controlledType ?? localType;
  const setQueueStopType = onChangeQueueStopType ?? setLocalType;
  const queueStopValue = controlledVal ?? localVal;
  const setQueueStopValue = onChangeQueueStopValue ?? setLocalVal;

  const queueUnlocked = saveState.account.unlockedAutomationIds.includes('action_queue');
  const totalSkillLevel = getCharacterTotalSkillLevel(activeChar);
  const canUnlockQueueNow = totalSkillLevel >= 12 || activeChar.carriedGold >= 50;

  return (
    <section
      data-testid="lifeskills-action-queue-drawer"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated)]/40 transition-colors"
      >
        <div className="flex items-center gap-2">
          <ListOrdered className="h-4 w-4 text-[var(--accent-gold)]" />
          <h3 className="font-display text-sm font-bold">
            Action Queue ({activeChar.actionQueue.length} queued)
          </h3>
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
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
        )}
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-[var(--border-hairline)] space-y-3">
          {!queueUnlocked ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 mt-2">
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
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {canUnlockQueueNow
                  ? totalSkillLevel >= 12
                    ? 'Unlock Action Queue (Free)'
                    : 'Unlock Action Queue (50g)'
                  : `Need Total Lv 12 (${totalSkillLevel}/12) or 50g`}
              </button>
            </div>
          ) : (
            <div className="space-y-3 mt-2">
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
                    className={`flex-1 min-w-[90px] min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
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
                      onClick={() => setQueueStopValue(Math.max(1, queueStopValue - 1))}
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center"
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
                      className="w-16 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-center text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      aria-label="Increase queue target"
                      onClick={() => setQueueStopValue(Math.min(999, queueStopValue + 1))}
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center"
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
                        className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-mono-num font-semibold ${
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
                    className="min-h-[32px] px-3 rounded-lg border border-red-500/35 text-red-300 text-xs font-semibold"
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
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">
                              {idx + 1}. {label}
                            </span>
                            {entry.held && (
                              <span
                                data-testid={`queue-held-${entry.queueId}`}
                                title={entry.heldReason ?? 'Held'}
                                className="shrink-0 px-1.5 py-0.5 rounded border border-amber-400/45 bg-amber-500/15 text-amber-200 text-[10px] font-bold"
                              >
                                Held: {entry.heldReason ?? 'Locked'}
                              </span>
                            )}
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
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
