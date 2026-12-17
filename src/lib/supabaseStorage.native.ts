import SQLiteStorage from 'expo-sqlite/kv-store';

/**
 * Native iOS / Android storage adapter for Supabase Auth session persistence
 * backed by `expo-sqlite/kv-store`.
 */
export const supabaseSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return SQLiteStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    await SQLiteStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await SQLiteStorage.removeItem(key);
  },
};
