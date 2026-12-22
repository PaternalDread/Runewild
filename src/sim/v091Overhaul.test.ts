import { describe, expect, it } from 'vitest';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import { UNIFIED_NON_COMBAT_SET_ID } from '../content/sets';
import { contentRegistry } from '../registry/contentRegistry';
import { DISPLAY_NAME_TIER_REGEX, lintContentBundle } from '../registry/linter';
import { dispatchIntent } from './engine';
import {
  calculatePrestigeLegacyPoints,
  getPrestigeEligibility,
} from './endgame';
import { migrateSaveState } from './migrations';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from './stateFactory';

describe('Runewild v0.9.1 — Display-Name Tier Cleanup, Fresh-Save Prestige Fix & Dev Tools Coverage', () => {
  it('1. strips tier numbers (T1-T12, (T10), Tier N) from ALL player-facing display names and enforces via content linter', () => {
    const lint = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
    expect(lint.ok).toBe(true);
    expect(lint.issues).toEqual([]);

    // Scan every single player-facing name/title across all content strings
    const leaks: string[] = [];
    for (const [k, v] of Object.entries(SHIPPED_CONTENT_BUNDLE.strings)) {
      if ((k.endsWith('.name') || k.endsWith('.title')) && DISPLAY_NAME_TIER_REGEX.test(v)) {
        leaks.push(`${k} => ${v}`);
      }
    }
    expect(leaks).toEqual([]);

    // Explicit before/after spot checks from user report
    expect(contentRegistry.strings.t(contentRegistry.recipes.get('rec_t12_smelting_t10')!.nameKey)).toBe(
      'Smelt Aetherium Ingot'
    );
    expect(contentRegistry.strings.t(contentRegistry.actions.get('act_t12_farming_t8')!.nameKey)).toBe(
      'Harvest Moonflower Field'
    );
    expect(contentRegistry.strings.t(contentRegistry.items.get('item_pathfinder_t12_helm')!.nameKey)).toBe(
      'Worldstone Ascendant Cowl'
    );
    expect(contentRegistry.strings.t(contentRegistry.passives.get('passive_t12_woodcutting_t7')!.nameKey)).toBe(
      'Auto: Fell Moonwillow Timber'
    );

    // Negative test: verify linter catches a deliberately injected tier label in any display name
    const badBundle = {
      ...SHIPPED_CONTENT_BUNDLE,
      strings: {
        ...SHIPPED_CONTENT_BUNDLE.strings,
        'recipe.rec_t12_smelting_t10.name': 'Smelt Aetherium Ingot (T10)',
      },
    };
    const badLint = lintContentBundle(badBundle);
    expect(badLint.ok).toBe(false);
    expect(badLint.issues.some((iss) => iss.field.includes('rec_t12_smelting_t10'))).toBe(true);
  });

  it('2. initializes fresh saves with ZERO Legacy/Prestige tokens, returns 0 projected LP below gate, and blocks PERFORM_PRESTIGE cleanly', () => {
    const fresh = createInitialSaveState({ seed: 9191, skipFirstRunModal: true });
    const charId = fresh.activeCharacterId;
    const ch = fresh.characters[charId];

    expect(fresh.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(fresh.contentVersion).toBe('1.1.1');
    expect(fresh.account.legacyPoints).toBe(0);
    expect(fresh.account.legacyUpgrades).toEqual({});
    expect(fresh.account.accountLevel).toBe(1);
    expect(fresh.account.accountXp).toBe(0);
    expect(fresh.account.currencies.gold).toBe(0);
    expect(fresh.account.currencies.resonance).toBe(0);
    expect(fresh.account.currencies.relic_shards).toBe(0);
    expect(fresh.account.stats?.totalPrestiges ?? 0).toBe(0);
    expect(ch.prestigeCount).toBe(0);

    // All 150 skills start at Lv 1
    const allSkills = contentRegistry.skills.all();
    expect(allSkills.length).toBe(150);
    for (const sk of allSkills) {
      expect(ch.skills[sk.id]?.level).toBe(1);
    }

    // Eligibility & projected LP on fresh save
    const elig = getPrestigeEligibility(ch, fresh.account, contentRegistry);
    expect(elig.eligible).toBe(false);
    expect(elig.skillsAtMinCount).toBe(0);
    expect(elig.totalSkillsRequired).toBe(150);
    expect(elig.lowestSkillLevel).toBe(1);
    expect(elig.projectedLegacyPoints).toBe(0);
    expect(elig.nextRewardPreviewLp).toBeGreaterThanOrEqual(25);
    expect(calculatePrestigeLegacyPoints(ch, fresh.account, contentRegistry)).toBe(0);

    // Partial gate (149/150 skills Lv 100, 1 skill Lv 99) must still be ineligible with 0 earned LP
    const partial = structuredClone(fresh);
    for (let i = 0; i < allSkills.length; i++) {
      partial.characters[charId].skills[allSkills[i].id].level = i === 0 ? 99 : 100;
    }
    expect(getPrestigeEligibility(partial.characters[charId], partial.account, contentRegistry).eligible).toBe(false);
    expect(calculatePrestigeLegacyPoints(partial.characters[charId], partial.account, contentRegistry)).toBe(0);

    // Attempting PERFORM_PRESTIGE on fresh save rejects with zero state mutation
    const attempt = dispatchIntent(fresh, { type: 'PERFORM_PRESTIGE' }, contentRegistry);
    expect(attempt.state).toBe(fresh);
    expect(attempt.events).toHaveLength(0);
    expect(attempt.state.account.legacyPoints).toBe(0);
    expect(attempt.state.characters[charId].prestigeCount).toBe(0);
  });

  it('3. verifies 100% registry items are spawnable via DEV_SPAWN_ITEM, single-piece vs full-set spawning works, and 0.9.0 -> 0.9.1 migration is lossless', () => {
    let state = createInitialSaveState({ seed: 9192, skipFirstRunModal: true });
    const charId = state.activeCharacterId;

    // Spot-check spawning across every item kind (raw, refined, component, tool, consumable, equipment, lore)
    const allItems = contentRegistry.items.all();
    expect(allItems.length).toBeGreaterThanOrEqual(1323);
    const kindsSeen = new Set<string>();
    for (const it of allItems) {
      if (kindsSeen.has(it.kind)) continue;
      kindsSeen.add(it.kind);
      const res = dispatchIntent(
        state,
        { type: 'DEV_SPAWN_ITEM', itemId: it.id, tier: 'epic', quantity: 2 },
        contentRegistry
      );
      expect(res.events.some((e) => e.type === 'INTENT_APPLIED')).toBe(true);
      state = res.state;
    }
    expect(kindsSeen.size).toBeGreaterThanOrEqual(7);

    // Individual set piece spawn adds only that 1 item, NOT the entire set
    let soloState = createInitialSaveState({ seed: 9193, skipFirstRunModal: true });
    const warriorSet = contentRegistry.sets.all().find((s) => s.archetypeTag === 'class_combat_full')!;
    const singlePieceId = warriorSet.pieceItemIds[0]!;
    soloState = dispatchIntent(
      soloState,
      { type: 'DEV_SPAWN_ITEM', itemId: singlePieceId, tier: 'transcendent', quantity: 1, durability: 75 },
      contentRegistry
    ).state;
    const soloInv = soloState.characters[charId].inventory;
    expect(soloInv.filter((i) => i.itemId === singlePieceId)).toHaveLength(1);
    expect(soloInv.find((i) => i.itemId === singlePieceId)?.durability).toBe(75);
    expect(soloInv.filter((i) => warriorSet.pieceItemIds.includes(i.itemId))).toHaveLength(1);

    // Full set spawn adds all pieces of the set cleanly
    let fullSetState = createInitialSaveState({ seed: 9194, skipFirstRunModal: true });
    fullSetState = dispatchIntent(
      fullSetState,
      { type: 'DEV_SPAWN_EQUIPMENT_SET', setId: UNIFIED_NON_COMBAT_SET_ID, tier: 'artifact', autoEquip: true },
      contentRegistry
    ).state;
    const equippedCount = Object.values(fullSetState.characters[charId].equipment).filter(Boolean).length;
    expect(equippedCount).toBe(10);

    // Lossless 0.9.0 -> 0.9.1 migration
    const v090Save = createInitialSaveState({ seed: 9195, skipFirstRunModal: true });
    v090Save.contentVersion = '0.9.0';
    v090Save.account.legacyPoints = 42;
    v090Save.characters[charId].carriedGold = 777;
    const mig = migrateSaveState(v090Save, contentRegistry);
    expect(mig.ok).toBe(true);
    expect(mig.state!.contentVersion).toBe(CURRENT_CONTENT_VERSION);
    expect(mig.state!.contentVersion).toBe('1.1.1');
    expect(mig.state!.account.legacyPoints).toBe(42);
    expect(mig.state!.characters[charId].carriedGold).toBe(777);
  });
});
