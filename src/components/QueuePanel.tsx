import { memo, type CSSProperties } from 'react';
import { Heart, Music2, RefreshCw, Search } from 'lucide-react';
import { useProgressiveSlice } from '../hooks/useViewport';
import type { FormatFilter, Track } from '../types/music';
import { formatBitAndKhz, formatTime } from '../utils/format';
import { MarqueeText } from './MarqueeText';

export type QueueFilter = 'all' | 'online' | 'offline' | 'favorites';

interface FormatOption {
  id: FormatFilter;
  label: string;
}

interface OfflineScanStatsLite {
  phase: 'discovering' | 'scanning' | 'saving' | 'done';
  folderName: string;
  scanned: number;
  total: number;
}

interface QueuePanelProps {
  surfaceStyle: CSSProperties;
  filteredQueueTracks: Track[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  favorites: string[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  queueFilter: QueueFilter;
  onQueueFilterChange: (filter: QueueFilter) => void;
  formatFilter: FormatFilter;
  onFormatFilterChange: (filter: FormatFilter) => void;
  formatOptions: FormatOption[];
  offlineFormatOptions: FormatOption[];
  loadingTracks: boolean;
  scanningOffline: boolean;
  offlineScanStats: OfflineScanStatsLite | null;
  tracksError: string;
  onDismissTracksError: () => void;
  onRefresh: () => void;
  onPlayTrack: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onGoToOfflineTab: () => void;
  onOpenServerSettings: () => void;
}

export const QueuePanel = memo(function QueuePanel({
  surfaceStyle,
  filteredQueueTracks,
  currentTrackId,
  isPlaying,
  favorites,
  searchQuery,
  onSearchQueryChange,
  queueFilter,
  onQueueFilterChange,
  formatFilter,
  onFormatFilterChange,
  formatOptions,
  offlineFormatOptions,
  loadingTracks,
  scanningOffline,
  offlineScanStats,
  tracksError,
  onDismissTracksError,
  onRefresh,
  onPlayTrack,
  onToggleFavorite,
  onGoToOfflineTab,
  onOpenServerSettings,
}: QueuePanelProps) {
  const showNonBlockingError =
    Boolean(tracksError) && queueFilter !== 'offline' && filteredQueueTracks.length > 0;
  const showFullErrorState =
    Boolean(tracksError) && queueFilter !== 'offline' && filteredQueueTracks.length === 0;
  const { visibleCount, hasMore, sentinelRef, showMore } = useProgressiveSlice(
    filteredQueueTracks.length,
    `${queueFilter}:${formatFilter}:${searchQuery}`,
    45,
    45
  );
  const visibleQueueTracks = filteredQueueTracks.slice(0, visibleCount);

  return (
    <section
      style={surfaceStyle}
      className="lg:col-span-5 rounded-2xl border border-slate-200/80 flex flex-col overflow-hidden shadow-xs"
    >
      <div className="px-5 py-4 border-b border-slate-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Danh sách phát</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-500">
              {filteredQueueTracks.length} bài hát
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loadingTracks || scanningOffline}
              aria-label="Làm mới danh sách phát"
              title="Làm mới danh sách phát"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-sky-700 hover:border-slate-300 flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingTracks || scanningOffline ? 'animate-spin text-sky-600' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Tìm tên bài hát, ca sĩ, album..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white/90 text-slate-900 focus:outline-none focus:border-sky-600"
          />
        </div>

        {/* Format Filter Strip directly under search */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(queueFilter === 'offline' ? offlineFormatOptions : formatOptions).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => onFormatFilterChange(fmt.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                formatFilter === fmt.id
                  ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                  : 'border-slate-200 bg-white/80 text-slate-600 hover:border-slate-300'
              }`}
            >
              {fmt.id === 'all' ? 'Tất cả' : fmt.label}
            </button>
          ))}
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'online', label: 'Online' },
              { id: 'offline', label: 'Offline' },
              { id: 'favorites', label: 'Yêu thích' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onQueueFilterChange(tab.id)}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                queueFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Live Visual Offline Scan Banner in Playlist Queue */}
        {scanningOffline && offlineScanStats && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-sky-800">
              <span>
                {offlineScanStats.phase === 'discovering'
                  ? `Đang tìm nhạc (${offlineScanStats.scanned})...`
                  : `Đang thêm vào danh sách: ${offlineScanStats.scanned}/${Math.max(
                      offlineScanStats.total,
                      offlineScanStats.scanned
                    )}`}
              </span>
              <span className="font-mono">
                {offlineScanStats.total > 0
                  ? `${Math.min(
                      100,
                      Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                    )}%`
                  : '...'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-sky-100 overflow-hidden">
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

      {/* Compact non-blocking server notice when offline/other tracks still exist */}
      {showNonBlockingError && (
        <div className="px-4 py-2 border-b border-amber-200/70 bg-amber-50/80 flex items-center justify-between gap-2">
          <p className="text-[11px] text-amber-800 truncate">{tracksError}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenServerSettings}
              className="text-[11px] font-semibold text-sky-700 hover:underline"
            >
              Cài đặt
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="text-[11px] font-semibold text-amber-800 hover:underline"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={onDismissTracksError}
              className="text-[11px] text-slate-500 hover:text-slate-700"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      {/* Queue List */}
      <div className="flex-1 overflow-y-auto max-h-[520px] divide-y divide-slate-100">
        {loadingTracks && filteredQueueTracks.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Đang tải danh sách nhạc...
          </div>
        ) : showFullErrorState ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-red-600">{tracksError}</p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRefresh}
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                Thử tải lại
              </button>
              <button
                type="button"
                onClick={onOpenServerSettings}
                className="text-xs font-medium text-slate-600 hover:underline"
              >
                Cấu hình máy chủ
              </button>
              <button
                type="button"
                onClick={onGoToOfflineTab}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                Nghe nhạc Offline
              </button>
            </div>
          </div>
        ) : filteredQueueTracks.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Music2 className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs text-slate-500">Không tìm thấy bài hát phù hợp.</p>
            {queueFilter === 'offline' && (
              <button
                type="button"
                onClick={onGoToOfflineTab}
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Quét nhạc trên máy ngay
              </button>
            )}
          </div>
        ) : (
          <>
            {visibleQueueTracks.map((track, idx) => {
              const isActive = currentTrackId === track.id;
              const isFav = favorites.includes(track.id);
              const bitKhz = formatBitAndKhz(track);
              return (
                <div
                  key={track.id}
                  className={`tnhac-list-row px-5 py-3 flex items-center gap-3 transition-colors ${
                    isActive ? 'bg-sky-50/80' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <span className="w-6 text-xs font-mono text-slate-400 text-right shrink-0">
                    {isActive && isPlaying ? '▶' : String(idx + 1).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="tnhac-row-press rounded-lg px-1.5 py-0.5 -mx-1.5 min-w-0 flex-1 overflow-hidden text-left space-y-0.5"
                  >
                    {isActive ? (
                      <MarqueeText
                        text={track.title}
                        className="text-sm font-semibold text-sky-700"
                      />
                    ) : (
                      <p className="text-sm font-medium text-slate-900 truncate">{track.title}</p>
                    )}
                    <div className="flex items-center gap-1 min-w-0 text-xs text-slate-500">
                      {isActive ? (
                        <MarqueeText text={track.artist} className="min-w-0 shrink" />
                      ) : (
                        <span className="min-w-0 truncate">{track.artist}</span>
                      )}
                      <span className="font-mono shrink-0">· {track.format}</span>
                      {bitKhz && (
                        <span className="font-mono text-sky-700 shrink-0">· {bitKhz}</span>
                      )}
                      <span className="shrink-0">
                        ·{' '}
                        {track.source === 'b2'
                          ? 'Backblaze B2'
                          : track.source === 'offline'
                            ? 'Offline'
                            : 'Máy chủ'}
                      </span>
                    </div>
                  </button>

                  <span className="text-xs font-mono text-slate-400 shrink-0">
                    {track.duration > 0 ? formatTime(track.duration) : track.format}
                  </span>

                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track.id)}
                    aria-label="Yêu thích"
                    className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`}
                    />
                  </button>
                </div>
              );
            })}
            {hasMore && (
              <div ref={sentinelRef} className="p-3 text-center">
                <button
                  type="button"
                  onClick={showMore}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  Tải thêm ({filteredQueueTracks.length - visibleCount} bài còn lại)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
});
