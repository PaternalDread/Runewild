import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Coins,
  Inbox,
  Landmark,
  Lock,
  Package,
  Plus,
  Recycle,
  Search,
  Shield,
  Sparkles,
  Split,
  Store,
  Sword,
  Trash2,
  Unlock,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { RarityMarker } from '../utils/rarityMarkers';
import {
  AffixAndHeirloomPanel,
  LoadoutAndRepairBar,
  MultiShopBrowserPanel,
} from './GearShopV100Panels';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import {
  computeRepairCost,
  computeSalvageOutputs,
  resolveSalvageXpPreview,
} from '../sim/crafting';
import { LEGACY_CLAMPED_BANK_DEPOSIT_REASON } from '../sim/worldTierRules';
import {
  TOOL_BELT_SLOTS,
  checkEquipEligibility,
  computeCharacterDerivedStats,
  computeItemUnitValue,
  getBankExpandCost,
  getCharacterActiveLoadoutDomain,
  getEquipmentMapForDomain,
  getInventoryExpandCost,
  isMidRunGearSwapLocked,
} from '../sim/inventory';
import { isItemBroken } from '../sim/itemTiers';
import { countCombinedItemQty } from '../sim/skills';
import {
  ALL_ITEM_TIERS,
  MAX_INVENTORY_SLOTS,
  SALVAGE_RULESET_PRESETS,
  canFitItemsInContainer,
  getCharacterMaxInventorySlots,
  isToolTypeLockedByActiveOrPassive,
  previewBulkSalvage,
} from '../sim/inventoryRules';
import { SLOT_EXPANSION_PACK_SIZES } from '../sim/v100Formulas';
import { formatCompactNumber, formatExactNumber } from '../utils/formatters';
import type {
  BulkActionFilter,
  BulkItemCategory,
  CharacterState,
  ContentId,
  EquipSlotId,
  GameIntent,
  ItemDef,
  ItemInstance,
  ItemSortMode,
  ItemTierId,
  SaveState,
} from '../types/schema';

function getCarriedCapBadgeClass(count: number, maxSlots: number): string {
  if (count >= maxSlots) {
    return 'border-red-500/50 bg-red-500/15 text-red-300';
  }
  if (count >= Math.floor(maxSlots * 0.8)) {
    return 'border-amber-500/50 bg-amber-500/15 text-amber-300';
  }
  return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
}

type InvFilterKind = 'all' | 'equipment' | 'tool' | 'consumable' | 'material';
type BankCategoryFilter =
  | 'all'
  | 'weapons'
  | 'armor'
  | 'jewelry'
  | 'tools'
  | 'consumables'
  | 'materials'
  | 'misc';

const BANK_CATEGORY_TABS: { id: BankCategoryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'armor', label: 'Armor' },
  { id: 'jewelry', label: 'Jewelry' },
  { id: 'tools', label: 'Tools' },
  { id: 'consumables', label: 'Consumables' },
  { id: 'materials', label: 'Materials' },
  { id: 'misc', label: 'Misc' },
];

const SLOT_LABELS: Record<EquipSlotId, string> = {
  main_hand: 'Main Hand',
  off_hand: 'Off-Hand',
  head: 'Head',
  chest: 'Chest',
  legs: 'Legs',
  feet: 'Feet',
  ring_1: 'Ring 1',
  ring_2: 'Ring 2',
  earring_1: 'Earring 1',
  earring_2: 'Earring 2',
  necklace: 'Necklace',
  belt: 'Belt',
};

const SLOT_GROUPS: { title: string; slots: EquipSlotId[] }[] = [
  { title: 'Weapons (2)', slots: ['main_hand', 'off_hand'] },
  { title: 'Armor (4)', slots: ['head', 'chest', 'legs', 'feet'] },
  {
    title: 'Jewelry & Accessories (6)',
    slots: ['ring_1', 'ring_2', 'earring_1', 'earring_2', 'necklace', 'belt'],
  },
];

function matchesInvFilter(def: ItemDef | undefined, filter: InvFilterKind): boolean {
  if (filter === 'all') return true;
  if (!def) return false;
  if (filter === 'material') {
    return def.kind === 'raw' || def.kind === 'refined' || def.kind === 'component';
  }
  return def.kind === filter;
}

const WEAPON_SLOTS = new Set<EquipSlotId>(['main_hand', 'off_hand']);
const ARMOR_SLOTS = new Set<EquipSlotId>(['head', 'chest', 'legs', 'feet']);
const JEWELRY_SLOTS = new Set<EquipSlotId>([
  'ring_1',
  'ring_2',
  'earring_1',
  'earring_2',
  'necklace',
  'belt',
]);

function matchesBankCategory(def: ItemDef | undefined, cat: BankCategoryFilter): boolean {
  if (cat === 'all') return true;
  if (!def) return cat === 'misc';
  if (cat === 'weapons') {
    return def.kind === 'equipment' && !!def.equipSlot && WEAPON_SLOTS.has(def.equipSlot);
  }
  if (cat === 'armor') {
    return def.kind === 'equipment' && !!def.equipSlot && ARMOR_SLOTS.has(def.equipSlot);
  }
  if (cat === 'jewelry') {
    return def.kind === 'equipment' && !!def.equipSlot && JEWELRY_SLOTS.has(def.equipSlot);
  }
  if (cat === 'tools') {
    return def.kind === 'tool';
  }
  if (cat === 'consumables') {
    return def.kind === 'consumable';
  }
  if (cat === 'materials') {
    return def.kind === 'raw' || def.kind === 'refined' || def.kind === 'component';
  }
  // misc: quest, currency, junk, runes, or any other non-primary item
  return (
    def.kind !== 'equipment' &&
    def.kind !== 'tool' &&
    def.kind !== 'consumable' &&
    def.kind !== 'raw' &&
    def.kind !== 'refined' &&
    def.kind !== 'component'
  );
}

function formatItemStatsSummary(def: ItemDef, statMult: number): string {
  const entries = Object.entries(def.baseStats).filter(([, v]) => v !== 0);
  if (entries.length === 0) {
    if (def.consumeEffect?.healHp) {
      return `+${def.consumeEffect.healHp} HP (${(def.consumeEffect.cooldownTicks ?? 20) / 10}s cd)`;
    }
    return '';
  }
  return entries
    .map(([k, v]) => {
      const scaled = def.kind === 'equipment' ? Math.round(v * statMult) : v;
      return `+${scaled} ${k}`;
    })
    .join(' · ');
}

interface SharedProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onOpenShop?: () => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}

const SALVAGE_CATEGORIES: { id: BulkItemCategory; label: string }[] = [
  { id: 'gear', label: 'Gear' },
  { id: 'tool', label: 'Tools' },
  { id: 'material', label: 'Refined/Materials' },
];

const SALVAGE_PRESETS: {
  id: string;
  label: string;
  filter: BulkActionFilter;
}[] = [
  {
    id: 'poor_common_gear',
    label: 'Poor & Common Gear',
    filter: { categories: ['gear'], tiers: ['poor', 'common'] },
  },
  {
    id: 'uncommon_gear',
    label: 'Gear <= Uncommon',
    filter: { categories: ['gear'], tiers: ['poor', 'common', 'uncommon'] },
  },
  {
    id: 'all_unlocked_gear',
    label: 'All Unlocked Gear',
    filter: { categories: ['gear'], tiers: [...ALL_ITEM_TIERS] },
  },
  {
    id: 'uncommon_tools',
    label: 'Tools <= Uncommon',
    filter: { categories: ['tool'], tiers: ['poor', 'common', 'uncommon'] },
  },
];

export function InventoryGearView({
  saveState,
  activeChar,
  sendIntent,
  onOpenInCodex,
  initialEquipmentTab,
}: SharedProps & { initialEquipmentTab?: 'combat' | 'lifeskill' }) {
  const activeDomain = getCharacterActiveLoadoutDomain(activeChar);
  const [viewedEquipTab, setViewedEquipTab] = useState<'combat' | 'lifeskill'>(
    initialEquipmentTab ?? activeDomain
  );
  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState<InvFilterKind>('all');
  const [sortMode, setSortMode] = useState<ItemSortMode>('newest');
  const [overflowSearch, setOverflowSearch] = useState('');
  const [overflowTier, setOverflowTier] = useState<'all' | ItemTierId>('all');
  const [overflowKind, setOverflowKind] = useState<InvFilterKind>('all');
  const [overflowSort, setOverflowSort] = useState<'newest' | 'tier' | 'qty' | 'name'>('newest');
  const [overflowQtys, setOverflowQtys] = useState<Record<string, string>>({});
  const [discardTarget, setDiscardTarget] = useState<{
    source: 'inventory' | 'bank' | 'overflow';
    inst: ItemInstance;
  } | null>(null);
  const [bulkSalvageSource, setBulkSalvageSource] = useState<'inventory' | 'overflow'>('inventory');
  const [bulkSalvageFilter, setBulkSalvageFilter] = useState<BulkActionFilter>({
    categories: ['gear'],
    tiers: ['poor', 'common', 'uncommon'],
  });
  const [confirmBulkSalvageOpen, setConfirmBulkSalvageOpen] = useState(false);

  const maxInvSlots = getCharacterMaxInventorySlots(activeChar);
  const swapLocked = isMidRunGearSwapLocked(activeChar);
  const viewedEquipMap = useMemo(
    () => getEquipmentMapForDomain(activeChar, viewedEquipTab),
    [activeChar, viewedEquipTab]
  );

  const effectiveBulkSalvageSource: 'inventory' | 'overflow' =
    bulkSalvageSource === 'overflow' && saveState.overflowStash.length > 0
      ? 'overflow'
      : 'inventory';

  const bulkSalvagePreview = useMemo(() => {
    const items =
      effectiveBulkSalvageSource === 'overflow'
        ? saveState.overflowStash
        : activeChar.inventory;
    return previewBulkSalvage({
      items,
      source: effectiveBulkSalvageSource,
      maxSlots:
        effectiveBulkSalvageSource === 'overflow'
          ? Number.MAX_SAFE_INTEGER
          : maxInvSlots,
      filter: bulkSalvageFilter,
      activeClassId: activeChar.classId,
      computeSalvage: computeSalvageOutputs,
      computeXp: (itemDef, tier, quantity, reg) =>
        resolveSalvageXpPreview({
          itemDef,
          tierId: tier,
          quantity,
          character: activeChar,
          account: saveState.account,
          registry: reg,
        }).totalXp,
      registry: contentRegistry,
    });
  }, [
    effectiveBulkSalvageSource,
    saveState.overflowStash,
    saveState.account,
    activeChar,
    bulkSalvageFilter,
  ]);

  const toggleSalvageTier = (tier: ItemTierId) => {
    setBulkSalvageFilter((prev) => {
      const has = prev.tiers.includes(tier);
      const next = has ? prev.tiers.filter((t) => t !== tier) : [...prev.tiers, tier];
      return { ...prev, tiers: next };
    });
  };

  const toggleSalvageCategory = (cat: BulkItemCategory) => {
    setBulkSalvageFilter((prev) => {
      const has = prev.categories.includes(cat);
      const next = has ? prev.categories.filter((c) => c !== cat) : [...prev.categories, cat];
      return { ...prev, categories: next };
    });
  };

  const filteredOverflowItems = useMemo(() => {
    const q = overflowSearch.trim().toLowerCase();
    const list = saveState.overflowStash.filter((inst) => {
      const def = contentRegistry.items.get(inst.itemId);
      if (overflowTier !== 'all' && inst.tier !== overflowTier) return false;
      if (!matchesInvFilter(def, overflowKind)) return false;
      if (!q) return true;
      const name = def ? contentRegistry.strings.t(def.nameKey).toLowerCase() : inst.itemId;
      return name.includes(q) || inst.tier.includes(q);
    });
    if (overflowSort === 'tier') {
      return [...list].sort(
        (a, b) => ALL_ITEM_TIERS.indexOf(b.tier) - ALL_ITEM_TIERS.indexOf(a.tier)
      );
    }
    if (overflowSort === 'qty') {
      return [...list].sort((a, b) => b.quantity - a.quantity);
    }
    if (overflowSort === 'name') {
      return [...list].sort((a, b) => {
        const na = contentRegistry.strings.t(contentRegistry.items.get(a.itemId)?.nameKey ?? a.itemId);
        const nb = contentRegistry.strings.t(contentRegistry.items.get(b.itemId)?.nameKey ?? b.itemId);
        return na.localeCompare(nb);
      });
    }
    return list;
  }, [saveState.overflowStash, overflowSearch, overflowTier, overflowKind, overflowSort]);

  const getOverflowClaimQty = (instanceId: string, maxQty: number): number => {
    const raw = overflowQtys[instanceId];
    if (raw === undefined || raw === '') return maxQty;
    return Math.max(1, Math.min(maxQty, Math.floor(Number(raw) || 1)));
  };

  const derived = useMemo(
    () => computeCharacterDerivedStats(activeChar, contentRegistry),
    [activeChar]
  );

  const getCombinedCount = (itemId: string) =>
    countCombinedItemQty(activeChar.inventory, saveState.sharedBank.items, itemId);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeChar.inventory.filter((inst) => {
      const def = contentRegistry.items.get(inst.itemId);
      if (!matchesInvFilter(def, filterKind)) return false;
      if (!q) return true;
      const name = def ? contentRegistry.strings.t(def.nameKey).toLowerCase() : inst.itemId;
      return name.includes(q) || inst.tier.includes(q);
    });
  }, [activeChar.inventory, filterKind, search]);

  const foodCdTicks = activeChar.foodCooldownTicks ?? 0;
  const carriedCount = activeChar.inventory.length;
  const isBagFull = carriedCount >= maxInvSlots;
  const totalAvailableGold = activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);

  return (
    <div className="space-y-6">
      <LoadoutAndRepairBar
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
      />

      <AffixAndHeirloomPanel
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
      />

      {/* Two-Tab Equipment Window (Combat vs Lifeskill) */}
      <section
        data-testid="equipment-window-section"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sword className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Equipment Loadouts — {viewedEquipTab === 'combat' ? 'Combat' : 'Lifeskill'} Tab
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Switching tabs previews gear without changing your active loadout until you click Set Active
              </p>
            </div>
          </div>

          {/* Two-Tab Switcher (View-Only) + Explicit Set Active + Per-Tab Auto-Equip */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Equipment Loadout Tabs"
              className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewedEquipTab === 'combat'}
                data-testid="equipment-tab-combat"
                onClick={() => setViewedEquipTab('combat')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  viewedEquipTab === 'combat'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sword className="h-3.5 w-3.5" />
                Combat
                {activeDomain === 'combat' && (
                  <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-black/25 font-mono-num">
                    Active
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewedEquipTab === 'lifeskill'}
                data-testid="equipment-tab-lifeskill"
                onClick={() => setViewedEquipTab('lifeskill')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  viewedEquipTab === 'lifeskill'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Wrench className="h-3.5 w-3.5" />
                Lifeskill
                {activeDomain === 'lifeskill' && (
                  <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-black/25 font-mono-num">
                    Active
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              data-testid="equipment-set-active-btn"
              disabled={swapLocked || viewedEquipTab === activeDomain}
              onClick={() => sendIntent({ type: 'SET_ACTIVE_LOADOUT', domain: viewedEquipTab })}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                viewedEquipTab === activeDomain
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
              }`}
            >
              {viewedEquipTab === activeDomain ? 'Active Loadout' : `Set Active (${viewedEquipTab === 'combat' ? 'Combat' : 'Lifeskill'})`}
            </button>

            <button
              type="button"
              data-testid={viewedEquipTab === 'combat' ? 'loadout-combat-btn' : 'loadout-lifeskill-btn'}
              disabled={swapLocked}
              title={
                swapLocked
                  ? 'Gear swaps locked during Abyssal dungeon run'
                  : viewedEquipTab === 'combat'
                    ? 'Auto-equip best eligible Combat gear into the Combat tab'
                    : 'Auto-equip best Lifeskill gear & Tool Belt tools into the Lifeskill tab'
              }
              onClick={() =>
                sendIntent({
                  type: 'AUTO_EQUIP_LOADOUT',
                  loadout: viewedEquipTab,
                  activate: viewedEquipTab === activeDomain,
                })
              }
              className="min-h-[36px] px-3.5 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--accent-gold)]/25 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {viewedEquipTab === 'combat' ? 'Auto-Equip Combat' : 'Auto-Equip Lifeskill'}
            </button>
          </div>
        </div>

        {/* Always-Unlocked Auto-Equip on Loot/Craft/Level-Up Toggle */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Automatic Upgrade Equipper
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Automatically equips eligible upgrades into your active {activeDomain === 'lifeskill' ? 'Lifeskill' : 'Combat'} loadout after loot drops, crafts, and level-ups (respects locked items &amp; domain isolation).
            </p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold">
            <input
              type="checkbox"
              checked={!!saveState.settings.autoEquipBestGearEnabled}
              onChange={(e) =>
                sendIntent({
                  type: 'UPDATE_SETTINGS',
                  patch: { autoEquipBestGearEnabled: e.target.checked },
                })
              }
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Auto-Equip on Loot/Craft/Level-Up
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {[
            { label: 'Attack', value: derived.attack },
            { label: 'Strength', value: derived.strength },
            { label: 'Defense', value: derived.defense },
            { label: 'Armor', value: derived.armor },
            { label: 'Magic', value: derived.magicPower },
            { label: 'Luck', value: derived.luck },
            { label: 'Offense Power', value: derived.effectiveAttackPower },
            { label: 'Guard Rating', value: derived.effectiveDefenseRating },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2"
            >
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                {stat.label}
              </div>
              <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* 12 Modular Equipment Slots for the Currently Viewed Tab (Combat or Lifeskill) */}
        <div
          className="space-y-3"
          data-testid={`equipment-13-slot-grid`}
          data-viewed-domain={viewedEquipTab}
        >
          {SLOT_GROUPS.map((group) => {
            const mainHandDef = viewedEquipMap.main_hand
              ? contentRegistry.items.get(viewedEquipMap.main_hand.itemId)
              : undefined;
            const twoHandedEquipped = Boolean(mainHandDef?.isTwoHanded);
            return (
              <div key={group.title} className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {group.title}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {group.slots.map((slot) => {
                    const inst = viewedEquipMap[slot];
                    const itemDef = inst ? contentRegistry.items.get(inst.itemId) : undefined;
                    const tierDef = inst ? contentRegistry.itemTiers.get(inst.tier) : undefined;
                    const setDef = itemDef?.setId
                      ? contentRegistry.sets.get(itemDef.setId)
                      : undefined;
                    const occupiedBy2H = slot === 'off_hand' && !inst && twoHandedEquipped;
                    const maxDur = inst?.maxDurability ?? itemDef?.baseDurability ?? 0;
                    const curDur = inst?.durability ?? maxDur;
                    const durPct =
                      maxDur > 0 ? Math.max(0, Math.min(100, Math.round((curDur / maxDur) * 100))) : 100;
                    const repairCost =
                      inst && itemDef && maxDur > 0 ? computeRepairCost(itemDef, inst, 'workshop') : null;
                    const salvage =
                      inst && itemDef ? computeSalvageOutputs(itemDef, inst.tier, contentRegistry) : null;
                    const canRepair =
                      !!repairCost &&
                      repairCost.needed > 0 &&
                      activeChar.carriedGold >= repairCost.goldCost &&
                      (!repairCost.materialItemId ||
                        getCombinedCount(repairCost.materialItemId) >= repairCost.materialQty);
                    const broken = inst ? isItemBroken(inst) : false;

                    return (
                      <div
                        key={slot}
                        data-testid={`equip-slot-${slot}`}
                        className={`rounded-xl border bg-[var(--bg-elevated)] p-2.5 space-y-2 flex flex-col justify-between ${
                          broken ? 'border-red-500/70' : 'border-[var(--border-hairline)]'
                        }`}
                        style={{
                          borderColor: broken ? undefined : tierDef ? `${tierDef.colorHex}55` : undefined,
                        }}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                              {SLOT_LABELS[slot]}
                            </span>
                            {broken ? (
                              <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border border-red-500/60 bg-red-500/15 text-red-300 font-bold">
                                Broken (-99%)
                              </span>
                            ) : occupiedBy2H ? (
                              <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border border-amber-500/50 bg-amber-500/15 text-amber-300 font-semibold">
                                2H Occupied
                              </span>
                            ) : (
                              tierDef && (
                                <span
                                  className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border"
                                  style={{ color: tierDef.colorHex, borderColor: `${tierDef.colorHex}55` }}
                                >
                                  {contentRegistry.strings.t(tierDef.nameKey)}
                                </span>
                              )
                            )}
                          </div>

                          {inst && itemDef ? (
                            <>
                              <div className="flex items-center gap-2">
                                <AssetCrest
                                  imageKey={itemDef.imageKey}
                                  alt={contentRegistry.strings.t(itemDef.nameKey)}
                                  sizeClass="w-8 h-8"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">
                                    {contentRegistry.strings.t(itemDef.nameKey)}
                                    {itemDef.isTwoHanded ? ' (2H)' : ''}
                                  </div>
                                  {setDef && (
                                    <div className="text-[10px] text-emerald-300 truncate">
                                      Set: {contentRegistry.strings.t(setDef.nameKey)}
                                    </div>
                                  )}
                                  <div className="text-[10px] font-mono-num text-[var(--accent-gold)] truncate">
                                    {broken
                                      ? 'Broken (-99% — Repair)'
                                      : formatItemStatsSummary(itemDef, tierDef?.statMult ?? 1)}
                                  </div>
                                </div>
                              </div>
                              {maxDur > 0 && (
                                <div className="space-y-0.5">
                                  <div className="flex justify-between text-[10px] font-mono-num text-[var(--text-secondary)]">
                                    <span>{broken ? 'Broken — Repair' : 'Dur'}</span>
                                    <span className={broken ? 'text-red-300 font-bold' : ''}>
                                      {curDur}/{maxDur}
                                    </span>
                                  </div>
                                  <div className="h-1 w-full rounded-full bg-black/25 overflow-hidden">
                                    <div
                                      className="h-full origin-left"
                                      style={{
                                        transform: `scaleX(${durPct / 100})`,
                                        backgroundColor: durPct > 25 ? '#10B981' : '#EF4444',
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-[11px] text-[var(--text-secondary)] py-2">
                              {occupiedBy2H
                                ? 'Held by Two-Handed Main Hand weapon'
                                : `Empty ${SLOT_LABELS[slot]} slot`}
                            </div>
                          )}
                        </div>

                        {inst && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            <button
                              type="button"
                              disabled={
                                isBagFull &&
                                !canFitItemsInContainer(
                                  activeChar.inventory,
                                  [
                                    {
                                      itemId: inst.itemId,
                                      tier: inst.tier,
                                      quantity: 1,
                                      durability: inst.durability,
                                      maxDurability: inst.maxDurability,
                                      enchantmentIds: inst.enchantmentIds,
                                      uniqueEffectId: inst.uniqueEffectId,
                                      upgradeLevel: inst.upgradeLevel,
                                    },
                                  ],
                                  maxInvSlots,
                                  contentRegistry
                                )
                              }
                              title={
                                isBagFull
                                  ? `Inventory Full (${carriedCount}/${maxInvSlots})`
                                  : 'Unequip to inventory'
                              }
                              onClick={() =>
                                sendIntent({
                                  type: 'UNEQUIP_SLOT',
                                  slot,
                                  isToolSlot: false,
                                  targetDomain: viewedEquipTab,
                                })
                              }
                              className="flex-1 min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium hover:border-[var(--accent-gold)] disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              Unequip
                            </button>
                            {repairCost && repairCost.needed > 0 && (
                              <button
                                type="button"
                                disabled={!canRepair}
                                onClick={() =>
                                  sendIntent({
                                    type: 'REPAIR_EQUIPPED_ITEM',
                                    slot,
                                    mode: 'workshop',
                                  })
                                }
                                className="min-h-[30px] px-2 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45"
                              >
                                Fix ({repairCost.goldCost}g)
                              </button>
                            )}
                            {salvage && salvage.returnedItems.length > 0 && (
                              <button
                                type="button"
                                aria-label={`Salvage equipped ${slot}`}
                                title={
                                  itemDef
                                    ? `Salvage equipped item (+${
                                        resolveSalvageXpPreview({
                                          itemDef,
                                          tierId: inst.tier,
                                          quantity: 1,
                                          character: activeChar,
                                          account: saveState.account,
                                          registry: contentRegistry,
                                        }).totalXp
                                      } Salvaging XP)`
                                    : 'Salvage equipped item'
                                }
                                onClick={() => sendIntent({ type: 'SALVAGE_EQUIPPED_ITEM', slot })}
                                className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] hover:border-[var(--accent-gold)]"
                              >
                                <Recycle className="h-3 w-3 text-[var(--accent-gold)]" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Equipment Set Bonuses Summary */}
        <div
          data-testid="active-set-bonuses-panel"
          className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
              <h3 className="font-display text-sm font-bold">
                Active Set Bonuses ({derived.activeSetBonuses.sets.length})
              </h3>
            </div>
            <span className="text-[11px] text-[var(--text-secondary)]">
              2pc/4pc Armor · 2pc/4pc/6pc Jewelry · 1pc 2H / 2pc Weapon · 2/4/6/8/10pc Unified Non-Combat + Tool Belt Synergy
            </span>
          </div>
          {derived.activeSetBonuses.sets.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No set pieces equipped yet. Craft or loot Class, Subclass, Weapon, or Unified
              Pathfinder Artisan set pieces to activate multi-piece bonuses.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {derived.activeSetBonuses.sets.map((entry) => {
                const isUnified = entry.setDef.archetypeTag === 'non_combat_unified';
                const hasToolBeltMaster = Boolean(
                  isUnified &&
                    entry.matchingToolEquipped &&
                    entry.activeBonuses.some((b) => b.requiresToolBeltSynergy)
                );
                const displayTotal = isUnified ? 10 : entry.totalPieces;
                return (
                  <div
                    key={entry.setId}
                    className={`rounded-xl border p-3 space-y-1.5 ${
                      hasToolBeltMaster
                        ? 'border-emerald-400/60 bg-emerald-500/10'
                        : 'border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-[var(--accent-gold)]">
                        {contentRegistry.strings.t(entry.setDef.nameKey)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isUnified && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300">
                            All 126 Non-Combat · x{(entry.unifiedScaleMult ?? 1).toFixed(2)}
                          </span>
                        )}
                        {hasToolBeltMaster && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
                            Tool Belt Master ({entry.toolBeltSynergyCount ?? 0} tools · T
                            {(entry.toolBeltSynergyTierAvg ?? 1).toFixed(1)})
                          </span>
                        )}
                        <span className="text-[11px] font-mono-num px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-bold">
                          ({entry.effectivePieces}/{displayTotal})
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {entry.setDef.bonuses.map((bonus) => {
                        const scope = bonus.bonusSlotScope ?? 'all';
                        const isActive = entry.activeBonuses.some(
                          (b) =>
                            b.requiredPieces === bonus.requiredPieces &&
                            (b.bonusSlotScope ?? 'all') === scope &&
                            Boolean(b.requiresToolBeltSynergy) ===
                              Boolean(bonus.requiresToolBeltSynergy)
                        );
                        return (
                          <div
                            key={`${entry.setId}-${bonus.requiredPieces}-${scope}-${bonus.requiresToolBeltSynergy ? 'tb' : 'std'}`}
                            className={`text-[11px] ${
                              isActive
                                ? 'text-emerald-300 font-medium'
                                : 'text-[var(--text-secondary)] opacity-70'
                            }`}
                          >
                            <span className="font-mono-num font-bold">
                              [{bonus.requiredPieces}pc{bonus.requiresToolBeltSynergy ? '+Belt' : ''}]
                            </span>{' '}
                            {bonus.description}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Dynamic Tool Belt (Lives Strictly Inside Lifeskill Tab) */}
        {viewedEquipTab === 'lifeskill' && (
        <div data-testid="lifeskill-toolbelt-panel" className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[var(--accent-gold)]" />
              <h3 className="font-display text-sm font-bold">
                Tool Belt ({TOOL_BELT_SLOTS.filter((t) => !!activeChar.toolBelt[t]).length}/
                {TOOL_BELT_SLOTS.length} Equipped)
              </h3>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
            {[...TOOL_BELT_SLOTS]
              .sort((a, b) => (activeChar.toolBelt[a] ? 0 : 1) - (activeChar.toolBelt[b] ? 0 : 1))
              .map((toolType) => {
              const inst = activeChar.toolBelt[toolType];
              const itemDef = inst ? contentRegistry.items.get(inst.itemId) : undefined;
              const toolDef = inst
                ? contentRegistry.tools.all().find((t) => t.itemId === inst.itemId)
                : undefined;
              const tierDef = inst ? contentRegistry.itemTiers.get(inst.tier) : undefined;
              const lockedMidCycle = isToolTypeLockedByActiveOrPassive(activeChar, toolType);
              const cost = inst && itemDef ? computeRepairCost(itemDef, inst, 'workshop') : null;
              const canRepair =
                !!cost &&
                cost.needed > 0 &&
                activeChar.carriedGold >= cost.goldCost &&
                (!cost.materialItemId || getCombinedCount(cost.materialItemId) >= cost.materialQty);
              const toolBroken = inst ? isItemBroken(inst) : false;

              return (
                <div
                  key={toolType}
                  className={`rounded-xl border bg-[var(--bg-elevated)] p-2.5 space-y-1.5 ${
                    toolBroken ? 'border-red-500/70' : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
                      {toolType}
                    </span>
                    {toolBroken ? (
                      <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded border border-red-500/60 bg-red-500/15 text-red-300 font-bold">
                        Broken (-99%)
                      </span>
                    ) : (
                      tierDef && (
                        <span className="text-[10px] font-mono-num" style={{ color: tierDef.colorHex }}>
                          {contentRegistry.strings.t(tierDef.nameKey)}
                        </span>
                      )
                    )}
                  </div>
                  {inst && itemDef && toolDef ? (
                    <>
                      <div className="text-xs font-semibold truncate">
                        {contentRegistry.strings.t(itemDef.nameKey)}
                      </div>
                      <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                        {toolBroken
                          ? 'Broken (-99% — Repair to restore full bonuses)'
                          : `T${toolDef.tier} · +${toolDef.speedBonusPct}% spd · ${inst.durability ?? 0}/${inst.maxDurability ?? toolDef.maxDurability} dur`}
                      </div>
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={lockedMidCycle}
                          title={
                            lockedMidCycle
                              ? 'Active cycle requires this tool type'
                              : 'Unequip to inventory'
                          }
                          onClick={() =>
                            sendIntent({
                              type: 'UNEQUIP_SLOT',
                              slot: toolType,
                              isToolSlot: true,
                            })
                          }
                          className="flex-1 min-h-[28px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] disabled:opacity-45"
                        >
                          {lockedMidCycle ? 'In Use' : 'Unequip'}
                        </button>
                        {cost && cost.needed > 0 && (
                          <button
                            type="button"
                            disabled={!canRepair}
                            onClick={() =>
                              sendIntent({
                                type: 'REPAIR_TOOL',
                                toolType,
                                mode: 'workshop',
                              })
                            }
                            className="min-h-[28px] px-2 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45"
                          >
                            Fix ({cost.goldCost}g)
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] text-[var(--text-secondary)] py-1.5">
                      No {toolType} equipped
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        )}
      </section>

      {/* Overflow Stash / Mailbox Panel (8D — Search, Filter, Sort, Partial Claim, Bulk Sell/Salvage) */}
      {saveState.overflowStash.length > 0 && (
        <section
          data-testid="overflow-stash-panel"
          className="rounded-2xl border border-amber-500/45 bg-amber-500/5 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-5 w-5 text-amber-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-amber-200">
                  Overflow Stash / Mailbox ({filteredOverflowItems.length}/{saveState.overflowStash.length} Stacks)
                </h2>
                <p className="text-xs text-amber-200/80">
                  Filter, partial-claim to Bag or Bank, or bulk-sell/salvage overflow stacks directly (zero item loss).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => sendIntent({ type: 'CLAIM_ALL_OVERFLOW' })}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
              >
                Claim All Available
              </button>
              <button
                type="button"
                onClick={() => {
                  const shopId =
                    contentRegistry.shops.get('shop_oakhaven_outfitter')?.id ??
                    contentRegistry.shops.all()[0]?.id;
                  if (!shopId) return;
                  sendIntent({
                    type: 'SHOP_SELL_BULK',
                    shopId,
                    source: 'overflow',
                    filter: {
                      categories: ['junk', 'gear', 'material', 'consumable'],
                      tiers: overflowTier === 'all' ? [...ALL_ITEM_TIERS] : [overflowTier],
                    },
                    sendProceedsToBank: true,
                  });
                }}
                className="min-h-[34px] px-2.5 rounded-lg border border-amber-500/45 bg-amber-500/15 text-amber-200 text-xs font-semibold"
              >
                Bulk Sell ({overflowTier === 'all' ? 'All Tiers' : overflowTier})
              </button>
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'BULK_SALVAGE',
                    source: 'overflow',
                    filter: {
                      categories: ['gear'],
                      tiers: overflowTier === 'all' ? [...ALL_ITEM_TIERS] : [overflowTier],
                    },
                  })
                }
                className="min-h-[34px] px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-200 text-xs font-semibold"
              >
                Bulk Salvage Gear
              </button>
            </div>
          </div>

          {/* Overflow Search, Rarity, Kind & Sort Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={overflowSearch}
              onChange={(e) => setOverflowSearch(e.target.value)}
              placeholder="Search overflow..."
              aria-label="Search overflow stash"
              className="flex-1 min-w-[140px] min-h-[32px] px-2.5 rounded-lg border border-amber-500/35 bg-[var(--bg-surface)] text-xs"
            />
            <select
              aria-label="Filter overflow rarity"
              value={overflowTier}
              onChange={(e) => setOverflowTier(e.target.value as 'all' | ItemTierId)}
              className="min-h-[32px] px-2 rounded-lg border border-amber-500/35 bg-[var(--bg-surface)] text-xs"
            >
              <option value="all">All Rarities</option>
              {ALL_ITEM_TIERS.map((t) => (
                <option key={t} value={t}>
                  {contentRegistry.strings.t(contentRegistry.itemTiers.get(t)?.nameKey ?? t)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter overflow kind"
              value={overflowKind}
              onChange={(e) => setOverflowKind(e.target.value as InvFilterKind)}
              className="min-h-[32px] px-2 rounded-lg border border-amber-500/35 bg-[var(--bg-surface)] text-xs"
            >
              <option value="all">All Types</option>
              <option value="material">Materials</option>
              <option value="equipment">Equipment</option>
              <option value="tool">Tools</option>
              <option value="consumable">Consumables</option>
            </select>
            <select
              aria-label="Sort overflow"
              value={overflowSort}
              onChange={(e) => setOverflowSort(e.target.value as 'newest' | 'tier' | 'qty' | 'name')}
              className="min-h-[32px] px-2 rounded-lg border border-amber-500/35 bg-[var(--bg-surface)] text-xs"
            >
              <option value="newest">Sort: Newest</option>
              <option value="tier">Sort: Highest Rarity</option>
              <option value="qty">Sort: Quantity</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
            {filteredOverflowItems.map((inst) => {
              const def = contentRegistry.items.get(inst.itemId);
              const tierDef = contentRegistry.itemTiers.get(inst.tier);
              const claimQty = getOverflowClaimQty(inst.instanceId, inst.quantity);
              return (
                <div
                  key={inst.instanceId}
                  className="rounded-xl border border-amber-500/30 bg-[var(--bg-surface)] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        title={`Exact quantity: ${formatExactNumber(inst.quantity)}`}
                        className="text-xs font-semibold truncate"
                      >
                        {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId} ×
                        {formatCompactNumber(inst.quantity)}
                      </div>
                      <div className="text-[10px] font-mono-num flex items-center gap-1" style={{ color: tierDef?.colorHex }}>
                        <RarityMarker tier={inst.tier} />
                        <span>{tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Discard overflow item"
                      onClick={() => setDiscardTarget({ source: 'overflow', inst })}
                      className="min-h-[26px] px-1.5 rounded-md border border-red-500/30 text-red-300 shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {inst.quantity > 1 && (
                      <>
                        <input
                          type="number"
                          min={1}
                          max={inst.quantity}
                          aria-label={`Claim quantity for ${def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}`}
                          value={overflowQtys[inst.instanceId] ?? String(inst.quantity)}
                          onChange={(e) =>
                            setOverflowQtys((prev) => ({
                              ...prev,
                              [inst.instanceId]: e.target.value,
                            }))
                          }
                          className="w-14 min-h-[26px] px-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            sendIntent({
                              type: 'CLAIM_OVERFLOW_ITEM',
                              instanceId: inst.instanceId,
                              destination: 'inventory',
                              quantity: 1,
                            })
                          }
                          className="min-h-[26px] px-1.5 rounded-md border border-[var(--border-hairline)] text-[10px] font-mono-num"
                        >
                          1→Bag
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        sendIntent({
                          type: 'CLAIM_OVERFLOW_ITEM',
                          instanceId: inst.instanceId,
                          destination: 'inventory',
                          quantity: claimQty,
                        })
                      }
                      className="min-h-[26px] px-2 rounded-md bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold"
                    >
                      To Bag
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendIntent({
                          type: 'CLAIM_OVERFLOW_ITEM',
                          instanceId: inst.instanceId,
                          destination: 'bank',
                          quantity: claimQty,
                        })
                      }
                      className="min-h-[26px] px-2 rounded-md border border-[var(--border-hairline)] text-[11px]"
                    >
                      To Bank
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Carried Inventory (At-Risk · Expandable up to 500 Slots) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold">
                  Carried Inventory: {carriedCount} / {maxInvSlots} Slots
                </h2>
                <span
                  className={`text-[10px] font-mono-num px-2 py-0.5 rounded-md border font-semibold ${getCarriedCapBadgeClass(carriedCount, maxInvSlots)}`}
                >
                  {isBagFull
                    ? `FULL (${carriedCount}/${maxInvSlots})`
                    : carriedCount >= Math.floor(maxInvSlots * 0.8)
                      ? 'Near Cap'
                      : 'Capacity OK'}
                </span>
                <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-300">
                  Carried · At-Risk on Death
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Expandable per character up to {MAX_INVENTORY_SLOTS} slots · Overflow Stash catches any excess safely
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" data-testid="carried-inventory-expand-controls">
            {maxInvSlots >= MAX_INVENTORY_SLOTS ? (
              <span
                data-testid="carried-inventory-max-badge"
                className="min-h-[34px] px-3 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 text-xs font-bold inline-flex items-center"
              >
                Max ({MAX_INVENTORY_SLOTS} Slots)
              </span>
            ) : (
              SLOT_EXPANSION_PACK_SIZES.map((packSize) => {
                const effPack = Math.min(packSize, MAX_INVENTORY_SLOTS - maxInvSlots);
                const cost = getInventoryExpandCost(maxInvSlots, effPack);
                const canAfford = effPack > 0 && totalAvailableGold >= cost;
                return (
                  <button
                    key={packSize}
                    type="button"
                    data-testid={`expand-inventory-${packSize}`}
                    disabled={!canAfford}
                    onClick={() => sendIntent({ type: 'EXPAND_CARRIED_INVENTORY', packSize })}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[var(--accent-gold)]/20"
                  >
                    <Plus className="h-3 w-3" />+{effPack} ({formatCompactNumber(cost)}g)
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => sendIntent({ type: 'MERGE_INVENTORY_STACKS' })}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-medium hover:border-[var(--accent-gold)]"
            >
              Compact / Merge All Stacks
            </button>
            <select
              aria-label="Sort inventory"
              value={sortMode}
              onChange={(e) => {
                const next = e.target.value as ItemSortMode;
                setSortMode(next);
                sendIntent({ type: 'SORT_INVENTORY', mode: next });
              }}
              className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 text-xs"
            >
              <option value="newest">Sort: Newest</option>
              <option value="tier">Sort: Tier</option>
              <option value="value">Sort: Value</option>
              <option value="qty">Sort: Quantity</option>
              <option value="type">Sort: Type</option>
              <option value="name">Sort: Name</option>
            </select>
        </div>

        {/* Auto-Actions When Full Settings */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex flex-wrap items-center gap-4 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">Auto-Actions When Full:</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!saveState.settings.autoDiscardPoorLoot}
              onChange={(e) =>
                sendIntent({
                  type: 'UPDATE_SETTINGS',
                  patch: { autoDiscardPoorLoot: e.target.checked },
                })
              }
              className="accent-[var(--accent-gold)]"
            />
            Auto-discard Poor loot
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!saveState.settings.autoDiscardCommonLoot}
              onChange={(e) =>
                sendIntent({
                  type: 'UPDATE_SETTINGS',
                  patch: { autoDiscardCommonLoot: e.target.checked },
                })
              }
              className="accent-[var(--accent-gold)]"
            />
            Auto-discard Common loot
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={!!saveState.settings.autoSellJunkWhenFull}
              onChange={(e) =>
                sendIntent({
                  type: 'UPDATE_SETTINGS',
                  patch: { autoSellJunkWhenFull: e.target.checked },
                })
              }
              className="accent-[var(--accent-gold)]"
            />
            Auto-sell junk when full
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items or tier..."
              className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'equipment', label: 'Gear' },
                { id: 'tool', label: 'Tools' },
                { id: 'consumable', label: 'Food' },
                { id: 'material', label: 'Materials' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterKind(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg ${
                  filterKind === f.id
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)] py-3">
            No carried items match your filter. Gather resources, craft gear, or visit the Oakhaven
            Outfitter shop.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredItems.map((inst) => {
              const itemDef = contentRegistry.items.get(inst.itemId);
              const tierDef = contentRegistry.itemTiers.get(inst.tier);
              const unitVal = computeItemUnitValue(inst.itemId, inst.tier, contentRegistry);
              const salvage = itemDef
                ? computeSalvageOutputs(itemDef, inst.tier, contentRegistry)
                : null;
              const isTool = itemDef?.kind === 'tool';
              const isEquip = itemDef?.kind === 'equipment';
              const isFood = itemDef?.kind === 'consumable' && !!itemDef.consumeEffect?.healHp;
              const equipCheck =
                isEquip && itemDef
                  ? checkEquipEligibility(itemDef, inst, activeChar, contentRegistry)
                  : null;
              const bankFull = !canFitItemsInContainer(
                saveState.sharedBank.items,
                [
                  {
                    itemId: inst.itemId,
                    tier: inst.tier,
                    quantity: inst.quantity,
                    durability: inst.durability,
                    maxDurability: inst.maxDurability,
                    enchantmentIds: inst.enchantmentIds,
                    uniqueEffectId: inst.uniqueEffectId,
                    upgradeLevel: inst.upgradeLevel,
                  },
                ],
                saveState.sharedBank.maxSlots,
                contentRegistry
              );

              return (
                <div
                  key={inst.instanceId}
                  className="rounded-xl border bg-[var(--bg-elevated)] p-3 space-y-2"
                  style={{ borderColor: tierDef ? `${tierDef.colorHex}55` : undefined }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AssetCrest
                        imageKey={itemDef?.imageKey ?? 'item_ingot'}
                        alt={itemDef ? contentRegistry.strings.t(itemDef.nameKey) : inst.itemId}
                        sizeClass="w-9 h-9"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">
                            {itemDef ? contentRegistry.strings.t(itemDef.nameKey) : inst.itemId}
                          </span>
                          <span
                            title={`Exact quantity: ${formatExactNumber(inst.quantity)}`}
                            className="text-xs font-mono-num text-[var(--accent-gold)] shrink-0"
                          >
                            ×{formatCompactNumber(inst.quantity)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-num">
                          {tierDef && (
                            <span className="inline-flex items-center gap-1" style={{ color: tierDef.colorHex }}>
                              <RarityMarker tier={inst.tier} />
                              <span>{contentRegistry.strings.t(tierDef.nameKey)}</span>
                            </span>
                          )}
                          <span
                            title={
                              inst.quantity > 1
                                ? `Unit: ${formatExactNumber(unitVal)}g · Stack total (${formatExactNumber(inst.quantity)}): ${formatExactNumber(unitVal * inst.quantity)}g`
                                : `Value: ${formatExactNumber(unitVal)}g`
                            }
                            className="text-[var(--text-secondary)]"
                          >
                            {formatCompactNumber(unitVal)}g ea
                            {inst.quantity > 1
                              ? ` (${formatCompactNumber(unitVal * inst.quantity)}g)`
                              : ''}
                          </span>
                          {inst.durability !== undefined && inst.maxDurability !== undefined && (
                            <span className="text-[var(--text-secondary)]">
                              · {inst.durability}/{inst.maxDurability} dur
                            </span>
                          )}
                          {itemDef?.setId && (
                            <span className="text-emerald-300 font-sans">
                              · {contentRegistry.strings.t(contentRegistry.sets.get(itemDef.setId)?.nameKey ?? itemDef.setId)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onOpenInCodex && (
                        <button
                          type="button"
                          aria-label="Open item in Codex"
                          title="Open in Codex"
                          onClick={() => onOpenInCodex(inst.itemId, 'materials')}
                          className="p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--accent-gold)] hover:border-[var(--accent-gold)]"
                        >
                          <BookOpen className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={inst.locked ? 'Unlock item' : 'Lock item'}
                        title={
                          inst.locked
                            ? 'Locked (protected from Sell/Salvage/Discard/Auto-Equip)'
                            : 'Lock / Favorite item'
                        }
                        onClick={() =>
                          sendIntent({
                            type: 'TOGGLE_ITEM_LOCK',
                            source: 'inventory',
                            instanceId: inst.instanceId,
                          })
                        }
                        className={`p-1.5 rounded-lg border ${
                          inst.locked
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {inst.locked ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!!inst.locked}
                        aria-label="Discard item"
                        title={inst.locked ? 'Unlock before discarding' : 'Discard item'}
                        onClick={() => setDiscardTarget({ source: 'inventory', inst })}
                        className="p-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {itemDef && (
                    <div className="text-[10px] text-[var(--text-secondary)] font-mono-num truncate">
                      {itemDef.equipSlot ? `[${SLOT_LABELS[itemDef.equipSlot]}] ` : ''}
                      {formatItemStatsSummary(itemDef, tierDef?.statMult ?? 1)}
                    </div>
                  )}

                  {equipCheck && !equipCheck.canEquip && (
                    <div className="inline-flex items-center gap-1 text-[10px] text-amber-300 font-mono-num">
                      <Lock className="h-3 w-3 shrink-0" />
                      {equipCheck.reason}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {isTool && (
                      <button
                        type="button"
                        onClick={() =>
                          sendIntent({ type: 'EQUIP_TOOL', instanceId: inst.instanceId })
                        }
                        className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold"
                      >
                        Equip Tool
                      </button>
                    )}
                    {isEquip && (
                      <button
                        type="button"
                        disabled={!equipCheck?.canEquip}
                        title={equipCheck?.reason}
                        onClick={() =>
                          sendIntent({ type: 'EQUIP_ITEM', instanceId: inst.instanceId })
                        }
                        className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Equip
                      </button>
                    )}
                    {isFood && (
                      <button
                        type="button"
                        disabled={foodCdTicks > 0 || activeChar.hp >= derived.maxHp}
                        onClick={() =>
                          sendIntent({ type: 'CONSUME_ITEM', instanceId: inst.instanceId })
                        }
                        className="min-h-[30px] px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45"
                      >
                        <Utensils className="h-3 w-3" />
                        Eat
                      </button>
                    )}
                    {inst.quantity > 1 && (
                      <button
                        type="button"
                        disabled={isBagFull}
                        title={
                          isBagFull
                            ? `Inventory Full (${carriedCount}/${maxInvSlots})`
                            : 'Split stack'
                        }
                        onClick={() =>
                          sendIntent({
                            type: 'SPLIT_ITEM_STACK',
                            instanceId: inst.instanceId,
                            splitQty: Math.floor(inst.quantity / 2),
                            target: 'inventory',
                          })
                        }
                        className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] flex items-center gap-1 hover:border-[var(--accent-gold)] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Split className="h-3 w-3" />
                        Split
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={bankFull || Boolean(inst.legacyClamped)}
                      title={
                        inst.legacyClamped
                          ? LEGACY_CLAMPED_BANK_DEPOSIT_REASON
                          : bankFull
                            ? 'Shared Bank Full'
                            : 'Deposit to Shared Bank'
                      }
                      onClick={() =>
                        sendIntent({
                          type: 'DEPOSIT_TO_BANK',
                          instanceId: inst.instanceId,
                        })
                      }
                      className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] disabled:opacity-45 disabled:cursor-not-allowed hover:border-[var(--accent-gold)]"
                    >
                      {inst.legacyClamped ? 'Bank Locked' : 'To Bank'}
                    </button>
                    {salvage && salvage.returnedItems.length > 0 && (
                      <button
                        type="button"
                        disabled={!!inst.locked}
                        aria-label="Salvage item"
                        title={
                          inst.locked
                            ? 'Locked item cannot be salvaged'
                            : itemDef
                              ? `Salvage 1 item for materials & +${
                                  resolveSalvageXpPreview({
                                    itemDef,
                                    tierId: inst.tier,
                                    quantity: 1,
                                    character: activeChar,
                                    account: saveState.account,
                                    registry: contentRegistry,
                                  }).totalXp
                                } Salvaging XP`
                              : 'Salvage 1 item for materials & Salvaging XP'
                        }
                        onClick={() =>
                          sendIntent({
                            type: 'SALVAGE_ITEM',
                            instanceId: inst.instanceId,
                            quantity: 1,
                          })
                        }
                        className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] hover:border-[var(--accent-gold)] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Recycle className="h-3 w-3 text-[var(--accent-gold)]" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Inventory Bulk Salvage Tooling */}
      <section
        data-testid="inventory-bulk-salvage-panel"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Recycle className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">Bulk Salvage Tooling</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Dismantle unlocked surplus items into crafting materials &amp; Salvaging skill XP.
                Equipped gear, Tool Belt tools, quest/lore items, and locked items are always protected.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {saveState.overflowStash.length > 0 && (
              <>
                <button
                  type="button"
                  data-testid="bulk-salvage-source-inventory"
                  onClick={() => setBulkSalvageSource('inventory')}
                  className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                    effectiveBulkSalvageSource === 'inventory'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  Bag ({activeChar.inventory.length})
                </button>
                <button
                  type="button"
                  data-testid="bulk-salvage-source-overflow"
                  onClick={() => setBulkSalvageSource('overflow')}
                  className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                    effectiveBulkSalvageSource === 'overflow'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  Overflow ({saveState.overflowStash.length})
                </button>
              </>
            )}
          </div>
        </div>

        {/* Presets & Named Rulesets */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {SALVAGE_RULESET_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                data-testid={`salvage-ruleset-${preset.id}`}
                onClick={() => setBulkSalvageFilter({ ...preset.filter, categories: [...preset.filter.categories], tiers: [...preset.filter.tiers] })}
                className="min-h-[30px] px-2.5 rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
              >
                {preset.label}
              </button>
            ))}
            {SALVAGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setBulkSalvageFilter(preset.filter)}
                className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={(bulkSalvageFilter.minAffixCountToProtect ?? 0) > 0}
                onChange={(e) =>
                  setBulkSalvageFilter((prev) => ({
                    ...prev,
                    minAffixCountToProtect: e.target.checked ? 1 : 0,
                  }))
                }
                className="accent-[var(--accent-gold)]"
              />
              Protect affixed/enchanted gear
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={!!bulkSalvageFilter.protectMatchingClassGear}
                onChange={(e) =>
                  setBulkSalvageFilter((prev) => ({
                    ...prev,
                    protectMatchingClassGear: e.target.checked,
                  }))
                }
                className="accent-[var(--accent-gold)]"
              />
              Protect matching class gear
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={!!bulkSalvageFilter.protectLifeskillGear}
                onChange={(e) =>
                  setBulkSalvageFilter((prev) => ({
                    ...prev,
                    protectLifeskillGear: e.target.checked,
                  }))
                }
                className="accent-[var(--accent-gold)]"
              />
              Protect lifeskill/profession gear
            </label>
            <span className="text-[10px] opacity-80">
              Always protects: locked, equipped, Heirloom Vault &amp; quest items
            </span>
          </div>
        </div>

        {/* Category + Tier Filters */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)] font-semibold">Categories:</span>
            {SALVAGE_CATEGORIES.map((cat) => {
              const active = bulkSalvageFilter.categories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleSalvageCategory(cat.id)}
                  className={`min-h-[28px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)] font-semibold">Rarities:</span>
            {ALL_ITEM_TIERS.map((tier) => {
              const active = bulkSalvageFilter.tiers.includes(tier);
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => toggleSalvageTier(tier)}
                  className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-semibold capitalize ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {tier}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Salvage Preview */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="font-mono-num">
              Matched:{' '}
              <strong className="text-[var(--text-primary)]">
                {bulkSalvagePreview.totalItemCount} items ({bulkSalvagePreview.totalStackCount} stacks)
              </strong>{' '}
              · Est.{' '}
              <strong className="text-emerald-300">
                +{formatCompactNumber(bulkSalvagePreview.totalXp)} Salvaging XP
              </strong>
              {bulkSalvagePreview.skippedProtectedCount > 0 && (
                <span className="text-[var(--text-secondary)]">
                  {' '}
                  · {bulkSalvagePreview.skippedProtectedCount} protected skipped
                </span>
              )}
            </div>
            {bulkSalvagePreview.returnedTotals.length > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                Returns:{' '}
                {bulkSalvagePreview.returnedTotals
                  .slice(0, 6)
                  .map(
                    (ret) =>
                      `${ret.quantity}× ${contentRegistry.strings.t(
                        contentRegistry.items.get(ret.itemId)?.nameKey ?? ret.itemId
                      )} (${ret.tier})`
                  )
                  .join(', ')}
                {bulkSalvagePreview.returnedTotals.length > 6
                  ? ` +${bulkSalvagePreview.returnedTotals.length - 6} more`
                  : ''}
              </div>
            )}
            {bulkSalvagePreview.blockedByCapacity && (
              <div className="text-[11px] text-amber-300 font-semibold">
                Not enough bag slots to hold returned materials — free space or deposit items first.
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="inventory-bulk-salvage-trigger-btn"
            disabled={
              bulkSalvagePreview.totalItemCount === 0 || bulkSalvagePreview.blockedByCapacity
            }
            onClick={() => setConfirmBulkSalvageOpen(true)}
            className="min-h-[36px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Recycle className="h-3.5 w-3.5" />
            Bulk Salvage ({bulkSalvagePreview.totalItemCount})
          </button>
        </div>
      </section>

      {/* Bulk Salvage Confirmation Modal */}
      {confirmBulkSalvageOpen && bulkSalvagePreview.totalItemCount > 0 && (
        <div
          data-testid="inventory-bulk-salvage-confirm-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Bulk Salvage"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <Recycle className="h-5 w-5 text-[var(--accent-gold)] shrink-0 mt-0.5" />
              <div className="space-y-2 w-full">
                <h3 className="font-display text-base font-bold">
                  Dry-Run Salvage Preview ({bulkSalvagePreview.totalItemCount} Items)
                </h3>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-num tabular-nums">
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">Salvaged</div>
                    <div className="font-bold text-amber-300">{bulkSalvagePreview.totalItemCount}</div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">Kept / Safe</div>
                    <div className="font-bold text-emerald-300">
                      {bulkSalvagePreview.keptCount} ({bulkSalvagePreview.skippedProtectedCount} rule-protected)
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">Est. Value / Shards</div>
                    <div className="font-bold text-[var(--accent-gold)]">
                      ~{bulkSalvagePreview.projectedGold.toLocaleString()}g
                      {bulkSalvagePreview.projectedShards > 0 ? ` · ${bulkSalvagePreview.projectedShards} shards` : ''}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5">
                    <div className="text-[10px] uppercase text-[var(--text-secondary)]">Salvaging XP</div>
                    <div className="font-bold text-emerald-300">
                      +{formatCompactNumber(bulkSalvagePreview.totalXp)} XP
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Source: {effectiveBulkSalvageSource === 'overflow' ? 'Overflow Stash' : 'Carried Bag'}.
                  Returns {bulkSalvagePreview.returnedTotals.reduce((s, r) => s + r.quantity, 0)} material units.
                  Locked, equipped, Heirloom Vault, and quest items are never touched.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBulkSalvageOpen(false)}
                className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="inventory-bulk-salvage-confirm-btn"
                onClick={() => {
                  sendIntent({
                    type: 'BULK_SALVAGE',
                    source: effectiveBulkSalvageSource,
                    filter: bulkSalvageFilter,
                  });
                  setConfirmBulkSalvageOpen(false);
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
              >
                Confirm Bulk Salvage
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Discard Confirmation Modal */}
      {discardTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Discard Item"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-500/45 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-bold">Discard Item Stack?</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Permanently destroy{' '}
                  <strong className="text-[var(--text-primary)]">
                    {discardTarget.inst.quantity}×{' '}
                    {contentRegistry.strings.t(
                      contentRegistry.items.get(discardTarget.inst.itemId)?.nameKey ??
                        discardTarget.inst.itemId
                    )}{' '}
                    [{discardTarget.inst.tier}]
                  </strong>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiscardTarget(null)}
                className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  sendIntent({
                    type: 'DISCARD_ITEM',
                    source: discardTarget.source,
                    instanceId: discardTarget.inst.instanceId,
                  });
                  setDiscardTarget(null);
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-red-600 text-white text-xs font-bold"
              >
                Confirm Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BankAndShopView({
  saveState,
  activeChar,
  sendIntent,
  onOpenShop,
}: SharedProps) {
  const [bankCategory, setBankCategory] = useState<BankCategoryFilter>('all');
  const [bankSearch, setBankSearch] = useState('');
  const [bankSortMode, setBankSortMode] = useState<ItemSortMode>('newest');
  const [bankTierFilter, setBankTierFilter] = useState<'all' | ItemTierId>('all');
  const [bankGroupMode, setBankGroupMode] = useState<'none' | 'tier' | 'material' | 'set' | 'slot'>('none');
  const [bankSetOnly, setBankSetOnly] = useState(false);
  const [dragPayload, setDragPayload] = useState<{
    source: 'inventory' | 'bank';
    instanceId: string;
  } | null>(null);
  const [customGoldInput, setCustomGoldInput] = useState<string>('100');
  const [customItemQtys, setCustomItemQtys] = useState<Record<string, string>>({});
  const [bankSalvageSource, setBankSalvageSource] = useState<'bank' | 'inventory' | 'overflow'>('bank');
  const [bankSalvageFilter, setBankSalvageFilter] = useState<BulkActionFilter>({
    categories: ['gear'],
    tiers: ['poor', 'common', 'uncommon'],
  });
  const [confirmBankSalvageOpen, setConfirmBankSalvageOpen] = useState(false);

  const bankGold = saveState.account.currencies.gold ?? 0;
  const totalAvailableGold = activeChar.carriedGold + bankGold;
  const maxInvSlots = getCharacterMaxInventorySlots(activeChar);
  const carriedCount = activeChar.inventory.length;
  const isBagFull = carriedCount >= maxInvSlots;
  const parsedCustomGold = Math.max(0, Math.floor(Number(customGoldInput) || 0));

  const effectiveBankSalvageSource: 'bank' | 'inventory' | 'overflow' =
    bankSalvageSource === 'overflow' && saveState.overflowStash.length === 0
      ? 'bank'
      : bankSalvageSource;

  const bankSalvagePreview = useMemo(() => {
    const items =
      effectiveBankSalvageSource === 'bank'
        ? saveState.sharedBank.items
        : effectiveBankSalvageSource === 'overflow'
          ? saveState.overflowStash
          : activeChar.inventory;
    return previewBulkSalvage({
      items,
      source: effectiveBankSalvageSource,
      maxSlots:
        effectiveBankSalvageSource === 'bank'
          ? saveState.sharedBank.maxSlots
          : effectiveBankSalvageSource === 'overflow'
            ? Number.MAX_SAFE_INTEGER
            : maxInvSlots,
      filter: bankSalvageFilter,
      computeSalvage: computeSalvageOutputs,
      computeXp: (itemDef, tier, quantity, reg) =>
        resolveSalvageXpPreview({
          itemDef,
          tierId: tier,
          quantity,
          character: activeChar,
          account: saveState.account,
          registry: reg,
        }).totalXp,
      registry: contentRegistry,
    });
  }, [
    effectiveBankSalvageSource,
    saveState.sharedBank.items,
    saveState.sharedBank.maxSlots,
    saveState.overflowStash,
    saveState.account,
    activeChar,
    maxInvSlots,
    bankSalvageFilter,
  ]);

  const toggleBankSalvageCategory = (cat: BulkItemCategory) => {
    setBankSalvageFilter((prev) => {
      const has = prev.categories.includes(cat);
      const next = has ? prev.categories.filter((c) => c !== cat) : [...prev.categories, cat];
      return { ...prev, categories: next };
    });
  };

  const toggleBankSalvageTier = (tier: ItemTierId) => {
    setBankSalvageFilter((prev) => {
      const has = prev.tiers.includes(tier);
      const next = has ? prev.tiers.filter((t) => t !== tier) : [...prev.tiers, tier];
      return { ...prev, tiers: next };
    });
  };

  const getCustomQtyFor = (instanceId: string, maxQty: number): number => {
    const raw = customItemQtys[instanceId];
    if (raw === undefined || raw === '') return Math.min(maxQty, 10);
    return Math.max(1, Math.min(maxQty, Math.floor(Number(raw) || 1)));
  };

  const filteredBankItems = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return saveState.sharedBank.items.filter((inst) => {
      const def = contentRegistry.items.get(inst.itemId);
      if (!matchesBankCategory(def, bankCategory)) return false;
      if (bankTierFilter !== 'all' && inst.tier !== bankTierFilter) return false;
      if (bankSetOnly && !def?.setId) return false;
      if (!q) return true;
      const name = def ? contentRegistry.strings.t(def.nameKey).toLowerCase() : inst.itemId;
      const setName = def?.setId
        ? contentRegistry.strings.t(contentRegistry.sets.get(def.setId)?.nameKey ?? def.setId).toLowerCase()
        : '';
      return name.includes(q) || inst.tier.includes(q) || setName.includes(q);
    });
  }, [saveState.sharedBank.items, bankCategory, bankSearch, bankTierFilter, bankSetOnly]);

  const groupedBankItems = useMemo(() => {
    if (bankGroupMode === 'none') {
      return [{ groupKey: 'all', label: '', items: filteredBankItems }];
    }
    const map = new Map<string, { label: string; items: ItemInstance[] }>();
    for (const inst of filteredBankItems) {
      const def = contentRegistry.items.get(inst.itemId);
      let key = 'Other';
      let label = 'Other';
      if (bankGroupMode === 'tier') {
        key = inst.tier;
        label = contentRegistry.strings.t(contentRegistry.itemTiers.get(inst.tier)?.nameKey ?? inst.tier);
      } else if (bankGroupMode === 'material') {
        const mat = def?.materialId ? contentRegistry.materials.get(def.materialId) : undefined;
        key = mat?.ladder ?? 'misc';
        label = mat ? `Material: ${mat.ladder}` : 'Non-Material / Misc';
      } else if (bankGroupMode === 'set') {
        const setDef = def?.setId ? contentRegistry.sets.get(def.setId) : undefined;
        key = def?.setId ?? 'no_set';
        label = setDef ? `Set: ${contentRegistry.strings.t(setDef.nameKey)}` : 'Non-Set Items';
      } else if (bankGroupMode === 'slot') {
        key = def?.equipSlot ?? def?.kind ?? 'misc';
        label = def?.equipSlot ? `Slot: ${def.equipSlot}` : `Type: ${def?.kind ?? 'misc'}`;
      }
      const bucket = map.get(key) ?? { label, items: [] };
      bucket.items.push(inst);
      map.set(key, bucket);
    }
    return [...map.entries()].map(([groupKey, v]) => ({ groupKey, ...v }));
  }, [filteredBankItems, bankGroupMode]);

  return (
    <div className="space-y-6">
      {/* Shared Account Bank + Gold Vault + Drag/Transfer */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold">
                  Shared Account Bank ({saveState.sharedBank.items.length}/
                  {saveState.sharedBank.maxSlots} Slots)
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono-num px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
                  <Shield className="h-3 w-3" />
                  Death-Safe · Shared Across All Characters
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Drag items or use Quick Deposit / Withdraw between carried bag and account vault
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" data-testid="bank-expand-controls">
            {onOpenShop && (
              <button
                type="button"
                data-testid="bank-go-to-shop-btn"
                onClick={onOpenShop}
                className="min-h-[36px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-xs font-semibold flex items-center gap-1.5"
              >
                <Store className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Go to Shop
              </button>
            )}
            {SLOT_EXPANSION_PACK_SIZES.map((packSize) => {
              const cost = getBankExpandCost(saveState.sharedBank.maxSlots, packSize);
              const canAfford = totalAvailableGold >= cost;
              return (
                <button
                  key={packSize}
                  type="button"
                  data-testid={`expand-bank-${packSize}`}
                  disabled={!canAfford}
                  onClick={() => sendIntent({ type: 'EXPAND_BANK_SLOTS', packSize })}
                  className="min-h-[36px] px-2.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <Plus className="h-3 w-3" />+{packSize} ({formatCompactNumber(cost)}g)
                </button>
              );
            })}
          </div>
        </div>

        {/* Gold Vault Bar (Custom Amount + Quick Presets — Req #19) */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
              <span className="flex items-center gap-1.5">
                <Coins className="h-4 w-4 text-amber-300" />
                Carried (At-Risk): <strong>{activeChar.carriedGold}g</strong>
              </span>
              <span className="flex items-center gap-1.5">
                <Landmark className="h-4 w-4 text-emerald-400" />
                Bank Vault (Safe): <strong>{bankGold}g</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                min={1}
                aria-label="Custom gold amount"
                value={customGoldInput}
                onChange={(e) => setCustomGoldInput(e.target.value)}
                placeholder="Amount"
                className="w-24 min-h-[32px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono-num"
              />
              <button
                type="button"
                disabled={activeChar.carriedGold <= 0 || parsedCustomGold <= 0}
                onClick={() =>
                  sendIntent({
                    type: 'DEPOSIT_GOLD',
                    amount: Math.min(parsedCustomGold, activeChar.carriedGold),
                  })
                }
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45"
              >
                Deposit Amt
              </button>
              <button
                type="button"
                disabled={bankGold <= 0 || parsedCustomGold <= 0}
                onClick={() =>
                  sendIntent({
                    type: 'WITHDRAW_GOLD',
                    amount: Math.min(parsedCustomGold, bankGold),
                  })
                }
                className="min-h-[32px] px-2.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[11px] font-semibold disabled:opacity-45"
              >
                Withdraw Amt
              </button>
              <button
                type="button"
                disabled={activeChar.carriedGold <= 0}
                onClick={() => sendIntent({ type: 'DEPOSIT_GOLD', amount: Math.min(50, activeChar.carriedGold) })}
                className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium disabled:opacity-45 hover:border-[var(--accent-gold)]"
              >
                +50g
              </button>
              <button
                type="button"
                disabled={activeChar.carriedGold <= 0}
                onClick={() => sendIntent({ type: 'DEPOSIT_GOLD', amount: activeChar.carriedGold })}
                className="min-h-[32px] px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold disabled:opacity-45"
              >
                Deposit All
              </button>
              <button
                type="button"
                disabled={bankGold <= 0}
                onClick={() => sendIntent({ type: 'WITHDRAW_GOLD', amount: Math.min(50, bankGold) })}
                className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium disabled:opacity-45 hover:border-[var(--accent-gold)]"
              >
                -50g
              </button>
              <button
                type="button"
                disabled={bankGold <= 0}
                onClick={() => sendIntent({ type: 'WITHDRAW_GOLD', amount: bankGold })}
                className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium disabled:opacity-45 hover:border-[var(--accent-gold)]"
              >
                Withdraw All
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Shared Bank Vault Column */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragPayload?.source === 'inventory') {
                sendIntent({ type: 'DEPOSIT_TO_BANK', instanceId: dragPayload.instanceId });
              }
              setDragPayload(null);
            }}
            className="rounded-xl border border-emerald-500/30 bg-[var(--bg-elevated)] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-emerald-300">
                Account Bank Vault (Drop Here to Deposit)
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => sendIntent({ type: 'MERGE_BANK_STACKS' })}
                  className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium hover:border-[var(--accent-gold)]"
                >
                  Compact Stacks
                </button>
                <select
                  aria-label="Sort shared bank"
                  value={bankSortMode}
                  onChange={(e) => {
                    const next = e.target.value as ItemSortMode;
                    setBankSortMode(next);
                    sendIntent({ type: 'SORT_BANK', mode: next });
                  }}
                  className="min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px]"
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="tier">Sort: Tier</option>
                  <option value="value">Sort: Value</option>
                  <option value="qty">Sort: Qty</option>
                  <option value="type">Sort: Type</option>
                  <option value="name">Sort: Name</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                data-testid="bank-category-tabs"
                className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
              >
                {BANK_CATEGORY_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`bank-cat-${tab.id}`}
                    onClick={() => setBankCategory(tab.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md ${
                      bankCategory === tab.id
                        ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder="Search vault or set..."
                className="flex-1 min-w-[120px] min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs"
              />
              <select
                aria-label="Filter bank rarity"
                value={bankTierFilter}
                onChange={(e) => setBankTierFilter(e.target.value as 'all' | ItemTierId)}
                className="min-h-[32px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="all">All Rarities</option>
                {ALL_ITEM_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {contentRegistry.strings.t(contentRegistry.itemTiers.get(t)?.nameKey ?? t)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Group bank items"
                value={bankGroupMode}
                onChange={(e) =>
                  setBankGroupMode(e.target.value as 'none' | 'tier' | 'material' | 'set' | 'slot')
                }
                className="min-h-[32px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="none">Group: None</option>
                <option value="tier">Group: Rarity</option>
                <option value="material">Group: Material</option>
                <option value="set">Group: Gear Set</option>
                <option value="slot">Group: Equip Slot</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                <input
                  type="checkbox"
                  checked={bankSetOnly}
                  onChange={(e) => setBankSetOnly(e.target.checked)}
                  className="accent-[var(--accent-gold)]"
                />
                Set Gear Only
              </label>
            </div>

            {filteredBankItems.length === 0 ? (
              <div className="text-xs text-[var(--text-secondary)] py-6 text-center border border-dashed border-[var(--border-hairline)] rounded-lg">
                Shared Bank tab is empty. Deposit items from Carried Bag or drag them here.
              </div>
            ) : (
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {groupedBankItems.map((grp) => (
                  <div key={grp.groupKey} className="space-y-2">
                    {grp.label && (
                      <div className="text-[10px] uppercase tracking-wider font-bold text-[var(--accent-gold)] px-1">
                        {grp.label} ({grp.items.length})
                      </div>
                    )}
                    {grp.items.map((inst) => {
                  const def = contentRegistry.items.get(inst.itemId);
                  const tierDef = contentRegistry.itemTiers.get(inst.tier);
                  const unitVal = computeItemUnitValue(inst.itemId, inst.tier, contentRegistry);
                  return (
                    <div
                      key={inst.instanceId}
                      draggable
                      onDragStart={() =>
                        setDragPayload({ source: 'bank', instanceId: inst.instanceId })
                      }
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 cursor-grab"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span className="truncate">
                            {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}
                          </span>
                          <span
                            title={`Exact quantity: ${formatExactNumber(inst.quantity)}`}
                            className="font-mono-num text-[var(--accent-gold)]"
                          >
                            ×{formatCompactNumber(inst.quantity)}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                          <span className="inline-flex items-center gap-1" style={{ color: tierDef?.colorHex }}>
                            <RarityMarker tier={inst.tier} />
                            <span>{tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}</span>
                          </span>{' '}
                          · {unitVal}g ea
                          {inst.legacyClamped && (
                            <span
                              title={LEGACY_CLAMPED_BANK_DEPOSIT_REASON}
                              className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[9px] font-semibold"
                            >
                              Legacy-Clamped · Withdraw Only
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={inst.locked ? 'Unlock bank item' : 'Lock bank item'}
                          onClick={() =>
                            sendIntent({
                              type: 'TOGGLE_ITEM_LOCK',
                              source: 'bank',
                              instanceId: inst.instanceId,
                            })
                          }
                          className={`p-1.5 rounded-md border ${
                            inst.locked
                              ? 'border-[var(--accent-gold)] text-[var(--accent-gold)]'
                              : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {inst.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        </button>
                        {inst.quantity > 1 && (
                          <>
                            <input
                              type="number"
                              min={1}
                              max={inst.quantity}
                              aria-label={`Withdraw quantity for ${def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}`}
                              value={customItemQtys[inst.instanceId] ?? String(Math.min(inst.quantity, 10))}
                              onChange={(e) =>
                                setCustomItemQtys((prev) => ({
                                  ...prev,
                                  [inst.instanceId]: e.target.value,
                                }))
                              }
                              className="w-14 min-h-[28px] px-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-mono-num"
                            />
                            <button
                              type="button"
                              disabled={
                                isBagFull &&
                                !canFitItemsInContainer(
                                  activeChar.inventory,
                                  [
                                    {
                                      itemId: inst.itemId,
                                      tier: inst.tier,
                                      quantity: getCustomQtyFor(inst.instanceId, inst.quantity),
                                      durability: inst.durability,
                                      maxDurability: inst.maxDurability,
                                      enchantmentIds: inst.enchantmentIds,
                                      uniqueEffectId: inst.uniqueEffectId,
                                      upgradeLevel: inst.upgradeLevel,
                                    },
                                  ],
                                  maxInvSlots,
                                  contentRegistry
                                )
                              }
                              onClick={() =>
                                sendIntent({
                                  type: 'WITHDRAW_FROM_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: getCustomQtyFor(inst.instanceId, inst.quantity),
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-[var(--accent-gold)]/45 text-[var(--accent-gold)] text-[11px] font-semibold disabled:opacity-45"
                            >
                              Take
                            </button>
                            <button
                              type="button"
                              disabled={
                                isBagFull &&
                                !canFitItemsInContainer(
                                  activeChar.inventory,
                                  [
                                    {
                                      itemId: inst.itemId,
                                      tier: inst.tier,
                                      quantity: 1,
                                      durability: inst.durability,
                                      maxDurability: inst.maxDurability,
                                      enchantmentIds: inst.enchantmentIds,
                                      uniqueEffectId: inst.uniqueEffectId,
                                      upgradeLevel: inst.upgradeLevel,
                                    },
                                  ],
                                  maxInvSlots,
                                  contentRegistry
                                )
                              }
                              title={
                                isBagFull
                                  ? `Inventory Full (${carriedCount}/${maxInvSlots})`
                                  : 'Withdraw 1'
                              }
                              onClick={() =>
                                sendIntent({
                                  type: 'WITHDRAW_FROM_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: 1,
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-[var(--border-hairline)] text-[11px] disabled:opacity-45"
                            >
                              -1
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={
                            !canFitItemsInContainer(
                              activeChar.inventory,
                              [
                                {
                                  itemId: inst.itemId,
                                  tier: inst.tier,
                                  quantity: inst.quantity,
                                  durability: inst.durability,
                                  maxDurability: inst.maxDurability,
                                  enchantmentIds: inst.enchantmentIds,
                                  uniqueEffectId: inst.uniqueEffectId,
                                  upgradeLevel: inst.upgradeLevel,
                                },
                              ],
                              maxInvSlots,
                              contentRegistry
                            )
                          }
                          title={
                            isBagFull
                              ? `Inventory Full (${carriedCount}/${maxInvSlots})`
                              : 'Withdraw all'
                          }
                          onClick={() =>
                            sendIntent({
                              type: 'WITHDRAW_FROM_BANK',
                              instanceId: inst.instanceId,
                            })
                          }
                          className="min-h-[28px] px-2.5 rounded-md bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          All
                        </button>
                      </div>
                    </div>
                  );
                })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Character Carried Bag Quick-Transfer Column */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragPayload?.source === 'bank') {
                sendIntent({ type: 'WITHDRAW_FROM_BANK', instanceId: dragPayload.instanceId });
              }
              setDragPayload(null);
            }}
            className="rounded-xl border border-amber-500/30 bg-[var(--bg-elevated)] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                <ArrowLeftRight className="h-4 w-4" />
                {activeChar.name}&apos;s Carried Bag (At-Risk)
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="auto-stack-merge-btn"
                  onClick={() => sendIntent({ type: 'COMPACT_ALL_STACKS', source: 'both' })}
                  className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
                >
                  Auto-Stack Merge
                </button>
                <button
                  type="button"
                  data-testid="deposit-all-materials-btn"
                  disabled={
                    !activeChar.inventory.some((inst) => {
                      if (inst.locked) return false;
                      const def = contentRegistry.items.get(inst.itemId);
                      return (
                        def &&
                        (def.kind === 'raw' ||
                          def.kind === 'refined' ||
                          def.kind === 'component')
                      );
                    })
                  }
                  onClick={() => sendIntent({ type: 'DEPOSIT_ALL_MATERIALS' })}
                  className="min-h-[30px] px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold disabled:opacity-40"
                >
                  Deposit All Materials
                </button>
                <span
                  className={`text-[11px] font-mono-num px-2 py-0.5 rounded border ${getCarriedCapBadgeClass(carriedCount, maxInvSlots)}`}
                >
                  {carriedCount} / {maxInvSlots} Slots
                </span>
              </div>
            </div>

            {activeChar.inventory.length === 0 ? (
              <div className="text-xs text-[var(--text-secondary)] py-6 text-center border border-dashed border-[var(--border-hairline)] rounded-lg">
                Carried bag is empty. Withdraw from Vault or drag items here.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {activeChar.inventory.map((inst) => {
                  const def = contentRegistry.items.get(inst.itemId);
                  const tierDef = contentRegistry.itemTiers.get(inst.tier);
                  return (
                    <div
                      key={inst.instanceId}
                      draggable
                      onDragStart={() =>
                        setDragPayload({ source: 'inventory', instanceId: inst.instanceId })
                      }
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2 cursor-grab"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span className="truncate">
                            {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}
                          </span>
                          <span
                            title={`Exact quantity: ${formatExactNumber(inst.quantity)}`}
                            className="font-mono-num text-[var(--accent-gold)]"
                          >
                            ×{formatCompactNumber(inst.quantity)}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-num flex items-center gap-1" style={{ color: tierDef?.colorHex }}>
                          <RarityMarker tier={inst.tier} />
                          <span>{tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}</span>
                          {inst.legacyClamped && (
                            <span
                              title={LEGACY_CLAMPED_BANK_DEPOSIT_REASON}
                              className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[9px] font-semibold"
                            >
                              Legacy-Clamped
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {inst.quantity > 1 && (def?.stackable ?? true) && (
                          <>
                            <input
                              type="number"
                              min={1}
                              max={inst.quantity}
                              disabled={Boolean(inst.legacyClamped)}
                              aria-label={`Deposit quantity for ${def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}`}
                              value={customItemQtys[inst.instanceId] ?? String(Math.min(inst.quantity, 10))}
                              onChange={(e) =>
                                setCustomItemQtys((prev) => ({
                                  ...prev,
                                  [inst.instanceId]: e.target.value,
                                }))
                              }
                              className="w-14 min-h-[28px] px-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-mono-num disabled:opacity-45"
                            />
                            <button
                              type="button"
                              disabled={Boolean(inst.legacyClamped)}
                              title={inst.legacyClamped ? LEGACY_CLAMPED_BANK_DEPOSIT_REASON : 'Deposit selected quantity'}
                              onClick={() =>
                                sendIntent({
                                  type: 'DEPOSIT_TO_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: getCustomQtyFor(inst.instanceId, inst.quantity),
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              Put
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(inst.legacyClamped)}
                              title={inst.legacyClamped ? LEGACY_CLAMPED_BANK_DEPOSIT_REASON : 'Deposit 1'}
                              onClick={() =>
                                sendIntent({
                                  type: 'DEPOSIT_TO_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: 1,
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-[var(--border-hairline)] text-[11px] disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              +1
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={Boolean(inst.legacyClamped)}
                          title={inst.legacyClamped ? LEGACY_CLAMPED_BANK_DEPOSIT_REASON : 'Deposit all to Shared Bank'}
                          onClick={() =>
                            sendIntent({
                              type: 'DEPOSIT_TO_BANK',
                              instanceId: inst.instanceId,
                            })
                          }
                          className="min-h-[28px] px-2.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {inst.legacyClamped ? 'Blocked' : 'All'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Overflow Stash Quick Access */}
      <section
        data-testid="bank-overflow-access"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Inbox className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Overflow Stash ({saveState.overflowStash.length} stacks)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Items spilled over from full Carried Bags or Shared Bank land here safely with full affixes preserved.
              </p>
            </div>
          </div>

          {saveState.overflowStash.length > 0 && (
            <button
              type="button"
              onClick={() => sendIntent({ type: 'CLAIM_ALL_OVERFLOW' })}
              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
            >
              Claim All to Bank
            </button>
          )}
        </div>

        {saveState.overflowStash.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            No items currently waiting in Overflow Stash.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {saveState.overflowStash.slice(0, 6).map((inst) => {
              const def = contentRegistry.items.get(inst.itemId);
              const tierDef = contentRegistry.itemTiers.get(inst.tier);
              const name = def ? contentRegistry.strings.t(def.nameKey) : inst.itemId;
              return (
                <div
                  key={inst.instanceId}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div
                      className="text-xs font-semibold truncate"
                      style={{ color: tierDef?.colorHex ?? 'var(--text-primary)' }}
                    >
                      {name}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      x{formatExactNumber(inst.quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        sendIntent({
                          type: 'CLAIM_OVERFLOW_ITEM',
                          instanceId: inst.instanceId,
                          destination: 'bank',
                        })
                      }
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
                    >
                      To Bank
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendIntent({
                          type: 'CLAIM_OVERFLOW_ITEM',
                          instanceId: inst.instanceId,
                          destination: 'inventory',
                        })
                      }
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
                    >
                      To Bag
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bank Bulk Salvage Tooling (Restored in v1.0.3 with Explicit Source Selector, ZERO Vendor UI) */}
      <section
        data-testid="bank-bulk-salvage-panel"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Recycle className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">Bulk Salvage</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Dismantle unlocked surplus items from Shared Bank or Carried Inventory into rarity-preserved materials &amp; Salvaging XP. Locked, equipped, and quest items remain protected.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="bank-salvage-source-bank"
              onClick={() => setBankSalvageSource('bank')}
              className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                effectiveBankSalvageSource === 'bank'
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Shared Bank ({saveState.sharedBank.items.length})
            </button>
            <button
              type="button"
              data-testid="bank-salvage-source-inventory"
              onClick={() => setBankSalvageSource('inventory')}
              className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                effectiveBankSalvageSource === 'inventory'
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              Carried Inventory ({activeChar.inventory.length})
            </button>
            {saveState.overflowStash.length > 0 && (
              <button
                type="button"
                data-testid="bank-salvage-source-overflow"
                onClick={() => setBankSalvageSource('overflow')}
                className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                  effectiveBankSalvageSource === 'overflow'
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Overflow ({saveState.overflowStash.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SALVAGE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setBankSalvageFilter(preset.filter)}
              className="min-h-[28px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)] font-semibold">Categories:</span>
            {SALVAGE_CATEGORIES.map((cat) => {
              const active = bankSalvageFilter.categories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleBankSalvageCategory(cat.id)}
                  className={`min-h-[28px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)] font-semibold">Rarities:</span>
            {ALL_ITEM_TIERS.map((tier) => {
              const active = bankSalvageFilter.tiers.includes(tier);
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => toggleBankSalvageTier(tier)}
                  className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-semibold capitalize ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {tier}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-xs">
            <div className="font-mono-num">
              Matched:{' '}
              <strong className="text-[var(--text-primary)]">
                {bankSalvagePreview.totalItemCount} items ({bankSalvagePreview.totalStackCount} stacks)
              </strong>{' '}
              · Est.{' '}
              <strong className="text-emerald-300">
                +{formatCompactNumber(bankSalvagePreview.totalXp)} Salvaging XP
              </strong>
              {bankSalvagePreview.skippedProtectedCount > 0 && (
                <span className="text-[var(--text-secondary)]">
                  {' '}
                  · {bankSalvagePreview.skippedProtectedCount} protected skipped
                </span>
              )}
            </div>
            {bankSalvagePreview.returnedTotals.length > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                Returns:{' '}
                {bankSalvagePreview.returnedTotals
                  .slice(0, 6)
                  .map(
                    (ret) =>
                      `${ret.quantity}× ${contentRegistry.strings.t(
                        contentRegistry.items.get(ret.itemId)?.nameKey ?? ret.itemId
                      )} (${ret.tier})`
                  )
                  .join(', ')}
                {bankSalvagePreview.returnedTotals.length > 6
                  ? ` +${bankSalvagePreview.returnedTotals.length - 6} more`
                  : ''}
              </div>
            )}
            {bankSalvagePreview.blockedByCapacity && (
              <div className="text-[11px] text-amber-300 font-semibold">
                Not enough storage slots to hold returned materials — free space or expand slots first.
              </div>
            )}
          </div>
          <button
            type="button"
            data-testid="bank-bulk-salvage-trigger-btn"
            disabled={
              bankSalvagePreview.totalItemCount === 0 || bankSalvagePreview.blockedByCapacity
            }
            onClick={() => setConfirmBankSalvageOpen(true)}
            className="min-h-[36px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Recycle className="h-3.5 w-3.5" />
            Bulk Salvage ({bankSalvagePreview.totalItemCount})
          </button>
        </div>
      </section>

      {confirmBankSalvageOpen && bankSalvagePreview.totalItemCount > 0 && (
        <div
          data-testid="bank-bulk-salvage-confirm-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Bank Bulk Salvage"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <Recycle className="h-5 w-5 text-[var(--accent-gold)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold">
                  Confirm Bulk Salvage ({bankSalvagePreview.totalItemCount} Items)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Dismantle{' '}
                  <strong className="text-[var(--text-primary)]">
                    {bankSalvagePreview.totalItemCount} unlocked items
                  </strong>{' '}
                  from{' '}
                  {effectiveBankSalvageSource === 'bank'
                    ? 'Shared Bank'
                    : effectiveBankSalvageSource === 'overflow'
                      ? 'Overflow Stash'
                      : 'Carried Inventory'}{' '}
                  for{' '}
                  <strong className="text-emerald-300">
                    +{formatCompactNumber(bankSalvagePreview.totalXp)} Salvaging XP
                  </strong>
                  ?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBankSalvageOpen(false)}
                className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="bank-bulk-salvage-confirm-btn"
                onClick={() => {
                  sendIntent({
                    type: 'BULK_SALVAGE',
                    source: effectiveBankSalvageSource,
                    filter: bankSalvageFilter,
                  });
                  setConfirmBankSalvageOpen(false);
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
              >
                Confirm Bulk Salvage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export type InventorySubTab = 'bag' | 'bank' | 'shop';

export function InventoryBankHubView({
  saveState,
  activeChar,
  sendIntent,
  subTab,
  onSubTabChange,
  onOpenShop,
  onOpenInCodex,
  initialEquipmentTab,
}: SharedProps & {
  subTab: InventorySubTab;
  onSubTabChange?: (next: InventorySubTab) => void;
  initialEquipmentTab?: 'combat' | 'lifeskill';
}) {
  const carriedCount = activeChar.inventory.length;
  const maxInvSlots = getCharacterMaxInventorySlots(activeChar);
  const bankCount = saveState.sharedBank.items.length;
  const shopCount = contentRegistry.shops.all().length;
  const handleOpenShop = onOpenShop ?? (onSubTabChange ? () => onSubTabChange('shop') : undefined);

  if (subTab === 'bag') {
    return (
      <div className="space-y-4" data-testid="inventory-view">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Package className="h-5 w-5 text-[var(--accent-gold)]" />
              Inventory &amp; Equipment
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Two-tab Combat &amp; Lifeskill loadouts, carried bag ({carriedCount}/
              {maxInvSlots}), and Heirloom Vault
            </p>
          </div>
        </div>
        <InventoryGearView
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          onOpenShop={handleOpenShop}
          onOpenInCodex={onOpenInCodex}
          initialEquipmentTab={initialEquipmentTab}
        />
      </div>
    );
  }

  if (subTab === 'shop') {
    return (
      <div className="space-y-4" data-testid="shop-view">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Store className="h-5 w-5 text-[var(--accent-gold)]" />
              Regional Shops ({shopCount})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Buy regional gear, tools, and supplies, or sell items from Carried Bag, Shared Bank, or Overflow Stash
            </p>
          </div>
        </div>
        <MultiShopBrowserPanel
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="bank-view">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Landmark className="h-5 w-5 text-[var(--accent-gold)]" />
            Shared Account Bank ({bankCount}/{saveState.sharedBank.maxSlots})
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Account-wide item vault, shared Gold Vault, slot expansion, and Overflow Stash recovery
          </p>
        </div>
      </div>
      <BankAndShopView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onOpenShop={handleOpenShop}
        onOpenInCodex={onOpenInCodex}
      />
    </div>
  );
}


