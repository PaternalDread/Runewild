import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  Laptop,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import packageJson from '../../package.json';
import {
  isDesktopNativeRuntime,
  type DesktopUpdateStatus,
} from '../persistence/nativeSaveBridge';
import type { SettingsState } from '../types/schema';

export const APP_VERSION: string = packageJson.version;
const GITHUB_RELEASES_FALLBACK_URL = 'https://github.com/paternaldread/runewild/releases';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripHtmlChunk(raw: string): string {
  const withBreaks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(?:p|div|h[1-6]|li|tr|ul|ol)\s*>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeHtmlEntities(withBreaks);
  const withoutMarkdown = decoded
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z0-9_-]*\n?/g, '').replace(/```/g, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[\s(])(\*|_)([^*_\n]+)\2(?=$|[\s.,!?;:)])/g, '$1$3');

  return withoutMarkdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Converts GitHub Releases / electron-updater HTML strings or note arrays into clean plain text.
 * Never renders raw HTML or uses dangerouslySetInnerHTML.
 */
export function formatReleaseNotesToPlainText(raw: unknown): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    const cleaned = stripHtmlChunk(raw);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  if (Array.isArray(raw)) {
    const sections = raw
      .map((entry) => {
        if (typeof entry === 'string') return stripHtmlChunk(entry);
        if (entry && typeof entry === 'object') {
          const item = entry as { version?: unknown; note?: unknown };
          const ver = typeof item.version === 'string' && item.version.trim() ? `v${item.version.trim()}` : '';
          const note = typeof item.note === 'string' ? stripHtmlChunk(item.note) : '';
          if (ver && note) return `${ver}\n${note}`;
          return note || ver;
        }
        return '';
      })
      .filter((s) => s.length > 0);
    const joined = sections.join('\n\n').trim();
    return joined.length > 0 ? joined : undefined;
  }
  return undefined;
}

function normalizeUpdateStatus(next: DesktopUpdateStatus): DesktopUpdateStatus {
  const cleanedNotes = formatReleaseNotesToPlainText(next.releaseNotes);
  return {
    ...next,
    currentVersion: next.currentVersion || APP_VERSION,
    releaseNotes: cleanedNotes,
  };
}

export interface UpdatesPanelProps {
  settings: SettingsState;
  onPatchSettings: (patch: Partial<SettingsState>) => void;
  initialStatus?: Partial<DesktopUpdateStatus>;
}

export function UpdatesPanel({ settings, onPatchSettings, initialStatus }: UpdatesPanelProps) {
  const isDesktop = isDesktopNativeRuntime();
  const [status, setStatus] = useState<DesktopUpdateStatus>(() =>
    normalizeUpdateStatus({
      state: 'idle',
      currentVersion: APP_VERSION,
      message: isDesktop
        ? 'Ready to check GitHub Releases for desktop updates.'
        : 'Web/PWA preview — desktop auto-update available in installed Windows app. Browser automatically serves the latest build.',
      ...initialStatus,
    })
  );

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
          if (mounted && st) setStatus(normalizeUpdateStatus(st));
        })
        .catch(() => {});
    }

    const unsub = bridge.onUpdateStatus
      ? bridge.onUpdateStatus((next) => {
          if (mounted && next) setStatus(normalizeUpdateStatus(next));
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
        availableVersion: prev.currentVersion,
        message: `Web/PWA preview (v${prev.currentVersion}) — desktop auto-update available in installed Windows app.`,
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
      if (next) setStatus(normalizeUpdateStatus(next));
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

  const cleanReleaseNotes = formatReleaseNotesToPlainText(status.releaseNotes);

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
              <span
                data-testid="updates-current-version"
                className="text-[10px] font-mono-num px-2 py-0.5 rounded border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/10 text-[var(--accent-gold)] font-bold"
              >
                v{status.currentVersion}
              </span>
              {status.availableVersion && (
                <span
                  data-testid="updates-latest-version"
                  className={`text-[10px] font-mono-num px-2 py-0.5 rounded border font-bold ${
                    status.state === 'available' || status.state === 'downloading'
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                      : 'border-emerald-400/45 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  Latest: v{status.availableVersion}
                </span>
              )}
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

        {cleanReleaseNotes && (
          <div
            data-testid="updates-release-notes"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap"
          >
            {cleanReleaseNotes}
          </div>
        )}
      </div>
    </section>
  );
}

