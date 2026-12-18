import { V100_ACHIEVEMENTS, type AchievementDef } from '../content/achievements/v100Achievements';
import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type { SaveState, SimEvent } from '../types/schema';
import { grantAccountXpOnDraft } from './endgame';

export interface AchievementProgressEntry {
  def: AchievementDef;
  unlocked: boolean;
  currentValue: number;
  targetValue: number;
  pct: number;
}

export function getAchievementMetricValue(
  state: SaveState,
  metric: AchievementDef['metric'],
  registry: ContentRegistry = contentRegistry
): number {
  const account = state.account;
  const chars = Object.values(state.characters);

  switch (metric) {
    case 'account_level':
      return account.accountLevel ?? 1;
    case 'max_skill_level': {
      let maxLv = 1;
      for (const ch of chars) {
        if (!ch) continue;
        for (const p of Object.values(ch.skills)) {
          if (p.level > maxLv) maxLv = p.level;
        }
      }
      return maxLv;
    }
    case 'skills_lv100': {
      let best = 0;
      for (const ch of chars) {
        if (!ch) continue;
        let cnt = 0;
        for (const p of Object.values(ch.skills)) {
          if (p.level >= 100) cnt++;
        }
        if (cnt > best) best = cnt;
      }
      return best;
    }
    case 'skills_lv500': {
      let best = 0;
      for (const ch of chars) {
        if (!ch) continue;
        let cnt = 0;
        for (const p of Object.values(ch.skills)) {
          if (p.level >= 500) cnt++;
        }
        if (cnt > best) best = cnt;
      }
      return best;
    }
    case 'unlocked_classes':
      return account.unlockedClassIds?.length ?? 0;
    case 'total_kills':
      return account.stats?.totalEnemiesDefeated ?? 0;
    case 'boss_kills':
      return account.stats?.totalBossesDefeated ?? 0;
    case 'dungeon_clears':
      return account.stats?.totalDungeonsCleared ?? 0;
    case 'raid_clears':
      return Object.values(account.raidClears ?? {}).reduce((a, b) => a + b, 0);
    case 'infinite_floor':
      return account.deepestInfiniteDungeonFloor ?? 0;
    case 'items_crafted':
      return account.stats?.totalItemsCrafted ?? 0;
    case 'stations_built':
      return Object.values(account.workshopStations ?? {}).filter((t) => t > 0).length;
    case 'gold_total': {
      let total = account.currencies.gold ?? 0;
      for (const ch of chars) {
        if (ch) total += ch.carriedGold ?? 0;
      }
      return total;
    }
    case 'bank_slots':
      return state.sharedBank.maxSlots ?? 40;
    case 'regions_discovered':
      return state.world.discoveredRegionIds?.length ?? 1;
    case 'frontier_expansions':
      return Object.keys(state.world.generatedFrontierRegions ?? {}).length;
    case 'quests_completed': {
      const unique = new Set<string>();
      for (const ch of chars) {
        if (!ch) continue;
        for (const qId of ch.completedQuestIds) unique.add(qId);
      }
      return unique.size;
    }
    case 'lore_discovered':
      return account.discoveredLoreIds?.length ?? 0;
    case 'prestige_count':
      return Math.max(
        account.accountPrestigeCount ?? 0,
        account.stats?.totalPrestiges ?? 0
      );
    case 'paragon_rebirth':
      return account.paragonUnlocked || (account.rebirthTierCounts?.tier3 ?? 0) > 0 ? 1 : 0;
    case 'world_tier':
      return account.highestWorldTierUnlocked ?? 1;
    case 'sets_collected': {
      const seen = new Set<string>();
      const checkItem = (itemId: string) => {
        if (registry.items.get(itemId)?.setId) seen.add(itemId);
      };
      for (const item of state.sharedBank.items) checkItem(item.itemId);
      for (const ch of chars) {
        if (!ch) continue;
        for (const item of ch.inventory) checkItem(item.itemId);
        for (const item of Object.values(ch.equipment)) {
          if (item) checkItem(item.itemId);
        }
      }
      return seen.size;
    }
    default:
      return 0;
  }
}

export function getAchievementProgressList(
  state: SaveState,
  registry: ContentRegistry = contentRegistry
): AchievementProgressEntry[] {
  const unlockedSet = new Set(state.account.unlockedAchievementIds ?? []);
  return V100_ACHIEVEMENTS.map((def) => {
    const currentValue = getAchievementMetricValue(state, def.metric, registry);
    const unlocked = unlockedSet.has(def.id) || currentValue >= def.targetValue;
    const pct = Math.min(100, Math.round((currentValue / Math.max(1, def.targetValue)) * 100));
    return {
      def,
      unlocked,
      currentValue,
      targetValue: def.targetValue,
      pct,
    };
  });
}

export function evaluateAchievementsOnDraft(
  state: SaveState,
  registry: ContentRegistry = contentRegistry,
  events?: SimEvent[]
): string[] {
  const unlocked = new Set(state.account.unlockedAchievementIds ?? []);
  const newlyUnlocked: string[] = [];

  for (let i = 0; i < V100_ACHIEVEMENTS.length; i++) {
    const def = V100_ACHIEVEMENTS[i];
    if (unlocked.has(def.id)) continue;
    const val = getAchievementMetricValue(state, def.metric, registry);
    if (val >= def.targetValue) {
      unlocked.add(def.id);
      state.account.unlockedAchievementIds.push(def.id);
      newlyUnlocked.push(def.id);
      if (def.accountXpReward > 0) {
        grantAccountXpOnDraft(state, def.accountXpReward, events);
      }
      if (events) {
        events.push({
          type: 'ACHIEVEMENT_UNLOCKED',
          achievementId: def.id,
        });
      }
    }
  }

  return newlyUnlocked;
}
