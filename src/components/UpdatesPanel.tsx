import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  Laptop,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  isDesktopNativeRuntime,
  type DesktopUpdateStatus,
} from '../persistence/nativeSaveBridge';
import type { SettingsState } from '../types/schema';

const FALLBACK_APP_VERSION = '0.7.0';
const GITHUB_RELEASES_FALLBACK_URL = 'https://github.com/paternaldread/runewild/releases';

export interface UpdatesPanelProps {
  settings: SettingsState;
  onPatchSettings: (patch: Partial<SettingsState>) => void;
}

export function UpdatesPanel({ settings, onPatchSettings }: UpdatesPanelProps) {
  const isDesktop = isDesktopNativeRuntime();
  const [status, setStatus] = useState<DesktopUpdateStatus>({
    state: 'idle',
    currentVersion: FALLBACK_APP_VERSION,
    message: isDesktop
      ? 'Ready to check GitHub Releases for desktop updates.'
      : 'Running in Web / PWA mode — browser automatically serves the latest build. Desktop NSIS installer auto-updates via GitHub Releases.',
  });

  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.runewildDesktop : undefined;
    if (!bridge) return;

    let mounted = true;
    if (bridge.getAppVersion) {
      void bridge
        .getAppVersion()
        .then((ver) => {
          if (mounted && ver) {
            setStatus((prev) => ({ ...prev, currentVersion: ver }));
          }
        })
        .catch(() => {});
    }
    if (bridge.getUpdateStatus) {
      void bridge
        .getUpdateStatus()
        .then((st) => {
          if (mounted && st) setStatus(st);
        })
        .catch(() => {});
    }

    const unsub = bridge.onUpdateStatus
      ? bridge.onUpdateStatus((next) => {
          if (mounted) setStatus(next);
        })
      : undefined;

    if (settings.autoCheckUpdates !== false && bridge.checkForUpdates) {
      void bridge.checkForUpdates().catch(() => {});
    }

    return () => {
      mounted = false;
      if (unsub) unsub();
    };
  }, [settings.autoCheckUpdates]);

  const handleCheckUpdates = async () => {
    const bridge = typeof window !== 'undefined' ? window.runewildDesktop : undefined;
    if (!bridge || !bridge.checkForUpdates) {
      setStatus((prev) => ({
        ...prev,
        state: 'up_to_date',
        message: `Runewild Web v${prev.currentVersion} is up to date.`,
      }));
      return;
    }
    setStatus((prev) => ({
      ...prev,
      state: 'checking',
      message: 'Checking GitHub Releases for a newer version...',
    }));
    try {
      const next = await bridge.checkForUpdates();
      if (next) setStatus(next);
    } catch {
      setStatus((prev) => ({
        ...prev,
        state: 'offline_or_error',
        message: 'Unable to reach GitHub Releases (offline). Your saves remain safe locally.',
      }));
    }
  };

  const handleInstallNow = async () => {
    const bridge = typeof window !== 'undefined' ? window.runewildDesktop : undefined;
    if (bridge?.installUpdate) {
      await bridge.installUpdate();
    }
  };

  const handleOpenReleases = () => {
    const bridge = typeof window !== 'undefined' ? window.runewildDesktop : undefined;
    if (bridge?.openReleasesPage) {
      void bridge.openReleasesPage();
    }
  };

  return (
    <section
      data-testid="updates-settings-panel"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CloudDownload className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold">
                Updates &amp; Release Channel
              </h3>
              <span className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-bold">
                v{status.currentVersion}
              </span>
              <span className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] inline-flex items-center gap-1">
                <Laptop className="h-3 w-3" />
                {isDesktop ? 'Desktop (NSIS Auto-Update)' : 'Web / PWA'}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              GitHub Releases auto-updater preserves %APPDATA% saves and fails silently when offline
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={status.state === 'checking' || status.state === 'downloading'}
            onClick={() => void handleCheckUpdates()}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${status.state === 'checking' ? 'animate-spin' : ''}`}
            />
            Check for Updates
          </button>

          {status.state === 'downloaded' && (
            <button
              type="button"
              onClick={() => void handleInstallNow()}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Restart &amp; Install v{status.availableVersion}
            </button>
          )}

          {isDesktop ? (
            <button
              type="button"
              onClick={handleOpenReleases}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5 hover:border-[var(--accent-gold)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              GitHub Releases
            </button>
          ) : (
            <a
              href={GITHUB_RELEASES_FALLBACK_URL}
              target="_blank"
              rel="noreferrer"
              className="min-h-[40px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-xs font-semibold flex items-center gap-1.5 hover:border-[var(--accent-gold)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Desktop Releases
            </a>
          )}
        </div>
      </div>

      {/* Live Status & Download Progress */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{status.message}</span>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={settings.autoCheckUpdates !== false}
              onChange={(e) => onPatchSettings({ autoCheckUpdates: e.target.checked })}
              className="accent-[var(--accent-gold)] h-4 w-4"
            />
            Auto-check on Startup
          </label>
        </div>

        {status.state === 'downloading' && typeof status.progressPct === 'number' && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono-num text-[var(--accent-gold)]">
              <span>Downloading v{status.availableVersion ?? 'update'}</span>
              <span>{status.progressPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-black/25 overflow-hidden">
              <div
                className="h-full bg-[var(--accent-gold)] origin-left transition-transform"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, status.progressPct / 100))})` }}
              />
            </div>
          </div>
        )}

        {status.releaseNotes && (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap">
            {status.releaseNotes}
          </div>
        )}
      </div>
    </section>
  );
}
