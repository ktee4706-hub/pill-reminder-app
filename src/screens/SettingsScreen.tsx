import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { AccessibleButton } from '../components/AccessibleButton';
import { useDialog } from '../context/DialogContext';
import { unlockWebAlarmAudio } from '../services/alarmAudio';
import { CloudSyncState } from '../services/supabaseSync';
import {
  openAndroidDndAccessSettings,
  openAndroidExactAlarmSettings,
  openDeviceNotificationSettings,
  requestAlarmNotificationPermissions,
} from '../services/notifications';
import { Colors, Spacing, Typography } from '../theme/accessibility';
import { GoogleAuthProfile, PrivacySettings } from '../types/models';

interface Props {
  privacy: PrivacySettings;
  googleUser: GoogleAuthProfile | null;
  cloudSync?: CloudSyncState;
  authReady: boolean;
  authLoading: boolean;
  testAlarmCountdown: boolean;
  onUpdatePrivacy: (next: PrivacySettings) => Promise<void>;
  onTriggerTestAlarm: () => Promise<void>;
  onCancelTestAlarm: () => Promise<void>;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
}

export const SettingsScreen: React.FC<Props> = ({
  privacy,
  googleUser,
  cloudSync,
  authReady,
  authLoading,
  testAlarmCountdown,
  onUpdatePrivacy,
  onTriggerTestAlarm,
  onCancelTestAlarm,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncNow,
}) => {
  const { showAlert } = useDialog();

  const handleRequestPermissions = async () => {
    unlockWebAlarmAudio();
    try {
      const res = await requestAlarmNotificationPermissions();
      if (res.granted) {
        showAlert(
          'Alarms Enabled',
          'Notifications are allowed. For maximum reliability in Silent/DND mode, also review the OS steps below.'
        );
      } else {
        showAlert(
          'Permission Needed',
          'Please enable Notifications in your phone or browser settings so medication alarms can alert you.'
        );
      }
    } catch (err) {
      showAlert(
        'Permission Error',
        err instanceof Error ? err.message : 'Unable to check notification permissions.'
      );
    }
  };

  const handleTestAlarm = () => {
    // Must run synchronously inside user click so Chrome/Edge permits loud Web Audio playback.
    unlockWebAlarmAudio();
    if (testAlarmCountdown) {
      onCancelTestAlarm().catch(() => undefined);
      return;
    }
    onTriggerTestAlarm().catch((err) => {
      showAlert(
        'Test Alarm Error',
        err instanceof Error ? err.message : 'Unable to start test alarm.'
      );
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.pageTitle} allowFontScaling>
        Alerts, Privacy & Account
      </Text>

      {/* Loud Alarms & DND Bypass Guidance */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="volume-high" size={28} color={Colors.primary} />
          <Text style={styles.cardTitle} allowFontScaling>
            Loud Alarms & Do-Not-Disturb
          </Text>
        </View>
        <Text style={styles.bodyText} allowFontScaling>
          Medication alarms use maximum priority channels (Android), Time-Sensitive alerts
          (iOS), and a loud repeating alarm tone so you do not miss important doses.
        </Text>

        <View style={styles.btnStack}>
          <AccessibleButton
            label="Enable Alarm Permissions"
            icon="notifications"
            variant="primary"
            onPress={handleRequestPermissions}
          />
          <AccessibleButton
            label={
              testAlarmCountdown
                ? 'Cancel Test Alarm (Ringing in 3s...)'
                : 'Test Loud Alarm (3 sec)'
            }
            icon={testAlarmCountdown ? 'close-circle' : 'alarm'}
            variant={testAlarmCountdown ? 'danger' : 'taken'}
            onPress={handleTestAlarm}
          />
        </View>

        <View style={styles.guideBox}>
          <Text style={styles.guideHeading} allowFontScaling>
            {Platform.OS === 'android'
              ? 'Android Silent / DND Bypass Steps:'
              : Platform.OS === 'ios'
              ? 'iOS Silent / Focus Mode Steps:'
              : 'Browser & Mobile Alarm Guide:'}
          </Text>
          {Platform.OS === 'android' ? (
            <>
              <Text style={styles.guideStep} allowFontScaling>
                1. Grant "Do Not Disturb Access" so the Urgent Medication channel can ring during DND.
              </Text>
              <Text style={styles.guideStep} allowFontScaling>
                2. Allow "Alarms & Reminders" (Exact Alarms) so doses fire on the exact minute.
              </Text>
              <Text style={styles.guideStep} allowFontScaling>
                3. Set Battery usage to "Unrestricted" so overnight reminders are never delayed.
              </Text>
              <View style={styles.osBtnGroup}>
                <AccessibleButton
                  label="Open DND Access Settings"
                  variant="outline"
                  compact
                  onPress={() => {
                    openAndroidDndAccessSettings().catch(() => undefined);
                  }}
                />
                <AccessibleButton
                  label="Open Exact Alarm Settings"
                  variant="outline"
                  compact
                  onPress={() => {
                    openAndroidExactAlarmSettings().catch(() => undefined);
                  }}
                />
                <AccessibleButton
                  label="Open App Notification Settings"
                  variant="outline"
                  compact
                  onPress={() => {
                    openDeviceNotificationSettings().catch(() => undefined);
                  }}
                />
              </View>
            </>
          ) : Platform.OS === 'ios' ? (
            <>
              <Text style={styles.guideStep} allowFontScaling>
                1. Enable "Time-Sensitive Notifications" in iOS Settings for Pill Reminder.
              </Text>
              <Text style={styles.guideStep} allowFontScaling>
                2. Under Focus (Sleep / Do Not Disturb), add Pill Reminder to "Allowed Apps".
              </Text>
              <Text style={styles.guideStep} allowFontScaling>
                3. Keep the physical Ring/Silent switch on or allow Critical Alerts if provisioned.
              </Text>
              <AccessibleButton
                label="Open iOS Notification Settings"
                variant="outline"
                compact
                onPress={() => {
                  openDeviceNotificationSettings().catch(() => undefined);
                }}
                style={{ marginTop: 8 }}
              />
            </>
          ) : (
            <Text style={styles.guideStep} allowFontScaling>
              Tap "Test Loud Alarm (3 sec)" to hear the repeating browser alarm tone and test the
              Stop / Snooze controls. For background phone alarms through Do-Not-Disturb, run Pill
              Reminder on Android or iOS.
            </Text>
          )}
        </View>
      </View>

      {/* Snooze & Privacy Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="lock-closed" size={28} color={Colors.taken} />
          <Text style={styles.cardTitle} allowFontScaling>
            Privacy & Local Encryption
          </Text>
        </View>
        <Text style={styles.bodyText} allowFontScaling>
          All medications, schedules, and dose logs are encrypted on-device with AES-256-GCM using
          a private key stored in your device's secure storage. Nothing leaves your device.
        </Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel} allowFontScaling>
              Hide Medication Names on Lock Screen
            </Text>
            <Text style={styles.switchHint} allowFontScaling>
              Show "Medication Reminder" instead of drug names on lock-screen banners.
            </Text>
          </View>
          <Switch
            value={privacy.hideMedNameOnLockScreen}
            onValueChange={(val) => {
              onUpdatePrivacy({ ...privacy, hideMedNameOnLockScreen: val }).catch(() => undefined);
            }}
            accessibilityLabel="Hide medication names on lock screen"
          />
        </View>

        <Text style={styles.subLabel} allowFontScaling>
          Default Snooze Duration
        </Text>
        <View style={styles.chipRow}>
          {[5, 10, 15, 30].map((mins) => (
            <Pressable
              key={mins}
              onPress={() => {
                onUpdatePrivacy({ ...privacy, snoozeMinutes: mins }).catch(() => undefined);
              }}
              accessibilityRole="button"
              style={[styles.chip, privacy.snoozeMinutes === mins && styles.chipActive]}
            >
              <Text
                style={[styles.chipText, privacy.snoozeMinutes === mins && styles.chipTextActive]}
                allowFontScaling
              >
                {mins} min
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Optional Google OAuth Sign-In */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="person-circle" size={28} color={Colors.primary} />
          <Text style={styles.cardTitle} allowFontScaling>
            Google Sign-In (Optional)
          </Text>
        </View>
        <Text style={styles.bodyText} allowFontScaling>
          All pill reminders, refill alerts, and doctor reports work 100% offline without signing
          in. Sign in only if you want your Google profile attached to reports.
        </Text>

        {googleUser ? (
          <View style={styles.signedInBox}>
            <Text style={styles.signedInName} allowFontScaling>
              Signed in as {googleUser.name}
            </Text>
            <Text style={styles.signedInEmail} allowFontScaling>
              {googleUser.email}
            </Text>
            <AccessibleButton
              label="Sign Out of Google"
              icon="log-out"
              variant="outline"
              compact
              onPress={() => {
                onGoogleSignOut().catch(() => undefined);
              }}
              style={{ marginTop: 10 }}
            />
          </View>
        ) : (
          <AccessibleButton
            label={authLoading ? 'Signing In...' : 'Sign In with Google'}
            icon="logo-google"
            variant="primary"
            disabled={!authReady || authLoading}
            onPress={onGoogleSignIn}
          />
        )}

        {cloudSync ? (
          <View
            style={[
              styles.syncBox,
              cloudSync.status === 'error' || cloudSync.status === 'unconfigured'
                ? styles.syncBoxError
                : null,
            ]}
          >
            <Text style={styles.syncTitle} allowFontScaling>
              Cloud Sync Status:{' '}
              {cloudSync.status === 'synced'
                ? 'Synced'
                : cloudSync.status === 'syncing'
                ? 'Syncing...'
                : cloudSync.status === 'unconfigured'
                ? 'Not Configured in Build'
                : cloudSync.status === 'unauthenticated'
                ? 'Sign In Required for Cloud Sync'
                : 'Sync Error'}
            </Text>
            {cloudSync.lastSyncedAt ? (
              <Text style={styles.syncMeta} allowFontScaling>
                Last synced: {new Date(cloudSync.lastSyncedAt).toLocaleString()}
              </Text>
            ) : null}
            {cloudSync.lastError ? (
              <Text style={styles.syncErrorText} allowFontScaling>
                {cloudSync.lastError}
              </Text>
            ) : null}
            {onSyncNow ? (
              <AccessibleButton
                label={cloudSync.status === 'syncing' ? 'Syncing...' : 'Sync Cloud Data Now'}
                icon="cloud-upload"
                variant="outline"
                compact
                disabled={cloudSync.status === 'syncing'}
                onPress={() => {
                  onSyncNow().catch(() => undefined);
                }}
                style={{ marginTop: 10 }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.md, paddingBottom: 48 },
  pageTitle: {
    fontSize: Typography.pageTitle,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Spacing.borderRadius,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  cardTitle: { fontSize: Typography.sectionTitle, fontWeight: '800', color: Colors.textPrimary, flex: 1 },
  bodyText: { fontSize: Typography.body, color: Colors.textSecondary, lineHeight: 24, marginBottom: 12 },
  btnStack: { gap: Spacing.sm },
  guideBox: {
    marginTop: Spacing.md,
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 12,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  guideHeading: { fontSize: Typography.bodyLarge, fontWeight: '800', color: Colors.textPrimary, marginBottom: 6 },
  guideStep: { fontSize: Typography.body, color: Colors.textPrimary, marginBottom: 6, lineHeight: 23 },
  osBtnGroup: { gap: 8, marginTop: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  switchLabel: { fontSize: Typography.bodyLarge, fontWeight: '700', color: Colors.textPrimary },
  switchHint: { fontSize: Typography.caption, color: Colors.textSecondary, marginTop: 2 },
  subLabel: { fontSize: Typography.body, fontWeight: '800', color: Colors.textPrimary, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primaryBorder },
  chipText: { fontSize: Typography.body, fontWeight: '700', color: Colors.textPrimary },
  chipTextActive: { color: Colors.textOnDark },
  signedInBox: {
    backgroundColor: Colors.primaryLight,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  signedInName: { fontSize: Typography.bodyLarge, fontWeight: '800', color: Colors.textPrimary },
  signedInEmail: { fontSize: Typography.body, color: Colors.textSecondary, marginTop: 2 },
  syncBox: {
    marginTop: 14,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceSubtle,
  },
  syncBoxError: {
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerLight,
  },
  syncTitle: {
    fontSize: Typography.body,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  syncMeta: {
    fontSize: Typography.caption,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  syncErrorText: {
    fontSize: Typography.caption,
    fontWeight: '700',
    color: Colors.danger,
    marginTop: 6,
  },
});
