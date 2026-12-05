#!/bin/bash
# Instala la acción rápida de Finder para Ordena.
# Preferible: úsala desde Ajustes → Instalar en Finder dentro de la app.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if ! command -v npx >/dev/null 2>&1; then
  echo "Necesitas Node.js / npx." >&2
  exit 1
fi
npx --yes electron -e "const {app}=require('electron'); const {installFinderService}=require('./electron/finder-service'); app.whenReady().then(async()=>{ const r=await installFinderService(app.getPath('userData')); console.log(JSON.stringify(r,null,2)); app.quit(); });"
