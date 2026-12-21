import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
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
import { TalentsPanel } from './TalentsPanel';
import { V100_ACHIEVEMENTS } from '../content/achievements/v100Achievements';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import {
  computeCharacterDerivedStats,
  countClassChangeRunes,
} from '../sim/inventory';
import { getTrackedQuestSummary } from '../sim/quests';
import {
  formatClassUnlockRequirement,
  getRaceClassSynergy,
  isClassEarnedByProgression,
} from '../sim/raceClass';
import { getTalentPoolSummary } from '../sim/talents';
import { getLevelBand, MAX_LEVEL, xpForLevel } from '../sim/xp';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type { CharacterState, ContentId, GameIntent, SaveState } from '../types/schema';

const PROFILE_AVATAR_OPTIONS = [
  { id: 'race_valeri', label: 'Valeri Crest' },
  { id: 'race_sylvaris', label: 'Sylvaris Crest' },
  { id: 'race_kaldar', label: 'Kaldar Crest' },
  { id: 'race_drakoni', label: 'Drakoni Crest' },
  { id: 'race_vaelborn', label: 'Vaelborn Crest' },
  { id: 'race_ironbound', label: 'Ironbound Crest' },
];

interface CharacterViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onOpenNewCharacter: () => void;
  onOpenDeleteCharacter: (char: CharacterState) => void;
  onJumpToQuests: () => void;
  onJumpToFactions: () => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}

export function CharacterView({
  saveState,
  activeChar,
  sendIntent,
  onOpenNewCharacter,
  onOpenDeleteCharacter,
  onJumpToQuests,
  onJumpToFactions,
  onOpenInCodex,
}: CharacterViewProps) {
  const [showTalentsPanel, setShowTalentsPanel] = useState(false);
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

  const currentClassProg = activeChar.classLevels[activeChar.classId] ?? { level: 1, xp: 0 };
  const currentClassLv = currentClassProg.level;
  const currentClassXpCurve = classDef?.xpCurve ?? {
    baseXp: 110,
    growthRate: 1.12,
    softCapLevel: 100,
    softCapExponent: 1.04,
  };
  const currentClassNextXp = xpForLevel(currentClassLv, currentClassXpCurve);
  const currentClassXpPct =
    currentClassLv >= MAX_LEVEL
      ? 100
      : Math.max(0, Math.min(100, (currentClassProg.xp / Math.max(1, currentClassNextXp)) * 100));
  const classChangeRunes = useMemo(
    () => countClassChangeRunes(activeChar, saveState),
    [activeChar, saveState]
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

  const rosterList = useMemo(
    () => Object.values(saveState.characters),
    [saveState.characters]
  );

  const profile = saveState.account.profile ?? {
    username: 'Runewild Wayfarer',
    avatarId: 'race_valeri',
    title: 'Anchor Initiate',
    featuredCharacterId: activeChar.id,
  };
  const [profileNameDraft, setProfileNameDraft] = useState(profile.username);

  const unlockedTitles = useMemo(() => {
    const titles = new Set<string>(['Anchor Initiate', 'Kaeldrin Wayfarer']);
    if (saveState.account.paragonUnlocked) {
      titles.add('True Paragon of the Runewild');
    }
    const unlockedIds = new Set(saveState.account.unlockedAchievementIds ?? []);
    for (const ach of V100_ACHIEVEMENTS) {
      if (unlockedIds.has(ach.id) && ach.titleReward) {
        titles.add(ach.titleReward);
      }
    }
    if (profile.title) titles.add(profile.title);
    return Array.from(titles);
  }, [saveState.account.paragonUnlocked, saveState.account.unlockedAchievementIds, profile.title]);

  const totalSkillLevel = Object.values(activeChar.skills).reduce((s, p) => s + p.level, 0);
  const crownRep = activeChar.factionReputation.valerian_crown ?? 0;
  const crownTokens = activeChar.factionTokens.valerian_crown ?? 0;
  const availableGold =
    activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);

  return (
    <div className="space-y-5">
      {/* Local Cosmetic Account Profile Card */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AssetCrest
              imageKey={profile.avatarId || 'race_valeri'}
              alt={profile.username}
              sizeClass="w-11 h-11"
            />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                Local Account Profile (Cosmetic · Offline)
              </div>
              <div className="font-display text-base font-bold">
                {profile.username}{' '}
                <span className="text-xs font-normal text-[var(--accent-gold)]">
                  · {profile.title}
                </span>
              </div>
            </div>
          </div>
          <div className="text-xs font-mono-num text-[var(--text-secondary)]">
            Account Lv <strong className="text-[var(--accent-gold)]">{saveState.account.accountLevel}</strong> ·{' '}
            {saveState.account.unlockedAchievementIds?.length ?? 0}/{V100_ACHIEVEMENTS.length} Achievements
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          <div className="flex gap-1.5">
            <input
              type="text"
              aria-label="Account Display Name"
              value={profileNameDraft}
              onChange={(e) => setProfileNameDraft(e.target.value)}
              maxLength={32}
              className="flex-1 min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                sendIntent({
                  type: 'UPDATE_ACCOUNT_PROFILE',
                  patch: { username: profileNameDraft.trim() || 'Runewild Wayfarer' },
                })
              }
              className="min-h-[36px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold text-[11px]"
            >
              Save
            </button>
          </div>

          <select
            aria-label="Account Avatar Crest"
            value={profile.avatarId}
            onChange={(e) =>
              sendIntent({
                type: 'UPDATE_ACCOUNT_PROFILE',
                patch: { avatarId: e.target.value },
              })
            }
            className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
          >
            {PROFILE_AVATAR_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Account Title"
            value={profile.title}
            onChange={(e) =>
              sendIntent({
                type: 'UPDATE_ACCOUNT_PROFILE',
                patch: { title: e.target.value },
              })
            }
            className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
          >
            {unlockedTitles.map((t) => (
              <option key={t} value={t}>
                Title: {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Featured Character"
            value={profile.featuredCharacterId || activeChar.id}
            onChange={(e) =>
              sendIntent({
                type: 'UPDATE_ACCOUNT_PROFILE',
                patch: { featuredCharacterId: e.target.value },
              })
            }
            className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
          >
            {rosterList.map((ch) => (
              <option key={ch.id} value={ch.id}>
                Featured: {ch.name}
              </option>
            ))}
          </select>
        </div>
      </section>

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
              <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5">
                <span>
                  {raceDef ? contentRegistry.strings.t(raceDef.nameKey) : activeChar.raceId} ·{' '}
                  {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId} Lv{' '}
                  {currentClassLv} / {MAX_LEVEL}
                  {activeChar.subclassId
                    ? ` · ${contentRegistry.strings.t(
                        `subclass.${activeChar.subclassId.replace(/^subclass_/, '')}.name`
                      )}`
                    : ''}
                </span>
                <span className="px-1.5 py-0.5 rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[10px] font-mono-num uppercase text-[var(--accent-gold)]">
                  {getLevelBand(currentClassLv)}
                </span>
              </div>
              {synergy && (
                <div className="text-xs text-[var(--accent-gold)] font-medium mt-0.5">
                  {synergy.title} — {synergy.summary}
                </div>
              )}
              <div className="mt-1.5 max-w-xs space-y-0.5" data-testid="character-class-xp-bar">
                <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-secondary)]">
                  <span>Class Mastery XP</span>
                  <span>
                    {currentClassLv >= MAX_LEVEL
                      ? 'MAX'
                      : `${formatCompactNumber(Math.floor(currentClassProg.xp))} / ${formatCompactNumber(currentClassNextXp)} (${Math.floor(currentClassXpPct)}%)`}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full origin-left bg-[var(--accent-gold)] transition-transform duration-150"
                    style={{ transform: `scaleX(${currentClassXpPct / 100})` }}
                  />
                </div>
              </div>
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
            {onOpenInCodex && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenInCodex(activeChar.raceId, 'peoples')}
                  className="min-h-[28px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[11px] font-sans font-semibold inline-flex items-center gap-1"
                >
                  <BookOpen className="h-3 w-3" />
                  Race
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInCodex(activeChar.classId, 'classes')}
                  className="min-h-[28px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[11px] font-sans font-semibold inline-flex items-center gap-1"
                >
                  <BookOpen className="h-3 w-3" />
                  Class
                </button>
              </div>
            )}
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
      <section
        data-testid="character-class-mastery-section"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--accent-gold)]" />
            <div>
              <h3 className="font-display text-base font-bold">
                Class Mastery, Subclasses &amp; Race×Class Synergy ({saveState.account.unlockedClassIds.length}/
                {contentRegistry.classes.all().length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Respec keeps all class levels intact and safely unequips incompatible gear
              </p>
            </div>
          </div>
          {synergy && (
            <span className="text-xs font-semibold px-3 py-1 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]">
              Synergy: {synergy.title}
            </span>
          )}
        </div>

        <div
          data-testid="active-pairing-class-list"
          className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num"
        >
          {saveState.account.unlockedClassIds.map((cId) => (
            <span
              key={cId}
              className={`px-2 py-0.5 rounded border capitalize whitespace-nowrap ${
                cId === activeChar.classId
                  ? 'border-[var(--accent-gold)] text-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              {cId} Lv {activeChar.classLevels[cId]?.level ?? 1}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {/* Subclasses (Lv 20 & Lv 40 — Free Swap Once Unlocked) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {classDef ? contentRegistry.strings.t(classDef.nameKey) : activeChar.classId}{' '}
                Subclasses (Free Swap)
              </span>
              <span className="font-mono-num text-[var(--accent-gold)]">
                Lv {currentClassLv} / {MAX_LEVEL}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(classDef?.subclasses ?? []).map((sub) => {
                const unlocked = currentClassLv >= sub.unlockClassLevel;
                const selected = activeChar.subclassId === sub.id;
                const hasExistingOtherSubclass =
                  Boolean(activeChar.subclassId) && activeChar.subclassId !== sub.id;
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
                          : hasExistingOtherSubclass
                            ? 'Switch Free'
                            : 'Select Subclass'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Class Master NPC & Class Change Rune Service */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Base Class Respec
                </span>
                <span className="text-xs font-mono-num px-2.5 py-0.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-bold">
                  Class Change Runes: {classChangeRunes}
                </span>
              </div>

              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs space-y-1">
                <div className="font-display font-bold text-[var(--accent-gold)]">
                  Vaelor, Arbiter of Paths (Oakhaven Reach)
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Changing your Base Class requires visiting the Class Master with 1 Class Change
                  Rune (etched via Runecrafting Lv 25, purchased from Faction Vendors at Rank 2, or
                  looted from Anchor bosses). Subclasses unlock at Class Lv 20 &amp; Lv 40 and can
                  be swapped freely anytime. All past Class levels are preserved and incompatible
                  gear is safely returned to your bag.
                </p>
              </div>

              {inActiveCombat && (
                <p className="text-xs text-amber-300">
                  Exit combat or dungeon before re-attuning your Class with Vaelor.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => sendIntent({ type: 'START_DIALOGUE', npcId: 'npc_class_master' })}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
            >
              Visit Class Master (Arbiter of Paths)
            </button>
          </div>
        </div>

        {/* Advanced Class Unlocks (Progression & Class Trial Quests Only) */}
        {lockedClasses.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Advanced Classes ({lockedClasses.length} Locked — Earn via Skill Milestones or Class
                Trial Quests)
              </h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {lockedClasses.map((cls) => {
                const earnedFree = isClassEarnedByProgression(cls, activeChar, saveState.world);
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
                      disabled={!earnedFree}
                      onClick={() => sendIntent({ type: 'UNLOCK_CLASS', classId: cls.id })}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      {earnedFree ? 'Claim Unlocked Class' : 'Locked — Complete Trial / Skill Goal'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Lv500 3-Tree Class Talents (Dual Pool + Rebirth Blueprints) */}
      <section
        data-testid="character-talents-section"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
      >
        {(() => {
          const tSummary = getTalentPoolSummary(activeChar, undefined, contentRegistry);
          return (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
                  Class Talents &amp; Rebirth Blueprints
                </h3>
                <p className="text-xs text-[var(--text-secondary)] font-mono-num">
                  Combat: {tSummary.combatSpent}/{tSummary.combatTotal} pts · Mastery:{' '}
                  {tSummary.masterySpent}/{tSummary.masteryTotal} pts
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-talents-panel-btn"
                onClick={() => setShowTalentsPanel((prev) => !prev)}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
              >
                {showTalentsPanel ? 'Hide Talents (Auto-Save)' : 'Open 3-Tree Talents'}
              </button>
            </div>
          );
        })()}
        {showTalentsPanel && (
          <TalentsPanel
            character={activeChar}
            sendIntent={sendIntent}
            onClose={() => setShowTalentsPanel(false)}
          />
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
