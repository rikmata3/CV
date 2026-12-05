const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { analyzeFile } = require('./analyze');
const {
  listSupportedFiles,
  applySuggestion,
  ensureUniquePath,
} = require('./files');

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_SETTINGS = {
  apiKey: '',
  apiBaseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  moveEnabled: true,
  suggestFolders: true,
  namingStyle: 'descriptive',
};

function loadSettings() {
  try {
    const raw = fs.readFileSync(SETTINGS_FILE(), 'utf8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next) {
  const merged = { ...loadSettings(), ...next };
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(merged, null, 2), 'utf8');
  return sanitizeSettings(merged);
}

function sanitizeSettings(settings) {
  return {
    ...settings,
    apiKey: settings.apiKey ? '••••••••' + settings.apiKey.slice(-4) : '',
    hasApiKey: Boolean(settings.apiKey && settings.apiKey.trim()),
  };
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 920,
    minHeight: 640,
    title: 'Ordena',
    backgroundColor: '#14221c',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  return win;
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('settings:get', () => sanitizeSettings(loadSettings()));

ipcMain.handle('settings:save', (_event, patch) => {
  const current = loadSettings();
  const next = { ...patch };
  if (typeof next.apiKey === 'string' && next.apiKey.includes('••••')) {
    delete next.apiKey;
  }
  return saveSettings({ ...current, ...next });
});

ipcMain.handle('dialog:pickFolder', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return result.filePaths[0];
});

ipcMain.handle('folder:scan', async (_event, folderPath) => {
  if (!folderPath) throw new Error('Carpeta no válida');
  return listSupportedFiles(folderPath);
});

ipcMain.handle('file:analyze', async (_event, filePath) => {
  const settings = loadSettings();
  return analyzeFile(filePath, settings);
});

ipcMain.handle('file:apply', async (_event, payload) => {
  const { sourcePath, suggestedName, folderName, moveEnabled } = payload;
  return applySuggestion({
    sourcePath,
    suggestedName,
    folderName: moveEnabled === false ? null : folderName,
  });
});

ipcMain.handle('file:applyMany', async (_event, items) => {
  const results = [];
  for (const item of items) {
    try {
      const result = await applySuggestion({
        sourcePath: item.sourcePath,
        suggestedName: item.suggestedName,
        folderName: item.moveEnabled === false ? null : item.folderName,
      });
      results.push({ ok: true, ...result });
    } catch (error) {
      results.push({
        ok: false,
        sourcePath: item.sourcePath,
        error: error.message || String(error),
      });
    }
  }
  return results;
});

ipcMain.handle('shell:showItem', async (_event, targetPath) => {
  if (!targetPath) return;
  shell.showItemInFolder(targetPath);
});

ipcMain.handle('path:unique', async (_event, targetPath) => {
  return ensureUniquePath(targetPath);
});

ipcMain.handle('fs:exists', async (_event, targetPath) => {
  try {
    await fsp.access(targetPath);
    return true;
  } catch {
    return false;
  }
});
