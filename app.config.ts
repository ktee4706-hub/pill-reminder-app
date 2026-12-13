import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Pill Reminder',
  slug: 'pill-reminder',
  version: '1.0.0',
  orientation: 'portrait',
  platforms: ['ios', 'android', 'web'],
  scheme: 'pillreminder',
  userInterfaceStyle: 'light',
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.pillreminder.app',
    infoPlist: {
      UIBackgroundModes: ['fetch', 'remote-notification'],
      NSFaceIDUsageDescription:
        'Optional biometric lock to protect your encrypted medication history on this device.',
    },
  },
  android: {
    package: 'com.pillreminder.app',
    versionCode: 1,
    permissions: [
      'RECEIVE_BOOT_COMPLETED',
      'VIBRATE',
      'WAKE_LOCK',
      'POST_NOTIFICATIONS',
      'SCHEDULE_EXACT_ALARM',
      'USE_EXACT_ALARM',
      'ACCESS_NOTIFICATION_POLICY',
      'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    ],
  },
  plugins: [
    [
      'expo-notifications',
      {
        color: '#1D4ED8',
        defaultChannel: 'pill_alarm_channel_v1',
      },
    ],
    'expo-font',
    'expo-secure-store',
    'expo-sqlite',
  ],
  extra: {
    ...config.extra,
    googleClientId:
      process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
      '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com',
    eas: {
      ...config.extra?.eas,
      projectId: '7f11aa34-3eeb-49f0-9597-98b1f0da6825',
    },
  },
});
