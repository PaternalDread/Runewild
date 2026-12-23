import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Crown,
  Layers,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Store,
  Swords,
  X,
} from 'lucide-react';
import {
  ENDGAME_VENDOR_OFFERS,
  LEGACY_UPGRADES,
  WORLD_TIERS,
} from '../content/endgame';
import { contentRegistry } from '../registry/contentRegistry';
import { DEFAULT_DUEL_RULES } from '../sim/combat';
import {
  computeCharacterGearPower,
  computeRebirthPreview,
  evaluateRebirthEligibility,
  evaluateWorldTierUnlock,
  getAccountLevelBonuses,
  getAurelianCalendarDate,
  getEndgameVendorOfferEffectiveCost,
  getEndgameVendorPurchaseCount,
  getEndgameVendorRemainingStock,
  getLegacyUpgradeCost,
  getWorldTierAccountSnapshot,
  getWorldTierDef,
  xpForAccountLevel,
} from '../sim/endgame';
import {
  REBIRTH_TIER_RULES,
  computeWorldTierActiveGoldMult,
  type RebirthTierNumber,
} from '../sim/v100Formulas';
import { computeNetGoldPerHour } from '../sim/economyTelemetry';
import { getCaravanStatus } from '../sim/caravanMerchant';
import {
  ALL_ASCENSION_MUTATOR_IDS,
  ASCENSION_MUTATOR_DEFS,
  computeAscensionMutatorLpMultiplier,
  normalizeActiveMutators,
} from '../sim/ascensionMutators';
import {
  evaluateAccountRarityGate,
  evaluateConsumableWtGate,
} from '../sim/worldTierRules';
import { SKILL_CATEGORY_DISPLAY_LABELS } from './SkillsView';
import type {
  CharacterState,
  DuelRuleSet,
  GameIntent,
  SaveState,
  SkillCategory,
} from '../types/schema';

interface EndgameViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onJumpToCombat?: () => void;
  initialSubTab?: EndgameSubTab;
  initialPreviewRebirthTier?: RebirthTierNumber | null;
}

type EndgameSubTab = 'prestige' | 'world_tier' | 'duel' | 'vendor_events';

const CANONICAL_SKILL_CATEGORIES: readonly SkillCategory[] = [
  'gathering',
  'processing',
  'magic',
  'combat',
  'rogue',
  'social',
  'support',
];

export function EndgameView({
  saveState,
  activeChar,
  sendIntent,
  initialSubTab = 'prestige',
  initialPreviewRebirthTier = null,
}: EndgameViewProps) {
  const [subTab, setSubTab] = useState<EndgameSubTab>(initialSubTab);
  const [previewRebirthTier, setPreviewRebirthTier] = useState<RebirthTierNumber | null>(
    initialPreviewRebirthTier
  );

  const allChars = useMemo(() => Object.values(saveState.characters), [saveState.characters]);
  const otherChars = useMemo(
    () => allChars.filter((c) => c.id !== activeChar.id && !c.partyPaused),
    [allChars, activeChar.id]
  );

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
  const rebirthStatuses = useMemo(
    () =>
      ([1, 2, 3] as const).map((tier) => ({
        tier,
        rule: REBIRTH_TIER_RULES[tier],
        eligibility: evaluateRebirthEligibility(saveState, tier, contentRegistry),
        preview: computeRebirthPreview(saveState, tier, contentRegistry),
      })),
    [saveState]
  );
  const activePreviewModalData = previewRebirthTier
    ? rebirthStatuses.find((r) => r.tier === previewRebirthTier) ?? null
    : null;
  const activeGearPower = useMemo(
    () => computeCharacterGearPower(activeChar, contentRegistry),
    [activeChar]
  );
  const wtSnapshot = useMemo(
    () => getWorldTierAccountSnapshot(saveState, contentRegistry),
    [saveState]
  );
  const activeWt = getWorldTierDef(account.activeWorldTier);
  const aurelianDate = getAurelianCalendarDate(saveState.world.inWorldDay);
  const activeEventIds = account.eventState?.activeEventIds ?? [];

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

        {/* Sub-navigation (Infinite Dungeon moved to Combat sidebar group) */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              { id: 'prestige', label: '3-Tier Rebirth & Legacy', icon: RotateCcw },
              { id: 'world_tier', label: 'World Tiers 1–10', icon: Layers },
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

      {/* 1. 3-TIER ACCOUNT-WIDE REBIRTH & LEGACY SHOP */}
      {subTab === 'prestige' && (
        <div className="space-y-5">
          <section
            data-testid="rebirth-ladder-section"
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold flex items-center gap-2">
                  <RotateCcw className="h-4 w-4 text-[var(--accent-gold)]" />
                  Account-Wide 3-Tier Rebirth Ladder (Rebirths: {account.accountPrestigeCount ?? account.stats?.totalPrestiges ?? 0})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Evaluated across all 7 canonical skill categories. Retains 5% Gold carryover,
                  Heirloom Vault ({account.heirloomVault?.items?.length ?? 0}/{account.heirloomVault?.maxSlots ?? 10}), Legacy Upgrades, Account Level, Workshop Stations, Masteries &amp; Codex.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono-num">
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-right">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Available Legacy Points
                  </div>
                  <div className="text-sm font-bold text-amber-300">
                    {account.legacyPoints} LP
                  </div>
                </div>
                {account.paragonUnlocked && (
                  <span className="px-2.5 py-1 rounded-xl border border-violet-400/50 bg-violet-500/15 text-violet-200 text-xs font-bold">
                    Paragon Title Unlocked
                  </span>
                )}
              </div>
            </div>

            {/* v1.2.0 Account Rebirth Blueprint & Effective Net Gold/hr */}
            {(() => {
              const bp = account.rebirthAccountBlueprint;
              const econ = computeNetGoldPerHour(account, saveState.totalTicks);
              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div
                    data-testid="rebirth-account-blueprint-card"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">Account Rebirth Blueprint</span>
                      <span className="font-mono-num text-[10px] text-[var(--text-secondary)]">
                        {bp
                          ? `${bp.partyPresets.length} formations · ${Object.keys(bp.characterLoadouts).length} loadouts`
                          : 'Not saved yet'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Preserves party formations, gear/tool loadouts, ability bars, flex slots, and salvage preset across Prestige.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => sendIntent({ type: 'SAVE_REBIRTH_ACCOUNT_BLUEPRINT' })}
                        className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold"
                      >
                        Save Blueprint
                      </button>
                      <button
                        type="button"
                        disabled={!bp}
                        onClick={() => sendIntent({ type: 'APPLY_REBIRTH_ACCOUNT_BLUEPRINT' })}
                        className="min-h-[34px] px-3 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[11px] font-bold disabled:opacity-45"
                      >
                        Apply Blueprint
                      </button>
                      {bp && (
                        <button
                          type="button"
                          onClick={() => sendIntent({ type: 'CLEAR_REBIRTH_ACCOUNT_BLUEPRINT' })}
                          className="min-h-[34px] px-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 text-[11px] font-semibold"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <div
                    data-testid="net-gold-per-hour-card"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">Effective Net Gold/hr</span>
                      <span
                        className={`font-mono-num tabular-nums text-sm font-bold ${
                          econ.netPerHr >= 0 ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {econ.netPerHr.toLocaleString()} g/hr
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px] font-mono-num tabular-nums text-[var(--text-secondary)]">
                      <div>
                        Gross: <span className="text-[var(--text-primary)]">{econ.grossPerHr.toLocaleString()}</span>
                      </div>
                      <div>
                        Tax: <span className="text-amber-300">-{econ.vendorTaxPerHr.toLocaleString()}</span>
                      </div>
                      <div>
                        Repair/Burn:{' '}
                        <span className="text-rose-300">
                          -{(econ.repairWearPerHr + econ.consumableBurnPerHr).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* v1.4.0 Optional Ascension / Rebirth Mutators */}
            {(() => {
              const activeMutators = normalizeActiveMutators(saveState.account.activeAscensionMutators);
              const mutMult = computeAscensionMutatorLpMultiplier(activeMutators);
              const earnedTitles = saveState.account.unlockedAscensionTitles ?? [];
              return (
                <div
                  data-testid="ascension-mutators-panel"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">Ascension Mutators</div>
                    <div className="flex flex-wrap items-center gap-2 font-mono-num tabular-nums text-[11px]">
                      <span className="text-[var(--accent-gold)] font-bold">
                        LP Multiplier: {mutMult.toFixed(2)}x
                      </span>
                      {earnedTitles.length > 0 && (
                        <span className="text-emerald-300">
                          Titles: {earnedTitles.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {ALL_ASCENSION_MUTATOR_IDS.map((mId) => {
                      const def = ASCENSION_MUTATOR_DEFS[mId];
                      const active = activeMutators.includes(mId);
                      return (
                        <button
                          key={mId}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            sendIntent({ type: 'TOGGLE_ASCENSION_MUTATOR', mutatorId: mId })
                          }
                          className={`rounded-xl border p-2.5 text-left transition-colors space-y-1 ${
                            active
                              ? def.bannerClass
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold">{def.name}</span>
                            <span className="text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded border border-current/30">
                              {def.badge}
                            </span>
                          </div>
                          <div className="text-[11px] opacity-90">{def.summary}</div>
                          <div className="text-[10px] font-mono-num opacity-80">
                            Title: {def.title} · {active ? 'Active' : 'Inactive'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* 7 Canonical Category Readiness Grid */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Skills Lv 100+ Across All 7 Canonical Categories
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 text-[11px] font-mono-num">
                {CANONICAL_SKILL_CATEGORIES.map((cat) => {
                  const row = rebirthStatuses[0]?.eligibility.categoryBreakdown.find(
                    (c) => c.category === cat
                  );
                  const count = row?.skillsAt100Count ?? 0;
                  return (
                    <div
                      key={cat}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5"
                    >
                      <div className="text-[10px] text-[var(--text-secondary)] truncate">
                        {SKILL_CATEGORY_DISPLAY_LABELS[cat]}
                      </div>
                      <div className="font-bold text-[var(--accent-gold)]">{count} at Lv100+</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3 Rebirth Tier Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {rebirthStatuses.map(({ tier, rule, eligibility, preview }) => (
                <div
                  key={tier}
                  data-testid={`rebirth-card-tier-${tier}`}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    eligibility.eligible
                      ? 'border-emerald-500/45 bg-emerald-500/8'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{rule.name}</span>
                      <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] font-bold">
                        {rule.lpMultiplier}x LP
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--text-secondary)] space-y-0.5">
                      <div>Account Lv {eligibility.accountLevel} / {rule.minAccountLevel}</div>
                      <div data-testid={`rebirth-total-skill-req-${tier}`}>
                        Total Skill Lv {eligibility.totalSkillLevel.toLocaleString()} / {rule.minTotalSkillLevel.toLocaleString()}
                      </div>
                      <div>Skills Lv 100+: {eligibility.totalSkillsAt100} / {rule.minSkillsAt100}</div>
                      {rule.minPerCategoryAt100 > 0 && (
                        <div>Min per category (all 7): {rule.minPerCategoryAt100}</div>
                      )}
                      {tier === 3 && (
                        <div className="text-violet-300">+ Permanent Paragon Title &amp; Passive</div>
                      )}
                    </div>
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-[11px] font-mono-num">
                      <div className="text-[var(--text-secondary)]">
                        Base {preview.baseLp} + Bands {preview.skillBandLp} × {preview.tierMultiplier}x
                      </div>
                      <div className="text-sm font-bold text-amber-300">
                        Projected: +{preview.totalLp} LP
                      </div>
                    </div>
                    {!eligibility.eligible && eligibility.reason && (
                      <div className="text-[10px] text-amber-300/90 leading-snug">
                        {eligibility.reason}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid={`open-rebirth-preview-tier-${tier}`}
                    onClick={() => setPreviewRebirthTier(tier)}
                    className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-bold ${
                      eligibility.eligible
                        ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {eligibility.eligible
                      ? `Preview & Confirm (+${preview.totalLp} LP)`
                      : 'Inspect Rebirth Preview'}
                  </button>
                </div>
              ))}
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
                      <span>Active Gold: {computeWorldTierActiveGoldMult(wt.tier).toFixed(2)}x</span>
                      <span>Endgame Currencies: {wt.currencyMult}x</span>
                      <span className="col-span-2">
                        Loot: +{wt.lootTierBoost} · Death +{wt.deathSeverityStep}
                        {wt.tier === 5 ? ` · Gear Power ${activeGearPower}/450` : ''}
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
                let itemRequiredWT = 1;
                let wtTooltip: string | undefined;
                if (offer.reward.kind === 'item') {
                  const rewardDef = contentRegistry.items.get(offer.reward.itemId);
                  if (rewardDef?.kind === 'consumable') {
                    const cGate = evaluateConsumableWtGate(account, rewardDef, 'shop');
                    if (!cGate.allowed) {
                      itemRequiredWT = Math.max(itemRequiredWT, cGate.requiredWT);
                      wtTooltip = cGate.tooltipReason;
                    }
                  } else {
                    const rGate = evaluateAccountRarityGate(
                      account,
                      offer.reward.tier,
                      'shop',
                      rewardDef?.kind
                    );
                    if (!rGate.allowed) {
                      itemRequiredWT = Math.max(itemRequiredWT, rGate.requiredWT);
                      wtTooltip = rGate.tooltipReason;
                    }
                  }
                }
                const requiredWT = Math.max(offer.minWorldTier, itemRequiredWT);
                const meetsWt = account.highestWorldTierUnlocked >= requiredWT;
                const effectiveCost = getEndgameVendorOfferEffectiveCost(offer, account);
                const purchased = getEndgameVendorPurchaseCount(offer.id, account);
                const remaining = getEndgameVendorRemainingStock(offer, account);
                const soldOut = remaining !== null && remaining <= 0;
                const canBuy = meetsWt && !soldOut && balance >= effectiveCost;
                return (
                  <div
                    key={offer.id}
                    data-testid={`endgame-vendor-offer-${offer.id}`}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold">{offer.name}</span>
                        <span className="text-[11px] font-mono-num text-cyan-300 font-bold">
                          {effectiveCost.toLocaleString()}{' '}
                          {offer.currencyId === 'resonance' ? 'Resonance' : 'Relic Shards'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{offer.description}</p>
                      {!meetsWt && (
                        <span
                          data-testid={`endgame-vendor-wt-lock-${offer.id}`}
                          title={wtTooltip ?? `Requires WT ${requiredWT} account unlock.`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-400/45 bg-amber-500/15 text-amber-200 text-[10px] font-bold"
                        >
                          <Lock className="h-2.5 w-2.5" />
                          Requires WT {requiredWT}
                        </span>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num text-[var(--text-secondary)]">
                        {remaining !== null && offer.maxPurchasesPerRebirth ? (
                          <span
                            className={
                              soldOut ? 'text-rose-300 font-semibold' : 'text-amber-300'
                            }
                          >
                            Stock: {remaining}/{offer.maxPurchasesPerRebirth} per Rebirth
                          </span>
                        ) : (
                          <span>Unlimited Stock</span>
                        )}
                        {offer.costEscalationPct ? (
                          <span>
                            · +{offer.costEscalationPct}%/buy (Bought {purchased}×)
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`endgame-vendor-buy-${offer.id}`}
                      disabled={!canBuy}
                      onClick={() =>
                        sendIntent({ type: 'BUY_ENDGAME_VENDOR_ITEM', offerId: offer.id })
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {!meetsWt
                        ? `Requires WT ${requiredWT}`
                        : soldOut
                          ? 'Cap Reached (Resets on Rebirth)'
                          : `Purchase (${effectiveCost.toLocaleString()})`}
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

            {/* v1.3.0 Calendar-Linked Traveling Caravan Merchant */}
            {(() => {
              const caravan = getCaravanStatus(saveState, contentRegistry);
              return (
                <div
                  data-testid="traveling-caravan-card"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-200">
                      Traveling Caravan Merchant —{' '}
                      {caravan.present
                        ? `Docked in ${caravan.regionName} (Departs Day ${caravan.departsDay})`
                        : `In Transit (Arrives Day ${caravan.nextArrivalDay})`}
                    </span>
                    <span className="font-mono-num text-[10px] text-amber-300">
                      {caravan.windowKey}
                    </span>
                  </div>
                  {caravan.present && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {caravan.offers.map((offer) => {
                        const totalGold = activeChar.carriedGold + account.currencies.gold;
                        const canBuy = offer.remainingStock > 0 && totalGold >= offer.costGold;
                        return (
                          <div
                            key={offer.id}
                            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-[11px] truncate">{offer.label}</div>
                              <div className="text-[10px] font-mono-num tabular-nums text-[var(--text-secondary)]">
                                {offer.costGold.toLocaleString()}g · Stock {offer.remainingStock}/{offer.maxStock}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() =>
                                sendIntent({ type: 'BUY_CARAVAN_ITEM', offerId: offer.id })
                              }
                              className="min-h-[28px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold disabled:opacity-45"
                            >
                              {offer.remainingStock <= 0 ? 'Sold Out' : `Buy (${offer.costGold}g)`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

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

      {/* Honest 3-Tier Rebirth Preview Modal */}
      {activePreviewModalData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          data-testid="rebirth-preview-modal"
          aria-label="Honest Rebirth Preview"
          onClick={() => setPreviewRebirthTier(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--accent-gold)]">
                  Honest Rebirth Preview — {activePreviewModalData.rule.name}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Review itemized Legacy Points and exact retained vs wiped assets before confirming.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Rebirth Preview"
                onClick={() => setPreviewRebirthTier(null)}
                className="p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Itemized LP Breakdown */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-num">
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">BaseLP</div>
                <div className="text-sm font-bold">{activePreviewModalData.preview.baseLp}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">SkillBandLP</div>
                <div className="text-sm font-bold">{activePreviewModalData.preview.skillBandLp}</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">Tier Multiplier</div>
                <div className="text-sm font-bold text-[var(--accent-gold)]">
                  {activePreviewModalData.preview.tierMultiplier}x
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--text-secondary)]">TotalLP Earned</div>
                <div className="text-sm font-bold text-emerald-300">
                  +{activePreviewModalData.preview.totalLp} LP
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-mono-num">
              <span className="px-2.5 py-1 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-300">
                5% Gold Carryover: {activePreviewModalData.preview.goldCarryover}g
              </span>
              <span className="px-2.5 py-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 text-cyan-300">
                Heirloom Vault Retained: {account.heirloomVault?.items?.length ?? 0} /{' '}
                {activePreviewModalData.preview.heirloomCapacityAfter} items
              </span>
            </div>

            {/* Retained vs Wiped Lists */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/8 p-3 space-y-1.5">
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Retained Permanently
                </div>
                <ul className="space-y-1 text-[11px] text-[var(--text-secondary)] list-disc list-inside">
                  {activePreviewModalData.preview.retainedAssets.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/8 p-3 space-y-1.5">
                <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Wiped Account-Wide
                </div>
                <ul className="space-y-1 text-[11px] text-[var(--text-secondary)] list-disc list-inside">
                  {activePreviewModalData.preview.wipedAssets.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            {!activePreviewModalData.eligibility.eligible && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
                <div className="font-bold">Requirements Not Yet Met:</div>
                <div>• {activePreviewModalData.eligibility.reason ?? 'Rebirth thresholds not met yet.'}</div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setPreviewRebirthTier(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-rebirth-btn"
                disabled={!activePreviewModalData.eligibility.eligible}
                onClick={() => {
                  sendIntent({
                    type: 'PERFORM_REBIRTH',
                    tier: activePreviewModalData.tier,
                  });
                  setPreviewRebirthTier(null);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Confirm {activePreviewModalData.rule.name} (+{activePreviewModalData.preview.totalLp} LP)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
