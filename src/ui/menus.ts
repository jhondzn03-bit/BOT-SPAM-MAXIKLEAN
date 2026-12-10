import { config } from '../config';
import { THEME, toBold, toItalic } from '../config/theme';
import type { Campaign, GroupRecord, Report } from '../types';
import { formatDate, jidToPhone, timeAgo, truncate } from '../utils/helpers';

const P = config.prefix;
const E = THEME.emoji;

const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
const LINE_SHORT = '━━━━━━━━━━━━━━━━━━━━━━';

/** Centra el nombre del bot dentro del ancho del menú. */
function center(text: string, width = LINE.length): string {
  const clean = truncate(text.replace(/[\r\n]+/g, ' '), Math.max(0, width - 2));
  const free = Math.max(0, width - [...clean].length);
  const left = Math.floor(free / 2);
  return ' '.repeat(left) + clean + ' '.repeat(free - left);
}

/**
 * Menú único de ayuda. Incluye el estado y TODOS los comandos en un solo
 * mensaje: `.spam ayuda` responde una sola vez (antes enviaba dos).
 *
 * TODO el menú usa la misma tipografía negrita matemática que el nombre del
 * bot (incluidos los comandos). El dispatcher normaliza esa tipografía, así
 * que `.𝐬𝐩𝐚𝐦 𝐚𝐲𝐮𝐝𝐚` funciona exactamente igual que `.spam ayuda`.
 */
export function mainMenu(totalGroups: number, authorized: number, totalCampaigns: number): string {
  const lines = [
    `╭${LINE}╮`,
    `┃${center(config.displayName)}┃`,
    `┃${center('centro de ayuda')}┃`,
    `╠${LINE}╣`,
    `┃  ${E.sparkle} ESTADO GENERAL`,
    `┃  ${E.chart} Grupos: ${totalGroups}  ${E.check} Autorizados: ${authorized}`,
    `┃  ${E.mail} Campanas: ${totalCampaigns}`,
    `╠${LINE}╣`,
    `┃  ${E.pin} DESTINOS`,
    `▸ ${P} unir <link|codigo>       Unirse a un grupo`,
    `▸ ${P} grupos                  Listar grupos registrados`,
    `▸ ${P} grupo add <jid>          Registrar un grupo`,
    `▸ ${P} grupo remove <jid>       Eliminar un grupo`,
    `▸ ${P} grupo info <jid>         Informacion del grupo`,
    `▸ ${P} grupo verificar <jid>    Verificar membresia`,
    `▸ ${P} grupo seleccionar <jid>  Seleccionar/deseleccionar`,
    `▸ ${P} grupo autorizar <jid>    Autorizar envios`,
    `▸ ${P} autorizar todos          Autorizar TODOS los grupos`,
    `▸ ${P} grupo excluir <jid>      Excluir de campanas`,
    `╠${LINE}╣`,
    `┃  ${E.mail} ANUNCIOS`,
    `▸ ${P} msg <texto>             Crear anuncio de texto`,
    `▸ ${P} imagen|img|foto [texto] Imagen + texto`,
    `▸ ${P} video [texto]           Anuncio con video`,
    `▸ ${P} audio                   Anuncio con audio`,
    `▸ ${P} documento [texto]       Anuncio con documento`,
    `▸ ${P} sticker                 Anuncio con sticker`,
    `▸ ${P} editar <id> <texto>     Editar texto de campana`,
    `▸ ${P} previsualizar <id>      Previsualizar anuncio`,
    `▸ ${P} guardar <id> <nombre>   Guardar campana`,
    `▸ ${P} boton <id> <texto> <url> Boton CTA`,
    `▸ ${P} vista <id> on|off      Vista previa de link`,
    `╠${LINE}╣`,
    `┃  ${E.gear} GENERAL`,
    `▸ ${P} programar <id> <+2h>   Programar envio`,
    `▸ ${P} repetir <id|todos> 3m  Enviar cada 3 minutos`,
    `▸ ${P} ajustes 1500 0 120000 Retardo / limite / anti-duplicados`,
    `▸ ${P} reintentar [id]       Permitir reenvio`,
    `▸ ${P} autoread on|off       Leer mensajes automaticamente`,
    `▸ ${P} programados            Ver programaciones`,
    `▸ ${P} cancelar <id|todos>    Cancelar programacion`,
    `▸ ${P} campanas               Listar campanas`,
    `▸ ${P} enviar <id>             Enviar a grupos autorizados`,
    `▸ ${P} detener                Detener TODOS los envios`,
    `▸ ${P} reanudar               Volver a enviar`,
    `▸ ${P} enviados [id]          Contar mensajes enviados`,
    `▸ ${P} estado                 Estado del sistema`,
    `▸ ${P} ayuda                  Este menu`,
    `▸ ${P} ping                   Latencia del bot`,
    `▸ ${P} uptime                 Tiempo encendido`,
    `▸ ${P} id                     Tu numero y este chat`,
    `▸ ${P} version                Version del bot`,
    `▸ ${P} comandos               Contar comandos por categoria`,
    `▸ ${P} comando <nombre>       Detalle de un comando`,
    `▸ ${P} agregar                Crear comando propio`,
    `▸ ${P} comandos-propios        Tus comandos creados`,
    `▸ ${P} quitar-comando <nombre> Borrar comando propio`,
    `▸ .code                    Ver código de vinculación (owner)`,
    `▸ ${P} reportar <numero> <motivo>  Denunciar (responde con imagen)`,
    `▸ ${P} reportes [numero|id]  Ver denuncias guardadas (owner)`,
    `▸ ${P} dw borrar subbs      Borrar TODOS los subbots (owner)`,
    `╰${LINE}╯`,
    '',
    `${E.brand} usa con responsabilidad y consentimiento`,
    `${E.lock} los envios requieren grupos autorizados`,
  ];

  // Una sola pasada: toda la letra queda igual a la del nombre del bot.
  return toBold(lines.join('\n'));
}

/** Denuncias guardadas por los usuarios. Solo se muestra al owner. */
export function reportsMenu(reports: Report[], total = reports.length): string {
  const lines = [
    `╭${LINE}╮`,
    `┃${center('reportes guardados')}┃`,
    `╠${LINE}╣`,
    `┃ Total: ${total} · Mostrando: ${reports.length}`,
    `╠${LINE}╣`,
    ...reports.flatMap((r) => [
      `▸ ${r.id} · ${r.number}`,
      `   ${formatDate(r.timestamp)} · ${truncate(r.motive, 60)}`,
      `   de ${jidToPhone(r.reporter)}${r.evidencePath ? ' · 📎 evidencia' : ''}`,
    ]),
    `╰${LINE}╯`,
    `${E.lock} registro interno, sin reportes automáticos`,
  ];
  return toBold(lines.join('\n'));
}

/** Lista de grupos. */
export function groupsMenu(groups: GroupRecord[]): string {
  if (!groups.length) {
    return `${E.warn} ${toBold('NO HAY GRUPOS REGISTRADOS')}\n\n▸ Usa ${P} unir <link> o ${P} grupo add <jid>`;
  }
  const lines = [
    `╭${LINE_SHORT}╮`,
    `┃  ${E.pin} ${toBold('DIRECTORIO DE GRUPOS')}  ┃`,
    `╰${LINE_SHORT}╯`,
    '',
  ];
  groups.forEach((g, i) => {
    const icon = g.status === 'autorizado' ? E.check : g.status === 'excluido' ? E.cross : E.warn;
    const sel = g.selected ? '🟢' : '⚪';
    lines.push(
      `${String(i + 1).padStart(2, '0')}. ${icon} ${sel} ${truncate(g.name, 30)}${g.onlyAdmins ? ' 🔒' : ''}`,
      `     └ ${g.id.split('@')[0]} · ${g.status} · ${timeAgo(g.addedAt)}${g.onlyAdmins ? ' · solo admins' : ''}`,
    );
  });
  lines.push('', `🟢 seleccionado  ⚪ no seleccionado`);
  lines.push(`${E.water} Total: ${groups.length} grupos`);
  return lines.join('\n');
}

/** Ficha de un grupo. */
export function groupInfoMenu(g: GroupRecord): string {
  return [
    `╭${LINE_SHORT}╮`,
    `┃  ${E.pin} ${toBold('FICHA DEL GRUPO')}  ┃`,
    `╰${LINE_SHORT}╯`,
    '',
    `${E.brand} Nombre: ${g.name}`,
    `🆔 JID: ${g.id}`,
    `👥 Participantes: ${g.participants ?? '—'}`,
    `🔐 Estado: ${g.status}`,
    `🎯 Seleccionado: ${g.selected ? 'Sí' : 'No'}`,
    `🔒 Solo admins escriben: ${g.onlyAdmins ? 'Sí (se ignora en envíos)' : 'No'}`,
    `📅 Registrado: ${formatDate(g.addedAt)}`,
    `📨 Enviado: ${g.lastSentAt ? formatDate(g.lastSentAt) : 'Nunca'}`,
    `📊 Envíos hoy: ${g.sendsToday}`,
    ...(g.notes ? [`📝 Notas: ${g.notes}`] : []),
  ].join('\n');
}

/** Lista de campañas. */
export function campaignsMenu(campaigns: Campaign[]): string {
  if (!campaigns.length) {
    return `${E.warn} ${toBold('NO HAY CAMPAÑAS GUARDADAS')}\n\n▸ Crea una con ${P} msg <texto>`;
  }
  const lines = [
    `╭${LINE_SHORT}╮`,
    `┃  ${E.mail} ${toBold('MIS CAMPAÑAS')}  ┃`,
    `╰${LINE_SHORT}╯`,
    '',
  ];
  campaigns.forEach((c) => {
    const icon = {
      texto: '✉️', imagen: E.image, video: E.video,
      audio: E.audio, documento: E.document, sticker: E.sticker,
    }[c.type];
    lines.push(
      `${icon} [${c.id}] ${truncate(c.name, 26)}`,
      `     └ ${c.status} · ${c.type} · ${formatDate(c.updatedAt)}`,
    );
  });
  return lines.join('\n');
}

/** Previsualización de campaña. */
export function previewMenu(campaign: Campaign, recipients: number): string {
  const content = campaign.content.caption ?? campaign.content.text ?? '—';
  return [
    `╭${LINE_SHORT}╮`,
    `┃  ${E.eye} ${toBold('PREVISUALIZACIÓN')}  ┃`,
    `╰${LINE_SHORT}╯`,
    '',
    `🆔 ID: ${campaign.id}`,
    `📛 Nombre: ${campaign.name}`,
    `📦 Tipo: ${campaign.type}`,
    `🎯 Destinatarios autorizados: ${recipients}`,
    ...(campaign.content.mediaPath ? [`📎 Archivo: ${campaign.content.fileName ?? 'adjunto'}`] : []),
    '',
    `${toItalic('contenido:')}`,
    `┌${'─'.repeat(30)}`,
    content.split('\n').map((line) => `│ ${line}`).join('\n'),
    `└${'─'.repeat(30)}`,
    '',
    `▸ Enviar con: ${P} enviar ${campaign.id}`,
  ].join('\n');
}

/** Confirmación de envío. */
export function sendReport(sent: number, failed: number, skipped: number): string {
  return [
    `╭${LINE_SHORT}╮`,
    `┃  ${E.chart} ${toBold('REPORTE DE ENVÍO')} ┃`,
    `╰${LINE_SHORT}╯`,
    '',
    `${E.check} Enviados: ${sent}`,
    `${E.cross} Fallidos: ${failed}`,
    `${E.warn} Omitidos: ${skipped}`,
    '',
    toItalic('revision completa en el registro de auditoria'),
  ].join('\n');
}
