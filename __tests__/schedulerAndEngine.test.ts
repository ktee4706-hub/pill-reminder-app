import fs from 'fs';
import path from 'path';
import { GOOGLE_OAUTH_CONFIG } from '../src/config/oauth';
import { syncDosesAndDetectMissed } from '../src/services/doseEngine';
import { buildDoctorReportSummary, formatDoctorReportText } from '../src/services/reportService';
import { formatScheduleSummary, generateScheduledTimestamps } from '../src/services/scheduler';
import { generateHexKey } from '../src/storage/crypto';
import { EncryptedPillDatabase, SQLiteLike } from '../src/storage/database';
import { Medication } from '../src/types/models';

class SimpleMockSQLite implements SQLiteLike {
  meds = new Map<string, { id: string; is_active: number; updated_at: string; encrypted_payload: string }>();
  doses = new Map<
    string,
    { id: string; medication_id: string; scheduled_at: string; status: string; encrypted_payload: string }
  >();
  async execAsync(): Promise<void> {}
  async runAsync(sql: string, ...params: (string | number | null)[]): Promise<void> {
    const s = sql.trim().toUpperCase();
    if (s.startsWith('INSERT INTO MEDICATIONS')) {
      const [id, is_active, updated_at, encrypted_payload] = params as [string, number, string, string];
      this.meds.set(id, { id, is_active, updated_at, encrypted_payload });
    } else if (s.startsWith('INSERT OR IGNORE INTO DOSE_EVENTS')) {
      const [id, medication_id, scheduled_at, status, encrypted_payload] = params as [
        string,
        string,
        string,
        string,
        string
      ];
      if (!this.doses.has(id)) {
        this.doses.set(id, { id, medication_id, scheduled_at, status, encrypted_payload });
      }
    } else if (s.startsWith('INSERT INTO DOSE_EVENTS')) {
      const [id, medication_id, scheduled_at, status, encrypted_payload] = params as [
        string,
        string,
        string,
        string,
        string
      ];
      this.doses.set(id, { id, medication_id, scheduled_at, status, encrypted_payload });
    }
  }
  async getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]> {
    const s = sql.trim().toUpperCase();
    if (s.includes('FROM MEDICATIONS')) {
      return [...this.meds.values()] as unknown as T[];
    }
    if (s.includes('FROM DOSE_EVENTS')) {
      let rows = [...this.doses.values()];
      if (s.includes('WHERE STATUS IN')) {
        const allowed = new Set(params as string[]);
        rows = rows.filter((r) => allowed.has(r.status));
      }
      return rows as unknown as T[];
    }
    return [];
  }
  async getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null> {
    const s = sql.trim().toUpperCase();
    const id = params[0] as string;
    if (s.includes('FROM MEDICATIONS')) return (this.meds.get(id) as unknown as T) ?? null;
    if (s.includes('FROM DOSE_EVENTS')) return (this.doses.get(id) as unknown as T) ?? null;
    return null;
  }
}

describe('Scheduler, Auto-Missed Detection, Doctor Report & OAuth Security', () => {
  it('generates daily, specific_days, and interval_hours schedules accurately', () => {
    const start = new Date(2026, 11, 1, 0, 0, 0);
    const end = new Date(2026, 11, 3, 23, 59, 0);

    const dailyMed: Medication = {
      id: 'm1',
      name: 'Vitamin D3',
      dosage: '1000 IU',
      schedule: { type: 'daily', timesOfDay: ['08:00', '20:00'] },
      totalPills: 60,
      pillsPerDose: 1,
      lowStockThreshold: 10,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: start.toISOString(),
      updatedAt: start.toISOString(),
    };
    expect(generateScheduledTimestamps(dailyMed, start, end)).toHaveLength(6);
    expect(formatScheduleSummary(dailyMed.schedule)).toContain('Daily at 8:00 AM, 8:00 PM');

    // Dec 1, 2026 is Tuesday (2), Dec 2 is Wednesday (3), Dec 3 is Thursday (4)
    const specificDaysMed: Medication = {
      ...dailyMed,
      id: 'm2',
      schedule: { type: 'specific_days', timesOfDay: ['09:00'], daysOfWeek: [2, 4] },
    };
    expect(generateScheduledTimestamps(specificDaysMed, start, end)).toHaveLength(2);

    const intervalMed: Medication = {
      ...dailyMed,
      id: 'm3',
      schedule: {
        type: 'interval_hours',
        timesOfDay: [],
        intervalHours: 12,
        anchorTimeIso: new Date(2026, 11, 1, 6, 0, 0).toISOString(),
      },
    };
    expect(generateScheduledTimestamps(intervalMed, start, end)).toHaveLength(6);
  });

  it('auto-marks expired pending doses as missed and builds Doctor Report', async () => {
    const db = await EncryptedPillDatabase.openWithAdapter(
      new SimpleMockSQLite(),
      generateHexKey()
    );

    const createdAt = new Date(2026, 11, 10, 7, 0, 0);
    const med: Medication = {
      id: 'med_bp',
      name: 'Lisinopril',
      dosage: '10 mg',
      schedule: { type: 'daily', timesOfDay: ['08:00', '20:00'] },
      totalPills: 28,
      pillsPerDose: 1,
      lowStockThreshold: 7,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
    };
    await db.saveMedication(med);

    // Sync at 10:30 AM on Dec 10 -> 8:00 AM dose (window ended 9:00 AM) must become 'missed'
    const checkNow = new Date(2026, 11, 10, 10, 30, 0);
    const firstSync = await syncDosesAndDetectMissed(db, checkNow, 24);
    expect(firstSync.newlyMissedCount).toBe(1);

    const missedDose = firstSync.doses.find((d) => d.status === 'missed');
    expect(missedDose?.medicationName).toBe('Lisinopril');

    // Mark the 8:00 PM dose taken on time
    const eveningDose = firstSync.doses.find(
      (d) => new Date(d.scheduledAt).getHours() === 20
    );
    expect(eveningDose).toBeDefined();
    await db.markDoseTakenAndDecrementRefill(eveningDose!.id, new Date(2026, 11, 10, 20, 5, 0).toISOString());

    const reportNow = new Date(2026, 11, 10, 21, 0, 0);
    const allMeds = await db.getAllMedications();
    const allDoses = await db.getAllDoseEvents();
    const summary = buildDoctorReportSummary(allMeds, allDoses, 7, reportNow, 'Alex');

    expect(summary.takenCount).toBe(1);
    expect(summary.missedCount).toBe(1);
    expect(summary.adherencePercent).toBe(50);

    const text = formatDoctorReportText(summary);
    expect(text).toContain('Lisinopril (10 mg)');
    expect(text).toContain('Adherence Rate: 50%');
  });

  it('configures public Google Client ID and never embeds Client Secret in mobile client files', () => {
    expect(GOOGLE_OAUTH_CONFIG.clientId).toBe(
      '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com'
    );

    const mobileDirs = [
      path.resolve(__dirname, '../src'),
      path.resolve(__dirname, '../App.tsx'),
      path.resolve(__dirname, '../app.config.ts'),
    ];

    const collectFiles = (target: string): string[] => {
      const stat = fs.statSync(target);
      if (stat.isFile()) return [target];
      return fs.readdirSync(target).flatMap((entry) => collectFiles(path.join(target, entry)));
    };

    const files = mobileDirs.flatMap(collectFiles);
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toContain('GOCSPX-');
      expect(content).not.toContain('process.env.GOOGLE_CLIENT_SECRET');
      expect(content).not.toContain('EXPO_PUBLIC_GOOGLE_CLIENT_SECRET');
    }
  });
});
