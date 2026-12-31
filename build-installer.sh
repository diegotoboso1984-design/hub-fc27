#!/usr/bin/env bash
set -euo pipefail
PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="$HOME/workspace/your_files"
cd "$PROJECT"
mkdir -p build dist "$OUT_DIR"
python3 scripts/make-icon.py
if [ ! -d node_modules ]; then
  npm install
fi
# electron-builder invoca makensis.exe mediante Wine en Linux. En su lugar se
# usa el makensis nativo de Ubuntu, extraído localmente sin instalar paquetes
# del sistema, mediante un pequeño adaptador llamado wine solo para esta build.
# (Mismo procedimiento probado con Road to Glory FC 27.)
NSIS_TOOLS="${HUB_NSIS_TOOLS:-$HOME/.cache/hub-nsis-linux}"
MAKENSIS="$NSIS_TOOLS/root/usr/bin/makensis"
if [ ! -x "$MAKENSIS" ]; then
  mkdir -p "$NSIS_TOOLS"/{apt-lists/partial,apt-cache/archives/partial,debs,root}
  apt-get -o Dir::State::lists="$NSIS_TOOLS/apt-lists" -o Dir::Cache="$NSIS_TOOLS/apt-cache" update
  (cd "$NSIS_TOOLS/debs" && apt-get -o Dir::State::lists="$NSIS_TOOLS/apt-lists" -o Dir::Cache="$NSIS_TOOLS/apt-cache" download nsis nsis-common)
  for deb in "$NSIS_TOOLS"/debs/*.deb; do dpkg-deb -x "$deb" "$NSIS_TOOLS/root"; done
fi
mkdir -p "$PROJECT/tools/bin"
cat > "$PROJECT/tools/bin/wine" <<EOF
#!/usr/bin/env bash
if [ "\$(basename "\$1")" = "makensis.exe" ]; then
  shift
  export NSISDIR="$NSIS_TOOLS/root/usr/share/nsis"
  exec "$MAKENSIS" "\$@"
fi
# electron-builder ejecuta el instalador intermedio con Wine para obtener el
# desinstalador. Sin Wine se extrae el bloque interno NSIS con la utilidad
# incluida en electron-builder, equivalente a su ruta para macOS.
exec node "$PROJECT/scripts/extract-uninstaller.js" "\$1"
EOF
chmod +x "$PROJECT/tools/bin/wine"
rm -rf dist/*
PATH="$PROJECT/tools/bin:$PATH" npm run dist
# Disciplina de Releases (v2.2): el asset de la Release usa el NOMBRE FIJO
# HubFC27-Setup.exe (así consta en latest.yml y el enlace no cambia entre
# versiones). La copia que se entrega a Diego en el chat lleva un nombre
# ultracorto distinto en cada entrega.
cp dist/HubFC27-Setup.exe "$OUT_DIR/hub4.exe"
# Artefactos de publicación de ESTA versión, con el nombre fijo, listos para
# subir a su Release cuando Diego dé el visto bueno (circuito de prueba).
REL_DIR="$PROJECT/release-v2.4"
mkdir -p "$REL_DIR"
cp dist/HubFC27-Setup.exe dist/HubFC27-Setup.exe.blockmap dist/latest.yml "$REL_DIR/"
ls -lh "$OUT_DIR/hub4.exe" "$REL_DIR"
sha256sum "$OUT_DIR/hub4.exe"
file "$OUT_DIR/hub4.exe"
