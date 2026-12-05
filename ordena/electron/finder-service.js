const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

function servicesDir() {
  return path.join(os.homedir(), 'Library', 'Services');
}

function workflowPath() {
  return path.join(servicesDir(), 'Ordenar con Ordena.workflow');
}

function launcherConfigPath(userData) {
  return path.join(userData, 'finder-launcher.json');
}

async function resolveAppTarget() {
  const packaged = process.defaultApp !== true && process.execPath.endsWith('.app/Contents/MacOS/Ordena');
  if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Ordena.app',
      path.join(os.homedir(), 'Applications', 'Ordena.app'),
    ];
    for (const candidate of candidates) {
      try {
        await fsp.access(candidate);
        return { type: 'app', path: candidate };
      } catch {
        // continue
      }
    }
  }

  // Dev: Electron binary + project directory
  return {
    type: 'electron-dev',
    electronPath: process.execPath,
    appPath: path.resolve(__dirname, '..'),
  };
}

function shellOpenCommand(target, pathsFile) {
  if (target.type === 'app') {
    return `open -na ${JSON.stringify(target.path)} --args --from-finder ${JSON.stringify(pathsFile)}`;
  }
  // Electron in development
  return `${JSON.stringify(target.electronPath)} ${JSON.stringify(target.appPath)} --from-finder ${JSON.stringify(pathsFile)}`;
}

function buildDocumentWflow(shellCommandTemplate) {
  // Automator workflow: receives Finder files/folders, writes paths, launches Ordena.
  // shellCommandTemplate should include "$PATHS_FILE" placeholder replaced at runtime by the script.
  const script = `#!/bin/bash
set -euo pipefail
PATHS_FILE="$(mktemp -t ordena-finder)"
trap 'rm -f "$PATHS_FILE"' EXIT
: > "$PATHS_FILE"
for f in "$@"; do
  [ -n "$f" ] && printf '%s\\n' "$f" >> "$PATHS_FILE"
done
${shellCommandTemplate}
`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>AMApplicationBuild</key>
  <string>523.1</string>
  <key>AMApplicationVersion</key>
  <string>2.10</string>
  <key>AMDocumentVersion</key>
  <string>2</string>
  <key>actions</key>
  <array>
    <dict>
      <key>action</key>
      <dict>
        <key>AMAccepts</key>
        <dict>
          <key>Container</key>
          <string>List</string>
          <key>Optional</key>
          <false/>
          <key>Types</key>
          <array>
            <string>com.apple.cocoa.path</string>
          </array>
        </dict>
        <key>AMActionVersion</key>
        <string>2.0.3</string>
        <key>AMApplication</key>
        <array>
          <string>Automator</string>
        </array>
        <key>AMParameterProperties</key>
        <dict>
          <key>COMMAND_STRING</key>
          <dict/>
          <key>CheckedForUserDefaultShell</key>
          <dict/>
          <key>inputMethod</key>
          <dict/>
          <key>shell</key>
          <dict/>
          <key>source</key>
          <dict/>
        </dict>
        <key>AMProvides</key>
        <dict>
          <key>Container</key>
          <string>List</string>
          <key>Types</key>
          <array>
            <string>com.apple.cocoa.path</string>
          </array>
        </dict>
        <key>ActionBundlePath</key>
        <string>/System/Library/Automator/Run Shell Script.action</string>
        <key>ActionName</key>
        <string>Run Shell Script</string>
        <key>ActionParameters</key>
        <dict>
          <key>COMMAND_STRING</key>
          <string>${script
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')}</string>
          <key>CheckedForUserDefaultShell</key>
          <true/>
          <key>inputMethod</key>
          <integer>1</integer>
          <key>shell</key>
          <string>/bin/bash</string>
          <key>source</key>
          <string></string>
        </dict>
        <key>BundleIdentifier</key>
        <string>com.apple.RunShellScript</string>
        <key>CFBundleVersion</key>
        <string>2.0.3</string>
        <key>CanShowSelectedItemsWhenRun</key>
        <false/>
        <key>CanShowWhenRun</key>
        <true/>
        <key>Category</key>
        <array>
          <string>AMCategoryUtilities</string>
        </array>
        <key>Class Name</key>
        <string>Run Shell Script</string>
        <key>InputUUID</key>
        <string>7A2F1C1A-4C9A-4E2B-9E2A-0C8A9F4B1D11</string>
        <key>Keywords</key>
        <array>
          <string>Shell</string>
          <string>Script</string>
          <string>Command</string>
          <string>Run</string>
          <string>Unix</string>
        </array>
        <key>OutputUUID</key>
        <string>8B3E2D2B-5D0B-4F3C-AF3B-1D9B0A5C2E22</string>
        <key>UUID</key>
        <string>9C4F3E3C-6E1C-504D-B04C-2E0C1B6D3F33</string>
        <key>UnlocalizedApplications</key>
        <array>
          <string>Automator</string>
        </array>
        <key>isViewVisible</key>
        <true/>
      </dict>
      <key>isViewVisible</key>
      <true/>
    </dict>
  </array>
  <key>connectors</key>
  <dict/>
  <key>workflowMetaData</key>
  <dict>
    <key>serviceApplicationBundleID</key>
    <string>com.apple.finder</string>
    <key>serviceApplicationPath</key>
    <string>/System/Library/CoreServices/Finder.app</string>
    <key>serviceInputTypeIdentifier</key>
    <string>com.apple.Automator.fileSystemObject</string>
    <key>serviceOutputTypeIdentifier</key>
    <string>com.apple.Automator.nothing</string>
    <key>serviceProcessesInput</key>
    <integer>0</integer>
    <key>workflowTypeIdentifier</key>
    <string>com.apple.Automator.services.quick.action</string>
  </dict>
</dict>
</plist>
`;
}

function buildInfoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.ordena.finder-quick-action</string>
  <key>CFBundleName</key>
  <string>Ordenar con Ordena</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>NSServices</key>
  <array>
    <dict>
      <key>NSMenuItem</key>
      <dict>
        <key>default</key>
        <string>Ordenar con Ordena</string>
      </dict>
      <key>NSMessage</key>
      <string>runWorkflowAsService</string>
      <key>NSRequiredContext</key>
      <dict>
        <key>NSApplicationIdentifier</key>
        <string>com.apple.finder</string>
      </dict>
      <key>NSSendFileTypes</key>
      <array>
        <string>public.item</string>
        <string>public.folder</string>
        <string>public.data</string>
      </array>
    </dict>
  </array>
</dict>
</plist>
`;
}

async function installFinderService(userData) {
  if (process.platform !== 'darwin') {
    return {
      ok: false,
      message: 'La integración con Finder solo está disponible en macOS.',
    };
  }

  const target = await resolveAppTarget();
  await fsp.mkdir(userData, { recursive: true });
  await fsp.writeFile(
    launcherConfigPath(userData),
    JSON.stringify({ target, installedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  const command = shellOpenCommand(target, '$PATHS_FILE');
  const dest = workflowPath();
  const contents = path.join(dest, 'Contents');
  await fsp.rm(dest, { recursive: true, force: true });
  await fsp.mkdir(contents, { recursive: true });
  await fsp.writeFile(path.join(contents, 'Info.plist'), buildInfoPlist(), 'utf8');
  await fsp.writeFile(path.join(contents, 'document.wflow'), buildDocumentWflow(command), 'utf8');

  // Refresh Services menu (best-effort)
  try {
    await execFileAsync('/System/Library/CoreServices/pbs', ['-flush']);
  } catch {
    try {
      await execFileAsync('killall', ['-KILL', 'pbs']);
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    path: dest,
    target,
    message:
      'Acción instalada. En Finder: clic derecho → Acciones rápidas → Ordenar con Ordena. Si no aparece, cierra sesión o reinicia el Mac una vez.',
  };
}

async function uninstallFinderService() {
  if (process.platform !== 'darwin') {
    return { ok: false, message: 'Solo macOS.' };
  }
  await fsp.rm(workflowPath(), { recursive: true, force: true });
  return { ok: true, message: 'Acción de Finder eliminada.' };
}

function isFinderServiceInstalled() {
  try {
    return fs.existsSync(workflowPath());
  } catch {
    return false;
  }
}

module.exports = {
  installFinderService,
  uninstallFinderService,
  isFinderServiceInstalled,
  workflowPath,
  resolveAppTarget,
};
