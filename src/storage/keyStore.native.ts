import * as SecureStore from 'expo-secure-store';
import { generateHexKey } from './crypto';

const DB_KEY_ALIAS = 'pill_reminder_db_master_key_v1';

export interface SecureKeyStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export const expoSecureKeyStorage: SecureKeyStorage = {
  async getItem(key: string) {
    return SecureStore.getItemAsync(key, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async setItem(key: string, value: string) {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async deleteItem(key: string) {
    await SecureStore.deleteItemAsync(key);
  },
};

/**
 * Retrieves or provisions the device-bound 256-bit database encryption key
 * stored in iOS Keychain / Android Keystore via expo-secure-store.
 */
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
