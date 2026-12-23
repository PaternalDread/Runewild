import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import manifestLock from '../content/id-manifest.lock.json';
import { contentRegistry } from '../registry/contentRegistry';
import { APP_VERSION } from '../components/UpdatesPanel';
import {
  CURRENT_CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  createInitialSaveState,
} from './stateFactory';
import { migrateSaveState, migrate_v0_9_2_to_v1_0_0 } from './migrations';
import {
  CANONICAL_SKILL_CATEGORIES,
  RARITY_RULES,
  UNIQUE_FIXED_RARITY_ITEMS,
} from './v100Formulas';

describe('Runewild v1.0.0 — Slice 1: Version Parity, Schemas & Lossless Migration', () => {
  it('enforces 1.0.0 version parity across package.json, APP_VERSION, CURRENT_CONTENT_VERSION, and id-manifest.lock.json', () => {
    expect(packageJson.version).toBe('1.1.2');
    expect(APP_VERSION).toBe('1.1.2');
    expect(CURRENT_CONTENT_VERSION).toBe('1.1.2');
    expect(manifestLock.contentVersion).toBe('1.1.2');
    expect(CURRENT_SCHEMA_VERSION).toBe(2);
  });

  it('initializes fresh v1.0.0 saves with clean state (0 LP, 0 prestige, empty legacy upgrades, initialized v1.0.0 fields)', () => {
    const fresh = createInitialSaveState({ seed: 100100 });
    expect(fresh.contentVersion).toBe('1.1.2');
    expect(fresh.account.legacyPoints).toBe(0);
    expect(fresh.account.accountPrestigeCount).toBe(0);
    expect(Object.keys(fresh.account.legacyUpgrades)).toHaveLength(0);
    expect(fresh.account.bankUpgradesPurchased).toBe(0);
    expect(fresh.account.heirloomVault).toEqual({ maxSlots: 0, items: [] });
    expect(fresh.account.partyState).toBeNull();
    expect(fresh.account.rebirthTierCounts).toEqual({ tier1: 0, tier2: 0, tier3: 0 });
    expect(fresh.account.profile?.username).toBeTruthy();

    const primary = fresh.characters[fresh.activeCharacterId];
    expect(primary.activeConsumables).toEqual([]);
    expect(primary.consumableCooldowns).toEqual({});
    expect(primary.pausedPartySnapshot).toBeNull();
    expect(primary.partyPaused).toBeFalsy();
  });

  it('migrates a frozen v0.9.2 fixture losslessly: normalizes mixed Class Change Runes, clamps affixes, preserves rebirth history & valid party pauses, clears stale party pauses', () => {
    const fixture = createInitialSaveState({ seed: 929292, skipFirstRunModal: true });
    // Simulate a frozen v0.9.2 snapshot
    fixture.contentVersion = '0.9.2';
    const raw = JSON.parse(JSON.stringify(fixture)) as Record<string, any>;
    raw.account.accountPrestigeCount = 2;
    delete raw.account.rebirthTierCounts;
    delete raw.account.bankUpgradesPurchased;
    delete raw.account.heirloomVault;
    delete raw.account.profile;
    delete raw.account.stationTiers;
    raw.sharedBank.maxSlots = 70; // 3 upgrades above base 40

    const primary = raw.characters.char_primary;
    // Mixed-rarity Class Change Runes in inventory + bank + overflow
    primary.inventory.push(
      { instanceId: 'ccr_epic', itemId: 'item_class_change_rune', tier: 'epic', quantity: 2 },
      { instanceId: 'ccr_rare', itemId: 'item_class_change_rune', tier: 'rare', quantity: 3 },
      {
        instanceId: 'gear_over_affixed',
        itemId: 'item_iron_sword',
        tier: 'uncommon',
        quantity: 1,
        affixes: [
          { id: 'a1', stat: 'might', value: 5 },
          { id: 'a2', stat: 'guard', value: 4 },
          { id: 'a3', stat: 'agility', value: 3 },
        ],
      }
    );
    raw.sharedBank.items.push(
      { instanceId: 'bank_ccr_art', itemId: 'item_class_change_rune', tier: 'artifact', quantity: 1 },
      { instanceId: 'bank_ccr_rare', itemId: 'item_class_change_rune', tier: 'rare', quantity: 4 }
    );
    raw.overflowStash.push({
      instanceId: 'ovf_ccr_trans',
      itemId: 'item_class_change_rune',
      tier: 'transcendent',
      quantity: 2,
    });

    // Add two alts: one in a valid combat party (PAUSED_IN_PARTY must be preserved),
    // one with a stale PAUSED_IN_PARTY flag (must be cleared and task restored)
    const altValid = JSON.parse(JSON.stringify(primary));
    altValid.id = 'char_alt_valid';
    altValid.name = 'Lyra';
    altValid.inventory = [];
    altValid.partyPaused = true;
    altValid.activeTask = { kind: 'idle', progressTicks: 0, durationTicks: 0 };
    altValid.pausedPartySnapshot = {
      partyId: 'party_1',
      pausedAtTick: 120,
      activeTask: { kind: 'skill', targetId: 'mining', progressTicks: 15, durationTicks: 30 },
    };

    const altStale = JSON.parse(JSON.stringify(primary));
    altStale.id = 'char_alt_stale';
    altStale.name = 'Bram';
    altStale.inventory = [];
    altStale.partyPaused = true;
    altStale.activeTask = { kind: 'idle', progressTicks: 0, durationTicks: 0 };
    altStale.pausedPartySnapshot = {
      partyId: 'party_gone',
      pausedAtTick: 50,
      activeTask: { kind: 'skill', targetId: 'woodcutting', progressTicks: 10, durationTicks: 20 },
    };

    raw.characters.char_alt_valid = altValid;
    raw.characters.char_alt_stale = altStale;
    raw.account.partyState = {
      id: 'party_1',
      active: true,
      mode: 'dungeon',
      leaderId: 'char_primary',
      members: [
        { characterId: 'char_primary', role: 'tank', roleManualOverride: false },
        { characterId: 'char_alt_valid', role: 'dps', roleManualOverride: false },
      ],
      createdAtTick: 100,
    };

    const migrated = migrate_v0_9_2_to_v1_0_0(raw, contentRegistry);
    expect(migrated.contentVersion).toBe('1.1.2');
    expect(migrated.account.bankUpgradesPurchased).toBe(3);
    expect(migrated.account.accountPrestigeCount).toBe(2);
    const rtc = migrated.account.rebirthTierCounts!;
    expect(rtc.tier1 + rtc.tier2 + rtc.tier3).toBe(2);
    expect(migrated.account.heirloomVault?.maxSlots).toBe(2);

    // Mixed Class Change Runes normalized to single canonical Rare stack preserving total quantity in each container
    const invRunes = migrated.characters.char_primary.inventory.filter(
      (i) => i.itemId === 'item_class_change_rune'
    );
    expect(invRunes).toHaveLength(1);
    expect(invRunes[0].tier).toBe(UNIQUE_FIXED_RARITY_ITEMS.item_class_change_rune.rarity);
    expect(invRunes[0].quantity).toBe(5);

    const bankRunes = migrated.sharedBank.items.filter(
      (i) => i.itemId === 'item_class_change_rune'
    );
    expect(bankRunes).toHaveLength(1);
    expect(bankRunes[0].tier).toBe('rare');
    expect(bankRunes[0].quantity).toBe(5);

    const ovfRunes = migrated.overflowStash.filter(
      (i) => i.itemId === 'item_class_change_rune'
    );
    expect(ovfRunes).toHaveLength(1);
    expect(ovfRunes[0].tier).toBe('rare');
    expect(ovfRunes[0].quantity).toBe(2);

    // Uncommon item affixes clamped to max 1
    const sword = migrated.characters.char_primary.inventory.find(
      (i) => i.instanceId === 'gear_over_affixed'
    );
    expect(sword?.affixes?.length).toBeLessThanOrEqual(RARITY_RULES.uncommon.affixCount);

    // Valid party pause preserved
    expect(migrated.characters.char_alt_valid.partyPaused).toBe(true);
    expect(migrated.characters.char_alt_valid.pausedPartySnapshot?.activeTask.targetId).toBe('mining');

    // Stale party pause cleared and snapshot restored
    expect(migrated.characters.char_alt_stale.partyPaused).toBe(false);
    expect(migrated.characters.char_alt_stale.pausedPartySnapshot).toBeNull();
    expect(migrated.characters.char_alt_stale.activeTask.targetId).toBe('woodcutting');

    // Also works via migrateSaveState entrypoint
    const res = migrateSaveState(raw, contentRegistry);
    expect(res.ok).toBe(true);
    expect(res.state?.contentVersion).toBe('1.1.2');
  });

  it('uses all 7 canonical skill categories across the 150 registered skills', () => {
    const seen = new Set(contentRegistry.skills.all().map((s) => s.category));
    for (const cat of CANONICAL_SKILL_CATEGORIES) {
      expect(seen.has(cat)).toBe(true);
    }
    expect(contentRegistry.skills.all().length).toBe(150);
  });
});
