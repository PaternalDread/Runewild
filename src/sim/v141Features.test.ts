import { describe, expect, it } from 'vitest';
import { shouldAllowSfxForSettings } from '../audio/soundEngine';
import { parseImportedSaveContent, serializeSaveFileEnvelope } from '../persistence/fileSave';
import { contentRegistry } from '../registry/contentRegistry';
import {
  advanceCombatInPlace,
  applyOnKillResourcePulseInPlace,
  computeCombatDerivedStats,
  computeGuardRatingMitigation,
  computeLeechPerHit,
  computeLevelDeltaAttenuation,
  computeWorldTierEnemyMitigationMult,
  startCombatOnDraft,
} from './combat';
import {
  createEncounterMeter,
  recordEncounterDamage,
  recordEncounterHealing,
  summarizeEncounterMeter,
  tickEncounterMeter,
} from './encounterMeter';
import { dispatchIntent } from './engine';
import {
  applySoftCapDiminishingReturns,
  calculateActiveSetBonuses,
} from './equipmentSets';
import { generateFrontierRegion, resolveFrontierCombatPool } from './frontier';
import { exportSaveToString, migrateSaveState } from './migrations';
import { advanceStateChunkedAsync } from './offlineChunker';
import { getAbilityRoleTags } from './partyCombos';
import { MAX_SLOTTED_ABILITIES } from './raceClass';
import { createInitialSaveState } from './stateFactory';
import {
  TALENT_ACTIVE_ABILITY_SLOT_CAP,
  allocateTalentPointOnDraft,
  computeTalentCombatResourcePerks,
  getClassTalentTrees,
} from './talents';
import type { EquipSlotId, ItemInstance, SimEvent } from '../types/schema';

describe('Runewild v1.4.1 — 8 Ability Slots, DPS Meter, Frontier Combat, Balance & Guards', () => {
  it('enforces 8 active ability slots, idempotent 4->8 save/preset/Blueprint migration, and Flex compatibility', () => {
    expect(MAX_SLOTTED_ABILITIES).toBe(8);
    expect(TALENT_ACTIVE_ABILITY_SLOT_CAP).toBe(8);

    const legacy = createInitialSaveState({ seed: 14101, skipFirstRunModal: true });
    const ch = legacy.characters[legacy.activeCharacterId];
    // Simulate a pre-v1.4.1 4-slot save, preset, and Rebirth Blueprint
    ch.slottedAbilityIds = ch.slottedAbilityIds.slice(0, 4);
    legacy.account.partyPresets = [
      {
        id: 'preset_legacy_4',
        name: 'Legacy 4-Slot',
        templateTag: 'custom',
        leaderId: ch.id,
        memberIds: [],
        mode: 'combat',
        roles: { [ch.id]: 'dps' },
        lootPolicy: 'leader_bag',
        requireReadyCheck: false,
        autoFollowLeader: true,
        memberSnapshots: {
          [ch.id]: {
            role: 'dps',
            activeDomain: 'combat',
            combatSlotItemIds: {},
            lifeskillSlotItemIds: {},
            toolSlotItemIds: {},
            slottedAbilityIds: ch.slottedAbilityIds.slice(0, 4),
            flexAbilityId: null,
          },
        },
      },
    ];
    legacy.account.rebirthAccountBlueprint = {
      label: 'Legacy Blueprint',
      savedAtTick: 0,
      partyPresets: [],
      characterLoadouts: {
        [ch.id]: {
          activeDomain: 'combat',
          combatSlotItemIds: {},
          lifeskillSlotItemIds: {},
          toolSlotItemIds: {},
          slottedAbilityIds: ch.slottedAbilityIds.slice(0, 4),
        },
      },
    };

    const migratedOnce = migrateSaveState(legacy, contentRegistry).state!;
    const migratedTwice = migrateSaveState(migratedOnce, contentRegistry).state!;
    const ch1 = migratedOnce.characters[migratedOnce.activeCharacterId];
    expect(ch1.slottedAbilityIds).toHaveLength(8);
    expect(migratedOnce.account.partyPresets?.[0]?.memberSnapshots?.[ch.id]?.slottedAbilityIds).toHaveLength(8);
    expect(migratedOnce.account.rebirthAccountBlueprint?.characterLoadouts[ch.id]?.slottedAbilityIds).toHaveLength(8);
    expect(migratedTwice.characters[migratedTwice.activeCharacterId].slottedAbilityIds).toEqual(
      ch1.slottedAbilityIds
    );

    // Slot a valid character ability into slot 7 (index 7) and verify Flex rejects duplicates across all 8 slots
    const clsDef = contentRegistry.classes.get(ch1.classId)!;
    const raceSig = contentRegistry.races.get(ch1.raceId)!.signatureAbilityId;
    const classOrRaceAb =
      clsDef.coreAbilityIds.find((id) => !ch1.slottedAbilityIds.includes(id)) ??
      (ch1.slottedAbilityIds.includes(raceSig) ? clsDef.coreAbilityIds[0] : raceSig);
    migratedOnce.account.highestWorldTierUnlocked = 2;
    ch1.classLevels[ch1.classId] = {
      level: 50,
      xp: 0,
    };
    const slotted = dispatchIntent(
      migratedOnce,
      { type: 'SET_SLOTTED_ABILITY', slotIndex: 7, abilityId: classOrRaceAb },
      contentRegistry
    ).state;
    expect(slotted.characters[slotted.activeCharacterId].slottedAbilityIds[7]).toBe(classOrRaceAb);

    const dupCandidate = clsDef.coreAbilityIds[0];
    const flexDup = dispatchIntent(
      slotted,
      { type: 'SET_FLEX_ABILITY', abilityId: dupCandidate },
      contentRegistry
    ).state;
    expect(flexDup.characters[flexDup.activeCharacterId].flexAbilityId ?? null).toBeNull();
  });

  it('tags all shipped abilities deterministically using v1.4.1 role taxonomy and provides 20 unique skills per class', () => {
    const valid = new Set(['Primer', 'Detonator', 'Interrupt', 'Cleanse', 'Ward', 'Block', 'Sustain']);
    const validHints = new Set(['burst', 'aoe', 'dispel', 'sustain', 'interrupt', 'utility']);
    const seen = new Set<string>();
    for (const ab of contentRegistry.abilities.all()) {
      const tags = getAbilityRoleTags(ab);
      expect(Array.isArray(tags)).toBe(true);
      for (const t of tags) {
        expect(valid.has(t)).toBe(true);
        seen.add(t);
      }
      if (ab.aiRoleHint) {
        expect(validHints.has(ab.aiRoleHint)).toBe(true);
      }
    }
    expect(seen.has('Primer')).toBe(true);
    expect(seen.has('Detonator')).toBe(true);
    expect(seen.has('Interrupt')).toBe(true);
    expect(seen.has('Cleanse')).toBe(true);
    expect(seen.has('Ward')).toBe(true);
    expect(seen.has('Sustain')).toBe(true);

    // Every single one of the 20 classes must have exactly 20 distinct, non-duplicate abilities
    expect(contentRegistry.classes.all()).toHaveLength(20);
    for (const cls of contentRegistry.classes.all()) {
      const kitIds = [...cls.coreAbilityIds, ...cls.subclasses.flatMap((s) => s.abilityIds)];
      const uniqueIds = new Set(kitIds);
      expect(kitIds.length, `${cls.id} kit length`).toBe(20);
      expect(uniqueIds.size, `${cls.id} unique count`).toBe(20);

      const seenNames = new Set<string>();
      const seenSigs = new Set<string>();
      for (const abId of uniqueIds) {
        const ab = contentRegistry.abilities.get(abId);
        expect(ab, `missing ${abId}`).toBeDefined();
        const tags = getAbilityRoleTags(ab!);
        expect(tags.length, `${abId} should have >=1 role tag`).toBeGreaterThanOrEqual(1);
        const name = contentRegistry.strings.t(ab!.nameKey);
        expect(seenNames.has(name), `duplicate name ${name} in ${cls.id}`).toBe(false);
        seenNames.add(name);
        const sig = [
          ab!.targeting,
          ab!.damageType ?? 'none',
          ab!.damageCoeff,
          ab!.healCoeff ?? 0,
          ab!.appliesStatus?.[0]?.statusId ?? 'none',
          ab!.cooldownTicks,
        ].join('|');
        expect(seenSigs.has(sig), `duplicate effect sig ${sig} in ${cls.id}`).toBe(false);
        seenSigs.add(sig);
      }
    }

    // Verify save/load + Rebirth Blueprint round-trip parity with newly added skills in an 8-slot bar
    const state = createInitialSaveState({
      seed: 14109,
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const ch = state.characters[state.activeCharacterId];
    ch.classLevels.mage = { level: 90, xp: 0 };
    ch.slottedAbilityIds = [
      'ab_mage_frost_lance',
      'ab_mage_astral_comet',
      'ab_mage_glacier_burst',
      'ab_mage_spell_snare',
      'ab_mage_aether_purge',
      'ab_mage_prismatic_shell',
      'ab_mage_starwell_siphon',
      'ab_mage_zenith_flare',
    ];
    state.account.rebirthAccountBlueprint = {
      label: '20-Skill Parity',
      savedAtTick: state.totalTicks,
      partyPresets: [],
      characterLoadouts: {
        [ch.id]: {
          activeDomain: 'combat',
          combatSlotItemIds: {},
          lifeskillSlotItemIds: {},
          toolSlotItemIds: {},
          slottedAbilityIds: [...ch.slottedAbilityIds],
        },
      },
    };
    const encoded = exportSaveToString(state);
    const decoded = parseImportedSaveContent(encoded, contentRegistry);
    expect(decoded.ok).toBe(true);
    expect(decoded.state?.characters[ch.id].slottedAbilityIds).toEqual(ch.slottedAbilityIds);
    expect(
      decoded.state?.account.rebirthAccountBlueprint?.characterLoadouts[ch.id]?.slottedAbilityIds
    ).toEqual(ch.slottedAbilityIds);
  });

  it('attributes encounter DPS meter damage/healing/casts across all 8 heroes and never defaults idle heroes to 100% uptime', () => {
    const meter = createEncounterMeter('raid', 'Test 8-Hero Encounter', 0);
    const participants = Array.from({ length: 8 }, (_, idx) => ({
      characterId: `hero_${idx}`,
      name: `Hero ${idx + 1}`,
      role: (idx === 0 ? 'tank' : idx === 1 ? 'healer' : 'dps') as 'tank' | 'healer' | 'dps',
      alive: idx < 7,
      primaryResourceRatio: idx === 2 ? 1.0 : 0.4,
    }));

    tickEncounterMeter(meter, participants, 100);
    for (let i = 0; i < 7; i++) {
      if (i === 1) {
        recordEncounterHealing(meter, `hero_${i}`, `Hero ${i + 1}`, 'healer', 2400, 'ab_cleric_mend');
      } else {
        recordEncounterDamage(
          meter,
          `hero_${i}`,
          `Hero ${i + 1}`,
          i === 0 ? 'tank' : 'dps',
          1000 + i * 250,
          'ab_warrior_cleave'
        );
      }
    }

    const summary = summarizeEncounterMeter(meter);
    expect(summary).toHaveLength(8);
    const healer = summary.find((s) => s.characterId === 'hero_1')!;
    expect(healer.healingDone).toBe(2400);
    expect(healer.totalCasts).toBe(1);
    expect(healer.uptimePct).toBe(100);

    const idle = summary.find((s) => s.characterId === 'hero_7')!;
    expect(idle.damageDealt).toBe(0);
    expect(idle.healingDone).toBe(0);
    expect(idle.totalCasts).toBe(0);
    expect(idle.uptimePct).toBe(0);

    const overcapped = summary.find((s) => s.characterId === 'hero_2')!;
    expect(overcapped.overcappedResourcePct).toBe(100);
  });

  it('resolves deterministic procedural Frontier combat pools and routes surveyed territories into combat across save/reload', () => {
    const state = createInitialSaveState({ seed: 14102, skipFirstRunModal: true });
    const parentRegion = contentRegistry.regions.get('oakhaven_reach')!;
    const parentDynamicState = state.world.anchorRegionStates['oakhaven_reach'];
    const frontier = generateFrontierRegion({
      frontierSeed: state.world.frontierSeed,
      sector: 'south',
      sectorIndex: 1,
      parentRegion,
      parentDynamicState,
      generatedAtTick: state.totalTicks,
      registry: contentRegistry,
    });
    const poolA = resolveFrontierCombatPool(frontier, contentRegistry);
    const poolB = resolveFrontierCombatPool(frontier, contentRegistry);
    expect(poolA).toEqual(poolB);
    expect(poolA.enemyIds.length).toBeGreaterThan(0);

    state.world.generatedFrontierRegions[frontier.id] = frontier;
    const ch = state.characters[state.activeCharacterId];
    const events: SimEvent[] = [];
    const started = startCombatOnDraft({
      state,
      character: ch,
      regionId: frontier.id,
      enemyId: poolA.enemyIds[0],
      registry: contentRegistry,
      events,
    });
    expect(started).toBe(true);
    expect(ch.combatState?.regionId).toBe(frontier.id);

    const exported = exportSaveToString(state);
    const reimported = parseImportedSaveContent(exported, contentRegistry);
    expect(reimported.ok).toBe(true);
    expect(reimported.state?.world.generatedFrontierRegions[frontier.id]).toBeTruthy();
    expect(reimported.state?.characters[ch.id].combatState?.regionId).toBe(frontier.id);
  });

  it('applies diminishing returns across overlapping combat sets, level-delta attenuation, and WT mitigation scaling', () => {
    const attenLowVsHigh = computeLevelDeltaAttenuation(189, 500);
    const attenEven = computeLevelDeltaAttenuation(50, 50);
    expect(attenEven).toBe(1);
    expect(attenLowVsHigh).toBeGreaterThanOrEqual(0.28);
    expect(attenLowVsHigh).toBeLessThan(0.6);

    expect(computeWorldTierEnemyMitigationMult(1)).toBe(1);
    expect(computeWorldTierEnemyMitigationMult(10)).toBeGreaterThan(computeWorldTierEnemyMitigationMult(5));

    const state = createInitialSaveState({ seed: 14103, skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    const setItems = contentRegistry.items.all().filter((i) => Boolean(i.setId && i.equipSlot));
    const uniqueSets = [...new Set(setItems.map((i) => i.setId!))].slice(0, 3);
    const equippedGear: Partial<Record<EquipSlotId | string, ItemInstance | null>> = {};
    let idx = 0;
    for (const sid of uniqueSets) {
      const matches = setItems.filter((i) => i.setId === sid).slice(0, 2);
      for (const m of matches) {
        equippedGear[`slot_${idx++}`] = {
          instanceId: `test_${m.id}`,
          itemId: m.id,
          tier: m.fixedRarity ?? 'common',
          quantity: 1,
          durability: 100,
          maxDurability: 100,
          enchantmentIds: [],
        };
      }
    }
    const bonuses = calculateActiveSetBonuses(equippedGear, contentRegistry);
    expect(bonuses.combatStats.lifestealPct).toBeLessThanOrEqual(25);
    expect(bonuses.combatStats.cooldownReductionPct).toBeLessThanOrEqual(40);
    expect(bonuses.combatStats.blockPct).toBeLessThanOrEqual(55);

    const derived = computeCombatDerivedStats(ch, contentRegistry);
    expect(derived.lifestealPct).toBeLessThanOrEqual(25);
    expect(derived.cooldownReductionPct).toBeLessThanOrEqual(40);
    expect(derived.blockPct).toBeLessThanOrEqual(55);
  });

  it('aborts chunked offline catch-up cleanly and gates SFX at 10x-20x speeds', async () => {
    const state = createInitialSaveState({ seed: 14104, skipFirstRunModal: true });
    let ticksSeen = 0;
    const abortedRes = await advanceStateChunkedAsync(state, 600, contentRegistry, {
      chunkSize: 100,
      shouldAbort: () => ticksSeen >= 200,
      onProgress: (done) => {
        ticksSeen = done;
      },
      yieldFn: async () => {},
    });
    expect(abortedRes.aborted).toBe(true);
    expect(abortedRes.chunksRun).toBeLessThan(6);

    expect(
      shouldAllowSfxForSettings('combat_hit', {
        audioEnabled: true,
        reducedMotion: false,
        simSpeedMultiplier: 20,
      }).allowed
    ).toBe(false);
    expect(
      shouldAllowSfxForSettings('combat_hit', {
        audioEnabled: true,
        reducedMotion: false,
        simSpeedMultiplier: 10,
      }).allowed
    ).toBe(false);
    expect(
      shouldAllowSfxForSettings('level_up', {
        audioEnabled: true,
        reducedMotion: false,
        simSpeedMultiplier: 20,
      }).allowed
    ).toBe(true);
  });

  it('survives a 12,000-tick zero-delay Full-Auto endurance loop with multi-skill diversity and zero NaN/negative resource drift', () => {
    const state = createInitialSaveState({
      seed: 14112,
      classId: 'mage',
      skipFirstRunModal: true,
    });
    const ch = state.characters[state.activeCharacterId];
    ch.classLevels.mage = { level: 95, xp: 0 };
    ch.combatAutoCastMode = 'full';
    ch.slottedAbilityIds = [
      'ab_mage_frost_lance',
      'ab_mage_astral_comet',
      'ab_mage_glacier_burst',
      'ab_mage_spell_snare',
      'ab_mage_aether_purge',
      'ab_mage_prismatic_shell',
      'ab_mage_starwell_siphon',
      'ab_mage_zenith_flare',
    ];
    const events: SimEvent[] = [];
    const targetRegion = contentRegistry.regions.get('oakhaven_reach')!;
    const targetEnemy = targetRegion.enemyIds[0];
    expect(
      startCombatOnDraft({
        state,
        character: ch,
        regionId: targetRegion.id,
        enemyId: targetEnemy,
        registry: contentRegistry,
        events,
      })
    ).toBe(true);

    const distinctCastIds = new Set<string>();
    const classDef = contentRegistry.classes.get(ch.classId)!;
    const stepSize = 2; // 0.2s chunks across 12,000 ticks (20 minutes simulated zero-delay loop)
    for (let t = 0; t < 12000; t += stepSize) {
      // Force zero respawn delay and keep hero alive to hammer resource & rotation pipelines
      if (ch.activeTask.respawnTicksRemaining) {
        ch.activeTask.respawnTicksRemaining = 0;
        ch.activeTask.respawnDurationTicks = 0;
      }
      ch.hp = ch.maxHp;
      state.totalTicks += stepSize;
      advanceCombatInPlace({
        state,
        character: ch,
        step: stepSize,
        rng: state.rngState,
        isOffline: false,
        registry: contentRegistry,
        events,
        currentTick: state.totalTicks,
        emitDetailed: false,
      });

      // Assert zero NaN / negative / overflow resource drift at every step
      for (const rId of classDef.resources) {
        const val = ch.resources[rId];
        const maxBase = contentRegistry.resources.get(rId)?.maxBase ?? 100;
        expect(Number.isFinite(val), `non-finite resource ${rId} at tick ${t}`).toBe(true);
        expect(val, `negative resource ${rId} at tick ${t}`).toBeGreaterThanOrEqual(0);
        expect(val, `overflow resource ${rId} at tick ${t}`).toBeLessThanOrEqual(maxBase);
      }
      if (ch.combatState?.lastAbilityCastTick) {
        for (const abId of Object.keys(ch.combatState.lastAbilityCastTick)) {
          distinctCastIds.add(abId);
        }
      }
    }

    expect(ch.combatState?.kills ?? 0).toBeGreaterThan(25);
    expect(distinctCastIds.size).toBeGreaterThanOrEqual(4);

    // Explicit on-kill resource pulse sanity check
    ch.resources[classDef.resources[0]] = 0;
    applyOnKillResourcePulseInPlace(ch, contentRegistry, 5);
    expect(ch.resources[classDef.resources[0]]).toBeGreaterThan(0);
  });

  it('builds WoW-style branching talent trees across all 20 classes with 20-skill links, procs, resource perks, and active-only crafting lane tags', () => {
    const validLanes = new Set([
      'gathering',
      'magic',
      'guile_trade',
      'lore_exploration',
      'science_medicine',
      'combat_training',
      'active_only',
    ]);
    for (const cls of contentRegistry.classes.all()) {
      const trees = getClassTalentTrees(cls.id, contentRegistry);
      expect(trees).toHaveLength(3);
      for (const tree of trees) {
        const byId = new Map(tree.nodes.map((n) => [n.id, n]));
        let choiceCount = 0;
        let procCount = 0;
        let activeOnlyCount = 0;
        let reserveCount = 0;
        let kitLinkCount = 0;

        for (const node of tree.nodes) {
          expect(node.parentNodeIds).toBeDefined();
          for (const pid of node.parentNodeIds ?? []) {
            const parent = byId.get(pid);
            expect(parent, `missing parent ${pid} in ${cls.id}.${tree.slot}`).toBeDefined();
            expect(parent!.row).toBeLessThan(node.row);
          }
          if (node.isChoiceNode) choiceCount += 1;
          if (node.procEffect) procCount += 1;
          if (node.resourceReservePerk) reserveCount += 1;
          if (node.unlocksAbilityId) {
            expect(contentRegistry.abilities.get(node.unlocksAbilityId)).toBeDefined();
            kitLinkCount += 1;
          }
          if (node.passiveLaneTag) {
            expect(validLanes.has(node.passiveLaneTag)).toBe(true);
            if (node.passiveLaneTag === 'active_only') activeOnlyCount += 1;
          }
        }
        expect(choiceCount).toBeGreaterThanOrEqual(4);
        expect(procCount).toBeGreaterThanOrEqual(2);
        if (tree.slot === 'tree3') {
          expect(activeOnlyCount).toBeGreaterThan(0);
        } else {
          expect(reserveCount).toBeGreaterThanOrEqual(3);
          expect(kitLinkCount).toBeGreaterThan(0);
        }
      }
    }

    // Verify talent resource-reserve perk aggregation works end-to-end
    const state = createInitialSaveState({ seed: 14120, classId: 'warrior', skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    ch.classLevels.warrior = { level: 500, xp: 0 };
    const t1 = getClassTalentTrees('warrior', contentRegistry)[0];
    for (let r = 1; r <= 2; r++) {
      for (const n of t1.nodes.filter((x) => x.row === r && x.col === 1)) {
        allocateTalentPointOnDraft({ character: ch, nodeId: n.id, ranks: 5, loadout: 'combat' });
      }
    }
    const r3PerkNode = t1.nodes.find((n) => n.row === 3 && n.col === 2)!;
    allocateTalentPointOnDraft({ character: ch, nodeId: r3PerkNode.id, ranks: 5, loadout: 'combat' });
    const perks = computeTalentCombatResourcePerks(ch, contentRegistry);
    expect(perks.reserveReductionPct).toBeGreaterThan(0);
    expect(perks.builderDamageBonusPct).toBeGreaterThan(0);
  });

  it('enforces Lv189 vs Lv500 soft-cap diminishing returns, Guard Rating floor, per-hit leech cap, and dual .json + RW1: Blueprint round-trips', () => {
    // Soft-cap diminishing returns preserves exact values below soft-cap and dampens above
    expect(applySoftCapDiminishingReturns(20, 40, 75, 0.5)).toBe(20);
    const damped = applySoftCapDiminishingReturns(120, 40, 75, 0.5);
    expect(damped).toBeGreaterThan(40);
    expect(damped).toBeLessThan(75);

    // Guard Rating mitigation respects 0.32 danger floor even at extreme rating
    expect(computeGuardRatingMitigation(0, 189, 1)).toBe(1);
    expect(computeGuardRatingMitigation(500000, 500, 10)).toBe(0.32);

    // Leech per hit capped at 12% Max HP
    expect(computeLeechPerHit(50000, 25, 1000)).toBe(120);
    expect(computeLeechPerHit(100, 10, 1000)).toBe(10);

    // Dual .json + legacy RW1: Blueprint round-trip parity
    const state = createInitialSaveState({ seed: 14121, classId: 'mage', skipFirstRunModal: true });
    const ch = state.characters[state.activeCharacterId];
    ch.classLevels.mage = { level: 120, xp: 0 };
    ch.slottedAbilityIds = [
      'ab_mage_frost_lance',
      'ab_mage_astral_comet',
      'ab_mage_glacier_burst',
      'ab_mage_spell_snare',
      'ab_mage_aether_purge',
      'ab_mage_prismatic_shell',
      'ab_mage_starwell_siphon',
      'ab_mage_zenith_flare',
    ];
    state.account.rebirthAccountBlueprint = {
      label: 'Dual Format Test',
      savedAtTick: 42,
      partyPresets: [],
      characterLoadouts: {
        [ch.id]: {
          activeDomain: 'combat',
          combatSlotItemIds: {},
          lifeskillSlotItemIds: {},
          toolSlotItemIds: {},
          slottedAbilityIds: [...ch.slottedAbilityIds],
        },
      },
    };
    const { json: jsonEnvelope } = serializeSaveFileEnvelope(state);
    const fromJson = parseImportedSaveContent(jsonEnvelope, contentRegistry);
    expect(fromJson.ok).toBe(true);
    expect(fromJson.state?.account.rebirthAccountBlueprint?.characterLoadouts[ch.id]?.slottedAbilityIds).toEqual(
      ch.slottedAbilityIds
    );

    const rw1 = exportSaveToString(state);
    expect(rw1.startsWith('RW1:')).toBe(true);
    const fromRw1 = parseImportedSaveContent(rw1, contentRegistry);
    expect(fromRw1.ok).toBe(true);
    expect(fromRw1.state?.account.rebirthAccountBlueprint?.characterLoadouts[ch.id]?.slottedAbilityIds).toEqual(
      ch.slottedAbilityIds
    );
  });
});
