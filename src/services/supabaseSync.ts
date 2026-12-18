import { getSupabaseConfigDiagnostics, isSupabaseConfigured, supabase } from '../lib/supabase';
import { EncryptedPillDatabase } from '../storage/database';
import { DoseEvent, GoogleAuthProfile, Medication, ScheduleRule } from '../types/models';
import { ensureUuid } from '../utils/uuid';

export interface SupabaseMedicationRow {
  id: string;
  user_id: string;
  name: string;
  dosage: string;
  instructions?: string | null;
  patient_label?: string | null;
  schedule?: ScheduleRule;
  total_pills?: number;
  pills_per_dose?: number;
  low_stock_threshold?: number;
  dose_window_minutes?: number;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SupabaseDoseLogRow {
  id: string;
  user_id: string;
  medication_id: string;
  medication_name?: string;
  dosage?: string;
  patient_label?: string | null;
  scheduled_at: string;
  status: DoseEvent['status'];
  snoozed_until?: string | null;
  acted_at?: string | null;
  notes?: string | null;
}

export type CloudSyncStatus =
  | 'unconfigured'
  | 'unauthenticated'
  | 'syncing'
  | 'synced'
  | 'error';

export interface CloudSyncState {
  status: CloudSyncStatus;
  userId: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  pendingRetry: boolean;
}

function logDebugWarn(message: string, detail?: unknown): void {
  const isDev = typeof __DEV__ === 'undefined' ? true : __DEV__;
  if (isDev) {
    if (detail !== undefined) {
      console.warn(message, detail);
    } else {
      console.warn(message);
    }
  }
}

function buildInitialCloudSyncState(): CloudSyncState {
  const diag = getSupabaseConfigDiagnostics();
  if (!diag.configured) {
    return {
      status: 'unconfigured',
      userId: null,
      lastSyncedAt: null,
      lastError: `Missing ${diag.missingVars.join(' and ')} in app build environment.`,
      pendingRetry: false,
    };
  }
  return {
    status: 'unauthenticated',
    userId: null,
    lastSyncedAt: null,
    lastError: null,
    pendingRetry: false,
  };
}

let cloudSyncState: CloudSyncState = buildInitialCloudSyncState();
const listeners = new Set<(state: CloudSyncState) => void>();
const unsupportedMedicationColumns = new Set<string>();
const unsupportedDoseLogColumns = new Set<string>();

function updateCloudSyncState(patch: Partial<CloudSyncState>): void {
  cloudSyncState = { ...cloudSyncState, ...patch };
  for (const listener of listeners) {
    listener(cloudSyncState);
  }
}

export function getCloudSyncState(): CloudSyncState {
  return cloudSyncState;
}

export function subscribeCloudSyncState(
  listener: (state: CloudSyncState) => void
): () => void {
  listeners.add(listener);
  listener(cloudSyncState);
  return () => {
    listeners.delete(listener);
  };
}

export function resetCloudSyncStateForTest(): void {
  cloudSyncState = buildInitialCloudSyncState();
  listeners.clear();
  unsupportedMedicationColumns.clear();
  unsupportedDoseLogColumns.clear();
}

export function toMedicationRow(med: Medication, userId: string): SupabaseMedicationRow {
  return {
    id: ensureUuid(med.id),
    user_id: ensureUuid(userId),
    name: med.name,
    dosage: med.dosage,
    instructions: med.instructions ?? null,
    patient_label: med.patientLabel ?? null,
    schedule: med.schedule,
    total_pills: med.totalPills,
    pills_per_dose: med.pillsPerDose,
    low_stock_threshold: med.lowStockThreshold,
    dose_window_minutes: med.doseWindowMinutes,
    is_active: med.isActive,
    created_at: med.createdAt,
    updated_at: med.updatedAt,
  };
}

export function fromMedicationRow(
  row: SupabaseMedicationRow,
  existingLocal?: Medication
): Medication {
  return {
    id: existingLocal?.id ?? row.id,
    name: row.name,
    dosage: row.dosage,
    instructions: row.instructions ?? existingLocal?.instructions ?? undefined,
    patientLabel: row.patient_label ?? existingLocal?.patientLabel ?? undefined,
    schedule: row.schedule ?? existingLocal?.schedule ?? { type: 'daily', timesOfDay: ['08:00'] },
    totalPills: row.total_pills ?? existingLocal?.totalPills ?? 0,
    pillsPerDose: row.pills_per_dose ?? existingLocal?.pillsPerDose ?? 1,
    lowStockThreshold: row.low_stock_threshold ?? existingLocal?.lowStockThreshold ?? 7,
    doseWindowMinutes: row.dose_window_minutes ?? existingLocal?.doseWindowMinutes ?? 60,
    isActive: row.is_active ?? existingLocal?.isActive ?? true,
    createdAt: row.created_at ?? existingLocal?.createdAt ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? existingLocal?.updatedAt ?? new Date().toISOString(),
  };
}

export function toDoseLogRow(dose: DoseEvent, userId: string): SupabaseDoseLogRow {
  return {
    id: ensureUuid(dose.id),
    user_id: ensureUuid(userId),
    medication_id: ensureUuid(dose.medicationId),
    medication_name: dose.medicationName,
    dosage: dose.dosage,
    patient_label: dose.patientLabel ?? null,
    scheduled_at: dose.scheduledAt,
    status: dose.status,
    snoozed_until: dose.snoozedUntil ?? null,
    acted_at: dose.actedAt ?? null,
    notes: dose.notes ?? null,
  };
}

export function fromDoseLogRow(row: SupabaseDoseLogRow, existingLocal?: DoseEvent): DoseEvent {
  return {
    id: existingLocal?.id ?? row.id,
    medicationId: existingLocal?.medicationId ?? row.medication_id,
    medicationName: row.medication_name ?? existingLocal?.medicationName ?? 'Medication',
    dosage: row.dosage ?? existingLocal?.dosage ?? '',
    patientLabel: row.patient_label ?? existingLocal?.patientLabel ?? undefined,
    scheduledAt: row.scheduled_at,
    status: row.status,
    snoozedUntil: row.snoozed_until ?? existingLocal?.snoozedUntil ?? undefined,
    actedAt: row.acted_at ?? existingLocal?.actedAt ?? undefined,
    notes: row.notes ?? existingLocal?.notes ?? undefined,
  };
}

function extractMissingColumnFromPgrst204(error: {
  code?: string;
  message?: string;
}): string | null {
  if (error.code !== 'PGRST204' && !error.message?.includes('schema cache')) {
    return null;
  }
  const match = /Could not find the ['"]([^'"]+)['"] column/.exec(error.message || '');
  return match ? match[1] : null;
}

function omitColumns<T extends object>(rows: T[], excluded: Set<string>): Record<string, unknown>[] {
  return rows.map((row) => {
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row as Record<string, unknown>)) {
      if (!excluded.has(key)) {
        copy[key] = value;
      }
    }
    return copy;
  });
}

async function upsertRowsWithSchemaFallback(
  table: 'medications' | 'dose_logs',
  rows: (SupabaseMedicationRow | SupabaseDoseLogRow)[],
  unsupportedCols: Set<string>
): Promise<{ error: { code?: string; message: string } | null }> {
  if (!supabase || rows.length === 0) return { error: null };

  // Retry stripping any optional columns reported missing by PostgREST (PGRST204)
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const payload = omitColumns(rows, unsupportedCols);
    const { error } = await supabase
      .from(table)
      .upsert(payload.length === 1 ? payload[0] : payload, { onConflict: 'id' });

    if (!error) {
      return { error: null };
    }

    const missingCol = extractMissingColumnFromPgrst204(error);
    if (
      missingCol &&
      missingCol !== 'id' &&
      missingCol !== 'user_id' &&
      !unsupportedCols.has(missingCol)
    ) {
      unsupportedCols.add(missingCol);
      logDebugWarn(
        `[Supabase] Column "${missingCol}" missing in "${table}" schema cache; omitting and retrying.`
      );
      continue;
    }

    return { error };
  }

  return { error: { code: 'PGRST204', message: `Exceeded schema retry limit for ${table}.` } };
}

async function getAuthenticatedUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) {
    const diag = getSupabaseConfigDiagnostics();
    updateCloudSyncState({
      status: 'unconfigured',
      userId: null,
      lastError: `Missing ${diag.missingVars.join(' and ')} in app build environment.`,
    });
    return null;
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      updateCloudSyncState({
        status: 'error',
        userId: null,
        lastError: `Supabase session check failed: ${error.message}`,
      });
      return null;
    }
    const uid = data.session?.user?.id ?? null;
    if (!uid) {
      updateCloudSyncState({
        status: 'unauthenticated',
        userId: null,
      });
      return null;
    }
    return uid;
  } catch (err) {
    updateCloudSyncState({
      status: 'error',
      userId: null,
      lastError: err instanceof Error ? err.message : 'Unable to check Supabase session.',
      pendingRetry: true,
    });
    return null;
  }
}

export async function signInSupabaseWithGoogleIdToken(
  idToken?: string,
  nonce?: string
): Promise<{ ok: boolean; userId: string | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    const diag = getSupabaseConfigDiagnostics();
    const message = `Missing ${diag.missingVars.join(' and ')} in app build environment.`;
    updateCloudSyncState({ status: 'unconfigured', userId: null, lastError: message });
    return { ok: false, userId: null, error: message };
  }

  if (!idToken) {
    const message =
      'Google Sign-In did not return an ID token. Check Web Client ID configuration.';
    updateCloudSyncState({ status: 'unauthenticated', userId: null, lastError: message });
    return { ok: false, userId: null, error: message };
  }

  try {
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
      nonce,
    });
    if (error) {
      const message = `Supabase Google Auth failed: ${error.message}`;
      logDebugWarn('[Supabase]', message);
      updateCloudSyncState({
        status: 'error',
        userId: null,
        lastError: message,
        pendingRetry: false,
      });
      return { ok: false, userId: null, error: message };
    }
    const uid = data?.user?.id ?? data?.session?.user?.id ?? null;
    updateCloudSyncState({
      status: uid ? 'synced' : 'unauthenticated',
      userId: uid,
      lastError: null,
    });
    return { ok: Boolean(uid), userId: uid, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Supabase sign-in failed.';
    logDebugWarn('[Supabase] Google ID token sign-in error:', message);
    updateCloudSyncState({
      status: 'error',
      userId: null,
      lastError: message,
      pendingRetry: true,
    });
    return { ok: false, userId: null, error: message };
  }
}

/**
 * Ensures an active Supabase Auth session exists when the user has a saved Google profile,
 * automatically bridging a stored Google ID token if Supabase session is missing.
 */
export async function ensureSupabaseSessionFromProfile(
  profile: GoogleAuthProfile | null
): Promise<string | null> {
  const existingUid = await getAuthenticatedUserId();
  if (existingUid) return existingUid;
  if (!isSupabaseConfigured || !supabase || !profile) return null;

  if (profile.idToken) {
    const res = await signInSupabaseWithGoogleIdToken(profile.idToken);
    return res.userId;
  }

  updateCloudSyncState({
    status: 'unauthenticated',
    userId: null,
    lastError: 'Google session requires re-authentication for background sync.',
  });
  return null;
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore offline sign-out errors
  } finally {
    if (isSupabaseConfigured) {
      updateCloudSyncState({
        status: 'unauthenticated',
        userId: null,
        lastSyncedAt: null,
        lastError: null,
        pendingRetry: false,
      });
    }
  }
}

export async function syncMedicationUpsert(med: Medication): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    if (isSupabaseConfigured) {
      updateCloudSyncState({ pendingRetry: true });
    }
    return false;
  }

  try {
    const { error } = await upsertRowsWithSchemaFallback(
      'medications',
      [toMedicationRow(med, userId)],
      unsupportedMedicationColumns
    );
    if (error) {
      const message = `Supabase medications write failed (${error.code || 'error'}): ${error.message}`;
      logDebugWarn('[Supabase]', message);
      updateCloudSyncState({
        status: 'error',
        userId,
        lastError: message,
        pendingRetry: true,
      });
      return false;
    }
    updateCloudSyncState({
      status: 'synced',
      userId,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error syncing medication.';
    logDebugWarn('[Supabase]', message);
    updateCloudSyncState({
      status: 'error',
      userId,
      lastError: message,
      pendingRetry: true,
    });
    return false;
  }
}

export async function syncMedicationDelete(medicationId: string): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    if (isSupabaseConfigured) {
      updateCloudSyncState({ pendingRetry: true });
    }
    return false;
  }

  try {
    const remoteMedicationId = ensureUuid(medicationId);
    const doseDelRes = await supabase
      .from('dose_logs')
      .delete()
      .eq('medication_id', remoteMedicationId)
      .eq('user_id', userId)
      .in('status', ['pending', 'snoozed']);

    if (doseDelRes.error) {
      logDebugWarn('[Supabase] dose_logs delete error:', doseDelRes.error.message);
    }

    const { error } = await supabase
      .from('medications')
      .delete()
      .eq('id', remoteMedicationId)
      .eq('user_id', userId);

    if (error) {
      const message = `Supabase medication delete failed (${error.code || 'error'}): ${error.message}`;
      logDebugWarn('[Supabase]', message);
      updateCloudSyncState({
        status: 'error',
        userId,
        lastError: message,
        pendingRetry: true,
      });
      return false;
    }
    updateCloudSyncState({
      status: 'synced',
      userId,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error deleting medication.';
    logDebugWarn('[Supabase]', message);
    updateCloudSyncState({
      status: 'error',
      userId,
      lastError: message,
      pendingRetry: true,
    });
    return false;
  }
}

export async function syncDoseLogUpsert(
  dose: DoseEvent,
  parentMedication?: Medication | null
): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    if (isSupabaseConfigured) {
      updateCloudSyncState({ pendingRetry: true });
    }
    return false;
  }

  try {
    let { error } = await upsertRowsWithSchemaFallback(
      'dose_logs',
      [toDoseLogRow(dose, userId)],
      unsupportedDoseLogColumns
    );

    if (error?.code === '23503' && parentMedication) {
      await upsertRowsWithSchemaFallback(
        'medications',
        [toMedicationRow(parentMedication, userId)],
        unsupportedMedicationColumns
      );
      ({ error } = await upsertRowsWithSchemaFallback(
        'dose_logs',
        [toDoseLogRow(dose, userId)],
        unsupportedDoseLogColumns
      ));
    }

    if (error) {
      const message = `Supabase dose_logs write failed (${error.code || 'error'}): ${error.message}`;
      logDebugWarn('[Supabase]', message);
      updateCloudSyncState({
        status: 'error',
        userId,
        lastError: message,
        pendingRetry: true,
      });
      return false;
    }
    updateCloudSyncState({
      status: 'synced',
      userId,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error syncing dose log.';
    logDebugWarn('[Supabase]', message);
    updateCloudSyncState({
      status: 'error',
      userId,
      lastError: message,
      pendingRetry: true,
    });
    return false;
  }
}

/**
 * Pulls remote medications and dose_logs for the signed-in user into encrypted local SQLite,
 * and pushes any locally created or newer records to Supabase.
 */
export async function syncAllWithSupabase(db: EncryptedPillDatabase): Promise<{
  synced: boolean;
  medicationsCount: number;
  doseLogsCount: number;
  error: string | null;
}> {
  const profile = await db.getGoogleAuthProfile();
  const userId = await ensureSupabaseSessionFromProfile(profile);
  if (!supabase || !userId) {
    return {
      synced: false,
      medicationsCount: 0,
      doseLogsCount: 0,
      error: cloudSyncState.lastError,
    };
  }

  updateCloudSyncState({ status: 'syncing', userId, lastError: null });

  try {
    const [remoteMedsRes, remoteDosesRes] = await Promise.all([
      supabase.from('medications').select('*').eq('user_id', userId),
      supabase.from('dose_logs').select('*').eq('user_id', userId),
    ]);

    if (remoteMedsRes.error || remoteDosesRes.error) {
      const errMsg =
        remoteMedsRes.error?.message ||
        remoteDosesRes.error?.message ||
        'Failed to read Supabase tables.';
      const fullMsg = `Supabase sync read failed: ${errMsg}`;
      logDebugWarn('[Supabase]', fullMsg);
      updateCloudSyncState({
        status: 'error',
        userId,
        lastError: fullMsg,
        pendingRetry: true,
      });
      return { synced: false, medicationsCount: 0, doseLogsCount: 0, error: fullMsg };
    }

    const localMeds = await db.getAllMedications();
    const localMedBySyncUuid = new Map(localMeds.map((m) => [ensureUuid(m.id), m]));
    const remoteMeds = (remoteMedsRes.data ?? []) as SupabaseMedicationRow[];
    const remoteMedMap = new Map(remoteMeds.map((r) => [ensureUuid(r.id), r]));

    for (const row of remoteMeds) {
      const localMed = localMedBySyncUuid.get(ensureUuid(row.id));
      const remoteMed = fromMedicationRow(row, localMed);
      if (
        !localMed ||
        (row.updated_at &&
          new Date(remoteMed.updatedAt).getTime() > new Date(localMed.updatedAt).getTime())
      ) {
        await db.saveMedication(remoteMed);
      }
    }

    const medsToPush: SupabaseMedicationRow[] = [];
    for (const localMed of localMeds) {
      const remoteRow = remoteMedMap.get(ensureUuid(localMed.id));
      if (
        !remoteRow ||
        (remoteRow.updated_at &&
          new Date(localMed.updatedAt).getTime() > new Date(remoteRow.updated_at).getTime())
      ) {
        medsToPush.push(toMedicationRow(localMed, userId));
      }
    }
    if (medsToPush.length > 0) {
      const pushMedsRes = await upsertRowsWithSchemaFallback(
        'medications',
        medsToPush,
        unsupportedMedicationColumns
      );
      if (pushMedsRes.error) {
        const fullMsg = `Supabase medications push failed (${pushMedsRes.error.code || 'error'}): ${pushMedsRes.error.message}`;
        logDebugWarn('[Supabase]', fullMsg);
        updateCloudSyncState({
          status: 'error',
          userId,
          lastError: fullMsg,
          pendingRetry: true,
        });
        return { synced: false, medicationsCount: 0, doseLogsCount: 0, error: fullMsg };
      }
    }

    const localDoses = await db.getAllDoseEvents();
    const localDoseBySyncUuid = new Map(localDoses.map((d) => [ensureUuid(d.id), d]));
    const remoteDoses = (remoteDosesRes.data ?? []) as SupabaseDoseLogRow[];
    const remoteDoseMap = new Map(remoteDoses.map((r) => [ensureUuid(r.id), r]));

    for (const row of remoteDoses) {
      const localDose = localDoseBySyncUuid.get(ensureUuid(row.id));
      const remoteDose = fromDoseLogRow(row, localDose);
      if (!localDose || (localDose.status === 'pending' && remoteDose.status !== 'pending')) {
        await db.upsertDoseEvent(remoteDose);
      }
    }

    const dosesToPush = localDoses
      .filter((localDose) => {
        const remoteRow = remoteDoseMap.get(ensureUuid(localDose.id));
        if (!remoteRow) return true;
        if (remoteRow.status === 'pending' && localDose.status !== 'pending') return true;
        if (
          localDose.actedAt &&
          (!remoteRow.acted_at ||
            new Date(localDose.actedAt).getTime() > new Date(remoteRow.acted_at).getTime())
        ) {
          return true;
        }
        return false;
      })
      .map((d) => toDoseLogRow(d, userId));

    if (dosesToPush.length > 0) {
      const pushDosesRes = await upsertRowsWithSchemaFallback(
        'dose_logs',
        dosesToPush,
        unsupportedDoseLogColumns
      );
      if (pushDosesRes.error) {
        const fullMsg = `Supabase dose_logs push failed (${pushDosesRes.error.code || 'error'}): ${pushDosesRes.error.message}`;
        logDebugWarn('[Supabase]', fullMsg);
        updateCloudSyncState({
          status: 'error',
          userId,
          lastError: fullMsg,
          pendingRetry: true,
        });
        return { synced: false, medicationsCount: 0, doseLogsCount: 0, error: fullMsg };
      }
    }

    const syncedAt = new Date().toISOString();
    updateCloudSyncState({
      status: 'synced',
      userId,
      lastSyncedAt: syncedAt,
      lastError: null,
      pendingRetry: false,
    });

    return {
      synced: true,
      medicationsCount: Math.max(remoteMeds.length, localMeds.length),
      doseLogsCount: Math.max(remoteDoses.length, localDoses.length),
      error: null,
    };
  } catch (err) {
    const fullMsg =
      err instanceof Error ? `Supabase sync error: ${err.message}` : 'Supabase sync failed.';
    logDebugWarn('[Supabase]', fullMsg);
    updateCloudSyncState({
      status: 'error',
      userId,
      lastError: fullMsg,
      pendingRetry: true,
    });
    return { synced: false, medicationsCount: 0, doseLogsCount: 0, error: fullMsg };
  }
}
