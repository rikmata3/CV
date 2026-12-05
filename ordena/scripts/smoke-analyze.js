#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeFile } = require('../electron/analyze');
const { applySuggestion, listSupportedFiles } = require('../electron/files');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ordena-smoke-'));
  fs.writeFileSync(
    path.join(dir, 'raw.txt'),
    'Factura de luz\nCliente: Casa\nFecha: 2025-11-02\nMonto: $45\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(dir, 'notes.md'),
    '# Meeting Notes\n\nDiscussed roadmap with the product team.\nDate: 2025/10/12\n',
    'utf8'
  );

  const files = await listSupportedFiles(dir);
  if (files.length !== 2) throw new Error(`Expected 2 files, got ${files.length}`);

  const first = await analyzeFile(files[0].path, { apiKey: '' });
  if (!first.suggestedName) throw new Error('Missing suggestedName');

  const applied = await applySuggestion({
    sourcePath: files[0].path,
    suggestedName: first.suggestedName,
    folderName: first.folderName,
  });
  if (!fs.existsSync(applied.destPath)) throw new Error('Apply failed');

  console.log(JSON.stringify({ ok: true, dir, first, applied }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
