import { generateHexKey } from './crypto';

const DB_KEY_ALIAS = 'pill_reminder_db_master_key_v1';
const memoryFallback = new Map<string, string>();

export interface SecureKeyStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

/**
 * Web key storage fallback using localStorage (with in-memory fallback).
 * Native iOS and Android builds use `keyStore.native.ts` backed by expo-secure-store.
 */
export const expoSecureKeyStorage: SecureKeyStorage = {
  async getItem(key: string) {
    try {
      return globalThis.localStorage?.getItem(key) ?? memoryFallback.get(key) ?? null;
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  },
  async setItem(key: string, value: string) {
    memoryFallback.set(key, value);
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Ignore storage restrictions
    }
  },
  async deleteItem(key: string) {
    memoryFallback.delete(key);
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Ignore storage restrictions
    }
  },
};

export async function getOrCreateDatabaseKey(
  storage: SecureKeyStorage = expoSecureKeyStorage
): Promise<string> {
  const existing = await storage.getItem(DB_KEY_ALIAS);
  if (existing && existing.length === 64) {
    return existing;
  }
  const freshKey = generateHexKey();
  await storage.setItem(DB_KEY_ALIAS, freshKey);
  return freshKey;
}
