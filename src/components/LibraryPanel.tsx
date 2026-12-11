import { memo, type CSSProperties } from 'react';
import { Cloud, FolderSearch, HardDrive, Music2, Search, Trash2 } from 'lucide-react';
import { useIsDesktop, useProgressiveSlice } from '../hooks/useViewport';
import type { AppearanceSettings, B2ConfigStatus, FormatFilter, Track } from '../types/music';
import { formatBitAndKhz, formatFileSize, formatGb, formatMbAndGb } from '../utils/format';
import { playUiSound } from '../utils/uiSounds';
import { triggerListRowTapGlow } from '../utils/tapEffects';
import { TrackCoverImage } from './TrackCoverImage';

export type LibrarySourceTab = 'all' | 'online' | 'offline';

interface FormatOption {
  id: FormatFilter;
  label: string;
}

interface OfflineScanStatsLite {
  phase: 'discovering' | 'scanning' | 'saving' | 'done';
  folderName: string;
  scanned: number;
  total: number;
  hiResCount: number;
  losslessCount: number;
}

interface LibraryPanelProps {
  isActive?: boolean;
  surfaceStyle: CSSProperties;
  allTracksCount: number;
  onlineTracksCount: number;
  offlineTracksCount: number;
  filteredLibraryTracks: Track[];
  currentTrackId?: string | null;
  b2Status: B2ConfigStatus;
  onlineUsedBytes: number;
  onlineQuotaBytes: number;
  onlineRemainingBytes: number;
  librarySourceTab: LibrarySourceTab;
  onLibrarySourceTabChange: (tab: LibrarySourceTab) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  formatFilter: FormatFilter;
  onFormatFilterChange: (fmt: FormatFilter) => void;
  formatOptions: FormatOption[];
  offlineFormatOptions: FormatOption[];
  offlineMessage: string;
  scanningOffline: boolean;
  offlineScanStats: OfflineScanStatsLite | null;
  appearance: AppearanceSettings;
  onScanDownloadsFolder: () => void;
  onClearOffline: () => void;
  onSelectTrackToPlay: (track: Track) => void;
}

export const LibraryPanel = memo(function LibraryPanel({
  isActive: isTabActive = true,
  surfaceStyle,
  allTracksCount,
  onlineTracksCount,
  offlineTracksCount,
  filteredLibraryTracks,
  currentTrackId,
  b2Status,
  onlineUsedBytes,
  onlineQuotaBytes,
  onlineRemainingBytes,
  librarySourceTab,
  onLibrarySourceTabChange,
  searchQuery,
  onSearchQueryChange,
  formatFilter,
  onFormatFilterChange,
  formatOptions,
  offlineFormatOptions,
  offlineMessage,
  scanningOffline,
  offlineScanStats,
  appearance,
  onScanDownloadsFolder,
  onClearOffline,
  onSelectTrackToPlay,
}: LibraryPanelProps) {
  const isDesktop = useIsDesktop();
  const { visibleCount, hasMore, sentinelRef, showMore } = useProgressiveSlice(
    filteredLibraryTracks.length,
    `${librarySourceTab}:${formatFilter}:${searchQuery}`,
    20,
    28
  );
  const visibleTracks = filteredLibraryTracks.slice(0, visibleCount);

  return (
    <section
      style={surfaceStyle}
      className="rounded-2xl tnhac-glass-3d-panel overflow-hidden"
    >
      <div className="px-4 sm:px-6 py-3.5 sm:py-5 border-b border-white/50 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Kho nhạc cá nhân</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Nhạc Online: {onlineTracksCount} bài · Nhạc Offline: {offlineTracksCount} bài
              {b2Status.configured ? ` · Backblaze B2 (${b2Status.bucketName})` : ''}
            </p>
            <p className="text-xs font-mono text-sky-700 mt-1">
              Lưu trữ Nhạc Online: Đã dùng {formatMbAndGb(onlineUsedBytes)} /{' '}
              {formatGb(onlineQuotaBytes)} · Còn trống {formatGb(onlineRemainingBytes)}
            </p>
          </div>

          {/* Online / Offline Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl tnhac-glass-3d-sub">
            <button
              type="button"
              onClick={() => onLibrarySourceTabChange('all')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                librarySourceTab === 'all'
                  ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({allTracksCount})
            </button>
            <button
              type="button"
              onClick={() => onLibrarySourceTabChange('online')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                librarySourceTab === 'online'
                  ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Online ({onlineTracksCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onLibrarySourceTabChange('offline')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                librarySourceTab === 'offline'
                  ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Offline ({offlineTracksCount})</span>
            </button>
          </div>
        </div>

        {/* Search Input + Format Filter Menu underneath */}
        <div className="space-y-2.5">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Tìm kiếm bài hát, ca sĩ, album..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl tnhac-glass-3d-sub text-slate-900 focus:outline-none focus:border-sky-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1">Định dạng:</span>
            {(librarySourceTab === 'offline' ? offlineFormatOptions : formatOptions).map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => onFormatFilterChange(fmt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  formatFilter === fmt.id
                    ? 'border border-sky-500 bg-sky-50/90 text-sky-700 font-semibold'
                    : 'tnhac-glass-3d-sub text-slate-700 hover:text-sky-700'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Offline Scanner Bar */}
        {(librarySourceTab === 'offline' || offlineTracksCount > 0) && (
          <div className="rounded-xl tnhac-glass-3d-sub p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900">
                  Quét nhạc Offline trên máy
                </p>
                <p className="text-xs text-slate-500">
                  {offlineMessage ||
                    'Quét nhanh nhạc trên thiết bị để phát trực tiếp không cần tải lên mạng.'}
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

                {offlineTracksCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearOffline}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa Offline</span>
                  </button>
                )}
              </div>
            </div>

            {scanningOffline && offlineScanStats && (
              <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                <div className="flex items-center justify-between text-xs text-sky-800 font-medium">
                  <span className="truncate">
                    {offlineScanStats.phase === 'discovering'
                      ? `Đang dò tệp trong ${offlineScanStats.folderName} (${offlineScanStats.scanned})...`
                      : `Đang thêm trực tiếp vào danh sách: ${offlineScanStats.scanned}/${Math.max(
                          offlineScanStats.total,
                          offlineScanStats.scanned
                        )} bài`}
                  </span>
                  <span className="font-mono shrink-0 ml-2">
                    Hi-Res: {offlineScanStats.hiResCount} · Lossless: {offlineScanStats.losslessCount}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all duration-150"
                    style={{
                      width: `${
                        offlineScanStats.total > 0
                          ? Math.min(
                              100,
                              Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                            )
                          : 35
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {filteredLibraryTracks.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <Music2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {librarySourceTab === 'offline'
              ? 'Chưa có bài hát Offline nào. Bấm "Quét nhạc" ở trên để quét nhạc trên máy.'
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
                type="button"
                onClick={(e) => {
                  playUiSound('select');
                  triggerListRowTapGlow(e.currentTarget, e.clientX, e.clientY);
                  onSelectTrackToPlay(track);
                }}
                className={`tnhac-list-row tnhac-row-press w-full pl-1.5 pr-3 py-3 flex items-center gap-2 text-left ${
                  isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                }`}
              >
                <span className="min-w-[18px] text-[11px] font-mono text-slate-400 text-center tabular-nums shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                  <TrackCoverImage
                    track={track}
                    appearance={appearance}
                    alt={track.title}
                    variant="list"
                    suspended={!isTabActive}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm truncate ${
                      isActive ? 'text-sky-700 font-semibold' : 'text-slate-900 font-medium'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {track.artist}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">{track.format}</span>
                    {bitKhz ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono text-sky-700">{bitKhz}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true"> · </span>
                    <span>
                      {track.source === 'b2'
                        ? 'B2'
                        : track.source === 'offline'
                          ? 'Offline'
                          : 'Máy chủ'}
                    </span>
                  </p>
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
                Tải thêm ({filteredLibraryTracks.length - visibleCount} bài còn lại)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                <th className="py-3 pl-2.5 pr-1.5 w-8">#</th>
                <th className="py-3 pl-1.5 pr-3">Bài hát</th>
                <th className="py-3 px-3">Ca sĩ</th>
                <th className="py-3 px-3 hidden md:table-cell">Album</th>
                <th className="py-3 px-3 hidden sm:table-cell">Nguồn</th>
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
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    onClick={(e) => {
                      playUiSound('select');
                      triggerListRowTapGlow(e.currentTarget, e.clientX, e.clientY);
                      onSelectTrackToPlay(track);
                    }}
                    className={`tnhac-list-row tnhac-row-press cursor-pointer ${
                      isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 pl-2.5 pr-1.5 font-mono text-xs text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 pl-1.5 pr-3 font-medium text-slate-900">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white">
                          <TrackCoverImage
                            track={track}
                            appearance={appearance}
                            alt={track.title}
                            variant="list"
                            suspended={!isTabActive}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <span className={isActive ? 'text-sky-700 font-semibold' : ''}>
                          {track.title}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{track.artist}</td>
                    <td className="py-3 px-3 text-slate-500 hidden md:table-cell">{track.album}</td>
                    <td className="py-3 px-3 text-xs text-slate-500 hidden sm:table-cell">
                      {track.source === 'b2'
                        ? 'Online · Backblaze B2'
                        : track.source === 'offline'
                          ? 'Offline · Trên máy'
                          : 'Online · Máy chủ'}
                    </td>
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
                Tải thêm ({filteredLibraryTracks.length - visibleCount} bài còn lại)
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
