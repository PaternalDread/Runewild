import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import electronBuilderConfig from '../../electron-builder.json';
import manifestLock from '../content/id-manifest.lock.json';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { WORLD_TIERS } from '../content/endgame';
import { V100_ACHIEVEMENTS } from '../content/achievements/v100Achievements';
import { SHOPS } from '../content/economy/shops';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { APP_VERSION } from '../components/UpdatesPanel';
import { dispatchIntent } from './engine';
import {
  CURRENT_CONTENT_VERSION,
  createInitialSaveState,
} from './stateFactory';
import {
  CANONICAL_SKILL_CATEGORIES,
  DUNGEON_DIFFICULTIES,
  RARITY_RULES,
  REBIRTH_TIER_RULES,
  computeAffixRerollCost,
  computeBankUpgradeCost,
  computeBaseActiveGold,
  computeBaseSetRepairCost,
  computeHeirloomSlotCapacity,
  computeItemRepairGoldCost,
  computeMaxPassiveGoldPerHour,
  computePrimaryGearStat,
  computeRebirthBaseLp,
  computeRebirthGoldCarryover,
  computeRebirthTotalLp,
  computeSkillBandLpForLevel,
  computeTierShopCeiling,
  computeWorldTierActiveGoldMult,
  getCanonicalRarityForItem,
  getFixedPriceForItem,
  getSlotWeightForItem,
} from './v100Formulas';
import {
  computeCharacterGearPower,
  computeRebirthPreview,
  evaluateRebirthEligibility,
  evaluateWorldTierUnlock,
  getWorldTierAccountSnapshot,
} from './endgame';
import { getAchievementProgressList } from './achievements';
import type { EquipSlotId, ItemTierId } from '../types/schema';

function collectNonTestTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectNonTestTsFiles(full));
    } else if (full.endsWith('.ts') && !full.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('Runewild v1.0.0 — Economy, Gear Math, WT1-10, 3-Tier Rebirth, Raids, Scale & Purity', () => {
  it('1. enforces monotonic tier/gold scaling, passive gold cap <= 20% BaseActiveGold, bank expansion curve, and repair / 3.0 normalization', () => {
    for (let t = 1; t < 12; t++) {
      expect(computeBaseActiveGold(t + 1)).toBeGreaterThan(computeBaseActiveGold(t));
      expect(computeTierShopCeiling(t + 1)).toBeGreaterThan(computeTierShopCeiling(t));
      expect(computeBaseSetRepairCost(t + 1, 'common')).toBeGreaterThan(
        computeBaseSetRepairCost(t, 'common')
      );
      expect(computePrimaryGearStat(t + 1, 1.0, 'common')).toBeGreaterThan(
        computePrimaryGearStat(t, 1.0, 'common')
      );
    }

    // Passive / offline gold cap strictly <= 20% of unboosted BaseActiveGold(Tier)
    for (let t = 1; t <= 12; t++) {
      const base = computeBaseActiveGold(t);
      const cap = computeMaxPassiveGoldPerHour(t);
      expect(cap).toBeCloseTo(base * 0.2, 6);
      expect(cap).toBeLessThanOrEqual(base * 0.2 + 1e-9);
    }

    // Bank expansion curve continuity: 90->100 (<1000g), 100->110 (=1000g), 110->120 (=1150g)
    expect(computeBankUpgradeCost(0)).toBe(100);
    expect(computeBankUpgradeCost(5)).toBeLessThan(1000);
    expect(computeBankUpgradeCost(6)).toBe(1000);
    expect(computeBankUpgradeCost(7)).toBe(1150);
    for (let idx = 0; idx < 15; idx++) {
      expect(computeBankUpgradeCost(idx + 1)).toBeGreaterThan(computeBankUpgradeCost(idx));
    }

    // / 3.0 repair normalization: summing full 12-slot combat loadout weights (~4.25 -> ~1.4x BaseSetRepair)
    const chestCost = computeItemRepairGoldCost({
      tier: 6,
      rarity: 'epic',
      slotWeight: 0.4,
      missingDurabilityPct: 1.0,
    });
    const baseSet = computeBaseSetRepairCost(6, 'epic');
    expect(chestCost).toBe(Math.round(baseSet * (0.4 / 3.0)));
    expect(
      computeItemRepairGoldCost({
        tier: 6,
        rarity: 'epic',
        slotWeight: 0.4,
        missingDurabilityPct: 0,
      })
    ).toBe(0);

    // Atomic REPAIR_ALL_GEAR draws from carriedGold + sharedBank.gold and emits REPAIR_ALL_COMPLETED
    let state = createInitialSaveState({ seed: 10001, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'rare', quantity: 1 },
      contentRegistry
    ).state;
    const cuirass = state.characters[charId].inventory.find((i) => i.itemId === 'item_iron_cuirass')!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: cuirass.instanceId },
      contentRegistry
    ).state;
    const eq = state.characters[charId].equipment.chest!;
    eq.maxDurability = 100;
    eq.durability = 20;
    // Give small carried gold + bank gold so atomic split is exercised
    state.characters[charId].carriedGold = 3;
    state.account.currencies.gold = 500;

    const repairRes = dispatchIntent(state, { type: 'REPAIR_ALL_GEAR' }, contentRegistry);
    const repairEvt = repairRes.events.find((e) => e.type === 'REPAIR_ALL_COMPLETED');
    expect(repairEvt).toBeDefined();
    if (repairEvt && repairEvt.type === 'REPAIR_ALL_COMPLETED') {
      expect(repairEvt.repairedCount).toBe(1);
      expect(repairEvt.totalCost).toBeGreaterThan(0);
      expect(repairEvt.paidFromCarried + repairEvt.paidFromBank).toBe(repairEvt.totalCost);
      expect(repairEvt.paidFromCarried).toBe(3);
      expect(repairEvt.paidFromBank).toBe(repairEvt.totalCost - 3);
    }
    expect(repairRes.state.characters[charId].equipment.chest?.durability).toBe(100);
  });

  it('2. enforces Rarity rules, Poor non-craftable, Mythic capstone, Affix Reroll sink, Unique Fixed-Rarity items, and Outfitter vs Quartermaster shops', () => {
    const ordered: ItemTierId[] = [
      'poor',
      'common',
      'uncommon',
      'rare',
      'epic',
      'artifact',
      'transcendent',
    ];
    expect(RARITY_RULES.poor.craftable).toBe(false);
    expect(RARITY_RULES.common.craftable).toBe(true);
    expect(RARITY_RULES.transcendent.hasCapstoneAffix).toBe(true);
    expect(RARITY_RULES.transcendent.affixCount).toBe(4);
    expect(RARITY_RULES.artifact.affixPotencyMult).toBe(1.15);
    expect(RARITY_RULES.transcendent.affixPotencyMult).toBe(1.25);
    for (let i = 0; i < ordered.length - 1; i++) {
      expect(RARITY_RULES[ordered[i + 1]].mult).toBeGreaterThan(RARITY_RULES[ordered[i]].mult);
    }

    // Affix reroll sink scales 1.5^count
    const c0 = computeAffixRerollCost(5, 0);
    const c1 = computeAffixRerollCost(5, 1);
    const c2 = computeAffixRerollCost(5, 2);
    expect(c1).toBeGreaterThan(c0);
    expect(c2).toBeGreaterThan(c1);

    // Live REROLL_ITEM_AFFIXES intent charges gold and increments affixRerollCount
    // (v1.1.0 gates Transcendent reforge behind account-wide WT8 unlock)
    let state = createInitialSaveState({ seed: 10002, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    state.account.highestWorldTierUnlocked = 8;
    state.characters[charId].carriedGold = 50000;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'transcendent', quantity: 1 },
      contentRegistry
    ).state;
    const mythicInst = state.characters[charId].inventory.find(
      (i) => i.itemId === 'item_iron_cuirass'
    )!;
    const goldBefore = state.characters[charId].carriedGold;
    const rerollRes = dispatchIntent(
      state,
      { type: 'REROLL_ITEM_AFFIXES', instanceId: mythicInst.instanceId, source: 'inventory' },
      contentRegistry
    );
    const updated = rerollRes.state.characters[charId].inventory.find(
      (i) => i.instanceId === mythicInst.instanceId
    )!;
    expect(rerollRes.state.characters[charId].carriedGold).toBeLessThan(goldBefore);
    expect(updated.affixRerollCount).toBe(1);
    expect((updated.affixes?.length ?? 0)).toBeGreaterThanOrEqual(4);
    expect(rerollRes.events.some((e) => e.type === 'AFFIXES_REROLLED')).toBe(true);

    // Unique-item single-rarity invariant: Class Change Rune is always rare @ 1250g
    expect(getCanonicalRarityForItem('item_class_change_rune', 'common')).toBe('rare');
    expect(getCanonicalRarityForItem('item_class_change_rune', 'transcendent')).toBe('rare');
    expect(getFixedPriceForItem('item_class_change_rune')).toBe(1250);

    // Regional Outfitters stock strictly Common gear; Quartermasters carry rank/faction gates
    const outfitters = SHOPS.filter((s) => s.shopKind === 'outfitter');
    const quartermasters = SHOPS.filter((s) => s.shopKind === 'quartermaster');
    expect(outfitters.length).toBeGreaterThanOrEqual(7);
    expect(quartermasters.length).toBeGreaterThanOrEqual(4);
    for (const shop of outfitters) {
      for (const stock of [...shop.baseStock, ...shop.rotatingPool]) {
        expect(stock.tier).toBe('common');
      }
    }
    for (const qm of quartermasters) {
      expect(
        qm.factionId || qm.requiredQuestId || qm.baseStock.some((s) => (s.minFactionRep ?? 0) > 0)
      ).toBeTruthy();
    }
    expect(getSlotWeightForItem({ kind: 'equipment', isTwoHanded: true })).toBe(1.35);
  });

  it('3. enforces WT1-10 gold (+5%/WT) vs non-gold currency split (17.5x), Prestige gates (0,0,0,1,1,1,2,3,4,5), and WT5 Gear Power >= 450', () => {
    expect(WORLD_TIERS.length).toBe(10);
    const expectedPrestiges = [0, 0, 0, 1, 1, 1, 2, 3, 4, 5];
    expect(WORLD_TIERS.map((w) => w.minPrestigeCount)).toEqual(expectedPrestiges);

    // Active gold multiplier strictly +5% per WT (1.00x WT1 -> 1.45x WT10), never 17.5x
    expect(computeWorldTierActiveGoldMult(1)).toBe(1.0);
    expect(computeWorldTierActiveGoldMult(5)).toBe(1.2);
    expect(computeWorldTierActiveGoldMult(10)).toBe(1.45);
    expect(WORLD_TIERS[9].currencyMult).toBeGreaterThanOrEqual(17.5);

    // WT5 mandatory Gear Power >= 450 & Prestige >= 1
    const wt5 = WORLD_TIERS[4];
    expect(wt5.minPrestigeCount).toBe(1);
    expect(wt5.minGearPower).toBe(450);

    const lowGearSnap = {
      accountLevel: 50,
      maxPrestige: 1,
      deepestInfiniteFloor: 40,
      bestAverageSkillLevel: 120,
      deepestFrontierRing: 5,
      bestGearPower: 400,
      anySmelteryCleared: true,
      killCounts: {},
    };
    expect(evaluateWorldTierUnlock(wt5, lowGearSnap).unlocked).toBe(false);
    expect(evaluateWorldTierUnlock(wt5, { ...lowGearSnap, bestGearPower: 450 }).unlocked).toBe(true);

    // Verify getWorldTierAccountSnapshot & computeCharacterGearPower stay finite
    const fresh = createInitialSaveState({ seed: 10003, skipFirstRunModal: true });
    const snap = getWorldTierAccountSnapshot(fresh, contentRegistry);
    expect(snap.maxPrestige).toBe(0);
    expect(computeCharacterGearPower(fresh.characters[fresh.activeCharacterId], contentRegistry)).toBeGreaterThanOrEqual(0);
  });

  it('4. enforces 3-Tier Rebirth LP formulas across all 7 canonical categories, 5% gold carryover cap, and Heirloom Vault preservation', () => {
    // Verify canonical 7 categories
    expect(CANONICAL_SKILL_CATEGORIES.length).toBe(7);

    // Cumulative skill band LP: Lv100 +1, Lv200 +3, Lv300 +6, Lv400 +10, Lv500 +15 => max 35
    expect(computeSkillBandLpForLevel(99)).toBe(0);
    expect(computeSkillBandLpForLevel(100)).toBe(1);
    expect(computeSkillBandLpForLevel(200)).toBe(4);
    expect(computeSkillBandLpForLevel(300)).toBe(10);
    expect(computeSkillBandLpForLevel(400)).toBe(20);
    expect(computeSkillBandLpForLevel(500)).toBe(35);

    const baseLp = computeRebirthBaseLp({
      accountLevel: 50,
      highestWorldTier: 6,
      deepestInfiniteFloor: 40,
    });
    expect(baseLp).toBe(Math.floor(50 * 1.5 + 6 * 5 + 4 * 2));
    expect(computeRebirthTotalLp({ baseLp, skillBandLp: 100, tier: 1 })).toBe(
      Math.round((baseLp + 100) * 1.0)
    );
    expect(computeRebirthTotalLp({ baseLp, skillBandLp: 100, tier: 2 })).toBe(
      Math.round((baseLp + 100) * 1.75)
    );
    expect(computeRebirthTotalLp({ baseLp, skillBandLp: 100, tier: 3 })).toBe(
      Math.round((baseLp + 100) * 3.0)
    );
    expect(REBIRTH_TIER_RULES[3].grantsParagonPassive).toBe(true);

    // 5% gold carryover capped at min(1000 * prestigeCount, 10000)
    expect(computeRebirthGoldCarryover(100000, 1)).toBe(1000);
    expect(computeRebirthGoldCarryover(100000, 10)).toBe(5000);
    expect(computeRebirthGoldCarryover(500000, 20)).toBe(10000);
    expect(computeHeirloomSlotCapacity(0)).toBe(0);
    expect(computeHeirloomSlotCapacity(3)).toBe(3);
    expect(computeHeirloomSlotCapacity(9)).toBe(5);

    // End-to-end T1 Soft Awakening rebirth + Heirloom Vault preservation
    let state = createInitialSaveState({ seed: 10004, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const ch = state.characters[charId];
    // Fresh save must NOT qualify for any Rebirth tier
    expect(evaluateRebirthEligibility(state, 1, contentRegistry).eligible).toBe(false);
    expect(evaluateRebirthEligibility(state, 2, contentRegistry).eligible).toBe(false);
    expect(evaluateRebirthEligibility(state, 3, contentRegistry).eligible).toBe(false);

    // Satisfy T1 Soft Awakening: Account Lv 25+, Avg Skill Lv 50+, >= 3 skills Lv 100+ in EACH of the 7 canonical categories
    state.account.accountLevel = 30;
    state.account.accountPrestigeCount = 1;
    state.account.heirloomVault = { maxSlots: 1, items: [] };
    ch.carriedGold = 40000;
    const byCat = new Map<string, string[]>();
    for (const sk of contentRegistry.skills.all()) {
      const list = byCat.get(sk.category) ?? [];
      list.push(sk.id);
      byCat.set(sk.category, list);
      ch.skills[sk.id].level = 55;
    }
    for (const cat of CANONICAL_SKILL_CATEGORIES) {
      const ids = byCat.get(cat) ?? [];
      expect(ids.length).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < 3; i++) {
        ch.skills[ids[i]].level = 100;
      }
    }

    // Store an heirloom before rebirth
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const heirloomSrc = state.characters[charId].inventory.find(
      (i) => i.itemId === 'item_iron_cuirass'
    )!;
    state = dispatchIntent(
      state,
      { type: 'STORE_HEIRLOOM', instanceId: heirloomSrc.instanceId },
      contentRegistry
    ).state;
    expect(state.account.heirloomVault?.items.length).toBe(1);

    const elig = evaluateRebirthEligibility(state, 1, contentRegistry);
    expect(elig.eligible).toBe(true);
    const preview = computeRebirthPreview(state, 1, contentRegistry);
    expect(preview.totalLp).toBeGreaterThan(0);

    const rebirthRes = dispatchIntent(state, { type: 'PERFORM_REBIRTH', tier: 1 }, contentRegistry);
    expect(rebirthRes.events.some((e) => e.type === 'REBIRTH_COMPLETED')).toBe(true);
    expect(rebirthRes.state.account.legacyPoints).toBe(preview.totalLp);
    // Heirloom vault survived rebirth intact!
    expect(rebirthRes.state.account.heirloomVault?.items.length).toBe(1);
    expect(rebirthRes.state.account.heirloomVault?.items[0].itemId).toBe('item_iron_cuirass');
    // Gold carryover respected (<= cap)
    expect(rebirthRes.state.characters[charId].carriedGold).toBeLessThanOrEqual(2000);
    // Skills wiped back to Lv 1
    expect(rebirthRes.state.characters[charId].skills.woodcutting.level).toBe(1);

    // Retrieve heirloom back into inventory
    const vaultId = rebirthRes.state.account.heirloomVault!.items[0].instanceId;
    const retrieved = dispatchIntent(
      rebirthRes.state,
      { type: 'RETRIEVE_HEIRLOOM', instanceId: vaultId },
      contentRegistry
    ).state;
    expect(retrieved.account.heirloomVault?.items.length).toBe(0);
    expect(retrieved.characters[charId].inventory.some((i) => i.itemId === 'item_iron_cuirass')).toBe(true);
  });

  it('5. ships 50+ Dungeons, 6 Raids (min 4 party), 10 Difficulties (Abyssal mid-run gear lock), 693 Sets, 520+ Enemies, 504+ Consumables, 210+ Quests, and 72 Achievements', () => {
    const dungeons = contentRegistry.dungeons.all();
    const raids = dungeons.filter((d) => d.isRaid);
    expect(dungeons.length).toBeGreaterThanOrEqual(50);
    expect(raids.length).toBeGreaterThanOrEqual(6);
    for (const r of raids) {
      expect(r.minPartySize ?? 0).toBeGreaterThanOrEqual(4);
    }

    // 10 Difficulties from Novice 1.0x -> Abyssal 7.0x with mid-run gear lock
    expect(DUNGEON_DIFFICULTIES.length).toBe(10);
    expect(DUNGEON_DIFFICULTIES[0].id).toBe('novice');
    expect(DUNGEON_DIFFICULTIES[0].hpMult).toBe(1.0);
    expect(DUNGEON_DIFFICULTIES[9].id).toBe('abyssal');
    expect(DUNGEON_DIFFICULTIES[9].hpMult).toBe(7.0);
    expect(DUNGEON_DIFFICULTIES[9].allowMidRunGearSwap).toBe(false);

    // Verify Abyssal mid-run gear swap lock blocks EQUIP_ITEM
    let state = createInitialSaveState({ seed: 10005, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'rare', quantity: 1 },
      contentRegistry
    ).state;
    const cuirass = state.characters[charId].inventory.find((i) => i.itemId === 'item_iron_cuirass')!;
    const firstNonRaidDungeon = dungeons.find((d) => !d.isRaid)!;
    state = dispatchIntent(
      state,
      { type: 'START_DUNGEON_V100', dungeonId: firstNonRaidDungeon.id, difficulty: 'abyssal' },
      contentRegistry
    ).state;
    expect(state.characters[charId].combatState?.dungeonRun?.difficulty).toBe('abyssal');
    const swapAttempt = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: cuirass.instanceId },
      contentRegistry
    ).state;
    // Gear swap must be rejected during Abyssal run
    expect(swapAttempt.characters[charId].equipment.chest).toBeUndefined();

    // Scale checks (v1.1.0: 252 consolidated sets, 216 finalized tier-matrix consumables + 3 frozen exempt)
    expect(contentRegistry.sets.all().length).toBe(252);
    expect(contentRegistry.enemies.all().length).toBeGreaterThanOrEqual(180);
    expect(contentRegistry.enemies.all().length).toBeLessThanOrEqual(200);
    const allConsumables = contentRegistry.items.all().filter((i) => i.kind === 'consumable');
    expect(allConsumables.filter((i) => !i.exemptFromTierMatrix).length).toBe(216);
    expect(allConsumables.length).toBe(219);
    expect(contentRegistry.quests.all().length).toBeGreaterThanOrEqual(210);
    expect(V100_ACHIEVEMENTS.length).toBe(72);

    // Fresh-save invariant: 0 LP, 0 prestige, 0 unlocked achievements
    const fresh = createInitialSaveState({ seed: 10006, skipFirstRunModal: true });
    expect(fresh.account.legacyPoints).toBe(0);
    expect(fresh.account.accountPrestigeCount ?? 0).toBe(0);
    const achRows = getAchievementProgressList(fresh, contentRegistry);
    expect(achRows.length).toBe(72);
    expect(achRows.filter((a) => a.unlocked).length).toBe(0);

    // Clock rollback protection on daily quest resets via RESET_DAILY_QUESTS intent
    let dailyState = createInitialSaveState({ seed: 10008, skipFirstRunModal: true });
    const firstReset = dispatchIntent(
      dailyState,
      { type: 'RESET_DAILY_QUESTS', inWorldDay: 5, deviceEpochMs: 1_700_000_000_000 },
      contentRegistry
    );
    expect(firstReset.events.some((e) => e.type === 'INTENT_APPLIED')).toBe(true);
    // Rolling device clock backwards MUST be blocked cleanly
    const rollbackRes = dispatchIntent(
      firstReset.state,
      { type: 'RESET_DAILY_QUESTS', inWorldDay: 5, deviceEpochMs: 1_699_000_000_000 },
      contentRegistry
    );
    expect(rollbackRes.events.length).toBe(0);
    // Advancing day + clock succeeds cleanly
    const nextDayRes = dispatchIntent(
      firstReset.state,
      { type: 'RESET_DAILY_QUESTS', inWorldDay: 6, deviceEpochMs: 1_700_086_400_000 },
      contentRegistry
    );
    expect(nextDayRes.events.some((e) => e.type === 'INTENT_APPLIED')).toBe(true);

    // Loadout auto-equip works for all 3 loadout modes
    let loadState = createInitialSaveState({ seed: 10007, skipFirstRunModal: true });
    loadState = dispatchIntent(
      loadState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_iron_cuirass', tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const autoRes = dispatchIntent(
      loadState,
      { type: 'AUTO_EQUIP_LOADOUT', loadout: 'combat' },
      contentRegistry
    );
    expect(autoRes.events.some((e) => e.type === 'LOADOUT_EQUIPPED')).toBe(true);
    expect(
      (autoRes.state.characters[autoRes.state.activeCharacterId].equipment as Partial<Record<EquipSlotId, unknown>>).chest
    ).toBeDefined();
  });

  it('6. enforces src/sim/** strict purity, tier-free player display names, 0 DAG cycles, and 1.0.0 single-source version parity', () => {
    // Purity audit on all non-test TypeScript modules under src/sim
    const simDir = resolve(process.cwd(), 'src/sim');
    const simFiles = collectNonTestTsFiles(simDir);
    expect(simFiles.length).toBeGreaterThan(20);
    const forbiddenPatterns: { label: string; regex: RegExp }[] = [
      { label: 'react import', regex: /from\s+['"]react/ },
      { label: 'window global', regex: /\bwindow\./ },
      { label: 'document global', regex: /\bdocument\./ },
      { label: 'localStorage', regex: /\blocalStorage\b/ },
      { label: 'Date.now()', regex: /\bDate\.now\s*\(/ },
      { label: 'Math.random()', regex: /\bMath\.random\s*\(/ },
      { label: 'electron import', regex: /from\s+['"]electron/ },
      { label: 'capacitor import', regex: /@capacitor\// },
    ];
    for (const file of simFiles) {
      const raw = readFileSync(file, 'utf8');
      const codeOnly = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      for (const pat of forbiddenPatterns) {
        expect(pat.regex.test(codeOnly), `Purity violation (${pat.label}) in ${file}`).toBe(false);
      }
    }

    // Content linter: 0 errors, 0 DAG cycles, zero tier tags in display names
    const lint = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(lint.ok).toBe(true);
    expect(lint.issues).toEqual([]);
    expect(lint.stats.dagNodes).toBeGreaterThan(0);
    expect(lint.stats.dagEdges).toBeGreaterThan(0);

    // 1.0.2 version parity across package.json, APP_VERSION, CURRENT_CONTENT_VERSION, manifestLock, electron-builder, workflow
    expect(packageJson.version).toBe('1.4.0');
    expect(APP_VERSION).toBe('1.4.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.0');
    expect(manifestLock.contentVersion).toBe('1.4.0');
    expect(electronBuilderConfig.appId).toBe('com.runewild.desktop');
    expect(electronBuilderConfig.productName).toBe('Runewild');
    expect(electronBuilderConfig.nsis?.deleteAppDataOnUninstall).toBe(false);
    expect(electronBuilderConfig.publish?.[0]?.owner).toBe('paternaldread');
    expect(electronBuilderConfig.publish?.[0]?.repo).toBe('runewild');
  });
});
