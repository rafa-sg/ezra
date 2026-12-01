#!/bin/bash
# Instala el LaunchAgent del Radar Viral (todos los días a las 04:30; si la Mac dormía, al despertar).
# Uso: bash scripts/radar-instalar.sh   ·   Deshacer: bash scripts/radar-desinstalar.sh
set -euo pipefail
ETIQUETA="com.spotmi.ezra.radar"
PROYECTO="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node || true)"
DESTINO="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
LOG="$HOME/Library/Logs/ezra-radar.log"
if [ -z "$NODE" ]; then echo "No encontré node en el PATH. Instálalo (versión 22 o superior) y vuelve a correr este script."; exit 1; fi
if [ ! -d "$PROYECTO/node_modules/tsx" ]; then echo "Falta node_modules: corre «npm ci» en $PROYECTO primero."; exit 1; fi
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
RUTAS="$(dirname "$NODE"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
sed -e "s#__NODE__#$NODE#g" -e "s#__PROYECTO__#$PROYECTO#g" -e "s#__PATH__#$RUTAS#g" -e "s#__LOG__#$LOG#g" \
  "$PROYECTO/ops/macos/$ETIQUETA.plist" > "$DESTINO"
plutil -lint "$DESTINO" >/dev/null
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DESTINO"
launchctl enable "gui/$(id -u)/$ETIQUETA"
echo "Radar instalado: $DESTINO (todos los días a las 04:30)"
echo "Registro:       $LOG  (tail -f \"$LOG\")"
echo "Probar ahora:   launchctl kickstart gui/$(id -u)/$ETIQUETA"
echo
echo "Para que la Mac despierte sola a esa hora (pide tu contraseña; reemplaza cualquier otro horario de pmset repeat):"
echo "  sudo pmset repeat wakeorpoweron MTWRFSU 04:25:00"
