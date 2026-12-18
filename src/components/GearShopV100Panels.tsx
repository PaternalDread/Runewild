import { useMemo, useState } from 'react';
import {
  Archive,
  Coins,
  Hammer,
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
import { computeShopBuyPrice, computeShopSellPrice } from '../sim/inventory';
import { computeAffixRerollCost } from '../sim/v100Formulas';
import { formatCompactNumber } from '../utils/formatters';
import type {
  CharacterState,
  ContentId,
  EquipSlotId,
  GameIntent,
  ItemInstance,
  LoadoutKind,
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

  const loadouts: { id: LoadoutKind; label: string; icon: typeof Sword }[] = [
    { id: 'combat', label: 'Combat Loadout', icon: Sword },
    { id: 'crafting', label: 'Crafting Loadout', icon: Hammer },
    { id: 'gathering', label: 'Gathering Loadout', icon: Trees },
  ];

  return (
    <div
      data-testid="loadout-and-repair-bar"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {loadouts.map((lo) => {
          const Icon = lo.icon;
          return (
            <button
              key={lo.id}
              type="button"
              onClick={() => sendIntent({ type: 'AUTO_EQUIP_LOADOUT', loadout: lo.id })}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[var(--accent-gold)]/20"
            >
              <Icon className="h-3.5 w-3.5" />
              Auto-Equip {lo.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={totalRepairAll <= 0}
          onClick={() => sendIntent({ type: 'REPAIR_ALL_GEAR' })}
          className="min-h-[34px] px-3 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
        >
          <Wrench className="h-3.5 w-3.5" />
          Repair All ({formatCompactNumber(totalRepairAll)}g)
        </button>
        <button
          type="button"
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

                <button
                  type="button"
                  disabled={totalGold < rerollCost}
                  onClick={() =>
                    sendIntent({
                      type: 'REROLL_ITEM_AFFIXES',
                      instanceId: selectedEntry.inst.instanceId,
                      source: selectedEntry.source,
                      slot: selectedEntry.slot,
                    })
                  }
                  className="w-full min-h-[36px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reforge Affixes ({formatCompactNumber(rerollCost)}g)
                </button>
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

export function MultiShopBrowserPanel({ saveState, activeChar, sendIntent }: SharedV100Props) {
  const allShops = useMemo(() => contentRegistry.shops.all(), []);
  const [selectedShopId, setSelectedShopId] = useState<ContentId>(
    allShops[0]?.id ?? 'shop_oakhaven_outfitter'
  );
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
          <div className="text-xs font-mono-num text-[var(--accent-gold)] font-bold inline-flex items-center gap-1.5">
            <Coins className="h-4 w-4" />
            Available Gold: {formatCompactNumber(totalGold)}g
          </div>
        </div>

        {/* Regional Outfitters (7) */}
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

        {/* Faction Quartermasters (4) */}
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

        {/* Active Shop Stock */}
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
                const disabled =
                  shopLockedByRep || shopLockedByQuest || lockedItemRep || lockedItemQuest;
                const canAfford1 = totalGold >= price;
                const canAfford5 = totalGold >= price * 5;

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
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Sell from Bag */}
            {activeChar.inventory.length > 0 && (
              <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ShoppingBag className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                  Quick Sell Carried Items
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {activeChar.inventory.slice(0, 12).map((inst) => {
                    const def = contentRegistry.items.get(inst.itemId);
                    if (!def) return null;
                    const unitSell = computeShopSellPrice(
                      selectedShop,
                      inst,
                      activeChar,
                      contentRegistry
                    );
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
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            sendIntent({
                              type: 'SHOP_SELL',
                              shopId: selectedShop.id,
                              instanceId: inst.instanceId,
                              quantity: 1,
                            })
                          }
                          className="min-h-[28px] px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 text-[10px] font-bold shrink-0"
                        >
                          Sell 1
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
