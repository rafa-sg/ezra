#!/bin/bash
# Quita el servicio web del túnel. El túnel de Cloudflare queda creado; para borrarlo:
#   cloudflared service uninstall && cloudflared tunnel delete ezra
set -euo pipefail
ETIQUETA="com.spotmi.ezra.web"
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$ETIQUETA.plist"
echo "Ezra web (puerto 3100) desinstalado. ezra.spotmi.com.sv dejará de responder hasta que lo vuelvas a instalar."
