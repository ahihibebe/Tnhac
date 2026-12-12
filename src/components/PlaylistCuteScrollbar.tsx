import { memo, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { PlaylistScrollbarStyle, SeekbarMarioStyle } from '../types/music';

export const PLAYLIST_SCROLLBAR_OPTIONS: Array<{
  id: PlaylistScrollbarStyle;
  label: string;
}> = [
  { id: 'cute-cat', label: 'Mèo đu dây' },
  { id: 'yarn-roll', label: 'Cuộn len' },
  { id: 'cat-paw', label: 'Chân mèo' },
  { id: 'music-cloud', label: 'Mây nhạc' },
  { id: 'mario', label: 'Mario' },
];

export function PlaylistScrollbarIcon({
  styleId = 'cute-cat',
  size = 20,
}: {
  styleId?: PlaylistScrollbarStyle;
  size?: number;
}) {
  if (styleId === 'yarn-roll') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.2" fill="#FBCFE8" stroke="#DB2777" strokeWidth="1.3" />
        <path
          d="M5.8 9.2C9.2 6.8 14.8 6.8 18.2 9.2M5 13C9 10.6 15 10.6 19 13M6.5 16.5C10 14.5 14 14.5 17.5 16.5"
          stroke="#EC4899"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M12 4.2C9.5 8 9.5 16 12 19.8"
          stroke="#38BDF8"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle cx="9.6" cy="11.2" r="1" fill="#0F172A" />
        <circle cx="14.4" cy="11.2" r="1" fill="#0F172A" />
      </svg>
    );
  }
  if (styleId === 'cat-paw') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <ellipse cx="12" cy="15" rx="5.2" ry="4" fill="#F472B6" stroke="#BE185D" strokeWidth="1.1" />
        <ellipse cx="6.2" cy="9.8" rx="1.9" ry="2.4" fill="#F9A8D4" stroke="#BE185D" strokeWidth="1.1" />
        <ellipse cx="10.2" cy="6.8" rx="1.9" ry="2.5" fill="#F9A8D4" stroke="#BE185D" strokeWidth="1.1" />
        <ellipse cx="14.4" cy="6.8" rx="1.9" ry="2.5" fill="#F9A8D4" stroke="#BE185D" strokeWidth="1.1" />
        <ellipse cx="18" cy="10" rx="1.9" ry="2.4" fill="#F9A8D4" stroke="#BE185D" strokeWidth="1.1" />
      </svg>
    );
  }
  if (styleId === 'music-cloud') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6.8 17.5H17.4C19.4 17.5 21 15.9 21 13.9C21 12.1 19.7 10.6 17.9 10.3C17.4 7.7 15.1 5.8 12.4 5.8C9.6 5.8 7.3 7.8 6.8 10.5C4.8 10.8 3.2 12.4 3.2 14.4C3.2 16.1 4.8 17.5 6.8 17.5Z"
          fill="#E0F2FE"
          stroke="#0284C7"
          strokeWidth="1.3"
        />
        <circle cx="10" cy="13" r="0.9" fill="#0F172A" />
        <circle cx="14.2" cy="13" r="0.9" fill="#0F172A" />
        <circle cx="8.6" cy="14.3" r="1.1" fill="#F472B6" opacity="0.65" />
        <circle cx="15.6" cy="14.3" r="1.1" fill="#F472B6" opacity="0.65" />
      </svg>
    );
  }
  if (styleId === 'mario') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="17" y="4" width="2.2" height="17" rx="1" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.8" />
        <path d="M17 5L7 8.5L17 12.5Z" fill="#22C55E" stroke="#15803D" strokeWidth="1" />
        <circle cx="18.1" cy="3.5" r="2.2" fill="#FACC15" stroke="#B45309" strokeWidth="0.9" />
      </svg>
    );
  }
  // cute-cat
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6.2 9L7.6 4.5L10.8 7.4H13.2L16.4 4.5L17.8 9C19.1 10.4 19.6 12.5 19.2 14.7C18.7 17.6 15.8 19.5 12 19.5C8.2 19.5 5.3 17.6 4.8 14.7C4.4 12.5 4.9 10.4 6.2 9Z"
        fill="#FFF7ED"
        stroke="#F472B6"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M7.5 8.2L8.3 5.9L10.1 7.6Z" fill="#F9A8D4" />
      <path d="M16.5 8.2L15.7 5.9L13.9 7.6Z" fill="#F9A8D4" />
      <circle cx="9.6" cy="12.6" r="1.05" fill="#0F172A" />
      <circle cx="14.4" cy="12.6" r="1.05" fill="#0F172A" />
      <ellipse cx="8" cy="14.1" rx="1.2" ry="0.7" fill="#F9A8D4" />
      <ellipse cx="16" cy="14.1" rx="1.2" ry="0.7" fill="#F9A8D4" />
      <path d="M11 14.2Q12 15.2 13 14.2" stroke="#EC4899" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

interface PlaylistCuteScrollbarProps {
  styleId: PlaylistScrollbarStyle;
  marioStyle?: SeekbarMarioStyle;
  canScroll: boolean;
  isDragging: boolean;
  showBubble: boolean;
  edgeBonk: 'none' | 'top' | 'bottom';
  totalCount: number;
  ropeStartY: number;
  minRopeLen: number;
  thumbHeight: number;
  topThumbY: number;
  railRef: RefObject<HTMLDivElement | null>;
  railThumbElRef: RefObject<HTMLDivElement | null>;
  railRopeWrapElRef: RefObject<HTMLDivElement | null>;
  railSwingElRef: RefObject<SVGSVGElement | null>;
  railSquashElRef: RefObject<HTMLDivElement | null>;
  railYarnSpinElRef: RefObject<SVGGElement | null>;
  railCatTailElRef: RefObject<SVGPathElement | null>;
  railTrailWrapElRef: RefObject<HTMLDivElement | null>;
  railTrailElsRef: RefObject<Array<HTMLDivElement | null>>;
  railBubbleLetterElRef: RefObject<HTMLSpanElement | null>;
  railBadgeTextElRef: RefObject<HTMLSpanElement | null>;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => void;
}

export const PlaylistCuteScrollbar = memo(function PlaylistCuteScrollbar({
  styleId,
  marioStyle = 'pixel-mario',
  canScroll,
  isDragging,
  showBubble,
  edgeBonk,
  totalCount,
  ropeStartY,
  minRopeLen,
  thumbHeight,
  topThumbY,
  railRef,
  railThumbElRef,
  railRopeWrapElRef,
  railSwingElRef,
  railSquashElRef,
  railYarnSpinElRef,
  railCatTailElRef,
  railTrailWrapElRef,
  railTrailElsRef,
  railBubbleLetterElRef,
  railBadgeTextElRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: PlaylistCuteScrollbarProps) {
  const isBonked = edgeBonk !== 'none';
  const showLetterBubble = (isDragging || showBubble) && totalCount > 0;

  const trackLineClass =
    styleId === 'cute-cat'
      ? 'bg-gradient-to-b from-pink-200/80 via-rose-100/70 to-pink-200/80 border-x border-pink-300/45'
      : styleId === 'yarn-roll'
        ? 'bg-gradient-to-b from-sky-200/75 via-pink-100/70 to-amber-100/75 border-x border-sky-300/45'
        : styleId === 'cat-paw'
          ? 'bg-gradient-to-b from-rose-200/70 via-pink-100/60 to-rose-200/70 border-x border-rose-300/40'
          : styleId === 'music-cloud'
            ? 'bg-gradient-to-b from-sky-200/75 via-indigo-100/60 to-sky-200/75 border-x border-sky-300/45'
            : 'bg-gradient-to-r from-slate-300 via-white to-slate-400 border-x border-slate-400/50';

  const activeCordColor =
    styleId === 'cute-cat'
      ? isDragging
        ? '#EC4899'
        : '#F472B6'
      : styleId === 'yarn-roll'
        ? isDragging
          ? '#0284C7'
          : '#38BDF8'
        : styleId === 'cat-paw'
          ? isDragging
            ? '#E11D48'
            : '#FB7185'
          : styleId === 'music-cloud'
            ? isDragging
              ? '#0EA5E9'
              : '#7DD3FC'
            : isDragging
              ? '#0284C7'
              : '#38BDF8';

  const thumbGlowStyle =
    isDragging && styleId !== 'mario'
      ? styleId === 'music-cloud'
        ? '0 0 14px 4px rgba(125, 211, 252, 0.58)'
        : styleId === 'yarn-roll'
          ? '0 0 14px 4px rgba(244, 114, 182, 0.45)'
          : '0 0 14px 4px rgba(244, 114, 182, 0.52)'
      : undefined;

  return (
    <div
      ref={railRef}
      data-no-tab-swipe="true"
      role="scrollbar"
      aria-label="Thanh cuộn danh sách nhạc dễ thương"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={Math.max(1, totalCount)}
      aria-valuenow={1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      className={`absolute top-0 right-0 bottom-0 z-20 w-8 select-none touch-none ${
        canScroll ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
    >
      {/* Full Vertical Track Line / Yarn Cord */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-[20px] top-[24px] bottom-2.5 w-[3px] rounded-full ${trackLineClass}`}
      />

      {/* Decorative Bottom Cushion / Base */}
      {styleId === 'mario' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[15px] bottom-1 w-[13px] h-[6px] rounded-[2px] bg-amber-600 border border-amber-900 shadow-2xs"
        />
      ) : (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-[16px] bottom-1 w-[11px] h-[7px] rounded-full shadow-2xs ${
            styleId === 'music-cloud'
              ? 'bg-sky-200 border border-sky-400/70'
              : 'bg-pink-200 border border-pink-400/70'
          }`}
        />
      )}

      {/* Top Anchor Ornament */}
      {styleId === 'mario' ? (
        <svg
          aria-hidden="true"
          width="32"
          height="26"
          viewBox="0 0 32 26"
          fill="none"
          className="pointer-events-none absolute top-0.5 right-0 drop-shadow-[0_1px_1px_rgba(15,23,42,0.18)]"
        >
          <rect
            x="20"
            y="7.5"
            width="3"
            height="18.5"
            rx="1"
            fill="#CBD5E1"
            stroke="#64748B"
            strokeWidth="0.6"
          />
          <path
            d={isDragging ? 'M20 8.5L4.5 12.6L20 18.5Z' : 'M20 8.5L5.5 13.5L20 18.8Z'}
            fill={isDragging ? '#16A34A' : '#22C55E'}
            stroke="#15803D"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle cx="14.5" cy="13.6" r="1.8" fill="#FEF08A" />
          <circle cx="21.5" cy="5" r="3.4" fill="#FACC15" stroke="#B45309" strokeWidth="1" />
          <circle cx="20.4" cy="3.9" r="1" fill="#FEF9C3" />
        </svg>
      ) : styleId === 'yarn-roll' ? (
        <svg
          aria-hidden="true"
          width="32"
          height="26"
          viewBox="0 0 32 26"
          fill="none"
          className="pointer-events-none absolute top-0.5 right-0"
        >
          <rect x="16" y="4" width="11" height="4.5" rx="2.2" fill="#FDE68A" stroke="#D97706" strokeWidth="0.9" />
          <rect x="19.8" y="8.5" width="3.4" height="17" rx="1.2" fill="#BAE6FD" stroke="#38BDF8" strokeWidth="0.7" />
          <circle cx="21.5" cy="6.2" r="1.3" fill="#FFFFFF" opacity="0.85" />
        </svg>
      ) : styleId === 'music-cloud' ? (
        <svg
          aria-hidden="true"
          width="32"
          height="26"
          viewBox="0 0 32 26"
          fill="none"
          className="pointer-events-none absolute top-0.5 right-0"
        >
          <path
            d="M21.5 2.5L22.5 5L25 6L22.5 7L21.5 9.5L20.5 7L18 6L20.5 5L21.5 2.5Z"
            fill="#FDE047"
            stroke="#EAB308"
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="9" r="1.4" fill="#BAE6FD" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          width="32"
          height="26"
          viewBox="0 0 32 26"
          fill="none"
          className="pointer-events-none absolute top-0.5 right-0"
        >
          {/* Little Golden Cat Bell + Pink Bow Anchor */}
          <circle cx="21.5" cy="8.5" r="4.3" fill="#FDE047" stroke="#CA8A04" strokeWidth="1" />
          <path d="M18.6 9.2H24.4" stroke="#CA8A04" strokeWidth="0.9" />
          <circle cx="21.5" cy="10.4" r="1.1" fill="#A16207" />
          <path d="M21.5 4.2L18 2.5V5.8L21.5 4.2Z" fill="#F472B6" stroke="#DB2777" strokeWidth="0.7" />
          <path d="M21.5 4.2L25 2.5V5.8L21.5 4.2Z" fill="#F472B6" stroke="#DB2777" strokeWidth="0.7" />
        </svg>
      )}

      {/* Dynamic Active Cord Highlight from Top Anchor to Thumb */}
      <div
        ref={railRopeWrapElRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-[18.5px] overflow-hidden"
        style={{
          top: `${ropeStartY}px`,
          width: '6px',
          height: `${minRopeLen + 3}px`,
        }}
      >
        <svg width="6" height="100%" className="block">
          <line
            x1="3"
            y1="0"
            x2="3"
            y2="100%"
            stroke={activeCordColor}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line
            x1="3"
            y1="1"
            x2="3"
            y2="100%"
            stroke="#ffffff"
            strokeOpacity="0.72"
            strokeWidth="1"
            strokeDasharray="2.5 3"
          />
        </svg>
      </div>

      {/* Motion Trail Layer (Paw Prints / Floating Music Notes / Soft Glow Particles) */}
      <div
        ref={railTrailWrapElRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            ref={(el) => {
              if (railTrailElsRef.current) {
                railTrailElsRef.current[idx] = el;
              }
            }}
            className="absolute right-1 w-6 h-6 flex items-center justify-center opacity-0 transition-opacity duration-200 will-change-transform"
            style={{ transform: 'translate3d(0, -40px, 0)' }}
          >
            {styleId === 'cat-paw' ? (
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                <ellipse cx="10" cy="12.5" rx="4.2" ry="3.2" fill="#F472B6" />
                <circle cx="5.2" cy="8.2" r="1.5" fill="#F9A8D4" />
                <circle cx="8.4" cy="5.8" r="1.5" fill="#F9A8D4" />
                <circle cx="11.8" cy="5.8" r="1.5" fill="#F9A8D4" />
                <circle cx="14.8" cy="8.2" r="1.5" fill="#F9A8D4" />
              </svg>
            ) : styleId === 'music-cloud' ? (
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                {idx === 1 ? (
                  <path
                    d="M10 3L11.3 7.1L15.5 8.4L11.3 9.7L10 13.8L8.7 9.7L4.5 8.4L8.7 7.1L10 3Z"
                    fill="#FACC15"
                  />
                ) : (
                  <path
                    d="M12.5 4V13.2A2.6 2.6 0 1 1 10.7 10.7V6.3L16 5V11.8A2.4 2.4 0 1 1 14.3 9.5V4H12.5Z"
                    fill={idx === 0 ? '#38BDF8' : '#F472B6'}
                  />
                )}
              </svg>
            ) : (
              <div
                className={`w-2.5 h-2.5 rounded-full ${
                  styleId === 'yarn-roll'
                    ? 'bg-sky-300/70'
                    : styleId === 'mario'
                      ? 'bg-amber-300/65'
                      : 'bg-pink-300/75'
                }`}
              />
            )}
          </div>
        ))}
      </div>

      {/* Draggable Cute Thumb */}
      <div
        ref={railThumbElRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 will-change-transform"
        style={{
          transform: `translate3d(0, ${topThumbY}px, 0)`,
          width: '32px',
          height: `${thumbHeight}px`,
        }}
      >
        {/* Cat-Ear / Cloud / Cozy Letter & Track Counter Bubble */}
        <div
          className={`absolute right-full mr-2 top-1/2 -translate-y-1/2 transition-all duration-150 origin-right ${
            showLetterBubble
              ? 'opacity-100 scale-100 translate-x-0'
              : 'opacity-0 scale-75 translate-x-2 pointer-events-none'
          }`}
        >
          {styleId === 'music-cloud' ? (
            <div className="relative flex items-center gap-1.5 rounded-2xl border border-sky-300 bg-gradient-to-br from-white via-sky-50 to-indigo-50 px-2.5 py-1 shadow-md">
              <span className="pointer-events-none absolute -top-2 left-2 w-3.5 h-2.5 rounded-full bg-white border-t border-l border-sky-300" />
              <span className="pointer-events-none absolute -top-2.5 left-5 w-4 h-3 rounded-full bg-white border-t border-sky-300" />
              <span
                ref={railBubbleLetterElRef}
                className="relative z-10 text-sm font-black text-sky-700 leading-none"
              >
                ♪
              </span>
              <span
                ref={railBadgeTextElRef}
                className="relative z-10 text-[10px] font-mono font-bold text-slate-600 whitespace-nowrap tabular-nums"
              >
                1/{totalCount}
              </span>
            </div>
          ) : styleId === 'mario' ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white/95 px-2 py-0.5 shadow-sm">
              <span
                ref={railBubbleLetterElRef}
                className="text-xs font-extrabold text-sky-700 leading-none"
              >
                #
              </span>
              <span
                ref={railBadgeTextElRef}
                className="text-[11px] font-mono font-bold text-sky-700 whitespace-nowrap tabular-nums"
              >
                1/{totalCount}
              </span>
            </div>
          ) : (
            <div className="relative flex items-center gap-1.5 rounded-2xl border border-pink-300/90 bg-gradient-to-br from-rose-50 via-amber-50/95 to-pink-50 px-2.5 py-1 shadow-md">
              {/* Cute Cat Ears Perched on Top of Letter Bubble */}
              <svg
                width="26"
                height="9"
                viewBox="0 0 26 9"
                fill="none"
                className="pointer-events-none absolute -top-[8px] left-2.5"
              >
                <path
                  d="M2 8.5L5.2 1L9.5 8.5Z"
                  fill="#FFF1F2"
                  stroke="#F472B6"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <path d="M4.2 7.8L5.4 3.4L7.4 7.8Z" fill="#F9A8D4" />
                <path
                  d="M16.5 8.5L20.8 1L24 8.5Z"
                  fill="#FFF1F2"
                  stroke="#F472B6"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <path d="M18.6 7.8L20.6 3.4L21.8 7.8Z" fill="#F9A8D4" />
              </svg>
              <span
                ref={railBubbleLetterElRef}
                className="text-sm font-black text-rose-600 leading-none"
              >
                ♪
              </span>
              <span
                ref={railBadgeTextElRef}
                className="text-[10px] font-mono font-bold text-rose-700/85 whitespace-nowrap tabular-nums"
              >
                1/{totalCount}
              </span>
            </div>
          )}
        </div>

        {/* Squash & Stretch + Glow Wrapper */}
        <div
          ref={railSquashElRef}
          className="w-8 h-full flex items-center justify-center rounded-full transition-transform duration-150 ease-out"
          style={{
            transformOrigin: '21px 22px',
            boxShadow: thumbGlowStyle,
          }}
        >
          {styleId === 'cute-cat' && (
            <svg
              ref={railSwingElRef}
              width="32"
              height="44"
              viewBox="0 0 32 44"
              fill="none"
              style={{ transformOrigin: '21px 8px' }}
              className="transition-transform duration-150 ease-out drop-shadow-[0_2px_5px_rgba(236,72,153,0.28)]"
            >
              {/* Wagging Curved Cat Tail */}
              <path
                ref={railCatTailElRef}
                d="M11 31C6 31 4.2 26.5 6.8 23.8C8.4 22.1 7.2 19.5 5.2 20"
                stroke="#FDBA74"
                strokeWidth="3.2"
                strokeLinecap="round"
                style={{ transformOrigin: '11px 31px' }}
              />
              {/* Chubby Cream Kitten Body */}
              <ellipse
                cx="14.6"
                cy="27.2"
                rx="6.2"
                ry="7.4"
                fill="#FFF7ED"
                stroke="#F472B6"
                strokeWidth="1.15"
              />
              {/* Little Belly Patch */}
              <ellipse cx="15.2" cy="28" rx="3.4" ry="4.4" fill="#FCE7F3" />
              {/* Back Paw */}
              <ellipse cx="12.5" cy="34.2" rx="2.4" ry="1.6" fill="#FFF7ED" stroke="#F472B6" strokeWidth="1" />
              {/* Kitten Head */}
              <path
                d="M8.5 16.5L9.8 11.2L13.2 14.5H16L19.4 11.2L20.7 16.5C22.2 18 22.7 20.5 22 22.8C21.1 25.3 18.2 26.5 14.6 26.5C11 26.5 8.1 25.3 7.2 22.8C6.5 20.5 7 18 8.5 16.5Z"
                fill="#FFF7ED"
                stroke="#F472B6"
                strokeWidth="1.15"
                strokeLinejoin="round"
              />
              {/* Calico Ear Patches */}
              <path d="M9.6 15.6L10.5 12.6L12.6 14.6Z" fill="#F9A8D4" />
              <path d="M19.6 15.6L18.7 12.6L16.6 14.6Z" fill="#FDBA74" />
              {/* Paws Clinging Onto Yarn Cord (x=21) */}
              <path d="M18.2 19.8L21.5 17.5" stroke="#FFF7ED" strokeWidth="3.2" strokeLinecap="round" />
              <circle cx="21.5" cy="17.2" r="2.2" fill="#FFF1F2" stroke="#F472B6" strokeWidth="0.95" />
              <circle cx="21.5" cy="24.2" r="2.1" fill="#FFF1F2" stroke="#F472B6" strokeWidth="0.95" />
              {/* Cute Eyes (>< Bonk Expression When Hitting Top/Bottom) */}
              {isBonked ? (
                <>
                  <path d="M10.4 19.1L12.4 20.2L10.4 21.3" stroke="#1E293B" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M18.8 19.1L16.8 20.2L18.8 21.3" stroke="#1E293B" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="14.6" cy="22.1" r="1.05" fill="#F43F5E" />
                </>
              ) : (
                <>
                  <circle cx="11.6" cy="20" r="1.25" fill="#0F172A" />
                  <circle cx="17.6" cy="20" r="1.25" fill="#0F172A" />
                  <circle cx="11.2" cy="19.5" r="0.45" fill="#FFFFFF" />
                  <circle cx="17.2" cy="19.5" r="0.45" fill="#FFFFFF" />
                  <path d="M13.3 21.8Q14.6 23 15.9 21.8" stroke="#EC4899" strokeWidth="1.05" strokeLinecap="round" />
                </>
              )}
              {/* Rosy Blush Cheeks */}
              <ellipse cx="9.6" cy="21.6" rx="1.4" ry="0.85" fill="#F9A8D4" opacity="0.85" />
              <ellipse cx="19.6" cy="21.6" rx="1.4" ry="0.85" fill="#F9A8D4" opacity="0.85" />
              {isBonked && (
                <path d="M14.6 6.2L15.4 8.2L17.4 8.5L15.8 9.8L16.2 11.8L14.6 10.8L13 11.8L13.4 9.8L11.8 8.5L13.8 8.2Z" fill="#FACC15" stroke="#CA8A04" strokeWidth="0.6" />
              )}
            </svg>
          )}

          {styleId === 'yarn-roll' && (
            <svg
              ref={railSwingElRef}
              width="32"
              height="44"
              viewBox="0 0 32 44"
              fill="none"
              style={{ transformOrigin: '19px 22px' }}
              className="transition-transform duration-150 ease-out drop-shadow-[0_2px_5px_rgba(2,132,199,0.26)]"
            >
              {/* Main Pastel Yarn Sphere */}
              <circle
                cx="19"
                cy="22"
                r="10.2"
                fill="#FCE7F3"
                stroke="#EC4899"
                strokeWidth="1.25"
              />
              {/* Spinning Knitted Yarn Bands */}
              <g ref={railYarnSpinElRef} style={{ transformOrigin: '19px 22px' }}>
                <path
                  d="M11.5 16.5C15.5 13.5 22.5 13.5 26.5 16.5M10 22C15 19 23 19 28 22M11.5 27.5C15.5 24.5 22.5 24.5 26.5 27.5"
                  stroke="#F472B6"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
                <path
                  d="M19 12.2C15.8 17 15.8 27 19 31.8M23.5 13.5C21.2 18 21.2 26 23.5 30.5"
                  stroke="#38BDF8"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              </g>
              {/* Kawaii Face Overlay */}
              {isBonked ? (
                <>
                  <path d="M14.4 20.5L16.3 21.6L14.4 22.7" stroke="#0F172A" strokeWidth="1.2" strokeLinecap="round" />
                  <path d="M23.6 20.5L21.7 21.6L23.6 22.7" stroke="#0F172A" strokeWidth="1.2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="15.7" cy="21.2" r="1.2" fill="#0F172A" />
                  <circle cx="22.3" cy="21.2" r="1.2" fill="#0F172A" />
                  <circle cx="15.3" cy="20.7" r="0.4" fill="#FFFFFF" />
                  <circle cx="21.9" cy="20.7" r="0.4" fill="#FFFFFF" />
                  <path d="M17.8 23.3Q19 24.5 20.2 23.3" stroke="#DB2777" strokeWidth="1.1" strokeLinecap="round" />
                </>
              )}
              <ellipse cx="13.8" cy="22.8" rx="1.2" ry="0.7" fill="#F9A8D4" />
              <ellipse cx="24.2" cy="22.8" rx="1.2" ry="0.7" fill="#F9A8D4" />
            </svg>
          )}

          {styleId === 'cat-paw' && (
            <svg
              ref={railSwingElRef}
              width="32"
              height="44"
              viewBox="0 0 32 44"
              fill="none"
              style={{ transformOrigin: '20px 22px' }}
              className="transition-transform duration-150 ease-out drop-shadow-[0_2px_5px_rgba(244,63,94,0.28)]"
            >
              {/* Soft White Fur Cushion */}
              <ellipse cx="19.5" cy="24" rx="9.5" ry="11.2" fill="#FFF1F2" stroke="#FB7185" strokeWidth="1.25" />
              {/* Toe Beans */}
              <ellipse cx="13" cy="18.2" rx="2" ry="2.7" transform="rotate(-18 13 18.2)" fill="#F9A8D4" stroke="#E11D48" strokeWidth="0.9" />
              <ellipse cx="17.5" cy="15.2" rx="2" ry="2.9" fill="#F9A8D4" stroke="#E11D48" strokeWidth="0.9" />
              <ellipse cx="22.2" cy="15.5" rx="2" ry="2.9" fill="#F9A8D4" stroke="#E11D48" strokeWidth="0.9" />
              <ellipse cx="26" cy="18.8" rx="1.9" ry="2.6" transform="rotate(18 26 18.8)" fill="#F9A8D4" stroke="#E11D48" strokeWidth="0.9" />
              {/* Main Heart-Shaped Pink Paw Pad */}
              <path
                d="M19.5 29.8C16 29.8 14.1 27.6 14.5 25.1C14.8 23.1 16.7 22 18.4 22.8C19.1 23.1 19.9 23.1 20.6 22.8C22.3 22 24.2 23.1 24.5 25.1C24.9 27.6 23 29.8 19.5 29.8Z"
                fill={isBonked ? '#FB7185' : '#F472B6'}
                stroke="#BE185D"
                strokeWidth="0.9"
              />
              {isBonked && (
                <circle cx="19.5" cy="26.2" r="1.4" fill="#FFF1F2" />
              )}
            </svg>
          )}

          {styleId === 'music-cloud' && (
            <svg
              ref={railSwingElRef}
              width="32"
              height="44"
              viewBox="0 0 32 44"
              fill="none"
              style={{ transformOrigin: '19px 22px' }}
              className="transition-transform duration-150 ease-out drop-shadow-[0_2px_6px_rgba(56,189,248,0.34)]"
            >
              {/* Fluffy Pastel Cloud */}
              <path
                d="M11 29.5H25.2C27.9 29.5 30 27.4 30 24.8C30 22.4 28.2 20.4 25.8 20C25 16.5 22 14 18.4 14C14.8 14 11.8 16.6 11.1 20.2C8.5 20.6 6.5 22.7 6.5 25.2C6.5 27.6 8.5 29.5 11 29.5Z"
                fill="#F0F9FF"
                stroke="#38BDF8"
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
              {/* Inner Cloud Cream Highlight */}
              <ellipse cx="18.2" cy="23.5" rx="7.5" ry="4" fill="#FFFFFF" opacity="0.7" />
              {isBonked ? (
                <>
                  <path d="M13.8 21.8L15.6 22.8L13.8 23.8" stroke="#0F172A" strokeWidth="1.2" strokeLinecap="round" />
                  <path d="M22.6 21.8L20.8 22.8L22.6 23.8" stroke="#0F172A" strokeWidth="1.2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="15" cy="22.4" r="1.15" fill="#0F172A" />
                  <circle cx="21.4" cy="22.4" r="1.15" fill="#0F172A" />
                  <path d="M17 24.3Q18.2 25.4 19.4 24.3" stroke="#0284C7" strokeWidth="1.1" strokeLinecap="round" />
                </>
              )}
              <ellipse cx="13.2" cy="24.2" rx="1.3" ry="0.75" fill="#F9A8D4" opacity="0.85" />
              <ellipse cx="23.2" cy="24.2" rx="1.3" ry="0.75" fill="#F9A8D4" opacity="0.85" />
            </svg>
          )}

          {styleId === 'mario' && (() => {
            if (marioStyle === 'star-mario') {
              return (
                <svg
                  ref={railSwingElRef}
                  width="32"
                  height="42"
                  viewBox="0 0 32 42"
                  fill="none"
                  style={{ transformOrigin: '21px 16px' }}
                  className="transition-transform duration-150 ease-out drop-shadow-[0_2px_4px_rgba(202,138,4,0.35)]"
                >
                  <path
                    d="M21 6.5L24.1 13L31 14L25.9 18.9L27.2 25.8L21 22.5L14.8 25.8L16.1 18.9L11 14L17.9 13L21 6.5Z"
                    fill="#FACC15"
                    stroke="#B45309"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path d="M21 8.8L22.9 12.8L27.1 13.4L24.1 16.3L24.8 20.5L21 18.5" fill="#FEF08A" opacity="0.65" />
                  <rect x="18.3" y="15.1" width="1.6" height="3.2" rx="0.8" fill="#0F172A" />
                  <rect x="22.1" y="15.1" width="1.6" height="3.2" rx="0.8" fill="#0F172A" />
                  <circle cx="18.8" cy="15.8" r="0.5" fill="#FFFFFF" />
                  <circle cx="22.6" cy="15.8" r="0.5" fill="#FFFFFF" />
                </svg>
              );
            }

            const pal =
              marioStyle === 'fire-mario'
                ? {
                    cap: '#FFFFFF',
                    capShade: '#E2E8F0',
                    badge: '#DC2626',
                    shirt: '#F8FAFC',
                    overalls: '#DC2626',
                    overallsDark: '#991B1B',
                    button: '#FACC15',
                    shoe: '#92400E',
                  }
                : marioStyle === 'ice-mario'
                  ? {
                      cap: '#38BDF8',
                      capShade: '#0284C7',
                      badge: '#0284C7',
                      shirt: '#E0F2FE',
                      overalls: '#0284C7',
                      overallsDark: '#0369A1',
                      button: '#FFFFFF',
                      shoe: '#1E3A8A',
                    }
                  : marioStyle === 'luigi'
                    ? {
                        cap: '#16A34A',
                        capShade: '#15803D',
                        badge: '#16A34A',
                        shirt: '#22C55E',
                        overalls: '#1D4ED8',
                        overallsDark: '#1E3A8A',
                        button: '#FACC15',
                        shoe: '#78350F',
                      }
                    : {
                        cap: '#EF4444',
                        capShade: '#B91C1C',
                        badge: '#EF4444',
                        shirt: '#EF4444',
                        overalls: '#2563EB',
                        overallsDark: '#1E40AF',
                        button: '#FACC15',
                        shoe: '#78350F',
                      };

            return (
              <svg
                ref={railSwingElRef}
                width="32"
                height="42"
                viewBox="0 0 32 42"
                fill="none"
                style={{ transformOrigin: '21px 5px' }}
                className="transition-transform duration-150 ease-out drop-shadow-[0_2px_4px_rgba(15,23,42,0.24)]"
              >
                <path d="M16.5 16.5L21 6.5" stroke={pal.shirt} strokeWidth="3.2" strokeLinecap="round" />
                <path d="M16.5 16.5L21 6.5" stroke="#0F172A" strokeOpacity="0.22" strokeWidth="3.2" strokeLinecap="round" />
                <circle cx="21.2" cy="5.8" r="2.35" fill="#FFFFFF" stroke="#475569" strokeWidth="0.85" />
                <path d="M16 25.5L20 28.5L17.6 33" stroke={pal.overallsDark} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="15.8" y="32" width="4.2" height="2.4" rx="1.1" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.65" />
                <path d="M12.6 25.5L11.5 31.8L12.6 36" stroke={pal.overalls} strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="11" y="35" width="4.5" height="2.5" rx="1.2" fill={pal.shoe} stroke="#0F172A" strokeWidth="0.65" />
                <rect x="10.2" y="15.2" width="8.4" height="5.4" rx="1.8" fill={pal.shirt} stroke="#0F172A" strokeWidth="0.7" />
                <rect x="10.6" y="17.2" width="7.8" height="8.6" rx="1.6" fill={pal.overalls} stroke="#0F172A" strokeWidth="0.7" />
                <rect x="11.6" y="15.3" width="1.6" height="3" fill={pal.overalls} />
                <rect x="15.6" y="15.3" width="1.6" height="3" fill={pal.overalls} />
                <circle cx="12.4" cy="19.2" r="0.9" fill={pal.button} />
                <circle cx="16.4" cy="19.2" r="0.9" fill={pal.button} />
                <path d="M15.4 18.6L20.4 20.5" stroke={pal.shirt} strokeWidth="3" strokeLinecap="round" />
                <circle cx="20.8" cy="20.6" r="2.15" fill="#FFFFFF" stroke="#475569" strokeWidth="0.8" />
                <rect x="9.8" y="10.2" width="9" height="5.4" rx="2" fill="#FDBA74" stroke="#0F172A" strokeWidth="0.7" />
                <rect x="9.1" y="10.3" width="2.2" height="3.2" rx="0.8" fill="#78350F" />
                <rect x="17.8" y="11.8" width="2.6" height="2.2" rx="1.1" fill="#FB923C" stroke="#0F172A" strokeWidth="0.6" />
                <rect x="15.7" y="10.9" width="1.35" height="2" rx="0.65" fill="#0F172A" />
                <rect x="14.5" y="13.6" width="4.4" height="1.35" rx="0.65" fill="#451A03" />
                <path d="M8.8 9.8C8.8 6.4 11.4 4.6 14.6 4.6C17.8 4.6 19.8 6.5 19.8 9.8H8.8Z" fill={pal.cap} stroke="#0F172A" strokeWidth="0.7" />
                <rect x="13.8" y="8.4" width="7.4" height="2" rx="1" fill={pal.capShade} stroke="#0F172A" strokeWidth="0.65" />
                <circle cx="14.7" cy="7" r="1.75" fill="#FFFFFF" stroke={pal.capShade} strokeWidth="0.4" />
                {marioStyle === 'luigi' ? (
                  <path d="M14.2 6.2V7.8H15.4" stroke={pal.badge} strokeWidth="0.85" strokeLinecap="round" strokeLinejoin="round" />
                ) : (
                  <path d="M13.8 7.7V6.4L14.7 7.2L15.6 6.4V7.7" stroke={pal.badge} strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </svg>
            );
          })()}
        </div>
      </div>
    </div>
  );
});
