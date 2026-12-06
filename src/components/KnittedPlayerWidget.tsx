import {
  GripHorizontal,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import tnhacKnittedIcon from '../assets/images/tnhac_knitted_icon_1796478106560.jpg';
import type { AppearanceSettings, Track } from '../types/music';
import { formatTime } from '../utils/format';
import { MarqueeText } from './MarqueeText';
import { TrackCoverImage } from './TrackCoverImage';

export type WidgetSizePreset = 'compact' | 'medium' | 'large';

export const WIDGET_SIZE_WIDTHS: Record<WidgetSizePreset, number> = {
  compact: 220,
  medium: 264,
  large: 312,
};

export function resolveWidgetWidth(appearance: AppearanceSettings): number {
  if (typeof appearance.widgetWidth === 'number' && Number.isFinite(appearance.widgetWidth)) {
    return Math.max(200, Math.min(360, Math.round(appearance.widgetWidth)));
  }
  const preset = appearance.widgetSize || 'medium';
  return WIDGET_SIZE_WIDTHS[preset] ?? 264;
}

export function resolveWidgetGlassAlpha(appearance: AppearanceSettings): number {
  const pct =
    typeof appearance.widgetGlassOpacity === 'number' &&
    Number.isFinite(appearance.widgetGlassOpacity)
      ? Math.max(6, Math.min(80, appearance.widgetGlassOpacity))
      : 22;
  return Number((pct / 100).toFixed(2));
}

export interface KnittedPlayerWidgetProps {
  variant: 'bar' | 'floating' | 'preview';
  track: Track | null;
  appearance: AppearanceSettings;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenPlayer?: () => void;
  onClose?: () => void;
  onResizeWidth?: (width: number) => void;
  onCycleSize?: () => void;
}

export function KnittedYarnBallIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#F5E6CC" stroke="#9C6B3F" strokeWidth="1.6" />
      <path
        d="M5.5 9.5C8.5 7 15.5 7 18.5 9.5"
        stroke="#B67D4B"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M4.8 13.5C8.2 11.2 15.8 11.2 19.2 13.5"
        stroke="#9C6B3F"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M8.5 5.2C11.5 9 11.5 15 8.5 18.8"
        stroke="#C58B55"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M15.5 5.2C12.5 9 12.5 15 15.5 18.8"
        stroke="#8C5B32"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M18.2 17.2C20 18.4 21 19.8 20.4 21"
        stroke="#0284C7"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function getCleanArtistLabel(track: Track | null): string {
  if (!track) return 'Trình Phát TNhạc';
  const trimmed = (track.artist || '').trim();
  if (
    !trimmed ||
    /^(nhạc trên máy|nghệ sĩ chưa rõ|nghệ sĩ chưa xác định|không rõ|unknown|unknown artist|thư mục download|tệp trên máy)$/i.test(
      trimmed
    )
  ) {
    return 'Nghệ sĩ chưa xác định';
  }
  return trimmed;
}

export function KnittedPlayerWidget({
  variant,
  track,
  appearance,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onPrev,
  onNext,
  onOpenPlayer,
  onClose,
  onResizeWidth,
  onCycleSize,
}: KnittedPlayerWidgetProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const resizeStateRef = useRef<{
    resizing: boolean;
    startX: number;
    origWidth: number;
  }>({ resizing: false, startX: 0, origWidth: 264 });

  const resolvedWidth = resolveWidgetWidth(appearance);
  const glassAlpha = resolveWidgetGlassAlpha(appearance);
  const isCompact = resolvedWidth <= 242;

  useEffect(() => {
    if (variant !== 'floating') return;
    const handleMove = (ev: PointerEvent) => {
      if (resizeStateRef.current.resizing && onResizeWidth) {
        const dx = ev.clientX - resizeStateRef.current.startX;
        const maxAllowed = Math.min(360, window.innerWidth - 16);
        const nextW = Math.max(200, Math.min(maxAllowed, Math.round(resizeStateRef.current.origWidth + dx)));
        onResizeWidth(nextW);
        return;
      }
      if (!dragStateRef.current.dragging) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      const dy = ev.clientY - dragStateRef.current.startY;
      const el = widgetRef.current;
      const w = el?.offsetWidth || resolvedWidth;
      const h = el?.offsetHeight || 136;
      const maxX = Math.max(8, window.innerWidth - w - 8);
      const maxY = Math.max(8, window.innerHeight - h - 8);
      setPos({
        x: Math.max(8, Math.min(maxX, dragStateRef.current.origX + dx)),
        y: Math.max(8, Math.min(maxY, dragStateRef.current.origY + dy)),
      });
    };
    const handleUp = () => {
      dragStateRef.current.dragging = false;
      resizeStateRef.current.resizing = false;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [variant, onResizeWidth, resolvedWidth]);

  const handleDragStart = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (variant !== 'floating') return;
    const el = widgetRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      dragging: true,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: rect.left,
      origY: rect.top,
    };
  };

  const handleResizeStart = (ev: ReactPointerEvent<HTMLButtonElement>) => {
    if (variant !== 'floating') return;
    ev.stopPropagation();
    ev.preventDefault();
    resizeStateRef.current = {
      resizing: true,
      startX: ev.clientX,
      origWidth: resolvedWidth,
    };
  };

  const progressPct =
    duration > 0 && Number.isFinite(currentTime)
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;
  const titleText = track?.title || 'Trình Phát TNhạc';
  const artistText = getCleanArtistLabel(track);

  const glassStyle = {
    '--tnhac-widget-alpha': String(glassAlpha),
  } as CSSProperties;

  if (variant === 'bar') {
    return (
      <div
        style={glassStyle}
        className="sticky bottom-14 sm:bottom-0 z-30 tnhac-glass-3d-shell rounded-t-2xl"
      >
        {/* Specular glass progress thread along top seam */}
        <div className="h-[3px] w-full bg-white/30 overflow-hidden rounded-t-2xl">
          <div
            className="h-full bg-sky-600/90 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onOpenPlayer}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-2xl p-0.5 bg-white/40 border border-white/80 shrink-0 overflow-hidden shadow-xs">
              {track ? (
                <TrackCoverImage
                  track={track}
                  appearance={appearance}
                  alt={titleText}
                  className="w-full h-full object-cover rounded-[12px]"
                />
              ) : (
                <img
                  src={tnhacKnittedIcon}
                  alt="Widget kính TNhạc"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover rounded-[12px]"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <img
                  src={tnhacKnittedIcon}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`w-3.5 h-3.5 rounded-full object-cover shrink-0 ${
                    isPlaying ? 'animate-tnhac-yarn-sway' : ''
                  }`}
                />
                <p className="text-sm font-bold text-slate-900 truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]">
                  {titleText}
                </p>
              </div>
              <p className="text-xs text-slate-700 truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.75)]">
                {artistText}
                {duration > 0 && (
                  <span className="hidden sm:inline font-mono tabular-nums text-slate-600">
                    {' '}
                    · {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                )}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Bài trước"
              className="w-9 h-9 rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 shadow-xs flex items-center justify-center transition-colors"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              className="w-10 h-10 rounded-full bg-sky-600 text-white hover:bg-sky-700 ring-2 ring-white/80 flex items-center justify-center shadow-sm transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Bài tiếp theo"
              className="w-9 h-9 rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 shadow-xs flex items-center justify-center transition-colors"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const cardStyle: CSSProperties = {
    ...glassStyle,
    width: `${resolvedWidth}px`,
    maxWidth: '100%',
  };

  const cardContent = (
    <div
      style={cardStyle}
      className={`tnhac-glass-3d-shell transition-[width] duration-150 ${
        isCompact ? 'rounded-[20px] p-1' : 'rounded-[24px] p-1.5'
      }`}
    >
      <div
        className={`tnhac-glass-3d-inner relative ${
          isCompact ? 'rounded-[15px] p-2 space-y-1.5' : 'rounded-[18px] p-2.5 space-y-2'
        }`}
      >
        {/* Top 3D Glass Header Bar */}
        <div
          onPointerDown={variant === 'floating' ? handleDragStart : undefined}
          className={`flex items-center justify-between gap-1.5 ${
            variant === 'floating' ? 'cursor-grab active:cursor-grabbing touch-none' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`${
                isCompact ? 'w-5 h-5' : 'w-6 h-6'
              } rounded-full overflow-hidden border border-white/85 bg-white/50 shadow-xs shrink-0 flex items-center justify-center`}
            >
              <img
                src={tnhacKnittedIcon}
                alt="TNhạc"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover scale-[1.08] ${
                  isPlaying ? 'animate-tnhac-yarn-sway' : ''
                }`}
              />
            </span>
            <span
              className={`${
                isCompact ? 'text-[10px]' : 'text-[11px]'
              } font-bold text-slate-800 truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]`}
            >
              {isCompact ? 'TNhạc' : 'Trình Phát TNhạc'}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {onCycleSize && (
              <button
                type="button"
                onClick={onCycleSize}
                aria-label={isCompact ? 'Phóng to widget' : 'Thu gọn widget'}
                title={isCompact ? 'Đổi kích thước widget' : 'Thu gọn widget'}
                className="w-6 h-6 rounded-lg text-slate-700 hover:bg-white/60 flex items-center justify-center transition-colors"
              >
                {isCompact ? (
                  <Maximize2 className="w-3 h-3" />
                ) : (
                  <Minimize2 className="w-3 h-3" />
                )}
              </button>
            )}
            {variant === 'floating' && (
              <span
                className="p-0.5 text-slate-600"
                title="Kéo để di chuyển widget"
                aria-hidden="true"
              >
                <GripHorizontal className="w-3.5 h-3.5" />
              </span>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng widget"
                className="w-6 h-6 rounded-lg text-slate-700 hover:bg-white/60 flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Cover + Track Metadata */}
        <div className={`flex items-center ${isCompact ? 'gap-2' : 'gap-2.5'}`}>
          <button
            type="button"
            onClick={onOpenPlayer}
            className={`${
              isCompact ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl'
            } p-0.5 bg-white/45 border border-white/85 shrink-0 overflow-hidden shadow-sm`}
            title="Mở trình phát"
          >
            {track ? (
              <TrackCoverImage
                track={track}
                appearance={appearance}
                alt={titleText}
                className={`w-full h-full object-cover ${
                  isCompact ? 'rounded-[9px]' : 'rounded-[12px]'
                }`}
              />
            ) : (
              <img
                src={tnhacKnittedIcon}
                alt="Widget TNhạc"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${
                  isCompact ? 'rounded-[9px]' : 'rounded-[12px]'
                }`}
              />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-0.5">
            <MarqueeText
              text={titleText}
              className={`${
                isCompact ? 'text-xs' : 'text-sm'
              } font-bold text-slate-900 leading-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]`}
            />
            <p
              className={`${
                isCompact ? 'text-[11px]' : 'text-xs'
              } font-medium text-slate-700 truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]`}
            >
              {artistText}
            </p>
            {!isCompact && (
              <p className="text-[10px] font-mono tabular-nums text-slate-600 drop-shadow-[0_1px_1px_rgba(255,255,255,0.75)]">
                {formatTime(currentTime)} / {formatTime(duration)}
              </p>
            )}
          </div>
        </div>

        {/* Frosted Progress Seam */}
        <div className="h-1 w-full rounded-full bg-white/40 overflow-hidden border border-white/60">
          <div
            className="h-full rounded-full bg-sky-600/95 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Transport Controls */}
        <div className={`flex items-center justify-center ${isCompact ? 'gap-2' : 'gap-3'}`}>
          <button
            type="button"
            onClick={onPrev}
            aria-label="Bài trước"
            className={`${
              isCompact ? 'w-8 h-8' : 'w-9 h-9'
            } rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 active:scale-95 flex items-center justify-center shadow-xs transition-all`}
          >
            <SkipBack className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
            className={`${
              isCompact ? 'w-9 h-9' : 'w-10 h-10'
            } rounded-full bg-sky-600 text-white hover:bg-sky-700 ring-2 ring-white/80 shadow-sm active:scale-95 flex items-center justify-center transition-all`}
          >
            {isPlaying ? (
              <Pause className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            ) : (
              <Play className={`${isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} ml-0.5`} />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Bài tiếp theo"
            className={`${
              isCompact ? 'w-8 h-8' : 'w-9 h-9'
            } rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 active:scale-95 flex items-center justify-center shadow-xs transition-all`}
          >
            <SkipForward className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          </button>
        </div>

        {/* Direct corner resize grip for floating widget */}
        {variant === 'floating' && onResizeWidth && (
          <button
            type="button"
            onPointerDown={handleResizeStart}
            aria-label="Kéo để thay đổi kích thước widget"
            title="Kéo để đổi kích thước widget"
            className="absolute bottom-1 right-1 w-5 h-5 rounded-md flex items-center justify-center text-slate-600/80 hover:text-slate-900 cursor-nwse-resize touch-none"
          >
            <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" aria-hidden="true">
              <path
                d="M10.5 4.5L4.5 10.5M10.5 8L8 10.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>
    </div>
  );

  if (variant === 'preview') {
    return cardContent;
  }

  return (
    <div
      ref={widgetRef}
      style={
        pos
          ? { left: `${pos.x}px`, top: `${pos.y}px` }
          : undefined
      }
      className={`fixed z-40 ${
        pos ? '' : 'bottom-16 right-3 sm:bottom-5 sm:right-5'
      }`}
    >
      {cardContent}
    </div>
  );
}
