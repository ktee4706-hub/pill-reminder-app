import * as IntentLauncher from 'expo-intent-launcher';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { DoseEvent, PrivacySettings } from '../types/models';

export const PILL_ALARM_CHANNEL_ID = 'pill_alarm_channel_v1';
export const PILL_ALARM_CATEGORY_ID = 'pill_alarm_actions_v1';

export const NOTIFICATION_ACTION_TAKEN = 'ACTION_TAKEN';
export const NOTIFICATION_ACTION_SNOOZE = 'ACTION_SNOOZE';
export const NOTIFICATION_ACTION_SKIP = 'ACTION_SKIP';

/**
 * Configures foreground notification behavior so alarms always ring & alert visibly
 * even while the app is open on screen.
 */
export function configureNotificationForegroundHandler(): void {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Registers the high-priority Android alarm channel (with DND bypass & alarm audio usage)
 * and interactive notification action buttons (Taken / Snooze / Skip).
 */
export async function initializeNotificationChannelAndCategories(): Promise<void> {
  if (Platform.OS === 'web') return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(PILL_ALARM_CHANNEL_ID, {
      name: 'Medication Alarms (Urgent)',
      description: 'Loud, persistent medication reminders designed to alert through Do Not Disturb when permitted.',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 600, 300, 600, 300, 800],
      enableVibrate: true,
      enableLights: true,
      lightColor: '#1D4ED8',
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      sound: 'default',
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: {
          enforceAudibility: true,
          requestHardwareAudioVideoSynchronization: false,
        },
      },
    });
  }

  await Notifications.setNotificationCategoryAsync(PILL_ALARM_CATEGORY_ID, [
    {
      identifier: NOTIFICATION_ACTION_TAKEN,
      buttonTitle: 'Taken',
      options: { opensAppToForeground: false },
    },
    {
      identifier: NOTIFICATION_ACTION_SNOOZE,
      buttonTitle: 'Snooze 10m',
      options: { opensAppToForeground: false },
    },
    {
      identifier: NOTIFICATION_ACTION_SKIP,
      buttonTitle: 'Skip',
      options: { opensAppToForeground: false, isDestructive: true },
    },
  ]);
}

export async function requestAlarmNotificationPermissions(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
  iosAllowsCriticalAlerts?: boolean;
}> {
  if (Platform.OS === 'web') {
    if (typeof globalThis.Notification !== 'undefined') {
      const permission = await globalThis.Notification.requestPermission();
      return { granted: permission === 'granted', canAskAgain: permission === 'default' };
    }
    return { granted: false, canAskAgain: false };
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing;

  if (!existing.granted) {
    finalStatus = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
        allowCriticalAlerts: true,
        provideAppNotificationSettings: true,
      },
      android: {},
    });
  }

  return {
    granted: finalStatus.granted,
    canAskAgain: finalStatus.canAskAgain,
    iosAllowsCriticalAlerts: finalStatus.ios?.allowsCriticalAlerts ?? undefined,
  };
}

/**
 * Rebuilds local scheduled alarm notifications for upcoming pending/snoozed doses.
 * Caps at 48 upcoming alarms to stay comfortably inside iOS's 64-notification OS limit.
 */
export async function rescheduleAllDoseNotifications(
  doses: DoseEvent[],
  privacy: PrivacySettings,
  now: Date = new Date()
): Promise<number> {
  if (Platform.OS === 'web') return 0;

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    return 0;
  }

  const nowMs = now.getTime();
  const upcoming = doses
    .filter((d) => d.status === 'pending' || d.status === 'snoozed')
    .map((d) => ({
      dose: d,
      fireAtMs: new Date(d.snoozedUntil ?? d.scheduledAt).getTime(),
    }))
    .filter((item) => item.fireAtMs > nowMs + 5_000)
    .sort((a, b) => a.fireAtMs - b.fireAtMs)
    .slice(0, 48);

  let scheduledCount = 0;

  for (const { dose, fireAtMs } of upcoming) {
    const title = privacy.hideMedNameOnLockScreen
      ? 'Medication Reminder'
      : `Time for ${dose.medicationName}`;
    const body = privacy.hideMedNameOnLockScreen
      ? 'Tap to view your scheduled dose and mark Taken or Snooze.'
      : `Dosage: ${dose.dosage}${dose.patientLabel ? ` (${dose.patientLabel})` : ''} • Tap Taken, Snooze, or Skip.`;

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
          categoryIdentifier: PILL_ALARM_CATEGORY_ID,
          sticky: Platform.OS === 'android',
          interruptionLevel: 'timeSensitive',
          data: {
            doseId: dose.id,
            medicationId: dose.medicationId,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(fireAtMs),
          channelId: Platform.OS === 'android' ? PILL_ALARM_CHANNEL_ID : undefined,
        },
      });
      scheduledCount += 1;
    } catch {
      // Do not fail medication save or dose logging if OS notification permission is denied
    }
  }

  return scheduledCount;
}

/**
 * Schedules a local OS notification for the 3-second test alarm and returns its identifier
 * so the shared alarm controller can cancel it if the user stops or closes early.
 */
export async function scheduleTestAlarmNotification(
  privacy: PrivacySettings
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: privacy.hideMedNameOnLockScreen
          ? 'Pill Reminder Test Alarm'
          : 'Test Alarm: Vitamin D3 (1000 IU)',
        body: 'Your loud medication alarm is working properly.',
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        categoryIdentifier: PILL_ALARM_CATEGORY_ID,
        interruptionLevel: 'timeSensitive',
        data: { isTest: true },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3,
        channelId: Platform.OS === 'android' ? PILL_ALARM_CHANNEL_ID : undefined,
      },
    });
    return id;
  } catch {
    return null;
  }
}

export async function cancelScheduledNotificationById(id: string | null): Promise<void> {
  if (Platform.OS === 'web' || !id) return;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}

export async function openDeviceNotificationSettings(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
        {
          extra: {
            'android.provider.extra.APP_PACKAGE': 'com.pillreminder.app',
          },
        }
      );
      return;
    } catch {
      // Fallback to generic app settings
    }
  }
  await Linking.openSettings().catch(() => undefined);
}

export async function openAndroidDndAccessSettings(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync(
        'android.settings.NOTIFICATION_POLICY_ACCESS_SETTINGS'
      );
      return;
    } catch {
      // Fallback to general settings
    }
  }
  await Linking.openSettings().catch(() => undefined);
}

export async function openAndroidExactAlarmSettings(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    try {
      await IntentLauncher.startActivityAsync(
        'android.settings.REQUEST_SCHEDULE_EXACT_ALARM',
        { data: 'package:com.pillreminder.app' }
      );
      return;
    } catch {
      // Fallback to general settings
    }
  }
  await Linking.openSettings().catch(() => undefined);
}
