import { Medication, ScheduleRule } from '../types/models';
import { toDeterministicUuid } from '../utils/uuid';

const DAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function parseTimeOfDay(hhmm: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid time format "${hhmm}". Expected HH:mm.`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Out-of-range time "${hhmm}".`);
  }
  return { hour, minute };
}

export function formatTime12h(dateOrHhmm: Date | string): string {
  let hour: number;
  let minute: number;
  if (typeof dateOrHhmm === 'string') {
    if (dateOrHhmm.includes('T')) {
      const d = new Date(dateOrHhmm);
      hour = d.getHours();
      minute = d.getMinutes();
    } else {
      ({ hour, minute } = parseTimeOfDay(dateOrHhmm));
    }
  } else {
    hour = dateOrHhmm.getHours();
    minute = dateOrHhmm.getMinutes();
  }
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const minStr = minute.toString().padStart(2, '0');
  return `${hour12}:${minStr} ${suffix}`;
}

export function formatScheduleSummary(schedule: ScheduleRule): string {
  if (schedule.type === 'interval_hours') {
    const hrs = schedule.intervalHours ?? 8;
    return `Every ${hrs} hour${hrs === 1 ? '' : 's'}`;
  }

  const times = (schedule.timesOfDay.length > 0 ? schedule.timesOfDay : ['08:00'])
    .map((t) => formatTime12h(t))
    .join(', ');

  if (schedule.type === 'specific_days') {
    const days = [...(schedule.daysOfWeek ?? [])]
      .sort((a, b) => a - b)
      .map((d) => DAY_SHORT_NAMES[d] ?? '')
      .filter(Boolean);
    const dayLabel = days.length > 0 ? days.join(', ') : 'Selected days';
    return `${dayLabel} at ${times}`;
  }

  return `Daily at ${times}`;
}

/**
 * Generates concrete scheduled Date occurrences for a medication within [windowStart, windowEnd],
 * clamped so occurrences earlier than the medication's creation time are never retro-generated.
 */
export function generateScheduledTimestamps(
  medication: Medication,
  windowStart: Date,
  windowEnd: Date
): Date[] {
  if (!medication.isActive) return [];

  const createdMs = new Date(medication.createdAt).getTime();
  // Allow a 60s grace buffer around createdAt in case user schedules "right now"
  const effectiveStartMs = Math.max(windowStart.getTime(), createdMs - 60_000);
  const windowEndMs = windowEnd.getTime();
  if (windowEndMs < effectiveStartMs) return [];

  const results: Date[] = [];
  const seen = new Set<number>();

  const pushIfInWindow = (date: Date) => {
    const ms = date.getTime();
    if (ms >= effectiveStartMs && ms <= windowEndMs && !seen.has(ms)) {
      seen.add(ms);
      results.push(date);
    }
  };

  if (medication.schedule.type === 'interval_hours') {
    const intervalHours = Math.max(1, medication.schedule.intervalHours ?? 8);
    const stepMs = intervalHours * 3600_000;
    const anchorMs = new Date(
      medication.schedule.anchorTimeIso ?? medication.createdAt
    ).getTime();

    let currentMs = anchorMs;
    if (currentMs < effectiveStartMs) {
      const stepsToSkip = Math.floor((effectiveStartMs - currentMs) / stepMs);
      currentMs += stepsToSkip * stepMs;
    }

    // Safety cap to avoid runaway loops on extreme windows
    let guard = 0;
    while (currentMs <= windowEndMs && guard < 2000) {
      pushIfInWindow(new Date(currentMs));
      currentMs += stepMs;
      guard += 1;
    }
  } else {
    const allowedDays =
      medication.schedule.type === 'specific_days'
        ? new Set(medication.schedule.daysOfWeek ?? [])
        : null;

    const times = medication.schedule.timesOfDay.map(parseTimeOfDay);
    const cursor = new Date(effectiveStartMs);
    cursor.setHours(0, 0, 0, 0);

    const endDay = new Date(windowEndMs);
    endDay.setHours(23, 59, 59, 999);

    let guard = 0;
    while (cursor.getTime() <= endDay.getTime() && guard < 400) {
      const dayOfWeek = cursor.getDay();
      if (!allowedDays || allowedDays.has(dayOfWeek)) {
        for (const { hour, minute } of times) {
          const dt = new Date(
            cursor.getFullYear(),
            cursor.getMonth(),
            cursor.getDate(),
            hour,
            minute,
            0,
            0
          );
          pushIfInWindow(dt);
        }
      }
      cursor.setDate(cursor.getDate() + 1);
      guard += 1;
    }
  }

  results.sort((a, b) => a.getTime() - b.getTime());
  return results;
}

export function buildDoseEventId(medicationId: string, scheduledDate: Date): string {
  return toDeterministicUuid(`${medicationId}__${scheduledDate.toISOString()}`);
}
