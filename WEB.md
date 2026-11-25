# Panel web de subbots

Cada **subbot** corre como proceso independiente con su propia sesión, storage y
configuración en `instances/<id>/`. El bot principal sigue funcionando igual con
`npm start`.

## Local

```bash
npm install
npm run web
```

Abre **http://localhost:3000** y entra con `WEB_PASSWORD` (si no la definiste,
aparece impresa en la consola al arrancar).

Flujo:

1. **Nuevo subbot**: nombre, número del bot, owner y comprobante opcional.
2. **Iniciar**: el panel lanza el proceso con `INSTANCE_ID=<id>`.
3. En unos segundos aparece el **código de 8 dígitos** (sin guion) en la tarjeta.
4. En WhatsApp → **⋮ → Dispositivos vinculados → Vincular con número de teléfono**
   → escribes ese código desde el número del bot.
5. **Ver log** muestra la salida en vivo; **Detener** apaga solo ese subbot.

Marca **Sesión temporal** solo si quieres que pida código en cada arranque. Por
defecto la sesión se guarda en `instances/<id>/auth_info/`.

## Render

El repo incluye `render.yaml`:

- **Build:** `npm install`
- **Start:** `npm run web`
- **Disco persistente** montado en `/data` → `INSTANCES_DIR=/data/instances`
- `WEB_PASSWORD` se genera automáticamente (revísalo en los logs del servicio).

> Los discos de Render son de plan de pago. En un plan gratuito el filesystem se
> reinicia y las sesiones se pierden; usa `EPHEMERAL_SESSION=true` o un storage
> externo.

## API (autenticada con cookie)

| Método | Ruta | Acción |
|---|---|---|
| `GET` | `/api/state` | Lista subbots con estado y código |
| `POST` | `/api/instances` | Crear subbot |
| `POST` | `/api/instances/:id/start` | Iniciar |
| `POST` | `/api/instances/:id/stop` | Detener |
| `GET` | `/api/instances/:id/log` | Ver log |
| `DELETE` | `/api/instances/:id` | Borrar subbot y su sesión |

## Seguridad

El panel no está expuesto sin contraseña. Cambia `WEB_PASSWORD` y no compartas
el enlace. Los archivos `instances/` están en `.gitignore`: ninguna sesión se
sube a GitHub.
