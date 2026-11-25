import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEME } from './theme';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const instanceId = process.env.INSTANCE_ID?.trim() || undefined;
/** Cada subbot vive en instances/<id>/ con su propia sesión y storage. */
const root = instanceId ? path.join(projectRoot, 'instances', instanceId) : projectRoot;

dotenv.config({ path: path.join(root, '.env') });

function int(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

function cleanPhone(value: string | undefined): string {
  return (value ?? '').replace(/[^\d]/g, '');
}

export const config = {
  root,
  projectRoot,
  instanceId: instanceId ?? 'main',
  prefix: process.env.BOT_PREFIX?.trim() || '.spam',
  /** Nombre que aparece en el menú y en el banner de este bot. */
  displayName: process.env.BOT_DISPLAY_NAME?.trim() || THEME.name,
  phoneNumber: cleanPhone(process.env.BOT_PHONE_NUMBER),
  /** Código fijo de 8 dígitos (opcional). Evita que cambie cada minuto. */
  pairingCode: /^\d{8}$/.test(process.env.PAIRING_CODE?.trim() ?? '')
    ? process.env.PAIRING_CODE!.trim()
    : undefined,
  /** Usar el código nativo de Baileys en vez de uno numérico personalizado. */
  pairingStandard: process.env.PAIRING_STANDARD === '1',
  browserName: process.env.BOT_BROWSER_NAME?.trim() || 'Safari',
  /**
   * true = sesión SOLO en memoria: no se crea auth_info/ y hay que vincular
   * de nuevo en cada arranque. Pon EPHEMERAL_SESSION=false para conservarla.
   */
  ephemeralSession: (process.env.EPHEMERAL_SESSION ?? 'false').toLowerCase() !== 'false',
  ownerNumber: cleanPhone(process.env.OWNER_NUMBER),
  /** Owners adicionales (separados por coma). Útil cuando el bot se usa desde otro número. */
  ownerNumbers: [
    ...new Set(
      [
        cleanPhone(process.env.OWNER_NUMBER),
        ...(process.env.OWNER_NUMBERS ?? '').split(/[,\s]+/).map(cleanPhone),
      ].filter(Boolean),
    ),
  ],
  /** Número que recibe el comprobante (imagen) de cada envío. */
  proofNumber: cleanPhone(process.env.PROOF_NUMBER),
  paths: {
    auth: path.join(root, 'auth_info'),
    dataDir: path.join(root, 'storage'),
    dataFile: path.join(root, 'storage', 'db.json'),
    mediaDir: path.join(root, 'storage', 'media'),
  },
  limits: {
    sendDelayMs: Math.max(1500, int(process.env.SEND_DELAY_MS, 3000)),
    maxSendsPerGroupDay: int(process.env.MAX_SENDS_PER_GROUP_DAY, 4),
    maxGroupsPerCampaign: int(process.env.MAX_GROUPS_PER_CAMPAIGN, 20),
    requireAuthorization: (process.env.REQUIRE_GROUP_AUTHORIZATION ?? 'true').toLowerCase() !== 'false',
    autoRead: (process.env.AUTO_READ ?? 'true').toLowerCase() !== 'false',
    /** Evita enviar la misma campaña al mismo grupo antes de este tiempo. */
    groupCooldownMs: Math.max(0, int(process.env.GROUP_COOLDOWN_MS, 120_000)),
  },
  logLevel: process.env.LOG_LEVEL?.trim() || 'info',
} as const;

export type Config = typeof config;
