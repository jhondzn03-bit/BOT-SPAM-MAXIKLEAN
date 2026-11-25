import { createHash } from 'node:crypto';
// Carga el .env del bot para obtener WEB_PASSWORD y WEB_MANAGER_URL.
import '../config';

/** Cliente para llamar al panel web desde un comando de WhatsApp. */

function managerUrl(): string {
  return process.env.WEB_MANAGER_URL?.trim().replace(/\/$/, '') || 'http://127.0.0.1:3000';
}

/** El panel acepta como cookie el SHA-256 de WEB_PASSWORD. */
function adminCookie(): string | undefined {
  const password = process.env.WEB_PASSWORD?.trim();
  return password ? createHash('sha256').update(password).digest('hex') : undefined;
}

export interface BorradoResult {
  ok: boolean;
  deleted: number;
  message: string;
}

/** Borra TODOS los subbots (procesos, sesión, storage y registro). */
export async function borrarSubbots(): Promise<BorradoResult> {
  const token = adminCookie();
  if (!token) {
    return {
      ok: false,
      deleted: 0,
      message: 'Falta WEB_PASSWORD en el .env del bot para autorizar el borrado.',
    };
  }

  try {
    const response = await fetch(`${managerUrl()}/api/admin/instances`, {
      method: 'DELETE',
      headers: { cookie: `mb_token=${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401) {
      return { ok: false, deleted: 0, message: 'WEB_PASSWORD no coincide con la del panel.' };
    }
    if (!response.ok) {
      return { ok: false, deleted: 0, message: `El panel respondió HTTP ${response.status}.` };
    }
    const data = (await response.json()) as { deleted?: number };
    return { ok: true, deleted: data.deleted ?? 0, message: 'Subbots borrados.' };
  } catch (err) {
    return {
      ok: false,
      deleted: 0,
      message: `No se pudo contactar ${managerUrl()}: ${err instanceof Error ? err.message : 'error desconocido'}`,
    };
  }
}
