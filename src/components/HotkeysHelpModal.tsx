import { Keyboard, X } from 'lucide-react';

export interface HotkeyEntry {
  keys: string;
  label: string;
  group: 'Navigation' | 'Combat & Sim' | 'Audio & UI';
}

export const DESKTOP_HOTKEYS: readonly HotkeyEntry[] = [
  { keys: 'Space', label: 'Pause / Resume simulation', group: 'Combat & Sim' },
  { keys: '1 – 4', label: 'Trigger combat ability slots 1–4', group: 'Combat & Sim' },
  { keys: 'G', label: 'Open Skills view', group: 'Navigation' },
  { keys: 'C', label: 'Open Combat view', group: 'Navigation' },
  { keys: 'I / B', label: 'Open Inventory & Bank', group: 'Navigation' },
  { keys: 'W', label: 'Open Workshop', group: 'Navigation' },
  { keys: 'P', label: 'Open Party view', group: 'Navigation' },
  { keys: 'E', label: 'Open Endgame & Rebirth', group: 'Navigation' },
  { keys: 'F', label: 'Open Factions & Bounties', group: 'Navigation' },
  { keys: 'M', label: 'Toggle master audio mute', group: 'Audio & UI' },
  { keys: '?', label: 'Show / hide this shortcuts overlay', group: 'Audio & UI' },
  { keys: 'Esc', label: 'Close active dialog or overlay', group: 'Audio & UI' },
];

export function HotkeysHelpModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  const groups: HotkeyEntry['group'][] = ['Navigation', 'Combat & Sim', 'Audio & UI'];

  return (
    <div
      data-testid="hotkeys-help-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Desktop Keyboard Shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-[var(--accent-gold)]" />
            <h2 className="font-display text-base font-bold">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            aria-label="Close shortcuts help"
            onClick={onClose}
            className="h-8 w-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-center"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[11px] text-[var(--text-secondary)]">
          Shortcuts are automatically paused while typing in any input or search box.
        </p>

        <div className="space-y-3">
          {groups.map((grp) => (
            <div key={grp} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {grp}
              </div>
              <div className="space-y-1">
                {DESKTOP_HOTKEYS.filter((h) => h.group === grp).map((h) => (
                  <div
                    key={h.keys}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  >
                    <span>{h.label}</span>
                    <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold">
                      {h.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
