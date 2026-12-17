import { Ionicons } from '@expo/vector-icons';
import * as AuthSession from 'expo-auth-session';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ActiveAlarmModal, ActiveAlarmPayload } from './src/components/ActiveAlarmModal';
import { OfflineStatusBanner } from './src/components/OfflineStatusBanner';
import { GOOGLE_OAUTH_CONFIG } from './src/config/oauth';
import { DialogProvider, useDialog } from './src/context/DialogContext';
import { HistoryAndReportScreen } from './src/screens/HistoryAndReportScreen';
import { MedicationsScreen } from './src/screens/MedicationsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import {
  scheduleAlarmCountdown,
  setScheduledTestNotificationId,
  startAlarmSound,
  stopAlarmSound,
  unlockWebAlarmAudio,
} from './src/services/alarmAudio';
import { syncDosesAndDetectMissed } from './src/services/doseEngine';
import {
  buildGoogleRedirectUri,
  completeGoogleSignIn,
  consumeWebGoogleRedirectCallback,
  fetchGoogleUserProfile,
  getEffectiveGoogleClientId,
  GOOGLE_DISCOVERY,
  startWebGoogleRedirectSignIn,
} from './src/services/googleAuth';
import {
  configureNativeGoogleSignIn,
  signInWithNativeGoogle,
  signOutNativeGoogle,
} from './src/services/nativeGoogleSignIn';
import {
  configureNotificationForegroundHandler,
  initializeNotificationChannelAndCategories,
  NOTIFICATION_ACTION_SKIP,
  NOTIFICATION_ACTION_SNOOZE,
  NOTIFICATION_ACTION_TAKEN,
  rescheduleAllDoseNotifications,
  scheduleTestAlarmNotification,
} from './src/services/notifications';
import {
  CloudSyncState,
  getCloudSyncState,
  signInSupabaseWithGoogleIdToken,
  signOutSupabase,
  subscribeCloudSyncState,
  syncAllWithSupabase,
  syncDoseLogUpsert,
  syncMedicationDelete,
  syncMedicationUpsert,
} from './src/services/supabaseSync';
import { DEFAULT_PRIVACY_SETTINGS, EncryptedPillDatabase } from './src/storage/database';
import { Colors, Spacing, Typography } from './src/theme/accessibility';
import {
  DoseEvent,
  GoogleAuthProfile,
  Medication,
  PrivacySettings,
  RefillAlert,
} from './src/types/models';

configureNotificationForegroundHandler();

type TabId = 'today' | 'meds' | 'reports' | 'settings';

export default function App() {
  return (
    <SafeAreaProvider>
      <DialogProvider>
        <PillReminderContent />
      </DialogProvider>
    </SafeAreaProvider>
  );
}

function PillReminderContent() {
  const { showAlert } = useDialog();
  const dbRef = useRef<EncryptedPillDatabase | null>(null);
  const triggeredAlarmKeysRef = useRef<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [openAddMedModal, setOpenAddMedModal] = useState(false);

  const [medications, setMedications] = useState<Medication[]>([]);
  const [doses, setDoses] = useState<DoseEvent[]>([]);
  const [refillAlerts, setRefillAlerts] = useState<RefillAlert[]>([]);
  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY_SETTINGS);
  const [googleUser, setGoogleUser] = useState<GoogleAuthProfile | null>(null);
  const [cloudSync, setCloudSync] = useState<CloudSyncState>(() => getCloudSyncState());
  const [authLoading, setAuthLoading] = useState(false);

  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarmPayload | null>(null);
  const [testAlarmCountdown, setTestAlarmCountdown] = useState(false);

  const effectiveClientId = getEffectiveGoogleClientId();
  const redirectUri = buildGoogleRedirectUri();
  // Browser AuthSession hook is only used on iOS; Android uses native GoogleSignin and Web uses redirect flow.
  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: effectiveClientId,
      scopes: GOOGLE_OAUTH_CONFIG.scopes,
      redirectUri,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
    },
    GOOGLE_DISCOVERY
  );

  useEffect(() => {
    if (Platform.OS === 'android') {
      configureNativeGoogleSignIn();
    }
  }, []);

  const triggerDoseAlarm = useCallback(
    (dose: DoseEvent, currentPrivacy: PrivacySettings) => {
      const fireAt = dose.snoozedUntil ?? dose.scheduledAt;
      const triggerKey = `${dose.id}__${fireAt}`;
      if (triggeredAlarmKeysRef.current.has(triggerKey)) return;
      triggeredAlarmKeysRef.current.add(triggerKey);

      startAlarmSound();
      setActiveAlarm({
        isTest: false,
        title: currentPrivacy.hideMedNameOnLockScreen
          ? 'Medication Reminder'
          : `Time for ${dose.medicationName}`,
        subtitle: currentPrivacy.hideMedNameOnLockScreen
          ? 'Scheduled dose is due now.'
          : `Dosage: ${dose.dosage}${dose.patientLabel ? ` • For ${dose.patientLabel}` : ''}`,
        dose,
      });
    },
    []
  );

  const checkDueAlarmsNow = useCallback(
    (latestDoses: DoseEvent[], currentPrivacy: PrivacySettings) => {
      const nowMs = Date.now();
      for (const dose of latestDoses) {
        if (dose.status !== 'pending' && dose.status !== 'snoozed') continue;
        const fireAtMs = new Date(dose.snoozedUntil ?? dose.scheduledAt).getTime();
        // Trigger alarm if due within the last 5 minutes and not yet acknowledged/triggered
        if (fireAtMs <= nowMs && nowMs - fireAtMs <= 5 * 60_000) {
          triggerDoseAlarm(dose, currentPrivacy);
          break;
        }
      }
    },
    [triggerDoseAlarm]
  );

  const refreshState = useCallback(
    async (rescheduleAlarms = true) => {
      const db = dbRef.current;
      if (!db) return;

      const currentPrivacy = await db.getPrivacySettings();
      const currentUser = await db.getGoogleAuthProfile();
      const sync = await syncDosesAndDetectMissed(db, new Date());

      setPrivacy(currentPrivacy);
      setGoogleUser(currentUser);
      setMedications(sync.medications);
      setDoses(sync.doses);
      setRefillAlerts(sync.refillAlerts);

      if (sync.newlyMissedDoses.length > 0) {
        for (const missedDose of sync.newlyMissedDoses) {
          void syncDoseLogUpsert(missedDose);
        }
      } else if (getCloudSyncState().pendingRetry) {
        void syncAllWithSupabase(db);
      }

      checkDueAlarmsNow(sync.doses, currentPrivacy);

      if (rescheduleAlarms) {
        await rescheduleAllDoseNotifications(sync.doses, currentPrivacy);
      }
    },
    [checkDueAlarmsNow]
  );

  useEffect(() => {
    const unsubscribeSync = subscribeCloudSyncState(setCloudSync);
    let mounted = true;
    async function bootstrap() {
      try {
        await initializeNotificationChannelAndCategories();
        const db = await EncryptedPillDatabase.openDefault();
        dbRef.current = db;

        if (Platform.OS === 'web') {
          const webCallback = consumeWebGoogleRedirectCallback();
          if (webCallback?.type === 'success') {
            if (mounted) setAuthLoading(true);
            try {
              const profile = webCallback.accessToken
                ? await fetchGoogleUserProfile(webCallback.accessToken, false)
                : webCallback.code
                ? await completeGoogleSignIn({
                    code: webCallback.code,
                    codeVerifier: webCallback.codeVerifier,
                    redirectUri,
                  })
                : null;
              if (profile) {
                let supaError: string | null = null;
                if (webCallback.idToken) {
                  const authRes = await signInSupabaseWithGoogleIdToken(
                    webCallback.idToken,
                    webCallback.nonce
                  );
                  if (!authRes.ok) supaError = authRes.error;
                }
                await db.saveGoogleAuthProfile(profile);
                if (mounted) {
                  setGoogleUser(profile);
                  showAlert(
                    'Signed In',
                    supaError
                      ? `Connected locally as ${profile.email}, but cloud sync could not start: ${supaError}`
                      : `Connected Google account: ${profile.email}`
                  );
                }
              }
            } catch (authErr) {
              if (mounted) {
                showAlert(
                  'Google Sign-In Failed',
                  authErr instanceof Error
                    ? authErr.message
                    : 'Could not complete sign-in. Offline reminders remain active.'
                );
              }
            } finally {
              if (mounted) setAuthLoading(false);
            }
          } else if (webCallback?.type === 'error' && mounted) {
            showAlert('Google Sign-In Error', webCallback.message);
          }
        }

        await syncAllWithSupabase(db);
        if (mounted) {
          await refreshState(true);
        }
      } catch (err) {
        showAlert(
          'Storage Error',
          err instanceof Error ? err.message : 'Unable to open encrypted local database.'
        );
      } finally {
        if (mounted) setLoading(false);
      }
    }
    bootstrap();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const db = dbRef.current;
        if (db && getCloudSyncState().pendingRetry) {
          syncAllWithSupabase(db)
            .then(() => refreshState(true))
            .catch(() => undefined);
        } else {
          refreshState(true).catch(() => undefined);
        }
      }
    });

    const intervalId = setInterval(() => {
      refreshState(false).catch(() => undefined);
    }, 10_000);

    const handleWebUnlock = () => unlockWebAlarmAudio();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('pointerdown', handleWebUnlock, { passive: true });
      window.addEventListener('keydown', handleWebUnlock, { passive: true });
    }

    return () => {
      mounted = false;
      unsubscribeSync();
      appStateSub.remove();
      clearInterval(intervalId);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', handleWebUnlock);
        window.removeEventListener('keydown', handleWebUnlock);
      }
      void stopAlarmSound();
    };
  }, [refreshState]);

  // Handle Google OAuth response without blocking offline use
  useEffect(() => {
    if (response?.type === 'success') {
      const accessToken =
        response.authentication?.accessToken || response.params?.access_token;
      const code = response.params?.code;

      if (accessToken) {
        setAuthLoading(true);
        fetchGoogleUserProfile(accessToken, false)
          .then(async (profile) => {
            if (dbRef.current) {
              await dbRef.current.saveGoogleAuthProfile(profile);
            }
            setGoogleUser(profile);
            showAlert('Signed In', `Connected Google account: ${profile.email}`);
          })
          .catch((err) => {
            showAlert(
              'Google Sign-In Failed',
              err instanceof Error
                ? err.message
                : 'Could not complete sign-in. Offline reminders remain active.'
            );
          })
          .finally(() => setAuthLoading(false));
      } else if (code) {
        setAuthLoading(true);
        completeGoogleSignIn({
          code,
          codeVerifier: request?.codeVerifier,
          redirectUri,
        })
          .then(async (profile) => {
            if (dbRef.current) {
              await dbRef.current.saveGoogleAuthProfile(profile);
            }
            setGoogleUser(profile);
            showAlert('Signed In', `Connected Google account: ${profile.email}`);
          })
          .catch((err) => {
            showAlert(
              'Google Sign-In Failed',
              err instanceof Error
                ? err.message
                : 'Could not complete sign-in. Offline reminders remain active.'
            );
          })
          .finally(() => setAuthLoading(false));
      }
    } else if (response?.type === 'error') {
      showAlert(
        'Google Sign-In Error',
        response.error?.message || 'Google sign-in could not be completed.'
      );
    }
  }, [response, request?.codeVerifier, redirectUri, showAlert]);

  const handleStopAlarm = useCallback(() => {
    setTestAlarmCountdown(false);
    setActiveAlarm(null);
    void stopAlarmSound();
  }, []);

  const handleCancelTestAlarm = useCallback(async () => {
    setTestAlarmCountdown(false);
    setActiveAlarm(null);
    await stopAlarmSound();
  }, []);

  const handleTaken = useCallback(
    async (doseId: string) => {
      unlockWebAlarmAudio();
      setActiveAlarm(null);
      await stopAlarmSound();
      const db = dbRef.current;
      if (!db) return;
      try {
        const result = await db.markDoseTakenAndDecrementRefill(doseId, new Date().toISOString());
        await syncDoseLogUpsert(result.event);
        const updatedMed = await db.getMedicationById(result.event.medicationId);
        if (updatedMed) {
          await syncMedicationUpsert(updatedMed);
        }
        await refreshState(true);
        if (result.refillAlert) {
          showAlert(
            'Low Stock Refill Alert',
            `${result.refillAlert.medicationName} only has ${result.refillAlert.remainingPills} pills left.`
          );
        }
      } catch (err) {
        showAlert('Error', err instanceof Error ? err.message : 'Unable to log dose as taken.');
      }
    },
    [refreshState, showAlert]
  );

  const handleSnooze = useCallback(
    async (doseId: string) => {
      unlockWebAlarmAudio();
      setActiveAlarm(null);
      await stopAlarmSound();
      const db = dbRef.current;
      if (!db) return;
      try {
        const currentPrivacy = await db.getPrivacySettings();
        const snoozedUntil = new Date(
          Date.now() + currentPrivacy.snoozeMinutes * 60_000
        ).toISOString();
        const updated = await db.snoozeDose(doseId, snoozedUntil);
        await syncDoseLogUpsert(updated);
        await refreshState(true);
      } catch (err) {
        showAlert('Error', err instanceof Error ? err.message : 'Unable to snooze dose.');
      }
    },
    [refreshState, showAlert]
  );

  const handleSkip = useCallback(
    async (doseId: string) => {
      unlockWebAlarmAudio();
      setActiveAlarm(null);
      await stopAlarmSound();
      const db = dbRef.current;
      if (!db) return;
      try {
        const updated = await db.markDoseSkipped(doseId, new Date().toISOString());
        await syncDoseLogUpsert(updated);
        await refreshState(true);
      } catch (err) {
        showAlert('Error', err instanceof Error ? err.message : 'Unable to skip dose.');
      }
    },
    [refreshState, showAlert]
  );

  const handleTriggerTestAlarm = useCallback(async () => {
    unlockWebAlarmAudio();
    await stopAlarmSound();
    setTestAlarmCountdown(true);

    const notifId = await scheduleTestAlarmNotification(privacy);
    setScheduledTestNotificationId(notifId);

    scheduleAlarmCountdown(3000, () => {
      setTestAlarmCountdown(false);
      void startAlarmSound();
      setActiveAlarm({
        isTest: true,
        title: privacy.hideMedNameOnLockScreen
          ? 'Medication Reminder (Test)'
          : 'Vitamin D3 (1000 IU)',
        subtitle: 'Your loud medication alarm is ringing. Tap Stop Alarm or Snooze to silence.',
      });
    });
  }, [privacy]);

  const handleSnoozeTestAlarm = useCallback(() => {
    setTestAlarmCountdown(false);
    setActiveAlarm(null);
    void stopAlarmSound();

    const snoozeMs = privacy.snoozeMinutes * 60_000;
    showAlert(
      'Test Alarm Snoozed',
      `Silenced for ${privacy.snoozeMinutes} minute(s) (in-app test timer).`
    );
    scheduleAlarmCountdown(snoozeMs, () => {
      void startAlarmSound();
      setActiveAlarm({
        isTest: true,
        title: privacy.hideMedNameOnLockScreen
          ? 'Medication Reminder (Test)'
          : 'Vitamin D3 (1000 IU)',
        subtitle: 'Snoozed test alarm is ringing again.',
      });
    });
  }, [privacy, showAlert]);

  // Listen to foreground notifications & interactive actions (Taken / Snooze / Skip) on native mobile
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as
        | { doseId?: string; isTest?: boolean }
        | undefined;
      if (data?.isTest) {
        return;
      }
      if (data?.doseId) {
        const matched = doses.find((d) => d.id === data.doseId);
        if (matched && (matched.status === 'pending' || matched.status === 'snoozed')) {
          triggerDoseAlarm(matched, privacy);
        }
      }
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((notifResponse) => {
      const data = notifResponse.notification.request.content.data as { doseId?: string } | undefined;
      const doseId = data?.doseId;
      if (!doseId) return;

      if (notifResponse.actionIdentifier === NOTIFICATION_ACTION_TAKEN) {
        handleTaken(doseId).catch(() => undefined);
      } else if (notifResponse.actionIdentifier === NOTIFICATION_ACTION_SNOOZE) {
        handleSnooze(doseId).catch(() => undefined);
      } else if (notifResponse.actionIdentifier === NOTIFICATION_ACTION_SKIP) {
        handleSkip(doseId).catch(() => undefined);
      }
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [doses, privacy, triggerDoseAlarm, handleTaken, handleSnooze, handleSkip]);

  const handleSaveMedication = async (med: Medication) => {
    unlockWebAlarmAudio();
    const db = dbRef.current;
    if (!db) return;
    await db.saveMedication(med);
    await syncMedicationUpsert(med);
    await refreshState(true);
  };

  const handleDeleteMedication = async (medId: string) => {
    if (activeAlarm?.dose?.medicationId === medId) {
      setActiveAlarm(null);
      await stopAlarmSound();
    }
    const db = dbRef.current;
    if (!db) return;
    await db.deleteMedication(medId);
    await syncMedicationDelete(medId);
    await refreshState(true);
  };

  const handleQuickRefill = async (medId: string, amount = 30) => {
    const db = dbRef.current;
    if (!db) return;
    try {
      const updated = await db.addRefillPills(medId, amount, new Date().toISOString());
      await syncMedicationUpsert(updated);
      await refreshState(false);
      showAlert('Refill Recorded', `${updated.name} now has ${updated.totalPills} pills.`);
    } catch (err) {
      showAlert('Refill Error', err instanceof Error ? err.message : 'Unable to record refill.');
    }
  };

  const handleUpdatePrivacy = async (next: PrivacySettings) => {
    const db = dbRef.current;
    if (!db) return;
    try {
      await db.savePrivacySettings(next);
      setPrivacy(next);
      await rescheduleAllDoseNotifications(doses, next);
    } catch (err) {
      showAlert('Settings Error', err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const handleGoogleSignIn = useCallback(async () => {
    if (Platform.OS === 'web') {
      setAuthLoading(true);
      startWebGoogleRedirectSignIn({
        useCodeFlow: Boolean(GOOGLE_OAUTH_CONFIG.oauthBackendUrl),
      }).catch((err) => {
        setAuthLoading(false);
        showAlert(
          'Google Sign-In Error',
          err instanceof Error ? err.message : 'Unable to start Google Sign-In.'
        );
      });
      return;
    }

    if (Platform.OS === 'android') {
      setAuthLoading(true);
      try {
        const profile = await signInWithNativeGoogle();
        if (profile) {
          const authRes = await signInSupabaseWithGoogleIdToken(profile.idToken);
          let syncNotice: string | null = authRes.error;
          if (dbRef.current) {
            await dbRef.current.saveGoogleAuthProfile(profile);
            if (authRes.ok) {
              const syncRes = await syncAllWithSupabase(dbRef.current);
              if (!syncRes.synced && syncRes.error) {
                syncNotice = syncRes.error;
              }
            }
          }
          setGoogleUser(profile);
          await refreshState(true);
          showAlert(
            'Signed In',
            syncNotice
              ? `Connected locally as ${profile.email}, but cloud sync failed: ${syncNotice}`
              : `Connected Google account: ${profile.email}`
          );
        }
      } catch (err) {
        showAlert(
          'Google Sign-In Failed',
          err instanceof Error
            ? err.message
            : 'Could not complete native Google Sign-In. Offline reminders remain active.'
        );
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    promptAsync();
  }, [promptAsync, showAlert]);

  const handleGoogleSignOut = async () => {
    if (Platform.OS === 'android') {
      await signOutNativeGoogle();
    }
    await signOutSupabase();
    const db = dbRef.current;
    if (!db) return;
    await db.saveGoogleAuthProfile(null);
    setGoogleUser(null);
  };

  const handleSyncNow = async () => {
    const db = dbRef.current;
    if (!db) return;
    const res = await syncAllWithSupabase(db);
    await refreshState(false);
    if (res.synced) {
      showAlert(
        'Cloud Sync Complete',
        `Synced ${res.medicationsCount} medication(s) and ${res.doseLogsCount} dose log(s) with Supabase.`
      );
    } else {
      showAlert(
        'Cloud Sync Unavailable',
        res.error || 'Sign in with Google and check your internet connection to sync.'
      );
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText} allowFontScaling>
          Unlocking encrypted medication storage...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <OfflineStatusBanner googleUser={googleUser} cloudSync={cloudSync} />

        <ActiveAlarmModal
          alarm={activeAlarm}
          snoozeMinutes={privacy.snoozeMinutes}
          onStop={handleStopAlarm}
          onSnooze={() => {
            if (activeAlarm?.isTest) {
              handleSnoozeTestAlarm();
            } else if (activeAlarm?.dose) {
              handleSnooze(activeAlarm.dose.id).catch(() => undefined);
            } else {
              handleStopAlarm();
            }
          }}
          onTaken={
            activeAlarm?.dose
              ? () => {
                  if (activeAlarm.dose) {
                    handleTaken(activeAlarm.dose.id).catch(() => undefined);
                  }
                }
              : undefined
          }
        />

        <View style={styles.body}>
          {activeTab === 'today' ? (
            <TodayScreen
              medications={medications}
              doses={doses}
              refillAlerts={refillAlerts}
              snoozeMinutes={privacy.snoozeMinutes}
              onTaken={(id) => {
                handleTaken(id).catch(() => undefined);
              }}
              onSnooze={(id) => {
                handleSnooze(id).catch(() => undefined);
              }}
              onSkip={(id) => {
                handleSkip(id).catch(() => undefined);
              }}
              onQuickRefill={(id) => {
                handleQuickRefill(id, 30).catch(() => undefined);
              }}
              onNavigateAddMedication={() => {
                setOpenAddMedModal(true);
                setActiveTab('meds');
              }}
            />
          ) : activeTab === 'meds' ? (
            <MedicationsScreen
              medications={medications}
              onSaveMedication={handleSaveMedication}
              onDeleteMedication={handleDeleteMedication}
              onQuickRefill={handleQuickRefill}
              openAddOnMount={openAddMedModal}
              onHandledOpenAdd={() => setOpenAddMedModal(false)}
            />
          ) : activeTab === 'reports' ? (
            <HistoryAndReportScreen
              medications={medications}
              doses={doses}
              googleUser={googleUser}
            />
          ) : (
            <SettingsScreen
              privacy={privacy}
              googleUser={googleUser}
              cloudSync={cloudSync}
              authReady={Platform.OS === 'web' || Platform.OS === 'android' ? true : Boolean(request)}
              authLoading={authLoading}
              testAlarmCountdown={testAlarmCountdown}
              onUpdatePrivacy={handleUpdatePrivacy}
              onTriggerTestAlarm={handleTriggerTestAlarm}
              onCancelTestAlarm={handleCancelTestAlarm}
              onGoogleSignIn={() => {
                void handleGoogleSignIn();
              }}
              onGoogleSignOut={handleGoogleSignOut}
              onSyncNow={handleSyncNow}
            />
          )}
        </View>

        <View style={styles.tabBar} accessibilityRole="tablist">
          {(
            [
              { id: 'today', label: 'Today', icon: 'today' },
              { id: 'meds', label: 'Meds', icon: 'medkit' },
              { id: 'reports', label: 'Report', icon: 'document-text' },
              { id: 'settings', label: 'Alerts', icon: 'settings' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  unlockWebAlarmAudio();
                  setActiveTab(tab.id);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
                style={[styles.tabItem, active && styles.tabItemActive]}
              >
                <Ionicons
                  name={tab.icon}
                  size={26}
                  color={active ? Colors.primary : Colors.textMuted}
                />
                <Text
                  style={[styles.tabLabel, active && styles.tabLabelActive]}
                  allowFontScaling
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.surface },
  body: { flex: 1, backgroundColor: Colors.background },
  loadingScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: Spacing.lg,
    gap: 14,
  },
  loadingText: {
    fontSize: Typography.bodyLarge,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 2,
    borderTopColor: Colors.borderStrong,
    paddingVertical: 4,
  },
  tabItem: {
    flex: 1,
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  tabItemActive: {
    backgroundColor: Colors.primaryLight,
    borderTopWidth: 3,
    borderTopColor: Colors.primary,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  tabLabelActive: {
    color: Colors.primary,
    fontWeight: '900',
  },
});
