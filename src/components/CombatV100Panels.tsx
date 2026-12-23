import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  DoorOpen,
  Flame,
  Search,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { getInfiniteDungeonFloorConfig } from '../sim/combat';
import { evaluateRaidReadinessGate } from '../sim/party';
import { getAccountHighestUnlockedWT } from '../sim/worldTierRules';
import { MAX_PARTY_SIZE, computeGatheringPartyAura, inferDefaultPartyRole } from '../sim/party';
import { DUNGEON_DIFFICULTIES } from '../sim/v100Formulas';
import type {
  CharacterState,
  DungeonDifficultyId,
  GameIntent,
  PartyMode,
  PartyRole,
  SaveState,
} from '../types/schema';

export function PartyBuilderPanel({
  saveState,
  activeChar,
  sendIntent,
  selectedPartyIds,
  onTogglePartyMember,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  selectedPartyIds: string[];
  onTogglePartyMember: (id: string) => void;
}) {
  const [desiredMode, setDesiredMode] = useState<PartyMode>(
    saveState.account.partyState?.mode ?? 'combat'
  );
  const allChars = useMemo(() => Object.values(saveState.characters), [saveState.characters]);
  const otherChars = useMemo(
    () => allChars.filter((c) => c.id !== activeChar.id),
    [allChars, activeChar.id]
  );
  const activeParty = saveState.account.partyState;
  const partySize = activeParty ? activeParty.members.length : 1 + selectedPartyIds.length;
  const gatherAura = computeGatheringPartyAura(saveState, activeChar.id);

  return (
    <section
      data-testid="party-builder-panel"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[var(--accent-gold)]" />
          <h3 className="font-display text-sm font-bold">
            Persistent Party ({partySize}/{MAX_PARTY_SIZE} Members)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['combat', 'dungeon', 'raid', 'gathering'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setDesiredMode(m)}
              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold capitalize ${
                desiredMode === m
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {m === 'gathering' ? 'Co-op Gathering' : m}
            </button>
          ))}
        </div>
      </div>

      {desiredMode === 'gathering' && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200 font-mono-num">
          Gathering Aura ({Math.max(partySize, gatherAura.activeMembers)} members): +
          {Math.round(gatherAura.speedPct * 100)}% Speed · +
          {Math.round(gatherAura.yieldPct * 100)}% Yield · +{gatherAura.qsBonus.toFixed(2)} QS · +
          {Math.round(gatherAura.rareNodePct * 100)}% Rare Node (Alts stay active, never paused)
        </div>
      )}

      {activeParty ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)]">
              Active Party Mode: <strong className="capitalize text-[var(--accent-gold)]">{activeParty.mode}</strong>
            </span>
            <button
              type="button"
              onClick={() => sendIntent({ type: 'DISBAND_PARTY' })}
              className="min-h-[30px] px-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-[11px] font-bold flex items-center gap-1"
            >
              <X className="h-3 w-3" />
              Disband Party
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {activeParty.members.map((m) => {
              const ch = saveState.characters[m.characterId];
              if (!ch) return null;
              return (
                <div
                  key={m.characterId}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold truncate">
                      {ch.name}
                      {m.characterId === activeParty.leaderId ? ' ★' : ''}
                    </span>
                    {m.characterId !== activeParty.leaderId && (
                      <button
                        type="button"
                        aria-label={`Remove ${ch.name} from party`}
                        onClick={() =>
                          sendIntent({ type: 'LEAVE_PARTY', characterId: m.characterId })
                        }
                        className="text-rose-300 text-[10px] hover:underline"
                      >
                        Leave
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[var(--text-secondary)] capitalize">
                      {ch.classId}
                    </span>
                    <select
                      aria-label={`Role for ${ch.name}`}
                      value={m.role}
                      onChange={(e) =>
                        sendIntent({
                          type: 'SET_PARTY_MEMBER_ROLE',
                          characterId: m.characterId,
                          role: e.target.value as PartyRole,
                        })
                      }
                      className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                    >
                      <option value="tank">Tank</option>
                      <option value="dps">DPS</option>
                      <option value="healer">Healer</option>
                      <option value="support">Support</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : otherChars.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          Create additional characters on your account to build up to an 8-member persistent party
          for Dungeons, 4–8 Party Raids, Infinite Floors, or Co-op Gathering Auras.
        </p>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {otherChars.map((ch) => {
              const picked = selectedPartyIds.includes(ch.id);
              const defRole = inferDefaultPartyRole(ch);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onTogglePartyMember(ch.id)}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold ${
                    picked
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {picked ? '✓ ' : '+ '}
                  {ch.name} ({ch.classId} · {defRole.toUpperCase()})
                </button>
              );
            })}
          </div>
          {selectedPartyIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                sendIntent({
                  type: 'FORM_PARTY',
                  memberIds: [activeChar.id, ...selectedPartyIds],
                  mode: desiredMode,
                })
              }
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
            >
              Form {desiredMode === 'gathering' ? 'Co-op Gathering' : desiredMode} Party ({1 + selectedPartyIds.length}/{MAX_PARTY_SIZE})
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function DungeonsAndRaidsBrowser({
  saveState,
  sendIntent,
  mode,
  selectedPartyIds,
}: {
  saveState: SaveState;
  sendIntent: (intent: GameIntent) => void;
  mode: 'dungeons' | 'raids';
  selectedPartyIds: string[];
}) {
  const [difficulty, setDifficulty] = useState<DungeonDifficultyId>('novice');
  const [search, setSearch] = useState('');
  const [pacingFilter, setPacingFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');

  const allInstances = useMemo(
    () =>
      contentRegistry.dungeons
        .all()
        .filter((d) => (mode === 'raids' ? Boolean(d.isRaid) : !d.isRaid))
        .sort((a, b) => a.recommendedLevel - b.recommendedLevel),
    [mode]
  );

  const visibleInstances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInstances.filter((d) => {
      if (pacingFilter !== 'all' && (d.pacingTier ?? 'medium') !== pacingFilter) return false;
      if (!q) return true;
      const name = contentRegistry.strings.t(d.nameKey).toLowerCase();
      return name.includes(q) || d.regionId.toLowerCase().includes(q);
    });
  }, [allInstances, pacingFilter, search]);

  const diffDef =
    DUNGEON_DIFFICULTIES.find((d) => d.id === difficulty) ?? DUNGEON_DIFFICULTIES[0];
  const effectivePartyIds =
    saveState.account.partyState
      ? saveState.account.partyState.members
          .map((m) => m.characterId)
          .filter((id) => id !== saveState.activeCharacterId)
      : selectedPartyIds;
  const totalPartySize = 1 + effectivePartyIds.length;

  return (
    <section
      data-testid={mode === 'raids' ? 'raids-browser-panel' : 'dungeons-browser-panel'}
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {mode === 'raids' ? (
            <Crown className="h-5 w-5 text-amber-400" />
          ) : (
            <DoorOpen className="h-5 w-5 text-[var(--accent-gold)]" />
          )}
          <div>
            <h3 className="font-display text-base font-bold">
              {mode === 'raids'
                ? `Dedicated 4–8 Party Raids (${allInstances.length})`
                : `Branching Dungeons (${allInstances.length})`}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {mode === 'raids'
                ? 'Requires 4 to 8 party members · Multi-phase sovereign bosses & lockout vaults'
                : '10 scaled difficulty tiers (Novice → Abyssal) override World Tier scaling inside instances'}
            </p>
          </div>
        </div>
        <div className="relative min-w-[180px]">
          <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label={mode === 'raids' ? 'Search raids' : 'Search dungeons'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={mode === 'raids' ? 'Search raids...' : 'Search 50 dungeons...'}
            className="w-full min-h-[36px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
          />
        </div>
      </div>

      {/* 10 Difficulty Selector (Novice -> Abyssal) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">
            Instance Difficulty ({diffDef.name}: {diffDef.hpMult}x HP · {diffDef.dmgMult}x Dmg · {diffDef.rewardMult}x Rewards)
          </span>
          {mode === 'dungeons' && (
            <div className="flex items-center gap-1">
              {(['all', 'short', 'medium', 'long'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPacingFilter(p)}
                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${
                    pacingFilter === p
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DUNGEON_DIFFICULTIES.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDifficulty(d.id)}
              className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                difficulty === d.id
                  ? d.id === 'abyssal'
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
        {!diffDef.allowMidRunGearSwap && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>Abyssal Mode:</strong> Mid-run gear swapping is strictly locked until completion or retreat.
            </span>
          </div>
        )}
      </div>

      {/* Instances Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[520px] overflow-y-auto pr-1">
        {visibleInstances.map((dung) => {
          const minParty = dung.minPartySize ?? (dung.isRaid ? 4 : 1);
          const lockoutEnd = saveState.account.dungeonLockouts?.[dung.id] ?? 0;
          const lockedOut = lockoutEnd > saveState.totalTicks;
          const readiness = dung.isRaid
            ? evaluateRaidReadinessGate({
                state: saveState,
                dungeon: dung,
                leaderId: saveState.activeCharacterId,
                effectivePartyIds,
                registry: contentRegistry,
              })
            : null;
          const blockedByReadiness = Boolean(readiness && !readiness.allowed);
          const clears = dung.isRaid
            ? saveState.account.raidClears?.[dung.id] ?? 0
            : saveState.account.dungeonClears?.[dung.id] ?? 0;
          const regDef = contentRegistry.regions.get(dung.regionId);
          return (
            <div
              key={dung.id}
              data-testid={`instance-card-${dung.id}`}
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                dung.isRaid
                  ? 'border-amber-500/45 bg-amber-500/8'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold truncate">
                    {contentRegistry.strings.t(dung.nameKey)}
                  </span>
                  <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] shrink-0">
                    Lv {dung.recommendedLevel}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {regDef ? contentRegistry.strings.t(regDef.nameKey) : dung.regionId} ·{' '}
                  {Object.keys(dung.rooms).length} Rooms ·{' '}
                  <span className="capitalize">{dung.pacingTier ?? 'medium'}</span> · Clears: {clears}
                </div>
                {dung.isRaid && (
                  <div className="text-[10px] font-mono-num text-amber-300">
                    Recommended: {minParty}–{dung.maxPartySize ?? 8} (Current: {totalPartySize}
                    {totalPartySize <= 3 ? ' · Solo/Small-Group Free Entry' : ''})
                  </div>
                )}
                {blockedByReadiness && readiness?.reason && (
                  <div
                    data-testid={`raid-readiness-block-${dung.id}`}
                    className="text-[10px] text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg px-2 py-1"
                  >
                    {readiness.reason}
                  </div>
                )}
                {lockedOut && (
                  <div className="text-[10px] font-mono-num text-rose-300">
                    Lockout active ({Math.ceil((lockoutEnd - saveState.totalTicks) / 600)}m left)
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid={`enter-instance-${dung.id}`}
                disabled={lockedOut || blockedByReadiness}
                onClick={() =>
                  sendIntent({
                    type: 'START_DUNGEON_V100',
                    dungeonId: dung.id,
                    difficulty,
                    partyMemberIds: effectivePartyIds.length > 0 ? effectivePartyIds : undefined,
                  })
                }
                className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
              >
                <Shield className="h-3.5 w-3.5" />
                {lockedOut
                  ? 'On Lockout'
                  : blockedByReadiness
                    ? 'Raid Readiness Blocked'
                    : `Enter (${diffDef.name})`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function InfiniteDungeonPanel({
  saveState,
  sendIntent,
  selectedPartyIds,
}: {
  saveState: SaveState;
  sendIntent: (intent: GameIntent) => void;
  selectedPartyIds: string[];
}) {
  const maxStartFloor = (saveState.account.deepestInfiniteDungeonFloor ?? 0) + 1;
  const [startFloor, setStartFloor] = useState<number>(Math.max(1, maxStartFloor));
  const floorPreview = getInfiniteDungeonFloorConfig(
    Math.max(1, Math.min(maxStartFloor, startFloor)),
    contentRegistry,
    {
      activeWT: saveState.account.activeWorldTier ?? 1,
      highestUnlockedWT: getAccountHighestUnlockedWT(saveState.account),
    }
  );
  const effectivePartyIds =
    saveState.account.partyState
      ? saveState.account.partyState.members
          .map((m) => m.characterId)
          .filter((id) => id !== saveState.activeCharacterId)
      : selectedPartyIds;

  return (
    <section
      data-testid="combat-infinite-dungeon-panel"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold flex items-center gap-2">
            <Flame className="h-5 w-5 text-amber-400" />
            Infinite Dungeon — Endless Challenge Mode
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Enemies scale endlessly with bosses every 5 floors, awarding Resonance &amp; Relic Shards.
          </p>
        </div>
        <div className="text-right font-mono-num text-xs">
          <div className="text-[var(--text-secondary)]">Personal Best</div>
          <div className="text-base font-bold text-[var(--accent-gold)]">
            Floor {saveState.account.deepestInfiniteDungeonFloor ?? 0}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-2">
        <label className="text-xs font-semibold block">
          Starting Floor (1 – {maxStartFloor})
          <input
            type="number"
            min={1}
            max={maxStartFloor}
            value={startFloor}
            onChange={(e) =>
              setStartFloor(
                Math.max(1, Math.min(maxStartFloor, Number(e.target.value) || 1))
              )
            }
            className="mt-1.5 w-full sm:w-48 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-mono-num"
          />
        </label>
        <div className="text-[11px] font-mono-num text-[var(--text-secondary)] flex flex-wrap gap-3">
          <span>
            Floor {floorPreview.floor}{' '}
            {floorPreview.isBossFloor ? '(Boss Floor)' : `(${floorPreview.killsRequired} foes)`}
          </span>
          <span>
            {floorPreview.enemyHpMult}x HP · {floorPreview.enemyDmgMult}x Dmg · {floorPreview.rewardMult}x Rewards
          </span>
        </div>
        {(saveState.account.infiniteCheckpointsUnlocked?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
              Checkpoints:
            </span>
            {saveState.account.infiniteCheckpointsUnlocked!.map((cp) => (
              <button
                key={cp}
                type="button"
                onClick={() => setStartFloor(cp)}
                className="min-h-[26px] px-2 rounded-lg border border-amber-500/45 bg-amber-500/12 text-amber-200 text-[10px] font-mono-num font-bold"
              >
                Floor {cp}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() =>
          sendIntent({
            type: 'START_INFINITE_DUNGEON',
            startFloor,
            partyMemberIds: effectivePartyIds.length > 0 ? effectivePartyIds : undefined,
          })
        }
        className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center gap-2"
      >
        <Sparkles className="h-4 w-4" />
        Enter Infinite Floor {startFloor}
        {effectivePartyIds.length > 0 ? ` (Party of ${effectivePartyIds.length + 1})` : ' (Solo)'}
      </button>
    </section>
  );
}
