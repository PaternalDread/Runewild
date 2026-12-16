import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, History, RefreshCw, RotateCcw } from 'lucide-react';
import {
  clearAllAtomicSaveSlots,
  exportRawSaveBundle,
  getLocalCrashLog,
  recordLocalCrash,
  recoverBackupSlot,
} from '../persistence/crashRecovery';
import { contentRegistry } from '../registry/contentRegistry';
import type { SaveState } from '../types/schema';

interface RecoveryPanelProps {
  title: string;
  subtitle: string;
  errorMessage: string;
  onRetry: () => void;
  onLoadedBackup?: (state: SaveState) => void;
  onResetComplete: () => void;
}

export function RecoveryPanel({
  title,
  subtitle,
  errorMessage,
  onRetry,
  onLoadedBackup,
  onResetComplete,
}: RecoveryPanelProps) {
  const [exportedRaw, setExportedRaw] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const crashEntries = getLocalCrashLog().slice(0, 4);

  const handleLoadBackup = () => {
    const res = recoverBackupSlot();
    if (res.ok && res.state) {
      setStatusMsg(`Recovered valid save from Slot ${(res.slotUsed ?? 'b').toUpperCase()}.`);
      if (onLoadedBackup) {
        onLoadedBackup(res.state);
      } else {
        onRetry();
      }
    } else {
      setStatusMsg(res.error ?? 'Backup slot could not be loaded.');
    }
  };

  const handleExportRaw = () => {
    const raw = exportRawSaveBundle();
    setExportedRaw(raw);
    try {
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `runewild-raw-recovery-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg('Raw save bundle exported below and downloaded.');
    } catch {
      setStatusMsg('Raw save bundle ready below to copy.');
    }
  };

  const handleConfirmReset = () => {
    clearAllAtomicSaveSlots();
    setConfirmReset(false);
    onResetComplete();
  };

  return (
    <div className="min-h-screen bg-[#0F1218] text-[#EDE6D6] p-4 sm:p-6 flex items-center justify-center">
      <div className="max-w-xl w-full rounded-2xl border border-red-500/45 bg-[#181C24] p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-start gap-3 text-red-400">
          <AlertTriangle className="h-6 w-6 shrink-0 mt-0.5" />
          <div>
            <h1 className="font-display text-xl font-bold text-[#EDE6D6]">{title}</h1>
            <p className="text-xs text-[#9CA3B2] mt-1">{subtitle}</p>
          </div>
        </div>

        <div className="rounded-xl border border-red-500/30 bg-[#212632] p-3 text-xs font-mono-num text-red-200 break-words">
          {errorMessage}
        </div>

        {statusMsg && (
          <div
            role="status"
            className="rounded-xl border border-[#D4A853]/45 bg-[#D4A853]/10 px-3 py-2 text-xs text-[#EDE6D6]"
          >
            {statusMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-4 rounded-xl bg-[#D4A853] text-[#0F1218] text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            {contentRegistry.strings.t('recovery.action.retry')}
          </button>

          <button
            type="button"
            onClick={handleLoadBackup}
            className="min-h-[44px] px-4 rounded-xl border border-[#D4A853]/50 bg-[#D4A853]/15 text-[#D4A853] text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <History className="h-4 w-4" />
            {contentRegistry.strings.t('recovery.action.backup')}
          </button>

          <button
            type="button"
            onClick={handleExportRaw}
            className="min-h-[44px] px-4 rounded-xl border border-white/15 bg-[#212632] text-xs font-semibold flex items-center justify-center gap-1.5 hover:border-[#D4A853]"
          >
            <Download className="h-4 w-4 text-[#D4A853]" />
            {contentRegistry.strings.t('recovery.action.export')}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[44px] px-4 rounded-xl bg-red-500/15 border border-red-500/45 text-red-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-red-500/25"
            >
              <RotateCcw className="h-4 w-4" />
              {contentRegistry.strings.t('recovery.action.reset')}
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-red-600 text-white text-xs font-bold"
              >
                Confirm Wipe
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[44px] px-3 rounded-xl border border-white/15 bg-[#212632] text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {exportedRaw && (
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#9CA3B2]">
              Raw Save &amp; Crash Log Payload (copy to keep safe):
            </label>
            <textarea
              readOnly
              aria-label="Raw save recovery payload"
              value={exportedRaw}
              rows={5}
              className="w-full rounded-xl border border-white/15 bg-[#0F1218] p-2.5 text-[11px] font-mono-num text-[#EDE6D6]"
            />
          </div>
        )}

        {crashEntries.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-[#9CA3B2]">
              Local Crash Log ({crashEntries.length} recent · Stored Locally Only)
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto">
              {crashEntries.map((entry, idx) => (
                <div
                  key={`${entry.timestampIso}_${idx}`}
                  className="text-[11px] font-mono-num rounded-lg bg-[#212632] px-2.5 py-1 text-[#9CA3B2] truncate"
                >
                  [{entry.source}] {entry.message}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function CorruptedSaveRecoveryScreen({
  errorMessage,
  onRetry,
  onRecoveredState,
  onStartFresh,
}: {
  errorMessage: string;
  onRetry: () => void;
  onRecoveredState: (state: SaveState) => void;
  onStartFresh: () => void;
}) {
  return (
    <RecoveryPanel
      title={contentRegistry.strings.t('recovery.save.title')}
      subtitle={contentRegistry.strings.t('recovery.save.subtitle')}
      errorMessage={errorMessage}
      onRetry={onRetry}
      onLoadedBackup={onRecoveredState}
      onResetComplete={onStartFresh}
    />
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  storageKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    recordLocalCrash('error_boundary', error, info.componentStack ?? undefined);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleResetAndReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <RecoveryPanel
          title={contentRegistry.strings.t('recovery.crash.title')}
          subtitle={contentRegistry.strings.t('recovery.crash.subtitle')}
          errorMessage={this.state.errorMessage}
          onRetry={this.handleRetry}
          onResetComplete={this.handleResetAndReload}
        />
      );
    }
    return this.props.children;
  }
}
