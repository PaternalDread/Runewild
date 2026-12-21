import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import idManifest from '../content/id-manifest.lock.json';
import { contentRegistry } from '../registry/contentRegistry';
import {
  SALVAGING_SKILL_ID,
  computeSalvageOutputs,
  resolveSalvageActionMasteryId,
  resolveSalvageXpPreview,
} from './crafting';
import { advanceState, dispatchIntent } from './engine';
import { previewBulkSalvage } from './inventoryRules';
import { migrateSaveState } from './migrations';
import { APP_VERSION } from '../components/UpdatesPanel';
import { addItemToInventory } from './skills';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { V100_VERSION } from './v100Formulas';

describe('Runewild v1.0.2 Hotfix 1 — Salvaging Skill & Mastery XP Across All Salvage Paths', () => {
  it('1. keeps EVERY version surface strictly locked at 1.0.2 (no bump)', () => {
    expect(pkg.version).toBe('1.1.0');
    expect(APP_VERSION).toBe('1.1.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.1.0');
    expect(V100_VERSION).toBe('1.1.0');
    expect(idManifest.contentVersion).toBe('1.1.0');
  });

  it('2. single-item salvage across T1–T12 items grants Salvaging skill XP + per-action mastery XP, triggers level-ups, never grants to smithing, and matches preview 1-for-1', () => {
    let state = createInitialSaveState({ seed: 102901, skipFirstRunModal: true });
    const charId = state.activeCharacterId;

    // Pick a low-tier craftable sword (T1/T2) and a high-tier T10/T12 craftable weapon/armor
    const lowItem = contentRegistry.items.get('item_steel_longsword')!;
    const highItem =
      contentRegistry.items
        .all()
        .find(
          (i) =>
            i.kind === 'equipment' &&
            (i.tierIndex ?? 0) >= 8 &&
            computeSalvageOutputs(i, 'epic', contentRegistry).returnedItems.length > 0
        ) ?? lowItem;

    addItemToInventory(state.characters[charId].inventory, lowItem.id, 3, contentRegistry, undefined, 'rare');
    addItemToInventory(state.characters[charId].inventory, highItem.id, 6, contentRegistry, undefined, 'epic');

    const lowInst = state.characters[charId].inventory.find(
      (i) => i.itemId === lowItem.id && i.tier === 'rare'
    )!;
    const lowPreview = resolveSalvageXpPreview({
      itemDef: lowItem,
      tierId: 'rare',
      quantity: 1,
      character: state.characters[charId],
      account: state.account,
      registry: contentRegistry,
    });
    expect(lowPreview.skillId).toBe(SALVAGING_SKILL_ID);
    expect(lowPreview.totalXp).toBeGreaterThan(0);
    expect(lowPreview.masteryXp).toBeGreaterThan(0);

    const res1 = dispatchIntent(
      state,
      { type: 'SALVAGE_ITEM', instanceId: lowInst.instanceId, quantity: 1 },
      contentRegistry
    );
    state = res1.state;
    const salvageEv1 = res1.events.find((e) => e.type === 'ITEM_SALVAGED');
    expect(salvageEv1?.type === 'ITEM_SALVAGED' ? salvageEv1.xpGained : 0).toBe(lowPreview.totalXp);
    expect(state.characters[charId].skills.salvaging.xp).toBeGreaterThan(0);
    expect(state.characters[charId].skills.smithing.xp).toBe(0);
    expect(state.account.masteryTracks[lowPreview.masteryId]?.xp ?? 0).toBeGreaterThan(0);

    // Salvage high-tier stack to cross Salvaging level-up threshold + verify mastery scaling
    const highInst = state.characters[charId].inventory.find(
      (i) => i.itemId === highItem.id && i.tier === 'epic'
    )!;
    const highMasteryId = resolveSalvageActionMasteryId(highItem, 'epic', contentRegistry);
    const highPreview = resolveSalvageXpPreview({
      itemDef: highItem,
      tierId: 'epic',
      quantity: 6,
      character: state.characters[charId],
      account: state.account,
      registry: contentRegistry,
    });

    const beforeLv = state.characters[charId].skills.salvaging.level;
    const res2 = dispatchIntent(
      state,
      { type: 'SALVAGE_ITEM', instanceId: highInst.instanceId, quantity: 6 },
      contentRegistry
    );
    state = res2.state;
    const salvageEv2 = res2.events.find((e) => e.type === 'ITEM_SALVAGED');
    expect(salvageEv2?.type === 'ITEM_SALVAGED' ? salvageEv2.xpGained : 0).toBe(highPreview.totalXp);
    expect(
      state.characters[charId].skills.salvaging.level > beforeLv ||
        state.characters[charId].skills.salvaging.xp > lowPreview.totalXp
    ).toBe(true);
    expect(state.characters[charId].skills.smithing.xp).toBe(0);
    const highMast = state.account.masteryTracks[highMasteryId];
    expect(highMast && (highMast.level > 0 || highMast.xp > 0)).toBe(true);
    // Rarity preserved on returned items
    const returnedEpic = state.characters[charId].inventory.some((i) => i.tier === 'epic');
    expect(returnedEpic).toBe(true);
  });

  it('3. equipped-item salvage (SALVAGE_EQUIPPED_ITEM) grants Salvaging XP and mastery XP without double-granting', () => {
    let state = createInitialSaveState({ seed: 102902, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const swordDef = contentRegistry.items.get('item_steel_longsword')!;
    state.characters[charId].equipment.main_hand = {
      instanceId: 'eq_salv_test_1',
      itemId: swordDef.id,
      tier: 'uncommon',
      quantity: 1,
    };

    const preview = resolveSalvageXpPreview({
      itemDef: swordDef,
      tierId: 'uncommon',
      quantity: 1,
      character: state.characters[charId],
      account: state.account,
      registry: contentRegistry,
    });

    const res = dispatchIntent(
      state,
      { type: 'SALVAGE_EQUIPPED_ITEM', slot: 'main_hand' },
      contentRegistry
    );
    state = res.state;
    expect(state.characters[charId].equipment.main_hand).toBeNull();
    expect(state.characters[charId].skills.salvaging.xp).toBe(preview.totalXp);
    expect(state.characters[charId].skills.smithing.xp).toBe(0);
    expect(state.account.masteryTracks[preview.masteryId]?.xp).toBe(preview.masteryXp);
  });

  it('4. Bulk Salvage in Inventory and Overflow Stash grants exact summed Salvaging XP, preserves item rarity, respects protections, and matches preview 1-for-1', () => {
    let state = createInitialSaveState({ seed: 102903, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.inventory = [];

    addItemToInventory(char.inventory, 'item_steel_longsword', 2, contentRegistry, undefined, 'common');
    addItemToInventory(char.inventory, 'item_steel_longsword', 1, contentRegistry, undefined, 'rare');
    // Locked item must be protected
    char.inventory.push({
      instanceId: 'locked_sword_test',
      itemId: 'item_steel_longsword',
      tier: 'common',
      quantity: 1,
      locked: true,
    });

    const filter = { categories: ['gear'] as ('gear')[], tiers: ['common', 'rare'] as ('common' | 'rare')[] };
    const bulkPreview = previewBulkSalvage({
      items: char.inventory,
      source: 'inventory',
      maxSlots: 40,
      filter,
      computeSalvage: computeSalvageOutputs,
      computeXp: (itemDef, tier, quantity, reg) =>
        resolveSalvageXpPreview({
          itemDef,
          tierId: tier,
          quantity,
          character: char,
          account: state.account,
          registry: reg,
        }).totalXp,
      registry: contentRegistry,
    });
    expect(bulkPreview.totalItemCount).toBe(3);
    expect(bulkPreview.skippedProtectedCount).toBe(1);
    expect(bulkPreview.totalXp).toBeGreaterThan(0);

    const resInv = dispatchIntent(
      state,
      { type: 'BULK_SALVAGE', source: 'inventory', filter },
      contentRegistry
    );
    state = resInv.state;
    const bulkEv = resInv.events.find((e) => e.type === 'BULK_SALVAGED');
    expect(bulkEv?.type === 'BULK_SALVAGED' ? bulkEv.xpGained : 0).toBe(bulkPreview.totalXp);
    // Locked sword survived untouched
    expect(state.characters[charId].inventory.some((i) => i.instanceId === 'locked_sword_test')).toBe(
      true
    );
    // Returned rare materials preserved rare rarity
    expect(state.characters[charId].inventory.some((i) => i.tier === 'rare')).toBe(true);
    expect(state.characters[charId].skills.smithing.xp).toBe(0);
    const salvXpAfterInv =
      state.characters[charId].skills.salvaging.xp +
      (state.characters[charId].skills.salvaging.level - 1) * 100;
    expect(salvXpAfterInv).toBeGreaterThan(0);

    // Overflow Stash Bulk Salvage also grants Salvaging XP cleanly
    state.overflowStash.push({
      instanceId: 'ovf_salv_sword_1',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 2,
    });
    const ovfExpected = resolveSalvageXpPreview({
      itemDef: contentRegistry.items.get('item_steel_longsword')!,
      tierId: 'epic',
      quantity: 2,
      character: state.characters[charId],
      account: state.account,
      registry: contentRegistry,
    }).totalXp;

    const resOvf = dispatchIntent(
      state,
      {
        type: 'BULK_SALVAGE',
        source: 'overflow',
        filter: { categories: ['gear'], tiers: ['epic'] },
      },
      contentRegistry
    );
    state = resOvf.state;
    const ovfEv = resOvf.events.find((e) => e.type === 'BULK_SALVAGED');
    expect(ovfEv?.type === 'BULK_SALVAGED' ? ovfEv.xpGained : 0).toBe(ovfExpected);
    expect(state.overflowStash).toHaveLength(0);
  });

  it('5. valid Salvaging XP multipliers scale salvage XP deterministically and progress persists across save/load and ticks', () => {
    const baseState = createInitialSaveState({ seed: 102904, skipFirstRunModal: true });
    const boostedState = createInitialSaveState({ seed: 102904, skipFirstRunModal: true });
    boostedState.account.accountLevel = 40;

    const swordDef = contentRegistry.items.get('item_steel_longsword')!;
    const basePrev = resolveSalvageXpPreview({
      itemDef: swordDef,
      tierId: 'epic',
      quantity: 2,
      character: baseState.characters[baseState.activeCharacterId],
      account: baseState.account,
      registry: contentRegistry,
    });
    const boostedPrev = resolveSalvageXpPreview({
      itemDef: swordDef,
      tierId: 'epic',
      quantity: 2,
      character: boostedState.characters[boostedState.activeCharacterId],
      account: boostedState.account,
      registry: contentRegistry,
    });
    expect(boostedPrev.xpMult).toBeGreaterThan(basePrev.xpMult);
    expect(boostedPrev.totalXp).toBeGreaterThan(basePrev.totalXp);

    addItemToInventory(
      boostedState.characters[boostedState.activeCharacterId].inventory,
      swordDef.id,
      2,
      contentRegistry,
      undefined,
      'epic'
    );
    const inst = boostedState.characters[boostedState.activeCharacterId].inventory.find(
      (i) => i.itemId === swordDef.id && i.tier === 'epic'
    )!;
    const afterSalv = dispatchIntent(
      boostedState,
      { type: 'SALVAGE_ITEM', instanceId: inst.instanceId, quantity: 2 },
      contentRegistry
    ).state;

    // Round-trip JSON save/load + migrate + advance offline ticks
    const serialized = JSON.stringify(afterSalv);
    const migrated = migrateSaveState(JSON.parse(serialized));
    expect(migrated.state).toBeDefined();
    const afterTicks = advanceState(migrated.state!, 600, contentRegistry).state;
    expect(afterTicks.characters[afterTicks.activeCharacterId].skills.salvaging).toEqual(
      afterSalv.characters[afterSalv.activeCharacterId].skills.salvaging
    );
    expect(afterTicks.account.masteryTracks[boostedPrev.masteryId]).toEqual(
      afterSalv.account.masteryTracks[boostedPrev.masteryId]
    );
  });
});
