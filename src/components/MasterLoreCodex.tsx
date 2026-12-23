import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  GitBranch,
  Hammer,
  Layers,
  Lock,
  Pin,
  PinOff,
  Search,
  Shield,
  Skull,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  CODEX_CATEGORIES,
  buildCodexInventoryLookup,
  buildUnifiedCodexEntries,
  formatCodexTagLabel,
  type CodexCategoryId,
  type CodexEntrySummary,
} from '../content/lore/codexUnified';
import { getRegionById } from '../sim/frontier';
import { ALL_RARITY_TIERS, RarityMarker } from '../utils/rarityMarkers';
import { formatPassiveActivityRequirement } from '../sim/passives';
import type { CharacterState, ContentId, GameIntent, SaveState } from '../types/schema';

export interface CodexNavigationTarget {
  entryId: ContentId;
  category?: CodexCategoryId;
  nonce?: number;
}

export interface MasterLoreCodexProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  initialTarget?: CodexNavigationTarget | null;
}

const CATEGORY_ICONS: Record<CodexCategoryId, typeof BookOpen> = {
  lore: BookOpen,
  peoples: Users,
  classes: Shield,
  skills: Sparkles,
  crafting: Hammer,
  materials: Layers,
  synergies: GitBranch,
  bestiary: Skull,
  regions_factions: Compass,
  achievements: Trophy,
};

export function MasterLoreCodex({
  saveState,
  activeChar,
  sendIntent,
  initialTarget,
}: MasterLoreCodexProps) {
  const allEntries = useMemo(
    () => buildUnifiedCodexEntries(saveState, activeChar, contentRegistry),
    [saveState, activeChar]
  );

  const entryById = useMemo(() => {
    const m = new Map<ContentId, CodexEntrySummary>();
    for (const e of allEntries) m.set(e.id, e);
    return m;
  }, [allEntries]);

  const invLookup = useMemo(
    () => buildCodexInventoryLookup(saveState, activeChar),
    [saveState, activeChar]
  );

  const [activeCategory, setActiveCategory] = useState<CodexCategoryId>(
    initialTarget?.category ?? 'lore'
  );
  const [selectedEntryId, setSelectedEntryId] = useState<ContentId>(
    initialTarget?.entryId ?? 'lore_kaeldrin_anchor'
  );
  const [historyStack, setHistoryStack] = useState<
    { entryId: ContentId; category: CodexCategoryId }[]
  >([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'default' | 'name_asc' | 'level_asc' | 'level_desc' | 'owned_desc'>('default');
  const [onlyDiscovered, setOnlyDiscovered] = useState(false);
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [detailSubTab, setDetailSubTab] = useState<string>('overview');

  const entryByIdRef = useRef(entryById);
  entryByIdRef.current = entryById;
  const lastAppliedTargetKeyRef = useRef<string | null>(null);

  // Sync ONLY when external "Open in Codex" shortcut updates initialTarget (never on 10Hz sim ticks)
  useEffect(() => {
    if (!initialTarget?.entryId) return;
    const targetKey = `${initialTarget.entryId}::${initialTarget.category ?? ''}::${initialTarget.nonce ?? 0}`;
    if (lastAppliedTargetKeyRef.current === targetKey) return;
    lastAppliedTargetKeyRef.current = targetKey;

    const found = entryByIdRef.current.get(initialTarget.entryId);
    if (found) {
      setActiveCategory(found.category);
      setSelectedEntryId(found.id);
      setActiveTagFilter('all');
      setDetailSubTab('overview');
    } else if (initialTarget.category) {
      setActiveCategory(initialTarget.category);
    }
  }, [initialTarget?.entryId, initialTarget?.category, initialTarget?.nonce]);

  // Compute per-category counts & unread counts cleanly
  const categoryStats = useMemo(() => {
    const counts = new Map<CodexCategoryId, { total: number; unread: number }>();
    for (const cat of CODEX_CATEGORIES) counts.set(cat.id, { total: 0, unread: 0 });
    for (const e of allEntries) {
      const bucket = counts.get(e.category);
      if (bucket) {
        bucket.total += 1;
        if (e.unread) bucket.unread += 1;
      }
    }
    return counts;
  }, [allEntries]);

  const categoryEntries = useMemo(
    () => allEntries.filter((e) => e.category === activeCategory),
    [allEntries, activeCategory]
  );

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const e of categoryEntries) {
      if (e.filterTag) tags.add(e.filterTag);
    }
    return Array.from(tags).sort((a, b) =>
      formatCodexTagLabel(a).localeCompare(formatCodexTagLabel(b))
    );
  }, [categoryEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = categoryEntries.filter((e) => {
      if (onlyDiscovered && !e.discovered) return false;
      if (onlyPinned && !e.pinned) return false;
      if (activeTagFilter !== 'all' && e.filterTag !== activeTagFilter) return false;
      if (!q) return true;
      const formattedTag = formatCodexTagLabel(e.filterTag).toLowerCase();
      return (
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        e.filterTag.toLowerCase().includes(q) ||
        formattedTag.includes(q) ||
        (e.discovered && (e.loreBody?.toLowerCase().includes(q) ?? false))
      );
    });
    if (sortBy === 'default') return list;
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'name_asc') return a.title.localeCompare(b.title);
      if (sortBy === 'level_asc') {
        const diff = (a.sortLevel ?? 0) - (b.sortLevel ?? 0);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      }
      if (sortBy === 'level_desc') {
        const diff = (b.sortLevel ?? 0) - (a.sortLevel ?? 0);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      }
      const aCount = (a.carriedCount ?? 0) + (a.bankCount ?? 0) + (a.killCount ?? 0);
      const bCount = (b.carriedCount ?? 0) + (b.bankCount ?? 0) + (b.killCount ?? 0);
      if (bCount !== aCount) return bCount - aCount;
      return a.title.localeCompare(b.title);
    });
    return sorted;
  }, [categoryEntries, searchQuery, activeTagFilter, onlyDiscovered, onlyPinned, sortBy]);

  const activeEntry =
    entryById.get(selectedEntryId) ??
    filteredEntries[0] ??
    categoryEntries[0] ??
    allEntries[0];

  const handleSelectEntry = (entry: CodexEntrySummary, pushHistory = false) => {
    if (pushHistory && activeEntry && activeEntry.id !== entry.id) {
      setHistoryStack((prev) => [
        ...prev.slice(-19),
        { entryId: activeEntry.id, category: activeEntry.category },
      ]);
    }
    setActiveCategory(entry.category);
    setSelectedEntryId(entry.id);
    setDetailSubTab('overview');
    if (entry.unread) {
      sendIntent({ type: 'CODEX_MARK_READ', entryId: entry.entityId });
      if (entry.id !== entry.entityId) {
        sendIntent({ type: 'CODEX_MARK_READ', entryId: entry.id });
      }
    }
  };

  const handleBack = () => {
    if (historyStack.length === 0) return;
    const prev = historyStack[historyStack.length - 1]!;
    setHistoryStack((s) => s.slice(0, -1));
    setActiveCategory(prev.category);
    setSelectedEntryId(prev.entryId);
    setDetailSubTab('overview');
  };

  const handleJumpCrossLink = (targetId: ContentId, fallbackCategory: CodexCategoryId) => {
    const found = entryById.get(targetId);
    if (found) {
      handleSelectEntry(found, true);
      return;
    }
    // Fallback to category if exact ID wasn't found
    if (activeEntry) {
      setHistoryStack((prev) => [
        ...prev.slice(-19),
        { entryId: activeEntry.id, category: activeEntry.category },
      ]);
    }
    setActiveCategory(fallbackCategory);
  };

  // Determine dynamic tabbed sub-panes for the currently selected entry
  const subTabs: { id: string; label: string }[] = useMemo(() => {
    if (!activeEntry || !activeEntry.discovered) return [{ id: 'overview', label: 'Dossier' }];
    switch (activeEntry.category) {
      case 'classes':
        return [
          { id: 'overview', label: 'Lore' },
          { id: 'subclasses', label: 'Subclasses' },
          { id: 'abilities', label: 'Abilities' },
        ];
      case 'materials':
        return [
          { id: 'overview', label: 'Sources' },
          { id: 'used_in', label: 'Used In' },
          { id: 'recipes', label: 'Recipes' },
        ];
      case 'skills':
        return [
          { id: 'overview', label: 'Actions' },
          { id: 'mastery', label: 'Mastery' },
          { id: 'milestones', label: 'Milestones' },
          { id: 'passives', label: 'Passives' },
          { id: 'synergies', label: 'Synergies' },
        ];
      case 'bestiary':
        return [
          { id: 'overview', label: 'Lore' },
          { id: 'stats', label: 'Stats & Resistances' },
          { id: 'abilities', label: 'Abilities' },
          { id: 'drops', label: 'Drop Tables' },
        ];
      default:
        return [
          { id: 'overview', label: 'Chronicle' },
          { id: 'details', label: 'Details' },
        ];
    }
  }, [activeEntry]);

  const effectiveSubTab = subTabs.some((t) => t.id === detailSubTab)
    ? detailSubTab
    : subTabs[0]?.id ?? 'overview';

  const totalUnread = useMemo(
    () => allEntries.filter((e) => e.unread).length,
    [allEntries]
  );

  return (
    <section
      aria-label="Master Lore Codex Journal"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col lg:h-[calc(100vh-140px)] lg:min-h-[620px]"
    >
      {/* Top Journal Banner */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold truncate">
              Master Lore Codex — Kaeldrin &amp; The Runewild
            </h2>
            <div className="text-xs text-[var(--text-secondary)] font-mono-num flex flex-wrap items-center gap-1.5 tabular-nums">
              <span>{allEntries.length} Unified Entries</span>
              <span aria-hidden="true">·</span>
              <span>{totalUnread} Unread</span>
              <span aria-hidden="true">·</span>
              <span>{(saveState.account.codex?.pinnedIds ?? []).length} Pinned</span>
            </div>
          </div>
        </div>

        {historyStack.length > 0 && (
          <button
            type="button"
            onClick={handleBack}
            className="min-h-[36px] px-3 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back ({historyStack.length})
          </button>
        )}
      </div>

      {/* Persistent 3-Pane Journal Shell */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* PANE 1: LEFT SPINE (Category Bookmark Tabs) */}
        <aside
          aria-label="Codex Category Spine"
          className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto shrink-0"
        >
          {CODEX_CATEGORIES.map((cat, catIdx) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const st = categoryStats.get(cat.id) ?? { total: 0, unread: 0 };
            const active = activeCategory === cat.id;
            return (
              <button
                key={`cat_${cat.id}_${catIdx}`}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setActiveTagFilter('all');
                  const first = allEntries.find((e) => e.category === cat.id);
                  if (first) {
                    setSelectedEntryId(first.id);
                    setDetailSubTab('overview');
                  }
                }}
                className={`min-h-[40px] px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/60 text-[var(--accent-gold)]'
                    : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{cat.shortLabel}</span>
                </span>
                <span className="font-mono-num text-[10px] tabular-nums shrink-0">
                  {st.unread > 0 ? (
                    <span className="text-emerald-400 font-bold">{st.unread} new</span>
                  ) : (
                    st.total
                  )}
                </span>
              </button>
            );
          })}
        </aside>

        {/* PANE 2: MIDDLE PAGE (Searchable Index) */}
        <div
          aria-label="Codex Searchable Index"
          className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] flex flex-col min-h-[280px] lg:min-h-0"
        >
          {/* Fast Filter Bar */}
          <div className="p-3 border-b border-[var(--border-hairline)] space-y-2 shrink-0 bg-[var(--bg-surface)]">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search Codex entries"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${CODEX_CATEGORIES.find((c) => c.id === activeCategory)?.label ?? 'Codex'}...`}
                className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs focus:outline-none focus:border-[var(--accent-gold)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOnlyDiscovered((v) => !v)}
                className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                  onlyDiscovered
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Discovered Only
              </button>
              <button
                type="button"
                onClick={() => setOnlyPinned((v) => !v)}
                className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                  onlyPinned
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                Pinned
              </button>
              {availableTags.length > 1 && (
                <select
                  aria-label="Filter by domain or tier tag"
                  data-testid="codex-tag-filter-select"
                  value={activeTagFilter}
                  onChange={(e) => setActiveTagFilter(e.target.value)}
                  className="min-h-[28px] px-2 rounded-lg text-[11px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                >
                  <option value="all">All Tags ({categoryEntries.length})</option>
                  {availableTags.map((tag, tagIdx) => (
                    <option key={`tag_${activeCategory}_${tag}_${tagIdx}`} value={tag}>
                      {formatCodexTagLabel(tag)}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Sort Codex entries"
                data-testid="codex-sort-select"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'default' | 'name_asc' | 'level_asc' | 'level_desc' | 'owned_desc'
                  )
                }
                className="min-h-[28px] px-2 rounded-lg text-[11px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              >
                <option value="default">Sort: Default</option>
                <option value="name_asc">Sort: Name (A–Z)</option>
                <option value="level_asc">Sort: Level / Tier (Low → High)</option>
                <option value="level_desc">Sort: Level / Tier (High → Low)</option>
                <option value="owned_desc">Sort: Owned / Kills</option>
              </select>
            </div>
            {availableTags.length > 1 && (
              <div
                data-testid="codex-tag-pills"
                className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pt-0.5"
              >
                <button
                  type="button"
                  onClick={() => setActiveTagFilter('all')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    activeTagFilter === 'all'
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  All
                </button>
                {availableTags.map((tag) => (
                  <button
                    key={`pill_${activeCategory}_${tag}`}
                    type="button"
                    data-testid={`codex-tag-pill-${tag}`}
                    onClick={() => setActiveTagFilter(tag)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                      activeTagFilter === tag
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {formatCodexTagLabel(tag)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Scrollable Compact Entry Rows */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1 max-h-[340px] lg:max-h-none">
            {filteredEntries.length === 0 ? (
              <div className="p-4 text-xs text-[var(--text-secondary)] text-center">
                No entries match the current search or filter.
              </div>
            ) : (
              filteredEntries.map((entry, entryIdx) => {
                const isSelected = activeEntry?.id === entry.id;
                return (
                  <button
                    key={`${entry.category}_${entry.id}_${entryIdx}`}
                    type="button"
                    onClick={() => handleSelectEntry(entry)}
                    className={`w-full rounded-xl border px-2.5 py-2 text-left flex items-center gap-2.5 transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                        : 'border-transparent hover:border-[var(--border-hairline)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    {entry.discovered && entry.imageKey ? (
                      <AssetCrest imageKey={entry.imageKey} alt={entry.title} sizeClass="w-8 h-8" />
                    ) : (
                      <div className="w-8 h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center shrink-0">
                        {entry.discovered ? (
                          <BookOpen className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`text-xs font-bold truncate ${
                            entry.discovered ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {entry.title}
                        </span>
                        <span className="text-[10px] font-mono-num text-[var(--text-secondary)] shrink-0 inline-flex items-center gap-1">
                          {entry.pinned && '★ '}
                          {!entry.unread &&
                            entry.tierLabel &&
                            ALL_RARITY_TIERS.includes(entry.tierLabel.toLowerCase() as any) && (
                              <RarityMarker tier={entry.tierLabel.toLowerCase()} />
                            )}
                          <span>{entry.unread ? 'NEW' : entry.tierLabel ?? ''}</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate capitalize">
                        {entry.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* PANE 3: RIGHT PAGE (Reader / Entry Sheet) */}
        <div
          aria-label="Codex Reader Sheet"
          className="lg:col-span-6 flex flex-col min-h-[340px] lg:min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4"
        >
          {activeEntry ? (
            <>
              {/* Entry Header */}
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
                <div className="flex items-start gap-3 min-w-0">
                  {activeEntry.discovered && activeEntry.imageKey ? (
                    <AssetCrest
                      imageKey={activeEntry.imageKey}
                      alt={activeEntry.title}
                      sizeClass="w-12 h-12"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center shrink-0">
                      {activeEntry.discovered ? (
                        <BookOpen className="h-5 w-5 text-[var(--accent-gold)]" />
                      ) : (
                        <Lock className="h-5 w-5 text-[var(--text-secondary)]" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold leading-snug">
                      {activeEntry.title}
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5">
                      <span>{CODEX_CATEGORIES.find((c) => c.id === activeEntry.category)?.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeEntry.discovered ? 'Discovered' : '??? Undiscovered'}</span>
                      {activeEntry.filterTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatCodexTagLabel(activeEntry.filterTag)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={activeEntry.pinned ? 'Unpin entry' : 'Pin entry'}
                  onClick={() => sendIntent({ type: 'CODEX_TOGGLE_PIN', entryId: activeEntry.id })}
                  className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeEntry.pinned
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {activeEntry.pinned ? (
                    <>
                      <PinOff className="h-3.5 w-3.5" />
                      Pinned
                    </>
                  ) : (
                    <>
                      <Pin className="h-3.5 w-3.5" />
                      Pin
                    </>
                  )}
                </button>
              </div>

              {/* Undiscovered Silhouette Gate */}
              {!activeEntry.discovered ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 text-center space-y-2.5">
                  <Lock className="h-8 w-8 text-[var(--text-secondary)] mx-auto" />
                  <div className="font-display text-base font-bold">??? — Entry Sealed</div>
                  <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                    {activeEntry.unlockHint}
                  </p>
                </div>
              ) : (
                <>
                  {/* Quick-Stat Strip (tabular numerals) */}
                  {activeEntry.quickStats.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono-num tabular-nums">
                      {activeEntry.quickStats.map((st, statIdx) => (
                        <div
                          key={`stat_${activeEntry.category}_${activeEntry.id}_${st.label}_${statIdx}`}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2"
                        >
                          <div className="text-[10px] text-[var(--text-secondary)]">{st.label}</div>
                          <div className="text-xs font-bold text-[var(--accent-gold)] capitalize truncate">
                            {st.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tabbed Sub-Panes */}
                  {subTabs.length > 1 && (
                    <div
                      role="tablist"
                      aria-label="Entry sections"
                      className="flex flex-wrap gap-1 border-b border-[var(--border-hairline)] pb-2"
                    >
                      {subTabs.map((tab, tabIdx) => {
                        const active = effectiveSubTab === tab.id;
                        return (
                          <button
                            key={`subtab_${activeEntry.category}_${activeEntry.id}_${tab.id}_${tabIdx}`}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setDetailSubTab(tab.id)}
                            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Dynamic Sub-Pane Content */}
                  <div className="space-y-3 text-xs leading-relaxed">
                    <CodexDetailSubPane
                      entry={activeEntry}
                      subTab={effectiveSubTab}
                      saveState={saveState}
                      activeChar={activeChar}
                      invLookup={invLookup}
                      onJumpCrossLink={handleJumpCrossLink}
                    />
                  </div>
                </>
              )}

              {/* Cross-Link Navigation Chips */}
              {activeEntry.discovered && activeEntry.relatedLinks.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2 mt-auto">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Related Entries
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeEntry.relatedLinks.map((link, linkIdx) => (
                      <button
                        key={`rel_${activeEntry.category}_${activeEntry.id}_${link.category}_${link.id}_${linkIdx}`}
                        type="button"
                        onClick={() => handleJumpCrossLink(link.id, link.category)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)] text-xs font-semibold text-[var(--text-primary)] transition-colors whitespace-nowrap"
                      >
                        {link.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-xs text-[var(--text-secondary)]">
              Select a Codex entry to inspect its dossier.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function CodexDetailSubPane({
  entry,
  subTab,
  saveState,
  activeChar,
  invLookup,
  onJumpCrossLink,
}: {
  entry: CodexEntrySummary;
  subTab: string;
  saveState: SaveState;
  activeChar: CharacterState;
  invLookup: { carriedByItemId: Map<ContentId, number>; bankByItemId: Map<ContentId, number> };
  onJumpCrossLink: (id: ContentId, category: CodexCategoryId) => void;
}) {
  // CLASSES SUB-PANES
  if (entry.category === 'classes') {
    const cls = contentRegistry.classes.get(entry.entityId);
    if (!cls) return null;
    if (subTab === 'subclasses') {
      return (
        <div className="space-y-2.5">
          {cls.subclasses.map((sub, idx) => (
            <div
              key={`cls_sub_${cls.id}_${sub.id}_${idx}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[var(--accent-gold)]">
                  {contentRegistry.strings.t(sub.nameKey)}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  Unlock Lv {sub.unlockClassLevel}
                </span>
              </div>
              <p className="text-[var(--text-secondary)]">
                {contentRegistry.strings.t(sub.descriptionKey)}
              </p>
              <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                Abilities:{' '}
                {sub.abilityIds
                  .map((aid) => {
                    const ab = contentRegistry.abilities.get(aid);
                    return ab ? contentRegistry.strings.t(ab.nameKey) : aid;
                  })
                  .join(' · ')}
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (subTab === 'abilities') {
      const allClassAbIds = Array.from(
        new Set([...cls.coreAbilityIds, ...cls.subclasses.flatMap((s) => s.abilityIds)])
      );
      return (
        <div className="space-y-2">
          {allClassAbIds.map((aid, idx) => {
            const ab = contentRegistry.abilities.get(aid);
            if (!ab) return null;
            return (
              <div
                key={`cls_ab_${cls.id}_${ab.id}_${idx}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{contentRegistry.strings.t(ab.nameKey)}</span>
                  <span className="font-mono-num text-[11px] text-[var(--accent-gold)] tabular-nums">
                    Lv {ab.unlockClassLevel} · CD {(ab.cooldownTicks / 10).toFixed(1)}s
                  </span>
                </div>
                <p className="text-[var(--text-secondary)]">
                  {contentRegistry.strings.t(ab.descriptionKey)}
                </p>
                <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                  Damage Coeff: {ab.damageCoeff}x
                  {ab.resourceCost.length > 0
                    ? ` · Cost: ${ab.resourceCost.map((c) => `${c.amount} ${c.resourceId}`).join(', ')}`
                    : ''}
                </div>
              </div>
            );
          })}
        </div>
      );
    }
  }

  // MATERIALS & ITEMS SUB-PANES (Sources / Used In with Carried + Bank Vault counts / Recipes)
  if (entry.category === 'materials') {
    const item = contentRegistry.items.get(entry.entityId);
    if (!item) return null;
    const carried = invLookup.carriedByItemId.get(item.id) ?? 0;
    const bank = invLookup.bankByItemId.get(item.id) ?? 0;

    if (subTab === 'overview') {
      const gatherSources = contentRegistry.actions
        .all()
        .filter((a) => a.outputs.some((o) => o.itemId === item.id));
      const enemySources = contentRegistry.enemies.all().filter((en) => {
        const lt = contentRegistry.lootTables.get(en.lootTableId);
        if (!lt) return false;
        return [...lt.fixedDrops, ...lt.rollingDrops].some((d) => d.itemId === item.id);
      });
      return (
        <div className="space-y-3">
          {entry.loreBody && <p className="text-[var(--text-secondary)]">{entry.loreBody}</p>}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono-num tabular-nums">
            <div className="font-bold text-[var(--text-primary)] mb-1">Vault &amp; Bag Holdings</div>
            <div className="text-[var(--text-secondary)]">
              Carried Inventory: <strong className="text-[var(--accent-gold)]">{carried}</strong> ·
              Shared Account Bank: <strong className="text-emerald-400">{bank}</strong> · Combined:{' '}
              <strong>{carried + bank}</strong>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold">Gathering &amp; Skill Sources ({gatherSources.length})</div>
            {gatherSources.length === 0 ? (
              <div className="text-[var(--text-secondary)]">Not directly gathered by a skill action.</div>
            ) : (
              gatherSources.slice(0, 8).map((a, idx) => {
                const sk = contentRegistry.skills.get(a.skillId);
                return (
                  <button
                    key={`mat_src_${item.id}_${a.id}_${idx}`}
                    type="button"
                    onClick={() => onJumpCrossLink(a.skillId, 'skills')}
                    className="w-full text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 hover:border-[var(--accent-gold)]"
                  >
                    <span className="font-semibold">{contentRegistry.strings.t(a.nameKey)}</span>
                    <span className="text-[var(--text-secondary)]">
                      {' '}
                      · {sk ? contentRegistry.strings.t(sk.nameKey) : a.skillId} Lv {a.levelReq}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {enemySources.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold">Enemy Drops ({enemySources.length})</div>
              {enemySources.slice(0, 6).map((en, idx) => (
                <button
                  key={`mat_drop_${item.id}_${en.id}_${idx}`}
                  type="button"
                  onClick={() => onJumpCrossLink(en.id, 'bestiary')}
                  className="w-full text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 hover:border-[var(--accent-gold)]"
                >
                  <span className="font-semibold">{contentRegistry.strings.t(en.nameKey)}</span>
                  <span className="text-[var(--text-secondary)]"> · Lv {en.level}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (subTab === 'used_in') {
      const usedInRecipes = contentRegistry.recipes
        .all()
        .filter((r) => r.inputs.some((i) => i.itemId === item.id));
      const usedInStations = contentRegistry.stations
        .all()
        .filter((st) => st.tiers.some((t) => t.buildCost.some((c) => c.itemId === item.id)));
      return (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono-num tabular-nums">
            Available for Crafting (Carried + Shared Bank):{' '}
            <strong className="text-emerald-400">
              {carried} Bag + {bank} Bank = {carried + bank}
            </strong>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold">Used In Recipes ({usedInRecipes.length})</div>
            {usedInRecipes.length === 0 ? (
              <div className="text-[var(--text-secondary)]">Not consumed as a recipe ingredient.</div>
            ) : (
              usedInRecipes.map((rec, idx) => {
                const needQty = rec.inputs.find((i) => i.itemId === item.id)?.quantity ?? 1;
                const hasEnough = carried + bank >= needQty;
                return (
                  <button
                    key={`mat_used_${item.id}_${rec.id}_${idx}`}
                    type="button"
                    onClick={() => onJumpCrossLink(rec.id, 'crafting')}
                    className="w-full text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between gap-2 hover:border-[var(--accent-gold)]"
                  >
                    <span className="font-semibold">{contentRegistry.strings.t(rec.nameKey)}</span>
                    <span className={`font-mono-num ${hasEnough ? 'text-emerald-400' : 'text-amber-300'}`}>
                      Need {needQty} (Have {carried + bank})
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {usedInStations.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold">Used In Workshop Stations ({usedInStations.length})</div>
              <div className="text-[var(--text-secondary)]">
                {usedInStations.map((s) => contentRegistry.strings.t(s.nameKey)).join(' · ')}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (subTab === 'recipes') {
      const recipes = contentRegistry.recipes.forItem(item.id);
      return (
        <div className="space-y-2">
          {recipes.length === 0 ? (
            <div className="text-[var(--text-secondary)]">
              No crafting recipe directly outputs this item.
            </div>
          ) : (
            recipes.map((rec, idx) => (
              <button
                key={`mat_rec_${item.id}_${rec.id}_${idx}`}
                type="button"
                onClick={() => onJumpCrossLink(rec.id, 'crafting')}
                className="w-full text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1 hover:border-[var(--accent-gold)]"
              >
                <div className="font-bold">{contentRegistry.strings.t(rec.nameKey)}</div>
                <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  Inputs:{' '}
                  {rec.inputs
                    .map((i) => {
                      const d = contentRegistry.items.get(i.itemId);
                      return `${i.quantity}× ${d ? contentRegistry.strings.t(d.nameKey) : i.itemId}`;
                    })
                    .join(', ')}
                </div>
              </button>
            ))
          )}
        </div>
      );
    }
  }

  // SKILLS SUB-PANES (Actions / Mastery / Milestones / Passives / Synergies)
  if (entry.category === 'skills') {
    const sk = contentRegistry.skills.get(entry.entityId);
    if (!sk) return null;
    if (subTab === 'overview') {
      const actions = contentRegistry.actions.bySkill(sk.id);
      return (
        <div className="space-y-2">
          {entry.loreBody && <p className="text-[var(--text-secondary)]">{entry.loreBody}</p>}
          {actions.map((a, idx) => (
            <div
              key={`sk_act_${sk.id}_${a.id}_${idx}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold">{contentRegistry.strings.t(a.nameKey)}</div>
                <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  Lv {a.levelReq} · {(a.durationTicks / 10).toFixed(1)}s · +{a.xp} XP
                </div>
              </div>
              <span className="font-mono-num text-[11px] text-[var(--accent-gold)]">
                +{a.masteryXp} Mastery
              </span>
            </div>
          ))}
        </div>
      );
    }
    if (subTab === 'mastery') {
      const actions = contentRegistry.actions.bySkill(sk.id);
      return (
        <div className="space-y-2">
          {actions.map((a, idx) => {
            const m = contentRegistry.masteries.get(a.masteryId);
            const curM = saveState.account.masteryTracks[a.masteryId]?.level ?? 0;
            return (
              <div
                key={`sk_mast_${sk.id}_${a.masteryId}_${idx}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono-num tabular-nums"
              >
                <div className="font-sans font-bold">{contentRegistry.strings.t(a.nameKey)}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Mastery Lv {curM} / 500 · Speed +
                  {m?.bonusesPerLevel.speedPct ?? 0}%/lv · Yield +{m?.bonusesPerLevel.yieldPct ?? 0}%/lv
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    if (subTab === 'milestones') {
      const milestones = contentRegistry.milestones.bySkill(sk.id);
      const curLv = activeChar.skills[sk.id]?.level ?? 1;
      return (
        <div className="space-y-2">
          {milestones.map((m, idx) => (
            <div
              key={`sk_ms_${sk.id}_${m.id}_${idx}`}
              className={`rounded-xl border p-3 flex items-center justify-between ${
                curLv >= m.level
                  ? 'border-emerald-500/45 bg-emerald-500/10'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
              }`}
            >
              <div>
                <div className="font-bold">
                  Lv {m.level} — {contentRegistry.strings.t(m.nameKey)}
                </div>
              </div>
              <span className="font-mono-num text-[11px]">
                {curLv >= m.level ? 'Unlocked' : `Req Lv ${m.level}`}
              </span>
            </div>
          ))}
        </div>
      );
    }
    if (subTab === 'passives') {
      const passives = contentRegistry.passives.bySkill(sk.id);
      return (
        <div className="space-y-2">
          {passives.length === 0 ? (
            <div className="text-[var(--text-secondary)]">No passive automation tracks for this skill.</div>
          ) : (
            passives.map((p, idx) => (
              <div
                key={`sk_pas_${sk.id}_${p.id}_${idx}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
              >
                <div className="font-bold">{contentRegistry.strings.t(p.nameKey)}</div>
                <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  Cycle Mult: {p.cycleMultiplierTicks}x · {formatPassiveActivityRequirement(p, contentRegistry)}
                </div>
              </div>
            ))
          )}
        </div>
      );
    }
    if (subTab === 'synergies') {
      return (
        <div className="space-y-2">
          {sk.synergyEdges.length === 0 ? (
            <div className="text-[var(--text-secondary)]">No outgoing synergy edges defined.</div>
          ) : (
            sk.synergyEdges.map((edge, idx) => {
              const target = contentRegistry.skills.get(edge.targetSkillId);
              return (
                <button
                  key={`sk_syn_${sk.id}_${edge.targetSkillId}_${idx}`}
                  type="button"
                  onClick={() => onJumpCrossLink(edge.targetSkillId, 'skills')}
                  className="w-full text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 hover:border-[var(--accent-gold)]"
                >
                  <div className="font-bold text-[var(--accent-gold)]">
                    → {target ? contentRegistry.strings.t(target.nameKey) : edge.targetSkillId}
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    {contentRegistry.strings.t(edge.descriptionKey)}
                  </div>
                </button>
              );
            })
          )}
        </div>
      );
    }
  }

  // BESTIARY SUB-PANES (Lore / Stats & Resistances / Abilities / Drop Tables)
  if (entry.category === 'bestiary') {
    const enemy = contentRegistry.enemies.get(entry.entityId);
    if (!enemy) return null;
    if (subTab === 'stats') {
      return (
        <div className="space-y-3 font-mono-num tabular-nums">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(enemy.stats).map(([k, v], idx) => (
              <div
                key={`en_stat_${enemy.id}_${k}_${idx}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2"
              >
                <div className="text-[10px] text-[var(--text-secondary)] capitalize">{k}</div>
                <div className="font-bold">{v}</div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
            <div className="font-sans font-bold mb-1">Elemental &amp; Physical Resistances</div>
            <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-secondary)] capitalize">
              {Object.entries(enemy.resistances).length === 0 ? (
                <span>No elemental resistances.</span>
              ) : (
                Object.entries(enemy.resistances).map(([dmg, pct], idx) => (
                  <span key={`en_res_${enemy.id}_${dmg}_${idx}`}>
                    {dmg}: <strong>{pct}%</strong>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }
    if (subTab === 'abilities') {
      return (
        <div className="space-y-2">
          {enemy.abilities.length === 0 ? (
            <div className="text-[var(--text-secondary)]">Uses basic {enemy.combatStyle} strikes only.</div>
          ) : (
            enemy.abilities.map((a, idx) => {
              const ab = contentRegistry.abilities.get(a.abilityId);
              return (
                <div
                  key={`en_ab_${enemy.id}_${a.abilityId}_${idx}`}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
                >
                  <div className="font-bold">
                    {ab ? contentRegistry.strings.t(ab.nameKey) : a.abilityId}
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    {ab ? contentRegistry.strings.t(ab.descriptionKey) : 'Enemy special attack.'}
                  </div>
                </div>
              );
            })
          )}
        </div>
      );
    }
    if (subTab === 'drops') {
      const lt = contentRegistry.lootTables.get(enemy.lootTableId);
      const kills = saveState.account.codex?.killCounts?.[enemy.id] ?? 0;
      return (
        <div className="space-y-2.5">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 font-mono-num tabular-nums">
            Total Kills Logged: <strong className="text-[var(--accent-gold)]">{kills}</strong>
            {lt ? ` · Gold Drop: ${lt.goldRange[0]}–${lt.goldRange[1]}g` : ''}
          </div>
          {lt && (
            <div className="space-y-1.5">
              {[...lt.fixedDrops, ...lt.rollingDrops].map((d, idx) => {
                const it = contentRegistry.items.get(d.itemId);
                return (
                  <button
                    key={`en_drop_${enemy.id}_${d.itemId}_${idx}`}
                    type="button"
                    onClick={() => onJumpCrossLink(d.itemId, 'materials')}
                    className="w-full text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 flex items-center justify-between hover:border-[var(--accent-gold)]"
                  >
                    <span className="font-semibold">
                      {it ? contentRegistry.strings.t(it.nameKey) : d.itemId} ({d.minQty}–{d.maxQty})
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                      {d.tierRange[0]}–{d.tierRange[1]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }
  }

  // DETAILS SUB-PANE FOR REGIONS / FACTIONS / PEOPLES / LORE
  if (subTab === 'details' && entry.category === 'regions_factions') {
    const reg = getRegionById(entry.entityId, saveState.world, contentRegistry);
    if (reg) {
      return (
        <div className="space-y-2.5">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 space-y-1">
            <div className="font-bold">Geography &amp; Settlements</div>
            <div className="text-[var(--text-secondary)]">
              Biome: <span className="capitalize">{reg.biome.replace(/_/g, ' ')}</span>
              {reg.capitalName ? ` · Capital: ${reg.capitalName}` : ''}
            </div>
            {reg.settlements && reg.settlements.length > 0 && (
              <div className="text-[var(--text-secondary)]">
                Settlements: {reg.settlements.join(' · ')}
              </div>
            )}
            {reg.landmarks && reg.landmarks.length > 0 && (
              <div className="text-[var(--text-secondary)]">
                Landmarks: {reg.landmarks.join(' · ')}
              </div>
            )}
            {reg.frontierMeta && (
              <div className="text-[var(--accent-gold)] pt-1">
                {reg.frontierMeta.geographyFeatures.join(' · ')}
              </div>
            )}
          </div>
        </div>
      );
    }
  }

  // DEFAULT OVERVIEW / CHRONICLE PANE
  return (
    <div className="space-y-2.5">
      {entry.tagline && (
        <div className="italic text-[var(--accent-gold)] font-medium">{entry.tagline}</div>
      )}
      {entry.loreBody && <p className="text-[var(--text-secondary)]">{entry.loreBody}</p>}
      {entry.authorNote && (
        <div className="text-[11px] font-mono-num text-[var(--text-secondary)]/85 border-t border-[var(--border-hairline)] pt-2">
          {entry.authorNote}
        </div>
      )}
    </div>
  );
}
