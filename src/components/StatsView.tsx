import { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Coins,
  Crown,
  Hammer,
  Search,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  User,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import { createEmptyAccountStats, createEmptyCharacterStats } from '../sim/stats';
import { MAX_LEVEL as MAX_SKILL_LEVEL } from '../sim/xp';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type { CharacterState, SaveState } from '../types/schema';

interface StatsViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
}

function formatPlayTime(ticks: number): string {
  const totalSeconds = Math.max(0, Math.floor(ticks / 10));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function StatsView({ saveState, activeChar }: StatsViewProps) {
  const [skillSearch, setSkillSearch] = useState('');
  const [skillSort, setSkillSort] = useState<'level' | 'name'>('level');

  const acctStats = saveState.account.stats ?? createEmptyAccountStats();
  const charStats = activeChar.stats ?? createEmptyCharacterStats();

  const totalSkillLevel = useMemo(
    () => Object.values(activeChar.skills).reduce((sum, s) => sum + s.level, 0),
    [activeChar.skills]
  );

  const avgSkillLevel = useMemo(() => {
    const all = contentRegistry.skills.all();
    if (all.length === 0) return 0;
    return Math.round((totalSkillLevel / all.length) * 10) / 10;
  }, [totalSkillLevel]);

  const topKilledEnemies = useMemo(() => {
    const counts = saveState.account.codex?.killCounts ?? {};
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([enemyId, count]) => {
        const def = contentRegistry.enemies.get(enemyId);
        return {
          enemyId,
          name: def ? contentRegistry.strings.t(def.nameKey) : enemyId,
          level: def?.level ?? 0,
          isBoss: Boolean(def?.tier === 'boss' || def?.tier === 'world_boss'),
          count,
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 12);
  }, [saveState.account.codex?.killCounts]);

  const skillRows = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    const list = contentRegistry.skills
      .all()
      .map((sk) => {
        const st = activeChar.skills[sk.id] ?? { level: 1, xp: 0 };
        const name = contentRegistry.strings.t(sk.nameKey);
        return {
          id: sk.id,
          name,
          category: sk.category,
          level: st.level,
          xp: st.xp,
        };
      })
      .filter((row) => !q || row.name.toLowerCase().includes(q) || row.category.toLowerCase().includes(q));

    list.sort((a, b) => {
      if (skillSort === 'level') {
        if (b.level !== a.level) return b.level - a.level;
        if (b.xp !== a.xp) return b.xp - a.xp;
      }
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [activeChar.skills, skillSearch, skillSort]);

  const accountCards = [
    { label: 'Total Play Time', value: formatPlayTime(acctStats.totalTicksPlayed), icon: Clock },
    { label: 'Enemies Defeated', value: formatCompactNumber(acctStats.totalEnemiesDefeated), exact: acctStats.totalEnemiesDefeated, icon: Swords },
    { label: 'Bosses Defeated', value: formatCompactNumber(acctStats.totalBossesDefeated), exact: acctStats.totalBossesDefeated, icon: Crown },
    { label: 'Total Deaths', value: formatCompactNumber(acctStats.totalDeaths), exact: acctStats.totalDeaths, icon: Skull },
    { label: 'Dungeons Cleared', value: formatCompactNumber(acctStats.totalDungeonsCleared), exact: acctStats.totalDungeonsCleared, icon: Trophy },
    {
      label: 'Infinite Floors',
      value: `${formatCompactNumber(acctStats.totalInfiniteFloorsCleared)} (Best F${saveState.account.deepestInfiniteDungeonFloor})`,
      icon: Sparkles,
    },
    { label: 'Highest World Tier', value: `WT ${Math.max(acctStats.highestWorldTierCleared, saveState.account.highestWorldTierUnlocked)}`, icon: Crown },
    {
      label: 'Account Prestiges',
      value: formatCompactNumber(
        Math.max(
          acctStats.totalPrestiges,
          ...Object.values(saveState.characters).map((c) => c.prestigeCount ?? 0)
        )
      ),
      icon: Sparkles,
    },
    { label: 'Items Gathered', value: formatCompactNumber(acctStats.totalItemsGathered), exact: acctStats.totalItemsGathered, icon: BarChart3 },
    { label: 'Items Crafted', value: formatCompactNumber(acctStats.totalItemsCrafted), exact: acctStats.totalItemsCrafted, icon: Hammer },
    { label: 'Items Salvaged', value: formatCompactNumber(acctStats.totalItemsSalvaged), exact: acctStats.totalItemsSalvaged, icon: Hammer },
    { label: 'Gold Earned', value: `${formatCompactNumber(acctStats.totalGoldEarned)}g`, exact: acctStats.totalGoldEarned, icon: Coins },
    { label: 'Gold Spent', value: `${formatCompactNumber(acctStats.totalGoldSpent)}g`, exact: acctStats.totalGoldSpent, icon: Coins },
    { label: 'Quests Completed', value: formatCompactNumber(acctStats.totalQuestsCompleted), exact: acctStats.totalQuestsCompleted, icon: Trophy },
  ];

  const characterCards = [
    { label: 'Hero Play Time', value: formatPlayTime(charStats.ticksPlayed) },
    { label: 'Hero Kills', value: formatCompactNumber(charStats.enemiesDefeated), exact: charStats.enemiesDefeated },
    { label: 'Hero Bosses', value: formatCompactNumber(charStats.bossesDefeated), exact: charStats.bossesDefeated },
    { label: 'Hero Deaths', value: formatCompactNumber(charStats.deaths), exact: charStats.deaths },
    { label: 'Damage Dealt', value: formatCompactNumber(charStats.damageDealt), exact: charStats.damageDealt },
    { label: 'Damage Taken', value: formatCompactNumber(charStats.damageTaken), exact: charStats.damageTaken },
    { label: 'Abilities Cast', value: formatCompactNumber(charStats.abilitiesCast), exact: charStats.abilitiesCast },
    { label: 'Items Gathered', value: formatCompactNumber(charStats.itemsGathered), exact: charStats.itemsGathered },
    { label: 'Items Crafted', value: formatCompactNumber(charStats.itemsCrafted), exact: charStats.itemsCrafted },
    { label: 'Items Salvaged', value: formatCompactNumber(charStats.itemsSalvaged), exact: charStats.itemsSalvaged },
    { label: 'Gold Earned', value: `${formatCompactNumber(charStats.goldEarned)}g`, exact: charStats.goldEarned },
    { label: 'Gold Spent', value: `${formatCompactNumber(charStats.goldSpent)}g`, exact: charStats.goldSpent },
    { label: 'Quests Turned In', value: formatCompactNumber(charStats.questsCompleted), exact: charStats.questsCompleted },
    { label: 'Total / Avg Skill Lv', value: `${totalSkillLevel.toLocaleString()} (Avg ${avgSkillLevel})` },
  ];

  return (
    <div className="space-y-6" data-testid="stats-dashboard">
      {/* Account Lifetime Statistics */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h1 className="font-display text-lg font-bold">Account Lifetime Statistics</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Permanent cumulative records tracked across every hero, World Tier, and Account-Wide Prestige.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono-num px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
            Acc Lv {saveState.account.accountLevel} · {Object.keys(saveState.characters).length} Hero(es)
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {accountCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                title={card.exact !== undefined ? `Exact: ${formatExactNumber(card.exact)}` : undefined}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <Icon className="h-3 w-3 text-[var(--accent-gold)] shrink-0" />
                  <span className="truncate">{card.label}</span>
                </div>
                <div className="font-mono-num text-sm font-bold text-[var(--text-primary)] truncate">
                  {card.value}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Character Statistics */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <User className="h-5 w-5 text-sky-400 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold">
              Active Hero Records — {activeChar.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Lifetime combat, gathering, crafting, and economy totals for this character.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {characterCards.map((card) => (
            <div
              key={card.label}
              title={card.exact !== undefined ? `Exact: ${formatExactNumber(card.exact)}` : undefined}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1"
            >
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] truncate">
                {card.label}
              </div>
              <div className="font-mono-num text-sm font-bold text-[var(--text-primary)] truncate">
                {card.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Top Defeated Enemies (Bestiary Kill Counts) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Skull className="h-5 w-5 text-rose-400 shrink-0" />
            <h2 className="font-display text-base font-bold">Top Defeated Enemies (Bestiary)</h2>
          </div>
          <span className="text-xs font-mono-num text-[var(--text-secondary)]">
            {Object.keys(saveState.account.codex?.killCounts ?? {}).length} species tracked
          </span>
        </div>

        {topKilledEnemies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-xs text-[var(--text-secondary)]">
            No enemy defeats recorded yet. Enter Combat to populate your Bestiary kill tracker.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {topKilledEnemies.map((entry) => (
              <div
                key={entry.enemyId}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate flex items-center gap-1.5">
                    <span>{entry.name}</span>
                    {entry.isBoss && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                        BOSS
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                    Lv {entry.level}
                  </div>
                </div>
                <span className="font-mono-num font-bold text-[var(--accent-gold)] shrink-0">
                  {formatExactNumber(entry.count)} kills
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 150-Skill Level & XP Breakdown */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              Skill Mastery Breakdown ({skillRows.length}/{contentRegistry.skills.all().length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Inspect level (max {MAX_SKILL_LEVEL}) and earned XP across all 150 canonical skills.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder="Filter skills..."
                aria-label="Filter skills"
                className="min-h-[34px] pl-8 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
              />
            </div>
            <select
              aria-label="Sort skills"
              value={skillSort}
              onChange={(e) => setSkillSort(e.target.value as 'level' | 'name')}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
            >
              <option value="level">Sort: Highest Level</option>
              <option value="name">Sort: A–Z</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[360px] overflow-y-auto pr-1">
          {skillRows.map((row) => (
            <div
              key={row.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-semibold truncate">{row.name}</div>
                <div className="text-[10px] capitalize text-[var(--text-secondary)]">
                  {row.category}
                </div>
              </div>
              <div className="text-right font-mono-num shrink-0">
                <div className="font-bold text-[var(--accent-gold)]">
                  Lv {row.level}/{MAX_SKILL_LEVEL}
                </div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {formatCompactNumber(row.xp)} XP
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
