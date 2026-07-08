const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadActiveCSV: () => ipcRenderer.invoke('load-active-csv'),
  importNewCSV: () => ipcRenderer.invoke('import-new-csv'),
  
  // Auto-Updater channels
  getUpdaterConfig: () => ipcRenderer.invoke('get-updater-config'),
  saveUpdaterConfig: (config) => ipcRenderer.invoke('save-updater-config', config),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateStatus: (callback) => ipcRenderer.on('update-status', (event, arg) => callback(arg))
});

