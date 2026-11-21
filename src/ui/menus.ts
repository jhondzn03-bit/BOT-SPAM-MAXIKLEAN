import { config } from '../config';
import { THEME, toBold, toItalic } from '../config/theme';
import type { Campaign, GroupRecord } from '../types';
import { formatDate, timeAgo, truncate } from '../utils/helpers';

const P = config.prefix;
const E = THEME.emoji;

const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
const LINE_SHORT = '━━━━━━━━━━━━━━━━━━━━━━';

/** Atajo: toda la decoración usa la misma tipografía negrita del nombre. */
const B = toBold;

/**
 * Menú único de ayuda. Incluye el estado y TODOS los comandos en un solo
 * mensaje: `.spam ayuda` responde una sola vez (antes enviaba dos).
 *
 * La tipografía decorativa (matemática negrita) se aplica a títulos y textos.
 * Los comandos se dejan en ASCII normal para que se puedan copiar y escribir.
 */
export function mainMenu(totalGroups: number, authorized: number, totalCampaigns: number): string {
  return [
    `╭${LINE}╮`,
    `┃      ${THEME.name}      ┃`,
    `┃   ${B('centro de ayuda')}   ┃`,
    `╠${LINE}╣`,
    `┃  ${E.sparkle} ${B('ESTADO GENERAL')}`,
    `┃  ${E.chart} ${B('Grupos')}: ${totalGroups}  ${E.check} ${B('Autorizados')}: ${authorized}`,
    `┃  ${E.mail} ${B('Campanas')}: ${totalCampaigns}`,
    `╠${LINE}╣`,
    `┃  ${E.pin} ${B('DESTINOS')}`,
    `▸ ${P} unir <link|codigo>       ${B('Unirse a un grupo')}`,
    `▸ ${P} grupos                  ${B('Listar grupos registrados')}`,
    `▸ ${P} grupo add <jid>          ${B('Registrar un grupo')}`,
    `▸ ${P} grupo remove <jid>       ${B('Eliminar un grupo')}`,
    `▸ ${P} grupo info <jid>         ${B('Informacion del grupo')}`,
    `▸ ${P} grupo verificar <jid>    ${B('Verificar membresia')}`,
    `▸ ${P} grupo seleccionar <jid>  ${B('Seleccionar/deseleccionar')}`,
    `▸ ${P} grupo autorizar <jid>    ${B('Autorizar envios')}`,
    `▸ ${P} autorizar todos          ${B('Autorizar TODOS los grupos')}`,
    `▸ ${P} grupo excluir <jid>      ${B('Excluir de campanas')}`,
    `╠${LINE}╣`,
    `┃  ${E.mail} ${B('ANUNCIOS')}`,
    `▸ ${P} msg <texto>             ${B('Crear anuncio de texto')}`,
    `▸ ${P} imagen|img|foto [texto] ${B('Imagen + texto')}`,
    `▸ ${P} video [texto]           ${B('Anuncio con video')}`,
    `▸ ${P} audio                   ${B('Anuncio con audio')}`,
    `▸ ${P} documento [texto]       ${B('Anuncio con documento')}`,
    `▸ ${P} sticker                 ${B('Anuncio con sticker')}`,
    `▸ ${P} editar <id> <texto>     ${B('Editar texto de campana')}`,
    `▸ ${P} previsualizar <id>      ${B('Previsualizar anuncio')}`,
    `▸ ${P} guardar <id> <nombre>   ${B('Guardar campana')}`,
    `▸ ${P} boton <id> <texto> <url> ${B('Boton CTA')}`,
    `▸ ${P} vista <id> on|off      ${B('Vista previa de link')}`,
    `╠${LINE}╣`,
    `┃  ${E.gear} ${B('GENERAL')}`,
    `▸ ${P} programar <id> <+2h>   ${B('Programar envio')}`,
    `▸ ${P} repetir <id|todos> 3m  ${B('Enviar cada 3 minutos')}`,
    `▸ ${P} ajustes 1500 0 120000 ${B('Retardo / limite / anti-duplicados')}`,
    `▸ ${P} reintentar [id]       ${B('Permitir reenvio')}`,
    `▸ ${P} autoread on|off       ${B('Leer mensajes automaticamente')}`,
    `▸ ${P} programados            ${B('Ver programaciones')}`,
    `▸ ${P} cancelar <id>          ${B('Cancelar programacion')}`,
    `▸ ${P} campanas               ${B('Listar campanas')}`,
    `▸ ${P} enviar <id>             ${B('Enviar a grupos autorizados')}`,
    `▸ ${P} detener                ${B('Detener TODOS los envios')}`,
    `▸ ${P} reanudar               ${B('Volver a enviar')}`,
    `▸ ${P} enviados [id]          ${B('Contar mensajes enviados')}`,
    `▸ ${P} estado                 ${B('Estado del sistema')}`,
    `▸ ${P} ayuda                  ${B('Este menu')}`,
    `╰${LINE}╯`,
    '',
    `${E.brand} ${B('usa con responsabilidad y consentimiento')}`,
    `${E.lock} ${B('los envios requieren grupos autorizados')}`,
  ].join('\n');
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
      `${String(i + 1).padStart(2, '0')}. ${icon} ${sel} ${truncate(g.name, 30)}`,
      `     └ ${g.id.split('@')[0]} · ${g.status} · ${timeAgo(g.addedAt)}`,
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
