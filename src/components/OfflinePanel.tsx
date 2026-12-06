import { memo, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import {
  FolderSearch,
  ListMusic,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useIsDesktop, useProgressiveSlice } from '../hooks/useViewport';
import type { AppearanceSettings, FormatFilter, Track } from '../types/music';
import { formatBitAndKhz, formatTime, isHiFiTrack, isHiResAudio } from '../utils/format';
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

  const {
    hiResCount,
    hiFiCount,
    losslessPct,
    hiResPct,
    k320Pct,
    otherPct,
  } = useMemo(() => {
    let hiRes = 0;
    let hiFi = 0;
    let losslessOnly = 0;
    let k320 = 0;
    let other = 0;

    for (const t of offlineTracks) {
      const isHiRes = isHiResAudio(t);
      const isHiFi = isHiFiTrack(t);
      if (isHiRes) {
        hiRes += 1;
      } else if (isHiFi) {
        losslessOnly += 1;
      } else {
        const estKbps =
          t.bitrateKbps && t.bitrateKbps > 0
            ? t.bitrateKbps
            : t.duration > 0 && t.fileSize > 0
              ? (t.fileSize * 8) / (t.duration * 1000)
              : 0;
        const is320 =
          estKbps >= 290 || /320/.test(t.fileName) || /320/.test(t.title);
        if (is320) {
          k320 += 1;
        } else {
          other += 1;
        }
      }
      if (isHiFi) hiFi += 1;
    }

    const total = offlineTracks.length;
    if (total === 0) {
      return {
        hiResCount: 0,
        hiFiCount: 0,
        losslessPct: 0,
        hiResPct: 0,
        k320Pct: 0,
        otherPct: 0,
      };
    }

    const counts = [losslessOnly, hiRes, k320, other];
    const exact = counts.map((c) => (c / total) * 100);
    const floors = exact.map((v) => Math.floor(v));
    let remainder = 100 - floors.reduce((sum, v) => sum + v, 0);
    const order = exact
      .map((v, i) => ({ i, frac: v - floors[i] }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < order.length && remainder > 0; k += 1) {
      floors[order[k].i] += 1;
      remainder -= 1;
    }

    return {
      hiResCount: hiRes,
      hiFiCount: hiFi,
      losslessPct: floors[0],
      hiResPct: floors[1],
      k320Pct: floors[2],
      otherPct: floors[3],
    };
  }, [offlineTracks]);

  return (
    <section
      ref={sectionRef}
      style={surfaceStyle}
      className="rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs"
    >
      <div className="px-6 py-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-xl font-bold text-slate-900">Danh sách nhạc</h1>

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

        <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3.5 space-y-2.5">
          {scanningOffline && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-sky-900 truncate">
                  {offlineScanStats?.phase === 'discovering'
                    ? `Đang tìm nhạc trong "${offlineScanStats.folderName}" (${offlineScanStats.scanned} tệp)...`
                    : offlineScanStats?.phase === 'saving'
                      ? `Đang lưu bộ nhớ đệm ${offlineScanStats.total} bài hát...`
                      : `Đang quét nhanh "${offlineScanStats?.folderName || 'Download'}": ${
                          offlineScanStats?.scanned || 0
                        } / ${Math.max(
                          offlineScanStats?.total || 0,
                          offlineScanStats?.scanned || 0
                        )} bài`}
                </p>
                {offlineScanStats?.currentFileName && (
                  <p className="text-[11px] font-mono text-sky-700/90 truncate mt-0.5">
                    {offlineScanStats.currentFileName}
                  </p>
                )}
              </div>
              <span className="text-xs font-mono font-bold text-sky-800 tabular-nums shrink-0">
                {offlineScanStats && offlineScanStats.total > 0
                  ? `${Math.min(
                      100,
                      Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                    )}%`
                  : '...'}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
              {scanningOffline && offlineTracks.length === 0 ? (
                <div
                  className="h-full bg-sky-600 transition-all duration-150"
                  style={{
                    width: `${
                      offlineScanStats && offlineScanStats.total > 0
                        ? Math.min(
                            100,
                            Math.round((offlineScanStats.scanned / offlineScanStats.total) * 100)
                          )
                        : 35
                    }%`,
                  }}
                />
              ) : offlineTracks.length > 0 ? (
                <>
                  {losslessPct > 0 && (
                    <div
                      className="h-full bg-sky-500 transition-all duration-200"
                      style={{ width: `${losslessPct}%` }}
                      title={`Nhạc Lossless: ${losslessPct}%`}
                    />
                  )}
                  {hiResPct > 0 && (
                    <div
                      className="h-full bg-blue-700 transition-all duration-200"
                      style={{ width: `${hiResPct}%` }}
                      title={`Nhạc Hi-Res Audio: ${hiResPct}%`}
                    />
                  )}
                  {k320Pct > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${k320Pct}%` }}
                      title={`Nhạc 320k: ${k320Pct}%`}
                    />
                  )}
                  {otherPct > 0 && (
                    <div
                      className="h-full bg-slate-300 transition-all duration-200"
                      style={{ width: `${otherPct}%` }}
                      title={`Định dạng khác: ${otherPct}%`}
                    />
                  )}
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-sky-500 shrink-0" />
                <span>
                  Lossless{' '}
                  <span className="font-mono font-bold text-sky-800 tabular-nums">
                    {losslessPct}%
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-blue-700 shrink-0" />
                <span>
                  Hi-Res Audio{' '}
                  <span className="font-mono font-bold text-blue-900 tabular-nums">
                    {hiResPct}%
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-emerald-500 shrink-0" />
                <span>
                  320k{' '}
                  <span className="font-mono font-bold text-emerald-800 tabular-nums">
                    {k320Pct}%
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-slate-300 shrink-0" />
                <span>
                  Còn lại{' '}
                  <span className="font-mono font-bold text-slate-700 tabular-nums">
                    {otherPct}%
                  </span>
                </span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div
              className="rounded-lg bg-white/85 border border-sky-100 px-2 py-2 flex items-center justify-center gap-1.5"
              title="Tổng bài"
              aria-label={`Tổng bài: ${offlineTracks.length}`}
            >
              <ListMusic className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="text-xs font-bold font-mono text-slate-900 tabular-nums">
                {offlineTracks.length}
              </span>
            </div>
            <div
              className="rounded-lg bg-white/85 border border-sky-100 px-2 py-2 flex items-center justify-center gap-1.5"
              title="Hi-Res Audio"
              aria-label={`Hi-Res Audio: ${hiResCount}`}
            >
              <svg viewBox="0 0 32 22" className="w-7 h-5 shrink-0" aria-hidden="true">
                <rect
                  x="0.75"
                  y="0.75"
                  width="30.5"
                  height="20.5"
                  rx="4"
                  fill="#0f172a"
                  stroke="#f59e0b"
                  strokeWidth="1.5"
                />
                <text
                  x="16"
                  y="9.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="7.5"
                  fontWeight="800"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  letterSpacing="0.4"
                >
                  Hi
                </text>
                <text
                  x="16"
                  y="18"
                  textAnchor="middle"
                  fill="#fbbf24"
                  fontSize="7.5"
                  fontWeight="900"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  letterSpacing="0.5"
                >
                  RES
                </text>
              </svg>
              <span className="text-xs font-bold font-mono text-blue-900 tabular-nums">
                {hiResCount}
              </span>
            </div>
            <div
              className="rounded-lg bg-white/85 border border-sky-100 px-2 py-2 flex items-center justify-center gap-1.5"
              title="Lossless"
              aria-label={`Lossless: ${hiFiCount}`}
            >
              <svg viewBox="0 0 44 22" className="w-10 h-5 shrink-0" aria-hidden="true">
                <rect
                  x="0.75"
                  y="0.75"
                  width="42.5"
                  height="20.5"
                  rx="4"
                  fill="#0284c7"
                  stroke="#0369a1"
                  strokeWidth="1.5"
                />
                <path
                  d="M11 7C13 4 15 4 17 7C19.5 10.5 24.5 10.5 27 7C29 4 31 4 33 7"
                  fill="none"
                  stroke="#bae6fd"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M11 7C13 10 15 10 17 7C19.5 3.5 24.5 3.5 27 7C29 10 31 10 33 7"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <text
                  x="22"
                  y="18.2"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="7.4"
                  fontWeight="800"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  letterSpacing="0.1"
                >
                  Lossless
                </text>
              </svg>
              <span className="text-xs font-bold font-mono text-sky-800 tabular-nums">
                {hiFiCount}
              </span>
            </div>
          </div>
        </div>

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

          <div className="space-y-1.5 max-w-lg">
            {[
              offlineFormatOptions.slice(0, Math.ceil(offlineFormatOptions.length / 2)),
              offlineFormatOptions.slice(Math.ceil(offlineFormatOptions.length / 2)),
            ].map((row, rowIdx) => (
              <div key={rowIdx} className="flex items-center gap-1.5">
                {row.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onFormatFilterChange(fmt.id)}
                    className={`flex-1 min-w-0 px-1.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border text-center transition-colors whitespace-nowrap truncate ${
                      formatFilter === fmt.id
                        ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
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
                <span className="text-xs font-mono text-slate-400 shrink-0 tabular-nums">
                  {track.duration > 0 ? formatTime(track.duration) : '—'}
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
                <th className="py-3 pl-3 pr-6 text-right">Thời gian</th>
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
                    <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {track.duration > 0 ? formatTime(track.duration) : '—'}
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
