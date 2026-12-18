import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import packageJson from '../../package.json';
import electronBuilderConfig from '../../electron-builder.json';
import manifestLock from '../content/id-manifest.lock.json';
import { CURRENT_CONTENT_VERSION, createInitialSaveState } from '../sim/stateFactory';
import {
  APP_VERSION,
  UpdatesPanel,
  formatReleaseNotesToPlainText,
} from './UpdatesPanel';

describe('Runewild v0.9.2 — Single-Source Version Stamp & Clean Release Notes Sanitization', () => {
  it('1. stamps 0.9.2 consistently across package.json, APP_VERSION, CURRENT_CONTENT_VERSION, manifest lock, and GitHub Releases config', () => {
    expect(packageJson.version).toBe('0.9.2');
    expect(APP_VERSION).toBe(packageJson.version);
    expect(CURRENT_CONTENT_VERSION).toBe(packageJson.version);
    expect(manifestLock.contentVersion).toBe(packageJson.version);

    // Verify GitHub Releases auto-update publisher targets paternaldread/runewild
    expect(electronBuilderConfig.productName).toBe('Runewild');
    expect(electronBuilderConfig.publish?.[0]?.provider).toBe('github');
    expect(electronBuilderConfig.publish?.[0]?.owner).toBe('paternaldread');
    expect(electronBuilderConfig.publish?.[0]?.repo).toBe('runewild');
    expect(electronBuilderConfig.nsis?.deleteAppDataOnUninstall).toBe(false);
    expect(electronBuilderConfig.nsis?.artifactName).toBe('${productName}-Setup-${version}.${ext}');
    expect(electronBuilderConfig.portable?.artifactName).toBe('${productName}-${version}-Portable.${ext}');
    expect(electronBuilderConfig.directories?.output).toBe('release-desktop');

    // Verify GitHub Actions workflow parses version, path, files[].url, and sha512 dynamically from latest.yml
    const workflowYml = readFileSync(resolve(process.cwd(), '.github/workflows/build-desktop.yml'), 'utf8');
    expect(workflowYml).toContain('Resolve-ArtifactPath');
    expect(workflowYml).toContain('files[].url');
    expect(workflowYml).toContain('npm install --legacy-peer-deps');
    expect(workflowYml).not.toContain('cache: npm');

    // Verify Electron main.cjs reads package.json dynamically and contains HTML release-notes sanitizer
    const mainCjs = readFileSync(resolve(process.cwd(), 'electron/main.cjs'), 'utf8');
    expect(mainCjs).toContain("require('../package.json').version");
    expect(mainCjs).toContain('sanitizeReleaseNotesText');
    expect(mainCjs).not.toContain("'0.7.0'");
  });

  it('2. strips HTML tags and decodes entities cleanly from GitHub Releases / electron-updater release notes', () => {
    // Exact bug reported in v0.9.1 playtesting
    expect(formatReleaseNotesToPlainText('<p>Runewild v0.9.1</p>')).toBe('Runewild v0.9.1');

    // Rich HTML with lists, breaks, entities, and unsafe script tags
    const richHtml =
      '<p>Runewild v0.9.2</p><ul><li>Version bump &amp; NSIS stamp</li><li>Clean notes &lt;no raw HTML&gt;</li></ul><br/><script>alert(1)</script><p>All saves safe.</p>';
    const cleaned = formatReleaseNotesToPlainText(richHtml);
    expect(cleaned).toBe(
      'Runewild v0.9.2\n• Version bump & NSIS stamp\n• Clean notes <no raw HTML>\n\nAll saves safe.'
    );
    expect(cleaned).not.toContain('<p>');
    expect(cleaned).not.toContain('</p>');
    expect(cleaned).not.toContain('<li>');
    expect(cleaned).not.toContain('alert(1)');

    // electron-updater array format [{ version, note }]
    const arrNotes = formatReleaseNotesToPlainText([
      { version: '0.9.2', note: '<p>Version &amp; UI fix</p>' },
      { version: '0.9.1', note: '<p>Tier cleanup</p>' },
    ]);
    expect(arrNotes).toBe('v0.9.2\nVersion & UI fix\n\nv0.9.1\nTier cleanup');

    // Empty/whitespace-only HTML returns undefined
    expect(formatReleaseNotesToPlainText('<p>   </p>')).toBeUndefined();
    expect(formatReleaseNotesToPlainText(undefined)).toBeUndefined();
  });

  it('3. renders UpdatesPanel with v0.9.2, clean sanitized release notes (zero raw <p> tags), Web/PWA preview, and graceful offline fallback with 0 console errors', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const state = createInitialSaveState({ seed: 9292, skipFirstRunModal: true });

      // A. Web / PWA preview state
      const webHtml = renderToStaticMarkup(
        createElement(UpdatesPanel, {
          settings: state.settings,
          onPatchSettings: () => {},
        })
      );
      expect(webHtml).toContain('v0.9.2');
      expect(webHtml).toContain('Web/PWA preview — desktop auto-update available in installed Windows app');
      expect(webHtml).toContain('Check for Updates');
      expect(webHtml).toContain('Auto-check on Startup');
      expect(webHtml).not.toContain('v0.7.0');

      // B. Desktop downloaded state receiving raw HTML <p> tags in releaseNotes
      const downloadedHtml = renderToStaticMarkup(
        createElement(UpdatesPanel, {
          settings: state.settings,
          onPatchSettings: () => {},
          initialStatus: {
            state: 'downloaded',
            currentVersion: '0.9.1',
            availableVersion: '0.9.2',
            message: 'Runewild v0.9.2 is ready to install.',
            releaseNotes: '<p>Runewild v0.9.2</p><p>Clean plain text release notes.</p>',
          },
        })
      );
      expect(downloadedHtml).toContain('v0.9.1');
      expect(downloadedHtml).toContain('Latest: v0.9.2');
      expect(downloadedHtml).toContain('Restart &amp; Install v0.9.2');
      expect(downloadedHtml).toContain('Runewild v0.9.2');
      expect(downloadedHtml).toContain('Clean plain text release notes.');
      // Must NEVER render literal <p> tags (neither raw nor HTML-escaped)
      expect(downloadedHtml).not.toContain('&lt;p&gt;');
      expect(downloadedHtml).not.toContain('&lt;/p&gt;');

      // C. Graceful offline fallback state
      const offlineHtml = renderToStaticMarkup(
        createElement(UpdatesPanel, {
          settings: state.settings,
          onPatchSettings: () => {},
          initialStatus: {
            state: 'offline_or_error',
            currentVersion: '0.9.2',
            message: 'Unable to reach GitHub Releases (offline). Your saves remain safe locally.',
          },
        })
      );
      expect(offlineHtml).toContain('v0.9.2');
      expect(offlineHtml).toContain('Unable to reach GitHub Releases (offline). Your saves remain safe locally.');

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
