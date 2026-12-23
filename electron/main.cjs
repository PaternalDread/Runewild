// Free PC Desktop Wrapper for Runewild (Electron)
// Loads the built Vite dist/index.html and stores atomic saves in native OS app-data JSON files.
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const SAFE_KEY_MAP = {
  runewild_save_slot_a: 'runewild_save_slot_a.json',
  runewild_save_slot_b: 'runewild_save_slot_b.json',
  runewild_save_meta_v2: 'runewild_save_meta_v2.json',
};

function getSaveDir() {
  const dir = path.join(app.getPath('userData'), 'saves');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveSaveFile(key) {
  const fileName = SAFE_KEY_MAP[key];
  if (!fileName) return null;
  return path.join(getSaveDir(), fileName);
}

function registerSaveIpc() {
  ipcMain.on('runewild:read-save-sync', (event, key) => {
    try {
      const filePath = resolveSaveFile(key);
      if (!filePath || !fs.existsSync(filePath)) {
        event.returnValue = null;
        return;
      }
      event.returnValue = fs.readFileSync(filePath, 'utf-8');
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.on('runewild:write-save-sync', (event, { key, value }) => {
    try {
      const filePath = resolveSaveFile(key);
      if (!filePath || typeof value !== 'string') {
        event.returnValue = false;
        return;
      }
      const tmpPath = `${filePath}.tmp`;
      fs.writeFileSync(tmpPath, value, 'utf-8');
      fs.renameSync(tmpPath, filePath);
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.on('runewild:remove-save-sync', (event, key) => {
    try {
      const filePath = resolveSaveFile(key);
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });

  ipcMain.handle('runewild:toggle-fullscreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  });

  ipcMain.handle('save:exportFile', async (event, payload) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || undefined;
      const defaultName =
        payload && typeof payload.filename === 'string' && payload.filename.endsWith('.json')
          ? path.basename(payload.filename)
          : 'runewild-save.json';
      const content = payload && typeof payload.content === 'string' ? payload.content : '';
      if (!content) {
        return { ok: false, error: 'Save content is empty.' };
      }
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: 'Export Runewild Save',
        defaultPath: defaultName,
        filters: [{ name: 'Runewild Save (*.json)', extensions: ['json'] }],
      });
      if (canceled || !filePath) {
        return { ok: false, cancelled: true };
      }
      fs.writeFileSync(filePath, content, 'utf-8');
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to write save file.' };
    }
  });

  ipcMain.handle('save:importFile', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || undefined;
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: 'Import Runewild Save',
        properties: ['openFile'],
        filters: [
          { name: 'Runewild Saves', extensions: ['json', 'rwsave', 'txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (canceled || !filePaths || filePaths.length === 0) {
        return { ok: false, cancelled: true };
      }
      const targetPath = filePaths[0];
      const content = fs.readFileSync(targetPath, 'utf-8');
      return { ok: true, content, filename: path.basename(targetPath) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to read save file.' };
    }
  });
}

const GITHUB_OWNER = 'paternaldread';
const GITHUB_REPO = 'runewild';
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const PKG_VERSION = (() => {
  try {
    return require('../package.json').version || '1.1.2';
  } catch {
    return '1.1.2';
  }
})();

function sanitizeReleaseNotesText(raw) {
  if (!raw) return undefined;
  let text = '';
  if (typeof raw === 'string') {
    text = raw;
  } else if (Array.isArray(raw)) {
    text = raw
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object') {
          const ver = entry.version ? `v${entry.version}\n` : '';
          return `${ver}${entry.note ?? ''}`;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n\n');
  } else {
    return undefined;
  }
  const cleaned = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned || undefined;
}

let updateStatus = {
  state: 'idle',
  currentVersion: app.getVersion ? app.getVersion() : PKG_VERSION,
  message: 'Ready to check GitHub Releases for desktop updates.',
};

function broadcastUpdateStatus(next) {
  updateStatus = { ...updateStatus, ...next };
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('runewild:update-status', updateStatus);
    }
  }
}

function setupAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) {
    return;
  }
  try {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    if (typeof autoUpdater.setFeedURL === 'function') {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: GITHUB_OWNER,
        repo: GITHUB_REPO,
      });
    }

    autoUpdater.on('checking-for-update', () => {
      broadcastUpdateStatus({
        state: 'checking',
        message: 'Checking GitHub Releases for a newer version...',
      });
    });

    autoUpdater.on('update-available', (info) => {
      broadcastUpdateStatus({
        state: 'available',
        availableVersion: info?.version,
        releaseNotes: sanitizeReleaseNotesText(info?.releaseNotes),
        message: `Update v${info?.version ?? 'latest'} found — downloading in background...`,
      });
    });

    autoUpdater.on('update-not-available', (info) => {
      broadcastUpdateStatus({
        state: 'up_to_date',
        availableVersion: info?.version ?? updateStatus.currentVersion,
        progressPct: undefined,
        message: `Runewild v${updateStatus.currentVersion} is up to date.`,
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      const pct = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)));
      broadcastUpdateStatus({
        state: 'downloading',
        progressPct: pct,
        message: `Downloading update (${pct}%)...`,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      broadcastUpdateStatus({
        state: 'downloaded',
        availableVersion: info?.version ?? updateStatus.availableVersion,
        releaseNotes: sanitizeReleaseNotesText(info?.releaseNotes) ?? updateStatus.releaseNotes,
        progressPct: 100,
        message: `Update v${info?.version ?? updateStatus.availableVersion ?? 'latest'} ready — click Restart & Install.`,
      });
    });

    autoUpdater.on('error', () => {
      // Fail silently offline; saves remain untouched in %APPDATA%/Runewild/saves
      broadcastUpdateStatus({
        state: 'offline_or_error',
        progressPct: undefined,
        message: 'Unable to reach GitHub Releases (offline). Local saves remain safe.',
      });
    });

    setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, UPDATE_CHECK_INTERVAL_MS);
  } catch {
    // Ignore updater initialization errors in unpackaged/offline environments
  }
}

function registerUpdateIpc() {
  ipcMain.handle('runewild:get-app-version', () => app.getVersion());
  ipcMain.handle('runewild:get-update-status', () => updateStatus);

  ipcMain.handle('runewild:check-for-updates', async () => {
    if (!autoUpdater || !app.isPackaged) {
      broadcastUpdateStatus({
        state: 'up_to_date',
        message: `Runewild v${app.getVersion()} (local dev/portable). Check ${GITHUB_RELEASES_URL} for releases.`,
      });
      return updateStatus;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch {
      broadcastUpdateStatus({
        state: 'offline_or_error',
        message: 'Unable to reach GitHub Releases (offline). Local saves remain safe.',
      });
    }
    return updateStatus;
  });

  ipcMain.handle('runewild:install-update', () => {
    if (autoUpdater && updateStatus.state === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
    return false;
  });

  ipcMain.handle('runewild:open-releases-page', async () => {
    await shell.openExternal(GITHUB_RELEASES_URL);
    return true;
  });
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 390,
    minHeight: 680,
    title: 'Runewild',
    backgroundColor: '#0F1218',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.RUNEWILD_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  updateStatus.currentVersion = app.getVersion();
  registerSaveIpc();
  registerUpdateIpc();
  setupAutoUpdater();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
