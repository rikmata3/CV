const path = require('path');
const fsp = require('fs/promises');

const DOC_EXTS = new Set([
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.doc',
  '.docx',
  '.rtf',
]);

const IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.heic',
  '.tif',
  '.tiff',
]);

function kindForExt(ext) {
  if (DOC_EXTS.has(ext)) return 'document';
  if (IMAGE_EXTS.has(ext)) return 'image';
  return null;
}

async function listSupportedFiles(folderPath) {
  const entries = await fsp.readdir(folderPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    const kind = kindForExt(ext);
    if (!kind) continue;

    const fullPath = path.join(folderPath, entry.name);
    const stat = await fsp.stat(fullPath);
    files.push({
      id: fullPath,
      name: entry.name,
      path: fullPath,
      ext,
      kind,
      size: stat.size,
      mtime: stat.mtimeMs,
    });
  }

  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return files;
}

function sanitizeFileName(name) {
  return String(name || 'archivo')
    .normalize('NFKC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 120) || 'archivo';
}

function sanitizeFolderName(name) {
  return sanitizeFileName(name).slice(0, 60) || 'Organizados';
}

async function ensureUniquePath(targetPath) {
  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const base = path.basename(targetPath, ext);
  let candidate = targetPath;
  let i = 2;
  while (true) {
    try {
      await fsp.access(candidate);
      candidate = path.join(dir, `${base} (${i})${ext}`);
      i += 1;
    } catch {
      return candidate;
    }
  }
}

async function applySuggestion({ sourcePath, suggestedName, folderName }) {
  const ext = path.extname(sourcePath).toLowerCase();
  const cleanName = sanitizeFileName(suggestedName.replace(/\.[^.]+$/, '')) + ext;
  const sourceDir = path.dirname(sourcePath);

  let destDir = sourceDir;
  if (folderName) {
    destDir = path.join(sourceDir, sanitizeFolderName(folderName));
    await fsp.mkdir(destDir, { recursive: true });
  }

  let destPath = await ensureUniquePath(path.join(destDir, cleanName));
  if (path.resolve(destPath) === path.resolve(sourcePath)) {
    return {
      sourcePath,
      destPath,
      renamed: false,
      moved: false,
      message: 'Sin cambios',
    };
  }

  await fsp.rename(sourcePath, destPath);
  return {
    sourcePath,
    destPath,
    renamed: path.basename(sourcePath) !== path.basename(destPath),
    moved: path.dirname(sourcePath) !== path.dirname(destPath),
    message: 'Aplicado',
  };
}

module.exports = {
  DOC_EXTS,
  IMAGE_EXTS,
  kindForExt,
  listSupportedFiles,
  sanitizeFileName,
  sanitizeFolderName,
  ensureUniquePath,
  applySuggestion,
};
