import { GripHorizontal, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import tnhacKnittedIcon from '../assets/images/tnhac_knitted_icon_1796478106560.jpg';
import type { AppearanceSettings, Track } from '../types/music';
import { formatTime } from '../utils/format';
import { MarqueeText } from './MarqueeText';
import { TrackCoverImage } from './TrackCoverImage';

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

  useEffect(() => {
    if (variant !== 'floating') return;
    const handleMove = (ev: PointerEvent) => {
      if (!dragStateRef.current.dragging) return;
      const dx = ev.clientX - dragStateRef.current.startX;
      const dy = ev.clientY - dragStateRef.current.startY;
      const el = widgetRef.current;
      const w = el?.offsetWidth || 290;
      const h = el?.offsetHeight || 156;
      const maxX = Math.max(8, window.innerWidth - w - 8);
      const maxY = Math.max(8, window.innerHeight - h - 8);
      setPos({
        x: Math.max(8, Math.min(maxX, dragStateRef.current.origX + dx)),
        y: Math.max(8, Math.min(maxY, dragStateRef.current.origY + dy)),
      });
    };
    const handleUp = () => {
      dragStateRef.current.dragging = false;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [variant]);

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

  const progressPct =
    duration > 0 && Number.isFinite(currentTime)
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;
  const titleText = track?.title || 'Chưa chọn bài hát';
  const artistText = getCleanArtistLabel(track);

  if (variant === 'bar') {
    return (
      <div className="sticky bottom-14 sm:bottom-0 z-30 border-t border-[#DEC7A7] tnhac-knit-card shadow-[0_-4px_18px_rgba(94,65,37,0.08)]">
        {/* Stitched yarn progress thread along top seam */}
        <div className="h-[3px] w-full bg-[#EBDCC4] overflow-hidden">
          <div
            className="h-full bg-sky-600 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenPlayer}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="relative w-11 h-11 rounded-2xl p-0.5 bg-[#EFE2CC] border border-dashed border-[#C7A074] shrink-0 overflow-hidden shadow-xs">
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
                  alt="Widget đan len TNhạc"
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
                <p className="text-sm font-bold text-[#3B2818] truncate">{titleText}</p>
              </div>
              <p className="text-xs text-[#785B43] truncate">
                {artistText}
                {duration > 0 && (
                  <span className="hidden sm:inline font-mono tabular-nums text-[#8F6E52]">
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
              className="w-10 h-10 rounded-full border border-[#DFC9AA] bg-white/85 text-[#4A3525] hover:bg-white flex items-center justify-center transition-colors"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              className="w-10 h-10 rounded-full bg-sky-600 text-white hover:bg-sky-700 ring-2 ring-[#E8D5B8] flex items-center justify-center shadow-xs transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Bài tiếp theo"
              className="w-10 h-10 rounded-full border border-[#DFC9AA] bg-white/85 text-[#4A3525] hover:bg-white flex items-center justify-center transition-colors"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const cardContent = (
    <div className="tnhac-knit-card rounded-[24px] p-1.5 border border-[#DAC09C] shadow-[0_14px_30px_-8px_rgba(74,49,24,0.28)]">
      <div className="rounded-[18px] border border-dashed border-[#C7A074]/85 bg-[#FFFDF8]/45 p-3 space-y-2.5">
        {/* Top Knitted Stitch Bar */}
        <div
          onPointerDown={variant === 'floating' ? handleDragStart : undefined}
          className={`flex items-center justify-between gap-2 ${
            variant === 'floating' ? 'cursor-grab active:cursor-grabbing touch-none' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-6 h-6 rounded-full overflow-hidden border border-[#D4B68F] bg-[#F5EFE2] shrink-0 flex items-center justify-center">
              <img
                src={tnhacKnittedIcon}
                alt="Đan len cute"
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover scale-[1.08] ${
                  isPlaying ? 'animate-tnhac-yarn-sway' : ''
                }`}
              />
            </span>
            <span className="text-[11px] font-bold text-[#7A5432] truncate">
              Widget đan len · TNhạc
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {variant === 'floating' && (
              <span
                className="p-1 text-[#9C7854]"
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
                aria-label="Đóng widget đan len"
                className="w-7 h-7 rounded-lg text-[#7A5432] hover:bg-[#EFE2CC] flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Cover + Track Metadata */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenPlayer}
            className="w-14 h-14 rounded-2xl p-0.5 bg-[#EFE2CC] border border-[#D4B68F] shrink-0 overflow-hidden shadow-xs"
            title="Mở trình phát"
          >
            {track ? (
              <TrackCoverImage
                track={track}
                appearance={appearance}
                alt={titleText}
                className="w-full h-full object-cover rounded-[13px]"
              />
            ) : (
              <img
                src={tnhacKnittedIcon}
                alt="Widget đan len TNhạc"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-[13px]"
              />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-0.5">
            <MarqueeText
              text={titleText}
              className="text-sm font-bold text-[#3B2818] leading-snug"
            />
            <p className="text-xs font-medium text-[#785B43] truncate">{artistText}</p>
            <p className="text-[11px] font-mono tabular-nums text-[#8F6E52]">
              {formatTime(currentTime)} / {formatTime(duration)}
            </p>
          </div>
        </div>

        {/* Knitted Yarn Stitch Progress Seam */}
        <div className="h-1.5 w-full rounded-full bg-[#EADBC3] overflow-hidden border border-[#DFC8A8]/60">
          <div
            className="h-full rounded-full bg-sky-600 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-center gap-3 pt-0.5">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Bài trước"
            className="w-10 h-10 rounded-full border border-[#DEC7A7] bg-white/90 text-[#4A3525] hover:bg-white active:scale-95 flex items-center justify-center transition-all"
          >
            <SkipBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
            className="w-11 h-11 rounded-full bg-sky-600 text-white hover:bg-sky-700 ring-2 ring-[#E8D5B8] shadow-sm active:scale-95 flex items-center justify-center transition-all"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Bài tiếp theo"
            className="w-10 h-10 rounded-full border border-[#DEC7A7] bg-white/90 text-[#4A3525] hover:bg-white active:scale-95 flex items-center justify-center transition-all"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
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
      className={`fixed z-40 w-[290px] sm:w-[310px] ${
        pos ? '' : 'bottom-16 right-3 sm:bottom-5 sm:right-5'
      }`}
    >
      {cardContent}
    </div>
  );
}
