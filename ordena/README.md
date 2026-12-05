# Ordena

App de escritorio para **MacBook** que sugiere nombres de archivo según el contenido y te ayuda a organizarlos en carpetas.

## Qué hace

- Abre una carpeta o archivos sueltos (PDF, DOCX, TXT, MD, CSV, JSON, PNG, JPG…)
- **OCR** en PDFs escaneados e imágenes (Tesseract local, español + inglés)
- Propone **nombre** + **carpeta destino** en el idioma del contenido
- Tú revisas y confirmas (uno a uno o en lote)
- Puede **renombrar** y **mover** a subcarpetas
- **Finder**: clic derecho → Acciones rápidas → **Ordenar con Ordena**

## Modos

1. **Demo** — OCR local + heurísticas (sin API)
2. **IA** — API OpenAI-compatible; usa texto/OCR y visión cuando hay imagen de página

## Arrancar en desarrollo

```bash
cd ordena
npm install
npm start
```

## Integración con Finder

1. Abre Ordena → **Ajustes** → **Instalar en Finder** (hazlo otra vez si actualizaste la app)
2. En Finder, selecciona archivos o una carpeta
3. Clic derecho → **Acciones rápidas** → **Ordenar con Ordena**

La acción guarda las rutas en un buzón local y abre Ordena aunque estuviera cerrada.

También puedes usar **Abrir con → Ordena** tras empaquetar la app, o arrastrar archivos al icono.

Si la acción no aparece de inmediato: cierra sesión de macOS o reinicia una vez (macOS refresca Services con retraso).

## Empaquetar para Mac

```bash
cd ordena
npm run dist:mac
```

El instalador queda en `ordena/dist/`. Coloca `Ordena.app` en `/Applications` y vuelve a pulsar **Instalar en Finder** para que la acción apunte a la app empaquetada.

## Pruebas rápidas

```bash
npm run smoke
npm run smoke:ocr
```

## Notas

- OCR descarga modelos de idioma la primera vez (spa/eng)
- PDFs muy largos: por defecto OCR de las primeras 2 páginas
- HEIC depende del soporte del sistema/modelo
- Este proyecto vive en `ordena/`
