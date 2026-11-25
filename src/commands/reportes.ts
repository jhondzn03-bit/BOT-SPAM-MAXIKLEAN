import { THEME } from '../config/theme';
import { detectMediaType } from '../services/MediaService';
import {
  createReport,
  findDuplicate,
  listReports,
  notifyOwner,
  saveEvidence,
} from '../services/ReportService';
import type { Command } from '../types';
import { digits, timeAgo } from '../utils/helpers';
import { reportsMenu } from '../ui/menus';
import { logger } from '../utils/logger';
import fs from 'node:fs/promises';

const E = THEME.emoji;
const MAX_MOTIVE = 300;

/** Número con código de país: 10 a 15 dígitos, sin letras ni espacios internos. */
function validNumber(raw: string | undefined): string | undefined {
  const value = digits(raw ?? '');
  return /^\d{10,15}$/.test(value) ? value : undefined;
}

export const reportesCommands: Command[] = [
  {
    name: 'reportar',
    aliases: ['denunciar', 'report'],
    category: 'general',
    description: 'Registrar una denuncia de un número con motivo y evidencia opcional',
    usage: '.spam reportar <numero con codigo de pais> <motivo>  (responde a una imagen para adjuntarla)',
    minArgs: 2,
    run: async (ctx) => {
      const number = validNumber(ctx.args[0]);
      if (!number) {
        await ctx.reply(
          `${E.warn} Debes escribir un número válido con código de país.\n\n` +
            `▸ Uso: \`${ctx.usageHint}\`\nEjemplo: \`.spam reportar 50312345678 estafa\``,
        );
        return;
      }

      const motive = ctx.args.slice(1).join(' ').replace(/\s+/g, ' ').trim();
      if (motive.length < 3) {
        await ctx.reply(`${E.warn} El motivo no puede estar vacío. Escribe al menos 3 caracteres.`);
        return;
      }
      if (motive.length > MAX_MOTIVE) {
        await ctx.reply(`${E.warn} El motivo es demasiado largo (máximo ${MAX_MOTIVE} caracteres).`);
        return;
      }

      const reporterPhone = digits(ctx.sender);
      const previous = await listReports();
      const repeated = findDuplicate(previous, number, motive, reporterPhone);
      if (repeated) {
        await ctx.reply(
          `${E.warn} Ya registraste esta misma denuncia ${timeAgo(repeated.timestamp)} ` +
            `(ID \`${repeated.id}\`). No se guardó de nuevo.`,
        );
        return;
      }

      let evidencePath: string | undefined;
      if (ctx.quoted && detectMediaType(ctx.quoted) === 'imagen') {
        try {
          evidencePath = await saveEvidence(ctx.sock, ctx.quoted);
        } catch (err) {
          logger.warn({ err }, 'No se pudo guardar la evidencia del reporte');
          await ctx.reply(`${E.warn} No pude guardar la imagen; continúo sin evidencia.`);
        }
      }

      let result;
      try {
        result = await createReport({ number, motive, reporter: ctx.sender, reporterPhone, evidencePath });
      } catch (err) {
        if (evidencePath) await fs.rm(evidencePath, { force: true }).catch(() => undefined);
        logger.error({ err }, 'No se pudo guardar el reporte');
        await ctx.reply(`${E.cross} No se pudo guardar la denuncia. Intenta de nuevo.`);
        return;
      }

      if (result.duplicate) {
        if (evidencePath) await fs.rm(evidencePath, { force: true }).catch(() => undefined);
        await ctx.reply(`${E.warn} Denuncia duplicada detectada (ID \`${result.report.id}\`). No se guardó de nuevo.`);
        return;
      }

      const notified = await notifyOwner(ctx.sock, result.report);
      await ctx.reply(
        `${E.check} Denuncia *${result.report.id}* guardada.\n` +
          `▸ Número: ${number}\n` +
          `▸ Motivo: ${motive}\n` +
          `▸ Evidencia: ${evidencePath ? 'sí' : 'no'}\n` +
          `▸ Owner notificado: ${notified ? 'sí (1 mensaje)' : 'no se pudo enviar'}\n\n` +
          `${E.lock} No se reporta al número ni a WhatsApp; solo queda registrado.`,
      );
    },
  },
  {
    name: 'reportes',
    aliases: ['denuncias'],
    category: 'general',
    description: 'Consultar denuncias guardadas (solo propietario)',
    usage: '.spam reportes [numero|id]',
    ownerOnly: true,
    run: async (ctx) => {
      const all = await listReports();
      if (!all.length) {
        await ctx.reply(`${E.warn} No hay denuncias guardadas todavía.`);
        return;
      }

      const query = ctx.args[0]?.trim();
      if (!query) {
        await ctx.reply(reportsMenu(all.slice(0, 10), all.length));
        return;
      }

      const byId = all.find((r) => r.id.toLowerCase() === query.toLowerCase());
      const byNumber = byId ? [byId] : all.filter((r) => r.number === digits(query));
      if (!byNumber.length) {
        await ctx.reply(`${E.warn} No encontré denuncias para \`${query}\`.`);
        return;
      }
      await ctx.reply(reportsMenu(byNumber, byNumber.length));
    },
  },
];
