import {
  AlertTriangle,
  Clock,
  Coins,
  Hammer,
  Package,
  Skull,
  Sparkles,
  Swords,
  Utensils,
  Vault,
  Wrench,
  X,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import type { OfflineSummary } from '../types/schema';

interface OfflineSummaryModalProps {
  summary: OfflineSummary | null;
  onDismiss: () => void;
  onJumpToBank?: () => void;
  onOpenWorkshop?: () => void;
  onRefillFood?: () => void;
  onRepairAll?: () => void;
}

export function OfflineSummaryModal({
  summary,
  onDismiss,
  onJumpToBank,
  onOpenWorkshop,
  onRefillFood,
  onRepairAll,
}: OfflineSummaryModalProps) {
  if (!summary) return null;

  const bottlenecks = summary.bottlenecks ?? [];
  const hasRecoveryActions = Boolean(
    onJumpToBank || onOpenWorkshop || onRefillFood || onRepairAll
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="While You Were Away — Offline Debrief"
    >
      <div
        data-testid="offline-debrief-modal"
        className="w-full max-w-2xl rounded-2xl border border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold truncate">
                While You Were Away — Offline Debrief
              </h2>
              <p className="text-xs text-[var(--text-secondary)] font-mono-num tabular-nums truncate">
                Time Simulated: {formatTicksDuration(summary.elapsedTicks)} (
                {summary.elapsedTicks.toLocaleString()} ticks @ 0.1s)
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close offline debrief"
            onClick={onDismiss}
            className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {summary.wasCapped48h && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                <strong>48h Offline Cap Applied</strong> (1,728,000 ticks maximum per catch-up window).
              </span>
            </div>
          )}

          {/* Net Gains */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Net Gains
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Gold Delta
                </div>
                <div className="font-mono-num tabular-nums text-base font-bold text-[var(--accent-gold)] flex items-center gap-1 mt-0.5">
                  <Coins className="h-4 w-4 shrink-0" />
                  {summary.goldDelta >= 0
                    ? `+${summary.goldDelta.toLocaleString()}`
                    : summary.goldDelta.toLocaleString()}
                  g
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Combat Kills
                </div>
                <div className="font-mono-num tabular-nums text-base font-bold flex items-center gap-1 mt-0.5">
                  <Swords className="h-4 w-4 text-emerald-400 shrink-0" />
                  {summary.combatKills.toLocaleString()}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Crafts Done
                </div>
                <div className="font-mono-num tabular-nums text-base font-bold flex items-center gap-1 mt-0.5">
                  <Sparkles className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                  {summary.craftsCompleted.toLocaleString()}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Deaths
                </div>
                <div className="font-mono-num tabular-nums text-base font-bold flex items-center gap-1 mt-0.5">
                  <Skull className="h-4 w-4 text-rose-400 shrink-0" />
                  {summary.deaths.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Bottlenecks Hit + One-Tap Recovery */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                Bottlenecks Hit ({bottlenecks.length})
              </div>
              {bottlenecks.length === 0 && (
                <span className="text-[11px] font-semibold text-emerald-300">
                  Clean Run — No Bottlenecks
                </span>
              )}
            </div>

            {bottlenecks.length > 0 && (
              <ul className="space-y-1.5" data-testid="offline-debrief-bottlenecks">
                {bottlenecks.map((b) => (
                  <li
                    key={b.id}
                    className="rounded-lg border border-amber-500/25 bg-black/20 px-3 py-2 flex items-start gap-2"
                  >
                    <span className="font-semibold text-amber-100 shrink-0">{b.label}:</span>
                    <span className="text-amber-100/85">{b.detail}</span>
                  </li>
                ))}
              </ul>
            )}

            {hasRecoveryActions && (
              <div className="flex flex-wrap gap-2 pt-1">
                {onJumpToBank && (
                  <button
                    type="button"
                    data-testid="debrief-jump-bank-btn"
                    onClick={() => {
                      onJumpToBank();
                      onDismiss();
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:border-[var(--accent-gold)]"
                  >
                    <Vault className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                    Jump to Bank
                  </button>
                )}
                {onOpenWorkshop && (
                  <button
                    type="button"
                    data-testid="debrief-open-workshop-btn"
                    onClick={() => {
                      onOpenWorkshop();
                      onDismiss();
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:border-[var(--accent-gold)]"
                  >
                    <Hammer className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                    Open Workshop
                  </button>
                )}
                {onRefillFood && (
                  <button
                    type="button"
                    data-testid="debrief-refill-food-btn"
                    onClick={onRefillFood}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:border-emerald-400"
                  >
                    <Utensils className="h-3.5 w-3.5 text-emerald-400" />
                    Refill Food
                  </button>
                )}
                {onRepairAll && (
                  <button
                    type="button"
                    data-testid="debrief-repair-all-btn"
                    onClick={onRepairAll}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:border-sky-400"
                  >
                    <Wrench className="h-3.5 w-3.5 text-sky-400" />
                    Repair All
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Offline Death Safety Shifts */}
          {summary.offlineDeathShifts.length > 0 && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-rose-200">
                Offline Death Safety Rule Applied ({summary.offlineDeathShifts.length} event
                {summary.offlineDeathShifts.length === 1 ? '' : 's'})
              </div>
              <p className="text-[11px] text-rose-200/80">
                Catastrophic gear-loss rolls are blocked offline and shifted down 1 tier (floored at Minor).
              </p>
              <div className="flex flex-wrap gap-1.5 font-mono-num tabular-nums text-[11px]">
                {summary.offlineDeathShifts.map((d, i) => (
                  <span
                    key={`${d.severityTier}-${d.goldLost}-${i}`}
                    className="px-2 py-0.5 rounded bg-black/30 border border-rose-500/30 text-rose-200"
                  >
                    Resolved: {d.severityTier} (-{d.goldLost}g)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Inventory Spillover & Paused Tasks */}
          {((summary.spilledToBankCount ?? 0) > 0 ||
            (summary.overflowStashAddedCount ?? 0) > 0 ||
            (summary.pausedSlotLabels?.length ?? 0) > 0) && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-[var(--accent-gold)] shrink-0" />
                Inventory Capacity &amp; Spillover
              </div>
              <div className="flex flex-wrap gap-2 font-mono-num tabular-nums text-[11px]">
                {(summary.spilledToBankCount ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-black/25 border border-emerald-500/35 text-emerald-200">
                    Spilled to Bank: {summary.spilledToBankCount} items
                  </span>
                )}
                {(summary.overflowStashAddedCount ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-black/25 border border-amber-500/40 text-amber-200">
                    Sent to Overflow Stash: {summary.overflowStashAddedCount} items
                  </span>
                )}
              </div>
              {(summary.pausedSlotLabels?.length ?? 0) > 0 && (
                <div className="text-[11px] text-[var(--text-secondary)]">
                  <strong>Paused (Inventory Full):</strong> {summary.pausedSlotLabels?.join(', ')}
                </div>
              )}
            </div>
          )}

          {/* Skill XP & Level Ups */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Skill Experience &amp; Level-Ups
            </h3>
            {summary.xpBySkill.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No skill XP earned during this period.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {summary.xpBySkill.map((entry) => {
                  const skDef = contentRegistry.skills.get(entry.skillId);
                  const lvUp = summary.levelUps.find((l) => l.skillId === entry.skillId);
                  return (
                    <div
                      key={entry.skillId}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold truncate">
                        {skDef ? contentRegistry.strings.t(skDef.nameKey) : entry.skillId}
                      </span>
                      <span className="font-mono-num tabular-nums text-emerald-400 shrink-0 ml-2">
                        +{entry.xp.toLocaleString()} XP
                        {lvUp ? ` (Lv ${lvUp.oldLevel}→${lvUp.newLevel})` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quests Progressed */}
          {summary.questsProgressed.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Quests Progressed
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {summary.questsProgressed.map((qId) => {
                  const q = contentRegistry.quests.get(qId);
                  return (
                    <span
                      key={qId}
                      className="text-xs px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]"
                    >
                      {q ? contentRegistry.strings.t(q.nameKey) : qId}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Items Gained */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Items Gained ({summary.itemsGained.length} stacks)
            </h3>
            {summary.itemsGained.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No new items gained during this catch-up window.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {summary.itemsGained.slice(0, 12).map((item) => {
                  const def = contentRegistry.items.get(item.itemId);
                  const tier = contentRegistry.itemTiers.get(item.tier);
                  return (
                    <div
                      key={`${item.itemId}-${item.tier}`}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="truncate">
                        {def ? contentRegistry.strings.t(def.nameKey) : item.itemId}{' '}
                        <span
                          className="text-[10px] font-mono-num"
                          style={{ color: tier?.colorHex }}
                        >
                          [{tier ? contentRegistry.strings.t(tier.nameKey) : item.tier}]
                        </span>
                      </span>
                      <span className="font-mono-num tabular-nums text-[var(--accent-gold)] font-bold shrink-0 ml-2">
                        +{item.quantity.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex justify-end">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] px-5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
          >
            Continue Adventure
          </button>
        </div>
      </div>
    </div>
  );
}
