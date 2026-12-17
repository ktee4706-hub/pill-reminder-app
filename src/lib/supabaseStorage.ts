const memoryStore = new Map<string, string>();

/**
 * Web / Node storage adapter for Supabase Auth session persistence.
 * Native iOS & Android builds use `supabaseStorage.native.ts` backed by `expo-sqlite/kv-store`.
 */
export const supabaseSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        return globalThis.localStorage.getItem(key);
      }
    } catch {
      // Fallback to in-memory store
    }
    return memoryStore.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    memoryStore.set(key, value);
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota errors
    }
  },
  async removeItem(key: string): Promise<void> {
    memoryStore.delete(key);
    try {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage restrictions
    }
  },
};
