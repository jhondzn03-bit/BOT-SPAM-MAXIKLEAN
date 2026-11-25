import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';
import { THEME } from '../config/theme';
import type { Command } from '../types';

const E = THEME.emoji;

/**
 * Muestra el código de vinculación de 8 dígitos de ESTA instancia.
 * Funciona como `.spam code` o directamente `.code`.
 */
export const codeCommands: Command[] = [
  {
    name: 'code',
    aliases: ['codigo', 'código', 'pairing'],
    category: 'general',
    description: 'Mostrar el código de vinculación de 8 dígitos (solo owner)',
    usage: '.code',
    ownerOnly: true,
    run: async (ctx) => {
      let code: string | undefined = config.pairingCode;

      if (!code) {
        try {
          const text = await fs.readFile(path.join(config.root, 'codigo-vinculacion.txt'), 'utf8');
          const match = text.match(/\b(\d{8}|[0-9a-z]{4}-[0-9a-z]{4})\b/i);
          if (match) code = match[1].replace(/[^0-9a-z]/gi, '').toUpperCase();
        } catch {
          /* todavía no hay código generado */
        }
      }

      if (!code) {
        await ctx.reply(
          `${E.warn} Todavía no hay código. Inicia el bot y espera unos segundos a que se genere.`,
        );
        return;
      }

      await ctx.reply(
        `${E.lock} Código de vinculación: \`${code}\`\n\n` +
          `WhatsApp → ⋮ → Dispositivos vinculados → Vincular con número de teléfono.\n` +
          `Escribe los 8 dígitos sin guion.`,
      );
    },
  },
];
