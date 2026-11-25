import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import path from 'node:path';
import { config } from '../config';
import { THEME } from '../config/theme';

/**
 * Panel web para múltiples subbots.
 * Cada subbot es un proceso independente con INSTANCE_ID propio, lo que significa
 * sesión (auth_info/), storage y .env separados dentro de instances/<id>/.
 */

interface InstanceConfig {
  id: string;
  name: string;
  /** Nombre que aparece en el menú del bot; se escribe en BOT_DISPLAY_NAME. */
  displayName: string;
  phone: string;
  owner: string;
  proof: string;
  browserName: string;
  /** Código fijo de 8 dígitos escrito desde la web (PAIRING_CODE). */
  pairingCode?: string;
  prefix: string;
  ephemeral: boolean;
  createdAt: number;
}

interface Runtime {
  child?: ChildProcess;
  logs: string[];
  code?: string;
}

const instancesDir = process.env.INSTANCES_DIR
  ? path.resolve(process.env.INSTANCES_DIR)
  : path.join(config.projectRoot, 'instances');
const registryFile = path.join(instancesDir, 'registry.json');

const WEB_PASSWORD = process.env.WEB_PASSWORD?.trim() || randomBytes(9).toString('base64url');
const AUTH_TOKEN = createHash('sha256').update(WEB_PASSWORD).digest('hex');
const PORT = Number(process.env.PORT ?? 3000);

const runtimes = new Map<string, Runtime>();

function safeId(raw: string): string {
  const id = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return id || `sub-${Date.now().toString(36)}`;
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function envFile(item: InstanceConfig): string {
  const value = (v: string) => v.replace(/[\r\n]/g, ' ').trim();
  return [
    '# Generado por subbots-maxiklean',
    `BOT_PREFIX=${value(item.prefix || '.spam')}`,
    `BOT_DISPLAY_NAME=${value(item.displayName || item.name || THEME.name)}`,
    `BOT_PHONE_NUMBER=${value(item.phone)}`,
    `OWNER_NUMBER=${value(item.owner)}`,
    `PROOF_NUMBER=${value(item.proof)}`,
    `BOT_BROWSER_NAME=${value(item.browserName || 'Safari')}`,
    ...(item.pairingCode ? [`PAIRING_CODE=${value(item.pairingCode)}`] : []),
    // Los subbots siempre guardan sesión: el panel está pensado para servidor con disco persistente.
    'EPHEMERAL_SESSION=false',
    'SEND_DELAY_MS=1500',
    'REQUIRE_GROUP_AUTHORIZATION=true',
    'AUTO_READ=true',
    '',
  ].join('\n');
}

async function loadRegistry(): Promise<InstanceConfig[]> {
  await fs.mkdir(instancesDir, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(registryFile, 'utf8')) as {
      instances?: InstanceConfig[];
    };
    const list = Array.isArray(parsed.instances) ? parsed.instances : [];
    return list.map((item) => ({
      ...item,
      displayName: item.displayName || item.name || THEME.name,
      // Ignora el valor antiguo: todos los subbots guardan sesión en disco.
      ephemeral: false,
    }));
  } catch {
    return [];
  }
}

async function saveRegistry(items: InstanceConfig[]): Promise<void> {
  await fs.mkdir(instancesDir, { recursive: true });
  await fs.writeFile(registryFile, JSON.stringify({ instances: items }, null, 2), 'utf8');
}

function runtime(id: string): Runtime {
  let rt = runtimes.get(id);
  if (!rt) {
    rt = { logs: [] };
    runtimes.set(id, rt);
  }
  return rt;
}

function isRunning(id: string): boolean {
  const child = runtime(id).child;
  return !!child && child.exitCode === null && !child.killed;
}

function appendLog(id: string, chunk: string): void {
  const rt = runtime(id);
  const lines = chunk.split(/\r?\n/).filter(Boolean);
  rt.logs.push(...lines);
  if (rt.logs.length > 400) rt.logs.splice(0, rt.logs.length - 400);

  const joined = rt.logs.join('\n');
  const match = joined.match(/CÓDIGO DE VINCULACIÓN[\s\S]*?([0-9A-Z]{4}-[0-9A-Z]{4})/i);
  if (match) rt.code = match[1];
}

async function readCode(id: string): Promise<string | undefined> {
  try {
    const text = await fs.readFile(path.join(instancesDir, id, 'codigo-vinculacion.txt'), 'utf8');
    const match = text.match(/\b([0-9A-Z]{4}-[0-9A-Z]{4})\b/i);
    if (match) return match[1];
  } catch {
    /* sin archivo de código todavía */
  }
  return runtime(id).code;
}

async function startInstance(item: InstanceConfig): Promise<{ ok: boolean; message: string }> {
  if (isRunning(item.id)) return { ok: true, message: 'Ya estaba corriendo' };

  const dir = path.join(instancesDir, item.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, '.env'), envFile(item), 'utf8');

  const rt = runtime(item.id);
  rt.code = undefined;
  rt.logs.push(`[panel] Iniciando subbot ${item.name} (${item.id})…`);

  const child = spawn('npm', ['start'], {
    cwd: config.projectRoot,
    env: { ...process.env, INSTANCE_ID: item.id },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  rt.child = child;

  child.stdout?.on('data', (chunk: Buffer) => appendLog(item.id, chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => appendLog(item.id, chunk.toString()));
  child.on('exit', (code) => {
    appendLog(item.id, `[panel] Proceso terminado (code=${code ?? 'null'})`);
    if (rt.child === child) rt.child = undefined;
  });
  child.on('error', (err) => appendLog(item.id, `[panel] Error al iniciar: ${err.message}`));

  return { ok: true, message: 'Subbot iniciado' };
}

function stopInstance(id: string): { ok: boolean; message: string } {
  const child = runtime(id).child;
  if (!child || child.exitCode !== null) return { ok: true, message: 'Ya estaba detenido' };
  child.kill('SIGTERM');
  setTimeout(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
  }, 4000).unref();
  appendLog(id, '[panel] Detenido desde el panel');
  return { ok: true, message: 'Subbot detenido' };
}

/** Borra un subbot: detiene el proceso y elimina su sesión, storage y .env. */
async function deleteSubbot(id: string): Promise<void> {
  stopInstance(id);
  await fs.rm(path.join(instancesDir, id), { recursive: true, force: true });
  runtimes.delete(id);
}

/** Borra TODOS los subbots registrados. Solo se llama desde rutas de admin. */
async function deleteAllSubbots(): Promise<number> {
  const items = await loadRegistry();
  for (const item of items) {
    await deleteSubbot(item.id);
  }
  await saveRegistry([]);
  return items.length;
}

function isAuthed(req: IncomingMessage): boolean {
  const cookie = req.headers.cookie ?? '';
  return cookie.split(';').some((part) => part.trim() === `mb_token=${AUTH_TOKEN}`);
}

function send(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  send(res, status, JSON.stringify(data), 'application/json; charset=utf-8');
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 64_000) break;
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function parseBody(req: IncomingMessage): Promise<Record<string, string>> {
  const raw = await readBody(req);
  const type = req.headers['content-type'] ?? '';
  if (type.includes('application/json')) {
    try {
      return (JSON.parse(raw || '{}') ?? {}) as Record<string, string>;
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function loginPage(error = ''): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>subbots-maxiklean · admin</title>
  <style>
  :root{--bg:#0b0c0e;--panel:#171a1e;--line:#3a4048;--silver:#e6eaf0;--muted:#9aa3ad;--bad:#ff8e83}
  *{box-sizing:border-box}
  body{background:radial-gradient(circle at 20% -10%,#343a42 0,#14161a 40%,var(--bg) 100%);color:var(--silver);font:15px system-ui;display:grid;place-items:center;min-height:100vh;margin:0;padding:18px}
  form{width:min(92vw,380px);padding:30px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(145deg,#ffffff12,#ffffff02),var(--panel);box-shadow:0 24px 70px #000a,inset 0 1px 0 #ffffff14}
  h2{margin:0 0 4px;font-size:25px;letter-spacing:.4px;background:linear-gradient(180deg,#fff,#98a1ac);-webkit-background-clip:text;background-clip:text;color:transparent}
  p{color:var(--muted);margin:0 0 18px}
  input{width:100%;padding:13px;border-radius:10px;border:1px solid var(--line);background:#101215;color:#fff;outline:none}
  input:focus{border-color:#c9d1dc;box-shadow:0 0 0 3px #ffffff10}
  button{width:100%;padding:13px;margin-top:12px;border-radius:10px;border:1px solid #e6eaf0;background:linear-gradient(180deg,#f4f7fa,#9aa2ad);color:#111418;font-weight:700;cursor:pointer;box-shadow:0 8px 20px #0006,inset 0 1px 0 #fff}
  button:hover{filter:brightness(1.08)}.err{color:var(--bad);margin-bottom:12px}
  </style></head>
  <body><form method="post" action="/login"><h2>subbots-maxiklean</h2>
  <p>Acceso admin · solo para ver cuántos subbots están conectados. El panel público no pide contraseña.</p>${error ? `<p class="err">${esc(error)}</p>` : ''}
  <input type="password" name="password" placeholder="Contraseña" autofocus>
  <button type="submit">Entrar</button></form></body></html>`;
}

function dashboard(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>subbots-maxiklean</title>
  <style>
  :root{--bg:#0b0c0e;--card:#171a1e;--line:#3a4048;--silver:#e6eaf0;--muted:#9aa3ad;--ok:#7ee2a8;--bad:#ff8e83}
  *{box-sizing:border-box}
  body{background:radial-gradient(circle at 15% -10%,#343a42 0,#14161a 38%,var(--bg) 100%);color:var(--silver);font:14px system-ui;margin:0;padding:24px;min-height:100vh}
  .wrap{max-width:1120px;margin:auto}
  header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:16px;padding:22px 24px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(135deg,#20242a 0,#101216 75%);box-shadow:0 18px 50px #0009,inset 0 1px 0 #ffffff14}
  h1{margin:0;font-size:30px;letter-spacing:.5px;background:linear-gradient(180deg,#fff,#98a1ac);-webkit-background-clip:text;background-clip:text;color:transparent}
  header small,.subtitle{color:var(--muted)}
  .badge{padding:7px 12px;border:1px solid var(--line);border-radius:999px;background:#ffffff08;color:#cdd4dd;font-size:12px;white-space:nowrap}
  .card{background:linear-gradient(145deg,#ffffff0a,#ffffff02),var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:16px 0;box-shadow:0 14px 40px #0008,inset 0 1px 0 #ffffff10}
  h2{margin:0 0 10px;font-size:17px;color:#f0f3f7}
  label{display:block;margin:10px 0 4px;color:#c8d0da}
  input{width:100%;padding:10px;border-radius:9px;border:1px solid var(--line);background:#101215;color:#fff;outline:none}
  input:focus{border-color:#c9d1dc;box-shadow:0 0 0 3px #ffffff10}
  button,.btn{padding:9px 14px;border-radius:9px;border:1px solid #d9dfe7;background:linear-gradient(180deg,#f2f5f8,#9aa2ad);color:#111418;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block;box-shadow:0 6px 16px #0006,inset 0 1px 0 #fff}
  button:hover,.btn:hover{filter:brightness(1.08)}
  button.danger{background:linear-gradient(180deg,#ff9a90,#b2453d);border-color:#b2453d;color:#fff}
  .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}
  .item{background:linear-gradient(145deg,#ffffff0b,#ffffff02),#13161a;border:1px solid #343a42;border-radius:14px;padding:16px;box-shadow:0 10px 26px #0007,inset 0 1px 0 #ffffff0d}
  .item h3{margin:0 0 8px;color:#f0f3f7}.on{color:var(--ok)}.off{color:var(--bad)}
  .code{font:700 26px monospace;letter-spacing:3px;color:#fff;background:linear-gradient(180deg,#24282e,#13161a);border:1px solid #454c56;padding:10px;border-radius:9px;text-align:center;margin:10px 0;box-shadow:inset 0 1px 0 #ffffff12}
  pre{white-space:pre-wrap;word-break:break-word;background:#0b0d0f;border:1px solid #2a2f36;border-radius:9px;padding:10px;max-height:260px;overflow:auto;color:#c8d0da;scrollbar-color:#454c56 #0b0d0f}
  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}a{color:#dfe5ec}
  @media(max-width:640px){body{padding:14px}header{flex-direction:column;align-items:flex-start;padding:18px}h1{font-size:24px}.badge{white-space:normal}}
  </style></head><body><div class="wrap">
  <header><div><h1>subbots-maxiklean</h1><div class="subtitle">Panel público · crea tu bot, ponle nombre y conecta tu número con código de 8 dígitos. La sesión siempre se guarda.</div></div><span class="badge">● PANEL ACTIVO</span></header>
  <div class="card"><h2>Nuevo subbot</h2><form id="create">
    <div class="row">
      <div><label>Nombre del bot (aparece en el menú)</label><input name="displayName" placeholder="𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧 𝟏𝟐𝟏"></div>
      <div><label>Nombre para identificarlo en la web</label><input name="name" placeholder="Ej: Vendedor 1" required></div>
      <div><label>Número del bot (+ código país, sin +)</label><input name="phone" placeholder="13322284862" required></div>
      <div><label>Owner (sin +)</label><input name="owner" placeholder="50375638328" required></div>
      <div><label>Comprobante (opcional)</label><input name="proof" placeholder=" vacío = desactivado"></div>
      <div><label>Código de vinculación (8 dígitos, opcional)</label><input name="pairingCode" placeholder="12345678" maxlength="8" inputmode="numeric"></div>
      <div><label>Nombre del dispositivo</label><input name="browserName" value="Safari"></div>
    </div>
    <button type="submit">Crear subbot</button>
  </form></div>
  <div class="card"><h2>Subbots</h2><div id="list" class="grid"></div></div>
  <p><a class="btn" href="/admin">Admin · ver conectados y borrar subbots</a></p>
  </div><script>
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(url, opts={}) { const r = await fetch(url, opts); return r.text(); }
  function render(items) {
    $('#list').innerHTML = items.length ? items.map(it => \`
      <div class="item">
        <h3>\${esc(it.displayName || it.name)} <small>(\${esc(it.id)})</small></h3>
        <div class="\${it.running ? 'on' : 'off'}">\${it.running ? '● EN LÍNEA' : '○ DETENIDO'}</div>
        <div><small>Menú:</small> \${esc(it.displayName || it.name)} · <small>Número:</small> \${esc(it.phone || '—')}</div>
        \${it.code ? \`<div class="code">\${esc(it.code.replace('-',''))}</div><small>Código para WhatsApp → Dispositivos vinculados → Vincular con número de teléfono</small>\` : '<p><small>Sin código aún. Inicia el subbot y espera unos segundos.</small></p>'}
        <div class="actions">
          \${it.running ? '' : '<button onclick="act(\\''+it.id+'\\',\\'start\\')">Iniciar</button>'}
          \${it.running ? '<button onclick="act(\\''+it.id+'\\',\\'stop\\')">Detener</button>' : ''}
          <button onclick="verLog(\${JSON.stringify(it.id)})">Ver log</button>
        </div>
        <pre id="log-\${esc(it.id)}" style="display:none"></pre>
      </div>\`).join('') : '<p>No hay subbots todavía.</p>';
  }
  async function refresh() { render(await (await fetch('/api/state')).json()); }
  async function act(id, action) { await api('/api/instances/'+encodeURIComponent(id)+'/'+action, {method:'POST'}); refresh(); }
  async function verLog(id) { const el = document.getElementById('log-'+id); if(!el) return; if(el.style.display==='none'){ el.textContent = await api('/api/instances/'+encodeURIComponent(id)+'/log'); el.style.display='block'; } else el.style.display='none'; }
  $('#create').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await api('/api/instances', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({
      name: f.get('name'), displayName: f.get('displayName'), phone: f.get('phone'),
      owner: f.get('owner'), proof: f.get('proof'), pairingCode: f.get('pairingCode'),
      browserName: f.get('browserName')
    })});
    e.target.reset(); refresh();
  });
  refresh(); setInterval(refresh, 5000);
  </script></body></html>`;
}

/** Panel privado: SOLO muestra cuántos subbots están conectados. */
function adminPage(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>subbots-maxiklean · admin</title>
  <style>
  :root{--bg:#0b0c0e;--card:#171a1e;--line:#3a4048;--silver:#e6eaf0;--muted:#9aa3ad;--ok:#7ee2a8}
  *{box-sizing:border-box}body{background:radial-gradient(circle at 15% -10%,#343a42 0,#14161a 38%,var(--bg) 100%);color:var(--silver);font:14px system-ui;margin:0;padding:24px;min-height:100vh}
  .wrap{max-width:900px;margin:auto}
  header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:16px;padding:22px 24px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(135deg,#20242a 0,#101216 75%);box-shadow:0 18px 50px #0009,inset 0 1px 0 #ffffff14}
  h1{margin:0;font-size:28px;background:linear-gradient(180deg,#fff,#98a1ac);-webkit-background-clip:text;background-clip:text;color:transparent}
  .subtitle{color:var(--muted)}.badge{padding:7px 12px;border:1px solid var(--line);border-radius:999px;background:#ffffff08;color:#cdd4dd;font-size:12px;white-space:nowrap}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:16px 0}
  .stat{background:linear-gradient(145deg,#ffffff0a,#ffffff02),var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;text-align:center;box-shadow:0 14px 40px #0008}
  .stat b{display:block;font-size:42px;line-height:1;color:#fff}.stat span{color:var(--muted);font-size:12px;letter-spacing:1px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:16px 0}h2{margin:0 0 10px;font-size:17px}
  pre{white-space:pre-wrap;word-break:break-word;background:#0b0d0f;border:1px solid #2a2f36;border-radius:9px;padding:12px;color:#c8d0da;min-height:80px}
  .btn{padding:9px 14px;border-radius:9px;border:1px solid #d9dfe7;background:linear-gradient(180deg,#f2f5f8,#9aa2ad);color:#111418;font-weight:700;text-decoration:none;display:inline-block}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
  .item{border:1px solid var(--line);border-radius:12px;padding:14px;background:#ffffff06}
  .item h3{margin:0 0 6px;font-size:15px}.item .on{color:var(--ok)}.item .off{color:var(--muted)}
  .actions{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
  button{padding:8px 12px;border-radius:9px;border:1px solid #3a4048;background:#20242a;color:#e6eaf0;cursor:pointer;font-weight:600}
  button.danger{border-color:#7a3434;background:#431e1e;color:#ffb2aa}
  h2{display:flex;align-items:center;justify-content:space-between;gap:10px}
  a{color:#dfe5ec}@media(max-width:640px){body{padding:14px}header{flex-direction:column;align-items:flex-start}h1{font-size:23px}}
  </style></head><body><div class="wrap">
  <header><div><h1>Admin · conectados</h1><div class="subtitle">Estadísticas y borrado de subbots. El panel público sigue abierto.</div></div><span class="badge">🔒 ADMIN</span></header>
  <div class="stats">
    <div class="stat"><b id="running">0</b><span>EN LÍNEA</span></div>
    <div class="stat"><b id="total">0</b><span>SUBBOTS CREADOS</span></div>
    <div class="stat"><b id="stopped">0</b><span>DETENIDOS</span></div>
  </div>
  <div class="card"><h2>Subbots <button class="danger" onclick="borrarTodos()">Borrar todos</button></h2><div id="list" class="grid"></div></div>
  <p><a class="btn" href="/">← Panel público</a> · <a href="/logout">Salir</a></p>
  </div><script>
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function refresh() {
    const r = await fetch('/api/stats');
    if (r.status === 401) { location.href = '/admin'; return; }
    const d = await r.json();
    document.getElementById('running').textContent = d.running;
    document.getElementById('total').textContent = d.total;
    document.getElementById('stopped').textContent = d.stopped;
    document.getElementById('list').innerHTML = d.instances.length ? d.instances.map(x => \`
      <div class="item">
        <h3>\${esc(x.displayName || x.name)} <small>(\${esc(x.id)})</small></h3>
        <div class="\${x.running ? 'on' : 'off'}">\${x.running ? '● EN LÍNEA' : '○ DETENIDO'}</div>
        <div><small>Número:</small> \${esc(x.phone || '—')}</div>
        <div class="actions"><button class="danger" onclick="borrar(\${JSON.stringify(x.id)})">Borrar y borrar su sesión</button></div>
      </div>\`).join('') : '<p>No hay subbots todavía.</p>';
  }
  async function borrar(id) {
    if (!confirm('¿Borrar este subbot, su sesión y su almacenamiento?')) return;
    await fetch('/api/instances/'+encodeURIComponent(id), {method:'DELETE'});
    refresh();
  }
  async function borrarTodos() {
    if (!confirm('¿Borrar TODOS los subbots y sus sesiones?')) return;
    await fetch('/api/admin/instances', {method:'DELETE'});
    refresh();
  }
  refresh(); setInterval(refresh, 5000);
  </script></body></html>`;
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname;
  const method = req.method ?? 'GET';

  if (pathname === '/login' && method === 'POST') {
    const body = await parseBody(req);
    if ((body.password ?? '') === WEB_PASSWORD) {
      res.writeHead(302, {
        'set-cookie': `mb_token=${AUTH_TOKEN}; HttpOnly; SameSite=Lax; Path=/`,
        location: '/admin',
      });
      res.end();
      return;
    }
    send(res, 401, loginPage('Contraseña incorrecta'), 'text/html; charset=utf-8');
    return;
  }
  if (pathname === '/logout') {
    res.writeHead(302, { 'set-cookie': 'mb_token=; Max-Age=0; Path=/', location: '/' });
    res.end();
    return;
  }
  // El panel público NO pide contraseña. La contraseña sirve solo para /admin.
  if (pathname === '/admin' && method === 'GET') {
    if (!isAuthed(req)) {
      send(res, 200, loginPage(), 'text/html; charset=utf-8');
      return;
    }
    send(res, 200, adminPage(), 'text/html; charset=utf-8');
    return;
  }

  if (pathname === '/api/stats' && method === 'GET') {
    if (!isAuthed(req)) {
      sendJson(res, 401, { ok: false, message: 'Solo admin' });
      return;
    }
    const items = await loadRegistry();
    const running = items.filter((item) => isRunning(item.id)).length;
    sendJson(res, 200, {
      total: items.length,
      running,
      stopped: items.length - running,
      instances: items.map((item) => ({
        id: item.id,
        name: item.name,
        displayName: item.displayName || item.name,
        phone: item.phone,
        running: isRunning(item.id),
      })),
    });
    return;
  }

  // Borrado masivo: SOLO admin. También lo usa el comando WhatsApp `dw borrar subbs`.
  if (pathname === '/api/admin/instances' && method === 'DELETE') {
    if (!isAuthed(req)) {
      sendJson(res, 401, { ok: false, message: 'Solo admin' });
      return;
    }
    const deleted = await deleteAllSubbots();
    sendJson(res, 200, { ok: true, deleted });
    return;
  }

  if (pathname === '/' && method === 'GET') {
    send(res, 200, dashboard(), 'text/html; charset=utf-8');
    return;
  }

  if (pathname === '/api/state' && method === 'GET') {
    const items = await loadRegistry();
    const state = await Promise.all(
      items.map(async (item) => ({ ...item, running: isRunning(item.id), code: await readCode(item.id) })),
    );
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/instances' && method === 'POST') {
    const body = await parseBody(req);
    const items = await loadRegistry();
    const item: InstanceConfig = {
      id: safeId(String(body.name ?? '')),
      name: String(body.name ?? 'Subbot').replace(/[\r\n]/g, ' ').trim().slice(0, 60) || 'Subbot',
      displayName: String(body.displayName ?? '')
        .replace(/[\r\n]/g, ' ')
        .trim()
        .slice(0, 60) || String(body.name ?? 'Subbot').slice(0, 60),
      phone: String(body.phone ?? '').replace(/[^\d]/g, ''),
      owner: String(body.owner ?? '').replace(/[^\d]/g, ''),
      proof: String(body.proof ?? '').replace(/[^\d]/g, ''),
      browserName: String(body.browserName ?? 'Safari').slice(0, 40) || 'Safari',
      // Código fijo opcional: solo 8 dígitos; si no, se genera uno automático al iniciar.
      pairingCode: /^\d{8}$/.test(String(body.pairingCode ?? '').replace(/[^\d]/g, ''))
        ? String(body.pairingCode).replace(/[^\d]/g, '')
        : undefined,
      prefix: String(body.prefix ?? '.spam').slice(0, 20) || '.spam',
      // Sesión SIEMPRE persistente: el servidor guarda auth_info/ en disco.
      ephemeral: false,
      createdAt: Date.now(),
    };
    if (items.some((x) => x.id === item.id)) item.id = `${item.id}-${Date.now().toString(36).slice(-4)}`;
    items.push(item);
    await fs.mkdir(path.join(instancesDir, item.id), { recursive: true });
    await fs.writeFile(path.join(instancesDir, item.id, '.env'), envFile(item), 'utf8');
    await saveRegistry(items);
    sendJson(res, 200, { ok: true, id: item.id });
    return;
  }

  const match = pathname.match(/^\/api\/instances\/([^/]+)(?:\/(start|stop|log))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const action = match[2];
    const items = await loadRegistry();
    const item = items.find((x) => x.id === id);

    if (method === 'DELETE' && !action) {
      if (!isAuthed(req)) {
        sendJson(res, 401, { ok: false, message: 'Solo admin puede borrar subbots' });
        return;
      }
      if (!item) {
        sendJson(res, 404, { ok: false, message: 'Subbot no encontrado' });
        return;
      }
      await deleteSubbot(id);
      await saveRegistry(items.filter((x) => x.id !== id));
      sendJson(res, 200, { ok: true });
      return;
    }
    if (!item) {
      sendJson(res, 404, { ok: false, message: 'Subbot no encontrado' });
      return;
    }
    if (method === 'POST' && action === 'start') {
      sendJson(res, 200, await startInstance(item));
      return;
    }
    if (method === 'POST' && action === 'stop') {
      sendJson(res, 200, stopInstance(id));
      return;
    }
    if (method === 'GET' && action === 'log') {
      const lines = Number(url.searchParams.get('lines') ?? 200);
      send(res, 200, runtime(id).logs.slice(-lines).join('\n'));
      return;
    }
  }

  send(res, 404, 'No encontrado');
}

await fs.mkdir(instancesDir, { recursive: true });
createServer((req, res) => {
  void route(req, res).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'error desconocido';
    send(res, 500, message);
  });
}).listen(PORT, () => {
  console.log(`✨ subbots-maxiklean en http://localhost:${PORT}`);
  console.log(`🌐 Panel público: / (sin contraseña)`);
  console.log(`🔑 Contraseña SOLO para /admin (estadísticas): ${WEB_PASSWORD}`);
  console.log(`💾 Sesión persistente en ${instancesDir}/<id>/auth_info`);
});
