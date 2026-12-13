import {
  DoseEvent,
  DoseStatus,
  GoogleAuthProfile,
  Medication,
  PrivacySettings,
  RefillAlert,
} from '../types/models';
import { decryptJson, encryptJson } from './crypto';
import { getOrCreateDatabaseKey, SecureKeyStorage } from './keyStore';
import { openPlatformSQLite } from './sqliteDriver';

export interface SQLiteLike {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(source: string, ...params: (string | number | null)[]): Promise<T[]>;
  getFirstAsync<T>(source: string, ...params: (string | number | null)[]): Promise<T | null>;
}

const DB_NAME = 'pill_reminder_encrypted.db';

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  hideMedNameOnLockScreen: false,
  offlineOnlyMode: true,
  snoozeMinutes: 10,
  defaultDoseWindowMinutes: 60,
};

interface EncryptedRow {
  id: string;
  encrypted_payload: string;
}

interface SettingRow {
  key: string;
  encrypted_value: string;
}

export class EncryptedPillDatabase {
  private db: SQLiteLike;
  private encryptionKey: string;

  private constructor(db: SQLiteLike, encryptionKey: string) {
    this.db = db;
    this.encryptionKey = encryptionKey;
  }

  static async openDefault(secureStorage?: SecureKeyStorage): Promise<EncryptedPillDatabase> {
    const db = await openPlatformSQLite(DB_NAME);
    const key = await getOrCreateDatabaseKey(secureStorage);
    const instance = new EncryptedPillDatabase(db, key);
    await instance.initializeSchema();
    return instance;
  }

  static async openWithAdapter(
    db: SQLiteLike,
    encryptionKey: string
  ): Promise<EncryptedPillDatabase> {
    const instance = new EncryptedPillDatabase(db, encryptionKey);
    await instance.initializeSchema();
    return instance;
  }

  private async initializeSchema(): Promise<void> {
    await this.db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS medications (
        id TEXT PRIMARY KEY NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        encrypted_payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dose_events (
        id TEXT PRIMARY KEY NOT NULL,
        medication_id TEXT NOT NULL,
        scheduled_at TEXT NOT NULL,
        status TEXT NOT NULL,
        encrypted_payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dose_scheduled ON dose_events (scheduled_at);
      CREATE INDEX IF NOT EXISTS idx_dose_status ON dose_events (status);
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        encrypted_value TEXT NOT NULL
      );
    `);
  }

  async saveMedication(medication: Medication): Promise<void> {
    const payload = encryptJson(medication, this.encryptionKey);
    await this.db.runAsync(
      `INSERT INTO medications (id, is_active, updated_at, encrypted_payload)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         is_active = excluded.is_active,
         updated_at = excluded.updated_at,
         encrypted_payload = excluded.encrypted_payload;`,
      medication.id,
      medication.isActive ? 1 : 0,
      medication.updatedAt,
      payload
    );
  }

  async getAllMedications(): Promise<Medication[]> {
    const rows = await this.db.getAllAsync<EncryptedRow>(
      `SELECT id, encrypted_payload FROM medications ORDER BY updated_at DESC;`
    );
    return rows.map((row) => decryptJson<Medication>(row.encrypted_payload, this.encryptionKey));
  }

  async getMedicationById(id: string): Promise<Medication | null> {
    const row = await this.db.getFirstAsync<EncryptedRow>(
      `SELECT id, encrypted_payload FROM medications WHERE id = ?;`,
      id
    );
    if (!row) return null;
    return decryptJson<Medication>(row.encrypted_payload, this.encryptionKey);
  }

  async deleteMedication(id: string): Promise<void> {
    await this.db.runAsync(`DELETE FROM medications WHERE id = ?;`, id);
    await this.db.runAsync(
      `DELETE FROM dose_events WHERE medication_id = ? AND status IN ('pending', 'snoozed');`,
      id
    );
  }

  async upsertDoseEvent(event: DoseEvent): Promise<void> {
    const payload = encryptJson(event, this.encryptionKey);
    await this.db.runAsync(
      `INSERT INTO dose_events (id, medication_id, scheduled_at, status, encrypted_payload)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         encrypted_payload = excluded.encrypted_payload;`,
      event.id,
      event.medicationId,
      event.scheduledAt,
      event.status,
      payload
    );
  }

  async insertDoseEventIfAbsent(event: DoseEvent): Promise<void> {
    const payload = encryptJson(event, this.encryptionKey);
    await this.db.runAsync(
      `INSERT OR IGNORE INTO dose_events (id, medication_id, scheduled_at, status, encrypted_payload)
       VALUES (?, ?, ?, ?, ?);`,
      event.id,
      event.medicationId,
      event.scheduledAt,
      event.status,
      payload
    );
  }

  async getAllDoseEvents(): Promise<DoseEvent[]> {
    const rows = await this.db.getAllAsync<EncryptedRow>(
      `SELECT id, encrypted_payload FROM dose_events ORDER BY scheduled_at DESC;`
    );
    return rows.map((row) => decryptJson<DoseEvent>(row.encrypted_payload, this.encryptionKey));
  }

  async getDoseEventsByStatus(statuses: DoseStatus[]): Promise<DoseEvent[]> {
    if (statuses.length === 0) return [];
    const placeholders = statuses.map(() => '?').join(', ');
    const rows = await this.db.getAllAsync<EncryptedRow>(
      `SELECT id, encrypted_payload FROM dose_events WHERE status IN (${placeholders}) ORDER BY scheduled_at ASC;`,
      ...statuses
    );
    return rows.map((row) => decryptJson<DoseEvent>(row.encrypted_payload, this.encryptionKey));
  }

  async getDoseEventById(id: string): Promise<DoseEvent | null> {
    const row = await this.db.getFirstAsync<EncryptedRow>(
      `SELECT id, encrypted_payload FROM dose_events WHERE id = ?;`,
      id
    );
    if (!row) return null;
    return decryptJson<DoseEvent>(row.encrypted_payload, this.encryptionKey);
  }

  /**
   * Marks a dose Taken and decrements the medication's pill count atomically,
   * returning any resulting RefillAlert if stock meets or falls below threshold.
   */
  async markDoseTakenAndDecrementRefill(
    doseId: string,
    actedAtIso: string
  ): Promise<{ event: DoseEvent; refillAlert: RefillAlert | null }> {
    const existing = await this.getDoseEventById(doseId);
    if (!existing) {
      throw new Error(`Dose event not found: ${doseId}`);
    }

    const wasAlreadyTaken = existing.status === 'taken';
    const updatedEvent: DoseEvent = {
      ...existing,
      status: 'taken',
      actedAt: actedAtIso,
      snoozedUntil: undefined,
    };
    await this.upsertDoseEvent(updatedEvent);

    const med = await this.getMedicationById(existing.medicationId);
    if (!med) {
      return { event: updatedEvent, refillAlert: null };
    }

    let updatedMed = med;
    if (!wasAlreadyTaken) {
      const nextCount = Math.max(0, med.totalPills - med.pillsPerDose);
      updatedMed = {
        ...med,
        totalPills: nextCount,
        updatedAt: actedAtIso,
      };
      await this.saveMedication(updatedMed);
    }

    const isLow = updatedMed.totalPills <= updatedMed.lowStockThreshold;
    return {
      event: updatedEvent,
      refillAlert: isLow
        ? {
            medicationId: updatedMed.id,
            medicationName: updatedMed.name,
            remainingPills: updatedMed.totalPills,
            lowStockThreshold: updatedMed.lowStockThreshold,
            isOutOfStock: updatedMed.totalPills <= 0,
          }
        : null,
    };
  }

  async markDoseSkipped(doseId: string, actedAtIso: string): Promise<DoseEvent> {
    const existing = await this.getDoseEventById(doseId);
    if (!existing) {
      throw new Error(`Dose event not found: ${doseId}`);
    }
    const updated: DoseEvent = {
      ...existing,
      status: 'skipped',
      actedAt: actedAtIso,
      snoozedUntil: undefined,
    };
    await this.upsertDoseEvent(updated);
    return updated;
  }

  async snoozeDose(doseId: string, snoozedUntilIso: string): Promise<DoseEvent> {
    const existing = await this.getDoseEventById(doseId);
    if (!existing) {
      throw new Error(`Dose event not found: ${doseId}`);
    }
    const updated: DoseEvent = {
      ...existing,
      status: 'snoozed',
      snoozedUntil: snoozedUntilIso,
    };
    await this.upsertDoseEvent(updated);
    return updated;
  }

  async addRefillPills(medicationId: string, addedPills: number, nowIso: string): Promise<Medication> {
    const med = await this.getMedicationById(medicationId);
    if (!med) {
      throw new Error(`Medication not found: ${medicationId}`);
    }
    const updated: Medication = {
      ...med,
      totalPills: Math.max(0, med.totalPills + Math.max(0, Math.round(addedPills))),
      updatedAt: nowIso,
    };
    await this.saveMedication(updated);
    return updated;
  }

  async getPrivacySettings(): Promise<PrivacySettings> {
    const row = await this.db.getFirstAsync<SettingRow>(
      `SELECT key, encrypted_value FROM app_settings WHERE key = ?;`,
      'privacy_settings'
    );
    if (!row) return DEFAULT_PRIVACY_SETTINGS;
    return {
      ...DEFAULT_PRIVACY_SETTINGS,
      ...decryptJson<Partial<PrivacySettings>>(row.encrypted_value, this.encryptionKey),
    };
  }

  async savePrivacySettings(settings: PrivacySettings): Promise<void> {
    const encrypted = encryptJson(settings, this.encryptionKey);
    await this.db.runAsync(
      `INSERT INTO app_settings (key, encrypted_value)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET encrypted_value = excluded.encrypted_value;`,
      'privacy_settings',
      encrypted
    );
  }

  async getGoogleAuthProfile(): Promise<GoogleAuthProfile | null> {
    const row = await this.db.getFirstAsync<SettingRow>(
      `SELECT key, encrypted_value FROM app_settings WHERE key = ?;`,
      'google_auth_profile'
    );
    if (!row) return null;
    return decryptJson<GoogleAuthProfile>(row.encrypted_value, this.encryptionKey);
  }

  async saveGoogleAuthProfile(profile: GoogleAuthProfile | null): Promise<void> {
    if (!profile) {
      await this.db.runAsync(`DELETE FROM app_settings WHERE key = ?;`, 'google_auth_profile');
      return;
    }
    const encrypted = encryptJson(profile, this.encryptionKey);
    await this.db.runAsync(
      `INSERT INTO app_settings (key, encrypted_value)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET encrypted_value = excluded.encrypted_value;`,
      'google_auth_profile',
      encrypted
    );
  }
}
