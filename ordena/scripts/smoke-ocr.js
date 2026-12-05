#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PDFParse } = require('pdf-parse');
const { needsOcr, ocrImageBuffer } = require('../electron/ocr');
const { analyzeFile } = require('../electron/analyze');

async function main() {
  if (needsOcr('') !== true) throw new Error('needsOcr empty failed');
  if (needsOcr('Factura de servicios eléctricos del mes de marzo con detalle de consumo') !== false) {
    throw new Error('needsOcr rich text failed');
  }

  const parser = new PDFParse({ url: 'https://bitcoin.org/bitcoin.pdf' });
  let pageBuffer;
  try {
    const shot = await parser.getScreenshot({ scale: 1.2, first: 1 });
    pageBuffer = Buffer.from(shot.pages[0].data);
  } finally {
    await parser.destroy().catch(() => {});
  }

  const text = await ocrImageBuffer(pageBuffer, { lang: 'eng' });
  if (!text || text.length < 20) throw new Error(`OCR produced too little text: ${text}`);

  // Also ensure analyze path marks OCR when forced with empty text PDF simulation
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ordena-ocr-'));
  const pngPath = path.join(dir, 'scan.png');
  fs.writeFileSync(pngPath, pageBuffer);
  const analyzed = await analyzeFile(pngPath, { apiKey: '', ocrEnabled: true, ocrLang: 'eng' });
  if (!analyzed.previewText || analyzed.previewText.length < 10) {
    throw new Error('analyzeFile OCR image path failed');
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        ocrSample: text.slice(0, 120).replace(/\s+/g, ' '),
        analyzedMode: analyzed.mode,
        usedOcr: analyzed.usedOcr,
        suggestedName: analyzed.suggestedName,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
