import { EncryptedPillDatabase } from '../storage/database';
import { DoseEvent, Medication, RefillAlert } from '../types/models';
import { buildDoseEventId, generateScheduledTimestamps } from './scheduler';

/**
 * Synchronizes upcoming and due dose occurrences into the encrypted database,
 * and automatically marks any pending/snoozed doses as 'missed' once their grace window passes.
 */
export async function syncDosesAndDetectMissed(
  db: EncryptedPillDatabase,
  now: Date = new Date(),
  lookaheadHours = 48
): Promise<{
  medications: Medication[];
  doses: DoseEvent[];
  newlyMissedCount: number;
  newlyMissedDoses: DoseEvent[];
  refillAlerts: RefillAlert[];
}> {
  const medications = await db.getAllMedications();
  const windowStart = new Date(now.getTime() - 7 * 24 * 3600_000);
  const windowEnd = new Date(now.getTime() + lookaheadHours * 3600_000);

  const medById = new Map<string, Medication>();
  for (const med of medications) {
    medById.set(med.id, med);
    if (!med.isActive) continue;

    const occurrences = generateScheduledTimestamps(med, windowStart, windowEnd);
    for (const scheduledDate of occurrences) {
      const id = buildDoseEventId(med.id, scheduledDate);
      await db.insertDoseEventIfAbsent({
        id,
        medicationId: med.id,
        medicationName: med.name,
        dosage: med.dosage,
        patientLabel: med.patientLabel,
        scheduledAt: scheduledDate.toISOString(),
        status: 'pending',
      });
    }
  }

  const pendingOrSnoozed = await db.getDoseEventsByStatus(['pending', 'snoozed']);
  const newlyMissedDoses: DoseEvent[] = [];

  for (const dose of pendingOrSnoozed) {
    const med = medById.get(dose.medicationId);
    const windowMinutes = med?.doseWindowMinutes ?? 60;
    const referenceMs = dose.snoozedUntil
      ? new Date(dose.snoozedUntil).getTime()
      : new Date(dose.scheduledAt).getTime();
    const deadlineMs = referenceMs + windowMinutes * 60_000;

    if (now.getTime() > deadlineMs) {
      const missedDose: DoseEvent = {
        ...dose,
        status: 'missed',
        snoozedUntil: undefined,
      };
      await db.upsertDoseEvent(missedDose);
      newlyMissedDoses.push(missedDose);
    }
  }

  const doses = await db.getAllDoseEvents();
  const refillAlerts = computeLowStockAlerts(medications);

  return {
    medications,
    doses,
    newlyMissedCount: newlyMissedDoses.length,
    newlyMissedDoses,
    refillAlerts,
  };
}

export function computeLowStockAlerts(medications: Medication[]): RefillAlert[] {
  return medications
    .filter((m) => m.isActive && m.totalPills <= m.lowStockThreshold)
    .map((m) => ({
      medicationId: m.id,
      medicationName: m.name,
      remainingPills: m.totalPills,
      lowStockThreshold: m.lowStockThreshold,
      isOutOfStock: m.totalPills <= 0,
    }))
    .sort((a, b) => a.remainingPills - b.remainingPills);
}

/**
 * Returns today's doses and any still-actionable (pending/snoozed) doses sorted earliest-first.
 */
export function selectActionableAndTodayDoses(
  doses: DoseEvent[],
  now: Date = new Date()
): { dueNow: DoseEvent[]; upcomingToday: DoseEvent[]; completedToday: DoseEvent[] } {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const nowMs = now.getTime();

  const dueNow: DoseEvent[] = [];
  const upcomingToday: DoseEvent[] = [];
  const completedToday: DoseEvent[] = [];

  for (const dose of doses) {
    const schedMs = new Date(dose.scheduledAt).getTime();
    const effectiveDueMs = dose.snoozedUntil ? new Date(dose.snoozedUntil).getTime() : schedMs;

    if (dose.status === 'pending' || dose.status === 'snoozed') {
      if (effectiveDueMs <= nowMs + 15 * 60_000) {
        dueNow.push(dose);
      } else if (schedMs >= startOfDay && schedMs <= endOfDay) {
        upcomingToday.push(dose);
      }
    } else if (schedMs >= startOfDay && schedMs <= endOfDay) {
      completedToday.push(dose);
    }
  }

  const byEffectiveAsc = (a: DoseEvent, b: DoseEvent) => {
    const aMs = new Date(a.snoozedUntil ?? a.scheduledAt).getTime();
    const bMs = new Date(b.snoozedUntil ?? b.scheduledAt).getTime();
    return aMs - bMs;
  };

  dueNow.sort(byEffectiveAsc);
  upcomingToday.sort(byEffectiveAsc);
  completedToday.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());

  return { dueNow, upcomingToday, completedToday };
}
