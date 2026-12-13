import * as SQLite from 'expo-sqlite';
import type { SQLiteLike } from './database';

export async function openPlatformSQLite(dbName: string): Promise<SQLiteLike> {
  return SQLite.openDatabaseAsync(dbName);
}
