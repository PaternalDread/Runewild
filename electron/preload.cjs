const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('runewildDesktop', {
  platform: process.platform,
  readSaveKeySync: (key) => ipcRenderer.sendSync('runewild:read-save-sync', key),
  writeSaveKeySync: (key, value) =>
    ipcRenderer.sendSync('runewild:write-save-sync', { key, value }),
  removeSaveKeySync: (key) => ipcRenderer.sendSync('runewild:remove-save-sync', key),
  toggleFullscreen: () => ipcRenderer.invoke('runewild:toggle-fullscreen'),
});
