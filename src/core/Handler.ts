import type { WAMessage, WASocket } from '@whiskeysockets/baileys';
import { findCommand } from '../commands';
import { config } from '../config';
import { THEME, fromBold } from '../config/theme';
import { customCommands, renderCustom } from '../services/CustomCommandService';
import { store } from '../storage/Store';
import type { CommandContext } from '../types';
import { digits, messageText, senderJid } from '../utils/helpers';
import { globalLimiter } from '../utils/rateLimiter';
import { logger } from '../utils/logger';

const E = THEME.emoji;

export class Handler {
  constructor(private readonly sock: WASocket) {}

  async handle(msg: WAMessage): Promise<void> {
    if (msg.key.fromMe) return;
    const rawText = messageText(msg).trim();
    if (!rawText) return;

    // Normaliza SOLO prefijo + comando para aceptar la tipografía del menú.
    // El resto del mensaje se conserva exactamente como fue escrito (anuncios,
    // saltos de línea, espacios), igual que en Capibara.
    const chars = [...rawText];
    const head = fromBold(rawText);
    const jid = senderJid(msg);
    if (!jid) return;

    // Baileys deja `participant` vacío en chats privados (LID); con `??` se
    // conservaba '' y el owner parecía "desconocido". `||` cae al remoteJid.
    const sender = msg.key.participant || msg.key.remoteJid || jid;
    const isOwner = this.isOwner(sender);

    // El owner puede borrar los subbots escribiendo `dw borrar subbs` sin prefijo.
    const normalizedHead = head.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const bareDw = /^dw\s+borrar\s+subbs?$/.test(normalizedHead);
    const bareCode = /^\.(code|codigo)$/.test(normalizedHead);
    if (!head.startsWith(config.prefix) && !((bareDw || bareCode) && isOwner)) return;

    // Límite global por usuario (10 comandos por minuto).
    if (!globalLimiter.check(`cmd:${sender}`, 10, 60_000)) {
      await this.react(msg, E.warn);
      return;
    }

    let rawCommand: string;
    let rawArgs: string;
    if (bareDw) {
      rawCommand = 'dw';
      rawArgs = chars.slice(2).join('').trim();
    } else if (bareCode) {
      rawCommand = 'code';
      rawArgs = '';
    } else {
      const prefixLen = [...config.prefix].length;
      const parsed = head.slice(prefixLen).match(/^(\s*)(\S+)(\s?)([\s\S]*)$/);
      rawCommand = (parsed?.[2] ?? '').toLowerCase();
      const consumed = parsed
        ? [...parsed[1]].length + [...parsed[2]].length + parsed[3].length
        : 0;
      rawArgs = chars.slice(prefixLen + consumed).join('');
    }
    const parts = rawArgs.trim().split(/\s+/).filter(Boolean);
    const command = rawCommand ? findCommand(rawCommand) : findCommand('menu');

    // Comandos creados desde WhatsApp (`.spam agregar`).
    if (!command && rawCommand) {
      await customCommands.load();
      const custom = customCommands.find(rawCommand);
      if (custom) {
        if (custom.ownerOnly && !isOwner) {
          await this.reply(msg, `${E.lock} Este comando es solo para el propietario.`);
          return;
        }
        const now = new Date();
        await this.reply(
          msg,
          renderCustom(custom.response, {
            nombre: msg.pushName || digits(sender) || 'amigo',
            numero: digits(sender),
            grupo: jid,
            texto: rawArgs.trim(),
            hora: now.toLocaleTimeString('es-MX'),
            fecha: now.toLocaleDateString('es-MX'),
          }),
        );
        return;
      }
    }

    if (!command) {
      await this.reply(msg, `${E.warn} Comando desconocido: *${rawCommand}*\n\n▸ Usa \`${config.prefix} ayuda\` para ver los comandos.`);
      return;
    }

    if (command.ownerOnly && !isOwner) {
      await this.reply(
        msg,
        `${E.lock} Este comando es solo para el propietario. ` +
          `Tu número: ${digits(sender) || 'desconocido'}.`,
      );
      return;
    }

    if (command.minArgs && parts.length < command.minArgs) {
      await this.reply(msg, `${E.warn} Faltan argumentos.\n\n▸ Uso: \`${command.usage}\``);
      return;
    }

    const ctx: CommandContext = {
      sock: this.sock,
      msg,
      jid,
      sender,
      args: parts,
      fullArgs: rawArgs,
      command: command.name,
      isOwner,
      usageHint: command.usage,
      quoted: msg.message?.extendedTextMessage?.contextInfo?.quotedMessage
        ? ({
            key: {
              remoteJid: jid,
              participant: sender,
              id: msg.message.extendedTextMessage.contextInfo.stanzaId,
            },
            message: msg.message.extendedTextMessage.contextInfo.quotedMessage,
          } as WAMessage)
        : undefined,
      reply: (t) => this.reply(msg, t),
      react: (emoji) => this.react(msg, emoji),
    };

    try {
      await command.run(ctx);
    } catch (err) {
      logger.error({ err, command: command.name }, 'Error ejecutando comando');
      await this.reply(msg, `${E.cross} Ocurrió un error al ejecutar *${command.name}*: ${err instanceof Error ? err.message : 'desconocido'}`);
    }
  }

  private isOwner(sender: string): boolean {
    if (!config.ownerNumbers.length) return true;
    const value = digits(sender);
    return config.ownerNumbers.includes(value);
  }

  private async reply(msg: WAMessage, text: string): Promise<void> {
    try {
      await this.sock.sendMessage(msg.key.remoteJid!, { text }, { quoted: msg });
    } catch (err) {
      logger.warn({ err }, 'No se pudo responder');
    }
  }

  private async react(msg: WAMessage, emoji: string): Promise<void> {
    try {
      await this.sock.sendMessage(msg.key.remoteJid!, {
        react: { text: emoji, key: msg.key },
      });
    } catch {
      /* las reacciones son opcionales */
    }
  }
}

/** Maneja el evento connection.update y reinicia el estado si es necesario. */
export function shouldReconnect(lastDisconnect: unknown): boolean {
  const statusCode = (lastDisconnect as { error?: { output?: { statusCode?: number } } })?.error?.output?.statusCode;
  // 401 = logout, 403 = sesión revocada/expirada. En ambos casos reintentar
  // con las mismas credenciales solo genera un bucle de desconexiones.
  return statusCode !== 401 && statusCode !== 403;
}
