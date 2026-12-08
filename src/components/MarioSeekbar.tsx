import { memo } from 'react';
import type { SeekbarMarioStyle } from '../types/music';

interface MarioSeekbarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isEnded: boolean;
  hasTrack: boolean;
  seekbarStyle?: SeekbarMarioStyle;
  onSeek: (timeSec: number) => void;
}

export const SEEKBAR_MARIO_OPTIONS: Array<{
  id: SeekbarMarioStyle;
  label: string;
}> = [
  { id: 'pixel-mario', label: 'Mario Pixel' },
  { id: 'fire-mario', label: 'Mario Lửa' },
  { id: 'ice-mario', label: 'Mario Băng' },
  { id: 'luigi', label: 'Luigi' },
  { id: 'star-mario', label: 'Sao Vàng' },
];

interface PaletteTheme {
  cap: string;
  capShade: string;
  badgeText: string;
  shirt: string;
  overalls: string;
  overallsDark: string;
  button: string;
  shoe: string;
}

const RUNNER_PALETTES: Record<Exclude<SeekbarMarioStyle, 'star-mario'>, PaletteTheme> = {
  'pixel-mario': {
    cap: '#EF4444',
    capShade: '#B91C1C',
    badgeText: '#EF4444',
    shirt: '#EF4444',
    overalls: '#2563EB',
    overallsDark: '#1E40AF',
    button: '#FACC15',
    shoe: '#78350F',
  },
  'fire-mario': {
    cap: '#FFFFFF',
    capShade: '#E2E8F0',
    badgeText: '#DC2626',
    shirt: '#F8FAFC',
    overalls: '#DC2626',
    overallsDark: '#991B1B',
    button: '#FACC15',
    shoe: '#92400E',
  },
  'ice-mario': {
    cap: '#38BDF8',
    capShade: '#0284C7',
    badgeText: '#0284C7',
    shirt: '#E0F2FE',
    overalls: '#0284C7',
    overallsDark: '#0369A1',
    button: '#FFFFFF',
    shoe: '#1E3A8A',
  },
  luigi: {
    cap: '#16A34A',
    capShade: '#15803D',
    badgeText: '#16A34A',
    shirt: '#22C55E',
    overalls: '#1D4ED8',
    overallsDark: '#1E3A8A',
    button: '#FACC15',
    shoe: '#78350F',
  },
};

export function SeekbarRunnerIcon({
  styleId = 'pixel-mario',
  isRunning = false,
  isJumpingPause = false,
  isSmashed = false,
  size = 26,
}: {
  styleId?: SeekbarMarioStyle;
  isRunning?: boolean;
  isJumpingPause?: boolean;
  isSmashed?: boolean;
  size?: number;
}) {
  const animClass = isSmashed
    ? 'animate-mario-headbutt'
    : isJumpingPause
      ? 'animate-mario-jump'
      : isRunning
        ? 'animate-mario-run'
        : '';

  if (styleId === 'star-mario') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`${animClass} drop-shadow-[0_1px_2px_rgba(202,138,4,0.35)]`}
      >
        <path
          d="M12 2.2L14.85 8.15L21.4 9.05L16.62 13.62L17.8 20.12L12 17L6.2 20.12L7.38 13.62L2.6 9.05L9.15 8.15L12 2.2Z"
          fill="#FACC15"
          stroke="#B45309"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M12 4.3L13.7 7.9L17.6 8.45L14.8 11.1L15.45 15L12 13.15"
          fill="#FEF08A"
          opacity="0.65"
        />
        <rect x="9.6" y="10.2" width="1.5" height="3" rx="0.75" fill="#0F172A" />
        <rect x="12.9" y="10.2" width="1.5" height="3" rx="0.75" fill="#0F172A" />
        <circle cx="10.1" cy="10.9" r="0.45" fill="#FFFFFF" />
        <circle cx="13.4" cy="10.9" r="0.45" fill="#FFFFFF" />
      </svg>
    );
  }

  const pal = RUNNER_PALETTES[styleId] ?? RUNNER_PALETTES['pixel-mario'];
  const showJumpPose = isJumpingPause || isSmashed;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      shapeRendering="geometricPrecision"
      className={`${animClass} drop-shadow-[0_1px_2px_rgba(15,23,42,0.22)]`}
    >
      {/* Raised glove punch pose when jumping/headbutting */}
      {showJumpPose && (
        <g>
          <rect x="16" y="2.2" width="3" height="8" rx="1.4" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.65" />
          <rect x="15.5" y="1" width="4" height="3.2" rx="1.3" fill="#FFFFFF" stroke="#475569" strokeWidth="0.65" />
        </g>
      )}

      {/* Pixel/Chibi Mario Cap */}
      <path
        d="M6.2 7.6C6.2 4.1 8.8 2.3 12.2 2.3C15.5 2.3 17.7 4.2 17.7 7.6H6.2Z"
        fill={pal.cap}
        stroke="#0F172A"
        strokeWidth="0.7"
      />
      {/* Cap Visor */}
      <rect
        x="11"
        y="6.2"
        width="8.4"
        height="2.1"
        rx="1"
        fill={pal.capShade}
        stroke="#0F172A"
        strokeWidth="0.65"
      />
      {/* Front White Emblem Circle + M / L */}
      <circle cx="12.3" cy="4.8" r="1.75" fill="#FFFFFF" stroke={pal.capShade} strokeWidth="0.4" />
      {styleId === 'luigi' ? (
        <path
          d="M11.8 4V5.6H13"
          stroke={pal.badgeText}
          strokeWidth="0.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M11.4 5.5V4.2L12.3 5L13.2 4.2V5.5"
          stroke={pal.badgeText}
          strokeWidth="0.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Pixel/Chibi Face */}
      <rect
        x="7"
        y="8.1"
        width="9.8"
        height="5.4"
        rx="2"
        fill="#FDBA74"
        stroke="#0F172A"
        strokeWidth="0.65"
      />
      {/* Sideburn / Hair */}
      <rect x="6.5" y="8.2" width="2.4" height="3.2" rx="0.8" fill="#78350F" />
      {/* Iconic Round Nose */}
      <rect x="15.7" y="9.7" width="2.6" height="2.2" rx="1.1" fill="#FB923C" stroke="#0F172A" strokeWidth="0.55" />
      {/* Eye */}
      <rect x="13.4" y="8.9" width="1.35" height="2" rx="0.65" fill="#0F172A" />
      {/* Mustache */}
      <rect x="12.2" y="11.6" width="4.4" height="1.35" rx="0.65" fill="#451A03" />

      {/* Back Arm */}
      {!showJumpPose && (
        <g className={isRunning ? 'animate-mario-arm-back' : ''}>
          <rect x="6.2" y="13.8" width="2.6" height="3.8" rx="1.2" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.55" />
          <circle cx="7.4" cy="17.8" r="1.45" fill="#FFFFFF" stroke="#475569" strokeWidth="0.55" />
        </g>
      )}

      {/* Back Leg */}
      {(isRunning || isJumpingPause) && (
        <g className={isJumpingPause ? 'animate-mario-jump-leg-back' : 'animate-mario-leg-back'}>
          <rect x="10.6" y="18.2" width="2.8" height="3.3" rx="0.9" fill={pal.overallsDark} />
          <rect x="10.2" y="21" width="4" height="2.1" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </g>
      )}

      {/* Shirt */}
      <rect
        x="7.4"
        y="13.4"
        width="9"
        height="4.6"
        rx="1.5"
        fill={pal.shirt}
        stroke="#0F172A"
        strokeWidth="0.6"
      />

      {/* Overalls Body + Straps + Gold Buttons */}
      <rect
        x="8"
        y="14.5"
        width="7.8"
        height="4.9"
        rx="1.3"
        fill={pal.overalls}
        stroke="#0F172A"
        strokeWidth="0.6"
      />
      <rect x="9" y="13.4" width="1.5" height="2.4" fill={pal.overalls} />
      <rect x="13.3" y="13.4" width="1.5" height="2.4" fill={pal.overalls} />
      <circle cx="9.8" cy="16.1" r="0.85" fill={pal.button} />
      <circle cx="14" cy="16.1" r="0.85" fill={pal.button} />

      {/* Legs & Shoes */}
      {isJumpingPause ? (
        <g className="animate-mario-jump-leg-front">
          <rect x="11.2" y="18.5" width="3" height="3.3" rx="0.9" fill={pal.overalls} />
          <rect x="11" y="21.2" width="4.4" height="2.2" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </g>
      ) : isSmashed ? (
        <>
          <rect x="7.8" y="19" width="3.1" height="2.6" rx="0.9" fill={pal.overallsDark} />
          <rect x="13" y="18.6" width="3.1" height="2.5" rx="0.9" fill={pal.overalls} />
          <rect x="6.8" y="21.1" width="4.2" height="2.1" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
          <rect x="13" y="20.7" width="4.4" height="2.1" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </>
      ) : isRunning ? (
        <g className="animate-mario-leg-front">
          <rect x="11.2" y="18.5" width="3" height="3.3" rx="0.9" fill={pal.overalls} />
          <rect x="11" y="21.2" width="4.4" height="2.2" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </g>
      ) : (
        <>
          <rect x="8.4" y="19" width="2.8" height="2.9" rx="0.8" fill={pal.overallsDark} />
          <rect x="12.6" y="19" width="2.8" height="2.9" rx="0.8" fill={pal.overalls} />
          <rect x="7.8" y="21.4" width="3.9" height="2" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
          <rect x="12.5" y="21.4" width="3.9" height="2" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </>
      )}

      {/* Front Arm + White Glove */}
      {!showJumpPose ? (
        <g className={isRunning ? 'animate-mario-arm-front' : ''}>
          <rect
            x="14.2"
            y="14"
            width="2.7"
            height="3.8"
            rx="1.2"
            fill={pal.shirt}
            stroke="#0F172A"
            strokeWidth="0.55"
          />
          <circle cx="15.8" cy="17.8" r="1.55" fill="#FFFFFF" stroke="#475569" strokeWidth="0.55" />
        </g>
      ) : (
        <g>
          <rect x="5.4" y="14.2" width="2.5" height="3.5" rx="1.1" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.55" />
          <circle cx="6.2" cy="17.8" r="1.45" fill="#FFFFFF" stroke="#475569" strokeWidth="0.55" />
        </g>
      )}
    </svg>
  );
}

export const MarioSeekbar = memo(function MarioSeekbar({
  currentTime,
  duration,
  isPlaying,
  isEnded,
  hasTrack,
  seekbarStyle = 'pixel-mario',
  onSeek,
}: MarioSeekbarProps) {
  const safeMax = duration > 0 ? duration : 100;
  const clampedValue = Math.max(0, Math.min(currentTime, safeMax));
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (clampedValue / duration) * 100)) : 0;

  const isSmashed =
    hasTrack && (isEnded || (duration > 0 && progressPct >= 98.5));
  const isJumpingPause = hasTrack && !isPlaying && !isSmashed;
  const isRunning = hasTrack && isPlaying && !isSmashed;

  // Position runner cleanly along the progress bar up to directly underneath the ? block
  const marioLeftExpr = isSmashed
    ? 'calc(100% - 12px)'
    : `clamp(12px, ${progressPct.toFixed(2)}%, calc(100% - 14px))`;

  return (
    <div className="relative flex-1 pt-10 pb-1.5 select-none">
      {/* Animated Runner & ? Mystery Block Stage */}
      <div className="pointer-events-none relative h-0 overflow-visible">
        {/* ? Mystery Block at the 100% end */}
        <div
          className="absolute right-0.5 -top-[40px] z-10 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative w-[22px] h-[22px]">
            {/* Intact ? Block (animates & shatters when smashed) */}
            <svg
              width="22"
              height="22"
              viewBox="0 0 22 22"
              fill="none"
              className={isSmashed ? 'animate-qbox-smash' : 'animate-qbox-idle'}
            >
              <rect
                x="1"
                y="1"
                width="20"
                height="20"
                rx="3"
                fill="#F59E0B"
                stroke="#92400E"
                strokeWidth="1.6"
              />
              <path d="M3 3H19V5H3V3Z" fill="#FDE68A" opacity="0.7" />
              <path d="M3 17.5H19V19.5H3V17.5Z" fill="#B45309" opacity="0.55" />
              <circle cx="4.2" cy="4.2" r="0.9" fill="#92400E" />
              <circle cx="17.8" cy="4.2" r="0.9" fill="#92400E" />
              <circle cx="4.2" cy="17.8" r="0.9" fill="#92400E" />
              <circle cx="17.8" cy="17.8" r="0.9" fill="#92400E" />
              <path
                d="M8.5 8.2C8.5 6.8 9.6 6 11.1 6C12.7 6 13.7 6.8 13.7 8.1C13.7 9.1 13.1 9.8 12.1 10.3C11.4 10.7 11.1 11.1 11.1 12V12.5"
                stroke="#FFFBEB"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <circle cx="11.1" cy="15.3" r="1.25" fill="#FFFBEB" />
            </svg>

            {/* Shattering Block Shards + Popping Coin when song ends */}
            {isSmashed && (
              <>
                <span className="absolute top-0 left-0 w-2.5 h-2.5 rounded-[2px] bg-amber-500 border border-amber-900 animate-shard-tl" />
                <span className="absolute top-0 right-0 w-2.5 h-2.5 rounded-[2px] bg-amber-400 border border-amber-900 animate-shard-tr" />
                <span className="absolute bottom-0 left-0 w-2.5 h-2.5 rounded-[2px] bg-amber-600 border border-amber-900 animate-shard-bl" />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-[2px] bg-amber-500 border border-amber-900 animate-shard-br" />
                <svg
                  width="12"
                  height="14"
                  viewBox="0 0 12 14"
                  fill="none"
                  className="absolute left-1/2 -translate-x-1/2 -top-1 animate-coin-pop"
                >
                  <ellipse
                    cx="6"
                    cy="7"
                    rx="4.6"
                    ry="5.8"
                    fill="#FACC15"
                    stroke="#B45309"
                    strokeWidth="1.2"
                  />
                  <rect x="5.1" y="3.8" width="1.8" height="6.4" rx="0.8" fill="#FEF08A" />
                </svg>
              </>
            )}
          </div>
        </div>

        {/* Runner Character */}
        <div
          className="absolute -top-[26px] z-20 -translate-x-1/2 transition-[left] duration-150 ease-linear"
          style={{ left: marioLeftExpr }}
          aria-hidden="true"
        >
          <div className="relative">
            <SeekbarRunnerIcon
              styleId={seekbarStyle}
              isRunning={isRunning}
              isJumpingPause={isJumpingPause}
              isSmashed={isSmashed}
              size={26}
            />

            {isJumpingPause && (
              <div className="mx-auto mt-0.5 h-1 w-4 rounded-full bg-slate-900/30 animate-shadow-jump" />
            )}
          </div>
        </div>
      </div>

      {/* Visual Progress Track */}
      <div className="relative h-2 w-full rounded-full bg-slate-200/90 overflow-hidden shadow-inner">
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-400 via-sky-500 to-sky-600 transition-[width] duration-150 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Accessible Interactive Range Input Overlay */}
      <input
        type="range"
        aria-label="Thanh tiến trình bài hát"
        min={0}
        max={safeMax}
        step={0.1}
        value={clampedValue}
        onChange={(e) => onSeek(Number(e.target.value))}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-30"
      />
    </div>
  );
});
