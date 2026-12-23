import { useMemo, useState } from 'react';
import { Lock, Sparkles, X } from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { formatTicksDuration } from '../sim/clock';
import {
  formatPassiveActivityRequirement,
  formatPassiveSlotRequirement,
  getCharacterMaxClassLevel,
  getCharacterTotalSkillLevel,
  getNextLockedPassiveSlotRule,
  getPassiveSlotRule,
  getUnlockedPassiveSlotCount,
  isPassiveActivityEarnedByProgression,
  isPassiveActivityUnlocked,
  isPassiveSlotEarnedByProgression,
  isPassiveSlotUnlocked,
} from '../sim/passives';
import { findEquippedTool } from '../sim/itemTiers';
import type { CharacterState, ContentId, GameIntent, SaveState } from '../types/schema';

interface PassiveSlotsPanelProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  focusSkillId?: ContentId;
}

export function PassiveSlotsPanel({
  saveState,
  activeChar,
  sendIntent,
  focusSkillId,
}: PassiveSlotsPanelProps) {
  const [passiveScope, setPassiveScope] = useState<'all' | 'selected'>('all');
  const [search, setSearch] = useState('');

  const unlockedSlotCount = getUnlockedPassiveSlotCount(activeChar);
  const nextLocked = getNextLockedPassiveSlotRule(activeChar);
  const totalSkillsNow = getCharacterTotalSkillLevel(activeChar);
  const maxClassLvNow = getCharacterMaxClassLevel(activeChar);

  const allPassives = useMemo(() => contentRegistry.passives.all(), []);
  const unlockedPassives = useMemo(
    () =>
      allPassives.filter((p) =>
        isPassiveActivityUnlocked(p, activeChar, saveState.world, saveState.account)
      ),
    [allPassives, activeChar, saveState.world, saveState.account]
  );
  const lockedPassives = useMemo(
    () =>
      allPassives.filter(
        (p) => !isPassiveActivityUnlocked(p, activeChar, saveState.world, saveState.account)
      ),
    [allPassives, activeChar, saveState.world, saveState.account]
  );

  const firstEmptySlot = activeChar.passiveSlots.findIndex(
    (s, idx) => isPassiveSlotUnlocked(idx, activeChar) && !s.passiveId
  );

  const displayedLocked = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lockedPassives.filter((p) => {
      if (passiveScope === 'selected' && focusSkillId && p.skillId !== focusSkillId) return false;
      if (!q) return true;
      return (
        contentRegistry.strings.t(p.nameKey).toLowerCase().includes(q) ||
        p.skillId.toLowerCase().includes(q)
      );
    });
  }, [lockedPassives, passiveScope, focusSkillId, search]);

  return (
    <section
      data-testid="workshop-passives-panel"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
          <h3 className="font-display text-sm font-bold leading-snug">
            Passive Slots ({unlockedSlotCount}/5 Unlocked)
          </h3>
        </div>
        <span className="text-[11px] text-[var(--text-secondary)]">
          Runs alongside active training, party combat &amp; 48h offline catch-up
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

      {/* 5 Concurrent Passive Slots */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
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
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                    >
                      Claim Free
                    </button>
                  ) : (
                    <span className="min-h-[28px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[10px] font-semibold inline-flex items-center gap-1">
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
                </div>
              </div>
            );
          }

          const pDef = slot.passiveId ? contentRegistry.passives.get(slot.passiveId) : undefined;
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
                      : 'Empty — assign an unlocked passive below'}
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
                    className="min-h-[30px] px-2.5 rounded-lg border border-red-500/35 text-red-300 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>
              {pDef ? (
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
              ) : (
                <select
                  aria-label={`Assign passive to slot ${idx + 1}`}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    sendIntent({
                      type: 'ASSIGN_PASSIVE_SLOT',
                      slotIndex: idx,
                      passiveId: e.target.value,
                    });
                  }}
                  className="w-full min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                >
                  <option value="">Assign unlocked passive...</option>
                  {unlockedPassives.map((p) => {
                    const act = contentRegistry.actions.get(p.actionId);
                    const req = act?.toolReq;
                    const eq = req ? findEquippedTool(activeChar, req.toolType, contentRegistry) : null;
                    const toolBlocked =
                      !saveState.settings.devCheats?.ignoreRequirements &&
                      Boolean(req && req.minTier >= 2 && (!eq || eq.toolDef.tier < req.minTier));
                    return (
                      <option key={p.id} value={p.id} disabled={toolBlocked}>
                        {contentRegistry.strings.t(p.nameKey)} ({p.skillId})
                        {toolBlocked && req ? ` — Need T${req.minTier} ${req.toolType}` : ''}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Assign Unlocked Passives */}
      {unlockedPassives.length > 0 && firstEmptySlot >= 0 && (
        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Unlocked Passive Activities ({unlockedPassives.length})
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-[140px] overflow-y-auto pr-1">
            {unlockedPassives.slice(0, 24).map((p) => {
              const assigned = activeChar.passiveSlots.some((s) => s.passiveId === p.id);
              const act = contentRegistry.actions.get(p.actionId);
              const req = act?.toolReq;
              const eq = req ? findEquippedTool(activeChar, req.toolType, contentRegistry) : null;
              const toolBlocked =
                !saveState.settings.devCheats?.ignoreRequirements &&
                Boolean(req && req.minTier >= 2 && (!eq || eq.toolDef.tier < req.minTier));
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={assigned || toolBlocked}
                  onClick={() =>
                    sendIntent({
                      type: 'ASSIGN_PASSIVE_SLOT',
                      slotIndex: firstEmptySlot,
                      passiveId: p.id,
                    })
                  }
                  className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold disabled:opacity-50 ${
                    assigned
                      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]'
                  }`}
                >
                  {contentRegistry.strings.t(p.nameKey)}{' '}
                  {assigned
                    ? '✓'
                    : toolBlocked && req
                      ? `Need T${req.minTier} ${req.toolType}`
                      : `+ Slot ${firstEmptySlot + 1}`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Locked Passive Activities */}
      {lockedPassives.length > 0 && (
        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Locked Passive Activities ({displayedLocked.length}/{lockedPassives.length})
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter passives..."
                aria-label="Filter locked passive activities"
                className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
              />
              {focusSkillId && (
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
              )}
            </div>
          </div>
          <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
            {displayedLocked.length === 0 ? (
              <div className="text-[11px] text-[var(--text-secondary)] py-1">
                No matching locked passive activities.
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
                        className="min-h-[34px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-bold"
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
      )}
    </section>
  );
}
