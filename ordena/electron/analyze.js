const path = require('path');
const fsp = require('fs/promises');
const mammoth = require('mammoth');
const { PDFParse } = require('pdf-parse');
const { sanitizeFileName, sanitizeFolderName } = require('./files');
const { needsOcr, ocrPdf, ocrImageBuffer } = require('./ocr');

const MAX_TEXT_CHARS = 6000;

async function extractPdfTextLayer(filePath) {
  const data = await fsp.readFile(filePath);
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    return (result.text || '').trim();
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function extractDocumentText(filePath, ext, settings = {}) {
  if (ext === '.pdf') {
    let text = '';
    let usedOcr = false;
    let previewImageBase64 = null;
    let mime = null;
    try {
      text = await extractPdfTextLayer(filePath);
    } catch (error) {
      console.warn('pdf text layer failed', error.message);
      text = '';
    }

    const ocrEnabled = settings.ocrEnabled !== false;
    if (ocrEnabled && needsOcr(text)) {
      try {
        const ocr = await ocrPdf(filePath, {
          maxPages: settings.ocrMaxPages || 2,
          lang: settings.ocrLang || 'spa+eng',
        });
        if (ocr.text) {
          text = ocr.text;
          usedOcr = true;
        }
        previewImageBase64 = ocr.previewImageBase64;
        mime = ocr.mime;
      } catch (error) {
        console.warn('pdf ocr failed', error.message);
      }
    }

    return { text, usedOcr, previewImageBase64, mime };
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    return { text: (result.value || '').trim(), usedOcr: false };
  }

  if (['.txt', '.md', '.csv', '.json', '.rtf'].includes(ext)) {
    const raw = await fsp.readFile(filePath, 'utf8');
    return { text: raw.trim(), usedOcr: false };
  }

  try {
    const raw = await fsp.readFile(filePath, 'utf8');
    return {
      text: raw.replace(/\u0000/g, '').trim().slice(0, MAX_TEXT_CHARS),
      usedOcr: false,
    };
  } catch {
    return { text: '', usedOcr: false };
  }
}

function detectLanguageHint(text) {
  const sample = (text || '').slice(0, 2000).toLowerCase();
  const spanishHits = (
    sample.match(/\b(el|la|de|que|y|en|un|una|para|con|por|los|las|del|factura|informe|contrato|recibo)\b/g) || []
  ).length;
  const englishHits = (
    sample.match(/\b(the|and|of|to|in|for|with|invoice|report|contract|receipt|from|this)\b/g) || []
  ).length;
  if (spanishHits === 0 && englishHits === 0) return 'auto';
  return spanishHits >= englishHits ? 'es' : 'en';
}

function guessFolderFromKeywords(text, kind) {
  const t = (text || '').toLowerCase();
  const rules = [
    [/factura|invoice|recibo|receipt|pago|payment/, 'Finanzas'],
    [/contrato|contract|acuerdo|agreement|legal/, 'Legal'],
    [/curriculum|cv|resume|hoja de vida/, 'CV'],
    [/informe|report|análisis|analysis|meeting|reunion/, 'Informes'],
    [/foto|photo|screenshot|captura|imagen/, 'Imágenes'],
    [/manual|guía|guide|tutorial|readme/, 'Documentación'],
    [/factura|tax|impuesto/, 'Impuestos'],
  ];
  for (const [re, folder] of rules) {
    if (re.test(t)) return folder;
  }
  return kind === 'image' ? 'Imágenes' : 'Documentos';
}

function heuristicName(filePath, text, kind, extras = {}) {
  const original = path.basename(filePath, path.extname(filePath));
  const lang = detectLanguageHint(text);
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let title = lines.find((l) => l.replace(/^#+\s*/, '').length > 8 && l.length < 100) || '';
  title = title.replace(/^#+\s*/, '').replace(/^[*_`]+|[*_`]+$/g, '').trim();
  if (!title && kind === 'image') {
    title = lang === 'en' ? `Photo ${original}` : `Foto ${original}`;
  }
  if (!title) {
    title = original.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const dateMatch = (text || '').match(/\b(20\d{2})[./-](\d{1,2})[./-](\d{1,2})\b/)
    || (text || '').match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/);
  let datePrefix = '';
  if (dateMatch) {
    if (dateMatch[1].length === 4) {
      datePrefix = `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')} `;
    } else {
      datePrefix = `${dateMatch[3]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[1].padStart(2, '0')} `;
    }
  }

  const name = sanitizeFileName(`${datePrefix}${title}`);
  const folderName = sanitizeFolderName(guessFolderFromKeywords(text || original, kind));
  const summary = text
    ? text.slice(0, 180).replace(/\s+/g, ' ')
    : kind === 'image'
      ? 'Imagen sin texto extraído; nombre heurístico.'
      : 'Documento sin texto útil; se usó el nombre original.';

  return {
    suggestedName: name,
    folderName,
    language: lang,
    confidence: text && text.length > 40 ? (extras.usedOcr ? 0.62 : 0.55) : 0.35,
    summary,
    mode: extras.usedOcr ? 'heuristic-ocr' : 'heuristic',
    usedOcr: Boolean(extras.usedOcr),
    previewText: text.slice(0, 500),
  };
}

async function callOpenAI({ settings, kind, filePath, text, imageBase64, mime, usedOcr }) {
  const system = `Eres un asistente que nombra y organiza archivos.
Reglas:
- El idioma del nombre y de la carpeta debe coincidir con el idioma del contenido del archivo (español, inglés u otro).
- suggestedName: corto, claro, sin extensión, sin caracteres ilegales de filesystem.
- Preferible incluir fecha YYYY-MM-DD al inicio si el contenido la tiene.
- folderName: una sola carpeta temática corta.
- summary: 1 frase en el idioma del archivo.
- Responde SOLO JSON válido con keys: suggestedName, folderName, language, confidence, summary.`;

  const userParts = [
    {
      type: 'text',
      text: `Archivo actual: ${path.basename(filePath)}\nTipo: ${kind}\nOCR: ${usedOcr ? 'sí' : 'no'}\nEstilo: ${settings.namingStyle || 'descriptive'}\n`,
    },
  ];

  if (text) {
    userParts[0].text += `\nContenido (recortado):\n${text.slice(0, MAX_TEXT_CHARS)}`;
  }

  if (imageBase64) {
    userParts[0].text += '\nTambién hay una imagen del documento/archivo; úsala para mejorar el nombre.';
    userParts.push({
      type: 'image_url',
      image_url: { url: `data:${mime || 'image/png'};base64,${imageBase64}` },
    });
  }

  const response = await fetch(`${settings.apiBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model || 'gpt-4o-mini',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userParts },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API ${response.status}: ${errText.slice(0, 240)}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(content);
  return {
    suggestedName: sanitizeFileName(parsed.suggestedName || path.basename(filePath, path.extname(filePath))),
    folderName: sanitizeFolderName(parsed.folderName || 'Organizados'),
    language: parsed.language || detectLanguageHint(text),
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.8,
    summary: String(parsed.summary || '').slice(0, 280),
    mode: usedOcr ? 'ai-ocr' : 'ai',
    usedOcr: Boolean(usedOcr),
    previewText: (text || '').slice(0, 500),
  };
}

function mimeForExt(ext) {
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  return map[ext] || 'image/jpeg';
}

async function analyzeFile(filePath, settings = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const kind = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.heic', '.tif', '.tiff'].includes(ext)
    ? 'image'
    : 'document';

  let text = '';
  let usedOcr = false;
  let imageBase64 = null;
  let mime = null;

  if (kind === 'document') {
    try {
      const extracted = await extractDocumentText(filePath, ext, settings);
      text = extracted.text || '';
      usedOcr = Boolean(extracted.usedOcr);
      if (extracted.previewImageBase64) {
        imageBase64 = extracted.previewImageBase64;
        mime = extracted.mime || 'image/png';
      }
    } catch (error) {
      text = '';
      console.warn('extract failed', filePath, error.message);
    }
  } else {
    const buf = await fsp.readFile(filePath);
    if (buf.length <= 4_500_000) {
      imageBase64 = buf.toString('base64');
      mime = mimeForExt(ext);
    }
    if (settings.ocrEnabled !== false && ['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff'].includes(ext)) {
      try {
        const ocrText = await ocrImageBuffer(buf, { lang: settings.ocrLang || 'spa+eng' });
        if (ocrText) {
          text = ocrText;
          usedOcr = true;
        }
      } catch (error) {
        console.warn('image ocr failed', error.message);
        text = path.basename(filePath);
      }
    } else {
      text = path.basename(filePath);
    }
  }

  if (settings.apiKey && settings.apiKey.trim()) {
    try {
      return await callOpenAI({ settings, kind, filePath, text, imageBase64, mime, usedOcr });
    } catch (error) {
      const fallback = heuristicName(filePath, text, kind, { usedOcr });
      return {
        ...fallback,
        mode: usedOcr ? 'heuristic-ocr-fallback' : 'heuristic-fallback',
        warning: error.message,
      };
    }
  }

  return heuristicName(filePath, text, kind, { usedOcr });
}

module.exports = {
  analyzeFile,
  extractDocumentText,
  heuristicName,
  needsOcr,
};
