export type ScheduleType = 'daily' | 'specific_days' | 'interval_hours';

export interface ScheduleRule {
  type: ScheduleType;
  /** 24-hour "HH:mm" strings used for 'daily' and 'specific_days' schedules. */
  timesOfDay: string[];
  /** Day numbers 0 (Sunday) through 6 (Saturday) used for 'specific_days'. */
  daysOfWeek?: number[];
  /** Hour interval (e.g. 6, 8, 12) used for 'interval_hours'. */
  intervalHours?: number;
  /** ISO timestamp anchor from which interval doses repeat. */
  anchorTimeIso?: string;
}

export interface Medication {
  id: string;
  name: string;
  dosage: string;
  instructions?: string;
  /** Optional label for family care (e.g., "Self", "Mom", "Dad"). */
  patientLabel?: string;
  schedule: ScheduleRule;
  totalPills: number;
  pillsPerDose: number;
  lowStockThreshold: number;
  /** Grace window in minutes after scheduled time before auto-marking Missed. */
  doseWindowMinutes: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DoseStatus = 'pending' | 'snoozed' | 'taken' | 'skipped' | 'missed';

export interface DoseEvent {
  id: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  patientLabel?: string;
  scheduledAt: string;
  status: DoseStatus;
  snoozedUntil?: string;
  actedAt?: string;
  notes?: string;
}

export interface PrivacySettings {
  hideMedNameOnLockScreen: boolean;
  offlineOnlyMode: boolean;
  snoozeMinutes: number;
  defaultDoseWindowMinutes: number;
}

export interface GoogleAuthProfile {
  id: string;
  email: string;
  name: string;
  picture?: string;
  idToken?: string;
  signedInAt: string;
  verifiedByServer: boolean;
}

export interface RefillAlert {
  medicationId: string;
  medicationName: string;
  remainingPills: number;
  lowStockThreshold: number;
  isOutOfStock: boolean;
}

export interface DoctorReportSummary {
  generatedAt: string;
  rangeDays: number | null;
  patientName?: string;
  adherencePercent: number;
  takenCount: number;
  missedCount: number;
  skippedCount: number;
  pendingCount: number;
  activeMedications: Medication[];
  lowStockAlerts: RefillAlert[];
  recentHistory: DoseEvent[];
}
