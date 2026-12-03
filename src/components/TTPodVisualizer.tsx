import { memo, useEffect, useRef } from 'react';
import type { AppearanceSettings, Track, VisualizerMode } from '../types/music';
import { TrackCoverImage } from './TrackCoverImage';

export interface VisualizerAudioBadge {
  isHiRes: boolean;
  isLossless?: boolean;
  format: string;
  specText?: string;
}

interface TTPodVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  mode: VisualizerMode;
  track?: Track | null;
  coverUrl?: string;
  appearance?: AppearanceSettings;
  trackTitle: string;
  audioBadge?: VisualizerAudioBadge | null;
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

export const TTPodVisualizer = memo(function TTPodVisualizer({
  analyser,
  isPlaying,
  mode,
  track,
  coverUrl,
  appearance,
  trackTitle,
  audioBadge,
}: TTPodVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(56).fill(0));
  const peakHoldRef = useRef<number[]>(new Array(56).fill(0));
  const smoothBarsRef = useRef<number[]>(new Array(56).fill(0));
  const phaseRef = useRef<number>(0);

  const modeRef = useRef<VisualizerMode>(mode);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const analyserRef = useRef<AnalyserNode | null>(analyser);

  const coverOpacity =
    typeof appearance?.defaultCoverOpacity === 'number'
      ? Math.max(0, Math.min(100, appearance.defaultCoverOpacity)) / 100
      : 1;
  const coverOpacityRef = useRef<number>(coverOpacity);

  modeRef.current = mode;
  isPlayingRef.current = isPlaying;
  analyserRef.current = analyser;
  coverOpacityRef.current = coverOpacity;

  const wakeLoopRef = useRef<((idleFrames?: number) => void) | null>(null);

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

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
    };

    const drawFrame = () => {
      if (canvas.width <= 1 || canvas.height <= 1) {
        resize();
        if (canvas.width <= 1 || canvas.height <= 1) return;
      }

      const activeMode = modeRef.current;
      if (activeMode === 'cover') {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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

        phaseRef.current += playing ? 0.045 : 0.012;

        if (activeMode === 'bars') {
          const hasVisibleCover = coverOpacityRef.current > 0.12;
          const barCount = Math.min(48, Math.max(24, Math.floor(width / 14)));
          const gap = Math.max(3, Math.floor(width * 0.005));
          const totalGap = gap * (barCount - 1);
          const barWidth = Math.max(4, (width - 16 - totalGap) / barCount);
          const startX = (width - (barWidth * barCount + totalGap)) / 2;
          const baselineY = height - 22;
          const maxBarHeight = Math.max(40, baselineY - 18);

          ctx.strokeStyle = hasVisibleCover
            ? 'rgba(255, 255, 255, 0.35)'
            : 'rgba(15, 23, 42, 0.08)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(startX, baselineY + 1);
          ctx.lineTo(startX + barWidth * barCount + totalGap, baselineY + 1);
          ctx.stroke();

          const barGrad = ctx.createLinearGradient(0, baselineY - maxBarHeight, 0, baselineY);
          if (hasVisibleCover) {
            barGrad.addColorStop(0, 'rgba(125, 211, 252, 0.6)');
            barGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.6)');
            barGrad.addColorStop(1, 'rgba(2, 132, 199, 0.6)');
          } else {
            barGrad.addColorStop(0, 'rgba(2, 132, 199, 0.6)');
            barGrad.addColorStop(0.55, 'rgba(14, 165, 233, 0.6)');
            barGrad.addColorStop(1, 'rgba(125, 211, 252, 0.6)');
          }

          const binLimit = Math.max(1, Math.floor(freqData.length * 0.72));
          const radius = Math.min(3, barWidth / 2);

          for (let i = 0; i < barCount; i += 1) {
            const binIdx = Math.min(
              binLimit - 1,
              Math.floor(Math.pow(i / barCount, 1.15) * binLimit)
            );
            const rawVal = activeAnalyser && playing ? freqData[binIdx] / 255 : 0;
            const idleVal = 0.03 + 0.018 * Math.sin(phaseRef.current * 1.4 + i * 0.25);
            const target = playing ? Math.max(0.03, rawVal) : idleVal;

            smoothBarsRef.current[i] =
              smoothBarsRef.current[i] * 0.68 + target * 0.32;
            const barH = smoothBarsRef.current[i] * maxBarHeight;

            if (barH >= peaksRef.current[i]) {
              peaksRef.current[i] = barH;
              peakHoldRef.current[i] = 14;
            } else if (peakHoldRef.current[i] > 0) {
              peakHoldRef.current[i] -= 1;
            } else {
              peaksRef.current[i] = Math.max(barH, peaksRef.current[i] - 1.35);
            }

            const x = startX + i * (barWidth + gap);
            const y = baselineY - barH;

            ctx.fillStyle = barGrad;
            drawRoundedBar(ctx, x, y, barWidth, Math.max(2, barH), [radius, radius, 1, 1]);

            ctx.fillStyle = hasVisibleCover
              ? 'rgba(56, 189, 248, 0.24)'
              : 'rgba(14, 165, 233, 0.16)';
            ctx.fillRect(x, baselineY + 3, barWidth, Math.min(12, barH * 0.16));

            const peakY = baselineY - peaksRef.current[i] - 4;
            ctx.fillStyle = hasVisibleCover
              ? 'rgba(224, 242, 254, 0.85)'
              : 'rgba(3, 105, 161, 0.72)';
            drawRoundedBar(ctx, x, Math.max(4, peakY), barWidth, 2.5, 1.25);
          }
        } else if (activeMode === 'wave') {
          const midY = height * 0.52;
          const ampScale = height * 0.34;

          let avgEnergy = 0;
          if (activeAnalyser && playing) {
            const energyBins = Math.min(32, freqData.length);
            for (let i = 0; i < energyBins; i += 1) avgEnergy += freqData[i];
            avgEnergy = avgEnergy / (Math.max(1, energyBins) * 255);
          } else {
            avgEnergy = 0.08;
          }

          const layers = [
            { color: 'rgba(14, 165, 233, 0.22)', fill: 'rgba(14, 165, 233, 0.06)', freq: 2.2, speed: 1.0, scale: 0.75 },
            { color: 'rgba(2, 132, 199, 0.5)', fill: 'rgba(56, 189, 248, 0.09)', freq: 3.1, speed: 1.45, scale: 0.92 },
            { color: '#0284c7', fill: 'rgba(14, 165, 233, 0.12)', freq: 1.6, speed: 0.85, scale: 1.0 },
          ];

          for (let layerIdx = 0; layerIdx < layers.length; layerIdx += 1) {
            const layer = layers[layerIdx];
            ctx.beginPath();
            const steps = 64;
            for (let s = 0; s <= steps; s += 1) {
              const ratio = s / steps;
              const x = ratio * width;
              const envelope = Math.sin(ratio * Math.PI);
              const timeIdx = Math.min(timeData.length - 1, Math.floor(ratio * (timeData.length * 0.75)));
              const liveSample = activeAnalyser && playing ? (timeData[timeIdx] - 128) / 128 : 0;
              const harmonic =
                Math.sin(ratio * Math.PI * layer.freq + phaseRef.current * layer.speed + layerIdx) *
                (0.18 + avgEnergy * 0.65);

              const y =
                midY +
                (liveSample * 0.65 + harmonic) * ampScale * layer.scale * envelope;

              if (s === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }

            ctx.strokeStyle = layer.color;
            ctx.lineWidth = layerIdx === 2 ? 2.4 : 1.5;
            ctx.stroke();

            ctx.lineTo(width, midY);
            ctx.lineTo(0, midY);
            ctx.closePath();
            ctx.fillStyle = layer.fill;
            ctx.fill();
          }
        } else if (activeMode === 'disc') {
          const cx = width / 2;
          const cy = height / 2;
          const baseRadius = Math.min(width, height) * 0.31;
          const maxSpike = Math.min(width, height) * 0.14;
          const bars = 56;

          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          for (let i = 0; i < bars; i += 1) {
            const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
            const binIdx = Math.min(freqData.length - 1, Math.floor((i / bars) * (freqData.length * 0.6)));
            const val = activeAnalyser && playing ? freqData[binIdx] / 255 : 0.06 + 0.02 * Math.sin(phaseRef.current + i * 0.3);
            const len = 6 + val * maxSpike;

            const x1 = cx + Math.cos(angle) * (baseRadius + 6);
            const y1 = cy + Math.sin(angle) * (baseRadius + 6);
            const x2 = cx + Math.cos(angle) * (baseRadius + 6 + len);
            const y2 = cy + Math.sin(angle) * (baseRadius + 6 + len);

            ctx.strokeStyle = i % 2 === 0 ? '#0284c7' : '#38bdf8';
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
        }
      } finally {
        ctx.restore();
      }
    };

    const tick = () => {
      rafId = 0;
      if (disposed) return;

      drawFrame();

      if (modeRef.current === 'cover') {
        idleFramesRemaining = 0;
        return;
      }

      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(tick);
      } else if (idleFramesRemaining > 0) {
        idleFramesRemaining -= 1;
        rafId = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = (idleFrames = 24) => {
      if (disposed) return;
      idleFramesRemaining = Math.max(idleFramesRemaining, idleFrames);
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    wakeLoopRef.current = wakeLoop;

    resize();
    const observer = new ResizeObserver(() => {
      resize();
      wakeLoop(2);
    });
    observer.observe(canvas);
    wakeLoop(isPlayingRef.current ? 0 : 24);

    return () => {
      disposed = true;
      wakeLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    wakeLoopRef.current?.(isPlaying ? 0 : 24);
  }, [mode, isPlaying, analyser, coverOpacity]);

  return (
    <div className="relative w-full h-52 sm:h-60 flex items-center justify-center select-none">
      {audioBadge && (
        <div
          className={`pointer-events-none absolute z-20 flex flex-col items-end gap-1 ${
            mode === 'cover' ? 'top-4 right-5' : 'top-2 right-2'
          }`}
        >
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
            className={`inline-flex items-center gap-1 rounded-lg border bg-white/95 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-mono shadow-xs whitespace-nowrap ${
              audioBadge.isHiRes
                ? 'border-green-500/80'
                : audioBadge.isLossless
                  ? 'border-orange-400/80'
                  : 'border-slate-300/90'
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

      {/* Single persistent background cover layer (framed when mode === 'cover') */}
      <div
        className={`pointer-events-none absolute overflow-hidden transition-all duration-150 ${
          mode === 'cover'
            ? 'inset-x-3 inset-y-2.5 rounded-2xl border border-white/70 bg-white/40 shadow-[0_18px_36px_-10px_rgba(15,23,42,0.48),0_8px_16px_-6px_rgba(2,132,199,0.28)]'
            : 'inset-0 rounded-xl'
        }`}
        style={{ opacity: coverOpacity }}
      >
        <TrackCoverImage
          track={track}
          coverUrl={coverUrl}
          appearance={appearance}
          alt={trackTitle}
          className="w-full h-full object-cover"
        />
        {mode === 'bars' && (
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-900/40 to-slate-900/25" />
        )}
        {mode === 'cover' && (
          <div className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/25" />
        )}
      </div>

      {/* Persistent canvas keeps ResizeObserver & 2D context alive across mode switches */}
      <canvas
        ref={canvasRef}
        className={`relative z-10 w-full h-full block transition-opacity duration-150 ${
          mode === 'cover' ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      />

      {mode === 'disc' && (
        <div
          className={`pointer-events-none absolute z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border border-slate-200 shadow-sm bg-white ${
            isPlaying ? 'animate-vinyl-spin' : ''
          }`}
        >
          <TrackCoverImage
            track={track}
            coverUrl={coverUrl}
            appearance={appearance}
            alt={trackTitle}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full bg-white border border-slate-300 shadow-inner" />
          </div>
        </div>
      )}
    </div>
  );
});
