import { config } from '../config';
import { THEME, toBold } from '../config/theme';
import type { Command } from '../types';
import { customCommands } from '../services/CustomCommandService';
import { digits } from '../utils/helpers';
import { allCommands, findCommand } from './index';

const E = THEME.emoji;

/** Duración legible: 2d 3h 4m 5s. */
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  const parts = [d ? `${d}d` : '', h ? `${h}h` : '', m ? `${m}m` : '', `${s}s`];
  return parts.filter(Boolean).join(' ');
}

/** Comandos de utilidad: ping, uptime, id, version, comandos y comando. */
export const extraCommands: Command[] = [
  {
    name: 'ping',
    aliases: ['latencia', 'pong'],
    category: 'general',
    description: 'Medir la velocidad de respuesta del bot',
    usage: '.spam ping',
    run: async (ctx) => {
      const sentAt = Number(ctx.msg.messageTimestamp ?? 0) * 1000;
      const latency = sentAt ? Date.now() - sentAt : 0;
      await ctx.react(E.check);
      await ctx.reply(
        `${E.sparkle} *PONG*\n\n` +
          `${E.chart} Latencia: *${latency || '< 1000'} ms*\n` +
          `${E.gear} Activo hace: ${formatDuration(process.uptime() * 1000)}`,
      );
    },
  },
  {
    name: 'uptime',
    aliases: ['activo', 'encendido'],
    category: 'general',
    description: 'Ver cuánto tiempo lleva encendido el bot',
    usage: '.spam uptime',
    run: async (ctx) => {
      await ctx.reply(
        `${E.chart} ${toBold('TIEMPO ACTIVO')}\n\n` +
          `${E.brand} ${config.displayName}\n` +
          `${E.gear} Encendido hace: *${formatDuration(process.uptime() * 1000)}*\n` +
          `${E.pin} Instancia: \`${config.instanceId}\``,
      );
    },
  },
  {
    name: 'id',
    aliases: ['miid', 'numero', 'quien'],
    category: 'general',
    description: 'Mostrar tu número, el chat actual y si eres owner',
    usage: '.spam id',
    run: async (ctx) => {
      await ctx.reply(
        `${E.pin} ${toBold('TUS DATOS')}\n\n` +
          `${E.mail} Tu número: \`${digits(ctx.sender) || 'desconocido'}\`\n` +
          `${E.gear} Chat actual: \`${ctx.jid}\`\n` +
          `${E.lock} Owner: ${ctx.isOwner ? 'Sí' : 'No'}`,
      );
    },
  },
  {
    name: 'version',
    aliases: ['ver', 'acerca'],
    category: 'general',
    description: 'Ver la versión del bot y del entorno',
    usage: '.spam version',
    run: async (ctx) => {
      await ctx.reply(
        `${E.brand} ${toBold('INFORMACIÓN')}\n\n` +
          `${E.sparkle} Bot: ${config.displayName}\n` +
          `${E.pin} Versión: ${THEME.version}\n` +
          `${E.gear} Prefijo: \`${config.prefix}\`\n` +
          `${E.chart} Comandos: ${allCommands().length}\n` +
          `${E.save} Node: ${process.version} · ${process.platform}`,
      );
    },
  },
  {
    name: 'comandos',
    aliases: ['total', 'cuantos-comandos'],
    category: 'general',
    description: 'Contar los comandos disponibles por categoría',
    usage: '.spam comandos',
    run: async (ctx) => {
      await customCommands.load();
      const all = allCommands();
      const count = (category: string) => all.filter((c) => c.category === category).length;
      const ownerOnly = all.filter((c) => c.ownerOnly).length;
      await ctx.reply(
        `${E.chart} ${toBold('COMANDOS DISPONIBLES')}\n\n` +
          `${E.pin} Total: *${all.length}*\n` +
          `▸ destinos: ${count('destinos')}\n` +
          `▸ anuncios: ${count('anuncios')}\n` +
          `▸ general: ${count('general')}\n` +
          `${E.lock} Solo owner: ${ownerOnly}\n` +
          `${E.sparkle} Propios: ${customCommands.list().length}\n\n` +
          `▸ \`${config.prefix} comando <nombre>\` para ver el detalle`,
      );
    },
  },
  {
    name: 'comando',
    aliases: ['cmd', 'detalle'],
    category: 'general',
    description: 'Ver el detalle de un comando (uso, alias, categoría)',
    usage: '.spam comando <nombre>',
    minArgs: 1,
    run: async (ctx) => {
      const found = findCommand(ctx.args[0]);
      if (!found) {
        return ctx.reply(`${E.cross} No existe el comando \`${ctx.args[0]}\`.`);
      }
      await ctx.reply(
        `${E.gear} ${toBold(found.name.toUpperCase())}\n\n` +
          `${E.mail} ${found.description}\n` +
          `${E.pin} Uso: \`${found.usage}\`\n` +
          `▸ Categoría: ${found.category}\n` +
          `▸ Alias: ${found.aliases?.length ? found.aliases.join(', ') : 'ninguno'}\n` +
          `${E.lock} Solo owner: ${found.ownerOnly ? 'Sí' : 'No'}`,
      );
    },
  },
];
