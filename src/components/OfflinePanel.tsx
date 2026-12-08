import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowUpDown,
  BarChart3,
  FolderSearch,
  ListMusic,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useIsDesktop, useProgressiveSlice } from '../hooks/useViewport';
import type {
  AppearanceSettings,
  FormatFilter,
  OfflineSortBy,
  Track,
} from '../types/music';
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
  sortBy: OfflineSortBy;
  onSortChange: (sort: OfflineSortBy) => void;
  offlineMessage: string;
  scanningOffline: boolean;
  offlineScanStats: OfflineScanStatsLite | null;
  appearance: AppearanceSettings;
  jumpToTrack?: { trackId: string; seq: number } | null;
  onScanDownloadsFolder: () => void;
  onRefreshOffline: () => void;
  onSelectTrackToPlay: (
    track: Track,
    sourceCoverRect?: DOMRect | null,
    coverSrc?: string
  ) => void;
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
  sortBy,
  onSortChange,
  offlineMessage: _offlineMessage,
  scanningOffline,
  offlineScanStats,
  appearance,
  jumpToTrack,
  onScanDownloadsFolder,
  onRefreshOffline,
  onSelectTrackToPlay,
}: OfflinePanelProps) {
  const isDesktop = useIsDesktop();
  const [offlineSubTab, setOfflineSubTab] = useState<'list' | 'stats'>('list');
  const sectionRef = useRef<HTMLElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const [scrollMetrics, setScrollMetrics] = useState({
    scrollTop: 0,
    maxScroll: 0,
    railHeight: 454,
  });
  const [isDraggingSuperman, setIsDraggingSuperman] = useState(false);
  const [swingDeg, setSwingDeg] = useState(0);
  const lastScrollTopRef = useRef(0);
  const swingResetTimerRef = useRef<number | null>(null);
  const supermanDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    grabOffsetPx: number;
  }>({ active: false, pointerId: null, grabOffsetPx: 14 });

  const jumpTargetIndex = useMemo(() => {
    if (!jumpToTrack?.trackId) return -1;
    return filteredOfflineTracks.findIndex((t) => t.id === jumpToTrack.trackId);
  }, [filteredOfflineTracks, jumpToTrack]);

  const { visibleCount, hasMore, sentinelRef, showMore } = useProgressiveSlice(
    filteredOfflineTracks.length,
    `${formatFilter}:${searchQuery}`,
    36,
    40,
    jumpTargetIndex >= 0 ? jumpTargetIndex + 1 : 0,
    listScrollRef
  );
  const visibleTracks = filteredOfflineTracks.slice(0, visibleCount);

  const syncScrollMetrics = useCallback(() => {
    const scroller = listScrollRef.current;
    const rail = railRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const scrollTop = Math.max(0, Math.min(scroller.scrollTop, maxScroll));
    const railHeight = rail ? rail.clientHeight : scroller.clientHeight;
    setScrollMetrics((prev) => {
      if (
        Math.abs(prev.scrollTop - scrollTop) < 0.5 &&
        Math.abs(prev.maxScroll - maxScroll) < 0.5 &&
        Math.abs(prev.railHeight - railHeight) < 0.5
      ) {
        return prev;
      }
      return { scrollTop, maxScroll, railHeight };
    });
  }, []);

  useEffect(() => {
    syncScrollMetrics();
    const scroller = listScrollRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncScrollMetrics());
    observer.observe(scroller);
    if (railRef.current) observer.observe(railRef.current);
    return () => observer.disconnect();
  }, [syncScrollMetrics, visibleTracks.length, isDesktop, filteredOfflineTracks.length]);

  useEffect(() => {
    return () => {
      if (swingResetTimerRef.current !== null) {
        window.clearTimeout(swingResetTimerRef.current);
      }
    };
  }, []);

  const handleListScroll = () => {
    const scroller = listScrollRef.current;
    if (!scroller) return;
    const delta = scroller.scrollTop - lastScrollTopRef.current;
    lastScrollTopRef.current = scroller.scrollTop;

    if (Math.abs(delta) > 0.5) {
      const nextTilt = Math.max(-14, Math.min(14, -delta * 0.55));
      setSwingDeg(nextTilt);
      if (swingResetTimerRef.current !== null) {
        window.clearTimeout(swingResetTimerRef.current);
      }
      swingResetTimerRef.current = window.setTimeout(() => {
        setSwingDeg(0);
      }, 140);
    }

    if (hasMore && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 160) {
      showMore();
    }
    syncScrollMetrics();
  };

  // Scrollbar geometry: Flagpole anchor at top -> cord/pole -> Mario Superman thumb
  const ROPE_START_Y = 26;
  const MIN_ROPE_LEN = 6;
  const THUMB_HEIGHT = 42;
  const BOTTOM_PAD = 10;
  const TOP_THUMB_Y = ROPE_START_Y + MIN_ROPE_LEN;
  const maxThumbY = Math.max(
    TOP_THUMB_Y,
    scrollMetrics.railHeight - THUMB_HEIGHT - BOTTOM_PAD
  );
  const travelPx = Math.max(0, maxThumbY - TOP_THUMB_Y);
  const canScroll = scrollMetrics.maxScroll > 1 && travelPx > 4;
  const scrollRatio = canScroll
    ? Math.max(0, Math.min(1, scrollMetrics.scrollTop / scrollMetrics.maxScroll))
    : 0;
  const thumbTop = TOP_THUMB_Y + scrollRatio * travelPx;
  const ropeHeight = Math.max(4, thumbTop + 3 - ROPE_START_Y);
  const approxCurrentRow =
    visibleTracks.length > 0
      ? Math.min(
          visibleTracks.length,
          Math.max(1, Math.round(scrollRatio * (visibleTracks.length - 1)) + 1)
        )
      : 0;

  const scrollToRailClientY = (clientY: number, grabOffsetPx: number) => {
    const scroller = listScrollRef.current;
    const rail = railRef.current;
    if (!scroller || !rail || !canScroll) return;
    const rect = rail.getBoundingClientRect();
    const targetThumbTop = clientY - rect.top - grabOffsetPx;
    const ratio = Math.max(0, Math.min(1, (targetThumbTop - TOP_THUMB_Y) / travelPx));
    scroller.scrollTop = ratio * scrollMetrics.maxScroll;
    if (hasMore && ratio > 0.72) {
      showMore();
    }
    syncScrollMetrics();
  };

  const handleSupermanRailPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!canScroll) return;
    e.preventDefault();
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const clickedOnThumb = localY >= thumbTop - 6 && localY <= thumbTop + THUMB_HEIGHT + 6;
    const grabOffsetPx = clickedOnThumb
      ? Math.max(4, Math.min(THUMB_HEIGHT - 4, localY - thumbTop))
      : THUMB_HEIGHT * 0.4;

    supermanDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      grabOffsetPx,
    };
    setIsDraggingSuperman(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if capture unsupported
    }
    scrollToRailClientY(e.clientY, grabOffsetPx);
  };

  const handleSupermanRailPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = supermanDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    scrollToRailClientY(e.clientY, drag.grabOffsetPx);
  };

  const handleSupermanRailPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = supermanDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    supermanDragRef.current.active = false;
    supermanDragRef.current.pointerId = null;
    setIsDraggingSuperman(false);
    setSwingDeg(0);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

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
      <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-slate-900 truncate">Danh sách nhạc</h1>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={scanningOffline}
              onClick={onScanDownloadsFolder}
              aria-label={scanningOffline ? 'Đang quét nhạc...' : 'Quét nhạc'}
              title={scanningOffline ? 'Đang quét nhạc...' : 'Quét nhạc'}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors shrink-0"
            >
              <FolderSearch className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={scanningOffline}
              onClick={onRefreshOffline}
              aria-label="Làm mới"
              title="Làm mới"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${scanningOffline ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sub-tabs: Danh sách & Thống kê */}
        <div
          role="tablist"
          aria-label="Chế độ xem danh sách nhạc"
          className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={offlineSubTab === 'list'}
            onClick={() => setOfflineSubTab('list')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              offlineSubTab === 'list'
                ? 'bg-white text-sky-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5 shrink-0" />
            <span>Danh sách</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              ({filteredOfflineTracks.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={offlineSubTab === 'stats'}
            onClick={() => setOfflineSubTab('stats')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              offlineSubTab === 'stats'
                ? 'bg-white text-sky-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>Thống kê</span>
            {formatFilter !== 'all' && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-sky-600 shrink-0"
                title="Đang áp dụng bộ lọc định dạng"
              />
            )}
          </button>
        </div>

        {scanningOffline && (
          <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3 space-y-2">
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
            <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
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
            </div>
          </div>
        )}

        {offlineSubTab === 'list' ? (
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Tìm bài hát theo tên, ca sĩ..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:border-sky-600"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus-within:border-sky-600">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label
                htmlFor="offline-sort-select"
                className="text-slate-500 font-medium hidden sm:inline whitespace-nowrap"
              >
                Sắp xếp:
              </label>
              <select
                id="offline-sort-select"
                aria-label="Sắp xếp"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as OfflineSortBy)}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none cursor-pointer pr-0.5"
              >
                <option value="recent">Gần đây</option>
                <option value="folder">Thư mục</option>
                <option value="name">Theo tên</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 p-3.5 space-y-2.5">
              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
                  {offlineTracks.length > 0 && (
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
                  )}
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

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Bộ lọc định dạng tệp</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {filteredOfflineTracks.length} / {offlineTracks.length} bài
                </span>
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
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setOfflineSubTab('list')}
                  className="w-full py-2 px-3 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors"
                >
                  Xem danh sách ({filteredOfflineTracks.length} bài)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {offlineSubTab === 'stats' ? null : filteredOfflineTracks.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <ListMusic className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {offlineTracks.length === 0
              ? 'Danh sách chưa có bài hát nào. Bấm biểu tượng Quét nhạc ở góc trên phải để thêm nhạc trên máy.'
              : 'Không có bài hát nào khớp với bộ lọc hiện tại.'}
          </p>
        </div>
      ) : (
        <div className="relative">
          {!isDesktop ? (
            <div
              ref={listScrollRef}
              onScroll={handleListScroll}
              className="tnhac-hide-scrollbar max-h-[454px] overflow-y-auto divide-y divide-slate-100 pr-8"
            >
              {visibleTracks.map((track, idx) => {
                const isActive = currentTrackId === track.id;
                const bitKhz = formatBitAndKhz(track);
                return (
                  <button
                    key={track.id}
                    data-track-id={track.id}
                    type="button"
                    onClick={(e) => {
                      const coverEl =
                        e.currentTarget.querySelector<HTMLElement>('[data-offline-cover="true"]');
                      const rect = coverEl?.getBoundingClientRect() ?? null;
                      const imgEl = coverEl?.querySelector('img');
                      const coverSrc = imgEl?.currentSrc || imgEl?.src || undefined;
                      onSelectTrackToPlay(track, rect, coverSrc);
                    }}
                    className={`tnhac-list-row w-full h-[64px] pl-1.5 pr-2 py-2 flex items-center gap-2 text-left transition-colors ${
                      isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <span className="min-w-[18px] text-[11px] font-mono text-slate-400 text-center tabular-nums shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div
                      data-offline-cover="true"
                      className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white"
                    >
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
            <div
              ref={listScrollRef}
              onScroll={handleListScroll}
              className="tnhac-hide-scrollbar max-h-[495px] overflow-y-auto overflow-x-auto pr-8"
            >
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs shadow-[0_1px_0_0_rgba(241,245,249,1)]">
                  <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                    <th className="py-3 pl-2.5 pr-1.5 w-8">#</th>
                    <th className="py-3 pl-1.5 pr-3">Bài hát</th>
                    <th className="py-3 px-3">Ca sĩ</th>
                    <th className="py-3 px-3 hidden md:table-cell">Thư mục</th>
                    <th className="py-3 px-3 text-right">Định dạng</th>
                    <th className="py-3 pl-3 pr-2 text-right">Thời gian</th>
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
                        onClick={(e) => {
                          const coverEl =
                            e.currentTarget.querySelector<HTMLElement>('[data-offline-cover="true"]');
                          const rect = coverEl?.getBoundingClientRect() ?? null;
                          const imgEl = coverEl?.querySelector('img');
                          const coverSrc = imgEl?.currentSrc || imgEl?.src || undefined;
                          onSelectTrackToPlay(track, rect, coverSrc);
                        }}
                        className={`tnhac-list-row h-[64px] cursor-pointer transition-colors ${
                          isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2 pl-2.5 pr-1.5 font-mono text-xs text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </td>
                        <td className="py-2 pl-1.5 pr-3 font-medium text-slate-900">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              data-offline-cover="true"
                              className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-white"
                            >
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
                        <td className="py-2 px-3 text-slate-600 max-w-[160px] lg:max-w-[220px] truncate">
                          {track.artist}
                        </td>
                        <td className="py-2 px-3 text-slate-500 hidden md:table-cell">
                          {track.album}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs text-slate-500">
                          {track.format}
                          {bitKhz ? ` · ${bitKhz}` : ''}
                        </td>
                        <td className="py-2 pl-3 pr-2 text-right font-mono text-xs text-slate-500 tabular-nums">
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

          {/* Custom Flush-Right Flagpole & Mario Climber Scrollbar */}
          <div
            ref={railRef}
            role="scrollbar"
            aria-label="Thanh cuộn danh sách nhạc Mario đu cột cờ"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={Math.max(1, filteredOfflineTracks.length)}
            aria-valuenow={approxCurrentRow}
            onPointerDown={handleSupermanRailPointerDown}
            onPointerMove={handleSupermanRailPointerMove}
            onPointerUp={handleSupermanRailPointerEnd}
            onPointerCancel={handleSupermanRailPointerEnd}
            className={`absolute top-0 right-0 bottom-0 z-20 w-8 select-none touch-none ${
              canScroll ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
            }`}
          >
            {/* Full Flagpole Shaft along right edge (x=21px) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[20px] top-[24px] bottom-2.5 w-[3px] rounded-full bg-gradient-to-r from-slate-300 via-white to-slate-400 border-x border-slate-400/50"
            />

            {/* Flagpole Base Pedestal */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[15px] bottom-1 w-[13px] h-[6px] rounded-[2px] bg-amber-600 border border-amber-900 shadow-2xs"
            />

            {/* Top Mario Flagpole Finial Ball & Pennant Flag */}
            <svg
              aria-hidden="true"
              width="32"
              height="26"
              viewBox="0 0 32 26"
              fill="none"
              className="pointer-events-none absolute top-0.5 right-0 drop-shadow-[0_1px_1px_rgba(15,23,42,0.18)]"
            >
              {/* Pole top segment */}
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
              {/* Green Mario Goal Flag fluttering to the left */}
              <path
                d={
                  isDraggingSuperman
                    ? 'M20 8.5L4.5 12.6L20 18.5Z'
                    : 'M20 8.5L5.5 13.5L20 18.8Z'
                }
                fill={isDraggingSuperman ? '#16A34A' : '#22C55E'}
                stroke="#15803D"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              {/* Flag inner emblem dot */}
              <circle cx="14.5" cy="13.6" r="1.8" fill="#FEF08A" />
              {/* Golden Flagpole Finial Ball */}
              <circle
                cx="21.5"
                cy="5"
                r="3.4"
                fill="#FACC15"
                stroke="#B45309"
                strokeWidth="1"
              />
              <circle cx="20.4" cy="3.9" r="1" fill="#FEF9C3" />
            </svg>

            {/* Dynamic Active Cord Highlight from Flagpole Top to Mario's Hand */}
            <svg
              aria-hidden="true"
              width="6"
              height={ropeHeight}
              viewBox={`0 0 6 ${ropeHeight}`}
              className="pointer-events-none absolute left-[18.5px] overflow-visible"
              style={{ top: `${ROPE_START_Y}px` }}
            >
              <line
                x1="3"
                y1="0"
                x2="3"
                y2={ropeHeight}
                stroke={isDraggingSuperman ? '#0284c7' : '#38bdf8'}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <line
                x1="3"
                y1="1"
                x2="3"
                y2={ropeHeight}
                stroke="#ffffff"
                strokeOpacity="0.7"
                strokeWidth="1"
                strokeDasharray="2.5 3"
              />
            </svg>

            {/* Draggable Mario Climber Hanging & Sliding on the Flagpole */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0"
              style={{
                top: `${thumbTop}px`,
                width: '32px',
                height: `${THUMB_HEIGHT}px`,
              }}
            >
              {isDraggingSuperman && filteredOfflineTracks.length > 0 && (
                <div className="absolute right-full mr-1.5 top-2 rounded-lg border border-sky-200 bg-white/95 px-2 py-0.5 text-[11px] font-mono font-bold text-sky-700 shadow-sm whitespace-nowrap tabular-nums">
                  {approxCurrentRow}/{filteredOfflineTracks.length}
                </div>
              )}

              {(() => {
                const marioStyle = appearance.seekbarMarioStyle || 'pixel-mario';
                if (marioStyle === 'star-mario') {
                  return (
                    <svg
                      width="32"
                      height="42"
                      viewBox="0 0 32 42"
                      fill="none"
                      style={{
                        transformOrigin: '21px 16px',
                        transform: `rotate(${(swingDeg * 0.7).toFixed(1)}deg) scale(${
                          isDraggingSuperman ? 1.1 : 1
                        })`,
                      }}
                      className="transition-transform duration-150 ease-out drop-shadow-[0_2px_4px_rgba(202,138,4,0.35)]"
                    >
                      <path
                        d="M21 6.5L24.1 13L31 14L25.9 18.9L27.2 25.8L21 22.5L14.8 25.8L16.1 18.9L11 14L17.9 13L21 6.5Z"
                        fill="#FACC15"
                        stroke="#B45309"
                        strokeWidth="1.5"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M21 8.8L22.9 12.8L27.1 13.4L24.1 16.3L24.8 20.5L21 18.5"
                        fill="#FEF08A"
                        opacity="0.65"
                      />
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
                    width="32"
                    height="42"
                    viewBox="0 0 32 42"
                    fill="none"
                    style={{
                      transformOrigin: '21px 5px',
                      transform: `rotate(${swingDeg.toFixed(1)}deg) scale(${
                        isDraggingSuperman ? 1.07 : 1
                      })`,
                    }}
                    className="transition-transform duration-150 ease-out drop-shadow-[0_2px_4px_rgba(15,23,42,0.24)]"
                  >
                    {/* Raised Upper Arm Reaching & Gripping Flagpole */}
                    <path
                      d="M16.5 16.5L21 6.5"
                      stroke={pal.shirt}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M16.5 16.5L21 6.5"
                      stroke="#0F172A"
                      strokeOpacity="0.22"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    {/* Top White Mario Glove on Pole */}
                    <circle
                      cx="21.2"
                      cy="5.8"
                      r="2.35"
                      fill="#FFFFFF"
                      stroke="#475569"
                      strokeWidth="0.85"
                    />

                    {/* Back Climbing Leg (tucked knee against pole) & Boot */}
                    <path
                      d="M16 25.5L20 28.5L17.6 33"
                      stroke={pal.overallsDark}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="15.8"
                      y="32"
                      width="4.2"
                      height="2.4"
                      rx="1.1"
                      fill={pal.shoe}
                      stroke="#0F172A"
                      strokeWidth="0.65"
                    />

                    {/* Front Extended Leg & Mario Boot */}
                    <path
                      d="M12.6 25.5L11.5 31.8L12.6 36"
                      stroke={pal.overalls}
                      strokeWidth="3.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="11"
                      y="35"
                      width="4.5"
                      height="2.5"
                      rx="1.2"
                      fill={pal.shoe}
                      stroke="#0F172A"
                      strokeWidth="0.65"
                    />

                    {/* Shirt Torso */}
                    <rect
                      x="10.2"
                      y="15.2"
                      width="8.4"
                      height="5.4"
                      rx="1.8"
                      fill={pal.shirt}
                      stroke="#0F172A"
                      strokeWidth="0.7"
                    />

                    {/* Classic Mario Overalls + Straps + Gold Buttons */}
                    <rect
                      x="10.6"
                      y="17.2"
                      width="7.8"
                      height="8.6"
                      rx="1.6"
                      fill={pal.overalls}
                      stroke="#0F172A"
                      strokeWidth="0.7"
                    />
                    <rect x="11.6" y="15.3" width="1.6" height="3" fill={pal.overalls} />
                    <rect x="15.6" y="15.3" width="1.6" height="3" fill={pal.overalls} />
                    <circle cx="12.4" cy="19.2" r="0.9" fill={pal.button} />
                    <circle cx="16.4" cy="19.2" r="0.9" fill={pal.button} />

                    {/* Lower Arm Hugging Flagpole + White Mario Glove */}
                    <path
                      d="M15.4 18.6L20.4 20.5"
                      stroke={pal.shirt}
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="20.8"
                      cy="20.6"
                      r="2.15"
                      fill="#FFFFFF"
                      stroke="#475569"
                      strokeWidth="0.8"
                    />

                    {/* Mario Head Facing Right Toward the Flagpole */}
                    <rect
                      x="9.8"
                      y="10.2"
                      width="9"
                      height="5.4"
                      rx="2"
                      fill="#FDBA74"
                      stroke="#0F172A"
                      strokeWidth="0.7"
                    />
                    {/* Sideburn / Brown Hair */}
                    <rect x="9.1" y="10.3" width="2.2" height="3.2" rx="0.8" fill="#78350F" />
                    {/* Iconic Round Nose */}
                    <rect
                      x="17.8"
                      y="11.8"
                      width="2.6"
                      height="2.2"
                      rx="1.1"
                      fill="#FB923C"
                      stroke="#0F172A"
                      strokeWidth="0.6"
                    />
                    {/* Eye */}
                    <rect x="15.7" y="10.9" width="1.35" height="2" rx="0.65" fill="#0F172A" />
                    {/* Mustache */}
                    <rect x="14.5" y="13.6" width="4.4" height="1.35" rx="0.65" fill="#451A03" />

                    {/* Classic Cap + Visor Pointing Right */}
                    <path
                      d="M8.8 9.8C8.8 6.4 11.4 4.6 14.6 4.6C17.8 4.6 19.8 6.5 19.8 9.8H8.8Z"
                      fill={pal.cap}
                      stroke="#0F172A"
                      strokeWidth="0.7"
                    />
                    <rect
                      x="13.8"
                      y="8.4"
                      width="7.4"
                      height="2"
                      rx="1"
                      fill={pal.capShade}
                      stroke="#0F172A"
                      strokeWidth="0.65"
                    />
                    {/* Cap White Circle & M / L */}
                    <circle
                      cx="14.7"
                      cy="7"
                      r="1.75"
                      fill="#FFFFFF"
                      stroke={pal.capShade}
                      strokeWidth="0.4"
                    />
                    {marioStyle === 'luigi' ? (
                      <path
                        d="M14.2 6.2V7.8H15.4"
                        stroke={pal.badge}
                        strokeWidth="0.85"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <path
                        d="M13.8 7.7V6.4L14.7 7.2L15.6 6.4V7.7"
                        stroke={pal.badge}
                        strokeWidth="0.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </svg>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
