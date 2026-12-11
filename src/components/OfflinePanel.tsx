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
  Check,
  ChevronDown,
  Folder,
  FolderOpen,
  FolderSearch,
  ListMusic,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useIsDesktop, useIsLandscapeScroll, useProgressiveSlice } from '../hooks/useViewport';
import type {
  AppearanceSettings,
  FormatFilter,
  OfflineSortBy,
  Track,
} from '../types/music';
import {
  formatBitAndKhz,
  formatTime,
  isHiFiTrack,
  isHiResAudio,
  resolveTrackFolderName,
} from '../utils/format';
import { playUiSound } from '../utils/uiSounds';
import { triggerListRowTapGlow } from '../utils/tapEffects';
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

type OfflineSubTab = 'list' | 'stats' | 'folder';
const SUB_TAB_ORDER: OfflineSubTab[] = ['list', 'stats', 'folder'];

interface OfflinePanelProps {
  isActive?: boolean;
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
    coverSrc?: string,
    folderName?: string,
    sourceCoverImg?: HTMLImageElement | null
  ) => void;
}

export const OfflinePanel = memo(function OfflinePanel({
  isActive: isPanelActive = true,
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
  const isLandscapeScroll = useIsLandscapeScroll();
  const useWholePageScroll = isLandscapeScroll;
  const [offlineSubTab, setOfflineSubTab] = useState<OfflineSubTab>('list');
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const [folderCoverSeed, setFolderCoverSeed] = useState(0);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const swipeAreaRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const [tabSwipeOffsetX, setTabSwipeOffsetX] = useState(0);
  const [isTabSwipingX, setIsTabSwipingX] = useState(false);
  const tabSuppressClickUntilRef = useRef(0);
  const tabSwipeRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    locked: 'none' | 'x' | 'y';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    locked: 'none',
  });

  const [folderTracksLimit, setFolderTracksLimit] = useState(20);
  const [mobileWindow, setMobileWindow] = useState({ start: 0, count: 14 });
  const [canScroll, setCanScroll] = useState(false);
  const scrollMetricsRef = useRef({
    scrollTop: 0,
    maxScroll: 0,
    railHeight: 454,
  });
  const [isDraggingSuperman, setIsDraggingSuperman] = useState(false);
  const isDraggingSupermanRef = useRef(false);
  const swingDegRef = useRef(0);
  const lastScrollTopRef = useRef(0);
  const swingResetTimerRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const railThumbElRef = useRef<HTMLDivElement | null>(null);
  const railRopeWrapElRef = useRef<HTMLDivElement | null>(null);
  const railSwingElRef = useRef<SVGSVGElement | null>(null);
  const railBadgeTextElRef = useRef<HTMLDivElement | null>(null);
  const supermanDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    grabOffsetPx: number;
  }>({ active: false, pointerId: null, grabOffsetPx: 14 });

  const activeFormatOption = useMemo(
    () => offlineFormatOptions.find((f) => f.id === formatFilter) || null,
    [offlineFormatOptions, formatFilter]
  );
  const listTabLabel =
    formatFilter === 'all' || !activeFormatOption ? 'Tất cả' : activeFormatOption.label;

  const showStatsTab = offlineSubTab === 'stats' || isTabSwipingX || tabSwipeOffsetX !== 0;
  const showFolderTab = offlineSubTab === 'folder' || isTabSwipingX || tabSwipeOffsetX !== 0;

  useEffect(() => {
    if (offlineSubTab === 'folder') {
      setFolderCoverSeed((prev) => prev + 1);
    }
  }, [offlineSubTab]);

  const folderCount = useMemo(() => {
    const names = new Set<string>();
    for (const track of filteredOfflineTracks) {
      names.add(resolveTrackFolderName(track));
    }
    return names.size;
  }, [filteredOfflineTracks]);

  const folderGroups = useMemo(() => {
    if (!showFolderTab) return [];
    void folderCoverSeed;
    const map = new Map<string, Track[]>();
    for (const track of filteredOfflineTracks) {
      const folderName = resolveTrackFolderName(track);
      const bucket = map.get(folderName);
      if (bucket) {
        bucket.push(track);
      } else {
        map.set(folderName, [track]);
      }
    }
    return Array.from(map.entries())
      .map(([name, tracks]) => {
        const withCover = tracks.filter((t) => Boolean(t.coverUrl?.trim()));
        const pool = withCover.length > 0 ? withCover : tracks;
        const coverTrack = pool[Math.floor(Math.random() * pool.length)] || tracks[0];
        return {
          name,
          tracks,
          coverTrack,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' }));
  }, [filteredOfflineTracks, folderCoverSeed, showFolderTab]);

  useEffect(() => {
    if (!showFolderTab) return;
    if (folderGroups.length === 0) {
      if (selectedFolder !== '') setSelectedFolder('');
      return;
    }
    if (!folderGroups.some((g) => g.name === selectedFolder)) {
      setSelectedFolder(folderGroups[0].name);
    }
  }, [folderGroups, selectedFolder, showFolderTab]);

  const activeFolderGroup = useMemo(
    () => folderGroups.find((g) => g.name === selectedFolder) || folderGroups[0] || null,
    [folderGroups, selectedFolder]
  );

  const jumpTargetIndex = useMemo(() => {
    if (!jumpToTrack?.trackId) return -1;
    return filteredOfflineTracks.findIndex((t) => t.id === jumpToTrack.trackId);
  }, [filteredOfflineTracks, jumpToTrack]);

  const usePagedSlice = isDesktop || useWholePageScroll;
  const { visibleCount, hasMore, sentinelRef, showMore } = useProgressiveSlice(
    usePagedSlice ? filteredOfflineTracks.length : 0,
    `${formatFilter}:${searchQuery}`,
    useWholePageScroll ? 24 : 18,
    useWholePageScroll ? 32 : 24,
    usePagedSlice && jumpTargetIndex >= 0 ? jumpTargetIndex + 1 : 0,
    useWholePageScroll ? undefined : listScrollRef
  );
  const visibleTracks = usePagedSlice
    ? filteredOfflineTracks.slice(0, visibleCount)
    : filteredOfflineTracks;

  const ROPE_START_Y = 26;
  const MIN_ROPE_LEN = 6;
  const THUMB_HEIGHT = 42;
  const BOTTOM_PAD = 10;
  const TOP_THUMB_Y = ROPE_START_Y + MIN_ROPE_LEN;

  const visibleTracksLengthRef = useRef(visibleTracks.length);
  visibleTracksLengthRef.current = visibleTracks.length;
  const filteredTracksLengthRef = useRef(filteredOfflineTracks.length);
  filteredTracksLengthRef.current = filteredOfflineTracks.length;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const marioStyleRef = useRef(appearance.seekbarMarioStyle || 'pixel-mario');
  marioStyleRef.current = appearance.seekbarMarioStyle || 'pixel-mario';

  const applyMarioRailDom = useCallback(() => {
    const scroller = listScrollRef.current;
    const rail = railRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const scrollTop = Math.max(0, Math.min(scroller.scrollTop, maxScroll));
    const railHeight = rail ? rail.clientHeight : scroller.clientHeight;
    scrollMetricsRef.current = { scrollTop, maxScroll, railHeight };

    const maxThumbY = Math.max(TOP_THUMB_Y, railHeight - THUMB_HEIGHT - BOTTOM_PAD);
    const travelPx = Math.max(0, maxThumbY - TOP_THUMB_Y);
    const nextCanScroll = maxScroll > 1 && travelPx > 4;
    setCanScroll((prev) => (prev === nextCanScroll ? prev : nextCanScroll));

    const ratio = nextCanScroll ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;
    const thumbTop = TOP_THUMB_Y + ratio * travelPx;
    const ropeHeight = Math.max(4, thumbTop + 3 - ROPE_START_Y);

    if (!isDesktopRef.current) {
      const approxVisibleRows = Math.max(8, Math.ceil((scroller.clientHeight || 560) / 64));
      const desiredStart = Math.max(0, Math.floor(scrollTop / 64) - 6);
      const desiredCount = approxVisibleRows + 12;
      setMobileWindow((prev) => {
        if (
          prev.count === desiredCount &&
          Math.abs(prev.start - desiredStart) < 4 &&
          !(desiredStart === 0 && prev.start !== 0)
        ) {
          return prev;
        }
        return { start: desiredStart, count: desiredCount };
      });
    }

    if (railThumbElRef.current) {
      railThumbElRef.current.style.transform = `translate3d(0, ${thumbTop.toFixed(1)}px, 0)`;
    }
    if (railRopeWrapElRef.current) {
      railRopeWrapElRef.current.style.height = `${ropeHeight.toFixed(1)}px`;
    }
    if (railSwingElRef.current) {
      const deg =
        marioStyleRef.current === 'star-mario' ? swingDegRef.current * 0.7 : swingDegRef.current;
      const scale = isDraggingSupermanRef.current
        ? marioStyleRef.current === 'star-mario'
          ? 1.1
          : 1.07
        : 1;
      railSwingElRef.current.style.transform = `rotate(${deg.toFixed(1)}deg) scale(${scale})`;
    }
    const visLen = visibleTracksLengthRef.current;
    const approxRow =
      visLen > 0 ? Math.min(visLen, Math.max(1, Math.round(ratio * (visLen - 1)) + 1)) : 0;
    if (rail) {
      rail.setAttribute('aria-valuenow', String(approxRow));
    }
    if (railBadgeTextElRef.current && filteredTracksLengthRef.current > 0) {
      railBadgeTextElRef.current.textContent = `${approxRow}/${filteredTracksLengthRef.current}`;
    }
  }, [TOP_THUMB_Y]);

  const scheduleMarioRailSync = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      applyMarioRailDom();
    });
  }, [applyMarioRailDom]);

  useEffect(() => {
    if (!isPanelActive || offlineSubTab !== 'list') return;
    scheduleMarioRailSync();
    const scroller = listScrollRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => scheduleMarioRailSync());
    observer.observe(scroller);
    if (railRef.current) observer.observe(railRef.current);
    return () => observer.disconnect();
  }, [
    isPanelActive,
    scheduleMarioRailSync,
    visibleTracks.length,
    isDesktop,
    filteredOfflineTracks.length,
    offlineSubTab,
  ]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sortMenuOpen]);

  useEffect(() => {
    return () => {
      if (swingResetTimerRef.current !== null) {
        window.clearTimeout(swingResetTimerRef.current);
      }
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setFolderTracksLimit(28);
  }, [selectedFolder, formatFilter, searchQuery]);

  useEffect(() => {
    setMobileWindow((prev) => ({ start: 0, count: prev.count }));
    if (listScrollRef.current && !isDesktopRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [formatFilter, searchQuery, sortBy]);

  const handleListScroll = () => {
    const scroller = listScrollRef.current;
    if (!scroller) return;
    const delta = scroller.scrollTop - lastScrollTopRef.current;
    lastScrollTopRef.current = scroller.scrollTop;

    if (Math.abs(delta) > 0.5) {
      swingDegRef.current = Math.max(-14, Math.min(14, -delta * 0.55));
      if (swingResetTimerRef.current !== null) {
        window.clearTimeout(swingResetTimerRef.current);
      }
      swingResetTimerRef.current = window.setTimeout(() => {
        swingDegRef.current = 0;
        scheduleMarioRailSync();
      }, 140);
    }

    if (isDesktop && hasMore && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 160) {
      showMore();
    }
    scheduleMarioRailSync();
  };

  // Horizontal tab swipe across: Tất cả <-> Thống kê <-> Thư mục
  const resetTabSwipe = () => {
    tabSwipeRef.current.active = false;
    tabSwipeRef.current.pointerId = null;
    tabSwipeRef.current.locked = 'none';
    setIsTabSwipingX(false);
    setTabSwipeOffsetX(0);
  };

  const handleTabAreaPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target) {
      if (target.closest('input, textarea, select, [data-no-tab-swipe="true"]')) return;
      const horizTableScroller = target.closest('[data-horiz-table-scroll="true"]') as HTMLElement | null;
      if (horizTableScroller && horizTableScroller.scrollWidth > horizTableScroller.clientWidth + 4) {
        return;
      }
    }
    tabSwipeRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      startTime: performance.now(),
      locked: 'none',
    };
    setIsTabSwipingX(false);
  };

  const handleTabAreaPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = tabSwipeRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.lastX = e.clientX;

    if (g.locked === 'none') {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        g.locked = 'x';
        setIsTabSwipingX(true);
      } else {
        g.locked = 'y';
        setIsTabSwipingX(false);
        setTabSwipeOffsetX(0);
        return;
      }
    }

    if (g.locked === 'x') {
      const curIdx = SUB_TAB_ORDER.indexOf(offlineSubTab);
      let dampedDx = dx;
      if ((curIdx === 0 && dx > 0) || (curIdx === SUB_TAB_ORDER.length - 1 && dx < 0)) {
        dampedDx = dx * 0.25;
      }
      const maxWidth = swipeAreaRef.current?.clientWidth || 320;
      setTabSwipeOffsetX(Math.max(-maxWidth, Math.min(maxWidth, dampedDx)));
    }
  };

  const handleTabAreaPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = tabSwipeRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const dx = g.lastX - g.startX;
    const elapsed = Math.max(1, performance.now() - g.startTime);
    const velocityX = Math.abs(dx) / elapsed;
    const wasLockedX = g.locked === 'x';

    resetTabSwipe();

    if (wasLockedX) {
      tabSuppressClickUntilRef.current = Date.now() + 240;
      const curIdx = SUB_TAB_ORDER.indexOf(offlineSubTab);
      const containerW = swipeAreaRef.current?.clientWidth || 320;
      const triggered =
        Math.abs(dx) >= Math.min(72, containerW * 0.2) ||
        (Math.abs(dx) >= 32 && velocityX >= 0.36);

      if (triggered) {
        if (dx < 0 && curIdx < SUB_TAB_ORDER.length - 1) {
          setOfflineSubTab(SUB_TAB_ORDER[curIdx + 1]);
        } else if (dx > 0 && curIdx > 0) {
          setOfflineSubTab(SUB_TAB_ORDER[curIdx - 1]);
        }
      }
    }
  };

  const handleTabAreaClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() < tabSuppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const getRailGeometry = () => {
    const { scrollTop, maxScroll, railHeight } = scrollMetricsRef.current;
    const maxThumbY = Math.max(TOP_THUMB_Y, railHeight - THUMB_HEIGHT - BOTTOM_PAD);
    const travelPx = Math.max(0, maxThumbY - TOP_THUMB_Y);
    const ratio = maxScroll > 1 && travelPx > 4 ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;
    const thumbTop = TOP_THUMB_Y + ratio * travelPx;
    return { maxScroll, travelPx, thumbTop };
  };

  const scrollToRailClientY = (clientY: number, grabOffsetPx: number) => {
    const scroller = listScrollRef.current;
    const rail = railRef.current;
    if (!scroller || !rail || !canScroll) return;
    const { maxScroll, travelPx } = getRailGeometry();
    if (travelPx <= 4 || maxScroll <= 1) return;
    const rect = rail.getBoundingClientRect();
    const targetThumbTop = clientY - rect.top - grabOffsetPx;
    const ratio = Math.max(0, Math.min(1, (targetThumbTop - TOP_THUMB_Y) / travelPx));
    scroller.scrollTop = ratio * maxScroll;
    if (hasMore && ratio > 0.72) {
      showMore();
    }
    applyMarioRailDom();
  };

  const handleSupermanRailPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!canScroll) return;
    e.preventDefault();
    const rail = railRef.current;
    if (!rail) return;
    const { thumbTop } = getRailGeometry();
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
    isDraggingSupermanRef.current = true;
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
    isDraggingSupermanRef.current = false;
    swingDegRef.current = 0;
    setIsDraggingSuperman(false);
    applyMarioRailDom();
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
      const root = listScrollRef.current || sectionRef.current;
      if (!root) return;
      if (!isDesktop && !useWholePageScroll && listScrollRef.current) {
        const scroller = listScrollRef.current;
        const targetTop = Math.max(0, jumpTargetIndex * 64 - scroller.clientHeight / 2 + 32);
        scroller.scrollTop = targetTop;
        applyMarioRailDom();
        return;
      }
      const escapedId =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(jumpToTrack.trackId)
          : jumpToTrack.trackId.replace(/"/g, '\\"');
      const targetEl = root.querySelector<HTMLElement>(`[data-track-id="${escapedId}"]`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpToTrack, jumpTargetIndex, isDesktop, useWholePageScroll, applyMarioRailDom]);

  const {
    hiResCount,
    hiFiCount,
    losslessPct,
    hiResPct,
    k320Pct,
    otherPct,
  } = useMemo(() => {
    if (!showStatsTab || offlineTracks.length === 0) {
      return {
        hiResCount: 0,
        hiFiCount: 0,
        losslessPct: 0,
        hiResPct: 0,
        k320Pct: 0,
        otherPct: 0,
      };
    }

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
  }, [offlineTracks, showStatsTab]);

  const activeSubIdx = SUB_TAB_ORDER.indexOf(offlineSubTab);

  const renderTrackTableOrRows = (
    items: Track[],
    opts: { withMarioRail: boolean; includeShowMore?: boolean; folderName?: string }
  ) => {
    if (items.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
          <ListMusic className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {offlineTracks.length === 0
              ? 'Danh sách chưa có bài hát nào. Bấm biểu tượng Quét nhạc ở góc trên phải để thêm nhạc trên máy.'
              : 'Không có bài hát nào khớp với bộ lọc hiện tại.'}
          </p>
        </div>
      );
    }

    const showMarioRail = opts.withMarioRail && !useWholePageScroll;
    const useMobileWindow = !isDesktop && !useWholePageScroll && showMarioRail && items.length > 28;
    const startIdx = useMobileWindow ? Math.min(items.length, mobileWindow.start) : 0;
    const endIdx = useMobileWindow
      ? Math.min(items.length, startIdx + mobileWindow.count)
      : items.length;
    const renderedMobileItems = useMobileWindow ? items.slice(startIdx, endIdx) : items;
    const topSpacerPx = useMobileWindow ? startIdx * 64 : 0;
    const bottomSpacerPx = useMobileWindow ? Math.max(0, (items.length - endIdx) * 64) : 0;

    return (
      <div className={useWholePageScroll ? 'relative flex flex-col' : 'relative flex-1 min-h-0 flex flex-col overflow-hidden'}>
        {!isDesktop ? (
          <div
            ref={showMarioRail ? listScrollRef : undefined}
            onScroll={showMarioRail ? handleListScroll : undefined}
            className={
              useWholePageScroll
                ? 'px-0.5'
                : `tnhac-hide-scrollbar flex-1 min-h-0 overflow-y-auto ${
                    showMarioRail ? 'pr-8' : 'pr-1'
                  }`
            }
          >
            {topSpacerPx > 0 && <div aria-hidden="true" style={{ height: `${topSpacerPx}px` }} />}
            <div className="divide-y divide-white/45">
              {renderedMobileItems.map((track, localIdx) => {
                const idx = startIdx + localIdx;
                const isActive = currentTrackId === track.id;
                const bitKhz = formatBitAndKhz(track);
                return (
                  <button
                    key={track.id}
                    data-track-id={track.id}
                    type="button"
                    onClick={(e) => {
                      playUiSound('select');
                      const rowEl = e.currentTarget;
                      triggerListRowTapGlow(rowEl, e.clientX, e.clientY);
                      const coverBox = rowEl.querySelector(
                        '[data-offline-cover="true"]'
                      ) as HTMLElement | null;
                      const sourceCoverRect = coverBox ? coverBox.getBoundingClientRect() : null;
                      const coverImg = coverBox?.querySelector('img') as HTMLImageElement | null;
                      const coverSrc = coverImg?.currentSrc || coverImg?.getAttribute('src') || '';
                      onSelectTrackToPlay(track, sourceCoverRect, coverSrc, opts.folderName, coverImg);
                    }}
                    className={`tnhac-list-row tnhac-row-press w-full h-[64px] pl-1.5 pr-2 py-2 flex items-center gap-2 text-left ${
                      isActive ? 'bg-sky-100/55' : 'hover:bg-white/45'
                    }`}
                  >
                    <span className="min-w-[18px] text-[11px] font-mono text-slate-500 text-center tabular-nums shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div
                      data-offline-cover="true"
                      className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/75 shrink-0 bg-white/70 shadow-2xs"
                    >
                      <TrackCoverImage
                        track={track}
                        appearance={appearance}
                        alt={track.title}
                        variant="list"
                        suspended={!isPanelActive}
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
                      <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-600">
                        <span className="min-w-0 truncate">{track.artist}</span>
                        {bitKhz ? (
                          <span className="font-mono text-[11px] text-sky-700 shrink-0">
                            {bitKhz}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-500 shrink-0 tabular-nums">
                      {track.duration > 0 ? formatTime(track.duration) : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
            {bottomSpacerPx > 0 && <div aria-hidden="true" style={{ height: `${bottomSpacerPx}px` }} />}
            {useWholePageScroll && opts.includeShowMore && hasMore && (
              <div ref={sentinelRef} className="p-4 text-center border-t border-white/40">
                <button
                  type="button"
                  onClick={showMore}
                  className="text-xs font-semibold text-sky-700 hover:underline px-3 py-1.5 rounded-lg"
                >
                  Tải thêm ({filteredOfflineTracks.length - visibleCount} bài còn lại)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            ref={showMarioRail ? listScrollRef : undefined}
            onScroll={showMarioRail ? handleListScroll : undefined}
            data-horiz-table-scroll="true"
            className={
              useWholePageScroll
                ? 'overflow-x-auto'
                : `tnhac-hide-scrollbar flex-1 min-h-0 overflow-y-auto overflow-x-auto ${
                    showMarioRail ? 'pr-8' : 'pr-1'
                  }`
            }
          >
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 tnhac-glass-3d-sub">
                <tr className="border-b border-white/50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pl-2.5 pr-1.5 w-8">#</th>
                  <th className="py-2.5 pl-1.5 pr-3">Bài hát</th>
                  <th className="py-2.5 px-3">Ca sĩ</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Thư mục</th>
                  <th className="py-2.5 px-3 text-right">Chất lượng</th>
                  <th className="py-2.5 pl-3 pr-2 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/40 text-sm">
                {items.map((track, idx) => {
                  const isActive = currentTrackId === track.id;
                  const bitKhz = formatBitAndKhz(track);
                  return (
                    <tr
                      key={track.id}
                      data-track-id={track.id}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.currentTarget.click();
                        }
                      }}
                      onClick={(e) => {
                        playUiSound('select');
                        const rowEl = e.currentTarget;
                        triggerListRowTapGlow(rowEl, e.clientX, e.clientY);
                        const coverBox = rowEl.querySelector(
                          '[data-offline-cover="true"]'
                        ) as HTMLElement | null;
                        const sourceCoverRect = coverBox ? coverBox.getBoundingClientRect() : null;
                        const coverImg = coverBox?.querySelector('img') as HTMLImageElement | null;
                        const coverSrc = coverImg?.currentSrc || coverImg?.getAttribute('src') || '';
                        onSelectTrackToPlay(track, sourceCoverRect, coverSrc, opts.folderName, coverImg);
                      }}
                      className={`tnhac-list-row tnhac-row-press h-[64px] cursor-pointer ${
                        isActive ? 'bg-sky-100/55' : 'hover:bg-white/45'
                      }`}
                    >
                      <td className="py-2 pl-2.5 pr-1.5 font-mono text-xs text-slate-500 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2 pl-1.5 pr-3 font-medium text-slate-900">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            data-offline-cover="true"
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/75 shrink-0 bg-white/70"
                          >
                            <TrackCoverImage
                              track={track}
                              appearance={appearance}
                              alt={track.title}
                              variant="list"
                              suspended={!isPanelActive}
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
                        {resolveTrackFolderName(track)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-sky-700 whitespace-nowrap">
                        {bitKhz || track.format}
                      </td>
                      <td className="py-2 pl-3 pr-2 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {track.duration > 0 ? formatTime(track.duration) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {opts.includeShowMore && hasMore && (
              <div ref={sentinelRef} className="p-4 text-center border-t border-white/40">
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

        {showMarioRail && (
          <div
            ref={railRef}
            data-no-tab-swipe="true"
            role="scrollbar"
            aria-label="Thanh cuộn danh sách nhạc Mario đu cột cờ"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={Math.max(1, filteredOfflineTracks.length)}
            aria-valuenow={1}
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
              <circle cx="14.5" cy="13.6" r="1.8" fill="#FEF08A" />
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
            <div
              ref={railRopeWrapElRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-[18.5px] overflow-hidden"
              style={{
                top: `${ROPE_START_Y}px`,
                width: '6px',
                height: `${MIN_ROPE_LEN + 3}px`,
              }}
            >
              <svg width="6" height="100%" className="block">
                <line
                  x1="3"
                  y1="0"
                  x2="3"
                  y2="100%"
                  stroke={isDraggingSuperman ? '#0284c7' : '#38bdf8'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="3"
                  y1="1"
                  x2="3"
                  y2="100%"
                  stroke="#ffffff"
                  strokeOpacity="0.7"
                  strokeWidth="1"
                  strokeDasharray="2.5 3"
                />
              </svg>
            </div>

            {/* Draggable Mario Climber Hanging & Sliding on the Flagpole */}
            <div
              ref={railThumbElRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 will-change-transform"
              style={{
                transform: `translate3d(0, ${TOP_THUMB_Y}px, 0)`,
                width: '32px',
                height: `${THUMB_HEIGHT}px`,
              }}
            >
              {isDraggingSuperman && filteredOfflineTracks.length > 0 && (
                <div
                  ref={railBadgeTextElRef}
                  className="absolute right-full mr-1.5 top-2 rounded-lg border border-sky-200 bg-white/95 px-2 py-0.5 text-[11px] font-mono font-bold text-sky-700 shadow-sm whitespace-nowrap tabular-nums"
                >
                  1/{filteredOfflineTracks.length}
                </div>
              )}

              {(() => {
                const marioStyle = appearance.seekbarMarioStyle || 'pixel-mario';
                if (marioStyle === 'star-mario') {
                  return (
                    <svg
                      ref={railSwingElRef}
                      width="32"
                      height="42"
                      viewBox="0 0 32 42"
                      fill="none"
                      style={{
                        transformOrigin: '21px 16px',
                        transform: `rotate(0deg) scale(${isDraggingSuperman ? 1.1 : 1})`,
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
                    ref={railSwingElRef}
                    width="32"
                    height="42"
                    viewBox="0 0 32 42"
                    fill="none"
                    style={{
                      transformOrigin: '21px 5px',
                      transform: `rotate(0deg) scale(${isDraggingSuperman ? 1.07 : 1})`,
                    }}
                    className="transition-transform duration-150 ease-out drop-shadow-[0_2px_4px_rgba(15,23,42,0.24)]"
                  >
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
                    <circle
                      cx="21.2"
                      cy="5.8"
                      r="2.35"
                      fill="#FFFFFF"
                      stroke="#475569"
                      strokeWidth="0.85"
                    />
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
                    <rect x="9.1" y="10.3" width="2.2" height="3.2" rx="0.8" fill="#78350F" />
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
                    <rect x="15.7" y="10.9" width="1.35" height="2" rx="0.65" fill="#0F172A" />
                    <rect x="14.5" y="13.6" width="4.4" height="1.35" rx="0.65" fill="#451A03" />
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
        )}
      </div>
    );
  };

  return (
    <section
      ref={sectionRef}
      style={surfaceStyle}
      className={
        useWholePageScroll
          ? 'rounded-2xl tnhac-glass-3d-panel overflow-hidden'
          : 'flex-1 min-h-0 flex flex-col rounded-2xl tnhac-glass-3d-panel overflow-hidden'
      }
    >
      {/* Fixed Top Header: Title + Actions + Single-Row Tabs */}
      <div className="tnhac-landscape-offline-header shrink-0 px-3.5 sm:px-6 pt-3 pb-2.5 sm:py-4 border-b border-white/50 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">Danh sách nhạc</h1>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={scanningOffline}
              onClick={() => {
                playUiSound('tap');
                onScanDownloadsFolder();
              }}
              aria-label={scanningOffline ? 'Đang quét nhạc...' : 'Quét nhạc'}
              title={scanningOffline ? 'Đang quét nhạc...' : 'Quét nhạc'}
              className="tnhac-btn-press w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 shrink-0 shadow-xs"
            >
              <FolderSearch className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={scanningOffline}
              onClick={() => {
                playUiSound('tap');
                onRefreshOffline();
              }}
              aria-label="Làm mới"
              title="Làm mới"
              className="tnhac-btn-press w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl tnhac-glass-3d-sub text-slate-700 hover:text-sky-700 disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${scanningOffline ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Single-Row Sub-Tabs: Tất cả | Thống kê | Thư mục */}
        <div
          role="tablist"
          aria-label="Chế độ xem danh sách nhạc"
          className="grid grid-cols-3 gap-1 rounded-xl tnhac-glass-3d-sub p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={offlineSubTab === 'list'}
            onClick={() => {
              playUiSound('tap');
              setOfflineSubTab('list');
            }}
            className={`tnhac-btn-press inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap min-w-0 ${
              offlineSubTab === 'list'
                ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{listTabLabel}</span>
            <span className="font-mono text-[10px] sm:text-[11px] opacity-80 tabular-nums shrink-0">
              ({filteredOfflineTracks.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={offlineSubTab === 'stats'}
            onClick={() => {
              playUiSound('tap');
              setOfflineSubTab('stats');
            }}
            className={`tnhac-btn-press inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap min-w-0 ${
              offlineSubTab === 'stats'
                ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Thống kê</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={offlineSubTab === 'folder'}
            onClick={() => {
              playUiSound('tap');
              setOfflineSubTab('folder');
            }}
            className={`tnhac-btn-press inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap min-w-0 ${
              offlineSubTab === 'folder'
                ? 'bg-white/90 text-sky-700 shadow-xs border border-white/85'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Thư mục</span>
            <span className="font-mono text-[10px] sm:text-[11px] opacity-80 tabular-nums shrink-0">
              ({folderCount})
            </span>
          </button>
        </div>

        {scanningOffline && (
          <div className="rounded-xl tnhac-glass-3d-sub p-2.5 space-y-1.5">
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
      </div>

      {/* Horizontal Swipeable Viewport for Tất cả <-> Thống kê <-> Thư mục */}
      <div
        ref={swipeAreaRef}
        onPointerDown={handleTabAreaPointerDown}
        onPointerMove={handleTabAreaPointerMove}
        onPointerUp={handleTabAreaPointerEnd}
        onPointerCancel={resetTabSwipe}
        onClickCapture={handleTabAreaClickCapture}
        style={{ touchAction: 'pan-y' }}
        className={useWholePageScroll ? 'relative overflow-hidden' : 'relative flex-1 min-h-0 overflow-hidden'}
      >
        <div
          className={`flex w-full ${useWholePageScroll ? 'items-start' : 'h-full'} ${
            isTabSwipingX || tabSwipeOffsetX !== 0 ? 'will-change-transform' : ''
          }`}
          style={{
            transform: `translate3d(calc(-${activeSubIdx * 100}% + ${tabSwipeOffsetX}px), 0, 0)`,
            transition: isTabSwipingX ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Tab 1: Tất cả / Selected Format */}
          <div
            className={
              useWholePageScroll
                ? offlineSubTab === 'list' || isTabSwipingX || tabSwipeOffsetX !== 0
                  ? 'w-full shrink-0 flex flex-col'
                  : 'w-full shrink-0 h-0 overflow-hidden pointer-events-none'
                : 'w-full shrink-0 h-full min-h-0 flex flex-col'
            }
          >
            <div className="tnhac-landscape-offline-search relative z-30 shrink-0 px-3.5 sm:px-6 py-2.5 border-b border-white/45 flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="Tìm bài hát theo tên, ca sĩ..."
                  className="w-full pl-9 pr-3 py-1.5 sm:py-2 text-sm rounded-xl tnhac-glass-3d-sub text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-600"
                />
              </div>

              <div ref={sortMenuRef} data-no-tab-swipe="true" className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={sortMenuOpen}
                  aria-label="Sắp xếp danh sách"
                  onClick={() => {
                    playUiSound('tap');
                    setSortMenuOpen((prev) => !prev);
                  }}
                  className="tnhac-btn-press inline-flex items-center gap-1 rounded-xl tnhac-glass-3d-sub px-2.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-800 hover:text-sky-700 whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>
                    {sortBy === 'recent'
                      ? 'Gần đây'
                      : sortBy === 'mostPlayed'
                        ? 'Nghe nhiều'
                        : 'Tên'}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 text-slate-500 shrink-0 transition-transform duration-150 ${
                      sortMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {sortMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Tùy chọn sắp xếp"
                    className="absolute right-0 top-full mt-1.5 z-40 w-40 rounded-xl tnhac-glass-3d-panel p-1 shadow-lg border border-white/80"
                  >
                    {(
                      [
                        { id: 'recent', label: 'Thêm gần đây' },
                        { id: 'mostPlayed', label: 'Nghe nhiều' },
                        { id: 'name', label: 'Theo tên' },
                      ] as const
                    ).map((opt) => {
                      const active = sortBy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            playUiSound('select');
                            onSortChange(opt.id);
                            setSortMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors ${
                            active
                              ? 'bg-sky-50/95 text-sky-700 font-semibold'
                              : 'text-slate-700 hover:bg-white/60 hover:text-slate-950'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {renderTrackTableOrRows(visibleTracks, {
              withMarioRail: true,
              includeShowMore: true,
            })}
          </div>

          {/* Tab 2: Thống kê */}
          <div
            className={
              useWholePageScroll
                ? offlineSubTab === 'stats' || isTabSwipingX || tabSwipeOffsetX !== 0
                  ? 'w-full shrink-0 px-3.5 sm:px-6 py-4 space-y-4'
                  : 'w-full shrink-0 h-0 overflow-hidden pointer-events-none'
                : 'w-full shrink-0 h-full min-h-0 overflow-y-auto px-3.5 sm:px-6 py-4 space-y-4'
            }
          >
            {showStatsTab && (
              <>
                <div className="rounded-xl tnhac-glass-3d-sub p-3.5 space-y-2.5">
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

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium text-slate-700">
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
                  className="rounded-lg bg-white/65 border border-white/80 px-2 py-2 flex items-center justify-center gap-1.5"
                  title="Tổng bài"
                  aria-label={`Tổng bài: ${offlineTracks.length}`}
                >
                  <ListMusic className="w-4 h-4 text-slate-600 shrink-0" />
                  <span className="text-xs font-bold font-mono text-slate-900 tabular-nums">
                    {offlineTracks.length}
                  </span>
                </div>
                <div
                  className="rounded-lg bg-white/65 border border-white/80 px-2 py-2 flex items-center justify-center gap-1.5"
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
                  className="rounded-lg bg-white/65 border border-white/80 px-2 py-2 flex items-center justify-center gap-1.5"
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
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Bộ lọc định dạng tệp</span>
                <span className="font-mono text-slate-600 tabular-nums">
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
                        onClick={() => {
                          playUiSound('tap');
                          onFormatFilterChange(fmt.id);
                        }}
                        className={`tnhac-btn-press flex-1 min-w-0 px-1.5 py-2 text-[11px] sm:text-xs font-medium rounded-lg text-center whitespace-nowrap truncate ${
                          formatFilter === fmt.id
                            ? 'border border-sky-500 bg-sky-50/90 text-sky-700 font-semibold shadow-2xs'
                            : 'tnhac-glass-3d-sub text-slate-700 hover:text-sky-700'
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
                  onClick={() => {
                    playUiSound('tap');
                    setOfflineSubTab('list');
                  }}
                  className="tnhac-btn-press w-full py-2.5 px-3 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 shadow-xs"
                >
                  Xem {listTabLabel} ({filteredOfflineTracks.length} bài)
                </button>
              </div>
            </div>
              </>
            )}
          </div>

          {/* Tab 3: Thư mục (Horizontal Folder Cover Strip + Track List Underneath) */}
          <div
            className={
              useWholePageScroll
                ? offlineSubTab === 'folder' || isTabSwipingX || tabSwipeOffsetX !== 0
                  ? 'w-full shrink-0 flex flex-col'
                  : 'w-full shrink-0 h-0 overflow-hidden pointer-events-none'
                : 'w-full shrink-0 h-full min-h-0 flex flex-col'
            }
          >
            {!showFolderTab ? null : folderGroups.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-600">
                  {offlineTracks.length === 0
                    ? 'Chưa có thư mục nhạc nào. Hãy quét nhạc trên máy trước.'
                    : 'Không có thư mục nào khớp với bộ lọc hiện tại.'}
                </p>
              </div>
            ) : (
              <>
                <div
                  data-no-tab-swipe="true"
                  className="tnhac-landscape-folder-strip shrink-0 border-b border-white/45 px-3 sm:px-5 py-2.5"
                >
                  <div className="tnhac-hide-scrollbar flex items-stretch gap-2.5 overflow-x-auto pb-0.5">
                    {folderGroups.map((group) => {
                      const isSelected = activeFolderGroup?.name === group.name;
                      return (
                        <button
                          key={group.name}
                          type="button"
                          onClick={() => {
                            playUiSound('tap');
                            setSelectedFolder(group.name);
                          }}
                          title={group.name}
                          className={`tnhac-btn-press tnhac-landscape-folder-card shrink-0 w-[112px] sm:w-[126px] rounded-xl p-1.5 text-left flex flex-col gap-1.5 ${
                            isSelected
                              ? 'border border-sky-500 bg-sky-50/85 shadow-sm ring-1 ring-sky-300/60'
                              : 'tnhac-glass-3d-sub hover:border-sky-300'
                          }`}
                        >
                          <div className="tnhac-landscape-folder-thumb w-full flex flex-col">
                            <div
                              className={`h-2.5 w-[44%] rounded-t-[6px] border-x-2 border-t-2 transition-colors ${
                                isSelected
                                  ? 'bg-sky-500 border-sky-500'
                                  : 'bg-amber-400/90 border-amber-400/90'
                              }`}
                            />
                            <div
                              className={`relative w-full aspect-[10/9] rounded-b-lg rounded-tr-lg rounded-tl-none overflow-hidden border-2 bg-white/75 shadow-2xs transition-colors ${
                                isSelected ? 'border-sky-500' : 'border-amber-400/90'
                              }`}
                            >
                              <TrackCoverImage
                                track={group.coverTrack}
                                appearance={appearance}
                                alt={group.name}
                                variant="list"
                                suspended={!isPanelActive || !showFolderTab}
                                className="w-full h-full object-cover"
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/20 via-transparent to-slate-900/35"
                              />
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute bottom-1 right-1 inline-flex items-center justify-center rounded-md p-1 shadow-xs ${
                                  isSelected
                                    ? 'bg-sky-600/90 text-white'
                                    : 'bg-amber-500/90 text-white'
                                }`}
                              >
                                {isSelected ? (
                                  <FolderOpen className="w-3 h-3" />
                                ) : (
                                  <Folder className="w-3 h-3" />
                                )}
                              </span>
                            </div>
                          </div>
                          <div className="min-w-0 px-0.5 space-y-0.5">
                            <p
                              className={`text-[11px] font-semibold truncate ${
                                isSelected ? 'text-sky-800' : 'text-slate-900'
                              }`}
                            >
                              {group.name}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500 tabular-nums">
                              {group.tracks.length} bài
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeFolderGroup && (
                  <div className="tnhac-landscape-folder-header shrink-0 px-3.5 sm:px-6 py-2 border-b border-white/45 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="w-8 shrink-0 flex flex-col">
                        <div className="h-1.5 w-[46%] rounded-t-[3px] bg-sky-500" />
                        <div className="relative w-8 h-7 rounded-b-md rounded-tr-md rounded-tl-none overflow-hidden border-[1.5px] border-sky-500 bg-white/75">
                          <TrackCoverImage
                            track={activeFolderGroup.coverTrack}
                            appearance={appearance}
                            alt={activeFolderGroup.name}
                            variant="list"
                            suspended={!isPanelActive || !showFolderTab}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                      <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                        {activeFolderGroup.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-600 tabular-nums shrink-0">
                      {activeFolderGroup.tracks.length} bài
                    </span>
                  </div>
                )}

                {(offlineSubTab === 'folder' || isTabSwipingX || tabSwipeOffsetX !== 0) && (
                  <>
                    {renderTrackTableOrRows(
                      (activeFolderGroup?.tracks || []).slice(0, folderTracksLimit),
                      {
                        withMarioRail: false,
                        includeShowMore: false,
                        folderName: activeFolderGroup?.name,
                      }
                    )}
                    {(activeFolderGroup?.tracks.length || 0) > folderTracksLimit && (
                      <div className="shrink-0 py-2 text-center border-t border-white/45">
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('tap');
                            setFolderTracksLimit((prev) => prev + 60);
                          }}
                          className="tnhac-btn-press text-xs font-semibold text-sky-700 hover:underline px-3 py-1"
                        >
                          Tải thêm (
                          {(activeFolderGroup?.tracks.length || 0) - folderTracksLimit} bài còn lại)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
});
