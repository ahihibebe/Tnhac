import type { HapticVibrateStyle } from '../types/music';
import { triggerNativeVibration } from './offlineScanner';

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

export const HAPTIC_STYLE_OPTIONS: Array<{
  id: HapticVibrateStyle;
  label: string;
  hint: string;
}> = [
  { id: 'gentle', label: 'Nhẹ nhàng', hint: 'Êm nhẹ' },
  { id: 'standard', label: 'Tiêu chuẩn', hint: 'Cân bằng' },
  { id: 'crisp', label: 'Gõ nhịp', hint: '2 nhịp gọn' },
  { id: 'strong', label: 'Mạnh mẽ', hint: 'Rõ lực' },
  { id: 'heartbeat', label: 'Nhịp tim', hint: 'Nhấn nhịp' },
];

export function isValidHapticVibrateStyle(value: unknown): value is HapticVibrateStyle {
  return (
    value === 'gentle' ||
    value === 'standard' ||
    value === 'crisp' ||
    value === 'strong' ||
    value === 'heartbeat'
  );
}

let uiAudioCtx: AudioContext | null = null;
let uiSoundsEnabled = true;
let uiHapticsEnabled = true;
let uiMenuHapticsEnabled = true;
let uiHapticStyle: HapticVibrateStyle = 'standard';
let lastPlayedAt = 0;
let lastHapticAt = 0;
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

export function setUiHapticsEnabled(enabled: boolean): void {
  uiHapticsEnabled = enabled;
}

export function isUiHapticsEnabled(): boolean {
  return uiHapticsEnabled;
}

export function setUiMenuHapticsEnabled(enabled: boolean): void {
  uiMenuHapticsEnabled = enabled;
}

export function isUiMenuHapticsEnabled(): boolean {
  return uiMenuHapticsEnabled;
}

export function setUiHapticStyle(style: HapticVibrateStyle): void {
  uiHapticStyle = style;
}

export function getUiHapticStyle(): HapticVibrateStyle {
  return uiHapticStyle;
}

function getHapticAmplitude(style: HapticVibrateStyle): number {
  switch (style) {
    case 'gentle':
      return 115;
    case 'crisp':
      return 220;
    case 'strong':
      return 255;
    case 'heartbeat':
      return 215;
    case 'standard':
    default:
      return 190;
  }
}

function getHapticPattern(kind: UiSoundKind, style: HapticVibrateStyle): number | number[] {
  if (kind === 'dice') {
    switch (style) {
      case 'gentle':
        return [28, 28, 42];
      case 'crisp':
        return [30, 24, 30, 24, 54];
      case 'strong':
        return [70, 36, 98];
      case 'heartbeat':
        return [48, 46, 84, 44, 48];
      case 'standard':
      default:
        return [42, 32, 68];
    }
  }

  const isAccentAction = kind === 'play' || kind === 'favorite';
  const isTapOnly = kind === 'tap';

  switch (style) {
    case 'gentle':
      return isAccentAction ? [14, 18, 18] : isTapOnly ? 12 : 15;
    case 'crisp':
      return isAccentAction ? [16, 20, 24] : isTapOnly ? [12, 18, 14] : [14, 20, 20];
    case 'strong':
      return isAccentAction ? [28, 24, 40] : isTapOnly ? 24 : 30;
    case 'heartbeat':
      return isAccentAction ? [22, 30, 34] : isTapOnly ? [14, 24, 18] : [18, 28, 26];
    case 'standard':
    default:
      if (kind === 'play') return [20, 22, 28];
      if (kind === 'favorite') return [18, 24, 28];
      if (kind === 'pause' || kind === 'prev' || kind === 'next' || kind === 'select') return 20;
      if (kind === 'toggle') return 18;
      return 15;
  }
}

export function triggerUiHaptic(
  kind: UiSoundKind = 'tap',
  options?: { force?: boolean; styleOverride?: HapticVibrateStyle }
): void {
  if (!options?.force) {
    if (!uiHapticsEnabled) return;
    if (kind !== 'dice' && !uiMenuHapticsEnabled) return;
  }
  if (typeof document !== 'undefined' && document.hidden) return;

  const nowMs = performance.now();
  if (!options?.force && nowMs - lastHapticAt < 24) return;
  lastHapticAt = nowMs;

  const style = options?.styleOverride ?? uiHapticStyle;
  const pattern = getHapticPattern(kind, style);
  const amplitude = getHapticAmplitude(style);

  if (triggerNativeVibration(pattern, amplitude)) {
    return;
  }

  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration errors when blocked by device/browser policy
  }
}

export function previewUiHapticStyle(style: HapticVibrateStyle): void {
  triggerUiHaptic('dice', { force: true, styleOverride: style });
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
  triggerUiHaptic(kind);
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
