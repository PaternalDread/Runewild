import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Compass,
  Lock,
  MessageSquare,
  ScrollText,
  Sparkles,
  Store,
  Target,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { checkUnlockCondition, contentRegistry } from '../registry/contentRegistry';
import { countClassChangeRunes } from '../sim/inventory';
import { areQuestObjectivesComplete, getQuestObjectiveVerb } from '../sim/quests';
import { getRaceClassSynergy } from '../sim/raceClass';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  SaveState,
  UnlockCondition,
} from '../types/schema';

interface QuestsAndNpcViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToOutfitter?: () => void;
  onGoToQuestTarget?: (questId: ContentId, objectiveId: ContentId) => void;
}

function formatConditionLabel(cond: UnlockCondition): string {
  switch (cond.type) {
    case 'race':
      return `Race: ${cond.targetId}`;
    case 'class':
      return `Class: ${cond.targetId}`;
    case 'skill_level':
      return `${cond.targetId} Lv ${cond.amount}`;
    case 'quest_complete': {
      const questKey = cond.targetId ? contentRegistry.quests.get(cond.targetId)?.nameKey : undefined;
      return `Quest done: ${contentRegistry.strings.t(questKey ?? cond.targetId ?? 'quest')}`;
    }
    case 'not_quest_complete':
      return `Not yet completed`;
    case 'world_flag':
      return cond.flagValue === false
        ? 'One-time reward'
        : `Flag: ${cond.targetId}`;
    default:
      return `${cond.type}: ${cond.targetId}`;
  }
}

export function DialogueModal({
  saveState,
  activeChar,
  sendIntent,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
}) {
  const activeDlg = saveState.activeDialogue;
  if (!activeDlg) return null;

  const dialogueDef = contentRegistry.dialogues.get(activeDlg.dialogueId);
  const npcDef = contentRegistry.npcs.get(activeDlg.npcId);
  if (!dialogueDef) return null;

  const node = dialogueDef.nodes[activeDlg.nodeId] ?? dialogueDef.nodes.root;
  if (!node) return null;

  const isClassMaster = activeDlg.npcId === 'npc_class_master';
  const runesOwned = isClassMaster ? countClassChangeRunes(activeChar, saveState) : 0;
  const inCombat =
    activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon';
  const allClasses = contentRegistry.classes.all();
  const currentClassDef = contentRegistry.classes.get(activeChar.classId);
  const currentClassLv = activeChar.classLevels[activeChar.classId]?.level ?? 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm p-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="NPC Dialogue"
    >
      <div
        className={`w-full ${
          isClassMaster ? 'max-w-2xl' : 'max-w-xl'
        } max-h-[88vh] flex flex-col rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] shadow-2xl overflow-hidden`}
      >
        <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--bg-elevated)] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <AssetCrest
              imageKey={npcDef?.imageKey ?? 'npc_fallback'}
              alt={npcDef ? contentRegistry.strings.t(npcDef.nameKey) : activeDlg.npcId}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <div className="font-display text-base font-bold truncate">
                {npcDef ? contentRegistry.strings.t(npcDef.nameKey) : activeDlg.npcId}
              </div>
              <div className="text-xs text-[var(--accent-gold)] truncate">
                {npcDef ? contentRegistry.strings.t(npcDef.titleKey) : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close dialogue"
            onClick={() => sendIntent({ type: 'CLOSE_DIALOGUE' })}
            className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            {contentRegistry.strings.t(node.textKey)}
          </p>

          {/* Interactive Class Master Respec Panel (Req #6) */}
          {isClassMaster && (
            <div
              data-testid="class-master-service-panel"
              className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-4 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-display text-sm font-bold text-[var(--accent-gold)]">
                    Path Re-Attunement Service
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Consumes 1 Class Change Rune (Runecrafting Lv 25 · Faction Vendors Rank 2 · Anchor Bosses)
                  </div>
                </div>
                <span className="text-xs font-mono-num px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] font-bold">
                  Runes Owned: {runesOwned}
                </span>
              </div>

              {inCombat && (
                <div className="text-xs text-amber-300 font-semibold">
                  Leave active combat or dungeon before changing your Class or Subclass.
                </div>
              )}

              {/* Subclass Switching for Current Class (Free Once Unlocked at Lv 20 / Lv 40) */}
              {currentClassDef && currentClassDef.subclasses.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {contentRegistry.strings.t(currentClassDef.nameKey)} Subclasses (Class Lv{' '}
                    {currentClassLv}/500 · Free Swap Once Unlocked)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {currentClassDef.subclasses.map((sub) => {
                      const isCurrentSub = activeChar.subclassId === sub.id;
                      const unlocked = currentClassLv >= sub.unlockClassLevel;
                      const hasOtherSub = Boolean(activeChar.subclassId) && !isCurrentSub;
                      return (
                        <div
                          key={sub.id}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-bold">
                              {contentRegistry.strings.t(sub.nameKey)}
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              {contentRegistry.strings.t(sub.descriptionKey)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!unlocked || isCurrentSub}
                            onClick={() =>
                              sendIntent({ type: 'SELECT_SUBCLASS', subclassId: sub.id })
                            }
                            className="w-full min-h-[32px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            {isCurrentSub
                              ? 'Active Subclass'
                              : !unlocked
                                ? `Requires Lv ${sub.unlockClassLevel}`
                                : hasOtherSub
                                  ? 'Switch Subclass (Free)'
                                  : 'Select Subclass (Free)'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* All 20 Classes Grid */}
              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Re-Attune Class ({saveState.account.unlockedClassIds.length}/{allClasses.length}{' '}
                  Unlocked)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {allClasses.map((cls) => {
                    const isCurrent = cls.id === activeChar.classId;
                    const isUnlocked = saveState.account.unlockedClassIds.includes(cls.id);
                    const lv = activeChar.classLevels[cls.id]?.level ?? 1;
                    const syn = getRaceClassSynergy(activeChar.raceId, cls.id);
                    return (
                      <div
                        key={cls.id}
                        className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 ${
                          isCurrent
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <AssetCrest
                            imageKey={cls.imageKey}
                            alt={contentRegistry.strings.t(cls.nameKey)}
                            sizeClass="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {contentRegistry.strings.t(cls.nameKey)}{' '}
                              <span className="font-mono-num text-[10px] text-[var(--text-secondary)]">
                                Lv {lv}
                              </span>
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)] truncate">
                              {syn ? syn.title : cls.category}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={inCombat || isCurrent || !isUnlocked || runesOwned < 1}
                          onClick={() =>
                            sendIntent({ type: 'RESPEC_CLASS', classId: cls.id })
                          }
                          className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[10px] font-bold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isCurrent
                            ? 'Current'
                            : !isUnlocked
                              ? 'Locked'
                              : 'Change (1 Rune)'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {node.choices.map((choice, idx) => {
              const gates = choice.gates ?? [];
              const unmet = gates.filter(
                (g) => !checkUnlockCondition(g, activeChar, saveState.world, saveState.account)
              );
              const unlocked = unmet.length === 0;
              const isOneTimeUsed = unmet.some(
                (g) => g.type === 'world_flag' && g.flagValue === false
              );
              const alreadyDone = unmet.some((g) => g.type === 'not_quest_complete');

              return (
                <button
                  key={`${activeDlg.nodeId}-${idx}`}
                  type="button"
                  disabled={!unlocked}
                  onClick={() =>
                    sendIntent({
                      type: 'SELECT_DIALOGUE_CHOICE',
                      choiceIndex: idx,
                    })
                  }
                  className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs transition-colors flex flex-wrap items-center justify-between gap-2 ${
                    unlocked
                      ? 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] opacity-55 cursor-not-allowed'
                  }`}
                >
                  <span className="font-medium">
                    {contentRegistry.strings.t(choice.textKey)}
                  </span>
                  {!unlocked && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono-num px-2 py-0.5 rounded bg-black/25 text-amber-300 border border-amber-500/30">
                      <Lock className="h-3 w-3" />
                      {isOneTimeUsed
                        ? 'Claimed'
                        : alreadyDone
                          ? 'Completed'
                          : unmet.map(formatConditionLabel).join(' · ')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QuestsAndNpcView({
  saveState,
  activeChar,
  sendIntent,
  onJumpToOutfitter,
  onGoToQuestTarget,
}: QuestsAndNpcViewProps) {
  const [npcRegionFilter, setNpcRegionFilter] = useState<'all' | 'local'>('all');
  const [journalTab, setJournalTab] = useState<'active' | 'available' | 'completed'>('active');
  const [questlineFilter, setQuestlineFilter] = useState<'all' | 'main' | 'class' | 'faction' | 'side'>('all');
  const allNpcs = useMemo(() => {
    const list = [...contentRegistry.npcs.all()];
    // Put Class Master first for easy access
    list.sort((a, b) => {
      if (a.id === 'npc_class_master') return -1;
      if (b.id === 'npc_class_master') return 1;
      return 0;
    });
    return list;
  }, []);
  const visibleNpcs = useMemo(
    () =>
      npcRegionFilter === 'local'
        ? allNpcs.filter(
            (n) => n.regionId === activeChar.currentRegionId || n.id === 'npc_class_master'
          )
        : allNpcs,
    [allNpcs, npcRegionFilter, activeChar.currentRegionId]
  );
  const allQuests = useMemo(() => contentRegistry.quests.all(), []);
  const sortQuests = (a: { questline?: string; chapterOrder?: number; recommendedLevel?: number }, b: { questline?: string; chapterOrder?: number; recommendedLevel?: number }) => {
    const lineOrder: Record<string, number> = { main: 0, class: 1, faction: 2, side: 3 };
    const la = lineOrder[a.questline ?? 'side'] ?? 3;
    const lb = lineOrder[b.questline ?? 'side'] ?? 3;
    if (la !== lb) return la - lb;
    const ca = a.chapterOrder ?? 999;
    const cb = b.chapterOrder ?? 999;
    if (ca !== cb) return ca - cb;
    return (a.recommendedLevel ?? 1) - (b.recommendedLevel ?? 1);
  };
  const matchesLine = (line?: string) =>
    questlineFilter === 'all' || (line ?? 'side') === questlineFilter;

  const availableQuests = useMemo(
    () =>
      contentRegistry.quests
        .availableFor(activeChar, saveState.world, saveState.account)
        .filter((q) => matchesLine(q.questline))
        .sort(sortQuests),
    [activeChar, saveState.world, saveState.account, questlineFilter]
  );
  const lockedQuests = useMemo(() => {
    const availIds = new Set(
      contentRegistry.quests
        .availableFor(activeChar, saveState.world, saveState.account)
        .map((q) => q.id)
    );
    return allQuests
      .filter(
        (q) =>
          !activeChar.completedQuestIds.includes(q.id) &&
          !activeChar.activeQuests[q.id] &&
          !availIds.has(q.id) &&
          matchesLine(q.questline)
      )
      .sort(sortQuests);
  }, [allQuests, activeChar, saveState.world, saveState.account, questlineFilter]);
  const activeQuestEntries = useMemo(
    () =>
      Object.entries(activeChar.activeQuests)
        .filter(([qId]) => {
          const q = contentRegistry.quests.get(qId);
          return q ? matchesLine(q.questline) : true;
        })
        .sort(([aId], [bId]) => {
          const qa = contentRegistry.quests.get(aId);
          const qb = contentRegistry.quests.get(bId);
          return sortQuests(qa ?? {}, qb ?? {});
        }),
    [activeChar.activeQuests, questlineFilter]
  );
  const completedQuestIdsFiltered = useMemo(
    () =>
      activeChar.completedQuestIds.filter((qId) => {
        const q = contentRegistry.quests.get(qId);
        return q ? matchesLine(q.questline) : true;
      }),
    [activeChar.completedQuestIds, questlineFilter]
  );
  const crownRep = activeChar.factionReputation.valerian_crown ?? 0;
  const crownTokens = activeChar.factionTokens.valerian_crown ?? 0;
  const storyFlags = useMemo(
    () => Object.entries(saveState.world.storyFlags).filter(([, v]) => Boolean(v)),
    [saveState.world.storyFlags]
  );

  const questlineBadge = (line?: string, chapterOrder?: number) => {
    switch (line) {
      case 'main':
        return {
          label: chapterOrder ? `Main Ch.${chapterOrder}` : 'Main Story',
          cls: 'border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]',
        };
      case 'class':
        return {
          label: 'Class Trial',
          cls: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
        };
      case 'faction':
        return {
          label: 'Faction Chain',
          cls: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
        };
      default:
        return {
          label: 'Side Quest',
          cls: 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
        };
    }
  };

  return (
    <div className="space-y-6">
      {/* Anchor NPCs & Faction Standing */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Anchor NPCs &amp; Regional Counsel
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Speak with quartermasters and elders across Kaeldrin for quests, faction standing &amp; lore
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            <button
              type="button"
              onClick={() => setNpcRegionFilter((f) => (f === 'all' ? 'local' : 'all'))}
              className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-sans font-semibold hover:border-[var(--accent-gold)]"
            >
              {npcRegionFilter === 'all' ? `All NPCs (${allNpcs.length})` : 'Local + Class Master'}
            </button>
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              Valerian Crown Rep: <strong className="text-[var(--accent-gold)]">{crownRep}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              Tokens: <strong className="text-emerald-400">{crownTokens}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleNpcs.map((npc) => {
            const region = contentRegistry.regions.get(npc.regionId);
            const npcQuests = allQuests.filter((q) => q.giverNpcId === npc.id);
            const completedCount = npcQuests.filter((q) =>
              activeChar.completedQuestIds.includes(q.id)
            ).length;
            const isClassMasterNpc = npc.id === 'npc_class_master';

            return (
              <div
                key={npc.id}
                className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
                  isClassMasterNpc
                    ? 'border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/8'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <AssetCrest
                    imageKey={npc.imageKey}
                    alt={contentRegistry.strings.t(npc.nameKey)}
                    sizeClass="w-12 h-12"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold truncate">
                        {contentRegistry.strings.t(npc.nameKey)}
                      </span>
                      <span className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                        {npcQuests.length} quest{npcQuests.length === 1 ? '' : 's'} ({completedCount} done)
                      </span>
                    </div>
                    <div className="text-xs text-[var(--accent-gold)]">
                      {contentRegistry.strings.t(npc.titleKey)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
                      <Compass className="h-3 w-3 shrink-0" />
                      {region ? contentRegistry.strings.t(region.nameKey) : npc.regionId}
                    </div>
                  </div>
                </div>

                {npc.isVendor && (
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[11px] text-[var(--text-secondary)] space-y-1">
                    <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Store className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                      Oakhaven Outfitter Link ({npc.shopBaseStockIds.length} base ·{' '}
                      {npc.shopRotatingPoolIds.length} rotating)
                    </div>
                    <div className="truncate">
                      Rotating preview:{' '}
                      {npc.shopRotatingPoolIds
                        .map((id) =>
                          contentRegistry.strings.t(contentRegistry.items.get(id)?.nameKey ?? id)
                        )
                        .join(', ')}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      sendIntent({ type: 'START_DIALOGUE', npcId: npc.id })
                    }
                    className="flex-1 min-h-[38px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Speak
                  </button>
                  {npc.isVendor && onJumpToOutfitter && (
                    <button
                      type="button"
                      onClick={onJumpToOutfitter}
                      className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold hover:border-[var(--accent-gold)] flex items-center gap-1.5"
                    >
                      <Store className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                      Open Shop
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Structured Quest Journal (Active | Available | Completed + Questline Filter) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">Quest Journal</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Structured Main Story chapters, Class Trials, Faction Chains &amp; Side Quests
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 text-xs">
              {(
                [
                  ['active', `Active (${Object.keys(activeChar.activeQuests).length})`],
                  ['available', `Available (${availableQuests.length})`],
                  ['completed', `Completed (${activeChar.completedQuestIds.length}/${allQuests.length})`],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setJournalTab(tabKey)}
                  className={`min-h-[34px] px-3 rounded-lg font-semibold transition-colors ${
                    journalTab === tabKey
                      ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Questline Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Lines'],
              ['main', 'Main Story'],
              ['class', 'Class Trials'],
              ['faction', 'Faction Chains'],
              ['side', 'Side Quests'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuestlineFilter(key)}
              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                questlineFilter === key
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ACTIVE TAB */}
        {journalTab === 'active' && (
          <div className="space-y-3">
            {activeQuestEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-4 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  No active quests matching this filter. Switch to the Available tab to accept new
                  chapters or Class Trials.
                </span>
                <button
                  type="button"
                  onClick={() => setJournalTab('available')}
                  className="min-h-[32px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
                >
                  Browse Available ({availableQuests.length})
                </button>
              </div>
            ) : (
              activeQuestEntries.map(([qId, progress]) => {
                const quest = contentRegistry.quests.get(qId);
                if (!quest) return null;
                const ready = areQuestObjectivesComplete(quest, progress);
                const isTracked = activeChar.trackedQuestId === quest.id;
                const badge = questlineBadge(quest.questline, quest.chapterOrder);
                const unlockedClassDef = quest.unlocksClassId
                  ? contentRegistry.classes.get(quest.unlocksClassId)
                  : undefined;

                return (
                  <div
                    key={quest.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      ready
                        ? 'border-emerald-500/50 bg-emerald-500/5'
                        : isTracked
                          ? 'border-[var(--accent-gold)]/50 bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-sm font-bold">
                            {contentRegistry.strings.t(quest.nameKey)}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num px-2 py-0.5 rounded border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          {quest.recommendedLevel && (
                            <span className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                              Rec. Lv {quest.recommendedLevel}
                            </span>
                          )}
                          {unlockedClassDef && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-violet-400/50 bg-violet-500/20 text-violet-200">
                              Unlocks {contentRegistry.strings.t(unlockedClassDef.nameKey)}
                            </span>
                          )}
                          {isTracked && (
                            <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] border border-[var(--accent-gold)]/40">
                              Tracked
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {contentRegistry.strings.t(quest.descriptionKey)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isTracked && (
                          <button
                            type="button"
                            onClick={() =>
                              sendIntent({ type: 'TRACK_QUEST', questId: quest.id })
                            }
                            className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium flex items-center gap-1 hover:border-[var(--accent-gold)]"
                          >
                            <Target className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                            Track
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() =>
                            sendIntent({ type: 'COMPLETE_QUEST', questId: quest.id })
                          }
                          className="min-h-[34px] px-3.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {ready ? 'Complete Quest & Claim' : 'In Progress'}
                        </button>
                      </div>
                    </div>

                    {/* Objective Progress Bars + Go To Navigation */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {quest.objectives.map((obj) => {
                        const cur = Math.min(obj.requiredCount, progress[obj.id] ?? 0);
                        const pct = Math.round((cur / Math.max(1, obj.requiredCount)) * 100);
                        const done = cur >= obj.requiredCount;
                        const targetName = resolveObjectiveTargetName(obj.kind, obj.targetId);
                        const isInteractiveObj =
                          obj.kind === 'deliver' ||
                          obj.kind === 'story' ||
                          obj.kind === 'puzzle' ||
                          obj.kind === 'choice' ||
                          obj.kind === 'escort';
                        return (
                          <div
                            key={obj.id}
                            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                          >
                            <div className="flex items-center justify-between text-[11px] gap-2">
                              <span className="truncate font-medium">
                                {getQuestObjectiveVerb(obj, contentRegistry)}: {targetName}
                              </span>
                              <span className="font-mono-num text-[var(--accent-gold)] shrink-0">
                                {cur}/{obj.requiredCount}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
                              <div
                                className="h-full origin-left bg-emerald-400 transition-transform"
                                style={{ transform: `scaleX(${pct / 100})` }}
                              />
                            </div>
                            {!done && (
                              <div className="flex items-center gap-1.5 pt-0.5">
                                {onGoToQuestTarget && (
                                  <button
                                    type="button"
                                    onClick={() => onGoToQuestTarget(quest.id, obj.id)}
                                    className="min-h-[28px] px-2.5 rounded-md border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[11px] font-semibold flex items-center gap-1 hover:bg-[var(--accent-gold)]/20"
                                  >
                                    Go To
                                    <ArrowRight className="h-3 w-3" />
                                  </button>
                                )}
                                {isInteractiveObj && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      sendIntent({
                                        type: 'ADVANCE_QUEST_OBJECTIVE',
                                        questId: quest.id,
                                        objectiveId: obj.id,
                                      })
                                    }
                                    className="min-h-[28px] px-2.5 rounded-md bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-[11px] font-semibold"
                                  >
                                    {obj.kind === 'deliver' ? 'Deliver' : 'Advance'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* AVAILABLE TAB */}
        {journalTab === 'available' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Ready to Accept ({availableQuests.length})
              </h3>
              {availableQuests.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No unlocked quests waiting for this filter. Complete active quests to unlock
                  deeper chapters.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {availableQuests.map((quest) => {
                    const giver = quest.giverNpcId
                      ? contentRegistry.npcs.get(quest.giverNpcId)
                      : undefined;
                    const badge = questlineBadge(quest.questline, quest.chapterOrder);
                    const unlockedClassDef = quest.unlocksClassId
                      ? contentRegistry.classes.get(quest.unlocksClassId)
                      : undefined;
                    return (
                      <div
                        key={quest.id}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-display text-sm font-bold">
                                  {contentRegistry.strings.t(quest.nameKey)}
                                </span>
                                <span
                                  className={`text-[10px] font-mono-num px-2 py-0.5 rounded border ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                                {quest.recommendedLevel && (
                                  <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                                    Rec. Lv {quest.recommendedLevel}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)]">
                                Giver:{' '}
                                {giver ? contentRegistry.strings.t(giver.nameKey) : quest.giverNpcId}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                sendIntent({ type: 'ACCEPT_QUEST', questId: quest.id })
                              }
                              className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold shrink-0"
                            >
                              Accept Quest
                            </button>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {contentRegistry.strings.t(quest.descriptionKey)}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num text-[var(--text-secondary)]">
                          {unlockedClassDef && (
                            <span className="px-2 py-0.5 rounded border border-violet-400/50 bg-violet-500/20 text-violet-200 font-sans font-semibold">
                              Unlocks Class: {contentRegistry.strings.t(unlockedClassDef.nameKey)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-gold)]">
                            <Coins className="h-3 w-3" />+{quest.rewards.gold}g
                          </span>
                          <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                            +{quest.rewards.factionRep} Rep
                          </span>
                          {quest.rewards.xp.map((x) => (
                            <span
                              key={x.skillId}
                              className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                            >
                              +{x.amount} {x.skillId} XP
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {lockedQuests.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  Upcoming Chapters &amp; Trials ({lockedQuests.length} Locked)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {lockedQuests.map((quest) => {
                    const badge = questlineBadge(quest.questline, quest.chapterOrder);
                    return (
                      <div
                        key={quest.id}
                        className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)]/45 p-3 space-y-1.5 opacity-80"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Lock className="h-3 w-3 text-[var(--text-secondary)] shrink-0" />
                          <span className="text-xs font-bold truncate">
                            {contentRegistry.strings.t(quest.nameKey)}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          Requires: {quest.prerequisites.map(formatConditionLabel).join(' & ')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* COMPLETED TAB */}
        {journalTab === 'completed' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                <Award className="h-4 w-4 text-emerald-400" />
                Completed Quests ({completedQuestIdsFiltered.length})
              </h3>
              {completedQuestIdsFiltered.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  None completed in this category yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {completedQuestIdsFiltered.map((qId) => {
                    const q = contentRegistry.quests.get(qId);
                    const badge = questlineBadge(q?.questline, q?.chapterOrder);
                    return (
                      <div
                        key={qId}
                        className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-emerald-200 truncate">
                            {q ? contentRegistry.strings.t(q.nameKey) : qId}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Story Flags &amp; Discovered Lore
              </h3>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-num">
                {storyFlags.length === 0 ? (
                  <span className="text-[var(--text-secondary)]">No world story flags set yet.</span>
                ) : (
                  storyFlags.map(([flag]) => (
                    <span
                      key={flag}
                      className="px-2 py-0.5 rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]"
                    >
                      {flag}
                    </span>
                  ))
                )}
              </div>
              <div className="space-y-1.5 pt-1 max-h-[320px] overflow-y-auto pr-1">
                {saveState.account.discoveredLoreIds.map((loreId) => {
                  const lore = contentRegistry.lore.get(loreId);
                  return (
                    <div
                      key={loreId}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs space-y-1"
                    >
                      <div className="font-display font-bold text-[var(--accent-gold)]">
                        {lore ? contentRegistry.strings.t(lore.titleKey) : loreId}
                      </div>
                      {lore && (
                        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                          {contentRegistry.strings.t(lore.bodyKey)}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function resolveObjectiveTargetName(kind: string, targetId: ContentId): string {
  if (kind === 'kill') {
    return contentRegistry.strings.t(
      contentRegistry.enemies.get(targetId)?.nameKey ?? targetId
    );
  }
  if (kind === 'explore') {
    const d = contentRegistry.dungeons.get(targetId);
    if (d) return contentRegistry.strings.t(d.nameKey);
    const r = contentRegistry.regions.get(targetId);
    if (r) return contentRegistry.strings.t(r.nameKey);
    return contentRegistry.strings.t(targetId);
  }
  if (kind === 'craft') {
    const rec = contentRegistry.recipes.get(targetId);
    if (rec) return contentRegistry.strings.t(rec.nameKey);
  }
  const item = contentRegistry.items.get(targetId);
  if (item) return contentRegistry.strings.t(item.nameKey);
  const npc = contentRegistry.npcs.get(targetId);
  if (npc) return contentRegistry.strings.t(npc.nameKey);
  return targetId.replace(/_/g, ' ');
}
