import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Coins,
  Heart,
  Inbox,
  Landmark,
  Lock,
  Package,
  Plus,
  Recycle,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Split,
  Store,
  Sword,
  Trash2,
  Unlock,
  Utensils,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import {
  AffixAndHeirloomPanel,
  LoadoutAndRepairBar,
  MultiShopBrowserPanel,
} from './GearShopV100Panels';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import { contentRegistry } from '../registry/contentRegistry';
import { computeRepairCost, computeSalvageOutputs } from '../sim/crafting';
import {
  TOOL_BELT_SLOTS,
  checkEquipEligibility,
  computeCharacterDerivedStats,
  computeItemUnitValue,
  computeShopBuyPrice,
  computeShopSellPrice,
  countClassChangeRunes,
  getBankExpandCost,
} from '../sim/inventory';
import { isItemBroken } from '../sim/itemTiers';
import { countCombinedItemQty } from '../sim/skills';
import {
  ALL_ITEM_TIERS,
  AUTO_EQUIP_AUTOMATION_ID,
  AUTO_EQUIP_UNLOCK_REQUIREMENTS,
  BASE_INVENTORY_SLOTS,
  BULK_FILTER_PRESETS,
  canFitItemsInContainer,
  canUnlockAutoEquipAutomation,
  isItemProtectedFromBulk,
  isToolTypeLockedByActiveOrPassive,
  previewBulkSalvage,
  previewBulkSell,
} from '../sim/inventoryRules';
import { getRaceClassSynergy } from '../sim/raceClass';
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

const BULK_CATEGORY_LABELS: { id: BulkItemCategory; label: string }[] = [
  { id: 'junk', label: 'Junk / Trash' },
  { id: 'gear', label: 'Gear' },
  { id: 'tool', label: 'Tools' },
  { id: 'material', label: 'Materials' },
  { id: 'consumable', label: 'Food / Consumables' },
];

function getCarriedCapBadgeClass(count: number): string {
  if (count >= BASE_INVENTORY_SLOTS) {
    return 'border-red-500/50 bg-red-500/15 text-red-300';
  }
  if (count >= 32) {
    return 'border-amber-500/50 bg-amber-500/15 text-amber-300';
  }
  return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
}

type InvFilterKind = 'all' | 'equipment' | 'tool' | 'consumable' | 'material';
type BankTabFilter = 'General' | 'Materials' | 'Gear';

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

function matchesBankTab(def: ItemDef | undefined, tab: BankTabFilter): boolean {
  if (tab === 'General') return true;
  if (!def) return false;
  if (tab === 'Materials') {
    return def.kind === 'raw' || def.kind === 'refined' || def.kind === 'component';
  }
  return def.kind === 'equipment' || def.kind === 'tool';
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
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}

export function InventoryGearView({
  saveState,
  activeChar,
  sendIntent,
  onOpenInCodex,
}: SharedProps) {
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
  const isBagFull = carriedCount >= BASE_INVENTORY_SLOTS;
  const autoEquipUnlocked = saveState.account.unlockedAutomationIds.includes(
    AUTO_EQUIP_AUTOMATION_ID
  );
  const autoEquipCheck = useMemo(
    () => canUnlockAutoEquipAutomation(activeChar, saveState.account),
    [activeChar, saveState.account]
  );
  const activeSynergy = useMemo(
    () => getRaceClassSynergy(activeChar.raceId, activeChar.classId),
    [activeChar.raceId, activeChar.classId]
  );
  const currentClassDef = contentRegistry.classes.get(activeChar.classId);
  const currentClassLv = activeChar.classLevels[activeChar.classId]?.level ?? 1;
  const classChangeRunes = useMemo(
    () => countClassChangeRunes(activeChar, saveState),
    [activeChar, saveState]
  );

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

      {/* Derived Combat & Vitality Summary */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sword className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Equipment Paperdoll (12 Slots) &amp; Active Set Bonuses
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Weapons (2) · Armor (4) · Jewelry (6) · Plus 25-Tool Belt below · Tier multipliers &amp; modular Set Bonuses scale power
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            <button
              type="button"
              onClick={() => sendIntent({ type: 'AUTO_EQUIP_BEST_GEAR' })}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Auto-Equip Best Gear
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300">
              <Heart className="h-3.5 w-3.5" />
              HP {derived.hp}/{derived.maxHp}
              {foodCdTicks > 0 ? ` · CD ${(foodCdTicks / 10).toFixed(1)}s` : ''}
            </span>
          </div>
        </div>

        {/* Auto-Equip Automation Unlock / Toggle Bar */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Automatic Best-Gear Equipper
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {autoEquipUnlocked
                ? 'Automatically equips eligible upgrades after loot drops, crafts, and level-ups (never swaps locked items or active cycle tools).'
                : `Unlock at Smithing Lv ${AUTO_EQUIP_UNLOCK_REQUIREMENTS.smithingLevel} + Combat Lv ${AUTO_EQUIP_UNLOCK_REQUIREMENTS.combatLevel} + ${AUTO_EQUIP_UNLOCK_REQUIREMENTS.goldCost}g (Current: Smithing Lv ${autoEquipCheck.smithingLevel}, Combat Lv ${autoEquipCheck.combatLevel}).`}
            </p>
          </div>
          {autoEquipUnlocked ? (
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
          ) : (
            <button
              type="button"
              disabled={!autoEquipCheck.canUnlock}
              title={
                autoEquipCheck.missingReasons.length > 0
                  ? `Requires ${autoEquipCheck.missingReasons.join(', ')}`
                  : undefined
              }
              onClick={() => sendIntent({ type: 'UNLOCK_AUTO_EQUIP_AUTOMATION' })}
              className="min-h-[34px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Unlock ({AUTO_EQUIP_UNLOCK_REQUIREMENTS.goldCost}g)
            </button>
          )}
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

        {/* 13 Modular Equipment Slots Grouped by Category */}
        <div className="space-y-3" data-testid="equipment-13-slot-grid">
          {SLOT_GROUPS.map((group) => {
            const mainHandDef = activeChar.equipment.main_hand
              ? contentRegistry.items.get(activeChar.equipment.main_hand.itemId)
              : undefined;
            const twoHandedEquipped = Boolean(mainHandDef?.isTwoHanded);
            return (
              <div key={group.title} className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {group.title}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {group.slots.map((slot) => {
                    const inst = activeChar.equipment[slot];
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
                                  BASE_INVENTORY_SLOTS,
                                  contentRegistry
                                )
                              }
                              title={
                                isBagFull
                                  ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
                                  : 'Unequip to inventory'
                              }
                              onClick={() =>
                                sendIntent({ type: 'UNEQUIP_SLOT', slot, isToolSlot: false })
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
                        const isActive = entry.activeBonuses.some(
                          (b) =>
                            b.requiredPieces === bonus.requiredPieces &&
                            Boolean(b.requiresToolBeltSynergy) ===
                              Boolean(bonus.requiresToolBeltSynergy)
                        );
                        return (
                          <div
                            key={`${entry.setId}-${bonus.requiredPieces}-${bonus.requiresToolBeltSynergy ? 'tb' : 'std'}`}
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

        {/* Dynamic Tool Belt Quick View */}
        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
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
      </section>

      {/* Race x Class Synergy, Class Respec & Lv 20 Subclass */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold">
                Class Mastery, Subclasses &amp; Race×Class Synergy
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Respec preserves all per-class levels and safely unequips incompatible gear to inventory
              </p>
            </div>
          </div>
          {activeSynergy && (
            <span className="text-xs font-semibold px-3 py-1 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]">
              Synergy: {activeSynergy.title}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 min-w-0">
          {/* Synergy & Class Master Link (strict overflow containment — Req #12 & Req #6) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 min-w-0 max-w-full overflow-hidden">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Active Pairing &amp; Class Mastery
                </div>
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-bold">
                  Runes: {classChangeRunes}
                </span>
              </div>
              <div
                data-testid="active-pairing-class-list"
                className="flex items-center gap-1.5 text-[11px] font-mono-num max-w-full overflow-x-auto pb-1"
              >
                {saveState.account.unlockedClassIds.map((cId) => (
                  <span
                    key={cId}
                    className={`px-2 py-0.5 rounded border capitalize whitespace-nowrap shrink-0 ${
                      cId === activeChar.classId
                        ? 'border-[var(--accent-gold)] text-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {cId} Lv {activeChar.classLevels[cId]?.level ?? 1}
                  </span>
                ))}
              </div>
            </div>

            {activeSynergy && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs space-y-1">
                <div className="font-bold text-[var(--accent-gold)]">{activeSynergy.title}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {activeSynergy.summary}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-[var(--text-secondary)]">
                Visit Vaelor, Arbiter of Paths with 1 Class Change Rune to switch Base Class. Unlocked Subclasses swap freely anytime!
              </div>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'START_DIALOGUE', npcId: 'npc_class_master' })}
                className="min-h-[38px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold whitespace-nowrap"
              >
                Visit Class Master
              </button>
            </div>
          </div>

          {/* Lv 20 & Lv 40 Subclasses (Free Swap Once Unlocked) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {currentClassDef ? contentRegistry.strings.t(currentClassDef.nameKey) : activeChar.classId} Subclasses
              </div>
              <span className="text-[11px] font-mono-num text-[var(--accent-gold)]">
                Class Lv {currentClassLv} / 500
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(currentClassDef?.subclasses ?? []).map((sub) => {
                const unlocked = currentClassLv >= sub.unlockClassLevel;
                const selected = activeChar.subclassId === sub.id;
                const hasOtherSubclass =
                  Boolean(activeChar.subclassId) && activeChar.subclassId !== sub.id;
                return (
                  <div
                    key={sub.id}
                    className={`rounded-lg border p-3 space-y-2 ${
                      selected
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold">
                        {contentRegistry.strings.t(sub.nameKey)}
                      </span>
                      {!unlocked && <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {contentRegistry.strings.t(sub.descriptionKey)}
                    </p>
                    <button
                      type="button"
                      disabled={!unlocked || selected}
                      onClick={() =>
                        sendIntent({ type: 'SELECT_SUBCLASS', subclassId: sub.id })
                      }
                      className={`w-full min-h-[32px] rounded-lg text-[11px] font-bold ${
                        selected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : !unlocked
                            ? 'bg-white/5 text-[var(--text-secondary)] border border-[var(--border-hairline)] opacity-55 cursor-not-allowed'
                            : 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      }`}
                    >
                      {selected
                        ? 'Active Subclass'
                        : !unlocked
                          ? `Unlocks Lv ${sub.unlockClassLevel}`
                          : hasOtherSubclass
                            ? 'Switch Free'
                            : 'Select Subclass'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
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
                      <div className="text-[10px] font-mono-num" style={{ color: tierDef?.colorHex }}>
                        {tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}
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

      {/* Carried Inventory (At-Risk · 40-Slot Hard Cap) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold">
                  Carried Inventory: {carriedCount} / {BASE_INVENTORY_SLOTS} Slots
                </h2>
                <span
                  className={`text-[10px] font-mono-num px-2 py-0.5 rounded-md border font-semibold ${getCarriedCapBadgeClass(carriedCount)}`}
                >
                  {isBagFull ? 'FULL (40/40)' : carriedCount >= 32 ? 'Near Cap' : 'Capacity OK'}
                </span>
                <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-300">
                  Carried · At-Risk on Death
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Unlimited materials &amp; consumables · 20 pristine gear/tools · Lock favorites to protect from bulk actions
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                            <span style={{ color: tierDef.colorHex }}>
                              {contentRegistry.strings.t(tierDef.nameKey)}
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
                            ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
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
                      disabled={bankFull}
                      title={bankFull ? 'Shared Bank Full' : 'Deposit to Shared Bank'}
                      onClick={() =>
                        sendIntent({
                          type: 'DEPOSIT_TO_BANK',
                          instanceId: inst.instanceId,
                        })
                      }
                      className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] disabled:opacity-45 disabled:cursor-not-allowed hover:border-[var(--accent-gold)]"
                    >
                      To Bank
                    </button>
                    {salvage && salvage.returnedItems.length > 0 && (
                      <button
                        type="button"
                        disabled={!!inst.locked}
                        aria-label="Salvage item"
                        title={
                          inst.locked
                            ? 'Locked item cannot be salvaged'
                            : 'Salvage 1 item for materials & XP'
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

export function BankAndShopView({ saveState, activeChar, sendIntent }: SharedProps) {
  const [bankTab, setBankTab] = useState<BankTabFilter>('General');
  const [bankSearch, setBankSearch] = useState('');
  const [bankSortMode, setBankSortMode] = useState<ItemSortMode>('newest');
  const [bankTierFilter, setBankTierFilter] = useState<'all' | ItemTierId>('all');
  const [bankGroupMode, setBankGroupMode] = useState<'none' | 'tier' | 'material' | 'set' | 'slot'>('none');
  const [bankSetOnly, setBankSetOnly] = useState(false);
  const [dragPayload, setDragPayload] = useState<{
    source: 'inventory' | 'bank';
    instanceId: string;
  } | null>(null);
  const [shopMode, setShopMode] = useState<'buy' | 'sell'>('buy');
  const [sellSource, setSellSource] = useState<'inventory' | 'bank' | 'overflow'>('inventory');
  const [bulkFilter, setBulkFilter] = useState<BulkActionFilter>(() => ({
    categories: [...BULK_FILTER_PRESETS.poor_junk.filter.categories],
    tiers: [...BULK_FILTER_PRESETS.poor_junk.filter.tiers],
  }));
  const [sendProceedsToBank, setSendProceedsToBank] = useState(false);
  const [bulkConfirmMode, setBulkConfirmMode] = useState<'sell' | 'salvage' | null>(null);
  const [customGoldInput, setCustomGoldInput] = useState<string>('100');
  const [customItemQtys, setCustomItemQtys] = useState<Record<string, string>>({});

  const bankGold = saveState.account.currencies.gold ?? 0;
  const expandCost = getBankExpandCost(saveState.sharedBank.maxSlots, 10);
  const canAffordExpand = activeChar.carriedGold + bankGold >= expandCost;
  const shop = contentRegistry.shops.get('shop_oakhaven_outfitter') ?? contentRegistry.shops.all()[0];
  const carriedCount = activeChar.inventory.length;
  const isBagFull = carriedCount >= BASE_INVENTORY_SLOTS;
  const parsedCustomGold = Math.max(0, Math.floor(Number(customGoldInput) || 0));

  const getCustomQtyFor = (instanceId: string, maxQty: number): number => {
    const raw = customItemQtys[instanceId];
    if (raw === undefined || raw === '') return Math.min(maxQty, 10);
    return Math.max(1, Math.min(maxQty, Math.floor(Number(raw) || 1)));
  };

  const filteredBankItems = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return saveState.sharedBank.items.filter((inst) => {
      const def = contentRegistry.items.get(inst.itemId);
      if (!matchesBankTab(def, bankTab)) return false;
      if (bankTierFilter !== 'all' && inst.tier !== bankTierFilter) return false;
      if (bankSetOnly && !def?.setId) return false;
      if (!q) return true;
      const name = def ? contentRegistry.strings.t(def.nameKey).toLowerCase() : inst.itemId;
      const setName = def?.setId
        ? contentRegistry.strings.t(contentRegistry.sets.get(def.setId)?.nameKey ?? def.setId).toLowerCase()
        : '';
      return name.includes(q) || inst.tier.includes(q) || setName.includes(q);
    });
  }, [saveState.sharedBank.items, bankTab, bankSearch, bankTierFilter, bankSetOnly]);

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

  const sellList =
    sellSource === 'bank'
      ? saveState.sharedBank.items
      : sellSource === 'overflow'
        ? saveState.overflowStash
        : activeChar.inventory;

  const bulkSellPreview = useMemo(() => {
    if (!shop) return null;
    return previewBulkSell({
      items: sellList,
      shop,
      character: activeChar,
      filter: bulkFilter,
      computeSellUnitPrice: computeShopSellPrice,
      registry: contentRegistry,
    });
  }, [sellList, shop, activeChar, bulkFilter]);

  const bulkSalvagePreview = useMemo(
    () =>
      previewBulkSalvage({
        items: sellList,
        source: sellSource,
        maxSlots:
          sellSource === 'bank'
            ? saveState.sharedBank.maxSlots
            : sellSource === 'overflow'
              ? Math.max(saveState.overflowStash.length + 50, 200)
              : BASE_INVENTORY_SLOTS,
        filter: bulkFilter,
        computeSalvage: computeSalvageOutputs,
        registry: contentRegistry,
      }),
    [sellList, sellSource, saveState.sharedBank.maxSlots, saveState.overflowStash.length, bulkFilter]
  );

  const toggleBulkCategory = (cat: BulkItemCategory) => {
    setBulkFilter((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const toggleBulkTier = (tier: ItemTierId) => {
    setBulkFilter((prev) => ({
      ...prev,
      tiers: prev.tiers.includes(tier)
        ? prev.tiers.filter((t) => t !== tier)
        : [...prev.tiers, tier],
    }));
  };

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

          <button
            type="button"
            disabled={!canAffordExpand}
            onClick={() => sendIntent({ type: 'EXPAND_BANK_SLOTS', packSize: 10 })}
            className="min-h-[38px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" />
            +10 Slots ({expandCost}g)
          </button>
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
              <div className="flex gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                {(['General', 'Materials', 'Gear'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setBankTab(tab)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                      bankTab === tab
                        ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {tab}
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
                          <span style={{ color: tierDef?.colorHex }}>
                            {tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}
                          </span>{' '}
                          · {unitVal}g ea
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
                                  BASE_INVENTORY_SLOTS,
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
                                  BASE_INVENTORY_SLOTS,
                                  contentRegistry
                                )
                              }
                              title={
                                isBagFull
                                  ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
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
                              BASE_INVENTORY_SLOTS,
                              contentRegistry
                            )
                          }
                          title={
                            isBagFull
                              ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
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
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                <ArrowLeftRight className="h-4 w-4" />
                {activeChar.name}&apos;s Carried Bag (At-Risk)
              </h3>
              <span
                className={`text-[11px] font-mono-num px-2 py-0.5 rounded border ${getCarriedCapBadgeClass(carriedCount)}`}
              >
                {carriedCount} / {BASE_INVENTORY_SLOTS} Slots
              </span>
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
                        <div className="text-[10px] font-mono-num" style={{ color: tierDef?.colorHex }}>
                          {tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {inst.quantity > 1 && (def?.stackable ?? true) && (
                          <>
                            <input
                              type="number"
                              min={1}
                              max={inst.quantity}
                              aria-label={`Deposit quantity for ${def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}`}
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
                              onClick={() =>
                                sendIntent({
                                  type: 'DEPOSIT_TO_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: getCustomQtyFor(inst.instanceId, inst.quantity),
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold"
                            >
                              Put
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                sendIntent({
                                  type: 'DEPOSIT_TO_BANK',
                                  instanceId: inst.instanceId,
                                  quantity: 1,
                                })
                              }
                              className="min-h-[28px] px-2 rounded-md border border-[var(--border-hairline)] text-[11px]"
                            >
                              +1
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            sendIntent({
                              type: 'DEPOSIT_TO_BANK',
                              instanceId: inst.instanceId,
                            })
                          }
                          className="min-h-[28px] px-2.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold"
                        >
                          All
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

      {/* NPC Shop (Oakhaven Outfitter) */}
      {shop && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold">
                  {contentRegistry.strings.t(shop.nameKey)}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {contentRegistry.strings.t(shop.descriptionKey)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setShopMode('buy')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                  shopMode === 'buy'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Buy Stock
              </button>
              <button
                type="button"
                onClick={() => setShopMode('sell')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 ${
                  shopMode === 'sell'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                Sell Items
              </button>
            </div>
          </div>

          {shopMode === 'buy' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {shop.baseStock.map((entry) => {
                  const def = contentRegistry.items.get(entry.itemId);
                  if (!def) return null;
                  const tierDef = contentRegistry.itemTiers.get(entry.tier);
                  const unitPrice = computeShopBuyPrice(shop, entry, contentRegistry, activeChar);
                  const canFit1 = canFitItemsInContainer(
                    activeChar.inventory,
                    [{ itemId: entry.itemId, tier: entry.tier, quantity: 1 }],
                    BASE_INVENTORY_SLOTS,
                    contentRegistry
                  );
                  const canFit5 = canFitItemsInContainer(
                    activeChar.inventory,
                    [{ itemId: entry.itemId, tier: entry.tier, quantity: 5 }],
                    BASE_INVENTORY_SLOTS,
                    contentRegistry
                  );
                  const canBuy1 = activeChar.carriedGold >= unitPrice && canFit1;
                  const canBuy5 = def.stackable && activeChar.carriedGold >= unitPrice * 5 && canFit5;
                  const lockHint =
                    def.allowedClassIds && !def.allowedClassIds.includes(activeChar.classId)
                      ? `Class: ${def.allowedClassIds.join('/')}`
                      : def.allowedRaceIds && !def.allowedRaceIds.includes(activeChar.raceId)
                        ? `Race: ${def.allowedRaceIds.join('/')}`
                        : null;

                  return (
                    <div
                      key={`${entry.itemId}_${entry.tier}`}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-start gap-2.5">
                        <AssetCrest
                          imageKey={def.imageKey}
                          alt={contentRegistry.strings.t(def.nameKey)}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">
                            {contentRegistry.strings.t(def.nameKey)}
                          </div>
                          <div className="text-[10px] font-mono-num flex flex-wrap gap-1.5">
                            <span style={{ color: tierDef?.colorHex }}>
                              {tierDef ? contentRegistry.strings.t(tierDef.nameKey) : entry.tier}
                            </span>
                            <span className="text-[var(--accent-gold)]">{unitPrice}g</span>
                            {lockHint && <span className="text-amber-300">· {lockHint}</span>}
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">
                            {formatItemStatsSummary(def, tierDef?.statMult ?? 1) ||
                              contentRegistry.strings.t(def.descriptionKey)}
                          </div>
                        </div>
                      </div>

                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={!canBuy1}
                          title={
                            !canFit1
                              ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
                              : activeChar.carriedGold < unitPrice
                                ? 'Not enough carried gold'
                                : undefined
                          }
                          onClick={() =>
                            sendIntent({
                              type: 'SHOP_BUY',
                              shopId: shop.id,
                              itemId: entry.itemId,
                              tier: entry.tier,
                              quantity: 1,
                            })
                          }
                          className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {!canFit1 ? 'Bag Full' : `Buy ×1 (${unitPrice}g)`}
                        </button>
                        {def.stackable && (
                          <button
                            type="button"
                            disabled={!canBuy5}
                            title={
                              !canFit5
                                ? `Inventory Full (${carriedCount}/${BASE_INVENTORY_SLOTS})`
                                : undefined
                            }
                            onClick={() =>
                              sendIntent({
                                type: 'SHOP_BUY',
                                shopId: shop.id,
                                itemId: entry.itemId,
                                tier: entry.tier,
                                quantity: 5,
                              })
                            }
                            className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            ×5
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {shop.rotatingPool.length > 0 && (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                    Guild Rotating Pool Preview:
                  </span>
                  {shop.rotatingPool.map((rot) => {
                    const def = contentRegistry.items.get(rot.itemId);
                    return (
                      <span
                        key={`${rot.itemId}_${rot.tier}`}
                        className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono-num"
                      >
                        [{rot.tier}] {def ? contentRegistry.strings.t(def.nameKey) : rot.itemId} (
                        {computeShopBuyPrice(shop, rot, contentRegistry, activeChar)}g)
                      </span>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {/* Source Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[var(--text-secondary)]">Source:</span>
                  {(
                    saveState.overflowStash.length > 0
                      ? (['inventory', 'bank', 'overflow'] as const)
                      : (['inventory', 'bank'] as const)
                  ).map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSellSource(src)}
                      className={`px-3 py-1.5 rounded-lg font-semibold border ${
                        sellSource === src
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {src === 'inventory'
                        ? 'Sell from Bag'
                        : src === 'bank'
                          ? 'Sell from Bank'
                          : `Sell from Overflow (${saveState.overflowStash.length})`}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendProceedsToBank}
                    onChange={(e) => setSendProceedsToBank(e.target.checked)}
                    className="accent-[var(--accent-gold)]"
                  />
                  Send proceeds to Bank Vault
                </label>
              </div>

              {/* Bulk Sell & Bulk Salvage Filter Panel */}
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      Bulk Sell &amp; Bulk Salvage (
                      {sellSource === 'bank'
                        ? 'Bank Vault'
                        : sellSource === 'overflow'
                          ? 'Overflow Stash'
                          : 'Carried Bag'}
                      )
                    </h3>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Equipped gear, Tool Belt, quest/lore/blueprints, locked items, and no-sell items are always protected.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(BULK_FILTER_PRESETS).map(([key, preset]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setBulkFilter({
                            categories: [...preset.filter.categories],
                            tiers: [...preset.filter.tiers],
                          })
                        }
                        className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium hover:border-[var(--accent-gold)]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category Filter Checkboxes */}
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Types:
                  </span>
                  {BULK_CATEGORY_LABELS.map((cat) => (
                    <label key={cat.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkFilter.categories.includes(cat.id)}
                        onChange={() => toggleBulkCategory(cat.id)}
                        className="accent-[var(--accent-gold)]"
                      />
                      {cat.label}
                    </label>
                  ))}
                </div>

                {/* Tier Multi-Select */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-[var(--text-secondary)] mr-1">Tiers:</span>
                  {ALL_ITEM_TIERS.map((tierId) => {
                    const tDef = contentRegistry.itemTiers.get(tierId);
                    const active = bulkFilter.tiers.includes(tierId);
                    return (
                      <button
                        key={tierId}
                        type="button"
                        onClick={() => toggleBulkTier(tierId)}
                        className={`px-2 py-0.5 rounded-md border font-mono-num capitalize ${
                          active
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 font-semibold'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-60'
                        }`}
                        style={{ color: active ? tDef?.colorHex : undefined }}
                      >
                        {tDef ? contentRegistry.strings.t(tDef.nameKey) : tierId}
                      </button>
                    );
                  })}
                </div>

                {/* Preview Trigger Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
                  <div className="text-xs font-mono-num text-[var(--text-secondary)]">
                    Matching Bulk Sell:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {bulkSellPreview?.totalItemCount ?? 0} item(s)
                    </strong>{' '}
                    →{' '}
                    <strong className="text-[var(--accent-gold)]">
                      +{bulkSellPreview?.grandTotalGold.toLocaleString() ?? 0}g
                    </strong>{' '}
                    · Salvageable:{' '}
                    <strong className="text-emerald-300">
                      {bulkSalvagePreview.totalItemCount} item(s) (+{bulkSalvagePreview.totalXp} XP)
                    </strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={(bulkSellPreview?.totalItemCount ?? 0) === 0}
                      onClick={() => setBulkConfirmMode('sell')}
                      className="min-h-[34px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Preview Bulk Sell ({bulkSellPreview?.grandTotalGold ?? 0}g)
                    </button>
                    <button
                      type="button"
                      disabled={bulkSalvagePreview.totalItemCount === 0}
                      onClick={() => setBulkConfirmMode('salvage')}
                      className="min-h-[34px] px-3.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Preview Bulk Salvage ({bulkSalvagePreview.totalItemCount})
                    </button>
                  </div>
                </div>
              </div>

              {/* Single-Item Sell Grid */}
              {sellList.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-3">
                  No items available to sell in {sellSource === 'bank' ? 'Bank Vault' : 'Carried Bag'}.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {sellList.map((inst) => {
                    const def = contentRegistry.items.get(inst.itemId);
                    const tierDef = contentRegistry.itemTiers.get(inst.tier);
                    const sellUnit = computeShopSellPrice(shop, inst, activeChar, contentRegistry);
                    const isProtected = isItemProtectedFromBulk(inst, def);
                    return (
                      <div
                        key={inst.instanceId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1">
                            {inst.locked && <Lock className="h-3 w-3 text-[var(--accent-gold)] shrink-0" />}
                            <span
                              title={`Exact quantity: ${formatExactNumber(inst.quantity)}`}
                              className="truncate"
                            >
                              {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId} ×
                              {formatCompactNumber(inst.quantity)}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                            <span style={{ color: tierDef?.colorHex }}>
                              {tierDef ? contentRegistry.strings.t(tierDef.nameKey) : inst.tier}
                            </span>{' '}
                            · Sell {sellUnit}g ea
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isProtected}
                            title={isProtected ? 'Protected / Locked / No-Sell item' : undefined}
                            onClick={() =>
                              sendIntent({
                                type: 'SHOP_SELL',
                                shopId: shop.id,
                                instanceId: inst.instanceId,
                                quantity: 1,
                                fromBank: sellSource === 'bank',
                              })
                            }
                            className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            {isProtected ? 'Protected' : `Sell 1 (${sellUnit}g)`}
                          </button>
                          {inst.quantity > 1 && !isProtected && (
                            <button
                              type="button"
                              onClick={() =>
                                sendIntent({
                                  type: 'SHOP_SELL',
                                  shopId: shop.id,
                                  instanceId: inst.instanceId,
                                  quantity: inst.quantity,
                                  fromBank: sellSource === 'bank',
                                })
                              }
                              className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px]"
                            >
                              All
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Bulk Sell / Bulk Salvage Preview Confirmation Modal */}
      {bulkConfirmMode && shop && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={
            bulkConfirmMode === 'sell'
              ? 'Bulk Sell Preview Confirmation'
              : 'Bulk Salvage Preview Confirmation'
          }
        >
          <div className="w-full max-w-xl rounded-2xl border border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">
                  {bulkConfirmMode === 'sell'
                    ? `Confirm Bulk Sell (${sellSource === 'bank' ? 'Bank Vault' : 'Carried Bag'})`
                    : `Confirm Bulk Salvage (${sellSource === 'bank' ? 'Bank Vault' : 'Carried Bag'})`}
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Protected, equipped, Tool Belt, quest/blueprint/lore, and locked items are excluded.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close bulk preview"
                onClick={() => setBulkConfirmMode(null)}
                className="p-1.5 rounded-lg border border-[var(--border-hairline)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {bulkConfirmMode === 'sell' && bulkSellPreview ? (
                <>
                  <div className="space-y-1.5">
                    {bulkSellPreview.lines.map((line) => {
                      const def = contentRegistry.items.get(line.itemId);
                      const tDef = contentRegistry.itemTiers.get(line.tier);
                      return (
                        <div
                          key={`${line.itemId}_${line.tier}`}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between text-xs font-mono-num"
                        >
                          <span className="truncate">
                            {line.totalQty}×{' '}
                            {def ? contentRegistry.strings.t(def.nameKey) : line.itemId}{' '}
                            <span style={{ color: tDef?.colorHex }}>[{line.tier}]</span>
                          </span>
                          <span className="shrink-0">
                            {line.unitPrice}g ea ={' '}
                            <strong className="text-[var(--accent-gold)]">{line.lineTotal}g</strong>
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 px-3.5 py-2.5 flex items-center justify-between text-xs font-mono-num">
                    <span>
                      Grand Total ({bulkSellPreview.totalItemCount} items →{' '}
                      {sendProceedsToBank || sellSource === 'bank' ? 'Bank Vault' : 'Carried Bag'})
                    </span>
                    <strong className="text-sm text-[var(--accent-gold)]">
                      +{bulkSellPreview.grandTotalGold.toLocaleString()}g
                    </strong>
                  </div>
                </>
              ) : (
                <>
                  {bulkSalvagePreview.blockedByCapacity && (
                    <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      Not enough free slots to hold returned salvage materials. Free space or compact stacks first.
                    </div>
                  )}
                  <div className="space-y-1.5">
                    {bulkSalvagePreview.lines.map((line) => {
                      const def = contentRegistry.items.get(line.itemId);
                      const tDef = contentRegistry.itemTiers.get(line.tier);
                      return (
                        <div
                          key={`${line.itemId}_${line.tier}`}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between text-xs font-mono-num"
                        >
                          <span className="truncate">
                            {line.totalQty}×{' '}
                            {def ? contentRegistry.strings.t(def.nameKey) : line.itemId}{' '}
                            <span style={{ color: tDef?.colorHex }}>[{line.tier}]</span>
                          </span>
                          <span className="text-emerald-300 shrink-0">+{line.xpGained} XP</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs space-y-1">
                    <div className="font-semibold text-emerald-200">
                      Expected Material Returns (+{bulkSalvagePreview.totalXp} XP):
                    </div>
                    <div className="flex flex-wrap gap-1.5 font-mono-num text-[11px]">
                      {bulkSalvagePreview.returnedTotals.map((m) => {
                        const tDef = contentRegistry.itemTiers.get(m.tier);
                        return (
                          <span
                            key={`${m.itemId}::${m.tier}`}
                            className="px-2 py-0.5 rounded bg-black/25 border border-emerald-500/30"
                          >
                            +{m.quantity}×{' '}
                            {contentRegistry.strings.t(
                              contentRegistry.items.get(m.itemId)?.nameKey ?? m.itemId
                            )}{' '}
                            <span style={{ color: tDef?.colorHex }}>[{m.tier}]</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkConfirmMode(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[var(--border-hairline)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkConfirmMode === 'salvage' && bulkSalvagePreview.blockedByCapacity}
                onClick={() => {
                  if (bulkConfirmMode === 'sell') {
                    sendIntent({
                      type: 'SHOP_SELL_BULK',
                      shopId: shop.id,
                      source: sellSource,
                      filter: bulkFilter,
                      sendProceedsToBank,
                    });
                  } else {
                    sendIntent({
                      type: 'BULK_SALVAGE',
                      source: sellSource,
                      filter: bulkFilter,
                    });
                  }
                  setBulkConfirmMode(null);
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {bulkConfirmMode === 'sell'
                  ? `Confirm Sell (+${bulkSellPreview?.grandTotalGold.toLocaleString() ?? 0}g)`
                  : `Confirm Salvage (${bulkSalvagePreview.totalItemCount} items)`}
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
  onOpenInCodex,
}: SharedProps & {
  subTab: InventorySubTab;
  onSubTabChange: (next: InventorySubTab) => void;
}) {
  const carriedCount = activeChar.inventory.length;
  const bankCount = saveState.sharedBank.items.length;
  const shopCount = contentRegistry.shops.all().length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Inventory, Bank &amp; Shops</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Manage 12-slot gear, carried bag ({carriedCount}/{BASE_INVENTORY_SLOTS}), shared bank
            ({bankCount}/{saveState.sharedBank.maxSlots}), Heirloom Vault, and {shopCount} regional shops
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 gap-1">
          <button
            type="button"
            onClick={() => onSubTabChange('bag')}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'bag'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Package className="h-4 w-4" />
            Bag &amp; Gear ({carriedCount}/{BASE_INVENTORY_SLOTS})
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange('bank')}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'bank'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Landmark className="h-4 w-4" />
            Shared Bank ({bankCount}/{saveState.sharedBank.maxSlots})
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange('shop')}
            className={`min-h-[44px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'shop'
                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Store className="h-4 w-4" />
            Shops ({shopCount})
          </button>
        </div>
      </div>

      {subTab === 'bag' ? (
        <InventoryGearView
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          onOpenInCodex={onOpenInCodex}
        />
      ) : subTab === 'shop' ? (
        <MultiShopBrowserPanel
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
        />
      ) : (
        <BankAndShopView
          saveState={saveState}
          activeChar={activeChar}
          sendIntent={sendIntent}
          onOpenInCodex={onOpenInCodex}
        />
      )}
    </div>
  );
}

