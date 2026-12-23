import type { SettingsState, SimEvent } from '../types/schema';

export type SfxKind =
  | 'ui_tap'
  | 'level_up'
  | 'craft_complete'
  | 'tier_reveal'
  | 'combat_hit'
  | 'combat_crit'
  | 'combat_miss'
  | 'ability_use'
  | 'loot_drop'
  | 'food_eat'
  | 'quest_complete'
  | 'death'
  | 'blocked';

export type AmbientContext = 'town' | 'wilderness' | 'dungeon';

export type HapticKind = 'tap' | 'level_up' | 'hit' | 'crit' | 'loot' | 'quest' | 'death';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  hit: 14,
  crit: [18, 24, 28],
  loot: [12, 20, 16],
  level_up: [20, 30, 25, 30, 45],
  quest: [24, 30, 36],
  death: [60, 40, 80],
};

export function isHapticsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  );
}

export function triggerHaptic(kind: HapticKind, enabled: boolean): boolean {
  if (!enabled || !isHapticsSupported()) return false;
  try {
    return navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    return false;
  }
}

interface SynthNote {
  freq: number;
  endFreq?: number;
  durationSec: number;
  delaySec?: number;
  type: OscillatorType;
  gain: number;
}

const SFX_RECIPES: Record<SfxKind, readonly SynthNote[]> = {
  ui_tap: [{ freq: 520, endFreq: 660, durationSec: 0.045, type: 'sine', gain: 0.12 }],
  level_up: [
    { freq: 440, durationSec: 0.11, delaySec: 0, type: 'triangle', gain: 0.18 },
    { freq: 554.37, durationSec: 0.12, delaySec: 0.08, type: 'triangle', gain: 0.2 },
    { freq: 659.25, durationSec: 0.14, delaySec: 0.16, type: 'triangle', gain: 0.22 },
    { freq: 880, durationSec: 0.28, delaySec: 0.25, type: 'sine', gain: 0.22 },
  ],
  craft_complete: [
    { freq: 330, endFreq: 260, durationSec: 0.07, delaySec: 0, type: 'square', gain: 0.1 },
    { freq: 587.33, durationSec: 0.14, delaySec: 0.06, type: 'triangle', gain: 0.16 },
  ],
  tier_reveal: [
    { freq: 523.25, durationSec: 0.12, delaySec: 0, type: 'sine', gain: 0.16 },
    { freq: 783.99, durationSec: 0.16, delaySec: 0.08, type: 'triangle', gain: 0.2 },
    { freq: 1046.5, durationSec: 0.26, delaySec: 0.16, type: 'sine', gain: 0.2 },
  ],
  combat_hit: [{ freq: 170, endFreq: 85, durationSec: 0.08, type: 'sawtooth', gain: 0.14 }],
  combat_crit: [
    { freq: 240, endFreq: 110, durationSec: 0.1, delaySec: 0, type: 'sawtooth', gain: 0.18 },
    { freq: 620, endFreq: 920, durationSec: 0.1, delaySec: 0.03, type: 'triangle', gain: 0.16 },
  ],
  combat_miss: [{ freq: 320, endFreq: 180, durationSec: 0.07, type: 'sine', gain: 0.08 }],
  ability_use: [
    { freq: 392, endFreq: 680, durationSec: 0.15, delaySec: 0, type: 'triangle', gain: 0.18 },
    { freq: 587.33, durationSec: 0.12, delaySec: 0.05, type: 'sine', gain: 0.14 },
  ],
  loot_drop: [
    { freq: 698.46, durationSec: 0.08, delaySec: 0, type: 'sine', gain: 0.15 },
    { freq: 987.77, durationSec: 0.15, delaySec: 0.06, type: 'sine', gain: 0.17 },
  ],
  food_eat: [
    { freq: 340, endFreq: 480, durationSec: 0.09, delaySec: 0, type: 'sine', gain: 0.14 },
    { freq: 480, endFreq: 640, durationSec: 0.12, delaySec: 0.07, type: 'sine', gain: 0.14 },
  ],
  quest_complete: [
    { freq: 392, durationSec: 0.12, delaySec: 0, type: 'triangle', gain: 0.18 },
    { freq: 493.88, durationSec: 0.12, delaySec: 0.09, type: 'triangle', gain: 0.19 },
    { freq: 587.33, durationSec: 0.14, delaySec: 0.18, type: 'triangle', gain: 0.2 },
    { freq: 783.99, durationSec: 0.34, delaySec: 0.28, type: 'sine', gain: 0.22 },
  ],
  death: [
    { freq: 240, endFreq: 150, durationSec: 0.18, delaySec: 0, type: 'sawtooth', gain: 0.16 },
    { freq: 145, endFreq: 72, durationSec: 0.32, delaySec: 0.16, type: 'triangle', gain: 0.18 },
  ],
  blocked: [
    { freq: 185, endFreq: 140, durationSec: 0.08, delaySec: 0, type: 'square', gain: 0.1 },
    { freq: 140, endFreq: 115, durationSec: 0.09, delaySec: 0.07, type: 'square', gain: 0.09 },
  ],
};

const AMBIENT_SCALES: Record<AmbientContext, readonly number[]> = {
  // Soft warm D major pentatonic chimes (Oakhaven hearth)
  town: [293.66, 329.63, 369.99, 440.0, 493.88, 587.33],
  // Open G major pentatonic breeze (Wilderness)
  wilderness: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  // Calm A minor pentatonic resonance (Dungeon — airy, never buzzy)
  dungeon: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0],
};

export const SFX_COOLDOWNS_MS: Record<SfxKind, number> = {
  ui_tap: 65,
  level_up: 350,
  craft_complete: 180,
  tier_reveal: 240,
  combat_hit: 180,
  combat_crit: 220,
  combat_miss: 200,
  ability_use: 180,
  loot_drop: 200,
  food_eat: 220,
  quest_complete: 350,
  death: 500,
  blocked: 260,
};

const MAJOR_ONLY_SFX = new Set<SfxKind>(['level_up', 'quest_complete', 'death']);
const NOISY_COMBAT_SFX = new Set<SfxKind>([
  'combat_hit',
  'combat_crit',
  'combat_miss',
  'ability_use',
  'loot_drop',
  'craft_complete',
]);

export const GLOBAL_SFX_WINDOW_MS = 500;
export const GLOBAL_SFX_MAX_PER_WINDOW = 4;

/**
 * Pure audio restraint gate honoring mute, volume, high-speed (10x-20x), and reduced-motion.
 */
export function shouldAllowSfxForSettings(
  kind: SfxKind,
  settings: Partial<
    Pick<
      SettingsState,
      'audioEnabled' | 'masterVolume' | 'sfxVolume' | 'reducedMotion' | 'simSpeedMultiplier'
    >
  >
): { allowed: boolean; cooldownMs: number } {
  if (!settings.audioEnabled) return { allowed: false, cooldownMs: Infinity };
  const volume = Math.max(0, Math.min(1, (settings.masterVolume ?? 1) * (settings.sfxVolume ?? 1)));
  if (volume <= 0.005) return { allowed: false, cooldownMs: Infinity };

  const speed = Math.max(1, Math.min(20, Math.floor(settings.simSpeedMultiplier ?? 1)));
  const baseCd = SFX_COOLDOWNS_MS[kind] ?? 180;

  if (speed >= 10 && !MAJOR_ONLY_SFX.has(kind)) {
    return { allowed: false, cooldownMs: baseCd };
  }
  if (settings.reducedMotion && NOISY_COMBAT_SFX.has(kind)) {
    return { allowed: false, cooldownMs: baseCd * 2 };
  }
  const cooldownMs =
    speed >= 10 ? Math.max(1000, baseCd * 2) : settings.reducedMotion ? baseCd * 2 : baseCd;
  return { allowed: true, cooldownMs };
}

class RunewildSoundEngine {
  private ctx: AudioContext | null = null;
  private ambientTimer: ReturnType<typeof setInterval> | null = null;
  private ambientGain: GainNode | null = null;
  private currentContext: AmbientContext | null = null;
  private ambientStep = 0;
  private lastPlayedAt: Partial<Record<SfxKind, number>> = {};
  private recentTimestamps: number[] = [];

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playSfx(
    kind: SfxKind,
    settings: Pick<SettingsState, 'audioEnabled' | 'masterVolume' | 'sfxVolume'> &
      Partial<Pick<SettingsState, 'reducedMotion' | 'simSpeedMultiplier'>>
  ): boolean {
    const gate = shouldAllowSfxForSettings(kind, settings);
    if (!gate.allowed) return false;
    const volume = Math.max(0, Math.min(1, settings.masterVolume * settings.sfxVolume));

    const nowMs = Date.now();
    const prev = this.lastPlayedAt[kind] ?? 0;
    if (nowMs - prev < gate.cooldownMs) return false;

    // Sliding global window cap prevents audio pileup during rapid salvage/combat bursts
    this.recentTimestamps = this.recentTimestamps.filter(
      (ts) => nowMs - ts < GLOBAL_SFX_WINDOW_MS
    );
    if (this.recentTimestamps.length >= GLOBAL_SFX_MAX_PER_WINDOW && !MAJOR_ONLY_SFX.has(kind)) {
      return false;
    }
    this.lastPlayedAt[kind] = nowMs;
    this.recentTimestamps.push(nowMs);

    const ctx = this.getAudioContext();
    if (!ctx) return false;

    const notes = SFX_RECIPES[kind];
    const startBase = ctx.currentTime;
    try {
      for (const note of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = startBase + (note.delaySec ?? 0);
        const t1 = t0 + note.durationSec;

        osc.type = note.type;
        osc.frequency.setValueAtTime(note.freq, t0);
        if (note.endFreq !== undefined) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, note.endFreq), t1);
        }

        const peak = Math.max(0.0001, note.gain * volume);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, note.durationSec * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, t1);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      }
      return true;
    } catch {
      return false;
    }
  }

  private playGentleAmbientNote(context: AmbientContext): void {
    const ctx = this.ctx;
    const masterGain = this.ambientGain;
    if (!ctx || !masterGain || ctx.state !== 'running') return;

    const scale = AMBIENT_SCALES[context];
    // Deterministic musical pattern (gentle arpeggiated harp/chime)
    const pattern = [0, 2, 4, 3, 5, 2, 1, 4];
    const idx = pattern[this.ambientStep % pattern.length] % scale.length;
    this.ambientStep = (this.ambientStep + 1) % pattern.length;
    const freq = scale[idx];

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(0.65, now + 0.14);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);

      osc.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(masterGain);

      osc.start(now);
      osc.stop(now + 2.4);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  public syncAmbient(
    context: AmbientContext,
    settings: Pick<SettingsState, 'audioEnabled' | 'masterVolume' | 'musicVolume'>,
    isPageHidden = false
  ): void {
    const targetVol =
      settings.audioEnabled && !isPageHidden
        ? Math.max(0, Math.min(0.045, settings.masterVolume * settings.musicVolume * 0.035))
        : 0;

    if (targetVol <= 0.001) {
      this.stopAmbient();
      return;
    }

    const ctx = this.getAudioContext();
    if (!ctx) return;

    if (this.currentContext === context && this.ambientGain && this.ambientTimer) {
      try {
        this.ambientGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.25);
      } catch {
        // Ignore gain transition errors
      }
      return;
    }

    this.stopAmbient();

    try {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(targetVol, ctx.currentTime);
      masterGain.connect(ctx.destination);

      this.ambientGain = masterGain;
      this.currentContext = context;
      this.ambientStep = 0;

      // Play soft initial chime and schedule gentle musical intervals (no harsh drone)
      this.playGentleAmbientNote(context);
      this.ambientTimer = setInterval(() => {
        if (this.currentContext) {
          this.playGentleAmbientNote(this.currentContext);
        }
      }, 2800);
    } catch {
      this.stopAmbient();
    }
  }

  public stopAmbient(): void {
    if (this.ambientTimer !== null) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.ambientGain) {
      try {
        this.ambientGain.disconnect();
      } catch {
        // Ignore
      }
      this.ambientGain = null;
    }
    this.currentContext = null;
  }
}

export const soundEngine = new RunewildSoundEngine();

/**
 * Maps a batch of simulation events to subtle Web Audio SFX and opt-in haptics.
 */
export function playFeedbackForSimEvents(
  events: readonly SimEvent[],
  settings: SettingsState
): void {
  if (events.length === 0) return;

  let prioritySfx: SfxKind | null = null;
  let priorityHaptic: HapticKind | null = null;

  for (const ev of events) {
    switch (ev.type) {
      case 'PLAYER_DIED':
        prioritySfx = 'death';
        priorityHaptic = 'death';
        break;
      case 'QUEST_COMPLETED':
        prioritySfx = 'quest_complete';
        priorityHaptic = 'quest';
        break;
      case 'SKILL_LEVELED_UP':
      case 'MASTERY_LEVELED_UP':
      case 'PASSIVE_SLOT_UNLOCKED':
      case 'PASSIVE_ACTIVITY_UNLOCKED':
        if (prioritySfx !== 'death' && prioritySfx !== 'quest_complete') {
          prioritySfx = 'level_up';
          priorityHaptic = 'level_up';
        }
        break;
      case 'ITEM_CRAFTED':
        if (!prioritySfx) {
          prioritySfx =
            ev.tier === 'rare' ||
            ev.tier === 'epic' ||
            ev.tier === 'artifact' ||
            ev.tier === 'transcendent'
              ? 'tier_reveal'
              : 'craft_complete';
          priorityHaptic = 'loot';
        }
        break;
      case 'ABILITY_USED':
        if (!prioritySfx && ev.actor === 'player') {
          prioritySfx = 'ability_use';
          priorityHaptic = 'crit';
        }
        break;
      case 'ENEMY_KILLED':
        if (!prioritySfx) {
          prioritySfx = 'combat_crit';
          priorityHaptic = 'hit';
        }
        break;
      case 'LOOT_DROPPED':
        if (!prioritySfx) {
          prioritySfx = 'loot_drop';
          priorityHaptic = 'loot';
        }
        break;
      case 'FOOD_CONSUMED':
        if (!prioritySfx) {
          prioritySfx = 'food_eat';
        }
        break;
      case 'INVENTORY_FULL_BLOCKED':
      case 'BANK_DEPOSIT_BLOCKED':
        if (!prioritySfx) {
          prioritySfx = 'blocked';
        }
        break;
      default:
        break;
    }
  }

  if (prioritySfx) {
    soundEngine.playSfx(prioritySfx, settings);
  }
  if (priorityHaptic) {
    triggerHaptic(priorityHaptic, settings.hapticsEnabled);
  }
}
