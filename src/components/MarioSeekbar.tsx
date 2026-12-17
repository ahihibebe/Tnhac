import { memo, useEffect, useId, useRef, useState } from 'react';
import type { SeekbarMarioStyle } from '../types/music';
import { getUiThemePalette, type ResolvedUiColor } from '../utils/themeColors';

interface MarioSeekbarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isEnded: boolean;
  hasTrack: boolean;
  seekbarStyle?: SeekbarMarioStyle;
  uiColor?: ResolvedUiColor;
  isCatPawTheme?: boolean;
  onSeek: (timeSec: number) => void;
}

export const SEEKBAR_MARIO_OPTIONS: Array<{
  id: SeekbarMarioStyle;
  label: string;
}> = [
  { id: 'cat-yarn', label: 'Mèo vờn len' },
  { id: 'star-mario', label: 'Cuộn len' },
  { id: 'ice-mario', label: 'Gấu trúc lăn' },
  { id: 'luigi', label: 'Cô gái đạp xe' },
  { id: 'pixel-mario', label: 'Ốc sên nhạc' },
  { id: 'fire-mario', label: 'Mario Lửa' },
];

export function SeekbarRunnerArtwork({
  styleId = 'pixel-mario',
  isRunning = false,
  isJumpingPause = false,
  isSmashed = false,
  isSeeking = false,
}: {
  styleId?: SeekbarMarioStyle;
  isRunning?: boolean;
  isJumpingPause?: boolean;
  isSmashed?: boolean;
  isSeeking?: boolean;
}) {
  const moving = isRunning || isSeeking;
  const happyPose = isSeeking || isJumpingPause || isSmashed;

  // 1. Mèo con vờn cuộn len (cat-yarn)
  if (styleId === 'cat-yarn') {
    const bodyAnim = isSmashed
      ? 'animate-mario-headbutt'
      : isSeeking
        ? 'animate-cat-pounce-jump'
        : isJumpingPause
          ? 'animate-mario-jump'
          : isRunning
            ? 'animate-mario-run'
            : '';
    const tailAnim = isSeeking
      ? 'animate-cat-tail-wag-fast'
      : isRunning || isJumpingPause
        ? 'animate-cat-tail-wag'
        : '';

    return (
      <g className={bodyAnim}>
        {/* Wagging curved tail */}
        <path
          d="M7.2 16.4C4.2 15.7 3 12.8 4.8 10.6C5.9 9.2 5.1 7.6 3.5 8.1"
          stroke="#FB923C"
          strokeWidth="2.3"
          strokeLinecap="round"
          fill="none"
          className={tailAnim}
        />

        {/* Chubby cream-apricot kitten body */}
        <ellipse
          cx="10.2"
          cy="15.8"
          rx="4.4"
          ry="3.9"
          fill="#FFF7ED"
          stroke="#EA580C"
          strokeWidth="0.95"
        />
        {/* Soft pink belly patch */}
        <ellipse cx="10.8" cy="16.4" rx="2.3" ry="2.2" fill="#FCE7F3" />

        {/* Back & front paws reaching playfully */}
        <ellipse cx="7.9" cy="19.3" rx="1.6" ry="1.15" fill="#FFF7ED" stroke="#EA580C" strokeWidth="0.85" />
        <ellipse cx="13.8" cy="17.8" rx="1.75" ry="1.2" fill="#FFF7ED" stroke="#EA580C" strokeWidth="0.85" />
        <path d="M12.2 14.9L15.7 16.2" stroke="#FFF7ED" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="15.9" cy="16.3" r="1.3" fill="#FFF1F2" stroke="#EA580C" strokeWidth="0.75" />

        {/* Kitten head + ears */}
        <path
          d="M6.4 9.2L7.3 5.3L9.8 7.6H12.4L14.8 5.3L15.8 9.2C16.8 10.4 17 12.2 16.2 13.7C15.3 15.2 13.4 15.9 11.1 15.9C8.8 15.9 6.9 15.2 6 13.7C5.2 12.2 5.4 10.4 6.4 9.2Z"
          fill="#FFF7ED"
          stroke="#EA580C"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        {/* Ear patches */}
        <path d="M7.1 8.6L7.7 6.5L9.2 7.8Z" fill="#F9A8D4" />
        <path d="M15.1 8.6L14.5 6.5L13 7.8Z" fill="#FDBA74" />

        {/* Expressive eyes (^ ^ when touching/jumping, shiny eyes otherwise) */}
        {happyPose ? (
          <>
            <path d="M8.1 11.5Q9 10.3 9.9 11.5" stroke="#0F172A" strokeWidth="1.05" strokeLinecap="round" fill="none" />
            <path d="M12.3 11.5Q13.2 10.3 14.1 11.5" stroke="#0F172A" strokeWidth="1.05" strokeLinecap="round" fill="none" />
          </>
        ) : (
          <>
            <circle cx="9.1" cy="11.2" r="0.95" fill="#0F172A" />
            <circle cx="13.1" cy="11.2" r="0.95" fill="#0F172A" />
            <circle cx="8.8" cy="10.8" r="0.35" fill="#FFFFFF" />
            <circle cx="12.8" cy="10.8" r="0.35" fill="#FFFFFF" />
          </>
        )}
        {/* Rosy cheeks & tiny smile */}
        <ellipse cx="7.4" cy="12.5" rx="0.95" ry="0.55" fill="#F9A8D4" opacity="0.85" />
        <ellipse cx="14.8" cy="12.5" rx="0.95" ry="0.55" fill="#F9A8D4" opacity="0.85" />
        <path d="M10.3 12.9Q11.1 13.8 11.9 12.9" stroke="#EC4899" strokeWidth="0.9" strokeLinecap="round" fill="none" />

        {/* Little pink yarn ball in front */}
        <g className={moving ? 'animate-mini-yarn-spin' : ''}>
          <circle cx="19.6" cy="19.2" r="3.2" fill="#FBCFE8" stroke="#DB2777" strokeWidth="0.95" />
          <path
            d="M17.2 18C18.8 16.9 20.6 16.9 22 18M17.3 20.5C18.9 19.4 20.7 19.4 22.1 20.5"
            stroke="#EC4899"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
          <path
            d="M19.5 16.3C18.4 18.2 18.4 20.2 19.5 22.1"
            stroke="#38BDF8"
            strokeWidth="0.8"
            strokeLinecap="round"
          />
        </g>

        {/* Joy sparkle when touched / seeking */}
        {isSeeking && (
          <path
            d="M11.2 2.2L11.7 3.4L13 3.6L12 4.5L12.3 5.8L11.2 5.1L10.1 5.8L10.4 4.5L9.4 3.6L10.7 3.4Z"
            fill="#F472B6"
          />
        )}
      </g>
    );
  }

  // 2. Cuộn len (star-mario replacement)
  if (styleId === 'star-mario') {
    const outerAnim = isSmashed
      ? 'animate-mario-headbutt'
      : isJumpingPause
        ? 'animate-mario-jump'
        : '';

    return (
      <g className={outerAnim}>
        {/* Trailing yarn thread */}
        <path
          d="M5.4 17.8C3.5 19 2.4 17.8 1.8 19.6"
          stroke="#EC4899"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
        {/* Rotating yarn ball + knitted weave */}
        <g className={moving ? 'animate-yarn-ball-roll' : ''}>
          <circle cx="12" cy="12" r="8.2" fill="#FCE7F3" stroke="#DB2777" strokeWidth="1.2" />
          <path
            d="M5.6 9.3C9 6.7 15 6.7 18.4 9.3M4.7 13.1C9 10.5 15 10.5 19.3 13.1M6.6 16.6C10 14.5 14 14.5 17.4 16.6"
            stroke="#F472B6"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
          <path
            d="M11.6 4.1C8.8 8.3 8.8 15.7 11.6 19.9M15.8 5.2C13.6 9 13.6 15 15.8 18.8"
            stroke="#38BDF8"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
        {/* Kawaii face overlay */}
        <circle cx="9.6" cy="11.6" r="1.05" fill="#0F172A" />
        <circle cx="14.4" cy="11.6" r="1.05" fill="#0F172A" />
        <circle cx="9.25" cy="11.15" r="0.35" fill="#FFFFFF" />
        <circle cx="14.05" cy="11.15" r="0.35" fill="#FFFFFF" />
        <ellipse cx="7.9" cy="13" rx="1.05" ry="0.6" fill="#F9A8D4" opacity="0.85" />
        <ellipse cx="16.1" cy="13" rx="1.05" ry="0.6" fill="#F9A8D4" opacity="0.85" />
        <path d="M10.9 13.4Q12 14.5 13.1 13.4" stroke="#BE185D" strokeWidth="1" strokeLinecap="round" fill="none" />
      </g>
    );
  }

  // 3. Gấu trúc lăn tròn có tay chân chuyển động (ice-mario replacement)
  if (styleId === 'ice-mario') {
    const outerAnim = isSmashed
      ? 'animate-mario-headbutt'
      : isJumpingPause
        ? 'animate-mario-jump'
        : '';
    const limbActive = moving || isJumpingPause;

    return (
      <g className={outerAnim}>
        <g className={moving ? 'animate-panda-roll' : ''}>
          {/* Animated protruding hind legs & pink paw pads */}
          <g className={limbActive ? 'animate-panda-leg-l' : ''}>
            <rect
              x="6.7"
              y="17.2"
              width="3.6"
              height="4.4"
              rx="1.8"
              transform="rotate(14 8.5 19.4)"
              fill="#1E293B"
            />
            <ellipse cx="8.2" cy="20.3" rx="1.1" ry="0.8" fill="#F9A8D4" opacity="0.9" />
          </g>
          <g className={limbActive ? 'animate-panda-leg-r' : ''}>
            <rect
              x="13.7"
              y="17.2"
              width="3.6"
              height="4.4"
              rx="1.8"
              transform="rotate(-14 15.5 19.4)"
              fill="#1E293B"
            />
            <ellipse cx="15.8" cy="20.3" rx="1.1" ry="0.8" fill="#F9A8D4" opacity="0.9" />
          </g>

          {/* Chubby white belly */}
          <ellipse cx="12" cy="15.4" rx="5.7" ry="4.5" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.15" />

          {/* Black panda shoulder band */}
          <path
            d="M6.8 14.3C8.5 15.8 15.5 15.8 17.2 14.3L16.4 12.6H7.6Z"
            fill="#1E293B"
          />

          {/* Animated round front arms / paws */}
          <g className={limbActive ? 'animate-panda-arm-l' : ''}>
            <ellipse cx="5.7" cy="14.7" rx="2.2" ry="1.55" transform="rotate(-28 5.7 14.7)" fill="#1E293B" />
            <circle cx="4.8" cy="14.7" r="0.65" fill="#F9A8D4" opacity="0.75" />
          </g>
          <g className={limbActive ? 'animate-panda-arm-r' : ''}>
            <ellipse cx="18.3" cy="14.7" rx="2.2" ry="1.55" transform="rotate(28 18.3 14.7)" fill="#1E293B" />
            <circle cx="19.2" cy="14.7" r="0.65" fill="#F9A8D4" opacity="0.75" />
          </g>

          {/* Round black ears */}
          <circle cx="7.4" cy="5.3" r="2.25" fill="#1E293B" />
          <circle cx="16.6" cy="5.3" r="2.25" fill="#1E293B" />
          <circle cx="7.5" cy="5.4" r="0.85" fill="#475569" opacity="0.6" />
          <circle cx="16.5" cy="5.4" r="0.85" fill="#475569" opacity="0.6" />

          {/* Round panda head */}
          <ellipse cx="12" cy="9.4" rx="5.6" ry="4.9" fill="#FFFFFF" stroke="#1E293B" strokeWidth="1.15" />

          {/* Iconic panda eye patches + bright eyes */}
          <ellipse cx="9.6" cy="9.1" rx="1.55" ry="1.85" transform="rotate(-14 9.6 9.1)" fill="#1E293B" />
          <ellipse cx="14.4" cy="9.1" rx="1.55" ry="1.85" transform="rotate(14 14.4 9.1)" fill="#1E293B" />
          <circle cx="9.75" cy="8.85" r="0.6" fill="#FFFFFF" />
          <circle cx="14.25" cy="8.85" r="0.6" fill="#FFFFFF" />

          {/* Cute nose, cheeks & smile */}
          <ellipse cx="12" cy="10.7" rx="0.95" ry="0.65" fill="#1E293B" />
          <ellipse cx="8.2" cy="11.1" rx="0.9" ry="0.52" fill="#F9A8D4" opacity="0.85" />
          <ellipse cx="15.8" cy="11.1" rx="0.9" ry="0.52" fill="#F9A8D4" opacity="0.85" />
          <path d="M10.9 11.9Q12 12.7 13.1 11.9" stroke="#1E293B" strokeWidth="0.9" strokeLinecap="round" fill="none" />
        </g>
      </g>
    );
  }

  // 4. Cô gái đạp xe (luigi replacement)
  if (styleId === 'luigi') {
    const bikeAnim = isSmashed
      ? 'animate-mario-headbutt'
      : isJumpingPause
        ? 'animate-mario-jump'
        : moving
          ? 'animate-mario-run'
          : '';
    const wheelAnim = moving ? 'animate-wheel-spin' : '';

    return (
      <g className={bikeAnim}>
        {/* Rear wheel */}
        <g className={wheelAnim}>
          <circle cx="6.2" cy="18.2" r="3.7" fill="#FFFFFF" fillOpacity="0.65" stroke="#0F172A" strokeWidth="1.1" />
          <circle cx="6.2" cy="18.2" r="2.7" stroke="#38BDF8" strokeWidth="0.75" fill="none" />
          <path d="M6.2 15.1V21.3M3.1 18.2H9.3" stroke="#64748B" strokeWidth="0.7" />
          <circle cx="6.2" cy="18.2" r="0.8" fill="#0284C7" />
        </g>

        {/* Front wheel */}
        <g className={wheelAnim}>
          <circle cx="18.2" cy="18.2" r="3.7" fill="#FFFFFF" fillOpacity="0.65" stroke="#0F172A" strokeWidth="1.1" />
          <circle cx="18.2" cy="18.2" r="2.7" stroke="#38BDF8" strokeWidth="0.75" fill="none" />
          <path d="M18.2 15.1V21.3M15.1 18.2H21.3" stroke="#64748B" strokeWidth="0.7" />
          <circle cx="18.2" cy="18.2" r="0.8" fill="#0284C7" />
        </g>

        {/* Pastel mint bicycle frame + handlebar + basket */}
        <path
          d="M6.2 18.2L10.8 18.2L15.4 13.8H9.8L6.2 18.2ZM15.4 13.8L18.2 18.2M15.4 13.8L14.8 11.4H16.8"
          stroke="#14B8A6"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <rect x="16.8" y="12.2" width="2.6" height="2" rx="0.5" fill="#FDE68A" stroke="#D97706" strokeWidth="0.65" />

        {/* Flowing ponytail */}
        <path
          d="M7.5 6.8C5.1 6.5 3.6 8 3 9.9C4.5 9.8 5.8 9.2 7.2 8.2Z"
          fill="#92400E"
        />
        {/* Girl torso & pedaling leg */}
        <path d="M9.6 14L12.6 17.5" stroke="#38BDF8" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="12.6" cy="17.8" r="1.05" fill="#F43F5E" />
        <path
          d="M8.1 10.6C8.1 9.5 9 8.8 10.1 8.8C11.3 8.8 12.1 9.6 12.1 10.8L11.7 13.9H8.3Z"
          fill="#F472B6"
          stroke="#BE185D"
          strokeWidth="0.65"
        />
        {/* Reaching arm to handlebar */}
        <path d="M11.3 10.2L14.7 11.6" stroke="#FFE4C4" strokeWidth="1.7" strokeLinecap="round" />

        {/* Chibi head + pink hat */}
        <circle cx="10.4" cy="6.6" r="2.75" fill="#FFE4C4" stroke="#9A3412" strokeWidth="0.6" />
        <path d="M7.6 5.8C7.8 3.8 9.2 3 10.7 3C12.2 3 13.3 4 13.4 5.8H7.6Z" fill="#EC4899" stroke="#9D174D" strokeWidth="0.6" />
        <rect x="10.4" y="5.1" width="3.7" height="1.05" rx="0.5" fill="#F9A8D4" />
        <circle cx="11.5" cy="6.8" r="0.55" fill="#0F172A" />
        <circle cx="10.7" cy="7.6" r="0.6" fill="#F9A8D4" opacity="0.85" />
      </g>
    );
  }

  // 5. Chú ốc sên đội nốt nhạc (pixel-mario replacement)
  if (styleId === 'pixel-mario') {
    const outerAnim = isSmashed
      ? 'animate-mario-headbutt'
      : isJumpingPause
        ? 'animate-mario-jump'
        : '';

    return (
      <g className={outerAnim}>
        {/* Bobbing Eighth Note perched on top of snail shell */}
        <g className={moving || isJumpingPause ? 'animate-note-bob' : ''}>
          <path
            d="M11.6 8.3V3.1L15.6 4.1V5.8L12.7 5.1V8.3"
            stroke="#DB2777"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="#F472B6"
          />
          <ellipse cx="10.5" cy="8.5" rx="1.85" ry="1.35" transform="rotate(-16 10.5 8.5)" fill="#EC4899" stroke="#9D174D" strokeWidth="0.65" />
        </g>

        {/* Snail gliding body */}
        <g className={moving ? 'animate-snail-glide' : ''}>
          {/* Antennae / Eye stalks */}
          <path d="M18 15.8L19.1 13.1" stroke="#0F766E" strokeWidth="1.05" strokeLinecap="round" />
          <path d="M19.8 16.4L21.3 14.1" stroke="#0F766E" strokeWidth="1.05" strokeLinecap="round" />
          <circle cx="19.2" cy="12.7" r="1.05" fill="#FFFFFF" stroke="#0F766E" strokeWidth="0.7" />
          <circle cx="21.4" cy="13.7" r="1.05" fill="#FFFFFF" stroke="#0F766E" strokeWidth="0.7" />
          <circle cx="19.3" cy="12.7" r="0.45" fill="#0F172A" />
          <circle cx="21.5" cy="13.7" r="0.45" fill="#0F172A" />

          {/* Soft pastel aqua snail foot */}
          <path
            d="M3.2 20.1C3.2 18.6 4.7 17.9 7.5 17.9H16.6C17.4 16.1 18.6 15.5 20.1 16C21.3 16.4 22 17.7 21.7 19.2C21.4 20.5 20 21.2 17.8 21.2H5.6C4 21.2 3.2 20.8 3.2 20.1Z"
            fill="#A7F3D0"
            stroke="#0F766E"
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          {/* Cute cheek & tiny smile */}
          <ellipse cx="19.1" cy="18.7" rx="0.95" ry="0.55" fill="#F9A8D4" opacity="0.85" />
          <path d="M19.7 19.5Q20.4 20 21 19.3" stroke="#0F766E" strokeWidth="0.75" strokeLinecap="round" fill="none" />

          {/* Warm amber/coral spiral shell */}
          <circle cx="10.9" cy="14.9" r="5.3" fill="#FDE68A" stroke="#D97706" strokeWidth="1.15" />
          <path
            d="M11 12.1C12.7 12.1 13.9 13.3 13.9 14.9C13.9 16.7 12.4 18 10.6 18C8.6 18 7.3 16.4 7.5 14.4C7.7 12.4 9.5 11.2 11.4 11.5"
            stroke="#D97706"
            strokeWidth="1.1"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="11.1" cy="14.8" r="1.05" fill="#F59E0B" />
        </g>
      </g>
    );
  }

  // 6. Mario Lửa (fire-mario preserved)
  const marioAnim = isSmashed
    ? 'animate-mario-headbutt'
    : isJumpingPause
      ? 'animate-mario-jump'
      : isRunning
        ? 'animate-mario-run'
        : '';
  const pal = {
    cap: '#FFFFFF',
    capShade: '#E2E8F0',
    badgeText: '#DC2626',
    shirt: '#F8FAFC',
    overalls: '#DC2626',
    overallsDark: '#991B1B',
    button: '#FACC15',
    shoe: '#92400E',
  };
  const showJumpPose = isJumpingPause || isSmashed;

  return (
    <g className={marioAnim}>
      {showJumpPose && (
        <g>
          <rect x="16" y="2.2" width="3" height="8" rx="1.4" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.65" />
          <rect x="15.5" y="1" width="4" height="3.2" rx="1.3" fill="#FFFFFF" stroke="#475569" strokeWidth="0.65" />
        </g>
      )}
      <path
        d="M6.2 7.6C6.2 4.1 8.8 2.3 12.2 2.3C15.5 2.3 17.7 4.2 17.7 7.6H6.2Z"
        fill={pal.cap}
        stroke="#0F172A"
        strokeWidth="0.7"
      />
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
      <circle cx="12.3" cy="4.8" r="1.75" fill="#FFFFFF" stroke={pal.capShade} strokeWidth="0.4" />
      <path
        d="M11.4 5.5V4.2L12.3 5L13.2 4.2V5.5"
        stroke={pal.badgeText}
        strokeWidth="0.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
      <rect x="6.5" y="8.2" width="2.4" height="3.2" rx="0.8" fill="#78350F" />
      <rect x="15.7" y="9.7" width="2.6" height="2.2" rx="1.1" fill="#FB923C" stroke="#0F172A" strokeWidth="0.55" />
      <rect x="13.4" y="8.9" width="1.35" height="2" rx="0.65" fill="#0F172A" />
      <rect x="12.2" y="11.6" width="4.4" height="1.35" rx="0.65" fill="#451A03" />
      {!showJumpPose && (
        <g className={isRunning ? 'animate-mario-arm-back' : ''}>
          <rect x="6.2" y="13.8" width="2.6" height="3.8" rx="1.2" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.55" />
          <circle cx="7.4" cy="17.8" r="1.45" fill="#FFFFFF" stroke="#475569" strokeWidth="0.55" />
        </g>
      )}
      {(isRunning || isJumpingPause) && (
        <g className={isJumpingPause ? 'animate-mario-jump-leg-back' : 'animate-mario-leg-back'}>
          <rect x="10.6" y="18.2" width="2.8" height="3.3" rx="0.9" fill={pal.overallsDark} />
          <rect x="10.2" y="21" width="4" height="2.1" rx="1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.55" />
        </g>
      )}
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
    </g>
  );
}

export function SeekbarRunnerIcon({
  styleId = 'pixel-mario',
  isRunning = false,
  isJumpingPause = false,
  isSmashed = false,
  isSeeking = false,
  size = 26,
}: {
  styleId?: SeekbarMarioStyle;
  isRunning?: boolean;
  isJumpingPause?: boolean;
  isSmashed?: boolean;
  isSeeking?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      shapeRendering="geometricPrecision"
      className="overflow-visible drop-shadow-[0_1px_2px_rgba(15,23,42,0.22)]"
    >
      <SeekbarRunnerArtwork
        styleId={styleId}
        isRunning={isRunning}
        isJumpingPause={isJumpingPause}
        isSmashed={isSmashed}
        isSeeking={isSeeking}
      />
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
  uiColor,
  isCatPawTheme = false,
  onSeek,
}: MarioSeekbarProps) {
  const yarnPatternId = useId();
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [justSeeked, setJustSeeked] = useState(false);
  const seekTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPointerDown) return;
    const clearDown = () => setIsPointerDown(false);
    window.addEventListener('pointerup', clearDown);
    window.addEventListener('pointercancel', clearDown);
    window.addEventListener('touchend', clearDown);
    return () => {
      window.removeEventListener('pointerup', clearDown);
      window.removeEventListener('pointercancel', clearDown);
      window.removeEventListener('touchend', clearDown);
    };
  }, [isPointerDown]);

  useEffect(() => {
    return () => {
      if (seekTimerRef.current !== null) {
        window.clearTimeout(seekTimerRef.current);
      }
    };
  }, []);

  const triggerSeekReaction = () => {
    setJustSeeked(true);
    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current);
    }
    seekTimerRef.current = window.setTimeout(() => {
      setJustSeeked(false);
      seekTimerRef.current = null;
    }, 650);
  };

  const palette = getUiThemePalette(uiColor ?? (isCatPawTheme ? 'pink' : 'sky'));
  const safeMax = duration > 0 ? duration : 100;
  const clampedValue = Math.max(0, Math.min(currentTime, safeMax));
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (clampedValue / duration) * 100)) : 0;

  const isSmashed =
    hasTrack && (isEnded || (duration > 0 && progressPct >= 98.5));
  const isJumpingPause = hasTrack && !isPlaying && !isSmashed;
  const isRunning = hasTrack && isPlaying && !isSmashed;
  const isCatSeeking = isPointerDown || justSeeked;

  // Position runner cleanly along the progress bar up to directly underneath the ? block
  const marioLeftExpr = isSmashed
    ? 'calc(100% - 12px)'
    : `clamp(12px, ${progressPct.toFixed(2)}%, calc(100% - 14px))`;

  const isCatYarnMode = seekbarStyle === 'cat-yarn';

  const trackBgClass =
    seekbarStyle === 'cat-yarn'
      ? 'bg-pink-100/85 border border-pink-200/75'
      : seekbarStyle === 'star-mario'
        ? 'bg-rose-100/80 border border-pink-200/75'
        : seekbarStyle === 'ice-mario'
          ? 'bg-emerald-100/80 border border-emerald-200/75'
          : seekbarStyle === 'luigi'
            ? 'bg-slate-200/90 border border-slate-300/75'
            : seekbarStyle === 'pixel-mario'
              ? 'bg-violet-100/80 border border-violet-200/75'
              : `bg-amber-100/80 border border-amber-300/75 ${palette.seekbarTrack}`;

  const fillGradientClass =
    seekbarStyle === 'cat-yarn'
      ? 'from-pink-300/85 via-pink-400/90 to-rose-400/95'
      : seekbarStyle === 'star-mario'
        ? 'from-sky-300/90 via-pink-300/90 to-pink-400/95'
        : seekbarStyle === 'ice-mario'
          ? 'from-emerald-400 via-green-500 to-emerald-600'
          : seekbarStyle === 'luigi'
            ? 'from-teal-500 via-cyan-500 to-sky-500'
            : seekbarStyle === 'pixel-mario'
              ? 'from-violet-400 via-fuchsia-400 to-pink-400'
              : 'from-amber-400 via-orange-500 to-red-500';

  return (
    <div className="relative flex-1 min-w-0 pt-9 sm:pt-10 pb-1.5 select-none">
      {/* Animated Runner & Character-Matched Goal Stage */}
      <div className="pointer-events-none relative h-0 overflow-visible">
        {/* 100% Goal Ornament adapted to the active character */}
        <div
          className="absolute right-0.5 -top-[40px] z-10 flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative w-[22px] h-[22px]">
            {seekbarStyle === 'ice-mario' ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                className={isSmashed ? 'animate-mario-headbutt' : 'animate-qbox-idle'}
              >
                {/* Bamboo stalk + fresh green leaves */}
                <rect x="9" y="5" width="4" height="15" rx="1.5" fill="#22C55E" stroke="#15803D" strokeWidth="1.2" />
                <path d="M9 10H13M9 15H13" stroke="#DCFCE7" strokeWidth="1.2" />
                <path d="M12.8 7.5C15.5 5 18 5.5 18.8 7.5C16.5 9 14.5 9 12.8 7.5Z" fill="#4ADE80" stroke="#15803D" strokeWidth="1" />
                <path d="M9.2 11.5C6.5 9 4 9.5 3.2 11.5C5.5 13 7.5 13 9.2 11.5Z" fill="#4ADE80" stroke="#15803D" strokeWidth="1" />
              </svg>
            ) : seekbarStyle === 'luigi' ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                className={isSmashed ? 'animate-mario-headbutt' : 'animate-qbox-idle'}
              >
                {/* Checkered Bike Finish Flag */}
                <rect x="4" y="3" width="2.2" height="17" rx="1" fill="#64748B" />
                <circle cx="5.1" cy="2.8" r="1.5" fill="#FACC15" stroke="#CA8A04" strokeWidth="0.8" />
                <path d="M6.2 4H18.2V12.5H6.2V4Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" strokeLinejoin="round" />
                <rect x="6.2" y="4" width="4" height="4.2" fill="#0F172A" />
                <rect x="14.2" y="4" width="4" height="4.2" fill="#0F172A" />
                <rect x="10.2" y="8.2" width="4" height="4.3" fill="#0F172A" />
              </svg>
            ) : seekbarStyle === 'pixel-mario' ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                className={isSmashed ? 'animate-mario-headbutt' : 'animate-qbox-idle'}
              >
                {/* Glowing Beamed Music Note Badge */}
                <circle cx="11" cy="11" r="9.2" fill="#FDF2F8" stroke="#EC4899" strokeWidth="1.4" />
                <path
                  d="M8.5 14.5V7.2L14.5 5.8V13.2"
                  stroke="#BE185D"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <ellipse cx="7.3" cy="14.7" rx="2.1" ry="1.5" transform="rotate(-18 7.3 14.7)" fill="#EC4899" />
                <ellipse cx="13.3" cy="13.4" rx="2.1" ry="1.5" transform="rotate(-18 13.3 13.4)" fill="#EC4899" />
              </svg>
            ) : seekbarStyle === 'cat-yarn' || seekbarStyle === 'star-mario' ? (
              <svg
                width="22"
                height="22"
                viewBox="0 0 22 22"
                fill="none"
                className={isSmashed ? 'animate-mario-headbutt' : 'animate-qbox-idle'}
              >
                {/* Big Cozy Yarn Spool / Heart Knot Target */}
                <circle cx="11" cy="11.5" r="8.6" fill="#FBCFE8" stroke="#DB2777" strokeWidth="1.4" />
                <path
                  d="M4.5 9C8 6.4 14 6.4 17.5 9M3.8 13C8 10.4 14 10.4 18.2 13"
                  stroke="#EC4899"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
                <path
                  d="M11 3.4C8.4 7.6 8.4 15.4 11 19.6"
                  stroke="#38BDF8"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
                <circle cx="16.5" cy="5" r="2.2" fill="#FACC15" stroke="#B45309" strokeWidth="0.9" />
              </svg>
            ) : (
              /* Classic Mario ? Block */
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
            )}

            {/* Celebration burst when reaching 100% */}
            {isSmashed && seekbarStyle === 'fire-mario' && (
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
              isSeeking={isCatSeeking}
              size={26}
            />

            {(isJumpingPause || (isCatYarnMode && isCatSeeking)) && (
              <div className="mx-auto mt-0.5 h-1 w-4 rounded-full bg-slate-900/30 animate-shadow-jump" />
            )}
          </div>
        </div>
      </div>

      {/* Character-Matched Visual Progress Track */}
      <div
        className={`relative h-2.5 w-full rounded-full overflow-hidden shadow-inner ${trackBgClass}`}
      >
        <div
          className={`relative h-full rounded-full bg-gradient-to-r transition-[width] duration-150 ease-linear overflow-hidden ${fillGradientClass}`}
          style={{ width: `${progressPct}%` }}
        >
          <svg className="w-full h-full block" aria-hidden="true">
            <defs>
              {seekbarStyle === 'cat-yarn' && (
                <pattern
                  id={yarnPatternId}
                  width="16"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 5 Q4 1.2 8 5 T16 5"
                    fill="none"
                    stroke="#FFF1F2"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M2 6.4 Q6 2.8 10 6.4 T18 6.4"
                    fill="none"
                    stroke="#BE185D"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                    strokeLinecap="round"
                  />
                </pattern>
              )}

              {seekbarStyle === 'star-mario' && (
                <pattern
                  id={yarnPatternId}
                  width="14"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 3L7 7L14 3M0 7L7 3L14 7"
                    fill="none"
                    stroke="#FFFDF9"
                    strokeOpacity="0.85"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </pattern>
              )}

              {seekbarStyle === 'ice-mario' && (
                <pattern
                  id={yarnPatternId}
                  width="22"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  {/* Fresh green bamboo stalk highlight & bamboo joint rings */}
                  <line x1="0" y1="2.5" x2="22" y2="2.5" stroke="#BBF7D0" strokeOpacity="0.55" strokeWidth="1.3" />
                  <line x1="19.5" y1="0" x2="19.5" y2="10" stroke="#14532D" strokeOpacity="0.55" strokeWidth="1.6" />
                  <line x1="21" y1="0" x2="21" y2="10" stroke="#DCFCE7" strokeOpacity="0.85" strokeWidth="1.1" />
                </pattern>
              )}

              {seekbarStyle === 'luigi' && (
                <pattern
                  id={yarnPatternId}
                  width="18"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  {/* Crisp dashed white bike-lane road centerline */}
                  <rect x="2" y="4.2" width="9" height="1.8" rx="0.9" fill="#FFFFFF" fillOpacity="0.9" />
                </pattern>
              )}

              {seekbarStyle === 'pixel-mario' && (
                <pattern
                  id={yarnPatternId}
                  width="24"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  {/* Subtle musical staff lines & drifting melody dots */}
                  <line x1="0" y1="3.5" x2="24" y2="3.5" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.7" />
                  <line x1="0" y1="6.8" x2="24" y2="6.8" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="0.7" />
                  <circle cx="7" cy="6.2" r="1.4" fill="#FFFDF9" fillOpacity="0.9" />
                  <path d="M8.1 6.2V2.4L10.5 3" stroke="#FFFDF9" strokeWidth="1.1" strokeLinecap="round" fill="none" />
                  <circle cx="19" cy="4.2" r="1.3" fill="#FEF08A" fillOpacity="0.9" />
                </pattern>
              )}

              {seekbarStyle === 'fire-mario' && (
                <pattern
                  id={yarnPatternId}
                  width="16"
                  height="10"
                  patternUnits="userSpaceOnUse"
                >
                  {/* Classic Mario brick mortar pattern */}
                  <line x1="0" y1="5" x2="16" y2="5" stroke="#7C2D12" strokeOpacity="0.35" strokeWidth="1" />
                  <line x1="8" y1="0" x2="8" y2="5" stroke="#7C2D12" strokeOpacity="0.35" strokeWidth="1" />
                  <line x1="15.5" y1="5" x2="15.5" y2="10" stroke="#7C2D12" strokeOpacity="0.35" strokeWidth="1" />
                </pattern>
              )}
            </defs>
            <rect width="100%" height="100%" fill={`url(#${yarnPatternId})`} />
          </svg>
        </div>
      </div>

      {/* Accessible Interactive Range Input Overlay */}
      <input
        type="range"
        aria-label="Thanh tiến trình bài hát"
        min={0}
        max={safeMax}
        step={0.1}
        value={clampedValue}
        onPointerDown={() => setIsPointerDown(true)}
        onPointerUp={() => setIsPointerDown(false)}
        onPointerCancel={() => setIsPointerDown(false)}
        onTouchStart={() => setIsPointerDown(true)}
        onTouchEnd={() => setIsPointerDown(false)}
        onTouchCancel={() => setIsPointerDown(false)}
        onChange={(e) => {
          triggerSeekReaction();
          onSeek(Number(e.target.value));
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-30"
      />
    </div>
  );
});
