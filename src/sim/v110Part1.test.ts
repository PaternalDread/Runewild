import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import packageJson from '../../package.json';
import { APP_VERSION, UpdatesPanel } from '../components/UpdatesPanel';
import { SHIPPED_CONTENT_BUNDLE, type ContentBundle } from '../content/bundle';
import { ENDGAME_VENDOR_OFFERS, WORLD_TIERS } from '../content/endgame';
import manifestLock from '../content/id-manifest.lock.json';
import { contentRegistry, createContentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import type { ItemInstance, SaveState } from '../types/schema';
import { resolveRiskRewardGearDrop } from './combat';
import {
  computeTargetTierCraftPreview,
  getEligibleTargetCraftTiers,
  getRecipeBlockingStatus,
} from './crafting';
import { buyEndgameVendorOfferOnDraft, performPrestigeOnDraft } from './endgame';
import {
  computeCharacterDerivedStats,
  evaluateGambleRarityAttempt,
  rerollItemAffixesOnDraft,
  shopBuyOnDraft,
} from './inventory';
import {
  SAVE_MIGRATION_TARGET_VERSION,
  V110_PART1_MIGRATION_STEPS,
  computeSaveChecksum,
  migrateSaveState,
  migrate_v1_0_3_to_v1_1_0,
  runV110MigrationPipelineInPlace,
} from './migrations';
import { createSeedState } from './rng';
import {
  CURRENT_CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  createInitialSaveState,
} from './stateFactory';
import { V100_VERSION } from './v100Formulas';
import {
  LEGACY_WT_NAME_REMAP,
  OFFLINE_PASSIVE_CAP_RATIO,
  OFFLINE_PASSIVE_CAP_SCOPE,
  T12_AWAKENING_STAT_MULT,
  TIER_MAX_RARITY,
  WT7_INSTANCED_BOSS_TRANSCENDENT_MAX_CHANCE,
  WT_DISPLAY_NAMES,
  WT_RARITY_MATRIX,
  capOfflineAwakeningScale,
  capOfflinePassiveGold,
  clampItemRarityPipeline,
  evaluateAccountRarityGate,
  getCanonicalWtDisplayName,
  getEffectiveWorldTierForContext,
  getWtMaxRarityForContext,
  remapLegacyWtNameInString,
  resolveDropEncounterSource,
  sanitizeClampedItemInstanceInPlace,
} from './worldTierRules';

function cloneBundle(): ContentBundle {
  return structuredClone(SHIPPED_CONTENT_BUNDLE);
}

describe('Runewild v1.1.0 — Part 1 of 6: Version Parity, Migration Scaffold, Manifest Retirement, WT 1-10 Matrix & Clamp Pipeline', () => {
  it('1. enforces strict 1.1.0 version parity across package.json, APP_VERSION, CURRENT_CONTENT_VERSION, V100_VERSION, manifestLock, migration target, Electron fallback, and UpdatesPanel UI', () => {
    const expected = '1.4.0';
    const mainCjs = readFileSync(resolve(process.cwd(), 'electron/main.cjs'), 'utf8');

    expect(packageJson.version).toBe(expected);
    expect(APP_VERSION).toBe(expected);
    expect(CURRENT_CONTENT_VERSION).toBe(expected);
    expect(V100_VERSION).toBe(expected);
    expect(manifestLock.contentVersion).toBe(expected);
    expect(SAVE_MIGRATION_TARGET_VERSION).toBe(expected);
    expect(CURRENT_SCHEMA_VERSION).toBe(2);
    expect(mainCjs).toContain("require('../package.json').version || '1.4.0'");
    expect(mainCjs).toContain("return '1.4.0';");

    const fresh = createInitialSaveState({ seed: 110001, skipFirstRunModal: true });
    expect(fresh.contentVersion).toBe(expected);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = renderToStaticMarkup(
        createElement(UpdatesPanel, {
          settings: fresh.settings,
          onPatchSettings: () => {},
        })
      );
      expect(html).toContain('v1.4.0');
      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('2. defines canonical WT 1-10 display names, legacy remap, and complete WT 1-10 rarity matrix including WT7 <=1.5% boss Transcendent & WT7 Infinite Milestone Boss Artifact cap', () => {
    const expectedNames: Record<number, string> = {
      1: 'WT 1 — Novice',
      2: 'WT 2 — Adept',
      3: 'WT 3 — Veteran',
      4: 'WT 4 — Heroic',
      5: 'WT 5 — Mythic',
      6: 'WT 6 — Torment',
      7: 'WT 7 — Cataclysm',
      8: 'WT 8 — Astral',
      9: 'WT 9 — Sovereign',
      10: 'WT 10 — Abyssal',
    };

    expect(WORLD_TIERS).toHaveLength(10);
    for (const wt of WORLD_TIERS) {
      expect(wt.name).toBe(expectedNames[wt.tier]);
      expect(WT_DISPLAY_NAMES[wt.tier]).toBe(expectedNames[wt.tier]);
      expect(getCanonicalWtDisplayName(wt.tier)).toBe(expectedNames[wt.tier]);
    }
    expect(remapLegacyWtNameInString('Cleared WT 7 — Astral Crucible!')).toBe(
      'Cleared WT 7 — Cataclysm!'
    );
    expect(Object.keys(LEGACY_WT_NAME_REMAP).length).toBeGreaterThanOrEqual(10);

    // Verify exact WT 1-10 rarity caps for HG, Instanced Boss, Infinite Normal, Infinite Milestone Boss
    expect(WT_RARITY_MATRIX[1].huntingGroundsMaxRarity).toBe('uncommon');
    expect(WT_RARITY_MATRIX[1].instancedBossMaxRarity).toBe('rare');
    expect(WT_RARITY_MATRIX[2].huntingGroundsMaxRarity).toBe('rare');
    expect(WT_RARITY_MATRIX[2].instancedBossMaxRarity).toBe('rare');
    expect(WT_RARITY_MATRIX[3].huntingGroundsMaxRarity).toBe('epic');
    expect(WT_RARITY_MATRIX[3].huntingGroundsTopBand).toBe('ultra_low');
    expect(WT_RARITY_MATRIX[3].instancedBossMaxRarity).toBe('epic');
    expect(WT_RARITY_MATRIX[4].huntingGroundsMaxRarity).toBe('epic');
    expect(WT_RARITY_MATRIX[5].huntingGroundsMaxRarity).toBe('artifact');
    expect(WT_RARITY_MATRIX[5].instancedBossMaxRarity).toBe('artifact');
    expect(WT_RARITY_MATRIX[6].huntingGroundsMaxRarity).toBe('artifact');

    // WT7 critical rules: HG = Artifact, Instanced Boss = Transcendent <= 1.5%, Infinite Milestone Boss = Artifact (NOT Transcendent)
    expect(WT_RARITY_MATRIX[7].huntingGroundsMaxRarity).toBe('artifact');
    expect(WT_RARITY_MATRIX[7].instancedBossMaxRarity).toBe('transcendent');
    expect(WT_RARITY_MATRIX[7].instancedBossTranscendentMaxChance).toBeLessThanOrEqual(0.015);
    expect(WT7_INSTANCED_BOSS_TRANSCENDENT_MAX_CHANCE).toBe(0.015);
    expect(WT_RARITY_MATRIX[7].infiniteNormalMaxRarity).toBe('artifact');
    expect(WT_RARITY_MATRIX[7].infiniteMilestoneBossMaxRarity).toBe('artifact');

    // WT8..WT10 progression & WT10 Awakening / Infinite uncapped
    expect(WT_RARITY_MATRIX[8].huntingGroundsMaxRarity).toBe('transcendent');
    expect(WT_RARITY_MATRIX[8].awakeningAllowed).toBe(false);
    expect(WT_RARITY_MATRIX[9].instancedBossMaxRarity).toBe('transcendent');
    expect(WT_RARITY_MATRIX[9].awakeningAllowed).toBe(false);
    expect(WT_RARITY_MATRIX[10].instancedBossMaxRarity).toBe('transcendent');
    expect(WT_RARITY_MATRIX[10].awakeningAllowed).toBe(true);
    expect(WT_RARITY_MATRIX[10].infiniteUncapped).toBe(true);

    // WT7 Instanced Boss <= 1.5% probability gate boundary check
    const passRoll = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 7,
      source: 'instanced_boss',
      bossTranscendentGateRoll: 0.0149,
      awakeningRequested: true,
    });
    expect(passRoll.finalRarity).toBe('transcendent');
    expect(passRoll.clampedByWt7BossChance).toBe(false);
    expect(passRoll.awakeningApplied).toBe(false); // WT7 does not unlock Awakening

    const failRoll = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 7,
      source: 'instanced_boss',
      bossTranscendentGateRoll: 0.015,
    });
    expect(failRoll.finalRarity).toBe('artifact');
    expect(failRoll.clampedByWt7BossChance).toBe(true);

    // WT7 Infinite Milestone Boss NEVER produces Transcendent regardless of roll
    const infBossWt7 = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 7,
      source: 'infinite_milestone_boss',
      bossTranscendentGateRoll: 0.0001,
    });
    expect(infBossWt7.finalRarity).toBe('artifact');

    // Infinite floor-scaled effective WT never exceeds active WT
    expect(
      getEffectiveWorldTierForContext({ activeWorldTier: 4, source: 'infinite_milestone_boss', infiniteFloor: 100 })
    ).toBe(4);
    expect(
      getEffectiveWorldTierForContext({ activeWorldTier: 7, source: 'infinite_normal', infiniteFloor: 25 })
    ).toBe(3);
  });

  it('3. enforces strict order-of-operations clamp BEFORE T12 Awakening (1.5x), affixes, unique effects, capstone slots & strips/quarantines orphaned sockets', () => {
    // Clamped by TIER_MAX_RARITY (T1 max = common)
    expect(TIER_MAX_RARITY[1]).toBe('common');
    const tierClamped = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 1,
      effectiveWT: 10,
      source: 'instanced_boss',
      awakeningRequested: true,
    });
    expect(tierClamped.finalRarity).toBe('common');
    expect(tierClamped.awakeningApplied).toBe(false);
    expect(tierClamped.awakeningStatMult).toBe(1.0);
    expect(tierClamped.allowedAffixSlots).toBe(0);
    expect(tierClamped.allowedUniqueEffects).toBe(0);
    expect(tierClamped.allowedCapstoneSlots).toBe(0);
    expect(tierClamped.allowedTranscendentSockets).toBe(0);
    expect(tierClamped.allowedAwakenedSockets).toBe(0);

    // T12 on WT10 Instanced Boss keeps Transcendent + Awakening 1.5x + capstone + sockets
    const wt10Awakened = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 10,
      source: 'instanced_boss',
      awakeningRequested: true,
    });
    expect(wt10Awakened.finalRarity).toBe('transcendent');
    expect(wt10Awakened.awakeningApplied).toBe(true);
    expect(wt10Awakened.awakeningStatMult).toBe(T12_AWAKENING_STAT_MULT);
    expect(wt10Awakened.allowedCapstoneSlots).toBe(1);
    expect(wt10Awakened.allowedTranscendentSockets).toBe(1);
    expect(wt10Awakened.allowedAwakenedSockets).toBe(1);

    // Clamped T12 item on WT6 drops to Artifact -> Awakening 1.5x MUST NOT apply
    const wt6Clamped = clampItemRarityPipeline({
      rolledRarity: 'transcendent',
      itemTier: 12,
      effectiveWT: 6,
      source: 'instanced_boss',
      awakeningRequested: true,
    });
    expect(wt6Clamped.finalRarity).toBe('artifact');
    expect(wt6Clamped.awakeningApplied).toBe(false);
    expect(wt6Clamped.awakeningStatMult).toBe(1.0);
    expect(wt6Clamped.allowedCapstoneSlots).toBe(0);
    expect(wt6Clamped.allowedTranscendentSockets).toBe(0);

    // Sanitizer strips & quarantines orphaned transcendent/awakened sockets, capstone affixes, and invalid awakened flag
    const dirtyItem: ItemInstance = {
      instanceId: 'inst_orphan_test',
      itemId: 'item_steel_longsword',
      tier: 'epic',
      quantity: 1,
      awakened: true,
      uniqueEffectId: 'ue_test',
      affixes: [
        { id: 'a1', stat: 'attack', value: 10 },
        { id: 'a2', stat: 'strength', value: 10 },
        { id: 'a3', stat: 'defense', value: 10 },
        { id: 'a4', stat: 'armor', value: 10 },
        { id: 'cap1', stat: 'critDamagePct', value: 25, isCapstone: true },
      ],
      sockets: [
        { id: 's_std', kind: 'standard', gemId: 'item_cut_quartz' },
        { id: 's_trans', kind: 'transcendent', gemId: 'item_cut_worldstone' },
        { id: 's_awak', kind: 'awakened', gemId: 'item_cut_worldstone' },
      ],
    };
    const san = sanitizeClampedItemInstanceInPlace(dirtyItem, {
      itemTier: 12,
      quarantineRemovedSockets: true,
    });
    expect(san.changed).toBe(true);
    expect(san.clearedAwakened).toBe(true);
    expect(san.removedCapstoneAffixes).toBe(1);
    expect(san.quarantinedSocketsCount).toBe(2);
    expect(dirtyItem.awakened).toBe(false);
    expect(dirtyItem.uniqueEffectId).toBeUndefined();
    expect(dirtyItem.affixes?.length).toBe(3); // Epic max = 3
    expect(dirtyItem.affixes?.some((a) => a.isCapstone)).toBe(false);
    expect(dirtyItem.sockets?.map((s) => s.id)).toEqual(['s_std']);
    expect(dirtyItem.quarantinedSockets?.map((s) => s.id)).toEqual(['s_trans', 's_awak']);

    // Derived stats ONLY apply 1.5x Awakening when tier === 'transcendent' AND T12
    const t12Weapon = contentRegistry.items.all().find((i) => i.kind === 'equipment' && i.equipSlot === 'main_hand' && (i.tierIndex ?? 0) >= 12);
    expect(t12Weapon).toBeDefined();
    const state = createInitialSaveState({ seed: 110002, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    ch.equipment.main_hand = {
      instanceId: 'w_art',
      itemId: t12Weapon!.id,
      tier: 'artifact',
      quantity: 1,
      awakened: true, // invalid on artifact — must NOT apply 1.5x
    };
    const artWithFlag = computeCharacterDerivedStats(ch, contentRegistry);
    ch.equipment.main_hand.awakened = false;
    const artNoFlag = computeCharacterDerivedStats(ch, contentRegistry);
    expect(artWithFlag.attack).toBe(artNoFlag.attack);

    ch.equipment.main_hand = {
      instanceId: 'w_trans',
      itemId: t12Weapon!.id,
      tier: 'transcendent',
      quantity: 1,
      awakened: false,
    };
    const transUnawakened = computeCharacterDerivedStats(ch, contentRegistry);
    ch.equipment.main_hand.awakened = true;
    const transAwakened = computeCharacterDerivedStats(ch, contentRegistry);
    expect(transAwakened.effectiveAttackPower).toBeGreaterThan(transUnawakened.effectiveAttackPower);
  });

  it('4. backfills explicit mutually-exclusive isInstancedBoss & isElite flags on ALL 189 enemies and excludes Hunting Grounds elites from the Instanced Boss exception', () => {
    const allEnemies = contentRegistry.enemies.all();
    expect(allEnemies.length).toBe(189);

    let bossCount = 0;
    let eliteCount = 0;
    let commonCount = 0;
    for (const enemy of allEnemies) {
      expect(typeof enemy.isInstancedBoss).toBe('boolean');
      expect(typeof enemy.isElite).toBe('boolean');
      // Strict mutual exclusivity
      expect(enemy.isInstancedBoss && enemy.isElite).toBe(false);
      if (enemy.isInstancedBoss) bossCount += 1;
      else if (enemy.isElite) eliteCount += 1;
      else commonCount += 1;
    }
    expect(bossCount).toBeGreaterThan(0);
    expect(eliteCount).toBeGreaterThan(0);
    expect(commonCount).toBeGreaterThan(0);
    expect(bossCount + eliteCount + commonCount).toBe(189);

    // Linter fails if any enemy sets both isInstancedBoss and isElite to true
    const badBundle = cloneBundle();
    badBundle.enemies[0].isInstancedBoss = true;
    badBundle.enemies[0].isElite = true;
    const badReport = lintContentBundle(badBundle);
    expect(badReport.ok).toBe(false);
    expect(badReport.issues.some((i) => i.reason.includes('mutually exclusive'))).toBe(true);

    // Hunting Grounds elites NEVER trigger the Instanced Boss exception (even at WT1 or WT7)
    const hgElite = allEnemies.find((e) => e.isElite === true)!;
    const bossEnemy = allEnemies.find((e) => e.isInstancedBoss === true)!;
    expect(
      resolveDropEncounterSource({ inInstancedDungeon: false, inInfiniteDungeon: false, enemy: hgElite })
    ).toBe('hunting_grounds');
    expect(
      resolveDropEncounterSource({ inInstancedDungeon: true, inInfiniteDungeon: false, enemy: hgElite })
    ).toBe('hunting_grounds');
    expect(
      resolveDropEncounterSource({ inInstancedDungeon: true, inInfiniteDungeon: false, enemy: bossEnemy })
    ).toBe('instanced_boss');
    expect(
      resolveDropEncounterSource({ inInstancedDungeon: false, inInfiniteDungeon: false, enemy: bossEnemy })
    ).toBe('hunting_grounds');

    // End-to-end drop check: WT1 HG Elite never drops Rare (max Uncommon); WT7 HG Elite never drops Transcendent
    const rng = createSeedState(110004);
    for (let i = 0; i < 150; i++) {
      const dropWt1 = resolveRiskRewardGearDrop({
        enemy: hgElite,
        worldTier: 1,
        infiniteFloor: 0,
        rng,
        registry: contentRegistry,
      });
      if (dropWt1) {
        expect(['poor', 'common', 'uncommon']).toContain(dropWt1.tier);
      }
      const dropWt7 = resolveRiskRewardGearDrop({
        enemy: hgElite,
        worldTier: 7,
        infiniteFloor: 0,
        rng,
        registry: contentRegistry,
      });
      if (dropWt7) {
        expect(dropWt7.tier).not.toBe('transcendent');
      }
    }
    expect(getWtMaxRarityForContext({ effectiveWT: 1, source: 'hunting_grounds' })).toBe('uncommon');
    expect(getWtMaxRarityForContext({ effectiveWT: 1, source: 'instanced_boss' })).toBe('rare');
  });

  it('5. enforces account-wide WT5 (Artifact) & WT8 (Transcendent) gates on craft, gamble, reforge, and shop across gear/tools/artisan/consumables and persists unlocks across Rebirth', () => {
    const state = createInitialSaveState({ seed: 110005, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];

    // Below WT5 (WT4): Epic allowed, Artifact blocked (WT5_REQUIRED), Transcendent blocked (WT8_REQUIRED)
    state.account.highestWorldTierUnlocked = 4;
    state.account.activeWorldTier = 4;
    const kinds = ['equipment', 'tool', 'artisan_gear', 'consumable'] as const;
    for (const kind of kinds) {
      expect(evaluateAccountRarityGate(state.account, 'epic', 'craft', kind).allowed).toBe(true);
      const artGate = evaluateAccountRarityGate(state.account, 'artifact', 'craft', kind);
      expect(artGate.allowed).toBe(false);
      expect(artGate.code).toBe('WT5_REQUIRED');
      expect(artGate.tooltipReason).toContain('WT 5 — Mythic');

      const transGate = evaluateAccountRarityGate(state.account, 'transcendent', 'gamble', kind);
      expect(transGate.allowed).toBe(false);
      expect(transGate.code).toBe('WT8_REQUIRED');
      expect(transGate.tooltipReason).toContain('WT 8 — Astral');
      expect(evaluateGambleRarityAttempt(state.account, 'artifact', kind).allowed).toBe(false);
      expect(evaluateGambleRarityAttempt(state.account, 'transcendent', kind).allowed).toBe(false);
    }

    // Real Crafting gate: T10/T12 high-tier recipe blocks Artifact at WT4 and unlocks Artifact at WT5, Transcendent at WT8
    const highTierRecipe = contentRegistry.recipes
      .all()
      .find((r) => r.allowsHighTierCraft && getEligibleTargetCraftTiers(r, contentRegistry).includes('transcendent'))!;
    expect(highTierRecipe).toBeDefined();

    expect(getEligibleTargetCraftTiers(highTierRecipe, contentRegistry, state.account)).not.toContain('artifact');
    const previewWt4 = computeTargetTierCraftPreview({
      recipe: highTierRecipe,
      targetTier: 'artifact',
      character: ch,
      account: state.account,
      registry: contentRegistry,
    });
    expect(previewWt4.eligible).toBe(false);
    expect(previewWt4.missingReason).toContain('WT 5 — Mythic');

    const blockWt4 = getRecipeBlockingStatus(
      highTierRecipe,
      ch,
      state.account,
      contentRegistry,
      state.sharedBank.items,
      state.sharedBank.maxSlots,
      'artifact'
    );
    expect(blockWt4.canCraft).toBe(false);

    // Real Reforge gate: Artifact equipment cannot be reforged at WT4, allowed at WT5
    ch.carriedGold = 5_000_000;
    const artifactSword: ItemInstance = {
      instanceId: 'art_reforge_1',
      itemId: 'item_steel_longsword',
      tier: 'artifact',
      quantity: 1,
      affixes: [{ id: 'a1', stat: 'attack', value: 10 }],
    };
    const transSword: ItemInstance = {
      instanceId: 'trans_reforge_1',
      itemId: 'item_steel_longsword',
      tier: 'transcendent',
      quantity: 1,
      affixes: [{ id: 't1', stat: 'attack', value: 20 }],
    };
    ch.inventory.push(artifactSword, transSword);
    expect(
      rerollItemAffixesOnDraft({
        state,
        character: ch,
        instanceId: artifactSword.instanceId,
        source: 'inventory',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(false);

    // Real Endgame Vendor shop gate: Artifact offers require WT5
    const relicSigilOffer = ENDGAME_VENDOR_OFFERS.find((o) => o.id === 'offer_relic_sigil')!;
    expect(relicSigilOffer.minWorldTier).toBe(5);
    state.account.currencies.relic_shards = 1000;
    expect(
      buyEndgameVendorOfferOnDraft({
        state,
        character: ch,
        offerId: 'offer_relic_sigil',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(false);

    // Standard shop gate check with synthetic artifact stock
    const shopBundle = cloneBundle();
    const firstShop = shopBundle.shops[0];
    firstShop.shopKind = 'quartermaster';
    firstShop.baseStock.push({ itemId: 'item_steel_longsword', tier: 'artifact' });
    const shopReg = createContentRegistry(shopBundle);
    expect(
      shopBuyOnDraft({
        state,
        character: ch,
        shopId: firstShop.id,
        itemId: 'item_steel_longsword',
        tier: 'artifact',
        quantity: 1,
        registry: shopReg,
        events: [],
      })
    ).toBe(false);

    // Unlock WT5 -> Artifact unlocks across craft, gamble, reforge, shop; Transcendent stays locked until WT8
    state.account.highestWorldTierUnlocked = 5;
    expect(getEligibleTargetCraftTiers(highTierRecipe, contentRegistry, state.account)).toContain('artifact');
    expect(getEligibleTargetCraftTiers(highTierRecipe, contentRegistry, state.account)).not.toContain('transcendent');
    expect(
      rerollItemAffixesOnDraft({
        state,
        character: ch,
        instanceId: artifactSword.instanceId,
        source: 'inventory',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(true);
    expect(
      rerollItemAffixesOnDraft({
        state,
        character: ch,
        instanceId: transSword.instanceId,
        source: 'inventory',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(false);
    expect(
      buyEndgameVendorOfferOnDraft({
        state,
        character: ch,
        offerId: 'offer_relic_sigil',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(true);
    expect(
      shopBuyOnDraft({
        state,
        character: ch,
        shopId: firstShop.id,
        itemId: 'item_steel_longsword',
        tier: 'artifact',
        quantity: 1,
        registry: shopReg,
        events: [],
      })
    ).toBe(true);

    // Unlock WT8 -> Transcendent unlocks everywhere
    state.account.highestWorldTierUnlocked = 8;
    expect(getEligibleTargetCraftTiers(highTierRecipe, contentRegistry, state.account)).toContain('transcendent');
    expect(evaluateGambleRarityAttempt(state.account, 'transcendent', 'consumable').allowed).toBe(true);
    expect(
      rerollItemAffixesOnDraft({
        state,
        character: ch,
        instanceId: transSword.instanceId,
        source: 'inventory',
        registry: contentRegistry,
        events: [],
      })
    ).toBe(true);

    // Persistence across Rebirth: highestWorldTierUnlocked = 8 survives performPrestigeOnDraft
    for (const sk of contentRegistry.skills.all()) {
      ch.skills[sk.id].level = 100;
    }
    const rebirth = performPrestigeOnDraft({
      state,
      characterId: ch.id,
      registry: contentRegistry,
      events: [],
    });
    expect(rebirth.ok).toBe(true);
    expect(state.account.highestWorldTierUnlocked).toBe(8);
    expect(evaluateAccountRarityGate(state.account, 'artifact', 'craft', 'equipment').allowed).toBe(true);
    expect(evaluateAccountRarityGate(state.account, 'transcendent', 'craft', 'equipment').allowed).toBe(true);
  });

  it('6. enforces offline/passive <= 20% cap strictly on gold and offline Awakening scaling (NEVER on item drop rarity)', () => {
    expect(OFFLINE_PASSIVE_CAP_RATIO).toBe(0.2);
    expect(OFFLINE_PASSIVE_CAP_SCOPE).toEqual({
      appliesToPassiveGold: true,
      appliesToOfflineGold: true,
      appliesToOfflineAwakeningScale: true,
      appliesToItemDropRarity: false,
    });

    expect(capOfflinePassiveGold(1000, 1000)).toBe(200);
    expect(capOfflinePassiveGold(150, 1000)).toBe(150);
    expect(capOfflineAwakeningScale(100, 100)).toBe(20);
    expect(capOfflineAwakeningScale(12, 100)).toBe(12);
  });

  it('7. enforces manifest retirement linter rules (negative tests for missing aliasTo, missing deprecatedIn, nonexistent target, active collision, and positive valid retirement)', () => {
    // Shipped bundle must pass cleanly with 0 issues & 0 DAG cycles
    const shippedReport = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(shippedReport.ok).toBe(true);
    expect(shippedReport.issues).toEqual([]);

    // Negative 1: missing aliasTo
    const missingAlias = cloneBundle();
    missingAlias.idManifestLock.retiredIds = {
      item_retired_no_alias: { deprecatedIn: 'v1.1.0' },
    };
    const r1 = lintContentBundle(missingAlias);
    expect(r1.ok).toBe(false);
    expect(r1.issues.some((i) => i.field === 'retiredIds.item_retired_no_alias.aliasTo')).toBe(true);

    // Negative 2: missing deprecatedIn
    const missingDeprecatedIn = cloneBundle();
    missingDeprecatedIn.idManifestLock.retiredIds = {
      item_retired_no_ver: { aliasTo: 'item_copper_ore' },
    };
    const r2 = lintContentBundle(missingDeprecatedIn);
    expect(r2.ok).toBe(false);
    expect(r2.issues.some((i) => i.field === 'retiredIds.item_retired_no_ver.deprecatedIn')).toBe(true);

    // Negative 3: aliasTo points to nonexistent ID
    const brokenTarget = cloneBundle();
    brokenTarget.idManifestLock.retiredIds = {
      item_retired_bad_target: { aliasTo: 'item_does_not_exist_999', deprecatedIn: 'v1.1.0' },
    };
    const r3 = lintContentBundle(brokenTarget);
    expect(r3.ok).toBe(false);
    expect(r3.issues.some((i) => i.reason.includes('does not resolve to an active content ID'))).toBe(true);

    // Negative 4: retired ID collides with active ID
    const collision = cloneBundle();
    collision.idManifestLock.retiredIds = {
      item_copper_ore: { aliasTo: 'item_iron_ore', deprecatedIn: 'v1.1.0' },
    };
    const r4 = lintContentBundle(collision);
    expect(r4.ok).toBe(false);
    expect(r4.issues.some((i) => i.reason.includes('collides with an active ID'))).toBe(true);

    // Positive: valid retirement of a non-active legacy ID resolves cleanly in ContentRegistry and passes linter
    const validRetired = cloneBundle();
    validRetired.idManifestLock.retiredIds = {
      ...(validRetired.idManifestLock.retiredIds ?? {}),
      item_legacy_retired_blade_v110: {
        aliasTo: 'item_steel_longsword',
        deprecatedIn: 'v1.1.0',
      },
    };
    const r5 = lintContentBundle(validRetired);
    expect(r5.ok).toBe(true);
    const regWithRetired = createContentRegistry(validRetired);
    expect(regWithRetired.resolveId('item_legacy_retired_blade_v110')).toBe('item_steel_longsword');
    expect(regWithRetired.items.get('item_legacy_retired_blade_v110')?.id).toBe('item_steel_longsword');
  });

  it('8. migrates frozen fixture chain 0.9.2 -> 1.0.0 -> 1.0.1 -> 1.0.2 -> 1.0.3 -> 1.1.0 losslessly with WT name remap, socket quarantine, zero NaN/negative values, and strict double-run idempotency', () => {
    const versions = ['0.9.2', '1.0.0', '1.0.1', '1.0.2', '1.0.3'] as const;

    const assertNoNaNOrNegative = (state: SaveState) => {
      expect(Number.isFinite(state.totalTicks) && state.totalTicks >= 0).toBe(true);
      expect(Number.isFinite(state.account.accountLevel) && state.account.accountLevel >= 1).toBe(true);
      expect(Number.isFinite(state.account.accountXp) && state.account.accountXp >= 0).toBe(true);
      expect(Number.isFinite(state.account.legacyPoints) && state.account.legacyPoints >= 0).toBe(true);
      expect(Number.isFinite(state.account.currencies.gold) && state.account.currencies.gold >= 0).toBe(true);
      expect(Number.isFinite(state.account.currencies.resonance) && state.account.currencies.resonance >= 0).toBe(true);
      expect(Number.isFinite(state.account.currencies.relic_shards) && state.account.currencies.relic_shards >= 0).toBe(true);
      expect(state.account.activeWorldTier).toBeGreaterThanOrEqual(1);
      expect(state.account.highestWorldTierUnlocked).toBeGreaterThanOrEqual(state.account.activeWorldTier);
      for (const ch of Object.values(state.characters)) {
        expect(Number.isFinite(ch.carriedGold) && ch.carriedGold >= 0).toBe(true);
        expect(Number.isFinite(ch.hp) && ch.hp >= 0 && ch.hp <= ch.maxHp).toBe(true);
        expect(Number.isFinite(ch.maxHp) && ch.maxHp >= 1).toBe(true);
      }
    };

    for (const ver of versions) {
      const seedSave = createInitialSaveState({ seed: 110100 + versions.indexOf(ver), skipFirstRunModal: true });
      const raw = JSON.parse(JSON.stringify(seedSave)) as Record<string, any>;
      raw.contentVersion = ver;
      raw.account.activeWorldTier = 7;
      raw.account.highestWorldTierUnlocked = 7;
      raw.account.currencies.gold = 12345;
      raw.account.profile = {
        username: `Tester_${ver}`,
        avatarId: 'race_valeri',
        title: 'Victor of WT 7 — Astral Crucible',
        featuredCharacterId: seedSave.activeCharacterId,
      };
      raw.account.partyPresets = [
        {
          id: 'preset_1',
          name: 'WT 10 — Eternal Runewild Squad',
          mode: 'dungeon',
          memberIds: [seedSave.activeCharacterId],
        },
      ];
      const ch = raw.characters[seedSave.activeCharacterId];
      ch.carriedGold = 5432;
      ch.inventory.push(
        {
          instanceId: `inv_sword_${ver}`,
          itemId: 'item_steel_longsword',
          tier: 'epic',
          quantity: 1,
          awakened: true,
          sockets: [
            { id: 'sock_std_1', kind: 'standard', gemId: 'item_cut_quartz' },
            { id: 'sock_orphan_trans', kind: 'transcendent', gemId: 'item_cut_worldstone' },
          ],
        },
        {
          instanceId: `inv_ore_${ver}`,
          itemId: 'item_copper_ore',
          tier: 'common',
          quantity: 25,
        }
      );
      raw.sharedBank.items.push({
        instanceId: `bank_ingot_${ver}`,
        itemId: 'item_iron_ingot',
        tier: 'uncommon',
        quantity: 12,
      });

      const first = migrateSaveState(raw, contentRegistry);
      expect(first.ok).toBe(true);
      const s1 = first.state!;
      expect(s1.contentVersion).toBe('1.4.0');
      expect(s1.account.profile?.title).toBe('Victor of WT 7 — Cataclysm');
      expect(s1.account.partyPresets?.[0]?.name).toBe('WT 10 — Abyssal Squad');
      expect(s1.account.currencies.gold).toBe(12345);
      expect(s1.characters[seedSave.activeCharacterId].carriedGold).toBe(5432);

      // Zero item loss & orphaned socket quarantined
      const migSword = s1.characters[seedSave.activeCharacterId].inventory.find(
        (i) => i.instanceId === `inv_sword_${ver}`
      );
      expect(migSword).toBeDefined();
      expect(migSword?.awakened).toBe(false);
      expect(migSword?.sockets?.map((s) => s.id)).toEqual(['sock_std_1']);
      expect(migSword?.quarantinedSockets?.map((s) => s.id)).toEqual(['sock_orphan_trans']);
      expect(
        s1.characters[seedSave.activeCharacterId].inventory.find((i) => i.itemId === 'item_copper_ore')?.quantity
      ).toBe(25);
      expect(s1.sharedBank.items.find((i) => i.itemId === 'item_iron_ingot')?.quantity).toBe(12);

      assertNoNaNOrNegative(s1);

      // Strict double-run idempotency (migrateSaveState + migrate_v1_0_3_to_v1_1_0)
      const second = migrateSaveState(JSON.parse(JSON.stringify(s1)), contentRegistry);
      expect(second.ok).toBe(true);
      expect(computeSaveChecksum(second.state!)).toBe(computeSaveChecksum(s1));
      expect(second.state).toEqual(s1);

      const third = migrate_v1_0_3_to_v1_1_0(JSON.parse(JSON.stringify(s1)), contentRegistry);
      expect(computeSaveChecksum(third)).toBe(computeSaveChecksum(s1));
    }

    // Verify modular sub-step extensibility hook for later v1.1.0 parts
    expect(V110_PART1_MIGRATION_STEPS.length).toBeGreaterThanOrEqual(4);
    const probe = createInitialSaveState({ seed: 110199, skipFirstRunModal: true });
    let customRan = false;
    runV110MigrationPipelineInPlace(probe, contentRegistry, [
      {
        id: 'test_future_part2_hook',
        part: 2,
        apply: () => {
          customRan = true;
        },
      },
    ]);
    expect(customRan).toBe(true);
  });

  it('9. audits shipped quest registry for "Reclamation of Fanghollow" (present in v1.0.3/v1.1.0, untouched in Part 1)', () => {
    const quest = contentRegistry.quests.get('quest_fanghollow_reclamation');
    expect(quest).toBeDefined();
    expect(contentRegistry.strings.t(quest!.nameKey)).toBe('Reclamation of Fanghollow');
  });
});
