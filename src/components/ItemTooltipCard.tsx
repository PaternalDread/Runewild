import type { ReactNode } from 'react';
import type { ItemTierId } from '../types/schema';
import { ALL_RARITY_TIERS, RarityMarker } from '../utils/rarityMarkers';

export interface ItemTooltipCardProps {
  /** Layer 1: Header & micro-tags (title, tier/rarity, category tags). */
  title: string;
  tags?: string[];
  accentClass?: string;
  tier?: ItemTierId;
  /** Layer 2: Mechanics, stats, costs, and concrete effects. */
  mechanics: ReactNode;
  /** Layer 3: Single italicized Kaeldrin lore flavor line (optional). */
  flavorLine?: string;
}

const GENERIC_CLICHE_PATTERNS = [
  /unleash your potential/i,
  /embark on an epic journey/i,
  /legendary power awaits/i,
  /forge your destiny/i,
  /harness the power/i,
  /^in the realm of/i,
  /^in a world where/i,
  /^step into/i,
  /^whether you're/i,
  /^discover the secrets/i,
  /^unlock the true/i,
];

function sanitizeKaeldrinFlavor(line: string | undefined): string | null {
  if (!line) return null;
  const trimmed = line.trim();
  if (!trimmed) return null;
  for (const rx of GENERIC_CLICHE_PATTERNS) {
    if (rx.test(trimmed)) return null;
  }
  return trimmed;
}

/**
 * Standardized 3-layer Runewild tooltip/card layout:
 * 1. Header / Tags
 * 2. Mechanics
 * 3. 1 italicized Kaeldrin flavor line
 */
export function ItemTooltipCard({
  title,
  tags = [],
  accentClass = 'text-[var(--text-primary)]',
  tier,
  mechanics,
  flavorLine,
}: ItemTooltipCardProps) {
  const cleanFlavor = sanitizeKaeldrinFlavor(flavorLine);
  const detectedTier =
    tier ??
    ALL_RARITY_TIERS.find((t) => tags.some((tag) => tag.toLowerCase() === t));
  return (
    <div
      data-testid="three-layer-tooltip-card"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-2 text-xs shadow-lg"
    >
      {/* Layer 1: Header & Tags */}
      <div className="space-y-1">
        <div className={`font-display text-sm font-bold leading-snug flex items-center gap-1.5 ${accentClass}`}>
          {detectedTier && <RarityMarker tier={detectedTier} />}
          <span>{title}</span>
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[10px] font-mono-num uppercase tracking-wide text-[var(--text-secondary)]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Layer 2: Mechanics */}
      <div className="border-t border-[var(--border-hairline)]/60 pt-2 space-y-1 text-[var(--text-primary)] tabular-nums">
        {mechanics}
      </div>

      {/* Layer 3: Single italicized Kaeldrin flavor line */}
      {cleanFlavor && (
        <p className="border-t border-[var(--border-hairline)]/40 pt-1.5 text-[11px] italic text-[var(--text-secondary)] leading-snug">
          {cleanFlavor}
        </p>
      )}
    </div>
  );
}
