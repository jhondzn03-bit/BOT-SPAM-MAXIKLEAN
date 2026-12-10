import type { Command } from '../types';
import { adminCommands } from './admin';
import { anunciosCommands } from './anuncios';
import { codeCommands } from './code';
import { destinosCommands } from './destinos';
import { extraCommands } from './extra';
import { customCommandCommands } from './personalizados';
import { generalCommands } from './general';
import { programacionCommands } from './programacion';
import { reportesCommands } from './reportes';

export const commands: Command[] = [
  ...destinosCommands,
  ...anunciosCommands,
  ...programacionCommands,
  ...generalCommands,
  ...adminCommands,
  ...reportesCommands,
  ...codeCommands,
  ...extraCommands,
  ...customCommandCommands,
];

/** "auditoría" -> "auditoria", "campañas" -> "campanas", etc. */
function normalize(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const index = new Map<string, Command>();
for (const command of commands) {
  index.set(normalize(command.name), command);
  for (const alias of command.aliases ?? []) index.set(normalize(alias), command);
}

export function findCommand(name: string): Command | undefined {
  return index.get(normalize(name));
}

export function allCommands(): readonly Command[] {
  return commands;
}
