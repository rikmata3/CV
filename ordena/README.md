# Ordena

App de escritorio para **MacBook** que sugiere nombres de archivo según el contenido y te ayuda a organizarlos en carpetas.

## Qué hace

- Abre una carpeta con documentos (PDF, DOCX, TXT, MD, CSV, JSON…) e imágenes (PNG, JPG, WEBP, GIF…)
- Analiza el contenido y propone un **nombre** + **carpeta destino**
- El idioma del nombre sigue el idioma del archivo
- Tú revisas y confirmas (uno a uno o en lote)
- Puede **renombrar** y **mover** a subcarpetas

## Modos

1. **Demo (sin API)** — heurísticas locales a partir del texto extraído  
2. **IA** — con una API key OpenAI-compatible (`gpt-4o-mini` por defecto), incluyendo visión para imágenes

La clave se guarda solo en la carpeta de datos de la app en tu Mac.

## Requisitos

- macOS 12+
- Node.js 20+ (para desarrollo)
- Opcional: API key de OpenAI u otro endpoint compatible

## Arrancar en desarrollo

```bash
cd ordena
npm install
npm start
```

## Empaquetar para Mac

```bash
cd ordena
npm run dist:mac
```

El instalador queda en `ordena/dist/`.

> La primera vez, macOS puede pedir permiso para acceder a carpetas. En *Ajustes del Sistema → Privacidad y seguridad* concede acceso a Disco o a Carpetas si lo solicita.

## Flujo recomendado

1. Abre **Ordena**
2. (Opcional) pega tu API key en **Ajustes**
3. **Abrir carpeta**
4. **Analizar todo**
5. Revisa la vista previa, edita si hace falta
6. **Aplicar este** o **Aplicar seleccionados**

## Notas

- Los PDF escaneados sin capa de texto salen mejor con IA + visión (o con OCR en una versión futura)
- HEIC/TIFF se listan; el análisis con visión depende del soporte del modelo
- Este proyecto vive en `ordena/` y es independiente del resto del repositorio
