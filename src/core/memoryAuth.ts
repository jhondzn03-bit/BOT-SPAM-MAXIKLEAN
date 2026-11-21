import { initAuthCreds, proto } from '@whiskeysockets/baileys';
import type { AuthenticationState, SignalDataSet, SignalDataTypeMap } from '@whiskeysockets/baileys';

/**
 * Estado de autenticación 100% en memoria.
 *
 * Igual que `useMultiFileAuthState`, pero sin escribir creds ni llaves en disco:
 * al apagar el bot la sesión se pierde y hay que vincular de nuevo con código.
 * Útil para pruebas o cuando no quieres dejar la sesión de WhatsApp guardada.
 */
export function useMemoryAuthState(): { state: AuthenticationState; saveCreds: () => Promise<void> } {
  const creds = initAuthCreds();
  const store = new Map<string, unknown>();

  const keyOf = (type: string, id: string): string => `${type}:${id}`;

  const keyStore = {
    async get<T extends keyof SignalDataTypeMap>(
      type: T,
      ids: string[],
    ): Promise<{ [id: string]: SignalDataTypeMap[T] }> {
      const result: { [id: string]: SignalDataTypeMap[T] } = {};
      for (const id of ids) {
        let value = store.get(keyOf(type, id));
        if (value == null) continue;

        // Baileys espera una instancia real, no un objeto plano.
        if (type === 'app-state-sync-key') {
          value = proto.Message.AppStateSyncKeyData.fromObject(
            value as SignalDataTypeMap['app-state-sync-key'],
          );
        }
        result[id] = value as SignalDataTypeMap[T];
      }
      return result;
    },

    async set(data: SignalDataSet): Promise<void> {
      for (const category of Object.keys(data) as Array<keyof SignalDataSet>) {
        const chunk = data[category];
        if (!chunk) continue;
        for (const [id, value] of Object.entries(chunk as Record<string, unknown>)) {
          const key = keyOf(category, id);
          if (value == null || value === false) store.delete(key);
          else store.set(key, value);
        }
      }
    },

    async clear(): Promise<void> {
      store.clear();
    },
  };

  return {
    state: { creds, keys: keyStore },
    // No-op intencional: nada se persiste en disco.
    saveCreds: async () => undefined,
  };
}
