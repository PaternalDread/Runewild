import { useState } from 'react';
import { resolveAssetEntry } from '../assets/manifest';

interface AssetCrestProps {
  imageKey: string;
  alt: string;
  sizeClass?: string;
  forceFallback?: boolean;
}

export function AssetCrest({
  imageKey,
  alt,
  sizeClass = 'w-14 h-14',
  forceFallback = false,
}: AssetCrestProps) {
  const entry = resolveAssetEntry(imageKey);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const showFallback = forceFallback || failedKey === imageKey || !entry.path;

  return (
    <div
      className={`${sizeClass} relative shrink-0 overflow-hidden rounded-xl border border-black/15 dark:border-white/15 flex items-center justify-center`}
      style={{
        background: `linear-gradient(145deg, ${entry.bgGradient[0]}, ${entry.bgGradient[1]})`,
      }}
      aria-label={alt}
    >
      {!showFallback ? (
        <img
          src={entry.path}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailedKey((prev) => (prev === imageKey ? prev : imageKey))}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center justify-center p-1.5 text-center">
          <svg
            viewBox="0 0 24 24"
            className="h-6 w-6"
            fill="none"
            stroke={entry.accentHex}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={entry.fallbackGlyph} />
          </svg>
        </div>
      )}
    </div>
  );
}
