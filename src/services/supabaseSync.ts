import { supabase } from '../lib/supabase';
import { EncryptedPillDatabase } from '../storage/database';
import { DoseEvent, Medication, ScheduleRule } from '../types/models';

export interface SupabaseMedicationRow {
  id: string;
  user_id: string;
  name: string;
  dosage: string;
  instructions: string | null;
  patient_label: string | null;
  schedule: ScheduleRule;
  total_pills: number;
  pills_per_dose: number;
  low_stock_threshold: number;
  dose_window_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupabaseDoseLogRow {
  id: string;
  user_id: string;
  medication_id: string;
  medication_name: string;
  dosage: string;
  patient_label: string | null;
  scheduled_at: string;
  status: DoseEvent['status'];
  snoozed_until: string | null;
  acted_at: string | null;
  notes: string | null;
}

export function toMedicationRow(med: Medication, userId: string): SupabaseMedicationRow {
  return {
    id: med.id,
    user_id: userId,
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

export function fromMedicationRow(row: SupabaseMedicationRow): Medication {
  return {
    id: row.id,
    name: row.name,
    dosage: row.dosage,
    instructions: row.instructions ?? undefined,
    patientLabel: row.patient_label ?? undefined,
    schedule: row.schedule,
    totalPills: row.total_pills,
    pillsPerDose: row.pills_per_dose,
    lowStockThreshold: row.low_stock_threshold,
    doseWindowMinutes: row.dose_window_minutes,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toDoseLogRow(dose: DoseEvent, userId: string): SupabaseDoseLogRow {
  return {
    id: dose.id,
    user_id: userId,
    medication_id: dose.medicationId,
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

export function fromDoseLogRow(row: SupabaseDoseLogRow): DoseEvent {
  return {
    id: row.id,
    medicationId: row.medication_id,
    medicationName: row.medication_name,
    dosage: row.dosage,
    patientLabel: row.patient_label ?? undefined,
    scheduledAt: row.scheduled_at,
    status: row.status,
    snoozedUntil: row.snoozed_until ?? undefined,
    actedAt: row.acted_at ?? undefined,
    notes: row.notes ?? undefined,
  };
}

async function getAuthenticatedUserId(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user?.id) return null;
    return data.session.user.id;
  } catch {
    return null;
  }
}

export async function signInSupabaseWithGoogleIdToken(
  idToken?: string,
  nonce?: string
): Promise<boolean> {
  if (!supabase || !idToken) return false;
  try {
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
      nonce,
    });
    if (error) {
      console.warn('[Supabase] Google ID token sign-in skipped:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(
      '[Supabase] Google ID token sign-in error:',
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore offline sign-out errors
  }
}

export async function syncMedicationUpsert(med: Medication): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) return false;

  try {
    const { error } = await supabase
      .from('medications')
      .upsert(toMedicationRow(med, userId), { onConflict: 'id' });
    if (error) {
      console.warn('[Supabase] medications upsert error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncMedicationDelete(medicationId: string): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) return false;

  try {
    await supabase
      .from('dose_logs')
      .delete()
      .eq('medication_id', medicationId)
      .eq('user_id', userId)
      .in('status', ['pending', 'snoozed']);

    const { error } = await supabase
      .from('medications')
      .delete()
      .eq('id', medicationId)
      .eq('user_id', userId);

    if (error) {
      console.warn('[Supabase] medications delete error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function syncDoseLogUpsert(dose: DoseEvent): Promise<boolean> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) return false;

  try {
    const { error } = await supabase
      .from('dose_logs')
      .upsert(toDoseLogRow(dose, userId), { onConflict: 'id' });
    if (error) {
      console.warn('[Supabase] dose_logs upsert error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Pulls remote medications and dose_logs for the signed-in user into encrypted local SQLite,
 * and pushes any locally created records that don't yet exist on Supabase.
 */
export async function syncAllWithSupabase(db: EncryptedPillDatabase): Promise<{
  synced: boolean;
  medicationsCount: number;
  doseLogsCount: number;
}> {
  const userId = await getAuthenticatedUserId();
  if (!supabase || !userId) {
    return { synced: false, medicationsCount: 0, doseLogsCount: 0 };
  }

  try {
    const [remoteMedsRes, remoteDosesRes] = await Promise.all([
      supabase.from('medications').select('*').eq('user_id', userId),
      supabase.from('dose_logs').select('*').eq('user_id', userId),
    ]);

    if (remoteMedsRes.error || remoteDosesRes.error) {
      return { synced: false, medicationsCount: 0, doseLogsCount: 0 };
    }

    const localMeds = await db.getAllMedications();
    const localMedMap = new Map(localMeds.map((m) => [m.id, m]));
    const remoteMeds = (remoteMedsRes.data ?? []) as SupabaseMedicationRow[];

    for (const row of remoteMeds) {
      const remoteMed = fromMedicationRow(row);
      const localMed = localMedMap.get(remoteMed.id);
      if (!localMed || new Date(remoteMed.updatedAt).getTime() > new Date(localMed.updatedAt).getTime()) {
        await db.saveMedication(remoteMed);
      }
    }

    const remoteMedIds = new Set(remoteMeds.map((r) => r.id));
    for (const localMed of localMeds) {
      if (!remoteMedIds.has(localMed.id)) {
        await supabase
          .from('medications')
          .upsert(toMedicationRow(localMed, userId), { onConflict: 'id' });
      }
    }

    const localDoses = await db.getAllDoseEvents();
    const localDoseMap = new Map(localDoses.map((d) => [d.id, d]));
    const remoteDoses = (remoteDosesRes.data ?? []) as SupabaseDoseLogRow[];

    for (const row of remoteDoses) {
      const remoteDose = fromDoseLogRow(row);
      const localDose = localDoseMap.get(remoteDose.id);
      if (!localDose || (localDose.status === 'pending' && remoteDose.status !== 'pending')) {
        await db.upsertDoseEvent(remoteDose);
      }
    }

    const remoteDoseIds = new Set(remoteDoses.map((r) => r.id));
    const unsyncedLocalDoses = localDoses
      .filter((d) => !remoteDoseIds.has(d.id))
      .map((d) => toDoseLogRow(d, userId));
    if (unsyncedLocalDoses.length > 0) {
      await supabase.from('dose_logs').upsert(unsyncedLocalDoses, { onConflict: 'id' });
    }

    return {
      synced: true,
      medicationsCount: remoteMeds.length,
      doseLogsCount: remoteDoses.length,
    };
  } catch {
    return { synced: false, medicationsCount: 0, doseLogsCount: 0 };
  }
}
