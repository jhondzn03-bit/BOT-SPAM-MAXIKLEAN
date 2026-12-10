import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';

/** Comando creado desde WhatsApp y guardado en disco. */
export interface CustomCommand {
  name: string;
  aliases: string[];
  description: string;
  /** Texto que responde el bot. Admite variables: {nombre} {numero} {grupo} {texto} {hora} {fecha}. */
  response: string;
  ownerOnly: boolean;
  createdAt: number;
  updatedAt: number;
  creator: string;
}

interface CustomFile {
  commands: Record<string, CustomCommand>;
}

/** Datos disponibles al responder un comando propio. */
export interface CustomValues {
  nombre: string;
  numero: string;
  grupo: string;
  texto: string;
  hora: string;
  fecha: string;
}

const FILE = 'comandos.json';

/** "Saludar" -> "saludar", "código" -> "codigo". */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Cambia {variables} por sus valores. */
export function renderCustom(template: string, values: CustomValues): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? values[key as keyof CustomValues] : match,
  );
}

/** Almacén de comandos propios, en storage/comandos.json con escritura atómica. */
export class CustomCommandService {
  private data: CustomFile = { commands: {} };
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();

  private get file(): string {
    return path.join(config.paths.dataDir, FILE);
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CustomFile>;
      this.data = { commands: parsed.commands ?? {} };
    } catch {
      this.data = { commands: {} };
    }
  }

  list(): CustomCommand[] {
    return Object.values(this.data.commands).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(name: string): CustomCommand | undefined {
    return this.data.commands[normalizeName(name)];
  }

  /** Busca por nombre o alias. */
  find(nameOrAlias: string): CustomCommand | undefined {
    const key = normalizeName(nameOrAlias);
    const direct = this.data.commands[key];
    if (direct) return direct;
    return this.list().find((c) => c.aliases.some((a) => normalizeName(a) === key));
  }

  /** Crea o actualiza un comando. Devuelve true si ya existía. */
  add(input: {
    name: string;
    aliases?: string[];
    description?: string;
    response: string;
    ownerOnly?: boolean;
    creator?: string;
  }): boolean {
    const key = normalizeName(input.name);
    const existed = Boolean(this.data.commands[key]);
    const now = Date.now();
    this.data.commands[key] = {
      name: key,
      aliases: (input.aliases ?? []).map((a) => a.trim()).filter(Boolean),
      description: input.description?.trim() || `Comando propio: ${key}`,
      response: input.response,
      ownerOnly: input.ownerOnly ?? false,
      createdAt: existed ? this.data.commands[key].createdAt : now,
      updatedAt: now,
      creator: input.creator ?? 'owner',
    };
    void this.save();
    return existed;
  }

  remove(name: string): boolean {
    const command = this.find(name);
    if (!command) return false;
    delete this.data.commands[normalizeName(command.name)];
    void this.save();
    return true;
  }

  /** Escritura atómica encolada. */
  save(): Promise<void> {
    this.writeQueue = this.writeQueue
      .then(async () => {
        await fs.mkdir(config.paths.dataDir, { recursive: true });
        const tmp = `${this.file}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf8');
        await fs.rename(tmp, this.file);
      })
      .catch((err) => {
        console.error('[CustomCommands] Error al guardar:', err);
      });
    return this.writeQueue;
  }
}

export const customCommands = new CustomCommandService();
