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
  X,
} from 'lucide-react';
import { useIsDesktop, useIsLandscapeScroll, useProgressiveSlice } from '../hooks/useViewport';
import { getUiThemePalette, resolveUiColor } from '../utils/themeColors';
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
  matchesFormatFilter,
  resolveTrackFolderName,
} from '../utils/format';
import { playUiSound } from '../utils/uiSounds';
import { triggerListRowTapGlow } from '../utils/tapEffects';
import { MarqueeText } from './MarqueeText';
import { PlaylistCuteScrollbar } from './PlaylistCuteScrollbar';
import { TrackCoverImage } from './TrackCoverImage';

function extractBubbleLetter(title?: string): string {
  if (!title) return '♪';
  const trimmed = title.trim();
  const letterMatch = trimmed.match(/\p{L}/u);
  if (letterMatch) return letterMatch[0].toUpperCase();
  const numMatch = trimmed.match(/\p{N}/u);
  return numMatch ? numMatch[0] : '♪';
}

const VI_COLLATOR = new Intl.Collator('vi', { sensitivity: 'base' });

interface OfflineScanStatsLite {
  phase: 'discovering' | 'scanning' | 'saving' | 'done';
  folderName: string;
  scanned: number;
  total: number;
  currentFileName?: string;
}

type OfflineSubTab = 'list' | 'stats' | 'folder';
const SUB_TAB_ORDER: OfflineSubTab[] = ['list', 'stats', 'folder'];

interface FormatOption {
  id: FormatFilter;
  label: string;
}

const DEFAULT_OFFLINE_FORMAT_OPTIONS: FormatOption[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'hires', label: 'Hi-Res' },
  { id: 'lossless', label: 'Lossless' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'mp3', label: 'MP3' },
  { id: 'm4a', label: 'M4A / AAC' },
  { id: 'ogg', label: 'OGG' },
  { id: '320', label: '320k' },
  { id: '128', label: '128k' },
];

interface OfflinePanelProps {
  isActive?: boolean;
  surfaceStyle: CSSProperties;
  offlineTracks: Track[];
  filteredOfflineTracks: Track[];
  currentTrackId?: string | null;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  formatFilter?: FormatFilter;
  onFormatFilterChange?: (fmt: FormatFilter) => void;
  offlineFormatOptions?: FormatOption[];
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
  formatFilter = 'all',
  onFormatFilterChange,
  offlineFormatOptions = DEFAULT_OFFLINE_FORMAT_OPTIONS,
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
  const uiTheme = getUiThemePalette(resolveUiColor(appearance));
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
  const offlineSubTabRef = useRef<OfflineSubTab>(offlineSubTab);
  offlineSubTabRef.current = offlineSubTab;
  const isPanelActiveRef = useRef(isPanelActive);
  isPanelActiveRef.current = isPanelActive;

  const [folderTracksLimit, setFolderTracksLimit] = useState(20);
  const [mobileWindow, setMobileWindow] = useState({ start: 0, count: 14 });
  const [canScroll, setCanScroll] = useState(false);
  const scrollMetricsRef = useRef({
    scrollTop: 0,
    maxScroll: 0,
    railHeight: 454,
  });
  const [isDraggingSuperman, setIsDraggingSuperman] = useState(false);
  const [showScrollBubble, setShowScrollBubble] = useState(false);
  const [edgeBonk, setEdgeBonk] = useState<'none' | 'top' | 'bottom'>('none');
  const isDraggingSupermanRef = useRef(false);
  const swingDegRef = useRef(0);
  const squashScaleRef = useRef({ x: 1, y: 1 });
  const scrollVelocityRef = useRef(0);
  const prevRatioRef = useRef(0);
  const lastEdgeBonkAtRef = useRef(0);
  const lastDragThumbTopRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef(0);
  const swingResetTimerRef = useRef<number | null>(null);
  const fastScrollBubbleTimerRef = useRef<number | null>(null);
  const edgeBonkTimerRef = useRef<number | null>(null);
  const squashResetTimerRef = useRef<number | null>(null);
  const trailResetTimerRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const railThumbElRef = useRef<HTMLDivElement | null>(null);
  const railRopeWrapElRef = useRef<HTMLDivElement | null>(null);
  const railSwingElRef = useRef<SVGSVGElement | null>(null);
  const railSquashElRef = useRef<HTMLDivElement | null>(null);
  const railYarnSpinElRef = useRef<SVGGElement | null>(null);
  const railCatTailElRef = useRef<SVGPathElement | null>(null);
  const railTrailWrapElRef = useRef<HTMLDivElement | null>(null);
  const railTrailElsRef = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const railBubbleLetterElRef = useRef<HTMLSpanElement | null>(null);
  const railBadgeTextElRef = useRef<HTMLSpanElement | null>(null);
  const supermanDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    grabOffsetPx: number;
  }>({ active: false, pointerId: null, grabOffsetPx: 14 });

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
      .sort((a, b) => VI_COLLATOR.compare(a.name, b.name));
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
    searchQuery,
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
  const THUMB_HEIGHT = 44;
  const BOTTOM_PAD = 10;
  const TOP_THUMB_Y = ROPE_START_Y + MIN_ROPE_LEN;

  const visibleTracksLengthRef = useRef(visibleTracks.length);
  visibleTracksLengthRef.current = visibleTracks.length;
  const filteredTracksRef = useRef(filteredOfflineTracks);
  filteredTracksRef.current = filteredOfflineTracks;
  const filteredTracksLengthRef = useRef(filteredOfflineTracks.length);
  filteredTracksLengthRef.current = filteredOfflineTracks.length;
  const isDesktopRef = useRef(isDesktop);
  isDesktopRef.current = isDesktop;
  const marioStyleRef = useRef(appearance.seekbarMarioStyle || 'pixel-mario');
  marioStyleRef.current = appearance.seekbarMarioStyle || 'pixel-mario';
  const scrollbarStyle = appearance.playlistScrollbarStyle || 'cute-cat';
  const scrollbarStyleRef = useRef(scrollbarStyle);
  scrollbarStyleRef.current = scrollbarStyle;

  const fadeOutTrail = useCallback(() => {
    for (const el of railTrailElsRef.current) {
      if (el) {
        el.style.opacity = '0';
      }
    }
  }, []);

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
    if (railSquashElRef.current) {
      const { x, y } = squashScaleRef.current;
      railSquashElRef.current.style.transform = `scale(${x.toFixed(3)}, ${y.toFixed(3)})`;
    }
    if (railSwingElRef.current) {
      const isStar =
        scrollbarStyleRef.current === 'mario' && marioStyleRef.current === 'star-mario';
      const deg = isStar ? swingDegRef.current * 0.7 : swingDegRef.current;
      const scale = isDraggingSupermanRef.current ? (isStar ? 1.1 : 1.07) : 1;
      railSwingElRef.current.style.transform = `rotate(${deg.toFixed(1)}deg) scale(${scale})`;
    }
    if (railCatTailElRef.current) {
      const tailDeg = -swingDegRef.current * 1.45;
      railCatTailElRef.current.style.transform = `rotate(${tailDeg.toFixed(1)}deg)`;
    }
    if (railYarnSpinElRef.current) {
      const spinDeg = scrollTop * 1.65;
      railYarnSpinElRef.current.style.transform = `rotate(${spinDeg.toFixed(1)}deg)`;
    }

    const vel = scrollVelocityRef.current;
    if (Math.abs(vel) > 1.2 && nextCanScroll) {
      const dir = vel >= 0 ? 1 : -1;
      const speedNorm = Math.min(1, Math.abs(vel) / 28);
      railTrailElsRef.current.forEach((el, idx) => {
        if (!el) return;
        const offsetY = thumbTop + THUMB_HEIGHT * 0.5 - 12 - dir * (16 + idx * 13);
        const offsetX = idx === 1 ? -4 : idx === 2 ? 2 : -1;
        const opacity = Math.max(0, Math.min(0.85, speedNorm * (1 - idx * 0.27)));
        const scale = 1 - idx * 0.14;
        const rot = dir * (idx % 2 === 0 ? -10 : 10);
        el.style.transform = `translate3d(${offsetX}px, ${offsetY.toFixed(1)}px, 0) scale(${scale}) rotate(${rot}deg)`;
        el.style.opacity = opacity.toFixed(2);
      });
    }

    prevRatioRef.current = ratio;

    const visLen = visibleTracksLengthRef.current;
    const approxRow =
      visLen > 0 ? Math.min(visLen, Math.max(1, Math.round(ratio * (visLen - 1)) + 1)) : 0;
    if (rail) {
      rail.setAttribute('aria-valuenow', String(approxRow));
    }
    if (railBadgeTextElRef.current && filteredTracksLengthRef.current > 0) {
      railBadgeTextElRef.current.textContent = `${approxRow}/${filteredTracksLengthRef.current}`;
    }
    if (railBubbleLetterElRef.current && approxRow > 0) {
      const trackAtPos = filteredTracksRef.current[approxRow - 1];
      railBubbleLetterElRef.current.textContent = extractBubbleLetter(trackAtPos?.title);
    }
  }, [TOP_THUMB_Y]);

  const scheduleMarioRailSync = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      applyMarioRailDom();
    });
  }, [applyMarioRailDom]);

  const triggerEdgeBonk = useCallback(
    (side: 'top' | 'bottom') => {
      const now = performance.now();
      if (now - lastEdgeBonkAtRef.current < 320) return;
      lastEdgeBonkAtRef.current = now;
      setEdgeBonk(side);
      squashScaleRef.current = { x: 1.18, y: 0.82 };
      if (edgeBonkTimerRef.current !== null) {
        window.clearTimeout(edgeBonkTimerRef.current);
      }
      edgeBonkTimerRef.current = window.setTimeout(() => {
        setEdgeBonk('none');
      }, 280);
      if (squashResetTimerRef.current !== null) {
        window.clearTimeout(squashResetTimerRef.current);
      }
      squashResetTimerRef.current = window.setTimeout(() => {
        squashScaleRef.current = { x: 1, y: 1 };
        scheduleMarioRailSync();
      }, 170);
      scheduleMarioRailSync();
    },
    [scheduleMarioRailSync]
  );

  const applyMotionFeedback = useCallback(
    (velocityPx: number, showBubbleOnFast: boolean) => {
      const absVel = Math.abs(velocityPx);
      if (absVel <= 0.4) return;
      scrollVelocityRef.current = velocityPx;
      swingDegRef.current = Math.max(-14, Math.min(14, -velocityPx * 0.55));
      const speedNorm = Math.min(1, absVel / 34);
      squashScaleRef.current = {
        x: 1 - speedNorm * 0.1,
        y: 1 + speedNorm * 0.18,
      };

      if (showBubbleOnFast && absVel > 6.5) {
        setShowScrollBubble(true);
        if (fastScrollBubbleTimerRef.current !== null) {
          window.clearTimeout(fastScrollBubbleTimerRef.current);
        }
        fastScrollBubbleTimerRef.current = window.setTimeout(() => {
          setShowScrollBubble(false);
        }, 720);
      }

      if (swingResetTimerRef.current !== null) {
        window.clearTimeout(swingResetTimerRef.current);
      }
      swingResetTimerRef.current = window.setTimeout(() => {
        swingDegRef.current = 0;
        scrollVelocityRef.current = 0;
        scheduleMarioRailSync();
      }, 140);

      if (squashResetTimerRef.current !== null) {
        window.clearTimeout(squashResetTimerRef.current);
      }
      squashResetTimerRef.current = window.setTimeout(() => {
        squashScaleRef.current = { x: 1.05, y: 0.95 };
        scheduleMarioRailSync();
        squashResetTimerRef.current = window.setTimeout(() => {
          squashScaleRef.current = { x: 1, y: 1 };
          scheduleMarioRailSync();
        }, 90);
      }, 115);

      if (trailResetTimerRef.current !== null) {
        window.clearTimeout(trailResetTimerRef.current);
      }
      trailResetTimerRef.current = window.setTimeout(() => {
        scrollVelocityRef.current = 0;
        fadeOutTrail();
      }, 160);
    },
    [fadeOutTrail, scheduleMarioRailSync]
  );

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
    scrollbarStyle,
    appearance.seekbarMarioStyle,
  ]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (sortMenuRef.current && !sortMenuRef.current.contains(target)) {
        setSortMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSortMenuOpen(false);
      }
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
      if (fastScrollBubbleTimerRef.current !== null) {
        window.clearTimeout(fastScrollBubbleTimerRef.current);
      }
      if (edgeBonkTimerRef.current !== null) {
        window.clearTimeout(edgeBonkTimerRef.current);
      }
      if (squashResetTimerRef.current !== null) {
        window.clearTimeout(squashResetTimerRef.current);
      }
      if (trailResetTimerRef.current !== null) {
        window.clearTimeout(trailResetTimerRef.current);
      }
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setFolderTracksLimit(28);
  }, [selectedFolder, searchQuery]);

  useEffect(() => {
    setMobileWindow((prev) => ({ start: 0, count: prev.count }));
    if (listScrollRef.current && !isDesktopRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [searchQuery, sortBy]);

  const handleListScroll = () => {
    const scroller = listScrollRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const delta = scroller.scrollTop - lastScrollTopRef.current;
    lastScrollTopRef.current = scroller.scrollTop;

    if (Math.abs(delta) > 0.5) {
      applyMotionFeedback(delta * 0.45, true);
    }

    if (maxScroll > 12) {
      const nextRatio = scroller.scrollTop / maxScroll;
      if (prevRatioRef.current > 0.008 && nextRatio <= 0.002 && delta < -1.5) {
        triggerEdgeBonk('top');
      } else if (prevRatioRef.current < 0.992 && nextRatio >= 0.998 && delta > 1.5) {
        triggerEdgeBonk('bottom');
      }
    }

    if (isDesktop && hasMore && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 160) {
      showMore();
    }
    scheduleMarioRailSync();
  };

  // Horizontal tab swipe across: Tất cả <-> Thống kê <-> Thư mục
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const gesture = {
      active: false,
      isMouse: false,
      startX: 0,
      startY: 0,
      lastX: 0,
      startTime: 0,
      locked: 'none' as 'none' | 'x' | 'y',
      horizScroller: null as HTMLElement | null,
    };

    const isTargetBlocked = (target: EventTarget | null) => {
      const node = target as HTMLElement | null;
      if (!node) return false;
      return Boolean(
        node.closest('input, textarea, select, [role="slider"], [role="menu"], [data-no-tab-swipe="true"]')
      );
    };

    const canHorizScrollerConsume = (scroller: HTMLElement | null, dx: number) => {
      if (!scroller) return false;
      if (scroller.scrollWidth <= scroller.clientWidth + 4) return false;
      if (dx < 0) {
        return scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2;
      }
      if (dx > 0) {
        return scroller.scrollLeft > 2;
      }
      return false;
    };

    const resetSwipe = () => {
      gesture.active = false;
      gesture.isMouse = false;
      gesture.locked = 'none';
      gesture.horizScroller = null;
      setIsTabSwipingX(false);
      setTabSwipeOffsetX(0);
    };

    const finishSwipe = (shouldTriggerSwitch: boolean) => {
      const dx = gesture.lastX - gesture.startX;
      const elapsed = Math.max(1, performance.now() - gesture.startTime);
      const velocityX = Math.abs(dx) / elapsed;
      const wasLockedX = gesture.locked === 'x';

      resetSwipe();

      if (wasLockedX) {
        tabSuppressClickUntilRef.current = Date.now() + 320;
        if (!shouldTriggerSwitch) return;
        const curIdx = SUB_TAB_ORDER.indexOf(offlineSubTabRef.current);
        const containerW = swipeAreaRef.current?.clientWidth || el.clientWidth || 320;
        const triggered =
          Math.abs(dx) >= Math.min(64, containerW * 0.18) ||
          (Math.abs(dx) >= 24 && velocityX >= 0.3);

        if (triggered) {
          if (dx < 0 && curIdx < SUB_TAB_ORDER.length - 1) {
            playUiSound('tap');
            setOfflineSubTab(SUB_TAB_ORDER[curIdx + 1]);
          } else if (dx > 0 && curIdx > 0) {
            playUiSound('tap');
            setOfflineSubTab(SUB_TAB_ORDER[curIdx - 1]);
          }
        }
      }
    };

    const applySwipeOffset = (dx: number) => {
      const curIdx = SUB_TAB_ORDER.indexOf(offlineSubTabRef.current);
      let dampedDx = dx;
      if ((curIdx === 0 && dx > 0) || (curIdx === SUB_TAB_ORDER.length - 1 && dx < 0)) {
        dampedDx = dx * 0.25;
      }
      const maxWidth = swipeAreaRef.current?.clientWidth || el.clientWidth || 320;
      setTabSwipeOffsetX(Math.max(-maxWidth, Math.min(maxWidth, dampedDx)));
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!isPanelActiveRef.current || e.touches.length !== 1) return;
      if (isTargetBlocked(e.target)) return;
      const t = e.touches[0];
      const node = e.target as HTMLElement | null;
      gesture.active = true;
      gesture.isMouse = false;
      gesture.startX = t.clientX;
      gesture.startY = t.clientY;
      gesture.lastX = t.clientX;
      gesture.startTime = performance.now();
      gesture.locked = 'none';
      gesture.horizScroller = node?.closest('[data-horiz-table-scroll="true"]') as HTMLElement | null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!gesture.active || gesture.isMouse || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - gesture.startX;
      const dy = t.clientY - gesture.startY;
      gesture.lastX = t.clientX;

      if (gesture.locked === 'none') {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        if (Math.abs(dx) >= 7 && Math.abs(dx) > Math.abs(dy) * 0.95) {
          if (canHorizScrollerConsume(gesture.horizScroller, dx)) {
            gesture.locked = 'y';
            return;
          }
          gesture.locked = 'x';
          setIsTabSwipingX(true);
        } else {
          gesture.locked = 'y';
          return;
        }
      }

      if (gesture.locked === 'x') {
        if (e.cancelable) e.preventDefault();
        applySwipeOffset(dx);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!gesture.active || gesture.isMouse) return;
      finishSwipe(e.type === 'touchend');
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || !isPanelActiveRef.current) return;
      if (isTargetBlocked(e.target)) return;
      const node = e.target as HTMLElement | null;
      gesture.active = true;
      gesture.isMouse = true;
      gesture.startX = e.clientX;
      gesture.startY = e.clientY;
      gesture.lastX = e.clientX;
      gesture.startTime = performance.now();
      gesture.locked = 'none';
      gesture.horizScroller = node?.closest('[data-horiz-table-scroll="true"]') as HTMLElement | null;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!gesture.active || !gesture.isMouse) return;
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      gesture.lastX = e.clientX;

      if (gesture.locked === 'none') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          if (canHorizScrollerConsume(gesture.horizScroller, dx)) {
            gesture.locked = 'y';
            return;
          }
          gesture.locked = 'x';
          setIsTabSwipingX(true);
          window.getSelection()?.removeAllRanges();
        } else {
          gesture.locked = 'y';
          return;
        }
      }

      if (gesture.locked === 'x') {
        e.preventDefault();
        applySwipeOffset(dx);
      }
    };

    const onMouseUp = () => {
      if (!gesture.active || !gesture.isMouse) return;
      finishSwipe(true);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', resetSwipe);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', resetSwipe);
    };
  }, []);

  const handleTabAreaClickCapture = (e: React.MouseEvent<HTMLElement>) => {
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

    const prevThumb = lastDragThumbTopRef.current;
    const dragDelta = prevThumb === null ? 0 : targetThumbTop - prevThumb;
    lastDragThumbTopRef.current = targetThumbTop;
    if (Math.abs(dragDelta) > 0.5) {
      applyMotionFeedback(dragDelta * 1.4, false);
    }

    if (prevRatioRef.current > 0.008 && ratio <= 0.001 && dragDelta < -0.5) {
      triggerEdgeBonk('top');
    } else if (prevRatioRef.current < 0.992 && ratio >= 0.999 && dragDelta > 0.5) {
      triggerEdgeBonk('bottom');
    }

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
    lastDragThumbTopRef.current = thumbTop;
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
    lastDragThumbTopRef.current = null;
    isDraggingSupermanRef.current = false;
    swingDegRef.current = 0;
    scrollVelocityRef.current = 0;
    squashScaleRef.current = { x: 1, y: 1 };
    fadeOutTrail();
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

  const activeFormatOption = useMemo(
    () =>
      offlineFormatOptions.find((opt) => opt.id === formatFilter) || {
        id: 'all' as FormatFilter,
        label: 'Tất cả',
      },
    [offlineFormatOptions, formatFilter]
  );

  const formatCounts = useMemo(() => {
    const counts = new Map<FormatFilter, number>();
    if (!showStatsTab) return counts;
    for (const opt of offlineFormatOptions) {
      if (opt.id === 'all') {
        counts.set(opt.id, offlineTracks.length);
      } else {
        let count = 0;
        for (const t of offlineTracks) {
          if (matchesFormatFilter(t, opt.id)) count += 1;
        }
        counts.set(opt.id, count);
      }
    }
    return counts;
  }, [offlineTracks, offlineFormatOptions, showStatsTab]);

  const visibleFormatOptions = useMemo(
    () =>
      offlineFormatOptions.filter(
        (opt) => opt.id === 'all' || opt.id === formatFilter || (formatCounts.get(opt.id) ?? 0) > 0
      ),
    [offlineFormatOptions, formatFilter, formatCounts]
  );

  const activeSubIdx = SUB_TAB_ORDER.indexOf(offlineSubTab);

  const renderTrackTableOrRows = (
    items: Track[],
    opts: { withMarioRail: boolean; includeShowMore?: boolean; folderName?: string }
  ) => {
    if (items.length === 0) {
      const hasActiveFilter = formatFilter !== 'all' || searchQuery.trim().length > 0;
      return (
        <div className="min-h-[180px] h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
          <ListMusic className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {offlineTracks.length === 0
              ? 'Danh sách chưa có bài hát nào. Bấm biểu tượng Quét nhạc ở góc trên phải để thêm nhạc trên máy.'
              : formatFilter !== 'all'
                ? `Không có bài hát định dạng ${activeFormatOption.label}${searchQuery.trim() ? ' khớp từ khóa tìm kiếm' : ''}.`
                : 'Không tìm thấy bài hát nào phù hợp.'}
          </p>
          {offlineTracks.length > 0 && hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                playUiSound('tap');
                if (formatFilter !== 'all') onFormatFilterChange?.('all');
                if (searchQuery.trim().length > 0) onSearchQueryChange('');
              }}
              className={`tnhac-btn-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs ${uiTheme.solidBtn}`}
            >
              <span>Hiển thị tất cả bài hát</span>
            </button>
          )}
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
                      isActive ? uiTheme.rowActiveBg : uiTheme.rowHoverBg
                    }`}
                  >
                    <span
                      className={`min-w-[18px] text-[11px] font-mono text-center tabular-nums shrink-0 ${uiTheme.muted}`}
                    >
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
                          className={`text-sm font-semibold ${uiTheme.titleActive}`}
                        />
                      ) : (
                        <p className={`text-sm font-medium truncate ${uiTheme.heading}`}>
                          {track.title}
                        </p>
                      )}
                      <div className={`flex items-center gap-1.5 min-w-0 text-xs ${uiTheme.muted}`}>
                        <span className="min-w-0 truncate">{track.artist}</span>
                        {bitKhz ? (
                          <span className={`font-mono text-[11px] shrink-0 ${uiTheme.accentText}`}>
                            {bitKhz}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono shrink-0 tabular-nums ${uiTheme.muted}`}
                    >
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
                  className={`text-xs font-semibold hover:underline px-3 py-1.5 rounded-lg ${uiTheme.accentLink}`}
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
              <thead className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-md border-b border-slate-200/80">
                <tr className={`text-xs font-semibold ${uiTheme.tableHeader}`}>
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
                        isActive ? uiTheme.rowActiveBg : uiTheme.rowHoverBg
                      }`}
                    >
                      <td
                        className={`py-2 pl-2.5 pr-1.5 font-mono text-xs tabular-nums ${uiTheme.muted}`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className={`py-2 pl-1.5 pr-3 font-medium ${uiTheme.heading}`}>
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
                              className={`max-w-[240px] lg:max-w-[320px] font-semibold ${uiTheme.titleActive}`}
                            />
                          ) : (
                            <span className="max-w-[240px] lg:max-w-[320px] truncate">
                              {track.title}
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className={`py-2 px-3 max-w-[160px] lg:max-w-[220px] truncate ${uiTheme.muted}`}
                      >
                        {track.artist}
                      </td>
                      <td className={`py-2 px-3 hidden md:table-cell ${uiTheme.muted}`}>
                        {resolveTrackFolderName(track)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono text-xs whitespace-nowrap ${uiTheme.accentText}`}
                      >
                        {bitKhz || track.format}
                      </td>
                      <td
                        className={`py-2 pl-3 pr-2 text-right font-mono text-xs tabular-nums ${uiTheme.muted}`}
                      >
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
                  className={`text-xs font-semibold hover:underline ${uiTheme.accentLink}`}
                >
                  Tải thêm ({filteredOfflineTracks.length - visibleCount} bài còn lại)
                </button>
              </div>
            )}
          </div>
        )}

        {showMarioRail && (
          <PlaylistCuteScrollbar
            styleId={scrollbarStyle}
            marioStyle={appearance.seekbarMarioStyle || 'pixel-mario'}
            canScroll={canScroll}
            isDragging={isDraggingSuperman}
            showBubble={showScrollBubble}
            edgeBonk={edgeBonk}
            totalCount={filteredOfflineTracks.length}
            ropeStartY={ROPE_START_Y}
            minRopeLen={MIN_ROPE_LEN}
            thumbHeight={THUMB_HEIGHT}
            topThumbY={TOP_THUMB_Y}
            railRef={railRef}
            railThumbElRef={railThumbElRef}
            railRopeWrapElRef={railRopeWrapElRef}
            railSwingElRef={railSwingElRef}
            railSquashElRef={railSquashElRef}
            railYarnSpinElRef={railYarnSpinElRef}
            railCatTailElRef={railCatTailElRef}
            railTrailWrapElRef={railTrailWrapElRef}
            railTrailElsRef={railTrailElsRef}
            railBubbleLetterElRef={railBubbleLetterElRef}
            railBadgeTextElRef={railBadgeTextElRef}
            onPointerDown={handleSupermanRailPointerDown}
            onPointerMove={handleSupermanRailPointerMove}
            onPointerUp={handleSupermanRailPointerEnd}
            onPointerCancel={handleSupermanRailPointerEnd}
          />
        )}
      </div>
    );
  };

  return (
    <section
      ref={sectionRef}
      onClickCapture={handleTabAreaClickCapture}
      style={{ ...surfaceStyle, touchAction: 'pan-y' }}
      className={
        useWholePageScroll
          ? 'rounded-2xl tnhac-glass-3d-panel overflow-hidden'
          : 'flex-1 min-h-0 flex flex-col rounded-2xl tnhac-glass-3d-panel overflow-hidden'
      }
    >
      {/* Fixed Top Header: Title + Actions + Single-Row Tabs */}
      <div className="tnhac-landscape-offline-header shrink-0 px-3.5 sm:px-6 pt-2 pb-1.5 sm:pt-2.5 sm:pb-2 border-b border-white/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h1 className={`text-lg sm:text-xl font-bold truncate ${uiTheme.heading}`}>
            Danh sách nhạc
          </h1>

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
              className={`tnhac-btn-press w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl text-white disabled:opacity-50 shrink-0 shadow-xs ${uiTheme.solidBtn}`}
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
              className={`tnhac-btn-press w-8 h-8 sm:w-9 sm:h-9 inline-flex items-center justify-center rounded-xl tnhac-glass-3d-sub disabled:opacity-50 shrink-0 ${uiTheme.ctrlIdle}`}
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
              offlineSubTab === 'list' ? uiTheme.subTabActive : uiTheme.subTabIdle
            }`}
          >
            <ListMusic className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {formatFilter === 'all' ? 'Tất cả' : activeFormatOption.label}
            </span>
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
              offlineSubTab === 'stats' ? uiTheme.subTabActive : uiTheme.subTabIdle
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
              offlineSubTab === 'folder' ? uiTheme.subTabActive : uiTheme.subTabIdle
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
                <p className={`text-xs font-semibold truncate ${uiTheme.scanTextStrong}`}>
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
                  <p className={`text-[11px] font-mono truncate mt-0.5 ${uiTheme.scanTextSub}`}>
                    {offlineScanStats.currentFileName}
                  </p>
                )}
              </div>
              <span className={`text-xs font-mono font-bold tabular-nums shrink-0 ${uiTheme.scanTextStrong}`}>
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
                className={`h-full transition-all duration-150 ${uiTheme.progressBar}`}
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
                  ? 'w-full shrink-0 flex flex-col min-h-[180px]'
                  : 'w-full shrink-0 h-0 overflow-hidden pointer-events-none'
                : 'w-full shrink-0 h-full min-h-0 flex flex-col'
            }
          >
            <div className="tnhac-landscape-offline-search relative z-30 shrink-0 px-3.5 sm:px-6 pt-1.5 pb-2 border-b border-white/45 bg-white/55 backdrop-blur-sm flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search
                  className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${uiTheme.searchIcon}`}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="Tìm bài hát theo tên, ca sĩ..."
                  className={`w-full pl-9 pr-3 py-1.5 sm:py-2 text-sm rounded-xl tnhac-glass-3d-sub bg-white/85 focus:outline-none ${uiTheme.searchInput}`}
                />
              </div>

              {formatFilter !== 'all' && onFormatFilterChange && (
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('tap');
                    onFormatFilterChange('all');
                  }}
                  title={`Bỏ lọc định dạng ${activeFormatOption.label}`}
                  className={`tnhac-btn-press inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 sm:py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${uiTheme.chipActive}`}
                >
                  <span>{activeFormatOption.label}</span>
                  <X className="w-3 h-3 shrink-0" />
                </button>
              )}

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
                  className={`tnhac-btn-press inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 sm:py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    sortMenuOpen ? uiTheme.sortBtnOpen : uiTheme.sortBtnIdle
                  }`}
                >
                  <ArrowUpDown className={`w-3.5 h-3.5 shrink-0 ${uiTheme.accentText}`} />
                  <span>{sortBy === 'mostPlayed' ? 'Nghe nhiều' : 'Tên'}</span>
                  <ChevronDown
                    className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                      sortMenuOpen ? uiTheme.chevronOpen : uiTheme.chevronIdle
                    }`}
                  />
                </button>

                {sortMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Tùy chọn sắp xếp"
                    className="absolute right-0 top-full mt-1.5 z-50 w-40 rounded-xl tnhac-glass-3d-modal bg-white/[0.98] backdrop-blur-md p-1 shadow-xl border border-slate-200/90"
                  >
                    {(
                      [
                        { id: 'name', label: 'Theo tên' },
                        { id: 'mostPlayed', label: 'Nghe nhiều' },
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
                            active ? uiTheme.sortMenuItemActive : uiTheme.sortMenuItemIdle
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && (
                            <Check className={`w-3.5 h-3.5 shrink-0 ${uiTheme.menuIconActive}`} />
                          )}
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
                  ? 'w-full shrink-0 px-3.5 sm:px-6 pt-2.5 pb-4 space-y-2.5'
                  : 'w-full shrink-0 h-0 overflow-hidden pointer-events-none'
                : 'w-full shrink-0 h-full min-h-0 overflow-y-auto px-3.5 sm:px-6 pt-2.5 pb-4 space-y-2.5'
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

            <div className="rounded-xl tnhac-glass-3d-sub p-1.5 flex items-center gap-1.5">
              <div
                data-no-tab-swipe="true"
                className="tnhac-hide-scrollbar flex-1 min-w-0 flex items-center gap-1 overflow-x-auto"
              >
                {visibleFormatOptions.map((opt) => {
                  const active = formatFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        playUiSound('select');
                        onFormatFilterChange?.(opt.id);
                      }}
                      className={`tnhac-btn-press inline-flex items-center rounded-lg px-2 py-1 text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                        active ? uiTheme.chipActive : uiTheme.chipIdle
                      }`}
                    >
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="shrink-0 flex items-center gap-1 pl-1.5 border-l border-white/60">
                {formatFilter !== 'all' && onFormatFilterChange && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tap');
                      onFormatFilterChange('all');
                    }}
                    title="Bỏ lọc"
                    aria-label="Bỏ lọc"
                    className={`tnhac-btn-press w-6 h-6 inline-flex items-center justify-center rounded-lg bg-white/70 border border-white/80 hover:bg-white ${uiTheme.muted}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('tap');
                    setOfflineSubTab('list');
                  }}
                  title={`Xem danh sách ${activeFormatOption.label}`}
                  className={`tnhac-btn-press inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    formatFilter !== 'all'
                      ? `text-white shadow-2xs ${uiTheme.solidBtn}`
                      : `bg-white/75 border border-white/85 hover:bg-white ${uiTheme.accentLink}`
                  }`}
                >
                  <span>Xem</span>
                  <span className="font-mono text-[10px] opacity-85 tabular-nums">
                    ({formatCounts.get(formatFilter) ?? filteredOfflineTracks.length})
                  </span>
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
                    : 'Không tìm thấy thư mục nào phù hợp.'}
                </p>
              </div>
            ) : (
              <>
                <div
                  data-no-tab-swipe="true"
                  className="tnhac-landscape-folder-strip shrink-0 border-b border-white/45 px-3 sm:px-5 pt-2 pb-2.5"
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
                            isSelected ? uiTheme.folderCardSelected : uiTheme.folderCardIdle
                          }`}
                        >
                          <div className="tnhac-landscape-folder-thumb w-full flex flex-col">
                            <div
                              className={`h-2.5 w-[44%] rounded-t-[6px] border-x-2 border-t-2 transition-colors ${
                                isSelected
                                  ? uiTheme.folderTabSelected
                                  : 'bg-amber-400/90 border-amber-400/90'
                              }`}
                            />
                            <div
                              className={`relative w-full aspect-[10/9] rounded-b-lg rounded-tr-lg rounded-tl-none overflow-hidden border-2 bg-white/75 shadow-2xs transition-colors ${
                                isSelected ? uiTheme.folderBorderSelected : 'border-amber-400/90'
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
                                    ? uiTheme.folderBadgeSelected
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
                                isSelected ? uiTheme.folderTitleSelected : uiTheme.heading
                              }`}
                            >
                              {group.name}
                            </p>
                            <p className={`text-[10px] font-mono tabular-nums ${uiTheme.muted}`}>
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
                        <div className={`h-1.5 w-[46%] rounded-t-[3px] ${uiTheme.folderStripHeaderTab}`} />
                        <div
                          className={`relative w-8 h-7 rounded-b-md rounded-tr-md rounded-tl-none overflow-hidden border-[1.5px] bg-white/75 ${uiTheme.folderStripHeaderBorder}`}
                        >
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
                      <span className={`text-xs sm:text-sm font-semibold truncate ${uiTheme.heading}`}>
                        {activeFolderGroup.name}
                      </span>
                    </div>
                    <span className={`text-[11px] font-mono tabular-nums shrink-0 ${uiTheme.muted}`}>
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
                          className={`tnhac-btn-press text-xs font-semibold hover:underline px-3 py-1 ${uiTheme.accentLink}`}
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
