import { useState } from 'react';
import {
  Backpack,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Hammer,
  Info,
  ScrollText,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { contentRegistry } from '../registry/contentRegistry';

export interface OnboardingTourModalProps {
  isOpen: boolean;
  onComplete: () => void;
  onTryStepAction?: (stepIndex: number) => void;
}

const STEPS = [
  {
    icon: Sparkles,
    titleKey: 'onboarding.step1.title',
    bodyKey: 'onboarding.step1.body',
    ctaKey: 'onboarding.step1.cta',
  },
  {
    icon: Hammer,
    titleKey: 'onboarding.step2.title',
    bodyKey: 'onboarding.step2.body',
    ctaKey: 'onboarding.step2.cta',
  },
  {
    icon: Swords,
    titleKey: 'onboarding.step3.title',
    bodyKey: 'onboarding.step3.body',
    ctaKey: 'onboarding.step3.cta',
  },
  {
    icon: Backpack,
    titleKey: 'onboarding.step4.title',
    bodyKey: 'onboarding.step4.body',
    ctaKey: 'onboarding.step4.cta',
  },
  {
    icon: ScrollText,
    titleKey: 'onboarding.step5.title',
    bodyKey: 'onboarding.step5.body',
    ctaKey: 'onboarding.step5.cta',
  },
] as const;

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
                {contentRegistry.strings.t(step.titleKey)}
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
            {contentRegistry.strings.t(step.bodyKey)}
          </p>

          {onTryStepAction && (
            <button
              type="button"
              onClick={() => onTryStepAction(stepIdx)}
              className="w-full min-h-[44px] px-4 rounded-xl border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/12 text-[var(--accent-gold)] text-xs font-bold hover:bg-[var(--accent-gold)]/20"
            >
              {contentRegistry.strings.t(step.ctaKey)}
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
