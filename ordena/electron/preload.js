const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ordena', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  scanFolder: (folderPath) => ipcRenderer.invoke('folder:scan', folderPath),
  resolvePaths: (paths) => ipcRenderer.invoke('paths:resolve', paths),
  analyzeFile: (filePath) => ipcRenderer.invoke('file:analyze', filePath),
  applyOne: (payload) => ipcRenderer.invoke('file:apply', payload),
  applyMany: (items) => ipcRenderer.invoke('file:applyMany', items),
  showInFolder: (targetPath) => ipcRenderer.invoke('shell:showItem', targetPath),
  finderStatus: () => ipcRenderer.invoke('finder:status'),
  installFinder: () => ipcRenderer.invoke('finder:install'),
  uninstallFinder: () => ipcRenderer.invoke('finder:uninstall'),
  diagnoseFinder: () => ipcRenderer.invoke('finder:diagnose'),
  onOpenPaths: (handler) => {
    const listener = (_event, paths) => handler(paths);
    ipcRenderer.on('open:paths', listener);
    return () => ipcRenderer.removeListener('open:paths', listener);
  },
});
