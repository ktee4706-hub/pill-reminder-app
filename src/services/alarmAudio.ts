import { Platform } from 'react-native';

interface WebOscillatorLike {
  type: string;
  frequency: { setValueAtTime(value: number, time: number): void };
  connect(dest: unknown): void;
  start(time?: number): void;
  stop(time?: number): void;
  disconnect?(): void;
}

interface WebGainLike {
  gain: {
    setValueAtTime(value: number, time: number): void;
    linearRampToValueAtTime(value: number, time: number): void;
    exponentialRampToValueAtTime(value: number, time: number): void;
  };
  connect(dest: unknown): void;
  disconnect?(): void;
}

interface WebAudioContextLike {
  state: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  createOscillator(): WebOscillatorLike;
  createGain(): WebGainLike;
}

const controller: {
  audioCtx: WebAudioContextLike | null;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  loopTimer: ReturnType<typeof setInterval> | null;
  activeOscillators: Set<WebOscillatorLike>;
  activeGains: Set<WebGainLike>;
  isRinging: boolean;
} = {
  audioCtx: null,
  countdownTimer: null,
  loopTimer: null,
  activeOscillators: new Set(),
  activeGains: new Set(),
  isRinging: false,
};

function getWebAudioContext(): WebAudioContextLike | null {
  if (Platform.OS !== 'web') return null;
  const g = globalThis as unknown as {
    AudioContext?: new () => WebAudioContextLike;
    webkitAudioContext?: new () => WebAudioContextLike;
  };
  const Ctor = g.AudioContext || g.webkitAudioContext;
  if (!Ctor) return null;
  if (!controller.audioCtx) {
    controller.audioCtx = new Ctor();
  }
  return controller.audioCtx;
}

/**
 * Call synchronously inside a user tap/click handler on Web so Chrome/Edge
 * permits playing loud alarm audio when a 3-second or scheduled timer fires.
 */
export function unlockWebAlarmAudio(): void {
  const ctx = getWebAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }
}

function playSingleAlarmBurst(ctx: WebAudioContextLike): void {
  const now = ctx.currentTime;
  const pulses = [
    { offset: 0.0, freq: 880, dur: 0.22 },
    { offset: 0.26, freq: 1174.66, dur: 0.22 },
    { offset: 0.52, freq: 880, dur: 0.26 },
  ];

  for (const p of pulses) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(p.freq, now + p.offset);

    gain.gain.setValueAtTime(0.001, now + p.offset);
    gain.gain.linearRampToValueAtTime(0.75, now + p.offset + 0.02);
    gain.gain.setValueAtTime(0.75, now + p.offset + p.dur - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + p.offset + p.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);

    controller.activeOscillators.add(osc);
    controller.activeGains.add(gain);

    osc.start(now + p.offset);
    osc.stop(now + p.offset + p.dur + 0.01);
  }
}

export function setScheduledTestNotificationId(_id: string | null): void {}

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
 * Starts a loud, repeating medication alarm tone via Web Audio API.
 */
export async function startAlarmSound(): Promise<void> {
  if (controller.isRinging) return;
  controller.isRinging = true;

  if (Platform.OS === 'web') {
    const ctx = getWebAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
      playSingleAlarmBurst(ctx);
      controller.loopTimer = setInterval(() => {
        if (!controller.isRinging) return;
        const activeCtx = getWebAudioContext();
        if (activeCtx) {
          if (activeCtx.state === 'suspended') {
            activeCtx.resume().catch(() => undefined);
          }
          playSingleAlarmBurst(activeCtx);
        }
      }, 1250);
    }
  }
}

/**
 * Immediately clears all countdown/loop timers and stops any active alarm oscillators.
 */
export async function stopAlarmSound(): Promise<void> {
  controller.isRinging = false;
  cancelAlarmCountdown();

  if (controller.loopTimer !== null) {
    clearInterval(controller.loopTimer);
    controller.loopTimer = null;
  }

  for (const osc of controller.activeOscillators) {
    try {
      osc.stop(0);
      osc.disconnect?.();
    } catch {
      // Oscillator may have already finished
    }
  }
  controller.activeOscillators.clear();

  for (const gain of controller.activeGains) {
    try {
      gain.disconnect?.();
    } catch {
      // Ignore already-disconnected nodes
    }
  }
  controller.activeGains.clear();
}

export function isAlarmSoundRinging(): boolean {
  return controller.isRinging;
}
