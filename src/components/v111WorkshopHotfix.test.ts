import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  dedupeWorkshopRecipes,
  getRecipeDedupSignature,
  WorkshopView,
} from './WorkshopView';
import { APP_VERSION } from './UpdatesPanel';
import { contentRegistry } from '../registry/contentRegistry';
import { addItemToInventory } from '../sim/skills';
import { createInitialSaveState, CURRENT_CONTENT_VERSION } from '../sim/stateFactory';
import { V100_VERSION } from '../sim/v100Formulas';

const noop = () => {};

function seedStationRequirements(
  state: ReturnType<typeof createInitialSaveState>,
  stationId: string,
  tierNumber: number
): { splitItemId: string; carriedCount: number; bankCount: number } {
  const station = contentRegistry.stations.get(stationId as never);
  if (!station) throw new Error(`Missing station ${stationId}`);
  const tierDef = station.tiers.find((t) => t.tier === tierNumber);
  if (!tierDef) throw new Error(`Missing tier ${tierNumber} for ${stationId}`);

  const activeChar = state.characters[state.activeCharacterId];
  activeChar.carriedGold = tierDef.goldCost + 50;

  let splitItemId = '';
  let carriedCount = 0;
  let bankCount = 0;

  tierDef.buildCost.forEach((mat, idx) => {
    if (idx === 0 && mat.quantity >= 2) {
      carriedCount = Math.floor(mat.quantity / 2);
      bankCount = mat.quantity - carriedCount;
      splitItemId = mat.itemId;
      addItemToInventory(activeChar.inventory, mat.itemId, carriedCount, contentRegistry);
      addItemToInventory(state.sharedBank.items, mat.itemId, bankCount, contentRegistry);
    } else {
      addItemToInventory(state.sharedBank.items, mat.itemId, mat.quantity, contentRegistry);
    }
  });

  return { splitItemId, carriedCount, bankCount };
}

describe('Runewild v1.1.1 Hotfix — Workshop Station Upgrade Info & Duplicate Recipe Dedup', () => {
  it('1. renders full visible upgrade requirements (gold, Bag+Bank materials, prereqs, bonuses) on T0 station cards with no hover needed', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 111001, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];
      const forge = contentRegistry.stations.get('station_forge' as never)!;
      const t1 = forge.tiers.find((t) => t.tier === 1)!;

      // Start at T0 with insufficient gold & materials
      state.account.workshopStations['station_forge' as never] = 0;
      activeChar.carriedGold = 0;

      const html = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialStationId: 'station_forge' as never,
        })
      );

      expect(html).toContain('data-testid="workshop-station-upgrade-card-station_forge"');
      expect(html).toContain('data-testid="station-upgrade-requirements-station_forge"');
      expect(html).toContain('data-testid="station-upgrade-gold-station_forge"');
      expect(html).toContain(`Gold: ${t1.goldCost}g`);
      expect(html).toContain(`need +${t1.goldCost}g`);
      expect(html).toContain('data-testid="station-upgrade-prereq-station_forge"');
      expect(html).toContain('Skill / Level Prerequisite: None');
      expect(html).toContain('data-testid="station-upgrade-bonuses-station_forge"');
      expect(html).toContain(`T1 Bonus Preview`);
      expect(html).toContain(`+${t1.qsBonus.toFixed(2)} QS`);
      for (const perk of t1.perks ?? []) {
        expect(html).toContain(perk.replace(/&/g, '&amp;'));
      }
      for (const mat of t1.buildCost) {
        expect(html).toContain(
          `data-testid="station-upgrade-mat-station_forge-${mat.itemId}"`
        );
        expect(html).toContain(`0/${mat.quantity} (Bag 0 + Bank 0)`);
      }

      // Button must be disabled when requirements are not met and keep 44px mobile height
      expect(html).toMatch(
        /data-testid="workshop-station-upgrade-btn-station_forge"[^>]*\sdisabled=""/
      );
      expect(html).toContain('min-h-[44px]');

      // Every one of the 22 stations renders its T0->T1 upgrade requirements card cleanly
      const allStations = contentRegistry.stations.all();
      expect(allStations).toHaveLength(22);
      for (const st of allStations) {
        const stTier1 = st.tiers.find((t) => t.tier === 1)!;
        expect(stTier1.buildCost.length).toBeGreaterThan(0);
        const stHtml = renderToStaticMarkup(
          createElement(WorkshopView, {
            saveState: state,
            activeChar,
            sendIntent: noop,
            initialStationId: st.id,
          })
        );
        expect(stHtml).toContain(`data-testid="workshop-station-upgrade-card-${st.id}"`);
        expect(stHtml).toContain(`data-testid="station-upgrade-requirements-${st.id}"`);
        expect(stHtml).toContain(`data-testid="station-upgrade-bonuses-${st.id}"`);
      }

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  }, 15000);

  it('2. renders mid-tier T1->T2 & T2->T3 upgrade cards with Bag+Bank combined counts, QS/Speed deltas, enabled button, and Max Tier T3/3 badge', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // Mid-tier T1 -> T2 with split Bag + Bank materials
      const stateT1 = createInitialSaveState({ seed: 111002, skipFirstRunModal: true });
      stateT1.account.workshopStations['station_forge' as never] = 1;
      const forge = contentRegistry.stations.get('station_forge' as never)!;
      const t1 = forge.tiers.find((t) => t.tier === 1)!;
      const t2 = forge.tiers.find((t) => t.tier === 2)!;
      const t3 = forge.tiers.find((t) => t.tier === 3)!;
      const splitT2 = seedStationRequirements(stateT1, 'station_forge', 2);

      const htmlT1 = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: stateT1,
          activeChar: stateT1.characters[stateT1.activeCharacterId],
          sendIntent: noop,
          initialStationId: 'station_forge' as never,
        })
      );

      expect(htmlT1).toContain('Upgrade to T2 Requirements');
      expect(htmlT1).toContain(`Gold: ${t2.goldCost}g`);
      expect(htmlT1).toContain(`T2 Bonus Preview`);
      const qsDeltaT2 = Number((t2.qsBonus - t1.qsBonus).toFixed(2));
      expect(htmlT1).toContain(`(+${qsDeltaT2.toFixed(2)})`);
      if (splitT2.splitItemId) {
        const total = splitT2.carriedCount + splitT2.bankCount;
        expect(htmlT1).toContain(
          `${total}/${total} (Bag ${splitT2.carriedCount} + Bank ${splitT2.bankCount})`
        );
      }
      // Button should be enabled when gold + Bag+Bank materials are met
      expect(htmlT1).not.toMatch(
        /data-testid="workshop-station-upgrade-btn-station_forge"[^>]*\sdisabled=""/
      );

      // Mid-tier T2 -> T3 (unseeded -> disabled with full requirements visible)
      const stateT2 = createInitialSaveState({ seed: 111003, skipFirstRunModal: true });
      stateT2.account.workshopStations['station_forge' as never] = 2;
      const htmlT2 = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: stateT2,
          activeChar: stateT2.characters[stateT2.activeCharacterId],
          sendIntent: noop,
          initialStationId: 'station_forge' as never,
        })
      );
      expect(htmlT2).toContain('Upgrade to T3 Requirements');
      expect(htmlT2).toContain(`Gold: ${t3.goldCost}g`);
      expect(htmlT2).toContain('T3 Bonus Preview');
      const qsDeltaT3 = Number((t3.qsBonus - t2.qsBonus).toFixed(2));
      expect(htmlT2).toContain(`(+${qsDeltaT3.toFixed(2)})`);
      expect(htmlT2).toMatch(
        /data-testid="workshop-station-upgrade-btn-station_forge"[^>]*\sdisabled=""/
      );

      // Max Tier T3/3
      const stateT3 = createInitialSaveState({ seed: 111004, skipFirstRunModal: true });
      stateT3.account.workshopStations['station_forge' as never] = 3;
      const htmlT3 = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: stateT3,
          activeChar: stateT3.characters[stateT3.activeCharacterId],
          sendIntent: noop,
          initialStationId: 'station_forge' as never,
        })
      );
      expect(htmlT3).toContain('data-testid="workshop-station-max-badge-station_forge"');
      expect(htmlT3).not.toContain('data-testid="station-upgrade-requirements-station_forge"');
      expect(htmlT3).toContain('Max Tier');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('3. eliminates all 19 exact duplicate Workshop recipe pairs across every station while preserving skill-filtered canonical access and distinct input variants', () => {
    const allRecipes = contentRegistry.recipes.all();

    // Unfiltered global dedup must collapse exactly 19 duplicate pairs
    const globalDeduped = dedupeWorkshopRecipes(allRecipes, null);
    expect(allRecipes.length - globalDeduped.length).toBe(19);

    const globalSigs = new Set(globalDeduped.map((r) => getRecipeDedupSignature(r)));
    expect(globalSigs.size).toBe(globalDeduped.length);

    // Every one of the 22 stations must have 0 duplicate signatures after dedup
    for (const st of contentRegistry.stations.all()) {
      const stationRecipes = allRecipes.filter((r) => r.stationReq?.stationId === st.id);
      const deduped = dedupeWorkshopRecipes(stationRecipes, null);
      const sigs = new Set(deduped.map((r) => getRecipeDedupSignature(r)));
      expect(sigs.size).toBe(deduped.length);
    }

    // Skill-filter preference: smelting -> rec_t12_smelting_t1, smithing/unfiltered -> recipe_copper_ingot
    const smelterRecipes = allRecipes.filter(
      (r) => r.stationReq?.stationId === 'station_smelter'
    );
    const smelterUnfiltered = dedupeWorkshopRecipes(smelterRecipes, null);
    expect(smelterUnfiltered.some((r) => r.id === 'recipe_copper_ingot')).toBe(true);
    expect(smelterUnfiltered.some((r) => r.id === 'rec_t12_smelting_t1')).toBe(false);

    const smelterSmithing = dedupeWorkshopRecipes(smelterRecipes, 'smithing' as never);
    expect(smelterSmithing.some((r) => r.id === 'recipe_copper_ingot')).toBe(true);
    expect(smelterSmithing.some((r) => r.id === 'rec_t12_smelting_t1')).toBe(false);

    const smelterSmelting = dedupeWorkshopRecipes(smelterRecipes, 'smelting' as never);
    expect(smelterSmelting.some((r) => r.id === 'rec_t12_smelting_t1')).toBe(true);
    expect(smelterSmelting.some((r) => r.id === 'recipe_copper_ingot')).toBe(false);

    // Distinct input variants (Charcoal vs Ore-only) remain present
    expect(smelterUnfiltered.some((r) => r.id === 'recipe_iron_ingot')).toBe(true);
    expect(smelterUnfiltered.some((r) => r.id === 'rec_t12_smelting_t3')).toBe(true);

    // Rendered Stone Smelter shows Smelt Copper Ingot once (canonical recipe_copper_ingot only)
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const state = createInitialSaveState({ seed: 111005, skipFirstRunModal: true });
      const activeChar = state.characters[state.activeCharacterId];
      const smelterHtml = renderToStaticMarkup(
        createElement(WorkshopView, {
          saveState: state,
          activeChar,
          sendIntent: noop,
          initialStationId: 'station_smelter' as never,
        })
      );

      expect(smelterHtml).toContain('data-testid="workshop-recipe-costs-recipe_copper_ingot"');
      expect(smelterHtml).not.toContain('data-testid="workshop-recipe-costs-rec_t12_smelting_t1"');
      expect(smelterHtml).toContain('break-words');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('4. preserves strict 1.4.0 version parity and keeps id-manifest.lock.json append-only with 7,566 retired IDs', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/id-manifest.lock.json'), 'utf8')
    );

    expect(pkg.version).toBe('1.4.0');
    expect(APP_VERSION).toBe('1.4.0');
    expect(CURRENT_CONTENT_VERSION).toBe('1.4.0');
    expect(V100_VERSION).toBe('1.4.0');
    expect(manifest.contentVersion).toBe('1.4.0');
    expect(Object.keys(manifest.retiredIds ?? {})).toHaveLength(7566);
  });
});
