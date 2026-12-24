import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import pkgJson from '../../package.json';
import { ActionQueueDrawer } from '../components/ActionQueueDrawer';
import { APP_VERSION } from '../components/UpdatesPanel';
import { WorkshopView } from '../components/WorkshopView';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import manifestLock from '../content/id-manifest.lock.json';
import {
  CONSUMABLE_FAMILIES,
  CONSUMABLE_TIER_MATRIX_EXEMPT_IDS,
  CONSUMABLE_TIER_TO_RARITY,
  VALID_CONSUMABLE_SKILL_CATEGORIES,
  V110_PART3_NEAREST_FALLBACK_CONSUMABLE_IDS,
  V110_PART3_RETIRED_CONSUMABLE_ALIASES,
  getCanonicalConsumableItemId,
  getCanonicalConsumableRecipeId,
  getUtilityConsumableMinWorldTier,
} from '../content/items/v100Consumables';
import { contentRegistry, createContentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import {
  computeTargetTierCraftPreview,
  getRecipeBlockingStatus,
  getTierRank,
} from './crafting';
import { ENDGAME_VENDOR_OFFERS, type EndgameVendorOfferDef } from '../content/endgame';
import {
  buyEndgameVendorOfferOnDraft,
  performRebirthOnDraft,
} from './endgame';
import { advanceState, dispatchIntent } from './engine';
import {
  evaluateGambleRarityAttempt,
  shopBuyOnDraft,
} from './inventory';
import { compactStacksInPlace } from './inventoryRules';
import {
  SAVE_MIGRATION_TARGET_VERSION,
  V110_PART3_MIGRATION_STEPS,
  migrateSaveState,
  migrate_v1_0_3_to_v1_1_0,
} from './migrations';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { V100_VERSION } from './v100Formulas';
import {
  LEGACY_CLAMPED_BANK_DEPOSIT_REASON,
  TIER_MAX_RARITY,
  evaluateConsumableWtGate,
  getConsumableMinWorldTier,
  isConsumableExceedingAccountWtGate,
} from './worldTierRules';
import type { ItemDef, ItemInstance, SaveState } from '../types/schema';

describe('Runewild v1.1.0 — Part 3 of 6: Finalized Consumables & Parity Lock (216 Items)', () => {
  it('1. locks exactly 216 tier-matrix consumables (18 families x 12 tiers), canonical tier->rarity mapping, 0 orphans, and version parity strictly 1.1.0', () => {
    // Version parity lock (strictly 1.1.0, never 1.0.4/1.0.5/1.0.6)
    expect(pkgJson.version).toBe('1.4.1');
    expect(APP_VERSION).toBe('1.4.1');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.1');
    expect(V100_VERSION).toBe('1.4.1');
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe('1.4.1');
    expect(manifestLock.contentVersion).toBe('1.4.1');

    // Family split: 6 Combat/Recovery, 9 Lifeskill, 3 Utility = 18 families
    expect(CONSUMABLE_FAMILIES.length).toBe(18);
    expect(CONSUMABLE_FAMILIES.filter((f) => f.group === 'combat_recovery').length).toBe(6);
    expect(CONSUMABLE_FAMILIES.filter((f) => f.group === 'lifeskill').length).toBe(9);
    expect(CONSUMABLE_FAMILIES.filter((f) => f.group === 'utility').length).toBe(3);

    // Frozen exempt allowlist: exactly 3 items
    expect([...CONSUMABLE_TIER_MATRIX_EXEMPT_IDS]).toEqual([
      'item_class_change_rune',
      'item_hearth_ration',
      'item_birch_tonic',
    ]);

    const allConsumables = contentRegistry.items
      .all()
      .filter((i) => i.kind === 'consumable');
    const exemptConsumables = allConsumables.filter((i) => i.exemptFromTierMatrix === true);
    const matrixConsumables = allConsumables.filter((i) => !i.exemptFromTierMatrix);

    expect(exemptConsumables.map((i) => i.id).sort()).toEqual(
      [...CONSUMABLE_TIER_MATRIX_EXEMPT_IDS].sort()
    );
    expect(matrixConsumables.length).toBe(216);
    expect(allConsumables.length).toBe(219);

    // Every (family, tier 1..12) has exactly 1 canonical item with canonical fixedRarity <= TIER_MAX_RARITY[tier]
    const seenFamilyTier = new Set<string>();
    const recipeByOutput = new Map<string, string>();
    for (const rec of contentRegistry.recipes.all()) {
      for (const out of rec.outputs) {
        recipeByOutput.set(out.itemId, rec.id);
      }
    }

    for (const fam of CONSUMABLE_FAMILIES) {
      for (let tier = 1; tier <= 12; tier++) {
        const expectedId = getCanonicalConsumableItemId(fam.id, tier);
        const item = contentRegistry.items.get(expectedId);
        expect(item, `Missing ${expectedId}`).toBeDefined();
        expect(item!.kind).toBe('consumable');
        expect(item!.consumableFamilyId).toBe(fam.id);
        expect(item!.consumableFamilyGroup).toBe(fam.group);
        expect(item!.consumableSkillCategory).toBe(fam.skillCategory);
        expect(item!.tierIndex).toBe(tier);

        const expectedRarity = CONSUMABLE_TIER_TO_RARITY[tier];
        expect(item!.fixedRarity).toBe(expectedRarity);
        expect(getTierRank(expectedRarity)).toBeLessThanOrEqual(
          getTierRank(TIER_MAX_RARITY[tier])
        );

        const key = `${fam.id}::${tier}`;
        expect(seenFamilyTier.has(key)).toBe(false);
        seenFamilyTier.add(key);

        // Zero orphaned consumables: every one of the 216 has a canonical recipe locked 100% to canonical rarity
        const expectedRecipeId = getCanonicalConsumableRecipeId(fam.id, tier);
        const rec = contentRegistry.recipes.get(expectedRecipeId);
        expect(rec, `Missing recipe ${expectedRecipeId}`).toBeDefined();
        expect(recipeByOutput.has(expectedId)).toBe(true);
        expect(rec!.tierRollWeights[expectedRarity]).toBe(100);
        for (const [rKey, weight] of Object.entries(rec!.tierRollWeights)) {
          if (rKey !== expectedRarity) {
            expect(weight).toBe(0);
          }
        }
      }
    }
    expect(seenFamilyTier.size).toBe(216);

    // Every valid (skillCategory, tier 1..12) has >= 1 consumable
    for (const cat of VALID_CONSUMABLE_SKILL_CATEGORIES) {
      for (let tier = 1; tier <= 12; tier++) {
        const matches = matrixConsumables.filter(
          (i) => i.consumableSkillCategory === cat && i.tierIndex === tier
        );
        expect(matches.length, `Empty (${cat}, T${tier})`).toBeGreaterThanOrEqual(1);
      }
    }

    // All retiredIds in id-manifest.lock.json strictly use deprecatedIn === 'v1.1.0' (no 1.0.4/1.0.5/1.0.6)
    const retiredEntries = Object.entries(
      (manifestLock as { retiredIds?: Record<string, { aliasTo: string; deprecatedIn: string }> })
        .retiredIds ?? {}
    );
    expect(retiredEntries.length).toBeGreaterThan(0);
    for (const [oldId, entry] of retiredEntries) {
      expect(entry.deprecatedIn, `${oldId} deprecatedIn`).toBe('v1.1.0');
      expect(entry.aliasTo, `${oldId} aliasTo`).toBeTruthy();
      expect(entry.deprecatedIn).not.toMatch(/1\.0\.[456]/);
    }
  });

  it('2. enforces WT gating on Utility/Scroll tiers (Dungeon Key Catalyst & XP/Mastery Scroll), exempts Salvage/Repair Kit & Combat/Lifeskill, persists across Rebirth, and never consumes inputs or downgrades on block', () => {
    const expectedWtByTier: Record<number, number> = {
      1: 1,
      2: 1,
      3: 1,
      4: 1,
      5: 5,
      6: 5,
      7: 7,
      8: 7,
      9: 9,
      10: 9,
      11: 10,
      12: 10,
    };

    // Exact WT threshold table across T1..T12
    for (let tier = 1; tier <= 12; tier++) {
      expect(getUtilityConsumableMinWorldTier(tier)).toBe(expectedWtByTier[tier]);

      const keyCat = contentRegistry.items.get(
        getCanonicalConsumableItemId('dungeon_key_catalyst', tier)
      )!;
      const xpScroll = contentRegistry.items.get(
        getCanonicalConsumableItemId('xp_mastery_scroll', tier)
      )!;
      const salvageKit = contentRegistry.items.get(
        getCanonicalConsumableItemId('salvage_repair_kit', tier)
      )!;
      const healPot = contentRegistry.items.get(
        getCanonicalConsumableItemId('healing_potion', tier)
      )!;
      const gatherTonic = contentRegistry.items.get(
        getCanonicalConsumableItemId('gathering_speed_tonic', tier)
      )!;

      expect(getConsumableMinWorldTier(keyCat)).toBe(expectedWtByTier[tier]);
      expect(getConsumableMinWorldTier(xpScroll)).toBe(expectedWtByTier[tier]);
      // Salvage/Repair Kit is explicitly exempt from WT gating
      expect(salvageKit.wtGateExempt).toBe(true);
      expect(getConsumableMinWorldTier(salvageKit)).toBe(1);
      // Combat & Lifeskill families are NOT WT-gated by tier
      expect(getConsumableMinWorldTier(healPot)).toBe(1);
      expect(getConsumableMinWorldTier(gatherTonic)).toBe(1);
    }

    // Create WT1 state with maxed skills/stations & abundant inputs for T9 Dungeon Key Catalyst & T12 Healing Potion & T12 Salvage Kit
    const state = createInitialSaveState({ seed: 31102, skipFirstRunModal: true });
    state.account.highestWorldTierUnlocked = 1;
    state.account.activeWorldTier = 1;
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.carriedGold = 9999999;
    state.account.currencies.resonance = 999999;
    state.account.currencies.relic_shards = 999999;
    for (const sk of Object.values(char.skills)) {
      sk.level = 500;
      sk.xp = 1e9;
    }
    for (const st of contentRegistry.stations.all()) {
      state.account.workshopStations[st.id] = Math.max(...st.tiers.map((t) => t.tier));
    }

    const t9KeyRecipe = contentRegistry.recipes.get(
      getCanonicalConsumableRecipeId('dungeon_key_catalyst', 9)
    )!;
    const t9KeyItem = contentRegistry.items.get(
      getCanonicalConsumableItemId('dungeon_key_catalyst', 9)
    )!;
    const t12SalvageRecipe = contentRegistry.recipes.get(
      getCanonicalConsumableRecipeId('salvage_repair_kit', 12)
    )!;
    const t12HealRecipe = contentRegistry.recipes.get(
      getCanonicalConsumableRecipeId('healing_potion', 12)
    )!;

    // Seed inputs for all 3 recipes
    for (const rec of [t9KeyRecipe, t12SalvageRecipe, t12HealRecipe]) {
      for (const inp of rec.inputs) {
        addItemToInventory(char.inventory, inp.itemId, inp.quantity * 10, contentRegistry);
      }
    }

    // 2a. CRAFT GATE: T9 Utility is blocked at WT1 with explicit "Requires WT 9", 0 inputs consumed, 0 output downgrade
    const inputsBefore = t9KeyRecipe.inputs.map((inp) =>
      char.inventory
        .filter((i) => i.itemId === inp.itemId)
        .reduce((s, i) => s + i.quantity, 0)
    );
    const blockingStatus = getRecipeBlockingStatus(
      t9KeyRecipe,
      char,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots
    );
    expect(blockingStatus.missingWorldTier).toBe(true);
    expect(blockingStatus.requiredWorldTier).toBe(9);
    expect(blockingStatus.wtLockBadge).toBe('Requires WT 9');

    const preview = computeTargetTierCraftPreview({
      recipe: t9KeyRecipe,
      character: char,
      account: state.account,
      targetTier: 'artifact',
      registry: contentRegistry,
    });
    expect(preview.eligible).toBe(false);
    expect(preview.canCraft).toBe(false);
    expect(preview.wtLockBadge).toBe('Requires WT 9');
    expect(preview.missingReason).toContain('WT 9');

    const blockedCraftRes = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: t9KeyRecipe.id },
      contentRegistry
    );
    expect(blockedCraftRes.state.characters[charId].activeTask.kind).toBe('idle');
    const inputsAfter = t9KeyRecipe.inputs.map((inp) =>
      blockedCraftRes.state.characters[charId].inventory
        .filter((i) => i.itemId === inp.itemId)
        .reduce((s, i) => s + i.quantity, 0)
    );
    expect(inputsAfter).toEqual(inputsBefore); // zero input/catalyst consumption!
    expect(
      blockedCraftRes.state.characters[charId].inventory.some((i) => i.itemId === t9KeyItem.id)
    ).toBe(false);

    // 2b. EXEMPT & NON-GATED CRAFT: T12 Salvage/Repair Kit AND T12 Healing Potion succeed at WT1!
    const salvageStatus = getRecipeBlockingStatus(
      t12SalvageRecipe,
      char,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots
    );
    expect(salvageStatus.missingWorldTier).toBe(false);
    const salvageStart = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: t12SalvageRecipe.id },
      contentRegistry
    );
    expect(salvageStart.state.characters[charId].activeTask.kind).toBe('craft');
    expect(salvageStart.state.characters[charId].activeTask.targetId).toBe(t12SalvageRecipe.id);

    const healStatus = getRecipeBlockingStatus(
      t12HealRecipe,
      char,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots
    );
    expect(healStatus.missingWorldTier).toBe(false);
    const healStart = dispatchIntent(
      state,
      { type: 'START_CRAFTING_RECIPE', recipeId: t12HealRecipe.id },
      contentRegistry
    );
    expect(healStart.state.characters[charId].activeTask.kind).toBe('craft');
    expect(healStart.state.characters[charId].activeTask.targetId).toBe(t12HealRecipe.id);

    // 2c. GAMBLE GATE: WT-gated Utility T9 blocked at WT1; Salvage/Repair Kit T12 & Combat T12 allowed at WT1
    const t12SalvageItem = contentRegistry.items.get(
      getCanonicalConsumableItemId('salvage_repair_kit', 12)
    )!;
    const t12HealItem = contentRegistry.items.get(
      getCanonicalConsumableItemId('healing_potion', 12)
    )!;
    const gambleBlocked = evaluateGambleRarityAttempt(state.account, 'artifact', 'consumable', t9KeyItem);
    expect(gambleBlocked.allowed).toBe(false);
    expect(gambleBlocked.requiredWT).toBe(9);
    expect(gambleBlocked.tooltipReason).toContain('WT 9');
    expect(
      evaluateGambleRarityAttempt(state.account, 'transcendent', 'consumable', t12SalvageItem).allowed
    ).toBe(true);
    expect(
      evaluateGambleRarityAttempt(state.account, 'transcendent', 'consumable', t12HealItem).allowed
    ).toBe(true);

    // 2d. SHOP GATE: Buying T9 Utility from a shop fails cleanly at WT1 (0 gold spent, 0 item granted), succeeds at WT9
    const shopDef = contentRegistry.shops.all()[0];
    const shopId = shopDef.id;
    const testShopState = structuredClone(state);
    const fakeEntry = {
      itemId: t9KeyItem.id,
      tier: 'artifact' as const,
      stock: 5,
      priceMult: 1,
    };
    const shopTestRegistry = createContentRegistry({
      ...SHIPPED_CONTENT_BUNDLE,
      shops: (SHIPPED_CONTENT_BUNDLE.shops ?? []).map((sh) =>
        sh.id === shopId ? { ...sh, baseStock: [...sh.baseStock, fakeEntry] } : sh
      ),
    });
    const goldBefore = testShopState.characters[charId].carriedGold;
    const buyBlocked = shopBuyOnDraft({
      state: testShopState,
      character: testShopState.characters[charId],
      shopId,
      itemId: t9KeyItem.id,
      tier: 'artifact',
      quantity: 1,
      registry: shopTestRegistry,
      events: [],
    });
    expect(buyBlocked).toBe(false);
    expect(testShopState.characters[charId].carriedGold).toBe(goldBefore);
    expect(
      testShopState.characters[charId].inventory.some((i) => i.itemId === t9KeyItem.id)
    ).toBe(false);

    // Unlock WT9 -> shop buy succeeds!
    testShopState.account.highestWorldTierUnlocked = 9;
    const buyAllowed = shopBuyOnDraft({
      state: testShopState,
      character: testShopState.characters[charId],
      shopId,
      itemId: t9KeyItem.id,
      tier: 'artifact',
      quantity: 1,
      registry: shopTestRegistry,
      events: [],
    });
    expect(buyAllowed).toBe(true);
    expect(
      testShopState.characters[charId].inventory.some((i) => i.itemId === t9KeyItem.id)
    ).toBe(true);

    // 2e. ENDGAME VENDOR GATE: WT-gated Utility T9 blocked at WT1 (even if offer.minWorldTier=1), succeeds at WT9
    const vendorState = structuredClone(state);
    const tempOffer = {
      id: 'test_offer_t9_key_part3',
      name: 'Test T9 Key Catalyst',
      description: 'Test WT-gated Utility offer',
      currencyId: 'resonance' as const,
      cost: 100,
      minWorldTier: 1,
      reward: {
        kind: 'item' as const,
        itemId: t9KeyItem.id,
        tier: 'artifact' as const,
        quantity: 1,
      },
    };
    const mutableVendorOffers = ENDGAME_VENDOR_OFFERS as EndgameVendorOfferDef[];
    mutableVendorOffers.push(tempOffer);
    try {
      const resBefore = vendorState.account.currencies.resonance;
      const vendorBlocked = buyEndgameVendorOfferOnDraft({
        state: vendorState,
        character: vendorState.characters[charId],
        offerId: tempOffer.id,
        registry: contentRegistry,
        events: [],
      });
      expect(vendorBlocked).toBe(false);
      expect(vendorState.account.currencies.resonance).toBe(resBefore);

      vendorState.account.highestWorldTierUnlocked = 9;
      const vendorAllowed = buyEndgameVendorOfferOnDraft({
        state: vendorState,
        character: vendorState.characters[charId],
        offerId: tempOffer.id,
        registry: contentRegistry,
        events: [],
      });
      expect(vendorAllowed).toBe(true);
      expect(vendorState.account.currencies.resonance).toBe(resBefore - 100);
    } finally {
      const idx = mutableVendorOffers.findIndex((o) => o.id === tempOffer.id);
      if (idx >= 0) mutableVendorOffers.splice(idx, 1);
    }

    // 2f. REBIRTH PERSISTENCE: highestWorldTierUnlocked persists across Rebirth so Utility WT gate stays unlocked
    const rebirthState = structuredClone(state);
    rebirthState.account.accountLevel = 250;
    rebirthState.account.highestWorldTierUnlocked = 9;
    rebirthState.account.activeWorldTier = 9;
    const rebirthChar = rebirthState.characters[charId];
    for (const sk of Object.values(rebirthChar.skills)) {
      sk.level = 150;
      sk.xp = 1e8;
    }
    rebirthChar.completedQuestIds = Array.from(
      new Set([...rebirthChar.completedQuestIds, 'quest_ashen_smeltery'])
    );
    const rebirthRes = performRebirthOnDraft({
      state: rebirthState,
      characterId: charId,
      tier: 1,
      registry: contentRegistry,
      events: [],
    });
    expect(rebirthRes.ok).toBe(true);
    expect(rebirthState.account.highestWorldTierUnlocked).toBe(9);
    expect(
      evaluateConsumableWtGate(rebirthState.account, t9KeyItem, 'craft').allowed
    ).toBe(true);
  });

  it('3. migrates retired legacy consumables across all containers with exact quantity preservation, canonical rarity, legacyClamped Shared Bank rule, and full manifest retiredIds coverage', () => {
    // All 586 retired legacy consumable items exist in id-manifest.lock.json retiredIds with aliasTo + deprecatedIn === 'v1.1.0'
    const retiredMap = (
      manifestLock as { retiredIds?: Record<string, { aliasTo: string; deprecatedIn: string }> }
    ).retiredIds ?? {};
    const retiredConsumableItemIds = Object.keys(V110_PART3_RETIRED_CONSUMABLE_ALIASES).filter(
      (id) => id.startsWith('item_')
    );
    expect(retiredConsumableItemIds.length).toBe(586); // 504 v1c + 60 t12 + 22 MegaBatch1/2
    for (const oldItemId of retiredConsumableItemIds) {
      const entry = retiredMap[oldItemId];
      expect(entry, `Missing retiredIds entry for ${oldItemId}`).toBeDefined();
      expect(entry!.deprecatedIn).toBe('v1.1.0');
      expect(contentRegistry.items.get(entry!.aliasTo)).toBeDefined();
    }

    // Build a v1.0.3 save with retired consumables across Inventory, Shared Bank, Overflow Stash, and Heirloom Vault
    const v103 = createInitialSaveState({ seed: 31103, skipFirstRunModal: true });
    v103.contentVersion = '1.0.3';
    v103.account.highestWorldTierUnlocked = 3; // WT3 -> T9 Utility is over-WT!
    v103.account.activeWorldTier = 3;
    const charId = v103.activeCharacterId;
    const char = v103.characters[charId];

    const mkInst = (
      instanceId: string,
      itemId: string,
      quantity: number,
      tier: ItemInstance['tier'] = 'poor'
    ): ItemInstance => ({
      instanceId,
      itemId,
      tier,
      quantity,
      affixes: [],
      upgradeLevel: 0,
      durability: 0,
      maxDurability: 0,
      locked: false,
    });

    // Inventory: direct-family T3 vitality potion, nearest-fallback T5 vampiric tonic, and over-WT T9 Utility catalyst
    char.inventory.push(
      mkInst('inv_direct', 'item_v1c_3_vitality_potion', 14, 'poor'),
      mkInst('inv_fallback', 'item_v1c_5_vampiric_tonic', 7, 'common'),
      mkInst('inv_over_wt', 'item_cons_t9_dungeon_key_catalyst', 3, 'artifact')
    );
    // Shared Bank: retired T12 cooking T5 + retired MegaBatch2 nearest-fallback philosopher draught + over-WT T7 XP scroll
    v103.sharedBank.items.push(
      mkInst('bank_t12', 'item_t12_cooking_t5', 11, 'common'),
      mkInst('bank_fallback', 'item_philosopher_draught', 5, 'common'),
      mkInst('bank_over_wt', 'item_cons_t7_xp_mastery_scroll', 4, 'epic')
    );
    // Overflow Stash: retired MegaBatch1 Hearth Loaf + unknown legacy potion fallback
    v103.overflowStash = [
      mkInst('ovf_loaf', 'item_hearth_loaf', 9, 'poor'),
      mkInst('ovf_unknown', 'item_legacy_mystery_tonic_t6', 6, 'common'),
    ];
    // Heirloom Vault: retired T2 Meadow Ale
    v103.account.heirloomVault = {
      maxSlots: 10,
      items: [mkInst('vault_ale', 'item_meadow_ale', 12, 'poor')],
    };

    const totalQtyBefore = 14 + 7 + 3 + 11 + 5 + 4 + 9 + 6 + 12;

    const migRes = migrateSaveState(structuredClone(v103), contentRegistry);
    expect(migRes.ok).toBe(true);
    const migrated = migRes.state!;
    expect(migrated.contentVersion).toBe('1.4.1');

    const mChar = migrated.characters[charId];
    const invDirect = mChar.inventory.find((i) => i.instanceId === 'inv_direct')!;
    const invFallback = mChar.inventory.find((i) => i.instanceId === 'inv_fallback')!;
    const invOverWt = mChar.inventory.find((i) => i.instanceId === 'inv_over_wt')!;

    // Direct family remap: canonical itemId, canonical rarity ('uncommon' for T3), exact qty, NOT legacyClamped
    expect(invDirect.itemId).toBe('item_cons_t3_healing_potion');
    expect(invDirect.tier).toBe('uncommon');
    expect(invDirect.quantity).toBe(14);
    expect(invDirect.legacyClamped).toBeUndefined();

    // Nearest-fallback remap: canonical itemId, canonical rarity ('rare' for T5), exact qty, legacyClamped: true
    expect(V110_PART3_NEAREST_FALLBACK_CONSUMABLE_IDS.has('item_v1c_5_vampiric_tonic')).toBe(true);
    expect(invFallback.itemId).toBe('item_cons_t5_attack_elixir');
    expect(invFallback.tier).toBe('rare');
    expect(invFallback.quantity).toBe(7);
    expect(invFallback.legacyClamped).toBe(true);

    // Over-WT Utility consumable at WT3 -> legacyClamped: true
    expect(
      isConsumableExceedingAccountWtGate(
        migrated.account,
        contentRegistry.items.get('item_cons_t9_dungeon_key_catalyst')!
      )
    ).toBe(true);
    expect(invOverWt.itemId).toBe('item_cons_t9_dungeon_key_catalyst');
    expect(invOverWt.tier).toBe('artifact');
    expect(invOverWt.quantity).toBe(3);
    expect(invOverWt.legacyClamped).toBe(true);

    // Shared Bank items
    const bankT12 = migrated.sharedBank.items.find((i) => i.instanceId === 'bank_t12')!;
    const bankFallback = migrated.sharedBank.items.find((i) => i.instanceId === 'bank_fallback')!;
    const bankOverWt = migrated.sharedBank.items.find((i) => i.instanceId === 'bank_over_wt')!;
    expect(bankT12.itemId).toBe('item_cons_t5_healing_potion');
    expect(bankT12.tier).toBe('rare');
    expect(bankT12.quantity).toBe(11);
    expect(bankT12.legacyClamped).toBeUndefined();
    expect(bankFallback.itemId).toBe('item_cons_t4_mana_potion');
    expect(bankFallback.tier).toBe('uncommon');
    expect(bankFallback.quantity).toBe(5);
    expect(bankFallback.legacyClamped).toBe(true);
    expect(bankOverWt.itemId).toBe('item_cons_t7_xp_mastery_scroll');
    expect(bankOverWt.tier).toBe('epic');
    expect(bankOverWt.quantity).toBe(4);
    expect(bankOverWt.legacyClamped).toBe(true);

    // Overflow & Heirloom Vault
    const ovfLoaf = migrated.overflowStash.find((i) => i.instanceId === 'ovf_loaf')!;
    const ovfUnknown = migrated.overflowStash.find((i) => i.instanceId === 'ovf_unknown')!;
    const vaultAle = migrated.account.heirloomVault!.items.find((i) => i.instanceId === 'vault_ale')!;
    expect(ovfLoaf.itemId).toBe('item_cons_t1_stamina_tonic');
    expect(ovfLoaf.tier).toBe('common');
    expect(ovfLoaf.quantity).toBe(9);
    expect(ovfUnknown.itemId).toBe('item_cons_t6_healing_potion');
    expect(ovfUnknown.tier).toBe('rare');
    expect(ovfUnknown.quantity).toBe(6);
    expect(ovfUnknown.legacyClamped).toBe(true);
    expect(vaultAle.itemId).toBe('item_cons_t1_defense_elixir');
    expect(vaultAle.tier).toBe('common');
    expect(vaultAle.quantity).toBe(12);

    // Total quantity across all containers preserved with 0 loss
    const totalQtyAfter =
      invDirect.quantity +
      invFallback.quantity +
      invOverWt.quantity +
      bankT12.quantity +
      bankFallback.quantity +
      bankOverWt.quantity +
      ovfLoaf.quantity +
      ovfUnknown.quantity +
      vaultAle.quantity;
    expect(totalQtyAfter).toBe(totalQtyBefore);

    // Part 2 Shared Bank rule: legacyClamped consumable BLOCKED on deposit, ALLOWED on withdrawal
    const depositBlocked = dispatchIntent(
      migrated,
      { type: 'DEPOSIT_TO_BANK', instanceId: invOverWt.instanceId, quantity: 1 },
      contentRegistry
    );
    expect(
      depositBlocked.state.characters[charId].inventory.find(
        (i) => i.instanceId === invOverWt.instanceId
      )?.quantity
    ).toBe(3);
    expect(
      depositBlocked.events.some(
        (e) =>
          e.type === 'BANK_DEPOSIT_BLOCKED' &&
          e.code === 'legacy_clamped' &&
          e.reason === LEGACY_CLAMPED_BANK_DEPOSIT_REASON
      )
    ).toBe(true);

    const withdrawAllowed = dispatchIntent(
      migrated,
      { type: 'WITHDRAW_FROM_BANK', instanceId: bankOverWt.instanceId, quantity: 2 },
      contentRegistry
    );
    expect(
      withdrawAllowed.state.sharedBank.items.find(
        (i) => i.instanceId === bankOverWt.instanceId
      )?.quantity
    ).toBe(2);

    // Stack compaction never merges legacyClamped and non-clamped stacks of the same itemId
    const stackTest: ItemInstance[] = [
      { ...mkInst('s1', 'item_cons_t5_attack_elixir', 4, 'rare'), legacyClamped: true },
      mkInst('s2', 'item_cons_t5_attack_elixir', 6, 'rare'),
    ];
    compactStacksInPlace(stackTest, contentRegistry);
    expect(stackTest.length).toBe(2);

    // Idempotency: running migration a second time yields identical state
    const migratedTwice = migrate_v1_0_3_to_v1_1_0(
      structuredClone(migrated) as unknown as Record<string, unknown>,
      contentRegistry
    );
    expect(migratedTwice).toEqual(migrated);
  });

  it('4. migrates crafting queue cleanly: finishes 1 funded active craft, holds failing queued crafts in place, emits EXACTLY ONE Activity Feed summary line, and holds WT-gated crafts in live queue', () => {
    expect(V110_PART3_MIGRATION_STEPS.length).toBe(2);

    const v103 = createInitialSaveState({ seed: 31104, skipFirstRunModal: true });
    v103.contentVersion = '1.0.3';
    v103.account.highestWorldTierUnlocked = 1;
    v103.account.activeWorldTier = 1;
    v103.account.unlockedAutomationIds = ['action_queue'];
    const charId = v103.activeCharacterId;
    const char = v103.characters[charId];

    // Give enough skill levels & build stations
    char.skills.baking.level = 50;
    char.skills.cooking.level = 50;
    char.skills.alchemy.level = 450;
    for (const st of contentRegistry.stations.all()) {
      v103.account.workshopStations[st.id] = Math.max(...st.tiers.map((t) => t.tier));
    }

    // Seed inputs ONLY for recipe_hearth_loaf -> recipe_cons_t1_stamina_tonic (item_t12_flour_t1 + item_sage_leaf)
    // Do NOT seed inputs for recipe_v1c_4_arcanum_potion (missing catalyst/inputs)
    addItemToInventory(char.inventory, 'item_t12_flour_t1', 10, contentRegistry);
    addItemToInventory(char.inventory, 'item_sage_leaf', 10, contentRegistry);

    // 1 already-funded active retired consumable craft (inputsConsumedForCycle: true)
    char.activeTask = {
      kind: 'craft',
      targetId: 'recipe_v1c_2_vitality_potion',
      progressTicks: 15,
      durationTicks: 30,
      cyclesCompleted: 0,
      inputsConsumedForCycle: true,
    };

    // 3 queued crafts:
    //  q1: WT-blocked Utility craft (Requires WT 9)
    //  q2: retired arcanum potion craft missing inputs (Missing Catalyst)
    //  q3: retired Hearth Loaf craft that satisfies all requirements (resumed)
    char.actionQueue = [
      {
        queueId: 'q_wt_blocked',
        kind: 'craft',
        targetId: 'recipe_cons_t9_dungeon_key_catalyst',
        stopCondition: { type: 'count', targetCount: 2 },
        completedCount: 0,
      },
      {
        queueId: 'q_missing_inputs',
        kind: 'craft',
        targetId: 'recipe_v1c_4_arcanum_potion',
        stopCondition: { type: 'count', targetCount: 3 },
        completedCount: 0,
      },
      {
        queueId: 'q_resumed',
        kind: 'craft',
        targetId: 'recipe_hearth_loaf',
        stopCondition: { type: 'count', targetCount: 4 },
        completedCount: 0,
      },
    ];

    const migRes4 = migrateSaveState(structuredClone(v103), contentRegistry);
    expect(migRes4.ok).toBe(true);
    const migrated = migRes4.state!;
    const mChar = migrated.characters[charId];

    // Active funded batch finished and granted aliased new consumable (item_cons_t2_healing_potion)
    const grantedHeal = mChar.inventory
      .filter((i) => i.itemId === 'item_cons_t2_healing_potion')
      .reduce((s, i) => s + i.quantity, 0);
    expect(grantedHeal).toBeGreaterThanOrEqual(1);
    expect(mChar.activeTask.kind).toBe('idle');

    // All 3 queued entries preserved in place (ZERO deleted!) and remapped to canonical IDs
    expect(mChar.actionQueue.length).toBe(3);
    const q1 = mChar.actionQueue.find((q) => q.queueId === 'q_wt_blocked')!;
    const q2 = mChar.actionQueue.find((q) => q.queueId === 'q_missing_inputs')!;
    const q3 = mChar.actionQueue.find((q) => q.queueId === 'q_resumed')!;

    expect(q1.targetId).toBe('recipe_cons_t9_dungeon_key_catalyst');
    expect(q1.held).toBe(true);
    expect(q1.heldReason).toBe('Requires WT 9');

    expect(q2.targetId).toBe('recipe_cons_t4_mana_potion');
    expect(q2.held).toBe(true);
    expect(q2.heldReason).toBe('Missing Catalyst');

    expect(q3.targetId).toBe('recipe_cons_t1_stamina_tonic');
    expect(q3.held).toBeUndefined();
    expect(q3.heldReason).toBeUndefined();

    // EXACTLY ONE Activity Feed summary line emitted with exact format
    const expectedLine =
      'Consumable migration: finished 1 active craft, re-checked 3 queued crafts (2 held, 1 resumed)';
    expect(migrated.account.pendingActivityFeedEntries).toEqual([expectedLine]);
    expect(migrated.account.consumableMigrationSummary).toBe(expectedLine);
    expect(migrated.account.consumableMigrationApplied).toBe(true);

    // Running migration twice is strictly idempotent: STILL exactly 1 summary line and no double-grant
    const migratedTwice = migrate_v1_0_3_to_v1_1_0(
      structuredClone(migrated) as unknown as Record<string, unknown>,
      contentRegistry
    );
    expect(migratedTwice).toEqual(migrated);
    expect(migratedTwice.account.pendingActivityFeedEntries).toEqual([expectedLine]);
    expect(
      migratedTwice.characters[charId].inventory
        .filter((i) => i.itemId === 'item_cons_t2_healing_potion')
        .reduce((s, i) => s + i.quantity, 0)
    ).toBe(grantedHeal);

    // Live simulation queue hold: enqueueing a WT-gated Utility craft on an idle character holds it in place (does not delete!)
    const liveQueueState = createInitialSaveState({ seed: 31105, skipFirstRunModal: true });
    liveQueueState.account.highestWorldTierUnlocked = 1;
    liveQueueState.account.unlockedAutomationIds = ['action_queue'];
    const liveChar = liveQueueState.characters[liveQueueState.activeCharacterId];
    liveChar.skills.alchemy.level = 450;
    const enqueued = dispatchIntent(
      liveQueueState,
      {
        type: 'ENQUEUE_ACTION',
        kind: 'craft',
        targetId: 'recipe_cons_t9_dungeon_key_catalyst',
        stopCondition: { type: 'count', targetCount: 1 },
      },
      contentRegistry
    );
    const stepped = advanceState(enqueued.state, 10, contentRegistry);
    const steppedChar = stepped.state.characters[liveQueueState.activeCharacterId];
    expect(steppedChar.actionQueue.length).toBe(1);
    expect(steppedChar.actionQueue[0].held).toBe(true);
    expect(steppedChar.actionQueue[0].heldReason).toBe('Requires WT 9');
  });

  it('5. CI linter passes shipped bundle (0 issues, 0 DAG cycles) and FAILS on empty (family, tier), empty (skillCategory, tier), duplicate rarity variant, unauthorized exemptFromTierMatrix, unexempt out-of-matrix item, and broken retiredIds', () => {
    // Positive check: shipped bundle passes with 0 issues & 0 DAG cycles
    const positive = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(positive.ok).toBe(true);
    expect(positive.issues).toEqual([]);

    // Negative 1: empty (family, tier) slot -> FAILS
    const missingOneBundle = {
      ...SHIPPED_CONTENT_BUNDLE,
      items: SHIPPED_CONTENT_BUNDLE.items.filter(
        (i) => i.id !== 'item_cons_t7_mining_flux'
      ),
    };
    const neg1 = lintContentBundle(missingOneBundle);
    expect(neg1.ok).toBe(false);
    expect(
      neg1.issues.some((iss) => iss.field === 'consumableMatrix.family.mining_flux.T7')
    ).toBe(true);

    // Negative 2: empty (skillCategory, tier) slot (remove/reassign all 'rogue' T5 consumables) -> FAILS
    const emptySkillCatBundle = {
      ...SHIPPED_CONTENT_BUNDLE,
      items: SHIPPED_CONTENT_BUNDLE.items.map((i) =>
        i.kind === 'consumable' && i.consumableSkillCategory === 'rogue' && i.tierIndex === 5
          ? { ...i, consumableSkillCategory: 'social' as const }
          : i
      ),
    };
    const neg2 = lintContentBundle(emptySkillCatBundle);
    expect(neg2.ok).toBe(false);
    expect(
      neg2.issues.some((iss) => iss.field === 'consumableMatrix.skillCategory.rogue.T5')
    ).toBe(true);

    // Negative 3: unauthorized item setting exemptFromTierMatrix: true -> FAILS
    const rogueExemptItem: ItemDef = {
      id: 'item_rogue_exempt_test',
      nameKey: 'item.item_birch_tonic.name',
      descriptionKey: 'item.item_birch_tonic.desc',
      imageKey: 'item_birch_tonic',
      kind: 'consumable',
      exemptFromTierMatrix: true,
      baseStats: {},
      baseDurability: 0,
      baseValue: 10,
      stackable: true,
      tags: ['consumable'],
    };
    const neg3 = lintContentBundle({
      ...SHIPPED_CONTENT_BUNDLE,
      items: [...SHIPPED_CONTENT_BUNDLE.items, rogueExemptItem],
    });
    expect(neg3.ok).toBe(false);
    expect(
      neg3.issues.some(
        (iss) =>
          iss.field === 'items.item_rogue_exempt_test.exemptFromTierMatrix' &&
          iss.reason.includes('frozen allowlist')
      )
    ).toBe(true);

    // Negative 4: out-of-matrix consumable omitting exemptFromTierMatrix -> FAILS
    const unexemptOutOfMatrix: ItemDef = {
      ...rogueExemptItem,
      id: 'item_out_of_matrix_no_flag',
      exemptFromTierMatrix: undefined,
    };
    const neg4 = lintContentBundle({
      ...SHIPPED_CONTENT_BUNDLE,
      items: [...SHIPPED_CONTENT_BUNDLE.items, unexemptOutOfMatrix],
    });
    expect(neg4.ok).toBe(false);
    expect(
      neg4.issues.some(
        (iss) => iss.field === 'items.item_out_of_matrix_no_flag.consumableFamilyId'
      )
    ).toBe(true);

    // Negative 5: duplicate rarity variant for same (family, tier) -> FAILS
    const dupVariant: ItemDef = {
      ...SHIPPED_CONTENT_BUNDLE.items.find((i) => i.id === 'item_cons_t3_healing_potion')!,
      id: 'item_cons_t3_healing_potion_rare_dup',
      fixedRarity: 'rare',
    };
    const neg5 = lintContentBundle({
      ...SHIPPED_CONTENT_BUNDLE,
      items: [...SHIPPED_CONTENT_BUNDLE.items, dupVariant],
    });
    expect(neg5.ok).toBe(false);
    expect(
      neg5.issues.some(
        (iss) =>
          iss.field === 'consumableMatrix.family.healing_potion.T3' &&
          iss.reason.includes('Duplicate')
      )
    ).toBe(true);

    // Negative 6: retired consumable missing aliasTo, missing deprecatedIn, or broken aliasTo -> FAILS
    const badManifestBundle = {
      ...SHIPPED_CONTENT_BUNDLE,
      idManifestLock: {
        ...SHIPPED_CONTENT_BUNDLE.idManifestLock,
        retiredIds: {
          ...(SHIPPED_CONTENT_BUNDLE.idManifestLock.retiredIds ?? {}),
          item_v1c_1_vitality_potion: { aliasTo: '', deprecatedIn: 'v1.1.0' },
          item_v1c_2_vitality_potion: {
            aliasTo: 'item_cons_t2_healing_potion',
            deprecatedIn: '',
          },
          item_v1c_3_vitality_potion: {
            aliasTo: 'item_nonexistent_target_xyz',
            deprecatedIn: 'v1.1.0',
          },
        },
      },
    };
    const neg6 = lintContentBundle(badManifestBundle);
    expect(neg6.ok).toBe(false);
    expect(
      neg6.issues.some((iss) => iss.field === 'retiredIds.item_v1c_1_vitality_potion.aliasTo')
    ).toBe(true);
    expect(
      neg6.issues.some((iss) => iss.field === 'retiredIds.item_v1c_2_vitality_potion.deprecatedIn')
    ).toBe(true);
    expect(
      neg6.issues.some((iss) => iss.field === 'retiredIds.item_v1c_3_vitality_potion.aliasTo')
    ).toBe(true);
  });

  it('6. frozen fixture chain (0.9.2 -> 1.0.0 -> 1.0.1 -> 1.0.2 -> 1.0.3 -> 1.1.0) preserves zero item loss, zero NaN/negative values, and strict idempotency across Parts 1-3', () => {
    const base = createInitialSaveState({ seed: 31106, skipFirstRunModal: true });
    const legacy092: SaveState = structuredClone(base);
    legacy092.contentVersion = '0.9.2';
    legacy092.account.activeWorldTier = 2;
    legacy092.account.highestWorldTierUnlocked = 2;
    legacy092.account.unlockedAutomationIds = ['action_queue'];
    const charId = legacy092.activeCharacterId;
    const ch = legacy092.characters[charId];
    ch.inventory.push(
      {
        instanceId: 'chain_sub_gear',
        itemId: 'item_subv1_berserker_1_t3_chest',
        tier: 'uncommon',
        quantity: 1,
        affixes: [{ id: 'aff_str', stat: 'strength', value: 12 }],
        upgradeLevel: 2,
        durability: 75,
        maxDurability: 100,
        locked: true,
      },
      {
        instanceId: 'chain_cons_old',
        itemId: 'item_v1c_4_haste_tonic',
        tier: 'common',
        quantity: 8,
        affixes: [],
        upgradeLevel: 0,
        durability: 0,
        maxDurability: 0,
        locked: false,
      }
    );
    ch.activeTask = {
      kind: 'craft',
      targetId: 'recipe_v1c_1_vitality_potion',
      progressTicks: 10,
      durationTicks: 30,
      cyclesCompleted: 0,
      inputsConsumedForCycle: true,
    };
    ch.actionQueue = [
      {
        queueId: 'chain_q1',
        kind: 'craft',
        targetId: 'recipe_cons_t10_xp_mastery_scroll',
        stopCondition: { type: 'count', targetCount: 1 },
        completedCount: 0,
      },
    ];

    const migChain1 = migrateSaveState(structuredClone(legacy092), contentRegistry);
    expect(migChain1.ok).toBe(true);
    const step1 = migChain1.state!;
    expect(step1.contentVersion).toBe('1.4.1');

    const mCh = step1.characters[charId];
    const remappedGear = mCh.inventory.find((i) => i.instanceId === 'chain_sub_gear')!;
    const remappedCons = mCh.inventory.find((i) => i.instanceId === 'chain_cons_old')!;
    expect(contentRegistry.items.get(remappedGear.itemId)).toBeDefined();
    expect(remappedGear.upgradeLevel).toBe(2);
    expect(remappedGear.locked).toBe(true);
    expect(remappedCons.itemId).toBe('item_cons_t4_stamina_tonic');
    expect(remappedCons.tier).toBe('uncommon');
    expect(remappedCons.quantity).toBe(8);
    expect(mCh.actionQueue[0].held).toBe(true);
    expect(mCh.actionQueue[0].heldReason).toBe('Requires WT 9');

    // No NaN, undefined numeric fields, or negative quantities anywhere
    const serialized = JSON.stringify(step1);
    expect(serialized).not.toContain('NaN');
    for (const item of [...mCh.inventory, ...step1.sharedBank.items]) {
      expect(Number.isFinite(item.quantity)).toBe(true);
      expect(item.quantity).toBeGreaterThan(0);
    }

    // Strict idempotency
    const migChain2 = migrateSaveState(structuredClone(step1), contentRegistry);
    expect(migChain2.ok).toBe(true);
    expect(migChain2.state!).toEqual(step1);
  });

  it('7. renders WorkshopView WT lock badge ("Requires WT 9") and ActionQueueDrawer held badge with 0 console errors/warnings', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 31107, skipFirstRunModal: true });
      state.account.highestWorldTierUnlocked = 1;
      state.account.unlockedAutomationIds = ['action_queue'];
      const char = state.characters[state.activeCharacterId];
      char.skills.alchemy.level = 500;
      char.actionQueue = [
        {
          queueId: 'ui_held_q1',
          kind: 'craft',
          targetId: 'recipe_cons_t9_dungeon_key_catalyst',
          stopCondition: { type: 'count', targetCount: 2 },
          completedCount: 0,
          held: true,
          heldReason: 'Requires WT 9',
        },
      ];

      const workshopHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar: char,
          sendIntent: () => {},
          initialSkillId: 'alchemy',
          initialSubTab: 'craft',
        })
      );
      expect(workshopHtml).toContain('workshop-wt-lock-recipe_cons_t9_dungeon_key_catalyst');
      expect(workshopHtml).toContain('Requires WT 9');

      const queueHtml = renderToStaticMarkup(
        createElement(ActionQueueDrawer, {
          saveState: state,
          activeChar: char,
          sendIntent: () => {},
          defaultExpanded: true,
        })
      );
      expect(queueHtml).toContain('queue-held-ui_held_q1');
      expect(queueHtml).toContain('Held: Requires WT 9');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
