import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Coins,
  Compass,
  Package,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  StepForward,
  Swords,
  Unlock,
  User,
  Wrench,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { ASSET_MANIFEST } from '../assets/manifest';
import { contentRegistry } from '../registry/contentRegistry';
import { formatLintIssue, type ContentLintReport } from '../registry/linter';
import { formatTicksDuration } from '../sim/clock';
import { OFFLINE_MAX_TICKS } from '../sim/offlineSummary';
import { ALL_ITEM_TIERS } from '../sim/inventoryRules';
import { MAX_LEVEL } from '../sim/xp';
import type {
  CharacterState,
  DevCheatFlags,
  EquipSlotId,
  EquipmentSetDef,
  FrontierSectorId,
  GameIntent,
  ItemDef,
  ItemTierId,
  MaterialDef,
  SaveState,
  SimEvent,
} from '../types/schema';

export type DevTabId =
  | 'simulation'
  | 'character'
  | 'currencies'
  | 'items'
  | 'unlocks'
  | 'combat_world'
  | 'skills'
  | 'system';

export type DevItemCategoryId =
  | 'all'
  | 'materials'
  | 'components'
  | 'weapons'
  | 'armor'
  | 'jewelry'
  | 'tools'
  | 'consumables'
  | 'quest_special';

export type DevSetCategoryId =
  | 'all'
  | 'base_class'
  | 'subclass'
  | 'weapon'
  | 'non_combat'
  | 'generic';

export const DEV_ITEM_CATEGORIES: readonly { id: DevItemCategoryId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'materials', label: 'Materials' },
  { id: 'components', label: 'Components' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'armor', label: 'Armor' },
  { id: 'jewelry', label: 'Jewelry' },
  { id: 'tools', label: 'Tools' },
  { id: 'consumables', label: 'Consumables' },
  { id: 'quest_special', label: 'Quest & Special' },
];

export const DEV_SET_CATEGORIES: readonly { id: DevSetCategoryId; label: string }[] = [
  { id: 'all', label: 'All Sets' },
  { id: 'base_class', label: 'Base Class' },
  { id: 'subclass', label: 'Subclass' },
  { id: 'weapon', label: 'Weapon Archetype' },
  { id: 'non_combat', label: 'Pathfinder Artisan' },
  { id: 'generic', label: 'Generic Filler' },
];

const EQUIP_SLOT_LABELS: Record<EquipSlotId, string> = {
  main_hand: 'Main Hand',
  off_hand: 'Off Hand',
  head: 'Head',
  chest: 'Chest',
  legs: 'Legs',
  feet: 'Feet',
  belt: 'Belt',
  ring_1: 'Ring 1',
  ring_2: 'Ring 2',
  earring_1: 'Earring 1',
  earring_2: 'Earring 2',
  necklace: 'Necklace',
};

export function classifyDevItemCategory(item: ItemDef): Exclude<DevItemCategoryId, 'all'> {
  if (item.kind === 'raw' || item.kind === 'refined') return 'materials';
  if (item.kind === 'component') return 'components';
  if (item.kind === 'tool') return 'tools';
  if (item.kind === 'consumable') return 'consumables';
  if (item.kind === 'equipment') {
    const slot = item.equipSlot;
    if (slot === 'main_hand' || slot === 'off_hand') return 'weapons';
    if (
      slot === 'ring_1' ||
      slot === 'ring_2' ||
      slot === 'earring_1' ||
      slot === 'earring_2' ||
      slot === 'necklace'
    ) {
      return 'jewelry';
    }
    return 'armor';
  }
  return 'quest_special';
}

export function classifyDevSetCategory(setDef: EquipmentSetDef): Exclude<DevSetCategoryId, 'all'> {
  if (
    setDef.archetypeTag === 'class_combat_full' ||
    setDef.archetypeTag === 'armor_4pc' ||
    setDef.archetypeTag === 'jewelry_6pc'
  ) {
    return 'base_class';
  }
  if (setDef.archetypeTag === 'subclass_armor') return 'subclass';
  if (setDef.archetypeTag === 'weapon_2h' || setDef.archetypeTag === 'weapon_pair') {
    return 'weapon';
  }
  if (setDef.archetypeTag === 'non_combat_unified') return 'non_combat';
  return 'generic';
}

function getSetPieceRoleLabel(setDef: EquipmentSetDef): string {
  const reqs = setDef.bonuses.map((b) => `${b.requiredPieces}pc`).join('/');
  if (setDef.archetypeTag === 'non_combat_unified') {
    return `${reqs} · All 126 Non-Combat + Tool Belt Synergy`;
  }
  if (setDef.archetypeTag === 'class_combat_full') {
    return `${reqs} · Base Class Full Combat Set (13pc)`;
  }
  if (setDef.archetypeTag === 'subclass_armor') return `${reqs} · Subclass Armor Set`;
  if (setDef.archetypeTag === 'armor_4pc') return `${reqs} · Base Class Armor Set`;
  if (setDef.archetypeTag === 'jewelry_6pc') return `${reqs} · Class Jewelry Set`;
  if (setDef.archetypeTag === 'weapon_2h') return `${reqs} · Two-Handed Weapon Set`;
  if (setDef.archetypeTag === 'weapon_pair') return `${reqs} · Dual-Wield / Paired Weapon Set`;
  return `${reqs} · Generic Combat Set`;
}

function getItemMaterialTierNum(item: ItemDef): number | null {
  const mat = item.materialId ? contentRegistry.materials.get(item.materialId) : undefined;
  if (mat && Number.isFinite(mat.tierIndex)) return mat.tierIndex;
  for (const tag of item.tags) {
    const m = /^t(\d+)$/i.exec(tag);
    if (m) return Number(m[1]);
  }
  return null;
}

const DEV_TABS: { id: DevTabId; label: string; icon: typeof Sparkles }[] = [
  { id: 'simulation', label: 'Simulation', icon: StepForward },
  { id: 'character', label: 'Character', icon: User },
  { id: 'currencies', label: 'Currencies', icon: Coins },
  { id: 'items', label: 'Items & Sets', icon: Package },
  { id: 'unlocks', label: 'Unlocks', icon: Unlock },
  { id: 'combat_world', label: 'Combat & World', icon: Swords },
  { id: 'skills', label: 'Skills & Craft', icon: Wrench },
  { id: 'system', label: 'Save & System', icon: Shield },
];

export interface DevToolsPanelProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onStepTicks: (ticks: number, isOffline?: boolean) => void;
  onSimulateOffline: (ticks: number) => void;
  onResetSeed: () => void;
  onNewSave: () => void;
  eventLog: SimEvent[];
  lintReport: ContentLintReport | null;
  initialTab?: DevTabId;
}

export function DevToolsPanel({
  saveState,
  activeChar,
  sendIntent,
  onStepTicks,
  onSimulateOffline,
  onResetSeed,
  onNewSave,
  eventLog,
  lintReport,
  initialTab = 'simulation',
}: DevToolsPanelProps) {
  const [activeTab, setActiveTab] = useState<DevTabId>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  // Item & Set spawning
  const allItems = useMemo(() => contentRegistry.items.all(), []);
  const allSets = useMemo(() => contentRegistry.sets.all(), []);
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const allRaces = useMemo(() => contentRegistry.races.all(), []);
  const allClasses = useMemo(() => contentRegistry.classes.all(), []);
  const allQuests = useMemo(() => contentRegistry.quests.all(), []);
  const allEvents = useMemo(() => contentRegistry.worldEvents.all(), []);
  const allFactions = useMemo(() => contentRegistry.factions.all(), []);

  const [itemCategory, setItemCategory] = useState<DevItemCategoryId>('all');
  const [itemLadderFilter, setItemLadderFilter] = useState<'all' | MaterialDef['ladder']>('all');
  const [itemSlotFilter, setItemSlotFilter] = useState<'all' | EquipSlotId>('all');
  const [itemSearch, setItemSearch] = useState('');
  const [showAllFilteredItems, setShowAllFilteredItems] = useState(false);
  const [devSpawnItemId, setDevSpawnItemId] = useState<string>(allItems[0]?.id ?? 'item_birch_log');
  const [devSpawnTier, setDevSpawnTier] = useState<ItemTierId>('rare');
  const [devSpawnQty, setDevSpawnQty] = useState<string>('10');
  const [devSpawnDur, setDevSpawnDur] = useState<string>('');

  const [setCategory, setSetCategory] = useState<DevSetCategoryId>('all');
  const [setSearch, setSetSearch] = useState('');
  const [devSetId, setDevSetId] = useState<string>(allSets[0]?.id ?? '');
  const [devSetTier, setDevSetTier] = useState<ItemTierId>('epic');
  const [devSetDur, setDevSetDur] = useState<string>('');
  const [devSetAutoEquip, setDevSetAutoEquip] = useState(true);
  const [setMaterialTierFilter, setSetMaterialTierFilter] = useState<'all' | number>('all');

  // Skill & Class controls (Lv 1–500)
  const [skillSearch, setSkillSearch] = useState('');
  const [devSkillId, setDevSkillId] = useState<string>(allSkills[0]?.id ?? 'woodcutting');
  const [devSkillLevel, setDevSkillLevel] = useState<string>('100');
  const [devSkillXp, setDevSkillXp] = useState<string>('50000');
  const [devAllSkillsLevel, setDevAllSkillsLevel] = useState<string>('100');
  const [devClassLevel, setDevClassLevel] = useState<string>('40');

  // Character field controls
  const [devName, setDevName] = useState(activeChar.name);
  const [devRaceId, setDevRaceId] = useState(activeChar.raceId);
  const [devClassId, setDevClassId] = useState(activeChar.classId);

  // Currency controls
  const [devCurrencyAmount, setDevCurrencyAmount] = useState('10000');
  const [devFactionId, setDevFactionId] = useState(allFactions[0]?.id ?? 'valerian_crown');
  const [devAccountLevel, setDevAccountLevel] = useState(String(saveState.account.accountLevel));

  // Quest & World controls
  const [devQuestId, setDevQuestId] = useState(allQuests[0]?.id ?? '');
  const [devEventId, setDevEventId] = useState(allEvents[0]?.id ?? '');
  const [devFrontierSector, setDevFrontierSector] = useState<FrontierSectorId>('north');
  const [devFrontierCount, setDevFrontierCount] = useState('3');
  const [devBankAdd, setDevBankAdd] = useState('40');

  // Inline destructive confirmation state
  const [confirmAction, setConfirmAction] = useState<
    null | 'clear_inventory' | 'clear_bank' | 'clear_overflow' | 'reset_seed' | 'new_save'
  >(null);

  const itemCategoryCounts = useMemo(() => {
    const counts: Record<DevItemCategoryId, number> = {
      all: allItems.length,
      materials: 0,
      components: 0,
      weapons: 0,
      armor: 0,
      jewelry: 0,
      tools: 0,
      consumables: 0,
      quest_special: 0,
    };
    for (const it of allItems) {
      counts[classifyDevItemCategory(it)] += 1;
    }
    return counts;
  }, [allItems]);

  const setCategoryCounts = useMemo(() => {
    const counts: Record<DevSetCategoryId, number> = {
      all: allSets.length,
      base_class: 0,
      subclass: 0,
      weapon: 0,
      non_combat: 0,
      generic: 0,
    };
    for (const st of allSets) {
      counts[classifyDevSetCategory(st)] += 1;
    }
    return counts;
  }, [allSets]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return allItems.filter((it) => {
      if (itemCategory !== 'all' && classifyDevItemCategory(it) !== itemCategory) return false;
      if (itemSlotFilter !== 'all' && it.equipSlot !== itemSlotFilter) return false;
      if (itemLadderFilter !== 'all') {
        const mat = it.materialId ? contentRegistry.materials.get(it.materialId) : undefined;
        if (!mat || mat.ladder !== itemLadderFilter) return false;
      }
      if (!q) return true;
      const name = contentRegistry.strings.t(it.nameKey).toLowerCase();
      return (
        name.includes(q) ||
        it.id.toLowerCase().includes(q) ||
        it.kind.includes(q) ||
        (it.equipSlot && it.equipSlot.includes(q)) ||
        it.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [allItems, itemCategory, itemLadderFilter, itemSlotFilter, itemSearch]);

  const visibleItems = useMemo(
    () => (showAllFilteredItems || filteredItems.length <= 150 ? filteredItems : filteredItems.slice(0, 150)),
    [filteredItems, showAllFilteredItems]
  );

  const filteredSets = useMemo(() => {
    const q = setSearch.trim().toLowerCase();
    return allSets.filter((s) => {
      if (setCategory !== 'all' && classifyDevSetCategory(s) !== setCategory) return false;
      if (!q) return true;
      const name = contentRegistry.strings.t(s.nameKey).toLowerCase();
      return name.includes(q) || s.id.toLowerCase().includes(q) || s.archetypeTag.includes(q);
    });
  }, [allSets, setCategory, setSearch]);

  const selectedSetDef = useMemo(
    () => filteredSets.find((s) => s.id === devSetId) ?? contentRegistry.sets.get(devSetId) ?? filteredSets[0],
    [filteredSets, devSetId]
  );

  const selectedSetPieces = useMemo(() => {
    if (!selectedSetDef) return [];
    const items = selectedSetDef.pieceItemIds
      .map((pid) => contentRegistry.items.get(pid))
      .filter((it): it is ItemDef => Boolean(it));
    if (selectedSetDef.archetypeTag === 'non_combat_unified' && setMaterialTierFilter !== 'all') {
      return items.filter((it) => getItemMaterialTierNum(it) === setMaterialTierFilter);
    }
    return items;
  }, [selectedSetDef, setMaterialTierFilter]);

  const filteredSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    if (!q) return allSkills;
    return allSkills.filter((sk) => {
      const name = contentRegistry.strings.t(sk.nameKey).toLowerCase();
      return name.includes(q) || sk.id.toLowerCase().includes(q);
    });
  }, [allSkills, skillSearch]);

  const simSpeed = saveState.settings.simSpeedMultiplier ?? 1;
  const cheats: DevCheatFlags = saveState.settings.devCheats ?? {};

  const toggleCheat = (key: keyof DevCheatFlags) => {
    sendIntent({
      type: 'DEV_SET_CHEAT_FLAGS',
      patch: { [key]: !cheats[key] },
    });
  };

  const selectedClassDef = contentRegistry.classes.get(activeChar.classId);

  const visibleTabs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return DEV_TABS;
    return DEV_TABS.filter((t) => t.label.toLowerCase().includes(q) || t.id.includes(q));
  }, [searchQuery]);

  return (
    <div
      data-testid="dev-tools-expanded-panel"
      className="p-4 sm:p-5 border-t border-[var(--border-hairline)] space-y-4"
    >
      {/* Search + 8-Section Tab Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 max-w-xs">
          <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Filter developer sections"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter dev sections..."
            className="w-full min-h-[34px] pl-8 pr-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`dev-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: SIMULATION & TIME */}
      {activeTab === 'simulation' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--accent-gold)]">
                Simulation Speed Multiplier (1× – 20×)
              </span>
              <div className="flex items-center gap-2 font-mono-num">
                <strong className="text-sm text-[var(--accent-gold)]">{simSpeed}×</strong>
                {[1, 2, 5, 10, 20].map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => sendIntent({ type: 'SET_SIM_SPEED', multiplier: mult })}
                    className="min-h-[26px] px-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] hover:border-[var(--accent-gold)]"
                  >
                    {mult}×
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              aria-label="Simulation Speed Multiplier"
              min={1}
              max={20}
              step={1}
              value={simSpeed}
              onChange={(e) =>
                sendIntent({ type: 'SET_SIM_SPEED', multiplier: Number(e.target.value) })
              }
              className="w-full accent-[var(--accent-gold)]"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Tick Stepping &amp; Offline Fast-Forward
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onStepTicks(1)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num flex items-center gap-1"
              >
                <StepForward className="h-3.5 w-3.5" /> +1t
              </button>
              <button
                type="button"
                onClick={() => onStepTicks(10)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num"
              >
                +10t (1s)
              </button>
              <button
                type="button"
                onClick={() => onStepTicks(600)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num"
              >
                +1m (600t)
              </button>
              <button
                type="button"
                onClick={() => onSimulateOffline(36_000)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-mono-num font-semibold"
              >
                +1h Offline
              </button>
              <button
                type="button"
                onClick={() => onSimulateOffline(216_000)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-mono-num font-semibold"
              >
                +6h Offline
              </button>
              <button
                type="button"
                onClick={() => onSimulateOffline(OFFLINE_MAX_TICKS)}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-mono-num font-bold"
              >
                +48h Offline
              </button>
            </div>
          </div>

          {/* Quick Cheat Flag Toggles */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Global Sandbox Cheat Flags
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {(
                [
                  ['godMode', 'God Mode (Immune to Death)'],
                  ['oneShot', 'One-Shot Enemies'],
                  ['noCooldowns', 'Zero Ability Cooldowns'],
                  ['infiniteResources', 'Infinite Combat Resources'],
                  ['instantActions', 'Instant Actions (1s Cycles)'],
                  ['zeroFailure', '100% Success (Zero Failure)'],
                  ['forceTranscendent', 'Force Transcendent Drops/Crafts'],
                  ['ignoreRequirements', 'Ignore Skill/Station/Input Reqs'],
                ] as const
              ).map(([flag, label]) => (
                <label
                  key={flag}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(cheats[flag])}
                    onChange={() => toggleCheat(flag)}
                    className="accent-[var(--accent-gold)] h-4 w-4"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: CHARACTER EDITOR */}
      {activeTab === 'character' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Identity, Race, Class &amp; Subclass
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Dev character name"
                value={devName}
                onChange={(e) => setDevName(e.target.value)}
                className="flex-1 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
              />
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_SET_CHARACTER_FIELD', name: devName })}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Rename
              </button>
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Dev race select"
                value={devRaceId}
                onChange={(e) => setDevRaceId(e.target.value)}
                className="flex-1 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {allRaces.map((r) => (
                  <option key={r.id} value={r.id}>
                    {contentRegistry.strings.t(r.nameKey)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_SET_CHARACTER_FIELD', raceId: devRaceId })}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Set Race
              </button>
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Dev class select"
                value={devClassId}
                onChange={(e) => setDevClassId(e.target.value)}
                className="flex-1 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {allClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {contentRegistry.strings.t(c.nameKey)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_SET_CHARACTER_FIELD', classId: devClassId })}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Set Class
              </button>
            </div>
            {selectedClassDef && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedClassDef.subclasses.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      sendIntent({ type: 'DEV_SET_CHARACTER_FIELD', subclassId: sub.id })
                    }
                    className="min-h-[30px] px-2.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-semibold"
                  >
                    Force {contentRegistry.strings.t(sub.nameKey)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => sendIntent({ type: 'DEV_SET_CHARACTER_FIELD', subclassId: null })}
                  className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                >
                  Clear Subclass
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Class Level (1 – {MAX_LEVEL}) &amp; Quick Presets
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={MAX_LEVEL}
                aria-label="Dev class level"
                value={devClassLevel}
                onChange={(e) => setDevClassLevel(e.target.value)}
                className="w-24 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_SET_CLASS_LEVEL',
                    level: Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(devClassLevel) || 1))),
                  })
                }
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Set Active Class Lv
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[20, 40, 100, 200, 400, 500].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => sendIntent({ type: 'DEV_SET_CLASS_LEVEL', level: lv })}
                  className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono-num hover:border-[var(--accent-gold)]"
                >
                  Class Lv {lv}
                </button>
              ))}
            </div>
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
              <div className="font-semibold text-[var(--text-secondary)]">
                Lv500 Talent Sandbox Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['max_sub_a', 'Max Subclass A'],
                    ['max_sub_b', 'Max Subclass B'],
                    ['hybrid_80_80', 'Hybrid 80/80'],
                    ['full_mastery', 'Full Mastery'],
                    ['reset_all', 'Reset All'],
                  ] as const
                ).map(([presetId, label]) => (
                  <button
                    key={presetId}
                    type="button"
                    data-testid={`dev-talent-preset-${presetId}`}
                    onClick={() =>
                      sendIntent({ type: 'DEV_APPLY_TALENT_PRESET', preset: presetId })
                    }
                    className={`min-h-[30px] px-2.5 rounded-lg border font-semibold ${
                      presetId === 'reset_all'
                        ? 'border-red-500/40 bg-red-500/10 text-red-300'
                        : 'border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_COMBAT_ACTION', action: 'full_heal' })}
                className="min-h-[32px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold"
              >
                Full Heal + Restore Resources
              </button>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_REPAIR_ALL' })}
                className="min-h-[32px] px-3 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-semibold"
              >
                Repair All Gear (100%)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: CURRENCIES & META */}
      {activeTab === 'currencies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Grant Gold, Endgame Currencies &amp; Legacy Points
            </div>
            <div className="flex gap-2 items-center">
              <span className="text-[var(--text-secondary)]">Amount:</span>
              <input
                type="number"
                min={1}
                aria-label="Dev currency amount"
                value={devCurrencyAmount}
                onChange={(e) => setDevCurrencyAmount(e.target.value)}
                className="w-32 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['carried_gold', '+Carried Gold'],
                  ['bank_gold', '+Bank Gold'],
                  ['resonance', '+Resonance'],
                  ['relic_shards', '+Relic Shards'],
                  ['legacy_points', '+Legacy Points'],
                ] as const
              ).map(([cur, label]) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() =>
                    sendIntent({
                      type: 'DEV_GRANT_CURRENCY',
                      currency: cur,
                      amount: Math.max(1, Math.floor(Number(devCurrencyAmount) || 1000)),
                    })
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <select
                aria-label="Dev faction select"
                value={devFactionId}
                onChange={(e) => setDevFactionId(e.target.value)}
                className="flex-1 min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {allFactions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {contentRegistry.strings.t(f.nameKey)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_GRANT_CURRENCY',
                    currency: 'faction_tokens',
                    factionId: devFactionId,
                    amount: Math.max(1, Math.floor(Number(devCurrencyAmount) || 100)),
                  })
                }
                className="min-h-[32px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] font-bold"
              >
                +Faction Tokens
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Account Level &amp; Bank Capacity
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={MAX_LEVEL}
                aria-label="Dev account level"
                value={devAccountLevel}
                onChange={(e) => setDevAccountLevel(e.target.value)}
                className="w-24 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_SET_ACCOUNT_LEVEL',
                    level: Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(devAccountLevel) || 1))),
                  })
                }
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Set Account Level
              </button>
            </div>
            <div className="flex gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <input
                type="number"
                min={1}
                max={500}
                aria-label="Dev expand bank slots"
                value={devBankAdd}
                onChange={(e) => setDevBankAdd(e.target.value)}
                className="w-24 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_EXPAND_BANK',
                    addSlots: Math.max(1, Math.floor(Number(devBankAdd) || 20)),
                  })
                }
                className="min-h-[34px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] font-bold"
              >
                +Bank Slots (Now {saveState.sharedBank.maxSlots})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: ITEMS & EQUIPMENT SETS */}
      {activeTab === 'items' && (
        <div className="space-y-4 text-xs">
          {/* A. Organized Spawn Item Menu (100% Registry Coverage — All 1,323+ Items) */}
          <div
            data-testid="dev-spawn-item-panel"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">
                Spawn Any Item ({allItems.length} Registry Items · {filteredItems.length} Matching)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  Rarity:
                  <select
                    aria-label="Dev spawn tier"
                    value={devSpawnTier}
                    onChange={(e) => setDevSpawnTier(e.target.value as ItemTierId)}
                    className="min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize text-[var(--text-primary)]"
                  >
                    {ALL_ITEM_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  Qty:
                  <input
                    type="number"
                    min={1}
                    aria-label="Dev spawn quantity"
                    value={devSpawnQty}
                    onChange={(e) => setDevSpawnQty(e.target.value)}
                    className="w-16 min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num text-[var(--text-primary)]"
                  />
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  Dur:
                  <input
                    type="number"
                    min={0}
                    placeholder="Auto"
                    aria-label="Dev spawn durability"
                    value={devSpawnDur}
                    onChange={(e) => setDevSpawnDur(e.target.value)}
                    className="w-16 min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num text-[var(--text-primary)]"
                  />
                </label>
              </div>
            </div>

            {/* Category Sub-Menu Tabs with Exact Counts */}
            <div className="flex flex-wrap gap-1">
              {DEV_ITEM_CATEGORIES.map((cat) => {
                const active = itemCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`dev-item-cat-${cat.id}`}
                    onClick={() => {
                      setItemCategory(cat.id);
                      setShowAllFilteredItems(false);
                    }}
                    className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat.label} ({itemCategoryCounts[cat.id]})
                  </button>
                );
              })}
            </div>

            {/* Search + Material Ladder + Equip Slot Filters */}
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Search dev items"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search any item by name, ID, or tag..."
                className="flex-1 min-w-[180px] min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
              />
              <select
                aria-label="Filter items by material ladder"
                value={itemLadderFilter}
                onChange={(e) => setItemLadderFilter(e.target.value as 'all' | MaterialDef['ladder'])}
                className="min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize"
              >
                <option value="all">All Material Ladders</option>
                <option value="metal">Metal</option>
                <option value="wood">Wood</option>
                <option value="stone">Stone</option>
                <option value="gem">Gem</option>
                <option value="hide">Hide</option>
                <option value="fiber">Fiber</option>
                <option value="herb">Herb</option>
                <option value="fish">Fish</option>
                <option value="magical">Magical</option>
              </select>
              <select
                aria-label="Filter items by equip slot"
                value={itemSlotFilter}
                onChange={(e) => setItemSlotFilter(e.target.value as 'all' | EquipSlotId)}
                className="min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                <option value="all">All Slots</option>
                {(Object.entries(EQUIP_SLOT_LABELS) as [EquipSlotId, string][]).map(([slotId, label]) => (
                  <option key={slotId} value={slotId}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Select + Spawn Bar */}
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Dev spawn item"
                value={
                  filteredItems.some((i) => i.id === devSpawnItemId)
                    ? devSpawnItemId
                    : (filteredItems[0]?.id ?? devSpawnItemId)
                }
                onChange={(e) => setDevSpawnItemId(e.target.value)}
                className="flex-1 min-w-[200px] min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {visibleItems.map((it) => {
                  const tierNum = getItemMaterialTierNum(it);
                  return (
                    <option key={it.id} value={it.id}>
                      {contentRegistry.strings.t(it.nameKey)} [{it.kind}
                      {it.equipSlot ? ` · ${EQUIP_SLOT_LABELS[it.equipSlot]}` : ''}
                      {tierNum ? ` · Tier ${tierNum}` : ''}]
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={() => {
                  const targetId = filteredItems.some((i) => i.id === devSpawnItemId)
                    ? devSpawnItemId
                    : (filteredItems[0]?.id ?? devSpawnItemId);
                  if (!targetId) return;
                  sendIntent({
                    type: 'DEV_SPAWN_ITEM',
                    itemId: targetId,
                    tier: devSpawnTier,
                    quantity: Math.max(1, Math.floor(Number(devSpawnQty) || 1)),
                    ...(devSpawnDur.trim() !== ''
                      ? { durability: Math.max(0, Math.floor(Number(devSpawnDur))) }
                      : {}),
                  });
                }}
                className="min-h-[34px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Spawn Selected
              </button>
            </div>

            {/* Scrollable Filtered Item Catalog with Direct Spawn Buttons */}
            <div className="max-h-56 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              {visibleItems.length === 0 ? (
                <div className="p-3 text-center text-[var(--text-secondary)]">
                  No items match the current filters.
                </div>
              ) : (
                visibleItems.map((it) => {
                  const tierNum = getItemMaterialTierNum(it);
                  return (
                    <div
                      key={it.id}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated)]/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate text-[var(--text-primary)]">
                          {contentRegistry.strings.t(it.nameKey)}
                        </div>
                        <div className="text-[10px] font-mono-num text-[var(--text-secondary)] flex flex-wrap gap-1.5">
                          <span>{it.id}</span>
                          <span>· {it.kind}</span>
                          {it.equipSlot && <span>· {EQUIP_SLOT_LABELS[it.equipSlot]}</span>}
                          {tierNum !== null && <span>· Tier {tierNum}</span>}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          sendIntent({
                            type: 'DEV_SPAWN_ITEM',
                            itemId: it.id,
                            tier: devSpawnTier,
                            quantity: Math.max(1, Math.floor(Number(devSpawnQty) || 1)),
                            ...(devSpawnDur.trim() !== ''
                              ? { durability: Math.max(0, Math.floor(Number(devSpawnDur))) }
                              : {}),
                          })
                        }
                        className="shrink-0 min-h-[28px] px-2.5 rounded-md border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold hover:bg-[var(--accent-gold)] hover:text-[var(--accent-gold-fg)]"
                      >
                        Spawn ×{Math.max(1, Math.floor(Number(devSpawnQty) || 1))}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            {filteredItems.length > visibleItems.length && (
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>
                  Showing {visibleItems.length} of {filteredItems.length} matching items (use search/category filters or show all).
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllFilteredItems(true)}
                  className="px-2.5 py-1 rounded-md border border-[var(--accent-gold)]/45 text-[var(--accent-gold)] font-semibold"
                >
                  Show All {filteredItems.length} Items
                </button>
              </div>
            )}
          </div>

          {/* B. Revamped Equipment Set Spawner (93 Sets — Piece Grid + Individual & Full Set Spawn) */}
          <div
            data-testid="dev-spawn-set-panel"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">
                Spawn Equipment Set or Individual Pieces ({allSets.length} Sets)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  Rarity:
                  <select
                    aria-label="Dev set tier"
                    value={devSetTier}
                    onChange={(e) => setDevSetTier(e.target.value as ItemTierId)}
                    className="min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize text-[var(--text-primary)]"
                  >
                    {ALL_ITEM_TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  Dur:
                  <input
                    type="number"
                    min={0}
                    placeholder="Auto"
                    aria-label="Dev set durability"
                    value={devSetDur}
                    onChange={(e) => setDevSetDur(e.target.value)}
                    className="w-16 min-h-[30px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num text-[var(--text-primary)]"
                  />
                </label>
              </div>
            </div>

            {/* Set Category Tabs */}
            <div className="flex flex-wrap gap-1">
              {DEV_SET_CATEGORIES.map((cat) => {
                const active = setCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`dev-set-cat-${cat.id}`}
                    onClick={() => {
                      setSetCategory(cat.id);
                      setSetMaterialTierFilter('all');
                    }}
                    className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat.label} ({setCategoryCounts[cat.id]})
                  </button>
                );
              })}
            </div>

            {/* Set Search + Dropdown + Spawn Full Set Bar */}
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Search equipment sets"
                value={setSearch}
                onChange={(e) => setSetSearch(e.target.value)}
                placeholder="Search sets (warrior, pathfinder, 2h, subclass)..."
                className="flex-1 min-w-[160px] min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
              />
              <select
                aria-label="Dev equipment set"
                value={selectedSetDef?.id ?? ''}
                onChange={(e) => {
                  setDevSetId(e.target.value);
                  setSetMaterialTierFilter('all');
                }}
                className="flex-1 min-w-[200px] min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {filteredSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {contentRegistry.strings.t(s.nameKey)} (
                    {s.archetypeTag === 'non_combat_unified'
                      ? '10pc · All Non-Combat'
                      : `${s.pieceItemIds.length}pc · Band ${s.progressionBand}`}
                    )
                  </option>
                ))}
              </select>
            </div>

            {selectedSetDef && (
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                      {contentRegistry.strings.t(selectedSetDef.nameKey)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {getSetPieceRoleLabel(selectedSetDef)} · {selectedSetDef.pieceItemIds.length}{' '}
                      piece{selectedSetDef.pieceItemIds.length === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
                      <input
                        type="checkbox"
                        checked={devSetAutoEquip}
                        onChange={(e) => setDevSetAutoEquip(e.target.checked)}
                        className="accent-[var(--accent-gold)]"
                      />
                      Auto-Equip
                    </label>
                    <button
                      type="button"
                      data-testid="dev-spawn-full-set-btn"
                      onClick={() =>
                        sendIntent({
                          type: 'DEV_SPAWN_EQUIPMENT_SET',
                          setId: selectedSetDef.id,
                          tier: devSetTier,
                          autoEquip: devSetAutoEquip,
                        })
                      }
                      className="min-h-[32px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
                    >
                      Spawn Full Set
                    </button>
                  </div>
                </div>

                {/* Optional Material Tier filter for Unified Pathfinder (12 tiers x 10 slots = 120 pieces) */}
                {selectedSetDef.archetypeTag === 'non_combat_unified' && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSetMaterialTierFilter('all')}
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        setMaterialTierFilter === 'all'
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      All Tiers (120)
                    </button>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((tierNum) => (
                      <button
                        key={tierNum}
                        type="button"
                        onClick={() => setSetMaterialTierFilter(tierNum)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono-num font-semibold ${
                          setMaterialTierFilter === tierNum
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        Tier {tierNum}
                      </button>
                    ))}
                  </div>
                )}

                {/* All Individual Pieces in Selected Set */}
                <div
                  data-testid="dev-set-piece-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5"
                >
                  {selectedSetPieces.map((piece) => {
                    const slotLabel = piece.equipSlot
                      ? `${EQUIP_SLOT_LABELS[piece.equipSlot]}${piece.isTwoHanded ? ' (2H)' : ''}`
                      : piece.kind;
                    const tierNum = getItemMaterialTierNum(piece);
                    return (
                      <div
                        key={piece.id}
                        data-testid={`dev-set-piece-${piece.id}`}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="font-semibold truncate text-[var(--text-primary)]">
                            {contentRegistry.strings.t(piece.nameKey)}
                          </div>
                          <div className="text-[10px] text-[var(--text-secondary)] flex flex-wrap gap-1.5">
                            <span className="font-semibold text-[var(--accent-gold)]">
                              {slotLabel}
                            </span>
                            {tierNum !== null && <span className="font-mono-num">· Tier {tierNum}</span>}
                            <span className="capitalize">· {devSetTier}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid={`dev-spawn-piece-${piece.id}`}
                          onClick={() =>
                            sendIntent({
                              type: 'DEV_SPAWN_ITEM',
                              itemId: piece.id,
                              tier: devSetTier,
                              quantity: 1,
                              ...(devSetDur.trim() !== ''
                                ? { durability: Math.max(0, Math.floor(Number(devSetDur))) }
                                : {}),
                            })
                          }
                          className="shrink-0 min-h-[28px] px-2.5 rounded-md border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold hover:bg-[var(--accent-gold)] hover:text-[var(--accent-gold-fg)]"
                        >
                          Spawn
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Container Maintenance */}
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-300 font-semibold">
              <AlertTriangle className="h-4 w-4" />
              Container Tools (Destructive actions ask confirmation)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_REPAIR_ALL' })}
                className="min-h-[32px] px-3 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 font-semibold"
              >
                Repair All (100%)
              </button>
              {(['clear_inventory', 'clear_bank', 'clear_overflow'] as const).map((act) => {
                const label =
                  act === 'clear_inventory'
                    ? 'Clear Bag'
                    : act === 'clear_bank'
                      ? 'Clear Bank'
                      : 'Clear Overflow';
                const target =
                  act === 'clear_inventory'
                    ? 'inventory'
                    : act === 'clear_bank'
                      ? 'bank'
                      : 'overflow';
                return confirmAction === act ? (
                  <span key={act} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        sendIntent({ type: 'DEV_CLEAR_CONTAINER', target });
                        setConfirmAction(null);
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-red-500 text-white font-bold"
                    >
                      Confirm {label}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="min-h-[32px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setConfirmAction(act)}
                    className="min-h-[32px] px-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 font-semibold"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: UNLOCKS */}
      {activeTab === 'unlocks' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3 text-xs">
          <div className="font-semibold text-[var(--text-secondary)]">
            One-Click Progression Unlocks
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['everything', 'Unlock EVERYTHING'],
                ['classes', 'All 20 Classes'],
                ['recipes', 'All Recipes'],
                ['passives', 'All Passive Slots & Activities'],
                ['regions', 'All Anchor Regions + Frontier'],
                ['lore', 'All Codex Lore'],
                ['world_tiers', 'All 10 World Tiers'],
                ['achievements', 'All Achievements & Automations'],
              ] as const
            ).map(([scope, label]) => (
              <button
                key={scope}
                type="button"
                onClick={() => sendIntent({ type: 'DEV_UNLOCK_ALL', scope })}
                className={`min-h-[34px] px-3 rounded-lg font-bold ${
                  scope === 'everything'
                    ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 6: COMBAT & WORLD */}
      {activeTab === 'combat_world' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Combat Actions &amp; Quest Manipulation
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_COMBAT_ACTION', action: 'full_heal' })}
                className="min-h-[32px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold"
              >
                Full Heal
              </button>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_COMBAT_ACTION', action: 'force_kill' })}
                className="min-h-[32px] px-3 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 font-semibold"
              >
                Force Kill Current Enemy
              </button>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_COMBAT_ACTION', action: 'reset_deaths' })}
                className="min-h-[32px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
              >
                Reset Combat Deaths
              </button>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
              <select
                aria-label="Dev quest select"
                value={devQuestId}
                onChange={(e) => setDevQuestId(e.target.value)}
                className="w-full min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {allQuests.map((q) => (
                  <option key={q.id} value={q.id}>
                    {contentRegistry.strings.t(q.nameKey)}
                  </option>
                ))}
              </select>
              <div className="flex gap-1.5">
                {(['start', 'complete', 'reset'] as const).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() =>
                      sendIntent({ type: 'DEV_QUEST_ACTION', questId: devQuestId, action: act })
                    }
                    className="flex-1 min-h-[30px] px-2 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-semibold capitalize"
                  >
                    {act} Quest
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              World Events &amp; Procedural Frontier Generator
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Dev world event"
                value={devEventId}
                onChange={(e) => setDevEventId(e.target.value)}
                className="flex-1 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {allEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {contentRegistry.strings.t(ev.nameKey)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => sendIntent({ type: 'DEV_TRIGGER_WORLD_EVENT', eventId: devEventId })}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Toggle Event
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <select
                aria-label="Dev frontier sector"
                value={devFrontierSector}
                onChange={(e) => setDevFrontierSector(e.target.value as FrontierSectorId)}
                className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize"
              >
                <option value="north">North</option>
                <option value="east">East</option>
                <option value="south">South</option>
                <option value="west">West</option>
              </select>
              <input
                type="number"
                min={1}
                max={20}
                aria-label="Dev frontier count"
                value={devFrontierCount}
                onChange={(e) => setDevFrontierCount(e.target.value)}
                className="w-16 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_EXPAND_FRONTIER_BATCH',
                    sector: devFrontierSector,
                    count: Math.max(1, Math.min(20, Math.floor(Number(devFrontierCount) || 1))),
                  })
                }
                className="flex-1 min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Generate Frontier Regions
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 7: SKILLS & CRAFTING (Lv 1–500) */}
      {activeTab === 'skills' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-3 text-xs">
          <div className="font-semibold text-[var(--text-secondary)]">
            Set Skill Level &amp; XP (1 – {MAX_LEVEL}) across all {allSkills.length} Skills
          </div>
          <input
            type="text"
            aria-label="Search dev skills"
            value={skillSearch}
            onChange={(e) => setSkillSearch(e.target.value)}
            placeholder="Search skill..."
            className="w-full max-w-xs min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
          />
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Dev target skill"
              value={devSkillId}
              onChange={(e) => setDevSkillId(e.target.value)}
              className="flex-1 min-w-[160px] min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
            >
              {filteredSkills.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {contentRegistry.strings.t(sk.nameKey)} (Lv {activeChar.skills[sk.id]?.level ?? 1})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={MAX_LEVEL}
              aria-label="Dev skill level"
              value={devSkillLevel}
              onChange={(e) => setDevSkillLevel(e.target.value)}
              className="w-20 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
            />
            <button
              type="button"
              onClick={() =>
                sendIntent({
                  type: 'DEV_SET_SKILL_LEVEL',
                  skillId: devSkillId,
                  level: Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(devSkillLevel) || 1))),
                })
              }
              className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
            >
              Set Skill
            </button>
            <input
              type="number"
              min={1}
              aria-label="Dev skill xp"
              value={devSkillXp}
              onChange={(e) => setDevSkillXp(e.target.value)}
              className="w-28 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
            />
            <button
              type="button"
              onClick={() =>
                sendIntent({
                  type: 'DEV_SET_SKILL_XP',
                  skillId: devSkillId,
                  xp: Math.max(1, Math.floor(Number(devSkillXp) || 1000)),
                })
              }
              className="min-h-[34px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold"
            >
              +Grant XP
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <span className="text-[11px] text-[var(--text-secondary)]">All 150 Skills:</span>
            <input
              type="number"
              min={1}
              max={MAX_LEVEL}
              aria-label="Dev all skills level"
              value={devAllSkillsLevel}
              onChange={(e) => setDevAllSkillsLevel(e.target.value)}
              className="w-20 min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
            />
            <button
              type="button"
              onClick={() =>
                sendIntent({
                  type: 'DEV_SET_ALL_SKILLS_LEVEL',
                  level: Math.max(1, Math.min(MAX_LEVEL, Math.floor(Number(devAllSkillsLevel) || 1))),
                })
              }
              className="min-h-[32px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold"
            >
              Set All Skills
            </button>
            {[50, 100, 200, 400, 500].map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => sendIntent({ type: 'DEV_SET_ALL_SKILLS_LEVEL', level: lv })}
                className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-mono-num hover:border-[var(--accent-gold)]"
              >
                All Lv {lv}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 8: SAVE & SYSTEM DIAGNOSTICS */}
      {activeTab === 'system' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            {confirmAction === 'reset_seed' ? (
              <span className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetSeed();
                    setConfirmAction(null);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-amber-500 text-slate-950 font-bold"
                >
                  Confirm Reset Seed
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('reset_seed')}
                className="min-h-[38px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Seed
              </button>
            )}

            {confirmAction === 'new_save' ? (
              <span className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onNewSave();
                    setConfirmAction(null);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-red-500 text-white font-bold"
                >
                  Confirm Wipe &amp; New Save
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('new_save')}
                className="min-h-[38px] px-3.5 rounded-xl border border-red-500/40 bg-red-500/12 text-red-300 font-semibold"
              >
                New Save (Trigger First-Run Creation)
              </button>
            )}
          </div>

          {/* PRNG & Clock Diagnostics */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs font-mono-num space-y-1">
            <div>
              Tick: {saveState.totalTicks} ({formatTicksDuration(saveState.totalTicks)}) · Day{' '}
              {saveState.world.inWorldDay} · Content {saveState.contentVersion}
            </div>
            <div>
              PRNG: 0x
              {saveState.rngState
                .map((n) => (n >>> 0).toString(16).padStart(8, '0').toUpperCase())
                .join(':')} · Schema v{saveState.schemaVersion}
            </div>
            {lintReport && (
              <div>
                Content Linter: {lintReport.ok ? 'OK' : 'FAILED'} · {lintReport.issues.length}{' '}
                issues ({lintReport.stats.recipes} recipes, {lintReport.stats.items} items,{' '}
                {allSets.length} sets, {lintReport.stats.dagNodes} DAG nodes)
              </div>
            )}
            {lintReport && lintReport.issues.length > 0 && (
              <div className="text-red-300">
                {lintReport.issues.map(formatLintIssue).join(' | ')}
              </div>
            )}
          </div>

          {/* Asset Manifest Preview */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Asset Manifest ({Object.keys(ASSET_MANIFEST).length} entries)
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.values(ASSET_MANIFEST)
                .slice(0, 8)
                .map((entry) => (
                  <div
                    key={entry.imageKey}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 flex items-center gap-2 text-[11px]"
                  >
                    <AssetCrest imageKey={entry.imageKey} alt={entry.label} sizeClass="w-7 h-7" />
                    <span className="font-mono-num">{entry.imageKey}</span>
                  </div>
                ))}
            </div>
          </div>

          {/* Raw Simulation Event Stream */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Simulation Event Stream ({eventLog.length})
            </div>
            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {eventLog.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No recent events.</p>
              ) : (
                eventLog.slice(0, 30).map((ev, i) => (
                  <div
                    key={`${ev.type}_${i}`}
                    className="text-[11px] font-mono-num rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 border border-[var(--border-hairline)] truncate"
                  >
                    {JSON.stringify(ev)}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
