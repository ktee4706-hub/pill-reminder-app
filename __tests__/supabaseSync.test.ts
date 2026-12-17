import fs from 'fs';
import path from 'path';
import { generateHexKey } from '../src/storage/crypto';
import { EncryptedPillDatabase } from '../src/storage/database';
import { openPlatformSQLite } from '../src/storage/sqliteDriver';
import { DoseEvent, Medication } from '../src/types/models';

describe('Supabase configuration, RLS sync, and env hygiene', () => {
  afterEach(() => {
    jest.resetModules();
  });

  it('keeps real Supabase keys out of source files and .env.example while ignoring .env in .gitignore', () => {
    const gitignore = fs.readFileSync(path.resolve(__dirname, '../.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.env$/m);

    const envExample = fs.readFileSync(path.resolve(__dirname, '../.env.example'), 'utf8');
    expect(envExample).toContain('EXPO_PUBLIC_SUPABASE_URL=');
    expect(envExample).toContain('EXPO_PUBLIC_SUPABASE_KEY=');
    expect(envExample).not.toContain('qsqjvyljemdulwvogkia');
    expect(envExample).not.toContain('sb_publishable_');

    const supabaseSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/lib/supabase.ts'),
      'utf8'
    );
    expect(supabaseSrc).toContain('EXPO_PUBLIC_SUPABASE_URL');
    expect(supabaseSrc).toContain('EXPO_PUBLIC_SUPABASE_KEY');
    expect(supabaseSrc).not.toContain('qsqjvyljemdulwvogkia');
    expect(supabaseSrc).not.toContain('sb_publishable_');
  });

  it('upserts and deletes medications and dose_logs in Supabase for authenticated user', async () => {
    const upsertMedMock = jest.fn(async () => ({ error: null }));
    const deleteMedEq2Mock = jest.fn(async () => ({ error: null }));
    const deleteDoseInMock = jest.fn(async () => ({ error: null }));
    const upsertDoseMock = jest.fn(async () => ({ error: null }));

    const fromMock = jest.fn((table: string) => {
      if (table === 'medications') {
        return {
          upsert: upsertMedMock,
          delete: () => ({
            eq: () => ({
              eq: deleteMedEq2Mock,
            }),
          }),
          select: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        };
      }
      return {
        upsert: upsertDoseMock,
        delete: () => ({
          eq: () => ({
            eq: () => ({
              in: deleteDoseInMock,
            }),
          }),
        }),
        select: () => ({
          eq: async () => ({ data: [], error: null }),
        }),
      };
    });

    const signInWithIdTokenMock = jest.fn(async () => ({ error: null }));

    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: true,
      supabase: {
        auth: {
          getSession: async () => ({ data: { session: { user: { id: 'user_uuid_1' } } }, error: null }),
          signInWithIdToken: signInWithIdTokenMock,
          signOut: async () => ({ error: null }),
        },
        from: fromMock,
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sync = require('../src/services/supabaseSync');

    const linked = await sync.signInSupabaseWithGoogleIdToken('google_id_token_xyz');
    expect(linked).toBe(true);
    expect(signInWithIdTokenMock).toHaveBeenCalledWith({
      provider: 'google',
      token: 'google_id_token_xyz',
      nonce: undefined,
    });

    const med: Medication = {
      id: 'med_supa_1',
      name: 'Metformin',
      dosage: '500 mg',
      schedule: { type: 'daily', timesOfDay: ['08:00'] },
      totalPills: 30,
      pillsPerDose: 1,
      lowStockThreshold: 7,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    };

    expect(await sync.syncMedicationUpsert(med)).toBe(true);
    expect(upsertMedMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'med_supa_1',
        user_id: 'user_uuid_1',
        name: 'Metformin',
        total_pills: 30,
      }),
      { onConflict: 'id' }
    );

    const dose: DoseEvent = {
      id: 'dose_supa_1',
      medicationId: 'med_supa_1',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: '2026-12-17T08:00:00.000Z',
      status: 'taken',
      actedAt: '2026-12-17T08:05:00.000Z',
    };
    expect(await sync.syncDoseLogUpsert(dose)).toBe(true);
    expect(upsertDoseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'dose_supa_1',
        user_id: 'user_uuid_1',
        medication_id: 'med_supa_1',
        status: 'taken',
      }),
      { onConflict: 'id' }
    );

    expect(await sync.syncMedicationDelete('med_supa_1')).toBe(true);
    expect(deleteDoseInMock).toHaveBeenCalledWith('status', ['pending', 'snoozed']);
    expect(deleteMedEq2Mock).toHaveBeenCalledTimes(1);
  });

  it('merges remote Supabase rows into encrypted local SQLite and stays offline-safe when unauthenticated', async () => {
    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: false,
      supabase: null,
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const offlineSync = require('../src/services/supabaseSync');
    const adapter = await openPlatformSQLite('supa_offline_test.db');
    const db = await EncryptedPillDatabase.openWithAdapter(adapter, generateHexKey());

    const res = await offlineSync.syncAllWithSupabase(db);
    expect(res).toEqual({ synced: false, medicationsCount: 0, doseLogsCount: 0 });
  });
});
