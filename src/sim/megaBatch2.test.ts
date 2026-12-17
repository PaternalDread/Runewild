import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { MAX_OFFLINE_TICKS } from './clock';
import { computeCombatDerivedStats } from './combat';
import { advanceState, dispatchIntent } from './engine';
import {
  computeShopBuyPrice,
  computeShopSellPrice,
  TOOL_BELT_SLOTS,
} from './inventory';
import {
  ALL_SKILL_MECHANIC_TYPES,
  computeCombatSpecializationBonuses,
  computeDeathMitigationFactor,
  computeExplorationAndSupportBonuses,
  computeTradeEconomyBonus,
  resolveAttentionCheck,
  resolveRiskBacklash,
} from './mechanics';
import { createSeedState } from './rng';
import { addItemToInventory } from './skills';
import { createInitialSaveState } from './stateFactory';
import type { ContentId, ItemInstance } from '../types/schema';

const EXPECTED_BATCH_2_SKILL_IDS: readonly ContentId[] = [
  // 24 Processing / Artisan
  'distilling', 'alchemy', 'glassblowing', 'pottery', 'masonry', 'gemcutting',
  'jewelrycrafting', 'enchanting', 'runecrafting', 'artificing', 'tinkering',
  'engineering', 'scribing', 'bookbinding', 'candle_making', 'soap_making',
  'perfumery', 'paper_making', 'printing', 'dyeing', 'locksmithing',
  'shipbuilding', 'ropemaking', 'wheelwrighting',
  // 18 Magic / Esoteric
  'arcana', 'divination', 'necromancy', 'summoning', 'conjuration',
  'elementalism', 'blood_magic', 'rune_mastery', 'wardcraft', 'ritualism',
  'astromancy', 'spirit_calling', 'druidism', 'shamanism', 'demonology',
  'chronomancy', 'scrying', 'hexcraft',
  // 20 Combat
  'melee', 'ranged', 'magic_combat', 'archery', 'crossbow', 'throwing',
  'dual_wield', 'shield', 'two_handed', 'unarmed', 'polearms', 'blades',
  'blunt', 'axes', 'combat_tactics', 'war_lore', 'wrestling', 'siege_weapons',
  'explosives', 'dueling',
  // 19 Rogue / Utility
  'stealth', 'lockpicking', 'pickpocketing', 'disarm_traps', 'tracking',
  'survival', 'camouflage', 'smuggling', 'negotiation', 'persuasion',
  'intimidation', 'bartering', 'appraisal', 'merchanting', 'forgery',
  'sleight_of_hand', 'disguise', 'escapology', 'espionage',
  // 25 Social / Civic / Knowledge
  'leadership', 'diplomacy', 'lore', 'history', 'religion', 'linguistics',
  'teaching', 'animal_handling', 'riding', 'sailing', 'navigation',
  'exploration', 'archaeology', 'excavation', 'research', 'scholarship',
  'inventing', 'cartography', 'philosophy', 'mathematics', 'physics',
  'biology', 'cryptography', 'economics', 'law',
  // 10 Support / Science
  'first_aid', 'medicine', 'anatomy', 'toxicology', 'botany',
  'zoology', 'geology', 'astronomy', 'surgery', 'veterinary',
];

describe('Post-MVP Mega-Batch 2 — Full 150-Skill Canonical Registry, Bespoke Hooks & 48h Perf', () => {
  it('registers exactly 150 unique canonical skills across all 7 categories with 0 lint issues and 0 DAG cycles', () => {
    const report = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);

    const allSkills = contentRegistry.skills.all();
    expect(allSkills.length).toBe(150);
    expect(new Set(allSkills.map((s) => s.id)).size).toBe(150);

    // Category distribution: 16 + 38 + 18 + 24 + 19 + 25 + 10 = 150
    expect(contentRegistry.skills.byCategory('gathering').length).toBe(16);
    expect(contentRegistry.skills.byCategory('processing').length).toBe(38);
    expect(contentRegistry.skills.byCategory('magic').length).toBe(18);
    expect(contentRegistry.skills.byCategory('combat').length).toBe(24);
    expect(contentRegistry.skills.byCategory('rogue').length).toBe(19);
    expect(contentRegistry.skills.byCategory('social').length).toBe(25);
    expect(contentRegistry.skills.byCategory('support').length).toBe(10);

    // Every single requested Batch 2 skill ID exists and has actions, masteries, milestones, passives & synergies
    expect(EXPECTED_BATCH_2_SKILL_IDS.length).toBe(116);
    for (const id of EXPECTED_BATCH_2_SKILL_IDS) {
      const sk = contentRegistry.skills.get(id);
      expect(sk, `Missing skill ${id}`).toBeDefined();
      expect(ALL_SKILL_MECHANIC_TYPES).toContain(sk!.mechanicType);
      const acts = contentRegistry.actions.bySkill(id);
      expect(acts.length, `Skill ${id} needs actions`).toBeGreaterThanOrEqual(2);
      for (const act of acts) {
        expect(act.durationTicks % 10).toBe(0);
        expect(act.durationTicks).toBeGreaterThanOrEqual(10);
        expect(contentRegistry.masteries.get(act.masteryId)).toBeDefined();
      }
      expect(sk!.milestoneIds.length).toBeGreaterThanOrEqual(2);
      expect(contentRegistry.passives.bySkill(id).length).toBeGreaterThanOrEqual(1);
      expect(sk!.synergyEdges.length).toBeGreaterThanOrEqual(1);
    }

    // All 150 skill IDs locked in id-manifest.lock.json (append-only)
    expect(SHIPPED_CONTENT_BUNDLE.idManifestLock.shippedIds.skills.length).toBe(150);
    expect(contentRegistry.stations.all().length).toBe(22);
    expect(TOOL_BELT_SLOTS.length).toBe(25);
  });

  it('executes Artisan multi-skill DAG chains and Artifact/Transcendent special crafts cleanly', () => {
    let state = createInitialSaveState({ seed: 20262, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.carriedGold = 1_000_000;

    for (const sk of contentRegistry.skills.all()) {
      char.skills[sk.id] = { level: 120, xp: 0 };
    }
    for (const st of contentRegistry.stations.all()) {
      state.account.workshopStations[st.id] = st.tiers.length;
    }

    // Equip Batch 2 iron tools for high-tier recipes
    const batch2Tools: ContentId[] = [
      'item_granite_mortar',
      'item_iron_blowpipe',
      'item_iron_trowel',
      'item_silver_loupe',
      'item_silver_quill',
      'item_iron_wrench',
      'item_silver_scalpel',
    ];
    for (const itemId of batch2Tools) {
      addItemToInventory(char.inventory, itemId, 1, contentRegistry);
    }
    for (const itemId of batch2Tools) {
      const inst = state.characters[charId].inventory.find((i) => i.itemId === itemId)!;
      state = dispatchIntent(state, { type: 'EQUIP_TOOL', instanceId: inst.instanceId }).state;
    }

    const activeChar = state.characters[charId];
    const seedMaterials: [ContentId, number][] = [
      ['item_barley_malt', 20],
      ['item_charcoal', 40],
      ['item_sandstone_block', 40],
      ['item_quartz_gem', 60],
      ['item_silver_ingot', 30],
      ['item_gold_ingot', 30],
      ['item_birch_log', 40],
      ['item_linen_fiber', 40],
      ['item_sage_leaf', 60],
      ['item_crimson_dye', 40],
      ['item_wolf_leather', 30],
      ['item_cut_emerald', 20],
      ['item_astral_runestone', 20],
    ];
    for (const [id, qty] of seedMaterials) {
      addItemToInventory(activeChar.inventory, id, qty, contentRegistry);
    }

    const craftAndCheck = (recipeId: ContentId, outItemId: ContentId, ticks = 200) => {
      const started = dispatchIntent(state, { type: 'START_CRAFTING_RECIPE', recipeId });
      expect(started.state.characters[charId].activeTask.kind).toBe('craft');
      const advanced = advanceState(started.state, ticks);
      state = dispatchIntent(advanced.state, { type: 'STOP_ACTIVE_TASK' }).state;
      const qty = state.characters[charId].inventory
        .filter((i) => i.itemId === outItemId)
        .reduce((s, i) => s + i.quantity, 0);
      expect(qty, `Recipe ${recipeId} should produce ${outItemId}`).toBeGreaterThanOrEqual(1);
    };

    // Chain A: Quarrying -> Glassblowing -> Distilling -> Alchemy
    craftAndCheck('rec_glass_blown_vial', 'item_glass_vial', 250);
    craftAndCheck('rec_distill_pure_spirit', 'item_pure_spirit', 250);
    craftAndCheck('rec_alch_arcane_solvent', 'item_arcane_solvent', 150);

    // Chain B: Gemcutting -> Jewelrycrafting -> Enchanting
    craftAndCheck('rec_gemcut_quartz', 'item_cut_quartz', 400);
    craftAndCheck('rec_jewel_silver_signet', 'item_silver_signet', 120);
    craftAndCheck('rec_enchant_arcane_essence', 'item_arcane_essence', 150);

    // Chain C: Paper Making -> Scribing -> Bookbinding
    craftAndCheck('rec_paper_wood_pulp', 'item_wood_pulp_paper', 300);
    craftAndCheck('rec_scribe_glyph_scroll', 'item_inked_glyph_scroll', 300);
    craftAndCheck('rec_bookbind_grimoire', 'item_bound_grimoire', 150);

    // High-Tier Artifact/Transcendent Special Craft (allowsHighTierCraft: true)
    const highTierRecipes = contentRegistry.recipes.all().filter((r) => r.allowsHighTierCraft);
    expect(highTierRecipes.length).toBeGreaterThanOrEqual(6);
    craftAndCheck('rec_jewel_worldgem_diadem', 'item_worldgem_diadem');
  });

  it('triggers deterministic Magic risk_backlash with HP/Mana drain & BACKLASH_TRIGGERED event without killing the player', () => {
    // Direct hook parity & level scaling
    const rngA = createSeedState(55501);
    const rngB = createSeedState(55501);
    let hitsA = 0;
    let hitsB = 0;
    for (let i = 0; i < 100; i++) {
      const a = resolveRiskBacklash(rngA, { backlashChance: 0.35, backlashDamageRatio: 0.08, manaBurnRatio: 0.15 }, 1);
      const b = resolveRiskBacklash(rngB, { backlashChance: 0.35, backlashDamageRatio: 0.08, manaBurnRatio: 0.15 }, 1);
      expect(a).toEqual(b);
      if (a.triggered) hitsA++;
      if (b.triggered) hitsB++;
    }
    expect(hitsA).toBe(hitsB);
    expect(hitsA).toBeGreaterThan(10);

    // Live simulation check with Blood Magic (consumes crafted reagents + risk_backlash)
    let state = createInitialSaveState({ seed: 55502, classId: 'mage', skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    addItemToInventory(state.characters[charId].inventory, 'item_glass_vial', 50, contentRegistry);
    addItemToInventory(state.characters[charId].inventory, 'item_crimson_dye', 50, contentRegistry);

    const started = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_blood_rite_vial',
    });
    const res = advanceState(started.state, 2000);
    const charAfter = res.state.characters[charId];
    expect(charAfter.skills.blood_magic.xp).toBeGreaterThan(0);
    expect(charAfter.hp).toBeGreaterThanOrEqual(1); // Backlash never kills outright
    const backlashEvents = res.events.filter((e) => e.type === 'BACKLASH_TRIGGERED');
    expect(backlashEvents.length).toBeGreaterThan(0);
  });

  it('runs Rogue attention-meter deterministically and upholds ironclad anti-arbitrage across Lv 200 trade skills', () => {
    const rng1 = createSeedState(8801);
    const rng2 = createSeedState(8801);
    let caught1 = 0;
    let caught2 = 0;
    for (let i = 0; i < 100; i++) {
      const a = resolveAttentionCheck(rng1, { attentionRiskChance: 0.25, attentionBonusYield: 1 }, 5);
      const b = resolveAttentionCheck(rng2, { attentionRiskChance: 0.25, attentionBonusYield: 1 }, 5);
      expect(a).toEqual(b);
      if (a.caught) caught1++;
      if (b.caught) caught2++;
    }
    expect(caught1).toBe(caught2);
    expect(caught1).toBeGreaterThan(5);

    // Anti-arbitrage check: even at Lv 200 across EVERY trade skill + Valeri race bonus
    const save = createInitialSaveState({ seed: 8802, raceId: 'valeri', skipFirstRunModal: true });
    const char = save.characters[save.activeCharacterId];
    for (const skId of [
      'appraisal',
      'bartering',
      'merchanting',
      'negotiation',
      'persuasion',
      'smuggling',
      'economics',
    ]) {
      char.skills[skId].level = 200;
    }

    const tradeBonus = computeTradeEconomyBonus(char);
    expect(tradeBonus.buyDiscountFrac).toBeGreaterThan(0);
    expect(tradeBonus.sellBonusFrac).toBeGreaterThan(0);
    expect(tradeBonus.buyDiscountFrac).toBeLessThanOrEqual(0.2);
    expect(tradeBonus.sellBonusFrac).toBeLessThanOrEqual(0.45);

    const shop = contentRegistry.shops.all()[0];
    expect(shop).toBeDefined();
    for (const entry of [...shop.baseStock, ...shop.rotatingPool]) {
      const buyPrice = computeShopBuyPrice(shop, entry, contentRegistry, char);
      const mockInst: ItemInstance = {
        instanceId: 'test_inst',
        itemId: entry.itemId,
        tier: entry.tier,
        quantity: 1,
      };
      const sellPrice = computeShopSellPrice(shop, mockInst, char, contentRegistry);
      expect(
        sellPrice,
        `Anti-arbitrage violated for ${entry.itemId} (${entry.tier}): sell=${sellPrice} >= buy=${buyPrice}`
      ).toBeLessThan(buyPrice);
    }
  });

  it('unlocks Social/Knowledge research nodes deterministically and wires Combat/Support scaling with Lv 1 parity', () => {
    // 1. Lv 1 parity: all Batch 2 combat/support/exploration/trade bonuses are 0 at Lv 1
    const freshSave = createInitialSaveState({ seed: 9901, skipFirstRunModal: true });
    const freshChar = freshSave.characters[freshSave.activeCharacterId];
    expect(computeTradeEconomyBonus(freshChar)).toEqual({ buyDiscountFrac: 0, sellBonusFrac: 0 });
    expect(computeDeathMitigationFactor(freshChar)).toBe(0);
    expect(computeCombatSpecializationBonuses(freshChar, 'sword', 'melee')).toEqual({
      damageMultPct: 0,
      accuracyPct: 0,
      evasionPct: 0,
      critChancePct: 0,
      critDamageMult: 0,
      blockPct: 0,
      armorBonus: 0,
      poisonResistPct: 0,
      sustainHpPer10Ticks: 0,
    });
    expect(computeExplorationAndSupportBonuses(freshChar)).toEqual({
      rareNodeBonusChance: 0,
      hazardReductionPct: 0,
      herbSeedYieldPct: 0,
      oreDiscoveryPct: 0,
      celestialXpPct: 0,
      companionPreservationPct: 0,
    });

    // 2. Leveling Combat Specializations & Support/Science skills grants real combat/mitigation benefits
    const baseCombatStats = computeCombatDerivedStats(freshChar, contentRegistry);
    freshChar.skills.blades.level = 50;
    freshChar.skills.melee.level = 50;
    freshChar.skills.anatomy.level = 50;
    freshChar.skills.toxicology.level = 50;
    freshChar.skills.first_aid.level = 50;
    freshChar.skills.medicine.level = 50;
    freshChar.skills.surgery.level = 50;
    freshChar.skills.navigation.level = 40;
    freshChar.skills.botany.level = 40;

    const boostedCombatStats = computeCombatDerivedStats(freshChar, contentRegistry);
    expect(boostedCombatStats.damageMultPct).toBeGreaterThan(baseCombatStats.damageMultPct);
    expect(boostedCombatStats.critChancePct).toBeGreaterThan(baseCombatStats.critChancePct);
    expect(boostedCombatStats.resistances.poison).toBeGreaterThan(baseCombatStats.resistances.poison);
    expect(computeDeathMitigationFactor(freshChar)).toBeGreaterThan(0.1);
    expect(computeExplorationAndSupportBonuses(freshChar).hazardReductionPct).toBeGreaterThan(0);
    expect(computeExplorationAndSupportBonuses(freshChar).herbSeedYieldPct).toBeGreaterThan(0);

    // 3. Social/Knowledge Research Unlock via engine ticks
    let resState = createInitialSaveState({ seed: 9902, skipFirstRunModal: true });
    resState = dispatchIntent(resState, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_research_hypotheses',
    }).state;
    const ran = advanceState(resState, 4000);
    const researchIds = ran.state.account.unlockedResearchIds ?? [];
    expect(researchIds.length).toBeGreaterThan(0);
    expect(ran.events.some((e) => e.type === 'RESEARCH_UNLOCKED')).toBe(true);
  });

  it('maintains tick-by-tick determinism and < 500ms 48h offline catch-up with all 150 skills loaded', () => {
    let state = createInitialSaveState({ seed: 48150, skipFirstRunModal: true });
    const charId = state.activeCharacterId;
    const char = state.characters[charId];
    char.unlockedPassiveSlotCount = 5;
    char.passiveSlots.forEach((s) => {
      s.unlocked = true;
    });

    // Level 5 diverse Batch 2 skills to unlock their passives
    for (const skId of ['stealth', 'dueling', 'anatomy', 'navigation', 'first_aid']) {
      char.skills[skId].level = 15;
    }

    // Active training: Exploration (Social/Knowledge with research discovery)
    state = dispatchIntent(state, {
      type: 'START_ACTIVE_TASK',
      kind: 'skill',
      targetId: 'act_explore_ridge_scout',
    }).state;

    // 5 concurrent Batch 2 passives (no input exhaustion so full 48h executes non-stop)
    const batch2Passives = [
      'pas_stealth',
      'pas_dueling',
      'pas_anatomy',
      'pas_navigation',
      'pas_first_aid',
    ];
    batch2Passives.forEach((passiveId, slotIndex) => {
      state = dispatchIntent(state, {
        type: 'ASSIGN_PASSIVE_SLOT',
        slotIndex,
        passiveId,
      }).state;
    });

    // Tick-by-tick vs batched determinism parity over 200 ticks
    let stepped = structuredClone(state);
    for (let i = 0; i < 200; i++) {
      stepped = advanceState(stepped, 1).state;
    }
    const batched = advanceState(state, 200).state;
    expect(stepped).toEqual(batched);

    // 48h offline catch-up performance benchmark (< 500ms budget)
    const t0 = performance.now();
    const offline = advanceState(state, MAX_OFFLINE_TICKS);
    const elapsedMs = performance.now() - t0;

    expect(offline.state.totalTicks).toBe(MAX_OFFLINE_TICKS);
    expect(offline.state.characters[charId].skills.exploration.level).toBeGreaterThan(20);
    expect(offline.state.characters[charId].skills.stealth.level).toBeGreaterThan(15);
    expect(offline.state.characters[charId].skills.dueling.level).toBeGreaterThan(15);
    expect(offline.state.characters[charId].skills.anatomy.level).toBeGreaterThan(15);
    expect(elapsedMs).toBeLessThan(500);
  });
});
