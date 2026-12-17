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
import { QuestsAndNpcView } from './QuestsAndNpcView';
import { SHIPPED_CONTENT_BUNDLE } from '../content/bundle';
import type { SaveMetaIndex } from '../persistence/atomicSave';
import { contentRegistry } from '../registry/contentRegistry';
import { formatLintIssue, lintContentBundle } from '../registry/linter';
import { formatTicksDuration } from '../sim/clock';
import { OFFLINE_MAX_TICKS } from '../sim/offlineSummary';
import type {
  CharacterState,
  GameIntent,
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

export function LoreCodexView({ saveState }: { saveState: SaveState }) {
  const allLore = useMemo(() => contentRegistry.lore.all(), []);
  const allRaces = useMemo(() => contentRegistry.races.all(), []);
  const allClasses = useMemo(() => contentRegistry.classes.all(), []);
  const allEnemies = useMemo(() => contentRegistry.enemies.all(), []);
  const discoveredSet = useMemo(
    () => new Set(saveState.account.discoveredLoreIds),
    [saveState.account.discoveredLoreIds]
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">Lore Codex</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Chronicles of Kaeldrin and The Runewild — the infinite Frontier and fractured
              ley-lattice beyond the realm&apos;s wards
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--bg-elevated)] p-4 space-y-1.5">
          <div className="font-display text-sm font-bold text-[var(--accent-gold)]">
            The Runewild Frontier
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Beyond the timber halls of Oakhaven Reach and the iron-ribbed ridges of Ironcrag lies
            The Runewild: a boundless Frontier where Kaeldrin&apos;s ancient ley-lattice fractured
            into shifting veins of star-ore, forgotten smelteries, and storm-forged guardians.
          </p>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Chronicle Entries ({discoveredSet.size}/{allLore.length} Discovered)
          </h3>
          {allLore.map((entry) => {
            const discovered = discoveredSet.has(entry.id);
            return (
              <div
                key={entry.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold">
                    {discovered ? contentRegistry.strings.t(entry.titleKey) : 'Undiscovered Chronicle'}
                  </span>
                  <span className="text-[11px] font-mono-num text-[var(--text-secondary)] capitalize">
                    {entry.category}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {discovered
                    ? contentRegistry.strings.t(entry.bodyKey)
                    : 'Complete regional quests and speak with Anchor NPCs to uncover this entry.'}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Peoples, Disciplines & Bestiary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-bold">Peoples &amp; Classes of Kaeldrin</h3>
          <div className="space-y-2.5">
            {allRaces.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-start gap-3"
              >
                <AssetCrest
                  imageKey={r.imageKey}
                  alt={contentRegistry.strings.t(r.nameKey)}
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold">
                    {contentRegistry.strings.t(r.nameKey)}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {contentRegistry.strings.t(r.loreKey)}
                  </p>
                </div>
              </div>
            ))}
            {allClasses.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-start gap-3"
              >
                <AssetCrest
                  imageKey={c.imageKey}
                  alt={contentRegistry.strings.t(c.nameKey)}
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold">
                    {contentRegistry.strings.t(c.nameKey)}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] capitalize">
                    {c.category} discipline · Resources: {c.resources.join(', ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-bold">Bestiary ({allEnemies.length})</h3>
          <div className="space-y-2">
            {allEnemies.map((enemy) => (
              <div
                key={enemy.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3"
              >
                <AssetCrest
                  imageKey={enemy.imageKey}
                  alt={contentRegistry.strings.t(enemy.nameKey)}
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">
                    {contentRegistry.strings.t(enemy.nameKey)}
                  </div>
                  <div className="text-[11px] font-mono-num text-[var(--text-secondary)] capitalize">
                    Lv {enemy.level} · {enemy.maxHp} HP · {enemy.combatStyle} · {enemy.tier}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function WorldMapView({
  activeChar,
  onTravelToCombat,
}: {
  activeChar: CharacterState;
  onTravelToCombat: () => void;
}) {
  const allRegions = useMemo(() => contentRegistry.regions.all(), []);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">World Map</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Chart safe holdings in Kaeldrin and perilous frontiers bordering The Runewild
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {allRegions.map((reg) => {
            const isSafe = reg.safetyProfile === 'safe';
            const isHere = activeChar.currentRegionId === reg.id;
            return (
              <div
                key={reg.id}
                className={`rounded-2xl border p-4 space-y-3 flex flex-col justify-between ${
                  isHere
                    ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-base font-bold flex items-center gap-1.5">
                        {isSafe ? (
                          <Shield className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Flame className="h-4 w-4 text-amber-400 shrink-0" />
                        )}
                        {contentRegistry.strings.t(reg.nameKey)}
                      </div>
                      <div className="text-xs font-mono-num text-[var(--text-secondary)]">
                        Lv {reg.levelBand[0]}–{reg.levelBand[1]} · {reg.xpMult}x XP · {reg.lootMult}x Loot
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono-num uppercase font-bold ${
                        isSafe ? 'text-emerald-400' : 'text-red-300'
                      }`}
                    >
                      {reg.safetyProfile}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed capitalize">
                    {reg.layer} region · {reg.biome.replace(/_/g, ' ')} biome
                  </p>

                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isSafe
                      ? 'Safe Zone: zero death penalty; carried items, gold, and levels are protected.'
                      : 'Perilous Zone: online allows Catastrophic death; offline blocks Catastrophic and shifts rolled severity down 1 step (floored at Minor).'}
                  </div>

                  <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                    Foes: {reg.enemyIds.length} · Dungeons: {reg.dungeonIds.length}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onTravelToCombat}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Swords className="h-4 w-4" />
                  {isHere ? 'Open Local Hunting Grounds' : 'Travel to Combat'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function FactionsView({ activeChar }: { activeChar: CharacterState }) {
  const crownRep = activeChar.factionReputation.valerian_crown ?? 0;
  const crownTokens = activeChar.factionTokens.valerian_crown ?? 0;

  const ranks = [
    { name: 'Stranger', minRep: 0, perk: 'Standard outfitter stock & quest access' },
    { name: 'Recognized', minRep: 100, perk: 'Oakhaven Outfitter Guild Favor unlocked' },
    { name: 'Allied', minRep: 350, perk: 'Rotating rare supply discounts & iron charters' },
    { name: 'Sworn Champion', minRep: 750, perk: 'Frontier expedition contracts in The Runewild' },
  ];

  const currentRank =
    [...ranks].reverse().find((r) => crownRep >= r.minRep) ?? ranks[0];
  const nextRank = ranks.find((r) => crownRep < r.minRep);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-[var(--accent-gold)]" />
          <div>
            <h2 className="font-display text-lg font-bold">Factions &amp; Standing</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Reputation and Faction Tokens are tracked per character ({activeChar.name})
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--accent-gold)]/40 bg-[var(--bg-elevated)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold">The Valerian Crown</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Stewards of Oakhaven Reach and guardians of the Kaeldrin trade roads
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono-num">
              <span>
                Rank: <strong className="text-[var(--accent-gold)]">{currentRank.name}</strong>
              </span>
              <span>
                Rep: <strong>{crownRep}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Coins className="h-3.5 w-3.5 text-emerald-400" />
                Tokens: <strong className="text-emerald-400">{crownTokens}</strong>
              </span>
            </div>
          </div>

          {nextRank && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-secondary)]">
                <span>Next Rank: {nextRank.name}</span>
                <span>
                  {crownRep} / {nextRank.minRep}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-gold)] origin-left"
                  style={{ transform: `scaleX(${Math.min(1, crownRep / nextRank.minRep)})` }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {ranks.map((r) => {
              const achieved = crownRep >= r.minRep;
              return (
                <div
                  key={r.name}
                  className={`rounded-xl border p-3 space-y-1 ${
                    achieved
                      ? 'border-emerald-500/35 bg-emerald-500/8'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{r.name}</span>
                    <span className="font-mono-num text-[11px]">
                      {achieved ? 'Reached' : `${r.minRep} Rep`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">{r.perk}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

export function AchievementsView({
  saveState,
  activeChar,
}: {
  saveState: SaveState;
  activeChar: CharacterState;
}) {
  const allSkills = useMemo(() => contentRegistry.skills.all(), []);
  const allQuests = useMemo(() => contentRegistry.quests.all(), []);
  const allStations = useMemo(() => contentRegistry.stations.all(), []);

  const milestoneItems = useMemo(() => {
    const list: { id: string; title: string; subtitle: string; done: boolean }[] = [];
    for (const sk of allSkills) {
      const lv = activeChar.skills[sk.id]?.level ?? 1;
      for (const mId of sk.milestoneIds) {
        const m = contentRegistry.milestones.get(mId);
        if (!m) continue;
        list.push({
          id: m.id,
          title: `${contentRegistry.strings.t(sk.nameKey)} Lv ${m.level}`,
          subtitle: contentRegistry.strings.t(m.nameKey),
          done: lv >= m.level,
        });
      }
    }
    return list;
  }, [allSkills, activeChar.skills]);

  const completedMilestones = milestoneItems.filter((m) => m.done).length;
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
              Track skill breakthroughs, account automations, quests, and workshop construction
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              label: 'Skill Milestones',
              value: `${completedMilestones}/${milestoneItems.length}`,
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
              label: 'Automations',
              value: `${saveState.account.unlockedAutomationIds.length}/2`,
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

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
            Skill Milestone Ledger
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {milestoneItems.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                  m.done
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] opacity-70'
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
  onJumpToCombat: () => void;
}) {
  if (route === 'endgame') {
    return (
      <EndgameView
        saveState={saveState}
        activeChar={activeChar}
        sendIntent={sendIntent}
        onJumpToCombat={onJumpToCombat}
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
      />
    );
  }
  if (route === 'lore') {
    return <LoreCodexView saveState={saveState} />;
  }
  if (route === 'map') {
    return <WorldMapView activeChar={activeChar} onTravelToCombat={onJumpToCombat} />;
  }
  if (route === 'factions') {
    return <FactionsView activeChar={activeChar} />;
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
