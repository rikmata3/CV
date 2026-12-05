const state = {
  folder: null,
  files: [],
  selectedId: null,
  analyses: new Map(),
  settings: null,
  analyzing: false,
};

const els = {
  welcome: document.getElementById('stage-welcome'),
  workspace: document.getElementById('stage-workspace'),
  modeHint: document.getElementById('mode-hint'),
  folderPath: document.getElementById('folder-path'),
  stats: document.getElementById('stats'),
  fileList: document.getElementById('file-list'),
  selectAll: document.getElementById('select-all'),
  emptyDetail: document.getElementById('empty-detail'),
  detail: document.getElementById('detail'),
  detailKind: document.getElementById('detail-kind'),
  detailCurrent: document.getElementById('detail-current'),
  detailSummary: document.getElementById('detail-summary'),
  inputName: document.getElementById('input-name'),
  inputFolder: document.getElementById('input-folder'),
  inputMove: document.getElementById('input-move'),
  detailMode: document.getElementById('detail-mode'),
  detailLang: document.getElementById('detail-lang'),
  detailConfidence: document.getElementById('detail-confidence'),
  detailPreview: document.getElementById('detail-preview'),
  detailStatus: document.getElementById('detail-status'),
  btnApplySelected: document.getElementById('btn-apply-selected'),
  settingsDialog: document.getElementById('settings-dialog'),
  settingApiKey: document.getElementById('setting-api-key'),
  settingBaseUrl: document.getElementById('setting-base-url'),
  settingModel: document.getElementById('setting-model'),
  settingMove: document.getElementById('setting-move'),
  settingOcr: document.getElementById('setting-ocr'),
  finderStatusText: document.getElementById('finder-status-text'),
  finderBox: document.getElementById('finder-box'),
};

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function updateModeHint() {
  if (!state.settings) return;
  const ocr = state.settings.ocrEnabled !== false ? 'OCR local activo.' : 'OCR desactivado.';
  if (state.settings.hasApiKey) {
    els.modeHint.textContent = `IA activa. ${ocr} El idioma del nombre sigue el contenido.`;
  } else {
    els.modeHint.textContent = `Modo demo: ${ocr} Añade una clave OpenAI para mejores nombres.`;
  }
}

function updateFinderStatus() {
  if (!state.settings) return;
  if (state.settings.platform && state.settings.platform !== 'darwin') {
    els.finderStatusText.textContent =
      'La acción de Finder se instala en macOS. Aquí puedes seguir abriendo carpetas o archivos.';
    document.getElementById('btn-install-finder').disabled = true;
    document.getElementById('btn-uninstall-finder').disabled = true;
    return;
  }
  document.getElementById('btn-install-finder').disabled = false;
  document.getElementById('btn-uninstall-finder').disabled = false;
  els.finderStatusText.textContent = state.settings.finderServiceInstalled
    ? 'Acción instalada. En Finder: clic derecho → Acciones rápidas → Ordenar con Ordena.'
    : 'Instala la acción rápida para usar Ordena desde el clic derecho de Finder.';
}

async function refreshSettings() {
  state.settings = await window.ordena.getSettings();
  updateModeHint();
  updateFinderStatus();
  els.settingApiKey.value = state.settings.apiKey || '';
  els.settingBaseUrl.value = state.settings.apiBaseUrl || 'https://api.openai.com/v1';
  els.settingModel.value = state.settings.model || 'gpt-4o-mini';
  els.settingMove.checked = state.settings.moveEnabled !== false;
  els.settingOcr.checked = state.settings.ocrEnabled !== false;
  els.inputMove.checked = state.settings.moveEnabled !== false;
}

function showWorkspace() {
  els.welcome.classList.add('hidden');
  els.workspace.classList.remove('hidden');
}

function loadResolved({ folder, files }, { merge = false } = {}) {
  if (folder) state.folder = folder;
  const incoming = files.map((f) => ({ ...f, checked: true, applied: false, appliedPath: null }));

  if (merge && state.files.length) {
    const map = new Map(state.files.map((f) => [f.path, f]));
    for (const file of incoming) {
      if (!map.has(file.path)) map.set(file.path, file);
    }
    state.files = [...map.values()];
  } else {
    state.files = incoming;
    state.analyses.clear();
  }

  state.selectedId = state.files[0]?.id || null;
  els.folderPath.textContent = state.folder || 'Selección desde Finder / archivos';
  showWorkspace();
  renderList();
  if (state.selectedId) selectFile(state.selectedId);
}

function renderStats() {
  const total = state.files.length;
  const ready = state.files.filter((f) => state.analyses.has(f.id)).length;
  const applied = state.files.filter((f) => f.applied).length;
  const ocrCount = [...state.analyses.values()].filter((a) => a.usedOcr).length;
  els.stats.innerHTML = `
    <div>${total} archivos soportados</div>
    <div>${ready} analizados${ocrCount ? ` · ${ocrCount} con OCR` : ''}</div>
    <div>${applied} aplicados</div>
  `;
  const selected = state.files.filter((f) => f.checked && state.analyses.has(f.id) && !f.applied);
  els.btnApplySelected.disabled = selected.length === 0 || state.analyzing;
}

function renderList() {
  els.fileList.innerHTML = '';
  for (const file of state.files) {
    const analysis = state.analyses.get(file.id);
    const li = document.createElement('li');
    li.className = `file-item${file.id === state.selectedId ? ' active' : ''}`;
    li.dataset.id = file.id;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(file.checked);
    checkbox.addEventListener('click', (e) => e.stopPropagation());
    checkbox.addEventListener('change', () => {
      file.checked = checkbox.checked;
      renderStats();
    });

    const body = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'name';
    name.textContent = file.name;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${file.kind === 'image' ? 'Imagen' : 'Documento'} · ${formatBytes(file.size)}`;
    body.append(name, meta);

    if (file.applied) {
      const badge = document.createElement('div');
      badge.className = 'badge done';
      badge.textContent = 'Aplicado';
      body.append(badge);
    } else if (analysis) {
      const badge = document.createElement('div');
      badge.className = analysis.warning ? 'badge warn' : 'badge';
      badge.textContent = analysis.usedOcr
        ? `OCR · ${analysis.suggestedName}`
        : analysis.suggestedName;
      body.append(badge);
    }

    li.append(checkbox, body);
    li.addEventListener('click', () => selectFile(file.id));
    els.fileList.append(li);
  }
  renderStats();
}

function modeLabel(analysis) {
  switch (analysis.mode) {
    case 'ai':
      return 'Modo IA';
    case 'ai-ocr':
      return 'IA + OCR';
    case 'heuristic-ocr':
      return 'Demo + OCR';
    case 'heuristic-fallback':
    case 'heuristic-ocr-fallback':
      return 'Fallback heurístico';
    default:
      return 'Modo demo';
  }
}

function selectFile(id) {
  state.selectedId = id;
  renderList();
  const file = state.files.find((f) => f.id === id);
  if (!file) return;

  const analysis = state.analyses.get(id);
  if (!analysis) {
    els.emptyDetail.classList.remove('hidden');
    els.detail.classList.add('hidden');
    els.emptyDetail.querySelector('p').textContent =
      'Este archivo aún no está analizado. Usa “Analizar todo” o “Reanalizar”.';
    return;
  }

  els.emptyDetail.classList.add('hidden');
  els.detail.classList.remove('hidden');
  els.detailKind.textContent = file.kind === 'image' ? 'Imagen' : 'Documento';
  els.detailCurrent.textContent = file.name;
  els.detailSummary.textContent = analysis.summary || '';
  els.inputName.value = analysis.suggestedName || '';
  els.inputFolder.value = analysis.folderName || '';
  els.inputMove.checked = state.settings?.moveEnabled !== false;
  els.detailMode.textContent = modeLabel(analysis);
  els.detailLang.textContent = `Idioma: ${analysis.language || 'auto'}`;
  els.detailConfidence.textContent = `Confianza: ${Math.round((analysis.confidence || 0) * 100)}%`;
  els.detailPreview.textContent = analysis.previewText || analysis.warning || 'Sin vista previa de texto.';
  els.detailStatus.textContent = file.appliedPath ? `Guardado en ${file.appliedPath}` : '';
}

async function openFolder() {
  const folder = await window.ordena.pickFolder();
  if (!folder) return;
  const files = await window.ordena.scanFolder(folder);
  loadResolved({ folder, files });
}

async function openFiles({ merge = false } = {}) {
  const paths = await window.ordena.pickFiles();
  if (!paths?.length) return;
  const resolved = await window.ordena.resolvePaths(paths);
  loadResolved(resolved, { merge });
}

async function openIncomingPaths(paths) {
  if (!paths?.length) return;
  const resolved = await window.ordena.resolvePaths(paths);
  if (!resolved.files.length) {
    els.modeHint.textContent = 'Finder no envió archivos soportados.';
    return;
  }
  loadResolved(resolved);
  await analyzeAll();
}

async function analyzeAll() {
  if (!state.files.length || state.analyzing) return;
  state.analyzing = true;
  renderStats();
  els.detailStatus.textContent = 'Analizando…';

  for (const file of state.files) {
    if (file.applied) continue;
    try {
      const result = await window.ordena.analyzeFile(file.path);
      state.analyses.set(file.id, result);
      if (state.selectedId === file.id) selectFile(file.id);
      renderList();
    } catch (error) {
      state.analyses.set(file.id, {
        suggestedName: file.name.replace(/\.[^.]+$/, ''),
        folderName: 'Revisar',
        language: 'auto',
        confidence: 0.1,
        summary: error.message || 'Error al analizar',
        mode: 'error',
        previewText: '',
        warning: error.message,
      });
      renderList();
    }
  }

  state.analyzing = false;
  renderStats();
  if (state.selectedId) selectFile(state.selectedId);
}

async function reanalyzeCurrent() {
  const file = state.files.find((f) => f.id === state.selectedId);
  if (!file || state.analyzing) return;
  state.analyzing = true;
  els.detailStatus.textContent = 'Reanalizando…';
  try {
    const result = await window.ordena.analyzeFile(file.path);
    state.analyses.set(file.id, result);
    selectFile(file.id);
  } catch (error) {
    els.detailStatus.textContent = error.message || 'Error';
  } finally {
    state.analyzing = false;
    renderStats();
  }
}

function syncEditsIntoAnalysis() {
  const analysis = state.analyses.get(state.selectedId);
  if (!analysis) return null;
  analysis.suggestedName = els.inputName.value.trim();
  analysis.folderName = els.inputFolder.value.trim();
  return analysis;
}

async function applyOne() {
  const file = state.files.find((f) => f.id === state.selectedId);
  const analysis = syncEditsIntoAnalysis();
  if (!file || !analysis) return;

  try {
    const result = await window.ordena.applyOne({
      sourcePath: file.path,
      suggestedName: analysis.suggestedName,
      folderName: analysis.folderName,
      moveEnabled: els.inputMove.checked,
    });
    file.applied = true;
    file.appliedPath = result.destPath;
    file.path = result.destPath;
    file.id = result.destPath;
    file.name = result.destPath.split(/[\\/]/).pop();
    state.analyses.set(file.id, analysis);
    state.selectedId = file.id;
    els.detailStatus.textContent = `Listo: ${result.destPath}`;
    renderList();
    selectFile(file.id);
  } catch (error) {
    els.detailStatus.textContent = error.message || 'No se pudo aplicar';
  }
}

async function applySelected() {
  const items = state.files
    .filter((f) => f.checked && state.analyses.has(f.id) && !f.applied)
    .map((f) => {
      const analysis = state.analyses.get(f.id);
      return {
        sourcePath: f.path,
        suggestedName: analysis.suggestedName,
        folderName: analysis.folderName,
        moveEnabled: state.settings?.moveEnabled !== false,
        file: f,
        analysis,
      };
    });

  if (!items.length) return;
  const payload = items.map(({ sourcePath, suggestedName, folderName, moveEnabled }) => ({
    sourcePath,
    suggestedName,
    folderName,
    moveEnabled,
  }));
  const results = await window.ordena.applyMany(payload);

  results.forEach((result, index) => {
    const item = items[index];
    if (!result.ok) {
      item.file.error = result.error;
      return;
    }
    item.file.applied = true;
    item.file.appliedPath = result.destPath;
    state.analyses.delete(item.file.id);
    item.file.path = result.destPath;
    item.file.id = result.destPath;
    item.file.name = result.destPath.split(/[\\/]/).pop();
    state.analyses.set(item.file.id, item.analysis);
  });

  if (state.selectedId) {
    const still = state.files.find((f) => f.id === state.selectedId || f.appliedPath === state.selectedId);
    if (still) state.selectedId = still.id;
  }
  renderList();
  if (state.selectedId) selectFile(state.selectedId);
}

function openSettings() {
  updateFinderStatus();
  els.settingsDialog.showModal();
}

async function saveSettings() {
  const patch = {
    apiBaseUrl: els.settingBaseUrl.value.trim(),
    model: els.settingModel.value.trim(),
    moveEnabled: els.settingMove.checked,
    ocrEnabled: els.settingOcr.checked,
  };
  const key = els.settingApiKey.value.trim();
  if (key && !key.includes('••••')) patch.apiKey = key;
  state.settings = await window.ordena.saveSettings(patch);
  updateModeHint();
  updateFinderStatus();
  els.inputMove.checked = state.settings.moveEnabled !== false;
  els.settingsDialog.close();
}

async function installFinder() {
  const result = await window.ordena.installFinder();
  els.finderStatusText.textContent = result.message || (result.ok ? 'Instalado.' : 'No se pudo instalar.');
  await refreshSettings();
}

async function uninstallFinder() {
  const result = await window.ordena.uninstallFinder();
  els.finderStatusText.textContent = result.message || 'Eliminado.';
  await refreshSettings();
}

async function diagnoseFinder() {
  const box = document.getElementById('finder-diagnose');
  const info = await window.ordena.diagnoseFinder();
  box.hidden = false;
  box.textContent = [
    `Workflow: ${info.workflowExists ? 'sí' : 'NO'}`,
    `Helper: ${info.helperExists ? 'sí' : 'NO'}`,
    `Ordena.app: ${info.ordenaApp || 'no encontrada (usa modo dev)'}`,
    `Inbox: ${info.inboxDir}`,
    `Latest: ${info.latestExists ? 'sí' : 'no'}`,
    info.tip || '',
    info.latestPreview ? `Contenido latest:\n${info.latestPreview}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  els.finderStatusText.textContent = info.workflowExists
    ? 'Diagnóstico listo. Si el workflow existe pero Finder no responde, activa el servicio en Atajos del sistema.'
    : 'No hay workflow. Pulsa Instalar en Finder.';
}

document.getElementById('btn-pick-folder').addEventListener('click', openFolder);
document.getElementById('btn-pick-files').addEventListener('click', () => openFiles());
document.getElementById('btn-change-folder').addEventListener('click', openFolder);
document.getElementById('btn-add-files').addEventListener('click', () => openFiles({ merge: true }));
document.getElementById('btn-open-settings').addEventListener('click', openSettings);
document.getElementById('btn-settings-2').addEventListener('click', openSettings);
document.getElementById('btn-analyze-all').addEventListener('click', analyzeAll);
document.getElementById('btn-apply-selected').addEventListener('click', applySelected);
document.getElementById('btn-reanalyze').addEventListener('click', reanalyzeCurrent);
document.getElementById('btn-apply-one').addEventListener('click', applyOne);
document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
document.getElementById('btn-install-finder').addEventListener('click', installFinder);
document.getElementById('btn-diagnose-finder').addEventListener('click', diagnoseFinder);
document.getElementById('btn-uninstall-finder').addEventListener('click', uninstallFinder);

els.selectAll.addEventListener('change', () => {
  for (const file of state.files) file.checked = els.selectAll.checked;
  renderList();
});

els.inputName.addEventListener('change', syncEditsIntoAnalysis);
els.inputFolder.addEventListener('change', syncEditsIntoAnalysis);

window.ordena.onOpenPaths((paths) => {
  openIncomingPaths(paths).catch((error) => {
    console.error(error);
    els.modeHint.textContent = error.message || 'No se pudieron abrir los archivos de Finder.';
  });
});

refreshSettings().catch((error) => {
  console.error(error);
  els.modeHint.textContent = 'No se pudieron cargar los ajustes.';
});
