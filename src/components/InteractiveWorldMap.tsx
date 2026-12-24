import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Crosshair,
  Flame,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';
import {
  FRONTIER_SECTORS,
  FRONTIER_SECTOR_CONFIGS,
  getAllRegions,
  getFrontierUnlockStatus,
  getRegionDisplayDescription,
  getRegionDisplayName,
} from '../sim/frontier';
import type {
  CharacterState,
  ContentId,
  FrontierSectorId,
  GameIntent,
  RegionDef,
  RegionDynamicState,
  SaveState,
} from '../types/schema';

export interface InteractiveWorldMapProps {
  saveState: SaveState;
  activeChar: CharacterState;
  sendIntent: (intent: GameIntent) => void;
  onTravelToCombat: (regionId?: ContentId) => void;
  onOpenInCodex?: (entryId: ContentId, category?: string) => void;
}

type MapScope =
  | { kind: 'continent' }
  | { kind: 'region_submap'; regionId: ContentId }
  | { kind: 'frontier_sector'; sector: FrontierSectorId };

function getSafetyMeta(profile: RegionDef['safetyProfile']): {
  label: string;
  stroke: string;
  fill: string;
  textClass: string;
} {
  switch (profile) {
    case 'safe':
      return {
        label: 'SAFE',
        stroke: '#10b981',
        fill: '#064e3b',
        textClass: 'text-emerald-400',
      };
    case 'standard':
      return {
        label: 'STANDARD',
        stroke: '#38bdf8',
        fill: '#0c4a6e',
        textClass: 'text-sky-300',
      };
    case 'perilous':
      return {
        label: 'PERILOUS',
        stroke: '#f59e0b',
        fill: '#78350f',
        textClass: 'text-amber-300',
      };
    case 'abyssal':
      return {
        label: 'ABYSSAL',
        stroke: '#f43f5e',
        fill: '#881337',
        textClass: 'text-rose-300',
      };
  }
}

function getDynamicStateTone(state: RegionDynamicState): string {
  switch (state) {
    case 'blessed':
    case 'prosperous':
      return 'text-emerald-300';
    case 'reclaimed':
    case 'awakened':
      return 'text-cyan-300';
    case 'contested':
      return 'text-amber-300';
    case 'corrupted':
    case 'blighted':
      return 'text-rose-300';
  }
}

function getRegionAccessGate(
  region: RegionDef,
  saveState: SaveState,
  activeChar: CharacterState
): { canTravel: boolean; warning?: string; lockedReason?: string } {
  const maxSkillLv = Object.values(activeChar.skills).reduce(
    (m, s) => (s.level > m ? s.level : m),
    1
  );
  const maxClassLv = Object.values(activeChar.classLevels).reduce(
    (m, c) => (c.level > m ? c.level : m),
    1
  );
  const highestLv = Math.max(maxSkillLv, maxClassLv);

  if (region.frontierMeta) {
    const wt = saveState.account.highestWorldTierUnlocked ?? 1;
    if (region.frontierMeta.worldTierMin > wt && highestLv < region.levelBand[0]) {
      return {
        canTravel: true,
        warning: `High-danger Frontier (Rec. WT ${region.frontierMeta.worldTierMin}+ / Lv ${region.levelBand[0]}+)`,
      };
    }
  }
  if (region.safetyProfile === 'abyssal' && highestLv < region.levelBand[0]) {
    return {
      canTravel: true,
      warning: `Abyssal zone — recommended Lv ${region.levelBand[0]}+ (current max Lv ${highestLv})`,
    };
  }
  if (region.safetyProfile === 'perilous' && highestLv < Math.max(1, region.levelBand[0] - 4)) {
    return {
      canTravel: true,
      warning: `Perilous zone — recommended Lv ${region.levelBand[0]}+`,
    };
  }
  return { canTravel: true };
}

export function InteractiveWorldMap({
  saveState,
  activeChar,
  sendIntent,
  onTravelToCombat,
  onOpenInCodex,
}: InteractiveWorldMapProps) {
  const allRegions = useMemo(
    () => getAllRegions(saveState.world, contentRegistry),
    [saveState.world]
  );
  const anchorRegions = useMemo(
    () => allRegions.filter((r) => !r.frontierMeta),
    [allRegions]
  );
  const frontierRegions = useMemo(
    () => allRegions.filter((r) => Boolean(r.frontierMeta)),
    [allRegions]
  );
  const regionById = useMemo(() => {
    const map = new Map<ContentId, RegionDef>();
    for (const r of allRegions) map.set(r.id, r);
    return map;
  }, [allRegions]);

  const discoveredSet = useMemo(
    () => new Set(saveState.world.discoveredRegionIds ?? ['oakhaven_reach']),
    [saveState.world.discoveredRegionIds]
  );

  const frontierUnlock = useMemo(
    () => getFrontierUnlockStatus(saveState, activeChar),
    [saveState, activeChar]
  );

  const [scope, setScope] = useState<MapScope>({ kind: 'continent' });
  const [selectedRegionId, setSelectedRegionId] = useState<ContentId>(
    activeChar.currentRegionId || 'oakhaven_reach'
  );
  const [surveySector, setSurveySector] = useState<FrontierSectorId>('north');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const selectedRegion =
    regionById.get(selectedRegionId) ??
    regionById.get(activeChar.currentRegionId) ??
    allRegions[0];

  const inCombat =
    activeChar.activeTask.kind === 'combat' || activeChar.activeTask.kind === 'dungeon';

  const handleZoomIn = () => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.8, Number((z - 0.25).toFixed(2))));
  const handleResetCamera = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const handleCenterOnCurrent = () => {
    const cur = regionById.get(activeChar.currentRegionId);
    if (!cur) return;
    setSelectedRegionId(cur.id);
    if (cur.frontierMeta) {
      setScope({ kind: 'frontier_sector', sector: cur.frontierMeta.sector });
    } else {
      setScope({ kind: 'continent' });
      const coord = cur.mapCoord ?? { x: 50, y: 50 };
      setPan({ x: (50 - coord.x) * 4, y: (50 - coord.y) * 2.5 });
    }
  };

  const handleSelectRegion = (regionId: ContentId) => {
    setSelectedRegionId(regionId);
  };

  const handleDrillRegion = (region: RegionDef) => {
    setSelectedRegionId(region.id);
    if (region.frontierMeta) {
      setScope({ kind: 'frontier_sector', sector: region.frontierMeta.sector });
      setSurveySector(region.frontierMeta.sector);
    } else {
      setScope({ kind: 'region_submap', regionId: region.id });
    }
    handleResetCamera();
  };

  const handleOpenSector = (sector: FrontierSectorId) => {
    setSurveySector(sector);
    setScope({ kind: 'frontier_sector', sector });
    const inSec = frontierRegions.filter((r) => r.frontierMeta?.sector === sector);
    if (inSec.length > 0) {
      setSelectedRegionId(inSec[inSec.length - 1]!.id);
    }
    handleResetCamera();
  };

  const handleSurveyFrontier = (sector: FrontierSectorId) => {
    if (!frontierUnlock.unlocked) return;
    sendIntent({ type: 'EXPAND_FRONTIER', sector });
  };

  const mapViewBox = useMemo(() => {
    const baseW = 600;
    const baseH = 380;
    const w = baseW / zoom;
    const h = baseH / zoom;
    const cx = baseW / 2 - pan.x;
    const cy = baseH / 2 - pan.y;
    const x = Math.max(-120, Math.min(baseW - w + 120, cx - w / 2));
    const y = Math.max(-80, Math.min(baseH - h + 80, cy - h / 2));
    return `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [zoom, pan]);

  // Unique adjacency edges for continent overview
  const continentEdges = useMemo(() => {
    const seen = new Set<string>();
    const out: { from: RegionDef; to: RegionDef; key: string }[] = [];
    for (const r of anchorRegions) {
      for (const adjId of r.adjacentRegionIds) {
        const other = regionById.get(adjId);
        if (!other || other.frontierMeta) continue;
        const pair = [r.id, other.id].sort().join('--');
        if (seen.has(pair)) continue;
        seen.add(pair);
        out.push({ from: r, to: other, key: pair });
      }
    }
    return out;
  }, [anchorRegions, regionById]);

  const activeSectorRegions = useMemo(() => {
    if (scope.kind !== 'frontier_sector') return [];
    return frontierRegions
      .filter((r) => r.frontierMeta?.sector === scope.sector)
      .sort((a, b) => (a.frontierMeta?.ringDepth ?? 0) - (b.frontierMeta?.ringDepth ?? 0));
  }, [scope, frontierRegions]);

  const submapRegion =
    scope.kind === 'region_submap' ? regionById.get(scope.regionId) ?? selectedRegion : null;

  const selectedDynState: RegionDynamicState = selectedRegion
    ? saveState.world.anchorRegionStates?.[selectedRegion.id] ??
      selectedRegion.defaultDynamicState ??
      'prosperous'
    : 'prosperous';
  const selectedFaction = selectedRegion?.controllingFactionId
    ? contentRegistry.factions.get(selectedRegion.controllingFactionId)
    : undefined;
  const selectedSafety = selectedRegion ? getSafetyMeta(selectedRegion.safetyProfile) : null;
  const selectedGate = selectedRegion
    ? getRegionAccessGate(selectedRegion, saveState, activeChar)
    : null;

  return (
    <div className="space-y-4">
      {/* Header + Breadcrumb Bar */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold truncate">
                Atlas of Kaeldrin &amp; The Runewild Frontier
              </h2>
              <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5 font-mono-num">
                <span>{anchorRegions.length} Core &amp; Anchor Regions</span>
                <span aria-hidden="true">·</span>
                <span>{frontierRegions.length} Surveyed Frontier</span>
                <span aria-hidden="true">·</span>
                <span>
                  {discoveredSet.size}/{allRegions.length} Discovered
                </span>
              </div>
            </div>
          </div>

          {/* Breadcrumb & Camera Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {scope.kind !== 'continent' && (
              <button
                type="button"
                onClick={() => {
                  setScope({ kind: 'continent' });
                  handleResetCamera();
                }}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Continent Overview
              </button>
            )}
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={handleZoomOut}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="text-xs font-mono-num px-1.5 text-[var(--text-secondary)] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={handleZoomIn}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Center on current region"
              title="Center on current location"
              onClick={handleCenterOnCurrent}
              className="min-h-[38px] px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Crosshair className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              Locate
            </button>
            <button
              type="button"
              aria-label="Reset map view"
              title="Reset view"
              onClick={handleResetCamera}
              className="min-h-[38px] min-w-[38px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Breadcrumb trail + Frontier Sector Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
          <nav aria-label="Map breadcrumb" className="text-xs flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setScope({ kind: 'continent' });
                handleResetCamera();
              }}
              className={`font-semibold ${
                scope.kind === 'continent'
                  ? 'text-[var(--accent-gold)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline'
              }`}
            >
              Kaeldrin Continent
            </button>
            {scope.kind === 'region_submap' && submapRegion && (
              <>
                <span className="text-[var(--text-secondary)]">/</span>
                <span className="font-semibold text-[var(--accent-gold)]">
                  {getRegionDisplayName(submapRegion, contentRegistry)} Sub-Map
                </span>
              </>
            )}
            {scope.kind === 'frontier_sector' && (
              <>
                <span className="text-[var(--text-secondary)]">/</span>
                <span className="font-semibold text-[var(--accent-gold)]">
                  Frontier · {FRONTIER_SECTOR_CONFIGS[scope.sector].name}
                </span>
              </>
            )}
          </nav>

          {/* Sector quick-tabs */}
          <div className="flex flex-wrap items-center gap-1">
            {FRONTIER_SECTORS.map((sec) => {
              const count = frontierRegions.filter((r) => r.frontierMeta?.sector === sec).length;
              const active = scope.kind === 'frontier_sector' && scope.sector === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => handleOpenSector(sec)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {FRONTIER_SECTOR_CONFIGS[sec].name.split(' ')[0]} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 2-Column Split: Cartographic SVG Canvas + Territory Inspector */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          {/* Interactive SVG Map Canvas */}
          <div className="xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[#0b1220] overflow-hidden flex flex-col">
            <div className={`relative flex-1 min-h-[320px] sm:min-h-[380px] ${scope.kind === 'frontier_sector' ? 'overflow-x-auto' : ''}`}>
              {scope.kind === 'continent' && (
                <svg
                  role="img"
                  aria-label="Interactive Continent Map of Kaeldrin"
                  viewBox={mapViewBox}
                  className="w-full h-full min-h-[320px] sm:min-h-[380px] select-none"
                >
                  <defs>
                    <radialGradient id="rw-sea-grad" cx="50%" cy="50%" r="70%">
                      <stop offset="0%" stopColor="#132238" />
                      <stop offset="100%" stopColor="#08101d" />
                    </radialGradient>
                    <linearGradient id="rw-land-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#1e2c3a" />
                      <stop offset="60%" stopColor="#263341" />
                      <stop offset="100%" stopColor="#1c2333" />
                    </linearGradient>
                  </defs>

                  {/* Ocean & subtle cartographic grid */}
                  <rect x="-200" y="-150" width="1000" height="700" fill="url(#rw-sea-grad)" />
                  {[100, 200, 300, 400, 500].map((gx) => (
                    <line
                      key={`gx_${gx}`}
                      x1={gx}
                      y1={0}
                      x2={gx}
                      y2={380}
                      stroke="#334155"
                      strokeOpacity="0.22"
                      strokeDasharray="3 5"
                    />
                  ))}
                  {[76, 152, 228, 304].map((gy) => (
                    <line
                      key={`gy_${gy}`}
                      x1={0}
                      y1={gy}
                      x2={600}
                      y2={gy}
                      stroke="#334155"
                      strokeOpacity="0.22"
                      strokeDasharray="3 5"
                    />
                  ))}

                  {/* Frontier Outer Horizon Ring */}
                  <ellipse
                    cx={300}
                    cy={190}
                    rx={265}
                    ry={168}
                    fill="none"
                    stroke="#d4af37"
                    strokeOpacity="0.25"
                    strokeDasharray="6 6"
                  />

                  {/* Kaeldrin Anchor Continent Landmass Silhouette + Biome Tints */}
                  <path
                    d="M 118 118 Q 165 62 248 64 Q 338 56 422 72 Q 510 74 524 128 Q 528 192 486 244 Q 466 308 390 326 Q 305 338 228 292 Q 145 288 94 252 Q 72 190 118 118 Z"
                    fill="url(#rw-land-grad)"
                    stroke="#94a3b8"
                    strokeOpacity="0.42"
                    strokeWidth="2"
                  />
                  {/* Biome Wash Regions: Verdant Heartlands, Frost Peaks, Ember Caldera, Shattered Veil */}
                  <ellipse cx="220" cy="182" rx="88" ry="54" fill="#10b981" fillOpacity="0.11" />
                  <ellipse cx="386" cy="108" rx="74" ry="38" fill="#38bdf8" fillOpacity="0.12" />
                  <ellipse cx="445" cy="236" rx="62" ry="44" fill="#f97316" fillOpacity="0.11" />
                  <ellipse cx="305" cy="272" rx="78" ry="38" fill="#a855f7" fillOpacity="0.10" />

                  {/* Ley-Line Contour Curves & Geographic Terrain */}
                  <path
                    d="M 136 168 Q 220 120 302 174 T 470 156"
                    fill="none"
                    stroke="#d4af37"
                    strokeOpacity="0.22"
                    strokeWidth="1.3"
                    strokeDasharray="2 4"
                  />
                  <path
                    d="M 328 102 L 344 82 L 360 104 L 378 80 L 396 104 M 462 94 L 478 72 L 496 96"
                    fill="none"
                    stroke="#cbd5e1"
                    strokeOpacity="0.32"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M 276 152 Q 252 192 216 218 Q 168 238 112 248"
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity="0.4"
                    strokeWidth="2.1"
                  />

                  {/* Road & Ley-Route Adjacency Edges */}
                  {continentEdges.map(({ from, to, key }) => {
                    const fx = ((from.mapCoord?.x ?? 50) / 100) * 600;
                    const fy = ((from.mapCoord?.y ?? 50) / 100) * 380;
                    const tx = ((to.mapCoord?.x ?? 50) / 100) * 600;
                    const ty = ((to.mapCoord?.y ?? 50) / 100) * 380;
                    const highlighted =
                      selectedRegion?.id === from.id || selectedRegion?.id === to.id;
                    return (
                      <line
                        key={key}
                        x1={fx}
                        y1={fy}
                        x2={tx}
                        y2={ty}
                        stroke={highlighted ? '#f59e0b' : '#64748b'}
                        strokeOpacity={highlighted ? 0.85 : 0.38}
                        strokeWidth={highlighted ? 2.2 : 1.2}
                        strokeDasharray={highlighted ? undefined : '4 3'}
                      />
                    );
                  })}

                  {/* Cardinal Frontier Sector Portals */}
                  {FRONTIER_SECTORS.map((sec) => {
                    const cfg = FRONTIER_SECTOR_CONFIGS[sec];
                    const sx = (cfg.anchorCoord.x / 100) * 600;
                    const sy = (cfg.anchorCoord.y / 100) * 380;
                    const secCount = frontierRegions.filter(
                      (r) => r.frontierMeta?.sector === sec
                    ).length;
                    return (
                      <g
                        key={`portal_${sec}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open ${cfg.name} Frontier Sector`}
                        onClick={() => handleOpenSector(sec)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleOpenSector(sec);
                        }}
                        className="cursor-pointer"
                      >
                        <rect
                          x={sx - 56}
                          y={sy - 13}
                          width={112}
                          height={26}
                          rx={6}
                          fill="#0f172a"
                          stroke={frontierUnlock.unlocked ? '#d4af37' : '#475569'}
                          strokeWidth="1.2"
                        />
                        <text
                          x={sx}
                          y={sy + 3}
                          textAnchor="middle"
                          fontSize="9"
                          fontWeight="700"
                          fill={frontierUnlock.unlocked ? '#f8d36f' : '#94a3b8'}
                        >
                          {cfg.name.split(' ')[0]} Frontier ({secCount})
                        </text>
                      </g>
                    );
                  })}

                  {/* Anchor & Core Region Nodes with Threat Halos & Collision-Safe Labels */}
                  {anchorRegions.map((reg, idx) => {
                    const cx = ((reg.mapCoord?.x ?? 50) / 100) * 600;
                    const cy = ((reg.mapCoord?.y ?? 50) / 100) * 380;
                    const isHere = activeChar.currentRegionId === reg.id;
                    const isSelected = selectedRegion?.id === reg.id;
                    const isDiscovered = discoveredSet.has(reg.id);
                    const safety = getSafetyMeta(reg.safetyProfile);
                    const label = getRegionDisplayName(reg, contentRegistry);
                    const shortLabel = label.length > 16 ? `${label.slice(0, 15)}…` : label;
                    const labelYOffset = idx % 2 === 0 ? 21 : -16;

                    return (
                      <g
                        key={reg.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Select ${label}`}
                        onClick={() => handleSelectRegion(reg.id)}
                        onDoubleClick={() => handleDrillRegion(reg)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleSelectRegion(reg.id);
                        }}
                        className="cursor-pointer"
                      >
                        {/* Subtle Faction / Threat Halo */}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={14.5}
                          fill={safety.stroke}
                          fillOpacity={isDiscovered ? 0.14 : 0.05}
                        />
                        {isSelected && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={16.5}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="2"
                            strokeDasharray="3 2"
                          />
                        )}
                        {isHere && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={12.5}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="2"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={9.5}
                          fill={isDiscovered ? safety.fill : '#1e293b'}
                          stroke={isSelected ? '#fbbf24' : safety.stroke}
                          strokeWidth={isSelected ? 2.5 : 1.8}
                        />
                        <text
                          x={cx}
                          y={cy + 3.2}
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="700"
                          fill="#f8fafc"
                        >
                          {reg.levelBand[0]}
                        </text>
                        <rect
                          x={cx - 42}
                          y={cy + labelYOffset - 9}
                          width={84}
                          height={13}
                          rx={4}
                          fill="#0b1220"
                          fillOpacity="0.82"
                        />
                        <text
                          x={cx}
                          y={cy + labelYOffset}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight={isSelected || isHere ? '700' : '600'}
                          fill={isSelected ? '#fde68a' : isDiscovered ? '#e2e8f0' : '#94a3b8'}
                        >
                          {shortLabel}
                        </text>
                      </g>
                    );
                  })}

                  {/* Compass Rose */}
                  <g transform="translate(46, 336)" opacity="0.7">
                    <circle cx="0" cy="0" r="18" fill="#0f172a" stroke="#d4af37" strokeWidth="1" />
                    <path d="M0 -14 L3.5 -3 L0 0 L-3.5 -3 Z" fill="#f59e0b" />
                    <path d="M0 14 L3.5 3 L0 0 L-3.5 3 Z" fill="#64748b" />
                    <text x="0" y="-19" textAnchor="middle" fontSize="8" fill="#f59e0b" fontWeight="700">
                      N
                    </text>
                  </g>
                </svg>
              )}

              {/* Regional Sub-Map Drill-Down */}
              {scope.kind === 'region_submap' && submapRegion && (
                <svg
                  role="img"
                  aria-label={`${getRegionDisplayName(submapRegion, contentRegistry)} Regional Sub-Map`}
                  viewBox={mapViewBox}
                  className="w-full h-full min-h-[320px] sm:min-h-[380px] select-none"
                >
                  <rect x="-200" y="-150" width="1000" height="700" fill="#0d1726" />
                  <path
                    d="M 64 70 Q 190 36 330 48 Q 480 42 544 108 Q 556 226 510 318 Q 360 348 180 332 Q 58 286 64 70 Z"
                    fill="#1d2c3d"
                    stroke="#d4af37"
                    strokeOpacity="0.4"
                    strokeWidth="2"
                  />
                  {/* Capital Hub */}
                  <g>
                    <circle cx="300" cy="185" r="18" fill="#78350f" stroke="#f59e0b" strokeWidth="2.5" />
                    <text x="300" y="189" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fef3c7">
                      ★
                    </text>
                    <text x="300" y="218" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fde68a">
                      {submapRegion.capitalName ?? getRegionDisplayName(submapRegion, contentRegistry)}
                    </text>
                  </g>

                  {/* Settlements & Landmarks */}
                  {(submapRegion.settlements ?? []).slice(1).map((st, idx) => {
                    const sx = 165 + idx * 140;
                    const sy = 115;
                    return (
                      <g key={`st_${st}`}>
                        <line x1={300} y1={185} x2={sx} y2={sy} stroke="#94a3b8" strokeOpacity="0.4" strokeDasharray="3 3" />
                        <circle cx={sx} cy={sy} r="10" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.6" />
                        <text x={sx} y={sy - 14} textAnchor="middle" fontSize="10" fill="#bae6fd" fontWeight="600">
                          {st}
                        </text>
                      </g>
                    );
                  })}

                  {(submapRegion.landmarks ?? []).map((lm, idx) => {
                    const lx = 175 + idx * 240;
                    const ly = 278;
                    return (
                      <g key={`lm_${lm}`}>
                        <line x1={300} y1={185} x2={lx} y2={ly} stroke="#f59e0b" strokeOpacity="0.35" strokeDasharray="4 4" />
                        <polygon points={`${lx},${ly - 10} ${lx + 10},${ly + 8} ${lx - 10},${ly + 8}`} fill="#312e81" stroke="#a5b4fc" strokeWidth="1.5" />
                        <text x={lx} y={ly + 22} textAnchor="middle" fontSize="10" fill="#c7d2fe" fontWeight="600">
                          {lm}
                        </text>
                      </g>
                    );
                  })}

                  {/* Adjacent Border Crossings (clickable) */}
                  {submapRegion.adjacentRegionIds.map((adjId, idx) => {
                    const adj = regionById.get(adjId);
                    if (!adj) return null;
                    const angle = (idx / Math.max(1, submapRegion.adjacentRegionIds.length)) * Math.PI * 2;
                    const bx = 300 + Math.cos(angle) * 235;
                    const by = 190 + Math.sin(angle) * 145;
                    return (
                      <g
                        key={`adj_${adj.id}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Jump to border ${getRegionDisplayName(adj, contentRegistry)}`}
                        onClick={() => handleDrillRegion(adj)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') handleDrillRegion(adj);
                        }}
                        className="cursor-pointer"
                      >
                        <rect x={bx - 58} y={by - 12} width={116} height={24} rx={6} fill="#0f172a" stroke="#10b981" strokeWidth="1.2" />
                        <text x={bx} y={by + 3} textAnchor="middle" fontSize="9" fill="#6ee7b7" fontWeight="700">
                          → {getRegionDisplayName(adj, contentRegistry).slice(0, 16)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Frontier Sector Sub-Map */}
              {scope.kind === 'frontier_sector' && (() => {
                const sectorSvgWidth = Math.max(640, 220 + activeSectorRegions.length * 112);
                const maxRingDepth = Math.max(
                  4,
                  activeSectorRegions.reduce(
                    (acc, reg, i) => Math.max(acc, reg.frontierMeta?.ringDepth ?? i + 1),
                    4
                  )
                );
                return (
                <svg
                  role="img"
                  aria-label={`${FRONTIER_SECTOR_CONFIGS[scope.sector].name} Frontier Sector Map`}
                  viewBox={`0 0 ${sectorSvgWidth} 380`}
                  style={{ minWidth: sectorSvgWidth > 640 ? `${sectorSvgWidth}px` : undefined }}
                  className="w-full h-full min-h-[320px] sm:min-h-[380px] select-none"
                >
                  <rect x="-200" y="-150" width={sectorSvgWidth + 400} height="700" fill="#090f1c" />
                  {/* Concentric Ring Depth Arcs */}
                  {Array.from({ length: maxRingDepth }, (_, i) => i + 1).map((ring) => (
                    <circle
                      key={`ring_${ring}`}
                      cx={68}
                      cy={190}
                      r={ring * 112}
                      fill="none"
                      stroke="#d4af37"
                      strokeOpacity="0.16"
                      strokeDasharray="5 5"
                    />
                  ))}

                  {/* Origin Anchor Gate */}
                  <g
                    role="button"
                    tabIndex={0}
                    aria-label="Return to Kaeldrin Anchor Border"
                    onClick={() => setScope({ kind: 'continent' })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setScope({ kind: 'continent' });
                    }}
                    className="cursor-pointer"
                  >
                    <circle cx={68} cy={190} r={20} fill="#1e293b" stroke="#10b981" strokeWidth="2" />
                    <text x={68} y={193} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#6ee7b7">
                      Anchor
                    </text>
                  </g>

                  {activeSectorRegions.length === 0 ? (
                    <text x={320} y={194} textAnchor="middle" fontSize="13" fill="#94a3b8" fontWeight="600">
                      Uncharted Frontier — press Survey / Expand Frontier below to chart Ring 1
                    </text>
                  ) : (
                    activeSectorRegions.map((reg, idx) => {
                      const rx = 165 + idx * 112;
                      const ry = 190 + (idx % 2 === 0 ? -52 : 52);
                      const prevX = idx === 0 ? 68 : 165 + (idx - 1) * 112;
                      const prevY = idx === 0 ? 190 : 190 + ((idx - 1) % 2 === 0 ? -52 : 52);
                      const labelY = idx % 2 === 0 ? ry - 24 : ry + 30;
                      const isHere = activeChar.currentRegionId === reg.id;
                      const isSelected = selectedRegion?.id === reg.id;
                      const safety = getSafetyMeta(reg.safetyProfile);

                      return (
                        <g key={reg.id}>
                          <line
                            x1={prevX}
                            y1={prevY}
                            x2={rx}
                            y2={ry}
                            stroke="#d4af37"
                            strokeOpacity="0.55"
                            strokeWidth="2"
                          />
                          <g
                            role="button"
                            tabIndex={0}
                            aria-label={`Select Frontier region ${reg.nameKey}`}
                            onClick={() => handleSelectRegion(reg.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') handleSelectRegion(reg.id);
                            }}
                            className="cursor-pointer"
                          >
                            {isSelected && (
                              <circle cx={rx} cy={ry} r={20} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="3 2" />
                            )}
                            <circle
                              cx={rx}
                              cy={ry}
                              r={13}
                              fill={safety.fill}
                              stroke={isHere ? '#10b981' : safety.stroke}
                              strokeWidth={2.2}
                            />
                            <text x={rx} y={ry + 3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#f8fafc">
                              R{reg.frontierMeta?.ringDepth ?? idx + 1}
                            </text>
                            <text x={rx} y={labelY} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fde68a">
                              {reg.capitalName ?? reg.nameKey.slice(0, 14)}
                            </text>
                          </g>
                        </g>
                      );
                    })
                  )}
                </svg>
                );
              })()}
            </div>

            {/* Map Legend Footer */}
            <div className="px-3.5 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-3 font-mono-num">
                <span className="text-emerald-400 font-semibold">SAFE</span>
                <span aria-hidden="true">·</span>
                <span className="text-sky-300 font-semibold">STANDARD</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-semibold">PERILOUS</span>
                <span aria-hidden="true">·</span>
                <span className="text-rose-300 font-semibold">ABYSSAL</span>
              </div>
              <span>Click any territory to inspect · Double-click to open sub-map</span>
            </div>
          </div>

          {/* Territory Inspector Pane */}
          <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 flex flex-col justify-between gap-4">
            {selectedRegion && selectedSafety ? (
              <>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-bold leading-snug">
                        {getRegionDisplayName(selectedRegion, contentRegistry)}
                      </h3>
                      {activeChar.currentRegionId === selectedRegion.id && (
                        <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1 shrink-0">
                          <MapPin className="h-3.5 w-3.5" />
                          Here
                        </span>
                      )}
                    </div>

                    {/* Clean unboxed metadata strip */}
                    <div className="text-xs font-mono-num text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5 tabular-nums">
                      <span className={`font-bold ${selectedSafety.textClass}`}>
                        {selectedSafety.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Lv {selectedRegion.levelBand[0]}–{selectedRegion.levelBand[1]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`capitalize font-semibold ${getDynamicStateTone(selectedDynState)}`}>
                        {selectedDynState}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{discoveredSet.has(selectedRegion.id) ? 'Discovered' : 'Unvisited'}</span>
                    </div>
                  </div>

                  {getRegionDisplayDescription(selectedRegion, contentRegistry) && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {getRegionDisplayDescription(selectedRegion, contentRegistry)}
                    </p>
                  )}

                  {selectedGate?.warning && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                      <Flame className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{selectedGate.warning}</span>
                    </div>
                  )}

                  {/* Quick Stats Grid */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono-num tabular-nums">
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[10px] text-[var(--text-secondary)]">Rewards</div>
                      <div className="font-bold text-[var(--accent-gold)]">
                        {selectedRegion.xpMult}x XP · {selectedRegion.lootMult}x Loot
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[10px] text-[var(--text-secondary)]">Controlling Faction</div>
                      <div className="font-semibold truncate">
                        {selectedFaction
                          ? contentRegistry.strings.t(selectedFaction.nameKey)
                          : selectedRegion.controllingFactionId}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[10px] text-[var(--text-secondary)]">Biome &amp; Ladders</div>
                      <div className="capitalize truncate">
                        {selectedRegion.biome.replace(/_/g, ' ')}
                        {selectedRegion.dominantLadders?.length
                          ? ` (${selectedRegion.dominantLadders.join(', ')})`
                          : ''}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                      <div className="text-[10px] text-[var(--text-secondary)]">Threats &amp; POIs</div>
                      <div>
                        {selectedRegion.enemyIds.length} foes · {selectedRegion.dungeonIds.length} dungeons
                      </div>
                    </div>
                  </div>

                  {/* Geography & Frontier Details */}
                  {selectedRegion.frontierMeta && (
                    <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--bg-surface)] p-3 space-y-1.5 text-xs">
                      <div className="font-semibold text-[var(--accent-gold)] flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        Procedural Frontier · Ring {selectedRegion.frontierMeta.ringDepth}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {selectedRegion.frontierMeta.geographyFeatures.join(' · ')}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] italic leading-relaxed">
                        {selectedRegion.frontierMeta.localLoreFragment}
                      </p>
                    </div>
                  )}

                  {selectedRegion.settlements && selectedRegion.settlements.length > 0 && (
                    <div className="text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)]">Settlements: </span>
                      {selectedRegion.settlements.join(' · ')}
                    </div>
                  )}
                </div>

                {/* Territory Actions */}
                <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={activeChar.currentRegionId === selectedRegion.id || inCombat}
                      onClick={() =>
                        sendIntent({ type: 'TRAVEL_TO_REGION', regionId: selectedRegion.id })
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      {activeChar.currentRegionId === selectedRegion.id
                        ? 'Current Region'
                        : inCombat
                          ? 'In Combat'
                          : 'Travel Here'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTravelToCombat(selectedRegion.id)}
                      className="min-h-[42px] px-3 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      Hunt / Dungeon
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDrillRegion(selectedRegion)}
                      className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Shield className="h-3.5 w-3.5 text-sky-400" />
                      {selectedRegion.frontierMeta ? 'Sector Sub-Map' : 'Region Sub-Map'}
                    </button>
                    {onOpenInCodex && (
                      <button
                        type="button"
                        onClick={() => onOpenInCodex(selectedRegion.id, 'regions_factions')}
                        className="min-h-[38px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <BookOpen className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                        Open in Codex
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-[var(--text-secondary)]">
                Select a territory on the map to inspect its details.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Procedural Infinite Frontier Survey & Expansion Panel (Part 4B) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
              Procedural Infinite Frontier (Beyond the Pale)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Seeded coherent territories radiating outward from Kaeldrin&apos;s 10 Anchor Regions —
              persisted in your save and distinct from the Infinite Dungeon.
            </p>
          </div>
          <div className="text-xs font-mono-num text-[var(--text-secondary)] tabular-nums">
            Seed 0x{(saveState.world.frontierSeed >>> 0).toString(16).toUpperCase()} ·{' '}
            {frontierRegions.length} Surveyed
          </div>
        </div>

        {!frontierUnlock.unlocked ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-100">
            <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Infinite Frontier Locked</div>
              <p className="text-amber-200/90">{frontierUnlock.missingHint}</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {FRONTIER_SECTORS.map((sec) => {
              const cfg = FRONTIER_SECTOR_CONFIGS[sec];
              const count = frontierRegions.filter((r) => r.frontierMeta?.sector === sec).length;
              const isSelectedSector = surveySector === sec;
              return (
                <div
                  key={sec}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                    isSelectedSector
                      ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{cfg.name}</span>
                      <span className="text-[11px] font-mono-num text-[var(--accent-gold)] tabular-nums">
                        Ring {count}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {cfg.subtitle}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSurveySector(sec);
                        handleSurveyFrontier(sec);
                      }}
                      className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold whitespace-nowrap"
                    >
                      Survey / Expand
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenSector(sec)}
                      className="min-h-[38px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold whitespace-nowrap"
                    >
                      Map
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
