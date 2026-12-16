// Free PC Desktop Wrapper for Runewild (Electron)
// Loads the built Vite dist/index.html and stores atomic saves in native OS app-data JSON files.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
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
  registerSaveIpc();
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
