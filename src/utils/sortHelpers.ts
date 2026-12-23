/**
 * Strict canonical comparator for skills, skill groups, workshop recipes, stations,
 * and encounter tables: sorts strictly by (level asc, tier asc, name asc).
 */
export interface LevelTierSortable {
  level?: number;
  requiredLevel?: number;
  minLevel?: number;
  tier?: number | string;
  name?: string;
  id?: string;
}

const RARITY_OR_TIER_ORDER: Record<string, number> = {
  poor: 0,
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
  mythic: 6,
  relic: 7,
  normal: 1,
  elite: 2,
  champion: 3,
  miniboss: 4,
  boss: 5,
  world_boss: 6,
  raid_boss: 7,
};

export function resolveSortTierRank(tier: number | string | undefined): number {
  if (typeof tier === 'number' && Number.isFinite(tier)) return tier;
  if (typeof tier === 'string') {
    const trimmed = tier.trim().toLowerCase();
    const mapped = RARITY_OR_TIER_ORDER[trimmed];
    if (mapped !== undefined) return mapped;
    const tMatch = trimmed.match(/^t(\d+)$/);
    if (tMatch) return Number(tMatch[1]);
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

export function resolveSortLevel(item: LevelTierSortable): number {
  const val = item.level ?? item.requiredLevel ?? item.minLevel ?? 0;
  return Number.isFinite(val) ? val : 0;
}

export function compareByLevelTierName(a: LevelTierSortable, b: LevelTierSortable): number {
  const lvDiff = resolveSortLevel(a) - resolveSortLevel(b);
  if (lvDiff !== 0) return lvDiff;
  const tierDiff = resolveSortTierRank(a.tier) - resolveSortTierRank(b.tier);
  if (tierDiff !== 0) return tierDiff;
  const aName = (a.name ?? a.id ?? '').toLowerCase();
  const bName = (b.name ?? b.id ?? '').toLowerCase();
  if (aName < bName) return -1;
  if (aName > bName) return 1;
  return 0;
}

export function sortByLevelTierName<T>(
  items: readonly T[],
  keyFn: (item: T) => LevelTierSortable
): T[] {
  return [...items].sort((a, b) => compareByLevelTierName(keyFn(a), keyFn(b)));
}

/**
 * Dev/debug out-of-order assertion: emits a single console.warn in non-production
 * environments when an input list violates strict (level, tier, name) ordering.
 */
export function warnIfOutOfLevelOrder<T>(
  label: string,
  items: readonly T[],
  keyFn: (item: T) => LevelTierSortable
): boolean {
  let outOfOrder = false;
  for (let i = 1; i < items.length; i++) {
    if (compareByLevelTierName(keyFn(items[i - 1]), keyFn(items[i])) > 0) {
      outOfOrder = true;
      break;
    }
  }
  if (
    outOfOrder &&
    typeof process !== 'undefined' &&
    process.env?.NODE_ENV !== 'production' &&
    process.env?.NODE_ENV !== 'test'
  ) {
    console.warn(`[Runewild sort audit] "${label}" was out of (level, tier, name) order.`);
  }
  return outOfOrder;
}
