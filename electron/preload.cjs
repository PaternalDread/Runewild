const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('runewildDesktop', {
  platform: process.platform,
  readSaveKeySync: (key) => ipcRenderer.sendSync('runewild:read-save-sync', key),
  writeSaveKeySync: (key, value) =>
    ipcRenderer.sendSync('runewild:write-save-sync', { key, value }),
  removeSaveKeySync: (key) => ipcRenderer.sendSync('runewild:remove-save-sync', key),
  toggleFullscreen: () => ipcRenderer.invoke('runewild:toggle-fullscreen'),
  getAppVersion: () => ipcRenderer.invoke('runewild:get-app-version'),
  getUpdateStatus: () => ipcRenderer.invoke('runewild:get-update-status'),
  checkForUpdates: () => ipcRenderer.invoke('runewild:check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('runewild:install-update'),
  openReleasesPage: () => ipcRenderer.invoke('runewild:open-releases-page'),
  exportSaveFile: (payload) => ipcRenderer.invoke('save:exportFile', payload),
  importSaveFile: () => ipcRenderer.invoke('save:importFile'),
  onUpdateStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('runewild:update-status', handler);
    return () => ipcRenderer.removeListener('runewild:update-status', handler);
  },
});
