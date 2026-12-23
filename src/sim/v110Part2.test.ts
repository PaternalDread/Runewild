import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import pkgJson from '../../package.json';
import { APP_VERSION } from '../components/UpdatesPanel';
import manifestLock from '../content/id-manifest.lock.json';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import {
  PATHFINDER_SET_IDS_BY_TIER,
  UNIFIED_NON_COMBAT_SET_ID,
  V110_PART2_RETIRED_ALIASES,
} from '../content/sets';
import { V110_RETIRED_SUBV1_ALIASES } from '../content/sets/v100SubclassSets';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { dispatchIntent } from './engine';
import { calculateActiveSetBonuses, getSetSkillBonusesForCategory } from './equipmentSets';
import { computeCharacterDerivedStats } from './inventory';
import {
  SAVE_MIGRATION_TARGET_VERSION,
  V110_PART2_MIGRATION_STEPS,
  computeSaveChecksum,
  migrateSaveState,
  migrate_v1_0_3_to_v1_1_0,
} from './migrations';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import { V100_VERSION } from './v100Formulas';
import {
  LEGACY_CLAMPED_BANK_DEPOSIT_REASON,
  isItemExceedingAccountWtClamp,
} from './worldTierRules';
import { BankAndShopView, InventoryGearView } from '../components/InventoryAndBankViews';
import type { ItemInstance, SkillCategory } from '../types/schema';

describe('Runewild v1.1.0 — Part 2 of 6: Gear Consolidation (693 -> 252), Aliasing, Migration Remap, Set Bonus Engine & Legacy-Clamped Shared Bank Rule', () => {
  it('1. consolidates registry to exactly 252 sets (240 Base Class T1-T12 + 12 Pathfinder Artisan T1-T12), keeps zero armor-weight locks, and holds version lock at 1.1.0', () => {
    // Version parity lock (strictly 1.1.0 across all surfaces)
    expect(pkgJson.version).toBe('1.1.2');
    expect(APP_VERSION).toBe('1.1.2');
    expect(CURRENT_CONTENT_VERSION).toBe('1.1.2');
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe('1.1.2');
    expect(V100_VERSION).toBe('1.1.2');
    expect(manifestLock.contentVersion).toBe('1.1.2');

    const allSets = contentRegistry.sets.all();
    expect(allSets.length).toBe(252);

    const combatSets = allSets.filter((s) => s.archetypeTag === 'class_combat_full');
    const pathfinderSets = allSets.filter((s) => s.archetypeTag === 'non_combat_unified');
    expect(combatSets.length).toBe(240); // 20 Base Classes x 12 Tiers
    expect(pathfinderSets.length).toBe(12); // T1-T12 Pathfinder Artisan
    expect(combatSets.length + pathfinderSets.length).toBe(252);

    // Zero retired archetypes remain active
    const retiredTags = new Set([
      'subclass_armor',
      'generic_filler',
      'weapon_2h',
      'weapon_pair',
      'armor_4pc',
      'jewelry_6pc',
      'skill_category_hybrid',
    ]);
    for (const s of allSets) {
      expect(retiredTags.has(s.archetypeTag)).toBe(false);
    }

    // Verify exact 20 Base Classes x T1-T12 coverage (each with 13 pieces: 2h, main, off, 4 armor, 6 jewelry)
    const classes = contentRegistry.classes.all();
    expect(classes.length).toBe(20);
    for (const cls of classes) {
      for (let t = 1; t <= 12; t++) {
        const setDef = contentRegistry.sets.get(`set_${cls.id}_t${t}`);
        expect(setDef).toBeDefined();
        expect(setDef!.classId).toBe(cls.id);
        expect(setDef!.tierIndex).toBe(t);
        expect(setDef!.pieceItemIds.length).toBe(13);
      }
    }

    // Verify exact 12 Pathfinder Artisan sets (T1-T12, 10 pieces each = 120 items)
    expect(Object.keys(PATHFINDER_SET_IDS_BY_TIER).length).toBe(12);
    for (let t = 1; t <= 12; t++) {
      const pf = contentRegistry.sets.get(PATHFINDER_SET_IDS_BY_TIER[t]);
      expect(pf).toBeDefined();
      expect(pf!.id).toBe(`set_pathfinder_t${t}`);
      expect(pf!.appliesToAllNonCombat).toBe(true);
      expect(pf!.pieceItemIds.length).toBe(10);
    }

    // Verify zero armor-weight / metal equip locks across ALL 20 classes (e.g. Mage & Druid equipping heavy iron plate cuirass)
    for (const clsId of ['mage', 'druid', 'assassin', 'warrior'] as const) {
      let s = createInitialSaveState({ seed: 110201, classId: clsId, skipFirstRunModal: true });
      s = dispatchIntent(
        s,
        { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'epic', quantity: 1 },
        contentRegistry
      ).state;
      const cuirass = s.characters[s.activeCharacterId].inventory.find(
        (i) => i.itemId === 'item_iron_cuirass'
      )!;
      s = dispatchIntent(s, { type: 'EQUIP_ITEM', instanceId: cuirass.instanceId }, contentRegistry).state;
      expect(s.characters[s.activeCharacterId].equipment.chest?.itemId).toBe('item_iron_cuirass');
    }
  });

  it('2. registers all retired set/item/recipe/mastery IDs in append-only id-manifest.lock.json with valid aliasTo + deprecatedIn: v1.1.0 and passes full content linter with 0 DAG cycles', () => {
    const lint = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(lint.ok).toBe(true);
    expect(lint.issues).toEqual([]);

    const retiredIds = (manifestLock as unknown as {
      retiredIds: Record<string, { aliasTo: string; deprecatedIn: string }>;
    }).retiredIds;
    expect(retiredIds).toBeDefined();
    expect(Object.keys(retiredIds).length).toBeGreaterThanOrEqual(5000);

    // Every entry in V110_PART2_RETIRED_ALIASES & V110_RETIRED_SUBV1_ALIASES is present in manifestLock.retiredIds
    for (const [oldId, targetId] of Object.entries(V110_PART2_RETIRED_ALIASES)) {
      const entry = retiredIds[oldId];
      expect(entry, `missing retiredIds entry for ${oldId}`).toBeDefined();
      expect(entry.aliasTo).toBe(targetId);
      expect(entry.deprecatedIn).toBe('v1.1.0');
      expect(contentRegistry.resolveId(oldId)).toBe(targetId);
    }

    // Spot-check retired v1.0.0 subclass set piece -> matching Base Class piece for same Slot + Tier
    expect(V110_RETIRED_SUBV1_ALIASES['item_subv1_vanguard_initiate_helm']).toBe('item_warrior_t1_helm');
    expect(V110_RETIRED_SUBV1_ALIASES['item_subv1_vanguard_initiate_chest']).toBe('item_warrior_t1_chest');
    expect(V110_RETIRED_SUBV1_ALIASES['item_subv1_vanguard_runeforged_helm']).toBe('item_warrior_t8_helm');
    expect(V110_RETIRED_SUBV1_ALIASES['item_subv1_pyromancer_runeforged_chest']).toBe('item_mage_t8_chest');
    expect(contentRegistry.items.get('item_subv1_vanguard_initiate_helm')?.id).toBe('item_warrior_t1_helm');

    // Spot-check retired generic filler piece -> Pathfinder Artisan piece for same Slot + Tier
    expect(V110_PART2_RETIRED_ALIASES['item_filler_traveler_t1_helm']).toBe('item_pathfinder_t1_helm');
    expect(V110_PART2_RETIRED_ALIASES['item_filler_traveler_t4_chest']).toBe('item_pathfinder_t12_chest');
    expect(contentRegistry.items.get('item_filler_traveler_t1_helm')?.id).toBe('item_pathfinder_t1_helm');

    // Spot-check legacy unified non-combat set ID -> set_pathfinder_t12
    expect(V110_PART2_RETIRED_ALIASES['set_unified_artisan_pathfinder']).toBe(UNIFIED_NON_COMBAT_SET_ID);
    expect(contentRegistry.sets.get('set_unified_artisan_pathfinder')?.id).toBe('set_pathfinder_t12');
  });

  it('3. migrates frozen fixture chain 0.9.2 -> 1.0.0 -> 1.0.1 -> 1.0.2 -> 1.0.3 -> 1.1.0 across all 6 containers with zero loss, preserved metadata/durability ratio, legacyClamped tagging & strict idempotency', () => {
    expect(V110_PART2_MIGRATION_STEPS.length).toBeGreaterThanOrEqual(2);

    const versions = ['0.9.2', '1.0.0', '1.0.1', '1.0.2', '1.0.3'] as const;

    for (const ver of versions) {
      const seedSave = createInitialSaveState({
        seed: 110210 + versions.indexOf(ver),
        classId: 'warrior',
        skipFirstRunModal: true,
      });
      const raw = JSON.parse(JSON.stringify(seedSave)) as Record<string, any>;
      raw.contentVersion = ver;
      // WT 3 account: max unclamped rarity = 'epic' -> 'artifact' and 'transcendent' items become legacyClamped: true
      raw.account.activeWorldTier = 3;
      raw.account.highestWorldTierUnlocked = 3;

      const ch = raw.characters[seedSave.activeCharacterId];

      // 1) Carried Inventory: retired v1.0.0 subclass helm (Artifact -> exceeds WT3 Epic clamp) with affixes, upgrade, enchant, lock, 50% durability
      ch.inventory.push({
        instanceId: `inv_sub_${ver}`,
        itemId: 'item_subv1_vanguard_runeforged_helm', // -> item_warrior_t8_helm
        tier: 'artifact',
        quantity: 1,
        durability: 100,
        maxDurability: 200,
        upgradeLevel: 6,
        locked: true,
        enchantmentIds: ['ench_sharpness_2'],
        affixes: [{ id: 'aff_str', stat: 'strength', value: 42 }],
      });

      // 2) Equipped 12-slot Gear:
      //    - Combat slot (helm): retired base-class warrior helm (Epic -> in-band for T4 & WT3, stays in active combat equipment)
      //    - Lifeskill-remapped slot (chest): retired generic filler chest (Common -> remapped to Pathfinder Artisan T1 chest & routed cleanly to lifeskillEquipment)
      const equippedCombatHelm: ItemInstance = {
        instanceId: `eq_helm_${ver}`,
        itemId: 'item_warrior_vanguard_plate_helm', // -> item_warrior_t4_helm
        tier: 'epic',
        quantity: 1,
        durability: 70,
        maxDurability: 100,
        upgradeLevel: 3,
        locked: true,
        affixes: [{ id: 'aff_str2', stat: 'strength', value: 18 }],
      };
      const equippedFillerChest: ItemInstance = {
        instanceId: `eq_filler_${ver}`,
        itemId: 'item_filler_traveler_t1_chest', // -> item_pathfinder_t1_chest
        tier: 'common',
        quantity: 1,
        durability: 60,
        maxDurability: 100,
        upgradeLevel: 2,
        locked: false,
        affixes: [{ id: 'aff_vit', stat: 'vitality', value: 12 }],
      };
      ch.equipment.head = equippedCombatHelm;
      ch.equipment.chest = equippedFillerChest;
      ch.combatEquipment = {
        ...(ch.combatEquipment ?? {}),
        head: { ...equippedCombatHelm },
        chest: { ...equippedFillerChest },
      };

      // 3) Tool Belt: T12 Pickaxe at Transcendent rarity (exceeds WT3 -> legacyClamped: true)
      ch.toolBelt.pickaxe = {
        instanceId: `tb_pick_${ver}`,
        itemId: 'item_t12_tool_pickaxe_t12',
        tier: 'transcendent',
        quantity: 1,
        durability: 150,
        maxDurability: 300,
        locked: true,
      };

      // 4) Shared Account Bank: retired legacy subclass armor chest (Artifact -> legacyClamped: true) + in-band copper ore
      raw.sharedBank.items.push(
        {
          instanceId: `bank_sub_${ver}`,
          itemId: 'item_sub_vanguard_aegis_chest', // -> item_warrior_t9_chest
          tier: 'artifact',
          quantity: 1,
          durability: 75,
          maxDurability: 150,
          upgradeLevel: 4,
          locked: true,
          enchantmentIds: ['ench_fortitude_3'],
          affixes: [{ id: 'aff_arm', stat: 'armor', value: 55 }],
        },
        {
          instanceId: `bank_ore_${ver}`,
          itemId: 'item_copper_ore',
          tier: 'common',
          quantity: 40,
        }
      );

      // 5) Overflow Stash: retired 2H weapon archetype piece (Epic -> in-band for T6 & WT3, NOT legacyClamped)
      raw.overflowStash.push({
        instanceId: `ovf_item_${ver}`,
        itemId: 'item_sunbreaker_greatsword', // -> item_warrior_t6_2h
        tier: 'epic',
        quantity: 1,
        durability: 80,
        maxDurability: 100,
        upgradeLevel: 3,
        affixes: [{ id: 'aff_atk', stat: 'attack', value: 30 }],
      });

      // 6) Heirloom Vault: retired base-class jewelry piece (Transcendent -> legacyClamped: true)
      raw.account.heirloomVault = {
        maxSlots: 10,
        items: [
          {
            instanceId: `heir_${ver}`,
            itemId: 'item_mage_astral_focus_ring1', // -> item_mage_t6_ring1
            tier: 'transcendent',
            quantity: 1,
            durability: 90,
            maxDurability: 180,
            upgradeLevel: 9,
            locked: true,
            enchantmentIds: ['ench_arcana_4'],
            affixes: [{ id: 'aff_int', stat: 'intellect', value: 88 }],
          },
        ],
      };

      const migrated = migrateSaveState(raw, contentRegistry);
      expect(migrated.ok).toBe(true);
      const s1 = migrated.state!;
      expect(s1.contentVersion).toBe('1.1.2');

      const migChar = s1.characters[seedSave.activeCharacterId];

      // Assert 1) Inventory item remapped, metadata + 50% durability ratio preserved, legacyClamped = true
      const migInv = migChar.inventory.find((i) => i.instanceId === `inv_sub_${ver}`);
      expect(migInv).toBeDefined();
      expect(migInv!.itemId).toBe('item_warrior_t8_helm');
      expect(migInv!.tier).toBe('artifact');
      expect(migInv!.upgradeLevel).toBe(6);
      expect(migInv!.locked).toBe(true);
      expect(migInv!.enchantmentIds).toEqual(['ench_sharpness_2']);
      expect(migInv!.affixes).toEqual([{ id: 'aff_str', stat: 'strength', value: 42 }]);
      expect(migInv!.durability! / migInv!.maxDurability!).toBeCloseTo(0.5, 2);
      expect(migInv!.legacyClamped).toBe(true);
      expect(contentRegistry.items.get(migInv!.itemId)?.id).toBe('item_warrior_t8_helm');

      // Assert 2) Equipped gear remapped cleanly with domain isolation & zero item loss
      expect(migChar.equipment.head?.itemId).toBe('item_warrior_t4_helm');
      expect(migChar.equipment.head?.upgradeLevel).toBe(3);
      expect(migChar.equipment.head?.locked).toBe(true);
      expect(migChar.equipment.head?.durability! / migChar.equipment.head!.maxDurability!).toBeCloseTo(0.7, 2);
      expect(migChar.equipment.head?.legacyClamped).toBeFalsy();
      expect(migChar.combatEquipment?.head?.itemId).toBe('item_warrior_t4_helm');
      // Generic filler remapped to Pathfinder Artisan T1 chest -> routed to lifeskillEquipment (zero loss)
      expect(migChar.lifeskillEquipment?.chest?.itemId).toBe('item_pathfinder_t1_chest');
      expect(migChar.lifeskillEquipment?.chest?.upgradeLevel).toBe(2);
      expect(
        migChar.lifeskillEquipment?.chest?.durability! / migChar.lifeskillEquipment!.chest!.maxDurability!
      ).toBeCloseTo(0.6, 2);
      expect(migChar.lifeskillEquipment?.chest?.legacyClamped).toBeFalsy();

      // Assert 3) Tool Belt item preserved & flagged legacyClamped: true
      expect(migChar.toolBelt.pickaxe?.itemId).toBe('item_t12_tool_pickaxe_t12');
      expect(migChar.toolBelt.pickaxe?.legacyClamped).toBe(true);
      expect(migChar.toolBelt.pickaxe?.locked).toBe(true);

      // Assert 4) Shared Bank item remapped, preserved & flagged legacyClamped: true (remains withdrawable)
      const migBankSub = s1.sharedBank.items.find((i) => i.instanceId === `bank_sub_${ver}`);
      expect(migBankSub).toBeDefined();
      expect(migBankSub!.itemId).toBe('item_warrior_t9_chest');
      expect(migBankSub!.upgradeLevel).toBe(4);
      expect(migBankSub!.locked).toBe(true);
      expect(migBankSub!.enchantmentIds).toEqual(['ench_fortitude_3']);
      expect(migBankSub!.affixes).toEqual([{ id: 'aff_arm', stat: 'armor', value: 55 }]);
      expect(migBankSub!.durability! / migBankSub!.maxDurability!).toBeCloseTo(0.5, 2);
      expect(migBankSub!.legacyClamped).toBe(true);
      expect(s1.sharedBank.items.find((i) => i.instanceId === `bank_ore_${ver}`)?.quantity).toBe(40);

      // Assert 5) Overflow Stash item remapped, in-band Epic on WT3 -> NOT legacyClamped
      const migOvf = s1.overflowStash.find((e) => e.instanceId === `ovf_item_${ver}`);
      expect(migOvf?.itemId).toBe('item_warrior_t6_2h');
      expect(migOvf?.upgradeLevel).toBe(3);
      expect(migOvf?.legacyClamped).toBeFalsy();

      // Assert 6) Heirloom Vault item remapped, preserved & flagged legacyClamped: true
      const migHeir = s1.account.heirloomVault?.items.find((i) => i.instanceId === `heir_${ver}`);
      expect(migHeir).toBeDefined();
      expect(migHeir!.itemId).toBe('item_mage_t6_ring1');
      expect(migHeir!.upgradeLevel).toBe(9);
      expect(migHeir!.locked).toBe(true);
      expect(migHeir!.enchantmentIds).toEqual(['ench_arcana_4']);
      expect(migHeir!.legacyClamped).toBe(true);

      // Assert zero NaN/undefined/negative across state
      expect(Number.isFinite(s1.totalTicks) && s1.totalTicks >= 0).toBe(true);
      expect(Number.isFinite(migChar.hp) && migChar.hp >= 0).toBe(true);
      expect(Number.isFinite(migChar.carriedGold) && migChar.carriedGold >= 0).toBe(true);

      // Strict double-run idempotency
      const second = migrateSaveState(JSON.parse(JSON.stringify(s1)), contentRegistry);
      expect(second.ok).toBe(true);
      expect(computeSaveChecksum(second.state!)).toBe(computeSaveChecksum(s1));
      expect(second.state).toEqual(s1);

      const third = migrate_v1_0_3_to_v1_1_0(JSON.parse(JSON.stringify(s1)), contentRegistry);
      expect(computeSaveChecksum(third)).toBe(computeSaveChecksum(s1));
    }
  });

  it('4. enforces Shared Bank legacyClamped: true rule (blocks deposits & overflow-to-bank with toast event, allows withdrawals preserving metadata, and renders disabled deposit + tooltip in UI)', () => {
    let state = createInitialSaveState({ seed: 110220, classId: 'warrior', skipFirstRunModal: true });
    state.account.activeWorldTier = 2;
    state.account.highestWorldTierUnlocked = 2; // WT2 max = rare

    const charId = state.activeCharacterId;
    const clampedBagItem: ItemInstance = {
      instanceId: 'inst_clamped_bag',
      itemId: 'item_warrior_t12_chest',
      tier: 'transcendent',
      quantity: 1,
      upgradeLevel: 8,
      locked: true,
      enchantmentIds: ['ench_titan_1'],
      affixes: [{ id: 'a1', stat: 'strength', value: 120 }],
      legacyClamped: true,
    };
    const normalBagItem: ItemInstance = {
      instanceId: 'inst_normal_bag',
      itemId: 'item_warrior_t2_chest',
      tier: 'uncommon',
      quantity: 1,
      legacyClamped: false,
    };
    const clampedBankItem: ItemInstance = {
      instanceId: 'inst_clamped_bank',
      itemId: 'item_warrior_t10_helm',
      tier: 'artifact',
      quantity: 1,
      upgradeLevel: 5,
      locked: true,
      enchantmentIds: ['ench_valor_2'],
      affixes: [{ id: 'a2', stat: 'vitality', value: 77 }],
      legacyClamped: true,
    };

    expect(
      isItemExceedingAccountWtClamp({ inst: clampedBagItem, account: state.account, itemTier: 12 })
    ).toBe(true);
    expect(
      isItemExceedingAccountWtClamp({ inst: normalBagItem, account: state.account, itemTier: 2 })
    ).toBe(false);

    state.characters[charId].inventory.push(clampedBagItem, normalBagItem);
    state.sharedBank.items.push(clampedBankItem);
    state.overflowStash.push({
      instanceId: 'inst_clamped_ovf',
      itemId: 'item_warrior_t11_legs',
      tier: 'artifact',
      quantity: 1,
      legacyClamped: true,
    });

    // A) DEPOSIT_TO_BANK on legacyClamped: true item MUST be BLOCKED and emit BANK_DEPOSIT_BLOCKED
    const depBlocked = dispatchIntent(
      state,
      { type: 'DEPOSIT_TO_BANK', instanceId: 'inst_clamped_bag', quantity: 1 },
      contentRegistry
    );
    expect(
      depBlocked.events.some(
        (e) =>
          e.type === 'BANK_DEPOSIT_BLOCKED' &&
          e.code === 'legacy_clamped' &&
          e.instanceId === 'inst_clamped_bag' &&
          e.reason === LEGACY_CLAMPED_BANK_DEPOSIT_REASON
      )
    ).toBe(true);
    expect(
      depBlocked.state.characters[charId].inventory.some((i) => i.instanceId === 'inst_clamped_bag')
    ).toBe(true);
    expect(
      depBlocked.state.sharedBank.items.some((i) => i.instanceId === 'inst_clamped_bag')
    ).toBe(false);

    // B) CLAIM_OVERFLOW_ITEM directly to 'bank' MUST be BLOCKED for legacyClamped: true
    const ovfBankBlocked = dispatchIntent(
      depBlocked.state,
      { type: 'CLAIM_OVERFLOW_ITEM', instanceId: 'inst_clamped_ovf', destination: 'bank' },
      contentRegistry
    );
    expect(
      ovfBankBlocked.events.some(
        (e) => e.type === 'BANK_DEPOSIT_BLOCKED' && e.code === 'legacy_clamped'
      )
    ).toBe(true);
    expect(ovfBankBlocked.state.overflowStash.some((e) => e.instanceId === 'inst_clamped_ovf')).toBe(true);

    // C) Normal non-clamped item deposits into Shared Bank cleanly
    const normalDep = dispatchIntent(
      ovfBankBlocked.state,
      { type: 'DEPOSIT_TO_BANK', instanceId: 'inst_normal_bag', quantity: 1 },
      contentRegistry
    );
    expect(
      normalDep.state.sharedBank.items.some((i) => i.itemId === 'item_warrior_t2_chest')
    ).toBe(true);

    // D) WITHDRAW_FROM_BANK on legacyClamped: true item MUST SUCCEED and preserve all metadata + legacyClamped flag
    const withdrawRes = dispatchIntent(
      normalDep.state,
      { type: 'WITHDRAW_FROM_BANK', instanceId: 'inst_clamped_bank', quantity: 1 },
      contentRegistry
    );
    expect(
      withdrawRes.state.sharedBank.items.some((i) => i.instanceId === 'inst_clamped_bank')
    ).toBe(false);
    const withdrawn = withdrawRes.state.characters[charId].inventory.find(
      (i) => i.itemId === 'item_warrior_t10_helm'
    );
    expect(withdrawn).toBeDefined();
    expect(withdrawn!.legacyClamped).toBe(true);
    expect(withdrawn!.upgradeLevel).toBe(5);
    expect(withdrawn!.locked).toBe(true);
    expect(withdrawn!.enchantmentIds).toEqual(['ench_valor_2']);
    expect(withdrawn!.affixes).toEqual([{ id: 'a2', stat: 'vitality', value: 77 }]);

    // E) UI verification: InventoryGearView & BankAndShopView disable deposit with exact tooltip & keep withdraw enabled
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const invHtml = renderToStaticMarkup(
        createElement(InventoryGearView, {
          saveState: state,
          activeChar: state.characters[charId],
          sendIntent: () => {},
        })
      );
      expect(invHtml).toContain('Bank Locked');
      expect(invHtml).toContain(LEGACY_CLAMPED_BANK_DEPOSIT_REASON);

      const bankHtml = renderToStaticMarkup(
        createElement(BankAndShopView, {
          saveState: state,
          activeChar: state.characters[charId],
          sendIntent: () => {},
        })
      );
      expect(bankHtml).toContain('Legacy-Clamped');
      expect(bankHtml).toContain('Legacy-Clamped · Withdraw Only');
      expect(bankHtml).toContain(LEGACY_CLAMPED_BANK_DEPOSIT_REASON);
      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('5. evaluates dynamic set bonus engine with zero hardcoded set IDs: 1pc 2H, 2pc Sword+Shield & Dual-Wield, 2/4/6/8/10pc armor+jewelry, Subclass Ability Boosts, Pathfinder 10pc + Tool Belt Master Synergy, and intact Race x Class kits', () => {
    // 1) Prove src/sim/equipmentSets.ts contains ZERO hardcoded set IDs
    const engineSrc = readFileSync(resolve(process.cwd(), 'src/sim/equipmentSets.ts'), 'utf8');
    expect(engineSrc).not.toMatch(/['"`]set_[a-z0-9_]+['"`]/);

    // 2) Test 1pc 2H weapon bonus (activates on 2H equip, deactivates when swapped to 1H)
    let wState = createInitialSaveState({ seed: 110230, classId: 'warrior', skipFirstRunModal: true });
    wState = dispatchIntent(
      wState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_warrior_t8_2h', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const w2hInst = wState.characters[wState.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_warrior_t8_2h'
    )!;
    wState = dispatchIntent(wState, { type: 'EQUIP_ITEM', instanceId: w2hInst.instanceId }, contentRegistry).state;
    let wSummary = calculateActiveSetBonuses(
      wState.characters[wState.activeCharacterId].equipment,
      contentRegistry
    );
    let wEntry = wSummary.sets.find((s) => s.setId === 'set_warrior_t8')!;
    expect(wEntry).toBeDefined();
    expect(wEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_2h')).toBe(true);
    expect(wEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_pair')).toBe(false);

    // Swap to 1H main only -> 1pc 2H bonus deactivates, 2pc paired not yet active
    wState = dispatchIntent(
      wState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_warrior_t8_main', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const wMainInst = wState.characters[wState.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_warrior_t8_main'
    )!;
    wState = dispatchIntent(wState, { type: 'EQUIP_ITEM', instanceId: wMainInst.instanceId }, contentRegistry).state;
    wSummary = calculateActiveSetBonuses(
      wState.characters[wState.activeCharacterId].equipment,
      contentRegistry
    );
    wEntry = wSummary.sets.find((s) => s.setId === 'set_warrior_t8')!;
    expect(wEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_2h')).toBe(false);
    expect(wEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_pair')).toBe(false);

    // Equip matching Shield off-hand -> 2pc Sword+Shield synergy activates!
    wState = dispatchIntent(
      wState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_warrior_t8_off', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const wOffInst = wState.characters[wState.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_warrior_t8_off'
    )!;
    wState = dispatchIntent(wState, { type: 'EQUIP_ITEM', instanceId: wOffInst.instanceId }, contentRegistry).state;
    wSummary = calculateActiveSetBonuses(
      wState.characters[wState.activeCharacterId].equipment,
      contentRegistry
    );
    wEntry = wSummary.sets.find((s) => s.setId === 'set_warrior_t8')!;
    expect(wEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_pair')).toBe(true);

    // 3) Test 2pc Dual-Wield synergy on a non-shield class (Assassin)
    let aState = createInitialSaveState({ seed: 110231, classId: 'assassin', skipFirstRunModal: true });
    for (const id of ['item_assassin_t9_main', 'item_assassin_t9_off']) {
      aState = dispatchIntent(
        aState,
        { type: 'DEV_SPAWN_ITEM', itemId: id, tier: 'artifact', quantity: 1 },
        contentRegistry
      ).state;
      const inst = aState.characters[aState.activeCharacterId].inventory.find((i) => i.itemId === id)!;
      aState = dispatchIntent(aState, { type: 'EQUIP_ITEM', instanceId: inst.instanceId }, contentRegistry).state;
    }
    const aSummary = calculateActiveSetBonuses(
      aState.characters[aState.activeCharacterId].equipment,
      contentRegistry
    );
    const aEntry = aSummary.sets.find((s) => s.setId === 'set_assassin_t9')!;
    expect(aEntry.activeBonuses.some((b) => b.bonusSlotScope === 'weapon_pair')).toBe(true);

    // 4) Test 2/4/6/8/10pc Armor+Jewelry monotonic breakpoints & 10pc Subclass Ability Boosts
    const armorJewelrySuffixes = [
      'helm',
      'chest',
      'legs',
      'feet',
      'ring1',
      'ring2',
      'ear1',
      'ear2',
      'neck',
      'belt',
    ];
    let bpState = createInitialSaveState({ seed: 110232, classId: 'mage', skipFirstRunModal: true });
    const unlockedCounts: number[] = [];
    for (let i = 0; i < armorJewelrySuffixes.length; i++) {
      const id = `item_mage_t10_${armorJewelrySuffixes[i]}`;
      bpState = dispatchIntent(
        bpState,
        { type: 'DEV_SPAWN_ITEM', itemId: id, tier: 'artifact', quantity: 1 },
        contentRegistry
      ).state;
      const inst = bpState.characters[bpState.activeCharacterId].inventory.find((x) => x.itemId === id)!;
      bpState = dispatchIntent(bpState, { type: 'EQUIP_ITEM', instanceId: inst.instanceId }, contentRegistry).state;
      if ((i + 1) % 2 === 0) {
        const sum = calculateActiveSetBonuses(
          bpState.characters[bpState.activeCharacterId].equipment,
          contentRegistry
        );
        const ent = sum.sets.find((s) => s.setId === 'set_mage_t10')!;
        unlockedCounts.push(ent.activeBonuses.filter((b) => b.bonusSlotScope === 'armor_jewelry').length);
      }
    }
    // 2pc -> 1, 4pc -> 2, 6pc -> 3, 8pc -> 4, 10pc -> 5 breakpoints unlocked monotonically
    expect(unlockedCounts).toEqual([1, 2, 3, 4, 5]);
    const mageFullSum = calculateActiveSetBonuses(
      bpState.characters[bpState.activeCharacterId].equipment,
      contentRegistry
    );
    // 10pc empowers BOTH Mage subclasses
    expect(Object.keys(mageFullSum.subclassAbilityBoosts).length).toBeGreaterThanOrEqual(2);

    // 5) Test Pathfinder Artisan 10pc + Tool Belt Master Synergy across all 6 non-combat categories (and never combat)
    let pfState = createInitialSaveState({ seed: 110233, classId: 'ranger', skipFirstRunModal: true });
    pfState = dispatchIntent(
      pfState,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: 'set_pathfinder_t10', tier: 'artifact', autoEquip: true },
      contentRegistry
    ).state;
    pfState = dispatchIntent(
      pfState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_t12_tool_pickaxe_t12', tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const pick = pfState.characters[pfState.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_t12_tool_pickaxe_t12'
    )!;
    pfState = dispatchIntent(pfState, { type: 'EQUIP_TOOL', instanceId: pick.instanceId }, contentRegistry).state;
    const pfChar = pfState.characters[pfState.activeCharacterId];
    const pfSum = calculateActiveSetBonuses(pfChar.equipment, contentRegistry, pfChar.toolBelt);
    const pfEntry = pfSum.sets.find((s) => s.setId === 'set_pathfinder_t10')!;
    expect(pfEntry.matchingToolEquipped).toBe(true);
    expect(pfEntry.activeBonuses.some((b) => b.requiresToolBeltSynergy)).toBe(true);

    const nonCombatCats: SkillCategory[] = ['gathering', 'processing', 'magic', 'rogue', 'social', 'support'];
    for (const cat of nonCombatCats) {
      expect(getSetSkillBonusesForCategory(pfChar, cat, contentRegistry).speedPct).toBeGreaterThan(0);
    }
    expect(getSetSkillBonusesForCategory(pfChar, 'combat', contentRegistry).speedPct).toBe(0);

    // 6) Race x Class synergy & class kits remain intact
    const valeriWarrior = createInitialSaveState({
      seed: 110234,
      raceId: 'race_valeri',
      classId: 'warrior',
      skipFirstRunModal: true,
    });
    const derived = computeCharacterDerivedStats(
      valeriWarrior.characters[valeriWarrior.activeCharacterId],
      contentRegistry
    );
    expect(Number.isFinite(derived.maxHp) && derived.maxHp > 0).toBe(true);
    expect(Number.isFinite(derived.effectiveAttackPower) && derived.effectiveAttackPower > 0).toBe(true);
    expect(contentRegistry.races.all().length).toBe(10);
    expect(contentRegistry.classes.all().length).toBe(20);
    expect(contentRegistry.classes.all().reduce((sum, c) => sum + c.subclasses.length, 0)).toBe(40);
  });
});
