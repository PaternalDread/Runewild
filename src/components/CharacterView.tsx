import { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Lock,
  ScrollText,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  EQUIP_SLOTS,
  RESPEC_CLASS_GOLD_COST,
  checkEquipEligibility,
  computeCharacterDerivedStats,
} from '../sim/inventory';
import { getTrackedQuestSummary } from '../sim/quests';
import {
  formatClassUnlockRequirement,
  getRaceClassSynergy,
  isClassEarnedByProgression,
} from '../sim/raceClass';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type { CharacterState, ContentId, GameIntent, SaveState } from '../types/schema';

interface CharacterViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onOpenNewCharacter: () => void;
  onOpenDeleteCharacter: (char: CharacterState) => void;
  onJumpToQuests: () => void;
  onJumpToFactions: () => void;
}

export function CharacterView({
  saveState,
  activeChar,
  sendIntent,
  onOpenNewCharacter,
  onOpenDeleteCharacter,
  onJumpToQuests,
  onJumpToFactions,
}: CharacterViewProps) {
  const derived = useMemo(
    () => computeCharacterDerivedStats(activeChar, contentRegistry),
    [activeChar]
  );
  const raceDef = contentRegistry.races.get(activeChar.raceId);
  const classDef = contentRegistry.classes.get(activeChar.classId);
  const synergy = useMemo(
    () => getRaceClassSynergy(activeChar.raceId, activeChar.classId),
    [activeChar.raceId, activeChar.classId]
  );
  const trackedQuest = useMemo(
    () => getTrackedQuestSummary(activeChar, saveState.world, contentRegistry),
    [activeChar, saveState.world]
  );

  const currentClassLv = activeChar.classLevels[activeChar.classId]?.level ?? 1;
  const unlockedOtherClasses = useMemo(
    () =>
      saveState.account.unlockedClassIds.filter((cId) => cId !== activeChar.classId),
    [saveState.account.unlockedClassIds, activeChar.classId]
  );
  const [selectedRespecClassId, setSelectedRespecClassId] = useState<ContentId>(
    unlockedOtherClasses[0] ?? 'mage'
  );
  const effectiveRespecTargetId = unlockedOtherClasses.includes(selectedRespecClassId)
    ? selectedRespecClassId
    : (unlockedOtherClasses[0] ?? activeChar.classId);
  const targetClassDef = contentRegistry.classes.get(effectiveRespecTargetId);
  const targetSynergy = useMemo(
    () => getRaceClassSynergy(activeChar.raceId, effectiveRespecTargetId),
    [activeChar.raceId, effectiveRespecTargetId]
  );

  const lockedClasses = useMemo(
    () =>
      contentRegistry.classes
        .all()
        .filter((c) => !saveState.account.unlockedClassIds.includes(c.id)),
    [saveState.account.unlockedClassIds]
  );

  const inActiveCombat =
    activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon';

  const illegalSlotsAfterRespec = useMemo(() => {
    if (effectiveRespecTargetId === activeChar.classId) return [];
    const previewChar: CharacterState = { ...activeChar, classId: effectiveRespecTargetId };
    return EQUIP_SLOTS.filter((slot) => {
      const inst = activeChar.equipment[slot];
      if (!inst) return false;
      const itemDef = contentRegistry.items.get(inst.itemId);
      if (!itemDef) return false;
      return !checkEquipEligibility(itemDef, inst, previewChar, contentRegistry).canEquip;
    });
  }, [activeChar, effectiveRespecTargetId]);

  const rosterList = useMemo(
    () => Object.values(saveState.characters),
    [saveState.characters]
  );

  const totalSkillLevel = Object.values(activeChar.skills).reduce((s, p) => s + p.level, 0);
  const crownRep = activeChar.factionReputation.valerian_crown ?? 0;
  const crownTokens = activeChar.factionTokens.valerian_crown ?? 0;
  const availableGold =
    activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);

  return (
    <div className="space-y-5">
      {/* Hero Summary Card */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <AssetCrest
              imageKey={classDef?.imageKey ?? raceDef?.imageKey ?? 'race_valeri'}
              alt={activeChar.name}
              sizeClass="w-14 h-14"
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold truncate">{activeChar.name}</h2>
              <div className="text-xs text-[var(--text-secondary)]">
                {raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId} ·{' '}
                {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} Lv{' '}
                {currentClassLv}
                {activeChar.subclassId
                  ? ` · ${contentRegistry.strings.t(
                      `subclass.${activeChar.subclassId.replace(/^subclass_/, '')}.name`
                    )}`
                  : ''}
              </div>
              {synergy && (
                <div className="text-xs text-[var(--accent-gold)] font-medium mt-0.5">
                  {synergy.title} — {synergy.summary}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
            <div title={`Across ${Object.keys(activeChar.skills).length} skills`}>
              <span className="text-[var(--text-secondary)]">Total Skill Lv </span>
              <strong className="text-[var(--text-primary)]">{totalSkillLevel}</strong>
            </div>
            <div
              title={`Carried: ${formatExactNumber(activeChar.carriedGold)}g · Bank: ${formatExactNumber(saveState.account.currencies.gold ?? 0)}g`}
            >
              <span className="text-[var(--text-secondary)]">Gold </span>
              <strong className="text-[var(--accent-gold)]">
                {formatCompactNumber(activeChar.carriedGold)}g
              </strong>
            </div>
          </div>
        </div>

        {/* Racial Passives Strip */}
        {raceDef && raceDef.passives.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {raceDef.passives.map((p) => (
              <span
                key={p.id}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              >
                {contentRegistry.strings.t(p.nameKey)}
              </span>
            ))}
            {activeChar.racialChoice?.drakoniElement && (
              <span className="px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] capitalize font-semibold">
                Bloodline: {activeChar.racialChoice.drakoniElement}
              </span>
            )}
            {activeChar.racialChoice?.vaelbornResist && (
              <span className="px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] capitalize font-semibold">
                Planar Ward: {activeChar.racialChoice.vaelbornResist}
              </span>
            )}
            {activeChar.racialChoice?.ironboundCore && (
              <span className="px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] capitalize font-semibold">
                Core: {activeChar.racialChoice.ironboundCore.replace('_', ' ')}
              </span>
            )}
          </div>
        )}

        {/* 8 Derived Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {[
            { label: 'Max HP', value: derived.maxHp },
            { label: 'Attack', value: derived.attack },
            { label: 'Strength', value: derived.strength },
            { label: 'Defense', value: derived.defense },
            { label: 'Armor', value: derived.armor },
            { label: 'Magic', value: derived.magicPower },
            { label: 'Luck', value: derived.luck },
            { label: 'Offense', value: derived.effectiveAttackPower },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2"
            >
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                {stat.label}
              </div>
              <div className="text-sm font-bold font-mono-num">{stat.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Class Progression, Subclasses & Dynamic Respec */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h3 className="font-display text-base font-bold">
              Class Mastery, Subclasses &amp; Unlocks ({saveState.account.unlockedClassIds.length}/
              {contentRegistry.classes.all().length})
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Respec keeps all class levels intact and safely unequips incompatible gear
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {/* Subclasses */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId}{' '}
                Subclasses
              </span>
              <span className="font-mono-num text-[var(--accent-gold)]">
                Lv {currentClassLv} / 20
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(classDef?.subclasses ?? []).map((sub) => {
                const unlocked = currentClassLv >= sub.unlockClassLevel;
                const selected = activeChar.subclassId === sub.id;
                return (
                  <div
                    key={sub.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      selected
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold">
                        {contentRegistry.strings.t(sub.nameKey)}
                      </span>
                      {!unlocked && <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {contentRegistry.strings.t(sub.descriptionKey)}
                    </p>
                    <button
                      type="button"
                      disabled={!unlocked || selected}
                      onClick={() => sendIntent({ type: 'SELECT_SUBCLASS', subclassId: sub.id })}
                      className={`w-full min-h-[44px] rounded-xl text-xs font-bold ${
                        selected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : !unlocked
                            ? 'bg-white/5 text-[var(--text-secondary)] border border-[var(--border-hairline)] opacity-55 cursor-not-allowed'
                            : 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      }`}
                    >
                      {selected
                        ? 'Active Subclass'
                        : !unlocked
                          ? `Unlocks Lv ${sub.unlockClassLevel}`
                          : 'Select Subclass'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dynamic Class Respec across all unlocked classes */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Class Respec
                </span>
                <select
                  aria-label="Target class for respec"
                  value={effectiveRespecTargetId}
                  onChange={(e) => setSelectedRespecClassId(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold"
                >
                  {unlockedOtherClasses.map((cId) => {
                    const def = contentRegistry.classes.get(cId);
                    return (
                      <option key={cId} value={cId}>
                        {def ? contentRegistry.strings.t(def.nameKey) : cId} (Lv{' '}
                        {activeChar.classLevels[cId]?.level ?? 1})
                      </option>
                    );
                  })}
                </select>
              </div>

              {targetSynergy && (
                <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[11px] space-y-0.5">
                  <div className="font-bold text-[var(--accent-gold)]">
                    Target Synergy: {targetSynergy.title}
                  </div>
                  <div className="text-[var(--text-secondary)]">{targetSynergy.summary}</div>
                </div>
              )}

              <p className="text-xs text-[var(--text-secondary)]">
                {inActiveCombat
                  ? 'Exit combat or dungeon before switching class.'
                  : illegalSlotsAfterRespec.length > 0
                    ? `Switching will safely unequip: ${illegalSlotsAfterRespec.join(', ')}.`
                    : 'All currently equipped items remain compatible.'}
              </p>
            </div>
            <button
              type="button"
              disabled={
                inActiveCombat ||
                effectiveRespecTargetId === activeChar.classId ||
                activeChar.carriedGold < RESPEC_CLASS_GOLD_COST
              }
              onClick={() =>
                sendIntent({ type: 'RESPEC_CLASS', classId: effectiveRespecTargetId })
              }
              className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Respec to{' '}
              {targetClassDef
                ? contentRegistry.strings.t(targetClassDef.nameKey)
                : effectiveRespecTargetId}{' '}
              ({RESPEC_CLASS_GOLD_COST}g)
            </button>
          </div>
        </div>

        {/* Advanced Class Unlocks (Progression OR Gold) */}
        {lockedClasses.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Advanced Classes ({lockedClasses.length} Locked — Earn Free via Skills/Quests OR
                Unlock with Gold)
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {lockedClasses.map((cls) => {
                const earnedFree = isClassEarnedByProgression(cls, activeChar, saveState.world);
                const goldCost = cls.goldUnlockCost ?? 500;
                const canAfford = earnedFree || availableGold >= goldCost;
                const pairSyn = getRaceClassSynergy(activeChar.raceId, cls.id);
                return (
                  <div
                    key={cls.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <AssetCrest
                          imageKey={cls.imageKey}
                          alt={contentRegistry.strings.t(cls.nameKey)}
                          sizeClass="w-8 h-8"
                        />
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold truncate">
                            {contentRegistry.strings.t(cls.nameKey)}
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)] capitalize">
                            {cls.category} · {cls.resources.join(' + ')}
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {formatClassUnlockRequirement(cls)}
                      </div>
                      {pairSyn && (
                        <div className="text-[10px] text-[var(--accent-gold)] truncate">
                          Synergy: {pairSyn.title}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => sendIntent({ type: 'UNLOCK_CLASS', classId: cls.id })}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      {earnedFree ? 'Claim Free (Earned!)' : `Unlock (${formatCompactNumber(goldCost)}g)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Tracked Quest & Faction Summary Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <ScrollText className="h-4 w-4 text-[var(--accent-gold)]" />
              Active Objective
            </h3>
            <button
              type="button"
              onClick={onJumpToQuests}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
            >
              Open Quests
            </button>
          </div>
          {trackedQuest.quest ? (
            <div className="space-y-1.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                {trackedQuest.readyToTurnIn && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                )}
                {contentRegistry.strings.t(trackedQuest.quest.nameKey)}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {trackedQuest.status === 'available'
                  ? 'Available — open Quests to speak with the Anchor NPC.'
                  : trackedQuest.readyToTurnIn
                    ? 'All objectives complete — turn in from the Quests journal.'
                    : trackedQuest.objectives
                      ? `${trackedQuest.objectives.filter((o) => o.current >= o.required).length}/${trackedQuest.objectives.length} objectives complete`
                      : 'In progress'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              No active quest tracked. Visit the Quests journal to speak with Anchor NPCs.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <Shield className="h-4 w-4 text-[var(--accent-gold)]" />
              Faction Standing
            </h3>
            <button
              type="button"
              onClick={onJumpToFactions}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
            >
              View Factions
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
            <span className="flex items-center gap-1.5">
              <Award className="h-4 w-4 text-[var(--accent-gold)]" />
              Valerian Crown Rep: <strong>{crownRep}</strong>
            </span>
            <span className="flex items-center gap-1.5">
              <Coins className="h-4 w-4 text-emerald-400" />
              Tokens (Per-Character): <strong>{crownTokens}</strong>
            </span>
          </div>
        </section>
      </div>

      {/* Multi-Character Roster */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[var(--accent-gold)]" />
            <div>
              <h3 className="font-display text-base font-bold">
                Character Roster ({rosterList.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Shared Bank Vault and Workshop Stations apply across every hero on this account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenNewCharacter}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            New Character
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rosterList.map((char) => {
            const isCurrent = char.id === activeChar.id;
            const cRace = contentRegistry.races.get(char.raceId);
            const cClass = contentRegistry.classes.get(char.classId);
            const cLv = char.classLevels[char.classId]?.level ?? 1;
            const canDelete = rosterList.length > 1;

            return (
              <div
                key={char.id}
                className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                  isCurrent
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AssetCrest
                    imageKey={cClass?.imageKey ?? 'race_valeri'}
                    alt={char.name}
                    sizeClass="w-10 h-10"
                  />
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold truncate">{char.name}</div>
                    <div className="text-xs text-[var(--text-secondary)] truncate">
                      {cRace ? contentRegistry.strings.t(cRace.nameKey) : char.raceId} ·{' '}
                      {cClass ? contentRegistry.strings.t(cClass.nameKey) : char.classId} Lv {cLv}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isCurrent ? (
                    <span className="text-xs font-mono-num text-[var(--accent-gold)] font-bold px-2">
                      Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => sendIntent({ type: 'SWITCH_CHARACTER', characterId: char.id })}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
                    >
                      Switch
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canDelete}
                    aria-label={`Delete ${char.name}`}
                    title={
                      canDelete
                        ? `Delete ${char.name}`
                        : 'Cannot delete your last remaining character'
                    }
                    onClick={() => onOpenDeleteCharacter(char)}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-red-500/35 text-red-300 flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
