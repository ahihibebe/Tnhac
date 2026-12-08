import { memo, useEffect, useRef } from 'react';

export interface FlyingNoteRequest {
  id: number;
  startLeft: number;
  startTop: number;
  startWidth: number;
  startHeight: number;
  coverSrc?: string;
}

interface FlyingNoteEffectProps {
  flights: FlyingNoteRequest[];
  onArrive: (flightId: number) => void;
  onComplete: (flightId: number) => void;
}

interface ActiveFlight {
  id: number;
  startTime: number;
  durationMs: number;
  sx: number;
  sy: number;
  startSize: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  ex: number;
  ey: number;
  coverSrc?: string;
  arrived: boolean;
  trail: Array<{ x: number; y: number; time: number }>;
  el: HTMLDivElement | null;
  coverLayer: HTMLDivElement | null;
  noteLayer: HTMLDivElement | null;
}

function cubicBezierPoint(
  t: number,
  p0: number,
  p1: number,
  p2: number,
  p3: number
): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const FlyingNoteEffect = memo(function FlyingNoteEffect({
  flights,
  onArrive,
  onComplete,
}: FlyingNoteEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const activeFlightsRef = useRef<Map<number, ActiveFlight>>(new Map());
  const seenIdsRef = useRef<Set<number>>(new Set());
  const onArriveRef = useRef(onArrive);
  const onCompleteRef = useRef(onComplete);
  onArriveRef.current = onArrive;
  onCompleteRef.current = onComplete;

  const ensureLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let running = false;

    const syncCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return dpr;
    };

    const tick = (now: number) => {
      const dpr = syncCanvasSize();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, vw, vh);

      const flightsMap = activeFlightsRef.current;
      const toRemove: number[] = [];

      // Keep target synced to live mini-player cover in case layout shifted cleanly
      const liveTargetEl = document.querySelector<HTMLElement>('[data-mini-player-cover="true"]');
      const liveTargetRect = liveTargetEl?.getBoundingClientRect() ?? null;

      flightsMap.forEach((f) => {
        if (liveTargetRect && liveTargetRect.width > 0) {
          f.ex = liveTargetRect.left + liveTargetRect.width / 2;
          f.ey = liveTargetRect.top + liveTargetRect.height / 2;
        }

        const rawT = clamp((now - f.startTime) / f.durationMs, 0, 1);
        const moveT = easeInOutCubic(rawT);

        const x = cubicBezierPoint(moveT, f.sx, f.c1x, f.c2x, f.ex);
        const y = cubicBezierPoint(moveT, f.sy, f.c1y, f.c2y, f.ey);

        if (rawT >= 0.06 && rawT <= 0.94) {
          f.trail.push({ x, y, time: now });
        }
        // Keep last ~240ms of trail samples for a crisp comet glow
        while (f.trail.length > 0 && now - f.trail[0].time > 250) {
          f.trail.shift();
        }

        // Draw soft glowing Bézier trail on canvas
        if (f.trail.length >= 2) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          for (let i = 1; i < f.trail.length; i += 1) {
            const p0 = f.trail[i - 1];
            const p1 = f.trail[i];
            const age = clamp(1 - (now - p1.time) / 250, 0, 1);
            const fadeAtEnd = rawT > 0.86 ? clamp(1 - (rawT - 0.86) / 0.14, 0, 1) : 1;
            const alpha = age * age * 0.65 * fadeAtEnd;
            if (alpha <= 0.01) continue;

            // Outer soft sky-blue glow stroke
            ctx.strokeStyle = `rgba(56, 189, 248, ${(alpha * 0.42).toFixed(3)})`;
            ctx.lineWidth = 2 + age * 10;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();

            // Inner luminous white-cyan core stroke
            ctx.strokeStyle = `rgba(224, 242, 254, ${(alpha * 0.85).toFixed(3)})`;
            ctx.lineWidth = 1 + age * 3.4;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }

          // Subtle trailing shimmer motes near the note
          for (let i = Math.max(0, f.trail.length - 6); i < f.trail.length; i += 2) {
            const pt = f.trail[i];
            const age = clamp(1 - (now - pt.time) / 250, 0, 1);
            const fadeAtEnd = rawT > 0.86 ? clamp(1 - (rawT - 0.86) / 0.14, 0, 1) : 1;
            const radius = 1.2 + age * 2.1;
            ctx.fillStyle = `rgba(186, 230, 253, ${(age * 0.72 * fadeAtEnd).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        }

        // Update DOM morph token via compositor transforms
        if (f.el && f.coverLayer && f.noteLayer) {
          // Morph progress: 0 -> 0.24 cover shrinks & becomes circular & cross-fades to glowing note
          const morphT = clamp(rawT / 0.26, 0, 1);
          // Touchdown dissolve progress: 0.85 -> 1.00 note dissolves into mini-player cover
          const dissolveT = rawT > 0.85 ? clamp((rawT - 0.85) / 0.15, 0, 1) : 0;

          const baseScale = f.startSize > 0 ? 1 - morphT * 0.28 : 0.8;
          const flyScale =
            dissolveT > 0
              ? baseScale * (1 + dissolveT * 0.42) * (1 - dissolveT * 0.55)
              : baseScale;
          const overallOpacity = dissolveT > 0 ? clamp(1 - dissolveT * 1.15, 0, 1) : 1;
          const rotDeg =
            morphT < 1
              ? -8 * morphT
              : Math.sin(rawT * Math.PI * 2) * 8 * (1 - dissolveT);
          const blurPx = dissolveT > 0 ? dissolveT * 4 : 0;

          f.el.style.opacity = String(overallOpacity);
          f.el.style.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
          f.el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(
            2
          )}px, 0) translate(-50%, -50%) scale(${flyScale.toFixed(3)}) rotate(${rotDeg.toFixed(
            2
          )}deg)`;

          // Cover thumbnail layer: square -> round -> fades out cleanly
          const coverOpacity = clamp(1 - morphT * 1.25, 0, 1);
          const coverRadiusPct = 20 + morphT * 30; // 20% -> 50% (full circle)
          f.coverLayer.style.opacity = String(coverOpacity);
          f.coverLayer.style.borderRadius = `${coverRadiusPct.toFixed(1)}%`;

          // Glowing music note layer: fades in cleanly as cover morphs
          const noteOpacity = clamp((morphT - 0.18) / 0.65, 0, 1);
          const noteScale = 0.62 + clamp(morphT, 0, 1) * 0.38;
          f.noteLayer.style.opacity = String(noteOpacity);
          f.noteLayer.style.transform = `scale(${noteScale.toFixed(3)})`;
        }

        if (!f.arrived && rawT >= 0.88) {
          f.arrived = true;
          onArriveRef.current(f.id);
        }

        if (rawT >= 1) {
          toRemove.push(f.id);
        }
      });

      ctx.restore();

      for (const id of toRemove) {
        const finished = flightsMap.get(id);
        if (finished?.el && finished.el.parentNode) {
          finished.el.parentNode.removeChild(finished.el);
        }
        flightsMap.delete(id);
        onCompleteRef.current(id);
      }

      if (flightsMap.size > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        running = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    ensureLoopRef.current = () => {
      if (!running && activeFlightsRef.current.size > 0) {
        running = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (activeFlightsRef.current.size > 0) {
      ensureLoopRef.current();
    }

    return () => {
      ensureLoopRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      running = false;
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    flights.forEach((req) => {
      if (seenIdsRef.current.has(req.id)) return;
      seenIdsRef.current.add(req.id);

      // Measure target after double rAF so newly mounted mini-player cover is ready in DOM
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const sx = req.startLeft + req.startWidth / 2;
          const sy = req.startTop + req.startHeight / 2;

          const targetEl = document.querySelector<HTMLElement>('[data-mini-player-cover="true"]');
          const targetRect = targetEl?.getBoundingClientRect() ?? null;

          const ex =
            targetRect && targetRect.width > 0 ? targetRect.left + targetRect.width / 2 : 42;
          const ey =
            targetRect && targetRect.height > 0
              ? targetRect.top + targetRect.height / 2
              : Math.max(120, window.innerHeight - 92);

          const dx = ex - sx;
          const dy = ey - sy;
          const vw = window.innerWidth;
          // Sweep laterally into open screen space for a graceful Bézier arc
          const curveDir = sx > vw * 0.45 ? -1 : 1;
          const lateralSwing = Math.min(vw * 0.28, Math.max(58, Math.abs(dx) * 0.45 + 56));
          const c1x = clamp(sx + curveDir * lateralSwing, 28, vw - 28);
          const c1y = sy - Math.max(34, Math.abs(dy) * 0.16);
          const c2x = clamp(ex + curveDir * (lateralSwing * 0.52), 28, vw - 28);
          const c2y = ey - Math.max(72, Math.abs(dy) * 0.34);

          const token = document.createElement('div');
          token.style.position = 'fixed';
          token.style.left = '0px';
          token.style.top = '0px';
          token.style.width = `${Math.max(36, req.startWidth)}px`;
          token.style.height = `${Math.max(36, req.startHeight)}px`;
          token.style.pointerEvents = 'none';
          token.style.willChange = 'transform, opacity, filter';
          token.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;

          const coverLayer = document.createElement('div');
          coverLayer.style.position = 'absolute';
          coverLayer.style.inset = '0px';
          coverLayer.style.overflow = 'hidden';
          coverLayer.style.borderRadius = '20%';
          coverLayer.style.border = '1.5px solid rgba(255,255,255,0.92)';
          coverLayer.style.boxShadow = '0 4px 14px rgba(14, 165, 233, 0.32)';
          coverLayer.style.backgroundColor = '#ffffff';

          if (req.coverSrc) {
            const img = document.createElement('img');
            img.src = req.coverSrc;
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.objectFit = 'cover';
            coverLayer.appendChild(img);
          }

          const noteLayer = document.createElement('div');
          noteLayer.style.position = 'absolute';
          noteLayer.style.inset = '-4px';
          noteLayer.style.display = 'flex';
          noteLayer.style.alignItems = 'center';
          noteLayer.style.justifyContent = 'center';
          noteLayer.style.opacity = '0';
          noteLayer.style.borderRadius = '9999px';
          noteLayer.style.background =
            'radial-gradient(circle, rgba(224,242,254,0.96) 0%, rgba(56,189,248,0.85) 55%, rgba(14,165,233,0) 76%)';
          noteLayer.style.boxShadow =
            '0 0 18px rgba(56, 189, 248, 0.72), 0 0 32px rgba(14, 165, 233, 0.4)';
          noteLayer.innerHTML =
            '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">' +
            '<path d="M9 18V6.2c0-.5.35-.93.84-1.03l8.4-1.68c.65-.13 1.26.37 1.26 1.03V16" stroke="#0369a1" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
            '<circle cx="6.5" cy="18" r="2.75" fill="#0ea5e9" stroke="#ffffff" stroke-width="1.3"/>' +
            '<circle cx="16.75" cy="16" r="2.75" fill="#38bdf8" stroke="#ffffff" stroke-width="1.3"/>' +
            '</svg>';

          token.appendChild(coverLayer);
          token.appendChild(noteLayer);
          host.appendChild(token);

          activeFlightsRef.current.set(req.id, {
            id: req.id,
            startTime: performance.now(),
            durationMs: 650,
            sx,
            sy,
            startSize: Math.max(36, req.startWidth),
            c1x,
            c1y,
            c2x,
            c2y,
            ex,
            ey,
            coverSrc: req.coverSrc,
            arrived: false,
            trail: [{ x: sx, y: sy, time: performance.now() }],
            el: token,
            coverLayer,
            noteLayer,
          });

          ensureLoopRef.current?.();
        });
      });
    });
  }, [flights]);

  useEffect(() => {
    const activeMap = activeFlightsRef.current;
    return () => {
      activeMap.forEach((f) => {
        if (f.el?.parentNode) f.el.parentNode.removeChild(f.el);
      });
      activeMap.clear();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
});
