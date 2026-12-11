import { BUILTIN_DEFAULT_COVER } from '../components/TrackCoverImage';

let activeFlyingCoverCleanup: (() => void) | null = null;

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const DEFAULT_GLOW_RGB: RgbColor = { r: 56, g: 189, b: 248 };

function isReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function rgbCss(c: RgbColor, alpha = 1): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

function boostVibrancy(r: number, g: number, b: number): RgbColor {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 16) {
    return DEFAULT_GLOW_RGB;
  }
  const avg = (r + g + b) / 3;
  const satBoost = 1.38;
  const clamp = (v: number) => Math.max(24, Math.min(252, Math.round(v)));
  const nr = clamp(avg + (r - avg) * satBoost + 10);
  const ng = clamp(avg + (g - avg) * satBoost + 10);
  const nb = clamp(avg + (b - avg) * satBoost + 10);
  return { r: nr, g: ng, b: nb };
}

function sampleImageDominantRgb(imgEl?: HTMLImageElement | null): RgbColor {
  if (!imgEl || !imgEl.complete || imgEl.naturalWidth <= 0 || imgEl.naturalHeight <= 0) {
    return DEFAULT_GLOW_RGB;
  }
  const canvas = document.createElement('canvas');
  const size = 12;
  canvas.width = size;
  canvas.height = size;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return DEFAULT_GLOW_RGB;
    ctx.drawImage(imgEl, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    let bestWeight = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let totalWeight = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 140) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (lum > 242 || lum < 18) continue;
      const chroma = max - min;
      const weight = 0.25 + (chroma / 255) * 3.0;
      sumR += r * weight;
      sumG += g * weight;
      sumB += b * weight;
      totalWeight += weight;
      if (weight > bestWeight) bestWeight = weight;
    }

    if (totalWeight <= 0) return DEFAULT_GLOW_RGB;
    return boostVibrancy(sumR / totalWeight, sumG / totalWeight, sumB / totalWeight);
  } catch {
    // Canvas tainted by cross-origin cover image -> clean sky fallback
    return DEFAULT_GLOW_RGB;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function triggerSpringGlowTap(
  el: HTMLElement | null | undefined,
  variant: 'button' | 'play' | 'bar' = 'button'
): void {
  if (!el || typeof el.animate !== 'function' || isReducedMotion()) return;

  try {
    if (variant === 'bar') {
      el.animate(
        [
          {
            transform: 'scale(1) translateY(0px)',
            boxShadow: '0 0 0 0 rgba(56, 189, 248, 0)',
          },
          {
            offset: 0.28,
            transform: 'scale(0.965) translateY(1px)',
            boxShadow:
              '0 0 20px rgba(56, 189, 248, 0.52), inset 0 0 14px rgba(125, 211, 252, 0.42)',
          },
          {
            offset: 0.68,
            transform: 'scale(1.015) translateY(-0.5px)',
            boxShadow: '0 0 12px rgba(56, 189, 248, 0.24)',
          },
          {
            transform: 'scale(1) translateY(0px)',
            boxShadow: '0 0 0 0 rgba(56, 189, 248, 0)',
          },
        ],
        { duration: 300, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
      );
      return;
    }

    const downScale = variant === 'play' ? 0.86 : 0.84;
    const bounceScale = variant === 'play' ? 1.09 : 1.08;
    const glowSpread =
      variant === 'play'
        ? '0 0 24px 4px rgba(14, 165, 233, 0.72)'
        : '0 0 16px 3px rgba(56, 189, 248, 0.62)';

    el.animate(
      [
        {
          transform: 'scale(1) translateY(0px)',
          boxShadow: '0 0 0 0 rgba(56, 189, 248, 0)',
        },
        {
          offset: 0.28,
          transform: `scale(${downScale}) translateY(1.5px)`,
          boxShadow: `${glowSpread}, 0 0 0 4px rgba(125, 211, 252, 0.42)`,
        },
        {
          offset: 0.68,
          transform: `scale(${bounceScale}) translateY(-0.5px)`,
          boxShadow: '0 0 12px 1px rgba(56, 189, 248, 0.26)',
        },
        {
          transform: 'scale(1) translateY(0px)',
          boxShadow: '0 0 0 0 rgba(56, 189, 248, 0)',
        },
      ],
      { duration: 320, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
    );
  } catch {
    // Ignore animation runtime issues on older WebViews
  }
}

export function triggerListRowTapGlow(
  rowEl: HTMLElement | null | undefined,
  clientX?: number,
  clientY?: number
): void {
  if (!rowEl || typeof document === 'undefined' || isReducedMotion()) return;

  try {
    if (typeof rowEl.animate === 'function') {
      rowEl.animate(
        [
          {
            transform: 'scale(0.982)',
            backgroundColor: 'rgba(56, 189, 248, 0.34)',
            boxShadow:
              'inset 4px 0 0 rgba(2, 132, 199, 0.98), inset 0 0 28px rgba(56, 189, 248, 0.5)',
          },
          {
            offset: 0.45,
            transform: 'scale(1.004)',
            backgroundColor: 'rgba(125, 211, 252, 0.24)',
            boxShadow:
              'inset 4px 0 0 rgba(14, 165, 233, 0.72), inset 0 0 18px rgba(56, 189, 248, 0.3)',
          },
          {
            transform: 'scale(1)',
            backgroundColor: 'rgba(56, 189, 248, 0)',
            boxShadow: 'inset 4px 0 0 rgba(2, 132, 199, 0), inset 0 0 0 rgba(56, 189, 248, 0)',
          },
        ],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }

    const rect = rowEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const tapX =
      typeof clientX === 'number' && clientX > 0
        ? clientX
        : rect.left + Math.min(48, rect.width * 0.25);
    const tapY =
      typeof clientY === 'number' && clientY > 0 ? clientY : rect.top + rect.height / 2;

    const burst = document.createElement('span');
    burst.setAttribute('aria-hidden', 'true');
    burst.style.position = 'fixed';
    burst.style.left = `${tapX - 24}px`;
    burst.style.top = `${tapY - 24}px`;
    burst.style.width = '48px';
    burst.style.height = '48px';
    burst.style.borderRadius = '9999px';
    burst.style.pointerEvents = 'none';
    burst.style.zIndex = '9990';
    burst.style.background =
      'radial-gradient(circle, rgba(255, 255, 255, 0.9) 0%, rgba(56, 189, 248, 0.65) 45%, rgba(14, 165, 233, 0) 75%)';
    burst.style.boxShadow = '0 0 18px 4px rgba(56, 189, 248, 0.55)';
    burst.style.willChange = 'transform, opacity';
    document.body.appendChild(burst);

    const removeBurst = () => burst.remove();
    if (typeof burst.animate === 'function') {
      const anim = burst.animate(
        [
          { transform: 'scale(0.35)', opacity: 0.95 },
          { transform: 'scale(2.6)', opacity: 0 },
        ],
        { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
      anim.onfinish = removeBurst;
      window.setTimeout(removeBurst, 420);
    } else {
      window.setTimeout(removeBurst, 150);
    }
  } catch {
    // Ignore animation errors
  }
}

export function flyCoverToMiniPlayerWithGlow(
  sourceCoverRect?: DOMRect | null,
  coverSrc?: string,
  sourceImgEl?: HTMLImageElement | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!sourceCoverRect || sourceCoverRect.width <= 0 || sourceCoverRect.height <= 0) return;
  if (isReducedMotion()) return;

  activeFlyingCoverCleanup?.();
  activeFlyingCoverCleanup = null;

  const dominantRgb = sampleImageDominantRgb(sourceImgEl);

  let cancelled = false;
  let rafId = 0;
  let cleanupTimer = 0;
  let flyWrap: HTMLDivElement | null = null;
  let flyImg: HTMLImageElement | null = null;
  const trailNodes: HTMLElement[] = [];
  const anims: Animation[] = [];

  const cleanup = () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (cleanupTimer) window.clearTimeout(cleanupTimer);
    for (const a of anims) {
      try {
        a.cancel();
      } catch {
        // ignore
      }
    }
    anims.length = 0;
    for (const node of trailNodes) {
      node.remove();
    }
    trailNodes.length = 0;
    if (flyImg) {
      flyImg.src = '';
      flyImg = null;
    }
    if (flyWrap) {
      flyWrap.remove();
      flyWrap = null;
    }
    if (activeFlyingCoverCleanup === cleanup) {
      activeFlyingCoverCleanup = null;
    }
  };

  activeFlyingCoverCleanup = cleanup;

  const startFlight = (attempt: number) => {
    if (cancelled) return;
    const targetEl = document.querySelector('[data-mini-player-cover="true"]') as HTMLElement | null;
    if (!targetEl) {
      if (attempt < 5) {
        rafId = window.requestAnimationFrame(() => startFlight(attempt + 1));
      } else {
        cleanup();
      }
      return;
    }

    const targetRect = targetEl.getBoundingClientRect();
    if (targetRect.width <= 0 || targetRect.height <= 0) {
      if (attempt < 5) {
        rafId = window.requestAnimationFrame(() => startFlight(attempt + 1));
      } else {
        cleanup();
      }
      return;
    }

    const targetImg = targetEl.querySelector('img') as HTMLImageElement | null;
    const resolvedSrc =
      coverSrc?.trim() ||
      targetImg?.currentSrc ||
      targetImg?.getAttribute('src') ||
      BUILTIN_DEFAULT_COVER;

    const activeRgb =
      dominantRgb !== DEFAULT_GLOW_RGB
        ? dominantRgb
        : sampleImageDominantRgb(targetImg);

    const srcCx = sourceCoverRect.left + sourceCoverRect.width / 2;
    const srcCy = sourceCoverRect.top + sourceCoverRect.height / 2;
    const dstCx = targetRect.left + targetRect.width / 2;
    const dstCy = targetRect.top + targetRect.height / 2;
    const dx = dstCx - srcCx;
    const dy = dstCy - srcCy;
    const endScale = Math.max(0.45, Math.min(1.5, targetRect.width / sourceCoverRect.width));
    const arcY = dy >= 0 ? Math.min(dy * 0.22 - 22, -16) : dy * 0.45 - 18;
    const flightAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

    // Staggered luminous comet tail droplets trailing along the exact arc
    const trailSpecs = [
      { delay: 28, scalePeak: 0.92, opacityPeak: 0.84, sizeRatio: 0.88 },
      { delay: 56, scalePeak: 0.74, opacityPeak: 0.68, sizeRatio: 0.72 },
      { delay: 86, scalePeak: 0.56, opacityPeak: 0.52, sizeRatio: 0.56 },
    ];

    for (const spec of trailSpecs) {
      const orb = document.createElement('div');
      orb.setAttribute('aria-hidden', 'true');
      const orbSize = Math.round(sourceCoverRect.width * spec.sizeRatio);
      orb.style.position = 'fixed';
      orb.style.left = `${srcCx - orbSize / 2}px`;
      orb.style.top = `${srcCy - orbSize / 2}px`;
      orb.style.width = `${orbSize}px`;
      orb.style.height = `${orbSize}px`;
      orb.style.borderRadius = '9999px';
      orb.style.pointerEvents = 'none';
      orb.style.zIndex = '9998';
      orb.style.willChange = 'transform, opacity';
      orb.style.background = `radial-gradient(circle, rgba(255,255,255,0.92) 0%, ${rgbCss(activeRgb, 0.88)} 42%, ${rgbCss(activeRgb, 0)} 76%)`;
      orb.style.boxShadow = `0 0 22px 5px ${rgbCss(activeRgb, 0.72)}`;
      document.body.appendChild(orb);
      trailNodes.push(orb);

      if (typeof orb.animate === 'function') {
        const tAnim = orb.animate(
          [
            {
              transform: 'translate3d(0px, 0px, 0px) scale(0.7)',
              opacity: 0,
            },
            {
              offset: 0.2,
              transform: `translate3d(${dx * 0.14}px, ${arcY * 0.45}px, 0px) scale(${spec.scalePeak})`,
              opacity: spec.opacityPeak,
            },
            {
              offset: 0.52,
              transform: `translate3d(${dx * 0.48}px, ${arcY * 0.85}px, 0px) scale(${spec.scalePeak * 0.86})`,
              opacity: spec.opacityPeak * 0.75,
            },
            {
              transform: `translate3d(${dx}px, ${dy}px, 0px) scale(${endScale * 0.4})`,
              opacity: 0,
            },
          ],
          {
            duration: 450,
            delay: spec.delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards',
          }
        );
        anims.push(tAnim);
      }
    }

    flyWrap = document.createElement('div');
    flyWrap.setAttribute('aria-hidden', 'true');
    flyWrap.style.position = 'fixed';
    flyWrap.style.left = `${sourceCoverRect.left}px`;
    flyWrap.style.top = `${sourceCoverRect.top}px`;
    flyWrap.style.width = `${sourceCoverRect.width}px`;
    flyWrap.style.height = `${sourceCoverRect.height}px`;
    flyWrap.style.pointerEvents = 'none';
    flyWrap.style.zIndex = '9999';
    flyWrap.style.willChange = 'transform, opacity';

    // Elongated glowing comet tail oriented behind the cover along flight vector
    const cometTail = document.createElement('div');
    cometTail.style.position = 'absolute';
    cometTail.style.left = `${sourceCoverRect.width / 2 - 74}px`;
    cometTail.style.top = `${sourceCoverRect.height / 2 - 14}px`;
    cometTail.style.width = '78px';
    cometTail.style.height = '28px';
    cometTail.style.borderRadius = '9999px';
    cometTail.style.transformOrigin = '74px 14px';
    cometTail.style.transform = `rotate(${flightAngleDeg}deg)`;
    cometTail.style.background = `linear-gradient(90deg, ${rgbCss(activeRgb, 0)} 0%, ${rgbCss(activeRgb, 0.45)} 45%, rgba(255, 255, 255, 0.92) 92%, ${rgbCss(activeRgb, 0.95)} 100%)`;
    cometTail.style.boxShadow = `0 0 18px 4px ${rgbCss(activeRgb, 0.58)}`;
    cometTail.style.pointerEvents = 'none';

    const aura = document.createElement('div');
    aura.style.position = 'absolute';
    aura.style.inset = '-16px';
    aura.style.borderRadius = '9999px';
    aura.style.background = `radial-gradient(circle, rgba(255, 255, 255, 0.94) 0%, ${rgbCss(activeRgb, 0.88)} 38%, ${rgbCss(activeRgb, 0.38)} 62%, ${rgbCss(activeRgb, 0)} 76%)`;
    aura.style.pointerEvents = 'none';

    flyImg = document.createElement('img');
    flyImg.src = resolvedSrc;
    flyImg.alt = '';
    flyImg.referrerPolicy = 'no-referrer';
    flyImg.style.position = 'relative';
    flyImg.style.width = '100%';
    flyImg.style.height = '100%';
    flyImg.style.objectFit = 'cover';
    flyImg.style.borderRadius = '10px';
    flyImg.style.border = '1.5px solid rgba(255, 255, 255, 0.96)';
    flyImg.style.boxShadow = `0 0 20px 4px ${rgbCss(activeRgb, 0.85)}, 0 8px 20px -4px ${rgbCss(activeRgb, 0.45)}`;

    flyWrap.appendChild(cometTail);
    flyWrap.appendChild(aura);
    flyWrap.appendChild(flyImg);
    document.body.appendChild(flyWrap);

    const finishFlight = () => {
      if (!cancelled) {
        try {
          const freshTarget = document.querySelector(
            '[data-mini-player-cover="true"]'
          ) as HTMLElement | null;
          const activeTarget = freshTarget || targetEl;
          const freshRect = activeTarget.getBoundingClientRect();

          if (freshRect.width > 0 && freshRect.height > 0) {
            const ring = document.createElement('div');
            ring.setAttribute('aria-hidden', 'true');
            ring.style.position = 'fixed';
            ring.style.left = `${freshRect.left - 8}px`;
            ring.style.top = `${freshRect.top - 8}px`;
            ring.style.width = `${freshRect.width + 16}px`;
            ring.style.height = `${freshRect.height + 16}px`;
            ring.style.borderRadius = '18px';
            ring.style.border = `2px solid ${rgbCss(activeRgb, 0.95)}`;
            ring.style.background = `radial-gradient(circle, rgba(255, 255, 255, 0.7) 0%, ${rgbCss(activeRgb, 0.52)} 55%, ${rgbCss(activeRgb, 0)} 78%)`;
            ring.style.boxShadow = `0 0 26px 7px ${rgbCss(activeRgb, 0.8)}`;
            ring.style.pointerEvents = 'none';
            ring.style.zIndex = '9999';
            ring.style.willChange = 'transform, opacity';
            document.body.appendChild(ring);

            const removeRing = () => ring.remove();
            if (typeof ring.animate === 'function') {
              const rAnim = ring.animate(
                [
                  { transform: 'scale(0.82)', opacity: 1 },
                  { transform: 'scale(1.72)', opacity: 0 },
                ],
                { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
              );
              rAnim.onfinish = removeRing;
              window.setTimeout(removeRing, 460);
            } else {
              window.setTimeout(removeRing, 180);
            }
          }

          // Pop mini-player cover
          activeTarget.animate(
            [
              { transform: 'scale(1)' },
              { offset: 0.32, transform: 'scale(1.24)' },
              { offset: 0.68, transform: 'scale(0.94)' },
              { transform: 'scale(1)' },
            ],
            { duration: 380, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
          );

          // Gentle bounce + dominant-color glow on the whole mini-player bar
          const miniBar = activeTarget.closest('.tnhac-glass-3d-docked-bar') as HTMLElement | null;
          if (miniBar) {
            miniBar.animate(
              [
                {
                  transform: 'translateY(0px) scale(1)',
                  boxShadow:
                    'inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 -4px 14px -8px rgba(15, 23, 42, 0.12)',
                },
                {
                  offset: 0.28,
                  transform: 'translateY(3.5px) scale(0.992)',
                  boxShadow: `inset 0 1.5px 0 ${rgbCss(activeRgb, 0.95)}, 0 -6px 26px ${rgbCss(activeRgb, 0.54)}`,
                },
                {
                  offset: 0.64,
                  transform: 'translateY(-2px) scale(1.006)',
                  boxShadow: `inset 0 1px 0 ${rgbCss(activeRgb, 0.72)}, 0 -4px 18px ${rgbCss(activeRgb, 0.32)}`,
                },
                {
                  transform: 'translateY(0px) scale(1)',
                  boxShadow:
                    'inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 -4px 14px -8px rgba(15, 23, 42, 0.12)',
                },
              ],
              { duration: 420, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
            );
          }

          // Synchronized surge on equalizer waveform bars
          const waveformEl =
            miniBar?.querySelector('[data-mini-waveform="true"]') ||
            document.querySelector('[data-mini-waveform="true"]');
          if (waveformEl) {
            const waveBars = waveformEl.querySelectorAll('span');
            waveBars.forEach((bar, idx) => {
              (bar as HTMLElement).animate(
                [
                  { transform: 'scaleY(0.45)', backgroundColor: rgbCss(activeRgb, 1) },
                  {
                    offset: 0.35,
                    transform: `scaleY(${idx % 2 === 0 ? 1.38 : 1.18})`,
                    backgroundColor: rgbCss(activeRgb, 1),
                    boxShadow: `0 0 8px ${rgbCss(activeRgb, 0.85)}`,
                  },
                  {
                    offset: 0.7,
                    transform: `scaleY(${idx % 2 === 0 ? 0.65 : 1.25})`,
                    backgroundColor: rgbCss(activeRgb, 0.9),
                  },
                  { transform: 'scaleY(1)' },
                ],
                {
                  duration: 420,
                  delay: idx * 45,
                  easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
                }
              );
            });
          }

          // Synchronized oscillating spin & bounce on the circle after the track title
          const discEl =
            (miniBar?.querySelector('[data-mini-disc="true"]') as HTMLElement | null) ||
            (document.querySelector('[data-mini-disc="true"]') as HTMLElement | null);
          if (discEl) {
            discEl.animate(
              [
                {
                  transform: 'rotate(0deg) scale(1)',
                  boxShadow: `0 0 0 0 ${rgbCss(activeRgb, 0)}`,
                },
                {
                  offset: 0.3,
                  transform: 'rotate(140deg) scale(1.36) translateY(-1px)',
                  boxShadow: `0 0 12px 3px ${rgbCss(activeRgb, 0.88)}`,
                },
                {
                  offset: 0.65,
                  transform: 'rotate(290deg) scale(1.12) translateY(0.5px)',
                  boxShadow: `0 0 8px 1px ${rgbCss(activeRgb, 0.55)}`,
                },
                {
                  transform: 'rotate(360deg) scale(1)',
                  boxShadow: `0 0 0 0 ${rgbCss(activeRgb, 0)}`,
                },
              ],
              { duration: 480, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
            );
          }
        } catch {
          // ignore
        }
      }
      cleanup();
    };

    if (typeof flyWrap.animate === 'function') {
      const mainAnim = flyWrap.animate(
        [
          {
            transform: 'translate3d(0px, 0px, 0px) scale(1)',
            opacity: 1,
          },
          {
            offset: 0.38,
            transform: `translate3d(${dx * 0.34}px, ${arcY}px, 0px) scale(1.22) rotate(-5deg)`,
            opacity: 1,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0px) scale(${endScale}) rotate(0deg)`,
            opacity: 0.58,
          },
        ],
        {
          duration: 460,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );
      anims.push(mainAnim);
      mainAnim.onfinish = finishFlight;
    }
    cleanupTimer = window.setTimeout(finishFlight, 540);
  };

  rafId = window.requestAnimationFrame(() => startFlight(0));
}
