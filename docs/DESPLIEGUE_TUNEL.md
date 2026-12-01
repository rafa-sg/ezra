# Ezra en `ezra.spotmi.com.sv` desde tu Mac (Cloudflare Tunnel)

Alternativa a `DESPLIEGUE_VPS.md`: Ezra sigue corriendo en tu Mac (con Claude, Astra, ffmpeg y tus datos) y
Cloudflare lo publica en el subdominio con HTTPS, sin abrir puertos del router. Si la Mac se apaga o se
duerme, el subdominio no responde.

## 1. Cloudflare administra el DNS de spotmi.com.sv

1. Antes de nada, en DonDominio › `spotmi.com.sv` › Zona DNS, **toma captura de todos los registros**
   (A, CNAME, MX, TXT…). El MX y los TXT del correo son los que más importan.
2. dash.cloudflare.com › *Add a domain* › `spotmi.com.sv` › plan **Free**. Cloudflare importa los registros.
3. Compara con la captura: tiene que estar **todo**. Los registros de Vercel déjalos en **DNS only**
   (nube gris), no en *Proxied*.
4. En DonDominio cambia los nameservers por los dos de Cloudflare. El sitio y el correo siguen igual si el
   paso 3 quedó completo. Cloudflare avisa por correo cuando el dominio está *Active* (minutos a horas).

## 2. Clerk de producción

dashboard.clerk.com › app de Ezra › crear instancia **Production** con dominio `ezra.spotmi.com.sv`.
Agrega en Cloudflare los CNAME que pide Clerk, en **DNS only**. Copia `pk_live_…` y `sk_live_…`:

```sh
cp .env.tunel.example .env.tunel.local   # y pega las dos claves
```

Las cuentas de desarrollo no pasan: cada persona se registra otra vez con su correo y lo valida. Los permisos
de Ezra van por correo y se conservan.

## 3. Túnel y servicio en la Mac

```sh
brew install cloudflared
cloudflared tunnel login          # abre el navegador: elige spotmi.com.sv
bash scripts/tunel-instalar.sh    # compila, instala com.spotmi.ezra.web (3100) y el túnel «ezra»
sudo pmset -c sleep 0 disksleep 0 # que la Mac no se duerma conectada al cargador
```

`npm run dev` (puerto 3000) sigue igual para programar; ambas instancias usan los mismos datos. Tras cambios en
el código, vuelve a correr `bash scripts/tunel-instalar.sh` para recompilar.

## 4. Redes sociales

Registra en cada app (Meta, TikTok, Google) la dirección de regreso
`https://ezra.spotmi.com.sv/conexiones/<canal>/callback` para conectar cuentas desde el subdominio.

## Qué queda expuesto

Solo `ezra.spotmi.com.sv` → `127.0.0.1:3100`. Cualquier otra ruta del túnel da 404, y Ezra rechaza
otros dominios (`EZRA_DOMINIOS`). Todo pide inicio de sesión con Clerk.
