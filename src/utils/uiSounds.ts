export type UiSoundKind =
  | 'tap'
  | 'play'
  | 'pause'
  | 'prev'
  | 'next'
  | 'toggle'
  | 'favorite'
  | 'select'
  | 'dice';

let uiAudioCtx: AudioContext | null = null;
let uiSoundsEnabled = true;
let lastPlayedAt = 0;
let idleCloseTimer: number | null = null;

const UI_AUDIO_IDLE_MS = 20000;

function clearIdleCloseTimer(): void {
  if (idleCloseTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(idleCloseTimer);
    idleCloseTimer = null;
  }
}

export function releaseUiAudioContext(): void {
  clearIdleCloseTimer();
  if (uiAudioCtx) {
    const ctx = uiAudioCtx;
    uiAudioCtx = null;
    if (ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }
}

function scheduleIdleClose(): void {
  if (typeof window === 'undefined') return;
  clearIdleCloseTimer();
  idleCloseTimer = window.setTimeout(() => {
    idleCloseTimer = null;
    if (uiAudioCtx && uiAudioCtx.state === 'running') {
      uiAudioCtx.suspend().catch(() => {});
    }
  }, UI_AUDIO_IDLE_MS);
}

export function setUiSoundsEnabled(enabled: boolean): void {
  uiSoundsEnabled = enabled;
  if (!enabled) {
    releaseUiAudioContext();
  }
}

export function isUiSoundsEnabled(): boolean {
  return uiSoundsEnabled;
}

function getUiAudioContext(): AudioContext | null {
  if (!uiSoundsEnabled || typeof window === 'undefined') return null;
  if (typeof document !== 'undefined' && document.hidden) return null;
  if (uiAudioCtx && uiAudioCtx.state === 'closed') {
    uiAudioCtx = null;
  }
  if (!uiAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      uiAudioCtx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      try {
        uiAudioCtx = new AudioCtx();
      } catch {
        return null;
      }
    }
  }
  if (uiAudioCtx.state === 'suspended') {
    uiAudioCtx.resume().catch(() => {});
  }
  scheduleIdleClose();
  return uiAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  startAt: number,
  durationSec: number,
  freqStart: number,
  freqEnd: number,
  peakGain: number,
  type: OscillatorType = 'sine'
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freqStart), startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + Math.min(0.006, durationSec * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.01);
}

export function playUiSound(kind: UiSoundKind = 'tap'): void {
  if (!uiSoundsEnabled) return;

  const nowMs = performance.now();
  if (nowMs - lastPlayedAt < 22) return;
  lastPlayedAt = nowMs;

  const ctx = getUiAudioContext();
  if (!ctx) return;

  const t = ctx.currentTime + 0.004;

  try {
    switch (kind) {
      case 'play': {
        // Warm rising 3-note crystal chime (C5 -> G5 -> C6)
        scheduleTone(ctx, t, 0.055, 523.25, 523.25, 0.072, 'sine');
        scheduleTone(ctx, t + 0.028, 0.065, 783.99, 783.99, 0.064, 'sine');
        scheduleTone(ctx, t + 0.056, 0.095, 1046.5, 1046.5, 0.055, 'triangle');
        break;
      }
      case 'pause': {
        // Gentle descending 2-note close (G5 -> C5)
        scheduleTone(ctx, t, 0.05, 783.99, 659.25, 0.058, 'sine');
        scheduleTone(ctx, t + 0.032, 0.075, 523.25, 440.0, 0.054, 'sine');
        break;
      }
      case 'prev': {
        // Crisp backward step-down double pluck (Lùi)
        scheduleTone(ctx, t, 0.04, 880.0, 587.33, 0.064, 'triangle');
        scheduleTone(ctx, t + 0.028, 0.055, 587.33, 349.23, 0.06, 'sine');
        break;
      }
      case 'next': {
        // Crisp forward step-up double pluck (Tiến)
        scheduleTone(ctx, t, 0.04, 440.0, 659.25, 0.062, 'triangle');
        scheduleTone(ctx, t + 0.028, 0.055, 659.25, 987.77, 0.06, 'sine');
        break;
      }
      case 'toggle': {
        scheduleTone(ctx, t, 0.034, 820, 480, 0.055, 'sine');
        break;
      }
      case 'favorite': {
        scheduleTone(ctx, t, 0.048, 659.25, 783.99, 0.055, 'sine');
        scheduleTone(ctx, t + 0.036, 0.075, 880.0, 1046.5, 0.062, 'sine');
        break;
      }
      case 'select': {
        scheduleTone(ctx, t, 0.046, 587.33, 880.0, 0.065, 'sine');
        scheduleTone(ctx, t + 0.02, 0.05, 880.0, 1046.5, 0.035, 'triangle');
        break;
      }
      case 'dice': {
        scheduleTone(ctx, t, 0.026, 740, 520, 0.055, 'triangle');
        scheduleTone(ctx, t + 0.045, 0.026, 860, 620, 0.052, 'triangle');
        scheduleTone(ctx, t + 0.09, 0.03, 980, 760, 0.048, 'triangle');
        scheduleTone(ctx, t + 0.135, 0.08, 783.99, 1174.66, 0.058, 'sine');
        break;
      }
      case 'tap':
      default: {
        scheduleTone(ctx, t, 0.032, 680, 360, 0.052, 'sine');
        break;
      }
    }
  } catch {
    // Ignore audio context scheduling edge errors
  }
}
