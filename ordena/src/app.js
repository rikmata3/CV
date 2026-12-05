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
};

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function updateModeHint() {
  if (!state.settings) return;
  els.modeHint.textContent = state.settings.hasApiKey
    ? 'IA activa: los nombres usarán el modelo configurado. El idioma sigue el contenido del archivo.'
    : 'Modo demo activo: funciona sin API. Añade una clave OpenAI para mejores nombres e imágenes.';
}

async function refreshSettings() {
  state.settings = await window.ordena.getSettings();
  updateModeHint();
  els.settingApiKey.value = state.settings.apiKey || '';
  els.settingBaseUrl.value = state.settings.apiBaseUrl || 'https://api.openai.com/v1';
  els.settingModel.value = state.settings.model || 'gpt-4o-mini';
  els.settingMove.checked = state.settings.moveEnabled !== false;
  els.inputMove.checked = state.settings.moveEnabled !== false;
}

function showWorkspace() {
  els.welcome.classList.add('hidden');
  els.workspace.classList.remove('hidden');
}

function renderStats() {
  const total = state.files.length;
  const ready = state.files.filter((f) => state.analyses.has(f.id)).length;
  const applied = state.files.filter((f) => f.applied).length;
  els.stats.innerHTML = `
    <div>${total} archivos soportados</div>
    <div>${ready} analizados</div>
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
      badge.textContent = analysis.suggestedName;
      body.append(badge);
    }

    li.append(checkbox, body);
    li.addEventListener('click', () => selectFile(file.id));
    els.fileList.append(li);
  }
  renderStats();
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
  els.detailMode.textContent =
    analysis.mode === 'ai'
      ? 'Modo IA'
      : analysis.mode === 'heuristic-fallback'
        ? 'Fallback heurístico'
        : 'Modo demo';
  els.detailLang.textContent = `Idioma: ${analysis.language || 'auto'}`;
  els.detailConfidence.textContent = `Confianza: ${Math.round((analysis.confidence || 0) * 100)}%`;
  els.detailPreview.textContent = analysis.previewText || analysis.warning || 'Sin vista previa de texto.';
  els.detailStatus.textContent = file.appliedPath ? `Guardado en ${file.appliedPath}` : '';
}

async function openFolder() {
  const folder = await window.ordena.pickFolder();
  if (!folder) return;
  state.folder = folder;
  const files = await window.ordena.scanFolder(folder);
  state.files = files.map((f) => ({ ...f, checked: true, applied: false, appliedPath: null }));
  state.analyses.clear();
  state.selectedId = state.files[0]?.id || null;
  els.folderPath.textContent = folder;
  showWorkspace();
  renderList();
  if (state.selectedId) selectFile(state.selectedId);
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
  els.settingsDialog.showModal();
}

async function saveSettings() {
  const patch = {
    apiBaseUrl: els.settingBaseUrl.value.trim(),
    model: els.settingModel.value.trim(),
    moveEnabled: els.settingMove.checked,
  };
  const key = els.settingApiKey.value.trim();
  if (key && !key.includes('••••')) patch.apiKey = key;
  state.settings = await window.ordena.saveSettings(patch);
  updateModeHint();
  els.inputMove.checked = state.settings.moveEnabled !== false;
  els.settingsDialog.close();
}

document.getElementById('btn-pick-folder').addEventListener('click', openFolder);
document.getElementById('btn-change-folder').addEventListener('click', openFolder);
document.getElementById('btn-open-settings').addEventListener('click', openSettings);
document.getElementById('btn-settings-2').addEventListener('click', openSettings);
document.getElementById('btn-analyze-all').addEventListener('click', analyzeAll);
document.getElementById('btn-apply-selected').addEventListener('click', applySelected);
document.getElementById('btn-reanalyze').addEventListener('click', reanalyzeCurrent);
document.getElementById('btn-apply-one').addEventListener('click', applyOne);
document.getElementById('btn-save-settings').addEventListener('click', saveSettings);

els.selectAll.addEventListener('change', () => {
  for (const file of state.files) file.checked = els.selectAll.checked;
  renderList();
});

els.inputName.addEventListener('change', syncEditsIntoAnalysis);
els.inputFolder.addEventListener('change', syncEditsIntoAnalysis);

refreshSettings().catch((error) => {
  console.error(error);
  els.modeHint.textContent = 'No se pudieron cargar los ajustes.';
});
