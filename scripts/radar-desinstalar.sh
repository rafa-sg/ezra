#!/bin/bash
# Detiene y quita el LaunchAgent del Radar Viral. No toca data/ ni el registro.
set -euo pipefail
ETIQUETA="com.spotmi.ezra.radar"
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$ETIQUETA.plist"
echo "Radar desinstalado. Si activaste el despertar con pmset, quítalo con: sudo pmset repeat cancel"
