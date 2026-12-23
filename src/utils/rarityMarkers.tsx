import type { ItemTierId } from '../types/schema';

export interface RarityMarkerDef {
  tier: ItemTierId;
  symbol: string;
  label: string;
  colorClass: string;
  borderClass: string;
  ariaLabel: string;
}

export const RARITY_MARKERS: Record<ItemTierId, RarityMarkerDef> = {
  poor: {
    tier: 'poor',
    symbol: '·',
    label: 'Poor',
    colorClass: 'text-slate-400',
    borderClass: 'border-slate-500/40',
    ariaLabel: 'Poor rarity (dot marker)',
  },
  common: {
    tier: 'common',
    symbol: '●',
    label: 'Common',
    colorClass: 'text-zinc-300',
    borderClass: 'border-zinc-400/45',
    ariaLabel: 'Common rarity (circle marker)',
  },
  uncommon: {
    tier: 'uncommon',
    symbol: '▲',
    label: 'Uncommon',
    colorClass: 'text-emerald-400',
    borderClass: 'border-emerald-500/50',
    ariaLabel: 'Uncommon rarity (triangle marker)',
  },
  rare: {
    tier: 'rare',
    symbol: '◆',
    label: 'Rare',
    colorClass: 'text-sky-400',
    borderClass: 'border-sky-500/55',
    ariaLabel: 'Rare rarity (diamond marker)',
  },
  epic: {
    tier: 'epic',
    symbol: '★',
    label: 'Epic',
    colorClass: 'text-violet-400',
    borderClass: 'border-violet-500/60',
    ariaLabel: 'Epic rarity (star marker)',
  },
  artifact: {
    tier: 'artifact',
    symbol: '⬢',
    label: 'Artifact',
    colorClass: 'text-amber-400',
    borderClass: 'border-amber-500/65',
    ariaLabel: 'Artifact rarity (hexagon marker)',
  },
  transcendent: {
    tier: 'transcendent',
    symbol: '✦',
    label: 'Transcendent',
    colorClass: 'text-rose-300',
    borderClass: 'border-rose-400/75',
    ariaLabel: 'Transcendent rarity (spark marker)',
  },
};

export const ALL_RARITY_TIERS: readonly ItemTierId[] = [
  'poor',
  'common',
  'uncommon',
  'rare',
  'epic',
  'artifact',
  'transcendent',
];

export function getRarityMarker(tier: string | undefined): RarityMarkerDef {
  if (tier && tier in RARITY_MARKERS) {
    return RARITY_MARKERS[tier as ItemTierId];
  }
  return RARITY_MARKERS.common;
}

export function RarityMarker({
  tier,
  showLabel = false,
  className = '',
}: {
  tier: ItemTierId | string | undefined;
  showLabel?: boolean;
  className?: string;
}) {
  const meta = getRarityMarker(tier);
  return (
    <span
      data-testid={`rarity-marker-${meta.tier}`}
      aria-label={meta.ariaLabel}
      title={meta.label}
      className={`inline-flex items-center gap-1 font-mono-num leading-none shrink-0 ${meta.colorClass} ${className}`}
    >
      <span aria-hidden="true" className="text-[11px]">
        {meta.symbol}
      </span>
      {showLabel && <span className="text-[10px] uppercase tracking-wide">{meta.label}</span>}
    </span>
  );
}
