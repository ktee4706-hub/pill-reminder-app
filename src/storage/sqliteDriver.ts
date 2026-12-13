import type { SQLiteLike } from './database';

const WEB_STORAGE_KEY_PREFIX = 'pill_reminder_web_db_v1:';

interface WebDbSnapshot {
  medications: Record<
    string,
    { id: string; is_active: number; updated_at: string; encrypted_payload: string }
  >;
  doseEvents: Record<
    string,
    {
      id: string;
      medication_id: string;
      scheduled_at: string;
      status: string;
      encrypted_payload: string;
    }
  >;
  settings: Record<string, { key: string; encrypted_value: string }>;
}

/**
 * Web fallback SQLite-compatible adapter backed by localStorage.
 * All sensitive payloads remain AES-256-GCM encrypted before persistence.
 */
class WebLocalStorageSQLiteAdapter implements SQLiteLike {
  private storageKey: string;
  private state: WebDbSnapshot;

  constructor(dbName: string) {
    this.storageKey = `${WEB_STORAGE_KEY_PREFIX}${dbName}`;
    this.state = this.load();
  }

  private load(): WebDbSnapshot {
    try {
      const raw = globalThis.localStorage?.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<WebDbSnapshot>;
        return {
          medications: parsed.medications ?? {},
          doseEvents: parsed.doseEvents ?? {},
          settings: parsed.settings ?? {},
        };
      }
    } catch {
      // Ignore storage read errors and start fresh
    }
    return { medications: {}, doseEvents: {}, settings: {} };
  }

  private persist(): void {
    try {
      globalThis.localStorage?.setItem(this.storageKey, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors in restricted browsing modes
    }
  }

  async execAsync(): Promise<void> {}

  async runAsync(sql: string, ...params: (string | number | null)[]): Promise<void> {
    const normalized = sql.trim().toUpperCase();
    if (normalized.startsWith('INSERT INTO MEDICATIONS')) {
      const [id, is_active, updated_at, encrypted_payload] = params as [
        string,
        number,
        string,
        string
      ];
      this.state.medications[id] = { id, is_active, updated_at, encrypted_payload };
    } else if (normalized.startsWith('DELETE FROM MEDICATIONS')) {
      delete this.state.medications[params[0] as string];
    } else if (normalized.startsWith('DELETE FROM DOSE_EVENTS')) {
      const medId = params[0] as string;
      for (const [k, v] of Object.entries(this.state.doseEvents)) {
        if (v.medication_id === medId && (v.status === 'pending' || v.status === 'snoozed')) {
          delete this.state.doseEvents[k];
        }
      }
    } else if (normalized.startsWith('INSERT OR IGNORE INTO DOSE_EVENTS')) {
      const [id, medication_id, scheduled_at, status, encrypted_payload] = params as [
        string,
        string,
        string,
        string,
        string
      ];
      if (!this.state.doseEvents[id]) {
        this.state.doseEvents[id] = { id, medication_id, scheduled_at, status, encrypted_payload };
      }
    } else if (normalized.startsWith('INSERT INTO DOSE_EVENTS')) {
      const [id, medication_id, scheduled_at, status, encrypted_payload] = params as [
        string,
        string,
        string,
        string,
        string
      ];
      this.state.doseEvents[id] = { id, medication_id, scheduled_at, status, encrypted_payload };
    } else if (normalized.startsWith('INSERT INTO APP_SETTINGS')) {
      const [key, encrypted_value] = params as [string, string];
      this.state.settings[key] = { key, encrypted_value };
    } else if (normalized.startsWith('DELETE FROM APP_SETTINGS')) {
      delete this.state.settings[params[0] as string];
    }
    this.persist();
  }

  async getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]> {
    const normalized = sql.trim().toUpperCase();
    if (normalized.includes('FROM MEDICATIONS')) {
      return Object.values(this.state.medications).sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      ) as unknown as T[];
    }
    if (normalized.includes('FROM DOSE_EVENTS')) {
      let rows = Object.values(this.state.doseEvents);
      if (normalized.includes('WHERE STATUS IN')) {
        const allowed = new Set(params as string[]);
        rows = rows.filter((r) => allowed.has(r.status));
      }
      return rows.sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at)) as unknown as T[];
    }
    return [];
  }

  async getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null> {
    const normalized = sql.trim().toUpperCase();
    const key = params[0] as string;
    if (normalized.includes('FROM MEDICATIONS')) {
      return (this.state.medications[key] as unknown as T) ?? null;
    }
    if (normalized.includes('FROM DOSE_EVENTS')) {
      return (this.state.doseEvents[key] as unknown as T) ?? null;
    }
    if (normalized.includes('FROM APP_SETTINGS')) {
      return (this.state.settings[key] as unknown as T) ?? null;
    }
    return null;
  }
}

export async function openPlatformSQLite(dbName: string): Promise<SQLiteLike> {
  return new WebLocalStorageSQLiteAdapter(dbName);
}
