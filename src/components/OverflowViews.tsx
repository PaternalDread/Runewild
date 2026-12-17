import { useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Download,
  Eye,
  Flame,
  HelpCircle,
  Map as MapIcon,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Save,
  ScrollText,
  Settings as SettingsIcon,
  Shield,
  Sparkles,
  StepForward,
  Sun,
  Swords,
  Terminal,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ASSET_MANIFEST } from '../assets/manifest';
import { isHapticsSupported, soundEngine, triggerHaptic } from '../audio/soundEngine';
import { AssetCrest } from './AssetCrest';
import { EndgameView } from './EndgameView';
import { InteractiveWorldMap } from './InteractiveWorldMap';
import { MasterLoreCodex, type CodexNavigationTarget } from './MasterLoreCodex';
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import type { SaveMetaIndex } from '../persistence/atomicSave';
import { contentRegistry } from '../registry/contentRegistry';
import { formatLintIssue, lintContentBundle } from '../registry/linter';
import { formatTicksDuration } from '../sim/clock';
import { getFactionRankInfo, getFactionVendorOffers } from '../sim/factions';
import { ALL_ITEM_TIERS } from '../sim/inventoryRules';
import { OFFLINE_MAX_TICKS } from '../sim/offlineSummary';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  ItemTierId,
  SaveState,
  SettingsState,
  SimEvent,
} from '../types/schema';

export type OverflowRoute =
  | 'endgame'
  | 'quests'
  | 'lore'
  | 'map'
  | 'factions'
  | 'achievements'
  | 'settings';

interface OverflowSheetProps {
  open: boolean;
  activeRoute: OverflowRoute | null;
  onSelect: (route: OverflowRoute) => void;
  onClose: () => void;
}

const OVERFLOW_ITEMS: {
  id: OverflowRoute;
  label: string;
  subtitle: string;
  icon: typeof ScrollText;
}[] = [
  { id: 'endgame', label: 'Endgame & Meta', subtitle: 'Prestige, WT, Infinite & Duels', icon: Sparkles },
  { id: 'quests', label: 'Quests', subtitle: 'Journal & Anchor NPCs', icon: ScrollText },
  { id: 'lore', label: 'Lore Codex', subtitle: 'Kaeldrin & The Runewild', icon: BookOpen },
  { id: 'map', label: 'Map', subtitle: 'Regions & safety profiles', icon: MapIcon },
  { id: 'factions', label: 'Factions', subtitle: 'Standings & tokens', icon: Shield },
  { id: 'achievements', label: 'Achievements', subtitle: 'Milestones & unlocks', icon: Trophy },
  { id: 'settings', label: 'Settings', subtitle: 'Theme, saves & tools', icon: SettingsIcon },
];

export function OverflowSheetModal({
  open,
  activeRoute,
  onSelect,
  onClose,
}: OverflowSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="More Game Menus"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden pb-safe"
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold">More</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Explore quests, world codex, regions, factions, and preferences
            </p>
          </div>
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-2 gap-2.5">
          {OVERFLOW_ITEMS.map((item) => {
            const Icon = item.icon;
            const isSelected = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className={`min-h-[72px] rounded-2xl border p-3.5 text-left transition-colors flex items-start gap-3 ${
                  isSelected
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/55'
                }`}
              >
                <Icon className="h-5 w-5 text-[var(--accent-gold)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold truncate">{item.label}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const NOOP_INTENT: (intent: GameIntent) => void = () => {};

export function LoreCodexView({
  saveState,
  activeChar,
  sendIntent,
  initialTarget,
}: {
  saveState: SaveState;
  activeChar?: CharacterState;
  sendIntent?: (intent: GameIntent) => void;
  initialTarget?: CodexNavigationTarget | null;
}) {
  const resolvedChar =
    activeChar ??
    saveState.characters[saveState.activeCharacterId] ??
    Object.values(saveState.characters)[0];

  return (
    <MasterLoreCodex
      saveState={saveState}
      activeChar={resolvedChar}
      sendIntent={sendIntent ?? NOOP_INTENT}
      initialTarget={initialTarget}
    />
  );
}

export function WorldMapView({
  saveState,
  activeChar,
  sendIntent,
  onTravelToCombat,
  onOpenInCodex,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onTravelToCombat: (regionId?: ContentId) => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}) {
  return (
    <InteractiveWorldMap
      saveState={saveState}
      activeChar={activeChar}
      sendIntent={sendIntent}
      onTravelToCombat={onTravelToCombat}
      onOpenInCodex={
        onOpenInCodex
          ? (entryId, category) =>
              onOpenInCodex(entryId, category as CodexCategoryId | undefined)
          : undefined
      }
    />
  );
}

export function FactionsView({
  activeChar,
  sendIntent,
  onOpenInCodex,
}: {
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}) {
  const allFactions = useMemo(() => contentRegistry.factions.all(), []);
  const [selectedFactionId, setSelectedFactionId] = useState<ContentId>(
    allFactions[0]?.id ?? 'valerian_crown'
  );
  const selectedFaction =
    allFactions.find((f) => f.id === selectedFactionId) ?? allFactions[0];

  const selectedRep = selectedFaction ? activeChar.factionReputation[selectedFaction.id] ?? 0 : 0;
  const selectedTokens = selectedFaction ? activeChar.factionTokens[selectedFaction.id] ?? 0 : 0;
  const rankInfo = selectedFaction ? getFactionRankInfo(selectedFaction, selectedRep) : null;
  const vendorOffers = selectedFaction ? getFactionVendorOffers(selectedFaction.id) : [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">
              Factions &amp; Standing ({allFactions.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Reputation, diplomatic ties, and Faction Vendors tracked per character ({activeChar.name})
            </p>
          </div>
        </div>

        {/* All 10 Factions Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {allFactions.map((fac) => {
            const rep = activeChar.factionReputation[fac.id] ?? 0;
            const tokens = activeChar.factionTokens[fac.id] ?? 0;
            const rInfo = getFactionRankInfo(fac, rep);
            const active = selectedFaction?.id === fac.id;
            return (
              <button
                key={fac.id}
                type="button"
                onClick={() => setSelectedFactionId(fac.id)}
                className={`rounded-xl border p-2.5 text-left space-y-1 transition-colors ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                }`}
              >
                <div className="text-xs font-display font-bold truncate">
                  {contentRegistry.strings.t(fac.nameKey)}
                </div>
                <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                  Rank {rInfo.rank} · {rep} Rep · {tokens} Tkn
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Faction Detail + Relationships + Vendor */}
        {selectedFaction && rankInfo && (
          <div className="rounded-2xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  {contentRegistry.strings.t(selectedFaction.nameKey)}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {contentRegistry.strings.t(selectedFaction.philosophyKey)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num">
                <span>
                  Rank {rankInfo.rank}:{' '}
                  <strong className="text-[var(--accent-gold)]">
                    {contentRegistry.strings.t(rankInfo.nameKey)}
                  </strong>
                </span>
                <span>
                  Rep: <strong>{selectedRep}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5 text-emerald-400" />
                  Tokens: <strong className="text-emerald-400">{selectedTokens}</strong>
                </span>
                {onOpenInCodex && (
                  <button
                    type="button"
                    onClick={() => onOpenInCodex(selectedFaction.id, 'regions_factions')}
                    className="min-h-[30px] px-2.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <BookOpen className="h-3 w-3" />
                    Open in Codex
                  </button>
                )}
              </div>
            </div>

            {rankInfo.nextThreshold !== undefined && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
                  <span>Next Rank Progress</span>
                  <span>
                    {selectedRep} / {rankInfo.nextThreshold}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-gold)] origin-left"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, selectedRep / Math.max(1, rankInfo.nextThreshold)))})`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Diplomatic Relationships */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Diplomatic Ties
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num">
                {allFactions
                  .filter((other) => other.id !== selectedFaction.id)
                  .map((other) => {
                    const rel = selectedFaction.relationships[other.id] ?? 'neutral';
                    const relStyle =
                      rel === 'ally'
                        ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300'
                        : rel === 'war'
                          ? 'border-rose-600/60 bg-rose-600/15 text-rose-300'
                          : rel === 'hostile'
                            ? 'border-red-500/45 bg-red-500/12 text-red-300'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]';
                    return (
                      <span key={other.id} className={`px-2 py-0.5 rounded border capitalize ${relStyle}`}>
                        {contentRegistry.strings.t(other.nameKey)}: {rel}
                      </span>
                    );
                  })}
              </div>
            </div>

            {/* Faction Vendor Catalog */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Faction Quartermaster ({vendorOffers.length} Offers)
              </div>
              {selectedFaction.disposition === 'hostile_all' ? (
                <p className="text-xs text-red-300">
                  This faction is permanently hostile to all settled holds and maintains no open vendor.
                </p>
              ) : vendorOffers.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No vendor offers currently listed for this faction.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {vendorOffers.map((offer) => {
                    const itemDef = contentRegistry.items.get(offer.itemId);
                    const meetsRank = rankInfo.rank >= offer.minRank;
                    const canAfford = meetsRank && selectedTokens >= offer.tokenCost;
                    return (
                      <div
                        key={`${offer.factionId}_${offer.itemId}`}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {itemDef ? contentRegistry.strings.t(itemDef.nameKey) : offer.itemId}
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--text-secondary)]">
                            Rank {offer.minRank}+ · {offer.tokenCost} Tokens · [{offer.tier}]
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() =>
                            sendIntent({
                              type: 'BUY_FACTION_VENDOR_ITEM',
                              factionId: selectedFaction.id,
                              itemId: offer.itemId,
                            })
                          }
                          className="min-h-[32px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {meetsRank ? `Buy (${offer.tokenCost})` : `Rank ${offer.minRank}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

type AchievementCategoryTab =
  | 'all'
  | 'combat'
  | 'gathering'
  | 'crafting'
  | 'exploration'
  | 'progression'
  | 'endgame'
  | 'collection';

const ACHIEVEMENT_CATEGORIES: { id: AchievementCategoryTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'combat', label: 'Combat' },
  { id: 'gathering', label: 'Gathering' },
  { id: 'crafting', label: 'Crafting' },
  { id: 'exploration', label: 'Exploration' },
  { id: 'progression', label: 'Progression' },
  { id: 'endgame', label: 'Endgame' },
  { id: 'collection', label: 'Collection' },
];

export function AchievementsView({
  saveState,
  activeChar,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
}) {
  const [categoryTab, setCategoryTab] = useState<AchievementCategoryTab>('all');
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const allQuests = useMemo(() => contentRegistry.quests.all(), []);
  const allStations = useMemo(() => contentRegistry.stations.all(), []);
  const allRegions = useMemo(() => contentRegistry.regions.all(), []);
  const allLore = useMemo(() => contentRegistry.lore.all(), []);

  const allEntries = useMemo(() => {
    const list: {
      id: string;
      category: Exclude<AchievementCategoryTab, 'all'>;
      title: string;
      subtitle: string;
      done: boolean;
    }[] = [];

    for (const sk of allSkills) {
      const lv = activeChar.skills[sk.id]?.level ?? 1;
      const cat: Exclude<AchievementCategoryTab, 'all'> =
        sk.category === 'gathering'
          ? 'gathering'
          : sk.category === 'processing'
            ? 'crafting'
            : sk.category === 'combat'
              ? 'combat'
              : 'progression';
      for (const mId of sk.milestoneIds) {
        const m = contentRegistry.milestones.get(mId);
        if (!m) continue;
        list.push({
          id: m.id,
          category: cat,
          title: `${contentRegistry.strings.t(sk.nameKey)} Lv ${m.level}`,
          subtitle: contentRegistry.strings.t(m.nameKey),
          done: lv >= m.level,
        });
      }
    }

    const discoveredRegions = saveState.world.discoveredRegionIds ?? [];
    // Exploration achievements
    list.push({
      id: 'ach_explore_regions_3',
      category: 'exploration',
      title: 'Cartographer of Kaeldrin',
      subtitle: `Discover 3 regions (${discoveredRegions.length}/${allRegions.length})`,
      done: discoveredRegions.length >= 3,
    });
    list.push({
      id: 'ach_explore_regions_all',
      category: 'exploration',
      title: 'Master of the Anchor',
      subtitle: `Discover all ${allRegions.length} Anchor & frontier regions`,
      done: discoveredRegions.length >= allRegions.length,
    });
    list.push({
      id: 'ach_quests_5',
      category: 'exploration',
      title: 'Sworn Envoy',
      subtitle: `Complete 5 quests (${activeChar.completedQuestIds.length}/${allQuests.length})`,
      done: activeChar.completedQuestIds.length >= 5,
    });

    // Collection achievements
    list.push({
      id: 'ach_lore_10',
      category: 'collection',
      title: 'Keeper of Chronicles',
      subtitle: `Discover 10 Lore Codex entries (${saveState.account.discoveredLoreIds.length}/${allLore.length})`,
      done: saveState.account.discoveredLoreIds.length >= 10,
    });
    list.push({
      id: 'ach_stations_3',
      category: 'collection',
      title: 'Master Builder',
      subtitle: `Construct 3 Workshop Stations`,
      done:
        allStations.filter((s) => (saveState.account.workshopStations[s.id] ?? 0) > 0).length >= 3,
    });
    list.push({
      id: 'ach_classes_5',
      category: 'collection',
      title: 'Pathfinder',
      subtitle: `Unlock 5 Classes (${saveState.account.unlockedClassIds.length}/20)`,
      done: saveState.account.unlockedClassIds.length >= 5,
    });

    // Endgame achievements
    list.push({
      id: 'ach_endgame_prestige',
      category: 'endgame',
      title: 'First Rebirth',
      subtitle: 'Complete your first Prestige Rebirth',
      done: (activeChar.prestigeCount ?? 0) >= 1,
    });
    list.push({
      id: 'ach_endgame_wt2',
      category: 'endgame',
      title: 'World Tier II',
      subtitle: 'Unlock World Tier II or higher',
      done: (saveState.account.highestWorldTierUnlocked ?? 1) >= 2,
    });
    list.push({
      id: 'ach_endgame_anchor_spine',
      category: 'endgame',
      title: 'Convergence of the Anchor',
      subtitle: 'Complete The Convergence of Kaeldrin questline',
      done: Boolean(saveState.world.storyFlags.anchor_spine_complete),
    });

    return list;
  }, [
    allSkills,
    activeChar.skills,
    activeChar.completedQuestIds.length,
    activeChar.prestigeCount,
    allQuests.length,
    allRegions.length,
    allLore.length,
    allStations,
    saveState.world.discoveredRegionIds,
    saveState.world.storyFlags.anchor_spine_complete,
    saveState.account.discoveredLoreIds.length,
    saveState.account.workshopStations,
    saveState.account.unlockedClassIds.length,
    saveState.account.highestWorldTierUnlocked,
  ]);

  const filteredEntries = useMemo(
    () =>
      categoryTab === 'all'
        ? allEntries
        : allEntries.filter((e) => e.category === categoryTab),
    [allEntries, categoryTab]
  );

  const completedTotal = allEntries.filter((m) => m.done).length;
  const builtStations = allStations.filter(
    (s) => (saveState.account.workshopStations[s.id] ?? 0) > 0
  ).length;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">Achievements &amp; Milestones</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Organized across Combat, Gathering, Crafting, Exploration, Progression, Endgame &amp; Collection
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              label: 'Completed',
              value: `${completedTotal}/${allEntries.length}`,
            },
            {
              label: 'Quests Completed',
              value: `${activeChar.completedQuestIds.length}/${allQuests.length}`,
            },
            {
              label: 'Stations Built',
              value: `${builtStations}/${allStations.length}`,
            },
            {
              label: 'Lore Discovered',
              value: `${saveState.account.discoveredLoreIds.length}/${allLore.length}`,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
            >
              <div className="text-[11px] text-[var(--text-secondary)]">{stat.label}</div>
              <div className="font-mono-num text-base font-bold text-[var(--accent-gold)]">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Category Filter Tabs (Req #10) */}
        <div
          role="tablist"
          aria-label="Achievement Categories"
          className="flex flex-wrap gap-1.5"
        >
          {ACHIEVEMENT_CATEGORIES.map((cat) => {
            const count =
              cat.id === 'all'
                ? allEntries.length
                : allEntries.filter((e) => e.category === cat.id).length;
            const doneCount =
              cat.id === 'all'
                ? completedTotal
                : allEntries.filter((e) => e.category === cat.id && e.done).length;
            const active = categoryTab === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryTab(cat.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat.label} ({doneCount}/{count})
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
            {ACHIEVEMENT_CATEGORIES.find((c) => c.id === categoryTab)?.label} Ledger (
            {filteredEntries.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[460px] overflow-y-auto pr-1">
            {filteredEntries.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                  m.done
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{m.title}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {m.subtitle}
                  </div>
                </div>
                {m.done && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

interface SettingsViewProps {
  saveState: SaveState;
  activeChar: CharacterState;
  isDark: boolean;
  onToggleTheme: () => void;
  isRunning: boolean;
  onToggleRunning: () => void;
  saveMeta: SaveMetaIndex | null;
  onManualSave: () => void;
  onExportSave: () => string;
  onImportSave: (payload: string) => void;
  onReplayOnboarding?: () => void;
  sendIntent: (intent: GameIntent) => void;
  // Developer Tools callbacks (collapsed by default)
  onStepTicks: (ticks: number, isOffline?: boolean) => void;
  onSimulateOffline: (ticks: number) => void;
  onResetSeed: () => void;
  onNewSave: () => void;
  eventLog: SimEvent[];
}

export function SettingsView({
  saveState,
  isDark,
  onToggleTheme,
  isRunning,
  onToggleRunning,
  saveMeta,
  onManualSave,
  onExportSave,
  onImportSave,
  onReplayOnboarding,
  sendIntent,
  onStepTicks,
  onSimulateOffline,
  onResetSeed,
  onNewSave,
  eventLog,
}: SettingsViewProps) {
  const [importText, setImportText] = useState('');
  const [confirmingImport, setConfirmingImport] = useState(false);
  const [exportPreview, setExportPreview] = useState('');
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [devSpawnItemId, setDevSpawnItemId] = useState<ContentId>('item_class_change_rune');
  const [devSpawnTier, setDevSpawnTier] = useState<ItemTierId>('common');
  const [devSpawnQty, setDevSpawnQty] = useState<string>('5');
  const [devSkillId, setDevSkillId] = useState<ContentId>('woodcutting');
  const [devSkillLevel, setDevSkillLevel] = useState<string>('25');
  const [devAllSkillsLevel, setDevAllSkillsLevel] = useState<string>('50');

  const allItems = useMemo(() => contentRegistry.items.all(), []);
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const settings = saveState.settings;
  const hapticsSupported = isHapticsSupported();
  const simSpeed = Math.max(1, Math.min(20, Math.floor(settings.simSpeedMultiplier ?? 1)));

  const patchSettings = (patch: Partial<SettingsState>) => {
    sendIntent({ type: 'UPDATE_SETTINGS', patch });
  };

  const lintReport = useMemo(() => {
    if (!devToolsOpen) return null;
    return lintContentBundle(SHIPPED_CONTENT_BUNDLE);
  }, [devToolsOpen]);

  return (
    <div className="space-y-5">
      {/* Header & General Gameplay */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-[var(--accent-gold)]" />
            <div>
              <h2 className="font-display text-lg font-bold">
                {contentRegistry.strings.t('settings.title')}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Audio, haptics, accessibility, automation, and local atomic saves
              </p>
            </div>
          </div>

          {onReplayOnboarding && (
            <button
              type="button"
              onClick={onReplayOnboarding}
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] text-xs font-bold flex items-center gap-1.5"
            >
              <HelpCircle className="h-4 w-4" />
              {contentRegistry.strings.t('settings.onboarding.replay')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold">Color Theme</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {isDark ? 'Obsidian & Antique Gold (Dark)' : 'Parchment & Burnished Gold (Light)'}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {isDark ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold">Live Simulation</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {isRunning ? 'Running continuously in real time' : 'Paused'}
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleRunning}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-bold flex items-center gap-1.5"
            >
              {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isRunning ? 'Pause' : 'Resume'}
            </button>
          </div>
        </div>

        {/* Gameplay, Autosave & Auto-Eat */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3">
          <div className="text-sm font-bold">
            {contentRegistry.strings.t('settings.gameplay.title')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Autosave Interval
              </span>
              <select
                aria-label="Autosave interval"
                value={settings.autosaveIntervalSec}
                onChange={(e) =>
                  patchSettings({ autosaveIntervalSec: Number(e.target.value) })
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-mono-num"
              >
                <option value={5}>Every 5 seconds</option>
                <option value={15}>Every 15 seconds</option>
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 60 seconds</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Combat Auto-Eat Threshold
              </span>
              <select
                aria-label="Combat Auto-Eat threshold"
                value={settings.autoEatThresholdPct}
                onChange={(e) =>
                  patchSettings({ autoEatThresholdPct: Number(e.target.value) })
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-mono-num"
              >
                <option value={25}>25% HP</option>
                <option value={40}>40% HP</option>
                <option value={55}>55% HP</option>
                <option value={70}>70% HP</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="min-h-[36px] inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!settings.autoDiscardPoorLoot}
                onChange={(e) => patchSettings({ autoDiscardPoorLoot: e.target.checked })}
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
              Auto-discard Poor loot when full
            </label>
            <label className="min-h-[36px] inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!settings.autoDiscardCommonLoot}
                onChange={(e) => patchSettings({ autoDiscardCommonLoot: e.target.checked })}
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
              Auto-discard Common loot when full
            </label>
            <label className="min-h-[36px] inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!!settings.autoSellJunkWhenFull}
                onChange={(e) => patchSettings({ autoSellJunkWhenFull: e.target.checked })}
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
              Auto-sell junk when full
            </label>
          </div>
        </div>
      </section>

      {/* Audio & Synthesized SFX */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {settings.audioEnabled ? (
              <Volume2 className="h-5 w-5 text-[var(--accent-gold)]" />
            ) : (
              <VolumeX className="h-5 w-5 text-[var(--text-secondary)]" />
            )}
            <div>
              <h3 className="font-display text-base font-bold">
                {contentRegistry.strings.t('settings.audio.title')}
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Pure Web Audio API synth SFX &amp; ambient drones (zero external files)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('level_up', settings);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
            >
              Test Chime
            </button>
            <button
              type="button"
              onClick={() => patchSettings({ audioEnabled: !settings.audioEnabled })}
              aria-pressed={settings.audioEnabled}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold ${
                settings.audioEnabled
                  ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {settings.audioEnabled ? 'Audio On' : 'Muted'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1.5">
            <div className="flex justify-between font-mono-num">
              <span>Master Volume</span>
              <span>{Math.round(settings.masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="Master Volume"
              min={0}
              max={100}
              value={Math.round(settings.masterVolume * 100)}
              onChange={(e) => patchSettings({ masterVolume: Number(e.target.value) / 100 })}
              className="w-full accent-[var(--accent-gold)]"
            />
          </label>

          <label className="space-y-1.5">
            <div className="flex justify-between font-mono-num">
              <span>Ambient Music</span>
              <span>{Math.round(settings.musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="Ambient Music Volume"
              min={0}
              max={100}
              value={Math.round(settings.musicVolume * 100)}
              onChange={(e) => patchSettings({ musicVolume: Number(e.target.value) / 100 })}
              className="w-full accent-[var(--accent-gold)]"
            />
          </label>

          <label className="space-y-1.5">
            <div className="flex justify-between font-mono-num">
              <span>SFX Volume</span>
              <span>{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="SFX Volume"
              min={0}
              max={100}
              value={Math.round(settings.sfxVolume * 100)}
              onChange={(e) => patchSettings({ sfxVolume: Number(e.target.value) / 100 })}
              className="w-full accent-[var(--accent-gold)]"
            />
          </label>
        </div>
      </section>

      {/* Haptics & Notification Preferences */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h3 className="font-display text-base font-bold">
              {contentRegistry.strings.t('settings.haptics.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Opt-in tactile feedback and toast notification controls
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold">Haptic Feedback (Opt-In)</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {hapticsSupported
                ? 'Light vibration on level-up, combat crits, loot, and quest completions'
                : 'Device does not expose navigator.vibrate — safely disabled on desktop'}
            </div>
          </div>
          <label className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={settings.hapticsEnabled}
              onChange={(e) => {
                patchSettings({ hapticsEnabled: e.target.checked });
                if (e.target.checked) triggerHaptic('tap', true);
              }}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Enable Haptics
          </label>
        </div>

        <div className="flex flex-wrap gap-4 text-xs">
          {(
            [
              ['levelUp', 'Level-Up Toasts'],
              ['questComplete', 'Quest Completed Toasts'],
              ['death', 'Death & Penalty Alerts'],
              ['offlineCap', '48h Offline Cap Notices'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="min-h-[36px] inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications[key] !== false}
                onChange={(e) =>
                  patchSettings({
                    notifications: {
                      ...settings.notifications,
                      [key]: e.target.checked,
                    },
                  })
                }
                className="accent-[var(--accent-gold)] h-4 w-4"
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      {/* M11 Accessibility Suite */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Eye className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h3 className="font-display text-base font-bold">
              {contentRegistry.strings.t('settings.a11y.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Colorblind filters, typography scaling, reduced motion, contrast, and tap targets
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)] block">
              Colorblind Mode
            </span>
            <select
              aria-label="Colorblind Mode"
              value={settings.colorblindMode}
              onChange={(e) =>
                patchSettings({
                  colorblindMode: e.target.value as SettingsState['colorblindMode'],
                })
              }
              className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs"
            >
              <option value="none">None (Default)</option>
              <option value="protanopia">Protanopia (Red-Weak)</option>
              <option value="deuteranopia">Deuteranopia (Green-Weak)</option>
              <option value="tritanopia">Tritanopia (Blue-Yellow)</option>
              <option value="monochrome">Monochrome (High-Contrast Grayscale)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-semibold text-[var(--text-secondary)] block">Text Size</span>
            <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Text Size">
              {(
                [
                  ['sm', 'Small'],
                  ['md', 'Medium'],
                  ['lg', 'Large'],
                  ['xl', 'XL'],
                ] as const
              ).map(([sizeId, label]) => (
                <button
                  key={sizeId}
                  type="button"
                  aria-pressed={settings.textSize === sizeId}
                  onClick={() => patchSettings({ textSize: sizeId })}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                    settings.textSize === sizeId
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </label>
        </div>

        <div className="flex flex-wrap gap-4 text-xs">
          <label className="min-h-[38px] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => patchSettings({ reducedMotion: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Reduced Motion
          </label>
          <label className="min-h-[38px] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.highContrast}
              onChange={(e) => patchSettings({ highContrast: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            High Contrast Mode
          </label>
          <label className="min-h-[38px] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.largeTapTargets}
              onChange={(e) => patchSettings({ largeTapTargets: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Larger Tap Targets (48px+)
          </label>
        </div>
      </section>

      {/* Atomic Save & Export / Import */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold">
              {contentRegistry.strings.t('settings.saves.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Dual-slot local atomic save with FNV-1a checksum verification
              {saveMeta?.activeSlot
                ? ` · Active Slot ${saveMeta.activeSlot.toUpperCase()} (Backup: Slot ${saveMeta.activeSlot === 'a' ? 'B' : 'A'} · Write #${saveMeta.seq})`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onManualSave}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
            >
              <Save className="h-4 w-4" />
              Save Now
            </button>
            <button
              type="button"
              onClick={() => setExportPreview(onExportSave())}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="h-4 w-4" />
              Export RW1
            </button>
          </div>
        </div>

        {exportPreview && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Exported Save String (copy to back up):
            </label>
            <textarea
              readOnly
              aria-label="Exported RW1 Save String"
              value={exportPreview}
              rows={3}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[11px] font-mono-num"
            />
          </div>
        )}

        <div className="space-y-2">
          <label
            htmlFor="rw1-import-input"
            className="text-xs font-semibold text-[var(--text-secondary)]"
          >
            Import Save String (RW1:...):
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="rw1-import-input"
              type="text"
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setConfirmingImport(false);
              }}
              placeholder="Paste RW1 save string..."
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs font-mono-num"
            />
            {!confirmingImport ? (
              <button
                type="button"
                disabled={!importText.trim()}
                onClick={() => setConfirmingImport(true)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                <Upload className="h-4 w-4" />
                Import
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onImportSave(importText.trim());
                    setImportText('');
                    setConfirmingImport(false);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
                >
                  Confirm Overwrite
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingImport(false)}
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Collapsible Developer Tools (Collapsed by Default — All Dev/Debug Chrome Lives Here) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => setDevToolsOpen((v) => !v)}
          aria-expanded={devToolsOpen}
          className="w-full min-h-[52px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-[var(--text-secondary)]" />
            <div>
              <div className="text-sm font-bold">Developer Tools</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Time-step simulation, offline fast-forward, PRNG state, linter &amp; diagnostics
              </div>
            </div>
          </div>
          {devToolsOpen ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
          )}
        </button>

        {devToolsOpen && (
          <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] space-y-4">
            {/* Dev Simulation Speed Slider (1x - 20x — Req #15) */}
            <div className="rounded-xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--accent-gold)]">
                  Simulation Speed Multiplier (1× – 20×)
                </span>
                <div className="flex items-center gap-2 font-mono-num">
                  <strong className="text-sm text-[var(--accent-gold)]">{simSpeed}×</strong>
                  <button
                    type="button"
                    onClick={() => sendIntent({ type: 'SET_SIM_SPEED', multiplier: 1 })}
                    className="min-h-[28px] px-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px]"
                  >
                    Reset 1×
                  </button>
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

            {/* Dev Spawn Item & Set Skill Level Cheats (Req #15) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)]">
                  Spawn Item Cheat (Direct to Bag / Overflow)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Dev spawn item"
                    value={devSpawnItemId}
                    onChange={(e) => setDevSpawnItemId(e.target.value)}
                    className="flex-1 min-w-[140px] min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    {allItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {contentRegistry.strings.t(it.nameKey)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Dev spawn tier"
                    value={devSpawnTier}
                    onChange={(e) => setDevSpawnTier(e.target.value as ItemTierId)}
                    className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs capitalize"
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
                    className="w-20 min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      sendIntent({
                        type: 'DEV_SPAWN_ITEM',
                        itemId: devSpawnItemId,
                        tier: devSpawnTier,
                        quantity: Math.max(1, Math.floor(Number(devSpawnQty) || 1)),
                      })
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
                  >
                    Spawn
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)]">
                  Set Skill Level Cheats (1–120)
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Dev target skill"
                    value={devSkillId}
                    onChange={(e) => setDevSkillId(e.target.value)}
                    className="flex-1 min-w-[130px] min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    {allSkills.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {contentRegistry.strings.t(sk.nameKey)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    aria-label="Dev skill level"
                    value={devSkillLevel}
                    onChange={(e) => setDevSkillLevel(e.target.value)}
                    className="w-18 min-h-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      sendIntent({
                        type: 'DEV_SET_SKILL_LEVEL',
                        skillId: devSkillId,
                        level: Math.max(1, Math.min(120, Math.floor(Number(devSkillLevel) || 1))),
                      })
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] font-bold"
                  >
                    Set Skill
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-hairline)]">
                  <span className="text-[11px] text-[var(--text-secondary)]">All 150 Skills:</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    aria-label="Dev all skills level"
                    value={devAllSkillsLevel}
                    onChange={(e) => setDevAllSkillsLevel(e.target.value)}
                    className="w-18 min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      sendIntent({
                        type: 'DEV_SET_ALL_SKILLS_LEVEL',
                        level: Math.max(1, Math.min(120, Math.floor(Number(devAllSkillsLevel) || 1))),
                      })
                    }
                    className="min-h-[32px] px-3 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] font-bold"
                  >
                    Set All Skills
                  </button>
                </div>
              </div>
            </div>

            {/* Simulation Stepping & Offline Fast-Forward */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                Tick Stepping &amp; Fast-Forward
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onStepTicks(1)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num flex items-center gap-1"
                >
                  <StepForward className="h-3.5 w-3.5" /> +1t
                </button>
                <button
                  type="button"
                  onClick={() => onStepTicks(10)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num"
                >
                  +10t (1s)
                </button>
                <button
                  type="button"
                  onClick={() => onStepTicks(600)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-mono-num"
                >
                  +1m (600t)
                </button>
                <button
                  type="button"
                  onClick={() => onSimulateOffline(36_000)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-mono-num font-semibold"
                >
                  +1h Offline
                </button>
                <button
                  type="button"
                  onClick={() => onSimulateOffline(216_000)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-mono-num font-semibold"
                >
                  +6h Offline
                </button>
                <button
                  type="button"
                  onClick={() => onSimulateOffline(OFFLINE_MAX_TICKS)}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-mono-num font-bold"
                >
                  +48h Offline
                </button>
              </div>
            </div>

            {/* Reset & Save Wipe */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onResetSeed}
                className="min-h-[40px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Seed
              </button>
              <button
                type="button"
                onClick={onNewSave}
                className="min-h-[40px] px-3.5 rounded-xl border border-red-500/40 bg-red-500/12 text-red-300 text-xs font-semibold"
              >
                New Save (Trigger First-Run Creation)
              </button>
            </div>

            {/* PRNG & Clock Diagnostics */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs font-mono-num space-y-1">
              <div>
                Tick: {saveState.totalTicks} ({formatTicksDuration(saveState.totalTicks)}) · Day{' '}
                {saveState.world.inWorldDay}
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
                  {lintReport.stats.dagNodes} DAG nodes)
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
      </section>
    </div>
  );
}

export function OverflowScreenRenderer({
  route,
  saveState,
  activeChar,
  sendIntent,
  isDark,
  onToggleTheme,
  isRunning,
  onToggleRunning,
  saveMeta,
  onManualSave,
  onExportSave,
  onImportSave,
  onReplayOnboarding,
  onStepTicks,
  onSimulateOffline,
  onResetSeed,
  onNewSave,
  eventLog,
  onJumpToOutfitter,
  onJumpToCombat,
  onGoToQuestTarget,
  codexTarget,
  onOpenInCodex,
}: {
  route: OverflowRoute;
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  isRunning: boolean;
  onToggleRunning: () => void;
  saveMeta: SaveMetaIndex | null;
  onManualSave: () => void;
  onExportSave: () => string;
  onImportSave: (payload: string) => void;
  onReplayOnboarding?: () => void;
  onStepTicks: (ticks: number, isOffline?: boolean) => void;
  onSimulateOffline: (ticks: number) => void;
  onResetSeed: () => void;
  onNewSave: () => void;
  eventLog: SimEvent[];
  onJumpToOutfitter: () => void;
  onJumpToCombat: (regionId?: ContentId) => void;
  onGoToQuestTarget?: (questId: ContentId, objectiveId: ContentId) => void;
  codexTarget?: CodexNavigationTarget | null;
  onOpenInCodex?: (entryId: ContentId, category?: CodexCategoryId) => void;
}) {
  if (route === 'endgame') {
    return (
      <EndgameView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onJumpToCombat={() => onJumpToCombat()}
      />
    );
  }
  if (route === 'quests') {
    return (
      <QuestsAndNpcView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onJumpToOutfitter={onJumpToOutfitter}
        onGoToQuestTarget={onGoToQuestTarget}
      />
    );
  }
  if (route === 'lore') {
    return (
      <LoreCodexView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        initialTarget={codexTarget}
      />
    );
  }
  if (route === 'map') {
    return (
      <WorldMapView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onTravelToCombat={onJumpToCombat}
        onOpenInCodex={onOpenInCodex}
      />
    );
  }
  if (route === 'factions') {
    return (
      <FactionsView
        activeChar={activeChar}
        sendIntent={sendIntent}
        onOpenInCodex={onOpenInCodex}
      />
    );
  }
  if (route === 'achievements') {
    return <AchievementsView saveState={saveState} activeChar={activeChar} />;
  }
  return (
    <SettingsView
      saveState={saveState}
      activeChar={activeChar}
      isDark={isDark}
      onToggleTheme={onToggleTheme}
      isRunning={isRunning}
      onToggleRunning={onToggleRunning}
      saveMeta={saveMeta}
      onManualSave={onManualSave}
      onExportSave={onExportSave}
      onImportSave={onImportSave}
      onReplayOnboarding={onReplayOnboarding}
      sendIntent={sendIntent}
      onStepTicks={onStepTicks}
      onSimulateOffline={onSimulateOffline}
      onResetSeed={onResetSeed}
      onNewSave={onNewSave}
      eventLog={eventLog}
    />
  );
}
