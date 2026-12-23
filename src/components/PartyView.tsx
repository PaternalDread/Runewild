import { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Crown,
  Hammer,
  PauseCircle,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trees,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import {
  MAX_PARTY_SIZE,
  computeCraftingPartyAura,
  computeGatheringPartyAura,
  getRaidReadinessSummary,
  inferDefaultPartyRole,
} from '../sim/party';
import type {
  CharacterState,
  GameIntent,
  PartyLootPolicy,
  PartyMemberActivityState,
  PartyMode,
  PartyRole,
  PartyTemplateTag,
  SaveState,
} from '../types/schema';

interface PartyViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
}

const PARTY_MODES: { id: PartyMode; label: string; desc: string }[] = [
  { id: 'combat', label: 'Combat', desc: 'Hunting Grounds leader-follow combat' },
  { id: 'dungeon', label: 'Dungeon', desc: '50 structured dungeons with difficulty scaling' },
  { id: 'raid', label: 'Raid', desc: '4–8 member raid readiness & boss encounters' },
  { id: 'infinite', label: 'Infinite', desc: 'Endless scaling dungeon floors' },
  { id: 'gathering', label: 'Gathering', desc: 'Synced lifeskill mirroring + cooperative aura' },
  { id: 'crafting', label: 'Crafting / Workshop', desc: 'Synced Workshop mirroring + assist aura (zero double spend)' },
];

const PARTY_ROLES: { id: PartyRole; label: string }[] = [
  { id: 'tank', label: 'Tank / Vanguard' },
  { id: 'healer', label: 'Healer' },
  { id: 'dps', label: 'DPS' },
  { id: 'support', label: 'Support / Controller' },
  { id: 'hybrid', label: 'Hybrid' },
];

const LOOT_POLICIES: { id: PartyLootPolicy; label: string; desc: string }[] = [
  { id: 'leader_bag', label: 'Leader Bag → Bank', desc: 'Drops route to leader bag with spillover to Shared Bank' },
  { id: 'shared_bank', label: 'Shared Bank First', desc: 'Prioritize routing party drops to Shared Bank Vault' },
  { id: 'need_greed', label: 'Role Priority', desc: 'Prefer class/role upgrades for active party roster' },
];

const STATE_BADGE_META: Record<
  PartyMemberActivityState,
  { label: string; cls: string }
> = {
  LEADING: {
    label: 'LEADING',
    cls: 'border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]',
  },
  ASSISTING: {
    label: 'ASSISTING',
    cls: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300',
  },
  IN_COMBAT: {
    label: 'IN COMBAT',
    cls: 'border-rose-500/45 bg-rose-500/12 text-rose-300',
  },
  PAUSED_IN_PARTY: {
    label: 'PAUSED IN PARTY',
    cls: 'border-amber-500/45 bg-amber-500/12 text-amber-300',
  },
  STANDBY: {
    label: 'STANDBY',
    cls: 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
  },
};

export function PartyView({ saveState, activeChar, sendIntent }: PartyViewProps) {
  const allChars = useMemo(() => Object.values(saveState.characters), [saveState.characters]);
  const party = saveState.account.partyState;
  const presets = saveState.account.partyPresets ?? [];

  const [draftMode, setDraftMode] = useState<PartyMode>(party?.mode ?? 'combat');
  const [draftMemberIds, setDraftMemberIds] = useState<string[]>(() =>
    party
      ? party.members.filter((m) => m.characterId !== activeChar.id).map((m) => m.characterId)
      : allChars.filter((c) => c.id !== activeChar.id).slice(0, MAX_PARTY_SIZE - 1).map((c) => c.id)
  );
  const [presetName, setPresetName] = useState('');
  const [presetTemplateTag, setPresetTemplateTag] = useState<PartyTemplateTag>('dungeon_push');

  const effectiveMode: PartyMode = party?.mode ?? draftMode;
  const effectiveLeaderId = party?.leaderId ?? activeChar.id;
  const leaderChar = saveState.characters[effectiveLeaderId] ?? activeChar;

  const readiness = useMemo(() => getRaidReadinessSummary(saveState, 4), [saveState]);
  const gatheringAura = useMemo(
    () => computeGatheringPartyAura(saveState, effectiveLeaderId),
    [saveState, effectiveLeaderId]
  );
  const craftingAura = useMemo(
    () => computeCraftingPartyAura(saveState, effectiveLeaderId),
    [saveState, effectiveLeaderId]
  );

  const toggleDraftMember = (charId: string) => {
    if (charId === activeChar.id) return;
    setDraftMemberIds((prev) => {
      if (prev.includes(charId)) return prev.filter((id) => id !== charId);
      if (prev.length >= MAX_PARTY_SIZE - 1) return prev;
      return [...prev, charId];
    });
  };

  const handleFormOrUpdateParty = (modeToUse: PartyMode = draftMode) => {
    const validExtras = draftMemberIds.filter(
      (id) => id !== activeChar.id && Boolean(saveState.characters[id])
    );
    const roles: Record<string, PartyRole> = {};
    for (const m of party?.members ?? []) {
      roles[m.characterId] = m.role;
    }
    sendIntent({
      type: 'FORM_PARTY',
      mode: modeToUse,
      memberIds: validExtras,
      roles,
    });
  };

  const partyMemberById = useMemo(() => {
    const map = new Map<string, NonNullable<typeof party>['members'][number]>();
    for (const m of party?.members ?? []) {
      map.set(m.characterId, m);
    }
    return map;
  }, [party]);

  return (
    <div className="space-y-6" data-testid="party-view">
      {/* Dedicated Top-Level Party Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Users className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold leading-tight">
              Party &amp; Leader-Follow Assist
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Build up to {MAX_PARTY_SIZE}-member parties across Combat, Dungeons, Raids, Infinite, Gathering, and Workshop Crafting.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {party ? (
            <>
              <span
                data-testid="party-active-summary"
                className="px-3 py-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-xs font-mono-num font-bold"
              >
                Active · {party.members.length}/{MAX_PARTY_SIZE} ({party.mode})
              </span>
              <button
                type="button"
                data-testid="party-disband-btn"
                onClick={() => sendIntent({ type: 'DISBAND_PARTY' })}
                className="min-h-[38px] px-3.5 rounded-xl border border-rose-500/45 bg-rose-500/15 text-rose-200 text-xs font-bold hover:bg-rose-500/25"
              >
                Disband Party
              </button>
            </>
          ) : (
            <button
              type="button"
              data-testid="party-form-btn"
              onClick={() => handleFormOrUpdateParty(draftMode)}
              className="min-h-[38px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Play className="h-3.5 w-3.5" />
              Form Party ({1 + draftMemberIds.filter((id) => Boolean(saveState.characters[id])).length}/{MAX_PARTY_SIZE})
            </button>
          )}
        </div>
      </div>

      {/* Mode Selector (All 6 Modes + Leader-Follow Auto / Manual Override) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Leader-Follow Mode
            </div>
            {party && party.leaderFollowAuto === false ? (
              <>
                <span
                  data-testid="party-manual-lock-badge"
                  className="px-2 py-0.5 rounded-full border border-amber-500/45 bg-amber-500/12 text-amber-300 text-[10px] font-bold"
                >
                  Manual Lock
                </span>
                <button
                  type="button"
                  data-testid="party-resume-auto-btn"
                  onClick={() =>
                    sendIntent({
                      type: 'UPDATE_PARTY_SETTINGS',
                      patch: { leaderFollowAuto: true },
                    })
                  }
                  className="min-h-[28px] px-2.5 rounded-full border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 text-[10px] font-bold hover:bg-emerald-500/25"
                >
                  Resume Auto
                </button>
              </>
            ) : (
              <span
                data-testid="party-auto-follow-badge"
                className="px-2 py-0.5 rounded-full border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[10px] font-bold"
              >
                Auto-Follow On
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
            Leader: <strong className="text-[var(--accent-gold)]">{leaderChar.name}</strong>
          </div>
        </div>

        {party?.pendingAutoPartyMode && (
          <div
            data-testid="party-pending-auto-notice"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200"
          >
            Auto-switch to <strong>{party.pendingAutoPartyMode}</strong> queued until the current boss/floor completes.
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PARTY_MODES.map((m) => {
            const active = effectiveMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`party-mode-${m.id}`}
                onClick={() => {
                  setDraftMode(m.id);
                  if (party) {
                    sendIntent({ type: 'SET_PARTY_MODE', mode: m.id, manualOverride: true });
                  }
                }}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-gold)]/50'
                }`}
              >
                <div className="text-xs font-bold">{m.label}</div>
                <div className="text-[10px] text-[var(--text-secondary)] leading-snug mt-0.5">
                  {m.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Mode Assist Preview */}
        {effectiveMode === 'gathering' && (
          <div
            data-testid="party-gathering-aura-card"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
              <Trees className="h-4 w-4 text-emerald-400 shrink-0" />
              Lifeskill Party Mirroring &amp; Gathering Aura ({gatheringAura.assistingMembers} followers sync all 6 Lifeskill categories with level-adaptive fallback)
            </span>
            <span className="font-mono-num text-emerald-300">
              +{gatheringAura.speedPct}% Speed · +{gatheringAura.yieldPct}% Yield · +{gatheringAura.qsBonus.toFixed(2)} QS · +{gatheringAura.rareNodePct}% Rare Node
            </span>
          </div>
        )}

        {effectiveMode === 'crafting' && (
          <div
            data-testid="party-crafting-aura-card"
            className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
              <Hammer className="h-4 w-4 text-cyan-300 shrink-0" />
              Workshop Party Mirroring &amp; Assist ({craftingAura.assistingMembers} followers sync recipes with sequential bank draw — zero double spend)
            </span>
            <span className="font-mono-num text-cyan-300">
              +{craftingAura.speedPct}% Speed · +{craftingAura.qsBonus.toFixed(2)} QS · -{craftingAura.failReductionPct}% Fail · +{craftingAura.extraOutputChancePct}% Extra Output
            </span>
          </div>
        )}

        {effectiveMode === 'raid' && party && (
          <div
            data-testid="party-raid-readiness-card"
            className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
              readiness.recommendedReady
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                {readiness.recommendedReady ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                )}
                Raid Readiness ({readiness.memberCount}/8 Active · {readiness.roleCounts.tank}T / {readiness.roleCounts.healer}H / {readiness.roleCounts.dps}D / {readiness.roleCounts.support}S)
              </span>
            </div>
            {readiness.warnings.map((w, idx) => (
              <div key={idx} className="text-[11px] opacity-90">
                • {w}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Roster, Explicit Member States, Leader Transfer & Role Overrides */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
              <Swords className="h-4 w-4 text-[var(--accent-gold)]" />
              Account Roster ({allChars.length} Characters · Max {MAX_PARTY_SIZE} in Party)
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Assign roles, promote Leader, or toggle Standby. Combat followers snapshot their active lifeskill queue and resume automatically on leave/disband/wipe.
            </p>
          </div>
          {party && (
            <button
              type="button"
              onClick={() => handleFormOrUpdateParty(party.mode)}
              className="min-h-[34px] px-3 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold"
            >
              Sync Selected Roster
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {allChars.map((ch) => {
            const cls = contentRegistry.classes.get(ch.classId);
            const classLv = ch.classLevels[ch.classId]?.level ?? 1;
            const memberEntry = partyMemberById.get(ch.id);
            const isLeader = party ? party.leaderId === ch.id : ch.id === activeChar.id;
            const isInParty = Boolean(memberEntry);
            const isDraftSelected = ch.id === activeChar.id || draftMemberIds.includes(ch.id);
            const displayState: PartyMemberActivityState =
              memberEntry?.state ??
              (isLeader ? 'LEADING' : isDraftSelected ? 'STANDBY' : 'STANDBY');
            const badge = STATE_BADGE_META[displayState];
            const currentRole = memberEntry?.role ?? inferDefaultPartyRole(ch, contentRegistry);

            return (
              <div
                key={ch.id}
                data-testid={`party-roster-card-${ch.id}`}
                className={`rounded-xl border p-3 space-y-2.5 ${
                  isLeader
                    ? 'border-[var(--accent-gold)]/60 bg-[var(--accent-gold)]/8'
                    : isInParty
                      ? 'border-emerald-500/40 bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isLeader && <Crown className="h-3.5 w-3.5 text-[var(--accent-gold)] shrink-0" />}
                      <span className="text-xs font-bold truncate">{ch.name}</span>
                      <span className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                        {cls ? contentRegistry.strings.t(cls.nameKey) : ch.classId} Lv {classLv}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--text-secondary)] mt-0.5">
                      HP {ch.hp}/{ch.maxHp} · Task:{' '}
                      {ch.partyPaused
                        ? `Paused (${ch.pausedPartySnapshot?.activeTask.label ?? ch.pausedPartySnapshot?.activeTask.kind ?? 'saved'})`
                        : ch.activeTask.label ?? ch.activeTask.kind}
                    </div>
                    {!ch.partyPaused &&
                      (ch.activeTask.kind === 'skill' || ch.activeTask.kind === 'craft') &&
                      (() => {
                        const isMirrored = Boolean(
                          party && ch.activeTask.mirroredFromPartyId === party.id
                        );
                        const isFallback = Boolean(ch.activeTask.mirroredFallback);
                        const pausedReason = ch.activeTask.pausedReason;
                        const progressPct =
                          ch.activeTask.durationTicks > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (ch.activeTask.progressTicks / ch.activeTask.durationTicks) * 100
                                )
                              )
                            : 0;
                        return (
                          <div
                            data-testid={`party-member-task-progress-${ch.id}`}
                            className="mt-1.5 space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-num">
                              {isMirrored && (
                                <span
                                  data-testid={`party-member-mirror-badge-${ch.id}`}
                                  className={`px-1.5 py-0.5 rounded border font-bold ${
                                    isFallback
                                      ? 'border-amber-500/45 bg-amber-500/12 text-amber-200'
                                      : 'border-cyan-500/45 bg-cyan-500/12 text-cyan-200'
                                  }`}
                                >
                                  {isFallback ? 'Fallback' : 'Mirrored'}
                                </span>
                              )}
                              {pausedReason && pausedReason !== 'PAUSED_IN_PARTY' && (
                                <span
                                  data-testid={`party-member-paused-badge-${ch.id}`}
                                  className="px-1.5 py-0.5 rounded border border-rose-500/45 bg-rose-500/12 text-rose-200 font-bold"
                                >
                                  {pausedReason === 'missing_inputs'
                                    ? 'Paused: Missing Inputs'
                                    : pausedReason === 'missing_tool'
                                      ? 'Paused: Missing Tool'
                                      : 'Paused: Bag Full'}
                                </span>
                              )}
                              <span className="text-[var(--text-secondary)]">
                                {progressPct}% · Cycles: {ch.activeTask.cyclesCompleted}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/30 overflow-hidden">
                              <div
                                className={`h-full transition-all duration-150 ${
                                  pausedReason ? 'bg-amber-400/70' : 'bg-emerald-400'
                                }`}
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                  </div>

                  <span
                    data-testid={`party-member-state-${ch.id}`}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-num font-bold shrink-0 ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]/60">
                  {party && isInParty ? (
                    <>
                      <select
                        aria-label={`Role for ${ch.name}`}
                        value={currentRole}
                        onChange={(e) =>
                          sendIntent({
                            type: 'SET_PARTY_MEMBER_ROLE',
                            characterId: ch.id,
                            role: e.target.value as PartyRole,
                          })
                        }
                        className="min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px]"
                      >
                        {PARTY_ROLES.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5">
                        {!isLeader && (
                          <>
                            <button
                              type="button"
                              data-testid={`party-promote-leader-${ch.id}`}
                              onClick={() => sendIntent({ type: 'SET_PARTY_LEADER', leaderId: ch.id })}
                              className="min-h-[28px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[10px] font-bold"
                            >
                              Make Leader
                            </button>
                            <button
                              type="button"
                              data-testid={`party-standby-toggle-${ch.id}`}
                              onClick={() =>
                                sendIntent({
                                  type: 'SET_PARTY_MEMBER_STANDBY',
                                  characterId: ch.id,
                                  standby: !memberEntry?.standby,
                                })
                              }
                              className="min-h-[28px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] font-semibold inline-flex items-center gap-1"
                            >
                              <PauseCircle className="h-3 w-3" />
                              {memberEntry?.standby ? 'Resume' : 'Standby'}
                            </button>
                            <button
                              type="button"
                              onClick={() => sendIntent({ type: 'LEAVE_PARTY', characterId: ch.id })}
                              className="min-h-[28px] px-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 text-[10px] font-semibold"
                            >
                              Remove
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const cur = Boolean(party.heroAiThresholds?.[ch.id]?.holdBurstForEliteOrBoss);
                            sendIntent({
                              type: 'SET_HERO_AI_THRESHOLD',
                              characterId: ch.id,
                              patch: { holdBurstForEliteOrBoss: !cur },
                            });
                          }}
                          className={`min-h-[28px] px-2 rounded-lg border text-[10px] font-semibold ${
                            party.heroAiThresholds?.[ch.id]?.holdBurstForEliteOrBoss
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          Hold Burst
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const cur = Boolean(party.heroAiThresholds?.[ch.id]?.prioritizeDispels);
                            sendIntent({
                              type: 'SET_HERO_AI_THRESHOLD',
                              characterId: ch.id,
                              patch: { prioritizeDispels: !cur },
                            });
                          }}
                          className={`min-h-[28px] px-2 rounded-lg border text-[10px] font-semibold ${
                            party.heroAiThresholds?.[ch.id]?.prioritizeDispels
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          Dispel First
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between w-full gap-2">
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        Default role: <strong className="capitalize">{currentRole}</strong>
                      </span>
                      {ch.id !== activeChar.id && (
                        <button
                          type="button"
                          onClick={() => toggleDraftMember(ch.id)}
                          className={`min-h-[30px] px-3 rounded-lg border text-[11px] font-bold ${
                            isDraftSelected
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {isDraftSelected ? 'Included in Draft' : 'Add to Draft'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Party Presets & Loot / Readiness Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Party Presets */}
        <section
          data-testid="party-presets-section"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-[var(--accent-gold)]" />
            <div>
              <h2 className="font-display text-sm font-bold">Party Presets ({presets.length}/12)</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Save and swap saved party rosters, roles, modes, and loot policies in one click.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Formation name (e.g. Speed Farm, Dungeon Push, Gathering Crew)"
              className="flex-1 min-w-[180px] min-h-[36px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs"
            />
            <select
              aria-label="Party formation template"
              value={presetTemplateTag}
              onChange={(e) => setPresetTemplateTag(e.target.value as PartyTemplateTag)}
              className="min-h-[36px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
            >
              <option value="speed_farm">Speed Farm</option>
              <option value="dungeon_push">Dungeon Push</option>
              <option value="gathering_crew">Gathering Crew</option>
              <option value="custom">Custom</option>
            </select>
            <button
              type="button"
              data-testid="save-party-preset-btn"
              disabled={!party}
              onClick={() => {
                sendIntent({
                  type: 'SAVE_PARTY_PRESET_EXTENDED',
                  name:
                    presetName.trim() ||
                    (presetTemplateTag === 'speed_farm'
                      ? 'Speed Farm'
                      : presetTemplateTag === 'dungeon_push'
                        ? 'Dungeon Push'
                        : presetTemplateTag === 'gathering_crew'
                          ? 'Gathering Crew'
                          : `${effectiveMode.toUpperCase()} Squad`),
                  templateTag: presetTemplateTag,
                });
                setPresetName('');
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45"
            >
              Save Formation
            </button>
          </div>

          {presets.length === 0 ? (
            <div className="text-xs text-[var(--text-secondary)] italic">
              No formations saved yet. Form a party above to bundle roles, gear/tool loadouts, bars &amp; talents.
            </div>
          ) : (
            <div className="space-y-1.5">
              {presets.map((p) => {
                const snapCount = p.memberSnapshots ? Object.keys(p.memberSnapshots).length : 0;
                const tagLabel =
                  p.templateTag === 'speed_farm'
                    ? 'Speed Farm'
                    : p.templateTag === 'dungeon_push'
                      ? 'Dungeon Push'
                      : p.templateTag === 'gathering_crew'
                        ? 'Gathering Crew'
                        : null;
                return (
                <div
                  key={p.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate flex items-center gap-1.5">
                      <span className="truncate">{p.name}</span>
                      {tagLabel && (
                        <span className="text-[10px] font-mono-num uppercase tracking-wider text-[var(--accent-gold)] shrink-0">
                          [{tagLabel}]
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--text-secondary)] capitalize">
                      {p.mode} · {p.memberIds.length} members · {p.lootPolicy.replace('_', ' ')}
                      {snapCount > 0 ? ` · ${snapCount} loadout/bar/talent snapshots` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => sendIntent({ type: 'APPLY_PARTY_PRESET', presetId: p.id })}
                      className="min-h-[28px] px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[11px] font-bold"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete preset ${p.name}`}
                      onClick={() => sendIntent({ type: 'DELETE_PARTY_PRESET', presetId: p.id })}
                      className="min-h-[28px] px-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Loot & Readiness Settings */}
        <section
          data-testid="party-settings-section"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--accent-gold)]" />
            <div>
              <h2 className="font-display text-sm font-bold">Loot &amp; Readiness Settings</h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Configure party drop routing, leader auto-follow deployment, and readiness checks.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
              Loot Routing Policy
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {LOOT_POLICIES.map((lp) => {
                const selected = (party?.lootPolicy ?? 'leader_bag') === lp.id;
                return (
                  <button
                    key={lp.id}
                    type="button"
                    disabled={!party}
                    onClick={() =>
                      sendIntent({
                        type: 'UPDATE_PARTY_SETTINGS',
                        patch: { lootPolicy: lp.id },
                      })
                    }
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors disabled:opacity-50 ${
                      selected
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12 text-[var(--accent-gold)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="font-bold">{lp.label}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">{lp.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]/60 text-xs">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="font-semibold inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  Auto-Follow Leader into Combat &amp; Dungeons
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Automatically deploy active followers when Leader starts a hunt, dungeon, infinite floor, or raid
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!party}
                checked={party?.autoFollowLeader !== false}
                onChange={(e) =>
                  sendIntent({
                    type: 'UPDATE_PARTY_SETTINGS',
                    patch: { autoFollowLeader: e.target.checked },
                  })
                }
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <div className="font-semibold">Enforce Raid Readiness Checks</div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  Highlight missing Tank/Healer coverage before entering 4–8 member Raids
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!party}
                checked={party?.requireReadyCheck !== false}
                onChange={(e) =>
                  sendIntent({
                    type: 'UPDATE_PARTY_SETTINGS',
                    patch: { requireReadyCheck: e.target.checked },
                  })
                }
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
