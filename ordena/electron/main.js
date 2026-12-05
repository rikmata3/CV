const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const { analyzeFile } = require('./analyze');
const {
  listSupportedFiles,
  resolveIncomingPaths,
  applySuggestion,
  ensureUniquePath,
} = require('./files');
const {
  installFinderService,
  uninstallFinderService,
  isFinderServiceInstalled,
  readFinderInboxPaths,
  diagnoseFinder,
} = require('./finder-service');

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_SETTINGS = {
  apiKey: '',
  apiBaseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  moveEnabled: true,
  suggestFolders: true,
  namingStyle: 'descriptive',
  ocrEnabled: true,
  ocrLang: 'spa+eng',
  ocrMaxPages: 2,
};

let mainWindow = null;
let pendingOpenPaths = [];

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
    finderServiceInstalled: isFinderServiceInstalled(),
    platform: process.platform,
  };
}

function parseArgvPaths(argv = process.argv) {
  const paths = [];
  const wantsInbox = argv.includes('--from-finder-inbox') || argv.includes('--from-finder');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--from-finder-inbox') {
      paths.push(...readFinderInboxPaths());
      continue;
    }
    if (arg === '--from-finder' || arg === '--paths') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        paths.push(...readFinderInboxPaths());
        continue;
      }
      i += 1;
      try {
        if (fs.existsSync(next) && fs.statSync(next).isFile()) {
          const content = fs.readFileSync(next, 'utf8');
          if (
            next.includes('finder-inbox')
            || next.includes('ordena-finder')
            || content.includes('\n')
            || !kindLooksLikeSupported(next)
          ) {
            paths.push(
              ...content
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean)
            );
            continue;
          }
        }
      } catch {
        // fall through
      }
      paths.push(next);
      // Collect trailing absolute paths after --from-finder
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        i += 1;
        if (fs.existsSync(argv[i])) paths.push(path.resolve(argv[i]));
      }
      continue;
    }
    if (arg.startsWith('-')) continue;
    if (arg === process.execPath) continue;
    if (arg.endsWith('electron') || arg.endsWith('electron.exe')) continue;
    if (arg.endsWith('main.js') || arg.endsWith(`${path.sep}.`) || arg.endsWith(`${path.sep}ordena`)) continue;
    if (path.isAbsolute(arg) || arg.startsWith('.')) {
      if (fs.existsSync(arg)) paths.push(path.resolve(arg));
    }
  }

  // Fallback: if Finder launched us but args were stripped, still try inbox
  if (wantsInbox && paths.length === 0) {
    paths.push(...readFinderInboxPaths());
  }

  return paths;
}

function kindLooksLikeSupported(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ['.pdf', '.txt', '.md', '.png', '.jpg', '.jpeg', '.docx', '.csv', '.json'].includes(ext);
}

function queueOpenPaths(paths) {
  const cleaned = (paths || []).filter(Boolean);
  if (!cleaned.length) return;
  pendingOpenPaths = [...new Set([...pendingOpenPaths, ...cleaned])];
  flushOpenPaths();
}

function flushOpenPaths() {
  if (!mainWindow || mainWindow.isDestroyed() || !pendingOpenPaths.length) return;
  const paths = pendingOpenPaths;
  pendingOpenPaths = [];
  mainWindow.webContents.send('open:paths', paths);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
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
  win.webContents.on('did-finish-load', () => flushOpenPaths());
  return win;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    queueOpenPaths(parseArgvPaths(argv));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // macOS Finder "Open With" / drag onto dock icon
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    queueOpenPaths([filePath]);
  });

  app.whenReady().then(() => {
    mainWindow = createWindow();
    queueOpenPaths(parseArgvPaths(process.argv));

    // Finder may only write the inbox and activate the app without argv.
    // Poll briefly so those drops are still picked up.
    setInterval(() => {
      const incoming = readFinderInboxPaths();
      if (incoming.length) queueOpenPaths(incoming);
    }, 1500);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow();
      } else if (mainWindow) {
        mainWindow.show();
      }
    });
  });
}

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

ipcMain.handle('dialog:pickFiles', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Soportados', extensions: ['pdf', 'txt', 'md', 'csv', 'json', 'doc', 'docx', 'rtf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'tif', 'tiff', 'heic'] },
      { name: 'Todos', extensions: ['*'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return [];
  return result.filePaths;
});

ipcMain.handle('folder:scan', async (_event, folderPath) => {
  if (!folderPath) throw new Error('Carpeta no válida');
  return listSupportedFiles(folderPath);
});

ipcMain.handle('paths:resolve', async (_event, paths) => {
  return resolveIncomingPaths(paths || []);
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

ipcMain.handle('finder:status', async () => ({
  platform: process.platform,
  installed: isFinderServiceInstalled(),
  ...(await diagnoseFinder()),
}));

ipcMain.handle('finder:install', async () => {
  return installFinderService(app.getPath('userData'));
});

ipcMain.handle('finder:uninstall', async () => uninstallFinderService());

ipcMain.handle('finder:diagnose', async () => diagnoseFinder());
