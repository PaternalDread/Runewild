import { useMemo, useState } from 'react';
import {
  Calendar,
  Crown,
  Flame,
  Layers,
  RotateCcw,
  Sparkles,
  Store,
  Swords,
  Users,
} from 'lucide-react';
import {
  ENDGAME_VENDOR_OFFERS,
  LEGACY_UPGRADES,
  WORLD_TIERS,
} from '../content/endgame';
import { contentRegistry } from '../registry/contentRegistry';
import {
  DEFAULT_DUEL_RULES,
  getInfiniteDungeonFloorConfig,
} from '../sim/combat';
import {
  PRESTIGE_MIN_ALL_SKILLS_LEVEL,
  evaluateWorldTierUnlock,
  getAccountLevelBonuses,
  getAurelianCalendarDate,
  getLegacyUpgradeCost,
  getPrestigeEligibility,
  getWorldTierAccountSnapshot,
  getWorldTierDef,
  xpForAccountLevel,
} from '../sim/endgame';
import type {
  CharacterState,
  DuelRuleSet,
  GameIntent,
  SaveState,
} from '../types/schema';

interface EndgameViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToCombat: () => void;
}

type EndgameSubTab = 'prestige' | 'world_tier' | 'infinite' | 'duel' | 'vendor_events';

export function EndgameView({
  saveState,
  activeChar,
  sendIntent,
  onJumpToCombat,
}: EndgameViewProps) {
  const [subTab, setSubTab] = useState<EndgameSubTab>('prestige');
  const [confirmPrestige, setConfirmPrestige] = useState(false);

  const allChars = useMemo(() => Object.values(saveState.characters), [saveState.characters]);
  const otherChars = useMemo(
    () => allChars.filter((c) => c.id !== activeChar.id && !c.partyPaused),
    [allChars, activeChar.id]
  );

  // Infinite Dungeon state
  const maxStartFloor = (saveState.account.deepestInfiniteDungeonFloor ?? 0) + 1;
  const [startFloor, setStartFloor] = useState<number>(Math.max(1, maxStartFloor));
  const [selectedPartyIds, setSelectedPartyIds] = useState<string[]>([]);

  // Duel Arena state
  const [challengerId, setChallengerId] = useState<string>(activeChar.id);
  const [opponentId, setOpponentId] = useState<string>(
    otherChars[0]?.id ?? activeChar.id
  );
  const [duelRules, setDuelRules] = useState<DuelRuleSet>({ ...DEFAULT_DUEL_RULES });

  const account = saveState.account;
  const accBonuses = getAccountLevelBonuses(account.accountLevel);
  const accNextXp = xpForAccountLevel(account.accountLevel);
  const accXpPct = Math.min(100, Math.round(((account.accountXp ?? 0) / Math.max(1, accNextXp)) * 100));
  const eligibility = getPrestigeEligibility(activeChar, account, contentRegistry);
  const wtSnapshot = useMemo(
    () => getWorldTierAccountSnapshot(saveState, contentRegistry),
    [saveState]
  );
  const activeWt = getWorldTierDef(account.activeWorldTier);
  const aurelianDate = getAurelianCalendarDate(saveState.world.inWorldDay);
  const activeEventIds = account.eventState?.activeEventIds ?? [];
  const floorPreview = getInfiniteDungeonFloorConfig(
    Math.max(1, Math.min(maxStartFloor, startFloor)),
    contentRegistry
  );

  const togglePartyMember = (id: string) => {
    setSelectedPartyIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return prev;
      return [...prev, id];
    });
  };

  return (
    <div className="space-y-5">
      {/* Account Progression & Endgame Currency Strip */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Endgame &amp; Meta Progression
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Account Lv {account.accountLevel} (+{accBonuses.xpPct.toFixed(1)}% XP, +
                {accBonuses.yieldPct.toFixed(1)}% Yield, +{accBonuses.currencyPct}% Currency) ·{' '}
                {activeWt.name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
            <span className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 font-bold">
              Legacy Pts: {account.legacyPoints}
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 font-bold">
              Resonance: {account.currencies.resonance ?? 0}
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-300 font-bold">
              Relic Shards: {account.currencies.relic_shards ?? 0}
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
              Best Floor: {account.deepestInfiniteDungeonFloor ?? 0}
            </span>
          </div>
        </div>

        {/* Account Level XP Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
            <span>Shared Account Level {account.accountLevel}</span>
            <span>
              {account.accountXp ?? 0} / {accNextXp} Account XP ({accXpPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden border border-[var(--border-hairline)]">
            <div
              className="h-full bg-[var(--accent-gold)] transition-all"
              style={{ width: `${accXpPct}%` }}
            />
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              { id: 'prestige', label: 'Prestige & Legacy', icon: RotateCcw },
              { id: 'world_tier', label: 'World Tiers', icon: Layers },
              { id: 'infinite', label: 'Infinite Dungeon', icon: Flame },
              { id: 'duel', label: 'Duel Arena', icon: Swords },
              { id: 'vendor_events', label: 'Vendor & Events', icon: Store },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 1. PRESTIGE / REBIRTH & LEGACY SHOP */}
      {subTab === 'prestige' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold flex items-center gap-2">
                  <RotateCcw className="h-4 w-4 text-[var(--accent-gold)]" />
                  Account-Wide Prestige / Rebirth (Account Rebirths:{' '}
                  {Math.max(activeChar.prestigeCount, account.stats?.totalPrestiges ?? 0)})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Requires ALL {eligibility.totalSkillsRequired} skills at Lv{' '}
                  {PRESTIGE_MIN_ALL_SKILLS_LEVEL}+. Resets ALL characters, Shared Bank, Overflow
                  Stash &amp; Gold for massive Legacy Point rewards scaling steeply from Lv 100 to
                  Lv 500.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 font-mono-num">
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-right">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Current Legacy Points
                  </div>
                  <div className="text-sm font-bold text-amber-300">
                    {account.legacyPoints} LP
                  </div>
                </div>
                {eligibility.eligible ? (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-right">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                      Rebirth Reward Ready · {eligibility.bandLabel}
                    </div>
                    <div className="text-sm font-bold text-emerald-200">
                      +{eligibility.projectedLegacyPoints} Legacy Points
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-right">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      Reward Preview (Locked · {eligibility.bandLabel})
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-secondary)]">
                      Preview: +{eligibility.nextRewardPreviewLp} LP — Requires ALL{' '}
                      {eligibility.totalSkillsRequired} skills Lv {PRESTIGE_MIN_ALL_SKILLS_LEVEL}+
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Skill Readiness Progress Bar */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold">
                  Awakening Gate: All Skills Lv {PRESTIGE_MIN_ALL_SKILLS_LEVEL}+
                </span>
                <span className="font-mono-num text-[var(--accent-gold)]">
                  {eligibility.skillsAtMinCount} / {eligibility.totalSkillsRequired} Ready · Avg Lv{' '}
                  {eligibility.averageSkillLevel} · Lowest Lv {eligibility.lowestSkillLevel}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/30 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-gold)] transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (eligibility.skillsAtMinCount /
                          Math.max(1, eligibility.totalSkillsRequired)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">
                Steep LP Bands: Lv 100 (~25+ LP) · Lv 200 (~120+ LP) · Lv 300 (~350+ LP) · Lv 400
                (~800+ LP) · Lv 500 (~1,800+ LP)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-red-500/35 bg-red-500/8 p-3 space-y-1">
                <div className="font-semibold text-red-300">
                  Resets (Account-Wide: All Characters + Bank)
                </div>
                <div className="text-[var(--text-secondary)]">
                  ALL {allChars.length} character(s)&apos; skill &amp; class levels, carried
                  inventories, equipped gear, tools, quests, faction rep, Shared Account Bank,
                  Overflow Stash, and Gold.
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <div className="font-semibold text-emerald-300">Persists Permanently</div>
                <div className="text-[var(--text-secondary)]">
                  Legacy Points &amp; Legacy Upgrades, Account Level, Workshop Stations, Unlocked
                  Classes, Masteries, Lore Codex, Achievements, World Tiers, Resonance/Relic Shards,
                  and Statistics.
                </div>
              </div>
            </div>

            {!eligibility.eligible && eligibility.reason && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                Status: {eligibility.reason}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {!confirmPrestige ? (
                <button
                  type="button"
                  disabled={!eligibility.eligible}
                  onClick={() => setConfirmPrestige(true)}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {eligibility.eligible
                    ? `Account-Wide Prestige (+${eligibility.projectedLegacyPoints} LP)`
                    : `Prestige Locked (Requires All ${eligibility.totalSkillsRequired} Skills Lv ${PRESTIGE_MIN_ALL_SKILLS_LEVEL}+)`}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      sendIntent({ type: 'PERFORM_PRESTIGE', characterId: activeChar.id });
                      setConfirmPrestige(false);
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                  >
                    Confirm Full Account Rebirth — Wipes All Characters &amp; Bank (+
                    {eligibility.projectedLegacyPoints} LP)
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPrestige(false)}
                    className="min-h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
              Permanent Legacy Upgrade Shop ({account.legacyPoints} LP Available)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {LEGACY_UPGRADES.map((upg) => {
                const rank = account.legacyUpgrades?.[upg.id] ?? 0;
                const maxed = rank >= upg.maxRank;
                const cost = getLegacyUpgradeCost(upg, rank);
                const canAfford = !maxed && account.legacyPoints >= cost;
                return (
                  <div
                    key={upg.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold">{upg.name}</span>
                        <span className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                          Rank {rank} / {upg.maxRank}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{upg.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => sendIntent({ type: 'BUY_LEGACY_UPGRADE', upgradeId: upg.id })}
                      className="min-h-[38px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {maxed ? 'Maxed' : `Upgrade (${cost} LP)`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 2. WORLD TIERS 1-10 */}
      {subTab === 'world_tier' && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-bold">
              Account-Wide World Tiers 1–10 (Unlocked up to WT {account.highestWorldTierUnlocked})
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              WT 1–5 scale core progression. WT 6–10 unleash brutal endgame resistance, HP, damage,
              and death severity gated behind multi-criteria prestige, infinite floor, skill, and
              frontier mastery.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {WORLD_TIERS.map((wt) => {
              const unlocked = wt.tier <= account.highestWorldTierUnlocked;
              const isSelected = wt.tier === account.activeWorldTier;
              const evalGate = evaluateWorldTierUnlock(wt, wtSnapshot);
              return (
                <div
                  key={wt.tier}
                  className={`rounded-xl border p-3.5 space-y-2.5 flex flex-col justify-between ${
                    isSelected
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                      : wt.tier >= 6
                        ? 'border-red-500/35 bg-[var(--bg-elevated)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{wt.name}</span>
                      <span
                        className={`text-[10px] font-mono-num px-2 py-0.5 rounded border ${
                          isSelected
                            ? 'border-[var(--accent-gold)]/60 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                            : unlocked
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {isSelected ? 'ACTIVE' : unlocked ? 'UNLOCKED' : 'LOCKED'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] font-mono-num text-[var(--text-secondary)]">
                      <span>Enemy HP: {wt.enemyHpMult}x</span>
                      <span>Enemy Dmg: {wt.enemyDmgMult}x</span>
                      <span>Enemy Resist: +{wt.enemyResistBonus}%</span>
                      <span>XP Mult: {wt.xpMult}x</span>
                      <span>Currency: {wt.currencyMult}x</span>
                      <span>
                        Loot: +{wt.lootTierBoost} · Death +{wt.deathSeverityStep}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {wt.requireAllGates ? 'All Gates Required' : 'Unlock Any'}:{' '}
                      {wt.unlockRequirementLabel}
                    </div>
                    {!unlocked && evalGate.checks.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {evalGate.checks.map((chk) => (
                          <span
                            key={chk.label}
                            className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded border ${
                              chk.met
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {chk.met ? '✓' : '·'} {chk.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!unlocked || isSelected}
                    onClick={() => sendIntent({ type: 'SET_WORLD_TIER', worldTier: wt.tier })}
                    className="w-full min-h-[38px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSelected ? 'Currently Active' : unlocked ? `Select WT ${wt.tier}` : 'Locked'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. INFINITE DUNGEON */}
      {subTab === 'infinite' && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-400" />
                Infinite Dungeon — Endless Challenge Mode
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Distinct from Anchor dungeons. Enemies scale endlessly with bosses every 5 floors, awarding Resonance &amp; Relic Shards under Perilous death rules.
              </p>
            </div>
            <div className="text-right font-mono-num text-xs">
              <div className="text-[var(--text-secondary)]">Local Personal Best</div>
              <div className="text-base font-bold text-[var(--accent-gold)]">
                Floor {account.deepestInfiniteDungeonFloor ?? 0}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2">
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
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-mono-num"
                />
              </label>
              <div className="text-[11px] font-mono-num text-[var(--text-secondary)] space-y-0.5">
                <div>
                  Floor {floorPreview.floor} {floorPreview.isBossFloor ? '(Boss Encounter)' : `(${floorPreview.killsRequired} foes)`}
                </div>
                <div>
                  Scaling: {floorPreview.enemyHpMult}x HP · {floorPreview.enemyDmgMult}x Dmg · {floorPreview.rewardMult}x Rewards
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Recruit Party Members (Optional, max 2)
              </div>
              {otherChars.length === 0 ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Create additional characters on your account to recruit up to 2 allies into Party Combat.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {otherChars.map((ch) => {
                    const checked = selectedPartyIds.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className="flex items-center justify-between gap-2 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 cursor-pointer"
                      >
                        <span className="truncate">
                          {ch.name} ({ch.classId} Lv {ch.classLevels[ch.classId]?.level ?? 1})
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePartyMember(ch.id)}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              sendIntent({
                type: 'START_INFINITE_DUNGEON',
                startFloor,
                partyMemberIds: selectedPartyIds.length > 0 ? selectedPartyIds : undefined,
              });
              onJumpToCombat();
            }}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-2"
          >
            <Flame className="h-4 w-4" />
            Enter Infinite Floor {startFloor}
            {selectedPartyIds.length > 0 ? ` (Party of ${selectedPartyIds.length + 1})` : ' (Solo)'}
          </button>
        </section>
      )}

      {/* 4. CHARACTER DUEL ARENA */}
      {subTab === 'duel' && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <Swords className="h-4 w-4 text-[var(--accent-gold)]" />
                Character Duel Arena (PvP-Lite)
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Pit any two saved characters on your account against each other using the exact combat engine. Zero rewards, zero death penalties, zero mutations.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-[11px] font-semibold">
              Zero Rewards · Zero Penalties
            </span>
          </div>

          {allChars.length < 2 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
              Create at least 2 saved characters on your account (via the Character tab) to run local Character Duels.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold space-y-1 block">
                  Challenger
                  <select
                    value={challengerId}
                    onChange={(e) => setChallengerId(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    {allChars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.raceId} {c.classId})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold space-y-1 block">
                  Opponent
                  <select
                    value={opponentId}
                    onChange={(e) => setOpponentId(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    {allChars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.raceId} {c.classId})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                {(
                  [
                    { key: 'allowGear', label: 'Allow Equipped Gear' },
                    { key: 'allowAbilities', label: 'Allow Slotted Abilities' },
                    { key: 'allowConsumables', label: 'Allow Simulated Consumables' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={duelRules[opt.key]}
                      onChange={(e) =>
                        setDuelRules((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              <button
                type="button"
                disabled={challengerId === opponentId}
                onClick={() =>
                  sendIntent({
                    type: 'RUN_CHARACTER_DUEL',
                    challengerId,
                    opponentId,
                    rules: duelRules,
                  })
                }
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {challengerId === opponentId
                  ? 'Select Two Distinct Characters'
                  : 'Run Deterministic Duel'}
              </button>
            </>
          )}

          {account.lastDuelResult && (
            <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span>
                  Last Duel Winner:{' '}
                  {account.lastDuelResult.winnerId
                    ? saveState.characters[account.lastDuelResult.winnerId]?.name ??
                      account.lastDuelResult.winnerId
                    : 'Draw'}
                </span>
                <span className="font-mono-num text-[var(--text-secondary)]">
                  {(account.lastDuelResult.ticksElapsed / 10).toFixed(1)}s
                </span>
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto text-[11px] font-mono-num text-[var(--text-secondary)]">
                {account.lastDuelResult.summaryLog.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 5. ENDGAME VENDOR & SEASONAL / HOLIDAY EVENTS */}
      {subTab === 'vendor_events' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <Store className="h-4 w-4 text-[var(--accent-gold)]" />
              Endgame Relic &amp; Resonance Vendor (100% Gameplay Earned)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {ENDGAME_VENDOR_OFFERS.map((offer) => {
                const balance =
                  offer.currencyId === 'resonance'
                    ? account.currencies.resonance ?? 0
                    : account.currencies.relic_shards ?? 0;
                const meetsWt = account.highestWorldTierUnlocked >= offer.minWorldTier;
                const canBuy = meetsWt && balance >= offer.cost;
                return (
                  <div
                    key={offer.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold">{offer.name}</span>
                        <span className="text-[11px] font-mono-num text-cyan-300">
                          {offer.cost} {offer.currencyId === 'resonance' ? 'Resonance' : 'Relic Shards'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{offer.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canBuy}
                      onClick={() =>
                        sendIntent({ type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: offer.id })
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {!meetsWt ? `Requires WT ${offer.minWorldTier}` : 'Purchase'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[var(--accent-gold)]" />
                  Seasonal &amp; Aurelian World Events
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Aurelian Date: Year {aurelianDate.year}, {aurelianDate.monthName} Day{' '}
                  {aurelianDate.dayOfMonth} (In-World Day {saveState.world.inWorldDay})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  sendIntent({
                    type: 'SYNC_CALENDAR_EVENTS',
                    deviceMonth: now.getMonth() + 1,
                    deviceDay: now.getDate(),
                  });
                }}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
              >
                Sync Device Calendar
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {contentRegistry.worldEvents.all().map((evt) => {
                const isActive = activeEventIds.includes(evt.id);
                const trigLabel =
                  evt.trigger.kind === 'device_holiday'
                    ? `Device Holiday (${evt.trigger.month}/${evt.trigger.dayRange[0]}–${evt.trigger.dayRange[1]})`
                    : evt.trigger.kind === 'in_world_calendar'
                      ? `Aurelian Month ${evt.trigger.month} (Days ${evt.trigger.dayRange[0]}–${evt.trigger.dayRange[1]})`
                      : `Quest Milestone (${evt.trigger.flag})`;
                return (
                  <div
                    key={evt.id}
                    className={`rounded-xl border p-3 text-xs space-y-1 ${
                      isActive
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>{contentRegistry.strings.t(evt.nameKey)}</span>
                      <span
                        className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded ${
                          isActive
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{trigLabel}</div>
                    <div className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                      {evt.globalModifiers.map((m) => `+${m.value} ${m.stat}`).join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
