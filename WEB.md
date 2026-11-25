# subbots-maxiklean

Panel **público** para que cada persona cree su propio subbot, le ponga nombre y
lo conecte desde la web con un código de 8 dígitos.

Cada subbot corre como proceso independiente con su propia sesión, storage y
configuración en `instances/<id>/`. El bot principal sigue funcionando igual con
`npm start`.

## Local

```bash
npm install
npm run web
```

Abre **http://localhost:3000**. El panel público **no pide contraseña**.

La contraseña (`WEB_PASSWORD`, impresa en la consola al arrancar) sirve **solo**
para entrar a **http://localhost:3000/admin** y ver cuántos subbots están
conectados.

Flujo:

1. **Nuevo subbot**: escribe el nombre que aparecerá en el menú del bot, el
   número del bot, el owner y un comprobante opcional. Si quieres un código fijo,
   escribe **Código de vinculación (8 dígitos)**; si lo dejas vacío se genera uno
   automático al iniciar.
2. **Iniciar**: el panel lanza el proceso con `INSTANCE_ID=<id>`.
3. En unos segundos aparece el **código de 8 dígitos** (sin guion) en la tarjeta.
4. En WhatsApp → **⋮ → Dispositivos vinculados → Vincular con número de teléfono**
   → escribes ese código desde el número del bot.
5. **Ver log** muestra la salida en vivo; **Detener** apaga solo ese subbot.
6. **Borrar** solo está en `/admin`: elimina el subbot y su sesión guardada.

El nombre del menú se guarda en `BOT_DISPLAY_NAME` dentro de
`instances/<id>/.env`. Cambiarlo desde la web cambia el nombre en el menú, el
banner y el estado del bot.

> **La sesión siempre se guarda.** No existe la opción de sesión temporal: todos
> los subbots usan `EPHEMERAL_SESSION=false` y conservan
> `instances/<id>/auth_info/` entre reinicios.

## Ver el código desde WhatsApp

El owner puede escribir:

```text
.code
```

(o `.spam code`). El bot responde con el código de 8 dígitos de esa instancia,
sea el fijo que pusiste en la web (`PAIRING_CODE`) o el generado al arrancar.
Los subbots creados desde la web incluyen este comando automáticamente.

## Servidor (Render)

El repo incluye `render.yaml` listo para desplegar el panel:

- **Build:** `npm install`
- **Start:** `npm run web`
- **Disco persistente** montado en `/data` → `INSTANCES_DIR=/data/instances`
- `WEB_PASSWORD` se genera automáticamente (revísalo en los logs del servicio).
- Nombre del servicio: `subbots-maxiklean`.

> Render necesita plan de pago para el disco persistente. Sin disco, las sesiones
> se pierden al reiniciar y habría que volver a vincular cada bot. Por eso el
> panel fuerza sesión persistente en vez de ofrecer modo temporal.

Para activarlo: conecta este repo en Render → **New Web Service** → selecciona
`render.yaml` → **Create Web Service**. El servicio lee el `PORT` que Render
inyecta automáticamente.

## API

Rutas públicas (sin contraseña):

| Método | Ruta | Acción |
|---|---|---|
| `GET` | `/api/state` | Lista subbots con estado y código |
| `POST` | `/api/instances` | Crear subbot (con `displayName`) |
| `POST` | `/api/instances/:id/start` | Iniciar |
| `POST` | `/api/instances/:id/stop` | Detener |
| `GET` | `/api/instances/:id/log` | Ver log |

Rutas solo admin (cookie de `/login`):

| Método | Ruta | Acción |
|---|---|---|
| `GET` | `/admin` | Panel de conectados y borrado |
| `GET` | `/api/stats` | Total, en línea y detenidos |
| `DELETE` | `/api/instances/:id` | Borrar un subbot y su sesión |
| `DELETE` | `/api/admin/instances` | Borrar TODOS los subbots |

## Borrar desde WhatsApp (solo owner)

El propietario puede escribir:

```text
dw borrar subbs
```

(o `.spam dw borrar subbs`). Borra **todos** los subbots: detiene los procesos
y elimina `instances/<id>/` (sesión, storage y `.env`). Para que funcione, el bot
debe tener en su `.env` la misma `WEB_PASSWORD` que el panel y
`WEB_MANAGER_URL` apuntando a él (por defecto `http://127.0.0.1:3000`). En Render,
pon `WEB_PASSWORD` manualmente en el servicio en vez dejar la generación
automática si quieres usar este comando contra el panel remoto.

## Seguridad

El panel público está abierto por diseño: cualquiera puede crear y manejar
subbots. Cambia `WEB_PASSWORD` para el panel de estadísticas y no compartas esa
contraseña. Los archivos `instances/` están en `.gitignore`: ninguna sesión se
sube a GitHub.
