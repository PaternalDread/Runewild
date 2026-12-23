import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  AccountState,
  BulkActionFilter,
  BulkItemCategory,
  CharacterState,
  ContentId,
  EquipDomain,
  EquipSlotId,
  ItemAffixRoll,
  ItemDef,
  ItemInstance,
  ItemTierId,
  SaveState,
  ShopDef,
  SimEvent,
} from '../types/schema';
import { getTierRank } from './itemTiers';
import { getCanonicalRarityForItem } from './v100Formulas';

export const BASE_INVENTORY_SLOTS = 40;
export const MAX_INVENTORY_SLOTS = 500;
export const STACKABLE_MAX_STACK = Number.MAX_SAFE_INTEGER;
export const GEAR_MAX_STACK = 20;

export function getCharacterMaxInventorySlots(
  character?: Pick<CharacterState, 'maxInventorySlots'> | null
): number {
  const raw = character?.maxInventorySlots;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return BASE_INVENTORY_SLOTS;
  }
  return Math.max(BASE_INVENTORY_SLOTS, Math.min(MAX_INVENTORY_SLOTS, Math.floor(raw)));
}

export const ALL_ITEM_TIERS: readonly ItemTierId[] = [
  'poor',
  'common',
  'uncommon',
  'rare',
  'epic',
  'artifact',
  'transcendent',
];

export const BULK_FILTER_PRESETS: Record<
  'poor_junk' | 'materials_common' | 'gear_uncommon',
  { label: string; filter: BulkActionFilter }
> = {
  poor_junk: {
    label: 'Sell All Poor Junk',
    filter: { categories: ['junk'], tiers: ['poor'] },
  },
  materials_common: {
    label: 'Sell All Materials <= Common',
    filter: { categories: ['material'], tiers: ['poor', 'common'] },
  },
  gear_uncommon: {
    label: 'Sell All Gear <= Uncommon',
    filter: { categories: ['gear', 'tool'], tiers: ['poor', 'common', 'uncommon'] },
  },
};

export const SALVAGE_RULESET_PRESETS: {
  id: string;
  label: string;
  description: string;
  filter: BulkActionFilter;
}[] = [
  {
    id: 'safe_low_tier',
    label: 'Safe: Poor & Common Gear',
    description: 'Protects Uncommon+, locks, quest items, and Heirloom Vault.',
    filter: { categories: ['gear'], tiers: ['poor', 'common'] },
  },
  {
    id: 'protect_class_and_affixes',
    label: 'Keep Class & Affix Gear',
    description: 'Salvages <= Uncommon gear except matching class, lifeskill, or affixed items.',
    filter: {
      categories: ['gear'],
      tiers: ['poor', 'common', 'uncommon'],
      minAffixCountToProtect: 1,
      protectMatchingClassGear: true,
      protectLifeskillGear: true,
    },
  },
  {
    id: 'uncommon_tools_spare',
    label: 'Spare Tools <= Uncommon',
    description: 'Salvages unlocked <= Uncommon tools while keeping lifeskill gear safe.',
    filter: {
      categories: ['tool'],
      tiers: ['poor', 'common', 'uncommon'],
      protectLifeskillGear: true,
    },
  },
  {
    id: 'overflow_keep_rare',
    label: 'Overflow: Keep Rare+',
    description: 'Clears unlocked Poor/Common/Uncommon gear & tools; preserves Rare+ and affixes.',
    filter: {
      categories: ['gear', 'tool'],
      tiers: ['poor', 'common', 'uncommon'],
      minAffixCountToProtect: 1,
    },
  },
];

export const AUTO_EQUIP_AUTOMATION_ID = 'auto_equip_best_gear';
// v1.0.3: Legacy Smithing Lv 20 + Combat Lv 20 + 250g unlock gate removed; Auto-Equip is free & immediately available.
export const AUTO_EQUIP_UNLOCK_REQUIREMENTS = {
  smithingLevel: 0,
  combatLevel: 0,
  goldCost: 0,
} as const;

export function allocateInstanceId(
  account: AccountState | undefined,
  prefix: string,
  fallbackItems?: readonly ItemInstance[]
): string {
  if (account) {
    const next = (account.nextInstanceSeq ?? 100) + 1;
    account.nextInstanceSeq = next;
    return `${prefix}_${next}`;
  }
  let maxSeq = 0;
  if (fallbackItems) {
    const fullPrefix = `${prefix}_`;
    for (let i = 0; i < fallbackItems.length; i++) {
      const id = fallbackItems[i].instanceId;
      if (id.startsWith(fullPrefix)) {
        const tail = Number(id.slice(fullPrefix.length));
        if (Number.isFinite(tail) && tail > maxSeq) {
          maxSeq = tail;
        }
      }
    }
  }
  return `${prefix}_${maxSeq + 1}`;
}

export function getExpectedMaxDurability(
  itemDef: ItemDef | undefined,
  tier: ItemTierId,
  registry: ContentRegistry = contentRegistry
): number | undefined {
  if (!itemDef || itemDef.baseDurability <= 0) return undefined;
  const tierMult = registry.itemTiers.get(tier)?.durabilityMult ?? 1;
  return Math.max(1, Math.round(itemDef.baseDurability * tierMult));
}

export function isGearOrToolKind(itemDef: ItemDef | undefined): boolean {
  return itemDef?.kind === 'equipment' || itemDef?.kind === 'tool';
}

export function isModifiedOrDamagedGear(
  inst: Pick<
    ItemInstance,
    'itemId' | 'tier' | 'durability' | 'maxDurability' | 'enchantmentIds' | 'uniqueEffectId' | 'upgradeLevel' | 'affixes'
  >,
  itemDef: ItemDef | undefined,
  registry: ContentRegistry = contentRegistry
): boolean {
  if (!isGearOrToolKind(itemDef)) return false;
  if (inst.enchantmentIds && inst.enchantmentIds.length > 0) return true;
  if (inst.affixes && inst.affixes.length > 0) return true;
  if (inst.uniqueEffectId) return true;
  if ((inst.upgradeLevel ?? 0) > 0) return true;
  const expectedMax = inst.maxDurability ?? getExpectedMaxDurability(itemDef, inst.tier, registry);
  if (expectedMax !== undefined && inst.durability !== undefined && inst.durability < expectedMax) {
    return true;
  }
  return false;
}

/**
 * Canonical stack key:
 * - Consumables/materials/stackables: itemId|tier
 * - Gear/tools: itemId|tier|durability|sorted(enchantments)|uniqueEffectId|upgradeLevel|affixes
 */
export function computeItemStackKey(
  inst: Pick<
    ItemInstance,
    'itemId' | 'tier' | 'durability' | 'maxDurability' | 'enchantmentIds' | 'uniqueEffectId' | 'upgradeLevel' | 'affixes'
  >,
  registry: ContentRegistry = contentRegistry
): string {
  const itemDef = registry.items.get(inst.itemId);
  if (!isGearOrToolKind(itemDef)) {
    return `${inst.itemId}|${inst.tier}`;
  }
  const expectedMax = inst.maxDurability ?? getExpectedMaxDurability(itemDef, inst.tier, registry);
  const dur = inst.durability ?? expectedMax ?? 0;
  const ench = inst.enchantmentIds && inst.enchantmentIds.length > 0
    ? [...inst.enchantmentIds].sort().join(',')
    : '';
  const uniq = inst.uniqueEffectId ?? '';
  const upg = inst.upgradeLevel ?? 0;
  const afx = inst.affixes && inst.affixes.length > 0
    ? inst.affixes.map((a) => `${a.id}:${a.value}`).join(',')
    : '';
  return `${inst.itemId}|${inst.tier}|${dur}|${ench}|${uniq}|${upg}|${afx}`;
}

/**
 * Max stack size for an item instance:
 * - Consumables/materials/junk: unlimited (Number.MAX_SAFE_INTEGER)
 * - Pristine unmodified gear/tools: 20
 * - Damaged, enchanted, affixed, upgraded, or unique-effect gear/tools: 1
 */
export function getMaxStackForInstance(
  inst: Pick<
    ItemInstance,
    'itemId' | 'tier' | 'durability' | 'maxDurability' | 'enchantmentIds' | 'uniqueEffectId' | 'upgradeLevel' | 'affixes'
  >,
  registry: ContentRegistry = contentRegistry
): number {
  const itemDef = registry.items.get(inst.itemId);
  if (isGearOrToolKind(itemDef)) {
    return isModifiedOrDamagedGear(inst, itemDef, registry) ? 1 : GEAR_MAX_STACK;
  }
  if (itemDef && !itemDef.stackable) {
    return 1;
  }
  return STACKABLE_MAX_STACK;
}

export function canMergeInstances(
  a: ItemInstance,
  b: Pick<
    ItemInstance,
    'itemId' | 'tier' | 'durability' | 'maxDurability' | 'enchantmentIds' | 'uniqueEffectId' | 'upgradeLevel' | 'affixes' | 'locked'
  >,
  registry: ContentRegistry = contentRegistry
): boolean {
  const maxA = getMaxStackForInstance(a, registry);
  if (maxA <= 1) return false;
  if (Boolean(a.locked) !== Boolean(b.locked)) return false;
  return computeItemStackKey(a, registry) === computeItemStackKey(b, registry);
}

export interface IncomingItemSpec {
  itemId: ContentId;
  tier?: ItemTierId;
  quantity: number;
  durability?: number;
  maxDurability?: number;
  enchantmentIds?: ContentId[];
  uniqueEffectId?: ContentId;
  upgradeLevel?: number;
  affixes?: ItemAffixRoll[];
  affixRerollCount?: number;
  awakened?: boolean;
  sockets?: ItemInstance['sockets'];
  quarantinedSockets?: ItemInstance['quarantinedSockets'];
  legacyClamped?: boolean;
  locked?: boolean;
  isHeirloom?: boolean;
  equipDomain?: EquipDomain;
}

function buildTemplateInstance(
  spec: IncomingItemSpec,
  registry: ContentRegistry
): Omit<ItemInstance, 'instanceId' | 'quantity' | 'acquiredSeq'> {
  const itemDef = registry.items.get(spec.itemId);
  const tier = getCanonicalRarityForItem(spec.itemId, spec.tier ?? 'common', itemDef);
  const expectedMax =
    spec.maxDurability ??
    (isGearOrToolKind(itemDef) ? getExpectedMaxDurability(itemDef, tier, registry) : undefined);
  const dur =
    spec.durability !== undefined
      ? spec.durability
      : expectedMax;

  return {
    itemId: spec.itemId,
    tier,
    ...(dur !== undefined ? { durability: dur } : {}),
    ...(expectedMax !== undefined ? { maxDurability: expectedMax } : {}),
    ...(spec.enchantmentIds && spec.enchantmentIds.length > 0
      ? { enchantmentIds: [...spec.enchantmentIds].sort() }
      : {}),
    ...(spec.uniqueEffectId ? { uniqueEffectId: spec.uniqueEffectId } : {}),
    ...(spec.upgradeLevel !== undefined && spec.upgradeLevel > 0
      ? { upgradeLevel: spec.upgradeLevel }
      : {}),
    ...(spec.affixes && spec.affixes.length > 0
      ? { affixes: spec.affixes.map((a) => ({ ...a })) }
      : {}),
    ...(spec.affixRerollCount !== undefined && spec.affixRerollCount > 0
      ? { affixRerollCount: spec.affixRerollCount }
      : {}),
    ...(spec.awakened ? { awakened: true } : {}),
    ...(spec.sockets && spec.sockets.length > 0
      ? { sockets: spec.sockets.map((s) => ({ ...s })) }
      : {}),
    ...(spec.quarantinedSockets && spec.quarantinedSockets.length > 0
      ? { quarantinedSockets: spec.quarantinedSockets.map((s) => ({ ...s })) }
      : {}),
    ...(spec.legacyClamped ? { legacyClamped: true } : {}),
    ...(spec.locked ? { locked: true } : {}),
    ...(spec.isHeirloom ? { isHeirloom: true } : {}),
    ...(spec.equipDomain ? { equipDomain: spec.equipDomain } : {}),
  };
}

/**
 * Simulates whether `incoming` items can fit in `items` without exceeding `maxSlots`.
 * Zero mutation; safe for atomic pre-checks.
 */
export function canFitItemsInContainer(
  items: readonly ItemInstance[],
  incoming: readonly IncomingItemSpec[],
  maxSlots: number,
  registry: ContentRegistry = contentRegistry
): boolean {
  if (incoming.length === 0) return items.length <= maxSlots;

  // Fast O(1) path: if free slots easily cover worst-case 1-slot-per-incoming-spec (with qty <= 20)
  let worstCaseNewSlots = 0;
  for (let i = 0; i < incoming.length; i++) {
    const qty = incoming[i].quantity;
    if (qty <= 0) continue;
    worstCaseNewSlots += qty <= GEAR_MAX_STACK ? 1 : Math.ceil(qty / GEAR_MAX_STACK);
  }
  if (items.length + worstCaseNewSlots <= maxSlots) {
    return true;
  }

  // Fast zero-allocation path when every incoming item is a standard stackable
  let allSimpleStackable = true;
  for (let i = 0; i < incoming.length; i++) {
    const spec = incoming[i];
    if (spec.quantity <= 0) continue;
    const def = registry.items.get(spec.itemId);
    if (
      !def ||
      !def.stackable ||
      def.kind === 'equipment' ||
      def.kind === 'tool' ||
      spec.locked ||
      spec.durability !== undefined ||
      spec.maxDurability !== undefined ||
      spec.enchantmentIds ||
      spec.uniqueEffectId ||
      spec.upgradeLevel
    ) {
      allSimpleStackable = false;
      break;
    }
  }
  if (allSimpleStackable) {
    let freeSlots = Math.max(0, maxSlots - items.length);
    for (let i = 0; i < incoming.length; i++) {
      const spec = incoming[i];
      if (spec.quantity <= 0) continue;
      const specDef = registry.items.get(spec.itemId);
      const tier = getCanonicalRarityForItem(spec.itemId, spec.tier ?? 'common', specDef);
      let rem = spec.quantity;
      for (let j = 0; j < items.length && rem > 0; j++) {
        const inst = items[j];
        if (
          inst.itemId === spec.itemId &&
          inst.tier === tier &&
          !inst.locked &&
          inst.quantity < STACKABLE_MAX_STACK
        ) {
          rem -= STACKABLE_MAX_STACK - inst.quantity;
        }
      }
      if (rem > 0) {
        const neededSlots = Math.ceil(rem / STACKABLE_MAX_STACK);
        if (neededSlots > freeSlots) return false;
        freeSlots -= neededSlots;
      }
    }
    return true;
  }

  const buckets: { key: string; maxStack: number; qty: number; locked: boolean }[] = [];
  for (let i = 0; i < items.length; i++) {
    const inst = items[i];
    buckets.push({
      key: computeItemStackKey(inst, registry),
      maxStack: getMaxStackForInstance(inst, registry),
      qty: inst.quantity,
      locked: Boolean(inst.locked),
    });
  }

  for (let i = 0; i < incoming.length; i++) {
    const spec = incoming[i];
    if (spec.quantity <= 0) continue;
    const tpl = buildTemplateInstance(spec, registry);
    const key = computeItemStackKey(tpl, registry);
    const maxStack = getMaxStackForInstance(tpl, registry);
    const locked = Boolean(tpl.locked);
    let rem = spec.quantity;

    if (maxStack > 1) {
      for (let b = 0; b < buckets.length && rem > 0; b++) {
        const bucket = buckets[b];
        if (bucket.key === key && bucket.locked === locked && bucket.qty < bucket.maxStack) {
          const add = Math.min(rem, bucket.maxStack - bucket.qty);
          bucket.qty += add;
          rem -= add;
        }
      }
    }

    while (rem > 0) {
      if (buckets.length >= maxSlots) return false;
      const chunk = Math.min(rem, maxStack);
      buckets.push({ key, maxStack, qty: chunk, locked });
      rem -= chunk;
    }
  }

  return buckets.length <= maxSlots;
}

/**
 * Simulates removing `toRemove` (itemId + quantity) then adding `incoming` under `maxSlots`.
 * Used for atomic crafting & salvage capacity pre-checks before consuming inputs.
 */
export function canFitAfterConsuming(
  items: readonly ItemInstance[],
  toRemove: readonly { itemId: ContentId; quantity: number }[],
  incoming: readonly IncomingItemSpec[],
  maxSlots: number,
  registry: ContentRegistry = contentRegistry
): boolean {
  if (canFitItemsInContainer(items, incoming, maxSlots, registry)) {
    return true;
  }
  if (toRemove.length === 0) {
    return false;
  }
  const copy: ItemInstance[] = items.map((inst) => ({ ...inst }));
  for (let i = 0; i < toRemove.length; i++) {
    const req = toRemove[i];
    let rem = req.quantity;
    for (let j = 0; j < copy.length && rem > 0; j++) {
      if (copy[j].itemId !== req.itemId || copy[j].quantity <= 0) continue;
      const take = Math.min(rem, copy[j].quantity);
      copy[j].quantity -= take;
      rem -= take;
    }
  }
  const remainingItems = copy.filter((inst) => inst.quantity > 0);
  return canFitItemsInContainer(remainingItems, incoming, maxSlots, registry);
}

function nextAcquiredSeqForList(items: readonly ItemInstance[]): number {
  let max = items.length;
  for (let i = 0; i < items.length; i++) {
    const seq = items[i].acquiredSeq;
    if (seq !== undefined && seq > max) max = seq;
  }
  return max + 1;
}

/**
 * Adds an item into a specific container list respecting canonical stacking and `maxSlots`.
 * Returns how many units were added vs remained unplaced.
 */
export function addItemToContainerWithCap(params: {
  items: ItemInstance[];
  spec: IncomingItemSpec;
  maxSlots?: number;
  account?: AccountState;
  idPrefix?: string;
  registry?: ContentRegistry;
}): { addedQty: number; remainderQty: number } {
  const { items, spec, maxSlots, account, idPrefix = 'inst' } = params;
  const registry = params.registry ?? contentRegistry;
  if (spec.quantity <= 0) return { addedQty: 0, remainderQty: 0 };

  // Hot-path optimization for normal stackables (avoids buildTemplateInstance & stackKey allocations on 48h offline loops)
  const specTier = spec.tier ?? 'common';
  const itemDef = registry.items.get(spec.itemId);
  if (
    itemDef &&
    itemDef.stackable &&
    itemDef.kind !== 'equipment' &&
    itemDef.kind !== 'tool' &&
    !spec.locked &&
    spec.durability === undefined &&
    spec.maxDurability === undefined &&
    !spec.enchantmentIds &&
    !spec.uniqueEffectId &&
    !spec.upgradeLevel
  ) {
    let rem = spec.quantity;
    const itemId = spec.itemId;
    for (let i = items.length - 1; i >= 0 && rem > 0; i--) {
      const existing = items[i];
      if (
        existing.itemId === itemId &&
        existing.tier === specTier &&
        !existing.locked &&
        existing.quantity < STACKABLE_MAX_STACK
      ) {
        const space = STACKABLE_MAX_STACK - existing.quantity;
        const add = rem < space ? rem : space;
        existing.quantity += add;
        rem -= add;
      }
    }
    if (rem === 0) {
      return { addedQty: spec.quantity, remainderQty: 0 };
    }
    let seq = nextAcquiredSeqForList(items);
    while (rem > 0) {
      if (maxSlots !== undefined && items.length >= maxSlots) {
        break;
      }
      const chunk = rem < STACKABLE_MAX_STACK ? rem : STACKABLE_MAX_STACK;
      const instanceId = allocateInstanceId(account, `${idPrefix}_${itemId}_${specTier}`, items);
      items.push({
        instanceId,
        itemId,
        tier: specTier,
        quantity: chunk,
        acquiredSeq: seq++,
      });
      rem -= chunk;
    }
    return {
      addedQty: spec.quantity - rem,
      remainderQty: rem,
    };
  }

  const tpl = buildTemplateInstance(spec, registry);
  const key = computeItemStackKey(tpl, registry);
  const maxStack = getMaxStackForInstance(tpl, registry);
  const locked = Boolean(tpl.locked);
  let rem = spec.quantity;

  // 1. Merge into existing matching stacks first (fast itemId/tier pre-check before stackKey)
  if (maxStack > 1) {
    const tplItemId = tpl.itemId;
    const tplTier = tpl.tier;
    for (let i = 0; i < items.length && rem > 0; i++) {
      const existing = items[i];
      if (
        existing.itemId !== tplItemId ||
        existing.tier !== tplTier ||
        existing.quantity >= maxStack ||
        Boolean(existing.locked) !== locked
      ) {
        continue;
      }
      if (computeItemStackKey(existing, registry) === key) {
        const space = maxStack - existing.quantity;
        const add = Math.min(rem, space);
        existing.quantity += add;
        rem -= add;
      }
    }
  }

  if (rem === 0) {
    return { addedQty: spec.quantity, remainderQty: 0 };
  }

  // 2. Allocate new slots up to maxSlots (unbounded if maxSlots is undefined)
  let seq = nextAcquiredSeqForList(items);
  while (rem > 0) {
    if (maxSlots !== undefined && items.length >= maxSlots) {
      break;
    }
    const chunk = Math.min(rem, maxStack);
    const instanceId = allocateInstanceId(
      account,
      `${idPrefix}_${tpl.itemId}_${tpl.tier}`,
      items
    );
    items.push({
      instanceId,
      ...tpl,
      quantity: chunk,
      acquiredSeq: seq++,
    });
    rem -= chunk;
  }

  return {
    addedQty: spec.quantity - rem,
    remainderQty: rem,
  };
}

/**
 * Compacts and merges all matching canonical stacks in-place, splitting any legacy stacks
 * that exceeded their maxStack (e.g. pristine gear > 20 or modified gear > 1) with zero item loss.
 */
export function compactStacksInPlace(
  items: ItemInstance[],
  registry: ContentRegistry = contentRegistry,
  account?: AccountState,
  idPrefix = 'inst'
): { slotsBefore: number; slotsAfter: number; mergedCount: number } {
  const slotsBefore = items.length;
  const result: ItemInstance[] = [];
  const openBuckets = new Map<string, ItemInstance[]>();

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    if (!raw || raw.quantity <= 0) continue;

    const itemDef = registry.items.get(raw.itemId);
    const expectedMax =
      raw.maxDurability ??
      (isGearOrToolKind(itemDef) ? getExpectedMaxDurability(itemDef, raw.tier, registry) : undefined);
    const normalized: ItemInstance = {
      ...raw,
      ...(expectedMax !== undefined && raw.maxDurability === undefined
        ? { maxDurability: expectedMax }
        : {}),
      ...(expectedMax !== undefined && raw.durability === undefined
        ? { durability: expectedMax }
        : {}),
    };

    const maxStack = getMaxStackForInstance(normalized, registry);
    if (maxStack <= 1) {
      let rem = normalized.quantity;
      while (rem > 0) {
        const instId =
          rem === normalized.quantity
            ? normalized.instanceId
            : allocateInstanceId(account, `${idPrefix}_${normalized.itemId}_${normalized.tier}`, result);
        result.push({
          ...normalized,
          instanceId: instId,
          quantity: 1,
        });
        rem -= 1;
      }
      continue;
    }

    const bucketKey = `${computeItemStackKey(normalized, registry)}::${normalized.locked ? 'L' : 'U'}::${normalized.legacyClamped ? 'C' : 'N'}`;
    let bucketList = openBuckets.get(bucketKey);
    if (!bucketList) {
      bucketList = [];
      openBuckets.set(bucketKey, bucketList);
    }

    let rem = normalized.quantity;
    for (let b = 0; b < bucketList.length && rem > 0; b++) {
      const target = bucketList[b];
      if (target.quantity < maxStack) {
        const add = Math.min(rem, maxStack - target.quantity);
        target.quantity += add;
        if ((normalized.acquiredSeq ?? 0) > (target.acquiredSeq ?? 0)) {
          target.acquiredSeq = normalized.acquiredSeq;
        }
        rem -= add;
      }
    }

    let firstCreated = true;
    while (rem > 0) {
      const chunk = Math.min(rem, maxStack);
      const instId =
        firstCreated && !result.some((r) => r.instanceId === normalized.instanceId)
          ? normalized.instanceId
          : allocateInstanceId(account, `${idPrefix}_${normalized.itemId}_${normalized.tier}`, result);
      firstCreated = false;
      const created: ItemInstance = {
        ...normalized,
        instanceId: instId,
        quantity: chunk,
      };
      result.push(created);
      bucketList.push(created);
      rem -= chunk;
    }
  }

  items.length = 0;
  items.push(...result);
  return {
    slotsBefore,
    slotsAfter: items.length,
    mergedCount: Math.max(0, slotsBefore - items.length),
  };
}

export function isItemProtectedFromBulk(
  inst: Pick<ItemInstance, 'itemId' | 'locked'>,
  itemDef: ItemDef | undefined
): boolean {
  if (inst.locked) return true;
  if (!itemDef) return true;
  if (itemDef.noSell) return true;
  if (itemDef.kind === 'quest' || itemDef.kind === 'blueprint' || itemDef.kind === 'lore') {
    return true;
  }
  return false;
}

export function isJunkItem(
  inst: Pick<ItemInstance, 'tier' | 'itemId'>,
  itemDef: ItemDef | undefined
): boolean {
  if (!itemDef) return false;
  if (itemDef.tags.includes('junk') || itemDef.tags.includes('trash') || itemDef.tags.includes('waste')) {
    return true;
  }
  return inst.tier === 'poor';
}

export function matchesBulkCategory(
  inst: ItemInstance,
  itemDef: ItemDef | undefined,
  categories: readonly BulkItemCategory[]
): boolean {
  if (!itemDef || categories.length === 0) return false;
  for (let i = 0; i < categories.length; i++) {
    const cat = categories[i];
    if (cat === 'junk' && isJunkItem(inst, itemDef)) return true;
    if (cat === 'gear' && itemDef.kind === 'equipment') return true;
    if (cat === 'tool' && itemDef.kind === 'tool') return true;
    if (cat === 'consumable' && itemDef.kind === 'consumable') return true;
    if (
      cat === 'material' &&
      (itemDef.kind === 'raw' || itemDef.kind === 'refined' || itemDef.kind === 'component')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Full Spillover Chain:
 * 1. Auto-discard / auto-skip (when enabled in settings for combat/skill loot)
 * 2. Merge into Carried Inventory (< maxStack) -> Free Carried Inventory slots (< 40)
 * 3. Optional auto-sell junk when Carried Inventory is full
 * 4. Spill to Shared Bank (merge then free slots < bank.maxSlots)
 * 5. Spill to Overflow Stash / Mailbox (zero item loss)
 */
export function routeItemWithSpillover(params: {
  state: SaveState;
  character: CharacterState;
  spec: IncomingItemSpec;
  source: 'combat' | 'skill' | 'craft' | 'salvage' | 'quest' | 'unequip' | 'migration' | 'generic';
  registry?: ContentRegistry;
  events?: SimEvent[];
  emitDetailed?: boolean;
}): {
  toCarried: number;
  toBank: number;
  toOverflow: number;
  autoDiscarded: number;
  autoSoldGold: number;
} {
  const { state, character, spec, source, events, emitDetailed = true } = params;
  const registry = params.registry ?? contentRegistry;
  if (spec.quantity <= 0) {
    return { toCarried: 0, toBank: 0, toOverflow: 0, autoDiscarded: 0, autoSoldGold: 0 };
  }

  const tier = spec.tier ?? 'common';
  let itemDef: ItemDef | undefined;
  let protectedItem: boolean | undefined;

  // Auto-discard Poor / Common loot if opted in (combat or skill drops only)
  if (
    (source === 'combat' || source === 'skill') &&
    (state.settings.autoDiscardPoorLoot || state.settings.autoDiscardCommonLoot)
  ) {
    itemDef = registry.items.get(spec.itemId);
    protectedItem = isItemProtectedFromBulk({ itemId: spec.itemId, locked: spec.locked }, itemDef);
    if (!protectedItem) {
      const discardPoor = Boolean(state.settings.autoDiscardPoorLoot) && tier === 'poor';
      const discardCommon =
        Boolean(state.settings.autoDiscardCommonLoot) && source === 'combat' && tier === 'common';
      if (discardPoor || discardCommon) {
        if (events && emitDetailed) {
          events.push({
            type: 'ITEM_AUTO_ACTION',
            action: 'discarded',
            itemId: spec.itemId,
            tier,
            quantity: spec.quantity,
          });
        }
        return {
          toCarried: 0,
          toBank: 0,
          toOverflow: 0,
          autoDiscarded: spec.quantity,
          autoSoldGold: 0,
        };
      }
    }
  }

  // Step 1 & 2: Carried Inventory (merge then free slots < character maxInventorySlots)
  const carriedCap = getCharacterMaxInventorySlots(character);
  const carriedRes = addItemToContainerWithCap({
    items: character.inventory,
    spec,
    maxSlots: carriedCap,
    account: state.account,
    idPrefix: 'inst',
    registry,
  });

  let rem = carriedRes.remainderQty;
  if (rem === 0) {
    return {
      toCarried: carriedRes.addedQty,
      toBank: 0,
      toOverflow: 0,
      autoDiscarded: 0,
      autoSoldGold: 0,
    };
  }

  let toBank = 0;
  let toOverflow = 0;
  let autoSoldGold = 0;

  // Step 2b: Optional auto-sell junk when Carried Inventory is full
  if (state.settings.autoSellJunkWhenFull && source !== 'unequip' && source !== 'migration') {
    if (itemDef === undefined) itemDef = registry.items.get(spec.itemId);
    if (protectedItem === undefined) {
      protectedItem = isItemProtectedFromBulk({ itemId: spec.itemId, locked: spec.locked }, itemDef);
    }
    if (!protectedItem && isJunkItem({ itemId: spec.itemId, tier }, itemDef)) {
      const baseVal = itemDef?.baseValue ?? 1;
      const tierMult = registry.itemTiers.get(tier)?.valueMult ?? 1;
      const unitGold = Math.max(1, Math.floor(baseVal * tierMult * 0.45));
      autoSoldGold = unitGold * rem;
      character.carriedGold += autoSoldGold;
      if (events && emitDetailed) {
        events.push({
          type: 'ITEM_AUTO_ACTION',
          action: 'auto_sold',
          itemId: spec.itemId,
          tier,
          quantity: rem,
          goldGained: autoSoldGold,
        });
      }
      return {
        toCarried: carriedRes.addedQty,
        toBank: 0,
        toOverflow: 0,
        autoDiscarded: 0,
        autoSoldGold,
      };
    }
  }

  // Step 3: Spill to Shared Bank (merge then free slots < maxSlots)
  // v1.1.0 Part 2: legacyClamped items are strictly blocked from entering Shared Bank (spill directly to Overflow instead).
  if (rem > 0 && !spec.legacyClamped) {
    const bankRes = addItemToContainerWithCap({
      items: state.sharedBank.items,
      spec: { ...spec, quantity: rem },
      maxSlots: state.sharedBank.maxSlots,
      account: state.account,
      idPrefix: 'bank',
      registry,
    });
    toBank = bankRes.addedQty;
    rem = bankRes.remainderQty;
    if (toBank > 0 && events && emitDetailed) {
      events.push({
        type: 'ITEM_SPILLED',
        destination: 'bank',
        itemId: spec.itemId,
        tier,
        quantity: toBank,
      });
    }
  }

  // Step 4: Spill to Overflow Stash / Mailbox (zero item loss)
  if (rem > 0) {
    if (!state.overflowStash) {
      state.overflowStash = [];
    }
    const overflowRes = addItemToContainerWithCap({
      items: state.overflowStash,
      spec: { ...spec, quantity: rem },
      maxSlots: undefined,
      account: state.account,
      idPrefix: 'ovf',
      registry,
    });
    toOverflow = overflowRes.addedQty;
    rem = overflowRes.remainderQty;
    if (toOverflow > 0 && events && emitDetailed) {
      events.push({
        type: 'ITEM_SPILLED',
        destination: 'overflow',
        itemId: spec.itemId,
        tier,
        quantity: toOverflow,
      });
    }
  }

  return {
    toCarried: carriedRes.addedQty,
    toBank,
    toOverflow,
    autoDiscarded: 0,
    autoSoldGold,
  };
}

/**
 * Checks whether outputs can fit in Carried Inventory OR Shared Bank (for active/passive task pause rule).
 * Returns true if at least one of Carried or Bank has room for the expected outputs.
 */
export function canFitOutputsInCarriedOrBank(
  character: CharacterState,
  state: SaveState,
  outputs: readonly IncomingItemSpec[],
  registry: ContentRegistry = contentRegistry
): boolean {
  if (outputs.length === 0) return true;
  if (
    canFitItemsInContainer(
      character.inventory,
      outputs,
      getCharacterMaxInventorySlots(character),
      registry
    )
  ) {
    return true;
  }
  return canFitItemsInContainer(state.sharedBank.items, outputs, state.sharedBank.maxSlots, registry);
}

export function isToolTypeLockedByActiveOrPassive(
  character: CharacterState,
  toolType: string
): boolean {
  if (character.activeTask.kind !== 'idle' && character.activeTask.actionSnapshot) {
    const snap = character.activeTask.actionSnapshot;
    if (snap.toolType === toolType && (snap.minToolTierReq ?? 0) > 0) {
      return true;
    }
  }
  for (let i = 0; i < character.passiveSlots.length; i++) {
    const slot = character.passiveSlots[i];
    if (
      slot.passiveId &&
      !slot.waitingForInputs &&
      !slot.pausedReason &&
      slot.actionSnapshot?.toolType === toolType
    ) {
      return true;
    }
  }
  return false;
}

export function getCharacterCombatLevel(character: CharacterState): number {
  return Math.max(
    character.skills.attack?.level ?? 1,
    character.skills.strength?.level ?? 1,
    character.skills.defense?.level ?? 1,
    character.skills.constitution?.level ?? 1
  );
}

export function canUnlockAutoEquipAutomation(
  character: CharacterState,
  account: AccountState
): {
  unlocked: boolean;
  canUnlock: boolean;
  smithingLevel: number;
  combatLevel: number;
  totalGold: number;
  missingReasons: string[];
} {
  // v1.0.3: Per-tab Auto-Equip is immediately unlocked with zero skill/gold gate.
  const smithingLevel = character.skills.smithing?.level ?? 1;
  const combatLevel = getCharacterCombatLevel(character);
  const totalGold = character.carriedGold + (account.currencies.gold ?? 0);
  return {
    unlocked: true,
    canUnlock: true,
    smithingLevel,
    combatLevel,
    totalGold,
    missingReasons: [],
  };
}

export interface BulkPreviewLine {
  itemId: ContentId;
  tier: ItemTierId;
  totalQty: number;
  unitPrice: number;
  lineTotal: number;
  instanceIds: string[];
}

export interface BulkSellPreview {
  lines: BulkPreviewLine[];
  totalItemCount: number;
  totalStackCount: number;
  grandTotalGold: number;
  skippedProtectedCount: number;
  matchedInstanceIds: string[];
}

export function previewBulkSell(params: {
  items: readonly ItemInstance[];
  filter: BulkActionFilter;
  shop: ShopDef;
  character: CharacterState;
  computeSellUnitPrice: (shop: ShopDef, inst: ItemInstance, char: CharacterState, reg: ContentRegistry) => number;
  registry?: ContentRegistry;
}): BulkSellPreview {
  const { items, filter, shop, character, computeSellUnitPrice } = params;
  const registry = params.registry ?? contentRegistry;
  const tierSet = new Set(filter.tiers);
  const grouped = new Map<string, BulkPreviewLine>();
  const matchedInstanceIds: string[] = [];
  let totalItemCount = 0;
  let grandTotalGold = 0;
  let skippedProtectedCount = 0;

  for (let i = 0; i < items.length; i++) {
    const inst = items[i];
    const itemDef = registry.items.get(inst.itemId);
    if (!tierSet.has(inst.tier)) continue;
    if (!matchesBulkCategory(inst, itemDef, filter.categories)) continue;
    if (isItemProtectedFromBulk(inst, itemDef)) {
      skippedProtectedCount += 1;
      continue;
    }

    const unitPrice = computeSellUnitPrice(shop, inst, character, registry);
    const lineTotal = unitPrice * inst.quantity;
    matchedInstanceIds.push(inst.instanceId);
    totalItemCount += inst.quantity;
    grandTotalGold += lineTotal;

    const gKey = `${inst.itemId}::${inst.tier}::${unitPrice}`;
    const existing = grouped.get(gKey);
    if (existing) {
      existing.totalQty += inst.quantity;
      existing.lineTotal += lineTotal;
      existing.instanceIds.push(inst.instanceId);
    } else {
      grouped.set(gKey, {
        itemId: inst.itemId,
        tier: inst.tier,
        totalQty: inst.quantity,
        unitPrice,
        lineTotal,
        instanceIds: [inst.instanceId],
      });
    }
  }

  const lines = [...grouped.values()].sort((a, b) => b.lineTotal - a.lineTotal);
  return {
    lines,
    totalItemCount,
    totalStackCount: matchedInstanceIds.length,
    grandTotalGold,
    skippedProtectedCount,
    matchedInstanceIds,
  };
}

export interface BulkSalvagePreviewLine {
  itemId: ContentId;
  tier: ItemTierId;
  totalQty: number;
  xpGained: number;
}

export interface BulkSalvagePreview {
  lines: BulkSalvagePreviewLine[];
  matchedInstanceIds: string[];
  totalItemCount: number;
  totalStackCount: number;
  keptCount: number;
  totalXp: number;
  projectedGold: number;
  projectedShards: number;
  returnedTotals: { itemId: ContentId; tier: ItemTierId; quantity: number }[];
  skippedProtectedCount: number;
  blockedByCapacity: boolean;
}

function isProtectedBySalvageRules(
  inst: ItemInstance,
  itemDef: ItemDef,
  filter: BulkActionFilter,
  activeClassId?: ContentId
): boolean {
  const minAffixes = filter.minAffixCountToProtect ?? 0;
  if (minAffixes > 0) {
    const affixCount = (inst.affixes?.length ?? 0) + (inst.enchantmentIds?.length ?? 0);
    if (affixCount >= minAffixes) return true;
  }
  if (filter.protectMatchingClassGear && activeClassId && itemDef.kind === 'equipment') {
    const classReq = itemDef.equipSlot ? itemDef.allowedClassIds : undefined;
    if (!classReq || classReq.length === 0 || classReq.includes(activeClassId)) {
      return true;
    }
  }
  if (filter.protectLifeskillGear) {
    const isLifeskillTag = itemDef.tags.some((t) =>
      ['lifeskill', 'gathering', 'crafting', 'profession', 'tool'].includes(t)
    );
    if (itemDef.equipDomain === 'lifeskill' || isLifeskillTag) {
      return true;
    }
  }
  return false;
}

export function previewBulkSalvage(params: {
  items: readonly ItemInstance[];
  source: 'inventory' | 'bank' | 'overflow';
  maxSlots: number;
  filter: BulkActionFilter;
  activeClassId?: ContentId;
  computeSalvage: (
    itemDef: ItemDef,
    tier: ItemTierId,
    reg: ContentRegistry
  ) => { returnedItems: { itemId: ContentId; quantity: number }[]; xpGained: number; skillId: ContentId };
  computeXp?: (itemDef: ItemDef, tier: ItemTierId, quantity: number, reg: ContentRegistry) => number;
  registry?: ContentRegistry;
}): BulkSalvagePreview {
  const { items, maxSlots, filter, activeClassId, computeSalvage, computeXp } = params;
  const registry = params.registry ?? contentRegistry;
  const tierSet = new Set(filter.tiers);
  const matchedInstanceIds: string[] = [];
  const matchedSet = new Set<string>();
  const returnMap = new Map<string, { itemId: ContentId; tier: ItemTierId; quantity: number }>();
  const groupedLines = new Map<string, BulkSalvagePreviewLine>();
  let totalItemCount = 0;
  let keptCount = 0;
  let totalXp = 0;
  let projectedGold = 0;
  let projectedShards = 0;
  let skippedProtectedCount = 0;

  for (let i = 0; i < items.length; i++) {
    const inst = items[i];
    const itemDef = registry.items.get(inst.itemId);
    if (!tierSet.has(inst.tier) || !matchesBulkCategory(inst, itemDef, filter.categories)) {
      keptCount += inst.quantity;
      continue;
    }
    if (
      isItemProtectedFromBulk(inst, itemDef) ||
      (itemDef && isProtectedBySalvageRules(inst, itemDef, filter, activeClassId))
    ) {
      skippedProtectedCount += 1;
      keptCount += inst.quantity;
      continue;
    }
    if (!itemDef) {
      keptCount += inst.quantity;
      continue;
    }
    const salv = computeSalvage(itemDef, inst.tier, registry);
    if (salv.returnedItems.length === 0) {
      keptCount += inst.quantity;
      continue;
    }

    matchedInstanceIds.push(inst.instanceId);
    matchedSet.add(inst.instanceId);
    totalItemCount += inst.quantity;
    const lineXp = computeXp
      ? computeXp(itemDef, inst.tier, inst.quantity, registry)
      : salv.xpGained * inst.quantity;
    totalXp += lineXp;
    const tierMult = registry.itemTiers.get(inst.tier)?.valueMult ?? 1;
    for (const r of salv.returnedItems) {
      const qtyAdded = r.quantity * inst.quantity;
      const rDef = registry.items.get(r.itemId);
      if (rDef) {
        projectedGold += Math.round((rDef.baseValue ?? 0) * tierMult * qtyAdded);
        if (r.itemId.includes('shard') || rDef.tags.includes('shard')) {
          projectedShards += qtyAdded;
        }
      }
      const rKey = `${r.itemId}::${inst.tier}`;
      const prev = returnMap.get(rKey);
      if (prev) {
        prev.quantity += qtyAdded;
      } else {
        returnMap.set(rKey, {
          itemId: r.itemId,
          tier: inst.tier,
          quantity: qtyAdded,
        });
      }
    }

    const gKey = `${inst.itemId}::${inst.tier}`;
    const existing = groupedLines.get(gKey);
    if (existing) {
      existing.totalQty += inst.quantity;
      existing.xpGained += lineXp;
    } else {
      groupedLines.set(gKey, {
        itemId: inst.itemId,
        tier: inst.tier,
        totalQty: inst.quantity,
        xpGained: lineXp,
      });
    }
  }

  const lines = [...groupedLines.values()].sort((a, b) => b.totalQty - a.totalQty);
  const returnedTotals = [...returnMap.values()].sort((a, b) => b.quantity - a.quantity);

  const remainingAfterRemove = items.filter((inst) => !matchedSet.has(inst.instanceId));
  const incomingSpecs: IncomingItemSpec[] = returnedTotals.map((r) => ({
    itemId: r.itemId,
    tier: r.tier,
    quantity: r.quantity,
  }));
  const fits =
    params.source === 'overflow'
      ? true
      : canFitItemsInContainer(remainingAfterRemove, incomingSpecs, maxSlots, registry);

  return {
    lines,
    matchedInstanceIds,
    totalItemCount,
    totalStackCount: matchedInstanceIds.length,
    keptCount,
    totalXp,
    projectedGold,
    projectedShards,
    returnedTotals,
    skippedProtectedCount,
    blockedByCapacity: matchedInstanceIds.length > 0 && !fits,
  };
}

export function scoreEquipmentForCharacter(
  inst: ItemInstance,
  itemDef: ItemDef,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): number {
  const tierDef = registry.itemTiers.get(inst.tier);
  const statMult = tierDef?.statMult ?? 1;
  const matDef = itemDef.materialId ? registry.materials.get(itemDef.materialId) : undefined;
  const classDef = registry.classes.get(character.classId);
  const isMage = classDef?.category === 'magic' || character.classId === 'mage';

  const atk = (itemDef.baseStats.attack ?? 0) * statMult;
  const str = (itemDef.baseStats.strength ?? 0) * statMult;
  const def = (itemDef.baseStats.defense ?? 0) * statMult;
  const arm = (itemDef.baseStats.armor ?? 0) * statMult;
  const mag = (itemDef.baseStats.magicPower ?? 0) * statMult;
  const hp = (itemDef.baseStats.maxHp ?? 0) * statMult;
  const luck = (itemDef.baseStats.luck ?? 0) * statMult;

  let statScore = isMage
    ? mag * 3.4 + hp * 0.25 + def * 1.15 + arm * 0.95 + luck * 1.0 + atk * 0.35 + str * 0.25
    : atk * 2.5 + str * 2.7 + def * 1.55 + arm * 1.35 + hp * 0.35 + luck * 0.8 + mag * 0.2;

  const tierRank = tierDef?.rank ?? 1;
  const materialTier = matDef?.tierIndex ?? 1;
  statScore += tierRank * 6 + materialTier * 4;

  const maxDur = inst.maxDurability ?? getExpectedMaxDurability(itemDef, inst.tier, registry) ?? 0;
  if (maxDur > 0) {
    const curDur = inst.durability ?? maxDur;
    const ratio = Math.max(0, Math.min(1, curDur / maxDur));
    statScore *= 0.85 + 0.15 * ratio;
  }

  statScore += (inst.enchantmentIds?.length ?? 0) * 18;
  statScore += (inst.upgradeLevel ?? 0) * 12;
  if (inst.uniqueEffectId) statScore += 25;

  return Math.round(statScore * 1000) / 1000;
}

export function scoreToolInstance(
  inst: ItemInstance,
  toolDef: { tier: number; speedBonusPct: number; qsBonus: number; failReductionPct: number; maxDurability: number },
  registry: ContentRegistry = contentRegistry
): number {
  const tierRank = getTierRank(inst.tier, registry);
  const maxDur = inst.maxDurability ?? toolDef.maxDurability;
  const curDur = inst.durability ?? maxDur;
  const durRatio = maxDur > 0 ? Math.max(0, Math.min(1, curDur / maxDur)) : 1;
  const base =
    toolDef.tier * 1000 +
    toolDef.speedBonusPct * 12 +
    toolDef.qsBonus * 220 +
    toolDef.failReductionPct * 15 +
    tierRank * 40 +
    (inst.enchantmentIds?.length ?? 0) * 18 +
    (inst.upgradeLevel ?? 0) * 12 +
    (inst.uniqueEffectId ? 25 : 0);
  return Math.round((base * (0.9 + 0.1 * durRatio)) * 1000) / 1000;
}

export function compareCandidateTieBreak(
  a: { score: number; inst: ItemInstance; source: 'inventory' | 'bank' },
  b: { score: number; inst: ItemInstance; source: 'inventory' | 'bank' },
  registry: ContentRegistry
): number {
  if (Math.abs(b.score - a.score) > 1e-6) return b.score - a.score;
  const rankDiff = getTierRank(b.inst.tier, registry) - getTierRank(a.inst.tier, registry);
  if (rankDiff !== 0) return rankDiff;
  const durDiff = (b.inst.durability ?? 0) - (a.inst.durability ?? 0);
  if (durDiff !== 0) return durDiff;
  if (a.source !== b.source) return a.source === 'inventory' ? -1 : 1;
  return a.inst.instanceId.localeCompare(b.inst.instanceId);
}

export const LEGACY_EQUIP_SLOT_MAP: Record<string, EquipSlotId> = {
  weapon: 'main_hand',
  offhand: 'off_hand',
  hands: 'belt',
  ring: 'ring_1',
  amulet: 'necklace',
  talisman: 'belt',
};

export function isEquipSlotId(slot: string): slot is EquipSlotId {
  return [
    'main_hand',
    'off_hand',
    'head',
    'chest',
    'legs',
    'feet',
    'ring_1',
    'ring_2',
    'earring_1',
    'earring_2',
    'necklace',
    'belt',
    'tool',
  ].includes(slot);
}

export function normalizeEquipSlotId(slot: string): EquipSlotId | undefined {
  if (isEquipSlotId(slot)) return slot;
  return LEGACY_EQUIP_SLOT_MAP[slot];
}

export const LIFESKILL_STAT_KEYS = Object.freeze([
  'gatheringSpeedPct',
  'gatheringYieldPct',
  'craftingSpeedPct',
  'craftingQuality',
  'qualityScoreBonus',
  'processingSpeedPct',
  'yieldBonusPct',
  'lifeskillXpPct',
  'skillingSpeedPct',
  'salvageYieldPct',
  'foragingYieldPct',
  'miningSpeedPct',
  'farmingYieldPct',
  'fishingSpeedPct',
  'alchemyPotencyPct',
  'smithingQuality',
] as const);

export function findLifeskillStatViolationsOnCombatItem(
  item: ItemDef
): string[] {
  if (!item || item.kind !== 'equipment') return [];
  const isLifeskill =
    item.id.includes('pathfinder') ||
    item.archetypeTag === 'non_combat_unified' ||
    item.equipDomain === 'lifeskill';
  if (isLifeskill) return [];
  const stats = item.baseStats as Record<string, number | undefined> | undefined;
  if (!stats) return [];
  const bannedSet = new Set<string>(LIFESKILL_STAT_KEYS);
  const violations: string[] = [];
  for (const [key, val] of Object.entries(stats)) {
    if (bannedSet.has(key) && typeof val === 'number' && val !== 0) {
      violations.push(key);
    }
  }
  return violations;
}

