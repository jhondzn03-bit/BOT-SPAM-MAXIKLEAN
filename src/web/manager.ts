import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import path from 'node:path';
import { config } from '../config';

/**
 * Panel web para múltiples subbots.
 * Cada subbot es un proceso independente con INSTANCE_ID propio, lo que significa
 * sesión (auth_info/), storage y .env separados dentro de instances/<id>/.
 */

interface InstanceConfig {
  id: string;
  name: string;
  phone: string;
  owner: string;
  proof: string;
  browserName: string;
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
    '# Generado por el panel web de 𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕',
    `BOT_PREFIX=${value(item.prefix || '.spam')}`,
    `BOT_PHONE_NUMBER=${value(item.phone)}`,
    `OWNER_NUMBER=${value(item.owner)}`,
    `PROOF_NUMBER=${value(item.proof)}`,
    `BOT_BROWSER_NAME=${value(item.browserName || 'Safari')}`,
    `EPHEMERAL_SESSION=${item.ephemeral ? 'true' : 'false'}`,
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
    return Array.isArray(parsed.instances) ? parsed.instances : [];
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
  <title>𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕 · Subbots</title>
  <style>body{background:#0d0b0a;color:#f5e6c8;font:15px system-ui;display:grid;place-items:center;min-height:100vh;margin:0}
  form{background:#1a1512;padding:28px;border:1px solid #8b5a2b;border-radius:14px;width:min(92vw,360px)}
  input,button{width:100%;box-sizing:border-box;padding:12px;margin-top:10px;border-radius:8px;border:1px solid #8b5a2b;background:#241c17;color:#fff}
  button{background:#b8823c;font-weight:bold;cursor:pointer}.err{color:#ff9b8a}</style></head>
  <body><form method="post" action="/login"><h2>✨ 𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕</h2>
  <p>Panel de subbots</p>${error ? `<p class="err">${esc(error)}</p>` : ''}
  <input type="password" name="password" placeholder="Contraseña" autofocus>
  <button type="submit">Entrar</button></form></body></html>`;
}

function dashboard(): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕 · Subbots</title>
  <style>
  :root{--bg:#0d0b0a;--card:#1a1512;--line:#8b5a2b;--gold:#e8c07d;--ok:#7bd88f;--bad:#ff9b8a}
  *{box-sizing:border-box}body{background:var(--bg);color:#f5e6c8;font:14px system-ui;margin:0;padding:24px}
  h1{color:var(--gold);margin:0 0 4px}small{color:#b9a88c}.wrap{max-width:1100px;margin:auto}
  .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;margin:16px 0}
  label{display:block;margin:10px 0 4px;color:#d9c29c}input{width:100%;padding:10px;border-radius:8px;border:1px solid var(--line);background:#241c17;color:#fff}
  button,.btn{padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:#b8823c;color:#fff;font-weight:bold;cursor:pointer;text-decoration:none;display:inline-block}
  button.danger{background:#7a2f2f}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}
  .item{background:#221a15;border:1px solid #6b4726;border-radius:12px;padding:16px}
  .item h3{margin:0 0 8px;color:var(--gold)}.on{color:var(--ok)}.off{color:var(--bad)}
  .code{font:700 26px monospace;letter-spacing:3px;color:#fff;background:#33251a;padding:10px;border-radius:8px;text-align:center;margin:10px 0}
  pre{white-space:pre-wrap;word-break:break-word;background:#100d0b;border-radius:8px;padding:10px;max-height:260px;overflow:auto;color:#d8c7a8}
  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}a{color:var(--gold)}
  </style></head><body><div class="wrap">
  <h1>✨ 𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕</h1><small>Panel de subbots · cada uno se conecta por su propio código</small>
  <div class="card"><h2>Nuevo subbot</h2><form id="create">
    <div class="row">
      <div><label>Nombre</label><input name="name" placeholder="Ej: Vendedor 1" required></div>
      <div><label>Número del bot (+ código país, sin +)</label><input name="phone" placeholder="13322284862" required></div>
      <div><label>Owner (sin +)</label><input name="owner" placeholder="50375638328" required></div>
      <div><label>Comprobante (opcional)</label><input name="proof" placeholder=" vacío = desactivado"></div>
      <div><label>Nombre del dispositivo</label><input name="browserName" value="Safari"></div>
    </div>
    <label><input type="checkbox" name="ephemeral" style="width:auto"> Sesión temporal (no guardar; pedirá código en cada arranque)</label>
    <button type="submit">Crear subbot</button>
  </form></div>
  <div class="card"><h2>Subbots</h2><div id="list" class="grid"></div></div>
  <p><a href="/logout">Salir</a></p>
  </div><script>
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(url, opts={}) { const r = await fetch(url, opts); return r.text(); }
  function render(items) {
    $('#list').innerHTML = items.length ? items.map(it => \`
      <div class="item">
        <h3>\${esc(it.name)} <small>(\${esc(it.id)})</small></h3>
        <div class="\${it.running ? 'on' : 'off'}">\${it.running ? '● EN LÍNEA' : '○ DETENIDO'}</div>
        <div><small>Bot:</small> \${esc(it.phone || '—')} · <small>Owner:</small> \${esc(it.owner || '—')}</div>
        \${it.code ? \`<div class="code">\${esc(it.code.replace('-',''))}</div><small>Código para WhatsApp → Dispositivos vinculados → Vincular con número de teléfono</small>\` : '<p><small>Sin código aún. Inicia el subbot y espera unos segundos.</small></p>'}
        <div class="actions">
          \${it.running ? '' : '<button onclick="act(\\''+it.id+'\\',\\'start\\')">Iniciar</button>'}
          \${it.running ? '<button onclick="act(\\''+it.id+'\\',\\'stop\\')">Detener</button>' : ''}
          <button onclick="verLog(\${JSON.stringify(it.id)})">Ver log</button>
          <button class="danger" onclick="borrar(\${JSON.stringify(it.id)})">Borrar</button>
        </div>
        <pre id="log-\${esc(it.id)}" style="display:none"></pre>
      </div>\`).join('') : '<p>No hay subbots todavía.</p>';
  }
  async function refresh() { render(await (await fetch('/api/state')).json()); }
  async function act(id, action) { await api('/api/instances/'+encodeURIComponent(id)+'/'+action, {method:'POST'}); refresh(); }
  async function borrar(id) { if(!confirm('¿Borrar este subbot y su sesión?')) return; await api('/api/instances/'+encodeURIComponent(id), {method:'DELETE'}); refresh(); }
  async function verLog(id) { const el = document.getElementById('log-'+id); if(!el) return; if(el.style.display==='none'){ el.textContent = await api('/api/instances/'+encodeURIComponent(id)+'/log'); el.style.display='block'; } else el.style.display='none'; }
  $('#create').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await api('/api/instances', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({
      name: f.get('name'), phone: f.get('phone'), owner: f.get('owner'), proof: f.get('proof'),
      browserName: f.get('browserName'), ephemeral: f.get('ephemeral') === 'on'
    })});
    e.target.reset(); refresh();
  });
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
        location: '/',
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
  if (!isAuthed(req)) {
    send(res, 200, loginPage(), 'text/html; charset=utf-8');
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
      name: String(body.name ?? 'Subbot').slice(0, 60),
      phone: String(body.phone ?? '').replace(/[^\d]/g, ''),
      owner: String(body.owner ?? '').replace(/[^\d]/g, ''),
      proof: String(body.proof ?? '').replace(/[^\d]/g, ''),
      browserName: String(body.browserName ?? 'Safari').slice(0, 40) || 'Safari',
      prefix: String(body.prefix ?? '.spam').slice(0, 20) || '.spam',
      ephemeral: ['true', 'on', '1'].includes(String(body.ephemeral ?? '').toLowerCase()),
      createdAt: Date.now(),
    };
    if (items.some((x) => x.id === item.id)) item.id = `${item.id}-${Date.now().toString(36).slice(-4)}`;
    items.push(item);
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
      stopInstance(id);
      await fs.rm(path.join(instancesDir, id), { recursive: true, force: true });
      await saveRegistry(items.filter((x) => x.id !== id));
      runtimes.delete(id);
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
  console.log(`✨ 𝐌𝐚𝐱𝐢𝐊𝐥𝐞𝐚𝐧/𝟏𝟕𝟕 panel de subbots en http://localhost:${PORT}`);
  console.log(`🔑 Contraseña web: ${WEB_PASSWORD}`);
  console.log(`📁 Instancias: ${instancesDir}`);
});
