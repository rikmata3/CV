const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ordena', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  scanFolder: (folderPath) => ipcRenderer.invoke('folder:scan', folderPath),
  analyzeFile: (filePath) => ipcRenderer.invoke('file:analyze', filePath),
  applyOne: (payload) => ipcRenderer.invoke('file:apply', payload),
  applyMany: (items) => ipcRenderer.invoke('file:applyMany', items),
  showInFolder: (targetPath) => ipcRenderer.invoke('shell:showItem', targetPath),
});
