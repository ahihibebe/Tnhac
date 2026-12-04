import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { FolderSearch, ListMusic, RefreshCw, Search } from 'lucide-react';
import { useIsDesktop, useProgressiveSlice } from '../hooks/useViewport';
import type { AppearanceSettings, FormatFilter, Track } from '../types/music';
import { formatBitAndKhz, formatFileSize, isHiFiTrack, isHiResAudio } from '../utils/format';
import { MarqueeText } from './MarqueeText';
import { TrackCoverImage } from './TrackCoverImage';

interface FormatOption {
  id: FormatFilter;
  label: string;
}

interface OfflineScanStatsLite {
  phase: 'discovering' | 'scanning' | 'saving' | 'done';
  folderName: string;
  scanned: number;
  total: number;
  currentFileName?: string;
}

interface OfflinePanelProps {
  surfaceStyle: CSSProperties;
  offlineTracks: Track[];
  filteredOfflineTracks: Track[];
  currentTrackId?: string | null;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  formatFilter: FormatFilter;
  onFormatFilterChange: (fmt: FormatFilter) => void;
  offlineFormatOptions: FormatOption[];
  offlineMessage: string;
  scanningOffline: boolean;
  offlineScanStats: OfflineScanStatsLite | null;
  appearance: AppearanceSettings;
  jumpToTrack?: { trackId: string; seq: number } | null;
  onScanDownloadsFolder: () => void;
  onRefreshOffline: () => void;
  onSelectTrackToPlay: (track: Track) => void;
}

export const OfflinePanel = memo(function OfflinePanel({
  surfaceStyle,
  offlineTracks,
  filteredOfflineTracks,
  currentTrackId,
  searchQuery,
  onSearchQueryChange,
  formatFilter,
  onFormatFilterChange,
  offlineFormatOptions,
  offlineMessage,
  scanningOffline,
  offlineScanStats,
  appearance,
  jumpToTrack,
  onScanDownloadsFolder,
  onRefreshOffline,
  onSelectTrackToPlay,
}: OfflinePanelProps) {
  const isDesktop = useIsDesktop();
  const sectionRef = useRef<HTMLElement | null>(null);
  const jumpTargetIndex = useMemo(() => {
    if (!jumpToTrack?.trackId) return -1;
    return filteredOfflineTracks.findIndex((t) => t.id === jumpToTrack.trackId);
  }, [filteredOfflineTracks, jumpToTrack]);

  const { visibleCount, hasMore, sentinelRef, showMore } = useProgressiveSlice(
    filteredOfflineTracks.length,
    `${formatFilter}:${searchQuery}`,
    36,
    40,
    jumpTargetIndex >= 0 ? jumpTargetIndex + 1 : 0
  );
  const visibleTracks = filteredOfflineTracks.slice(0, visibleCount);

  useEffect(() => {
    if (!jumpToTrack?.trackId || jumpTargetIndex < 0) return;
    const timer = window.setTimeout(() => {
      const root = sectionRef.current;
      if (!root) return;
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(jumpToTrack.trackId)
          : jumpToTrack.trackId.replace(/"/g, '\\"');
      const targetEl = root.querySelector<HTMLElement>(`[data-track-id="${escapedId}"]`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpToTrack, jumpTargetIndex, isDesktop]);

  const { hiResCount, hiFiCount } = useMemo(() => {
    let hiRes = 0;
    let hiFi = 0;
    for (const t of offlineTracks) {
      if (isHiResAudio(t)) hiRes += 1;
      if (isHiFiTrack(t)) hiFi += 1;
    }
    return { hiResCount: hiRes, hiFiCount: hiFi };
  }, [offlineTracks]);

  return (
    <section
      ref={sectionRef}
      style={surfaceStyle}
      className="rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs"
    >
      <div className="px-6 py-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Danh sách nhạc</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {offlineMessage ||
                `${offlineTracks.length} bài hát · Quét trực tiếp nhạc trên thiết bị`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={scanningOffline}
              onClick={onScanDownloadsFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              <span>{scanningOffline ? 'Đang quét nhạc...' : 'Quét nhạc'}</span>
            </button>

            <button
              type="button"
              disabled={scanningOffline}
              onClick={onRefreshOffline}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanningOffline ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {(scanningOffline || offlineScanStats) && (
          <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-sky-900 truncate">
                  {scanningOffline
                    ? offlineScanStats?.phase === 'discovering'
                      ? `Đang tìm nhạc trong "${offlineScanStats.folderName}" (${offlineScanStats.scanned} tệp)...`
                      : offlineScanStats?.phase === 'saving'
                        ? `Đang lưu bộ nhớ đệm ${offlineScanStats.total} bài hát...`
                        : `Đang quét nhanh "${offlineScanStats?.folderName || 'Download'}": ${
                            offlineScanStats?.scanned || 0
                          } / ${Math.max(
                            offlineScanStats?.total || 0,
                            offlineScanStats?.scanned || 0
                          )} bài`
                    : `Hoàn tất quét "${offlineScanStats?.folderName || 'Download'}": ${
                        offlineTracks.length
                      } bài hát trong danh sách`}
                </p>
                {scanningOffline && offlineScanStats?.currentFileName && (
                  <p className="text-[11px] font-mono text-sky-700/90 truncate mt-0.5">
                    {offlineScanStats.currentFileName}
                  </p>
                )}
              </div>
              <span className="text-xs font-mono font-bold text-sky-800 shrink-0">
                {offlineScanStats && offlineScanStats.total > 0
                  ? `${Math.min(
                      100,
                      Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                    )}%`
                  : scanningOffline
                    ? '...'
                    : '100%'}
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-sky-100 overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all duration-150"
                style={{
                  width: `${
                    !scanningOffline
                      ? 100
                      : offlineScanStats && offlineScanStats.total > 0
                        ? Math.min(
                            100,
                            Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                          )
                        : 35
                  }%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-white/85 border border-sky-100 px-2 py-1.5">
                <p className="text-[10px] text-slate-500">Tổng trong danh sách</p>
                <p className="text-xs font-bold font-mono text-slate-900">
                  {offlineTracks.length}
                </p>
              </div>
              <div className="rounded-lg bg-white/85 border border-sky-100 px-2 py-1.5">
                <p className="text-[10px] text-blue-800">Hi-Res Audio</p>
                <p className="text-xs font-bold font-mono text-blue-900">{hiResCount}</p>
              </div>
              <div className="rounded-lg bg-white/85 border border-sky-100 px-2 py-1.5">
                <p className="text-[10px] text-sky-700">Hi-Fi / Lossless</p>
                <p className="text-xs font-bold font-mono text-sky-800">{hiFiCount}</p>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Tìm bài hát trong danh sách theo tên, ca sĩ..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1">Định dạng:</span>
            {offlineFormatOptions.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onFormatFilterChange(fmt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  formatFilter === fmt.id
                    ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredOfflineTracks.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <ListMusic className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {offlineTracks.length === 0
              ? 'Danh sách chưa có bài hát nào. Bấm "Quét nhạc" ở trên để thêm nhạc trên máy.'
              : 'Không có bài hát nào khớp với bộ lọc hiện tại.'}
          </p>
        </div>
      ) : !isDesktop ? (
        <div className="divide-y divide-slate-100">
          {visibleTracks.map((track, idx) => {
            const isActive = currentTrackId === track.id;
            const bitKhz = formatBitAndKhz(track);
            return (
              <button
                key={track.id}
                data-track-id={track.id}
                type="button"
                onClick={() => onSelectTrackToPlay(track)}
                className={`tnhac-list-row w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
                  isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                }`}
              >
                <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                  <TrackCoverImage
                    track={track}
                    appearance={appearance}
                    alt={track.title}
                    className="w-full h-full object-cover"
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/40 px-0.5 text-[9px] font-mono font-bold tracking-tight text-white/95 uppercase leading-none">
                    {track.format}
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  {isActive ? (
                    <MarqueeText
                      text={track.title}
                      className="text-sm text-sky-700 font-semibold"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 font-medium truncate">{track.title}</p>
                  )}
                  <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-500">
                    <span className="min-w-0 truncate">{track.artist}</span>
                    {bitKhz ? (
                      <span className="font-mono text-[11px] text-sky-700 shrink-0">
                        {bitKhz}
                      </span>
                    ) : null}
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-400 shrink-0">
                  {formatFileSize(track.fileSize)}
                </span>
              </button>
            );
          })}
          {hasMore && (
            <div ref={sentinelRef} className="p-4 text-center">
              <button
                type="button"
                onClick={showMore}
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Tải thêm ({filteredOfflineTracks.length - visibleCount} bài còn lại)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                <th className="py-3 pl-6 pr-3 w-12">#</th>
                <th className="py-3 px-3">Bài hát</th>
                <th className="py-3 px-3">Ca sĩ</th>
                <th className="py-3 px-3 hidden md:table-cell">Thư mục</th>
                <th className="py-3 px-3 text-right">Định dạng</th>
                <th className="py-3 pl-3 pr-6 text-right">Dung lượng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visibleTracks.map((track, idx) => {
                const isActive = currentTrackId === track.id;
                const bitKhz = formatBitAndKhz(track);
                return (
                  <tr
                    key={track.id}
                    data-track-id={track.id}
                    onClick={() => onSelectTrackToPlay(track)}
                    className={`tnhac-list-row cursor-pointer transition-colors ${
                      isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 pl-6 pr-3 font-mono text-xs text-slate-400">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                          <TrackCoverImage
                            track={track}
                            appearance={appearance}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/40 px-0.5 text-[9px] font-mono font-bold tracking-tight text-white/95 uppercase leading-none">
                            {track.format}
                          </span>
                        </div>
                        {isActive ? (
                          <MarqueeText
                            text={track.title}
                            className="max-w-[240px] lg:max-w-[320px] text-sky-700 font-semibold"
                          />
                        ) : (
                          <span className="max-w-[240px] lg:max-w-[320px] truncate">
                            {track.title}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 max-w-[160px] lg:max-w-[220px] truncate">
                      {track.artist}
                    </td>
                    <td className="py-3 px-3 text-slate-500 hidden md:table-cell">{track.album}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-500">
                      {track.format}
                      {bitKhz ? ` · ${bitKhz}` : ''}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-slate-500">
                      {formatFileSize(track.fileSize)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {hasMore && (
            <div ref={sentinelRef} className="p-4 text-center border-t border-slate-100">
              <button
                type="button"
                onClick={showMore}
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Tải thêm ({filteredOfflineTracks.length - visibleCount} bài còn lại)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
