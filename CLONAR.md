# 📥 Cómo clonar y arrancar 𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧 𝟏𝟐𝟏

Guía completa para instalar el bot desde cero en **Termux (Android)**, **Windows**,
**macOS** o **Linux**. Al final tendrás el bot vinculado a tu WhatsApp y respondiendo
comandos con el prefijo `.spam`.

> ⚠️ **Seguridad:** la sesión de WhatsApp **no va en el repo**. Nunca subas
> `.env`, `auth_info/`, `codigo-vinculacion.txt`, `*.log` ni `storage/*.json`.
> Todos ya están excluidos en `.gitignore`.

---

## ✅ Requisitos

| Requisito | Termux | Windows / Mac / Linux |
|---|---|---|
| Node.js **20+** | `pkg install nodejs git` | Descargar de <https://nodejs.org> |
| Git | `pkg install git` | Incluido / `apt install git` |
| Cuenta de GitHub | — | — |
| WhatsApp en el celular | Necesario para vincular | Necesario para vincular |

Comprueba la versión antes de seguir:

```bash
node --version    # debe ser v20 o superior
git --version
npm --version
```

---

## 1️⃣ Clonar el repositorio

```bash
git clone https://github.com/jhondzn03-bit/BOT-SPAM-MAXIKLEAN.git
cd BOT-MAXIKLEAN
```

> El repo es **privado**: si Git te pide usuario/contraseña, usa tu usuario de
> GitHub y un **Personal Access Token** como contraseña (no tu contraseña normal).

## 2️⃣ Instalar dependencias y dar permisos

```bash
npm install
chmod +x ver-codigo.sh ver-qr.sh
```

## 3️⃣ Crear y editar el archivo de configuración

```bash
cp .env.example .env
nano .env
```

Valores mínimos que debes revisar:

```env
BOT_PREFIX=.spam
BOT_PHONE_NUMBER=5215512345678   # número del bot: código de país + número, sin + ni espacios
OWNER_NUMBER=5215512345678       # tu número: único que puede mandar comandos
BOT_BROWSER_NAME=Safari          # aparece como Safari, NO como Chrome
EPHEMERAL_SESSION=false          # false = guardar sesión (recomendado)
```

| Variable | Qué hace |
|---|---|
| `BOT_PREFIX` | Prefijo de comandos (`.spam`, `.bot`, etc.) |
| `BOT_PHONE_NUMBER` | Número que recibe el código de vinculación de 8 dígitos |
| `OWNER_NUMBER` | Número autorizado para enviar comandos al bot |
| `OWNER_NUMBERS` | Owners adicionales separados por coma; acepta LIDs de WhatsApp (ej. `26195676684428`). Útil cuando el remitente llega como `@lid` en vez de número |
| `PROOF_NUMBER` | Número que recibe el comprobante de cada envío (vacío = desactivado) |
| `BOT_BROWSER_NAME` | Nombre del dispositivo vinculado: `Safari` por defecto (nunca Chrome) |
| `EPHEMERAL_SESSION=true` | **No guarda sesión**: se vincula de nuevo en cada arranque |
| `EPHEMERAL_SESSION=false` | Conserva `auth_info/` para no volver a vincular |
| `REQUIRE_GROUP_AUTHORIZATION=true` | Solo envía a grupos autorizados |
| `SEND_DELAY_MS` | Retardo entre envíos (mínimo 1500 ms) |

> En `nano`: muévete con las flechas, guarda con `Ctrl+O` + `Enter` y sal con `Ctrl+X`.

💡 **Modo prueba:** con `EPHEMERAL_SESSION=true` el bot no deja sesión en disco.
Cuando quieras dejarlo fijo, cámbialo a `false`.

## 4️⃣ Verificar que compile

```bash
npm run typecheck
```

Si no muestra errores, sigue al paso 5.

## 5️⃣ Vincular WhatsApp

```bash
npm start
```

Verás algo así:

```text
🔐 ✨ CÓDIGO DE VINCULACIÓN (8 DÍGITOS)
        1234-5678
```

También se guarda en `codigo-vinculacion.txt`. Si no lo viste o ya cambió:

```bash
bash ver-codigo.sh
```

En el celular donde está el número del bot:

**WhatsApp → ⋮ → Dispositivos vinculados → Vincular con número de teléfono**

→ escribe los **8 dígitos sin guion ni espacios** (ej. `12345678`).

Si el código numérico no funciona, aparece un **QR de respaldo** en consola:

```bash
bash ver-qr.sh
```

> ⚠️ No reinicies el bot mientras estás vinculando. Si WhatsApp dice
> *"este dispositivo no se pudo vincular"*, elimina un dispositivo viejo en
> **Dispositivos vinculados** (WhatsApp permite 4) y vuelve a intentar.

## 6️⃣ Prueba rápida

Manda desde tu número (el de `OWNER_NUMBER`):

```text
.spam ayuda
```

Debe responder **un solo mensaje** con el menú completo decorado. También prueba:

```text
.spam grupos
.spam estado
.spam enviados
```

## 7️⃣ Dejarlo corriendo en segundo plano

```bash
setsid nohup npm start > bot.log 2>&1 < /dev/null &
```

Comprueba que sigue vivo:

```bash
ps -ef | grep src/index.ts | grep -v grep
tail -f bot.log
```

Para apagarlo:

```bash
pkill -f 'src/index.ts'
```

---

## 🧭 Flujo básico de una campaña

```text
.spam unir <link-del-grupo>
.spam grupos
.spam grupo autorizar <jid>       ← consentimiento del grupo
.spam msg Tu anuncio aquí
.spam previsualizar <id>
.spam enviar <id>
.spam enviados
```

Todos los comandos y sus descripciones están en `.spam ayuda`.

---

## 🔄 Actualizar el bot

```bash
cd BOT-MAXIKLEAN
git pull
npm install
pkill -f 'src/index.ts'
setsid nohup npm start > bot.log 2>&1 < /dev/null &
```

---

## 🛠️ Solución de problemas

| Síntoma | Solución |
|---|---|
| `node --version` menor a 20 | Actualiza Node.js (`pkg upgrade nodejs` o desde nodejs.org) |
| `npm install` falla | Borra `node_modules/` y `package-lock.json`, vuelve a intentar |
| No aparece el código | Espera unos segundos y corre `bash ver-codigo.sh` |
| El código expiró | Reinicia el bot: se genera uno nuevo |
| "No se pudo vincular" | Elimina un dispositivo vinculado viejo y vuelve a intentar |
| El bot no responde | Revisa `tail -f bot.log` y confirma que `OWNER_NUMBER` es tu número |
| Se cierra solo | Revisa el log; con `EPHEMERAL_SESSION=true` es normal tener que revincular |
| `pkill` no lo apaga | Busca el PID con `ps -ef | grep tsx` y usa `kill -9 <PID>` |

---

## 🖥️ En Windows / Mac / Linux

Igual que arriba, pero:

1. Instala **Node.js 20+** desde <https://nodejs.org>.
2. Omite los comandos de Termux (`pkg install ...`).
3. En Windows usa PowerShell o Git Bash para los comandos `bash ver-*.sh`.
4. Para dejarlo en segundo plano usa `npm start` en una terminal separada, o un
   gestor de procesos (PM2, systemd, etc.).

Todo lo demás es idéntico.
