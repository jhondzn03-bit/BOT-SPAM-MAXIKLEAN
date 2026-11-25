import { THEME } from '../config/theme';
import type { Command } from '../types';
import { borrarSubbots } from '../web/adminClient';

const E = THEME.emoji;

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Borra todos los subbots. Solo el owner.
 * Formas aceptadas: `dw borrar subbs` (sin prefijo) y `.spam dw borrar subbs`.
 */
export const adminCommands: Command[] = [
  {
    name: 'dw',
    aliases: ['borrar', 'borrarsubbs', 'borrar-subbs'],
    category: 'general',
    description: 'Borrar TODOS los subbots (solo propietario)',
    usage: '.spam dw borrar subbs',
    ownerOnly: true,
    minArgs: 2,
    run: async (ctx) => {
      const phrase = normalize(ctx.fullArgs).replace(/^dw\s+/, '');
      if (!/^(borrar\s+(subbs?|subbots?|todos\s+los\s+subbots?)|subbs?|subbots?)$/.test(phrase)) {
        await ctx.reply(`${E.warn} Uso: \`${ctx.usageHint}\``);
        return;
      }

      await ctx.react('⏳');
      const result = await borrarSubbots();
      if (!result.ok) {
        await ctx.react(E.cross);
        await ctx.reply(`${E.cross} No se pudo borrar: ${result.message}`);
        return;
      }
      await ctx.react(E.check);
      await ctx.reply(
        `${E.check} Borrados *${result.deleted}* subbot${result.deleted === 1 ? '' : 's'} ` +
          `(procesos, sesiones y registros).`,
      );
    },
  },
];
