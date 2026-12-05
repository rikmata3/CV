const { PDFParse } = require('pdf-parse');
const Tesseract = require('tesseract.js');

const MIN_TEXT_CHARS = 40;
const MAX_OCR_PAGES = 2;

function needsOcr(text) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < MIN_TEXT_CHARS) return true;
  // Scanned PDFs sometimes only have whitespace / form-feed garbage
  const alnum = (cleaned.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]/g) || []).length;
  return alnum < Math.min(30, cleaned.length * 0.35);
}

async function ocrImageBuffer(buffer, { lang = 'spa+eng' } = {}) {
  const result = await Tesseract.recognize(Buffer.from(buffer), lang, {
    logger: () => {},
  });
  return String(result?.data?.text || '').trim();
}

async function renderPdfPages(filePath, { maxPages = MAX_OCR_PAGES, scale = 1.6 } = {}) {
  const parser = new PDFParse({ data: await require('fs/promises').readFile(filePath) });
  try {
    const shot = await parser.getScreenshot({
      scale,
      first: maxPages,
      imageBuffer: true,
      imageDataUrl: true,
    });
    return (shot.pages || []).map((page) => ({
      pageNumber: page.pageNumber,
      buffer: Buffer.from(page.data),
      dataUrl: page.dataUrl || null,
      width: page.width,
      height: page.height,
    }));
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function ocrPdf(filePath, options = {}) {
  const pages = await renderPdfPages(filePath, {
    maxPages: options.maxPages || MAX_OCR_PAGES,
    scale: options.scale || 1.6,
  });
  const chunks = [];
  for (const page of pages) {
    const text = await ocrImageBuffer(page.buffer, { lang: options.lang || 'spa+eng' });
    if (text) chunks.push(text);
  }
  return {
    text: chunks.join('\n\n').trim(),
    pageCount: pages.length,
    previewImageBase64: pages[0] ? pages[0].buffer.toString('base64') : null,
    mime: 'image/png',
  };
}

module.exports = {
  MIN_TEXT_CHARS,
  needsOcr,
  ocrImageBuffer,
  renderPdfPages,
  ocrPdf,
};
