import { Cast, Check, Copy, Pause, Play, RefreshCw, Tv, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import type { Track } from '../types/music';
import { isCapacitorNative } from '../utils/api';

interface CastModalProps {
  open: boolean;
  onClose: () => void;
  castConnected: boolean;
  castDeviceName: string;
  castPlaying: boolean;
  castVolume: number;
  castStatusText: string;
  currentTrack: Track | null;
  onRetryCast: () => void;
  onOpenNativeCast?: () => void;
  onToggleCastPlayPause: () => void;
  onChangeCastVolume: (vol: number) => void;
  onStopCasting: () => void;
}

export function CastModal({
  open,
  onClose,
  castConnected,
  castDeviceName,
  castPlaying,
  castVolume,
  castStatusText,
  currentTrack,
  onRetryCast,
  onOpenNativeCast,
  onToggleCastPlayPause,
  onChangeCastVolume,
  onStopCasting,
}: CastModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const isNative = isCapacitorNative();

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                castConnected
                  ? 'bg-sky-600 text-white'
                  : 'bg-sky-50 text-sky-600 border border-sky-200/70'
              }`}
            >
              <Cast className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {castConnected ? `Đang phát tới ${castDeviceName}` : 'Truyền nhạc lên TV (Wi-Fi)'}
              </h2>
              <p className="text-xs text-slate-500">Chromecast / Google TV cùng mạng Wi-Fi</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ Chromecast"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {castStatusText && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              {castStatusText}
            </p>
          )}

          {castConnected ? (
            <div className="space-y-4">
              {currentTrack && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {currentTrack.title}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{currentTrack.artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleCastPlayPause}
                    className="w-10 h-10 rounded-full bg-sky-600 text-white hover:bg-sky-700 flex items-center justify-center shrink-0"
                    aria-label={castPlaying ? 'Tạm dừng trên TV' : 'Phát trên TV'}
                  >
                    {castPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3">
                <Volume2 className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="range"
                  aria-label="Âm lượng trên TV"
                  min={0}
                  max={1}
                  step={0.05}
                  value={castVolume}
                  onChange={(e) => onChangeCastVolume(Number(e.target.value))}
                  className="flex-1 ttpod-range"
                />
                <span className="text-xs font-mono text-slate-500 w-9 text-right tabular-nums">
                  {Math.round(castVolume * 100)}%
                </span>
              </div>

              <button
                type="button"
                onClick={onStopCasting}
                className="w-full py-2.5 px-4 text-xs font-semibold rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors"
              >
                Ngắt kết nối với {castDeviceName}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-2 text-xs text-slate-600 leading-relaxed">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Tv className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Kết nối Chromecast / Smart TV cùng Wi-Fi</span>
                </div>
                <p>
                  1. Đảm bảo thiết bị và Tivi (Chromecast / Google TV) đang kết nối{' '}
                  <strong className="text-slate-900">cùng một mạng Wi-Fi</strong>.
                </p>
                {isNative ? (
                  <p>
                    2. Bấm nút <strong className="text-slate-900">Mở Cast / Truyền màn hình</strong> bên dưới để chọn Tivi trực tiếp từ hệ thống Android.
                  </p>
                ) : (
                  <p>
                    2. Dùng <strong className="text-slate-900">Google Chrome</strong> hoặc{' '}
                    <strong className="text-slate-900">Microsoft Edge</strong> (menu <strong className="text-slate-900">⋮ → Truyền / Cast</strong>) để phát âm thanh thẳng lên Tivi.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isNative && onOpenNativeCast ? (
                  <button
                    type="button"
                    onClick={onOpenNativeCast}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
                  >
                    <Cast className="w-3.5 h-3.5" />
                    <span>Mở Cast / Truyền màn hình</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRetryCast}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Quét lại thiết bị TV</span>
                  </button>
                )}

                {!isNative && (
                  <button
                    type="button"
                    onClick={handleCopyAppUrl}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Đã sao chép link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sao chép link mở Chrome</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
