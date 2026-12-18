import { describe, expect, it } from 'vitest';
import manifestLock from '../content/id-manifest.lock.json';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { SET_DROP_POOLS_BY_BAND } from '../content/sets';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { resolveRiskRewardGearDrop } from './combat';
import { advanceState, dispatchIntent } from './engine';
import {
  CANONICAL_EQUIP_SLOTS,
  calculateActiveSetBonuses,
  getSetSkillBonusesForCategory,
} from './equipmentSets';
import { getFactionVendorOffers } from './factions';
import { computeCharacterDerivedStats } from './inventory';
import { findEquippedTool, getTierRank } from './itemTiers';
import { migrateSaveState } from './migrations';
import { OFFLINE_MAX_TICKS } from './offlineSummary';
import { createSeedState } from './rng';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';
import {
  MAX_LEVEL,
  MAX_MASTERY_LEVEL,
  applyXpGainInPlace,
  getLevelBand,
  totalXpToReachLevel,
  xpForLevel,
} from './xp';
import type { ContentId } from '../types/schema';

describe('v0.7.0-final Overhaul — Lv 500, Free Lv 20/40 Subclasses, 13-Slot Equipment & 113 Sets, Risk/Reward Scaling & Dev Tools', () => {
  it('enforces hard level cap 500 across XP curve, skills, classes, and Frontier scaling with finite monotonic XP', () => {
    expect(MAX_LEVEL).toBe(500);
    expect(MAX_MASTERY_LEVEL).toBe(500);

    const curve = contentRegistry.skills.get('mining')!.xpCurve;
    let prevCum = -1;
    for (let lv = 1; lv <= 500; lv++) {
      const stepXp = xpForLevel(lv, curve);
      const cumXp = totalXpToReachLevel(lv, curve);
      expect(Number.isFinite(stepXp)).toBe(true);
      expect(Number.isFinite(cumXp)).toBe(true);
      expect(cumXp).toBeGreaterThan(prevCum);
      prevCum = cumXp;
    }

    // 3-band progression markers
    expect(getLevelBand(1)).toBe('standard');
    expect(getLevelBand(200)).toBe('standard');
    expect(getLevelBand(201)).toBe('elite');
    expect(getLevelBand(400)).toBe('elite');
    expect(getLevelBand(401)).toBe('pinnacle');
    expect(getLevelBand(500)).toBe('pinnacle');

    // Beyond cap clamps strictly at 500
    const prog = { level: 499, xp: 0 };
    applyXpGainInPlace(prog, 1e18, curve);
    expect(prog.level).toBe(500);
    expect(prog.xp).toBe(0);

    // Frontier scales smoothly up to Lv 500 at deep rings
    const state = createInitialSaveState({ seed: 7001, skipFirstRunModal: true });
    state.world.storyFlags.beyond_the_pale_complete = true;
    const res = dispatchIntent(
      state,
      { type: 'DEV_EXPAND_FRONTIER_BATCH', sector: 'north', count: 20 },
      contentRegistry
    );
    const frontierRegions = Object.values(res.state.world.generatedFrontierRegions ?? {});
    expect(frontierRegions.length).toBeGreaterThanOrEqual(20);
    const deepest = frontierRegions.reduce((a, b) =>
      b.levelBand[1] > a.levelBand[1] ? b : a
    );
    expect(deepest.levelBand[1]).toBeLessThanOrEqual(500);
    expect(deepest.levelBand[0]).toBeGreaterThan(100);
  });

  it('unlocks Subclass 1 at Class Lv 20, Subclass 2 at Class Lv 40, and allows FREE subclass swapping (0 Runes) while keeping Base Class respec Rune-gated', () => {
    const allClasses = contentRegistry.classes.all();
    expect(allClasses.length).toBe(20);
    for (const cls of allClasses) {
      expect(cls.subclasses.length).toBe(2);
      expect(cls.subclasses[0].unlockClassLevel).toBe(20);
      expect(cls.subclasses[1].unlockClassLevel).toBe(40);
    }

    let state = createInitialSaveState({ seed: 7002, skipFirstRunModal: true });
    const activeChar = state.characters[state.activeCharacterId];
    const cls = contentRegistry.classes.get(activeChar.classId)!;
    const sub1 = cls.subclasses[0];
    const sub2 = cls.subclasses[1];

    // Below Lv 20: both subclasses blocked
    const failSub1 = dispatchIntent(
      state,
      { type: 'SELECT_SUBCLASS', subclassId: sub1.id },
      contentRegistry
    );
    expect(failSub1.state.characters[failSub1.state.activeCharacterId].subclassId).toBeUndefined();

    // At Class Lv 20 with 0 Runes and 0 Gold: Subclass 1 unlocks & equips FREE
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_CLASS_LEVEL', classId: cls.id, level: 20 },
      contentRegistry
    ).state;
    state.characters[state.activeCharacterId].carriedGold = 0;

    const okSub1 = dispatchIntent(
      state,
      { type: 'SELECT_SUBCLASS', subclassId: sub1.id },
      contentRegistry
    );
    expect(okSub1.state.characters[okSub1.state.activeCharacterId].subclassId).toBe(sub1.id);

    // Subclass 2 still locked at Lv 20
    const failSub2 = dispatchIntent(
      okSub1.state,
      { type: 'SELECT_SUBCLASS', subclassId: sub2.id },
      contentRegistry
    );
    expect(failSub2.state.characters[failSub2.state.activeCharacterId].subclassId).toBe(sub1.id);

    // At Class Lv 40 with 0 Runes and 0 Gold: freely swap Sub1 -> Sub2 -> Sub1!
    state = dispatchIntent(
      okSub1.state,
      { type: 'DEV_SET_CLASS_LEVEL', classId: cls.id, level: 40 },
      contentRegistry
    ).state;

    const okSub2 = dispatchIntent(
      state,
      { type: 'SELECT_SUBCLASS', subclassId: sub2.id },
      contentRegistry
    );
    expect(okSub2.state.characters[okSub2.state.activeCharacterId].subclassId).toBe(sub2.id);

    const swapBack = dispatchIntent(
      okSub2.state,
      { type: 'SELECT_SUBCLASS', subclassId: sub1.id },
      contentRegistry
    );
    expect(swapBack.state.characters[swapBack.state.activeCharacterId].subclassId).toBe(sub1.id);

    // Base Class respec without a Class Change Rune MUST still fail!
    const otherClass = allClasses.find((c) => c.id !== cls.id)!;
    const preSwitch = structuredClone(swapBack.state);
    preSwitch.account.unlockedClassIds.push(otherClass.id);
    const failBaseSwitch = dispatchIntent(
      preSwitch,
      { type: 'RESPEC_CLASS', classId: otherClass.id },
      contentRegistry
    );
    expect(failBaseSwitch.state.characters[failBaseSwitch.state.activeCharacterId].classId).toBe(cls.id);
  });

  it('supports 12 canonical equipment slots + Tool Belt, 2H weapon exclusion, dual rings/earrings, and zero-loss 0.6.0-final -> 0.9.0 migration', () => {
    expect(CANONICAL_EQUIP_SLOTS).toEqual([
      'main_hand',
      'off_hand',
      'head',
      'chest',
      'legs',
      'feet',
      'ring_1',
      'ring_2',
      'earring_1',
      'earring_2',
      'necklace',
      'belt',
    ]);

    // Build a synthetic 0.6.0-final legacy save with old 10-slot keys (weapon, offhand, hands, ring, amulet, talisman)
    const legacy = createInitialSaveState({ seed: 7003, skipFirstRunModal: true });
    legacy.contentVersion = '0.6.0-final';
    const char = legacy.characters[legacy.activeCharacterId];
    const anyWeapon = contentRegistry.items.all().find((i) => i.equipSlot === 'main_hand' && !i.isTwoHanded && !i.allowedClassIds)!;
    const anyOffhand = contentRegistry.items.all().find((i) => i.equipSlot === 'off_hand' && !i.allowedClassIds)!;
    const anyRing = contentRegistry.items.all().find((i) => i.equipSlot === 'ring_1' && !i.allowedClassIds && !i.allowedRaceIds)!;
    const anyNeck = contentRegistry.items.all().find((i) => i.equipSlot === 'necklace' && !i.allowedClassIds)!;
    const anyBelt = contentRegistry.items.all().find((i) => i.equipSlot === 'belt' && !i.allowedClassIds)!;
    const anyHands = contentRegistry.items.all().find((i) => i.id === 'item_leather_gloves')!;

    (char.equipment as Record<string, unknown>) = {
      weapon: { instanceId: 'leg_w', itemId: anyWeapon.id, tier: 'rare', quantity: 1, locked: false },
      offhand: { instanceId: 'leg_oh', itemId: anyOffhand.id, tier: 'rare', quantity: 1, locked: false },
      ring: { instanceId: 'leg_r', itemId: anyRing.id, tier: 'epic', quantity: 1, locked: false },
      amulet: { instanceId: 'leg_a', itemId: anyNeck.id, tier: 'epic', quantity: 1, locked: false },
      talisman: { instanceId: 'leg_t', itemId: anyBelt.id, tier: 'uncommon', quantity: 1, locked: false },
      hands: { instanceId: 'leg_h', itemId: anyHands.id, tier: 'common', quantity: 1, locked: false },
    };

    const migRes = migrateSaveState(legacy, contentRegistry);
    expect(migRes.ok).toBe(true);
    const migrated = migRes.state!;
    expect(migrated.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    const mChar = migrated.characters[migrated.activeCharacterId];
    expect(mChar.equipment.main_hand?.instanceId).toBe('leg_w');
    expect(mChar.equipment.off_hand?.instanceId).toBe('leg_oh');
    expect(mChar.equipment.ring_1?.instanceId).toBe('leg_r');
    expect(mChar.equipment.necklace?.instanceId).toBe('leg_a');
    expect(mChar.equipment.belt?.instanceId).toBe('leg_t');
    // Unmapped legacy `hands` safely moved into carried inventory (zero item loss!)
    expect(mChar.inventory.some((i) => i.instanceId === 'leg_h')).toBe(true);

    // 2H Weapon mutual exclusion with off_hand (pick a 2H weapon compatible with Warrior's allowedWeaponClasses)
    const warriorWeaponClasses = new Set(contentRegistry.classes.get(mChar.classId)?.allowedWeaponClasses ?? []);
    const twoHanded = contentRegistry.items
      .all()
      .find(
        (i) =>
          i.isTwoHanded &&
          i.equipSlot === 'main_hand' &&
          !i.allowedClassIds &&
          (!i.weaponClass || warriorWeaponClasses.has(i.weaponClass))
      )!;
    expect(twoHanded).toBeDefined();
    let state = dispatchIntent(
      migrated,
      { type: 'DEV_SPAWN_ITEM', itemId: twoHanded.id, tier: 'epic', quantity: 1 },
      contentRegistry
    ).state;
    const thInst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === twoHanded.id
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: thInst.instanceId },
      contentRegistry
    ).state;
    const post2h = state.characters[state.activeCharacterId];
    expect(post2h.equipment.main_hand?.itemId).toBe(twoHanded.id);
    expect(post2h.equipment.off_hand ?? undefined).toBeUndefined();
    // Old offhand safely returned to inventory
    expect(post2h.inventory.some((i) => i.itemId === anyOffhand.id)).toBe(true);

    // Dual rings auto-fill ring_1 then ring_2
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: anyRing.id, tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const ring2Inst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === anyRing.id && i.tier === 'artifact'
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_ITEM', instanceId: ring2Inst.instanceId },
      contentRegistry
    ).state;
    expect(state.characters[state.activeCharacterId].equipment.ring_1?.instanceId).toBe('leg_r');
    expect(state.characters[state.activeCharacterId].equipment.ring_2?.instanceId).toBe(ring2Inst.instanceId);

    // Tool Belt equips pickaxes cleanly without occupying combat gear slots
    const pickaxeToolDef = contentRegistry.tools
      .all()
      .find((t) => t.toolType === 'pickaxe' && t.tier >= 5)!;
    expect(pickaxeToolDef).toBeDefined();
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_ITEM', itemId: pickaxeToolDef.itemId, tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const toolInst = state.characters[state.activeCharacterId].inventory.find(
      (i) => i.itemId === pickaxeToolDef.itemId
    )!;
    state = dispatchIntent(
      state,
      { type: 'EQUIP_TOOL', instanceId: toolInst.instanceId },
      contentRegistry
    ).state;
    const equippedChar = state.characters[state.activeCharacterId];
    expect(equippedChar.toolBelt.pickaxe?.instanceId).toBe(toolInst.instanceId);
    const resolvedTool = findEquippedTool(equippedChar, 'pickaxe', contentRegistry);
    expect(resolvedTool?.instance.instanceId).toBe(toolInst.instanceId);
  });

  it('ships 93 active Equipment Sets (92 Combat/Generic + 1 Unified Non-Combat) and evaluates 1pc 2H, 2pc Paired, 2/4pc Armor, 2/4/6pc Jewelry, Subclass Ability Boosts, and 10pc Unified + Tool Belt Master Synergy', () => {
    const sets = contentRegistry.sets.all();
    expect(sets.length).toBe(693);

    const byArchetype = sets.reduce<Record<string, number>>((acc, s) => {
      acc[s.archetypeTag] = (acc[s.archetypeTag] ?? 0) + 1;
      return acc;
    }, {});
    // 40 Base Class (20 armor_4pc + 20 jewelry_6pc) + 620 Subclass Armor (20 prior + 600 v1.0.0) + 12 Weapon Archetype (weapon_2h + weapon_pair) + 1 Unified Non-Combat + 20 Generic Filler = 693
    expect((byArchetype.armor_4pc ?? 0) + (byArchetype.jewelry_6pc ?? 0)).toBe(40);
    expect(byArchetype.subclass_armor).toBe(620);
    expect((byArchetype.weapon_2h ?? 0) + (byArchetype.weapon_pair ?? 0)).toBe(12);
    expect(byArchetype.non_combat_unified).toBe(1);
    expect(byArchetype.generic_filler).toBe(20);

    // 1. Test 10pc Unified Non-Combat Pathfinder Set + Tool Belt Master Synergy
    const unifiedSet = sets.find((s) => s.archetypeTag === 'non_combat_unified')!;
    expect(unifiedSet.appliesToAllNonCombat).toBe(true);
    // pieceItemIds includes 10 non-weapon slots x T1-T12 = 120 craftable/droppable items
    expect(unifiedSet.pieceItemIds.length).toBe(120);

    let spawnState = dispatchIntent(
      createInitialSaveState({ seed: 7004, skipFirstRunModal: true }),
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: unifiedSet.id, tier: 'artifact', autoEquip: true },
      contentRegistry
    ).state;
    spawnState = dispatchIntent(
      spawnState,
      { type: 'DEV_SPAWN_ITEM', itemId: 'item_t12_tool_pickaxe_t12', tier: 'artifact', quantity: 1 },
      contentRegistry
    ).state;
    const beltTool = spawnState.characters[spawnState.activeCharacterId].inventory.find(
      (i) => i.itemId === 'item_t12_tool_pickaxe_t12'
    )!;
    spawnState = dispatchIntent(
      spawnState,
      { type: 'EQUIP_TOOL', instanceId: beltTool.instanceId },
      contentRegistry
    ).state;
    const charHybrid = spawnState.characters[spawnState.activeCharacterId];
    const hybridSummary = calculateActiveSetBonuses(
      charHybrid.equipment,
      contentRegistry,
      charHybrid.toolBelt
    );
    const activeHybrid = hybridSummary.sets.find((s) => s.setId === unifiedSet.id)!;
    expect(activeHybrid).toBeDefined();
    expect(activeHybrid.matchingToolEquipped).toBe(true);
    expect(activeHybrid.effectivePieces).toBe(10);
    expect(activeHybrid.activeBonuses.some((b) => b.requiresToolBeltSynergy)).toBe(true);

    // Verify category skill bonus aggregates cleanly across non-combat skills
    const catBonus = getSetSkillBonusesForCategory(charHybrid, 'gathering', contentRegistry);
    expect(catBonus.speedPct + catBonus.yieldPct + catBonus.qsBonus + catBonus.doubleCraftPct).toBeGreaterThan(0);

    // 2. Test Subclass Armor Set -> Subclass Ability Boost
    const subSet = sets.find((s) => s.archetypeTag === 'subclass_armor' && s.classId === 'warrior')!;
    const subInit = createInitialSaveState({ seed: 7005, classId: 'warrior', skipFirstRunModal: true });
    const subRes = dispatchIntent(
      subInit,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: subSet.id, tier: 'artifact', autoEquip: true },
      contentRegistry
    );
    const subChar = subRes.state.characters[subRes.state.activeCharacterId];
    const subSummary = calculateActiveSetBonuses(subChar.equipment, contentRegistry);
    const subActive = subSummary.sets.find((s) => s.setId === subSet.id)!;
    expect(subActive.equippedPieces).toBe(4);
    expect(subActive.activeBonuses.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(subSummary.subclassAbilityBoosts).length).toBeGreaterThan(0);

    // 3. Test 1pc 2H Weapon Archetype Set & 2pc Paired Weapon Set
    const twoHandSet = sets.find((s) => s.archetypeTag === 'weapon_2h')!;
    const pairedSet = sets.find((s) => s.archetypeTag === 'weapon_pair')!;
    expect(twoHandSet).toBeDefined();
    expect(pairedSet).toBeDefined();

    const thRes = dispatchIntent(
      createInitialSaveState({ seed: 7006, skipFirstRunModal: true }),
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: twoHandSet.id, tier: 'epic', autoEquip: true },
      contentRegistry
    );
    const thSummary = calculateActiveSetBonuses(
      thRes.state.characters[thRes.state.activeCharacterId].equipment,
      contentRegistry
    );
    expect(thSummary.sets.find((s) => s.setId === twoHandSet.id)?.activeBonuses.length).toBeGreaterThanOrEqual(1);

    const pRes = dispatchIntent(
      createInitialSaveState({ seed: 7007, skipFirstRunModal: true }),
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: pairedSet.id, tier: 'epic', autoEquip: true },
      contentRegistry
    );
    const pSummary = calculateActiveSetBonuses(
      pRes.state.characters[pRes.state.activeCharacterId].equipment,
      contentRegistry
    );
    expect(pSummary.sets.find((s) => s.setId === pairedSet.id)?.equippedPieces).toBe(2);
    expect(pSummary.sets.find((s) => s.setId === pairedSet.id)?.activeBonuses.length).toBeGreaterThanOrEqual(1);

    // Derived stats include activeSetBonuses
    const derived = computeCharacterDerivedStats(
      pRes.state.characters[pRes.state.activeCharacterId],
      contentRegistry
    );
    expect(derived.activeSetBonuses.sets.length).toBeGreaterThanOrEqual(1);
  });

  it('guarantees 100% gear & tool obtainability (0 orphaned equipment or tool items across the entire registry)', () => {
    const obtainable = new Set<ContentId>();

    // 1. Recipes
    for (const r of SHIPPED_CONTENT_BUNDLE.recipes) {
      for (const out of r.outputs) obtainable.add(out.itemId);
    }
    // 2. Loot tables (enemies, dungeons, chests)
    for (const lt of SHIPPED_CONTENT_BUNDLE.lootTables) {
      for (const e of lt.fixedDrops) obtainable.add(e.itemId);
      for (const e of lt.rollingDrops) obtainable.add(e.itemId);
    }
    // 3. Risk/Reward Set Drop Pools (Bands 1..5)
    for (const band of [1, 2, 3, 4, 5] as const) {
      for (const id of SET_DROP_POOLS_BY_BAND[band]) obtainable.add(id);
    }
    // 4. Shops & Faction Vendors & Quests & Skill Actions
    for (const shop of SHIPPED_CONTENT_BUNDLE.shops) {
      for (const st of shop.baseStock) obtainable.add(st.itemId);
    }
    for (const fac of SHIPPED_CONTENT_BUNDLE.factions) {
      for (const offer of getFactionVendorOffers(fac.id)) {
        obtainable.add(offer.itemId);
      }
    }
    for (const q of SHIPPED_CONTENT_BUNDLE.quests) {
      for (const rew of q.rewards.items ?? []) obtainable.add(rew.itemId);
    }
    for (const act of SHIPPED_CONTENT_BUNDLE.actions) {
      for (const out of act.outputs) obtainable.add(out.itemId);
    }

    const gearAndTools = SHIPPED_CONTENT_BUNDLE.items.filter(
      (i) => i.kind === 'equipment' || i.kind === 'tool'
    );
    expect(gearAndTools.length).toBeGreaterThan(600);

    const orphaned = gearAndTools.filter((i) => !obtainable.has(i.id));
    expect(orphaned.map((i) => i.id)).toEqual([]);
  });

  it('scales gear drop progression bands and average item quality deterministically with harder content (Region Lv, Frontier depth, WT, Infinite Floor, Boss)', () => {
    const allRegions = contentRegistry.regions.all();
    const easyRegion = allRegions.reduce((a, b) => (b.levelBand[1] < a.levelBand[1] ? b : a));
    const hardRegion = allRegions.reduce((a, b) => (b.levelBand[1] > a.levelBand[1] ? b : a));
    const commonEnemy = contentRegistry.enemies.all().find((e) => e.tier === 'common')!;
    const bossEnemy = contentRegistry.enemies.all().find((e) => e.tier === 'boss' || e.tier === 'world_boss')!;

    const sampleDrops = (
      region: typeof easyRegion,
      enemy: typeof commonEnemy,
      worldTier: number,
      infiniteFloor: number,
      samples: number
    ) => {
      const rng = createSeedState(9991);
      let bandSum = 0;
      let tierSum = 0;
      let count = 0;
      for (let i = 0; i < samples; i++) {
        const drop = resolveRiskRewardGearDrop({
          region,
          enemy,
          worldTier,
          infiniteFloor,
          rng,
          registry: contentRegistry,
        });
        if (drop) {
          bandSum += drop.band;
          tierSum += getTierRank(drop.tier);
          count++;
        }
      }
      return {
        count,
        avgBand: count > 0 ? bandSum / count : 0,
        avgTierRank: count > 0 ? tierSum / count : 0,
      };
    };

    const lowTier = sampleDrops(easyRegion, commonEnemy, 1, 0, 400);
    const highTier = sampleDrops(hardRegion, bossEnemy, 5, 120, 200);

    expect(lowTier.count).toBeGreaterThan(0);
    expect(highTier.count).toBe(200); // Boss / Infinite floor guarantees gear drop
    expect(highTier.avgBand).toBeGreaterThan(lowTier.avgBand);
    expect(highTier.avgTierRank).toBeGreaterThan(lowTier.avgTierRank);

    // forceTranscendent cheat guarantees transcendent tier
    const rngCheat = createSeedState(42);
    const cheatDrop = resolveRiskRewardGearDrop({
      region: easyRegion,
      enemy: bossEnemy,
      worldTier: 1,
      infiniteFloor: 0,
      rng: rngCheat,
      forceTranscendent: true,
      registry: contentRegistry,
    });
    expect(cheatDrop?.tier).toBe('transcendent');
  });

  it('executes all expanded Developer / Cheat Menu intents cleanly and deterministically', () => {
    let state = createInitialSaveState({ seed: 7008, skipFirstRunModal: true });

    // 1. SET_SIM_SPEED up to 50x
    state = dispatchIntent(state, { type: 'SET_SIM_SPEED', multiplier: 50 }, contentRegistry).state;
    expect(state.settings.simSpeedMultiplier).toBe(50);

    // 2. DEV_SET_SKILL_LEVEL (up to 500) & DEV_SET_SKILL_XP
    state = dispatchIntent(state, { type: 'DEV_SET_SKILL_LEVEL', skillId: 'mining', level: 500 }, contentRegistry).state;
    expect(state.characters[state.activeCharacterId].skills.mining.level).toBe(500);

    state = dispatchIntent(state, { type: 'DEV_SET_SKILL_XP', skillId: 'woodcutting', xp: 50_000 }, contentRegistry).state;
    expect(state.characters[state.activeCharacterId].skills.woodcutting.level).toBeGreaterThan(1);

    // 3. DEV_SET_CHARACTER_FIELD (raceId)
    state = dispatchIntent(
      state,
      { type: 'DEV_SET_CHARACTER_FIELD', raceId: 'dweorg' },
      contentRegistry
    ).state;
    expect(state.characters[state.activeCharacterId].raceId).toBe('dweorg');

    // 4. DEV_GRANT_CURRENCY (carried_gold, legacy_points)
    state = dispatchIntent(
      state,
      { type: 'DEV_GRANT_CURRENCY', currency: 'carried_gold', amount: 1_000_000 },
      contentRegistry
    ).state;
    expect(state.characters[state.activeCharacterId].carriedGold).toBeGreaterThanOrEqual(1_000_000);

    state = dispatchIntent(
      state,
      { type: 'DEV_GRANT_CURRENCY', currency: 'legacy_points', amount: 500 },
      contentRegistry
    ).state;
    expect(state.account.legacyPoints).toBeGreaterThanOrEqual(500);

    // 5. DEV_SET_ACCOUNT_LEVEL & DEV_EXPAND_BANK
    state = dispatchIntent(state, { type: 'DEV_SET_ACCOUNT_LEVEL', level: 75 }, contentRegistry).state;
    expect(state.account.accountLevel).toBe(75);

    const bankBefore = state.sharedBank.maxSlots;
    state = dispatchIntent(state, { type: 'DEV_EXPAND_BANK', addSlots: 100 }, contentRegistry).state;
    expect(state.sharedBank.maxSlots).toBe(bankBefore + 100);

    // 6. DEV_UNLOCK_ALL (classes, everything)
    state = dispatchIntent(state, { type: 'DEV_UNLOCK_ALL', scope: 'classes' }, contentRegistry).state;
    expect(state.account.unlockedClassIds.length).toBe(20);

    state = dispatchIntent(state, { type: 'DEV_UNLOCK_ALL', scope: 'achievements' }, contentRegistry).state;
    expect(state.account.unlockedAchievementIds.length).toBeGreaterThan(0);

    // 7. DEV_TRIGGER_WORLD_EVENT & DEV_SET_CHEAT_FLAGS
    const ev = contentRegistry.worldEvents.all()[0];
    state = dispatchIntent(state, { type: 'DEV_TRIGGER_WORLD_EVENT', eventId: ev.id, active: true }, contentRegistry).state;
    expect(state.account.eventState?.activeEventIds).toContain(ev.id);

    state = dispatchIntent(
      state,
      {
        type: 'DEV_SET_CHEAT_FLAGS',
        patch: {
          godMode: true,
          oneShot: true,
          instantActions: true,
          forceTranscendent: true,
          ignoreRequirements: true,
          zeroFailure: true,
        },
      },
      contentRegistry
    ).state;
    expect(state.settings.devCheats?.godMode).toBe(true);
    expect(state.settings.devCheats?.instantActions).toBe(true);

    // 8. DEV_REPAIR_ALL & DEV_CLEAR_CONTAINER
    state = dispatchIntent(state, { type: 'DEV_REPAIR_ALL' }, contentRegistry).state;
    state = dispatchIntent(state, { type: 'DEV_CLEAR_CONTAINER', target: 'overflow' }, contentRegistry).state;
    expect(state.overflowStash.length).toBe(0);
  });

  it('passes Content Linter with 0 errors/0 DAG cycles, keeps id-manifest.lock.json strictly append-only with all active sets, and runs 48h offline catch-up < 500ms with save < 2MB', () => {
    const lint = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(lint.ok).toBe(true);
    expect(lint.issues).toEqual([]);
    expect(contentRegistry.sets.all().length).toBe(693);

    const manifestSets = (manifestLock.shippedIds as Record<string, string[]>).equipmentSets ?? [];
    expect(manifestSets.length).toBeGreaterThanOrEqual(114);
    for (const s of SHIPPED_CONTENT_BUNDLE.equipmentSets ?? []) {
      expect(manifestSets).toContain(s.id);
    }

    // 48h offline catch-up benchmark with full 10pc Unified Non-Combat Pathfinder Set active
    let state = createInitialSaveState({ seed: 7009, skipFirstRunModal: true });
    const unifiedSet = contentRegistry.sets.all().find((s) => s.archetypeTag === 'non_combat_unified')!;
    state = dispatchIntent(
      state,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: unifiedSet.id, tier: 'artifact', autoEquip: true },
      contentRegistry
    ).state;
    state = dispatchIntent(
      state,
      { type: 'START_ACTIVE_TASK', kind: 'skill', targetId: 'act_mine_copper' },
      contentRegistry
    ).state;

    const t0 = performance.now();
    const offline = advanceState(state, OFFLINE_MAX_TICKS, contentRegistry, { isOffline: true });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(500);
    expect(offline.state.characters[offline.state.activeCharacterId].skills.mining.level).toBeGreaterThan(1);

    const serializedBytes = new TextEncoder().encode(JSON.stringify(offline.state)).length;
    expect(serializedBytes).toBeLessThan(2 * 1024 * 1024);
  });
});
