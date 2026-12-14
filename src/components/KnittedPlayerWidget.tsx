import { Maximize2, Minimize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import tnhacKnittedIcon from '../assets/images/tnhac_knitted_icon_1796478106560.jpg';
import type { AppearanceSettings, Track } from '../types/music';
import { resolveApiUrl } from '../utils/api';
import { formatTime } from '../utils/format';
import { playUiSound } from '../utils/uiSounds';
import { triggerSpringGlowTap } from '../utils/tapEffects';
import { CatPawPlayIcon, CatPawStepIcon } from './CatPawPlayButton';
import { MarqueeText } from './MarqueeText';
import { getUiThemePalette, resolveUiColor } from '../utils/themeColors';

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

export function resolveMiniBarGlassAlpha(appearance: AppearanceSettings): number {
  const raw =
    typeof appearance.miniBarGlassOpacity === 'number' &&
    Number.isFinite(appearance.miniBarGlassOpacity)
      ? appearance.miniBarGlassOpacity
      : typeof appearance.widgetGlassOpacity === 'number' &&
          Number.isFinite(appearance.widgetGlassOpacity)
        ? appearance.widgetGlassOpacity
        : 24;
  const pct = Math.max(0, Math.min(95, raw));
  return Number((pct / 100).toFixed(2));
}

export interface KnittedPlayerWidgetProps {
  variant: 'bar' | 'preview';
  track: Track | null;
  appearance: AppearanceSettings;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  dockedInline?: boolean;
  suspended?: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenPlayer?: () => void;
  onCycleSize?: () => void;
}

export function MiniPlayerWaveform({
  active,
  activeColorClass = 'bg-sky-600',
  className = '',
}: {
  active: boolean;
  activeColorClass?: string;
  className?: string;
}) {
  const bars = [
    { delay: '0ms', duration: '0.68s', idleScale: 0.35 },
    { delay: '140ms', duration: '0.56s', idleScale: 0.55 },
    { delay: '260ms', duration: '0.74s', idleScale: 0.42 },
    { delay: '90ms', duration: '0.62s', idleScale: 0.3 },
  ];

  return (
    <span
      data-mini-waveform="true"
      aria-hidden="true"
      className={`inline-flex items-end gap-[2px] h-3.5 shrink-0 ${className}`}
    >
      {bars.map((bar, idx) => (
        <span
          key={idx}
          style={
            active
              ? {
                  animationDelay: bar.delay,
                  animationDuration: bar.duration,
                }
              : {
                  transform: `scaleY(${bar.idleScale})`,
                  transformOrigin: 'bottom center',
                }
          }
          className={`w-[2.5px] h-full rounded-full transition-colors duration-200 ${
            active ? `${activeColorClass} animate-tnhac-mini-wave` : 'bg-slate-400/75'
          }`}
        />
      ))}
    </span>
  );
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

function appendWidgetListSize(url: string): string {
  if (!url || !/\/cover(?:\?|$)/i.test(url) || /[?&]size=/i.test(url)) {
    return url;
  }
  return `${url}${url.includes('?') ? '&' : '?'}size=list`;
}

function WidgetArtwork({
  track,
  alt,
  className,
  suspended = false,
}: {
  track: Track | null;
  alt: string;
  className: string;
  suspended?: boolean;
}) {
  const candidates = useMemo(() => {
    if (!track) return [];
    const list: string[] = [];
    const pushUnique = (val?: string) => {
      if (!val || !val.trim()) return;
      const sized = appendWidgetListSize(val);
      if (!list.includes(sized)) list.push(sized);
    };
    if (track.lanCoverUrl && track.hostClientId) {
      pushUnique(track.lanCoverUrl);
    }
    if (track.coverUrl) {
      pushUnique(resolveApiUrl(track.coverUrl));
    }
    if (track.source !== 'offline') {
      pushUnique(resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/cover`));
    }
    return list;
  }, [track]);

  const candidatesKey = candidates.join('|');
  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [candidatesKey]);

  if (suspended) {
    return <span aria-hidden="true" className={`block bg-white/40 ${className}`} />;
  }

  const src = attemptIdx < candidates.length ? candidates[attemptIdx] : tnhacKnittedIcon;

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      fetchPriority="low"
      referrerPolicy="no-referrer"
      onError={() => {
        if (attemptIdx < candidates.length) {
          setAttemptIdx((prev) => prev + 1);
        }
      }}
      className={className}
    />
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

export const KnittedPlayerWidget = memo(function KnittedPlayerWidget({
  variant,
  track,
  appearance,
  isPlaying,
  currentTime,
  duration,
  dockedInline = false,
  suspended = false,
  onTogglePlay,
  onPrev,
  onNext,
  onOpenPlayer,
  onCycleSize,
}: KnittedPlayerWidgetProps) {
  const resolvedWidth = resolveWidgetWidth(appearance);
  const glassAlpha =
    variant === 'bar' ? resolveMiniBarGlassAlpha(appearance) : resolveWidgetGlassAlpha(appearance);
  const isCompact = resolvedWidth <= 242;

  const progressPct =
    duration > 0 && Number.isFinite(currentTime)
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;
  const titleText = track?.title || 'Trình Phát TNhạc';
  const artistText = getCleanArtistLabel(track);
  const isCatPaw = (appearance.playButtonStyle || 'cat-paw') === 'cat-paw';
  const uiTheme = getUiThemePalette(resolveUiColor(appearance));

  const glassStyle = {
    '--tnhac-widget-alpha': String(glassAlpha),
  } as CSSProperties;

  if (variant === 'bar') {
    const waveActive = isPlaying;
    return (
      <div
        style={glassStyle}
        className={`shrink-0 w-full ${
          dockedInline ? 'relative' : 'sticky bottom-14 sm:bottom-0'
        } z-30 tnhac-glass-3d-docked-bar`}
      >
        <div className="h-[3px] w-full bg-white/30 overflow-hidden">
          <div
            className={`h-full transition-[width] duration-200 ${uiTheme.miniDiscProgress}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="tnhac-landscape-mini-bar-inner max-w-[1320px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              playUiSound('tap');
              onOpenPlayer?.();
            }}
            onPointerDown={(e) => triggerSpringGlowTap(e.currentTarget, 'bar')}
            className="tnhac-mini-info-press flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl px-1.5 py-1 -ml-1.5"
          >
            <div
              data-mini-player-cover="true"
              className="tnhac-landscape-mini-cover relative w-10 h-10 sm:w-11 sm:h-11 rounded-2xl p-0.5 bg-white/40 border border-white/80 shrink-0 overflow-hidden shadow-xs"
            >
              <WidgetArtwork
                track={track}
                alt={titleText}
                suspended={suspended}
                className="w-full h-full object-cover rounded-[12px]"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  data-mini-disc="true"
                  aria-hidden="true"
                  className={`inline-flex items-center justify-center w-4 h-4 rounded-full border border-white/85 bg-white/65 shadow-2xs overflow-hidden shrink-0 ${
                    waveActive ? 'animate-tnhac-disc-oscillate' : ''
                  }`}
                >
                  <img
                    src={tnhacKnittedIcon}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </span>
                <MarqueeText
                  text={titleText}
                  className={`min-w-0 text-sm font-bold leading-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)] ${uiTheme.heading}`}
                />
                <MiniPlayerWaveform
                  active={waveActive}
                  activeColorClass={uiTheme.miniWaveActive}
                  className="ml-0.5 shrink-0"
                />
              </div>
              <p
                className={`text-xs truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.75)] ${uiTheme.muted}`}
              >
                <span>{artistText}</span>
                {duration > 0 && (
                  <span className={`hidden sm:inline font-mono tabular-nums ${uiTheme.muted}`}>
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
              onClick={(e) => {
                playUiSound('prev');
                triggerSpringGlowTap(e.currentTarget, 'button');
                onPrev();
              }}
              aria-label="Bài trước"
              className={
                isCatPaw
                  ? 'tnhac-btn-paw-ctrl-press w-9 h-9 rounded-full border border-pink-200/95 bg-rose-50 shadow-[0_2px_8px_-2px_rgba(244,114,182,0.32)] flex items-center justify-center overflow-hidden p-0'
                  : 'tnhac-btn-press w-9 h-9 rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 shadow-xs flex items-center justify-center'
              }
            >
              {isCatPaw ? <CatPawStepIcon direction="prev" /> : <SkipBack className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                playUiSound(isPlaying ? 'pause' : 'play');
                triggerSpringGlowTap(e.currentTarget, 'play');
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              className={
                isCatPaw
                  ? 'tnhac-btn-paw-press w-10 h-10 rounded-full border border-pink-300/90 bg-rose-50 shadow-[0_3px_10px_-2px_rgba(244,114,182,0.38)] flex items-center justify-center overflow-hidden p-0'
                  : 'tnhac-btn-play-press w-10 h-10 rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 shadow-xs flex items-center justify-center'
              }
            >
              {isCatPaw ? (
                <CatPawPlayIcon isPlaying={isPlaying} />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                playUiSound('next');
                triggerSpringGlowTap(e.currentTarget, 'button');
                onNext();
              }}
              aria-label="Bài tiếp theo"
              className={
                isCatPaw
                  ? 'tnhac-btn-paw-ctrl-press w-9 h-9 rounded-full border border-pink-200/95 bg-rose-50 shadow-[0_2px_8px_-2px_rgba(244,114,182,0.32)] flex items-center justify-center overflow-hidden p-0'
                  : 'tnhac-btn-press w-9 h-9 rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 shadow-xs flex items-center justify-center'
              }
            >
              {isCatPaw ? <CatPawStepIcon direction="next" /> : <SkipForward className="w-4 h-4" />}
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
              } font-bold truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)] ${uiTheme.heading}`}
            >
              {isCompact ? 'TNhạc' : 'Trình Phát TNhạc'}
            </span>
          </div>

          {onCycleSize && (
            <button
              type="button"
              onClick={() => {
                playUiSound('tap');
                onCycleSize();
              }}
              aria-label={isCompact ? 'Phóng to widget' : 'Thu gọn widget'}
              title={isCompact ? 'Đổi kích thước widget' : 'Thu gọn widget'}
              className="tnhac-btn-press w-6 h-6 rounded-lg text-slate-700 hover:bg-white/60 flex items-center justify-center transition-colors shrink-0"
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
            onClick={() => {
              playUiSound('tap');
              onOpenPlayer?.();
            }}
            className={`tnhac-btn-press ${
              isCompact ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl'
            } p-0.5 bg-white/45 border border-white/85 shrink-0 overflow-hidden shadow-sm`}
            title="Mở trình phát"
          >
            <WidgetArtwork
              track={track}
              alt={titleText}
              className={`w-full h-full object-cover ${
                isCompact ? 'rounded-[9px]' : 'rounded-[12px]'
              }`}
            />
          </button>

          <div className="min-w-0 flex-1 space-y-0.5">
            <MarqueeText
              text={titleText}
              className={`${
                isCompact ? 'text-xs' : 'text-sm'
              } font-bold leading-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)] ${uiTheme.heading}`}
            />
            <p
              className={`${
                isCompact ? 'text-[11px]' : 'text-xs'
              } font-medium truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)] ${uiTheme.muted}`}
            >
              {artistText}
            </p>
            {!isCompact && (
              <p
                className={`text-[10px] font-mono tabular-nums drop-shadow-[0_1px_1px_rgba(255,255,255,0.75)] ${uiTheme.muted}`}
              >
                {formatTime(currentTime)} / {formatTime(duration)}
              </p>
            )}
          </div>
        </div>

        <div className="h-1 w-full rounded-full bg-white/40 overflow-hidden border border-white/60">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ${uiTheme.progressBar}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className={`flex items-center justify-center ${isCompact ? 'gap-2' : 'gap-3'}`}>
          <button
            type="button"
            onClick={() => {
              playUiSound('prev');
              onPrev();
            }}
            aria-label="Bài trước"
            className={
              isCatPaw
                ? `tnhac-btn-paw-ctrl-press ${
                    isCompact ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full border border-pink-200/95 bg-rose-50 shadow-[0_2px_8px_-2px_rgba(244,114,182,0.32)] flex items-center justify-center overflow-hidden p-0`
                : `tnhac-btn-press ${
                    isCompact ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 flex items-center justify-center shadow-xs`
            }
          >
            {isCatPaw ? (
              <CatPawStepIcon direction="prev" />
            ) : (
              <SkipBack className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              playUiSound(isPlaying ? 'pause' : 'play');
              onTogglePlay();
            }}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
            className={
              isCatPaw
                ? `tnhac-btn-paw-press ${
                    isCompact ? 'w-9 h-9' : 'w-10 h-10'
                  } rounded-full border border-pink-300/90 bg-rose-50 shadow-[0_3px_10px_-2px_rgba(244,114,182,0.38)] flex items-center justify-center overflow-hidden p-0`
                : `tnhac-btn-play-press ${
                    isCompact ? 'w-9 h-9' : 'w-10 h-10'
                  } rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 flex items-center justify-center shadow-xs`
            }
          >
            {isCatPaw ? (
              <CatPawPlayIcon isPlaying={isPlaying} />
            ) : isPlaying ? (
              <Pause className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            ) : (
              <Play className={`${isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} ml-0.5`} />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              playUiSound('next');
              onNext();
            }}
            aria-label="Bài tiếp theo"
            className={
              isCatPaw
                ? `tnhac-btn-paw-ctrl-press ${
                    isCompact ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full border border-pink-200/95 bg-rose-50 shadow-[0_2px_8px_-2px_rgba(244,114,182,0.32)] flex items-center justify-center overflow-hidden p-0`
                : `tnhac-btn-press ${
                    isCompact ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full border border-white/85 bg-white/55 text-slate-800 hover:bg-white/80 flex items-center justify-center shadow-xs`
            }
          >
            {isCatPaw ? (
              <CatPawStepIcon direction="next" />
            ) : (
              <SkipForward className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
});
