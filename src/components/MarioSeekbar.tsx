import { memo } from 'react';

interface MarioSeekbarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isEnded: boolean;
  hasTrack: boolean;
  onSeek: (timeSec: number) => void;
}

export const MarioSeekbar = memo(function MarioSeekbar({
  currentTime,
  duration,
  isPlaying,
  isEnded,
  hasTrack,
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

  // Position Mario cleanly along the progress bar up to directly underneath the ? block
  const marioLeftExpr = isSmashed
    ? 'calc(100% - 12px)'
    : `clamp(12px, ${progressPct.toFixed(2)}%, calc(100% - 14px))`;

  const showJumpPose = isJumpingPause || isSmashed;

  return (
    <div className="relative flex-1 pt-10 pb-1.5 select-none">
      {/* Animated Mario & ? Mystery Block Stage */}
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
              {/* Block outer border */}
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
              {/* Inner highlight & bottom bevel */}
              <path d="M3 3H19V5H3V3Z" fill="#FDE68A" opacity="0.7" />
              <path d="M3 17.5H19V19.5H3V17.5Z" fill="#B45309" opacity="0.55" />
              {/* Corner bolts */}
              <circle cx="4.2" cy="4.2" r="0.9" fill="#92400E" />
              <circle cx="17.8" cy="4.2" r="0.9" fill="#92400E" />
              <circle cx="4.2" cy="17.8" r="0.9" fill="#92400E" />
              <circle cx="17.8" cy="17.8" r="0.9" fill="#92400E" />
              {/* Question Mark (?) */}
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
                {/* Popping Gold Coin */}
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

        {/* Mario Character */}
        <div
          className="absolute -top-[25px] z-20 -translate-x-1/2 transition-[left] duration-150 ease-linear"
          style={{ left: marioLeftExpr }}
          aria-hidden="true"
        >
          <div className="relative">
            <svg
              width="24"
              height="26"
              viewBox="0 0 24 26"
              fill="none"
              className={`${
                isSmashed
                  ? 'animate-mario-headbutt'
                  : isJumpingPause
                    ? 'animate-mario-jump'
                    : isRunning
                      ? 'animate-mario-run'
                      : ''
              } drop-shadow-[0_1px_2px_rgba(15,23,42,0.2)]`}
            >
              {/* Raised jump arm when jumping/headbutting */}
              {showJumpPose ? (
                <>
                  <path
                    d="M15.5 13L18.5 4.5"
                    stroke="#DC2626"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <circle cx="18.8" cy="4" r="1.9" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.6" />
                </>
              ) : null}

              {/* Red Cap */}
              <path d="M6.5 8.5C6.5 5 9 3.2 12.2 3.2C15.5 3.2 17.6 5.2 17.6 8.5H6.5Z" fill="#EF4444" />
              {/* Cap Brim pointing right */}
              <path d="M11 7.2H19.4C19.9 7.2 20.2 8.7 19.2 8.9H11V7.2Z" fill="#DC2626" />
              {/* Cap White Circle */}
              <circle cx="12.5" cy="5.7" r="1.6" fill="#FFFFFF" />
              <path d="M11.8 6.3V5.1L12.5 5.9L13.2 5.1V6.3" stroke="#EF4444" strokeWidth="0.7" strokeLinecap="round" strokeLinejoin="round" />

              {/* Face */}
              <path
                d="M7.5 8.8H16.5V12.5C16.5 13.8 15.4 14.5 13.8 14.5H9.2C8.1 14.5 7.5 13.7 7.5 12.5V8.8Z"
                fill="#FDBA74"
              />
              {/* Brown Hair back */}
              <rect x="6.5" y="8.8" width="2.2" height="3.2" rx="0.8" fill="#78350F" />
              {/* Nose */}
              <circle cx="16.8" cy="11.3" r="1.4" fill="#FB923C" />
              {/* Eye */}
              <rect x="13.5" y="9.6" width="1.3" height="2" rx="0.6" fill="#0F172A" />
              {/* Mustache */}
              <path d="M12.6 12.6H16.8C17.2 12.6 17.2 13.5 16.5 13.6H12.8C12.3 13.6 12.3 12.6 12.6 12.6Z" fill="#451A03" />

              {/* Back Arm (behind torso, swings opposite back leg) */}
              {!showJumpPose && (
                <g className={isRunning ? 'animate-mario-arm-back' : ''}>
                  <path
                    d="M11.6 15.2L9.2 18"
                    stroke="#B91C1C"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                  />
                  <circle cx="8.9" cy="18.3" r="1.5" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.5" />
                </g>
              )}

              {/* Back Leg (behind overalls, darker blue/brown for 3D depth) */}
              {(isRunning || isJumpingPause) && (
                <g className={isJumpingPause ? 'animate-mario-jump-leg-back' : 'animate-mario-leg-back'}>
                  <path d="M12 19.6L11.6 23.6" stroke="#1E40AF" strokeWidth="3.1" strokeLinecap="round" />
                  <ellipse cx="12.6" cy="24.2" rx="2.4" ry="1.25" fill="#451A03" />
                </g>
              )}

              {/* Red Shirt */}
              <rect x="7.5" y="14.4" width="9" height="4.8" rx="1.5" fill="#EF4444" />

              {/* Blue Overalls */}
              <path d="M8 15.5H16V20.8H8V15.5Z" fill="#2563EB" />
              {/* Overall straps & yellow buttons */}
              <rect x="9.2" y="14.4" width="1.5" height="2.4" fill="#2563EB" />
              <rect x="13.6" y="14.4" width="1.5" height="2.4" fill="#2563EB" />
              <circle cx="10" cy="17.2" r="0.85" fill="#FACC15" />
              <circle cx="14.3" cy="17.2" r="0.85" fill="#FACC15" />

              {/* Legs & Brown Shoes */}
              {isJumpingPause ? (
                <g className="animate-mario-jump-leg-front">
                  <path d="M12 19.6L12.5 23.7" stroke="#2563EB" strokeWidth="3.1" strokeLinecap="round" />
                  <ellipse cx="13.6" cy="24.3" rx="2.5" ry="1.3" fill="#78350F" />
                </g>
              ) : isSmashed ? (
                <>
                  {/* Tucked headbutt jump legs */}
                  <rect x="7.8" y="20.4" width="3.2" height="2.8" rx="1" fill="#1D4ED8" />
                  <rect x="13.2" y="20" width="3.2" height="2.5" rx="1" fill="#1D4ED8" />
                  <rect x="6.8" y="22.6" width="4.4" height="2.3" rx="1.1" fill="#78350F" />
                  <rect x="13.2" y="22" width="4.6" height="2.3" rx="1.1" fill="#78350F" />
                </>
              ) : isRunning ? (
                <g className="animate-mario-leg-front">
                  <path d="M12 19.6L12.5 23.7" stroke="#2563EB" strokeWidth="3.1" strokeLinecap="round" />
                  <ellipse cx="13.6" cy="24.3" rx="2.5" ry="1.3" fill="#78350F" />
                </g>
              ) : (
                <>
                  {/* Standing legs */}
                  <rect x="8.6" y="20.6" width="2.8" height="3.2" rx="0.8" fill="#1D4ED8" />
                  <rect x="12.6" y="20.6" width="2.8" height="3.2" rx="0.8" fill="#1D4ED8" />
                  <rect x="8.2" y="23.2" width="3.8" height="2.1" rx="1" fill="#78350F" />
                  <rect x="12.6" y="23.2" width="3.8" height="2.1" rx="1" fill="#78350F" />
                </>
              )}

              {/* Front Arm (in front of torso, swings opposite front leg) */}
              {!showJumpPose ? (
                <g className={isRunning ? 'animate-mario-arm-front' : ''}>
                  <path
                    d={isRunning ? 'M12.2 15.2L15.4 17.5' : 'M14.8 15.5L16.5 18.2'}
                    stroke="#EF4444"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={isRunning ? 15.8 : 16.7}
                    cy={isRunning ? 17.8 : 18.4}
                    r="1.6"
                    fill="#FFFFFF"
                    stroke="#CBD5E1"
                    strokeWidth="0.5"
                  />
                </g>
              ) : (
                <>
                  <path d="M8.5 15.5L6.2 18" stroke="#DC2626" strokeWidth="2.4" strokeLinecap="round" />
                  <circle cx="5.9" cy="18.2" r="1.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.5" />
                </>
              )}
            </svg>

            {/* Ground shadow under jumping Mario when paused */}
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
