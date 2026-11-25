import type { WASocket } from '@whiskeysockets/baileys';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';
import { store } from '../storage/Store';
import type { Campaign } from '../types';
import { formatDate } from '../utils/helpers';
import { logger } from '../utils/logger';
import { buildProofImage } from '../utils/proofImage';
import type { BroadcastResult } from './BroadcastService';

/**
 * Envía una imagen tipo captura con la evidencia de los grupos alcanzados.
 * SOLO al número configurado en PROOF_NUMBER (nunca a los grupos).
 */
export async function sendProof(sock: WASocket, campaign: Campaign, result: BroadcastResult): Promise<void> {
  if (result.sent <= 0 || !config.proofNumber) return;
  try {
    const lines = [
      `CAMPAÑA: ${campaign.name}`,
      `ID: ${campaign.id}`,
      `FECHA: ${formatDate(Date.now())}`,
      `ENVIADOS: ${result.sent} GRUPOS`,
      `FALLIDOS: ${result.failed} / OMITIDOS: ${result.skipped.length}`,
      '',
      'GRUPOS:',
      ...result.sentGroups.map((g, i) => `${String(i + 1).padStart(2, '0')}. ${g.name}`),
    ];
    const image = buildProofImage('COMPROBANTE DE ENVIO', lines, [3]);
    const jid = `${config.proofNumber}@s.whatsapp.net`;
    await sock.sendMessage(jid, { image, caption: `✨ Evidencia: ${result.sent} mensajes enviados` });
    logger.info({ jid, sent: result.sent }, 'Comprobante enviado al número configurado');
  } catch (err) {
    logger.warn({ err }, 'No se pudo enviar el comprobante');
  }
}

/** Genera un comprobante usando ÚNICAMENTE datos reales ya persistidos. */
export async function sendStoredProof(sock: WASocket, campaign?: Campaign): Promise<number> {
  if (!config.proofNumber) return 0;
  const target =
    campaign ??
    store
      .listCampaigns()
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  if (!target) return 0;

  const sentGroups = store
    .listGroups()
    .filter((g) => store.lastDelivery(target.id, g.id))
    .map((g) => ({ id: g.id, name: g.name || g.subject || g.id }));
  if (!sentGroups.length) return 0;

  const result: BroadcastResult = { sent: sentGroups.length, failed: 0, skipped: [], sentGroups };
  await sendProof(sock, target, result);
  return result.sent;
}

/** Envía un comprobante único al arrancar si existe el archivo bandera. */
export async function sendStartupProofIfRequested(sock: WASocket): Promise<void> {
  const flag = path.join(config.root, 'enviar-comprobante.flag');
  try {
    await fs.access(flag);
  } catch {
    return;
  }
  try {
    const sent = await sendStoredProof(sock);
    logger.info({ sent }, 'Comprobante de arranque enviado');
  } catch (err) {
    logger.warn({ err }, 'No se pudo enviar el comprobante de arranque');
  } finally {
    await fs.rm(flag, { force: true }).catch(() => undefined);
  }
}
