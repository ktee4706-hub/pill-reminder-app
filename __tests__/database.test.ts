import { generateHexKey } from '../src/storage/crypto';
import { EncryptedPillDatabase, SQLiteLike } from '../src/storage/database';
import { DoseEvent, Medication } from '../src/types/models';

/**
 * Minimal in-memory SQLite-compatible mock for testing EncryptedPillDatabase
 * and verifying ciphertext storage & atomic refill decrements.
 */
class InMemorySQLiteAdapter implements SQLiteLike {
  medications = new Map<string, { id: string; is_active: number; updated_at: string; encrypted_payload: string }>();
  doseEvents = new Map<
    string,
    { id: string; medication_id: string; scheduled_at: string; status: string; encrypted_payload: string }
  >();
  settings = new Map<string, { key: string; encrypted_value: string }>();

  async execAsync(): Promise<void> {}

  async runAsync(sql: string, ...params: (string | number | null)[]): Promise<void> {
    const normalized = sql.trim().toUpperCase();
    if (normalized.startsWith('INSERT INTO MEDICATIONS')) {
      const [id, is_active, updated_at, encrypted_payload] = params as [string, number, string, string];
      this.medications.set(id, { id, is_active, updated_at, encrypted_payload });
    } else if (normalized.startsWith('DELETE FROM MEDICATIONS')) {
      this.medications.delete(params[0] as string);
    } else if (normalized.startsWith('DELETE FROM DOSE_EVENTS')) {
      const medId = params[0] as string;
      for (const [k, v] of this.doseEvents.entries()) {
        if (v.medication_id === medId && (v.status === 'pending' || v.status === 'snoozed')) {
          this.doseEvents.delete(k);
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
      if (!this.doseEvents.has(id)) {
        this.doseEvents.set(id, { id, medication_id, scheduled_at, status, encrypted_payload });
      }
    } else if (normalized.startsWith('INSERT INTO DOSE_EVENTS')) {
      const [id, medication_id, scheduled_at, status, encrypted_payload] = params as [
        string,
        string,
        string,
        string,
        string
      ];
      this.doseEvents.set(id, { id, medication_id, scheduled_at, status, encrypted_payload });
    } else if (normalized.startsWith('INSERT INTO APP_SETTINGS')) {
      const [key, encrypted_value] = params as [string, string];
      this.settings.set(key, { key, encrypted_value });
    } else if (normalized.startsWith('DELETE FROM APP_SETTINGS')) {
      this.settings.delete(params[0] as string);
    }
  }

  async getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]> {
    const normalized = sql.trim().toUpperCase();
    if (normalized.includes('FROM MEDICATIONS')) {
      return [...this.medications.values()].sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      ) as unknown as T[];
    }
    if (normalized.includes('FROM DOSE_EVENTS')) {
      let rows = [...this.doseEvents.values()];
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
      return (this.medications.get(key) as unknown as T) ?? null;
    }
    if (normalized.includes('FROM DOSE_EVENTS')) {
      return (this.doseEvents.get(key) as unknown as T) ?? null;
    }
    if (normalized.includes('FROM APP_SETTINGS')) {
      return (this.settings.get(key) as unknown as T) ?? null;
    }
    return null;
  }
}

describe('EncryptedPillDatabase', () => {
  const makeMed = (overrides: Partial<Medication> = {}): Medication => ({
    id: 'med_1',
    name: 'Atorvastatin',
    dosage: '20 mg',
    instructions: 'Take at bedtime',
    schedule: { type: 'daily', timesOfDay: ['21:00'] },
    totalPills: 8,
    pillsPerDose: 1,
    lowStockThreshold: 7,
    doseWindowMinutes: 60,
    isActive: true,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  });

  it('encrypts medication data on disk and decrements pill count on Taken with refill alert', async () => {
    const adapter = new InMemorySQLiteAdapter();
    const db = await EncryptedPillDatabase.openWithAdapter(adapter, generateHexKey());

    await db.saveMedication(makeMed());
    const rawRow = adapter.medications.get('med_1');
    expect(rawRow?.encrypted_payload).toBeDefined();
    expect(rawRow?.encrypted_payload).not.toContain('Atorvastatin');

    const dose: DoseEvent = {
      id: 'med_1__2026-12-01T21:00:00.000Z',
      medicationId: 'med_1',
      medicationName: 'Atorvastatin',
      dosage: '20 mg',
      scheduledAt: '2026-12-01T21:00:00.000Z',
      status: 'pending',
    };
    await db.upsertDoseEvent(dose);

    const { event, refillAlert } = await db.markDoseTakenAndDecrementRefill(
      dose.id,
      '2026-12-01T21:05:00.000Z'
    );

    expect(event.status).toBe('taken');
    expect(refillAlert).not.toBeNull();
    expect(refillAlert?.remainingPills).toBe(7);

    const updatedMed = await db.getMedicationById('med_1');
    expect(updatedMed?.totalPills).toBe(7);
  });

  it('does not decrement pill count on Skipped and supports adding refill pills', async () => {
    const adapter = new InMemorySQLiteAdapter();
    const db = await EncryptedPillDatabase.openWithAdapter(adapter, generateHexKey());
    await db.saveMedication(makeMed({ totalPills: 10 }));

    const dose: DoseEvent = {
      id: 'dose_skip_1',
      medicationId: 'med_1',
      medicationName: 'Atorvastatin',
      dosage: '20 mg',
      scheduledAt: '2026-12-02T21:00:00.000Z',
      status: 'pending',
    };
    await db.upsertDoseEvent(dose);

    const skipped = await db.markDoseSkipped(dose.id, '2026-12-02T21:10:00.000Z');
    expect(skipped.status).toBe('skipped');
    expect((await db.getMedicationById('med_1'))?.totalPills).toBe(10);

    const refilled = await db.addRefillPills('med_1', 30, '2026-12-02T21:15:00.000Z');
    expect(refilled.totalPills).toBe(40);
  });
});
