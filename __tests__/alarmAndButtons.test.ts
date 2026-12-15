import React from 'react';

type AnyElement = {
  type: unknown;
  props: Record<string, unknown>;
};

function collectElements(
  node: unknown,
  predicate: (el: AnyElement) => boolean,
  acc: AnyElement[] = []
): AnyElement[] {
  if (!node || typeof node !== 'object') return acc;
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, predicate, acc);
    return acc;
  }
  const el = node as AnyElement;
  if (el.props) {
    if (predicate(el)) acc.push(el);
    if (typeof el.type === 'function') {
      try {
        const rendered = (el.type as (props: Record<string, unknown>) => unknown)(el.props);
        collectElements(rendered, predicate, acc);
      } catch {
        // Ignore hook-based child components when shallow-inspecting
      }
    }
    if ('children' in el.props) {
      collectElements(el.props.children, predicate, acc);
    }
  }
  return acc;
}

describe('Shared Alarm Controller (expo-av + timers + notifications)', () => {
  afterEach(() => {
    jest.resetModules();
    jest.useRealTimers();
  });

  it('starts expo-av Sound, cancels countdown/test notification, and calls stopAsync + unloadAsync on stop', async () => {
    jest.useFakeTimers();

    const stopAsyncMock = jest.fn(async () => {});
    const unloadAsyncMock = jest.fn(async () => {});
    const soundObj = { stopAsync: stopAsyncMock, unloadAsync: unloadAsyncMock };
    const createAsyncMock = jest.fn(async () => ({ sound: soundObj }));
    const setAudioModeMock = jest.fn(async () => {});
    const cancelScheduledNotifMock = jest.fn(async () => {});
    const dismissAllNotifsMock = jest.fn(async () => {});
    const vibrateMock = jest.fn();
    const cancelVibrateMock = jest.fn();

    jest.doMock('react-native', () => ({
      Platform: { OS: 'android' },
      Vibration: { vibrate: vibrateMock, cancel: cancelVibrateMock },
    }));
    jest.doMock('expo-av', () => ({
      Audio: {
        setAudioModeAsync: setAudioModeMock,
        Sound: { createAsync: createAsyncMock },
      },
    }));
    jest.doMock('expo-notifications', () => ({
      cancelScheduledNotificationAsync: cancelScheduledNotifMock,
      dismissAllNotificationsAsync: dismissAllNotifsMock,
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const alarm = require('../src/services/alarmAudio.native');

    const triggerSpy = jest.fn();
    alarm.setScheduledTestNotificationId('notif_test_123');
    alarm.scheduleAlarmCountdown(3000, triggerSpy);
    expect(alarm.isAlarmCountdownActive()).toBe(true);

    // Advance 3 seconds -> countdown fires and triggers startAlarmSound
    jest.advanceTimersByTime(3000);
    expect(triggerSpy).toHaveBeenCalledTimes(1);
    expect(alarm.isAlarmCountdownActive()).toBe(false);

    await alarm.startAlarmSound();
    expect(alarm.isAlarmSoundRinging()).toBe(true);
    expect(vibrateMock).toHaveBeenCalled();
    expect(createAsyncMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ shouldPlay: true, isLooping: true, volume: 1.0 })
    );

    // User taps Stop / Close / Back -> must stop & unload expo-av Sound and cancel notification
    await alarm.stopAlarmSound();
    expect(alarm.isAlarmSoundRinging()).toBe(false);
    expect(cancelVibrateMock).toHaveBeenCalled();
    expect(cancelScheduledNotifMock).toHaveBeenCalledWith('notif_test_123');
    expect(dismissAllNotifsMock).toHaveBeenCalled();
    expect(stopAsyncMock).toHaveBeenCalledTimes(1);
    expect(unloadAsyncMock).toHaveBeenCalledTimes(1);
  });

  it('stops and unloads expo-av Sound even if Stop is pressed while createAsync is still loading', async () => {
    const stopAsyncMock = jest.fn(async () => {});
    const unloadAsyncMock = jest.fn(async () => {});
    let resolveCreate!: (val: { sound: { stopAsync: jest.Mock; unloadAsync: jest.Mock } }) => void;

    jest.doMock('react-native', () => ({
      Platform: { OS: 'android' },
      Vibration: { vibrate: jest.fn(), cancel: jest.fn() },
    }));
    jest.doMock('expo-av', () => ({
      Audio: {
        setAudioModeAsync: jest.fn(async () => {}),
        Sound: {
          createAsync: jest.fn(
            () =>
              new Promise((resolve) => {
                resolveCreate = resolve;
              })
          ),
        },
      },
    }));
    jest.doMock('expo-notifications', () => ({
      cancelScheduledNotificationAsync: jest.fn(async () => {}),
      dismissAllNotificationsAsync: jest.fn(async () => {}),
    }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const alarm = require('../src/services/alarmAudio.native');
    const startPromise = alarm.startAlarmSound();

    // Wait microtask for setAudioModeAsync to pass so createAsync is in flight
    await Promise.resolve();
    await Promise.resolve();

    // User immediately hits Stop / Back before createAsync finishes
    await alarm.stopAlarmSound();
    resolveCreate({ sound: { stopAsync: stopAsyncMock, unloadAsync: unloadAsyncMock } });
    await startPromise;

    expect(alarm.isAlarmSoundRinging()).toBe(false);
    expect(stopAsyncMock).toHaveBeenCalledTimes(1);
    expect(unloadAsyncMock).toHaveBeenCalledTimes(1);
  });
});

describe('UI Button Handlers & Modal Cleanup', () => {
  afterEach(() => {
    jest.resetModules();
  });

  it('wires ActiveAlarmModal Close, Back (onRequestClose), Stop, Snooze, and Taken handlers cleanly', () => {
    jest.doMock('react-native', () => ({
      Modal: 'Modal',
      Pressable: 'Pressable',
      Text: 'Text',
      View: 'View',
      StyleSheet: { create: (s: unknown) => s },
    }));
    jest.doMock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ActiveAlarmModal } = require('../src/components/ActiveAlarmModal');
    const onStop = jest.fn();
    const onSnooze = jest.fn();
    const onTaken = jest.fn();

    const tree = ActiveAlarmModal({
      alarm: {
        isTest: false,
        title: 'Time for Lisinopril',
        subtitle: '10 mg',
      },
      snoozeMinutes: 10,
      onStop,
      onSnooze,
      onTaken,
    });

    const modals = collectElements(tree, (el) => el.type === 'Modal');
    expect(modals).toHaveLength(1);
    expect(modals[0].props.onRequestClose).toBe(onStop);
    (modals[0].props.onRequestClose as () => void)();

    const closeBtns = collectElements(
      tree,
      (el) => el.props.accessibilityLabel === 'Close alarm'
    );
    expect(closeBtns).toHaveLength(1);
    (closeBtns[0].props.onPress as () => void)();

    const actionBtns = collectElements(
      tree,
      (el) => typeof el.props.label === 'string' && typeof el.props.onPress === 'function'
    );
    const labels = actionBtns.map((b) => b.props.label);
    expect(labels).toEqual(['TAKEN (Stop Alarm)', 'Snooze 10 min', 'Stop Alarm']);

    for (const btn of actionBtns) {
      (btn.props.onPress as () => void)();
    }

    expect(onTaken).toHaveBeenCalledTimes(1);
    expect(onSnooze).toHaveBeenCalledTimes(1);
    expect(onStop).toHaveBeenCalledTimes(3); // onRequestClose + Close (X) + Stop Alarm
  });

  it('wires DoseCard Taken, Snooze, and Skipped buttons to their handlers', () => {
    jest.doMock('react-native', () => ({
      Pressable: 'Pressable',
      Text: 'Text',
      View: 'View',
      StyleSheet: { create: (s: unknown) => s },
    }));
    jest.doMock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DoseCard } = require('../src/components/DoseCard');
    const onTaken = jest.fn();
    const onSnooze = jest.fn();
    const onSkip = jest.fn();

    const tree = DoseCard({
      dose: {
        id: 'dose_123',
        medicationId: 'med_1',
        medicationName: 'Vitamin D3',
        dosage: '1000 IU',
        scheduledAt: '2026-12-15T08:00:00.000Z',
        status: 'pending',
      },
      snoozeMinutes: 10,
      onTaken,
      onSnooze,
      onSkip,
    });

    const buttons = collectElements(
      tree,
      (el) => typeof el.props.label === 'string' && typeof el.props.onPress === 'function'
    );
    expect(buttons.map((b) => b.props.label)).toEqual(['TAKEN', 'Snooze 10m', 'SKIPPED']);

    for (const btn of buttons) {
      (btn.props.onPress as () => void)();
    }

    expect(onTaken).toHaveBeenCalledWith('dose_123');
    expect(onSnooze).toHaveBeenCalledWith('dose_123');
    expect(onSkip).toHaveBeenCalledWith('dose_123');
  });

  it('wires TodayScreen Add First Medication and +30 Pills refill buttons', () => {
    jest.doMock('react-native', () => ({
      ScrollView: 'ScrollView',
      Pressable: 'Pressable',
      Text: 'Text',
      View: 'View',
      StyleSheet: { create: (s: unknown) => s },
    }));
    jest.doMock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { TodayScreen } = require('../src/screens/TodayScreen');
    const onQuickRefill = jest.fn();
    const onNavigateAddMedication = jest.fn();

    const tree = TodayScreen({
      medications: [],
      doses: [],
      refillAlerts: [
        {
          medicationId: 'med_low',
          medicationName: 'Metformin',
          remainingPills: 3,
          lowStockThreshold: 7,
          isOutOfStock: false,
        },
      ],
      snoozeMinutes: 10,
      onTaken: jest.fn(),
      onSnooze: jest.fn(),
      onSkip: jest.fn(),
      onQuickRefill,
      onNavigateAddMedication,
    });

    const buttons = collectElements(
      tree,
      (el) => typeof el.props.label === 'string' && typeof el.props.onPress === 'function'
    );
    const refillBtn = buttons.find((b) => b.props.label === '+30 Pills');
    const addBtn = buttons.find((b) => b.props.label === 'Add Your First Medication');
    expect(refillBtn).toBeDefined();
    expect(addBtn).toBeDefined();

    (refillBtn!.props.onPress as () => void)();
    (addBtn!.props.onPress as () => void)();

    expect(onQuickRefill).toHaveBeenCalledWith('med_low');
    expect(onNavigateAddMedication).toHaveBeenCalledTimes(1);
  });

  it('wires SettingsScreen Test Loud Alarm and Cancel Test Alarm handlers cleanly', () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'android' },
      Pressable: 'Pressable',
      ScrollView: 'ScrollView',
      Switch: 'Switch',
      Text: 'Text',
      View: 'View',
      Vibration: { vibrate: jest.fn(), cancel: jest.fn() },
      StyleSheet: { create: (s: unknown) => s },
    }));
    jest.doMock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
    jest.doMock('expo-intent-launcher', () => ({
      startActivityAsync: jest.fn(async () => {}),
      ActivityAction: { APP_NOTIFICATION_SETTINGS: 'APP_NOTIFICATION_SETTINGS' },
    }));
    jest.doMock('expo-linking', () => ({ openSettings: jest.fn(async () => {}) }));
    jest.doMock('expo-notifications', () => ({
      setNotificationHandler: jest.fn(),
      getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
      requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
      SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
    }));
    jest.doMock('react', () => {
      const actual = jest.requireActual('react');
      return {
        ...actual,
        useContext: () => ({ showAlert: jest.fn(), showConfirm: jest.fn() }),
      };
    });

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { SettingsScreen } = require('../src/screens/SettingsScreen');
    const onTriggerTestAlarm = jest.fn(async () => {});
    const onCancelTestAlarm = jest.fn(async () => {});
    const onGoogleSignIn = jest.fn();

    const idleTree = SettingsScreen({
      privacy: {
        hideMedNameOnLockScreen: false,
        offlineOnlyMode: true,
        snoozeMinutes: 10,
        defaultDoseWindowMinutes: 60,
      },
      googleUser: null,
      authReady: true,
      authLoading: false,
      testAlarmCountdown: false,
      onUpdatePrivacy: jest.fn(async () => {}),
      onTriggerTestAlarm,
      onCancelTestAlarm,
      onGoogleSignIn,
      onGoogleSignOut: jest.fn(async () => {}),
    });

    const idleBtns = collectElements(
      idleTree,
      (el) => typeof el.props.label === 'string' && typeof el.props.onPress === 'function'
    );
    const testBtn = idleBtns.find((b) => b.props.label === 'Test Loud Alarm (3 sec)');
    const signInBtn = idleBtns.find((b) => b.props.label === 'Sign In with Google');
    expect(testBtn).toBeDefined();
    expect(signInBtn).toBeDefined();

    (testBtn!.props.onPress as () => void)();
    (signInBtn!.props.onPress as () => void)();
    expect(onTriggerTestAlarm).toHaveBeenCalledTimes(1);
    expect(onGoogleSignIn).toHaveBeenCalledTimes(1);

    const countdownTree = SettingsScreen({
      privacy: {
        hideMedNameOnLockScreen: false,
        offlineOnlyMode: true,
        snoozeMinutes: 10,
        defaultDoseWindowMinutes: 60,
      },
      googleUser: null,
      authReady: true,
      authLoading: false,
      testAlarmCountdown: true,
      onUpdatePrivacy: jest.fn(async () => {}),
      onTriggerTestAlarm,
      onCancelTestAlarm,
      onGoogleSignIn,
      onGoogleSignOut: jest.fn(async () => {}),
    });

    const countdownBtns = collectElements(
      countdownTree,
      (el) => typeof el.props.label === 'string' && typeof el.props.onPress === 'function'
    );
    const cancelBtn = countdownBtns.find(
      (b) => b.props.label === 'Cancel Test Alarm (Ringing in 3s...)'
    );
    expect(cancelBtn).toBeDefined();
    (cancelBtn!.props.onPress as () => void)();
    expect(onCancelTestAlarm).toHaveBeenCalledTimes(1);
  });
});
