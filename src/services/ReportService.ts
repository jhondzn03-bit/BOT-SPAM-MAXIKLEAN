import type { WAMessage, WASocket } from '@whiskeysockets/baileys';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';
import type { Report } from '../types';
import { formatDate, shortId } from '../utils/helpers';
import { logger } from '../utils/logger';
import { saveMedia } from './MediaService';

/**
 * Denuncias hechas por USUARIOS, guardadas una a una en storage/reportes.json.
 * No envía nada a WhatsApp salvo la notificación interna única al owner.
 */

const reportsFile = path.join(config.paths.dataDir, 'reportes.json');
const evidenceDir = path.join(config.paths.dataDir, 'reportes-evidencias');
const DUPLICATE_WINDOW_MS = 10 * 60_000;

/** Serializa lectura/escritura para no perder denuncias simultáneas. */
let queue: Promise<unknown> = Promise.resolve();

interface NewReport {
  number: string;
  motive: string;
  reporter: string;
  reporterPhone: string;
  evidencePath?: string;
}

export interface CreateReportResult {
  report: Report;
  duplicate: boolean;
}

async function readAll(): Promise<Report[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(reportsFile, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as Report[]) : [];
  } catch {
    return [];
  }
}

async function persist(items: Report[]): Promise<void> {
  await fs.mkdir(config.paths.dataDir, { recursive: true });
  const tmp = `${reportsFile}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2), 'utf8');
  await fs.rename(tmp, reportsFile);
}

/** Misma persona, mismo número y mismo motivo en los últimos 10 minutos. */
export function findDuplicate(
  items: Report[],
  number: string,
  motive: string,
  reporterPhone: string,
): Report | undefined {
  const normalized = motive.toLowerCase().replace(/\s+/g, ' ').trim();
  return items.find(
    (r) =>
      r.reporterPhone === reporterPhone &&
      r.number === number &&
      r.motive.toLowerCase().replace(/\s+/g, ' ').trim() === normalized &&
      Math.abs(Date.now() - r.timestamp) < DUPLICATE_WINDOW_MS,
  );
}

async function create(input: NewReport): Promise<CreateReportResult> {
  const items = await readAll();
  const duplicate = findDuplicate(items, input.number, input.motive, input.reporterPhone);
  if (duplicate) return { report: duplicate, duplicate: true };

  const now = Date.now();
  const report: Report = {
    id: shortId('rep_'),
    number: input.number,
    motive: input.motive,
    reporter: input.reporter,
    reporterPhone: input.reporterPhone,
    timestamp: now,
    dateTime: new Date(now).toISOString(),
    ...(input.evidencePath ? { evidencePath: input.evidencePath } : {}),
  };
  items.unshift(report);
  await persist(items);
  return { report, duplicate: false };
}

export function createReport(input: NewReport): Promise<CreateReportResult> {
  const next = queue.then(() => create(input));
  queue = next.catch(() => undefined);
  return next;
}

export async function listReports(): Promise<Report[]> {
  return (await readAll()).sort((a, b) => b.timestamp - a.timestamp);
}

/** Guarda la imagen respondida como evidencia local del reporte. */
export async function saveEvidence(sock: WASocket, msg: WAMessage): Promise<string> {
  await fs.mkdir(evidenceDir, { recursive: true });
  const saved = await saveMedia(msg, sock);
  const extension = path.extname(saved.mediaPath) || '.jpg';
  const dest = path.join(evidenceDir, `${shortId('ev_')}${extension}`);
  await fs.copyFile(saved.mediaPath, dest);
  await fs.rm(saved.mediaPath, { force: true }).catch(() => undefined);
  return dest;
}

/**
 * Notifica UNA sola vez al owner (o al número de comprobante si no hay owner).
 * Es un aviso interno; nunca se reporta al número denunciado ni a WhatsApp.
 */
export async function notifyOwner(sock: WASocket, report: Report): Promise<boolean> {
  const target = config.ownerNumber || config.proofNumber;
  if (!target) return false;

  const lines = [
    `🚨 NUEVO REPORTE #${report.id}`,
    `📅 ${formatDate(report.timestamp)}`,
    `📞 Número denunciado: ${report.number}`,
    `📝 Motivo: ${report.motive}`,
    `👤 Reportó: ${report.reporterPhone}`,
    report.evidencePath ? '📎 Evidencia adjunta' : '📎 Sin evidencia adjunta',
  ].join('\n');

  try {
    await sock.sendMessage(`${target}@s.whatsapp.net`,
      report.evidencePath
        ? { image: { url: report.evidencePath }, caption: lines }
        : { text: lines });
    return true;
  } catch (err) {
    logger.warn({ err, reportId: report.id }, 'No se pudo notificar el reporte al owner');
    return false;
  }
}
