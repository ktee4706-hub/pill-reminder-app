import { Platform, Vibration } from 'react-native';

interface WebAudioContextLike {
  state: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(value: number, time: number): void };
    connect(dest: unknown): void;
    start(time?: number): void;
    stop(time?: number): void;
  };
  createGain(): {
    gain: {
      setValueAtTime(value: number, time: number): void;
      linearRampToValueAtTime(value: number, time: number): void;
      exponentialRampToValueAtTime(value: number, time: number): void;
    };
    connect(dest: unknown): void;
  };
}

let sharedAudioCtx: WebAudioContextLike | null = null;
let alarmLoopTimer: ReturnType<typeof setInterval> | null = null;
let isRinging = false;

function getWebAudioContext(): WebAudioContextLike | null {
  if (Platform.OS !== 'web') return null;
  const g = globalThis as unknown as {
    AudioContext?: new () => WebAudioContextLike;
    webkitAudioContext?: new () => WebAudioContextLike;
  };
  const Ctor = g.AudioContext || g.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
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
  // Two loud alternating high-attention alarm beeps (880 Hz -> 1175 Hz -> 880 Hz)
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

    osc.start(now + p.offset);
    osc.stop(now + p.offset + p.dur + 0.01);
  }
}

/**
 * Starts a loud, repeating medication alarm tone (Web Audio API on web;
 * repeating vibration + native alarm channel on mobile).
 */
export function startAlarmSound(): void {
  if (isRinging) return;
  isRinging = true;

  if (Platform.OS === 'web') {
    const ctx = getWebAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
      playSingleAlarmBurst(ctx);
      alarmLoopTimer = setInterval(() => {
        if (!isRinging) return;
        const activeCtx = getWebAudioContext();
        if (activeCtx) {
          if (activeCtx.state === 'suspended') {
            activeCtx.resume().catch(() => undefined);
          }
          playSingleAlarmBurst(activeCtx);
        }
      }, 1250);
    }
    return;
  }

  // Native Android / iOS repeating alert vibration alongside system alarm notification sound
  Vibration.vibrate([0, 600, 300, 600, 300], true);
}

/**
 * Immediately silences any active repeating alarm tone and vibration.
 */
export function stopAlarmSound(): void {
  isRinging = false;
  if (alarmLoopTimer !== null) {
    clearInterval(alarmLoopTimer);
    alarmLoopTimer = null;
  }
  if (Platform.OS !== 'web') {
    Vibration.cancel();
  }
}

export function isAlarmSoundRinging(): boolean {
  return isRinging;
}
