import { Audio } from 'expo-av';
import * as Notifications from 'expo-notifications';
import { Vibration } from 'react-native';

// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
const ALARM_TONE_ASSET = require('../../assets/alarm-tone.wav');

const controller: {
  sound: Audio.Sound | null;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  scheduledTestNotificationId: string | null;
  isRinging: boolean;
  startEpoch: number;
} = {
  sound: null,
  countdownTimer: null,
  scheduledTestNotificationId: null,
  isRinging: false,
  startEpoch: 0,
};

export function unlockWebAlarmAudio(): void {}

export function setScheduledTestNotificationId(id: string | null): void {
  controller.scheduledTestNotificationId = id;
}

export function scheduleAlarmCountdown(delayMs: number, onTrigger: () => void): void {
  cancelAlarmCountdown();
  controller.countdownTimer = setTimeout(() => {
    controller.countdownTimer = null;
    onTrigger();
  }, delayMs);
}

export function cancelAlarmCountdown(): void {
  if (controller.countdownTimer !== null) {
    clearTimeout(controller.countdownTimer);
    controller.countdownTimer = null;
  }
}

export function isAlarmCountdownActive(): boolean {
  return controller.countdownTimer !== null;
}

/**
 * Starts a loud, looping native `expo-av` Audio.Sound alarm and vibration,
 * storing the Sound instance in the shared controller for guaranteed cleanup.
 */
export async function startAlarmSound(): Promise<void> {
  if (controller.isRinging) return;
  controller.isRinging = true;
  controller.startEpoch += 1;
  const myEpoch = controller.startEpoch;

  Vibration.vibrate([0, 600, 300, 600, 300], true);

  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: false,
      playThroughEarpieceAndroid: false,
    });

    const { sound } = await Audio.Sound.createAsync(ALARM_TONE_ASSET, {
      shouldPlay: true,
      isLooping: true,
      volume: 1.0,
    });

    // Guard against Stop/Close/Back happening while createAsync was awaiting
    if (!controller.isRinging || controller.startEpoch !== myEpoch) {
      await sound.stopAsync().catch(() => undefined);
      await sound.unloadAsync().catch(() => undefined);
      return;
    }

    if (controller.sound) {
      const stale = controller.sound;
      controller.sound = null;
      await stale.stopAsync().catch(() => undefined);
      await stale.unloadAsync().catch(() => undefined);
    }

    controller.sound = sound;
  } catch {
    // Keep vibration active if audio playback fails on an emulator/device
  }
}

/**
 * Immediately cancels timers, stops & unloads the expo-av Sound instance,
 * cancels vibration, and dismisses any scheduled/delivered test notifications.
 */
export async function stopAlarmSound(): Promise<void> {
  controller.isRinging = false;
  controller.startEpoch += 1;
  cancelAlarmCountdown();

  Vibration.cancel();

  const notifId = controller.scheduledTestNotificationId;
  controller.scheduledTestNotificationId = null;
  if (notifId) {
    await Notifications.cancelScheduledNotificationAsync(notifId).catch(() => undefined);
  }
  await Notifications.dismissAllNotificationsAsync().catch(() => undefined);

  const activeSound = controller.sound;
  controller.sound = null;
  if (activeSound) {
    await activeSound.stopAsync().catch(() => undefined);
    await activeSound.unloadAsync().catch(() => undefined);
  }
}

export function isAlarmSoundRinging(): boolean {
  return controller.isRinging;
}
