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
  FrontierSectorId,
  GameIntent,
  ItemTierId,
  SaveState,
  SimEvent,
} from '../types/schema';

type DevTabId =
  | 'simulation'
  | 'character'
  | 'currencies'
  | 'items'
  | 'unlocks'
  | 'combat_world'
  | 'skills'
  | 'system';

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
}: DevToolsPanelProps) {
  const [activeTab, setActiveTab] = useState<DevTabId>('simulation');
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

  const [itemSearch, setItemSearch] = useState('');
  const [devSpawnItemId, setDevSpawnItemId] = useState<string>(allItems[0]?.id ?? 'item_birch_log');
  const [devSpawnTier, setDevSpawnTier] = useState<ItemTierId>('rare');
  const [devSpawnQty, setDevSpawnQty] = useState<string>('10');
  const [devSpawnDur, setDevSpawnDur] = useState<string>('');

  const [setSearch, setSetSearch] = useState('');
  const [devSetId, setDevSetId] = useState<string>(allSets[0]?.id ?? '');
  const [devSetTier, setDevSetTier] = useState<ItemTierId>('epic');
  const [devSetAutoEquip, setDevSetAutoEquip] = useState(true);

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

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return allItems.slice(0, 120);
    return allItems
      .filter((it) => {
        const name = contentRegistry.strings.t(it.nameKey).toLowerCase();
        return name.includes(q) || it.id.toLowerCase().includes(q) || it.kind.includes(q);
      })
      .slice(0, 120);
  }, [allItems, itemSearch]);

  const filteredSets = useMemo(() => {
    const q = setSearch.trim().toLowerCase();
    if (!q) return allSets;
    return allSets.filter((s) => {
      const name = contentRegistry.strings.t(s.nameKey).toLowerCase();
      return name.includes(q) || s.id.toLowerCase().includes(q) || s.archetypeTag.includes(q);
    });
  }, [allSets, setSearch]);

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
                Simulation Speed Multiplier (1× – 50×)
              </span>
              <div className="flex items-center gap-2 font-mono-num">
                <strong className="text-sm text-[var(--accent-gold)]">{simSpeed}×</strong>
                {[1, 5, 10, 20, 50].map((mult) => (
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
              max={50}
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          {/* Individual Item Spawner */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Spawn Any Item ({allItems.length} total)
            </div>
            <input
              type="text"
              aria-label="Search dev items"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder="Search items by name or ID..."
              className="w-full min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
            />
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Dev spawn item"
                value={devSpawnItemId}
                onChange={(e) => setDevSpawnItemId(e.target.value)}
                className="flex-1 min-w-[160px] min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {filteredItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {contentRegistry.strings.t(it.nameKey)} ({it.kind})
                  </option>
                ))}
              </select>
              <select
                aria-label="Dev spawn tier"
                value={devSpawnTier}
                onChange={(e) => setDevSpawnTier(e.target.value as ItemTierId)}
                className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize"
              >
                {ALL_ITEM_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                aria-label="Dev spawn quantity"
                value={devSpawnQty}
                onChange={(e) => setDevSpawnQty(e.target.value)}
                className="w-20 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <input
                type="number"
                min={0}
                placeholder="Dur"
                aria-label="Dev spawn durability"
                value={devSpawnDur}
                onChange={(e) => setDevSpawnDur(e.target.value)}
                className="w-16 min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 font-mono-num"
              />
              <button
                type="button"
                onClick={() =>
                  sendIntent({
                    type: 'DEV_SPAWN_ITEM',
                    itemId: devSpawnItemId,
                    tier: devSpawnTier,
                    quantity: Math.max(1, Math.floor(Number(devSpawnQty) || 1)),
                    ...(devSpawnDur.trim() !== '' ? { durability: Math.max(0, Math.floor(Number(devSpawnDur))) } : {}),
                  })
                }
                className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Spawn
              </button>
            </div>
          </div>

          {/* Complete Equipment Set Spawner (93 Active Sets: 92 Combat/Generic + 1 Unified Non-Combat) */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
            <div className="font-semibold text-[var(--text-secondary)]">
              Spawn Full Equipment Set ({allSets.length} Sets)
            </div>
            <input
              type="text"
              aria-label="Search equipment sets"
              value={setSearch}
              onChange={(e) => setSetSearch(e.target.value)}
              placeholder="Search sets (warrior, pathfinder, 2h, subclass)..."
              className="w-full min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5"
            />
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Dev equipment set"
                value={devSetId}
                onChange={(e) => setDevSetId(e.target.value)}
                className="flex-1 min-w-[180px] min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
              >
                {filteredSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {contentRegistry.strings.t(s.nameKey)} (
                    {s.archetypeTag === 'non_combat_unified'
                      ? '10pc T1–T12 · All Non-Combat'
                      : `${s.pieceItemIds.length}pc · B${s.progressionBand}`}
                    )
                  </option>
                ))}
              </select>
              <select
                aria-label="Dev set tier"
                value={devSetTier}
                onChange={(e) => setDevSetTier(e.target.value as ItemTierId)}
                className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 capitalize"
              >
                {ALL_ITEM_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={devSetAutoEquip}
                  onChange={(e) => setDevSetAutoEquip(e.target.checked)}
                  className="accent-[var(--accent-gold)]"
                />
                Auto-Equip Set Pieces
              </label>
              <button
                type="button"
                disabled={!devSetId}
                onClick={() =>
                  sendIntent({
                    type: 'DEV_SPAWN_EQUIPMENT_SET',
                    setId: devSetId,
                    tier: devSetTier,
                    autoEquip: devSetAutoEquip,
                  })
                }
                className="min-h-[34px] px-3.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
              >
                Spawn Set
              </button>
            </div>
          </div>

          {/* Container Maintenance */}
          <div className="lg:col-span-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3.5 flex flex-wrap items-center justify-between gap-2">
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
