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
    const upsertMedMock = jest.fn(async (_payload: Record<string, unknown>) => ({ error: null }));
    const deleteMedEq2Mock = jest.fn(async () => ({ error: null }));
    const deleteDoseInMock = jest.fn(async () => ({ error: null }));
    const upsertDoseMock = jest.fn(async (_payload: Record<string, unknown>) => ({ error: null }));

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

    const userUuid = '11111111-2222-4333-8444-555555555555';
    const signInWithIdTokenMock = jest.fn(async () => ({
      data: { user: { id: userUuid }, session: null },
      error: null,
    }));

    const med: Medication = {
      id: 'med_1797613390156_l05b7',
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

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: true,
      getSupabaseConfigDiagnostics: () => ({
        configured: true,
        missingVars: [],
        hasUrl: true,
        hasKey: true,
      }),
      supabase: {
        auth: {
          getSession: async () => ({ data: { session: { user: { id: userUuid } } }, error: null }),
          signInWithIdToken: signInWithIdTokenMock,
          signOut: async () => ({ error: null }),
        },
        from: fromMock,
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sync = require('../src/services/supabaseSync');

    const linked = await sync.signInSupabaseWithGoogleIdToken('google_id_token_xyz');
    expect(linked).toEqual({ ok: true, userId: userUuid, error: null });
    expect(signInWithIdTokenMock).toHaveBeenCalledWith({
      provider: 'google',
      token: 'google_id_token_xyz',
      nonce: undefined,
    });

    expect(await sync.syncMedicationUpsert(med)).toBe(true);
    const syncedMedPayload = upsertMedMock.mock.calls[0][0] as Record<string, unknown>;
    expect(syncedMedPayload.id).toMatch(uuidRegex);
    expect(syncedMedPayload.user_id).toBe(userUuid);
    expect(syncedMedPayload.name).toBe('Metformin');
    expect(syncedMedPayload.total_pills).toBe(30);

    const dose: DoseEvent = {
      id: 'med_1797613390156_l05b7__2026-12-17T08:00:00.000Z',
      medicationId: 'med_1797613390156_l05b7',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: '2026-12-17T08:00:00.000Z',
      status: 'taken',
      actedAt: '2026-12-17T08:05:00.000Z',
    };
    expect(await sync.syncDoseLogUpsert(dose)).toBe(true);
    const syncedDosePayload = upsertDoseMock.mock.calls[0][0] as Record<string, unknown>;
    expect(syncedDosePayload.id).toMatch(uuidRegex);
    expect(syncedDosePayload.medication_id).toBe(syncedMedPayload.id);
    expect(syncedDosePayload.user_id).toBe(userUuid);
    expect(syncedDosePayload.status).toBe('taken');

    expect(await sync.syncMedicationDelete('med_1797613390156_l05b7')).toBe(true);
    expect(deleteDoseInMock).toHaveBeenCalledWith('status', ['pending', 'snoozed']);
    expect(deleteMedEq2Mock).toHaveBeenCalledTimes(1);
  });

  it('surfaces unconfigured env vars and RLS errors cleanly while keeping local SQLite intact', async () => {
    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: false,
      getSupabaseConfigDiagnostics: () => ({
        configured: false,
        missingVars: ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY'],
        hasUrl: false,
        hasKey: false,
      }),
      supabase: null,
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const offlineSync = require('../src/services/supabaseSync');
    const adapter = await openPlatformSQLite('supa_offline_test.db');
    const db = await EncryptedPillDatabase.openWithAdapter(adapter, generateHexKey());

    const res = await offlineSync.syncAllWithSupabase(db);
    expect(res.synced).toBe(false);
    expect(res.error).toContain('EXPO_PUBLIC_SUPABASE_URL');
    expect(offlineSync.getCloudSyncState().status).toBe('unconfigured');

    jest.resetModules();

    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: true,
      getSupabaseConfigDiagnostics: () => ({
        configured: true,
        missingVars: [],
        hasUrl: true,
        hasKey: true,
      }),
      supabase: {
        auth: {
          getSession: async () => ({
            data: { session: { user: { id: 'user_uuid_rls' } } },
            error: null,
          }),
          signInWithIdToken: async () => ({
            data: { user: null, session: null },
            error: { message: 'Unacceptable audience in id_token' },
          }),
        },
        from: () => ({
          upsert: async () => ({
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "medications"',
            },
          }),
        }),
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rlsSync = require('../src/services/supabaseSync');
    const authRes = await rlsSync.signInSupabaseWithGoogleIdToken('bad_token');
    expect(authRes.ok).toBe(false);
    expect(authRes.error).toContain('Unacceptable audience in id_token');

    const ok = await rlsSync.syncMedicationUpsert({
      id: 'med_rls',
      name: 'Aspirin',
      dosage: '81 mg',
      schedule: { type: 'daily', timesOfDay: ['08:00'] },
      totalPills: 30,
      pillsPerDose: 1,
      lowStockThreshold: 5,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    });
    expect(ok).toBe(false);
    const state = rlsSync.getCloudSyncState();
    expect(state.status).toBe('error');
    expect(state.pendingRetry).toBe(true);
    expect(state.lastError).toContain('row-level security policy');
  });

  it('recovers from PGRST204 missing column (e.g. dose_window_minutes) by stripping and retrying', async () => {
    const medPayloads: Record<string, unknown>[] = [];
    let medCall = 0;

    jest.doMock('../src/lib/supabase', () => ({
      isSupabaseConfigured: true,
      getSupabaseConfigDiagnostics: () => ({
        configured: true,
        missingVars: [],
        hasUrl: true,
        hasKey: true,
      }),
      supabase: {
        auth: {
          getSession: async () => ({
            data: { session: { user: { id: 'user_uuid_pgrst' } } },
            error: null,
          }),
        },
        from: (table: string) => ({
          upsert: async (payload: Record<string, unknown>) => {
            if (table === 'medications') {
              medCall += 1;
              medPayloads.push(payload);
              if (medCall === 1) {
                return {
                  error: {
                    code: 'PGRST204',
                    message:
                      'Could not find the "dose_window_minutes" column of "medications" in the schema cache',
                  },
                };
              }
            }
            return { error: null };
          },
        }),
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const schemaSync = require('../src/services/supabaseSync');
    const med: Medication = {
      id: 'med_pgrst_1',
      name: 'Lisinopril',
      dosage: '10 mg',
      schedule: { type: 'daily', timesOfDay: ['08:00'] },
      totalPills: 30,
      pillsPerDose: 1,
      lowStockThreshold: 7,
      doseWindowMinutes: 60,
      isActive: true,
      createdAt: '2026-12-18T08:00:00.000Z',
      updatedAt: '2026-12-18T08:00:00.000Z',
    };

    const ok = await schemaSync.syncMedicationUpsert(med);
    expect(ok).toBe(true);
    expect(medPayloads).toHaveLength(2);
    expect(medPayloads[0]).toHaveProperty('dose_window_minutes', 60);
    expect(medPayloads[1]).not.toHaveProperty('dose_window_minutes');
    expect(schemaSync.getCloudSyncState().status).toBe('synced');
  });

  it('keeps SettingsScreen, OfflineStatusBanner, and App.tsx free of manual sync or Supabase UI text', () => {
    const settingsSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/screens/SettingsScreen.tsx'),
      'utf8'
    );
    const bannerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/OfflineStatusBanner.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');

    for (const content of [settingsSrc, bannerSrc]) {
      expect(content).not.toContain('Supabase');
      expect(content).not.toContain('Cloud Sync');
      expect(content).not.toContain('Sync Cloud Data');
    }
    expect(appSrc).not.toContain('Cloud Sync');
    expect(appSrc).not.toContain('with Supabase');
  });

  it('generates valid RFC 4122 UUIDs and preserves already-valid UUIDs across medications and dose_logs', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ensureUuid, generateUuidV4, isValidUuid } = require('../src/utils/uuid');
    const generated = generateUuidV4();
    expect(isValidUuid(generated)).toBe(true);
    expect(ensureUuid(generated.toUpperCase())).toBe(generated);

    const legacyUuidA = ensureUuid('med_1797613390156_l05b7');
    const legacyUuidB = ensureUuid('med_1797613390156_l05b7');
    expect(isValidUuid(legacyUuidA)).toBe(true);
    expect(legacyUuidA).toBe(legacyUuidB);
    expect(legacyUuidA).not.toContain('med_');
  });
});
