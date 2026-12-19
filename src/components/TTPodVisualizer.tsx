import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { AudioWaveform, Check, Clock3, Copy, FileText, Loader2, Pause, Pencil, Play, Plus, RotateCcw, Save, Search, SkipBack, SkipForward, Trash2, Undo2, X } from 'lucide-react';
import type { AppearanceSettings, Track, VisualizerMode } from '../types/music';
import { alignLyricsWithAi, cleanTitleAndArtistForSearch } from '../utils/lyricsOnline';
import { detectVocalPhraseTimestampsOffline } from '../utils/offlineLyricsAlign';
import { buildLineKaraokeTokens, parseLyrics } from '../utils/format';
import { getUiThemePalette, resolveUiColor } from '../utils/themeColors';
import { TrackCoverImage } from './TrackCoverImage';

export interface VisualizerAudioBadge {
  isHiRes: boolean;
  isLossless?: boolean;
  format: string;
  specText?: string;
}

export interface VisualizerLyricsSearchState {
  searching: boolean;
  error?: string;
  savedNotice?: string;
}

interface TTPodVisualizerProps {
  active?: boolean;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  mode: VisualizerMode;
  track?: Track | null;
  prevTrack?: Track | null;
  nextTrack?: Track | null;
  coverUrl?: string;
  appearance?: AppearanceSettings;
  trackTitle: string;
  audioBadge?: VisualizerAudioBadge | null;
  currentTime?: number;
  duration?: number;
  getLiveCurrentTime?: () => number;
  onSeek?: (timeSec: number) => void;
  onTogglePlay?: () => void;
  onRequestAnalyser?: () => void;
  onResolveAudioUrl?: (track: Track) => Promise<string>;
  lyrics?: string;
  lyricsSearchState?: VisualizerLyricsSearchState;
  onSearchLyricsOnline?: (overrideQuery?: { title: string; artist: string }) => void;
  onUpdateLyrics?: (newLyrics: string) => Promise<void> | void;
  onDeleteLyrics?: () => Promise<void> | void;
  openLyricsCreatorSignal?: { seq: number; trackId?: string } | null;
  onSwipePrev?: () => void;
  onSwipeNext?: () => void;
}

interface StudioLyricLine {
  id: number;
  time: number | null;
  text: string;
}

const STUDIO_LRC_TIME_TAG_RE = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
const STUDIO_LRC_META_RE = /^\[(?:ti|ar|al|au|lr|length|by|offset|re|ve|id):[^\]]*\]$/i;
const STUDIO_INLINE_WORD_TIME_RE = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g;

function formatLrcTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalCentis = Math.round(safe * 100);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`;
}

function parseStudioLines(raw: string, nextIdRef: { current: number }): StudioLyricLine[] {
  if (!raw.trim()) return [];
  const rows = raw.split(/\r?\n/);
  const out: StudioLyricLine[] = [];
  for (const row of rows) {
    const trimmed = row.trim();
    if (!trimmed) continue;
    if (STUDIO_LRC_META_RE.test(trimmed)) continue;
    const matches = Array.from(trimmed.matchAll(STUDIO_LRC_TIME_TAG_RE));
    const cleanText = trimmed
      .replace(STUDIO_LRC_TIME_TAG_RE, '')
      .replace(STUDIO_INLINE_WORD_TIME_RE, '')
      .trim();
    if (!cleanText) continue;
    let time: number | null = null;
    if (matches.length > 0) {
      const m = matches[0];
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const ms = Number((m[3] || '0').padEnd(3, '0').slice(0, 3));
      time = mins * 60 + secs + ms / 1000;
    }
    nextIdRef.current += 1;
    out.push({ id: nextIdRef.current, time, text: cleanText });
  }
  return out;
}

function serializeStudioLines(lines: StudioLyricLine[]): string {
  return lines
    .filter((line) => line.text.trim().length > 0)
    .map((line) =>
      line.time !== null
        ? `${formatLrcTimestamp(line.time)} ${line.text.trim()}`
        : line.text.trim()
    )
    .join('\n');
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | number[]
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
}

function hexToRgb(hex?: string): { r: number; g: number; b: number } {
  if (!hex) return { r: 14, g: 165, b: 233 };
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 14, g: 165, b: 233 };
}

function mixWithWhite(
  rgb: { r: number; g: number; b: number },
  amount: number
): { r: number; g: number; b: number } {
  return {
    r: Math.round(rgb.r + (255 - rgb.r) * amount),
    g: Math.round(rgb.g + (255 - rgb.g) * amount),
    b: Math.round(rgb.b + (255 - rgb.b) * amount),
  };
}

function shiftHueRgb(
  rgb: { r: number; g: number; b: number },
  deg: number
): { r: number; g: number; b: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }

  const nextH = ((((h * 360 + deg) % 360) + 360) % 360) / 360;
  const nextS = Math.max(0.76, s);
  const nextL = Math.min(0.66, Math.max(0.54, l));

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = nextL < 0.5 ? nextL * (1 + nextS) : nextL + nextS - nextL * nextS;
  const p = 2 * nextL - q;
  return {
    r: Math.round(hue2rgb(p, q, nextH + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, nextH) * 255),
    b: Math.round(hue2rgb(p, q, nextH - 1 / 3) * 255),
  };
}

interface SpectrumCanvasStageProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  mode: 'bars' | 'wave' | 'disc';
  barColor: string;
  barOpacity: number;
  onRequestAnalyser?: () => void;
}

const SpectrumCanvasStage = memo(function SpectrumCanvasStage({
  analyser,
  isPlaying,
  mode,
  barColor,
  barOpacity,
  onRequestAnalyser,
}: SpectrumCanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(56).fill(0));
  const peakHoldRef = useRef<number[]>(new Array(56).fill(0));
  const peakVelRef = useRef<number[]>(new Array(56).fill(0));
  const smoothBarsRef = useRef<number[]>(new Array(56).fill(0));
  const barAutoPeakRef = useRef<number>(0.72);
  const phaseRef = useRef<number>(0);
  const bassAvgRef = useRef<number>(0.12);
  const midAvgRef = useRef<number>(0.1);
  const beatPulseRef = useRef<number>(0);
  const beatSignRef = useRef<number>(1);
  const beatCountRef = useRef<number>(0);
  const lastBeatAtRef = useRef<number>(0);
  const lastMidBeatAtRef = useRef<number>(0);
  const smoothSwingRef = useRef<number>(0);
  const smoothLiftRef = useRef<number>(0);
  const wavePulsesRef = useRef<
    Array<{
      channel: 0 | 1;
      cx: number;
      vx: number;
      sigma: number;
      amp: number;
      age: number;
      life: number;
    }>
  >([]);
  const discTimeRef = useRef<number>(0);
  const discAngleRef = useRef<number>(0);
  const discEnergyRef = useRef<number>(0.08);

  const modeRef = useRef<'bars' | 'wave' | 'disc'>(mode);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const analyserRef = useRef<AnalyserNode | null>(analyser);
  const barColorRef = useRef<string>(barColor);
  const barOpacityRef = useRef<number>(barOpacity);
  const onRequestAnalyserRef = useRef<(() => void) | undefined>(onRequestAnalyser);
  const wakeLoopRef = useRef<((idleFrames?: number) => void) | null>(null);

  modeRef.current = mode;
  isPlayingRef.current = isPlaying;
  analyserRef.current = analyser;
  barColorRef.current = barColor;
  barOpacityRef.current = barOpacity;
  onRequestAnalyserRef.current = onRequestAnalyser;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let disposed = false;
    let idleFramesRemaining = isPlayingRef.current ? 0 : 24;
    let freqData = new Uint8Array(analyserRef.current ? analyserRef.current.frequencyBinCount : 128);
    let timeData = new Uint8Array(analyserRef.current ? analyserRef.current.frequencyBinCount : 128);

    const syncBuffers = (node: AnalyserNode | null) => {
      const targetLen = node ? node.frequencyBinCount : 128;
      if (freqData.length !== targetLen) {
        freqData = new Uint8Array(targetLen);
        timeData = new Uint8Array(targetLen);
      }
    };

    let measuredDiscRadius = 0;
    const syncDiscRadius = () => {
      const discEl = canvas.parentElement?.parentElement?.querySelector<HTMLElement>(
        '.tnhac-landscape-disc-center'
      );
      if (discEl && discEl.offsetWidth > 12) {
        measuredDiscRadius = discEl.offsetWidth * 0.5;
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      syncDiscRadius();
    };

    let lastModeDrawn: 'bars' | 'wave' | 'disc' | null = null;
    let lastFrameAt = performance.now();

    let cachedGradKey = '';
    let cachedBarGrad: CanvasGradient | null = null;
    let cachedBaselineStroke = '';
    let cachedReflectionFill = '';
    let cachedPeakFill = '';

    let cachedLaserKey = '';
    let cachedLaser1Outer = '';
    let cachedLaser1Mid = '';
    let cachedLaser1Core = '';
    let cachedLaser2Outer = '';
    let cachedLaser2Mid = '';
    let cachedLaser2Core = '';
    let cachedLaser3Outer = '';
    let cachedLaser3Mid = '';
    let cachedLaser3Core = '';
    let cachedLaserSilverOuter = '';
    let cachedLaserSilverMid = '';
    let cachedLaserSilverCore = '';
    let cachedDiscWhiteOuter = '';
    let cachedDiscWhiteMid = '';
    let cachedDiscWhiteCore = '';

    const ensureLaserPalette = () => {
      const laserKey = `${barColorRef.current}|${barOpacityRef.current.toFixed(2)}`;
      if (laserKey === cachedLaserKey) return;
      cachedLaserKey = laserKey;
      const rgb1 = hexToRgb(barColorRef.current);
      const rgb2 = shiftHueRgb(rgb1, 145);
      const rgb3 = shiftHueRgb(rgb1, 240);
      const core1 = mixWithWhite(rgb1, 0.72);
      const core2 = mixWithWhite(rgb2, 0.78);
      const core3 = mixWithWhite(rgb3, 0.78);
      const silverTint = mixWithWhite(rgb2, 0.82);
      const alpha = barOpacityRef.current;
      const coreAlpha = Math.min(1, 0.45 + alpha * 0.55);

      cachedLaser1Outer = `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, ${(alpha * 0.28).toFixed(3)})`;
      cachedLaser1Mid = `rgba(${rgb1.r}, ${rgb1.g}, ${rgb1.b}, ${Math.min(1, alpha * 0.94).toFixed(3)})`;
      cachedLaser1Core = `rgba(${core1.r}, ${core1.g}, ${core1.b}, ${coreAlpha.toFixed(3)})`;

      cachedLaser2Outer = `rgba(${rgb2.r}, ${rgb2.g}, ${rgb2.b}, ${(alpha * 0.24).toFixed(3)})`;
      cachedLaser2Mid = `rgba(${rgb2.r}, ${rgb2.g}, ${rgb2.b}, ${Math.min(1, alpha * 0.9).toFixed(3)})`;
      cachedLaser2Core = `rgba(${core2.r}, ${core2.g}, ${core2.b}, ${coreAlpha.toFixed(3)})`;

      cachedLaser3Outer = `rgba(${rgb3.r}, ${rgb3.g}, ${rgb3.b}, ${(alpha * 0.24).toFixed(3)})`;
      cachedLaser3Mid = `rgba(${rgb3.r}, ${rgb3.g}, ${rgb3.b}, ${Math.min(1, alpha * 0.9).toFixed(3)})`;
      cachedLaser3Core = `rgba(${core3.r}, ${core3.g}, ${core3.b}, ${coreAlpha.toFixed(3)})`;

      cachedLaserSilverOuter = `rgba(${silverTint.r}, ${silverTint.g}, ${silverTint.b}, ${(alpha * 0.22).toFixed(3)})`;
      cachedLaserSilverMid = `rgba(232, 242, 255, ${Math.min(1, alpha * 0.88).toFixed(3)})`;
      cachedLaserSilverCore = `rgba(255, 255, 255, ${Math.min(1, 0.62 + alpha * 0.38).toFixed(3)})`;

      cachedDiscWhiteOuter = `rgba(255, 255, 255, ${(alpha * 0.28).toFixed(3)})`;
      cachedDiscWhiteMid = `rgba(255, 255, 255, ${Math.min(1, 0.45 + alpha * 0.5).toFixed(3)})`;
      cachedDiscWhiteCore = `rgba(255, 255, 255, ${Math.min(1, 0.78 + alpha * 0.22).toFixed(3)})`;
    };

    const drawFrame = () => {
      if (canvas.width <= 1 || canvas.height <= 1) {
        resize();
        if (canvas.width <= 1 || canvas.height <= 1) return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
      lastFrameAt = now;

      const activeMode = modeRef.current;
      if (activeMode === 'disc' && (lastModeDrawn !== 'disc' || measuredDiscRadius <= 0)) {
        syncDiscRadius();
      }
      lastModeDrawn = activeMode;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const playing = isPlayingRef.current;
      const activeAnalyser = analyserRef.current;

      syncBuffers(activeAnalyser);

      ctx.save();
      try {
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        if (activeAnalyser && playing) {
          activeAnalyser.getByteFrequencyData(freqData);
          activeAnalyser.getByteTimeDomainData(timeData);
        } else {
          freqData.fill(0);
          timeData.fill(128);
        }

        phaseRef.current += (playing ? 2.7 : 0.72) * dt;

        if (activeMode === 'bars') {
          const barCount = Math.min(48, Math.max(24, Math.floor(width / 14)));
          const gap = Math.max(3, Math.floor(width * 0.005));
          const totalGap = gap * (barCount - 1);
          const barWidth = Math.max(4, (width - 16 - totalGap) / barCount);
          const startX = (width - (barWidth * barCount + totalGap)) / 2;
          const baselineY = height - 14;
          const maxBarHeight = Math.max(36, Math.floor(height * 0.48));

          const gradKey = `${barColorRef.current}|${barOpacityRef.current.toFixed(2)}|${baselineY}|${maxBarHeight}`;
          if (gradKey !== cachedGradKey || !cachedBarGrad) {
            cachedGradKey = gradKey;
            const rgb = hexToRgb(barColorRef.current);
            const alpha = barOpacityRef.current;
            const lightR = Math.round(rgb.r + (255 - rgb.r) * 0.45);
            const lightG = Math.round(rgb.g + (255 - rgb.g) * 0.45);
            const lightB = Math.round(rgb.b + (255 - rgb.b) * 0.45);
            const darkR = Math.round(rgb.r * 0.72);
            const darkG = Math.round(rgb.g * 0.72);
            const darkB = Math.round(rgb.b * 0.72);

            cachedBaselineStroke = `rgba(${lightR}, ${lightG}, ${lightB}, ${Math.min(0.65, alpha * 0.55).toFixed(3)})`;
            cachedReflectionFill = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(alpha * 0.3).toFixed(3)})`;
            cachedPeakFill = `rgba(${lightR}, ${lightG}, ${lightB}, ${Math.min(1, alpha + 0.2).toFixed(3)})`;

            const grad = ctx.createLinearGradient(0, baselineY - maxBarHeight, 0, baselineY);
            grad.addColorStop(0, `rgba(${lightR}, ${lightG}, ${lightB}, ${(alpha * 0.92).toFixed(3)})`);
            grad.addColorStop(0.5, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(3)})`);
            grad.addColorStop(1, `rgba(${darkR}, ${darkG}, ${darkB}, ${Math.min(1, alpha * 1.05).toFixed(3)})`);
            cachedBarGrad = grad;
          }

          ctx.strokeStyle = cachedBaselineStroke;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(startX, baselineY + 1);
          ctx.lineTo(startX + barWidth * barCount + totalGap, baselineY + 1);
          ctx.stroke();

          const binLimit = Math.max(4, Math.floor(freqData.length * 0.78));
          const usableBins = Math.max(2, binLimit - 2);
          const radius = Math.min(3, barWidth / 2);
          const dtFrames = dt * 60;
          // Classic TTPod asymmetric ballistics: crisp fast attack, silky weighty decay
          const attackAlpha = 1 - Math.pow(1 - 0.62, dtFrames);
          const decayAlpha = 1 - Math.pow(1 - 0.145, dtFrames);
          const autoDecay = Math.pow(0.996, dtFrames);

          // Sample log-spaced musical octave slices & track rolling frame peak for auto-gain
          const rawLevels = new Float32Array(barCount);
          let frameMax = 0;
          if (activeAnalyser && playing) {
            for (let i = 0; i < barCount; i += 1) {
              const t0 = i / barCount;
              const t1 = (i + 1) / barCount;
              const b0 = Math.min(binLimit - 1, 1 + Math.floor(Math.pow(t0, 1.55) * usableBins));
              const b1 = Math.min(
                binLimit,
                Math.max(b0 + 1, 1 + Math.floor(Math.pow(t1, 1.55) * usableBins))
              );
              let sliceSum = 0;
              let sliceMax = 0;
              for (let b = b0; b < b1; b += 1) {
                const v = freqData[b] / 255;
                sliceSum += v;
                if (v > sliceMax) sliceMax = v;
              }
              const sliceAvg = sliceSum / Math.max(1, b1 - b0);
              const raw = sliceMax * 0.65 + sliceAvg * 0.35;
              const tNorm = barCount > 1 ? i / (barCount - 1) : 0;
              // Treble tilt keeps mids/highs lively alongside bass kicks
              const tilt = 0.88 + 0.42 * tNorm;
              // Slight contrast gamma opens crisp valleys between bouncing TTPod bars
              const shaped = Math.pow(Math.max(0, Math.min(1, raw)), 1.32) * tilt;
              rawLevels[i] = shaped;
              if (shaped > frameMax) frameMax = shaped;
            }
            barAutoPeakRef.current = Math.max(
              0.58,
              Math.min(1.25, Math.max(barAutoPeakRef.current * autoDecay, frameMax * 0.94))
            );
          } else {
            barAutoPeakRef.current = Math.max(0.72, barAutoPeakRef.current * autoDecay);
          }
          const gain = playing ? 0.92 / barAutoPeakRef.current : 1;

          for (let i = 0; i < barCount; i += 1) {
            const idleVal = 0.03 + 0.018 * Math.sin(phaseRef.current * 1.4 + i * 0.25);
            const target = playing
              ? Math.max(0.03, Math.min(1, rawLevels[i] * gain))
              : idleVal;

            const prevNorm = smoothBarsRef.current[i];
            const alpha = target > prevNorm ? attackAlpha : decayAlpha;
            const nextNorm = prevNorm + (target - prevNorm) * alpha;
            smoothBarsRef.current[i] = nextNorm;
            const barH = nextNorm * maxBarHeight;

            // Classic TTPod floating peak cap: brief hover then gravity-accelerated drop
            let peakNorm = peaksRef.current[i];
            if (nextNorm >= peakNorm) {
              peakNorm = nextNorm;
              peakHoldRef.current[i] = 0.16;
              peakVelRef.current[i] = 0;
            } else if (peakHoldRef.current[i] > 0) {
              peakHoldRef.current[i] = Math.max(0, peakHoldRef.current[i] - dt);
            } else {
              peakVelRef.current[i] += 2.6 * dt;
              peakNorm = Math.max(nextNorm, peakNorm - peakVelRef.current[i] * dt);
            }
            peaksRef.current[i] = peakNorm;

            const x = startX + i * (barWidth + gap);
            const y = baselineY - barH;

            ctx.fillStyle = cachedBarGrad;
            drawRoundedBar(ctx, x, y, barWidth, Math.max(2, barH), [radius, radius, 1, 1]);

            ctx.fillStyle = cachedReflectionFill;
            ctx.fillRect(x, baselineY + 3, barWidth, Math.min(12, barH * 0.16));

            const peakY = baselineY - peakNorm * maxBarHeight - 4;
            ctx.fillStyle = cachedPeakFill;
            drawRoundedBar(ctx, x, Math.max(4, peakY), barWidth, 2.5, 1.25);
          }
        } else if (activeMode === 'wave') {
          ensureLaserPalette();

          const midY = height * 0.54;
          const x0 = 0;
          const x1 = width;
          const spanW = Math.max(2, x1 - x0);
          const pulses = wavePulsesRef.current;

          let bassNow = 0;
          let midNow = 0;
          if (activeAnalyser && playing) {
            const bassEnd = Math.min(freqData.length, 12);
            for (let i = 0; i < bassEnd; i += 1) bassNow += freqData[i];
            bassNow /= Math.max(1, bassEnd) * 255;

            const midStart = Math.min(freqData.length, 12);
            const midEnd = Math.min(freqData.length, 38);
            for (let i = midStart; i < midEnd; i += 1) midNow += freqData[i];
            midNow /= Math.max(1, midEnd - midStart) * 255;

            const prevBass = bassAvgRef.current;
            bassAvgRef.current = prevBass * 0.89 + bassNow * 0.11;
            const bassDelta = bassNow - prevBass * 1.06;

            const prevMid = midAvgRef.current;
            midAvgRef.current = prevMid * 0.89 + midNow * 0.11;
            const midDelta = midNow - prevMid * 1.08;

            const spawnPair = (strength: number) => {
              beatCountRef.current += 1;
              const idx = beatCountRef.current;
              const baseCx = 0.2 + ((idx * 0.37) % 0.46);
              const pairDir = idx % 2 === 0 ? 1 : -1;
              const shift = baseCx < 0.45 ? 0.105 : -0.105;
              const drift = 0.14 * pairDir;

              // Cặp bầu sóng trắng bạc & màu chính tách đối xứng lên/xuống giao nhau theo beat
              pulses.push({
                channel: 0,
                cx: baseCx,
                vx: drift * 0.85,
                sigma: 0.072,
                amp: Math.min(1, 0.56 + strength * 0.48),
                age: 0,
                life: 0.88,
              });
              pulses.push({
                channel: 1,
                cx: Math.max(0.14, Math.min(0.86, baseCx + shift)),
                vx: drift,
                sigma: 0.086,
                amp: Math.min(1.15, 0.72 + strength * 0.55),
                age: 0,
                life: 0.96,
              });
            };

            if (bassDelta > 0.025 && now - lastBeatAtRef.current > 155) {
              lastBeatAtRef.current = now;
              const strength = Math.min(1, bassDelta * 5.2 + Math.max(0, bassNow - 0.35) * 0.55);
              beatPulseRef.current = Math.max(beatPulseRef.current, 0.55 + strength * 0.45);
              spawnPair(strength);
            } else if (bassNow > 0.5 && now - lastBeatAtRef.current > 290) {
              lastBeatAtRef.current = now;
              const strength = Math.min(0.85, (bassNow - 0.32) * 1.15);
              beatPulseRef.current = Math.max(beatPulseRef.current, 0.42 + strength * 0.4);
              spawnPair(strength);
            }

            if (midDelta > 0.032 && now - lastMidBeatAtRef.current > 210 && pulses.length < 7) {
              lastMidBeatAtRef.current = now;
              const mIdx = beatCountRef.current + 1;
              const mCx = mIdx % 2 === 0 ? 0.84 : 0.16;
              pulses.push({
                channel: mIdx % 2 === 0 ? 1 : 0,
                cx: mCx,
                vx: mCx > 0.5 ? -0.1 : 0.1,
                sigma: 0.064,
                amp: Math.min(0.7, 0.34 + midDelta * 4.5),
                age: 0,
                life: 0.72,
              });
            }

            while (pulses.length > 8) {
              pulses.shift();
            }
          }

          beatPulseRef.current *= Math.pow(0.03, dt);
          if (!playing && beatPulseRef.current < 0.004) {
            beatPulseRef.current = 0;
          }

          const ageStep = playing ? dt : dt * 3.8;
          for (let p = pulses.length - 1; p >= 0; p -= 1) {
            const pulse = pulses[p];
            pulse.age += ageStep;
            pulse.cx += pulse.vx * dt;
            if (pulse.age >= pulse.life) {
              pulses.splice(p, 1);
            }
          }

          const beat = playing ? beatPulseRef.current : 0;
          const segments = 96;
          const xs: number[] = new Array(segments + 1);
          const disp0: number[] = new Array(segments + 1);
          const disp1: number[] = new Array(segments + 1);
          const maxAmp = Math.min(height * 0.34, 74);

          for (let i = 0; i <= segments; i += 1) {
            const t = i / segments;
            xs[i] = x0 + spanW * t;
            let sum0 = 0;
            let sum1 = 0;

            for (let p = 0; p < pulses.length; p += 1) {
              const pulse = pulses[p];
              const d = (t - pulse.cx) / pulse.sigma;
              if (Math.abs(d) > 3.2) continue;

              const rise = Math.min(1, pulse.age / 0.085);
              const fall = Math.pow(Math.max(0, 1 - pulse.age / pulse.life), 1.4);
              const env = pulse.amp * Math.sin(rise * Math.PI * 0.5) * fall;
              const gauss = Math.exp(-0.5 * d * d) * env;

              if (pulse.channel === 0) sum0 += gauss;
              else sum1 += gauss;
            }

            disp0[i] = maxAmp * Math.tanh(sum0);
            disp1[i] = maxAmp * Math.tanh(sum1);
          }

          const traceSymmetricCurve = (disps: number[], sign: 1 | -1) => {
            ctx.beginPath();
            ctx.moveTo(xs[0], midY + sign * disps[0]);
            for (let i = 1; i < xs.length - 1; i += 1) {
              const xc = (xs[i] + xs[i + 1]) * 0.5;
              const yc = midY + sign * ((disps[i] + disps[i + 1]) * 0.5);
              ctx.quadraticCurveTo(xs[i], midY + sign * disps[i], xc, yc);
            }
            const last = xs.length - 1;
            ctx.lineTo(xs[last], midY + sign * disps[last]);
          };

          const strokeChannelHalo = (disps: number[], outerColor: string, widthPx: number) => {
            ctx.strokeStyle = outerColor;
            ctx.lineWidth = widthPx;
            traceSymmetricCurve(disps, -1);
            ctx.stroke();
            traceSymmetricCurve(disps, 1);
            ctx.stroke();
          };

          const strokeChannelBeams = (
            disps: number[],
            midColor: string,
            coreColor: string,
            midWidth: number,
            coreWidth: number
          ) => {
            ctx.strokeStyle = midColor;
            ctx.lineWidth = midWidth;
            traceSymmetricCurve(disps, -1);
            ctx.stroke();
            traceSymmetricCurve(disps, 1);
            ctx.stroke();

            ctx.strokeStyle = coreColor;
            ctx.lineWidth = coreWidth;
            traceSymmetricCurve(disps, -1);
            ctx.stroke();
            traceSymmetricCurve(disps, 1);
            ctx.stroke();
          };

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          // Lớp quầng sáng laser nền
          strokeChannelHalo(disp1, cachedLaser1Outer, 9.5 + beat * 4.5);
          strokeChannelHalo(disp0, cachedLaserSilverOuter, 7.0 + beat * 3.0);

          // Cặp sóng đối xứng màu chính (trên & dưới tâm)
          strokeChannelBeams(disp1, cachedLaser1Mid, cachedLaser1Core, 3.2 + beat * 0.9, 1.35);

          // Cặp sóng đối xứng trắng bạc đan chéo (trên & dưới tâm)
          strokeChannelBeams(disp0, cachedLaserSilverMid, cachedLaserSilverCore, 2.5 + beat * 0.7, 1.15);
        } else if (activeMode === 'disc') {
          ensureLaserPalette();

          const cx = width * 0.5;
          const cy = height * 0.5;
          const fallbackRadius = width >= 640 ? 56 : 48;
          const discRadius = Math.max(
            32,
            Math.min(Math.min(width, height) * 0.36, measuredDiscRadius > 0 ? measuredDiscRadius : fallbackRadius)
          );

          let rawEnergy = 0;
          if (activeAnalyser && playing) {
            const energyBins = Math.min(32, freqData.length);
            for (let i = 0; i < energyBins; i += 1) rawEnergy += freqData[i];
            rawEnergy /= Math.max(1, energyBins) * 255;
          } else {
            rawEnergy = 0.05;
          }
          discEnergyRef.current = discEnergyRef.current * 0.82 + rawEnergy * 0.18;
          const energy = discEnergyRef.current;

          // 3 đường cong tròn đối xứng quay lúc ngược, lúc xuôi mượt quanh đĩa
          discTimeRef.current += dt * (playing ? 1.0 : 0.25);
          const dirWave = Math.tanh(Math.sin(discTimeRef.current * 0.85) * 2.6);
          const angularSpeed = playing ? 1.9 + energy * 2.2 : 0.28;
          discAngleRef.current += dirWave * angularSpeed * dt;

          // Bán kính hình tròn chuẩn bo sát đĩa xoay, không có sóng gợn
          const ringRadius = Math.min(
            Math.min(width, height) * 0.44,
            discRadius + 10.5
          );
          const arcSpan = 1.48; // ~85 độ mỗi cung tròn đối xứng 120 độ

          ctx.lineCap = 'round';

          for (let k = 0; k < 3; k += 1) {
            const centerAngle = discAngleRef.current + (k * Math.PI * 2) / 3;
            const startAngle = centerAngle - arcSpan * 0.5;
            const endAngle = centerAngle + arcSpan * 0.5;

            ctx.beginPath();
            ctx.arc(cx, cy, ringRadius, startAngle, endAngle);

            ctx.strokeStyle = cachedDiscWhiteOuter;
            ctx.lineWidth = 15 + energy * 3.0;
            ctx.stroke();

            ctx.strokeStyle = cachedDiscWhiteMid;
            ctx.lineWidth = 8.5;
            ctx.stroke();

            ctx.strokeStyle = cachedDiscWhiteCore;
            ctx.lineWidth = 3.0;
            ctx.stroke();
          }
        }
      } finally {
        ctx.restore();
      }
    };

    let needsResize = true;
    let lastEnsureCheckAt = 0;

    const ensureLiveAudio = (force = false) => {
      if (!isPlayingRef.current || (typeof document !== 'undefined' && document.hidden)) return;
      const now = performance.now();
      if (!force && now - lastEnsureCheckAt < 700) return;
      lastEnsureCheckAt = now;
      const node = analyserRef.current;
      if (!node) {
        onRequestAnalyserRef.current?.();
      } else if (node.context && node.context.state !== 'running') {
        const audioCtx = node.context as AudioContext;
        if (typeof audioCtx.resume === 'function') {
          audioCtx.resume().catch(() => {});
        }
      }
    };

    const runTick = () => {
      rafId = 0;
      if (disposed) return;

      if (needsResize) {
        needsResize = false;
        resize();
      }
      ensureLiveAudio(false);
      drawFrame();

      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(runTick);
      } else if (idleFramesRemaining > 0) {
        idleFramesRemaining -= 1;
        rafId = requestAnimationFrame(runTick);
      }
    };

    const wakeLoop = (idleFrames = 24) => {
      if (disposed) return;
      idleFramesRemaining = Math.max(idleFramesRemaining, idleFrames);
      if (!rafId) {
        rafId = requestAnimationFrame(runTick);
      }
    };

    wakeLoopRef.current = wakeLoop;

    const handleWakeFromBackground = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      needsResize = true;
      ensureLiveAudio(true);
      wakeLoop(isPlayingRef.current ? 0 : 24);
    };

    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) return;
      needsResize = true;
      wakeLoop(2);
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', handleWakeFromBackground);
    window.addEventListener('pageshow', handleWakeFromBackground);
    window.addEventListener('focus', handleWakeFromBackground);
    ensureLiveAudio(true);
    wakeLoop(isPlayingRef.current ? 0 : 12);

    return () => {
      disposed = true;
      wakeLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleWakeFromBackground);
      window.removeEventListener('pageshow', handleWakeFromBackground);
      window.removeEventListener('focus', handleWakeFromBackground);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  useEffect(() => {
    if (isPlaying && !analyser) {
      onRequestAnalyserRef.current?.();
    } else if (isPlaying && analyser?.context && analyser.context.state !== 'running') {
      const audioCtx = analyser.context as AudioContext;
      if (typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
    }
    wakeLoopRef.current?.(isPlaying ? 0 : 24);
  }, [mode, isPlaying, analyser, barColor, barOpacity]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 z-10 w-full h-full block"
    />
  );
});

export const TTPodVisualizer = memo(function TTPodVisualizer({
  active = true,
  analyser,
  isPlaying,
  mode,
  track,
  prevTrack,
  nextTrack,
  coverUrl,
  appearance,
  trackTitle,
  audioBadge,
  currentTime = 0,
  duration = 0,
  getLiveCurrentTime,
  onSeek,
  onTogglePlay,
  onRequestAnalyser,
  onResolveAudioUrl,
  lyrics,
  lyricsSearchState,
  onSearchLyricsOnline,
  onUpdateLyrics,
  onDeleteLyrics,
  openLyricsCreatorSignal,
  onSwipePrev,
  onSwipeNext,
}: TTPodVisualizerProps) {
  const uiTheme = getUiThemePalette(resolveUiColor(appearance));
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwipingX, setIsSwipingX] = useState(false);
  const [commitDir, setCommitDir] = useState<'next' | 'prev' | null>(null);
  const [suppressTransition, setSuppressTransition] = useState(false);
  const [stageRatio, setStageRatio] = useState(1);
  const [stageWidth, setStageWidth] = useState(340);
  const commitTimerRef = useRef<number | null>(null);
  const swipeGestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    locked: 'none' | 'x' | 'y';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    locked: 'none',
  });
  const suppressClickUntilRef = useRef(0);

  const coverOpacity =
    typeof appearance?.defaultCoverOpacity === 'number'
      ? Math.max(0, Math.min(100, appearance.defaultCoverOpacity)) / 100
      : 1;

  const barColor =
    typeof appearance?.visualizerBarColor === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(appearance.visualizerBarColor)
      ? appearance.visualizerBarColor
      : '#0ea5e9';
  const barOpacity =
    typeof appearance?.visualizerBarOpacity === 'number'
      ? Math.max(10, Math.min(100, appearance.visualizerBarOpacity)) / 100
      : 0.72;

  const showSpectrumCanvas =
    active && (mode === 'bars' || mode === 'wave' || mode === 'disc');

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const syncRatio = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const next = rect.width / rect.height;
        const nextWidth = Math.round(rect.width);
        setStageRatio((prev) => (Math.abs(prev - next) >= 0.015 ? next : prev));
        setStageWidth((prev) => (Math.abs(prev - nextWidth) >= 2 ? nextWidth : prev));
      }
    };
    syncRatio();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncRatio);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);



  // ---------------- Karaoke Lyrics Mode ----------------
  const parsedLyrics = useMemo(
    () => (mode === 'lyrics' ? parseLyrics(lyrics) : []),
    [mode, lyrics]
  );
  const karaokeTokensByLine = useMemo(
    () =>
      mode === 'lyrics'
        ? parsedLyrics.map((line, i) =>
            buildLineKaraokeTokens(line, i, parsedLyrics, duration)
          )
        : [],
    [mode, parsedLyrics, duration]
  );
  const [liveTime, setLiveTime] = useState(currentTime);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineElRef = useRef<HTMLButtonElement | null>(null);
  const userScrollPausedUntilRef = useRef<number>(0);
  const getLiveCurrentTimeRef = useRef(getLiveCurrentTime);
  getLiveCurrentTimeRef.current = getLiveCurrentTime;

  // Editable query fields when user retries online search manually
  const defaultQuery = useMemo(
    () =>
      cleanTitleAndArtistForSearch(
        track?.title || trackTitle,
        track?.artist,
        track?.fileName
      ),
    [track?.artist, track?.fileName, track?.title, trackTitle]
  );
  const [customTitle, setCustomTitle] = useState(defaultQuery.title);
  const [customArtist, setCustomArtist] = useState(defaultQuery.artist);
  const [editingSearch, setEditingSearch] = useState(false);

  const [editingLyrics, setEditingLyrics] = useState(false);
  const [creatorTab, setCreatorTab] = useState<'sync' | 'text'>('text');
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [studioLines, setStudioLines] = useState<StudioLyricLine[]>([]);
  const [activeSyncIdx, setActiveSyncIdx] = useState(0);
  const [newSyncLineText, setNewSyncLineText] = useState('');
  const [autoAnalyzingAll, setAutoAnalyzingAll] = useState(false);
  const [autoSyncNotice, setAutoSyncNotice] = useState('');
  const [autoSyncIsError, setAutoSyncIsError] = useState(false);
  const [savedSyncToast, setSavedSyncToast] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteLyrics, setConfirmDeleteLyrics] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [showLyricsActions, setShowLyricsActions] = useState(false);
  const studioLineIdRef = useRef(0);
  const syncActiveRowRef = useRef<HTMLDivElement | null>(null);
  const lastCreatorSignalSeqRef = useRef<number>(0);
  const autoCloseEditorTimerRef = useRef<number | null>(null);
  const autoSaveInFlightRef = useRef(false);
  const alignAbortRef = useRef<AbortController | null>(null);
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const onUpdateLyricsRef = useRef(onUpdateLyrics);
  onUpdateLyricsRef.current = onUpdateLyrics;
  const handleStampCurrentLineRef = useRef<(() => void) | null>(null);

  const clearAutoCloseTimer = () => {
    if (autoCloseEditorTimerRef.current !== null) {
      window.clearTimeout(autoCloseEditorTimerRef.current);
      autoCloseEditorTimerRef.current = null;
    }
  };

  const cancelAiAlign = () => {
    if (alignAbortRef.current) {
      alignAbortRef.current.abort();
      alignAbortRef.current = null;
    }
    setAutoAnalyzingAll(false);
  };

  useEffect(() => {
    return () => {
      clearAutoCloseTimer();
      cancelAiAlign();
    };
  }, []);

  useEffect(() => {
    clearAutoCloseTimer();
    cancelAiAlign();
    autoSaveInFlightRef.current = false;
    setCustomTitle(defaultQuery.title);
    setCustomArtist(defaultQuery.artist);
    setEditingSearch(false);
    setEditingLyrics(false);
    setCreatorTab('text');
    setLyricsDraft('');
    setStudioLines([]);
    setActiveSyncIdx(0);
    setNewSyncLineText('');
    setAutoAnalyzingAll(false);
    setAutoSyncNotice('');
    setAutoSyncIsError(false);
    setSavedSyncToast('');
    setConfirmDeleteLyrics(false);
    setCopiedLyrics(false);
    setShowLyricsActions(false);
  }, [track?.id, defaultQuery.title, defaultQuery.artist]);

  useEffect(() => {
    if (mode !== 'lyrics') {
      setShowLyricsActions(false);
      setConfirmDeleteLyrics(false);
    }
  }, [mode]);

  useEffect(() => {
    if (!autoSyncNotice || autoSyncIsError || autoAnalyzingAll) return;
    const t = window.setTimeout(() => setAutoSyncNotice(''), 3600);
    return () => window.clearTimeout(t);
  }, [autoSyncNotice, autoSyncIsError, autoAnalyzingAll]);

  useEffect(() => {
    if (!savedSyncToast) return;
    const t = window.setTimeout(() => setSavedSyncToast(''), 2800);
    return () => window.clearTimeout(t);
  }, [savedSyncToast]);

  useEffect(() => {
    if (!copiedLyrics) return;
    const t = window.setTimeout(() => setCopiedLyrics(false), 1800);
    return () => window.clearTimeout(t);
  }, [copiedLyrics]);

  useEffect(() => {
    if (!confirmDeleteLyrics) return;
    const t = window.setTimeout(() => setConfirmDeleteLyrics(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteLyrics]);

  const handleCopyLyrics = async () => {
    const text = (lyrics || '').trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedLyrics(true);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedLyrics(true);
    } catch {
      // ignore
    }
  };

  const autoSaveCompletedLyrics = async (
    linesToSave: StudioLyricLine[],
    noticeMsg = 'Đã chấm nhịp xong & tự động lưu lời (.lrc)!'
  ) => {
    const serialized = serializeStudioLines(linesToSave).trim();
    if (!serialized || autoSaveInFlightRef.current) return;
    autoSaveInFlightRef.current = true;
    setSavingEdit(true);
    setAutoSyncIsError(false);
    setAutoSyncNotice(noticeMsg);
    try {
      await onUpdateLyricsRef.current?.(serialized);
      setSavedSyncToast('Đã tự động lưu lời (.lrc)');
      clearAutoCloseTimer();
      autoCloseEditorTimerRef.current = window.setTimeout(() => {
        autoCloseEditorTimerRef.current = null;
        setEditingLyrics(false);
        setShowLyricsActions(false);
      }, 780);
    } finally {
      setSavingEdit(false);
      autoSaveInFlightRef.current = false;
    }
  };

  const runAiAutoAlign = async (linesToAlign: StudioLyricLine[]) => {
    if (!track || linesToAlign.length === 0) return;
    clearAutoCloseTimer();
    cancelAiAlign();

    const controller = new AbortController();
    alignAbortRef.current = controller;
    setAutoAnalyzingAll(true);
    setAutoSyncIsError(false);
    setAutoSyncNotice('Đang phân tích nhịp giọng hát trên máy (không cần mạng)...');
    setCreatorTab('sync');

    try {
      const result = await alignLyricsWithAi({
        track,
        lines: linesToAlign.map((l) => l.text),
        duration: durationRef.current,
        resolveAudioUrl: onResolveAudioUrl,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const timedLines = linesToAlign.map((line, idx) => ({
        ...line,
        time:
          typeof result.timestamps[idx] === 'number'
            ? result.timestamps[idx]
            : line.time,
      }));
      setStudioLines(timedLines);
      setLyricsDraft(serializeStudioLines(timedLines));
      setActiveSyncIdx(0);
      const noticeMsg = result.usedAudioAnalysis
        ? `Đã phân tích âm thanh trên máy & bắt nhịp ${timedLines.length} dòng (.lrc)!`
        : `Đã ước lượng nhịp ${timedLines.length} dòng offline & tự lưu (.lrc)!`;
      await autoSaveCompletedLyrics(timedLines, noticeMsg);
    } catch (err) {
      if (controller.signal.aborted) return;
      setAutoSyncIsError(true);
      setAutoSyncNotice(
        err instanceof Error
          ? err.message
          : 'Không thể tự bắt nhịp lúc này. Bạn có thể nhấn Space hoặc nút Gắn để chấm tay.'
      );
    } finally {
      if (alignAbortRef.current === controller) {
        alignAbortRef.current = null;
      }
      setAutoAnalyzingAll(false);
    }
  };

  const handleGenerateOfflineVocalSlots = async () => {
    if (!track) return;
    if (autoAnalyzingAll) {
      cancelAiAlign();
      setAutoSyncIsError(false);
      setAutoSyncNotice('Đã dừng dò nhịp giọng hát.');
      return;
    }
    clearAutoCloseTimer();
    cancelAiAlign();

    const controller = new AbortController();
    alignAbortRef.current = controller;
    setAutoAnalyzingAll(true);
    setAutoSyncIsError(false);
    setAutoSyncNotice('Đang dò các đoạn giọng hát trên máy (không cần mạng)...');
    setCreatorTab('sync');

    try {
      const result = await detectVocalPhraseTimestampsOffline({
        track,
        duration: durationRef.current,
        resolveAudioUrl: onResolveAudioUrl,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const slotLines: StudioLyricLine[] = result.timestamps.map((ts, idx) => {
        studioLineIdRef.current += 1;
        return {
          id: studioLineIdRef.current,
          time: ts,
          text: `Câu hát ${idx + 1}`,
        };
      });
      setStudioLines(slotLines);
      setLyricsDraft(serializeStudioLines(slotLines));
      setActiveSyncIdx(0);
      setAutoSyncIsError(false);
      setAutoSyncNotice(
        result.usedAudioAnalysis
          ? `Đã dò ${slotLines.length} mốc giọng hát offline! Chuyển Soạn chữ để điền lời rồi Lưu.`
          : `Đã tạo ${slotLines.length} mốc thời gian offline! Chuyển Soạn chữ để điền lời rồi Lưu.`
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      setAutoSyncIsError(true);
      setAutoSyncNotice(
        err instanceof Error
          ? err.message
          : 'Không thể dò giọng hát lúc này. Bạn có thể thêm dòng thủ công.'
      );
    } finally {
      if (alignAbortRef.current === controller) {
        alignAbortRef.current = null;
      }
      setAutoAnalyzingAll(false);
    }
  };

  const openLyricsStudio = (preferredTab: 'sync' | 'text' | 'auto' = 'auto') => {
    clearAutoCloseTimer();
    cancelAiAlign();
    const initialRaw = lyrics || '';
    const parsedLines = parseStudioLines(initialRaw, studioLineIdRef);
    const hasUnstamped = parsedLines.some((line) => line.time === null);
    const nextTab: 'sync' | 'text' =
      preferredTab === 'auto'
        ? parsedLines.length > 0
          ? 'sync'
          : 'text'
        : preferredTab;

    setLyricsDraft(initialRaw);
    setStudioLines(parsedLines);
    const firstUnstamped = parsedLines.findIndex((line) => line.time === null);
    const startIdx = firstUnstamped >= 0 ? firstUnstamped : 0;
    setActiveSyncIdx(startIdx);
    setNewSyncLineText('');
    setAutoSyncNotice('');
    setAutoSyncIsError(false);
    setCreatorTab(nextTab);
    setConfirmDeleteLyrics(false);
    setShowLyricsActions(false);
    setEditingLyrics(true);

    if (nextTab === 'sync' && parsedLines.length > 0 && hasUnstamped) {
      void runAiAutoAlign(parsedLines);
    }
  };

  const handleStartEditLyrics = () => {
    openLyricsStudio('text');
  };

  const handleStartLyricsCreator = () => {
    openLyricsStudio('auto');
  };

  useEffect(() => {
    if (!openLyricsCreatorSignal?.seq) return;
    if (openLyricsCreatorSignal.seq === lastCreatorSignalSeqRef.current) return;
    lastCreatorSignalSeqRef.current = openLyricsCreatorSignal.seq;
    if (openLyricsCreatorSignal.trackId && track?.id && openLyricsCreatorSignal.trackId !== track.id) {
      return;
    }
    openLyricsStudio('auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLyricsCreatorSignal?.seq, openLyricsCreatorSignal?.trackId, track?.id]);

  const switchCreatorTab = (targetTab: 'sync' | 'text') => {
    if (targetTab === creatorTab) return;
    clearAutoCloseTimer();
    if (targetTab === 'sync') {
      const parsed = parseStudioLines(lyricsDraft, studioLineIdRef);
      setStudioLines(parsed);
      const firstUnstamped = parsed.findIndex((line) => line.time === null);
      const nextIdx =
        firstUnstamped >= 0
          ? firstUnstamped
          : parsed.length > 0
            ? Math.min(activeSyncIdx, parsed.length - 1)
            : 0;
      setActiveSyncIdx(nextIdx);
      setCreatorTab('sync');
      if (parsed.length > 0 && parsed.some((line) => line.time === null)) {
        void runAiAutoAlign(parsed);
      }
      return;
    }
    cancelAiAlign();
    const serialized = serializeStudioLines(studioLines);
    if (serialized || studioLines.length > 0) {
      setLyricsDraft(serialized);
    }
    setCreatorTab('text');
  };

  const updateStudioLinesAndDraft = (updater: (prev: StudioLyricLine[]) => StudioLyricLine[]) => {
    setStudioLines((prev) => {
      const next = updater(prev);
      setLyricsDraft(serializeStudioLines(next));
      return next;
    });
  };

  const handleStampCurrentLine = () => {
    if (studioLines.length === 0) return;
    cancelAiAlign();
    const targetIdx = Math.max(0, Math.min(activeSyncIdx, studioLines.length - 1));
    const currentAudioSec = getLiveCurrentTimeRef.current
      ? getLiveCurrentTimeRef.current()
      : liveTime;
    const stampedSec = Math.max(0, Number(currentAudioSec.toFixed(2)));
    const nextLines = studioLines.map((line, idx) =>
      idx === targetIdx ? { ...line, time: stampedSec } : line
    );
    setStudioLines(nextLines);
    setLyricsDraft(serializeStudioLines(nextLines));
    setAutoSyncIsError(false);

    if (targetIdx < studioLines.length - 1) {
      setActiveSyncIdx(targetIdx + 1);
    } else {
      void autoSaveCompletedLyrics(nextLines);
    }
  };
  handleStampCurrentLineRef.current = handleStampCurrentLine;

  const handleClearLineTimestamp = (idx: number) => {
    clearAutoCloseTimer();
    updateStudioLinesAndDraft((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, time: null } : line))
    );
  };

  const handleAppendSyncLine = () => {
    const cleaned = newSyncLineText.trim();
    if (!cleaned) return;
    studioLineIdRef.current += 1;
    const nextLine: StudioLyricLine = {
      id: studioLineIdRef.current,
      time: null,
      text: cleaned,
    };
    const nextIndex = studioLines.length;
    updateStudioLinesAndDraft((prev) => [...prev, nextLine]);
    setNewSyncLineText('');
    setActiveSyncIdx(nextIndex);
  };

  const handleRemoveSyncLine = (idx: number) => {
    updateStudioLinesAndDraft((prev) => prev.filter((_, i) => i !== idx));
    setActiveSyncIdx((prev) => Math.max(0, Math.min(prev, Math.max(0, studioLines.length - 2))));
  };

  const handleSeekRelative = (deltaSec: number) => {
    const baseSec = getLiveCurrentTimeRef.current ? getLiveCurrentTimeRef.current() : liveTime;
    const maxSec = duration > 0 ? duration : baseSec + 10;
    const nextSec = Math.max(0, Math.min(maxSec, baseSec + deltaSec));
    setLiveTime(nextSec);
    onSeek?.(nextSec);
  };

  const handleAutoSyncAllTrack = () => {
    clearAutoCloseTimer();
    if (autoAnalyzingAll) {
      cancelAiAlign();
      setAutoSyncIsError(false);
      setAutoSyncNotice('Đã dừng bắt nhịp tự động. Bạn có thể nhấn Space hoặc Gắn để chấm tay.');
      return;
    }
    const sourceLines =
      creatorTab === 'sync' && studioLines.length > 0
        ? studioLines
        : parseStudioLines(lyricsDraft, studioLineIdRef);
    if (sourceLines.length === 0) return;
    if (creatorTab !== 'sync') {
      setStudioLines(sourceLines);
      setActiveSyncIdx(0);
    }
    void runAiAutoAlign(sourceLines);
  };

  // Keyboard Spacebar shortcut for instant manual line-by-line beat stamping
  useEffect(() => {
    if (!editingLyrics || creatorTab !== 'sync' || studioLines.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      handleStampCurrentLineRef.current?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingLyrics, creatorTab, studioLines.length]);

  useEffect(() => {
    if (!editingLyrics || creatorTab !== 'sync') return;
    const rowEl = syncActiveRowRef.current;
    if (rowEl) {
      rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeSyncIdx, editingLyrics, creatorTab]);

  const handleSaveEditLyrics = async () => {
    clearAutoCloseTimer();
    const cleaned = (
      creatorTab === 'sync' && studioLines.length > 0
        ? serializeStudioLines(studioLines)
        : lyricsDraft
    ).trim();
    if (!cleaned || autoSaveInFlightRef.current) return;
    setSavingEdit(true);
    try {
      await onUpdateLyrics?.(cleaned);
      setEditingLyrics(false);
      setShowLyricsActions(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteLyrics = async () => {
    setConfirmDeleteLyrics(false);
    setShowLyricsActions(false);
    setEditingLyrics(false);
    await onDeleteLyrics?.();
  };

  useEffect(() => {
    if (mode === 'lyrics') {
      setLiveTime(currentTime);
    }
  }, [currentTime, mode]);

  // Smooth ~18fps time sync ONLY when Player tab is visible, Lyrics mode is active, and playing
  useEffect(() => {
    if (!active || mode !== 'lyrics' || !isPlaying || (parsedLyrics.length === 0 && !editingLyrics)) {
      return;
    }
    let rafId = 0;
    let lastTickMs = 0;
    const step = (nowMs: number) => {
      if (nowMs - lastTickMs >= 55) {
        lastTickMs = nowMs;
        const reader = getLiveCurrentTimeRef.current;
        if (reader) {
          setLiveTime(reader());
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [active, mode, isPlaying, parsedLyrics.length, editingLyrics]);

  const activeLyricIndex = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < parsedLyrics.length; i += 1) {
      const t = parsedLyrics[i].time;
      if (t !== null && t <= liveTime + 0.08) {
        idx = i;
      }
    }
    return idx;
  }, [parsedLyrics, liveTime]);

  const activeWordIdx = useMemo(() => {
    if (mode !== 'lyrics' || activeLyricIndex < 0) return -1;
    const tokens = karaokeTokensByLine[activeLyricIndex];
    if (!tokens || tokens.length === 0) return -1;
    let lastStartedIdx = -1;
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (liveTime >= tok.startTime && liveTime < tok.endTime) {
        return i;
      }
      if (liveTime >= tok.startTime) {
        lastStartedIdx = i;
      }
    }
    return lastStartedIdx >= 0 ? lastStartedIdx : 0;
  }, [mode, activeLyricIndex, karaokeTokensByLine, liveTime]);

  const activeWordsWrapRef = useRef<HTMLSpanElement | null>(null);
  const activeWordBoxRef = useRef<HTMLSpanElement | null>(null);
  const lastBoxLineRef = useRef<number>(-1);

  useLayoutEffect(() => {
    if (mode !== 'lyrics' || activeLyricIndex < 0 || activeWordIdx < 0) {
      lastBoxLineRef.current = -1;
      if (activeWordBoxRef.current) {
        activeWordBoxRef.current.style.opacity = '0';
      }
      return;
    }

    const wrap = activeWordsWrapRef.current;
    const box = activeWordBoxRef.current;
    if (!wrap || !box) return;

    const positionBox = (snap: boolean) => {
      const targetWord = wrap.querySelector<HTMLElement>(`[data-karaoke-word="${activeWordIdx}"]`);
      if (!targetWord) {
        box.style.opacity = '0';
        return;
      }
      const x = targetWord.offsetLeft - 5;
      const y = targetWord.offsetTop - 2;
      const w = targetWord.offsetWidth + 10;
      const h = targetWord.offsetHeight + 4;

      if (snap) {
        box.style.transition = 'none';
      }
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;
      box.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      box.style.opacity = '1';
      if (snap) {
        void box.offsetWidth;
        box.style.transition = '';
      }
    };

    const isNewLine = lastBoxLineRef.current !== activeLyricIndex;
    lastBoxLineRef.current = activeLyricIndex;
    positionBox(isNewLine);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => positionBox(true));
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [mode, activeLyricIndex, activeWordIdx]);

  // Smooth karaoke auto page/line scrolling
  useEffect(() => {
    if (mode !== 'lyrics' || activeLyricIndex < 0) return;
    if (Date.now() < userScrollPausedUntilRef.current) return;
    const container = lyricsScrollRef.current;
    const el = activeLineElRef.current;
    if (!container || !el) return;

    const targetTop = Math.max(
      0,
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
    );
    container.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [activeLyricIndex, mode]);

  const markManualScroll = () => {
    userScrollPausedUntilRef.current = Date.now() + 2600;
  };

  useEffect(() => {
    return () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
    };
  }, []);

  const resetSwipeGesture = () => {
    swipeGestureRef.current.active = false;
    swipeGestureRef.current.pointerId = null;
    swipeGestureRef.current.locked = 'none';
    setIsSwipingX(false);
    setSwipeOffsetX(0);
  };

  const handleVisualizerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (editingLyrics || commitDir || (!onSwipePrev && !onSwipeNext)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target) {
      if (target.closest('input, textarea, select, [data-no-swipe="true"]')) return;
      if (target.closest('button') && !target.closest('[data-lyrics-scroll="true"]')) return;
    }
    swipeGestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      startTime: performance.now(),
      locked: 'none',
    };
    setIsSwipingX(false);
  };

  const handleVisualizerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = swipeGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.lastX = e.clientX;

    if (g.locked === 'none') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.locked = 'x';
        setIsSwipingX(true);
      } else {
        g.locked = 'y';
        setIsSwipingX(false);
        setSwipeOffsetX(0);
        return;
      }
    }

    if (g.locked === 'x') {
      const stageWidth = stageRef.current?.clientWidth || 320;
      const clamped = Math.max(-stageWidth, Math.min(stageWidth, dx));
      setSwipeOffsetX(clamped);
    }
  };

  const handleVisualizerPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = swipeGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const dx = g.lastX - g.startX;
    const elapsed = Math.max(1, performance.now() - g.startTime);
    const velocityX = Math.abs(dx) / elapsed;
    const wasLockedX = g.locked === 'x';

    swipeGestureRef.current.active = false;
    swipeGestureRef.current.pointerId = null;
    swipeGestureRef.current.locked = 'none';
    setIsSwipingX(false);

    if (wasLockedX) {
      suppressClickUntilRef.current = Date.now() + 260;
      const triggered = Math.abs(dx) >= 48 || (Math.abs(dx) >= 26 && velocityX >= 0.38);
      if (triggered) {
        const dir: 'next' | 'prev' = dx < 0 ? 'next' : 'prev';
        const hasAdjacent = dir === 'next' ? Boolean(nextTrack && onSwipeNext) : Boolean(prevTrack && onSwipePrev);
        const stageWidth = stageRef.current?.clientWidth || 320;

        if (hasAdjacent && mode !== 'lyrics') {
          if (commitTimerRef.current !== null) {
            window.clearTimeout(commitTimerRef.current);
          }
          setCommitDir(dir);
          setSwipeOffsetX(dir === 'next' ? -stageWidth : stageWidth);
          commitTimerRef.current = window.setTimeout(() => {
            commitTimerRef.current = null;
            setSuppressTransition(true);
            setCommitDir(null);
            setSwipeOffsetX(0);
            if (dir === 'next') {
              onSwipeNext?.();
            } else {
              onSwipePrev?.();
            }
            requestAnimationFrame(() => {
              requestAnimationFrame(() => setSuppressTransition(false));
            });
          }, 240);
          return;
        }

        setSwipeOffsetX(0);
        if (dir === 'next') {
          onSwipeNext?.();
        } else {
          onSwipePrev?.();
        }
        return;
      }
    }
    setSwipeOffsetX(0);
  };

  const handleVisualizerClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (Date.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const swipeDir =
    commitDir ?? (swipeOffsetX <= -16 ? 'next' : swipeOffsetX >= 16 ? 'prev' : null);
  const swipeReady = Boolean(commitDir) || Math.abs(swipeOffsetX) >= 48;
  const showAdjacentCovers = mode !== 'lyrics' && (isSwipingX || swipeOffsetX !== 0 || commitDir !== null);
  const swipeProgress = Math.min(1, Math.abs(swipeOffsetX) / Math.max(180, stageWidth));
  const activeSlideScale = 1 - 0.16 * swipeProgress;
  const activeSlideOpacity = 1 - 0.28 * swipeProgress;
  const incomingPrevScale = swipeOffsetX > 0 ? 0.84 + 0.16 * swipeProgress : 0.84;
  const incomingPrevOpacity = swipeOffsetX > 0 ? 0.42 + 0.58 * swipeProgress : 0.42;
  const incomingNextScale = swipeOffsetX < 0 ? 0.84 + 0.16 * swipeProgress : 0.84;
  const incomingNextOpacity = swipeOffsetX < 0 ? 0.42 + 0.58 * swipeProgress : 0.42;
  const slideZoomTransition =
    isSwipingX || suppressTransition
      ? 'none'
      : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease';

  const isNearSquareStage = stageRatio >= 0.72 && stageRatio <= 1.38;
  const isWideStage = stageRatio > 1.38;

  const renderCoverSlide = (
    slideTrack: Track | null | undefined,
    slideCoverUrl: string | undefined,
    slideAlt: string
  ) => (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
      {!isNearSquareStage && mode !== 'lyrics' && (
        <TrackCoverImage
          track={slideTrack}
          coverUrl={slideCoverUrl}
          appearance={appearance}
          alt=""
          defaultStyleEnabled={false}
          variant="list"
          suspended={!active}
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-md opacity-55"
        />
      )}
      {isNearSquareStage ? (
        <TrackCoverImage
          track={slideTrack}
          coverUrl={slideCoverUrl}
          appearance={appearance}
          alt={slideAlt}
          fit="cover"
          variant="player"
          suspended={!active}
          className="relative w-full h-full object-cover object-center"
        />
      ) : (
        <div className="relative w-full h-full p-2.5 sm:p-3.5 flex items-center justify-center">
          <div
            className={`relative aspect-square rounded-2xl overflow-hidden border border-white/80 shadow-lg bg-white/50 ${
              isWideStage ? 'h-full w-auto max-w-full' : 'w-full h-auto max-h-full'
            }`}
          >
            <TrackCoverImage
              track={slideTrack}
              coverUrl={slideCoverUrl}
              appearance={appearance}
              alt={slideAlt}
              fit="cover"
              variant="player"
              suspended={!active}
              className="w-full h-full object-cover object-center"
            />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={stageRef}
      data-visualizer-stage="true"
      onPointerDown={handleVisualizerPointerDown}
      onPointerMove={handleVisualizerPointerMove}
      onPointerUp={handleVisualizerPointerEnd}
      onPointerCancel={resetSwipeGesture}
      onClickCapture={handleVisualizerClickCapture}
      style={{
        touchAction: editingLyrics ? 'auto' : mode === 'lyrics' ? 'pan-y' : 'none',
      }}
      className="tnhac-landscape-visualizer-root relative flex-1 w-full h-full min-h-[145px] sm:min-h-[210px] flex items-center justify-center select-none overflow-hidden rounded-2xl"
    >
      {audioBadge && mode !== 'lyrics' && (
        <div className="pointer-events-none absolute top-2.5 right-2.5 z-20 flex flex-col items-end gap-1">
          {audioBadge.isHiRes ? (
            <span className="inline-flex items-center rounded-lg border border-green-400/80 bg-green-500 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-bold tracking-tight text-white shadow-xs whitespace-nowrap">
              Hires-Audio
            </span>
          ) : audioBadge.isLossless ? (
            <span className="inline-flex items-center rounded-lg border border-orange-400/80 bg-orange-500 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-bold tracking-tight text-white shadow-xs whitespace-nowrap">
              Lossless
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1 rounded-lg border bg-white/85 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-mono shadow-xs whitespace-nowrap ${
              audioBadge.isHiRes
                ? 'border-green-500/80'
                : audioBadge.isLossless
                  ? 'border-orange-400/80'
                  : 'border-slate-300/80'
            }`}
          >
            <span
              className={`font-bold tracking-tight ${
                audioBadge.isHiRes
                  ? 'text-green-800'
                  : audioBadge.isLossless
                    ? 'text-orange-700'
                    : 'text-slate-800'
              }`}
            >
              {audioBadge.format}
            </span>
            {audioBadge.specText && (
              <span
                className={`font-semibold ${
                  audioBadge.isHiRes
                    ? 'text-green-700'
                    : audioBadge.isLossless
                      ? 'text-orange-600'
                      : 'text-sky-700'
                }`}
              >
                {audioBadge.specText}
              </span>
            )}
          </span>
        </div>
      )}

      {/* Full-bleed background cover with smooth 3-panel zoom + swipe slide between adjacent tracks */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl transition-opacity duration-150 bg-slate-950/10"
        style={{ opacity: mode === 'lyrics' ? Math.max(0.35, coverOpacity) : coverOpacity }}
      >
        <div
          className={`relative w-full h-full ${
            isSwipingX || commitDir !== null ? 'will-change-transform' : ''
          }`}
          style={{
            transform: `translate3d(${swipeOffsetX}px, 0, 0)`,
            transition:
              isSwipingX || suppressTransition
                ? 'none'
                : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {showAdjacentCovers && prevTrack && (
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ transform: 'translate3d(-100%, 0, 0)' }}
            >
              <div
                className="w-full h-full overflow-hidden rounded-2xl will-change-transform"
                style={{
                  transform: `scale(${incomingPrevScale.toFixed(4)})`,
                  opacity: incomingPrevOpacity,
                  transition: slideZoomTransition,
                }}
              >
                {renderCoverSlide(prevTrack, prevTrack.coverUrl, prevTrack.title)}
              </div>
            </div>
          )}

          <div
            className={`w-full h-full overflow-hidden ${
              swipeProgress > 0.005 ? 'rounded-2xl will-change-transform' : ''
            }`}
            style={
              swipeProgress > 0.005 || suppressTransition
                ? {
                    transform: `scale(${activeSlideScale.toFixed(4)})`,
                    opacity: activeSlideOpacity,
                    transition: slideZoomTransition,
                  }
                : undefined
            }
          >
            {renderCoverSlide(track, coverUrl, trackTitle)}
          </div>

          {showAdjacentCovers && nextTrack && (
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ transform: 'translate3d(100%, 0, 0)' }}
            >
              <div
                className="w-full h-full overflow-hidden rounded-2xl will-change-transform"
                style={{
                  transform: `scale(${incomingNextScale.toFixed(4)})`,
                  opacity: incomingNextOpacity,
                  transition: slideZoomTransition,
                }}
              >
                {renderCoverSlide(nextTrack, nextTrack.coverUrl, nextTrack.title)}
              </div>
            </div>
          )}
        </div>
        {mode === 'bars' && (
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/82 via-slate-950/58 to-slate-950/42" />
        )}
        {(mode === 'wave' || mode === 'disc') && (
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/58 via-slate-950/68 to-slate-950/76" />
        )}
        {mode === 'lyrics' && (
          <div className="absolute inset-0 bg-slate-950/75" />
        )}
        {mode === 'cover' && (
          <div className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/25" />
        )}
      </div>

      {/* Spectrum/Wave/Disc canvas mounts ONLY when actively used */}
      {showSpectrumCanvas && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={
            swipeProgress > 0.005 || suppressTransition
              ? {
                  transform: `scale(${(1 - 0.08 * swipeProgress).toFixed(4)})`,
                  opacity: Math.max(0.45, 1 - 0.45 * swipeProgress),
                  transition: slideZoomTransition,
                }
              : undefined
          }
        >
          <SpectrumCanvasStage
            analyser={analyser}
            isPlaying={isPlaying}
            mode={mode}
            barColor={barColor}
            barOpacity={barOpacity}
            onRequestAnalyser={onRequestAnalyser}
          />
        </div>
      )}

      {mode === 'disc' && (
        <div
          style={
            swipeProgress > 0.005 || suppressTransition
              ? {
                  transform: `scale(${(1 - 0.16 * swipeProgress).toFixed(4)})`,
                  opacity: Math.max(0.35, 1 - 0.6 * swipeProgress),
                  transition: slideZoomTransition,
                }
              : undefined
          }
          className={`tnhac-landscape-disc-center pointer-events-none absolute z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden border border-slate-200 shadow-sm bg-white ${
            isPlaying ? 'animate-vinyl-spin' : ''
          }`}
        >
          <TrackCoverImage
            track={track}
            coverUrl={coverUrl}
            appearance={appearance}
            alt={trackTitle}
            variant="list"
            suspended={!active}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-3.5 h-3.5 rounded-full bg-white border border-slate-300 shadow-inner" />
          </div>
        </div>
      )}

      {mode === 'lyrics' && (
        <div className="absolute inset-0 z-10 flex flex-col">
          {editingLyrics ? (
            <div
              data-no-swipe="true"
              className="flex-1 min-h-0 flex flex-col p-2.5 sm:p-3 gap-2 text-left"
            >
              {/* Studio Header: Mode Switch + Play/Seek Controls while listening */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-lg border border-white/15 bg-slate-900/80 p-0.5">
                  <button
                    type="button"
                    onClick={() => switchCreatorTab('sync')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      creatorTab === 'sync'
                        ? 'bg-sky-500 text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Clock3 className="w-3 h-3" />
                    <span>Chấm nhịp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchCreatorTab('text')}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      creatorTab === 'text'
                        ? 'bg-sky-500 text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>Soạn chữ</span>
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 shrink-0">
                  {onTogglePlay && (
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                      title={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                      className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-sky-500/70 transition-colors"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSeekRelative(-2)}
                    title="Lùi 2 giây"
                    className="px-1.5 h-7 rounded-lg border border-white/15 bg-white/10 text-[10px] font-mono font-semibold text-slate-200 hover:bg-white/20 transition-colors"
                  >
                    -2s
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeekRelative(2)}
                    title="Tới 2 giây"
                    className="px-1.5 h-7 rounded-lg border border-white/15 bg-white/10 text-[10px] font-mono font-semibold text-slate-200 hover:bg-white/20 transition-colors"
                  >
                    +2s
                  </button>
                  <span className="px-1.5 h-7 inline-flex items-center rounded-lg border border-sky-400/35 bg-sky-500/15 text-[11px] font-mono font-semibold text-sky-200 tabular-nums">
                    {formatLrcTimestamp(liveTime)}
                  </span>
                </div>
              </div>

              {creatorTab === 'sync' ? (
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  {studioLines.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-white/20 bg-slate-900/60 px-3 py-4 text-center">
                      <p className="text-xs font-medium text-slate-200">
                        Chưa có dòng lời để chấm nhịp khi nghe
                      </p>
                      <p className="text-[11px] text-slate-400 max-w-xs leading-snug">
                        Dán lời ở Soạn chữ để tự bắt nhịp offline, hoặc dò sẵn mốc giọng hát ngay từ bài nhạc.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => switchCreatorTab('text')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-white hover:bg-sky-400 transition-colors whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Nhập hoặc dán lời</span>
                        </button>
                        <button
                          type="button"
                          disabled={!track}
                          onClick={handleGenerateOfflineVocalSlots}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-45 transition-colors whitespace-nowrap"
                        >
                          {autoAnalyzingAll ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <AudioWaveform className="w-3.5 h-3.5" />
                          )}
                          <span>{autoAnalyzingAll ? 'Dừng dò' : 'Tạo mốc từ nhạc (offline)'}</span>
                        </button>
                      </div>
                      {autoSyncNotice && (
                        <div
                          className={`mt-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium max-w-full ${
                            autoSyncIsError
                              ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                              : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          }`}
                        >
                          {autoAnalyzingAll && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          )}
                          <span className="min-w-0 truncate">{autoSyncNotice}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-white/15 bg-slate-900/70 p-1.5 space-y-1">
                        {studioLines.map((line, idx) => {
                          const isCurrent = idx === activeSyncIdx;
                          return (
                            <div
                              key={line.id}
                              ref={isCurrent ? syncActiveRowRef : undefined}
                              onClick={() => setActiveSyncIdx(idx)}
                              className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs cursor-pointer transition-colors ${
                                isCurrent
                                  ? 'bg-sky-500/25 border border-sky-400/75 text-white'
                                  : 'border border-transparent text-slate-200/85 hover:bg-white/10'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveSyncIdx(idx);
                                  if (line.time !== null) {
                                    onSeek?.(line.time);
                                  }
                                }}
                                title={
                                  line.time !== null
                                    ? 'Nhấn để tua tới mốc giờ này'
                                    : 'Chưa gắn mốc thời gian'
                                }
                                className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[10px] tabular-nums transition-colors ${
                                  line.time !== null
                                    ? 'bg-sky-500/30 text-sky-200 border border-sky-400/40 hover:bg-sky-500/50'
                                    : 'bg-white/10 text-slate-400 border border-white/10'
                                }`}
                              >
                                {line.time !== null ? formatLrcTimestamp(line.time) : '[--:--.--]'}
                              </button>

                              <span className="flex-1 min-w-0 truncate font-medium">
                                {line.text}
                              </span>

                              {line.time !== null && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClearLineTimestamp(idx);
                                  }}
                                  aria-label="Xóa mốc dòng này"
                                  title="Xóa mốc giờ dòng này"
                                  className="shrink-0 w-5 h-5 rounded text-slate-400 hover:text-amber-300 hover:bg-white/10 flex items-center justify-center"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveSyncLine(idx);
                                }}
                                aria-label="Xóa dòng lời"
                                title="Xóa dòng này"
                                className="shrink-0 w-5 h-5 rounded text-slate-400 hover:text-rose-300 hover:bg-white/10 flex items-center justify-center"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {autoSyncNotice && (
                        <div
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium shrink-0 ${
                            autoSyncIsError
                              ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                              : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          }`}
                        >
                          {autoAnalyzingAll && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          )}
                          <span className="min-w-0 truncate">{autoSyncNotice}</span>
                        </div>
                      )}

                      {/* Quick Append Line + Primary Stamp Trigger */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          value={newSyncLineText}
                          onChange={(e) => setNewSyncLineText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAppendSyncLine();
                            }
                          }}
                          placeholder="Thêm nhanh dòng lời mới..."
                          className="flex-1 min-w-0 rounded-lg border border-white/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                        />
                        <button
                          type="button"
                          disabled={!newSyncLineText.trim()}
                          onClick={handleAppendSyncLine}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-white/20 bg-white/10 text-slate-100 hover:bg-white/20 disabled:opacity-45 transition-colors shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={activeSyncIdx <= 0}
                          onClick={() => setActiveSyncIdx((prev) => Math.max(0, prev - 1))}
                          title="Quay lại dòng trước"
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-white/20 bg-white/10 text-slate-100 hover:bg-white/20 disabled:opacity-40 transition-colors shrink-0"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          <span>Lùi</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleStampCurrentLine}
                          title="Nhấn hoặc bấm phím Space để gắn mốc tại đúng câu hát"
                          className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-sky-500 text-white hover:bg-sky-400 active:scale-[0.99] shadow-sm transition-all whitespace-nowrap"
                        >
                          <Clock3 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Gắn {formatLrcTimestamp(liveTime)} ({Math.min(activeSyncIdx + 1, studioLines.length)}/{studioLines.length})
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleAutoSyncAllTrack}
                          title="Phân tích âm thanh trực tiếp trên máy (không cần mạng) để tự bắt nhịp từng câu & tự lưu"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all whitespace-nowrap shrink-0 ${
                            autoAnalyzingAll
                              ? 'border-emerald-300 bg-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                              : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35'
                          }`}
                        >
                          {autoAnalyzingAll ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <AudioWaveform className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{autoAnalyzingAll ? 'Dừng' : 'Tự bắt nhịp'}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  <textarea
                    value={lyricsDraft}
                    onChange={(e) => setLyricsDraft(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (!pasted || lyricsDraft.trim().length > 0) return;
                      const parsed = parseStudioLines(pasted, studioLineIdRef);
                      if (parsed.length >= 2 && parsed.every((line) => line.time === null)) {
                        e.preventDefault();
                        setLyricsDraft(pasted);
                        setStudioLines(parsed);
                        setActiveSyncIdx(0);
                        void runAiAutoAlign(parsed);
                      }
                    }}
                    placeholder={'Nhập hoặc dán lời bài hát tại đây...\nKhi dán lời vào, ứng dụng tự phân tích nhịp hát trực tiếp trên máy (không cần mạng / máy chủ) và tự lưu!'}
                    className="flex-1 min-h-0 w-full resize-none rounded-xl border border-white/25 bg-slate-900/80 px-3 py-2 text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400 leading-relaxed"
                  />
                  {autoSyncNotice && (
                    <div
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium shrink-0 ${
                        autoSyncIsError
                          ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                          : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      {autoAnalyzingAll && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      )}
                      <span className="min-w-0 truncate">{autoSyncNotice}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!lyricsDraft.trim()}
                      onClick={() => {
                        const stripped = lyricsDraft
                          .split(/\r?\n/)
                          .map((r) =>
                            r
                              .replace(STUDIO_LRC_TIME_TAG_RE, '')
                              .replace(STUDIO_INLINE_WORD_TIME_RE, '')
                              .trim()
                          )
                          .filter(Boolean)
                          .join('\n');
                        setLyricsDraft(stripped);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20 disabled:opacity-40 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Xóa mốc giờ</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!track || autoAnalyzingAll}
                        onClick={
                          lyricsDraft.trim()
                            ? handleAutoSyncAllTrack
                            : handleGenerateOfflineVocalSlots
                        }
                        title={
                          lyricsDraft.trim()
                            ? 'Phân tích âm thanh trên máy để bắt nhịp lời đã nhập (offline)'
                            : 'Dò giọng hát trên máy để tạo sẵn khung mốc thời gian (offline)'
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-emerald-400/50 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/40 disabled:opacity-40 transition-colors whitespace-nowrap"
                      >
                        {autoAnalyzingAll ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <AudioWaveform className="w-3 h-3" />
                        )}
                        <span>
                          {lyricsDraft.trim() ? 'Tự bắt nhịp' : 'Tạo mốc từ nhạc'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!lyricsDraft.trim()}
                        onClick={() => switchCreatorTab('sync')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-40 transition-colors whitespace-nowrap"
                      >
                        <Clock3 className="w-3 h-3" />
                        <span>Chấm nhịp khi nghe</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Studio Footer */}
              <div className="flex items-center justify-between gap-2 shrink-0 pt-0.5">
                <span className="text-[10px] sm:text-[11px] text-slate-300/80 truncate">
                  Lưu thành tệp .lrc vào thư mục tnhac
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => {
                      cancelAiAlign();
                      setEditingLyrics(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/20 bg-white/10 text-slate-200 hover:bg-white/20 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Hủy</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      savingEdit ||
                      !(
                        creatorTab === 'sync' && studioLines.length > 0
                          ? serializeStudioLines(studioLines)
                          : lyricsDraft
                      ).trim()
                    }
                    onClick={handleSaveEditLyrics}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-50 transition-colors"
                  >
                    {savingEdit ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Lưu lời</span>
                  </button>
                </div>
              </div>
            </div>
          ) : parsedLyrics.length > 0 ? (
            <>
              <div
                ref={lyricsScrollRef}
                data-lyrics-scroll="true"
                onWheel={markManualScroll}
                onTouchStart={markManualScroll}
                className="tnhac-landscape-lyrics-scroll relative flex-1 overflow-y-auto px-4 sm:px-8 pt-6 pb-11 text-center space-y-2 scroll-smooth touch-pan-y"
              >
                {parsedLyrics.map((line, i) => {
                  const isCurrent = i === activeLyricIndex;
                  const isPast = activeLyricIndex > i;
                  const wordTokens = karaokeTokensByLine[i] || [];
                  return (
                    <button
                      key={`${line.time ?? 'plain'}-${i}`}
                      ref={isCurrent ? activeLineElRef : undefined}
                      type="button"
                      disabled={line.time === null}
                      onClick={() => {
                        if (line.time !== null) {
                          userScrollPausedUntilRef.current = 0;
                          onSeek?.(line.time);
                        }
                      }}
                      className={`block w-full text-center transition-all duration-200 px-3 py-1 rounded-lg leading-snug ${
                        isCurrent
                          ? 'text-base sm:text-lg font-bold scale-[1.03]'
                          : isPast
                            ? 'text-xs sm:text-sm font-medium text-slate-300/65 hover:text-white/90'
                            : 'text-xs sm:text-sm font-medium text-slate-200/75 hover:text-white'
                      }`}
                    >
                      {isCurrent && wordTokens.length > 0 ? (
                        <span
                          ref={activeWordsWrapRef}
                          className="relative inline-flex flex-wrap justify-center gap-x-[0.35em] gap-y-1 max-w-full"
                        >
                          <span
                            ref={activeWordBoxRef}
                            aria-hidden="true"
                            style={{ opacity: 0 }}
                            className={`pointer-events-none absolute left-0 top-0 z-0 rounded-md border transition-[transform,width,height,opacity] duration-150 ease-out will-change-transform ${uiTheme.karaokeBox}`}
                          />
                          {wordTokens.map((tok, wIdx) => {
                            const span = Math.max(0.05, tok.endTime - tok.startTime);
                            const wPct =
                              liveTime >= tok.endTime
                                ? 100
                                : liveTime <= tok.startTime
                                  ? 0
                                  : ((liveTime - tok.startTime) / span) * 100;

                            if (wPct >= 100) {
                              return (
                                <span
                                  key={wIdx}
                                  data-karaoke-word={wIdx}
                                  className={`relative z-10 inline-block whitespace-nowrap ${uiTheme.karaokeWord}`}
                                >
                                  {tok.word}
                                </span>
                              );
                            }
                            if (wPct <= 0) {
                              return (
                                <span
                                  key={wIdx}
                                  data-karaoke-word={wIdx}
                                  className="relative z-10 inline-block whitespace-nowrap text-white/45"
                                >
                                  {tok.word}
                                </span>
                              );
                            }
                            return (
                              <span
                                key={wIdx}
                                data-karaoke-word={wIdx}
                                className="relative z-10 inline-block whitespace-nowrap"
                              >
                                <span className="text-white/45">{tok.word}</span>
                                <span
                                  aria-hidden="true"
                                  className={`absolute inset-0 ${uiTheme.karaokeWordClip}`}
                                  style={{
                                    clipPath: `inset(0 ${(100 - wPct).toFixed(1)}% 0 0)`,
                                  }}
                                >
                                  {tok.word}
                                </span>
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span>{line.text}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bottom Notice + Bottom-Right Copy / Edit / Delete Icons */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 px-2.5 pb-2 pt-4 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent">
                <div className="pointer-events-auto min-w-0">
                  {copiedLyrics ? (
                    <span className="inline-block text-[11px] font-medium text-emerald-300 truncate">
                      Đã sao chép lời bài hát
                    </span>
                  ) : savedSyncToast ? (
                    <span className="inline-block text-[11px] font-medium text-emerald-300 truncate">
                      {savedSyncToast}
                    </span>
                  ) : parsedLyrics.every((line) => line.time === null) ? (
                    <button
                      type="button"
                      onClick={handleStartLyricsCreator}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-emerald-400/45 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/45 transition-colors whitespace-nowrap"
                    >
                      <AudioWaveform className="w-3 h-3" />
                      <span>Tự bắt nhịp lời này</span>
                    </button>
                  ) : null}
                </div>

                <div className="pointer-events-auto ml-auto flex items-center gap-1 shrink-0">
                  {confirmDeleteLyrics ? (
                    <div className="flex items-center gap-1 rounded-lg border border-rose-400/50 bg-slate-950/90 px-1.5 py-1 shadow-md">
                      <span className="text-[11px] font-medium text-rose-200 px-1">
                        Xóa lời?
                      </span>
                      <button
                        type="button"
                        onClick={handleConfirmDeleteLyrics}
                        className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-500 transition-colors"
                      >
                        Xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLyrics(false)}
                        className="px-1.5 py-0.5 text-[11px] font-medium rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : showLyricsActions ? (
                    <div className="flex flex-wrap items-center justify-end gap-1 rounded-xl border border-white/20 bg-slate-950/90 p-1 shadow-lg">
                      <button
                        type="button"
                        onClick={handleStartLyricsCreator}
                        aria-label="Tự tạo hoặc chấm nhịp lời khi nghe"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-sky-500/25 text-sky-200 hover:bg-sky-500/45 transition-colors whitespace-nowrap"
                      >
                        <Clock3 className="w-3 h-3" />
                        <span>Tạo nhịp lời</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartEditLyrics}
                        aria-label="Sửa lời bài hát"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg text-slate-100 hover:bg-white/15 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLyrics(true)}
                        aria-label="Xóa lời bài hát"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg text-rose-200 hover:bg-rose-600/85 hover:text-white transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Xóa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleCopyLyrics();
                          setShowLyricsActions(false);
                        }}
                        aria-label="Sao chép lời bài hát"
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg text-slate-100 hover:bg-white/15 transition-colors whitespace-nowrap"
                      >
                        {copiedLyrics ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Sao chép</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLyricsActions(false)}
                        aria-label="Đóng tùy chọn lời bài hát"
                        className="w-6 h-6 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowLyricsActions(true)}
                      aria-label="Tùy chọn lời bài hát"
                      title="Tạo nhịp / Sửa / Xóa / Sao chép lời"
                      className="w-7 h-7 rounded-lg border border-white/20 bg-slate-900/75 text-slate-200 hover:bg-slate-800 hover:text-white flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="relative flex-1 flex flex-col items-center justify-center px-4 py-3 text-center gap-2.5 overflow-y-auto">
              <div className="space-y-0.5 max-w-sm">
                <p className="text-sm font-semibold text-white">Chưa có lời bài hát</p>
                <p className="text-xs text-slate-300/85 truncate">{trackTitle}</p>
              </div>

              {lyricsSearchState?.error && (
                <p className="text-[11px] font-medium text-rose-300 max-w-xs leading-snug">
                  {lyricsSearchState.error}
                </p>
              )}

              {(editingSearch || lyricsSearchState?.error) && (
                <div className="w-full max-w-xs grid grid-cols-2 gap-1.5 text-left">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Tên bài hát"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-white/25 bg-slate-900/75 text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    value={customArtist}
                    onChange={(e) => setCustomArtist(e.target.value)}
                    placeholder="Ca sĩ (tuỳ chọn)"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-white/25 bg-slate-900/75 text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={!track || lyricsSearchState?.searching}
                  onClick={() =>
                    onSearchLyricsOnline?.(
                      editingSearch || lyricsSearchState?.error
                        ? { title: customTitle, artist: customArtist }
                        : undefined
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-500 text-white hover:bg-sky-400 disabled:opacity-55 shadow-sm transition-colors whitespace-nowrap"
                >
                  {lyricsSearchState?.searching ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang tìm lời...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>
                        {lyricsSearchState?.error ? 'Tìm lại lời online' : 'Tìm lời online'}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!track}
                  onClick={handleStartLyricsCreator}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-emerald-400/50 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/40 disabled:opacity-45 shadow-sm transition-colors whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Tự tạo lời (offline)</span>
                </button>

                {!editingSearch && !lyricsSearchState?.error && (
                  <button
                    type="button"
                    disabled={!track || lyricsSearchState?.searching}
                    onClick={() => setEditingSearch(true)}
                    className="px-2.5 py-2 text-xs font-medium rounded-xl border border-white/25 bg-white/10 text-slate-100 hover:bg-white/20 transition-colors whitespace-nowrap"
                  >
                    Sửa tên tìm
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {swipeDir && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 z-30 flex items-center transition-opacity duration-150 ${
            swipeDir === 'prev' ? 'left-3' : 'right-3'
          }`}
        >
          <div
            className={`inline-flex items-center justify-center rounded-full border w-9 h-9 shadow-md backdrop-blur-md transition-all ${
              swipeReady
                ? 'border-sky-400 bg-sky-600/95 text-white scale-110'
                : 'border-white/75 bg-white/85 text-slate-700'
            }`}
          >
            {swipeDir === 'prev' ? (
              <SkipBack className="w-4 h-4" />
            ) : (
              <SkipForward className="w-4 h-4" />
            )}
          </div>
        </div>
      )}

      {swipeOffsetX !== 0 && !isSwipingX && <span className="sr-only" />}
    </div>
  );
});
