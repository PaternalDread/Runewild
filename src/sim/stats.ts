import type {
  AccountState,
  AccountStats,
  CharacterState,
  CharacterStats,
  SaveState,
} from '../types/schema';

export function createEmptyCharacterStats(): CharacterStats {
  return {
    ticksPlayed: 0,
    enemiesDefeated: 0,
    bossesDefeated: 0,
    deaths: 0,
    dungeonsCleared: 0,
    infiniteFloorsCleared: 0,
    damageDealt: 0,
    damageTaken: 0,
    abilitiesCast: 0,
    itemsGathered: 0,
    itemsCrafted: 0,
    itemsSalvaged: 0,
    goldEarned: 0,
    goldSpent: 0,
    questsCompleted: 0,
  };
}

export function createEmptyAccountStats(): AccountStats {
  return {
    totalTicksPlayed: 0,
    totalEnemiesDefeated: 0,
    totalBossesDefeated: 0,
    totalDeaths: 0,
    totalDungeonsCleared: 0,
    totalInfiniteFloorsCleared: 0,
    highestWorldTierCleared: 1,
    totalItemsGathered: 0,
    totalItemsCrafted: 0,
    totalItemsSalvaged: 0,
    totalGoldEarned: 0,
    totalGoldSpent: 0,
    totalQuestsCompleted: 0,
    totalPrestiges: 0,
  };
}

export function ensureCharacterStats(character: CharacterState): CharacterStats {
  if (!character.stats) {
    character.stats = createEmptyCharacterStats();
  }
  return character.stats;
}

export function ensureAccountStats(account: AccountState): AccountStats {
  if (!account.stats) {
    account.stats = createEmptyAccountStats();
  }
  return account.stats;
}

export function recordKillStatInPlace(
  state: SaveState,
  character: CharacterState,
  count: number,
  isBoss: boolean,
  goldEarned = 0
): void {
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(state.account);
  cStats.enemiesDefeated += count;
  aStats.totalEnemiesDefeated += count;
  if (isBoss) {
    cStats.bossesDefeated += count;
    aStats.totalBossesDefeated += count;
  }
  if (goldEarned > 0) {
    cStats.goldEarned += goldEarned;
    aStats.totalGoldEarned += goldEarned;
  }
  const activeWt = state.account.activeWorldTier ?? 1;
  if (activeWt > aStats.highestWorldTierCleared) {
    aStats.highestWorldTierCleared = activeWt;
  }
}

export function recordDeathStatInPlace(state: SaveState, character: CharacterState): void {
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(state.account);
  cStats.deaths += 1;
  aStats.totalDeaths += 1;
}

export function recordDamageDealtStatInPlace(character: CharacterState, dmg: number): void {
  if (dmg <= 0) return;
  const cStats = ensureCharacterStats(character);
  cStats.damageDealt += dmg;
}

export function recordDamageTakenStatInPlace(character: CharacterState, dmg: number): void {
  if (dmg <= 0) return;
  const cStats = ensureCharacterStats(character);
  cStats.damageTaken += dmg;
}

export function recordAbilityCastStatInPlace(character: CharacterState): void {
  const cStats = ensureCharacterStats(character);
  cStats.abilitiesCast += 1;
}

export function recordDungeonClearStatInPlace(state: SaveState, character: CharacterState): void {
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(state.account);
  cStats.dungeonsCleared += 1;
  aStats.totalDungeonsCleared += 1;
}

export function recordInfiniteFloorClearStatInPlace(state: SaveState, character: CharacterState): void {
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(state.account);
  cStats.infiniteFloorsCleared += 1;
  aStats.totalInfiniteFloorsCleared += 1;
}

export function recordGatherOrCraftStatInPlace(
  account: AccountState,
  character: CharacterState,
  isCraft: boolean,
  qty: number
): void {
  if (qty <= 0) return;
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(account);
  if (isCraft) {
    cStats.itemsCrafted += qty;
    aStats.totalItemsCrafted += qty;
  } else {
    cStats.itemsGathered += qty;
    aStats.totalItemsGathered += qty;
  }
}

export function recordSalvageStatInPlace(
  account: AccountState,
  character: CharacterState,
  qty: number
): void {
  if (qty <= 0) return;
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(account);
  cStats.itemsSalvaged += qty;
  aStats.totalItemsSalvaged += qty;
}

export function recordGoldStatInPlace(
  account: AccountState,
  character: CharacterState,
  delta: number
): void {
  if (delta === 0) return;
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(account);
  if (delta > 0) {
    cStats.goldEarned += delta;
    aStats.totalGoldEarned += delta;
  } else {
    const spent = Math.abs(delta);
    cStats.goldSpent += spent;
    aStats.totalGoldSpent += spent;
  }
}

export function recordQuestCompletedStatInPlace(
  account: AccountState,
  character: CharacterState
): void {
  const cStats = ensureCharacterStats(character);
  const aStats = ensureAccountStats(account);
  cStats.questsCompleted += 1;
  aStats.totalQuestsCompleted += 1;
}

export function recordPrestigeStatInPlace(account: AccountState): void {
  const aStats = ensureAccountStats(account);
  aStats.totalPrestiges += 1;
}
