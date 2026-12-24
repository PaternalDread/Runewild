import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import { V110_PART3_NEAREST_FALLBACK_CONSUMABLE_IDS } from '../content/items/v100Consumables';
import type { CharacterState, ItemInstance, SaveState } from '../types/schema';
import { getRecipeBlockingStatus } from './crafting';
import { getItemEquipDomain } from './inventory';
import {
  AUTO_EQUIP_AUTOMATION_ID,
  BASE_INVENTORY_SLOTS,
  MAX_INVENTORY_SLOTS,
  addItemToContainerWithCap,
  allocateInstanceId,
  compactStacksInPlace,
  getCharacterMaxInventorySlots,
  getExpectedMaxDurability,
} from './inventoryRules';
import { isCombatPartyMode, syncPartyMemberStatesInPlace } from './party';
import { syncEarnedPassiveUnlocksInPlace, syncLegacyPassiveSlotsInPlace } from './passives';
import { MAX_SLOTTED_ABILITIES, STARTER_CLASS_IDS } from './raceClass';
import { createEmptyAccountStats, createEmptyCharacterStats } from './stats';
import {
  CURRENT_CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  createInitialSaveState,
} from './stateFactory';
import {
  RARITY_RULES,
  computeHeirloomSlotCapacity,
  getCanonicalRarityForItem,
} from './v100Formulas';
import {
  isConsumableExceedingAccountWtGate,
  isItemExceedingAccountWtClamp,
  remapLegacyWtNameInString,
  sanitizeClampedItemInstanceInPlace,
} from './worldTierRules';
import { sanitizeCharacterTalentsInPlace } from './talents';
import { resolveEnemyAlias } from '../content/enemies/v100Enemies';
import { applyRetroactiveClassTrialGrantsInPlace } from './quests';
import { normalizeActiveMutators } from './ascensionMutators';
import { sanitizeCharacterSkillMutations } from './skillMutations';

export const SAVE_MIGRATION_TARGET_VERSION = CURRENT_CONTENT_VERSION;

export interface MigrationResult {
  ok: boolean;
  state?: SaveState;
  migratedFromVersion?: number;
  error?: string;
}

export interface ImportSaveResult {
  ok: boolean;
  state?: SaveState;
  migratedFromVersion?: number;
  error?: string;
}

export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function canonicalizeValue(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map(canonicalizeValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = canonicalizeValue(v);
      }
    }
    return out;
  }
  return val;
}

export function computeSaveChecksum(state: SaveState): string {
  return fnv1aHex(JSON.stringify(canonicalizeValue(state)));
}

function dedupeCombatLogInline(
  entries: NonNullable<CharacterState['combatState']>['summaryLog']
): NonNullable<CharacterState['combatState']>['summaryLog'] {
  const seen = new Set<string>();
  const out: NonNullable<CharacterState['combatState']>['summaryLog'] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e || !e.id || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
    if (out.length >= 200) break;
  }
  return out;
}

/**
 * Pure lossless v0.9.0 item ID migration:
 * Resolves deprecated aliases (e.g. scrapped 21-category skilling sets -> Unified Pathfinder Artisan
 * or matching Tool Belt tool) while preserving tier, upgradeLevel, enchantments, locked flag,
 * quantity, and durability ratio.
 */
const LEGACY_CONSUMABLE_NAME_RX =
  /(?:potion|elixir|tonic|flask|scroll|catalyst|salve|draught|brew|ale|mead|stew|feast|loaf|tart|ration|bandage|tincture|suture|vial|cordial|pie|cake|broth|fillet|chowder|roast|biscuit|brioche|cider)/i;

function resolveUnmappedFallbackItemId(
  oldItemId: string,
  registry: ContentRegistry
): { itemId: string; isNearestConsumableFallback: boolean } {
  const tierMatch = oldItemId.match(/(?:^|_)t?(\d{1,2})(?:_|$)/i);
  const tier = tierMatch ? Math.max(1, Math.min(12, Number(tierMatch[1]) || 1)) : 1;
  if (LEGACY_CONSUMABLE_NAME_RX.test(oldItemId)) {
    const consCandidate = `item_cons_t${tier}_healing_potion`;
    if (registry.items.get(consCandidate)) {
      return { itemId: consCandidate, isNearestConsumableFallback: true };
    }
  }
  const suffixMap: readonly [RegExp, string][] = [
    [/(?:^|_)(?:helm|head|cowl)(?:_|$)/i, 'helm'],
    [/(?:^|_)(?:chest|cuirass|vest|tunic|robe|mail|plate)(?:_|$)/i, 'chest'],
    [/(?:^|_)(?:legs|greaves|trousers)(?:_|$)/i, 'legs'],
    [/(?:^|_)(?:feet|boots|sabatons|slippers)(?:_|$)/i, 'feet'],
    [/(?:^|_)(?:ring2|band)(?:_|$)/i, 'ring2'],
    [/(?:^|_)(?:ring1|ring|signet)(?:_|$)/i, 'ring1'],
    [/(?:^|_)(?:ear2|stud)(?:_|$)/i, 'ear2'],
    [/(?:^|_)(?:ear1|ear|earring)(?:_|$)/i, 'ear1'],
    [/(?:^|_)(?:neck|necklace|pendant|medallion)(?:_|$)/i, 'neck'],
    [/(?:^|_)(?:belt|sash|cord|sigil)(?:_|$)/i, 'belt'],
  ];
  for (const [rx, suf] of suffixMap) {
    if (rx.test(oldItemId)) {
      const candidate = `item_pathfinder_t${tier}_${suf}`;
      if (registry.items.get(candidate)) {
        return { itemId: candidate, isNearestConsumableFallback: false };
      }
    }
  }
  const fallback = `item_pathfinder_t${tier}_helm`;
  return {
    itemId: registry.items.get(fallback) ? fallback : oldItemId,
    isNearestConsumableFallback: false,
  };
}

function resolveItemInstanceInPlace(inst: ItemInstance, registry: ContentRegistry): void {
  if (!inst || typeof inst.itemId !== 'string') return;
  const originalItemId = inst.itemId;
  let resolvedId = registry.resolveId(originalItemId);
  let nearestConsumableFallback = V110_PART3_NEAREST_FALLBACK_CONSUMABLE_IDS.has(originalItemId);
  if (!registry.items.get(resolvedId)) {
    const fb = resolveUnmappedFallbackItemId(originalItemId, registry);
    resolvedId = fb.itemId;
    if (fb.isNearestConsumableFallback) {
      nearestConsumableFallback = true;
    }
  }
  if (nearestConsumableFallback) {
    inst.legacyClamped = true;
  }
  if (resolvedId !== inst.itemId) {
    const oldMax = inst.maxDurability ?? 0;
    const durRatio =
      oldMax > 0 && inst.durability !== undefined
        ? Math.max(0, Math.min(1, inst.durability / oldMax))
        : 1;
    inst.itemId = resolvedId;
    const newDef = registry.items.get(resolvedId);
    if (newDef) {
      const expectedMax = getExpectedMaxDurability(newDef, inst.tier ?? 'common', registry);
      if (expectedMax && expectedMax > 0) {
        inst.maxDurability = expectedMax;
        inst.durability = Math.round(expectedMax * durRatio);
      } else if (newDef.baseDurability > 0) {
        inst.maxDurability = newDef.baseDurability;
        inst.durability = Math.round(newDef.baseDurability * durRatio);
      }
      if (newDef.kind === 'equipment') {
        inst.equipDomain = getItemEquipDomain(newDef);
      }
    }
  }
  const def = registry.items.get(inst.itemId);
  // v1.0.0: Enforce canonical single rarity on unique fixed-rarity items (e.g., item_class_change_rune -> rare)
  inst.tier = getCanonicalRarityForItem(inst.itemId, inst.tier ?? 'common', def);
  // v1.0.0: Ensure affix count never exceeds rarity bounds
  if (Array.isArray(inst.affixes)) {
    const maxAffixes = RARITY_RULES[inst.tier]?.affixCount ?? 0;
    if (inst.affixes.length > maxAffixes) {
      inst.affixes = inst.affixes.slice(0, maxAffixes);
    }
  }
  if (inst.affixRerollCount !== undefined && (!Number.isFinite(inst.affixRerollCount) || inst.affixRerollCount < 0)) {
    inst.affixRerollCount = 0;
  }
  if (!Number.isFinite(inst.quantity) || inst.quantity < 1) {
    inst.quantity = 1;
  }
}

/**
 * Pure lossless v0.9.2 -> v1.0.0 normalization pass.
 * Backfills bankUpgradesPurchased, stationTiers, affixRerollCounts, heirloomSlots/heirloomVault,
 * partyState, profile, rebirthTierCounts, accountPrestigeCount; normalizes mixed-rarity unique
 * stacks (such as Class Change Runes) into single canonical Rare stacks; preserves valid
 * PAUSED_IN_PARTY snapshots across save/load while clearing stale locks if the party no longer exists.
 */
export function normalizeV100SaveInPlace(
  state: SaveState,
  registry: ContentRegistry = contentRegistry
): SaveState {
  state.contentVersion = CURRENT_CONTENT_VERSION;
  const account = state.account;

  // 1. Safe non-negative currencies and bank slots / upgrades
  account.currencies.gold = Number.isFinite(account.currencies.gold)
    ? Math.max(0, Math.floor(account.currencies.gold))
    : 0;
  account.currencies.resonance = Number.isFinite(account.currencies.resonance)
    ? Math.max(0, Math.floor(account.currencies.resonance))
    : 0;
  account.currencies.relic_shards = Number.isFinite(account.currencies.relic_shards)
    ? Math.max(0, Math.floor(account.currencies.relic_shards))
    : 0;

  const safeBankMax = Number.isFinite(state.sharedBank.maxSlots)
    ? Math.max(40, Math.floor(state.sharedBank.maxSlots))
    : 40;
  state.sharedBank.maxSlots = safeBankMax;
  const derivedUpgrades = Math.max(0, Math.floor((safeBankMax - 40) / 10));
  const rawUpgrades = account.bankUpgradesPurchased;
  account.bankUpgradesPurchased =
    typeof rawUpgrades === 'number' && Number.isFinite(rawUpgrades) && rawUpgrades >= 0
      ? Math.max(Math.floor(rawUpgrades), derivedUpgrades)
      : derivedUpgrades;
  account.endgameVendorPurchasesPerRebirth = account.endgameVendorPurchasesPerRebirth ?? {};
  if (!account.unlockedAutomationIds.includes(AUTO_EQUIP_AUTOMATION_ID)) {
    account.unlockedAutomationIds.push(AUTO_EQUIP_AUTOMATION_ID);
  }

  // 2. Backfill stationTiers synced with workshopStations
  const syncedStations: Record<string, number> = {};
  for (const [sid, tier] of Object.entries(account.workshopStations ?? {})) {
    const cleanTier = Number.isFinite(tier) ? Math.max(0, Math.floor(tier)) : 0;
    if (cleanTier > 0) syncedStations[sid] = cleanTier;
  }
  for (const [sid, tier] of Object.entries(account.stationTiers ?? {})) {
    const cleanTier = Number.isFinite(tier) ? Math.max(0, Math.floor(tier)) : 0;
    if (cleanTier > (syncedStations[sid] ?? 0)) syncedStations[sid] = cleanTier;
  }
  account.workshopStations = { ...syncedStations };
  account.stationTiers = { ...syncedStations };

  // 3. Backfill affixRerollCounts safely (no undefined / NaN)
  const cleanRerolls: Record<string, number> = {};
  for (const [k, v] of Object.entries(account.affixRerollCounts ?? {})) {
    cleanRerolls[k] = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  }
  account.affixRerollCounts = cleanRerolls;

  // 4. Preserve accountPrestigeCount & rebirthTierCounts without reset or inflation
  let maxCharPrestige = 0;
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    const pc = Number.isFinite(ch.prestigeCount) ? Math.max(0, Math.floor(ch.prestigeCount)) : 0;
    ch.prestigeCount = pc;
    if (pc > maxCharPrestige) maxCharPrestige = pc;
  }
  const statsPrestige = Number.isFinite(account.stats?.totalPrestiges)
    ? Math.max(0, Math.floor(account.stats!.totalPrestiges))
    : 0;
  const existingAccPrestige = Number.isFinite(account.accountPrestigeCount)
    ? Math.max(0, Math.floor(account.accountPrestigeCount!))
    : 0;
  const preservedPrestige = Math.max(existingAccPrestige, statsPrestige, maxCharPrestige);
  account.accountPrestigeCount = preservedPrestige;
  if (account.stats) {
    account.stats.totalPrestiges = Math.max(account.stats.totalPrestiges, preservedPrestige);
  }
  const existingTiers = account.rebirthTierCounts;
  const t1 = Number.isFinite(existingTiers?.tier1) ? Math.max(0, Math.floor(existingTiers!.tier1)) : 0;
  const t2 = Number.isFinite(existingTiers?.tier2) ? Math.max(0, Math.floor(existingTiers!.tier2)) : 0;
  const t3 = Number.isFinite(existingTiers?.tier3) ? Math.max(0, Math.floor(existingTiers!.tier3)) : 0;
  const tierSum = t1 + t2 + t3;
  account.rebirthTierCounts = {
    tier1: tierSum < preservedPrestige ? t1 + (preservedPrestige - tierSum) : t1,
    tier2: t2,
    tier3: t3,
  };
  account.paragonUnlocked = Boolean(account.paragonUnlocked || account.rebirthTierCounts.tier3 > 0);

  // 5. Backfill Heirloom Vault & heirloomSlots (1 slot per prestige, max 5)
  const heirloomCap = computeHeirloomSlotCapacity(preservedPrestige);
  const rawHeirlooms = Array.isArray(account.heirloomVault?.items)
    ? account.heirloomVault!.items
    : Array.isArray(account.heirloomSlots)
      ? account.heirloomSlots
      : [];
  for (const h of rawHeirlooms) {
    resolveItemInstanceInPlace(h, registry);
    h.isHeirloom = true;
  }
  account.heirloomVault = {
    maxSlots: Math.max(heirloomCap, rawHeirlooms.length),
    items: rawHeirlooms,
  };
  account.heirloomSlots = account.heirloomVault.items;

  // 6. Backfill Profile, dungeon lockouts/clears, raid clears
  const primaryChar = state.characters[state.activeCharacterId];
  account.profile = {
    username: account.profile?.username || primaryChar?.name || 'Wayfarer',
    avatarId: account.profile?.avatarId || `race_${primaryChar?.raceId ?? 'valeri'}`,
    title: account.profile?.title || (account.paragonUnlocked ? 'True Paragon' : 'Wayfarer of Kaeldrin'),
    featuredCharacterId:
      account.profile?.featuredCharacterId && state.characters[account.profile.featuredCharacterId]
        ? account.profile.featuredCharacterId
        : state.activeCharacterId,
  };
  account.dungeonLockouts = account.dungeonLockouts ?? {};
  account.dungeonClears = account.dungeonClears ?? {};
  account.raidClears = account.raidClears ?? {};

  // 7. Validate persistent partyState, v1.0.2 member states/settings/presets & PAUSED_IN_PARTY snapshots across save/load
  let validParty = account.partyState ?? null;
  if (validParty) {
    const leaderExists = Boolean(validParty.leaderId && state.characters[validParty.leaderId]);
    const validMembers = Array.isArray(validParty.members)
      ? validParty.members.filter((m) => m && state.characters[m.characterId])
      : [];
    if (!validParty.active || !leaderExists || validMembers.length === 0) {
      validParty = null;
    } else {
      validParty.members = validMembers.slice(0, 8);
      validParty.lootPolicy = validParty.lootPolicy ?? 'leader_bag';
      validParty.requireReadyCheck = validParty.requireReadyCheck ?? true;
      validParty.autoFollowLeader = validParty.autoFollowLeader ?? true;
    }
  }
  account.partyState = validParty;
  account.partyPresets = Array.isArray(account.partyPresets) ? account.partyPresets : [];

  const activePartyMemberIds = new Set<string>(
    validParty ? validParty.members.map((m) => m.characterId) : []
  );
  // Also preserve legacy v0.9.x active combat party members if leader is actively in party combat
  const leaderCombatPartyIds = new Set<string>();
  for (const ch of Object.values(state.characters)) {
    if (ch?.combatState?.partyMembers && ch.combatState.partyMembers.length > 0) {
      for (const pm of ch.combatState.partyMembers) {
        leaderCombatPartyIds.add(pm.characterId);
      }
    }
  }

  const backfillItemDomain = (inst: ItemInstance | null | undefined) => {
    if (!inst) return;
    const def = registry.items.get(inst.itemId);
    if (def && (def.kind === 'equipment' || def.kind === 'tool')) {
      inst.equipDomain = inst.equipDomain ?? getItemEquipDomain(def, registry);
    }
  };

  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    ch.carriedGold = Number.isFinite(ch.carriedGold) ? Math.max(0, Math.floor(ch.carriedGold)) : 0;
    ch.activeConsumables = Array.isArray(ch.activeConsumables)
      ? ch.activeConsumables.filter((b) => b && Number.isFinite(b.remainingTicks) && b.remainingTicks > 0)
      : [];
    ch.consumableCooldowns = ch.consumableCooldowns ?? {};
    ch.affixRerollCounts = ch.affixRerollCounts ?? {};
    ch.dailyQuestResetDay = Number.isFinite(ch.dailyQuestResetDay)
      ? Math.max(1, Math.floor(ch.dailyQuestResetDay!))
      : Math.max(1, state.world.inWorldDay);
    ch.dailyQuestLastEpochMs = Number.isFinite(ch.dailyQuestLastEpochMs)
      ? Math.max(0, ch.dailyQuestLastEpochMs!)
      : 0;

    // Backfill expandable carried inventory capacity (40..500)
    const safeInvMax = Number.isFinite(ch.maxInventorySlots)
      ? Math.max(BASE_INVENTORY_SLOTS, Math.min(MAX_INVENTORY_SLOTS, Math.floor(ch.maxInventorySlots!)))
      : BASE_INVENTORY_SLOTS;
    ch.maxInventorySlots = safeInvMax;
    const derivedInvUpgrades = Math.max(0, Math.floor((safeInvMax - BASE_INVENTORY_SLOTS) / 5));
    ch.inventoryUpgradesPurchased =
      typeof ch.inventoryUpgradesPurchased === 'number' &&
      Number.isFinite(ch.inventoryUpgradesPurchased) &&
      ch.inventoryUpgradesPurchased >= 0
        ? Math.max(Math.floor(ch.inventoryUpgradesPurchased), derivedInvUpgrades)
        : derivedInvUpgrades;

    // Backfill canonical equipDomain tags across carried bag, equipped gear, dual loadout maps, and Tool Belt
    for (const inst of ch.inventory) backfillItemDomain(inst);
    for (const inst of Object.values(ch.equipment)) backfillItemDomain(inst);
    if (ch.combatEquipment) {
      for (const inst of Object.values(ch.combatEquipment)) backfillItemDomain(inst);
    }
    if (ch.lifeskillEquipment) {
      for (const inst of Object.values(ch.lifeskillEquipment)) backfillItemDomain(inst);
    }
    for (const inst of Object.values(ch.toolBelt)) backfillItemDomain(inst);

    // Backfill character loadoutConfig + dual Combat / Lifeskill equipment tabs with strict domain isolation
    // Any legacy gear mismatched with the active domain is migrated safely to Shared Bank (zero item loss).
    let activeDomain: 'combat' | 'lifeskill' =
      ch.loadoutConfig?.activeDomain === 'lifeskill' ? 'lifeskill' : 'combat';
    if (!ch.loadoutConfig) {
      let lifeskillCount = 0;
      let combatCount = 0;
      for (const inst of Object.values(ch.equipment)) {
        if (!inst) continue;
        const dom = inst.equipDomain ?? getItemEquipDomain(registry.items.get(inst.itemId), registry);
        if (dom === 'lifeskill') lifeskillCount++;
        else combatCount++;
      }
      activeDomain = lifeskillCount > combatCount ? 'lifeskill' : 'combat';
    }

    const moveMismatchedToBank = (inst: ItemInstance) => {
      const bankTry = addItemToContainerWithCap({
        items: state.sharedBank.items,
        spec: {
          itemId: inst.itemId,
          tier: inst.tier,
          quantity: inst.quantity,
          durability: inst.durability,
          maxDurability: inst.maxDurability,
          enchantmentIds: inst.enchantmentIds,
          affixes: inst.affixes,
          affixRerollCount: inst.affixRerollCount,
          uniqueEffectId: inst.uniqueEffectId,
          upgradeLevel: inst.upgradeLevel,
          locked: inst.locked,
          isHeirloom: inst.isHeirloom,
          equipDomain: inst.equipDomain,
        },
        maxSlots: state.sharedBank.maxSlots,
        account,
        idPrefix: 'bank',
        registry,
      });
      if (bankTry.remainderQty > 0) {
        addItemToContainerWithCap({
          items: state.overflowStash,
          spec: {
            itemId: inst.itemId,
            tier: inst.tier,
            quantity: bankTry.remainderQty,
            durability: inst.durability,
            maxDurability: inst.maxDurability,
            enchantmentIds: inst.enchantmentIds,
            affixes: inst.affixes,
            affixRerollCount: inst.affixRerollCount,
            uniqueEffectId: inst.uniqueEffectId,
            upgradeLevel: inst.upgradeLevel,
            locked: inst.locked,
            isHeirloom: inst.isHeirloom,
            equipDomain: inst.equipDomain,
          },
          maxSlots: undefined,
          account,
          idPrefix: 'ovf',
          registry,
        });
      }
    };

    if (!ch.combatEquipment) {
      ch.combatEquipment = activeDomain === 'combat' ? { ...ch.equipment } : {};
    }
    if (!ch.lifeskillEquipment) {
      ch.lifeskillEquipment = activeDomain === 'lifeskill' ? { ...ch.equipment } : {};
    }

    // Enforce strict domain isolation on active ch.equipment:
    // Move mismatched legacy pieces into the opposite domain tab if empty, else Shared Bank (zero item loss).
    for (const [slot, inst] of Object.entries(ch.equipment)) {
      if (!inst) continue;
      const dom = inst.equipDomain ?? getItemEquipDomain(registry.items.get(inst.itemId), registry);
      if (dom !== 'universal' && dom !== activeDomain) {
        ch.equipment[slot] = null;
        const otherMap = dom === 'lifeskill' ? ch.lifeskillEquipment : ch.combatEquipment;
        if (!otherMap[slot]) {
          otherMap[slot] = inst;
        } else {
          moveMismatchedToBank(inst);
        }
      }
    }

    // Enforce strict domain isolation on stored tab maps as well
    for (const [slot, inst] of Object.entries(ch.combatEquipment)) {
      if (!inst) continue;
      const dom = inst.equipDomain ?? getItemEquipDomain(registry.items.get(inst.itemId), registry);
      if (dom !== 'universal' && dom !== 'combat') {
        ch.combatEquipment[slot] = null;
        if (!ch.lifeskillEquipment[slot]) {
          ch.lifeskillEquipment[slot] = inst;
        } else {
          moveMismatchedToBank(inst);
        }
      }
    }
    if (activeDomain === 'combat') {
      ch.combatEquipment = { ...ch.equipment };
    }

    for (const [slot, inst] of Object.entries(ch.lifeskillEquipment)) {
      if (!inst) continue;
      const dom = inst.equipDomain ?? getItemEquipDomain(registry.items.get(inst.itemId), registry);
      if (dom !== 'universal' && dom !== 'lifeskill') {
        ch.lifeskillEquipment[slot] = null;
        if (!ch.combatEquipment[slot]) {
          ch.combatEquipment[slot] = inst;
        } else {
          moveMismatchedToBank(inst);
        }
      }
    }
    if (activeDomain === 'lifeskill') {
      ch.lifeskillEquipment = { ...ch.equipment };
    }

    const combatSlotItemIds: Record<string, string | null> = {};
    const lifeskillSlotItemIds: Record<string, string | null> = {};
    const toolSlotItemIds: Record<string, string | null> = {};
    for (const [slot, inst] of Object.entries(ch.combatEquipment)) {
      combatSlotItemIds[slot] = inst?.itemId ?? null;
    }
    for (const [slot, inst] of Object.entries(ch.lifeskillEquipment)) {
      lifeskillSlotItemIds[slot] = inst?.itemId ?? null;
    }
    for (const [tSlot, tInst] of Object.entries(ch.toolBelt)) {
      toolSlotItemIds[tSlot] = tInst?.itemId ?? null;
    }
    ch.loadoutConfig = {
      activeDomain,
      combatSlotItemIds: ch.loadoutConfig?.combatSlotItemIds ?? combatSlotItemIds,
      lifeskillSlotItemIds: ch.loadoutConfig?.lifeskillSlotItemIds ?? lifeskillSlotItemIds,
      toolSlotItemIds: ch.loadoutConfig?.toolSlotItemIds ?? toolSlotItemIds,
      lastUpdatedTick: ch.loadoutConfig?.lastUpdatedTick ?? state.totalTicks,
    };

    // Preserve PAUSED_IN_PARTY if member belongs to a valid active combat/dungeon/raid/infinite party;
    // clear stale flags only if party no longer exists (post-Rebirth or corrupt).
    const inCombatParty =
      (validParty &&
        isCombatPartyMode(validParty.mode) &&
        activePartyMemberIds.has(ch.id) &&
        ch.id !== validParty.leaderId) ||
      leaderCombatPartyIds.has(ch.id);

    if (ch.partyPaused) {
      if (!inCombatParty) {
        // Stale flag — restore paused snapshot if present and clear lock
        if (ch.pausedPartySnapshot?.activeTask && ch.activeTask.kind === 'idle') {
          ch.activeTask = { ...ch.pausedPartySnapshot.activeTask };
        }
        ch.partyPaused = false;
        ch.pausedPartySnapshot = null;
      } else if (!ch.pausedPartySnapshot) {
        ch.pausedPartySnapshot = {
          partyId: validParty?.id ?? 'legacy_party',
          pausedAtTick: state.totalTicks,
          activeTask: { ...ch.activeTask },
        };
      }
    } else if (ch.pausedPartySnapshot && !inCombatParty) {
      ch.pausedPartySnapshot = null;
    }

    // Re-compact inventory so normalized unique items (e.g. mixed Epic+Rare Class Change Runes) merge into 1 canonical Rare stack
    compactStacksInPlace(ch.inventory, registry, account, 'inst');
  }

  for (const inst of state.sharedBank.items) backfillItemDomain(inst);
  for (const inst of state.overflowStash) backfillItemDomain(inst);
  for (const inst of account.heirloomVault.items) backfillItemDomain(inst);

  syncPartyMemberStatesInPlace(state);

  compactStacksInPlace(state.sharedBank.items, registry, account, 'bank');
  compactStacksInPlace(state.overflowStash, registry, account, 'ovf');
  return state;
}

export interface V110MigrationSubStep {
  readonly id: string;
  readonly part: 1 | 2 | 3 | 4 | 5 | 6;
  readonly apply: (state: SaveState, registry: ContentRegistry) => void;
}

function getMigrationItemTier(inst: ItemInstance, registry: ContentRegistry): number {
  const def = registry.items.get(inst.itemId);
  const mat = def?.materialId ? registry.materials.get(def.materialId) : undefined;
  return Math.max(1, Math.min(12, mat?.tierIndex ?? def?.tierIndex ?? 1));
}

function forEachItemInstanceInSave(
  state: SaveState,
  visitor: (inst: ItemInstance) => void
): void {
  const seen = new Set<ItemInstance>();
  const visit = (inst: ItemInstance | null | undefined) => {
    if (!inst || seen.has(inst)) return;
    seen.add(inst);
    visitor(inst);
  };

  for (const inst of state.sharedBank.items) visit(inst);
  for (const inst of state.overflowStash) visit(inst);
  for (const inst of state.account.heirloomVault?.items ?? []) visit(inst);
  for (const inst of state.account.heirloomSlots ?? []) visit(inst);

  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    for (const inst of ch.inventory) visit(inst);
    for (const inst of Object.values(ch.equipment ?? {})) visit(inst);
    for (const inst of Object.values(ch.combatEquipment ?? {})) visit(inst);
    for (const inst of Object.values(ch.lifeskillEquipment ?? {})) visit(inst);
    for (const inst of Object.values(ch.toolBelt ?? {})) visit(inst);
  }
}

/**
 * Modular, idempotent v1.1.0 migration sub-steps.
 * Part 1 registers WT name remapping, WT unlock bounds, orphaned socket quarantine, and version lock.
 * Later v1.1.0 parts (2..6) can append pure idempotent sub-steps here cleanly.
 */
export const V110_PART1_MIGRATION_STEPS: readonly V110MigrationSubStep[] = Object.freeze([
  {
    id: 'v110_part1_wt_name_remap',
    part: 1,
    apply: (state) => {
      if (state.account.profile?.title) {
        state.account.profile.title = remapLegacyWtNameInString(state.account.profile.title);
      }
      if (Array.isArray(state.account.partyPresets)) {
        for (const preset of state.account.partyPresets) {
          if (preset && typeof preset.name === 'string') {
            preset.name = remapLegacyWtNameInString(preset.name);
          }
        }
      }
      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        if (ch.activeTask?.label) {
          ch.activeTask.label = remapLegacyWtNameInString(ch.activeTask.label);
        }
        if (ch.combatState?.summaryLog) {
          for (const entry of ch.combatState.summaryLog) {
            if (entry && typeof entry.summary === 'string') {
              entry.summary = remapLegacyWtNameInString(entry.summary);
            }
          }
        }
      }
    },
  },
  {
    id: 'v110_part1_wt_unlock_bounds',
    part: 1,
    apply: (state) => {
      const acct = state.account;
      const activeWT = Number.isFinite(acct.activeWorldTier)
        ? Math.max(1, Math.min(10, Math.floor(acct.activeWorldTier)))
        : 1;
      const highestWT = Number.isFinite(acct.highestWorldTierUnlocked)
        ? Math.max(activeWT, Math.min(10, Math.floor(acct.highestWorldTierUnlocked)))
        : activeWT;
      acct.activeWorldTier = activeWT;
      acct.highestWorldTierUnlocked = highestWT;
      if (acct.stats) {
        acct.stats.highestWorldTierCleared = Math.max(
          highestWT,
          Number.isFinite(acct.stats.highestWorldTierCleared)
            ? Math.floor(acct.stats.highestWorldTierCleared)
            : 1
        );
      }
    },
  },
  {
    id: 'v110_part1_sanitize_orphaned_sockets',
    part: 1,
    apply: (state, registry) => {
      forEachItemInstanceInSave(state, (inst) => {
        sanitizeClampedItemInstanceInPlace(inst, {
          itemTier: getMigrationItemTier(inst, registry),
          quarantineRemovedSockets: true,
        });
      });
    },
  },
  {
    id: 'v110_part1_stamp_and_numeric_guards',
    part: 1,
    apply: (state) => {
      state.contentVersion = SAVE_MIGRATION_TARGET_VERSION;
      state.totalTicks = Number.isFinite(state.totalTicks) ? Math.max(0, Math.floor(state.totalTicks)) : 0;
      const acct = state.account;
      acct.accountLevel = Number.isFinite(acct.accountLevel) ? Math.max(1, Math.floor(acct.accountLevel)) : 1;
      acct.accountXp = Number.isFinite(acct.accountXp) ? Math.max(0, Math.floor(acct.accountXp)) : 0;
      acct.legacyPoints = Number.isFinite(acct.legacyPoints) ? Math.max(0, Math.floor(acct.legacyPoints)) : 0;
      acct.deepestInfiniteDungeonFloor = Number.isFinite(acct.deepestInfiniteDungeonFloor)
        ? Math.max(0, Math.floor(acct.deepestInfiniteDungeonFloor))
        : 0;
      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        ch.maxHp = Number.isFinite(ch.maxHp) ? Math.max(1, Math.floor(ch.maxHp)) : 100;
        ch.hp = Number.isFinite(ch.hp) ? Math.max(0, Math.min(ch.maxHp, Math.floor(ch.hp))) : ch.maxHp;
        ch.carriedGold = Number.isFinite(ch.carriedGold) ? Math.max(0, Math.floor(ch.carriedGold)) : 0;
        for (const sk of Object.values(ch.skills)) {
          if (!sk) continue;
          sk.level = Number.isFinite(sk.level) ? Math.max(1, Math.min(500, Math.floor(sk.level))) : 1;
          sk.xp = Number.isFinite(sk.xp) ? Math.max(0, sk.xp) : 0;
        }
      }
    },
  },
]);

export const V110_PART2_MIGRATION_STEPS: readonly V110MigrationSubStep[] = Object.freeze([
  {
    id: 'v110_part2_remap_retired_gear_and_ids',
    part: 2,
    apply: (state, registry) => {
      // Non-destructive item ID remap across Inventory, 12-slot Equipment, Combat/Lifeskill Loadouts,
      // Tool Belt, Shared Account Bank, Overflow Stash, and Heirloom Vault.
      forEachItemInstanceInSave(state, (inst) => {
        resolveItemInstanceInPlace(inst, registry);
      });

      // Remap retired recipe IDs in account discovery list
      if (Array.isArray(state.account.discoveredRecipeIds)) {
        state.account.discoveredRecipeIds = Array.from(
          new Set(state.account.discoveredRecipeIds.map((rid) => registry.resolveId(rid)))
        );
      }

      // Remap retired mastery IDs on account.masteryTracks cleanly (preserving highest level & summing XP)
      if (state.account.masteryTracks) {
        const remappedTracks: typeof state.account.masteryTracks = {};
        for (const [mId, progress] of Object.entries(state.account.masteryTracks)) {
          if (!progress) continue;
          const targetId = registry.resolveId(mId);
          const safeLevel = Number.isFinite(progress.level) ? Math.max(0, Math.floor(progress.level)) : 0;
          const safeXp = Number.isFinite(progress.xp) ? Math.max(0, progress.xp) : 0;
          const prev = remappedTracks[targetId];
          if (!prev) {
            remappedTracks[targetId] = { level: safeLevel, xp: safeXp };
          } else {
            remappedTracks[targetId] = {
              level: Math.max(prev.level, safeLevel),
              xp: prev.xp + safeXp,
            };
          }
        }
        state.account.masteryTracks = remappedTracks;
      }

      // Remap active task references per character cleanly
      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        if (ch.activeTask?.targetId) {
          ch.activeTask.targetId = registry.resolveId(ch.activeTask.targetId);
        }
        if (ch.activeTask?.actionSnapshot?.recipeId) {
          ch.activeTask.actionSnapshot.recipeId = registry.resolveId(
            ch.activeTask.actionSnapshot.recipeId
          );
        }
        if (ch.activeTask?.actionSnapshot?.masteryId) {
          ch.activeTask.actionSnapshot.masteryId = registry.resolveId(
            ch.activeTask.actionSnapshot.masteryId
          );
        }
      }
    },
  },
  {
    id: 'v110_part2_flag_legacy_clamped_items',
    part: 2,
    apply: (state, registry) => {
      forEachItemInstanceInSave(state, (inst) => {
        const def = registry.items.get(inst.itemId);
        if (!def || (def.kind !== 'equipment' && def.kind !== 'tool')) return;
        const itemTier = getMigrationItemTier(inst, registry);
        const exceeds = isItemExceedingAccountWtClamp({
          inst,
          account: state.account,
          itemTier,
        });
        if (exceeds) {
          inst.legacyClamped = true;
        }
      });
    },
  },
]);

export const V110_PART3_MIGRATION_STEPS: readonly V110MigrationSubStep[] = Object.freeze([
  {
    id: 'v110_part3_crafting_queue_migration',
    part: 3,
    apply: (state, registry) => {
      if (state.account.consumableMigrationApplied) {
        return;
      }

      let finishedActiveCrafts = 0;
      let recheckedQueuedCrafts = 0;
      let heldQueuedCrafts = 0;
      let resumedQueuedCrafts = 0;

      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;

        const queue = Array.isArray(ch.actionQueue) ? ch.actionQueue : [];
        const hasQueuedConsumableOrRetiredCraft = queue.some((entry) => {
          if (entry.kind !== 'craft') return false;
          const resolvedId = registry.resolveId(entry.targetId);
          if (resolvedId !== entry.targetId) return true;
          const rec = registry.recipes.get(resolvedId);
          const outDef = rec?.outputs[0] ? registry.items.get(rec.outputs[0].itemId) : undefined;
          return outDef?.kind === 'consumable';
        });

        // 1. If an active craft batch is already funded for a retired consumable recipe
        //    (or a consumable recipe while migrating queued consumable crafts),
        //    finish the funded batch cleanly and output the aliased new consumable.
        if (ch.activeTask?.kind === 'craft' && ch.activeTask.targetId) {
          const origTargetId = ch.activeTask.targetId;
          const resolvedRecipeId = registry.resolveId(origTargetId);
          const resolvedRecipe = registry.recipes.get(resolvedRecipeId);
          const outSpec = resolvedRecipe?.outputs[0];
          const outDef = outSpec ? registry.items.get(outSpec.itemId) : undefined;
          const isRetiredConsumableRecipe =
            origTargetId !== resolvedRecipeId && outDef?.kind === 'consumable';
          const isConsumableActiveWithQueue =
            outDef?.kind === 'consumable' && hasQueuedConsumableOrRetiredCraft;

          if (
            (isRetiredConsumableRecipe || isConsumableActiveWithQueue) &&
            ch.activeTask.inputsConsumedForCycle === true &&
            resolvedRecipe &&
            outSpec &&
            outDef
          ) {
            const outTier = getCanonicalRarityForItem(outDef.id, outDef.fixedRarity ?? 'common', outDef);
            const outQty = Math.max(1, outSpec.minQty);
            const isOverWt = isConsumableExceedingAccountWtGate(state.account, outDef);
            const maxInvSlots = getCharacterMaxInventorySlots(ch);
            const invRes = addItemToContainerWithCap({
              items: ch.inventory,
              spec: {
                itemId: outDef.id,
                tier: outTier,
                quantity: outQty,
              },
              maxSlots: maxInvSlots,
              account: state.account,
              idPrefix: 'inst',
              registry,
            });
            if (isOverWt && invRes.addedQty > 0) {
              for (const inst of ch.inventory) {
                if (inst.itemId === outDef.id && inst.tier === outTier) {
                  inst.legacyClamped = true;
                }
              }
            }
            if (invRes.remainderQty > 0) {
              // Legacy-clamped items cannot be deposited into Shared Bank -> route spillover to Overflow Stash
              const destList = isOverWt ? state.overflowStash : state.sharedBank.items;
              const destCap = isOverWt ? undefined : state.sharedBank.maxSlots;
              const destPrefix = isOverWt ? 'ovf' : 'bank';
              const spillRes = addItemToContainerWithCap({
                items: destList,
                spec: {
                  itemId: outDef.id,
                  tier: outTier,
                  quantity: invRes.remainderQty,
                },
                maxSlots: destCap,
                account: state.account,
                idPrefix: destPrefix,
                registry,
              });
              if (isOverWt) {
                for (const inst of destList) {
                  if (inst.itemId === outDef.id && inst.tier === outTier) {
                    inst.legacyClamped = true;
                  }
                }
              }
              if (spillRes.remainderQty > 0) {
                const instId = allocateInstanceId(
                  state.account,
                  `ovf_${outDef.id}_${outTier}`,
                  state.overflowStash
                );
                state.overflowStash.push({
                  instanceId: instId,
                  itemId: outDef.id,
                  tier: outTier,
                  quantity: spillRes.remainderQty,
                  ...(isOverWt ? { legacyClamped: true } : {}),
                });
              }
            }

            finishedActiveCrafts += 1;
            ch.activeTask = {
              kind: 'idle',
              progressTicks: 0,
              durationTicks: 0,
              cyclesCompleted: (ch.activeTask.cyclesCompleted ?? 0) + 1,
            };
          }
        }

        // 2. Re-check all subsequent queued craft entries against WT/catalyst/input gates
        //    on their aliased targets; hold failing entries in place (never drop/delete).
        for (let i = 0; i < queue.length; i++) {
          const entry = queue[i];
          if (!entry || entry.kind !== 'craft') continue;
          const origTargetId = entry.targetId;
          const resolvedRecipeId = registry.resolveId(origTargetId);
          entry.targetId = resolvedRecipeId;
          if (entry.stopCondition?.type === 'target_item_qty') {
            entry.stopCondition.itemId = registry.resolveId(entry.stopCondition.itemId);
          }

          const recipeDef = registry.recipes.get(resolvedRecipeId);
          const outDef = recipeDef?.outputs[0]
            ? registry.items.get(recipeDef.outputs[0].itemId)
            : undefined;
          const isConsumableEntry =
            origTargetId !== resolvedRecipeId || outDef?.kind === 'consumable';
          if (!isConsumableEntry) continue;

          recheckedQueuedCrafts += 1;
          if (!recipeDef) {
            entry.held = true;
            entry.heldReason = 'Recipe Retired';
            heldQueuedCrafts += 1;
            continue;
          }

          const blocking = getRecipeBlockingStatus(
            recipeDef,
            ch,
            state.account,
            registry,
            state.sharedBank.items,
            state.sharedBank.maxSlots
          );
          if (blocking.missingWorldTier) {
            entry.held = true;
            entry.heldReason =
              blocking.wtLockBadge ?? `Requires WT ${blocking.requiredWorldTier ?? 5}`;
            heldQueuedCrafts += 1;
          } else if (
            blocking.missingInputs ||
            blocking.missingCurrency ||
            blocking.missingLevel ||
            blocking.missingStation ||
            blocking.missingTool
          ) {
            entry.held = true;
            entry.heldReason = blocking.missingInputs
              ? 'Missing Catalyst'
              : (blocking.blockingReason ?? 'Requirements Not Met');
            heldQueuedCrafts += 1;
          } else {
            delete entry.held;
            delete entry.heldReason;
            resumedQueuedCrafts += 1;
          }
        }
      }

      if (finishedActiveCrafts > 0 || recheckedQueuedCrafts > 0) {
        const summaryLine = `Consumable migration: finished ${finishedActiveCrafts} active craft, re-checked ${recheckedQueuedCrafts} queued crafts (${heldQueuedCrafts} held, ${resumedQueuedCrafts} resumed)`;
        state.account.consumableMigrationSummary = summaryLine;
        const feed = Array.isArray(state.account.pendingActivityFeedEntries)
          ? state.account.pendingActivityFeedEntries
          : [];
        if (!feed.includes(summaryLine)) {
          feed.push(summaryLine);
        }
        state.account.pendingActivityFeedEntries = feed;
        state.account.consumableMigrationApplied = true;
      }
    },
  },
  {
    id: 'v110_part3_consumable_remap_and_wt_clamp',
    part: 3,
    apply: (state, registry) => {
      // Ensure every consumable across all 6 containers has canonical rarity and flags
      // legacyClamped=true if exceeding its Utility/Scroll WT gate.
      forEachItemInstanceInSave(state, (inst) => {
        resolveItemInstanceInPlace(inst, registry);
        const def = registry.items.get(inst.itemId);
        if (!def || def.kind !== 'consumable') return;
        inst.tier = getCanonicalRarityForItem(inst.itemId, inst.tier ?? 'common', def);
        if (isConsumableExceedingAccountWtGate(state.account, def)) {
          inst.legacyClamped = true;
        }
      });

      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        if (Array.isArray(ch.activeConsumables)) {
          for (const buff of ch.activeConsumables) {
            if (buff?.itemId) {
              buff.itemId = registry.resolveId(buff.itemId);
            }
          }
        }
        compactStacksInPlace(ch.inventory, registry, state.account, 'inst');
      }
      compactStacksInPlace(state.sharedBank.items, registry, state.account, 'bank');
      compactStacksInPlace(state.overflowStash, registry, state.account, 'ovf');
    },
  },
]);

export const V110_PART4_MIGRATION_STEPS: readonly V110MigrationSubStep[] = Object.freeze([
  {
    id: 'v110_part4_talents_init_and_sanitize',
    part: 4,
    apply: (state, registry) => {
      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        sanitizeCharacterTalentsInPlace(ch, registry);
      }
    },
  },
]);

export const V110_PART6_MIGRATION_STEPS: readonly V110MigrationSubStep[] = Object.freeze([
  {
    id: 'v110_part6_remap_retired_enemies',
    part: 6,
    apply: (state, registry) => {
      const resolveEnemyId = (id: string): string => {
        const viaRegistry = registry.resolveId(id);
        if (viaRegistry !== id) return viaRegistry;
        return resolveEnemyAlias(id);
      };

      const codex = state.account.codex;
      if (codex) {
        if (codex.killCounts) {
          const merged: Record<string, number> = {};
          for (const [enemyId, rawCount] of Object.entries(codex.killCounts)) {
            const count = Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount)) : 0;
            const targetId = resolveEnemyId(enemyId);
            merged[targetId] = (merged[targetId] ?? 0) + count;
          }
          codex.killCounts = merged;
        }
        if (Array.isArray(codex.discoveredIds)) {
          codex.discoveredIds = Array.from(new Set(codex.discoveredIds.map(resolveEnemyId)));
        }
        if (Array.isArray(codex.unreadIds)) {
          codex.unreadIds = Array.from(new Set(codex.unreadIds.map(resolveEnemyId)));
        }
        if (Array.isArray(codex.pinnedIds)) {
          codex.pinnedIds = Array.from(new Set(codex.pinnedIds.map(resolveEnemyId)));
        }
      }

      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        if (ch.combatState?.enemyId) {
          ch.combatState.enemyId = resolveEnemyId(ch.combatState.enemyId);
        }
        if (ch.activeTask?.kind === 'combat' && ch.activeTask.targetId) {
          ch.activeTask.targetId = resolveEnemyId(ch.activeTask.targetId);
        }
      }
    },
  },
  {
    id: 'v110_part6_retroactive_class_trials',
    part: 6,
    apply: (state) => {
      for (const ch of Object.values(state.characters)) {
        if (!ch) continue;
        applyRetroactiveClassTrialGrantsInPlace(ch);
      }
    },
  },
  {
    id: 'v110_part6_final_110_stamp',
    part: 6,
    apply: (state) => {
      state.contentVersion = CURRENT_CONTENT_VERSION;
      state.migrationSchemaVersion = CURRENT_CONTENT_VERSION;
    },
  },
]);

export function runV110MigrationPipelineInPlace(
  state: SaveState,
  registry: ContentRegistry = contentRegistry,
  extraSteps: readonly V110MigrationSubStep[] = []
): SaveState {
  // Part 1 WT remap & unlock bounds first so Parts 2 & 3 see canonical highestWorldTierUnlocked
  V110_PART1_MIGRATION_STEPS[0].apply(state, registry);
  V110_PART1_MIGRATION_STEPS[1].apply(state, registry);
  // Part 3 crafting queue migration runs BEFORE Part 2 rewrites activeTask.targetId
  V110_PART3_MIGRATION_STEPS[0].apply(state, registry);
  // Part 2 non-destructive retired gear remap & legacyClamped flagging
  for (let i = 0; i < V110_PART2_MIGRATION_STEPS.length; i++) {
    V110_PART2_MIGRATION_STEPS[i].apply(state, registry);
  }
  // Part 3 consumable canonical rarity, WT-gate legacyClamped tagging, and stack compaction
  V110_PART3_MIGRATION_STEPS[1].apply(state, registry);
  // Part 4 Lv500 3-Tree Talents backfill & sanitization (idempotent, preserves Rebirth Blueprints)
  for (let i = 0; i < V110_PART4_MIGRATION_STEPS.length; i++) {
    V110_PART4_MIGRATION_STEPS[i].apply(state, registry);
  }
  // Part 1 orphaned socket sanitization (now operating on remapped active item definitions) & version/numeric guards
  for (let i = 2; i < V110_PART1_MIGRATION_STEPS.length; i++) {
    V110_PART1_MIGRATION_STEPS[i].apply(state, registry);
  }
  // Part 6 final enemy remap, retroactive Class Trials, and migrationSchemaVersion === '1.1.0' stamp
  for (let i = 0; i < V110_PART6_MIGRATION_STEPS.length; i++) {
    V110_PART6_MIGRATION_STEPS[i].apply(state, registry);
  }
  for (let i = 0; i < extraSteps.length; i++) {
    extraSteps[i].apply(state, registry);
  }
  // v1.2.0 Flex cross-class ability slot sanitization (idempotent)
  const raceSigIds = new Set(registry.races.all().map((r) => r.signatureAbilityId));
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    if (
      ch.flexAbilityId &&
      (!registry.abilities.get(ch.flexAbilityId) ||
        raceSigIds.has(ch.flexAbilityId) ||
        ch.slottedAbilityIds.includes(ch.flexAbilityId))
    ) {
      ch.flexAbilityId = null;
    }
  }
  if (state.account.goldTelemetry) {
    const gt = state.account.goldTelemetry;
    gt.windowStartTick = Number.isFinite(gt.windowStartTick) ? Math.max(0, gt.windowStartTick) : 0;
    gt.grossGoldEarned = Number.isFinite(gt.grossGoldEarned) ? Math.max(0, gt.grossGoldEarned) : 0;
    gt.vendorTaxPaid = Number.isFinite(gt.vendorTaxPaid) ? Math.max(0, gt.vendorTaxPaid) : 0;
    gt.repairWearGold = Number.isFinite(gt.repairWearGold) ? Math.max(0, gt.repairWearGold) : 0;
    gt.consumableBurnGold = Number.isFinite(gt.consumableBurnGold)
      ? Math.max(0, gt.consumableBurnGold)
      : 0;
  }
  // v1.3.0 Subclass swap cooldown & Infinite Dungeon checkpoint sanitization (idempotent)
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    if (
      ch.subclassSwapCooldownUntilTick !== undefined &&
      (!Number.isFinite(ch.subclassSwapCooldownUntilTick) || ch.subclassSwapCooldownUntilTick < 0)
    ) {
      ch.subclassSwapCooldownUntilTick = 0;
    }
  }
  if (Array.isArray(state.account.infiniteCheckpointsUnlocked)) {
    const validCps = new Set<number>();
    for (const f of state.account.infiniteCheckpointsUnlocked) {
      if (Number.isFinite(f) && f >= 25 && f % 25 === 0) {
        validCps.add(Math.floor(f));
      }
    }
    state.account.infiniteCheckpointsUnlocked = Array.from(validCps).sort((a, b) => a - b);
  }
  // v1.4.0 Ascension mutators, cosmetic titles & skill mutations sanitization (idempotent)
  if (state.account.activeAscensionMutators !== undefined) {
    state.account.activeAscensionMutators = normalizeActiveMutators(
      state.account.activeAscensionMutators
    );
  }
  if (Array.isArray(state.account.unlockedAscensionTitles)) {
    state.account.unlockedAscensionTitles = Array.from(
      new Set(
        state.account.unlockedAscensionTitles.filter(
          (t): t is string => typeof t === 'string' && t.trim().length > 0
        )
      )
    );
  }
  for (const ch of Object.values(state.characters)) {
    if (!ch || ch.skillMutations === undefined) continue;
    const cleaned = sanitizeCharacterSkillMutations(ch.skillMutations);
    if (Object.keys(cleaned).length > 0) {
      ch.skillMutations = cleaned;
    } else {
      delete ch.skillMutations;
    }
  }
  // v1.4.1 Normalize active combat ability bars to 8 slots across characters, presets & Blueprints (idempotent)
  const padBarTo8 = (rawBar: (string | null)[] | undefined): (string | null)[] => {
    const out: (string | null)[] = [];
    for (let i = 0; i < MAX_SLOTTED_ABILITIES; i++) {
      const abId = Array.isArray(rawBar) ? (rawBar[i] ?? null) : null;
      out.push(abId && registry.abilities.get(abId) ? abId : null);
    }
    return out;
  };
  for (const ch of Object.values(state.characters)) {
    if (!ch) continue;
    ch.slottedAbilityIds = padBarTo8(ch.slottedAbilityIds);
  }
  if (Array.isArray(state.account.partyPresets)) {
    for (const preset of state.account.partyPresets) {
      if (!preset.memberSnapshots) continue;
      for (const snap of Object.values(preset.memberSnapshots)) {
        if (snap && Array.isArray(snap.slottedAbilityIds)) {
          snap.slottedAbilityIds = padBarTo8(snap.slottedAbilityIds);
        }
      }
    }
  }
  if (state.account.rebirthAccountBlueprint?.characterLoadouts) {
    for (const snap of Object.values(state.account.rebirthAccountBlueprint.characterLoadouts)) {
      if (snap && Array.isArray(snap.slottedAbilityIds)) {
        snap.slottedAbilityIds = padBarTo8(snap.slottedAbilityIds);
      }
    }
  }
  return state;
}

export function migrate_v0_9_2_to_v1_0_0(
  raw: Record<string, unknown>,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const base = migrateV1ToV2(raw, registry);
  normalizeV100SaveInPlace(base, registry);
  return runV110MigrationPipelineInPlace(base, registry);
}

export function migrate_v1_0_x_to_v1_0_2(
  raw: Record<string, unknown>,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const base = migrateV1ToV2(raw, registry);
  normalizeV100SaveInPlace(base, registry);
  return runV110MigrationPipelineInPlace(base, registry);
}

export function migrate_v1_0_2_to_v1_0_3(
  raw: Record<string, unknown>,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const base = migrateV1ToV2(raw, registry);
  normalizeV100SaveInPlace(base, registry);
  return runV110MigrationPipelineInPlace(base, registry);
}

export function migrate_v1_0_3_to_v1_1_0(
  raw: Record<string, unknown>,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const base = migrateV1ToV2(raw, registry);
  normalizeV100SaveInPlace(base, registry);
  return runV110MigrationPipelineInPlace(base, registry);
}

export function migrateV1ToV2(
  raw: Record<string, unknown>,
  registry: ContentRegistry = contentRegistry
): SaveState {
  const clone = JSON.parse(JSON.stringify(raw)) as SaveState;
  const fallback = createInitialSaveState({ seed: 20261215, skipFirstRunModal: true });

  clone.schemaVersion = CURRENT_SCHEMA_VERSION;
  clone.contentVersion = CURRENT_CONTENT_VERSION;
  clone.saveId = typeof clone.saveId === 'string' && clone.saveId ? clone.saveId : fallback.saveId;
  clone.totalTicks = Number.isFinite(clone.totalTicks) ? Math.max(0, clone.totalTicks) : 0;
  clone.lastSavedAtEpochMs = Number.isFinite(clone.lastSavedAtEpochMs)
    ? Math.max(0, clone.lastSavedAtEpochMs)
    : 0;
  clone.activeDialogue = clone.activeDialogue ?? null;

  const mergedLoreIds = Array.from(
    new Set([
      ...(clone.account?.discoveredLoreIds ?? []),
      ...(clone.account?.codex?.discoveredIds ?? []),
      ...fallback.account.discoveredLoreIds,
    ])
  );
  clone.account = {
    ...fallback.account,
    ...(clone.account ?? {}),
    hasCompletedFirstRunCreation:
      clone.account?.hasCompletedFirstRunCreation ?? true,
    unlockedClassIds: Array.from(
      new Set([...(clone.account?.unlockedClassIds ?? []), ...STARTER_CLASS_IDS])
    ),
    workshopStations: clone.account?.workshopStations ?? {},
    discoveredLoreIds: mergedLoreIds,
    codex: {
      discoveredIds: mergedLoreIds,
      unreadIds: Array.isArray(clone.account?.codex?.unreadIds)
        ? clone.account.codex.unreadIds
        : [],
      killCounts: clone.account?.codex?.killCounts ?? {},
      pinnedIds: Array.isArray(clone.account?.codex?.pinnedIds)
        ? clone.account.codex.pinnedIds
        : [],
    },
    masteryTracks: clone.account?.masteryTracks ?? {},
    legacyUpgrades: clone.account?.legacyUpgrades ?? {},
    currencies: {
      gold: clone.account?.currencies?.gold ?? 0,
      resonance: clone.account?.currencies?.resonance ?? 0,
      relic_shards: clone.account?.currencies?.relic_shards ?? 0,
    },
    activeWorldTier: Math.max(1, Math.min(10, clone.account?.activeWorldTier ?? 1)),
    highestWorldTierUnlocked: Math.max(
      1,
      Math.min(
        10,
        Math.max(
          clone.account?.highestWorldTierUnlocked ?? 1,
          clone.account?.activeWorldTier ?? 1
        )
      )
    ),
    deepestInfiniteDungeonFloor: Math.max(0, clone.account?.deepestInfiniteDungeonFloor ?? 0),
    eventState: {
      activeEventIds: Array.isArray(clone.account?.eventState?.activeEventIds)
        ? clone.account.eventState.activeEventIds
        : [],
      lastSyncedInWorldDay: clone.account?.eventState?.lastSyncedInWorldDay ?? 1,
      lastDeviceMonth: clone.account?.eventState?.lastDeviceMonth,
      lastDeviceDay: clone.account?.eventState?.lastDeviceDay,
    },
    lastDuelResult: clone.account?.lastDuelResult ?? null,
    nextCombatLogSeq: clone.account?.nextCombatLogSeq ?? 0,
    stats: {
      ...createEmptyAccountStats(),
      totalTicksPlayed: clone.totalTicks,
      totalEnemiesDefeated: Object.values(clone.account?.codex?.killCounts ?? {}).reduce(
        (sum, n) => sum + (Number.isFinite(n) ? n : 0),
        0
      ),
      highestWorldTierCleared: Math.max(
        1,
        Math.min(10, clone.account?.highestWorldTierUnlocked ?? 1)
      ),
      ...(clone.account?.stats ?? {}),
    },
  };

  const existingFrontier =
    clone.world?.generatedFrontierRegions &&
    typeof clone.world.generatedFrontierRegions === 'object' &&
    !Array.isArray(clone.world.generatedFrontierRegions)
      ? clone.world.generatedFrontierRegions
      : {};
  const mergedRegionStates: SaveState['world']['anchorRegionStates'] = {
    ...fallback.world.anchorRegionStates,
    ...(clone.world?.anchorRegionStates ?? {}),
  };
  for (const [fid, fReg] of Object.entries(existingFrontier)) {
    if (fReg && !mergedRegionStates[fid]) {
      mergedRegionStates[fid] = fReg.defaultDynamicState ?? 'contested';
    }
  }

  clone.world = {
    ...fallback.world,
    ...(clone.world ?? {}),
    storyFlags: clone.world?.storyFlags ?? {},
    anchorRegionStates: mergedRegionStates,
    generatedFrontierRegions: existingFrontier,
    frontierExpansionCount:
      typeof clone.world?.frontierExpansionCount === 'number' &&
      Number.isFinite(clone.world.frontierExpansionCount)
        ? Math.max(0, clone.world.frontierExpansionCount)
        : Object.keys(existingFrontier).length,
    frontierUnlocked: Boolean(
      clone.world?.frontierUnlocked ||
        clone.world?.storyFlags?.beyond_the_pale_complete ||
        clone.world?.storyFlags?.anchor_spine_complete ||
        Object.keys(existingFrontier).length > 0
    ),
    discoveredRegionIds: Array.isArray(clone.world?.discoveredRegionIds)
      ? Array.from(
          new Set([
            'oakhaven_reach',
            ...clone.world.discoveredRegionIds,
            ...Object.keys(existingFrontier),
          ])
        )
      : Array.from(new Set(['oakhaven_reach', ...Object.keys(existingFrontier)])),
  };

  clone.settings = {
    ...fallback.settings,
    ...(clone.settings ?? {}),
    autoCastEnabled: clone.settings?.autoCastEnabled ?? false,
    autoCheckUpdates: clone.settings?.autoCheckUpdates ?? true,
    devCheats: { ...(clone.settings?.devCheats ?? {}) },
    simSpeedMultiplier: Math.max(
      1,
      Math.min(20, Math.round(clone.settings?.simSpeedMultiplier ?? 1))
    ),
    dismissedTipIds: Array.isArray(clone.settings?.dismissedTipIds)
      ? clone.settings.dismissedTipIds
      : [],
    notifications: {
      ...fallback.settings.notifications,
      ...(clone.settings?.notifications ?? {}),
    },
  };

  if (Array.isArray(clone.account.discoveredRecipeIds)) {
    clone.account.discoveredRecipeIds = Array.from(
      new Set(clone.account.discoveredRecipeIds.map((rid) => registry.resolveId(rid)))
    );
  }

  clone.sharedBank = {
    maxSlots: clone.sharedBank?.maxSlots ?? 40,
    tabs: clone.sharedBank?.tabs?.length ? clone.sharedBank.tabs : ['General', 'Materials', 'Gear'],
    items: Array.isArray(clone.sharedBank?.items) ? clone.sharedBank.items : [],
  };
  clone.overflowStash = Array.isArray(clone.overflowStash) ? clone.overflowStash : [];

  for (const inst of clone.sharedBank.items) {
    resolveItemInstanceInPlace(inst, registry);
  }
  for (const inst of clone.overflowStash) {
    resolveItemInstanceInPlace(inst, registry);
  }

  compactStacksInPlace(clone.sharedBank.items, registry, clone.account, 'bank');
  compactStacksInPlace(clone.overflowStash, registry, clone.account, 'ovf');

  let maxLogSeq = clone.account.nextCombatLogSeq ?? 0;
  let spilledDuringMigration = false;
  for (const ch of Object.values(clone.characters)) {
    if (!ch) continue;
    // Resolve deprecated 'combat' skill alias if present in pre-M2 snapshots
    if (ch.skills && 'combat' in ch.skills && !ch.skills.attack) {
      ch.skills.attack = ch.skills.combat;
    }
    if (ch.skills && 'combat' in ch.skills) {
      delete ch.skills.combat;
    }
    for (const sk of registry.skills.all()) {
      if (!ch.skills[sk.id]) {
        ch.skills[sk.id] = { level: 1, xp: 0 };
      } else {
        ch.skills[sk.id].level = Math.max(1, Math.min(500, Math.floor(ch.skills[sk.id].level || 1)));
      }
    }
    ch.classLevels = ch.classLevels ?? { [ch.classId]: { level: 1, xp: 0 } };
    if (!ch.classLevels[ch.classId]) {
      ch.classLevels[ch.classId] = { level: 1, xp: 0 };
    }
    for (const cid of Object.keys(ch.classLevels)) {
      const rec = ch.classLevels[cid];
      if (rec) {
        rec.level = Math.max(1, Math.min(500, Math.floor(rec.level || 1)));
      }
    }
    ch.factionReputation = {
      ...fallback.characters.char_primary.factionReputation,
      ...(ch.factionReputation ?? {}),
    };
    ch.factionTokens = {
      ...fallback.characters.char_primary.factionTokens,
      ...(ch.factionTokens ?? {}),
    };
    ch.npcStanding = ch.npcStanding ?? {};
    ch.activeQuests = ch.activeQuests ?? {};
    ch.completedQuestIds = ch.completedQuestIds ?? [];
    ch.failedQuestIds = ch.failedQuestIds ?? [];
    ch.equipment = ch.equipment ?? {};
    ch.toolBelt = ch.toolBelt ?? {};
    ch.inventory = Array.isArray(ch.inventory) ? ch.inventory : [];

    // Safe 0.6.0 -> 0.7.0 10-slot to 12-slot Equipment Migration (ZERO item loss)
    const legacySlotPairs: [string, string][] = [
      ['weapon', 'main_hand'],
      ['offhand', 'off_hand'],
      ['ring', 'ring_1'],
      ['amulet', 'necklace'],
      ['talisman', 'belt'],
      ['hands', 'belt'],
    ];
    for (const [oldSlot, newSlot] of legacySlotPairs) {
      const oldInst = ch.equipment[oldSlot];
      if (oldInst !== undefined) {
        delete ch.equipment[oldSlot];
        if (oldInst) {
          resolveItemInstanceInPlace(oldInst, registry);
          // Prefer item's canonical equipSlot if registered, else newSlot
          const def = registry.items.get(oldInst.itemId);
          const preferred = def?.equipSlot ?? newSlot;
          if (!ch.equipment[preferred]) {
            ch.equipment[preferred] = oldInst;
          } else if (preferred === 'ring_1' && !ch.equipment.ring_2) {
            ch.equipment.ring_2 = oldInst;
          } else if (preferred === 'earring_1' && !ch.equipment.earring_2) {
            ch.equipment.earring_2 = oldInst;
          } else {
            // Safely return to inventory (will spill to bank/overflow below if > 40)
            ch.inventory.push(oldInst);
          }
        }
      }
    }

    // Safe 0.8.0 -> 0.9.0 Item Alias Resolution across inventory, equipment, and toolBelt
    for (const inst of ch.inventory) {
      resolveItemInstanceInPlace(inst, registry);
    }
    for (const slotKey of Object.keys(ch.equipment)) {
      const eqInst = ch.equipment[slotKey];
      if (eqInst) {
        resolveItemInstanceInPlace(eqInst, registry);
      }
    }
    for (const beltKey of Object.keys(ch.toolBelt)) {
      const beltInst = ch.toolBelt[beltKey];
      if (beltInst) {
        resolveItemInstanceInPlace(beltInst, registry);
      }
    }

    // Safe 0.8.0 -> 0.9.0 13-slot -> 12-slot Migration: relocate legacy `equipment.tool` to Tool Belt / Inventory (ZERO item loss)
    if ('tool' in ch.equipment) {
      const legacyTool = ch.equipment.tool;
      delete ch.equipment.tool;
      if (legacyTool) {
        resolveItemInstanceInPlace(legacyTool, registry);
        const toolDef = registry.tools.all().find((t) => t.itemId === legacyTool.itemId);
        if (toolDef) {
          const existingBelt = ch.toolBelt[toolDef.toolType];
          if (!existingBelt) {
            ch.toolBelt[toolDef.toolType] = legacyTool;
          } else {
            const existingDef = registry.tools.all().find((t) => t.itemId === existingBelt.itemId);
            const existingTier = existingDef?.tier ?? 0;
            if (toolDef.tier > existingTier) {
              ch.toolBelt[toolDef.toolType] = legacyTool;
              ch.inventory.push(existingBelt);
            } else {
              ch.inventory.push(legacyTool);
            }
          }
        } else {
          ch.inventory.push(legacyTool);
        }
      }
    }

    ch.actionQueue = ch.actionQueue ?? [];
    ch.passiveSlots = ch.passiveSlots ?? fallback.characters.char_primary.passiveSlots;
    ch.unlockedPassiveIds = Array.isArray(ch.unlockedPassiveIds) ? ch.unlockedPassiveIds : [];

    // Preserve any pre-patch actively assigned passive slot/activity so players never lose running automation
    for (const slot of ch.passiveSlots) {
      if (slot.passiveId) {
        slot.unlocked = true;
        if (!ch.unlockedPassiveIds.includes(slot.passiveId)) {
          ch.unlockedPassiveIds.push(slot.passiveId);
        }
      }
    }
    // Auto-grant earned passive slots and activities from existing total skill levels, class levels, and completed quests
    syncLegacyPassiveSlotsInPlace(ch, clone.account);
    syncEarnedPassiveUnlocksInPlace(ch, clone.world, registry, undefined, clone.account);

    // v0.8.0: Default combat auto-cast mode to manual unless explicitly configured
    if (
      ch.combatAutoCastMode !== 'manual' &&
      ch.combatAutoCastMode !== 'basic' &&
      ch.combatAutoCastMode !== 'full'
    ) {
      ch.combatAutoCastMode = 'manual';
    }

    // v0.8.0: Ensure per-character lifetime stats exist
    ch.stats = {
      ...createEmptyCharacterStats(),
      questsCompleted: ch.completedQuestIds.length,
      ...(ch.stats ?? {}),
    };

    // Auto-compact legacy unstacked inventory bloat (e.g. 3,209+ identical gear stacks)
    compactStacksInPlace(ch.inventory, registry, clone.account, 'inst');

    // Enforce per-character Carried Inventory cap (40..500) on migration with zero item loss (Bank -> Overflow Stash)
    const charMaxInvSlots = getCharacterMaxInventorySlots(ch);
    if (ch.inventory.length > charMaxInvSlots) {
      const excess = ch.inventory.splice(charMaxInvSlots);
      for (const extra of excess) {
        const bankTry = addItemToContainerWithCap({
          items: clone.sharedBank.items,
          spec: {
            itemId: extra.itemId,
            tier: extra.tier,
            quantity: extra.quantity,
            durability: extra.durability,
            maxDurability: extra.maxDurability,
            enchantmentIds: extra.enchantmentIds,
            uniqueEffectId: extra.uniqueEffectId,
            upgradeLevel: extra.upgradeLevel,
            locked: extra.locked,
          },
          maxSlots: clone.sharedBank.maxSlots,
          account: clone.account,
          idPrefix: 'bank',
          registry,
        });
        if (bankTry.remainderQty > 0) {
          addItemToContainerWithCap({
            items: clone.overflowStash,
            spec: {
              itemId: extra.itemId,
              tier: extra.tier,
              quantity: bankTry.remainderQty,
              durability: extra.durability,
              maxDurability: extra.maxDurability,
              enchantmentIds: extra.enchantmentIds,
              uniqueEffectId: extra.uniqueEffectId,
              upgradeLevel: extra.upgradeLevel,
              locked: extra.locked,
            },
            maxSlots: undefined,
            account: clone.account,
            idPrefix: 'ovf',
            registry,
          });
          spilledDuringMigration = true;
        }
      }
    }

    const rawTargetId = ch.activeTask?.targetId;
    const isPendingConsumableCraftMigration =
      !clone.account.consumableMigrationApplied &&
      ch.activeTask?.kind === 'craft' &&
      ch.activeTask.inputsConsumedForCycle === true &&
      typeof rawTargetId === 'string' &&
      rawTargetId.length > 0 &&
      registry.resolveId(rawTargetId) !== rawTargetId;
    if (typeof rawTargetId === 'string' && rawTargetId.length > 0 && !isPendingConsumableCraftMigration) {
      ch.activeTask.targetId = registry.resolveId(rawTargetId);
    }
    if (ch.activeTask?.actionSnapshot?.recipeId && !isPendingConsumableCraftMigration) {
      ch.activeTask.actionSnapshot.recipeId = registry.resolveId(
        ch.activeTask.actionSnapshot.recipeId
      );
      ch.activeTask.actionSnapshot.actionId = ch.activeTask.actionSnapshot.recipeId;
    }
    // v0.9.0 Part 0 fix: clear stale combatState whenever active task is non-combat
    if (
      ch.activeTask &&
      ch.activeTask.kind !== 'combat' &&
      ch.activeTask.kind !== 'dungeon' &&
      ch.combatState
    ) {
      ch.combatState = undefined;
    }
    if (ch.combatState) {
      ch.combatState.usedOncePerCombatAbilityIds =
        ch.combatState.usedOncePerCombatAbilityIds ?? [];
      ch.combatState.summaryLog = dedupeCombatLogInline(ch.combatState.summaryLog ?? []);
      maxLogSeq = Math.max(
        maxLogSeq,
        ch.combatState.nextLogSeq ?? 0,
        ch.combatState.summaryLog.length
      );
      ch.combatState.nextLogSeq = maxLogSeq;
    }
  }
  clone.account.nextCombatLogSeq = maxLogSeq;
  if (spilledDuringMigration || clone.overflowStash.length > 0) {
    clone.account.needsOverflowResolutionModal =
      clone.account.needsOverflowResolutionModal ?? spilledDuringMigration;
  }

  return clone;
}

export function migrateSaveState(
  raw: unknown,
  registry: ContentRegistry = contentRegistry
): MigrationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Save payload is not a valid object.' };
  }
  const obj = raw as Record<string, unknown>;
  const version = obj.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'Invalid or missing schemaVersion.' };
  }
  if (version > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Incompatible future schemaVersion v${version} (supported max v${CURRENT_SCHEMA_VERSION}).`,
    };
  }
  if (
    !obj.characters ||
    typeof obj.characters !== 'object' ||
    typeof obj.activeCharacterId !== 'string' ||
    !(obj.activeCharacterId in (obj.characters as Record<string, unknown>))
  ) {
    return { ok: false, error: 'Save payload is missing active character records.' };
  }
  if (
    !Array.isArray(obj.rngState) ||
    obj.rngState.length !== 4 ||
    obj.rngState.some((n) => typeof n !== 'number' || !Number.isFinite(n))
  ) {
    return { ok: false, error: 'Save payload has invalid PRNG state tuple.' };
  }

  let current = obj;
  if (version === 1) {
    const upgraded = migrate_v1_0_3_to_v1_1_0(current, registry);
    return { ok: true, state: upgraded, migratedFromVersion: 1 };
  }

  // v2 -> v1.1.0 lossless migration & normalization pass
  const normalized = migrate_v1_0_3_to_v1_1_0(current, registry);
  return { ok: true, state: normalized, migratedFromVersion: version };
}

const B64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 0x3f];
    out += B64_ALPHABET[(triplet >> 12) & 0x3f];
    out += i + 1 < bytes.length ? B64_ALPHABET[(triplet >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? B64_ALPHABET[triplet & 0x3f] : '=';
  }
  return out;
}

function base64ToUtf8(b64: string): string | null {
  const clean = b64.trim();
  if (!clean || clean.length % 4 !== 0) return null;
  const rev = new Map<string, number>();
  for (let i = 0; i < B64_ALPHABET.length; i++) {
    rev.set(B64_ALPHABET[i], i);
  }

  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = rev.get(clean[i]);
    const c1 = rev.get(clean[i + 1]);
    const p2 = clean[i + 2];
    const p3 = clean[i + 3];
    if (c0 === undefined || c1 === undefined) return null;
    const c2 = p2 === '=' ? 0 : rev.get(p2);
    const c3 = p3 === '=' ? 0 : rev.get(p3);
    if (c2 === undefined || c3 === undefined) return null;
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes.push((triplet >> 16) & 0xff);
    if (p2 !== '=') bytes.push((triplet >> 8) & 0xff);
    if (p3 !== '=') bytes.push(triplet & 0xff);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

export const EXPORT_PREFIX = 'RW1';

export function exportSaveToString(state: SaveState): string {
  const json = JSON.stringify(state);
  const checksum = fnv1aHex(json);
  const payload = utf8ToBase64(json);
  return `${EXPORT_PREFIX}:${checksum}:${payload}`;
}

export function importSaveFromString(
  rawToken: string,
  registry: ContentRegistry = contentRegistry
): ImportSaveResult {
  const trimmed = rawToken.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 3 || parts[0] !== EXPORT_PREFIX) {
    return { ok: false, error: 'Unrecognized save format. Expected RW1:<checksum>:<payload>.' };
  }
  const [, expectedChecksum, b64] = parts;
  if (!/^[0-9a-f]{8}$/i.test(expectedChecksum)) {
    return { ok: false, error: 'Malformed export checksum.' };
  }
  const json = base64ToUtf8(b64);
  if (!json) {
    return { ok: false, error: 'Corrupted base64 save payload.' };
  }
  const actualChecksum = fnv1aHex(json);
  if (actualChecksum.toLowerCase() !== expectedChecksum.toLowerCase()) {
    return {
      ok: false,
      error: `Checksum mismatch (expected ${expectedChecksum}, got ${actualChecksum}). Save may be tampered or truncated.`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Save JSON failed to parse.' };
  }
  return migrateSaveState(parsed, registry);
}
