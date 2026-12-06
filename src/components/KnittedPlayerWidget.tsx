import { Maximize2, Minimize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { CSSProperties } from 'react';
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
  variant: 'bar' | 'preview';
  track: Track | null;
  appearance: AppearanceSettings;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenPlayer?: () => void;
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
  onCycleSize,
}: KnittedPlayerWidgetProps) {
  const resolvedWidth = resolveWidgetWidth(appearance);
  const glassAlpha = resolveWidgetGlassAlpha(appearance);
  const isCompact = resolvedWidth <= 242;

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

  return (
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
        <div className="flex items-center justify-between gap-1.5">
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

          {onCycleSize && (
            <button
              type="button"
              onClick={onCycleSize}
              aria-label={isCompact ? 'Phóng to widget' : 'Thu gọn widget'}
              title={isCompact ? 'Đổi kích thước widget' : 'Thu gọn widget'}
              className="w-6 h-6 rounded-lg text-slate-700 hover:bg-white/60 flex items-center justify-center transition-colors shrink-0"
            >
              {isCompact ? (
                <Maximize2 className="w-3 h-3" />
              ) : (
                <Minimize2 className="w-3 h-3" />
              )}
            </button>
          )}
        </div>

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

        <div className="h-1 w-full rounded-full bg-white/40 overflow-hidden border border-white/60">
          <div
            className="h-full rounded-full bg-sky-600/95 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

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
      </div>
    </div>
  );
}
