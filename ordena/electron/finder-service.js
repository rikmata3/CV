const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile, exec } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

function servicesDir() {
  return path.join(os.homedir(), 'Library', 'Services');
}

function workflowPath() {
  return path.join(servicesDir(), 'Ordenar con Ordena.workflow');
}

function supportRoot() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'ordena');
}

function inboxDir() {
  return path.join(supportRoot(), 'finder-inbox');
}

function latestInboxPath() {
  return path.join(inboxDir(), 'latest.txt');
}

function helperScriptPath() {
  return path.join(supportRoot(), 'bin', 'ordena-from-finder.sh');
}

function launcherConfigPath(userData) {
  return path.join(userData || supportRoot(), 'finder-launcher.json');
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\"'\"'`)}'`;
}

async function resolveAppTarget() {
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

  return {
    type: 'electron-dev',
    electronPath: process.execPath,
    appPath: path.resolve(__dirname, '..'),
  };
}

function buildHelperScript(target) {
  const inbox = inboxDir();
  const latest = latestInboxPath();

  let launchCmd;
  if (target.type === 'app') {
    launchCmd = `open -na ${shellQuote(target.path)} --args --from-finder-inbox`;
  } else {
    launchCmd = `nohup ${shellQuote(target.electronPath)} ${shellQuote(target.appPath)} --from-finder-inbox >/dev/null 2>&1 &`;
  }

  return `#!/bin/bash
set -euo pipefail
INBOX=${shellQuote(inbox)}
LATEST=${shellQuote(latest)}
mkdir -p "$INBOX"
LOG="$INBOX/launch.log"
log() { printf '%s %s\\n' "$(date '+%Y-%m-%dT%H:%M:%S')" "$*" >> "$LOG"; }

if [ "\${1:-}" = "--launch-only" ]; then
  log "launch-only"
  ${launchCmd}
  exit 0
fi

DROP="$INBOX/drop-$(date +%s)-$$.txt"
: > "$DROP"

append_path() {
  local p="$1"
  [ -n "$p" ] || return 0
  printf '%s\\n' "$p" >> "$DROP"
}

for f in "$@"; do
  append_path "$f"
done

if [ ! -t 0 ]; then
  while IFS= read -r line || [ -n "\${line:-}" ]; do
    append_path "$line"
  done
fi

if [ ! -s "$DROP" ]; then
  log "error: no paths received"
  echo "Ordena Finder: no se recibieron rutas" >&2
  exit 1
fi

cp "$DROP" "$LATEST"
log "wrote $(wc -l < "$LATEST") paths"
( sleep 180 && rm -f "$DROP" ) >/dev/null 2>&1 &

${launchCmd}
log "launched"
exit 0
`;
}

function appleScriptSource() {
  // Escaped for embedding inside Automator plist string value later
  return `on run {input, parameters}
  set supportDir to (POSIX path of (path to home folder)) & "Library/Application Support/ordena"
  set inboxDir to supportDir & "/finder-inbox"
  set latestFile to inboxDir & "/latest.txt"
  set helper to supportDir & "/bin/ordena-from-finder.sh"
  set appPath to "/Applications/Ordena.app"
  set homeApp to (POSIX path of (path to home folder)) & "Applications/Ordena.app"

  do shell script "mkdir -p " & quoted form of inboxDir

  set pathArgs to ""
  repeat with theItem in input
    try
      set pathArgs to pathArgs & " " & quoted form of (POSIX path of (theItem as alias))
    end try
  end repeat

  if pathArgs is "" then error "No hay archivos seleccionados en Finder."

  do shell script "printf '%s\\\\n'" & pathArgs & " > " & quoted form of latestFile

  set hasApp to do shell script "test -d " & quoted form of appPath & " && echo yes || echo no"
  set hasHomeApp to do shell script "test -d " & quoted form of homeApp & " && echo yes || echo no"
  set hasHelper to do shell script "test -x " & quoted form of helper & " && echo yes || echo no"

  if hasApp is "yes" then
    do shell script "open -na " & quoted form of appPath & " --args --from-finder-inbox"
  else if hasHomeApp is "yes" then
    do shell script "open -na " & quoted form of homeApp & " --args --from-finder-inbox"
  else if hasHelper is "yes" then
    do shell script "nohup " & quoted form of helper & " --launch-only >/dev/null 2>&1 &"
  else
    error "No encuentro Ordena.app ni el lanzador. Abre Ordena y pulsa Instalar en Finder."
  end if

  return input
end run`;
}

function buildDocumentWflow() {
  const source = appleScriptSource()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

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
        <string>1.0.2</string>
        <key>AMApplication</key>
        <array>
          <string>Automator</string>
        </array>
        <key>AMParameterProperties</key>
        <dict>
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
        <string>/System/Library/Automator/Run AppleScript.action</string>
        <key>ActionName</key>
        <string>Run AppleScript</string>
        <key>ActionParameters</key>
        <dict>
          <key>source</key>
          <string>${source}</string>
        </dict>
        <key>BundleIdentifier</key>
        <string>com.apple.Automator.RunScript</string>
        <key>CFBundleVersion</key>
        <string>1.0.2</string>
        <key>CanShowSelectedItemsWhenRun</key>
        <false/>
        <key>CanShowWhenRun</key>
        <true/>
        <key>Category</key>
        <array>
          <string>AMCategoryUtilities</string>
        </array>
        <key>Class Name</key>
        <string>RunScriptAction</string>
        <key>InputUUID</key>
        <string>A1B2C3D4-E5F6-7890-ABCD-EF1234567890</string>
        <key>Keywords</key>
        <array>
          <string>Run</string>
          <string>AppleScript</string>
        </array>
        <key>OutputUUID</key>
        <string>B2C3D4E5-F6A7-8901-BCDE-F12345678901</string>
        <key>UUID</key>
        <string>C3D4E5F6-A7B8-9012-CDEF-123456789012</string>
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
  <string>1.2</string>
  <key>CFBundleVersion</key>
  <string>3</string>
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

function readFinderInboxPaths() {
  const latest = latestInboxPath();
  try {
    if (!fs.existsSync(latest)) return [];
    const content = fs.readFileSync(latest, 'utf8');
    const paths = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    try {
      fs.renameSync(latest, `${latest}.processed-${Date.now()}`);
    } catch {
      try {
        fs.unlinkSync(latest);
      } catch {
        // ignore
      }
    }
    return paths;
  } catch {
    return [];
  }
}

async function diagnoseFinder() {
  const target = await resolveAppTarget();
  const workflow = workflowPath();
  const helper = helperScriptPath();
  const latest = latestInboxPath();
  let latestPreview = null;
  try {
    if (fs.existsSync(latest)) latestPreview = fs.readFileSync(latest, 'utf8').slice(0, 500);
  } catch {
    latestPreview = null;
  }

  return {
    platform: process.platform,
    workflowExists: fs.existsSync(workflow),
    workflowPath: workflow,
    helperExists: fs.existsSync(helper),
    helperPath: helper,
    ordenaApp: target.type === 'app' ? target.path : null,
    target,
    inboxDir: inboxDir(),
    latestExists: fs.existsSync(latest),
    latestPreview,
    tip: 'En macOS: Ajustes del Sistema → Teclado → Atajos de teclado → Servicios → Archivos y carpetas → activa “Ordenar con Ordena”.',
  };
}

async function installFinderService(userData) {
  if (process.platform !== 'darwin') {
    return {
      ok: false,
      message: 'La integración con Finder solo está disponible en macOS.',
    };
  }

  const target = await resolveAppTarget();
  await fsp.mkdir(path.join(supportRoot(), 'bin'), { recursive: true });
  await fsp.mkdir(inboxDir(), { recursive: true });
  await fsp.mkdir(userData || supportRoot(), { recursive: true });

  const helper = helperScriptPath();
  await fsp.writeFile(helper, buildHelperScript(target), { encoding: 'utf8', mode: 0o755 });
  await fsp.chmod(helper, 0o755);

  await fsp.writeFile(
    launcherConfigPath(userData),
    JSON.stringify({ target, helper, installedAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  const dest = workflowPath();
  const contents = path.join(dest, 'Contents');
  await fsp.rm(dest, { recursive: true, force: true });
  await fsp.mkdir(contents, { recursive: true });
  await fsp.writeFile(path.join(contents, 'Info.plist'), buildInfoPlist(), 'utf8');
  await fsp.writeFile(path.join(contents, 'document.wflow'), buildDocumentWflow(), 'utf8');

  // Refresh Services database
  try {
    await execFileAsync('/System/Library/CoreServices/pbs', ['-flush']);
  } catch {
    // ignore
  }
  try {
    await execAsync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -kill -r -domain local -domain system -domain user');
  } catch {
    // ignore
  }

  const where =
    target.type === 'app'
      ? `Usará ${target.path}`
      : 'Aún no hay Ordena.app en Aplicaciones: usará el modo desarrollo. Empaqueta con npm run dist:mac y muévela a /Applications para mejor resultado.';

  return {
    ok: true,
    path: dest,
    helper,
    target,
    message:
      `Acción reinstalada (${where}). Activa el servicio en Ajustes del Sistema → Teclado → Atajos → Servicios → Archivos y carpetas → “Ordenar con Ordena”. Luego prueba clic derecho en Finder.`,
  };
}

async function uninstallFinderService() {
  if (process.platform !== 'darwin') {
    return { ok: false, message: 'Solo macOS.' };
  }
  await fsp.rm(workflowPath(), { recursive: true, force: true });
  await fsp.rm(helperScriptPath(), { force: true });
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
  readFinderInboxPaths,
  diagnoseFinder,
  inboxDir,
  helperScriptPath,
  appleScriptSource,
};
