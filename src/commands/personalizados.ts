import { config } from '../config';
import { THEME, toBold } from '../config/theme';
import { customCommands, normalizeName } from '../services/CustomCommandService';
import type { Command } from '../types';
import { findCommand } from './index';

const E = THEME.emoji;
const P = config.prefix;
const NAME_RE = /^[a-z0-9][a-z0-9_-]{1,23}$/;

const HELP = [
  `${E.gear} ${toBold('CREAR UN COMANDO PROPIO')}`,
  '',
  `${E.pin} Forma rápida (una sola línea):`,
  `\`${P} agregar hola | Hola, ¿cómo estás? 👋\``,
  '',
  `${E.pin} Forma completa (un mensaje con varios campos):`,
  '```',
  `${P} agregar`,
  'nombre: saludar',
  'alias: hola, hi',
  'descripcion: Saluda al usuario',
  'solo-owner: no',
  'respuesta:',
  '¡Hola {nombre}! 👋 Escribiste: {texto}',
  '```',
  '',
  `${E.sparkle} Variables: {nombre} {numero} {grupo} {texto} {hora} {fecha}`,
  `▸ Usa \\n para un salto de línea`,
  `▸ \`${P} comandos-propios\` para verlos`,
  `▸ \`${P} quitar-comando <nombre>\` para borrar uno`,
].join('\n');

/** Convierte "si/no" a booleano. */
function parseBool(value: string | undefined): boolean {
  return ['si', 'sí', 'true', '1', 'on'].includes((value ?? '').trim().toLowerCase());
}

/** Lee un bloque con líneas "campo: valor" y texto libre en "respuesta:". */
function parseBlock(text: string): {
  name?: string;
  aliases?: string[];
  description?: string;
  ownerOnly?: boolean;
  response?: string;
} | null {
  const lines = text.split(/\r?\n/);
  const out: Record<string, string> = {};
  let key: string | null = null;

  for (const line of lines) {
    const match = line.match(/^\s*(nombre|name|alias|descripcion|descripción|solo-owner|owner|respuesta|texto)\s*:\s*(.*)$/i);
    if (match) {
      key = match[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      out[key] = match[2];
      continue;
    }
    if (key) out[key] = out[key] ? `${out[key]}\n${line}` : line;
  }

  if (!out.nombre) return null;
  return {
    name: out.nombre.trim(),
    aliases: out.alias ? out.alias.split(/[,;]/).map((a) => a.trim()).filter(Boolean) : [],
    description: out.descripcion?.trim(),
    ownerOnly: parseBool(out['solo-owner'] ?? out.owner),
    response: (out.respuesta ?? out.texto ?? '').replace(/\\n/g, '\n').trim(),
  };
}

function saveCommand(
  input: { name: string; aliases?: string[]; description?: string; ownerOnly?: boolean; response: string },
  actor: string,
): { ok: boolean; message: string } {
  const name = normalizeName(input.name);
  if (!NAME_RE.test(name)) {
    return { ok: false, message: `Nombre inválido. Usa 2 a 24 letras, números, - o _ (sin espacios).` };
  }
  if (findCommand(name)) {
    return { ok: false, message: `\`${name}\` ya es un comando del bot. Elige otro nombre.` };
  }
  if (input.aliases?.some((a) => findCommand(a))) {
    return { ok: false, message: 'Uno de los alias ya es un comando del bot. Elige otro.' };
  }
  if (!input.response.trim()) {
    return { ok: false, message: 'La respuesta está vacía. Agrega el texto que debe enviar el bot.' };
  }
  const existed = customCommands.add({ ...input, name, creator: actor });
  return {
    ok: true,
    message: existed
      ? `${E.check} Comando \`${P} ${name}\` actualizado.`
      : `${E.check} Comando \`${P} ${name}\` creado.`,
  };
}

function listText(): string {
  const all = customCommands.list();
  if (!all.length) {
    return `${E.warn} Todavía no tienes comandos propios.\n\n▸ Crea uno con \`${P} agregar\``;
  }
  return [
    `${E.gear} ${toBold('TUS COMANDOS')} (${all.length})`,
    '',
    ...all.map((c) => `▸ \`${P} ${c.name}\`${c.ownerOnly ? ' 🔐' : ''} — ${c.description}`),
  ].join('\n');
}

/** Comandos para crear, listar y borrar comandos propios desde WhatsApp. */
export const customCommandCommands: Command[] = [
  {
    name: 'agregar',
    aliases: ['add', 'crear-comando', 'nuevo-comando'],
    category: 'general',
    description: 'Crear un comando propio pegando su contenido (solo owner)',
    usage: `${P} agregar <nombre> | <respuesta>`,
    ownerOnly: true,
    run: async (ctx) => {
      await customCommands.load();
      const raw = ctx.fullArgs.trim();
      if (!raw) return ctx.reply(HELP);

      // Formato con campos: nombre: ... respuesta: ...
      if (/^\s*(nombre|name)\s*:/im.test(raw)) {
        const block = parseBlock(raw);
        if (!block?.name) return ctx.reply(`${E.warn} Falta la línea \`nombre:\`.`);
        const result = saveCommand(
          {
            name: block.name,
            aliases: block.aliases,
            description: block.description,
            ownerOnly: block.ownerOnly,
            response: block.response ?? '',
          },
          ctx.sender,
        );
        await ctx.react(result.ok ? E.check : E.cross);
        return ctx.reply(result.message);
      }

      // Formato rápido: nombre | respuesta
      const parts = raw.split('|');
      if (parts.length < 2) {
        return ctx.reply(
          `${E.warn} Falta la respuesta.\n\n▸ \`${P} agregar hola | Hola, ¿cómo estás?\`\n\n${HELP}`,
        );
      }
      const result = saveCommand(
        {
          name: parts[0],
          response: parts.slice(1).join('|').replace(/\\n/g, '\n').trim(),
        },
        ctx.sender,
      );
      await ctx.react(result.ok ? E.check : E.cross);
      return ctx.reply(result.message);
    },
  },
  {
    name: 'comandos-propios',
    aliases: ['mis-comandos', 'custom', 'propios'],
    category: 'general',
    description: 'Listar tus comandos propios',
    usage: `${P} comandos-propios`,
    run: async (ctx) => {
      await customCommands.load();
      await ctx.reply(listText());
    },
  },
  {
    name: 'quitar-comando',
    aliases: ['borrar-comando', 'del-comando'],
    category: 'general',
    description: 'Borrar un comando propio (solo owner)',
    usage: `${P} quitar-comando <nombre>`,
    ownerOnly: true,
    minArgs: 1,
    run: async (ctx) => {
      await customCommands.load();
      const command = customCommands.find(ctx.args[0]);
      if (!command) return ctx.reply(`${E.cross} No existe el comando \`${ctx.args[0]}\`.`);
      customCommands.remove(command.name);
      await ctx.react(E.check);
      await ctx.reply(`${E.check} Comando \`${P} ${command.name}\` borrado.`);
    },
  },
];
