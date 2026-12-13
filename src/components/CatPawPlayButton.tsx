import { memo, useId } from 'react';
import type { PlayButtonStyle } from '../types/music';

export const PLAY_BUTTON_OPTIONS: Array<{
  id: PlayButtonStyle;
  label: string;
}> = [
  { id: 'cat-paw', label: 'Đệm chân mèo' },
  { id: 'classic', label: 'Cổ điển' },
];

interface CatPawPlayIconProps {
  isPlaying: boolean;
  className?: string;
}

/**
 * Circular soft pastel pink cat paw button illustration.
 * - Soft cream-blush cushion circle with pastel pink toe beans & large main pad
 * - Play triangle / Pause bars sit snugly inside the large main paw pad
 * - Switching into Pause (isPlaying=true) gently waves two cat toes
 */
export const CatPawPlayIcon = memo(function CatPawPlayIcon({
  isPlaying,
  className = 'w-full h-full',
}: CatPawPlayIconProps) {
  const uid = useId().replace(/:/g, '');
  const shellGradId = `paw-shell-${uid}`;
  const toeGradId = `paw-toe-${uid}`;
  const mainPadGradId = `paw-main-${uid}`;
  const shadowId = `paw-shadow-${uid}`;

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`${className} overflow-visible select-none`}
    >
      <defs>
        <radialGradient id={shellGradId} cx="36%" cy="28%" r="74%">
          <stop offset="0%" stopColor="#FFFBFD" />
          <stop offset="62%" stopColor="#FDF2F8" />
          <stop offset="100%" stopColor="#FCE7F3" />
        </radialGradient>
        <linearGradient id={toeGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FBCFE8" />
          <stop offset="100%" stopColor="#F472B6" />
        </linearGradient>
        <linearGradient id={mainPadGradId} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#F9A8D4" />
          <stop offset="48%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
        <filter id={shadowId} x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="0.8" stdDeviation="0.6" floodColor="#BE185D" floodOpacity="0.24" />
        </filter>
      </defs>

      {/* Soft Cushion Base Circle */}
      <circle cx="24" cy="24" r="22.5" fill={`url(#${shellGradId})`} />
      {/* Subtle Top Plush Rim Highlight */}
      <path
        d="M11.5 11.2C14.8 7.5 19.2 5.4 24 5.4C28.8 5.4 33.2 7.5 36.5 11.2"
        stroke="#FFFFFF"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.82"
      />

      {/* Outer Left Cat Toe Bean */}
      <g>
        <ellipse
          cx="11.1"
          cy="19.1"
          rx="3.1"
          ry="4.0"
          transform="rotate(-24 11.1 19.1)"
          fill={`url(#${toeGradId})`}
          stroke="#EC4899"
          strokeOpacity="0.42"
          strokeWidth="0.75"
        />
        <ellipse
          cx="10.4"
          cy="17.7"
          rx="1.0"
          ry="1.3"
          transform="rotate(-24 10.4 17.7)"
          fill="#FFF1F2"
          opacity="0.8"
        />
      </g>

      {/* Inner Left Cat Toe Bean (Waves gently on Pause!) */}
      <g
        className={isPlaying ? 'tnhac-paw-toe-wave-left' : 'tnhac-paw-toe-idle'}
        style={{ transformBox: 'fill-box', transformOrigin: '50% 85%' }}
      >
        <ellipse
          cx="19.1"
          cy="13.2"
          rx="3.2"
          ry="4.2"
          transform="rotate(-8 19.1 13.2)"
          fill={`url(#${toeGradId})`}
          stroke="#EC4899"
          strokeOpacity="0.45"
          strokeWidth="0.75"
        />
        <ellipse
          cx="18.3"
          cy="11.7"
          rx="1.05"
          ry="1.35"
          transform="rotate(-8 18.3 11.7)"
          fill="#FFF1F2"
          opacity="0.85"
        />
      </g>

      {/* Inner Right Cat Toe Bean (Waves gently on Pause!) */}
      <g
        className={isPlaying ? 'tnhac-paw-toe-wave-right' : 'tnhac-paw-toe-idle'}
        style={{ transformBox: 'fill-box', transformOrigin: '50% 85%' }}
      >
        <ellipse
          cx="28.9"
          cy="13.2"
          rx="3.2"
          ry="4.2"
          transform="rotate(8 28.9 13.2)"
          fill={`url(#${toeGradId})`}
          stroke="#EC4899"
          strokeOpacity="0.45"
          strokeWidth="0.75"
        />
        <ellipse
          cx="28.1"
          cy="11.7"
          rx="1.05"
          ry="1.35"
          transform="rotate(8 28.1 11.7)"
          fill="#FFF1F2"
          opacity="0.85"
        />
      </g>

      {/* Outer Right Cat Toe Bean */}
      <g>
        <ellipse
          cx="36.9"
          cy="19.1"
          rx="3.1"
          ry="4.0"
          transform="rotate(24 36.9 19.1)"
          fill={`url(#${toeGradId})`}
          stroke="#EC4899"
          strokeOpacity="0.42"
          strokeWidth="0.75"
        />
        <ellipse
          cx="36.1"
          cy="17.7"
          rx="1.0"
          ry="1.3"
          transform="rotate(24 36.1 17.7)"
          fill="#FFF1F2"
          opacity="0.8"
        />
      </g>

      {/* Large Main Cat Paw Pad (Play / Pause Symbol Nestled Inside) */}
      <path
        d="M24 20.6C27.2 20.6 29.4 22.6 31.4 24.7C33.8 27.1 35.9 29.7 35.1 33.4C34.4 36.8 31.1 38.8 28.0 38.2C26.4 37.9 25.2 37.3 24 37.3C22.8 37.3 21.6 37.9 20.0 38.2C16.9 38.8 13.6 36.8 12.9 33.4C12.1 29.7 14.2 27.1 16.6 24.7C18.6 22.6 20.8 20.6 24 20.6Z"
        fill={`url(#${mainPadGradId})`}
        stroke="#DB2777"
        strokeOpacity="0.42"
        strokeWidth="0.85"
      />
      {/* Soft Cushion Highlight Along Top Arc of Main Pad */}
      <path
        d="M19.8 23.1C21.2 22.1 22.6 21.8 24 21.8C25.4 21.8 26.8 22.1 28.2 23.1"
        stroke="#FDF2F8"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.62"
      />

      {/* Play Triangle / Pause Bars Nestled Inside Main Paw Pad */}
      {isPlaying ? (
        <g filter={`url(#${shadowId})`}>
          <rect x="20.1" y="25.6" width="2.7" height="9.2" rx="1.35" fill="#FFFFFF" />
          <rect x="25.2" y="25.6" width="2.7" height="9.2" rx="1.35" fill="#FFFFFF" />
        </g>
      ) : (
        <path
          d="M21.4 25.5L28.7 30.2L21.4 34.9V25.5Z"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
          filter={`url(#${shadowId})`}
        />
      )}
    </svg>
  );
});

interface CatPawStepIconProps {
  direction: 'prev' | 'next';
  className?: string;
}

/**
 * Plush pastel pink circular Prev / Next icon matching CatPawPlayIcon.
 */
export const CatPawStepIcon = memo(function CatPawStepIcon({
  direction,
  className = 'w-full h-full',
}: CatPawStepIconProps) {
  const uid = useId().replace(/:/g, '');
  const shellGradId = `step-shell-${uid}`;
  const padGradId = `step-pad-${uid}`;
  const shadowId = `step-shadow-${uid}`;

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`${className} overflow-visible select-none`}
    >
      <defs>
        <radialGradient id={shellGradId} cx="35%" cy="28%" r="74%">
          <stop offset="0%" stopColor="#FFFBFD" />
          <stop offset="65%" stopColor="#FDF2F8" />
          <stop offset="100%" stopColor="#FCE7F3" />
        </radialGradient>
        <linearGradient id={padGradId} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#DB2777" />
        </linearGradient>
        <filter id={shadowId} x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.45" floodColor="#BE185D" floodOpacity="0.22" />
        </filter>
      </defs>

      {/* Soft Cushion Base */}
      <circle cx="18" cy="18" r="16.8" fill={`url(#${shellGradId})`} />
      <path
        d="M8.8 8.6C11.4 5.8 14.6 4.4 18 4.4C21.4 4.4 24.6 5.8 27.2 8.6"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.82"
      />

      {/* Tiny Pastel Toe-Bean Accent Dots Echoing Cat Paw */}
      <circle cx="14.5" cy="7.5" r="1.4" fill="#F9A8D4" opacity="0.85" />
      <circle cx="21.5" cy="7.5" r="1.4" fill="#F9A8D4" opacity="0.85" />

      {/* Plump Rounded Skip Icon */}
      <g filter={`url(#${shadowId})`}>
        {direction === 'prev' ? (
          <>
            <rect
              x="10.2"
              y="12.6"
              width="2.7"
              height="10.8"
              rx="1.35"
              fill={`url(#${padGradId})`}
            />
            <path
              d="M24.2 13.0L14.5 18.0L24.2 23.0V13.0Z"
              fill={`url(#${padGradId})`}
              stroke={`url(#${padGradId})`}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <path
              d="M11.8 13.0L21.5 18.0L11.8 23.0V13.0Z"
              fill={`url(#${padGradId})`}
              stroke={`url(#${padGradId})`}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <rect
              x="23.1"
              y="12.6"
              width="2.7"
              height="10.8"
              rx="1.35"
              fill={`url(#${padGradId})`}
            />
          </>
        )}
      </g>
    </svg>
  );
});

export function PlayButtonStylePreviewIcon({
  styleId = 'cat-paw',
  className = 'w-[22px] h-[22px]',
}: {
  styleId?: PlayButtonStyle;
  className?: string;
}) {
  if (styleId === 'classic') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#0284C7" />
        <path
          d="M9.8 8.2L16.2 12L9.8 15.8V8.2Z"
          fill="#FFFFFF"
          stroke="#FFFFFF"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border border-pink-300/90 shadow-2xs ${className}`}
    >
      <CatPawPlayIcon isPlaying={false} />
    </span>
  );
}
