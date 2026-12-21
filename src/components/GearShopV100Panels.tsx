import { useMemo, useState } from 'react';
import {
  Archive,
  Coins,
  Lock,
  RefreshCw,
  Shield,
  ShoppingBag,
  Sparkles,
  Store,
  Sword,
  Trees,
  Wrench,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import { computeRepairCost } from '../sim/crafting';
import {
  computeShopBuyPrice,
  computeShopSellPrice,
  isMidRunGearSwapLocked,
} from '../sim/inventory';
import {
  ALL_ITEM_TIERS,
  BULK_FILTER_PRESETS,
  isItemProtectedFromBulk,
  previewBulkSell,
} from '../sim/inventoryRules';
import { computeAffixRerollCost } from '../sim/v100Formulas';
import {
  evaluateAccountRarityGate,
  evaluateConsumableWtGate,
} from '../sim/worldTierRules';
import { formatCompactNumber } from '../utils/formatters';
import type {
  BulkActionFilter,
  BulkItemCategory,
  CharacterState,
  ContentId,
  EquipSlotId,
  GameIntent,
  ItemInstance,
  ItemTierId,
  SaveState,
} from '../types/schema';

interface SharedV100Props {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
}

export function LoadoutAndRepairBar({ activeChar, sendIntent }: SharedV100Props) {
  const damagedGearCost = useMemo(() => {
    let total = 0;
    for (const inst of Object.values(activeChar.equipment)) {
      if (!inst || !inst.maxDurability || inst.durability === undefined) continue;
      if (inst.durability < inst.maxDurability) {
        const def = contentRegistry.items.get(inst.itemId);
        total += def ? computeRepairCost(def, inst, 'workshop', contentRegistry).goldCost : 0;
      }
    }
    return total;
  }, [activeChar.equipment]);

  const damagedToolsCost = useMemo(() => {
    let total = 0;
    for (const inst of Object.values(activeChar.toolBelt)) {
      if (!inst || !inst.maxDurability || inst.durability === undefined) continue;
      if (inst.durability < inst.maxDurability) {
        const def = contentRegistry.items.get(inst.itemId);
        total += def ? computeRepairCost(def, inst, 'workshop', contentRegistry).goldCost : 0;
      }
    }
    return total;
  }, [activeChar.toolBelt]);

  const totalRepairAll = damagedGearCost + damagedToolsCost;
  const swapLocked = isMidRunGearSwapLocked(activeChar);
  const activeDomain = activeChar.loadoutConfig?.activeDomain ?? 'combat';

  return (
    <div
      data-testid="loadout-and-repair-bar"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-2.5"
    >
      {/* Active Loadout Status Indicator */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)]">
          {activeDomain === 'lifeskill' ? (
            <Trees className="h-3.5 w-3.5" />
          ) : (
            <Sword className="h-3.5 w-3.5" />
          )}
          Active Loadout: {activeDomain === 'lifeskill' ? 'Lifeskill' : 'Combat'}
        </span>
        <span className="text-[11px] text-[var(--text-secondary)]">
          Switch between Combat &amp; Lifeskill tabs below to preview or activate
        </span>
        {swapLocked && (
          <span className="text-[10px] font-mono-num text-amber-300 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10">
            <Lock className="h-3 w-3" />
            Abyssal Lock
          </span>
        )}
      </div>

      {/* Atomic Repair Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="repair-all-gear-btn"
          disabled={totalRepairAll <= 0}
          onClick={() => sendIntent({ type: 'REPAIR_ALL_GEAR' })}
          className="min-h-[34px] px-3 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
        >
          <Wrench className="h-3.5 w-3.5" />
          Repair All ({formatCompactNumber(totalRepairAll)}g)
        </button>
        <button
          type="button"
          data-testid="repair-all-tools-btn"
          disabled={damagedToolsCost <= 0}
          onClick={() => sendIntent({ type: 'REPAIR_ALL_TOOLS' })}
          className="min-h-[34px] px-3 rounded-lg border border-sky-500/45 bg-sky-500/12 text-sky-300 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
        >
          <Wrench className="h-3.5 w-3.5" />
          Repair Tools ({formatCompactNumber(damagedToolsCost)}g)
        </button>
      </div>
    </div>
  );
}

export function AffixAndHeirloomPanel({ saveState, activeChar, sendIntent }: SharedV100Props) {
  const rerollableItems = useMemo(() => {
    const out: {
      inst: ItemInstance;
      source: 'equipment' | 'inventory';
      slot?: EquipSlotId;
      label: string;
    }[] = [];
    for (const [slotKey, inst] of Object.entries(activeChar.equipment)) {
      if (!inst || inst.tier === 'poor' || inst.tier === 'common') continue;
      const def = contentRegistry.items.get(inst.itemId);
      if (!def || def.kind !== 'equipment') continue;
      out.push({
        inst,
        source: 'equipment',
        slot: slotKey as EquipSlotId,
        label: `[Equipped] ${contentRegistry.strings.t(def.nameKey)} (${inst.tier})`,
      });
    }
    for (const inst of activeChar.inventory) {
      if (inst.tier === 'poor' || inst.tier === 'common') continue;
      const def = contentRegistry.items.get(inst.itemId);
      if (!def || def.kind !== 'equipment') continue;
      out.push({
        inst,
        source: 'inventory',
        label: `[Bag] ${contentRegistry.strings.t(def.nameKey)} (${inst.tier})`,
      });
    }
    return out;
  }, [activeChar.equipment, activeChar.inventory]);

  const [selectedRerollId, setSelectedRerollId] = useState<string>(
    rerollableItems[0]?.inst.instanceId ?? ''
  );

  const selectedEntry =
    rerollableItems.find((r) => r.inst.instanceId === selectedRerollId) ?? rerollableItems[0];
  const selectedDef = selectedEntry
    ? contentRegistry.items.get(selectedEntry.inst.itemId)
    : undefined;
  const rerollCost =
    selectedEntry && selectedDef
      ? computeAffixRerollCost(
          selectedDef.tierIndex ?? 1,
          selectedEntry.inst.affixRerollCount ?? 0
        )
      : 0;

  const vault = saveState.account.heirloomVault ?? { maxSlots: 10, items: [] };
  const storableBagGear = useMemo(
    () =>
      activeChar.inventory.filter((inst) => {
        const def = contentRegistry.items.get(inst.itemId);
        return def && (def.kind === 'equipment' || def.kind === 'tool');
      }),
    [activeChar.inventory]
  );

  const totalGold = activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Affix Enchanting / Reroll Bench */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
          <div>
            <h3 className="font-display text-sm font-bold">Affix Reforging &amp; Enchantment</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Reroll affixes on Uncommon+ equipment (Mythic retains its Capstone passive)
            </p>
          </div>
        </div>

        {rerollableItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-3 text-xs text-[var(--text-secondary)]">
            Equip or carry Uncommon or higher gear to inspect and reroll affixes.
          </div>
        ) : (
          <div className="space-y-2.5">
            <select
              aria-label="Select item to reroll affixes"
              value={selectedEntry?.inst.instanceId ?? ''}
              onChange={(e) => setSelectedRerollId(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs"
            >
              {rerollableItems.map((entry) => (
                <option key={entry.inst.instanceId} value={entry.inst.instanceId}>
                  {entry.label}
                </option>
              ))}
            </select>

            {selectedEntry && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold capitalize">{selectedEntry.inst.tier} Affixes</span>
                  <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                    Rerolls: {selectedEntry.inst.affixRerollCount ?? 0}
                  </span>
                </div>
                {(selectedEntry.inst.affixes ?? []).length === 0 ? (
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    No rolled affixes yet — reforge to imprint new bonuses.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {(selectedEntry.inst.affixes ?? []).map((af, idx) => (
                      <div
                        key={`${af.id}_${idx}`}
                        className="flex items-center justify-between text-[11px] font-mono-num"
                      >
                        <span className={af.isCapstone ? 'text-amber-300 font-bold' : ''}>
                          {af.isCapstone ? '★ ' : '• '}
                          {af.stat.replace(/_/g, ' ')}
                        </span>
                        <span className="text-emerald-300">+{af.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {(() => {
                  const reforgeWtGate = evaluateAccountRarityGate(
                    saveState.account,
                    selectedEntry.inst.tier,
                    'reforge',
                    selectedDef?.kind
                  );
                  const reforgeBlockedByWt = !reforgeWtGate.allowed;
                  return (
                    <div className="space-y-2">
                      {reforgeBlockedByWt && (
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            data-testid="reforge-wt-lock-badge"
                            title={reforgeWtGate.tooltipReason}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-400/45 bg-amber-500/15 text-amber-200 font-bold text-[10px]"
                          >
                            <Lock className="h-3 w-3" />
                            Requires WT {reforgeWtGate.requiredWT}
                          </span>
                          <span className="font-mono-num text-[var(--text-secondary)]">
                            Cost: {formatCompactNumber(rerollCost)}g
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        data-testid="reforge-affixes-btn"
                        disabled={totalGold < rerollCost || reforgeBlockedByWt}
                        title={reforgeBlockedByWt ? reforgeWtGate.tooltipReason : undefined}
                        onClick={() =>
                          sendIntent({
                            type: 'REROLL_ITEM_AFFIXES',
                            instanceId: selectedEntry.inst.instanceId,
                            source: selectedEntry.source,
                            slot: selectedEntry.slot,
                          })
                        }
                        className="w-full min-h-[36px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {reforgeBlockedByWt
                          ? `Requires WT ${reforgeWtGate.requiredWT} (${formatCompactNumber(rerollCost)}g)`
                          : `Reforge Affixes (${formatCompactNumber(rerollCost)}g)`}
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Account-Wide Heirloom Vault */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-[var(--accent-gold)]" />
            <div>
              <h3 className="font-display text-sm font-bold">
                Heirloom Vault ({vault.items.length}/{vault.maxSlots})
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Survives Account Rebirth intact · Enforces level, class &amp; World Tier equip gates
              </p>
            </div>
          </div>
        </div>

        {vault.items.length > 0 && (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {vault.items.map((inst) => {
              const def = contentRegistry.items.get(inst.itemId);
              return (
                <div
                  key={inst.instanceId}
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--text-secondary)] capitalize">
                      {inst.tier} · {(inst.affixes ?? []).length} affixes
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      sendIntent({ type: 'RETRIEVE_HEIRLOOM', instanceId: inst.instanceId })
                    }
                    className="min-h-[30px] px-2.5 rounded-lg border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-[11px] font-bold shrink-0"
                  >
                    Retrieve
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {vault.items.length < vault.maxSlots && storableBagGear.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
              Store Carried Gear / Tool as Heirloom
            </div>
            <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
              {storableBagGear.slice(0, 6).map((inst) => {
                const def = contentRegistry.items.get(inst.itemId);
                return (
                  <div
                    key={inst.instanceId}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate">
                      {def ? contentRegistry.strings.t(def.nameKey) : inst.itemId}{' '}
                      <span className="text-[10px] text-[var(--text-secondary)] capitalize">
                        ({inst.tier})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        sendIntent({ type: 'STORE_HEIRLOOM', instanceId: inst.instanceId })
                      }
                      className="min-h-[26px] px-2 rounded-md border border-amber-500/45 bg-amber-500/12 text-amber-300 text-[10px] font-bold shrink-0"
                    >
                      Store
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const SHOP_BULK_CATEGORIES: { id: BulkItemCategory; label: string }[] = [
  { id: 'junk', label: 'Junk' },
  { id: 'gear', label: 'Gear' },
  { id: 'tool', label: 'Tools' },
  { id: 'material', label: 'Materials' },
  { id: 'consumable', label: 'Consumables' },
];

export function MultiShopBrowserPanel({
  saveState,
  activeChar,
  sendIntent,
  initialMode = 'buy',
}: SharedV100Props & { initialMode?: 'buy' | 'sell' }) {
  const allShops = useMemo(() => contentRegistry.shops.all(), []);
  const [selectedShopId, setSelectedShopId] = useState<ContentId>(
    allShops[0]?.id ?? 'shop_oakhaven_outfitter'
  );
  const [shopMode, setShopMode] = useState<'buy' | 'sell'>(initialMode);
  const [sellSource, setSellSource] = useState<'inventory' | 'bank' | 'overflow'>('inventory');
  const [sendProceedsToBank, setSendProceedsToBank] = useState(false);
  const [bulkSellFilter, setBulkSellFilter] = useState<BulkActionFilter>(
    BULK_FILTER_PRESETS.poor_junk.filter
  );
  const [confirmBulkSellOpen, setConfirmBulkSellOpen] = useState(false);

  const selectedShop = allShops.find((s) => s.id === selectedShopId) ?? allShops[0];

  const outfitters = useMemo(
    () => allShops.filter((s) => s.shopKind !== 'quartermaster' && s.shopKind !== 'endgame'),
    [allShops]
  );
  const quartermasters = useMemo(
    () => allShops.filter((s) => s.shopKind === 'quartermaster' || s.shopKind === 'endgame'),
    [allShops]
  );

  const shopRep = selectedShop?.factionId
    ? activeChar.factionReputation[selectedShop.factionId] ?? 0
    : 0;
  const shopLockedByRep =
    Boolean(selectedShop?.minFactionRep) && shopRep < (selectedShop?.minFactionRep ?? 0);
  const shopLockedByQuest =
    Boolean(selectedShop?.requiredQuestId) &&
    !activeChar.completedQuestIds.includes(selectedShop!.requiredQuestId!);

  const totalGold = activeChar.carriedGold + (saveState.account.currencies.gold ?? 0);

  const effectiveSellSource: 'inventory' | 'bank' | 'overflow' =
    sellSource === 'overflow' && saveState.overflowStash.length === 0 ? 'inventory' : sellSource;

  const sellList =
    effectiveSellSource === 'bank'
      ? saveState.sharedBank.items
      : effectiveSellSource === 'overflow'
        ? saveState.overflowStash
        : activeChar.inventory;

  const bulkSellPreview = useMemo(() => {
    if (!selectedShop) return null;
    return previewBulkSell({
      items: sellList,
      shop: selectedShop,
      character: activeChar,
      filter: bulkSellFilter,
      computeSellUnitPrice: computeShopSellPrice,
      registry: contentRegistry,
    });
  }, [sellList, selectedShop, activeChar, bulkSellFilter]);

  const toggleBulkSellCategory = (cat: BulkItemCategory) => {
    setBulkSellFilter((prev) => {
      const has = prev.categories.includes(cat);
      const next = has ? prev.categories.filter((c) => c !== cat) : [...prev.categories, cat];
      return { ...prev, categories: next };
    });
  };

  const toggleBulkSellTier = (tier: ItemTierId) => {
    setBulkSellFilter((prev) => {
      const has = prev.tiers.includes(tier);
      const next = has ? prev.tiers.filter((t) => t !== tier) : [...prev.tiers, tier];
      return { ...prev, tiers: next };
    });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-[var(--accent-gold)]" />
            <div>
              <h3 className="font-display text-base font-bold">
                Kaeldrin Regional Outfitters &amp; Faction Quartermasters ({allShops.length})
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Regional Outfitters stock Common baseline gear; Quartermasters stock curated Uncommon/Rare faction supplies
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="text-xs font-mono-num text-[var(--accent-gold)] font-bold inline-flex items-center gap-1.5">
              <Coins className="h-4 w-4" />
              {formatCompactNumber(totalGold)}g
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              <button
                type="button"
                data-testid="shop-mode-buy"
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
                data-testid="shop-mode-sell"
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
        </div>

        {/* Regional Outfitters */}
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
            Regional Outfitters ({outfitters.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {outfitters.map((shop) => {
              const active = selectedShop?.id === shop.id;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => setSelectedShopId(shop.id)}
                  className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {contentRegistry.strings.t(shop.nameKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Faction Quartermasters */}
        {quartermasters.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-secondary)]">
              Curated Faction Quartermasters ({quartermasters.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quartermasters.map((shop) => {
                const active = selectedShop?.id === shop.id;
                const rep = shop.factionId ? activeChar.factionReputation[shop.factionId] ?? 0 : 0;
                const locked = Boolean(shop.minFactionRep && rep < shop.minFactionRep);
                return (
                  <button
                    key={shop.id}
                    type="button"
                    onClick={() => setSelectedShopId(shop.id)}
                    className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {locked ? <Lock className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                    {contentRegistry.strings.t(shop.nameKey)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Shop Buy / Sell Panel */}
        {selectedShop && (
          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display text-sm font-bold">
                  {contentRegistry.strings.t(selectedShop.nameKey)}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {contentRegistry.strings.t(selectedShop.descriptionKey)}
                </div>
              </div>
              {(shopLockedByRep || shopLockedByQuest) && (
                <span className="text-[11px] font-mono-num px-2.5 py-1 rounded-lg border border-amber-500/45 bg-amber-500/12 text-amber-300">
                  {shopLockedByRep
                    ? `Requires ${selectedShop.minFactionRep} Faction Rep (Current ${shopRep})`
                    : 'Requires Faction Unlock Quest'}
                </span>
              )}
            </div>

            {shopMode === 'buy' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {selectedShop.baseStock.map((entry, idx) => {
                  const def = contentRegistry.items.get(entry.itemId);
                  if (!def) return null;
                  const tier = entry.tier ?? 'common';
                  const price = computeShopBuyPrice(
                    selectedShop,
                    entry,
                    contentRegistry,
                    activeChar
                  );
                  const lockedItemRep = Boolean(entry.minFactionRep && shopRep < entry.minFactionRep);
                  const lockedItemQuest = Boolean(
                    entry.requiredQuestId &&
                      !activeChar.completedQuestIds.includes(entry.requiredQuestId)
                  );
                  const consWtGate =
                    def.kind === 'consumable'
                      ? evaluateConsumableWtGate(saveState.account, def, 'shop')
                      : null;
                  const rarityWtGate =
                    def.kind !== 'consumable'
                      ? evaluateAccountRarityGate(saveState.account, tier, 'shop', def.kind)
                      : null;
                  const lockedByWt = Boolean(
                    (consWtGate && !consWtGate.allowed) || (rarityWtGate && !rarityWtGate.allowed)
                  );
                  const wtBadgeLabel =
                    consWtGate && !consWtGate.allowed
                      ? consWtGate.badgeLabel
                      : rarityWtGate && !rarityWtGate.allowed
                        ? `Requires WT ${rarityWtGate.requiredWT}`
                        : undefined;
                  const wtTooltipReason =
                    consWtGate && !consWtGate.allowed
                      ? consWtGate.tooltipReason
                      : rarityWtGate && !rarityWtGate.allowed
                        ? rarityWtGate.tooltipReason
                        : undefined;
                  const disabled =
                    shopLockedByRep ||
                    shopLockedByQuest ||
                    lockedItemRep ||
                    lockedItemQuest ||
                    lockedByWt;
                  const canAfford1 = totalGold >= price;
                  const canAfford5 = totalGold >= price * 5;
                  const canAfford10 = totalGold >= price * 10;

                  return (
                    <div
                      key={`${selectedShop.id}_${entry.itemId}_${tier}_${idx}`}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <AssetCrest
                          imageKey={def.imageKey}
                          alt={contentRegistry.strings.t(def.nameKey)}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">
                            {contentRegistry.strings.t(def.nameKey)}
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--text-secondary)] capitalize">
                            {tier} · {def.kind}
                            {entry.minFactionRep ? ` · Rep ${entry.minFactionRep}+` : ''}
                          </div>
                          {lockedByWt && wtBadgeLabel && (
                            <span
                              data-testid={`shop-wt-lock-${entry.itemId}`}
                              title={wtTooltipReason}
                              className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded border border-amber-400/45 bg-amber-500/15 text-amber-200 text-[10px] font-bold"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              {wtBadgeLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-num font-bold text-[var(--accent-gold)]">
                          {formatCompactNumber(price)}g
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={disabled || !canAfford1}
                            onClick={() =>
                              sendIntent({
                                type: 'SHOP_BUY',
                                shopId: selectedShop.id,
                                itemId: entry.itemId,
                                tier,
                                quantity: 1,
                              })
                            }
                            className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold disabled:opacity-40"
                          >
                            Buy ×1
                          </button>
                          {def.stackable && (
                            <>
                              <button
                                type="button"
                                disabled={disabled || !canAfford5}
                                onClick={() =>
                                  sendIntent({
                                    type: 'SHOP_BUY',
                                    shopId: selectedShop.id,
                                    itemId: entry.itemId,
                                    tier,
                                    quantity: 5,
                                  })
                                }
                                className="min-h-[30px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[11px] font-bold disabled:opacity-40"
                              >
                                ×5
                              </button>
                              <button
                                type="button"
                                disabled={disabled || !canAfford10}
                                onClick={() =>
                                  sendIntent({
                                    type: 'SHOP_BUY',
                                    shopId: selectedShop.id,
                                    itemId: entry.itemId,
                                    tier,
                                    quantity: 10,
                                  })
                                }
                                className="min-h-[30px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-bold disabled:opacity-40"
                              >
                                ×10
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Bag / Bank / Overflow Sell Source Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      saveState.overflowStash.length > 0
                        ? (['inventory', 'bank', 'overflow'] as const)
                        : (['inventory', 'bank'] as const)
                    ).map((src) => (
                      <button
                        key={src}
                        type="button"
                        data-testid={`shop-sell-source-${src}`}
                        onClick={() => setSellSource(src)}
                        className={`min-h-[32px] px-3 rounded-lg font-semibold border ${
                          effectiveSellSource === src
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {src === 'inventory'
                          ? `Bag (${activeChar.inventory.length})`
                          : src === 'bank'
                            ? `Bank (${saveState.sharedBank.items.length})`
                            : `Overflow (${saveState.overflowStash.length})`}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sendProceedsToBank}
                        onChange={(e) => setSendProceedsToBank(e.target.checked)}
                        className="accent-[var(--accent-gold)]"
                      />
                      Send gold to Bank
                    </label>
                  </div>
                </div>

                {/* Bulk Sell Controls & Live Gold Preview */}
                <div
                  data-testid="shop-bulk-sell-panel"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold">
                      Bulk Sell ({effectiveSellSource === 'bank' ? 'Shared Bank' : effectiveSellSource === 'overflow' ? 'Overflow Stash' : 'Carried Bag'})
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(Object.keys(BULK_FILTER_PRESETS) as (keyof typeof BULK_FILTER_PRESETS)[]).map(
                        (presetKey) => (
                          <button
                            key={presetKey}
                            type="button"
                            onClick={() => setBulkSellFilter(BULK_FILTER_PRESETS[presetKey].filter)}
                            className="min-h-[28px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold hover:border-[var(--accent-gold)]"
                          >
                            {BULK_FILTER_PRESETS[presetKey].label}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                        Types:
                      </span>
                      {SHOP_BULK_CATEGORIES.map((cat) => {
                        const active = bulkSellFilter.categories.includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleBulkSellCategory(cat.id)}
                            className={`min-h-[26px] px-2 rounded-md border text-[11px] font-semibold ${
                              active
                                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
                        Rarities:
                      </span>
                      {ALL_ITEM_TIERS.map((tier) => {
                        const active = bulkSellFilter.tiers.includes(tier);
                        return (
                          <button
                            key={tier}
                            type="button"
                            onClick={() => toggleBulkSellTier(tier)}
                            className={`min-h-[26px] px-2 rounded-md border text-[11px] font-semibold capitalize ${
                              active
                                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {tier}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
                    <div className="text-xs font-mono-num text-[var(--text-secondary)]">
                      Matched:{' '}
                      <strong className="text-[var(--text-primary)]">
                        {bulkSellPreview?.totalItemCount ?? 0} items (
                        {bulkSellPreview?.totalStackCount ?? 0} stacks)
                      </strong>{' '}
                      · Est.{' '}
                      <strong className="text-[var(--accent-gold)]">
                        +{formatCompactNumber(bulkSellPreview?.grandTotalGold ?? 0)}g
                      </strong>
                      {(bulkSellPreview?.skippedProtectedCount ?? 0) > 0 && (
                        <span> · {bulkSellPreview!.skippedProtectedCount} protected skipped</span>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid="shop-bulk-sell-trigger-btn"
                      disabled={!bulkSellPreview || bulkSellPreview.totalItemCount === 0}
                      onClick={() => setConfirmBulkSellOpen(true)}
                      className="min-h-[32px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Bulk Sell ({bulkSellPreview?.totalItemCount ?? 0} · +
                      {formatCompactNumber(bulkSellPreview?.grandTotalGold ?? 0)}g)
                    </button>
                  </div>
                </div>

                {sellList.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] italic">
                    No items in selected storage to sell.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
                    {sellList.map((inst) => {
                      const def = contentRegistry.items.get(inst.itemId);
                      if (!def) return null;
                      const unitSell = computeShopSellPrice(
                        selectedShop,
                        inst,
                        activeChar,
                        contentRegistry
                      );
                      const protectedItem = isItemProtectedFromBulk(inst, def);
                      return (
                        <div
                          key={inst.instanceId}
                          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              {inst.quantity}× {contentRegistry.strings.t(def.nameKey)}
                            </div>
                            <div className="text-[10px] font-mono-num text-[var(--accent-gold)]">
                              {formatCompactNumber(unitSell)}g ea
                              {protectedItem ? ' · Protected' : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={protectedItem}
                              onClick={() =>
                                sendIntent({
                                  type: 'SHOP_SELL',
                                  shopId: selectedShop.id,
                                  instanceId: inst.instanceId,
                                  quantity: 1,
                                  source: effectiveSellSource,
                                  sendProceedsToBank,
                                })
                              }
                              className="min-h-[28px] px-2 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[10px] font-bold disabled:opacity-40"
                            >
                              ×1
                            </button>
                            {inst.quantity > 1 && (
                              <button
                                type="button"
                                disabled={protectedItem}
                                onClick={() =>
                                  sendIntent({
                                    type: 'SHOP_SELL',
                                    shopId: selectedShop.id,
                                    instanceId: inst.instanceId,
                                    quantity: inst.quantity,
                                    source: effectiveSellSource,
                                    sendProceedsToBank,
                                  })
                                }
                                className="min-h-[28px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[10px] font-bold disabled:opacity-40"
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

                {/* Bulk Sell Confirmation Modal */}
                {confirmBulkSellOpen && bulkSellPreview && bulkSellPreview.totalItemCount > 0 && (
                  <div
                    data-testid="shop-bulk-sell-confirm-modal"
                    className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Confirm Bulk Sell"
                  >
                    <div className="w-full max-w-md rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
                      <div className="flex items-start gap-2.5">
                        <Coins className="h-5 w-5 text-[var(--accent-gold)] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h3 className="font-display text-base font-bold">
                            Confirm Bulk Sell ({bulkSellPreview.totalItemCount} Items)
                          </h3>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Sell{' '}
                            <strong className="text-[var(--text-primary)]">
                              {bulkSellPreview.totalItemCount} unlocked items
                            </strong>{' '}
                            to {contentRegistry.strings.t(selectedShop.nameKey)} for{' '}
                            <strong className="text-[var(--accent-gold)]">
                              +{formatCompactNumber(bulkSellPreview.grandTotalGold)}g
                            </strong>{' '}
                            (
                            {sendProceedsToBank || effectiveSellSource === 'bank'
                              ? 'sent to Shared Bank Vault'
                              : 'added to Carried Gold'}
                            )?
                          </p>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmBulkSellOpen(false)}
                          className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid="shop-bulk-sell-confirm-btn"
                          onClick={() => {
                            sendIntent({
                              type: 'SHOP_SELL_BULK',
                              shopId: selectedShop.id,
                              source: effectiveSellSource,
                              filter: bulkSellFilter,
                              sendProceedsToBank,
                            });
                            setConfirmBulkSellOpen(false);
                          }}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
                        >
                          Confirm Bulk Sell
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
