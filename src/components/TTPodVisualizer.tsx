import { useEffect, useRef } from 'react';
import type { VisualizerMode } from '../types/music';

interface TTPodVisualizerProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  mode: VisualizerMode;
  coverUrl?: string;
  trackTitle: string;
}

const DEFAULT_COVER = '/src/assets/images/cover_default_vinyl_1796010501924.jpg';

export function TTPodVisualizer({
  analyser,
  isPlaying,
  mode,
  coverUrl,
  trackTitle,
}: TTPodVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<number[]>(new Array(56).fill(0));
  const peakHoldRef = useRef<number[]>(new Array(56).fill(0));
  const smoothBarsRef = useRef<number[]>(new Array(56).fill(0));
  const phaseRef = useRef<number>(0);

  useEffect(() => {
    if (mode === 'cover') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const freqData = new Uint8Array(analyser ? analyser.frequencyBinCount : 128);
    const timeData = new Uint8Array(analyser ? analyser.frequencyBinCount : 128);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.floor(rect.width * dpr));
      const nextH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const renderFrame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      let hasLiveEnergy = false;
      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
        for (let i = 0; i < Math.min(40, freqData.length); i += 1) {
          if (freqData[i] > 2) {
            hasLiveEnergy = true;
            break;
          }
        }
      } else {
        freqData.fill(0);
        timeData.fill(128);
      }

      phaseRef.current += isPlaying ? 0.045 : 0.012;

      if (mode === 'bars') {
        // Classic multi-band spectrum bars + gravity falling peak caps
        const barCount = Math.min(52, Math.max(28, Math.floor(width / 14)));
        const gap = Math.max(3, Math.floor(width * 0.005));
        const totalGap = gap * (barCount - 1);
        const barWidth = Math.max(4, (width - 16 - totalGap) / barCount);
        const startX = (width - (barWidth * barCount + totalGap)) / 2;
        const baselineY = height - 22;
        const maxBarHeight = Math.max(40, baselineY - 18);

        // Subtle baseline hairline
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(startX, baselineY + 1);
        ctx.lineTo(startX + barWidth * barCount + totalGap, baselineY + 1);
        ctx.stroke();

        const binLimit = Math.floor(freqData.length * 0.72);

        for (let i = 0; i < barCount; i += 1) {
          const binIdx = Math.min(
            binLimit - 1,
            Math.floor(Math.pow(i / barCount, 1.15) * binLimit)
          );
          const rawVal = hasLiveEnergy
            ? freqData[binIdx] / 255
            : isPlaying
              ? 0.22 +
                0.28 * Math.abs(Math.sin(phaseRef.current * 2.1 + i * 0.34)) +
                0.22 * Math.abs(Math.cos(phaseRef.current * 3.4 - i * 0.52)) * Math.max(0.25, 1 - i / (barCount * 1.15))
              : 0;

          // Idle gentle breathing curve when paused
          const idleVal = 0.03 + 0.025 * Math.sin(phaseRef.current * 1.4 + i * 0.25);
          const target = isPlaying ? Math.max(0.05, rawVal) : idleVal;

          smoothBarsRef.current[i] =
            smoothBarsRef.current[i] * 0.68 + target * 0.32;
          const barH = smoothBarsRef.current[i] * maxBarHeight;

          // Update gravity peak dot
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

          // Crisp sky-blue gradient bar
          const grad = ctx.createLinearGradient(0, baselineY - maxBarHeight, 0, baselineY);
          grad.addColorStop(0, '#0284c7');
          grad.addColorStop(0.55, '#0ea5e9');
          grad.addColorStop(1, '#7dd3fc');

          ctx.fillStyle = grad;
          const radius = Math.min(3, barWidth / 2);
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, Math.max(2, barH), [radius, radius, 1, 1]);
          ctx.fill();

          // Subtle reflection
          ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
          ctx.fillRect(x, baselineY + 3, barWidth, Math.min(12, barH * 0.16));

          // Peak cap dot
          const peakY = baselineY - peaksRef.current[i] - 4;
          ctx.fillStyle = '#0369a1';
          ctx.beginPath();
          ctx.roundRect(x, Math.max(4, peakY), barWidth, 2.5, 1.25);
          ctx.fill();
        }
      } else if (mode === 'wave') {
        // Smooth harmonic multi-layer wave
        const midY = height * 0.52;
        const ampScale = height * 0.34;

        let avgEnergy = 0;
        if (hasLiveEnergy) {
          for (let i = 0; i < 32; i += 1) avgEnergy += freqData[i];
          avgEnergy = avgEnergy / (32 * 255);
        } else if (isPlaying) {
          avgEnergy = 0.35 + 0.16 * Math.sin(phaseRef.current * 1.8);
        } else {
          avgEnergy = 0.08;
        }

        const layers = [
          { color: 'rgba(14, 165, 233, 0.18)', fill: 'rgba(14, 165, 233, 0.06)', freq: 2.2, speed: 1.0, scale: 0.75 },
          { color: 'rgba(2, 132, 199, 0.45)', fill: 'rgba(56, 189, 248, 0.08)', freq: 3.1, speed: 1.45, scale: 0.92 },
          { color: '#0284c7', fill: 'rgba(14, 165, 233, 0.10)', freq: 1.6, speed: 0.85, scale: 1.0 },
        ];

        layers.forEach((layer, layerIdx) => {
          ctx.beginPath();
          const steps = 80;
          for (let s = 0; s <= steps; s += 1) {
            const ratio = s / steps;
            const x = ratio * width;
            const envelope = Math.sin(ratio * Math.PI);
            const timeIdx = Math.min(timeData.length - 1, Math.floor(ratio * (timeData.length * 0.75)));
            const liveSample = hasLiveEnergy ? (timeData[timeIdx] - 128) / 128 : 0;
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
        });
      } else if (mode === 'disc') {
        // Radial spectrum around central vinyl sleeve
        const cx = width / 2;
        const cy = height / 2;
        const baseRadius = Math.min(width, height) * 0.31;
        const maxSpike = Math.min(width, height) * 0.14;
        const bars = 64;

        for (let i = 0; i < bars; i += 1) {
          const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
          const binIdx = Math.min(freqData.length - 1, Math.floor((i / bars) * (freqData.length * 0.6)));
          const val = hasLiveEnergy
            ? freqData[binIdx] / 255
            : isPlaying
              ? 0.25 + 0.32 * Math.abs(Math.sin(phaseRef.current * 2.2 + i * 0.35))
              : 0.06 + 0.03 * Math.sin(phaseRef.current + i * 0.3);
          const len = 6 + val * maxSpike;

          const x1 = cx + Math.cos(angle) * (baseRadius + 6);
          const y1 = cy + Math.sin(angle) * (baseRadius + 6);
          const x2 = cx + Math.cos(angle) * (baseRadius + 6 + len);
          const y2 = cy + Math.sin(angle) * (baseRadius + 6 + len);

          ctx.strokeStyle = i % 2 === 0 ? '#0284c7' : '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [analyser, isPlaying, mode]);

  return (
    <div className="relative w-full h-56 sm:h-64 flex items-center justify-center select-none overflow-hidden">
      {mode === 'cover' ? (
        <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
          <img
            src={coverUrl || DEFAULT_COVER}
            alt={trackTitle}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.src = DEFAULT_COVER;
            }}
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <canvas ref={canvasRef} className="w-full h-full block" />
      )}
      {mode === 'disc' && (
        <div
          className={`pointer-events-none absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border border-slate-200 shadow-sm ${
            isPlaying ? 'animate-vinyl-spin' : ''
          }`}
        >
          <img
            src={coverUrl || DEFAULT_COVER}
            alt={trackTitle}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.src = DEFAULT_COVER;
            }}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full bg-white border border-slate-300 shadow-inner" />
          </div>
        </div>
      )}
    </div>
  );
}
