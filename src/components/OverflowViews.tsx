import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Backpack,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Crown,
  Download,
  Dumbbell,
  Eye,
  Flame,
  FlaskConical,
  Hammer,
  HelpCircle,
  Landmark,
  Map as MapIcon,
  Moon,
  Pause,
  Play,
  Save,
  ScrollText,
  Settings as SettingsIcon,
  Shield,
  Sparkles,
  Store,
  Sun,
  Swords,
  Terminal,
  Trees,
  Trophy,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { isHapticsSupported, soundEngine, triggerHaptic } from '../audio/soundEngine';
import { AssetCrest } from './AssetCrest';
import { DevToolsPanel } from './DevToolsPanel';
import { EndgameView } from './EndgameView';
import { InteractiveWorldMap } from './InteractiveWorldMap';
import { MasterLoreCodex, type CodexNavigationTarget } from './MasterLoreCodex';
import { PartyView } from './PartyView';
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { StatsView } from './StatsView';
import { APP_VERSION, UpdatesPanel } from './UpdatesPanel';
import { serializeDebugSnapshot } from '../persistence/debugSnapshot';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import type { AchievementCategory } from '../content/achievements/v100Achievements';
import type { CodexCategoryId } from '../content/lore/codexUnified';
import type { SaveMetaIndex } from '../persistence/atomicSave';
import {
  exportSaveToFile,
  importSaveViaElectronDialog,
  parseImportedSaveContent,
  readPreImportBackupSnapshot,
  writePreImportBackupSnapshot,
  type SaveImportPreview,
} from '../persistence/fileSave';
import { contentRegistry } from '../registry/contentRegistry';
import { lintContentBundle } from '../registry/linter';
import { getAchievementProgressList } from '../sim/achievements';
import { getFactionRankInfo, getFactionVendorOffers } from '../sim/factions';
import { getActiveFactionBounties, isFactionBountyCompleted } from '../sim/factionBounties';
import type {
  CharacterState,
  ContentId,
  GameIntent,
  SaveState,
  SettingsState,
  SimEvent,
} from '../types/schema';

export type OverflowRoute =
  | 'party'
  | 'endgame'
  | 'quests'
  | 'lore'
  | 'map'
  | 'factions'
  | 'achievements'
  | 'stats'
  | 'settings';

export type SidebarRouteId =
  | 'character'
  | 'party'
  | 'inventory'
  | 'bank'
  | 'shop'
  | 'stats'
  | 'achievements'
  | 'gathering'
  | 'workshop'
  | 'magic'
  | 'guile_trade'
  | 'lore_exploration'
  | 'science_medicine'
  | 'combat_training'
  | 'map'
  | 'hunting_grounds'
  | 'dungeons'
  | 'infinite_dungeon'
  | 'raids'
  | 'quests'
  | 'factions'
  | 'endgame'
  | 'lore';

export interface NavSidebarGroup {
  id: string;
  label: string;
  items: { id: SidebarRouteId; label: string; icon: typeof Sparkles }[];
}

export const NAV_SIDEBAR_GROUPS: NavSidebarGroup[] = [
  {
    id: 'character',
    label: 'Character',
    items: [
      { id: 'character', label: 'Character', icon: User },
      { id: 'party', label: 'Party', icon: Users },
      { id: 'inventory', label: 'Inventory', icon: Backpack },
      { id: 'bank', label: 'Bank', icon: Landmark },
      { id: 'shop', label: 'Shop', icon: Store },
      { id: 'stats', label: 'Statistics', icon: BarChart3 },
      { id: 'achievements', label: 'Achievements', icon: Trophy },
    ],
  },
  {
    id: 'lifeskills',
    label: 'Lifeskills',
    items: [
      { id: 'gathering', label: 'Gathering', icon: Trees },
      { id: 'workshop', label: 'Workshop', icon: Hammer },
      { id: 'magic', label: 'Magic', icon: Sparkles },
      { id: 'guile_trade', label: 'Guile & Trade', icon: Coins },
      { id: 'lore_exploration', label: 'Lore & Exploration', icon: Compass },
      { id: 'science_medicine', label: 'Science & Medicine', icon: FlaskConical },
    ],
  },
  {
    id: 'combat',
    label: 'Combat',
    items: [
      { id: 'combat_training', label: 'Combat Training', icon: Dumbbell },
      { id: 'map', label: 'World Map', icon: Compass },
      { id: 'hunting_grounds', label: 'Hunting Grounds', icon: Swords },
      { id: 'dungeons', label: 'Dungeons', icon: Shield },
      { id: 'infinite_dungeon', label: 'Infinite Dungeon', icon: Flame },
      { id: 'raids', label: 'Raids', icon: Crown },
    ],
  },
  {
    id: 'world_progression',
    label: 'World & Progression',
    items: [
      { id: 'quests', label: 'Quests & NPCs', icon: ScrollText },
      { id: 'factions', label: 'Factions', icon: Shield },
      { id: 'endgame', label: 'Endgame & Meta', icon: Sparkles },
      { id: 'lore', label: 'Lore Codex', icon: BookOpen },
    ],
  },
];

const OVERFLOW_ROUTE_SET = new Set<string>([
  'party',
  'endgame',
  'quests',
  'lore',
  'map',
  'factions',
  'achievements',
  'stats',
  'settings',
]);

interface OverflowSheetProps {
  open: boolean;
  activeRoute: OverflowRoute | null;
  activeSidebarRoute?: SidebarRouteId | null;
  onSelect: (route: OverflowRoute) => void;
  onSelectSidebarRoute?: (routeId: SidebarRouteId) => void;
  onClose: () => void;
  onOpenCharSwitcher?: () => void;
  onToggleTheme?: () => void;
  isDark?: boolean;
  unreadCodexCount?: number;
  characterSummary?: {
    name: string;
    subtitle: string;
    totalChars: number;
    hpText: string;
    wtText: string;
    goldText: string;
  };
}

export function OverflowSheetModal({
  open,
  activeRoute,
  activeSidebarRoute,
  onSelect,
  onSelectSidebarRoute,
  onClose,
  onOpenCharSwitcher,
  onToggleTheme,
  isDark,
  unreadCodexCount = 0,
  characterSummary,
}: OverflowSheetProps) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const handleSelectItem = (routeId: SidebarRouteId) => {
    if (onSelectSidebarRoute) {
      onSelectSidebarRoute(routeId);
    } else if (OVERFLOW_ROUTE_SET.has(routeId)) {
      onSelect(routeId as OverflowRoute);
    }
    onClose();
  };

  return (
    <div
      data-testid="mobile-nav-drawer"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Game Navigation Menu"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs sm:max-w-sm h-full border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl flex flex-col pt-safe pb-safe"
      >
        {/* Drawer Header */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold tracking-wide text-[var(--accent-gold)] truncate">
              Runewild
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              {characterSummary ? characterSummary.name : 'All game views & quick controls'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mobile Quick Utility Row (Character Switch, Theme, Settings) */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] space-y-2.5 shrink-0">
          {characterSummary && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs space-y-1">
              <div className="text-[var(--text-secondary)] truncate">
                {characterSummary.subtitle}
              </div>
              <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                <span className="text-emerald-400 font-semibold truncate">
                  {characterSummary.hpText}
                </span>
                <span className="text-[var(--text-secondary)] shrink-0">
                  {characterSummary.wtText}
                </span>
                <span className="text-[var(--accent-gold)] font-bold shrink-0">
                  {characterSummary.goldText}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {onOpenCharSwitcher && (
              <button
                type="button"
                data-testid="mobile-drawer-char-switcher-btn"
                onClick={() => {
                  onClose();
                  onOpenCharSwitcher();
                }}
                className="min-h-[44px] px-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 hover:border-[var(--accent-gold)]/55"
              >
                <Users className="h-4 w-4 text-[var(--accent-gold)]" />
                <span className="truncate">
                  Hero{characterSummary ? ` (${characterSummary.totalChars})` : ''}
                </span>
              </button>
            )}
            {onToggleTheme && (
              <button
                type="button"
                data-testid="mobile-drawer-theme-btn"
                onClick={onToggleTheme}
                className="min-h-[44px] px-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 hover:border-[var(--accent-gold)]/55"
              >
                {isDark ? (
                  <Sun className="h-4 w-4 text-[var(--accent-gold)]" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--accent-gold)]" />
                )}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="mobile-overflow-route-settings"
              aria-current={activeRoute === 'settings' ? 'page' : undefined}
              onClick={() => {
                onSelect('settings');
                onClose();
              }}
              className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 ${
                activeRoute === 'settings'
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/55'
              }`}
            >
              <SettingsIcon className="h-4 w-4 text-[var(--accent-gold)]" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        {/* Full 4-Group Navigation Parity With Desktop Sidebar */}
        <nav
          aria-label="Mobile Navigation Groups"
          className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-4"
        >
          {NAV_SIDEBAR_GROUPS.map((group) => (
            <div
              key={group.id}
              data-testid={`mobile-drawer-group-${group.id}`}
              className="space-y-1"
            >
              <div className="px-2.5 pb-0.5 text-[10px] uppercase tracking-wider font-bold text-[var(--text-secondary)]">
                {group.label}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isSelected = activeSidebarRoute
                  ? activeSidebarRoute === item.id
                  : activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`mobile-overflow-route-${item.id}`}
                    aria-current={isSelected ? 'page' : undefined}
                    onClick={() => handleSelectItem(item.id)}
                    className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/55 text-[var(--accent-gold)]'
                        : 'border border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'lore' && unreadCodexCount > 0 && (
                      <span className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] shrink-0">
                        {unreadCodexCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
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
  saveState,
  activeChar,
  sendIntent,
  onOpenInCodex,
}: {
  saveState: SaveState;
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

        {/* v1.3.0 Rotating Regional Faction Bounties */}
        <div
          data-testid="faction-bounties-section"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 mt-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold">
              Daily Faction Bounties (Day {saveState.world.inWorldDay})
            </h3>
            <span className="text-[10px] font-mono-num text-[var(--text-secondary)]">
              Turn in surplus materials for Rep, Tokens &amp; Blueprints
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {getActiveFactionBounties(saveState.world.inWorldDay, contentRegistry).map((b) => {
              const done = isFactionBountyCompleted(saveState, b.id, saveState.world.inWorldDay);
              const invQty = activeChar.inventory
                .filter((i) => i.itemId === b.requiredItemId && !i.locked)
                .reduce((s, i) => s + i.quantity, 0);
              const bankQty = saveState.sharedBank.items
                .filter((i) => i.itemId === b.requiredItemId && !i.locked)
                .reduce((s, i) => s + i.quantity, 0);
              const owned = invQty + bankQty;
              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 space-y-1.5 text-xs"
                >
                  <div className="font-bold truncate">{b.title}</div>
                  <div className="text-[10px] font-mono-num tabular-nums text-[var(--text-secondary)]">
                    Have {owned}/{b.requiredQty} · +{b.rewardRep} Rep · +{b.rewardTokens} Tokens
                  </div>
                  <button
                    type="button"
                    disabled={done || owned < b.requiredQty}
                    onClick={() =>
                      sendIntent({ type: 'TURN_IN_FACTION_BOUNTY', bountyId: b.id })
                    }
                    className="w-full min-h-[30px] rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-[11px] font-bold disabled:opacity-45"
                  >
                    {done ? 'Completed' : 'Turn In'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

type AchievementCategoryTab = 'all' | AchievementCategory;

const ACHIEVEMENT_CATEGORIES: { id: AchievementCategoryTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Progression', label: 'Progression' },
  { id: 'Combat', label: 'Combat' },
  { id: 'Dungeons & Raids', label: 'Dungeons & Raids' },
  { id: 'Crafting & Gathering', label: 'Crafting & Gathering' },
  { id: 'Economy', label: 'Economy' },
  { id: 'Exploration', label: 'Exploration' },
  { id: 'Rebirth & Legacy', label: 'Rebirth & Legacy' },
];

export function AchievementsView({
  saveState,
  activeChar,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
}) {
  const [categoryTab, setCategoryTab] = useState<AchievementCategoryTab>('all');
  const allQuests = useMemo(() => contentRegistry.quests.all(), []);
  const allStations = useMemo(() => contentRegistry.stations.all(), []);
  const allLore = useMemo(() => contentRegistry.lore.all(), []);

  const v100Progress = useMemo(
    () => getAchievementProgressList(saveState, contentRegistry),
    [saveState]
  );

  const filteredEntries = useMemo(
    () =>
      categoryTab === 'all'
        ? v100Progress
        : v100Progress.filter((e) => e.def.category === categoryTab),
    [v100Progress, categoryTab]
  );

  const completedTotal = v100Progress.filter((m) => m.unlocked).length;
  const totalAccountXpEarned = v100Progress
    .filter((m) => m.unlocked)
    .reduce((sum, m) => sum + m.def.accountXpReward, 0);
  const totalAccountXpPossible = v100Progress.reduce((sum, m) => sum + m.def.accountXpReward, 0);
  const builtStations = allStations.filter(
    (s) => (saveState.account.workshopStations[s.id] ?? 0) > 0
  ).length;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">
              Achievements &amp; Account Feats ({completedTotal}/{v100Progress.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              72 MMO-scale account achievements synced with Codex · Unlock Titles &amp; Account XP
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              label: 'Achievements',
              value: `${completedTotal}/${v100Progress.length}`,
            },
            {
              label: 'Account XP',
              value: `${totalAccountXpEarned.toLocaleString()}/${totalAccountXpPossible.toLocaleString()}`,
            },
            {
              label: 'Quests Completed',
              value: `${activeChar.completedQuestIds.length}/${allQuests.length}`,
            },
            {
              label: 'Stations / Lore',
              value: `${builtStations}/${allStations.length} · ${saveState.account.discoveredLoreIds.length}/${allLore.length}`,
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

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Achievement Categories"
          className="flex flex-wrap gap-1.5"
        >
          {ACHIEVEMENT_CATEGORIES.map((cat) => {
            const count =
              cat.id === 'all'
                ? v100Progress.length
                : v100Progress.filter((e) => e.def.category === cat.id).length;
            const doneCount =
              cat.id === 'all'
                ? completedTotal
                : v100Progress.filter((e) => e.def.category === cat.id && e.unlocked).length;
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredEntries.map((entry) => (
              <div
                key={entry.def.id}
                className={`rounded-xl border p-3 space-y-2 ${
                  entry.unlocked
                    ? 'border-emerald-500/45 bg-emerald-500/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{entry.def.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                      {entry.def.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-black/25 text-[var(--accent-gold)] font-bold">
                      +{entry.def.accountXpReward} XP
                    </span>
                    {entry.unlocked && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-[var(--text-secondary)]">
                    <span>
                      {Math.min(entry.currentValue, entry.targetValue).toLocaleString()} /{' '}
                      {entry.targetValue.toLocaleString()}
                    </span>
                    <span>{entry.pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        entry.unlocked ? 'bg-emerald-400' : 'bg-[var(--accent-gold)]'
                      }`}
                      style={{ width: `${entry.pct}%` }}
                    />
                  </div>
                </div>

                {entry.def.titleReward && (
                  <div className="text-[10px] text-[var(--accent-gold)] font-semibold">
                    Title Reward: {entry.def.titleReward}
                  </div>
                )}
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
  activeChar,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<SaveImportPreview | null>(null);
  const [importStatusMsg, setImportStatusMsg] = useState<{
    tone: 'ok' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [legacyPasteOpen, setLegacyPasteOpen] = useState(false);
  const [legacyPasteText, setLegacyPasteText] = useState('');
  const [hasPreImportBackup, setHasPreImportBackup] = useState<boolean>(() =>
    Boolean(readPreImportBackupSnapshot())
  );
  const [devToolsOpen, setDevToolsOpen] = useState(false);

  const settings = saveState.settings;
  const hapticsSupported = isHapticsSupported();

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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[var(--border-hairline)]/50">
            <label className="space-y-1">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Auto-Repair Durability Threshold
              </span>
              <select
                aria-label="Auto-Repair durability threshold"
                data-testid="settings-auto-repair-threshold"
                value={settings.autoRepairThresholdPct ?? 0}
                onChange={(e) =>
                  patchSettings({ autoRepairThresholdPct: Number(e.target.value) })
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-mono-num tabular-nums"
              >
                <option value={0}>Off (Manual Repair)</option>
                <option value={25}>Below 25% Durability</option>
                <option value={50}>Below 50% Durability</option>
                <option value={75}>Below 75% Durability</option>
              </select>
            </label>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 flex flex-col justify-center">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                Current Repair Estimate
              </div>
              {(() => {
                let wornItems = 0;
                let estCost = 0;
                const eqLists = [
                  Object.values(activeChar.equipment),
                  Object.values(activeChar.toolBelt ?? {}),
                  Object.values(activeChar.lifeskillEquipment ?? {}),
                ];
                for (const list of eqLists) {
                  for (const inst of list) {
                    if (inst && inst.maxDurability && (inst.durability ?? inst.maxDurability) < inst.maxDurability) {
                      wornItems += 1;
                      const missing = inst.maxDurability - (inst.durability ?? 0);
                      estCost += Math.max(1, Math.round(missing * 0.5));
                    }
                  }
                }
                return (
                  <div className="text-xs font-mono-num tabular-nums mt-0.5 flex items-center justify-between gap-2">
                    <span>
                      {wornItems === 0 ? 'All gear pristine' : `${wornItems} worn · ~${estCost.toLocaleString()}g`}
                    </span>
                    {wornItems > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          sendIntent({ type: 'REPAIR_ALL_GEAR' });
                          sendIntent({ type: 'REPAIR_ALL_TOOLS' });
                        }}
                        className="text-[11px] font-bold text-[var(--accent-gold)] underline"
                      >
                        Repair All
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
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
                Pure Web Audio API synth SFX · Cooldown-gated &amp; suppressed at 10–20x speed or reduced motion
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
          <label className="min-h-[38px] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              data-testid="settings-compact-density"
              checked={!!settings.compactDensity}
              onChange={(e) => patchSettings({ compactDensity: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Compact Density Mode
          </label>
          <label className="min-h-[38px] inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              data-testid="settings-wake-lock"
              checked={!!settings.wakeLockEnabled}
              onChange={(e) => patchSettings({ wakeLockEnabled: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Keep Screen Awake (Mobile)
          </label>
        </div>
      </section>

      {/* Atomic Save & Universal File Export / Import */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold">
              {contentRegistry.strings.t('settings.saves.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Local dual-slot atomic save · Portable UTF-8 JSON file backup with SHA-256 checksum
              {saveMeta?.activeSlot
                ? ` · Slot ${saveMeta.activeSlot.toUpperCase()} (Write #${saveMeta.seq})`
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
              onClick={() => {
                setImportStatusMsg(null);
                void exportSaveToFile(saveState).then((res) => {
                  if (res.cancelled) return;
                  if (res.ok) {
                    onExportSave();
                    setImportStatusMsg({
                      tone: 'ok',
                      text: `Exported ${res.filename}${res.method === 'electron' && res.pathOrUri ? ` to ${res.pathOrUri}` : res.method === 'capacitor' ? ' via Android Share sheet' : ''}.`,
                    });
                  } else {
                    setImportStatusMsg({
                      tone: 'error',
                      text: res.error ?? 'Failed to export save file.',
                    });
                  }
                });
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="h-4 w-4" />
              Export Save (.json)
            </button>
            <button
              type="button"
              onClick={() => {
                setImportStatusMsg(null);
                void importSaveViaElectronDialog().then((nativeRes) => {
                  if (nativeRes) {
                    if (nativeRes.cancelled) return;
                    if (!nativeRes.ok || !nativeRes.content) {
                      setImportStatusMsg({
                        tone: 'error',
                        text: nativeRes.error ?? 'Could not read selected save file.',
                      });
                      return;
                    }
                    const preview = parseImportedSaveContent(nativeRes.content, contentRegistry);
                    if (!preview.ok) {
                      setImportStatusMsg({
                        tone: 'error',
                        text: preview.error ?? 'Invalid save file.',
                      });
                      return;
                    }
                    setImportPreview(preview);
                    return;
                  }
                  fileInputRef.current?.click();
                });
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-bold flex items-center gap-1.5"
            >
              <Upload className="h-4 w-4" />
              Import Save File
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.rwsave,.txt,application/json,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void file.text().then((text) => {
                  const preview = parseImportedSaveContent(text, contentRegistry);
                  if (!preview.ok) {
                    setImportStatusMsg({
                      tone: 'error',
                      text: preview.error ?? 'Invalid save file.',
                    });
                    return;
                  }
                  setImportPreview(preview);
                });
              }}
            />
          </div>
        </div>

        {importStatusMsg && (
          <div
            role="status"
            className={`rounded-xl border px-3 py-2 text-xs ${
              importStatusMsg.tone === 'error'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : importStatusMsg.tone === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
            }`}
          >
            {importStatusMsg.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={() => setLegacyPasteOpen((v) => !v)}
            className="underline underline-offset-2 hover:text-[var(--text-primary)]"
          >
            {legacyPasteOpen ? 'Hide legacy RW1 import' : 'Import legacy RW1 text backup?'}
          </button>
          {hasPreImportBackup && (
            <button
              type="button"
              onClick={() => {
                const raw = readPreImportBackupSnapshot();
                if (!raw) return;
                const preview = parseImportedSaveContent(raw, contentRegistry);
                if (preview.ok) {
                  setImportPreview(preview);
                }
              }}
              className="underline underline-offset-2 text-amber-300 hover:text-amber-200"
            >
              Restore pre-import backup
            </button>
          )}
          <button
            type="button"
            data-testid="copy-debug-snapshot-btn"
            onClick={() => {
              const json = serializeDebugSnapshot(saveState, APP_VERSION);
              if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(json).then(
                  () => {
                    setImportStatusMsg({
                      tone: 'ok',
                      text: `Copied privacy-safe Debug Snapshot (v${APP_VERSION}, schema v${saveState.schemaVersion}).`,
                    });
                  },
                  () => {
                    setImportStatusMsg({
                      tone: 'info',
                      text: `Debug Snapshot ready: v${APP_VERSION}, schema v${saveState.schemaVersion}, WT${saveState.account.activeWorldTier ?? 1}.`,
                    });
                  }
                );
              } else {
                setImportStatusMsg({
                  tone: 'info',
                  text: `Debug Snapshot ready: v${APP_VERSION}, schema v${saveState.schemaVersion}, WT${saveState.account.activeWorldTier ?? 1}.`,
                });
              }
            }}
            className="underline underline-offset-2 text-sky-300 hover:text-sky-200"
          >
            Copy Debug Snapshot
          </button>
        </div>

        {legacyPasteOpen && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="rw1-import-input"
              type="text"
              value={legacyPasteText}
              onChange={(e) => setLegacyPasteText(e.target.value)}
              placeholder="Paste legacy RW1:... backup string"
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-xs font-mono-num"
            />
            <button
              type="button"
              disabled={!legacyPasteText.trim()}
              onClick={() => {
                const preview = parseImportedSaveContent(legacyPasteText.trim(), contentRegistry);
                if (!preview.ok) {
                  setImportStatusMsg({
                    tone: 'error',
                    text: preview.error ?? 'Invalid RW1 string.',
                  });
                  return;
                }
                setImportPreview(preview);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)] text-xs font-bold disabled:opacity-45"
            >
              Inspect &amp; Import
            </button>
          </div>
        )}
      </section>

      {/* Pre-Import Summary Modal */}
      {importPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--accent-gold)]/40 bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 id="import-preview-title" className="font-display text-base font-bold">
                  Confirm Save Import
                </h4>
                <p className="text-xs text-[var(--text-secondary)]">
                  Your current save will be backed up locally before overwriting.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close import dialog"
                onClick={() => setImportPreview(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs">
              <div>
                <dt className="text-[var(--text-secondary)]">Format</dt>
                <dd className="font-semibold">
                  {importPreview.sourceFormat === 'json-v2'
                    ? `JSON v${importPreview.schemaVersion}`
                    : 'Legacy RW1'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Version</dt>
                <dd className="font-mono-num font-semibold">v{importPreview.contentVersion}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Leader</dt>
                <dd className="font-semibold">
                  {importPreview.meta.leaderName} (Lv {importPreview.meta.leaderLevel})
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Party / Playtime</dt>
                <dd className="font-mono-num font-semibold">
                  {importPreview.meta.characterCount} heroes ·{' '}
                  {Math.floor(importPreview.meta.playtimeSeconds / 3600)}h{' '}
                  {Math.floor((importPreview.meta.playtimeSeconds % 3600) / 60)}m
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Gold</dt>
                <dd className="font-mono-num font-semibold">
                  {importPreview.meta.goldTotal.toLocaleString()}g
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Integrity</dt>
                <dd
                  className={`font-semibold ${
                    importPreview.checksumValid ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {importPreview.checksumNote}
                </dd>
              </div>
            </dl>

            {importPreview.clockSkewClamped && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                Save timestamp was ahead of your device clock and was safely clamped.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const backedUp = writePreImportBackupSnapshot(saveState);
                  setHasPreImportBackup(backedUp);
                  onImportSave(importPreview.rawText);
                  setImportPreview(null);
                  setLegacyPasteText('');
                  setLegacyPasteOpen(false);
                  setImportStatusMsg({
                    tone: 'ok',
                    text: backedUp
                      ? 'Save imported. Previous save stored in local rollback backup.'
                      : 'Save imported successfully.',
                  });
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold"
              >
                Confirm &amp; Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PC Auto-Update & Release Channel Panel */}
      <UpdatesPanel settings={settings} onPatchSettings={patchSettings} />

      {/* Collapsible Developer Tools (Collapsed by Default — All Dev/Cheat Chrome Lives Here) */}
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
                8-section cheat &amp; sandbox suite: Simulation, Character, Currencies, Items &amp; Sets, Unlocks, Combat/World, Skills (Lv 500) &amp; Diagnostics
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
          <DevToolsPanel
            saveState={saveState}
            activeChar={activeChar}
            sendIntent={sendIntent}
            onStepTicks={onStepTicks}
            onSimulateOffline={onSimulateOffline}
            onResetSeed={onResetSeed}
            onNewSave={onNewSave}
            eventLog={eventLog}
            lintReport={lintReport}
          />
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
  if (route === 'party') {
    return (
      <PartyView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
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
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onOpenInCodex={onOpenInCodex}
      />
    );
  }
  if (route === 'achievements') {
    return <AchievementsView saveState={saveState} activeChar={activeChar} />;
  }
  if (route === 'stats') {
    return <StatsView saveState={saveState} activeChar={activeChar} />;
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
