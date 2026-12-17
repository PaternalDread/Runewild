import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Hammer,
  Info,
  Layers,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Wrench,
  X,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';

export interface OnboardingTourModalProps {
  isOpen: boolean;
  onComplete: () => void;
  onTryStepAction?: (stepIndex: number) => void;
}

interface TourStep {
  icon: typeof Sparkles;
  title: string;
  body: string;
  ctaLabel: string;
}

const STEPS: readonly TourStep[] = [
  {
    icon: Sparkles,
    title: 'Gathering, Skills & Mastery',
    body: 'Choose from 150 distinct skills across Gathering, Processing, Combat, Magic, Rogue, Social, and Science. Every action builds both Skill XP and per-action Mastery for speed, yield, and rare-drop bonuses.',
    ctaLabel: 'Start Gathering in Skills',
  },
  {
    icon: Layers,
    title: 'Direct Passive Toggles & Action Queue',
    body: 'Toggle eligible skill actions directly into a Passive Slot from the action card, and queue follow-up tasks by Completions, Target Skill Level, Harvest Item Quantity, or Until Empty.',
    ctaLabel: 'Open Skills & Queue',
  },
  {
    icon: Hammer,
    title: 'Station-First Workshop, Bank-Pull & DAG',
    body: 'Pick a Workshop Station to filter its recipes, and inspect any target item inside the Select-First Crafting Dependency Tree. Crafting automatically pulls materials from your Carried Bag first and then your Shared Account Bank.',
    ctaLabel: 'Explore the Workshop',
  },
  {
    icon: Wrench,
    title: 'Equipment, Durability & Repair',
    body: 'Gear and tools never vanish when they hit 0 durability—instead they become Broken (-99% stats/bonuses) until repaired in Inventory or the Workshop. Store valuables safely in your Shared Account Bank with exact Gold and Item quantities.',
    ctaLabel: 'Open Inventory & Bank',
  },
  {
    icon: Shield,
    title: 'Classes, Subclasses & The Class Master',
    body: 'Every Race × Class pairing grants a unique synergy. Reach Class Lv 20 to pick a Subclass, and visit Vaelor, Arbiter of Paths (Class Master) with a Class Change Rune whenever you want to switch Class or Subclass without losing past levels.',
    ctaLabel: 'Visit Class Master',
  },
  {
    icon: Swords,
    title: 'Combat, Auto-Cast & Expanded Abilities',
    body: 'Each of the 20 classes features 6 core abilities plus 2 subclass abilities. Slot up to 4 active abilities in Combat—Auto-Cast is ON by default so your skills fire deterministically while you fight or idle.',
    ctaLabel: 'Enter Combat',
  },
  {
    icon: ScrollText,
    title: 'Quests, Go-To Navigation & 10 Factions',
    body: 'Use the Go To button on active quest objectives to jump straight to the required skill, station, region, or NPC. Earn Reputation and Tokens across all 10 Factions to unlock regional Faction Vendors.',
    ctaLabel: 'Open Quests & NPCs',
  },
  {
    icon: BookOpen,
    title: 'Anchor Regions, Lore Codex & Achievements',
    body: 'Travel across the 10 Anchor Regions of Kaeldrin to uncover chronicles in the Lore Codex, track categorized Achievements, and progress up to 48 hours offline with zero item loss.',
    ctaLabel: 'View World Regions',
  },
];

export function OnboardingTourModal({
  isOpen,
  onComplete,
  onTryStepAction,
}: OnboardingTourModalProps) {
  const [stepIdx, setStepIdx] = useState(0);
  if (!isOpen) return null;

  const step = STEPS[stepIdx] ?? STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--accent-gold)]/50 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/45 flex items-center justify-center text-[var(--accent-gold)]">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--accent-gold)]">
                {contentRegistry.strings.t('onboarding.badge')} · Step {stepIdx + 1} of {STEPS.length}
              </div>
              <h2 id="onboarding-tour-title" className="font-display text-base font-bold">
                {step.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onComplete}
            aria-label={contentRegistry.strings.t('onboarding.skip')}
            className="min-h-[38px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
          >
            <X className="h-3.5 w-3.5" />
            <span>{contentRegistry.strings.t('onboarding.skip')}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Step Progress Dots */}
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {STEPS.map((_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i <= stepIdx ? 'bg-[var(--accent-gold)]' : 'bg-[var(--border-hairline)]'
                }`}
              />
            ))}
          </div>

          <p className="text-sm leading-relaxed text-[var(--text-primary)]">
            {step.body}
          </p>

          {onTryStepAction && (
            <button
              type="button"
              onClick={() => onTryStepAction(stepIdx)}
              className="w-full min-h-[44px] px-4 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold hover:bg-[var(--accent-gold)]/20"
            >
              {step.ctaLabel}
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            className="min-h-[42px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="h-4 w-4" />
            {contentRegistry.strings.t('onboarding.back')}
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onComplete}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-4 w-4" />
              {contentRegistry.strings.t('onboarding.finish')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1"
            >
              {contentRegistry.strings.t('onboarding.next')}
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export interface ContextualTipBannerProps {
  tipId: string;
  stringKey: string;
  dismissedTipIds?: readonly string[];
  onDismiss: (tipId: string) => void;
}

export function ContextualTipBanner({
  tipId,
  stringKey,
  dismissedTipIds,
  onDismiss,
}: ContextualTipBannerProps) {
  if (dismissedTipIds?.includes(tipId)) return null;
  return (
    <div
      role="note"
      aria-label="First-use tip"
      className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--accent-gold)]/10 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
    >
      <div className="flex items-start gap-2 min-w-0">
        <Info className="h-4 w-4 text-[var(--accent-gold)] shrink-0 mt-0.5" />
        <span className="leading-relaxed text-[var(--text-primary)]">
          {contentRegistry.strings.t(stringKey)}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(tipId)}
        aria-label="Dismiss tip"
        className="min-h-[32px] px-2 rounded-lg text-[11px] font-semibold text-[var(--accent-gold)] hover:bg-[var(--accent-gold)]/15 shrink-0"
      >
        Got it
      </button>
    </div>
  );
}
