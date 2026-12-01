#!/bin/bash
# Ezra en https://ezra.spotmi.com.sv desde esta Mac, con Cloudflare Tunnel.
#   1) Compila Ezra en modo producción (.next-tunel) con las claves de .env.tunel.local.
#   2) Instala el LaunchAgent com.spotmi.ezra.web (puerto 3100, arranca solo y se levanta si se cae).
#   3) Crea (una vez) el túnel «ezra», su CNAME en Cloudflare y lo deja corriendo como servicio.
# Uso: bash scripts/tunel-instalar.sh            ·   Deshacer: bash scripts/tunel-desinstalar.sh
# Volver a correrlo después de `git pull` o de cambios en el código: recompila y reinicia.
set -euo pipefail
ETIQUETA="com.spotmi.ezra.web"
DOMINIO="ezra.spotmi.com.sv"
TUNEL="ezra"
PROYECTO="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node || true)"
DESTINO="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
LOG="$HOME/Library/Logs/ezra-web.log"
cd "$PROYECTO"

[ -n "$NODE" ] || { echo "No encontré node en el PATH (versión 22 o superior)."; exit 1; }
[ -d node_modules/next ] || { echo "Falta node_modules: corre «npm ci» primero."; exit 1; }
[ -f .env.tunel.local ] || { echo "Falta .env.tunel.local: cp .env.tunel.example .env.tunel.local y pon las claves pk_live/sk_live de Clerk."; exit 1; }
if grep -q 'reemplazar' .env.tunel.local; then echo ".env.tunel.local todavía tiene claves «reemplazar». Pon las de Clerk de producción."; exit 1; fi
command -v cloudflared >/dev/null || { echo "Falta cloudflared: brew install cloudflared"; exit 1; }

echo "1/3 · Compilando Ezra para producción (tarda unos minutos)…"
EZRA_DIST_DIR=.next-tunel "$NODE" --env-file=.env.tunel.local node_modules/next/dist/bin/next build

echo "2/3 · Instalando el servicio web (puerto 3100)…"
# Si ya está instalado el trabajador de granjas (LaunchAgent propio), la web no arranca otro.
TRABAJADOR=1
if launchctl print "gui/$(id -u)/com.spotmi.ezra.trabajador" >/dev/null 2>&1; then TRABAJADOR=0; fi
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
RUTAS="$(dirname "$NODE"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
sed -e "s#__NODE__#$NODE#g" -e "s#__PROYECTO__#$PROYECTO#g" -e "s#__PATH__#$RUTAS#g" -e "s#__LOG__#$LOG#g" -e "s#__TRABAJADOR__#$TRABAJADOR#g" \
  "ops/macos/$ETIQUETA.plist" > "$DESTINO"
plutil -lint "$DESTINO" >/dev/null
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$DESTINO"
launchctl enable "gui/$(id -u)/$ETIQUETA"

echo "3/3 · Túnel de Cloudflare…"
[ -f "$HOME/.cloudflared/cert.pem" ] || { echo "Primero inicia sesión: cloudflared tunnel login  (elige spotmi.com.sv) y vuelve a correr este script."; exit 1; }
if ! cloudflared tunnel info "$TUNEL" >/dev/null 2>&1; then cloudflared tunnel create "$TUNEL"; fi
ID="$(cloudflared tunnel list -o json | "$NODE" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s).find(x=>x.name===process.argv[1]);process.stdout.write(t?t.id:"")})' "$TUNEL")"
[ -n "$ID" ] || { echo "No encontré el túnel «$TUNEL»."; exit 1; }
sed -e "s#TUNNEL_ID#$ID#g" -e "s#/Users/USUARIO#$HOME#g" ops/cloudflared/config.yml.example > "$HOME/.cloudflared/config.yml"
cloudflared tunnel route dns "$TUNEL" "$DOMINIO" || echo "(El CNAME de $DOMINIO ya existía.)"
if ! launchctl list | grep -q com.cloudflare.cloudflared; then cloudflared service install; else launchctl kickstart -k "gui/$(id -u)/com.cloudflare.cloudflared" 2>/dev/null || true; fi

echo
echo "Listo: https://$DOMINIO  (puede tardar un minuto la primera vez)"
echo "Registro web: tail -f \"$LOG\""
echo "Trabajador de granjas en la web: $([ $TRABAJADOR = 1 ] && echo "sí (pon EZRA_GRANJAS_TRABAJADOR=0 en .env.local para que npm run dev no arranque otro)" || echo "no (ya corre com.spotmi.ezra.trabajador)")"
echo "Para que la Mac no se duerma con el cargador: sudo pmset -c sleep 0 disksleep 0"
